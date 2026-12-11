import { describe, it, expect } from 'vitest'
import { buildBuildings, insetRing, M, ROOF } from './buildGeometry.js'

const box = (ring, extra = {}) => ({ rings: [ring], bottom: 0, top: 10, mat: 0, roof: 0, color: [200, 100, 80], name: -1, ...extra })

function normalsOf(g) {
  const n = g.getAttribute('normal').array, p = g.getAttribute('position').array
  return { n, p }
}

describe('buildBuildings', () => {
  it('walls face outward whatever the ring orientation', () => {
    for (const ring of [[[0, 0], [10, 0], [10, 10], [0, 10]], [[0, 10], [10, 10], [10, 0], [0, 0]]]) {
      const { walls } = buildBuildings([box(ring)])
      const { n, p } = normalsOf(walls[0])
      for (let i = 0; i < n.length; i += 3) {
        const dx = p[i] - 5, dz = p[i + 2] - 5 // from centre to vertex
        expect(n[i] * dx + n[i + 2] * dz).toBeGreaterThan(0)
      }
    }
  })
  it('flat roofs face up and sit at the top', () => {
    const { roof } = buildBuildings([box([[0, 0], [10, 0], [10, 10], [0, 10]])])
    const { n, p } = normalsOf(roof)
    for (let i = 0; i < n.length; i += 3) { expect(n[i + 1]).toBeCloseTo(1); expect(p[i + 1]).toBe(10) }
  })
  it('gabled houses get a ridge at the top height', () => {
    const { shingle } = buildBuildings([box([[0, 0], [12, 0], [12, 6], [0, 6]], { roof: 1, mat: 2 })])
    const p = shingle.getAttribute('position').array
    let maxY = -Infinity
    for (let i = 1; i < p.length; i += 3) maxY = Math.max(maxY, p[i])
    expect(maxY).toBe(10)
    const n = shingle.getAttribute('normal').array
    for (let i = 1; i < n.length; i += 3) expect(n[i]).toBeGreaterThan(0.3)
  })
})

describe('landmark geometry features', () => {
  const sq = [[0, 0], [10, 0], [10, 10], [0, 10]]
  it('cantilevered volumes get a downward-facing soffit at their bottom', () => {
    const { roof } = buildBuildings([box(sq, { bottom: 5, roof: ROOF.CAP_BOTTOM })])
    const n = roof.getAttribute('normal').array, p = roof.getAttribute('position').array
    let down = 0
    for (let i = 0; i < n.length; i += 3) if (n[i + 1] < -0.99) { down++; expect(p[i + 1]).toBe(5) }
    expect(down).toBeGreaterThan(0)
  })
  it('domes rise above the wall top and face up', () => {
    const ring = Array.from({ length: 24 }, (_, i) => [20 * Math.cos((i / 24) * 2 * Math.PI), 20 * Math.sin((i / 24) * 2 * Math.PI)])
    const { roof } = buildBuildings([box(ring, { roof: ROOF.DOME, mat: M.ARENA_DRUM })])
    const n = roof.getAttribute('normal').array, p = roof.getAttribute('position').array
    let maxY = 0
    for (let i = 0; i < n.length; i += 3) { expect(n[i + 1]).toBeGreaterThan(0); maxY = Math.max(maxY, p[i + 1]) }
    expect(maxY).toBeGreaterThan(12)
  })
  it('full-height facades map v from 0 at the bottom to 1 at the top', () => {
    const { walls } = buildBuildings([box(sq, { mat: M.CHAPEL, top: 30 })])
    const uv = walls[M.CHAPEL].getAttribute('uv').array, p = walls[M.CHAPEL].getAttribute('position').array
    for (let i = 0, k = 0; i < uv.length; i += 2, k += 3) expect(uv[i + 1]).toBe(p[k + 1] === 30 ? 1 : 0)
  })
  it('steep gables rise higher than ordinary ones', () => {
    const r = [[0, 0], [30, 0], [30, 16], [0, 16]]
    const top = (g) => { const p = g.getAttribute('position').array; let m = 1e9; for (let i = 1; i < p.length; i += 3) m = Math.min(m, p[i]); return m }
    const steep = buildBuildings([box(r, { roof: ROOF.GABLE | ROOF.STEEP, top: 30 })]).shingle
    const plain = buildBuildings([box(r, { roof: ROOF.GABLE, top: 30 })]).shingle
    expect(top(steep)).toBeLessThan(top(plain)) // eaves lower -> steeper roof
  })
  it('green-roof flag paints the roof green even on stone', () => {
    const { roof } = buildBuildings([box(sq, { mat: M.PLAIN_STONE, roof: ROOF.GREEN, color: [244, 242, 236] })])
    const c = roof.getAttribute('color').array
    for (let i = 0; i < c.length; i += 3) expect(c[i + 1]).toBeGreaterThan(c[i] * 1.2)
  })
  it('new tower and board-formed materials get their own wall meshes', () => {
    const { walls } = buildBuildings([box(sq, { mat: M.TOWER }), box(sq, { mat: M.BOARD })])
    expect(walls[M.TOWER]).toBeTruthy()
    expect(walls[M.BOARD]).toBeTruthy()
  })
  it('insetRing moves every corner inward by d for either winding', () => {
    for (const r of [sq, sq.slice().reverse()]) {
      const inn = insetRing(r, 2)
      for (const [x, z] of inn) { expect(x).toBeCloseTo(x < 5 ? 2 : 8); expect(z).toBeCloseTo(z < 5 ? 2 : 8) }
    }
  })
  it('hipped roofs go to the tile mesh, rise above the eaves, and face up', () => {
    const r = [[0, 0], [30, 0], [30, 14], [0, 14]]
    const { shingle } = buildBuildings([box(r, { roof: ROOF.HIP, mat: M.RENAISSANCE })])
    const n = shingle.getAttribute('normal').array, p = shingle.getAttribute('position').array
    let maxY = 0
    for (let i = 0; i < n.length; i += 3) { expect(n[i + 1]).toBeGreaterThan(0); maxY = Math.max(maxY, p[i + 1]) }
    expect(maxY).toBeGreaterThan(11.5)
    const peak = buildBuildings([box(r, { roof: ROOF.HIP | ROOF.PEAK })]).shingle.getAttribute('position').array
    let pk = 0
    for (let i = 1; i < peak.length; i += 3) pk = Math.max(pk, peak[i])
    expect(pk).toBeGreaterThan(maxY) // pointed hip rises higher
  })
})
