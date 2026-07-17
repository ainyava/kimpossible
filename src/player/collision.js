// Static circle colliders in XZ with a spatial hash for fast queries.
// Used by the first-person controller to slide along trees, props, track supports, etc.
import { CONFIG } from '../config.js';

const CELL = 14;

export function createCollisionWorld() {
  const circles = [];
  const grid = new Map();

  function bucket(x, z) {
    return `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  }

  function add(x, z, r) {
    const c = { x, z, r };
    const idx = circles.length;
    circles.push(c);
    const key = bucket(x, z);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(idx);
    return c;
  }

  function forEachNearby(x, z, fn) {
    const ix = Math.floor(x / CELL);
    const iz = Math.floor(z / CELL);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = grid.get(`${ix + dx},${iz + dz}`);
        if (!list) continue;
        for (const i of list) fn(circles[i]);
      }
    }
  }

  function resolve(pos, pr) {
    for (let pass = 0; pass < 3; pass++) {
      let hit = false;
      forEachNearby(pos.x, pos.z, (c) => {
        const dx = pos.x - c.x;
        const dz = pos.z - c.z;
        const minD = pr + c.r;
        const distSq = dx * dx + dz * dz;
        if (distSq >= minD * minD || distSq < 1e-10) return;
        const dist = Math.sqrt(distSq);
        const push = minD - dist;
        pos.x += (dx / dist) * push;
        pos.z += (dz / dist) * push;
        hit = true;
      });
      if (!hit) break;
    }
  }

  function moveAxis(pos, delta, pr, axis) {
    if (Math.abs(delta) < 1e-8) return 0;
    const before = axis === 'x' ? pos.x : pos.z;
    if (axis === 'x') pos.x += delta;
    else pos.z += delta;
    resolve(pos, pr);
    return (axis === 'x' ? pos.x : pos.z) - before;
  }

  return {
    add,
    count: () => circles.length,
    resolve,
    move(pos, vel, dt, pr = CONFIG.player.radius) {
      const dx = moveAxis(pos, vel.x * dt, pr, 'x');
      const dz = moveAxis(pos, vel.z * dt, pr, 'z');
      if (Math.abs(dx) < Math.abs(vel.x * dt) * 0.05) vel.x = 0;
      if (Math.abs(dz) < Math.abs(vel.z * dt) * 0.05) vel.z = 0;
    },
  };
}
