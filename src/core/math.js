// Small 2D vector and geometry helpers shared by the whole game.
// Points are plain {x, y} objects (or Point instances); functions return new Points.
import { Point } from '../geometry/point.js';

export const EPS = 0.001;
export const TAU = Math.PI * 2;

export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (v - a) / (b - a);
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const degToRad = (d) => (d * Math.PI) / 180;
export const radToDeg = (r) => (r * 180) / Math.PI;

export const add = (a, b) => new Point(a.x + b.x, a.y + b.y);
export const subtract = (a, b) => new Point(a.x - b.x, a.y - b.y);
export const scale = (p, s) => new Point(p.x * s, p.y * s);
export const dot = (a, b) => a.x * b.x + a.y * b.y;
export const cross = (a, b) => a.x * b.y - a.y * b.x;
export const magnitude = (p) => Math.hypot(p.x, p.y);
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const distanceSq = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
export const average = (a, b) => new Point((a.x + b.x) / 2, (a.y + b.y) / 2);
export const perpendicular = (p) => new Point(-p.y, p.x);
export const angle = (p) => Math.atan2(p.y, p.x);
export const lerp2D = (a, b, t) => new Point(lerp(a.x, b.x, t), lerp(a.y, b.y, t));

export function normalize(p) {
  const m = magnitude(p);
  return m === 0 ? new Point(0, 0) : new Point(p.x / m, p.y / m);
}

export function translate(loc, ang, offset) {
  return new Point(loc.x + Math.cos(ang) * offset, loc.y + Math.sin(ang) * offset);
}

/** Wraps an angle to (-PI, PI]. */
export function wrapAngle(a) {
  a = a % TAU;
  if (a <= -Math.PI) a += TAU;
  if (a > Math.PI) a -= TAU;
  return a;
}

/**
 * Intersection of segment AB with segment CD.
 * Returns {x, y, offset} where offset is the position along AB (0..1), or null.
 * Near-parallel segments (|denominator| <= EPS) never intersect, which keeps polygon
 * operations stable (the classic code had a guarded and an unguarded copy: KI-17).
 */
export function getIntersection(A, B, C, D) {
  const tTop = (D.x - C.x) * (A.y - C.y) - (D.y - C.y) * (A.x - C.x);
  const uTop = (C.y - A.y) * (A.x - B.x) - (C.x - A.x) * (A.y - B.y);
  const bottom = (D.y - C.y) * (B.x - A.x) - (D.x - C.x) * (B.y - A.y);
  if (Math.abs(bottom) > EPS) {
    const t = tTop / bottom;
    const u = uTop / bottom;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
      return { x: lerp(A.x, B.x, t), y: lerp(A.y, B.y, t), offset: t };
    }
  }
  return null;
}

export function polysIntersect(poly1, poly2) {
  for (let i = 0; i < poly1.length; i++) {
    const a = poly1[i];
    const b = poly1[(i + 1) % poly1.length];
    for (let j = 0; j < poly2.length; j++) {
      if (getIntersection(a, b, poly2[j], poly2[(j + 1) % poly2.length])) return true;
    }
  }
  return false;
}

/** Closest point on segment AB to P, with t in [0,1]. */
export function closestPointOnSegment(P, A, B) {
  const abx = B.x - A.x;
  const aby = B.y - A.y;
  const len2 = abx * abx + aby * aby;
  let t = len2 === 0 ? 0 : ((P.x - A.x) * abx + (P.y - A.y) * aby) / len2;
  t = clamp(t, 0, 1);
  return { x: A.x + abx * t, y: A.y + aby * t, t };
}

export function getNearestPoint(loc, points, threshold = Number.MAX_SAFE_INTEGER) {
  let minDist = Number.MAX_SAFE_INTEGER;
  let nearest = null;
  for (const point of points) {
    const d = distance(point, loc);
    if (d < minDist && d < threshold) {
      minDist = d;
      nearest = point;
    }
  }
  return nearest;
}

export function getNearestSegment(loc, segments, threshold = Number.MAX_SAFE_INTEGER) {
  let minDist = Number.MAX_SAFE_INTEGER;
  let nearest = null;
  for (const seg of segments) {
    const d = seg.distanceToPoint(loc);
    if (d < minDist && d < threshold) {
      minDist = d;
      nearest = seg;
    }
  }
  return nearest;
}

/** Axis-aligned bounding box of a list of points. */
export function bounds(points) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

export const boundsOverlap = (a, b, pad = 0) =>
  a.minX - pad <= b.maxX && b.minX - pad <= a.maxX && a.minY - pad <= b.maxY && b.minY - pad <= a.maxY;

/** The classic "fake 3D" lean used by top-down buildings and trees. */
export function getFake3dPoint(point, viewPoint, height) {
  const dir = normalize(subtract(point, viewPoint));
  const dist = distance(point, viewPoint);
  const scaler = Math.atan(dist / 300) / (Math.PI / 2);
  return add(point, scale(dir, height * scaler));
}
