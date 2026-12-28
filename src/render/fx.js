// High-only extras (D-009, plan Task 17): skid marks under the rear wheels on hard cornering, and
// sparks from wall hits. They only read what the view hands them; nothing here touches the race.
import * as THREE from '../../vendor/three/three.module.js';
import { CAR } from '../sim/car.js';

const SKID_LIFE = 6; // seconds a mark takes to fade out
const SKID_Y = 0.9; // just above the road (0.6) and its centre dashes
const SKID_W = 5; // a tyre's width
const SKID_STEP = 10; // a new piece of mark every 10 units a wheel travels
const REAR_X = CAR.width / 2 - 3; // the rear wheels, as placed in cars.js
const REAR_Z = CAR.length / 2 - 11;
const SLIDE_STEER = 0.6; // a car slides above this steering...
const SLIDE_SPEED = 250; // ...and this speed (units per second)

/** Where a car's two rear wheels touch the ground, in three.js x and z. */
function rearWheels(c) {
  const sin = Math.sin(c.angle);
  const cos = Math.cos(c.angle);
  // a mesh turned by `angle` about Y maps local (lx, lz) to (lx cos + lz sin, -lx sin + lz cos)
  return [-REAR_X, REAR_X].map((lx) => [c.x + lx * cos + REAR_Z * sin, c.y - lx * sin + REAR_Z * cos]);
}

/**
 * Skid marks: a ring of `max` flat dark pieces in one InstancedMesh, each fading over 6 s.
 * update(cars, dt) takes { id, x, y, angle, steer, speed } per car (x, y in world units).
 * @returns {{ update(cars: object[], dt: number): void, count(): number, dispose(): void }}
 */
export function createSkids(scene, { max = 400 } = {}) {
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2); // flat on the ground, its length along z
  const born = new THREE.InstancedBufferAttribute(new Float32Array(max).fill(-1e9), 1);
  geo.setAttribute('born', born);
  const mat = new THREE.ShaderMaterial({
    uniforms: { now: { value: 0 } },
    vertexShader: `attribute float born;
      uniform float now;
      varying float vFade;
      void main() {
        vFade = clamp(1.0 - (now - born) / ${SKID_LIFE.toFixed(1)}, 0.0, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `varying float vFade;
      void main() { gl_FragColor = vec4(0.02, 0.02, 0.02, 0.6 * vFade); }`,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  mesh.frustumCulled = false; // the pieces are spread over the whole map
  const empty = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < max; i++) mesh.setMatrixAt(i, empty);
  scene.add(mesh);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const last = new Map(); // car id -> where its rear wheels were at its last piece
  let next = 0;
  let now = 0;

  function lay(ax, az, bx, bz) {
    p.set((ax + bx) / 2, SKID_Y, (az + bz) / 2);
    q.setFromAxisAngle(up, Math.atan2(bx - ax, bz - az));
    s.set(SKID_W, 1, Math.max(1, Math.hypot(bx - ax, bz - az)));
    mesh.setMatrixAt(next, m.compose(p, q, s));
    born.array[next] = now;
    next = (next + 1) % max;
  }

  return {
    update(cars, dt) {
      now += dt;
      let laid = false;
      for (const c of cars) {
        if (!(Math.abs(c.steer) > SLIDE_STEER && Math.abs(c.speed) > SLIDE_SPEED)) {
          last.delete(c.id);
          continue;
        }
        const wheels = rearWheels(c);
        const prev = last.get(c.id);
        if (!prev) {
          // the first sliding frame: a short piece behind each wheel
          const bx = Math.sin(c.angle) * SKID_STEP;
          const bz = Math.cos(c.angle) * SKID_STEP;
          for (const [x, z] of wheels) lay(x + bx, z + bz, x, z);
        } else if (Math.hypot(wheels[0][0] - prev[0][0], wheels[0][1] - prev[0][1]) >= SKID_STEP) {
          for (let k = 0; k < 2; k++) lay(prev[k][0], prev[k][1], wheels[k][0], wheels[k][1]);
        } else continue;
        last.set(c.id, wheels);
        laid = true;
      }
      if (laid) {
        mesh.instanceMatrix.needsUpdate = true;
        born.needsUpdate = true;
      }
      mat.uniforms.now.value = now;
    },
    /** How many pieces are still visible. */
    count() {
      let n = 0;
      for (let i = 0; i < max; i++) if (now - born.array[i] < SKID_LIFE) n++;
      return n;
    },
    dispose() {
      scene.remove(mesh);
      geo.dispose();
      mat.dispose();
      mesh.dispose();
    },
  };
}

/**
 * Sparks: a pool of `max` glowing points (additive, bright enough for the bloom to catch).
 * @returns {{ burst(x: number, y: number, strength: number): void, update(dt: number): void, active(): number, dispose(): void }}
 */
export function createSparks(scene, { max = 256 } = {}) {
  const pos = new Float32Array(max * 3);
  const col = new Float32Array(max * 4); // alpha 0 = not in use
  const vel = new Float32Array(max * 3);
  const age = new Float32Array(max);
  const life = new Float32Array(max);
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const colAttr = new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('color', colAttr);
  const mat = new THREE.PointsMaterial({
    color: new THREE.Color().setRGB(4, 1.6, 0.35), // above the bloom threshold, so they glow
    size: 3,
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false; // the positions change every frame
  scene.add(points);
  let next = 0;

  return {
    burst(x, y, strength) {
      const k = Math.min(1, Math.max(0, strength));
      const n = Math.round(10 + 30 * k);
      for (let j = 0; j < n; j++) {
        const i = next;
        next = (next + 1) % max;
        const a = Math.random() * Math.PI * 2;
        const v = (80 + Math.random() * 140) * (0.5 + k);
        pos.set([x + (Math.random() - 0.5) * 10, 6 + Math.random() * 6, y + (Math.random() - 0.5) * 10], i * 3);
        vel.set([Math.cos(a) * v, 60 + Math.random() * 140, Math.sin(a) * v], i * 3);
        age[i] = 0;
        life[i] = 0.35 + Math.random() * 0.45;
        col.set([1, 1, 1, 1], i * 4);
      }
    },
    update(dt) {
      for (let i = 0; i < max; i++) {
        if (col[i * 4 + 3] <= 0) continue;
        age[i] += dt;
        if (age[i] >= life[i]) {
          col[i * 4 + 3] = 0;
          continue;
        }
        vel[i * 3 + 1] -= 500 * dt; // gravity
        for (let d = 0; d < 3; d++) pos[i * 3 + d] += vel[i * 3 + d] * dt;
        if (pos[i * 3 + 1] < SKID_Y) {
          // a low bounce off the road
          pos[i * 3 + 1] = SKID_Y;
          vel[i * 3 + 1] *= -0.3;
          vel[i * 3] *= 0.6;
          vel[i * 3 + 2] *= 0.6;
        }
        col[i * 4 + 3] = 1 - age[i] / life[i];
      }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
    },
    /** How many sparks are in the air. */
    active() {
      let n = 0;
      for (let i = 0; i < max; i++) if (col[i * 4 + 3] > 0) n++;
      return n;
    },
    dispose() {
      scene.remove(points);
      geo.dispose();
      mat.dispose();
    },
  };
}

/** Both extras together, as the view uses them. */
export function createExtras(scene) {
  const skids = createSkids(scene);
  const sparks = createSparks(scene);
  return {
    skids,
    sparks,
    update(cars, dt) {
      skids.update(cars, dt);
      sparks.update(dt);
    },
    skidCount: () => skids.count(),
    sparksActive: () => sparks.active(),
    dispose() {
      skids.dispose();
      sparks.dispose();
    },
  };
}
