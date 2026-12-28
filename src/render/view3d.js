// three.js renderer: chase camera, lit 3D scene, quality levels and split-screen viewports.
// World (x, y) maps to three.js (x, 0, y); a car's heading angle is its rotation about the Y axis.
// With the CC0 art from art.js (D-009) and quality above Low, the sky photo lights the scene and
// the road is photo asphalt; without it, everything is code-made (procedural textures).
// The view only reads the race: it never writes to race state.
import * as THREE from '../../vendor/three/three.module.js';
import { buildScenery } from './scenery.js';
import { makeCarModel, carStyleFor } from './cars.js';
import { upTri, rayClearance } from './sceneryGeometry.js';
import { stepSettings } from './autoQuality.js';
import { createEffects } from './effects.js';
import { createExtras } from './fx.js';
import { CAR } from '../sim/car.js';

const MEDIUM = { label: 'Medium', pixelRatio: 1.25, shadows: 1024, antialias: true, fogFar: 6000, treeLimit: 1500 };
export const QUALITY = Object.freeze({
  low: { label: 'Low', pixelRatio: 0.75, shadows: 0, antialias: false, fogFar: 3500, treeLimit: 250 },
  medium: MEDIUM,
  high: { label: 'High', pixelRatio: 2, shadows: 2048, antialias: true, fogFar: 9000, treeLimit: 5000 },
  // Auto starts as Medium; the session lowers it step by step with applyStep (autoQuality.js)
  auto: { ...MEDIUM, label: 'Auto' },
});

/**
 * A unit vector towards the sun: the azimuth in three.js's equirectangular convention (x = cos,
 * z = sin) and the elevation above the horizon, both in degrees.
 */
function sunAt(azimuth, elevation) {
  const a = (azimuth * Math.PI) / 180;
  const e = (elevation * Math.PI) / 180;
  return new THREE.Vector3(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a));
}

/**
 * How each sky photo is matched: the fog (its horizon colour), the sun light and where it comes
 * from, the exposure, the headlights and whether the lit windows show (plan Task 16). The sun
 * comes from where each photo's sun is (measured: day azimuth 34.3 deg, 47.9 deg up; sunset
 * 36.8 deg, 2.6 deg up), but the sunset one is raised to 12 deg so the shadows stay on the screen.
 * The sunset photo is far brighter than the day one (about 5x at the horizon, measured), so its
 * background (sky) and its light (env) are dimmed and the horizon colour is the photo's own at
 * that dimming. Without the photo the day look is used.
 */
const SKY_LOOK = Object.freeze({
  day: { horizon: 0xc3d5e4, sky: 1, env: 1, sun: 0xfff3dd, sunIntensity: 1.8, sunDir: sunAt(34.3, 47.9), exposure: 1.05, headlights: 1.2, litWindows: false },
  sunset: { horizon: 0xf4c292, sky: 0.2, env: 0.4, sun: 0xffb070, sunIntensity: 1.8 * 0.7, sunDir: sunAt(36.8, 12), exposure: 0.9, headlights: 3, litWindows: true },
});
const SUN_DIST = 1400; // how far the sun light sits from what it lights

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    // release the probe's context at once: browsers keep about 16 alive, and the menu probes often
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

export class View3D {
  /**
   * @param o.art      the loaded art from art.js, or null for the code-made look
   * @param o.sky      'day' | 'sunset' (which sky photo the art holds)
   * @param o.speedFx  speed effects on (used by the effects, plan Task 15)
   */
  constructor(canvas, { world, track }, { quality = 'medium', ar = false, art = null, sky = 'day', speedFx = true } = {}) {
    this.kind = '3d';
    this.canvas = canvas;
    this.world = world;
    this.track = track;
    this.quality = QUALITY[quality] ? quality : 'medium';
    this.q = QUALITY[this.quality];
    this.ar = ar;
    this.sky = sky === 'sunset' ? 'sunset' : 'day';
    this.speedFx = speedFx;
    // Auto quality's ladder step (applyStep): 0 = everything the level has
    this.step = 0;
    this.pixelScale = 1;
    this.stepFx = { speedFx: true, bloom: true }; // read by the effects (plan Task 15)
    // photo art only above Low, and never in mirror AR (transparent, no sky): the art belongs to
    // art.js's cache and is never disposed here
    this.art = art && this.quality !== 'low' && !ar ? art : null;
    this.artLoaded = !!this.art;
    this.look = SKY_LOOK[this.art ? this.sky : 'day'];
    // effects (plan Task 15) above Low and outside AR (AR keeps its transparent background); with
    // them the canvas only receives the finished picture, so its own multisampling would be wasted
    const effectsOn = this.quality !== 'low' && !ar;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.q.antialias && !effectsOn, alpha: ar, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.look.exposure;
    if (this.q.shadows) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoftShadowMap was removed in three.js 0.18x
    }
    if (ar) this.renderer.setClearColor(0x000000, 0);
    // renderer.info counts the whole frame (every view, the shadow map and the effects), not only the
    // last render call: render() resets it once per frame
    this.renderer.info.autoReset = false;
    this.effects = effectsOn ? createEffects(this.renderer, { bloom: true, speed: this.speedFx, aa: this.quality === 'high' ? 'smaa' : 'fxaa' }) : null;
    this.scene = new THREE.Scene();
    this.cams = new Map();
    this.carMeshes = new Map();
    this.disposables = [];
    this.#build();
    // skid marks and sparks on High only, not in mirror AR (plan Task 17)
    this.fx = this.quality === 'high' && !ar ? createExtras(this.scene) : null;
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
    const art = this.art;
    const look = this.look;
    const sky = new THREE.Color(0x9cc7ef);
    if (art) {
      // the sky photo lights everything (image-based lighting) and is the background
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envTarget = pmrem.fromEquirectangular(art.sky);
      pmrem.dispose();
      scene.environment = this.envTarget.texture;
      scene.background = art.sky;
      scene.backgroundIntensity = look.sky;
      scene.environmentIntensity = look.env;
      scene.fog = new THREE.Fog(look.horizon, this.q.fogFar * 0.35, this.q.fogFar);
    } else if (!this.ar) {
      scene.background = sky;
      scene.fog = new THREE.Fog(sky, this.q.fogFar * 0.35, this.q.fogFar);
    }
    // with the sky photo, the environment light dominates and the hemisphere light only fills in
    scene.add(new THREE.HemisphereLight(0xdbeaff, 0x4c6b3c, art ? 0.35 : 1.1));
    const sun = new THREE.DirectionalLight(art ? look.sun : 0xfff3dd, art ? look.sunIntensity : 2.2);
    sun.position.copy(look.sunDir).multiplyScalar(SUN_DIST);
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
    // ground, roads, pavements, kerbs, buildings and trees (scenery.js)
    this.scenery = buildScenery(scene, { world: this.world, track: this.track, bounds: b }, { q: this.q, art: this.art, ar: this.ar });
    if (look.litWindows && this.scenery.litWindows) this.scenery.litWindows.visible = true;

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

  /**
   * Compile every material before the first frame without freezing the page. Where the browser
   * compiles shaders in the background (KHR_parallel_shader_compile), this waits for that; otherwise
   * it returns at once and the first frame compiles them. The first frame on the owner's Intel
   * graphics took 1-2.7 s before this (plan Task 14). Ends early, without error, after dispose().
   * @param race   the race to be drawn (its cars get their models now)
   * @param view   the first view, { carId, orbit? }
   */
  async warmUp(race, view) {
    race.cars.forEach((c, index) => this.#carMesh(c, index));
    const car = race.byId.get(view.carId) || race.cars[0];
    // With the effects, the scene is drawn into a render target, and three.js picks other shader
    // variants there (no tone mapping, linear colour): compile those, not the ones for the canvas.
    const prev = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.effects ? this.effects.target() : null);
    this.renderer.compile(this.scene, this.#camera(view, car, 1, 0));
    this.renderer.setRenderTarget(prev);
    // the photo textures, one per task (25-65 ms each at Medium) instead of ~0.8 s in the first frame
    const textures = new Set();
    this.scene.traverse((o) => {
      for (const m of [].concat(o.material || [])) for (const t of Object.values(m)) if (t?.isTexture && !t.isRenderTargetTexture) textures.add(t);
    });
    for (const t of textures) {
      if (this.disposed) return;
      this.renderer.initTexture(t);
      await new Promise((r) => setTimeout(r, 0));
    }
    if (this.disposed || !this.renderer.getContext().getExtension('KHR_parallel_shader_compile')) return;
    const programs = this.renderer.info.programs || [];
    const end = performance.now() + 10000;
    while (!this.disposed && performance.now() < end && !programs.every((p) => p.isReady())) await new Promise((r) => setTimeout(r, 16));
  }

  /** The car's model, made on first sight; `index` is its place in race.cars (it picks the style). */
  #carMesh(car, index) {
    let m = this.carMeshes.get(car.id);
    if (m) return m;
    m = makeCarModel(car.color, { style: carStyleFor(index), ghost: car.kind === 'ghost', detail: this.quality === 'low' ? 'low' : 'full', headlights: this.look.headlights });
    m.traverse((o) => {
      if (o.isMesh) o.castShadow = !!this.q.shadows && car.kind !== 'ghost';
    });
    this.scene.add(m);
    this.carMeshes.set(car.id, m);
    return m;
  }

  /**
   * One step of Auto quality's ladder (autoQuality.js). Steps 1-4 apply at once: a lower resolution,
   * then speed effect and bloom off (the effects read stepFx), then shadows off. Step 5 (Low) swaps
   * every material, so it is not applied here: the session saves it for the next race.
   */
  applyStep(step) {
    const s = stepSettings(step);
    if (s.low) return;
    this.step = Math.max(0, Math.floor(step));
    this.pixelScale = s.pixelScale;
    this.stepFx = { speedFx: s.speedFx, bloom: s.bloom };
    this.effects?.setEnabled({ bloom: s.bloom, speed: this.speedFx && s.speedFx });
    if (!s.shadows && this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.enabled = false;
      this.sun.castShadow = false;
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
      // every lit material was compiled with shadows: make three.js rebuild them without
      this.scene.traverse((o) => {
        if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.needsUpdate = true;
      });
    }
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, this.q.pixelRatio) * this.pixelScale;
    this.renderer.setPixelRatio(dpr);
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const size = this.renderer.getSize(new THREE.Vector2());
    if (size.x !== w || size.y !== h) this.renderer.setSize(w, h, false);
    this.effects?.setSize(w, h, dpr);
  }

  render(race, views, alpha = 1, dt = 1 / 60) {
    this.renderer.info.reset();
    this.resize();
    const t = performance.now() / 1000;
    const slides = this.fx ? [] : null; // what the skid marks need from each car
    // cars
    race.cars.forEach((c, index) => {
      const m = this.#carMesh(c, index);
      const x = lerp(c.px ?? c.x, c.x, alpha);
      const y = lerp(c.py ?? c.y, c.y, alpha);
      const a = lerpAngle(c.pa ?? c.angle, c.angle, alpha);
      m.position.set(x, 0, y);
      m.rotation.y = a;
      if (slides && c.kind !== 'ghost') slides.push({ id: c.id, x, y, angle: a, steer: c.steer, speed: c.speed });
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
    });
    this.fx?.update(slides, dt);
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
    if (this.effects) {
      this.#renderEffects(race, views, alpha, dt);
      return;
    }
    r.setScissorTest(views.length > 1);
    for (const v of views) {
      const car = race.byId.get(v.carId) || race.cars[0];
      const cam = this.#camera(v, car, alpha, dt);
      cam.aspect = v.rect.w / Math.max(1, v.rect.h);
      cam.updateProjectionMatrix();
      const m = this.carMeshes.get(car.id);
      if (this.q.shadows && m) {
        this.sun.position.copy(m.position).addScaledVector(this.look.sunDir, SUN_DIST);
        this.sun.target.position.copy(m.position);
        this.sun.target.updateMatrixWorld();
      }
      const yb = H - v.rect.y - v.rect.h;
      r.setViewport(v.rect.x, yb, v.rect.w, v.rect.h);
      r.setScissor(v.rect.x, yb, v.rect.w, v.rect.h);
      r.render(this.scene, cam);
    }
  }

  // The same views through the effects (plan Task 15): bloom, the speed effect for one player, AA.
  #renderEffects(race, views, alpha, dt) {
    const list = views.map((v) => {
      const car = race.byId.get(v.carId) || race.cars[0];
      const camera = this.#camera(v, car, alpha, dt);
      camera.aspect = v.rect.w / Math.max(1, v.rect.h);
      camera.updateProjectionMatrix();
      const m = this.carMeshes.get(car.id);
      const before = this.q.shadows && m ? () => {
        this.sun.position.copy(m.position).addScaledVector(this.look.sunDir, SUN_DIST);
        this.sun.target.position.copy(m.position);
        this.sun.target.updateMatrixWorld();
      } : null;
      return { camera, rect: v.rect, before };
    });
    const speed = this.speedFx && this.stepFx.speedFx && views.length === 1;
    this.effects.setEnabled({ bloom: this.stepFx.bloom, speed });
    if (speed) {
      // the player's car: nothing below half speed, full at top speed, 1.5 times while boosting
      const car = race.byId.get(views[0].carId) || race.cars[0];
      const amount = Math.max(0, (Math.abs(car.speed) / CAR.maxSpeed - 0.5) * 2) * (car.boostT > 0 ? 1.5 : 1);
      this.effects.setSpeed(Math.min(1, amount));
    }
    this.effects.render(this.scene, list);
  }

  #camera(v, car, alpha, dt) {
    const key = v.orbit ? 'orbit' : v.carId;
    let st = this.cams.get(key);
    if (!st) {
      st = { cam: new THREE.PerspectiveCamera(62, 16 / 9, 2, 20000), pos: null, look: new THREE.Vector3() };
      this.cams.set(key, st);
    }
    const x = lerp(car.px ?? car.x, car.x, alpha);
    const y = lerp(car.py ?? car.y, car.y, alpha);
    if (v.orbit) return this.#orbit(st, car, x, y, dt, v.focus);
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

  // The menu scene's camera: circles the car at radius 260 and height 90, looking at it. When the
  // leader changes (or a new race puts the car back on the grid) the centre glides to the new car.
  // A building wall between the car and the camera (now, or a moment ahead on the circle) pulls the
  // camera in front of it, quickly in and slowly back out. focus {x, y} (0-1) places the car on screen.
  #orbit(st, car, x, y, dt, focus) {
    const at = new THREE.Vector3(x, 14, y);
    if (!st.pos) {
      st.pos = new THREE.Vector3();
      st.off = new THREE.Vector3();
    } else if (st.carId !== car.id || st.target.distanceTo(at) > 400) {
      st.off.copy(st.look).sub(at); // keep the centre where it was, then let the offset fade
    }
    st.carId = car.id;
    st.target = at;
    st.off.multiplyScalar(Math.exp(-dt * 2.5));
    st.look.copy(at).add(st.off);
    const angle = (performance.now() / 1000) * 0.12;
    this.footprints ??= (this.world?.buildings || []).map((b) => b.base);
    const clear = (a) => rayClearance(st.look.x, st.look.z, Math.cos(a), Math.sin(a), ORBIT_R, this.footprints);
    const c = Math.min(clear(angle), clear(angle + 0.25));
    const want = c >= ORBIT_R ? ORBIT_R : Math.max(110, c - 40);
    if (st.radius === undefined) st.radius = want;
    else st.radius += (want - st.radius) * (1 - Math.exp(-dt * (want < st.radius ? 8 : 1.5)));
    st.pos.set(st.look.x + Math.cos(angle) * st.radius, 90, st.look.z + Math.sin(angle) * st.radius);
    st.cam.position.copy(st.pos);
    st.cam.lookAt(st.look);
    st.cam.fov = 55;
    st.cam.setViewOffset(1, 1, 0.5 - (focus?.x ?? 0.5), 0.5 - (focus?.y ?? 0.5), 1, 1);
    return st.cam;
  }

  /** A race event from the session: on High a wall hit throws sparks from that car (plan Task 17). */
  onRaceEvent(e) {
    if (!this.fx || e.type !== 'hit') return;
    const m = this.carMeshes.get(e.id);
    if (m) this.fx.sparks.burst(m.position.x, m.position.z, e.strength);
  }

  dispose() {
    this.disposed = true; // ends a warmUp() in progress
    this.fx?.dispose();
    // the art's textures stay alive in art.js's cache (a later race uploads them again)
    this.envTarget?.dispose();
    this.scenery?.dispose();
    this.scene.background = null;
    this.scene.environment = null;
    this.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    });
    for (const t of this.disposables) t.dispose();
    this.effects?.dispose();
    this.renderer.dispose();
    // dispose() keeps the WebGL context; every race makes a new canvas, so release it explicitly
    this.renderer.forceContextLoss();
  }
}

const lerp = (a, b, t) => a + (b - a) * t;
const ORBIT_R = 260; // the menu scene's orbit radius
function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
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

