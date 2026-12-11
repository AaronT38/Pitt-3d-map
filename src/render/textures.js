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
  // 7 brutalist precast (Posvar): ribbon windows under a projecting lip, sloped spandrel below
  T[7] = makeTex(32, 32, (g) => {
    px(g, 0, 0, 32, 32, gray(226))
    px(g, 0, 0, 32, 4, gray(238)); px(g, 0, 4, 32, 1, gray(176))
    px(g, 0, 7, 32, 2, gray(150))
    px(g, 0, 9, 32, 11, '#2a323e'); px(g, 0, 9, 32, 1, '#47566a')
    for (let x = 0; x < 32; x += 8) px(g, x, 9, 1, 11, gray(120))
    for (let y = 20; y < 28; y++) px(g, 0, y, 32, 1, gray(176 + (y - 20) * 7))
    px(g, 0, 0, 1, 32, gray(204)); px(g, 16, 0, 1, 4, gray(214)); px(g, 16, 20, 1, 12, gray(214))
  })
  // 8 gothic limestone (Cathedral of Learning). The piers are real geometry now, so the texture is the
  //   recessed bay between them: a continuous dark window channel, carved quatrefoil spandrels
  //   between storeys, thin stone mullions. From a distance it reads as vertical stripes.
  T[8] = makeTex(32, 32, (g) => {
    px(g, 0, 0, 32, 32, gray(228))
    px(g, 0, 0, 5, 32, gray(240)); px(g, 27, 0, 5, 32, gray(236)); px(g, 5, 0, 1, 32, gray(190)); px(g, 26, 0, 1, 32, gray(206))
    px(g, 6, 0, 20, 32, '#3c4554') // recessed channel
    px(g, 7, 7, 18, 19, '#2e3644'); px(g, 7, 7, 18, 1, '#56667c') // glazing
    px(g, 15, 7, 2, 19, gray(196)); px(g, 7, 16, 18, 1, gray(170)) // mullion + transom
    px(g, 8, 8, 3, 1, '#64748a'); px(g, 18, 18, 3, 1, '#64748a')
    // spandrel panel with quatrefoils
    px(g, 6, 27, 20, 5, gray(168)); px(g, 6, 0, 20, 6, gray(168))
    for (const cx of [10, 21]) { px(g, cx - 1, 1, 2, 4, gray(132)); px(g, cx - 2, 2, 4, 2, gray(132)); px(g, cx, 2, 1, 1, gray(186)) }
    px(g, 6, 6, 20, 1, gray(140))
  })
  // 9 chapel (Heinz): buttresses and one tall stained-glass lancet per bay (v spans the wall)
  T[9] = makeTex(32, 64, (g) => {
    px(g, 0, 0, 32, 64, gray(240))
    px(g, 0, 0, 5, 64, gray(252)); px(g, 5, 0, 2, 64, gray(200)); px(g, 28, 0, 4, 64, gray(232))
    const glass = ['#28408c', '#8c1e28', '#be8c28', '#1e1e32', '#2c6a8a']
    for (let y = 9; y < 56; y++) {
      const inset = y < 17 ? Math.round((17 - y) * 0.8) : 0
      for (let x = 10 + inset; x < 23 - inset; x++) px(g, x, y, 1, 1, glass[(x * 7 + y * 3 + ((x * y) % 5)) % glass.length])
    }
    px(g, 16, 13, 1, 43, gray(196)); px(g, 10, 30, 13, 1, gray(196))
    px(g, 0, 58, 32, 6, gray(222)); px(g, 0, 58, 32, 1, gray(196))
    px(g, 0, 0, 32, 3, gray(226))
  })
  // 10 classical (Soldiers & Sailors): podium, Ionic colonnade, entablature (v spans the wall)
  T[10] = makeTex(32, 64, (g) => {
    px(g, 0, 0, 32, 64, '#7c7e84')
    px(g, 15, 18, 12, 26, '#363c48'); px(g, 15, 18, 12, 1, '#5a6478')
    for (const x0 of [2]) {
      px(g, x0, 12, 9, 40, gray(246))
      for (let x = x0 + 2; x < x0 + 9; x += 2) px(g, x, 14, 1, 36, gray(226))
      px(g, x0 + 8, 12, 1, 40, gray(204))
      px(g, x0 - 1, 12, 11, 2, gray(250)); px(g, x0 - 1, 50, 11, 2, gray(236))
    }
    px(g, 0, 0, 32, 12, gray(240)); px(g, 0, 3, 32, 1, gray(208)); px(g, 0, 9, 32, 1, gray(214))
    for (let x = 1; x < 32; x += 3) px(g, x, 10, 1, 1, gray(196))
    px(g, 0, 52, 32, 12, gray(232))
    for (let y = 55; y < 64; y += 3) px(g, 0, y, 32, 1, gray(212))
  })
  // 11 arena concourse (Petersen): precast bands and big glass walls
  T[11] = makeTex(32, 32, (g) => {
    px(g, 0, 0, 32, 32, gray(236))
    px(g, 0, 6, 32, 16, '#4c5a6c')
    for (let x = 0; x < 32; x += 8) px(g, x, 6, 1, 16, gray(206))
    px(g, 0, 13, 32, 1, gray(190)); px(g, 2, 8, 3, 1, '#9fb0c4'); px(g, 19, 15, 3, 1, '#9fb0c4')
    px(g, 0, 22, 32, 1, gray(204)); px(g, 0, 5, 32, 1, gray(204))
  })
  // 12 arena drum: ribbed metal with a clerestory band under the roof edge (v spans the wall)
  T[12] = makeTex(16, 64, (g) => {
    for (let x = 0; x < 16; x++) px(g, x, 0, 1, 64, gray(x % 2 ? 236 : 196))
    px(g, 0, 0, 16, 5, gray(250)); px(g, 0, 5, 16, 1, gray(150))
    px(g, 0, 8, 16, 10, gray(255)); for (let x = 0; x < 16; x += 4) px(g, x, 8, 1, 10, gray(170))
    px(g, 0, 13, 16, 1, gray(170)); px(g, 0, 18, 16, 1, gray(150))
  })
  // 13 vertical fins (Hillman, Litchfield Towers): white precast fins, recessed windows
  T[13] = makeTex(32, 32, (g) => {
    px(g, 0, 0, 32, 32, gray(238))
    px(g, 0, 0, 8, 32, gray(252)); px(g, 8, 0, 2, 32, gray(184))
    px(g, 12, 6, 18, 22, '#36404e'); px(g, 12, 6, 18, 1, '#55637a'); px(g, 21, 6, 1, 22, gray(150))
    px(g, 10, 0, 22, 4, gray(220))
  })
  // 14 clear channel glass (Hillman addition)
  T[14] = makeTex(16, 16, (g) => {
    for (let x = 0; x < 16; x++) px(g, x, 0, 1, 16, x % 2 ? '#f2f8fc' : '#dfeaf2')
    px(g, 0, 14, 16, 2, gray(150)); px(g, 0, 0, 16, 1, '#ffffff')
    px(g, 3, 3, 1, 6, '#ffffff')
  })
  // 15 plain dressed stone
  T[15] = makeTex(16, 16, (g) => {
    px(g, 0, 0, 16, 16, gray(236))
    for (let y = 0; y < 16; y += 4) { px(g, 0, y, 16, 1, gray(206)); px(g, (y / 4) % 2 ? 8 : 0, y, 1, 4, gray(214)) }
  })
  // 16 black panel + glass (Mervis): matte black frame, reflective window panes (not tinted)
  T[16] = makeTex(32, 32, (g) => {
    px(g, 0, 0, 32, 32, '#1c1d21')
    px(g, 2, 7, 28, 19, '#5d6b7c'); px(g, 2, 7, 28, 2, '#8796a8')
    for (let x = 2; x < 30; x += 7) px(g, x, 7, 1, 19, '#14151a')
    px(g, 4, 11, 3, 1, '#a8b6c6'); px(g, 18, 18, 4, 1, '#a8b6c6')
    px(g, 0, 28, 32, 1, '#2c2e34')
  })
  // 17 Litchfield tower facet: precast spandrel, one small punched window per room per floor
  T[17] = makeTex(16, 16, (g) => {
    px(g, 0, 0, 16, 16, gray(232))
    px(g, 5, 4, 6, 8, '#2e3846'); px(g, 5, 4, 6, 1, '#4e5e74'); px(g, 4, 12, 8, 1, gray(196))
    px(g, 0, 15, 16, 1, gray(214))
  })
  // 18 board-formed concrete, windowless (David Lawrence Hall lecture block)
  T[18] = makeTex(32, 32, (g) => {
    px(g, 0, 0, 32, 32, gray(226))
    for (let y = 0; y < 32; y += 4) px(g, 0, y, 32, 1, gray(208))
    for (let i = 0; i < 60; i++) px(g, (rnd() * 32) | 0, (rnd() * 32) | 0, 2, 1, gray(212 + ((rnd() * 22) | 0)))
    px(g, 0, 0, 1, 32, gray(196)); px(g, 0, 30, 32, 2, gray(190))
  })
  // 19 Hornbostel brick (CMU): variegated buff brick, terra-cotta string course, segmental-arched windows.
  //    Drawn in true colour (buildings using it are tinted white).
  T[19] = makeTex(32, 32, (g) => {
    const buff = ['#dcc08a', '#d2b47c', '#e2c896', '#c9a970', '#d8ba84']
    for (let y = 0; y < 32; y += 2) for (let x = (y / 2) % 2 ? -3 : 0; x < 32; x += 6) px(g, x, y, 6, 2, buff[(rnd() * buff.length) | 0])
    for (let y = 1; y < 32; y += 2) px(g, 0, y, 32, 1, '#b8996a')
    px(g, 0, 0, 32, 3, '#c8784e'); px(g, 0, 3, 32, 1, '#9c5a3a') // terra-cotta band
    px(g, 9, 9, 14, 17, '#2c3442'); px(g, 10, 8, 12, 1, '#2c3442'); px(g, 12, 7, 8, 1, '#2c3442')
    px(g, 8, 7, 2, 2, '#c8784e'); px(g, 22, 7, 2, 2, '#c8784e'); px(g, 14, 5, 4, 2, '#c8784e') // arch + keystone
    px(g, 15, 9, 1, 17, '#e8e0cc'); px(g, 9, 17, 14, 1, '#e8e0cc') // mullions
    px(g, 8, 26, 16, 2, '#c8784e') // sill
    px(g, 10, 10, 3, 1, '#5a6a80')
  })
  // 20 Renaissance limestone (Frick Fine Arts): round-arched windows with keystones, string course
  T[20] = makeTex(32, 48, (g) => {
    px(g, 0, 0, 32, 48, '#eee8da')
    for (let y = 0; y < 48; y += 6) px(g, 0, y, 32, 1, '#d8d0bc')
    px(g, 0, 44, 32, 4, '#e2dac6'); px(g, 0, 43, 32, 1, '#c4bca8')
    px(g, 10, 16, 12, 22, '#323a46'); px(g, 11, 13, 10, 3, '#323a46'); px(g, 13, 11, 6, 2, '#323a46')
    px(g, 9, 13, 2, 3, '#d6cdb6'); px(g, 21, 13, 2, 3, '#d6cdb6'); px(g, 11, 10, 2, 2, '#d6cdb6'); px(g, 19, 10, 2, 2, '#d6cdb6')
    px(g, 15, 8, 2, 3, '#fbf8f0') // keystone
    px(g, 15, 13, 1, 25, '#cfc6b0'); px(g, 8, 38, 16, 2, '#d6cdb6')
    px(g, 0, 0, 3, 48, '#f6f2e8'); px(g, 29, 0, 3, 48, '#f6f2e8') // pilasters
  })
  // 21 zinc / metal panel with irregular strip windows (Gates and Hillman Centers)
  T[21] = makeTex(32, 32, (g) => {
    px(g, 0, 0, 32, 32, '#8a8884')
    for (let x = 0; x < 32; x += 4) px(g, x, 0, 1, 32, '#76746f')
    for (let y = 0; y < 32; y += 8) px(g, 0, y, 32, 1, '#9c9a95')
    px(g, 2, 10, 18, 6, '#2a3240'); px(g, 2, 10, 18, 1, '#55657a')
    px(g, 14, 22, 16, 5, '#2a3240'); px(g, 14, 22, 16, 1, '#55657a')
    px(g, 24, 3, 6, 4, '#2a3240')
  })
  // 22 Gothic base (Cathedral Commons Room storeys): one tall pointed-arch window per bay, v spans the wall
  T[22] = makeTex(32, 64, (g) => {
    px(g, 0, 0, 32, 64, gray(232))
    for (let y = 0; y < 64; y += 5) px(g, 0, y, 32, 1, gray(214))
    px(g, 0, 0, 4, 64, gray(246)); px(g, 28, 0, 4, 64, gray(242)); px(g, 4, 0, 1, 64, gray(196)) // buttresses
    px(g, 9, 16, 14, 40, '#323a48')
    for (let k = 0; k < 7; k++) px(g, 10 + k, 15 - k, 12 - 2 * k, 1, '#323a48') // pointed head
    px(g, 15, 9, 2, 47, gray(190)); px(g, 9, 30, 14, 1, gray(170)); px(g, 9, 43, 14, 1, gray(170)) // tracery
    px(g, 12, 18, 2, 1, '#5c6c84'); px(g, 18, 33, 2, 1, '#5c6c84')
    px(g, 6, 56, 20, 3, gray(206)); px(g, 0, 60, 32, 4, gray(214)) // sill, plinth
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
