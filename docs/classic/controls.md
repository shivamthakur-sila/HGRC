# Classic app: controls

> Status: what exists at commit `f8ca25b`. The planned replacement (hand-only steering) is in [../blueprint/hand-steering-design.md](../blueprint/hand-steering-design.md) `[PROPOSED]`.
> Runtime evidence comes from headless Chrome 159 on 2026-12-22, with **no real webcam, no real phone and no human driver**. See [../running-and-testing.md](../running-and-testing.md).
> **Since 2026-12-23** this page describes the **classic app**, kept under `classic/` (file links point there; line numbers still match `f8ca25b`). The new app's version of this page: [../current/controls.md](../current/controls.md).

## Summary

| Mode | Page | Steering | Throttle / brake | Verified how |
|---|---|---|---|---|
| Keyboard | [race.html](../../classic/race.html) | ← / → | ↑ accelerate, ↓ brake or reverse | `[RUNTIME]` holding ↑ moved the car; ← / → not exercised |
| Phone tilt | [phone.html](../../classic/phone.html) | Tilt the phone like a wheel | Always accelerating; touch the screen to reverse | `[RUNTIME]` loads in mobile emulation. `[UNKNOWN]` on a real device. |
| Blue markers | [camera.html](../../classic/camera.html) (default via [index.html](../../index.html)) | Angle between two blue markers held like a wheel | Always accelerating; pull the markers back (they look smaller) to reverse | `[RUNTIME]` loads; the fake camera produced no frames. `[UNKNOWN]` with real markers. |

## 1. How the car reads controls

Every controller is an object with `forward`, `reverse`, `left`, `right` and, optionally, `tilt`. [car.js:131-172](../../classic/car.js#L131-L172) reads it each frame. `[CODE]`
- `forward` adds `acceleration` and `reverse` subtracts it. Speed is clamped to `[-maxSpeed/2, maxSpeed]`, then friction applies.
- Steering only happens while the car is moving:
  - **If `controls.tilt` is truthy:** `angle -= tilt × 0.03` per frame. Steering is proportional to the wheel angle in radians, and it is **not** mirrored when reversing ([car.js:157-158](../../classic/car.js#L157-L158)).
  - **Otherwise:** `left` / `right` change the angle by ±0.03 rad per frame, mirrored when reversing.
- Because the check is `if (controls.tilt)`, a tilt of exactly `0` or `NaN` silently falls through to the left/right flags. `[CODE]`
- The rate is per frame, so turning speed depends on the display's frame rate (KI-01). `[CODE]`

The 3D view also shows the steering: front wheels turn by `tilt × 0.5`, or ±0.3 rad for the flags ([camera.js:221-231](../../classic/camera.js#L221-L231)). `[CODE]`

## 2. Keyboard ([controls.js](../../classic/controls.js))
- `new Controls("KEYS")` sets up arrow-key listeners by **assigning** `document.onkeydown` and `document.onkeyup` ([controls.js:18-51](../../classic/controls.js#L18-L51)). `[CODE]`
  - Only one keyboard controller can exist; a second one replaces the first (KI-04).
  - Only the arrow keys are mapped; there's no WASD.
- `"DUMMY"` sets `forward = true` and adds no listeners. `"AI"` adds no listeners; the brain writes the flags. `[CODE]`
- `[RUNTIME]` race.html, 2026-12-22:
  - After GO, holding ↑ for about 4.7 s gave the player progress 0.0296 (rank 1). The AI cars reached 0.0234–0.0237.
  - The speed read at that moment was 0, which fits a wall contact resetting speed ([car.js:66-67](../../classic/car.js#L66-L67)) `[INFERRED]`.
- On camera.html and phone.html the player car is still created as `"KEYS"`, so arrow-key listeners stay attached even after `controls` is replaced. They change the old, now-unused object. `[CODE]`

## 3. Phone tilt ([phoneControls.js](../../classic/phoneControls.js))
- Listens for `devicemotion` and sets `tilt = atan2(gravity.y, gravity.x)` ([phoneControls.js:18-27](../../classic/phoneControls.js#L18-L27)). `[CODE]`
  - The race view is counter-rotated with a smoothed angle (0.6 old + 0.4 new) so the horizon stays level.
  - The smoothing applies only to that rotation; the car gets the raw `tilt`.
- `forward` is `true` from the start. `touchstart` switches to reverse and `touchend` switches back to forward ([phoneControls.js:29-37](../../classic/phoneControls.js#L29-L37)). `[CODE]`
- There's an older `deviceorientation` version, commented out ([phoneControls.js:12-17](../../classic/phoneControls.js#L12-L17)). `[CODE]`
- It never calls `DeviceMotionEvent.requestPermission()`. `[CODE]` iOS Safari requires that call (from a user gesture) before it delivers motion events, so tilt probably doesn't work on iPhones. `[INFERRED]`, not tested (KI-05).
- `[RUNTIME]` phone.html in Chrome mobile emulation (412×915):
  - `PhoneControls` was attached and tilt stayed 0, so the car drove straight with `forward = true`.
  - It hit the wall repeatedly: the explosion sound fired at least 5 times in about 2.5 s (KI-08).
  - The view had a `rotate(0rad)` transform, so `devicemotion` fired in emulation.
- Motion sensors and the camera need a **secure context** (HTTPS or localhost) in modern browsers. How the page was served to real phones originally is `[UNKNOWN]`.

## 4. Blue-marker webcam steering ([cameraControls.js](../../classic/cameraControls.js), [markerDetector.js](../../classic/markerDetector.js))

How it's meant to be used `[INFERRED]` from the code: the player holds two blue objects, one in each hand, like the two sides of a steering wheel, facing the webcam.

### Pipeline `[CODE]`
1. **Capture:** `getUserMedia({video: true})` ([cameraControls.js:18-33](../../classic/cameraControls.js#L18-L33)). The preview canvas (`#ironManCanvas`, top-left, 300 px wide, 50% opacity, [style.css:74-81](../../classic/style.css#L74-L81)) is ¼ of the video resolution. On failure it shows `alert(err)`.
2. **Each frame** ([cameraControls.js:76-102](../../classic/cameraControls.js#L76-L102)): draw the mirrored video into the preview and read its pixels.
3. **Find blue pixels** ([markerDetector.js:26-39](../../classic/markerDetector.js#L26-L39)): keep every pixel where `b − max(r, g) > threshold`. The threshold defaults to 50, can be changed with the mouse wheel over the preview, and is saved in `localStorage.markerThreshold`.
4. **Split them into two groups:** a basic 2-way clustering (k-means, 10 rounds), seeded with the first and last blue pixel ([markerDetector.js:41-57](../../classic/markerDetector.js#L41-L57)). Each marker's "radius" is `sqrt(pixel count) / 2`. The group with the smaller x is the left marker.
5. **Steering:** `tilt = atan2(right.y − left.y, right.x − left.x)` ([cameraControls.js:41-44](../../classic/cameraControls.js#L41-L44)).
6. **Throttle:**
   - `initializing = !started` is re-evaluated every frame ([cameraControls.js:77](../../classic/cameraControls.js#L77)). During the countdown, `expectedSize` keeps updating to the current average marker size; at GO it freezes.
   - After GO, if the current size is below 85% of `expectedSize` (markers pulled back), the car reverses. Otherwise it goes forward ([cameraControls.js:46-56](../../classic/cameraControls.js#L46-L56)).
7. **Feedback:** a filled circle between the markers is drawn on the preview, blue for forward and red for reverse, and the detected pixels are drawn over the video.

### Verified behaviour and limits
- `[RUNTIME]` `MarkerDetector.detect()` on a frame with **no blue pixels** returns marker objects whose centroids are `NaN`, not `null`. The `if (res)` check at [cameraControls.js:86](../../classic/cameraControls.js#L86) is therefore always true (KI-02).
- `[RUNTIME]` With Chrome's fake camera in headless mode the video stayed 0×0, so the detection loop never ran:
  - `tilt` stayed 0, `expectedSize` stayed 0, and the car drove forward by itself (speed 3.2 at 7 s).
  - So with no working camera input, the car accelerates on its own.
- `[CODE]` + `[INFERRED]` weaknesses:
  - **Anything blue counts:** clothing, posters, sky through a window, screens.
  - **One marker in view** gets split into two false markers, which produces a large false tilt (KI-03).
  - **Lighting:** a fixed threshold reacts to white balance and lighting.
  - **Cost:** every pixel is processed in JavaScript each frame (KI-24).
  - **No smoothing:** `tilt` goes straight to the car with no smoothing or dead zone.
- `[UNKNOWN]` What the original markers were (colour, size, material), and how well this worked for players.

## 5. AI "controls"

AI cars use `Controls("AI")`. Every frame the brain writes all four flags ([car.js:80-85](../../classic/car.js#L80-L85)). See [ai.md](ai.md). `[CODE]`
