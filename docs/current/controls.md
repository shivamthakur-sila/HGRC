# Current controls

> Status: describes the **new-app code as of 2026-12-28** on branch `hand-steering-build`, after the visual overhaul (D-009). It is committed locally and not pushed. It was first written for the code of 2026-12-23 (parent commit `f8ca25b`). Line references point at the code as of 2026-12-28. Re-check them after any change: `npm run docs:check` catches anchors past the end of a file, not anchors that have shifted. The classic app's controls (keyboard, phone tilt, blue markers) are in [../classic/controls.md](../classic/controls.md). The plan the hand steering was built from is [../blueprint/hand-steering-design.md](../blueprint/hand-steering-design.md).
> Runtime evidence comes from 2026-12-23: Windows 11, headless Chrome 159 with Chrome's **fake camera** (a test pattern, **no real hands**), and Node 24. See [../running-and-testing.md](../running-and-testing.md) and [../evidence/2026-12-23-smoke.json](../evidence/2026-12-23-smoke.json).
> **Not verified at runtime:** steering with real hands, tilt or touch on a real phone, gamepads, and audio.

## Summary

| Control (value in the setup list) | Steering | Throttle / brake | Item | Reset | Verified how |
|---|---|---|---|---|---|
| Keyboard (`keyboard`) | ← / → or A / D, ramped | ↑ or W accelerates; ↓ or S brakes, then reverses | Space or Shift | R | `[RUNTIME]` moved the car in a 2D race (browser smoke test). Each key on its own: `[CODE]` only. |
| Hands, two-hand wheel (`hands`) | Tilt of the line between the two palms | Automatic; fists brake, held = reverse | Pinch | Automatic after 4 s stuck or wrong way | `[RUNTIME]` tracker loads and runs on the fake camera; hands-lost pause. Unit tests on synthetic hands. **Never tried with real hands.** |
| Hand, one hand (`hand-one`, `hand-left`, `hand-right`) | Tilt of the knuckle line | Automatic; fist brakes, held = reverse | Pinch | Automatic, as above | `[CODE]` plus unit tests on synthetic hands |
| Gamepad 1 / 2 (`gamepad0`, `gamepad1`) | Left stick or D-pad | RT or D-pad up; LT, B or D-pad down | A, X or RB | Y | `[CODE]` only. No gamepad was connected. |
| Phone tilt + touch (`tilt`) | Tilting the phone; ◀ / ▶ until tilt readings arrive | Automatic; BRAKE button | ITEM button | Automatic, as above | `[CODE]` only |
| Touch buttons (`touch`) | ◀ / ▶ buttons | Automatic; BRAKE button | ITEM button | Automatic, as above | `[CODE]` only |

The classic blue-marker control was **not ported** (P-002 in [../decisions.md](../decisions.md)). It still exists in the classic app under `/classic/`. `[CODE]`

The hand schemes, gestures, throttle modes and the items are **provisional** choices made while building without owner sign-off, and so is the choice of MediaPipe (no TF.js comparison was made). See [../decisions.md](../decisions.md) (P-001, P-015, P-017).

## 1. The input contract

Every control is an object with `kind`, `label`, `poll(now)` and `dispose()`. Hand inputs also have `calibrate()` and `itemHint`. `poll()` returns one plain object. `[CODE]`

| Field | Type and range | Meaning | Read by |
|---|---|---|---|
| `steer` | number, −1..1 | Positive steers **right** | [car.js:77](../../src/sim/car.js#L77) |
| `throttle` | number, 0..1 | Accelerate | [car.js:78](../../src/sim/car.js#L78) |
| `brake` | number, 0..1 | Brake while rolling forward; reverse once stopped (if allowed) | [car.js:79](../../src/sim/car.js#L79) |
| `action` | boolean | Use the held item. Only a false → true change counts. | [race.js:111-120](../../src/sim/race.js#L111-L120) |
| `respawn` | boolean | Put the car back on the track. Only a false → true change counts. | [race.js:200-206](../../src/sim/race.js#L200-L206) |
| `allowReverse` | optional boolean | `false` stops the brake from reversing. Missing means allowed. Of the local controls only hands set it. On the host, every remote player's input carries it, and a stale one sets it to `false` ([online.js:9](../../src/net/online.js#L9)). | [car.js:97](../../src/sim/car.js#L97) |
| `autoItem` | optional boolean | The race uses a held item at once, because this control has no item gesture. Hands set it in the `pinch` throttle mode. | [race.js:116-117](../../src/sim/race.js#L116-L117) |
| `autoRespawn` | optional boolean | The race resets the car after **4 s** stuck or going the wrong way, because this control has no reset button. Hands and touch always set it. | [race.js:202-206](../../src/sim/race.js#L202-L206) |
| `tracked` | boolean | The control is producing real input | Hands-lost resume, HUD, calibration screen |
| `quality`, `lostMs`, `lostLong` | hands only | `'good'`, `'fair'`, `'poor'` or `'lost'`; ms since hands were last seen; lost for more than 2 s | [hud.js:142-147](../../src/ui/hud.js#L142-L147), [session.js:142-154](../../src/game/session.js#L142-L154) |

How the inputs reach the cars `[CODE]`:
- `GameSession` polls each local input **once per animation frame** ([session.js:129-134](../../src/game/session.js#L129-L134)). It then runs every fixed 1/60 s step that is due, all with that same input. A frame runs at most 15 steps, and the frame time counted is capped at 0.25 s ([session.js:137-168](../../src/game/session.js#L137-L168)).
- `Race.step()` takes a map of car id → input. A missing input is `NEUTRAL_INPUT`: no steering, throttle, brake, item or reset ([race.js:8](../../src/sim/race.js#L8), [race.js:86](../../src/sim/race.js#L86)).
- `stepCar()` turns non-finite values into 0 and clamps every value to its range ([car.js:77-79](../../src/sim/car.js#L77-L79)). So a `NaN` from a control can't reach the physics (classic KI-02). The unit test "invalid input values are ignored" checks this.
- After a car finishes, its input is replaced by half its steering, no throttle, brake 0.25 and no reversing ([race.js:87](../../src/sim/race.js#L87)).
- Online, a client sends its input to the host. The encoding includes `allowReverse` and a 7th element carrying the `autoItem` and `autoRespawn` flags ([online.js:11-21](../../src/net/online.js#L11-L21)). See [multiplayer.md](multiplayer.md).

## 2. Choosing controls ([app.js](../../src/game/app.js))
- The setup screen has one select per player, filled from `CONTROLS` ([app.js:22-32](../../src/game/app.js#L22-L32)). There are 2 players in split screen and 1 otherwise. `[CODE]`
- The saved default is **hands (two-hand wheel) for player 1 and keyboard for player 2** ([storage.js:14](../../src/game/storage.js#L14)), as P-017 in [../decisions.md](../decisions.md) describes. `[CODE]`
- **Split screen with two camera players:** if both players pick any hand option, they become `hand-left` (player 1) and `hand-right` (player 2) ([app.js:323-324](../../src/game/app.js#L323-L324)). See [section 6.10](#610-two-players-on-one-camera). `[CODE]`
- `makeInputs()` builds the objects ([app.js:350-375](../../src/game/app.js#L350-L375)) `[CODE]`:
  - **Keyboard** gets the `any` layout with one player and `wasd` / `arrows` with two (whatever the other player uses).
  - **Hands** share one tracker. It is asked for `max(2, hands needed)` hands: a two-hand wheel needs 2, a one-hand player 1.
  - **Tilt** asks for motion permission first and falls back to touch buttons when it isn't granted.
- `prepareInputs()` ([app.js:383-480](../../src/game/app.js#L383-L480)) opens the camera when any hand input exists. `[CODE]`
  - Local races show the **hand steering check** screen first ([section 6.8](#68-calibration-and-the-hand-steering-check-screen)).
  - Online races skip it and calibrate during the countdown, with an on-screen notice ([app.js:548-554](../../src/game/app.js#L548-L554)).
- Esc or P opens the pause menu ([app.js:671-699](../../src/game/app.js#L671-L699)). It pauses a local race. In an online race it opens a menu for leaving and the race goes on. This isn't part of the input object. `[CODE]`

## 3. Keyboard ([keyboard.js](../../src/input/keyboard.js))

| Layout | Used for | Left | Right | Throttle | Brake / reverse | Item | Reset |
|---|---|---|---|---|---|---|---|
| `any` | one player | ← or A | → or D | ↑ or W | ↓ or S | Space, Left Shift, Right Shift | R |
| `wasd` | player 1 of 2 | A | D | W | S | Space | R |
| `arrows` | player 2 of 2 | ← | → | ↑ | ↓ | Enter, Numpad Enter, Right Shift | Backspace, Numpad 0 |

Source: [keyboard.js:5-33](../../src/input/keyboard.js#L5-L33). `[CODE]`

- **One shared key state** for all keyboard players ([keyboard.js:37-58](../../src/input/keyboard.js#L37-L58)). Two keyboard players no longer replace each other's listeners, as they did in the classic app (classic KI-04). `[CODE]`
  - Keys pressed while typing in an input, textarea, select or editable element are ignored.
  - All keys count as released when the window loses focus or the tab is hidden.
  - On the game screen, arrows, Space and Backspace don't scroll the page (`keyState.capture`, [app.js:65](../../src/game/app.js#L65)).
- **Ramped steering** ([keyboard.js:76-92](../../src/input/keyboard.js#L76-L92)): `steer` moves towards −1, 0 or +1 at a limited rate, so a short tap gives a small correction. `[CODE]`
  - 4.5 per second while turning further the same way (about 0.22 s from centre to full lock).
  - 9 per second when switching direction, and 8 per second back to centre on release.
  - The time step comes from the poll timestamps, clamped to 0–0.1 s.
- Throttle and brake are on/off (0 or 1). `tracked` is always `true`. There is no `autoRespawn`: keyboard players reset with their reset key. `[CODE]`
- `[RUNTIME]` 2026-12-23: in the browser smoke test, holding ↑ moved the car in a 2D race.

## 4. Gamepad ([gamepad.js](../../src/input/gamepad.js))

Uses the browser's standard gamepad mapping ([gamepad.js:17-35](../../src/input/gamepad.js#L17-L35)). `[CODE]`, not tested with a real gamepad.

| Input field | Gamepad control (standard button index) |
|---|---|
| `steer` | Left stick X (axis 0) with a 0.12 dead zone, rescaled so it still reaches ±1. D-pad left (14) / right (15) force −1 / +1. |
| `throttle` | Larger of RT (7) and D-pad up (12). RT is analogue. |
| `brake` | Largest of LT (6), D-pad down (13) and B (1) |
| `action` | A (0), X (2) or RB (5) pressed more than half way |
| `respawn` | Y (3) |

- A pad that is missing or disconnected gives a neutral input with `tracked: false`. `[CODE]`
- Player 1 can choose "Gamepad 1" or "Gamepad 2". The number is the browser's gamepad index. `[CODE]`

## 5. Phone tilt and touch buttons ([touch.js](../../src/input/touch.js))
- **Permission** ([touch.js:9-20](../../src/input/touch.js#L9-L20)): when `DeviceOrientationEvent.requestPermission` exists (iOS Safari), it is called. The call happens from the Start button's click handler, before anything else is awaited, so it runs inside the user's tap. `[CODE]` + `[INFERRED]`. That fixes the classic app's missing iOS permission request (classic KI-05). Not tested on a device.
  - Answers: `'granted'` or `'denied'`. If `DeviceOrientationEvent` doesn't exist, the answer is `'unsupported'`.
  - Anything other than `'granted'` makes it a touch-buttons input ([app.js:368-372](../../src/game/app.js#L368-L372)).
- **Buttons** ([touch.js:35-62](../../src/input/touch.js#L35-L62)) `[CODE]`:
  - ◀, ▶, BRAKE, ITEM and GAS are always created. They react to pointer down, up, cancel and leave.
  - The ◀ / ▶ buttons are hidden once the first tilt reading arrives: the pad gets the `has-tilt` class ([touch.js:72](../../src/input/touch.js#L72), [app.css:101](../../styles/app.css#L101)).
  - So on a browser that has the orientation API but no sensor (most desktops), the arrows stay visible and still steer. `[INFERRED]` from the code, not tested.
- **Tilt** ([touch.js:64-73](../../src/input/touch.js#L64-L73), [touch.js:85-96](../../src/input/touch.js#L85-L96)) `[CODE]`:
  - Listens for `deviceorientation`, not `devicemotion` as the classic app did.
  - The tilt value is `gamma` in portrait, `beta` in landscape (90°), and `−beta` in the other landscape (−90° or 270°).
  - Until a reading arrives, the arrows steer. After that, tilt replaces them.
  - **Neutral** = the tilt at the first poll after a reading arrives ([touch.js:89](../../src/input/touch.js#L89)). The session polls from its first frame, so that is normally the start of the countdown. "Race again" reuses the input and its neutral.
  - `steer = clamp((tilt − neutral) / 28°, −1, 1)`, with a 2° dead zone. There is no curve and no smoothing.
  - `calibrate()` ([touch.js:77-79](../../src/input/touch.js#L77-L79)) is not called by the app.
- **Throttle:** the app always creates the input with `autoGas: true`, so the car **accelerates unless BRAKE is held**, and GAS changes nothing. Holding BRAKE after stopping reverses, because the input has no `allowReverse`. `[CODE]`
- **Reset:** `respawn` is always `false`, but `autoRespawn: true` makes the race reset a car that is stuck or going the wrong way for 4 s. `tracked` is always `true`. `[CODE]`

## 6. Hand steering ([src/input/hands/](../../src/input/hands/handSteering.js))

All of this is **provisional** (P-001, P-017 in [../decisions.md](../decisions.md)) and has **not been tried with real hands**. Behaviour below is `[CODE]` unless tagged.

### 6.1 Pipeline
```
camera (getUserMedia, front camera, ideal 640x360)
  → HandTracker: MediaPipe Hand Landmarker, VIDEO mode, one detection per new video frame
  → { hands: [{ landmarks (21 points), score, label }], t }   shared by every hand player
  → HandSteering.update(), per player:
       pick the hands → raw angle and hand size → One Euro filters → calibration samples
       → steering curve → gestures (fist, pinch) → throttle mode → "held" input
  → HandSteering.output(now), at each session poll: ends calibration if due; lost-hands fail-safes
  → input contract (section 1) → Race at 60 Hz
```
Files:
- [handTracker.js](../../src/input/hands/handTracker.js): camera and model
- [handGeometry.js](../../src/input/hands/handGeometry.js): measurements on landmarks
- [oneEuro.js](../../src/input/hands/oneEuro.js): smoothing filter
- [handSteering.js](../../src/input/hands/handSteering.js): pure logic, no camera or DOM, so it can be tested
- [handInput.js](../../src/input/hands/handInput.js): glues one player's `HandSteering` to the shared tracker; draws the preview

### 6.2 Tracker ([handTracker.js](../../src/input/hands/handTracker.js))

| Item | Value | Source |
|---|---|---|
| Library | `@mediapipe/tasks-vision` **1.5.0**, copied to `vendor/mediapipe/` by `npm run vendor` and loaded from this server | [handTracker.js:5](../../src/input/hands/handTracker.js#L5), [handTracker.js:29-35](../../src/input/hands/handTracker.js#L29-L35) |
| Model | Hand Landmarker (full), float16, version 1, pinned by SHA-256 and served locally as `hand_landmarker.task` | [vendor.mjs:23-25](../../scripts/vendor.mjs#L23-L25) |
| Running mode | `VIDEO` (`detectForVideo(video, timestamp)`) | [handTracker.js:38](../../src/input/hands/handTracker.js#L38), [handTracker.js:111](../../src/input/hands/handTracker.js#L111) |
| `numHands` | `max(2, hands needed)`; 2 in every current setup | [app.js:351-354](../../src/game/app.js#L351-L354) |
| Confidence thresholds | detection 0.5, presence 0.5, tracking 0.5 | [handTracker.js:40-42](../../src/input/hands/handTracker.js#L40-L42) |
| Delegate | tries **GPU** first, then **CPU** if GPU creation throws | [handTracker.js:46-55](../../src/input/hands/handTracker.js#L46-L55) |
| GPU → CPU switch | Once only, at the 20th detected frame: if the **mean detection time of frames 6–20** is over **120 ms**, a CPU landmarker is created and replaces the GPU one. Frames 1–5 are left out as warm-up. If creating the CPU landmarker fails, GPU stays. | [handTracker.js:125-131](../../src/input/hands/handTracker.js#L125-L131), [handTracker.js:149-161](../../src/input/hands/handTracker.js#L149-L161) |
| Camera | `facingMode: 'user'`, ideal 640×360, no audio; waits up to 4 s for the first frame | [handTracker.js:60-88](../../src/input/hands/handTracker.js#L60-L88) |
| Frame loop | `requestAnimationFrame` (since 2026-12-27; before, `requestVideoFrameCallback`, which stalled on the GPU path, KI-51); detects only when the video time has changed | [handTracker.js:99-147](../../src/input/hands/handTracker.js#L99-L147) |

Notes:
- The frame counter belongs to the shared tracker and is never reset, so the GPU → CPU check runs once per page load. `[CODE]`
- The displayed detection time (`stats.detectMs`) starts at the first frame's time, then gives each new frame a weight of 0.1 ([handTracker.js:126](../../src/input/hands/handTracker.js#L126)). `[CODE]`
- Detection runs **on the main thread**, synchronously, inside the frame callback. A slow detection delays drawing and the simulation too. There is no Web Worker. `[CODE]` On the owner's PC (Intel GPU, headless Chrome) a GPU detection takes about 30 ms, the first one 9–15 s, and with tracking on the page runs at about 30 fps instead of 60 (KI-52, KI-53, [running-and-testing.md §4d](../running-and-testing.md#4d-performance-on-this-pc-2026-12-27-plan-task-8)). `[RUNTIME]`
- Camera errors become readable messages: permission denied, no camera found, camera in use, and no `getUserMedia` (not https or localhost) ([handTracker.js:61-74](../../src/input/hands/handTracker.js#L61-L74)). There's no `alert()` (classic KI-25). `[CODE]`
- `close()` stops the camera tracks, so the browser's camera light goes off ([handTracker.js:168-174](../../src/input/hands/handTracker.js#L168-L174)). `[CODE]` The app calls it ([app.js:664-668](../../src/game/app.js#L664-L668)) on:
  - "Back" or "Use keyboard instead" on the check screen;
  - Quit;
  - returning to the menu.
- **Privacy:** frames stay in memory ([handTracker.js:1-4](../../src/input/hands/handTracker.js#L1-L4)). The page's Content Security Policy allows network requests only to this server, which blocks MediaPipe's usage logger ([index.html:8](../../index.html#L8); P-024). See [architecture.md](architecture.md). `[CODE]`
- `[RUNTIME]` 2026-12-23, headless Chrome 159, fake camera ([first run](../evidence/2026-12-23-smoke-first-run.json), [later runs](../evidence/2026-12-23-smoke.json)):
  - **First run**, before the CPU fallback existed: hand tracking loaded under the page's CSP and ran on the **GPU** delegate at about **505–572 ms per frame**.
  - **Two later runs:** the GPU → CPU fallback **switched**. GPU took about **534–554 ms per frame**, then CPU about **257–279 ms**, which is **6–8 fps**.
  - Headless Chrome draws WebGL in software (SwiftShader, as the smoke test's 3D check notes), so none of this says how fast a real laptop is `[INFERRED]`. All of it is far from the blueprint's 50 ms target.

### 6.3 Landmark geometry ([handGeometry.js](../../src/input/hands/handGeometry.js))
MediaPipe gives 21 points per hand. x and y are fractions of the image, with x measured on the *unmirrored* camera image. `[CODE]`

| Measure | Definition | Source |
|---|---|---|
| Screen space | Mirrored like a selfie: `x' = (1 − x) × aspect`, `y' = y`. Multiplying by the aspect ratio makes angles true. | [handGeometry.js:26-28](../../src/input/hands/handGeometry.js#L26-L28) |
| Palm centre | Average of the wrist (0) and the index (5), middle (9) and little-finger (17) knuckles | [handGeometry.js:30-40](../../src/input/hands/handGeometry.js#L30-L40) |
| Hand size | Wrist to middle-finger knuckle. It grows as the hand comes closer to the camera. | [handGeometry.js:45-47](../../src/input/hands/handGeometry.js#L45-L47) |
| Curl | Share of the 4 fingers whose tip is closer to the wrist than 1.05 × that finger's middle joint (PIP) | [handGeometry.js:50-57](../../src/input/hands/handGeometry.js#L50-L57) |
| Pinch ratio | Thumb tip to index tip, divided by hand size | [handGeometry.js:64-66](../../src/input/hands/handGeometry.js#L64-L66) |
| Knuckle angle | Angle of the line from the index knuckle (5) to the little-finger knuckle (17) | [handGeometry.js:69-73](../../src/input/hands/handGeometry.js#L69-L73) |
| Valid hand | 21 or more points, every x and y finite. Invalid hands are dropped before anything else. | [handGeometry.js:82-84](../../src/input/hands/handGeometry.js#L82-L84) |

### 6.4 Two-hand wheel (default scheme)
Source: [handSteering.js:109-178](../../src/input/hands/handSteering.js#L109-L178). `[CODE]`
1. **Pick the hands:** from the valid hands, keep the **two largest**, then order them by screen x, so left and right come from screen position, not MediaPipe's handedness label. This is redone every frame; nothing follows a particular hand over time.
2. **Raw angle:** `θ = atan2(R.y − L.y, R.x − L.x)` between the two palm centres. This is the same maths as the classic marker steering, with palms in place of blue blobs.
3. **Smoothing:** θ is unwrapped relative to the previous filtered value, so it doesn't jump at ±180°. Then it goes through a One Euro filter.
4. **Neutral:** the calibrated angle (section 6.8), or 0 (hands level) before calibration.
5. **Map to steering,** with `d` = (filtered θ − neutral) in degrees:
   - `x = 0` when `|d| ≤ deadZone`
   - otherwise `x = sign(d) × (|d| − deadZone) / max(1, fullLock − deadZone)`
   - then `x = sign(x) × min(1, |x|)^curve`, negated if "Invert steering" is on

| Parameter | Default | Setting |
|---|---|---|
| Full lock | **45°** | "Steering at full lock", 20–70° |
| Dead zone | **3°** | "Dead zone", 0–10° |
| Curve exponent | **1.2** | none (fixed in [handSteering.js:13-22](../../src/input/hands/handSteering.js#L13-L22)) |
| Mirror | on | none |

With the defaults `[INFERRED]` (worked out from the formula):

| Wheel turned | 3° | 10° | 20° | 30° | 45° or more |
|---|---|---|---|---|---|
| `steer` | 0 | 0.12 | 0.34 | 0.59 | 1 |

The unit test checks 20° against `((20 − 3) / 42)^1.2` and −60° against −1. Turning the wheel clockwise as seen on screen steers right.

**One Euro filter** ([oneEuro.js](../../src/input/hands/oneEuro.js), from Casiez, Roussel and Vogel, CHI 2012) `[CODE]`:

| Filter | `minCutoff` | `beta` | `dCutoff` | Units |
|---|---|---|---|---|
| Angle | 2.0 Hz | 1.5 | 1 Hz | radians, time in seconds |
| Hand size | 1.0 Hz | 0.5 | 1 Hz | screen units, time in seconds |

Source: [handSteering.js:46-47](../../src/input/hands/handSteering.js#L46-L47). The gap between samples is capped at 1 s, and a non-finite sample returns the last value ([oneEuro.js:23-37](../../src/input/hands/oneEuro.js#L23-L37)). Only the push throttle mode uses the filtered size.

### 6.5 One-hand mode and the side filter
`[CODE]`, [handSteering.js:117-122](../../src/input/hands/handSteering.js#L117-L122), [handSteering.js:151-154](../../src/input/hands/handSteering.js#L151-L154), [handSteering.js:170](../../src/input/hands/handSteering.js#L170):
- **Pick the hand:** keep hands whose palm is on the chosen half of the *mirrored* picture, then take the largest.
  - `hand-left`: palm x < half the width. `hand-right`: palm x ≥ half. `hand-one`: either half.
- **Raw angle:** the knuckle-line angle (index to little finger).
- **Neutral:** the calibrated angle. Before calibration, 0 or ±180°, whichever is nearer, so either hand works.
- **Full lock** = `round(setting × 35 / 45)`: **35°** at the default 45° setting, 16° at 20°, 54° at 70° ([app.js:364-366](../../src/game/app.js#L364-L366)). Turning one hand is less comfortable than turning a wheel. Without a value, `HandSteering` itself uses 35° ([handSteering.js:45](../../src/input/hands/handSteering.js#L45)).
- Dead zone, invert, the 1.2 curve, the gestures and the throttle modes work as for the wheel, except that `pinch` throttle isn't offered (section 6.7).

### 6.6 Gestures
Source: [handSteering.js:180-213](../../src/input/hands/handSteering.js#L180-L213). The gestures are the **same for both schemes**. `[CODE]`
- **Fist:** curl ≥ 0.75 (at least 3 of 4 fingers curled) on **every** selected hand: both hands for the wheel, the one hand in one-hand mode.
  - It switches on after 2 frames in a row and off after 2 open frames in a row.
- **Pinch:** the smallest pinch ratio over the selected hands (so **either** hand counts) goes below **0.33**. It switches off above **0.45** (hysteresis).
  - A pinch can't start while all hands are fists, and making fists ends it.

| Gesture | Effect |
|---|---|
| Fist(s) | Brake 1. Once stopped, the car **reverses** while the fists are held. |
| Pinch | Use the item, in the `auto` and `push` throttle modes. In `pinch` mode the pinch is the throttle and items are used automatically (`autoItem`). |
| Open hand(s) | Throttle by mode (section 6.7) |

- **"Held = reverse"** comes from the car physics: brake on a stopped car reverses unless `allowReverse` is `false` ([car.js:94-100](../../src/sim/car.js#L94-L100)). With hands, `allowReverse` is `true` only while braking, from fists or from the push mode ([handSteering.js:201-213](../../src/input/hands/handSteering.js#L201-L213)).
- **Pickup message:** after a pickup, the HUD shows the input's `itemHint`: "Pinch to use", or "used automatically" in `pinch` mode ([handSteering.js:78-86](../../src/input/hands/handSteering.js#L78-L86), [handInput.js:18-20](../../src/input/hands/handInput.js#L18-L20)). Other controls show "Press item to use" ([session.js:266](../../src/game/session.js#L266)). `[CODE]`

### 6.7 Throttle modes
Set with Settings → "Throttle" (`auto`, `push`, `pinch`; default `auto`). Source: [handSteering.js:198-226](../../src/input/hands/handSteering.js#L198-L226). `[CODE]` All three are provisional (P-017 in [../decisions.md](../decisions.md)).

| Mode | Behaviour (fists always brake first) | Item |
|---|---|---|
| `auto` (default, blueprint option A) | Throttle 1 | Pinch |
| `push` (blueprint option B) | Compares the filtered hand size with a reference size (ratio *r*). *r* > 1.05: throttle `min(1, (r − 1.05) / 0.12)`, full at 1.17. *r* < 0.93: brake `min(1, (0.93 − r) / 0.12)`, full at 0.81, reverse allowed. In between: coast. | Pinch |
| `pinch` (blueprint option C), **two-hand wheel only** | Throttle = `clamp((0.6 − pinch ratio) / 0.35, 0, 1)`: none at 0.6, full at 0.25 | **Automatic**: `autoItem` makes the race use an item as soon as the car gets one ([race.js:116-117](../../src/sim/race.js#L116-L117)) |

- The app turns `pinch` into `auto` for one-hand inputs ([app.js:366](../../src/game/app.js#L366)). `[CODE]`
- **Push reference size:** the calibrated median. Before any calibration, it is the first hand size seen ([handSteering.js:167-168](../../src/input/hands/handSteering.js#L167-L168)), so push mode works without calibrating (unit test). `[CODE]`
- **Push-mode reverse needs brake above 0.25.** Reverse acceleration is 160 × brake against 40 drag, so a hand-size ratio below about 0.9 is needed. `[INFERRED]`

### 6.8 Calibration and the hand steering check screen
- **What is measured** ([handSteering.js:74-101](../../src/input/hands/handSteering.js#L74-L101), [handSteering.js:162-166](../../src/input/hands/handSteering.js#L162-L166)) `[CODE]`:
  - `startCalibration(t)` starts collecting the **raw** angle and hand size of every frame in which enough hands are seen.
  - Neutral angle = median of the angles, unwrapped around the first sample. Reference size = median of the sizes. A single outlier frame doesn't shift the median (unit test).
- **When it ends** (`#finishCalibration`):

| Condition | Result |
|---|---|
| At least **1000 ms** since the start and **3 or more** samples | Medians are used |
| At least **3000 ms** since the start and **1 or more** samples (a slow tracker) | Medians of what arrived are used |
| 3000 ms with **no** samples | Calibration is **cancelled**; the previous neutral stays (none = the default) |

  - The check also runs from `output()` ([handSteering.js:230](../../src/input/hands/handSteering.js#L230)), so calibration ends on time even when no hands are visible. A calibration can't stay open and finish mid-race. `[CODE]`
- **Check screen, local races** ([app.js:394-479](../../src/game/app.js#L394-L479), [index.html:88-117](../../index.html#L88-L117)) `[CODE]`:
  - It loads the tracker ("Loading hand tracking…", then "Hand tracking ready (GPU)" or "(CPU)"), opens the camera and starts tracking.
  - Each frame it draws the mirrored camera picture, the hand skeletons and the virtual wheel, and moves a steering bar.
  - Since 2026-12-27 (D-009, closes KI-50) the screen says: "Hold both hands up, open, as if resting them on a steering wheel. Turn them together to steer. Make two fists only when you want to brake." With one hand: "Hold one hand up, open, with your palm or the back of your hand to the camera. Tilt it to steer. Make a fist only when you want to brake."
  - A checklist ticks itself each frame ([checklist.js](../../src/input/hands/checklist.js), [app.js:462-463](../../src/game/app.js#L462-L463)):
    | Item | Ticked when |
    |---|---|
    | "Both hands seen" ("Your hand seen" with one hand) | every hand player is `tracked` |
    | "Hands level" ("Hand level") | seen, and every hand player's steering is under 0.3 either way |
    | "Hold still… calibrated" | the calibration has ended, just before the race starts |
  - **"Calibrate and race"** is enabled only while both of the first two items are ticked (before 2026-12-27: only while tracked). Clicking it starts calibration for every hand player and shows "Hold still… calibrating".
  - The race starts once no hand player is still calibrating: checked first after 1 s, then every 50 ms, giving up after 3.5 s ([app.js:426-444](../../src/game/app.js#L426-L444)). It then ticks the last item and starts the race 0.35 s later. Because of the 3 s rule above, that is normally 1–3 s. `[INFERRED]`
  - **"Use keyboard instead"** closes the camera and replaces every hand control with the keyboard ([app.js:419-425](../../src/game/app.js#L419-L425)). This is the blueprint's keyboard fallback.
  - **"Back"** releases the camera and returns to setup ([app.js:414-418](../../src/game/app.js#L414-L418)).
  - If loading or the camera fails, the error message appears in the status line and the race doesn't start.
- **Online races** have no check screen. `calibrateDuringCountdown()` starts calibration as the race view opens and shows "Hold your hands up, open and level: calibrating during the countdown." ([app.js:548-554](../../src/game/app.js#L548-L554), called at [app.js:803](../../src/game/app.js#L803) and [app.js:848](../../src/game/app.js#L848)). The 3 s countdown covers the 1–3 s a calibration takes. `[INFERRED]` If the hands aren't seen in that time, the calibration is cancelled and the default neutral is used. `[CODE]`
- "Race again" and "Restart" reuse the inputs and the earlier calibration. `[CODE]`
- `[RUNTIME]` 2026-12-23: the check screen rendered over the fake camera ([screenshot](../screenshots/2026-12-23_calibration-fake-camera.png)).
- The fake camera shows no hands, so the smoke test enables "Calibrate and race" through a test hook ([smoke.mjs:542-543](../../scripts/smoke.mjs#L542-L543)). `[CODE]`

### 6.9 When hands are lost
`HandSteering.output(now)` ([handSteering.js:229-240](../../src/input/hands/handSteering.js#L229-L240)) applies these rules, timed from the last frame that had **all** the hands the scheme needs. In two-hand mode, one hand alone counts as lost (unit test). `[CODE]`

| Time since last seen | Output | `tracked` | HUD badge |
|---|---|---|---|
| ≤ 150 ms | The last input, unchanged | true | "✋ good" / "fair" / "poor" |
| 150 ms – 2 s | Steering eases to centre: `steer × e^(−(lost − 150 ms) / 250 ms)` (37% at 400 ms, 11% at 700 ms). Throttle 0, brake 0, no item, so the car **coasts**. | false | "✋ hands lost" |
| > 2 s (`lostLong`) | Steering 0, **brake 1**, reverse **not** allowed | false | "✋ hands lost: show your hands" |
| Never seen | As "> 2 s" | false | as above |

- **Solo-race pause** ([session.js:142-154](../../src/game/session.js#L142-L154)) `[CODE]`:
  - In a local race with **one** player, while racing, and with "Pause a solo race when hands are lost" on (the default), `lostLong` pauses the simulation and shows "Hands lost / Show your hands to the camera to continue" ([app.js:537-541](../../src/game/app.js#L537-L541)).
  - The race resumes **by itself** on the first poll where the hands are `tracked` again.
  - Time trials pause the same way (one local player).
  - Split-screen and online races, and races with the setting off, don't pause. There the 2 s brake works as the blueprint's "auto-brake".
- **Automatic reset:** hand outputs always carry `autoRespawn: true`. So the race resets a hand player's car after 4 s stuck (below 15 units/s) or going the wrong way ([race.js:200-206](../../src/sim/race.js#L200-L206)).
  - In races that don't pause, this also hits a player whose hands stay lost: the car brakes to a stop, so it counts as stuck.
  - Each reset puts the car 40 units further back, so the car is moved back about every 4 s until the hands return. `[INFERRED]` from the code, not observed.
- Quality is `'good'` when the lowest handedness score of the selected hands is at least 0.75, and `'fair'` below that. `'poor'` means some, but not enough, hands are seen. The handedness score stands in for a confidence value ([handSteering.js:215-216](../../src/input/hands/handSteering.js#L215-L216)). `[CODE]`
- `[RUNTIME]` 2026-12-23, smoke test: with no hands found (fake camera), the fail-safe **paused the solo race** and showed **"Hands lost"** ([screenshot](../screenshots/2026-12-23_mirror-ar-hands-lost.png)).

### 6.10 Two players on one camera
- In split screen, if both players choose a hand control, player 1 becomes `hand-left` and player 2 `hand-right` ([app.js:323-324](../../src/game/app.js#L323-L324)). `[CODE]`
  - "Left" is the left half of the mirrored picture: the side a player stands on, as the players see themselves on screen. `[INFERRED]` from the mirroring.
- Both use **one tracker** with `numHands: 2`, and each takes the largest hand on its half of the picture. `[CODE]` Consequences `[INFERRED]`:
  - If a player raises a second hand, MediaPipe may return that hand instead of the other player's, because only 2 hands are detected in total.
  - A hand that crosses the middle of the picture moves to the other player.
- Both players calibrate together on the check screen, and "Calibrate and race" needs both tracked. `[CODE]`
- Each player brakes with a fist and uses items with a pinch. A lost hand brakes after 2 s rather than pausing. `[CODE]`
- If only one player in split screen uses hands, that player gets the chosen scheme. A two-hand wheel takes both of the 2 tracked hands. The saved default is exactly this: player 1 wheel, player 2 keyboard (`arrows` layout). `[CODE]`
- Online, each player is on their own device with their own camera (one local player per browser). See [multiplayer.md](multiplayer.md). `[CODE]`

### 6.11 Feedback on screen
- **`drawHandPreview()`** ([handInput.js:35-91](../../src/input/hands/handInput.js#L35-L91)) is used by the check screen, the in-race preview ("Show the camera preview while racing", on by default) and the mirror-AR overlay. `[CODE]` It draws:
  - the mirrored camera picture and the hand skeletons;
  - for two-hand players, a wheel: a circle through both palms plus the line between them, **red while braking with fists**.
- **HUD badge** per hand player ([hud.js:142-147](../../src/ui/hud.js#L142-L147)): the text and a CSS class per quality level. `[CODE]`
- Mirror AR (the camera picture behind the 3D view) is offered only for one hand player in the 3D view. See [rendering-and-audio.md](rendering-and-audio.md). `[CODE]`

### 6.12 Hand settings ([index.html:135-142](../../index.html#L135-L142), [storage.js:23](../../src/game/storage.js#L23))

| Setting | Range | Default | Applies to |
|---|---|---|---|
| Steering at full lock | 20–70° | 45° | Two-hand wheel as set; one hand gets `round(setting × 35 / 45)` |
| Dead zone | 0–10° | 3° | Both schemes |
| Throttle | auto / push / pinch | auto | Two-hand; one-hand turns `pinch` into `auto` |
| Invert steering | on / off | off | Both schemes |
| Show the camera preview while racing | on / off | on | In-race preview (not with mirror AR) |
| Pause a solo race when hands are lost | on / off | on | Local races with one player |

The scheme isn't a setting: it comes from the control each player picks. `[CODE]`

### 6.13 Recording hand data for debugging
Debug only, added 2026-12-26: [handLog.js](../../src/input/hands/handLog.js), started from [app.js:455-456](../../src/game/app.js#L455-L456). `[CODE]`
- Open the game as `http://localhost:8080/?handlog` and start a race with hands.
- On the hand check screen, a yellow banner gives prompts for 27 s: get ready, level, left, right, left-right-left-right, two fists. Don't press "Calibrate and race" before it says Done.
- The browser then downloads `hgrc-handlog-<date>-<time>.json` (UTC time in the name). For every tracker frame it holds the time, the prompt, each hand's 21 landmarks (x, y, z) and score, and the steering's view of that frame: steer, brake, wheel angle, hands used, fist, pinch, quality, neutral.
- It holds numbers only, no camera images, and nothing is sent anywhere. The same object is left in the page as `window.__hgrcHandLog`. One recording per page load.

`[RUNTIME]` 2026-12-26: a headless run with the fake camera stepped through all six prompts and recorded the frames, read through `window.__hgrcHandLog`. Headless Chrome received the download but never finished saving it, so the saved file itself is untested.

## 7. How the car responds

Source: [car.js](../../src/sim/car.js). Units: world units (about **10 units per metre**, the classic app's scale) and seconds. The simulation steps at a fixed **60 Hz** ([car.js:1-22](../../src/sim/car.js#L1-L22)). Angle 0 faces −y (up the screen), and positive steering turns right. `[CODE]`

| Constant | Value | Unit | Meaning |
|---|---|---|---|
| `length`, `width` | 50, 30 | units | Body size (5 m × 3 m) |
| `maxSpeed` | 420 | units/s | Top speed, about 151 km/h |
| `accel` | 300 | units/s² | Acceleration at full throttle from rest. It falls to 40% at top speed (`1 − 0.6 × (v / vMax)²`). |
| `brake` | 640 | units/s² | Braking at brake 1. Throttle while rolling backwards also brakes at this rate. |
| `reverseMax` | 130 | units/s | Reverse speed limit |
| `reverseAccel` | 160 | units/s² | Reverse acceleration at brake 1 |
| `drag` | 40 | units/s² | Rolling drag. Applies with no throttle, and always while reversing. |
| `steerRate` | 2.6 | rad/s | Turn rate at full lock, at low and medium speed |
| `grip` | 650 | units/s² | Sideways acceleration limit. It caps the turn rate at `grip / v`. |
| `steerResponse` | 7 | 1/s | How fast the front wheels follow `steer` (0 to full lock in 1/7 s) |
| `radius`, `circleOffset` | 15, 12 | units | Collision shape: two circles 12 units ahead of and behind the centre |

Source: [car.js:6-20](../../src/sim/car.js#L6-L20).

Behaviour `[CODE]`, [car.js:76-119](../../src/sim/car.js#L76-L119):
- **Turn rate** = `min(2.6 × min(1, |v| / 70), 650 / |v|)` ([car.js:66-70](../../src/sim/car.js#L66-L70)). It grows with speed up to 70 units/s, is steering-limited up to 250 units/s, then grip-limited.
  - Turning is mirrored when reversing.
  - Above 200 units/s, steering scrubs off speed: `|steer| × 50` units/s².
- **Reverse rules:** braking slows a forward-rolling car to 0. Reversing starts only when the car is stopped or already rolling backwards, throttle is 0, and `allowReverse !== false`.
  - Throttle while rolling backwards brakes towards 0. It doesn't flip straight into forward drive.
- **Over the limit** (for example after a boost ends), speed eases down by 300 units/s² to the current limit.

Worked out from the constants `[INFERRED]`:

| Manoeuvre | Result |
|---|---|
| 0 to 99% of top speed | about 1.8 s |
| Full brake from top speed | about 0.63 s |
| Coasting from top speed | about 10.5 s |
| Reverse top speed | about 129 units/s (drag keeps it just under 130) |
| Turning radius at 70–250 units/s | v / 2.6 (27 to 96 units) |
| Turning radius at top speed | about 271 units (27 m) |

The unit test checks top speed after 10 s, a stop within 1 s, no reverse when `allowReverse` is `false`, and reverse otherwise.

Collisions and respawn:
- **Walls** ([car.js:135-185](../../src/sim/car.js#L135-L185)) `[CODE]`:
  - Each collision circle is pushed out of any wall segment it overlaps, in up to 2 passes.
  - Hitting a wall square-on (`into` = how directly the car faces the wall, 0..1) costs `0.85 × into²` of the speed. Above `into` 0.75 and 120 units/s, the car bounces back at 20% speed.
  - Glancing contact costs 0.2% per step. The returned impact strength drives events and sound.
- **Car against car** ([car.js:188-230](../../src/sim/car.js#L188-L230)) `[CODE]`:
  - Equal masses: the overlap is split between the two cars, then speeds are exchanged along the contact line with restitution 0.2.
  - Cars have no sideways velocity in this model, so the result is projected back onto each car's heading.
  - Only the first overlapping pair of circles is resolved per pair of cars per step.
  - Cars in their 2 s after a respawn, and time-trial ghosts, don't collide ([race.js:95](../../src/sim/race.js#L95)).
- **Respawn triggers** ([race.js:200-206](../../src/sim/race.js#L200-L206)) `[CODE]`:

| Who | Trigger |
|---|---|
| Any car | A `respawn` press (keyboard R / Backspace / Numpad 0, gamepad Y), or **1.2 s off the track** (more than half the road width + 35 units from the centreline) |
| Inputs with `autoRespawn` (hands, touch) | Also **4 s** stuck (below 15 units/s) or 4 s going the wrong way |
| AI cars | Also **3 s** stuck or wrong way; see [ai.md](ai.md) |
| Keyboard and gamepad players | Never reset automatically for being stuck or going the wrong way; they have a reset key |

  The unit test "hand players (no reset button) are put back when stuck" checks the 4 s rule, and that a keyboard player is left alone.
- **Respawn** ([race.js:210-233](../../src/sim/race.js#L210-L233)): the car goes back to the centreline 40 units behind its last valid position, facing along the track, at speed 0. `[CODE]`
- **After the finish:** a finished car brakes at 0.25 with reverse blocked ([race.js:87](../../src/sim/race.js#L87)). After the race ends, all cars brake at 0.3 with reverse blocked ([race.js:78](../../src/sim/race.js#L78)). Finished cars therefore stop and don't roll backwards (unit test). `[CODE]`

## 8. Items and inputs
Sources: [items.js](../../src/sim/items.js), [race.js](../../src/sim/race.js). Pickups and every number below are **provisional** (P-015 in [../decisions.md](../decisions.md)). `[CODE]`
- **Pickup:** a car with no item that drives within 24 + 15 units of an active box gets a random item ([race.js:235-253](../../src/sim/race.js#L235-L253)).
  - The odds depend on race position: trailing cars get more boosts, leaders more shields ([items.js:13-27](../../src/sim/items.js#L13-L27)).
  - The box comes back after 5 s.
  - Rows of 3 boxes are placed across the road: 3 rows on circuits, 4 on sprints. Pickups are off in time trials.
- **Use** ([race.js:111-120](../../src/sim/race.js#L111-L120)) needs a held item and an unfinished car. It happens on a false → true change of `action`, or as soon as an item arrives when the input has `autoItem`.

| Item | Effect | Duration | What it does to inputs and physics |
|---|---|---|---|
| Boost | On yourself | 1.6 s | Top speed × 1.35 (567 units/s), acceleration × 2.2 |
| Shield | On yourself | 5 s | Cancels the next flash aimed at you; nothing else |
| Flash | Every unfinished, non-ghost car up to 1500 units of progress **ahead** of you | 2.0 s | That car's `steer` × 0.65 and `throttle` capped at 0.75 |

Sources: [items.js:3-10](../../src/sim/items.js#L3-L10), [items.js:42-53](../../src/sim/items.js#L42-L53), [race.js:122-145](../../src/sim/race.js#L122-L145).
- A flashed player's view also gets a white overlay that fades ([hud.js:103](../../src/ui/hud.js#L103)). `[CODE]`
- Flashed AI drivers get extra steering wobble; see [ai.md](ai.md). `[CODE]`

How each control uses an item:

| Control | Item input |
|---|---|
| Keyboard | Space or Shift (`any`); Space (`wasd`); Enter, Numpad Enter or Right Shift (`arrows`) |
| Gamepad | A, X or RB |
| Touch / tilt | ITEM button |
| Hands (wheel or one hand), `auto` or `push` | Pinch with either hand |
| Two-hand wheel, `pinch` throttle | Used automatically as soon as it is picked up |

## 9. Planned vs built (hand steering)
Compared with [../blueprint/hand-steering-design.md](../blueprint/hand-steering-design.md). `[CODE]`

| Blueprint | Built |
|---|---|
| §2: trial MediaPipe **and** TF.js, then pick one; host files locally | **MediaPipe only, no TF.js trial** (provisional, P-001). Library and model are served locally. A GPU → CPU fallback was added. |
| §3.1: palm centre = wrist + index, middle and little knuckles; `θ = atan2(...)` | Same |
| §3.1: full lock 45°, 3° dead zone, adjustable curve | 45° and 3° as defaults, both adjustable. The curve is fixed at 1.2, with no setting. |
| §3.1: left / right by screen position, not handedness | Same |
| §3.2: throttle options A (default), B, C | All three built: `auto`, `push`, `pinch`. Option C exists for the two-hand wheel only, and there items are used automatically. |
| §3.3: one hand, knuckle-line steering; pinch = brake, fist = reverse | Knuckle-line steering as planned. **Gestures differ:** the same as the wheel (fist = brake and reverse; pinch = item). Full lock scales with the setting (35° at the default). There is a left / right side filter for two players. |
| §4: camera about 30 Hz at 640×360; tracking separate from drawing | 640×360 requested. Detection runs once per new video frame, but on the main thread. No Web Worker. |
| §4: lock onto the player's hands at GO and follow them | **Not built.** The largest hands are picked again every frame. |
| §4: One Euro smoothing | Built (section 6.4) |
| §5: calibration = median over about 1 s during the countdown | Median over ≥ 1 s and ≥ 3 samples (or whatever arrived by 3 s). Local races: on a check screen **before** the countdown. Online: during the countdown, with a notice. |
| §5: hold < 150 ms; ease to centre and coast after; pause (solo) or auto-brake (online) after 2 s | Built as designed. Split screen also auto-brakes. The pause can be turned off. |
| §5: camera denied → clear message and keyboard fallback, no `alert()` | Built |
| §5: no invalid (`NaN`) values | Built: invalid landmarks are dropped, `stepCar` cleans its inputs, and unit tests cover it |
| §6: preview with skeletons, wheel, brake state, quality indicator | Built. Quality is a text badge with a colour class, so it doesn't rely on colour alone. |
| §6: settings for scheme, throttle, sensitivity, dead zone, invert, preview | Built. The scheme is picked per player in the control list, not in Settings. |
| §8: tracker ≤ 50 ms; motion-to-steering ≤ 100 ms | **Not measured with real hands.** Headless with a software GPU: about 505–572 and 534–554 ms per frame on GPU, 257–279 ms on CPU `[RUNTIME]` (section 6.2). |
| §9: frames never stored or sent; turn the camera off mid-session | Frames stay in memory, and the CSP blocks the logger. The camera turns off on the check screen's Back or keyboard fallback, on Quit, and on Menu. There is no camera toggle during a race. |
| §10: recorded clips, latency, stress and playtests | **Not done.** Only synthetic-landmark unit tests exist ([hands.test.mjs](../../tests/hands.test.mjs)). |

## 10. What the tests cover
`[RUNTIME]` 2026-12-26: `npm test` passed 43 of 43, so every assertion listed here passed.
- [hands.test.mjs](../../tests/hands.test.mjs) builds synthetic 21-point hands. It checks:
  - the geometry helpers;
  - two-hand steering at 0°, 20°, −60° and inside the dead zone;
  - equal and opposite steering for 20° left and right turns: the wheel with open hands and with fists, and one hand on the left side, the right side or either side, with the palm or the back towards the camera;
  - calibration with one outlier frame;
  - fists brake with reverse allowed, and a pinch uses the item;
  - the lost-hands timings (hold, ease, brake, never seen);
  - one hand missing in two-hand mode, and `NaN` landmarks;
  - one-hand steering with the right-side filter, with pinch = item and fist = brake with reverse;
  - calibration on a slow tracker (2 samples aren't enough at 1 s; any samples count after 3 s; cancelled when no hands come);
  - push throttle before calibration, the `autoItem` flag in pinch mode, and `autoRespawn`;
  - the One Euro filter.
- [sim.test.mjs](../../tests/sim.test.mjs) checks the car and race behaviour used here:
  - top speed, stopping, reverse only when allowed, positive steer turns right, invalid inputs ignored;
  - wall push-out and car-car separation;
  - the countdown announces 3, 2, 1, GO, and finished cars don't roll backwards;
  - a stuck hand player is reset by itself and a keyboard player is not;
  - `autoItem` uses a held item without a gesture.
- The browser smoke test ([smoke.mjs](../../scripts/smoke.mjs)) drives a race with each of the other controls and reads the car's front wheels (`car.steer`, negative = left), so the whole path from the device event to the car is checked. `[RUNTIME]` 2026-12-26, 17 of 17 ([evidence](../evidence/2026-12-26-smoke.json)):
  - keyboard: arrows and WASD steer left and right, ↑ accelerates, ↓ brakes and then reverses (−129 of −130 units/s), Space uses an item, R resets. After a mouse click on the on-screen pause button and Escape, Space and Enter don't press any button;
  - split screen: WASD and Space move only player 1; the arrows and Enter only player 2;
  - gamepad: a simulated standard-mapping pad. Stick and D-pad steer both ways, a small stick movement stays in the dead zone, RT accelerates, LT brakes and reverses, A uses an item, Y resets;
  - touch buttons: all five are on screen and not covered, and are pressed with real pointer input. Gas is automatic; ◀ and ▶ steer; BRAKE brakes and reverses; ITEM uses an item;
  - tilt: simulated `deviceorientation` readings in portrait (gamma) and both landscape orientations (beta, and −beta when the phone is turned the other way). Tilting right steers right; the arrow buttons hide once tilt data arrives.
- **Not covered by any test:** real gamepads, phones and motion sensors (the gamepad and tilt above are simulated in the page); the tracker itself, including the GPU → CPU switch; the pinch-throttle curve. `[CODE]`

**Still open** (`[CODE]` or `[INFERRED]` as marked above):
- Hands are chosen by size, with no lock-on (§6.4).
- Two camera players share 2 tracked hands in total (§6.10).
- Detection runs on the main thread (§6.2).
- A hand player whose hands stay lost in a race that doesn't pause is reset backwards every 4 s (§6.9).

Open problems across the app are collected in [known-issues.md](known-issues.md). Player-facing instructions are in [../player-guide.md](../player-guide.md).
