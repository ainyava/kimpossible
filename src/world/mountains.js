import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { fbm2D, clamp } from '../utils/math.js';

// Wrap the noise around a cylinder so the skyline has no visible texture seam.
function mountainTexture() {
  const width = 512, height = 128;
  const data = new Uint8Array(width * height * 4);
  const seed = CONFIG.world.seed + 92;
  for (let x = 0; x < width; x++) {
    const angle = x * Math.PI * 2 / width;
    for (let y = 0; y < height; y++) {
      const a = angle + y * 0.002;
      const r = 13 + y * 0.07;
      const rock = fbm2D(Math.cos(a) * r, Math.sin(a) * r, seed, { octaves: 4 });
      const grain = fbm2D(x * 0.44, y * 0.37, seed + 1, { octaves: 2 });
      const elevation = y * 6 + (rock - 0.5) * 145 + (grain - 0.5) * 38;
      const tree = elevation < 140;
      const snow = elevation > 350;
      const detail = Math.round((rock - 0.5) * 6 + (grain - 0.5) * 3);
      const shade = 180 + detail * (snow ? 12 : 25);
      const fade = clamp(y / 20, 0, 1);
      const rgb = tree ? [shade - 22, shade + 5, shade - 15]
        : snow ? [shade + 24, shade + 25, shade + 28] : [shade + 6, shade, shade - 4];
      const index = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        data[index + c] = clamp(180 + (rgb[c] - 180) * fade, 0, 255);
      }
      data[index + 3] = 255;
    }
  }
  const map = new THREE.DataTexture(data, width, height);
  map.wrapS = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.NearestFilter;
  map.needsUpdate = true;
  return map;
}

// Both ranges share one static mesh. Bake aerial perspective into the slopes
// because the playable world's fog reaches full opacity before the foothills.
export function createMountains(sunDir) {
  const positions = [], colors = [], uvs = [], indices = [];
  const segments = 384;
  const haze = new THREE.Color(CONFIG.sky.fog);
  const forest = new THREE.Color('#375c55');
  const granite = new THREE.Color('#727889');
  const snow = new THREE.Color('#e3ecf2');
  const tint = new THREE.Color();

  function range(radius, height, seed) {
    const base = positions.length / 3;
    const steps = 8;
    for (let i = 0; i <= segments; i++) {
      const angle = i * Math.PI * 2 / segments;
      const x = Math.cos(angle), z = Math.sin(angle);
      const noise = (scale, offset) => fbm2D(x * scale, z * scale, seed + offset);
      const peak = height * (0.18 + noise(5, 1) + 0.36 * (noise(24, 2) - 0.5));
      const spur = noise(13, 3) - 0.5;
      for (let j = 0; j <= steps; j++) {
        const t = j / steps;
        const r = radius + t * 420 + spur * 210;
        const rock = fbm2D(x * r / 85, z * r / 85, seed);
        const y = -18 + peak * t ** 1.25 + 95 * t * (rock - 0.5);
        positions.push(x * r, y, z * r);
        uvs.push(i / segments * 2, Math.max(0, y / 768));
        tint.copy(forest).lerp(granite, clamp((y - 70) / 160 + rock - 0.5, 0, 1));
        if (y > 320 + rock * 85) tint.lerp(snow, 0.9);
        colors.push(tint.r, tint.g, tint.b);
        if (i === segments || j === steps) continue;
        const a = base + i * (steps + 1) + j;
        const b = base + (i + 1) * (steps + 1) + j;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }

  range(CONFIG.world.size + 130, 300, CONFIG.world.seed + 20);
  const split = indices.length;
  range(CONFIG.world.size + 650, 540, CONFIG.world.seed + 40);
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  mesh.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  mesh.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  mesh.setIndex(indices);
  const geometry = mesh.toNonIndexed();
  geometry.computeVertexNormals();
  const { position, normal, color } = geometry.attributes;
  const n = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const light = 0.65 + 0.85 * Math.max(0, n.fromBufferAttribute(normal, i).dot(sunDir));
    const mist = i < split ? 0.3 : 0.55;
    const fade = clamp(position.getY(i) / 145, 0, 1);
    tint.fromBufferAttribute(color, i).multiplyScalar(light).lerp(haze, 1 - fade * (1 - mist));
    color.setXYZ(i, tint.r, tint.g, tint.b);
  }
  geometry.deleteAttribute('normal');
  const mountains = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    map: mountainTexture(),
    // Restore the neutral brightness of the texture's midtone.
    color: new THREE.Color().setScalar(255 / 180),
    vertexColors: true, fog: false,
  }));
  mountains.name = 'mountains';
  return mountains;
}
