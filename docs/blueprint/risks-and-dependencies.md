# Risks and dependencies

> **Status: `[PROPOSED]`, written 2026-12-22**, when nothing was installed (`[OWNER]`: no installs at that stage).
> **2026-12-23 (D-008):** three.js 0.188.0 and MediaPipe Tasks Vision 1.5.0 are installed as npm devDependencies, with the hand model downloaded by `npm run vendor`; a test runner (`node:test`) and a headless-Chrome smoke script exist; HTTPS uses `openssl` from Git for Windows. Nothing was bought or hosted. Details: [../provenance.md](../provenance.md#3c-third-party-libraries-and-model-new-app).

## 1. Risks
Likelihood and impact: H = high, M = medium, L = low.

| ID | Risk | Likelihood | Impact | Mitigation | Phase |
|---|---|---|---|---|---|
| R-01 | Hand tracking fails in real lighting or for some skin tones, which breaks the core experience | M | H | Trial two trackers (1a); diverse-tester gate in M1; one-hand fallback; keyboard always available | 1 |
| R-02 | Delays add up (camera, tracking, smoothing) and steering feels sluggish | M | H | Latency budget and measurement in M1; tracking at 30 Hz on small frames; One Euro smoothing | 1 |
| R-03 | Arm fatigue from holding hands up | H | M | Elbows-on-desk calibration, short races, pause when hands drop | 1 |
| R-04 | Physics that depends on frame rate makes races unfair and online play impossible (**true today**, KI-01) | Certain | H | Fixed-step simulation | 0 |
| R-05 | Licensing: upstream course code, AI brain of unknown origin, OpenStreetMap ODbL, `car.png` origin unknown | M | H at public release | Settle in Phase 0 before any public release ([../provenance.md](../provenance.md)) | 0 |
| R-06 | Map files are executable JavaScript, so sharing maps means running someone else's code (KI-11) | H if maps are shared | H | JSON map format | 2 |
| R-07 | Online play is complex; relay servers cost money; network setups vary | M | M | Same-screen first; host in charge; 4-player cap; budget approval | 4b |
| R-08 | Performance on phones: a renderer that rebuilds everything each frame, plus tracking (and later a 3D renderer) | M | M | Profile early; fewer opponents; quality levels | 1, 3, G |
| R-09 | AR scope grows; browser support for WebXR AR is limited | H | M | Decision point; option A first | 5 |
| R-10 | Camera privacy; minors in online rooms (Light Wars is rated 12+) | M | H | Processing stays on the device; no chat; room codes expire; guest names | 1, 4b |
| R-11 | Confusion with Light Wars AR's name or branding | L | M | Borrow game ideas only; own name and art | all |
| R-12 | Graphics scope and asset cost (realistic goal) | M | M | Agree art direction first; G1 before G2 | G |
| R-13 | GPU contention between hand tracking and the 3D renderer | M | M | Measured budget; automatic quality drop | 1, G |
| R-14 | The documented behaviour drifts from the code once development starts | M | M | Update JOURNEY and the current docs with every change; re-run the checks ([../README.md](../README.md#keeping-these-docs-up-to-date)) | all |
| R-15 | Only one git commit; no history of how the code came together | Certain | L | Record everything from now on in [../JOURNEY.md](../JOURNEY.md) | all |

## 2. Dependencies (as planned on 2026-12-22; see the status note above for what is installed now)
| Dependency | Needed for | Status | Notes |
|---|---|---|---|
| Hand-tracking runtime and model (MediaPipe Tasks Vision, or TF.js) | 1 | Not installed | Host locally for offline play; check licence and model terms |
| Local HTTPS certificate tool | 1, 4 (phone testing over the network) | Not installed | Camera and motion sensors need HTTPS on hosts other than localhost |
| Test runner, headless browser automation | 0 onwards | Not installed | Brings in `package.json` (decision P-012). The 2026-12-22 checks used Chrome plus Node built-ins only. |
| Matchmaking service, plus STUN/TURN relay servers | 4b | Not chosen | Hosting and cost need owner approval |
| 3D engine (three.js / Babylon.js / PlayCanvas) | G1+ (and AR option B) | Not chosen | [realistic-graphics.md](realistic-graphics.md) |
| WebXR | 5 (AR option B), G4 | Browser feature | Support varies by platform |
| OpenStreetMap data (Overpass) | 2 | External data | ODbL credit and share-alike |
| 3D assets (glTF), textures | G | Not chosen | Record the licence of every asset |
| Test devices: 2 webcams, an Android phone, an iPhone, a 120 Hz display, a mid-range laptop | 0–5 | Available? `[UNKNOWN]` | Q-14 |

## 3. Which decisions block which phases
| Blocked work | Waiting for |
|---|---|
| Phase 6 | Q-01: what the third play option is |
| Phase 5b | Q-02: AR scope (A/B/C) |
| Phase 1 defaults | Q-03 (primary device), Q-04 (control scheme) |
| Phase 2 content | Q-07: what "proper maps" means |
| Phase 4b | Q-05 (online vs same screen, player count), hosting approval |
| Phase 0 licence work | Q-09: public or commercial plans |
| Track G | Q-13 (art direction), Q-14 (devices), Q-15 (engine) |
