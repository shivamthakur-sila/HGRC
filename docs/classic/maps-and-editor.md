# Classic app: maps and world editor

> Status: what exists at commit `f8ca25b`. Planned map work ("proper maps") is in [../blueprint/blueprint.md](../blueprint/blueprint.md), Phase 2 `[PROPOSED]`.
> **Since 2026-12-23** this page describes the **classic app**, kept under `classic/` (file links point there; line numbers still match `f8ca25b`). The new app's version of this page: [../current/maps-and-editor.md](../current/maps-and-editor.md).

## 1. World model ([world/js/world.js](../../classic/world/js/world.js)) `[CODE]`

A `World` is built from a **road graph**: points, plus segments that can be marked `oneWay`. `generate()` ([world.js:55-69](../../classic/world/js/world.js#L55-L69)) derives everything else from it:

| Layer | How it's made |
|---|---|
| Road shapes (`envelopes`) | One rounded rectangle per segment, `roadWidth` 100 wide, roundness 10 ([envelope.js](../../classic/world/js/primitives/envelope.js)) |
| `roadBorders` | The outline of all road shapes merged together (`Polygon.union`, [polygon.js:18-38](../../classic/world/js/primitives/polygon.js#L18-L38)) |
| `buildings` | Placed along wide outlines around the roads, cut into building-length pieces, overlaps removed ([world.js:203-265](../../classic/world/js/world.js#L203-L265)) |
| `trees` | Random placement, 100 failed tries ends it, kept off roads and buildings but near them ([world.js:137-201](../../classic/world/js/world.js#L137-L201)) |
| `laneGuides` | Outline of half-width road shapes; marking tools snap to these ([world.js:126-135](../../classic/world/js/world.js#L126-L135)) |
| `markings` | Placed in the editor (below) |

### Markings ([world/js/markings/](../../classic/world/js/markings)) `[CODE]`
| Type | Effect in races | Notes |
|---|---|---|
| `start` | **Spawn point and heading for every car** ([race.js:77-85](../../classic/race.js#L77-L85)) | Only the first Start is used |
| `target` | **End of the race route** | Races need one (KI-10) |
| `stop`, `yield`, `crossing`, `parking` | None: drawn only, and cars can't sense them | |
| `light` | None in races | Lights near the same junction cycle green 2 s → yellow 1 s → red, timed by frame count ([world.js:284-322](../../classic/world/js/world.js#L284-L322)). They only update when `world.draw` runs, which the race page doesn't call. |

## 2. Race route ("corridor") generation `[CODE]`

`generateCorridor(start, end, extendEnd)` ([world.js:71-124](../../classic/world/js/world.js#L71-L124)):
1. Project the start and end onto their nearest road segments and add those projections to the graph temporarily.
2. Run Dijkstra's shortest path, `Graph.getShortestPath` ([graph.js:91-130](../../classic/world/js/math/graph.js#L91-L130)), respecting one-way segments ([graph.js:75-89](../../classic/world/js/math/graph.js#L75-L89)).
3. Build road shapes **only along that path** and merge them into the corridor `borders`. The path itself is the `skeleton`.
4. With `extendEnd` (used by race.js), extend the last segment by 2 × `roadWidth` so the finish isn't a dead-end wall. The extension is then removed from `skeleton`.

What this means:
- Every race is a **single point-to-point route from Start to Target**. There are no laps, checkpoints, alternative routes or starting grid. `[CODE]`
- The only walls are along the route; the rest of the road network isn't drivable in a race. `[CODE]`
- Race progress is measured along the `skeleton` ([race.js:107-134](../../classic/race.js#L107-L134)). `[CODE]`
- `[RUNTIME]` path_finding.world in race.html: skeleton of 10 segments, 126 wall segments. The sim.html route has no extension: 122 wall segments.

**Unreachable target** (corrects an earlier assumption): `[CODE]`, traced by reading and not executed.
- An earlier chat analysis said the search "loops forever". Reading it again: the loop ends, because unreachable points eventually get visited at distance `MAX_SAFE_INTEGER`.
- The returned path is then just `[end]`, and the corridor has no segments.
- With `extendEnd` (race pages) the next line reads `lastSeg.directionVector()` on `undefined` and throws a **TypeError**. On sim.html the corridor is empty, so there are no walls.
- Points can be unreachable because of one-way segments.

## 3. Bundled maps (`[RUNTIME]`, parsed as data on 2026-12-22)

| File | Size | Points / segments (one-way) | Buildings / trees | Markings | Extent (world units) | Used by |
|---|---|---|---|---|---|---|
| [world/saves/path_finding.world](../../classic/world/saves/path_finding.world) | 0.47 MB | 13 / 13 (0) | 47 / 63 | start, target | x −679..1658, y −1689..568 | race, camera, phone, sim |
| [world/saves/big_with_target.world](../../classic/world/saves/big_with_target.world) | 5.4 MB | 446 / 472 (179) | 433 / 500 | start, target | x 0..16542, y 0..9608 | world editor |
| [world/saves/big.world](../../classic/world/saves/big.world) | 6.4 MB | 446 / 472 (179) | 433 / 500 | start | same | nothing (commented out everywhere) |

- `path_finding.world` looks hand-drawn: 13 points, no OpenStreetMap IDs. `[INFERRED]`
- `big.world` keeps **446 OpenStreetMap node IDs**, so it came from an OpenStreetMap import. `[RUNTIME]` + `[INFERRED]` Which place it shows and which query produced it are `[UNKNOWN]`.
- `big_with_target.world` has **exactly the same point coordinates** as `big.world` `[RUNTIME]`, plus a Target. Its IDs were lost because `Graph.load` doesn't keep them ([graph.js:7-15](../../classic/world/js/math/graph.js#L7-L15)). So it's `big.world`, reloaded, given a target and saved again. `[INFERRED]`
- Map files are executable JavaScript, and choosing a map means editing script tags in several HTML files (KI-11).

## 4. World editor ([world/index.html](../../classic/world/index.html))

`[RUNTIME]` loads `big_with_target.world` and renders it ([screenshot](../screenshots/2026-12-22_world-editor.png)). In one of three headless attempts the 5.4 MB map stalled while downloading from the Python test server. The server log shows the request started but the follow-up `car.png` request never came. It loaded normally when retried. `[INFERRED]`: a problem with the test setup, not the editor.

### Toolbar `[CODE]`
(The buttons showed as mojibake in the run because the page has no `<meta charset>`; see KI-19.)

| Button | Action |
|---|---|
| 🗑️ | Clear the road graph and all markings |
| 💾 | Download the map as `name.world` (executable JS) and also store it in `localStorage.world` |
| 🗺️ | Open a panel to paste OpenStreetMap (Overpass) JSON |
| 🌐 | Road-graph mode |
| 🛑 ⚠️ 🚶 🅿️ 🚦 🚙 🎯 | Marking modes: stop, yield, crossing, parking, light, start, target |

### Mouse and keys `[CODE]`
- **Graph mode** ([graphEditor.js](../../classic/world/js/editors/graphEditor.js)):
  - Left-click on empty ground: add a point and connect it to the selected point.
  - Left-click on a point: select it (connecting it to the previously selected point) and drag it.
  - Right-click: deselect, or delete the hovered point.
  - Keys **`s`** and **`e`** set a corridor start and end at the mouse and preview the route in red ([graphEditor.js:35-45](../../classic/world/js/editors/graphEditor.js#L35-L45)).
- **Marking modes** ([markingEditor.js](../../classic/world/js/editors/markingEditor.js)): hover near a lane guide (crossings use road segments) to see a preview, left-click to place, right-click on a marking to delete it.
- **View** ([viewport.js](../../classic/world/js/viewport.js)): mouse wheel zooms (1–5), middle-button drag pans.

### Editor limitations `[CODE]`
- **Editing roads doesn't rebuild the world.** `world.generate()` is commented out in the editor loop ([world/index.html:96-99](../../classic/world/index.html#L96-L99)). New or moved roads show only as graph lines; road shapes, borders, buildings, trees and lane guides aren't regenerated (KI-12).
  - That also covers OpenStreetMap import: it replaces the graph but builds nothing else.
  - Since `big.world` does have generated buildings, an earlier version probably regenerated on edit. `[INFERRED]`
- No way to load a map file; saves are always named `name.world` (KI-13).
- OpenStreetMap import ([osm.js](../../classic/world/js/math/osm.js)):
  - It does no filtering itself, so the pasted Overpass query decides which roads come in.
  - One-way detection is `tags.oneway || tags.lanes == 1`, so the string `"no"` counts as one-way ([osm.js:35](../../classic/world/js/math/osm.js#L35), KI-14).
  - A way with no `tags` would throw.
  - Matching nodes to ways uses a linear search per node, so it gets slow on large imports.
- The graph editor adds another `keydown` listener every time the mode is enabled and never removes it (KI-16).
- The editor serialises the whole graph to text (`JSON.stringify`) every frame to detect changes ([world/index.html:96](../../classic/world/index.html#L96)). `[CODE]` The editor ran at about 34 fps headless, which is environment-specific `[RUNTIME]`.
