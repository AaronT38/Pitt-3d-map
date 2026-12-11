import { describe, it, expect } from 'vitest'
import { buildBuildings } from './buildGeometry.js'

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
