// Loads the CC0 art that `npm run vendor` puts in vendor/assets/ (D-009): one sky photo (HDR) and
// the photo materials listed in manifest.json. Everything comes from this server. If any file
// fails, the whole set is dropped (null) and the 3D view keeps its code-made look: never half a
// photo scene. Loaded sets are cached per sky for the page's lifetime, so the menu can preload
// them and every race reuses them; View3D never disposes these textures.
import * as THREE from '../../vendor/three/three.module.js';

const BASE = new URL('../../vendor/assets/', import.meta.url);
const SAFE_NAME = /^[a-z0-9_-]+\.(hdr|jpg)$/; // manifest entries are plain file names in vendor/assets/

/** @type {Map<string, Promise<object|null>>} sky name -> loaded art (or null) */
const cache = new Map();
let manifestPromise = null;

function manifest() {
  manifestPromise ??= fetch(new URL('manifest.json', BASE)).then((r) => {
    if (!r.ok) throw new Error(`manifest.json: HTTP ${r.status}`);
    return r.json();
  });
  return manifestPromise;
}

/** True when vendor/assets/manifest.json is there, i.e. `npm run vendor` verified every art file. */
export async function artAvailable() {
  try {
    await manifest();
    return true;
  } catch {
    manifestPromise = null; // try again next time (for example after `npm run vendor`)
    return false;
  }
}

const fileUrl = (name) => {
  if (typeof name !== 'string' || !SAFE_NAME.test(name)) throw new Error(`bad file name in manifest: ${String(name).slice(0, 40)}`);
  return new URL(name, BASE).href;
};

async function loadSet(sky) {
  const m = await manifest();
  if (m.version !== 1) throw new Error(`manifest version ${m.version}`);
  const { HDRLoader } = await import('../../vendor/three/addons/loaders/HDRLoader.js');
  const loader = new THREE.TextureLoader();
  const image = async (name, color) => {
    const t = await loader.loadAsync(fileUrl(name)).catch(() => {
      throw new Error(name + ' did not load');
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8; // three.js caps this at what the GPU allows
    return t;
  };
  const skyFile = m.skies?.[sky];
  const skyTexture = new HDRLoader().loadAsync(fileUrl(skyFile)).then(
    (t) => {
      t.mapping = THREE.EquirectangularReflectionMapping;
      return t;
    },
    () => {
      throw new Error(skyFile + ' did not load');
    },
  );
  const materials = Object.entries(m.materials || {}).map(async ([name, d]) => {
    const [map, normalMap, roughnessMap] = await Promise.all([image(d.map, true), image(d.normal, false), image(d.rough, false)]);
    if (!(d.metres > 0)) throw new Error(`material ${name}: no size`);
    return [name, { map, normalMap, roughnessMap, metres: d.metres }];
  });
  const [skyTex, ...mats] = await Promise.all([skyTexture, ...materials]);
  return { sky: skyTex, materials: Object.fromEntries(mats) };
}

/**
 * The art for one sky ('day' or 'sunset'), or null if anything is missing.
 * @returns {Promise<{ sky: THREE.DataTexture, materials: Object<string, { map, normalMap, roughnessMap, metres: number }> } | null>}
 */
export function loadArt({ sky = 'day' } = {}) {
  const key = sky === 'sunset' ? 'sunset' : 'day';
  if (!cache.has(key)) {
    cache.set(
      key,
      loadSet(key).catch((e) => {
        console.warn('HGRC art missing: ' + (e?.message || e) + '. Using the code-made look.');
        return null;
      }),
    );
  }
  return cache.get(key);
}
