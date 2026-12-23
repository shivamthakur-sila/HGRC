# HGRC blueprint: hand-steered racing inspired by Light Wars AR

> **Status: the plan as written on 2026-12-22 to 2026-12-23, kept as the record of what was intended.** Most of it was **built on 2026-12-23** under D-008 ("start working finish everything"), with provisional choices for the open questions; see the build status below and [../decisions.md](../decisions.md).
> What exists now: the new app in [../current/](../current/architecture.md); the classic app in [../classic/](../classic/architecture.md).
> Owner requirements are tagged `[OWNER]`. The `[PROPOSED]` tags below describe the plan at the time it was written.
> Last revised: 2026-12-23.

**Build status (2026-12-23)**

| Part of the plan | Status | Where it is described |
|---|---|---|
| Phase 0: foundation (modules, fixed 60 Hz step, input layer, JSON maps, tests, renderer split) | Built | [current/architecture.md](../current/architecture.md) |
| Phase 1: hand-only steering | Built with MediaPipe, **without the planned tracker trial** (P-001). **Not yet tried with real hands**, so the M1 test criteria are not met. | [current/controls.md](../current/controls.md) |
| Phase 2: proper maps | Built (provisional reading of "proper maps", P-016): 6 maps, editor, OpenStreetMap file import | [current/maps-and-editor.md](../current/maps-and-editor.md) |
| Phase 3: play with AI | Built: racing-line AI on three levels, optional classic neural car | [current/ai.md](../current/ai.md) |
| Phase 4a: same screen | Built: 2 players | [current/multiplayer.md](../current/multiplayer.md) |
| Phase 4b: online | Built for the local network; **only tried in two windows on one computer** | [current/multiplayer.md](../current/multiplayer.md) |
| Phase 5: Light-Wars-inspired layer | Pickups and mirror AR (option A) built **provisionally** (P-015, P-008); Q-02 still open | [current/rendering-and-audio.md](../current/rendering-and-audio.md) |
| Phase 6: third play option | Time trial with a ghost, **provisional** (P-014); Q-01 still open | [current/architecture.md](../current/architecture.md) |
| Track G: realistic graphics | G0 done; a basic low-poly 3D view (part of G1) exists; **realism (G2–G4) not started** and still a future goal (D-007) | [realistic-graphics.md](realistic-graphics.md) |

The test criteria in this document were not run as written. What was run, and its results, is in [../running-and-testing.md](../running-and-testing.md#4-what-was-verified-on-2026-12-23).

## 1. Owner requirements `[OWNER]`
1. **Hand-only steering** in place of the blue markers.
2. **Play with AI or with friends**, plus a **third play option that hasn't been specified yet**.
3. **Proper maps.**
4. One blueprint, **inspired by Light Wars AR**. **The exact AR scope is not yet specified.**
5. **More realistic graphics later** in place of the current skeletal simulation. A future goal, not current work.
6. For now: planning and documentation only. No gameplay edits, no dependency installs, no push, no deploy. A player-facing guide comes once the features exist.

## 2. Concept (proposed)
> Raise your bare hands, grip an invisible steering wheel, and race AI rivals or friends through real-world and designed tracks. No markers, controllers or extra hardware.

Design pillars:
- **Hardware-free:** a webcam or phone camera and your hands.
- **Readable races:** a few opponents who drive well, not 100 clones.
- **Real places:** maps can come from OpenStreetMap, with proper credit.
- **Works offline** for solo and same-screen play.
- **Graphics can be upgraded later** without touching the game logic.

## 3. What comes from Light Wars AR
Facts and how sure we are of them: [../provenance.md](../provenance.md#4-inspiration-for-the-blueprint-light-wars-ar). Only the game ideas are borrowed; no name, art or branding.

| Light Wars AR (reported) | HGRC version (proposed) | Phase |
|---|---|---|
| "Hardware-free", "all lighting conditions" | Bare-hand steering; lighting robustness is a test gate | 1 |
| Camera turns your surroundings into the arena | An AR layer whose scope is open (options A/B/C below) | 5 |
| Solo: drones, then a boss after waves | **vs AI:** a field of AI racers plus a tougher "boss" AI on each map | 3 |
| Free For All by private room code, up to 4 players; Teams 3v3 | **With friends:** room codes, 4 players first; teams later | 4 |
| Items: grenades, rockets, flash bang | Optional pickups triggered by gestures (for example a boost, a brief "flash" that dims rivals' view, a shield). Off by default per room. | 5 |
| Works offline | Solo and same-screen modes work with no network | 0–4a |
| Three modes (Solo / FFA / Teams) | Reference point for the **third HGRC play option**, which is undecided | 6 |

## 4. Target architecture (proposed)

```mermaid
flowchart LR
  subgraph Inputs
    H[Hand tracker] --> IP
    K[Keyboard xN] --> IP
    P[Phone tilt] --> IP
    M[Legacy markers] --> IP
    AI[AI drivers] --> IP
    NET[Remote players] --> IP
  end
  IP[Input layer:<br/>steer, throttle, brake, action, tracked] --> SIM
  MAP[(JSON maps v1)] --> WORLD[World and track:<br/>grid, checkpoints, laps]
  WORLD --> SIM[Fixed-step simulation, 60 Hz<br/>repeatable, car-to-car collisions]
  SIM --> SNAP[Read-only state snapshot]
  SNAP --> R2D[Canvas 2D renderer<br/>current look, low tier]
  SNAP --> R3D[3D renderer<br/>future realistic tier]
  SNAP --> HUD[HUD and audio]
  SIM <--> SESSION[Session and modes:<br/>vs AI, friends, third option]
```

Key structural proposals:
1. **Input layer** (`[PROPOSED]`, decision P-002). Every controller produces the same shape of input: steering −1 to 1, throttle 0 to 1, brake 0 to 1, an action button, and whether the hands are tracked. The car reads smooth steering values, which replaces today's `tilt`/flags split ([car.js:156-168](../../classic/car.js#L156-L168)).
2. **Fixed-step, repeatable simulation** (P-003). 60 steps per second, separate from drawing, with a seeded random number generator so runs can be replayed. This is required for fairness, online play and testing (fixes KI-01).
3. **The renderer only reads state** (P-009). Drawing must never change the simulation. That lets the current Canvas 2D look and a future 3D renderer exist side by side ([realistic-graphics.md](realistic-graphics.md)).
4. **Maps as data** (P-004). Versioned JSON, never executed, with a starting grid, ordered checkpoints, laps, metadata, source and licence (fixes KI-10, KI-11).
5. **Session and modes layer:** menu → map → mode → race → results. This replaces wiring each mode into its own HTML page, and leaves a slot for the third play option.

Whether to adopt ES modules and/or a build tool is an open decision (P-012). Phase 0 adds a test runner, which brings in `package.json`.

## 5. Phases and milestones

Sizes are rough: S = days, M = 1–3 weeks, L = more than 3 weeks, for one developer. `[INFERRED]` estimates.

| Phase | Name | Size | Needs | Status (2026-12-23) |
|---|---|---|---|---|
| 0 | Foundation | S | none | Not started |
| 1 | Hand-only steering | M | 0 | Not started |
| 2 | Proper maps | M–L | 0 | Not started |
| 3 | Play with AI | M | 2 | Not started |
| 4a | Friends: same screen | M | 0, 2 | Not started |
| 4b | Friends: online room codes | L | 4a | Not started |
| 5 | Light-Wars-inspired layer: items and AR trial | M | 1, 3, 4a, AR decision | Not started |
| 6 | Third play option and polish | ? | Owner defines the option | Not started |
| G | Realistic graphics track | L | G0 in 0/2; G1+ after 3 | Not started ([details](realistic-graphics.md)) |

```mermaid
flowchart LR
  P0[0 Foundation] --> P1[1 Hands]
  P0 --> P2[2 Maps]
  P2 --> P3[3 AI]
  P0 --> P4a[4a Same-screen]
  P2 --> P4a
  P4a --> P4b[4b Online]
  P1 --> P5[5 Items + AR trial]
  P3 --> P5
  P4a --> P5
  P0 -. G0 renderer split .-> G[G Realistic graphics]
  P3 --> G
  Q1{{Owner: third option}} --> P6[6 Third option + polish]
  Q2{{Owner: AR scope}} --> P5
```

### Phase 0: Foundation `[PROPOSED]`
**Scope:**
- Convert the 3 UTF-16 files to UTF-8 (KI-18) and add `<meta charset>` to every page (KI-19).
- Remove `.DS_Store`; decide the licence ([../provenance.md](../provenance.md#6-to-do-before-any-public-release-proposed)).
- Fixed-step simulation (KI-01).
- Remove the duplicate helper functions (KI-17).
- Guard against maps without a Target (KI-10).
- Create audio on the first user gesture (KI-09).
- Keyboard controls that support several players (KI-04).
- **G0:** separate the renderer from the simulation.
- Local HTTPS for testing on phones.
- Unit tests for geometry and physics, plus a scripted browser smoke test that reuses the 2026-12-22 probe method.

**M0 exit criteria:**
- Every page behaves as recorded in [../running-and-testing.md](../running-and-testing.md) (manual checklist passes).
- A 30-second scripted keyboard run ends within 1 unit of the same position at 60 Hz and 120 Hz display rates.
- Unit tests pass; grep and git diff work on every source file.
- No uncaught exceptions on any page; no mojibake.

### Phase 1: Hand-only steering `[PROPOSED]`, the core requirement
Design: [hand-steering-design.md](hand-steering-design.md).

**Scope:**
- 1a: trial hand trackers on 2 laptops, 1 Android phone and 1 iPhone.
- 1b: hand input through the input layer.
- 1c: calibration, on-screen feedback and settings.
- 1d: make hands the default; markers become a legacy option.

**M1 exit criteria** (targets for the owner to confirm):
- 95% of the time, steering responds within **100 ms** of a hand movement (laptop webcam).
- Both hands tracked in **95% or more** of frames in office light; **85% or more** in dim (about 50 lux) and backlit rooms.
- With hands still, steering wobbles by **1.5° or less**.
- **Zero** invalid steering values in a 10-minute stress run: empty frame, one hand, three hands, face only.
- At least 5 testers with varied skin tones, sleeves and jewellery finish a race; at least 4 rate the control "good".
- 50 fps or more with tracking on, on the target laptop.
- **Decision point:** if these are missed, keep tuning, switch tracker, or make one-hand mode the default.

### Phase 2: Proper maps `[PROPOSED]`
**Scope:**
- JSON map format v1 (metadata, source and licence, point-to-point or circuit, start grid, ordered checkpoints, finish, laps).
- A converter for the 3 existing maps; a map picker.
- Laps, checkpoints and wrong-way detection.
- Editor:
  - rebuild the map after edits (KI-12)
  - load files (KI-13)
  - grid and checkpoint tools
  - a checker that rejects unreachable targets (KI-15), too few grid slots, and circuits that aren't closed
- Fix OpenStreetMap import (KI-14) and add a credit field.
- A curated pack of 3–5 maps.

What "proper maps" means is open: see Q-07 in [../open-questions-and-assumptions.md](../open-questions-and-assumptions.md).

**M2 exit criteria:**
- No map loads through `<script>`.
- The checker rejects broken maps.
- A keyboard driver can finish a lap on every curated map.
- The largest map loads in **3 s or less** on a mid-range Android phone.
- The OpenStreetMap credit is shown for OSM maps.
- Lap counting survives shortcutting and driving backwards (scripted tests).

### Phase 3: Play with AI `[PROPOSED]`
**Scope:**
- A dependable baseline AI that follows a racing line at sensible speeds on any valid map (P-007). The neural-network cars stay as optional "personalities".
- AI that senses other cars.
- Difficulty levels and a "boss" AI.
- 3–7 opponents by default (Q-11), drawn as full car models.
- Fixes KI-07, KI-08 and KI-20 (opponent models), plus car-to-car collisions.

**M3 exit criteria:**
- Normal AI finishes **98% or more** of 50 repeatable runs per map and is never stuck for more than 3 s.
- Lap times differ by **5% or more** between difficulty levels.
- Playtesters win **40–60%** of races on Normal.
- 8 cars at 50 fps or more on the target laptop.

### Phase 4a: Friends on the same screen `[PROPOSED]`
**Scope:** 2-player split screen, using two keyboards, keyboard plus hands, or **two people sharing one camera** with one hand each.

**M4a exit criteria:** the two inputs never interfere with each other; split screen at 60 fps on the target laptop; works with the network off.

### Phase 4b: Friends online `[PROPOSED]`
**Scope:**
- Up to 4 players joined by room code.
- One player's game acts as host and is in charge of the race; players connect directly through WebRTC data channels (P-006).
- Players send their inputs to the host; the host sends back the race state about 20 times a second.
- Remote cars move smoothly between updates; your own car responds instantly and is corrected by the host.
- A small matchmaking service, plus relay servers for networks that block direct connections.
- Reconnect support. No chat at first (safety).

**M4b exit criteria:**
- Joining takes **10 s or less**.
- With simulated 150 ms lag and 2% packet loss, cars stay within one car length after correction.
- The race ends cleanly if the host leaves.
- A 30-minute session stays in sync.
- **Hosting needs owner approval** `[OWNER]` (no deploys yet).

### Phase 5: The Light-Wars-inspired layer `[PROPOSED]`, starting with a decision
**Scope:**
- 5a: 2–3 pickups triggered by gestures, which each room can switch off.
- 5b: a short AR trial once the owner picks a scope:
  - **(A) "Mirror AR":** the webcam feed as background, with your hands and the track drawn over it. Works on any laptop. **Recommended first.**
  - **(B) "Tabletop AR":** the track anchored to a real floor or table through the browser's WebXR AR mode. Supported on Android Chrome; probably not on iOS Safari (check at decision time).
  - **(C) Room-scale:** like Light Wars, players physically move. It clashes with seated hand steering and probably needs a native app.

**M5 exit criteria:** pickups don't make the M3 or M4 results worse; the AR option and its scope are written up in [../decisions.md](../decisions.md); the chosen prototype runs at **30 fps or more** on the target device.

### Phase 6: Third play option and polish `[PROPOSED]`
- The scope waits for the owner's answer (Q-01). Ideas, not decisions:
  - time trial against your own best run
  - "train your own AI", building on [sim.html](../../classic/sim.html)
  - teams
  - battle mode with items
- Also: accessibility (one-hand mode, seated play, colour-blind-safe HUD), a tutorial, settings, and the **player-facing guide** (D-006).

### Track G: Realistic graphics `[PROPOSED]`, future
See [realistic-graphics.md](realistic-graphics.md). G0 (renderer separation) happens in Phase 0. The main work starts after Phase 3, once gameplay is stable.

## 6. Explicitly out of scope right now
- Any code change, dependency install, push or deploy `[OWNER]`.
- Accounts and sign-in, chat, monetisation, app-store releases: not requested.
- Re-creating Light Wars AR or any other existing game.
