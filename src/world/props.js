// Ambient world dressing: sea/lake water plane, a welcome arch at spawn, path lanterns,
// benches, and a campfire ring. Particle smoke/fire are added by effects/particles.js.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { canvasTexture } from '../utils/assets.js';

export function createProps(scene, { heightAt, collision }) {
  const group = new THREE.Group();
  group.name = 'props';
  scene.add(group);
  const WATER = CONFIG.world.waterLevel;

  // ---- Water (sea + lake): flat reflective plane at the water table ----
  const waterGeo = new THREE.PlaneGeometry(CONFIG.world.size * 2.4, CONFIG.world.size * 2.4, 1, 1);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x2d6680,
    roughness: 0.35,
    metalness: 0.1,
    transparent: true,
    opacity: 0.88,
    envMapIntensity: 0.45,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.y = WATER;
  water.receiveShadow = false;
  group.add(water);

  // gentle shimmer: scroll a subtle normal highlight by wobbling roughness via time
  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    waterMat.userData.shader = shader;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader;
    shader.fragmentShader = 'uniform float uTime;\n' + shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
       float r = sin(uTime*0.6 + vViewPosition.x*0.05 + vViewPosition.z*0.05)*0.5+0.5;
       roughnessFactor = mix(roughnessFactor, 0.15, r*0.2);`
    );
  };

  // ---- Welcome arch at spawn ----
  const spawn = new THREE.Vector3(0, heightAt(0, -6), -6); // just in front of the arch, facing the forest
  const arch = buildArch();
  arch.position.copy(spawn);
  arch.position.y = heightAt(spawn.x, spawn.z);
  group.add(arch);
  if (collision) {
    collision.add(spawn.x - 3, spawn.z, 0.55);
    collision.add(spawn.x + 3, spawn.z, 0.55);
  }

  // ---- Path lanterns from spawn toward the station (origin) ----
  const lanternMat = new THREE.MeshStandardMaterial({ color: 0x2a2118, roughness: 0.8 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffd98a, emissive: 0xffb347, emissiveIntensity: 1.2, roughness: 0.6 });
  for (let i = 1; i <= 5; i++) {
    const z = -14 + i * 3.2;
    for (const sx of [-2.6, 2.6]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 3.4, 6), lanternMat);
      pole.position.set(sx, heightAt(sx, z) + 1.7, z);
      pole.castShadow = true;
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 10), lampMat);
      lamp.position.set(sx, heightAt(sx, z) + 3.5, z);
      group.add(pole, lamp);
      if (collision) collision.add(sx, z, 0.22);
    }
  }

  // ---- Benches near the station ----
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.85 });
  for (const [bx, bz, ry] of [[-6, 6, 0.4], [6, 6, -0.4]]) {
    const bench = buildBench(benchMat);
    bench.position.set(bx, heightAt(bx, bz), bz);
    bench.rotation.y = ry;
    bench.castShadow = true;
    group.add(bench);
    if (collision) collision.add(bx, bz, 1.25);
  }

  // ---- Campfire ring (particles added in effects) ----
  const campfire = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x807d75, roughness: 1, flatShading: true });
  const logMat = new THREE.MeshStandardMaterial({ color: 0x3a2414, roughness: 0.9, emissive: 0x5a1f00, emissiveIntensity: 0.3 });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.4, 0), stoneMat);
    s.position.set(Math.cos(a) * 1.1, 0.15, Math.sin(a) * 1.1);
    s.castShadow = true;
    campfire.add(s);
  }
  for (let i = 0; i < 4; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.6, 6), logMat);
    log.rotation.set(Math.PI / 2, (i / 4) * Math.PI, 0);
    log.position.y = 0.25;
    campfire.add(log);
  }
  campfire.position.set(10, heightAt(10, 8), 8);
  const fireLight = new THREE.PointLight(0xff7a2a, 4.5, 16, 2);
  fireLight.position.set(10, heightAt(10, 8) + 1, 8);
  campfire.userData.fireLight = fireLight;
  campfire.userData.firePos = campfire.position.clone();
  group.add(campfire, fireLight);
  if (collision) collision.add(10, 8, 1.15);

  return {
    group,
    spawn,
    campfire,
    water,
    update(dt, night) {
      lampMat.emissiveIntensity = 0.45 + night * 2.5;
      if (waterMat.userData.shader) waterMat.userData.shader.uniforms.uTime.value += dt;
      if (fireLight) fireLight.intensity = 3.5 + night * 12 + Math.sin(performance.now() * 0.02) * 1.2 + Math.random() * 0.8;
    },
  };
}

function buildArch() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x4a3522, roughness: 0.85 });
  const postGeo = new THREE.CylinderGeometry(0.22, 0.28, 5.2, 8);
  const left = new THREE.Mesh(postGeo, mat); left.position.set(-3, 2.6, 0); left.castShadow = true;
  const right = new THREE.Mesh(postGeo, mat); right.position.set(3, 2.6, 0); right.castShadow = true;
  const beam = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.5, 0.5), mat); beam.position.set(0, 5.2, 0); beam.castShadow = true;
  // Sign
  const signTex = canvasTexture(512, 192, (ctx, w, h) => {
    ctx.fillStyle = '#e9dcc2'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#3a2a17'; ctx.font = 'bold 84px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const title = '🌲 Kimpossible';
    const titleSize = Math.min(84, Math.floor(84 * (w - 48) / ctx.measureText(title).width));
    ctx.font = `bold ${titleSize}px Georgia, serif`;
    ctx.fillText(title, w / 2, h / 2 - 18);
    ctx.font = 'italic 28px Georgia, serif'; ctx.fillStyle = '#6b4a2b';
    ctx.fillText('— a forest adventure —', w / 2, h / 2 + 50);
  }, { repeat: 1 });
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(5.4, 1.9, 0.18),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.7 })
  );
  sign.position.set(0, 4.0, 0.3);
  g.add(left, right, beam, sign);
  // hanging flags
  const flagMat = new THREE.MeshStandardMaterial({ color: 0x7cf0c0, roughness: 0.7, side: THREE.DoubleSide });
  for (const sx of [-1.6, 1.6]) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 1), flagMat);
    f.position.set(sx, 4.6, 0.32);
    g.add(f);
  }
  return g;
}

function buildBench(mat) {
  const g = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 0.6), mat); seat.position.y = 0.55;
  const back = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.6, 0.1), mat); back.position.set(0, 0.85, -0.25);
  for (const lx of [-0.95, 0.95]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, 0.5), mat); leg.position.set(lx, 0.25, 0);
    g.add(leg);
  }
  g.add(seat, back);
  return g;
}
