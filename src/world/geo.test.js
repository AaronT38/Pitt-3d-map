import { describe, it, expect } from 'vitest'
import { makeGeo } from './geo.js'

describe('makeGeo', () => {
  const g = makeGeo({ lon: -79.95319, lat: 40.44431, mPerDegLon: 84800, mPerDegLat: 111040, yOffset: 200 })
  it('round-trips', () => {
    const [x, z] = g.fromLonLat(-80.0, 40.45)
    const [lo, la] = g.toLonLat(x, z)
    expect(lo).toBeCloseTo(-80.0, 9)
    expect(la).toBeCloseTo(40.45, 9)
  })
  it('north is -z, east is +x', () => {
    expect(g.fromLonLat(-79.95319, 40.45)[1]).toBeLessThan(0)
    expect(g.fromLonLat(-79.9, 40.44431)[0]).toBeGreaterThan(0)
    expect(g.elevation(80)).toBe(280)
  })
})
