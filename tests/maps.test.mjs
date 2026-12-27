import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateMap, parseMapText, loadMap, serializeMap } from '../src/maps/format.js';
import { Track } from '../src/maps/track.js';
import { parseOsm, onewayDirection } from '../src/world/osm.js';
import { Graph } from '../src/world/graph.js';
import { Point } from '../src/geometry/point.js';
import { Segment } from '../src/geometry/segment.js';
import { World } from '../src/world/world.js';

const root = new URL('../', import.meta.url);
const index = JSON.parse(readFileSync(new URL('maps/index.json', root), 'utf8'));
const readMap = (file) => JSON.parse(readFileSync(new URL('maps/' + file, root), 'utf8'));

test('every bundled map validates and builds a track', () => {
  assert.ok(index.maps.length >= 6);
  for (const m of index.maps) {
    const data = readMap(m.file);
    const v = validateMap(data);
    assert.ok(v.ok, `${m.id}: ${v.errors.join('; ')}`);
    const loaded = loadMap(data);
    const track = new Track(loaded.graph, loaded.trackSpec, loaded.params);
    assert.ok(track.walls.length > 10, m.id);
    assert.equal(Math.round(track.length), m.length, `${m.id} length matches index.json`);
    if (/openstreetmap/i.test(data.meta.source)) assert.match(data.meta.attribution, /OpenStreetMap contributors/);
  }
});

test('validation rejects broken or hostile map files', () => {
  const good = readMap('oval-raceway.json');
  const clone = () => JSON.parse(JSON.stringify(good));
  assert.ok(validateMap(good).ok);
  let bad = clone();
  bad.format = 'other';
  assert.ok(!validateMap(bad).ok);
  bad = clone();
  bad.graph.segments.push([0, 99999]);
  assert.ok(!validateMap(bad).ok);
  bad = clone();
  bad.graph.points[0] = [NaN, 0];
  assert.ok(!validateMap(bad).ok);
  bad = clone();
  bad.track.waypoints = [0];
  assert.ok(!validateMap(bad).ok);
  bad = clone();
  bad.id = '../../etc';
  assert.ok(!validateMap(bad).ok);
  assert.throws(() => parseMapText('const world = World.load({});'), /Not valid JSON/);
  assert.throws(() => parseMapText('{"format":"hgrc-map"}'), /Invalid map/);
});

test('an unreachable waypoint gives a readable error instead of a crash', () => {
  const p = [new Point(0, 0), new Point(1000, 0), new Point(5000, 5000), new Point(6000, 5000)];
  const g = new Graph(p, [new Segment(p[0], p[1]), new Segment(p[2], p[3])]);
  assert.throws(() => new Track(g, { type: 'sprint', waypoints: [0, 3] }, { roadWidth: 100, roadRoundness: 10 }), /cannot be reached/);
});

test('track: grid slots sit on the road behind the start line, progress increases along the loop', () => {
  const data = readMap('oval-raceway.json');
  const loaded = loadMap(data);
  const track = new Track(loaded.graph, loaded.trackSpec, loaded.params);
  for (let k = 0; k < 8; k++) {
    const slot = track.gridSlot(k);
    const loc = track.locate(slot.x, slot.y);
    assert.ok(loc.dist < track.width / 2, `slot ${k} on the road`);
    assert.ok(track.progressOf(slot.lap, slot.s) < 0, `slot ${k} behind the line`);
  }
  // walk the centreline once: progress via local search wraps exactly one lap
  let idx = 0;
  let lap = 0;
  let s = 0;
  for (let d = 0; d <= track.length + 50; d += 25) {
    const p = track.pointAt(d);
    const loc = track.locate(p.x, p.y, idx);
    if (loc.s - s < -track.length / 2) lap++;
    idx = loc.idx;
    s = loc.s;
  }
  assert.equal(lap, 1);
});

test('serializeMap round-trips graph, track and decor', () => {
  const p = [new Point(0, 0), new Point(2000, 0), new Point(2000, 1500), new Point(0, 1500)];
  const g = new Graph(p, p.map((q, i) => new Segment(q, p[(i + 1) % 4])));
  const world = new World(g, { roadWidth: 120 });
  world.generateRoads();
  world.generateDecor(5);
  const data = serializeMap({ id: 'square', meta: { name: 'Square' }, params: world.params, graph: g, track: { type: 'circuit', laps: 2, waypoints: [0, 1, 2, 3] }, world, seed: 5 });
  assert.ok(validateMap(data).ok, validateMap(data).errors.join());
  const loaded = loadMap(JSON.parse(JSON.stringify(data)));
  assert.equal(loaded.world.buildings.length, world.buildings.length);
  assert.equal(loaded.world.trees.length, world.trees.length);
  const again = new World(g, { roadWidth: 120 });
  again.generateRoads();
  again.generateDecor(5);
  assert.deepEqual(again.decorToJSON(), world.decorToJSON(), 'decor generation is deterministic');
});

test('OSM import: one-way only from real tags (KI-14), bad data is skipped', () => {
  assert.equal(onewayDirection({ oneway: 'no' }), 0);
  assert.equal(onewayDirection({ oneway: 'yes' }), 1);
  assert.equal(onewayDirection({ oneway: '-1' }), -1);
  assert.equal(onewayDirection({ lanes: '1' }), 0);
  assert.equal(onewayDirection({ junction: 'roundabout' }), 1);
  assert.equal(onewayDirection(undefined), 0);
  const data = {
    elements: [
      { type: 'node', id: 1, lat: 51.0, lon: 7.0 },
      { type: 'node', id: 2, lat: 51.001, lon: 7.0 },
      { type: 'node', id: 3, lat: 51.001, lon: 7.001 },
      { type: 'way', id: 10, nodes: [1, 2], tags: { highway: 'residential', oneway: 'no' } },
      { type: 'way', id: 11, nodes: [2, 3], tags: { highway: 'residential', oneway: '-1' } },
      { type: 'way', id: 12, nodes: [3, 999], tags: { highway: 'residential' } },
      { type: 'way', id: 13, nodes: [1, 3], tags: { building: 'yes' } },
    ],
  };
  const { graph, stats } = parseOsm(data);
  assert.equal(stats.segments, 2);
  assert.equal(stats.oneWay, 1);
  const ow = graph.segments.find((s) => s.oneWay);
  assert.equal(ow.p1.osmId, 3, 'oneway=-1 is reversed');
  const north = graph.points.find((q) => q.osmId === 2);
  const south = graph.points.find((q) => q.osmId === 1);
  assert.ok(north.y < south.y, 'north is up');
  assert.ok(Math.abs(Math.abs(north.y - south.y) - 1110) < 5, '0.001 deg latitude is about 111 m = 1110 units');
  assert.throws(() => parseOsm({ foo: 1 }), /elements/);
});

// D-009 (2026-12-27): roads about 20% wider; decor placed around the wider roads
const WIDTH = { 'city-circuit': 125, 'city-sprint': 125, 'hilltop-sprint': 125, serpentine: 180, 'figure-eight': 180, 'oval-raceway': 200 };
test('bundled maps use the widened roads (D-009)', () => {
  for (const m of index.maps) assert.equal(readMap(m.file).params.roadWidth, WIDTH[m.id], m.id);
});

test('no building stands on a road of its own map', () => {
  for (const m of index.maps) {
    const loaded = loadMap(readMap(m.file), { generateDecor: false });
    const half = loaded.params.roadWidth / 2;
    for (const b of loaded.world.buildings) {
      const pts = b.base.points;
      const c = new Point(pts.reduce((s, p) => s + p.x, 0) / pts.length, pts.reduce((s, p) => s + p.y, 0) / pts.length);
      const d = Math.min(...loaded.graph.segments.map((s) => s.distanceToPoint(c)));
      assert.ok(d > half, `${m.id}: building centre ${d.toFixed(0)} from a road (half width ${half})`);
    }
  }
});
