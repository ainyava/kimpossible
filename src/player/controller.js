// Third-person controller: pointer lock + mouse look, WASD movement with acceleration,
// sprint, jump, gravity and terrain follow. Drives the camera in ROAM mode. Mouse deltas
// also feed the coaster ride-look angles (camYaw/camPitch) so look works in both modes.
import * as THREE from 'three';
import { state, MODE } from '../state.js';
import { CONFIG } from '../config.js';
import { clamp, damp } from '../utils/math.js';

const SENS = 0.0022;
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _desired = new THREE.Vector3();

export function createController(camera, { heightAt, collision, station }) {
  const dom = document.body;
  const P = CONFIG.player;
  const focus = new THREE.Vector3(), back = new THREE.Vector3();
  let distance = 4.1;

  function follow(dt) {
    const player = state.player;
    focus.copy(player.pos);
    focus.y += 1.22;
    back.set(0, 0, 1).applyQuaternion(camera.quaternion);
    let limit = state.mode === MODE.CAR ? 6.5 : 4.1;
    const deck = station?.surfaces;
    for (let d = 0.2; d <= limit; d += 0.15) {
      const x = focus.x + back.x*d, y = focus.y + back.y*d, z = focus.z + back.z*d;
      const underRoof = deck?.onDeck?.(x, z);
      if (collision?.blocksCamera?.(x, y, z) ||
          (underRoof && (Math.abs(y - deck.deckTop + .2) < .42 ||
           (focus.y < deck.deckTop + 3.2 && y > deck.deckTop + 3))) ||
          (back.y < .25 && heightAt(x, z) > y - .25)) {
        limit = Math.max(.18, d - .2);
        break;
      }
    }
    distance = Math.min(limit, damp(distance, limit, 7, dt));
    camera.position.copy(focus).addScaledVector(back, distance);
    return distance;
  }

  function onMouseMove(e) {
    if (!state.pointerLocked || state.mode === MODE.CAR) return;
    const dx = e.movementX || 0, dy = e.movementY || 0;
    state.player.yaw -= dx * SENS;
    state.player.pitch -= dy * SENS;
    state.player.pitch = clamp(state.player.pitch, -1.2, 1.2);
    state.coaster.camYaw -= dx * SENS * 0.8;
    state.coaster.camPitch = clamp(state.coaster.camPitch - dy * SENS * 0.8, -0.7, 0.6);
  }
  function onKeyDown(e) {
    state.keys.add(e.code);
    if (e.code === 'Space') e.preventDefault();
  }
  function onKeyUp(e) { state.keys.delete(e.code); }
  function onLockChange() {
    state.pointerLocked = (document.pointerLockElement != null);
  }

  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
  document.addEventListener('pointerlockchange', onLockChange);

  function lock() {
    if (!state.pointerLocked || state.mode === MODE.CAR) document.documentElement.requestPointerLock?.();
  }

  function update(dt) {
    if (state.mode !== MODE.ROAM) {
      state.player.moving = false;
      return;
    }

    // Camera orientation from yaw/pitch. Reset up + fov (coaster mode tilts both).
    camera.up.set(0, 1, 0);
    camera.fov = damp(camera.fov, 72, 5, dt);
    camera.updateProjectionMatrix();
    camera.rotation.set(state.player.pitch, state.player.yaw, 0, 'YXZ');

    const k = state.keys;
    const p = state.player.pos;
    const vel = state.player.vel;
    const fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const strafe = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);

    _forward.set(-Math.sin(state.player.yaw), 0, -Math.cos(state.player.yaw));
    _right.set(Math.cos(state.player.yaw), 0, -Math.sin(state.player.yaw));

    state.player.sprinting = k.has('ShiftLeft') || k.has('ShiftRight');
    const flying = state.player.rocket && !state.player.onGround;
    const speed = flying ? 16 : state.player.sprinting ? P.sprintSpeed : P.walkSpeed;

    _desired.set(0, 0, 0)
      .addScaledVector(_forward, fwd)
      .addScaledVector(_right, strafe);
    const moving = _desired.lengthSq() > 0.0001;
    if (moving) _desired.normalize().multiplyScalar(speed);

    const accel = flying ? 34 : state.player.onGround ? P.accel : P.airAccel;
    vel.x = dampTo(vel.x, _desired.x, accel, dt);
    vel.z = dampTo(vel.z, _desired.z, accel, dt);
    state.player.moving = moving && state.player.onGround;

    // gravity + jump (disabled while climbing ladder)
    const onLadder = station?.surfaces?.onLadder(p.x, p.z, p.y) ?? false;
    const ladder = station?.surfaces?.ladder;
    const climbing = onLadder && (p.y < ladder.topY || fwd < 0) &&
      (fwd > 0 || !state.player.onGround || p.y >= ladder.topY) &&
      (fwd !== 0 || state.player.climbing) && !k.has('Space');
    state.player.climbing = climbing;

    if (climbing) {
      vel.y = fwd * P.climbSpeed;
      const grip = Math.min(1, 12 * dt);
      p.x += (ladder.x - p.x) * grip;
      p.z += (ladder.z - p.z) * grip;
      vel.x = vel.z = 0;
    } else if (state.player.onGround && k.has('Space')) {
      vel.y = P.jumpSpeed;
    }

    if (state.player.rocket && !climbing && (flying || k.has('Space'))) {
      const thrust = Number(k.has('Space')) - Number(k.has('KeyQ'));
      vel.y = damp(vel.y, thrust * 10, 10, dt);
      if (p.y >= 85) vel.y = Math.min(0, vel.y);
    } else if (!climbing) {
      vel.y -= P.gravity * dt;
      vel.y = Math.max(vel.y, -P.maxFall);
    }

    // integrate (xz), with water/edge keep-out + static object collision
    const canWalk = (x, z) =>
      (flying || heightAt(x, z) > CONFIG.world.waterLevel - 0.4) &&
      Math.abs(x) < CONFIG.world.size - 6 &&
      Math.abs(z) < CONFIG.world.size - 6;

    const aboveForest = flying && p.y > heightAt(p.x,p.z) + 22;
    if (collision && !aboveForest) {
      const dx = vel.x * dt;
      if (canWalk(p.x + dx, p.z)) {
        p.x += dx;
        collision.resolve(p, P.radius);
        if (!canWalk(p.x, p.z)) { p.x -= dx; vel.x = 0; }
      } else vel.x = 0;

      const dz = vel.z * dt;
      if (canWalk(p.x, p.z + dz)) {
        p.z += dz;
        collision.resolve(p, P.radius);
        if (!canWalk(p.x, p.z)) { p.z -= dz; vel.z = 0; }
      } else vel.z = 0;
    } else {
      const nx = p.x + vel.x * dt;
      const nz = p.z + vel.z * dt;
      if (canWalk(nx, nz)) { p.x = nx; p.z = nz; }
      else { vel.x = 0; vel.z = 0; }
    }
    // Test the feet before falling so a long frame cannot skip a landing.
    let groundY = station?.surfaces?.supportY(p.x, p.z, p.y) ?? heightAt(p.x, p.z);
    groundY = Math.max(groundY, collision?.landingY(p, P.radius) ?? -Infinity);
    if (flying) groundY = Math.max(groundY, CONFIG.world.waterLevel + .2);
    p.y += vel.y * dt;
    if (climbing && p.y >= ladder.topY) {
      p.set(station.surfaces.deckBounds.minX + P.radius + 0.02, ladder.topY, ladder.z);
      groundY = ladder.topY;
      state.player.climbing = false;
    }
    if (flying && p.y <= groundY && heightAt(p.x,p.z) < CONFIG.world.waterLevel) {
      p.y = groundY;
      vel.y = 0;
    } else if (p.y <= groundY) { p.y = groundY; vel.y = 0; state.player.onGround = true; }
    else state.player.onGround = false;

    if (climbing) state.player.facing = -Math.PI / 2;
    else if (moving) state.player.facing = Math.atan2(-_desired.x, -_desired.z);
    return follow(dt);
  }

  function dispose() {
    document.removeEventListener('mousemove', onMouseMove);
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('keyup', onKeyUp);
    document.removeEventListener('pointerlockchange', onLockChange);
  }

  function driveCamera(dt, yaw) {
    const delta = yaw - state.player.yaw;
    state.player.yaw += damp(0, Math.atan2(Math.sin(delta),Math.cos(delta)), 12, dt);
    state.player.pitch = damp(state.player.pitch, -.32, 8, dt);
    camera.rotation.set(state.player.pitch, state.player.yaw, 0, 'YXZ');
    follow(dt);
  }
  return { lock, update, dispose, driveCamera };
}

// velocity-style approach toward target by accel (not exponential damp) for snappy ground feel.
function dampTo(current, target, accel, dt) {
  const delta = target - current;
  const move = accel * dt;
  if (Math.abs(delta) <= move) return target;
  return current + Math.sign(delta) * move;
}
