# Speed and steering: decisions made while building (D-011)

Each line: what was decided, why, and what it costs if it is wrong. Copied from the build ledger on 2026-12-29. Design: [2026-12-28-speed-and-steering-design.md](2026-12-28-speed-and-steering-design.md).

- corner-lift tests compare throttle within 1e-9 — the formula gives 2e-16 at full lift — no cost
- push-mode 'hands back' brake keeps allowing reverse as before; only the graded brake never reverses — spec says gentle brake never reverses, push braking predates it — cost: none
- race-speed smoke bound 253 → 265 with pickups off — car-car bumps briefly push a car past its top speed (seen 254/255) — cost: a 5% overshoot bug would pass; Medium (336) still fails it.
- auto start tolerates 400 ms tracking gaps — tracking flickers — cost: none seen.
- ?handlog waits for the button — it records 27 s on this screen.
- only a self-started calibration is dropped when hands vanish; the button keeps today's behaviour
- gas fades out over the first quarter of the closing range before the brake starts, and the range is measured from the hands' own closure at calibration — the spec's formula cut the gas from 1 to 0 at once — cost: braking starts slightly later (closure 0.475 instead of 0.35 for flat open hands)
- a hand player holding a gentle brake is not "stuck" — it is on purpose — cost: a car held by a gentle brake against a wall waits until the hands open. (The first idea also covered lost hands; an existing test showed that was wrong, so lost hands still put the car back.)
- a fist must be at least 0.3 more closed than the resting hands (cap 0.95) — the fingertip rule already counts closure 0.61 as a fist, so relaxed hands would jump from full gas to full brake — cost: very curled resting hands need a firmer fist
- "held still" = within 10 degrees of where calibration began; level = 15 degrees (wheel), 30 (one hand), whatever the sensitivity — cost: thresholds not tried with real hands
