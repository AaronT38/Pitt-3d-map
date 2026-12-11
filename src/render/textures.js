import * as THREE from 'three'

// Tiny procedural pixel textures (no external assets). Facades are drawn light
// and neutral so the per-building vertex colour tints them; windows stay dark.
function makeTex(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const g = c.getContext('2d')
  draw(g, w, h)
  const t = new THREE.CanvasTexture(c)
  t.magFilter = THREE.NearestFilter
  t.minFilter = THREE.NearestMipmapNearestFilter
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

let seed = 1
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
const px = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h) }
const gray = (v) => `rgb(${v},${v},${v})`

function window_(g, x, y, w, h, frame = '#f4f2ec', glass = '#2c3a4e') {
  px(g, x - 1, y - 1, w + 2, h + 2, frame)
  px(g, x, y, w, h, glass)
  px(g, x, y, w, 2, '#4a5a72')
  px(g, x + (w >> 1), y, 1, h, frame)
}

export function makeTextures() {
  seed = 7
  const T = {}
  // 0 brick
  T[0] = makeTex(32, 32, (g) => {
    px(g, 0, 0, 32, 32, gray(232))
    for (let y = 0; y < 32; y += 4) {
      px(g, 0, y, 32, 1, gray(196))
      for (let x = (y / 4) % 2 ? 0 : 4; x < 32; x += 8) px(g, x, y, 1, 4, gray(204))
      for (let x = 0; x < 32; x += 2) if (rnd() < 0.25) px(g, x, y + 1 + ((rnd() * 3) | 0), 2, 1, gray(218 + ((rnd() * 20) | 0)))
    }
    px(g, 9, 6, 14, 2, gray(246))
    window_(g, 10, 9, 12, 16)
    px(g, 9, 26, 14, 2, gray(246))
  })
  // 1 limestone (gothic windows)
  T[1] = makeTex(32, 32, (g) => {
    px(g, 0, 0, 32, 32, gray(240))
    for (let y = 0; y < 32; y += 8) px(g, 0, y, 32, 1, gray(222))
    for (let x = 0; x < 32; x += 16) px(g, x, 0, 1, 32, gray(226))
    px(g, 0, 0, 3, 32, gray(250)); px(g, 29, 0, 3, 32, gray(214))
    px(g, 12, 8, 8, 20, '#28323f')
    px(g, 13, 6, 6, 2, '#28323f'); px(g, 14, 4, 4, 2, '#28323f'); px(g, 15, 3, 2, 1, '#28323f')
    px(g, 16, 8, 1, 20, gray(200))
  })
  // 2 siding (houses)
  T[2] = makeTex(32, 32, (g) => {
    px(g, 0, 0, 32, 32, gray(240))
    for (let y = 1; y < 32; y += 3) px(g, 0, y, 32, 1, gray(212))
    window_(g, 9, 8, 14, 16, '#ffffff', '#33404f')
    px(g, 7, 8, 2, 16, gray(170)); px(g, 23, 8, 2, 16, gray(170))
  })
  // 3 glass curtain wall
  T[3] = makeTex(16, 16, (g) => {
    px(g, 0, 0, 16, 16, '#c8d6e4')
    px(g, 0, 0, 16, 1, gray(240)); px(g, 0, 0, 1, 16, gray(236)); px(g, 8, 0, 1, 16, gray(236))
    px(g, 1, 12, 15, 4, gray(150))
    px(g, 2, 2, 3, 1, '#eef4fa')
  })
  // 4 concrete with ribbon windows
  T[4] = makeTex(32, 32, (g) => {
    px(g, 0, 0, 32, 32, gray(234))
    for (let i = 0; i < 40; i++) px(g, (rnd() * 32) | 0, (rnd() * 32) | 0, 1, 1, gray(210 + ((rnd() * 20) | 0)))
    px(g, 0, 10, 32, 13, '#303c4c'); px(g, 0, 10, 32, 2, '#55657a')
    for (let x = 0; x < 32; x += 8) px(g, x, 10, 2, 13, gray(220))
  })
  // 5 glasshouse
  T[5] = makeTex(16, 16, (g) => {
    px(g, 0, 0, 16, 16, '#dcefea')
    for (let i = 0; i < 16; i += 4) { px(g, i, 0, 1, 16, '#ffffff'); px(g, 0, i, 16, 1, '#ffffff') }
    px(g, 1, 1, 2, 1, '#ffffff')
  })
  // 6 parking deck
  T[6] = makeTex(32, 32, (g) => {
    px(g, 0, 0, 32, 32, gray(232))
    px(g, 0, 12, 32, 14, '#2a2a2c')
    for (let x = 0; x < 32; x += 16) px(g, x, 12, 3, 14, gray(220))
    px(g, 0, 12, 32, 1, gray(180))
  })
  T.roof = makeTex(16, 16, (g) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) px(g, x, y, 1, 1, gray(205 + ((rnd() * 30) | 0)))
    px(g, 0, 0, 16, 1, gray(240)); px(g, 0, 0, 1, 16, gray(240))
  })
  T.shingle = makeTex(16, 16, (g) => {
    for (let y = 0; y < 16; y += 2) {
      px(g, 0, y, 16, 2, gray(200 + ((rnd() * 40) | 0)))
      px(g, 0, y + 1, 16, 1, gray(150))
      for (let x = (y / 2) % 2 ? 2 : 0; x < 16; x += 4) px(g, x, y, 1, 2, gray(160))
    }
  })
  return T
}
