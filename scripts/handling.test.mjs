import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, PerspectiveCamera, Scene } from 'three';
import { createController } from '../src/player/controller.js';
import { createVehicles } from '../src/player/vehicles.js';
import { createCollisionWorld } from '../src/player/collision.js';
import { MODE, state } from '../src/state.js';

const flat = () => 0;
const dt = 1 / 60;

test('diagonal and straight starts accelerate equally', () => {
  globalThis.document = { addEventListener() {}, removeEventListener() {} };
  const controller = createController(new PerspectiveCamera(), { heightAt: flat });
  state.keys.add('KeyW');
  controller.update(dt);
  const straight = state.player.vel.length();
  assert.ok(straight > 0);
  state.player.vel.setScalar(0);
  state.keys.add('KeyD');
  controller.update(dt);
  assert.ok(Math.abs(state.player.vel.length() - straight) < 1e-8);
  state.keys.clear();
  controller.dispose();
});

test('arrow controls steer, brake overrides throttle, and exit restores walking', () => {
  const vehicles = createVehicles(new Scene(), flat, createCollisionWorld(),
    { driveCamera() {} }, { send() {} }, { group: new Group(), animate() {} });
  state.player.pos.copy(vehicles.car.position);
  vehicles.interact();
  assert.equal(state.mode, MODE.CAR);
  state.keys.add('ArrowUp');
  state.keys.add('ArrowLeft');
  for (let i = 0; i < 30; i++) vehicles.update(dt);
  assert.ok(vehicles.car.position.z > 4);
  assert.ok(vehicles.car.rotation.y > Math.PI);
  state.keys.add('Space');
  for (let i = 0; i < 30; i++) vehicles.update(dt);
  assert.equal(vehicles.update(dt), 0);
  state.keys.clear();
  vehicles.interact();
  assert.equal(state.mode, MODE.ROAM);
});
