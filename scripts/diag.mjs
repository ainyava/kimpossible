import { chromium } from 'playwright';

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(m.type().toUpperCase(), m.text().slice(0, 240)); });

await page.goto('http://localhost:5173/', { waitUntil: 'load' });
await page.waitForTimeout(2500);
await page.click('#playBtn');
await page.waitForTimeout(1500);

const info = await page.evaluate(() => {
  const k = window.__kim; const r = k.renderer; const gl = r.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '?',
    version: gl.getParameter(gl.VERSION),
    color_buffer_float: !!gl.getExtension('EXT_color_buffer_float'),
    color_buffer_half_float: !!gl.getExtension('EXT_color_buffer_half_float'),
    bg: k.scene.background ? (k.scene.background.getStyle ? k.scene.background.getStyle() : String(k.scene.background)) : null,
    camPos: k.camera.position.toArray(),
    children: k.scene.children.length,
  };
});
console.log('INFO', JSON.stringify(info, null, 2));

// direct render (bypass composer)
await page.evaluate(() => { const k = window.__kim; k.renderer.render(k.scene, k.camera); });
await page.screenshot({ path: 'scripts/diag-direct.png' });
console.log('shot direct');

// Read pixels directly from the GL drawing buffer (center + top corner).
const px = await page.evaluate(() => {
  const k = window.__kim; const r = k.renderer; const gl = r.getContext();
  r.render(k.scene, k.camera);
  const c = new Uint8Array(4), t = new Uint8Array(4);
  gl.readPixels(640, 400, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, c); // center
  gl.readPixels(10, 790, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, t);  // top-left (GL origin bottom-left)
  return { center: Array.from(c), top: Array.from(t) };
});
console.log('PIXELS', JSON.stringify(px));

// composer render
await page.evaluate(() => { window.__kim.post.composer.render(); });
await page.screenshot({ path: 'scripts/diag-composer.png' });
console.log('shot composer');

await browser.close();
