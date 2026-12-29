# Race speed, gentler gas and brakes, steering sensitivity, hands-free start: plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a Slow / Medium / Fast race speed for every car, automatic gas that eases off in corners, braking that grows as the hands close, a Steering sensitivity slider, and a race start on the hand-check screen that needs no click.

**Architecture:**
- The race speed is a factor on the race (`Race.speedMul`). It goes into each car's driving modifiers (`effectMods`) and into the AI's speed profile.
- The corner lift is a pure function that the session applies to local inputs.
- The graded brake is a new hand measure (`closure`) inside `HandSteering`.
- Sensitivity is a conversion on top of the stored full-lock angle.
- The auto start is a pure helper next to the hand checklist, which the hand-check screen calls each frame.

**Tech Stack:** plain ES modules, `node --test` unit tests, the CDP smoke run (`scripts/smoke.mjs`).

**Spec:** [2026-12-28-speed-and-steering-design.md](2026-12-28-speed-and-steering-design.md)

## Global Constraints

- Race speeds: `slow: 0.6`, `medium: 0.8`, `fast: 1`. The setting default is `'medium'`, while the `Race` default is `'fast'`, so the menu scene and old callers don't change.
- Labels: "Slow (90 km/h)", "Medium (120 km/h)", "Fast (150 km/h)".
- Corner lift: `g = clamp((|steer| − 0.35)/0.45, 0, 1) × clamp((v/vTop − 0.45)/0.25, 0, 1)`; throttle × (1 − g); brake = max(brake, 0.1 × g). Hands in "auto" throttle only.
- Closure per finger: `clamp((1.3 − r)/0.4, 0, 1)`, with `r` = |tip − wrist| / |PIP − wrist|; hand = mean of the four fingers. Brake = `clamp((c − 0.35)/0.5, 0, 1)`. A full fist = 1 plus reverse as today. Pinch mode keeps fists only.
- Sensitivity 1..10: `fullLockDeg = 75 − 5 × s`; stored as `hands.fullLockDeg`.
- Auto start: `AUTO_START_MS = 1000` of continuous "seen and level".
- Deterministic simulation; camera frames stay on the device; no new dependencies; system fonts; commits are local, on `hand-steering-build`, with explicit paths (D-010).

## Review Focus

1. **An online client with a different saved race speed** races at the host's speed, including its own predicted car (`#clientStep` uses `effectMods(me, race.speedMul)`). Covered by Task 2's online smoke check.
2. **A car stopped at full lock** (after a crash) must still drive off under automatic gas. Covered by Task 3's "no change when slow" test.
3. **Relaxed, open hands** must not brake. Covered by Task 4's open-hand test.
4. **Hands that drop out during the auto-start second** reset it. Covered by Task 6's reset test.
5. **Old saved settings and ghosts:** a saved `fullLockDeg` between steps, and ghosts under the old key. Covered by Tasks 2 and 5.

---

### Task 1: Race speed in the simulation and the AI

**Files:** modify `src/sim/car.js`, `src/sim/items.js`, `src/sim/race.js`, `src/ai/driver.js`, `src/game/raceSetup.js`; test `tests/sim.test.mjs`.

**Interfaces:**
- Produces:
  - `RACE_SPEEDS` (frozen `{ slow: 0.6, medium: 0.8, fast: 1 }`) and `raceSpeedMul(name) → number` (unknown → 1), both in `car.js`;
  - `effectMods(car, raceMul = 1)` (speedMul and accelMul × raceMul);
  - `new Race({ …, speed = 'fast' })`, with `race.speed` and `race.speedMul`;
  - `new AIDriver(track, difficulty, rng, speedMul = 1)`;
  - `buildRace(data, entrants, { laps, items, seed, speed })`.

- [ ] Step 1: write the tests:
  - `race speed: Slow and Medium cap the top speed at 0.6 and 0.8 of Fast`: stepCar for 10 s with `effectMods(car, k)`; speed within 1 of `420 × k`.
  - `race speed: a boost multiplies on top`: `effectMods({ boostT: 1, flashT: 0 }, 0.8).speedMul` ≈ 1.08.
  - `race speed: the race passes its speed to every car, and unknown names race at Fast`: a Race on oval-raceway with `speed: 'slow'` has speedMul 0.6. After 20 s of full throttle on a straight start, no car exceeds `0.6 × 420 + 1`. `raceSpeedMul('warp') === 1`.
  - `race speed: AI corner speeds and boost check follow the race speed`: the profile maximum of `new AIDriver(track, 'hard', rng, 0.6)` is ≤ `420 × 0.985 × 0.6 + 1`.
- [ ] Step 2: run `node --test tests/sim.test.mjs`. Expected: the new tests FAIL (no export or option).
- [ ] Step 3: implement. `Race.step` calls `effectMods(car, this.speedMul)`. `buildRace` passes `speed` to the Race and `race.speedMul` to each AIDriver. The AI profile cache key includes speedMul.
- [ ] Step 4: run `npm test`. Expected: all pass.
- [ ] Step 5: commit (explicit paths).

### Task 2: Race speed in the game: set-up, online, ghosts, HUD and sound

**Files:** modify `src/game/storage.js`, `index.html`, `src/game/app.js`, `src/game/session.js`; test `tests/storage.test.mjs` and `scripts/smoke.mjs`.

**Interfaces:**
- Consumes Task 1's `buildRace(…, { speed })` and `race.speedMul`.
- Produces:
  - `DEFAULT_SETTINGS.raceSpeed = 'medium'`;
  - `loadGhost(mapId, laps, speed = 'fast')` and `saveGhost(mapId, laps, ghost, speed = 'fast')`. Fast uses the old key, the others `<old key>.<speed>`;
  - `#opt-speed` select in `#row-speed`.

- [ ] Step 1: write the tests:
  - `storage: race speed defaults to Medium, also for saved settings without it`;
  - `storage: ghosts are kept per race speed; ghosts saved before are the Fast ones` (legacy key `hgrc.ghost.v1.m.1` loads as fast; slow and medium are separate);
  - smoke `set-up: race speed is on the set-up screen, Medium by default, and Slow slows every car`: open AI set-up, `#opt-speed` = medium, set slow, keyboard race in 2D. `session.race.speedMul === 0.6`, the HUD max is `0.6 × 420`, and after 6 s of ArrowUp the car's speed is ≤ 253.
- [ ] Step 2: run `node --test tests/storage.test.mjs` and the smoke case. Expected: FAIL.
- [ ] Step 3: implement:
  - `openSetup` and `readSetup` handle `raceSpeed`;
  - `startLocal` and `hostStart` pass `speed: s.raceSpeed`. The online config carries it, and the client's `buildRace(c.mapData, local, c)` picks it up;
  - the trial ghost loads and saves with the speed;
  - session: the HUD `maxSpeed` and the engine sound use `CAR.maxSpeed × race.speedMul`, and `#clientStep` uses `effectMods(me, race.speedMul)`;
  - add a speed check to the online smoke case: the client's `race.speedMul` equals the host's.
- [ ] Step 4: run `npm test` and the touched smoke cases. Expected: pass.
- [ ] Step 5: commit.

### Task 3: Automatic gas eases off in corners

**Files:** create `src/input/cornerLift.js`; modify `src/input/hands/handSteering.js` and `src/game/session.js`; test `tests/hands.test.mjs`.

**Interfaces:**
- Produces:
  - `cornerLift(input, speed, vTop) → input` (a new object; inputs without `cornerLift: true` are returned unchanged);
  - HandSteering auto-mode output carries `cornerLift: true`.

- [ ] Step 1: write the tests:
  - `corner lift: steering hard at speed lifts the gas and brakes lightly`: `{ steer: 0.8, throttle: 1, cornerLift: true }` at 400 of 420 gives throttle 0 and brake 0.1;
  - `corner lift: no change when slow, when steering gently, or when the input is not marked`: speed 150 at full lock is unchanged, steer 0.3 is unchanged, and an unmarked input is unchanged;
  - `Automatic hand gas marks its input for the corner lift; Push and Pinch do not`.
- [ ] Step 2: run. Expected: FAIL.
- [ ] Step 3: implement. Session `#pollInputs` applies `cornerLift(i, car.speed, CAR.maxSpeed × race.speedMul)` for each player's car.
- [ ] Step 4: run `npm test`. Expected: pass.
- [ ] Step 5: commit.

### Task 4: Braking grows as the hands close

**Files:** modify `src/input/hands/handGeometry.js` and `src/input/hands/handSteering.js`; test `tests/hands.test.mjs` (adds a `'half'` pose to the synthetic hand: each tip at its PIP joint, 0.08 further up the finger).

**Interfaces:** produces `closure(lm, aspect) → 0..1`.

- [ ] Step 1: write the tests:
  - `closure: open hand 0, fist 1, half-closed in between`;
  - `half-closed hands brake gently with no gas and no reverse; open hands don't brake; fists still brake fully`, for the wheel and one hand;
  - `Pinch to accelerate keeps fists-only braking`.
- [ ] Step 2: run. Expected: FAIL.
- [ ] Step 3: implement. Brake = the fist's 1 or the graded value; any brake sets throttle 0 (auto and push); allowReverse only with the fist.
- [ ] Step 4: run `npm test`. Expected: pass, including the old fist test.
- [ ] Step 5: commit.

### Task 5: Steering sensitivity slider

**Files:** modify `src/input/hands/handSteering.js`, `index.html` and `src/game/app.js`; test `tests/hands.test.mjs` and `scripts/smoke.mjs`.

**Interfaces:** produces `sensitivityToLock(s) → degrees` and `lockToSensitivity(deg) → 1..10`.

- [ ] Step 1: write the tests:
  - `steering sensitivity: 1..10 maps to 70°..25°; today's 45° is 6; angles between steps round`;
  - smoke `settings: Steering sensitivity replaces the full-lock angle and saves it as an angle`: set `#set-sens` to 10, and saved `hands.fullLockDeg === 25`.
- [ ] Step 2: run. Expected: FAIL.
- [ ] Step 3: implement. `#set-sens` (range 1–10) shows "Low … High" and its number, and replaces `#set-lock`.
- [ ] Step 4: run. Expected: pass.
- [ ] Step 5: commit.

### Task 6: Hands-free start on the hand-check screen

**Files:** modify `src/input/hands/checklist.js`, `src/game/app.js` and `index.html`; test `tests/hands.test.mjs` and `scripts/smoke.mjs`.

**Interfaces:** produces `AUTO_START_MS = 1000` and `autoStart(since, ready, now) → { since, go }`.

- [ ] Step 1: write the tests:
  - `auto start: goes after 1 s of seen-and-level, and starts over when the hands drop`;
  - smoke `hand check: holding both hands level starts the race by itself`: the test stubs each hand input's `poll` to return tracked, level hands, then waits for `racing` without any click.
- [ ] Step 2: run. Expected: FAIL.
- [ ] Step 3: implement. Move the button's handler into `beginCalibration()`; the loop calls `autoStart` and runs `beginCalibration()` on `go`. Status text: "Hold steady… starting". The screen text says the race starts by itself.
- [ ] Step 4: run. Expected: pass.
- [ ] Step 5: commit.

### Task 7: Documents and the full checks

- [ ] Add D-011 to `docs/decisions.md`. Update `docs/current/controls.md`, `ai.md`, `multiplayer.md`, `architecture.md` (file and test counts) and `known-issues.md` (the hand-check start bug: fixed), plus `docs/player-guide.md`, the help screen text, `docs/running-and-testing.md`, `docs/README.md` and a dated JOURNEY entry.
- [ ] Run `npm test`, the full `npm run smoke` and `npm run docs:check`. Expected: all pass.
- [ ] Commit.
