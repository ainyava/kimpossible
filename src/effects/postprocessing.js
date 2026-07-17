// Postprocessing: bloom + saturation boost + vignette, with speed-reactive bloom for thrill.
// OutputPass applies tone mapping + sRGB last; scene materials render linear (toneMapped=false).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// Saturation + vignette in one pass. saturation > 1 boosts chroma (luminance-preserving).
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    saturation: { value: 1.1 },
    offset: { value: 1.05 },
    darkness: { value: 0.92 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float saturation; uniform float offset; uniform float darkness;
    varying vec2 vUv;
    void main(){
      vec4 src = texture2D(tDiffuse, vUv);
      vec3 c = src.rgb;
      // luminance-preserving saturation boost
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, saturation);
      // soften extreme highlights (e.g. looking toward the sun) before final tone mapping
      float hot = smoothstep(0.75, 1.35, l);
      c = mix(c, c * (0.82 + 0.18 * (0.75 / max(l, 0.75))), hot);
      // vignette
      vec2 uv = (vUv - 0.5) * offset;
      float v = clamp(1.0 - dot(uv, uv) * darkness, 0.0, 1.0);
      gl_FragColor = vec4(c * v, src.a);
    }
  `,
};

export function createPostprocessing(renderer, scene, camera) {
  const size = new THREE.Vector2(window.innerWidth, window.innerHeight);
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  // Tight bloom — high threshold keeps the sky/sun from washing out the scene.
  const bloom = new UnrealBloomPass(size.clone(), 0.05, 0.32, 0.992);
  composer.addPass(bloom);

  composer.addPass(new ShaderPass(GradeShader));

  composer.addPass(new OutputPass());

  return {
    composer,
    bloom,
    setSize(w, h) { composer.setSize(w, h); bloom.setSize(w, h); },
    // small bloom kick with coaster speed for a sense of velocity
    setSpeed(speed) { bloom.strength = 0.04 + Math.min(speed, 34) / 34 * 0.1; },
  };
}
