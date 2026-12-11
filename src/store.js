// Tiny shared state between the 3D loop and the React HUD.
import { useSyncExternalStore } from 'react'

let state = {
  mode: 'walk', locked: false, heading: 0, lon: 0, lat: 0, elev: 0, lookingAt: null, near: null,
  speed: 0, droneSpeed: 40, help: true, resIdx: 1,
}
const subs = new Set()
export const hud = {
  get: () => state,
  set(patch) { state = { ...state, ...patch }; subs.forEach((f) => f()) },
  subscribe(f) { subs.add(f); return () => subs.delete(f) },
}
export const useHud = () => useSyncExternalStore(hud.subscribe, hud.get)

// Commands from the HUD to the player controller.
export const commands = new EventTarget()
export const send = (type, detail) => commands.dispatchEvent(new CustomEvent(type, { detail }))
