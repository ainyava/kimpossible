import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { createCollisionWorld } from '../src/player/collision.js';
import { createController } from '../src/player/controller.js';
import { state } from '../src/state.js';

test('mast blocks at ground level and supports a fall without pushing sideways', () => {
  const collision = createCollisionWorld();
  collision.add(0, 0, 0.16, 5);
  const p = state.player.pos;
  p.set(0.1, 0, 0);
  collision.resolve(p, 0.45);
  assert.equal(p.x, 0.61);
  globalThis.document = { addEventListener() {}, removeEventListener() {} };
  const controller = createController(new PerspectiveCamera(), { collision, heightAt: () => 0 });
  p.set(0.1, 5.2, 0);
  state.player.vel.set(0, -30, 0);
  controller.update(1 / 30);
  controller.update(1 / 30);
  assert.deepEqual(p.toArray(), [0.1, 5, 0]);
  controller.dispose();
});

test('rail blocks on deck and allows passage underneath and through the opening', () => {
  const collision = createCollisionWorld();
  collision.add(0, 2, 0.07, 6.1, 5, 0, 1);
  const p = { x: 0.2, y: 0, z: 2 };
  collision.resolve(p, 0.45);
  assert.equal(p.x, 0.2);
  p.y = 5;
  collision.resolve(p, 0.45);
  assert.equal(p.x, 0.52);
  p.x = p.z = 0;
  collision.resolve(p, 0.45);
  assert.equal(p.x, 0);
});

test('holding forward clears the ladder and walks onto the deck', () => {
  globalThis.document = { addEventListener() {}, removeEventListener() {} };
  const surfaces = {
    ladder: { x: -0.12, z: 0, topY: 4 },
    deckBounds: { minX: 0 },
    onLadder: x => Math.abs(x + 0.12) <= 0.55,
    supportY: (x, z, y) => x >= 0 && y >= 4 ? 4 : 0,
  };
  const controller = createController(new PerspectiveCamera(), {
    station: { surfaces }, heightAt: () => 0,
  });
  state.player.pos.set(-0.12, 0, 0);
  state.player.vel.set(0, 0, 0);
  state.player.yaw = -Math.PI / 2;
  state.keys.add('KeyW');
  for (let i = 0; i < 110; i++) controller.update(1 / 60);
  assert.equal(state.player.pos.y, 4);
  assert.ok(state.player.pos.x > 1);
  assert.equal(state.player.climbing, false);
  state.keys.clear();
  controller.dispose();
});

test('follow camera pulls forward before a post and eases back into orbit', () => {
  globalThis.document = { addEventListener() {}, removeEventListener() {} };
  const collision = createCollisionWorld();
  collision.add(0, 2, .2, 4);
  const camera = new PerspectiveCamera();
  const controller = createController(camera, { collision, heightAt: () => 0 });
  state.player.pos.set(0, 0, 0);
  state.player.vel.set(0, 0, 0);
  state.player.pitch = 0;
  state.player.yaw = 0;
  controller.update(1 / 60);
  assert.ok(camera.position.z > 1 && camera.position.z < 1.6);
  state.player.yaw = Math.PI;
  controller.update(1 / 60);
  assert.ok(camera.position.z < -1 && camera.position.z > -4);
  for (let i = 0; i < 60; i++) controller.update(1 / 60);
  assert.ok(camera.position.z < -4);
  controller.dispose();
});
