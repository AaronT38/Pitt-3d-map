// Growable vertex buffers -> THREE.BufferGeometry.
import * as THREE from 'three'

class Grow {
  constructor(n = 4096) { this.a = new Float32Array(n); this.n = 0 }
  push(...v) {
    if (this.n + v.length > this.a.length) {
      const b = new Float32Array(Math.max(this.a.length * 2, this.n + v.length))
      b.set(this.a); this.a = b
    }
    for (let i = 0; i < v.length; i++) this.a[this.n++] = v[i]
  }
  get view() { return this.a.subarray(0, this.n) }
}

export class MeshBuffer {
  constructor() { this.pos = new Grow(); this.uv = new Grow(); this.col = new Grow(); this.tag = [] }
  get count() { return this.pos.n / 3 }
  vert(x, y, z, u, v, c) {
    this.pos.push(x, y, z); this.uv.push(u, v); this.col.push(c[0], c[1], c[2])
  }
  /** Triangle; flips winding so the face normal points along `want` (+1 up / outward), if given. */
  tri(a, b, c, col) {
    this.vert(...a, col); this.vert(...b, col); this.vert(...c, col)
  }
  /** Quad a-b-c-d (counter-clockwise when seen from the front). Each corner: [x,y,z,u,v]. */
  quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col) }
  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.view.slice(), 3))
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.view.slice(), 2))
    g.setAttribute('color', new THREE.BufferAttribute(this.col.view.slice(), 3))
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }
}
