// Exports the live Three.js house as GLB (for Blender light baking).
// usage: node tools/bake/export-scene.cjs <dev-url> <out.glb>
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const [url, out] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await browser.newContext({ viewport: { width: 400, height: 300 }, deviceScaleFactor: 1 })).newPage();
  page.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await page.goto(url);
  await page.getByText('▶ לשחק').click(); await page.getByText('קדימה, בואו נתחיל').click(); await page.getByText('התחל משחק').click();
  await page.waitForFunction(() => !!window.__escapeHouse, null, { timeout: 180000 });
  await page.waitForTimeout(4000); // textures
  const b64 = await page.evaluate(() => window.__escapeHouse.exportGLB());
  fs.writeFileSync(out, Buffer.from(b64, 'base64'));
  console.log('exported', out, (fs.statSync(out).size / 1e6).toFixed(1), 'MB');
  await browser.close();
})();
