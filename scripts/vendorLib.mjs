// Pure helpers and pinned lists for scripts/vendor.mjs (unit-tested in tests/vendor.test.mjs).
// D-009 visual overhaul: the three.js add-ons the effects need, and the CC0 art from Poly Haven.

/** three.js add-ons used by the 3D view (paths relative to three/examples/jsm). */
export const ADDONS = [
  'loaders/HDRLoader.js',
  'postprocessing/EffectComposer.js',
  'postprocessing/RenderPass.js',
  'postprocessing/UnrealBloomPass.js',
  'postprocessing/OutputPass.js',
  'postprocessing/SMAAPass.js',
  'postprocessing/FXAAPass.js',
  'postprocessing/ShaderPass.js',
];

/** The './x.js' and '../y/z.js' specifiers that a module imports or re-exports from. */
export function relativeImports(code) {
  return [...code.matchAll(/from\s*['"](\.\.?\/[^'"]+)['"]/g)].map((m) => m[1]);
}

/**
 * Replaces the bare `from 'three'` (single or double quotes) with a relative path, because the
 * page's Content-Security-Policy blocks the inline import map a bare specifier would need.
 */
export function rewriteThreeImport(code, threeRel) {
  return code.replace(/(from\s*)(['"])three\2/g, (_, from, q) => `${from}${q}${threeRel}${q}`);
}

/** POSIX-style join of a module's folder and a relative specifier ('a/b.js' + '../c/d.js' = 'c/d.js'). */
function resolveRel(fromFile, spec) {
  const parts = fromFile.split('/').slice(0, -1);
  for (const p of spec.split('/')) {
    if (p === '..') parts.pop();
    else if (p !== '.') parts.push(p);
  }
  return parts.join('/');
}

/** Every add-on file reachable from `entries` through relative imports, sorted. */
export function addonClosure(readFile, entries) {
  const seen = new Set();
  const todo = [...entries];
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    for (const spec of relativeImports(readFile(f))) todo.push(resolveRel(f, spec));
  }
  return [...seen].sort();
}

const PH = 'https://dl.polyhaven.org/file/ph-assets';
const tex = (name, slug, map, bytes, sha256, author) => ({
  file: `${name}-${map}-1k.jpg`,
  url: `${PH}/Textures/jpg/1k/${slug}/${slug}_${map}_1k.jpg`,
  page: `https://polyhaven.com/a/${slug}`,
  bytes,
  sha256,
  author,
});

/**
 * The pinned art: Poly Haven, CC0 1.0 (licence confirmed on each asset page on 2026-12-27).
 * Downloaded once on 2026-12-27; sizes and SHA-256 from that download. docs/provenance.md lists them.
 */
export const ART = [
  { file: 'sky-day-2k.hdr', url: `${PH}/HDRIs/hdr/2k/kloofendal_48d_partly_cloudy_puresky_2k.hdr`, page: 'https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky', bytes: 5451493, sha256: '5244534e9cf5b606f2ff513aa00ddb161b0a4826ffd88a0d3bd03ac29247d198', author: 'Greg Zaal; sky edits Jarod Guest' },
  { file: 'sky-sunset-2k.hdr', url: `${PH}/HDRIs/hdr/2k/belfast_sunset_puresky_2k.hdr`, page: 'https://polyhaven.com/a/belfast_sunset_puresky', bytes: 4563204, sha256: '273003109ca1cfb798ce6b96e09ac8440f763d0ef0c376bbe77492613540b4a3', author: 'Dimitrios Savva (photography), Greg Zaal (processing); sky edits Jarod Guest' },
  tex('asphalt', 'asphalt_02', 'diff', 731707, '1aa5ce99f58a625c71d48cfc3e68b65ca85ccb00f39e045c0a928608a0ea25ed', 'Rob Tuytel'),
  tex('asphalt', 'asphalt_02', 'nor_gl', 1240122, '42a1c381b53204e83a982db2864479a30bc127bbdeebb1006f8ee51bff099df3', 'Rob Tuytel'),
  tex('asphalt', 'asphalt_02', 'rough', 544032, '70ba3edc65525eb4dc366cf010ca7ae0bd34e0251ff0225c2dad627a873d0712', 'Rob Tuytel'),
  tex('grass', 'sparse_grass', 'diff', 955945, 'ae94f2b34597b9108eefd88217f55eccaec6d6b382e858a478ee92df90e66617', 'Amal Kumar'),
  tex('grass', 'sparse_grass', 'nor_gl', 1440314, '1c840a24807346ddaaf94a5057aee4078fcec3a4cd84bfe45da7d3b480ef460b', 'Amal Kumar'),
  tex('grass', 'sparse_grass', 'rough', 463340, '9ebe6d03a9551c17d1802835c92c1442acb8f5d38d4874ee8c37770f11c4bed1', 'Amal Kumar'),
  tex('pavement', 'concrete_pavement', 'diff', 926197, '70d3ff969a7421c7ae057b5d16386d11f5e59c6740db643352e1039413f419c4', 'Charlotte Baglioni'),
  tex('pavement', 'concrete_pavement', 'nor_gl', 1184345, 'a5009e409ff0f7b2d19e1316fe5e2b2b4f28e4a6b79990a664be69d4e8a0e690', 'Charlotte Baglioni'),
  tex('pavement', 'concrete_pavement', 'rough', 475799, '99f81099af07b009134b6a81bf0f95ab16da09c57156cc2ed534975664a68533', 'Charlotte Baglioni'),
  tex('plaster', 'painted_plaster_wall', 'diff', 686726, '440310f05af089f2c93353167573403cbc3f805948203237b5d26431eeb9e19c', 'Amal Kumar'),
  tex('plaster', 'painted_plaster_wall', 'nor_gl', 900461, '8eb01647d126eb5341e2c325821ad48c8ca11349dbef53447c95422c5d91cc9d', 'Amal Kumar'),
  tex('plaster', 'painted_plaster_wall', 'rough', 354762, 'e0564c297b22ab1cf4ef02a82157b84ce3b92eb4fd49d9c64b7256a8b300af82', 'Amal Kumar'),
  tex('brick', 'red_brick_03', 'diff', 694500, '9c58254c099b2d211478f50a427fcdde622af24249ff2e94da41fb836f8c857f', 'Rob Tuytel'),
  tex('brick', 'red_brick_03', 'nor_gl', 955430, '9bfd45e24720d851017c1e1678b70219c72239b2ac6b25e11d57d458bdab8503', 'Rob Tuytel'),
  tex('brick', 'red_brick_03', 'rough', 286623, 'cd865623c1422926848024e877103e9dfe857b2ca8221fce49264b74c9ff48b1', 'Rob Tuytel'),
  tex('roof', 'roof_tiles', 'diff', 1105673, '1b30c1f0a9d3f761afb1354d95b36990fc670fac5f811889af8cb2ab682c8e66', 'Stephan Seeliger'),
  tex('roof', 'roof_tiles', 'nor_gl', 883229, '1eb4e911e3d1b38c7c3b06bdecb6fde5f9646dca5498caf67ffa651cb6cb8d8c', 'Stephan Seeliger'),
  tex('roof', 'roof_tiles', 'rough', 919232, 'b4e832d544fb663728128fe178919d1c9be4d937236d8e8d3f7669a8b896e86c', 'Stephan Seeliger'),
];

// `metres` is the real-world width of one texture tile, as each asset page states it ("3m wide").
const mat = (name, metres) => ({ map: `${name}-diff-1k.jpg`, normal: `${name}-nor_gl-1k.jpg`, rough: `${name}-rough-1k.jpg`, metres });

/** Written to vendor/assets/manifest.json only when every art file is present and verified. */
export const MANIFEST = {
  version: 1,
  skies: { day: 'sky-day-2k.hdr', sunset: 'sky-sunset-2k.hdr' },
  materials: {
    asphalt: mat('asphalt', 3),
    grass: mat('grass', 2),
    pavement: mat('pavement', 1.8),
    plaster: mat('plaster', 2),
    brick: mat('brick', 1),
    roof: mat('roof', 2),
  },
};
