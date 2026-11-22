// v9 acceptance checks. usage: node tools/verify-v9.cjs <dev-url> <big-image.png>
// Needs the Vite dev server (it imports /src/store.ts in the page for the validation-layer checks).
const { chromium } = require('playwright');
const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); if (!ok) failed++; };

(async () => {
  const [url, bigImage] = process.argv.slice(2);
  const browser = await chromium.launch({ args: GL });
  const newPage = async (opts = {}, init) => {
    const ctx = await browser.newContext({ viewport: { width: 420, height: 860 }, deviceScaleFactor: 1, ...opts });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
    if (init) await ctx.addInitScript(init);
    const page = await ctx.newPage();
    page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message));
    return page;
  };
  const toStep = async (page, n) => { for (let i = 0; i < n; i++) await page.getByRole('button', { name: /הבא →|המשיכו לסיום/ }).click(); };

  /* ---------- 1. photo upload -> compressed -> #g= round trip ---------- */
  let link = '';
  {
    const page = await newPage();
    await page.goto(url);
    await page.getByText('במאי · יצירת משחק').click();
    await toStep(page, 3);
    await page.locator('[data-testid=content-photo-puzzle]').click(); // v10: one puzzle open at a time
    await page.setInputFiles('[data-testid=photo-upload-input]', bigImage);
    await page.waitForFunction(() => /מתאימה לשיתוף/.test(document.querySelector('[data-testid=photo-upload-status]')?.textContent || ''), null, { timeout: 30000 });
    await page.waitForTimeout(900); // autosave debounce
    const info = await page.evaluate(async () => {
      const c = JSON.parse(localStorage.getItem('escapeme.draft.v2')).config;
      const u = c.contents['photo-puzzle'].imageUrl;
      const img = new Image(); img.src = u; await img.decode();
      const b64 = u.slice(u.indexOf(',') + 1);
      return { mime: u.slice(5, u.indexOf(';')), bytes: Math.floor(b64.length * 3 / 4), w: img.naturalWidth, h: img.naturalHeight };
    });
    check('upload is WebP', info.mime === 'image/webp', info.mime);
    check('upload <= 600x450', info.w <= 600 && info.h <= 450, `${info.w}x${info.h}`);
    check('upload under 30KB', info.bytes <= 30 * 1024, `${(info.bytes / 1024).toFixed(1)}KB (source 2400x1800 PNG)`);
    await toStep(page, 1);
    page.once('dialog', (d) => d.accept()); // the game still carries the demo name: sharing asks to confirm (v11.1)
    await page.locator('[data-testid=creator-share]').click();
    await page.waitForFunction(() => /הועתק/.test(document.body.innerText), null, { timeout: 15000 });
    link = await page.evaluate(() => navigator.clipboard.readText());
    check('share link uses compressed format', /#g=z\./.test(link));
    check('share link fits WhatsApp (<60,000 chars)', link.length < 60000, `${link.length} chars`);
    const page2 = await newPage();
    await page2.goto(link);
    await page2.waitForSelector('.home-title');
    // v10: a linked game is played from the link itself (it is never written into the draft)
    const rt = await page2.evaluate(async () => { const s = await import('/src/store.ts'); const c = s.decodeConfig(location.hash.slice(3)); return c ? c.contents['photo-puzzle'].imageUrl : ''; });
    const orig = await page.evaluate(() => JSON.parse(localStorage.getItem('escapeme.draft.v2')).config.contents['photo-puzzle'].imageUrl);
    check('linked game is shown as "from a link" and not saved as the draft', /משחק שקיבלתם בקישור/.test(await page2.locator('body').innerText()));
    check('link decodes to the same photo after reload', rt === orig && rt.length > 1000, `${rt.length} chars`);
    check('no error banner on a good link', (await page2.locator('[data-testid=app-banner]').count()) === 0);
    check('no page errors (round trip)', page.errors.length + page2.errors.length === 0);
  }

  /* ---------- 2. broken links ---------- */
  for (const [name, bad] of [['truncated link', link.slice(0, Math.floor(link.length / 2))], ['mangled link', url + '#g=z.@@@not-base64@@@'], ['old-format garbage', url + '#g=AAAA']]) {
    const page = await newPage();
    await page.goto(bad);
    await page.waitForSelector('.home-title');
    const banner = await page.locator('[data-testid=app-banner]').first().innerText().catch(() => '');
    const body = await page.locator('body').innerText();
    check(`${name}: Hebrew error banner`, /פגום|לא מכיל משחק/.test(banner), banner.slice(0, 60));
    check(`${name}: falls back to the demo game`, /נועה/.test(body) && !/נועה \(דוגמה\)/.test(body) && /משחק דוגמה/.test(body));
  }

  /* ---------- 3. validation layer (store.ts) ---------- */
  {
    const page = await newPage();
    await page.goto(url);
    const r = await page.evaluate(async () => {
      const s = await import('/src/store.ts'); const { DEMO_CONFIG } = await import('/src/demo.ts');
      const clone = (v) => JSON.parse(JSON.stringify(v));
      const clash = clone(DEMO_CONFIG);
      clash.world.placements['photo-puzzle'] = { ...clash.world.placements['life-order'] }; // two stages on living:tv
      clash.world.pickups[0].room = 'living'; clash.world.pickups[0].hotspot = 'tv';      // and a hidden item too
      const problems = s.configProblems(clash);
      const repaired = s.decodeConfig(s.encodeConfig(clash));
      const dup = clone(DEMO_CONFIG); dup.stageOrder[1] = dup.stageOrder[0];
      const ir = s.sanitizeInRoom({ kind: 'riddle', prompt: 'x', options: ['א', '', 'ב', ''], correctIndex: 2, successText: 'y' });
      const ir1 = s.sanitizeInRoom({ kind: 'riddle', prompt: 'x', options: ['רק אחת', '', '', ''], correctIndex: 0, successText: 'y' });
      const irCode = s.sanitizeInRoom({ kind: 'code', prompt: 'x', code: '48213', successText: 'y' });
      const old = btoa(unescape(encodeURIComponent(JSON.stringify(DEMO_CONFIG)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      return {
        problems, conflictsBefore: s.findSpotConflicts(clash.world, clash.stageOrder).length,
        conflictsAfter: repaired ? s.findSpotConflicts(repaired.world, repaired.stageOrder).length : -1,
        dupRejected: s.decodeConfig(s.encodeConfig(dup)) === null, dupProblem: s.configProblems(dup).some((p) => /פעמיים/.test(p)),
        ir, ir1kind: ir1.kind, codeLen: irCode.code.length,
        oldFormatStillLoads: !!s.decodeConfig(old),
        demoFamily: DEMO_CONFIG.world.placements['family-tree'].mode, demoClean: s.configProblems(DEMO_CONFIG).length,
      };
    });
    check('two stages + item on one object are reported', r.conflictsBefore === 1 && r.problems.some((p) => /התנגשות/.test(p)), r.problems[0]);
    check('loading such a game repairs the collision', r.conflictsAfter === 0);
    check('duplicate mini-game in stageOrder is rejected', r.dupRejected && r.dupProblem);
    check('riddle options: empties dropped, correctIndex follows', JSON.stringify(r.ir.options) === '["א","ב"]' && r.ir.correctIndex === 1, JSON.stringify(r.ir.options) + ' idx ' + r.ir.correctIndex);
    check('riddle with <2 answers degrades to a solvable search', r.ir1kind === 'search');
    check('5-digit code is kept (lock shows 5 digits)', r.codeLen === 5);
    check('v8 links (plain base64) still load', r.oldFormatStillLoads);
    check('demo: family-tree is the overlay board; demo has no problems', r.demoFamily === 'overlay' && r.demoClean === 0);
  }

  /* ---------- 4. director UI: occupancy, first-free hotspot, blocking, number field ---------- */
  {
    const page = await newPage();
    await page.goto(url);
    await page.getByText('במאי · יצירת משחק').click();
    await toStep(page, 1);
    // swap flashlight-objects for compass-facts (has numeric inputs)
    await page.locator('.selected-row', { hasText: 'פנס' }).getByRole('button', { name: 'הסרה' }).click().catch(() => {});
    if ((await page.locator('.selected-row').count()) === 5) await page.locator('.selected-row').nth(3).getByRole('button', { name: 'הסרה' }).click();
    await page.locator('.gallery-card:has(.art-compass-facts)').click();
    check('picker: exactly 5 distinct stages', (await page.locator('.selected-row').count()) === 5);
    await toStep(page, 1);
    // living: bookshelf (object #0) is values-card, tv is life-order. Moving photo-puzzle to the living room must pick a FREE object.
    await page.locator('[data-testid=place-photo-puzzle]').click();
    await page.selectOption('[data-testid=room-photo-puzzle]', 'living');
    const picked = await page.locator('[data-testid=hotspot-photo-puzzle]').inputValue();
    check('room change picks the first FREE object', !['bookshelf', 'tv', 'sofa'].includes(picked), picked);
    const disabled = await page.locator('[data-testid=hotspot-photo-puzzle] option:disabled').allInnerTexts();
    check('taken objects are marked and disabled', disabled.length === 3 && disabled.every((t) => /תפוס/.test(t)), disabled.join(' | '));
    check('occupancy chips shown', (await page.locator('.spot-chip.taken').count()) >= 2);
    check('no problems box while valid', (await page.locator('[data-testid=config-problems]').count()) === 0);
    // force a collision through the store and make sure save/export/share are blocked
    await toStep(page, 1);
    await page.locator('[data-testid=content-compass-facts]').click();
    // numeric field: clear completely, type a new number, clamp on blur
    const num = page.locator('input[type=number]').nth(1); // bearing 0-359
    await num.click(); await num.fill('');
    check('number field can be emptied', (await num.inputValue()) === '');
    await num.pressSequentially('725'); 
    check('no clamp while typing', (await num.inputValue()) === '725');
    await num.blur(); await page.waitForTimeout(100);
    const v = Number(await num.inputValue());
    check('value normalised on blur', v >= 0 && v <= 359, String(v));
    await num.fill(''); await num.blur(); await page.waitForTimeout(100);
    check('empty on blur keeps the last good value', (await num.inputValue()) === String(v));
    check('no page errors (director)', page.errors.length === 0, page.errors[0]);
  }
  {
    // a draft that already contains a collision (e.g. edited JSON in localStorage is repaired on load, so inject via import box)
    const page = await newPage();
    await page.goto(url);
    await page.getByText('במאי · יצירת משחק').click();
    await toStep(page, 2);
    // put the final target on the object of a stage via the UI is impossible (option disabled) — verify that directly:
    await page.locator('[data-testid=place-life-order]').click();
    const ok = await page.evaluate(() => { const sel = document.querySelector('[data-testid=hotspot-life-order]'); const opt = [...sel.options].find((o) => o.value === 'bookshelf'); return !!opt && opt.disabled; });
    check('cannot select an object another stage already uses', ok);
  }

  /* ---------- 5. storage full ---------- */
  {
    const page = await newPage({}, () => {
      const orig = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { if (String(k).startsWith('escapeme.')) throw new DOMException('quota', 'QuotaExceededError'); return orig.call(this, k, v); };
    });
    await page.goto(url);
    await page.getByText('במאי · יצירת משחק').click();
    await page.locator('[data-testid=name-input]').fill('בדיקה');
    await page.waitForSelector('[data-testid=storage-error]', { timeout: 5000 }).catch(() => {});
    const t = await page.locator('[data-testid=storage-error]').innerText().catch(() => '');
    check('QuotaExceededError shows a Hebrew banner with JSON export', /האחסון בדפדפן מלא/.test(t) && /ייצוא JSON/.test(t), t.slice(0, 50));
  }

  /* ---------- 6. audio note on share ---------- */
  {
    const page = await newPage();
    await page.goto(url);
    await page.evaluate(async () => {
      const { DEMO_CONFIG } = await import('/src/demo.ts'); const c = JSON.parse(JSON.stringify(DEMO_CONFIG));
      c.celebrantName = 'מאיה'; c.contents['inspiration-message'].audioDataUrl = 'data:audio/webm;base64,' + 'A'.repeat(4000);
      localStorage.setItem('escapeme.config.v1', JSON.stringify(c));
    });
    await page.reload();
    await page.getByText('במאי · יצירת משחק').click();
    await toStep(page, 4);
    check('recording notice visible before sharing', /לא עוברת בקישור/.test(await page.locator('[data-testid=audio-note]').innerText().catch(() => '')));
    await page.locator('[data-testid=creator-share]').click();
    await page.waitForSelector('[data-testid=share-note]', { timeout: 10000 }).catch(() => {});
    check('share shows the recording explanation', /ההקלטה הקולית לא עוברת בקישור/.test(await page.locator('[data-testid=share-note]').innerText().catch(() => '')));
    const l = await page.evaluate(() => navigator.clipboard.readText());
    const hasAudio = await page.evaluate(async (l) => { const s = await import('/src/store.ts'); const c = s.decodeConfig(l.split('#g=')[1]); return !!c.contents['inspiration-message'].audioDataUrl; }, l);
    check('recording is not inside the link', hasAudio === false);
  }

  /* ---------- 7. 3D house: context loss + 360x800 RTL layout ---------- */
  {
    const page = await newPage({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });
    await page.goto(url);
    await page.getByText('▶ לשחק').click(); await page.getByText('קדימה, בואו נתחיל').click(); await page.getByText('התחל משחק').click();
    await page.waitForFunction(() => !!window.__escapeHouse, null, { timeout: 180000 });
    await page.evaluate(() => window.__escapeHouse.teleportToHotspot('bedroom2', 'safe')); await page.waitForTimeout(1500);
    const lay = await page.evaluate(() => {
      const r = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
      const hit = (a, b) => a && b && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
      const joy = r('.house3d-joy'), prompt = r('.house3d-promptbar'), top = r('.house3d-top'), inv = r('.house3d-inv'), chips = r('.house3d-chips'), room = r('.house3d-room'), exit = r('.house3d-exit'), goal = r('.house3d-goal');
      return { joyPrompt: hit(joy, prompt), topPrompt: hit(top, prompt), topJoy: hit(top, joy), invChips: hit(inv, chips), roomChips: hit(room, chips), exitGoal: hit(exit, goal), overflowX: document.documentElement.scrollWidth > window.innerWidth,
        inside: [joy, prompt, inv, chips, room, exit, goal].every((b) => b && b.l >= 0 && b.r <= window.innerWidth + 0.5), dir: getComputedStyle(document.querySelector('.house3d')).direction, promptShown: document.querySelector('.house3d-promptbar').classList.contains('show') };
    });
    check('360x800: safe prompt/button do not overlap joystick, HUD or inventory', lay.promptShown && !lay.joyPrompt && !lay.topPrompt && !lay.topJoy && !lay.invChips && !lay.roomChips && !lay.exitGoal, JSON.stringify(lay));
    check('360x800: RTL, everything inside the screen, no horizontal scroll', lay.dir === 'rtl' && lay.inside && !lay.overflowX);
    await page.screenshot({ path: process.env.SHOT || '/tmp/v9-360.png', timeout: 120000 }).catch(() => {});
    const before = await page.evaluate(() => window.__escapeHouse.pos());
    await page.evaluate(() => { const c = document.querySelector('.house3d-canvas-el'); const gl = c.getContext('webgl2') || c.getContext('webgl'); gl.getExtension('WEBGL_lose_context').loseContext(); });
    await page.waitForSelector('[data-testid=house-ctxlost]', { timeout: 5000 }).catch(() => {});
    const sawOverlay = (await page.locator('[data-testid=house-ctxlost]').count()) > 0;
    await page.waitForFunction(() => !!window.__escapeHouse && !document.querySelector('[data-testid=house-ctxlost]') && !document.querySelector('.house3d-loading'), null, { timeout: 120000 }).catch(() => {});
    const after = await page.evaluate(() => (window.__escapeHouse ? window.__escapeHouse.pos() : null));
    const alive = await page.evaluate(() => { const c = document.querySelector('.house3d-canvas-el'); const gl = c.getContext('webgl2') || c.getContext('webgl'); return !!gl && !gl.isContextLost(); });
    check('webglcontextlost: overlay shown, scene rebuilt on a live context', sawOverlay && alive && !!after);
    check('webglcontextlost: player keeps position', !!after && Math.hypot(after.x - before.x, after.z - before.z) < 0.3, after ? `${after.room}` : '');
    check('no page errors (house)', page.errors.length === 0, page.errors[0]);
  }
  {
    // 2D fallback at 360x800 (no WebGL): inventory / final target / room list must not overlap or overflow
    const b2 = await chromium.launch({ args: ['--disable-gpu', '--disable-webgl', '--disable-3d-apis'] });
    const page = await (await b2.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 1 })).newPage();
    await page.goto(url);
    await page.getByText('▶ לשחק').click(); await page.getByText('קדימה, בואו נתחיל').click(); await page.getByText('התחל משחק').click();
    await page.waitForSelector('[data-testid=final-target]');
    const r = await page.evaluate(() => {
      const els = [...document.querySelectorAll('[data-testid=inventory-bar], [data-testid=final-target], [data-testid^=spot-], [data-testid^=pickup-]')].map((e) => e.getBoundingClientRect());
      let overlap = 0;
      for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { const a = els[i], b = els[j]; if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlap++; }
      return { n: els.length, overlap, overflowX: document.documentElement.scrollWidth > window.innerWidth, inside: els.every((b) => b.left >= 0 && b.right <= window.innerWidth + 0.5), dir: getComputedStyle(document.body.firstElementChild).direction };
    });
    check('360x800 2D fallback: no overlaps, no horizontal scroll', r.n >= 7 && r.overlap === 0 && !r.overflowX && r.inside, JSON.stringify(r));
    await b2.close();
  }

  await browser.close();
  console.log(failed === 0 ? '\nALL v9 CHECKS PASSED' : `\n${failed} CHECK(S) FAILED`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
