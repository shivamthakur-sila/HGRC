// HGRC map editor: road graph, race route, markings, OpenStreetMap import, metadata,
// validation, save to this browser, export to a file and test drive.
import { Point } from '../geometry/point.js';
import { Segment } from '../geometry/segment.js';
import { Graph } from '../world/graph.js';
import { World, DEFAULT_PARAMS } from '../world/world.js';
import { Marking } from '../world/markings.js';
import { parseOsm, overpassQuery } from '../world/osm.js';
import { loadMap, parseMapText, serializeMap, slugify, validateMap } from '../maps/format.js';
import { Track, routeFromWaypoints } from '../maps/track.js';
import { listCustomMaps, saveCustomMap, loadSettings, saveSettings } from '../game/storage.js';

const $ = (id) => document.getElementById(id);
const canvas = $('ed-canvas');
const ctx = canvas.getContext('2d');

const ed = {
  ready: false,
  tool: 'graph',
  graph: new Graph(),
  params: { ...DEFAULT_PARAMS, roadWidth: 120 },
  world: null,
  markings: [],
  waypoints: [], // Point references
  meta: { name: 'My track', description: '', author: '', license: '', attribution: '', source: 'HGRC editor' },
  type: 'circuit',
  laps: 3,
  seed: 1,
  id: null,
  builtinIds: new Set(),
  view: { x: 0, y: 0, zoom: 0.5 },
  hover: null,
  hoverSeg: null,
  selected: null,
  dragging: null,
  panning: null,
  spaceDown: false,
  dirty: true,
  check: null,
  track: null,
  decorStale: false,
};
window.__editor = ed; // for the automated smoke test

// ---------------- coordinates ----------------
function resize() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(canvas.clientWidth * dpr);
  canvas.height = Math.round(canvas.clientHeight * dpr);
  ed.dpr = dpr;
  ed.dirty = true;
}
window.addEventListener('resize', resize);

function toWorld(e) {
  const r = canvas.getBoundingClientRect();
  const sx = e.clientX - r.left - r.width / 2;
  const sy = e.clientY - r.top - r.height / 2;
  return new Point(ed.view.x + sx / ed.view.zoom, ed.view.y + sy / ed.view.zoom);
}

function fitView() {
  const pts = ed.graph.points;
  if (!pts.length) {
    ed.view = { x: 0, y: 0, zoom: 0.5 };
    return;
  }
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const w = Math.max(...xs) - Math.min(...xs) + 400;
  const h = Math.max(...ys) - Math.min(...ys) + 400;
  ed.view.x = (Math.max(...xs) + Math.min(...xs)) / 2;
  ed.view.y = (Math.max(...ys) + Math.min(...ys)) / 2;
  ed.view.zoom = Math.min(2, Math.max(0.02, Math.min(canvas.clientWidth / w, canvas.clientHeight / h)));
}

// ---------------- model changes ----------------
function changed({ decor = true } = {}) {
  ed.world = new World(ed.graph, ed.params);
  ed.world.generateRoads();
  if (decor) ed.decorStale = true;
  ed.waypoints = ed.waypoints.filter((p) => ed.graph.points.includes(p));
  if (ed.selected && !ed.graph.points.includes(ed.selected)) ed.selected = null;
  runCheck();
  ed.dirty = true;
}

function nearestPoint(loc, px = 12) {
  const r = px / ed.view.zoom;
  let best = null;
  let bd = r;
  for (const p of ed.graph.points) {
    const d = Math.hypot(p.x - loc.x, p.y - loc.y);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

function nearestSegment(loc, px = 10) {
  const r = Math.max(px / ed.view.zoom, ed.params.roadWidth / 2);
  let best = null;
  let bd = r;
  for (const s of ed.graph.segments) {
    const d = s.distanceToPoint(loc);
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}

function waypointIndexes() {
  return ed.waypoints.map((p) => ed.graph.points.indexOf(p));
}

/** Validates the map as it would be saved and tries to build the track. */
function runCheck() {
  const items = [];
  ed.track = null;
  ed.route = null;
  const data = buildData(false);
  const v = validateMap(data);
  for (const e of v.errors) items.push(['err', e]);
  for (const w of v.warnings) items.push(['warn', w]);
  if (ed.waypoints.length >= 2) {
    try {
      ed.route = routeFromWaypoints(ed.graph, waypointIndexes(), ed.type === 'circuit');
      ed.track = new Track(ed.graph, { type: ed.type, laps: ed.laps, waypoints: waypointIndexes() }, ed.params);
      items.push(['ok', `Track OK: ${Math.round(ed.track.length)} units (${(ed.track.length / 10000).toFixed(2)} km)${ed.type === 'circuit' ? ` × ${ed.laps} laps` : ''}.`]);
      if (ed.track.length * (ed.type === 'circuit' ? ed.laps : 1) > 60000) items.push(['warn', 'Long race: hand steering gets tiring after 2-3 minutes.']);
    } catch (e) {
      items.push(['err', e.message]);
    }
  } else items.push(['err', 'Route: choose at least 2 waypoints with the Route tool.']);
  if (ed.decorStale && (ed.world?.buildings.length || ed.world?.trees.length)) items.push(['warn', 'Roads changed: press "Regenerate buildings and trees".']);
  ed.check = items;
  const ul = $('ed-check');
  ul.innerHTML = '';
  for (const [cls, text] of items) {
    const li = document.createElement('li');
    li.className = cls;
    li.textContent = text;
    ul.appendChild(li);
  }
  $('ed-stats').textContent = `${ed.graph.points.length} points, ${ed.graph.segments.length} roads (${ed.graph.segments.filter((s) => s.oneWay).length} one-way), ${ed.world?.buildings.length || 0} buildings, ${ed.world?.trees.length || 0} trees, ${ed.markings.length} markings.`;
}

function readForm() {
  ed.meta.name = $('m-name').value.trim() || 'Untitled';
  ed.meta.description = $('m-desc').value.trim();
  ed.meta.author = $('m-author').value.trim();
  ed.meta.license = $('m-license').value.trim();
  ed.meta.attribution = $('m-attr').value.trim();
  ed.meta.source = $('m-source').value.trim();
  ed.type = $('t-type').value;
  ed.laps = Math.max(1, Math.min(20, Number($('t-laps').value) || 3));
  const w = Math.max(60, Math.min(400, Number($('p-width').value) || 120));
  $('t-laps-row').hidden = ed.type !== 'circuit';
  if (w !== ed.params.roadWidth) {
    ed.params.roadWidth = w;
    changed();
  } else runCheck();
  ed.dirty = true;
}

function fillForm() {
  $('m-name').value = ed.meta.name || '';
  $('m-desc').value = ed.meta.description || '';
  $('m-author').value = ed.meta.author || '';
  $('m-license').value = ed.meta.license || '';
  $('m-attr').value = ed.meta.attribution || '';
  $('m-source').value = ed.meta.source || '';
  $('t-type').value = ed.type;
  $('t-laps').value = ed.laps;
  $('p-width').value = ed.params.roadWidth;
  $('t-laps-row').hidden = ed.type !== 'circuit';
}
for (const id of ['m-name', 'm-desc', 'm-author', 'm-license', 'm-attr', 'm-source', 't-type', 't-laps', 'p-width']) $(id).addEventListener('change', readForm);

function mapId() {
  let id = ed.id || slugify(ed.meta.name);
  if (ed.builtinIds.has(id)) id = slugify(id + '-custom');
  return id;
}

function buildData(withDecor = true) {
  const meta = { ...ed.meta, created: ed.meta.created || new Date().toISOString().slice(0, 10) };
  for (const k of Object.keys(meta)) if (meta[k] === '') delete meta[k];
  if (!meta.name) meta.name = 'Untitled';
  return serializeMap({
    id: mapId(),
    meta,
    params: ed.params,
    graph: ed.graph,
    markings: ed.markings,
    track: ed.type === 'circuit' ? { type: 'circuit', laps: ed.laps, waypoints: waypointIndexes() } : { type: 'sprint', waypoints: waypointIndexes() },
    world: withDecor && !ed.decorStale ? ed.world : null,
    seed: ed.seed,
  });
}

function loadData(data) {
  const loaded = loadMap(data, { generateDecor: false });
  ed.graph = loaded.graph;
  ed.params = { ...loaded.params };
  ed.world = loaded.world;
  ed.markings = loaded.markings;
  ed.meta = { ...data.meta };
  ed.type = data.track.type;
  ed.laps = data.track.laps || 3;
  ed.waypoints = data.track.waypoints.map((i) => ed.graph.points[i]);
  ed.seed = data.seed ?? 1;
  ed.id = ed.builtinIds.has(data.id) ? null : data.id;
  ed.decorStale = false;
  ed.selected = null;
  if (!data.decor) {
    ed.world.generateDecor(ed.seed);
  }
  fillForm();
  fitView();
  runCheck();
  ed.dirty = true;
}

// ---------------- mouse and keys ----------------
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (e) => {
  canvas.focus();
  const loc = toWorld(e);
  if (e.button === 1 || (e.button === 0 && ed.spaceDown)) {
    ed.panning = { x: e.clientX, y: e.clientY, vx: ed.view.x, vy: ed.view.y, moved: false };
    return;
  }
  if (e.button === 2) {
    ed.panning = { x: e.clientX, y: e.clientY, vx: ed.view.x, vy: ed.view.y, moved: false, right: true, loc };
    return;
  }
  if (e.button !== 0) return;
  if (ed.tool === 'graph') {
    const p = nearestPoint(loc);
    if (p) {
      if (ed.selected && ed.selected !== p) ed.graph.tryAddSegment(new Segment(ed.selected, p));
      ed.selected = p;
      ed.dragging = { p, moved: false };
      changed();
      return;
    }
    const np = new Point(Math.round(loc.x), Math.round(loc.y));
    ed.graph.addPoint(np);
    if (ed.selected) ed.graph.tryAddSegment(new Segment(ed.selected, np));
    ed.selected = np;
    changed();
  } else if (ed.tool === 'route') {
    let p = nearestPoint(loc);
    if (!p && nearestSegment(loc)) {
      p = ed.graph.insertPointOnNearestSegment(loc, 20 / ed.view.zoom);
      changed();
    }
    if (p && ed.waypoints[ed.waypoints.length - 1] !== p) ed.waypoints.push(p);
    runCheck();
    ed.dirty = true;
  } else if (ed.tool === 'marking') {
    const seg = nearestSegment(loc);
    if (!seg) return;
    const proj = seg.projectPoint(loc);
    const dir = seg.directionVector();
    const type = $('marking-type').value;
    const w = ed.params.roadWidth / 2;
    ed.markings.push(new Marking(type, new Point(proj.point.x, proj.point.y), dir, w, w / 2));
    runCheck();
    ed.dirty = true;
  }
});

function rightClick(loc) {
  if (ed.tool === 'graph') {
    if (ed.selected) {
      ed.selected = null;
      ed.dirty = true;
      return;
    }
    const p = nearestPoint(loc);
    if (p) {
      ed.graph.removePoint(p);
      changed();
      return;
    }
    const s = nearestSegment(loc);
    if (s) {
      ed.graph.removeSegment(s);
      changed();
    }
  } else if (ed.tool === 'route') {
    ed.waypoints.pop();
    runCheck();
    ed.dirty = true;
  } else if (ed.tool === 'marking') {
    let best = -1;
    let bd = 40 / ed.view.zoom;
    ed.markings.forEach((m, i) => {
      const d = Math.hypot(m.center.x - loc.x, m.center.y - loc.y);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    if (best >= 0) ed.markings.splice(best, 1);
    runCheck();
    ed.dirty = true;
  }
}

window.addEventListener('mousemove', (e) => {
  if (ed.panning) {
    const dx = e.clientX - ed.panning.x;
    const dy = e.clientY - ed.panning.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) ed.panning.moved = true;
    ed.view.x = ed.panning.vx - dx / ed.view.zoom;
    ed.view.y = ed.panning.vy - dy / ed.view.zoom;
    ed.dirty = true;
    return;
  }
  if (e.target !== canvas && !ed.dragging) return;
  const loc = toWorld(e);
  if (ed.dragging) {
    ed.dragging.p.x = Math.round(loc.x);
    ed.dragging.p.y = Math.round(loc.y);
    ed.dragging.moved = true;
    ed.world.generateRoads();
    ed.dirty = true;
    return;
  }
  ed.hover = nearestPoint(loc);
  ed.hoverSeg = ed.hover ? null : nearestSegment(loc);
  ed.mouse = loc;
  ed.dirty = true;
});

window.addEventListener('mouseup', () => {
  if (ed.panning) {
    if (ed.panning.right && !ed.panning.moved) rightClick(ed.panning.loc);
    ed.panning = null;
  }
  if (ed.dragging) {
    if (ed.dragging.moved) changed();
    ed.dragging = null;
  }
});

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const before = toWorld(e);
    ed.view.zoom = Math.min(4, Math.max(0.01, ed.view.zoom * Math.exp(-e.deltaY * 0.0015)));
    const after = toWorld(e);
    ed.view.x += before.x - after.x;
    ed.view.y += before.y - after.y;
    ed.dirty = true;
  },
  { passive: false },
);

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
  if (e.code === 'Space') {
    ed.spaceDown = true;
    e.preventDefault();
  }
  if (e.code === 'KeyG') setTool('graph');
  if (e.code === 'KeyT') setTool('route');
  if (e.code === 'KeyM') setTool('marking');
  if (e.code === 'Escape') {
    ed.selected = null;
    ed.dirty = true;
  }
  if ((e.code === 'KeyO' || e.code === 'KeyR') && ed.hoverSeg) {
    if (e.code === 'KeyO') ed.hoverSeg.oneWay = !ed.hoverSeg.oneWay;
    else [ed.hoverSeg.p1, ed.hoverSeg.p2] = [ed.hoverSeg.p2, ed.hoverSeg.p1];
    changed({ decor: false });
  }
  if ((e.code === 'Delete' || e.code === 'Backspace') && ed.selected) {
    ed.graph.removePoint(ed.selected);
    changed();
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') ed.spaceDown = false;
});

function setTool(t) {
  ed.tool = t;
  for (const b of document.querySelectorAll('[data-tool]')) b.classList.toggle('active', b.dataset.tool === t);
  $('marking-type').hidden = t !== 'marking';
  ed.selected = null;
  ed.dirty = true;
}
for (const b of document.querySelectorAll('[data-tool]')) b.addEventListener('click', () => setTool(b.dataset.tool));

// ---------------- toolbar ----------------
$('ed-new').addEventListener('click', () => {
  if (ed.graph.points.length && !confirm('Start a new empty map? Unsaved changes are lost.')) return;
  ed.graph = new Graph();
  ed.markings = [];
  ed.waypoints = [];
  ed.meta = { name: 'My track', description: '', author: '', license: '', attribution: '', source: 'HGRC editor' };
  ed.id = null;
  ed.params = { ...DEFAULT_PARAMS, roadWidth: 120 };
  ed.decorStale = false;
  fillForm();
  changed({ decor: false });
  fitView();
});

$('ed-decor').addEventListener('click', () => {
  ed.seed = (ed.seed % 100000) + 1;
  const t0 = performance.now();
  ed.world = new World(ed.graph, ed.params);
  ed.world.generateRoads();
  ed.world.generateDecor(ed.seed);
  ed.decorStale = false;
  runCheck();
  ed.dirty = true;
  $('ed-stats').textContent += ` Generated in ${Math.round(performance.now() - t0)} ms.`;
});

function mustBeValid() {
  readForm();
  if (ed.check.some(([c]) => c === 'err')) {
    alertBox('Fix the problems listed under "Check" first.');
    return null;
  }
  if (ed.decorStale) {
    ed.world.generateDecor(ed.seed);
    ed.decorStale = false;
  }
  return buildData(true);
}

function alertBox(text) {
  const ul = $('ed-check');
  const li = document.createElement('li');
  li.className = 'err';
  li.textContent = text;
  ul.prepend(li);
}

$('ed-save').addEventListener('click', () => {
  const data = mustBeValid();
  if (!data) return;
  try {
    saveCustomMap(data);
    ed.id = data.id;
    const li = document.createElement('li');
    li.className = 'ok';
    li.textContent = `Saved as "${data.meta.name}" in this browser (id ${data.id}).`;
    $('ed-check').prepend(li);
  } catch (e) {
    alertBox(e.message);
  }
});

$('ed-export').addEventListener('click', () => {
  const data = mustBeValid();
  if (!data) return;
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = data.id + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});

$('ed-drive').addEventListener('click', () => {
  const data = mustBeValid();
  if (!data) return;
  try {
    saveCustomMap(data);
    const s = loadSettings();
    s.mapId = data.id;
    saveSettings(s);
    location.href = 'index.html#map=' + encodeURIComponent(data.id);
  } catch (e) {
    alertBox(e.message);
  }
});

$('t-clear').addEventListener('click', () => {
  ed.waypoints = [];
  runCheck();
  ed.dirty = true;
});

// open dialog
async function openDialog() {
  const list = $('open-list');
  list.innerHTML = '';
  $('open-error').textContent = '';
  const entries = [...(ed.index || []).map((m) => ({ ...m, builtin: true })), ...listCustomMaps().map((d) => ({ id: d.id, name: d.meta.name, data: d, description: d.meta.description }))];
  for (const m of entries) {
    const b = document.createElement('button');
    b.className = 'map-item';
    b.innerHTML = '<b></b><small></small>';
    b.querySelector('b').textContent = m.name + (m.builtin ? '' : ' (my map)');
    b.querySelector('small').textContent = m.description || '';
    b.addEventListener('click', async () => {
      try {
        const data = m.data || (await (await fetch('maps/' + m.file)).json());
        loadData(data);
        $('dlg-open').close();
      } catch (e) {
        $('open-error').textContent = e.message;
      }
    });
    list.appendChild(b);
  }
  $('dlg-open').showModal();
}
$('ed-open').addEventListener('click', openDialog);
$('open-close').addEventListener('click', () => $('dlg-open').close());
$('open-file').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    loadData(parseMapText(await f.text()));
    $('dlg-open').close();
  } catch (err) {
    $('open-error').textContent = err.message;
  }
  e.target.value = '';
});

// OpenStreetMap import
$('ed-osm').addEventListener('click', () => {
  $('osm-query').value = overpassQuery();
  $('osm-error').textContent = '';
  $('dlg-osm').showModal();
});
$('osm-cancel').addEventListener('click', () => $('dlg-osm').close());
$('osm-go').addEventListener('click', () => {
  try {
    const text = $('osm-text').value;
    if (text.length > 20 * 1024 * 1024) throw new Error('That is more than 20 MB: choose a smaller area.');
    const { graph, stats } = parseOsm(JSON.parse(text));
    ed.graph = graph;
    ed.waypoints = [];
    ed.markings = [];
    ed.id = null;
    ed.params = { ...DEFAULT_PARAMS, roadWidth: 100 };
    // a new map: keep only the author from the previous one
    ed.meta = { name: 'OSM map', description: '', author: ed.meta.author || '', created: new Date().toLocaleDateString('sv-SE'), source: 'OpenStreetMap (Overpass API)', license: 'ODbL 1.0', attribution: '© OpenStreetMap contributors' };
    ed.world = new World(ed.graph, ed.params);
    ed.world.generateRoads();
    ed.decorStale = true;
    fillForm();
    fitView();
    runCheck();
    const li = document.createElement('li');
    li.className = 'ok';
    li.textContent = `Imported ${stats.nodes} points and ${stats.segments} roads (${stats.oneWay} one-way) from ${stats.ways} ways.`;
    $('ed-check').prepend(li);
    $('dlg-osm').close();
  } catch (e) {
    $('osm-error').textContent = 'Could not import: ' + e.message;
  }
});

// ---------------- drawing ----------------
function draw() {
  requestAnimationFrame(draw);
  if (!ed.dirty) return;
  ed.dirty = false;
  const { zoom } = ed.view;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#3a7d44';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(ed.dpr * zoom, 0, 0, ed.dpr * zoom, ed.dpr * (canvas.clientWidth / 2 - ed.view.x * zoom), ed.dpr * (canvas.clientHeight / 2 - ed.view.y * zoom));
  const px = 1 / zoom;
  // roads
  ctx.fillStyle = '#9a9a9a';
  for (const e of ed.world?.envelopes || []) {
    const pts = e.poly.points;
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
  }
  // buildings and trees (flat)
  ctx.fillStyle = ed.decorStale ? 'rgba(200,190,180,0.35)' : '#d9d2c5';
  for (const b of ed.world?.buildings || []) {
    ctx.beginPath();
    b.base.points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = ed.decorStale ? 'rgba(30,90,40,0.35)' : '#2c6b35';
  for (const t of ed.world?.trees || []) {
    ctx.beginPath();
    ctx.arc(t.center.x, t.center.y, t.size / 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // track walls and route
  if (ed.track) {
    ctx.strokeStyle = '#d22';
    ctx.lineWidth = 4 * px;
    ctx.beginPath();
    for (const s of ed.track.walls) {
      ctx.moveTo(s.p1.x, s.p1.y);
      ctx.lineTo(s.p2.x, s.p2.y);
    }
    ctx.stroke();
    const st = ed.track.startLine();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 8 * px;
    ctx.beginPath();
    ctx.moveTo(st.x - st.ty * ed.track.width / 2, st.y + st.tx * ed.track.width / 2);
    ctx.lineTo(st.x + st.ty * ed.track.width / 2, st.y - st.tx * ed.track.width / 2);
    ctx.stroke();
  }
  if (ed.route) {
    ctx.strokeStyle = 'rgba(63,216,255,0.9)';
    ctx.lineWidth = 5 * px;
    ctx.setLineDash([16 * px, 10 * px]);
    ctx.beginPath();
    ed.route.route.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    if (ed.type === 'circuit') ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const m of ed.markings) m.draw(ctx);
  // graph
  for (const s of ed.graph.segments) {
    ctx.strokeStyle = s === ed.hoverSeg ? '#ffb020' : s.oneWay ? '#ffffff' : 'rgba(255,255,255,0.75)';
    ctx.lineWidth = (s === ed.hoverSeg ? 4 : 2) * px;
    ctx.setLineDash(s.oneWay ? [10 * px, 8 * px] : []);
    ctx.beginPath();
    ctx.moveTo(s.p1.x, s.p1.y);
    ctx.lineTo(s.p2.x, s.p2.y);
    ctx.stroke();
    if (s.oneWay) {
      const mx = (s.p1.x + s.p2.x) / 2;
      const my = (s.p1.y + s.p2.y) / 2;
      const d = s.directionVector();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(mx + d.x * 12 * px, my + d.y * 12 * px);
      ctx.lineTo(mx - d.x * 8 * px - d.y * 8 * px, my - d.y * 8 * px + d.x * 8 * px);
      ctx.lineTo(mx - d.x * 8 * px + d.y * 8 * px, my - d.y * 8 * px - d.x * 8 * px);
      ctx.fill();
    }
  }
  ctx.setLineDash([]);
  for (const p of ed.graph.points) {
    ctx.beginPath();
    ctx.fillStyle = p === ed.selected ? '#ffb020' : p === ed.hover ? '#fff3c4' : '#1d2733';
    ctx.arc(p.x, p.y, (p === ed.hover || p === ed.selected ? 7 : 5) * px, 0, Math.PI * 2);
    ctx.fill();
  }
  ed.waypoints.forEach((p, i) => {
    ctx.beginPath();
    ctx.fillStyle = i === 0 ? '#2ec27e' : '#3fd8ff';
    ctx.arc(p.x, p.y, 13 * px, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#001018';
    ctx.font = `bold ${14 * px}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), p.x, p.y + px);
  });
  if (ed.tool === 'graph' && ed.selected && ed.mouse) {
    ctx.strokeStyle = 'rgba(255,176,32,0.8)';
    ctx.lineWidth = 2 * px;
    ctx.setLineDash([6 * px, 6 * px]);
    ctx.beginPath();
    ctx.moveTo(ed.selected.x, ed.selected.y);
    ctx.lineTo(ed.mouse.x, ed.mouse.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

// ---------------- start ----------------
async function init() {
  resize();
  setTool('graph');
  try {
    ed.index = (await (await fetch('maps/index.json')).json()).maps;
    for (const m of ed.index) ed.builtinIds.add(m.id);
  } catch {
    ed.index = [];
  }
  const custom = location.hash.startsWith('#edit=') ? listCustomMaps().find((m) => m.id === decodeURIComponent(location.hash.slice(6))) : null;
  if (custom) loadData(custom);
  else if (ed.index.length) loadData(await (await fetch('maps/' + ed.index[0].file)).json());
  else {
    fillForm();
    changed({ decor: false });
  }
  ed.ready = true;
  draw();
}
init();
