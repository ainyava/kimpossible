import test from 'node:test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { createServer } from 'vite';

test('world controls sync in both directions and on join', async t => {
  const port = 18397;
  const relay = spawn(process.execPath, ['server/relay.mjs'], {
    env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => relay.kill());
  await once(relay.stdout, 'data');
  const vite = await createServer({ appType: 'custom', server: { host: '127.0.0.1' } });
  t.after(() => vite.close());
  vite.middlewares.use('/world-test', (_req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end('<body></body>');
  });
  await vite.listen();
  const browser = await chromium.launch({ executablePath: process.env.CHROME });
  t.after(() => browser.close());

  async function join(params = '') {
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(vite.resolvedUrls.local[0] + 'world-test?server=ws://127.0.0.1:' + port + params);
    await page.evaluate(async () => {
      const { createNetClient } = await import('/src/net/client.js');
      const { createMenu } = await import('/src/ui/menu.js');
      const { state } = await import('/src/state.js');
      state.started = true;
      const net = window.testNet = createNetClient({ add() {}, remove() {} }, { seated: () => false, onCar() {} });
      createMenu({}, {}, {}, net.changeWorld);
      net.connect();
    });
    await page.keyboard.press('Escape');
    await page.getByText('World settings →').click();
    return page;
  }
  async function check(page, values) {
    await page.waitForFunction(([s,w,h]) => {
      const [season,weather] = document.querySelectorAll('select');
      return season.value === s && weather.value === w && (h
        ? document.querySelector('input').value === h && document.body.innerText.includes('Resume 24-minute cycle')
        : document.body.innerText.includes('Freeze at selected time'));
    }, values);
  }
  const a = await join('&season=winter');
  const b = await join('&season=spring');
  await check(b, ['winter', '', null]);
  await a.getByLabel('Weather').selectOption('snow');
  await b.getByLabel('Fixed time').fill('06:30');
  await b.getByLabel('Fixed time').blur();
  await check(a, ['winter', 'snow', '06:30']);
  await check(b, ['winter', 'snow', '06:30']);
  await a.evaluate(() => window.testNet.changeWorld('fire', true));
  const c = await join();
  for (const page of [b,c]) await page.waitForFunction(async () => (await import('/src/world/settings.js')).settings.fire);
  await b.getByLabel('Weather').selectOption('storm');
  await check(a, ['winter', 'storm', '06:30']);
  await b.getByLabel('Weather').selectOption('snow');
  await check(c, ['winter', 'snow', '06:30']);
  await c.getByLabel('Season').selectOption('');
  await b.getByLabel('Weather').selectOption('');
  await a.getByText('Resume 24-minute cycle').click();
  for (const page of [a,b,c]) await check(page, ['', '', null]);
});
