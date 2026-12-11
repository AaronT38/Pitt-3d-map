import { useHud, hud, send } from '../store.js'
import { LANDMARKS } from '../data/landmarks.js'

export const RES = [{ label: '240p', h: 240 }, { label: '360p', h: 360 }, { label: '480p', h: 480 }, { label: 'Native', h: 0 }]
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']

function Compass({ heading }) {
  const marks = []
  const start = Math.ceil((heading - 90) / 15) * 15
  for (let deg = start; deg <= heading + 90; deg += 15) {
    const a = ((deg % 360) + 360) % 360
    const major = a % 45 === 0
    marks.push(<span key={deg} style={{ left: `${50 + (deg - heading) / 1.8}%` }} className={major ? 'major' : ''}>{major ? DIRS[a / 45] : '·'}</span>)
  }
  return <div className="compass">{marks}<i /><em>{Math.round(heading) % 360}°</em></div>
}

export function Hud({ loading, error }) {
  const s = useHud()
  if (error) return <div className="overlay"><div className="card"><h1>Couldn’t load the map</h1><p>{String(error.message || error)}</p></div></div>
  if (loading !== null) {
    return (
      <div className="overlay">
        <div className="card">
          <h1>OAKLAND 3D</h1>
          <p>Pitt campus &amp; Oakland · Pittsburgh, PA</p>
          <p className="dim small">Unofficial low-poly model built from open map data</p>
          <div className="bar"><div style={{ width: `${Math.round(loading * 100)}%` }} /></div>
          <p className="dim">{loading < 1 ? 'Loading map data…' : 'Building the city…'}</p>
        </div>
      </div>
    )
  }
  const ft = (m) => Math.round(m * 3.28084).toLocaleString()
  return (
    <>
      <div className="crosshair" />
      <div className="panel tl">
        <div className="title">OAKLAND 3D <span className="tag">{s.mode === 'walk' ? 'WALK' : 'DRONE'}</span></div>
        <Compass heading={s.heading} />
        <div className="row"><b>Near</b> {s.near || '—'}</div>
        <div className="row"><b>Looking at</b> {s.lookingAt ? `${s.lookingAt.name || 'Building'} (${s.lookingAt.dist} m)` : '—'}</div>
        <div className="row dim">
          {s.lat.toFixed(5)}°N {Math.abs(s.lon).toFixed(5)}°W · {ft(s.elev)} ft ({Math.round(s.elev)} m)
          {s.mode === 'drone' ? ` · ${ft(s.agl || 0)} ft AGL · ${s.droneSpeed} m/s` : ''}
        </div>
      </div>
      <div className="panel tr">
        <select value="" onChange={(e) => { const l = LANDMARKS[+e.target.value]; if (l) send('teleport', l); e.target.blur() }} aria-label="Jump to landmark">
          <option value="" disabled>Jump to…</option>
          {LANDMARKS.map((l, i) => <option key={l.name} value={i}>{i < 9 ? `${i + 1}. ` : ''}{l.name}</option>)}
        </select>
        <button onClick={(e) => { send('mode'); e.currentTarget.blur() }}>{s.mode === 'walk' ? 'Fly (F)' : 'Walk (F)'}</button>
        <button onClick={(e) => { hud.set({ resIdx: (s.resIdx + 1) % RES.length }); e.currentTarget.blur() }} title="Render resolution (R)">{RES[s.resIdx].label}</button>
        <button onClick={(e) => { hud.set({ help: !s.help }); e.currentTarget.blur() }} aria-label="Help">?</button>
      </div>
      {s.help && (
        <div className="panel help">
          <b>Controls</b>
          <div><kbd>Click</kbd> mouse-look (or drag) · <kbd>Esc</kbd> release</div>
          <div><kbd>W A S D</kbd> move · <kbd>Shift</kbd> run / fast</div>
          <div><kbd>Space</kbd> jump (walk) · up (drone)</div>
          <div><kbd>E</kbd>/<kbd>Q</kbd> up / down · <kbd>Wheel</kbd> drone speed</div>
          <div><kbd>F</kbd> walk ⇄ drone · <kbd>1</kbd>–<kbd>9</kbd> landmarks</div>
          <div><kbd>R</kbd> resolution · <kbd>H</kbd> hide this</div>
          <div className="dim small">Map data © OpenStreetMap contributors, Overture Maps Foundation · Terrain: USGS 3DEP via AWS Terrain Tiles</div>
        </div>
      )}
      {!s.locked && <div className="hint">{s.lockRefused ? 'Drag to look around · WASD to move' : 'Click to look around (or drag) · WASD to move'}</div>}
    </>
  )
}
