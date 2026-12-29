# Current maps and map editor

> Status: describes the **new-app code as of 2026-12-29** on branch `hand-steering-build`, after the visual overhaul (D-009) and the speed and steering changes (D-011). It is pushed to the private repository (D-013), not yet to the public one (D-012). It was first written for the code of 2026-12-23 (parent commit `f8ca25b`). Line references point at the code as of 2026-12-29. Re-check them after any change: `npm run docs:check` catches anchors past the end of a file, not anchors that have shifted.
> The old map system (executable `.world` files, corridor routes, the classic world editor) is in [../classic/maps-and-editor.md](../classic/maps-and-editor.md).
> **Provisional:** which maps are bundled, and reading "proper maps" as closed circuits plus city routes, are choices made without owner confirmation (P-016 in [../decisions.md](../decisions.md)). So are pickups (P-015). The JSON format is P-004.

Contents: [1. Overview](#1-overview) · [2. Map file format v1](#2-map-file-format-v1) · [3. From waypoints to a track](#3-from-waypoints-to-a-track) · [4. World generation and what the race uses](#4-world-generation-and-what-the-race-uses) · [5. Bundled maps](#5-bundled-maps) · [6. OpenStreetMap import](#6-openstreetmap-import) · [7. Custom maps and storage](#7-custom-maps-and-storage) · [8. The map editor](#8-the-map-editor) · [9. Classic known issues addressed](#9-classic-known-issues-addressed) · [10. Tests and verification](#10-tests-and-verification)

## 1. Overview

A map is one JSON file. It is parsed as data and never executed. `[CODE]`

```
maps/<id>.json ──validateMap──▶ loadMap ──▶ { graph, world, markings, trackSpec }
                                                 │
                                   new Track(graph, trackSpec, params)
                                                 │
                          route, walls, samples, racing line, grid, pickup rows
                                                 │
                                    Race (sim) ─ View3D / View2D (drawing)
```

| Piece | File | Role |
|---|---|---|
| Format, validation, load, save | [src/maps/format.js](../../src/maps/format.js) | Spec v1, `LIMITS`, `validateMap`, `parseMapText`, `loadMap`, `serializeMap` |
| Track | [src/maps/track.js](../../src/maps/track.js) | Route from waypoints, walls, samples, start grid, progress, racing line, pickup rows |
| Road graph | [src/world/graph.js](../../src/world/graph.js) | Points and (one-way) segments, Dijkstra shortest path |
| Scenery | [src/world/world.js](../../src/world/world.js) | Road pieces, seeded buildings and trees |
| Markings | [src/world/markings.js](../../src/world/markings.js) | Stop, yield, crossing, parking, traffic light |
| OpenStreetMap | [src/world/osm.js](../../src/world/osm.js) | Overpass JSON → road graph |
| Geometry | [src/geometry/](../../src/geometry/) | `Point`, `Segment`, `Polygon` (union outline), `Envelope` (rounded road piece) |
| Bundled maps | [scripts/build-maps.mjs](../../scripts/build-maps.mjs) → [maps/](../../maps/index.json) | Builds the six maps and `maps/index.json` |
| Editor | [editor.html](../../editor.html), [src/editor/editor.js](../../src/editor/editor.js), [styles/editor.css](../../styles/editor.css) | Draw, route, check, save, export, test drive |

Units: world units, 10 per metre (the OpenStreetMap import's scale, [osm.js:11](../../src/world/osm.js#L11)). `y` grows southwards. `[CODE]` The game shows lengths in km as units ÷ 10,000 ([app.js:178](../../src/game/app.js#L178)).

## 2. Map file format v1

Defined in [format.js](../../src/maps/format.js). Validation is `validateMap` ([format.js:29-115](../../src/maps/format.js#L29-L115)). It returns `{ ok, errors, warnings }`. `[CODE]`

### 2.1 Top-level fields

| Field | Type | Required | Rule |
|---|---|---|---|
| `format` | string | yes | Exactly `"hgrc-map"` |
| `version` | number | yes | Exactly `1` |
| `id` | string | yes | Matches `^[a-z0-9][a-z0-9-]{0,63}$`: 1–64 characters, lower-case letters, digits and `-`, not starting with `-` |
| `meta` | object | yes | See 2.2 |
| `params` | object | no | See 2.3. Missing keys take the defaults. |
| `graph` | object | yes | See 2.4 |
| `markings` | array | no | See 2.5 |
| `track` | object | yes | See 2.6 |
| `decor` | object | no | See 2.7. When missing, decor is generated from `seed`. |
| `seed` | integer | no | Seed for generated decor. Default 1. |

Other top-level keys are ignored. `[CODE]`

### 2.2 `meta`
- `name`: required, a non-empty string.
- Optional strings: `description`, `author`, `source`, `license`, `attribution`, `created`. Each at most 2000 characters ([format.js:22](../../src/maps/format.js#L22), [format.js:40-48](../../src/maps/format.js#L40-L48)).
- Other keys in `meta` are not checked.
- **Warning** (not an error) when `source` mentions "openstreetmap" or "osm" and there is no `attribution` ([format.js:47](../../src/maps/format.js#L47)).
- The editor writes `created` as `YYYY-MM-DD` when it is missing ([editor.js:191](../../src/editor/editor.js#L191)).

### 2.3 `params`
Keys and defaults come from `DEFAULT_PARAMS` ([world.js:8-15](../../src/world/world.js#L8-L15)):

| Key | Default | Meaning |
|---|---|---|
| `roadWidth` | 100 | Road width; also the track width |
| `roadRoundness` | 10 | Points per half-circle at each road-piece end |
| `buildingWidth` | 150 | Depth of generated buildings |
| `buildingMinLength` | 150 | Shortest generated building |
| `spacing` | 50 | Gap between road and buildings, and between buildings |
| `treeSize` | 160 | Tree diameter used for placement and drawing |

- Each value must be a finite number with `0 < v ≤ 5000`.
- An unknown key gives a warning and is ignored ([format.js:50-56](../../src/maps/format.js#L50-L56)).

### 2.4 `graph`
- `points`: array of `[x, y]`. Numbers must be finite with `|v| ≤ 1e7`.
- `segments`: array of `[i, j]` (two-way) or `[i, j, 1]` (one-way from point `i` to point `j`). `[i, j, 0]` is also accepted as two-way.
  - `i` and `j` are integer indexes into `points`, and `i ≠ j` ([format.js:58-75](../../src/maps/format.js#L58-L75)).
- Not checked: duplicate segments, two points with the same coordinates, points with no segments. `[CODE]`
- Coordinates are rounded to 0.01 when saved ([graph.js:12-22](../../src/world/graph.js#L12-L22)).

### 2.5 `markings`
Each entry is `{ type, center: [x, y], dir: [x, y], width, height }` with `type` one of `stop`, `yield`, `crossing`, `parking`, `light` ([markings.js:8](../../src/world/markings.js#L8), [format.js:77-85](../../src/maps/format.js#L77-L85)).
- Traffic lights always get height 18, whatever the file says ([markings.js:16](../../src/world/markings.js#L16)).
- `center` and `dir` must each be a pair of finite numbers within the coordinate limit. `width` and `height` must be numbers greater than 0. `[CODE]` No test covers these marking rules yet. `[CODE]`
- None of the six bundled maps has markings. `[CODE]` (each file has `"markings": []`)

### 2.6 `track`
| Field | Rule |
|---|---|
| `type` | `"circuit"` (closed loop, laps) or `"sprint"` (A to B) |
| `laps` | Circuits only: an integer from 1 to 20. Ignored for sprints. |
| `waypoints` | 2 to 200 point indexes, in driving order. The first is the start line. ([format.js:87-96](../../src/maps/format.js#L87-L96)) |

The route between waypoints is not stored. It is computed when the track is built (section 3).

### 2.7 `decor` and `seed`
- `decor.buildings`: array of `[x1, y1, …, xn, yn, height]`. Odd length of at least 7, so at least three corners ([format.js:102-105](../../src/maps/format.js#L102-L105)).
- `decor.trees`: array of `[x, y]`.
- Saved decor is rounded to 0.1 units, heights to whole units ([world.js:72-78](../../src/world/world.js#L72-L78)).
- With `decor`, `loadMap` uses it as is. Without it, `loadMap` generates decor from `seed` (default 1), so the same seed gives the same scenery ([format.js:143-144](../../src/maps/format.js#L143-L144)). `[CODE]`; the round-trip test passed `[RUNTIME]` (section 10).
- Footprints are not checked for convexity. The 3D view builds flat roofs as a fan from the centre ([scenery.js:278-290](../../src/render/scenery.js#L278-L290) with the photo art, [scenery.js:340-351](../../src/render/scenery.js#L340-L351) without), so a strongly concave footprint would get a wrong roof. `[INFERRED]` Generated footprints are rectangles.

### 2.8 Limits
`LIMITS` ([format.js:10-20](../../src/maps/format.js#L10-L20)):

| Limit | Value |
|---|---|
| points | 50,000 |
| segments | 100,000 |
| markings | 5,000 |
| buildings | 20,000 |
| trees | 30,000 |
| waypoints | 200 |
| text (each `meta` string) | 2,000 characters |
| coord (absolute value of any coordinate) | 10,000,000 |
| laps | 20 |

`parseMapText` also refuses text longer than 50 × 1024 × 1024 characters ([format.js:118-130](../../src/maps/format.js#L118-L130)). The editor's OpenStreetMap box refuses more than 20 MB of pasted text ([editor.js:547](../../src/editor/editor.js#L547)).

### 2.9 What makes a map invalid
**Validation errors** (the map is refused):
- Not a JSON object; wrong `format` or `version`; bad `id`.
- `meta` or `meta.name` missing; a `meta` string too long or not a string.
- A `params` value that isn't a positive number up to 5000.
- `graph.points` or `graph.segments` missing, too many, or malformed; a segment index out of range or joining a point to itself.
- An invalid marking: unknown `type`, `center` or `dir` not a pair of finite numbers, or `width` or `height` not above 0.
- `track` missing; `type` not circuit or sprint; circuit `laps` outside 1–20; fewer than 2 or more than 200 waypoints; a waypoint that isn't a valid point index.
- Malformed `decor`; `seed` not an integer.

The list stops at 20 messages after the graph checks and at 50 overall ([format.js:74](../../src/maps/format.js#L74), [format.js:113](../../src/maps/format.js#L113)).

**Track errors** (valid file, but no race can be built). Thrown by `Track` ([track.js:26](../../src/maps/track.js#L26), [track.js:46](../../src/maps/track.js#L46), [track.js:51](../../src/maps/track.js#L51)):
- "Waypoint N cannot be reached from waypoint M (check one-way roads)."
- "The route is too short: pick waypoints further apart." (fewer than 2 route points)
- "The route is only N units long; at least 600 is needed."

**Warnings** (accepted): unknown `params` keys; an OpenStreetMap source with no attribution.

`loadMap` only validates. The game's "Load a map file" and the editor also build a `Track`, so they catch track errors before saving ([app.js:200-218](../../src/game/app.js#L200-L218), [editor.js:121-150](../../src/editor/editor.js#L121-L150)). `[CODE]`

### 2.10 Minimal example
A 1500 × 1000 rectangle, driven clockwise on screen, 3 laps. It meets every rule above and builds a 5000-unit loop. `[CODE]`

```json
{
  "format": "hgrc-map",
  "version": 1,
  "id": "tiny-square",
  "meta": { "name": "Tiny square" },
  "graph": {
    "points": [[0, 0], [1500, 0], [1500, 1000], [0, 1000]],
    "segments": [[0, 1], [1, 2], [2, 3], [3, 0]]
  },
  "track": { "type": "circuit", "laps": 3, "waypoints": [0, 1, 2, 3] }
}
```

With no `decor`, buildings and trees are generated from seed 1 when it loads.

### 2.11 Functions
| Function | What it does |
|---|---|
| `parseMapText(text)` | Size check, `JSON.parse` (no `eval`), `validateMap`; throws one message listing every error ([format.js:118-130](../../src/maps/format.js#L118-L130)) |
| `loadMap(data, { generateDecor })` | Validates, merges `params` over the defaults, builds `Graph`, `World` (road pieces always; decor from the file or the seed), `Marking`s and `trackSpec` ([format.js:136-147](../../src/maps/format.js#L136-L147)) |
| `serializeMap({...})` | Builds a v1 object; adds `decor` when the world has buildings or trees, and `seed` when given ([format.js:150-164](../../src/maps/format.js#L150-L164)) |
| `slugify(name)` | Lower-case, non-alphanumerics to `-`, at most 48 characters, `map` when empty ([format.js:166-174](../../src/maps/format.js#L166-L174)) |
| `buildTrack(loaded, overrides)` | `new Track(graph, {...trackSpec, ...overrides}, params)` ([track.js:346-349](../../src/maps/track.js#L346-L349)) |

## 3. From waypoints to a track

`Track` ([track.js:34-329](../../src/maps/track.js#L34-L329)) turns the graph and waypoints into everything the race and the AI need. `[CODE]` Race rules that use it (laps, finishing, wrong way, respawn) are in [architecture.md](architecture.md); the AI's use of the racing line is in [ai.md](ai.md).

### 3.1 Route
`routeFromWaypoints` ([track.js:16-32](../../src/maps/track.js#L16-L32)):
- Joins the shortest path between each pair of consecutive waypoints. A circuit adds the leg from the last waypoint back to the first.
- Shortest paths are Dijkstra with a binary heap. One-way segments can only be driven from `p1` to `p2` ([graph.js:124-165](../../src/world/graph.js#L124-L165)).
- An unreachable waypoint gives `null` from the graph and a readable error from the track.
- Two identical consecutive waypoints are skipped.
- The route may use the same road twice; nothing forbids it. `[CODE]`

### 3.2 Samples
`#resample` ([track.js:70-101](../../src/maps/track.js#L70-L101)) places samples about every 10 units (`SAMPLE_STEP`) along the route.
- Each sample has a position, its distance along the route `s`, a unit tangent (from the samples 2 before and 2 after), a racing-line point and a curvature.
- `pointAt(s)` interpolates between samples ([track.js:111-132](../../src/maps/track.js#L111-L132)). It wraps on circuits and clamps on sprints.
- The route must be at least 600 units long ([track.js:51](../../src/maps/track.js#L51)).

### 3.3 Walls
- One rounded road piece per route segment, `roadWidth` wide, roundness at least 8 ([track.js:53-56](../../src/maps/track.js#L53-L56)).
- The walls are the outline of the union of those pieces (`Polygon.union`, [polygon.js:28-48](../../src/geometry/polygon.js#L28-L48)). This is the classic corridor idea, built only along the route.
- Where a side road meets the route, the route wall runs straight across it. Side roads are closed off. `[CODE]`
- Where the route crosses itself (Figure Eight), the overlapping pieces cancel each other's inner walls, so the crossing is open. `[INFERRED]` from how the union works.
- A `SegmentGrid` with 200-unit cells indexes the walls for collision and sensor queries ([spatialGrid.js](../../src/sim/spatialGrid.js)).

### 3.4 Start, finish, laps and sprints
| | Circuit | Sprint |
|---|---|---|
| Route | Closed; last waypoint joins the first | Open; first to last waypoint |
| Laps | `track.laps` from the file (the code falls back to 3, but validation requires it); the race set-up can override it | Always 1 |
| Start line | First waypoint, `s = 0` | `s = min(430, 0.3 × length)` |
| Finish line | The start line, after the last lap | `s = length − min(80, 0.05 × length)` |
| Race distance | `length × laps` | finish `s` − start `s` |
| Drawn lines | One checkered line | Start and finish lines |

Source: [track.js:41-43](../../src/maps/track.js#L41-L43), [track.js:58-65](../../src/maps/track.js#L58-L65), [track.js:161-167](../../src/maps/track.js#L161-L167). The set-up screen offers 1, 2, 3, 4, 5 or 8 laps for circuits ([app.js:232-248](../../src/game/app.js#L232-L248)); the race applies the choice ([race.js:27-30](../../src/sim/race.js#L27-L30)).

- The lap choice is saved in the settings together with `lapsFor`, the id of the map it was chosen for. It is pre-selected only on that map; every other circuit starts at its own default ([app.js:246](../../src/game/app.js#L246), [app.js:327-328](../../src/game/app.js#L327-L328)). `[CODE]` Only the last map raced keeps its choice, because `lapsFor` holds one id. `[CODE]`

### 3.5 Start grid
`gridSlot(k)` ([track.js:140-158](../../src/maps/track.js#L140-L158)):
- Two columns. Row `r` sits `70 + 80 r` units behind the start line; the right-hand column is 30 units further back.
- Columns are offset `±min(0.22 × width, 30)` from the centreline.
- On a circuit, the grid wraps onto the end of the loop and those cars start on lap −1, so their progress is negative.
- On a sprint, slots are clamped to `s ≥ 10`. On sprints shorter than about 1430 units the start line is closer than 430 units, so the back rows clamp to the same spot and cars would start on top of each other. `[CODE]`, traced by reading. The set-up allows up to 7 AI cars with one local player, 6 with two, and 4 online ([app.js:256](../../src/game/app.js#L256)).

### 3.6 Locating cars and progress
- `locate(x, y, hint)` finds the nearest sample ([track.js:173-225](../../src/maps/track.js#L173-L225)).
  - With a hint it only searches 20 samples back and 50 ahead (about −200 to +500 units). Progress can't jump to another part of the track that happens to be close, such as the Figure Eight crossing.
  - Without a hint it searches every sample.
  - It refines the result by projecting onto the two neighbouring sample intervals. It returns `s`, the distance from the centreline, and the side (positive = right of travel).
- `progressOf(lap, s)` is distance travelled since the start line: `lap × length + s − startS` on circuits, `s − startS` on sprints ([track.js:228-231](../../src/maps/track.js#L228-L231)).

### 3.7 Racing line and speed profile
`#racingLine` ([track.js:233-305](../../src/maps/track.js#L233-L305)):
1. Start from the centreline samples.
2. Smooth 160 times with a 1-2-1 average of each sample and its neighbours. After each pass, pull every point back to within `width/2 − 24` of its centreline sample. Sprint end points stay fixed.
3. Curvature at each sample: heading change of the racing line over ±3 samples, divided by the distance.
4. `speedProfile(grip, brake, vTop)` returns a target speed per sample: `min(vTop, √(grip / curvature))`, then a backward pass so the car can brake in time (`v² ≤ v_next² + 2 · brake · step`). Circuits do this pass twice so it wraps.

The AI scales grip and braking by difficulty; see [ai.md](ai.md).

### 3.8 Pickup rows
`pickupRows(count)` ([track.js:308-328](../../src/maps/track.js#L308-L328)) spaces `count` rows evenly over the race distance. Each row slides up to 200 units either way to the straightest nearby spot. The race places 3 rows on circuits and 4 on sprints, with 3 boxes across the road in each row ([race.js:51](../../src/sim/race.js#L51), [items.js:30-39](../../src/sim/items.js#L30-L39)). What the items do is in [architecture.md](architecture.md). Pickups are provisional (P-015).

## 4. World generation and what the race uses

### 4.1 Road graph
`Graph` ([graph.js](../../src/world/graph.js)) holds points and segments. A segment with `oneWay` may only be driven `p1 → p2`. `[CODE]`
- `toJSON` / `fromJSON`: the compact file form ([graph.js:12-28](../../src/world/graph.js#L12-L28)).
- `fromClassic`: reads the classic save form, where segments refer to points by value ([graph.js:31-36](../../src/world/graph.js#L31-L36)). Only the build script uses it.
- `insertPointOnNearestSegment(loc, snap)`: splits the nearest road at the projection of `loc`, or returns an end point within `snap` ([graph.js:98-117](../../src/world/graph.js#L98-L117)). Used for waypoints that are not on existing points.

### 4.2 World layers
`World` ([world.js:21-174](../../src/world/world.js#L21-L174)):

| Layer | How it's made | Who uses it |
|---|---|---|
| `envelopes` (road pieces) | `generateRoads`: one rounded rectangle per segment, `roadWidth` wide ([world.js:33-37](../../src/world/world.js#L33-L37)) | Both race views and the editor draw them. `loadMap` always builds them. |
| `buildings` | Seeded generation or the file's `decor` | Drawn only. Cars don't collide with them. |
| `trees` | Seeded generation or the file's `decor` | Drawn only. No collision. |
| `roadBorders` | `generateBorders`: union outline of all road pieces ([world.js:40-46](../../src/world/world.js#L40-L46)) | **Nothing in the app calls it.** `[CODE]` |
| `laneGuides` | `generateLaneGuides`: union of half-width pieces ([world.js:48-53](../../src/world/world.js#L48-L53)) | **Nothing calls it.** The editor places markings on the road centreline instead. `[CODE]` |

`generate(seed)` (roads, borders and decor together) also exists but isn't called. `[CODE]`

### 4.3 Seeded decor
`generateDecor(seed)` uses a seeded generator (mulberry32, [rng.js](../../src/core/rng.js)); the classic code used `Math.random`. `[CODE]`
- **Buildings** ([world.js:91-127](../../src/world/world.js#L91-L127)):
  1. Take the outline of wide road pieces (`roadWidth + buildingWidth + 2 × spacing`) and keep edges at least `buildingMinLength` long.
  2. Cut each edge into equal building lengths with `spacing` gaps.
  3. Make a `buildingWidth`-deep rectangle on each piece.
  4. Drop any rectangle that overlaps an earlier one or comes closer than `spacing`. This compares every pair, after a bounding-box check.
  5. Height: random 140–280. Positions don't use the seed, only heights do.
- **Trees** ([world.js:129-173](../../src/world/world.js#L129-L173)):
  - Random points in the padded bounding box of roads and buildings.
  - A tree is kept if it is not on or within `treeSize/2` of a road piece or building, is within `2 × treeSize` of one, and is at least `treeSize` from other trees.
  - Generation stops after 100 rejected tries in a row.

### 4.4 Markings and traffic lights
- Markings are drawn by the 2D view and the editor ([markings.js:40-54](../../src/world/markings.js#L40-L54)). **The 3D view doesn't draw them**; it is never given them ([session.js:85](../../src/game/session.js#L85)). Cars ignore them. `[CODE]`
- `updateLights(markings, graph, seconds)` ([markings.js:109-137](../../src/world/markings.js#L109-L137)):
  - Groups each light with its nearest junction (a point with more than 2 segments).
  - Cycles the group by elapsed seconds: one light at a time is green 2 s, then yellow 1 s; the others are red.
  - **Nothing calls it** `[CODE]`, so lights stay in their initial `off` state and are drawn with all three lamps dim.

### 4.5 What the race actually uses
- **Track** (from graph + waypoints + `roadWidth`, `roadRoundness`): walls, samples, racing line, start grid, pickup rows. This is the only part that affects driving. `[CODE]`
- **Road pieces and graph segments of the whole map**: drawn as roads and dashed centre lines. Roads off the route are visible but walled off.
- **Buildings and trees**: scenery only.
- **Markings**: 2D view only, no effect.

The build path is `loadMap` then `new Track` in `buildRace` ([raceSetup.js:24-35](../../src/game/raceSetup.js#L24-L35)). Online, the host sends the whole map object to the other players, so custom maps work online ([app.js:841](../../src/game/app.js#L841); see [multiplayer.md](multiplayer.md)).

## 5. Bundled maps

`maps/index.json` lists the maps in menu order. Each entry has `id`, `file`, `name`, `description`, `type`, `laps`, `length`, `source`, `attribution`, `license`, and on four maps `difficulty`. Since 2026-12-27 each entry also has `outline`: 48 points along the route, scaled into a 100 × 100 box, for the map cards (`trackOutline` in [src/maps/outline.js](../../src/maps/outline.js); drawn by [src/ui/mapCard.js](../../src/ui/mapCard.js)). The app doesn't use `difficulty`. `[CODE]` The selection of these six maps is provisional (P-016).

### 5.1 The six maps
Values from the map files and `maps/index.json` `[CODE]`. The test suite checks each `length` against a freshly built track and that check passed `[RUNTIME]`.

| id | Name | Kind | Laps | Length (units, km) | Road width | Source | Licence and attribution |
|---|---|---|---|---|---|---|---|
| `oval-raceway` | Oval Raceway | circuit | 3 | 9,503 (0.95 km) | 200 | Generated by the build script | "Same as the HGRC project" |
| `serpentine` | Serpentine | circuit | 2 | 15,001 (1.50 km) | 180 | Generated | Same |
| `figure-eight` | Figure Eight | circuit | 2 | 12,501 (1.25 km) | 180 | Generated | Same |
| `hilltop-sprint` | Hilltop Sprint | sprint | 1 | 4,686 (0.47 km) | 125 | Classic save converted: `classic/world/saves/path_finding.world` | "Unknown (see docs/provenance.md)" |
| `city-circuit` | City Circuit | circuit | 2 | 8,403 (0.84 km) | 125 | Loop found automatically in the classic save `big_with_target.world` (an OpenStreetMap import); all streets two-way | ODbL 1.0. "© OpenStreetMap contributors (ODbL). Place, query and date of the original import are unknown." |
| `city-sprint` | City Sprint | sprint | 1 | 7,822 (0.78 km) | 125 | Classic save converted: `big_with_target.world`, start to target, one-way flags kept as saved | ODbL 1.0, same attribution |

Road widths since 2026-12-27 (D-009): about 20% wider than before (170 → 200, 150 → 180, 100 → 125). Lengths are unchanged: a route is measured along its centre line. `[RUNTIME]` The rebuilt maps: [evidence/2026-12-27-roads/](../evidence/2026-12-27-roads/city-circuit-3d.png).

Sprint race distances follow section 3.4: about 4,176 units on Hilltop Sprint and 7,312 on City Sprint (start line at 430, finish 80 before the end). `[CODE]` Where the classic saves came from: [../provenance.md](../provenance.md).

| id | Points | Segments (one-way) | Waypoints | Buildings | Trees | Seed in file |
|---|---|---|---|---|---|---|
| `oval-raceway` | 44 | 44 (0) | 15 | 16 | 139 | 11 |
| `serpentine` | 90 | 90 (0) | 13 | 20 | 155 | 23 |
| `figure-eight` | 98 | 98 (0) | 13 | 3 | 123 | 37 |
| `hilltop-sprint` | 15 | 15 (0) | 2 | 44 | 88 | none (decor generated with seed 41 at build time) |
| `city-circuit` | 447 | 473 (0) | 3 | 419 | 467 | none (decor generated with seed 43 at build time) |
| `city-sprint` | 448 | 474 (179) | 2 | 419 | 467 | none (same decor as City Circuit) |

All six files carry their decor, so no map generates decor at load time. `[CODE]`

### 5.2 How `scripts/build-maps.mjs` builds them
Run with `npm run maps`. On 2026-12-23 it built, and on 2026-12-27 rebuilt with the wider roads, the six maps listed in `maps/index.json` `[RUNTIME]`. The script says running it twice gives identical files ([build-maps.mjs:4](../../scripts/build-maps.mjs#L4)); everything it uses is seeded or pure geometry `[INFERRED]`, but that was not checked by running it twice.

Every map passes `validateMap` and builds a `Track` before it is written; otherwise the script throws ([build-maps.mjs:45-68](../../scripts/build-maps.mjs#L45-L68)).

**Classic saves** ([build-maps.mjs:24-30](../../scripts/build-maps.mjs#L24-L30)):
- The `.world` file must start with `const world = World.load(`. The text between the first `(` and the last `)` is parsed with `JSON.parse`. The file is never executed.
- Graph via `Graph.fromClassic`; params from the save where present ([build-maps.mjs:32-36](../../scripts/build-maps.mjs#L32-L36)), but road width 125 (`CITY_WIDTH`, [build-maps.mjs:19-22](../../scripts/build-maps.mjs#L19-L22)).
- **Buildings and trees are generated** around the wider roads with `World.generateDecor`: seed 41 for Hilltop Sprint, seed 43 for the city, one decor shared by both city maps. Until 2026-12-26 they were copied from the classic saves, which placed them next to the old 100-wide roads. `[CODE]`
- The classic Start and Target markings become the first and last waypoints. Each is projected onto its nearest road and becomes a new point there, or an existing end point within 25 units ([build-maps.mjs:38-41](../../scripts/build-maps.mjs#L38-L41)). That is why Hilltop Sprint has 15 points where the classic save has 13.
- **Hilltop Sprint**: `path_finding.world` as a sprint ([build-maps.mjs:73-99](../../scripts/build-maps.mjs#L73-L99)).
- **City Sprint**: `big_with_target.world` as a sprint with one-way flags as saved ([build-maps.mjs:101-128](../../scripts/build-maps.mjs#L101-L128)). Those flags come from the classic import, which also read `"oneway":"no"` and `lanes=1` as one-way (classic KI-14). So some of the 179 one-way segments may be two-way streets in reality. `[INFERRED]`

**City Circuit loop finder** ([build-maps.mjs:130-156](../../scripts/build-maps.mjs#L130-L156), [build-maps.mjs:175-232](../../scripts/build-maps.mjs#L175-L232)):
1. Copy the city graph and make **every street two-way**, because the classic one-way flags are unreliable.
2. Start point A: the classic Start marker, projected onto the road.
3. Candidate turning points: junctions (3 or more roads) 1200–3800 units from A, sorted by position, thinned to about 40.
4. For each pair B, C at least 1200 apart: shortest path A→B; then B→C avoiding the first leg's roads; then C→A avoiding both. Reject a loop that visits any point twice or whose length is outside 6000–12000.
5. Score: 400 × sharp-turn count (3 per turn over 100°, 1 per turn over 60°) + 0.2 × |length − 9000|. Lower is better.
6. Take the best 40. Build the real `Track` for waypoints `[A, B, C]` and reject it if two parts of the route that are at least 4 road widths apart along the track come within 1.6 road widths of each other (walls would merge into shortcuts). The first one that passes is used.
7. The loop is chosen at the classic width, 100, although the road is built 125 wide. At 125 the "4 road widths along the track" window grows to 500 units, which let through a loop with a hairpin. In that loop 2 to 4 of 6 AI cars never finished (checked 2026-12-27 with seeds 3, 5 and 7). The proven loop at width 125 keeps distant parts of the route 350 units apart (centre to centre). `[RUNTIME]`

The final check runs on the route the game will build, which uses plain shortest paths without the "avoid" sets. `[CODE]` The result: 3 waypoints, a 33-point route, 8,403 units, 2 laps.

**Generated circuits** ([build-maps.mjs:235-304](../../scripts/build-maps.mjs#L235-L304)):
- Each is a closed ring of points (rounded to 0.01) joined in order. Roundness 12, `buildingMinLength` 180.
- Decor is generated with the map's seed and saved in the file, together with the seed.
- Waypoints are every ⌊n/12⌋-th point.

| Map | Shape | Width, laps, seed |
|---|---|---|
| Oval Raceway | Two 2400-unit straights (y = ±750) joined by semicircles of radius 750, 13 points per bend. Point order is reversed so that point 0, the start, is on the main straight. | 170, 3, 11 |
| Serpentine | 90 points on `r = 1900 + 420 sin 5t`: a five-lobe ring | 150, 2, 23 |
| Figure Eight | 98 points on a stretched lemniscate of Gerono, `x = 1900 sin t`, `y = 1100 sin 2t`, from `t = π/4` so that no point sits on the crossing. The crossing has no graph node. | 150, 2, 37 |

The index order is fixed at the end of the script ([build-maps.mjs:306-309](../../scripts/build-maps.mjs#L306-L309)).

## 6. OpenStreetMap import

`parseOsm(data, { drivableOnly = true })` in [osm.js](../../src/world/osm.js#L34-L88). `[CODE]`

| Step | Behaviour |
|---|---|
| Input | Overpass JSON: `{ "elements": [...] }`. Throws without an `elements` array or without any node that has numeric `lat`/`lon`. |
| Ways kept | Elements of type `way` with a `nodes` array. If **any** way has a `highway` tag, only drivable highways are kept: motorway, trunk, primary, secondary, tertiary, unclassified, residential, their `_link` roads, living_street, service, road ([osm.js:14-18](../../src/world/osm.js#L14-L18), [osm.js:39](../../src/world/osm.js#L39)). |
| Units | 10 units per metre. Height = Δlatitude × 111,000 m × 10; width scaled by the cosine of the middle latitude. Origin at the north-west corner of the bounding box of all nodes; `y` grows southwards ([osm.js:41-55](../../src/world/osm.js#L41-L55)). The test checks that 0.001° of latitude is about 1110 units `[RUNTIME]`. |
| Points | Only nodes used by kept ways. Each gets `osmId`, which is **not saved**: the file stores coordinates only. |
| Segments | One per consecutive node pair. Pairs with an unknown node are skipped. A way without tags doesn't throw: it is dropped by the drivable filter, or kept as two-way when the data has no `highway` tags at all. Duplicate pairs are dropped. |
| Speed | Nodes are looked up in a `Map`, not by linear search. |
| Result | `{ graph, bbox, stats: { nodes, ways, segments, oneWay } }` |

**One-way rules** (`onewayDirection`, [osm.js:20-28](../../src/world/osm.js#L20-L28)), checked in this order:

| Tags | Result |
|---|---|
| `oneway` = `yes`, `true` or `1` | One-way in node order |
| `oneway` = `-1` or `reverse` | One-way against node order (the segment's ends are swapped) |
| `oneway` = `no`, `false` or `0` | Two-way |
| `junction` = `roundabout` or `circular` | One-way in node order |
| `highway` = `motorway` | One-way in node order |
| anything else, including `lanes=1` | Two-way |

**Query helper**: `overpassQuery()` ([osm.js:94-102](../../src/world/osm.js#L94-L102)) returns Overpass QL for ways with `highway` primary, secondary, tertiary, unclassified, residential, living_street or service. It asks for JSON with a 25 s timeout and includes the ways' nodes. With no arguments it uses overpass-turbo's `{{bbox}}` placeholder; otherwise it takes south, west, north, east. The query doesn't ask for motorway, trunk or link roads, although the parser would keep them.

**No network access from the editor.** The editor shows the query in a dialog. The person runs it on overpass-turbo.eu (an ordinary link that opens a new tab), exports raw JSON and pastes it back ([editor.html:65-78](../../editor.html#L65-L78)). The editor's own requests go only to `maps/` on its own server, and its Content Security Policy (`connect-src 'self' blob: data:`) blocks anything else ([editor.html:6](../../editor.html#L6)). `[CODE]`

After an import the editor ([editor.js:538-570](../../src/editor/editor.js#L538-L570)):
- replaces the graph and clears waypoints and markings;
- treats the result as a new map: it is not tied to the custom map that was open before, so saving won't overwrite that map. Its id comes from the name, so an import saved without renaming becomes `osm-map`, and saving a second one unrenamed replaces the first `[INFERRED]` ([editor.js:184-188](../../src/editor/editor.js#L184-L188));
- sets road width to 125 (100 until 2026-12-26);
- starts fresh map details ([editor.js:555](../../src/editor/editor.js#L555)): name "OSM map", empty description, today's date as `created`, `source` "OpenStreetMap (Overpass API)", `license` "ODbL 1.0" and `attribution` "© OpenStreetMap contributors". Only the author is kept from the previous map;
- marks the buildings and trees as out of date.
- The decor seed is not reset; it carries over from the previous map. `[CODE]`

The bounding box is found with a plain loop over the nodes, not `Math.min(...list)`, so a large paste doesn't hit the JavaScript argument limit ([osm.js:41-51](../../src/world/osm.js#L41-L51)). `[CODE]`

Not verified: an import of real data from a live Overpass query `[UNKNOWN]`. Only the unit test's small hand-written sample was run `[RUNTIME]`. A possible problem with large imports `[INFERRED]`, not observed: decor generation compares every pair of building lots, so it may be slow on a big city.

Provenance and licence rules for imported maps: [../provenance.md](../provenance.md).

## 7. Custom maps and storage

[storage.js](../../src/game/storage.js) keeps everything in the browser's `localStorage`. `[CODE]`

| Key | Contents |
|---|---|
| `hgrc.maps.v1` | JSON array of full v1 map objects, newest first. Saving replaces any map with the same `id` ([storage.js:58-66](../../src/game/storage.js#L58-L66)). |
| `hgrc.settings.v1` | Settings, including `mapId` (default `oval-raceway`), `laps` (0 = the map's own count) and `lapsFor` (the map `laps` was chosen for; not in the defaults, written by the set-up screen) |
| `hgrc.ghost.v1.<mapId>.<laps>` | Time-trial ghosts |

- When `localStorage` refuses the write, saving throws "Browser storage is full: delete a custom map or export it to a file." The size limit depends on the browser. `[UNKNOWN]`
- `deleteCustomMap(id)` exists but nothing calls it, so there is **no way to delete one custom map** in the UI. Settings has "delete all saved settings, ghosts and custom maps" ([app.js:959-965](../../src/game/app.js#L959-L965)). `[CODE]`
- Ghosts are keyed by map id and lap count only. Editing a custom map and saving it under the same id keeps the old ghost and record. `[INFERRED]`

**In the game** ([app.js:127-225](../../src/game/app.js#L127-L225)):
- The map list is the bundled maps from `maps/index.json`, then custom maps marked "(my map)".
- Custom entries show no length, because they don't carry one.
- "Load a map file (.json)…" ([index.html:41](../../index.html#L41)) validates the file, builds a `Track`, then saves it as a custom map and selects it.
- If the file's `id` equals a bundled map's id, the loader adds `-custom` to it, so the bundled map is never hidden or replaced ([app.js:206](../../src/game/app.js#L206)). `[CODE]` The editor does the same when saving (section 8.4). A custom map that already has the new id is replaced, as with any save. `[CODE]`

## 8. The map editor

`editor.html` with [editor.js](../../src/editor/editor.js) and [editor.css](../../styles/editor.css). Opened from the main menu's "Map editor" button ([index.html:25](../../index.html#L25)). The page declares `<meta charset="utf-8">` and a strict Content Security Policy ([editor.html:4-6](../../editor.html#L4-L6)).

![Editor after drawing a new loop](../screenshots/2026-12-23_editor-new-loop.png)

*editor.html, headless Chrome 159, 1280×720, 2026-12-23, smoke test. A five-point loop drawn on an empty map, route tool active with waypoints 1 (green, the start) to 3. Red lines are the track walls; the dashed cyan line is the route. Buildings and trees have been generated.* `[RUNTIME]`

On load it fetches `maps/index.json` and opens the first bundled map (Oval Raceway), unless the address is `editor.html#edit=<id>` and a custom map with that id exists ([editor.js:687-706](../../src/editor/editor.js#L687-L706)). Nothing in the app links to `#edit=`; it has to be typed. `[CODE]`

### 8.1 Layout
- **Toolbar** ([editor.html:13-29](../../editor.html#L13-L29)): ← Game; tools Roads, Route, Markings (plus a marking-type list, shown only with Markings); New, Open…, Import OpenStreetMap…, Regenerate buildings and trees, Save to my maps, Export file, Test drive.
- **Side panel** ([editor.html:32-54](../../editor.html#L32-L54)):
  - Map: name, description, author, licence, attribution, source.
  - Track: type (circuit or sprint), laps (circuits only, 1–20), road width (60–400 in steps of 10; new maps start at 140; 120 until 2026-12-26), "Clear route".
  - Check: the live list of problems (8.3).
  - Help, and a stats line (points, roads, one-way roads, buildings, trees, markings).
- Form changes apply when a field fires `change` ([editor.js:152-182](../../src/editor/editor.js#L152-L182)).

### 8.2 Tools, mouse and keys
| Tool (key) | Left click | Right click (without dragging) | Other |
|---|---|---|---|
| **Roads** (`G`) | On empty ground: add a point (whole units) and join it to the selected point. On a point: join it to the selected point and select it; drag to move it. | If a point is selected: deselect. Otherwise delete the point under the cursor (and its roads), or else the nearest road. | Over a road: `O` toggles one-way, `R` reverses its direction. `Delete`/`Backspace` deletes the selected point. `Esc` deselects. |
| **Route** (`T`) | On a point: add it as the next waypoint (not twice in a row). On a road: split the road there and add the new point. | Remove the last waypoint. | "Clear route" removes all. The first waypoint is the start line. |
| **Markings** (`M`) | Near a road: place the chosen marking on the road's centreline, facing along the road, width `roadWidth/2`, height `roadWidth/4` | Remove the nearest marking within 40 screen px | Type list: stop, yield, crossing, parking, traffic light |

Source: [editor.js:231-315](../../src/editor/editor.js#L231-L315), [editor.js:368-402](../../src/editor/editor.js#L368-L402).

- "Near" means within 12 screen pixels of a point, or within the larger of 10 screen pixels and half the road width of a road ([editor.js:88-114](../../src/editor/editor.js#L88-L114)).
- **View**: the mouse wheel zooms around the cursor (zoom 0.01–4). Drag with the middle button, the right button, or Space + left button to pan. Loading a map fits it to the window ([editor.js:62-75](../../src/editor/editor.js#L62-L75), [editor.js:354-366](../../src/editor/editor.js#L354-L366)).
- Keys are ignored while typing in a form field. There is **one** `keydown` listener for the page, added once ([editor.js:368](../../src/editor/editor.js#L368)).
- There is no undo. `[CODE]`

### 8.3 Check list
`runCheck` ([editor.js:121-150](../../src/editor/editor.js#L121-L150)) runs after every change. It serialises the map without decor, validates it, and tries to build the route and the `Track`. It lists:

| Colour | Message |
|---|---|
| red | Every `validateMap` error |
| amber | Every `validateMap` warning |
| green | "Track OK: N units (X km) × L laps." |
| red | The track error (unreachable waypoint, too short) |
| red | "Route: choose at least 2 waypoints with the Route tool." |
| amber | "Long race: hand steering gets tiring after 2-3 minutes." when the race is over 60,000 units |
| amber | 'Roads changed: press "Regenerate buildings and trees".' |

When the track builds, its walls, start line and route are drawn on the map.

### 8.4 Regenerate, save, export, open, new
- **Road pieces** are rebuilt on every change, and live while dragging a point ([editor.js:78-86](../../src/editor/editor.js#L78-L86), [editor.js:329-335](../../src/editor/editor.js#L329-L335)).
- **Buildings and trees** are not rebuilt automatically. After a road change they are drawn faded and the check list asks for "Regenerate buildings and trees". That button adds 1 to the seed and regenerates, so each press gives a new layout ([editor.js:419-429](../../src/editor/editor.js#L419-L429)). One-way and direction changes don't mark them out of date.
- **Save to my maps**, **Export file** and **Test drive** first refuse if the check list has any red item. Then they regenerate out-of-date decor with the current seed and serialise the map with decor and seed ([editor.js:431-442](../../src/editor/editor.js#L431-L442)).
  - Save writes to `hgrc.maps.v1` and reports the id ([editor.js:452-465](../../src/editor/editor.js#L452-L465)).
  - Export downloads `<id>.json` ([editor.js:467-476](../../src/editor/editor.js#L467-L476)).
- **Map id** ([editor.js:184-188](../../src/editor/editor.js#L184-L188)):
  - When editing a custom map, its id is kept, so saving overwrites it even after a rename.
  - Otherwise the id is the slug of the name.
  - If that equals a bundled map's id, `-custom` is added. Editing "Oval Raceway" saves as `oval-raceway-custom`, so **bundled maps are never overwritten**.
- **Open…** lists bundled maps (fetched from `maps/`) and custom maps, or takes a `.json` file through `parseMapText` ([editor.js:499-535](../../src/editor/editor.js#L499-L535)). Classic `.world` files can't be opened; only the build script reads them.
- **New** asks for confirmation if the map has points, then starts an empty map ([editor.js:405-417](../../src/editor/editor.js#L405-L417)).

### 8.5 Test drive and links
- **Test drive** saves the map, sets it as the selected map and opens `index.html#map=<id>` ([editor.js:478-490](../../src/editor/editor.js#L478-L490)).
- The game reads `#map=<id>`. If the id exists it selects the map, clears the hash and opens the "Race against AI" set-up ([app.js:967-976](../../src/game/app.js#L967-L976)).
- `window.__editor` exposes the editor's whole state object for the automated smoke test ([editor.js:43](../../src/editor/editor.js#L43)).

### 8.6 Drawing
`draw()` runs on `requestAnimationFrame` but only repaints when something changed ([editor.js:573-684](../../src/editor/editor.js#L573-L684)). Layers in order:
1. Grass, grey road pieces.
2. Flat buildings and trees, faded when out of date.
3. Red track walls and the white start line.
4. The dashed cyan route.
5. Markings.
6. Graph lines: one-way roads dashed with an arrow; the hovered road in orange.
7. Points; numbered waypoints (1 in green).
8. A rubber-band line from the selected point to the mouse.

### 8.7 Limitations `[CODE]`
- No undo; no way to delete a single custom map (section 7).
- Only road width can be edited among `params`; roundness and the building and tree sizes keep their defaults or the loaded values.
- No marking preview before placing, and markings have no effect on races (section 4.4).
- Traffic lights never change state (section 4.4).
- The check list rebuilds the `Track` and serialises the map on every change. That is cheap on the bundled maps; on a large import it may be slow. `[INFERRED]`
- A very short sprint can stack cars on the grid (section 3.5) and the check list doesn't warn about it.

## 9. Classic known issues addressed

Issue numbers refer to [../classic/known-issues.md](../classic/known-issues.md). Open issues in the new app are tracked in [known-issues.md](known-issues.md).

| Classic issue | Status in the new code | How |
|---|---|---|
| KI-10: races need a Target marking; a map without one crashes | **Fixed** `[CODE]` | There is no Target marking. `track` with at least 2 waypoints is required by validation, and a bad route gives a readable error before any race starts (section 2.9). |
| KI-11: maps are executable JavaScript; choosing a map means editing script tags | **Fixed** `[CODE]` | Maps are JSON read with `JSON.parse`; even classic saves are parsed as text. Maps are chosen from a list; files can be loaded in the game and the editor. The pages' CSP allows scripts only from this server. |
| KI-12: the editor doesn't regenerate the world after edits | **Fixed, with one manual step** `[CODE]` | Road pieces and the track preview update on every change. Buildings and trees regenerate on a button, or automatically when saving (section 8.4). |
| KI-13: no load-from-file; saves always named `name.world` | **Fixed** `[CODE]` | Open… lists maps and accepts files; Export names the file `<id>.json`. |
| KI-14: OpenStreetMap one-way read from a truthy check; untagged ways throw; linear node search | **Fixed** `[CODE]`; unit-tested `[RUNTIME]` | `onewayDirection` (section 6); untagged ways and unknown nodes are skipped; node lookup by `Map`. The converted City Sprint still carries the old flags. |
| KI-15: an unreachable target crashes the race page | **Fixed** `[CODE]`; unit-tested `[RUNTIME]` | `getShortestPath` returns `null`; `Track` throws "Waypoint N cannot be reached from waypoint M (check one-way roads)." |
| KI-16: the graph editor adds a `keydown` listener each time it is enabled | **Fixed** `[CODE]` | One listener for the whole editor page; state lives in one `ed` object, not globals. |
| KI-27: traffic lights only advance inside `world.draw`, timed by frame count | **Partly addressed** `[CODE]` | `updateLights` uses elapsed seconds, but nothing calls it, so lights never change. They are drawn in 2D only and cars ignore them. |

Also: the classic editor ran `JSON.stringify` on the whole graph every frame. The new editor repaints only after a change, and serialises only when the map changes. `[CODE]`

## 10. Tests and verification

`npm test` passed 42 of 42 tests on 2026-12-23 (Windows 11, Node 24) `[RUNTIME]`. How to run them: [../running-and-testing.md](../running-and-testing.md). The map-related tests:

| Test file | What passed `[RUNTIME]` |
|---|---|
| [tests/maps.test.mjs](../../tests/maps.test.mjs) | Every bundled map validates, builds a track with more than 10 wall segments, matches its `length` in `index.json`, and OSM-sourced maps carry "OpenStreetMap contributors". Validation rejects a wrong `format`, an out-of-range segment index, `NaN` coordinates, a single waypoint, a path-like id, and JavaScript text. An unreachable waypoint gives "cannot be reached". On Oval Raceway, 8 grid slots are on the road and behind the line, and walking the centreline counts exactly one lap. `serializeMap` round-trips graph, track and decor, and decor generation is deterministic. OSM one-way rules (`no`, `yes`, `-1`, `lanes=1`, roundabout) and skipping of bad data; north is up; 0.001° latitude ≈ 1110 units. |
| [tests/geometry.test.mjs](../../tests/geometry.test.mjs) | Segment intersection; degenerate inputs; polygon containment and the union outline; shortest path respects one-way roads and returns `null` when unreachable; graph JSON and classic-format import; splitting a road; seeded random numbers repeat. |

Other runtime checks on 2026-12-23 (headless Chrome 159) `[RUNTIME]`:
- `npm run maps` built the six maps in `maps/index.json`.
- Headless AI-only races finished on all six maps.
- Editor smoke test: drew a new loop, set a route, saved it as `smoke-test-loop` (6488 units long) and test-drove it in the 3D view ([scripts/smoke.mjs](../../scripts/smoke.mjs)).

Not verified:
- An OpenStreetMap import of real data from a live Overpass query `[UNKNOWN]`.
- Editor performance on large maps `[UNKNOWN]`.
- Editing by a person with a real mouse; all editor input came from the test driver `[UNKNOWN]`.
