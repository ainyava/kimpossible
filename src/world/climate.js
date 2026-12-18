import * as THREE from 'three';
import { mulberry32 } from '../utils/math.js';

import { sheltered } from "./cabin.js";
import { currentHour, currentSeason, seasons, settings, worldNow } from './settings.js';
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
  return season => {
    mesh.instanceColor.array.set(palettes[season]);
    mesh.instanceColor.needsUpdate = true;
  };
}

function precipitation(scene, snow) {
  const random = mulberry32(734);
  const count = snow ? 1300 : 2100;
  const stride = snow ? 3 : 6;
  const data = new Float32Array(count * stride);
  const geo = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(data.slice(), 3);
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
    let written = 0;
    for (let i = 0; i < data.length; i += stride) {
      data[i] = wrap(data[i] + dt * (snow ? .5 + Math.sin(time+i) : 3), eye.x);
      data[i+1] = wrap(data[i+1] - dt * (snow ? 1.6 : 21), eye.y);
      data[i+2] = wrap(data[i+2], eye.z);
      if (sheltered(data[i],data[i+1],data[i+2])) continue;
      if (!snow) {
        data[i+3] = data[i] - .07;
        data[i+4] = data[i+1] + .49;
        data[i+5] = data[i+2];
      }
      for(let j=0;j<stride;j++) pos.array[written++]=data[i+j];
    }
    geo.setDrawRange(0,written/3);
    pos.needsUpdate = true;
  };
}

export function createClimate(scene, forest, terrain, particles, audio) {
  const paint = [crownPainter(forest.canopies, false), crownPainter(forest.pines, true)];
  const rain = precipitation(scene, false);
  const snow = precipitation(scene, true);
  const lightning = new THREE.HemisphereLight(0xddeaff,0x8292bb,0);
  scene.add(lightning);
  let last = -1, lastStrike = -1;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const conditions = { clouds:0, mist:0 };
  return (eye, dt) => {
    const seconds = worldNow() / 1000;
    const { weather } = settings;
    const a = seasons.indexOf(currentSeason());
    const winter = Number(a === 3);
    if (last !== a) {
      last = a;
      for (const apply of paint) apply(a);
      terrain.season.value.set(Number(a === 2), winter);
      forest.flowers.visible = a < 2;
      particles.fireflies.points.visible = !winter;
      particles.leaves.points.visible = a === 2;
    }
    const front = seconds % 150;
    const shower = smoothstep(front, 80, 95) * (1-smoothstep(front, 132, 150));
    const storm = weather === 'storm' ||
      (!weather && !winter && Math.floor(seconds/150)%3===1 && shower>.85);
    const intensity = !weather ? shower : Number(['storm','rain','snow'].includes(weather));
    const frozen = weather ? weather==='snow' : winter;
    const wet = frozen ? 0 : intensity;
    const flakes = frozen ? intensity : 0;
    rain(eye,dt,wet*(storm?1.6:1));
    snow(eye,dt,flakes);
    const ground = terrain.cover.value;
    ground.x = THREE.MathUtils.damp(ground.x,wet,wet ? .22 : .055,dt);
    ground.y = THREE.MathUtils.damp(ground.y,flakes,flakes ? .048 : .024,dt);
    forest.grass(eye,a,ground);

    // Every client sees the same sequence of strikes on the relay clock.
    const cycle = Math.floor(seconds/14);
    const age = seconds%14 - [2,6,1,4][cycle%4];
    lightning.intensity = storm && age>=0 && !reduced.matches ? 3.6*Math.exp(-age*6) : 0;
    const indoors = sheltered(eye.x,eye.y,eye.z);
    const thunder = storm && age>=1.2 && age<2 && lastStrike!==cycle;
    if (thunder) lastStrike=cycle;
    audio.weather(wet,thunder,indoors);
    conditions.clouds = intensity*(storm?1:.86);
    conditions.mist = weather==='mist' ? 1 :
      weather ? 0 : (1-smoothstep(Math.abs(currentHour()-6),.25,2))*(1-intensity);
    return conditions;
  };
}
