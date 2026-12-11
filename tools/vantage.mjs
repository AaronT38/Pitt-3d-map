// Find ground-level spots inside the outline with a clear line of sight to Downtown towers.
//   node tools/vantage.mjs
import fs from 'node:fs'
import { HeightGrid, terrainHeight } from '../src/world/terrain.js'
import { parseBuildings } from '../src/world/loadWorld.js'
import { FootprintIndex, StreetIndex } from '../src/world/collision.js'
import { makeGeo } from '../src/world/geo.js'

const D = 'public/data/'
const meta = JSON.parse(fs.readFileSync(D + 'meta.json'))
const buf = (f) => { const b = fs.readFileSync(D + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }
const world = {
  inner: new HeightGrid(meta.inner, new Uint16Array(buf(meta.inner.file))),
  outer: new HeightGrid(meta.outer, new Uint16Array(buf(meta.outer.file))),
}
const names = JSON.parse(fs.readFileSync(D + 'names.json'))
const roads = JSON.parse(fs.readFileSync(D + 'roads.json'))
const B = parseBuildings(buf(meta.buildings.file), meta.buildings)
const fp = new FootprintIndex(B.map((b) => ({ ring: b.rings[0], bottom: b.bottom, top: b.top })))
const streets = new StreetIndex(roads.streets, roads.lines)
const geo = makeGeo(meta.origin)
const targets = ['U.S. Steel Tower', 'BNY Mellon Center', 'One PPG Place', 'Gulf Tower', 'Fifth Avenue Place'].map((n) => {
  const i = names.indexOf(n); const bs = B.filter((b) => b.name === i)
  const b = bs.reduce((a, c) => (c.top > a.top ? c : a))
  const cx = b.rings[0].reduce((s, p) => s + p[0], 0) / b.rings[0].length
  const cz = b.rings[0].reduce((s, p) => s + p[1], 0) / b.rings[0].length
  return { n, x: cx, z: cz, y: b.bottom + (b.top - b.bottom) * 0.6, id: B.indexOf(b) }
})
function inside(poly, x, z) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c } return c }
function visible(x, y, z, t) {
  const dx = t.x - x, dy = t.y - y, dz = t.z - z, L = Math.hypot(dx, dz)
  for (let s = 8; s < L - 150; s += 8) {
    const f = s / L, px = x + dx * f, py = y + dy * f, pz = z + dz * f
    if (terrainHeight(world, px, pz) > py) return false
    const h = fp.hit(px, py, pz)
    if (h >= 0 && h !== t.id) return false
  }
  return true
}
const res = []
const [x0, z0, x1, z1] = meta.outline.reduce((a, [x, z]) => [Math.min(a[0], x), Math.min(a[1], z), Math.max(a[2], x), Math.max(a[3], z)], [1e9, 1e9, -1e9, -1e9])
for (let x = x0; x < x1; x += 15) for (let z = z0; z < z1; z += 15) {
  if (!inside(meta.outline, x, z) || fp.at(x, z) >= 0) continue
  const y = terrainHeight(world, x, z) + 1.7
  const v = targets.filter((t) => visible(x, y, z, t)).length
  if (v >= 3) res.push({ x, z, v, y })
}
res.sort((a, b) => b.v - a.v || b.y - a.y)
console.log('spots with >=3 towers visible:', res.length)
for (const r of res.slice(0, 25)) {
  const [lon, lat] = geo.toLonLat(r.x, r.z)
  console.log(r.v, lon.toFixed(5), lat.toFixed(5), 'elev', (r.y + 200).toFixed(0), streets.nearest(r.x, r.z, 60))
}
