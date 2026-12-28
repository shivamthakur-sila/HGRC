// Pickups, inspired by the item idea in Light Wars AR (grenades, rockets, flash bang), turned into
// non-violent racing equivalents. All three are provisional design choices (see docs/decisions.md).
export const ITEMS = Object.freeze({
  boost: { label: 'Boost', duration: 1.6, icon: '»' },
  shield: { label: 'Shield', duration: 5, icon: '◆' },
  flash: { label: 'Flash', duration: 2.0, range: 1500, icon: '✸' },
});
export const ITEM_CODES = ['boost', 'shield', 'flash'];
export const PICKUP_RADIUS = 24;
export const PICKUP_RESPAWN = 5;

/** Item probabilities by race position: leaders get defensive items, trailing cars get boosts. */
export function rollItem(rng, place, total) {
  const t = total > 1 ? (place - 1) / (total - 1) : 0.5; // 0 = leader, 1 = last
  const w = {
    boost: 0.25 + 0.4 * t,
    shield: 0.45 - 0.35 * t,
    flash: 0.3 - 0.05 * t,
  };
  const sum = w.boost + w.shield + w.flash;
  let r = rng.next() * sum;
  for (const k of ITEM_CODES) {
    r -= w[k];
    if (r <= 0) return k;
  }
  return 'boost';
}

/** Pickup boxes: rows across the road at a few places along the track. */
export function createPickups(track, rows = 3) {
  const out = [];
  for (const row of track.pickupRows(rows)) {
    const spread = Math.min(track.width / 4, 32);
    for (const k of [-1, 0, 1]) {
      out.push({ x: row.x - row.ty * spread * k, y: row.y + row.tx * spread * k, active: true, t: 0 });
    }
  }
  return out;
}

/** Driving modifiers from active effects; `raceMul` is the race speed (RACE_SPEEDS in car.js). */
export function effectMods(car, raceMul = 1) {
  const mods = { speedMul: raceMul, accelMul: raceMul, gripMul: 1, steerMul: 1, throttleCap: 1 };
  if (car.boostT > 0) {
    mods.speedMul = 1.35 * raceMul;
    mods.accelMul = 2.2 * raceMul;
  }
  if (car.flashT > 0) {
    mods.steerMul = 0.65;
    mods.throttleCap = 0.75;
  }
  return mods;
}
