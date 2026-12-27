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
  - Details: [running-and-testing.md §4c](running-and-testing.md#4c-what-was-verified-on-2026-12-27-visual-overhaul-d-009).


### Evidence
- `npm run docs:check`: all links resolve. `[RUNTIME]`

### Not done, blocked or UNKNOWN
- Plan Tasks 6 to 18 (HUD, the other screens, the realistic 3D work) are not built yet.
- The owner's PC was found to have Intel integrated graphics (from the system's own report) `[RUNTIME]`. The game's frame rate on it is **UNKNOWN**: the design makes measuring it the first step.
- Changes since commit d0486f5 are still **not committed**. The owner was asked whether finished phases may be committed locally and has not answered.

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
