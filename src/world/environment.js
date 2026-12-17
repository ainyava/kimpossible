// Sky + image-based lighting + fog.
// Uses Three's atmospheric scattering Sky shader for a realistic daytime dome, bakes it into
// a PMREM environment map for PBR reflections, and adds a sun direction shared with lighting.
import * as THREE from 'three';
import { createMountains } from './mountains.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { deg } from '../utils/math.js';
import { CONFIG } from '../config.js';

function createSunSprite() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255, 248, 230, 1)');
  g.addColorStop(0.12, 'rgba(255, 230, 170, 0.85)');
  g.addColorStop(0.35, 'rgba(255, 195, 90, 0.25)');
  g.addColorStop(1, 'rgba(255, 195, 90, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    fog: false,
    toneMapped: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.setScalar(95);
  sprite.frustumCulled = false;
  sprite.renderOrder = -1;
  return sprite;
}

export function createEnvironment(renderer, scene) {
  const { sky: skyCfg } = CONFIG;

  const sky = new Sky();
  sky.scale.setScalar(3000); // must sit inside the camera far plane (4000)
  const u = sky.material.uniforms;
  // Soft sky haze; the visible sun disc is a separate sprite (Sky's built-in disc is HDR-hot).
  u.turbidity.value = 2.2;
  u.rayleigh.value = 1.6;
  u.mieCoefficient.value = 0.0032;
  u.mieDirectionalG.value = 0.72;
  u.showSunDisc.value = 0;
  // Draw the expensive sky after opaque geometry so hidden pixels fail depth testing.
  sky.renderOrder = 1000;
  u.cloudCoverage.value = 0.32;
  u.cloudDensity.value = 0.48;
  u.cloudElevation.value = 0.6;
  u.cloudScale.value = 0.0012;
  u.cloudSpeed.value = 0.000003;

  // Warm afternoon sun — lower elevation keeps the glare band smaller.
  const elevation = 22;
  const azimuth = 150;
  const phi = deg(90 - elevation);
  const theta = deg(azimuth);
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
  u.sunPosition.value.copy(sunDir);
  sky.material.toneMapped = false;

  scene.add(sky);

  const sunSprite = createSunSprite();
  scene.add(sunSprite);

  // Bake the sky into an environment map for PBR reflections (no sun disc — avoids IBL hotspots).
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();
  envScene.add(sky);
  const envRT = pmrem.fromScene(envScene);
  scene.add(sky);
  scene.environment = envRT.texture;
  scene.environmentIntensity = CONFIG.render.environmentIntensity;

  // Fog blends distant terrain into the horizon haze.
  const fogColor = new THREE.Color(skyCfg.fog);
  scene.fog = new THREE.Fog(fogColor, CONFIG.render.fogNear, CONFIG.render.fogFar);
  scene.background = fogColor; // fallback behind the sky dome edges
  scene.add(createMountains(sunDir));

  // Subtle haze plane near the horizon for depth (cheap volumetric feel).
  const haze = new THREE.Mesh(
    new THREE.RingGeometry(700, 1400, 64),
    new THREE.MeshBasicMaterial({ color: fogColor, transparent: true, opacity: 0.16, side: THREE.BackSide, depthWrite: false, fog: false })
  );
  haze.rotation.x = -Math.PI / 2;
  haze.position.y = CONFIG.world.waterLevel - 1;
  scene.add(haze);

  const sunAnchor = new THREE.Vector3();
  function update(viewerPos, dt) {
    sky.position.copy(viewerPos);
    u.time.value += dt;
    sunAnchor.copy(viewerPos).addScaledVector(sunDir, 2800);
    sunSprite.position.copy(sunAnchor);
  }

  return {
    sky,
    sunDir: sunDir.clone(),
    update,
    dispose() { envRT.dispose(); pmrem.dispose(); sunSprite.material.map.dispose(); sunSprite.material.dispose(); },
  };
}
