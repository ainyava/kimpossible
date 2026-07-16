// Postprocessing: subtle bloom on highlights + a vignette, with speed-reactive bloom for
// coaster thrill. OutputPass applies tone mapping + sRGB (the scene renders in linear HDR).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const VignetteShader = {
  uniforms: { tDiffuse: { value: null }, offset: { value: 1.05 }, darkness: { value: 0.9 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float offset; uniform float darkness; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv); vec2 uv = (vUv - 0.5) * offset; float v = clamp(1.0 - dot(uv,uv) * darkness, 0.0, 1.0); gl_FragColor = vec4(c.rgb * v, c.a); }`,
};

export function createPostprocessing(renderer, scene, camera) {
  const size = new THREE.Vector2(window.innerWidth, window.innerHeight);
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  const bloom = new UnrealBloomPass(size.clone(), 0.45, 0.6, 0.85);
  composer.addPass(bloom);

  const vignette = new ShaderPass(VignetteShader);
  composer.addPass(vignette);

  composer.addPass(new OutputPass());

  return {
    composer,
    bloom,
    setSize(w, h) { composer.setSize(w, h); bloom.setSize(w, h); },
    // boost bloom slightly with coaster speed for a sense of velocity.
    setSpeed(speed) { bloom.strength = 0.42 + Math.min(speed, 34) / 34 * 0.4; },
  };
}
