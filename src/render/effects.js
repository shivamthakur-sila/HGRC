// Post-processing for the 3D view (D-009, plan Task 15): bloom, a speed effect and anti-aliasing.
// Every player view is drawn into one render target, then the passes run over the whole canvas:
//   views (scissored) -> bloom -> speed -> output (tone mapping + sRGB) -> FXAA or SMAA.
// The scene is drawn into a render target, where three.js applies no tone mapping; OutputPass then
// applies the renderer's own (ACES) once, so the renderer keeps its toneMapping setting.
import * as THREE from '../../vendor/three/three.module.js';
import { EffectComposer } from '../../vendor/three/addons/postprocessing/EffectComposer.js';
import { Pass } from '../../vendor/three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from '../../vendor/three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from '../../vendor/three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from '../../vendor/three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from '../../vendor/three/addons/postprocessing/FXAAPass.js';
import { SMAAPass } from '../../vendor/three/addons/postprocessing/SMAAPass.js';

const BLOOM = { strength: 0.35, radius: 0.4, threshold: 0.85 };

/** Draws each view into its own rectangle of the read buffer (CSS pixels scaled to the target). */
class MultiViewRenderPass extends Pass {
  constructor() {
    super();
    this.needsSwap = false;
    this.scene = null;
    this.views = [];
    this.cssW = 1;
    this.cssH = 1;
  }

  render(renderer, writeBuffer, readBuffer) {
    const rt = readBuffer;
    const sx = rt.width / this.cssW;
    const sy = rt.height / this.cssH;
    rt.scissorTest = this.views.length > 1;
    for (const v of this.views) {
      v.before?.();
      const x = Math.round(v.rect.x * sx);
      const y = Math.round((this.cssH - v.rect.y - v.rect.h) * sy);
      const w = Math.round(v.rect.w * sx);
      const h = Math.round(v.rect.h * sy);
      rt.viewport.set(x, y, w, h);
      rt.scissor.set(x, y, w, h);
      renderer.setRenderTarget(rt); // applies the target's viewport and scissor
      renderer.render(this.scene, v.camera); // autoClear: clears this view's rectangle
    }
    // the passes after this one draw over the whole target
    rt.scissorTest = false;
    rt.viewport.set(0, 0, rt.width, rt.height);
    rt.scissor.set(0, 0, rt.width, rt.height);
  }
}

/**
 * Speed effect: 8 taps blurred toward the centre, more the further from the centre, plus thin light
 * streaks in the outer 30%. At amount 0 the image passes through unchanged.
 */
const SpeedShader = {
  name: 'SpeedShader',
  uniforms: { tDiffuse: { value: null }, amount: { value: 0 }, time: { value: 0 }, aspect: { value: 16 / 9 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float amount;
    uniform float time;
    uniform float aspect;
    varying vec2 vUv;
    float hash(float n) { return fract(sin(n) * 43758.5453123); }
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      if (amount <= 0.0) { gl_FragColor = base; return; }
      vec2 dir = vUv - 0.5;
      float r = length(dir * vec2(aspect, 1.0)) / length(vec2(aspect, 1.0) * 0.5); // 0 centre, 1 corner
      float w = smoothstep(0.2, 1.0, r) * amount;
      vec4 sum = base;
      for (int i = 1; i < 8; i++) sum += texture2D(tDiffuse, vUv - dir * (float(i) * 0.014 * w));
      vec4 col = sum / 8.0;
      // streaks: thin radial lines that flicker, only in the outer 30%
      float a = atan(dir.y * aspect, dir.x);
      float line = hash(floor(a * 70.0) + floor(time * 14.0) * 13.0);
      float streak = step(0.93, line) * smoothstep(0.7, 1.0, r) * amount;
      col.rgb += vec3(0.55) * streak;
      gl_FragColor = col;
    }`,
};

/**
 * @param {THREE.WebGLRenderer} renderer
 * @param {{ bloom: boolean, speed: boolean, aa: 'fxaa'|'smaa'|null }} o  which passes exist
 */
export function createEffects(renderer, { bloom = true, speed = true, aa = 'fxaa' } = {}) {
  const buffer = renderer.getDrawingBufferSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(Math.max(1, buffer.x), Math.max(1, buffer.y), { type: THREE.HalfFloatType });
  const composer = new EffectComposer(renderer, target);
  composer.setPixelRatio(1); // sizes below are drawing-buffer pixels
  const views = new MultiViewRenderPass();
  composer.addPass(views);
  const named = [];
  const add = (name, pass) => {
    composer.addPass(pass);
    named.push([name, pass]);
    return pass;
  };
  const bloomPass = bloom ? add('bloom', new UnrealBloomPass(new THREE.Vector2(buffer.x, buffer.y), BLOOM.strength, BLOOM.radius, BLOOM.threshold)) : null;
  const speedPass = speed ? add('speed', new ShaderPass(SpeedShader)) : null;
  add('output', new OutputPass());
  if (aa === 'fxaa') add('fxaa', new FXAAPass());
  else if (aa === 'smaa') add('smaa', new SMAAPass());
  let w = 0;
  let h = 0;

  const effects = {
    get passes() {
      return named.filter(([, p]) => p.enabled).map(([n]) => n);
    },
    /** @param views {camera, rect, before?}[]; rect in CSS pixels of the canvas */
    render(scene, list) {
      const c = renderer.domElement;
      views.scene = scene;
      views.views = list;
      views.cssW = Math.max(1, c.clientWidth);
      views.cssH = Math.max(1, c.clientHeight);
      if (speedPass) {
        speedPass.uniforms.time.value = performance.now() / 1000;
        speedPass.uniforms.aspect.value = views.cssW / views.cssH;
      }
      // the last pass draws to the canvas with the renderer's own viewport: make it the whole canvas
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, views.cssW, views.cssH);
      composer.render();
    },
    /** Follows the canvas: width and height in CSS pixels, at the renderer's pixel ratio. */
    setSize(width, height, pixelRatio) {
      const nw = Math.max(1, Math.floor(width * pixelRatio));
      const nh = Math.max(1, Math.floor(height * pixelRatio));
      if (nw === w && nh === h) return;
      w = nw;
      h = nh;
      composer.setSize(w, h);
    },
    setSpeed(amount) {
      if (speedPass) speedPass.uniforms.amount.value = Math.min(1, Math.max(0, amount));
    },
    setEnabled({ bloom: b, speed: s } = {}) {
      if (bloomPass && b !== undefined) bloomPass.enabled = !!b;
      if (speedPass && s !== undefined) speedPass.enabled = !!s;
    },
    size() {
      return { w: composer.readBuffer.width, h: composer.readBuffer.height };
    },
    /** The render target the views are drawn into (for compiling the scene's shaders ahead of time). */
    target() {
      return composer.readBuffer;
    },
    dispose() {
      for (const [, p] of named) p.dispose?.();
      composer.dispose();
    },
  };
  return effects;
}
