// Scenery for the 3D view (D-009, plan Task 11): ground, roads, pavements, kerbs, buildings, trees.
//
// With the photo art from art.js: photo grass with a large-scale tint that hides the repeat, photo
// asphalt, concrete pavements with a light kerbstone edge on maps with buildings, red-and-white
// kerbs on the inside of corners on circuits, plaster or brick walls with glass windows, tiled roofs
// and three tree-crown shapes. Without the art (Low, mirror AR, or files missing) it builds exactly
// the code-made look the 3D view had before, from canvas textures.
//
// World (x, y) is three.js (x, 0, y). Ground layers, bottom to top: grass 0, pavement 0.2,
// kerbstones 0.4, road 0.6, kerbs 0.8 (each with a stronger polygon offset than the one below).
import * as THREE from '../../vendor/three/three.module.js';
import { createRng } from '../core/rng.js';
import { Envelope } from '../geometry/envelope.js';
import { kerbSpans, windowGrid, upTri, valueNoise } from './sceneryGeometry.js';

const ROAD_Y = 0.6;
const PAVEMENT_Y = 0.2;
const KERBSTONE_Y = 0.4;
const KERB_Y = 0.8;
const PAVEMENT_EXTRA = 60; // the pavement reaches 30 units (3 m) past each road edge
const KERBSTONE_EXTRA = 6; // a 3-unit light kerbstone band along each road edge
const KERB_W = 14; // red-and-white corner kerb, on the road just inside its edge
const KERB_STRIPE = 20; // one red and one white block per 20 units (2 m)
const WINDOW_OUT = 0.6; // windows sit this far in front of their wall
const LIT_OUT = 0.9; // lit copies sit in front of the dark glass (plan Task 16 shows them)

const offset = (f) => ({ polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: f });

/**
 * Adds the scenery to `scene`.
 * @param {{ world, track, bounds: { minX, minY, maxX, maxY } }} map
 * @param {{ q: { shadows: number, treeLimit: number }, art?: object|null, ar?: boolean, rngSeed?: number }} o
 * @returns {{ litWindows: THREE.Mesh|null, dispose(): void }}
 */
export function buildScenery(scene, { world, track, bounds }, { q, art = null, ar = false, rngSeed = 7 } = {}) {
  const photo = art && !ar ? art : null;
  const shadows = !!q.shadows;
  const textures = []; // canvas textures made here; materials and geometry are freed by View3D
  const tex = (canvas, repeat = true) => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8; // three.js caps this at what the GPU allows
    textures.push(t);
    return t;
  };
  const photoMat = (m, extra = {}) => new THREE.MeshStandardMaterial({ map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, ...extra });

  if (!ar) scene.add(ground());
  scene.add(roads());
  if (photo && world.buildings.length) for (const m of pavements()) scene.add(m);
  if (photo && track.closed) {
    const k = kerbs();
    if (k) scene.add(k);
  }
  let litWindows = null;
  if (!ar) {
    litWindows = buildings();
    trees();
  }
  return {
    litWindows,
    dispose() {
      for (const t of textures) t.dispose();
    },
  };

  function ground() {
    const b = bounds;
    const size = Math.max(b.maxX - b.minX, b.maxY - b.minY) + 12000;
    const cx = (b.minX + b.maxX) / 2;
    const cz = (b.minY + b.maxY) / 2;
    let mesh;
    if (photo) {
      const m = photo.materials.grass;
      const seg = 80;
      const g = new THREE.PlaneGeometry(size, size, seg, seg);
      g.rotateX(-Math.PI / 2);
      // photo UVs in world units: one tile per `metres` (the shared texture's repeat stays 1)
      const k = size / (m.metres * 10);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * k, uv.getY(i) * k);
      // large-scale light and dark patches, multiplied into the photo through vertex colours
      const noise = valueNoise(createRng(rngSeed + 11).next);
      const pos = g.attributes.position;
      const col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i) + cx;
        const z = pos.getZ(i) + cz;
        const n = noise(x / 1800, z / 1800) * 0.65 + noise(x / 700 + 17, z / 700 + 31) * 0.35;
        // the photo is mostly brown soil with sparse blades: a strong green tint turns the soil
        // olive and the blades green; a little drier (yellower) where lighter
        const v = 0.8 + 0.3 * n;
        col[i * 3] = v * (0.5 + 0.12 * n);
        col[i * 3 + 1] = v * 1.25;
        col[i * 3 + 2] = v * 0.45;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      mesh = new THREE.Mesh(g, photoMat(m, { vertexColors: true }));
    } else {
      const g = new THREE.PlaneGeometry(size, size);
      g.rotateX(-Math.PI / 2);
      const grass = tex(noiseTexture(256, [58, 118, 62], 26, 11));
      grass.repeat.set(size / 600, size / 600);
      mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: grass, roughness: 1 }));
    }
    mesh.position.set(cx, 0, cz);
    mesh.receiveShadow = shadows;
    return mesh;
  }

  // every road piece is a convex "stadium" polygon -> triangle fan, world-space UVs, so overlapping
  // pieces at junctions look seamless
  function roads() {
    const polys = world.envelopes.map((e) => e.poly.points);
    let mesh;
    if (photo) {
      const a = photo.materials.asphalt;
      mesh = new THREE.Mesh(fanGeometry(polys, ROAD_Y, a.metres * 10), photoMat(a, { roughness: 1, ...offset(-1) }));
    } else {
      const asphalt = tex(noiseTexture(256, [92, 94, 98], 18, 7));
      mesh = new THREE.Mesh(fanGeometry(polys, ROAD_Y, 300), new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.92, ...offset(-1) }));
    }
    mesh.receiveShadow = shadows;
    return mesh;
  }

  // The same road pieces, wider, drawn just under the road: the parts that stick out are the
  // pavement and, nearer the road, a lighter kerbstone band. Layering avoids computing the union
  // outline of all the pieces, which junctions would make expensive.
  function pavements() {
    const { roadWidth, roadRoundness } = world.params;
    const p = photo.materials.pavement;
    const tile = p.metres * 10;
    const pieces = (extra) => world.graph.segments.map((s) => Envelope.polygonFor(s.p1, s.p2, roadWidth + extra, roadRoundness).points);
    const slab = new THREE.Mesh(fanGeometry(pieces(PAVEMENT_EXTRA), PAVEMENT_Y, tile), photoMat(p, offset(-0.25)));
    const stones = new THREE.Mesh(fanGeometry(pieces(KERBSTONE_EXTRA), KERBSTONE_Y, tile), photoMat(p, { color: new THREE.Color(1.35, 1.35, 1.3), ...offset(-0.5) }));
    slab.receiveShadow = stones.receiveShadow = shadows;
    return [slab, stones];
  }

  // red-and-white strips on the road, along the inside edge of each corner (kerbSpans)
  function kerbs() {
    const spans = kerbSpans(track.samples, track.closed);
    if (!spans.length) return null;
    const S = track.samples;
    const n = S.length;
    const half = track.width / 2;
    const at = (i) => S[((i % n) + n) % n];
    const pos = [];
    const uv = [];
    for (const sp of spans) {
      let prev = null;
      let dist = 0;
      for (let i = sp.from; i <= sp.to; i++) {
        const p = at(i);
        const a = at(i - 1);
        const b = at(i + 1);
        const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const nx = (-(b.y - a.y) / l) * sp.side; // towards the inside of the corner
        const ny = ((b.x - a.x) / l) * sp.side;
        const edge = { x: p.x + nx * half, y: p.y + ny * half };
        const inner = { x: p.x + nx * (half - KERB_W), y: p.y + ny * (half - KERB_W) };
        if (prev) {
          dist += Math.hypot(p.x - prev.p.x, p.y - prev.p.y);
          const u0 = prev.dist / KERB_STRIPE;
          const u1 = dist / KERB_STRIPE;
          upFacingTri(pos, uv, [prev.inner, u0, 0], [prev.edge, u0, 1], [edge, u1, 1], KERB_Y);
          upFacingTri(pos, uv, [prev.inner, u0, 0], [edge, u1, 1], [inner, u1, 0], KERB_Y);
        }
        prev = { p, edge, inner, dist };
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(upNormals(pos.length), 3));
    const stripes = document.createElement('canvas');
    stripes.width = 32;
    stripes.height = 4;
    const c = stripes.getContext('2d');
    c.fillStyle = '#efefef';
    c.fillRect(0, 0, 32, 4);
    c.fillStyle = '#c81e1e';
    c.fillRect(0, 0, 16, 4);
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex(stripes), roughness: 0.55, ...offset(-1.5) }));
    mesh.receiveShadow = shadows;
    return mesh;
  }

  function buildings() {
    if (!world.buildings.length) return null;
    const rng = createRng(rngSeed);
    if (!photo) {
      codeMadeBuildings(rng);
      return null;
    }
    const tints = [
      [1, 1, 1],
      [0.97, 0.93, 0.86],
      [0.9, 0.93, 0.98],
      [0.98, 0.87, 0.78],
      [0.88, 0.9, 0.92],
      [1, 0.95, 0.88],
    ];
    const walls = { plaster: { pos: [], uv: [], col: [] }, brick: { pos: [], uv: [], col: [] } };
    const glass = [];
    const lit = [];
    const roofPolys = [];
    for (const bl of world.buildings) {
      const pts = bl.base.points;
      const h = bl.height * 0.9;
      const kind = rng.next() < 0.35 ? 'brick' : 'plaster';
      const c = rng.pick(tints);
      const set = walls[kind];
      const tile = photo.materials[kind].metres * 10;
      const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
      const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
      let along = 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 1e-6) continue;
        const u0 = along / tile;
        const u1 = (along + len) / tile;
        const v = h / tile;
        set.pos.push(a.x, 0, a.y, b.x, 0, b.y, b.x, h, b.y, a.x, 0, a.y, b.x, h, b.y, a.x, h, a.y);
        set.uv.push(u0, 0, u1, 0, u1, v, u0, 0, u1, v, u0, v);
        for (let k = 0; k < 6; k++) set.col.push(...c);
        // windows, on the outside of the wall
        const dx = (b.x - a.x) / len;
        const dy = (b.y - a.y) / len;
        let nx = dy;
        let ny = -dx;
        if (((a.x + b.x) / 2 - cx) * nx + ((a.y + b.y) / 2 - cy) * ny < 0) {
          nx = -nx;
          ny = -ny;
        }
        for (const r of windowGrid(len, h)) {
          glass.push(windowQuad(a, dx, dy, nx, ny, r, WINDOW_OUT));
          if (rng.next() < 0.25) lit.push(windowQuad(a, dx, dy, nx, ny, r, LIT_OUT));
        }
        along += len;
      }
      roofPolys.push({ pts, h });
    }
    for (const kind of ['plaster', 'brick']) {
      const s = walls[kind];
      if (!s.pos.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(s.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(s.col, 3));
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, photoMat(photo.materials[kind], { vertexColors: true, side: THREE.DoubleSide }));
      mesh.castShadow = mesh.receiveShadow = shadows;
      scene.add(mesh);
    }
    // glass that mirrors the sky (a metal's reflection takes its base colour, so the colour is
    // light); about 1 in 4 windows also has a lit copy, hidden until night (plan Task 16)
    if (glass.length) {
      const mesh = new THREE.Mesh(quadsGeometry(glass), new THREE.MeshStandardMaterial({ color: 0x7d90a6, roughness: 0.05, metalness: 0.9, ...offset(-1) }));
      mesh.receiveShadow = shadows;
      scene.add(mesh);
    }
    let litMesh = null;
    if (lit.length) {
      litMesh = new THREE.Mesh(quadsGeometry(lit), new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffd9a0, emissiveIntensity: 1.4, roughness: 0.4, ...offset(-2) }));
      litMesh.visible = false;
      scene.add(litMesh);
    }
    // roofs: flat caps in the roof-tile photo, world-space UVs
    const rt = photo.materials.roof;
    const roofTile = rt.metres * 10;
    const rpos = [];
    const ruv = [];
    for (const { pts, h } of roofPolys) {
      const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
      const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        const tri = upTri(cx, cy, a.x, a.y, b.x, b.y);
        for (let k = 0; k < 6; k += 2) {
          rpos.push(tri[k], h, tri[k + 1]);
          ruv.push(tri[k] / roofTile, tri[k + 1] / roofTile);
        }
      }
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rpos, 3));
    rg.setAttribute('uv', new THREE.Float32BufferAttribute(ruv, 2));
    rg.computeVertexNormals();
    const roofs = new THREE.Mesh(rg, photoMat(rt, { side: THREE.DoubleSide }));
    roofs.castShadow = shadows;
    scene.add(roofs);
    return litMesh;
  }

  // the code-made buildings (window facade texture, six tints, flat grey roofs), as before D-009
  function codeMadeBuildings(rng) {
    const facade = tex(facadeTexture());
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
    for (const bl of world.buildings) {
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
    walls.castShadow = walls.receiveShadow = shadows;
    scene.add(walls);
    // roofs: flat caps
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
    roofs.castShadow = shadows;
    scene.add(roofs);
  }

  function trees() {
    const list = world.trees.slice(0, q.treeLimit);
    if (!list.length) return;
    const rng = createRng(3);
    const trunkGeo = new THREE.CylinderGeometry(4, 6, 40, 6);
    trunkGeo.translate(0, 20, 0);
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 1 }), list.length);
    // with the photo art, three crown shapes; without it, the one shape the code-made look had
    const shapes = photo ? [new THREE.IcosahedronGeometry(1, 1), coneCrown(), clusterCrown()] : [new THREE.IcosahedronGeometry(1, 1)];
    const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
    const placed = shapes.map(() => []);
    const m = new THREE.Matrix4();
    const rot = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    list.forEach((t, i) => {
      const k = 0.8 + rng.next() * 0.5;
      p.set(t.center.x, 0, t.center.y);
      s.set(k, k, k);
      rot.setFromAxisAngle(up, rng.next() * Math.PI * 2);
      m.compose(p, rot, s);
      trunks.setMatrixAt(i, m);
      const r = (t.size / 2) * 0.75 * k;
      p.set(t.center.x, 40 * k + r * 0.8, t.center.y);
      s.set(r, r * (1.1 + rng.next() * 0.4), r);
      m.compose(p, rot, s);
      const color = new THREE.Color().setHSL(0.27 + rng.next() * 0.08, 0.45 + rng.next() * 0.2, 0.25 + rng.next() * 0.12);
      if (photo) color.multiplyScalar(0.6); // the sky light is brighter than the code-made look's
      const shape = shapes.length > 1 ? Math.floor(rng.next() * shapes.length) : 0;
      if (shape === 1) color.multiplyScalar(0.8); // the cone's sloped sides catch more sky light
      placed[shape].push({ matrix: m.clone(), color });
    });
    trunks.castShadow = shadows;
    scene.add(trunks);
    shapes.forEach((geo, j) => {
      const items = placed[j];
      if (!items.length) {
        geo.dispose();
        return;
      }
      const crowns = new THREE.InstancedMesh(geo, crownMat, items.length);
      items.forEach((it, i) => {
        crowns.setMatrixAt(i, it.matrix);
        crowns.setColorAt(i, it.color);
      });
      crowns.castShadow = shadows;
      scene.add(crowns);
    });
  }
}

// ---- helpers ----

/** Pushes one ground triangle at height y, its face turned up, keeping each corner's UV. */
function upFacingTri(pos, uv, A, B, C, y) {
  const [a, au, av] = A;
  let [b, bu, bv] = B;
  let [c, cu, cv] = C;
  if ((b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y) < 0) [b, bu, bv, c, cu, cv] = [c, cu, cv, b, bu, bv];
  pos.push(a.x, y, a.y, b.x, y, b.y, c.x, y, c.y);
  uv.push(au, av, bu, bv, cu, cv);
}

const upNormals = (len) => {
  const n = new Float32Array(len);
  for (let i = 1; i < len; i += 3) n[i] = 1;
  return n;
};

/** One window rectangle (windowGrid units) on the wall from `a` along (dx, dy), pushed out along (nx, ny). */
function windowQuad(a, dx, dy, nx, ny, r, out) {
  const at = (u, v) => [a.x + dx * u + nx * out, v, a.y + dy * u + ny * out];
  return { corners: [at(r.u0, r.v0), at(r.u1, r.v0), at(r.u1, r.v1), at(r.u0, r.v1)], normal: [nx, 0, ny] };
}

/** Flat quads facing their `normal` (front side), as one geometry. */
function quadsGeometry(quads) {
  const pos = [];
  const nrm = [];
  for (const { corners: [p0, p1, p2, p3], normal } of quads) {
    // face normal of (p0, p1, p2) = (p1 - p0) x (p2 - p0); flip the winding if it faces inwards
    const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    const f = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const order = f[0] * normal[0] + f[1] * normal[1] + f[2] * normal[2] >= 0 ? [p0, p1, p2, p0, p2, p3] : [p0, p2, p1, p0, p3, p2];
    for (const v of order) {
      pos.push(...v);
      nrm.push(...normal);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return g;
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
  g.setAttribute('normal', new THREE.BufferAttribute(upNormals(pos.length), 3));
  return g;
}

/** A stretched cone (a conifer), centred like the round crown. */
function coneCrown() {
  const g = new THREE.ConeGeometry(1.05, 2.4, 8);
  g.translate(0, 0.3, 0);
  return g;
}

/** Two overlapping round blobs. */
function clusterCrown() {
  const a = new THREE.IcosahedronGeometry(0.78, 1).translate(-0.4, -0.1, 0.1);
  const b = new THREE.IcosahedronGeometry(0.68, 1).translate(0.45, 0.15, -0.1);
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal']) {
    const x = a.attributes[name].array;
    const y = b.attributes[name].array;
    const both = new Float32Array(x.length + y.length);
    both.set(x);
    both.set(y, x.length);
    g.setAttribute(name, new THREE.BufferAttribute(both, 3));
  }
  a.dispose();
  b.dispose();
  return g;
}

/** Seeded per-pixel noise around a base colour, plus a few larger soft patches (code-made look). */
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
  for (let k = 0; k < 40; k++) {
    ctx.fillStyle = `rgba(${rng.next() < 0.5 ? '0,0,0' : '255,255,255'},0.035)`;
    ctx.beginPath();
    ctx.arc(rng.next() * size, rng.next() * size, 8 + rng.next() * 30, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}
const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

/** White tile with 2 x 2 windows, about 1 in 4 lit (code-made look; each tile is 64 x 48 units). */
function facadeTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 128, 128);
  const rng = createRng(5);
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
