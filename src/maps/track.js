// Race track built from a road graph and a list of waypoints: centreline, walls, start grid,
// progress tracking (laps, positions, wrong-way) and a smoothed racing line for the AI.
import { Point } from '../geometry/point.js';
import { Segment } from '../geometry/segment.js';
import { Polygon } from '../geometry/polygon.js';
import { Envelope } from '../geometry/envelope.js';
import { clamp } from '../core/math.js';
import { SegmentGrid } from '../sim/spatialGrid.js';

export const SAMPLE_STEP = 10;
const GRID_FIRST = 70; // distance of the first grid row behind the start line
const GRID_ROW = 80; // distance between grid rows
const GRID_STAGGER = 30;

/** Concatenates shortest paths between successive waypoints. Throws when a leg is unreachable. */
export function routeFromWaypoints(graph, waypoints, closed) {
  const pts = waypoints.map((i) => graph.points[i]);
  const legs = closed ? pts.length : pts.length - 1;
  const route = [];
  const segs = [];
  for (let k = 0; k < legs; k++) {
    const a = pts[k];
    const b = pts[(k + 1) % pts.length];
    if (a === b) continue;
    const path = graph.getShortestPath(a, b);
    if (!path) throw new Error(`Waypoint ${k + 2 > pts.length ? 1 : k + 2} cannot be reached from waypoint ${k + 1} (check one-way roads).`);
    for (let i = route.length ? 1 : 0; i < path.length; i++) route.push(path[i]);
    segs.push(...path.segments);
  }
  if (closed && route.length > 1 && route[route.length - 1] === route[0]) route.pop();
  return { route, segments: segs };
}

export class Track {
  /**
   * @param graph   road graph
   * @param spec    { type: 'circuit'|'sprint', laps, waypoints }
   * @param params  map params (roadWidth, roadRoundness)
   */
  constructor(graph, spec, params) {
    this.type = spec.type;
    this.closed = spec.type === 'circuit';
    this.laps = this.closed ? spec.laps || 3 : 1;
    this.width = params.roadWidth;
    const { route, segments } = routeFromWaypoints(graph, spec.waypoints, this.closed);
    if (route.length < 2) throw new Error('The route is too short: pick waypoints further apart.');
    this.route = route;
    this.routeSegments = [...new Set(segments)];

    this.#resample();
    if (this.length < 600) throw new Error(`The route is only ${Math.round(this.length)} units long; at least 600 is needed.`);

    // Walls: outline of the union of road pieces along the route (like the classic corridor).
    const polys = this.routeSegments.map((s) => Envelope.polygonFor(s.p1, s.p2, this.width, Math.max(8, params.roadRoundness)));
    this.walls = Polygon.union(polys);
    this.wallGrid = new SegmentGrid(this.walls, 200);

    if (this.closed) {
      this.startS = 0;
      this.raceDistance = this.length * this.laps;
    } else {
      this.startS = Math.min(GRID_FIRST + GRID_ROW * 4 + 40, this.length * 0.3);
      this.finishS = this.length - Math.min(80, this.length * 0.05);
      this.raceDistance = this.finishS - this.startS;
    }
    this.#racingLine(params);
    this.bounds = boundsOf(this.samples);
  }

  #resample() {
    const pts = this.route;
    const poly = this.closed ? [...pts, pts[0]] : pts;
    const cum = [0];
    for (let i = 1; i < poly.length; i++) cum.push(cum[i - 1] + Math.hypot(poly[i].x - poly[i - 1].x, poly[i].y - poly[i - 1].y));
    const L = cum[cum.length - 1];
    const n = this.closed ? Math.max(8, Math.round(L / SAMPLE_STEP)) : Math.max(2, Math.round(L / SAMPLE_STEP) + 1);
    const step = this.closed ? L / n : L / (n - 1);
    const samples = [];
    let seg = 1;
    for (let i = 0; i < n; i++) {
      const s = Math.min(i * step, L);
      while (seg < poly.length - 1 && cum[seg] < s) seg++;
      const a = poly[seg - 1];
      const b = poly[seg];
      const segLen = cum[seg] - cum[seg - 1] || 1;
      const t = clamp((s - cum[seg - 1]) / segLen, 0, 1);
      samples.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, s, tx: 0, ty: -1, rx: 0, ry: 0, curv: 0, vmax: Infinity });
    }
    this.samples = samples;
    this.length = L;
    this.step = step;
    for (let i = 0; i < n; i++) {
      const p = this.sample(i - 2);
      const q = this.sample(i + 2);
      let dx = q.x - p.x;
      let dy = q.y - p.y;
      const m = Math.hypot(dx, dy) || 1;
      samples[i].tx = dx / m;
      samples[i].ty = dy / m;
    }
  }

  /** Sample by index, wrapping on circuits and clamping on sprints. */
  sample(i) {
    const n = this.samples.length;
    if (this.closed) return this.samples[((i % n) + n) % n];
    return this.samples[clamp(i, 0, n - 1)];
  }

  /** Interpolated centreline position at arc length s. */
  pointAt(s) {
    if (this.closed) s = ((s % this.length) + this.length) % this.length;
    else s = clamp(s, 0, this.length);
    const f = s / this.step;
    const i = Math.floor(f);
    const a = this.sample(i);
    const b = this.sample(i + 1);
    const t = f - i;
    const tx = a.tx + (b.tx - a.tx) * t;
    const ty = a.ty + (b.ty - a.ty) * t;
    const m = Math.hypot(tx, ty) || 1;
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      rx: a.rx + (b.rx - a.rx) * t,
      ry: a.ry + (b.ry - a.ry) * t,
      tx: tx / m,
      ty: ty / m,
      idx: i,
      vmax: Math.min(a.vmax, b.vmax),
    };
  }

  /** Car heading angle (game convention: 0 faces -y, positive turns left) for a tangent. */
  static angleOf(tx, ty) {
    return Math.atan2(-tx, -ty);
  }

  /** Grid slot k (0 = pole). Returns { x, y, angle, s, lap }. */
  gridSlot(k) {
    const row = Math.floor(k / 2);
    const col = k % 2;
    const d = GRID_FIRST + row * GRID_ROW + col * GRID_STAGGER;
    const sRaw = this.startS - d;
    const s = this.closed ? ((sRaw % this.length) + this.length) % this.length : Math.max(10, sRaw);
    const lap = this.closed ? Math.floor(sRaw / this.length) : 0;
    const p = this.pointAt(s);
    const lateral = Math.min(this.width * 0.22, 30) * (col ? 1 : -1);
    // normal pointing to the right of travel: (-ty, tx)
    return {
      x: p.x - p.ty * lateral,
      y: p.y + p.tx * lateral,
      angle: Track.angleOf(p.tx, p.ty),
      s,
      lap,
      idx: Math.round(s / this.step) % this.samples.length,
    };
  }

  /** Position, tangent and normal at the start line (for drawing). */
  startLine() {
    return this.pointAt(this.startS);
  }

  finishLine() {
    return this.pointAt(this.closed ? this.startS : this.finishS);
  }

  /**
   * Nearest centreline location to (x, y), searching only near sample `hint` when given
   * (so progress cannot jump to another part of the track that happens to be close by).
   */
  locate(x, y, hint = -1, back = 20, ahead = 50) {
    const n = this.samples.length;
    let best = -1;
    let bestD = Infinity;
    if (hint < 0) {
      for (let i = 0; i < n; i++) {
        const p = this.samples[i];
        const d = (p.x - x) ** 2 + (p.y - y) ** 2;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
    } else {
      for (let k = -back; k <= ahead; k++) {
        let i = hint + k;
        if (this.closed) i = ((i % n) + n) % n;
        else if (i < 0 || i >= n) continue;
        const p = this.samples[i];
        const d = (p.x - x) ** 2 + (p.y - y) ** 2;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
    }
    // refine on the neighbouring sample intervals
    const p = this.samples[best];
    let s = p.s;
    let lateral = 0;
    let dist = Math.sqrt(bestD);
    for (const j of [best - 1, best]) {
      if (!this.closed && (j < 0 || j + 1 >= n)) continue;
      const a = this.sample(j);
      const b = this.sample(j + 1);
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const len2 = abx * abx + aby * aby || 1;
      const t = ((x - a.x) * abx + (y - a.y) * aby) / len2;
      if (t < 0 || t > 1) continue;
      const qx = a.x + abx * t;
      const qy = a.y + aby * t;
      const d = Math.hypot(x - qx, y - qy);
      if (d <= dist + 1e-6) {
        dist = d;
        const sa = j < 0 ? a.s - this.length : a.s;
        s = sa + this.step * t;
        lateral = ((x - qx) * -aby + (y - qy) * abx) / Math.sqrt(len2); // + = right of travel
      }
    }
    if (this.closed) s = ((s % this.length) + this.length) % this.length;
    return { idx: best, s, dist, lateral };
  }

  /** Arc-length progress since the start line; negative on the grid. */
  progressOf(lap, s) {
    if (this.closed) return lap * this.length + s - this.startS;
    return s - this.startS;
  }

  #racingLine(params) {
    const n = this.samples.length;
    const maxDev = Math.max(0, this.width / 2 - 24);
    const rx = this.samples.map((p) => p.x);
    const ry = this.samples.map((p) => p.y);
    const tmpX = new Float64Array(n);
    const tmpY = new Float64Array(n);
    const iterations = 160;
    for (let it = 0; it < iterations; it++) {
      for (let i = 0; i < n; i++) {
        let a = i - 1;
        let b = i + 1;
        if (this.closed) {
          a = (a + n) % n;
          b = b % n;
        } else if (i === 0 || i === n - 1) {
          tmpX[i] = rx[i];
          tmpY[i] = ry[i];
          continue;
        }
        tmpX[i] = (rx[a] + 2 * rx[i] + rx[b]) / 4;
        tmpY[i] = (ry[a] + 2 * ry[i] + ry[b]) / 4;
      }
      for (let i = 0; i < n; i++) {
        const c = this.samples[i];
        let dx = tmpX[i] - c.x;
        let dy = tmpY[i] - c.y;
        const d = Math.hypot(dx, dy);
        if (d > maxDev) {
          dx *= maxDev / d;
          dy *= maxDev / d;
        }
        rx[i] = c.x + dx;
        ry[i] = c.y + dy;
      }
    }
    for (let i = 0; i < n; i++) {
      this.samples[i].rx = rx[i];
      this.samples[i].ry = ry[i];
    }
    // curvature of the racing line (heading change per unit length over +-3 samples)
    const k = 3;
    for (let i = 0; i < n; i++) {
      const a = this.sample(i - k);
      const b = this.samples[i];
      const c = this.sample(i + k);
      const h1 = Math.atan2(b.ry - a.ry, b.rx - a.rx);
      const h2 = Math.atan2(c.ry - b.ry, c.rx - b.rx);
      let dh = h2 - h1;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      const len = Math.hypot(b.rx - a.rx, b.ry - a.ry) + Math.hypot(c.rx - b.rx, c.ry - b.ry);
      b.curv = len > 1 ? Math.abs(dh) / (len / 2) : 0;
    }
    // reference speed profile for grip 1.0 (AI scales it by difficulty)
    this.speedProfile = (grip, brake, vTop) => {
      const v = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const c = Math.max(this.samples[i].curv, 1e-5);
        v[i] = Math.min(vTop, Math.sqrt(grip / c));
      }
      const passes = this.closed ? 2 : 1;
      for (let p = 0; p < passes; p++) {
        for (let i = n - 1; i >= 0; i--) {
          const j = i + 1;
          if (j >= n && !this.closed) continue;
          const vj = v[j % n];
          v[i] = Math.min(v[i], Math.sqrt(vj * vj + 2 * brake * this.step));
        }
      }
      return v;
    };
  }

  /** Evenly spaced pickup rows away from sharp corners: [{x, y, tx, ty, s}] centre points. */
  pickupRows(count = 3) {
    const rows = [];
    for (let k = 0; k < count; k++) {
      const frac = (k + 0.5) / count;
      let s = this.closed ? this.startS + this.length * frac : this.startS + this.raceDistance * frac;
      // slide to the straightest spot within +-200 units
      let bestS = s;
      let bestC = Infinity;
      for (let d = -200; d <= 200; d += 20) {
        const p = this.pointAt(s + d);
        const c = this.sample(p.idx).curv;
        if (c < bestC - 1e-4) {
          bestC = c;
          bestS = s + d;
        }
      }
      const p = this.pointAt(bestS);
      rows.push({ x: p.x, y: p.y, tx: p.tx, ty: p.ty, s: bestS });
    }
    return rows;
  }
}

function boundsOf(samples) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of samples) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

/** Convenience: builds the Track for a loaded map (see format.js loadMap). */
export function buildTrack(loaded, overrides = {}) {
  const spec = { ...loaded.trackSpec, ...overrides };
  return new Track(loaded.graph, spec, loaded.params);
}

export { Point, Segment };
