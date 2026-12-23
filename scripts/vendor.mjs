// Copies the browser builds of HGRC's two runtime libraries into vendor/ and downloads the
// MediaPipe hand-landmarker model, so the game can be served as static files and played offline.
//
//   npm install          # fetches three + @mediapipe/tasks-vision into node_modules
//   npm run vendor       # this script
//
// vendor/ is generated (see .gitignore); re-run after upgrading either package.
import { mkdirSync, copyFileSync, existsSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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
writeFileSync(join(out, 'VERSIONS.json'), JSON.stringify({ ...versions, modelSha256: MODEL_SHA256 }, null, 2) + '\n');
console.log('vendor/ ready');
