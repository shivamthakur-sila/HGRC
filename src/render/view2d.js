// Top-down Canvas 2D renderer: the lightweight view and the fallback when WebGL is missing.
// Keeps the look of the classic game (grey roads, white lines, "fake 3D" buildings and trees).
import { getFake3dPoint } from '../core/math.js';
import { CAR } from '../sim/car.js';

const GRASS = '#3a7d44';
const ROAD = '#9a9a9a';

export class View2D {
  constructor(canvas, { world, track, markings = [] }, { rotate = true } = {}) {
    this.kind = '2d';
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.world = world;
    this.track = track;
    this.markings = markings;
    this.rotate = rotate;
    this.cams = new Map();
    this.roads = world.envelopes.map((e) => ({ poly: e.poly, b: e.poly.bounds }));
    this.dashes = world.graph.segments.filter((s) => s.length() > 60);
    this.buildings = world.buildings.map((bl) => ({ ...bl, c: centroid(bl.base.points) }));
    this.trees = world.trees;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(this.canvas.clientWidth * dpr);
    const h = Math.round(this.canvas.clientHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.dpr = dpr;
  }

  /**
   * @param race   Race (cars, pickups)
   * @param views  [{ rect: {x, y, w, h} in CSS px, carId }]
   * @param alpha  interpolation factor between the previous and current physics step
   */
  render(race, views, alpha = 1, dt = 1 / 60) {
    this.resize();
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = GRASS;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    for (const v of views) this.#renderView(race, v, alpha, dt);
  }

  #camera(v, car, alpha, dt) {
    let cam = this.cams.get(v.carId);
    const x = lerp(car.px ?? car.x, car.x, alpha);
    const y = lerp(car.py ?? car.y, car.y, alpha);
    const a = lerpAngle(car.pa ?? car.angle, car.angle, alpha);
    if (!cam) {
      cam = { x, y, a, zoom: 1 };
      this.cams.set(v.carId, cam);
    }
    const k = 1 - Math.exp(-dt * 6);
    cam.a = lerpAngle(cam.a, a, this.rotate ? k : 1);
    const look = Math.min(160, Math.abs(car.speed) * 0.35);
    cam.x = x - Math.sin(a) * look;
    cam.y = y - Math.cos(a) * look;
    const targetZoom = 1.15 - Math.min(0.45, Math.abs(car.speed) / 1000);
    cam.zoom += (targetZoom - cam.zoom) * k;
    return cam;
  }

  #renderView(race, v, alpha, dt) {
    const ctx = this.ctx;
    const dpr = this.dpr;
    const car = race.byId.get(v.carId) || race.cars[0];
    const cam = this.#camera(v, car, alpha, dt);
    const { x: rx, y: ry, w, h } = v.rect;
    const zoom = cam.zoom * dpr * Math.min(1, Math.max(0.5, Math.min(w, h) / 600));
    ctx.save();
    ctx.beginPath();
    ctx.rect(rx * dpr, ry * dpr, w * dpr, h * dpr);
    ctx.clip();
    ctx.translate((rx + w / 2) * dpr, (ry + h * 0.62) * dpr);
    if (this.rotate) ctx.rotate(cam.a);
    ctx.scale(zoom, zoom);
    ctx.translate(-cam.x, -cam.y);
    const reach = Math.hypot(w, h) * dpr / zoom + 200;
    const inView = (px, py, pad = 0) => Math.abs(px - cam.x) < reach + pad && Math.abs(py - cam.y) < reach + pad;
    const boxIn = (b) => b.maxX > cam.x - reach && b.minX < cam.x + reach && b.maxY > cam.y - reach && b.minY < cam.y + reach;

    // roads
    ctx.fillStyle = ROAD;
    ctx.strokeStyle = ROAD;
    ctx.lineWidth = 14;
    ctx.lineJoin = 'round';
    for (const r of this.roads) {
      if (!boxIn(r.b)) continue;
      path(ctx, r.poly.points);
      ctx.fill();
      ctx.stroke();
    }
    // centre dashes
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 4;
    ctx.setLineDash([24, 24]);
    ctx.beginPath();
    for (const s of this.dashes) {
      if (!inView(s.p1.x, s.p1.y, s.length()) && !inView(s.p2.x, s.p2.y)) continue;
      ctx.moveTo(s.p1.x, s.p1.y);
      ctx.lineTo(s.p2.x, s.p2.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    // track barriers
    ctx.lineWidth = 7;
    ctx.lineCap = 'butt';
    ctx.strokeStyle = '#f4f4f4';
    this.#walls(ctx, inView);
    ctx.strokeStyle = '#d22';
    ctx.setLineDash([18, 18]);
    this.#walls(ctx, inView);
    ctx.setLineDash([]);
    // start and finish lines
    this.#checkerLine(ctx, this.track.startLine());
    if (!this.track.closed) this.#checkerLine(ctx, this.track.finishLine());
    for (const m of this.markings) if (inView(m.center.x, m.center.y)) m.draw(ctx);

    // pickups
    const t = performance.now() / 1000;
    for (const p of race.pickups) {
      if (!p.active || !inView(p.x, p.y)) continue;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(t * 2);
      ctx.fillStyle = 'rgba(60,220,255,0.85)';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.fillRect(-11, -11, 22, 22);
      ctx.strokeRect(-11, -11, 22, 22);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.rotate(-t * 2 - (this.rotate ? cam.a : 0));
      ctx.fillText('?', 0, 1);
      ctx.restore();
    }

    // cars
    for (const c of race.cars) {
      const cx = lerp(c.px ?? c.x, c.x, alpha);
      const cy = lerp(c.py ?? c.y, c.y, alpha);
      if (!inView(cx, cy)) continue;
      drawCar(ctx, c, cx, cy, lerpAngle(c.pa ?? c.angle, c.angle, alpha), c.id === v.carId);
    }

    // buildings and trees, far to near
    const view = { x: cam.x, y: cam.y };
    const items = [];
    for (const b of this.buildings) if (inView(b.c.x, b.c.y, 300)) items.push({ d: dist2(b.c, view), b });
    for (const tr of this.trees) if (inView(tr.center.x, tr.center.y, 200)) items.push({ d: dist2(tr.center, view), tr });
    items.sort((a, b) => b.d - a.d);
    for (const it of items) {
      if (it.b) drawBuilding(ctx, it.b, view);
      else drawTree(ctx, it.tr, view);
    }
    ctx.restore();
  }

  #walls(ctx, inView) {
    ctx.beginPath();
    for (const s of this.track.walls) {
      if (!inView(s.p1.x, s.p1.y, 400)) continue;
      ctx.moveTo(s.p1.x, s.p1.y);
      ctx.lineTo(s.p2.x, s.p2.y);
    }
    ctx.stroke();
  }

  #checkerLine(ctx, p) {
    const half = this.track.width / 2;
    const nx = -p.ty;
    const ny = p.tx;
    const cells = 10;
    const size = (half * 2) / cells;
    for (let r = 0; r < 2; r++) {
      for (let i = 0; i < cells; i++) {
        ctx.fillStyle = (i + r) % 2 ? '#111' : '#fff';
        const off = -half + i * size;
        const along = (r - 1) * size;
        ctx.beginPath();
        const ax = p.x + nx * off + p.tx * along;
        const ay = p.y + ny * off + p.ty * along;
        ctx.moveTo(ax, ay);
        ctx.lineTo(ax + nx * size, ay + ny * size);
        ctx.lineTo(ax + nx * size + p.tx * size, ay + ny * size + p.ty * size);
        ctx.lineTo(ax + p.tx * size, ay + p.ty * size);
        ctx.fill();
      }
    }
  }

  /** Small overview map of the track with car dots. */
  drawMinimap(ctx, race, highlightIds = []) {
    const { width: w, height: h } = ctx.canvas;
    const b = this.track.bounds;
    const pad = 8;
    const s = Math.min((w - pad * 2) / (b.maxX - b.minX || 1), (h - pad * 2) / (b.maxY - b.minY || 1));
    const ox = (w - (b.maxX - b.minX) * s) / 2 - b.minX * s;
    const oy = (h - (b.maxY - b.minY) * s) / 2 - b.minY * s;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = Math.max(2, this.track.width * s * 0.6);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    this.track.samples.forEach((p, i) => (i ? ctx.lineTo(p.x * s + ox, p.y * s + oy) : ctx.moveTo(p.x * s + ox, p.y * s + oy)));
    if (this.track.closed) ctx.closePath();
    ctx.stroke();
    const st = this.track.startLine();
    ctx.fillStyle = '#ff0';
    ctx.fillRect(st.x * s + ox - 3, st.y * s + oy - 3, 6, 6);
    for (const c of race.cars) {
      const me = highlightIds.includes(c.id);
      ctx.beginPath();
      ctx.fillStyle = c.color;
      ctx.globalAlpha = c.kind === 'ghost' ? 0.5 : 1;
      ctx.arc(c.x * s + ox, c.y * s + oy, me ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (me) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }

  dispose() {}
}

const lerp = (a, b, t) => a + (b - a) * t;
function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
function centroid(pts) {
  let x = 0;
  let y = 0;
  for (const p of pts) {
    x += p.x;
    y += p.y;
  }
  return { x: x / pts.length, y: y / pts.length };
}
function path(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

export function drawCar(ctx, c, x, y, angle, highlight = false) {
  const L = CAR.length;
  const W = CAR.width;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-angle);
  if (c.kind === 'ghost' || c.ghostT > 0) ctx.globalAlpha = c.kind === 'ghost' ? 0.4 : 0.6;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  roundRect(ctx, -W / 2 + 3, -L / 2 + 4, W, L, 7);
  ctx.fill();
  if (c.boostT > 0) {
    ctx.fillStyle = 'rgba(255,160,40,0.9)';
    ctx.beginPath();
    ctx.moveTo(-8, L / 2);
    ctx.lineTo(0, L / 2 + 18 + Math.random() * 10);
    ctx.lineTo(8, L / 2);
    ctx.fill();
  }
  ctx.fillStyle = '#222';
  for (const [wx, wy] of [[-W / 2 - 2, -L / 2 + 8], [W / 2 - 4, -L / 2 + 8], [-W / 2 - 2, L / 2 - 18], [W / 2 - 4, L / 2 - 18]]) ctx.fillRect(wx, wy, 6, 11);
  ctx.fillStyle = c.color;
  roundRect(ctx, -W / 2, -L / 2, W, L, 7);
  ctx.fill();
  ctx.fillStyle = 'rgba(20,30,45,0.85)';
  roundRect(ctx, -W / 2 + 4, -L / 2 + 11, W - 8, 11, 3);
  ctx.fill();
  roundRect(ctx, -W / 2 + 5, L / 2 - 15, W - 10, 7, 2);
  ctx.fill();
  ctx.fillStyle = '#ffe9a0';
  ctx.fillRect(-W / 2 + 3, -L / 2, 6, 3);
  ctx.fillRect(W / 2 - 9, -L / 2, 6, 3);
  ctx.fillStyle = '#c00';
  ctx.fillRect(-W / 2 + 3, L / 2 - 3, 6, 3);
  ctx.fillRect(W / 2 - 9, L / 2 - 3, 6, 3);
  if (highlight) {
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    roundRect(ctx, -W / 2 - 3, -L / 2 - 3, W + 6, L + 6, 9);
    ctx.stroke();
  }
  if (c.shieldT > 0) {
    ctx.strokeStyle = 'rgba(120,200,255,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, W * 0.95, L * 0.7, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawBuilding(ctx, b, view) {
  const base = b.base.points;
  const h = b.height * 0.6;
  const top = base.map((p) => getFake3dPoint(p, view, h));
  const sides = [];
  for (let i = 0; i < base.length; i++) {
    const j = (i + 1) % base.length;
    sides.push({ pts: [base[i], base[j], top[j], top[i]], d: dist2(mid(base[i], base[j]), view) });
  }
  sides.sort((a, b2) => b2.d - a.d);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#555';
  for (const s of sides) {
    path(ctx, s.pts);
    ctx.fillStyle = '#e8e3da';
    ctx.fill();
    ctx.stroke();
  }
  path(ctx, top);
  ctx.fillStyle = '#b5543f';
  ctx.fill();
  ctx.stroke();
}

const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

function drawTree(ctx, t, view) {
  const top = getFake3dPoint(t.center, view, 110);
  const r = t.size / 2;
  for (let k = 0; k < 4; k++) {
    const f = k / 3;
    const cx = lerp(t.center.x, top.x, f);
    const cy = lerp(t.center.y, top.y, f);
    ctx.beginPath();
    ctx.fillStyle = `rgb(${30 + k * 12},${100 + k * 22},${40 + k * 8})`;
    ctx.arc(cx, cy, r * (1 - f * 0.55), 0, Math.PI * 2);
    ctx.fill();
  }
}
