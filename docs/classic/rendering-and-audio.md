# Classic app: rendering and audio

> Status: what exists at commit `f8ca25b`. **Realistic graphics are a future goal** `[OWNER]`, planned in [../blueprint/realistic-graphics.md](../blueprint/realistic-graphics.md) `[PROPOSED]`. Nothing on this page is that.
> **Since 2026-12-23** this page describes the **classic app**, kept under `classic/` (file links point there; line numbers still match `f8ca25b`). The new app's version of this page: [../current/rendering-and-audio.md](../current/rendering-and-audio.md).

Everything is drawn with the browser's 2D canvas. There is no WebGL or 3D engine, and no textures, lighting or depth buffer. `[CODE]`

## 1. Fake-3D chase camera ([camera.js](../../classic/camera.js)): race, camera and phone pages

![Race page during the countdown](../screenshots/2026-12-22_race_countdown.png)

*race.html, headless Chrome, 2026-12-22, about 2 s after load (countdown showing "2").* `[RUNTIME]`

### How it works `[CODE]`
- **Camera placement** ([camera.js:2-30](../../classic/camera.js#L2-L30)):
  - 100 units behind the player and 40 units up (`z = −40`; negative z means up).
  - It follows the car's position and heading with smoothing (`t = 0.15` per frame, so it depends on frame rate).
- **View area:** a triangle from the camera out to ±45°, 1000 units deep, so a 90° field of view.
- **Projection** ([camera.js:55-66](../../classic/camera.js#L55-L66)): a basic perspective divide by distance along the viewing axis.
- **Clipping** ([camera.js:68-85](../../classic/camera.js#L68-L85)): polygons are cut to the view triangle using the polygon-splitting helper.
- **What gets drawn** ([camera.js:330-360](../../classic/camera.js#L330-L360)):

| Object | Representation |
|---|---|
| Route walls | Corridor border segments raised into 10-unit walls, translucent blue |
| Buildings | Footprints raised into 200-unit boxes, grey at 20% opacity; no roofs or textures |
| **Player car** | The only detailed model ([camera.js:107-266](../../classic/camera.js#L107-L266)): shaped body, cabin, and 4 wheels as 16-sided cylinders. Front wheels turn with steering; wheels spin with distance travelled (`fittness`). |
| Other cars | **Flat light-grey shadows on the ground only**. No 3D body. |
| Not drawn | Road surface, lane markings, other markings, trees, the off-route road network |

- **Draw order and fading** ([camera.js:362-379](../../classic/camera.js#L362-L379)):
  - Fixed order: shadows → buildings → player car → walls. **No depth sorting**, so near and far objects can overlap wrongly.
  - Each polygon's opacity is `(1 − distance/1000)²`, which looks like fog.
- **Cost:** all polygons are rebuilt every frame, which means a lot of short-lived objects.
- **Sky:** a CSS gradient behind the canvas (`#8cf` → white, [style.css:35-37](../../classic/style.css#L35-L37)).

This combination is what the owner calls the "skeletal simulation": see-through boxes, wire-like walls, one modelled car, and no ground, textures or light. `[OWNER]` (wording), `[RUNTIME]` (screenshots).

![Race page after holding the up arrow](../screenshots/2026-12-22_race_keyboard.png)

*race.html, about 4.7 s after GO with ↑ held. Leaderboard top-right, round minimap bottom-right.* `[RUNTIME]`

## 2. Top-down world view: sim page and editor

![Simulator page](../screenshots/2026-12-22_sim.png)

*sim.html after about 7 s. Left: top-down world with the red route border and the blue AI car. Right: network visualiser above the minimap. The two buttons in the middle column show mojibake (KI-19).* `[RUNTIME]`

`World.draw` ([world.js:324-368](../../classic/world/js/world.js#L324-L368)) draws, in order: `[CODE]`
1. Road shapes (light grey, thick outline).
2. Markings.
3. Dashed centre lines.
4. White road borders.
5. The **red route border** (if there is one).
6. All cars at 20% opacity, then the best or player car at full opacity.
7. Buildings and trees within 1000 units of the view centre, farthest first.
   - Buildings and trees use a **"fake 3D" lean** away from the view centre (`getFake3dPoint`, [world/js/math/utils.js:120-124](../../classic/world/js/math/utils.js#L120-L124)).
   - Buildings get white walls and a red gable roof ([building.js](../../classic/world/js/items/building.js)).
   - Trees are 7 stacked, slightly irregular green polygons ([tree.js](../../classic/world/js/items/tree.js)).

Cars in the top-down view are [car.png](../../classic/car.png) tinted with the car's colour by a mask ([car.js:29-44](../../classic/car.js#L29-L44), [car.js:174-197](../../classic/car.js#L174-L197)). `[CODE]`

The race page doesn't show this view: its canvas has height 0 and the `world.draw` call is commented out (see [architecture.md](architecture.md)). `[CODE]`

## 3. HUD and other canvases `[CODE]`
| Element | Where | Behaviour |
|---|---|---|
| Leaderboard `#statistics` | race pages, top-right, 50% opacity | One row per car, all rewritten every frame. "Me" on white, AI on black, 💀 when damaged, finish time `finishTime/60` s. Hidden on phone.html. |
| Countdown `#counter` | centre | 3, 2, 1, GO! |
| Minimap ([miniMap.js](../../classic/miniMap.js)) | race: round, bottom-right, rotated with the car. sim: under the visualiser. | Draws the route skeleton (race) or the whole graph (sim) at 0.1 scale, cars as grey dots, the player in the centre. Hidden on phone.html. |
| Network visualiser ([visualizer.js](../../classic/visualizer.js)) | sim, right panel | Layers, weights (yellow positive, blue negative, opacity = size), animated dashes, output labels ⬆⬅➡⬇ |
| Marker preview `#ironManCanvas` | camera.html, top-left | Mirrored webcam image, detected marker pixels, blue/red throttle circle |

## 4. Audio ([sound.js](../../classic/sound.js)) `[CODE]`
| Sound | Trigger | Synthesis |
|---|---|---|
| `beep(400)` ×3, `beep(700)` | countdown steps ([race.js:136-157](../../classic/race.js#L136-L157)) | Sine tone, 0.4 s fade in and out |
| `taDaa()` | player finishes ([race.js:129-131](../../classic/race.js#L129-L131)) | Sawtooth 400 Hz, then 600 Hz |
| `explode()` | **every** frame the player car is damaged ([car.js:68-70](../../classic/car.js#L68-L70)) | 10 random 100–300 Hz oscillators, 1 s |
| `Engine` | created at GO for the player ([race.js:152](../../classic/race.js#L152)) | 200 Hz oscillator wobbled by a 30 Hz modulator. Volume = speed fraction; pitch 100–300 Hz. |

- Each `beep()` and `explode()` creates a **new `AudioContext`** that is never closed. `[CODE]`
- `[RUNTIME]` Chrome blocked every sound with "The AudioContext was not allowed to start… after a user gesture". No user gesture happens before the countdown, so on a fresh page load the countdown beeps and engine can be silent until the browser allows audio. Behaviour in other browsers is `[UNKNOWN]` (KI-09).
- `[RUNTIME]` On phone.html the car drove straight into a wall and `explode()` fired at least 5 times in about 2.5 s: 50 oscillator-start warnings at 10 per call (KI-08).
