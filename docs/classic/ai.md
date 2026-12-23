# Classic app: AI

> Status: what exists at commit `f8ca25b`. Planned AI work is in [../blueprint/blueprint.md](../blueprint/blueprint.md) (Phase 3) `[PROPOSED]`.
> **Since 2026-12-23** this page describes the **classic app**, kept under `classic/` (file links point there; line numbers still match `f8ca25b`). The new app's version of this page: [../current/ai.md](../current/ai.md).

## 1. Building blocks

### Sensors ([sensor.js](../../classic/sensor.js)) `[CODE]`
- `rayCount` rays are spread across `raySpread` radians, centred on the car's heading plus `rayOffset`, each `rayLength` long ([sensor.js:66-84](../../classic/sensor.js#L66-L84)).
- Each ray reports the closest hit against wall segments and traffic-car polygons ([sensor.js:27-64](../../classic/sensor.js#L27-L64)).
- The brain gets `1 − hitOffset` per ray (0 for no hit, close to 1 for very near), plus `speed / maxSpeed` ([car.js:75-78](../../classic/car.js#L75-L78)).
- Defaults are 5 rays, 150 long, spread π/2. The loaded car replaces them (below).
- Sensors are updated for **every** car, including the human player, whose brain output is then ignored (KI-22).

### Neural network ([network.js](../../classic/network.js)) `[CODE]`
- Fully connected layers (`Level`) with **on/off outputs**: output = 1 if `Σ input·weight > bias`, else 0 ([network.js:69-88](../../classic/network.js#L69-L88)). There are no smooth activations, so the outputs map directly to the forward/left/right/reverse flags.
- **"Learning" is mutation only:** `mutate(network, amount)` moves each weight and bias towards a random value in [−1, 1] by `amount` ([network.js:21-40](../../classic/network.js#L21-L40)). There's no gradient-based training.
- [visualizer.js](../../classic/visualizer.js) draws the network on the sim page, with the output nodes labelled ⬆ ⬅ ➡ ⬇. `[RUNTIME]` visible in [the sim screenshot](../screenshots/2026-12-22_sim.png).

## 2. The pre-trained brain: [saves/right_hand_rule.car](../../classic/saves/right_hand_rule.car)

`[RUNTIME]` (parsed as data, and read back from the running race page):

| Property | Value |
|---|---|
| Rays | **2**, spread 0.8 rad, offset **−0.4 rad** (pointing to the right of the heading), length 350 |
| Network | 3 inputs (2 rays + speed) → 4 → 4 outputs |
| Physics | maxSpeed 8, acceleration 0.08, friction 0.04 |
| Saved state | `type: "AI"`, `damaged: true`, position (31271, 38948) |

What it does `[INFERRED]`: with both rays pointing right, the car behaves like a **right-hand wall follower**, as the file name suggests. That works because a race only has walls along one corridor from Start to Target (see [maps-and-editor.md](maps-and-editor.md)). On an open road network, or a circuit with other cars, it wouldn't necessarily work.

Where it came from: it was trained **outside this repository**. `[INFERRED]` from two pieces of evidence:
- It has fields no code here defines: `crossingSensor`, `lightSensor`, `stopSensor`, `yieldSensor`, `carSensor`, `fakeSensor`, `fuzzy`, `brainOptions`, `sensorOptions`, `assignedBorders`, `nn` and others.
- It was saved at a position outside every bundled map.

Who trained it, when, and on which map is `[UNKNOWN]`. See [../provenance.md](../provenance.md).

## 3. Race AI ([race.js](../../classic/race.js))

### Setup `[CODE]` and `[RUNTIME]`
- 100 AI cars and 1 player, all on the first Start marking ([race.js:77-105](../../classic/race.js#L77-L105)). `[RUNTIME]`: 1 distinct start position.
- Every car calls `car.load(carInfo)`, which assigns `carInfo.brain` **by reference**. `[RUNTIME]` on a fresh profile with no `bestBrain` saved, all 100 AI cars (and the player) shared **one brain object**.
- If `localStorage.bestBrain` exists, each car gets its own parsed copy, and cars from index 2 onward are mutated by 0.1 ([race.js:30-38](../../classic/race.js#L30-L38)). `[CODE]` This path was not run.

### Why the cars still differ slightly at the start (corrects an earlier assumption)
- An earlier chat analysis (2026-12-22) said shared-brain cars would "drive in lockstep". The run refined that:
  - `[CODE]` The `Car` constructor calls `update([], [])` ([car.js:46](../../classic/car.js#L46)) **before** `load()` swaps in the shared brain. So each AI car's controls are first set by its own random throwaway brain.
  - `[CODE]` `update()` moves the car *before* re-running the brain ([car.js:60-86](../../classic/car.js#L60-L86)), so the first frame after GO uses those random controls.
  - `[RUNTIME]` Before GO, the 100 AI cars held **16 distinct** combinations of forward/left/right/reverse, which is every possible combination.
  - `[RUNTIME]` About 4.7 s after GO, the 100 AI cars occupied only **2 distinct** positions (rounded to 1 unit), with progress 0.0234–0.0237.
- **Conclusion:** in practice the AI field drives as one or two tight packs, starting from tiny random differences. The leaderboard order among them looks arbitrary.

### Rules that apply to the AI `[CODE]`
- Cars never collide with each other (`traffic = []`, [race.js:190](../../classic/race.js#L190)).
- Hitting a wall doesn't eliminate a car. `handleCollisionWithRoadBorder` pushes it back and clears the damage ([race.js:159-185](../../classic/race.js#L159-L185)).
- There are no difficulty levels, no rubber-banding and no per-car tuning.

## 4. Training ([sim.js](../../classic/sim.js), [sim.html](../../classic/sim.html))
- 500 AI cars, no traffic, walls = the corridor from the first car to the Target (no end extension). `[CODE]` `[RUNTIME]` 500 cars, 122 wall segments.
- Fitness: `fittness += speed` each frame ([car.js:63](../../classic/car.js#L63)). That's total forward distance; reversing lowers it. `bestCar` is the highest. `[CODE]`
- Cars that hit a wall stay damaged and stop. sim.js has no push-back. `[CODE]`
- To evolve, a person presses 💾 (save best brain) and reloads the page. 🗑️ clears the saved brain. `[CODE]`
- `[RUNTIME]` On a fresh profile all 500 cars shared one brain object. After 7 s headless (about 6 fps, so few frames): 0 damaged, best fitness 25.2, 3 distinct positions.
- Whether any brain was ever trained with this page is `[UNKNOWN]`. The bundled brain came from elsewhere.

## 5. What doesn't exist yet
- AI that can race on circuits, avoid or overtake other cars, or obey traffic markings in a race. `[CODE]`
  - The world has stop, yield and light markings, but the race AI's sensors only see walls.
- Difficulty settings, AI driving styles ("personalities"), or AI tied to a particular map. `[CODE]`
- These are planned in [../blueprint/blueprint.md](../blueprint/blueprint.md), Phase 3. `[PROPOSED]`
