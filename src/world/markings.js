// Decorative road markings (stop, yield, crossing, parking, traffic light).
// They are part of map files and drawn in the views; race cars do not obey them.
import { Point } from '../geometry/point.js';
import { Segment } from '../geometry/segment.js';
import { Envelope } from '../geometry/envelope.js';
import { add, angle, lerp2D, perpendicular, scale, translate } from '../core/math.js';

export const MARKING_TYPES = ['stop', 'yield', 'crossing', 'parking', 'light'];

export class Marking {
  constructor(type, center, dir, width, height) {
    this.type = type;
    this.center = center;
    this.dir = dir;
    this.width = width;
    this.height = type === 'light' ? 18 : height;
    const support = new Segment(
      translate(center, angle(dir), this.height / 2),
      translate(center, angle(dir), -this.height / 2),
    );
    this.poly = Envelope.polygonFor(support.p1, support.p2, width, 0);
    this.state = 'off'; // traffic lights only
  }

  static fromJSON(m) {
    return new Marking(m.type, new Point(m.center[0], m.center[1]), new Point(m.dir[0], m.dir[1]), m.width, m.height);
  }

  toJSON() {
    const r = (v) => Math.round(v * 1000) / 1000;
    return {
      type: this.type,
      center: [r(this.center.x), r(this.center.y)],
      dir: [r(this.dir.x), r(this.dir.y)],
      width: this.width,
      height: this.height,
    };
  }

  draw(ctx) {
    switch (this.type) {
      case 'stop':
      case 'yield':
        return this.#drawWord(ctx, this.type.toUpperCase());
      case 'crossing':
        return this.#drawCrossing(ctx);
      case 'parking':
        return this.#drawParking(ctx);
      case 'light':
        return this.#drawLight(ctx);
      default:
        return this.poly.draw(ctx);
    }
  }

  #drawWord(ctx, word) {
    this.poly.segments[2].draw(ctx, { width: 5, color: 'white' });
    ctx.save();
    ctx.translate(this.center.x, this.center.y);
    ctx.rotate(angle(this.dir) - Math.PI / 2);
    ctx.scale(1, 3);
    ctx.beginPath();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'white';
    ctx.font = 'bold ' + this.height * 0.3 + 'px Arial';
    ctx.fillText(word, 0, 1);
    ctx.restore();
  }

  #drawCrossing(ctx) {
    const perp = perpendicular(this.dir);
    new Segment(add(this.center, scale(perp, this.width / 2)), add(this.center, scale(perp, -this.width / 2))).draw(ctx, {
      width: this.height,
      color: 'white',
      dash: [11, 11],
    });
  }

  #drawParking(ctx) {
    for (const border of [this.poly.segments[0], this.poly.segments[2]]) border.draw(ctx, { width: 5, color: 'white' });
    ctx.save();
    ctx.translate(this.center.x, this.center.y);
    ctx.rotate(angle(this.dir));
    ctx.beginPath();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'white';
    ctx.font = 'bold ' + this.height * 0.9 + 'px Arial';
    ctx.fillText('P', 0, 3);
    ctx.restore();
  }

  #drawLight(ctx) {
    const perp = perpendicular(this.dir);
    const line = new Segment(add(this.center, scale(perp, this.width / 2)), add(this.center, scale(perp, -this.width / 2)));
    const green = lerp2D(line.p1, line.p2, 0.2);
    const yellow = lerp2D(line.p1, line.p2, 0.5);
    const red = lerp2D(line.p1, line.p2, 0.8);
    new Segment(red, green).draw(ctx, { width: this.height, cap: 'round' });
    const s = this.height * 0.6;
    green.draw(ctx, { size: s, color: this.state === 'green' ? '#0F0' : '#060' });
    yellow.draw(ctx, { size: s, color: this.state === 'yellow' ? '#FF0' : '#660' });
    red.draw(ctx, { size: s, color: this.state === 'red' ? '#F00' : '#600' });
  }
}

/** Cycles traffic lights by elapsed seconds (classic timing: 2 s green, 1 s yellow per light). */
export function updateLights(markings, graph, seconds) {
  const lights = markings.filter((m) => m.type === 'light');
  if (!lights.length) return;
  const junctions = graph.points.filter((p) => graph.getSegmentsWithPoint(p).length > 2);
  if (!junctions.length) return;
  const groups = new Map();
  for (const light of lights) {
    let best = junctions[0];
    let bd = Infinity;
    for (const j of junctions) {
      const d = Math.hypot(j.x - light.center.x, j.y - light.center.y);
      if (d < bd) {
        bd = d;
        best = j;
      }
    }
    if (!groups.has(best)) groups.set(best, []);
    groups.get(best).push(light);
  }
  const green = 2;
  const yellow = 1;
  const tick = Math.floor(seconds);
  for (const group of groups.values()) {
    const cTick = tick % (group.length * (green + yellow));
    const idx = Math.floor(cTick / (green + yellow));
    const state = cTick % (green + yellow) < green ? 'green' : 'yellow';
    group.forEach((l, i) => (l.state = i === idx ? state : 'red'));
  }
}
