// Builds the bundled maps in maps/ (JSON format v1) and maps/index.json.
//  - Converts the classic saves in classic/world/saves (read as JSON text, never executed).
//  - Generates the synthetic race tracks (oval, serpentine, figure eight).
// Deterministic: running it twice gives identical files. Usage: npm run maps
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { Point } from '../src/geometry/point.js';
import { Segment } from '../src/geometry/segment.js';
import { Graph } from '../src/world/graph.js';
import { World, DEFAULT_PARAMS } from '../src/world/world.js';
import { serializeMap, validateMap, loadMap } from '../src/maps/format.js';
import { Track } from '../src/maps/track.js';
import { trackOutline } from '../src/maps/outline.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'maps');
mkdirSync(out, { recursive: true });
const CREATED = '2026-12-23';
// D-009 (2026-12-27): roads about 20% wider than the classic saves' 100. Buildings and trees are
// generated around the wider roads (the classic saves' decor stood next to the old, narrower ones).
const CITY_WIDTH = 125;

function readClassic(rel) {
  const text = readFileSync(join(root, rel), 'utf8');
  const i = text.indexOf('(');
  const j = text.lastIndexOf(')');
  if (!text.startsWith('const world = World.load(') || i < 0 || j < i) throw new Error(`${rel}: unexpected classic format`);
  return JSON.parse(text.slice(i + 1, j));
}

function classicParams(o) {
  const p = {};
  for (const k of Object.keys(DEFAULT_PARAMS)) if (typeof o[k] === 'number') p[k] = o[k];
  return { ...DEFAULT_PARAMS, ...p };
}

function pointIndexAt(graph, loc) {
  const p = graph.insertPointOnNearestSegment(new Point(loc.x, loc.y), 25);
  return graph.points.indexOf(p);
}

const results = [];

function emit(map, extra = {}) {
  const v = validateMap(map);
  if (!v.ok) throw new Error(`${map.id}: ${v.errors.join('; ')}`);
  const loaded = loadMap(map, { generateDecor: false });
  const track = new Track(loaded.graph, loaded.trackSpec, loaded.params);
  const file = `${map.id}.json`;
  writeFileSync(join(out, file), JSON.stringify(map) + '\n');
  results.push({
    id: map.id,
    file,
    name: map.meta.name,
    description: map.meta.description,
    type: map.track.type,
    laps: map.track.laps || 1,
    length: Math.round(track.length),
    source: map.meta.source,
    attribution: map.meta.attribution || '',
    license: map.meta.license || '',
    ...extra,
    outline: trackOutline(track), // for the map cards on the set-up screen
  });
  console.log(`${file}: ${map.track.type}, ${Math.round(track.length)} units, ${track.walls.length} wall segments, ${map.graph.points.length} points${v.warnings.length ? ' (warnings: ' + v.warnings.join('; ') + ')' : ''}`);
  return track;
}

// ---------- classic conversions ----------
const OSM_ATTR = '© OpenStreetMap contributors (ODbL). Place, query and date of the original import are unknown.';

{
  const o = readClassic('classic/world/saves/path_finding.world');
  const graph = Graph.fromClassic(o.graph);
  const start = o.markings.find((m) => m.type === 'start');
  const target = o.markings.find((m) => m.type === 'target');
  const a = pointIndexAt(graph, start.center);
  const b = pointIndexAt(graph, target.center);
  const params = { ...classicParams(o), roadWidth: CITY_WIDTH };
  emit(
    serializeMap({
      id: 'hilltop-sprint',
      meta: {
        name: 'Hilltop Sprint',
        description: 'The classic race route (start to target) from path_finding.world, as a point-to-point sprint.',
        author: 'Classic HGRC save, converted by scripts/build-maps.mjs',
        source: 'classic/world/saves/path_finding.world',
        license: 'Unknown (see docs/provenance.md)',
        created: CREATED,
      },
      params,
      graph,
      track: { type: 'sprint', waypoints: [a, b] },
      world: new World(graph, params).generateDecor(41),
    }),
    { difficulty: 'easy' },
  );
}

{
  const o = readClassic('classic/world/saves/big_with_target.world');
  const graph = Graph.fromClassic(o.graph);
  const start = o.markings.find((m) => m.type === 'start');
  const target = o.markings.find((m) => m.type === 'target');
  const a = pointIndexAt(graph, start.center);
  const b = pointIndexAt(graph, target.center);
  const params = { ...classicParams(o), roadWidth: CITY_WIDTH };
  // one decor for both city maps: same streets
  const decor = new World(graph, params).generateDecor(43).decorToJSON();
  emit(
    serializeMap({
      id: 'city-sprint',
      meta: {
        name: 'City Sprint',
        description: 'Start to target across the classic OpenStreetMap city (big_with_target.world). One-way flags kept as saved.',
        author: 'Classic HGRC save, converted by scripts/build-maps.mjs',
        source: 'classic/world/saves/big_with_target.world (OpenStreetMap import)',
        license: 'ODbL 1.0 (OpenStreetMap-derived)',
        attribution: OSM_ATTR,
        created: CREATED,
      },
      params,
      graph,
      track: { type: 'sprint', waypoints: [a, b] },
      world: new World(graph, params).decorFromJSON(decor),
    }),
  );

  // City circuit: a loop through the same city found automatically. The classic import's
  // one-way flags are unreliable (KI-14: "oneway":"no" and lanes=1 were read as one-way),
  // so this map treats every street as two-way.
  const g2 = Graph.fromClassic(o.graph);
  for (const s of g2.segments) s.oneWay = false;
  const A = g2.points[pointIndexAt(g2, start.center)];
  // the route is chosen at the classic width: the loop finder's shortcut check scales with the width, and
  // at 125 it let through a loop with a hairpin the AI gets stuck in (2026-12-27); this keeps the proven loop
  const loop = findLoop(g2, A, o.roadWidth || 100);
  emit(
    serializeMap({
      id: 'city-circuit',
      meta: {
        name: 'City Circuit',
        description: 'A closed loop through the classic OpenStreetMap city, starting at the classic start marker. All streets two-way.',
        author: 'Generated by scripts/build-maps.mjs from the classic save',
        source: 'classic/world/saves/big_with_target.world (OpenStreetMap import)',
        license: 'ODbL 1.0 (OpenStreetMap-derived)',
        attribution: OSM_ATTR,
        created: CREATED,
      },
      params,
      graph: g2,
      track: { type: 'circuit', laps: 2, waypoints: loop.map((p) => g2.points.indexOf(p)) },
      world: new World(g2, params).decorFromJSON(decor),
    }),
  );
}

function turnSharpness(route) {
  let sharp = 0;
  for (let i = 1; i < route.length - 1; i++) {
    const a = route[i - 1];
    const b = route[i];
    const c = route[i + 1];
    const h1 = Math.atan2(b.y - a.y, b.x - a.x);
    const h2 = Math.atan2(c.y - b.y, c.x - b.x);
    let d = Math.abs(h2 - h1);
    if (d > Math.PI) d = Math.PI * 2 - d;
    if (d > (100 * Math.PI) / 180) sharp += 3;
    else if (d > (60 * Math.PI) / 180) sharp += 1;
  }
  return sharp;
}

function findLoop(graph, A, width) {
  const deg = new Map(graph.points.map((p) => [p, 0]));
  for (const s of graph.segments) {
    deg.set(s.p1, deg.get(s.p1) + 1);
    deg.set(s.p2, deg.get(s.p2) + 1);
  }
  const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
  const cands = graph.points
    .filter((p) => deg.get(p) >= 3 && dist(p, A) > 1200 && dist(p, A) < 3800)
    .sort((p, q) => p.x - q.x || p.y - q.y);
  const stepPick = Math.max(1, Math.floor(cands.length / 40));
  const picks = cands.filter((_, i) => i % stepPick === 0);
  const options = [];
  for (const B of picks) {
    const p1 = graph.getShortestPath(A, B);
    if (!p1) continue;
    const used1 = new Set(p1.segments);
    for (const C of picks) {
      if (C === B || dist(B, C) < 1200) continue;
      const p2 = graph.getShortestPath(B, C, used1);
      if (!p2) continue;
      const used2 = new Set([...used1, ...p2.segments]);
      const p3 = graph.getShortestPath(C, A, used2);
      if (!p3) continue;
      const route = [...p1, ...p2.slice(1), ...p3.slice(1, -1)];
      if (new Set(route).size !== route.length) continue; // no node visited twice
      const L = p1.length_ + p2.length_ + p3.length_;
      if (L < 6000 || L > 12000) continue;
      const score = turnSharpness([...route, route[0], route[1]]) * 400 + Math.abs(L - 9000) * 0.2;
      options.push({ score, B, C, L });
    }
  }
  options.sort((a, b) => a.score - b.score || a.L - b.L);
  for (const opt of options.slice(0, 40)) {
    try {
      const wp = [A, opt.B, opt.C];
      const track = new Track(graph, { type: 'circuit', laps: 2, waypoints: wp.map((p) => graph.points.indexOf(p)) }, { ...DEFAULT_PARAMS, roadWidth: width });
      if (!corridorsMerge(track)) return wp;
    } catch {
      /* try the next option */
    }
  }
  throw new Error('No suitable city loop found');
}

/** True when two distant parts of the route run so close that their walls merge (shortcuts). */
function corridorsMerge(track) {
  const s = track.samples;
  const minGap = track.width * 1.6;
  for (let i = 0; i < s.length; i += 3) {
    for (let j = i + 3; j < s.length; j += 3) {
      const along = Math.min(Math.abs(s[j].s - s[i].s), track.length - Math.abs(s[j].s - s[i].s));
      if (along < track.width * 4) continue;
      if (Math.hypot(s[i].x - s[j].x, s[i].y - s[j].y) < minGap) return true;
    }
  }
  return false;
}

// ---------- synthetic race tracks ----------
function loopGraph(points) {
  const pts = points.map(([x, y]) => new Point(Math.round(x * 100) / 100, Math.round(y * 100) / 100));
  const segs = pts.map((p, i) => new Segment(p, pts[(i + 1) % pts.length]));
  return new Graph(pts, segs);
}

function syntheticMap({ id, name, description, points, roadWidth, laps, seed }) {
  const graph = loopGraph(points);
  const params = { ...DEFAULT_PARAMS, roadWidth, roadRoundness: 12, buildingMinLength: 180 };
  const world = new World(graph, params);
  world.generateDecor(seed);
  const n = graph.points.length;
  const every = Math.max(1, Math.floor(n / 12));
  const waypoints = [];
  for (let i = 0; i < n; i += every) waypoints.push(i);
  return serializeMap({
    id,
    meta: { name, description, author: 'Generated by scripts/build-maps.mjs', source: 'Synthetic (HGRC)', license: 'Same as the HGRC project', created: CREATED },
    params,
    graph,
    track: { type: 'circuit', laps, waypoints },
    world,
    seed,
  });
}

{
  // Oval: two 2400-unit straights joined by semicircles of radius 750; point 0 mid main straight.
  const pts = [];
  const R = 750;
  const half = 1200;
  for (let x = 0; x <= half; x += 300) pts.push([x, R]);
  for (let k = 1; k < 14; k++) {
    const a = Math.PI / 2 - (Math.PI * k) / 14;
    pts.push([half + R * Math.cos(a), R * Math.sin(a)]);
  }
  for (let x = half; x >= -half; x -= 300) pts.push([x, -R]);
  for (let k = 1; k < 14; k++) {
    const a = -Math.PI / 2 - (Math.PI * k) / 14;
    pts.push([-half + R * Math.cos(a), R * Math.sin(a)]);
  }
  for (let x = -half; x < 0; x += 300) pts.push([x, R]);
  // reversed so that point 0 (the start line) is on the main straight at x = -300
  emit(syntheticMap({ id: 'oval-raceway', name: 'Oval Raceway', description: 'Fast beginner oval: two long straights and two wide turns.', points: pts.reverse().map(([x, y]) => [x, y]), roadWidth: 200, laps: 3, seed: 11 }), { difficulty: 'easy' });
}

{
  // Serpentine: radial wave r = R + A sin(5t): alternating fast and tight corners.
  const pts = [];
  const N = 90;
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2;
    const r = 1900 + 420 * Math.sin(5 * t);
    pts.push([r * Math.cos(t), r * Math.sin(t)]);
  }
  emit(syntheticMap({ id: 'serpentine', name: 'Serpentine', description: 'Flowing five-lobe circuit with alternating fast sweepers and tighter corners.', points: pts, roadWidth: 180, laps: 2, seed: 23 }), { difficulty: 'medium' });
}

{
  // Figure eight (lemniscate of Gerono, stretched): the track crosses itself in the middle.
  const pts = [];
  // 98 points starting at t = pi/4 so that no point sits exactly on the crossing and the
  // start line is on the top of the right-hand lobe.
  const N = 98;
  for (let i = 0; i < N; i++) {
    const t = Math.PI / 4 + (i / N) * Math.PI * 2;
    pts.push([1900 * Math.sin(t), 1100 * Math.sin(t) * Math.cos(t) * 2]);
  }
  emit(syntheticMap({ id: 'figure-eight', name: 'Figure Eight', description: 'A crossover circuit: watch for traffic at the crossing.', points: pts, roadWidth: 180, laps: 2, seed: 37 }), { difficulty: 'medium' });
}

const order = ['oval-raceway', 'serpentine', 'figure-eight', 'hilltop-sprint', 'city-circuit', 'city-sprint'];
results.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
writeFileSync(join(out, 'index.json'), JSON.stringify({ format: 'hgrc-map-index', version: 1, maps: results }, null, 2) + '\n');
console.log(`maps/index.json: ${results.length} maps`);
