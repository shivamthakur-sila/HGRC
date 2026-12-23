# Classic app: architecture

> Status: describes commit `f8ca25b` as it is. Nothing here is proposed; planned changes are in [../blueprint/blueprint.md](../blueprint/blueprint.md).
> Tags: `[RUNTIME]` observed in the 2026-12-22 run (see [../running-and-testing.md](../running-and-testing.md)), `[CODE]` from reading the source, `[INFERRED]` a reasoned conclusion.
> **Since 2026-12-23** this page describes the **classic app**, kept under `classic/` (file links point there; line numbers still match `f8ca25b`). The new app's version of this page: [../current/architecture.md](../current/architecture.md).

## 1. Overview

HGRC is a **static browser app with no build step**. `[CODE]`
- Each page is an HTML file that loads many plain `<script>` files in a fixed order. The scripts share state through **global variables**; there are no modules or bundler.
- There is no `package.json`, no dependency manager, no automated tests, no `LICENSE` and no CI. [README.md](../../README.md) contains only `# RacingGame`. `[RUNTIME]` (repository listing)
- Everything is drawn with the Canvas 2D API. There is no WebGL and no 3D engine; the 3D view is a hand-written perspective projection. See [rendering-and-audio.md](rendering-and-audio.md). `[CODE]`
- No network requests are made beyond loading the page's own files. `[RUNTIME]`: the 2026-12-22 run saw only same-origin requests.

The code descends from two public JavaScript courses: a self-driving car course and a "virtual world" map course. See [../provenance.md](../provenance.md).

## 2. Pages (entry points)

| Page | Purpose | Main script | Map loaded | Player input | Evidence |
|---|---|---|---|---|---|
| [index.html](../../index.html) | Redirects to `camera.html` ([index.html:4](../../index.html#L4)) | none | none | none | `[RUNTIME]` ended on `/camera.html` |
| [race.html](../../classic/race.html) | Race: you against 100 AI cars, fake-3D chase view | [race.js](../../classic/race.js) | `path_finding.world` | Arrow keys | `[RUNTIME]` |
| [camera.html](../../classic/camera.html) | Same race, steered by two blue markers seen by the webcam | race.js + [cameraControls.js](../../classic/cameraControls.js) | `path_finding.world` | Webcam markers | `[RUNTIME]` loads; real markers not tested |
| [phone.html](../../classic/phone.html) | Same race, steered by tilting the phone | race.js + [phoneControls.js](../../classic/phoneControls.js) | `path_finding.world` | Device motion, touch | `[RUNTIME]` loads in mobile emulation; no real phone tested |
| [sim.html](../../classic/sim.html) | AI training: 500 AI cars, top-down view, network visualiser | [sim.js](../../classic/sim.js) | `path_finding.world` | 💾 / 🗑️ buttons | `[RUNTIME]` |
| [world/index.html](../../classic/world/index.html) | World/map editor | inline script ([world/index.html:67-168](../../classic/world/index.html#L67-L168)) | `big_with_target.world` | Mouse and toolbar | `[RUNTIME]` |

Screenshots of every page: [../screenshots/README.md](../screenshots/README.md).

### How a race page is put together `[CODE]`
`race.html`, `camera.html` and `phone.html` load the **same** scripts and the same [race.js](../../classic/race.js). They differ only in what runs afterwards:
- `race.html`: nothing extra. The player car keeps its keyboard `Controls("KEYS")`.
- `camera.html` loads [markerDetector.js](../../classic/markerDetector.js) and [cameraControls.js](../../classic/cameraControls.js) **after** race.js. An inline script then replaces the player's controls: `myCar.controls = new CameraControls(ironManCanvas)` ([camera.html:62-65](../../classic/camera.html#L62-L65)).
- `phone.html` loads [phoneControls.js](../../classic/phoneControls.js) first and ends with `myCar.controls = new PhoneControls(cameraCanvas)` ([phone.html:63-65](../../classic/phone.html#L63-L65)). It also hides the minimap and leaderboard with inline styles.

To change the map, you edit the `<script src="world/saves/...">` line in **each** page, for example [race.html:41-43](../../classic/race.html#L41-L43). `[CODE]`

## 3. Script load order and global state

Load order matters because later scripts overwrite globals from earlier ones. `[CODE]`

1. World library (`world/js/**`): `World`, `Viewport`, markings, editors, items, maths helpers, primitives.
2. Map save: defines the global **`world`**, for example `const world = World.load({...})`.
3. Car save [saves/right_hand_rule.car](../../classic/saves/right_hand_rule.car): defines the global **`carInfo`**.
4. Game scripts: `camera.js`, `sound.js`, `miniMap.js`, `visualizer.js`, `network.js`, `sensor.js`, **`utils.js`**, `controls.js`, `car.js`, then `race.js` or `sim.js`.

**Duplicate globals.** The root [utils.js](../../classic/utils.js) redefines `lerp`, `getIntersection` and `getRandomColor`, which [world/js/math/utils.js](../../classic/world/js/math/utils.js) already defines. On game pages the root copy loads last and wins. Its `getIntersection` has **no epsilon guard** ([utils.js:5-23](../../classic/utils.js#L5-L23)), whereas the world copy does ([world/js/math/utils.js:78-97](../../classic/world/js/math/utils.js#L78-L97)). `[RUNTIME]`: `getIntersection` included `eps` on the editor page and did not on `race.html`. This matters because the polygon operations in `world/js` were written against the guarded version. See KI-17 in [known-issues.md](known-issues.md).

### Main globals on race pages `[CODE]`
| Global | Defined in | Meaning |
|---|---|---|
| `world` | map save | `World` instance: road graph, borders, buildings, trees, markings, and `corridor` once generated |
| `carInfo` | `.car` save | Saved car whose `brain`, physics and sensor settings are copied into every car |
| `cars`, `myCar` | [race.js:26-27](../../classic/race.js#L26-L27) | `cars[0]` is the player ("Me"); 100 AI cars follow. The array is **re-sorted every frame** by progress. |
| `started`, `frameCount` | [race.js:61-62](../../classic/race.js#L61-L62) | Countdown flag; frame counter reset at GO |
| `roadBorders` | [race.js:49-56](../../classic/race.js#L49-L56) | Wall segments the cars collide with: the corridor borders when a Target exists |
| `camera`, `miniMap`, `viewport` | race.js | Renderers |
| `controls` (camera.html only) | inline script | The `CameraControls` instance |

## 4. Race game loop ([race.js:187-235](../../classic/race.js#L187-L235)) `[CODE]`

Startup:
1. Build 1 keyboard car and 100 AI cars at the first Start marking. Every car gets `car.load(carInfo)` ([race.js:77-105](../../classic/race.js#L77-L105)).
2. If `localStorage.bestBrain` exists, give every car a parsed copy of it, mutated by 0.1 from index 2 onward ([race.js:30-38](../../classic/race.js#L30-L38)).
3. Generate the corridor from the player to the Target and use its borders as the walls ([race.js:49-56](../../classic/race.js#L49-L56)).
4. Start a 3-2-1-GO countdown, 1 s per step ([race.js:136-157](../../classic/race.js#L136-L157)). At GO, `started = true` and the engine sound is created.

Each frame, through `requestAnimationFrame`:
1. If `started`, call `car.update(roadBorders, [])` for every car. Cars don't collide with each other.
2. For each damaged car, `handleCollisionWithRoadBorder` pushes it back towards the route, nudges its angle by ±0.1 rad and clears `damaged` ([race.js:159-185](../../classic/race.js#L159-L185)).
3. Centre the viewport on the player, update the minimap and rotate it by the player's angle.
4. Compute each car's progress along the corridor skeleton (0..1). Record `finishTime = frameCount` on reaching 1 ([race.js:107-134](../../classic/race.js#L107-L134)).
5. Sort `cars` by progress and rewrite all 101 leaderboard rows ([race.js:216-227](../../classic/race.js#L216-L227)). Finish time is shown as `finishTime / 60` seconds.
6. `camera.move(myCar)` and `camera.render(cameraCtx, world)` draw the fake-3D view. The top-down canvas has height 0 and `world.draw` is commented out ([race.js:7](../../classic/race.js#L7), [race.js:208](../../classic/race.js#L208)).

**Timing.** All physics advances once per drawn frame. There is no fixed timestep or delta time, so the game runs faster on high-refresh screens and finish times assume 60 fps. `[CODE]` In headless Chrome on 2026-12-22, race.html ran at about 27 fps, which shows how much frame rate varies by environment. `[RUNTIME]` See KI-01.

## 5. Training loop ([sim.js](../../classic/sim.js)) `[CODE]`
- 500 AI cars at the Start ([sim.js:24-25](../../classic/sim.js#L24-L25), [sim.js:62-79](../../classic/sim.js#L62-L79)), a corridor to the Target **without** the end extension ([sim.js:42-49](../../classic/sim.js#L42-L49)), and no traffic.
- Each frame: update cars; `bestCar` = highest `fittness` ([sim.js:88-91](../../classic/sim.js#L88-L91)); draw the world top-down from `bestCar`; draw the network visualiser ([sim.js:81-112](../../classic/sim.js#L81-L112)).
- 💾 saves `bestCar.brain` to `localStorage.bestBrain`; 🗑️ removes it ([sim.js:53-60](../../classic/sim.js#L53-L60)). Reloading the page then gives a population mutated from the saved brain. That reload is the only "generation" step; it's manual.
- Commented-out code would load the world from `localStorage.world`, written by the editor ([sim.js:15-21](../../classic/sim.js#L15-L21)).

## 6. The car model ([car.js](../../classic/car.js)) `[CODE]`
- **Construction** ([car.js:2-47](../../classic/car.js#L2-L47)):
  - Non-DUMMY cars get a `Sensor` and a **random** `NeuralNetwork([rayCount, 6, 4])`.
  - The constructor then calls `this.update([], [])` *before* the caller runs `load(carInfo)`. This sets AI controls from the throwaway random brain (see [ai.md](ai.md)).
- **`load(info)`** ([car.js:49-58](../../classic/car.js#L49-L58)) copies `brain` by **reference**, plus `maxSpeed`, `friction`, `acceleration` and the sensor settings.
  - `[RUNTIME]` race.html: every car, the player included, ended up with maxSpeed 8, acceleration 0.08 and friction 0.04 from `carInfo`. That overrides the `maxSpeed=3` passed to the constructor.
- **`update`** ([car.js:60-92](../../classic/car.js#L60-L92)):
  1. Move, add `speed` to `fittness`, rebuild the polygon and test it against walls and traffic.
  2. On damage: speed = 0, and for `type == "KEYS"` call `explode()`.
  3. Then (for every car, the player included) cast sensor rays and run the brain. Only AI cars apply the outputs.
  4. Finally adjust the engine sound if one is attached.
- **`#move`** ([car.js:131-172](../../classic/car.js#L131-L172)):
  - Accelerate or brake, clamp speed to `[-maxSpeed/2, maxSpeed]`, apply friction.
  - Steering applies only while moving:
    - If `controls.tilt` is truthy: `angle -= tilt × 0.03` (analogue; **not** reversed when driving backwards).
    - Otherwise, left/right change the angle by ±0.03 rad, reversed when driving backwards.
- **Collision:** the 4-point car polygon is checked against every wall segment and every traffic polygon (`polysIntersect`).

## 7. Coordinates and units
- Canvas coordinates: x to the right, y **down**. `[CODE]`
- Car heading `angle = 0` points up the screen (−y). Moving is `x -= sin(angle)·speed`, `y -= cos(angle)·speed`, so a positive angle change turns left. `[CODE]`
- Speed is in world units **per frame**. `[CODE]`
- Scale: OpenStreetMap import maps 1° latitude to 111 000 m × 10 world units ([osm.js:16](../../classic/world/js/math/osm.js#L16)), so about **10 world units per metre**. `[CODE]` for the formula; `[INFERRED]` for the scale being intended. On that scale a road (`roadWidth` 100) is about 10 m wide and a car (30 × 50) about 3 × 5 m.

## 8. Data formats and persistence

### Map save `*.world` `[CODE]`
- **Executable JavaScript**, not JSON: `const world = World.load({...});`.
- Written by the editor's 💾 button, which downloads a file always named `name.world` ([world/index.html:114-133](../../classic/world/index.html#L114-L133)).
- Fields: `graph{points[], segments[{p1,p2,oneWay}]}`, `roadWidth`, `roadRoundness`, `buildingWidth`, `buildingMinLength`, `spacing`, `treeSize`, `envelopes`, `roadBorders`, `buildings`, `trees`, `laneGuides`, `markings[{type, center, directionVector, width, height,...}]`, `cars`, `bestCar`, `frameCount`, `zoom`, `offset`.
- `World.load` ([world/js/world.js:35-53](../../classic/world/js/world.js#L35-L53)) **does not regenerate** geometry. It rebuilds objects from the stored data.
- How long `World.load` takes, measured in Node with stubbed browser objects (not in a browser): `[RUNTIME]`
  - `path_finding.world`: 127 ms
  - `big_with_target.world`: 855 ms
  - `big.world`: 1129 ms

### Car save `*.car` `[CODE]`
- Executable JavaScript: `let carInfo = {...}`.
- It holds many fields this code doesn't use, because it was produced by a different, more advanced implementation. See [ai.md](ai.md) and [../provenance.md](../provenance.md).
- Only these fields are read: `brain`, `maxSpeed`, `friction`, `acceleration`, `sensor.{rayCount, raySpread, rayLength, rayOffset}`.

### Browser storage (localStorage) `[CODE]`
| Key | Written by | Read by |
|---|---|---|
| `bestBrain` | sim.html 💾 (also `save()` in race.js, which no button calls) | race.js and sim.js at startup |
| `markerThreshold` | mouse wheel over the marker preview ([markerDetector.js:10-13](../../classic/markerDetector.js#L10-L13)) | MarkerDetector constructor |
| `world` | editor 💾 | nothing active (sim.js code that reads it is commented out) |

## 9. File inventory

Line counts are newline counts at `f8ca25b`. The encoding column comes from `file` (`[RUNTIME]`).

| File | Lines | Encoding | Role |
|---|---|---|---|
| [car.js](../../classic/car.js) | 197 | ASCII | `Car`: physics, collision, sensor and brain wiring, 2D sprite |
| [controls.js](../../classic/controls.js) | 51 | ASCII | Keyboard and DUMMY controls |
| [phoneControls.js](../../classic/phoneControls.js) | 38 | ASCII | Phone tilt and touch |
| [cameraControls.js](../../classic/cameraControls.js) | 102 | ASCII | Webcam capture and steering from blue markers |
| [markerDetector.js](../../classic/markerDetector.js) | 78 | ASCII | Blue-pixel threshold and 2-cluster split |
| [sensor.js](../../classic/sensor.js) | 119 | ASCII | Ray-cast sensors |
| [network.js](../../classic/network.js) | 88 | ASCII | Neural network and mutation |
| [visualizer.js](../../classic/visualizer.js) | 109 | **UTF-16LE** | Network drawing (sim page) |
| [race.js](../../classic/race.js) | 234 | **UTF-16LE** | Race setup and loop |
| [sim.js](../../classic/sim.js) | 111 | ASCII | Training setup and loop |
| [camera.js](../../classic/camera.js) | 383 | ASCII | Fake-3D chase camera |
| [miniMap.js](../../classic/miniMap.js) | 38 | ASCII | Round minimap |
| [sound.js](../../classic/sound.js) | 82 | ASCII | Beeps, explosion, engine (Web Audio) |
| [utils.js](../../classic/utils.js) | 53 | ASCII | Shared helpers that override the world helpers |
| [style.css](../../classic/style.css) | 80 | ASCII | Layout and HUD styles |
| [world/js/world.js](../../classic/world/js/world.js) | 369 | ASCII | `World`: generation, corridor, traffic lights, drawing |
| [world/js/math/graph.js](../../classic/world/js/math/graph.js) | 145 | ASCII | Road graph and shortest path |
| [world/js/math/osm.js](../../classic/world/js/math/osm.js) | 41 | ASCII | OpenStreetMap JSON import |
| [world/js/math/utils.js](../../classic/world/js/math/utils.js) | 124 | **UTF-16LE** | Geometry helpers |
| [world/js/primitives/*](../../classic/world/js/primitives) | 268 | ASCII | Point, Segment, Polygon (union and break), Envelope |
| [world/js/markings/*](../../classic/world/js/markings) | 205 | ASCII | Start, Target, Stop, Yield, Crossing, Parking, Light |
| [world/js/editors/*](../../classic/world/js/editors) | 295 | ASCII | Graph editor and marking editors |
| [world/js/items/*](../../classic/world/js/items) | 97 | ASCII | Building and Tree (fake-3D, top-down) |
| [world/js/viewport.js](../../classic/world/js/viewport.js) | 80 | ASCII | Pan and zoom for the top-down views |
| [world/index.html](../../classic/world/index.html) | 169 | UTF-8 | Editor page and inline logic |
| [saves/right_hand_rule.car](../../classic/saves/right_hand_rule.car) | 1 | UTF-8 | Pre-trained car (10,977 bytes) |
| [world/saves/*.world](../../classic/world/saves) | 1 each | ASCII | Maps: 0.47 MB, 5.4 MB and 6.4 MB |
| `car.png`, `world/car.png` | none | PNG | Car sprite (origin unknown) |
| `.DS_Store` | none | binary | macOS Finder metadata, committed by accident `[INFERRED]` |
| `.hintrc` | none | JSON | webhint settings (turns off the `html-has-lang` check) |

None of the HTML pages declares `<meta charset>`. `[RUNTIME]`: when served by a plain static server, the emoji buttons on `sim.html` and `world/index.html` showed as mojibake. See KI-19.
