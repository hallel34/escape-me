// Family-tree mini-game through the real UI (V10-02, V10-03). usage: node tests/family-tree.e2e.cjs <dev-url>
const { chromium } = require('playwright');
let failed = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); if (!ok) failed++; };
const NO_GL = ['--disable-gpu', '--disable-webgl', '--disable-3d-apis'];

(async () => {
  const url = process.argv[2];
  if (!url) { console.error('usage: node tests/family-tree.e2e.cjs <dev-url>'); process.exit(2); }
  const browser = await chromium.launch({ args: NO_GL });
  const newCtx = () => browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const open = async (ctx, to = url) => { const p = await ctx.newPage(); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message)); await p.goto(to); await p.waitForSelector('.home-title'); return p; };
  const startGame = async (p) => { await p.getByText(/▶ לשחק|▶ המשך משחק/).first().click(); await p.getByText('קדימה, בואו נתחיל').click(); await p.getByText('התחל משחק').click(); await p.waitForSelector('[data-testid=house-2d]'); };
  const body = async (p) => (await p.locator('body').innerText()).replace(/\s+/g, ' ');
  const settle = (p) => p.waitForTimeout(900); // autosave debounce
  const draftOf = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('escapeme.draft.v2') || 'null'));
  /** Build a `#g=` link for the demo game with a replaced family tree. `strict` = go through normalizeConfig. */
  const linkFor = (p, tree, strict) => p.evaluate(async ({ tree, strict }) => {
    const s = await import('/src/store.ts'); const { DEMO_CONFIG } = await import('/src/demo.ts');
    const c = JSON.parse(JSON.stringify(DEMO_CONFIG)); c.celebrantName = 'בדיקת עץ';
    Object.assign(c.contents['family-tree'], tree);
    const g = strict ? s.normalizeConfig(c) : c;
    return g ? `${location.origin}${location.pathname}#g=${s.encodeConfig(g)}` : '';
  }, { tree, strict });
  const chipsNamed = (p, name) => p.locator('.ft-chip').filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) });
  const slot = (p, i) => p.locator(`[data-testid=ft-slot-${i}]`);
  // an armed slot pulses forever (CSS), so Playwright never sees it "stable": a forced click is still a real mouse click on it
  // ...so the test itself makes sure the slot is really the element under the pointer (centred, not under a sticky bar)
  const tapSlot = async (p, i) => {
    const hit = await slot(p, i).evaluate((el) => {
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!top && el.contains(top);
    });
    if (!hit) check(`slot ${i} is reachable by a tap`, false, 'another element covers it');
    await slot(p, i).click({ force: true });
  };
  const place = async (p, i, name) => { await chipsNamed(p, name).first().click(); await tapSlot(p, i); };
  const enterTree = async (p) => { await p.locator('[data-testid=spot-family-tree]').click(); await p.waitForSelector('.ft-tree'); };
  const stageDone = async (p) => { await p.getByText('סיימת את השלב!').waitFor({ timeout: 8000 }).catch(() => {}); return /סיימת את השלב!/.test(await body(p)); };

  /* ===== (a) two relatives called דוד (+ a decoy called דוד) ===== */
  {
    const ctx = await newCtx(); const p0 = await open(ctx);
    const slots = [
      { id: 'gf', role: 'סבא', name: 'דוד', gen: 0 },
      { id: 'dad', role: 'אבא', name: ' דוד ', gen: 1 },
      { id: 'mom', role: 'אמא', name: 'מיכל', gen: 1 },
      { id: 'kid', role: 'ילדה', name: 'נועה', gen: 2 },
    ];
    const link = await linkFor(p0, { slots, decoys: ['דוד', 'השכן אבי', '  '] }, true);
    check('(a) a tree with two members named דוד is a valid, shareable game', link.length > 0);
    const p = await open(ctx, link);
    check('(a) the link opens without an error banner', (await p.locator('[data-testid=app-banner]').count()) === 0);
    await startGame(p); await enterTree(p);
    check('(a) one chip per relative: exactly two דוד chips (the identical decoy is not a third)', (await chipsNamed(p, 'דוד').count()) === 2, `${await chipsNamed(p, 'דוד').count()} chips`);
    check('(a) 5 chips in total: 4 relatives + 1 real decoy, no blank chip', (await p.locator('.ft-chip').count()) === 5, `${await p.locator('.ft-chip').count()}`);
    // a wrong name does not fill the slot
    await chipsNamed(p, 'מיכל').first().click(); await tapSlot(p, 0);
    check('(a) a wrong name is rejected', (await slot(p, 0).getAttribute('data-state')) === 'empty');
    await chipsNamed(p, 'מיכל').first().click(); // put it back down
    await place(p, 0, 'דוד');
    check('(a) first דוד placed', (await slot(p, 0).getAttribute('data-state')) === 'placed');
    check('(a) V10-02: placing one דוד consumes exactly one chip — the other is still there', (await chipsNamed(p, 'דוד').count()) === 1, `${await chipsNamed(p, 'דוד').count()} left`);
    await place(p, 1, 'דוד');
    check('(a) second דוד placed on the other slot', (await slot(p, 1).getAttribute('data-state')) === 'placed' && (await chipsNamed(p, 'דוד').count()) === 0);
    await place(p, 2, 'מיכל'); await place(p, 3, 'נועה');
    check('(a) the tree reports success', (await p.locator('[data-testid=ft-success]').count()) === 1);
    check('(a) the stage reaches the stage-done screen', await stageDone(p));
    check('(a) no page errors', p.errors.length === 0, p.errors[0]);
    await ctx.close();
  }

  /* ===== (b) the demo tree, 8 members ===== */
  {
    const ctx = await newCtx(); const p = await open(ctx);
    const names = await p.evaluate(async () => { const { DEMO_CONFIG } = await import('/src/demo.ts'); return DEMO_CONFIG.contents['family-tree'].slots.map((s) => s.name); });
    check('(b) the demo tree has 8 members', names.length === 8, `${names.length}`);
    await startGame(p); await enterTree(p);
    check('(b) 8 name chips + 2 decoys', (await p.locator('.ft-chip').count()) === 10, `${await p.locator('.ft-chip').count()}`);
    for (let i = 0; i < names.length; i++) await place(p, i, names[i]);
    const states = await p.locator('.ft-slot').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid') + ':' + e.getAttribute('data-state')).join(' '));
    check('(b) all 8 slots are placed', (await p.locator('.ft-slot[data-state=placed]').count()) === 8, states);
    check('(b) the demo tree reaches the stage-done screen', await stageDone(p));
    check('(b) no page errors', p.errors.length === 0, p.errors[0]);
    await ctx.close();
  }

  /* ===== (c) a slot without a name: refused as a link, blocked (but saved) in the director ===== */
  {
    const ctx = await newCtx(); const p0 = await open(ctx);
    const slots = [
      { id: 'dad', role: 'אבא', name: 'דוד', gen: 1 },
      { id: 'mom', role: 'אמא', name: 'מיכל', gen: 1 },
      { id: 'bro', role: 'אח קטן', name: '', gen: 2 },
    ];
    check('(c) normalizeConfig refuses a tree with a nameless slot', (await linkFor(p0, { slots }, true)) === '');
    const raw = await linkFor(p0, { slots }, false); // what a hand-made / older link would carry
    const p = await open(ctx, raw);
    const banner = p.locator('[data-testid=app-banner]');
    check('(c) the link is refused with the invalid-link banner', (await banner.count()) === 1 && /לא מכיל משחק EscapeMe שאפשר לשחק בו/.test(await banner.first().innerText()), (await banner.count()) ? (await banner.first().innerText()).slice(0, 60) : 'no banner');
    check('(c) the refused game is not offered as a linked game', !/בדיקת עץ/.test(await body(p)));
    await ctx.close();

    // director, through the real editor: empty the name of the last relative of the demo tree
    const ctx2 = await newCtx(); const d = await open(ctx2);
    await d.locator('[data-testid=home-create]').click();
    for (let i = 0; i < 3; i++) await d.getByRole('button', { name: /הבא →|המשיכו לסיום/ }).click();
    await d.locator('[data-testid=content-family-tree]').click();
    const rows = d.locator('.ft-editor-slot');
    check('(c) the editor lists the 8 demo relatives', (await rows.count()) === 8, `${await rows.count()}`);
    const role = await rows.nth(7).locator('input').nth(0).inputValue();
    for (const [label, value] of [['empty', ''], ['whitespace-only', '   ']]) {
      await rows.nth(7).locator('input').nth(1).fill(value);
      check(`(c) ${label} name: the editor flags the slot right next to the field`, (await d.locator('[data-testid=ft-missing-name-7]').count()) === 1);
    }
    await settle(d);
    const saved = await draftOf(d);
    const savedSlots = saved?.config?.contents?.['family-tree']?.slots ?? [];
    check('(c) the draft is still saved, with the nameless slot kept as written', savedSlots.length === 8 && savedSlots[7].name === '   ' && savedSlots[7].role === role, JSON.stringify(savedSlots[7]));
    // the director's preview plays the DRAFT: the nameless slot must not soft-lock it
    await d.locator('[data-testid=preview-family-tree]').click();
    const modal = d.locator('[data-testid=preview-modal]');
    await modal.locator('.ft-tree').waitFor();
    check('(c) preview: the nameless slot is shown as "missing name" and is not required', (await modal.locator('[data-testid=ft-slot-7]').getAttribute('data-state')) === 'blank' && /מתוך 7 מקומות/.test(await modal.innerText()) && (await modal.locator('.ft-chip').count()) === 9, `${await modal.locator('.ft-chip').count()} chips`);
    for (let i = 0; i < 7; i++) await place(d, i, savedSlots[i].name);
    check('(c) preview: the other 7 relatives complete the tree (no soft-lock)', (await modal.locator('[data-testid=ft-success]').count()) === 1);
    await d.keyboard.press('Escape');
    await d.locator('[data-testid=preview-modal]').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
    check('(c) no storage error is shown', (await d.locator('[data-testid=storage-error]').count()) === 0);
    await d.getByRole('button', { name: /הבא →|המשיכו לסיום/ }).click();
    await d.waitForSelector('[data-testid=creator-play]');
    check('(c) play and share are disabled', (await d.locator('[data-testid=creator-play]').isDisabled()) && (await d.locator('[data-testid=creator-share]').isDisabled()));
    const txt4 = await d.locator('[data-testid=config-problems]').first().innerText();
    check('(c) the share screen names the problem too', /חסר שם/.test(txt4) && txt4.includes(role), txt4.replace(/\s+/g, ' ').slice(0, 140));
    // the draft survives a reload and still is not playable
    await settle(d);
    await d.reload(); await d.waitForSelector('.home-title');
    const after = await draftOf(d);
    check('(c) after a reload the draft is intact', after?.config?.contents?.['family-tree']?.slots?.length === 8 && after.config.contents['family-tree'].slots[7].name === '   ');
    // fixing the name unblocks the game
    await d.locator('[data-testid=home-create]').click();
    await d.locator('[data-testid=config-problems] .link-btn').first().click(); // "לתיקון" jumps to the family-tree editor
    await d.waitForSelector('.ft-editor-slot');
    await d.locator('.ft-editor-slot').nth(7).locator('input').nth(1).fill('יונתן');
    await d.getByRole('button', { name: /הבא →|המשיכו לסיום/ }).click();
    await d.waitForSelector('[data-testid=creator-play]');
    check('(c) writing a name unblocks play and share', !(await d.locator('[data-testid=creator-play]').isDisabled()) && !(await d.locator('[data-testid=creator-share]').isDisabled()) && (await d.locator('[data-testid=config-problems]').count()) === 0);
    check('(c) no page errors', d.errors.length === 0, d.errors[0]);
    await ctx2.close();
  }

  await browser.close();
  console.log(failed === 0 ? '\nALL FAMILY-TREE E2E CHECKS PASSED' : `\n${failed} CHECK(S) FAILED`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
