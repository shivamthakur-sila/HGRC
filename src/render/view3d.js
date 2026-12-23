// three.js renderer: chase camera, lit 3D scene with procedural textures (no external art),
// quality levels and split-screen viewports. World (x, y) maps to three.js (x, 0, y);
// a car's heading angle is its rotation about the Y axis.
import * as THREE from '../../vendor/three/three.module.js';
import { createRng } from '../core/rng.js';
import { CAR } from '../sim/car.js';

export const QUALITY = Object.freeze({
  low: { label: 'Low', pixelRatio: 0.75, shadows: 0, antialias: false, fogFar: 3500, treeLimit: 250 },
  medium: { label: 'Medium', pixelRatio: 1.25, shadows: 1024, antialias: true, fogFar: 6000, treeLimit: 1500 },
  high: { label: 'High', pixelRatio: 2, shadows: 2048, antialias: true, fogFar: 9000, treeLimit: 5000 },
});

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export class View3D {
  constructor(canvas, { world, track }, { quality = 'medium', ar = false } = {}) {
    this.kind = '3d';
    this.canvas = canvas;
    this.world = world;
    this.track = track;
    this.q = QUALITY[quality] || QUALITY.medium;
    this.ar = ar;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.q.antialias, alpha: ar, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    if (this.q.shadows) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoftShadowMap was removed in three.js 0.18x
    }
    if (ar) this.renderer.setClearColor(0x000000, 0);
    this.scene = new THREE.Scene();
    this.cams = new Map();
    this.carMeshes = new Map();
    this.disposables = [];
    this.#build();
  }

  #tex(canvas, repeat = true) {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.disposables.push(t);
    return t;
  }

  #build() {
    const scene = this.scene;
    const sky = new THREE.Color(0x9cc7ef);
    if (!this.ar) {
      scene.background = sky;
      scene.fog = new THREE.Fog(sky, this.q.fogFar * 0.35, this.q.fogFar);
    }
    scene.add(new THREE.HemisphereLight(0xdbeaff, 0x4c6b3c, 1.1));
    const sun = new THREE.DirectionalLight(0xfff3dd, 2.2);
    sun.position.set(-600, 1200, -400);
    sun.target.position.set(0, 0, 0);
    scene.add(sun, sun.target);
    if (this.q.shadows) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(this.q.shadows, this.q.shadows);
      const cam = sun.shadow.camera;
      cam.left = cam.bottom = -900;
      cam.right = cam.top = 900;
      cam.near = 100;
      cam.far = 3500;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.6;
    }
    this.sun = sun;

    const b = this.#worldBounds();
    this.bounds = b;
    // ground
    if (!this.ar) {
      const size = Math.max(b.maxX - b.minX, b.maxY - b.minY) + 12000;
      const groundGeo = new THREE.PlaneGeometry(size, size);
      groundGeo.rotateX(-Math.PI / 2);
      const grassTex = this.#tex(noiseTexture(256, [58, 118, 62], 26, 11));
      grassTex.repeat.set(size / 600, size / 600);
      const ground = new THREE.Mesh(groundGeo, new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 }));
      ground.position.set((b.minX + b.maxX) / 2, 0, (b.minY + b.maxY) / 2);
      ground.receiveShadow = !!this.q.shadows;
      scene.add(ground);
    }

    // roads: every road piece is a convex "stadium" polygon -> triangle fan, world-space UVs
    const asphalt = this.#tex(noiseTexture(256, [92, 94, 98], 18, 7));
    const roadGeo = fanGeometry(this.world.envelopes.map((e) => e.poly.points), 0.6, 300);
    const roadMat = new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const roads = new THREE.Mesh(roadGeo, roadMat);
    roads.receiveShadow = !!this.q.shadows;
    scene.add(roads);

    // dashed centre lines
    const dashQuads = [];
    for (const s of this.world.graph.segments) {
      const len = s.length();
      if (len < 60) continue;
      const dx = (s.p2.x - s.p1.x) / len;
      const dy = (s.p2.y - s.p1.y) / len;
      for (let d = 20; d + 30 < len - 20; d += 70) {
        dashQuads.push(quadAlong(s.p1.x + dx * d, s.p1.y + dy * d, s.p1.x + dx * (d + 30), s.p1.y + dy * (d + 30), 2.2));
      }
    }
    scene.add(new THREE.Mesh(flatQuads(dashQuads, 1.0), new THREE.MeshBasicMaterial({ color: 0xf2f2f2, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));

    // track barriers (red and white kerb walls) along the route walls
    const stripes = document.createElement('canvas');
    stripes.width = 64;
    stripes.height = 8;
    const sc = stripes.getContext('2d');
    sc.fillStyle = '#e7e7e7';
    sc.fillRect(0, 0, 64, 8);
    sc.fillStyle = '#c82020';
    sc.fillRect(0, 0, 32, 8);
    const wallTex = this.#tex(stripes);
    const wallGeo = wallGeometry(this.track.walls, 12, 60);
    const walls = new THREE.Mesh(wallGeo, new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.6, side: THREE.DoubleSide }));
    walls.castShadow = !!this.q.shadows;
    walls.receiveShadow = !!this.q.shadows;
    scene.add(walls);

    // start / finish gantry lines
    const checker = document.createElement('canvas');
    checker.width = 64;
    checker.height = 16;
    const cc = checker.getContext('2d');
    for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) {
      cc.fillStyle = (i + j) % 2 ? '#111' : '#fff';
      cc.fillRect(i * 8, j * 8, 8, 8);
    }
    const checkerTex = this.#tex(checker, false);
    checkerTex.magFilter = THREE.NearestFilter;
    for (const p of this.track.closed ? [this.track.startLine()] : [this.track.startLine(), this.track.finishLine()]) {
      const w = this.track.width;
      const g = new THREE.PlaneGeometry(w, w / 8);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: checkerTex, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
      m.position.set(p.x, 1.2, p.y);
      m.rotation.y = Math.atan2(-p.tx, -p.ty);
      scene.add(m);
      if (!this.ar) scene.add(gantry(p, w));
    }

    if (!this.ar) {
      this.#buildings();
      this.#trees();
    }

    // pickups
    this.pickupGeo = new THREE.BoxGeometry(20, 20, 20);
    this.pickupMat = new THREE.MeshStandardMaterial({ color: 0x3fd8ff, emissive: 0x0a5f80, transparent: true, opacity: 0.85, roughness: 0.2 });
    this.pickupMeshes = [];
  }

  #worldBounds() {
    const pts = [...this.world.graph.points, ...this.track.samples];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    return { minX, minY, maxX, maxY };
  }

  #buildings() {
    if (!this.world.buildings.length) return;
    const rng = createRng(7);
    const facade = this.#tex(facadeTexture());
    const pos = [];
    const uv = [];
    const col = [];
    const roofPolys = [];
    const palette = [
      [0.93, 0.9, 0.84],
      [0.82, 0.84, 0.88],
      [0.9, 0.8, 0.7],
      [0.75, 0.78, 0.8],
      [0.95, 0.93, 0.9],
      [0.86, 0.74, 0.66],
    ];
    for (const bl of this.world.buildings) {
      const pts = bl.base.points;
      const h = bl.height * 0.9;
      const c = rng.pick(palette);
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        const u = len / 64;
        const v = h / 48;
        pos.push(a.x, 0, a.y, b.x, 0, b.y, b.x, h, b.y, a.x, 0, a.y, b.x, h, b.y, a.x, h, a.y);
        uv.push(0, 0, u, 0, u, v, 0, 0, u, v, 0, v);
        for (let k = 0; k < 6; k++) col.push(...c);
      }
      roofPolys.push({ pts, h });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const walls = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: facade, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }));
    walls.castShadow = walls.receiveShadow = !!this.q.shadows;
    this.scene.add(walls);
    // roofs: flat caps plus a low parapet colour
    const rpos = [];
    for (const { pts, h } of roofPolys) {
      const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
      const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        const tri = upTri(cx, cy, a.x, a.y, b.x, b.y);
        for (let k = 0; k < 6; k += 2) rpos.push(tri[k], h, tri[k + 1]);
      }
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rpos, 3));
    rg.computeVertexNormals();
    const roofs = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ color: 0x6d6a66, roughness: 0.95, side: THREE.DoubleSide }));
    roofs.castShadow = !!this.q.shadows;
    this.scene.add(roofs);
  }

  #trees() {
    const trees = this.world.trees.slice(0, this.q.treeLimit);
    if (!trees.length) return;
    const rng = createRng(3);
    const trunkGeo = new THREE.CylinderGeometry(4, 6, 40, 6);
    trunkGeo.translate(0, 20, 0);
    const crownGeo = new THREE.IcosahedronGeometry(1, 1);
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 1 }), trees.length);
    const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }), trees.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const color = new THREE.Color();
    trees.forEach((t, i) => {
      const k = 0.8 + rng.next() * 0.5;
      p.set(t.center.x, 0, t.center.y);
      s.set(k, k, k);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng.next() * Math.PI * 2);
      m.compose(p, q, s);
      trunks.setMatrixAt(i, m);
      const r = (t.size / 2) * 0.75 * k;
      p.set(t.center.x, 40 * k + r * 0.8, t.center.y);
      s.set(r, r * (1.1 + rng.next() * 0.4), r);
      m.compose(p, q, s);
      crowns.setMatrixAt(i, m);
      color.setHSL(0.27 + rng.next() * 0.08, 0.45 + rng.next() * 0.2, 0.25 + rng.next() * 0.12);
      crowns.setColorAt(i, color);
    });
    trunks.castShadow = crowns.castShadow = !!this.q.shadows;
    this.scene.add(trunks, crowns);
  }

  #carMesh(car) {
    let m = this.carMeshes.get(car.id);
    if (m) return m;
    m = makeCarModel(car.color, car.kind === 'ghost');
    m.traverse((o) => {
      if (o.isMesh) o.castShadow = !!this.q.shadows && car.kind !== 'ghost';
    });
    this.scene.add(m);
    this.carMeshes.set(car.id, m);
    return m;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, this.q.pixelRatio);
    this.renderer.setPixelRatio(dpr);
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const size = this.renderer.getSize(new THREE.Vector2());
    if (size.x !== w || size.y !== h) this.renderer.setSize(w, h, false);
  }

  render(race, views, alpha = 1, dt = 1 / 60) {
    this.resize();
    const t = performance.now() / 1000;
    // cars
    for (const c of race.cars) {
      const m = this.#carMesh(c);
      const x = lerp(c.px ?? c.x, c.x, alpha);
      const y = lerp(c.py ?? c.y, c.y, alpha);
      const a = lerpAngle(c.pa ?? c.angle, c.angle, alpha);
      m.position.set(x, 0, y);
      m.rotation.y = a;
      const u = m.userData;
      u.wheelSpin = (u.wheelSpin || 0) + (c.speed * dt) / 6;
      for (const w of u.wheels) w.rotation.x = -u.wheelSpin;
      for (const w of u.front) w.rotation.y = -c.steer * 0.45;
      u.flame.visible = c.boostT > 0;
      if (u.flame.visible) u.flame.scale.set(1, 1, 0.7 + Math.random() * 0.6);
      u.shield.visible = c.shieldT > 0;
      u.brake.material.emissiveIntensity = c.speed > 5 && (c.lastBrake || 0) > 0 ? 2.5 : 0.6;
      const fade = c.kind === 'ghost' ? 0.35 : c.ghostT > 0 ? 0.55 + 0.3 * Math.sin(t * 20) : 1;
      if (u.fade !== fade) {
        u.fade = fade;
        m.traverse((o) => {
          if (o.isMesh && o !== u.shield && o !== u.flame) {
            o.material.transparent = fade < 1;
            o.material.opacity = fade;
          }
        });
      }
    }
    // pickups
    while (this.pickupMeshes.length < race.pickups.length) {
      const mesh = new THREE.Mesh(this.pickupGeo, this.pickupMat);
      this.scene.add(mesh);
      this.pickupMeshes.push(mesh);
    }
    race.pickups.forEach((p, i) => {
      const mesh = this.pickupMeshes[i];
      mesh.visible = p.active;
      mesh.position.set(p.x, 18 + Math.sin(t * 3 + i) * 4, p.y);
      mesh.rotation.set(t * 1.3, t * 2 + i, 0.6);
    });

    const r = this.renderer;
    const H = this.canvas.clientHeight;
    r.setScissorTest(views.length > 1);
    for (const v of views) {
      const car = race.byId.get(v.carId) || race.cars[0];
      const cam = this.#camera(v, car, alpha, dt);
      cam.aspect = v.rect.w / Math.max(1, v.rect.h);
      cam.updateProjectionMatrix();
      const m = this.carMeshes.get(car.id);
      if (this.q.shadows && m) {
        this.sun.position.set(m.position.x - 600, 1200, m.position.z - 400);
        this.sun.target.position.copy(m.position);
        this.sun.target.updateMatrixWorld();
      }
      const yb = H - v.rect.y - v.rect.h;
      r.setViewport(v.rect.x, yb, v.rect.w, v.rect.h);
      r.setScissor(v.rect.x, yb, v.rect.w, v.rect.h);
      r.render(this.scene, cam);
    }
  }

  #camera(v, car, alpha, dt) {
    let st = this.cams.get(v.carId);
    if (!st) {
      st = { cam: new THREE.PerspectiveCamera(62, 16 / 9, 2, 20000), pos: null, look: new THREE.Vector3() };
      this.cams.set(v.carId, st);
    }
    const x = lerp(car.px ?? car.x, car.x, alpha);
    const y = lerp(car.py ?? car.y, car.y, alpha);
    const a = lerpAngle(car.pa ?? car.angle, car.angle, alpha);
    const fx = -Math.sin(a);
    const fz = -Math.cos(a);
    const back = 150 + Math.abs(car.speed) * 0.08;
    const want = new THREE.Vector3(x - fx * back, 62 + Math.abs(car.speed) * 0.02, y - fz * back);
    const look = new THREE.Vector3(x + fx * 90, 14, y + fz * 90);
    const k = 1 - Math.exp(-dt * 7);
    if (!st.pos) {
      st.pos = want.clone();
      st.look.copy(look);
    } else {
      st.pos.lerp(want, k);
      st.look.lerp(look, Math.min(1, k * 1.6));
    }
    st.cam.position.copy(st.pos);
    st.cam.lookAt(st.look);
    st.cam.fov = 60 + Math.min(14, Math.abs(car.speed) / 40) + (car.boostT > 0 ? 6 : 0);
    return st.cam;
  }

  dispose() {
    this.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    });
    for (const t of this.disposables) t.dispose();
    this.renderer.dispose();
    // dispose() keeps the WebGL context; every race makes a new canvas, so release it explicitly
    this.renderer.forceContextLoss();
  }
}

const lerp = (a, b, t) => a + (b - a) * t;
function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

function noiseTexture(size, [r, g, b], amp, seed) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const rng = createRng(seed);
  for (let i = 0; i < size * size; i++) {
    const n = (rng.next() - 0.5) * amp;
    img.data[i * 4] = clamp255(r + n);
    img.data[i * 4 + 1] = clamp255(g + n);
    img.data[i * 4 + 2] = clamp255(b + n);
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // a few larger soft patches
  for (let k = 0; k < 40; k++) {
    ctx.fillStyle = `rgba(${rng.next() < 0.5 ? '0,0,0' : '255,255,255'},0.035)`;
    ctx.beginPath();
    ctx.arc(rng.next() * size, rng.next() * size, 8 + rng.next() * 30, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}
const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

function facadeTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 128, 128);
  const rng = createRng(5);
  // 2 x 2 windows per tile (each tile is 64 x 48 world units)
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 2; j++) {
      const lit = rng.next() < 0.25;
      ctx.fillStyle = lit ? '#f3dc9a' : '#4d5d6e';
      ctx.fillRect(i * 64 + 14, j * 64 + 14, 36, 34);
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(i * 64 + 14, j * 64 + 14, 36, 6);
      ctx.fillStyle = '#c9c4bb';
      ctx.fillRect(i * 64 + 10, j * 64 + 48, 44, 5);
    }
  }
  return c;
}

/** Orders a ground triangle (x, z pairs) so that its face normal points up (+Y). */
function upTri(ax, az, bx, bz, cx, cz) {
  // (b - a) x (c - a), y component = dz1 * dx2 - dx1 * dz2
  const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
  return ny >= 0 ? [ax, az, bx, bz, cx, cz] : [ax, az, cx, cz, bx, bz];
}

/** Triangle fans of convex polygons on the ground (y = height) with world-space UVs. */
function fanGeometry(polys, height, uvScale) {
  const pos = [];
  const uv = [];
  for (const pts of polys) {
    const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const tri = upTri(cx, cy, a.x, a.y, b.x, b.y);
      for (let k = 0; k < 6; k += 2) {
        pos.push(tri[k], height, tri[k + 1]);
        uv.push(tri[k] / uvScale, tri[k + 1] / uvScale);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const n = new Float32Array(pos.length);
  for (let i = 1; i < n.length; i += 3) n[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  return g;
}

function quadAlong(x1, y1, x2, y2, halfW) {
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const nx = (-(y2 - y1) / len) * halfW;
  const ny = ((x2 - x1) / len) * halfW;
  return [x1 + nx, y1 + ny, x2 + nx, y2 + ny, x2 - nx, y2 - ny, x1 - nx, y1 - ny];
}

function flatQuads(quads, h) {
  const pos = [];
  for (const q of quads) {
    const [ax, ay, bx, by, cx, cy, dx, dy] = q;
    for (const tri of [upTri(ax, ay, bx, by, cx, cy), upTri(ax, ay, cx, cy, dx, dy)]) {
      for (let k = 0; k < 6; k += 2) pos.push(tri[k], h, tri[k + 1]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function wallGeometry(segments, height, stripeLen) {
  const pos = [];
  const uv = [];
  for (const s of segments) {
    const len = s.length();
    const u = len / stripeLen;
    pos.push(s.p1.x, 0, s.p1.y, s.p2.x, 0, s.p2.y, s.p2.x, height, s.p2.y, s.p1.x, 0, s.p1.y, s.p2.x, height, s.p2.y, s.p1.x, height, s.p1.y);
    uv.push(0, 0, u, 0, u, 1, 0, 0, u, 1, 0, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

function gantry(p, w) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.6, metalness: 0.3 });
  const half = w / 2 + 10;
  const post = new THREE.BoxGeometry(6, 70, 6);
  post.translate(0, 35, 0);
  const beam = new THREE.BoxGeometry(half * 2 + 6, 10, 6);
  beam.translate(0, 70, 0);
  const banner = new THREE.Mesh(new THREE.BoxGeometry(half * 1.2, 14, 2), new THREE.MeshStandardMaterial({ color: 0xd8342c, roughness: 0.5 }));
  banner.position.set(0, 58, 0);
  const l = new THREE.Mesh(post, mat);
  l.position.x = -half;
  const r = new THREE.Mesh(post, mat);
  r.position.x = half;
  g.add(l, r, new THREE.Mesh(beam, mat), banner);
  g.position.set(p.x, 0, p.y);
  g.rotation.y = Math.atan2(-p.tx, -p.ty);
  g.traverse((o) => (o.castShadow = true));
  return g;
}

/** Procedural low-poly car: body, cabin, wheels, lights; front faces -Z. */
export function makeCarModel(color, ghost = false) {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.4 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1f26, roughness: 0.3, metalness: 0.2 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x24313f, roughness: 0.1, metalness: 0.6 });
  const W = CAR.width;
  const L = CAR.length;
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, 9, L), paint);
  body.position.y = 9;
  const nose = new THREE.Mesh(new THREE.BoxGeometry(W - 2, 5, 12), paint);
  nose.position.set(0, 13, -L / 2 + 8);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(W - 5, 9, L * 0.42), glass);
  cabin.position.set(0, 18, 3);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(W - 7, 2, L * 0.34), paint);
  roof.position.set(0, 23, 4);
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(W, 2, 5), dark);
  spoiler.position.set(0, 18, L / 2 - 3);
  g.add(body, nose, cabin, roof, spoiler);
  const wheelGeo = new THREE.CylinderGeometry(6, 6, 5, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheels = [];
  const front = [];
  for (const [x, z] of [[-W / 2, -L / 2 + 11], [W / 2, -L / 2 + 11], [-W / 2, L / 2 - 11], [W / 2, L / 2 - 11]]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 6, z);
    const wheel = new THREE.Mesh(wheelGeo, dark);
    pivot.add(wheel);
    g.add(pivot);
    wheels.push(wheel);
    if (z < 0) front.push(pivot);
  }
  const head = new THREE.MeshStandardMaterial({ color: 0xfff6d0, emissive: 0xfff2c0, emissiveIntensity: 1.2 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1a1a, emissiveIntensity: 0.6 });
  for (const x of [-W / 2 + 5, W / 2 - 5]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 1), head);
    h.position.set(x, 11, -L / 2 - 0.5);
    const t = new THREE.Mesh(new THREE.BoxGeometry(7, 3, 1), tail);
    t.position.set(x, 11, L / 2 + 0.5);
    g.add(h, t);
  }
  const flame = new THREE.Mesh(new THREE.ConeGeometry(4, 22, 10), new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true, opacity: 0.85 }));
  flame.rotation.x = -Math.PI / 2;
  flame.position.set(0, 9, L / 2 + 12);
  flame.visible = false;
  const shield = new THREE.Mesh(new THREE.SphereGeometry(36, 20, 14), new THREE.MeshBasicMaterial({ color: 0x7cc8ff, transparent: true, opacity: 0.22, depthWrite: false }));
  shield.position.y = 12;
  shield.scale.set(0.9, 0.6, 1.1);
  shield.visible = false;
  g.add(flame, shield);
  g.userData = { wheels, front, flame, shield, brake: { material: tail }, fade: 1 };
  if (ghost) g.userData.fade = 0;
  return g;
}
