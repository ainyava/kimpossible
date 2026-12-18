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

export function createForest(scene, { heightAt, isBlocked, collision, grassBlocked, surfaceY }) {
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

  const grass = createGrass(group, surfaceY, grassBlocked);
  const flowers = plantFlowers(group, heightAt, rng);
  return { group, flowers, grass, canopies, pines, counts: { trees: placed, rocks: rplaced } };
}

// Keep a ring of reusable tiles. World seeds make revisiting a patch deterministic.
function createGrass(group, surfaceY, blocked) {
  const size = 16, side = 5, samples = 24;
  const plane = new THREE.PlaneGeometry(.68,.4).translate(0,.17,0);
  const geometry = mergeGeometries([plane,plane.clone().rotateY(Math.PI/2)]);
  const material = new THREE.MeshLambertMaterial({
    map: grassTexture(), alphaTest: .45, side: THREE.DoubleSide,
  });
  const winter = {value: 0};
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, windUniforms, {winter});
    shader.vertexShader = `uniform float uTime, winter;
      uniform vec2 uWind;
    ` + shader.vertexShader.replace('#include <project_vertex>', `
      vec3 root = instanceMatrix[3].xyz;
      float dist = distance(root, cameraPosition);
      float fade = 1. - smoothstep(21., 32., dist);
      float wave = sin(dot(root.xz, vec2(.7,.32)) + uTime*1.7);
      transformed *= fade;
      transformed.y *= 1.-.32*winter;
      vec4 tuft = instanceMatrix * vec4(transformed, 1.);
      tuft.xz += uWind * max(0., transformed.y) * (.17 + .13*wave);
      vec4 mvPosition = modelViewMatrix * tuft;
      gl_Position = projectionMatrix * mvPosition;
    `);
    // Light both sides like the ground instead of shading vertical cards as walls.
    shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>',
      '#include <beginnormal_vertex>\nobjectNormal = vec3(0.,1.,0.);');
    shader.fragmentShader = 'uniform float winter;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.49,.53,.58),vec3(.86,.91,1.),smoothstep(.15,.55,vMapUv.y)),winter);`)
      .replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  const tiles = Array.from({length:side*side},()=>{
    const mesh = new THREE.InstancedMesh(geometry,material,samples*samples);
    mesh.receiveShadow = true;
    mesh.name = 'Grass';
    group.add(mesh);
    return mesh;
  });
  const dummy = new THREE.Object3D(), tint = new THREE.Color();
  function plant(mesh, tx, tz) {
    const random = mulberry32(CONFIG.world.seed ^ Math.imul(tx,73856093) ^ Math.imul(tz,19349663));
    mesh.userData = {tx,tz};
    mesh.count = 0;
    for(let i=0;i<samples*samples;i++) {
      const x = size*(tx+(i%samples+random())/samples);
      const z = size*(tz+(Math.floor(i/samples)+random())/samples);
      const patch = Math.sin(x*.65+z*.44)*Math.cos(z*.7);
      if(random() < .18-.18*patch || onTrail(x,z) || blocked(x,z)) continue;
      const y = surfaceY(x,z);
      if(y < WATER+.6) continue;
      dummy.position.set(x,y,z);
      dummy.rotation.y = random()*Math.PI;
      dummy.scale.setScalar(.52 + random()*.52 + .16*patch);
      dummy.updateMatrix();
      mesh.setMatrixAt(mesh.count,dummy.matrix);
      tint.set(random()<.3 ? 0xffe6a1 : 0xe9ffdc).multiplyScalar(.76+.32*random());
      mesh.setColorAt(mesh.count++,tint);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if(mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }
  let lastX, lastZ;
  const slot = n => ((n%side)+side)%side;
  return function update(eye, season, cover) {
    winter.value = Math.max(Number(season===3),cover.y);
    material.color.set([0xcaff9e,0xffffff,0xffba57,0xffffff][season])
      .multiplyScalar(1-cover.x*.24);
    const x = Math.floor(eye.x/size), z = Math.floor(eye.z/size);
    if(lastX===x && lastZ===z) return;
    lastX=x;
    lastZ=z;
    for(let tx=x-2;tx<=x+2;tx++) for(let tz=z-2;tz<=z+2;tz++) {
      const mesh = tiles[slot(tx)*side+slot(tz)];
      if(mesh.userData.tx!==tx || mesh.userData.tz!==tz) plant(mesh,tx,tz);
    }
  };
}

function grassTexture() {
  const c = document.createElement('canvas');
  c.width=24;
  c.height=14;
  const ctx=c.getContext('2d');
  for(const [x,h,lean] of [[3,5,-3],[5,9,-3],[7,6,1],[9,11,-2],[11,8,2],[13,13,1],[15,6,-1],[17,10,3],[19,7,3],[21,4,2]]) {
    for(let j=0;j<h;j++) {
      const t=j/h;
      ctx.fillStyle=t<.28?'#44732f':t<.68?'#73a740':'#aed45c';
      ctx.fillRect(x+Math.round(lean*t*t),13-j,t<.62?2:1,1);
    }
  }
  const tex=new THREE.CanvasTexture(c);
  tex.colorSpace=THREE.SRGBColorSpace;
  tex.magFilter=THREE.NearestFilter;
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
