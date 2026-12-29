// Menu, race set-up, hand calibration, results and settings for index.html.
import { loadMap, parseMapText } from '../maps/format.js';
import { Track } from '../maps/track.js';
import { trackOutline } from '../maps/outline.js';
import { outlineSvg } from '../ui/mapCard.js';
import { KeyboardInput, keyState } from '../input/keyboard.js';
import { GamepadInput } from '../input/gamepad.js';
import { TouchTiltInput, requestMotionPermission } from '../input/touch.js';
import { HandInput, drawHandPreview } from '../input/hands/handInput.js';
import { autoStart, handChecklist, heldStill } from '../input/hands/checklist.js';
import { lockToSensitivity, sensitivityToLock } from '../input/hands/handSteering.js';
import { sharedTracker } from '../input/hands/handTracker.js';
import { Sound } from '../audio/sound.js';
import { GameSession } from './session.js';
import { aiEntrants, buildRace } from './raceSetup.js';
import { loadSettings, saveSettings, listCustomMaps, saveCustomMap, loadGhost, saveGhost, clearAll } from './storage.js';
import { formatTime, ordinal } from '../ui/hud.js';
import { OnlineHost, OnlineClient } from '../net/online.js';
import { parseIceServers } from '../net/peer.js';

const $ = (id) => document.getElementById(id);
const HUMAN_COLORS = ['#ffb020', '#3fd8ff', '#f5e663', '#ff6fd8'];
const CONTROLS = [
  ['keyboard', 'Keyboard'],
  ['hands', 'Hands: two-hand wheel (camera)'],
  ['hand-one', 'Hand: one hand (camera)'],
  ['hand-left', 'Hand: one hand, left half of the camera'],
  ['hand-right', 'Hand: one hand, right half of the camera'],
  ['gamepad0', 'Gamepad 1'],
  ['gamepad1', 'Gamepad 2'],
  ['tilt', 'Phone: tilt + touch buttons'],
  ['touch', 'Touch buttons'],
];
const isHands = (c) => c === 'hands' || c.startsWith('hand-');

// ?perfStep=N (0-5) forces a step of Auto quality's ladder in every 3D race, for scripts/perf.mjs only
const PERF_STEP = (() => {
  const v = new URLSearchParams(location.search).get('perfStep');
  const n = v === null || v === '' ? NaN : Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 5 ? n : null;
})();

const state = {
  settings: loadSettings(),
  maps: [],
  builtin: null, // bundled maps, once maps/index.json has arrived (loadMapIndex)
  selected: null,
  mode: 'ai',
  session: null,
  last: null, // last race config, for "race again"
  host: null,
  client: null,
  tracker: null,
  inputs: null,
};
window.__hgrc = state; // for the automated smoke test (scripts/smoke.mjs)

const sound = new Sound(state.settings.volume);
const unlock = () => sound.unlock();
window.addEventListener('pointerdown', unlock);
window.addEventListener('keydown', unlock);

// ---------------- screens ----------------
function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('active', s.id === 'screen-' + id);
  keyState.capture = id === 'game';
  const first = document.querySelector(`#screen-${id} button, #screen-${id} a`);
  if (id !== 'game') first?.focus({ preventScroll: true });
  if (id === 'menu') startMenuScene();
  else stopMenuScene();
}

// ---------------- the menu's 3D scene (attract.js) ----------------
// Six AI cars race on Oval Raceway behind the menu, in the 3D view only. Leaving the menu stops it
// and releases its WebGL context; each start uses a fresh canvas.
const menuScene = { token: 0, handle: null };

async function startMenuScene() {
  if (menuScene.handle) return;
  const token = ++menuScene.token; // leaving the menu while this loads cancels it
  const s = state.settings;
  const entry = state.builtin?.find((m) => m.id === 'oval-raceway');
  if (s.renderer !== '3d' || state.session?.running || !entry) return;
  try {
    const [view3d, attract] = await Promise.all([import('../render/view3d.js'), import('./attract.js')]);
    if (token !== menuScene.token || !view3d.webglAvailable()) return;
    const step = s.autoStep ?? (matchMedia('(pointer: coarse)').matches ? 5 : 0);
    const quality = s.quality === 'auto' ? (step >= 5 ? 'low' : 'medium') : s.quality;
    const data = await mapData(entry);
    // the menu always shows the day sky (plan Task 16); the art is cached in art.js, so the first
    // day race after the menu starts without downloading it
    const art = quality === 'low' ? null : await (await import('../render/art.js')).loadArt({ sky: 'day' });
    if (token !== menuScene.token) return;
    const old = $('menu-scene');
    const canvas = old.cloneNode(false);
    old.replaceWith(canvas);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    menuScene.handle = attract.startAttract(canvas, { data, quality, art, still });
  } catch (e) {
    console.warn('The menu scene could not start', e);
  }
}

function stopMenuScene() {
  menuScene.token++;
  menuScene.handle?.stop();
  menuScene.handle = null;
}

window.__hgrcShow = show; // test hook: shows a screen without its set-up (scripts/smoke.mjs screen-fit checks)

document.addEventListener('click', (e) => {
  const go = e.target.closest('[data-go]');
  if (go) {
    if (go.dataset.go === 'menu') {
      leaveOnline();
      releaseCamera();
    }
    if (go.dataset.go === 'settings') fillSettings();
    show(go.dataset.go);
  }
  const mode = e.target.closest('[data-mode]');
  if (mode) openSetup(mode.dataset.mode);
});

// ---------------- maps ----------------
async function loadMapIndex() {
  try {
    const res = await fetch('maps/index.json');
    const idx = await res.json();
    state.builtin = idx.maps.map((m) => ({ ...m, builtin: true }));
  } catch (e) {
    state.builtin = [];
    $('setup-error').textContent = 'Could not load maps/index.json. Start the game with "npm start" (see README).';
  }
  refreshMaps();
  fillLaps(); // the set-up screen may already be open
}

/** Outline and length of a custom map for its card, built once per version of the map. */
const customShapes = new Map();
function customShape(d) {
  const key = d.id + '|' + JSON.stringify(d.track) + '|' + (d.graph?.points?.length || 0) + '|' + (d.params?.roadWidth || '');
  let v = customShapes.get(key);
  if (!v) {
    try {
      const l = loadMap(d, { generateDecor: false });
      const t = new Track(l.graph, l.trackSpec, l.params);
      v = { outline: trackOutline(t), length: Math.round(t.length) };
    } catch {
      v = { outline: [], length: 0 }; // a broken route still gets a (blank) card
    }
    customShapes.set(key, v);
  }
  return v;
}

function refreshMaps() {
  const custom = listCustomMaps().map((d) => ({ id: d.id, name: d.meta.name, description: d.meta.description || 'Custom map', type: d.track.type, laps: d.track.laps || 1, custom: true, data: d, attribution: d.meta.attribution || '', ...customShape(d) }));
  // a mode can be chosen before the bundled maps arrive: list the custom ones until then (the
  // list is drawn again when they come) and keep the saved choice
  state.maps = [...(state.builtin || []), ...custom];
  if (state.builtin && !state.maps.find((m) => m.id === state.settings.mapId)) state.settings.mapId = state.maps[0]?.id;
  renderMapList();
}

function renderMapList() {
  const list = $('map-list');
  list.innerHTML = '';
  for (const m of state.maps) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'map-item';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(m.id === state.settings.mapId));
    b.dataset.id = m.id;
    const kind = m.type === 'circuit' ? `circuit · ${m.laps} laps` : 'sprint';
    const len = m.length ? ` · ${(m.length / 10000).toFixed(1)} km` : '';
    b.innerHTML = `${outlineSvg(m.outline, m.type === 'circuit')}<span class="map-text"><b></b><small class="map-meta"></small><small class="map-desc"></small>${m.attribution ? '<small class="attr"></small>' : ''}</span>${m.difficulty ? '<span class="chip"></span>' : ''}`;
    b.querySelector('b').textContent = m.name + (m.custom ? ' · Custom' : '');
    b.querySelector('.map-meta').textContent = kind + len;
    b.querySelector('.map-desc').textContent = m.description || '';
    b.title = [m.description, m.attribution].filter(Boolean).join('\n');
    if (m.attribution) b.querySelector('.attr').textContent = m.attribution;
    if (m.difficulty) {
      const chip = b.querySelector('.chip');
      chip.textContent = m.difficulty;
      chip.dataset.level = m.difficulty;
    }
    b.addEventListener('click', () => {
      if (state.mode === 'online' && state.client) return;
      state.settings.mapId = m.id;
      renderMapList();
      fillLaps();
    });
    list.appendChild(b);
  }
}

$('map-file').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const data = parseMapText(await f.text());
    // a file with the id of a bundled map would be hidden behind it: keep it as a separate map
    if (state.maps.some((m) => m.id === data.id && !m.data)) data.id += '-custom';
    const loaded = loadMap(data, { generateDecor: false });
    new Track(loaded.graph, loaded.trackSpec, loaded.params); // throws when the route is broken
    saveCustomMap(data);
    state.settings.mapId = data.id;
    refreshMaps();
    fillLaps();
    $('setup-error').textContent = '';
  } catch (err) {
    $('setup-error').textContent = 'That map could not be loaded:\n' + err.message;
  }
  e.target.value = '';
});

async function mapData(entry) {
  if (entry.data) return entry.data;
  const res = await fetch('maps/' + entry.file);
  if (!res.ok) throw new Error(`Could not load map ${entry.file} (${res.status}).`);
  return res.json();
}

// ---------------- set-up ----------------
function currentMap() {
  return state.maps.find((m) => m.id === state.settings.mapId) || state.maps[0];
}

function fillLaps() {
  const m = currentMap();
  const sel = $('opt-laps');
  sel.innerHTML = '';
  const circuit = m?.type === 'circuit';
  $('row-laps').hidden = !circuit;
  if (!circuit) return;
  for (const n of [1, 2, 3, 4, 5, 8]) {
    const o = document.createElement('option');
    o.value = n;
    o.textContent = n + (n === m.laps ? ' (map default)' : '');
    sel.appendChild(o);
  }
  // a lap count chosen earlier only applies to the map it was chosen for
  sel.value = String((state.settings.lapsFor === m.id && state.settings.laps) || m.laps);
  if (!sel.value) sel.value = String(m.laps);
}

function openSetup(mode) {
  state.mode = mode;
  const s = state.settings;
  $('setup-title').textContent = { ai: 'Race against AI', split: 'Split screen', online: 'Online with friends', trial: 'Time trial' }[mode];
  $('setup-error').textContent = '';
  const players = mode === 'split' ? 2 : 1;
  const maxAi = mode === 'split' ? 6 : mode === 'online' ? 4 : 7;
  const ai = $('opt-ai');
  ai.innerHTML = '';
  for (let i = 0; i <= maxAi; i++) ai.add(new Option(String(i), String(i)));
  ai.value = String(Math.min(s.aiCount, maxAi));
  $('opt-diff').value = s.difficulty;
  $('opt-classic').checked = s.classicBrain;
  $('opt-items').checked = s.items;
  $('opt-speed').value = s.raceSpeed;
  if (!$('opt-speed').value) $('opt-speed').value = 'medium';
  $('opt-renderer').value = s.renderer;
  $('opt-quality').value = s.quality;
  $('opt-sky').value = s.sky || 'day';
  $('opt-speedfx').value = s.speedFx || (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'off' : 'on');
  $('opt-ar').checked = s.ar;
  // the photo art is optional (npm run vendor fetches it): say so here when it is missing
  const note = $('gfx-note');
  note.hidden = true;
  import('../render/art.js').then((m) => m.artAvailable()).then((ok) => {
    note.hidden = ok;
    note.textContent = ok ? '' : 'Photo graphics files are missing: run npm run vendor. Using the simple look.';
  }, () => {});
  for (const id of ['row-ai', 'row-diff', 'row-classic', 'row-items']) $(id).hidden = mode === 'trial';
  $('row-ar').hidden = mode === 'split';
  const rows = $('player-rows');
  rows.innerHTML = '';
  for (let i = 0; i < players; i++) {
    const row = document.createElement('div');
    row.className = 'player-row';
    const label = document.createElement('label');
    label.textContent = `${s.names[i] || 'Player ' + (i + 1)}: `;
    const sel = document.createElement('select');
    sel.id = 'ctl-' + i;
    for (const [v, t] of CONTROLS) sel.add(new Option(t, v));
    sel.value = s.controls[i] || 'keyboard';
    label.appendChild(sel);
    row.appendChild(label);
    const hint = document.createElement('small');
    hint.className = 'fineprint';
    hint.textContent = mode === 'split' ? (i === 0 ? 'Keyboard: WASD + Space' : 'Keyboard: arrows + Enter') : 'Keyboard: arrows or WASD + Space';
    row.appendChild(hint);
    rows.appendChild(row);
  }
  $('online-box').hidden = mode !== 'online';
  $('btn-start').hidden = mode === 'online';
  $('btn-start').textContent = 'Start';
  if (mode === 'online') resetOnlineUi();
  refreshMaps();
  fillLaps();
  show('setup');
}

// Choosing Auto again starts it over: the step it saved may come from one slow moment long ago,
// and Auto never steps back up by itself.
$('opt-quality').addEventListener('change', (e) => {
  if (e.target.value === 'auto') state.settings.autoStep = null;
});

function readSetup() {
  const s = state.settings;
  s.aiCount = Number($('opt-ai').value);
  s.difficulty = $('opt-diff').value;
  s.classicBrain = $('opt-classic').checked;
  s.items = $('opt-items').checked;
  s.raceSpeed = $('opt-speed').value;
  s.renderer = $('opt-renderer').value;
  s.quality = $('opt-quality').value;
  s.sky = $('opt-sky').value;
  s.speedFx = $('opt-speedfx').value;
  s.ar = $('opt-ar').checked;
  const m = currentMap();
  s.laps = m?.type === 'circuit' ? Number($('opt-laps').value) || m.laps : 0;
  s.lapsFor = m?.id;
  const players = state.mode === 'split' ? 2 : 1;
  for (let i = 0; i < players; i++) s.controls[i] = $('ctl-' + i).value;
  saveSettings(s);
  let controls = s.controls.slice(0, players);
  // two camera players share one camera: each uses one hand on their half of the image
  if (players === 2 && controls.every(isHands)) controls = ['hand-left', 'hand-right'];
  return { controls, players };
}

$('btn-start').addEventListener('click', async () => {
  if (state.mode === 'online') {
    if (state.host) hostStart();
    return;
  }
  const btn = $('btn-start');
  btn.disabled = true;
  $('setup-error').textContent = '';
  try {
    const { controls } = readSetup();
    const cfg = { mode: state.mode, controls, mapId: state.settings.mapId };
    state.last = cfg;
    await prepareInputs(controls, { screen: true, then: () => startLocal(cfg) });
  } catch (e) {
    $('setup-error').textContent = e.message;
    show('setup');
  } finally {
    btn.disabled = false;
  }
});

// ---------------- inputs ----------------
async function makeInputs(controls) {
  const handsNeeded = controls.reduce((n, c) => n + (c === 'hands' ? 2 : isHands(c) ? 1 : 0), 0);
  let tracker = null;
  if (handsNeeded) {
    tracker = sharedTracker(Math.max(2, handsNeeded));
    state.tracker = tracker;
  }
  const h = state.settings.hands;
  const inputs = [];
  for (const [i, c] of controls.entries()) {
    if (c === 'keyboard') inputs.push(new KeyboardInput(controls.length > 1 ? (i === 0 ? 'wasd' : 'arrows') : 'any'));
    else if (c === 'hands') inputs.push(Object.assign(new HandInput(tracker, { scheme: 'two', throttle: h.throttle, fullLockDeg: h.fullLockDeg, deadZoneDeg: h.deadZoneDeg, invert: h.invert }), { tracker }));
    else if (isHands(c)) {
      const side = c === 'hand-left' ? 'left' : c === 'hand-right' ? 'right' : 'any';
      // one hand turns less comfortably than a wheel: 35° at the default 45° setting
      const fullLockDeg = Math.round((h.fullLockDeg * 35) / 45);
      inputs.push(Object.assign(new HandInput(tracker, { scheme: 'one', side, throttle: h.throttle === 'pinch' ? 'auto' : h.throttle, fullLockDeg, deadZoneDeg: h.deadZoneDeg, invert: h.invert }), { tracker }));
    } else if (c.startsWith('gamepad')) inputs.push(new GamepadInput(Number(c.slice(7))));
    else if (c === 'tilt' || c === 'touch') {
      let useTilt = c === 'tilt';
      if (useTilt && (await requestMotionPermission()) !== 'granted') useTilt = false;
      inputs.push(new TouchTiltInput($('screen-game'), { useTilt }));
    }
  }
  return { inputs, tracker };
}

function disposeInputs() {
  for (const i of state.inputs || []) i.dispose();
  state.inputs = null;
}

/** Creates the inputs; with hands, opens the camera (and shows the check screen when asked). */
async function prepareInputs(controls, { screen, then }) {
  disposeInputs();
  const { inputs, tracker } = await makeInputs(controls);
  state.inputs = inputs;
  if (!tracker) return then();
  if (!screen) {
    await tracker.load();
    if (!tracker.video) await tracker.openCamera();
    tracker.start();
    return then();
  }
  show('calib');
  const status = $('calib-status');
  const go = $('calib-go');
  go.disabled = true;
  let stop = false;
  let calibrating = false;
  let calibrated = false;
  let calibration = 0; // counts calibrations, so a dropped one can't start the race
  const handInputs = inputs.filter((i) => i.kind === 'hands');
  // the checklist and wording follow the scheme: one hand (tilt the knuckles) or the two-hand wheel
  const oneHand = handInputs.length === 1 && handInputs[0].steering.opts.scheme === 'one';
  $('calib-text').textContent = oneHand
    ? 'Hold one hand up, open and level, with your palm or the back of your hand to the camera: the race starts by itself. Tilt it to steer, close it to brake.'
    : 'Hold both hands up, open and level, as if resting them on a steering wheel: the race starts by itself. Turn them together to steer, close them to brake.';
  const list = $('calib-list');
  list.querySelector('[data-check=seen]').textContent = oneHand ? 'Your hand seen' : 'Both hands seen';
  list.querySelector('[data-check=level]').textContent = oneHand ? 'Hand level' : 'Hands level';
  for (const li of list.children) li.classList.remove('done');
  const cleanup = () => {
    stop = true;
  };
  $('calib-back').onclick = () => {
    cleanup();
    releaseCamera(); // don't leave the camera and hand detection running on the set-up screen
    show('setup');
  };
  $('calib-keyboard').onclick = () => {
    cleanup();
    tracker.close();
    const kb = controls.map((c, i) => (isHands(c) ? 'keyboard' : c));
    if (state.last) state.last.controls = kb;
    prepareInputs(kb, { screen: false, then });
  };
  // Hands-free start (D-011): the button needs a hand off the camera, which un-ticks the list, so
  // holding the hands level starts it too. ?handlog records on this screen, so it waits for the button.
  const debugLog = new URLSearchParams(location.search).has('handlog');
  let auto = null; // autoStart() state
  let autoRun = false; // this calibration started by itself: it stops again if the hands turn or go away
  let steady = true; // that has not happened, as of the last frame
  let from = []; // the hands' tilts when calibration began
  const tilts = (outs) => outs.map((o, i) => ({ tracked: o.tracked, tiltDeg: handInputs[i].steering.tiltDeg, oneHand: handInputs[i].steering.opts.scheme === 'one' }));
  const beginCalibration = (byItself) => {
    calibrating = true;
    autoRun = byItself;
    go.disabled = true;
    const t = performance.now();
    steady = true;
    from = tilts(handInputs.map((i) => i.poll(t)));
    for (const hi of handInputs) hi.steering.startCalibration(t);
    status.textContent = 'Hold still… calibrating';
    // calibration needs about 1 s of hand frames (up to 3 s on a slow tracker)
    const run = ++calibration;
    const wait = () => {
      if (stop || calibration !== run) return;
      if (handInputs.some((hi) => hi.steering.calibrating) && performance.now() - t < 3500) return void setTimeout(wait, 50);
      if (autoRun && !steady) return void setTimeout(wait, 50); // turned or gone just now: the loop below decides
      calibrated = true; // tick the last item, then go
      list.querySelector('[data-check=calibrated]').classList.add('done');
      setTimeout(() => {
        if (stop) return; // Back or "Use keyboard instead" in the last moment
        cleanup();
        then();
      }, 350);
    };
    setTimeout(wait, 1000);
  };
  go.onclick = () => beginCalibration(false);
  try {
    status.textContent = 'Loading hand tracking…';
    await tracker.load((m) => (status.textContent = m));
    if (stop) return; // left this screen while loading: the camera stays off
    status.textContent = 'Starting camera…';
    if (!tracker.video) await tracker.openCamera();
    if (stop) return;
    tracker.start();
  } catch (e) {
    status.textContent = e.message;
    return;
  }
  // debug: ?handlog records the hand points for replaying steering problems (handLog.js)
  if (debugLog) import('../input/hands/handLog.js').then((m) => m.startHandLog(tracker, handInputs.map((i) => i.steering)));
  const canvas = $('calib-canvas');
  const ctx = canvas.getContext('2d');
  const loop = () => {
    if (stop) return;
    requestAnimationFrame(loop);
    drawHandPreview(ctx, tracker, handInputs.map((i) => i.steering));
    const now = performance.now();
    const outs = handInputs.map((i) => i.poll(now));
    const steer = outs[0]?.steer || 0;
    const bar = $('calib-steer');
    bar.style.left = steer < 0 ? 50 + steer * 50 + '%' : '50%';
    bar.style.width = Math.abs(steer) * 50 + '%';
    const hands = tilts(outs);
    const check = handChecklist(hands, { calibrating, calibrated });
    for (const li of list.children) li.classList.toggle('done', !!check[li.dataset.check]);
    if (calibrating) {
      if (!autoRun || calibrated) return;
      steady = heldStill(hands, from);
      auto = autoStart(auto, steady, now); // allows the same short gaps as the hold before it
      if (auto.since !== null) return;
      // the hands turned or went away while it calibrated by itself: back to waiting for them
      calibration++;
      calibrating = false;
      auto = null;
      for (const hi of handInputs) hi.steering.cancelCalibration();
      return;
    }
    const ok = check.seen;
    go.disabled = !check.ready;
    auto = debugLog ? null : autoStart(auto, check.ready, now);
    if (auto?.go) return beginCalibration(true);
    const need = handInputs.map((i) => (i.steering.opts.scheme === 'one' ? `one hand on the ${i.steering.opts.side === 'any' ? 'camera' : i.steering.opts.side + ' side'}` : 'both hands')).join(' and ');
    status.textContent = ok
      ? `Tracking: ${outs.map((o) => o.quality).join(', ')} · ${tracker.stats.fps} fps · ${tracker.delegate}. ${auto && auto.since !== null ? 'Hold steady… starting' : debugLog ? 'Press "Calibrate and race" when the recording is done.' : 'Hold your hands level: the race starts by itself.'}`
      : `Show ${need} to the camera. (${tracker.stats.fps} fps)`;
  };
  loop();
}

// ---------------- local races ----------------
function randomSeed() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] || 1;
}

async function startLocal(cfg) {
  const s = state.settings;
  const entry = state.maps.find((m) => m.id === cfg.mapId) || currentMap();
  const data = await mapData(entry);
  const humans = cfg.controls.map((c, i) => ({ id: 'P' + (i + 1), name: s.names[i] || `Player ${i + 1}`, kind: 'local', color: HUMAN_COLORS[i] }));
  let entrants;
  let ghost = null;
  if (cfg.mode === 'trial') {
    ghost = loadGhost(entry.id, s.laps || 1, s.raceSpeed);
    entrants = [...humans];
    if (ghost) entrants.push({ id: 'ghost', name: `Ghost ${formatTime(ghost.time)}`, kind: 'ghost', color: '#ffffff' });
  } else {
    entrants = [...aiEntrants(s.aiCount, s), ...humans]; // humans start at the back of the grid
  }
  const { loaded, race, drivers } = await buildRace(data, entrants, { laps: s.laps, items: cfg.mode !== 'trial' && s.items, seed: randomSeed(), speed: s.raceSpeed });
  const players = humans.map((h, i) => ({ carId: h.id, name: h.name, input: state.inputs[i] }));
  await runSession({ loaded, race, drivers, players, role: 'local', ghost, record: cfg.mode === 'trial', mapEntry: entry });
}

async function runSession(o) {
  state.session?.stop();
  const s = state.settings;
  const ar = s.ar && s.renderer === '3d' && o.players.length === 1 && o.players[0].input.kind === 'hands' && state.tracker?.video;
  const arLayer = $('ar-layer');
  const arHands = $('ar-hands');
  arLayer.hidden = !ar;
  arHands.hidden = !ar;
  arLayer.innerHTML = '';
  if (ar) {
    arLayer.appendChild(state.tracker.video);
    arHands.width = window.innerWidth;
    arHands.height = window.innerHeight;
  }
  show('game');
  $('pause').hidden = true;
  $('btn-pause').hidden = false; // online races can't pause, but the menu still offers "Quit"
  const session = new GameSession({
    ...o,
    root: $('screen-game'),
    canvas: $('view'),
    hudRoot: $('hud'),
    settings: s,
    sound,
    ar,
    arCanvas: ar ? arHands : null,
    tracker: state.tracker,
    perfStep: PERF_STEP,
    onNotice: notice,
    onLostHands: (lost) => {
      $('pause').hidden = !lost;
      $('pause-title').textContent = lost ? 'Hands lost' : 'Paused';
      $('pause-text').textContent = lost ? 'Show your hands to the camera to continue.' : '';
    },
    onEnd: (results, sess) => endRace(results, sess, o),
  });
  state.session = session;
  await session.start();
}

/** Online races have no hand-check screen: calibrate during the countdown and say so. */
function calibrateDuringCountdown() {
  const hands = state.session.players.filter((p) => p.input.kind === 'hands');
  if (!hands.length) return;
  for (const p of hands) p.input.calibrate();
  notice('Hold your hands up, open and level: calibrating during the countdown.');
}

function notice(text) {
  const n = $('notice');
  n.textContent = text;
  n.hidden = false;
  clearTimeout(notice.t);
  notice.t = setTimeout(() => (n.hidden = true), 4000);
}

function endRace(results, session, o) {
  if (state.session !== session) return;
  const tb = $('results-body');
  tb.innerHTML = '';
  const winner = results.find((r) => r.finished)?.time ?? null;
  const mine = new Set(session.players.map((p) => p.carId));
  for (const r of results) {
    const tr = document.createElement('tr');
    if (mine.has(r.id)) tr.className = 'me';
    const time = r.finished ? (r.place === 1 || winner === null ? formatTime(r.time) : `${formatTime(r.time)} (+${(r.time - winner).toFixed(2)})`) : 'did not finish';
    const cells = [ordinal(r.place), r.name, time, r.bestLap ? formatTime(r.bestLap) : '–'];
    cells.forEach((c, i) => {
      const td = document.createElement('td');
      if (i === 1) {
        const sw = document.createElement('span');
        sw.className = 'swatch';
        sw.style.background = r.color;
        td.appendChild(sw);
      }
      td.appendChild(document.createTextNode(c));
      tr.appendChild(td);
    });
    tb.appendChild(tr);
  }
  fillPodium(results, mine);
  let note = '';
  if (o.record) {
    const g = session.ghostResult();
    const laps = state.settings.laps || 1;
    const speed = o.race.speed; // records and ghosts are kept per race speed
    const prev = loadGhost(o.mapEntry.id, laps, speed);
    if (g && (!prev || g.time < prev.time)) {
      saveGhost(o.mapEntry.id, laps, g, speed);
      note = prev ? `New record! ${formatTime(g.time)} beats ${formatTime(prev.time)}. Your ghost was saved.` : `First time set: ${formatTime(g.time)}. Race again to chase your ghost.`;
    } else if (g && prev) note = `${formatTime(g.time)}. Record to beat: ${formatTime(prev.time)}.`;
  }
  if (o.role === 'client') note = 'Waiting for the host to start the next race.';
  $('results-note').textContent = note;
  $('btn-again').hidden = o.role === 'client';
  $('btn-change').hidden = o.role !== 'local'; // online: the host picks the map in the lobby
  $('btn-again').textContent = o.role === 'host' ? 'Back to the lobby' : 'Race again';
  session.stop();
  state.session = null;
  show('results');
}

$('btn-again').addEventListener('click', async () => {
  if (state.host) {
    state.host.backToLobby();
    openSetup('online');
    restoreHostUi();
    return;
  }
  if (!state.last) return show('menu');
  try {
    if (!state.inputs) await prepareInputs(state.last.controls, { screen: true, then: () => startLocal(state.last) });
    else await startLocal(state.last);
  } catch (e) {
    $('setup-error').textContent = e.message;
    show('setup');
  }
});
/** The top three finishers as podium steps, shown 2, 1, 3 (the winner in the middle, tallest). */
function fillPodium(results, mine) {
  const podium = $('podium');
  podium.textContent = '';
  for (const place of [2, 1, 3]) {
    const r = results.find((x) => x.finished && x.place === place);
    if (!r) continue;
    const step = document.createElement('div');
    step.className = 'podium-step' + (mine.has(r.id) ? ' me' : '');
    step.dataset.place = String(place);
    const sw = document.createElement('span');
    sw.className = 'swatch';
    sw.style.background = r.color;
    const name = document.createElement('b');
    name.className = 'podium-name';
    name.textContent = r.name;
    const time = document.createElement('span');
    time.className = 'podium-time';
    time.textContent = formatTime(r.time);
    const block = document.createElement('div');
    block.className = 'podium-block';
    block.textContent = ordinal(place);
    step.append(sw, name, time, block);
    podium.appendChild(step);
  }
  podium.hidden = !podium.children.length;
}

$('btn-change').addEventListener('click', () => {
  releaseCamera(); // the hand check opens it again for the next race
  openSetup(state.mode);
});

$('btn-menu').addEventListener('click', () => {
  leaveOnline();
  releaseCamera();
  show('menu');
});

/** Turns the camera off (the browser's camera light goes out) and drops the inputs. */
function releaseCamera() {
  disposeInputs();
  state.tracker?.close();
}

// pause
function togglePause(force) {
  const s = state.session;
  if (!s || s.ended) return;
  if (s.role !== 'local') {
    // online: the race can't stop for everyone, so this is only a menu for leaving
    const on = force ?? $('pause').hidden;
    $('pause').hidden = !on;
    $('pause-title').textContent = 'Online race';
    $('pause-text').textContent =
      s.role === 'host'
        ? 'The race goes on while this menu is open. You are the host: if you quit, the race ends for everyone.'
        : 'The race goes on while this menu is open. If you quit, the computer drives your car.';
    $('btn-restart').hidden = true;
    if (on) $('btn-resume').focus();
    return;
  }
  const on = force ?? !s.paused;
  s.pause(on);
  s.lostPause = false;
  $('pause').hidden = !on;
  $('pause-title').textContent = 'Paused';
  $('pause-text').textContent = '';
  $('btn-restart').hidden = false;
  if (on) $('btn-resume').focus();
}
window.addEventListener('keydown', (e) => {
  if (!document.getElementById('screen-game').classList.contains('active')) return;
  if (e.code === 'Escape' || e.code === 'KeyP') togglePause();
});
$('btn-pause').addEventListener('click', () => togglePause(true));
$('btn-resume').addEventListener('click', () => togglePause(false));
$('btn-restart').addEventListener('click', async () => {
  state.session?.stop();
  state.session = null;
  await startLocal(state.last);
});
$('btn-quit').addEventListener('click', () => {
  state.session?.stop();
  state.session = null;
  $('pause').hidden = true;
  leaveOnline();
  releaseCamera();
  show('menu');
});
// closing or reloading the tab: tell the room at once instead of after the 45 s timeout
window.addEventListener('pagehide', () => leaveOnline());

// ---------------- online ----------------
function resetOnlineUi() {
  $('online-status').textContent = 'Create a room and share its code, or join a friend with their code. Everyone must use the same server address.';
  $('room-code').textContent = '';
  $('lobby').innerHTML = '';
  $('online-host-row').hidden = false;
  $('online-join-row').hidden = false;
  $('btn-host').disabled = false;
}

function restoreHostUi() {
  $('online-host-row').hidden = false;
  $('online-join-row').hidden = true;
  $('btn-host').hidden = true;
  $('room-code').textContent = state.host.code;
  $('btn-start').hidden = false;
  $('btn-start').textContent = 'Start race';
  renderLobby(state.host.players);
}

function renderLobby(players) {
  const ul = $('lobby');
  ul.innerHTML = '';
  for (const p of players) {
    const li = document.createElement('li');
    li.className = p.connected ? 'on' : '';
    li.textContent = p.name + (p.peerId === 'h' ? ' (host)' : p.connected ? '' : ' (connecting…)');
    ul.appendChild(li);
  }
}

function leaveOnline() {
  state.host?.close();
  state.client?.close();
  state.host = null;
  state.client = null;
  $('btn-host').hidden = false;
}

$('btn-host').addEventListener('click', async () => {
  $('btn-host').disabled = true;
  try {
    const s = state.settings;
    const host = new OnlineHost({
      name: s.names[0],
      iceServers: parseIceServers(s.iceServers),
      onStatus: (t) => ($('online-status').textContent = t),
      onChange: (ev) => {
        if (ev.type === 'lobby') renderLobby(ev.players);
        if (ev.type === 'left' && state.session && ev.carId) state.session.takeOver(ev.carId);
      },
    });
    const code = await host.open();
    state.host = host;
    $('online-status').textContent = 'Room ready. Friends on this network open the same address, choose "Online with friends" and enter the code.';
    restoreHostUi();
  } catch (e) {
    $('online-status').textContent = 'Could not create a room: ' + e.message + ' (is the game running with "npm start"?)';
    $('btn-host').disabled = false;
  }
});

// host: "Start race" re-uses the Start button
async function hostStart() {
  const host = state.host;
  const s = state.settings;
  const { controls } = readSetup();
  const entry = currentMap();
  try {
    const data = await mapData(entry);
    // inputs first (opening the camera can take seconds), then the player list, so that a
    // friend who connects meanwhile still gets a car
    await prepareInputs(controls, { screen: false, then: () => {} });
    const peers = host.connectedPeers;
    const entrants = [
      ...aiEntrants(Math.min(s.aiCount, 7 - peers.length), { ...s, classicBrain: false }),
      { id: 'h', name: s.names[0], kind: 'human', peer: 'h', color: HUMAN_COLORS[0] },
      ...peers.map((p, i) => ({ id: p.peerId, name: p.name, kind: 'human', peer: p.peerId, color: HUMAN_COLORS[(i + 1) % HUMAN_COLORS.length] })),
    ];
    // the host's race speed goes to everyone with the start message (D-011)
    const config = { mapData: data, laps: s.laps, items: s.items, seed: randomSeed(), speed: s.raceSpeed, entrants };
    $('online-status').textContent = 'Sending the map to everyone…';
    await host.startRace(config);
    const local = entrants.map((en) => ({ ...en, kind: en.kind === 'human' ? (en.peer === 'h' ? 'local' : 'remote') : en.kind }));
    const { loaded, race, drivers } = await buildRace(data, local, config);
    await runSession({ loaded, race, drivers, players: [{ carId: 'h', name: s.names[0], input: state.inputs[0] }], role: 'host', net: host, mapEntry: entry });
    calibrateDuringCountdown();
  } catch (err) {
    $('setup-error').textContent = err.message;
    show('setup');
  }
}

$('btn-join').addEventListener('click', async () => {
  const code = $('join-code').value.trim().toUpperCase();
  if (!/^[A-Z0-9]{4}$/.test(code)) {
    $('online-status').textContent = 'Enter the 4-character room code.';
    return;
  }
  const s = state.settings;
  const { controls } = readSetup();
  try {
    await prepareInputs(controls, { screen: false, then: () => {} });
    const client = new OnlineClient({
      name: s.names[0],
      iceServers: parseIceServers(s.iceServers),
      onStatus: (t) => ($('online-status').textContent = t),
      onEvent: (msg) => onClientMessage(msg),
    });
    await client.join(code);
    state.client = client;
    $('online-host-row').hidden = true;
    $('online-join-row').hidden = true;
  } catch (e) {
    $('online-status').textContent = 'Could not join: ' + e.message;
  }
});

async function onClientMessage(msg) {
  const client = state.client;
  if (!client) return;
  if (msg.t === 'lobby') {
    renderLobby(msg.players);
  } else if (msg.t === 'start') {
    const c = msg.config;
    const me = msg.you;
    const local = c.entrants.map((en) => ({ ...en, kind: en.kind === 'human' ? (en.peer === me ? 'local' : 'remote') : en.kind, remoteAi: en.kind === 'ai' }));
    try {
      const { loaded, race } = await buildRace(c.mapData, local, c);
      client.ready();
      await runSession({ loaded, race, drivers: new Map(), players: [{ carId: me, name: state.settings.names[0], input: state.inputs[0] }], role: 'client', net: client, mapEntry: { id: c.mapData.id } });
      calibrateDuringCountdown();
    } catch (e) {
      $('online-status').textContent = 'Could not load the race: ' + e.message;
    }
  } else if (msg.t === 'snap') {
    state.session?.role === 'client' && state.session.applySnapshot(msg);
  } else if (msg.t === 'ev') {
    if (state.session?.role === 'client') state.session.handleRemoteEvents(msg.e);
  } else if (msg.t === 'lobby-return') {
    if (state.session) {
      state.session.stop();
      state.session = null;
    }
    openSetup('online');
    $('online-host-row').hidden = true;
    $('online-join-row').hidden = true;
    $('online-status').textContent = 'Back in the lobby. Waiting for the host…';
  } else if (msg.t === 'closed') {
    state.session?.stop();
    state.session = null;
    leaveOnline();
    openSetup('online');
    $('online-status').textContent =
      { busy: 'That race has already started. Join again when the host is back in the lobby.', lost: 'The connection to the host was lost.' }[msg.reason] || 'The host closed the room.';
  }
}

// ---------------- settings ----------------
function fillSettings() {
  const s = state.settings;
  $('set-volume').value = s.volume;
  $('set-name1').value = s.names[0];
  $('set-name2').value = s.names[1];
  $('set-rotate').checked = s.rotate2d;
  const sens = lockToSensitivity(s.hands.fullLockDeg);
  $('set-sens').value = sens;
  $('set-sens-val').textContent = sens;
  $('set-dead').value = s.hands.deadZoneDeg;
  $('set-dead-val').textContent = s.hands.deadZoneDeg;
  $('set-throttle').value = s.hands.throttle;
  $('set-invert').checked = s.hands.invert;
  $('set-preview').checked = s.hands.showPreview;
  $('set-pauselost').checked = s.hands.pauseWhenLost;
  $('set-ice').value = s.iceServers;
}

function readSettings() {
  const s = state.settings;
  s.volume = Number($('set-volume').value);
  sound.setVolume(s.volume);
  s.names = [$('set-name1').value.trim() || 'Player 1', $('set-name2').value.trim() || 'Player 2'];
  s.rotate2d = $('set-rotate').checked;
  const sens = Number($('set-sens').value);
  // an older saved angle between two steps stays as it is until the slider moves
  if (sens !== lockToSensitivity(s.hands.fullLockDeg)) s.hands.fullLockDeg = sensitivityToLock(sens);
  s.hands.deadZoneDeg = Number($('set-dead').value);
  s.hands.throttle = $('set-throttle').value;
  s.hands.invert = $('set-invert').checked;
  s.hands.showPreview = $('set-preview').checked;
  s.hands.pauseWhenLost = $('set-pauselost').checked;
  s.iceServers = $('set-ice').value.trim();
  $('set-sens-val').textContent = sens;
  $('set-dead-val').textContent = s.hands.deadZoneDeg;
  saveSettings(s);
}
$('screen-settings').addEventListener('input', readSettings);
$('screen-settings').addEventListener('change', readSettings);
$('set-clear').addEventListener('click', () => {
  if (!confirm('Delete all saved settings, ghosts and custom maps in this browser?')) return;
  clearAll();
  state.settings = loadSettings();
  fillSettings();
  refreshMaps();
});

loadMapIndex().then(() => {
  if ($('screen-menu').classList.contains('active')) startMenuScene();
  // deep link from the editor's "Test drive": index.html#map=<id>
  const m = location.hash.match(/^#map=([a-z0-9-]+)$/);
  if (m && state.maps.some((x) => x.id === m[1])) {
    state.settings.mapId = m[1];
    history.replaceState(null, '', location.pathname);
    openSetup('ai');
  }
});
