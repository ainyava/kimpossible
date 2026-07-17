// Postprocessing: bloom + saturation boost + vignette, with speed-reactive bloom for thrill.
// Tuned to avoid the washed-out/white look: weak, tight bloom only on the brightest pixels,
// and a saturation pass that makes colors pop. OutputPass applies tone mapping + sRGB last.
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
    saturation: { value: 1.28 },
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

  // Gentle bloom — very high threshold so sky/sun haze doesn't bloom into white blobs.
  const bloom = new UnrealBloomPass(size.clone(), 0.16, 0.45, 0.96);
  composer.addPass(bloom);

  composer.addPass(new ShaderPass(GradeShader));

  composer.addPass(new OutputPass());

  return {
    composer,
    bloom,
    setSize(w, h) { composer.setSize(w, h); bloom.setSize(w, h); },
    // small bloom kick with coaster speed for a sense of velocity
    setSpeed(speed) { bloom.strength = 0.14 + Math.min(speed, 34) / 34 * 0.22; },
  };
}
