// End-to-end smoke test in headless Chrome, driven over the Chrome DevTools Protocol with Node's
// built-in WebSocket (no test framework or browser driver to install).
//
//   npm run smoke                 results and screenshots in .smoke/
//   npm run smoke -- --evidence   also copy them to docs/evidence and docs/screenshots (dated)
//   CHROME=/path/to/chrome npm run smoke
//
// Uses Chrome's fake camera (a test pattern, no real hands), so it checks that hand tracking
// loads and runs, not how well it tracks real hands.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync, rmSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, '.smoke');
const EVIDENCE = process.argv.includes('--evidence');
// Local calendar date, so evidence files match the local dates used in docs/JOURNEY.md.
const DATE = new Date().toLocaleDateString('sv-SE');
const PORT = 8765;
const CDP_PORT = 9455;
const BASE = `http://127.0.0.1:${PORT}`;

function findChrome() {
  const candidates = [
    process.env.CHROME,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Set();
    ws.addEventListener('message', (e) => {
      const msg = JSON.parse(e.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else for (const l of this.listeners) l(msg);
    });
  }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });
    return new CDP(ws);
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP timeout: ${method}`));
        }
      }, 60000);
    });
  }
}

class Page {
  constructor(cdp, sessionId, name) {
    this.cdp = cdp;
    this.sid = sessionId;
    this.name = name;
    this.console = [];
    this.exceptions = [];
    this.requests = [];
    this.blocked = [];
    this.loaded = false;
    cdp.listeners.add((m) => {
      if (m.sessionId !== this.sid) return;
      if (m.method === 'Runtime.consoleAPICalled') this.console.push({ type: m.params.type, text: m.params.args.map((a) => a.value ?? a.description ?? '').join(' ') });
      if (m.method === 'Runtime.exceptionThrown') this.exceptions.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
      if (m.method === 'Log.entryAdded') this.console.push({ type: 'log:' + m.params.entry.level, text: m.params.entry.text });
      if (m.method === 'Network.requestWillBeSent') this.requests.push(m.params.request.url.slice(0, 160));
      if (m.method === 'Network.loadingFailed' && m.params.blockedReason) this.blocked.push({ reason: m.params.blockedReason, id: m.params.requestId });
      if (m.method === 'Page.loadEventFired') this.loaded = true;
      if (m.method === 'Page.javascriptDialogOpening') {
        this.dialogs = (this.dialogs || 0) + 1;
        this.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
      }
    });
  }
  static async open(cdp, name) {
    // own window per page, so that every page stays visible and keeps animating
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', newWindow: true });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const p = new Page(cdp, sessionId, name);
    p.targetId = targetId;
    for (const d of ['Runtime', 'Page', 'Log', 'Network']) await p.send(d + '.enable');
    await p.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    return p;
  }
  send(method, params) {
    return this.cdp.send(method, params, this.sid);
  }
  async close() {
    await this.cdp.send('Target.closeTarget', { targetId: this.targetId }).catch(() => {});
  }
  async goto(url) {
    this.loaded = false;
    await this.send('Page.navigate', { url });
    const t = Date.now();
    while (!this.loaded && Date.now() - t < 30000) await sleep(100);
    if (!this.loaded) throw new Error(`${this.name}: load timeout for ${url}`);
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`${this.name}: eval failed: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
    return r.result.value;
  }
  async waitFor(expression, timeout = 20000, label = expression) {
    const t = Date.now();
    let last;
    while (Date.now() - t < timeout) {
      try {
        last = await this.eval(expression);
        if (last) return last;
      } catch (e) {
        last = e.message;
      }
      await sleep(150);
    }
    throw new Error(`${this.name}: timed out waiting for ${label} (last: ${JSON.stringify(last)})`);
  }
  async key(code, type) {
    const keys = { ArrowUp: [38, 'ArrowUp'], ArrowLeft: [37, 'ArrowLeft'], ArrowRight: [39, 'ArrowRight'], Escape: [27, 'Escape'], KeyW: [87, 'w'] };
    const [vk, key] = keys[code];
    await this.send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  }
  async shot(file) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(OUT, file), Buffer.from(data, 'base64'));
    return file;
  }
  async mouse(x, y, button = 'left') {
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
      await this.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : button, buttons: type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 });
    }
    await sleep(60);
  }
  async click(sel) {
    await this.eval(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error('no element ${sel}'); el.click(); return true; })()`);
  }
  async set(sel, value) {
    await this.eval(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  }
}

const results = [];
async function test(name, fn) {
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
    const p = await Page.open(cdp, name);
    pages.push(p);
    return p;
  };

  const shots = [];
  try {
    const page = await open('main');
    await test('menu loads with bundled maps', async () => {
      await page.goto(BASE + '/');
      const n = await page.waitFor('window.__hgrc && window.__hgrc.maps.length', 15000, 'map list');
      shots.push(await page.shot('menu.png'));
      return { maps: n };
    });

    const startRace = async (p, { renderer, ai = '3', map = 'oval-raceway', control = 'keyboard', mode = 'ai' }) => {
      await p.click(`[data-mode=${mode}]`);
      await p.waitFor(`document.querySelector('#screen-setup.active') && document.querySelectorAll('.map-item').length`, 10000, 'setup');
      await p.click(`.map-item[data-id="${map}"]`);
      await p.set('#opt-renderer', renderer);
      if (mode !== 'trial') await p.set('#opt-ai', ai);
      await p.set('#ctl-0', control);
      await p.click('#btn-start');
    };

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
      // test hook: put the player on the last lap's finishing stretch so the race ends quickly
      await page.eval(`(() => { const r = window.__hgrc.session.race; const me = r.byId.get('P1'); me.lap = r.track.laps; me.lapsDone = r.track.laps - 1; return true; })()`);
      await page.waitFor(`document.querySelector('#screen-results.active')`, 15000, 'results screen');
      const rows = await page.eval(`document.querySelectorAll('#results-body tr').length`);
      shots.push(await page.shot('results.png'));
      return { paused, rows };
    });

    await test('race in the 3D view (WebGL via SwiftShader)', async () => {
      await page.click('#btn-menu');
      await startRace(page, { renderer: '3d', ai: '5', map: 'city-circuit' });
      await page.waitFor(`window.__hgrc.session && window.__hgrc.session.race.phase === 'racing'`, 20000, 'GO');
      await page.key('ArrowUp', 'keyDown');
      await sleep(3500);
      const st = await page.eval(`(() => { const s = window.__hgrc.session; const me = s.race.byId.get('P1'); return { view: s.view.kind, progress: Math.round(me.progress), drawCalls: s.view.renderer ? s.view.renderer.info.render.calls : null, triangles: s.view.renderer ? s.view.renderer.info.render.triangles : null }; })()`);
      shots.push(await page.shot('race-3d-city.png'));
      await page.key('ArrowUp', 'keyUp');
      if (st.view !== '3d') throw new Error('3D view did not start: ' + JSON.stringify(st));
      return st;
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

    await test('mirror AR over the camera image; a solo race pauses when hands are lost', async () => {
      await page.click('[data-mode=ai]');
      await page.waitFor(`document.querySelector('#screen-setup.active')`, 5000);
      await page.click('.map-item[data-id="oval-raceway"]');
      await page.set('#opt-renderer', '3d');
      await page.set('#opt-ai', '3');
      await page.set('#ctl-0', 'hands');
      await page.eval(`(() => { const c = document.getElementById('opt-ar'); c.checked = true; c.dispatchEvent(new Event('change')); return true; })()`);
      await page.click('#btn-start');
      await page.waitFor(`document.querySelector('#screen-calib.active') && window.__hgrc.tracker && window.__hgrc.tracker.stats.frames > 3`, 60000, 'calibration with camera');
      // test hook: the fake camera shows no hands, so press "Calibrate and race" directly
      await page.eval(`(() => { const b = document.getElementById('calib-go'); b.disabled = false; b.click(); return true; })()`);
      await page.waitFor(`window.__hgrc.session && window.__hgrc.session.race.phase === 'racing'`, 20000, 'GO');
      await page.waitFor(`!document.getElementById('pause').hidden`, 8000, 'hands-lost pause');
      const st = await page.eval(`({ title: document.getElementById('pause-title').textContent, paused: window.__hgrc.session.paused, ar: !document.getElementById('ar-layer').hidden, video: !!document.querySelector('#ar-layer video'), transparent: window.__hgrc.session.view.ar === true, speed: Math.round(window.__hgrc.session.race.byId.get('P1').speed) })`);
      shots.push(await page.shot('mirror-ar-hands-lost.png'));
      await page.click('#btn-quit');
      await page.eval(`(() => { const s = JSON.parse(localStorage.getItem('hgrc.settings.v1')); s.ar = false; s.controls[0] = 'keyboard'; localStorage.setItem('hgrc.settings.v1', JSON.stringify(s)); window.__hgrc.settings.ar = false; window.__hgrc.settings.controls[0] = 'keyboard'; return true; })()`);
      if (!st.paused || !st.ar || !st.video) throw new Error(JSON.stringify(st));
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
      await page.set('#ctl-0', 'keyboard');
      await page.set('#ctl-1', 'keyboard');
      await page.click('#btn-start');
      await page.waitFor(`window.__hgrc.session && window.__hgrc.session.race.phase === 'racing'`, 20000, 'GO');
      await page.key('KeyW', 'keyDown');
      await page.key('ArrowUp', 'keyDown');
      await sleep(3000);
      await page.key('KeyW', 'keyUp');
      await page.key('ArrowUp', 'keyUp');
      const st = await page.eval(`(() => { const r = window.__hgrc.session.race; return { p1: Math.round(r.byId.get('P1').progress), p2: Math.round(r.byId.get('P2').progress), views: window.__hgrc.session.players.length }; })()`);
      shots.push(await page.shot('split-screen.png'));
      await page.click('#btn-pause');
      await page.click('#btn-quit');
      if (st.p1 < 100 || st.p2 < 100) throw new Error('a player did not move: ' + JSON.stringify(st));
      return st;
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
      await host.click('#btn-host');
      const code = await host.waitFor(`document.getElementById('room-code').textContent`, 10000, 'room code');
      await guest.click('[data-mode=online]');
      await guest.set('#opt-renderer', '2d');
      await guest.set('#ctl-0', 'keyboard');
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
      await sleep(3000);
      const hostView = await host.eval(`(() => { const r = window.__hgrc.session.race; return r.cars.map(c => ({ id: c.id, kind: c.kind, progress: Math.round(c.progress) })); })()`);
      const guestView = await guest.eval(`(() => { const s = window.__hgrc.session; const r = s.race; return { me: s.players[0].carId, cars: r.cars.map(c => ({ id: c.id, kind: c.kind, x: Math.round(c.x), progress: Math.round(c.progress) })) }; })()`);
      shots.push(await guest.shot('online-guest.png'));
      shots.push(await host.shot('online-host.png'));
      await guest.key('ArrowUp', 'keyUp');
      // online races can't pause, but the menu (for quitting) opens while the race goes on
      await guest.click('#btn-pause');
      const menu = await guest.eval(`({ open: !document.getElementById('pause').hidden, title: document.getElementById('pause-title').textContent, phase: window.__hgrc.session.race.phase })`);
      if (!menu.open || menu.title !== 'Online race' || menu.phase !== 'racing') throw new Error('online race menu: ' + JSON.stringify(menu));
      // stop both races: windows left racing share the software GPU and starve later tests
      await guest.close();
      await host.goto('about:blank');
      const guestCarOnHost = hostView.find((c) => c.id === guestView.me);
      if (!guestCarOnHost || guestCarOnHost.progress < 100) throw new Error('guest input did not reach the host: ' + JSON.stringify({ hostView, guestView }));
      const aiOnGuest = guestView.cars.filter((c) => c.kind === 'ai');
      if (!aiOnGuest.some((c) => c.progress > 100)) throw new Error('guest did not receive snapshots: ' + JSON.stringify(guestView));
      return { code, hostView, guestMe: guestView.me, menu };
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
    console.log(`\n${report.passed} passed, ${report.failed} failed. Report: .smoke/report.json`);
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

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
