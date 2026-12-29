// Heads-up display: one DOM overlay per player view (position, lap, time, best lap, speed
// with a bar, item, messages), plus the minimap and the white-out for the Flash item.
// Layout (D-009): race info top left, minimap top right with the hand status under it,
// speed bottom right, item bottom left; the middle of the screen stays clear for the road.
import { ITEMS } from '../sim/items.js';

export function formatTime(t) {
  if (t == null || !Number.isFinite(t)) return '--:--.--';
  const sign = t < 0 ? '-' : '';
  t = Math.abs(t);
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${sign}${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
}

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

const el = (tag, cls, parent, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
};

/** The hand status line: tracking quality, or what the hands are doing when that explains the car. */
export function handStatus(inp) {
  const q = inp.quality || (inp.tracked ? 'good' : 'lost');
  if (!inp.tracked) return { q, text: inp.lostLong ? '✋ hands lost: show your hands' : '✋ hands lost' };
  return { q, text: inp.braking ? '✋ braking' : `✋ ${q}` };
}

export class Hud {
  constructor(container, players, { minimap = true, maxSpeed = 420 } = {}) {
    this.container = container;
    this.maxSpeed = maxSpeed;
    this.views = players.map((p) => {
      const root = el('div', 'hud-view', container);
      const top = el('div', 'hud-top', root);
      const place = el('div', 'hud-place', top);
      const lap = el('div', 'hud-lap', top);
      const time = el('div', 'hud-time', top);
      const best = el('div', 'hud-best', top);
      const name = el('div', 'hud-name', root, p.name);
      const item = el('div', 'hud-item', root);
      const speed = el('div', 'hud-speed', root);
      // built once; update() changes only the number and the bar width
      const speedNum = el('b', '', speed, '0');
      el('span', 'hud-unit', speed, 'km/h');
      const speedBar = el('i', '', el('span', 'hud-speedbar', speed));
      const msg = el('div', 'hud-msg', root);
      const sub = el('div', 'hud-sub', root);
      const hand = el('div', 'hud-hand', root);
      const flash = el('div', 'hud-flash', root);
      const preview = p.preview ? el('canvas', 'hud-preview', root) : null;
      if (preview) {
        preview.width = 240;
        preview.height = 135;
      }
      return { p, root, place, lap, time, best, name, item, speed, speedNum, speedBar, msg, sub, hand, flash, preview, msgUntil: 0, lastText: '' };
    });
    container.classList.toggle('split', players.length > 1);
    this.minimap = minimap ? el('canvas', 'hud-minimap', container) : null;
    if (this.minimap) {
      this.minimap.width = 220;
      this.minimap.height = 160;
    }
    this.lastUpdate = 0;
  }

  layout(rects) {
    this.views.forEach((v, i) => {
      const r = rects[i];
      Object.assign(v.root.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
    });
    // the minimap sits at the top right of the first view (the left or top half in split screen)
    if (this.minimap && rects[0]) {
      const r = rects[0];
      const W = this.container.clientWidth || r.x + r.w;
      // side by side, the pause button sits over the middle: keep the minimap clear of it
      const gap = r.x + r.w < W - 4 ? 34 : 12;
      Object.assign(this.minimap.style, { top: r.y + 12 + 'px', right: Math.max(0, W - (r.x + r.w)) + gap + 'px' });
    }
  }

  /** Shows a short message in one view (index) or all views (null). */
  flashMessage(index, text, ms = 1500, cls = '') {
    const now = performance.now();
    for (const [i, v] of this.views.entries()) {
      if (index !== null && index !== i) continue;
      v.msg.textContent = text;
      v.msg.className = 'hud-msg show ' + cls;
      v.msgUntil = now + ms;
    }
  }

  update(race, inputs = []) {
    const now = performance.now();
    const track = race.track;
    const total = race.cars.filter((c) => c.kind !== 'ghost').length;
    const textTick = now - this.lastUpdate > 66;
    if (textTick) this.lastUpdate = now;
    this.views.forEach((v, i) => {
      const car = race.byId.get(v.p.carId);
      if (!car) return;
      v.flash.style.opacity = car.flashT > 0 ? Math.min(1, car.flashT / 1.2).toFixed(2) : '0';
      if (!textTick) return;
      v.place.innerHTML = `<b>${car.place}</b><small>/${total}</small>`;
      if (track.closed) {
        const lap = Math.min(track.laps, Math.max(1, Math.floor(car.progress / track.length) + 1));
        v.lap.textContent = car.finished ? 'Finished' : `Lap ${lap}/${track.laps}`;
      } else {
        const pct = Math.max(0, Math.min(100, (car.progress / track.raceDistance) * 100));
        v.lap.textContent = car.finished ? 'Finished' : `${pct.toFixed(0)}%`;
      }
      const t = car.finished ? car.finishTime : Math.max(0, race.time);
      v.time.textContent = formatTime(t);
      v.best.textContent = car.bestLap ? `Best ${formatTime(car.bestLap)}` : '';
      v.speedNum.textContent = String(Math.round(Math.abs(car.speed) * 0.36));
      v.speedBar.style.width = Math.min(100, (Math.abs(car.speed) / this.maxSpeed) * 100).toFixed(1) + '%';
      v.item.textContent = car.item ? `${ITEMS[car.item].icon} ${ITEMS[car.item].label}` : '';
      v.item.className = 'hud-item' + (car.item ? ' has' : '');
      // messages: countdown, wrong way, finish
      let text = '';
      let cls = '';
      if (race.phase === 'countdown') {
        const n = Math.ceil(-race.time);
        text = n > 0 ? String(n) : 'GO!';
        cls = 'big';
      } else if (race.time < 1) {
        text = 'GO!';
        cls = 'big';
      } else if (car.finished) {
        text = `${ordinal(car.finishPlace || car.place)} place`;
        cls = 'big';
      } else if (car.wrongWayT > 1) {
        text = 'WRONG WAY';
        cls = 'warn';
      }
      if (text) {
        v.msg.textContent = text;
        v.msg.className = 'hud-msg show ' + cls;
      } else if (now > v.msgUntil) v.msg.className = 'hud-msg';
      // hand status
      const inp = inputs[i];
      if (inp && v.p.hands) {
        const { q, text: status } = handStatus(inp);
        v.hand.className = 'hud-hand show q-' + q;
        v.hand.textContent = status;
      } else v.hand.className = 'hud-hand';
      v.sub.textContent = car.boostT > 0 ? 'BOOST' : car.shieldT > 0 ? 'SHIELD' : car.flashT > 0 ? 'FLASHED!' : '';
    });
  }

  dispose() {
    for (const v of this.views) v.root.remove();
    this.minimap?.remove();
  }
}
