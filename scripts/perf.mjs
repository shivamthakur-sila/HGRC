// Frame-rate measurement on this computer's real GPU (D-009 performance budget).
// Starts the game server and Chrome without software WebGL, runs hand tracking on Chrome's fake
// camera (no hands in the picture: palm detection on every frame, the tracker's most expensive
// path), then races a keyboard car with AI opponents at each quality level and samples the
// browser's frame intervals.
//
//   node scripts/perf.mjs --levels low,medium,high --map city-circuit --ai 5 --seconds 20 --out file.json
//   node scripts/perf.mjs ... --headful     a visible Chrome window, when headless can't reach the GPU
//   node scripts/perf.mjs ... --no-tracker  graphics only, for comparison (no hand tracking)
//   node scripts/perf.mjs ... --no-art      blocks the photo art (vendor/assets): the code-made look
//   node scripts/perf.mjs ... --query perfStep=4   extra query string for the game page
//
// Results go to --out (JSON) and are printed. Nothing is sent anywhere.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CDP, Page, findChrome, sleep } from './cdp.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, '.perf');
const PORT = 8766;
const CDP_PORT = 9456;
const BASE = `http://127.0.0.1:${PORT}`;

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : fallback;
}
const LEVELS = arg('levels', 'low,medium,high').split(',').map((s) => s.trim()).filter(Boolean);
const MAP = arg('map', 'city-circuit');
const AI = String(arg('ai', '5'));
const SECONDS = Math.max(3, Number(arg('seconds', '20')) || 20);
const HEADFUL = process.argv.includes('--headful');
const TRACKER = !process.argv.includes('--no-tracker');
const ART = !process.argv.includes('--no-art');
const QUERY = arg('query', '');
const OUT_FILE = arg('out', null);

/** In the page: samples requestAnimationFrame for `seconds`; fps, 95th-percentile frame time, tracker fps. */
const sampleFrames = (seconds) => `new Promise((done) => {
  const ts = [];
  const trackerFps = [];
  let lastTracker = 0;
  const step = (t) => {
    ts.push(t);
    const tr = window.__perfTracker;
    if (tr && t - lastTracker >= 1000) { trackerFps.push(tr.stats.fps); lastTracker = t; }
    if (t - ts[0] < ${seconds * 1000}) return void requestAnimationFrame(step);
    const d = [];
    for (let i = 1; i < ts.length; i++) d.push(ts[i] - ts[i - 1]);
    d.sort((a, b) => a - b);
    const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    done({
      fps: +((ts.length - 1) / ((ts[ts.length - 1] - ts[0]) / 1000)).toFixed(1),
      p95ms: +d[Math.floor(d.length * 0.95)].toFixed(1),
      frames: ts.length - 1,
      trackerFps: trackerFps.length ? +avg(trackerFps).toFixed(1) : null,
      detectMs: tr ? +tr.stats.detectMs.toFixed(1) : null,
    });
  };
  requestAnimationFrame(step);
})`;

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
      ...(HEADFUL ? [] : ['--headless=new']),
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${join(OUT, 'profile')}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--ignore-gpu-blocklist',
      '--window-size=1280,720',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  const stop = () => {
    chrome.kill();
    server.kill();
  };
  try {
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
    const page = await Page.open(cdp, 'perf', { outDir: OUT });
    if (!ART) await page.send('Network.setBlockedURLs', { urls: ['*vendor/assets/*'] });
    await page.goto(`${BASE}/index.html${QUERY ? '?' + QUERY : ''}`);
    await page.waitFor(`window.__hgrc && window.__hgrc.maps.length > 0`, 15000, 'map list');

    const gpu = await page.eval(`(() => {
      const gl = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
      if (!gl) return 'no WebGL';
      const e = gl.getExtension('WEBGL_debug_renderer_info');
      return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    })()`);
    if (/swiftshader|no webgl/i.test(gpu)) throw new Error(`not the real GPU (${gpu}): retry with --headful`);
    console.log('GPU:', gpu, '·', version.product);

    // hand tracking on the fake camera, as a hand player would have it during a race. Its own sample
    // is taken on the set-up screen: the menu draws a 3D scene in the 3D view (plan Task 14)
    let trackerOnly = null;
    if (TRACKER) {
      await page.click('[data-mode=ai]');
      await page.waitFor(`document.querySelector('#screen-setup.active')`, 10000, 'setup');
      await page.eval(`(async () => {
        const { HandTracker } = await import('/src/input/hands/handTracker.js');
        const t = new HandTracker();
        await t.load();
        await t.openCamera();
        t.start();
        window.__perfTracker = t;
        return true;
      })()`);
      await sleep(3000); // the tracker settles on GPU or CPU detection
      const framesBefore = await page.eval('window.__perfTracker.stats.frames');
      trackerOnly = await page.eval(sampleFrames(5));
      const trackerFrames = (await page.eval('window.__perfTracker.stats.frames')) - framesBefore;
      trackerOnly.delegate = await page.eval('window.__perfTracker.delegate');
      // a stalled tracker would make every tracker number below meaningless (KI-51)
      if (trackerFrames < 5) throw new Error(`hand tracking stalled: ${trackerFrames} frames in 5 s (${trackerOnly.delegate})`);
      console.log('tracker only (set-up screen):', JSON.stringify(trackerOnly));
      await page.click('[data-go=menu]');
      await page.waitFor(`document.querySelector('#screen-menu.active')`, 10000, 'menu');
    }

    const levels = {};
    for (const level of LEVELS) {
      await page.click('[data-mode=ai]');
      await page.waitFor(`document.querySelector('#screen-setup.active') && document.querySelectorAll('.map-item').length`, 10000, 'setup');
      await page.click(`.map-item[data-id="${MAP}"]`);
      await page.set('#opt-renderer', '3d');
      await page.set('#opt-quality', level);
      await page.set('#opt-ai', AI);
      await page.set('#ctl-0', 'keyboard');
      await page.click('#btn-start');
      await page.waitFor(`window.__hgrc.session && window.__hgrc.session.race.phase === 'racing'`, 30000, 'GO');
      await page.key('ArrowUp', 'keyDown');
      const r = await page.eval(sampleFrames(SECONDS));
      r.view = await page.eval(`window.__hgrc.session.view.kind`);
      r.art = await page.eval(`window.__hgrc.session.view.artLoaded === true`);
      // Auto quality: the ladder step the view ended on, and the step saved for the next race
      r.step = await page.eval(`window.__hgrc.session.view.step ?? null`);
      r.autoStep = await page.eval(`window.__hgrc.settings.autoStep ?? null`);
      await page.key('ArrowUp', 'keyUp');
      await page.shot(`race-${level}.png`);
      await page.click('#btn-pause');
      await page.click('#btn-quit');
      await page.waitFor(`document.querySelector('#screen-menu.active')`, 10000, 'menu');
      // a level given more than once (--levels auto,auto: Auto's next race starts at the saved step)
      const key = level in levels ? `${level}#${Object.keys(levels).filter((k) => k === level || k.startsWith(level + '#')).length + 1}` : level;
      levels[key] = r;
      console.log(key + ':', JSON.stringify(r));
    }
    if (TRACKER) await page.eval(`window.__perfTracker.close(), true`);

    const out = {
      date: new Date().toISOString().slice(0, 10),
      chrome: version.product,
      gpu,
      headful: HEADFUL,
      map: MAP,
      ai: Number(AI),
      seconds: SECONDS,
      tracker: TRACKER,
      artBlocked: !ART,
      query: QUERY || null,
      trackerOnly: trackerOnly && { fps: trackerOnly.trackerFps, detectMs: trackerOnly.detectMs, delegate: trackerOnly.delegate, pageFps: trackerOnly.fps },
      levels,
      note: "Chrome's fake camera shows no hands, so the tracker runs palm detection on every frame: its most expensive path, so this is a worst case for the tracker. fps = browser frames per second while racing; p95ms = 95th-percentile frame time; trackerFps = hand-tracking frames per second (averaged once a second).",
    };
    if (OUT_FILE) writeFileSync(resolve(ROOT, OUT_FILE), JSON.stringify(out, null, 2) + '\n');
    console.log(JSON.stringify(out, null, 2));
  } finally {
    stop();
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
