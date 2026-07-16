// Small math toolkit: seeded RNG, value-noise/fbm, and frame-rate independent dampening.
import * as THREE from 'three';

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const map = (v, a, b, c, d) => c + ((v - a) * (d - c)) / (b - a);
export const smoothstep = (t) => t * t * (3 - 2 * t);

// Frame-rate independent exponential smoothing (three exposes this; re-export for convenience).
export const damp = (a, b, lambda, dt) => THREE.MathUtils.damp(a, b, lambda, dt);
export const deg = (d) => (d * Math.PI) / 180;

// Deterministic PRNG (mulberry32).
export function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Integer hash -> [0,1), deterministic per (cell, seed).
function hash2(ix, iz, seed) {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263) + Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// 2D value noise with smooth interpolation.
export function valueNoise2D(x, z, seed) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const v00 = hash2(ix, iz, seed), v10 = hash2(ix + 1, iz, seed);
  const v01 = hash2(ix, iz + 1, seed), v11 = hash2(ix + 1, iz + 1, seed);
  const u = smoothstep(fx), v = smoothstep(fz);
  return lerp(lerp(v00, v10, u), lerp(v01, v11, u), v);
}

// Fractal brownian motion (layered noise) -> [0,1].
export function fbm2D(x, z, seed, { octaves = 5, frequency = 1, lacunarity = 2, gain = 0.5 } = {}) {
  let amp = 0.5, freq = frequency, sum = 0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2D(x * freq, z * freq, (seed + i * 101) | 0);
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return sum / norm;
}

// Smooth minimum for blending mounds; not strictly needed but handy for terrain ridges.
export function ridge(x, z, seed) {
  const n = fbm2D(x, z, seed);
  return 1 - Math.abs(2 * n - 1); // ridged
}
