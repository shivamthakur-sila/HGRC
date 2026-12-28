// Local storage for settings, custom maps and time-trial ghosts. Everything stays in this browser.
const SETTINGS_KEY = 'hgrc.settings.v1';
const MAPS_KEY = 'hgrc.maps.v1';
const GHOST_PREFIX = 'hgrc.ghost.v1.';

export const DEFAULT_SETTINGS = Object.freeze({
  renderer: '3d', // '3d' | '2d'
  quality: 'auto', // 'auto' | 'low' | 'medium' | 'high' (auto is the default since 2026-12-27, D-009)
  autoStep: null, // where Auto quality settled on this device (render/autoQuality.js); null = not measured yet
  sky: 'day', // 'day' | 'sunset'
  speedFx: null, // 'on' | 'off'; null = on unless the system asks for reduced motion
  volume: 0.7,
  names: ['Player 1', 'Player 2'],
  controls: ['hands', 'keyboard'], // hand steering first (D-001); the hand check offers the keyboard instead
  aiCount: 5,
  difficulty: 'medium', // 'easy' | 'medium' | 'hard' | 'mixed'
  classicBrain: false,
  items: true,
  mapId: 'oval-raceway',
  laps: 0, // 0 = the map's own lap count
  raceSpeed: 'medium', // 'slow' | 'medium' | 'fast' for every car (D-011, 2026-12-28); also for older saved settings
  ar: false,
  rotate2d: true,
  hands: { throttle: 'auto', fullLockDeg: 45, deadZoneDeg: 3, invert: false, showPreview: true, pauseWhenLost: true },
  iceServers: '', // optional STUN/TURN URLs for online play beyond the local network (empty = LAN only)
});

function read(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadSettings() {
  const s = read(SETTINGS_KEY, {});
  // Saved before Auto quality existed (no autoStep key): Medium was the default then and every Start
  // saved it, and today's Medium is much heavier (photo art, effects), so these players get Auto.
  if (s && typeof s === 'object' && !('autoStep' in s) && s.quality === 'medium') s.quality = 'auto';
  return { ...DEFAULT_SETTINGS, ...s, hands: { ...DEFAULT_SETTINGS.hands, ...(s.hands || {}) } };
}

export function saveSettings(s) {
  return write(SETTINGS_KEY, s);
}

export function listCustomMaps() {
  return read(MAPS_KEY, []);
}

export function saveCustomMap(map) {
  const maps = listCustomMaps().filter((m) => m.id !== map.id);
  maps.unshift(map);
  if (!write(MAPS_KEY, maps)) throw new Error('Browser storage is full: delete a custom map or export it to a file.');
}

export function deleteCustomMap(id) {
  write(
    MAPS_KEY,
    listCustomMaps().filter((m) => m.id !== id),
  );
}

// Ghosts are kept per race speed. Ghosts saved before race speeds existed were set at today's Fast,
// so Fast keeps their key and the other speeds add theirs.
function ghostKey(mapId, laps, speed) {
  return GHOST_PREFIX + mapId + '.' + laps + (speed && speed !== 'fast' ? '.' + speed : '');
}

export function loadGhost(mapId, laps, speed = 'fast') {
  return read(ghostKey(mapId, laps, speed), null);
}

export function saveGhost(mapId, laps, ghost, speed = 'fast') {
  return write(ghostKey(mapId, laps, speed), ghost);
}

export function clearAll() {
  for (const k of Object.keys(localStorage)) if (k.startsWith('hgrc.')) localStorage.removeItem(k);
}
