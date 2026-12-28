// Copies the browser builds of HGRC's two runtime libraries into vendor/ and downloads the
// MediaPipe hand-landmarker model, so the game can be served as static files and played offline.
// Since D-009 it also copies the three.js add-ons the 3D effects use (with their bare 'three'
// import rewritten, because the page's CSP blocks import maps) and fetches the pinned CC0 art
// (sky photos and textures from Poly Haven) into vendor/assets/. The art is optional: a failed
// file is a warning, the manifest is then not written, and the game uses its code-made look.
// HGRC_SKIP_ART=1 skips the art.
//
//   npm install          # fetches three + @mediapipe/tasks-vision into node_modules
//   npm run vendor       # this script
//
// vendor/ is generated (see .gitignore); re-run after upgrading either package.
import { mkdirSync, copyFileSync, existsSync, readFileSync, writeFileSync, statSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ADDONS, addonClosure, rewriteThreeImport, ART, MANIFEST } from './vendorLib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const nm = join(root, 'node_modules');
const out = join(root, 'vendor');

// Pinned model: MediaPipe Hand Landmarker (full), float16, version 1.
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const MODEL_SHA256 = process.env.HGRC_MODEL_SHA256 || 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1';

const copies = [
  ['three/build/three.module.js', 'three/three.module.js'],
  ['three/build/three.core.js', 'three/three.core.js'],
  ['three/LICENSE', 'three/LICENSE'],
  ['@mediapipe/tasks-vision/vision_bundle.mjs', 'mediapipe/vision_bundle.mjs'],
  ['@mediapipe/tasks-vision/wasm/vision_wasm_internal.js', 'mediapipe/wasm/vision_wasm_internal.js'],
  ['@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm', 'mediapipe/wasm/vision_wasm_internal.wasm'],
  ['@mediapipe/tasks-vision/LICENSE', 'mediapipe/LICENSE'],
  ['@mediapipe/tasks-vision/NOTICE', 'mediapipe/NOTICE'],
];

for (const [from, to] of copies) {
  const src = join(nm, from);
  if (!existsSync(src)) {
    console.error(`Missing ${src}. Run "npm install" first.`);
    process.exit(1);
  }
  const dst = join(out, to);
  mkdirSync(dirname(dst), { recursive: true });
  copyFileSync(src, dst);
  console.log(`copied ${to} (${statSync(dst).size} bytes)`);
}

// three.js add-ons: vendor/three/addons/<path>, importing vendor/three/three.module.js relatively
const jsm = join(nm, 'three/examples/jsm');
const addonFiles = addonClosure((rel) => readFileSync(join(jsm, rel), 'utf8'), ADDONS);
for (const rel of addonFiles) {
  const threeRel = '../'.repeat(rel.split('/').length) + 'three.module.js';
  const dst = join(out, 'three/addons', rel);
  mkdirSync(dirname(dst), { recursive: true });
  writeFileSync(dst, rewriteThreeImport(readFileSync(join(jsm, rel), 'utf8'), threeRel));
}
console.log(`addons: ${addonFiles.length} files`);

const versions = {
  three: JSON.parse(readFileSync(join(nm, 'three/package.json'), 'utf8')).version,
  '@mediapipe/tasks-vision': JSON.parse(readFileSync(join(nm, '@mediapipe/tasks-vision/package.json'), 'utf8')).version,
  handLandmarkerModel: MODEL_URL,
};

const modelPath = join(out, 'mediapipe/hand_landmarker.task');
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
if (existsSync(modelPath) && sha256(readFileSync(modelPath)) === MODEL_SHA256) {
  console.log('model already present and verified');
} else {
  console.log(`downloading ${MODEL_URL}`);
  const res = await fetch(MODEL_URL);
  if (!res.ok) {
    console.error(`Model download failed: HTTP ${res.status}`);
    process.exit(1);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const got = sha256(buf);
  if (got !== MODEL_SHA256) {
    console.error(`Model checksum mismatch.\n  expected ${MODEL_SHA256}\n  got      ${got}\nSet HGRC_MODEL_SHA256 only if you have verified the new file.`);
    process.exit(1);
  }
  mkdirSync(dirname(modelPath), { recursive: true });
  writeFileSync(modelPath, buf);
  console.log(`model saved (${buf.length} bytes, sha256 ${got})`);
}
// CC0 art (D-009): each file pinned by SHA-256; kept if already present and verified
const assets = join(out, 'assets');
const manifestPath = join(assets, 'manifest.json');
let artOk = 0;
if (process.env.HGRC_SKIP_ART === '1') console.log('art skipped (HGRC_SKIP_ART=1)');
else {
  mkdirSync(assets, { recursive: true });
  for (const a of ART) {
    const p = join(assets, a.file);
    try {
      if (existsSync(p) && sha256(readFileSync(p)) === a.sha256) {
        console.log(`art ${a.file} verified (already present)`);
        artOk++;
        continue;
      }
      const res = await fetch(a.url);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const buf = Buffer.from(await res.arrayBuffer());
      const got = sha256(buf);
      if (got !== a.sha256) throw new Error(`checksum mismatch (got ${got})`);
      writeFileSync(p, buf);
      console.log(`art ${a.file} verified (downloaded, ${buf.length} bytes)`);
      artOk++;
    } catch (e) {
      console.warn(`warning: art ${a.file} failed: ${e.message}`);
    }
  }
}
if (artOk === ART.length) {
  writeFileSync(manifestPath, JSON.stringify(MANIFEST, null, 2) + '\n');
  console.log('manifest written');
} else {
  rmSync(manifestPath, { force: true }); // without every file, the game keeps its code-made look
  if (process.env.HGRC_SKIP_ART !== '1') console.warn(`warning: ${ART.length - artOk} art file(s) missing: manifest not written; the 3D view uses its code-made look`);
}
writeFileSync(join(out, 'VERSIONS.json'), JSON.stringify({ ...versions, modelSha256: MODEL_SHA256, addons: addonFiles.length, art: artOk === ART.length ? ART.length : 0 }, null, 2) + '\n');
console.log('vendor/ ready');
