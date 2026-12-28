// Building a race from map data: the AI entrants and the race with its drivers. Shared by the game
// (app.js) and the menu's 3D scene (attract.js); moved out of app.js unchanged (plan Task 14).
import { loadMap } from '../maps/format.js';
import { Track } from '../maps/track.js';
import { Race } from '../sim/race.js';
import { AIDriver } from '../ai/driver.js';
import { NeuralDriver } from '../ai/neuralDriver.js';
import { createRng } from '../core/rng.js';

export const AI_NAMES = ['Nova', 'Bolt', 'Kestrel', 'Juniper', 'Rook', 'Sable', 'Vega', 'Pico', 'Orbit', 'Dash'];
export const AI_COLORS = ['#e8402a', '#2a7de8', '#2ec27e', '#9b59b6', '#1abc9c', '#8e9aaf', '#c0392b', '#16a085'];

export function aiEntrants(count, s) {
  const out = [];
  const levels = ['easy', 'medium', 'hard'];
  for (let i = 0; i < count; i++) {
    const level = s.difficulty === 'mixed' ? levels[i % 3] : s.difficulty;
    out.push({ id: 'ai' + (i + 1), name: AI_NAMES[i % AI_NAMES.length], kind: 'ai', level, color: AI_COLORS[i % AI_COLORS.length] });
  }
  if (s.classicBrain) out.push({ id: 'nn', name: 'Classic NN', kind: 'ai', level: 'classic', color: '#08f' });
  return out;
}

export async function buildRace(data, entrants, { laps, items, seed, speed }) {
  const loaded = loadMap(data);
  const track = new Track(loaded.graph, { ...loaded.trackSpec }, loaded.params);
  const race = new Race({ track, entrants, seed, items, laps: laps || undefined, speed: speed || 'fast' });
  const rng = createRng(seed ^ 0x5bd1e995);
  const drivers = new Map();
  for (const e of entrants) {
    if (e.kind !== 'ai' || e.remoteAi) continue;
    drivers.set(e.id, e.level === 'classic' ? new NeuralDriver(track) : new AIDriver(track, e.level, rng, race.speedMul));
  }
  return { loaded, track, race, drivers };
}
