# Oakland (Pitt campus) 3D — design

## Intent
A browser-playable, low-poly (PS1/PS2 look) 3D model of Pittsburgh's Oakland neighborhood centered on the University of Pittsburgh. It is used as a **tour for visitors** and a **planning / teaching tool**, so real-world placement accuracy matters more than visual polish. Interiors come later.

## Goals
- Inside the user's red outline (georeferenced to ~4.4 km², ~3,400 buildings): real building footprints, real street layout, real terrain, landmark buildings recognizable at the right height.
- Outside the outline: lower detail and accuracy, but the same data sources, out far enough that **Downtown Pittsburgh's skyline is visible** from high vantage points (Cathedral of Learning top, upper campus, drone).
- Two ways to move around: **walk** (first person, gravity, collisions) and **drone** (free flight).
- Light UI: mode toggle, controls help, a compass and street/building readout, and a short jump-to-landmark list.

## Non-goals (for now)
Interiors, scripted tours, editing or planning tools, multiplayer, and mobile/touch controls.

## Anti-goals
- Slow to load or heavy to run. It should start in a few seconds on a laptop.
- A realistic, modern look. It stays chunky and low-poly.
- Buildings or streets in the wrong place.

## Approaches considered
1. **Bake the data ahead of time into compact files and render with React Three Fiber (chosen).** A Python script pulls Overture Maps (OSM-derived) buildings, roads, land use and water, plus elevation tiles, then writes simplified binary/JSON files that ship with the site. It's fast, works offline, lets landmark heights be hand-corrected, and can be rebuilt.
2. Fetch map data live in the browser. Rejected: it's slow, rate-limited, and the bad heights can't be fixed.
3. Hand-model everything in Blender. Rejected: the slowest route, hard to keep accurate, and not reproducible.

## How it's built
- **Stack:** Vite + React + three.js through @react-three/fiber, built as a static site (`npm run build` → `dist/`).
- **Coordinates:** local meters (east/north) from an origin near the Cathedral of Learning.
- **Terrain:** a grid built from AWS Terrarium elevation tiles (USGS 3DEP source). It's fine (~8 m) inside the outline and coarser (~30–60 m) out to Downtown. Rivers are flat water.
- **Buildings:** footprints extruded on the terrain, with the base at the lowest ground point under the footprint. Height comes from a hand-checked landmark table first, then the data's floor count, then its height (if plausible), then a default by building class. A few signature landmarks get custom low-poly shapes: Cathedral of Learning (setback tower), Heinz Chapel (spire), Soldiers & Sailors, Phipps glasshouse. Buildings are merged into a handful of meshes for speed.
- **Roads:** ribbons laid on the terrain, with width by road class and sidewalks/paths thinner. Rail lines are drawn too.
- **Ground cover:** parks, grass and pitches are green; low-poly trees are scattered in parks (Schenley Park, the Cathedral lawn).
- **Downtown:** the same Overture extraction over a larger box. Downtown buildings become simple boxes with flat colors, so towers read correctly as a silhouette.
- **PS1 look:** render at a low internal resolution and upscale with nearest-neighbor, snap vertices, use small procedural pixel textures (brick, limestone, windows, grass, asphalt), add distance fog and a limited palette. No external art assets.
- **Controls:** Walk uses WASD and mouse look (pointer lock), Shift to run, Space to jump, gravity on the terrain, and building-footprint collisions. Drone uses WASD plus Q/E for up/down, with the mouse wheel setting speed. F switches modes.

## Left to the builder
Exact palette and texture art, tree density, the size of the landmark height table, and level of detail and performance tuning.
