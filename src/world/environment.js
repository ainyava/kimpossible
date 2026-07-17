// Sky + image-based lighting + fog.
// Uses Three's atmospheric scattering Sky shader for a realistic daytime dome, bakes it into
// a PMREM environment map for PBR reflections, and adds a sun direction shared with lighting.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { deg } from '../utils/math.js';
import { CONFIG } from '../config.js';

export function createEnvironment(renderer, scene) {
  const { sky: skyCfg } = CONFIG;

  const sky = new Sky();
  sky.scale.setScalar(3000); // must sit inside the camera far plane (4000)
  const u = sky.material.uniforms;
  // Clearer blue, less milky haze. Low mie keeps the sun glow from bleaching to white.
  u.turbidity.value = 2.8;
  u.rayleigh.value = 1.9;
  u.mieCoefficient.value = 0.0022;
  u.mieDirectionalG.value = 0.72;
  // Three.js Sky ships with dense chalky clouds by default — keep only soft wisps.
  u.cloudCoverage.value = 0.14;
  u.cloudDensity.value = 0.22;
  u.cloudElevation.value = 0.6;
  u.cloudScale.value = 0.00025;

  // Warm afternoon sun. Slightly higher elevation shrinks the overexposed white band.
  const elevation = 30;
  const azimuth = 150;
  const phi = deg(90 - elevation);
  const theta = deg(azimuth);
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
  u.sunPosition.value.copy(sunDir);

  scene.add(sky);

  // Bake the sky into an environment map for PBR reflections.
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();
  envScene.add(sky);
  const envRT = pmrem.fromScene(envScene);
  // Move sky back into the main scene so it renders as the visible dome.
  scene.add(sky);
  scene.environment = envRT.texture;

  // Fog blends distant terrain into the horizon haze.
  const fogColor = new THREE.Color(skyCfg.fog);
  scene.fog = new THREE.Fog(fogColor, CONFIG.render.fogNear, CONFIG.render.fogFar);
  scene.background = fogColor; // fallback behind the sky dome edges

  // Subtle haze plane near the horizon for depth (cheap volumetric feel).
  const haze = new THREE.Mesh(
    new THREE.RingGeometry(700, 1400, 64),
    new THREE.MeshBasicMaterial({ color: fogColor, transparent: true, opacity: 0.22, side: THREE.BackSide, depthWrite: false, fog: false })
  );
  haze.rotation.x = -Math.PI / 2;
  haze.position.y = CONFIG.world.waterLevel - 1;
  scene.add(haze);

  return {
    sky,
    sunDir: sunDir.clone(),
    dispose() { envRT.dispose(); pmrem.dispose(); },
  };
}
