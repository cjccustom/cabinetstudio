// A clean picture of the design in seconds, with no grain: the 3D view rendered many times over, each
// time from a hair's shift of the camera (smooth edges) and with every light moved within its own size
// (soft shadows, as from a real can or the sky), with ambient occlusion darkening corners and joints the
// way they are in a room, and all of it averaged. Every pass is clean, so the average is too; unlike a
// path trace there's no noise to wait out. What it leaves out is light bouncing color from surface to
// surface, which the room's fill light stands in for.
import { upgradeForPhoto } from './photoMaterials';
import * as THREE from 'three';
import { REFERENCE_GROUP } from './referenceName';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { PhotoOptions } from './photoRender';

const frame = () => new Promise<void>((ok) => requestAnimationFrame(() => ok()));

/** Blend this pass into the running average. */
const accumulate = new THREE.ShaderMaterial({
  uniforms: { prev: { value: null }, cur: { value: null }, w: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: 'uniform sampler2D prev; uniform sampler2D cur; uniform float w; varying vec2 vUv; void main() { gl_FragColor = mix(texture2D(prev, vUv), texture2D(cur, vUv), w); }',
  depthTest: false, depthWrite: false,
});
const copy = new THREE.ShaderMaterial({
  uniforms: { src: { value: null } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: 'uniform sampler2D src; varying vec2 vUv; void main() { gl_FragColor = texture2D(src, vUv); }',
  depthTest: false, depthWrite: false,
});

/** A point in a disc, evenly spread over the passes (golden angle), so a few passes already cover it. */
const disc = (i: number, n: number): [number, number] => {
  const r = Math.sqrt((i + 0.5) / n), a = i * 2.399963;
  return [r * Math.cos(a), r * Math.sin(a)];
};

export async function cleanRender(scene: THREE.Scene, view: THREE.Camera, o: PhotoOptions): Promise<Blob> {
  const { width: W, height: H } = o;
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = o.mood === 'evening' ? 0.9 : 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // Outlines, labels and helpers are the drawing, not the work
  const hidden: THREE.Object3D[] = [];
  // W9: the reference scan is never in a picture
  scene.traverse((x) => { if (x.name === REFERENCE_GROUP && x.visible) { hidden.push(x); x.visible = false; } });
  scene.traverse((x) => { if (((x as THREE.Line).isLine || (x as THREE.LineSegments).isLineSegments || (x as THREE.Points).isPoints || (x as THREE.Sprite).isSprite) && x.visible) { hidden.push(x); x.visible = false; } });
  // Every light casts a sharp-enough shadow for the picture; each is moved about within its own size
  type L = { l: THREE.SpotLight | THREE.DirectionalLight | THREE.PointLight; pos: THREE.Vector3; cast: boolean; size: number; r: number; i: number };
  const lights: L[] = [];
  scene.traverse((x) => {
    const l = x as THREE.SpotLight & THREE.DirectionalLight & THREE.PointLight;
    if (!l.visible || !(l.isSpotLight || l.isDirectionalLight || l.isPointLight)) return;
    // A can is a few inches across; the sun, seen from the room, a soft patch of sky
    const r = l.isDirectionalLight ? l.position.distanceTo(l.target.position) * 0.03 : l.isSpotLight ? 2 : 0.6;
    lights.push({ l, pos: l.position.clone(), cast: l.castShadow, size: l.shadow.mapSize.x, r, i: l.intensity });
    if (l.isSpotLight || l.isDirectionalLight) {
      l.castShadow = true;
      const want = l.isDirectionalLight ? 2048 : 1024;
      if (l.shadow.mapSize.x !== want) { l.shadow.mapSize.set(want, want); l.shadow.map?.dispose(); l.shadow.map = null; }
    }
  });
  const was = { envI: scene.environmentIntensity };
  // Evening: the room's light from the cans and cabinet lighting, little from outside
  if (o.mood === 'evening') scene.environmentIntensity = 0.25;
  if (o.mood === 'golden') scene.environmentIntensity = 0.55;
  const restore = o.looks ? upgradeForPhoto(scene, o.looks) : () => {};
  const cam = (view as THREE.PerspectiveCamera).clone();
  const persp = (cam as THREE.PerspectiveCamera).isPerspectiveCamera;
  if (persp) { cam.aspect = W / H; cam.updateProjectionMatrix(); }
  const float = { type: THREE.HalfFloatType, depthBuffer: false } as const;
  const acc = [new THREE.WebGLRenderTarget(W, H, float), new THREE.WebGLRenderTarget(W, H, float)];
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType }));
  composer.setPixelRatio(1);
  composer.setSize(W, H);
  composer.renderToScreen = false;
  composer.addPass(new RenderPass(scene, cam));
  const ao = new GTAOPass(scene, cam, W, H);
  // Inches: contact darkening a few inches out from inside corners, under shelves and crown
  ao.updateGtaoMaterial({ radius: 10, distanceExponent: 1.5, thickness: 3, scale: 1, samples: 16 });
  ao.blendIntensity = 0.9;
  composer.addPass(ao);
  composer.addPass(new OutputPass());
  const quadAcc = new FullScreenQuad(accumulate), quadCopy = new FullScreenQuad(copy);
  try {
    const n = Math.max(1, o.samples);
    for (let i = 0; i < n && !o.stop?.cancel; i++) {
      // A hair's shift of the camera: edges come out smooth once averaged
      const [jx, jy] = disc(i, n);
      if (persp) (cam as THREE.PerspectiveCamera).setViewOffset(W, H, jx * 0.5, jy * 0.5, W, H);
      // Each light somewhere within its own size: soft shadows once averaged
      for (const L of lights) {
        const [dx, dz] = disc((i * 7 + 3) % n, n);
        L.l.position.set(L.pos.x + dx * L.r, L.pos.y, L.pos.z + dz * L.r);
        L.l.updateMatrixWorld();
      }
      composer.render();
      accumulate.uniforms.prev.value = acc[i % 2].texture;
      accumulate.uniforms.cur.value = composer.readBuffer.texture;
      accumulate.uniforms.w.value = 1 / (i + 1);
      renderer.setRenderTarget(acc[(i + 1) % 2]);
      quadAcc.render(renderer);
      if (i % 4 === 3 || i === n - 1) {
        copy.uniforms.src.value = acc[(i + 1) % 2].texture;
        renderer.setRenderTarget(null);
        quadCopy.render(renderer);
        o.onProgress?.(i + 1, n, renderer.domElement);
      }
      // Back to the page after every pass (6.6a): a Cancel is seen within one pass, not four
      await frame();
    }
    renderer.setRenderTarget(null);
    quadCopy.render(renderer);
    return await new Promise<Blob>((ok, no) => renderer.domElement.toBlob((b) => (b ? ok(b) : no(new Error('The picture didn’t come out.'))), 'image/jpeg', 0.92));
  } finally {
    // Cleanup never hides what went wrong
    for (const L of lights) {
      L.l.position.copy(L.pos); L.l.updateMatrixWorld(); L.l.castShadow = L.cast;
      if (L.l.shadow.mapSize.x !== L.size) { L.l.shadow.mapSize.set(L.size, L.size); L.l.shadow.map?.dispose(); L.l.shadow.map = null; }
    }
    hidden.forEach((x) => { x.visible = true; });
    restore();
    scene.environmentIntensity = was.envI;
    try { ao.dispose(); composer.dispose(); acc.forEach((t) => t.dispose()); quadAcc.dispose(); quadCopy.dispose(); renderer.dispose(); renderer.forceContextLoss(); } catch { /* already gone */ }
  }
}
