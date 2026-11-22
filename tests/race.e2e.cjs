// "מה לפני מה" 3D race on a portrait touch phone (Playwright, software GL).
//   node tests/race.e2e.cjs <dev-url>      (SHOTS=<dir> saves screenshots; VP=360x740 changes the viewport, default 412x915)
// Route: the real demo game -> the 3D house's "list view" button (2D list route, the TV stage spot is
// tapped with a real touch). WebGL is on, so the stage itself is the 3D race. (teleportToHotspot('living','tv')
// + interact button lands on the bookshelf in this build, so the list route is used.) All input is real touch.
// Gate signs are painted into the WebGL canvas, so the layout is checked through the numbers the race
// exposes on [data-testid=life-race]: data-clipped (signs whose text did not fit), data-signs (projected
// sign boxes in canvas px) and data-gate-dist.
const { chromium } = require('playwright');

const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
let failed = 0; let passed = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); if (ok) passed++; else failed++; };
const T = 120000;
const VP = (() => { const m = /^(\d+)x(\d+)$/.exec(process.env.VP || ''); return m ? { width: +m[1], height: +m[2] } : { width: 412, height: 915 }; })();
const TAG = `${VP.width}x${VP.height}`;

(async () => {
  const url = process.argv[2];
  if (!url) { console.error('usage: node tests/race.e2e.cjs <dev-url>'); process.exit(2); }
  const shots = process.env.SHOTS;
  const browser = await chromium.launch({ args: GL });
  const ctx = await browser.newContext({ viewport: VP, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  p.setDefaultTimeout(T);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const body = async () => (await p.locator('body').innerText()).replace(/\s+/g, ' ');
  const race = p.locator('[data-testid=life-race]');
  const attr = (n) => race.getAttribute(`data-${n}`);
  const tap = async (sel) => {
    const r = await p.locator(sel).evaluate((el) => { el.scrollIntoView({ block: 'center' }); const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
    await p.waitForTimeout(150);
    await p.touchscreen.tap(r.x, r.y);
  };
  const shot = async (name) => { if (shots) await p.screenshot({ path: `${shots}/${name}.png`, timeout: 120000 }); };

  try {
    await p.goto(url); await p.waitForSelector('.home-title');
    await p.getByText('▶ לשחק').first().click();
    await p.getByText('קדימה, בואו נתחיל').click();
    await p.getByText('התחל משחק').click();
    await p.waitForSelector('[data-testid=switch-2d]', { timeout: 240000 });
    for (let i = 0; i < 6 && !(await p.locator('[data-testid=house-2d]').count()); i++) {
      await p.locator('[data-testid=switch-2d]').tap({ timeout: 60000 }).catch(() => {});
      await p.waitForTimeout(2500); // software GL renders a few fps: give the tap time to land
    }
    await p.waitForSelector('[data-testid=house-2d]');
    await tap('[data-testid=spot-life-order]');
    await race.waitFor({ timeout: 240000 });
    check('route: house list view -> TV stage spot opens the 3D race', (await race.count()) === 1);
    check('"מצב פשוט" button is visible with a touch-sized target', await (async () => { const b = await p.locator('[data-testid=race-simple]').boundingBox(); return !!b && b.height >= 44 && b.width >= 44; })());
    check('page does not scroll horizontally', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await p.waitForTimeout(1500);

    // ---- start: the car must wait for the player ----
    await tap('.race-overlay .btn');
    await p.waitForFunction(() => document.querySelector('[data-testid=life-race]')?.getAttribute('data-phase') === 'armed', null, { timeout: 60000 });
    check('after "התחל מירוץ" the race is armed (waiting) and a start hint is shown', /הקישו \/ החליקו כדי להתחיל/.test(await p.locator('[data-testid=race-hint]').innerText()));
    const t0 = Date.now(); let badPopup = false; let maxSpeed = 0; let maxCp = 0;
    while (Date.now() - t0 < 6500) {
      if (await p.locator('.race-popup.is-bad').count()) badPopup = true;
      maxSpeed = Math.max(maxSpeed, Number(await attr('speed')) || 0);
      maxCp = Math.max(maxCp, Number(await attr('checkpoint')) || 0);
      await p.waitForTimeout(250);
    }
    check('6 s without any input: car did not move (speed 0), no penalty popup, still waiting', !badPopup && maxSpeed === 0 && maxCp === 0 && (await attr('phase')) === 'armed', `speed=${maxSpeed} phase=${await attr('phase')}`);
    check('page did not scroll horizontally while armed', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await shot(`${TAG}-armed`);

    // ---- first touch starts the car; sign layout is sampled while the gate is approached ----
    const box = await race.boundingBox();
    await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height * 0.55);
    await p.waitForFunction(() => document.querySelector('[data-testid=life-race]')?.getAttribute('data-phase') === 'racing', null, { timeout: 60000 });
    check('first touch on the road releases the car (phase racing)', true);
    check('no gate sign text is clipped (every label fitted its sign at >= minimum font)', (await attr('clipped')) === '0', `clipped=${await attr('clipped')}`);
    let best = null; let overlaps = 0; let samples = 0; const tEnd = Date.now() + 150000; let shotDone = false;
    while (Date.now() < tEnd) {
      const dist = parseFloat(await attr('gate-dist'));
      const signs = JSON.parse((await attr('signs')) || '[]');
      const cw = Number(await attr('canvas-w'));
      if (signs.length > 1 && dist > 4) {
        const s = signs.slice().sort((a, b) => a.x0 - b.x0);
        const gaps = s.slice(1).map((b, i) => b.x0 - s[i].x1);
        if (gaps.some((g) => g < 0)) overlaps++;
        samples++;
        if (dist <= 22 && dist >= 14 && !shotDone) { await race.evaluate((el) => el.scrollIntoView({ block: 'center' })); await shot(`${TAG}-gates`); shotDone = true; }
        // best frame = the one where all signs are fully on screen
        // reading window: gate 18-32 m ahead of the car — all signs fully in view and wide enough to read
        if (dist >= 18 && dist <= 32 && s.every((b) => b.x0 >= 0 && b.x1 <= cw)) { const minW = Math.min(...s.map((b) => b.x1 - b.x0)); if (!best || minW > best.minW) best = { minW, cw, gapMin: Math.min(...gaps), dist }; }
        if (dist < 5) break;
      } else if (signs.length <= 1 && dist < 6 && samples) break;
      await p.waitForTimeout(200);
    }
    check('signs never overlap each other while the gate is approached', samples > 3 && overlaps === 0, `samples=${samples} overlaps=${overlaps}`);
    check('with the gate 18-32 m ahead all signs are fully inside the view, each >= 13% of the view width (~46-54 px)', !!best && best.minW >= 0.13 * best.cw, JSON.stringify(best));

    // ---- simple mode ----
    await tap('[data-testid=race-simple]');
    await p.locator('.life-station').first().waitFor();
    check('"מצב פשוט" opens the 2D tap version (no canvas in the stage)', (await p.locator('.life-station').count()) >= 5 && (await p.locator('[data-testid=life-race]').count()) === 0);
    const sessionFlag = await p.evaluate(() => sessionStorage.getItem('escapeme.lifeorder.simple'));
    check('the choice is remembered for the session', sessionFlag === '1');
    await shot(`${TAG}-simple`);
    const demo = await p.evaluate(async () => JSON.parse(JSON.stringify((await import('/src/demo.ts')).DEMO_CONFIG)));
    const labels = demo.contents['life-order'].stations.map((s) => s.label);
    for (const label of labels) {
      await p.locator('.life-station', { hasText: label }).first().click();
      await p.waitForTimeout(150);
    }
    await p.getByText('סיימת את השלב!').waitFor({ timeout: 60000 });
    check('the stage is completed in simple mode (stage-done screen)', /סיימת את השלב!/.test(await body()));
    check('no page errors', errors.length === 0, errors.join(' | '));
  } catch (e) {
    check('test ran to the end', false, String(e && e.message ? e.message : e).split('\n')[0]);
    try { if (shots) await p.screenshot({ path: `${shots}/fail.png`, timeout: 60000 }); } catch { /* ignore */ }
  }
  await browser.close();
  console.log(`\n${passed} PASS, ${failed} FAIL`);
  process.exit(failed ? 1 : 0);
})();
