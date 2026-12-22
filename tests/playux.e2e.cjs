// v11.1 play-UX checks (2D route, 412x915 touch): keypad order, wrong-code feedback, bidi isolation,
// family-tree error feedback, flashlight (blind taps do not solve, lighting the objects does),
// one-line hint button, no "(דוגמה)" leak on the final screen.
// usage: node tests/playux.e2e.cjs <dev-url>
const path = require('path');
const { chromium } = require('playwright');
let failed = 0; let passed = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); if (ok) passed++; else failed++; };
const NO_GL = ['--disable-gpu', '--disable-webgl', '--disable-3d-apis'];
const ORANGE = path.join(__dirname, 'independent', 'orange-fixture.png');

(async () => {
  const url = process.argv[2];
  if (!url) { console.error('usage: node tests/playux.e2e.cjs <dev-url>'); process.exit(2); }
  const browser = await chromium.launch({ args: NO_GL });
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  await ctx.addInitScript(() => { window.__vib = []; Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (p) => { window.__vib.push(p); return true; } }); });
  const p = await ctx.newPage();
  p.setDefaultTimeout(60000);
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  const body = async () => (await p.locator('body').innerText()).replace(/\s+/g, ' ');
  const house = () => p.waitForSelector('[data-testid=house-2d]');
  const spot = (t) => p.locator(`[data-testid=spot-${t}]`);
  // the frame has a sticky bar (.hud) and, outside it, the stage / mistakes chips; the completed count is the label of the dots
  const hud = () => p.locator('.hud, [data-testid=hud-stage], [data-testid=hud-mistakes]').allInnerTexts().then((t) => t.join(' ').replace(/\s+/g, ' '));
  const hudDone = () => p.locator('.hud .frame-dots').getAttribute('aria-label');
  const backHome = async () => { await p.getByRole('button', { name: /חזרה לבית/ }).click(); await house(); };
  const realClick = async (loc) => {
    await loc.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await p.waitForTimeout(120);
    const box = await loc.boundingBox();
    await p.mouse.move(box.x + box.width / 2 - 30, box.y + box.height / 2 - 30);
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
    await p.mouse.down(); await p.mouse.up();
  };

  try {
    await p.goto(url); await p.waitForSelector('.home-title');
    const demo = await p.evaluate(async () => { const m = await import('/src/demo.ts'); return JSON.parse(JSON.stringify(m.DEMO_CONFIG)); });
    await p.getByText('▶ לשחק').first().click();
    check('intro: no "(דוגמה)" in the celebrant name', !/\(דוגמה\)/.test((await p.locator('.screen-title').innerText())), (await p.locator('.screen-title').innerText()).replace(/\s+/g, ' '));
    await p.locator('.how-more summary', { hasText: 'ניקוד' }).click(); // the scoring rules are folded until asked for
    check('intro scoring text is the short accurate one', /כל שלב שווה 200 נקודות/.test(await body()) && /טעויות מורידות נקודות, ורמז עולה 50/.test(await body()));
    await p.getByText('קדימה, בואו נתחיל').click();
    await p.getByText('התחל משחק').click();
    await house();
    const code = demo.world.placements['values-card'].inRoom.code;
    check('house list: every open row (bookshelf included) carries the ✨ marker', (await p.locator('.house2d-item:not(.final):not(.done)').evaluateAll((els) => els.every((e) => e.textContent.includes('✨')))));
    check('house list: the bookshelf row is named after the puzzle kind, not the stage type', /שלב: מנעול קוד/.test(await spot('values-card').innerText()), await spot('values-card').innerText());

    /* ---- code lock ---- */
    await p.locator('[data-testid=pickup-fridge-note]').click(); await p.locator('[data-testid=item-note-close]').click();
    await spot('values-card').click();
    await p.locator('[data-testid=inroom-puzzle]').waitFor();
    const h0 = await hud();
    check('in-room HUD shows the puzzle kind, not "ערכים שחשובים לי"', /מנעול קוד/.test(h0) && !/ערכים שחשובים/.test(h0), h0);
    check('HUD counts completed stages ("הושלמו 0 מתוך 5"), not completed+1', (await hudDone()) === 'הושלמו 0 מתוך 5' && (await p.locator('.hud .frame-dots i.on').count()) === 0, await hudDone());
    const kx = async (k) => (await p.locator(`.inroom-key[data-key="${k}"]`).boundingBox());
    const [k1, k2, k3, k4, k7, kb, k0] = await Promise.all(['1', '2', '3', '4', '7', '⌫', '0'].map(kx));
    check('keypad reads 1 2 3 left-to-right', k1.x < k2.x && k2.x < k3.x);
    check('keypad rows are 1 2 3 / 4 5 6 / 7 8 9 (top to bottom)', k1.y < k4.y && k4.y < k7.y && Math.abs(k1.y - k3.y) < 2);
    check('last row: ⌫ left of 0', kb.x < k0.x && kb.y > k7.y);
    await p.locator('.inroom-key[data-key="4"]').click();
    const firstDigit = await p.locator('.inroom-digit').evaluateAll((els) => els.map((e) => ({ x: e.getBoundingClientRect().x, t: e.textContent })));
    check('digit display fills from the left (LTR)', firstDigit[0].t === '4' && firstDigit[0].x < firstDigit[2].x, JSON.stringify(firstDigit));
    await p.locator('.inroom-key[data-key="⌫"]').click();
    check('⌫ deletes the last digit', (await p.locator('.inroom-digit.filled').count()) === 0);
    await p.evaluate(() => { window.__vib.length = 0; });
    const noReduced = await p.evaluate(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
    for (const d of '999') await p.locator(`.inroom-key[data-key="${d}"]`).click();
    await p.locator('[data-testid=inroom-wrong]').filter({ hasText: 'לא נכון, נסו שוב' }).waitFor();
    check('wrong code: message "לא נכון, נסו שוב" is shown', true);
    check('wrong code: red state + shake on the lock', await p.locator('.inroom-lock.is-wrong.shake').count() === 1 || !noReduced);
    check('wrong code: vibration through navigator.vibrate', (await p.evaluate(() => window.__vib.length)) >= 1);
    const hw = await hud();
    check('wrong code: exactly one -15 penalty in the HUD', /טעויות: -15\b/.test(hw) && !/-30/.test(hw), hw);
    check('wrong code: the stage score chip is floored at +0 (never negative)', /שלב: \+0/.test(hw) && !/שלב: -/.test(hw), hw);
    const bidi = await p.locator('[data-testid=hud-stage] bdi[dir=ltr], [data-testid=hud-mistakes] bdi[dir=ltr]').evaluateAll((els) => els.map((e) => ({ t: e.textContent, d: getComputedStyle(e).direction, u: getComputedStyle(e).unicodeBidi })));
    check('bidi: signed numbers are wrapped in <bdi dir="ltr"> ("-15", "+0")', bidi.some((b) => b.t === '-15' && b.d === 'ltr') && bidi.some((b) => b.t === '+0'), JSON.stringify(bidi));
    await p.waitForTimeout(700);
    // the hint button stays on one line and keeps its accessible text
    const hint = p.getByRole('button', { name: /רמז.*נותרו 2/ });
    const hb = await hint.boundingBox();
    check('hint button: one line (height < 56px) and still says "נותרו 2"', hb.height < 56 && /נותרו 2/.test(await hint.innerText()), `${Math.round(hb.width)}x${Math.round(hb.height)}`);
    const chip = await p.locator('[data-testid=inv-code-note]').boundingBox();
    check('inventory chip touch target >= 44px high', chip.height >= 43.5, `${Math.round(chip.width)}x${Math.round(chip.height)}`);
    for (const d of code) await p.locator(`.inroom-key[data-key="${d}"]`).click();
    await p.locator('[data-testid=inroom-finish]').click();
    await p.getByText('סיימת את השלב!').waitFor();
    check('stage-done subtitle uses the puzzle kind', /מנעול קוד/.test(await body()));
    await backHome();

    /* ---- family tree: error feedback ---- */
    await spot('family-tree').click(); await p.locator('.ft-tree').waitFor();
    const slots = demo.contents['family-tree'].slots;
    check('family tree title has no "(דוגמה)"', !/\(דוגמה\)/.test(await body()));
    // pick a chip that does NOT belong to slot 0
    const wrongName = slots[1].name;
    await p.locator('.ft-chip').filter({ hasText: new RegExp(`^\\s*${wrongName}\\s*$`) }).first().click();
    await realClick(p.locator('[data-testid=ft-slot-0]'));
    await p.locator('[data-testid=ft-slot-0].wrong').waitFor();
    check('family tree: a wrong slot flashes red and says so', /לא נכון/.test(await p.locator('[data-testid=ft-error]').innerText()));
    check('family tree: the held chip stays selected', (await p.locator('.ft-chip.sel').count()) === 1);
    check('family tree: neutral prompt text', /הקישו על המקום המתאים בעץ/.test(await body()) && !/בידך/.test(await body()));
    await p.waitForTimeout(1500);
    for (let i = 0; i < slots.length; i++) {
      await p.locator('.ft-chip').filter({ hasText: new RegExp(`^\\s*${slots[i].name}\\s*$`) }).first().click();
      await realClick(p.locator(`[data-testid=ft-slot-${i}]`));
      await p.locator(`[data-testid=ft-slot-${i}][data-state=placed]`).waitFor();
    }
    await p.getByText('סיימת את השלב!').waitFor();
    const treeScore = Number((await p.locator('.done-screen .big-score').innerText()).trim() || NaN);
    check('family tree: the stage score shown is never negative', treeScore >= 0, String(treeScore));
    await backHome();

    /* ---- flashlight: blind taps must not solve it ---- */
    await spot('flashlight-objects').click(); await p.locator('.fl-room').waitFor();
    const fl = demo.contents['flashlight-objects'];
    const room = await p.locator('.fl-room').boundingBox();
    const t0 = Date.now(); let taps = 0;
    for (let gy = 0; gy < 6 && Date.now() - t0 < 20000; gy++) {
      for (let gx = 0; gx < 6 && Date.now() - t0 < 20000; gx++) {
        await p.touchscreen.tap(room.x + ((gx + 0.5) / 6) * room.width, room.y + ((gy + 0.5) / 6) * room.height); taps++;
      }
    }
    const afterBlind = await body();
    check('flashlight: 36 blind taps on a 6x6 grid do NOT solve it', !/סיימת את השלב!/.test(afterBlind) && /בסל: [01] מתוך 2/.test(afterBlind), `${taps} taps in ${Math.round((Date.now() - t0) / 1000)}s`);
    check('flashlight: blind taps cost points (mistakes chip)', /טעויות: -\d+/.test(await hud()), await hud());
    const r0 = await p.locator('.fl-dark').evaluate((e) => e.style.background);
    const radius = Number((/\((?:circle )?([\d.]+)px/.exec(r0) || [0, 0])[1]);
    const roomW = await p.locator('.fl-room').evaluate((e) => e.clientWidth);
    check('flashlight: beam radius is about 25-30% of the room width', radius / roomW > 0.24 && radius / roomW < 0.31, `${radius}px of ${roomW}px`);
    // the same wrong object twice: one penalty only
    const decoy = fl.decoys[0].label;
    const mistakes = async () => (/טעויות: (-\d+)/.exec(await hud()) || [0, '0'])[1];
    const before = await mistakes();
    const dObj = p.locator(`.fl-obj[aria-label^="${decoy}"]`);
    await realClick(dObj); await p.waitForTimeout(150);
    const afterOne = await mistakes();
    await realClick(dObj); await p.waitForTimeout(150); await realClick(dObj); await p.waitForTimeout(150);
    const afterThree = await mistakes();
    check('flashlight: a decoy is penalised once, then marked as tried', afterOne === afterThree && (await p.locator('.fl-obj.tried').count()) >= 1 && before !== afterOne, `${before} -> ${afterOne} -> ${afterThree}`);
    for (const c of fl.correct) {
      await realClick(p.locator(`.fl-obj[aria-label="${c.label}"]`));
      await p.locator('.fl-basket .chip').filter({ hasText: c.label }).waitFor();
    }
    await p.getByText('סיימת את השלב!').waitFor();
    check('flashlight: moving the beam onto the objects and tapping solves it', true);
    await p.getByRole('button', { name: /חזרה לבית/ }).click(); await house();

    /* ---- life-order + photo: finish the game ---- */
    await spot('life-order').click(); await p.locator('.life-path').waitFor();
    for (const s of demo.contents['life-order'].stations) await p.locator('.life-station').filter({ hasText: s.label }).click();
    await p.getByText('סיימת את השלב!').waitFor(); await backHome();
    await spot('photo-puzzle').click();
    await p.getByText('משימת צבע').waitFor();
    await p.locator('[data-testid=photo-gallery-input]').setInputFiles(ORANGE);
    await p.locator('.photo-grid').waitFor();
    const readPerm = () => p.locator('.photo-tile').evaluateAll((els) => els.map((el) => { const [x, y] = el.style.backgroundPosition.split(' ').map((v) => parseFloat(v)); return Math.round(y / 50) * 3 + Math.round(x / 50); }));
    let perm = await readPerm();
    for (let pos = 0; pos < 9; pos++) {
      if (perm[pos] === pos) continue;
      const from = perm.indexOf(pos);
      await p.locator('.photo-tile').nth(pos).click(); await p.locator('.photo-tile').nth(from).click();
      if ((await p.locator('.photo-grid').count()) === 0) break;
      perm = await readPerm();
    }
    await p.getByText('סיימת את השלב!').waitFor();
    await p.getByRole('button', { name: /חזרה לבית — אל היעד הסופי/ }).click(); await house();
    await p.locator('[data-testid=final-target]').click();
    await p.getByText('פתחתם את היעד הסופי!').waitFor();
    const fin = await body();
    check('final screen: no "(דוגמה)" anywhere', !/\(דוגמה\)/.test(fin), (fin.match(/.{0,30}\(דוגמה\).{0,10}/) || [''])[0]);
    check('final screen: neutral wording "פתחתם את: …"', /פתחתם את: הכספת/.test(fin) && !/נפתח —/.test(fin));
    const total = Number((await p.locator('.panel .big-score').innerText()).trim());
    const parts = (await p.locator('.breakdown-row > span:nth-child(4)').allInnerTexts()).map((t) => Number(t.trim() || NaN));
    check('final score equals the sum of the stage scores (all >= 0)', parts.length === 5 && parts.every((n) => n >= 0) && parts.reduce((a, b) => a + b, 0) === total, `${parts.join('+')} = ${total}`);
  } catch (e) {
    check('play-UX run reached its end without a crash', false, String(e && e.message ? e.message : e).split('\n')[0]);
  }
  check('no uncaught page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('FAIL  test crashed —', e); process.exit(1); });
