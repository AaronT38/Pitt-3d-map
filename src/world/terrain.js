// Height grids baked by tools/bake.py. Triangulation must match the mesh in
// components/Terrain.jsx: each cell (a=i,j b=i+1,j c=i,j+1 d=i+1,j+1) is split
// along a-d into triangles (a,d,b) and (a,c,d).
export class HeightGrid {
  constructor(meta, q) {
    Object.assign(this, { x0: meta.x0, z0: meta.z0, dx: meta.dx, nx: meta.nx, nz: meta.nz })
    this.h = new Float32Array(q.length)
    for (let i = 0; i < q.length; i++) this.h[i] = q[i] * meta.scale + meta.base
    this.x1 = this.x0 + (this.nx - 1) * this.dx
    this.z1 = this.z0 + (this.nz - 1) * this.dx
  }
  contains(x, z) {
    return x >= this.x0 && x <= this.x1 && z >= this.z0 && z <= this.z1
  }
  heightAt(x, z) {
    const fx = (Math.min(Math.max(x, this.x0), this.x1) - this.x0) / this.dx
    const fz = (Math.min(Math.max(z, this.z0), this.z1) - this.z0) / this.dx
    const i = Math.min(Math.floor(fx), this.nx - 2)
    const j = Math.min(Math.floor(fz), this.nz - 2)
    const u = fx - i, v = fz - j, h = this.h, n = this.nx
    const a = h[j * n + i], b = h[j * n + i + 1], c = h[(j + 1) * n + i], d = h[(j + 1) * n + i + 1]
    return u >= v ? a + u * (b - a) + v * (d - b) : a + v * (c - a) + u * (d - c)
  }
}

export function terrainHeight(world, x, z) {
  return world.inner.contains(x, z) ? world.inner.heightAt(x, z) : world.outer.heightAt(x, z)
}
