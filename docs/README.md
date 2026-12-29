# HGRC developer documentation

Developer-level documentation for HGRC: what the code does **today**, what has been **verified**, and what is **proposed**. For players: [player-guide.md](player-guide.md).

- Docs created 2026-12-22 to 2026-12-23. Session history is in [JOURNEY.md](JOURNEY.md).
- **Two apps are documented:**
  - The **new app** (`index.html`, `editor.html`, `src/`, `server/`), built on 2026-12-23. It is described in [current/](current/architecture.md), from the code committed locally on 2026-12-23 on branch `hand-steering-build` (not pushed; parent commit `f8ca25b`).
  - The **classic app**, the original code of commit `f8ca25b`, moved unchanged into `classic/` on 2026-12-23 (apart from encoding fixes). It is described in [classic/](classic/architecture.md).

## Evidence tags

Every claim about behaviour carries one of these tags, so current behaviour never gets mixed up with plans or guesses.

| Tag | Meaning |
|---|---|
| `[RUNTIME]` | Observed by running the code. The run's date and environment are named; see [running-and-testing.md](running-and-testing.md). |
| `[CODE]` | Established by reading the source. Not executed. |
| `[INFERRED]` | A reasoned conclusion from evidence, not directly observed. |
| `[PROPOSED]` | A plan. **Not built.** |
| `[UNKNOWN]` | No evidence either way. |
| `[OWNER]` | A decision or requirement stated by the project owner. |

Line references point at the files as they were when each page was written:
- the classic pages at commit `f8ca25b`, for example [car.js:156-168](../classic/car.js#L156-L168). The line numbers are unchanged after the move to `classic/`.
- the current pages at the working tree of 2026-12-23.

If the code changes, re-check them; `npm run docs:check` catches line ranges that run past the end of a file.

## Map of the docs

### New app (what exists now)
| Doc | Contents |
|---|---|
| [current/architecture.md](current/architecture.md) | Overview, classic → new mapping, module map, screen flow, game loop, input contract, units, storage, security and privacy, dependencies, tests |
| [current/controls.md](current/controls.md) | Hand steering in detail (tracker, filter, wheel maths, gestures, calibration, lost hands), keyboard, gamepad, phone, car physics |
| [current/ai.md](current/ai.md) | Racing-line AI and difficulty levels, item use, resets, the classic neural-network car |
| [current/maps-and-editor.md](current/maps-and-editor.md) | Map format v1 specification, how tracks are built, the six bundled maps, OpenStreetMap import, the map editor |
| [current/rendering-and-audio.md](current/rendering-and-audio.md) | three.js 3D view and quality levels, 2D view, mirror AR, split screen, HUD, sound |
| [current/multiplayer.md](current/multiplayer.md) | Split screen, online play (room codes, WebRTC, protocol, server API, security, privacy) |
| [current/known-issues.md](current/known-issues.md) | Open issues (KI-28 onwards), what was found and fixed on 2026-12-23, and the classic issues' status in the new app |

### Classic app (the original code, kept under `classic/`)
| Doc | Contents |
|---|---|
| [classic/architecture.md](classic/architecture.md) | Pages, script load order, global state, the game loop, coordinates and units, data formats, file inventory |
| [classic/controls.md](classic/controls.md) | Keyboard, phone tilt and blue-marker webcam controls |
| [classic/ai.md](classic/ai.md) | Neural network, sensors, the pre-trained "right-hand rule" brain, training page, race AI |
| [classic/maps-and-editor.md](classic/maps-and-editor.md) | World model, markings, route ("corridor") generation, bundled maps, world editor, OpenStreetMap import |
| [classic/rendering-and-audio.md](classic/rendering-and-audio.md) | Fake-3D chase camera, top-down view, minimap, network visualiser, sound |
| [classic/known-issues.md](classic/known-issues.md) | KI-01 to KI-27 with evidence and file references |

### Cross-cutting
| Doc | Contents |
|---|---|
| [player-guide.md](player-guide.md) | How to play, for players (not yet checked by a real player) |
| [running-and-testing.md](running-and-testing.md) | How to install, run and test (verified steps marked), HTTPS for other devices, what was verified and how, manual checks still to do |
| [provenance.md](provenance.md) | Where the code, libraries, model, AI brain, maps and assets come from; licences; unknowns |
| [decisions.md](decisions.md) | Owner decisions (D-xxx), proposals and provisional choices (P-xxx) |
| [open-questions-and-assumptions.md](open-questions-and-assumptions.md) | Open questions (with provisional answers), working assumptions, known unknowns |
| [JOURNEY.md](JOURNEY.md) | Dated development journey. Only evidenced history; gaps are marked unknown. |

### Blueprint (the plan, kept as the record of what was intended)
Most of it was built on 2026-12-23; see the build status at the top of [blueprint/blueprint.md](blueprint/blueprint.md).

| Doc | Contents |
|---|---|
| [blueprint/blueprint.md](blueprint/blueprint.md) | Vision, Light Wars AR inspiration, target architecture, phases, milestones, test criteria |
| [blueprint/hand-steering-design.md](blueprint/hand-steering-design.md) | The design hand steering was built from |
| [blueprint/2026-12-27-visual-overhaul-design.md](blueprint/2026-12-27-visual-overhaul-design.md) | The visual overhaul (D-009): wider roads, new screens, realistic 3D. Built 2026-12-27 to 2026-12-28 |
| [blueprint/2026-12-27-visual-overhaul-plan.md](blueprint/2026-12-27-visual-overhaul-plan.md) | Its 18-task build plan |
| [blueprint/2026-12-27-visual-overhaul-rulings.md](blueprint/2026-12-27-visual-overhaul-rulings.md) | Every smaller decision made while building it, the review's fixes and the deferred minor findings |
| [HANDOFF.md](HANDOFF.md) | Continue on another computer: set-up, where the work stands, what comes next |
| [blueprint/2026-12-28-speed-and-steering-design.md](blueprint/2026-12-28-speed-and-steering-design.md) | Race speed, gentler gas and brakes, steering sensitivity, hands-free start (D-011). Built 2026-12-28 to 2026-12-29 |
| [blueprint/2026-12-28-speed-and-steering-plan.md](blueprint/2026-12-28-speed-and-steering-plan.md) | Its 7-task build plan |
| [blueprint/2026-12-28-speed-and-steering-rulings.md](blueprint/2026-12-28-speed-and-steering-rulings.md) | Decisions made while building it |
| [blueprint/realistic-graphics.md](blueprint/realistic-graphics.md) | Realistic graphics: the original plan, partly built by the visual overhaul (D-009, 2026-12-28) |
| [blueprint/risks-and-dependencies.md](blueprint/risks-and-dependencies.md) | Risks, dependencies, what blocks what |

### Evidence
| Folder | Contents |
|---|---|
| [screenshots/](screenshots/README.md) | Dated screenshots with capture conditions (2026-12-22 classic, 2026-12-23 new app) |
| [evidence/](evidence/README.md) | Raw results of the runtime checks |

## Keeping these docs up to date
1. **Journey:** add a dated entry to [JOURNEY.md](JOURNEY.md) for every working session or change. Record only what happened, with evidence such as a commit hash, a test result or a screenshot.
2. **When code changes:** update the matching page in `current/`, its line references, and [current/known-issues.md](current/known-issues.md). Keep the blueprint text as the record of what was planned; update only its status notes.
3. **Decisions:** when the owner accepts, changes or rejects a provisional choice, update its status in [decisions.md](decisions.md) and the matching question in [open-questions-and-assumptions.md](open-questions-and-assumptions.md).
4. **Re-verifying:** run `npm test`, then `npm run smoke -- --evidence`. That stores a dated report in `evidence/` and dated screenshots in `screenshots/`. Describe them in those folders' README files, and don't overwrite earlier dates.
5. **Links:** run `npm run docs:check` before finishing; it must report no broken links.
