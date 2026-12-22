// v10 browser journeys (Playwright). usage: node tests/e2e.cjs <dev-url>   (or: npm run test:e2e)
// Numbers in [brackets] refer to the mandatory checks of the QA brief.
const { chromium } = require('playwright');
let failed = 0; const skipped = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); if (!ok) failed++; };
const NO_GL = ['--disable-gpu', '--disable-webgl', '--disable-3d-apis'];
const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

(async () => {
  const url = process.argv[2];
  const b2d = await chromium.launch({ args: NO_GL });
  const ctxOf = async (browser, opts = {}, init) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, ...opts });
    if (init) await ctx.addInitScript(init);
    return ctx;
  };
  const open = async (ctx, to = url) => { const p = await ctx.newPage(); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message)); await p.goto(to); await p.waitForSelector('.home-title'); return p; };
  const next = async (p, n = 1) => { for (let i = 0; i < n; i++) await p.getByRole('button', { name: /הבא →|המשיכו לסיום/ }).click(); };
  const settle = (p) => p.waitForTimeout(900); // autosave debounce
  const draftOf = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('escapeme.draft.v2') || 'null'));
  const startGame = async (p) => { await p.getByText(/▶ לשחק|▶ המשך משחק/).first().click(); await p.getByText('קדימה, בואו נתחיל').click(); await p.getByText('התחל משחק').click(); await p.waitForSelector('[data-testid=house-2d]'); };
  const body = async (p) => (await p.locator('body').innerText()).replace(/\s+/g, ' ');

  /* ============ director: drafts ============ */
  {
    const ctx = await ctxOf(b2d); const p = await open(ctx);
    await p.locator('[data-testid=home-create]').click();
    await p.locator('[data-testid=name-input]').fill('בדיקת QA');
    await next(p);
    await p.locator('.selected-row').nth(1).getByRole('button', { name: 'הסרה' }).click();
    await settle(p);
    const d1 = await draftOf(p);
    check('[1] a 4-stage draft is written as a draft', !!d1 && d1.config.stageOrder.length === 4 && d1.config.celebrantName === 'בדיקת QA' && d1.step === 1);
    await p.reload(); await p.waitForSelector('.home-title');
    check('[1] home offers to continue the draft after refresh', /הטיוטה שמורה, ממשיכים ממנה/.test(await body(p)));
    await p.locator('[data-testid=home-create]').click();
    check('[1] the wizard reopens on the step where the creator stopped', /בחירת שלבים/.test(await p.locator('[data-testid=creator-title]').innerText()));
    check('[1] four stages and the custom name are still there', (await p.locator('.selected-row').count()) === 4);
    await p.getByRole('button', { name: '← הקודם' }).click();
    check('[1] name survived', (await p.locator('[data-testid=name-input]').inputValue()) === 'בדיקת QA');

    // [2] empty name: saved, flagged next to the field, not publishable
    await p.locator('[data-testid=name-input]').fill('   ');
    check('[2] empty name shows an error tied to the field', (await p.locator('[data-testid=name-input]').getAttribute('aria-invalid')) === 'true' && /צריך לכתוב שם/.test(await p.locator('.field-error').innerText()));
    check('[2] quick path is disabled without a name', await p.locator('[data-testid=quick-path]').isDisabled());
    await next(p); // blocked: no name, no silent advance
    check('[2] Next is blocked without a name, with an inline error', /צריך שם כדי להמשיך/.test(await p.locator('[data-testid=name-required]').innerText()) && /בדיקה|פרטים/.test(await p.locator('[data-testid=creator-title]').innerText()) && (await p.locator('.gallery-card').count()) === 0);
    await p.getByRole('button', { name: /מעבר אל 2/ }).click(); // the step rail still lets the director look around; the draft stays flagged
    await p.locator('.gallery-card:not(.selected)').first().click(); // back to five stages
    await next(p, 3); await settle(p);
    const d2 = await draftOf(p);
    check('[2] the nameless draft is still saved', !!d2 && d2.config.celebrantName.trim() === '' && d2.config.stageOrder.length === 5);
    check('[2] play / share / save are blocked', (await p.locator('[data-testid=creator-play]').isDisabled()) && (await p.locator('[data-testid=creator-share]').isDisabled()));
    check('[2] readiness names the problem and links to it', /חסר שם/.test(await p.locator('[data-testid=config-problems]').innerText()) && (await p.locator('[data-testid=config-problems] .link-btn').count()) > 0);
    await p.locator('[data-testid=config-problems] .link-btn').first().click();
    await p.waitForTimeout(200);
    check('readiness "fix" link jumps to the right screen and moves focus to its title', /פרטים/.test(await p.locator('[data-testid=creator-title]').innerText()) && (await p.evaluate(() => document.activeElement?.getAttribute('data-testid'))) === 'creator-title');
    check('no page errors (drafts)', p.errors.length === 0, p.errors[0]);
    await ctx.close();
  }

  /* ============ [14] storage failure never shows "saved" ============ */
  {
    const ctx = await ctxOf(b2d, {}, () => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (String(k).startsWith('escapeme.')) throw new DOMException('q', 'QuotaExceededError'); return o.call(this, k, v); }; });
    const p = await open(ctx);
    await p.locator('[data-testid=home-create]').click();
    await p.locator('[data-testid=name-input]').fill('מאיה'); await settle(p);
    check('[14] failed write: no "נשמר" indicator', !/נשמר/.test(await p.locator('.autosave-status').innerText()));
    check('[14] failed write: explanation + JSON backup action', /האחסון בדפדפן מלא/.test(await p.locator('[data-testid=storage-error]').innerText()) && (await p.locator('[data-testid=storage-error] button').count()) === 1);
    await ctx.close();
  }

  /* ============ director: preview = game, labels, layout ============ */
  let inroomPromptPreview = '';
  {
    const ctx = await ctxOf(b2d); const p = await open(ctx);
    await p.locator('[data-testid=home-create]').click();
    await next(p, 3);
    await p.locator('[data-testid=content-values-card]').click();
    check('[8] an in-room stage is presented as in-room in the content editor', /חידה בחדר/.test(await p.locator('[data-testid=inroom-note-values-card]').innerText()));
    await p.locator('[data-testid=preview-values-card]').click();
    const modal = p.locator('[data-testid=preview-modal]');
    inroomPromptPreview = (await modal.locator('.inroom-prompt').innerText()).trim();
    check('[8] preview of an in-room stage is the in-room code lock (3 digits), not the mini-game', (await modal.locator('[data-testid=inroom-puzzle]').count()) === 1 && (await modal.locator('.inroom-digit').count()) === 3);
    check('preview dialog is labelled and closes with Escape', !!(await modal.getAttribute('aria-label')));
    await p.keyboard.press('Escape');
    check('preview closed', (await p.locator('[data-testid=preview-modal]').count()) === 0);

    // [18] labels: every visible control of the open editor has an accessible name
    await p.locator('[data-testid=content-values-card]').click();
    await p.locator('[data-testid=content-life-order]').click();
    const audit = () => p.evaluate(() => {
      const els = [...document.querySelectorAll('input, select, textarea')].filter((e) => e.type !== 'hidden' && e.type !== 'file' && e.offsetParent !== null);
      const unnamed = els.filter((e) => !(e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || (e.id && document.querySelector(`label[for="${CSS.escape(e.id)}"]`)) || e.closest('label')));
      return { total: els.length, unnamed: unnamed.length, sample: unnamed.slice(0, 3).map((e) => e.outerHTML.slice(0, 90)), overflow: document.documentElement.scrollWidth > window.innerWidth + 1, height: document.documentElement.scrollHeight };
    });
    const a1 = await audit();
    check('[18] content editor: every field has an accessible name', a1.total > 5 && a1.unnamed === 0, `${a1.total} fields, ${a1.unnamed} unnamed ${a1.sample.join(' | ')}`);
    check('one puzzle at a time: the content screen is short', a1.total < 40 && a1.height < 4500, `${a1.total} fields, ${a1.height}px (v7 audit: 89 fields, 8831px)`);
    for (const t of ['photo-puzzle', 'family-tree', 'flashlight-objects']) {
      await p.locator(`[data-testid=content-${t}]`).click();
      const a = await audit();
      check(`[18] ${t} editor: all fields named, no horizontal scroll`, a.unnamed === 0 && !a.overflow, `${a.total} fields ${a.sample.join(' | ')}`);
    }
    await p.getByRole('button', { name: '← הקודם' }).click();
    await p.locator('[data-testid=place-values-card]').click();
    const a2 = await audit();
    check('[18] placement screen: all fields named, no horizontal scroll', a2.unnamed === 0 && !a2.overflow, `${a2.total} fields ${a2.sample.join(' | ')}`);
    // keyboard: the accordion header is a real button
    await p.locator('[data-testid=place-life-order]').focus(); await p.keyboard.press('Enter');
    check('[18] accordion opens from the keyboard', (await p.locator('[data-testid=place-life-order]').getAttribute('aria-expanded')) === 'true');
    for (const w of [412, 360]) {
      await p.setViewportSize({ width: w, height: 800 });
      for (let s = 0; s < 3; s++) {
        const o = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
        if (o) check(`[18] no horizontal scroll at ${w}px`, false, `step view ${s}`);
        await next(p).catch(() => {});
      }
      for (let s = 0; s < 3; s++) await p.getByRole('button', { name: '← הקודם' }).click().catch(() => {});
    }
    check('[18] no horizontal scroll at 412 / 360 across wizard screens', true);
    check('no page errors (director)', p.errors.length === 0, p.errors[0]);
    await ctx.close();
  }

  /* ============ player (2D route): continuity and fairness ============ */
  {
    const ctx = await ctxOf(b2d); const p = await open(ctx);
    await startGame(p);
    await p.locator('[data-testid=final-target]').click();
    check('[15] final target is locked before the conditions are met', /נעול — חסר/.test(await body(p)));
    await p.locator('[data-testid=pickup-fridge-note]').click();
    check('[10] picking up the note opens it with 412', /412/.test(await p.locator('[data-testid=item-note]').innerText()));
    await p.locator('[data-testid=item-note-close]').click();
    await p.locator('[data-testid=inv-code-note]').click();
    check('[10] the note can be read again from the bag', /412/.test(await p.locator('[data-testid=item-note]').innerText()));
    await p.locator('[data-testid=item-note-close]').click();

    // [9] hint + mistake are not erased by leaving and coming back
    await p.locator('[data-testid=spot-values-card]').click();
    await p.waitForSelector('[data-testid=inroom-puzzle]');
    check('[8] the game shows the same in-room puzzle as the preview', (await p.locator('.inroom-prompt').innerText()).trim() === inroomPromptPreview);
    await p.getByRole('button', { name: /רמז/ }).click();
    for (const d of '111') await p.locator(`.inroom-key[data-key="${d}"]`).click();
    await p.waitForTimeout(600);
    const hud1 = await p.locator('.frame').innerText();
    await p.locator('[data-testid=back-to-house]').click();
    await p.waitForSelector('[data-testid=house-2d]');
    check('[11] leaving a stage returns to the house with the session intact', (await p.locator('[data-testid=inv-code-note]').count()) === 1);
    await p.locator('[data-testid=spot-values-card]').click();
    await p.waitForSelector('[data-testid=inroom-puzzle]');
    const hintBtn = await p.getByRole('button', { name: /רמז/ }).innerText();
    const hud2 = await p.locator('.frame').innerText();
    check('[9] used hint is still used after re-entering', /נותרו 1/.test(hintBtn) && (await p.locator('[data-testid=used-hints]').count()) === 1, hintBtn);
    check('[9] the mistake penalty is still there after re-entering', /-15/.test(hud1) && /-15/.test(hud2), hud2.replace(/\s+/g, ' '));

    // [12] completed stage + collected item survive a refresh
    for (const d of '412') await p.locator(`.inroom-key[data-key="${d}"]`).click();
    await p.locator('[data-testid=inroom-finish]').click();
    await p.getByText('חזרה לבית').first().click();
    await p.waitForSelector('[data-testid=house-2d]');
    await p.waitForTimeout(300);
    await p.reload(); await p.waitForSelector('.home-title');
    check('[12] home shows "continue" with the real progress after refresh', /המשך משחק/.test(await body(p)) && /הושלמו 1 מתוך 5/.test(await p.locator('[data-testid=home-play-sub]').innerText()));
    await p.getByText('▶ המשך משחק').click(); await p.locator('[data-testid=resume-game]').waitFor();
    check('[12] the game offers Continue and Restart', (await p.locator('[data-testid=resume-game]').count()) === 1 && (await p.locator('[data-testid=restart-game]').count()) === 1);
    await p.locator('[data-testid=resume-game]').click();
    await p.waitForSelector('[data-testid=house-2d]');
    check('[12] the completed stage and the collected item are restored', (await p.locator('[data-testid=spot-values-card]').isDisabled()) && (await p.locator('[data-testid=inv-code-note]').count()) === 1 && (await p.locator('[data-testid=pickup-fridge-note]').isDisabled()));
    await p.locator('[data-testid=inv-code-note]').click();
    check('[12] the note text survives the refresh too', /412/.test(await p.locator('[data-testid=item-note]').innerText()));
    await p.locator('[data-testid=item-note-close]').click();

    // [11] a mini-game (overlay) can be left for the house without ending the session
    await p.locator('[data-testid=spot-life-order]').click();
    await p.waitForSelector('[data-testid=back-to-house]');
    await p.locator('[data-testid=back-to-house]').click();
    await p.waitForSelector('[data-testid=house-2d]');
    check('[11] back from a mini-game: progress and bag unchanged', (await p.locator('[data-testid=spot-values-card]').isDisabled()) && (await p.locator('[data-testid=inv-code-note]').count()) === 1);
    await p.locator('[data-testid=exit-menu]').click(); await p.waitForSelector('.home-title');
    check('exit to the menu keeps the progress', /הושלמו 1 מתוך 5/.test(await p.locator('[data-testid=home-play-sub]').innerText()));

    // [13] a second game neither inherits progress nor overwrites the creator's draft
    await p.locator('[data-testid=home-create]').click();
    await p.locator('[data-testid=name-input]').fill('הטיוטה שלי'); await settle(p);
    const draftBefore = JSON.stringify(await draftOf(p));
    const link = await p.evaluate(async () => {
      const s = await import('/src/store.ts'); const { DEMO_CONFIG } = await import('/src/demo.ts');
      const c = JSON.parse(JSON.stringify(DEMO_CONFIG)); c.celebrantName = 'מאיה';
      return `${location.origin}${location.pathname}#g=${s.encodeConfig(s.normalizeConfig(c))}`;
    });
    const p2 = await open(ctx, link);
    const b2 = await body(p2);
    check('[13] the linked game opens as "from a link" with no inherited progress', /הוזמנתם לחדר הבריחה של/.test(b2) && /מאיה/.test(b2) && !/הושלמו/.test(b2));
    check('[13] opening a link does not touch the draft', JSON.stringify(await draftOf(p2)) === draftBefore);
    check('[13] link mode: the prominent director button is hidden', (await p2.locator('[data-testid=home-create]').count()) === 0);
    await p2.locator('[data-testid=home-create-link]').click();
    check('[13] the director still edits the creator\'s own draft', (await p2.locator('[data-testid=name-input]').inputValue()) === 'הטיוטה שלי');
    check('no page errors (player)', p.errors.length + p2.errors.length === 0, p.errors[0] || p2.errors[0]);
    await ctx.close();
  }

  /* ============ [15][16] full 2D run, start to finish, five results ============ */
  {
    const ctx = await ctxOf(b2d); const p0 = await open(ctx);
    const link = await p0.evaluate(async () => {
      const s = await import('/src/store.ts'); const { DEMO_CONFIG } = await import('/src/demo.ts');
      const c = JSON.parse(JSON.stringify(DEMO_CONFIG)); c.celebrantName = 'ריצה מלאה';
      const order = c.stageOrder; const spots = [['living', 'tv'], ['bedroom1', 'desk'], ['hallway', 'picture'], ['bedroom1', 'wardrobe'], ['living', 'bookshelf']];
      const puzzles = [
        { kind: 'riddle', prompt: 'אחת', options: ['נכון', 'לא'], correctIndex: 0, successText: 'יפה' },
        { kind: 'code', prompt: 'שתיים', code: '4821', successText: 'יפה' },
        { kind: 'search', prompt: 'שלוש', successText: 'יפה' },
        { kind: 'riddle', prompt: 'ארבע', options: ['לא', 'לא', 'כן'], correctIndex: 2, successText: 'יפה' },
        { kind: 'code', prompt: 'חמש', code: '412', successText: 'יפה' },
      ];
      order.forEach((t, i) => { c.world.placements[t] = { room: spots[i][0], hotspot: spots[i][1], mode: 'inroom', inRoom: puzzles[i], givesItem: i === 0 ? 'brass-key' : undefined }; });
      const g = s.normalizeConfig(c);
      return g ? `${location.origin}${location.pathname}#g=${s.encodeConfig(g)}` : '';
    });
    check('[16] an all-in-room game is a valid, shareable game', link.length > 0);
    const p = await open(ctx, link);
    await startGame(p);
    await p.locator('[data-testid=final-target]').click();
    check('[15] locked at the start', /נעול — חסר/.test(await body(p)));
    const order = ['life-order', 'photo-puzzle', 'family-tree', 'flashlight-objects', 'values-card'];
    const solve = [
      async () => p.locator('[data-option="0"]').click(),
      async () => { for (const d of '4821') await p.locator(`.inroom-key[data-key="${d}"]`).click(); },
      async () => p.getByRole('button', { name: /חיפוש יסודי/ }).click(),
      async () => p.locator('[data-option="2"]').click(),
      async () => { for (const d of '412') await p.locator(`.inroom-key[data-key="${d}"]`).click(); },
    ];
    for (let i = 0; i < 5; i++) {
      await p.locator(`[data-testid=spot-${order[i]}]`).click();
      await p.waitForSelector('[data-testid=inroom-puzzle]');
      if (i === 1) check('code lock shows as many digits as the code (4)', (await p.locator('.inroom-digit').count()) === 4);
      await solve[i]();
      await p.waitForSelector('[data-testid=inroom-finish]', { timeout: 8000 });
      // double tap on finish must not record the stage twice
      await p.locator('[data-testid=inroom-finish]').evaluate((b) => { b.click(); b.click(); b.click(); });
      await p.getByText(/חזרה לבית/).first().click();
      await p.waitForSelector('[data-testid=house-2d]');
      if (i === 3) { await p.locator('[data-testid=final-target]').click(); check('[15] still locked with one stage missing', /נעול — חסר/.test(await body(p))); }
    }
    await p.locator('[data-testid=final-target]').click();
    await p.waitForSelector('.breakdown-row', { timeout: 8000 }).catch(() => {});
    check('[15] the final target opens once every condition is met', /פתחתם את היעד הסופי/.test(await body(p)));
    check('[16] the end screen lists exactly five results', (await p.locator('.breakdown-row').count()) === 5);
    const times = await p.locator('[data-testid=final-times]').innerText();
    check('end screen separates puzzle time from total play time', /זמן פתרון החידות/.test(times) && /זמן משחק כולל/.test(times), times.replace(/\s+/g, ' '));
    check('no page errors (full 2D run)', p.errors.length === 0, p.errors[0]);
    await ctx.close();
  }

  /* ============ error boundary ============ */
  {
    const ctx = await ctxOf(b2d); const p = await open(ctx);
    // a draft whose stored content is structurally broken must open (repaired), not crash
    await p.evaluate(async () => { const { DEMO_CONFIG } = await import('/src/demo.ts'); const c = JSON.parse(JSON.stringify(DEMO_CONFIG)); c.contents['life-order'] = {}; c.contents['compass-facts'] = { facts: 'x' }; localStorage.setItem('escapeme.draft.v2', JSON.stringify({ v: 2, config: c, step: 3, updatedAt: 1 })); });
    await p.reload(); await p.waitForSelector('.home-title');
    await p.locator('[data-testid=home-create]').click();
    await p.locator('[data-testid=content-life-order]').click();
    check('a draft with broken stage content opens in the editor instead of crashing', (await p.locator('[data-testid=error-boundary]').count()) === 0 && p.errors.length === 0, p.errors[0]);
    await ctx.close();
  }
  await b2d.close();

  /* ============ 3D: what this sandbox can honestly cover ============ */
  {
    const b3d = await chromium.launch({ args: GL });
    const ctx = await ctxOf(b3d, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(url); await p.waitForSelector('.home-title');
    await p.getByText('▶ לשחק').click(); await p.getByText('קדימה, בואו נתחיל').click(); await p.getByText('התחל משחק').click();
    await p.waitForFunction(() => !!window.__escapeHouse, null, { timeout: 180000 });
    const cdp = await ctx.newCDPSession(p);
    const jb = await p.locator('.house3d-joy').boundingBox(); const jx = jb.x + jb.width / 2, jy = jb.y + jb.height / 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: jx, y: jy, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: jx, y: jy - 40, id: 1 }] });
    await p.waitForFunction(() => window.__escapeHouse.pos().room === 'hallway', null, { timeout: 90000 }).catch(() => {});
    // second finger looks around while the first keeps walking
    const y0 = (await p.evaluate(() => window.__escapeHouse.pos())).yaw;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: jx, y: jy - 40, id: 1 }, { x: 300, y: 380, id: 2 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: jx, y: jy - 40, id: 1 }, { x: 230, y: 380, id: 2 }] });
    await p.waitForTimeout(500);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const pos = await p.evaluate(() => window.__escapeHouse.pos());
    check('[17-partial] 3D: one-finger joystick walks from the entrance through the arch (no teleport)', pos.room === 'hallway', pos.room);
    check('[17-partial] 3D: second finger turns the view while walking, without tilting', Math.abs(pos.yaw - y0) > 0.1 && Math.abs(pos.pitch) < 1e-6);
    await p.locator('[data-testid=switch-2d]').tap();
    await p.waitForSelector('[data-testid=house-2d]', { timeout: 15000 }).catch(() => {});
    check('player can switch to the 2D route on request, with WebGL available', (await p.locator('[data-testid=house-2d]').count()) === 1 && (await p.locator('[data-testid=switch-3d]').count()) === 1);
    check('no page errors (3D)', errs.length === 0, errs[0]);
    await b3d.close();
    skipped.push('[17] full 3D play-through by normal navigation — NOT done (software GL here; only one doorway was walked)');
    skipped.push('Physical Android / iPhone (FPS, touch feel, permissions) — NOT done');
    skipped.push('The 11 overlay mini-games were not auto-played to completion; the full run [16] uses in-room puzzles for all five stages');
    skipped.push('Screen-reader pass — NOT done (accessible names are checked in the DOM only)');
  }

  console.log('\nNOT COVERED:'); skipped.forEach((s) => console.log('  - ' + s));
  console.log(failed === 0 ? '\nALL E2E CHECKS PASSED' : `\n${failed} CHECK(S) FAILED`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
