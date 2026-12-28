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
| 3D models, textures, sounds | Generated in code: car models (three original styles since 2026-12-27, D-009), canvas-drawn textures, Web Audio synthesis. **No model or sound files** are used by the new app. Since 2026-12-27 (D-009) the 3D view also uses the CC0 photo files listed in section 3d; without them it falls back to the code-made textures. | `[CODE]` [src/render/cars.js](../src/render/cars.js), [src/render/view3d.js](../src/render/view3d.js), [src/render/scenery.js](../src/render/scenery.js), [src/audio/sound.js](../src/audio/sound.js). `car.png` is not used by the new app. |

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
| three.js | 0.188.0 | MIT (`vendor/three/LICENSE`) | npm `three` | `three.module.js`, `three.core.js` and `LICENSE`; since 2026-12-27 (D-009) also 15 add-on files from `examples/jsm` into `vendor/three/addons/` (the loader for sky photos, the post-processing passes and their shaders, starting from `loaders/HDRLoader.js`, `postprocessing/EffectComposer.js`, `postprocessing/RenderPass.js`, `postprocessing/UnrealBloomPass.js`, `postprocessing/OutputPass.js`, `postprocessing/SMAAPass.js`, `postprocessing/FXAAPass.js`, `postprocessing/ShaderPass.js`), with their `'three'` import rewritten to a relative path ([scripts/vendorLib.mjs](../scripts/vendorLib.mjs)). Same MIT licence |
| MediaPipe Tasks Vision | 1.5.0 | Apache-2.0 (`vendor/mediapipe/LICENSE`, `NOTICE`) | npm `@mediapipe/tasks-vision` | JavaScript bundle and WebAssembly files |
| Hand Landmarker model `hand_landmarker.task` (float16, v1) | — | **Probably Apache-2.0, not confirmed.** Checked 2026-12-23: Google's Hand Landmarker guide on developers.google.com states no licence for the model. A copy on Hugging Face ([litert-community/MediaPipe-HandLandmarker-Full](https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full)) is labelled "apache-2.0", cites Google's model card, and gives the same SHA-256 as the file used here. Google's model card itself was not read. That copy lists "hand-control interfaces" among intended uses; out of scope are surveillance, identity recognition and life-critical decisions. `[INFERRED]` | `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task` | Downloaded once by `npm run vendor`, which checks SHA-256 `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1` (7,819,105 bytes). Served from this server at run time. |

**MediaPipe telemetry.** The MediaPipe bundle tries to send a usage log to `https://odml.pa.googleapis.com/v1/log` when hand tracking starts. The game pages' Content Security Policy only allows connections to the page's own server, so the browser blocks it. `[RUNTIME]` 2026-12-23: the smoke test's Chrome console showed `Connecting to 'https://odml.pa.googleapis.com/v1/log' violates the following Content Security Policy directive` ([evidence](evidence/README.md)). Nothing else leaves the machine during a game: the smoke test recorded no requests to other hosts.

### 3d. Art files (CC0, D-009 visual overhaul)

Fetched by `npm run vendor` into `vendor/assets/` (not committed), pinned in [scripts/vendorLib.mjs](../scripts/vendorLib.mjs). `[RUNTIME]` 2026-12-27:
- **Source:** Poly Haven only, single files from `dl.polyhaven.org`. Each link was checked with one HEAD request and each file downloaded once; no site crawling (Poly Haven's terms forbid scraping).
- **Licence:** **CC0 1.0** ("CC0" on each asset's own page, linking to [polyhaven.com/license](https://polyhaven.com/license), read on 2026-12-27). CC0 needs no attribution; the authors are listed here anyway. The full licence page was not re-read.
- **Date:** 2026-12-27. **Total:** 20 files, 24,763,134 bytes (about 23.6 MB; the budget is 40 MB).
- **Checked 2026-12-28** (plan Task 18): each of the 20 files in `vendor/assets/` matches its SHA-256 pin in `scripts/vendorLib.mjs`, and its name, direct link and SHA-256 appear in the table below. No art was added after 2026-12-27. `[RUNTIME]`
- The two skies are Poly Haven's "Pure Sky" edits of other HDRIs; the parent assets were not checked separately.
- First-choice candidates from the plan were used, except plaster: `rough_plaster` returned 404, so `painted_plaster_wall` (the plan's second choice) is used.
- Texture tile sizes in the manifest come from each page's stated width ("3m wide" and so on).

| File in `vendor/assets/` | Poly Haven asset | Author(s) as credited | Direct link | Bytes | SHA-256 |
|---|---|---|---|---|---|
| `sky-day-2k.hdr` | [kloofendal_48d_partly_cloudy_puresky](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) | Greg Zaal; sky edits Jarod Guest | https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/kloofendal_48d_partly_cloudy_puresky_2k.hdr | 5,451,493 | `5244534e9cf5b606f2ff513aa00ddb161b0a4826ffd88a0d3bd03ac29247d198` |
| `sky-sunset-2k.hdr` | [belfast_sunset_puresky](https://polyhaven.com/a/belfast_sunset_puresky) | Dimitrios Savva (photography), Greg Zaal (processing); sky edits Jarod Guest | https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/belfast_sunset_puresky_2k.hdr | 4,563,204 | `273003109ca1cfb798ce6b96e09ac8440f763d0ef0c376bbe77492613540b4a3` |
| `asphalt-diff-1k.jpg` | [asphalt_02](https://polyhaven.com/a/asphalt_02) | Rob Tuytel | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_diff_1k.jpg | 731,707 | `1aa5ce99f58a625c71d48cfc3e68b65ca85ccb00f39e045c0a928608a0ea25ed` |
| `asphalt-nor_gl-1k.jpg` | [asphalt_02](https://polyhaven.com/a/asphalt_02) | Rob Tuytel | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_nor_gl_1k.jpg | 1,240,122 | `42a1c381b53204e83a982db2864479a30bc127bbdeebb1006f8ee51bff099df3` |
| `asphalt-rough-1k.jpg` | [asphalt_02](https://polyhaven.com/a/asphalt_02) | Rob Tuytel | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_rough_1k.jpg | 544,032 | `70ba3edc65525eb4dc366cf010ca7ae0bd34e0251ff0225c2dad627a873d0712` |
| `grass-diff-1k.jpg` | [sparse_grass](https://polyhaven.com/a/sparse_grass) | Amal Kumar | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/sparse_grass/sparse_grass_diff_1k.jpg | 955,945 | `ae94f2b34597b9108eefd88217f55eccaec6d6b382e858a478ee92df90e66617` |
| `grass-nor_gl-1k.jpg` | [sparse_grass](https://polyhaven.com/a/sparse_grass) | Amal Kumar | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/sparse_grass/sparse_grass_nor_gl_1k.jpg | 1,440,314 | `1c840a24807346ddaaf94a5057aee4078fcec3a4cd84bfe45da7d3b480ef460b` |
| `grass-rough-1k.jpg` | [sparse_grass](https://polyhaven.com/a/sparse_grass) | Amal Kumar | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/sparse_grass/sparse_grass_rough_1k.jpg | 463,340 | `9ebe6d03a9551c17d1802835c92c1442acb8f5d38d4874ee8c37770f11c4bed1` |
| `pavement-diff-1k.jpg` | [concrete_pavement](https://polyhaven.com/a/concrete_pavement) | Charlotte Baglioni | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/concrete_pavement/concrete_pavement_diff_1k.jpg | 926,197 | `70d3ff969a7421c7ae057b5d16386d11f5e59c6740db643352e1039413f419c4` |
| `pavement-nor_gl-1k.jpg` | [concrete_pavement](https://polyhaven.com/a/concrete_pavement) | Charlotte Baglioni | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/concrete_pavement/concrete_pavement_nor_gl_1k.jpg | 1,184,345 | `a5009e409ff0f7b2d19e1316fe5e2b2b4f28e4a6b79990a664be69d4e8a0e690` |
| `pavement-rough-1k.jpg` | [concrete_pavement](https://polyhaven.com/a/concrete_pavement) | Charlotte Baglioni | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/concrete_pavement/concrete_pavement_rough_1k.jpg | 475,799 | `99f81099af07b009134b6a81bf0f95ab16da09c57156cc2ed534975664a68533` |
| `plaster-diff-1k.jpg` | [painted_plaster_wall](https://polyhaven.com/a/painted_plaster_wall) | Amal Kumar | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/painted_plaster_wall/painted_plaster_wall_diff_1k.jpg | 686,726 | `440310f05af089f2c93353167573403cbc3f805948203237b5d26431eeb9e19c` |
| `plaster-nor_gl-1k.jpg` | [painted_plaster_wall](https://polyhaven.com/a/painted_plaster_wall) | Amal Kumar | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/painted_plaster_wall/painted_plaster_wall_nor_gl_1k.jpg | 900,461 | `8eb01647d126eb5341e2c325821ad48c8ca11349dbef53447c95422c5d91cc9d` |
| `plaster-rough-1k.jpg` | [painted_plaster_wall](https://polyhaven.com/a/painted_plaster_wall) | Amal Kumar | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/painted_plaster_wall/painted_plaster_wall_rough_1k.jpg | 354,762 | `e0564c297b22ab1cf4ef02a82157b84ce3b92eb4fd49d9c64b7256a8b300af82` |
| `brick-diff-1k.jpg` | [red_brick_03](https://polyhaven.com/a/red_brick_03) | Rob Tuytel | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/red_brick_03/red_brick_03_diff_1k.jpg | 694,500 | `9c58254c099b2d211478f50a427fcdde622af24249ff2e94da41fb836f8c857f` |
| `brick-nor_gl-1k.jpg` | [red_brick_03](https://polyhaven.com/a/red_brick_03) | Rob Tuytel | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/red_brick_03/red_brick_03_nor_gl_1k.jpg | 955,430 | `9bfd45e24720d851017c1e1678b70219c72239b2ac6b25e11d57d458bdab8503` |
| `brick-rough-1k.jpg` | [red_brick_03](https://polyhaven.com/a/red_brick_03) | Rob Tuytel | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/red_brick_03/red_brick_03_rough_1k.jpg | 286,623 | `cd865623c1422926848024e877103e9dfe857b2ca8221fce49264b74c9ff48b1` |
| `roof-diff-1k.jpg` | [roof_tiles](https://polyhaven.com/a/roof_tiles) | Stephan Seeliger | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/roof_tiles/roof_tiles_diff_1k.jpg | 1,105,673 | `1b30c1f0a9d3f761afb1354d95b36990fc670fac5f811889af8cb2ab682c8e66` |
| `roof-nor_gl-1k.jpg` | [roof_tiles](https://polyhaven.com/a/roof_tiles) | Stephan Seeliger | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/roof_tiles/roof_tiles_nor_gl_1k.jpg | 883,229 | `1eb4e911e3d1b38c7c3b06bdecb6fde5f9646dca5498caf67ffa651cb6cb8d8c` |
| `roof-rough-1k.jpg` | [roof_tiles](https://polyhaven.com/a/roof_tiles) | Stephan Seeliger | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/roof_tiles/roof_tiles_rough_1k.jpg | 919,232 | `b4e832d544fb663728128fe178919d1c9be4d937236d8e8d3f7669a8b896e86c` |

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
