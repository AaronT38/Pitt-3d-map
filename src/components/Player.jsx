import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { hud, commands } from '../store.js'
import { terrainHeight } from '../world/terrain.js'
import { LANDMARKS } from '../data/landmarks.js'

const EYE = 1.7, RADIUS = 0.35, GRAVITY = 22, JUMP = 6.5
const WALK = 4.2, RUN = 9.5
const D2R = Math.PI / 180

/** First-person walker + free-flying drone. Owns the camera. */
export function Player({ world }) {
  const { camera, gl } = useThree()
  const s = useRef({
    pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0,
    mode: 'walk', onGround: false, keys: new Set(), droneSpeed: 40, hudT: 0,
  }).current

  const bounds = (() => {
    const o = world.outer, m = 60
    return { x0: o.x0 + m, x1: o.x1 - m, z0: o.z0 + m, z1: o.z1 - m }
  })()
  const ground = (x, z, feetY) => {
    const t = terrainHeight(world, x, z)
    const d = world.bridgeIndex.deckAt(x, z, feetY)
    return d !== null && d > t ? d : t
  }

  const teleport = (l) => {
    const [x, z] = world.geo.fromLonLat(l.lon, l.lat)
    s.pos.set(x, 0, z)
    s.mode = l.mode
    const g = terrainHeight(world, x, z)
    s.pos.y = l.mode === 'drone' ? g + (l.alt || 120) : g
    if (l.mode === 'walk') {
      const [ox, oz] = openSpot(world, x, z, 7)
      s.pos.set(ox, terrainHeight(world, ox, oz), oz)
    }
    s.yaw = -l.heading * D2R
    s.pitch = (l.pitch || 0) * D2R
    s.vel.set(0, 0, 0)
    hud.set({ mode: s.mode })
  }

  useEffect(() => {
    teleport(LANDMARKS[0])
    window.__teleport = (i) => LANDMARKS[i] && teleport(LANDMARKS[i]) // used by tests/smoke.mjs
    window.__goto = (l) => teleport(l) // used by tests/views.mjs
    const dom = gl.domElement
    const typing = (e) => e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)
    const kd = (e) => {
      if (typing(e)) return
      s.keys.add(e.code)
      if (e.code === 'KeyF') toggleMode()
      if (e.code === 'KeyH') hud.set({ help: !hud.get().help })
      if (e.code === 'KeyR') hud.set({ resIdx: (hud.get().resIdx + 1) % 4 })
      if (/^Digit[1-9]$/.test(e.code)) { const l = LANDMARKS[+e.code.slice(5) - 1]; if (l) teleport(l) }
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
    }
    const ku = (e) => s.keys.delete(e.code)
    const blur = () => s.keys.clear()
    // Mouse look: pointer lock when the browser allows it, otherwise click-and-drag.
    let drag = null
    const look = (dx, dy) => {
      s.yaw -= dx * 0.0022
      s.pitch = Math.max(-1.5, Math.min(1.5, s.pitch - dy * 0.0022))
    }
    const mm = (e) => {
      if (document.pointerLockElement === dom) look(e.movementX, e.movementY)
      else if (drag) { look(e.clientX - drag[0], e.clientY - drag[1]); drag = [e.clientX, e.clientY] }
    }
    const md = (e) => { if (document.pointerLockElement !== dom) drag = [e.clientX, e.clientY] }
    const mu = () => { drag = null }
    const click = () => {
      if (document.pointerLockElement === dom) return
      try {
        const r = dom.requestPointerLock?.()
        r?.catch?.(() => hud.set({ lockRefused: true }))
      } catch { hud.set({ lockRefused: true }) }
    }
    const plc = () => { const locked = document.pointerLockElement === dom; if (!locked) s.keys.clear(); hud.set({ locked }) }
    const wheel = (e) => {
      if (s.mode !== 'drone') return
      s.droneSpeed = Math.max(5, Math.min(400, s.droneSpeed * (e.deltaY > 0 ? 0.85 : 1.18)))
      hud.set({ droneSpeed: Math.round(s.droneSpeed) })
    }
    const toggleMode = () => {
      s.mode = s.mode === 'walk' ? 'drone' : 'walk'
      if (s.mode === 'drone') s.pos.y += EYE
      s.vel.set(0, 0, 0)
      hud.set({ mode: s.mode })
    }
    const onTeleport = (e) => teleport(e.detail)
    const onMode = () => toggleMode()
    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    window.addEventListener('blur', blur)
    window.addEventListener('mousemove', mm)
    dom.addEventListener('click', click)
    dom.addEventListener('mousedown', md)
    window.addEventListener('mouseup', mu)
    dom.addEventListener('wheel', wheel, { passive: true })
    document.addEventListener('pointerlockchange', plc)
    commands.addEventListener('teleport', onTeleport)
    commands.addEventListener('mode', onMode)
    return () => {
      window.removeEventListener('keydown', kd)
      window.removeEventListener('keyup', ku)
      window.removeEventListener('blur', blur)
      window.removeEventListener('mousemove', mm)
      dom.removeEventListener('click', click)
      dom.removeEventListener('mousedown', md)
      window.removeEventListener('mouseup', mu)
      dom.removeEventListener('wheel', wheel)
      document.removeEventListener('pointerlockchange', plc)
      commands.removeEventListener('teleport', onTeleport)
      commands.removeEventListener('mode', onMode)
    }
  }, [world])

  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), wish = new THREE.Vector3()
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    const k = s.keys
    const active = hud.get().locked || k.size > 0
    const ax = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0)
    const az = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0)
    fwd.set(-Math.sin(s.yaw), 0, -Math.cos(s.yaw))
    right.set(Math.cos(s.yaw), 0, -Math.sin(s.yaw))
    wish.set(0, 0, 0).addScaledVector(fwd, az).addScaledVector(right, ax)
    if (wish.lengthSq() > 1) wish.normalize()
    if (!active) wish.set(0, 0, 0)

    if (s.mode === 'walk') {
      const sp = k.has('ShiftLeft') || k.has('ShiftRight') ? RUN : WALK
      const a = s.onGround ? 12 : 3
      s.vel.x += (wish.x * sp - s.vel.x) * Math.min(1, a * dt)
      s.vel.z += (wish.z * sp - s.vel.z) * Math.min(1, a * dt)
      s.vel.y -= GRAVITY * dt
      if (k.has('Space') && s.onGround && active) { s.vel.y = JUMP; s.onGround = false }
      s.pos.addScaledVector(s.vel, dt)
      world.footprints.resolve(s.pos, RADIUS)
      const g = ground(s.pos.x, s.pos.z, s.pos.y)
      if (s.pos.y <= g + 0.05) {
        // stick to slopes when walking downhill, land when falling
        s.pos.y = g; s.vel.y = Math.max(0, s.vel.y); s.onGround = true
      } else if (s.onGround && s.pos.y - g < 0.6 && s.vel.y <= 0) {
        s.pos.y = g
      } else {
        s.onGround = false
      }
    } else {
      const sp = s.droneSpeed * (k.has('ShiftLeft') || k.has('ShiftRight') ? 3 : 1)
      const up = (k.has('KeyE') || k.has('Space') ? 1 : 0) - (k.has('KeyQ') || k.has('KeyC') ? 1 : 0)
      const target = new THREE.Vector3(wish.x * sp, active ? up * sp * 0.7 : 0, wish.z * sp)
      s.vel.lerp(target, Math.min(1, 4 * dt))
      s.pos.addScaledVector(s.vel, dt)
      const body = { x: s.pos.x, y: s.pos.y - 1, z: s.pos.z }
      world.footprints.resolve(body, 1.0)
      s.pos.x = body.x; s.pos.z = body.z
      const g = terrainHeight(world, s.pos.x, s.pos.z)
      if (s.pos.y < g + 1.5) { s.pos.y = g + 1.5; s.vel.y = Math.max(0, s.vel.y) }
      s.pos.y = Math.min(s.pos.y, 2500)
    }
    s.pos.x = Math.max(bounds.x0, Math.min(bounds.x1, s.pos.x))
    s.pos.z = Math.max(bounds.z0, Math.min(bounds.z1, s.pos.z))

    camera.position.set(s.pos.x, s.pos.y + (s.mode === 'walk' ? EYE : 0), s.pos.z)
    camera.rotation.set(s.pitch, s.yaw, 0, 'YXZ')

    s.hudT -= rawDt
    if (s.hudT <= 0) {
      s.hudT = 0.2
      const [lon, lat] = world.geo.toLonLat(s.pos.x, s.pos.z)
      hud.set({
        heading: ((-s.yaw / D2R) % 360 + 360) % 360,
        lon, lat, elev: world.geo.elevation(camera.position.y),
        agl: camera.position.y - terrainHeight(world, s.pos.x, s.pos.z),
        lookingAt: lookAt(world, camera),
        near: world.streets.nearest(s.pos.x, s.pos.z, 35),
        speed: Math.hypot(s.vel.x, s.vel.z),
      })
    }
  })
  return null
}

/** Nearest point (searching outward up to ~80 m) with at least `clear` metres to any building. */
export function openSpot(world, x, z, clear) {
  for (let r = 0; r <= 80; r += 3) {
    const n = r === 0 ? 1 : Math.ceil((2 * Math.PI * r) / 3)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r
      const p = { x: px, y: terrainHeight(world, px, pz), z: pz }
      world.footprints.resolve(p, clear)
      if (Math.hypot(p.x - px, p.z - pz) < 1e-6) return [px, pz]
    }
  }
  return [x, z]
}

const dir = new THREE.Vector3()
/** March along the view ray; return the name of the first named building hit (or "unnamed building"). */
function lookAt(world, camera) {
  camera.getWorldDirection(dir)
  const p = camera.position
  const far = 900, step = 1.5
  for (let t = 2; t < far; t += step * (1 + t / 300)) {
    const x = p.x + dir.x * t, y = p.y + dir.y * t, z = p.z + dir.z * t
    if (y < terrainHeight(world, x, z)) return null
    const id = world.footprints.hit(x, y, z)
    if (id >= 0) {
      const n = world.buildings[id].name
      return { name: n >= 0 ? world.names[n] : null, dist: Math.round(t) }
    }
  }
  return null
}
