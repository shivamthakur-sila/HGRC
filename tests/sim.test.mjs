import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CAR, DT, createCar, stepCar, collideWalls, collideCars } from '../src/sim/car.js';
import { Race } from '../src/sim/race.js';
import { rollItem } from '../src/sim/items.js';
import { SegmentGrid } from '../src/sim/spatialGrid.js';
import { Segment } from '../src/geometry/segment.js';
import { Point } from '../src/geometry/point.js';
import { loadMap } from '../src/maps/format.js';
import { Track } from '../src/maps/track.js';
import { AIDriver } from '../src/ai/driver.js';
import { NeuralDriver, feedForward, CLASSIC_BRAIN } from '../src/ai/neuralDriver.js';
import { createRng } from '../src/core/rng.js';
import { placeGhost, GhostRecorder } from '../src/game/ghost.js';

const readMap = (id) => JSON.parse(readFileSync(new URL(`../maps/${id}.json`, import.meta.url), 'utf8'));
function trackFor(id) {
  const loaded = loadMap(readMap(id));
  return new Track(loaded.graph, loaded.trackSpec, loaded.params);
}

test('car accelerates to top speed, brakes to a stop, reverses only when allowed', () => {
  const car = createCar({ id: 'a' });
  for (let i = 0; i < 60 * 10; i++) stepCar(car, { steer: 0, throttle: 1, brake: 0 });
  assert.ok(Math.abs(car.speed - CAR.maxSpeed) < 1, `top speed ${car.speed}`);
  assert.ok(car.y < -2000, 'angle 0 drives towards -y');
  let ticks = 0;
  while (car.speed > 0 && ticks < 600) {
    stepCar(car, { steer: 0, throttle: 0, brake: 1, allowReverse: false });
    ticks++;
  }
  assert.ok(ticks / 60 < 1, `stops within a second (${(ticks / 60).toFixed(2)} s)`);
  for (let i = 0; i < 60; i++) stepCar(car, { steer: 0, throttle: 0, brake: 1, allowReverse: false });
  assert.equal(car.speed, 0);
  for (let i = 0; i < 120; i++) stepCar(car, { steer: 0, throttle: 0, brake: 1 });
  assert.ok(car.speed < 0 && car.speed >= -CAR.reverseMax);
});

test('positive steer turns right; invalid input values are ignored', () => {
  const car = createCar({ id: 'a' });
  for (let i = 0; i < 40; i++) stepCar(car, { steer: 1, throttle: 1, brake: 0 });
  assert.ok(car.x > 1 && car.angle < 0, `moved right of the start (x=${car.x.toFixed(1)})`);
  const c2 = createCar({ id: 'b' });
  stepCar(c2, { steer: NaN, throttle: Infinity, brake: undefined });
  assert.ok(Number.isFinite(c2.x) && Number.isFinite(c2.angle) && Number.isFinite(c2.speed));
});

test('walls push the car out and absorb a head-on hit', () => {
  const wall = new Segment(new Point(-100, -100), new Point(100, -100));
  const grid = new SegmentGrid([wall], 100);
  const car = createCar({ id: 'a', x: 0, y: 0 });
  car.speed = 400;
  let impact = 0;
  for (let i = 0; i < 60; i++) {
    stepCar(car, { steer: 0, throttle: 1, brake: 0 });
    impact = Math.max(impact, collideWalls(car, grid));
  }
  assert.ok(car.y > -100 + CAR.radius - 0.5, `never passes the wall (y=${car.y})`);
  assert.ok(impact > 0.5);
});

test('cars do not overlap after a collision', () => {
  const a = createCar({ id: 'a', x: 0, y: 0 });
  const b = createCar({ id: 'b', x: 0, y: -40 });
  a.speed = 300;
  for (let i = 0; i < 30; i++) {
    stepCar(a, { throttle: 1 });
    stepCar(b, {});
    collideCars(a, b);
  }
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= CAR.radius * 2 - 1);
  assert.ok(b.speed > 0, 'the car in front was pushed');
});

test('item odds favour boosts for trailing cars', () => {
  const rng = createRng(1);
  const count = (place) => {
    const c = { boost: 0, shield: 0, flash: 0 };
    for (let i = 0; i < 4000; i++) c[rollItem(rng, place, 8)]++;
    return c;
  };
  const first = count(1);
  const last = count(8);
  assert.ok(last.boost > first.boost * 1.8);
  assert.ok(first.shield > last.shield * 3);
});

function aiRace(mapId, seed, n = 6, maxSeconds = 300) {
  const track = trackFor(mapId);
  const levels = ['hard', 'medium', 'easy', 'hard', 'medium', 'easy', 'medium', 'easy'].slice(0, n);
  const race = new Race({ track, entrants: levels.map((l, i) => ({ id: 'c' + i, name: l, kind: 'ai' })), seed, items: true });
  const rng = createRng(seed);
  const drivers = race.cars.map((c, i) => new AIDriver(track, levels[i], rng));
  let ticks = 0;
  while (race.phase !== 'finished' && ticks < maxSeconds * 60) {
    const inputs = new Map(race.cars.map((c, i) => [c.id, drivers[i].decide(c, race)]));
    race.step(inputs);
    race.drainEvents();
    ticks++;
  }
  return { race, ticks };
}

test('the simulation is deterministic for a given seed', () => {
  const a = aiRace('serpentine', 7, 4, 20);
  const b = aiRace('serpentine', 7, 4, 20);
  assert.deepEqual(a.race.snapshot(), b.race.snapshot());
  const c = aiRace('serpentine', 8, 4, 20);
  assert.notDeepEqual(a.race.snapshot().c, c.race.snapshot().c);
});

test('AI finishes a race on every bundled circuit, hard beats easy', () => {
  for (const id of ['oval-raceway', 'serpentine', 'city-circuit', 'figure-eight']) {
    const { race, ticks } = aiRace(id, 3);
    assert.equal(race.phase, 'finished', `${id} finished in ${ticks / 60}s`);
    const res = race.results();
    assert.ok(res.filter((r) => r.finished).length >= 5, `${id}: most AI finish`);
    const best = (lvl) => Math.min(...res.filter((r) => r.name === lvl && r.finished).map((r) => r.time));
    assert.ok(best('hard') < best('easy'), `${id}: hard ${best('hard')} < easy ${best('easy')}`);
    for (const r of res.filter((x) => x.finished)) assert.equal(r.lapTimes.length, race.track.laps);
  }
});

test('AI finishes both bundled sprints', () => {
  for (const id of ['city-sprint', 'hilltop-sprint']) {
    const { race, ticks } = aiRace(id, 5);
    assert.equal(race.phase, 'finished', `${id} finished in ${ticks / 60}s`);
    assert.ok(race.results().filter((r) => r.finished).length >= 5, id);
  }
});

test('race: countdown, GO, laps, finish order and results', () => {
  const { race } = aiRace('oval-raceway', 11, 3);
  const res = race.results();
  assert.deepEqual(res.map((r) => r.place), [1, 2, 3]);
  for (let i = 1; i < res.length; i++) if (res[i].finished) assert.ok(res[i].time >= res[i - 1].time);
});

test('countdown announces 3, 2, 1 and GO; finished cars stop without reversing', () => {
  const track = trackFor('oval-raceway');
  const race = new Race({ track, entrants: [{ id: 'a', name: 'A', kind: 'human' }], seed: 1, items: false });
  const seen = [];
  for (let i = 0; i < 200; i++) {
    race.step(new Map());
    for (const e of race.drainEvents()) if (e.type === 'count' || e.type === 'go') seen.push(e.n ?? 'go');
  }
  assert.deepEqual(seen, [3, 2, 1, 'go']);
  const car = race.byId.get('a');
  car.finished = true;
  car.speed = 0;
  for (let i = 0; i < 600; i++) race.step(new Map([['a', { steer: 0, throttle: 0, brake: 0, action: false }]]));
  assert.ok(car.speed >= 0, `finished car rolled backwards at ${car.speed}`);
});

test('hand players (no reset button) are put back when stuck; pinch-throttle players use items automatically', () => {
  const track = trackFor('oval-raceway');
  const race = new Race({ track, entrants: [{ id: 'h', name: 'H', kind: 'human' }, { id: 'k', name: 'K', kind: 'human' }], seed: 2, items: true });
  const stopped = (extra) => ({ steer: 0, throttle: 0, brake: 1, action: false, allowReverse: false, ...extra });
  const respawned = new Set();
  for (let i = 0; i < 60 * 9; i++) {
    race.step(new Map([['h', stopped({ autoRespawn: true })], ['k', stopped()]]));
    for (const e of race.drainEvents()) if (e.type === 'respawn') respawned.add(e.id);
  }
  assert.ok(respawned.has('h'), 'stuck hand player reset by itself');
  assert.ok(!respawned.has('k'), 'keyboard player keeps control (R resets)');
  const car = race.byId.get('h');
  car.item = 'shield';
  race.step(new Map([['h', stopped({ autoItem: true })]]));
  assert.equal(car.item, null, 'item used without a gesture');
});

test('race snapshot round trip (online play)', () => {
  const { race } = aiRace('oval-raceway', 4, 3, 8);
  const snap = JSON.parse(JSON.stringify(race.snapshot()));
  const track = trackFor('oval-raceway');
  const copy = new Race({ track, entrants: race.cars.map((c) => ({ id: c.id, name: c.name, kind: c.kind })), seed: 4 });
  copy.applySnapshot(snap);
  for (const c of race.cars) {
    const d = copy.byId.get(c.id);
    assert.ok(Math.abs(d.x - c.x) < 0.1 && Math.abs(d.progress - c.progress) < 0.2);
    assert.equal(d.place, c.place);
  }
});

test('classic neural network: same step activation as classic/network.js', () => {
  // no walls seen, standing still: forward + right (the right-hand rule), worked out by hand
  // from the weights with the classic rule "output = sum > bias ? 1 : 0"
  assert.deepEqual(feedForward([0, 0, 0], CLASSIC_BRAIN), [1, 0, 1, 0]);
  const track = trackFor('oval-raceway');
  const d = new NeuralDriver(track);
  const slot = track.gridSlot(0);
  const out = d.decide({ ...slot, speed: 0, item: null });
  assert.ok([-1, 0, 1].includes(out.steer));
});

test('ghost recording plays back between frames', () => {
  const rec = new GhostRecorder();
  const car = { x: 0, y: 0, angle: 0 };
  for (let t = 0; t <= 1; t += DT) {
    car.y -= 5;
    rec.record(car, t);
  }
  const g = rec.result(1, 'me');
  const ghost = { x: 0, y: 0, angle: 0 };
  placeGhost(ghost, g, 0.5);
  assert.ok(ghost.y < -100 && ghost.y > -200);
});
