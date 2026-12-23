// Input source that drives a car with bare hands: shared camera tracker + per-player steering.
import { HandSteering } from './handSteering.js';
import { HAND_CONNECTIONS, toScreen } from './handGeometry.js';

export class HandInput {
  constructor(tracker, options = {}) {
    this.kind = 'hands';
    this.tracker = tracker;
    this.steering = new HandSteering(options);
    this.label = options.scheme === 'one' ? `Hand (one-hand${options.side && options.side !== 'any' ? ', ' + options.side + ' side' : ''})` : 'Hands (wheel)';
    this.off = tracker.onResult((res, aspect) => this.steering.update(res.hands, res.t, aspect));
  }

  calibrate() {
    this.steering.startCalibration(performance.now());
  }

  get itemHint() {
    return this.steering.itemHint;
  }

  poll(now = performance.now()) {
    return this.steering.output(now);
  }

  dispose() {
    this.off();
  }
}

/**
 * Draws the mirrored camera image, hand skeletons, the virtual wheel and a quality badge.
 * Used for the calibration screen, the in-race preview and the mirror-AR overlay.
 */
export function drawHandPreview(ctx, tracker, steerings = [], { video = true, wheel = true, alpha = 1 } = {}) {
  const { width: w, height: h } = ctx.canvas;
  ctx.save();
  ctx.clearRect(0, 0, w, h);
  const v = tracker.video;
  if (video && v && v.videoWidth) {
    ctx.globalAlpha = alpha;
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(v, 0, 0, w, h);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
  }
  const aspect = tracker.aspect;
  const sx = (p) => {
    const s = toScreen(p, aspect, true);
    return { x: (s.x / aspect) * w, y: s.y * h };
  };
  ctx.lineWidth = Math.max(2, w / 220);
  for (const hand of tracker.latest.hands) {
    const pts = hand.landmarks.map(sx);
    ctx.strokeStyle = 'rgba(80,255,180,0.9)';
    ctx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
      ctx.moveTo(pts[a].x, pts[a].y);
      ctx.lineTo(pts[b].x, pts[b].y);
    }
    ctx.stroke();
    ctx.fillStyle = '#fff';
    for (const p of pts) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(2, w / 300), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (wheel) {
    for (const st of steerings) {
      const d = st.debug;
      if (d.palms.length === 2) {
        const [a, b] = d.palms.map((p) => ({ x: (p.x / aspect) * w, y: p.y * h }));
        const cx = (a.x + b.x) / 2;
        const cy = (a.y + b.y) / 2;
        const r = Math.hypot(b.x - a.x, b.y - a.y) / 2;
        ctx.strokeStyle = d.fist ? 'rgba(255,80,80,0.95)' : 'rgba(255,255,255,0.85)';
        ctx.lineWidth = Math.max(4, w / 90);
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}
