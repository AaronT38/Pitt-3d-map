// 2D collision against building footprints and deck lookup for bridges,
// both backed by a uniform spatial hash.
const CELL = 32

export class SpatialHash {
  constructor() { this.m = new Map() }
  key(i, j) { return i * 100003 + j }
  insert(id, x0, z0, x1, z1) {
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
      for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
        const k = this.key(i, j)
        let a = this.m.get(k)
        if (!a) this.m.set(k, (a = []))
        a.push(id)
      }
  }
  query(x, z) { return this.m.get(this.key(Math.floor(x / CELL), Math.floor(z / CELL))) || [] }
}

function insidePoly(ring, x, z) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j]
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}

function closestOnSeg(ax, az, bx, bz, x, z) {
  const dx = bx - ax, dz = bz - az
  const L2 = dx * dx + dz * dz || 1e-9
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2))
  return [ax + t * dx, az + t * dz, t]
}

export class FootprintIndex {
  /** items: [{ring: [[x,z],...], bottom, top}] */
  constructor(items) {
    this.items = items
    this.hash = new SpatialHash()
    items.forEach((it, id) => {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
      for (const [x, z] of it.ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z) }
      this.hash.insert(id, x0 - 1, z0 - 1, x1 + 1, z1 + 1)
    })
  }
  /** index of the footprint containing (x,z), or -1 */
  at(x, z) {
    for (const id of this.hash.query(x, z)) if (insidePoly(this.items[id].ring, x, z)) return id
    return -1
  }
  /** index of a footprint whose solid contains the 3D point, or -1 */
  hit(x, y, z) {
    for (const id of this.hash.query(x, z)) {
      const it = this.items[id]
      if (y >= it.bottom && y <= it.top && insidePoly(it.ring, x, z)) return id
    }
    return -1
  }
  /** Push a body (feet at p.y, ~1.8 m tall) out of any footprint it overlaps. Mutates p. */
  resolve(p, radius) {
    for (let iter = 0; iter < 3; iter++) {
      let moved = false
      for (const id of this.hash.query(p.x, p.z)) {
        const it = this.items[id]
        if (it.top < p.y + 0.4 || it.bottom > p.y + 1.8) continue
        const ring = it.ring
        let best = Infinity, bx = 0, bz = 0
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const [cx, cz] = closestOnSeg(ring[j][0], ring[j][1], ring[i][0], ring[i][1], p.x, p.z)
          const d = Math.hypot(p.x - cx, p.z - cz)
          if (d < best) { best = d; bx = cx; bz = cz }
        }
        const inside = insidePoly(ring, p.x, p.z)
        if (!inside && best >= radius) continue
        let nx = p.x - bx, nz = p.z - bz
        const L = Math.hypot(nx, nz) || 1e-9
        nx /= L; nz /= L
        if (inside) { nx = -nx; nz = -nz }
        p.x = bx + nx * radius
        p.z = bz + nz * radius
        moved = true
      }
      if (!moved) break
    }
    return p
  }
}

export class BridgeIndex {
  /** bridges: [{w, pts: [[x,z,y],...]}] */
  constructor(bridges) {
    this.segs = []
    this.hash = new SpatialHash()
    for (const b of bridges) {
      for (let i = 0; i + 1 < b.pts.length; i++) {
        const [ax, az, ay] = b.pts[i], [bx, bz, by] = b.pts[i + 1]
        const id = this.segs.length
        this.segs.push({ ax, az, ay, bx, bz, by, hw: b.w / 2 })
        const r = b.w / 2 + 1
        this.hash.insert(id, Math.min(ax, bx) - r, Math.min(az, bz) - r, Math.max(ax, bx) + r, Math.max(az, bz) + r)
      }
    }
  }
  /** Deck height under (x,z) reachable from feetY (step up <= 1 m), else null. */
  deckAt(x, z, feetY) {
    let best = null
    for (const id of this.hash.query(x, z)) {
      const s = this.segs[id]
      const [cx, cz, t] = closestOnSeg(s.ax, s.az, s.bx, s.bz, x, z)
      if (Math.hypot(x - cx, z - cz) > s.hw) continue
      const y = s.ay + (s.by - s.ay) * t
      if (y <= feetY + 1.0 && (best === null || y > best)) best = y
    }
    return best
  }
}

export class StreetIndex {
  /** lines: [[nameIdx, x0,z0, x1,z1, ...], ...] */
  constructor(names, lines) {
    this.names = names
    this.segs = []
    this.hash = new SpatialHash()
    for (const l of lines) {
      for (let i = 1; i + 3 < l.length; i += 2) {
        const id = this.segs.length
        const s = [l[0], l[i], l[i + 1], l[i + 2], l[i + 3]]
        this.segs.push(s)
        this.hash.insert(id, Math.min(s[1], s[3]) - 30, Math.min(s[2], s[4]) - 30, Math.max(s[1], s[3]) + 30, Math.max(s[2], s[4]) + 30)
      }
    }
  }
  /** name of the nearest street within maxDist metres, or null */
  nearest(x, z, maxDist = 30) {
    let best = maxDist, name = null
    for (const id of this.hash.query(x, z)) {
      const s = this.segs[id]
      const [cx, cz] = closestOnSeg(s[1], s[2], s[3], s[4], x, z)
      const d = Math.hypot(x - cx, z - cz)
      if (d < best) { best = d; name = this.names[s[0]] }
    }
    return name
  }
}
