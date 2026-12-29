# Current AI

> Status: describes the **new-app code as of 2026-12-29** on branch `hand-steering-build`, after the visual overhaul (D-009) and the speed and steering changes (D-011). It is pushed to the private repository (D-013), not yet to the public one (D-012). It was first written for the code of 2026-12-23 (parent commit `f8ca25b`). Line references point at the code as of 2026-12-29. Re-check them after any change: `npm run docs:check` catches anchors past the end of a file, not anchors that have shifted. The classic app's AI (sensor rays, on/off network, the "right-hand rule" brain, the training page) is in [../classic/ai.md](../classic/ai.md). The plan is Phase 3 of [../blueprint/blueprint.md](../blueprint/blueprint.md).
> Runtime evidence comes from 2026-12-23: Windows 11, Node 24 (`npm test`) and headless Chrome 159 (AI-only races). See [../running-and-testing.md](../running-and-testing.md).

## Summary

| Driver | File | How it drives | Offered as |
|---|---|---|---|
| Racing-line AI (`AIDriver`) | [driver.js](../../src/ai/driver.js) | Pure-pursuit steering towards a smoothed racing line; corner speeds from a speed profile; simple overtaking; uses items; a little catch-up help | 0–7 opponents at Easy, Medium, Hard or Mixed |
| Classic brain (`NeuralDriver`) | [neuralDriver.js](../../src/ai/neuralDriver.js) | The classic app's pre-trained network: two wall rays plus speed in, four on/off controls out | One optional extra car, "Classic NN", in local races only |

- Both drivers return the same input object as a human control (see [controls.md](controls.md#1-the-input-contract)). The car physics is the same for everyone. `[CODE]`
- AI cars are reset automatically after 3 s stuck or going the wrong way (section 7). `[CODE]`
- The racing-line AI, the 0–7 opponent range (P-007) and the pickups (P-015) are **provisional** choices. See [../decisions.md](../decisions.md).

## 1. Where the AI runs `[CODE]`
- **Every step:** on every fixed 1/60 s step, `GameSession` asks each AI driver for an input with `decide(car, race)`, then calls `race.step()` ([session.js:231-234](../../src/game/session.js#L231-L234)).
- **Creation:** `buildRace()` makes one driver per AI entrant ([raceSetup.js:24-35](../../src/game/raceSetup.js#L24-L35)). Level `'classic'` gets a `NeuralDriver`; any other level gets an `AIDriver`.
- **Randomness:** all `AIDriver`s in a race share one random generator. Its seed is the race seed XOR `0x5bd1e995`, and the race seed is fresh for each race ([app.js:525-529](../../src/game/app.js#L525-L529), [raceSetup.js:28](../../src/game/raceSetup.js#L28)). The same seed and the same inputs give the same race; the determinism test checks this.
- **Online:** only the host runs AI drivers. Clients see AI cars through the host's snapshots. When a remote player leaves, a Medium `AIDriver` drives their car ([session.js:358-361](../../src/game/session.js#L358-L361)). See [multiplayer.md](multiplayer.md).

## 2. Setting up opponents ([app.js](../../src/game/app.js)) `[CODE]`

| Setup option | Values | Default | Source |
|---|---|---|---|
| Opponents | 0–7 racing against AI; 0–6 in split screen; 0–4 online, and at most 7 minus the connected friends | 5 | [app.js:256-260](../../src/game/app.js#L256-L260), [app.js:836](../../src/game/app.js#L836), [storage.js:15](../../src/game/storage.js#L15) |
| AI level | Easy, Medium, Hard, Mixed | Medium | [index.html:47-48](../../index.html#L47-L48), [storage.js:16](../../src/game/storage.js#L16) |
| Add the classic neural-network car (experimental) | on / off | off | [index.html:51](../../index.html#L51), [storage.js:17](../../src/game/storage.js#L17) |

- These options are hidden in time trials, which have no AI ([app.js:278](../../src/game/app.js#L278)).
- **Names and colours** ([raceSetup.js:10-11](../../src/game/raceSetup.js#L10-L11), [raceSetup.js:13-22](../../src/game/raceSetup.js#L13-L22)):
  - Names, in order: Nova, Bolt, Kestrel, Juniper, Rook, Sable, Vega, Pico, Orbit, Dash. Ids are `ai1`, `ai2` and so on.
  - Colours come from an 8-entry list, starting `#e8402a` (red), `#2a7de8` (blue), `#2ec27e` (green).
- **Mixed** gives Easy, Medium and Hard in turn: `ai1` Easy, `ai2` Medium, `ai3` Hard, `ai4` Easy, and so on.
- **Grid order:** AI cars first (`ai1` on pole), then the classic car, then the human players at the back ([app.js:543](../../src/game/app.js#L543)).
- **Classic car:** id `nn`, name "Classic NN", colour `#08f`. It comes on top of the opponent count. Online it is always off ([app.js:836](../../src/game/app.js#L836)).

## 3. Track data the AI uses ([track.js](../../src/maps/track.js)) `[CODE]`
- **Centreline:** resampled every 10 units or so (`SAMPLE_STEP`), with a tangent at each sample ([track.js:70-101](../../src/maps/track.js#L70-L101)).
- **Racing line** ([track.js:233-272](../../src/maps/track.js#L233-L272)):
  - It starts as the centreline.
  - It is smoothed 160 times. Each time, every point moves to `(previous + 2 × itself + next) / 4`, then is pulled back to within `maxDev = roadWidth / 2 − 24` of the centreline.
  - On sprints the two end points stay fixed.
- **Curvature** of the racing line: the change of heading over ±3 samples, divided by the length covered ([track.js:273-286](../../src/maps/track.js#L273-L286)).
- **Speed profile** ([track.js:288-304](../../src/maps/track.js#L288-L304)):
  1. Corner speed: `v[i] = min(vTop, sqrt(grip / curvature))`.
  2. Backward pass, so the car can brake in time: `v[i] ≤ sqrt(v[i+1]² + 2 × brake × step)`. It runs twice on circuits (so it wraps around the lap) and once on sprints.
  - Each level gets its own profile, cached per track ([driver.js:14-20](../../src/ai/driver.js#L14-L20)).
  - The profile is indexed by centreline sample, but its curvature comes from the racing line.

## 4. The racing-line driver ([driver.js](../../src/ai/driver.js))

### 4.1 Difficulty table
Source: [driver.js:6-10](../../src/ai/driver.js#L6-L10). `[CODE]` An unknown level falls back to Medium.

| Level | `grip` | `brake` | `top` | `noise` | `mistakes` | `item` (s) |
|---|---|---|---|---|---|---|
| Easy | 0.62 | 0.60 | 0.80 | 0.12 | 0.004 | 1.5–4 |
| Medium | 0.80 | 0.78 | 0.90 | 0.06 | 0.0015 | 0.8–2.5 |
| Hard | 0.95 | 0.92 | 0.985 | 0.02 | 0 | 0.3–1.2 |

What the parameters mean, with values worked out from the car constants in [controls.md](controls.md#7-how-the-car-responds):

| Parameter | Meaning | Easy / Medium / Hard |
|---|---|---|
| `grip` | Share of the car's sideways grip (650 units/s²) used to plan corner speeds | 403 / 520 / 618 units/s² |
| `brake` | Share of the car's braking (640 units/s²) assumed when planning where to brake | 384 / 499 / 589 units/s² |
| `top` | Share of top speed (420 units/s) used as the profile's ceiling | 336 / 378 / 414 units/s (about 121 / 136 / 149 km/h) |
| `noise` | Size of a slow steering weave (section 4.2) | 0.12 / 0.06 / 0.02 |
| `mistakes` | Chance, per 1/60 s step, of starting a 0.5 s steering wobble | about once every 4 s / once every 11 s / never `[INFERRED]` |
| `item` | Random wait before using an item (section 6) | 1.5–4 s / 0.8–2.5 s / 0.3–1.2 s |

The level changes only what the driver asks for. The car itself is the same for every level and for the players. `[CODE]`

### 4.2 Steering: pure pursuit ([driver.js:72-105](../../src/ai/driver.js#L72-L105)) `[CODE]`
1. **Lookahead:** `70 + 0.32 × |speed|` units along the centreline from the car's position. That's 70 units at rest and about 204 at top speed.
2. **Target:** the racing-line point at that distance, moved sideways by the current overtaking offset (section 4.4), then kept within `maxDev` of the centreline.
3. **Car frame:** the target's sideways distance `lx` (positive = right), forward distance `ly`, and squared distance `ld²`.
4. **Steering:**
   - Target behind (`ly < 0`) and speed below 60: full lock towards the target's side.
   - Otherwise, pure pursuit: the curve through the target has curvature `κ = 2 × lx / ld²`. The wanted turn rate is `max(0.2, |v|) × κ`. `steer` = wanted turn rate ÷ `max(0.3, maxYawRate(max(|v|, 40)))`, the car's real turn-rate limit at that speed ([car.js:77-81](../../src/sim/car.js#L77-L81)). That limit uses full grip, not the level's grip.
5. **Reversing** flips the sign.
6. **Additions:**
   - A weave: `sin(φ) × sin(0.37 φ) × noise`, where `φ` starts at a random value and grows by 1.7 per second.
   - The mistake wobble, if one is active.
   - While flashed: `sin(5 φ) × 0.3`.
7. **Clamp** to −1..1.

### 4.3 Speed ([driver.js:107-128](../../src/ai/driver.js#L107-L128)) `[CODE]`
- **Target speed:** the lowest profile speed over the next `ceil((0.15 × |v| + 20) / step)` samples, starting at the car's current sample. That's about 0.15 s of travel plus 20 units.
- **Adjustments:** the target is multiplied by the rubber-band factor (section 5), and by 0.95 while the driver is more than 20 units off its racing line (overtaking).
- **Too fast** (`|v| > target + 12`): brake `clamp((|v| − target) / 80, 0.15, 1)`, no throttle.
- **Otherwise:** throttle `clamp((target − |v|) / 35 + 0.35, 0, 1)`.
- **Reversing out:** below 40 units/s with the target behind, the driver sets throttle 0 and brake 1 and flips the steering. AI inputs carry no `allowReverse`, so braking from a stop reverses ([car.js:105-111](../../src/sim/car.js#L105-L111)).

### 4.4 Traffic and overtaking ([driver.js:46-63](../../src/ai/driver.js#L46-L63)) `[CODE]`
- **Blocker:** the nearest other car that is 0–140 units of progress ahead and within 42 units sideways. Time-trial ghosts and cars in the 2 s after a respawn are ignored.
- **Passing:** with a blocker, the driver aims 45 units beside it, on the side the AI is already on. The aim is kept within ±`maxDev` of the centreline and stored as an offset from the racing line.
- **No blocker:** the target offset shrinks by 2% per step, to about 30% after one second `[INFERRED]`.
- The actual offset follows the target at no more than 70 units/s.
- Only cars **ahead** are considered. Nothing looks at cars alongside or behind.
- On the 100-unit-wide city roads, `maxDev` is 26, so the 45-unit passing offset is cut to 26. `[INFERRED]`

### 4.5 Mistakes ([driver.js:65-70](../../src/ai/driver.js#L65-L70)) `[CODE]`
- Each step with no wobble active, there is a `mistakes` chance of starting one.
- A wobble adds a steering offset of 0.25–0.6, to a random side, for 0.5 s.

## 5. Rubber-banding ([driver.js:152-160](../../src/ai/driver.js#L152-L160)) `[CODE]`
- The AI finds the human car (local or remote) with the most progress. With no humans, the factor is 1, so there is no rubber-banding in AI-only races.
- `factor = clamp(1 + gap / 20000, 0.96, 1.05)`, where `gap` = that human's progress − the AI car's progress, in units.
- With 10 units per metre, the cap of +5% is reached 1000 units (100 m) behind the leading human, and the floor of −4% 800 units ahead. `[INFERRED]`
- **Race speed** (D-011): Slow and Medium multiply every speed in this file's tables by 0.6 and 0.8. That covers the profile's ceiling and the boost check ([driver.js:23-36](../../src/ai/driver.js#L23-L36)). The tables show Fast. `[CODE]`
- The factor scales only the **target speed**. The car's own top speed still applies, so no AI goes faster than 420 units/s without a boost. `[CODE]`
- The classic brain has no rubber-banding. The classic app had none at all ([../classic/ai.md](../classic/ai.md)).

## 6. Items ([driver.js:130-142](../../src/ai/driver.js#L130-L142)) `[CODE]`
While holding an item, the driver waits a random time from its level's `item` range, then decides:

| Item | Used when | If not used |
|---|---|---|
| Boost | Target speed ≥ 95% of the **level's own** top speed (`420 × top × 0.95`: about 319 / 359 / 393 units/s for Easy / Medium / Hard) **and** \|steer\| < 0.3, so on a straight | Checks again every 0.3 s |
| Flash | Another car that is not a ghost and hasn't finished is 0–1200 units of progress ahead (the flash itself reaches 1500) | Checks again every 0.3 s |
| Shield | At once | — |

- The AI's input sets `action` for one step. The race acts on the false → true change ([race.js:114-123](../../src/sim/race.js#L114-L123)).
- Item odds, effects and durations are in [controls.md](controls.md#8-items-and-inputs).

## 7. Race rules that matter for AI ([race.js](../../src/sim/race.js)) `[CODE]`
- **Same rules as players:** AI cars use the same physics, walls and car-against-car collisions ([race.js:87-104](../../src/sim/race.js#L87-L104)).
- **Respawn triggers** ([race.js:192-209](../../src/sim/race.js#L192-L209)):
  - Any car: 1.2 s off the track, or a `respawn` press. AI drivers never press it.
  - **AI cars** (`kind === 'ai'`, which includes the classic car), after **3 s** of either:
    - **stuck:** below 15 units/s;
    - **wrong way:** more than about 107° from the track direction (`forward · tangent × sign(speed) < −0.3`) while faster than 40 units/s. The wrong-way timer counts down at twice the rate when that stops being true.
  - Players whose input has `autoRespawn` (hands and touch, which have no reset button) get the same rules after **4 s**. Keyboard and gamepad players never do; they have a reset key. See [controls.md](controls.md#7-how-the-car-responds).
- **Respawn** ([race.js:213-236](../../src/sim/race.js#L213-L236)): 40 units back along the centreline, facing along the track, at speed 0. For 2 s the car passes through other cars.
- **Finished cars:** the driver's input is replaced by half its steering, brake 0.25 and no reversing ([race.js:90](../../src/sim/race.js#L90)).
- **Race end** ([race.js:275-285](../../src/sim/race.js#L275-L285)): when every car has finished, or every human has finished, or 40 s after the winner. With no humans, only the first and the last apply.

## 8. The classic brain ([neuralDriver.js](../../src/ai/neuralDriver.js))

### 8.1 Where the weights came from
- `CLASSIC_BRAIN` ([neuralDriver.js:9-31](../../src/ai/neuralDriver.js#L9-L31)) copies `brain.levels` (biases and weights) and `sensorOptions` from [classic/saves/right_hand_rule.car](../../classic/saves/right_hand_rule.car). The values in the two files are identical. `[CODE]`
- That brain was trained outside this repository. Who trained it, when and on what is `[UNKNOWN]`. See [../classic/ai.md](../classic/ai.md) and [../provenance.md](../provenance.md).
- `classicMaxSpeed` is 480: the classic top speed of 8 pixels per frame at 60 frames per second. World units are the classic pixels ([osm.js:11](../../src/world/osm.js#L11)), so the speed input stays on the scale the brain was trained with. `[CODE]` + `[INFERRED]`

### 8.2 Inputs ([neuralDriver.js:47-65](../../src/ai/neuralDriver.js#L47-L65), [neuralDriver.js:78](../../src/ai/neuralDriver.js#L78)) `[CODE]`
- **Two rays** from the car's centre, each 350 units long, with spread 0.8 rad and offset −0.4 rad. The angle formula is the classic one ([sensor.js:66-84](../../classic/sensor.js#L66-L84)).
  - Ray 0 points straight ahead.
  - Ray 1 points 0.8 rad (about 46°) to the **right**. In this game a positive angle turns left.
- Each ray reports the nearest **wall** hit only; other cars are invisible to it. The reading is `1 − hit distance / 350`: near 1 when the wall is close, 0 when nothing is within 350 units.
- The third input is `speed / 480`.

### 8.3 Network ([neuralDriver.js:33-45](../../src/ai/neuralDriver.js#L33-L45)) `[CODE]`
- 3 inputs → 4 → 4 outputs.
- **Step activation:** each output is 1 if `Σ input × weight > bias`, else 0. That is the classic rule ([network.js:69-88](../../classic/network.js#L69-L88)).
- Working the weights through gives this behaviour. `[CODE]` + `[INFERRED]`, checked by running `feedForward` on sample inputs.

| Output | On when |
|---|---|
| Forward | ray 0 + speed/480 < 0.9 **and** speed/480 < 0.2 (below 96 units/s) |
| Reverse | whenever Forward is off |
| Left | ray 1 reading > 0.9: a wall within about 35 units, ahead and to the right |
| Right | ray 1 reading < 0.89 |

Between 0.89 and 0.9, neither Left nor Right is on.

In short `[INFERRED]`:
- It steers right until the right-hand wall is within about 35 units, then left, so it **follows the right-hand wall**.
- It holds about **96 units/s (35 km/h)**. It brakes whenever it is faster than that, or when a wall is close ahead.

### 8.4 Outputs to the input contract ([neuralDriver.js:75-87](../../src/ai/neuralDriver.js#L75-L87)) `[CODE]`

| Network output | Input field |
|---|---|
| Forward | `throttle = min(1, 420 / 480) = 0.875` |
| Left, Right | `steer = Right − Left`: −1, 0 or +1. Always full lock; only the car's steering response (7 per second) softens it. |
| Reverse | `brake = 1`. There is no `allowReverse`, so the car reverses once stopped. |
| — | `action = true` whenever it holds an item, so it uses items at once |
| — | `respawn = false` |

### 8.5 How it is offered and how it does
- In setup, "Add the classic neural-network car (experimental)" adds one car called "Classic NN" behind the other AI cars. It is off by default and offered in local races only. `[CODE]`
- `[RUNTIME]` 2026-12-23, headless AI-only races: the classic-brain car **mostly failed to finish and kept respawning**.
- Likely causes `[INFERRED]`, not investigated:
  - At about 96 units/s it is 3.5–4.3 times slower than the racing-line AI's top speeds (336–414), so it is usually still racing when the 40 s after the winner run out.
  - Braking and reversing near walls can trip the 3 s stuck rule, and turning around can trip the wrong-way rule.
- The source comment calls it "an experimental personality, not a competitive AI" ([neuralDriver.js:1-4](../../src/ai/neuralDriver.js#L1-L4)).

## 9. What the tests assert about AI
`[RUNTIME]` 2026-12-23: `npm test` passed 42 of 42, so every assertion below passed. Source: [sim.test.mjs](../../tests/sim.test.mjs).

| Test | Asserts |
|---|---|
| "the simulation is deterministic for a given seed" ([sim.test.mjs:106-112](../../tests/sim.test.mjs#L106-L112)) | Two 20 s races with 4 AI cars on `serpentine`, seed 7, give identical snapshots; seed 8 gives different car states |
| "AI finishes a race on every bundled circuit, hard beats easy" ([sim.test.mjs:114-124](../../tests/sim.test.mjs#L114-L124)) | On all four bundled circuits, `oval-raceway`, `serpentine`, `city-circuit` and `figure-eight` (seed 3; 6 cars: Hard, Medium, Easy, Hard, Medium, Easy; at most 300 s): the race ends, at least 5 of 6 finish, the best Hard time beats the best Easy time, and every finisher has one lap time per lap |
| "race: countdown, GO, laps, finish order and results" ([sim.test.mjs:126-131](../../tests/sim.test.mjs#L126-L131)) | 3 AI cars on `oval-raceway`: places are 1, 2, 3 and finish times are in order |
| "classic neural network: same step activation as classic/network.js" ([sim.test.mjs:179-188](../../tests/sim.test.mjs#L179-L188)) | `feedForward([0, 0, 0])` gives Forward + Right (`[1, 0, 1, 0]`); a `NeuralDriver` on the pole slot returns steer −1, 0 or 1 |

The helper `aiRace()` ([sim.test.mjs:90-104](../../tests/sim.test.mjs#L90-L104)) drives the `Race` directly, with no browser and with pickups on.

**Not covered by tests:** `[CODE]`
- the two sprint maps finishing;
- rubber-banding, overtaking, item use by the AI, mistakes, and the AI respawn rules (only the 4 s rule for hand players is tested);
- whether the classic car finishes.

**Browser runs** `[RUNTIME]` 2026-12-23, headless AI-only races:
- all **six** bundled maps finished;
- Hard beat Easy;
- the classic-brain car mostly failed to finish and kept respawning (section 8.5).

## 10. Planned vs built
Compared with Phase 3 of [../blueprint/blueprint.md](../blueprint/blueprint.md) (P-007). `[CODE]`

| Plan | Built |
|---|---|
| A dependable racing-line AI on any valid map | Built: pure pursuit plus a speed profile (section 4) |
| Neural-network cars as optional "personalities" | Only the classic brain, as one optional car. The new app has no training page. |
| AI that senses other cars | Partly: it notices one car ahead, by progress and sideways offset, to pass it. It has no ray sensors, and nothing looks sideways or behind. |
| Difficulty levels and a "boss" AI | Three levels plus Mixed. **No boss AI.** |
| 3–7 opponents by default | 0–7, default 5 |
| Car-to-car collisions | Built ([controls.md](controls.md#7-how-the-car-responds)) |
| M3 exit criteria: 98% of 50 runs finish, never stuck over 3 s, 5% lap-time gap between levels, playtesters win 40–60%, 8 cars at 50 fps or more | **Not measured.** The tests check one seed per circuit (5 of 6 finish; Hard beats Easy). The stuck limit is enforced by the 3 s respawn rather than measured. `[INFERRED]` |

## 11. Limitations seen in the code
All `[CODE]` or `[INFERRED]` as marked above; none of these was observed at runtime.
- The speed profile knows only the track's shape. It ignores other cars, boosts and pickups.
- The steering turn-rate limit always assumes full grip, while the speed plan uses the level's grip.
- Overtaking looks only at the nearest car ahead, never alongside or behind.
- One shared random generator means the AI's random choices depend on the order the drivers are called in. That order is fixed, so races stay deterministic.

Known issues across the app are collected in [known-issues.md](known-issues.md). Car physics and the input contract are in [controls.md](controls.md).
