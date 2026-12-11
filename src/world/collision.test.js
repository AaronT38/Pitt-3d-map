import { describe, it, expect } from 'vitest'
import { FootprintIndex, BridgeIndex, StreetIndex } from './collision.js'

const square = { ring: [[0, 0], [10, 0], [10, 10], [0, 10]], bottom: -1, top: 20 }

describe('FootprintIndex', () => {
  const idx = new FootprintIndex([square])
  it('pushes point out of square', () => {
    const p = { x: 2, y: 0, z: 5 }
    idx.resolve(p, 0.4)
    expect(p.x).toBeCloseTo(-0.4, 3)
    expect(p.z).toBeCloseTo(5)
  })
  it('pushes a point grazing an edge out to the radius', () => {
    const p = { x: 10.1, y: 0, z: 5 }
    idx.resolve(p, 0.4)
    expect(p.x).toBeCloseTo(10.4, 3)
  })
  it('ignores buildings entirely below the feet', () => {
    const p = { x: 5, y: 25, z: 5 }
    idx.resolve(p, 0.4)
    expect(p.x).toBe(5)
  })
  it('finds the building under a point', () => {
    expect(idx.at(5, 5)).toBe(0)
    expect(idx.at(50, 5)).toBe(-1)
  })
})

describe('BridgeIndex', () => {
  // deck from (0,0) at y=10 to (100,0) at y=20, 8 m wide, over a valley at y=0
  const bi = new BridgeIndex([{ w: 8, pts: [[0, 0, 10], [100, 0, 20]] }])
  it('bridge deck height wins over valley', () => {
    expect(bi.deckAt(50, 1, 15.2)).toBeCloseTo(15)
  })
  it('ignores decks far above the feet (walking underneath)', () => {
    expect(bi.deckAt(50, 1, 0)).toBe(null)
  })
  it('ignores points beside the deck', () => {
    expect(bi.deckAt(50, 10, 15)).toBe(null)
  })
})

describe('StreetIndex', () => {
  const si = new StreetIndex(['Forbes Avenue', 'Fifth Avenue'], [[0, 0, 0, 100, 0], [1, 0, 50, 100, 50]])
  it('names the nearest street', () => {
    expect(si.nearest(50, 10)).toBe('Forbes Avenue')
    expect(si.nearest(50, 40)).toBe('Fifth Avenue')
    expect(si.nearest(50, 500)).toBe(null)
  })
  it('hit() respects building height', () => {
    const idx = new FootprintIndex([square])
    expect(idx.hit(5, 10, 5)).toBe(0)
    expect(idx.hit(5, 30, 5)).toBe(-1)
  })
})
