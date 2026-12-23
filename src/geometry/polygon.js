import { Point } from './point.js';
import { Segment } from './segment.js';
import { average, bounds, boundsOverlap, getIntersection } from '../core/math.js';

export class Polygon {
  constructor(points) {
    this.points = points;
    this.segments = [];
    for (let i = 1; i <= points.length; i++) {
      this.segments.push(new Segment(points[i - 1], points[i % points.length]));
    }
    this._bounds = null;
  }

  static load(info) {
    return new Polygon(info.points.map((p) => new Point(p.x, p.y)));
  }

  get bounds() {
    if (!this._bounds) this._bounds = bounds(this.points);
    return this._bounds;
  }

  /**
   * Outline of the union of polygons, as a list of segments.
   * Bounding boxes are checked first, so large road networks stay tractable.
   */
  static union(polys) {
    Polygon.multiBreak(polys);
    const kept = [];
    for (let i = 0; i < polys.length; i++) {
      for (const seg of polys[i].segments) {
        const mid = average(seg.p1, seg.p2);
        let keep = true;
        for (let j = 0; j < polys.length; j++) {
          if (i === j) continue;
          const b = polys[j].bounds;
          if (mid.x < b.minX || mid.x > b.maxX || mid.y < b.minY || mid.y > b.maxY) continue;
          if (polys[j].containsPoint(mid)) {
            keep = false;
            break;
          }
        }
        if (keep) kept.push(seg);
      }
    }
    return kept;
  }

  static multiBreak(polys) {
    for (let i = 0; i < polys.length - 1; i++) {
      for (let j = i + 1; j < polys.length; j++) {
        if (boundsOverlap(polys[i].bounds, polys[j].bounds, 1)) Polygon.break(polys[i], polys[j]);
      }
    }
  }

  /** Splits the segments of both polygons at their mutual intersections. */
  static break(poly1, poly2, markIntersections = false) {
    const segs1 = poly1.segments;
    const segs2 = poly2.segments;
    for (let i = 0; i < segs1.length; i++) {
      for (let j = 0; j < segs2.length; j++) {
        const int = getIntersection(segs1[i].p1, segs1[i].p2, segs2[j].p1, segs2[j].p2);
        if (int && int.offset !== 1 && int.offset !== 0) {
          const point = new Point(int.x, int.y);
          if (markIntersections) point.intersection = true;
          let aux = segs1[i].p2;
          segs1[i].p2 = point;
          segs1.splice(i + 1, 0, new Segment(point, aux));
          aux = segs2[j].p2;
          segs2[j].p2 = point;
          segs2.splice(j + 1, 0, new Segment(point, aux));
        }
      }
    }
  }

  distanceToPoint(point) {
    return Math.min(...this.segments.map((s) => s.distanceToPoint(point)));
  }

  distanceToPoly(poly) {
    return Math.min(...this.points.map((p) => poly.distanceToPoint(p)));
  }

  intersectsPoly(poly) {
    if (!boundsOverlap(this.bounds, poly.bounds)) return false;
    for (const s1 of this.segments) {
      for (const s2 of poly.segments) {
        if (getIntersection(s1.p1, s1.p2, s2.p1, s2.p2)) return true;
      }
    }
    return false;
  }

  containsPoly(poly) {
    return poly.points.some((p) => this.containsPoint(p));
  }

  containsSegment(seg) {
    return this.containsPoint(average(seg.p1, seg.p2));
  }

  /** Even-odd ray test. */
  containsPoint(point) {
    let inside = false;
    const pts = this.points;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i];
      const b = pts[j];
      if (a.y > point.y !== b.y > point.y) {
        const x = ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x;
        if (point.x < x) inside = !inside;
      }
    }
    return inside;
  }

  draw(ctx, { stroke = 'blue', lineWidth = 2, fill = 'rgba(0,0,255,0.3)', join = 'miter' } = {}) {
    if (this.points.length === 0) return;
    ctx.beginPath();
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = join;
    ctx.moveTo(this.points[0].x, this.points[0].y);
    for (let i = 1; i < this.points.length; i++) ctx.lineTo(this.points[i].x, this.points[i].y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}
