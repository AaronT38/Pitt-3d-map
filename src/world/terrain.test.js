import { describe, it, expect } from 'vitest'
import { HeightGrid } from './terrain.js'

// 3x3 grid, dx 10, heights in decimetres above base
const meta = { x0: 0, z0: 0, dx: 10, nx: 3, nz: 3, base: -50, scale: 0.1 }
const q = new Uint16Array([
  0, 100, 200,
  100, 200, 300,
  200, 300, 400,
])

describe('HeightGrid', () => {
  const g = new HeightGrid(meta, q)
  it('matches vertex heights', () => {
    expect(g.heightAt(0, 0)).toBeCloseTo(-50)
    expect(g.heightAt(10, 0)).toBeCloseTo(-40)
    expect(g.heightAt(20, 20)).toBeCloseTo(-10)
  })
  it('interpolates on the a-b-d / a-c-d split', () => {
    // planar data -> any split gives the plane
    expect(g.heightAt(5, 5)).toBeCloseTo(-40)
    const g2 = new HeightGrid({ ...meta, nx: 2, nz: 2 }, new Uint16Array([0, 0, 0, 100]))
    // u>=v: triangle a,b,d -> h = a + u(b-a) + v(d-b) = 0 + 0 + 0.25*10
    expect(g2.heightAt(5, 2.5) - -50).toBeCloseTo(2.5)
    // u<v: triangle a,c,d -> h = a + v(c-a) + u(d-c) = 0.25*10
    expect(g2.heightAt(2.5, 5) - -50).toBeCloseTo(2.5)
  })
  it('clamps outside grid', () => {
    expect(g.heightAt(-100, -100)).toBeCloseTo(-50)
    expect(g.heightAt(1000, 1000)).toBeCloseTo(-10)
    expect(g.contains(-1, 5)).toBe(false)
    expect(g.contains(5, 5)).toBe(true)
  })
})
