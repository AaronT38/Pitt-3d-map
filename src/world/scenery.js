import * as THREE from 'three'
import { MeshBuffer } from './meshBuffer.js'
import { lin } from './buildGeometry.js'
import { terrainHeight } from './terrain.js'

/** Terrain mesh for a HeightGrid, split per cell along a-d (must match HeightGrid.heightAt). */
export function buildTerrain(grid) {
  const { nx, nz, x0, z0, dx, h } = grid
  const pos = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2)
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i
      pos[3 * k] = x0 + i * dx; pos[3 * k + 1] = h[k]; pos[3 * k + 2] = z0 + j * dx
      uv[2 * k] = i / (nx - 1); uv[2 * k + 1] = 1 - j / (nz - 1)
    }
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6)
  let n = 0
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1
      idx[n++] = a; idx[n++] = d; idx[n++] = b
      idx[n++] = a; idx[n++] = c; idx[n++] = d
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(new THREE.BufferAttribute(idx, 1))
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}

/** Bridge decks with parapets and piers, vertex-coloured. */
export function buildBridges(world) {
  const mb = new MeshBuffer()
  const concrete = lin([150, 148, 142]), dark = lin([110, 108, 104])
  const asphalt = lin([66, 66, 70]), walk = lin([170, 166, 156]), ballast = lin([96, 86, 76])
  const T = [0, 0]
  for (const b of world.roads.bridges) {
    const pts = b.pts
    if (pts.length < 2) continue
    const hw = b.w / 2
    const top = b.rail ? ballast : b.foot ? walk : asphalt
    // per-vertex left normal (averaged)
    const L = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)], c = pts[Math.min(pts.length - 1, i + 1)]
      let dx = c[0] - a[0], dz = c[1] - a[1]
      const l = Math.hypot(dx, dz) || 1
      return [-dz / l, dx / l]
    })
    let along = 0
    for (let i = 0; i + 1 < pts.length; i++) {
      const p = pts[i], q = pts[i + 1], np = L[i], nq = L[i + 1]
      const pl = [p[0] + np[0] * hw, p[1] + np[1] * hw], pr = [p[0] - np[0] * hw, p[1] - np[1] * hw]
      const ql = [q[0] + nq[0] * hw, q[1] + nq[1] * hw], qr = [q[0] - nq[0] * hw, q[1] - nq[1] * hw]
      const py = p[2] + 0.05, qy = q[2] + 0.05, pyb = p[2] - 1.1, qyb = q[2] - 1.1
      const V = (xz, y) => [xz[0], y, xz[1], ...T]
      // deck top (two orientations tried by normal check is unnecessary: left normal is +90deg)
      mb.quad(V(pr, py), V(qr, qy), V(ql, qy), V(pl, py), top)
      mb.quad(V(pl, pyb), V(ql, qyb), V(qr, qyb), V(pr, pyb), dark) // underside
      // sides + parapets
      const rail = b.rail ? 0.3 : 1.0
      mb.quad(V(pl, pyb), V(pl, py + rail), V(ql, qy + rail), V(ql, qyb), concrete)
      mb.quad(V(pr, pyb), V(qr, qyb), V(qr, qy + rail), V(pr, py + rail), concrete)
      mb.quad(V(pl, py), V(ql, qy), V(ql, qy + rail), V(pl, py + rail), concrete)
      mb.quad(V(pr, py + rail), V(qr, qy + rail), V(qr, qy), V(pr, py), concrete)
      // piers roughly every 28 m where the deck is well above the ground
      const seg = Math.hypot(q[0] - p[0], q[1] - p[1])
      const k0 = Math.floor(along / 28), k1 = Math.floor((along + seg) / 28)
      along += seg
      if (k1 > k0 && i > 0) {
        const g = terrainHeight(world, q[0], q[1])
        if (q[2] - g > 3) {
          const s = Math.min(1.2, hw * 0.4), t = hw * 0.6
          const d = [(q[0] - p[0]) / seg, (q[1] - p[1]) / seg]
          const c = [q[0], q[1]]
          const corner = (a, bb) => [c[0] + d[0] * a + nq[0] * bb, c[1] + d[1] * a + nq[1] * bb]
          const ring = [corner(-s, -t), corner(s, -t), corner(s, t), corner(-s, t)]
          for (let r = 0; r < 4; r++) {
            const A = ring[r], B = ring[(r + 1) % 4]
            mb.quad(V(A, g - 1), V(A, q[2] - 1.1), V(B, q[2] - 1.1), V(B, g - 1), dark)
            mb.quad(V(B, g - 1), V(B, q[2] - 1.1), V(A, q[2] - 1.1), V(A, g - 1), dark)
          }
        }
      }
    }
  }
  return mb.count ? mb.geometry() : null
}

/** Instance matrices/colours for low-poly trees. Returns {deciduous, conifer} data. */
export function layoutTrees(world) {
  const { xz, size, count } = world.trees
  const out = { deciduous: [], conifer: [] }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)
  for (let i = 0; i < count; i++) {
    const x = xz[2 * i] / 4, z = xz[2 * i + 1] / 4, r = size[i] / 255
    if (world.footprints.at(x, z) >= 0) continue
    const conifer = (size[i] * 7) % 10 < 2
    const h = 7 + r * 10
    q.setFromAxisAngle(up, r * 40)
    s.set(h * (conifer ? 0.3 : 0.45), h, h * (conifer ? 0.3 : 0.45))
    p.set(x, terrainHeight(world, x, z) - 0.3, z)
    m.compose(p, q, s)
    const g = 0.75 + ((size[i] * 13) % 50) / 100
    const col = conifer ? [52 * g, 100 * g, 58 * g] : [80 * g, 124 * g, 54 * g]
    ;(conifer ? out.conifer : out.deciduous).push({ matrix: m.clone(), color: new THREE.Color(...lin(col)) })
  }
  return out
}

/** Unit tree geometries (1 m tall), vertex-coloured trunk + crown. */
export function treeGeometries() {
  const trunkCol = new THREE.Color(...lin([90, 70, 52]))
  const white = new THREE.Color(1, 1, 1)
  const paint = (g, c) => {
    const n = g.getAttribute('position').count
    const a = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) { a[3 * i] = c.r; a[3 * i + 1] = c.g; a[3 * i + 2] = c.b }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3))
    return g.toNonIndexed()
  }
  const trunk = () => paint(new THREE.CylinderGeometry(0.06, 0.09, 0.35, 4).translate(0, 0.175, 0).toNonIndexed(), trunkCol)
  const blob = paint(new THREE.IcosahedronGeometry(0.5, 0).scale(1, 0.8, 1).translate(0, 0.62, 0).toNonIndexed(), white)
  const cone = paint(new THREE.ConeGeometry(0.5, 0.85, 6).translate(0, 0.57, 0).toNonIndexed(), white)
  return { deciduous: merge([trunk(), blob]), conifer: merge([trunk(), cone]) }
}

function merge(geos) {
  const attrs = ['position', 'normal', 'color']
  const out = new THREE.BufferGeometry()
  for (const a of attrs) {
    const parts = geos.map((g) => g.getAttribute(a).array)
    const arr = new Float32Array(parts.reduce((s, p) => s + p.length, 0))
    let o = 0
    for (const p of parts) { arr.set(p, o); o += p.length }
    out.setAttribute(a, new THREE.BufferAttribute(arr, 3))
  }
  out.computeVertexNormals()
  return out
}
