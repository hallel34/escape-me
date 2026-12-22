// v13: escape rooms, daily challenge, profile, settings. Plays every puzzle through the real buttons.
// usage: node tests/rooms.e2e.cjs <url> [out-dir] [WxH] [library,cinema,lab,observatory,daily,edge,qa]
const { chromium } = require('playwright'); const { execFileSync } = require('child_process'); const fs = require('fs'); const os = require('os'); const path = require('path');
const URL = process.argv[2] || 'http://127.0.0.1:5180/'; const OUT = process.argv[3] && process.argv[3] !== '-' ? process.argv[3] : null; const [W, H] = (process.argv[4] || '360x740').split('x').map(Number);
const ONLY = (process.argv[5] || 'library,cinema,lab,observatory,daily,edge,qa').split(',');
const root = path.join(__dirname, '..'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rooms-'));
fs.writeFileSync(path.join(dir, 'in.ts'), `export * from ${JSON.stringify(path.join(root, 'src/rooms/puzzles.ts'))}; export * from ${JSON.stringify(path.join(root, 'src/rooms/rooms.ts'))};`);
execFileSync(path.join(root, 'node_modules/.bin/rolldown'), [path.join(dir, 'in.ts'), '--file', path.join(dir, 'out.cjs'), '--format', 'cjs'], { stdio: 'pipe' });
const G = require(path.join(dir, 'out.cjs'));
if (OUT) fs.mkdirSync(OUT, { recursive: true });
let bad = 0; const ok = (c, t) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); if (!c) bad++; };

(async () => {
  const browser = await chromium.launch({ args: ['--disable-gpu', '--disable-webgl', '--disable-3d-apis'] });
  const errors = [];
  const open = async (init) => {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: W < 900, isMobile: W < 900, locale: 'he-IL', reducedMotion: 'reduce' }); const p = await ctx.newPage(); p.setDefaultTimeout(12000);
    p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    if (init) await p.addInitScript(init); await p.goto(URL); await p.getByTestId('home-profile').waitFor(); return p;
  };
  const T = (p, id) => p.getByTestId(id);
  const shot = async (p, n) => { if (OUT) { await p.waitForTimeout(250); await p.screenshot({ path: `${OUT}/${n}.png`, fullPage: false }); } };
  const layout = async (p, name) => {
    await p.waitForTimeout(350); // entrance animations scale the element
    const r = await p.evaluate(() => { const root = document.querySelector('[role=dialog]') || document; const small = [...root.querySelectorAll('button,a,input,[role=button]')].filter((e) => { const b = e.getBoundingClientRect(); const s = getComputedStyle(e); if (!b.width || s.visibility === 'hidden') return false; const l = e.closest('label'); const q = l ? l.getBoundingClientRect() : b; return q.height < 40 || q.width < 34; }).map((e) => `${e.className || e.tagName}:${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`); return { over: document.documentElement.scrollWidth - innerWidth, small: [...new Set(small)].slice(0, 6) }; });
    ok(r.over <= 0 && !r.small.length, `${name}: no sideways scroll, all targets big enough${r.over > 0 ? ` (over ${r.over})` : ''} ${r.small.join(' ')}`);
  };
  const run = (p, w) => p.evaluate((k) => JSON.parse(localStorage.getItem('escapeme.run.' + k)), w);
  const profile = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('escapeme.profile.v1') || 'null'));

  const solve = async (p, z) => {
    const letters = async (word, ids) => { const used = new Set(); for (const c of word) { const i = ids.findIndex((x, k) => x === c && !used.has(k)); used.add(i); await T(p, `letter-${i}`).click(); } };
    switch (z.kind) {
      case 'cipher': for (const c of z.word) await p.locator('.bd-keys').getByRole('button', { name: c, exact: true }).click(); break;
      case 'word': await letters(z.word, z.tiles); break;
      case 'order': for (const [slot, it] of z.solution.entries()) { await T(p, `item-${it}`).click(); await T(p, `slot-${slot}`).click(); } await T(p, 'board-check').click(); break;
      case 'circuit': for (let i = 0; i < z.tiles.length; i++) { let m = z.tiles[i]; while (m !== z.solved[i]) { if (await T(p, 'puzzle-done').count()) return; const b = T(p, `tile-${i}`); if (!(await b.count())) return; await b.click({ timeout: 2500 }).catch(() => undefined); m = G.turn(m); } } break;
      case 'vault': for (const d of z.code) await T(p, `pad-${d}`).click(); await T(p, 'board-check').click(); break;
      case 'scales': for (const i of z.answer) await T(p, `weight-${i}`).click(); await T(p, 'board-check').click(); break;
      case 'melody': await T(p, 'melody-play').click(); for (let n = z.start; n <= z.notes.length; n++) { await p.locator('.bd-state', { hasText: 'תורכם' }).waitFor({ timeout: 15000 }); for (let i = 0; i < n; i++) await T(p, `bell-${z.notes[i]}`).click(); if (n < z.notes.length) await p.locator('.bd-state', { hasText: 'מקשיבים' }).waitFor(); } break;
      case 'pattern': for (const [k, r] of z.rounds.entries()) { await p.locator('.bd-dots i.on').nth(k - 1).waitFor({ state: 'attached' }).catch(() => undefined); await T(p, `opt-${r.answer}`).click(); if (k < z.rounds.length - 1) await p.waitForFunction((n) => document.querySelectorAll('.bd-dots i.on').length === n, k + 1); } break;
    }
  };
  const lock = async (p, room) => { for (const i of room.finalOrder) await T(p, `lock-${i}`).click(); };
  const playRoom = async (p, id, diff, { hint } = {}) => {
    const room = G.roomById(id); await T(p, `room-${id}`).click(); await T(p, 'room-brief').waitFor(); await shot(p, `${id}-brief`); await layout(p, `${id} briefing`);
    await T(p, `diff-${diff}`).check({ force: true }); await T(p, 'room-start').click(); await T(p, 'room').waitFor(); await shot(p, `${id}-room`); await layout(p, `${id} room`);
    const r = await run(p, id);
    for (const [i, o] of room.objects.entries()) {
      const z = G.makePuzzle(o.kind, G.levelFor(o.level, diff), r.seed + i * 1013, room.theme);
      await T(p, `obj-${o.id}`).click(); await T(p, 'puzzle').waitFor(); await layout(p, `${id}/${o.kind}`); await shot(p, `${id}-${i}-${o.kind}`);
      if (hint && i === 0) { await T(p, 'hint').click(); await T(p, 'hints').waitFor(); await shot(p, `${id}-hint`); }
      await solve(p, z); await T(p, 'puzzle-done').waitFor(); ok(Number(await T(p, 'digit').innerText()) === r.digits[i], `${id}/${o.kind}: solved, digit shown`);
      const st = Number(await p.locator('[data-stars]').getAttribute('data-stars')); const want = hint && i === 0 && diff !== 'easy' ? 2 : 3; ok(st === want, `${id}/${o.kind}: ${st} stars (expected ${want})`); if (i === 0) await shot(p, `${id}-solved`);
      await T(p, 'puzzle-next').click(); await T(p, 'room').waitFor();
    }
    await shot(p, `${id}-ready`); await T(p, 'open-lock').click(); await T(p, 'final-lock').waitFor(); await layout(p, `${id} lock`); await shot(p, `${id}-lock`);
    const wrong = [...room.finalOrder].reverse(); for (const i of wrong) await T(p, `lock-${i}`).click(); await p.waitForTimeout(800); ok(await T(p, 'final-lock').isVisible(), `${id}: a wrong code keeps the door shut`);
    await lock(p, room); await T(p, 'room-end').waitFor(); ok(true, `${id}: escaped (${diff})`); await shot(p, `${id}-end`); await layout(p, `${id} ending`); if (OUT) await p.screenshot({ path: `${OUT}/${id}-end-full.png`, fullPage: true });
    ok(await run(p, id) === null, `${id}: finished run is cleared`);
  };

  const jobs = {
    library: async () => {
      const p = await open(); await shot(p, 'home'); if (OUT) await p.screenshot({ path: `${OUT}/home-full.png`, fullPage: true }); await layout(p, 'lobby');
      ok(await T(p, 'room-lab').getAttribute('aria-disabled') === 'true', 'lab is locked for a new player'); await T(p, 'room-lab').click({ force: true }); ok(await T(p, 'room-brief').count() === 0, 'a locked room does not open');
      await playRoom(p, 'library', 'normal', { hint: true }); const a = await profile(p); ok(a.rooms.library.normal.stars === 11, 'library best saved: 11'); const xp = Number(await T(p, 'reward').getAttribute('data-xp')); ok(a.xp === xp, `profile XP equals the XP shown (${xp})`);
      ok((await T(p, 'reward').innerText()).includes('נפתח חדר חדש'), 'the lab opening is announced'); await T(p, 'room-exit').click(); await T(p, 'home-profile').waitFor(); ok(await T(p, 'room-lab').getAttribute('aria-disabled') === 'false', 'lab opens with 8 stars');
      await p.reload(); await T(p, 'home-profile').waitFor(); ok((await profile(p)).xp === xp, 'refresh neither loses nor adds XP');
      await T(p, 'home-profile').click(); await T(p, 'profile').waitFor(); await layout(p, 'profile'); if (OUT) await p.screenshot({ path: `${OUT}/profile.png`, fullPage: true }); await p.goBack(); await T(p, 'home-create').waitFor(); ok(true, 'browser back returns to the lobby');
    },
    cinema: async () => { const p = await open(); await playRoom(p, 'cinema', 'easy', { hint: true }); await T(p, 'next-room').click(); await T(p, 'room-brief').waitFor(); ok(await p.locator('h1').innerText() === G.roomById('lab').title, 'next room goes on to the lab'); },
    lab: async () => { const p = await open(() => { if (!localStorage.getItem('escapeme.profile.v1')) localStorage.setItem('escapeme.profile.v1', JSON.stringify({ v: 1, xp: 300, rooms: { library: { normal: { stars: 12, seconds: 300, plays: 1 } } }, badges: {}, skills: {}, kinds: {}, daily: { last: '', days: {}, streak: 0, best: 0 }, history: [], seen: [] })); }); await playRoom(p, 'lab', 'hard'); },
    observatory: async () => { const p = await open(() => { if (!localStorage.getItem('escapeme.profile.v1')) localStorage.setItem('escapeme.profile.v1', JSON.stringify({ v: 1, xp: 300, rooms: { library: { normal: { stars: 12, seconds: 300, plays: 1 } }, cinema: { normal: { stars: 12, seconds: 300, plays: 1 } } }, badges: {}, skills: {}, kinds: {}, daily: { last: '', days: {}, streak: 0, best: 0 }, history: [], seen: [] })); }); await playRoom(p, 'observatory', 'normal'); ok(await T(p, 'next-room').count() === 0, 'no next room after the last one'); },
    daily: async () => {
      const p = await open(); await T(p, 'home-daily').click(); await T(p, 'daily').waitFor(); await shot(p, 'daily'); await layout(p, 'daily'); const date = await p.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
      const items = G.dailyFor(date); await T(p, 'daily-start').click();
      for (const [i, x] of items.entries()) { await p.locator(`[data-testid=puzzle][data-kind=${x.kind}]`).waitFor(); await layout(p, `daily/${x.kind}`); await solve(p, G.makePuzzle(x.kind, x.level, x.seed, x.theme)); await T(p, 'puzzle-next').click();
        if (i === 0) { await p.reload(); await T(p, 'home-daily').click(); await T(p, 'daily-start').waitFor(); ok(await p.locator('.daily-list li.done').count() === 1, 'daily progress survives a refresh'); await T(p, 'daily-start').click(); } }
      await T(p, 'reward').waitFor(); await shot(p, 'daily-end'); const a = await profile(p); ok(a.daily.days[date] === 9 && a.daily.streak === 1, 'daily stored: 9 stars, streak 1');
      await p.reload(); await T(p, 'home-daily').click(); await T(p, 'daily').waitFor(); ok(await T(p, 'daily-start').count() === 0, 'the daily counts once'); ok((await profile(p)).xp === a.xp, 'no second reward');
    },
    edge: async () => {
      const p = await open(); await T(p, 'open-settings').click(); await layout(p, 'settings'); await shot(p, 'settings'); await p.keyboard.press('Escape'); ok(await p.locator('[role=dialog]').count() === 0, 'Escape closes settings');
      const room = G.roomById('library'); await T(p, 'room-library').click(); await T(p, 'diff-hard').check({ force: true }); await T(p, 'room-start').click(); await T(p, 'room').waitFor(); await p.waitForTimeout(2300);
      await T(p, 'exit').click(); ok((await p.locator('.room-goal').innerText()).includes('חסרות'), 'locked exit explains what is missing');
      let r = await run(p, 'library'); const z = G.makePuzzle('word', G.levelFor(1, 'hard'), r.seed, room.theme); await T(p, 'obj-owl').click(); const order = [...z.tiles.keys()].slice(0, z.word.length); const w = order.map((i) => z.tiles[i]).join(''); if (w === z.word) order.reverse(); for (const i of order) await T(p, `letter-${i}`).click(); await p.locator('.pz-msg .bad').waitFor(); await shot(p, 'mistake'); ok((await run(p, 'library')).puzzles[0].mistakes === 1, 'a slip is counted once and stored');
      await p.goBack(); await T(p, 'home-daily').waitFor(); ok((await T(p, 'room-library').innerText()).includes('סיבוב פתוח'), 'open run is marked in the lobby'); await T(p, 'room-library').click(); await T(p, 'room-resume').click(); await T(p, 'room').waitFor(); ok((await run(p, 'library')).id === r.id, 'resume keeps the same run');
      await p.evaluate(() => { const k = 'escapeme.run.library'; const x = JSON.parse(localStorage.getItem(k)); x.elapsed = 897; localStorage.setItem(k, JSON.stringify(x)); }); // the page writes every second: leave first
      await T(p, 'room-leave').click(); await T(p, 'home-daily').waitFor(); await p.evaluate(() => { const k = 'escapeme.run.library'; const x = JSON.parse(localStorage.getItem(k)); x.elapsed = 897; localStorage.setItem(k, JSON.stringify(x)); }); await T(p, 'room-library').click(); await T(p, 'room-resume').click(); await T(p, 'time-up').waitFor(); await shot(p, 'time-up'); await T(p, 'overtime').click(); await p.waitForTimeout(1300); ok((await run(p, 'library')).overtime === true && await T(p, 'time-up').count() === 0, 'time up: play on without the clock');
      await p.evaluate(() => { localStorage.setItem('escapeme.run.cinema', '{broken'); localStorage.setItem('escapeme.profile.v1', '{"v":1,"xp":"x"}'); }); await p.reload(); await T(p, 'home-profile').waitFor(); await T(p, 'room-cinema').click(); await T(p, 'room-brief').waitFor(); ok(await T(p, 'room-start').isVisible(), 'damaged storage: still playable');
    },
  };
  /* findings of the independent QA round on v13 */
  jobs.qa = async () => {
    const p = await open(); const cinema = G.roomById('cinema'); await T(p, 'room-cinema').click(); await T(p, 'diff-normal').check({ force: true }); await T(p, 'room-start').click(); await T(p, 'obj-projector').click(); await T(p, 'tile-0').waitFor();
    const z = G.makePuzzle('circuit', G.levelFor(2, 'normal'), (await run(p, 'cinema')).seed, cinema.theme);
    const box = async (i) => T(p, `tile-${i}`).boundingBox(); const [a, b, c] = [await box(0), await box(1), await box(z.w)]; ok(b.x > a.x && Math.abs(b.y - a.y) < 2 && c.y > a.y && Math.abs(c.x - a.x) < 2, 'circuit: tiles are drawn left to right, exactly as the wires connect');
    // what the eye sees: every wire end of the solved board meets a wire end of its neighbour
    await solve(p, { ...z, lamps: [] }).catch(() => undefined); await T(p, 'puzzle-done').waitFor(); await T(p, 'puzzle-next').click();
    // fast taps on the hint
    await T(p, 'obj-poster').click(); await p.evaluate(() => { const h = document.querySelector('[data-testid=hint]'); h.click(); h.click(); h.click(); }); ok((await run(p, 'cinema')).puzzles[1].hints === 1, 'three fast taps on the hint use one hint'); await T(p, 'puzzle-back').click();
    // new round from the time-up dialog never opens the old lock
    await T(p, 'room-leave').click(); await T(p, 'home-daily').waitFor(); await p.evaluate(() => { const k = 'escapeme.run.cinema'; const x = JSON.parse(localStorage.getItem(k)); x.diff = 'hard'; x.elapsed = 896; x.puzzles = x.puzzles.map((q) => ({ ...q, solved: true, stars: 3 })); localStorage.setItem(k, JSON.stringify(x)); });
    await T(p, 'room-cinema').click(); await T(p, 'room-resume').click(); await T(p, 'open-lock').click(); await T(p, 'time-up').waitFor(); ok(await T(p, 'final-lock').count() === 0, 'time up closes the lock dialog'); await T(p, 'time-up').getByRole('button', { name: 'סיבוב חדש' }).click(); await T(p, 'room').waitFor(); ok(await T(p, 'final-lock').count() === 0 && (await run(p, 'cinema')).puzzles.every((q) => !q.solved), 'a new round starts with a closed lock and nothing solved');
    // vault: leaving is not a free reset
    const v = await open(() => { if (!localStorage.getItem('escapeme.profile.v1')) localStorage.setItem('escapeme.profile.v1', JSON.stringify({ v: 1, xp: 1, rooms: { library: { normal: { stars: 12, seconds: 300, plays: 1 } } }, daily: { last: '', days: {}, streak: 0, best: 0 }, history: [{ at: 1e20, title: 'x' }] })); });
    await T(v, 'home-profile').click(); await T(v, 'profile').waitFor(); ok(true, 'an impossible date in the history does not break the profile'); await v.goBack();
    await T(v, 'room-lab').click(); await T(v, 'room-start').click(); await T(v, 'obj-vault').click(); const code = G.makePuzzle('vault', 2, (await run(v, 'lab')).seed + 2 * 1013, G.roomById('lab').theme).code; const guess = [...code].reverse(); for (const d of guess) await T(v, `pad-${d}`).click(); await T(v, 'board-check').click(); await T(v, 'puzzle-back').click(); await T(v, 'obj-vault').click(); await v.locator('.bd-log li .g').first().waitFor(); ok(await v.locator('.bd-log li .g').count() === 1, 'vault: tries survive leaving the puzzle'); await T(v, 'puzzle-back').click();
    // the same run in two tabs
    const w = await v.context().newPage(); await w.goto(URL); await T(w, 'room-lab').click(); await T(w, 'room-resume').click(); await T(w, 'obj-scales').click(); await solve(w, G.makePuzzle('scales', 2, (await run(w, 'lab')).seed, G.roomById('lab').theme)); await T(w, 'puzzle-done').waitFor(); await w.close(); await v.bringToFront(); await v.waitForTimeout(2300); ok((await run(v, 'lab')).puzzles[0].solved === true && await T(v, 'room').getAttribute('data-solved') === '1', 'a puzzle solved in another tab stays solved');
    // director: leaving at once keeps the last keystrokes
    const d = await open(); await T(d, 'home-create').click(); const name = d.locator('input[type=text], input:not([type])').first(); await name.fill('שם שנכתב ברגע האחרון'); await d.goBack(); await T(d, 'home-create').waitFor(); await T(d, 'home-create').click(); await name.waitFor(); ok(await name.inputValue() === 'שם שנכתב ברגע האחרון', 'director: leaving right after typing keeps the text');
    // big text on a small phone
    await d.goBack(); await d.setViewportSize({ width: 320, height: 568 }); await T(d, 'open-settings').click(); await d.locator('label', { has: d.locator('[data-testid=set-bigText]') }).click(); await d.keyboard.press('Escape'); await T(d, 'room-library').click(); await T(d, 'room-start').click(); await T(d, 'room').waitFor(); await shot(d, 'big-room'); await T(d, 'obj-lamp').click(); await T(d, 'puzzle').waitFor(); await shot(d, 'big-cipher');
    const cut = await d.evaluate(() => [...document.querySelectorAll('.bd-wheelrow *, .bd-keys button, .hud *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > innerWidth + 1); }).length); ok(cut === 0, 'big text at 320px: nothing of the wheel is cut off');
    await T(d, 'puzzle-back').click(); await d.evaluate(() => { const k = 'escapeme.run.library'; const x = JSON.parse(localStorage.getItem(k)); return x.digits; }); await T(d, 'room-leave').click(); await T(d, 'home-daily').waitFor(); await d.evaluate(() => { const k = 'escapeme.run.library'; const x = JSON.parse(localStorage.getItem(k)); x.puzzles = x.puzzles.map((q) => ({ ...q, solved: true, stars: 1 })); localStorage.setItem(k, JSON.stringify(x)); }); await T(d, 'room-library').click(); await T(d, 'room-resume').click(); await T(d, 'open-lock').click(); await d.waitForTimeout(400); await shot(d, 'big-lock');
    const s = await T(d, 'final-lock').boundingBox(); const kb = await T(d, 'lock-3').boundingBox(); await T(d, 'lock-3').scrollIntoViewIfNeeded(); ok(s.x >= 0 && s.x + s.width <= 321 && s.y >= 0 && s.y + s.height <= 569 && kb.width > 40, `big text at 320px: the lock dialog fits (${[s.x, s.y, s.width, s.height].map(Math.round)})`);
  };
  await Promise.all(ONLY.map(async (j) => { try { await jobs[j](); } catch (e) { ok(false, `${j}: ${String(e.message).slice(0, 400)}`); } }));
  ok(!errors.length, `no page or console errors ${[...new Set(errors)].slice(0, 4).join(' | ')}`);
  await browser.close(); fs.rmSync(dir, { recursive: true, force: true }); console.log(bad ? `\n${bad} FAILED` : '\nALL PASSED'); process.exit(bad ? 1 : 0);
})();
