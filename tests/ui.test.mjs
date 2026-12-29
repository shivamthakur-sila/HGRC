import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadMap } from '../src/maps/format.js';
import { Track } from '../src/maps/track.js';
import { trackOutline } from '../src/maps/outline.js';
import { outlineSvg } from '../src/ui/mapCard.js';
import { handStatus } from '../src/ui/hud.js';

const read = (f) => JSON.parse(readFileSync(new URL('../maps/' + f, import.meta.url), 'utf8'));
const trackOf = (f) => {
  const l = loadMap(read(f), { generateDecor: false });
  return new Track(l.graph, l.trackSpec, l.params);
};

test('trackOutline: n points inside a centred 100x100 box, aspect kept', () => {
  const o = trackOutline(trackOf('oval-raceway.json'), 48);
  assert.equal(o.length, 96);
  const xs = o.filter((_, i) => i % 2 === 0);
  const ys = o.filter((_, i) => i % 2 === 1);
  assert.ok(Math.min(...xs) >= 0 && Math.max(...xs) <= 100 && Math.min(...ys) >= 0 && Math.max(...ys) <= 100);
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  assert.ok(Math.abs(Math.max(w, h) - 100) < 0.5, 'longest side fills the box');
  assert.ok(Math.abs(w / h - 3900 / 1500) < 0.15, `oval centre line is 3900 x 1500 units (got ${(w / h).toFixed(2)})`);
  assert.ok(Math.abs((Math.min(...ys) + Math.max(...ys)) / 2 - 50) < 0.5, 'centred vertically');
});

test('outlineSvg: closed circuits end with Z, sprints do not; only numbers in the path', () => {
  const o = [0, 0, 50, 100, 100, 0];
  assert.match(outlineSvg(o, true), /^<svg class="map-thumb" viewBox="0 0 100 100" aria-hidden="true"><path d="M0 0 L50 100 L100 0 Z"\/><\/svg>$/);
  assert.doesNotMatch(outlineSvg(o, false), / Z"/);
});

test('maps/index.json carries an outline for every bundled map', () => {
  const index = read('index.json');
  for (const m of index.maps) assert.equal(m.outline?.length, 96, m.id);
});

test('outlineSvg of an empty outline is an empty, valid svg', () => {
  assert.equal(outlineSvg([], true), '<svg class="map-thumb" viewBox="0 0 100 100" aria-hidden="true"></svg>');
});

test('the hand status on the race screen says when the hands are braking', () => {
  assert.deepEqual(handStatus({ tracked: true, quality: 'good', braking: false }), { q: 'good', text: '✋ good' });
  assert.deepEqual(handStatus({ tracked: true, quality: 'good', braking: true }), { q: 'good', text: '✋ braking' });
  assert.equal(handStatus({ tracked: false, quality: 'lost', lostLong: false }).text, '✋ hands lost');
  assert.equal(handStatus({ tracked: false, quality: 'lost', lostLong: true }).text, '✋ hands lost: show your hands');
});
