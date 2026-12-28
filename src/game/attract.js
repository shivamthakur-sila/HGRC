// The menu's 3D scene: six AI cars race on one map behind the menu, filmed by a camera that circles
// the leader (plan Task 14). It owns its race and never touches the game's state.
import { View3D } from '../render/view3d.js';
import { aiEntrants, buildRace } from './raceSetup.js';

const SEED = 1234;
const DT = 1 / 60;
const SKIP = 240; // 4 s of simulation at once: past the 3 s countdown
const FOCUS = { x: 0.72, y: 0.8 };
const MAX_FRAME = 0.1; // seconds; a slow frame runs at most 6 steps, so the scene slows instead of stalling

/**
 * @param {HTMLCanvasElement} canvas  a fresh canvas (a context that was force-lost can't be reused)
 * @param {object} o
 * @param {object} o.data      map data (maps/*.json)
 * @param {'low'|'medium'|'high'} [o.quality]
 * @param {object|null} [o.art]  photo materials from art.js, or null for the code-made look
 * @param {boolean} [o.still]  draw one frame and stop (prefers-reduced-motion)
 * @returns {{ stop(): void }}
 */
export function startAttract(canvas, { data, quality = 'medium', art = null, still = false }) {
  // for the automated smoke test (scripts/smoke.mjs): frames counts every frame drawn on this page,
  // across scene starts; running is this scene's own
  const status = { frames: window.__hgrcAttract?.frames ?? 0, running: true };
  window.__hgrcAttract = status;
  let stopped = false;
  let raf = 0;
  let view = null;
  let race = null;
  let drivers = null;
  let seed = SEED;
  let acc = 0;
  let last = 0;
  let building = false;

  const step = () => {
    for (const c of race.cars) {
      c.px = c.x;
      c.py = c.y;
      c.pa = c.angle;
    }
    const map = new Map();
    for (const [id, d] of drivers) {
      const car = race.byId.get(id);
      if (car) map.set(id, d.decide(car, race));
    }
    for (const c of race.cars) c.lastBrake = map.get(c.id)?.brake || 0;
    race.step(map);
    race.drainEvents();
  };

  const newRace = async () => {
    const built = await buildRace(data, aiEntrants(6, { difficulty: 'mixed' }), { items: false, seed });
    race = built.race;
    drivers = built.drivers;
    for (let i = 0; i < SKIP; i++) step();
    return built;
  };

  const viewFor = () => {
    const leader = race.standings()[0] || race.cars[0];
    // focus: the leader sits low on the right, clear of the menu's cards and title
    return { carId: leader.id, rect: { x: 0, y: 0, w: canvas.clientWidth, h: canvas.clientHeight }, orbit: true, focus: FOCUS };
  };

  const draw = (alpha, dt) => {
    view.render(race, [viewFor()], alpha, dt);
    status.frames++;
  };

  const frame = (now) => {
    if (stopped) return;
    raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(MAX_FRAME, (now - last) / 1000) : DT;
    last = now;
    acc += dt;
    while (acc >= DT) {
      step();
      acc -= DT;
    }
    if (race.phase === 'finished' && !building) {
      // the next race, one seed on; the old race is drawn until it is ready
      building = true;
      seed++;
      acc = 0;
      newRace().then(() => (building = false), fail);
    }
    draw(acc / DT, dt);
  };

  const fail = (e) => {
    console.warn('The menu scene could not start', e);
    stop();
  };

  const stop = () => {
    if (stopped) return;
    stopped = true;
    status.running = false;
    cancelAnimationFrame(raf);
    view?.dispose();
    view = null;
  };

  (async () => {
    const built = await newRace();
    if (stopped) return;
    view = new View3D(canvas, { world: built.loaded.world, track: built.track }, { quality, art, speedFx: false });
    await view.warmUp(race, viewFor()); // compile the shaders without freezing the menu
    if (stopped) return;
    if (still) {
      draw(1, DT);
      status.running = false;
      return;
    }
    raf = requestAnimationFrame(frame);
  })().catch(fail);

  return { stop };
}
