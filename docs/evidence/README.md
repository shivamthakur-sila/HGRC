# Evidence

Raw results behind the `[RUNTIME]` claims in these docs. Keep files dated, and add new ones rather than editing old ones.

| File | What it is |
|---|---|
| [2026-12-22-runtime-probe.json](2026-12-22-runtime-probe.json) | Every runtime probe of 2026-12-22: per page, the exact expressions' results with timings, console and log messages (counted), uncaught exceptions (none), screenshot names, the three editor attempts (stalled, debugger-paused, successful), and `World.load` timings from Node |
| [2026-12-23-smoke.json](2026-12-23-smoke.json) | **Final** browser smoke run of 2026-12-23 for the new app, written by `npm run smoke -- --evidence`: Chrome and Node versions, 11 tests (all passed) with timings and measured values, per-page console errors, warnings and uncaught exceptions (none), request counts, requests to other hosts (none), screenshot names |
| [2026-12-26-smoke.json](2026-12-26-smoke.json) | Full browser smoke run of 2026-12-26, copied from `.smoke/report.json` (not written with `--evidence`, so its screenshots aren't in [../screenshots/](../screenshots/README.md)): 17 tests, all passed, including the control tests and the early-click test; no uncaught exceptions; no requests to other hosts |
| [2026-12-29-smoke.json](2026-12-29-smoke.json) | Full browser smoke run of 2026-12-29 after the speed and steering changes and their review fixes (D-011): 41 tests, all passed. Screenshots: `../screenshots/2026-12-29_*.png` |
| [2026-12-23-smoke-first-run.json](2026-12-23-smoke-first-run.json) | The first full run that day: 10 of 11 passed. The editor test drive stalled because earlier test windows starved the software GPU. Kept as the record of that failure; see [../running-and-testing.md](../running-and-testing.md#4-what-was-verified-on-2026-12-23). |

How the evidence was produced:
- 2026-12-22: [../running-and-testing.md](../running-and-testing.md#appendix-how-the-2026-12-22-checks-were-made).
- 2026-12-23: [scripts/smoke.mjs](../../scripts/smoke.mjs), described in [../running-and-testing.md](../running-and-testing.md#3-automated-tests). Unit test results (`npm test`, 42 of 42) were read from the console and are not stored as a file.
- 2026-12-26: the same script; `npm test` (43 of 43) again read from the console.

Other evidence used in the docs comes from:
- Read-only commands run on 2026-12-22, not stored here: `git log`, `git ls-files`, `git remote -v`, `file` (encodings), `wc -l`.
- Save files parsed as data with Python (point, segment and marking counts, `.car` fields).

Their results are quoted where used, for example in [../current/maps-and-editor.md](../classic/maps-and-editor.md) and [../provenance.md](../provenance.md).
