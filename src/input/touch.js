// Phone controls: tilt to steer (device orientation) with on-screen BRAKE and ITEM buttons and
// automatic acceleration. On-screen arrows steer until tilt readings arrive (and always when
// there is no motion sensor or no permission; desktop browsers often have the API but no sensor).
// Fixes from the classic phone mode (docs/classic/known-issues.md): permission is asked from a
// tap on iOS (KI-05), the tilt at the first poll of the race is "straight ahead", and there is no
// repeated "explode" sound (KI-08).
import { clamp } from '../core/math.js';

export async function requestMotionPermission() {
  const DOE = typeof window !== 'undefined' ? window.DeviceOrientationEvent : undefined;
  if (!DOE) return 'unsupported';
  if (typeof DOE.requestPermission === 'function') {
    try {
      return (await DOE.requestPermission()) === 'granted' ? 'granted' : 'denied';
    } catch {
      return 'denied';
    }
  }
  return 'granted';
}

export class TouchTiltInput {
  /** @param {HTMLElement} container element that receives the on-screen buttons */
  constructor(container, { useTilt = true, fullLockDeg = 28, autoGas = true } = {}) {
    this.kind = 'touch';
    this.label = useTilt ? 'Tilt + touch' : 'Touch buttons';
    this.useTilt = useTilt;
    this.fullLock = fullLockDeg;
    this.autoGas = autoGas;
    this.tilt = null;
    this.neutral = null; // set from the first tilt reading of the race
    this.pressed = new Set();
    this.el = document.createElement('div');
    this.el.className = 'touch-pad';
    const buttons = [
      ['brake', 'BRAKE'],
      ['action', 'ITEM'],
      ['gas', 'GAS'],
    ];
    buttons.unshift(['left', '◀'], ['right', '▶']);
    for (const [id, text] of buttons) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'touch-btn touch-' + id;
      b.textContent = text;
      b.setAttribute('aria-label', id);
      const on = (e) => {
        e.preventDefault();
        this.pressed.add(id);
        b.classList.add('down');
      };
      const off = (e) => {
        e.preventDefault();
        this.pressed.delete(id);
        b.classList.remove('down');
      };
      b.addEventListener('pointerdown', on);
      b.addEventListener('pointerup', off);
      b.addEventListener('pointercancel', off);
      b.addEventListener('pointerleave', off);
      this.el.appendChild(b);
    }
    container.appendChild(this.el);
    this.onOrient = (e) => {
      if (e.gamma == null || e.beta == null) return;
      const ang = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
      let v;
      if (ang === 90) v = e.beta;
      else if (ang === -90 || ang === 270) v = -e.beta;
      else v = e.gamma;
      this.tilt = v;
      this.el.classList.add('has-tilt'); // hides the arrow buttons (styles/app.css)
    };
    if (useTilt) window.addEventListener('deviceorientation', this.onOrient);
  }

  calibrate() {
    if (this.tilt != null) this.neutral = this.tilt;
  }

  #arrows() {
    return (this.pressed.has('right') ? 1 : 0) - (this.pressed.has('left') ? 1 : 0);
  }

  poll() {
    let steer = this.#arrows();
    const tracked = true;
    if (this.useTilt && this.tilt != null) {
      if (this.neutral === null) this.neutral = this.tilt;
      const d = this.tilt - this.neutral;
      steer = Math.abs(d) < 2 ? 0 : clamp(d / this.fullLock, -1, 1);
    }
    const brake = this.pressed.has('brake') ? 1 : 0;
    const gas = this.pressed.has('gas') || (this.autoGas && !brake) ? 1 : 0;
    return { steer, throttle: gas, brake, action: this.pressed.has('action'), respawn: false, autoRespawn: true, tracked };
  }

  dispose() {
    window.removeEventListener('deviceorientation', this.onOrient);
    this.el.remove();
  }
}
