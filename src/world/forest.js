// Instanced forest: trees (trunk + canopy), rocks, and wind-blown grass billboards.
// Everything sits on the terrain via heightAt() and avoids the coaster corridor / station /
// lake via an isBlocked() predicate supplied by main.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { barkTexture, foliageTexture, spriteTexture } from '../utils/assets.js';
import { windUniforms } from '../effects/wind.js';
import { mulberry32, fbm2D, smoothstep } from '../utils/math.js';
import { CONFIG } from '../config.js';
import { groveAt, trailOffset, onRoad, inClearing } from './terrain.js';

function onTrail(x, z) {
  return onRoad(x, z) || inClearing(x, z);
}

const WATER = CONFIG.world.waterLevel;

export function createForest(scene, { heightAt, isBlocked, collision }) {
  const rng = mulberry32(CONFIG.world.seed ^ 0x9e37);
  const group = new THREE.Group();
  group.name = 'forest';
  scene.add(group);

  // ---- Trees (two instanced parts sharing one transform per tree) ----
  const trunkH = 5.2;
  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.5, trunkH, 7);
  trunkGeo.translate(0, trunkH / 2, 0); // base at 0

  // Canopy = a few overlapping low-poly blobs, base also at 0.
  const blob = new THREE.IcosahedronGeometry(1, 0);
  const canopyBlobs = [
    blob.clone().scale(2.7, 2.4, 2.7).translate(0, trunkH + 1.6, 0),
    blob.clone().scale(2.0, 1.9, 2.0).translate(1.4, trunkH + 2.6, 0.6),
    blob.clone().scale(1.8, 1.7, 1.8).translate(-1.3, trunkH + 2.4, -0.5),
    blob.clone().scale(1.6, 1.5, 1.6).translate(0.2, trunkH + 3.8, -0.2),
  ];
  const canopyGeo = mergeGeometries(canopyBlobs, false);
  canopyGeo.computeVertexNormals();

  const trunkMat = new THREE.MeshStandardMaterial({
    map: barkTexture(2),
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.0,
    flatShading: true,
    envMapIntensity: 0.2,
  });

  const TREE_COUNT = 1700;
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, TREE_COUNT);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, TREE_COUNT);
  const pineGeo = mergeGeometries([0, 1, 2].map(i =>
    new THREE.ConeGeometry(3 - i * 0.55, 5, 8).translate(0, 6 + i * 2.2, 0)
  ));
  const pines = new THREE.InstancedMesh(pineGeo, canopyMat, TREE_COUNT);
  pines.castShadow = pines.receiveShadow = true;
  const needles = ['#205852', '#327866', '#256052'];
  const autumn = ['#e49332', '#c34a29', '#eac34b', '#a93632'];
  let pineCount = 0, broadCount = 0;
  trunks.castShadow = canopies.castShadow = true;
  trunks.receiveShadow = canopies.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const canopyColor = new THREE.Color();
  const greens = ['#2f7d2a', '#3d9a33', '#52b03a', '#286b22', '#62bf4a', '#347d26'];

  let placed = 0, attempts = 0;
  while (placed < TREE_COUNT && attempts < TREE_COUNT * 14) {
    attempts++;
    const x = (rng() * 2 - 1) * (CONFIG.world.size - 40);
    const z = (rng() * 2 - 1) * (CONFIG.world.size - 40);
    if (onTrail(x, z) || isBlocked(x, z)) continue;
    // Noise-based clustering: denser "forest" clumps with natural meadow clearings.
    const dens = fbm2D(x * 0.004 + 10, z * 0.004 - 10, CONFIG.world.seed + 99, { octaves: 3 });
    if (rng() > smoothstep(THREE.MathUtils.clamp((dens - 0.42) / 0.26, 0, 1))) continue;
    const y = heightAt(x, z);
    if (y < WATER + 0.5) continue; // not in the lake
    const scale = 0.7 + rng() * 1.25;
    const rot = rng() * Math.PI * 2;
    const lean = (rng() - 0.5) * 0.08;
    dummy.position.set(x, y, z);
    dummy.rotation.set(lean, rot, lean * 0.6);
    dummy.scale.setScalar(scale);
    // slight non-uniform canopy fullness
    dummy.scale.x *= 0.9 + rng() * 0.3;
    dummy.scale.z *= 0.9 + rng() * 0.3;
    dummy.updateMatrix();
    trunks.setMatrixAt(placed, dummy.matrix);
    const grove = groveAt(x, z) + (dens - 0.5) * 120;
    const pine = grove < -76;
    const palette = pine ? needles : grove > 95 ? autumn : greens;
    const crowns = pine ? pines : canopies;
    const index = pine ? pineCount++ : broadCount++;
    crowns.setMatrixAt(index, dummy.matrix);
    canopyColor.set(palette[Math.floor(rng() * palette.length)]);
    canopyColor.offsetHSL(0, (rng() - 0.5) * 0.1, (rng() - 0.5) * 0.12);
    crowns.setColorAt(index, canopyColor);
    if (collision) collision.add(x, z, 0.45 + scale * 0.35);
    placed++;
  }
  trunks.count = placed;
  canopies.count = broadCount;
  pines.count = pineCount;
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
  group.add(trunks, canopies, pines);

  // ---- Rocks ----
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8a8a84, roughness: 0.95, metalness: 0.0, flatShading: true });
  const ROCK_COUNT = 150;
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, ROCK_COUNT);
  rocks.castShadow = rocks.receiveShadow = true;
  let rplaced = 0;
  for (let i = 0; i < ROCK_COUNT * 6 && rplaced < ROCK_COUNT; i++) {
    const x = (rng() * 2 - 1) * (CONFIG.world.size - 30);
    const z = (rng() * 2 - 1) * (CONFIG.world.size - 30);
    if (onTrail(x, z) || isBlocked(x, z)) continue;
    const y = heightAt(x, z);
    if (y < WATER + 0.3) continue;
    const s = 0.6 + rng() * 2.2;
    dummy.position.set(x, y - s * 0.2, z);
    dummy.rotation.set(rng() * 0.5, rng() * Math.PI * 2, rng() * 0.5);
    dummy.scale.set(s, s * (0.6 + rng() * 0.5), s);
    dummy.updateMatrix();
    rocks.setMatrixAt(rplaced++, dummy.matrix);
    if (collision) collision.add(x, z, 0.35 + s * 0.45);
  }
  rocks.count = rplaced;
  rocks.instanceMatrix.needsUpdate = true;
  group.add(rocks);

  // ---- Grass (instanced billboards, wind-swayed via shader injection) ----
  const grassGeo = new THREE.PlaneGeometry(0.7, 1.4);
  grassGeo.translate(0, 0.7, 0); // base at 0
  const grassMat = new THREE.MeshStandardMaterial({
    map: grassBladeTexture(),
    alphaTest: 0.45,
    side: THREE.DoubleSide,
    roughness: 0.9,
    metalness: 0.0,
    color: 0xbfe09a,
    transparent: false,
  });
  grassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWind = windUniforms.uWind;
    shader.vertexShader =
      'attribute float aPhase;\nuniform float uTime;\nuniform vec2 uWind;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       float bend = pow(clamp(position.y / 1.4, 0.0, 1.0), 1.6);
       float sway = sin(uTime * 1.4 + aPhase) * 0.6 + sin(uTime * 3.3 + aPhase * 2.1) * 0.4;
       transformed.x += uWind.x * bend * (0.25 + sway * 0.35);
       transformed.z += uWind.y * bend * (0.25 + sway * 0.35);`
    );
  };

  const GRASS_COUNT = 8000;
  const grass = new THREE.InstancedMesh(grassGeo, grassMat, GRASS_COUNT);
  const phases = new Float32Array(GRASS_COUNT);
  let gplaced = 0;
  const GRASS_RADIUS = 320;
  for (let i = 0; i < GRASS_COUNT * 4 && gplaced < GRASS_COUNT; i++) {
    const x = (rng() * 2 - 1) * GRASS_RADIUS;
    const z = (rng() * 2 - 1) * GRASS_RADIUS;
    if (onTrail(x, z) || isBlocked(x, z)) continue;
    const y = heightAt(x, z);
    if (y < WATER + 0.6) continue;
    const s = 0.7 + rng() * 1.0;
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    grass.setMatrixAt(gplaced, dummy.matrix);
    phases[gplaced] = rng() * Math.PI * 2;
    gplaced++;
  }
  grass.count = gplaced;
  grassGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
  grass.instanceMatrix.needsUpdate = true;
  grass.receiveShadow = true;
  group.add(grass);

  const flowers = plantFlowers(group, heightAt, rng);
  return { group, flowers, grass, canopies, pines, counts: { trees: placed, rocks: rplaced, grass: gplaced } };
}

// Simple tapered grass-blade texture with alpha.
function grassBladeTexture() {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#6fae4a');
  grad.addColorStop(1, '#3c6b27');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, 2);
  ctx.quadraticCurveTo(size * 0.72, size * 0.5, size * 0.5, size - 2);
  ctx.quadraticCurveTo(size * 0.28, size * 0.5, size * 0.5, 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Expose foliage/sprite texture generators for particles that want them.
export { foliageTexture, spriteTexture };

// Crossed pixel sprites keep each bloom visible from both sides of the trail.
function plantFlowers(group, heightAt, rng) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 12;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#418638';
  ctx.fillRect(5, 4, 1, 8);
  ctx.fillRect(3, 7, 2, 2);
  ctx.fillRect(6, 6, 2, 2);
  ctx.fillStyle = '#fff';
  ctx.fillRect(3, 2, 5, 2);
  ctx.fillRect(4, 1, 3, 4);
  ctx.fillStyle = '#ffae32';
  ctx.fillRect(5, 2, 1, 2);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.NearestFilter;
  const face = new THREE.PlaneGeometry(0.85, 0.85).translate(0, 0.38, 0);
  const flowers = new THREE.InstancedMesh(
    mergeGeometries([face, face.clone().rotateY(Math.PI / 2)]),
    new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.42 }),
    4800
  );
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let count = 0;
  for (let patch = 0; patch < 240; patch++) {
    const roadside = patch < 100;
    const cz = roadside ? rng() ** 2 * 370 - 10 : rng() * 600 - 300;
    const cx = roadside ? -trailOffset(0, cz) + (rng() < 0.5 ? -1 : 1) * (5 + rng() * 9)
      : rng() * 600 - 300;
    color.set(['#fff9df', '#ff8597', '#ffcf45', '#bea1ff'][patch % 4]);
    for (let i = 0; i < 20; i++) {
      const x = cx + rng() * 6 - 3, z = cz + rng() * 8 - 4;
      const y = heightAt(x, z);
      if (onTrail(x, z) || y < WATER + 0.45) continue;
      dummy.position.set(x, y, z);
      dummy.rotation.y = rng() * Math.PI;
      dummy.scale.setScalar(0.55 + rng() * 0.65);
      dummy.updateMatrix();
      flowers.setMatrixAt(count, dummy.matrix);
      flowers.setColorAt(count++, color);
    }
  }
  flowers.count = count;
  group.add(flowers);
  return flowers;
}
