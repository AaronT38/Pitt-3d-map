# Oakland 3D

A PS1/PS2-style, low-poly 3D model of Pittsburgh's Oakland neighborhood: the University of Pittsburgh campus and its surroundings. You can walk or fly through it in the browser. It's built with React, three.js and React Three Fiber. This is an unofficial model made from open map data.

* **Detail zone:** the outlined area. Its outline is in `tools/outline.json`, georeferenced from the reference map. It covers about 4.4 km² from Centre Ave/Baum Blvd down to the Parkway, and from Craft Ave/the Birmingham Bridge to Forbes at CMU. This zone has real building footprints at 0.3 m precision, the full street network with sidewalks, a 10 m terrain grid, and trees placed in parks and woods.
* **Surroundings:** everything out to Downtown and the three rivers, at lower detail. Footprints are simplified, and the terrain grid is 30 m. You can see the Downtown skyline from the Cathedral of Learning rooftop, from Boulevard of the Allies, and from the South Oakland hillside. Those spots were found with a line-of-sight search (`tools/vantage.mjs`).
* **No interiors yet.**

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/ (relative paths, so it can be hosted anywhere)
```

## Controls

| Key | Action |
| --- | --- |
| Click / Esc | capture / release the mouse to look around |
| W A S D, arrow keys | move |
| Shift | run (walk) / 3× speed (drone) |
| Space | jump (walk) / climb (drone) |
| E / Q | drone up / down |
| Mouse wheel | drone speed |
| F | switch between walk and drone |
| 1–9, "Jump to…" | landmarks |
| R | render resolution (240p / 360p / 480p / native) |
| H | show or hide help |

The HUD shows the following:
* compass heading
* the nearest street
* the building under the crosshair
* latitude/longitude
* elevation

## Data pipeline (`tools/`)

The browser never calls map services. All data is baked ahead of time into `public/data/`, about 4 MB. Binary arrays ship as base64 inside JSON, so any static host can serve them.

```bash
python -m venv .venv && .venv/bin/pip install -r tools/requirements.txt
.venv/bin/python tools/extract.py   # Overture Maps parquet + AWS Terrarium tiles -> tools/cache/
.venv/bin/python tools/bake.py      # -> public/data/*
.venv/bin/python -m pytest tools    # bake helper tests
node tools/vantage.mjs              # list ground spots with a view of Downtown
```

* **Sources:**
  * Overture Maps release `2026-11-18.0`: buildings, building parts, roads, land use and cover, water and infrastructure, largely derived from OpenStreetMap.
  * AWS Terrain Tiles (Terrarium, z15; USGS 3DEP source) for elevation.
* **Building heights:** a hand-checked override wins first (`tools/landmarks.py`). Next comes the data height if it agrees with the floor count, then floors × 3.6 m + 1.5 m, then a default by building class. Building *parts* are used where they exist, which is how the Cathedral of Learning setbacks and the three Litchfield Towers get their real shapes. St Paul Cathedral gets hand-placed spires.
* **Hand-modelled exteriors** (`tools/custom_buildings.py`): Cathedral of Learning (setbacks from building parts, projecting limestone piers, pinnacles on every setback, crown pinnacles to 163 m, pointed-arch base), Hillman Library (askew "book stack" glass entry with green roof), Posvar Hall (brutalist stepped tiers), Petersen Events Center (arena drum and concourse), Soldiers & Sailors (stepped roof), Heinz Chapel (cross plan, steep slate roofs, spire), Litchfield Towers (20-sided striped towers), David Lawrence Hall, Frick Fine Arts (limestone villa, terracotta hipped roofs, octagonal cupola) and Hamerschlag Hall (Temple of Venus and smokestack). `STYLE` in the same file assigns facades to others: Hornbostel brick across Carnegie Mellon, black glass for Mervis, metal panels for the Gates and Hillman Centers. `NAME_FIXES` in `tools/landmarks.py` names footprints the data leaves unnamed.
* **Ground:** roads, sidewalks, parks, parking lots and water are painted into two nearest-filtered ground textures:
  * 1.25 m per pixel in the detail zone
  * 7.5 m per pixel outside it
* **Bridges:** bridges (and the hollows under them) are real 3D decks, since the elevation model has bridges removed. A deck runs straight between the ground heights at its two ends.

## Code layout

| Path | What |
| --- | --- |
| `src/world/terrain.js` | height grids; triangle-exact height lookup that matches the mesh |
| `src/world/collision.js` | footprint collisions, bridge-deck lookup, nearest-street lookup |
| `src/world/buildGeometry.js` | footprints → merged wall/roof meshes (flat and gabled roofs, spires) |
| `src/world/scenery.js` | terrain mesh, bridge decks and piers, tree instances |
| `src/render/ps1.js` | vertex-snapping material patch (PS1 wobble) |
| `src/render/textures.js` | procedural pixel textures: brick, limestone, siding, glass, concrete, parking, roofs |
| `src/components/` | `World`, `Player` (walk/drone physics), `Hud` |
| `src/data/landmarks.js` | jump points |

## Tests

```bash
npm test                     # vitest: terrain sampling, collisions, geometry orientation, projection
npm run build && npm run smoke   # Playwright: loads the site, screenshots landmarks, checks console errors
```

## Attribution

Map data © OpenStreetMap contributors (ODbL), distributed via the Overture Maps Foundation. Elevation is from USGS 3DEP via AWS Terrain Tiles.

## Known limitations / next steps

* There are no interiors (the next task). Some building heights are still estimates. Roof shapes are flat, apart from small gabled houses.
* The terrain is a 10 m grid, so retaining walls and steep cuts are smoothed.
* Bridge decks are approximations. Rail and road tunnels are omitted.
* Mobile and touch controls aren't implemented.
