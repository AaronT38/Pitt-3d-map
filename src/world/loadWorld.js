import { HeightGrid } from './terrain.js'
import { FootprintIndex, BridgeIndex, StreetIndex } from './collision.js'
import { makeGeo } from './geo.js'

const TYPES = { uint8: Uint8Array, uint16: Uint16Array, int16: Int16Array, float32: Float32Array, int32: Int32Array }

/** Binary payloads are stored as {"encoding":"base64","data":"..."} JSON. */
export function decodeB64(obj) {
  const s = atob(obj.data)
  const u = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i)
  return u.buffer
}

async function get(url, kind, onLoaded) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`Failed to load ${url} (${r.status})`)
  const j = await r.json()
  onLoaded?.()
  return kind === 'bin' ? decodeB64(j) : j
}

/** Parse buildings.bin into [{rings: [[[x,z],...], ...], bottom, top, mat, roof, color:[r,g,b], name}] */
export function parseBuildings(buf, info) {
  const a = {}
  for (const [k, l] of Object.entries(info.layout)) a[k] = new TYPES[l.type](buf, l.offset, l.length)
  const s = info.coordScale
  const out = new Array(info.count)
  let r = 0, c = 0
  for (let b = 0; b < info.count; b++) {
    const rings = []
    for (let k = 0; k < a.ringCount[b]; k++) {
      const n = a.ringLen[r++]
      const ring = new Array(n)
      for (let i = 0; i < n; i++, c += 2) ring[i] = [a.coords[c] * s, a.coords[c + 1] * s]
      rings.push(ring)
    }
    out[b] = {
      rings, bottom: a.bottom[b], top: a.top[b], mat: a.mat[b], roof: a.roof[b],
      color: [a.color[3 * b], a.color[3 * b + 1], a.color[3 * b + 2]], name: a.name[b],
    }
  }
  return out
}

export async function loadWorld(base, onProgress) {
  let done = 0
  const total = 7
  const tick = () => onProgress?.(++done / total)
  const meta = await get(base + 'meta.json', 'json', tick)
  const [inBin, outBin, bBin, names, roads, treeBin] = await Promise.all([
    get(base + meta.inner.file, 'bin', tick),
    get(base + meta.outer.file, 'bin', tick),
    get(base + meta.buildings.file, 'bin', tick),
    get(base + 'names.json', 'json', tick),
    get(base + 'roads.json', 'json', tick),
    get(base + meta.trees.file, 'bin', tick),
  ])
  const buildings = parseBuildings(bBin, meta.buildings)
  const n = meta.trees.count
  const trees = { xz: new Int16Array(treeBin, 0, n * 2), size: new Uint8Array(treeBin, n * 4, n), count: n }
  return {
    base, meta, names, roads, buildings, trees,
    geo: makeGeo(meta.origin),
    inner: new HeightGrid(meta.inner, new Uint16Array(inBin)),
    outer: new HeightGrid(meta.outer, new Uint16Array(outBin)),
    footprints: new FootprintIndex(buildings.map((b) => ({ ring: b.rings[0], bottom: b.bottom, top: b.top }))),
    bridgeIndex: new BridgeIndex(roads.bridges),
    streets: new StreetIndex(roads.streets, roads.lines),
  }
}
