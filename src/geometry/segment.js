import { add, distance, dot, magnitude, normalize, scale, subtract } from '../core/math.js';

export class Segment {
  constructor(p1, p2, oneWay = false) {
    this.p1 = p1;
    this.p2 = p2;
    this.oneWay = oneWay;
  }

  length() {
    return distance(this.p1, this.p2);
  }

  directionVector() {
    return normalize(subtract(this.p2, this.p1));
  }

  equals(seg) {
    return this.includes(seg.p1) && this.includes(seg.p2);
  }

  includes(point) {
    return this.p1.equals(point) || this.p2.equals(point);
  }

  distanceToPoint(point) {
    const proj = this.projectPoint(point);
    if (proj.offset > 0 && proj.offset < 1) return distance(point, proj.point);
    return Math.min(distance(point, this.p1), distance(point, this.p2));
  }

  /** Projection of point onto the infinite line; offset is 0 at p1 and 1 at p2. */
  projectPoint(point) {
    const a = subtract(point, this.p1);
    const b = subtract(this.p2, this.p1);
    const len = magnitude(b);
    if (len === 0) return { point: this.p1, offset: 0 };
    const normB = scale(b, 1 / len);
    const scaler = dot(a, normB);
    return { point: add(this.p1, scale(normB, scaler)), offset: scaler / len };
  }

  draw(ctx, { width = 2, color = 'black', dash = [], cap = 'butt' } = {}) {
    ctx.beginPath();
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.lineCap = cap;
    ctx.setLineDash(this.oneWay ? [4, 4] : dash);
    ctx.moveTo(this.p1.x, this.p1.y);
    ctx.lineTo(this.p2.x, this.p2.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}
