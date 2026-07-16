// Lighting rig: a warm directional sun (soft shadows that follow the player) + hemisphere fill.
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export function createLighting(scene, sunDir) {
  const { sky: skyCfg } = CONFIG;

  // Hemisphere fill: sky color from above, warm ground bounce from below.
  const hemi = new THREE.HemisphereLight(skyCfg.horizon, skyCfg.ground, 0.85);
  hemi.position.set(0, 50, 0);
  scene.add(hemi);

  // Low ambient so shadows aren't pitch black.
  const ambient = new THREE.AmbientLight(0xbfd4e6, 0.18);
  scene.add(ambient);

  // Sun.
  const sun = new THREE.DirectionalLight(new THREE.Color(skyCfg.sun), 3.1);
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
  sun.shadow.normalBias = 0.6;
  sun.shadow.radius = 4;

  // Keep the shadow frustum centered on the player for crisp shadows wherever you roam.
  const follow = new THREE.Vector3(0, 0, 0);
  function update(playerPos) {
    follow.copy(playerPos);
    sun.position.set(follow.x + sunDir.x * 140, sunDir.y * 160 + 40, follow.z + sunDir.z * 140);
    sun.target.position.copy(follow);
    sun.target.updateMatrixWorld();
  }

  return { sun, hemi, ambient, update };
}
