import { Point } from '../geometry/point.js';
import { Segment } from '../geometry/segment.js';

/** Road network: points joined by (optionally one-way) segments. */
export class Graph {
  constructor(points = [], segments = []) {
    this.points = points;
    this.segments = segments;
  }

  /** Compact JSON form: points as [x, y], segments as [i, j] or [i, j, 1] for one-way i→j. */
  toJSON() {
    const index = new Map(this.points.map((p, i) => [p, i]));
    return {
      points: this.points.map((p) => [round(p.x), round(p.y)]),
      segments: this.segments.map((s) => {
        const a = index.get(s.p1);
        const b = index.get(s.p2);
        return s.oneWay ? [a, b, 1] : [a, b];
      }),
    };
  }

  static fromJSON(data) {
    const points = data.points.map(([x, y]) => new Point(x, y));
    const segments = data.segments.map(([a, b, oneWay]) => new Segment(points[a], points[b], !!oneWay));
    return new Graph(points, segments);
  }

  /** Classic save format: points as {x, y} and segments referencing points by value. */
  static fromClassic(info) {
    const points = info.points.map((p) => new Point(p.x, p.y));
    const find = (q) => points.find((p) => p.x === q.x && p.y === q.y);
    const segments = info.segments.map((s) => new Segment(find(s.p1), find(s.p2), !!s.oneWay));
    return new Graph(points, segments);
  }

  hash() {
    return JSON.stringify(this.toJSON());
  }

  addPoint(point) {
    this.points.push(point);
  }

  containsPoint(point) {
    return this.points.find((p) => p.equals(point));
  }

  tryAddPoint(point) {
    if (!this.containsPoint(point)) {
      this.addPoint(point);
      return true;
    }
    return false;
  }

  removePoint(point) {
    for (const seg of this.getSegmentsWithPoint(point)) this.removeSegment(seg);
    const i = this.points.indexOf(point);
    if (i >= 0) this.points.splice(i, 1);
  }

  addSegment(seg) {
    this.segments.push(seg);
  }

  containsSegment(seg) {
    return this.segments.find((s) => s.equals(seg));
  }

  tryAddSegment(seg) {
    if (!this.containsSegment(seg) && !seg.p1.equals(seg.p2)) {
      this.addSegment(seg);
      return true;
    }
    return false;
  }

  removeSegment(seg) {
    const i = this.segments.indexOf(seg);
    if (i >= 0) this.segments.splice(i, 1);
  }

  getSegmentsWithPoint(point) {
    return this.segments.filter((s) => s.includes(point));
  }

  /** Segments a car may drive along when leaving `point` (respects one-way p1→p2). */
  getSegmentsLeavingFromPoint(point) {
    return this.segments.filter((s) => (s.oneWay ? s.p1.equals(point) : s.includes(point)));
  }

  /**
   * Splits the segment nearest to `loc` at the projection of `loc` and returns the new point.
   * If the projection lands on (or very near) an existing endpoint, that endpoint is returned.
   */
  insertPointOnNearestSegment(loc, snap = 1) {
    let best = null;
    let bestDist = Infinity;
    for (const s of this.segments) {
      const d = s.distanceToPoint(loc);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    if (!best) return null;
    const { point, offset } = best.projectPoint(loc);
    if (offset <= 0 || Math.hypot(point.x - best.p1.x, point.y - best.p1.y) <= snap) return best.p1;
    if (offset >= 1 || Math.hypot(point.x - best.p2.x, point.y - best.p2.y) <= snap) return best.p2;
    const p = new Point(point.x, point.y);
    this.points.push(p);
    this.removeSegment(best);
    this.segments.push(new Segment(best.p1, p, best.oneWay), new Segment(p, best.p2, best.oneWay));
    return p;
  }

  /**
   * Dijkstra shortest path from start to end (both must be points of this graph).
   * Returns the list of points, or null when end is unreachable (classic code crashed: KI-15).
   * `blocked` is an optional Set of segments that may not be used.
   */
  getShortestPath(start, end, blocked = null) {
    const adj = new Map(this.points.map((p) => [p, []]));
    for (const s of this.segments) {
      if (blocked && blocked.has(s)) continue;
      const len = s.length();
      adj.get(s.p1)?.push([s.p2, len, s]);
      if (!s.oneWay) adj.get(s.p2)?.push([s.p1, len, s]);
    }
    if (!adj.has(start) || !adj.has(end)) return null;
    const dist = new Map([[start, 0]]);
    const prev = new Map();
    const visited = new Set();
    const heap = new MinHeap();
    heap.push(0, start);
    while (heap.size) {
      const [d, u] = heap.pop();
      if (visited.has(u)) continue;
      visited.add(u);
      if (u === end) break;
      for (const [v, w, seg] of adj.get(u)) {
        const nd = d + w;
        if (nd < (dist.get(v) ?? Infinity)) {
          dist.set(v, nd);
          prev.set(v, [u, seg]);
          heap.push(nd, v);
        }
      }
    }
    if (!visited.has(end)) return null;
    const path = [end];
    const segs = [];
    let cur = end;
    while (cur !== start) {
      const [p, seg] = prev.get(cur);
      segs.unshift(seg);
      path.unshift(p);
      cur = p;
    }
    path.segments = segs;
    path.length_ = dist.get(end);
    return path;
  }

  dispose() {
    this.points.length = 0;
    this.segments.length = 0;
  }

  draw(ctx) {
    for (const seg of this.segments) seg.draw(ctx);
    for (const point of this.points) point.draw(ctx);
  }
}

const round = (v) => Math.round(v * 100) / 100;

class MinHeap {
  constructor() {
    this.items = [];
  }
  get size() {
    return this.items.length;
  }
  push(key, value) {
    const a = this.items;
    a.push([key, value]);
    let i = a.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (a[parent][0] <= a[i][0]) break;
      [a[parent], a[i]] = [a[i], a[parent]];
      i = parent;
    }
  }
  pop() {
    const a = this.items;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}
