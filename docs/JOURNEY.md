# Development journey

A dated record of what actually happened to HGRC.

**Rules:**
- Only record events backed by evidence: a commit hash, a file, a command result, a screenshot, a test result, or an owner statement.
- Mark gaps as **UNKNOWN**. Don't fill them with guesses.
- Tag inferences `[INFERRED]`.
- Add new entries at the bottom, oldest first. Times are local (+0530, as in the commit) unless marked UTC.

---

## Before 2026-03-26: UNKNOWN
- How and when the code was written or adapted is **UNKNOWN**. There is no history from before the first commit.
- `[INFERRED]` Most of the code comes from public courses by Dr. Radu Mariescu-Istodor (a self-driving car course and the "Virtual World" course); see [provenance.md](provenance.md).
- `[INFERRED]` The AI brain `saves/right_hand_rule.car` was trained outside this repository, at an **UNKNOWN** time.
- `[INFERRED]` `world/saves/big.world` was imported from OpenStreetMap at an **UNKNOWN** time, from an **UNKNOWN** place. `big_with_target.world` was derived from it.

## 2026-03-26: first commit
- **03:37:34 +0530:** commit `f8ca25b` "Initial commit - HGRC self-driving car project", author "shivam thakur", 59 files. Evidence: `git log`, `git ls-files`.
- `[INFERRED]` made on macOS (committed `.DS_Store`).
- Remote `origin` = `github.com/07Shivamthakur/HGRC`. When it was pushed, and what the remote holds, are **UNKNOWN**.

## 2026-03-26 → 2026-12-22: UNKNOWN
- No commits in this period; the working tree was clean on 2026-12-22. Whether any work happened elsewhere is **UNKNOWN**.

## 2026-12-22: working copy on this Windows machine
- `[INFERRED]` Every tracked file on this machine has the same timestamp, 2026-12-22 about 23:17, which points to a fresh clone or checkout then.

## 2026-12-22: session 1, read-only inspection and planning (Claude Code)
- **Owner requests:** hand-only steering instead of blue markers; play with AI or friends; proper maps; one blueprint inspired by Light Wars AR; the third play option and AR scope not yet specified. Read-only work only: no edits, no project scripts, no installs, no commit, push or deploy. (D-001 to D-005 in [decisions.md](decisions.md).)
- **Done:**
  - Read all 59 tracked files.
  - Parsed the save files as data (counts and fields).
  - Web research on Light Wars AR (App Store page 404, so a snippet only, plus one third-party article) and on the code's origins (the freeCodeCamp article and the `gniziemazity/virtual-world` repo found; upstream licences not checked).
- **Output:** an explanation of the controls, AI, maps and provenance, and a phased plan, delivered **in chat only**; no files were written.
- **No code or files changed.** Evidence: `git status` stayed clean.

## 2026-12-22 → 2026-12-23: session 1 continued, documentation stage
- **Owner requests:** thorough developer documentation in `docs/`; current vs proposed vs unknown kept apart; screenshots where feasible; this dated journey; realistic graphics recorded as a future goal; no gameplay edits, no installs, no push, no deploy; the player guide later. (D-006, D-007.)
- **Runtime checks** (details in [running-and-testing.md](running-and-testing.md), raw data in [evidence/2026-12-22-runtime-probe.json](evidence/2026-12-22-runtime-probe.json)):
  - Tools already on the machine (nothing installed): Python 3.12.10 `http.server` on 127.0.0.1:8765, headless Chrome 159 with a fake camera device, a temporary Node 24 DevTools-protocol script outside the repo.
  - 2026-12-22 23:34 (18:04 UTC): index, race, camera and sim pages probed and captured.
  - Phone page probed after a port clash; editor page: attempt 1 stalled while downloading the map, attempt 2 paused in the debugger, attempt 3 (23:50, 18:20 UTC) succeeded.
  - `World.load` timed in Node for all 3 maps.
  - The local server and all headless browsers were stopped afterwards.
- **Findings recorded:** KI-01 to KI-27 in [current/known-issues.md](classic/known-issues.md). Notable runtime findings:
  - AI cars share one brain object.
  - `detect()` returns NaN centroids.
  - Audio is blocked by autoplay rules.
  - Missing charset gives mojibake.
  - Duplicate `getIntersection` override.
- **Corrections to the chat analysis earlier the same day:**
  1. "AI cars drive in lockstep" → they share one brain, but the constructor's random throwaway brain gives 16 distinct first-frame controls. The field collapses to about 2 positions rather than exactly 1 (KI-07).
  2. "Shortest path loops forever on an unreachable target" → the loop ends. A one-point path results, and race pages then throw a TypeError (KI-15).
- **Files created** (documentation only; **untracked, not committed**): `docs/` with README, JOURNEY, running-and-testing, provenance, decisions, open-questions-and-assumptions, `current/` (6 docs), `blueprint/` (4 docs), `screenshots/` (6 PNG + README), `evidence/` (JSON + README).
- **No gameplay or source file was changed.** No dependencies were installed. Nothing was committed, pushed or deployed.

## 2026-12-23: session 2, build stage
- **Who / tool:** Claude Code (an AI coding assistant) on this Windows machine, continuing the same conversation after a context compaction. Parts of the documentation were written by helper agents started from that session. Each one read the code it documented and was limited to its own files; their reports were reviewed in the session.
- **Owner request:** "start working finish everything" (then "hi"), with no further instructions. Recorded as **D-008** with its interpretation and limits; the owner hasn't confirmed the interpretation. See [decisions.md](decisions.md).
- **Timing:** when the work started is **UNKNOWN**; it wasn't recorded. The earliest file of the new app (`.gitignore`) was created at 01:20 (+0530). The final smoke evidence was written at 02:55, and this entry at about 03:00.

### Done
- **Classic app moved, not rewritten:**
  - All original files moved into `classic/` with `git mv` (staged in the index, **not committed**), and `.DS_Store` removed from the index.
  - `classic/race.js`, `classic/visualizer.js` and `classic/world/js/math/utils.js` converted from UTF-16 to UTF-8; `<meta charset="utf-8">` added to five pages (KI-18, KI-19). Line counts and content were checked to be unchanged.
  - `classic/index.html` changed from a redirect to a menu of the classic pages.
- **Tooling:**
  - `package.json` with two devDependencies, installed with `npm install`: three 0.188.0 and @mediapipe/tasks-vision 1.5.0.
  - `npm run vendor` copies them into `vendor/` and downloaded the hand model, checking its SHA-256.
  - Also: `.gitignore`, a Node server, `node:test` unit tests, a headless-Chrome smoke script and a docs link checker.
- **New app:** `index.html`, `editor.html`, `src/` (core, geometry, world, maps, sim, ai, input incl. hands, render, audio, ui, game, net, editor), `server/`, `styles/`, `maps/` (6 maps built by `scripts/build-maps.mjs`), `tests/`. What it does: [current/architecture.md](current/architecture.md).
- **Provisional choices** for the open questions: P-014 to P-024 in [decisions.md](decisions.md). Each question is still open in [open-questions-and-assumptions.md](open-questions-and-assumptions.md).
- **Review and fixes:** the helper agents' code reading found about 30 defects and risks.
  - Most were fixed the same day, among them a server crash on a malformed request, cross-site posting to the API, one-hand players unable to use items, calibration on slow trackers, no way to leave an online race, and late joiners left waiting.
  - The fixes and the remaining open issues (KI-28 to KI-48) are in [current/known-issues.md](current/known-issues.md).
- **Docs:**
  - `docs/current/` renamed to `docs/classic/`, with 241 links rewritten by script and the titles changed.
  - Later, a script that moved line anchors after code edits wrapped 726 `.js` links in a second, broken link wrapper and moved 55 anchors twice. Another script repaired both, then checked that every `file:line` label matches its anchor (0 mismatches) and that every link resolves (`npm run docs:check`).
  - A new `docs/current/` with 7 pages, plus `player-guide.md` and a rewritten root `README.md`.
  - Updated: README, decisions, open questions, provenance, running-and-testing, blueprint status notes, screenshot and evidence indexes.

### Evidence
- `npm test`: 37/37 passed before the review fixes, **42/42** after (5 new tests). Console output; not stored as a file.
- Browser smoke test (`npm run smoke -- --evidence`, headless Chrome 159, fake camera):
  1. First evidence run: **10 of 11**. The editor test drive stalled in the countdown (2 frames in 20 s) while earlier test windows kept racing on the shared software GPU. Stored as [evidence/2026-12-23-smoke-first-run.json](evidence/2026-12-23-smoke-first-run.json).
  2. After releasing WebGL contexts and closing finished test windows: **11 of 11**.
  3. After the review fixes: **11 of 11**, stored as [evidence/2026-12-23-smoke.json](evidence/2026-12-23-smoke.json) with 15 screenshots ([screenshots/README.md](screenshots/README.md#2-new-app-2026-12-23)).
  4. After three last small edits (one-hand help text, host quit text, `%` in TURN logins): `npm test` 42/42, and a smoke run without `--evidence` passed **11 of 11** (report not stored).
- **MediaPipe telemetry blocked:** in every run with hand tracking, Chrome logged that the page's Content Security Policy blocked MediaPipe's request to `https://odml.pa.googleapis.com/v1/log`. The smoke test recorded no requests to other hosts.
- **Hand tracker fallback:** on the GPU path a frame took about 505–597 ms in headless Chrome. In every run after the switch rule was added (an unsaved full run, then runs 2 and 3), the tracker switched itself to the CPU. Its smoothed time then read 257–457 ms, at 4–8 fps.
- **HTTPS:** a self-signed certificate made with `openssl` in a temporary folder let the server answer over `https://127.0.0.1:8766`. The test server was stopped afterwards.
- **Earlier in the session, before the review fixes:**
  - Headless AI-only races finished on all six maps, and hard AI beat easy AI.
  - Screenshots were looked at by eye.
  - Smaller bugs were found and fixed: a 3D-after-2D canvas error, the host countdown stuck in a background tab, guest input ignored, brake creep, a wrong sign in the track's sideways offset, and the split-screen minimap over player 1's speed.
- All servers and browsers started for testing were stopped afterwards.

### Changed files
At the time of this entry, everything was in the working tree and **not committed**. It was committed later the same day (next entry).
- Staged renames into `classic/`, with modifications in 9 classic files.
- Modified: `README.md`.
- New (untracked): `.gitignore`, `package.json`, `package-lock.json`, `index.html`, `editor.html`, `src/`, `server/`, `scripts/`, `styles/`, `maps/`, `tests/`, and the additions in `docs/`.
- Generated and git-ignored: `node_modules/`, `vendor/`, `.smoke/`.

### Not done, blocked or UNKNOWN
- **Not tried with real hands, a real webcam, a phone, a gamepad, two devices online, or by any person.** Whether hand steering is good to play is **UNKNOWN** (KI-28).
- Owner answers to Q-01 to Q-17 are still open. The provisional choices may be changed.
- No licence chosen; the hand model's terms were unchecked at the time (KI-47; see the next entry).
- **Nothing was committed, pushed, deployed or published** at the time of this entry.

## 2026-12-23: session 2 continued, review fixes and local commit
- **Who / tool:** Claude Code (an AI coding assistant), same conversation, after a second context compaction.
- **Owner messages:** "are we on the finish line yet?", then "run those" in reply to a list of remaining steps that ended with the question whether to commit without pushing.
- **Timing:** this entry was written at about 21:20 (+0530). The time between the previous entry and this one is not recorded in detail.

### Done
- Review findings from helper agents were fixed and documented (the fixed table in [current/known-issues.md](current/known-issues.md)). `npm test`: 42/42 pass; final smoke run 11/11 ([evidence](evidence/README.md)).
- **Hand model licence checked** (online, by a helper agent): probably Apache-2.0, from a Hugging Face copy that cites Google's model card and has the same SHA-256. Google's card itself was not read, so this is **not confirmed** ([provenance.md](provenance.md#3c-third-party-libraries-and-model-new-app)).
- **Committed locally** on a new branch `hand-steering-build`, made from `main` at `f8ca25b`, because the work was on the default branch. The commit hash is in `git log`; it can't be written into the commit it describes. **Not pushed, deployed or published.** `main` itself was not moved.
- The game server was started on this machine (127.0.0.1:8080) so the owner can try real hands.

### Not done, blocked or UNKNOWN
- Real-hand play is still untested by any person (KI-28).
- The provisional choices (P-014 to P-024) and Q-01 to Q-17 still need the owner's answers.
- No project licence chosen (KI-47).

## 2026-12-26: session 3, first hand test by the owner and a check of every control
- **Who / tool:** Claude Code (an AI coding assistant), the same conversation continued after a context compaction.
- **Owner messages, in order:** "run this" (with an unrelated Blender script open in the editor), "i meant game", "actually two hand wheel isnt proper, its only taking right. can u fix it", "its not functioning properly" (in answer to a question about what exactly happened), "now its fine. also check for other control".
- **Timing:** this entry was written at about 16:00 (+0530). When the session started is not recorded.
- **Not HGRC:** `server/Untitled-1.py` is a Blender script that isn't part of this project. It was run by mistake after "run this", with its output in a folder outside the repository, and the render was stopped. The file is untracked and must not be committed with HGRC.

### Done
- **The game server was started again** on 127.0.0.1:8080 (the one from 2026-12-23 had stopped with that session) and answered `/api/health`.
- **First hand test by a person (the owner):**
  - Reported: the two-hand wheel "isnt proper, its only taking right"; later "now its fine".
  - Investigated: the steering path from the tracker to the car was read and is symmetric for left and right `[CODE]`. The synthetic-hand tests pass in both directions `[RUNTIME]`.
  - No steering code was changed between the two reports, and no recording was made, so the cause is **UNKNOWN**. Possible causes, not verified: calibration taken with the hands tilted; an old copy of the page in the browser `[INFERRED]`.
  - Also noticed `[INFERRED]`, not seen with a person: the hand check says "as if holding a steering wheel", but gripping makes fists, and two fists mean brake, then reverse.
- **Added a debug recorder,** `?handlog` ([current/controls.md §6.13](current/controls.md#613-recording-hand-data-for-debugging)), so the next steering problem can be recorded and replayed. Checked in headless Chrome; the owner hasn't used it.
- **Every control was checked** with new smoke tests: keyboard, split-screen keys, a simulated gamepad, touch buttons and simulated tilt (portrait and both landscape orientations). All steer the right way, and their brake, reverse, item and reset actions work. A new unit test checks that every hand scheme turns left and right by the same amount. Details: [running-and-testing.md §4b](running-and-testing.md#4b-what-was-verified-on-2026-12-26).
- **One bug found and fixed:** choosing a mode before the map list had arrived threw `state.builtin is not iterable` ([current/known-issues.md §3b](current/known-issues.md#3b-found-and-fixed-on-2026-12-26)). A smoke test reproduced it with a slowed network before the fix and passes after it.
- **Docs:** 129 line links into `app.js`, `smoke.mjs` and `hands.test.mjs` were moved to the new line numbers from the git diff. Each one was checked to point at the same line text as before, and all 133 link labels match their anchors.

### Evidence
- `npm test`: 43 of 43. `npm run docs:check`: all links resolve. `[RUNTIME]`
- Full smoke run: 17 of 17 ([evidence/2026-12-26-smoke.json](evidence/2026-12-26-smoke.json)): no uncaught exceptions, no requests to other hosts. `[RUNTIME]`

### Not done, blocked or UNKNOWN
- Why the wheel misbehaved for the owner (above).
- Real gamepads, phones and motion sensors are still untried. The smoke test simulates them inside the page.
- Changes are in the working tree on branch `hand-steering-build`, **not committed**, and nothing was pushed.

## 2026-12-27: session 4, design for a visual overhaul
- **Who / tool:** Claude Code (an AI coding assistant), the same conversation continued after another context compaction.
- **Owner messages, in order:** "game is great, lets work on ui and design also widen the road a bit", "yup. also can we do something close to ashpalt", "design and lookwise, realistic graphics" (in answer to what "close to Asphalt" means), "go with whas best" (in answer to a choice of three approaches, with B recommended). Recorded as D-009.
- **Timing:** not recorded.

### Done
- **Looked at the starting point** `[CODE]`: road widths per map in `scripts/build-maps.mjs` (100 on the city and hilltop maps, 150 and 170 on the synthetic ones, 120 for a new editor map); the city and hilltop maps take their buildings from the classic saves; the 3D view's quality levels and code-made textures in `src/render/view3d.js`; the screens in `index.html`.
- **Checked art licences** `[RUNTIME]`, by reading the sources' own licence pages on 2026-12-27: Poly Haven and ambientCG assets are CC0. Poly Haven's terms forbid scraping, so the design fetches only a fixed list of direct links. Nothing was downloaded.
- **Wrote the design**: [blueprint/2026-12-27-visual-overhaul-design.md](blueprint/2026-12-27-visual-overhaul-design.md). It covers wider roads, one look for every screen, and realistic 3D (approach B: CC0 photo materials and code-built cars). It was read by a reviewer playing the builder before going to the owner.
- **Decision records:** D-009 added, P-021 marked replaced, Q-13 answered.
- **The owner approved the design:** "nothing is visual for now right?" (answered: right, nothing in the game has changed yet), then "right go ahead, i approve". Three small corrections found while reading the code went into the design: speed already shows in km/h; the graphics options stay on the race set-up screen; spinning and steering wheels, brake lights and the wider view at speed already exist.
- **Wrote the build plan:** [blueprint/2026-12-27-visual-overhaul-plan.md](blueprint/2026-12-27-visual-overhaul-plan.md), 18 tasks in 4 phases (roads, screens, 3D part 1, 3D part 2). The commit question is unanswered, so the plan saves a snapshot outside the repository before each phase instead of committing.
- **Building started** with the owner's "okay works wtv is the best" (the plan, built in this session). That answer didn't clearly say yes to commits, so instead of committing, a snapshot of all changes is saved before each phase in `C:\Users\shivam.thakur\Projects\hgrc-snapshots\` (phase 1: `2026-12-27-phase-1`; phase 2: `2026-12-27-phase-2`).
- **Roads widened (plan Task 1):**
  - The new widths are 200 / 180 / 180 on the race circuits and 125 on the city and hilltop maps; a new editor map starts at 140.
  - Buildings and trees are now generated around the wider roads.
  - The first rebuild picked a different City Circuit loop with a hairpin where most AI cars didn't finish. Choosing the loop at the old width fixed it.
  - Two browser tests were made to wait for race time instead of real time, because the machine was busy.
  - Details: [running-and-testing.md §4c](running-and-testing.md#4c-what-was-verified-on-2026-12-27-visual-overhaul-d-009).
- **Screens, first part (plan Tasks 2 to 5):**
  - Each map in `maps/index.json` now carries a small outline of its track, drawn on the map cards.
  - One shared style for the main page and the editor: system fonts (Bahnschrift first), cut corners, slanted buttons. The menu has four large mode cards.
  - The race set-up shows map cards with the outline, length and laps. The graphics options (renderer, quality, sky, speed effects) sit in a "Graphics" fold on the same screen.
  - The hand check now says "open" hands and "fists only to brake", and shows a checklist that ticks itself. KI-50 is closed in the code; whether it helps a real player is not yet tried.
  - Settings is still 76 px too tall for a 1280×720 window; it is restyled in plan Task 7.
- **Race HUD (plan Task 6):** race information at the top left with the best lap on its own line, the minimap moved from the bottom centre (over the road) to the top right, speed with a bar at the bottom right, and an item frame at the bottom left. A new smoke case checks the middle of the screen stays clear.
- **Pause, results, settings, help (plan Task 7):** the results show the top three on a podium next to the table, with a new **Change map** button for local races. Settings has two columns and now fits a 1280×720 window. Help's controls table scrolls inside its panel on short windows. The pause screen is centred over a blurred race. Full browser smoke run: 22 of 22 passed. **Phase 2 (screens) is finished.**
- **Snapshot before phase 3:** `2026-12-27-phase-3` in the same folder.
- **Performance baseline (plan Task 8):** a new `npm run perf` measures the frame rate on the real GPU (Intel, headless Chrome 159). With hand tracking on, the game runs at about **30 fps at every quality level and on the menu**; without tracking, 60 fps. So hand tracking, not graphics, sets the frame rate today (KI-52), and the design's target of 45 fps with tracking on can't be met by graphics settings: asked as Q-19. Details: [running-and-testing.md §4d](running-and-testing.md#4d-performance-on-this-pc-2026-12-27-plan-task-8).
  - **Bug found and fixed while measuring (KI-51):** on the GPU path the hand tracker stopped after one or two frames, because the video-frame callback it waited on stopped firing after the ~10 s first detection. It now runs on `requestAnimationFrame`. The measuring script fails if tracking stalls: 0 frames in 5 s before the fix, 32 frames a second after. Whether a normal, visible Chrome window had the same stall is unknown.
  - The first GPU detection takes 9–15 s, so the hand check probably freezes that long the first time (KI-53, open).
- **Add-ons and CC0 art (plan Task 9):** `npm run vendor` now also copies 15 three.js add-on files and fetches 20 art files from Poly Haven: two sky photos (day, sunset) and photo textures for asphalt, grass, pavement, plaster, brick and roof tiles, 24.8 MB in all (budget 40 MB). Each file's page was read to confirm CC0, each link checked once, each file downloaded once and pinned by SHA-256. Plaster uses the plan's second choice because the first returned 404. Listed in [provenance.md §3d](provenance.md#3d-art-files-cc0-d-009-visual-overhaul).
- **Photo sky and road (plan Task 10):** a Medium or High 3D race now uses the day or sunset sky photo as its background and light, and photo asphalt on the road; the rest of the scene is still code-made. If any art file is missing, the race uses the old look and the set-up screen says how to fetch the files. Four new smoke cases cover loading, both fallbacks and that drawing never changes the race. On the real GPU with hand tracking, Medium with the photo look ran about 16% slower than the old look (median 35.5 vs 42.4 fps over alternating runs); with shadows off it matched (45 fps), which passes the plan's gate, so the work continues and Auto will have to turn shadows off on this PC. Details: [running-and-testing.md §4d-2](running-and-testing.md#4d-2-early-check-with-the-photo-art-plan-task-10-the-performance-gate).
- **Scenery (plan Task 11):** with the photo art, the 3D world now has green photo grass, concrete pavements with a kerb edge on maps with buildings, red-and-white kerbs on the inside of corners on circuits, plaster and brick buildings with glass windows that mirror the sky, tiled roofs and three tree shapes. Low and mirror AR look as before. The scenery code moved out of the 3D view into its own module, with the kerb and window maths unit-tested. Two plan details were changed: the track stores curvature without a direction, so the inside of a corner comes from the racing line; and every bundled map has a few buildings, so kerbs go on every circuit rather than only on maps without buildings. Screenshots: [evidence/2026-12-27-3d/](evidence/2026-12-27-3d/).
  - Details: [running-and-testing.md §4c](running-and-testing.md#4c-what-was-verified-on-2026-12-27-visual-overhaul-d-009).
- **Original cars (plan Task 12, finished just after midnight):** every car in the 3D view is now one of three original code-built styles: a coupe, a taller hatch and a low GT with a rear wing, in race order. Above Low they have a clear-coated metallic paint; the wheels have spoked rims. No badges or grilles, so none reads as a real make. A new smoke case checks every style's size and the parts the 3D view drives. Pictures: [evidence/2026-12-27-3d/cars-lineup.png](evidence/2026-12-27-3d/cars-lineup.png) and the other `cars-*.png` files.
  - The first full smoke run after it failed two hand cases. The cause was a Task 10 test that queued over 60 s of software-rendering work, not the cars (low-detail cars stalled the same way). The test now draws small, and 3D races wait up to 90 s for GO under SwiftShader. Then 27 of 27 passed.
  - Details: [running-and-testing.md §4c](running-and-testing.md#4c-what-was-verified-on-2026-12-27-visual-overhaul-d-009).


### Evidence
- `npm run docs:check`: all links resolve. `[RUNTIME]`

### Not done, blocked or UNKNOWN
- Plan Tasks 13 to 18 were not built that day (Task 12 finished just after midnight, above).
- The owner's PC has Intel integrated graphics (from the system's own report) `[RUNTIME]`; its frame rate was measured in plan Task 8 (above).
- Changes since commit d0486f5 are still **not committed**. The owner was asked whether finished phases may be committed locally and has not answered.

## 2026-12-28: session 4 continued, Auto quality, and a stop for the owner
- **Who / tool:** Claude Code (an AI coding assistant), the same conversation after another context compaction.
- **Owner messages, in order:** "IS IT DONE?" (answered: no, 13 of 18 tasks, paused for Q-20), "ask in quiz format", then two picks in a multiple-choice prompt: "Ignore tracker time (Recommended)" for Auto quality, and "Yes, commit locally" for committing finished phases to the local branch (D-010).
- **Timing:** not recorded.

### Done
- **Auto quality (plan Task 13):** Auto now lowers the graphics while racing. If frames average over 22 ms across 3 s, it takes one step: lower resolution, speed effect off, bloom off, shadows off, then Low from the next race. It shows a short notice and keeps the step for the next races. The logic is in `src/render/autoQuality.js` with 5 new unit tests. `perf.mjs` can hold a step (`--query perfStep=N`) and records where Auto ended.
- **Measured where Auto settles on the owner's PC** (real GPU, hand tracking on the fake camera): it ends on **Low**. With tracking on, Low (22–24 fps) is no faster than Medium at step 4 (23–34 fps): the hand tracker, not the graphics, sets the frame rate. The design says to stop in this case, so the work was paused and the owner asked (Q-20).
- **The owner answered (D-010).** Auto now leaves out the time hand tracking spends on the main thread (two new unit tests, failed first; `npm test` 67 of 67). Measured again: Auto stays on the full photo look with tracking on (21.4 and 20.4 fps; Low gave 22–24). A first version counted only the race's own tracker and missed the separate tracker `perf.mjs` runs; every tracker now adds to one page-wide total.
- **Local commits** (allowed by D-010), made from the phase snapshots of 2026-12-27 and checked against them file by file, never pushed, without `server/Untitled-1.py`: `ac6babe` (the 2026-12-26 work and the design and plan), `5920121` (phase 1, roads), `e3be77e` (phase 2, screens). Phase 3 (plan Tasks 8–14) followed once Task 14's tests passed: `3f911e1`, with explicit paths, never pushed, without `server/Untitled-1.py`. Phase 4 (plan Tasks 15–18) followed after Task 18: `395fd96`, 61 files, made the same way. These doc lines that name it came after it and go into the next commit.
- Docs: rendering-and-audio §2.7 (Auto), player guide, architecture, running-and-testing §4c and §4d-3, KI-52, new KI-54 (Auto never steps under 4 fps), Q-20. About 200 line links into the changed files were moved to their new lines.
- **The menu's 3D scene (plan Task 14).** In the 3D view, six AI cars race on Oval Raceway behind the menu, filmed by a camera that circles the leader. The scene stops, and frees its WebGL context, as soon as another screen opens. With reduced motion it shows one still frame. New files: `src/game/attract.js`, and `src/game/raceSetup.js` (the race-building helpers moved out of `app.js` unchanged). Two new smoke cases; one failed first.
- **The scene first froze the menu.** Each return to the menu froze the page for 1.4–1.9 s on the owner's Intel graphics, and that broke the early-click smoke case under software rendering. The scene now compiles its shaders in the background and uploads its textures one at a time first (`View3D.warmUp`). The longest freeze per return is now 0.24–0.49 s. Races don't use this yet (KI-55).
- **Effects (plan Task 15, phase 4).** Above Low and outside mirror AR, the 3D view now adds bloom, a speed effect and anti-aliasing (FXAA at Medium, SMAA at High). The speed effect blurs the edges and adds light streaks near top speed. It is off in split screen, on the menu, with the setting off, or with reduced motion. New file `src/render/effects.js`; two new smoke cases, both failed first; screenshots with and without the speed effect.
  - On the real GPU, Medium with the effects still drew 60 fps without hand tracking. With tracking on it drew 31.9 and 21.6 fps in two races, the same spread as before the effects.
  - The plan said to turn the renderer's tone mapping off while the effects run. That would have removed tone mapping altogether in this three.js version, so it stays on and is applied once, at the end.
- **Sunset (plan Task 16).** With Sky: Sunset at Medium or High, a race now has a dusk look: a low orange sun from the bright part of the sunset photo, lit windows, brighter headlights and exposure 0.9. The menu's 3D scene always shows the day sky.
  - With only the plan's values, the first real-GPU screenshots were washed out almost to white. Measured, the sunset photo is about 5 times brighter than the day photo near the horizon, so it is now drawn at 0.2 of its brightness and lights the scene at 0.4, and the fog takes the photo's own horizon colour at that level.
  - The day sun now also comes from where the day photo's sun is, as the design asks. Day shadows fall the other way than before.
  - Two new smoke cases (both failed first). Docs: rendering-and-audio §2.1b (new), §1, §2.1a, §2.5, §2.6a and §7; architecture; player guide; running-and-testing §4c. 164 doc links into the changed files were moved to their new lines.
- **Skid marks and sparks (plan Task 17).** On High only, a car sliding hard through a corner leaves dark tyre marks that fade over 6 seconds, and a wall hit throws glowing sparks. New file: `src/render/fx.js`. The session now hands race events to the 3D view. One new smoke case (failed first); the real drive was checked on the real GPU, because High is too slow under the test's software rendering to drive in a test.
- **The first screenshots** showed the camera hiding the leader behind the mode cards and standing against building walls. It now frames the leader low on the right and stops in front of walls (one new unit test, failed first).
- Docs: architecture §4a (new) and the module table, rendering-and-audio §2.6a (new) and §2.10, player guide, running-and-testing §4c, KI-55. Doc links into `app.js` and `view3d.js` were moved to their new lines (160 links). The links into the moved race helpers, and the start-up links next to the change, were also corrected; some of these had already been stale.

### Evidence
- `npm test`: 65 of 65. Browser smoke test: 27 of 27. `[RUNTIME]`
- Performance runs: [evidence/2026-12-28-perf-auto.json](evidence/2026-12-28-perf-auto.json); details in [running-and-testing.md §4d-3](running-and-testing.md#4d-3-auto-quality-on-this-pc-2026-12-28-plan-task-13).
- Task 17: `npm test` 68 of 68; smoke 34 of 34 (after Tasks 16 and 17). High extras on the real GPU: [skid marks](evidence/2026-12-27-3d/high-skids.png), [sparks](evidence/2026-12-27-3d/high-sparks.png). `[RUNTIME]`
- Task 16: `npm test` 68 of 68; smoke 32 of 33 on a busy PC. The menu scene's 10 s restart wait ran out (the restart took 8.6–9.6 s alone); the wait is now 30 s, and the case passed twice alone. Sunset screenshots on the real GPU: [City Circuit](evidence/2026-12-27-3d/race-sunset-city-circuit.png), [Oval Raceway](evidence/2026-12-27-3d/race-sunset-oval-raceway.png). `[RUNTIME]`
- Task 15: `npm test` 68 of 68; smoke 31 of 31; [evidence/2026-12-28-perf-effects.json](evidence/2026-12-28-perf-effects.json); [speed effect on](evidence/2026-12-27-3d/race-speed-on.png) and [off](evidence/2026-12-27-3d/race-speed-off.png). `[RUNTIME]`
- Task 14: `npm test` 67 of 67 and smoke 29 of 29 before the camera changes; after them, `npm test` 68 of 68 and smoke 29 of 29. Menu screenshots on the real GPU: [menu-3d.png](evidence/2026-12-27-screens/menu-3d.png), [menu-3d-later.png](evidence/2026-12-27-screens/menu-3d-later.png). The freeze measurements are in [current/rendering-and-audio.md §2.6a](current/rendering-and-audio.md#26a-the-menus-3d-scene-plan-task-14-2026-12-28). `[RUNTIME]`

### Final measurements and docs (plan Task 18)
- **Frame rates on the real GPU**, with hand tracking on the fake camera:
  - Low 30.5 fps (30.9 before the overhaul), Medium 28.7, High 27.5, and Auto 29.8 on the full photo look.
  - Tracking alone: 29.8 fps (31.4 before).
  - Without tracking, every level runs at 59.6–60 fps.
  - `perf.mjs` now measures tracking alone on the set-up screen, because the menu has run its own 3D scene since Task 14.
- **Time from Start to the race's first frame**, with the art already loaded by the menu: 1.87–2.15 s.
  - Before the overhaul it was 0.83–0.93 s, measured at commit `ac6babe` in a temporary worktree that was removed afterwards.
  - That is +1.03 s at the median, just over the design's +1 s target.
- **Two design targets were missed:** 45 fps at Medium with tracking on (Q-19), and the start time (KI-55).
  - The plan's graphics levers were not tried: Low draws the least and is no faster with tracking on.
- **Doc links:** about 180 links into eight code files still pointed at old line numbers. They now point at the current lines, and each target was checked by its text. Two links into the smoke test had already been wrong at phase 1.
- **Other docs:**
  - The status lines of the current docs now name the code of 2026-12-28.
  - D-009 is marked built, and P-021 replaced.
  - KI-52, KI-55 and Q-19 have the final numbers.
  - The realistic-graphics blueprint has a status line on what is built.
  - The docs index lists the overhaul's design and plan.
  - Provenance check: all 20 art files match their pins (23.6 MB in total).

### Evidence (plan Task 18)
- `npm test`: 68 of 68. `npm run smoke -- --evidence`: 34 of 34, 712 s of cases, no requests to other hosts ([evidence/2026-12-28-smoke.json](evidence/2026-12-28-smoke.json)). `npm run docs:check`: all links resolve. `[RUNTIME]`
- Frame rates: [evidence/2026-12-28-perf-final.json](evidence/2026-12-28-perf-final.json) and [evidence/2026-12-28-perf-final-no-tracker.json](evidence/2026-12-28-perf-final-no-tracker.json).
- Start times: [evidence/2026-12-28-start-times.json](evidence/2026-12-28-start-times.json).
- Race screenshots at each level on the real GPU: [Low](evidence/2026-12-27-3d/race-level-low-city-circuit.png), [Medium](evidence/2026-12-27-3d/race-level-medium-city-circuit.png), [High](evidence/2026-12-27-3d/race-level-high-city-circuit.png). Screens: `docs/screenshots/2026-12-28_*.png` (smoke run) and [evidence/2026-12-27-screens/](evidence/2026-12-27-screens/menu.png). `[RUNTIME]`
- Tables: [running-and-testing.md §4d-4](running-and-testing.md#4d-4-final-measurements-2026-12-28-plan-task-18). `[RUNTIME]`

### Final review and its fixes
- **The review:** a fresh reviewer read the whole overhaul (`ac6babe..395fd96`). Verdict: ready with fixes, nothing critical, six important findings and seven minor ones. `npm test` 68 of 68 in its run.
- **Fixed, each with a test that failed first:**
  - Quitting or restarting while a 3D race was still loading left that race running behind the menu, with a second HUD.
  - The shader warm-up had compiled the wrong shader variants since the effects were added (menu freeze per return now 0.25–0.53 s, against 0.36–0.81 s before the fix).
  - Auto quality's saved step never recovered; picking Auto again now clears it.
  - Returning players' old saved Medium now loads as Auto.
  - The WebGL context test could not fail; it was rewritten and shown to fail against a deliberate leak.
  - Details: [current/known-issues.md §3d](current/known-issues.md#3d-found-by-the-final-review-of-the-visual-overhaul-and-fixed-on-2026-12-28).
- **Not built:** the design's "race scene stays behind the results, dimmed" (spec 5.2). Plan Task 7 had dropped it without a record. It is cosmetic, so it goes to the owner as a question.
- **Seven minor findings deferred**, for example map cards losing keyboard focus, and no motion between screens.
- **Committed locally** as `400c5b3` (explicit paths, never pushed, without `server/Untitled-1.py`). Every smaller decision made while building, the fixes and the deferred findings are kept in [blueprint/2026-12-27-visual-overhaul-rulings.md](blueprint/2026-12-27-visual-overhaul-rulings.md).
- **Owner messages meanwhile:** "all done?", then "car is running to fast give some acceleration control aswell, im constantly colliding also sensi option", "done?", and "like we have braking mechanism do we have for slow or fast acceleration and dece;eration".
  - Answered: with the default hand setting the gas is always fully on and two fists brake fully. "Push hands forward to go" and gamepads give graded gas and braking, and the steering sensitivity slider is in Settings.
  - Proposed: a race speed for every car (Slow, Medium, Fast), automatic gas that eases off in corners, braking that grows with how tightly the fists close, and a clearer "Steering sensitivity" slider.
  - Not built: waiting for the owner's answer.

### Evidence (final review)
- `npm test`: 70 of 70. `npm run smoke -- --evidence`: 37 of 37, about 19 minutes of cases, no requests to other hosts ([evidence/2026-12-28-smoke.json](evidence/2026-12-28-smoke.json)). `npm run docs:check`: all links resolve. `[RUNTIME]`
- Menu freeze before and after the warm-up fix: [evidence/2026-12-28-menu-freeze-warmup-fix.json](evidence/2026-12-28-menu-freeze-warmup-fix.json). `[RUNTIME]`

### Not done, blocked or UNKNOWN
- The owner has not yet play-tested the new look with hand steering.
- The owner's speed, gas and steering request is proposed but not built.
- How fast hand tracking runs with real hands in view is **UNKNOWN**: the fake camera is the tracker's slowest path.

---

## 2026-12-28 to 2026-12-29: session 5, speed and steering, a race that starts by itself, and the game online

- **Who / tool:** the owner, Claude Code.
- **Owner requests:**
  - "yes build the four speed and steering changes also one major issue im not able to start game cuz it require my both hand on screen to start but how can i start without clicking" ([D-011](decisions.md)).
  - "deploy this in https://github.com/07Shivamthakur/HGRC once done", then "first task for u is to put this on that github and also deploy it on vercel, or somewhere and give me the link" ([D-012](decisions.md)).
  - 2026-12-29: "I WANNA WORK ON THIS BY MY DIFFERENT LAPTOP CAN U PUSH EVERYTHINFG TO GITHUB ALONG WITH OUR CHAT HISTORY". [HANDOFF.md](HANDOFF.md) was written for that. The owner agreed to a private repository for now ([D-013](decisions.md)): the code was pushed there on 2026-12-29, with the chat history attached as a release and not stored in the code.
  - For next: "i meant while playing like in other games … player has control over speed", a booster that refills by drifting or staying on the track and is fired with a pinch, ideas from the big racing games, and after that graphics and design again.

### Done
- **Race speed** (Slow, Medium, Fast) for every car, on the set-up screen; Medium is the new default, 20% slower than before (`c89004d`, `d3ab857`).
- **Gentler driving with hands:** the automatic gas eases off in hard corners (`d4c2b79`), and braking grows as the hands close (`eb30122`).
- **Steering sensitivity** from 1 to 10 instead of an angle, and **the hand check starts the race by itself** after both hands have been level for a second (`be9e190`).
- **From an owner screenshot:** the new Race speed choice ran over "Laps"; it now has its own row (`a77ab93`).
- **Online:** the player files are on Vercel at https://hgrc-sigma.vercel.app. Online rooms don't work there.
- Docs: controls, AI, architecture, multiplayer, known issues §3e, player guide and testing §4e–4f. More than 400 line links moved to the current lines.

### Evidence
- `npm test`: 97 of 97 after the review's fixes. Browser run, one browser at a time: 41 of 41 passed, 599 s of cases, no page exceptions and no requests to other hosts ([evidence/2026-12-29-smoke.json](evidence/2026-12-29-smoke.json)). The fixes are in `f64c664`. `[RUNTIME]`
- The hosted copy was updated to that code and a race started there without a click, with synthetic hands ([running-and-testing.md §4f](running-and-testing.md#4f-the-hosted-copy-d-012)). `[RUNTIME]`
- An earlier run with three browsers at once passed 32 of 40 and overloaded the PC ([running-and-testing.md §4e](running-and-testing.md#4e-what-was-verified-on-2026-12-28-and-2026-12-29-speed-and-steering-d-011)). `[RUNTIME]`
- A commit once went through although a browser case had just failed, because the command checked the wrong exit code. The cause was the test: a bump can push a car just past its top speed. The case was corrected in `cba9cf1`.

### Final review
- A fresh reviewer read `366e7d6..be9e190`: nothing critical, two important findings and three minor ones, plus an older camera fault it had set aside. All six are fixed, each with a test that failed first: a crooked "straight ahead", no gas with relaxed hands, one-hand mode that never started at a high sensitivity, a race that started after the hands were gone, a camera that came on after leaving the screen, and an AI stand-in that ignored the race speed ([current/known-issues.md §3e](current/known-issues.md#3e-found-by-the-owner-and-fixed-on-2026-12-28-and-2026-12-29-d-011)).
- The first idea for the "stuck" timer broke an existing rule (a car whose driver's hands are lost is put back), so only a gentle brake on purpose switches it off.
- Decided without asking: the gas fades before the brake starts; a fist must be clearly more closed than the resting hands; "level" is 15° for the wheel and 30° for one hand.

### Not done, blocked or UNKNOWN
- **Public GitHub repository: not pushed.** The account signed in on this PC has no push access to `07Shivamthakur/HGRC`, and the owner hasn't said whether the commits may show their work email address in a public repository.
- Not tried with real hands: the new braking, the corner easing and the hands-free start.
- The in-race speed control and the booster are not designed yet.

---

## Template for new entries
```
## YYYY-MM-DD: <short title>
- Who / tool:
- Owner requests or decisions: (link D-xxx)
- Done:
- Evidence: (commit hash, test output, screenshot path, evidence file)
- Changed files:
- Not done / blocked / UNKNOWN:
- Docs updated: (which current/blueprint docs, known issues, questions)
```
