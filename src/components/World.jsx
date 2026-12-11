import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { makeTextures } from '../render/textures.js'
import { ps1, ps1Uniforms } from '../render/ps1.js'
import { buildBuildings, MATS } from '../world/buildGeometry.js'
import { buildTerrain, buildBridges, layoutTrees, treeGeometries } from '../world/scenery.js'

const HAZE = '#c6d3dc'

function groundTexture(url) {
  const t = new THREE.TextureLoader().load(url)
  t.magFilter = THREE.NearestFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.anisotropy = 4
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function Sky() {
  const ref = useRef()
  const geo = useMemo(() => {
    const g = new THREE.SphereGeometry(12000, 16, 12)
    const p = g.getAttribute('position'), c = new Float32Array(p.count * 3)
    const hor = new THREE.Color(HAZE), zen = new THREE.Color('#6f9fd8'), low = new THREE.Color('#9aa8a8')
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i) / 12000
      const col = t >= 0 ? hor.clone().lerp(zen, Math.pow(t, 0.6)) : hor.clone().lerp(low, -t)
      c.set([col.r, col.g, col.b], i * 3)
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3))
    return g
  }, [])
  useFrame(({ camera }) => ref.current && ref.current.position.copy(camera.position))
  return (
    <mesh ref={ref} geometry={geo} renderOrder={-1} frustumCulled={false}>
      <meshBasicMaterial vertexColors side={THREE.BackSide} fog={false} depthWrite={false} />
    </mesh>
  )
}

function Trees({ world, mat }) {
  const data = useMemo(() => layoutTrees(world), [world])
  const geos = useMemo(() => treeGeometries(), [])
  const refs = { deciduous: useRef(), conifer: useRef() }
  useLayoutEffect(() => {
    for (const k of ['deciduous', 'conifer']) {
      const m = refs[k].current
      if (!m) continue
      data[k].forEach((t, i) => { m.setMatrixAt(i, t.matrix); m.setColorAt(i, t.color) })
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
      m.computeBoundingSphere()
    }
  }, [data])
  return ['deciduous', 'conifer'].map((k) =>
    data[k].length ? <instancedMesh key={k} ref={refs[k]} args={[geos[k], mat, data[k].length]} /> : null,
  )
}

/** Keeps the vertex-snap grid in step with the low-res drawing buffer. */
function SnapSync() {
  const { gl } = useThree()
  useFrame(() => {
    const s = gl.getDrawingBufferSize(new THREE.Vector2())
    ps1Uniforms.uSnap.value.set(s.x / 2, s.y / 2)
  })
  return null
}

export function World({ world, onReady }) {
  const tex = useMemo(() => makeTextures(), [])
  const geo = useMemo(() => {
    const t0 = performance.now()
    const r = {
      inner: buildTerrain(world.inner),
      outer: buildTerrain(world.outer),
      buildings: buildBuildings(world.buildings, world.meta.spires),
      bridges: buildBridges(world),
    }
    console.info(`world geometry built in ${(performance.now() - t0) | 0} ms`)
    return r
  }, [world])
  const mats = useMemo(() => {
    const lambert = (o) => ps1(new THREE.MeshLambertMaterial(o))
    const walls = Array.from({ length: MATS }, (_, i) => lambert({ map: tex[i], vertexColors: true }))
    walls[5].transparent = true; walls[5].opacity = 0.88
    return {
      inner: lambert({ map: groundTexture(world.base + world.meta.inner.texture) }),
      outer: lambert({ map: groundTexture(world.base + world.meta.outer.texture), polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }),
      walls,
      roof: lambert({ map: tex.roof, vertexColors: true }),
      shingle: lambert({ map: tex.shingle, vertexColors: true }),
      bridge: lambert({ vertexColors: true, side: THREE.DoubleSide }),
      tree: lambert({ vertexColors: true, flatShading: true }),
    }
  }, [tex, world])
  useEffect(() => { onReady?.() }, [onReady])
  const b = geo.buildings
  return (
    <>
      <color attach="background" args={[HAZE]} />
      <fog attach="fog" args={[HAZE, 350, 9000]} />
      <hemisphereLight args={['#e4ecf4', '#8a8270', 2.6]} />
      <directionalLight position={[-600, 900, 400]} intensity={1.5} color="#fff3dc" />
      <Sky />
      <SnapSync />
      <mesh geometry={geo.inner} material={mats.inner} />
      <mesh geometry={geo.outer} material={mats.outer} />
      {b.walls.map((g, i) => (g ? <mesh key={i} geometry={g} material={mats.walls[i]} /> : null))}
      <mesh geometry={b.roof} material={mats.roof} />
      {b.shingle && <mesh geometry={b.shingle} material={mats.shingle} />}
      {geo.bridges && <mesh geometry={geo.bridges} material={mats.bridge} />}
      <Trees world={world} mat={mats.tree} />
    </>
  )
}
