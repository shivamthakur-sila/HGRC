# Open questions, assumptions and unknowns

> Update this file as answers come in: change the status, add the date and the answer, and keep the original wording.
>
> **2026-12-23:** the build stage (D-008 in [decisions.md](decisions.md)) gave many questions a **provisional** answer so work could go on. A provisional answer is not the owner's answer: every such question stays **Open** until the owner decides.

## 1. Open questions for the owner
| ID | Question | Blocks | Options or ideas (not decisions) | Status |
|---|---|---|---|---|
| Q-01 | **What is the third play option?** | Phase 6 | Time trial against your own best run; "train your own AI" from sim.html; teams; battle mode with items. Light Wars has Solo / FFA / Teams. | Open. Provisional answer built 2026-12-23: time trial with a ghost (P-014) |
| Q-02 | **What should AR cover?** | Phase 5b, G4 | A: mirror AR (webcam background plus overlay). B: tabletop WebXR AR. C: room-scale. | Open. Provisional answer built 2026-12-23: mirror AR, option A (P-008) |
| Q-03 | Primary platform: laptop webcam, phone camera, or both? Browser only, or app stores? | Phase 1 defaults, performance targets |  | Open. Provisional: desktop browser with webcam first (P-019) |
| Q-04 | Default hand controls: two-hand wheel or one hand? Auto-accelerate or gesture throttle? | Phase 1 | See [blueprint/hand-steering-design.md](blueprint/hand-steering-design.md#3-control-schemes) | Open. Provisional default built: two-hand wheel with automatic throttle; one-hand mode and gesture throttle available in settings (P-017) |
| Q-05 | Friends: same screen first or online first? Maximum players? Teams? | Phase 4 | Proposal: same screen first, 4 online, teams later | Open. Provisional: both built, 2 on one screen, 4 online, no teams (P-020) |
| Q-06 | Pickups and combat (Light Wars style): in or out? | Phase 5a | Proposal: optional, off by default | Open. Provisional: boost, shield and flash pickups, **on** by default (P-015) |
| Q-07 | **What does "proper maps" mean?** Closed race circuits, real-city routes from OpenStreetMap, or both? Which places? Who builds them? | Phase 2 |  | Open. Provisional: 6 bundled maps (circuits and city routes) plus an editor (P-016) |
| Q-08 | Remove the blue-marker and phone-tilt modes, or keep them as legacy options? | Phase 1d |  | Open. Provisional: kept unchanged under `/classic/`; the new app has no blue-marker mode (P-018) |
| Q-09 | Is a public or commercial release planned? | Licence work, hosting |  | Open |
| Q-10 | Accounts: guest only, or sign-in? | Phase 4b | Proposal: guest only | Open. Provisional: guest only, no accounts (P-020) |
| Q-11 | How many AI opponents? (100 today) | Phase 3 | Proposal: 3–7 | Open. Provisional: 0–7, default 5 (P-007) |
| Q-12 | How old are the players? | Privacy and online safety |  | Open |
| Q-13 | Graphics art direction: photorealistic, stylised neon, or clean low-poly? | Track G |  | **Answered 2026-12-27 (D-009):** realistic, "close to Asphalt", "design and lookwise, realistic graphics". Approach B in [blueprint/2026-12-27-visual-overhaul-design.md](blueprint/2026-12-27-visual-overhaul-design.md). Was provisional: clean low-poly, procedural (P-021) |
| Q-14 | Target devices and minimum hardware; which test devices are available? | Performance targets, testing |  | Open |
| Q-15 | 3D engine choice | Track G | three.js / Babylon.js / PlayCanvas; decide after a short trial | Open. Provisional: three.js 0.188.0, no trial of the others (P-022) |
| Q-16 | What does "HGRC" stand for, and is that the product name? | Naming, branding | `[UNKNOWN]`; the README says "RacingGame" | Open |
| Q-17 | Hosting and budget for online play (matchmaking and relay servers) | Phase 4b |  | Open. Provisional: the bundled Node server, local network only (P-023) |
| Q-19 | With hand tracking on, the game runs at about 30 fps on the owner's PC at every quality level (60 without tracking), because detection runs on the main thread (KI-52). The visual-overhaul design asked for 45 fps at Medium with tracking on, which graphics settings can't reach. Keep 30 fps with tracking as the bar for the visual work, or first move hand detection off the main thread? | D-009 performance budget, hand steering | Proposal: build the visuals against "no slower than today, tracking at most 10% slower" and treat a faster tracker as separate work | **Open (asked 2026-12-27).** Provisional: the proposal. The visual overhaul was built to it: in the final run of 2026-12-28 every level ran at 27.5–30.5 fps with tracking (Low 30.5 against 30.9 before), and the tracker alone at 29.8 against 31.4 fps ([running-and-testing.md §4d-4](running-and-testing.md#4d-4-final-measurements-2026-12-28-plan-task-18)) |
| Q-20 | **Auto quality with hand tracking on.** On the owner's PC the hand tracker holds the frame rate at about 22–34 fps whatever the graphics level (Low is no faster than Medium at Auto's step 4, KI-52). Auto, as designed, lowers the graphics whenever frames average over 22 ms, so with hand tracking it walks down to Low: the photo look is lost and nothing gets smoother. The design says to stop and ask the owner. Options: (a) Auto leaves out the time the hand tracker takes, so it lowers the graphics only when the graphics are what's slow; (b) keep Auto as designed (Low with hand tracking on this PC; Medium can still be picked by hand); (c) first make the tracker cheaper (detect less often, or off the main thread), as separate work. | D-009 Auto quality, hand steering ([running-and-testing.md §4d-3](running-and-testing.md#4d-3-auto-quality-on-this-pc-2026-12-28-plan-task-13)) | Proposal: (a), and (c) later as its own piece of work | **Answered 2026-12-28: (a)** (D-010). (c) stays open under Q-19 |
| Q-18 | Should the root [README.md](../README.md) link to `docs/`? (Not done: these docs don't change existing files.) | Discoverability |  | **Done 2026-12-23:** the root README was rewritten and links here (under D-008) |

## 2. Working assumptions (to confirm)
| ID | Assumption | Basis | If wrong |
|---|---|---|---|
| A-01 | HGRC stays a **web app** that runs in browsers | Current code is browser-only; no native app mentioned | Revisit the tracker, AR and engine choices |
| A-02 | One developer works on it | Used for the S/M/L sizes | Re-size the phases |
| A-03 | Solo and same-screen play should work **offline** | Light Wars "works offline" | Online-first is possible, but hosting comes sooner |
| A-04 | About 10 world units per metre is the intended scale | [osm.js:16](../classic/world/js/math/osm.js#L16). **Used by the new app** too (`UNITS_PER_METRE = 10` in [src/world/osm.js](../src/world/osm.js)). | Graphics and physics tuning change |
| A-05 | Existing pages should keep working until their replacements are proven | Lower risk | Old modes could be dropped earlier |
| A-06 | Asking for camera permission is acceptable to players | Hand steering needs it | Keyboard and touch become the primary controls |
| A-07 | Line references in [classic/](classic/architecture.md) apply to commit `f8ca25b`. Those files moved to `classic/` on 2026-12-23 with the same line numbers (UTF-8 conversion and `<meta charset>` kept every line in place; checked by line count and content). References in [current/](current/architecture.md) apply to the uncommitted working tree of 2026-12-23. | Checked `[RUNTIME]` 2026-12-23 | Re-check the references after each change; `npm run docs:check` checks that every line anchor is within its file |

## 3. Known unknowns
| ID | Unknown | Why it matters | How to resolve |
|---|---|---|---|
| U-01 | History before the 2026-03-26 commit: which code is original course code and what was changed | Licence, credit | Owner's memory or records; compare with the upstream repos |
| U-02 | Upstream licence terms | Any public release | Read the upstream LICENSE files |
| U-03 | Which place `big.world` shows, and the Overpass query used | OSM credit, re-import | Owner's records; reverse-look-up the OSM node IDs (sends IDs to OSM; ask first) |
| U-04 | Who trained `right_hand_rule.car`, how, and on which map | Credit, AI quality | Owner's records |
| U-05 | Where `car.png` came from | Licence | Owner's records, or replace it |
| U-06 | Whether the blue-marker and phone modes ever worked well for players; what the markers physically were | Baseline for hand steering | Owner's recollection; a real-device test |
| U-07 | How pages were served to real phones (HTTPS?) | Phone testing setup | Owner's recollection |
| U-08 | Behaviour on real hardware: frame rate, camera and motion sensors, Safari/iOS, Firefox. Since 2026-12-23 also: **hand steering with real hands**, gamepads, online play between two devices | Performance targets; the core feature | Manual checklist in [running-and-testing.md](running-and-testing.md#5-manual-checks-not-yet-done-by-a-person) |
| U-09 | Whether the GitHub remote has other branches or history, and whether it's public | History, privacy | `git fetch` / GitHub (not done in the documentation stage) |
| U-10 | Opening pages with `file://` | Ease of running | Not tried. `[INFERRED]` The new app uses ES modules and a Worker, which browsers generally refuse to load from `file://`, so serve it with `npm start`. |
