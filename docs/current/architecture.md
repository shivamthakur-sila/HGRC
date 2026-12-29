# Architecture (new app)

> Status: describes the **new-app code as of 2026-12-29** on branch `hand-steering-build`, after the visual overhaul (D-009) and the speed and steering changes (D-011). It is pushed to the private repository (D-013), not yet to the public one (D-012). It was first written for the code of 2026-12-23 (parent commit `f8ca25b`). Line references point at the code as of 2026-12-29. Re-check them after any change: `npm run docs:check` catches anchors past the end of a file, not anchors that have shifted. The old app is described in [../classic/architecture.md](../classic/architecture.md).
> Tags: `[CODE]` from reading the source, `[RUNTIME]` observed on 2026-12-23 (Windows 11, headless Chrome 159 with Chrome's fake camera, Node 24; see [../running-and-testing.md](../running-and-testing.md)), `[INFERRED]` a reasoned conclusion, `[UNKNOWN]` no evidence. Tag rules: [../README.md](../README.md#evidence-tags).

## 1. Overview

HGRC is a browser racing game built from **native ES modules with no build step**. `[CODE]`
- There are two pages. [index.html](../../index.html) is the game and [editor.html](../../editor.html) is the map editor. Each loads exactly one module script ([index.html:177](../../index.html#L177), [editor.html:80](../../editor.html#L80)); everything else is reached through `import`.
- Two runtime libraries are **vendored**: three.js 0.188.0 (3D view) and @mediapipe/tasks-vision 1.5.0 (hand tracking), plus the MediaPipe hand-landmarker model. [scripts/vendor.mjs](../../scripts/vendor.mjs) copies them into `vendor/`, and the game's own server serves them. Nothing is loaded from a CDN.
- A small Node server, [server/server.mjs](../../server/server.mjs), serves the files and relays WebRTC connection messages for online rooms. It uses Node built-ins only.
- Maps are JSON data in [maps/](../../maps/index.json) (format `hgrc-map` version 1). They are parsed and validated, never executed.
- Tests use `node:test` ([tests/](../../tests)). A browser smoke test ([scripts/smoke.mjs](../../scripts/smoke.mjs)) drives headless Chrome, and [scripts/check-links.mjs](../../scripts/check-links.mjs) checks the docs' links.
- ES modules without a build tool, and `node:test` without a test framework, are **provisional** choices made without owner confirmation. See [../decisions.md](../decisions.md).

### What it replaced
The classic app (plain `<script>` pages sharing global variables) was moved to [classic/](../../classic/index.html). It is unchanged apart from three things, checked with `git diff` against `f8ca25b`: `[CODE]`
1. `<meta charset="utf-8">` was added to the five classic HTML pages.
2. `race.js`, `visualizer.js` and `world/js/math/utils.js` were re-encoded from UTF-16LE to UTF-8. Their text is the same.
3. The old root `index.html`, which redirected to `camera.html`, became [classic/index.html](../../classic/index.html): a page of links to the five classic pages.

The classic app is still reachable. The menu's "Classic version" link ([index.html:28](../../index.html#L28)) opens `classic/index.html`, and `/classic/` works too: `classic` is on the server's list of public folders ([server.mjs:44](../../server/server.mjs#L44)), and a path ending in `/` is served as `index.html` ([server.mjs:55](../../server/server.mjs#L55)). `[CODE]` In the smoke run, the classic pages loaded without exceptions. `[RUNTIME]`

### Classic → new
| Classic file(s) | New module(s) | Notes |
|---|---|---|
| `race.html`, `camera.html`, `phone.html` | [index.html](../../index.html) + [src/game/app.js](../../src/game/app.js) | One page. Each player picks a control in the set-up screen instead of opening a different page. |
| `race.js` | [app.js](../../src/game/app.js), [session.js](../../src/game/session.js), [sim/race.js](../../src/sim/race.js) | Screens, game loop and race rules are now separate. |
| `car.js` | [sim/car.js](../../src/sim/car.js); drawing in [view2d.js](../../src/render/view2d.js) and [cars.js](../../src/render/cars.js) (3D models, used by [view3d.js](../../src/render/view3d.js)) | Units per second with a fixed step, instead of units per frame. |
| `controls.js` | [input/keyboard.js](../../src/input/keyboard.js) | |
| `phoneControls.js` | [input/touch.js](../../src/input/touch.js) | |
| `cameraControls.js`, `markerDetector.js` | [input/hands/](../../src/input/hands/handTracker.js) | MediaPipe hand landmarks replace the blue markers. |
| `sensor.js`, `network.js`, `saves/right_hand_rule.car` | [ai/neuralDriver.js](../../src/ai/neuralDriver.js) | The classic brain's weights are copied into `CLASSIC_BRAIN` ([neuralDriver.js:9-31](../../src/ai/neuralDriver.js#L9-L31)). It is an optional "Classic NN" opponent; the main AI is the new [ai/driver.js](../../src/ai/driver.js). |
| `sim.html`, `sim.js`, `visualizer.js` | none | The training page and the network visualiser were not ported. |
| `camera.js` | [render/view3d.js](../../src/render/view3d.js) | three.js instead of the hand-written projection. |
| `miniMap.js` | `View2D.drawMinimap` in [view2d.js](../../src/render/view2d.js) | |
| `sound.js` | [audio/sound.js](../../src/audio/sound.js) | |
| `utils.js`, `world/js/math/utils.js` | [core/math.js](../../src/core/math.js) | One `getIntersection`, with the epsilon guard. The classic code had two copies (KI-17 in [../classic/known-issues.md](../classic/known-issues.md)). |
| `world/js/primitives/*` | [src/geometry/](../../src/geometry/point.js) | Point, Segment, Polygon, Envelope |
| `world/js/math/graph.js`, `world/js/math/osm.js` | [world/graph.js](../../src/world/graph.js), [world/osm.js](../../src/world/osm.js) | |
| `world/js/world.js` | [world/world.js](../../src/world/world.js) (scenery) and [maps/track.js](../../src/maps/track.js) (route and walls, the old "corridor") | |
| `world/js/markings/*` | [world/markings.js](../../src/world/markings.js) | Stop, yield, crossing, parking and light only. The route comes from the map's waypoint list, not from Start and Target markings. |
| `world/js/items/*` | buildings and trees generated in [world/world.js](../../src/world/world.js), drawn by both views | |
| `world/index.html`, `world/js/editors/*`, `world/js/viewport.js` | [editor.html](../../editor.html) + [src/editor/editor.js](../../src/editor/editor.js) | |
| `world/saves/*.world` | `maps/*.json`, built by [scripts/build-maps.mjs](../../scripts/build-maps.mjs) | The classic saves are read as JSON text, never executed. |
| `style.css` | [styles/app.css](../../styles/app.css), [styles/editor.css](../../styles/editor.css) | |
| localStorage `bestBrain`, `markerThreshold`, `world` | `hgrc.*` keys (section 8) | The new app does not read the classic keys. |

Details by area: [controls.md](controls.md), [ai.md](ai.md), [maps-and-editor.md](maps-and-editor.md), [rendering-and-audio.md](rendering-and-audio.md), [multiplayer.md](multiplayer.md), [known-issues.md](known-issues.md).

## 2. Directory layout

Line counts are from `wc -l` on 2026-12-27 (during the D-009 visual overhaul). `src/` holds 43 modules and 7,407 lines. `[CODE]`

| Path | Lines | Role |
|---|---|---|
| [index.html](../../index.html) | 219 | Game page: every screen is a `<section>`; CSP; loads `src/game/app.js` |
| [editor.html](../../editor.html) | 82 | Map editor page; CSP; loads `src/editor/editor.js` |
| [package.json](../../package.json) | 23 | npm scripts, two pinned devDependencies, Node ≥ 22 |
| [styles/app.css](../../styles/app.css), [styles/editor.css](../../styles/editor.css) | 267, 20 | Styles |
| **src/core/** | | |
| [math.js](../../src/core/math.js) | 132 | Vector and geometry helpers, the guarded `getIntersection` |
| [rng.js](../../src/core/rng.js) | 30 | Seeded random numbers (mulberry32) and a string hash |
| **src/geometry/** | | |
| [point.js](../../src/geometry/point.js), [segment.js](../../src/geometry/segment.js) | 32, 54 | Point and Segment |
| [polygon.js](../../src/geometry/polygon.js) | 133 | Polygon: point test, union (road outlines) |
| [envelope.js](../../src/geometry/envelope.js) | 27 | Rounded rectangle around a segment: one road piece |
| **src/world/** | | |
| [graph.js](../../src/world/graph.js) | 218 | Road graph, shortest path, JSON in and out |
| [world.js](../../src/world/world.js) | 174 | Road pieces, borders, buildings and trees (seeded) |
| [markings.js](../../src/world/markings.js) | 137 | Decorative road markings and traffic-light timing |
| [osm.js](../../src/world/osm.js) | 102 | OpenStreetMap (Overpass JSON) import |
| **src/maps/** | | |
| [format.js](../../src/maps/format.js) | 174 | Map format v1: validate, parse, load, serialise |
| [track.js](../../src/maps/track.js) | 351 | Race route, walls, start grid, progress along the route, racing line |
| [outline.js](../../src/maps/outline.js) | 28 | A track's outline as 48 points in a 100 × 100 box, for the map cards (D-009) |
| **src/sim/** | | |
| [car.js](../../src/sim/car.js) | 243 | Car physics and car/wall and car/car collisions |
| [race.js](../../src/sim/race.js) | 381 | Race rules: countdown, laps, places, finish, respawn, items, snapshots |
| [items.js](../../src/sim/items.js) | 53 | Pickups and item effects |
| [spatialGrid.js](../../src/sim/spatialGrid.js) | 54 | Uniform grid over wall segments for fast queries |
| **src/ai/** | | |
| [driver.js](../../src/ai/driver.js) | 161 | Racing-line AI with difficulty levels |
| [neuralDriver.js](../../src/ai/neuralDriver.js) | 88 | The classic pre-trained network as an opponent |
| **src/input/** | | |
| [keyboard.js](../../src/input/keyboard.js), [gamepad.js](../../src/input/gamepad.js), [touch.js](../../src/input/touch.js) | 95, 38, 102 | Keyboard (shared by two players), gamepad, phone tilt and touch buttons |
| [hands/handTracker.js](../../src/input/hands/handTracker.js) | 205 | Camera and MediaPipe Hand Landmarker; one shared tracker; the page-wide total of tracking time that Auto quality leaves out |
| [hands/handSteering.js](../../src/input/hands/handSteering.js) | 307 | Landmarks → driving input. Pure logic, no camera or DOM |
| [hands/handGeometry.js](../../src/input/hands/handGeometry.js) | 100 | Measurements on the 21 landmarks |
| [hands/handInput.js](../../src/input/hands/handInput.js) | 91 | Input adapter and the hand preview drawing |
| [hands/oneEuro.js](../../src/input/hands/oneEuro.js) | 38 | One Euro smoothing filter |
| [hands/handLog.js](../../src/input/hands/handLog.js) | 83 | Debug only: with `?handlog` in the address, records the hand points to a JSON download ([controls.md §6.13](controls.md#613-recording-hand-data-for-debugging)) |
| [hands/checklist.js](../../src/input/hands/checklist.js) | 45 | The hand check's self-ticking list (seen, level, calibrated; D-009, KI-50) and the hands-free start's one-second hold (D-011) |
| [cornerLift.js](../../src/input/cornerLift.js) | 21 | Eases the automatic hand gas in hard corners at speed (D-011) |
| **src/render/, src/audio/, src/ui/** | | |
| [view2d.js](../../src/render/view2d.js) | 362 | Canvas 2D top-down view, the minimap, the fallback when WebGL is missing |
| [view3d.js](../../src/render/view3d.js) | 569 | three.js view: chase camera and the menu's orbit camera, shader and texture warm-up (`warmUp`), the effects for each frame, lights and sky (with the photo art, the sky photo lights the scene; the day and sunset looks), quality levels and Auto quality's steps (`applyStep`), split-screen viewports, mirror AR, centre dashes, barriers, start gantry, pickups; places, spins and fades the cars |
| [fx.js](../../src/render/fx.js) | 215 | High only: skid marks and sparks ([rendering-and-audio.md §2.7b](rendering-and-audio.md#27b-high-only-skid-marks-and-sparks-plan-task-17-2026-12-28)) |
| [effects.js](../../src/render/effects.js) | 163 | Post-processing above Low and outside AR: every view into one render target, bloom, the speed effect, tone mapping and FXAA or SMAA; follows the canvas size ([rendering-and-audio.md §2.7a](rendering-and-audio.md#27a-effects-bloom-the-speed-effect-and-anti-aliasing-plan-task-15-2026-12-28)) |
| [cars.js](../../src/render/cars.js) | 196 | The 3D car models: three original body styles (coupe, hatch, GT), clear-coat paint above Low, wheels with spoked rims, lights, boost flame and shield ([rendering-and-audio.md §2.5](rendering-and-audio.md#25-car-models)) |
| [scenery.js](../../src/render/scenery.js) | 552 | Ground, roads, pavements, corner kerbs, buildings with windows, and trees, in the photo or the code-made look ([rendering-and-audio.md §2.2](rendering-and-audio.md#22-what-is-in-the-scene)) |
| [sceneryGeometry.js](../../src/render/sceneryGeometry.js) | 134 | Pure numbers for the scenery (unit-tested): which corners get kerbs and on which side, window rows on a wall, ground-triangle winding, value noise, and how far a ray gets before a building wall (the menu's orbit camera) |
| [art.js](../../src/render/art.js) | 88 | Loads the CC0 photo art from `vendor/assets/` (manifest, sky photo, material maps), caches it per sky, and returns nothing with one warning if any file fails ([rendering-and-audio.md §2.1a](rendering-and-audio.md#21a-photo-art-d-009-from-2026-12-27)) |
| [autoQuality.js](../../src/render/autoQuality.js) | 63 | Auto quality: the six-step ladder and the decision to step down from frame times, leaving out the time hand tracking takes. Pure, unit-tested ([rendering-and-audio.md §2.7](rendering-and-audio.md#27-quality-levels)) |
| [sound.js](../../src/audio/sound.js) | 166 | Synthesised Web Audio sound |
| [hud.js](../../src/ui/hud.js) | 163 | DOM heads-up display per player view |
| [mapCard.js](../../src/ui/mapCard.js) | 10 | Draws a map card's outline as an SVG path (numbers only) |
| **src/game/** | | |
| [app.js](../../src/game/app.js) | 976 | Screens (starting and stopping the menu's 3D scene), race set-up, inputs, hand check, results, settings, online lobby |
| [raceSetup.js](../../src/game/raceSetup.js) | 35 | Builds a race from map data: the AI entrants (`aiEntrants`) and the race with its drivers (`buildRace`). Shared by app.js and attract.js |
| [attract.js](../../src/game/attract.js) | 120 | The menu's 3D scene: a six-AI race on Oval Raceway filmed by a camera circling the leader ([rendering-and-audio.md §2.6a](rendering-and-audio.md#26a-the-menus-3d-scene-plan-task-14-2026-12-28)) |
| [session.js](../../src/game/session.js) | 380 | One running race: the loop, rendering, Auto quality, and the host and client roles |
| [storage.js](../../src/game/storage.js) | 91 | localStorage: settings, custom maps, ghosts |
| [ghost.js](../../src/game/ghost.js) | 40 | Time-trial ghost recording and playback |
| [ticker.js](../../src/game/ticker.js) | 24 | Worker timer that keeps a hidden host tab simulating |
| **src/net/** | | |
| [online.js](../../src/net/online.js) | 245 | Host and client protocol, input encoding |
| [peer.js](../../src/net/peer.js) | 177 | One WebRTC link with two data channels; STUN/TURN list parsing |
| [signaling.js](../../src/net/signaling.js) | 74 | Client for the server's room API (HTTP long polling) |
| **src/editor/** | | |
| [editor.js](../../src/editor/editor.js) | 706 | Map editor |
| **server/, scripts/, tests/** | | |
| [server/server.mjs](../../server/server.mjs) | 373 | Static files and the room-code signalling API |
| [scripts/vendor.mjs](../../scripts/vendor.mjs) | 124 | Copies the libraries and downloads the checked model (section 10); since D-009 also the three.js add-ons and the pinned CC0 art |
| [scripts/vendorLib.mjs](../../scripts/vendorLib.mjs) | 104 | The add-on list and import rewriting, the pinned art list (links, sizes, SHA-256) and the art manifest |
| [scripts/build-maps.mjs](../../scripts/build-maps.mjs) | 309 | Builds `maps/`: converts classic saves, generates the synthetic circuits |
| [scripts/smoke.mjs](../../scripts/smoke.mjs) | 1295 | Browser smoke test (section 11) |
| [scripts/cdp.mjs](../../scripts/cdp.mjs) | 155 | Chrome DevTools Protocol helpers shared by the smoke test and `perf.mjs`: find Chrome, connect, drive one page |
| [scripts/perf.mjs](../../scripts/perf.mjs) | 205 | `npm run perf`: frame rate and hand-tracking rate on the real GPU; tracking alone is sampled on the set-up screen, where no 3D scene runs ([../running-and-testing.md §4d](../running-and-testing.md#4d-performance-on-this-pc-2026-12-27-plan-task-8)) |
| [scripts/check-links.mjs](../../scripts/check-links.mjs) | 95 | `npm run docs:check`: checks that linked files exist, heading anchors match, and `#Lx-Ly` ranges are within the file, in README.md and `docs/` |
| `tests/*.test.mjs` | 1464 | Ten unit-test files (section 11) |
| [maps/](../../maps/index.json) | | Six maps, one JSON line each, and `index.json` (82 lines) |
| `vendor/` | | Generated by `npm run vendor`; git-ignored |
| [classic/](../../classic/index.html) | | The old app |

## 3. Module dependency map

Arrows mean "imports". Each box is a layer; the labels list its modules. `[CODE]`

```mermaid
flowchart TD
  IDX["index.html"] --> GAME
  EDH["editor.html"] --> EDIT
  GAME["game/<br>app, session, storage, ghost, ticker"]
  EDIT["editor/<br>editor"]
  NET["net/<br>online, peer, signaling"]
  OUT["render/ audio/ ui/<br>view2d, view3d, sound, hud"]
  INPUT["input/<br>keyboard, gamepad, touch, hands/*"]
  SIM["sim/ ai/<br>car, race, items, spatialGrid, driver, neuralDriver"]
  MAPS["world/ maps/<br>graph, world, markings, osm, format, track"]
  CORE["core/ geometry/<br>math, rng, point, segment, polygon, envelope"]
  THREE["vendor/three"]
  MP["vendor/mediapipe + model"]
  SRV["server/server.mjs"]
  GAME --> NET
  GAME --> OUT
  GAME --> INPUT
  GAME --> SIM
  GAME --> MAPS
  GAME --> CORE
  EDIT --> MAPS
  EDIT --> CORE
  EDIT -->|storage.js only| GAME
  OUT --> SIM
  OUT --> CORE
  OUT -->|view3d.js| THREE
  INPUT --> CORE
  INPUT -.->|dynamic import| MP
  SIM -->|race.js uses track.js| MAPS
  MAPS -->|track.js uses spatialGrid.js| SIM
  SIM --> CORE
  MAPS --> CORE
  NET -.->|HTTP /api/rooms| SRV
```

Notes: `[CODE]`
- **No import cycles** between files. A few imports cross layers: [core/math.js](../../src/core/math.js#L3) imports `geometry/point.js`; [maps/track.js](../../src/maps/track.js#L8) imports `sim/spatialGrid.js`; [sim/race.js](../../src/sim/race.js#L6) imports `maps/track.js`; [ui/hud.js](../../src/ui/hud.js#L3) imports `sim/items.js`; the editor imports `game/storage.js`.
- **Lazy loading.** The session, and the menu's 3D scene, import `view3d.js`, and with it three.js, only when the 3D view is chosen, and `art.js` with the photo art only above Low and outside AR ([session.js:64-92](../../src/game/session.js#L64-L92)). The hand tracker imports MediaPipe only when `load()` is called, that is, when a hand control is used ([handTracker.js:30](../../src/input/hands/handTracker.js#L30)).
- **DOM-free layers.** `core`, `geometry`, `world`, `maps`, `sim`, `ai`, `handSteering.js`, `handGeometry.js`, `oneEuro.js` and `ghost.js` don't touch the DOM. The unit tests import them directly in Node.
- **Paths.** three.js is imported by relative path ([view3d.js:6](../../src/render/view3d.js#L6)); MediaPipe's base URL is relative to the module ([handTracker.js:5](../../src/input/hands/handTracker.js#L5)). There is no import map.

## 4. Startup and screen flow

Screens are `<section class="screen">` elements in [index.html](../../index.html): `menu`, `setup`, `calib`, `game`, `results`, `settings` and `help`. `show(id)` makes one active ([app.js:64-71](../../src/game/app.js#L64-L71)). On the menu, in the 3D view, it also starts the menu's 3D scene, and any other screen stops it (section 4a). `[CODE]`

### Startup ([app.js](../../src/game/app.js)) `[CODE]`
1. `state` is created with the settings from localStorage ([app.js:43-55](../../src/game/app.js#L43-L55)).
2. **Test hook:** `window.__hgrc = state` ([app.js:56](../../src/game/app.js#L56)). The smoke test reads it, for example to wait until `window.__hgrc.maps.length` is non-zero. It is set in every build, not only under test, so any script on the page can reach the session and the online host or client objects, room tokens included. The CSP allows only same-origin scripts.
3. The `Sound` object is created. Audio unlocks on the first pointer or key press, because browsers block autoplay ([app.js:58-61](../../src/game/app.js#L58-L61)).
4. `loadMapIndex()` fetches `maps/index.json` and adds the custom maps from localStorage ([app.js:127-165](../../src/game/app.js#L127-L165)). If the fetch fails, the set-up screen says to start the game with `npm start`.
5. **Menu scene.** Once the maps have arrived, if the menu is still showing, the menu's 3D scene starts ([app.js:967-968](../../src/game/app.js#L967-L968); section 4a).
6. **Deep link `index.html#map=<id>`** ([app.js:969-975](../../src/game/app.js#L969-L975)). If the id is a known map, it becomes the selected map, the hash is removed with `history.replaceState`, and the set-up screen opens in "Race against AI" mode. The editor's "Test drive" button uses this: it saves the map as a custom map, sets `settings.mapId` and navigates to the link ([editor.js:478-490](../../src/editor/editor.js#L478-L490)).
7. The editor also reads `editor.html#edit=<id>` to open a saved custom map ([editor.js:696](../../src/editor/editor.js#L696)). Nothing in the app links to it.
8. On `pagehide` (tab closed or reloaded), the page leaves any online room at once ([app.js:759](../../src/game/app.js#L759)); the leave request is sent with `keepalive` ([signaling.js:66-73](../../src/net/signaling.js#L66-L73)).

### Flow
```mermaid
flowchart LR
  M[Menu] -->|mode button| S["Race set-up<br>map, laps, AI, players, graphics"]
  S -->|Start, a hand control| C["Hand check<br>(calibration)"]
  S -->|Start, no hand control| G[Race]
  C -->|Calibrate and race| G
  C -->|Use keyboard instead| G
  C -->|"Back (camera off)"| S
  G -->|"finished, after 2.2 s"| R[Results]
  G -->|Quit| M
  R -->|Race again| G
  R -->|Menu| M
  S -->|Back| M
```

| Step | Screen | Driven by | What happens `[CODE]` |
|---|---|---|---|
| Menu | `menu` | click handler [app.js:112-124](../../src/game/app.js#L112-L124) | A `data-mode` button opens the set-up for that mode. Going back to the menu leaves any online room and turns the camera off. |
| Mode set-up | `setup` | `openSetup` [app.js:250-306](../../src/game/app.js#L250-L306) | Split screen has 2 players, others 1. AI opponents: up to 6 (split screen), 4 (online) or 7 (race against AI). Time trial hides the AI and pickup options. Mirror AR is hidden in split screen. |
| Map pick | `setup` | `renderMapList` [app.js:167-198](../../src/game/app.js#L167-L198), file input [app.js:200-218](../../src/game/app.js#L200-L218), `fillLaps` [app.js:232-248](../../src/game/app.js#L232-L248) | Built-in maps first, then custom maps. A loaded file is validated and its track is built before it is saved as a custom map. If its id matches a bundled map, `-custom` is added to the id so the file isn't hidden behind the bundled map ([app.js:205-206](../../src/game/app.js#L205-L206)). A chosen lap count is remembered for the map it was chosen for (`lapsFor`); other maps start at their own lap count. |
| Controls | `setup` | player rows in `openSetup`; `readSetup` [app.js:314-336](../../src/game/app.js#L314-L336) | Saves the settings. By default player 1 uses hands and player 2 the keyboard (section 8). If both split-screen players chose a hand control, they become "one hand, left half" and "one hand, right half" of one camera. |
| Start | `setup` | [app.js:338-357](../../src/game/app.js#L338-L357) | Builds the race config and calls `prepareInputs`. |
| Inputs | | `makeInputs` [app.js:360-385](../../src/game/app.js#L360-L385) | One input object per player. Hand controls share one tracker. |
| Hand check | `calib` | `prepareInputs` [app.js:393-522](../../src/game/app.js#L393-L522) | Only when a hand control is used. Loads the model, opens the camera and shows a live preview. "Calibrate and race" starts calibration and starts the race once it has finished: at least 1 s, at most about 3.5 s ([app.js:437-469](../../src/game/app.js#L437-L469)). "Use keyboard instead" swaps every hand control for the keyboard. "Back" turns the camera off ([app.js:425-429](../../src/game/app.js#L425-L429)). |
| Race | `game` | `startLocal` [app.js:531-548](../../src/game/app.js#L531-L548) → `buildRace` [raceSetup.js:24-35](../../src/game/raceSetup.js#L24-L35) → `runSession` [app.js:550-588](../../src/game/app.js#L550-L588) | Entrants are AI cars first, humans at the back of the grid. The seed comes from `crypto.getRandomValues`. A `GameSession` runs the race. |
| Results | `results` | `endRace` [app.js:606-650](../../src/game/app.js#L606-L650) | Shown 2.2 s after the race ends ([session.js:208-211](../../src/game/session.js#L208-L211)). In a time trial, the ghost is saved when it beats the stored one. "Race again": [app.js:652-667](../../src/game/app.js#L652-L667). |

Modes: `[CODE]`
- **Time trial** ([app.js:538-542](../../src/game/app.js#L538-L542)): you, plus your saved ghost if there is one. No AI and no pickups. Time trial as the third play option is **provisional** ([../decisions.md](../decisions.md)).
- **Mirror AR** ([app.js:553-563](../../src/game/app.js#L553-L563)): only when the AR option is on, the view is 3D, there is one player, and that player uses hands. The camera `<video>` is moved behind a transparent WebGL canvas. Mirror AR as the AR scope is **provisional** ([../decisions.md](../decisions.md)). `[RUNTIME]`: the smoke run showed the camera image behind the 3D view.
- **Online:** the host's "Start race" runs `hostStart` ([app.js:824-852](../../src/game/app.js#L824-L852)). It prepares the host's inputs first, because opening the camera can take seconds, and only then reads the list of connected players, so a friend who connects meanwhile still gets a car. A guest joins with a code ([app.js:854-877](../../src/game/app.js#L854-L877)) and reacts to host messages in `onClientMessage` ([app.js:879-917](../../src/game/app.js#L879-L917)). Online races skip the hand-check screen; hand inputs calibrate during the countdown, with a notice ([app.js:591-596](../../src/game/app.js#L591-L596)). Details: [multiplayer.md](multiplayer.md).
- **Settings** are saved on every change ([app.js:920-965](../../src/game/app.js#L920-L965)).

### 4a. The menu's 3D scene (D-009, plan Task 14)

In the 3D view, six AI cars race behind the menu. `[CODE]` The canvas `#menu-scene` sits in `.menu-bg`, which has `pointer-events: none`, so the scene never takes a click ([index.html:17](../../index.html#L17)).

- **Start:** `show('menu')` calls `startMenuScene()` ([app.js:76-102](../../src/game/app.js#L76-L102)). It does nothing when:
  - the renderer setting is 2D;
  - WebGL is missing;
  - a race is running;
  - or the map list hasn't arrived (the start-up step starts it later).
- **What it loads:**
  - Oval Raceway.
  - The quality is picked the way a race picks it: Auto uses the saved step, Low at step 5 and Medium otherwise. A touch-first device starts at step 5.
  - The day photo art, whatever the Sky setting (plan Task 16), unless the quality is Low. art.js keeps it cached, so the first day race after the menu doesn't download it again.
  - A fresh copy of the canvas, because a canvas whose context was lost can't be used again.
- **Stop:** any other screen calls `stopMenuScene()` ([app.js:104-108](../../src/game/app.js#L104-L108)). It stops the loop and disposes the view, which releases the WebGL context. A start token cancels a start that is still loading.
- **The race** ([attract.js](../../src/game/attract.js)):
  - Six AI cars, mixed difficulty, no pickups, seed 1234.
  - It runs 4 s at once to skip the countdown, then 60 steps a second with `requestAnimationFrame`. A frame counts at most 0.1 s, so a slow frame slows the scene instead of stalling it.
  - When the race finishes, the next starts with seed + 1.
  - With reduced motion it draws one frame and stops.
- **Drawing:** one view `{ carId: leader, orbit: true }`. The orbit camera circles the leader, stays in front of buildings and keeps the car low on the right, clear of the cards ([view3d.js:445-474](../../src/render/view3d.js#L445-L474)).
- **No freeze on return:** before its first frame, the scene awaits `View3D.warmUp` ([view3d.js:236-267](../../src/render/view3d.js#L236-L267)). The shaders compile in the background (`KHR_parallel_shader_compile`) and the textures upload one per task.
  - On the owner's Intel graphics, the longest freeze when returning to the menu fell from 1.4-1.9 s to 0.24-0.49 s ([rendering-and-audio.md §2.6a](rendering-and-audio.md#26a-the-menus-3d-scene-plan-task-14-2026-12-28)).
  - Races don't use `warmUp` yet.
- **Test hook:** `window.__hgrcAttract = { frames, running }`. `frames` counts every frame drawn on the page across scene starts.

## 5. Game loop

`GameSession` ([session.js](../../src/game/session.js)) runs one race. `[CODE]`

**Start** ([session.js:57-116](../../src/game/session.js#L57-L116)): replace the canvas with a fresh clone, because a canvas keeps the first context type (2D or WebGL) it was given. Try the 3D view; if WebGL is missing or the import fails, use the 2D view and show a notice. Create the HUD, listen for resizes and request the first animation frame.

**Each animation frame** (`#frame`, [session.js:176-212](../../src/game/session.js#L176-L212)):
1. `#advance(now)` ([session.js:143-174](../../src/game/session.js#L143-L174)):
   - `dt` = time since the last frame, **clamped to 0.25 s**. The first frame uses one step.
   - Poll every local player's input **once**. A missing input becomes `NEUTRAL_INPUT`.
   - Check the hands-lost pause (below).
   - Unless paused, add `dt` to an accumulator and run **fixed steps of `DT` = 1/60 s** while it holds at least one step, up to **`MAX_STEPS` = 15** per frame ([session.js:19](../../src/game/session.js#L19), [session.js:162-172](../../src/game/session.js#L162-L172)). If the cap is reached, the leftover time is dropped. Every step in a frame uses the same polled inputs.
2. Online client only: move the other cars between the last two snapshots ([session.js:335-355](../../src/game/session.js#L335-L355)).
3. **Render separately from the simulation:** `alpha` = leftover accumulator ÷ `DT` (always 1 on a client), and `view.render(race, views, alpha, dt)` draws each car between its previous pose (`px`, `py`, `pa`, saved before each step at [session.js:224-228](../../src/game/session.js#L224-L228)) and its current pose.
4. Update the HUD; redraw the minimap every third frame; draw hand previews; set the engine sound of local cars.
5. When the race phase becomes `finished`, call `onEnd` after 2.2 s.

**Each fixed step** (`#step`, [session.js:222-257](../../src/game/session.js#L222-L257)): build a map from car id to input (local players; AI drivers through `decide(car, race)`; on the host, remote players' latest inputs, or an AI if that player left), call `race.step(map)`, place the ghost, record the player for a new ghost, and pass the race events to sound and HUD. The host also broadcasts a snapshot every 3 ticks (20 Hz) and at GO and the end, plus every event.

Consequences: `[CODE]`
- Simulation speed doesn't depend on the display's refresh rate. The classic game advanced once per drawn frame (KI-01 in [../classic/known-issues.md](../classic/known-issues.md)).
- Below 4 frames per second, the 0.25 s clamp loses time, so the race runs slower than real time.

**Hidden tabs.** Browsers pause `requestAnimationFrame` in hidden tabs `[INFERRED]`, so a local race stops while its tab is hidden; on return the clamp limits the jump to 0.25 s. A **host** must keep simulating for its guests, so `start()` also creates a background ticker ([session.js:110-115](../../src/game/session.js#L110-L115)). [ticker.js](../../src/game/ticker.js#L4-L24) builds a Worker from a Blob URL that posts a message every 16 ms, because timers inside a worker keep running in hidden tabs. While `document.hidden` is true, each tick calls `#advance`; nothing is rendered. The CSP's `worker-src 'self' blob:` allows this Worker. If a Worker can't be created, the ticker does nothing. `[CODE]`
- Limitation: the hand tracker's own loop runs on `requestAnimationFrame`, so it probably stops in a hidden tab too `[INFERRED]`. The host's own hand input would then count as lost, and after 2 s it brakes the host's car.

**Pause.** Only a `local` session can pause ([session.js:125-130](../../src/game/session.js#L125-L130)). Esc, P or the pause button toggle it (`togglePause`, [app.js:714-757](../../src/game/app.js#L714-L757)). Resuming resets the frame clock so paused time isn't simulated. `[CODE]`
- **Online races** can't pause. The same keys and button open a menu titled "Online race" with Resume and Quit while the race goes on; Restart is hidden. If a guest quits, an AI drives their car on the host ([app.js:717-729](../../src/game/app.js#L717-L729)). `[CODE]`
- **Hands-lost pause** ([session.js:148-160](../../src/game/session.js#L148-L160)): with one local player, the "pause when hands are lost" setting on, and the race running, an input with `lostLong` (hands lost for more than 2 s, [handSteering.js:40](../../src/input/hands/handSteering.js#L40)) pauses the race and shows "Hands lost". It resumes by itself once hands are tracked again. `[CODE]` The smoke run showed this pause on the fake camera, which shows no hands. `[RUNTIME]`

## 6. Simulation contract

### Per-car input object `[CODE]`
Every control and every AI produces the same plain object once per step.

| Field | Range | Meaning |
|---|---|---|
| `steer` | −1 … 1 | Positive steers right. The front wheels follow it at a limited rate ([car.js:92-93](../../src/sim/car.js#L92-L93)). |
| `throttle` | 0 … 1 | Accelerate; while reversing, it brakes. |
| `brake` | 0 … 1 | Brake. When stopped or reversing with no throttle, it reverses (up to 130 units/s). |
| `action` | boolean | Use the held item, on the press only (rising edge, [race.js:119-122](../../src/sim/race.js#L119-L122)). |
| `respawn` | boolean | Put the car back on the track, on the press only ([race.js:205-206](../../src/sim/race.js#L205-L206)). |
| `allowReverse` | optional boolean | `false` stops `brake` from reversing. Lost hands, stale online inputs and finished cars use it. |
| `autoItem` | optional boolean | Use an item as soon as the car holds one ([race.js:119-121](../../src/sim/race.js#L119-L121)). Hand inputs set it in pinch-throttle mode, where the pinch can't be the item gesture ([handSteering.js:123-125](../../src/input/hands/handSteering.js#L123-L125)). |
| `autoRespawn` | optional boolean | Put the car back after 4 s stuck or driving the wrong way (AI cars: 3 s) ([race.js:199-209](../../src/sim/race.js#L199-L209)). Hand and touch inputs set it because they have no reset button. |
| `tracked` | boolean | The source currently sees the player. Read by the session and the HUD, not by the race. |
| `lostLong`, `quality`, `lostMs` | hands only | Hands-lost state for the pause and the HUD. |

- `stepCar` replaces a non-finite `steer`, `throttle` or `brake` with 0 and clamps them ([car.js:88-90](../../src/sim/car.js#L88-L90)). `NEUTRAL_INPUT` is all zeros and `false` ([race.js:8](../../src/sim/race.js#L8)).
- Producers: `KeyboardInput.poll` ([keyboard.js:76-92](../../src/input/keyboard.js#L76-L92)), `GamepadInput.poll` ([gamepad.js:17-35](../../src/input/gamepad.js#L17-L35)), `TouchTiltInput.poll` ([touch.js:85-96](../../src/input/touch.js#L85-L96)), `HandSteering.output` ([handSteering.js:291-306](../../src/input/hands/handSteering.js#L291-L306)), `AIDriver.decide` ([driver.js:143](../../src/ai/driver.js#L143)) and `NeuralDriver.decide`. See [controls.md](controls.md) and [ai.md](ai.md).
- Online, a guest's input travels as a 7-element array: steer, throttle, brake, action, respawn, allowReverse, and a bit field for `autoItem` (1) and `autoRespawn` (2). The host's `decodeInput` clamps every value it receives ([online.js:11-21](../../src/net/online.js#L11-L21)).

### Race ([sim/race.js](../../src/sim/race.js)) `[CODE]`
- **Constructor** ([race.js:23-53](../../src/sim/race.js#L23-L53)): `{ track, entrants, seed, items, laps, countdown }`. Entrants are `{ id, name, color, kind }` in grid order, with `kind` one of `local`, `ai`, `remote` or `ghost`. Each car starts at `track.gridSlot(i)`. Pickups are placed when `items` is on. `laps` overrides a circuit's lap count.
- **Phases:** `countdown` → `racing` → `finished`. `race.time` starts at −3 s and GO is at 0 ([race.js:65-76](../../src/sim/race.js#L65-L76)); nothing moves before GO. The race ends when every racer has finished, when every human (`local` or `remote`) has finished, or 40 s after the winner ([race.js:275-285](../../src/sim/race.js#L275-L285)). Finished cars, and all cars after the end, brake to a stop and never reverse ([race.js:77-85](../../src/sim/race.js#L77-L85), [race.js:90](../../src/sim/race.js#L90)).
- **One step while racing** ([race.js:60-112](../../src/sim/race.js#L60-L112)): for each car, item timers and item use, `stepCar`, wall collision; then car-to-car contacts; then progress (laps, finish, wrong way, stuck, respawn); then pickups, places and the end check. Ghost cars are skipped everywhere and are not ranked.
- **Respawn** ([race.js:205-209](../../src/sim/race.js#L205-L209), [race.js:213-236](../../src/sim/race.js#L213-L236)): off the track for more than 1.2 s, a `respawn` press, or stuck or driving the wrong way for more than 3 s (AI cars) or 4 s (inputs with `autoRespawn`). The car goes back 40 units along the centreline and can't touch other cars for 2 s.
- **Results** ([race.js:288-301](../../src/sim/race.js#L288-L301)): place, id, name, kind, colour, finished, time, best lap, lap times, progress. Finished cars rank by finish time, the rest by progress, then by grid position.

**Events** are queued in `race.events`; the session takes them each step with `drainEvents()` ([race.js:303-307](../../src/sim/race.js#L303-L307)) and hands each one to the sound, the HUD messages and the view (`view.onRaceEvent`, for the sparks on High, [session.js:269](../../src/game/session.js#L269)).

| Type | Fields | When |
|---|---|---|
| `count` | `n` | 3 on the first step, then 2 and 1 as the countdown second changes ([race.js:68-69](../../src/sim/race.js#L68-L69)) |
| `go` | | `race.time` reaches 0 |
| `hit` | `id`, `strength` | Wall impact stronger than 0.25 |
| `bump` | `a`, `b`, `strength` | Car contact stronger than 0.08 |
| `pickup` | `id`, `item` | A car collects a pickup |
| `boost`, `shield` | `id` | That item was used |
| `flash` | `id`, `targets` | Flash used; `targets` are the dazzled cars |
| `blocked` | `id`, `by` | A shield absorbed a flash |
| `lap` | `id`, `lap`, `time` | A circuit lap was completed |
| `finish` | `id`, `place`, `time` | A car reached the race distance |
| `respawn` | `id` | A car was put back |
| `end` | | The phase became `finished` |

Pickups and items (boost, shield, flash; [sim/items.js](../../src/sim/items.js)) are **provisional** ([../decisions.md](../decisions.md)).

**Snapshot** ([race.js:310-340](../../src/sim/race.js#L310-L340)): `{ k: tick, t: time, ph: phase, c: [...], p: "1010…" }`. `c` holds one array per car: id, x, y, angle, speed, steer, lap, s, idx, lapsDone, finish time (−1 if none), item code (−1 if none), boost, shield, flash and ghost timers, best lap, lap start, wrong-way time. Positions are rounded to 0.1 unit and angles to 0.001 rad. `p` has one `1`/`0` per pickup. `applySnapshot` ([race.js:342-380](../../src/sim/race.js#L342-L380)) writes it back. Only online play uses it; see [multiplayer.md](multiplayer.md).

### Determinism `[CODE]`
- `createRng(seed)` is mulberry32 ([rng.js:3-20](../../src/core/rng.js#L3-L20)). `Math.random` isn't used in `sim`, `ai`, `world` or `maps`; it appears only in sound noise, the boost-flame flicker in both views, the sparks on High (fx.js), and the ids of split network messages.
- Seeds: a fresh random 32-bit seed per race from `crypto.getRandomValues` ([app.js:525-529](../../src/game/app.js#L525-L529)); the race RNG for pickups ([race.js:31](../../src/sim/race.js#L31)); one RNG shared by all AI drivers, seeded with `seed ^ 0x5bd1e995` ([raceSetup.js:28](../../src/game/raceSetup.js#L28)); map scenery from the map's own `seed`, default 1 ([format.js:144](../../src/maps/format.js#L144)). The online host sends the seed to guests so they build the same race ([app.js:841](../../src/game/app.js#L841)).
- The same track, entrants, seed and per-step inputs give the same race. [sim.test.mjs:106-112](../../tests/sim.test.mjs#L106-L112) checks this with AI-only races.
- Limits: inputs aren't recorded, and human inputs are polled once per frame, so a real race can't be replayed from its seed. Ghosts store positions at 20 Hz ([ghost.js:10-17](../../src/game/ghost.js#L10-L17)), not inputs. Whether results match across different JavaScript engines is `[UNKNOWN]`.

## 7. Coordinates and units `[CODE]`

- **Plane:** x to the right, y **down**, as on a canvas. Same as the classic game.
- **Scale:** about **10 world units per metre**: `UNITS_PER_METRE = 10` ([osm.js:11](../../src/world/osm.js#L11)), as in the classic OSM import. A car is 50 × 30 units, about 5 × 3 m; top speed is 420 units/s, about 151 km/h ([car.js:6-20](../../src/sim/car.js#L6-L20)); the default road is 100 units, about 10 m wide ([world.js:9](../../src/world/world.js#L9)). The set-up screen shows map length ÷ 10,000 as km ([app.js:178](../../src/game/app.js#L178)).
- **Time:** seconds. Speeds are units per second and the fixed step is `DT` = 1/60 s ([car.js:22](../../src/sim/car.js#L22)). The classic game used units per frame.
- **Heading:** `angle` in radians. **0 faces −y** (up the screen). The forward vector is (−sin a, −cos a) ([car.js:72-74](../../src/sim/car.js#L72-L74)), and the car moves by `x -= sin(a)·v·dt`, `y -= cos(a)·v·dt` ([car.js:126-127](../../src/sim/car.js#L126-L127)).
  - A larger angle turns left. `stepCar` subtracts `steer × yaw rate × dt × sign(speed)` ([car.js:122](../../src/sim/car.js#L122)), so **positive steer turns right** when driving forward, and the turn reverses when reversing, as in a real car. Tested in [sim.test.mjs:41](../../tests/sim.test.mjs#L41).
  - The angle is kept within about −π…π ([car.js:128-129](../../src/sim/car.js#L128-L129)). `Track.angleOf(tx, ty)` = `atan2(−tx, −ty)` turns a route direction into a heading ([track.js:134-137](../../src/maps/track.js#L134-L137)).
- **3D:** world (x, y) maps to three.js (x, 0, y) with Y up, and the heading is a rotation about Y ([view3d.js:2-3](../../src/render/view3d.js#L2-L3)). See [rendering-and-audio.md](rendering-and-audio.md).
- **Hand landmarks** are in normalised coordinates of the *unmirrored* camera image ([handGeometry.js:1-2](../../src/input/hands/handGeometry.js#L1-L2)); previews are drawn mirrored. See [controls.md](controls.md).

## 8. Persistence `[CODE]`

Everything is kept in the browser's `localStorage` by [storage.js](../../src/game/storage.js). The app's own code uses no cookies, IndexedDB or server storage. Whether MediaPipe caches anything in the browser is `[UNKNOWN]`.

| Key | Holds | Written by | Read by |
|---|---|---|---|
| `hgrc.settings.v1` | The settings object (below), merged over defaults on load ([storage.js:46-52](../../src/game/storage.js#L46-L52)) | Set-up, Settings screen, editor "Test drive" | Game and editor |
| `hgrc.maps.v1` | Array of complete custom maps (format v1), newest first ([storage.js:58-73](../../src/game/storage.js#L58-L73)) | Map file input in set-up; editor "Save" and "Test drive" | Map list; editor "Open" and `#edit=` |
| `hgrc.ghost.v1.<mapId>.<laps>` | `{ time, name, hz: 20, frames: [[x, y, angle], …], saved: "YYYY-MM-DD" }` ([ghost.js:15-17](../../src/game/ghost.js#L15-L17)). Sprints use `laps` = 1. | `endRace`, only when the new time is better ([app.js:632-641](../../src/game/app.js#L632-L641)) | Time trial start |

Settings defaults ([storage.js:6-26](../../src/game/storage.js#L6-L26)): renderer `3d`, quality `medium`, volume 0.7, two player names, controls **`hands` for player 1 and `keyboard` for player 2**, AI count 5, difficulty `medium`, classic brain off, items on, map `oval-raceway`, laps 0 (= the map's own), AR off, rotating 2D view, hand-steering options (`throttle`, `fullLockDeg` 45, `deadZoneDeg` 3, `invert`, `showPreview`, `pauseWhenLost`), and `iceServers` (empty = local network only). The default controls are a **provisional** choice ([../decisions.md](../decisions.md)).

- `lapsFor` is not in the defaults. `readSetup` writes the id of the map whose lap count was chosen, and `fillLaps` uses `laps` only for that map ([app.js:245-247](../../src/game/app.js#L245-L247), [app.js:327-328](../../src/game/app.js#L327-L328)).
- Stored values override the defaults, so a browser that saved settings earlier keeps its saved controls.
- Reads and writes are wrapped in `try`/`catch` ([storage.js:28-44](../../src/game/storage.js#L28-L44)). Unreadable data falls back to defaults. A failed custom-map save throws "Browser storage is full" ([storage.js:65](../../src/game/storage.js#L65)); failed settings or ghost writes are ignored.
- "Delete saved settings, ghosts and custom maps" removes every key that starts with `hgrc.` ([storage.js:89-91](../../src/game/storage.js#L89-L91)). The classic keys (`bestBrain`, `markerThreshold`, `world`) share the same origin's storage `[INFERRED]` and are not removed.

## 9. Security and privacy

### Content Security Policy `[CODE]`
Both pages set their content policy in a `<meta>` tag.

[index.html:8](../../index.html#L8):
```
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' blob: data:; img-src 'self' blob: data:; media-src 'self' blob: mediastream:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'
```

[editor.html:6](../../editor.html#L6):
```
default-src 'self'; script-src 'self'; connect-src 'self' blob: data:; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; form-action 'none'
```

- Scripts, styles and fetches come only from this server. `'wasm-unsafe-eval'` lets MediaPipe compile its WebAssembly `[INFERRED]`; `mediastream:` lets the camera stream play in a `<video>`; `worker-src blob:` allows the host's background ticker.
- `connect-src 'self'` also blocks MediaPipe's built-in usage logging. `[RUNTIME]`: MediaPipe tried to POST to `https://odml.pa.googleapis.com/v1/log`, and Chrome's console showed the CSP violation that blocked it.
- A `<meta>` CSP can't set `frame-ancestors` `[INFERRED]`, so the server adds `Content-Security-Policy: frame-ancestors 'none'` and `X-Frame-Options: DENY` to every response ([server.mjs:231-238](../../server/server.mjs#L231-L238)). Other sites can't frame the pages.
- The classic pages have no content policy; they get only the server's framing headers. `[CODE]`

### Camera frames stay on the device `[CODE]`
- `getUserMedia` asks for video only, no audio ([handTracker.js:64-100](../../src/input/hands/handTracker.js#L64-L100)). Frames go to the in-page MediaPipe landmarker and are not stored.
- Online messages carry player names, lobby updates, the map and race config, inputs, snapshots and race events, never images. Over the data channels, a guest sends only `ready` and encoded inputs to the host ([online.js:11-14](../../src/net/online.js#L11-L14)). See [multiplayer.md](multiplayer.md).
- The camera is turned off, and the browser's camera light goes out, when the player goes back to the menu or leaves the hand check with "Back" ([app.js:708-711](../../src/game/app.js#L708-L711), [app.js:425-429](../../src/game/app.js#L425-L429), [handTracker.js:180-187](../../src/input/hands/handTracker.js#L180-L187)).
- `[RUNTIME]`: hand tracking loaded and ran under this CSP on Chrome's fake camera.

### Local libraries and model `[CODE]`
three.js, the MediaPipe bundle, its WebAssembly files and the hand model are all served from `vendor/` on this server. Nothing is fetched from a CDN at run time; the CSP would block it anyway. MediaPipe was chosen without a comparison against TensorFlow.js; this is **provisional** ([../decisions.md](../decisions.md)). Licences and sources: [../provenance.md](../provenance.md).

### Other inputs `[CODE]`
- Map files are JSON, validated against size and shape limits ([format.js](../../src/maps/format.js)), and never executed. The classic `.world` saves were JavaScript.
- The editor's OpenStreetMap import works on pasted text. It links to overpass-turbo.eu for the user to open, and makes no request itself.
- Online play uses no ICE servers by default (local network only). A STUN/TURN list in Settings is optional; the Settings screen warns that a STUN server learns the public IP address.

### Server ([server.mjs](../../server/server.mjs)) `[CODE]`
- **Listening address:** `127.0.0.1:8080` by default, so only this computer can connect ([server.mjs:330](../../server/server.mjs#L330)). `--host 0.0.0.0` opens it to the local network; then anyone on that network can reach every public file, `docs/` included. HTTPS is used when `--cert` and `--key` are given ([server.mjs:359-360](../../server/server.mjs#L359-L360)); other devices need it for the camera.
- **Headers on every response** ([server.mjs:231-238](../../server/server.mjs#L231-L238)): `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(self), microphone=(), geolocation=()`, `X-Frame-Options: DENY` and `Content-Security-Policy: frame-ancestors 'none'`.
- **Static files** ([server.mjs:46-63](../../server/server.mjs#L46-L63), [server.mjs:291-314](../../server/server.mjs#L291-L314)): GET and HEAD only. Only the top-level entries `index.html`, `editor.html`, `favicon.ico`, `src`, `vendor`, `maps`, `classic`, `docs` and `styles` are public, so `node_modules`, `server`, `scripts`, `tests` and certificates are not. Any path part starting with `.` is refused, as is any path that resolves outside the project.
- **Caching:** files are sent with `Cache-Control: no-cache` plus an `ETag` (size and modification time) and `Last-Modified`. A matching `If-None-Match` gets a 304, so unchanged vendor files (the ~14 MB WebAssembly, the ~8 MB model) aren't downloaded again ([server.mjs:301-308](../../server/server.mjs#L301-L308)). Files are streamed with `pipeline`, which closes the file if the client goes away ([server.mjs:311-314](../../server/server.mjs#L311-L314)).
- **Robustness:** a request target that `URL` can't parse gets a 400 instead of crashing the server ([server.mjs:250-257](../../server/server.mjs#L250-L257)).
- **Room API:** POSTs must have a JSON content type, otherwise 415, so a plain cross-site form can't call it ([server.mjs:260-262](../../server/server.mjs#L260-L262)). Guests may only send signalling messages to the host ([server.mjs:114-115](../../server/server.mjs#L114-L115)). Limits and tokens are described in [multiplayer.md](multiplayer.md).

## 10. Dependencies and setup `[CODE]`

| Package | Version (exact pin) | Used for |
|---|---|---|
| `three` | 0.188.0 | 3D view |
| `@mediapipe/tasks-vision` | 1.5.0 | Hand landmarks |

- Both are **devDependencies** in [package.json](../../package.json); `package-lock.json` is present. The browser gets them only through `vendor/`. The server and all scripts use Node built-ins only. `engines` asks for Node ≥ 22.
- **`npm install`** fetches the two packages into `node_modules/`. **`npm run vendor`** ([vendor.mjs](../../scripts/vendor.mjs)) then:
  1. Copies eight files ([vendor.mjs:27-36](../../scripts/vendor.mjs#L27-L36)): `three.module.js`, `three.core.js` and three's LICENSE; MediaPipe's `vision_bundle.mjs`, `wasm/vision_wasm_internal.js`, `wasm/vision_wasm_internal.wasm`, LICENSE and NOTICE. It stops if `node_modules` is missing.
  2. Downloads the hand-landmarker model (float16, version 1) from `storage.googleapis.com`, unless a copy with the right hash is already there, and checks its **SHA-256** against `fbc2a300…3607cde1` ([vendor.mjs:24-25](../../scripts/vendor.mjs#L24-L25), [vendor.mjs:69-87](../../scripts/vendor.mjs#L69-L87)). On a mismatch it stops. The environment variable `HGRC_MODEL_SHA256` overrides the expected hash.
  3. Writes `vendor/VERSIONS.json` with both package versions, the model URL and its hash ([vendor.mjs:123](../../scripts/vendor.mjs#L123)).
- **`vendor/` is git-ignored** ([.gitignore](../../.gitignore)), so a fresh clone needs `npm install` and `npm run vendor` before the 3D view or hand tracking can work. Without it, the session falls back to the 2D view with a notice, and the hand check shows the loading error. `[CODE]`

npm scripts: `start` (server), `test`, `vendor`, `maps` (rebuild `maps/`), `smoke`, and `docs:check` (the link checker). How to run them: [../running-and-testing.md](../running-and-testing.md).

## 11. Tests

`npm test` runs `node --test "tests/**/*.test.mjs"`: ten files, 97 tests. `[CODE]` All 97 passed on 2026-12-29. `[RUNTIME]`

| File | Tests | Covers |
|---|---|---|
| [geometry.test.mjs](../../tests/geometry.test.mjs) | 7 | Segment intersection and parallel segments, degenerate input, polygon point test and union, shortest path with one-way roads and unreachable targets, graph JSON and classic import, splitting a road, seeded RNG |
| [hands.test.mjs](../../tests/hands.test.mjs) | 30 | D-011: gas easing off in corners, braking as the hands close, steering sensitivity, the hands-free start and a cancelled calibration. Synthetic hands: geometry helpers, two-hand wheel angle and full lock, equal left and right turns for every scheme (wheel with open hands or fists; one hand on either side, palm or back), calibration, fists and pinch, lost-hands fail-safes, bad landmarks never give NaN, one-hand mode and side filter, calibration on a slow tracker, push and pinch throttle with automatic items and resets, One Euro filter, the hand check list |
| [maps.test.mjs](../../tests/maps.test.mjs) | 8 | Every bundled map validates and builds a track, hostile map files are rejected, unreachable waypoints give a readable error, start grid and progress, serialise round trip, OSM one-way tags, the widened roads of D-009, no building standing on a road |
| [server.test.mjs](../../tests/server.test.mjs) | 6 | MIME types and refusal of private files and traversal, room create/join/relay/poll/leave, the four-player limit, network input encoding (clamping, the `autoItem`/`autoRespawn` flags), ICE URL filter and TURN logins, hardening (malformed targets, non-JSON posts, guest-to-guest relay, framing headers, 304 revalidation) |
| [sim.test.mjs](../../tests/sim.test.mjs) | 20 | Race speeds for every car, the AI and boosts (D-011); Car speed, braking and reverse; steering direction; walls; car contacts; item odds; determinism; AI finishes every circuit (serpentine included) and both sprints and hard beats easy; race order and results; countdown 3-2-1-GO and no reversing after the finish; automatic reset and item use for hand players; snapshot round trip; classic network activation; ghost playback |
| [render.test.mjs](../../tests/render.test.mjs) | 5 | The orbit camera's wall test (first wall along a ray, or the full length); corner kerbs: the Oval gets two, on the inside; Figure Eight turns both ways and its corner across the start is one span; none for short wiggles; window rows on a wall |
| [quality.test.mjs](../../tests/quality.test.mjs) | 7 | Auto quality: steady 60 fps never steps; slow frames step once per 3-second window, in ladder order, down to Low; frames outside racing and hitches over 250 ms are ignored; a saved step is the start and quality never steps back up; what each step keeps; time spent on hand tracking doesn't count, but slow graphics on top of it still step |
| [ui.test.mjs](../../tests/ui.test.mjs) | 5 | Track outlines for the map cards (box, aspect, every bundled map has one), the SVG drawn from an outline (closed or open, numbers only, empty) |
| [vendor.test.mjs](../../tests/vendor.test.mjs) | 5 | The three.js add-on list is complete and its files import nothing but three and each other; the 'three' import rewrite; every art file pinned (Poly Haven link, size, SHA-256) and within 40 MB; the manifest names only pinned files |
| [storage.test.mjs](../../tests/storage.test.mjs) | 4 | The race speed default and ghosts kept per speed (D-011). Saved settings: from before Auto quality, the old default Medium loads as Auto; since then, a chosen Medium or High stays (an in-memory stand-in for `localStorage`) |

Not covered by unit tests: `app.js`, `session.js`, the renderers, the HUD (its layout is checked by a smoke case), sound, the DOM input classes, `peer.js` apart from its ICE list parser, and most of `online.js`. Only the smoke test exercises them. `[CODE]`

**Smoke test** ([scripts/smoke.mjs](../../scripts/smoke.mjs)). It starts the server on `127.0.0.1:8765` and headless Chrome with remote debugging on port 9455, using Chrome's fake camera and SwiftShader software WebGL. It drives the pages over the Chrome DevTools Protocol with Node's built-in WebSocket, so no browser driver is installed. It runs 41 cases (37 before D-011), one browser at a time; `--parts` runs them as three groups at once, each with its own server and browser. It records console errors, exceptions and any request to another host, and writes `.smoke/report.json` and screenshots. With `--evidence` it also copies them into `docs/evidence/` and `docs/screenshots/`, named with the local calendar date ([smoke.mjs:24-25](../../scripts/smoke.mjs#L24-L25)). The online case closes its windows when it is done, so later cases don't share the software GPU with a running race ([smoke.mjs:1192-1194](../../scripts/smoke.mjs#L1192-L1194)). `[CODE]`

On 2026-12-23 it passed: menu; 2D race with keyboard; pause and results; 3D race on city-circuit (about 175 draw calls and 132k triangles under SwiftShader); hand tracking under the CSP; mirror AR with the hands-lost pause; time-trial ghost saved and replayed; split screen; online host and guest in two windows on one machine; editor draw, route, save and test drive; classic pages without exceptions. `[RUNTIME]` In two later smoke runs, the hand tracker's one-time switch from the GPU to the CPU delegate was seen happening. `[RUNTIME]` The tracker switches once when frames 6 to 20 on the GPU average more than 120 ms ([handTracker.js:140-143](../../src/input/hands/handTracker.js#L140-L143), [handTracker.js:161-173](../../src/input/hands/handTracker.js#L161-L173)). `[CODE]` The fake camera shows a test pattern, not hands, so the smoke test doesn't test tracking quality.

On 2026-12-26 it passed 17 of 17 ([evidence](../evidence/2026-12-26-smoke.json)): the eleven cases above, a mode chosen before the map list has arrived, and five control cases (keyboard, split-screen keys, gamepad, touch buttons, tilt) that check the steering direction and the other actions on the simulated car ([controls.md §10](controls.md#10-what-the-tests-cover)). `[RUNTIME]` The gamepad and the tilt sensor are simulated inside the page, so real devices are still untested.

Added on 2026-12-27 for the visual overhaul (D-009): every screen fits 1280×720, nothing overflows sideways on phones, keyboard focus reaches every menu button, the set-up map cards (with an old custom map), and the race HUD staying off the road; the results case also checks the podium and the Change map button. Later the same day: four cases for the photo art (loaded from this server only; all files or one file missing gives the code-made look with a warning; drawing while paused leaves the race state unchanged) and one that builds every car style at both detail levels and checks its size and the parts the renderer uses. On 2026-12-28: the menu's 3D scene runs on the menu, stops when leaving it and starts again on return; and 20 round trips between the menu and set-up give no WebGL-context warning (plan Task 14); Medium has bloom, the speed effect and FXAA while split screen has no speed effect and mirror AR no effects, and resizing mid-race (including a new pixel ratio) keeps the effects the size of the canvas (plan Task 15). For D-011: race speed is on the set-up screen, runs over no other option and slows every car; the hand check starts the race by itself; the sensitivity slider is saved as an angle; and in the online case the guest races at the host's race speed. Results: [../running-and-testing.md §4c](../running-and-testing.md#4c-what-was-verified-on-2026-12-27-visual-overhaul-d-009).

How to run the tests and what they can't show: [../running-and-testing.md](../running-and-testing.md).
