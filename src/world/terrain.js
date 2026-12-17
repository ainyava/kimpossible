// Procedural heightfield terrain with a single shared heightAt() sampler.
// The player, coaster, forest scatter and billboards all query the SAME function so the
// world is internally consistent (cart floats above ground, trees sit on the surface, etc.).
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { fbm2D, smoothstep, clamp, lerp } from '../utils/math.js';
import { groundTextures } from '../utils/assets.js';

const W = CONFIG.world.size; // world spans [-W, W] on X/Z

// A lake basin carved into the terrain (props.js places the water plane on top).
const LAKE = { cx: 175, cz: -150, r: 78, depth: 16 };

function insideMask(d, r0, r1) {
  if (d <= r0) return 1;
  if (d >= r1) return 0;
  return 1 - smoothstep((d - r0) / (r1 - r0));
}
function edgeMask(d, r0, r1) {
  if (d <= r0) return 0;
  if (d >= r1) return 1;
  return smoothstep((d - r0) / (r1 - r0));
}

// Canonical terrain height at world (x, z). Deterministic (seeded fbm).
export function heightAt(x, z) {
  const seed = CONFIG.world.seed;

  // Fine rolling detail.
  let h = fbm2D(x * 0.0065, z * 0.0065, seed, { octaves: 5 }) - 0.5;
  let y = h * 30;

  // Broad mounds / valleys for an "open world" silhouette.
  y += (fbm2D(x * 0.0014 + 50, z * 0.0014 - 30, seed + 2, { octaves: 3 }) - 0.5) * 70;

  // Lake basin.
  const dl = Math.hypot(x - LAKE.cx, z - LAKE.cz);
  const lk = clamp(1 - dl / LAKE.r, 0, 1);
  y -= LAKE.depth * lk * lk;

  // Flatten a clearing around the station (origin) so the coaster station sits level.
  const d = Math.hypot(x, z);
  const clear = insideMask(d, 55, 130);
  y = lerp(y, 3.2, clear);

  // Bowl the world down to the water table near the border so it meets the sea.
  const edge = edgeMask(d, W - 150, W - 20);
  y = lerp(y, CONFIG.world.waterLevel - 8, edge);

  return y;
}

export function createTerrain(scene) {
  const { map, normal } = groundTextures(96, CONFIG.world.seed);

  const geo = new THREE.PlaneGeometry(W * 2, W * 2, 256, 256);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  }
  geo.computeVertexNormals();

  // Bake broad patches into the mesh once. Keep the small grass texels crisp.
  map.magFilter = THREE.NearestFilter;
  const colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  const tint = new THREE.Color();
  const meadow = new THREE.Color(0.65, 0.81, 0.72);
  const dry = new THREE.Color(1.32, 0.94, 0.71);
  const stone = new THREE.Color(1.45, 0.62, 1.65);
  const sand = new THREE.Color(2.1, 0.92, 1.26);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i);
    const patch = fbm2D(x * 0.027, z * 0.027, CONFIG.world.seed + 75, { octaves: 3 });
    const slope = 1 - geo.attributes.normal.getY(i);
    const shore = insideMask(y - CONFIG.world.waterLevel, 0.4, 2 + patch * 2);
    tint.copy(meadow).lerp(dry, edgeMask(patch, 0.28, 0.76))
      .lerp(sand, shore).lerp(stone, edgeMask(slope, 0.04, 0.17));
    colors.setXYZ(i, tint.r, tint.g, tint.b);
  }
  geo.setAttribute('color', colors);

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map,
    normalMap: normal,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  scene.add(mesh);

  return { mesh, heightAt, lake: LAKE };
}
