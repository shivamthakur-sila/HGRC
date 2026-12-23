# Design: hand-only steering

> **Status: the design as planned. Built on 2026-12-23** (D-008); what was built, and where it differs from this design, is in [../current/controls.md](../current/controls.md). **Not yet tried with real hands.** The tracker was chosen without the trial in section 2 (P-001).
> It replaces the blue-marker controls of the classic app, documented in [../classic/controls.md](../classic/controls.md#4-blue-marker-webcam-steering-cameracontrolsjs-markerdetectorjs).
> Requirement `[OWNER]`: "hand-only steering instead of blue markers". Every specific below is a proposal.

## 1. Goals and non-goals
**Goals:**
- Steer with **bare hands** in front of a webcam or phone camera. No markers, gloves or printouts.
- Works in ordinary indoor lighting and for a wide range of skin tones and hand shapes.
- Feels responsive: steering reacts within 100 ms of hand movement (M1 target).
- Fails safely. When the hands aren't seen, the car eases off instead of swerving.
- Camera frames are **processed on the device only** and never stored or uploaded.

**Non-goals for Phase 1:** full-body tracking, face tracking, gesture combat (that's Phase 5), and AR anchoring.

## 2. Tracker choice (decided by the Phase 1a trial)
| Option | What it is | Pros | Cons |
|---|---|---|---|
| **MediaPipe Hand Landmarker** (MediaPipe Tasks Vision) | Pre-trained model, runs in the browser via WebAssembly (optionally on the GPU); 21 points per hand; can detect several hands | Mature, fast, works offline if its files are hosted locally | Model download is a few MB; licence/model terms to check (Apache-2.0 as far as I know). **Not installed.** |
| TensorFlow.js hand-pose detection | Similar points per hand via TF.js | Alternative backends | Larger runtime; check licence |
| Classical skin-colour detection (no model) | Like today's blue-pixel approach, applied to skin colour | No download | Breaks with lighting and skin tone, which is exactly the weakness to remove. **Not recommended.** |

**Proposal (P-001):** trial MediaPipe and TF.js in Phase 1a against the M1 criteria and pick the winner. Host the model and runtime files with the app so offline play works.

## 3. Control schemes
### 3.1 Two-hand wheel (proposed default)
- Find each hand's **palm centre**: the average of the wrist and the knuckle points at the base of the index finger, middle finger and little finger.
- Steering angle θ = `atan2(right.y − left.y, right.x − left.x)`. This is the **same maths** as today's marker steering ([cameraControls.js:41-44](../../classic/cameraControls.js#L41-L44)), with tracked palms in place of blue blobs.
- Mapping: `steer = clamp(θ / 45°, −1, 1)`, with a **3° dead zone**, smoothing (§4), and an adjustable steering curve.
- Left and right are assigned by screen position after mirroring, not by the model's handedness label, which can flip.

### 3.2 Throttle and brake
| Option | How | Notes |
|---|---|---|
| **A. Auto-accelerate + fists to brake (proposed default)** | Always accelerating, like today; **both hands closed** = brake, held = reverse | Distinct poses are easy to classify, and it's simple to learn |
| B. Push to go, pull to brake | Hand size (wrist-to-middle-knuckle length) compared with the calibrated size | Same idea as today's marker size, but steadier. Tiring. |
| C. Pinch to accelerate | Pinch strength drives the throttle | Fine control; pinches can be missed |

### 3.3 One-hand mode (accessibility, and two players on one camera)
- Steering = tilt of the line across the knuckles (index to little finger) relative to the calibrated neutral position.
- Pinch = brake. Fist = reverse.
- Needed for Phase 4a, where two players share one camera with one hand each.

## 4. Signal pipeline
```
camera frame (~30 Hz, shrunk to e.g. 640x360)
  → hand tracker → 0–2 hands × 21 points + confidence
  → assign hands to players (who owns which hand; continuity)
  → raw values: θ, fist / pinch, hand size
  → smoothing (One Euro filter: smooths jitter without adding much lag)
  → dead zone, curve, clamp
  → input: steer, throttle, brake, action, tracked
  → simulation reads the latest value at each 60 Hz step
```
- Tracking runs about **30 times a second**, separate from drawing. The simulation always uses the most recent input.
- Later: run tracking in a background thread (Web Worker) if the main thread gets overloaded.
- **Smoothing:** the One Euro filter (Casiez, Roussel and Vogel, CHI 2012) adapts to movement speed: steady hands are smoothed, fast moves come through quickly.
- **Which hands belong to the player:** at GO, lock onto the two biggest hands, or the ones nearest the calibrated positions, and follow them by position from frame to frame. Other people's hands are ignored.

## 5. Calibration and fail-safes
| Situation | Behaviour |
|---|---|
| Countdown | Shows "hold your hands like a wheel". Records the neutral angle and hand size as the **median over about 1 s** (unlike today's per-frame overwrite at [cameraControls.js:77](../../classic/cameraControls.js#L77)) |
| A hand lost for under 150 ms | Hold the last input |
| Hands lost for more than 150 ms | Steering eases to centre and the car coasts; a "hands lost" warning appears |
| Hands lost for more than 2 s | Pause (solo) or auto-brake (online) |
| Camera denied or missing | Clear message and keyboard fallback. No `alert()` (KI-25). |
| Invalid (NaN) or out-of-range values | Impossible by design: every output is checked and clamped (fixes the KI-02 kind of bug) |

## 6. Feedback on screen
- A small camera preview with the hand skeletons drawn on it, a virtual wheel showing the current angle, and the brake state.
- A tracking-quality indicator (green, amber, red).
- A settings screen: scheme (two-hand or one-hand), throttle option A/B/C, sensitivity, dead zone, invert steering, and a "show preview" toggle.

## 7. Ergonomics and accessibility
- Holding your arms up tires you quickly. Support a seated pose with **elbows on the desk**, keep races short (2–3 min), and pause when hands drop for more than 2 s.
- One-hand mode, and keyboard as a permanent fallback (P-011).
- Don't rely on colour alone in the feedback.

## 8. Performance budget (targets)
| Stage | Target |
|---|---|
| Camera to tracker result | 50 ms or less on a mid-range laptop |
| Smoothing and mapping | under 1 ms |
| Total, 95% of the time, motion to steering | 100 ms or less |
| Rendering with tracking on | 50 fps or more (laptop), 30 fps or more (mid-range phone) |

The tracker and a future 3D renderer will compete for the GPU; see [realistic-graphics.md](realistic-graphics.md).

## 9. Privacy
- Frames are processed in memory and never stored or sent. Online play sends **inputs only** (steering and throttle values), never images.
- Show clearly when the camera is on, and allow turning it off mid-session.

## 10. Test plan (feeds the M1 criteria)
1. **Recorded clips:** with consent, record short hand clips (bright, dim, backlit; several skin tones; sleeves and jewellery; a second person in the background). Replay them through the pipeline offline and compute tracking rate, wobble and false-input counts. Store only the results and agreed clips.
2. **Latency:** an on-screen timestamp plus a high-frame-rate phone video of hand and screen to measure motion-to-steering time.
3. **Stress test:** feed empty, single-hand, three-hand and face-only frames for 10 minutes and check that no invalid output ever appears.
4. **Playtests:** at least 5 testers, a short race each, a questionnaire rating the control.

## 11. Open questions (also in [../open-questions-and-assumptions.md](../open-questions-and-assumptions.md))
- Q-04: two-hand default vs one-hand; auto-accelerate vs gesture throttle.
- Q-03: laptop webcam vs phone camera as the primary target.
- Q-08: keep the blue markers and phone tilt as legacy options, or remove them?
