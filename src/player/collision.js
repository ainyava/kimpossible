// Static circle colliders in XZ with a spatial hash for fast queries.
// Used by the player controller to slide along trees, props, track supports, etc.
import { CONFIG } from '../config.js';

const CELL = 14;

export function createCollisionWorld() {
  const circles = [];
  const grid = new Map();

  function bucket(x, z) {
    return `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  }

  function add(x, z, r, top = Infinity, bottom = -Infinity, halfX = 0, halfZ = 0) {
    const c = { x, z, r, top, bottom, halfX, halfZ };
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
        if (pos.y >= c.top - 1e-6 || pos.y + CONFIG.player.eyeHeight + 0.1 <= c.bottom) return;
        // Closest point on a horizontal rail, or the center of a post.
        const dx = pos.x - Math.max(c.x - c.halfX, Math.min(pos.x, c.x + c.halfX));
        const dz = pos.z - Math.max(c.z - c.halfZ, Math.min(pos.z, c.z + c.halfZ));
        const minD = pr + c.r;
        const distSq = dx * dx + dz * dz;
        if (distSq >= minD * minD) return;
        if (distSq < 1e-10) {
          if (c.halfX) pos.z += minD;
          else pos.x += minD;
          hit = true;
          return;
        }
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
    landingY(pos, pr) {
      let floor = -Infinity;
      forEachNearby(pos.x, pos.z, c => {
        if (c.top <= pos.y + 1e-6 &&
            Math.hypot(Math.max(0, Math.abs(pos.x - c.x) - c.halfX),
                       Math.max(0, Math.abs(pos.z - c.z) - c.halfZ)) < c.r + pr)
          floor = Math.max(floor, c.top);
      });
      return floor;
    },
    blocksCamera(x, y, z) {
      let blocked = false;
      forEachNearby(x, z, c => {
        if (y < c.bottom - 0.2 || y > c.top + 0.2) return;
        const dx = Math.max(0, Math.abs(x - c.x) - c.halfX);
        const dz = Math.max(0, Math.abs(z - c.z) - c.halfZ);
        if (dx * dx + dz * dz < (c.r + 0.2) ** 2) blocked = true;
      });
      return blocked;
    },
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
