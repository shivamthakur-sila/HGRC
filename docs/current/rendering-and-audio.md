# Current rendering and audio

> Status: describes the **new-app code as of 2026-12-29** on branch `hand-steering-build`, after the visual overhaul (D-009) and the speed and steering changes (D-011). It is pushed to the private repository (D-013), not yet to the public one (D-012). It was first written for the code of 2026-12-23 (parent commit `f8ca25b`). Line references point at the code as of 2026-12-29. Re-check them after any change: `npm run docs:check` catches anchors past the end of a file, not anchors that have shifted.
> **A realistic 3D look is built** (D-009 in [../decisions.md](../decisions.md), 2026-12-27 to 2026-12-28): CC0 photo materials, a sky photo for light, code-built original cars and screen effects. The older plan in [../blueprint/realistic-graphics.md](../blueprint/realistic-graphics.md) (D-007) went further; section 7 compares it with what exists now.
> **Provisional:** three.js as the engine (P-022) and mirror AR as the AR scope (P-008) were chosen without owner confirmation. D-009 (approved 2026-12-27, built 2026-12-27 to 2026-12-28) replaced the clean low-poly, code-made look (P-021) with photo materials and a photo sky above Low. With the photo art, the sky, the lighting, the road, the grass, pavements, kerbs, buildings and trees use them (2.1a). The cars are three original code-built styles (2.5), Auto quality steps down while racing (2.7), Medium and High add screen effects (2.7a), and High adds skid marks and sparks (2.7b). Barriers and the start gantry are still code-made, and Low keeps the old look. See [../decisions.md](../decisions.md).
> **Line links** were all checked against the code at the end of the overhaul (plan Task 18, 2026-12-28).
> The old Canvas 2D renderer is described in [../classic/rendering-and-audio.md](../classic/rendering-and-audio.md).

Contents: [1. Which view runs](#1-which-view-runs) · [2. The 3D view](#2-the-3d-view) · [3. The 2D view](#3-the-2d-view) · [4. Minimap](#4-minimap) · [5. HUD](#5-hud) · [6. Audio](#6-audio) · [7. Compared with the realistic-graphics plan](#7-compared-with-the-realistic-graphics-plan) · [8. What was verified](#8-what-was-verified) · [9. Changes from the classic renderer](#9-changes-from-the-classic-renderer)

## 1. Which view runs

The race set-up has a "Graphics" fold with "View" (3D or 2D top-down), "Quality" (Auto, Low, Medium, High), "Sky" (Day, Sunset) and "Speed effects" (On, Off) ([index.html:64-67](../../index.html#L64-L67)). They are saved in the settings; the defaults are 3D, Auto, Day, and speed effects on unless the system asks for reduced motion ([storage.js:7-11](../../src/game/storage.js#L7-L11)). `[CODE]`
- **What they do:** "Sky" chooses the sky photo and, with Sunset, the dusk look (2.1b, plan Task 16); it changes nothing at Low or in mirror AR, which have no photo. "Speed effects" turns the speed effect on or off (2.7a, plan Task 15). "Auto" steps down while racing since plan Task 13 (2.7). `[CODE]`

| Setting and condition | View used |
|---|---|
| 3D, and WebGL is available | `View3D` (three.js), [src/render/view3d.js](../../src/render/view3d.js) |
| 2D top-down | `View2D` (Canvas 2D), [src/render/view2d.js](../../src/render/view2d.js) |
| 3D, but no WebGL | `View2D`, with the notice "WebGL is not available: using the 2D view." |
| 3D, but loading or starting `View3D` throws | `View2D`, with the notice "The 3D view could not start: using the 2D view." |

This is decided in `GameSession.start` ([session.js:57-116](../../src/game/session.js#L57-L116)):
- Each race gets a fresh copy of the canvas, because a canvas keeps the first context type (2D or WebGL) it was given. After a failed WebGL attempt the canvas is replaced again ([session.js:60-63](../../src/game/session.js#L60-L63), [session.js:93-102](../../src/game/session.js#L93-L102)).
- `view3d.js` is loaded with a dynamic `import()`, so three.js is only fetched when the 3D view is used.

**Renderer interface.** Both views have `kind` (`'3d'` or `'2d'`), `render(race, views, alpha, dt)` and `dispose()`. `views` is a list of `{ carId, rect }`, one per local player. `alpha` blends each car between its previous and current position (`px`, `py`, `pa`), because the simulation runs in fixed 60 Hz steps and frames fall between them ([session.js:176-212](../../src/game/session.js#L176-L212)). The views read the race; they don't change it. `[CODE]` The game loop and simulation are in [architecture.md](architecture.md).

## 2. The 3D view

![3D race on City Circuit](../screenshots/2026-12-23_race-3d-city.png)

*3D view on City Circuit, headless Chrome 159 with SwiftShader (software WebGL), 1280×720, 2026-12-23, smoke test. The script doesn't set the quality, so it was the default Medium `[INFERRED]`. Barriers, buildings with window textures, low-poly trees with shadows, procedural cars, minimap at the bottom. Roads beyond the barriers are drawn but walled off. "Lap 1/2" is the map's own lap count (see [maps-and-editor.md](maps-and-editor.md#34-start-finish-laps-and-sprints) for how the lap choice is kept).* `[RUNTIME]`

### 2.1 Set-up
- **three.js 0.188.0**, served from `vendor/three/` (generated by `npm run vendor`, not committed). World `(x, y)` maps to three.js `(x, 0, y)`; a car's heading is its rotation about the Y axis ([view3d.js:1-4](../../src/render/view3d.js#L1-L4)). `[CODE]`
- **Renderer** ([view3d.js:86-92](../../src/render/view3d.js#L86-L92)): the canvas's own antialiasing only where the effects don't run (Low and AR; 2.7, 2.7a); an alpha channel only in AR; `powerPreference: 'high-performance'`; sRGB output; ACES filmic tone mapping at exposure 1.05 (0.9 at sunset, 2.1b).
- **Shadows** (Medium and High only): `PCFShadowMap` filtering ([view3d.js:93-96](../../src/render/view3d.js#L93-L96)). three.js 0.188 no longer has the soft variant: given `PCFSoftShadowMap` it switches to `PCFShadowMap` and logs a warning (`node_modules/three/build/three.module.js`, line 9350). `[CODE]`
- **Sky and fog** ([view3d.js:124-138](../../src/render/view3d.js#L124-L138)): in the code-made look a flat sky colour (`#9cc7ef`) as the background, and linear fog in the same colour from 35% of the level's fog distance to 100%; with the photo art, the sky photo and a horizon-coloured fog (2.1a). Neither is used in AR.
- **Lights** ([view3d.js:139-156](../../src/render/view3d.js#L139-L156)), in the code-made look (the photo look's values are in 2.1a and 2.1b):
  - A hemisphere light (sky `#dbeaff`, ground `#4c6b3c`, intensity 1.1).
  - A directional "sun" (`#fff3dd`, intensity 2.2) that casts shadows with a square shadow camera of ±900 units.
  - Before each view is drawn, the sun moves to stay above that view's car ([view3d.js:377-381](../../src/render/view3d.js#L377-L381); with the effects, [view3d.js:397-401](../../src/render/view3d.js#L397-L401)). Shadows therefore only exist within about 900 units of the followed car.
- No environment map or sky dome **in the code-made look**. With the photo art, the sky photo is the background and the environment light (2.1a). Above Low and outside AR, the effects add post-processing (2.7a), with or without the art. `[CODE]`
- The sky, fog and light values above are the code-made look's. The photo look changes them as 2.1a says.

### 2.1a Photo art (D-009, from 2026-12-27)
The CC0 photo files fetched by `npm run vendor` (sky photos and road, grass, pavement, wall and roof materials: [../provenance.md](../provenance.md)) are loaded by [src/render/art.js](../../src/render/art.js). `[CODE]`

**When the race uses them.** All of these must hold, otherwise the race uses the code-made look:
- the view is 3D, and the quality is Auto, Medium or High (Low keeps the code-made look and doesn't fetch the files) ([session.js:79-83](../../src/game/session.js#L79-L83));
- not mirror AR (AR has no sky and stays code-made) ([view3d.js:81-84](../../src/render/view3d.js#L81-L84));
- `vendor/assets/manifest.json` exists (`npm run vendor` writes it only when every file passed its SHA-256 check), and **every** file of the chosen sky loads. If any one fails, `loadArt` returns nothing and logs one warning, `HGRC art missing: <what failed>. Using the code-made look.` (for example `asphalt-nor_gl-1k.jpg did not load`): the race never mixes photo and code-made parts ([art.js](../../src/render/art.js)).

**Loading.** `GameSession.start` waits for `loadArt({ sky })` before it creates the 3D view ([session.js:83](../../src/game/session.js#L83)). `art.js` keeps each sky's set in memory, so the next race doesn't fetch again; only the chosen sky is fetched (a day race requests 20 files: the manifest, one sky, and three maps for each of the six materials). File names come from the manifest and must match `[a-z0-9_-]+.(hdr|jpg)`; everything is fetched from this server's `vendor/assets/`. The view never frees these textures, because the next race reuses them; it frees only the lighting it made from the sky and the scenery's own canvas textures ([view3d.js:483-500](../../src/render/view3d.js#L483-L500)).

**What changes with them** (lighting: [view3d.js:124-156](../../src/render/view3d.js#L124-L156); everything on the ground: [scenery.js](../../src/render/scenery.js), built by `buildScenery` from [view3d.js:161](../../src/render/view3d.js#L161)):

| | Code-made look | Photo look |
|---|---|---|
| Background | Flat `#9cc7ef` | The sky photo (Day: Kloofendal partly cloudy; Sunset: Belfast sunset), 2K HDR; the sunset photo is dimmed to 0.2 (2.1b) |
| Lighting | Hemisphere light 1.1 and the sun | Image-based lighting from the sky photo (a PMREM environment map) for every physically based material, hemisphere light cut to 0.35, and the sun: Day `#fff3dd` at 1.8, Sunset `#ffb070` at 1.26, low in the sky (2.1b) |
| Fog colour | The sky colour | A fixed horizon colour per sky: Day `#c3d5e4`, Sunset `#f4c292` |
| Road | Noise texture, one tile per 300 units | Photo asphalt with its normal and roughness maps, one tile per 3 m (30 units), in world coordinates |
| Grass | Noise texture, one tile per 600 units | Grass photo, one tile per 2 m, with a large-scale light and dark tint (seeded value noise, multiplied in through vertex colours) so the repeat doesn't show. The photo is mostly brown soil with sparse blades, so the tint also pulls it strongly towards green |
| Pavements | None | On maps with buildings: a 3 m concrete pavement along every road piece, with a lighter 30 cm kerbstone band at the road edge. Both are the road pieces again, wider, drawn just under the road, so junctions need no outline (2.2) |
| Kerbs | None | On circuits: red and white blocks (1 m each), 1.4 m wide, on the road along the inside edge of every corner that bends at least 1/900 per unit for at least 6 m |
| Building walls | Facade texture with painted windows, six tints | Painted plaster (65%) or red brick (35%), chosen per building, lightly tinted per building; real window panes in rows (one per 4 m bay per 3 m floor) of glass that mirrors the sky |
| Roofs | Flat, dark grey | Flat, roof-tile photo |
| Trees | Round low-poly crowns | Three crown shapes: round, cone and a two-blob cluster |
| Cars, barriers, start gantry | Code-made | Still code-made (cars: plan Task 12) |

**The set-up screen** shows "Photo graphics files are missing: run npm run vendor. Using the simple look." under Graphics when the manifest can't be loaded ([app.js:271-277](../../src/game/app.js#L271-L277)).

**Cost.** On this PC's Intel GPU, Medium with the photo look and no hand tracking runs at the screen's 60 fps. With hand tracking sharing the GPU it is slower than the code-made look and varies more; with shadows off it matches the code-made look (numbers: [running-and-testing.md section 4d](../running-and-testing.md)). Under SwiftShader software rendering, the first frame with the photo look takes 5–7 s (the lighting is prepared and the textures are uploaded on the CPU). `[RUNTIME]`

### 2.1b Sunset (plan Task 16, 2026-12-28)
With "Sky: Sunset" and the photo art (Medium and High, not mirror AR), the race gets a dusk look. Everything comes from one entry per sky in `SKY_LOOK` ([view3d.js:24-47](../../src/render/view3d.js#L24-L47)); the view keeps the chosen entry as `this.look` ([view3d.js:85](../../src/render/view3d.js#L85)). Without the photo (Low, mirror AR) the day entry is used whatever the setting, and `view.sky` still reports the setting. `[CODE]`

| | Day | Sunset |
|---|---|---|
| Sky photo as background (`scene.backgroundIntensity`) | 1 | 0.2 |
| Sky photo as light (`scene.environmentIntensity`) | 1 | 0.4 |
| Fog (horizon) colour | `#c3d5e4` | `#f4c292` |
| Sun colour and strength | `#fff3dd`, 1.8 | `#ffb070`, 1.26 (0.7 of day) |
| Where the sun is | where the day photo's sun is: azimuth 34.3°, 47.9° up | azimuth 36.8° (where the photo's sun is), 12° up |
| Exposure | 1.05 | 0.9 |
| Headlight glow | 1.2 | 3 |
| Lit windows | hidden | shown |

- **Why the photo is dimmed.** With the plan's exposure 0.9 alone, the first screenshots were washed out almost to white, with or without bloom. Measured on the two photos (a scratch script reading the `.hdr` files): the band 0–15° above the horizon, which is what the chase camera sees, averages 2.28 in the sunset photo against 0.47 in the day one; the whole sphere 1.08 against 0.69. So the sunset photo is drawn at 0.2 and lights the scene at 0.4, which leaves it darker than day, as dusk should be. The exposure stays 0.9, so the lit windows and headlights, which are not dimmed, stand out. `[RUNTIME]`
- **Fog colour.** The photo's own average colour 0–5° above the horizon, times 0.2, as sRGB: `#f4c292`. The same measurement on the day photo gives `#b1b6c7`, close to the day fog picked by eye earlier (`#c3d5e4`).
- **The sun's direction.** The design asks for the sun light to come from where the photo's sun is (5.3.2). Measured as the centre of each photo's brightest 0.05% of pixels, in three.js's convention (x = cos, z = sin): day azimuth 34.3°, 47.9° up; sunset azimuth 36.8°, 2.6° up. The day light uses that direction. The sunset light uses that azimuth but 12° up (`sunAt`, [view3d.js:24-32](../../src/render/view3d.js#L24-L32)), so the shadows stay short enough to see. The light sits 1,400 units from the car it follows, along that direction ([view3d.js:142](../../src/render/view3d.js#L142), [view3d.js:378](../../src/render/view3d.js#L378), [view3d.js:398](../../src/render/view3d.js#L398)). With the sun this low, the screenshots show no shadow acne, so the shadow bias is unchanged.
- **The day sun moved.** Before Task 16 the day light came from the opposite side (towards (-600, 1200, -400), 59° up), so day shadows now fall the other way and a little longer: [City Circuit by day](../evidence/2026-12-27-3d/race-day-city-circuit.png), [Oval Raceway by day](../evidence/2026-12-27-3d/race-day-oval-raceway.png). Everything else about the day look is unchanged.
- **Lit windows:** `scenery.litWindows` is shown when the look asks for it ([view3d.js:162](../../src/render/view3d.js#L162)). **Headlights:** passed to `makeCarModel` ([view3d.js:273](../../src/render/view3d.js#L273)). **Photo dimming:** [view3d.js:132-133](../../src/render/view3d.js#L132-L133). **Exposure:** [view3d.js:92](../../src/render/view3d.js#L92).
- **The menu's 3D scene always uses the day sky** (2.6a): it loads the day photo whatever the setting ([app.js:90-92](../../src/game/app.js#L90-L92)).
- **Pictures** (real GPU, Medium, 1280×720, about 2.5 s after the start): [City Circuit at sunset](../evidence/2026-12-27-3d/race-sunset-city-circuit.png), [Oval Raceway at sunset](../evidence/2026-12-27-3d/race-sunset-oval-raceway.png). `[RUNTIME]`

### 2.2 What is in the scene

| Object | How it's built | Source |
|---|---|---|
| Ground | One square plane centred on the map, reaching at least 6,000 units past its edges; code-made grass texture repeated every 600 units, or the grass photo (2.1a) on an 80 × 80 grid that carries the tint. Not in AR. | [scenery.js:68-110](../../src/render/scenery.js#L68-L110) |
| Roads | **Every** road piece of the map, merged into one mesh: each rounded piece is a triangle fan at height 0.6. Asphalt texture with world-space coordinates (code-made: one tile per 300 units; photo: one per 30 units, 2.1a), so overlapping pieces at junctions look seamless. | [scenery.js:112-126](../../src/render/scenery.js#L112-L126) |
| Pavements and kerbstones (photo look only, maps with buildings) | Every road piece again, 60 units wider (pavement, height 0.2) and 6 units wider (kerbstones, height 0.4, the same concrete brightened), under the road at 0.6. Only the parts that stick out from under the road show. Not in AR. | [scenery.js:128-140](../../src/render/scenery.js#L128-L140) |
| Corner kerbs (photo look only, circuits) | One mesh of strips at height 0.8 along the inside edge of each `kerbSpans` range ([sceneryGeometry.js:18-60](../../src/render/sceneryGeometry.js#L18-L60)). The track's `curv` is unsigned, so the inside of a corner comes from the racing line's turn direction. | [scenery.js:142-189](../../src/render/scenery.js#L142-L189) |
| Centre dashes | 30-unit white dashes every 70 units, 4.4 wide, on every graph segment longer than 60 (not just the route). One mesh. | [view3d.js:164-175](../../src/render/view3d.js#L164-L175) |
| Barriers | The track walls (route only) as 12-unit-high strips with a red and white stripe every 60 units. Double-sided. | [view3d.js:177-191](../../src/render/view3d.js#L177-L191) |
| Start and finish | A checkered strip across the road (one on circuits; start and finish on sprints), plus a gantry with two posts, a beam and a red banner (not in AR) | [view3d.js:193-213](../../src/render/view3d.js#L193-L213), [view3d.js:549-568](../../src/render/view3d.js#L549-L568) |
| Building walls | Vertical quads on every footprint edge, 0.9 × the building's height. Code-made: one merged mesh with the facade texture (one tile per 64 × 48 units), tinted per building from a 6-colour palette with a fixed seed. Photo: one mesh each for plaster and brick walls, in world units, with a light tint per building. Not in AR. | [scenery.js:302-358](../../src/render/scenery.js#L302-L358) (code-made), [scenery.js:191-299](../../src/render/scenery.js#L191-L299) (photo) |
| Windows (photo look only) | `windowGrid` ([sceneryGeometry.js:69-82](../../src/render/sceneryGeometry.js#L69-L82)) per wall: a pane per 40-unit bay per 30-unit floor, 0.6 units in front of the wall, facing out. One glass mesh (metal-like, roughness 0.05, so it mirrors the sky). About 1 in 4 panes also has a warm lit copy 0.9 units out, in a separate mesh (`scenery.litWindows`) that is hidden by day and shown at sunset (2.1b). | [scenery.js:231-271](../../src/render/scenery.js#L231-L271) |
| Roofs | Flat caps at wall height, fanned from the footprint centre: dark grey, or the roof-tile photo in world units. No pitched roofs. | [scenery.js:273-298](../../src/render/scenery.js#L273-L298) |
| Trees | 6-sided trunks and flat-shaded crowns, instanced. Each tree gets a seeded size (0.8–1.3×), rotation and shade of green. Code-made: round crowns (subdivided icosahedrons). Photo: round, cone and two-blob crowns, about a third each, darker to suit the brighter sky light. Only the first `treeLimit` trees in the map file are drawn. Not in AR. | [scenery.js:360-409](../../src/render/scenery.js#L360-L409) |
| Cars | One code-built model per car, made on first sight, in one of three styles (2.5) | [view3d.js:269-280](../../src/render/view3d.js#L269-L280) |
| Pickups | 20-unit translucent cyan boxes that bob and spin; hidden while waiting to respawn | [view3d.js:215-218](../../src/render/view3d.js#L215-L218), [view3d.js:351-362](../../src/render/view3d.js#L351-L362) |

**Not drawn in 3D:** road markings and traffic lights (the 3D view is not given them, [session.js:85](../../src/game/session.js#L85)); below High, skid marks and sparks (2.7b); in the code-made look also pavements and kerbs. `[CODE]`

### 2.3 Procedural textures
Apart from the photo art (2.1a), there are no image files. Every other texture is drawn on a small canvas when the race starts (grass, asphalt and facade: [scenery.js:506-552](../../src/render/scenery.js#L506-L552); kerb stripes: [scenery.js:178-186](../../src/render/scenery.js#L178-L186)). `[CODE]`

| Texture | Size | Content |
|---|---|---|
| Grass, asphalt | 256 × 256 | Seeded per-pixel noise around a base colour, plus 40 faint light and dark blotches (`noiseTexture`) |
| Facade | 128 × 128 | White tile with 2 × 2 windows: about 1 in 4 lit (warm yellow), the rest blue-grey, each with a highlight strip and a sill. Tinted by the building colour. |
| Barrier stripes | 64 × 8 | Half red, half white |
| Checker | 64 × 16 | 8 × 2 black and white squares, nearest-pixel filtering |

All are sRGB `CanvasTexture`s with repeat wrapping and anisotropic filtering up to 8 ([view3d.js:111-118](../../src/render/view3d.js#L111-L118)).

### 2.4 Geometry helpers and the `upTri` winding helper
- **`upTri(ax, az, bx, bz, cx, cz)`** ([sceneryGeometry.js:84-89](../../src/render/sceneryGeometry.js#L84-L89), moved there from view3d.js on 2026-12-27) orders the corners of a flat triangle so that its face points up (+Y). It computes the Y part of the cross product (b − a) × (c − a) and swaps b and c when it is negative.
  - Road pieces, roofs and dashes come from 2D polygons whose winding isn't fixed, and mapping world `y` to three.js `z` mirrors the plane. Without this, some triangles would face down and be culled or lit wrongly. `[INFERRED]` reason; the code comment only says what it does.
- **`fanGeometry(polys, height, uvScale)`** ([scenery.js:457-479](../../src/render/scenery.js#L457-L479)): a triangle fan from each polygon's centre, with world-space texture coordinates and normals pointing straight up. Correct only for convex shapes; road pieces are convex.
- **`quadAlong` and `flatQuads`** ([view3d.js:512-531](../../src/render/view3d.js#L512-L531)): flat rectangles along a line (the dashes).
- **`wallGeometry(segments, height, stripeLen)`** ([view3d.js:533-547](../../src/render/view3d.js#L533-L547)): one vertical quad per wall segment. The material is double-sided, so winding doesn't matter here.

### 2.5 Car models
`makeCarModel(color, { style, ghost, detail, headlights })` in [cars.js](../../src/render/cars.js) ([cars.js:60-136](../../src/render/cars.js#L60-L136)), since plan Task 12 (2026-12-27). **Every car is modelled**, unlike the classic game. `[CODE]`
- **Three original styles** ([cars.js:30-52](../../src/render/cars.js#L30-L52)): `coupe`, `hatch` (taller, with a longer roof) and `gt` (lower, with a rear wing). A car's style is its place in the race's car list, modulo 3 (`carStyleFor`, [cars.js:18](../../src/render/cars.js#L18)): player 1 is a coupe, the first opponent a hatch, the second a GT, and so on. No badges and no grille pattern, so no car reads as a real brand (pictures: [cars-lineup.png](../evidence/2026-12-27-3d/cars-lineup.png), [cars-coupe.png](../evidence/2026-12-27-3d/cars-coupe.png), [cars-hatch.png](../evidence/2026-12-27-3d/cars-hatch.png), [cars-gt.png](../evidence/2026-12-27-3d/cars-gt.png), [cars-gt-rear.png](../evidence/2026-12-27-3d/cars-gt-rear.png)).
- **Body:** each style's side profile, with both wheel arches cut out, extruded across the car's width with a rounded 1.2-unit bevel ([cars.js:138-167](../../src/render/cars.js#L138-L167)). It is the group's first child. Size from `CAR` (30 wide, 50 long, [car.js:7-8](../../src/sim/car.js#L7-L8)): the bodies measure 49.5–50.3 long and 30 wide.
- **Paint:** at Medium and High a clear-coated metallic paint (`MeshPhysicalMaterial`: metalness 0.6, roughness 0.35, clear coat 1 with roughness 0.08); at Low a plain `MeshStandardMaterial` and fewer curve segments.
- **Other parts:** a dark glasshouse (roughness 0.05, metalness 0.9, so it mirrors the sky) with a painted roof panel; on the GT a dark wing on a post; four wheels on pivots, each a tyre (20 sides, 12 at Low) carrying a metal rim with 8 spokes in one merged geometry ([cars.js:169-178](../../src/render/cars.js#L169-L178)); two glowing headlights (glow 1.2, or 3 at sunset: the `headlights` option, [cars.js:111](../../src/render/cars.js#L111)) and two red tail lights placed at the ends of the profile.
- Extras: a flame cone behind the car while boosting, and a translucent bubble while a shield is active.
- That is 15 visible meshes per car, 17 for a GT (flame and bubble are usually hidden). Each car has its own materials, because fading one car (below) changes its materials.

Each frame ([view3d.js:317-349](../../src/render/view3d.js#L317-L349)):
- Position and heading are blended between the last two simulation steps.
- Wheels spin with speed; front wheel pivots turn with steering (0.45 × the steering value).
- Tail lights glow brighter while braking above speed 5.
- Ghost cars (time trial) are drawn at 35% opacity and cast no shadow. A car that has just respawned flickers between 55% and 85% opacity.

### 2.6 Chase camera
One perspective camera per followed car, near plane 2, far plane 20,000 ([view3d.js:415-443](../../src/render/view3d.js#L415-L443)). `[CODE]`
- It aims for a spot `150 + 0.08 × |speed|` units behind the car and `62 + 0.02 × |speed|` up, looking at a point 90 units ahead and 14 up.
- It moves towards that spot by `1 − e^(−7·dt)` per frame, and the look-at point 1.6 times as fast. This doesn't depend on frame rate (the classic camera moved a fixed 15% per frame).
- Field of view: 60° + min(14°, |speed| / 40) + 6° while boosting.
- A view with `orbit: true` (the menu's 3D scene) gets the orbit camera instead (2.6a).

### 2.6a The menu's 3D scene (plan Task 14, 2026-12-28)
In the 3D view, six AI cars race on Oval Raceway behind the menu, under a dark gradient that keeps the buttons readable. How the menu starts and stops it is in [architecture.md §4a](architecture.md#4a-the-menus-3d-scene-d-009-plan-task-14). `[CODE]`
- **The race:** [attract.js](../../src/game/attract.js) builds it with the game's own `buildRace`: mixed difficulty, no pickups, seed 1234, the next seed for each new race. It skips the countdown and runs at 60 steps a second. It only reads and steps its own race.
- **Quality:** the same as a race would get: Auto uses the saved step (Low at step 5, otherwise Medium), and the day photo art loads unless the quality is Low, whatever the Sky setting (2.1b). Speed effects are off.
- **Orbit camera** ([view3d.js:445-474](../../src/render/view3d.js#L445-L474)):
  - It circles the leader at radius 260 and height 90, at an angle of `0.12 × seconds`, looking at the car, with a 55° field of view.
  - When the lead changes, or a new race puts the car back on the grid, the centre glides to the new car instead of jumping (the offset shrinks by `e^(−2.5·t)`).
  - **Buildings:** Oval Raceway's buildings are 136–233 units tall and stand beside the road, so at radius 260 and height 90 the camera often ended up against a wall or behind one. Now a building wall between the car and the camera pulls the camera in front of it, to 40 units short of the wall and no closer than 110. The test looks at the current angle and 0.25 rad ahead (`rayClearance`, [sceneryGeometry.js:112-134](../../src/render/sceneryGeometry.js#L112-L134), unit-tested). The camera moves in quickly and back out slowly.
  - **Framing:** the view option `focus: { x: 0.72, y: 0.8 }` puts the leader low on the right with `setViewOffset`. Centred, it sat behind the mode cards.
  - Screenshots on the real GPU, Medium: [menu-3d.png](../evidence/2026-12-27-screens/menu-3d.png) and [menu-3d-later.png](../evidence/2026-12-27-screens/menu-3d-later.png).
- **Reduced motion:** with `prefers-reduced-motion: reduce` it draws one frame and stops.
- **Warm-up** ([view3d.js:236-267](../../src/render/view3d.js#L236-L267)): before the first frame, `warmUp(race, view)` does three things:
  - it makes the car models and starts compiling every material. With the effects (2.7a) the scene is drawn into a render target, where three.js uses other shader variants (no tone mapping, linear colour), so it compiles with that target set ([view3d.js:244-252](../../src/render/view3d.js#L244-L252)). Before the final review's fix (2026-12-28) it compiled the canvas variants, and the first frame compiled the scene's shaders again;
  - it uploads the scene's textures, one per task;
  - it waits for the shaders, which compile in the background where the browser offers `KHR_parallel_shader_compile`; without the extension it returns at once.
  - It stops early, without an error, once the view is disposed.
- **Measured** `[RUNTIME]`, 2026-12-28, the owner's Intel graphics (ANGLE Direct3D11), headless Chrome:
  - **Before the warm-up:** the first frame of a new scene took 1.0-2.7 s (later frames 8-46 ms), and each return to the menu froze the page for 1.4-1.9 s in one block.
  - **The parts at Medium:** building the view takes 0.2-0.5 s, and 18 photo textures of 1024² took 0.6-0.9 s together (25-66 ms each). Shader compiling was the rest.
  - **With the warm-up:** the longest block per return was 0.24-0.49 s, and the others were about 50-60 ms.
  - **Under SwiftShader (the smoke test):** a restart had blocked the page for about 17 s.
  - **After the effects (plan Task 15), until the final review's fix:** the warm-up compiled the canvas variants, so the first frame compiled 13 scene shaders again (smoke case "3D: warmUp compiles the scene shaders that the effects draw with"). Measured again on the real GPU, alternating between the two versions: with the fix, the longest block per return was 0.25–0.53 s; before it, 0.36–0.81 s, with spikes to 3.6 s in a busy moment ([evidence](../evidence/2026-12-28-menu-freeze-warmup-fix.json)). The first frame still compiles the effect passes, the shadow map and the sky background (15 programs). `[RUNTIME]`
- **Races don't use the warm-up yet.** Their first frame still compiles everything, behind the countdown ([known-issues.md](known-issues.md), KI-55).

### 2.7 Quality levels
`QUALITY` ([view3d.js:15-22](../../src/render/view3d.js#L15-L22)). These five values, whether the effects run (2.7a) and, on High, the skid marks and sparks (2.7b) are **everything** a level changes; `auto` is Medium under another name. `[CODE]`

| Setting | Low | Medium (and where Auto starts) | High |
|---|---|---|---|
| Pixel ratio cap | 0.75 | 1.25 | 2 |
| Shadows | Off | 1024 × 1024 shadow map | 2048 × 2048 shadow map |
| Antialiasing | Off | FXAA, after the effects (2.7a) | SMAA, after the effects |
| Bloom and the speed effect (2.7a) | Off | On | On |
| Fog ends at (starts at 35% of this) | 3,500 units | 6,000 | 9,000 |
| Trees drawn, at most | 250 | 1,500 | 5,000 |
| Skid marks and sparks (2.7b) | Off | Off | On |

- Pixel ratio is the smaller of the screen's `devicePixelRatio` and the cap, times Auto's resolution scale (1, or 0.75 from Auto's step 1) ([view3d.js:307-315](../../src/render/view3d.js#L307-L315)). Low draws below screen resolution even on a 1× display.
- Geometry, materials, textures, lights (apart from shadows), the far plane and the scene contents are the same at every level.
- The tree cap takes the first trees in the file, not the nearest. On the bundled maps only Low changes anything: the two city maps have 467 trees, so Low draws 250. The others have at most 155 (maps rebuilt with wider roads on 2026-12-27).

#### Auto (the default since 2026-12-27; it steps since plan Task 13, 2026-12-28)
- **Start** ([session.js:69-86](../../src/game/session.js#L69-L86)): the step saved on this device (`settings.autoStep`). The first time: Medium (step 0) on a desktop, Low (step 5) on a touch-first device (`pointer: coarse`). `[CODE]`
- **When it steps** ([autoQuality.js](../../src/render/autoQuality.js)): while racing and not paused, the session adds up the real time between frames ([session.js:181-192](../../src/game/session.js#L181-L192)). After every 3 s of frames, if the average frame took more than 22 ms (under about 45 fps) **not counting the time hand tracking spent on the page's main thread**, Auto takes one step down. Every hand tracker on the page adds its detection time to one total (`trackingTime`, [handTracker.js:7-8](../../src/input/hands/handTracker.js#L7-L8)); lowering the graphics can't make that part faster (owner decision D-010, 2026-12-28). Frames over 250 ms (a tab switch, a hitch) are left out; the countdown, the results and pausing start the window again. It never steps back up. `[CODE]`
- **What each step gives up** (`LADDER`, `stepSettings`; applied by `View3D.applyStep`, [view3d.js:282-305](../../src/render/view3d.js#L282-L305)):

| Step | Gives up | When |
|---|---|---|
| 1 | Resolution: 0.75 × the pixel ratio | At once |
| 2 | The speed effect (2.7a) | At once |
| 3 | Bloom (2.7a) | At once |
| 4 | Shadows: the sun stops casting, its shadow map is freed and every material is rebuilt without shadows | At once |
| 5 | Everything: Low, the code-made look | From the next race |

- Each step is saved at once and shown as a notice: "Graphics lowered for smoother play" (steps 1–4) or "Graphics will use Low from the next race" ([session.js:214-220](../../src/game/session.js#L214-L220)). `[CODE]`
- **The saved step is cleared when the player picks Auto again** in the set-up after another level ([app.js:308-312](../../src/game/app.js#L308-L312)). Auto then starts over from Medium, or Low on a touch-first device. This was added after the final review (2026-12-28): before it, a few slow moments, for example during a virus scan, could leave Auto on Low for good, and only "Delete saved settings, ghosts and custom maps" cleared the step. `[CODE]`
- **Settings saved before Auto existed** (no `autoStep` key) with Medium, the old default that every Start saved, load as Auto ([storage.js:46-52](../../src/game/storage.js#L46-L52)), because today's Medium is much heavier. A player who wants Medium picks it again. `[CODE]`
- A device that draws fewer than 4 frames a second never steps down, because every frame is over the 250 ms hitch limit (KI-54). That is also why Auto never steps in the smoke test under software rendering. `[CODE]` `[RUNTIME]`
- `?perfStep=N` in the page address (0–5, for `scripts/perf.mjs`) forces a step in every 3D race and turns the stepping off ([app.js:36-41](../../src/game/app.js#L36-L41)). `[CODE]`
- **On the owner's PC with hand tracking on** (2026-12-28): the tracker holds the frame rate near 20–34 fps whatever the graphics level. Before D-010, Auto counted that time and walked down to Low with no gain; since D-010 it stays on the full photo look (step 0, about 20–21 fps with the fake camera, close to the 22–24 fps Low gives). See [../running-and-testing.md §4d-3](../running-and-testing.md#4d-3-auto-quality-on-this-pc-2026-12-28-plan-task-13). Detection on the GPU may also wait for the graphics, so a little of the graphics' cost can hide inside the tracker's time. `[RUNTIME]`

### 2.7a Effects: bloom, the speed effect and anti-aliasing (plan Task 15, 2026-12-28)
[effects.js](../../src/render/effects.js) adds post-processing above Low. `[CODE]`
- **When:** at Medium and High, but never in mirror AR, which keeps its transparent background ([view3d.js:84-101](../../src/render/view3d.js#L84-L101)). Low and AR draw straight to the canvas as before. With the effects on, the canvas is made without multisampling, because it only receives the finished picture.
- **The passes, in order:**
  1. **The views:** every player's view is drawn into its own rectangle of one half-float render target (`MultiViewRenderPass`, [effects.js:17-49](../../src/render/effects.js#L17-L49)). The sun follows each view's car just before that view is drawn, as without effects.
  2. **Bloom:** three.js `UnrealBloomPass` at half resolution, with strength 0.35, radius 0.4 and threshold 0.85.
  3. **The speed effect** ([effects.js:51-87](../../src/render/effects.js#L51-L87)). It blurs the picture toward the centre with 8 taps, more the further from the centre. In the outer 30% it adds thin, flickering light streaks. At amount 0 it returns the picture untouched.
  4. **Output:** `OutputPass` applies the tone mapping (ACES) and the sRGB conversion.
  5. **Anti-aliasing:** FXAA at Medium, SMAA at High.
- **Tone mapping, a ruling:** the plan said to switch the renderer's tone mapping off while the effects run. In three.js 0.188, `OutputPass` takes its tone mapping from that same renderer setting, and three.js already skips tone mapping when it draws into a render target. So the setting stays at ACES, and the picture is tone-mapped exactly once, by `OutputPass`.
- **Speed amount** ([view3d.js:390-413](../../src/render/view3d.js#L390-L413)): taken from the player's car, `max(0, (|speed| / 420 − 0.5) × 2)`. It is 0 up to half the top speed and 1 at the top speed, × 1.5 while boosting, and capped at 1.
- **The speed effect is off:**
  - with the "Speed effects" setting off, or by default when the system asks for reduced motion;
  - in split screen;
  - on the menu's 3D scene;
  - from Auto's step 2.
- **Bloom is off** from Auto's step 3.
- **Size:** the render targets follow the canvas's real pixel size on every `resize()`, including a change of pixel ratio ([view3d.js:307-315](../../src/render/view3d.js#L307-L315); Review Focus #1).
- **Draw-call counts:** `renderer.info` now counts the whole frame, reset once per frame in `render()`: every view, the shadow map and the effects. Before, three.js reset it at every render call, which with the effects left only the last pass (the smoke test then read 1 draw call). `[CODE]`
- **Measured** `[RUNTIME]`, 2026-12-28 ([../evidence/2026-12-28-perf-effects.json](../evidence/2026-12-28-perf-effects.json)):
  - **Real Intel GPU, City Circuit, 5 AI:** Medium with the effects held the display rate, 59.9 fps, without hand tracking. With tracking on the fake camera, two races at the same settings gave 31.9 and 21.6 fps. That is the same spread as before the effects (20–34 fps, 2.7).
  - **At amount 0:** the same paused frame drawn with the speed pass on and off gave identical images.
  - **Smoke test (SwiftShader):** the "race in the 3D view" case counts 240 draw calls and 249,084 triangles per frame: the 224 and 249,068 of the scene and its shadow map, plus 16 full-screen passes.
- **Screenshots** near top speed on Oval Raceway, Medium, real GPU: [with the speed effect](../evidence/2026-12-27-3d/race-speed-on.png) at 146 km/h, and [without it](../evidence/2026-12-27-3d/race-speed-off.png) one frame later.
### 2.7b High only: skid marks and sparks (plan Task 17, 2026-12-28)
[fx.js](../../src/render/fx.js) adds two extras on High, never in mirror AR ([view3d.js:107-108](../../src/render/view3d.js#L107-L108)). Like the rest of the view, they only read the race. `[CODE]`
- **Skid marks** (`createSkids`, [fx.js:23-115](../../src/render/fx.js#L23-L115)):
  - A car leaves marks while its steering is past 0.6 either way and its speed is above 250 (the top speed is 420). Ghost cars leave none.
  - Each rear wheel draws a dark strip, 5 units wide, just above the road, a new piece every 10 units it travels. The first sliding frame draws a short piece behind each wheel.
  - The pieces sit in one ring of 400 in a single instanced mesh, so they cost one draw call. Each fades out over 6 s, in the shader.
  - Each frame the view hands it every car's drawn position, heading, steering and speed ([view3d.js:321-350](../../src/render/view3d.js#L321-L350)).
  - Limit: if a car's drawn position jumps while it is still sliding, one piece is drawn across the jump. A respawn stops the car, so only an online client's correction after a lag spike could do this. `[CODE]`
- **Sparks** (`createSparks`, [fx.js:117-195](../../src/render/fx.js#L117-L195)):
  - A pool of 256 glowing points, drawn additively in an orange bright enough for the bloom to catch.
  - A burst is 10 to 40 sparks, more for a harder hit. They fly out and up, fall, bounce low off the road and fade in 0.35–0.8 s. They use `Math.random`, which is fine because they are not part of the race.
- **Where the hits come from:** the race's `hit` events (a wall impact above 0.25). The session hands every race event to `view.onRaceEvent` ([session.js:269](../../src/game/session.js#L269)), which bursts sparks at that car's drawn position ([view3d.js:476-481](../../src/render/view3d.js#L476-L481)). An online client gets the events from the host, so it sees the sparks too. The 2D view has no `onRaceEvent`.
- **Pictures** (real GPU, High, Oval Raceway, steering hard into the wall at speed 322): [skid marks](../evidence/2026-12-27-3d/high-skids.png), [sparks](../evidence/2026-12-27-3d/high-sparks.png). In that drive 6 hits gave up to 45 sparks in the air and 38 mark pieces. `[RUNTIME]`

### 2.8 Split screen

![Split screen on Serpentine](../screenshots/2026-12-23_split-screen.png)

*Two keyboard players on Serpentine, 3D view, headless Chrome 159, 1280×720, 2026-12-23, smoke test. Side-by-side views, one HUD per view, the minimap at the top centre.* `[RUNTIME]`

- `splitRects` ([session.js:21-25](../../src/game/session.js#L21-L25)): side by side when the screen is at least 1.2 times as wide as it is tall, otherwise one above the other, with a 2-pixel gap.
- `View3D` draws the scene once per player into that player's rectangle, using `setViewport` and `setScissor` (the scissor test is on only with more than one view) and each player's own camera ([view3d.js:370-386](../../src/render/view3d.js#L370-L386); with the effects, `MultiViewRenderPass` does the same in one render target, 2.7a).
- The sun moves over each player's car before their view is drawn. three.js redraws the shadow map on every render call by default, so shadows are drawn twice per frame in split screen. `[CODE]`
- `View2D` clips each view to its rectangle on the same canvas.
- Mirror AR is not offered in split screen ([app.js:279](../../src/game/app.js#L279)).
- Until 2026-12-27, at 1280×720 the top-centre minimap covered the second player's name label (visible in the screenshot above). Since D-009 the minimap sits at the top right of the first player's view and the name labels are clear of it (section 5).

### 2.9 Mirror AR
Provisional (P-008: "option A, mirror AR"). It is **not** WebXR: the 3D scene isn't placed in the room, it is drawn over the camera picture.

![Mirror AR with the fake camera](../screenshots/2026-12-23_mirror-ar-hands-lost.png)

*Mirror AR on Oval Raceway, headless Chrome 159 with Chrome's fake camera (the green background is the fake video, stretched to cover the screen), 2026-12-23, smoke test. The road, barriers, start line and cars are drawn over the camera image. The fake video shows no hands, so the "Hands lost" pause dialog is on screen (see [controls.md](controls.md)).* `[RUNTIME]`

**When it is used** ([app.js:553](../../src/game/app.js#L553)): the "Mirror AR" box is ticked, the view is 3D, there is exactly one local player, that player steers with hands, and the hand tracker has a camera video. If any condition fails, the race runs without AR and without a notice. `[CODE]`

**How it works:**
- The tracker's `<video>` element is moved into `#ar-layer`, behind the race canvas, stretched to cover the screen and mirrored with CSS `scaleX(-1)` ([app.js:554-563](../../src/game/app.js#L554-L563), [app.css:65-67](../../styles/app.css#L65-L67), [index.html:98-102](../../index.html#L98-L102)).
- `View3D` is created with `ar: true`: a transparent canvas and clear colour; no sky, fog, ground, buildings, trees or gantries. Roads, dashes, barriers, start lines, cars and pickups are drawn.
- Hand landmarks are drawn each frame on `#ar-hands`, a canvas above the 3D view, without the video ([session.js:202](../../src/game/session.js#L202)). Its size is set from the window once, when the race starts, and isn't updated on resize. `[CODE]`
- The HUD's small hand preview is turned off in AR ([session.js:104](../../src/game/session.js#L104)).

Hand tracking itself is described in [controls.md](controls.md).

### 2.10 WebGL detection and fallback
- `webglAvailable()` tries a `webgl2` and then a `webgl` context on a throwaway canvas, and releases that context at once with `WEBGL_lose_context` ([view3d.js:49-59](../../src/render/view3d.js#L49-L59)). Browsers keep only about 16 contexts alive, and the menu checks each time it is shown (plan Task 14).
- If that fails, or `View3D` throws, the 2D view takes over (section 1).
- `dispose()` frees geometries, materials, textures and the renderer when a race ends, then calls `forceContextLoss()` to release the WebGL context ([view3d.js:483-500](../../src/render/view3d.js#L483-L500)). Each race makes a new context on a new canvas, so without that release old contexts would pile up until garbage collection. `[CODE]`

### 2.11 Cost
- `[RUNTIME]` City Circuit with 5 AI cars rendered with **about 175 draw calls and about 132,000 triangles** per frame, under SwiftShader software rendering, in headless Chrome. The quality level was the default (Medium) `[INFERRED]`.
- `[INFERRED]` where that comes from:
  - Draw calls are mostly car parts: 6 cars × 13 meshes, drawn again for the shadow map.
  - Triangles are mostly trees: 500 trees × about 104 triangles, drawn again for the shadow map. (Measured before 2026-12-27; since the rebuild the city maps have 467 trees, and the smoke run that day reported about 124,900 triangles.)
- Roads, dashes, barriers, building walls and roofs are each one merged mesh. That keeps draw calls low, but the camera's view-frustum culling can only skip a whole mesh, so the whole map's roads are always sent to the GPU. `[INFERRED]`
- With the photo look and the effects (plan Task 15, 2026-12-28), the smoke test's 3D race case counted **240 draw calls and 249,084 triangles** per whole frame under SwiftShader. `[RUNTIME]`
- **Frame rates on the owner's PC** (Intel integrated graphics), City Circuit with 5 AI cars `[RUNTIME]`:
  - With hand tracking off, every level runs at the screen's 60 fps.
  - With hand tracking on, every level runs at 27–31 fps, because detection runs on the page's main thread (KI-52).
  - Details: [../running-and-testing.md §4d-4](../running-and-testing.md#4d-4-final-measurements-2026-12-28-plan-task-18).
- Other GPUs and phones were **not measured** `[UNKNOWN]`.

## 3. The 2D view

`View2D` ([view2d.js](../../src/render/view2d.js)) is the top-down Canvas 2D view. It is used when the player chooses 2D and as the fallback when WebGL is missing. It keeps the classic look: grey roads, white lines, "fake 3D" buildings and trees. There are no textures, lighting or depth buffer. `[CODE]`

![2D view on Oval Raceway](../screenshots/2026-12-23_race-2d.png)

*2D view on Oval Raceway, keyboard player, headless Chrome 159, 1280×720, 2026-12-23, smoke test. The followed car has a white outline; a pickup box ("?") is on the track; red and white barriers; minimap at the bottom.* `[RUNTIME]`

**Camera** ([view2d.js:50-67](../../src/render/view2d.js#L50-L67)):
- Centred ahead of the car by up to 160 units (more when faster). The car sits at 62% of the view's height.
- Zoom 1.15 at rest, down to about 0.7 at top speed; views smaller than 600 pixels are scaled down further (to half at most).
- With "2D view turns with the car" (on by default, [index.html:136](../../index.html#L136)), the view rotates so the car points up, smoothed by `1 − e^(−6·dt)` per frame.
- Pixel ratio up to 2.

**Draw order** ([view2d.js:69-165](../../src/render/view2d.js#L69-L165)), only for objects near the view:
1. Grass, then road pieces.
2. White dashed centre lines on graph segments longer than 60.
3. Barriers: a white line with red dashes over it.
4. Checkered start line, and finish line on sprints.
5. Map markings (traffic lights stay dark, see [maps-and-editor.md](maps-and-editor.md#44-markings-and-traffic-lights)).
6. Pickups: rotating cyan squares with a "?".
7. Cars ([view2d.js:264-312](../../src/render/view2d.js#L264-L312)): shadow, wheels, body in the car's colour, windows, head and tail lights. Boost flame and shield ring. Ghosts at 40%, respawning cars at 60%.
8. Buildings and trees, farthest first.

**Fake 3D** ([math.js:127-132](../../src/core/math.js#L127-L132)): the tops of buildings and trees are pushed away from the view centre by `height × atan(distance / 300) / (π/2)`. Buildings get beige walls (drawn farthest first) and a flat red-brown roof ([view2d.js:324-346](../../src/render/view2d.js#L324-L346)). Trees are 4 stacked circles from dark to light green ([view2d.js:350-362](../../src/render/view2d.js#L350-L362)).

## 4. Minimap
`drawMinimap` ([view2d.js:201-235](../../src/render/view2d.js#L201-L235)) `[CODE]`:
- The track's centreline, scaled to fit, drawn about 0.6 road widths wide (at least 2 pixels).
- A yellow square at the start line.
- One dot per car in its colour. Local players' dots are bigger with a white ring; ghosts are half transparent.

Where and when:
- The minimap canvas is 220 × 160 pixels, shown at 180 × 130, 85% opaque, at the **top right** of the first view; in split screen 150 × 108 at the top right of the left (or top) view ([app.css:211-224](../../styles/app.css#L211-L224)). `Hud.layout()` sets its position from that view's rectangle ([hud.js:80-87](../../src/ui/hud.js#L80-L87); side by side it keeps 34 px from the middle so the pause button stays clear). Until 2026-12-27 it was at the bottom centre, over the road.
- It is redrawn every third frame ([session.js:198](../../src/game/session.js#L198)).
- With the 3D view, a separate `View2D` with an empty world exists only to draw the minimap ([session.js:103](../../src/game/session.js#L103)).

## 5. HUD
`Hud` ([src/ui/hud.js](../../src/ui/hud.js)) builds one HTML overlay per local player and places it over that player's view rectangle ([hud.js:75-88](../../src/ui/hud.js#L75-L88)). Styles: [app.css:174-226](../../styles/app.css#L174-L226). `[CODE]`

Layout since 2026-12-27 (D-009): race information at the top left, the minimap at the top right with the hand status and preview under it, speed at the bottom right, the item frame at the bottom left. The middle of the view stays clear for the road; the smoke test "HUD: minimap and panels stay off the road ahead" checks that no panel enters the middle 40% × 50% of a 1280×720 race. `[RUNTIME]` In split screen each half gets a smaller version ([screenshot](../evidence/2026-12-27-screens/split-hud.png)).

![Race HUD](../evidence/2026-12-27-screens/race-hud.png)

*Single player on Oval Raceway, 3D view, headless Chrome with SwiftShader, 1280×720, 2026-12-27, smoke test. The best lap was set by the test to show its line.* `[RUNTIME]`

| Element | Shows |
|---|---|
| Place | Position and the number of cars, for example "3/6" (ghosts not counted) |
| Lap | "Lap n/N" on circuits; percentage of the race distance on sprints; "Finished" |
| Time | Race time (or finishing time) as m:ss.hh |
| Best | "Best m:ss.hh" on its own line under the time, once a lap is done (hidden before) |
| Name | The player's name |
| Speed | km/h, computed as \|speed\| × 0.36 (10 units per metre), with a bar under it filled to \|speed\| ÷ the car's top speed (`CAR.maxSpeed`, passed in by the session), at most 100% |
| Item | The held item's icon and name in a framed box; an empty dashed frame marked "ITEM" when there is none |
| Big message | Countdown "3", "2", "1", then "GO!" (also for the first second of racing); "1st place" and so on when finished; "WRONG WAY" after more than 1 s the wrong way ([hud.js:127-147](../../src/ui/hud.js#L127-L147)). The countdown is drawn at 96 to 160 px depending on the window height |
| Short messages | Lap time, "Got … ! Pinch / Press item to use", "Shield blocked a flash", "Back on track", "FLASHED!" ([session.js:264-282](../../src/game/session.js#L264-L282)) |
| Effect line | BOOST, SHIELD or FLASHED! |
| Hand status | Only for hand-steered players: ✋ and the tracking quality, with a green, amber or red edge; "hands lost: show your hands" after a long loss |
| Hand preview | Small camera picture with the tracked hands, for hand players when the setting is on, not in AR |
| Flash white-out | A white layer whose opacity follows the Flash effect, updated every frame ([hud.js:110](../../src/ui/hud.js#L110)) |

- Text is rewritten at most every 66 ms, about 15 times a second ([hud.js:105-106](../../src/ui/hud.js#L105-L106)). The speed number and bar are built once and only their text and width change.
- There is no live leaderboard; the full results table appears after the race ([app.js:606-650](../../src/game/app.js#L606-L650)).
- In split screen the HUD container gets the `split` class, which makes every panel smaller ([hud.js:66](../../src/ui/hud.js#L66)).
- The pause button, the pause and "Hands lost" dialog and notices are part of `index.html` and `app.js`, not `Hud`.

## 6. Audio
[src/audio/sound.js](../../src/audio/sound.js) synthesises every sound with the Web Audio API. There are no sound files. `[CODE]`

### 6.1 The user-gesture unlock
- The app makes one `Sound` object ([app.js:58-61](../../src/game/app.js#L58-L61)). It creates the `AudioContext` on the first `pointerdown` or `keydown` anywhere on the page, and resumes it if the browser suspended it ([sound.js:11-22](../../src/audio/sound.js#L11-L22)).
- Until then every sound call does nothing. Starting a race takes a click or a key press, so audio should be unlocked before the countdown. `[INFERRED]`
- One context for the whole session, with a master gain set by the Volume setting (default 0.7; [app.js:941](../../src/game/app.js#L941)).

### 6.2 Sounds

| Sound | When | How it's made |
|---|---|---|
| Engine | Every frame, one per local car ([session.js:203-207](../../src/game/session.js#L203-L207)) | A sawtooth and a square wave an octave lower, through a low-pass filter. Pitch `45 + 70 × gear + 40 × r` Hz, where `r` = speed ÷ top speed (up to 1.4) and `gear` restarts at r = 0.35 and 0.7, so the pitch rises and drops like gear changes. Filter `400 + 900 × throttle + 600 × r` Hz. Volume `0.05 + 0.05 × throttle + 0.05 × r`, × 0.6 with two local players. ([sound.js:34-71](../../src/audio/sound.js#L34-L71)) |
| Countdown | Countdown step | Square wave 440 Hz, 0.18 s |
| Go | Race starts | Square wave 880 Hz, 0.45 s |
| Pickup | A local car takes a box | Triangle wave 660 Hz sliding up, 0.12 s |
| Boost | A local car uses boost | Filtered noise, 0.6 s |
| Shield | A local car uses a shield | Sine 330 Hz sliding up, 0.4 s |
| Flash | Any car uses Flash | Sawtooth 1800 Hz sliding down, 0.3 s; quieter when no local car is involved |
| Blocked | A local shield blocks a Flash | Triangle wave 520 Hz |
| Hit | A local car hits a wall hard (impact over 0.25, [race.js:93-94](../../src/sim/race.js#L93-L94)) | Noise burst 0.18 s, louder with the impact |
| Bump | Car-to-car contact involving a local car | Shorter noise burst |
| Lap | A local car completes a lap | Triangle wave 990 Hz |
| Finish | A local car finishes | Two square-wave notes, 784 Hz then 1047 Hz |
| Respawn | A local car is put back on the track | Sine 300 Hz sliding up |

Source: `event()` ([sound.js:125-165](../../src/audio/sound.js#L125-L165)), `tone()` and `noise()` ([sound.js:86-122](../../src/audio/sound.js#L86-L122)).
- "Local" means the event involves a car driven on this device ([session.js:265-268](../../src/game/session.js#L265-L268)). Online guests play the events the host forwards ([multiplayer.md](multiplayer.md)).
- The race emits a countdown event on its first step ("3") and whenever the number changes ("2", "1"), then the Go event ([race.js:65-75](../../src/sim/race.js#L65-L75)). So the countdown is three beeps and the Go tone. `[CODE]`
- Engines stop when the race ends ([session.js:368-377](../../src/game/session.js#L368-L377)).

**Not verified by ear** `[UNKNOWN]`. Headless test runs don't check audio, and nobody has listened to these sounds.

## 7. Compared with the realistic-graphics plan

The plan is [../blueprint/realistic-graphics.md](../blueprint/realistic-graphics.md).
- Since the visual overhaul (D-009, built 2026-12-27 to 2026-12-28), the 3D view uses CC0 photo materials, a sky photo for light, code-built original cars, bloom, a speed effect and anti-aliasing.
- Low, and any machine without the art files, keep the old clean low-poly look (formerly P-021).
- It is not a film-quality look: there are no detailed models, no compressed textures and no streaming. `[CODE]` for what exists.

| Plan item | What exists now | What doesn't |
|---|---|---|
| G0: separate the renderer from the simulation | Built (P-009). Views read the race state and draw it; the simulation runs in fixed steps and doesn't depend on them. | No separate per-frame snapshot object; views read the `Race` directly (`race.snapshot()` is for online play). |
| Quality levels Low / Medium / High, chosen automatically, Canvas 2D as Low | Three levels and Auto, the default (section 2.7). Auto starts at the step saved on the device: the first time, Medium on a desktop and Low on a touch-first device. It steps down when frames take too long, not counting hand-tracking time (D-010). | No GPU-tier detection. Canvas 2D is a separate "2D" view and the fallback, not the Low level. |
| The renderer never changes the race | By design: the views don't write race state. `[CODE]` | The plan's test (identical results at every quality level) doesn't exist `[UNKNOWN]`. Player input is read once per drawn frame, so a slower frame rate samples it less often. `[CODE]` |
| Engine | three.js 0.188.0 (P-022) | Babylon.js and PlayCanvas were not tried. |
| Textured roads with lane markings, sidewalks | Photo asphalt (code-made noise asphalt at Low), dashed centre lines, striped barriers; with the photo look, pavements, kerbstones and red-and-white corner kerbs (section 2.2) | Map markings in 3D |
| Buildings with facades and roofs | Photo plaster and brick walls with glass windows that mirror the sky and lit windows at sunset; photo roof tiles (code-made facade texture with 6 tints at Low) | Pitched roofs, varied architecture, detail |
| Trees as repeated models | Instanced low-poly trees in three crown shapes, seeded sizes and shades | Detailed models |
| Every car fully modelled | Yes: three original code-built styles with arches, metallic clear-coat paint, glass, spoked wheels that steer and spin, lights, boost and shield effects (section 2.5) | glTF models; interiors |
| Sun with shadow maps, sky or HDR map, fog | Sun and sky light, PCF shadow maps on Medium and High, fog; with the photo art (2.1a, 2026-12-27) an HDR sky photo as background and environment light, Day or Sunset | Since plan Task 16 the sunset has its own sun direction, lit windows and brighter headlights (2.1b); see the other rows |
| G2: physically based materials, tone mapping, antialiasing, bloom, particles | `MeshStandardMaterial` (physically based), ACES tone mapping; above Low, bloom and FXAA or SMAA (2.7a, plan Task 15); Low uses no anti-aliasing | Other particles (below High only the boost flame cone; High has skid marks and sparks, 2.7b) |
| G3: culling, level of detail, instancing, compressed textures, streaming | three.js per-object culling (coarse, section 2.11), instanced trees | Level of detail, compressed textures, streaming of large maps |
| G4: WebXR AR | Mirror AR instead (section 2.9, P-008) | WebXR |
| Asset licences in provenance | CC0 photo art (sky photos and materials) from Poly Haven since 2026-12-27, each file listed with its source and SHA-256 in [../provenance.md](../provenance.md); all models are still made in code. three.js is MIT-licensed. | |
| Test criteria (frame rate, load time, memory, screenshot comparison) | Headless screenshots and draw-call counts under SwiftShader (section 8); frame rate and race start time on the owner's real GPU (`scripts/perf.mjs`, [../running-and-testing.md §4d-4](../running-and-testing.md#4d-4-final-measurements-2026-12-28-plan-task-18)) | Memory; screenshot comparison; other GPUs and phones |

## 8. What was verified

`[RUNTIME]`, 2026-12-23, Windows 11, headless Chrome 159, Node 24. Procedure: [../running-and-testing.md](../running-and-testing.md).
- The 2D race rendered.
- The 3D race on City Circuit rendered, with about 175 draw calls and about 132,000 triangles under SwiftShader software rendering.
- Split screen rendered.
- Mirror AR showed the fake camera's video behind the transparent 3D view.
- The map editor test drive ran in the 3D view (see [maps-and-editor.md](maps-and-editor.md#10-tests-and-verification)).
- `npm test` passed 42 of 42 tests. None of them covers rendering or audio.

`[RUNTIME]`, 2026-12-27 (plan Task 10), smoke test under SwiftShader:
- A Medium 3D race loads the photo art from this server only (20 requests to `vendor/assets/`, none elsewhere), uses the sky as background and environment, and logs no errors. Screenshot `race-3d-art.png`.
- With every art file blocked, or only the asphalt normal map, the race uses the code-made look (no environment map), logs the "HGRC art missing" warning and no errors; the set-up screen shows the missing-files note.
- Drawing 30 frames while paused leaves the race state unchanged (the view doesn't write to the race).
- Frame rates on this PC's real GPU: [running-and-testing.md section 4d](../running-and-testing.md).

Not verified:
- Real GPUs other than this PC's Intel, and frame rates on players' hardware `[UNKNOWN]`. SwiftShader is a software renderer, so its speed says nothing about real devices.
- How each quality level looks or performs; only the default was captured `[UNKNOWN]`.
- Audio, by ear `[UNKNOWN]`.
- The WebGL-missing fallback, on a real browser without WebGL `[UNKNOWN]`.
- Mirror AR with a real webcam and real hands `[UNKNOWN]`.

## 9. Changes from the classic renderer
Issue numbers refer to [../classic/known-issues.md](../classic/known-issues.md). Open issues in the new app: [known-issues.md](known-issues.md).

| Classic | Now `[CODE]` |
|---|---|
| Canvas 2D with a hand-written projection; no depth sorting; only the player's car modelled; opponents are flat shadows (KI-20) | three.js with a depth buffer; every car modelled; the 2D view remains as an option and fallback |
| No road surface, markings, trees or lighting in the chase view | Textured roads, dashes, barriers, buildings with facades, trees, sun and shadows |
| Camera smoothing fixed per frame | Smoothing scaled by frame time |
| All leaderboard rows rewritten every frame (KI-21) | HUD text rewritten about 15 times a second; no live leaderboard |
| A new `AudioContext` for every beep and explosion; blocked by autoplay rules (KI-09) | One context, created on the first click or key press |
| `explode()` on every frame the player is damaged (KI-08) | A short noise burst per wall hit above an impact threshold |
