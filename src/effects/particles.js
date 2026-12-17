// Particle systems: wind-blown leaves (follow the player), glowing fireflies, and campfire
// smoke + embers. All driven by the shared wind state.
import * as THREE from 'three';
import { spriteTexture } from '../utils/assets.js';
import { windState } from './wind.js';

export function createParticles(scene) {
  const leaves = makeLeaves();
  const fireflies = makeFireflies();
  const smoke = makeSmoke();
  scene.add(leaves.points, fireflies.points, smoke.points);

  return { leaves, fireflies, smoke, update };
}

function update(dt, ctx) {
  this.leaves.step(dt, ctx);
  this.fireflies.step(dt, ctx);
  this.smoke.step(dt, ctx);
}

// ---- Leaves ----
function makeLeaves() {
  const COUNT = 260;
  const pos = new Float32Array(COUNT * 3);
  const col = new Float32Array(COUNT * 3);
  const vel = new Float32Array(COUNT * 3);
  const palette = ['#d98b3a', '#c0561f', '#e3a82d', '#8a5a1f', '#b3c24a'];
  const c = new THREE.Color();
  for (let i = 0; i < COUNT; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 80;
    pos[i * 3 + 1] = Math.random() * 30 + 2;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 80;
    vel[i * 3] = (Math.random() - 0.5) * 0.4;
    vel[i * 3 + 1] = -0.3 - Math.random() * 0.4;
    vel[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
    c.set(palette[(Math.random() * palette.length) | 0]);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.42, map: spriteTexture(), vertexColors: true, transparent: true, alphaTest: 0.4,
    depthWrite: false, sizeAttenuation: true, opacity: 0.95,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  const _p = new THREE.Vector3();
  function step(dt, { playerPos, heightAt }) {
    const wx = windState.dir.x, wz = windState.dir.z, wmag = windState.strength;
    for (let i = 0; i < COUNT; i++) {
      const ix = i * 3;
      pos[ix] += (vel[ix] + wx * 1.6) * dt + Math.sin(performance.now() * 0.001 + i) * 0.02;
      pos[ix + 1] += vel[ix + 1] * dt;
      pos[ix + 2] += (vel[ix + 2] + wz * 1.6) * dt;
      _p.set(pos[ix] + playerPos.x, pos[ix + 1], pos[ix + 2] + playerPos.z);
      const groundY = heightAt(_p.x, _p.z);
      if (_p.y < groundY + 0.3 || _p.distanceTo(playerPos) > 55) {
        // respawn above the player
        pos[ix] = (Math.random() - 0.5) * 70;
        pos[ix + 1] = 20 + Math.random() * 25;
        pos[ix + 2] = (Math.random() - 0.5) * 70;
      }
    }
    points.position.set(playerPos.x, 0, playerPos.z);
    geo.attributes.position.needsUpdate = true;
    mat.opacity = 0.4 + Math.min(wmag, 1) * 0.6;
  }
  return { points, step };
}

// ---- Fireflies (near campfire / scattered, additive glow) ----
function makeFireflies() {
  const COUNT = 80;
  const pos = new Float32Array(COUNT * 3);
  const phase = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 30;
    pos[i * 3 + 1] = 1 + Math.random() * 4;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 30;
    phase[i] = Math.random() * Math.PI * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.3, map: spriteTexture('rgba(255,240,150,1)', 'rgba(255,240,150,0)'),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  function step(dt, { campfirePos, night }) {
    const t = performance.now() * 0.001;
    for (let i = 0; i < COUNT; i++) {
      const ix = i * 3;
      phase[i] += dt * (0.5 + (i % 3) * 0.2);
      pos[ix] = campfirePos.x + Math.sin(phase[i]) * (4 + (i % 5));
      pos[ix + 1] = campfirePos.y + 1 + Math.sin(phase[i] * 1.7 + i) * 1.2 + 1.2;
      pos[ix + 2] = campfirePos.z + Math.cos(phase[i] * 0.9) * (4 + (i % 4));
    }
    mat.opacity = (0.12 + 0.65 * night) * (1 + Math.sin(t * 2) * 0.25);
    geo.attributes.position.needsUpdate = true;
  }
  return { points, step };
}

// ---- Campfire smoke + embers ----
function makeSmoke() {
  const COUNT = 48;
  const pos = new Float32Array(COUNT * 3);
  const life = new Float32Array(COUNT);
  const seed = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) { life[i] = Math.random() * 3; seed[i] = Math.random(); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    size: 1.1, map: spriteTexture('rgba(120,120,120,0.5)', 'rgba(120,120,120,0)'),
    transparent: true, depthWrite: false, sizeAttenuation: true, opacity: 0.5,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  function step(dt, { campfirePos }) {
    for (let i = 0; i < COUNT; i++) {
      life[i] -= dt;
      const ix = i * 3;
      if (life[i] <= 0) {
        life[i] = 2 + Math.random() * 2;
        pos[ix] = campfirePos.x + (Math.random() - 0.5) * 0.5;
        pos[ix + 1] = campfirePos.y + 0.4;
        pos[ix + 2] = campfirePos.z + (Math.random() - 0.5) * 0.5;
      } else {
        pos[ix] += Math.sin(life[i] * 2 + seed[i] * 6) * 0.4 * dt + windState.dir.x * 0.6 * dt;
        pos[ix + 1] += (1.0 + seed[i]) * dt;
        pos[ix + 2] += Math.cos(life[i] * 2 + seed[i] * 6) * 0.4 * dt + windState.dir.z * 0.6 * dt;
      }
    }
    geo.attributes.position.needsUpdate = true;
  }
  return { points, step };
}
