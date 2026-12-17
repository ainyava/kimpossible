// Sky + image-based lighting + fog.
// Uses Three's atmospheric scattering Sky shader for a realistic daytime dome, bakes it into
// a PMREM environment map for PBR reflections, and adds a sun direction shared with lighting.
import * as THREE from 'three';
import { createMountains } from './mountains.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { deg, mulberry32 } from '../utils/math.js';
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
  const mountains = createMountains(sunDir);
  scene.add(mountains);
  const mountainBase = mountains.material.color.clone();
  const dayFog = fogColor.clone();
  mountainBase.multiply(new THREE.Color(1 / dayFog.r, 1 / dayFog.g, 1 / dayFog.b));
  const twilightFog = new THREE.Color(0xe99477);
  const nightFog = new THREE.Color(0x324974);

  // Keep the daylight reflection bake. Only the visible sky needs celestial details.
  u.clouds = { value: 0 };
  u.night = { value: 0 };
  u.twilight = { value: 0 };
  sky.material.fragmentShader = `
    uniform float clouds;
    uniform float night;
    uniform float twilight;
  ` + sky.material.fragmentShader.replace('#include <tonemapping_fragment>', `
    float altitude = max(direction.y, 0.0);
    float horizon = exp(-4.0 * altitude);
    vec3 dusk = mix(vec3(.11,.09,.29), vec3(1.3,.41,.19), horizon);
    dusk += vec3(1.6,.47,.12) * pow(max(0.0, dot(direction,vSunDirection)), 12.0);
    vec3 dark = mix(vec3(.005,.011,.045), vec3(.034,.074,.18), horizon);
    float moonDist = length(direction + vSunDirection);
    dark += vec3(.32,.54,1.) * exp(-moonDist * 16.);
    dark += vec3(1.8,2.,2.2) * (1.0 - smoothstep(.031,.034,moonDist));
    gl_FragColor.rgb = mix(mix(texColor,dusk,twilight),dark,night);
    vec3 storm = mix(vec3(.15,.21,.29),vec3(.55,.65,.76),horizon);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, storm * (1. - night * .91), clouds);
    #include <tonemapping_fragment>
  `);
  sky.material.needsUpdate = true;

  const stars = new THREE.BufferGeometry();
  const positions = [];
  const random = mulberry32(CONFIG.world.seed);
  for (let i = 0; i < 1400; i++) {
    const y = 0.12 + random() * 0.88;
    const radius = Math.sqrt(1 - y * y);
    const angle = random() * Math.PI * 2;
    positions.push(radius * Math.cos(angle), y, radius * Math.sin(angle));
  }
  stars.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const field = new THREE.Points(stars, new THREE.PointsMaterial({
    size: 1.5, sizeAttenuation: false, fog: false, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  field.scale.setScalar(2600);
  scene.add(field);

  // Subtle haze plane near the horizon for depth (cheap volumetric feel).
  const haze = new THREE.Mesh(
    new THREE.RingGeometry(700, 1400, 64),
    new THREE.MeshBasicMaterial({ color: fogColor, transparent: true, opacity: 0.16, side: THREE.BackSide, depthWrite: false, fog: false })
  );
  haze.rotation.x = -Math.PI / 2;
  haze.position.y = CONFIG.world.waterLevel - 1;
  scene.add(haze);

  const cycleMs = skyCfg.cycleMinutes * 60000;
  const preview = new URLSearchParams(location.search).get('hour');
  const fixed = preview && Number(preview) >= 0 && Number(preview) < 24;
  const phase = { night: 0, twilight: 0 };
  function update(viewerPos, dt, clouds) {
    u.clouds.value = clouds;
    scene.fog.near = CONFIG.render.fogNear * (1 - clouds * .8);
    scene.fog.far = CONFIG.render.fogFar * (1 - clouds * .72);
    // Epoch time keeps both peers in phase, including after a background tab resumes.
    const hour = fixed ? Number(preview) : (Date.now() % cycleMs) / cycleMs * 24;
    const angle = (hour - 6) * Math.PI / 12;
    const altitude = Math.sin(angle) * 0.82;
    sunDir.setFromSphericalCoords(1, Math.acos(altitude), theta + angle - Math.PI);
    const { smoothstep } = THREE.MathUtils;
    phase.night = 1 - smoothstep(altitude, -0.24, 0.015);
    phase.twilight = 1 - smoothstep(altitude, 0, 0.34);
    const { night, twilight } = phase;
    sky.position.copy(viewerPos);
    u.sunPosition.value.copy(sunDir);
    u.night.value = night;
    u.twilight.value = twilight;
    u.time.value += dt;
    sunSprite.position.copy(viewerPos).addScaledVector(sunDir, 2800);
    sunSprite.material.opacity = smoothstep(altitude, -0.03, 0.055) * (1 - clouds);
    field.position.copy(viewerPos);
    field.material.opacity = night * 0.85 * (1 - clouds);
    field.visible = night > 0;
    fogColor.copy(dayFog).lerp(twilightFog, twilight).lerp(nightFog, night);
    scene.fog.color.copy(fogColor);
    haze.material.color.copy(fogColor);
    mountains.material.color.copy(mountainBase).multiply(fogColor);
    scene.environmentIntensity = CONFIG.render.environmentIntensity * (1 - 0.45 * twilight) * (1 - 0.84 * night);
    return phase;
  }

  return {
    sky, sunDir, update,
    dispose() { stars.dispose(); field.material.dispose(); envRT.dispose(); pmrem.dispose(); sunSprite.material.map.dispose(); sunSprite.material.dispose(); },
  };
}
