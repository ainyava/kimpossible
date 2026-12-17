// Photo billboards lining the coaster route. Images come from /assets/billboards/ (listed in
// manifest.json). If no manifest/photos are present, rich procedural "memory" placeholders are
// generated so the tour looks complete out of the box. As the cart approaches, the caption is
// surfaced via an onCaption callback and the nearest board is highlighted.
import * as THREE from 'three';
import { woodTexture, metalTexture, canvasTexture } from '../utils/assets.js';

const CAPTION_RANGE = 26;

export async function createBillboards(scene, { track, heightAt, onCaption, collision }) {
  const group = new THREE.Group();
  group.name = 'billboards';
  scene.add(group);

  const wood = new THREE.MeshStandardMaterial({ map: woodTexture('#5a3c20', 1), roughness: 0.9 });
  const metal = new THREE.MeshStandardMaterial({ map: metalTexture(1), roughness: 0.4, metalness: 0.8, color: 0xc9cdd2 });


  const photos = await loadPhotos();
  const N = photos?.length ?? 6;
  const boards = [];

  for (let i = 0; i < N; i++) {
    const t = (i + 0.5) / N;
    const fr = track.frameAt(t);
    const side = i % 2 === 0 ? 1 : -1;
    const offset = 9.5;
    const baseX = fr.pos.x + fr.bin.x * offset * side;
    const baseZ = fr.pos.z + fr.bin.z * offset * side;
    const groundY = heightAt(baseX, baseZ);

    const bg = new THREE.Group();
    // Position billboards at track level for better visibility
    const trackY = fr.pos.y;
    bg.position.set(baseX, trackY, baseZ);
    // face the track
    bg.lookAt(fr.pos.x, trackY + 2.2, fr.pos.z);

    const W = 5.2, H = 3.6;

    // Single support leg (track-style) - vertical, 90° to ground
    // Added separately from billboard group to maintain vertical orientation
    const legHeight = trackY - groundY;
    if (legHeight > 0.5) { // Only add leg if there's significant gap
      const footingMat = new THREE.MeshStandardMaterial({ color: 0x6b6258, roughness: 1, flatShading: true });

      // Main support column (vertical, 90° to ground)
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, legHeight, 7), metal);
      // Position leg at base center, vertical orientation
      leg.position.set(baseX, groundY + legHeight / 2, baseZ);
      leg.castShadow = true;
      group.add(leg); // Add to main group, not billboard group, to keep it vertical

      // Footing at base
      const footing = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.3, 0.8), footingMat);
      footing.position.set(baseX, groundY + 0.15, baseZ);
      footing.castShadow = true;
      group.add(footing);

      // Add collision for the support leg
      if (collision) collision.add(baseX, baseZ, 0.3);
    }

    // posts
    const posts = [];
    for (const px of [-W / 2 + 0.3, W / 2 - 0.3]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, H + 0.6, 7), wood);
      p.position.set(px, (H + 0.6) / 2, 0); p.castShadow = true; bg.add(p); posts.push(p);
    }
    // frame (back board)
    const frame = new THREE.Mesh(new THREE.BoxGeometry(W + 0.5, H + 0.5, 0.2), wood);
    frame.position.y = H / 2 + 0.6; frame.castShadow = frame.receiveShadow = true; bg.add(frame);
    // metal trim
    const trim = new THREE.Mesh(new THREE.BoxGeometry(W + 0.6, 0.18, 0.26), metal);
    trim.position.y = H + 0.85; bg.add(trim);
    const trimB = trim.clone(); trimB.position.y = 0.5; bg.add(trimB);

    // image plane (starts as placeholder, swapped when a real photo loads)
    const photo = photos ? photos[i] : null;
    const ph = photo || { year: placeholderYear(i), caption: 'Add your photo' };
    const imgMat = new THREE.MeshStandardMaterial({
      map: placeholderTexture(ph.year, ph.caption, i),
      roughness: 0.6, metalness: 0.0, emissive: 0x000000, emissiveIntensity: 0,
    });
    const image = new THREE.Mesh(new THREE.PlaneGeometry(W, H), imgMat);
    image.position.set(0, H / 2 + 0.6, 0.12);
    bg.add(image);

    // caption plaque
    const plaqueMat = new THREE.MeshStandardMaterial({
      map: captionTexture(ph.year, ph.caption), roughness: 0.7,
    });
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(W, 0.7), plaqueMat);
    plaque.position.set(0, -0.05, 0.16); bg.add(plaque);

    group.add(bg);
    if (collision) collision.add(baseX, baseZ, 1.2);
    const worldCenter = image.getWorldPosition(new THREE.Vector3());
    function display(source, metadata) {
      const ratio = source.width / source.height;
      const w = Math.min(6.6, 5.4 * ratio);
      const h = w / ratio;
      image.scale.set(w / W, h / H, 1);
      frame.scale.set((w + .5)/(W + .5), (h + .5)/(H + .5), 1);
      image.position.y = frame.position.y = h / 2 + .6;
      trim.scale.x = trimB.scale.x = (w + .6)/(W + .6);
      trim.position.y = h + .85;
      posts.forEach((post, index) => {
        post.scale.y = (h + .6)/(H + .6);
        post.position.set((index ? 1 : -1) * (w / 2 - .3), (h + .6)/2, 0);
      });
      plaque.scale.setScalar(Math.min(1, (w + .5)/W));
      image.getWorldPosition(worldCenter);
      imgMat.map.dispose();
      imgMat.map = pixelArt(source);
      plaqueMat.map.dispose();
      plaqueMat.map = captionTexture(metadata.year ?? '', metadata.caption ?? '');
    }
    boards.push({ group: bg, image, imgMat, worldCenter, display, photo: ph, highlighted: false });
  }

  const loader = new THREE.ImageLoader();
  boards.forEach(board => {
    const { file } = board.photo;
    if (!file) return;
    const url = '/assets/billboards/' + encodeURIComponent(file);
    loader.load(url, source => {
      if (!board.unlocked) board.display(source, board.photo);
    }, undefined, () => console.warn('[billboards] could not load', url));
  });


  function update(viewerPos) {
    let nearest = -1, best = CAPTION_RANGE;
    for (let i = 0; i < boards.length; i++) {
      const d = boards[i].worldCenter.distanceTo(viewerPos);
      if (d < best) { best = d; nearest = i; }
    }
    for (let i = 0; i < boards.length; i++) {
      const hl = (i === nearest);
      if (hl !== boards[i].highlighted) {
        boards[i].highlighted = hl;
        boards[i].imgMat.emissive.setHex(hl ? 0x2a2118 : 0x000000);
        boards[i].imgMat.emissiveIntensity = hl ? 0.5 : 0;
      }
    }
    onCaption(nearest >= 0 ? boards[nearest].photo : null);
  }

  // Unlock exclusive content: decrypt manifest-private.json photos with the
  // given key and swap them onto the boards. Falls back to the public images
  // (already loaded above) if anything fails.

  async function setEncryptionKey(key) {
    if (!key) return;
    let privatePhotos = [];
    try {
      const res = await fetch('/assets/billboards/manifest-private.json', { cache: 'no-store' });
      if (!res.ok) return;
      const j = await res.json();
      if (Array.isArray(j?.photos)) privatePhotos = j.photos;
    } catch (e) { return; }

    await Promise.all(privatePhotos.slice(0, boards.length).map(async (p, i) => {
      const board = boards[i];
      if (!board || !p.privateFile) return;
      try {
        const blob = await fetchAndDecrypt(`/assets/billboards/${encodeURIComponent(p.privateFile)}`, key);
        const url = URL.createObjectURL(blob);
        try {
          const source = await loader.loadAsync(url);
          board.photo = { ...board.photo, ...p };
          board.display(source, board.photo);
          board.unlocked = true;
        } finally {
          URL.revokeObjectURL(url);
        }
      } catch (e) {
        console.warn('[billboards] decrypt failed, keeping public image', p.privateFile, e);
      }
    }));
  }

  return { group, boards, update, count: N, setEncryptionKey };
}

// Fetch an .enc file (base64 text written by encrypt-billboards.js) and decrypt
// it with AES-256-GCM. Layout: salt(16) | iv(12) | ciphertext | authTag(16).
// Key derived from password via PBKDF2/SHA-256, 100k iterations — matches the script.
async function fetchAndDecrypt(url, password) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`fetch ${url}: ${res.status}`);
  const base64 = (await res.text()).trim();
  const data = base64ToBytes(base64);

  const salt = data.slice(0, 16);
  const iv = data.slice(16, 28);
  const ciphertext = data.slice(28); // includes appended auth tag

  const keyMaterial = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );

  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
  return new Blob([plaintext]);
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function loadPhotos() {
  // 1) Explicit manifest (richest: lets you set year + caption per photo).
  try {
    const res = await fetch('/assets/billboards/manifest.json', { cache: 'no-store' });
    if (res.ok) {
      const j = await res.json();
      if (Array.isArray(j?.photos) && j.photos.length) return j.photos;
    }
  } catch (e) { /* fall through to probe */ }

  // 2) Drop-in: auto-detect numbered files 01.jpg, 02.png, ... (01..20). Stops at first gap.
  const exts = ['webp', 'jpg', 'jpeg', 'png'];
  const found = [];
  for (let i = 1; i <= 20; i++) {
    const num = String(i).padStart(2, '0');
    let hit = null;
    for (const ext of exts) {
      const file = `${num}.${ext}`;
      if (await probeImage(`/assets/billboards/${file}`)) {
        hit = { file, year: '', caption: file.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ') };
        break;
      }
    }
    if (hit) found.push(hit);
    else break;
  }
  return found.length ? found : null;
}

function probeImage(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = url;
  });
}

function placeholderYear(i) {
  const years = ['1998', '2004', '2011', '2015', '2019', '2022', '2024', '2026'];
  return years[i % years.length];
}

function placeholderTexture(year, caption, i) {
  const palettes = [['#2a5d8f', '#7fb8e0'], ['#8f5a2a', '#e0b07f'], ['#3f7a4f', '#9fe0af'], ['#7a3f8f', '#d09fe0']];
  const [a, b] = palettes[i % palettes.length];
  return canvasTexture(512, 384, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, a); g.addColorStop(1, b); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let k = 0; k < 18; k++) { ctx.beginPath(); ctx.arc(Math.random() * w, Math.random() * h, 20 + Math.random() * 60, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.font = 'bold 120px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(year, w / 2, h / 2 - 10);
    ctx.font = 'italic 30px Georgia, serif'; ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(caption, w / 2, h / 2 + 90);
    ctx.font = '20px sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText('drop a photo in /assets/billboards/', w / 2, h - 28);
  });
}

function captionTexture(year, caption) {
  return canvasTexture(512, 72, (ctx, w, h) => {
    ctx.fillStyle = '#2a221a'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f4c95d'; ctx.font = 'bold 34px Georgia, serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(year, 18, h / 2);
    ctx.fillStyle = '#e9dcc2'; ctx.font = '28px Georgia, serif';
    const text = caption.length > 34 ? caption.slice(0, 33) + '…' : caption;
    ctx.fillText(text, 110, h / 2);
  });
}

// Reduce the palette on a square pixel grid before the GPU samples the board.
function pixelArt(source) {
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 208 / Math.max(source.width, source.height));
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  // Smooth texture inside shapes while keeping features like glasses and smiles.
  const { width, height } = canvas;
  const pixels = ctx.getImageData(0, 0, width, height);
  const rgb = pixels.data;
  const luma = new Float32Array(width * height);
  for (let i = 0; i < luma.length; i++) {
    luma[i] = .299*rgb[4*i] + .587*rgb[4*i+1] + .114*rgb[4*i+2];
  }
  const shade = new Float32Array(luma.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      let sum = 0, weight = 0;
      for (let v = Math.max(0,y-2); v <= Math.min(height-1,y+2); v++) {
        for (let u = Math.max(0,x-2); u <= Math.min(width-1,x+2); u++) {
          const value = luma[v*width+u];
          const w = Math.max(0, 1 - Math.abs(value-luma[i])/42);
          sum += value*w;
          weight += w;
        }
      }
      shade[i] = sum / weight;
    }
  }

  // Ink the darker side of edges only. A shared brightness ramp avoids
  // separate red, green and blue bands across faces.
  const tones = [26, 54, 91, 135, 174, 211, 248];
  for (let i = 0; i < shade.length; i++) {
    const light = shade[i];
    const x = i % width;
    const edge = Math.max(x ? shade[i-1] : light, x < width-1 ? shade[i+1] : light,
      shade[i-width] ?? light, shade[i+width] ?? light) - light;
    const ink = Math.min(1, Math.max(0, (edge-18)/42));
    const tone = tones[Math.round(light * 6/255)];
    const color = (channel, tint, outline) => {
      const pigment = Math.round((rgb[4*i+channel]-luma[i])/12)*16;
      return (tone + pigment + tint)*(1-ink) + outline*ink;
    };
    rgb[4*i] = color(0, 9, 36);
    rgb[4*i+1] = color(1, 0, 25);
    rgb[4*i+2] = color(2, 22 - tone*.16, 54);
  }
  ctx.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestMipmapLinearFilter;
  return texture;
}
