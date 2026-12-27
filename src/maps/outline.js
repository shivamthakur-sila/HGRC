// A track's shape as a small outline for map cards: n points along the route, scaled to fit a
// 100 x 100 box (aspect kept, centred). World +y stays down, as in the 2D view.

/** Returns a flat [x0, y0, x1, y1, ...] of n points, each rounded to 0.1. */
export function trackOutline(track, n = 48) {
  const s = track.samples;
  if (!s?.length || n < 2) return [];
  const N = s.length;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const k = track.closed ? Math.floor((i * N) / n) : Math.round((i * (N - 1)) / (n - 1));
    pts.push(s[Math.min(N - 1, k)]);
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const w = maxX - minX;
  const h = maxY - minY;
  const k = 100 / Math.max(w, h, 1e-9);
  const ox = (100 - w * k) / 2;
  const oy = (100 - h * k) / 2;
  const r = (v) => Math.round(v * 10) / 10;
  return pts.flatMap((p) => [r((p.x - minX) * k + ox), r((p.y - minY) * k + oy)]);
}
