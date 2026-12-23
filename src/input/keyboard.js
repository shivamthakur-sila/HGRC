// Keyboard input. Several KeyboardInput instances can share one keyboard (split screen):
// each one reads its own keys from a single shared key-state tracker.
import { clamp } from '../core/math.js';

export const KEY_LAYOUTS = Object.freeze({
  any: {
    label: 'Arrows or WASD, Space = item, R = reset',
    left: ['ArrowLeft', 'KeyA'],
    right: ['ArrowRight', 'KeyD'],
    up: ['ArrowUp', 'KeyW'],
    down: ['ArrowDown', 'KeyS'],
    action: ['Space', 'ShiftLeft', 'ShiftRight'],
    respawn: ['KeyR'],
  },
  wasd: {
    label: 'WASD, Space = item, R = reset',
    left: ['KeyA'],
    right: ['KeyD'],
    up: ['KeyW'],
    down: ['KeyS'],
    action: ['Space'],
    respawn: ['KeyR'],
  },
  arrows: {
    label: 'Arrow keys, Enter = item, Backspace = reset',
    left: ['ArrowLeft'],
    right: ['ArrowRight'],
    up: ['ArrowUp'],
    down: ['ArrowDown'],
    action: ['Enter', 'NumpadEnter', 'ShiftRight'],
    respawn: ['Backspace', 'Numpad0'],
  },
});

const GAME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'Backspace']);

class KeyState {
  constructor() {
    this.down = new Set();
    this.attached = false;
    this.capture = false; // when true, game keys do not scroll the page
  }
  attach() {
    if (this.attached || typeof window === 'undefined') return;
    this.attached = true;
    window.addEventListener('keydown', (e) => {
      if (isTyping(e.target)) return;
      this.down.add(e.code);
      if (this.capture && GAME_KEYS.has(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());
    document.addEventListener('visibilitychange', () => document.hidden && this.down.clear());
  }
  any(codes) {
    return codes.some((c) => this.down.has(c));
  }
}

function isTyping(el) {
  return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
}

export const keyState = new KeyState();

export class KeyboardInput {
  constructor(layout = 'any') {
    this.kind = 'keyboard';
    this.layout = KEY_LAYOUTS[layout] || KEY_LAYOUTS.any;
    this.label = 'Keyboard (' + this.layout.label + ')';
    this.steer = 0;
    this.last = 0;
    keyState.attach();
  }

  poll(now = performance.now()) {
    const dt = this.last ? clamp((now - this.last) / 1000, 0, 0.1) : 1 / 60;
    this.last = now;
    const k = keyState;
    const target = (k.any(this.layout.right) ? 1 : 0) - (k.any(this.layout.left) ? 1 : 0);
    // ramp the digital steering so small taps give small corrections
    const rate = target === 0 ? 8 : Math.sign(target) !== Math.sign(this.steer) ? 9 : 4.5;
    this.steer += clamp(target - this.steer, -rate * dt, rate * dt);
    return {
      steer: this.steer,
      throttle: k.any(this.layout.up) ? 1 : 0,
      brake: k.any(this.layout.down) ? 1 : 0,
      action: k.any(this.layout.action),
      respawn: k.any(this.layout.respawn),
      tracked: true,
    };
  }

  dispose() {}
}
