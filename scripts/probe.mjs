// Pixel statistics probe: sample the GL framebuffer to learn whether terrain/forest actually
// render (vs. a vision-model misread of dark greenery as "black").
import { chromium } from 'playwright';

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'load' });
await page.waitForTimeout(3000);
await page.click('#playBtn');
await page.waitForTimeout(2500);

async function stats(label) {
  const s = await page.evaluate(() => {
    const k = window.__kim; const r = k.renderer; const gl = r.getContext();
    const c = document.querySelector('canvas'); const w = c.width, h = c.height;
    r.render(k.scene, k.camera);
    const arr = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, arr);
    function regionAvg(yTop0, yTop1) {
      let R = 0, G = 0, B = 0, n = 0;
      for (let sy = yTop0; sy < yTop1; sy += 2) {
        const rawRow = h - 1 - sy; // raw row 0 = bottom of screen
        for (let x = 0; x < w; x += 8) { const i = (rawRow * w + x) * 4; R += arr[i]; G += arr[i + 1]; B += arr[i + 2]; n++; }
      }
      return [Math.round(R / n), Math.round(G / n), Math.round(B / n)];
    }
    let dark = 0, total = 0;
    for (let i = 0; i < arr.length; i += 32) { if ((arr[i] + arr[i + 1] + arr[i + 2]) / 3 < 18) dark++; total++; }
    return {
      sky: regionAvg(0, Math.floor(h * 0.15)),
      mid: regionAvg(Math.floor(h * 0.45), Math.floor(h * 0.55)),
      ground: regionAvg(Math.floor(h * 0.82), h),
      darkFrac: +(dark / total).toFixed(3),
    };
  });
  console.log(label, JSON.stringify(s));
}

await stats('spawn(+Z):');
await page.evaluate(() => { const s = window.__kim.state; s.player.pos.set(80, 0, 80); s.player.yaw = 0.785; });
await page.waitForTimeout(1000);
await stats('forest:   ');
await page.evaluate(() => window.__kim.board());
await page.waitForTimeout(1500);
await stats('coaster:  ');
await browser.close();
