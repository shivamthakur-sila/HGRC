# Known issues (new app)

> Status: the new-app code as of 2026-12-29 on branch `hand-steering-build`, after the visual overhaul (D-009) and the speed and steering changes (D-011). It is pushed to the private repository (D-013), not yet to the public one (D-012). It was first written for the code of 2026-12-23 (parent commit `f8ca25b`).
> Sources: unit and browser smoke tests on 2026-12-23, and a code read of every area by separate review passes the same day. Issues found then and **already fixed** are in section 3; section 1 lists what is **still open**.
> IDs continue the classic list ([../classic/known-issues.md](../classic/known-issues.md), KI-01 to KI-27), so every KI number is unique in the project.
> Severity: **High** blocks a planned use or gives wrong results. **Medium** is a visible defect or a real risk. **Low** is cleanup, polish or performance.

## 1. Open issues

| ID | Issue | Evidence | Severity |
|---|---|---|---|
| KI-28 | **Hand steering has hardly been tried by a person.** On 2026-12-26 the owner tried the two-hand wheel and first reported "two hand wheel isnt proper, its only taking right", then "now its fine", with no steering code changed. The cause is `[UNKNOWN]`: no recording was made ([`?handlog`](controls.md#613-recording-hand-data-for-debugging)). Gesture thresholds (fist curl 0.75, pinch 0.33/0.45, push 1.05/0.93), steering feel, delay, arm fatigue and tracking in poor light are all unconfirmed. Every automated check used Chrome's fake camera, a test pattern with no hands in it. | `[UNKNOWN]`. See [controls.md](controls.md) and the manual checks in [../running-and-testing.md](../running-and-testing.md#5-manual-checks-not-yet-done-by-a-person). | High (the core feature) |
| KI-29 | Two-hand mode picks the **two largest hands** in every frame and doesn't lock on to the player. A bystander's bigger hand can take over the wheel. | `[CODE]` [handSteering.js](../../src/input/hands/handSteering.js) (`#select`) | Medium |
| KI-30 | Two players sharing one camera get **2 tracked hands in total**. If one of them raises a second hand, the other can lose theirs. | `[CODE]` `makeInputs` in [app.js](../../src/game/app.js) | Medium |
| KI-31 | Hand detection runs **on the main thread**. Slow frames (about 250–550 ms in headless Chrome) block drawing. Below about 4 fps the race also runs slower than real time, because a frame's time step is capped at 0.25 s. | `[RUNTIME]` frame times in [../evidence/2026-12-23-smoke.json](../evidence/2026-12-23-smoke.json). `[CODE]` [handTracker.js](../../src/input/hands/handTracker.js), [session.js](../../src/game/session.js). Real hardware `[UNKNOWN]`. | Medium |
| KI-32 | The signalling server has **no rate limits**. Room codes (4 characters from 32, about 1 million) can be guessed, and the host can't approve or remove a joiner. The poll token travels in the URL's query string. **The server listens only on this computer by default**; this matters once it's opened to a network, and must be fixed before any internet hosting. | `[CODE]` [server.mjs](../../server/server.mjs) | Medium |
| KI-33 | Online: the protocol version in `welcome` is never checked. ICE has no trickle and a 2.5 s gathering limit, so slow STUN/TURN candidates may be lost. STUN/TURN haven't been tried at all. | `[CODE]` [online.js](../../src/net/online.js), [peer.js](../../src/net/peer.js) | Low (LAN default) |
| KI-34 | When a player leaves an online race, the AI that takes over their car still counts as a human for the "all humans finished" rule. The race then waits for that car, or for the 40 s grace period. | `[CODE]` `takeOver` in [session.js](../../src/game/session.js), [race.js](../../src/sim/race.js) | Low |
| KI-35 | Split screen lets both players choose the same device, for example both "Gamepad 1". | `[CODE]` set-up in [app.js](../../src/game/app.js) | Low |
| KI-36 | On sprints shorter than about 1,430 units, the back-row grid slots clamp to the same spot, so cars start overlapping. The map checks don't warn about it. | `[CODE]` [track.js](../../src/maps/track.js) (`gridSlot`). `[INFERRED]` threshold. | Low |
| KI-37 | Traffic lights never change (`updateLights` isn't called), and markings aren't drawn in the 3D view. Classic KI-27 is only partly fixed. | `[CODE]` [markings.js](../../src/world/markings.js), [session.js](../../src/game/session.js) | Low (no bundled map uses lights) |
| KI-38 | Custom maps can only be deleted all at once (Settings → Delete…). Ghosts are keyed by map id and lap count, so editing and re-saving a map keeps its old best time. | `[CODE]` [storage.js](../../src/game/storage.js) | Low |
| KI-39 | The editor has no undo. Removing overlapping buildings compares every pair, which may be slow on large OpenStreetMap imports. | `[CODE]` [editor.js](../../src/editor/editor.js), [world.js](../../src/world/world.js) | Low |
| KI-40 | The mirror-AR hand overlay canvas is sized once from the window, with no resize handling or device-pixel-ratio scaling. | `[CODE]` `runSession` in [app.js](../../src/game/app.js) | Low |
| KI-41 | In split screen at 1280×720, the minimap at the top centre covers player 2's name label. | `[RUNTIME]` [../screenshots/2026-12-23_split-screen.png](../screenshots/2026-12-23_split-screen.png) | Low |
| KI-42 | `window.__hgrc` and `window.__editor` (test hooks) are always set. `__hgrc` includes the online session and its room token. The page's CSP only runs this server's scripts, which limits the risk. | `[CODE]` [app.js](../../src/game/app.js), [editor.js](../../src/editor/editor.js) | Low |
| KI-43 | The editor's `#edit=<id>` link works, but nothing in the game links to it. | `[CODE]` [editor.js](../../src/editor/editor.js) | Low |
| KI-44 | **By design, worth knowing:** a local race stops while its tab is hidden. On a hidden host tab, the host's own hand input goes "lost" and brakes. Online races can't be paused; the II button opens a quit menu instead. | `[CODE]` [session.js](../../src/game/session.js), [ticker.js](../../src/game/ticker.js) | Low |
| KI-45 | The game server also serves `docs/` (screenshots and evidence included). With `--host 0.0.0.0`, anyone on that network can read them. | `[CODE]` `PUBLIC` in [server.mjs](../../server/server.mjs) | Low |
| KI-46 | Unused code: `generateBorders`, `generateLaneGuides` and `generate` in [world.js](../../src/world/world.js), and the `difficulty` field in [maps/index.json](../../maps/index.json). | `[CODE]` | Low (cleanup) |
| KI-47 | **Before any public release:** HGRC has no `LICENSE`; the classic course code's licence (and so that of the ported `src/` files) is unchecked; the hand model is probably Apache-2.0, but that comes from a third-party copy and is not confirmed from Google's own model card. | [../provenance.md](../provenance.md#6-to-do-before-any-public-release-proposed) | High for release, none for local use |
| KI-48 | Two OpenStreetMap imports saved without renaming both get the id `osm-map`, so the second replaces the first in "my maps". | `[INFERRED]` from [editor.js](../../src/editor/editor.js) and [storage.js](../../src/game/storage.js); not tried | Low |
| KI-49 | A TURN password entered in Settings is stored in plain text in the browser's localStorage and shown in the Settings field. | `[CODE]` [storage.js](../../src/game/storage.js), [index.html](../../index.html) | Low (TURN not set up by default) |
| KI-52 | **With hand tracking on, the game runs at about 30 fps on the owner's PC at every quality level**, against 60 fps without tracking. Each detection takes about 30 ms on the GPU and runs on the page's main thread for every camera frame. The design's target of 45 fps at Medium with tracking on can't be reached by graphics settings (Q-19). Moving detection to a Web Worker, or detecting less often, would be the ways out; neither is built. The rate also moves with the PC's other load: later the same day, tracking alone ran at 28–51 fps between runs. With the photo look (plan Task 10), Medium with tracking ran about 16% slower than the old look unless shadows were off. On 2026-12-28 (plan Task 13) Low and Medium at Auto's step 4 both ran at 22–34 fps with tracking, so Auto quality walked down to Low on this PC with no gain in smoothness; since the owner's decision D-010 Auto leaves the tracker's time out and keeps the photo look (Q-20, [§4d-3](../running-and-testing.md#4d-3-auto-quality-on-this-pc-2026-12-28-plan-task-13)). Final run (2026-12-28, plan Task 18): 27.5–30.5 fps at every level with tracking, 59.6–60 fps without ([§4d-4](../running-and-testing.md#4d-4-final-measurements-2026-12-28-plan-task-18)). | `[RUNTIME]` [../running-and-testing.md §4d](../running-and-testing.md#4d-performance-on-this-pc-2026-12-27-plan-task-8) and [§4d-2](../running-and-testing.md#4d-2-early-check-with-the-photo-art-plan-task-10-the-performance-gate), headless Chrome on the real Intel GPU, fake camera | Medium |
| KI-53 | The first hand detection on the GPU took **9–15 s** in every measured run, and it runs on the main thread, so the hand check screen probably freezes for that long the first time (later detections take 25–32 ms). | `[RUNTIME]` in headless Chrome on the real Intel GPU; the freeze on a visible screen is `[INFERRED]` | Medium |
| KI-54 | **Auto quality never steps down on a device that draws fewer than 4 frames a second.** Auto leaves out frames over 250 ms as hitches (a tab switch, a pause in drawing), so when every frame is that slow, no frame counts. The player can pick Low by hand. Seen under software rendering in the smoke test, where every frame takes 0.5–2.5 s. | `[CODE]` [autoQuality.js](../../src/render/autoQuality.js); `[RUNTIME]` [../running-and-testing.md §4c](../running-and-testing.md#4c-what-was-verified-on-2026-12-27-visual-overhaul-d-009) | Low |
| KI-55 | **Starting a 3D race with the photo look freezes the page for about 1.5–1.7 s on the owner's Intel graphics**, because the race's first frame compiles every shader and uploads every photo texture at once. The countdown is running then, so the race itself is not affected. Final measurement (2026-12-28, plan Task 18), with the art already loaded by the menu: from Start to the first frame took 1.87–2.15 s, against 0.83–0.93 s before the visual overhaul. That is +1.03 s at the median, just over the design's +1 s target. If the menu's scene never ran, the race also loads the art itself: 2.6–2.8 s, and 11.4 s on the first, cold run. The menu's 3D scene avoids most of the freeze with `View3D.warmUp` (plan Task 14). Since the final review's fix it compiles the shader variants the effects draw with; its first frame still blocks for about 0.25–0.5 s. Races could use it too. | `[RUNTIME]` [../running-and-testing.md §4d-4](../running-and-testing.md#4d-4-final-measurements-2026-12-28-plan-task-18), [../evidence/2026-12-28-start-times.json](../evidence/2026-12-28-start-times.json); [rendering-and-audio.md §2.6a](rendering-and-audio.md#26a-the-menus-3d-scene-plan-task-14-2026-12-28) (the same first-frame cost on the menu scene's view) | Low |

## 2. Not verified (no evidence either way)

Real webcams with real hands (one short try by the owner, KI-28), phones (tilt and touch, iOS permission), gamepads (the gamepad, touch and tilt code is checked with simulated devices since 2026-12-26), Safari and Firefox, frame rates on real GPUs, audio by ear, online play between two devices, LAN play over HTTPS, STUN/TURN, more than two online players, and packet loss. `[UNKNOWN]`. The manual checklist is in [../running-and-testing.md](../running-and-testing.md#5-manual-checks-not-yet-done-by-a-person).

## 3. Found and fixed on 2026-12-23

Kept as history. Evidence: the tests named, `npm test` (42/42) and the final smoke run ([../evidence/2026-12-23-smoke.json](../evidence/2026-12-23-smoke.json)).

| Area | What was wrong | Fix |
|---|---|---|
| Rendering | The 3D view failed after a 2D race ("existing context of a different type") | Every race gets a fresh canvas |
| Rendering | Old WebGL contexts stayed alive after each race; with several windows racing, the software GPU starved a later window (2 frames in 20 s) | `dispose()` also calls `forceContextLoss()`; the smoke test closes windows it no longer needs |
| Online | The host's race stuck in the countdown while its tab was in the background (no animation frames) | A Worker-based ticker keeps the host simulating; stale guest input brakes |
| Online | Guest input was ignored (the entrant check used the wrong field) | Remote cars matched by `peer` |
| Online | A friend joining while the host opened the camera got no car | Inputs are prepared before the player list is read |
| Online | A late joiner waited forever; there was no way to leave a race; closing a tab left the room for about 45 s | "Race already started" reply; a quit menu; `pagehide` leaves the room |
| Online | Any guest could send a connection message to another guest; chunk sizes weren't checked; a brief `disconnected` state ended the link | Guests may only message the host, and only the host's messages are accepted; chunks validated; 5 s grace |
| Online | TURN logins were dropped | `turn:USER:PASSWORD@host:port` is parsed |
| Server | A malformed request target could crash the server; a file read error could crash it | 400 reply before routing; files streamed with `pipeline` |
| Server | Other websites could post to the API (no preflight), frame the pages, and the 8 MB model was downloaded on every load; it listened on all networks by default | JSON content type required; `X-Frame-Options` and `frame-ancestors`; ETag with 304; listens on 127.0.0.1 unless `--host 0.0.0.0` |
| Hands | One-hand players could pick up items but never use them; pinch-throttle players had no item gesture | One hand uses the wheel's gestures; pinch throttle uses items automatically |
| Hands | Calibration needed 3 frames after 1 s, so a slow tracker could finish mid-race; the check screen waited a fixed 1.1 s; push throttle didn't work before calibration | 3 s fallback and cancel; the check screen waits for the result; first hand size = neutral |
| Hands | The GPU→CPU switch effectively needed about 137 ms per frame, not 120 ms | Average of frames 6–20; the switch was seen working in the smoke runs |
| Hands | Leaving the hand check with Back left the camera on | Camera released |
| Hands, touch | Hand and touch players had no way to reset a stuck car | Reset by itself after 4 s stuck or going the wrong way |
| Touch | Desktop browsers with the tilt API but no sensor gave no way to steer; the tilt neutral was never set | Arrow buttons until tilt data arrives; first reading = neutral |
| Race | The countdown never announced "3"; finished cars slowly rolled backwards; braking left a slow creep | Count 3 event; no reverse after finishing; brake stops at 0 |
| AI | Easy AI held its boost all race; flashes were wasted on finished cars | Boost relative to the level's top speed; flash ignores finished cars and ghosts |
| Maps | A loaded map with a bundled map's id was hidden; the lap choice carried over to other maps; marking fields weren't fully checked; OpenStreetMap import kept the previous map's name and dates; large imports could overflow `Math.min(...)` | `-custom` id; laps remembered per map; stricter validation; fresh metadata; bounds by loop |
| Settings | Player 1 defaulted to the keyboard, contrary to P-017 | Player 1 defaults to hands |
| Text and settings | The in-app help described the old one-hand gestures; the online quit menu told the host the computer would take over (the race ends for everyone); a stray `%` in a TURN login threw an error | Help and menu text corrected; `%` kept as typed (unit test) |

## 3b. Found and fixed on 2026-12-26

Evidence: the smoke test named below failed before the fix with this error and passed after it; full run 17 of 17 ([../evidence/2026-12-26-smoke.json](../evidence/2026-12-26-smoke.json)).

| Area | What was wrong | Fix |
|---|---|---|
| Menu | Choosing a mode in the first moment after the page opened, before `maps/index.json` had arrived, threw `TypeError: state.builtin is not iterable`, and the set-up screen didn't open | The bundled list starts empty, and the saved map choice is kept until it arrives; the map list and the laps choice are drawn again when it comes ([app.js:127-165](../../src/game/app.js#L127-L165)). Smoke test "menu: choosing a mode before the map list has arrived works", with the network slowed by 1.5 s |

## 3c. Found and fixed on 2026-12-27

| Issue | What was wrong | Fix |
|---|---|---|
| KI-50 hand-check wording | The hand check asked for hands "as if holding a steering wheel". Gripping an imaginary wheel makes fists, and two fists brake, then reverse, so a player who grips may find the car won't go. `[INFERRED]`, never seen with a person. | The check screen, the help and the online notice now say "open", "as if resting them on a steering wheel", and "Make two fists only when you want to brake". A checklist ticks "Both hands seen", "Hands level" and "calibrated"; "Calibrate and race" needs the first two ([controls.md §6.8](controls.md#68-calibration-and-the-hand-steering-check-screen)). Unit test "hand check list: seen, level and ready follow the hands; calibrating blocks ready"; screenshot [../evidence/2026-12-27-screens/calib.png](../evidence/2026-12-27-screens/calib.png). Whether it helps a real player is not yet tried. |
| KI-51 hand tracking stalled on the GPU path | Measuring the baseline on the real Intel GPU (headless Chrome 159), the tracker processed one or two frames and then stopped: its `requestVideoFrameCallback` stopped firing after the GPU path's first detection, which takes about 10 s. The camera video kept playing. The CPU path was not affected. It was found because the first baseline run showed 60 fps "with tracking on". | The tracker's loop uses `requestAnimationFrame` ([handTracker.js:152-156](../../src/input/hands/handTracker.js#L152-L156)); the existing video-time check still skips repeated frames. `scripts/perf.mjs` fails when tracking stalls: "0 frames in 5 s (GPU)" before, 32 frames a second after ([../running-and-testing.md §4d](../running-and-testing.md#4d-performance-on-this-pc-2026-12-27-plan-task-8)). Whether a visible Chrome window had the same stall is `[UNKNOWN]`. |

## 3d. Found by the final review of the visual overhaul and fixed on 2026-12-28

A fresh reviewer read the whole overhaul (commits 5920121 to 395fd96). Each fix has a smoke case or a unit test that failed first, then passed.

| Issue | What was wrong | Fix |
|---|---|---|
| Quitting while a 3D race loads | `GameSession.start` waits for the 3D code and the photo art (2.6–2.8 s, or 11 s cold), then started the race without checking whether the player had quit or restarted meanwhile. The quit race kept drawing behind the menu until a reload, and added a second HUD. Seen in the smoke test: 2 HUD panels and frames still counting after Quit. `[RUNTIME]` | `stop()` marks the session, and `start()` returns after each wait if it is marked ([session.js:67](../../src/game/session.js#L67), [session.js:84](../../src/game/session.js#L84), [session.js:369](../../src/game/session.js#L369)). Smoke case "3D: quitting while a race is still loading stops that race". |
| Warm-up compiled the wrong shaders | Since the effects (plan Task 15) the scene is drawn into a render target, where three.js uses other shader variants, but `View3D.warmUp` compiled the canvas ones. The menu scene's first frame compiled 13 scene shaders again, which is the freeze plan Task 14 had removed. `[RUNTIME]` | It compiles with the effects' render target set ([view3d.js:244-252](../../src/render/view3d.js#L244-L252)). Smoke case "3D: warmUp compiles the scene shaders that the effects draw with"; real-GPU freeze per return 0.25–0.53 s with the fix, 0.36–0.81 s without ([rendering-and-audio.md §2.6a](rendering-and-audio.md#26a-the-menus-3d-scene-plan-task-14-2026-12-28)). |
| Auto quality never recovered | The step Auto saves only went down. A few slow moments could leave Auto on Low for good, and only "Delete saved settings, ghosts and custom maps" cleared it. `[CODE]` | Picking Auto again in the set-up clears the saved step ([app.js:308-312](../../src/game/app.js#L308-L312)). Smoke case "set-up: choosing Auto again forgets the step Auto saved". |
| Old saved settings kept Medium | Before the overhaul Medium was the default and every Start saved it, so returning players kept Medium, which is now much heavier, and never got Auto. `[CODE]` | Settings saved before Auto existed (no `autoStep`) with Medium load as Auto ([storage.js:46-52](../../src/game/storage.js#L46-L52)). Unit tests in `tests/storage.test.mjs`. A player who chose Medium on purpose has to pick it again. |
| The menus' WebGL test could not fail | "20 round trips to set-up" left the menu after 250 ms, usually before the scene was built: it made 3 scene contexts, under the cap of about 16. `[RUNTIME]` | The case now waits for each scene's frames, adds three short 3D races, counts every context made (49) and every loss not made by the game itself (0). With the scene's release removed on purpose, it failed: 4 contexts lost by force and 16 still alive. |

## 3e. Found by the owner and fixed on 2026-12-28 and 2026-12-29 (D-011)

| Issue | What was wrong | Fix |
|---|---|---|
| A hand race could not be started | "Calibrate and race" is enabled only while both hands are seen and level, and clicking it takes a hand off the camera, which disables it. Owner: "im not able to start game cuz it require my both hand on screen to start but how can i start without clicking" | Holding the hands level for a second starts calibration and the race by itself ([controls.md §6.8](controls.md#68-calibration-and-the-hand-steering-check-screen)). The smoke case failed first ("timed out waiting for calibration starts by itself"), then passed |
| The new Race speed choice ran over "Laps" | The set-up options sit in two narrow columns and its choices are long. From the owner's screenshot | It has a row of its own ([app.css:134](../../styles/app.css#L134)). The smoke case checks that no two options overlap; it failed first with `row-speed x row-laps` |

**Found by the review of these changes and fixed on 2026-12-29, before they went online:**

| Issue | What the player would have seen | Fix |
|---|---|---|
| Hands turned while the race calibrates by itself | The turned position became "straight ahead", so the car pulled to one side in every race until quitting | Turning more than 10° drops the calibration and waits for level hands |
| Relaxed, slightly curled hands counted as braking | No gas at all, the car put back on the track every 4 s, and nothing on screen to explain it | Braking is measured from the player's own resting hands, the gas fades instead of cutting out, and the screen shows "✋ braking" |
| "Hands level" depended on the steering sensitivity | One-hand steering could never start at a high sensitivity | Fixed limits in degrees |
| Back or "Use keyboard instead" at the wrong moment | The camera came on after leaving, or the race started twice | The screen checks again after every wait, and a camera that opens late is switched off |
| The AI that takes over from an online player who left | It ignored a Slow or Medium race speed | It gets the race speed |

## 4. Classic issues in the new app

The classic app itself is unchanged apart from KI-18 and KI-19. This table says how the **new app** handles each classic issue.

| Classic issue | In the new app |
|---|---|
| KI-01 frame-rate physics | Fixed: fixed 60 Hz simulation, per-second units ([architecture.md](architecture.md)) |
| KI-02, KI-03, KI-24 blue-marker detection | Not applicable: blue markers replaced by hand tracking |
| KI-04 one keyboard player | Fixed: shared key state, separate layouts for split screen |
| KI-05 iOS motion permission | Fixed in code (asked from a tap); **not tried on a device** |
| KI-06 tilt not reversed | Fixed: one `steer` value for every control, applied the same way forwards and backwards |
| KI-07 shared AI brain | Fixed: one driver object per AI car, seeded random numbers |
| KI-08 no car contacts, repeated explosions | Fixed: car-to-car collisions; hit sounds only above a strength threshold |
| KI-09 autoplay-blocked audio | Fixed: audio starts on the first click or key press |
| KI-10 races need a Target | Fixed: tracks are defined by waypoints and validated |
| KI-11 maps are executable JavaScript | Fixed: JSON maps, validated, never executed |
| KI-12, KI-13 editor doesn't regenerate or load files | Fixed: new editor regenerates and opens files |
| KI-14 OpenStreetMap one-way bug | Fixed: one-way from real tags only (unit test) |
| KI-15 unreachable target crash | Fixed: a readable error (unit test) |
| KI-16 editor key listeners | Not applicable: editor rewritten |
| KI-17 duplicate helpers | Fixed: one geometry module |
| KI-18, KI-19 encoding and charset | Fixed in the classic files too (2026-12-23) |
| KI-20 no depth sorting, flat opponents | Fixed: three.js 3D view with modelled cars |
| KI-21 leaderboard rewritten each frame | Not applicable: the HUD shows place and laps, not a full table |
| KI-22 sensors on the player's car | Fixed: only AI drivers sense the track |
| KI-23 phone view off-centre | Not applicable: phone page not ported; touch buttons are part of the game screen |
| KI-25 `alert` on camera failure | Fixed: message on the hand check, plus "Use keyboard instead" |
| KI-26 repository hygiene | Partly: `.DS_Store` removed, tests and README added; no `LICENSE` yet (KI-47) |
| KI-27 traffic lights | Partly: see KI-37 |
