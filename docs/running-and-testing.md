# Running and testing

> Status: sections 1–5 cover the **new app** (built 2026-12-23); section 6 keeps the 2026-12-22 record for the **classic app**. Steps marked `[RUNTIME]` were carried out on the date given; anything else hasn't been tried.
> Environment for all 2026-12-23 runs: Windows 11 Pro 10.0.26200, Node 24.22.1, Google Chrome 159.0.8154.59 (headless, with Chrome's fake camera; **no real webcam, phone, gamepad or player**).
> Runs of 2026-12-26: the same machine and Node; Google Chrome 159.0.8154.113 (headless, fake camera; the gamepad and tilt sensor simulated inside the page).

## 1. Running the new app

Needs Node 22 or newer. From the repository root:

```bash
npm install        # two devDependencies: three, @mediapipe/tasks-vision
npm run vendor     # copies them into vendor/, downloads the hand model and the CC0 art (checks every SHA-256)
npm start          # http://localhost:8080/
```

`[RUNTIME]` 2026-12-23: `npm install` and `npm run vendor` ran on this machine. The server ran as `node server/server.mjs` (the command `npm start` runs), started by the smoke test and by the HTTPS check in section 2.

| Address | What you get |
|---|---|
| http://localhost:8080/ | The game ([player-guide.md](player-guide.md)) |
| http://localhost:8080/editor.html | The map editor |
| http://localhost:8080/classic/ | The classic pages (section 6) |

Notes:
- `vendor/` is not committed (`.gitignore`). After a fresh clone, run `npm run vendor` once; it downloads the 7.8 MB hand model from Google's storage the first time (see [provenance.md](provenance.md#3c-third-party-libraries-and-model-new-app)). Since 2026-12-27 (D-009) it also copies 15 three.js add-on files and fetches 20 CC0 art files (two sky photos and 18 texture maps, about 23.6 MB) from Poly Haven into `vendor/assets/`, each checked against its SHA-256 ([provenance.md §3d](provenance.md#3d-art-files-cc0-d-009-visual-overhaul)). Files already present and correct are not fetched again. If an art file fails, the script warns, writes no `manifest.json` and still finishes; the 3D view then keeps its code-made look. `HGRC_SKIP_ART=1 npm run vendor` skips the art. `[RUNTIME]` 2026-12-27: all 20 verified and the manifest written; with one file removed and the network to Poly Haven blocked, one warning, no manifest, exit 0. Nothing is fetched while playing.
- `maps/*.json` are committed build output. Run `npm run maps` only after changing [scripts/build-maps.mjs](../scripts/build-maps.mjs).
- **The camera needs a secure context.** `localhost` counts as secure, so hand steering works on the computer that runs the server.
- Server options: `--port 8080`, `--host 127.0.0.1` (default: only this computer can connect), `--cert` and `--key` for HTTPS. Pass them after `--`, for example `npm start -- --port 9000`.
- Opening the files directly (`file://`) won't work: ES modules and the Worker need a server. `[INFERRED]`, not tried.
- **Saved data:** settings, custom maps and best-lap ghosts are in the browser's localStorage under keys starting `hgrc.` (Settings → "Delete saved settings, ghosts and custom maps" clears them). localStorage belongs to the address, so `localhost:8080` and `127.0.0.1:8080` keep separate data.

## 2. Other devices and HTTPS

Other devices (a friend's laptop, a phone) must reach the server over the network, and **need HTTPS for the camera**. Keyboard and gamepad work over plain HTTP.

```bash
# once: a self-signed certificate (certs/ is git-ignored); put your computer's LAN address in the IP entry
mkdir certs
openssl req -x509 -newkey rsa:2048 -nodes -keyout certs/key.pem -out certs/cert.pem -days 365 \
  -subj "/CN=hgrc-local" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1,IP:192.168.1.20"
# then
npm start -- --host 0.0.0.0 --cert certs/cert.pem --key certs/key.pem
```

The server prints the addresses to open, for example `https://192.168.1.20:8080/`. Each device shows a certificate warning once, because the certificate is self-signed.

What was checked:
- `[RUNTIME]` 2026-12-23: a certificate made with this `openssl` command (OpenSSL 3.5.6 from Git for Windows, written to a temporary folder) let the server answer `https://127.0.0.1:8766/api/health` with `{"ok":true,"rooms":0}` and serve the game page with status 200. The test server was then stopped.
- **Not tried:** a second device, `--host 0.0.0.0`, a firewall prompt, or the camera on another device. `[UNKNOWN]`
- `--host 0.0.0.0` lets anyone on that network open the game and read `docs/` ([current/known-issues.md](current/known-issues.md), KI-45). Use it on networks you trust.
- Play between different networks needs STUN/TURN servers (Settings → Online) and isn't set up or tested ([current/multiplayer.md](current/multiplayer.md)).

## 3. Automated tests

| Command | What it does | Time |
|---|---|---|
| `npm test` | Unit tests with `node:test`: geometry and graphs, map format and tracks, car physics and races, AI, hand steering with synthetic hand landmarks, the server and the online input encoding. No browser. | about 2–3 s |
| `npm run smoke` | Starts the server on 127.0.0.1:8765 and a headless Chrome (fake camera, port 9455), then plays through the app (list in section 4). Results and screenshots go to `.smoke/` (git-ignored). Needs Chrome; set `CHROME=/path/to/chrome` if it isn't found. `ONLY=editor npm run smoke` runs matching tests only; tests that use the main page also need the menu test, for example `ONLY=menu,controls`. | about 15–20 min |
| `npm run smoke -- --parts` | The same cases in three independent parts at once, each with its own server, browser, ports (8765/9455, 8775/9465, 8785/9475) and folder in `.smoke/`, merged into one report. **Not reliable on the owner's PC:** on 2026-12-29 it took 13 minutes instead of about 19, and 8 of 40 cases failed, mostly by timing out (section 4e). Use the single run for a result that counts | about 13 min | |
| `npm run smoke -- --evidence` | The same, and also copies the report to `docs/evidence/<date>-smoke.json` and the screenshots to `docs/screenshots/<date>_*.png` (local date) | about 15–20 min |
| `npm run perf -- --levels low,medium,high --map city-circuit --ai 5 --seconds 20 --out <file>` | Frame-rate measurement on this computer's **real GPU** (section 4d). Starts the server on port 8766 and Chrome **without** software WebGL (port 9456), runs hand tracking on the fake camera, then races at each quality level and samples the frame times. Tracking alone is sampled first, on the set-up screen, where no 3D scene runs. Fails if Chrome only has the software renderer (add `--headful` for a visible window) or if hand tracking stalls. `--no-tracker` measures the graphics alone; `--no-art` blocks the photo art (the code-made look); `--query perfStep=4` adds a query string to the game page. Each level records whether the photo art was used (`art`). | about 2 min |
| `npm run docs:check` | Checks every relative link in `README.md` and `docs/`: the file exists, `#heading` anchors exist, `#L10-L20` line ranges fit in the file | under 1 s |

The smoke test uses Chrome's fake camera, a moving test pattern. It shows that hand tracking **loads and runs** under the page's security policy, not that it tracks real hands.

## 4. What was verified on 2026-12-23

**Unit tests:** `npm test`, 42 tests, 42 passed. `[RUNTIME]`

**Browser smoke test, final run:** 11 of 11 passed. Raw report: [evidence/2026-12-23-smoke.json](evidence/2026-12-23-smoke.json). Screenshots: [screenshots/README.md](screenshots/README.md). `[RUNTIME]`

| Test | Observed |
|---|---|
| Menu | 6 bundled maps listed |
| Race against AI, 2D view, keyboard | Holding ↑ for 4 s: progress 1,284 units, 194 units/s |
| Pause and results | Pause overlay; results table with 4 rows |
| Race, 3D view, City Circuit, 5 AI | three.js under SwiftShader (software WebGL): 176 draw calls, 132,034 triangles |
| Hand tracking on the fake camera | Model loaded under the CSP; GPU path about 597 ms per frame, so it **switched to the CPU** by itself; 4 fps; no hands found (expected with a test pattern) |
| Mirror AR, hands lost | Camera image behind the transparent 3D view; the solo race paused with "Hands lost" |
| Time trial | A ghost was saved after a finish |
| Split screen, two keyboards | Both cars moved (365 and 257 units) in 2 views |
| Online, host and guest in two windows of one Chrome | The guest's car reached 435 units on the host (its inputs arrived); the guest's online race menu opened while the race went on |
| Map editor | Drew a 5-point loop, set the route ("Track OK: 6488 units × 3 laps"), saved it, test-drove it in 3D |
| Classic pages | All 6 loaded from `/classic/` with no uncaught exceptions |

Other observations from the same run:
- **No requests left this server** (`requestsOutsideThisServer` is empty). The MediaPipe library tried to send usage logging to `https://odml.pa.googleapis.com/v1/log` twice; the page's Content Security Policy blocked it, and Chrome logged the violation ([provenance.md](provenance.md#3c-third-party-libraries-and-model-new-app)).
- Console on the game pages: the two CSP messages above, a MediaPipe info line, and 4 SwiftShader performance warnings. No uncaught exceptions.
- Classic pages: two "404 (Not Found)" messages (URLs not recorded; `[INFERRED]` favicon requests, as on 2026-12-22) and Chrome's autoplay warnings (classic KI-09).

**History of these runs** (same day, all `[RUNTIME]`):
1. First full run with `--evidence`: 10 of 11. The editor's test drive stuck in the countdown, drawing 2 frames in 20 s, although it passed alone. Cause: earlier test windows kept racing and starved Chrome's shared software GPU, and old WebGL contexts weren't released. Kept as [evidence/2026-12-23-smoke-first-run.json](evidence/2026-12-23-smoke-first-run.json).
2. After the fix (`forceContextLoss()`, closing windows after the online test): 11 of 11. From this run on, the GPU→CPU fallback switched every time: GPU frames took 534–597 ms; after the switch the tracker's smoothed time read 257–457 ms at 4–8 fps (the smoothed value still includes GPU frames for a while).
3. After the review fixes listed in [current/known-issues.md](current/known-issues.md#3-found-and-fixed-on-2026-12-23): 11 of 11, saved as the evidence above.
4. Three small edits came after that evidence: the in-app help text for one hand, the host's quit-menu text, and `%` handling in TURN logins. Then `npm test` passed 42 of 42 and a smoke run **without** `--evidence` passed 11 of 11. That run's report stayed in `.smoke/` and isn't stored in the docs.

**Not verified:** real hands, real webcams, phones, gamepads, Safari and Firefox, sound by ear, real GPUs, two devices online, HTTPS on another device, STUN/TURN. Headless timings are not player-facing performance figures.

## 4b. What was verified on 2026-12-26

**Unit tests:** `npm test`, 43 tests, 43 passed. `[RUNTIME]`

**Browser smoke test:** 17 of 17 passed. Raw report: [evidence/2026-12-26-smoke.json](evidence/2026-12-26-smoke.json). The screenshots of this run stayed in `.smoke/` and weren't copied into the docs. `[RUNTIME]`

The eleven tests of 2026-12-23 passed again. The new ones:

| Test | Observed |
|---|---|
| Mode chosen before the map list arrives (network slowed by 1.5 s) | 0 maps at the click; then the set-up screen with 6 maps, Oval Raceway chosen, laps shown; no exceptions |
| Keyboard | Left/A: front wheels −1; Right/D: +1; ↓ reversed to −129; Space used the item; R reset the car; Space and Enter didn't press the pause button |
| Split-screen keys | A/D moved only player 1's wheels, ←/→ only player 2's; Space used only player 1's item, Enter player 2's |
| Gamepad (simulated) | Stick and D-pad: −1 and +1; small stick movement: 0; RT up to about 390 units/s; LT reversed to −129; A used the item; Y reset |
| Touch buttons | All five on screen and on top; automatic gas; ◀ −1, ▶ +1; BRAKE reversed; ITEM used the item |
| Tilt (simulated) | Portrait (angle 0), landscape (90) and landscape turned over (270): tilting right gave +0.71 and left −0.71 at 20° (full lock 28°); arrow buttons hidden |

History of these runs (all `[RUNTIME]`):
1. First run of the five control tests: 5 of 6 with the menu test. The gamepad's reverse check read the speed at the end of a 2.5 s hold; by then the car had backed into the far wall (−4). Sampling showed −129 before the wall. The reverse checks now record the fastest reverse speed during the hold.
2. Next run: the gamepad's reset check failed on speed (the car had only reached 26 units/s, the check wanted 60) although Y had reset it. The reset checks now look for the 2 s "ghost" time that only a reset sets.
3. The test of choosing a mode early failed with `state.builtin is not iterable`, the same error first seen while testing the hand recorder. After the fix ([current/known-issues.md](current/known-issues.md#3b-found-and-fixed-on-2026-12-26)) it passed, and the full run passed 17 of 17.

## 4c. What was verified on 2026-12-27 (visual overhaul, D-009)

Work follows [blueprint/2026-12-27-visual-overhaul-plan.md](blueprint/2026-12-27-visual-overhaul-plan.md). Results are added here task by task.

**Wider roads (plan Task 1):**
- `npm test`: 46 of 46 passed. `[RUNTIME]` The three new tests check the new widths, check that no building centre stands on a road, and check that AI cars finish both sprints.
- The first rebuild made a different City Circuit loop (8,687 units). On it, only 2 to 4 of 6 AI cars finished (seeds 3, 5 and 7), and the existing test "AI finishes a race on every bundled circuit" failed. The loop is now chosen at the classic width, as before ([current/maps-and-editor.md §5.2](current/maps-and-editor.md#52-how-scriptsbuild-mapsmjs-builds-them)). With that, 6 of 6 AI cars finished every seed in about 56 s. `[RUNTIME]`
- Browser smoke test: 17 of 17 passed on the fourth run. `[RUNTIME]`
  - Two earlier full runs failed different cases: split screen, and online guest input. Run alone, those cases passed with wide margins.
  - The machine was busy at the time: about 39% CPU from programs outside the test, including the owner's own Chrome and a remote-desktop app. Under SwiftShader the races advanced about 1 s of race time in 3 s of real time.
  - Both cases now wait for 3 s of race time instead of 3 s of real time. The rebuilt maps have the same or fewer buildings and trees than before, so the change didn't make drawing heavier. `[RUNTIME]`
- Screenshots: [City Circuit, 3D](evidence/2026-12-27-roads/city-circuit-3d.png), [Oval, 2D](evidence/2026-12-27-roads/oval-2d.png), [Serpentine, split screen](evidence/2026-12-27-roads/serpentine-split-3d.png).

**Screens: map outlines, shared style, set-up cards, hand check (plan Tasks 2 to 5):**
- `npm test`: 51 of 51 passed. `[RUNTIME]` New: four tests in `tests/ui.test.mjs` (track outlines and the map-card pictures) and "hand check list: seen, level and ready follow the hands; calibrating blocks ready" in `tests/hands.test.mjs`.
- New browser smoke cases `[RUNTIME]`:
  - "screens: every main-page screen fits 1280x720 without scrolling". It measures each screen and the scroll height inside its panel, with the graphics options open. It **fails on one screen**: Settings is 76 px too tall. The plan restyles Settings in Task 7; until then this case stays red.
  - "screens: nothing overflows sideways on phones (390x844, 844x390)": passed.
  - "menu: keyboard reaches every mode card and button with a visible focus outline": passed.
  - "set-up: map cards have outlines, an old custom map shows and races": passed. A custom map saved the old way (width 100, no outline) shows as a card with an outline, marked "Custom", and a 2D race on it starts and moves.
- Full smoke run after Task 4: 20 of 21 passed; the failure is the Settings fit above. `[RUNTIME]`
- After Task 5, the menu, hand and screen cases: 6 of 7 passed, with the same one failure. The hand cases still reach the race with the fake camera. `[RUNTIME]`
- Screenshots: [menu](evidence/2026-12-27-screens/menu.png), [editor with the shared style](evidence/2026-12-27-screens/editor-shared-style.png), [race set-up with map cards](evidence/2026-12-27-screens/setup.png), [hand check](evidence/2026-12-27-screens/calib.png).

**Race HUD (plan Task 6):**
- New smoke case "HUD: minimap and panels stay off the road ahead". It starts a 3D race on Oval Raceway with five AI cars and checks that no HUD panel enters the middle of the screen (30–70% across, 35–85% down), that the minimap is at the top right, that the speed bar exists, that the best lap has its own line, and that the empty item frame shows. `[RUNTIME]`
  - Before the change it failed: the minimap was over the road at the bottom centre, and the speed bar, best-lap line and empty item frame were missing.
  - After the change it passed.
- Full smoke run: 21 of 22 passed; the failure is still the Settings fit (Task 7). Split screen, mirror AR and online races still show their HUDs. `[RUNTIME]`
- Screenshots: [single player](evidence/2026-12-27-screens/race-hud.png), [split screen](evidence/2026-12-27-screens/split-hud.png).

**Pause, results podium, settings and help (plan Task 7):**
- The "pause, results screen" case now also checks the podium and the new **Change map** button. Two AI cars are marked finished by a test hook first, because the race ends as soon as the human player finishes; without that, only one car would finish and the podium order would never be tested. `[RUNTIME]`
  - Before the change: the podium was empty with 3 finishers (failed).
  - The first version of the button was hidden in local races too (the check was for "any role", and local races have the role `local`): the added assertion failed, the check was corrected, and it passed.
  - After the change: podium steps in the order 2, 1, 3 (the winner in the middle), and Change map shown.
- The screen-fit case now passes for **all six screens** at 1280×720 (Settings went from 76 px too tall to 0, with two columns). It also saves pictures of Settings and Help, and opens Settings through its real button so the fields are filled. `[RUNTIME]`
- Full smoke run: **22 of 22 passed**. `[RUNTIME]`
- Screenshots: [results with podium](evidence/2026-12-27-screens/results.png), [settings](evidence/2026-12-27-screens/settings.png), [help](evidence/2026-12-27-screens/help.png), [pause](evidence/2026-12-27-screens/pause.png).

**Add-ons and art (plan Task 9):**
- New unit tests in `tests/vendor.test.mjs` (5): failed first (module not found), then passed. One check from the plan failed against three.js itself: its add-ons carry doc comments like "@three_import import { X } from 'three/addons/…'"; the test now ignores comments. `npm test`: 56 of 56. `[RUNTIME]`
- `npm run vendor`: "addons: 15 files", 20 "art … verified" lines, "manifest written"; no add-on keeps a bare 'three' import. The failure path was tried with one file removed and Poly Haven blocked: one warning, no manifest, exit 0. Files and checksums: [provenance.md §3d](provenance.md#3d-art-files-cc0-d-009-visual-overhaul). `[RUNTIME]`

**Photo art: loader, sky lighting and road (plan Task 10):**
- Four new smoke cases: a Medium race loads the art from this server only and uses it; with every art file blocked, and with only the asphalt normal map blocked, the race uses the code-made look with a warning and no errors (and the set-up screen shows the missing-files note); drawing 30 frames while paused leaves the race state unchanged. The first three failed before the change (`artLoaded` undefined, no note) and the fourth passed, which confirmed the test itself. After the change all four passed. `[RUNTIME]`
- Under SwiftShader the first frame with the photo art takes 5–7 s, and frames come at 1–2 a second with or without the art. A Medium 3D race reached GO about 19 s after Start (about 10 s with the art blocked), so the smoke test now waits up to 45 s for GO in 3D races. That is the software renderer's cost, not a player's: on the real GPU see 4d. `[RUNTIME]`
- The first full run after the change: 16 passed, 10 failed. The art cases had saved Medium as the quality, so every later 3D race (hand check, split screen) also drew the photo art at 1–2 frames a second, missed its 20 s wait for GO and was left running; from the gamepad case on, Chrome stopped answering ("CDP timeout"). The cases about controls, flows and layout now race at **Low** (the code-made look, no art). The art is covered by the default-quality 3D case (Auto) and the four art cases. Split screen, the hand check and the editor test drive with the photo art are therefore not covered by the smoke test. `[RUNTIME]`
- Full smoke run after that: **26 of 26 passed**, in about 7½ minutes (the 3D cases with the photo art take 17–90 s each under SwiftShader). `[RUNTIME]`
- Screenshot: [Medium race with the photo sky and road](evidence/2026-12-27-screens/race-3d-art.png).

**Scenery: grass, pavements, kerbs, buildings, trees (plan Task 11):**
- New unit tests in `tests/render.test.mjs` (4): failed first (module not found), then passed. The plan's kerb test checked the side against the sign of `curv`, which the track stores unsigned, so it could never catch a kerb on the wrong side; the test now checks the inside geometrically and adds Figure Eight (corners in both directions, one across the start). Its first short-corner case passed for the wrong reason (its points were on one line, so nothing turned); it now uses a real arc, with a longer arc as a control. `npm test`: 60 of 60. `[RUNTIME]`
- Screenshots on the real GPU (headless Chrome, 1280×720, a scratch script that places the car mid-bend): City Circuit at Medium shows plaster and brick buildings, sky-blue glass, pavements with a lighter kerb edge and a corner kerb; the Oval at Medium shows the kerb on the inside of the bend; at Low both look as before. First looks showed brown grass (the grass photo is mostly soil) and black windows (dark mirror glass); both were changed and shot again. No console errors or exceptions. `[RUNTIME]`
  - [City Circuit, Medium](evidence/2026-12-27-3d/city-circuit-medium.png), [City Circuit corner, Medium](evidence/2026-12-27-3d/city-circuit-medium-at44.png), [Oval bend, Medium](evidence/2026-12-27-3d/oval-raceway-medium-at130.png), [City Circuit, Low](evidence/2026-12-27-3d/city-circuit-low.png), [Oval bend, Low](evidence/2026-12-27-3d/oval-raceway-low-at130.png).
  - In the smoke test's "race in the 3D view" case (City Circuit, default quality, same view), triangles per frame went from 124,896 to 234,092 (mostly window panes) and draw calls from 182 to 192. Low on the real GPU: about 46,000 triangles. The frame-rate effect is measured with Auto (plan Task 13). `[RUNTIME]`
- Full smoke run: **26 of 26 passed** (about 8½ minutes). `[RUNTIME]`
- Not right yet: the cone-shaped trees look pale under the sky light. Left for the final-look task (18); the sunset task (16) did not change the trees.

**Original cars (plan Task 12):**
- New smoke case "3D: every car style builds at the physics size with the renderer contract": it failed first (`/src/render/cars.js` not found), then passed. Every style at both detail levels measures 49.5–50.3 long and 30 wide (the physics car is 50 × 30), with four wheels, two steerable front pivots, the flame, the shield and the brake-light material. `[RUNTIME]`
- Close-ups on the real GPU at Medium (camera placed by a scratch script, the player's own car hidden): [side by side](evidence/2026-12-27-3d/cars-lineup.png), [coupe](evidence/2026-12-27-3d/cars-coupe.png), [hatch](evidence/2026-12-27-3d/cars-hatch.png), [GT](evidence/2026-12-27-3d/cars-gt.png), [GT from behind](evidence/2026-12-27-3d/cars-gt-rear.png). No badges or grilles; none of them reads as a real make. The three shapes are easy to tell apart from the side, less so from the front. No console errors or exceptions. `[RUNTIME]`
- In the "race in the 3D view" case (City Circuit, six cars): 224 draw calls and 249,068 triangles per frame, against 192 and 234,092 after Task 11. Each car is now 15 meshes (17 for a GT) instead of 13. `[RUNTIME]`
- The first full smoke run after the change: 25 of 27. The hand-tracking case timed out ("CDP timeout") and mirror AR missed GO. The cause was the test, not the game: the case "rendering does not change the race state" (Task 10) draws 30 full-size frames at once, and with Task 11's scenery each costs SwiftShader about 2–2.5 s, so the page stopped answering for more than 60 s afterwards. Low-detail cars gave the same stall, so it is not the new paint. A Medium race also needs about 45–50 s to reach GO under SwiftShader now (the countdown moves at most 0.25 s per frame). The 30 frames are now drawn into a 128 × 72 corner (the stall drops to about 12 s), and the smoke waits up to 90 s for GO in 3D races (was 45 s). Those four cases then passed. `[RUNTIME]`
- Full smoke run after that: **27 of 27 passed** (about 11½ minutes). `[RUNTIME]`

**Auto quality (plan Task 13, 2026-12-28):**
- New unit tests in `tests/quality.test.mjs` (5): failed first (module not found), then passed. `npm test`: 65 of 65. `[RUNTIME]`
- The "race in the 3D view" smoke case now also checks, after 10 s of racing on Auto, that Auto runs the race and the view is at the saved step (or step 0). With Auto switched off for a trial run it failed ("auto": false); with it on it passed. `[RUNTIME]`
- Under SwiftShader that race drew 30 frames in about 15 s. Every frame is over Auto's 250 ms hitch limit, so Auto doesn't step in the smoke test (the plan expected it to). The steps were checked on the real GPU instead (4d-3). `[RUNTIME]`
- Full smoke run: **27 of 27 passed** (about 11 minutes). `[RUNTIME]`

**The menu's 3D scene (plan Task 14, 2026-12-28):**
- Two new smoke cases.
  - "menu: 3D scene runs on the menu and stops when leaving it" failed first ("timed out waiting for menu scene frames"), then passed.
  - "menu: 20 round trips to set-up leak no WebGL contexts" (the plan's Review Focus #2) passed before and after, with no "too many active WebGL contexts" or "context lost" message. Before the scene existed it had nothing to catch. `[RUNTIME]`
- **The early-click case broke.** Once the scene was in, "menu: choosing a mode before the map list has arrived" failed in 3 runs of 3 ("timed out waiting for app started").
  - Cause: the case before it ends by going to set-up and back, which restarts the scene. The slowed reload then waited behind the new scene's first frame. A scratch measurement showed the new page appearing after 17 s and the app starting after 30.5 s, over the 30 s limit.
  - On the real GPU the same restart froze the page for 1.4–1.9 s.
  - The fix is `View3D.warmUp` ([current/rendering-and-audio.md §2.6a](current/rendering-and-audio.md#26a-the-menus-3d-scene-plan-task-14-2026-12-28)), not a change to the test. After it, the case passed (24 s) and the longest block per return on the real GPU was 0.24–0.49 s. `[RUNTIME]`
- **The menu cases got faster:** the keyboard case went from 27–31 s to 7 s, and the 20 round trips from 42–45 s to 25 s. `[RUNTIME]`
- **One test-hook change** (a ledger ruling): `window.__hgrcAttract.frames` counts frames across scene starts. The plan's restart check compares against the previous scene's count, and counting from 0 needed 7 or more new frames within 10 s under SwiftShader. `[RUNTIME]`
- `npm test`: 67 of 67 after moving the race helpers to `raceSetup.js`. `[RUNTIME]`
- **Screenshots on the real GPU** (Medium, 1280×720, made with a scratch script).
  - The first set showed the plan's camera hiding the leader behind the mode cards (it was centred) and often standing against a building wall: Oval Raceway's buildings are 136–233 units tall, and the camera sat at height 90 and radius 260.
  - After two changes, the leader is framed low on the right and the camera stops in front of walls: [menu-3d.png](evidence/2026-12-27-screens/menu-3d.png), [menu-3d-later.png](evidence/2026-12-27-screens/menu-3d-later.png).
  - The wall test has a unit test (`rayClearance` in `tests/render.test.mjs`). It failed first ("does not provide an export named 'rayClearance'"), then passed. `npm test`: 68 of 68. `[RUNTIME]`
- Full smoke runs: **29 of 29 passed** before the camera changes and again after them (about 10 minutes of cases each), with no page exceptions. `[RUNTIME]`

**Effects: bloom, the speed effect and anti-aliasing (plan Task 15, 2026-12-28):**
- Two new smoke cases, "3D effects: Medium has bloom, speed and FXAA; split screen and AR have no speed effect" and "3D effects: resizing mid-race keeps the effects the size of the canvas" (Review Focus #1: 1000×700, then 1280×720 at pixel ratio 1.5, giving a 1600×900 canvas and targets, then 800×600). Both failed first ("Medium passes: null"; "Cannot read properties of undefined (reading 'size')"), then passed. The mirror AR case also checks that AR has no effects. `[RUNTIME]`
- Run alone, the mirror AR case missed its 20 s wait for GO. In that run it was the first case to start hand tracking, and the tracker's first GPU detection blocks the page for several seconds (KI-53). In the full suite it passed. `[RUNTIME]`
- Full smoke run: **31 of 31 passed**, about 13 minutes of cases (10 before). The effects make SwiftShader slower. `[RUNTIME]`
- After that run, `renderer.info` was changed to count whole frames, because the 3D race case read 1 draw call. That case was run again alone and passed: 240 draw calls, 249,084 triangles. `[RUNTIME]`
- Real GPU: see [current/rendering-and-audio.md §2.7a](current/rendering-and-audio.md#27a-effects-bloom-the-speed-effect-and-anti-aliasing-plan-task-15-2026-12-28) and [evidence/2026-12-28-perf-effects.json](evidence/2026-12-28-perf-effects.json). `[RUNTIME]`

**Sunset (plan Task 16, 2026-12-28):**
- Two new smoke cases. "3D: sunset loads the sunset sky and lights the windows" (Oval Raceway, Medium, Sky: Sunset) checks the sky, the lit windows, the photo art, the sunset photo's download, exposure 0.9 and headlight glow 3 on every car. It failed first: `{"sky":"sunset","lit":false,"art":true,"exposure":1.05,"head":[null,null],"sunsetFile":true}`. "menu: the 3D scene keeps the day sky when the setting is sunset" (saved setting Sunset and Medium, then a reload) checks that the menu downloads the day photo and not the sunset one. It failed first: `{"skies":[".../vendor/assets/sky-sunset-2k.hdr"]}`. Both then passed. `[RUNTIME]`
- The plan expected the first case to fail on `v.sky` being undefined; `sky` has existed since plan Task 10, so it failed on the lit windows instead.
- Real-GPU screenshots (Medium, 1280×720): with only the plan's values (exposure 0.9) the picture was washed out almost to white, with and without bloom. The sunset photo was then measured and dimmed ([current/rendering-and-audio.md §2.1b](current/rendering-and-audio.md#21b-sunset-plan-task-16-2026-12-28)). After that: [City Circuit at sunset](evidence/2026-12-27-3d/race-sunset-city-circuit.png), [Oval Raceway at sunset](evidence/2026-12-27-3d/race-sunset-oval-raceway.png). No shadow acne with the low sun. `[RUNTIME]`
- `npm test`: 68 of 68 (no unit test changed). `[RUNTIME]`
- After that, the day sun was turned to where the day photo's sun is, as the design asks (5.3.2). "3D: Medium race loads the art from this server only and uses it" now also checks the sun's direction (azimuth 34.3°, 47.9° up, within 1°). It failed first (`{"az":-146.3,"el":59}`), then passed. The sunset case checks 36.8° and 12° the same way. Day screenshots on the real GPU: [City Circuit](evidence/2026-12-27-3d/race-day-city-circuit.png), [Oval Raceway](evidence/2026-12-27-3d/race-day-oval-raceway.png). `[RUNTIME]`
- Full smoke run (before the day sun change): **32 of 33 passed**, about 19 minutes of cases. The PC was busy with other programs (about 78% CPU with no test running), and every case ran slower than in the Task 15 run. `[RUNTIME]`
  - The failure was "menu: 3D scene runs on the menu and stops when leaving it": its 10 s wait for the scene to restart ran out. Run alone it failed once and passed once. The restart then took 8.6 s and 9.6 s, so 10 s was too tight under SwiftShader on a busy PC. Task 16 changes nothing on the menu's day-sky path.
  - The wait is now 30 s, the same as the first start in that case, and the case reports the restart time (`restartMs`). It then passed twice alone. `[RUNTIME]`

**Skid marks and sparks on High (plan Task 17, 2026-12-28):**
- New smoke case "3D extras: High lays skid marks and throws sparks from wall hits" (Oval Raceway, High). With the race paused, it draws one frame with the player's car sliding (steering 1, speed 300, put back afterwards) and checks for skid marks; it sends the view a wall hit and checks for sparks; then it puts a `hit` event in the race and waits for the session to hand it to the view. The Medium effects case now also checks that Medium has no extras. Both failed first (`{}` and `{"fx":false}`: no extras yet), then passed: `{"fx":true,"skids":2,"sparks":40}`. `[RUNTIME]`
- The plan's version drove into the wall with the keyboard for 3 s. High under SwiftShader draws about one frame a second, and the session advances the race at most 0.25 s per frame, so a driven slide would take tens of seconds and depend on timing. The real drive was checked on the real GPU instead: [skid marks](evidence/2026-12-27-3d/high-skids.png), [sparks](evidence/2026-12-27-3d/high-sparks.png) (6 hits, up to 45 sparks at once, 38 mark pieces). `[RUNTIME]`
- `npm test`: 68 of 68. `[RUNTIME]`
- Full smoke run (after Tasks 16 and 17, with the day sun change): **34 of 34 passed**, about 12 minutes of cases, with no requests to other hosts. The menu scene's restart took 10.0 s, so the old 10 s wait would only just have passed. `[RUNTIME]`

**Final checks (plan Task 18, 2026-12-28):**
- `npm test`: 68 of 68. `npm run smoke -- --evidence`: **34 of 34 passed**, 712 s of cases, no requests to other hosts ([evidence/2026-12-28-smoke.json](evidence/2026-12-28-smoke.json); screenshots `docs/screenshots/2026-12-28_*.png`). `npm run docs:check`: 1,735 links, all resolve. `[RUNTIME]`
- Doc line links: about 180 links into `app.js`, `view3d.js`, `build-maps.mjs`, `smoke.mjs`, `vendor.mjs`, `storage.js`, `handTracker.js` and `hud.js` still pointed at line numbers from before the files grew. `docs:check` can't see this, because the old lines still exist. They now point at the current lines, and each target's text was checked against its sentence. `[CODE]`
- Race screenshots at each level on the real GPU (City Circuit, day sky, 1280×720, about 150 km/h): [Low](evidence/2026-12-27-3d/race-level-low-city-circuit.png), [Medium](evidence/2026-12-27-3d/race-level-medium-city-circuit.png), [High](evidence/2026-12-27-3d/race-level-high-city-circuit.png). On a straight, Medium and High look alike: High's extras show only when sliding or hitting a wall ([High extras](evidence/2026-12-27-3d/high-skids.png)). `[RUNTIME]`
- Frame rates and the time to start a race: [§4d-4](#4d-4-final-measurements-2026-12-28-plan-task-18).

**Final review and its fixes (2026-12-28):**
- **The review:** a fresh reviewer read the whole overhaul (`ac6babe..395fd96`). It found nothing critical and six important issues; the fixes are listed in [current/known-issues.md §3d](current/known-issues.md#3d-found-by-the-final-review-of-the-visual-overhaul-and-fixed-on-2026-12-28).
- **New and changed tests, each failing first:** `[RUNTIME]`
  - "3D: quitting while a race is still loading stops that race" failed with `{"running":true,"frame":3,"view":true,"hud":2}`, then passed.
  - "3D: warmUp compiles the scene shaders that the effects draw with" failed: 13 scene shaders were compiled again in the first frame. It then passed with none.
  - "set-up: choosing Auto again forgets the step Auto saved" failed with `{"step":4}`, then passed.
  - The two unit tests in `tests/storage.test.mjs` failed first (`'medium'` instead of `'auto'`), then passed.
- **The WebGL context test** "menu: 20 round trips to set-up, and 3D races, leak no WebGL contexts" was rewritten so that it can fail. It passed on the game's code: 49 contexts made, none lost by force, 1 alive. With the menu scene's release removed on purpose, it failed: 4 contexts lost by force, 16 alive, and Chrome's "Too many active WebGL contexts" warning. `[RUNTIME]`
- **The menu scene's freeze on the real GPU,** alternating between the two versions: the longest block per return was 0.25–0.53 s with the fix and 0.36–0.81 s without it ([evidence/2026-12-28-menu-freeze-warmup-fix.json](evidence/2026-12-28-menu-freeze-warmup-fix.json)). `[RUNTIME]`
- **The full run after the fixes:** `npm test` 70 of 70; `npm run smoke -- --evidence` **37 of 37**, about 19 minutes of cases on a busy PC, with no requests to other hosts; `npm run docs:check` 1,776 links, all resolve. `[RUNTIME]`

## 4d. Performance on this PC (2026-12-27, plan Task 8)

Measured with `scripts/perf.mjs` on the owner's PC: Chrome 159, headless but on the **real GPU**: "ANGLE (Intel, Intel(R) Graphics (0x0000A7AC) Direct3D11 vs_5_0 ps_5_0, D3D11)". City Circuit, 3D view, the player plus 5 AI cars, keyboard driving, 20 s per level, 1280×720. Hand tracking runs on Chrome's fake camera. The fake camera shows no hands, so the tracker runs palm detection on every frame, its most expensive path: a worst case for the tracker. `[RUNTIME]`

| Level | Frames per second, tracking on | 95% of frames within | Hand-tracking frames per second | Frames per second, tracking off |
|---|---|---|---|---|
| Menu (no race) | 31.2 | 50 ms | 31.4 | – |
| Low | 30.9 | 49.9 ms | 31.1 | 59.7 |
| Medium | 30.1 | 50.0 ms | 30.8 | 60.0 |
| High | 29.7 | 50.0 ms | 29.9 | 60.0 |

Evidence: [tracking on](evidence/2026-12-27-perf-baseline.json), [tracking off](evidence/2026-12-27-perf-baseline-no-tracker.json).

What this shows `[RUNTIME]`:
- **Hand tracking, not graphics, sets the frame rate today.** Without tracking, every level runs at 60 fps, the display's limit. With tracking, every level, and even the menu, runs at about 30 fps.
- Each detection takes about 30 ms on the GPU and runs on the page's main thread for every camera frame (about 30 a second), so little time is left for drawing (KI-52).
- The first detection on the GPU took **9–15 s** in every run, then 25–32 ms each (KI-53).
- The quality level barely changes anything yet (30.9 → 29.7 fps): there is room on the GPU for the realistic 3D work, but the target "at least 45 fps at Medium with tracking on" from the design can't be reached by graphics settings alone (question Q-19).

**Found while measuring: hand tracking stalled on the GPU path (KI-51, fixed).** The first baseline run showed 60 fps with tracking on, but the tracker had processed only one frame. A diagnostic run showed the camera video kept playing while the tracker's `requestVideoFrameCallback` stopped firing after the GPU path's ~10 s first detection; with the video inside the page it never fired. Ten direct detections took 10,344 ms for the first and 25–32 ms for each of the others, so the GPU itself worked. On the CPU path the callback kept firing (10–12 frames a second, about 90 ms each). The tracker now uses `requestAnimationFrame` ([handTracker.js:152-156](../src/input/hands/handTracker.js#L152-L156)). `perf.mjs` now fails if tracking stalls: before the fix it reported "hand tracking stalled: 0 frames in 5 s (GPU)", after it 32 tracking frames a second. Whether a visible (not headless) Chrome window had the same stall is **UNKNOWN**. `[RUNTIME]`

### 4d-2. Early check with the photo art (plan Task 10, the performance gate)

Same set-up, Medium only, taken one run after another over about 25 minutes in the afternoon. The PC's own load changed a lot between runs: tracking alone on the menu ranged from 28.5 to 51.2 fps (31.2 in the morning baseline). So the runs alternate between looks, and the table gives each look's spread and median rather than one number. All 14 runs: [evidence/2026-12-27-perf-prototype-runs.json](evidence/2026-12-27-perf-prototype-runs.json). `[RUNTIME]`

| Medium, tracking on | Runs | Frames per second | Median | Hand-tracking fps, median |
|---|---|---|---|---|
| Code-made look (art blocked) | 5 | 45.9, 43.4, 42.4, 40.1, 19.4 | 42.4 | 41.5 |
| Photo art | 5 | 25.0, 44.2, 26.6, 47.7, 35.5 | 35.5 | 35.1 |
| Photo art, shadows off and pixel ratio 0.94 (what Auto's step 4 will give) | 3 | 45.0, 41.0, 46.6 | 45.0 | 44.1 |
| Photo art, tracking **off** | 1 | 59.4 (the screen's limit) | – | – |

What this shows `[RUNTIME]`:
- Without tracking the photo look runs at 60 fps. With tracking it is about 16% slower than the code-made look at the median, and two of five runs fell to 25–27 fps. That misses the gate the plan set before Task 11 (with tracking, at most 10% slower and at least 28 fps).
- With shadows off and pixel ratio 0.94 it matches the code-made look (45 vs 42 fps median; tracker 44 vs 42). That passes, so work continues with Task 11. On this PC, Auto (plan Task 13) will need to step down to at least that level while hand tracking runs, and the final run (plan Task 18) checks it again.
- The code-made look also had one bad run (19.4 fps), so single runs say little on this PC; compare runs taken next to each other.
- In headless Chrome the device pixel ratio is 1, so Medium's pixel-ratio cap (1.25) changes nothing here; step 4's 0.94 lowers the resolution only slightly. Turning shadows off is the main saving.

### 4d-3. Auto quality on this PC (2026-12-28, plan Task 13)

Same set-up as 4d: `scripts/perf.mjs`, headless Chrome 159 on the real Intel GPU, City Circuit, the player plus 5 AI cars, hand tracking on Chrome's fake camera. The fake camera shows no hands, so the tracker runs palm detection on every frame: its slowest path. All runs: [evidence/2026-12-28-perf-auto.json](evidence/2026-12-28-perf-auto.json). `[RUNTIME]`

Three Auto races in a row, 30 s each (each race starts at the step the one before saved):

| Run | Frames per second | Hand-tracking fps | Step at the end | Saved for the next race |
|---|---|---|---|---|
| Tracking alone, on the menu | 27.0 | 27.6 | – | – |
| Auto, first race (Medium, photo art) | 20.3 | 21.9 | 4 | 5 (Low) |
| Auto, second race (Low) | 24.1 | 24.6 | Low | 5 |
| Auto, third race (Low) | 23.8 | 24.2 | Low | 5 |

Then Medium held at step 4 (`--query perfStep=4`) against Low, alternating, 20 s each:

| Tracking on | Run 1 | Run 2 | Tracking alone on the menu, before each run |
|---|---|---|---|
| Medium at step 4 (photo art, shadows off, 0.75 resolution) | 34.1 fps | 23.0 fps | 24.3, 24.8 fps |
| Low (code-made look) | 21.9 fps | 23.8 fps | 31.6, 26.0 fps |

What this shows `[RUNTIME]`:
- With tracking on, the hand tracker sets the frame rate (35–40 ms per detection, on the page's main thread), not the graphics. Low is no faster than Medium at step 4, and neither comes near 45 fps.
- So Auto, which steps down whenever frames average over 22 ms, walks all the way to Low on this PC: the player loses the photo look and nothing gets smoother. That misses the design's target "Auto settles above Low (step 4 or better)". For that case the design says to stop and ask the owner: question Q-20 in [open-questions-and-assumptions.md](open-questions-and-assumptions.md).
- The tracker was slower than in the morning baseline of 2026-12-27 (24–32 fps alone against 31; 35–40 ms per detection against 25–32), so the PC was busier. Real hands in view may track faster than the fake camera; only a play-test shows that.

**After the owner's decision (D-010): Auto leaves out hand-tracking time.** Two new unit tests failed first (45 ms frames with 35 ms of tracking stepped all the way to Low), then passed; `npm test` 67 of 67. The first version counted only the race's own tracker, and perf.mjs's tracker is a separate one (the race is driven by keyboard), so Auto still went to Low (19.3 fps, saved Low). Now every tracker on the page adds to one total. Two Auto races in a row, 30 s each, tracking on: `[RUNTIME]`

| Run | Frames per second | Hand-tracking fps | Step at the end | Saved |
|---|---|---|---|---|
| Tracking alone, on the menu | 25.3 | 25.2 | – | – |
| Auto, first race | 21.4 | 21.8 | 0 (full photo look) | nothing (no step) |
| Auto, second race | 20.4 | 20.9 | 0 | nothing |

So with hand tracking Auto now keeps the photo look, at about the frame rate Low gave (22–24 fps). The design's 45 fps target with tracking is still out of reach on this PC (Q-19).

### 4d-4. Final measurements (2026-12-28, plan Task 18)

**Set-up:** the same as 4d.
- Headless Chrome 159 on the real Intel GPU, 1280×720.
- City Circuit, the player plus 5 AI cars, keyboard driving.
- Hand tracking on Chrome's fake camera, which shows no hands, so every frame takes the tracker's slowest path.
- 30 s per level, with every change up to plan Task 17.
- The menu now runs its own 3D scene (plan Task 14), so `perf.mjs` measures tracking alone on the set-up screen instead of the menu.
- Evidence: [tracking on](evidence/2026-12-28-perf-final.json), [tracking off](evidence/2026-12-28-perf-final-no-tracker.json). `[RUNTIME]`

| Level | Frames per second, tracking on | 95% of frames within | Hand-tracking fps | Photo art | Frames per second, tracking off | 2026-12-27 baseline, tracking on (4d) |
|---|---|---|---|---|---|---|
| Tracking alone (set-up screen) | 29.8 | – | 29.8 (32.3 ms per detection) | – | – | 31.2 (menu); tracker 31.4 |
| Low | 30.5 | 50.0 ms | 30.7 | no | 59.9 | 30.9 |
| Medium | 28.7 | 50.1 ms | 29.2 | yes | 59.9 | 30.1 |
| High | 27.5 | 50.1 ms | 28.1 | yes | 60.0 | 29.7 |
| Auto | 29.8 | 50.1 ms | 30.1 | yes, step 0 | 59.6 | – |

**Time from clicking Start to the race's first frame:**
- Measured with a scratch script that watches every animation frame, three rounds each.
- "Before" is commit ac6babe, the last one before the visual overhaul, run from a temporary worktree that was removed afterwards. Its Medium is the old code-made look with shadows.
- The PC was busy with other programs (about 78% CPU with no test running).
- Evidence: [evidence/2026-12-28-start-times.json](evidence/2026-12-28-start-times.json). `[RUNTIME]`

| Case | Before | After | Longest freeze after |
|---|---|---|---|
| Low | 0.71–0.90 s | 0.79–0.94 s | 0.40–0.73 s |
| Medium, photo art already loaded by the menu's 3D scene | 0.83–0.93 s (2.3 s in the first, cold round) | **1.87–2.15 s** | 1.46–1.66 s |
| Medium, menu scene never ran (renderer saved as 2D first, so the race loads the art itself) | – | 2.6–2.8 s; 11.4 s in the first, cold round | 1.6 s; 8.2 s cold |

**Against the design's targets:** `[RUNTIME]`

| Target | Result | Met? |
|---|---|---|
| Low no slower than today's Low | 30.5 against 30.9 fps. Tracking alone was 29.8 against 31.4, so the PC was a little busier. | Yes, within the run-to-run spread |
| Medium, or the Auto step, at least 45 fps with tracking on | Medium 28.7, Auto 29.8 | **No** (Q-19, KI-52) |
| Auto settles above Low (step 4 or better) | Step 0, the full photo look | Yes, since D-010 |
| Hand tracking at most 10% below the baseline | Alone 29.8 against 31.4 fps (−5%); 28.1–30.7 fps in races | Yes |
| First race start, after the menu has loaded the art, at most 1 s slower | +1.03 s at the median (1.96 s against 0.93 s); +0.95 to +1.3 s across rounds | **Just over** (KI-55) |

**What this shows:** `[RUNTIME]`
- **Hand tracking still sets the frame rate** (KI-52). With tracking off, every level runs at the screen's 60 fps, with 95% of frames within 16.9 ms. With it on, every level, Low included, runs at 27–31 fps. The photo look costs 2–3 fps against Low with tracking on, and nothing with it off.
- **Why the plan's graphics levers were not tried:** the plan's levers for a missed target are a lower bloom resolution, a cheaper speed effect, and fewer trees and windows on Medium. None of them can help: Low draws far less than any of them would save, and it doesn't pass 31 fps either. The ways out are in Q-19: detecting hands in a Web Worker, or less often.
- **The slower start is the race's first frame.** It compiles the shaders and uploads the photo textures (KI-55); the countdown is running then. If the menu's scene never ran, the race also fetches and prepares the art: 11 s on the first, cold run and about 2.7 s after that.

## 4e. What was verified on 2026-12-28 and 2026-12-29 (speed and steering, D-011)

- **Unit tests:** `npm test` 97 of 97. The new ones failed first. `[RUNTIME]`
- **New or changed browser cases:** `[RUNTIME]`
  - "set-up: race speed is on the set-up screen…" checks the Medium default, that no two options overlap (it failed first with `row-speed x row-laps`) and that Slow slows the player and the AI cars. It runs without pickups and allows a small overshoot, because a bump from another car can push a car just past its top speed.
  - The two-tab online case also checks that the guest races at the host's race speed. It failed when the field was left out of the start message.
  - "hand check: holding both hands level starts the race by itself, without a click" feeds two synthetic open hands to the steering code. It failed first, then passed. It also drops the hands, and turns them, during calibration: no race may start. With that check switched off, the race started with the hands turned.
  - "hand check: leaving while hand tracking still loads keeps the camera off" failed with the fix switched off (the camera was on), then passed.
  - "settings: Steering sensitivity replaces the full-lock angle…" was written after its code, so it was never seen failing. Its unit tests were.
- **Three browsers at once (`--parts`), 2026-12-29:** 32 of 40. Six of the eight failures were load, start or DevTools timeouts, or a game that drew no frame between two checks. The other two (hand check, mirror AR) were a fault in the hand-check case: with hand tracking already loaded, it switched detection off before detection had started. That failed again with one browser in the same order, and passed after the case was corrected.
- **One browser at a time (`--evidence`), the same day, on the final code:** 41 of 41 passed, 599 s of cases, no page exceptions and no requests to other hosts ([evidence/2026-12-29-smoke.json](evidence/2026-12-29-smoke.json); screenshots `docs/screenshots/2026-12-29_*.png`). `[RUNTIME]`
- **Not checked:** real hands. How much closing the hands brakes, and how early the gas eases off, are first guesses.

## 4f. The hosted copy (D-012)

- **Address:** https://hgrc-sigma.vercel.app, on Vercel. It serves only what a player needs: `index.html`, `editor.html`, `src/`, `vendor/`, `maps/`, `classic/` and `styles/` (166 files, about 61 MB), with the same security headers as [server/server.mjs](../server/server.mjs). `docs/`, `server/`, `tests/` and `scripts/` are not uploaded.
- **Checked on 2026-12-29:** all 166 files are identical to the code of `f64c664`. In headless Chrome on the real GPU, with two synthetic hands, a 3D race at Medium started 2.6 s after the hands appeared, without a click, and the car reached 121 km/h with no exceptions. `[RUNTIME]`
- **What doesn't work there:** online rooms. They need the game's own server to pass the connection messages, and Vercel only serves the files. Everything else runs in the player's browser.
- **To update it:** copy the changed files into the folder that is linked to the Vercel project, then run `vercel deploy --prod` there. The game folder itself is not linked.
- **Watch out:** on the first deployment Vercel linked the new project to an unrelated repository, because the owner's home folder is itself a git repository. The link was removed straight away. If the deployment output mentions a connected repository, run `vercel git disconnect`.

## 5. Manual checks (not yet done by a person)

Do these on real hardware and record the date and result in [JOURNEY.md](JOURNEY.md).

**Hands (the core feature)**
- [ ] With a laptop webcam: the hand check finds both hands; turning the "wheel" moves the steering bar the right way; "Calibrate and race" works. (2026-12-26: the owner tried the wheel once; see [JOURNEY.md](JOURNEY.md#2026-12-26-session-3-first-hand-test-by-the-owner-and-a-check-of-every-control). If the steering misbehaves, record it with `?handlog`: [current/controls.md §6.13](current/controls.md#613-recording-hand-data-for-debugging).)
- [ ] In a race: steering feels direct (note the delay); two fists brake and then reverse; a pinch uses an item.
- [ ] One-hand mode: knuckle tilt steers; fist brakes; pinch uses an item.
- [ ] Hide your hands for 3 s in a solo race: the race pauses with "Hands lost" and resumes when they're back.
- [ ] Throttle modes "Push hands forward" and "Pinch to accelerate" (Settings).
- [ ] Note the fps shown on the hand check, and the computer's CPU and GPU.
- [ ] A second person walking behind: does their hand take over (KI-29)?
- [ ] Mirror AR in a lit and a dim room.

**Other controls and modes**
- [ ] Split screen with two keyboards, and with two people on one camera (one hand each).
- [ ] A gamepad (Xbox-style): stick, RT, LT, A, Y. (A simulated pad passes the smoke test; no real pad has been tried.)
- [ ] An Android phone over HTTPS (section 2): tilt steers, BRAKE and ITEM work.
- [ ] An iPhone: the motion permission prompt appears and tilt works (classic KI-05).
- [ ] Sound: countdown beeps 3-2-1-GO, engine, bumps, pickups.

**Online**
- [ ] Two computers on one Wi-Fi network (section 2): create a room, join with the code, race, quit from the II menu on the guest; the host sees the AI take over.
- [ ] Join a room whose race has already started: the "already started" message appears.

**Maps and editor**
- [ ] Each of the 6 maps: race to the finish.
- [ ] Editor: draw, route, save, test drive; Export a file, then load it with "Load a map file" in the game.
- [ ] OpenStreetMap import with data from overpass-turbo.eu for a small area. This uses an outside website.

## 6. The classic app

The pages that existed before 2026-12-23, kept unchanged under `classic/`. This section is the 2026-12-22 record.

### 6.1 Running the classic pages (as verified on 2026-12-22)

The classic app is static files. **On 2026-12-22 the pages were at the repository root; since 2026-12-23 they are under `classic/`**, and the new server serves them too: run `npm start` and open http://localhost:8080/classic/. The table below is the 2026-12-22 record with today's paths.

**Verified procedure** `[RUNTIME]` (Python 3.12.10, Chrome 159, Windows 11, 2026-12-22):

```bash
# from the repository root
python -m http.server 8765 --bind 127.0.0.1
```

Then open:

| URL | What you get |
|---|---|
| http://127.0.0.1:8765/classic/ | Was a redirect to `camera.html`; since 2026-12-23 a menu of the classic pages |
| http://127.0.0.1:8765/classic/race.html | Keyboard race |
| http://127.0.0.1:8765/classic/camera.html | Webcam blue-marker race (asks for camera permission) |
| http://127.0.0.1:8765/classic/phone.html | Phone-tilt race (intended for a phone) |
| http://127.0.0.1:8765/classic/sim.html | AI training view |
| http://127.0.0.1:8765/classic/world/index.html | World editor |

Notes:
- **Camera and motion sensors need a secure context.** `localhost` / `127.0.0.1` counts as secure. To use phone.html on a real phone over the local network you'd normally need HTTPS. That setup isn't documented or verified; how the original author did it is `[UNKNOWN]`.
- **Opening the files directly (`file://`)** wasn't tried. `[UNKNOWN]`
- **Big map loading:** in 1 of 3 headless attempts, the Python server stalled while sending the 5.4 MB editor map, and the page sat blank. Reloading fixed it. `[RUNTIME]`
- **Sound:** browsers block audio that starts without a click or key press. You may hear nothing until you interact with the page (KI-09). `[RUNTIME]`
- **Emoji buttons** on sim.html and the editor may show as mojibake under a server that sends no charset (KI-19, fixed 2026-12-23). `[RUNTIME]`

#### Controls quick reference `[CODE]`
| Page | Controls |
|---|---|
| race.html | ↑ accelerate, ↓ brake or reverse, ← → steer. The race starts after a 3-2-1 countdown. |
| camera.html | Hold two blue markers like a wheel. Tilt them to steer, pull them back to reverse. Mouse wheel over the top-left preview changes the blue threshold. |
| phone.html | Tilt the phone to steer; touch the screen to reverse. |
| sim.html | 💾 save the best brain, 🗑️ discard it; reload to start a new generation. |
| world/index.html | See [current/maps-and-editor.md](classic/maps-and-editor.md#4-world-editor-worldindexhtml) |

#### Resetting saved state
In the browser's developer tools, under Application → Local Storage → `http://127.0.0.1:8765`, delete these keys. Or run in the console:
```js
localStorage.removeItem('bestBrain');      // brain saved by sim.html
localStorage.removeItem('markerThreshold'); // blue-marker threshold
localStorage.removeItem('world');           // map saved by the editor
```
Note: localStorage belongs to the origin, so a different port or host has separate storage.

### 6.2 What was verified on 2026-12-22 (classic pages)

#### Environment
| Item | Value |
|---|---|
| OS | Windows 11 Pro 10.0.26200 |
| Browser | Google Chrome 159.0.8154.59, **headless**, fresh profile per page, `--mute-audio` |
| Camera | Chrome **fake** capture device (`--use-fake-device-for-media-stream`, `--use-fake-ui-for-media-stream`). **The real webcam was never opened.** |
| Server | `python -m http.server` on 127.0.0.1:8765, stopped afterwards |
| Driver | A temporary Node 24.22.1 script using the Chrome DevTools Protocol through Node's built-in `fetch` and `WebSocket`. Nothing was installed. The script lived in a temporary folder and isn't part of the repo. |
| Viewports | 1280×720 (race, camera, sim), 412×915 mobile emulation (phone), 1280×1150 (editor) |

#### Results (raw data: [evidence/2026-12-22-runtime-probe.json](evidence/2026-12-22-runtime-probe.json))
| Page | Observed |
|---|---|
| index.html | Redirected to `/camera.html` |
| race.html | 101 cars ("Me" plus 100 AI). Player physics from `carInfo` (maxSpeed 8, acceleration 0.08, friction 0.04); 2 rays, brain 3→4→4. All AI cars share one brain object; 16 distinct AI control combinations before GO; route of 10 segments with 126 wall segments; `getIntersection` without epsilon. Holding ↑ for about 4.7 s after GO: player progress 0.0296 (rank 1), AI 0.0234–0.0237 in 2 distinct positions. Autoplay warnings for beeps and engine. About 27 fps headless. |
| camera.html | `CameraControls` attached, but the fake camera's video stayed 0×0 and the detection loop never ran. `tilt = 0`; the car drove forward by itself (speed 3.2). `detect()` on a blank frame returned NaN centroids, not null. |
| phone.html | `PhoneControls` attached, tilt 0, car drove straight into walls, `explode()` fired 5 or more times in about 2.5 s. View transform applied. |
| sim.html | 500 cars sharing one brain object, 122 wall segments. After about 7 s: 0 damaged, best fitness 25.2, 3 distinct positions. About 6 fps headless. Mojibake buttons. |
| world/index.html | 446 points, 472 segments (179 one-way), 433 buildings, 500 trees, start and target markings, zoom 1.6, `getIntersection` with epsilon, `Osm` loaded. About 34 fps headless. Mojibake toolbar. One attempt stalled during transfer (see above). |
| All pages | The only errors were a 404 for `/favicon.ico` and the autoplay warnings. **No uncaught JavaScript exceptions** in any run. |

Also measured in **Node, not a browser**, with stubbed browser objects: `World.load` took 127 ms for `path_finding.world`, 855 ms for `big_with_target.world` and 1129 ms for `big.world`. `[RUNTIME]`

Screenshots: [screenshots/README.md](screenshots/README.md).

#### Limits of this verification
- **No real webcam, real phone or human player.** The blue-marker and tilt controls have not been verified working end to end. `[UNKNOWN]`
- Headless frame rates depend on the machine and software rendering. They are **not** player-facing performance figures.
- Audio was muted and blocked by autoplay rules; nothing was listened to.
- Left/right steering, reverse, finishing a race and the `bestBrain` code paths were not exercised.
- The behaviours that were checked are exactly the expressions listed in the appendix; nothing else should be assumed verified.

### 6.3 Manual checklist for the classic pages (not yet run by a person)

Use this before and after any change. Tick each line and record the date in [JOURNEY.md](JOURNEY.md).

- [ ] race.html: countdown shows 3-2-1-GO. After GO, ↑ moves the car, ← → steer, ↓ brakes or reverses. The leaderboard updates. Reaching the target shows a finish time.
- [ ] race.html: hitting a wall pushes the car back (and makes an explosion sound once audio is allowed).
- [ ] camera.html with a **real** webcam and two blue markers: preview visible top-left, tilting steers, pulling back reverses, mouse wheel changes the threshold.
- [ ] phone.html on a **real** Android phone over HTTPS: tilt steers, touch reverses.
- [ ] phone.html on a **real** iPhone: record whether tilt works at all (KI-05).
- [ ] sim.html: 💾 then reload starts from the saved brain; 🗑️ then reload starts from `carInfo`.
- [ ] world/index.html: add and drag points, place and remove each marking type, zoom and pan, 💾 downloads `name.world`.
- [ ] Browser console on each page: no uncaught errors.

Automated tests for the **new** app exist since 2026-12-23 (section 3); the classic pages are only checked for loading without errors.

## Appendix: how the 2026-12-22 checks were made

1. Start the static server (above).
2. For each page, launch headless Chrome with `--remote-debugging-port`, a fresh `--user-data-dir`, and the fake media flags.
3. Over the DevTools protocol: enable `Page`, `Runtime` and `Log`; set the viewport (`Emulation.setDeviceMetricsOverride`); navigate; wait for the load event.
4. At set times, run read-only `Runtime.evaluate` expressions, send arrow keys with `Input.dispatchKeyEvent`, and capture screenshots with `Page.captureScreenshot`.
5. Collect console messages, log entries and uncaught exceptions.
6. For the stalled editor run, `Debugger.pause` showed the page idle between `animate()` frames. The server log showed the map request starting with no follow-up `car.png` request.

Main expressions run on race.html (abridged):
```js
// before GO
cars.filter(c => c.type == 'AI').every(c => c.brain === carInfo.brain)   // shared brain → true
new Set(ai.map(c => [c.controls.forward, c.controls.left, c.controls.right, c.controls.reverse].map(Number).join(''))).size  // → 16
getIntersection.toString().includes('eps')                               // → false (true in the editor)
// ~4.7 s after GO, ArrowUp held
new Set(ai.map(c => Math.round(c.x) + ',' + Math.round(c.y))).size        // → 2
// camera.html
myCar.controls.markerDetector.detect(new ImageData(4, 4))                 // → centroids NaN, not null
```
Only these `Runtime.evaluate` reads and simulated key presses were done. No project file was changed by the checks.
