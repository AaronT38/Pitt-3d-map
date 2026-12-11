import { useEffect, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { loadWorld } from './world/loadWorld.js'
import { World } from './components/World.jsx'
import { Player } from './components/Player.jsx'
import { Hud, RES } from './components/Hud.jsx'
import { useHud } from './store.js'

function useDpr(resIdx) {
  const calc = () => {
    const h = RES[resIdx].h
    return h ? Math.min(window.devicePixelRatio, h / window.innerHeight) : Math.min(window.devicePixelRatio, 2)
  }
  const [dpr, setDpr] = useState(calc)
  useEffect(() => {
    setDpr(calc())
    const f = () => setDpr(calc())
    window.addEventListener('resize', f)
    return () => window.removeEventListener('resize', f)
  }, [resIdx])
  return dpr
}

export default function App() {
  const [world, setWorld] = useState(null)
  const [progress, setProgress] = useState(0)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState(null)
  const { resIdx } = useHud()
  const dpr = useDpr(resIdx)

  useEffect(() => {
    loadWorld(import.meta.env.BASE_URL + 'data/', setProgress).then(setWorld).catch((e) => { console.error(e); setError(e) })
  }, [])

  return (
    <div className={`app ${RES[resIdx].h ? 'pixelated' : ''}`}>
      {world && (
        <Canvas
          dpr={dpr}
          gl={{ antialias: false, powerPreference: 'high-performance' }}
          camera={{ fov: 70, near: 0.5, far: 16000 }}
          onCreated={({ gl }) => gl.setClearColor('#c6d3dc')}
        >
          <World world={world} onReady={() => setReady(true)} />
          <Player world={world} />
        </Canvas>
      )}
      <Hud loading={ready ? null : progress} error={error} />
      <div id="status" data-ready={ready ? '1' : '0'} hidden />
    </div>
  )
}
