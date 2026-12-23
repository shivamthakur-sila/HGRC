// Gamepad input (standard mapping): left stick or D-pad left/right steers, RT or D-pad up
// accelerates, LT, B or D-pad down brakes, A, X or RB = item, Y = reset.
import { clamp } from '../core/math.js';

export function listGamepads() {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return [];
  return [...navigator.getGamepads()].filter(Boolean).map((g) => ({ index: g.index, id: g.id }));
}

export class GamepadInput {
  constructor(index = 0) {
    this.kind = 'gamepad';
    this.index = index;
    this.label = `Gamepad ${index + 1}`;
  }

  poll() {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    const g = pads[this.index];
    if (!g || !g.connected) return { steer: 0, throttle: 0, brake: 0, action: false, respawn: false, tracked: false };
    const b = (i) => (g.buttons[i] ? g.buttons[i].value || (g.buttons[i].pressed ? 1 : 0) : 0);
    let x = g.axes[0] || 0;
    const dz = 0.12;
    x = Math.abs(x) < dz ? 0 : Math.sign(x) * ((Math.abs(x) - dz) / (1 - dz));
    if (b(14)) x = -1;
    if (b(15)) x = 1;
    return {
      steer: clamp(x, -1, 1),
      throttle: Math.max(b(7), b(12)),
      brake: Math.max(b(6), b(13), b(1)),
      action: b(0) > 0.5 || b(2) > 0.5 || b(5) > 0.5,
      respawn: b(3) > 0.5,
      tracked: true,
    };
  }

  dispose() {}
}
