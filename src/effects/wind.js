// Global wind state shared by grass/leaf shaders, particles, and audio.
// A slowly rotating base direction with noise-driven gusts, plus a boost from player/coaster
// speed so the world feels windier the faster you move.
import * as THREE from 'three';

// Shader uniforms consumed by grass/foliage onBeforeCompile injections.
export const windUniforms = {
  uTime: { value: 0 },
  uWind: { value: new THREE.Vector2(0.6, 0.15) }, // current horizontal wind vector (direction * strength)
};

export const windState = {
  strength: 0.25,        // scalar magnitude
  dir: new THREE.Vector3(0.6, 0, 0.15),
  gust: 0,               // 0..1 momentary gust envelope
};

let t = 0;

export function updateWind(dt, { base = 0.25, speed = 0 } = {}) {
  t += dt;
  windUniforms.uTime.value = t;

  const dirAngle = Math.sin(t * 0.06) * 0.7 + 0.35;
  const dir = new THREE.Vector2(Math.cos(dirAngle), Math.sin(dirAngle) * 0.55);

  const gust =
    (Math.sin(t * 0.8) * 0.5 + 0.5) * 0.45 +
    (Math.sin(t * 2.1 + 1.2) * 0.5 + 0.5) * 0.25;

  const strength = base + gust * 0.5 + Math.min(speed * 0.018, 0.7);
  dir.multiplyScalar(strength);

  windUniforms.uWind.value.copy(dir);
  windState.strength = strength;
  windState.dir.set(dir.x, 0, dir.y).normalize().multiplyScalar(strength);
  windState.gust = gust;
}
