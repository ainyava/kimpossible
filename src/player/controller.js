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
  const offset = new THREE.Vector3();
  let distance = 4.1, lastMode, transition = 0;
  let jumpUntil = -Infinity, groundedUntil = -Infinity;

  function follow(dt, speed = 0) {
    const player = state.player;
    const car = state.mode === MODE.CAR;
    if (lastMode !== state.mode) {
      transition = lastMode && focus.distanceTo(player.pos) < 6 ? .42 : 0;
      offset.copy(focus).sub(player.pos).setY(0);
      lastMode = state.mode;
    }
    const height = player.pos.y + (car ? 1.55 : 1.22);
    transition = Math.max(0, transition - dt);
    const weight = (transition / .42) ** 2;
    focus.x = player.pos.x + offset.x * weight;
    focus.z = player.pos.z + offset.z * weight;
    focus.y = clamp(damp(focus.y, height, 14, dt), height - .35, height + .35);
    camera.up.set(0, 1, 0);
    camera.fov = damp(camera.fov, 72 + speed * .4, 5, dt);
    camera.updateProjectionMatrix();
    back.set(0, 0, 1).applyQuaternion(camera.quaternion);
    let limit = car ? 6.2 + speed * .055 : 4.1;
    let clearance = Infinity;
    const deck = station?.surfaces;
    for (let d = 0.2; d <= Math.max(distance, limit); d += 0.15) {
      const x = focus.x + back.x*d, y = focus.y + back.y*d, z = focus.z + back.z*d;
      const underRoof = deck?.onDeck?.(x, z);
      if (collision?.blocksCamera?.(x, y, z) ||
          (underRoof && (Math.abs(y - deck.deckTop + .2) < .42 ||
           (focus.y < deck.deckTop + 3.2 && y > deck.deckTop + 3))) ||
          heightAt(x, z) > y - .25) {
        clearance = Math.max(.18, d - .2);
        break;
      }
    }
    distance = Math.min(clearance, damp(distance, limit, 7, dt));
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
    if (e.code === 'Space' && !e.repeat && state.mode === MODE.ROAM)
      jumpUntil = state.time + .13;
    state.keys.add(e.code);
    if (e.code === 'Space') e.preventDefault();
  }
  function onKeyUp(e) { state.keys.delete(e.code); }
  function onLockChange() {
    state.pointerLocked = (document.pointerLockElement != null);
  }

  function clearInput() {
    state.keys.clear();
    jumpUntil = -Infinity;
  }
  document.defaultView?.addEventListener('blur', clearInput);
  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
  document.addEventListener('pointerlockchange', onLockChange);

  function lock() {
    if (!state.pointerLocked || state.mode === MODE.CAR) document.documentElement.requestPointerLock?.()?.catch(() => { // Browser may require a fresh click after Escape.
    });
  }

  function update(dt) {
    if (state.mode !== MODE.ROAM) {
      state.player.moving = false;
      return;
    }

    camera.rotation.set(state.player.pitch, state.player.yaw, 0, 'YXZ');

    if (state.player.sitting) return follow(dt);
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

    // Limit acceleration along the whole vector so diagonal starts take the same time.
    const accel = flying ? 34 : state.player.onGround ? (moving ? P.accel : 42) : P.airAccel;
    _desired.sub(vel).setY(0).clampLength(0, accel * dt);
    vel.add(_desired);
    if (state.player.onGround) groundedUntil = state.time + .09;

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
    } else if (state.time <= groundedUntil && state.time <= jumpUntil) {
      groundedUntil = jumpUntil = -Infinity;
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
    } else if (p.y <= groundY || (state.player.onGround && !climbing && vel.y <= 0 &&
               p.y - groundY <= Math.hypot(vel.x, vel.z) * dt * .7)) { p.y = groundY; vel.y = 0; state.player.onGround = true; }
    else state.player.onGround = false;

    const pace = Math.hypot(vel.x, vel.z);
    state.player.moving = state.player.onGround && pace > .15;
    if (climbing) state.player.facing = -Math.PI / 2;
    else if (pace > .15) state.player.facing = Math.atan2(-vel.x, -vel.z);
    return follow(dt, Math.max(0, pace - P.walkSpeed));
  }

  function dispose() {
    document.defaultView?.removeEventListener('blur', clearInput);
    document.removeEventListener('mousemove', onMouseMove);
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('keyup', onKeyUp);
    document.removeEventListener('pointerlockchange', onLockChange);
  }

  function driveCamera(dt, yaw, speed) {
    groundedUntil = jumpUntil = -Infinity;
    const delta = yaw - state.player.yaw;
    state.player.yaw += damp(0, Math.atan2(Math.sin(delta),Math.cos(delta)), 12, dt);
    state.player.pitch = damp(state.player.pitch, -.32, 8, dt);
    camera.rotation.set(state.player.pitch, state.player.yaw, 0, 'YXZ');
    follow(dt, speed);
  }
  return { lock, update, dispose, driveCamera };
}
