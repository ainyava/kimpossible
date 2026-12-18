// Global, mutable game state. A single shared object each subsystem reads/writes.
// Kept tiny and importable to avoid prop-drilling through the render loop.

import * as THREE from 'three';

export const MODE = { ROAM: 'roam', CAR: 'car', COASTER: 'coaster' };

export const state = {
  started: false,        // user clicked Play (pointer locked + audio unlocked)
  mode: MODE.ROAM,
  time: 0,               // seconds since start
  pointerLocked: false,

  // local player (camera rig). position is the feet position; eye = pos + eyeHeight.
  player: {
    pos: new THREE.Vector3(0, 0, 0),
    vel: new THREE.Vector3(),
    yaw: 0,
    facing: Math.PI,
    pitch: -0.22,
    onGround: true,
    climbing: false,
    sprinting: false,
    moving: false,
    sitting: false,
    emote: null,
    rocket: false,
    color: '#7cf0c0',
    name: 'You',
  },

  // coaster
  coaster: {
    t: 0.0,               // position along the loop [0,1)
    speed: 0.0,           // m/s-ish along track
    driverId: null,       // who is driving (myId or a peer id); null = local sim
    boarded: false,       // is the local player in the cart
    camYaw: 0,            // independent look while riding
    camPitch: 0,
    lean: 0,              // current visual lean
  },

  // networking
  net: {
    id: null,
    connected: false,
    relayUp: false,
    peers: new Map(),     // id -> { snap, lastSeen, obj: Avatar }
  },

  // inputs
  keys: new Set(),

  // nearest interactable (for prompt display + E handling)
  interact: { type: null, data: null },

  // modules register themselves here so the loop can tick them
  terrain: null,         // exposes heightAt(x,z)
  wind: null,            // exposes strength vector
  audio: null,
};

export function setMode(mode) {
  state.mode = mode;
}
