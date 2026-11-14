// Acceptance test for look control: 10 drags per direction (incl. diagonals and very long drags),
// with mouse and with touch. usage: node tools/look-test.cjs <url>
const { chromium } = require('playwright');
(async () => {
  const url = process.argv[2];
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const deg = (r) => r * 180 / Math.PI;
  let fail = 0;
  for (const mode of ['mouse', 'touch']) {
    const ctx = await browser.newContext(mode === 'touch'
      ? { viewport: { width: 300, height: 520 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }
      : { viewport: { width: 420, height: 300 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(url);
    await page.getByText('▶ לשחק').click(); await page.getByText('קדימה, בואו נתחיל').click(); await page.getByText('התחל משחק').click();
    await page.waitForFunction(() => !!window.__escapeHouse, null, { timeout: 180000 });
    await page.waitForTimeout(1500);
    const pos = () => page.evaluate(() => window.__escapeHouse.pos());
    const vp = page.viewportSize(); const cx = vp.width / 2, cy = vp.height * 0.45;
    const cdp = await ctx.newCDPSession(page);
    const drag = async (dx, dy, steps) => {
      if (mode === 'mouse') {
        await page.mouse.move(cx, cy); await page.mouse.down();
        for (let i = 1; i <= steps; i++) await page.mouse.move(cx + dx * i / steps, cy + dy * i / steps);
        await page.mouse.up();
      } else {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy, id: 7 }] });
        for (let i = 1; i <= steps; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx + dx * i / steps, y: cy + dy * i / steps, id: 7 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      }
    };
    const dirs = { right: [1, 0], left: [-1, 0], up: [0, -1], down: [0, 1], 'up-right': [1, -1], 'up-left': [-1, -1], 'down-right': [1, 1], 'down-left': [-1, 1] };
    let maxPitch = 0; let moves = 0;
    for (const [name, [ux, uy]] of Object.entries(dirs)) {
      const before = await pos();
      for (let k = 0; k < 10; k++) {
        const len = k % 3 === 2 ? 2600 : 260;          // every third drag is a very long one (leaves the window)
        await drag(ux * len, uy * len, k % 3 === 2 ? 14 : 5);
        const p = await pos();
        maxPitch = Math.max(maxPitch, Math.abs(deg(p.pitch))); moves++;
        if (Math.abs(deg(p.pitch)) > 60.01 || Math.abs(p.roll) > 1e-6 || Math.abs(p.eye - 1.6) > 0.05 || !Number.isFinite(p.yaw)) { fail++; console.log('FAIL', mode, name, k, p); }
      }
      const after = await pos();
      const dPitch = deg(after.pitch - before.pitch);
      if (uy === 0 && Math.abs(dPitch) > 1e-6) { fail++; console.log('FAIL horizontal drag changed pitch', mode, name, dPitch); }
      console.log(mode.padEnd(6), name.padEnd(11), 'pitch', deg(after.pitch).toFixed(1).padStart(6), 'yaw', deg(after.yaw).toFixed(0).padStart(5));
    }
    // not stuck: from the top clamp, one downward drag must bring the view back down
    await drag(0, -3000, 30); const top = await pos(); await drag(0, 200, 8); const back = await pos();
    if (!(back.pitch < top.pitch - 0.3)) { fail++; console.log('FAIL stuck at top', mode, deg(top.pitch), deg(back.pitch)); }
    console.log(mode, 'top clamp', deg(top.pitch).toFixed(1), '-> after small drag down', deg(back.pitch).toFixed(1));
    // room change recentres the horizon: tilt up, walk through a room boundary (teleport), view must level out
    await drag(0, -3000, 14);
    await page.evaluate(() => window.__escapeHouse.teleport('kitchen', true));
    await page.waitForFunction(() => Math.abs(window.__escapeHouse.pos().pitch) < 0.02, null, { timeout: 20000 }).catch(() => {});
    const lvl = await pos();
    if (Math.abs(lvl.pitch) > 0.02) { fail++; console.log('FAIL no recentre', mode, deg(lvl.pitch)); }
    console.log(mode, 'after room change pitch', deg(lvl.pitch).toFixed(2), 'eye', lvl.eye.toFixed(2));
    console.log(mode, 'max |pitch| seen', maxPitch.toFixed(1), 'drags', moves, 'page errors', errs.length);
    fail += errs.length;
    await ctx.close();
  }
  console.log(fail === 0 ? 'LOOK TEST PASSED' : `LOOK TEST FAILED (${fail})`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
