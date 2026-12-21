// v12 show layer: player card, coins, streaks, shield, boxes, stars, chest, certificate, league, challenge link, director prizes.
// usage: node tests/show.e2e.cjs <dev-url> [screenshot-dir] [2d|3d]
const path = require('path'); const fs = require('fs');
const { chromium } = require('playwright');
let failed = 0; const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d !== '' ? '  — ' + d : ''}`); if (!ok) failed++; };
const url = process.argv[2]; const part = process.argv[4] || 'all'; const shots = process.argv[3]; if (shots) fs.mkdirSync(shots, { recursive: true });
const ORANGE = path.join(__dirname, 'independent', 'orange-fixture.png');
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, acceptDownloads: true };

(async () => {
  const errors = [];
  const shot = async (p, n, full = true) => { if (shots) { await p.screenshot({ path: path.join(shots, `${n}.png`), fullPage: full }); } };
  const noOverflow = async (p, n) => check(`${n}: no sideways scroll`, await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), await p.evaluate(() => document.documentElement.scrollWidth));
  if (part !== '3d') {
  const b2 = await chromium.launch({ args: ['--disable-gpu', '--disable-webgl', '--disable-3d-apis'] });
  const open = async (u, opt = {}) => { const c = await b2.newContext({ ...phone, ...opt }); await c.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(url).origin }); const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(u); await p.waitForSelector('.home-title'); return p; };
  const spot = (p, t) => p.locator(`[data-testid=spot-${t}]`).click();
  const back = (p) => p.getByRole('button', { name: /🏠 חזרה לבית/ }).click();
  const stars = async (p) => Number(await p.locator('[data-testid=stage-stars]').getAttribute('data-stars'));

  const p = await open(url);
  const demo = await p.evaluate(async () => JSON.parse(JSON.stringify((await import('/src/demo.ts')).DEMO_CONFIG)));
  await p.waitForTimeout(400); await shot(p, '01-home', false); await noOverflow(p, 'home');
  await p.locator('[data-testid=home-league]').click();
  check('empty league explains itself', /הגביע עוד מחכה/.test(await p.locator('[data-testid=league]').innerText())); await shot(p, '02-league-empty');
  await p.getByRole('button', { name: 'חזרה' }).click();
  await p.getByRole('button', { name: /▶ לשחק/ }).click();
  await p.locator('[data-testid=player-name]').fill('הנמרות'); await p.getByRole('radio').nth(4).click();
  await p.waitForTimeout(400); await shot(p, '03-intro'); await noOverflow(p, 'intro');
  await p.getByText('קדימה, בואו נתחיל').click(); await p.getByRole('button', { name: 'התחל משחק ▶' }).click();
  await p.waitForSelector('[data-testid=house-2d]');

  // coins in the list view
  let n = 0; while (await p.locator('.sh-glint').count()) { await p.locator('.sh-glint').first().click(); n++; if (n > 20) break; }
  check('all 12 coins can be found in the list view', n === 12, n); await p.waitForTimeout(300); await shot(p, '04-list', false);

  await p.reload(); await p.getByText('▶ המשך משחק').click(); await p.locator('[data-testid=resume-game]').click(); await p.waitForSelector('[data-testid=house-2d]');
  check('coins alone (no stage yet) survive a refresh', /12/.test(await p.locator('[data-testid=show-strip]').innerText()));
  // stage 1, clean
  await spot(p, 'life-order'); await p.locator('.life-path').waitFor(); await p.waitForTimeout(600); await shot(p, '05-slate', false);
  const st = demo.contents['life-order'].stations.map((s) => s.label); const station = (l) => p.locator('.life-station').filter({ hasText: l });
  check('the title card does not block play', await station(st[0]).click({ timeout: 3000 }).then(() => true, () => false));
  for (const l of st.slice(1, 5)) await station(l).click();
  await p.waitForTimeout(250); check('five right answers in a row are celebrated', /רצף 5/.test(await p.locator('.sh-pops').innerText()), await p.locator('.sh-pops').innerText()); await shot(p, '06-streak', false);
  await station(st[5]).click(); await p.getByText('סיימת את השלב!').waitFor(); await p.waitForTimeout(1700);
  check('a clean stage gives three stars', (await stars(p)) === 3); await shot(p, '07-stage-done');
  await p.reload(); await p.getByText('▶ המשך משחק').click(); await p.locator('[data-testid=resume-game]').click(); await p.locator('[data-testid=pending-box]').click();
  check('a box that was not opened before a refresh still waits in the house', (await p.locator('.sh-box:not(:disabled)').count()) === 3);
  await p.locator('[data-testid=box-1]').click(); await p.waitForTimeout(800); await shot(p, '08-box');
  check('only one box can be opened', (await p.locator('.sh-box:disabled').count()) === 3); await noOverflow(p, 'stage done');
  const strip = async () => { await back(p); await p.waitForSelector('[data-testid=house-2d]'); return p.locator('[data-testid=show-strip]').innerText(); };
  await strip();
  // refresh keeps coins, streak and the opened box
  const before = await p.locator('[data-testid=show-strip]').innerText(); await p.reload(); await p.getByText('▶ המשך משחק').click(); await p.locator('[data-testid=resume-game]').click(); await p.waitForSelector('[data-testid=house-2d]');
  check('refresh keeps coins, streak and powers', (await p.locator('[data-testid=show-strip]').innerText()) === before, before.replace(/\s+/g, ' '));

  // stage 2: a hint bought with coins does not cost points or a star; mistakes do cost stars
  await p.locator('[data-testid^=pickup-]').click(); await p.locator('[data-testid=item-note-close]').click();
  await spot(p, 'values-card');
  const free = /רמז חינם/.test(before);
  if (free) await p.locator('.hint-btn').click(); else await p.locator('[data-testid=buy-hint]').click();
  check('a hint paid with coins / a gift is shown', (await p.locator('[data-testid=used-hints]').count()) === 1);
  const shield = /מגן/.test(before); const key = async (c) => { for (const d of c) await p.locator(`.inroom-key[data-key="${d}"]`).click(); };
  await key('999'); await p.waitForTimeout(shield ? 300 : 100); await shot(p, '09-wrong', false); await p.waitForTimeout(900);
  await key('412'); await p.locator('[data-testid=inroom-finish]').click(); await p.getByText('סיימת את השלב!').waitFor();
  check('stars after one mistake', (await stars(p)) === (shield ? 3 : 2), `shield=${shield}, stars=${await stars(p)}`);
  await p.locator('[data-testid=box-0]').click(); await back(p);
  // stage 3
  await spot(p, 'photo-puzzle'); await p.locator('[data-testid=photo-gallery-input]').setInputFiles(ORANGE); await p.locator('.photo-grid').waitFor();
  const perm = () => p.locator('.photo-tile').evaluateAll((els) => els.map((el) => { const [x, y] = el.style.backgroundPosition.split(' ').map(parseFloat); return Math.round(y / 50) * 3 + Math.round(x / 50); }));
  for (let i = 0; i < 9; i++) { const q = await perm(); if (!q.length || q[i] === i) continue; await p.locator('.photo-tile').nth(i).click(); await p.locator('.photo-tile').nth(q.indexOf(i)).click(); await p.waitForTimeout(120); if (!(await p.locator('.photo-grid').count())) break; }
  await p.getByText('סיימת את השלב!').waitFor(); await p.locator('[data-testid=box-2]').click(); await back(p);
  // stage 4
  await spot(p, 'family-tree'); await p.locator('.ft-tree').waitFor(); await p.waitForTimeout(1600);
  const slots = demo.contents['family-tree'].slots;
  for (let i = 0; i < slots.length; i++) { await p.locator('.ft-chip').filter({ hasText: new RegExp(`^\\s*${slots[i].name}\\s*$`) }).first().click(); const slot = p.locator(`[data-testid=ft-slot-${i}]`); await slot.evaluate((el) => el.scrollIntoView({ block: 'center' })); await p.waitForTimeout(80); await slot.click({ force: true }); await p.locator(`[data-testid=ft-slot-${i}][data-state=placed]`).waitFor(); }
  await p.getByText('סיימת את השלב!').waitFor(); await p.locator('[data-testid=box-0]').click(); await back(p);
  // stage 5
  await spot(p, 'flashlight-objects'); await p.locator('.fl-room').waitFor(); await p.waitForTimeout(1600);
  for (const c of demo.contents['flashlight-objects'].correct) { const o = p.locator(`.fl-obj[aria-label="${c.label}"]`); await o.scrollIntoViewIfNeeded(); const r = await o.boundingBox(); await p.mouse.move(r.x + 5, r.y + 5); await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 5 }); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(300); }
  await p.getByText('סיימת את השלב!').waitFor(); check('no box after the last stage (there is no next stage)', (await p.locator('.sh-box').count()) === 0);
  await p.getByRole('button', { name: /אל היעד הסופי/ }).click(); await p.locator('[data-testid=final-target]').click();
  await p.locator('[data-testid=finale]').waitFor(); await p.waitForTimeout(3000); await shot(p, '10-finale'); await noOverflow(p, 'finale');
  const grand = Number(await p.locator('[data-testid=grand-total]').getAttribute('data-total'));
  const sum = (await p.locator('.sh-sum dd').allInnerTexts()).reduce((a, t) => a + Number(t), 0);
  check('the total equals its own breakdown', grand === sum, `${sum} = ${grand}`);
  for (let i = 0; i < 3; i++) { await p.locator('[data-testid=chest]').click(); await p.waitForTimeout(120); }
  await p.locator('[data-testid=prize]').waitFor(); await p.waitForTimeout(1300); await p.locator('.sh-chest').scrollIntoViewIfNeeded(); await shot(p, '11-prize', false);
  check('three taps open the chest', /תואר רשמי/.test(await p.locator('[data-testid=prize]').innerText()));
  const g0 = await p.locator('[data-testid=grand-total]').getAttribute('data-total');
  await p.getByRole('button', { name: 'לטבלה המלאה' }).click(); await p.getByRole('button', { name: 'חזרה' }).click(); await p.locator('[data-testid=finale]').waitFor();
  check('a trip to the league keeps the score, one row and the open chest', (await p.locator('[data-testid=grand-total]').getAttribute('data-total')) === g0 && (await p.locator('.sh-pod').count()) === 1 && (await p.locator('[data-testid=prize]').count()) === 1);
  await p.reload(); await p.getByRole('button', { name: /▶ לשחק/ }).click(); await p.waitForTimeout(400); await shot(p, '03b-reopen'); await p.locator('[data-testid=reopen-prize]').click(); await p.locator('[data-testid=prize]').waitFor();
  check('after a refresh the prize screen can be opened again, unchanged', (await p.locator('[data-testid=grand-total]').getAttribute('data-total')) === g0 && (await p.locator('.breakdown-row').count()) === 5);
  const dl = p.waitForEvent('download', { timeout: 15000 }).catch(() => null); await p.locator('[data-testid=certificate]').click(); const d = await dl;
  check('the certificate is saved as a picture', !!d && d.suggestedFilename() === 'escapeme-certificate.png'); if (d && shots) await d.saveAs(path.join(shots, '12-certificate.png'));
  await p.evaluate(() => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); });
  await p.locator('[data-testid=challenge]').click(); await p.waitForTimeout(400); const message = await p.evaluate(() => navigator.clipboard.readText()); const link = message.split('\n')[1] || '';
  check('the challenge message carries a playable link', link.startsWith('http') && /#g=z\..+&r=EM1\./.test(link), `${message.length} chars`);
  await p.locator('[data-testid=next-player]').click(); await p.locator('[data-testid=player-name]').waitFor();
  check('next player: empty name, and the first team is the one to beat', (await p.locator('[data-testid=player-name]').inputValue()) === '' && /הנמרות/.test(await p.locator('[data-testid=rival]').innerText()));

  // a second phone opens the challenge
  const q = await open(link); check('the link opens as a challenge with the sender and the score', new RegExp(`אתגר מאת הנמרות[\\s\\S]*${grand}`).test(await q.locator('body').innerText())); await q.waitForTimeout(400); await shot(q, '13-challenge-home', false);
  await q.getByRole('button', { name: /▶ לשחק/ }).click(); await q.locator('[data-testid=player-name]').fill('סבא'); await q.getByText('קדימה, בואו נתחיל').click(); await q.getByRole('button', { name: 'התחל משחק ▶' }).click();
  await spot(q, 'life-order'); await q.locator('.life-path').waitFor(); for (const l of st) await q.locator('.life-station').filter({ hasText: l }).click(); await q.getByText('סיימת את השלב!').waitFor(); await q.waitForTimeout(1500);
  check('the duel line compares with the challenger', /הנמרות/.test(await q.locator('[data-testid=duel]').innerText()), (await q.locator('[data-testid=duel]').innerText()).replace(/\n/g, ' ')); await shot(q, '14-duel');

  // a result pasted from a message + remove + big screen
  const r = await open(url); await r.locator('[data-testid=home-league]').click();
  await r.locator('[data-testid=code-input]').fill('שלום'); await r.locator('[data-testid=code-add]').click(); check('junk is refused with an explanation', /לא קוד תוצאה תקין/.test(await r.locator('[data-testid=code-msg]').innerText()));
  const mk = (name, avatar, total) => r.evaluate(async ([nm, av, t]) => { const e = await import('/src/show/engine.ts'); const s = await import('/src/store.ts'); const d = (await import('/src/demo.ts')).DEMO_CONFIG; return e.encodeResult(s.leagueId(d), { name: nm, avatar: av, total: t, seconds: 200 + av, stars: 11, coins: 4, medals: 2, scores: [t / 5, 200, 200, 200, 200].map(Math.round), at: Date.now() }); }, [name, avatar, total]);
  const add = async (t) => { await r.locator('[data-testid=code-input]').fill(t); await r.locator('[data-testid=code-add]').click(); await r.waitForTimeout(80); };
  await add(message); check('a result pasted as a whole message joins the table', /הנמרות בטבלה עם/.test(await r.locator('[data-testid=code-msg]').innerText()));
  await add(message); check('the same result is not added twice', /כבר בטבלה/.test(await r.locator('[data-testid=code-msg]').innerText()));
  for (const [a, b, c] of [['דודה מיכל', 1, 1690], ['כיתה ו׳2', 3, 1510], ['סבתא רותי', 6, 1240], ['יואב', 7, 980]]) await add(await mk(a, b, c));
  await r.waitForTimeout(900); await shot(r, '15-league'); await noOverflow(r, 'league');
  await r.setViewportSize({ width: 1280, height: 720 }); await r.locator('[data-testid=open-big]').click(); await r.waitForTimeout(1400); await shot(r, '16-big-screen', false); check('big screen shows the podium', (await r.locator('[data-testid=big-screen] .sh-pod').count()) === 3); await noOverflow(r, 'big screen');

  // director prizes reach the player
  const c = await open(url); await c.locator('[data-testid=home-create]').click(); await c.locator('[data-testid=name-input]').fill('ערבה');
  for (let i = 0; i < 4; i++) await c.getByRole('button', { name: /הבא →|סיום →/ }).click();
  await c.locator('[data-testid=prize-gold]').fill('ריקוד עם {שם} על הרחבה'); await c.locator('[data-testid=creator-prizes]').getByRole('button', { name: /ממתק/ }).click();
  await c.locator('[data-testid=creator-prizes]').scrollIntoViewIfNeeded(); if (shots) await c.locator('[data-testid=creator-prizes]').screenshot({ path: path.join(shots, '17-director.png') }); await noOverflow(c, 'director');
  await c.waitForTimeout(900); const saved = await c.evaluate(() => JSON.parse(localStorage.getItem('escapeme.draft.v2')).config.show); check('prizes are saved in the draft', saved && saved.gold === 'ריקוד עם {שם} על הרחבה' && saved.silver === 'ממתק מהבר', JSON.stringify(saved));
  await b2.close();
  }

  if (part !== '2d') {
  // 3D: walk (real keyboard input) from the front door to the entrance coin
  const b3 = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const g = await (await b3.newContext({ viewport: { width: 390, height: 844 } })).newPage(); g.setDefaultTimeout(120000); g.on('pageerror', (e) => errors.push(e.message));
  await g.goto(url); await g.getByRole('button', { name: /▶ לשחק/ }).click(); await g.getByText('קדימה, בואו נתחיל').click(); await g.getByRole('button', { name: 'התחל משחק ▶' }).click(); await g.waitForFunction(() => window.__escapeHouse);
  const bad = await g.evaluate(async () => { window.__escapeHouse.unreachable(0.3); const m = window.__reachMap.split('\n'); const { COINS } = await import('/src/show/engine.ts'); return COINS.filter((k) => m[Math.round(k.z * 10) + 48][Math.round(k.x * 10) + 63] !== '.').map((k) => k.id); });
  check('every coin lies on floor the player can walk to', bad.length === 0, bad.join(','));
  const pos = () => g.evaluate(() => window.__escapeHouse.pos()); const text = () => g.locator('[data-testid=coin-count]').innerText();
  const s0 = await pos(); let turned = 0;
  for (let i = 0; i < 40; i++) { const a = await pos(); let want = Math.atan2(-(5.2 - a.x), -(1.5 - a.z)) - a.yaw; want = Math.atan2(Math.sin(want), Math.cos(want)); if (Math.abs(want) < 0.06) break; const dx = Math.max(-80, Math.min(80, -want / 0.0048)); await g.mouse.move(195, 420); await g.mouse.down(); await g.mouse.move(195 + dx, 420, { steps: 3 }); await g.mouse.up(); await g.waitForTimeout(120); turned++; }
  await g.waitForTimeout(500); await shot(g, '18-house-coin', false);
  await g.keyboard.down('KeyW'); const got = await g.waitForFunction(() => /1\/12/.test(document.querySelector('[data-testid=coin-count]').innerText), null, { timeout: 60000 }).then(() => true, () => false); await g.keyboard.up('KeyW');
  const s1 = await pos(); check('3D: walking over a coin collects it', got, `${await text()} after ${Math.hypot(s1.x - s0.x, s1.z - s0.z).toFixed(2)} m, ${turned} turns`.replace(/\s+/g, ' ')); await shot(g, '19-house-after', false); await noOverflow(g, '3D house');
  // race <-> simple mode must not bank a bonus (it used to pay forever)
  await g.locator('[data-testid=switch-2d]').click(); await g.locator('[data-testid=spot-life-order]').click();
  const labels = await g.evaluate(async () => (await import('/src/demo.ts')).DEMO_CONFIG.contents['life-order'].stations.map((k) => k.label)); const tap = async (l) => { for (const k of l) await g.locator('.life-station').filter({ hasText: k }).click(); };
  await g.locator('[data-testid=race-simple]').click(); await tap(labels.slice(0, 5)); await g.locator('[data-testid=race-back]').click(); await g.locator('[data-testid=race-simple]').click(); await tap(labels.slice(0, 5)); await g.locator('[data-testid=race-back]').click(); await g.locator('[data-testid=race-simple]').click(); await tap(labels);
  await g.getByText('סיימת את השלב!').waitFor(); check('switching race / simple mode does not farm the streak bonus', /\+25 על רצף/.test(await g.locator('.sh-done').innerText()), (await g.locator('.sh-done').innerText()).replace(/\s+/g, ' '));
  await b3.close();
  }
  check('no uncaught page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(failed ? `\n${failed} FAILED` : '\nall passed'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('FAIL  crashed —', e.message.split('\n').slice(0, 6).join('\n')); process.exit(1); });
