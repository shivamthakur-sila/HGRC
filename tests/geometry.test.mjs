import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getIntersection, wrapAngle, normalize, closestPointOnSegment } from '../src/core/math.js';
import { Point } from '../src/geometry/point.js';
import { Segment } from '../src/geometry/segment.js';
import { Polygon } from '../src/geometry/polygon.js';
import { Envelope } from '../src/geometry/envelope.js';
import { Graph } from '../src/world/graph.js';
import { createRng, hashString } from '../src/core/rng.js';

test('getIntersection finds crossing segments and ignores parallel ones', () => {
  const hit = getIntersection({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 });
  assert.ok(hit);
  assert.equal(hit.x, 5);
  assert.equal(hit.offset, 0.5);
  assert.equal(getIntersection({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 1 }, { x: 10, y: 1 }), null);
  assert.equal(getIntersection({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 5, y: -1 }, { x: 5, y: 1 }), null);
});

test('helpers are safe on degenerate input', () => {
  assert.deepEqual({ ...normalize({ x: 0, y: 0 }) }, { x: 0, y: 0, z: 0 });
  assert.ok(Math.abs(wrapAngle(3 * Math.PI) - Math.PI) < 1e-9);
  assert.deepEqual(closestPointOnSegment({ x: 5, y: 5 }, { x: 0, y: 0 }, { x: 0, y: 0 }), { x: 0, y: 0, t: 0 });
  const s = new Segment(new Point(1, 1), new Point(1, 1));
  assert.equal(s.distanceToPoint(new Point(4, 5)), 5);
});

test('polygon containsPoint (even-odd) and union of overlapping road pieces', () => {
  const sq = new Polygon([new Point(0, 0), new Point(10, 0), new Point(10, 10), new Point(0, 10)]);
  assert.ok(sq.containsPoint(new Point(5, 5)));
  assert.ok(!sq.containsPoint(new Point(15, 5)));
  const a = Envelope.polygonFor(new Point(0, 0), new Point(100, 0), 20, 8);
  const b = Envelope.polygonFor(new Point(100, 0), new Point(100, 100), 20, 8);
  const outline = Polygon.union([a, b]);
  assert.ok(outline.length > 0);
  // no outline segment lies strictly inside either piece
  for (const s of outline) {
    const mid = new Point((s.p1.x + s.p2.x) / 2, (s.p1.y + s.p2.y) / 2);
    assert.ok(!(a.containsPoint(mid) && b.containsPoint(mid)));
  }
});

test('graph shortest path respects one-way roads and returns null when unreachable (KI-15)', () => {
  const p = [new Point(0, 0), new Point(100, 0), new Point(200, 0), new Point(500, 500)];
  const g = new Graph(p, [new Segment(p[0], p[1]), new Segment(p[1], p[2], true)]);
  const path = g.getShortestPath(p[0], p[2]);
  assert.deepEqual(path.map((q) => q.x), [0, 100, 200]);
  assert.equal(path.length_, 200);
  assert.equal(g.getShortestPath(p[2], p[0]), null, 'against the one-way');
  assert.equal(g.getShortestPath(p[0], p[3]), null, 'disconnected');
});

test('graph JSON round trip and classic format import', () => {
  const p = [new Point(0, 0), new Point(100, 0.123456)];
  const g = new Graph(p, [new Segment(p[0], p[1], true)]);
  const j = g.toJSON();
  assert.deepEqual(j, { points: [[0, 0], [100, 0.12]], segments: [[0, 1, 1]] });
  const back = Graph.fromJSON(j);
  assert.equal(back.segments[0].oneWay, true);
  const classic = Graph.fromClassic({ points: [{ x: 1, y: 2 }, { x: 3, y: 4 }], segments: [{ p1: { x: 1, y: 2 }, p2: { x: 3, y: 4 }, oneWay: false }] });
  assert.equal(classic.segments[0].p2, classic.points[1]);
});

test('insertPointOnNearestSegment splits a road', () => {
  const p = [new Point(0, 0), new Point(100, 0)];
  const g = new Graph(p, [new Segment(p[0], p[1])]);
  const q = g.insertPointOnNearestSegment(new Point(40, 10));
  assert.equal(q.x, 40);
  assert.equal(q.y, 0);
  assert.equal(g.segments.length, 2);
  assert.equal(g.insertPointOnNearestSegment(new Point(-5, 0)), p[0]);
});

test('seeded random numbers are reproducible', () => {
  const a = createRng(42);
  const b = createRng(42);
  const xs = Array.from({ length: 5 }, () => a.next());
  assert.deepEqual(xs, Array.from({ length: 5 }, () => b.next()));
  assert.ok(xs.every((x) => x >= 0 && x < 1));
  assert.notDeepEqual(xs, Array.from({ length: 5 }, () => createRng(43).next()));
  assert.equal(hashString('abc'), hashString('abc'));
});
