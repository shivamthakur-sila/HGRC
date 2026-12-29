# Race speed, gentler gas and brakes, steering sensitivity, hands-free start: design

Status: **approved by the owner on 2026-12-28** for parts 1–4 ("yes build the four speed and steering changes", replying to the proposal below). Part 5 answers the owner's question in the same message ("how can i start without clicking"), and its design is Claude Code's call. Decision: [D-011](../decisions.md). Plan: [2026-12-28-speed-and-steering-plan.md](2026-12-28-speed-and-steering-plan.md). **Built 2026-12-28 to 2026-12-29**; not yet tried with real hands.

## Why

The owner wrote: "car is running to fast give some acceleration control aswell, im constantly colliding also sensi option". Then: "like we have braking mechanism do we have for slow or fast acceleration and dece;eration".

Today, with the default hand setting, the gas is always fully on and two fists brake fully, so the car is always either at full gas or full brake. Every car tops out at about 151 km/h. Steering is set in degrees ("Steering at full lock"), which doesn't read as "sensitivity".

Then, on the hand-check screen: "im not able to start game cuz it require my both hand on screen to start but how can i start without clicking". "Calibrate and race" only switches on while both hands are seen and level, and clicking it means taking one hand off the camera, which switches it off again ([app.js](../../src/game/app.js), `go.disabled = !check.ready`). With the two-hand wheel the screen can't be finished.

**Goal:** a race the owner can drive without hitting walls all the time, with control over how fast the car goes and how hard it slows, and a start that needs no mouse.

**Non-goals:** new car models or physics; changes to keyboard, touch or gamepad controls, beyond the race speed, which affects every car.

**Anti-goals:**
- making the AI faster than the player at the slower speeds;
- braking or lifting the gas when the player's hands are just relaxed;
- starting a race before the hands are in place.

## Design

### 1. Race speed (every car)

- A **Race speed** choice on the set-up screen: **Slow (90 km/h)**, **Medium (120 km/h)** and **Fast (150 km/h)**. The default is **Medium**, also for players who already have saved settings.
- It scales every car's top speed and acceleration by 0.6, 0.8 or 1.0, AI cars included, along with the AI's corner speeds and its "boost on a straight" check. Brakes and grip stay the same, so corners get easier at the lower speeds. A boost still multiplies on top.
- **Online:** the host's choice is part of the start message, so everyone races at the host's speed.
- **Time trial:** ghosts and records are kept per speed. Ghosts saved before this change were set at today's speed and become the **Fast** ghosts.
- The HUD speed bar and the engine sound scale to the race's top speed. The speed lines in the 3D view stay tied to the real speed.
- The menu's background race keeps today's speed.

### 2. Automatic gas that eases off in corners (hands, "Automatic" mode)

- With the "Automatic (fists brake)" throttle, the gas eases off when you steer hard at speed, and returns as you straighten.
- The rule, with `steer` from −1 to 1, speed `v` and the race's top speed `vTop`:
  - `g = clamp((|steer| − 0.35) / 0.45, 0, 1) × clamp((v / vTop − 0.45) / 0.25, 0, 1)`;
  - gas × (1 − g), and a light brake of 0.1 × g.
- Below about half the top speed nothing changes, so a slow car can still turn around under gas.
- Why a speed-aware rule: in this game's physics any gas above zero still reaches top speed, only more slowly, so easing the gas by steering alone would not slow the car.
- The session applies it to each local player's input before the race uses or sends it, so online races see the same input.

### 3. Graded braking with the fists (hands)

- A new measure of how closed a hand is, from 0 (open) to 1 (fist). For each finger, `r` = (tip to wrist) ÷ (middle joint to wrist), and the finger counts `clamp((1.3 − r) / 0.4, 0, 1)`. The hand's measure is the average of its four fingers.
- Wheel: the less closed of the two hands counts (both hands close to brake, as today). One hand: that hand.
- Brake = `clamp((closed − 0.35) / 0.5, 0, 1)`: relaxed hands do nothing, half-closed hands slow gently, a fist brakes fully.
- **Changed after the review (2026-12-29):** that formula cut the gas from full to none at the first touch of the brake, and naturally curled hands could sit there. Now the range starts a little above the player's own resting hands, its first quarter only fades the gas, and a fist must be clearly more closed than the resting hands. Details: [../current/controls.md §6.6](../current/controls.md#66-gestures).
- A full fist works as today: full brake, and reverse when held while stopped. A gentle brake never reverses.
- Any brake turns the gas off ("Automatic" and "Push" modes). The "Pinch to accelerate" mode keeps fists-only braking, because a pinch curls the index finger.
- These numbers are first guesses from the shape of a hand. Tune them with real hands; `?handlog` records hand points for that.

### 4. Steering sensitivity slider (hands)

- In Settings, **Steering sensitivity** from 1 (Low) to 10 (High) replaces "Steering at full lock".
- It is still stored as the full-lock angle, `fullLockDeg = 75 − 5 × sensitivity`: 1 = 70°, 6 = 45° (today's default) and 10 = 25°. Saved angles that fall between steps round to the nearest step. No migration is needed.
- One-hand steering keeps its 35/45 scaling.

### 5. Hands-free start (hand-check screen)

- When "Both hands seen" and "Hands level" have both stayed ticked for **1 second**, calibration starts by itself, exactly as if "Calibrate and race" were pressed. The race starts when calibration ends, about 1 s later.
- If either tick drops for more than 0.4 s during that second, the second starts over (shorter gaps are tracking flicker). If the hands go away while it calibrates by itself, it waits for them again.
- The status line says "Hold steady… starting", and the screen text says the race starts by itself.
- The button stays for anyone who prefers to click.

## Approaches considered

- **Speed:**
  - **A, picked:** a race-wide speed on the set-up screen.
  - B: a speed limit on the player's car only, which would leave the AI faster than the player.
  - C: lower the top speed for good, which takes away the choice.
- **Gas:**
  - **A, picked:** a speed-aware lift in corners.
  - B: ease the gas by steering alone, which doesn't slow the car (see 2).
  - C: tell the player to use "Push hands forward to go", which already exists and tires the arms.
- **Brake:**
  - **A, picked:** a smooth measure of how closed the hands are.
  - B: count curled fingers, which gives only four coarse steps.
- **Start:**
  - **A, picked:** start by itself after holding steady.
  - B: a gesture such as a thumbs-up, which is one more thing to learn and can misfire.
  - C: a key or the mouse, which is today's problem.

## Left to the builder

The exact wording of labels and hints, the HUD and sound wiring, and where the new helpers live.
