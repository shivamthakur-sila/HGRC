// Race rules: countdown, laps, positions, finish, wrong-way, respawn, pickups and items.
// Deterministic: the same track, entrants, seed and input sequence give the same result.
import { createRng } from '../core/rng.js';
import { CAR, DT, collideCars, collideWalls, createCar, forwardOf, raceSpeedMul, stepCar } from './car.js';
import { ITEMS, ITEM_CODES, PICKUP_RADIUS, PICKUP_RESPAWN, createPickups, effectMods, rollItem } from './items.js';
import { Track } from '../maps/track.js';

export const NEUTRAL_INPUT = Object.freeze({ steer: 0, throttle: 0, brake: 0, action: false, respawn: false });
export const CAR_COLORS = ['#e8402a', '#2a7de8', '#f2c12e', '#2ec27e', '#9b59b6', '#f07ac2', '#ff8c1a', '#1abc9c'];
const COUNTDOWN = 3;
const FINISH_GRACE = 40; // seconds after the winner before the race is closed

export class Race {
  /**
   * @param {object} o
   * @param {Track} o.track
   * @param {Array<{id, name, color?, kind: 'local'|'ai'|'remote'|'ghost'}>} o.entrants (grid order)
   * @param {number} [o.seed]
   * @param {boolean} [o.items]
   * @param {number} [o.laps]  overrides the map's lap count (circuits)
   * @param {string} [o.speed] race speed for every car: 'slow' | 'medium' | 'fast' (D-011)
   */
  constructor({ track, entrants, seed = 1, items = true, laps, countdown = COUNTDOWN, speed = 'fast' }) {
    this.track = track;
    this.speed = speed;
    this.speedMul = raceSpeedMul(speed);
    if (laps && track.closed) {
      track.laps = laps;
      track.raceDistance = track.length * laps;
    }
    this.rng = createRng(seed);
    this.seed = seed;
    this.itemsOn = items;
    this.tick = 0;
    this.time = -countdown; // negative during the countdown; 0 = GO
    this.countdown = countdown;
    this.phase = 'countdown';
    this.events = [];
    this.winnerTime = null;
    this.cars = entrants.map((e, i) => {
      const slot = track.gridSlot(i);
      const car = createCar({ id: e.id, name: e.name || e.id, color: e.color || CAR_COLORS[i % CAR_COLORS.length], kind: e.kind, x: slot.x, y: slot.y, angle: slot.angle });
      car.idx = slot.idx;
      car.s = slot.s;
      car.lap = slot.lap;
      car.progress = track.progressOf(car.lap, car.s);
      car.grid = i;
      return car;
    });
    this.byId = new Map(this.cars.map((c) => [c.id, c]));
    this.pickups = items ? createPickups(track, track.closed ? 3 : 4) : [];
    this.#updatePlaces();
  }

  get racing() {
    return this.phase === 'racing';
  }

  /** One fixed 1/60 s step. `inputs` maps car id -> input; missing inputs are neutral. */
  step(inputs = new Map()) {
    const dt = DT;
    this.tick++;
    const prevTime = this.time;
    this.time += dt;
    if (this.phase === 'countdown') {
      const before = Math.ceil(-prevTime);
      const after = Math.ceil(-this.time);
      if (this.tick === 1 && before > 0) this.events.push({ type: 'count', n: before }); // the first number ("3")
      if (after !== before && after > 0) this.events.push({ type: 'count', n: after });
      if (this.time >= 0) {
        this.phase = 'racing';
        this.events.push({ type: 'go' });
        for (const c of this.cars) c.lapStart = 0;
      }
      return;
    }
    if (this.phase === 'finished') {
      // keep cars rolling to a stop after the race
      for (const car of this.cars) {
        if (car.kind === 'ghost') continue;
        stepCar(car, { steer: 0, throttle: 0, brake: 0.3, allowReverse: false }, dt);
        collideWalls(car, this.track.wallGrid);
      }
      return;
    }

    for (const car of this.cars) {
      if (car.kind === 'ghost') continue;
      let input = inputs.get(car.id) || NEUTRAL_INPUT;
      if (car.finished) input = { steer: input.steer * 0.5, throttle: 0, brake: 0.25, allowReverse: false };
      this.#effects(car, input, dt);
      stepCar(car, input, dt, effectMods(car, this.speedMul));
      const hit = collideWalls(car, this.track.wallGrid);
      if (hit > 0.25) this.events.push({ type: 'hit', id: car.id, strength: hit });
      car.hit = Math.max(car.hit - dt * 3, hit);
    }
    // car-car contacts
    const active = this.cars.filter((c) => c.kind !== 'ghost' && c.ghostT <= 0);
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const hit = collideCars(active[i], active[j]);
        if (hit > 0.08) this.events.push({ type: 'bump', a: active[i].id, b: active[j].id, strength: hit });
      }
    }
    for (const car of this.cars) {
      if (car.kind === 'ghost') continue;
      this.#progress(car, inputs.get(car.id) || NEUTRAL_INPUT, dt);
    }
    if (this.itemsOn) this.#pickups(dt);
    this.#updatePlaces();
    this.#checkEnd();
  }

  #effects(car, input, dt) {
    car.boostT = Math.max(0, car.boostT - dt);
    car.shieldT = Math.max(0, car.shieldT - dt);
    car.flashT = Math.max(0, car.flashT - dt);
    car.ghostT = Math.max(0, car.ghostT - dt);
    // autoItem: inputs without an item gesture (pinch throttle) use items as soon as they get them
    const action = !!input.action || (!!input.autoItem && !!car.item);
    if (action && !car.prevAction && car.item && !car.finished) this.useItem(car);
    car.prevAction = action;
  }

  useItem(car) {
    const item = car.item;
    car.item = null;
    if (item === 'boost') car.boostT = ITEMS.boost.duration;
    else if (item === 'shield') car.shieldT = ITEMS.shield.duration;
    else if (item === 'flash') {
      const hits = [];
      for (const other of this.cars) {
        if (other === car || other.kind === 'ghost' || other.finished) continue;
        const ahead = other.progress - car.progress;
        if (ahead <= 0 || ahead > ITEMS.flash.range) continue;
        if (other.shieldT > 0) {
          other.shieldT = 0;
          this.events.push({ type: 'blocked', id: other.id, by: car.id });
        } else {
          other.flashT = ITEMS.flash.duration;
          hits.push(other.id);
        }
      }
      this.events.push({ type: 'flash', id: car.id, targets: hits });
      return;
    }
    this.events.push({ type: item, id: car.id });
  }

  #progress(car, input, dt) {
    const tr = this.track;
    const loc = tr.locate(car.x, car.y, car.idx);
    const limit = tr.width / 2 + 35;
    if (loc.dist > limit) {
      car.offT += dt;
    } else {
      car.offT = 0;
      if (tr.closed) {
        const ds = loc.s - car.s;
        if (ds < -tr.length / 2) car.lap++;
        else if (ds > tr.length / 2) car.lap--;
      }
      car.idx = loc.idx;
      car.s = loc.s;
      car.lateral = loc.lateral;
      car.progress = tr.progressOf(car.lap, car.s);
    }

    // laps and finish
    if (!car.finished && this.phase === 'racing') {
      if (tr.closed) {
        const done = Math.floor(car.progress / tr.length);
        if (done > car.lapsDone && done >= 1) {
          const lapTime = this.time - car.lapStart;
          car.lapTimes.push(lapTime);
          if (!car.bestLap || lapTime < car.bestLap) car.bestLap = lapTime;
          car.lapStart = this.time;
          car.lapsDone = done;
          this.events.push({ type: 'lap', id: car.id, lap: done, time: lapTime });
        }
      }
      if (car.progress >= tr.raceDistance) {
        car.finished = true;
        car.finishTime = this.time;
        if (!tr.closed) car.lapTimes.push(this.time);
        if (this.winnerTime === null) this.winnerTime = this.time;
        car.finishPlace = this.cars.filter((c) => c.finished).length;
        this.events.push({ type: 'finish', id: car.id, place: car.finishPlace, time: this.time });
      }
    }

    // wrong way: driving against the track direction
    const f = forwardOf(car.angle);
    const p = tr.sample(car.idx);
    const along = (f.x * p.tx + f.y * p.ty) * Math.sign(car.speed);
    if (along < -0.3 && Math.abs(car.speed) > 40) car.wrongWayT += dt;
    else car.wrongWayT = Math.max(0, car.wrongWayT - dt * 2);

    // AI, and players without a reset button (hands, touch: input.autoRespawn), are put back when stuck or going the wrong way
    const auto = car.kind === 'ai' ? 3 : input.autoRespawn ? 4 : Infinity;
    // stuck (e.g. wedged against a wall); hands that brake on purpose switch autoRespawn off, so that time doesn't count
    if (Math.abs(car.speed) < 15 && !car.finished && auto < Infinity) car.stuckT += dt;
    else car.stuckT = 0;

    const wantRespawn = input.respawn && !car.prevRespawn;
    car.prevRespawn = !!input.respawn;
    if (!car.finished && (car.offT > 1.2 || wantRespawn || car.stuckT > auto || car.wrongWayT > auto)) {
      this.respawn(car);
    }
  }

  /** Puts the car back on the centreline a little behind its last valid position. */
  respawn(car) {
    const tr = this.track;
    const back = tr.closed ? car.s - 40 : Math.max(10, car.s - 40);
    const p = tr.pointAt(back);
    car.x = p.x;
    car.y = p.y;
    car.angle = Track.angleOf(p.tx, p.ty);
    car.speed = 0;
    car.steer = 0;
    car.offT = 0;
    car.stuckT = 0;
    car.wrongWayT = 0;
    car.ghostT = 2;
    const loc = tr.locate(car.x, car.y, car.idx);
    if (tr.closed) {
      const ds = loc.s - car.s;
      if (ds < -tr.length / 2) car.lap++;
      else if (ds > tr.length / 2) car.lap--;
    }
    car.idx = loc.idx;
    car.s = loc.s;
    car.progress = tr.progressOf(car.lap, car.s);
    this.events.push({ type: 'respawn', id: car.id });
  }

  #pickups(dt) {
    const r2 = (PICKUP_RADIUS + CAR.radius) ** 2;
    for (const p of this.pickups) {
      if (!p.active) {
        p.t -= dt;
        if (p.t <= 0) p.active = true;
        continue;
      }
      for (const car of this.cars) {
        if (car.kind === 'ghost' || car.item || car.finished) continue;
        if ((car.x - p.x) ** 2 + (car.y - p.y) ** 2 > r2) continue;
        p.active = false;
        p.t = PICKUP_RESPAWN;
        car.item = rollItem(this.rng, car.place, this.cars.filter((c) => c.kind !== 'ghost').length);
        this.events.push({ type: 'pickup', id: car.id, item: car.item });
        break;
      }
    }
  }

  #updatePlaces() {
    const ranked = this.standings();
    ranked.forEach((c, i) => (c.place = i + 1));
  }

  /** Cars in race order: finished cars by finish time, then by progress. Ghosts excluded. */
  standings() {
    return this.cars
      .filter((c) => c.kind !== 'ghost')
      .sort((a, b) => {
        if (a.finished && b.finished) return a.finishTime - b.finishTime;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return b.progress - a.progress || a.grid - b.grid;
      });
  }

  #checkEnd() {
    const racers = this.cars.filter((c) => c.kind !== 'ghost');
    const humans = racers.filter((c) => c.kind === 'local' || c.kind === 'remote');
    const allDone = racers.every((c) => c.finished);
    const humansDone = humans.length > 0 && humans.every((c) => c.finished);
    const grace = this.winnerTime !== null && this.time - this.winnerTime > FINISH_GRACE;
    if (allDone || humansDone || grace) {
      this.phase = 'finished';
      this.events.push({ type: 'end' });
    }
  }

  /** Final classification with times; unfinished cars are listed by progress. */
  results() {
    return this.standings().map((c, i) => ({
      place: i + 1,
      id: c.id,
      name: c.name,
      kind: c.kind,
      color: c.color,
      finished: c.finished,
      time: c.finished ? c.finishTime : null,
      bestLap: c.bestLap || null,
      lapTimes: [...c.lapTimes],
      progress: c.progress,
    }));
  }

  drainEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  // ---- networking: compact state snapshots (host -> clients) ----
  snapshot() {
    const r1 = (v) => Math.round(v * 10) / 10;
    const r3 = (v) => Math.round(v * 1000) / 1000;
    return {
      k: this.tick,
      t: r3(this.time),
      ph: this.phase,
      c: this.cars.map((c) => [
        c.id,
        r1(c.x),
        r1(c.y),
        r3(c.angle),
        r1(c.speed),
        r3(c.steer),
        c.lap,
        r1(c.s),
        c.idx,
        c.lapsDone,
        c.finished ? r3(c.finishTime) : -1,
        c.item ? ITEM_CODES.indexOf(c.item) : -1,
        r3(c.boostT),
        r3(c.shieldT),
        r3(c.flashT),
        r3(c.ghostT),
        r3(c.bestLap),
        r3(c.lapStart),
        r1(c.wrongWayT),
      ]),
      p: this.pickups.map((p) => (p.active ? 1 : 0)).join(''),
    };
  }

  applySnapshot(snap, { skipId = null } = {}) {
    this.tick = snap.k;
    this.time = snap.t;
    this.phase = snap.ph;
    for (const a of snap.c) {
      const car = this.byId.get(a[0]);
      if (!car) continue;
      if (a[0] !== skipId) {
        car.x = a[1];
        car.y = a[2];
        car.angle = a[3];
        car.speed = a[4];
        car.steer = a[5];
      }
      car.lap = a[6];
      car.s = a[7];
      car.idx = a[8];
      const lapsBefore = car.lapsDone;
      car.lapsDone = a[9];
      if (a[10] >= 0 && !car.finished) {
        car.finished = true;
        car.finishTime = a[10];
      }
      car.item = a[11] >= 0 ? ITEM_CODES[a[11]] : null;
      car.boostT = a[12];
      car.shieldT = a[13];
      car.flashT = a[14];
      car.ghostT = a[15];
      car.bestLap = a[16];
      if (a[17] !== car.lapStart && car.lapsDone > lapsBefore) car.lapTimes.push(a[17] - car.lapStart);
      car.lapStart = a[17];
      car.wrongWayT = a[18];
      car.progress = this.track.progressOf(car.lap, car.s);
    }
    if (typeof snap.p === 'string') {
      for (let i = 0; i < this.pickups.length && i < snap.p.length; i++) this.pickups[i].active = snap.p[i] === '1';
    }
    this.#updatePlaces();
  }
}
