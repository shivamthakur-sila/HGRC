// What `npm run vendor` copies and downloads for the visual overhaul (D-009): the three.js
// add-ons with their bare 'three' import rewritten (the CSP blocks import maps), and the pinned
// CC0 art files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ADDONS, relativeImports, rewriteThreeImport, addonClosure, ART, MANIFEST } from '../scripts/vendorLib.mjs';

const jsm = new URL('../node_modules/three/examples/jsm/', import.meta.url);
const read = (rel) => readFileSync(new URL(rel, jsm), 'utf8');

test('rewriteThreeImport only touches the bare three import', () => {
  assert.equal(rewriteThreeImport(`import { A } from 'three';\nimport { B } from './B.js';`, '../../three.module.js'), `import { A } from '../../three.module.js';\nimport { B } from './B.js';`);
  assert.equal(rewriteThreeImport(`} from "three";`, '../x.js'), `} from "../x.js";`);
  assert.equal(rewriteThreeImport(`from 'three/addons/x.js'`, '../x.js'), `from 'three/addons/x.js'`);
});

test('relativeImports lists ./ and ../ specifiers only', () => {
  assert.deepEqual(relativeImports(`import { A } from './a.js';\nimport { B } from "../b/c.js";\nimport { T } from 'three';\nexport { D } from './d.js';`), ['./a.js', '../b/c.js', './d.js']);
});

test('the add-on closure is complete and imports nothing but three and relative files', () => {
  const files = addonClosure(read, ADDONS);
  for (const f of ['shaders/CopyShader.js', 'shaders/LuminosityHighPassShader.js', 'shaders/OutputShader.js', 'shaders/SMAAShader.js', 'shaders/FXAAShader.js', 'postprocessing/Pass.js', 'postprocessing/MaskPass.js']) assert.ok(files.includes(f), f);
  for (const f of files) {
    // comments left out: three's doc comments show "@three_import import { X } from 'three/addons/…'"
    const code = read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const bare = [...code.matchAll(/from\s+['"]([^'".][^'"]*)['"]/g)].map((m) => m[1]).filter((s) => s !== 'three');
    assert.deepEqual(bare, [], f);
  }
});

test('every art file is pinned, CC0 and within the 40 MB budget', () => {
  assert.ok(ART.length >= 14);
  for (const a of ART) {
    assert.match(a.sha256, /^[0-9a-f]{64}$/, a.file);
    assert.match(a.url, /^https:\/\/dl\.polyhaven\.org\//, a.file);
    assert.ok(a.page && a.bytes > 0, a.file);
  }
  assert.ok(ART.reduce((s, a) => s + a.bytes, 0) <= 40 * 1024 * 1024);
});

test('the manifest names only pinned files', () => {
  const pinned = new Set(ART.map((a) => a.file));
  assert.equal(MANIFEST.version, 1);
  for (const f of Object.values(MANIFEST.skies)) assert.ok(pinned.has(f), f);
  for (const [name, m] of Object.entries(MANIFEST.materials)) {
    for (const k of ['map', 'normal', 'rough']) assert.ok(pinned.has(m[k]), `${name}.${k}`);
    assert.ok(m.metres > 0, name);
  }
  assert.deepEqual(Object.keys(MANIFEST.materials).sort(), ['asphalt', 'brick', 'grass', 'pavement', 'plaster', 'roof']);
});
