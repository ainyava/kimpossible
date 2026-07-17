// Loader setup + procedural PBR texture generators.
//
// The game leans on a realistic PBR look. Where a real CC0 asset is present and fetchable
// we use it; otherwise we generate high-quality textures procedurally so the world always
// boots (offline, no CDN). GLTF/HDR loaders are configured with Draco + KTX2 support so
// compressed CC0 models load too, with graceful failure -> procedural fallback.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { fbm2D } from './math.js';

let _gltf, _rgbe, _ready = false;

function ensureLoaders(renderer) {
  if (!_ready) {
    const draco = new DRACOLoader();
    // Google-hosted Draco decoder (reliable CDN). Used only if a fetched glb is compressed.
    draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
    const ktx2 = new KTX2Loader().setTranscoderPath('https://cdn.jsdelivr.net/npm/three@0.185.1/examples/jsm/libs/basis/');
    if (renderer) ktx2.detectSupport(renderer);
    _gltf = new GLTFLoader();
    _gltf.setDRACOLoader(draco);
    _gltf.setKTX2Loader(ktx2);
    _rgbe = new RGBELoader();
    _ready = true;
  }
  return { gltf: _gltf, rgbe: _rgbe };
}

export function loadGLTF(url, renderer) {
  ensureLoaders(renderer);
  return new Promise((resolve) => {
    _gltf.load(
      url,
      (d) => resolve(d.scene || d.scenes[0] || null),
      undefined,
      (e) => { console.warn('[assets] GLTF load failed:', url, e?.message || e); resolve(null); }
    );
  });
}

export function loadHDR(url) {
  ensureLoaders();
  return new Promise((resolve) => {
    _rgbe.load(
      url,
      (t) => resolve(t),
      undefined,
      (e) => { console.warn('[assets] HDR load failed:', url, e?.message || e); resolve(null); }
    );
  });
}

// ---------- procedural textures ----------

function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v) | 0;

export function canvasTexture(w, h, draw, { repeat = 1, srgb = true, aniso = 8 } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = aniso;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Build a height field [0,1] on a canvas (used to derive both color shading and a normal map).
function heightCanvas(size, seed) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm2D(x * 0.05, y * 0.05, seed, { octaves: 5 });
      const grain = fbm2D(x * 0.5, y * 0.5, seed + 9, { octaves: 2 }) * 0.12;
      const v = clamp255((n + grain) * 255);
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// Sobel bump -> tangent-space normal map from a grayscale height canvas.
function bumpToNormal(heightCanvas, size, strength = 1.6) {
  const src = heightCanvas.getContext('2d').getImageData(0, 0, size, size).data;
  const out = document.createElement('canvas');
  out.width = out.height = size;
  const ctx = out.getContext('2d');
  const img = ctx.createImageData(size, size);
  const at = (x, y) => src[(((y + size) % size) * size + ((x + size) % size)) * 4] / 255;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = at(x - 1, y - 1), t = at(x, y - 1), tr = at(x + 1, y - 1);
      const l = at(x - 1, y), r = at(x + 1, y);
      const bl = at(x - 1, y + 1), b = at(x, y + 1), br = at(x + 1, y + 1);
      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      const nx = -dx * strength, ny = -dy * strength;
      const len = Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      img.data[i] = clamp255(((nx / len) * 0.5 + 0.5) * 255);
      img.data[i + 1] = clamp255(((ny / len) * 0.5 + 0.5) * 255);
      img.data[i + 2] = clamp255(((1 / len) * 0.5 + 0.5) * 255);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(out);
}

// Terrain: blend grass/dirt/rock by height + slope-ish noise. Returns {map, normal, rough}.
export function groundTextures(repeat = 48, seed = 7) {
  const size = 256;
  const hc = heightCanvas(size, seed);
  const map = canvasTexture(size, size, (ctx, w, h) => {
    const H = hc.getContext('2d').getImageData(0, 0, w, h).data;
    const grass = hexToRgb('#3f7a2e'), grass2 = hexToRgb('#62a83c');
    const dirt = hexToRgb('#7a5a2c'), dirt2 = hexToRgb('#9a7a3a');
    const rock = hexToRgb('#807d75');
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const n = H[i] / 255;
        const patch = fbm2D(x * 0.12, y * 0.12, seed + 21, { octaves: 3 });
        let r, g, b;
        if (patch > 0.62) {
          // dirt patches
          const k = (patch - 0.62) / 0.38;
          r = lerp3(grass2, dirt, k, 0); g = lerp3(grass2, dirt, k, 1); b = lerp3(grass2, dirt, k, 2);
        } else {
          const k = n;
          r = lerp3(grass, grass2, k, 0); g = lerp3(grass, grass2, k, 1); b = lerp3(grass, grass2, k, 2);
        }
        // rocky speckle
        const rockN = fbm2D(x * 0.3, y * 0.3, seed + 40, { octaves: 2 });
        if (rockN > 0.7) { const k = (rockN - 0.7) / 0.3; r = lerp(r, rock[0], k); g = lerp(g, rock[1], k); b = lerp(b, rock[2], k); }
        img.data[i] = clamp255(r); img.data[i + 1] = clamp255(g); img.data[i + 2] = clamp255(b); img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, { repeat, srgb: true });
  const normal = bumpToNormal(hc, size, 1.8);
  normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
  normal.repeat.set(repeat, repeat);
  normal.anisotropy = 8;
  return { map, normal };
}

function lerp3(a, b, t, i) { return a[i] + (b[i] - a[i]) * t; }
const lerp = (a, b, t) => a + (b - a) * t;

// Vertical-streak bark texture for tree trunks.
export function barkTexture(repeat = 1) {
  return canvasTexture(128, 256, (ctx, w, h) => {
    const base = hexToRgb('#5a4327'), dark = hexToRgb('#3a2a17'), light = hexToRgb('#6f5536');
    ctx.fillStyle = '#4a3622'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) {
      const x = Math.random() * w, y = Math.random() * h;
      const len = 20 + Math.random() * 80;
      const n = fbm2D(x * 0.05, y * 0.02, 3, { octaves: 2 });
      const col = n > 0.55 ? dark : light;
      ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${0.25 + Math.random() * 0.3})`;
      ctx.lineWidth = 1 + Math.random() * 2.5;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (Math.random() - 0.5) * 4, y + len); ctx.stroke();
    }
    void base;
  }, { repeat, srgb: true });
}

// Soft blob foliage texture with alpha edges (for billboards / cluster planes).
export function foliageTexture(hex = '#4d7a39') {
  return canvasTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const c = hexToRgb(hex);
    for (let i = 0; i < 70; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 8 + Math.random() * 22;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      const shade = 0.7 + Math.random() * 0.5;
      grad.addColorStop(0, `rgba(${(c[0] * shade) | 0},${(c[1] * shade) | 0},${(c[2] * shade) | 0},0.95)`);
      grad.addColorStop(0.7, `rgba(${(c[0] * 0.8) | 0},${(c[1] * 0.8) | 0},${(c[2] * 0.8) | 0},0.5)`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }, { repeat: 1, srgb: true });
}

// Plank wood (coaster ties, cart body).
export function woodTexture(hex = '#7a5230', repeat = 1) {
  return canvasTexture(256, 128, (ctx, w, h) => {
    const base = hexToRgb(hex);
    ctx.fillStyle = hex; ctx.fillRect(0, 0, w, h);
    for (let p = 0; p < 4; p++) {
      const y = (p / 4) * h;
      ctx.fillStyle = `rgba(0,0,0,${0.08 + Math.random() * 0.08})`; ctx.fillRect(0, y, w, 2);
      for (let i = 0; i < 60; i++) {
        const x = Math.random() * w;
        ctx.strokeStyle = `rgba(${base[0] * 0.6 | 0},${base[1] * 0.6 | 0},${base[2] * 0.6 | 0},${0.2 + Math.random() * 0.3})`;
        ctx.lineWidth = 0.6 + Math.random();
        ctx.beginPath(); ctx.moveTo(x, y + Math.random() * 8); ctx.lineTo(x + (Math.random() - 0.5) * 6, y + h / 4 + Math.random() * 8); ctx.stroke();
      }
    }
  }, { repeat, srgb: true });
}

// Brushed metal (rails, supports, cart trim).
export function metalTexture(repeat = 1) {
  return canvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#8b9095'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 600; i++) {
      const y = Math.random() * h;
      ctx.strokeStyle = `rgba(${120 + Math.random() * 40 | 0},${125 + Math.random() * 40 | 0},${130 + Math.random() * 40 | 0},${Math.random() * 0.25})`;
      ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y + (Math.random() - 0.5) * 4); ctx.stroke();
    }
  }, { repeat, srgb: true });
}

// Soft round sprite texture for particles (leaves, pollen, fireflies).
export function spriteTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  return canvasTexture(64, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, inner); g.addColorStop(0.4, inner); g.addColorStop(1, outer);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2); ctx.fill();
  }, { repeat: 1, srgb: true });
}
