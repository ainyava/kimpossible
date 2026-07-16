// Reliable visual capture: read the GL framebuffer via gl.readPixels (which works in this
// headless software-GL env), send the raw RGBA bytes to Node, flip vertically and encode PNG.
import { chromium } from 'playwright';
import zlib from 'node:zlib';
import fs from 'node:fs';

const URL = process.env.URL || 'http://localhost:5173/';

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePng(w, h, rgbaTopDown) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (stride + 1)] = 0; rgbaTopDown.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride); }
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

async function grab(page, path) {
  const { w, h, b64 } = await page.evaluate(() => {
    const k = window.__kim; const r = k.renderer; const gl = r.getContext();
    const c = document.querySelector('canvas');
    const w = c.width, h = c.height;
    // ensure a fresh frame is in the buffer (direct render — proven to populate readPixels here)
    k.renderer.render(k.scene, k.camera);
    const arr = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, arr);
    // flip vertically (GL origin is bottom-left)
    const flip = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) flip.set(arr.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    let bin = ''; const CHUNK = 0x8000;
    for (let i = 0; i < flip.length; i += CHUNK) bin += String.fromCharCode.apply(null, flip.subarray(i, i + CHUNK));
    return { w, h, b64: btoa(bin) };
  });
  const buf = Buffer.from(b64, 'base64');
  fs.writeFileSync(path, encodePng(w, h, buf));
  console.log('saved', path, w + 'x' + h, fs.statSync(path).size, 'bytes');
}

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));

await page.goto(URL, { waitUntil: 'load' });
await page.waitForTimeout(3000);
await page.click('#playBtn');
await page.waitForTimeout(3000);
await grab(page, 'scripts/pic-roam.png');

// Teleport into the forest for a dense-tree view.
await page.evaluate(() => {
  const s = window.__kim.state;
  s.player.pos.set(80, 0, 80); // y is snapped to terrain by the controller next frame
  s.player.yaw = 0.785; // look back toward origin across the forest
});
await page.waitForTimeout(800);
await grab(page, 'scripts/pic-forest.png');

await page.evaluate(() => window.__kim.board());
await page.waitForTimeout(1500);
await grab(page, 'scripts/pic-coaster.png');
await page.keyboard.down('KeyW');
await page.waitForTimeout(2500);
await grab(page, 'scripts/pic-coaster-fast.png');
await page.keyboard.up('KeyW');

await browser.close();
