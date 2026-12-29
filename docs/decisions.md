# Decision log

Two kinds of entries:
- **D-xxx, owner decisions** `[OWNER]`: stated by the project owner and binding until changed.
- **P-xxx, proposals and provisional choices:** recommended by the planning work, or chosen while building under D-008. **None is approved by the owner yet** (P-013 is simply in use for these docs). Built ones are marked "Built (provisional)".

When a proposal is accepted or rejected, change its status, add the date, and move it into the D-list if accepted. Don't delete entries.

## Owner decisions

| ID | Date | Decision | Notes |
|---|---|---|---|
| D-001 | 2026-12-22 | **Hand-only steering** in place of the blue markers | Design proposal: [blueprint/hand-steering-design.md](blueprint/hand-steering-design.md) |
| D-002 | 2026-12-22 | Play modes: **with AI**, **with friends**, and a **third option to be specified** | Third option open (Q-01) |
| D-003 | 2026-12-22 | **Proper maps** are required | What "proper" means is open (Q-07) |
| D-004 | 2026-12-22 | One blueprint, **inspired by Light Wars AR**. **Exact AR scope not yet specified.** | [blueprint/blueprint.md](blueprint/blueprint.md); AR scope open (Q-02) |
| D-005 | 2026-12-22 | Inspect read-only and plan first: no edits, no project scripts, no installs or downloads, no commit, push or deploy during that step | Planning delivered in chat on 2026-12-22 |
| D-006 | 2026-12-22 | **Documentation stage:** keep thorough development documentation in the repo (`docs/`). Distinguish current behaviour, proposed work and unknowns. Include screenshots where feasible. Keep a **dated development journey with only evidenced history**, gaps marked unknown. **No gameplay edits, no dependency installs, no push, no deploy.** A player-facing how-to-use guide **comes later**, once the features exist. | These docs |
| D-007 | 2026-12-22 | **Realistic graphics are a future goal**, not current work. Continue planning and documenting only. | [blueprint/realistic-graphics.md](blueprint/realistic-graphics.md). Partly superseded on 2026-12-27 by D-009, which makes a realistic look current work |
| D-008 | 2026-12-23 | **Build stage.** After the documentation stage the owner wrote: "start working finish everything". Interpreted as: build the whole blueprint that can be built and checked on this machine, choose provisional answers to the open questions, and record each choice here for review. **Limits kept:** no commit, push or deploy (not asked for); nothing published or shared outside this machine; installs only as local npm devDependencies plus the hand-tracking model download. This replaces D-006's "no gameplay edits, no installs" for this stage; D-006's documentation rules still apply. | The interpretation is Claude Code's, not the owner's words; **the owner should confirm it.** Provisional choices: P-014 to P-024 below. What was built: [JOURNEY.md](JOURNEY.md#2026-12-23-session-2-build-stage) |
| D-009 | 2026-12-27 | **Visual overhaul.** The owner wrote: "game is great, lets work on ui and design also widen the road a bit", then "yup" to an outline of new screens and wider roads, then "also can we do something close to ashpalt". Asked what that means: "design and lookwise, realistic graphics". Offered three approaches with B recommended: "go with whas best". So: wider roads, one look for every screen, and realistic 3D using CC0 photo materials and code-built original cars (approach B). | Design: [blueprint/2026-12-27-visual-overhaul-design.md](blueprint/2026-12-27-visual-overhaul-design.md), **approved by the owner on 2026-12-27** ("right go ahead, i approve"). Plan: [blueprint/2026-12-27-visual-overhaul-plan.md](blueprint/2026-12-27-visual-overhaul-plan.md). Replaces P-021 and answers Q-13. **Built 2026-12-27 to 2026-12-28** (plan Tasks 1–18, local commits 5920121, e3be77e, 3f911e1 and 395fd96); final measurements in [running-and-testing.md §4d-4](running-and-testing.md#4d-4-final-measurements-2026-12-28-plan-task-18). D-008's limits on push and deploy still apply; local commits are allowed since D-010 |
| D-010 | 2026-12-28 | **Two answers during the visual overhaul**, given by picking options in a multiple-choice prompt (the owner had asked "IS IT DONE?" and then "ask in quiz format"). (1) **Auto quality ignores the time hand tracking takes**: option "Ignore tracker time (Recommended)", answering Q-20. (2) **Local commits are allowed**: option "Yes, commit locally", to the question whether each finished phase may be committed to the local branch, never pushed or uploaded. | Commits go to `hand-steering-build` only, made with explicit paths and never including `server/Untitled-1.py`. Pushing, publishing and deploying are still not allowed. The phase snapshots of 2026-12-27 were turned into three local commits ([JOURNEY.md](JOURNEY.md#2026-12-28-session-4-continued-auto-quality-and-a-stop-for-the-owner)) |
| D-011 | 2026-12-28 | **Speed and steering.** The owner wrote: "car is running to fast give some acceleration control aswell, im constantly colliding also sensi option". Offered four changes (a Slow / Medium / Fast race speed, gas that eases off in corners, braking that grows as the hands close, a Steering sensitivity slider): "yes build the four speed and steering changes". In the same message: "how can i start without clicking". | Design: [blueprint/2026-12-28-speed-and-steering-design.md](blueprint/2026-12-28-speed-and-steering-design.md). The hands-free start's design and every number are Claude Code's calls. The owner then added: "i meant while playing like in other games … player has control over speed", and a booster that refills by drifting and is fired with a pinch. That is **to be brainstormed next**, before more graphics work |
| D-012 | 2026-12-28 | **Publish the game.** "deploy this in https://github.com/07Shivamthakur/HGRC once done", then "first task for u is to put this on that github and also deploy it on vercel, or somewhere and give me the link". Replaces D-010's "never pushed" for that repository and allows the Vercel deployment. | **Vercel: done**, https://hgrc-sigma.vercel.app (the player files only: no `docs/`, `server/` or `tests/`; online rooms need the game's own server, so they don't work there). **GitHub: not pushed yet.** The account signed in on this PC has no push access to that repository, and the owner hasn't said whether the commits may show their work email address in a public repository |

## Proposals and provisional choices

Status words:
- **Proposed:** not built, awaiting approval.
- **Built (provisional):** built under D-008 on 2026-12-23 without the owner approving this specific choice. It stays provisional until the owner accepts or changes it.
- **Adopted:** in use and not in question.

Where the code is described: [current/](current/architecture.md).

### Proposals from the planning stage (2026-12-22)

| ID | Proposal | Rationale | Status |
|---|---|---|---|
| P-001 | Hand tracker: trial **MediaPipe Hand Landmarker** against TF.js hand-pose in Phase 1a; host the model locally | Mature in-browser hand tracking, works offline | **Built (provisional), 2026-12-23.** MediaPipe Hand Landmarker (`@mediapipe/tasks-vision` 1.5.0) with the model served from this server. **The TF.js comparison was not done.** See [current/controls.md](current/controls.md). |
| P-002 | **Input layer:** steering, throttle, brake, action, tracked; every controller (hands, keyboards, phone, legacy markers, AI, remote players) goes through it | Swappable controls; fixes KI-04 and KI-06 | **Built, 2026-12-23**, without the legacy blue markers (not ported). |
| P-003 | **Fixed 60 Hz simulation**, separate from drawing, with a seeded random generator | Fairness, online play, tests; fixes KI-01 | **Built, 2026-12-23** |
| P-004 | **JSON map format v1** (never executed) with grid, checkpoints, laps, metadata, source and licence | Safety, map choice, laps; fixes KI-10 and KI-11 | **Built, 2026-12-23** ("hgrc-map" v1). Progress along the route replaces separate checkpoints. See [current/maps-and-editor.md](current/maps-and-editor.md). |
| P-005 | Phase order 0 → (1 ∥ 2) → 3 / 4a → 4b → 5 → 6, with graphics track G after 3 | Unblocks the core requirement first | **Superseded:** all buildable phases were done in one session under D-008, so there were no separate milestones. |
| P-006 | Online play: one player's game is host and in charge; players connect directly via WebRTC with room codes; up to 4 players; no chat | Matches the "room code" idea; cheaper than an always-on game server | **Built (provisional), 2026-12-23.** Room codes go through the bundled Node server. No STUN/TURN by default, so local network only. See [current/multiplayer.md](current/multiplayer.md). |
| P-007 | A dependable racing-line AI as the baseline; neural-network cars as optional personalities; 3–7 opponents | Today's AI only follows the right-hand wall along one corridor | **Built (provisional), 2026-12-23.** Pure-pursuit AI on three levels plus "mixed"; the classic neural brain as an optional opponent. 0–7 opponents, default 5. See [current/ai.md](current/ai.md). |
| P-008 | AR: try **option A (mirror AR)** first | Works on every laptop; low risk | **Built (provisional), 2026-12-23:** the camera image behind the 3D view. Q-02 (the AR scope) is still the owner's to answer. |
| P-009 | **Separate the renderer from the simulation** (G0) in Phase 0; current look kept as the Low quality level | Lets realistic graphics come later without rewriting the game | **Built, 2026-12-23.** A three.js view with low/medium/high quality, and a 2D canvas view as the fallback. Realistic graphics are still a future goal (D-007). |
| P-010 | Convert the UTF-16 files to UTF-8; add `<meta charset="utf-8">` to every page | Fixes KI-18 and KI-19 | **Done, 2026-12-23** for the classic files (line numbers unchanged). |
| P-011 | Keep the **keyboard** as a permanent fallback control | Accessibility, debugging, hand-tracking failures | **Built, 2026-12-23.** Also a "Use keyboard instead" button on the hand-check screen. |
| P-012 | Tooling: ES modules and/or a build tool, plus a test runner (`package.json`) | Needed for tests and later engines; the current setup has no build | **Built (provisional), 2026-12-23:** ES modules with **no build step**, `node:test`, a Node static and signalling server, and a headless-Chrome smoke script. Two devDependencies only (three, MediaPipe), copied to `vendor/`. |
| P-013 | Documentation conventions: evidence tags, dated screenshots and evidence, JOURNEY entries per session | Adopted for these docs on 2026-12-22 to meet D-006; the owner can change them | Adopted (docs only) |

### Provisional choices made while building (2026-12-23, under D-008)

Each answers an open question for now. The owner can change any of them.

| ID | Choice | Open question | Why this choice | Status |
|---|---|---|---|---|
| P-014 | **Third play option = time trial** against your own best lap ("ghost"), saved in the browser | Q-01 | Small, works offline, no new rules; uses the deterministic simulation | Built (provisional) |
| P-015 | **Pickups** inspired by Light Wars items: boost, shield, flash. **On by default** in AI and online races, a setting turns them off, never in time trials. | Q-06 | Gives races some of the Light Wars feel. **Differs from the planning proposal**, which said "off by default". | Built (provisional) |
| P-016 | **"Proper maps"** = six bundled maps: three circuits generated by script (oval, serpentine, figure-eight), two city sprints and one city circuit converted from the classic saves (OpenStreetMap-derived), plus a map editor with OpenStreetMap file import | Q-07 | Covers both readings of "proper maps" (race circuits and real streets) | Built (provisional) |
| P-017 | **Default controls:** player 1 hands (two-hand wheel, automatic throttle), player 2 keyboard | Q-04 | Hand steering is the headline feature (D-001). The hand-check screen offers keyboard if the camera fails. | Built (provisional) |
| P-018 | **Keep the classic app** unchanged under `/classic/`, apart from the encoding and charset fixes | Q-08 | Nothing is lost; the new app doesn't depend on it | Built (provisional) |
| P-019 | **Desktop browser with a webcam first.** Phone tilt and touch buttons exist but weren't tested on a device | Q-03, Q-14 | The machine available for testing is a desktop | Built (provisional) |
| P-020 | **Same-screen (2 players) and online (up to 4 players) both built**; online is local-network only by default; no accounts, no chat | Q-05, Q-10 | P-006; guest play only keeps personal data out | Built (provisional) |
| P-021 | **Art direction:** clean, low-poly, procedurally generated 3D (no downloaded art) | Q-13 | No asset licences to clear; quality levels leave room for realistic graphics later (D-007) | **Replaced by D-009**, built on 2026-12-28. The low-poly look stays in the code as the Low level and as the fallback when the art files are missing |
| P-022 | **3D engine: three.js** 0.188.0 | Q-15 | Small, MIT-licensed, no build step needed. Babylon.js and PlayCanvas were not trialled. | Built (provisional) |
| P-023 | **Online hosting:** the bundled Node server serves the game and passes connection messages; no hosted server, STUN or TURN is set up | Q-17 | Needs no budget; works on a local network | Built (provisional) |
| P-024 | **Hand-tracking telemetry blocked:** the page's Content Security Policy allows network requests only to this server, which stops MediaPipe's usage-logging request | (privacy, D-008) | Camera use should send nothing off the device | Built. The block was seen working in Chrome on 2026-12-23. |
