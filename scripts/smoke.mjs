// Headless smoke test: load the game, click Play, run the loop, collect errors, screenshot.
import { chromium } from 'playwright';

const URL = process.env.URL || 'http://localhost:5173/';
const shots = ['scripts/shot-roam.png', 'scripts/shot-coaster.png'];

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });

const errors = [];
const warnings = [];
page.on('console', (m) => {
  const t = m.text();
  if (m.type() === 'error') errors.push('CONSOLE.ERROR: ' + t);
  else if (m.type() === 'warning') warnings.push('CONSOLE.WARN: ' + t);
});
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + (e.stack || e.message)));
page.on('requestfailed', (r) => {
  const u = r.url();
  if (!u.includes('draco') && !u.includes('basis') && !u.endsWith('.hdr'))
    errors.push('REQFAIL: ' + u + ' ' + (r.failure()?.errorText || ''));
});

console.log('navigating…');
await page.goto(URL, { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(2500);

// Did the start gate appear?
const gateShown = await page.$('#gate.show').then(Boolean).catch(() => false);
console.log('gate shown:', gateShown);

// Simulate clicking Play (also unlocks audio + requests pointer lock).
await page.click('#playBtn').catch((e) => errors.push('click play failed: ' + e.message));
await page.waitForTimeout(5000);

// Look at the HUD/network state to confirm boot.
const netLabel = await page.textContent('#netLabel').catch(() => '?');
const playerCount = await page.$$eval('#playerList li', (l) => l.length).catch(() => -1);
console.log('netLabel:', netLabel, '| player list items:', playerCount);

await page.screenshot({ path: shots[0] });
console.log('shot:', shots[0]);

// Force-board the coaster via the debug hook, then hold W to throttle.
const boarded = await page.evaluate(() => { try { window.__kim.board(); return true; } catch (e) { return 'ERR ' + e.message; } });
console.log('board():', boarded);
await page.waitForTimeout(1500);
await page.screenshot({ path: shots[1] });
console.log('shot (coaster idle):', shots[1]);

// Hold throttle for ~2.5s to get speed, capture a moving shot.
await page.keyboard.down('KeyW');
await page.waitForTimeout(2500);
await page.screenshot({ path: 'scripts/shot-coaster-fast.png' });
await page.keyboard.up('KeyW');
console.log('shot (coaster fast):', 'scripts/shot-coaster-fast.png');

const speedText = await page.textContent('#speedVal').catch(() => '?');
console.log('speedVal:', speedText);
const promptText = await page.textContent('#prompt').catch(() => '');
console.log('prompt while riding:', JSON.stringify(promptText.slice(0, 60)));

console.log('\n===== ERRORS (' + errors.length + ') =====');
for (const e of errors.slice(0, 40)) console.log(' • ' + e);
console.log('\n===== WARNINGS (' + warnings.length + ') =====');
for (const w of warnings.slice(0, 15)) console.log(' • ' + w);

await browser.close();
process.exit(errors.length ? 1 : 0);
