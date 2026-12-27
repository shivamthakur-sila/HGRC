# Running and testing

> Status: sections 1–5 cover the **new app** (built 2026-12-23); section 6 keeps the 2026-12-22 record for the **classic app**. Steps marked `[RUNTIME]` were carried out on the date given; anything else hasn't been tried.
> Environment for all 2026-12-23 runs: Windows 11 Pro 10.0.26200, Node 24.22.1, Google Chrome 159.0.8154.59 (headless, with Chrome's fake camera; **no real webcam, phone, gamepad or player**).
> Runs of 2026-12-26: the same machine and Node; Google Chrome 159.0.8154.113 (headless, fake camera; the gamepad and tilt sensor simulated inside the page).

## 1. Running the new app

Needs Node 22 or newer. From the repository root:

```bash
npm install        # two devDependencies: three, @mediapipe/tasks-vision
npm run vendor     # copies them into vendor/ and downloads the hand model (checks its SHA-256)
npm start          # http://localhost:8080/
```

`[RUNTIME]` 2026-12-23: `npm install` and `npm run vendor` ran on this machine. The server ran as `node server/server.mjs` (the command `npm start` runs), started by the smoke test and by the HTTPS check in section 2.

| Address | What you get |
|---|---|
| http://localhost:8080/ | The game ([player-guide.md](player-guide.md)) |
| http://localhost:8080/editor.html | The map editor |
| http://localhost:8080/classic/ | The classic pages (section 6) |

Notes:
- `vendor/` is not committed (`.gitignore`). After a fresh clone, run `npm run vendor` once; it downloads the 7.8 MB hand model from Google's storage the first time (see [provenance.md](provenance.md#3c-third-party-libraries-and-model-new-app)). Nothing is fetched while playing.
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
| `npm run smoke` | Starts the server on 127.0.0.1:8765 and a headless Chrome (fake camera, port 9455), then plays through the app (list in section 4). Results and screenshots go to `.smoke/` (git-ignored). Needs Chrome; set `CHROME=/path/to/chrome` if it isn't found. `ONLY=editor npm run smoke` runs matching tests only; tests that use the main page also need the menu test, for example `ONLY=menu,controls`. | about 5 min |
| `npm run smoke -- --evidence` | The same, and also copies the report to `docs/evidence/<date>-smoke.json` and the screenshots to `docs/screenshots/<date>_*.png` (local date) | about 5 min |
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
