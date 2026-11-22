// EscapeMe — timed optional games (QA 2026-11-22): the runner's promised duration must match its timer, and a target-shooting
// round with no correct hit must not count as solved.
//   node tests/optional-stages.e2e.cjs <dev-url>
const { chromium } = require('playwright');
const url = process.argv[2] || 'http://localhost:5173';
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`); if (!ok) failed++; };
(async () => {
  const browser = await chromium.launch({ args: ['--disable-gpu', '--disable-webgl', '--disable-3d-apis'] });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  const link = await page.evaluate(async () => {
    const { DEMO_CONFIG } = await import('/src/demo.ts');
    const { encodeConfig, parseGame } = await import('/src/store.ts');
    const c = structuredClone(DEMO_CONFIG);
    c.celebrantName = 'QA';
    c.stageOrder = ['target-shooting', 'hobbies-runner', 'life-order', 'photo-puzzle', 'family-tree'];
    delete c.world;
    const r = parseGame(c);
    return r.ok ? `${location.origin}/#g=${encodeConfig(r.config)}` : 'INVALID ' + JSON.stringify(r.issues).slice(0, 300);
  });
  check('a game with target-shooting and hobbies-runner is accepted', !link.startsWith('INVALID'), link.startsWith('INVALID') ? link : '');
  await page.goto(link); await page.waitForTimeout(1500);
  await page.getByText(/▶ לשחק/).first().click(); await page.getByText('קדימה, בואו נתחיל').click(); await page.getByText('התחל משחק').click();
  await page.waitForTimeout(1500);
  const rows = await page.locator('.house2d-item').allInnerTexts();
  console.log('INFO  rows:', rows.map((r) => r.replace(/\s+/g, ' ').slice(0, 30)).join(' | '));
  // --- runner label ---
  await page.locator('.house2d-item').filter({ hasText: /ריצה|תחביב|סל|רץ|🏃/ }).first().click().catch(() => {});
  await page.waitForTimeout(800);
  const start = page.getByRole('button', { name: /התחל —.*שניות/ }).first();
  const label = (await start.innerText().catch(() => '')) || '';
  const m = label.match(/(\d+)\s*שניות/);
  const timer = await page.locator('.hr-clock').first().innerText().catch(() => '');
  const t = (timer.match(/\d+/) || [])[0];
  check('runner: the start button and the countdown show the same duration', !!m && !!t && m[1] === t, `button="${label}" timer="${timer}"`);
  await page.getByRole('button', { name: /חזרה לבית/ }).first().click().catch(() => {});
  await page.waitForTimeout(600);
  // --- target shooting: idle round ---
  await page.locator('.house2d-item').filter({ hasText: /מטרה|שאיפ|🎯/ }).first().click().catch(() => {});
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: /התחל — יש לכם/ }).click();
  await page.waitForSelector('[data-testid=target-nohits]', { timeout: 70000 });
  check('target shooting: an idle round does not finish the stage', true);
  check('target shooting: the stage is not marked done after the idle round', (await page.getByText('סיימת את השלב').count()) === 0);
  await page.locator('[data-testid=target-retry]').click();
  await page.waitForTimeout(500);
  check('target shooting: "עוד ניסיון" offers the start button again', (await page.getByRole('button', { name: /התחל — יש לכם/ }).count()) === 1);
  // --- list mode can be chosen on the start screen (WebGL context, so the choice is offered) ---
  {
    const b2 = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    const p2 = await (await b2.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await p2.goto(url);
    await p2.getByText(/▶ לשחק/).first().click(); await p2.getByText('קדימה, בואו נתחיל').click();
    await p2.locator('[data-testid=start-list-mode]').click();
    await p2.waitForSelector('.house2d-item', { timeout: 20000 });
    check('start screen: "התחל בתצוגת רשימה" opens the list without loading the 3D house', (await p2.locator('canvas').count()) === 0);
    await b2.close();
  }
  check('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : '\nALL OPTIONAL-STAGE CHECKS PASSED');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
