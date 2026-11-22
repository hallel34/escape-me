// Screenshots of 6 rooms at 844x390 in software GL. usage: node tools/room-shots.cjs <url> <outDir>
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const [url, out] = [process.argv[2], process.argv[3]];
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 });
  const msgs = [];
  for (const room of (process.argv[4] || 'living,kitchen,bedroom1,bedroom2,bathroom,entrance').split(',')) {
    const page = await ctx.newPage();
    page.on('console', (m) => { if (/deprecat|THREE/i.test(m.text())) msgs.push(m.type() + ': ' + m.text()); });
    page.on('pageerror', (e) => msgs.push('pageerror: ' + e.message));
    try {
      await page.goto(url);
      await page.getByText('▶ לשחק').click(); await page.getByText('קדימה, בואו נתחיל').click(); await page.getByText('התחל משחק').click();
      await page.waitForFunction(() => !!window.__escapeHouse, null, { timeout: 120000 });
      await page.waitForTimeout(5000);
      await page.evaluate((r) => window.__escapeHouse.teleport(r), room);
      await page.waitForTimeout(4000);
      await page.screenshot({ path: `${out}/${room}.png`, timeout: 120000 });
      console.log('shot', room);
    } catch (e) { console.log('FAIL', room, e.message.split('\n')[0]); }
    await page.close();
  }
  console.log('console msgs:', JSON.stringify(msgs));
  await browser.close();
})();
