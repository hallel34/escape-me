// v11.1 director flow (Playwright, 2D). usage: node tests/director2.e2e.cjs <dev-url>
const { chromium } = require('playwright');
let failed = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); if (!ok) failed++; };
const NO_GL = ['--disable-gpu', '--disable-webgl', '--disable-3d-apis'];
const T = 60000;

(async () => {
  const url = process.argv[2];
  if (!url) { console.error('usage: node tests/director2.e2e.cjs <dev-url>'); process.exit(2); }
  const browser = await chromium.launch({ args: NO_GL });
  const fresh = async (to = url) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    const p = await ctx.newPage(); p.setDefaultTimeout(T); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message));
    await p.goto(to); await p.waitForSelector('.home-title');
    return { ctx, p };
  };
  const next = async (p, n = 1) => { for (let i = 0; i < n; i++) await p.getByRole('button', { name: /הבא →|המשיכו לסיום/ }).click(); };
  const text = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ');
  const title = (p) => text(p.locator('[data-testid=creator-title]'));

  /* 1. empty name blocks "הבא" */
  {
    const { ctx, p } = await fresh();
    await p.locator('[data-testid=home-create]').click();
    const name = p.locator('[data-testid=name-input]');
    check('the name field starts pre-filled with the demo value', (await name.inputValue()) === 'נועה (דוגמה)');
    await name.fill('');
    await next(p);
    check('empty name: "הבא" does not advance', /פרטים/.test(await title(p)) && (await p.locator('.stage-picker-grid').count()) === 0);
    check('empty name: inline error "צריך שם כדי להמשיך"', /צריך שם כדי להמשיך/.test(await text(p.locator('[data-testid=name-required]'))));
    await name.fill('   '); await next(p);
    check('blank (spaces) name is blocked too', /פרטים/.test(await title(p)));
    await name.fill('מאיה'); await next(p);
    check('a real name lets "הבא" through', /בחירת שלבים/.test(await title(p)));
    check('no page errors (name)', p.errors.length === 0, p.errors[0]);
    await ctx.close();
  }

  /* 2. quick path keeps the demo warning visible */
  {
    const { ctx, p } = await fresh();
    await p.locator('[data-testid=home-create]').click();
    await p.locator('[data-testid=quick-path]').click();
    await p.waitForSelector('[data-testid=creator-play]');
    const w = p.locator('[data-testid=config-warnings]');
    check('quick path: the demo warning box is shown on the finish screen', (await w.count()) === 1 && /נשאר תוכן דוגמה/.test(await text(w)), (await w.count()) ? (await text(w)).slice(0, 120) : 'no box');
    check('quick path: the name itself is flagged with a jump link', /שם הדוגמה/.test(await text(w)));
    check('quick path: play is still available (non-blocking)', !(await p.locator('[data-testid=creator-play]').isDisabled()) && !(await p.locator('[data-testid=creator-share]').isDisabled()));
    // sharing asks for confirmation while the demo name is in place
    let dialogs = 0;
    p.on('dialog', (d) => { dialogs++; void d.dismiss(); });
    await p.locator('[data-testid=creator-share]').click();
    await p.waitForTimeout(400);
    check('share with the demo name asks for confirmation (and jumps to the name when declined)', dialogs === 1 && /פרטים/.test(await title(p)), `dialogs=${dialogs}`);
    check('no page errors (quick path)', p.errors.length === 0, p.errors[0]);
    await ctx.close();
  }

  /* 3. step 4 and step 5 agree */
  for (const nm of [null, 'מאיה']) {
    const { ctx, p } = await fresh();
    await p.locator('[data-testid=home-create]').click();
    if (nm) await p.locator('[data-testid=name-input]').fill(nm);
    await next(p, 3);
    await p.waitForSelector('.cr-content');
    const pills = await p.locator('.cr-content .cr-status').allInnerTexts();
    const okN = pills.filter((t) => /מוכן/.test(t)).length; const demoN = pills.filter((t) => /תוכן דוגמה/.test(t)).length;
    await next(p);
    await p.waitForSelector('[data-testid=creator-play]');
    const lines = (await p.locator('[data-testid=config-warnings] li').allInnerTexts()).filter((t) => /^שלב \d/.test(t.trim()));
    const stages5 = new Set(lines.map((t) => /^שלב (\d)/.exec(t.trim())[1])).size;
    check(`[${nm ?? 'demo name'}] step 4 shows ${demoN} demo pill(s) and ${okN} ready; step 5 lists ${stages5} stage(s) with leftover demo`, demoN === stages5 && okN + demoN === 5 && (nm ? true : okN === 0), JSON.stringify(pills));
    check(`[${nm ?? 'demo name'}] no page errors`, p.errors.length === 0, p.errors[0]);
    await ctx.close();
  }

  /* 4. link mode hides the director button */
  {
    const { ctx, p } = await fresh();
    const link = await p.evaluate(async () => {
      const s = await import('/src/store.ts'); const { DEMO_CONFIG } = await import('/src/demo.ts');
      const c = JSON.parse(JSON.stringify(DEMO_CONFIG)); c.celebrantName = 'מאיה';
      return `${location.origin}${location.pathname}#g=${s.encodeConfig(s.normalizeConfig(c))}`;
    });
    const p2 = await ctx.newPage(); p2.setDefaultTimeout(T); await p2.goto(link); await p2.waitForSelector('.home-title');
    const body = (await p2.locator('body').innerText()).replace(/\s+/g, ' ');
    check('link mode: the home screen says you were invited, by name', /הוזמנתם לחדר הבריחה של מאיה/.test(body));
    check('link mode: the prominent "יצירת משחק משלכם" button is gone', (await p2.locator('[data-testid=home-create]').count()) === 0 && (await p2.getByText('יצירת משחק משלכם').count()) === 0);
    check('link mode: a small text link remains at the bottom', (await p2.locator('[data-testid=home-create-link]').count()) === 1);
    check('link mode: the play button is still there', (await p2.getByText(/▶ לשחק|▶ המשך משחק/).count()) >= 1);
    await p2.locator('[data-testid=home-create-link]').click();
    check('the text link opens the director on the own game (not the linked one)', (await p2.locator('[data-testid=name-input]').inputValue()) === 'נועה (דוגמה)');
    await ctx.close();
  }

  await browser.close();
  console.log(failed === 0 ? '\nALL DIRECTOR2 E2E CHECKS PASSED' : `\n${failed} CHECK(S) FAILED`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
