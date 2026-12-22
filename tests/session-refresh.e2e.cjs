// V10-01: hints / penalties / time of an OPEN stage survive refresh, tab hide and leaving the stage.
// usage: node tests/session-refresh.e2e.cjs <dev-url>
// 2D route only (WebGL disabled), 390x844. Prints PASS/FAIL lines, exits non-zero on any failure.
const { chromium } = require('playwright');
let failed = 0; let passed = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); if (ok) passed++; else failed++; };
const NO_GL = ['--disable-gpu', '--disable-webgl', '--disable-3d-apis'];

(async () => {
  const url = process.argv[2];
  if (!url) { console.error('usage: node tests/session-refresh.e2e.cjs <dev-url>'); process.exit(2); }
  const browser = await chromium.launch({ args: NO_GL });
  const ctxOf = async (init) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    if (init) await ctx.addInitScript(init);
    return ctx;
  };
  const open = async (ctx) => { const p = await ctx.newPage(); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message)); await p.goto(url); await p.waitForSelector('.home-title'); return p; };
  const body = async (p) => (await p.locator('body').innerText()).replace(/\s+/g, ' ');
  const startFresh = async (p) => { await p.getByText('▶ לשחק').click(); await p.getByText('קדימה, בואו נתחיל').click(); await p.getByText('התחל משחק').click(); await p.waitForSelector('[data-testid=house-2d]'); };
  const takeNote = async (p) => { await p.locator('[data-testid=pickup-fridge-note]').click(); await p.locator('[data-testid=item-note-close]').click(); };
  const openLock = async (p) => { await p.locator('[data-testid=spot-values-card]').click(); await p.waitForSelector('[data-testid=inroom-puzzle]'); };
  const hintBtn = (p) => p.getByRole('button', { name: /רמז/ });
  const useHint = (p) => hintBtn(p).click();
  const wrongCode = async (p) => { for (const d of '111') await p.locator(`.inroom-key[data-key="${d}"]`).click(); await p.waitForTimeout(600); };
  const hud = async (p) => (await p.locator('.frame').innerText()).replace(/\s+/g, ' ');
  /** the stored session of the (single) game played in this context, read straight from localStorage */
  const stored = (p) => p.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.startsWith('escapeme.session.') && x !== 'escapeme.session.index' && (() => { try { return JSON.parse(localStorage.getItem(x)).v === 1; } catch { return false; } })());
    return k ? JSON.parse(localStorage.getItem(k)) : null;
  });
  const carryOf = (s) => (s && s.carry && s.carry['values-card']) || null;
  const reloadAndContinue = async (p) => {
    await p.reload(); await p.waitForSelector('.home-title');
    const home = await body(p);
    await p.getByText('▶ המשך משחק').click({ timeout: 5000 }).catch(() => {});
    await p.locator('[data-testid=resume-game]').waitFor({ timeout: 5000 }).catch(() => {}); // the player screen is its own download
    const offered = (await p.locator('[data-testid=resume-game]').count()) === 1;
    if (offered) { await p.locator('[data-testid=resume-game]').click(); await p.waitForSelector('[data-testid=house-2d]'); }
    return { home, offered };
  };

  /* 1. back to the house and re-enter keeps hint + penalty */
  {
    const ctx = await ctxOf(); const p = await open(ctx);
    await startFresh(p); await takeNote(p); await openLock(p);
    check('1 fresh stage starts with 2 hints', /נותרו 2/.test(await hintBtn(p).innerText()));
    await useHint(p); await wrongCode(p);
    check('1 penalty -15 is shown before leaving', /-15/.test(await hud(p)), await hud(p));
    await p.locator('[data-testid=back-to-house]').click(); await p.waitForSelector('[data-testid=house-2d]');
    await openLock(p);
    const btn = await hintBtn(p).innerText();
    check('1 back to house + re-enter: hint stays used and visible', /נותרו 1/.test(btn) && (await p.locator('[data-testid=used-hints]').count()) === 1, btn);
    check('1 back to house + re-enter: penalty stays', /-15/.test(await hud(p)), await hud(p));
    check('1 no page errors', p.errors.length === 0, p.errors[0]);
    await ctx.close();
  }

  /* 2. direct reload INSIDE the puzzle after a hint and a mistake (the V10-01 repro) */
  {
    const ctx = await ctxOf(); const p = await open(ctx);
    await startFresh(p); await takeNote(p); await openLock(p);
    await useHint(p); await wrongCode(p);
    const before = carryOf(await stored(p));
    check('2 hint + mistake are in the stored session before any reload', !!before && before.hintsUsed === 1 && before.points === -15, JSON.stringify(before));
    const r = await reloadAndContinue(p);
    check('2 after reload the game offers continue', /המשך משחק/.test(r.home) && r.offered);
    const after = await stored(p);
    check('2 stored session carry is non-empty after reload + continue', !!after && Object.keys(after.carry).length > 0 && carryOf(after)?.hintsUsed === 1 && carryOf(after)?.points === -15, JSON.stringify(after && after.carry));
    await openLock(p);
    const btn = await hintBtn(p).innerText();
    check('2 reload inside the puzzle: hint stays used and visible', /נותרו 1/.test(btn) && (await p.locator('[data-testid=used-hints]').count()) === 1, btn);
    check('2 reload inside the puzzle: penalty stays', /-15/.test(await hud(p)), await hud(p));
    check('2 the collected note survived too', (await p.locator('[data-testid=inv-code-note]').count()) === 1);
    check('2 no page errors', p.errors.length === 0, p.errors[0]);
    await ctx.close();
  }

  /* 3. nothing finished, no item collected, only a hint used -> reload still offers continue */
  {
    const ctx = await ctxOf(); const p = await open(ctx);
    await startFresh(p); await openLock(p); // fridge note NOT taken
    await useHint(p);
    const s = await stored(p);
    check('3 session holds only a carry (no result, no item)', !!s && s.results.length === 0 && s.inventory.length === 0 && carryOf(s)?.hintsUsed === 1, JSON.stringify(s && { r: s.results.length, i: s.inventory.length, c: s.carry }));
    const r = await reloadAndContinue(p);
    check('3 home screen offers continue for a carry-only session', /המשך משחק/.test(r.home), r.home.slice(0, 160));
    check('3 the game offers continue (resume button)', r.offered);
    await openLock(p);
    const btn = await hintBtn(p).innerText();
    check('3 the hint is still used after reload', /נותרו 1/.test(btn) && (await p.locator('[data-testid=used-hints]').count()) === 1, btn);
    check('3 no page errors', p.errors.length === 0, p.errors[0]);
    await ctx.close();
  }

  /* 4. an older carry was already saved, then ANOTHER hint + mistake -> the newer values win */
  {
    const ctx = await ctxOf(); const p = await open(ctx);
    await startFresh(p); await takeNote(p); await openLock(p);
    await useHint(p); await wrongCode(p);
    await p.locator('[data-testid=back-to-house]').click(); await p.waitForSelector('[data-testid=house-2d]');
    const old = carryOf(await stored(p));
    check('4 the first carry is saved (1 hint, -15)', !!old && old.hintsUsed === 1 && old.points === -15, JSON.stringify(old));
    await openLock(p);
    await useHint(p); await wrongCode(p);
    const fresh = carryOf(await stored(p));
    check('4 the stored carry is updated at once (2 hints, -30)', !!fresh && fresh.hintsUsed === 2 && fresh.points === -30, JSON.stringify(fresh));
    const r = await reloadAndContinue(p);
    check('4 continue is offered', r.offered);
    await openLock(p);
    const btn = await hintBtn(p).innerText();
    check('4 after reload both hints are used (button disabled, 2 hints listed)', (await hintBtn(p).isDisabled()) && !/נותרו/.test(btn) && (await p.locator('[data-testid=used-hints] > div').count()) === 2, btn);
    check('4 after reload the penalty is -30, not the stale -15', /-30/.test(await hud(p)), await hud(p));
    check('4 no page errors', p.errors.length === 0, p.errors[0]);
    await ctx.close();
  }

  /* 5. tab hidden -> the carry is already in localStorage, without any reload.
     Reliability note: this is a SIMULATION. document.visibilityState is overridden with
     Object.defineProperty and a synthetic `visibilitychange` event is dispatched, so it proves that the
     app's handler flushes synchronously when it sees "hidden". It does not prove that a real browser
     (especially iOS Safari / Android Chrome when the app is swiped away) fires the event — that needs a
     physical device. To make the assertion meaningful, the stored `seconds` is checked to advance:
     hint/mistake writes happen earlier, so only the hide flush (or the 5 s tick, excluded by timing
     as far as possible) can bring the newer elapsed time into storage. */
  {
    const ctx = await ctxOf(); const p = await open(ctx);
    await startFresh(p); await takeNote(p); await openLock(p);
    await useHint(p);
    const s0 = carryOf(await stored(p));
    // wait until the on-screen timer has moved past what is stored, but not onto a 5 s periodic save
    await p.waitForFunction((sec0) => {
      const m = /(\d\d):(\d\d)/.exec(document.querySelector('.hud')?.textContent || '');
      const s = m ? Number(m[1]) * 60 + Number(m[2]) : 0;
      return s > sec0 && s % 5 !== 0;
    }, s0 ? s0.seconds : 0, { timeout: 8000 });
    const hidden = await p.evaluate(() => {
      const k = Object.keys(localStorage).find((x) => x.startsWith('escapeme.session.') && x !== 'escapeme.session.index' && localStorage.getItem(x).startsWith('{'));
      const secBefore = JSON.parse(localStorage.getItem(k)).carry['values-card'].seconds;
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
      // read back SYNCHRONOUSLY, in the same task: no React render or effect can have run in between
      const c = JSON.parse(localStorage.getItem(k)).carry['values-card'];
      return { secBefore, c };
    });
    check('5 tab hidden: carry (hint) is in localStorage synchronously, no reload', !!hidden.c && hidden.c.hintsUsed === 1, JSON.stringify(hidden));
    check('5 tab hidden: the flush itself wrote newer elapsed time', hidden.c.seconds > hidden.secBefore, `${hidden.secBefore}s -> ${hidden.c.seconds}s`);
    await p.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await wrongCode(p);
    check('5 back to visible: the game goes on and the hint is still used', /נותרו 1/.test(await hintBtn(p).innerText()) && /-15/.test(await hud(p)), await hud(p));
    check('5 no page errors', p.errors.length === 0, p.errors[0]);
    await ctx.close();
  }

  /* 6. blocked storage: the player is told, and nothing claims the game was saved */
  {
    const ctx = await ctxOf(() => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (String(k).startsWith('escapeme.session.')) throw new DOMException('q', 'QuotaExceededError'); return o.call(this, k, v); }; });
    const p = await open(ctx);
    await startFresh(p);
    await p.waitForSelector('.world-toast');
    const house = await body(p);
    check('6 blocked storage: the house shows the storage warning', /לא נשמר/.test(await p.locator('.world-toast').innerText()), (await p.locator('.world-toast').innerText()).slice(0, 80));
    check('6 blocked storage: the house does not claim the progress is saved', !/ההתקדמות נשמרת\)/.test(house) && /לא נשמרת/.test(await p.locator('[data-testid=exit-menu]').innerText()));
    await openLock(p); await useHint(p); await wrongCode(p);
    const inPuzzle = await body(p);
    check('6 blocked storage: the warning is still visible inside the puzzle, shown once', (await p.locator('.world-toast').count()) === 1 && /לא נשמר/.test(inPuzzle));
    check('6 blocked storage: no success wording inside the puzzle', !/נשמר בהצלחה|ההתקדמות נשמרת\)|שומרת את המשחק/.test(inPuzzle));
    check('6 blocked storage: nothing was written', (await stored(p)) === null);
    await p.locator('[data-testid=back-to-house]').click(); await p.waitForSelector('[data-testid=house-2d]');
    await openLock(p);
    check('6 blocked storage: within the tab the hint and penalty still count', /נותרו 1/.test(await hintBtn(p).innerText()) && /-15/.test(await hud(p)));
    await p.reload(); await p.waitForSelector('.home-title');
    check('6 blocked storage: after reload the home screen does not pretend there is a saved game', !/המשך משחק/.test(await body(p)));
    check('6 no page errors', p.errors.length === 0, p.errors[0]);
    await ctx.close();
  }

  await browser.close();
  console.log(`\n${passed} PASS, ${failed} FAIL`);
  console.log(failed === 0 ? 'ALL SESSION-REFRESH CHECKS PASSED' : `${failed} CHECK(S) FAILED`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
