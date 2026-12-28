// Saved settings (src/game/storage.js), with an in-memory stand-in for the browser's localStorage.
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  writable: true,
  value: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    key: (i) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  },
});
const { loadSettings, loadGhost, saveGhost } = await import('../src/game/storage.js');

test('settings saved before Auto quality: the old default Medium becomes Auto', () => {
  // before the visual overhaul Medium was the default, and every Start saved it; there was no autoStep
  store.set('hgrc.settings.v1', JSON.stringify({ renderer: '3d', quality: 'medium', volume: 0.5 }));
  const s = loadSettings();
  assert.equal(s.quality, 'auto');
  assert.equal(s.volume, 0.5);
});

test('settings saved since Auto quality keep the chosen level, Medium included', () => {
  store.set('hgrc.settings.v1', JSON.stringify({ quality: 'medium', autoStep: null }));
  assert.equal(loadSettings().quality, 'medium');
  store.set('hgrc.settings.v1', JSON.stringify({ quality: 'high' }));
  assert.equal(loadSettings().quality, 'high');
});

test('race speed defaults to Medium, also for saved settings without it', () => {
  store.clear();
  assert.equal(loadSettings().raceSpeed, 'medium');
  store.set('hgrc.settings.v1', JSON.stringify({ quality: 'high', laps: 3 }));
  assert.equal(loadSettings().raceSpeed, 'medium');
  store.set('hgrc.settings.v1', JSON.stringify({ raceSpeed: 'slow' }));
  assert.equal(loadSettings().raceSpeed, 'slow');
});

test('ghosts are kept per race speed; ghosts saved before are the Fast ones', () => {
  store.clear();
  const old = { time: 61.5, frames: [] };
  store.set('hgrc.ghost.v1.oval-raceway.3', JSON.stringify(old)); // saved before race speeds existed
  assert.deepEqual(loadGhost('oval-raceway', 3, 'fast'), old);
  assert.deepEqual(loadGhost('oval-raceway', 3), old, 'no speed given = Fast');
  assert.equal(loadGhost('oval-raceway', 3, 'medium'), null);
  const slow = { time: 88.25, frames: [] };
  saveGhost('oval-raceway', 3, slow, 'slow');
  assert.deepEqual(loadGhost('oval-raceway', 3, 'slow'), slow);
  assert.deepEqual(loadGhost('oval-raceway', 3, 'fast'), old, 'the Fast ghost is untouched');
  assert.equal(loadGhost('oval-raceway', 3, 'medium'), null);
});
