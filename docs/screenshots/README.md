# Screenshots

Every screenshot here was captured from the running code. None is a mock-up.
- **2026-12-22:** the classic app at commit `f8ca25b` (section 1).
- **2026-12-23:** the new app, from the working tree of that day (section 2).

- Captured 2026-12-22 with headless Chrome 159 over the DevTools protocol (`Page.captureScreenshot`), fresh profile, Chrome's fake camera device.
- Full method and environment: [../running-and-testing.md](../running-and-testing.md).
- File naming: `YYYY-MM-DD_<page>_<state>.png`. Add new captures under a new date rather than overwriting, so the visual history stays in the repo.

## 1. Classic app, 2026-12-22

| File | Page | Viewport | When | What it shows | Caveats |
|---|---|---|---|---|---|
| [2026-12-22_race_countdown.png](2026-12-22_race_countdown.png) | race.html | 1280×720 | about 2 s after load | Countdown "2"; fake-3D chase view; leaderboard in starting order; round minimap of the route | Headless rendering |
| [2026-12-22_race_keyboard.png](2026-12-22_race_keyboard.png) | race.html | 1280×720 | about 4.7 s after GO, ↑ held | Player in 1st; translucent building boxes, blue route walls, grey car shadows. This is the "skeletal" look the owner wants to replace later. | Keys sent by the test driver, not a person |
| [2026-12-22_camera_no-camera-frames.png](2026-12-22_camera_no-camera-frames.png) | camera.html | 1280×720 | about 7.6 s after load | Race running with **no marker input**; the car drives forward by itself. The marker preview (top-left) is empty because the fake camera sent no frames. | **Doesn't show blue-marker steering working**; no real webcam was used |
| [2026-12-22_phone_emulated.png](2026-12-22_phone_emulated.png) | phone.html | 412×915, mobile emulation | about 8.9 s after load | Portrait race view; minimap and leaderboard hidden; the car has driven straight into the route walls | Emulated device; no real motion sensor |
| [2026-12-22_sim.png](2026-12-22_sim.png) | sim.html | 1280×720 | about 9 s after load | Top-down world (roads, red route border, buildings with roofs, trees), network visualiser, minimap; 💾/🗑️ buttons shown as **mojibake** (KI-19) | About 6 fps headless |
| [2026-12-22_world-editor.png](2026-12-22_world-editor.png) | world/index.html | 1280×1150 | about 3.6 s after load | Editor on `big_with_target.world` (imported from OpenStreetMap; [provenance](../provenance.md)); toolbar emoji shown as **mojibake** (KI-19) | Map data © OpenStreetMap contributors (ODbL) `[INFERRED]` |

Not captured: blue-marker steering with a real webcam, tilt on a real phone, a finished race, or the editor's OpenStreetMap import panel. `[UNKNOWN]` how these look.

## 2. New app, 2026-12-23

- Captured by `npm run smoke -- --evidence` (final run of the day, 11 of 11 tests passed).
- Headless Chrome 159, viewport 1280×720, Chrome's fake camera (a test pattern, **no real hands**), SwiftShader software WebGL.
- Test details and numbers: [../evidence/2026-12-23-smoke.json](../evidence/2026-12-23-smoke.json).
- Keys were sent by the test script, not pressed by a person.

| File | What it shows | Caveats |
|---|---|---|
| [2026-12-23_menu.png](2026-12-23_menu.png) | Main menu: the four play modes, map editor, settings, help, classic version, and the camera privacy note | |
| [2026-12-23_race-2d.png](2026-12-23_race-2d.png) | Race against 3 AI on Oval Raceway, 2D top-down view, about 4 s after GO with ↑ held | |
| [2026-12-23_pause.png](2026-12-23_pause.png) | Pause overlay (Resume, Restart, Quit) | |
| [2026-12-23_results.png](2026-12-23_results.png) | Results table | The race was ended by the test, not driven to the finish |
| [2026-12-23_race-3d-city.png](2026-12-23_race-3d-city.png) | 3D view on City Circuit with 5 AI: low-poly buildings with window textures, trees, barriers, HUD and minimap | Software rendering (SwiftShader) |
| [2026-12-23_calibration-fake-camera.png](2026-12-23_calibration-fake-camera.png) | Hand check screen over the fake camera; status asks to show both hands (none found) | **Doesn't show hand tracking of real hands** |
| [2026-12-23_mirror-ar-hands-lost.png](2026-12-23_mirror-ar-hands-lost.png) | Mirror AR: the camera image behind the transparent 3D view, and the "Hands lost" pause of a solo race | The fake camera image, not a room |
| [2026-12-23_time-trial-ghost.png](2026-12-23_time-trial-ghost.png) | Time trial on Hilltop Sprint after a first finish ("Race again to chase your ghost") | |
| [2026-12-23_split-screen.png](2026-12-23_split-screen.png) | Split screen with two keyboard players | The minimap covers player 2's name label (KI-41) |
| [2026-12-23_online-host.png](2026-12-23_online-host.png), [2026-12-23_online-guest.png](2026-12-23_online-guest.png) | One online race seen by the host and by the guest (two windows of one Chrome on one computer) | Not two devices |
| [2026-12-23_editor-oval.png](2026-12-23_editor-oval.png) | Map editor with Oval Raceway open | |
| [2026-12-23_editor-new-loop.png](2026-12-23_editor-new-loop.png) | Editor after drawing a 5-point loop, setting the route and regenerating buildings and trees; the check list says the track is OK | |
| [2026-12-23_test-drive-new-loop.png](2026-12-23_test-drive-new-loop.png) | "Test drive" of that new map in the 3D view, at the start line | |
| [2026-12-23_classic-world-editor.png](2026-12-23_classic-world-editor.png) | The classic world editor, still working from `classic/` | Map data © OpenStreetMap contributors (ODbL) `[INFERRED]` |

Not captured: real hands, phones, gamepads, two devices online, the OpenStreetMap import dialog.
