# Design: visual overhaul (wider roads, new screens, realistic 3D)

> **Status: approved by the owner on 2026-12-27** ("right go ahead, i approve"). Build plan: [2026-12-27-visual-overhaul-plan.md](2026-12-27-visual-overhaul-plan.md). **Built 2026-12-27 to 2026-12-28.** Two of section 6's targets were missed: 45 fps at Medium with hand tracking on (Q-19), and the race start, which is +1.03 s against +1 s (KI-55). See [../running-and-testing.md §4d-4](../running-and-testing.md#4d-4-final-measurements-2026-12-28-plan-task-18).
> Owner requests `[OWNER]`, 2026-12-27:
> - "game is great, lets work on ui and design also widen the road a bit"
> - "yup" (approving the outline of the screens and roads), then "also can we do something close to ashpalt"
> - asked what "close to Asphalt" means: "design and lookwise, realistic graphics"
> - asked to pick an approach (A, B or C, below): "go with whas best". B was recommended, so B is the choice.
>
> Everything else in this document is a proposal. Calls made without the owner are marked **(my call)** so they can be checked.
> This design replaces provisional choice P-021 ("clean, low-poly, procedurally generated 3D (no downloaded art)") and makes part of the future goal in [realistic-graphics.md](realistic-graphics.md) (D-007) current work.

## 1. Intent

The owner has played the game and likes it. They now want it to **look and feel like a finished modern arcade racer**: the menus, the race screen and the 3D world. "Close to Asphalt" refers to the Asphalt series of mobile racing games. The owner means its look: realistic, glossy, high-energy. It does **not** mean copying its screens, cars, tracks or art. `[INFERRED]` The game should feel polished enough to show to other people.

Roads are to be a bit wider. `[INFERRED]` That makes racing (especially with hand steering) less fiddly.

## 2. Goals, non-goals, anti-goals

### Goals
1. **Wider roads** on every bundled map, about 20% wider.
2. **One look across every screen** of the main page: the menu, race set-up, hand check, race HUD, pause, results, settings and help.
3. **A realistic 3D world** in the Asphalt spirit: real-looking sky and light, photo-based road, grass and building surfaces, shiny original cars, and a strong sense of speed.
4. The game **stays as playable as today on the owner's PC** (Intel integrated graphics) **with hand tracking running**.

### Non-goals
- **The map editor page (`editor.html`).** It keeps its layout. It shares the stylesheet, so it may pick up the new colours and fonts, and it must still work.
- **The 2D top-down view.** It keeps its look. The wider roads appear there by themselves.
- **The classic app (`classic/`).** No change.
- **Weather, night driving and damage.** Not in this work.
- **Downloaded car models.** Cars stay code-built (approach B).

### Anti-goals (failure even if everything "works")
- Hand tracking gets slower or stutters on the owner's PC.
- The graphics change any race result. The renderer only reads the simulation, so the same seed and inputs still give the same race (determinism; tests in `tests/sim.test.mjs`).
- The game fetches anything from the internet while it is being played.
- The game can't be played when the downloaded art is missing.
- The HUD covers the road ahead.
- A screen needs scrolling at 1280×720 or larger.
- Anything looks like a real car brand, or like the screens or art of an existing game.

## 3. Constraints

- **No build step.** ES modules served as they are. three.js 0.188.0 is vendored by `scripts/vendor.mjs` into `vendor/` (git-ignored).
- **The page's security rules (CSP)** allow `connect-src 'self' blob: data:` and `img-src 'self' blob: data:`. Everything must come from our own server.
- **Art licence: CC0 only.** CC0 means "no rights reserved": free for any use, no attribution needed. Sources checked on 2026-12-27:
  - **Poly Haven** (polyhaven.com): CC0. Its terms forbid scraping the site. So we download only a short, fixed list of direct file links, once, at set-up time.
  - **ambientCG** (ambientcg.com): CC0. Its licence page explicitly allows use in games.
- **Fonts: system fonts only (my call).** This means no font downloads and no font licences.
- **Every downloaded file gets a provenance entry** in [../provenance.md](../provenance.md): source page, direct link, licence, date and SHA-256.
- **Mirror AR keeps working.** In this mode the camera image shows through the canvas: transparent background, no sky.
- **Split screen keeps working.** Two views share one canvas.
- **Online play still sends inputs and game state only.** Graphics settings are per player.
- **Phones (touch and tilt) stay usable.** They mostly run on Low.

## 4. Approaches

| | What it is | Trade-off |
|---|---|---|
| A. Code-only polish | Better lighting, a code-made sky, bloom and new code-made cars, no downloaded files | Nothing to license or download, but it still looks stylised, not realistic. It falls short of "realistic graphics". |
| **B. Photo materials + code-built cars (chosen)** | CC0 sky photos (HDRIs) light the scene and form the sky. CC0 photo-scanned textures cover the road, grass, pavements and buildings. Original cars are built in code with shiny paint. Effects add bloom and speed blur. | Most of the realism for little licence risk. About 30–40 MB of art to fetch once. Needs a quality ladder so integrated graphics cope. Cars are good but not photo-real. |
| C. B plus downloaded 3D car models | As B, with detailed car models from CC0/CC-BY libraries | Best cars, but the models are much bigger. Many free car models copy real brands (trademark risk). It is also the slowest on this PC. |

**B was picked:** the owner said "go with whas best" when B was the recommendation. It gives most of the realism the owner asked for, keeps the licence picture clean (CC0 only, no brands), and leaves room for C later if cars turn out to be the weak point.

## 5. Design

### 5.1 Wider roads

**New widths.** A map unit is about 10 cm (the car is 50 units long).

| Maps | Today | New |
|---|---|---|
| City Circuit, City Sprint, Hilltop Sprint | 100 | **125** |
| Serpentine, Figure Eight | 150 | **180** |
| Oval Raceway | 170 | **200** |
| Editor: new map | 120 | **140** |
| Editor: OpenStreetMap import | 100 | **125** |

**How it's applied:**
- The widths are set in `scripts/build-maps.mjs` and the maps rebuilt with `npm run maps`. That command is deterministic and keeps the `created` date.
- **City and Hilltop maps:** the buildings and trees now come from the classic saves (`classicDecor`), placed around the old, narrower roads, so wider roads would run into them. Those maps will instead generate their decor around the new roads with `World.generateDecor(seed)`, the same as the synthetic tracks do. This changes where buildings stand. **(my call)**
- **Custom maps** that players made keep their saved width. A player can widen one in the editor.
- The AI and the "off track" rule read the width from the map, so they follow it. Race results on the bundled maps will change. That is expected: it is new map data, not a broken simulation.
- **Check:** after the rebuild, every map still loads, every AI car still finishes every map (`npm test` covers this), and on the city maps neighbouring streets don't merge into odd shapes. If they do, those maps get a slightly smaller increase (at least 115). **(my call)**

### 5.2 One look for every screen

**Style:**
- Dark base, orange (`--accent`) and cyan (`--accent2`) highlights, as today.
- Bold, slanted, condensed type: the font stack starts with Bahnschrift, which ships with Windows 10 and 11, then system condensed fonts **(my call)**.
- Panels with angled corners, buttons that light up on hover and on focus, short motion when moving between screens.
- Motion is switched off when the system asks for reduced motion (`prefers-reduced-motion`).
- Text contrast meets WCAG AA. Everything still works with the keyboard and gamepad, with a visible focus outline.
- **Size:** every screen fits **1280×720 and larger without scrolling**. Phones in portrait or landscape stay usable: scrolling is allowed there, but nothing is cut off or overlapping.

**Main menu:**
- **Background:** a live 3D "attract" scene. AI cars race the Oval Raceway (or another bundled map) and the camera slowly circles them.
  - It stops completely when the player leaves the menu, so it never competes with hand tracking.
  - With reduced motion it shows a single still frame.
  - Without WebGL it shows a plain gradient.
  - It also loads the art, so the first race starts faster.
- **Four big mode cards:** Race against AI, Split screen, Online with friends, Time trial. Each has a short line of text.
- **A small row:** Map editor, Settings, How to play, Classic app.
```
┌──────────────────────────────────────────────────────────────┐
│  HGRC ▸▸                          (3D cars racing behind)     │
│                                                              │
│  ┌───────────┐ ┌───────────┐ ┌───────────┐ ┌───────────┐     │
│  │ RACE  AI  │ │  SPLIT    │ │  ONLINE   │ │ TIME TRIAL│     │
│  │ vs 5 cars │ │ 2 players │ │ friends   │ │ vs ghost  │     │
│  └───────────┘ └───────────┘ └───────────┘ └───────────┘     │
│   Map editor · Settings · How to play · Classic app          │
└──────────────────────────────────────────────────────────────┘
```

**Race set-up:**
- **Map cards** show the track's outline (drawn from the map data), its name, circuit or sprint, length, laps and difficulty.
- Custom maps appear too, marked "Custom".
- The options (laps, AI cars, difficulty, pickups, the classic car) sit beside the cards.
- A big "Next" button leads to the controls choice or the hand check, as today.

**Hand check:**
- A bigger camera preview.
- A checklist that ticks itself:
  1. Both hands seen
  2. Hands level
  3. Hold still… calibrated
- The steering bar stays. "Calibrate and race" lights up when the list is done.
- The wording says **open hands, as if holding a steering wheel; fists brake**. This removes the mixed message in KI-50.
- "Use keyboard instead" stays.

**Race HUD:**
- Top left: big **position** ("2/6"), **LAP 1/3**, **time**, **best lap**.
- Top right: the **minimap**, smaller and partly transparent, moved off the road (it is bottom-centre today).
- Bottom right: **speed** as a big number plus a bar.
- Bottom left: a **framed item slot**.
- **Countdown:** big 3-2-1-GO in the centre.
- The hand-tracking indicator stays visible but small.
- **Split screen:** each half gets a compact version of the same HUD.
```
┌──────────────────────────────────────────────────────────────┐
│ 2/6   LAP 1/3                                     ┌────────┐ │
│ 0:42.18  best 0:40.02                             │minimap │ │
│                                                   └────────┘ │
│                       (road ahead stays clear)               │
│                                                              │
│ ┌──────┐                                            312      │
│ │ ITEM │                                       ▰▰▰▰▰▰▱▱ km/h │
│ └──────┘                                                     │
└──────────────────────────────────────────────────────────────┘
```
Speed is already shown in km/h today (`src/ui/hud.js`: units per second × 0.36). That stays.

**Pause, settings, help:** restyled in the same look, with no change to what they do, apart from the new settings in 5.3.6.

**Results:**
- A **podium** for the top three: car colour, name and total time.
- Then the full table: place, name, time, best lap.
- Buttons: Race again, Change map, Menu.
- The race scene stays behind it, dimmed.

### 5.3 Realistic 3D (approach B)

#### 5.3.1 Art files

**Fetched by `npm run vendor`.** The list of direct links and SHA-256 hashes is fixed in `scripts/vendor.mjs`, the same way the hand-tracking model is handled today. Files go into `vendor/assets/` (git-ignored). The total budget is **at most 40 MB**.

| What | Source (CC0) | Size used |
|---|---|---|
| Day sky: "Kloofendal 48d Partly Cloudy (Pure Sky)" | Poly Haven | 2k, for both the lighting and the visible sky, on Medium and High; not loaded on Low (my call) |
| Sunset sky: one pure-sky HDRI (picked by the builder) | Poly Haven | same |
| Asphalt (asphalt_02 or similar): colour, normal (GL), roughness | Poly Haven or ambientCG | 1k JPG |
| Grass, pavement concrete, 2–3 building facades, 1 roof | Poly Haven or ambientCG | 1k JPG, same three maps |

**Rules for the art files:**
- **If the files are missing** (vendor not run, or a download failed), the game uses today's code-made look, which is the Low level. It shows one notice in Settings, not an error.
- **No downloads at play time:** the page loads these files only from our own server.
- **Mixing sources:** Poly Haven or ambientCG may be used for any single material. Each file's licence is recorded in provenance.
- **Two three.js add-ons to vendor:** `scripts/vendor.mjs` must also copy the add-ons we use from `node_modules/three/examples/jsm/`:
  - an HDR loader;
  - EffectComposer and the passes: render, bloom, output, SMAA or FXAA, and a shader pass for the speed effect.

#### 5.3.2 Light and sky
- The HDRI is turned into reflections and soft light for every material (PMREM). It is also drawn as the sky (`GroundedSkybox` or a plain background). This is the biggest single gain: shiny cars and roads reflect a real sky.
- A sun light, matched to the sun's direction in the HDRI, casts the shadows (as today on Medium and High).
- Fog colour is taken from the horizon of the sky, so far-off things fade naturally.
- **Sky setting:** Day or Sunset. The default is **Day** (my call).
- **Sunset:** a warmer, lower sun, building windows lit, headlights on.

#### 5.3.3 Surfaces
- **Road:** photo asphalt with world-space texture coordinates, so it doesn't stretch on curves.
  - Existing lane markings stay, drawn as slightly glossy paint.
  - On the three synthetic circuits (Oval, Serpentine, Figure Eight), **red-and-white kerbs** run along the inside of corners (my call).
- **Pavements:** a 3 m (30-unit) concrete pavement with a small kerb runs along roads on maps that have buildings (my call).
- **Grass:** a photo texture with large-scale colour variation, so the repeat doesn't show.
- **Buildings:** photo facades scaled so one floor is about 3 m, plus a roof texture.
  - Colour is varied per building, so streets don't look cloned.
  - Windows light up at sunset. How is left to the builder; for example, a code-made window mask.
- **Trees:** still code-built and instanced, with better shapes, leaf colour variation and a few variants, within the current per-level tree limits.

#### 5.3.4 Cars (original, built in code)
- **Three body styles:** a low coupe, a hot hatch and a wide GT, all the size the physics uses (50 × 30 units).
- **Shared parts:**
  - Paint: clearcoat (`MeshPhysicalMaterial`) in the car's colour.
  - Windows: dark glass.
  - Lights: glowing headlights.
  - Wheels: tyres and rims that **spin with speed** and **turn with steering** (today's simple wheels already do both).
- **Brake lights** glow while the driver brakes. This exists today: the race session copies each car's brake input to the car for the renderer (`src/game/session.js`), with no effect on the simulation. It is kept.
- **Boost:** an exhaust flame and a brighter glow, plus a stronger speed effect (5.3.5). The shield and ghost looks stay recognisable.
- **Body style:** each car gets one, chosen from its slot number, so AI cars look varied.
- **No logos, grilles or shapes from real brands.**

#### 5.3.5 Sense of speed and effects (Medium and High)
- **Bloom:** a soft glow on lights, kerbs and the sky (half-resolution, for speed).
- **Speed effect:** a radial blur and streaks toward the screen edges that grow with speed. They are stronger while boosting.
- **Field-of-view kick:** the camera widens slightly at high speed and on boost. This exists today (`src/render/view3d.js`) and is kept.
- **No forced camera shake.**
- **Setting:** "Speed effects: On/Off", off by default when the system asks for reduced motion (my call).
- **Anti-aliasing:** SMAA on High, FXAA on Medium (left to the builder if another gives the same result for less cost).
- **High only:** skid marks on hard cornering and sparks on wall hits. These are optional; the builder may drop them if the budget in section 6 is missed.

#### 5.3.6 Quality levels

| Level | What it includes |
|---|---|
| **Low** | Today's look and cost: code-made textures, no shadows, no effects. Still gets the new cars (simplified) and the wider roads. Used on phones and when the art files are missing. |
| **Medium** | Art files at 1k, the 2k sky photo (lighting and background), 1k shadows, bloom, the speed effect, FXAA, pixel ratio up to 1.25. |
| **High** | As Medium, plus 2k shadows, SMAA, more trees, skid marks and sparks, pixel ratio up to 2. |
| **Auto (new default)** | Starts on Medium on a desktop and Low on a touch-first device. While racing, if the average frame time over 3 seconds is above about 22 ms (below about 45 fps), it takes **one step down the ladder below**, then waits another 3 seconds before judging again. It never steps up during a race. The step it ends on is **saved on the device** and used for the next race, so a slow PC doesn't stutter at the start of every race. Each step down shows a small notice, e.g. "Graphics lowered for smoother play". |

**Auto's ladder (my call).** It gives up the effects before the realism. The photo materials and sky lighting cost little per frame, so they are kept until the last step:
1. Render at a lower resolution (down to 0.75 of the pixel ratio).
2. Speed effect off.
3. Bloom off.
4. Shadows off.
5. Low.

- **Where the options live:** in the Graphics group of the race set-up screen, next to today's View and Quality options. Moving them to Settings would break the existing tests and flow for no gain (my call, 2026-12-27). The options are Quality (Auto, Low, Medium, High), Sky (Day, Sunset) and Speed effects (On, Off).
- **Step 5 of Auto's ladder (Low)** swaps every material, so it can't be applied mid-race. It is saved and takes effect from the next race. Steps 1–4 apply at once (my call, 2026-12-27).
- **Mirror AR:** no sky, fog or bloom; the transparent background is kept; cars and road use the new materials.
- **Split screen:** both views share one set of effects. The speed effect is turned off in split screen, because it is per view and doubles the cost (my call).

#### 5.3.7 Code layout
`src/render/view3d.js` is already about 600 lines. The builder may split it, for example into:
- scene and lighting;
- materials and assets;
- car models;
- effects;
- quality.

The renderer keeps its current job: it reads the race state each frame and never writes to it.

## 6. Performance budget

**Baseline first.** Before any graphics work, measure today's game on the owner's PC with the hardware GPU (not the software renderer the smoke tests use), with hand tracking running, at Low, Medium and High:
- frames per second;
- hand-tracking frames per second.

That baseline goes into [../running-and-testing.md](../running-and-testing.md).

| Target after the work | Value |
|---|---|
| Low | no slower than today's Low |
| Medium, or the step of Auto's ladder this PC settles on | at least 45 fps average in a 6-car race on City Circuit |
| Where Auto settles on this PC | **above Low** (step 4 or better), so the owner sees the new look by default |
| Hand-tracking rate at Medium | no more than 10% below the baseline |
| High | no target on this PC: it is meant for stronger graphics cards |
| Art download | ≤ 40 MB, once, at `npm run vendor` |
| First race start after the menu has loaded the art | no slower than today by more than 1 s |

Hand tracking runs on the same main thread as the 3D view, and on the same GPU (`src/input/hands/handTracker.js` tries the GPU first). Both compete for the same time on every frame. That is why the tracking rate is a target of its own.

**If this PC can't keep up (my call):** hand tracking comes first, then smoothness, then looks. If even step 4 of Auto's ladder misses the targets on this PC with tracking on, the builder stops and reports the measured numbers to the owner before going further. Choosing between "realistic but less smooth" and "smooth but plain" on the owner's own PC is the owner's decision.

If a measurement can't be made headless on the real GPU, the owner's play-test is the check, and the docs say so.

## 7. Verification

**Unit tests (`npm test`):**
- Every map still loads, has the new width, and is finished by every AI car.
- Auto quality takes one ladder step per slow 3-second window, never steps up mid-race, and the saved step is used next time. This is tested on the decision logic alone, with fake frame times.
- The simulation gives identical results with each renderer setting, i.e. the renderer changes nothing.

**Smoke tests (`npm run smoke`), new cases:**
- The menu's 3D scene runs and stops when the player leaves the menu: no frames are drawn after leaving.
- Every main-page screen fits 1280×720 without scrolling, and nothing overflows at 390×844 and 844×390.
- A race at Medium with the art files present loads them from our own server only. No other requests, no errors.
- A race with the art files missing falls back to the Low look, with no errors.
- Mirror AR still draws with a transparent background.
- Split screen still works.
- The existing 17 cases still pass.

**Measured on the owner's PC:** the section 6 targets.

**Screenshots:** dated screenshots of each screen and of a race at each level go into `docs/evidence/`.

**Owner play-test:** the owner tries it, including hand steering. Their words go in the JOURNEY.

## 8. Order of work

Each phase ends with tests, docs, and screenshots in a short progress note to the owner. Work then **carries on to the next phase without waiting** (my call). The owner can stop or redirect it at any time. The look is judged at the end, in the owner's play-test.

**Commits:** see section 11.
1. **Roads.** Rebuild the maps at the new widths and check them.
2. **Screens.** Shared style, menu (first with a static background), set-up, hand check, HUD, pause, results, settings, help.
3. **3D, part 1.**
   1. Measure the baseline (section 6).
   2. Build a quick prototype: the sky lighting and photo asphalt on City Circuit at Medium, measured with hand tracking on. **This happens before any car or effects work**, so a performance problem shows up early.
   3. Then the remaining surfaces, the cars, the quality levels with Auto's ladder and the fallback, and the menu's 3D scene.
4. **3D, part 2.** Effects (bloom, speed, field-of-view kick), sunset, High-only extras, performance measurements.

## 9. Records to update as work proceeds
- **[../decisions.md](../decisions.md):**
  - Add D-009: the owner's requests of 2026-12-27 and the choice of B.
  - Mark P-021 replaced.
  - Answer Q-13 (art direction).
  - Note in D-007 that part of the future goal is now current.
- **[../provenance.md](../provenance.md):** one entry per art file.
- **[../current/rendering-and-audio.md](../current/rendering-and-audio.md), [../current/maps-and-editor.md](../current/maps-and-editor.md), [../current/architecture.md](../current/architecture.md), [../running-and-testing.md](../running-and-testing.md):** update each as its part is built.
- **[../current/known-issues.md](../current/known-issues.md):** close KI-50 when the hand-check wording is fixed.
- **[../JOURNEY.md](../JOURNEY.md):** a dated entry per session, evidence only.

## 10. Left to the builder
- **Art:** which exact files to use (within CC0, the 40 MB budget and the list in 5.3.1), and the exact sunset sky.
- **Look:** exact colours beyond the two accents, spacing, animation timings.
- **Effects:** shader details, the blur and bloom strengths, which anti-aliasing method.
- **Cars:** their exact shapes.
- **Code:** file structure, including how to split `view3d.js`.
- **Speed display:** whether speed shows as km/h.

## 11. Open for the owner
- **Commits (asked 2026-12-27, not yet answered):** may each finished phase be committed **locally** on branch `hand-steering-build` (never pushed)? Commits would give a point to roll back to between phases. The work from 2026-12-26 and this design are not committed either. The unrelated Blender script `server/Untitled-1.py` is never committed.
  - **If no:** the work stays uncommitted. Before each phase a copy of the changes is saved as a patch file in a scratch folder outside the repository, so each phase can still be undone.
