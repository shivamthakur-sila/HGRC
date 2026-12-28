// Pure geometry for the 3D scenery (D-009, plan Task 11): plain numbers in, plain numbers out, no
// three.js, so it can be unit-tested in Node (tests/render.test.mjs).

/**
 * Corner stretches of a track that get red-and-white kerbs.
 *
 * A span is a run of samples whose racing-line curvature is at least `minCurv`, all turning the
 * same way, for at least `minLength` units. The track's `curv` is unsigned, so the turn direction
 * comes from the racing line (`rx`, `ry`, the same smooth line `curv` is measured on; the centreline
 * if a sample has none): `side` +1 means the inside of the corner is along (-ty, tx), -1 the other
 * way. On a circuit, a corner that runs across the last sample is one span with `to` past the end
 * (`to >= samples.length`): read indices modulo the sample count.
 *
 * @param {{x:number,y:number,tx:number,ty:number,curv:number,rx?:number,ry?:number}[]} samples
 * @param {boolean} closed
 * @returns {{ from: number, to: number, side: -1|1 }[]}
 */
export function kerbSpans(samples, closed, { minCurv = 1 / 900, minLength = 60 } = {}) {
  const n = samples.length;
  if (n < 3) return [];
  const at = (i) => (closed ? samples[((i % n) + n) % n] : samples[Math.max(0, Math.min(n - 1, i))]);
  const K = 3; // as track.js measures curv: the racing line's heading change over +-3 samples
  const px = (p) => p.rx ?? p.x;
  const py = (p) => p.ry ?? p.y;
  const turn = new Int8Array(n);
  for (let i = 0; i < n; i++) {
    if (!(Math.abs(samples[i].curv) >= minCurv)) continue;
    const a = at(i - K);
    const b = samples[i];
    const c = at(i + K);
    const cross = (px(b) - px(a)) * (py(c) - py(b)) - (py(b) - py(a)) * (px(c) - px(b));
    turn[i] = cross > 0 ? 1 : cross < 0 ? -1 : 0;
  }
  const runs = [];
  for (let i = 0; i < n; i++) {
    if (!turn[i]) continue;
    const last = runs[runs.length - 1];
    if (last && last.to === i - 1 && last.side === turn[i]) last.to = i;
    else runs.push({ from: i, to: i, side: turn[i] });
  }
  // a corner across the start/finish of a circuit: join its two halves
  if (closed && runs.length > 1) {
    const first = runs[0];
    const last = runs[runs.length - 1];
    if (first.from === 0 && last.to === n - 1 && first.side === last.side) {
      runs.shift();
      last.to = n + first.to;
    }
  }
  const length = (r) => {
    let len = 0;
    for (let i = r.from; i < r.to; i++) {
      const a = at(i);
      const b = at(i + 1);
      len += Math.hypot(b.x - a.x, b.y - a.y);
    }
    return len;
  };
  return runs.filter((r) => length(r) >= minLength);
}

/**
 * Window rectangles on one building wall, in wall units: u along the wall from its first corner,
 * v up from the ground. One window per bay per floor; bays are `bayW` wide inside a `margin` at
 * each end, floors are `floorH` high.
 *
 * @returns {{ u0: number, u1: number, v0: number, v1: number }[]}
 */
export function windowGrid(len, height, { floorH = 30, bayW = 40, margin = 8 } = {}) {
  const bays = Math.max(0, Math.floor((len - 2 * margin) / bayW));
  const floors = Math.max(0, Math.floor(height / floorH));
  const out = [];
  for (let f = 0; f < floors; f++) {
    const v0 = f * floorH + 12;
    const v1 = f * floorH + floorH - 4;
    for (let i = 0; i < bays; i++) {
      const u0 = margin + i * bayW + 8;
      out.push({ u0, u1: u0 + bayW - 16, v0, v1 });
    }
  }
  return out;
}

/** Orders a ground triangle (x, z pairs) so that its face normal points up (+Y). */
export function upTri(ax, az, bx, bz, cx, cz) {
  // (b - a) x (c - a), y component = dz1 * dx2 - dx1 * dz2
  const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
  return ny >= 0 ? [ax, az, bx, bz, cx, cz] : [ax, az, cx, cz, bx, bz];
}

/**
 * Smooth seeded value noise in [0, 1] on a 64 x 64 lattice that repeats every 64 units of input:
 * used for the large-scale tint that hides the grass photo's repeat.
 * @param {() => number} random  a seeded generator's next()
 */
export function valueNoise(random) {
  const N = 64;
  const v = Float32Array.from({ length: N * N }, () => random());
  const at = (i, j) => v[(((j % N) + N) % N) * N + (((i % N) + N) % N)];
  const smooth = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = smooth(x - i);
    const fy = smooth(y - j);
    const top = at(i, j) + (at(i + 1, j) - at(i, j)) * fx;
    const bottom = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fx;
    return top + (bottom - top) * fy;
  };
}

/**
 * Distance from (x, y) along the unit direction (dx, dy) to the first edge of any polygon, or `max`
 * when nothing is hit within it. The menu scene's orbit camera uses it to stay in front of buildings.
 * @param {Array<{points: Array<{x: number, y: number}>}>} polygons  building footprints
 */
export function rayClearance(x, y, dx, dy, max, polygons) {
  let best = max;
  for (const poly of polygons) {
    const p = poly.points;
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      const b = p[(i + 1) % p.length];
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue; // parallel
      const t = ((a.x - x) * ey - (a.y - y) * ex) / den; // along the ray
      const u = ((a.x - x) * dy - (a.y - y) * dx) / den; // along the edge
      if (t >= 0 && t < best && u >= 0 && u <= 1) best = t;
    }
  }
  return best;
}
