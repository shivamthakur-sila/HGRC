// Original cars for the 3D view (D-009, plan Task 12): three body styles built in code, no badges
// and no grille patterns, so nothing reads as a real brand.
//
// Each body is a side profile ([z, y] points, front at -z) extruded across the car's width with a
// bevel, with the wheel arches cut out of it; a separate glasshouse in dark glass sits on top with a
// painted roof panel. Sizes come from the physics car (CAR.length x CAR.width = 50 x 30 units).
//
// The renderer contract (View3D.render) is userData = { wheels: Mesh[4] (spun about x),
// front: Group[2] (steered about y), flame, shield, brake: { material }, fade }, and the body mesh
// is the group's first child. Every call makes its own materials: View3D fades one car (ghost,
// ghost power-up) by changing its materials' opacity.
import * as THREE from '../../vendor/three/three.module.js';
import { CAR } from '../sim/car.js';

export const CAR_STYLES = Object.freeze(['coupe', 'hatch', 'gt']);

/** The style of the car at `index` in race.cars, so a field of cars mixes the three. */
export const carStyleFor = (index) => CAR_STYLES[(((index | 0) % 3) + 3) % 3];

const WHEEL_R = 6; // wheel radius; the wheel pivots sit at this height
const WHEEL_Z = CAR.length / 2 - 11; // front and rear axles at -WHEEL_Z and +WHEEL_Z
const ARCH_R = 7.2;
const BEVEL = 1.2;

// Side profiles, front (-z) to back along the top; the bottom edge and the arches are added by
// bodyShape(). y is height above the ground. `glass` is the glasshouse outline above the beltline,
// `roof` the painted panel on it ([zFront, zBack, y]), `lights` the head and tail light heights,
// `wing` the height of a rear wing (0: none). Around each axle (z = +-14) the top must stay above
// the arch (13.2 high at the axle), or the outline would cross itself.
const PROFILES = Object.freeze({
  coupe: {
    top: [[-23.6, 4], [-24, 8], [-22.5, 11.2], [-17, 13.6], [-9, 15], [11, 15], [20, 15.4], [23.4, 15.2], [24, 11], [23.6, 4]],
    glass: [[-9, 15], [-0.5, 21.4], [8, 21.4], [17, 15.2]],
    roof: [-0.5, 8, 21.6],
    lights: { head: 9.8, tail: 12.6 },
    wing: 0,
  },
  hatch: {
    top: [[-23.4, 4], [-23.8, 9], [-21.5, 13], [-14, 15.2], [-7, 16.2], [19.5, 16.4], [23, 15.8], [23.8, 9], [23.4, 4]],
    glass: [[-7, 16.2], [1, 24], [17.6, 24], [22, 16.6]],
    roof: [1, 17.6, 24.2],
    lights: { head: 10.6, tail: 13.4 },
    wing: 0,
  },
  gt: {
    top: [[-23.8, 4], [-24.2, 7.8], [-22.5, 11.4], [-17, 13.8], [-11, 14.4], [-2, 14.6], [14, 14.6], [21.5, 15.2], [23.8, 15.4], [24.2, 10], [23.8, 4]],
    glass: [[-2, 14.6], [6, 20.2], [11, 20.2], [20.5, 15]],
    roof: [6, 11, 20.4],
    lights: { head: 9.2, tail: 12.4 },
    wing: 20,
  },
});

/**
 * One car as a THREE.Group, front towards -z.
 * @param {string} color  paint colour
 * @param {{ style?: 'coupe'|'hatch'|'gt', ghost?: boolean, detail?: 'full'|'low', headlights?: number }} [o]
 *   headlights: the head lights' glow (3 at sunset, plan Task 16)
 */
export function makeCarModel(color, { style = 'coupe', ghost = false, detail = 'full', headlights = 1.2 } = {}) {
  const p = PROFILES[style] || PROFILES.coupe;
  const full = detail !== 'low';
  const W = CAR.width;
  const g = new THREE.Group();

  const paint = full
    ? new THREE.MeshPhysicalMaterial({ color, metalness: 0.6, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 })
    : new THREE.MeshStandardMaterial({ color, metalness: 0.5, roughness: 0.4 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x2b3440, roughness: 0.05, metalness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1f26, roughness: 0.5, metalness: 0.2 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
  const rim = new THREE.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.3, metalness: 0.9 });

  // body: first child (the smoke test measures it)
  const arcSegs = full ? 12 : 6;
  const body = new THREE.Mesh(extrudeAcross(bodyShape(p.top, arcSegs), W, BEVEL, full ? 3 : 1), paint);
  g.add(body);

  // glasshouse and roof panel
  const house = new THREE.Mesh(extrudeAcross(new THREE.Shape(p.glass.map(([z, y]) => new THREE.Vector2(z, y))), W - 6, 0.8, full ? 2 : 1), glass);
  const [rz0, rz1, ry] = p.roof;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(W - 8.5, 1, rz1 - rz0), paint);
  roof.position.set(0, ry + 0.3, (rz0 + rz1) / 2);
  g.add(house, roof);
  if (p.wing) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(W - 1, 1.2, 5), dark);
    wing.position.set(0, p.wing, CAR.length / 2 - 3.5);
    const posts = new THREE.Mesh(new THREE.BoxGeometry(W - 12, 4.5, 1.5), dark);
    posts.position.set(0, p.wing - 2.6, CAR.length / 2 - 3.5);
    g.add(wing, posts);
  }

  // wheels: the tyre is the spinning mesh; rim and spokes are its child
  const tyreGeo = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 5.5, full ? 20 : 12);
  tyreGeo.rotateZ(Math.PI / 2);
  const rimGeo = rimGeometry(full ? 16 : 10);
  const wheels = [];
  const front = [];
  for (const [x, z] of [[-W / 2 + 3, -WHEEL_Z], [W / 2 - 3, -WHEEL_Z], [-W / 2 + 3, WHEEL_Z], [W / 2 - 3, WHEEL_Z]]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, WHEEL_R, z);
    const tyre = new THREE.Mesh(tyreGeo, rubber);
    tyre.add(new THREE.Mesh(rimGeo, rim));
    pivot.add(tyre);
    g.add(pivot);
    wheels.push(tyre);
    if (z < 0) front.push(pivot);
  }

  // lights: emissive head and tail lights (the tail material is the brake light)
  const head = new THREE.MeshStandardMaterial({ color: 0xfff6d0, emissive: 0xfff2c0, emissiveIntensity: headlights });
  const tail = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1a1a, emissiveIntensity: 0.6 });
  const frontZ = Math.min(...p.top.map(([z]) => z)) - BEVEL * 0.8; // the bevel grows the outline by this
  const backZ = Math.max(...p.top.map(([z]) => z)) + BEVEL * 0.8;
  for (const x of [-W / 2 + 5.5, W / 2 - 5.5]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(6, 2.2, 1), head);
    h.position.set(x, p.lights.head, frontZ + 0.2);
    const t = new THREE.Mesh(new THREE.BoxGeometry(7, 2, 1), tail);
    t.position.set(x, p.lights.tail, backZ - 0.2);
    g.add(h, t);
  }

  // boost flame and shield, as before
  const flame = new THREE.Mesh(new THREE.ConeGeometry(4, 22, 10), new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true, opacity: 0.85 }));
  flame.rotation.x = -Math.PI / 2;
  flame.position.set(0, 8, CAR.length / 2 + 12);
  flame.visible = false;
  const shield = new THREE.Mesh(new THREE.SphereGeometry(36, 20, 14), new THREE.MeshBasicMaterial({ color: 0x7cc8ff, transparent: true, opacity: 0.22, depthWrite: false }));
  shield.position.y = 12;
  shield.scale.set(0.9, 0.6, 1.1);
  shield.visible = false;
  g.add(flame, shield);

  g.userData = { wheels, front, flame, shield, brake: { material: tail }, head: { material: head }, fade: ghost ? 0 : 1, style };
  return g;
}

/** The body outline: the profile's top, then the bottom from back to front with both arches cut out. */
function bodyShape(top, arcSegs) {
  const pts = top.map(([z, y]) => new THREE.Vector2(z, y));
  const bottom = 4;
  const from = Math.asin((bottom - WHEEL_R) / ARCH_R); // the angle where an arch meets the bottom edge
  const arch = (cz) => {
    // over the wheel from its back (+z) to its front (-z): angles from `from` up through 90 deg
    for (let i = 0; i <= arcSegs; i++) {
      const a = from + ((Math.PI - 2 * from) * i) / arcSegs;
      pts.push(new THREE.Vector2(cz + ARCH_R * Math.cos(a), WHEEL_R + ARCH_R * Math.sin(a)));
    }
  };
  arch(WHEEL_Z);
  arch(-WHEEL_Z);
  return new THREE.Shape(pts);
}

/**
 * Extrudes a side outline (shape x = car z, shape y = height) across `width` (car x), centred,
 * with a rounded bevel that stays inside that width.
 */
function extrudeAcross(shape, width, bevel, bevelSegments) {
  const depth = Math.max(1, width - 2 * bevel);
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments, curveSegments: 6 });
  // extrusion runs along +z; turn it so it runs along x: (x, y, z) -> (-z, y, x), then centre
  geo.rotateY(-Math.PI / 2);
  geo.translate(depth / 2, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

/** A rim disc with 8 spokes (4 bars through the hub), merged into one geometry, axis along x like the tyre. */
function rimGeometry(segments) {
  const parts = [new THREE.CylinderGeometry(3.6, 3.6, 5.8, segments).rotateZ(Math.PI / 2), new THREE.CylinderGeometry(1.4, 1.4, 6.2, 8).rotateZ(Math.PI / 2)];
  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.BoxGeometry(6.1, 0.9, 9.6);
    spoke.rotateX((i * Math.PI) / 4);
    parts.push(spoke);
  }
  return mergeGeometries(parts);
}

/** Position and normal attributes of several geometries joined into one (no index). */
function mergeGeometries(parts) {
  const flat = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal']) {
    const total = flat.reduce((n, p) => n + p.attributes[name].array.length, 0);
    const arr = new Float32Array(total);
    let o = 0;
    for (const p of flat) {
      arr.set(p.attributes[name].array, o);
      o += p.attributes[name].array.length;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
  }
  for (const p of new Set([...parts, ...flat])) p.dispose();
  return out;
}
