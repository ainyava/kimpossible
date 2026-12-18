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

// Signed offset keeps the narrow trail continuous between terrain vertices.
export function trailOffset(x, z) {
  return x - edgeMask(z, 2, 65) * (18 * Math.sin(z / 33) + 0.19 * z);
}

// The loop crosses the original trail near z=91 and z=305.
export function loopOffset(x, z) {
  return Math.hypot(x - 12, z - 202) - 112;
}

export function onRoad(x, z) {
  return Math.abs(loopOffset(x, z)) < 6 ||
    (z > -30 && z < 420 && Math.abs(trailOffset(x, z)) < 5.5);
}

export const cabinFloor = 9.53;
export const sites = [
  { name: 'Clover Mill', x: -112, z: 202 },
  { name: 'Ridge Light', x: 136, z: 202 },
  { name: 'Pine Cabin', x: 12, z: 326 },
];

export function inClearing(x, z) {
  return sites.some(site => Math.hypot(x - site.x, z - site.z) < 22);
}

// Irregular boundaries shared by the ground cover and tree species.
export function groveAt(x, z) {
  return x + 0.42 * z + 36 * Math.sin(z / 38) + 19 * Math.cos(x / 23);
}

// Canonical terrain height at world (x, z). Deterministic (seeded fbm).
export function heightAt(x, z) {
  const seed = CONFIG.world.seed;

  // Fine rolling detail.
  let h = fbm2D(x * 0.0065, z * 0.0065, seed, { octaves: 5 }) - 0.5;
  let y = h * 30;

  // Broad mounds / valleys for an "open world" silhouette.
  y += (fbm2D(x * 0.0014 + 50, z * 0.0014 - 30, seed + 2, { octaves: 3 }) - 0.5) * 70;

  // Two high spurs enclosing a saddle in the west, and a stepped
  // sandstone bluff with a grassy summit in the southeast.
  y += 34 * insideMask(Math.hypot(x + 238 + 28 * Math.sin(z / 65), z * 0.56 + 47), 12, 108);
  y += 23 * insideMask(Math.hypot(x + 125, z + 142), 4, 82);
  const bluff = Math.hypot(x - 250, (z - 205) * 0.78) + 9 * Math.sin(z / 22);
  y += 16 * insideMask(bluff, 91, 137) + 19 * insideMask(bluff, 37, 76);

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

  const cabin = sites[2];
  return lerp(y, cabinFloor, insideMask(Math.hypot(x-cabin.x,z-cabin.z), 7, 11));
}

export function createTerrain(scene) {
  const { map, normal } = groundTextures(96, CONFIG.world.seed);

  const geo = new THREE.PlaneGeometry(W * 2, W * 2, 384, 384);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  }
  geo.computeVertexNormals();

  // Bake broad patches into the mesh once. Keep the small grass texels crisp.
  map.magFilter = THREE.NearestFilter;
  // Keep tile boundaries away from the straight approach under the arch.
  map.offset.set(0.5, 0.5);
  normal.offset.copy(map.offset);
  map.wrapS = map.wrapT = THREE.MirroredRepeatWrapping;
  const colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  const trail = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
  const moss = new THREE.Color(0.45, 0.78, 1.48);
  const amber = new THREE.Color(2.7, 0.94, 0.58);
  const tint = new THREE.Color();
  const meadow = new THREE.Color(0.65, 0.81, 0.72);
  const dry = new THREE.Color(1.32, 0.94, 0.71);
  const stone = new THREE.Color(1.65, 0.49, 2.7);
  const sand = new THREE.Color(4.1, 1.12, 2.4);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i);
    const patch = fbm2D(x * 0.027, z * 0.027, CONFIG.world.seed + 75, { octaves: 3 });
    const slope = 1 - geo.attributes.normal.getY(i);
    const shore = insideMask(y - CONFIG.world.waterLevel, 0.4, 2 + patch * 2);
    const grove = groveAt(x, z) + (patch - 0.5) * 100;
    trail.setXY(i, trailOffset(x, z), loopOffset(x, z));
    tint.copy(meadow).lerp(dry, edgeMask(patch, 0.28, 0.76))
      .lerp(moss, insideMask(grove, -130, -40))
      .lerp(amber, edgeMask(grove, 58, 160))
      .lerp(sand, shore).lerp(stone, edgeMask(slope, 0.04, 0.17));
    colors.setXYZ(i, tint.r, tint.g, tint.b);
  }
  geo.setAttribute('trail', trail);
  geo.setAttribute('color', colors);

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map,
    normalMap: normal,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });
  const cover = { value: new THREE.Vector2() };
  const season = { value: new THREE.Vector2() };
  mat.onBeforeCompile = shader => {
    shader.vertexShader = 'varying float terrainX; attribute vec2 trail; varying vec4 vTrail;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        terrainX = position.x;
        vTrail = vec4(trail.x, position.y, position.z, trail.y);`);
    shader.uniforms.cover = cover;
    shader.uniforms.season = season;
    shader.fragmentShader = 'uniform vec2 cover; uniform vec2 season; varying float terrainX; varying vec4 vTrail;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float grain = diffuseColor.g;
        float width = mix(2.4, 3.6, smoothstep(8., 50., vTrail.z)) + 0.35 * sin(vTrail.z * 0.4) + (grain - 0.25) * 5.0;
        float path = 1.0 - smoothstep(width - 0.3, width + 0.22, abs(vTrail.x));
        path *= smoothstep(-30., -12., vTrail.z) * (1. - smoothstep(375., 420., vTrail.z));
        float loop = 1. - smoothstep(3.4, 4.1, abs(vTrail.w) + (grain - 0.25) * 2.);
        path = max(path, loop);
        path *= smoothstep(${CONFIG.world.waterLevel}, 0., vTrail.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, vec3(1.15,.82,.16) * grain, .62), season.x);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.79,.89,1.) * (.62 + grain), season.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.54, 0.31, 0.13) * (0.45 + grain * 2.0), path);
        vec2 tile = floor(vec2(terrainX,vTrail.z)*5.)*.2;
        float pools = sin(tile.x*1.7+tile.y)+cos(tile.y*2.7-tile.x*.5);
        float puddle = path*cover.x*smoothstep(.86,1.14,pools);
        diffuseColor.rgb *= 1.-cover.x*.24;
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.11,.18,.23),puddle);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.79,.88,.97),cover.y*(.8+.1*pools));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor,.1,puddle);`);
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  scene.add(mesh);

  // Sample the rendered triangles so small plants stay rooted on uneven ground.
  function surfaceY(x,z) {
    const n = geo.parameters.widthSegments;
    const u = (x/W+1)*n/2, v = (z/W+1)*n/2;
    if(u<0 || v<0 || u>=n || v>=n) return -Infinity;
    const i = Math.floor(v)*(n+1)+Math.floor(u);
    const a = u%1, b = v%1;
    const right = pos.getY(i+1), down = pos.getY(i+n+1);
    return a+b<=1 ? pos.getY(i)*(1-a-b)+right*a+down*b :
      pos.getY(i+n+2)*(a+b-1)+right*(1-b)+down*(1-a);
  }
  return { mesh, season, cover, surfaceY, heightAt, lake: LAKE };
}
