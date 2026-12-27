# Visual overhaul: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wider roads, one high-energy look for every screen of the main page, and a realistic 3D world (CC0 photo materials, sky-photo lighting, original code-built cars, speed effects) that stays playable with hand tracking on the owner's Intel integrated graphics.

**Architecture:**
- **Roads:** map widths change at build time (`scripts/build-maps.mjs`). The bundled maps are rebuilt.
- **Screens:** `index.html` and `styles/app.css` are restyled. The element ids the smoke test uses are kept. Small pure helpers (track outline, checklist) are unit-tested.
- **Art:** `npm run vendor` fetches pinned CC0 art and the three.js add-ons into `vendor/`.
- **Renderer:** `src/render/view3d.js` is split into focused modules: art loading, scenery, cars, effects and the Auto-quality logic.
  - The renderer only reads the race state.
  - Without the art files, it falls back to today's code-made look.

**Tech stack:**
- Plain ES modules, no build step.
- three.js 0.188.0, vendored.
- Node 22+ `node:test` for unit tests.
- Headless Chrome through the DevTools protocol (`scripts/smoke.mjs`) for page tests.
- A new `scripts/perf.mjs` for frame-rate measurements on the real GPU.

**Spec:** [2026-12-27-visual-overhaul-design.md](2026-12-27-visual-overhaul-design.md). It was approved by the owner on 2026-12-27.

## Global Constraints

**Platform and libraries:**
- No build step. ES modules are served as they are. three.js 0.188.0 is vendored by `scripts/vendor.mjs` into `vendor/` (git-ignored).
- The page CSP allows `connect-src 'self' blob: data:` and `img-src 'self' blob: data:`. Everything comes from our own server, and nothing is fetched from the internet at play time.

**Art and look:**
- Art licence: **CC0 only**. Fetch only a short, fixed list of direct file links, once (Poly Haven forbids scraping).
- Every downloaded file gets a provenance entry in `docs/provenance.md` with: source page, direct link, licence, date, SHA-256.
- Art budget: **≤ 40 MB** in total.
- Fonts: system fonts only. The stack starts with `Bahnschrift`.
- No real car brands. Nothing copied from the screens or art of an existing game.

**Behaviour that must not change:**
- The renderer reads the race state and never writes to it. Race results must not change because of graphics.
- Mirror AR keeps a transparent background, with no sky, fog or bloom.
- Split screen keeps working.
- Online play still sends inputs and game state only.
- The game is playable with the art files missing: it falls back to today's look (= Low), with one notice and no error.

**Layout:**
- Every main-page screen fits **1280×720 and larger without scrolling**.
- At 390×844 and 844×390, scrolling is allowed, but nothing is cut off or overlapping.
- The HUD never covers the road ahead.
- Keep every element id and class the smoke test uses:
  - `data-mode`, `data-go`;
  - `.map-item[data-id][aria-checked]`;
  - `#opt-renderer`, `#opt-quality`, `#opt-ai`, `#opt-ar`, `#ctl-0`, `#ctl-1`;
  - `#btn-start`, `#btn-pause`, `#btn-quit`, `#btn-resume`, `#btn-again`, `#btn-menu`, `#btn-host`, `#btn-join`;
  - `#pause`, `#pause-title`, `#calib-go`, `#calib-status`, `#calib-keyboard`;
  - `#results-body`, `#results-note`, `#setup-error`, `#row-laps`, `#room-code`, `#online-status`, `#join-code`, `#lobby`, `#ar-layer`;
  - the `#screen-*` ids.

**Performance targets on the owner's PC (hardware GPU, hand tracking on):**

| Target | Value |
|---|---|
| Low | no slower than today's Low |
| Medium, or the Auto step this PC settles on | ≥ 45 fps average in a 6-car race on City Circuit |
| Where Auto settles | above Low (step 4 or better) |
| Hand-tracking rate | at most 10% below the baseline |
| First race start after the menu has loaded the art | at most 1 s slower than today |

**Process rules:**
- **No commits** unless the owner says so. The commit question of 2026-12-27 is unanswered.
- Before each phase, save a snapshot outside the repository (see "Snapshots").
- Never commit or snapshot `server/Untitled-1.py`. It is the owner's unrelated Blender script.
- Docs rule: keep `docs/` current with every change, plus a dated, evidence-only entry in `docs/JOURNEY.md`. Check the D-xxx limits in `docs/decisions.md`. D-009 covers this work, and D-008's no-commit, no-push and no-deploy limits still apply.

## Review Focus

These are failure modes the spec implies but no task's own tests would otherwise catch. Each has a test in the task named.

1. **Resizing during a race, or moving the window to another screen** (a new device pixel ratio) at Medium. The effects' render targets must follow the canvas, so the picture doesn't stretch or blur and nothing errors. Test in Task 15.
2. **Going back and forth between the menu and set-up many times.** The menu's 3D scene and each race make WebGL contexts, and browsers cap them at about 16, after which the oldest is lost. 20 round trips must give no "Too many active WebGL contexts" warning and no lost context. Test in Task 14.
3. **Custom maps saved before this change** (width 100, no `outline` in the index). They must show as a card with an outline and still race. Test in Task 4.
4. **One art file missing or corrupt while the rest load.** The game must fall back to the whole code-made look: no half-photo scene, no exception. Test in Task 10.
5. **Keyboard-only and gamepad-style navigation of the new screens.** Tab and Enter must reach every mode card and button with a visible focus outline. Test in Task 3.

---

## Snapshots (instead of commits)

At the start of each phase, run this from the repo root, with `N` the phase number:

```bash
SNAP="C:/Users/shivam.thakur/Projects/hgrc-snapshots/2026-12-27-phase-N"
mkdir -p "$SNAP"
git diff --binary HEAD > "$SNAP/tracked.patch"
git ls-files --others --exclude-standard | grep -v '^server/Untitled-1.py$' > "$SNAP/untracked.txt"
tar -cf "$SNAP/untracked.tar" -T "$SNAP/untracked.txt"
```

Expected: `tracked.patch` is not empty, and `untracked.tar` lists the untracked files except the Blender script (check with `tar -tf`).

**To roll a phase back:**
1. `git checkout -- . && git clean -fd -e server/Untitled-1.py`
2. `git apply "$SNAP/tracked.patch"`
3. `tar -xf "$SNAP/untracked.tar"`

Only roll back if the owner agrees. Write the snapshot folder into that day's JOURNEY entry.

If the owner later allows commits, replace each phase's snapshot with a local commit on `hand-steering-build` made with explicit paths, never pushed, and never including `server/Untitled-1.py`.

---

## Phase 1: Roads

### Task 1: Wider roads and decor regenerated around them

**Files:**
- Modify: `scripts/build-maps.mjs`
  - city-sprint and city-circuit around lines 103–155;
  - hilltop-sprint around lines 80–100;
  - synthetic maps at lines 276, 288, 301.
- Modify: `src/editor/editor.js`
  - lines 21 and 412: new map, `roadWidth: 120` → `140`;
  - line 553: OSM import, `roadWidth: 100` → `125`.
- Regenerate: `maps/*.json`, `maps/index.json` (with `npm run maps`)
- Test: `tests/maps.test.mjs`, `tests/sim.test.mjs`
- Docs:
  - `docs/current/maps-and-editor.md`: the widths table and the editor defaults;
  - `docs/current/known-issues.md`: only if something new is found.

**Interfaces:**
- Produces: bundled map files whose `params.roadWidth` is
  - city-circuit, city-sprint, hilltop-sprint: 125;
  - serpentine, figure-eight: 180;
  - oval-raceway: 200.
- **Decor:** city and hilltop decor is now generated by `new World(graph, params)` followed by `.generateDecor(seed)`, the same as `syntheticMap` does. Seeds: hilltop-sprint 41, the city maps 43. The two city maps share one decor, generated on the city-circuit graph `g2`.

- [ ] **Step 1: Write the failing tests**

In `tests/maps.test.mjs`:
```js
const WIDTH = { 'city-circuit': 125, 'city-sprint': 125, 'hilltop-sprint': 125, serpentine: 180, 'figure-eight': 180, 'oval-raceway': 200 };
test('bundled maps use the widened roads (D-009)', () => {
  for (const m of index.maps) assert.equal(readMap(m.file).params.roadWidth, WIDTH[m.id], m.id);
});
test('no building stands on a road of its own map', () => {
  for (const m of index.maps) {
    const loaded = loadMap(readMap(m.file), { generateDecor: false });
    const half = loaded.params.roadWidth / 2;
    for (const b of loaded.world.buildings) {
      const c = b.base.points.reduce((s, p) => ({ x: s.x + p.x / b.base.points.length, y: s.y + p.y / b.base.points.length }), { x: 0, y: 0 });
      const d = Math.min(...loaded.graph.segments.map((s) => s.distanceToPoint(c)));
      assert.ok(d > half, `${m.id}: building centre ${d.toFixed(0)} from a road (half width ${half})`);
    }
  }
});
```

In `tests/sim.test.mjs`, a new test:
```js
test('AI finishes both bundled sprints', () => {
  for (const id of ['city-sprint', 'hilltop-sprint']) {
    const { race, ticks } = aiRace(id, 5);
    assert.equal(race.phase, 'finished', `${id} finished in ${ticks / 60}s`);
    assert.ok(race.results().filter((r) => r.finished).length >= 5, id);
  }
});
```

Before writing these, check that `loaded.world.buildings[i].base.points` and `Segment.distanceToPoint(point)` are the right names (`src/world/world.js`, `src/geometry/segment.js:26`). The sprint test may already pass: it exists to guard the rebuild.

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `npm test`
Expected: FAIL in "bundled maps use the widened roads" (100 ≠ 125). The building test may fail too, for the city maps with the old classic decor.

- [ ] **Step 3: Change the widths and the decor in `scripts/build-maps.mjs`**

- **City and hilltop params:** `params: { ...classicParams(o), roadWidth: 125 }`.
- **City loop:** `findLoop(g2, A, 125)`.
- **City and hilltop decor:** replace `decorFromJSON(classicDecor(o))` with `new World(graph, params).generateDecor(seed)`.
  - Use the `params` object written into the map, so the building gaps follow the new width.
  - If `classicDecor` is no longer used, remove it.
- **Synthetic tracks:** `roadWidth` 200 / 180 / 180.
- **Editor:** in `src/editor/editor.js`, the three literals listed above.

- [ ] **Step 4: Rebuild the maps, then run the tests and confirm they pass**

Run: `npm run maps && npm test`
Expected: maps/index.json lists 6 maps, and every test passes (43 old + 3 new = 46).

**If the city loop or a city map breaks** (the `findLoop` route changes, or envelopes merge into odd shapes):
1. Look at a 2D screenshot of the map (Step 5).
2. Lower the city width to no less than 115.
3. Record the reason in maps-and-editor.md.

- [ ] **Step 5: Smoke test and screenshots**

Run: `npm run smoke`
Expected: 17 of 17 pass.

Then save 2D and 3D screenshots of City Circuit and Oval from the smoke output into `docs/evidence/2026-12-27-roads/` and look at them. Check:
- the roads are visibly wider;
- no building sits on a road.

- [ ] **Step 6: Docs**

Update `docs/current/maps-and-editor.md`: the widths, the editor defaults, and that the city and hilltop decor is now generated, not taken from the classic saves. Add the run results to `docs/running-and-testing.md` and a JOURNEY line. Then run `npm run docs:check`; expected: all links resolve.

---

## Phase 2: Screens

### Task 2: Track outlines for map cards

**Files:**
- Create: `src/maps/outline.js`
- Create: `src/ui/mapCard.js`
- Modify: `scripts/build-maps.mjs`. `emit()` adds `outline` to each index entry.
- Regenerate: `maps/index.json`
- Test: `tests/ui.test.mjs` (new)

**Interfaces:**
- **Produces:**
  - `trackOutline(track: Track, n = 48): number[]`
    - Returns a flat `[x0, y0, x1, y1, …]` of `n` points spaced evenly along `track.samples`.
    - The points are scaled uniformly and centred to fit a 100×100 box (aspect kept), rounded to 0.1.
    - World +y stays screen-down, as in the 2D view.
  - `outlineSvg(outline: number[], closed: boolean): string`
    - Returns `<svg class="map-thumb" viewBox="0 0 100 100" aria-hidden="true"><path d="M… L… [Z]"/></svg>`.
    - Coordinates are numbers only, so there is nothing to escape.
  - `maps/index.json` entries gain `"outline": number[]`.

- [ ] **Step 1: Write the failing tests** (`tests/ui.test.mjs`)

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadMap } from '../src/maps/format.js';
import { Track } from '../src/maps/track.js';
import { trackOutline } from '../src/maps/outline.js';
import { outlineSvg } from '../src/ui/mapCard.js';

const read = (f) => JSON.parse(readFileSync(new URL('../maps/' + f, import.meta.url), 'utf8'));
const trackOf = (f) => { const l = loadMap(read(f), { generateDecor: false }); return new Track(l.graph, l.trackSpec, l.params); };

test('trackOutline: n points inside a centred 100x100 box, aspect kept', () => {
  const o = trackOutline(trackOf('oval-raceway.json'), 48);
  assert.equal(o.length, 96);
  const xs = o.filter((_, i) => i % 2 === 0), ys = o.filter((_, i) => i % 2 === 1);
  assert.ok(Math.min(...xs) >= 0 && Math.max(...xs) <= 100 && Math.min(...ys) >= 0 && Math.max(...ys) <= 100);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  assert.ok(Math.abs(Math.max(w, h) - 100) < 0.5, 'longest side fills the box');
  assert.ok(Math.abs(w / h - 3900 / 1500) < 0.15, 'oval centre line is 3900 x 1500 units');
});
test('outlineSvg: closed circuits end with Z, sprints do not; only numbers in the path', () => {
  const o = [0, 0, 50, 100, 100, 0];
  assert.match(outlineSvg(o, true), /^<svg class="map-thumb" viewBox="0 0 100 100" aria-hidden="true"><path d="M0 0 L50 100 L100 0 Z"\/><\/svg>$/);
  assert.doesNotMatch(outlineSvg(o, false), / Z"/);
});
test('maps/index.json carries an outline for every bundled map', () => {
  const index = read('index.json');
  for (const m of index.maps) assert.equal(m.outline?.length, 96, m.id);
});
```

The oval's centre line spans 3900 × 1500 units: two 2400-unit straights and 750-unit semicircles, from `scripts/build-maps.mjs`.

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `node --test tests/ui.test.mjs`
Expected: FAIL, "Cannot find module …/outline.js".

- [ ] **Step 3: Implement `trackOutline` and `outlineSvg`, and add `outline: trackOutline(track)` in `emit()`**

`emit()` already builds `track` (build-maps.mjs:53).

- [ ] **Step 4: Rebuild the maps, then run the tests and confirm they pass**

Run: `npm run maps && npm test`
Expected: all tests pass.

### Task 3: Shared style, menu mode cards, test hooks and the screen-fit test

**Files:**
- Modify: `styles/app.css`. A full restyle; the new rules are listed in Step 3.
- Modify: `index.html`. Only the `#screen-menu` markup changes.
- Modify: `src/game/app.js`. Add the test hook `window.__hgrcShow = show;` next to `window.__hgrc` (line 50).
- Test: `scripts/smoke.mjs`. Three new cases.

**Interfaces:**
- **Produces** (used by the later screen tasks and by Task 14):
  - **CSS custom properties:** `--font-display`, `--font-body`, `--cut` (the corner cut, 14px), `--glow`, `--dur` (180ms, 0ms under reduced motion).
  - **CSS classes:** `.mode-cards`, `.mode-card`, `.mode-title`, `.mode-sub`, `.menu-row`, `.menu-bg`, and `canvas#menu-scene` inside `.menu-bg`. The canvas stays empty until Task 14.
  - **Test hook:** `window.__hgrcShow(id: string)`.
- **Menu markup:**
  - Four `button.mode-card[data-mode=ai|split|online|trial]`, each with a `.mode-title` and a `.mode-sub`.
  - A `.menu-row` holding: `a.button[href="editor.html"]`, `button[data-go=settings]`, `button[data-go=help]`, `a.button.subtle[href="classic/index.html"]`.
  - The privacy fine print stays.

- [ ] **Step 1: Write the failing smoke cases** (in `scripts/smoke.mjs`, after "menu loads with bundled maps")

```js
await test('screens: every main-page screen fits 1280x720 without scrolling', async () => {
  const ids = ['menu', 'setup', 'calib', 'results', 'settings', 'help'];
  const out = {};
  await page.click('[data-mode=online]'); // the fullest set-up screen
  for (const id of ids) {
    if (id !== 'setup') await page.eval(`window.__hgrcShow(${JSON.stringify(id)})`);
    out[id] = await page.eval(`(() => { const s = document.getElementById('screen-${id}'); return { over: s.scrollHeight - s.clientHeight, wide: s.scrollWidth - s.clientWidth }; })()`);
  }
  await page.eval(`window.__hgrcShow('menu')`);
  const bad = Object.entries(out).filter(([, v]) => v.over > 1 || v.wide > 1);
  expect(!bad.length, 'screens overflow at 1280x720', out);
  return out;
});
await test('screens: nothing overflows sideways on phones (390x844, 844x390)', async () => { /* same loop at both sizes via Emulation.setDeviceMetricsOverride (mobile: true); assert wide <= 1 and every visible button's getBoundingClientRect() lies within [0, innerWidth]; restore 1280x720 in finally */ });
await test('menu: keyboard reaches every mode card and button with a visible focus outline', async () => {
  await page.eval(`window.__hgrcShow('menu')`);
  const seen = [];
  for (let i = 0; i < 12; i++) {
    await page.key('Tab', 'keyDown'); await page.key('Tab', 'keyUp');
    seen.push(await page.eval(`(() => { const a = document.activeElement; const cs = getComputedStyle(a); return { t: a.dataset.mode || a.dataset.go || a.getAttribute('href'), outline: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2 }; })()`));
  }
  for (const k of ['ai', 'split', 'online', 'trial', 'settings', 'help', 'editor.html']) expect(seen.some((s) => s.t === k), 'not reachable by Tab: ' + k, seen);
  expect(seen.every((s) => !s.t || s.outline), 'focus outline missing', seen);
  // Enter on the first card opens set-up
  await page.eval(`document.querySelector('[data-mode=ai]').focus()`);
  await page.key('Enter', 'keyDown'); await page.key('Enter', 'keyUp');
  await page.waitFor(`document.querySelector('#screen-setup.active')`, 3000, 'set-up via Enter');
  await page.eval(`window.__hgrcShow('menu')`);
});
```

Also add `Tab: [9, 'Tab']` to `Page.key`'s table.

The comment in the second case says what it does: the same loop at both phone sizes, both checks named. The calib screen is shown without a camera, which is fine for a layout check.

- [ ] **Step 2: Run the new cases and confirm they fail**

Run: `ONLY=menu,screens node scripts/smoke.mjs`
Expected:
- FAIL "`window.__hgrcShow` is not a function", or overflow reported for `setup` and `settings` (today's panels are taller than 720 px);
- FAIL the keyboard case on the outline check, or on "reachable", until the cards exist.

- [ ] **Step 3: Restyle `styles/app.css`, change the menu markup, and add the hook**

**Type and colour:**
- Font stacks:
  - `--font-display: "Bahnschrift", "DIN Alternate", "Roboto Condensed", "Arial Narrow", system-ui, sans-serif`. Headings and buttons use `font-stretch: condensed`, weight 700, italic.
  - `--font-body: system-ui, "Segoe UI", Roboto, sans-serif`.
- Colours: keep today's `--accent` and `--accent2` values.
- Text contrast is at least 4.5:1 for body text and 3:1 for large text.

**Shapes and motion:**
- Panels and cards are cut at the corners with `clip-path: polygon(...)` using `--cut`.
- The focus ring stays at 3px, in `--accent2`. `clip-path` would hide an outline, so focused cards draw the ring with an inner `box-shadow` inset by 3px, and the computed `outline` stays ≥ 2px for the test.
- `@media (prefers-reduced-motion: reduce)` sets `--dur: 0ms` and switches off transitions.

**Screen frame:**
- Each `.screen` is a flex column at 100dvh.
- Panels are capped at `max-height: calc(100dvh - 48px)`, with internal scroll only for `.map-list` and the help table.

**Menu:**
- A full-bleed `.menu-bg` behind it: a dark gradient for now.
- Four cards in one row at ≥ 1000px, 2×2 below that.

- [ ] **Step 4: Run the new cases and confirm they pass**

Run: `ONLY=menu,screens node scripts/smoke.mjs`
Expected: PASS for the 1280×720 menu, help and calib screens. `setup`, `settings` and `results` may still overflow: they are fixed in Tasks 4 and 7, and the case must pass by the end of Task 7.

Record which screens still overflow in the task notes.

- [ ] **Step 5: Run the full smoke and save a screenshot**

Run: `npm run smoke`
Expected: no regressions in the 17 earlier cases.

Save the menu screenshot to `docs/evidence/2026-12-27-screens/menu.png`.

### Task 4: Race set-up: map cards and graphics options

**Files:**
- Modify: `index.html` (`#screen-setup`), `styles/app.css`
- Modify: `src/game/app.js`
  - `renderMapList()` (lines 102–126), `openSetup()` (178–223), `readSetup()` (225–244);
  - custom-map outlines in `refreshMaps()` (93–100).
- Modify: `src/game/storage.js` (`DEFAULT_SETTINGS`)
- Test: `scripts/smoke.mjs`; `tests/ui.test.mjs`

**Interfaces:**
- **Consumes:** `outlineSvg` (Task 2), `trackOutline` (Task 2).
- **Produces:**
  - Settings: `quality: 'auto'` (new default), `sky: 'day' | 'sunset'` (default `'day'`), `speedFx: 'on' | 'off' | null` (null means on unless the system asks for reduced motion), `autoStep: number | null`.
  - Set-up controls: `#opt-quality` gains `<option value="auto">Auto</option>` first. New `#opt-sky` and `#opt-speedfx`. All of them sit inside `<details id="gfx">` (collapsed) with a `#gfx-note` paragraph, which Task 10 fills.
- **Map card:** `button.map-item[data-id][aria-checked][role=radio]` containing:
  - `outlineSvg(entry.outline, entry.type === 'circuit')`;
  - `<b>` name, plus " · Custom" for custom maps;
  - `<small>` "circuit · 3 laps · 0.9 km" or "sprint · 1.2 km";
  - a `.chip` with the difficulty when there is one;
  - `.attr` with the attribution when there is one.
- **Custom maps:**
  - `refreshMaps()` sets `entry.outline` lazily for custom maps: `trackOutline(new Track(...))` inside a try. On failure it uses `[]`, and `outlineSvg([])` gives an empty svg.
  - The entry's `type` comes from `data.track.type`.

- [ ] **Step 1: Write the failing tests**

In `tests/ui.test.mjs`:
```js
test('outlineSvg of an empty outline is an empty, valid svg', () => {
  assert.equal(outlineSvg([], true), '<svg class="map-thumb" viewBox="0 0 100 100" aria-hidden="true"></svg>');
});
```

In smoke, Review Focus #3:
```js
await test('set-up: map cards have outlines, an old custom map shows and races', async () => {
  // a custom map saved before D-009: oval data at width 100, stored like the editor does
  await page.eval(`(async () => { const d = await (await fetch('maps/oval-raceway.json')).json(); d.id = 'old-custom'; d.meta.name = 'Old custom'; d.params.roadWidth = 100; localStorage.setItem('hgrc.maps.v1', JSON.stringify([d])); return true; })()`);
  await page.goto(BASE + '/');
  await page.waitFor('window.__hgrc && window.__hgrc.maps.length >= 7', 15000, 'maps incl. custom');
  await page.click('[data-mode=ai]');
  const cards = await page.eval(`[...document.querySelectorAll('.map-item')].map((b) => ({ id: b.dataset.id, path: !!b.querySelector('svg.map-thumb path') }))`);
  expect(cards.length >= 7 && cards.every((c) => c.path), 'every card has an outline', cards);
  await page.click('.map-item[data-id=old-custom]');
  // start with keyboard, check a race runs on it, quit (reuse the existing helpers racing/quit from the controls tests)
  /* ... */
  await page.eval(`localStorage.removeItem('hgrc.maps.v1')`);
});
```

The `/* ... */` uses the `racing` and `quit` helpers the "controls:" cases already define. Move them above this case if needed.

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `node --test tests/ui.test.mjs`, then `ONLY=menu,set-up node scripts/smoke.mjs`
Expected: FAIL. The empty svg has no matching output yet, and the cards have no svg.

- [ ] **Step 3: Implement**

- **Layout:**
  - The map cards fill a grid on the left (3 columns at ≥ 1200 px, 2 below that). `.map-list` scrolls inside itself if there are many custom maps.
  - The right column is compact: race options in a 2-column grid, the players, the closed Graphics `<details>`, then the online box.
- **Settings:** `readSetup()` stores `quality`, `sky` and `speedFx`. `openSetup()` fills them in.
- **Saved settings:** values saved before this change keep their quality.

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `npm test && ONLY=menu,set-up,screens node scripts/smoke.mjs`
Expected:
- the unit tests pass;
- the set-up card case passes;
- the screen-fit case now shows `setup` with `over <= 1`.

- [ ] **Step 5: Run the full smoke and save a screenshot**

Run: `npm run smoke`
Expected: all cases pass.

Save `docs/evidence/2026-12-27-screens/setup.png`.

### Task 5: Hand check: self-ticking checklist and clear wording (closes KI-50)

**Files:**
- Create: `src/input/hands/checklist.js`
- Modify: `index.html` (`#screen-calib`), `styles/app.css`
- Modify: `src/game/app.js`, the calib loop in `prepareInputs()` (lines 361–381)
- Test: `tests/hands.test.mjs`
- Docs: `docs/current/controls.md` (hand check section), `docs/current/known-issues.md` (KI-50 → fixed), `docs/player-guide.md`

**Interfaces:**
- **Produces:**
  - `handChecklist(outs: {tracked: boolean, steer: number}[], { calibrating: boolean, calibrated: boolean }): { seen: boolean, level: boolean, calibrated: boolean, ready: boolean }`
    - `seen` = `outs.length > 0 && outs.every(o => o.tracked)`
    - `level` = `seen && outs.every(o => Math.abs(o.steer) < 0.3)`
    - `ready` = `seen && level && !calibrating`
  - Markup: `<ol id="calib-list" class="checklist">` with three `<li data-check="seen|level|calibrated">` items.
    - The first item reads "Both hands seen", or "Your hand seen" for one-hand schemes.
    - The ticked class is `.done`.
- **Wording:**
  - `#calib-text`: "Hold both hands up, open, as if resting them on a steering wheel. Turn them together to steer. Make two fists only when you want to brake."
  - The first tip loses "Turn the "wheel"".
- **Behaviour:**
  - `#calib-go` is enabled when `ready`.
  - The smoke test still forces it enabled, as today.
  - The canvas grows to `max-width: 880px` while the screen still fits 1280×720.

- [ ] **Step 1: Write the failing test** (`tests/hands.test.mjs`)

```js
import { handChecklist } from '../src/input/hands/checklist.js';
test('hand check list: seen, level and ready follow the hands; calibrating blocks ready', () => {
  assert.deepEqual(handChecklist([], { calibrating: false, calibrated: false }), { seen: false, level: false, calibrated: false, ready: false });
  assert.deepEqual(handChecklist([{ tracked: true, steer: 0.5 }], { calibrating: false, calibrated: false }), { seen: true, level: false, calibrated: false, ready: false });
  assert.deepEqual(handChecklist([{ tracked: true, steer: 0.1 }, { tracked: true, steer: -0.2 }], { calibrating: false, calibrated: false }), { seen: true, level: true, calibrated: false, ready: true });
  assert.equal(handChecklist([{ tracked: true, steer: 0 }, { tracked: false, steer: 0 }], { calibrating: false, calibrated: false }).seen, false);
  assert.equal(handChecklist([{ tracked: true, steer: 0 }], { calibrating: true, calibrated: false }).ready, false);
  assert.equal(handChecklist([{ tracked: true, steer: 0 }], { calibrating: false, calibrated: true }).calibrated, true);
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `node --test tests/hands.test.mjs`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `handChecklist`, the markup, and the loop**

The loop toggles `.done` on each `li` and sets `go.disabled = !ready`. When calibration ends, mark `calibrated` before `then()` runs.

- [ ] **Step 4: Run the tests and the smoke cases, and confirm they pass**

Run: `npm test && ONLY=menu,hand,screens node scripts/smoke.mjs`
Expected: all pass. The existing hand smoke case still reaches the race.

- [ ] **Step 5: Docs, plus a screenshot**

Update the docs listed under "Files". Close KI-50 with the date and the new wording. Save `docs/evidence/2026-12-27-screens/calib.png` from the smoke run.

### Task 6: Race HUD layout

**Files:**
- Modify: `src/ui/hud.js`, `styles/app.css` (HUD block)
- Modify: `src/game/session.js`. Pass `{ maxSpeed: CAR.maxSpeed }` to `new Hud(...)` (line 72).
- Test: `scripts/smoke.mjs`

**Interfaces:**
- **Produces:**
  - `new Hud(container, players, { minimap = true, maxSpeed = 420 } = {})`
  - New elements per view: `.hud-best` (the best lap, its own line under the time) and `.hud-speedbar > i`, whose width is `min(100, |speed| / maxSpeed × 100)%`.
- **Placement:**
  - top left: `.hud-place`, `.hud-lap`, `.hud-time`, `.hud-best`;
  - `.hud-minimap` at the top right (`top: 12px; right: 12px; opacity: 0.85`);
  - `.hud-hand` and `.hud-preview` below the minimap;
  - `.hud-speed` (number and bar) at the bottom right;
  - `.hud-item` at the bottom left, framed, with an empty frame shown even when there is no item;
  - `.hud-msg.big` countdown at `clamp(96px, 16vh, 160px)`, centred.
- **Split screen:** `.hud.split` keeps a compact version in each half. The minimap sits at the top right of the left half.

- [ ] **Step 1: Write the failing smoke case** (in the controls group, while a keyboard race is running)

```js
await test('HUD: minimap and panels stay off the road ahead', async () => {
  // start a keyboard race on oval-raceway (existing helpers), wait for racing
  const r = await page.eval(`(() => {
    const W = innerWidth, H = innerHeight, road = { l: W * 0.3, r: W * 0.7, t: H * 0.35, b: H * 0.85 };
    const hit = (e) => { const b = e.getBoundingClientRect(); return b.width && !(b.right < road.l || b.left > road.r || b.bottom < road.t || b.top > road.b); };
    const sel = ['.hud-minimap', '.hud-top', '.hud-best', '.hud-speed', '.hud-item', '.hud-hand', '.hud-preview', '.hud-name'];
    const m = document.querySelector('.hud-minimap').getBoundingClientRect();
    return { overlaps: sel.filter((s) => [...document.querySelectorAll(s)].some(hit)), minimapTopRight: m.top < 40 && W - m.right < 40, bar: !!document.querySelector('.hud-speedbar i') };
  })()`);
  expect(!r.overlaps.length && r.minimapTopRight && r.bar, 'HUD layout', r);
  /* quit */
  return r;
});
```

- [ ] **Step 2: Run the case and confirm it fails**

Run: `ONLY=menu,HUD node scripts/smoke.mjs`
Expected: FAIL. `minimapTopRight: false`, because the minimap is at the bottom centre today, and `.hud-speedbar` is missing.

- [ ] **Step 3: Implement the new elements and the CSS**

- **Speed:** `v.speed.innerHTML` becomes `<b>N</b> km/h<span class="hud-speedbar"><i style="width:…%"></i></span>`. Build the elements once, and update only the text and the width.
- **Best lap:** moves from the `hud-time` text into `.hud-best`.

- [ ] **Step 4: Run the smoke and confirm it passes**

Run: `npm run smoke`
Expected: the HUD case passes. So do the split-screen, AR and online cases: their HUDs still render.

- [ ] **Step 5: Save screenshots**

Save a single-player race and a split-screen race to `docs/evidence/2026-12-27-screens/`.

### Task 7: Pause, results podium, settings and help

**Files:**
- Modify: `index.html` (`#pause`, `#screen-results`, `#screen-settings`, `#screen-help`), `styles/app.css`
- Modify: `src/game/app.js`. `endRace()` (lines 489–534) fills the podium. Add a `#btn-change` handler that calls `openSetup(state.mode)`, hidden for clients and hosts.
- Test: `scripts/smoke.mjs`
- Docs: `docs/player-guide.md` (results, settings)

**Interfaces:**
- **Produces:**
  - `<div id="podium" class="podium">`, filled with up to three `.podium-step[data-place=1|2|3]`. Each has a `.swatch`, a name and a time, in display order 2, 1, 3 (the winner in the middle, tallest).
  - `#btn-change` ("Change map").
- **Settings screen:** two columns at ≥ 1000 px, so it fits 1280×720. All existing `#set-*` ids are kept.
- **Help screen:** the keys table scrolls inside its panel if needed.

- [ ] **Step 1: Write the failing smoke case** (next to the existing case that reaches `#screen-results`)

```js
const podium = await page.eval(`[...document.querySelectorAll('#podium .podium-step')].map((s) => s.dataset.place)`);
const finishers = await page.eval(`[...document.querySelectorAll('#results-body tr')].filter((tr) => !/did not finish/.test(tr.textContent)).length`);
expect(podium.length === Math.min(3, finishers) && (podium.length < 3 || podium.join() === '2,1,3'), 'podium', { podium, finishers });
```

- [ ] **Step 2: Run the case and confirm it fails**

Run: `ONLY=menu,results,screens node scripts/smoke.mjs` (use whichever case name reaches results)
Expected: FAIL, the podium is empty.

- [ ] **Step 3: Implement the podium and restyle the four screens**

- [ ] **Step 4: Run the full smoke and confirm it passes**

Run: `npm run smoke`
Expected: all cases pass. The screen-fit case now passes for **all six** screens at 1280×720, with no exceptions.

- [ ] **Step 5: Save screenshots and update the docs**

Save the results, settings, help and pause screenshots. Update `docs/current/architecture.md` (the line counts and new files) and `docs/running-and-testing.md` (the new cases).

Add a JOURNEY entry for the phase, then tell the owner in a short progress note with the screenshots.

---

## Phase 3: 3D, part 1

### Task 8: Performance harness and today's baseline

**Files:**
- Create: `scripts/perf.mjs`. It reuses `CDP`, `Page` and `findChrome` from `scripts/smoke.mjs`; move those three into `scripts/cdp.mjs` and import them in both.
- Modify: `package.json`. Add the script `"perf": "node scripts/perf.mjs"`.
- Create: `docs/evidence/2026-12-27-perf-baseline.json`
- Docs: `docs/running-and-testing.md` (a new "Performance" section with the baseline table)

**Interfaces:**
- **Command:** `node scripts/perf.mjs --levels low,medium,high --map city-circuit --ai 5 --seconds 20 [--headful] --out <file>`
- **Behaviour:**
  1. Starts the server on port 8766 and Chrome **without** SwiftShader, adding `--ignore-gpu-blocklist`.
  2. Checks the GPU: reads `WEBGL_debug_renderer_info` `UNMASKED_RENDERER_WEBGL`. If it contains "SwiftShader" it fails ("not the real GPU: retry with --headful").
  3. Starts hand tracking on the fake camera in the page:
     `const { HandTracker } = await import('/src/input/hands/handTracker.js'); const t = new HandTracker(); await t.load(); await t.openCamera(); t.start(); window.__perfTracker = t;`
  4. Starts a keyboard race on the map with `--ai` AI cars at each level (via `#opt-quality` and `#btn-start`), and holds ArrowUp.
  5. Samples rAF intervals in the page for `--seconds` after "racing" begins.
- **Output (JSON):** `{ date, chrome, gpu, map, ai, seconds, trackerOnly: { fps }, levels: { low: { fps, p95ms, trackerFps }, … }, note }`.
  - `trackerOnly` is the tracker's fps on the menu screen, before any race.
  - `note` records that the fake camera shows no hands, so the tracker runs palm detection on every frame. That is its most expensive path, which makes this a worst case for the tracker.
- **The `--headful` window:** a visible Chrome window opens on the owner's screen for about two minutes. Say so before running it.

- [ ] **Step 1: Write the harness and run it once on today's game**

Run: `node scripts/perf.mjs --levels low,medium,high --map city-circuit --ai 5 --seconds 20 --out docs/evidence/2026-12-27-perf-baseline.json`
Expected: a JSON file whose `gpu` names the Intel GPU (not SwiftShader), with three levels filled in. If headless can't reach the GPU, run again with `--headful`, after telling the owner.

- [ ] **Step 2: Check that the smoke still passes after the `cdp.mjs` move**

Run: `npm run smoke`
Expected: all cases pass.

- [ ] **Step 3: Write the baseline into the docs**

`docs/running-and-testing.md` gets a table of fps, p95 frame time and tracker fps per level, with the GPU name and the Chrome version, tagged `[RUNTIME]`.

### Task 9: Vendor the three.js add-ons and the CC0 art files

**Files:**
- Create: `scripts/vendorLib.mjs`
- Modify: `scripts/vendor.mjs`
- Test: `tests/vendor.test.mjs` (new)
- Docs: `docs/provenance.md` (one entry per art file), `docs/running-and-testing.md` (what `npm run vendor` now fetches)

**Interfaces:**
- **Produces (`scripts/vendorLib.mjs`):**
  - `ADDONS: string[]` = `['loaders/HDRLoader.js', 'postprocessing/EffectComposer.js', 'postprocessing/RenderPass.js', 'postprocessing/UnrealBloomPass.js', 'postprocessing/OutputPass.js', 'postprocessing/SMAAPass.js', 'postprocessing/FXAAPass.js', 'postprocessing/ShaderPass.js']`
  - `relativeImports(code: string): string[]` lists the `from './x.js'` and `from '../y/z.js'` specifiers.
  - `rewriteThreeImport(code: string, threeRel: string): string` replaces `from 'three'` (single or double quotes) with `from '<threeRel>'`.
  - `addonClosure(readFile: (rel) => string, entries: string[]): string[]` returns every add-on file reachable through relative imports, as paths relative to `examples/jsm`.
  - `ART: { file, url, sha256, bytes, page }[]` is the pinned list.
  - `MANIFEST` is the object written to `vendor/assets/manifest.json`:
    `{ version: 1, skies: { day: 'sky-day-2k.hdr', sunset: 'sky-sunset-2k.hdr' }, materials: { asphalt|grass|pavement|plaster|brick|roof: { map, normal, rough, metres } } }`
    `metres` is the real-world size of one texture tile.
- **Produces (on disk):**
  - `vendor/three/addons/<same relative path>`, with `three` rewritten to the right number of `../` steps up to `vendor/three/three.module.js`;
  - `vendor/assets/*`;
  - `vendor/assets/manifest.json`.
- **If the art fails:** `npm run vendor` prints a warning per art file that fails (download or checksum), **does not write the manifest**, and still exits 0. The hand model failure stays fatal. `HGRC_SKIP_ART=1` skips the art.

- [ ] **Step 1: Write the failing tests** (`tests/vendor.test.mjs`)

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ADDONS, relativeImports, rewriteThreeImport, addonClosure, ART } from '../scripts/vendorLib.mjs';
const jsm = new URL('../node_modules/three/examples/jsm/', import.meta.url);
const read = (rel) => readFileSync(new URL(rel, jsm), 'utf8');

test('rewriteThreeImport only touches the bare three import', () => {
  assert.equal(rewriteThreeImport(`import { A } from 'three';\nimport { B } from './B.js';`, '../../three.module.js'), `import { A } from '../../three.module.js';\nimport { B } from './B.js';`);
  assert.equal(rewriteThreeImport(`} from "three";`, '../x.js'), `} from "../x.js";`);
  assert.equal(rewriteThreeImport(`from 'three/addons/x.js'`, '../x.js'), `from 'three/addons/x.js'`);
});
test('the add-on closure is complete and imports nothing but three and relative files', () => {
  const files = addonClosure(read, ADDONS);
  for (const f of ['shaders/CopyShader.js', 'shaders/LuminosityHighPassShader.js', 'shaders/OutputShader.js', 'shaders/SMAAShader.js', 'shaders/FXAAShader.js', 'postprocessing/Pass.js', 'postprocessing/MaskPass.js']) assert.ok(files.includes(f), f);
  for (const f of files) {
    const bare = [...read(f).matchAll(/from\s+['"]([^'".][^'"]*)['"]/g)].map((m) => m[1]).filter((s) => s !== 'three');
    assert.deepEqual(bare, [], f);
  }
});
test('every art file is pinned, CC0 and within the 40 MB budget', () => {
  assert.ok(ART.length >= 14);
  for (const a of ART) {
    assert.match(a.sha256, /^[0-9a-f]{64}$/, a.file);
    assert.match(a.url, /^https:\/\/dl\.polyhaven\.org\//, a.file);
    assert.ok(a.page && a.bytes > 0, a.file);
  }
  assert.ok(ART.reduce((s, a) => s + a.bytes, 0) <= 40 * 1024 * 1024);
});
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `node --test tests/vendor.test.mjs`
Expected: FAIL, module not found.

- [ ] **Step 3: Pick the art files, check each link, and pin the hashes**

The source is Poly Haven only. It serves single JPG and HDR files, while ambientCG serves ZIPs, which would need an unzipper.

**Skies:**
- Day: `kloofendal_48d_partly_cloudy_puresky` 2k HDR (known: 5,451,493 B).
- Sunset: the first of `belfast_sunset_puresky`, `qwantani_dusk_2_puresky`, `kloofendal_misty_morning_puresky` that exists.
- HDR links follow `https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/<slug>_2k.hdr`.

**Textures** at 1k JPG, with `diff`, `nor_gl` and `rough` each. Links follow `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/<slug>/<slug>_<map>_1k.jpg`.
- asphalt: `asphalt_02` (known sizes);
- grass: the first that exists of `sparse_grass`, `grass_path_2`, `aerial_grass_rock`;
- pavement: `concrete_pavement`, `patterned_concrete_pavers`, `concrete_floor_02`;
- plaster: `rough_plaster`, `painted_plaster_wall`, `beige_wall_001`;
- brick: `red_brick_03`, `brick_wall_001`, `red_bricks_04`;
- roof: `roof_tiles`, `clay_roof_tiles`, `concrete_floor_worn_001`.

**For each file:**
1. Send one HEAD request to the direct link, to confirm it exists. These are direct file links only, with no site crawling.
2. Have the web-fetch agent read its page, `https://polyhaven.com/a/<slug>`, to confirm CC0.
3. Download the file once and record its SHA-256 and size in `ART`.

Expected total: about 25–30 MB. These are the files the owner approved with the design; no other downloads.

- [ ] **Step 4: Implement `vendorLib.mjs` and the new `vendor.mjs` steps, then run the tests and the vendor script**

Run: `npm test && npm run vendor`
Expected:
- all tests pass;
- vendor prints "addons: N files", one "art … verified" line per file, and "manifest written";
- `vendor/three/addons/postprocessing/UnrealBloomPass.js` contains `from '../../three.module.js'`.

- [ ] **Step 5: Write provenance**

Add one `docs/provenance.md` entry per art file: source page, direct link, licence "CC0 1.0 (Poly Haven)", date 2026-12-27, SHA-256. Then run `npm run docs:check`; expected: all links resolve.

### Task 10: Art loader, sky lighting and photo road; the early performance check

**Files:**
- Create: `src/render/art.js`
- Modify: `src/render/view3d.js`
  - the constructor (lines 24–45), `#build()` (54–163), `dispose()`;
  - expose `artLoaded` and `quality`.
- Modify: `src/game/session.js`, `start()` (lines 50–66). Load the art before creating `View3D`, and pass it in.
- Modify: `src/game/app.js`. Fill `#gfx-note` when the art is missing.
- Test: `scripts/smoke.mjs`

**Interfaces:**
- **Produces:**
  - `loadArt({ sky: 'day' | 'sunset' }): Promise<Art | null>`
    - Fetches `vendor/assets/manifest.json`, then loads the sky with `HDRLoader` (from `vendor/three/addons/loaders/HDRLoader.js`) and every material's three maps with `THREE.TextureLoader`.
    - If any part fails, it returns `null` and logs one `console.warn('HGRC art missing: …')`.
    - Results are cached per sky in a module-level `Map`, so the menu can preload them.
    - `Art = { sky: THREE.DataTexture (equirect), materials: { [name]: { map, normalMap, roughnessMap, metres } } }`.
  - `artAvailable(): Promise<boolean>`: true when the manifest loads.
  - `new View3D(canvas, { world, track }, { quality, ar, art = null, sky = 'day', speedFx = true })`
    - When `art` is set and `quality !== 'low'`:
      - the scene uses PMREM from `art.sky` as `scene.environment`;
      - `scene.background = art.sky`, with equirect mapping (not in AR);
      - the fog colour is the sky's horizon colour (a fixed colour per sky is acceptable);
      - the road is `MeshStandardMaterial` with `art.materials.asphalt`, world-space UVs at `metres × 10` units per tile;
      - the hemisphere light is reduced so the environment light dominates.
    - `view.artLoaded: boolean`.
  - `View3D` never disposes `art` textures. They belong to the cache: textures can be uploaded again to a new renderer.

- [ ] **Step 1: Write the failing smoke cases**

```js
await test('3D: Medium race loads the art from this server only and uses it', async () => {
  // set #opt-quality medium, #opt-renderer 3d; start keyboard race on city-circuit; wait racing
  const r = await page.eval(`({ art: window.__hgrc.session.view.artLoaded, env: !!window.__hgrc.session.view.scene.environment })`);
  const art = page.requests.filter((u) => u.includes('/vendor/assets/'));
  expect(r.art && r.env && art.length >= 14 && page.requests.every((u) => u.startsWith(BASE) || u.startsWith('data:') || u.startsWith('blob:')), 'art', { r, art: art.length });
});
await test('3D: with every art file blocked the race uses the code-made look, no errors', async () => {
  await page.send('Network.setBlockedURLs', { urls: ['*vendor/assets/*'] });
  /* fresh page load, start a Medium race, wait racing */
  expect(!(await page.eval('window.__hgrc.session.view.artLoaded')) && !newExceptions.length, 'fallback', {});
  /* finally: setBlockedURLs { urls: [] } */
});
await test('3D: with one art file blocked the race falls back as a whole', async () => { /* block '*asphalt_02_nor_gl*' only; same expectations: artLoaded false, scene.environment null, no exceptions */ });
await test('3D: rendering does not change the race state', async () => {
  // during a Medium race: pause, snapshot, render 30 times, snapshot again
  const same = await page.eval(`(() => { const s = window.__hgrc.session; s.pause(true); const a = JSON.stringify(s.race.snapshot()); for (let i = 0; i < 30; i++) s.view.render(s.race, s.players.map((p, k) => ({ carId: p.carId, rect: s.rects[k] })), 1, 1/60); const b = JSON.stringify(s.race.snapshot()); s.pause(false); return a === b; })()`);
  expect(same, 'renderer wrote to the race', {});
});
```

`newExceptions` means the page exceptions recorded since the case started, as in the existing cases.

- [ ] **Step 2: Run the cases and confirm they fail**

Run: `ONLY=menu,3D: node scripts/smoke.mjs`
Expected: the first three FAIL (`artLoaded` undefined). The read-only case should already PASS against today's renderer, which confirms the test itself.

- [ ] **Step 3: Implement `art.js` and the View3D changes, then wire up `session.start()`**

- **When the art loads:** if `settings.renderer === '3d'` and the effective quality isn't low, `session.start()` runs `const art = await loadArt({ sky: settings.sky })` before `new View3D`.
- **`#gfx-note`:** `openSetup()` calls `artAvailable()`. When it is false, the note reads "Photo graphics files are missing: run `npm run vendor`. Using the simple look."

- [ ] **Step 4: Run the smoke and confirm it passes**

Run: `npm run smoke`
Expected: all cases pass, including the four new 3D cases.

- [ ] **Step 5: Early performance check (the gate)**

Run: `node scripts/perf.mjs --levels medium --map city-circuit --ai 5 --seconds 20 --out docs/evidence/2026-12-27-perf-prototype.json`
Expected: Medium fps and tracker fps are recorded next to the baseline.

**If Medium is below 45 fps or tracking is more than 10% below the baseline:** also measure Medium with shadows off and pixel ratio 0.94, which is what Auto's steps 1 and 4 would give. Pass `?perfStep=4` to force the step; that hook is added in Task 13, so if it isn't there yet, use a temporary local flag and remove it afterwards.

**If even that misses the targets, STOP:** report the numbers to the owner before Task 11 (design section 6).

Record the result in `docs/running-and-testing.md`.

### Task 11: Surfaces: grass, pavements, kerbs, buildings, trees

**Files:**
- Create: `src/render/scenery.js`. It takes over `#buildings()`, `#trees()` and the ground and road parts of `#build()` from view3d.js.
- Create: `src/render/sceneryGeometry.js`, with pure functions and no three.js import, so they can be unit-tested.
- Modify: `src/render/view3d.js` (calls into scenery)
- Test: `tests/render.test.mjs` (new)

**Interfaces:**
- **Produces (`sceneryGeometry.js`, pure):**
  - `kerbSpans(samples: {x,y,tx,ty,curv,s}[], closed: boolean, { minCurv = 1/900, minLength = 60 } = {}): { from: number, to: number, side: -1|1 }[]`
    - Index ranges of samples where `|curv| ≥ minCurv` for at least `minLength` units.
    - `side` is the inside of the corner (`-sign(curv)`).
  - `windowGrid(len: number, height: number, { floorH = 30, bayW = 40, margin = 8 } = {}): { u0, u1, v0, v1 }[]`
    - Window rectangles in wall units, one per bay per floor.
    - `bays = max(0, floor((len − 2·margin) / bayW))` and `floors = floor(height / floorH)`.
    - Bay `i`: `u0 = margin + i·bayW + 8`, `u1 = u0 + bayW − 16`.
    - Floor `f`: `v0 = f·floorH + 12`, `v1 = f·floorH + floorH − 4`.
- **Produces (`scenery.js`):**
  - `buildScenery(scene, { world, track, bounds }, { q, art, ar, rngSeed = 7 }): { litWindows: THREE.Mesh | null, dispose(): void }`. `View3D` keeps the result as `this.scenery`.
- **What it builds:**
  - **Ground:** the grass photo, with a large-scale tint from a low-frequency noise canvas multiplied in, so the repeat doesn't show. In AR there is no ground.
  - **Pavements:** only when `world.buildings.length > 0`, and not in AR. Each envelope widened by 60 units (3 m a side) is drawn just under the road, in the concrete material. The kerb is the 4-unit-high edge band.
  - **Kerbs:** only when `world.buildings.length === 0 && track.closed`. A red-and-white striped strip, 14 units wide, on the inside edge of each `kerbSpans` range.
  - **Buildings:** the walls use the plaster or brick photo material (chosen per building by rng), with per-building tint through vertex colours. Windows from `windowGrid` are merged into one dark-glass mesh (`MeshStandardMaterial`, roughness 0.05, metalness 0.9, reflecting the environment). About 25% of the windows, chosen by rng, are in a second mesh, `litWindows`, emissive warm white and `visible = false` (Task 16 switches it on). The roofs use the roof material.
  - **Trees:** today's instanced trees, plus 3 crown shapes (icosahedron, stretched cone, two-blob cluster), within `q.treeLimit`.
- **Fallback:** without `art`, every builder uses today's canvas textures, so Low looks as it does today.

- [ ] **Step 1: Write the failing tests** (`tests/render.test.mjs`)

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadMap } from '../src/maps/format.js';
import { Track } from '../src/maps/track.js';
import { kerbSpans, windowGrid } from '../src/render/sceneryGeometry.js';
const trackOf = (f) => { const l = loadMap(JSON.parse(readFileSync(new URL('../maps/' + f, import.meta.url), 'utf8')), { generateDecor: false }); return new Track(l.graph, l.trackSpec, l.params); };

test('kerbs: the oval gets kerbs on its two bends only, on the inside', () => {
  const t = trackOf('oval-raceway.json');
  const spans = kerbSpans(t.samples, t.closed);
  assert.equal(spans.length, 2);
  for (const s of spans) {
    const mid = t.samples[Math.floor((s.from + s.to) / 2)];
    assert.ok(Math.abs(mid.curv) >= 1 / 900);
    assert.equal(s.side, -Math.sign(mid.curv));
  }
});
test('windows: one per bay per floor, inside the wall, none in the ground-floor margin', () => {
  const w = windowGrid(200, 90);
  assert.equal(w.length, 4 * 3); // 4 bays in (200 - 16) / 40, 3 floors in 90 / 30
  for (const r of w) assert.ok(r.u0 >= 8 && r.u1 <= 192 && r.v0 >= 12 && r.v1 <= 90 && r.u1 > r.u0 && r.v1 > r.v0);
  assert.deepEqual(windowGrid(10, 90), []);
});
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `node --test tests/render.test.mjs`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `sceneryGeometry.js`, then `scenery.js`, and move the old code over**

- [ ] **Step 4: Run all the checks and confirm they pass**

Run: `npm test && npm run smoke`
Expected: all pass. The 3D cases still find `artLoaded`, and the Low and AR cases have no exceptions.

- [ ] **Step 5: Screenshots**

Take screenshots at Medium of City Circuit (pavements and windows), Oval (kerbs) and the same views at Low. Save them to `docs/evidence/2026-12-27-3d/`, look at each, and fix anything that looks wrong: stretching, z-fighting, tiling.

### Task 12: Original cars

**Files:**
- Create: `src/render/cars.js`. It takes over `makeCarModel` from view3d.js (lines 547–599).
- Modify: `src/render/view3d.js`. `#carMesh(car)` passes a style and the detail level.
- Test: `scripts/smoke.mjs`

**Interfaces:**
- **Produces:**
  - `CAR_STYLES = ['coupe', 'hatch', 'gt']`
  - `carStyleFor(index: number): string`, which is `CAR_STYLES[index % 3]`. The index is the car's position in `race.cars`.
  - `makeCarModel(color: string, { style = 'coupe', ghost = false, detail = 'full' } = {}): THREE.Group`
    - It keeps today's `userData` contract exactly: `{ wheels: Mesh[4], front: Group[2], flame: Mesh, shield: Mesh, brake: { material }, fade }`. `View3D.render()` uses it unchanged.
- **Body:**
  - an `ExtrudeGeometry` of a side profile per style (`PROFILES[style]`: a list of [z, y] points), extruded across the width with a bevel;
  - a separate glasshouse in dark glass (roughness 0.05, metalness 0.9).
- **Paint:**
  - `detail: 'full'`: `MeshPhysicalMaterial({ color, metalness: 0.6, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 })`;
  - `detail: 'low'`: `MeshStandardMaterial`, with fewer curve segments.
- **Wheels:** tyre and rim, as two cylinders with 8 rim spokes as a merged geometry.
- **Lights:** the headlights are emissive and the tail lights are emissive red, as today.
- **Size:** the body fits `CAR.length × CAR.width` (50 × 30) within ±10%.
- **No badges, no grille patterns that copy a real brand.**

- [ ] **Step 1: Write the failing smoke case**

```js
await test('3D: every car style builds at the physics size with the renderer contract', async () => {
  const r = await page.eval(`(async () => {
    const THREE = await import('/vendor/three/three.module.js'); const m = await import('/src/render/cars.js');
    return m.CAR_STYLES.flatMap((style) => ['full', 'low'].map((detail) => { const g = m.makeCarModel('#e8402a', { style, detail }); const b = new THREE.Box3().setFromObject(g.children[0]); const s = b.getSize(new THREE.Vector3()); const u = g.userData;
      return { style, detail, l: s.z, w: s.x, ok: u.wheels.length === 4 && u.front.length === 2 && !!u.flame && !!u.shield && !!u.brake.material }; }));
  })()`);
  expect(r.every((c) => c.ok && Math.abs(c.l - 50) <= 5 && Math.abs(c.w - 30) <= 3), 'car styles', r);
});
```

`g.children[0]` must be the body mesh: the plan fixes it as the first child.

- [ ] **Step 2: Run the case and confirm it fails**

Run: `ONLY=menu,car style node scripts/smoke.mjs`
Expected: FAIL, `/src/render/cars.js` not found.

- [ ] **Step 3: Implement `cars.js`; `View3D` uses `carStyleFor(race.cars.indexOf(car))` and `detail = q === low ? 'low' : 'full'`**

- [ ] **Step 4: Run the smoke and confirm it passes**

Run: `npm run smoke`
Expected: all cases pass. The ghost, shield and flash cases still pass.

- [ ] **Step 5: Screenshots**

Save a close-up of each style at Medium (a camera placed by `page.eval`) to `docs/evidence/2026-12-27-3d/cars-*.png`, and check that none of them reads as a real brand.

### Task 13: Quality levels and Auto's ladder

**Files:**
- Create: `src/render/autoQuality.js` (pure, no DOM)
- Modify: `src/render/view3d.js`. `QUALITY` gains `auto`, and a new `applyStep(step)` method.
- Modify: `src/game/session.js`. Feed frame times and handle step changes.
- Modify: `src/game/app.js`. The notice text, plus a `?perfStep=N` URL hook that forces a step, for `perf.mjs` only.
- Test: `tests/quality.test.mjs` (new)
- Docs: `docs/current/rendering-and-audio.md` (the quality table and Auto), `docs/player-guide.md`

**Interfaces:**
- **Produces:**
  - `LADDER` = `['full', 'lower-resolution', 'no-speed-effect', 'no-bloom', 'no-shadows', 'low']`. The index is the step, 0–5.
  - `stepSettings(step: number): { pixelScale: number, speedFx: boolean, bloom: boolean, shadows: boolean, low: boolean }`
    - step 0: `{1, true, true, true, false}`
    - step 1: `pixelScale 0.75`
    - step 2: also `speedFx: false`
    - step 3: also `bloom: false`
    - step 4: also `shadows: false`
    - step 5: `low: true`
  - `class AutoQuality { constructor({ step = 0, windowMs = 3000, limitMs = 22, maxStep = 5 } = {}); get step(): number; sample(frameMs: number, racing: boolean): number | null }`
    - It returns the new step when it steps, otherwise `null`.
    - Not racing: the window resets and the sample is ignored.
    - `frameMs > 250` (a tab switch or a hitch) is ignored.
    - When the window reaches `windowMs` of summed frame time: if the mean frame is above `limitMs`, step +1 (capped at `maxStep`); then reset.
    - It never steps up in quality.
  - `View3D.applyStep(step: number): void`
    - Applies steps 1–4 live: pixel ratio × `pixelScale` then resize, effects toggles (Task 15 wires them), and shadows off (the sun stops casting, `renderer.shadowMap.enabled = false`, and every material gets `needsUpdate`).
    - Step 5 is not applied live.
  - **Session:** when `settings.quality === 'auto'`:
    - `const auto = new AutoQuality({ step: settings.autoStep ?? (matchMedia('(pointer: coarse)').matches ? 5 : 0) })`;
    - the View3D quality is `auto.step >= 5 ? 'low' : 'medium'`, followed by `view.applyStep(auto.step)`;
    - each frame: `const n = auto.sample(dt * 1000, race.phase === 'racing' && !paused)`;
    - when `n !== null`: if `n < 5`, `view.applyStep(n)`. Then `settings.autoStep = n`, `saveSettings(settings)`, and `onNotice(n < 5 ? 'Graphics lowered for smoother play' : 'Graphics will use Low from the next race')`.

- [ ] **Step 1: Write the failing tests** (`tests/quality.test.mjs`)

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AutoQuality, stepSettings, LADDER } from '../src/render/autoQuality.js';
const run = (aq, ms, seconds, racing = true) => { const out = []; for (let t = 0; t < seconds * 1000; t += ms) { const n = aq.sample(ms, racing); if (n !== null) out.push(n); } return out; };

test('steady 60 fps never steps down', () => assert.deepEqual(run(new AutoQuality(), 16.7, 30), []));
test('slow frames step down once per 3-second window, in ladder order, never past Low', () => {
  const aq = new AutoQuality();
  assert.deepEqual(run(aq, 30, 3.01), [1]);
  assert.deepEqual(run(aq, 30, 3.01), [2]);
  assert.deepEqual(run(aq, 30, 30), [3, 4, 5]);
  assert.equal(aq.step, 5);
});
test('frames outside racing, and hitches over 250 ms, are ignored', () => {
  const aq = new AutoQuality();
  assert.deepEqual(run(aq, 40, 10, false), []);
  assert.deepEqual(run(aq, 300, 10), []);
});
test('a saved step is the starting point and quality never steps back up', () => {
  const aq = new AutoQuality({ step: 3 });
  assert.deepEqual(run(aq, 10, 30), []);
  assert.equal(aq.step, 3);
});
test('ladder settings drop effects before realism', () => {
  assert.equal(LADDER.length, 6);
  assert.deepEqual(stepSettings(0), { pixelScale: 1, speedFx: true, bloom: true, shadows: true, low: false });
  assert.deepEqual(stepSettings(4), { pixelScale: 0.75, speedFx: false, bloom: false, shadows: false, low: false });
  assert.equal(stepSettings(5).low, true);
});
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `node --test tests/quality.test.mjs`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `autoQuality.js`, `applyStep`, the session wiring and the `?perfStep` hook**

- [ ] **Step 4: Run the tests and the smoke, and confirm they pass**

Run: `npm test && npm run smoke`
Expected: all pass. Under SwiftShader the smoke races are slow, so Auto will step down there. That is expected, and no existing case depends on the level. Add a check to an existing 3D case that `settings.autoStep` is a number after 10 s of racing when the quality is auto.

- [ ] **Step 5: Update the docs**

### Task 14: The menu's 3D scene

**Files:**
- Create: `src/game/raceSetup.js`. Move `AI_NAMES`, `AI_COLORS`, `aiEntrants(count, settings)` and `buildRace(data, entrants, { laps, items, seed })` there from app.js (lines 21–23 and 391–413). app.js imports them.
- Create: `src/game/attract.js`
- Modify: `src/render/view3d.js`. `#camera()` supports orbit views.
- Modify: `src/game/app.js`, `show()` (lines 58–63). Start or stop the scene.
- Test: `scripts/smoke.mjs`

**Interfaces:**
- **Produces:**
  - `startAttract(canvas: HTMLCanvasElement, { data: object, quality: 'low'|'medium'|'high', art: Art|null, still: boolean }): { stop(): void }`
    - It builds a 6-AI race (difficulty 'mixed', `items: false`, seed 1234) on `data` and skips the countdown by stepping the simulation 4 s at once.
    - It runs at most 60 simulation steps per second with `requestAnimationFrame`.
    - It renders with `new View3D(canvas, …, { quality, art, speedFx: false })` and one view `{ carId: leader.id, rect: full canvas, orbit: true }`.
    - When the race finishes, it builds a new race with seed + 1.
    - `still: true` draws one frame and stops the loop.
    - `stop()` cancels the loop and calls `view.dispose()`, which forces context loss.
  - **Debug counter:** `window.__hgrcAttract = { frames: number, running: boolean }`, updated by `attract.js`.
  - **View option:** `{ orbit: true }`. The camera circles the given car at radius 260 and height 90, at `angle = performance.now() / 1000 × 0.12`, looking at the car.
- **app.js wiring:**
  - `show(id)`: when `id === 'menu'` and the scene isn't running, call `startMenuScene()`. Otherwise call `stopMenuScene()`.
  - `startMenuScene()` returns at once in these cases: `settings.renderer !== '3d'`, `!webglAvailable()`, or a session is running.
    - Otherwise it loads `oval-raceway` with `mapData`.
    - The quality is `auto` → the saved step (5 → low, else medium), otherwise the chosen one.
    - It runs `loadArt` unless the quality is low.
    - `still` is `matchMedia('(prefers-reduced-motion: reduce)').matches`.
  - **Start-up:** `loadMapIndex().then(...)` starts the scene once the maps arrive, if the menu is showing.

- [ ] **Step 1: Write the failing smoke cases** (Review Focus #2 included)

```js
await test('menu: 3D scene runs on the menu and stops when leaving it', async () => {
  await page.goto(BASE + '/');
  await page.waitFor('window.__hgrcAttract && window.__hgrcAttract.frames > 5', 30000, 'menu scene frames');
  await page.click('[data-mode=ai]');
  await sleep(300);
  const a = await page.eval('window.__hgrcAttract.frames'); await sleep(1000); const b = await page.eval('window.__hgrcAttract.frames');
  expect(a === b && !(await page.eval('window.__hgrcAttract.running')), 'scene kept drawing after leaving the menu', { a, b });
  await page.click('[data-go=menu]');
  await page.waitFor('window.__hgrcAttract.running && window.__hgrcAttract.frames > ' + b, 10000, 'scene restarts');
});
await test('menu: 20 round trips to set-up leak no WebGL contexts', async () => {
  const before = page.console.length;
  for (let i = 0; i < 20; i++) { await page.click('[data-mode=ai]'); await sleep(150); await page.click('[data-go=menu]'); await sleep(250); }
  const warn = page.console.slice(before).filter((c) => /too many active webgl contexts|context lost/i.test(c.text));
  expect(!warn.length && !page.exceptions.length, 'WebGL contexts', warn);
});
```

The "no exceptions" check means none since the case started.

- [ ] **Step 2: Run the cases and confirm they fail**

Run: `ONLY=menu node scripts/smoke.mjs`
Expected: FAIL, `window.__hgrcAttract` is undefined.

- [ ] **Step 3: Implement `raceSetup.js` (a pure move), `attract.js`, the orbit camera and the `show()` wiring**

- [ ] **Step 4: Run all the checks and confirm they pass**

Run: `npm test && npm run smoke`
Expected: all pass. The existing early-click case also passes: the scene must not block clicks, because `.menu-bg` has `pointer-events: none`.

- [ ] **Step 5: Screenshot and phase wrap-up**

Save a screenshot of the menu with the scene to `docs/evidence/2026-12-27-screens/menu-3d.png`.

Update the docs:
- `docs/current/architecture.md`: new modules and line counts;
- `docs/current/rendering-and-audio.md`;
- `docs/running-and-testing.md`;
- a JOURNEY entry.

Then send the owner a progress note with screenshots.

---

## Phase 4: 3D, part 2

### Task 15: Effects: bloom, speed effect and anti-aliasing

**Files:**
- Create: `src/render/effects.js`
- Modify: `src/render/view3d.js`. `render()` (lines 285–310) goes through the effects when they are present; `resize()` and `dispose()` change too.
- Test: `scripts/smoke.mjs`

**Interfaces:**
- **Produces:**
  - `createEffects(renderer: THREE.WebGLRenderer, { bloom: boolean, speed: boolean, aa: 'fxaa' | 'smaa' | null }): Effects`
  - `Effects`:
    - `render(scene, views: { camera, rect }[]): void`. A custom `MultiViewRenderPass` draws every view with scissor into the composer's read buffer. Then come the bloom pass, the speed pass, the output pass and the AA pass.
    - `setSize(w, h, pixelRatio): void`
    - `setSpeed(amount: 0..1): void`
    - `setEnabled({ bloom?: boolean, speed?: boolean }): void`
    - `passes: string[]`, the names of the enabled passes, for the tests
    - `size(): { w: number, h: number }`, the composer's render-target size, for the tests
    - `dispose(): void`
  - **Bloom:** `UnrealBloomPass` at half resolution. Starting values: strength 0.35, radius 0.4, threshold 0.85.
  - **Speed:** a `ShaderPass` with uniform `amount`. It does a radial blur of 8 taps toward the centre, weighted by distance from the centre, plus light streaks in the outer 30%. At `amount = 0` it must pass the image through unchanged.
- **The speed-effects setting:** the session resolves it before creating `View3D`: `speedFx = settings.speedFx === 'on' || (settings.speedFx == null && !matchMedia('(prefers-reduced-motion: reduce)').matches)`.
- **The `amount` feed:** the player car's `max(0, (|speed| / CAR.maxSpeed − 0.5) × 2)`, × 1.5 while `boostT > 0`, clamped to 1.
- **Output:** `OutputPass` does the tone mapping and the colour space, so the renderer's own `toneMapping` goes to `NoToneMapping` while the effects are on.
- **When the effects are created:**
  - Medium and High, unless `ar`.
  - In AR, no effects: render directly as today, to keep the transparent background.
  - Split screen (`views.length > 1`): speed off.
  - `speedFx === false` (the setting, or reduced motion): speed off.
  - AA: FXAA on Medium, SMAA on High.
- **Resize:** the effects follow the canvas size and pixel ratio on every `resize()` (Review Focus #1).

- [ ] **Step 1: Write the failing smoke cases**

```js
await test('3D effects: Medium has bloom, speed and FXAA; split screen and AR have no speed effect', async () => {
  /* Medium single race: */ const p = await page.eval('window.__hgrc.session.view.effects?.passes');
  expect(p && p.includes('bloom') && p.includes('speed') && p.includes('fxaa'), 'medium passes', p);
  /* split-screen Medium race: passes exclude 'speed'; AR race (existing AR case): view.effects == null */
});
await test('3D effects: resizing mid-race keeps the effects the size of the canvas', async () => {
  // Medium race running
  for (const [w, h, dpr] of [[1000, 700, 1], [1280, 720, 1.5], [800, 600, 1]]) {
    await page.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: false });
    await sleep(400);
    const r = await page.eval(`(() => { const v = window.__hgrc.session.view; const s = v.effects.size(); const c = v.renderer.domElement; return { s, cw: c.width, ch: c.height }; })()`);
    expect(r.s.w === r.cw && r.s.h === r.ch, 'effects size', r);
  }
  /* restore 1280x720 dpr 1; no new exceptions */
});
```

- [ ] **Step 2: Run the cases and confirm they fail**

Run: `ONLY=menu,3D effects node scripts/smoke.mjs`
Expected: FAIL, `effects` is undefined.

- [ ] **Step 3: Implement `effects.js` and the View3D wiring**

`applyStep()` calls `effects.setEnabled` for steps 2–3.

- [ ] **Step 4: Run all the checks and confirm they pass**

Run: `npm test && npm run smoke`
Expected: all pass, including AR (transparent) and split screen.

- [ ] **Step 5: Screenshots**

Save a straight at full speed, with and without the speed effect, at Medium.

### Task 16: Sunset sky and lit windows

**Files:**
- Modify: `src/render/view3d.js`, `src/render/scenery.js`, `src/render/cars.js` (the headlight intensity)
- Test: `scripts/smoke.mjs`

**Interfaces:**
- **Consumes:** `loadArt({ sky: 'sunset' })` (Task 10), `buildScenery(...).litWindows` (Task 11).
- **Produces:** `View3D` option `sky: 'day' | 'sunset'`. With sunset:
  - the sun gets colour `0xffb070`, intensity × 0.7, and an elevation of about 12°, with its direction picked to match the bright part of the HDRI (a fixed vector per sky in the `manifest` is fine);
  - `litWindows.visible = true`;
  - the car headlights get `emissiveIntensity` 3;
  - the exposure is 0.9.
- **Sky choice:** the session passes `settings.sky`. The menu scene always uses day.

- [ ] **Step 1: Write the failing smoke case**

```js
await test('3D: sunset loads the sunset sky and lights the windows', async () => {
  /* set #opt-sky sunset, Medium, City Circuit, start, wait racing */
  const r = await page.eval(`(() => { const v = window.__hgrc.session.view; return { sky: v.sky, lit: !!v.scenery.litWindows?.visible }; })()`);
  expect(r.sky === 'sunset' && r.lit && page.requests.some((u) => u.includes('sky-sunset')), 'sunset', r);
  /* set #opt-sky back to day */
});
```

- [ ] **Step 2: Run the case and confirm it fails**

Run: `ONLY=menu,sunset node scripts/smoke.mjs`
Expected: FAIL, `v.sky` is undefined.

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run the smoke and confirm it passes**

Run: `npm run smoke`
Expected: all cases pass.

- [ ] **Step 5: Screenshots**

Save City Circuit at sunset and Oval at sunset.

### Task 17: High-only extras: skid marks and sparks (optional)

Drop this task if Task 18's measurements show High hurting anything other than High itself. It doesn't affect Medium or the targets.

**Files:**
- Create: `src/render/fx.js`
- Modify: `src/render/view3d.js` (calls it on High)
- Modify: `src/game/session.js`. The `race.drainEvents()` handling forwards `{ type: 'hit', id, strength }` events to `view.onRaceEvent?.(e)`.
- Test: `scripts/smoke.mjs`

**Interfaces:**
- **Produces:**
  - `createSkids(scene, { max = 400 }): { update(cars, dt): void, dispose(): void }`
    - It adds a dark quad pair under the rear wheels when a car's `|steer| > 0.6 && |speed| > 250`.
    - It is a ring buffer in one `InstancedMesh`, and the marks fade over 6 s.
  - `createSparks(scene): { burst(x: number, y: number, strength: number): void, update(dt): void, dispose(): void }`
    - It is a `THREE.Points` pool of 256, using an additive orange material that blooms.
  - `View3D.onRaceEvent(e)`: on `hit` it calls `sparks.burst` at the car's position.

- [ ] **Step 1: Write the failing smoke case**

On High, drive a keyboard car into the wall (hold ArrowUp and ArrowLeft for 3 s on the Oval). Then check `view.fx.sparksActive() > 0` at some point, or `view.fx.skidCount() > 0`, and that there are no exceptions.

- [ ] **Step 2: Run it and confirm it fails** (no `view.fx`)

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run the smoke and confirm it passes**

### Task 18: Final measurements, screenshots, docs and hand-over

**Files:**
- Create: `docs/evidence/2026-12-27-perf-final.json`; screenshots in `docs/evidence/2026-12-27-3d/` and `docs/evidence/2026-12-27-screens/`; the smoke report `docs/evidence/<date>-smoke.json` (via `--evidence`)
- Modify:
  - `docs/current/rendering-and-audio.md`, `docs/current/architecture.md`, `docs/current/maps-and-editor.md`, `docs/current/controls.md`;
  - `docs/running-and-testing.md`, `docs/player-guide.md`, `docs/provenance.md`;
  - `docs/decisions.md`: D-009 status "built" with the date, and P-021 replaced;
  - `docs/known-issues.md`: KI-50 closed, plus any new issues;
  - `docs/JOURNEY.md`;
  - `docs/blueprint/realistic-graphics.md`: a status line saying which parts are now built.

- [ ] **Step 1: Run the performance harness on all levels, with Auto**

Run: `node scripts/perf.mjs --levels low,medium,high,auto --map city-circuit --ai 5 --seconds 30 --out docs/evidence/2026-12-27-perf-final.json`

Expected:
- Low ≥ baseline Low;
- Medium (or the Auto step) ≥ 45 fps;
- tracker fps within 10% of the baseline;
- Auto settles at step ≤ 4.

If not, try the levers in this order: lower bloom resolution, cheaper speed shader taps, a lower `treeLimit` and window count on Medium. Re-measure after each. If the targets still miss, report to the owner with the numbers (design section 6).

- [ ] **Step 2: Measure the first-race start**

Time from clicking Start to the race view's first frame, with and without the art cached. Compare with today: from the smoke log, the baseline is today's time on the same machine.

Expected: ≤ +1 s once the menu has preloaded.

- [ ] **Step 3: Run the full test suites with evidence**

Run: `npm test && node scripts/smoke.mjs --evidence && npm run docs:check`
Expected:
- all unit tests pass;
- every smoke case passes, with no exceptions and no requests to other hosts;
- all links resolve.

- [ ] **Step 4: Update the docs listed above**

Each change gets an evidence tag. In the JOURNEY, quote only what happened, with the evidence files.

- [ ] **Step 5: Hand over to the owner**

Send screenshots of every screen and of a race at each level, plus the measured numbers, and ask the owner to play-test with hand steering. Ask again about commits.

---

## Spec coverage

| Design section | Task |
|---|---|
| 5.1 wider roads, decor, editor defaults, check that maps still work | 1 |
| 5.2 style, menu | 3 (static), 14 (3D scene) |
| 5.2 set-up cards | 2, 4 |
| 5.2 hand check | 5 |
| 5.2 HUD | 6 |
| 5.2 pause, settings, help, results podium | 7 |
| 5.3.1 art files, fallback, add-ons | 9, 10 |
| 5.3.2 light and sky, Day/Sunset | 10, 16 |
| 5.3.3 surfaces | 11 |
| 5.3.4 cars | 12 |
| 5.3.5 effects, speed-effects setting, AA, High extras | 15, 4 (setting), 17 |
| 5.3.6 quality levels, Auto ladder, AR, split | 13, 15 |
| 5.3.7 code layout (split view3d.js) | 10–15 |
| 6 baseline, gate, targets | 8, 10 (gate), 18 |
| 7 verification | each task; 18 |
| 8 order of work | phases 1–4 |
| 9 records | each task's docs step; 18 |
