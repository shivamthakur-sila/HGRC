# Provenance and licensing

> Status: research and inspection done 2026-12-22; sections 2b, 3b and 3c added 2026-12-23 for the new app. **Nothing here is legal advice.** Several important items are `[UNKNOWN]` and must be settled before any public release or commercial use (see [blueprint/risks-and-dependencies.md](blueprint/risks-and-dependencies.md)).

## 1. Repository history (evidence)
| Fact | Evidence |
|---|---|
| A single commit, `f8ca25b` "Initial commit - HGRC self-driving car project", 2026-03-26 03:37:34 +0530, author "shivam thakur" | `[RUNTIME]` `git log` |
| The commit was made on macOS | `[INFERRED]` from the committed `.DS_Store` and the author's host name |
| Remote `origin` = `https://github.com/07Shivamthakur/HGRC.git` | `[RUNTIME]` `git remote -v` |
| Whether the remote has more history, and whether it's public | `[UNKNOWN]` (not fetched) |
| Any history before the initial commit (how the code was put together) | `[UNKNOWN]`. No history was imported. |

## 2. Code origins

| Part | Likely origin | Confidence |
|---|---|---|
| `world/js/**`: graph editor, viewport, envelopes, polygon union, buildings and trees, markings (stop, yield, crossing, parking, light, start, target), OpenStreetMap import, corridor and shortest path | Dr. Radu Mariescu-Istodor's **"Virtual World"** JavaScript course, published by freeCodeCamp. Its repository is `gniziemazity/virtual-world` (sources below). | `[INFERRED]` high. The file layout, class names and feature list match. **Not compared line by line.** |
| `car.js`, `sensor.js`, `network.js`, `visualizer.js`, `controls.js`, `utils.js`: car physics, ray sensors, mutation-based network, visualiser | The same author's earlier **self-driving car** course, which the freeCodeCamp article says the Virtual World course follows | `[INFERRED]` high. Same reason: not compared. |
| `camera.js` (fake-3D chase camera), `phoneControls.js`, `cameraControls.js` + `markerDetector.js`, `race.js`, `sound.js`, `miniMap.js` | Possibly the same author's later video material | `[INFERRED]` low to medium. **Not verified**; searches didn't confirm it. |
| Changes made for HGRC itself | `[UNKNOWN]`. With no pre-commit history, original course code can't be told apart from local changes. | |

**Licence status `[UNKNOWN]`:**
- This repository has no `LICENSE` file. `[RUNTIME]`
- The upstream repositories' licences were **not checked** (searches on 2026-12-22 didn't show them).
- Before publishing or distributing HGRC: read the upstream repositories' licence files, keep any required notices, and choose HGRC's licence to match.

## 2b. New app code (2026-12-23)

| Part | Origin | Evidence |
|---|---|---|
| `src/`, `server/`, `scripts/`, `tests/`, `index.html`, `editor.html`, `styles/` | Written on 2026-12-23 by Claude Code (an AI coding assistant) working for the owner under D-008 | [JOURNEY.md](JOURNEY.md#2026-12-23-session-2-build-stage). Committed locally on 2026-12-23 on branch `hand-steering-build`, not pushed. |
| `src/geometry/*`, `src/world/graph.js`, `src/world/world.js`, `src/world/markings.js`, `src/world/osm.js` | **Ported** from the classic `classic/world/js/**` files: the same algorithms (envelopes, polygon union, shortest path, road and building generation, markings, OpenStreetMap parsing), rewritten as ES modules with fixes | `[CODE]`. So the classic code's provenance and licence questions (section 2) **carry over** to these files. |
| `src/ai/neuralDriver.js`: `CLASSIC_BRAIN` | The weights and biases copied from [right_hand_rule.car](../classic/saves/right_hand_rule.car), and the classic step-activation network | `[CODE]`. The brain's origin is still `[UNKNOWN]` (section 3). |
| `src/sim/car.js` | New physics (per second, not per frame); only the idea of the classic car | `[CODE]` |
| 3D models, textures, sounds | Generated in code: procedural car models, canvas-drawn textures, Web Audio synthesis. **No image, model or sound files** are used by the new app. | `[CODE]` [src/render/view3d.js](../src/render/view3d.js), [src/audio/sound.js](../src/audio/sound.js). `car.png` is not used by the new app. |

## 3. Data and asset origins

| Item | Origin | Evidence | Obligations |
|---|---|---|---|
| [world/saves/big.world](../classic/world/saves/big.world) | **OpenStreetMap** import (keeps 446 OSM node IDs) | `[RUNTIME]` IDs present. Which place it is, which Overpass query, and when are `[UNKNOWN]`. | OpenStreetMap data is under the ODbL. Distributing it, including derived maps, requires the credit "© OpenStreetMap contributors", and the ODbL share-alike terms may apply to the derived database. `[INFERRED]`; check against the OSM copyright page before release. |
| [world/saves/big_with_target.world](../classic/world/saves/big_with_target.world) | `big.world` with a Target added and re-saved | `[RUNTIME]` identical coordinates | Same as above |
| [world/saves/path_finding.world](../classic/world/saves/path_finding.world) | Hand-drawn small network (13 points, no OSM IDs) | `[INFERRED]` | `[UNKNOWN]`. It may come from the course. |
| [saves/right_hand_rule.car](../classic/saves/right_hand_rule.car) | A brain trained **outside this repo** by a more advanced car implementation | `[RUNTIME]` it has fields this code doesn't define (`crossingSensor`, `lightSensor`, `stopSensor`, `yieldSensor`, `fuzzy`, `brainOptions`, `assignedBorders`, `nn`, …), and was saved at (31271, 38948), outside every bundled map | `[UNKNOWN]` who trained it. It may come from the course author's material. |
| [car.png](../classic/car.png), [world/car.png](../classic/world/car.png) | Car sprite | `[UNKNOWN]` | `[UNKNOWN]` |
| Sounds | Generated in code with Web Audio; no audio files | `[CODE]` [sound.js](../classic/sound.js) | None |

### 3b. Maps bundled with the new app (`maps/*.json`, built by `npm run maps`)

| Map | Derived from | Licence recorded in the map file | Credit shown |
|---|---|---|---|
| Hilltop Sprint | [path_finding.world](../classic/world/saves/path_finding.world) (start-to-target route) | "Unknown (see docs/provenance.md)" | none (origin `[UNKNOWN]`) |
| City Sprint | [big_with_target.world](../classic/world/saves/big_with_target.world), OpenStreetMap-derived | ODbL 1.0 | "© OpenStreetMap contributors (ODbL)" in the map's metadata |
| City Circuit | Same OpenStreetMap-derived save; a loop found by the build script, all streets two-way | ODbL 1.0 | Same |
| Oval Raceway, Serpentine, Figure Eight | Generated by [scripts/build-maps.mjs](../scripts/build-maps.mjs) from formulas; no outside data | "Same as the HGRC project" (which has no licence yet) | none needed |

Before release: check that the OpenStreetMap credit is shown **in the game** wherever these two maps appear, not only in the file (see [current/maps-and-editor.md](current/maps-and-editor.md)).

### 3c. Third-party libraries and model (new app)

Installed as npm devDependencies on 2026-12-23 and copied into `vendor/` by `npm run vendor` (`vendor/` is not committed).

| Item | Version | Licence | Source | Notes |
|---|---|---|---|---|
| three.js | 0.188.0 | MIT (`vendor/three/LICENSE`) | npm `three` | Only `three.module.js`, `three.core.js` and `LICENSE` are copied |
| MediaPipe Tasks Vision | 1.5.0 | Apache-2.0 (`vendor/mediapipe/LICENSE`, `NOTICE`) | npm `@mediapipe/tasks-vision` | JavaScript bundle and WebAssembly files |
| Hand Landmarker model `hand_landmarker.task` (float16, v1) | — | **Probably Apache-2.0, not confirmed.** Checked 2026-12-23: Google's Hand Landmarker guide on developers.google.com states no licence for the model. A copy on Hugging Face ([litert-community/MediaPipe-HandLandmarker-Full](https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full)) is labelled "apache-2.0", cites Google's model card, and gives the same SHA-256 as the file used here. Google's model card itself was not read. That copy lists "hand-control interfaces" among intended uses; out of scope are surveillance, identity recognition and life-critical decisions. `[INFERRED]` | `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task` | Downloaded once by `npm run vendor`, which checks SHA-256 `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1` (7,819,105 bytes). Served from this server at run time. |

**MediaPipe telemetry.** The MediaPipe bundle tries to send a usage log to `https://odml.pa.googleapis.com/v1/log` when hand tracking starts. The game pages' Content Security Policy only allows connections to the page's own server, so the browser blocks it. `[RUNTIME]` 2026-12-23: the smoke test's Chrome console showed `Connecting to 'https://odml.pa.googleapis.com/v1/log' violates the following Content Security Policy directive` ([evidence](evidence/README.md)). Nothing else leaves the machine during a game: the smoke test recorded no requests to other hosts.

## 4. Inspiration for the blueprint: Light Wars AR

The owner asked for a blueprint "inspired by Light Wars AR" `[OWNER]`. What's known about it (2026-12-22 research):

| Claim | Source | Confidence |
|---|---|---|
| Free phone-based laser-tag game for iPhone and Android; "hardware-free", works offline, "up to 100 ft", "all lighting conditions" | App Store listing, seen **only as a search-result snippet**. The page returned 404 when fetched. | Medium (unverified excerpt) |
| AR: the phone's camera turns your surroundings into the arena; movement via motion sensors; AIM and FIRE buttons | Sports Digest article (third party, updated 2026-12-18) | Medium |
| Modes: Solo (drones, a boss after waves), Free For All (private room code, host plus three others, so up to 4), Teams (3v3) | Same article | Medium |
| Items: grenades, rockets, flash bang | Same article | Medium |
| Needs camera, motion sensor and location permissions; Google sign-in or guest play | Same article | Medium |
| Players cover their phone's light to become "invisible" | App Store review excerpt in search results | Low |
| Developer or publisher | Not stated in the sources found | `[UNKNOWN]` |

HGRC borrows **only general game ideas** (bare-hand play, room codes, solo against waves, optional items). It must not use the Light Wars name, art, branding or assets. See [blueprint/blueprint.md](blueprint/blueprint.md).

## 5. Sources
- Light Wars AR, App Store listing: https://apps.apple.com/us/app/light-wars-ar/id6508168951 (404 when fetched on 2026-12-22; snippet only)
- "Light Wars AR: How to Play This Live Mobile Shooter Game", Sports Digest: https://sportsdigest.in/light-wars-ar-live-mobile-shooter-game/232297/
- "Create a Virtual World for Self-Driving Cars with JavaScript", freeCodeCamp: https://www.freecodecamp.org/news/create-a-virtual-world-with-javascript/
- gniziemazity/virtual-world, GitHub: https://github.com/gniziemazity/virtual-world

## 6. To do before any public release `[PROPOSED]`
1. Read the upstream licences and add `LICENSE` plus `NOTICE`/credits.
2. Add OpenStreetMap credits wherever OSM-derived maps are shown, and decide how ODbL share-alike applies.
3. Find out where `car.png` and the `.car` brain came from, or replace them with assets of known origin.
4. Record every new asset (models, textures, sounds) in a provenance table like section 3. This matters for the realistic-graphics goal.
5. Confirm the hand-tracking model's licence from Google's own model card (section 3c: probably Apache-2.0, not confirmed), and keep the licence files of three.js and MediaPipe with any copy of `vendor/`.
6. Credit the classic course code for the ported files in `src/` (section 2b), in the same way as for the classic files.
