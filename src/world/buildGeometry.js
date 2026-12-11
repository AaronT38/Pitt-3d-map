import * as THREE from 'three'
import { MeshBuffer } from './meshBuffer.js'

const BAY = 4.0 // metres per window bay (texture repeat, u)
const FLOOR = 3.6 // metres per storey (texture repeat, v)
export const MATS = 7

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
function walls(mb, ring, y0, y1, v0, col) {
  let along = 0
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length]
    const L = Math.hypot(q[0] - p[0], q[1] - p[1])
    if (L < 0.05) continue
    const u0 = along / BAY, u1 = (along + L) / BAY
    along += L
    const vb = (y0 - v0) / FLOOR, vt = (y1 - v0) / FLOOR
    mb.quad([p[0], y0, p[1], u0, vb], [q[0], y0, q[1], u1, vb], [q[0], y1, q[1], u1, vt], [p[0], y1, p[1], u0, vt], col)
  }
}

function upTri(mb, a, b, c, col) {
  // ensure +y facing: y component of (b-a)x(c-a) = (bz-az)(cx-ax) - (bx-ax)(cz-az)
  const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])
  if (ny < 0) mb.tri(a, c, b, col)
  else mb.tri(a, b, c, col)
}

const ROOF_GREYS = [[118, 116, 112], [96, 96, 98], [134, 130, 122], [84, 82, 80], [150, 146, 138]]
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
    if (b.roof === 1 && shell.length === 4) {
      // gable: shell[0]-shell[1] is a long edge
      const [p0, p1, p2, p3] = shell
      const short = Math.hypot(p2[0] - p1[0], p2[1] - p1[1])
      const rh = Math.min(0.45 * short, 4.5, (b.top - b.bottom) * 0.4)
      const ye = b.top - rh
      walls(wb, shell, b.bottom, ye, v0, col)
      const m1 = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2]
      const m3 = [(p3[0] + p0[0]) / 2, (p3[1] + p0[1]) / 2]
      const vg = (ye - v0) / FLOOR, vt = (b.top - v0) / FLOOR
      wb.tri([p1[0], ye, p1[1], 0, vg], [p2[0], ye, p2[1], short / BAY, vg], [m1[0], b.top, m1[1], short / 2 / BAY, vt], col)
      wb.tri([p3[0], ye, p3[1], 0, vg], [p0[0], ye, p0[1], short / BAY, vg], [m3[0], b.top, m3[1], short / 2 / BAY, vt], col)
      const sc = lin(SHINGLES[hash % SHINGLES.length])
      const P = (p, y) => [p[0], y, p[1], p[0] / 3, p[1] / 3 + y / 3]
      upTri(S, P(p0, ye), P(p1, ye), P(m1, b.top), sc); upTri(S, P(p0, ye), P(m1, b.top), P(m3, b.top), sc)
      upTri(S, P(p2, ye), P(p3, ye), P(m3, b.top), sc); upTri(S, P(p2, ye), P(m3, b.top), P(m1, b.top), sc)
      return
    }
    walls(wb, shell, b.bottom, b.top, v0, col)
    for (const h of holes) walls(wb, h, b.bottom, b.top, v0, col)
    const contour = shell.map((p) => new THREE.Vector2(p[0], p[1]))
    const hv = holes.map((h) => h.map((p) => new THREE.Vector2(p[0], p[1])))
    const all = shell.concat(...holes)
    let faces
    try { faces = THREE.ShapeUtils.triangulateShape(contour, hv) } catch { faces = [] }
    const rc = b.mat === 1 ? lin(scale(b.color, 0.92)) : b.mat === 3 ? lin(scale(b.color, 0.7)) : lin(ROOF_GREYS[hash % ROOF_GREYS.length])
    const y = b.top
    for (const [i, j, k] of faces) {
      const A = all[i], B = all[j], C = all[k]
      upTri(R, [A[0], y, A[1], A[0] / 8, A[1] / 8], [B[0], y, B[1], B[0] / 8, B[1] / 8], [C[0], y, C[1], C[0] / 8, C[1] / 8], rc)
    }
  })
  // Spires (Heinz Chapel, St Paul Cathedral): square tower + pyramid, in limestone.
  const stone = lin([200, 188, 164])
  for (const s of spires) {
    const h = s.side / 2
    const ring = [[s.x - h, s.z + h], [s.x + h, s.z + h], [s.x + h, s.z - h], [s.x - h, s.z - h]]
    walls(W[1], ring, s.y0, s.tower, s.y0, stone)
    const apex = [s.x, s.top, s.z, 0.5, (s.top - s.tower) / FLOOR]
    for (let i = 0; i < 4; i++) {
      const p = ring[i], q = ring[(i + 1) % 4]
      W[1].tri([p[0], s.tower, p[1], 0, 0], [q[0], s.tower, q[1], 1, 0], apex, stone)
    }
  }
  return { walls: W.map((m) => (m.count ? m.geometry() : null)), roof: R.geometry(), shingle: S.count ? S.geometry() : null }
}
