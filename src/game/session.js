// One running race: fixed 60 Hz simulation steps, rendering with interpolation, HUD, sound,
// time-trial ghosts and the online host/client roles.
import { DT, CAR, stepCar, collideWalls } from '../sim/car.js';
import { effectMods } from '../sim/items.js';
import { cornerLift } from '../input/cornerLift.js';
import { NEUTRAL_INPUT } from '../sim/race.js';
import { View2D } from '../render/view2d.js';
import { Hud } from '../ui/hud.js';
import { GhostRecorder, placeGhost } from './ghost.js';
import { drawHandPreview } from '../input/hands/handInput.js';
import { SNAPSHOT_EVERY, encodeInput } from '../net/online.js';
import { AIDriver } from '../ai/driver.js';
import { createRng } from '../core/rng.js';
import { createBackgroundTicker } from './ticker.js';
import { saveSettings } from './storage.js';
import { AutoQuality } from '../render/autoQuality.js';
import { trackingTime } from '../input/hands/handTracker.js';

const MAX_STEPS = 15;

export function splitRects(n, w, h) {
  if (n <= 1) return [{ x: 0, y: 0, w, h }];
  if (w >= h * 1.2) return [{ x: 0, y: 0, w: Math.floor(w / 2) - 1, h }, { x: Math.ceil(w / 2) + 1, y: 0, w: Math.floor(w / 2) - 1, h }];
  return [{ x: 0, y: 0, w, h: Math.floor(h / 2) - 1 }, { x: 0, y: Math.ceil(h / 2) + 1, w, h: Math.floor(h / 2) - 1 }];
}

export class GameSession {
  /**
   * @param o.root        element holding the canvas and HUD
   * @param o.canvas      drawing canvas
   * @param o.loaded      loaded map (format.js)
   * @param o.race        Race
   * @param o.players     local players [{ carId, name, input, hands }]
   * @param o.drivers     Map carId -> AI driver
   * @param o.role        'local' | 'host' | 'client'
   * @param o.net         OnlineHost or OnlineClient
   * @param o.ghost       ghost recording to race against (time trial)
   * @param o.record      true to record a ghost of player 1 (time trial)
   * @param o.perfStep    Auto quality's ladder step forced by ?perfStep=N (scripts/perf.mjs only):
   *                      applied to the 3D view and never changed or saved
   */
  constructor(o) {
    Object.assign(this, o);
    this.role = o.role || 'local';
    this.drivers = o.drivers || new Map();
    this.paused = false;
    this.ended = false;
    this.acc = 0;
    this.last = 0;
    this.frame = 0;
    this.lostPause = false;
    this.recorder = o.record ? new GhostRecorder() : null;
    this.remoteTakeover = new Map();
    this.snapBuf = [];
  }

  async start() {
    const { settings } = this;
    this.view = null;
    // always start on a fresh canvas: a canvas keeps the first context type (2D or WebGL) it got
    const fresh = this.canvas.cloneNode(false);
    this.canvas.replaceWith(fresh);
    this.canvas = fresh;
    if (settings.renderer === '3d') {
      try {
        const mod = await import('../render/view3d.js');
        if (this.stopped) return; // quit or restarted while loading: nothing to start
        if (mod.webglAvailable()) {
          // Auto: start at the step saved on this device (Medium on a desktop, Low on a touch-first
          // device the first time) and step down while racing (autoQuality.js). Low and mirror AR
          // keep the code-made look, so they skip the art download.
          const forced = Number.isInteger(this.perfStep) ? this.perfStep : null;
          this.auto = null;
          let step = forced;
          if (settings.quality === 'auto' && forced === null) {
            this.auto = new AutoQuality({ step: settings.autoStep ?? (matchMedia('(pointer: coarse)').matches ? 5 : 0) });
            step = this.auto.step;
          }
          const quality = settings.quality === 'auto' ? (step >= 5 ? 'low' : 'medium') : settings.quality;
          const sky = settings.sky === 'sunset' ? 'sunset' : 'day';
          const speedFx = settings.speedFx ? settings.speedFx === 'on' : !matchMedia('(prefers-reduced-motion: reduce)').matches;
          let art = null;
          if (quality !== 'low' && !this.ar) art = await (await import('../render/art.js')).loadArt({ sky });
          if (this.stopped) return; // the art can take seconds to load; the player may have left meanwhile
          this.view = new mod.View3D(this.canvas, { world: this.loaded.world, track: this.race.track }, { quality, ar: !!this.ar, art, sky, speedFx });
          if (step !== null) this.view.applyStep(step);
        } else this.onNotice?.('WebGL is not available: using the 2D view.');
      } catch (e) {
        console.warn('3D view failed, falling back to 2D', e);
        this.onNotice?.('The 3D view could not start: using the 2D view.');
      }
    }
    if (!this.view) {
      if (settings.renderer === '3d') {
        // the failed WebGL attempt may have claimed the canvas
        const again = this.canvas.cloneNode(false);
        this.canvas.replaceWith(again);
        this.canvas = again;
      }
      this.view = new View2D(this.canvas, { world: this.loaded.world, track: this.race.track, markings: this.loaded.markings }, { rotate: settings.rotate2d });
      this.auto = null; // Auto quality is for the 3D view only
    }
    this.mini = this.view.kind === '2d' ? this.view : new View2D(document.createElement('canvas'), { world: { envelopes: [], graph: { segments: [] }, buildings: [], trees: [] }, track: this.race.track });
    this.hud = new Hud(this.hudRoot, this.players.map((p) => ({ carId: p.carId, name: p.name, hands: p.input.kind === 'hands', preview: p.input.kind === 'hands' && settings.hands.showPreview && !this.ar })), { maxSpeed: CAR.maxSpeed * this.race.speedMul }); // the bar fills at this race's top speed
    this.layout();
    this.onResize = () => this.layout();
    window.addEventListener('resize', this.onResize);
    this.running = true;
    this.raf = requestAnimationFrame((t) => this.#frame(t));
    if (this.role === 'host') {
      // keep simulating for the other players while this tab is hidden (no rendering then)
      this.ticker = createBackgroundTicker((now) => {
        if (document.hidden && this.running) this.#advance(now);
      });
    }
  }

  layout() {
    const w = this.root.clientWidth;
    const h = this.root.clientHeight;
    this.rects = splitRects(this.players.length, w, h);
    this.hud?.layout(this.rects);
  }

  pause(on = true) {
    if (this.role !== 'local') return false;
    this.paused = on;
    if (!on) this.last = 0;
    return true;
  }

  #pollInputs(now) {
    const vTop = CAR.maxSpeed * this.race.speedMul;
    return this.players.map((p) => {
      const i = p.input.poll(now) || NEUTRAL_INPUT;
      const car = this.race.byId.get(p.carId);
      // before the race uses it or sends it to the host, so online races see the same input
      return car ? cornerLift(i, car.speed, vTop) : i;
    });
  }

  /** Polls inputs and runs the fixed simulation steps that are due. Returns [inputs, dt]. */
  #advance(now) {
    const dt = this.last ? Math.min(0.25, (now - this.last) / 1000) : DT;
    this.last = now;
    const inputs = this.#pollInputs(now);

    // hands lost for more than 2 s: pause a local single-player race (design doc section 5)
    if (this.role === 'local' && this.players.length === 1 && this.settings.hands.pauseWhenLost && this.race.phase === 'racing') {
      const lostLong = inputs[0].lostLong === true;
      if (lostLong && !this.paused) {
        this.paused = true;
        this.lostPause = true;
        this.onLostHands?.(true);
      } else if (!lostLong && this.lostPause && inputs[0].tracked) {
        this.paused = false;
        this.lostPause = false;
        this.onLostHands?.(false);
      }
    }

    if (!this.paused) {
      this.acc += dt;
      let steps = 0;
      while (this.acc >= DT && steps < MAX_STEPS) {
        if (this.role === 'client') this.#clientStep(inputs);
        else this.#step(inputs);
        this.acc -= DT;
        steps++;
      }
      if (steps === MAX_STEPS) this.acc = 0;
    }
    return [inputs, dt];
  }

  #frame(now) {
    if (!this.running) return;
    this.raf = requestAnimationFrame((t) => this.#frame(t));
    this.frame++;
    // the real time between frames (dt is capped at 0.25 s, so it can't tell a hitch apart)
    const frameMs = this.lastFrameAt ? now - this.lastFrameAt : 0;
    this.lastFrameAt = now;
    const [inputs, dt] = this.#advance(now);
    if (this.auto) {
      // hand tracking shares the main thread; its time is left out (D-010): lowering the graphics
      // wouldn't make it faster
      const busy = trackingTime.busyMs;
      const trackerMs = this.lastTrackerBusy === undefined ? 0 : Math.max(0, busy - this.lastTrackerBusy);
      this.lastTrackerBusy = busy;
      const n = this.auto.sample(frameMs, this.race.phase === 'racing' && !this.paused, trackerMs);
      if (n !== null) this.#autoStepped(n);
    }
    if (this.role === 'client') this.#interpolateOthers(now);
    const alpha = this.role === 'client' ? 1 : Math.min(1, this.acc / DT);
    const views = this.players.map((p, i) => ({ carId: p.carId, rect: this.rects[i] }));
    this.view.render(this.race, views, alpha, dt);
    this.hud.update(this.race, inputs);
    if (this.frame % 3 === 0 && this.hud.minimap) this.mini.drawMinimap(this.hud.minimap.getContext('2d'), this.race, this.players.map((p) => p.carId));
    this.hud.views.forEach((v, i) => {
      if (v.preview && this.players[i].input.tracker) drawHandPreview(v.preview.getContext('2d'), this.players[i].input.tracker, [this.players[i].input.steering]);
    });
    if (this.arCanvas && this.tracker) drawHandPreview(this.arCanvas.getContext('2d'), this.tracker, this.players.filter((p) => p.input.steering).map((p) => p.input.steering), { video: false });
    // engine sound for local cars
    this.players.forEach((p, i) => {
      const car = this.race.byId.get(p.carId);
      if (car) this.sound.updateEngine(p.carId, car.speed, inputs[i].throttle || 0, CAR.maxSpeed * this.race.speedMul, this.players.length > 1 ? 0.6 : 1);
    });
    if (this.race.phase === 'finished' && !this.ended) {
      this.ended = true;
      setTimeout(() => this.onEnd?.(this.race.results(), this), 2200);
    }
  }

  /** Auto quality stepped down: apply it now (steps 1-4) or from the next race (Low), save it, say so. */
  #autoStepped(n) {
    if (n < 5) this.view.applyStep?.(n);
    this.settings.autoStep = n;
    saveSettings(this.settings);
    this.onNotice?.(n < 5 ? 'Graphics lowered for smoother play' : 'Graphics will use Low from the next race');
  }

  #step(inputs) {
    const race = this.race;
    for (const c of race.cars) {
      c.px = c.x;
      c.py = c.y;
      c.pa = c.angle;
    }
    const map = new Map();
    this.players.forEach((p, i) => map.set(p.carId, inputs[i]));
    for (const [id, d] of this.drivers) {
      const car = race.byId.get(id);
      if (car) map.set(id, d.decide(car, race));
    }
    if (this.role === 'host') {
      for (const c of race.cars) {
        if (c.kind !== 'remote') continue;
        const t = this.remoteTakeover.get(c.id);
        const i = t ? t.decide(c, race) : this.net.inputFor(c.id);
        if (i) map.set(c.id, i);
      }
    }
    for (const c of race.cars) c.lastBrake = map.get(c.id)?.brake || 0;
    race.step(map);
    // ghosts and recording
    for (const c of race.cars) if (c.kind === 'ghost' && this.ghost) placeGhost(c, this.ghost, race.time);
    if (this.recorder && race.phase === 'racing') {
      const me = race.byId.get(this.players[0].carId);
      if (!me.finished) this.recorder.record(me, race.time);
    }
    const events = race.drainEvents();
    this.#handleEvents(events);
    if (this.role === 'host') {
      if (race.tick % SNAPSHOT_EVERY === 0 || events.some((e) => e.type === 'go' || e.type === 'end')) this.net.broadcastSnapshot(race.snapshot());
      if (events.length) this.net.broadcast({ t: 'ev', e: events });
    }
  }

  /** Online client: events (sounds, messages) forwarded by the host. */
  handleRemoteEvents(events) {
    this.#handleEvents(events);
  }

  #handleEvents(events) {
    const localIds = new Set(this.players.map((p) => p.carId));
    for (const e of events) {
      const local = localIds.has(e.id) || localIds.has(e.a) || localIds.has(e.b) || (e.targets || []).some((t) => localIds.has(t));
      this.sound.event(e, local);
      this.view?.onRaceEvent?.(e); // the 3D view's sparks on High (plan Task 17)
      const idx = this.players.findIndex((p) => p.carId === e.id);
      if (e.type === 'lap' && idx >= 0) this.hud.flashMessage(idx, `Lap ${e.lap}: ${e.time.toFixed(2)} s`, 1800);
      if (e.type === 'pickup' && idx >= 0) this.hud.flashMessage(idx, `Got ${e.item}! ${this.players[idx].input.itemHint || 'Press item to use'}`, 1500);
      if (e.type === 'blocked' && idx >= 0) this.hud.flashMessage(idx, 'Shield blocked a flash', 1200);
      if (e.type === 'respawn' && idx >= 0) this.hud.flashMessage(idx, 'Back on track', 900);
      if (e.type === 'flash') {
        for (const t of e.targets || []) {
          const j = this.players.findIndex((p) => p.carId === t);
          if (j >= 0) this.hud.flashMessage(j, 'FLASHED!', 1200, 'warn');
        }
      }
    }
  }

  // ----- online client: own-car prediction, snapshot correction, interpolation -----
  #clientStep(inputs) {
    const race = this.race;
    const me = race.byId.get(this.players[0].carId);
    const input = inputs[0];
    const seq = this.net.sendInput(input);
    this.lastSeq = seq;
    me.px = me.x;
    me.py = me.y;
    me.pa = me.angle;
    if (race.phase === 'racing' && !me.finished) {
      stepCar(me, input, DT, effectMods(me, race.speedMul));
      collideWalls(me, race.track.wallGrid);
    }
    me.lastBrake = input.brake;
    if (race.phase !== 'finished') race.time += DT;
  }

  /** Called by the app when a snapshot arrives from the host. */
  applySnapshot(msg) {
    const race = this.race;
    const myId = this.players[0].carId;
    const now = performance.now();
    this.snapBuf.push({ t: now, cars: new Map(msg.s.c.map((a) => [a[0], { x: a[1], y: a[2], angle: a[3] }])) });
    if (this.snapBuf.length > 3) this.snapBuf.shift();
    const me = race.byId.get(myId);
    const keep = { x: me.x, y: me.y, angle: me.angle };
    race.applySnapshot(msg.s);
    // reconcile the own car: host state + inputs it has not processed yet
    const ack = msg.a?.[myId] ?? 0;
    if (race.phase === 'racing' && !me.finished) {
      for (const h of this.net.pendingAfter(ack)) {
        stepCar(me, h.input, DT, effectMods(me, race.speedMul));
        collideWalls(me, race.track.wallGrid);
      }
      const err = Math.hypot(me.x - keep.x, me.y - keep.y);
      if (err < 60) {
        // small error: blend to hide the correction
        me.x = keep.x + (me.x - keep.x) * 0.3;
        me.y = keep.y + (me.y - keep.y) * 0.3;
        let d = me.angle - keep.angle;
        if (d > Math.PI) d -= Math.PI * 2;
        if (d < -Math.PI) d += Math.PI * 2;
        me.angle = keep.angle + d * 0.3;
      }
    }
    me.px = me.x;
    me.py = me.y;
    me.pa = me.angle;
  }

  #interpolateOthers(now) {
    const buf = this.snapBuf;
    if (buf.length < 2) return;
    const a = buf[buf.length - 2];
    const b = buf[buf.length - 1];
    const span = Math.max(16, b.t - a.t);
    const k = Math.min(1.25, (now - b.t) / span);
    const myId = this.players[0].carId;
    for (const c of this.race.cars) {
      if (c.id === myId) continue;
      const pa = a.cars.get(c.id);
      const pb = b.cars.get(c.id);
      if (!pa || !pb) continue;
      c.x = c.px = pa.x + (pb.x - pa.x) * k;
      c.y = c.py = pa.y + (pb.y - pa.y) * k;
      let d = pb.angle - pa.angle;
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      c.angle = c.pa = pa.angle + d * k;
    }
  }

  /** Host: a remote player left, so an AI drives their car from now on. */
  takeOver(carId) {
    if (!this.race.byId.has(carId)) return;
    this.remoteTakeover.set(carId, new AIDriver(this.race.track, 'medium', createRng(carId.length * 7 + 1), this.race.speedMul));
  }

  ghostResult() {
    const me = this.race.byId.get(this.players[0].carId);
    return this.recorder && me.finished ? this.recorder.result(me.finishTime, me.name) : null;
  }

  stop() {
    this.stopped = true; // start() checks this after each wait
    this.running = false;
    this.ticker?.stop();
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    this.sound.stopEngines();
    this.hud?.dispose();
    this.view?.dispose();
  }
}

export { encodeInput };
