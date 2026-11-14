// v9.1 checks: item note is re-readable, position survives a stage round-trip, joystick walks through a doorway.
// usage: node tools/verify-v91.cjs <url> [screenshot-prefix]
const { chromium } = require('playwright');
let failed = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); if (!ok) failed++; };
(async () => {
  const [url, shot] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  const H = (fn, ...a) => page.evaluate(([fn, a]) => window.__escapeHouse[fn](...a), [fn, a]);
  const ready = () => page.waitForFunction(() => !!window.__escapeHouse, null, { timeout: 180000 });
  await page.goto(url);
  await page.getByText('▶ לשחק').click(); await page.getByText('קדימה, בואו נתחיל').click(); await page.getByText('התחל משחק').click();
  await ready(); await page.waitForTimeout(1500);
  check('every room/object reachable with 13 cm spare on each side', (await H('unreachable', 0.38)).length === 0);
  if (shot) await page.screenshot({ path: `${shot}-entrance.png`, timeout: 120000 });

  // joystick: walk forward from the spawn through the arch into the hallway (real touch events)
  const cdp = await ctx.newCDPSession(page);
  const jb = await page.locator('.house3d-joy').boundingBox(); const jx = jb.x + jb.width / 2, jy = jb.y + jb.height / 2;
  const p0 = await H('pos');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: jx, y: jy, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: jx, y: jy - 40, id: 1 }] });
  await page.waitForFunction(() => window.__escapeHouse.pos().room === 'hallway', null, { timeout: 60000 }).catch(() => {});
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const p1 = await H('pos');
  check('joystick walks from the entrance through the arch', p1.room === 'hallway', `${p0.room} -> ${p1.room}, ${Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(1)} m`);
  await page.waitForTimeout(600);
  const p2 = await H('pos');
  check('player stops when the thumb lifts', Math.hypot(p2.x - p1.x, p2.z - p1.z) < 0.6);

  // pick up the fridge note -> note opens -> close -> re-open from the bag
  await H('teleportToHotspot', 'kitchen', 'fridge'); await page.waitForTimeout(1500);
  await page.locator('[data-testid=house-interact]').tap();
  await page.waitForSelector('[data-testid=item-note]', { timeout: 8000 }).catch(() => {});
  const t1 = await page.locator('[data-testid=item-note]').innerText().catch(() => '');
  check('picking up the note opens it with the code', /412/.test(t1), t1.replace(/\s+/g, ' ').slice(0, 70));
  if (shot) await page.screenshot({ path: `${shot}-note.png`, timeout: 120000 });
  await page.locator('[data-testid=item-note-close]').tap(); await page.waitForTimeout(400);
  check('note closes', (await page.locator('[data-testid=item-note]').count()) === 0);
  await page.locator('[data-testid=inv-code-note]').tap();
  const t2 = await page.locator('[data-testid=item-note]').innerText().catch(() => '');
  check('tapping the item in the bag shows the note again', /412/.test(t2));
  await page.locator('[data-testid=item-note-close]').tap();

  // the code box (in-room puzzle): the bag is visible there and the note opens over the keypad
  await H('teleportToHotspot', 'living', 'bookshelf'); await page.waitForTimeout(1500);
  const before = await H('pos');
  await page.locator('[data-testid=house-interact]').tap();
  await page.waitForSelector('[data-testid=inroom-puzzle]', { timeout: 15000 });
  await page.locator('[data-testid=inv-code-note]').tap();
  const t3 = await page.locator('[data-testid=item-note]').innerText().catch(() => '');
  check('note is readable while standing at the code lock', /412/.test(t3));
  if (shot) await page.screenshot({ path: `${shot}-lock.png`, timeout: 120000 });
  await page.locator('[data-testid=item-note-close]').tap();
  for (const d of '412') await page.locator(`.inroom-key[data-key="${d}"]`).tap();
  await page.waitForSelector('[data-testid=inroom-finish]', { timeout: 8000 });
  await page.locator('[data-testid=inroom-finish]').tap();
  await page.getByText('חזרה לבית').first().tap();
  await ready(); await page.waitForTimeout(1200);
  const after = await H('pos');
  check('returning from a stage resumes where the player stood (not at the front door)', Math.hypot(after.x - before.x, after.z - before.z) < 0.4 && after.room === 'living', `${after.room}`);
  check('no page errors', errs.length === 0, errs[0]);
  await browser.close();
  console.log(failed === 0 ? '\nALL v9.1 CHECKS PASSED' : `\n${failed} CHECK(S) FAILED`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
