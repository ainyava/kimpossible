import * as THREE from 'three';
import { mulberry32 } from '../utils/math.js';

const seasons = ['spring', 'summer', 'autumn', 'winter'];
const { smoothstep } = THREE.MathUtils;

// Keep the original grove variation in summer and the evergreen silhouette all year.
function crownPainter(mesh, evergreen) {
  const base = mesh.instanceColor.array.slice();
  const colors = new Float32Array(base.length);
  const c = new THREE.Color();
  const palettes = [
    [0xffafbf, 0x94cc55, 0x72bb49, 0xfedbdd],
    null,
    [0xcf4426, 0xfca72e, 0xb93521, 0xe87523],
    [0xc1dbed, 0xffffff, 0x95b7c8, 0xe2efff],
  ].map((palette, season) => {
    if (!palette || (evergreen && season !== 3)) return base;
    const array = colors.slice();
    for (let i = 0; i < mesh.count; i++) {
      c.set(palette[i % palette.length]);
      if (evergreen) c.multiplyScalar(.52);
      c.toArray(array, i * 3);
    }
    return array;
  });
  return (a, b, t) => {
    const target = mesh.instanceColor.array;
    for (let i = 0; i < mesh.count * 3; i++)
      target[i] = palettes[a][i] * (1-t) + palettes[b][i] * t;
    mesh.instanceColor.needsUpdate = true;
  };
}

function precipitation(scene, snow) {
  const random = mulberry32(734);
  const count = snow ? 1300 : 2100;
  const stride = snow ? 3 : 6;
  const data = new Float32Array(count * stride);
  const geo = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(data, 3);
  geo.setAttribute('position', pos);
  const options = { transparent: true, depthWrite: false };
  const field = snow
    ? new THREE.Points(geo, new THREE.PointsMaterial({ ...options, size: .095 }))
    : new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ ...options, color: 0xbadaff }));
  field.name = snow ? 'Snow' : 'Rain';
  field.frustumCulled = false;
  scene.add(field);
  for (let i = 0; i < data.length; i += stride) {
    for (let j = 0; j < 3; j++) data[i+j] = random() * 32;
  }
  // Wrap world coordinates around the viewer so drops don't follow a moving car.
  const wrap = (v, center) => v - 32 * Math.floor((v - center + 16) / 32);
  let time = 0;
  return (eye, dt, intensity) => {
    field.visible = intensity > .01;
    if (!field.visible) return;
    time += dt;
    field.material.opacity = intensity * (snow ? .88 : .43);
    for (let i = 0; i < data.length; i += stride) {
      data[i] = wrap(data[i] + dt * (snow ? .5 + Math.sin(time+i) : 3), eye.x);
      data[i+1] = wrap(data[i+1] - dt * (snow ? 1.6 : 21), eye.y);
      data[i+2] = wrap(data[i+2], eye.z);
      if (!snow) {
        data[i+3] = data[i] - .07;
        data[i+4] = data[i+1] + .49;
        data[i+5] = data[i+2];
      }
    }
    pos.needsUpdate = true;
  };
}

export function createClimate(scene, forest, terrain, particles) {
  const params = new URLSearchParams(location.search);
  const fixed = seasons.indexOf(params.get('season'));
  const weather = params.get('weather');
  const paint = [crownPainter(forest.canopies, false), crownPainter(forest.pines, true)];
  const rain = precipitation(scene, false);
  const snow = precipitation(scene, true);
  let last = -1;
  return (eye, dt) => {
    const seconds = Date.now() / 1000;
    const year = fixed >= 0 ? fixed : (seconds / 360) % 4;
    const a = Math.floor(year), b = (a+1) % 4;
    const t = smoothstep(year-a, .9, 1);
    const weight = i => (a === i ? 1-t : b === i ? t : 0);
    const winter = weight(3);
    if (last !== a+t) {
      last = a+t;
      for (const apply of paint) apply(a,b,t);
      terrain.season.value.set(weight(2), winter);
      forest.grass.visible = winter < .55;
      forest.flowers.visible = weight(0) + weight(1) > .5;
      particles.fireflies.points.visible = winter < .5;
      particles.leaves.points.visible = weight(2) > .1;
    }
    const front = seconds % 150;
    const shower = smoothstep(front, 80, 95) * (1-smoothstep(front, 132, 150));
    const intensity = weather === 'clear' ? 0 : ['rain','snow'].includes(weather) ? 1 : shower;
    const frozen = weather === 'snow' ? 1 : weather === 'rain' ? 0 : winter;
    rain(eye,dt,intensity * (1-frozen));
    snow(eye,dt,intensity * frozen);
    return intensity;
  };
}
