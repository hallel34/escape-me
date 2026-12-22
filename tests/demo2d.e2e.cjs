// The built-in demo game, played to the end on the 2D route like a player (Playwright).
// usage: node tests/demo2d.e2e.cjs <dev-url>
// Every stage is solved through the real UI (clicks / mouse moves / a file upload). DEMO_CONFIG is read
// only as the "knowledge" a player would have; no internal API is called and localStorage is never edited.
const path = require('path');
const { chromium } = require('playwright');
let failed = 0; let passed = 0; const notCompleted = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); if (ok) passed++; else failed++; };
const NO_GL = ['--disable-gpu', '--disable-webgl', '--disable-3d-apis'];
const T = 60000; // generous: the machine may be busy
const ORANGE = path.join(__dirname, 'independent', 'orange-fixture.png');

(async () => {
  const url = process.argv[2];
  if (!url) { console.error('usage: node tests/demo2d.e2e.cjs <dev-url>'); process.exit(2); }
  const browser = await chromium.launch({ args: NO_GL });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  p.setDefaultTimeout(T);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));

  const body = async () => (await p.locator('body').innerText()).replace(/\s+/g, ' ');
  const house = () => p.waitForSelector('[data-testid=house-2d]');
  const spot = (t) => p.locator(`[data-testid=spot-${t}]`);
  const spotDone = async (t) => (await spot(t).isDisabled()) && /השלב הושלם/.test(await spot(t).innerText());
  const doneCount = async () => { const m = /שלבים שהושלמו: (\d+) מתוך (\d+)/.exec(await body()); return m ? `${m[1]}/${m[2]}` : 'none'; };
  const stageDoneScreen = () => p.getByText('סיימת את השלב!').waitFor();
  const backHomeFromDone = async () => { await p.getByRole('button', { name: /חזרה לבית/ }).click(); await house(); };
  /** a real mouse click on the element's centre, after checking that it really is the element under the pointer */
  const realClick = async (loc) => {
    await loc.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await p.waitForTimeout(120);
    const hit = await loc.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!top && el.contains(top);
    });
    const box = await loc.boundingBox();
    if (!hit || !box) return false;
    await p.mouse.move(box.x + box.width / 2 - 30, box.y + box.height / 2 - 30);
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
    await p.mouse.down(); await p.mouse.up();
    return true;
  };
  /** run one stage; a crash / timeout inside it is reported as NOT COMPLETED instead of killing the run */
  const stage = async (name, fn) => {
    try { await fn(); return true; } catch (e) {
      const reason = String(e && e.message ? e.message : e).split('\n')[0];
      notCompleted.push(`${name}: ${reason}`);
      check(`${name}: completed through the UI`, false, `NOT COMPLETED — ${reason}`);
      return false;
    }
  };

  try {
    /* ============ start the real demo ============ */
    await p.goto(url); await p.waitForSelector('.home-title');
    const demo = await p.evaluate(async () => { const m = await import('/src/demo.ts'); return JSON.parse(JSON.stringify(m.DEMO_CONFIG)); });
    const order = demo.stageOrder;
    check('demo config: five stages, the mixed set this test knows how to play',
      order.join(',') === 'life-order,photo-puzzle,family-tree,flashlight-objects,values-card', order.join(','));
    await p.getByText('▶ לשחק').first().click();
    await p.locator('.screen-title').waitFor(); // the game screen is loaded on demand
    check('intro shows the demo celebrant', (await body()).includes(`המשחק של ${demo.celebrantName.replace(/\s*\(דוגמה\)\s*$/, '').trim()}`));
    await p.getByText('קדימה, בואו נתחיל').click();
    await p.getByText('התחל משחק').click();
    await house();
    check('2D route: the room list is shown and no 3D canvas / 3D switch exists',
      (await p.locator('canvas').count()) === 0 && (await p.locator('[data-testid=switch-3d]').count()) === 0);
    check('house list starts with 0 of 5 done and an empty bag', (await doneCount()) === '0/5' && /עדיין ריק/.test(await p.locator('[data-testid=inventory-bar]').innerText()), await doneCount());
    check('all five stage spots are listed and open', (await Promise.all(order.map(async (t) => (await spot(t).count()) === 1 && !(await spot(t).isDisabled())))).every(Boolean));

    /* ============ final safe: locked at the start ============ */
    const safe = p.locator('[data-testid=final-target]');
    check('safe is shown locked at the start (lock icon + what is missing)', /🔒/.test(await safe.innerText()) && /עוד 5 שלבים/.test(await safe.innerText()) && /מפתח זהב/.test(await safe.innerText()), (await safe.innerText()).replace(/\s+/g, ' '));
    await safe.click();
    await p.locator('.world-toast').waitFor();
    check('tapping the locked safe explains why and does not end the game', /נעול/.test(await p.locator('.world-toast').innerText()) && (await p.locator('[data-testid=house-2d]').count()) === 1 && !/פתחתם את היעד הסופי/.test(await body()));

    /* ============ note pickup at the fridge ============ */
    const pickup = demo.world.pickups[0];
    const code = demo.world.placements['values-card'].inRoom.code;
    await p.locator(`[data-testid=pickup-${pickup.id}]`).click();
    await p.locator('[data-testid=item-note]').waitFor();
    const noteText = await p.locator('.item-note-text').innerText();
    check('fridge: picking up opens the note', /פתק עם קוד/.test(await p.locator('.item-note-title').innerText()));
    check('fridge: the note text shows the code', noteText.includes(code), noteText);
    await p.locator('[data-testid=item-note-close]').click();
    await p.locator('[data-testid=item-note]').waitFor({ state: 'detached' });
    check('fridge: the note is in the bag and the fridge is marked as found', (await p.locator('[data-testid=inv-code-note]').count()) === 1
      && (await p.locator(`[data-testid=pickup-${pickup.id}]`).isDisabled()) && /נמצא: פתק עם קוד/.test(await p.locator(`[data-testid=pickup-${pickup.id}]`).innerText()));
    await p.locator('[data-testid=inv-code-note]').click();
    await p.locator('[data-testid=item-note]').waitFor();
    const reread = await p.locator('.item-note-text').innerText();
    const codeFromNote = (/\d{3,}/.exec(reread) || [''])[0];
    check('the note can be re-read from the bag and still shows the code', codeFromNote === code, reread);
    await p.locator('[data-testid=item-note-close]').click();

    /* ============ stage 1: life-order (TV) — with a mid-stage trip back to the house ============ */
    const stations = demo.contents['life-order'].stations.map((s) => s.label);
    const station = (label) => p.locator('.life-station').filter({ hasText: label });
    await stage('life-order', async () => {
      await spot('life-order').click();
      await p.locator('.life-path').waitFor();
      check('life-order: the 2D path game is shown with all six stations', (await p.locator('.life-station').count()) === stations.length && (await p.locator('canvas').count()) === 0);
      await station(stations[0]).click();
      await station(stations[1]).click();
      await p.locator('.life-station.is-done').nth(1).waitFor();
      check('life-order: two stations placed (2/6)', /2\/6/.test(await body()));
      // back to the house in the middle of the stage, then in again
      await p.locator('[data-testid=back-to-house]').click();
      await house();
      check('mid-stage back to house: the house is shown and the stage is still open (not done)', !(await spot('life-order').isDisabled()) && (await doneCount()) === '0/5');
      check('mid-stage back to house: the bag still holds the note', (await p.locator('[data-testid=inv-code-note]').count()) === 1);
      await spot('life-order').click();
      await p.locator('.life-path').waitFor();
      check('re-entering the stage works: it starts again from 0/6', /0\/6/.test(await body()) && (await p.locator('.life-station.is-done').count()) === 0);
      for (const label of stations) await station(label).click();
      await stageDoneScreen();
      check('life-order: completed (stage-done screen, correct answer shown)', (await body()).includes(demo.contents['life-order'].answerText.slice(0, 20)));
      check('item reward: the gold key is announced on the stage-done screen', /קיבלתם לתיק:.*מפתח זהב/.test(await body()));
      await backHomeFromDone();
      check('life-order: shown as done in the house list', await spotDone('life-order') && (await doneCount()) === '1/5', await doneCount());
      check('item reward: the gold key is in the bag', (await p.locator('[data-testid=inv-brass-key]').count()) === 1);
    });

    /* ============ stage 2: in-room code lock on the bookshelf ============ */
    await stage('values-card (code lock)', async () => {
      await spot('values-card').click();
      await p.locator('[data-testid=inroom-puzzle]').waitFor();
      check('code lock: the in-room puzzle opens at the bookshelf with a 3-digit display', (await p.locator('.inroom-digit').count()) === 3);
      // a wrong code first: the lock must stay closed and clear itself
      for (const d of '999') await p.locator(`.inroom-key[data-key="${d}"]`).click();
      await p.waitForTimeout(900);
      check('code lock: a wrong code does not open the box', (await p.locator('[data-testid=inroom-finish]').count()) === 0 && (await p.locator('.inroom-digit.filled').count()) === 0);
      // the code typed is the one READ from the note in the bag
      for (const d of codeFromNote) await p.locator(`.inroom-key[data-key="${d}"]`).click();
      await p.locator('[data-testid=inroom-finish]').waitFor();
      check('code lock: the code from the fridge note opens the box', (await body()).includes('הקופסה נפתחה'));
      await p.locator('[data-testid=inroom-finish]').click();
      await stageDoneScreen();
      await backHomeFromDone();
      check('values-card (code lock): shown as done in the house list', await spotDone('values-card') && (await doneCount()) === '2/5', await doneCount());
    });

    /* ============ reload in the middle: resume ============ */
    const doneBefore = await doneCount();
    await p.reload(); await p.waitForSelector('.home-title');
    check('after reload the home screen offers to continue', /▶ המשך משחק/.test(await body()), (await p.locator('[data-testid=home-play-sub]').innerText()).replace(/\s+/g, ' '));
    await p.getByText('▶ המשך משחק').first().click();
    await p.locator('[data-testid=resume-note]').waitFor();
    const resumeNote = (await p.locator('[data-testid=resume-note]').innerText()).replace(/\s+/g, ' ');
    check('resume note counts the completed stages and the items', doneBefore === '2/5' && /2 מתוך 5/.test(resumeNote) && /2 פריטים בתיק/.test(resumeNote), resumeNote);
    await p.locator('[data-testid=resume-game]').click();
    await house();
    check('resume restores the completed stages', (await doneCount()) === '2/5' && await spotDone('life-order') && await spotDone('values-card')
      && !(await spot('photo-puzzle').isDisabled()) && !(await spot('family-tree').isDisabled()) && !(await spot('flashlight-objects').isDisabled()), await doneCount());
    check('resume restores the inventory (gold key + note) and the taken pickup', (await p.locator('[data-testid=inv-brass-key]').count()) === 1 && (await p.locator('[data-testid=inv-code-note]').count()) === 1
      && (await p.locator(`[data-testid=pickup-${pickup.id}]`).isDisabled()));
    await p.locator('[data-testid=inv-code-note]').click();
    await p.locator('[data-testid=item-note]').waitFor();
    check('resume: the note text (with the code) survived the reload', (await p.locator('.item-note-text').innerText()).includes(code));
    await p.locator('[data-testid=item-note-close]').click();
    check('still the 2D route after the reload', (await p.locator('canvas').count()) === 0);

    /* ============ stage 3: photo-puzzle (desk) ============ */
    await stage('photo-puzzle', async () => {
      await spot('photo-puzzle').click();
      await p.getByText('משימת צבע').waitFor();
      // colour task: the demo does need a photo at play time (or the "skip" link). A player uploads from the gallery.
      await p.locator('[data-testid=photo-gallery-input]').setInputFiles(ORANGE);
      await p.locator('.photo-grid').waitFor();
      check('photo-puzzle: an orange photo from the gallery passes the colour task and opens the puzzle', (await p.locator('.photo-tile').count()) === 9);
      // what a player sees: which piece of the picture sits in each cell
      const readPerm = () => p.locator('.photo-tile').evaluateAll((els) => els.map((el) => {
        const [x, y] = el.style.backgroundPosition.split(' ').map((v) => parseFloat(v));
        return Math.round(y / 50) * 3 + Math.round(x / 50);
      }));
      let perm = await readPerm();
      check('photo-puzzle: the picture starts shuffled', perm.some((v, i) => v !== i) && [...perm].sort().join('') === '012345678', perm.join(''));
      let swaps = 0;
      for (let pos = 0; pos < 9; pos++) {
        if (perm[pos] === pos) continue;
        const from = perm.indexOf(pos);
        await p.locator('.photo-tile').nth(pos).click();
        await p.locator('.photo-tile').nth(from).click();
        swaps++;
        if ((await p.locator('.photo-grid').count()) === 0) break; // solved: the grid is replaced by the picture
        perm = await readPerm();
      }
      await p.getByText(/הפאזל הושלם ב־\d+ מהלכים/).waitFor();
      check('photo-puzzle: solved by swapping tiles', swaps > 0 && swaps <= 8, `${swaps} swaps`);
      await stageDoneScreen();
      await backHomeFromDone();
      check('photo-puzzle: shown as done in the house list', await spotDone('photo-puzzle') && (await doneCount()) === '3/5', await doneCount());
    });

    /* ============ stage 4: family-tree (hallway picture) ============ */
    await stage('family-tree', async () => {
      await spot('family-tree').click();
      await p.locator('.ft-tree').waitFor();
      const slots = demo.contents['family-tree'].slots;
      check('family-tree: the board shows 8 slots and 10 name chips (2 decoys)', (await p.locator('.ft-slot').count()) === slots.length && (await p.locator('.ft-chip').count()) === slots.length + demo.contents['family-tree'].decoys.length);
      let reachable = true;
      for (let i = 0; i < slots.length; i++) {
        await p.locator('.ft-chip').filter({ hasText: new RegExp(`^\\s*${slots[i].name}\\s*$`) }).first().click();
        // an armed slot pulses forever (CSS animation), so the click is made with the mouse after a hit test
        if (!(await realClick(p.locator(`[data-testid=ft-slot-${i}]`)))) reachable = false;
        await p.locator(`[data-testid=ft-slot-${i}][data-state=placed]`).waitFor();
      }
      check('family-tree: every slot could be tapped (nothing covers it)', reachable);
      await p.locator('[data-testid=ft-success]').waitFor();
      check('family-tree: all eight relatives placed, only the two decoys are left over', (await p.locator('.ft-slot[data-state=placed]').count()) === 8);
      await stageDoneScreen();
      await backHomeFromDone();
      check('family-tree: shown as done in the house list', await spotDone('family-tree') && (await doneCount()) === '4/5', await doneCount());
    });

    /* ============ final safe: still locked with 4 of 5 ============ */
    {
      const txt = (await safe.innerText()).replace(/\s+/g, ' ');
      const has4 = (await doneCount()) === '4/5';
      check('safe is still locked with four of five stages (gold key already in the bag)', has4 && /🔒/.test(txt) && /עוד שלב אחד/.test(txt) && !/מפתח זהב/.test(txt), txt);
      await safe.click();
      await p.locator('.world-toast').waitFor();
      check('tapping the safe with 4/5 does not open it', (await p.locator('[data-testid=house-2d]').count()) === 1 && !/פתחתם את היעד הסופי/.test(await body()));
    }

    /* ============ stage 5: flashlight-objects (wardrobe) ============ */
    await stage('flashlight-objects', async () => {
      await spot('flashlight-objects').click();
      await p.locator('.fl-room').waitFor();
      const fl = demo.contents['flashlight-objects'];
      check('flashlight: the dark 2D room shows 8 objects', (await p.locator('.fl-obj').count()) === fl.correct.length + fl.decoys.length && (await p.locator('canvas').count()) === 0);
      let lit = true;
      for (const c of fl.correct) {
        // light the object with the beam (mouse move over the room), then tap it
        const obj = p.locator(`.fl-obj[aria-label="${c.label}"]`);
        if (!(await realClick(obj))) lit = false;
        // the beam (the hole in the darkness) must really sit on the object that was tapped
        const off = await obj.evaluate((el) => {
          const room = el.closest('.fl-room').getBoundingClientRect(); const r = el.getBoundingClientRect();
          const m = /at ([\d.-]+)px ([\d.-]+)px/.exec(el.closest('.fl-room').querySelector('.fl-dark').style.background);
          if (!m) return 999;
          return Math.hypot(Number(m[1]) - (r.left + r.width / 2 - room.left), Number(m[2]) - (r.top + r.height / 2 - room.top));
        });
        if (off > 20) lit = false;
        await p.locator('.fl-basket .chip').filter({ hasText: c.label }).waitFor();
      }
      check('flashlight: both objects could be lit and tapped', lit);
      check('flashlight: basket shows 2 of 2', /בסל: 2 מתוך 2/.test(await body()));
      await stageDoneScreen();
      check('after the fifth stage the game points to the safe', /כל השלבים הושלמו/.test(await body()));
      await p.getByRole('button', { name: /חזרה לבית — אל היעד הסופי/ }).click();
      await house();
      check('flashlight-objects: shown as done in the house list', await spotDone('flashlight-objects') && (await doneCount()) === '5/5', await doneCount());
    });

    /* ============ final safe opens ============ */
    if ((await doneCount()) === '5/5') {
      const txt = (await safe.innerText()).replace(/\s+/g, ' ');
      check('safe is shown ready after all five stages', /🎁/.test(txt) && /הכול מוכן/.test(txt), txt);
      await safe.click();
      await p.getByText('פתחתם את היעד הסופי!').waitFor();
      check('the safe opens: final screen', /פתחתם את: הכספת עם המתנה/.test(await body()));
      const rows = await p.locator('.breakdown-row').count();
      check('final screen lists five stage results', rows === 5, `${rows} rows`);
      check('final screen recaps five answers', (await p.locator('.recap-list li').count()) === 5);
      const total = Number((await p.locator('.panel .big-score').innerText()).trim());
      const parts = (await p.locator('.breakdown-row > span:nth-child(4)').allInnerTexts()).map((t) => Number(t.trim() || NaN));
      check('final score equals the sum of the five stage scores', parts.length === 5 && parts.every((n) => n > 0) && parts.reduce((a, b) => a + b, 0) === total, `${parts.join('+')} = ${total}`);
    } else {
      check('the safe opens after all five stages', false, `NOT COMPLETED — only ${await doneCount()} stages were finished`);
      check('final screen lists five stage results', false, 'NOT COMPLETED — the final screen was not reached');
    }
  } catch (e) {
    check('the demo run reached its end without a test crash', false, String(e && e.message ? e.message : e).split('\n')[0]);
  }

  check('no uncaught page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  for (const n of notCompleted) console.log(`NOT COMPLETED  ${n}`);
  console.log(`\n${passed} passed, ${failed} failed${notCompleted.length ? `, ${notCompleted.length} stage(s) NOT COMPLETED` : ''}`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('FAIL  test crashed —', e); process.exit(1); });
