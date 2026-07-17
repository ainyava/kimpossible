// First-person controller: pointer lock + mouse look, WASD movement with acceleration,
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

  function onMouseMove(e) {
    if (!state.pointerLocked) return;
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
    if (!state.pointerLocked) document.documentElement.requestPointerLock?.();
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
    const speed = state.player.sprinting ? P.sprintSpeed : P.walkSpeed;

    _desired.set(0, 0, 0)
      .addScaledVector(_forward, fwd)
      .addScaledVector(_right, strafe);
    const moving = _desired.lengthSq() > 0.0001;
    if (moving) _desired.normalize().multiplyScalar(speed);

    const accel = state.player.onGround ? P.accel : P.airAccel;
    vel.x = dampTo(vel.x, _desired.x, accel, dt);
    vel.z = dampTo(vel.z, _desired.z, accel, dt);
    state.player.moving = moving && state.player.onGround;

    // gravity + jump (disabled while climbing ladder)
    const onLadder = station?.surfaces?.onLadder(p.x, p.z, p.y) ?? false;
    const climbing = onLadder && (k.has('KeyW') || k.has('KeyS') || k.has('ArrowUp') || k.has('ArrowDown'));
    state.player.climbing = climbing;

    if (climbing) {
      const up = k.has('KeyW') || k.has('ArrowUp');
      const down = k.has('KeyS') || k.has('ArrowDown');
      if (up && !down) vel.y = P.climbSpeed;
      else if (down && !up) vel.y = -P.climbSpeed;
      else vel.y = -P.ladderSlide;
      // keep the player centered on the ladder rails
      const lad = station.surfaces.ladder;
      p.x += (lad.x - p.x) * Math.min(1, 10 * dt);
      vel.x *= 0.25;
      vel.z *= 0.25;
    } else if (state.player.onGround && k.has('Space')) {
      vel.y = P.jumpSpeed;
    }

    if (!climbing) {
      vel.y -= P.gravity * dt;
      vel.y = Math.max(vel.y, -P.maxFall);
    }

    // integrate (xz), with water/edge keep-out + static object collision
    const canWalk = (x, z) =>
      heightAt(x, z) > CONFIG.world.waterLevel - 0.4 &&
      Math.abs(x) < CONFIG.world.size - 6 &&
      Math.abs(z) < CONFIG.world.size - 6;

    if (collision) {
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
    p.y += vel.y * dt;

    let groundY = station?.surfaces?.supportY(p.x, p.z) ?? heightAt(p.x, p.z);
    if (onLadder) {
      const top = station.surfaces.ladder.topY;
      if (p.y >= top - 0.2) groundY = Math.max(groundY, top);
    }
    if (p.y <= groundY) { p.y = groundY; vel.y = 0; state.player.onGround = true; }
    else state.player.onGround = false;

    camera.position.set(p.x, p.y + P.eyeHeight, p.z);
  }

  function dispose() {
    document.removeEventListener('mousemove', onMouseMove);
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('keyup', onKeyUp);
    document.removeEventListener('pointerlockchange', onLockChange);
  }

  return { lock, update, dispose };
}

// velocity-style approach toward target by accel (not exponential damp) for snappy ground feel.
function dampTo(current, target, accel, dt) {
  const delta = target - current;
  const move = accel * dt;
  if (Math.abs(delta) <= move) return target;
  return current + Math.sign(delta) * move;
}
