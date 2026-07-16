// Grab the WebGL canvas pixels directly (drawImage -> toDataURL), since headless screenshots
// of software-GL canvases come out black even though the GL buffer renders fine.
import { chromium } from 'playwright';
import fs from 'node:fs';

const URL = process.env.URL || 'http://localhost:5173/';

async function grab(page, path) {
  const dataUrl = await page.evaluate(() => {
    const src = document.querySelector('canvas');
    const t = document.createElement('canvas');
    t.width = src.width; t.height = src.height;
    t.getContext('2d').drawImage(src, 0, 0);
    return t.toDataURL('image/png');
  });
  fs.writeFileSync(path, Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log('saved', path, fs.statSync(path).size, 'bytes');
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
await grab(page, 'scripts/real-roam.png');

// Board and throttle the coaster.
await page.evaluate(() => window.__kim.board());
await page.waitForTimeout(1500);
await grab(page, 'scripts/real-coaster.png');
await page.keyboard.down('KeyW');
await page.waitForTimeout(2500);
await grab(page, 'scripts/real-coaster-fast.png');
await page.keyboard.up('KeyW');

await browser.close();
