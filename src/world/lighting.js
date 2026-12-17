// Lighting rig: a warm directional sun (soft shadows that follow the player) + hemisphere fill.
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export function createLighting(scene, sunDir) {
  const { sky: skyCfg, lighting: lightCfg } = CONFIG;

  // Hemisphere fill: cool sky from above, warm ground bounce from below.
  // Use mid-sky blue (not the bright horizon tint) to avoid a milky yellow wash.
  const hemi = new THREE.HemisphereLight(skyCfg.mid, skyCfg.ground, lightCfg.hemiIntensity);
  hemi.position.set(0, 50, 0);
  scene.add(hemi);

  // Low ambient so shadows aren't pitch black.
  const ambient = new THREE.AmbientLight(0x9ab0c0, lightCfg.ambientIntensity);
  scene.add(ambient);

  // Sun.
  const sun = new THREE.DirectionalLight(new THREE.Color(skyCfg.sun), lightCfg.sunIntensity);
  sun.position.copy(sunDir).multiplyScalar(120);
  scene.add(sun);
  scene.add(sun.target);

  sun.castShadow = true;
  sun.shadow.mapSize.set(CONFIG.render.shadowMapSize, CONFIG.render.shadowMapSize);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 360;
  const sh = 90; // shadow half-extent (follows player, so this is plenty)
  sun.shadow.camera.left = -sh;
  sun.shadow.camera.right = sh;
  sun.shadow.camera.top = sh;
  sun.shadow.camera.bottom = -sh;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.12;
  sun.shadow.radius = 2;

  // Keep the shadow frustum centered on the player for crisp shadows wherever you roam.
  const follow = new THREE.Vector3(0, 0, 0);
  const daylight = sun.color.clone();
  const sunset = new THREE.Color(0xff733b);
  const moonlight = new THREE.Color(0x91baff);
  const blue = hemi.color.clone();
  const mauve = new THREE.Color(0xc08aba);
  const midnight = new THREE.Color(0x6889cd);
  function update(playerPos, { night, twilight }) {
    hemi.color.copy(blue).lerp(mauve, twilight).lerp(midnight, night);
    hemi.intensity = lightCfg.hemiIntensity * (1 - 0.32 * night);
    ambient.intensity = lightCfg.ambientIntensity + 0.16 * night;
    sun.color.copy(daylight).lerp(sunset, twilight).lerp(moonlight, night);
    // Reuse the shadow map for the moon. Switch sides while direct light is zero.
    const elevation = Math.abs(sunDir.y);
    const power = sunDir.y < 0 ? 0.32 : lightCfg.sunIntensity;
    sun.intensity = power * THREE.MathUtils.smoothstep(elevation, 0.015, 0.27);
    follow.copy(playerPos);
    sun.position.copy(follow).addScaledVector(sunDir, sunDir.y < 0 ? -160 : 160);
    sun.target.position.copy(follow);
    sun.target.updateMatrixWorld();
  }

  return { sun, hemi, ambient, update };
}
