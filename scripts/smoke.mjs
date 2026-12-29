// End-to-end smoke test in headless Chrome, driven over the Chrome DevTools Protocol with Node's
// built-in WebSocket (no test framework or browser driver to install).
//
//   npm run smoke                 results and screenshots in .smoke/
//   npm run smoke -- --evidence   also copy them to docs/evidence and docs/screenshots (dated)
//   npm run smoke -- --parts      the same cases in three parts at once (needs about 3 GB of free memory)
//   CHROME=/path/to/chrome npm run smoke
//
// Uses Chrome's fake camera (a test pattern, no real hands), so it checks that hand tracking
// loads and runs, not how well it tracks real hands.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, rmSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CDP, Page, findChrome, sleep } from './cdp.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// --parts runs the cases as three independent parts at the same time (own browser, server, ports and
// folder each) and merges their reports. A part starts where a case needs nothing from the one before it.
const PART_STARTS = ['3D: with every art file blocked', 'time trial records a ghost'];
const PART = process.env.SMOKE_PART ? Number(process.env.SMOKE_PART) : null; // 0, 1 or 2
const OUT = PART === null ? join(ROOT, '.smoke') : join(ROOT, '.smoke', 'part-' + PART);
const EVIDENCE = process.argv.includes('--evidence');
// Local calendar date, so evidence files match the local dates used in docs/JOURNEY.md.
const DATE = new Date().toLocaleDateString('sv-SE');
const PORT = 8765 + 10 * (PART ?? 0);
const CDP_PORT = 9455 + 10 * (PART ?? 0);
const BASE = `http://127.0.0.1:${PORT}`;

const results = [];
let part = 0;
async function test(name, fn) {
  if (PART_STARTS[part] && name.startsWith(PART_STARTS[part])) part++;
  if (PART !== null && part !== PART && name !== 'menu loads with bundled maps') return;
  if (process.env.ONLY && !process.env.ONLY.split(',').some((k) => name.includes(k))) return;
  const t0 = Date.now();
  try {
    const details = await fn();
    results.push({ name, ok: true, ms: Date.now() - t0, details });
    console.log(`PASS ${name}`, details ? JSON.stringify(details) : '');
  } catch (e) {
    results.push({ name, ok: false, ms: Date.now() - t0, error: e.message });
    console.log(`FAIL ${name}: ${e.message}`);
  }
}

/** Runs the three parts at once, then writes one report (and the evidence, with --evidence). */
async function runParts() {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const ids = [0, ...PART_STARTS.map((_, i) => i + 1)];
  const codes = await Promise.all(
    ids.map((id) => new Promise((res) => {
      const p = spawn(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, SMOKE_PART: String(id) }, stdio: ['ignore', 'pipe', 'inherit'] });
      p.stdout.on('data', (d) => process.stdout.write(d));
      p.on('exit', (c) => res(c ?? 1));
    })),
  );
  const reports = ids.map((id) => JSON.parse(readFileSync(join(OUT, 'part-' + id, 'report.json'), 'utf8')));
  // every part loads the menu first; keep that case once
  const tests = reports.flatMap((r, i) => r.tests.filter((t) => i === 0 || !t.ok || t.name !== 'menu loads with bundled maps'));
  const report = {
    ...reports[0],
    parts: ids.length,
    passed: tests.filter((t) => t.ok).length,
    failed: tests.filter((t) => !t.ok).length,
    tests,
    pages: reports.flatMap((r, i) => r.pages.map((p) => ({ ...p, part: i }))),
    requestsOutsideThisServer: [...new Set(reports.flatMap((r) => r.requestsOutsideThisServer))],
    screenshots: reports.flatMap((r) => r.screenshots),
  };
  writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  if (EVIDENCE) {
    writeFileSync(join(ROOT, 'docs/evidence', `${DATE}-smoke.json`), JSON.stringify(report, null, 2) + '\n');
    reports.forEach((r, i) => r.screenshots.forEach((s) => copyFileSync(join(OUT, 'part-' + ids[i], s), join(ROOT, 'docs/screenshots', `${DATE}_${s}`))));
  }
  console.log(`\nAll parts: ${report.passed} passed, ${report.failed} failed. Report: .smoke/report.json`);
  process.exitCode = report.failed || codes.some((c) => c !== 0) ? 1 : 0;
}

async function main() {
  const chromePath = findChrome();
  if (!chromePath) throw new Error('Chrome not found: set the CHROME environment variable.');
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });

  const server = spawn(process.execPath, [join(ROOT, 'server/server.mjs'), '--port', String(PORT), '--host', '127.0.0.1'], { stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((res, rej) => {
    server.stdout.on('data', (d) => String(d).includes('running') && res());
    server.on('exit', (c) => rej(new Error('server exited ' + c)));
    setTimeout(() => rej(new Error('server start timeout')), 10000);
  });

  const chrome = spawn(
    chromePath,
    [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${join(OUT, 'profile')}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--enable-unsafe-swiftshader',
      '--use-angle=swiftshader',
      '--window-size=1280,720',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  let wsUrl;
  for (let i = 0; i < 100 && !wsUrl; i++) {
    try {
      wsUrl = (await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`)).json()).webSocketDebuggerUrl;
    } catch {
      await sleep(150);
    }
  }
  if (!wsUrl) throw new Error('Chrome DevTools endpoint did not start');
  const cdp = await CDP.connect(wsUrl);
  const version = await cdp.send('Browser.getVersion');
  const pages = [];
  const open = async (name) => {
    const p = await Page.open(cdp, name, { outDir: OUT });
    pages.push(p);
    return p;
  };

  const shots = [];
  try {
    const page = await open('main');
    const expect = (ok, what, data) => {
      if (!ok) throw new Error(what + ': ' + JSON.stringify(data));
    };
    await test('menu loads with bundled maps', async () => {
      await page.goto(BASE + '/');
      const n = await page.waitFor('window.__hgrc && window.__hgrc.maps.length', 15000, 'map list');
      shots.push(await page.shot('menu.png'));
      return { maps: n };
    });

    // ---- screens (2026-12-27, visual overhaul plan Task 3) ----
    const SCREENS = ['menu', 'setup', 'calib', 'results', 'settings', 'help'];
    const measureScreens = async (shoot = false) => {
      const out = {};
      await page.click('[data-mode=online]'); // the fullest set-up screen, with the Graphics group open
      await page.eval(`document.getElementById('gfx').open = true; true`);
      for (const id of SCREENS) {
        // settings through its real button, so its fields are filled as a player sees them
        if (id === 'settings') await page.eval(`document.querySelector('#screen-menu [data-go=settings]').click(), true`);
        else if (id !== 'setup') await page.eval(`window.__hgrcShow(${JSON.stringify(id)})`);
        out[id] = await page.eval(`(() => {
          const s = document.getElementById('screen-${id}');
          const W = innerWidth;
          const outside = [...s.querySelectorAll('button, a.button, select, input')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && (b.left < -1 || b.right > W + 1); }).map((e) => e.id || e.textContent.trim().slice(0, 20));
          // a panel that scrolls inside itself is still a screen that does not fit (only the map list may scroll)
          const panel = Math.max(0, ...[...s.querySelectorAll('.panel')].map((p) => p.scrollHeight - p.clientHeight));
          return { over: Math.max(s.scrollHeight - s.clientHeight, panel), wide: s.scrollWidth - s.clientWidth, outside };
        })()`);
        if (shoot && (id === 'settings' || id === 'help')) shots.push(await page.shot(`screen-${id}.png`));
      }
      await page.eval(`document.getElementById('gfx').open = false; window.__hgrcShow('menu')`);
      return out;
    };

    await test('screens: every main-page screen fits 1280x720 without scrolling', async () => {
      const out = await measureScreens(true);
      const bad = Object.entries(out).filter(([, v]) => v.over > 1 || v.wide > 1 || v.outside.length);
      expect(!bad.length, 'screens overflow at 1280x720', out);
      return out;
    });

    await test('screens: nothing overflows sideways on phones (390x844, 844x390)', async () => {
      const res = {};
      try {
        for (const [w, h] of [[390, 844], [844, 390]]) {
          await page.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
          await sleep(200);
          res[`${w}x${h}`] = await measureScreens();
        }
      } finally {
        await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
        await sleep(200);
      }
      const bad = [];
      for (const [size, screens] of Object.entries(res)) for (const [id, v] of Object.entries(screens)) if (v.wide > 1 || v.outside.length) bad.push({ size, id, ...v });
      expect(!bad.length, 'sideways overflow on a phone', bad);
      return Object.fromEntries(Object.entries(res).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([id, x]) => [id, x.over]))]));
    });

    await test('menu: keyboard reaches every mode card and button with a visible focus outline', async () => {
      await page.eval(`window.__hgrcShow('menu'); document.activeElement.blur(); true`);
      const seen = [];
      for (let i = 0; i < 12; i++) {
        await page.key('Tab', 'keyDown');
        await page.key('Tab', 'keyUp');
        seen.push(await page.eval(`(() => { const a = document.activeElement; const cs = getComputedStyle(a); return { t: a.dataset.mode || a.dataset.go || a.getAttribute('href'), outline: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2 }; })()`));
      }
      for (const k of ['ai', 'split', 'online', 'trial', 'settings', 'help', 'editor.html']) expect(seen.some((s) => s.t === k), 'not reachable by Tab: ' + k, seen);
      expect(seen.every((s) => !s.t || s.outline), 'focus outline missing', seen);
      await page.eval(`document.querySelector('[data-mode=ai]').focus(); true`);
      await page.key('Enter', 'keyDown');
      await page.key('Enter', 'keyUp');
      await page.waitFor(`document.querySelector('#screen-setup.active')`, 3000, 'set-up via Enter');
      await page.eval(`window.__hgrcShow('menu')`);
      return { reached: seen.map((s) => s.t).filter(Boolean) };
    });

    await test('menu: choosing a mode before the map list has arrived works', async () => {
      // slow the network so the click lands before maps/index.json does
      await page.send('Network.emulateNetworkConditions', { offline: false, latency: 1500, downloadThroughput: -1, uploadThroughput: -1 });
      const before = page.exceptions.length;
      await page.send('Page.navigate', { url: BASE + '/?early-click' });
      try {
        await page.waitFor(`location.search === '?early-click' && !!window.__hgrc && !!document.querySelector('[data-mode=ai]')`, 30000, 'app started');
        const early = await page.eval(`(() => { const loaded = window.__hgrc.maps.length; document.querySelector('[data-mode=ai]').click(); return { mapsWhenClicked: loaded }; })()`);
        const after = await page.waitFor(`document.querySelector('#screen-setup.active') && document.querySelectorAll('.map-item').length && { maps: document.querySelectorAll('.map-item').length, chosen: document.querySelector('.map-item[aria-checked=true]')?.dataset.id || null, lapsShown: !document.getElementById('row-laps').hidden }`, 30000, 'set-up with maps');
        const errors = page.exceptions.slice(before).map((e) => String(e).split('\n')[0]);
        expect(early.mapsWhenClicked === 0, 'the map list had already arrived: the test did not click early', early);
        expect(!errors.length && after.maps >= 6 && after.chosen, 'early click', { early, after, errors });
        const circuit = await page.eval(`window.__hgrc.maps.find((m) => m.id === ${JSON.stringify(after.chosen)})?.type === 'circuit'`);
        expect(after.lapsShown === circuit, 'laps choice not shown for the chosen circuit', { after, circuit });
        return { ...early, ...after };
      } finally {
        await page.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
        await page.goto(BASE + '/');
        await page.waitFor('window.__hgrc && window.__hgrc.maps.length', 15000, 'map list');
      }
    });

    // plan Task 14: the menu's 3D scene (an AI race behind the menu); Review Focus #2 (WebGL contexts)
    await test('menu: 3D scene runs on the menu and stops when leaving it', async () => {
      await page.goto(BASE + '/');
      await page.waitFor('window.__hgrcAttract && window.__hgrcAttract.frames > 5', 30000, 'menu scene frames');
      await page.click('[data-mode=ai]');
      await sleep(300);
      const a = await page.eval('window.__hgrcAttract.frames');
      await sleep(1000);
      const b = await page.eval('window.__hgrcAttract.frames');
      expect(a === b && !(await page.eval('window.__hgrcAttract.running')), 'scene kept drawing after leaving the menu', { a, b });
      await page.click('[data-go=menu]');
      // the same allowance as the first start: under SwiftShader on a busy PC a restart took over 10 s
      const t0 = Date.now();
      await page.waitFor('window.__hgrcAttract.running && window.__hgrcAttract.frames > ' + b, 30000, 'scene restarts');
      return { a, b, restartMs: Date.now() - t0 };
    });

    await test('menu: 20 round trips to set-up, and 3D races, leak no WebGL contexts', async () => {
      const before = page.console.length;
      const ex0 = page.exceptions.length;
      // Browsers keep about 16 WebGL contexts alive and force-lose the oldest beyond that. Count every
      // context made from here on, and every loss: the game's own releases go through WEBGL_lose_context.
      await page.eval(`(() => {
        const reg = (window.__glReg = []);
        const getContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
          const gl = getContext.call(this, type, ...rest);
          if (gl && /webgl/.test(type) && !reg.some((r) => r.gl === gl)) {
            const r = { gl, byUs: false, lost: false };
            reg.push(r);
            this.addEventListener('webglcontextlost', () => (r.lost = true));
          }
          return gl;
        };
        for (const proto of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
          const getExtension = proto.getExtension;
          proto.getExtension = function (name) {
            const ext = getExtension.call(this, name);
            if (ext && /lose_context/i.test(name) && !ext.__counted) {
              const gl = this;
              const lose = ext.loseContext.bind(ext);
              ext.loseContext = () => {
                const r = reg.find((x) => x.gl === gl);
                if (r) r.byUs = true;
                lose();
              };
              ext.__counted = true;
            }
            return ext;
          };
        }
        window.__hgrc.settings.quality = 'low'; // the code-made look, so each menu scene starts quickly
        return true;
      })()`);
      try {
        for (let i = 0; i < 20; i++) {
          await page.click('[data-mode=ai]');
          await page.waitFor(`document.querySelector('#screen-setup.active')`, 10000, 'setup');
          if (i % 7 === 3) {
            // a short 3D race makes its own context
            await page.click('.map-item[data-id="oval-raceway"]');
            await page.set('#opt-renderer', '3d');
            await page.set('#opt-ai', '1');
            await page.set('#ctl-0', 'keyboard');
            await page.set('#opt-quality', 'low');
            await page.click('#btn-start');
            await page.waitFor(`window.__hgrc.session && window.__hgrc.session.view && window.__hgrc.session.view.kind === '3d' && window.__hgrc.session.frame > 1`, 90000, '3D view drawing');
            await page.click('#btn-pause');
            await page.click('#btn-quit');
            await page.click('[data-mode=ai]');
            await page.waitFor(`document.querySelector('#screen-setup.active')`, 10000, 'setup');
          }
          const frames = await page.eval('window.__hgrcAttract ? window.__hgrcAttract.frames : 0');
          await page.click('[data-go=menu]');
          // wait until this trip's menu scene has drawn, so its context really exists
          await page.waitFor(`window.__hgrcAttract && window.__hgrcAttract.running && window.__hgrcAttract.frames > ${frames}`, 30000, 'menu scene ' + i);
        }
        await sleep(500); // context-lost events arrive asynchronously
        const r = await page.eval(`(() => { const reg = window.__glReg; return { made: reg.length, forced: reg.filter((x) => x.lost && !x.byUs).length, live: reg.filter((x) => !x.lost && !x.gl.isContextLost()).length }; })()`);
        const warn = page.console.slice(before).filter((c) => /too many active webgl contexts|context lost/i.test(c.text));
        const ex = page.exceptions.slice(ex0);
        expect(r.made > 16 && r.forced === 0 && r.live <= 1 && !warn.length && !ex.length, 'WebGL contexts', { ...r, warn, ex });
        return r;
      } finally {
        await page.goto(BASE + '/'); // a fresh page without the counting wrappers
        await page.waitFor('window.__hgrc && window.__hgrc.maps.length', 15000, 'map list');
      }
    });

    // Races default to Low (the code-made look, no photo art): under SwiftShader a race with the
    // photo art draws 1-2 frames a second, so the cases about controls, flows and layout use Low;
    // the art itself is covered by the default-quality 3D case and the '3D:' cases below.
    const startRace = async (p, { renderer, ai = '3', map = 'oval-raceway', control = 'keyboard', mode = 'ai', quality = 'low' }) => {
      await p.click(`[data-mode=${mode}]`);
      await p.waitFor(`document.querySelector('#screen-setup.active') && document.querySelectorAll('.map-item').length`, 10000, 'setup');
      await p.click(`.map-item[data-id="${map}"]`);
      await p.set('#opt-renderer', renderer);
      if (mode !== 'trial') await p.set('#opt-ai', ai);
      await p.set('#ctl-0', control);
      await p.set('#opt-quality', quality);
      await p.click('#btn-start');
    };
    // 3D races: under SwiftShader a Medium race with the photo art draws a frame every 2-3 s, and the countdown
    // moves at most 0.25 s per frame, so GO can take about 50 s; the wait is generous on purpose.
    const GO_3D_MS = 90000;
    const racing = () => page.waitFor(`window.__hgrc.session && window.__hgrc.session.race.phase === 'racing'`, GO_3D_MS, 'GO');
    const quit = async () => {
      await page.click('#btn-pause');
      await page.click('#btn-quit');
    };

    await test('set-up: race speed is on the set-up screen, Medium by default, and Slow slows every car', async () => {
      await page.click('[data-mode=ai]');
      await page.waitFor(`document.querySelector('#screen-setup.active') && document.querySelectorAll('.map-item').length`, 10000, 'setup');
      const def = await page.eval(`(() => { const s = document.getElementById('opt-speed'); return s ? { value: s.value, options: [...s.options].map((o) => o.value + '=' + o.textContent) } : null; })()`);
      expect(def && def.value === 'medium' && def.options.length === 3, 'Race speed choice, Medium by default', def);
      // the owner's screenshot of 2026-12-28: the Race speed box ran over "Laps"; no two options may overlap
      const overlaps = await page.eval(`(() => { const els = [...document.querySelectorAll('.setup-options .opt-grid > label')].filter((l) => !l.hidden && l.offsetWidth); const out = []; const box = (l) => { const r = l.getBoundingClientRect(); const sel = l.querySelector('select'); const s = sel ? sel.getBoundingClientRect() : r; return { left: Math.min(r.left, s.left), right: Math.max(r.right, s.right), top: Math.min(r.top, s.top), bottom: Math.max(r.bottom, s.bottom) }; }; for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { const a = box(els[i]); const b = box(els[j]); if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(els[i].id + ' x ' + els[j].id); } return out; })()`);
      expect(!overlaps.length, 'set-up options do not overlap', overlaps);
      await page.click('.map-item[data-id="oval-raceway"]');
      await page.set('#opt-renderer', '2d');
      await page.set('#opt-ai', '3');
      await page.set('#ctl-0', 'keyboard');
      await page.set('#opt-quality', 'low');
      await page.set('#opt-speed', 'slow');
      await page.eval(`(() => { const c = document.getElementById('opt-items'); c.checked = false; c.dispatchEvent(new Event('change')); return true; })()`); // no boosts
      await page.click('#btn-start');
      await page.waitFor(`window.__hgrc.session && window.__hgrc.session.race.phase === 'racing'`, 15000, 'GO');
      await page.eval(`(() => { window.__topSpeed = 0; const r = window.__hgrc.session.race; const tick = () => { if (window.__hgrc.session?.race !== r) return; for (const c of r.cars) window.__topSpeed = Math.max(window.__topSpeed, c.speed); requestAnimationFrame(tick); }; tick(); return true; })()`);
      await page.key('ArrowUp', 'keyDown');
      await sleep(6000);
      await page.key('ArrowUp', 'keyUp');
      const st = await page.eval(`(() => { const s = window.__hgrc.session; return { speed: s.race.speed, mul: s.race.speedMul, hudMax: s.hud.maxSpeed, top: Math.round(window.__topSpeed), mine: Math.round(s.race.byId.get('P1').speed), saved: JSON.parse(localStorage.getItem('hgrc.settings.v1')).raceSpeed }; })()`);
      await quit();
      // later cases race at the default speed, with pickups
      await page.eval(`(() => { const s = JSON.parse(localStorage.getItem('hgrc.settings.v1')); s.raceSpeed = 'medium'; s.items = true; window.__hgrc.settings.items = true; localStorage.setItem('hgrc.settings.v1', JSON.stringify(s)); window.__hgrc.settings.raceSpeed = 'medium'; return true; })()`);
      expect(st.speed === 'slow' && st.mul === 0.6 && st.saved === 'slow', 'the race uses the chosen speed', st);
      expect(Math.abs(st.hudMax - 420 * 0.6) < 0.01, 'the HUD speed bar fills at the race top speed', st);
      // a bump from another car can push one briefly past its top speed (it eases back), so allow a little;
      // Medium's top is 336
      expect(st.top <= 265 && st.mine > 150, 'no car goes much past 90 km/h, and the player still drives', st);
      return st;
    });

    await test('race vs AI in the 2D view: keyboard drives the car', async () => {
      await startRace(page, { renderer: '2d' });
      await page.waitFor(`window.__hgrc.session && window.__hgrc.session.race.phase === 'racing'`, 15000, 'GO');
      await page.key('ArrowUp', 'keyDown');
      await sleep(4000);
      const st = await page.eval(`(() => { const s = window.__hgrc.session; const me = s.race.byId.get('P1'); return { view: s.view.kind, progress: Math.round(me.progress), speed: Math.round(me.speed), cars: s.race.cars.length, place: me.place }; })()`);
      shots.push(await page.shot('race-2d.png'));
      await page.key('ArrowUp', 'keyUp');
      if (st.view !== '2d' || st.progress < 300 || st.speed < 50) throw new Error('car did not move as expected: ' + JSON.stringify(st));
      return st;
    });

    await test('pause, results screen', async () => {
      await page.key('Escape', 'keyDown');
      await page.key('Escape', 'keyUp');
      await page.waitFor(`!document.getElementById('pause').hidden`, 3000, 'pause overlay');
      const paused = await page.eval(`window.__hgrc.session.paused`);
      shots.push(await page.shot('pause.png'));
      await page.click('#btn-resume');
      // test hook: two AI cars have finished already, so the podium has three steps
      await page.eval(`(() => { const r = window.__hgrc.session.race; let n = 0; for (const id of ['ai2', 'ai1']) { const c = r.byId.get(id); c.finished = true; c.finishTime = r.time + n++; c.finishPlace = n; if (r.winnerTime === null) r.winnerTime = c.finishTime; } return true; })()`);
      // test hook: put the player on the last lap's finishing stretch so the race ends quickly
      await page.eval(`(() => { const r = window.__hgrc.session.race; const me = r.byId.get('P1'); me.lap = r.track.laps; me.lapsDone = r.track.laps - 1; return true; })()`);
      await page.waitFor(`document.querySelector('#screen-results.active')`, 15000, 'results screen');
      const rows = await page.eval(`document.querySelectorAll('#results-body tr').length`);
      shots.push(await page.shot('results.png'));
      const podium = await page.eval(`[...document.querySelectorAll('#podium .podium-step')].map((s) => s.dataset.place)`);
      const finishers = await page.eval(`[...document.querySelectorAll('#results-body tr')].filter((tr) => !/did not finish/.test(tr.textContent)).length`);
      expect(finishers >= 3 && podium.length === Math.min(3, finishers) && podium.join() === '2,1,3', 'podium', { podium, finishers });
      // a local race offers 'Change map' (online races don't)
      const change = await page.eval(`(() => { const b = document.getElementById('btn-change'); return !!b && !b.hidden && b.getBoundingClientRect().width > 0; })()`);
      expect(change, 'Change map button shown after a local race', { change });
      return { paused, rows, podium, finishers, change };
    });

    await test('race in the 3D view (WebGL via SwiftShader)', async () => {
      await page.click('#btn-menu');
      await startRace(page, { renderer: '3d', ai: '5', map: 'city-circuit', quality: 'auto' }); // the default path, with the photo art
      await page.waitFor(`window.__hgrc.session && window.__hgrc.session.race.phase === 'racing'`, GO_3D_MS, 'GO');
      await page.key('ArrowUp', 'keyDown');
      await sleep(3500);
      const st = await page.eval(`(() => { const s = window.__hgrc.session; const me = s.race.byId.get('P1'); return { view: s.view.kind, progress: Math.round(me.progress), drawCalls: s.view.renderer ? s.view.renderer.info.render.calls : null, triangles: s.view.renderer ? s.view.renderer.info.render.triangles : null }; })()`);
      shots.push(await page.shot('race-3d-city.png'));
      await page.key('ArrowUp', 'keyUp');
      if (st.view !== '3d') throw new Error('3D view did not start: ' + JSON.stringify(st));
      // plan Task 13: Auto quality runs this race. Under SwiftShader every frame takes over 250 ms,
      // which Auto ignores as a hitch, so it doesn't step here; perf.mjs checks the steps on the real GPU.
      await sleep(6500); // 10 s of racing in all
      const auto = await page.eval(`(() => { const s = window.__hgrc.session; return { auto: !!s.auto, autoStep: s.auto ? s.auto.step : null, viewStep: s.view.step, saved: window.__hgrc.settings.autoStep, frames: s.frame }; })()`);
      expect(auto.auto && Number.isInteger(auto.viewStep) && auto.viewStep === auto.autoStep && auto.viewStep === (auto.saved ?? 0), 'Auto quality runs the race', auto);
      return { ...st, auto };
    });

    // ---- 3D art (2026-12-27, visual overhaul plan Task 10) ----
    const freshMenu = async () => {
      await page.goto(`${BASE}/index.html`);
      await page.waitFor(`window.__hgrc && window.__hgrc.maps.length > 0`, 15000, 'map list');
    };
    const medium3d = async () => {
      await startRace(page, { renderer: '3d', ai: '5', map: 'city-circuit', quality: 'medium' });
      await racing();
    };
    // where the sun light comes from, in degrees: azimuth as in three.js's sky photos (x = cos, z = sin) and elevation
    const sunAngles = () => page.eval(`(() => { const s = window.__hgrc.session.view.sun; const d = s.position.clone().sub(s.target.position).normalize(); return { az: +(Math.atan2(d.z, d.x) * 180 / Math.PI).toFixed(1), el: +(Math.asin(d.y) * 180 / Math.PI).toFixed(1) }; })()`);
    const viewState = () => page.eval(`({ art: window.__hgrc.session.view.artLoaded, env: !!window.__hgrc.session.view.scene.environment, kind: window.__hgrc.session.view.kind })`);

    await test('3D: Medium race loads the art from this server only and uses it', async () => {
      await page.click('#btn-pause');
      await page.click('#btn-quit');
      await freshMenu();
      const r0 = page.requests.length;
      const e0 = page.exceptions.length;
      await medium3d();
      const r = await viewState();
      const sun = await sunAngles(); // the day photo's sun, measured: azimuth 34.3, 47.9 up
      const reqs = page.requests.slice(r0);
      const art = reqs.filter((u) => u.includes('/vendor/assets/'));
      const foreign = reqs.filter((u) => !(u.startsWith(BASE) || u.startsWith('data:') || u.startsWith('blob:')));
      await page.key('ArrowUp', 'keyDown');
      await sleep(2500);
      shots.push(await page.shot('race-3d-art.png'));
      await page.key('ArrowUp', 'keyUp');
      await quit();
      const ex = page.exceptions.slice(e0);
      expect(r.art === true && r.env && art.length >= 14 && !foreign.length && !ex.length, 'art', { r, art: art.length, foreign, ex });
      expect(Math.abs(sun.az - 34.3) < 1 && Math.abs(sun.el - 47.9) < 1, 'day sun', sun);
      return { ...r, artRequests: art.length, sun };
    });

    await test('3D: with every art file blocked the race uses the code-made look, no errors', async () => {
      await page.send('Network.setBlockedURLs', { urls: ['*vendor/assets/*'] });
      try {
        await freshMenu();
        const e0 = page.exceptions.length;
        const c0 = page.console.length;
        await page.click('[data-mode=ai]');
        await page.waitFor(`document.querySelector('#screen-setup.active')`, 10000, 'setup');
        const note = await page.waitFor(`(() => { const n = document.getElementById('gfx-note'); return !n.hidden && n.textContent; })()`, 10000, 'graphics note');
        await page.click('[data-go=menu]');
        await medium3d();
        const r = await viewState();
        const warned = page.console.slice(c0).some((m) => /HGRC art missing/.test(m.text));
        await quit();
        const ex = page.exceptions.slice(e0);
        expect(r.art === false && !r.env && r.kind === '3d' && warned && !ex.length, 'fallback', { r, warned, ex, note });
        return { ...r, note };
      } finally {
        await page.send('Network.setBlockedURLs', { urls: [] });
      }
    });

    await test('3D: with one art file blocked the race falls back as a whole', async () => {
      await page.send('Network.setBlockedURLs', { urls: ['*asphalt-nor_gl*'] });
      try {
        await freshMenu();
        const e0 = page.exceptions.length;
        await medium3d();
        const r = await viewState();
        await quit();
        const ex = page.exceptions.slice(e0);
        expect(r.art === false && !r.env && r.kind === '3d' && !ex.length, 'partial fallback', { r, ex });
        return r;
      } finally {
        await page.send('Network.setBlockedURLs', { urls: [] });
      }
    });

    // plan Task 12: original cars; g.children[0] is the body mesh
    await test('3D: every car style builds at the physics size with the renderer contract', async () => {
      const r = await page.eval(`(async () => {
        const THREE = await import('/vendor/three/three.module.js'); const m = await import('/src/render/cars.js');
        return m.CAR_STYLES.flatMap((style) => ['full', 'low'].map((detail) => { const g = m.makeCarModel('#e8402a', { style, detail }); const b = new THREE.Box3().setFromObject(g.children[0]); const s = b.getSize(new THREE.Vector3()); const u = g.userData;
          return { style, detail, l: +s.z.toFixed(1), w: +s.x.toFixed(1), ok: u.wheels.length === 4 && u.front.length === 2 && !!u.flame && !!u.shield && !!u.brake.material }; }));
      })()`);
      expect(r.every((c) => c.ok && Math.abs(c.l - 50) <= 5 && Math.abs(c.w - 30) <= 3), 'car styles', r);
      return r;
    });

    // plan Task 15: the effects (bloom, speed effect, anti-aliasing); Review Focus #1 (resizing)
    const view3d = () => page.waitFor(`window.__hgrc.session && window.__hgrc.session.view && window.__hgrc.session.view.kind === '3d' && window.__hgrc.session.frame > 1`, 90000, '3D view drawing');
    const passes = () => page.eval(`window.__hgrc.session.view.effects ? window.__hgrc.session.view.effects.passes : null`);
    await test('3D effects: Medium has bloom, speed and FXAA; split screen and AR have no speed effect', async () => {
      await freshMenu();
      await startRace(page, { renderer: '3d', ai: '1', map: 'oval-raceway', quality: 'medium' });
      await view3d();
      const single = await passes();
      const fx = await page.eval('window.__hgrc.session.view.fx === null');
      expect(fx, 'Medium has no High extras', { fx });
      expect(single && ['bloom', 'speed', 'fxaa'].every((n) => single.includes(n)), 'Medium passes', single);
      await freshMenu();
      await page.click('[data-mode=split]');
      await page.waitFor(`document.querySelector('#screen-setup.active') && document.querySelectorAll('.map-item').length`, 10000, 'setup');
      await page.click('.map-item[data-id="oval-raceway"]');
      await page.set('#opt-renderer', '3d');
      await page.set('#opt-quality', 'medium');
      await page.set('#ctl-0', 'keyboard');
      await page.set('#ctl-1', 'keyboard');
      await page.click('#btn-start');
      await view3d();
      const split = await passes();
      expect(split && split.includes('bloom') && !split.includes('speed'), 'split-screen passes', split);
      await freshMenu();
      return { single, split }; // mirror AR (no effects at all) is checked in the AR case
    });

    await test('3D effects: resizing mid-race keeps the effects the size of the canvas', async () => {
      const before = page.exceptions.length;
      await startRace(page, { renderer: '3d', ai: '1', map: 'oval-raceway', quality: 'medium' });
      await view3d();
      const out = [];
      try {
        for (const [w, h, dpr] of [[1000, 700, 1], [1280, 720, 1.5], [800, 600, 1]]) {
          await page.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: false });
          // wait for a frame drawn at the new size (SwiftShader draws a Medium frame in 1-3 s)
          const r = await page.waitFor(`(() => { const v = window.__hgrc.session.view; const c = v.renderer.domElement; const s = v.effects.size(); return c.clientWidth === ${w} && c.width === Math.floor(${w} * v.renderer.getPixelRatio()) && { s, cw: c.width, ch: c.height, ratio: v.renderer.getPixelRatio() }; })()`, 30000, 'canvas resized');
          await page.waitFor(`window.__hgrc.session.frame > ${await page.eval('window.__hgrc.session.frame')}`, 30000, 'a frame at the new size');
          const s = await page.eval(`(() => { const v = window.__hgrc.session.view; const c = v.renderer.domElement; return { s: v.effects.size(), cw: c.width, ch: c.height }; })()`);
          out.push({ w, h, dpr, ...s, ratio: r.ratio });
          expect(s.s.w === s.cw && s.s.h === s.ch, 'effects size', s);
        }
      } finally {
        await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
        await sleep(200);
      }
      const errors = page.exceptions.slice(before).map((e) => String(e).split('\n')[0]);
      expect(!errors.length, 'exceptions while resizing', errors);
      return out;
    });

    // plan Task 16: the sunset sky (Oval Raceway has buildings too and is lighter than City Circuit here)
    await test('menu: the 3D scene keeps the day sky when the setting is sunset', async () => {
      await freshMenu();
      const q0 = await page.eval('window.__hgrc.settings.quality');
      const setSky = (sky, quality) => page.eval(`(() => { const s = JSON.parse(localStorage.getItem('hgrc.settings.v1') || '{}'); s.sky = '${sky}'; s.quality = '${quality}'; localStorage.setItem('hgrc.settings.v1', JSON.stringify(s)); return true; })()`);
      try {
        await setSky('sunset', 'medium'); // Medium so the menu loads the photo art
        const r0 = page.requests.length;
        await freshMenu();
        await page.waitFor('window.__hgrcAttract && window.__hgrcAttract.frames > 0', 60000, 'menu scene frames');
        const skies = page.requests.slice(r0).filter((u) => u.includes('/sky-'));
        expect(skies.some((u) => u.includes('sky-day')) && !skies.some((u) => u.includes('sky-sunset')), 'menu sky', { skies });
        return { skies };
      } finally {
        await setSky('day', q0);
      }
    });

    await test('set-up: choosing Auto again forgets the step Auto saved', async () => {
      await freshMenu();
      // a PC that once stepped down to 4, then raced at Low
      await page.eval(`(() => { const s = window.__hgrc.settings; s.quality = 'low'; s.autoStep = 4; return true; })()`);
      await page.click('[data-mode=ai]');
      await page.waitFor(`document.querySelector('#screen-setup.active')`, 10000, 'setup');
      const shown = await page.eval(`document.getElementById('opt-quality').value`);
      await page.set('#opt-quality', 'auto');
      const step = await page.eval('window.__hgrc.settings.autoStep');
      await page.click('[data-go=menu]');
      expect(shown === 'low' && step === null, 'Auto starts over when chosen again', { shown, step });
      return { shown, step };
    });

    await test('3D: warmUp compiles the scene shaders that the effects draw with', async () => {
      await freshMenu();
      const r = await page.eval(`(async () => {
        const { View3D } = await import('/src/render/view3d.js');
        const { loadArt } = await import('/src/render/art.js');
        const { aiEntrants, buildRace } = await import('/src/game/raceSetup.js');
        const data = await (await fetch('/maps/oval-raceway.json')).json();
        const { loaded, track, race } = await buildRace(data, aiEntrants(3, { difficulty: 'medium' }), { items: false, seed: 7 });
        const art = await loadArt({ sky: 'day' });
        const c = document.createElement('canvas');
        c.style.cssText = 'position:fixed;left:0;top:0;width:640px;height:360px';
        document.body.append(c);
        const v = new View3D(c, { world: loaded.world, track }, { quality: 'medium', art, speedFx: true });
        const view = { carId: race.cars[0].id, rect: { x: 0, y: 0, w: 640, h: 360 } };
        try {
          await v.warmUp(race, view);
          const warm = new Set(v.renderer.info.programs.map((p) => p.cacheKey));
          v.render(race, [view], 1, 1 / 60);
          const added = v.renderer.info.programs.filter((p) => !warm.has(p.cacheKey)).map((p) => p.type);
          return { effects: !!v.effects, art: !!v.artLoaded, warm: warm.size, added };
        } finally {
          v.dispose();
          c.remove();
        }
      })()`);
      // the effect passes, the sky background and the shadow map have their own materials; the scene's must be ready
      const scene = r.added.filter((t) => !/^(ShaderMaterial|RawShaderMaterial|MeshDepthMaterial|MeshDistanceMaterial)$/.test(t));
      expect(r.effects && r.art && scene.length === 0, 'the first frame compiled scene shaders again', { ...r, scene });
      return { ...r, scene };
    });

    await test('3D: quitting while a race is still loading stops that race', async () => {
      await freshMenu();
      try {
        await page.click('[data-mode=ai]');
        await page.waitFor(`document.querySelector('#screen-setup.active') && document.querySelectorAll('.map-item').length`, 10000, 'setup');
        await page.click('.map-item[data-id="oval-raceway"]');
        await page.set('#opt-renderer', '3d');
        await page.set('#opt-ai', '1');
        await page.set('#ctl-0', 'keyboard');
        await page.set('#opt-quality', 'medium');
        await page.set('#opt-sky', 'sunset'); // the menu never loads the sunset photo, so the race has to
        await page.click('#btn-start');
        await page.waitFor('window.__hgrc.session', 15000, 'session');
        const at = await page.eval(`(() => { window.__oldSession = window.__hgrc.session; return { view: !!window.__oldSession.view }; })()`);
        expect(!at.view, 'the race had already loaded, so quitting during loading was not tested', at);
        await quit();
        // let the old race's art finish loading (same module, same cached load), then give it time to draw
        await page.eval(`import('/src/render/art.js').then((m) => m.loadArt({ sky: 'sunset' })).then(() => true)`);
        await sleep(3000);
        const a = await page.eval(`(() => { const s = window.__oldSession; return { running: !!s.running, frame: s.frame, view: !!s.view, hud: document.getElementById('hud').children.length, current: window.__hgrc.session === s }; })()`);
        await sleep(1500);
        const later = await page.eval('window.__oldSession.frame');
        expect(!a.running && !a.view && a.frame === later && a.hud === 0 && !a.current, 'the quit race kept going', { ...a, later });
        return a;
      } finally {
        await page.eval(`(() => { delete window.__oldSession; const s = JSON.parse(localStorage.getItem('hgrc.settings.v1')); s.sky = 'day'; localStorage.setItem('hgrc.settings.v1', JSON.stringify(s)); window.__hgrc.settings.sky = 'day'; return true; })()`);
      }
    });

    await test('3D: sunset loads the sunset sky and lights the windows', async () => {
      await freshMenu();
      const r0 = page.requests.length;
      try {
        await page.click('[data-mode=ai]');
        await page.waitFor(`document.querySelector('#screen-setup.active') && document.querySelectorAll('.map-item').length`, 10000, 'setup');
        await page.click('.map-item[data-id="oval-raceway"]');
        await page.set('#opt-renderer', '3d');
        await page.set('#opt-ai', '1');
        await page.set('#ctl-0', 'keyboard');
        await page.set('#opt-quality', 'medium');
        await page.set('#opt-sky', 'sunset');
        await page.click('#btn-start');
        await view3d();
        const r = await page.eval(`(() => { const v = window.__hgrc.session.view; return { sky: v.sky, lit: !!(v.scenery.litWindows && v.scenery.litWindows.visible), art: v.artLoaded, exposure: v.renderer.toneMappingExposure, head: [...v.carMeshes.values()].map((m) => m.userData.head && m.userData.head.material.emissiveIntensity) }; })()`);
        const sunsetFile = page.requests.slice(r0).some((u) => u.includes('sky-sunset'));
        r.sun = await sunAngles(); // the sunset photo's sun is at azimuth 36.8; the light is raised to 12 deg
        expect(r.sky === 'sunset' && r.lit && r.art && sunsetFile && r.exposure === 0.9 && r.head.length && r.head.every((h) => h === 3) && Math.abs(r.sun.az - 36.8) < 1 && Math.abs(r.sun.el - 12) < 1, 'sunset', { ...r, sunsetFile });
        return { ...r, sunsetFile };
      } finally {
        // back to the default sky for the cases after this one
        await page.eval(`(() => { const s = JSON.parse(localStorage.getItem('hgrc.settings.v1')); s.sky = 'day'; localStorage.setItem('hgrc.settings.v1', JSON.stringify(s)); window.__hgrc.settings.sky = 'day'; return true; })()`);
      }
    });

    await test('3D extras: High lays skid marks and throws sparks from wall hits', async () => {
      await freshMenu();
      const e0 = page.exceptions.length;
      await startRace(page, { renderer: '3d', ai: '1', map: 'oval-raceway', quality: 'high' });
      await view3d();
      // the view: one frame with the car sliding lays marks, a hit throws sparks (the race is paused
      // and the car's state put back; a small viewport keeps the extra frame cheap)
      const r = await page.eval(`(() => {
        const s = window.__hgrc.session, v = s.view, id = s.players[0].carId, c = s.race.byId.get(id);
        if (!v.fx) return { fx: v.fx };
        s.pause(true);
        const keep = { steer: c.steer, speed: c.speed };
        c.steer = 1; c.speed = 300;
        v.render(s.race, s.players.map((p) => ({ carId: p.carId, rect: { x: 0, y: 0, w: 128, h: 72 } })), 1, 1 / 60);
        c.steer = keep.steer; c.speed = keep.speed;
        const skids = v.fx.skidCount();
        v.onRaceEvent({ type: 'hit', id, strength: 1 });
        const sparks = v.fx.sparksActive();
        s.pause(false);
        return { fx: true, skids, sparks };
      })()`);
      expect(r.fx === true && r.skids > 0 && r.sparks > 0, 'view extras', r);
      // the session hands the race's hit events to the view
      await page.eval(`(() => { const s = window.__hgrc.session, v = s.view; window.__fxHits = 0; const on = v.onRaceEvent.bind(v); v.onRaceEvent = (e) => { if (e.type === 'hit') window.__fxHits++; on(e); }; s.race.events.push({ type: 'hit', id: s.players[0].carId, strength: 1 }); return true; })()`);
      await page.waitFor('window.__fxHits > 0', 20000, 'hit handed to the view');
      await quit();
      const ex = page.exceptions.slice(e0);
      expect(!ex.length, 'exceptions', ex);
      return r;
    });

    await test('3D: rendering does not change the race state', async () => {
      await freshMenu();
      await medium3d(); // left running: the next case quits it
      await sleep(1500);
      // a small viewport: 30 full-size frames would queue over 60 s of SwiftShader work and stall the page
      const same = await page.eval(`(() => { const s = window.__hgrc.session; s.pause(true); const a = JSON.stringify(s.race.snapshot()); for (let i = 0; i < 30; i++) s.view.render(s.race, s.players.map((p) => ({ carId: p.carId, rect: { x: 0, y: 0, w: 128, h: 72 } })), 1, 1 / 60); const b = JSON.stringify(s.race.snapshot()); s.pause(false); return a === b; })()`);
      expect(same, 'renderer wrote to the race', {});
      return { same };
    });

    await test('hand tracking loads under the CSP and runs on the fake camera', async () => {
      await page.click('#btn-pause');
      await page.click('#btn-quit');
      await startRace(page, { renderer: '3d', control: 'hands' });
      await page.waitFor(`document.querySelector('#screen-calib.active')`, 5000, 'calibration screen');
      await page.waitFor(`window.__hgrc.tracker && window.__hgrc.tracker.stats.frames > 40`, 90000, 'tracker frames');
      const st = await page.eval(`(() => { const t = window.__hgrc.tracker; return { delegate: t.delegate, switched: t.stats.switched || null, frames: t.stats.frames, fps: t.stats.fps, detectMs: Math.round(t.stats.detectMs), hands: t.latest.hands.length, status: document.getElementById('calib-status').textContent, error: t.stats.error || null, video: t.video ? t.video.videoWidth + 'x' + t.video.videoHeight : null }; })()`);
      shots.push(await page.shot('calibration-fake-camera.png'));
      await page.click('#calib-keyboard');
      await page.waitFor(`window.__hgrc.session && window.__hgrc.session.race.phase === 'racing'`, 20000, 'race after keyboard fallback');
      st.cameraClosedAfterFallback = await page.eval(`!window.__hgrc.tracker.video`);
      await page.click('#btn-pause');
      await page.click('#btn-quit');
      return st;
    });

    await test('hand check: holding both hands level starts the race by itself, without a click', async () => {
      await startRace(page, { renderer: '2d', control: 'hands' });
      // running, not stats.frames: the frame count is kept from earlier cases, and stopping detection before it starts does nothing
      await page.waitFor(`document.querySelector('#screen-calib.active') && window.__hgrc.tracker && window.__hgrc.tracker.running`, 60000, 'calibration with camera');
      // The fake camera shows no hands, so two open hands (21 points each) are fed to the real steering code.
      await page.eval(`(() => {
        const local = [[0, 0.5], [-0.25, 0.35], [-0.38, 0.2], [-0.45, 0.05], [-0.5, -0.08], [-0.18, -0.05], [-0.2, -0.35], [-0.21, -0.55], [-0.22, -0.72], [0, -0.08], [0, -0.4], [0, -0.62], [0, -0.8], [0.16, -0.05], [0.18, -0.35], [0.19, -0.55], [0.2, -0.7], [0.3, 0.02], [0.33, -0.22], [0.35, -0.36], [0.36, -0.5]];
        const hand = (cx, cy) => ({ score: 0.95, landmarks: local.map(([x, y]) => ({ x: 1 - (cx + (x * 0.12) / (16 / 9)), y: cy + y * 0.12, z: 0 })) });
        window.__hgrc.tracker.stop(); // detection on the software GPU blocks the page
        window.__feedHands = (on, deg = 0) => { // two hands turned like a wheel by deg
          clearInterval(window.__feedT);
          const dx = Math.cos((deg * Math.PI) / 180) * 0.2, dy = Math.sin((deg * Math.PI) / 180) * 0.2 * (16 / 9);
          if (on) window.__feedT = setInterval(() => window.__hgrc.inputs?.[0]?.steering.update([hand(0.5 - dx, 0.5 - dy), hand(0.5 + dx, 0.5 + dy)], performance.now(), 16 / 9), 30);
        };
        return true;
      })()`);
      const look = () => page.eval(`({ screen: document.querySelector('.screen.active').id, seen: document.querySelector('#calib-list [data-check=seen]').classList.contains('done'), status: document.getElementById('calib-status').textContent, calibrating: window.__hgrc.inputs[0].steering.calibrating, calibrated: window.__hgrc.inputs[0].steering.calibrated })`);
      // hands that drop during calibration: back to waiting, no race
      await page.eval('window.__feedHands(true), true');
      await page.waitFor('window.__hgrc.inputs[0].steering.calibrating', 8000, 'calibration starts by itself');
      await page.eval('window.__feedHands(false), true');
      await sleep(4500);
      const dropped = await look();
      expect(dropped.screen === 'screen-calib' && !dropped.calibrated && !dropped.seen, 'hands dropped during calibration: no race', dropped);
      // hands turned during calibration (trying the steering): no race with a crooked "straight ahead"
      await page.eval('window.__feedHands(true), true');
      await page.waitFor('window.__hgrc.inputs[0].steering.calibrating', 8000, 'calibration starts again');
      await page.eval('window.__feedHands(true, 25), true');
      await sleep(4500);
      const turned = await look();
      expect(turned.screen === 'screen-calib' && !turned.calibrating, 'hands turned during calibration: no race', turned);
      // hands held: the race starts, and the car drives off under automatic gas
      await page.eval('window.__feedHands(true), true');
      await page.waitFor(`window.__hgrc.session && window.__hgrc.session.race.phase === 'racing'`, 20000, 'GO without a click');
      await sleep(1500);
      const st = await page.eval(`(() => { const s = window.__hgrc.session; return { calibrated: window.__hgrc.inputs[0].steering.calibrated, neutralDeg: Math.round((window.__hgrc.inputs[0].steering.neutral * 180) / Math.PI), speed: Math.round(s.race.byId.get('P1').speed), paused: s.paused }; })()`);
      await page.eval('window.__feedHands(false), true');
      await page.click('#btn-pause');
      await page.click('#btn-quit');
      await page.eval(`(() => { const s = JSON.parse(localStorage.getItem('hgrc.settings.v1')); s.controls[0] = 'keyboard'; localStorage.setItem('hgrc.settings.v1', JSON.stringify(s)); window.__hgrc.settings.controls[0] = 'keyboard'; return true; })()`);
      expect(st.calibrated && Math.abs(st.neutralDeg) <= 2 && st.speed > 100 && !st.paused, 'the race runs on hand input', st);
      return { dropped: dropped.status, turned: turned.status, ...st };
    });

    await test('hand check: leaving while hand tracking still loads keeps the camera off', async () => {
      // the tracker from the case before is loaded already, so its load is slowed down here
      await page.eval(`(() => { const t = window.__hgrc.tracker; t.load = () => new Promise((r) => setTimeout(r, 1500)); return true; })()`);
      await startRace(page, { renderer: '2d', control: 'hands' });
      await page.waitFor(`document.querySelector('#screen-calib.active')`, 5000, 'hand check screen');
      await page.click('#calib-back');
      await sleep(3000);
      const st = await page.eval(`(() => { const t = window.__hgrc.tracker; delete t.load; return { screen: document.querySelector('.screen.active').id, video: !!t.video, stream: !!t.stream, running: t.running }; })()`);
      await page.eval(`(() => { const s = JSON.parse(localStorage.getItem('hgrc.settings.v1')); s.controls[0] = 'keyboard'; localStorage.setItem('hgrc.settings.v1', JSON.stringify(s)); window.__hgrc.settings.controls[0] = 'keyboard'; return true; })()`);
      await page.click('#screen-setup [data-go=menu]');
      expect(st.screen === 'screen-setup' && !st.video && !st.stream && !st.running, 'camera after leaving', st);
      return st;
    });

    await test('settings: Steering sensitivity replaces the full-lock angle and is saved as an angle', async () => {
      await page.click('#screen-menu [data-go=settings]');
      const read = () => page.eval(`({ value: document.getElementById('set-sens').value, shown: document.getElementById('set-sens-val').textContent, lock: window.__hgrc.settings.hands.fullLockDeg, saved: JSON.parse(localStorage.getItem('hgrc.settings.v1')).hands.fullLockDeg })`);
      const before = await page.eval(`document.getElementById('set-sens').value`);
      await page.set('#set-sens', '10');
      const high = await read();
      await page.set('#set-sens', '6');
      const back = await read();
      await page.click('#screen-settings [data-go=menu]');
      expect(before === '6' && high.shown === '10' && high.saved === 25 && back.saved === 45, 'sensitivity', { before, high, back });
      return { before, high, back };
    });

    await test('mirror AR over the camera image; a solo race pauses when hands are lost', async () => {
      await page.click('[data-mode=ai]');
      await page.waitFor(`document.querySelector('#screen-setup.active')`, 5000);
      await page.click('.map-item[data-id="oval-raceway"]');
      await page.set('#opt-renderer', '3d');
      await page.set('#opt-ai', '3');
      await page.set('#ctl-0', 'hands');
      await page.eval(`(() => { const c = document.getElementById('opt-ar'); c.checked = true; c.dispatchEvent(new Event('change')); return true; })()`);
      await page.click('#btn-start');
      await page.waitFor(`document.querySelector('#screen-calib.active') && window.__hgrc.tracker && window.__hgrc.tracker.running && window.__hgrc.tracker.stats.frames > 3`, 60000, 'calibration with camera');
      // test hook: the fake camera shows no hands, so press "Calibrate and race" directly
      await page.eval(`(() => { const b = document.getElementById('calib-go'); b.disabled = false; b.click(); return true; })()`);
      await page.waitFor(`window.__hgrc.session && window.__hgrc.session.race.phase === 'racing'`, 20000, 'GO');
      await page.waitFor(`!document.getElementById('pause').hidden`, 8000, 'hands-lost pause');
      const st = await page.eval(`({ title: document.getElementById('pause-title').textContent, paused: window.__hgrc.session.paused, ar: !document.getElementById('ar-layer').hidden, video: !!document.querySelector('#ar-layer video'), transparent: window.__hgrc.session.view.ar === true, effects: window.__hgrc.session.view.effects ?? null, speed: Math.round(window.__hgrc.session.race.byId.get('P1').speed) })`);
      shots.push(await page.shot('mirror-ar-hands-lost.png'));
      await page.click('#btn-quit');
      await page.eval(`(() => { const s = JSON.parse(localStorage.getItem('hgrc.settings.v1')); s.ar = false; s.controls[0] = 'keyboard'; localStorage.setItem('hgrc.settings.v1', JSON.stringify(s)); window.__hgrc.settings.ar = false; window.__hgrc.settings.controls[0] = 'keyboard'; return true; })()`);
      if (!st.paused || !st.ar || !st.video) throw new Error(JSON.stringify(st));
      expect(st.effects === null, 'mirror AR draws without effects (transparent background)', st); // plan Task 15
      return st;
    });

    await test('time trial records a ghost', async () => {
      await startRace(page, { renderer: '2d', mode: 'trial', map: 'hilltop-sprint' });
      await page.waitFor(`window.__hgrc.session && window.__hgrc.session.race.phase === 'racing'`, 15000, 'GO');
      await page.key('ArrowUp', 'keyDown');
      await sleep(2500);
      await page.key('ArrowUp', 'keyUp');
      await page.eval(`(() => { const r = window.__hgrc.session.race; const me = r.byId.get('P1'); const p = r.track.pointAt(r.track.finishS - 15); me.x = p.x; me.y = p.y; me.idx = p.idx; me.s = r.track.finishS - 15; me.speed = 300; me.angle = Math.atan2(-p.tx, -p.ty); return true; })()`);
      await page.waitFor(`document.querySelector('#screen-results.active')`, 15000, 'results');
      const note = await page.eval(`document.getElementById('results-note').textContent`);
      const saved = await page.eval(`Object.keys(localStorage).filter(k => k.startsWith('hgrc.ghost')).length`);
      if (!saved) throw new Error('no ghost saved');
      await page.click('#btn-again');
      await page.waitFor(`window.__hgrc.session && window.__hgrc.session.race.cars.some(c => c.kind === 'ghost')`, 15000, 'ghost car in rematch');
      await page.waitFor(`window.__hgrc.session.race.phase === 'racing'`, 15000, 'GO');
      await sleep(1500);
      shots.push(await page.shot('time-trial-ghost.png'));
      await page.click('#btn-pause');
      await page.click('#btn-quit');
      return { note, ghosts: saved };
    });

    await test('split screen with two keyboards', async () => {
      await page.click('[data-mode=split]');
      await page.waitFor(`document.querySelector('#screen-setup.active')`, 5000);
      await page.click('.map-item[data-id="serpentine"]');
      await page.set('#opt-renderer', '3d');
      await page.set('#opt-quality', 'low'); // see startRace
      await page.set('#ctl-0', 'keyboard');
      await page.set('#ctl-1', 'keyboard');
      await page.click('#btn-start');
      await page.waitFor(`window.__hgrc.session && window.__hgrc.session.race.phase === 'racing'`, 20000, 'GO');
      await page.key('KeyW', 'keyDown');
      await page.key('ArrowUp', 'keyDown');
      // 3 s of race time, not wall time: a busy machine renders slowly and the race runs slower (2026-12-27)
      const t0 = await page.eval('window.__hgrc.session.race.time');
      await page.waitFor(`window.__hgrc.session.race.time > ${t0 + 3}`, 60000, '3 s of race time');
      await page.key('KeyW', 'keyUp');
      await page.key('ArrowUp', 'keyUp');
      const st = await page.eval(`(() => { const r = window.__hgrc.session.race; return { p1: Math.round(r.byId.get('P1').progress), p2: Math.round(r.byId.get('P2').progress), views: window.__hgrc.session.players.length }; })()`);
      shots.push(await page.shot('split-screen.png'));
      await page.click('#btn-pause');
      await page.click('#btn-quit');
      if (st.p1 < 100 || st.p2 < 100) throw new Error('a player did not move: ' + JSON.stringify(st));
      return st;
    });

    // ---- every control: left turns left, right turns right, go, brake/reverse, item, reset ----
    // Checked on the car in the simulation (car.steer < 0 is left), so the whole path from the
    // device event to the car is covered. Hands are covered by tests/hands.test.mjs (synthetic
    // landmarks); the fake camera has no hands.
    const car = (id = 'P1') => page.eval(`(() => { const c = window.__hgrc.session.race.byId.get('${id}'); return { steer: +c.steer.toFixed(2), speed: Math.round(c.speed), item: c.item, shield: (c.shieldT || 0) > 0, ghost: +c.ghostT.toFixed(2) }; })()`);
    const giveItem = (id = 'P1') => page.eval(`(() => { const c = window.__hgrc.session.race.byId.get('${id}'); c.item = 'shield'; c.shieldT = 0; return true; })()`);
    /** Holds `press()` for `ms`, reads the car, then `release()`s. */
    const during = async (press, release, ms = 700, id = 'P1') => {
      await press();
      await sleep(ms);
      const c = await car(id);
      await release();
      await sleep(250);
      return c;
    };
    const keyHold = (code, ms, id) => during(() => page.key(code, 'keyDown'), () => page.key(code, 'keyUp'), ms, id);
    /** Holds a brake for 2.5 s and returns the fastest reverse speed seen (the car may back into a wall later). */
    const reversing = async (press, release) => {
      await press();
      let min = Infinity;
      for (let i = 0; i < 16; i++) {
        await sleep(160);
        min = Math.min(min, (await car()).speed);
      }
      await release();
      await sleep(250);
      return { minSpeed: min };
    };

    await test('HUD: minimap and panels stay off the road ahead', async () => {
      await startRace(page, { renderer: '3d', ai: '5', map: 'oval-raceway' });
      await racing();
      await page.key('ArrowUp', 'keyDown');
      await sleep(2500);
      // a best lap is shown on its own line; give the car one so the line has content
      await page.eval(`(() => { window.__hgrc.session.race.byId.get('P1').bestLap = 61.234; return true; })()`);
      await sleep(300);
      const r = await page.eval(`(() => {
        const W = innerWidth, H = innerHeight, road = { l: W * 0.3, r: W * 0.7, t: H * 0.35, b: H * 0.85 };
        const hit = (e) => { const b = e.getBoundingClientRect(); return b.width && !(b.right < road.l || b.left > road.r || b.bottom < road.t || b.top > road.b); };
        const sel = ['.hud-minimap', '.hud-top', '.hud-best', '.hud-speed', '.hud-item', '.hud-hand', '.hud-preview', '.hud-name'];
        const m = document.querySelector('.hud-minimap').getBoundingClientRect();
        const best = document.querySelector('.hud-best');
        return { overlaps: sel.filter((s) => [...document.querySelectorAll(s)].some(hit)), minimapTopRight: m.top < 40 && W - m.right < 40, bar: !!document.querySelector('.hud-speedbar i'), barWidth: document.querySelector('.hud-speedbar i')?.style.width || null, best: best ? best.textContent : null, item: document.querySelector('.hud-item').getBoundingClientRect().width };
      })()`);
      shots.push(await page.shot('race-hud.png'));
      await page.key('ArrowUp', 'keyUp');
      await quit();
      expect(!r.overlaps.length && r.minimapTopRight && r.bar && /1:01\.23/.test(r.best || '') && r.item > 0, 'HUD layout', r);
      return r;
    });

    await test('controls: keyboard (arrows and WASD) steers both ways, brakes, reverses, uses items, resets', async () => {
      await startRace(page, { renderer: '2d', ai: '0' });
      await racing();
      const out = {};
      await page.key('ArrowUp', 'keyDown');
      await sleep(1500);
      out.go = await car();
      out.left = await keyHold('ArrowLeft');
      out.right = await keyHold('ArrowRight');
      out.a = await keyHold('KeyA');
      out.d = await keyHold('KeyD');
      await page.key('ArrowUp', 'keyUp');
      out.reverse = await reversing(() => page.key('ArrowDown', 'keyDown'), () => page.key('ArrowDown', 'keyUp'));
      await giveItem();
      out.item = await keyHold('Space', 300);
      await page.key('KeyW', 'keyDown');
      await sleep(1200);
      await page.key('KeyW', 'keyUp');
      out.beforeReset = await car();
      out.reset = await keyHold('KeyR', 150);
      // after clicking the on-screen pause button and resuming with Escape, Space/Enter must not reach a button
      await page.mouse(...(await page.eval(`(() => { const r = document.getElementById('btn-pause').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`)));
      await page.key('Escape', 'keyDown');
      await page.key('Escape', 'keyUp');
      await sleep(200);
      for (const k of ['Space', 'Enter']) await keyHold(k, 100);
      out.pausedByKeys = !(await page.eval(`document.getElementById('pause').hidden`));
      if (out.pausedByKeys) await page.key('Escape', 'keyDown'), await page.key('Escape', 'keyUp');
      await quit();
      expect(out.go.speed > 100, 'Up did not accelerate', out);
      expect(out.left.steer < -0.5 && out.a.steer < -0.5, 'Left / A did not steer left', out);
      expect(out.right.steer > 0.5 && out.d.steer > 0.5, 'Right / D did not steer right', out);
      expect(out.reverse.minSpeed < -100, 'Down did not brake and reverse', out);
      expect(out.item.item === null && out.item.shield, 'Space did not use the item', out);
      // a reset puts the car back on the road as a 2 s ghost
      expect(out.beforeReset.ghost < 1 && out.reset.ghost > 1.6, 'R did not reset the car', out);
      expect(!out.pausedByKeys, 'Space or Enter pressed a focused button', out);
      return out;
    });

    await test('controls: split-screen keyboards only move their own car (WASD + Space, arrows + Enter)', async () => {
      await page.click('[data-mode=split]');
      await page.waitFor(`document.querySelector('#screen-setup.active')`, 5000);
      await page.click('.map-item[data-id="oval-raceway"]');
      await page.set('#opt-renderer', '2d');
      await page.set('#opt-ai', '0');
      await page.set('#ctl-0', 'keyboard');
      await page.set('#ctl-1', 'keyboard');
      await page.click('#btn-start');
      await racing();
      const both = async () => ({ p1: await car('P1'), p2: await car('P2') });
      const hold2 = async (code, ms = 700) => {
        await page.key(code, 'keyDown');
        await sleep(ms);
        const c = await both();
        await page.key(code, 'keyUp');
        await sleep(250);
        return c;
      };
      await page.key('KeyW', 'keyDown');
      await page.key('ArrowUp', 'keyDown');
      await sleep(1200);
      const out = {};
      out.a = await hold2('KeyA');
      out.d = await hold2('KeyD');
      out.left = await hold2('ArrowLeft');
      out.right = await hold2('ArrowRight');
      await giveItem('P1');
      await giveItem('P2');
      out.space = await hold2('Space', 300);
      out.enter = await hold2('Enter', 300);
      await page.key('KeyW', 'keyUp');
      await page.key('ArrowUp', 'keyUp');
      out.paused = !(await page.eval(`document.getElementById('pause').hidden`));
      await quit();
      expect(out.a.p1.steer < -0.5 && Math.abs(out.a.p2.steer) < 0.2, 'A should steer only player 1 left', out);
      expect(out.d.p1.steer > 0.5 && Math.abs(out.d.p2.steer) < 0.2, 'D should steer only player 1 right', out);
      expect(out.left.p2.steer < -0.5 && Math.abs(out.left.p1.steer) < 0.2, 'Left should steer only player 2 left', out);
      expect(out.right.p2.steer > 0.5 && Math.abs(out.right.p1.steer) < 0.2, 'Right should steer only player 2 right', out);
      expect(out.space.p1.item === null && out.space.p2.item === 'shield', 'Space should use only player 1 item', out);
      expect(out.enter.p2.item === null, 'Enter should use player 2 item', out);
      expect(!out.paused, 'a key opened the pause menu', out);
      return out;
    });

    await test('controls: gamepad (stick, D-pad, triggers, A, Y)', async () => {
      // a fake standard-mapping pad: Chrome headless has none
      await page.eval(`(() => {
        const pad = { id: 'smoke pad', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
        window.__pad = pad;
        window.__padSet = (i, v) => { pad.buttons[i] = { pressed: v > 0.5, value: v }; };
        Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad, null, null, null] });
        return true;
      })()`);
      await startRace(page, { renderer: '2d', ai: '0', control: 'gamepad0' });
      await racing();
      const btn = (i, ms) => during(() => page.eval(`window.__padSet(${i}, 1)`), () => page.eval(`window.__padSet(${i}, 0)`), ms);
      const stick = (x, ms) => during(() => page.eval(`window.__pad.axes[0] = ${x}`), () => page.eval(`window.__pad.axes[0] = 0`), ms);
      const out = {};
      await page.eval(`window.__padSet(7, 1)`); // RT
      await sleep(1500);
      out.go = await car();
      out.stickLeft = await stick(-1);
      out.stickRight = await stick(1);
      out.stickSmall = await stick(0.08); // inside the dead zone
      out.padLeft = await btn(14);
      out.padRight = await btn(15);
      await page.eval(`window.__padSet(7, 0)`);
      out.reverse = await reversing(() => page.eval(`window.__padSet(6, 1)`), () => page.eval(`window.__padSet(6, 0)`)); // LT
      await giveItem();
      out.item = await btn(0, 300); // A
      await page.eval(`window.__padSet(12, 1)`); // D-pad up = gas
      await sleep(1200);
      await page.eval(`window.__padSet(12, 0)`);
      out.beforeReset = await car();
      out.reset = await btn(3, 150); // Y
      await quit();
      await page.eval(`delete navigator.getGamepads; true`);
      expect(out.go.speed > 100, 'RT did not accelerate', out);
      expect(out.stickLeft.steer < -0.5 && out.padLeft.steer < -0.5, 'stick / D-pad left did not steer left', out);
      expect(out.stickRight.steer > 0.5 && out.padRight.steer > 0.5, 'stick / D-pad right did not steer right', out);
      expect(Math.abs(out.stickSmall.steer) < 0.05, 'dead zone', out);
      expect(out.reverse.minSpeed < -100, 'LT did not brake and reverse', out);
      expect(out.item.item === null && out.item.shield, 'A did not use the item', out);
      expect(out.beforeReset.ghost < 1 && out.reset.ghost > 1.6, 'Y did not reset the car', out);
      return out;
    });

    await test('controls: touch buttons (auto gas, arrows, BRAKE, ITEM)', async () => {
      await startRace(page, { renderer: '2d', ai: '0', control: 'touch' });
      await racing();
      const centre = (cls) => page.eval(`(() => { const b = document.querySelector('.touch-${cls}'); if (!b || !b.offsetWidth) return null; const r = b.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; return { x, y, onTop: document.elementFromPoint(x, y) === b }; })()`);
      const buttons = {};
      for (const k of ['left', 'right', 'brake', 'action', 'gas']) buttons[k] = await centre(k);
      // real pointer input at the button's position, so hidden or covered buttons fail
      const down = (cls) => () => page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: buttons[cls].x, y: buttons[cls].y, button: 'left', buttons: 1, clickCount: 1 });
      const up = (cls) => () => page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: buttons[cls].x, y: buttons[cls].y, button: 'left', buttons: 0, clickCount: 1 });
      const press = (cls, ms) => during(down(cls), up(cls), ms);
      expect(Object.values(buttons).every((b) => b && b.onTop), 'a touch button is missing or covered', buttons);
      await sleep(1500);
      const out = { buttons };
      out.go = await car();
      out.left = await press('left');
      out.right = await press('right');
      out.reverse = await reversing(down('brake'), up('brake'));
      await giveItem();
      out.item = await press('action', 300);
      await quit();
      expect(out.go.speed > 100, 'automatic gas did not accelerate', out);
      expect(out.left.steer < -0.5, '◀ did not steer left', out);
      expect(out.right.steer > 0.5, '▶ did not steer right', out);
      expect(out.reverse.minSpeed < -100, 'BRAKE did not brake and reverse', out);
      expect(out.item.item === null && out.item.shield, 'ITEM did not use the item', out);
      return out;
    });

    await test('controls: phone tilt in portrait and both landscape ways', async () => {
      const out = {};
      for (const [name, orientation, axis, sign] of [
        ['portrait', { type: 'portraitPrimary', angle: 0 }, 'gamma', 1],
        ['landscape', { type: 'landscapePrimary', angle: 90 }, 'beta', 1],
        ['landscape-flipped', { type: 'landscapeSecondary', angle: 270 }, 'beta', -1],
      ]) {
        await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false, screenOrientation: orientation });
        await startRace(page, { renderer: '2d', ai: '0', control: 'tilt' });
        await racing();
        // the first reading is "straight ahead"; tilting the right side down steers right
        const tilt = (deg) => page.eval(`(() => { const o = { alpha: 0, beta: 20, gamma: 0 }; o.${axis} += ${deg}; window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', o)); return screen.orientation.angle; })()`);
        await tilt(0);
        await sleep(1500);
        const r = { angle: await tilt(0) };
        r.go = await car();
        r.right = await during(() => tilt(sign * 20), () => tilt(0));
        r.left = await during(() => tilt(-sign * 20), () => tilt(0));
        r.arrowsHidden = await page.eval(`!document.querySelector('.touch-left').offsetWidth`);
        await quit();
        out[name] = r;
      }
      await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
      for (const [name, r] of Object.entries(out)) {
        expect(r.go.speed > 100, name + ': automatic gas did not accelerate', out);
        expect(r.right.steer > 0.5 && r.left.steer < -0.5, name + ': tilt did not steer both ways', out);
        expect(r.arrowsHidden, name + ': arrow buttons still shown while tilt works', out);
      }
      return out;
    });

    await test('set-up: map cards have outlines, an old custom map shows and races', async () => {
      // a custom map saved before D-009: oval data at the old width, stored the way the editor stores it
      await page.eval(`(async () => { const d = await (await fetch('maps/oval-raceway.json')).json(); d.id = 'old-custom'; d.meta.name = 'Old custom'; d.params.roadWidth = 100; localStorage.setItem('hgrc.maps.v1', JSON.stringify([d])); return true; })()`);
      try {
        await page.goto(BASE + '/');
        await page.waitFor('window.__hgrc && window.__hgrc.maps.length >= 7', 15000, 'maps incl. the custom one');
        await page.click('[data-mode=ai]');
        await page.waitFor(`document.querySelector('#screen-setup.active') && document.querySelectorAll('.map-item').length >= 7`, 10000, 'set-up cards');
        const cards = await page.eval(`[...document.querySelectorAll('.map-item')].map((b) => ({ id: b.dataset.id, path: !!b.querySelector('svg.map-thumb path'), custom: /custom/i.test(b.textContent) }))`);
        expect(cards.length >= 7 && cards.every((c) => c.path), 'every card has an outline', cards);
        expect(cards.find((c) => c.id === 'old-custom')?.custom, 'the custom map is marked', cards);
        const gfx = await page.eval(`({ auto: !!document.querySelector('#opt-quality option[value=auto]'), sky: !!document.getElementById('opt-sky'), fx: !!document.getElementById('opt-speedfx'), inDetails: !!document.querySelector('details#gfx #opt-quality') })`);
        expect(gfx.auto && gfx.sky && gfx.fx && gfx.inDetails, 'graphics options', gfx);
        await page.eval(`document.getElementById('gfx').open = true; true`);
        shots.push(await page.shot('setup.png'));
        await page.eval(`document.getElementById('gfx').open = false; true`);
        await page.eval(`window.__hgrcShow('menu')`);
        await startRace(page, { renderer: '2d', map: 'old-custom', ai: '1' });
        await racing();
        await page.key('ArrowUp', 'keyDown');
        await page.waitFor(`window.__hgrc.session.race.byId.get('P1').progress > -60`, 20000, 'driving on the old custom map');
        await page.key('ArrowUp', 'keyUp');
        const w = await page.eval('window.__hgrc.session.race.track.width');
        await quit();
        await page.click('#btn-quit').catch(() => {});
        return { cards: cards.length, width: w };
      } finally {
        await page.eval(`localStorage.removeItem('hgrc.maps.v1'); true`);
      }
    });

    await test('online: host and client in two tabs (WebRTC on this machine)', async () => {
      const host = page;
      const guest = await open('guest');
      await guest.goto(BASE + '/');
      await guest.waitFor('window.__hgrc && window.__hgrc.maps.length', 15000);
      await host.click('[data-mode=online]');
      await host.click('.map-item[data-id="oval-raceway"]');
      await host.set('#opt-renderer', '2d');
      await host.set('#ctl-0', 'keyboard');
      await host.set('#opt-ai', '2');
      await host.set('#opt-speed', 'slow'); // the host's race speed applies to everyone (D-011)
      await host.click('#btn-host');
      const code = await host.waitFor(`document.getElementById('room-code').textContent`, 10000, 'room code');
      await guest.click('[data-mode=online]');
      await guest.set('#opt-renderer', '2d');
      await guest.set('#ctl-0', 'keyboard');
      await guest.set('#opt-speed', 'fast'); // the guest's own choice is not used
      await guest.eval(`document.getElementById('join-code').value = ${JSON.stringify(code)}`);
      await guest.click('#btn-join');
      await host.waitFor(`document.querySelectorAll('#lobby li.on').length === 2`, 20000, 'guest connected');
      await host.click('#btn-start');
      const diag = (p) => p.eval(`({ screen: document.querySelector('.screen.active')?.id, error: document.getElementById('setup-error').textContent, status: document.getElementById('online-status').textContent, session: window.__hgrc.session ? window.__hgrc.session.role + ':' + window.__hgrc.session.race.phase : null })`);
      try {
        await host.waitFor(`window.__hgrc.session && window.__hgrc.session.role === 'host' && window.__hgrc.session.race.phase === 'racing'`, 30000, 'host racing');
      } catch (e) {
        throw new Error(e.message + ' host=' + JSON.stringify(await diag(host)) + ' guest=' + JSON.stringify(await diag(guest)));
      }
      await guest.waitFor(`window.__hgrc.session && window.__hgrc.session.role === 'client' && window.__hgrc.session.race.phase === 'racing'`, 10000, 'guest racing');
      await guest.send('Target.activateTarget', { targetId: guest.targetId }).catch(() => {});
      await guest.key('ArrowUp', 'keyDown');
      // 3 s of race time on the host, not wall time (see the split-screen case)
      const h0 = await host.eval('window.__hgrc.session.race.time');
      await host.waitFor(`window.__hgrc.session.race.time > ${h0 + 3}`, 60000, '3 s of host race time');
      const hostView = await host.eval(`(() => { const r = window.__hgrc.session.race; return r.cars.map(c => ({ id: c.id, kind: c.kind, progress: Math.round(c.progress) })); })()`);
      const guestView = await guest.eval(`(() => { const s = window.__hgrc.session; const r = s.race; return { me: s.players[0].carId, speed: r.speed, mul: r.speedMul, hudMax: s.hud.maxSpeed, cars: r.cars.map(c => ({ id: c.id, kind: c.kind, x: Math.round(c.x), progress: Math.round(c.progress) })) }; })()`);
      shots.push(await guest.shot('online-guest.png'));
      shots.push(await host.shot('online-host.png'));
      await guest.key('ArrowUp', 'keyUp');
      // online races can't pause, but the menu (for quitting) opens while the race goes on
      await guest.click('#btn-pause');
      const menu = await guest.eval(`({ open: !document.getElementById('pause').hidden, title: document.getElementById('pause-title').textContent, phase: window.__hgrc.session.race.phase })`);
      if (!menu.open || menu.title !== 'Online race' || menu.phase !== 'racing') throw new Error('online race menu: ' + JSON.stringify(menu));
      // later cases race at the default speed (both tabs share this origin's storage)
      await guest.eval(`(() => { const s = JSON.parse(localStorage.getItem('hgrc.settings.v1')); s.raceSpeed = 'medium'; localStorage.setItem('hgrc.settings.v1', JSON.stringify(s)); return true; })()`);
      // stop both races: windows left racing share the software GPU and starve later tests
      await guest.close();
      await host.goto('about:blank');
      const guestCarOnHost = hostView.find((c) => c.id === guestView.me);
      if (!guestCarOnHost || guestCarOnHost.progress < 100) throw new Error('guest input did not reach the host: ' + JSON.stringify({ hostView, guestView }));
      const aiOnGuest = guestView.cars.filter((c) => c.kind === 'ai');
      if (!aiOnGuest.some((c) => c.progress > 100)) throw new Error('guest did not receive snapshots: ' + JSON.stringify(guestView));
      expect(guestView.speed === 'slow' && guestView.mul === 0.6 && Math.abs(guestView.hudMax - 252) < 0.01, "the guest races at the host's speed", { speed: guestView.speed, mul: guestView.mul, hudMax: guestView.hudMax });
      return { code, hostView, guestMe: guestView.me, guestSpeed: guestView.speed, menu };
    });

    await test('map editor: draw a loop, route it, save and test drive', async () => {
      const ed = await open('editor');
      await ed.goto(BASE + '/editor.html');
      await ed.waitFor(`window.__editor && window.__editor.ready`, 15000, 'editor ready');
      const loaded = await ed.eval(`({ points: window.__editor.graph.points.length, segments: window.__editor.graph.segments.length })`);
      shots.push(await ed.shot('editor-oval.png'));
      await ed.click('#ed-new');
      await ed.waitFor(`window.__editor.graph.points.length === 0`, 3000, 'empty map');
      await ed.eval(`(() => { const e = window.__editor; e.view.x = 0; e.view.y = 0; e.view.zoom = 0.25; e.dirty = true; return true; })()`);
      const box = await ed.eval(`(() => { const r = document.getElementById('ed-canvas').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      // a 2000 x 1200 rectangle with a kink, drawn with five clicks and closed on the first point
      const pts = [[-1000, -600], [1000, -600], [1000, 600], [0, 900], [-1000, 600]].map(([x, y]) => [box.x + x * 0.25, box.y + y * 0.25]);
      for (const [x, y] of pts) await ed.mouse(x, y);
      await ed.mouse(pts[0][0], pts[0][1]);
      await ed.click('[data-tool=route]');
      for (const k of [0, 2, 3]) await ed.mouse(pts[k][0], pts[k][1]);
      await ed.eval(`(() => { const n = document.getElementById('m-name'); n.value = 'Smoke Test Loop'; n.dispatchEvent(new Event('change')); return true; })()`);
      const built = await ed.waitFor(`window.__editor.track && ({ points: window.__editor.graph.points.length, segments: window.__editor.graph.segments.length, length: Math.round(window.__editor.track.length), check: window.__editor.check.map(c => c.join(': ')) })`, 5000, 'track built');
      await ed.click('#ed-decor');
      shots.push(await ed.shot('editor-new-loop.png'));
      await ed.click('#ed-save');
      const saved = await ed.eval(`JSON.parse(localStorage.getItem('hgrc.maps.v1') || '[]').map(m => m.id)`);
      if (!saved.includes('smoke-test-loop')) throw new Error('map not saved: ' + JSON.stringify(saved));
      await ed.click('#ed-drive');
      await ed.waitFor(`location.pathname.endsWith('index.html') && document.querySelector('#screen-setup.active') && document.querySelector('.map-item[aria-checked=true]')?.dataset.id`, 15000, 'game set-up with the new map');
      await ed.set('#opt-renderer', '3d');
      await ed.set('#opt-quality', 'low'); // see startRace
      await ed.set('#opt-ai', '3');
      await ed.set('#ctl-0', 'keyboard');
      await ed.click('#btn-start');
      await ed.waitFor(`window.__hgrc.session && window.__hgrc.session.race.phase === 'racing'`, 20000, 'racing on the new map').catch(async (e) => {
        const why = await ed.eval(`(() => { const s = window.__hgrc.session; return { visibility: document.visibilityState, focus: document.hasFocus(), phase: s?.race.phase, time: s?.race.time, frame: s?.frame, paused: s?.paused, screen: document.querySelector('.screen.active')?.id }; })()`);
        throw new Error(e.message + ' ' + JSON.stringify(why));
      });
      await sleep(2500);
      shots.push(await ed.shot('test-drive-new-loop.png'));
      return { loaded, built, saved };
    });
    await test('classic pages still load from classic/', async () => {
      const cl = await open('classic');
      const out = {};
      for (const page of ['index.html', 'race.html', 'camera.html', 'phone.html', 'sim.html', 'world/index.html']) {
        const before = cl.exceptions.length;
        await cl.goto(`${BASE}/classic/${page}`);
        await sleep(page === 'world/index.html' ? 4000 : 2500);
        out[page] = { title: await cl.eval('document.title'), newExceptions: cl.exceptions.slice(before).map((e) => String(e).split('\n')[0]) };
      }
      shots.push(await cl.shot('classic-world-editor.png'));
      return out;
    });
  } finally {
    const outside = new Set();
    for (const p of pages) for (const u of p.requests) if (!u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:') && !u.startsWith('about:')) outside.add(u);
    const report = {
      date: DATE,
      chrome: version.product,
      node: process.version,
      passed: results.filter((r) => r.ok).length,
      failed: results.filter((r) => !r.ok).length,
      tests: results,
      pages: pages.map((p) => ({
        name: p.name,
        exceptions: p.exceptions,
        errors: p.console.filter((c) => /error/i.test(c.type)).map((c) => c.text.slice(0, 300)),
        warnings: p.console.filter((c) => /warn/i.test(c.type)).map((c) => c.text.slice(0, 200)).slice(0, 20),
        blockedRequests: p.blocked.length,
        requests: p.requests.length,
      })),
      requestsOutsideThisServer: [...outside],
      screenshots: shots,
    };
    writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2));
    if (EVIDENCE) {
      writeFileSync(join(ROOT, 'docs/evidence', `${DATE}-smoke.json`), JSON.stringify(report, null, 2) + '\n');
      for (const s of shots) copyFileSync(join(OUT, s), join(ROOT, 'docs/screenshots', `${DATE}_${s}`));
    }
    console.log(`\n${report.passed} passed, ${report.failed} failed. Report: ${PART === null ? '.smoke' : '.smoke/part-' + PART}/report.json`);
    for (const p of report.pages) if (p.exceptions.length || p.errors.length) console.log(`${p.name}: exceptions ${JSON.stringify(p.exceptions)} errors ${JSON.stringify(p.errors)}`);
    if (outside.size) console.log('Requests outside this server:', [...outside]);
    try {
      await cdp.send('Browser.close');
    } catch {
      chrome.kill();
    }
    server.kill();
    process.exitCode = report.failed ? 1 : 0;
  }
}

(process.argv.includes('--parts') ? runParts() : main()).catch((e) => {
  console.error(e);
  process.exit(1);
});
