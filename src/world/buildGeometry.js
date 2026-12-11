import * as THREE from 'three'
import { MeshBuffer } from './meshBuffer.js'

const BAY = 4.0 // metres per window bay (texture repeat, u)
const FLOOR = 3.6 // metres per storey (texture repeat, v)
export const MATS = 23
// Facade materials (ids shared with tools/custom_buildings.py)
export const M = { BRICK: 0, STONE: 1, SIDING: 2, GLASS: 3, CONCRETE: 4, GLASSHOUSE: 5, PARKING: 6, BRUTALIST: 7, GOTHIC: 8, CHAPEL: 9, CLASSICAL: 10, ARENA: 11, ARENA_DRUM: 12, FINS: 13, GLASS_CLEAR: 14, PLAIN_STONE: 15, BLACK_GLASS: 16, TOWER: 17, BOARD: 18, HORNBOSTEL: 19, RENAISSANCE: 20, ZINC: 21, GOTHIC_BASE: 22 }
// Roof flags (shared with the bake)
export const ROOF = { GABLE: 1, STEEP: 2, CAP_BOTTOM: 4, DOME: 8, GREEN: 16, HIP: 32, PEAK: 64 }
// Per-material bay width (u repeat) and whether v spans the whole wall instead of repeating per storey.
const BAYW = { 7: 4, 8: 3.2, 9: 6, 10: 4.5, 11: 4, 12: 3, 13: 3, 14: 2, 17: 4.19, 18: 6, 19: 4, 20: 4.5, 21: 6, 22: 5.5 }
const FULL_V = new Set([M.CHAPEL, M.CLASSICAL, M.ARENA_DRUM, M.GOTHIC_BASE])
const FLOORH = { 7: 4.8, 11: 4.5, 17: 3.1, 18: 5, 19: 4.2, 20: 6, 21: 3.8 }
const STONEY = new Set([M.STONE, M.GOTHIC, M.CHAPEL, M.CLASSICAL, M.PLAIN_STONE, M.GOTHIC_BASE])

export const lin = (c) => {
  const t = new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace)
  return [t.r, t.g, t.b]
}
const scale = (c, k) => [c[0] * k, c[1] * k, c[2] * k]

function signedArea(r) {
  let a = 0
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]
  return a / 2
}

/** Walls for one ring. Shell rings must have negative signed area (see design notes in README). */
function walls(mb, ring, y0, y1, v0, col, mat = 0) {
  let along = 0
  const bay = BAYW[mat] || BAY, floor = FLOORH[mat] || FLOOR
  const full = FULL_V.has(mat)
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length]
    const L = Math.hypot(q[0] - p[0], q[1] - p[1])
    if (L < 0.05) continue
    const u0 = along / bay, u1 = (along + L) / bay
    along += L
    const vb = full ? 0 : (y0 - v0) / floor, vt = full ? 1 : (y1 - v0) / floor
    mb.quad([p[0], y0, p[1], u0, vb], [q[0], y0, q[1], u1, vb], [q[0], y1, q[1], u1, vt], [p[0], y1, p[1], u0, vt], col)
  }
}

function upTri(mb, a, b, c, col) {
  // ensure +y facing: y component of (b-a)x(c-a) = (bz-az)(cx-ax) - (bx-ax)(cz-az)
  const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])
  if (ny < 0) mb.tri(a, c, b, col)
  else mb.tri(a, b, c, col)
}

function downTri(mb, a, b, c, col) {
  const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])
  if (ny > 0) mb.tri(a, c, b, col)
  else mb.tri(a, b, c, col)
}

/** Shallow dome over a ring: 4 shrinking rings up to an apex at ~18% of the mean radius. */
function dome(mb, ring, y0, col) {
  const n = ring.length
  const cx = ring.reduce((s, p) => s + p[0], 0) / n, cz = ring.reduce((s, p) => s + p[1], 0) / n
  const r = ring.reduce((s, p) => s + Math.hypot(p[0] - cx, p[1] - cz), 0) / n
  const h = 0.18 * r, K = 4
  const at = (p, k) => {
    const t = (k / K) * (Math.PI / 2), c = Math.cos(t)
    const x = cx + (p[0] - cx) * c, z = cz + (p[1] - cz) * c
    return [x, y0 + h * Math.sin(t), z, x / 8, z / 8]
  }
  for (let k = 0; k < K; k++)
    for (let i = 0; i < n; i++) {
      const p = ring[i], q = ring[(i + 1) % n]
      if (k === K - 1) { upTri(mb, at(p, k), at(q, k), [cx, y0 + h, cz, cx / 8, cz / 8], col); continue }
      upTri(mb, at(p, k), at(q, k), at(q, k + 1), col)
      upTri(mb, at(p, k), at(q, k + 1), at(p, k + 1), col)
    }
}

/**
 * Inset a ring by d along each corner's mitre (inward for either orientation).
 * Mitres are capped at 3d so sharp corners don't shoot across the footprint.
 */
export function insetRing(ring, d) {
  const n = ring.length, s = Math.sign(signedArea(ring)) || 1
  return ring.map((p, i) => {
    const a = ring[(i + n - 1) % n], b = ring[(i + 1) % n]
    const e1 = [p[0] - a[0], p[1] - a[1]], e2 = [b[0] - p[0], b[1] - p[1]]
    const l1 = Math.hypot(...e1) || 1, l2 = Math.hypot(...e2) || 1
    // left-hand normals point inward for a CCW (positive area) ring
    const n1 = [-e1[1] / l1 * s, e1[0] / l1 * s], n2 = [-e2[1] / l2 * s, e2[0] / l2 * s]
    let mx = n1[0] + n2[0], mz = n1[1] + n2[1]
    const dot = n1[0] * n2[0] + n1[1] * n2[1]
    let k = d / Math.max(1 + dot, 1e-3) // mitre length factor
    const ml = Math.hypot(mx, mz) * k
    if (ml > 3 * d) k *= (3 * d) / ml
    return [p[0] + mx * k, p[1] + mz * k]
  })
}

/** Hipped roof: slopes from the wall top up to an inset ring, flat (or pointed) above it. */
function hipRoof(S, ring, y0, peak, col) {
  let area = Math.abs(signedArea(ring)), per = 0
  for (let i = 0; i < ring.length; i++) { const q = ring[(i + 1) % ring.length]; per += Math.hypot(q[0] - ring[i][0], q[1] - ring[i][1]) }
  const w = (2 * area) / per // ~ inradius-ish width measure
  const d = peak ? 0.92 * w : Math.min(4, 0.45 * w)
  const h = d * (peak ? 0.9 : 0.55)
  const inner = insetRing(ring, d)
  const P = (p, y) => [p[0], y, p[1], p[0] / 3, p[1] / 3 + y / 3]
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length
    upTri(S, P(ring[i], y0), P(ring[j], y0), P(inner[j], y0 + h), col)
    upTri(S, P(ring[i], y0), P(inner[j], y0 + h), P(inner[i], y0 + h), col)
  }
  let faces
  try { faces = THREE.ShapeUtils.triangulateShape(inner.map((p) => new THREE.Vector2(p[0], p[1])), []) } catch { faces = [] }
  for (const [a, b, c] of faces) upTri(S, P(inner[a], y0 + h), P(inner[b], y0 + h), P(inner[c], y0 + h), col)
}

const TERRACOTTA = [176, 92, 62]

const ROOF_GREYS = [[150, 148, 144], [128, 128, 130], [170, 166, 158], [112, 110, 108], [186, 182, 174]]
const SHINGLES = [[78, 70, 68], [62, 62, 68], [104, 62, 52], [86, 92, 96], [70, 58, 50]]

/**
 * Build merged meshes for all buildings.
 * Returns { walls: BufferGeometry[MATS], roof, shingle, tris: {walls: Int32Array[], roof, shingle} }
 * where tris map each triangle back to its building index (for picking).
 */
export function buildBuildings(buildings, spires = []) {
  const W = Array.from({ length: MATS }, () => new MeshBuffer())
  const R = new MeshBuffer(), S = new MeshBuffer()
  buildings.forEach((b, bi) => {
    const col = lin(b.color)
    const v0 = b.bottom + 1
    const shell0 = b.rings[0]
    const shell = signedArea(shell0) > 0 ? shell0.slice().reverse() : shell0
    const holes = b.rings.slice(1).map((h) => (signedArea(h) < 0 ? h.slice().reverse() : h))
    const wb = W[b.mat] || W[0]
    const hash = (bi * 2654435761) >>> 0
    if (b.roof & ROOF.GABLE && shell.length === 4) {
      // gable: shell[0]-shell[1] is a long edge
      const [p0, p1, p2, p3] = shell
      const short = Math.hypot(p2[0] - p1[0], p2[1] - p1[1])
      const steep = b.roof & ROOF.STEEP
      const rh = steep ? Math.min(0.85 * short, 12, (b.top - b.bottom) * 0.5) : Math.min(0.45 * short, 4.5, (b.top - b.bottom) * 0.4)
      const ye = b.top - rh
      walls(wb, shell, b.bottom, ye, v0, col, b.mat)
      const m1 = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2]
      const m3 = [(p3[0] + p0[0]) / 2, (p3[1] + p0[1]) / 2]
      const full = FULL_V.has(b.mat)
      const vg = full ? 1 : (ye - v0) / FLOOR, vt = full ? 1.15 : (b.top - v0) / FLOOR
      wb.tri([p1[0], ye, p1[1], 0, vg], [p2[0], ye, p2[1], short / BAY, vg], [m1[0], b.top, m1[1], short / 2 / BAY, vt], col)
      wb.tri([p3[0], ye, p3[1], 0, vg], [p0[0], ye, p0[1], short / BAY, vg], [m3[0], b.top, m3[1], short / 2 / BAY, vt], col)
      const sc = lin(steep ? [84, 92, 98] : SHINGLES[hash % SHINGLES.length])
      const P = (p, y) => [p[0], y, p[1], p[0] / 3, p[1] / 3 + y / 3]
      upTri(S, P(p0, ye), P(p1, ye), P(m1, b.top), sc); upTri(S, P(p0, ye), P(m1, b.top), P(m3, b.top), sc)
      upTri(S, P(p2, ye), P(p3, ye), P(m3, b.top), sc); upTri(S, P(p2, ye), P(m3, b.top), P(m1, b.top), sc)
      return
    }
    walls(wb, shell, b.bottom, b.top, v0, col, b.mat)
    for (const h of holes) walls(wb, h, b.bottom, b.top, v0, col, b.mat)
    const contour = shell.map((p) => new THREE.Vector2(p[0], p[1]))
    const hv = holes.map((h) => h.map((p) => new THREE.Vector2(p[0], p[1])))
    const all = shell.concat(...holes)
    let faces
    try { faces = THREE.ShapeUtils.triangulateShape(contour, hv) } catch { faces = [] }
    const rc = b.roof & ROOF.GREEN ? lin([92, 128, 66])
      : STONEY.has(b.mat) ? lin(scale(b.color, 0.92))
      : b.mat === M.GLASS ? lin(scale(b.color, 0.7))
      : b.mat === M.BRUTALIST || b.mat === M.FINS || b.mat === M.GLASS_CLEAR || b.mat === M.TOWER || b.mat === M.BOARD ? lin(scale(b.color, 0.85))
      : b.mat === M.ARENA || b.mat === M.ARENA_DRUM ? lin([214, 212, 206])
      : b.mat === M.BLACK_GLASS ? lin([44, 44, 48])
      : b.mat === M.ZINC ? lin([98, 98, 100])
      : b.mat === M.HORNBOSTEL ? lin([150, 146, 140])
      : lin(ROOF_GREYS[hash % ROOF_GREYS.length])
    const T = (p, y) => [p[0], y, p[1], p[0] / 8, p[1] / 8]
    if (b.roof & ROOF.CAP_BOTTOM) {
      const sc = lin(scale(b.color, 0.55))
      for (const [i, j, k] of faces) downTri(R, T(all[i], b.bottom), T(all[j], b.bottom), T(all[k], b.bottom), sc)
    }
    if (b.roof & ROOF.DOME) {
      dome(R, shell, b.top, rc)
      return
    }
    if (b.roof & ROOF.HIP) {
      hipRoof(S, shell, b.top, b.roof & ROOF.PEAK, lin(TERRACOTTA))
      return
    }
    const y = b.top
    for (const [i, j, k] of faces) upTri(R, T(all[i], y), T(all[j], y), T(all[k], y), rc)
  })
  // Spires (Heinz Chapel, St Paul Cathedral): square tower + pyramid, in limestone.
  const stone = lin([214, 206, 188])
  for (const s of spires) {
    const h = s.side / 2
    const ring = [[s.x - h, s.z + h], [s.x + h, s.z + h], [s.x + h, s.z - h], [s.x - h, s.z - h]]
    walls(W[M.GOTHIC], ring, s.y0, s.tower, s.y0, stone, M.GOTHIC)
    const apex = [s.x, s.top, s.z, 0.5, (s.top - s.tower) / FLOOR]
    for (let i = 0; i < 4; i++) {
      const p = ring[i], q = ring[(i + 1) % 4]
      W[M.PLAIN_STONE].tri([p[0], s.tower, p[1], 0, 0], [q[0], s.tower, q[1], 1, 0], apex, stone)
    }
  }
  return { walls: W.map((m) => (m.count ? m.geometry() : null)), roof: R.geometry(), shingle: S.count ? S.geometry() : null }
}
