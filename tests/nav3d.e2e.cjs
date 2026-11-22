// EscapeMe — honest 3D navigation walk (Playwright + real touch input through CDP).
//
//   node tests/nav3d.e2e.cjs <dev-url> [legs] [WxH]
//     legs : comma list out of fridge,picture,tv,bookshelf,desk,wardrobe,safe (default: all, in that order)
//     WxH  : viewport, default 390x844
//
// The bot plays like a person on a phone: finger 1 holds the on-screen joystick, finger 2 drags on
// the 3D view to turn, and the interact button is tapped. It NEVER calls teleport(),
// teleportToHotspot() or interact() on the debug hook. window.__escapeHouse.pos() / prompt() are
// used only as sensors (a person sees the screen, the bot needs coordinates).
//
// Result words:  PASS = done by normal navigation and the object reacted as expected.
//                FAIL = a real problem (stuck against something, wrong prompt, object did not react).
//                NOT COMPLETED = ran out of wall-clock time while still making progress (slow
//                software rendering) or skipped because an earlier leg left the player in an unknown state.
// Exit code: 1 when at least one leg is FAIL, otherwise 0 (NOT COMPLETED legs are listed, not hidden).
const { chromium } = require('playwright');

const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const LOOK_SENS = 0.0048;       // rad per px (House3D.tsx)
const LEG_TIMEOUT_MS = 360000;  // per leg, generous: software WebGL runs at a few fps
const STUCK_FRAMES = 60;        // rendered frames (= up to 3 s of game time) with the stick pushed and no progress => stuck
const TRACE = !!process.env.NAV_TRACE; // NAV_TRACE=1 prints every control poll         // polls (~150 ms each) with the stick pushed and no progress => stuck

/* ---- waypoint graph (metres; X east, Z south). Derived from the wall runs, door gaps and
        furniture colliders in src/three/House3D.tsx; every edge runs through the middle of its opening. ---- */
const NODES = {
  spawn: [5.2, 0.6],
  ent: [4.8, 0.32],          // entrance, on the line that clears the key-bowl table and the shoe cabinet
  kdS: [5.0, -0.35],         // south of the kitchen<->entrance door
  kd: [5.0, -0.8],           // door centre
  kdN: [5.05, -1.3],
  k1: [5.3, -2.2],           // aisle between the dining table (x<=4.83) and the pantry (x>=5.78)
  fridge: [5.3, -3.3],       // stand point for the fridge
  arch: [3.4, 0.32],         // arch entrance<->hallway (z -0.7..0.7), south of the hall closet line
  h2: [1.9, 0.32],           // past the hall closet (z<=-0.08)
  picture: [1.2, 0.2],       // stand point for the family picture
  b2N: [1.0, 0.3],
  b2D: [1.0, 0.8],           // door hallway<->bedroom2
  b2a: [1.05, 1.5],
  safe: [1.7, 3.2],          // stand point for the safe, between the double bed and the wardrobe
  h0: [-0.3, 0.0],
  ld: [-1.2, 0.0],           // door hallway<->living
  l0: [-2.1, 0.0],
  l1: [-2.7, -1.2],          // east of the sofa
  l2: [-2.95, -2.27],        // east end of the gap between sofa (z<=-1.85) and coffee table (z>=-2.7)
  tv: [-3.05, -3.0],         // stand point for the TV, between coffee table and armchair
  bookshelf: [-4.4, -2.27],  // inside the sofa/coffee-table gap
  l3: [-3.8, 0.2],
  b1D: [-3.8, 0.8],          // door living<->bedroom1
  desk: [-3.8, 1.55],        // stand point for the desk
  b1b: [-3.5, 2.7],
  wardrobe: [-2.9, 3.5],     // stand point for the kids' wardrobe
};
const EDGES = [
  ['spawn', 'ent'], ['spawn', 'kdS'], ['ent', 'kdS'], ['kdS', 'kd'], ['kd', 'kdN'], ['kdN', 'k1'], ['k1', 'fridge'],
  ['ent', 'arch'], ['arch', 'h2'], ['h2', 'picture'], ['picture', 'b2N'], ['h2', 'b2N'], ['b2N', 'b2D'], ['b2D', 'b2a'], ['b2a', 'safe'],
  ['picture', 'h0'], ['b2N', 'h0'], ['h0', 'ld'], ['ld', 'l0'], ['l0', 'l1'], ['l1', 'l2'], ['l2', 'tv'], ['l2', 'bookshelf'],
  ['l0', 'l3'], ['l1', 'l3'], ['l3', 'b1D'], ['b1D', 'desk'], ['desk', 'b1b'], ['b1b', 'wardrobe'],
];
// narrow places need a tighter arrival radius so the next segment starts on its centre line
// nodes that sit right before a narrow passage: arrive slowly so the turn into it is clean
const NARROW_AHEAD = new Set(['l2', 'kdS', 'kdN', 'b2N', 'b2a', 'l3', 'desk', 'h0', 'l0', 'ent']);
const TIGHT = new Set(['kd', 'b2D', 'ld', 'b1D', 'l2', 'arch', 'h2', 'k1', 'kdN', 'ent']);

const LEGS = {
  fridge: { node: 'fridge', expect: /המקרר/, kind: 'pickup', what: 'kitchen:fridge (pickup, note with the code)' },
  picture: { node: 'picture', expect: /עץ משפחתי/, kind: 'stage', what: 'hallway:picture (family-tree)' },
  tv: { node: 'tv', expect: /מה לפני מה/, kind: 'stage', what: 'living:tv (life-order)' },
  bookshelf: { node: 'bookshelf', expect: /מנעול קוד/, kind: 'code', what: 'living:bookshelf (values-card, code lock 412)' },
  desk: { node: 'desk', expect: /דמויות בחיים/, kind: 'stage', what: 'bedroom1:desk (photo-puzzle)' },
  wardrobe: { node: 'wardrobe', expect: /חפצים בפנס/, kind: 'stage', what: 'bedroom1:wardrobe (flashlight-objects)' },
  safe: { node: 'safe', expect: /הכספת עם המתנה/, kind: 'final', what: 'bedroom2:safe (final target, must be locked)' },
};

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const f2 = (n) => Number(n).toFixed(2);

function route(from, to) { // Dijkstra over the hand-written graph
  const adj = {}; for (const [a, b] of EDGES) { (adj[a] ||= []).push(b); (adj[b] ||= []).push(a); }
  const d = { [from]: 0 }; const prev = {}; const open = new Set([from]); const done = new Set();
  while (open.size) {
    let u = null; for (const n of open) if (u === null || d[n] < d[u]) u = n;
    open.delete(u); done.add(u);
    if (u === to) break;
    for (const v of adj[u] || []) {
      if (done.has(v)) continue;
      const nd = d[u] + dist(NODES[u], NODES[v]);
      if (d[v] === undefined || nd < d[v]) { d[v] = nd; prev[v] = u; open.add(v); }
    }
  }
  const path = [to]; while (path[0] !== from) { if (!prev[path[0]]) return null; path.unshift(prev[path[0]]); }
  return path;
}

(async () => {
  const url = process.argv[2];
  if (!url) { console.log('usage: node tests/nav3d.e2e.cjs <dev-url> [legs] [WxH]'); process.exit(2); }
  const legNames = (process.argv[3] && process.argv[3] !== 'all' ? process.argv[3].split(',') : Object.keys(LEGS)).map((s) => s.trim()).filter(Boolean);
  for (const n of legNames) if (!LEGS[n]) { console.log(`unknown leg "${n}" — valid: ${Object.keys(LEGS).join(',')}`); process.exit(2); }
  const [VW, VH] = (process.argv[4] || '390x844').split('x').map(Number);
  const T0 = Date.now();

  const browser = await chromium.launch({ args: GL });
  const context = await browser.newContext({ viewport: { width: VW, height: VH }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const pageErrors = []; page.on('pageerror', (e) => pageErrors.push(e.message));
  const cdp = await context.newCDPSession(page);

  /* ---- sensors (read-only) ---- */
  const waitHouse = () => page.waitForFunction(() => !!window.__escapeHouse && !document.querySelector('.house3d-loading'), null, { timeout: 180000 });
  const sense = () => page.evaluate(() => { const h = window.__escapeHouse; if (!h) return null; const p = h.pos(); return { x: p.x, z: p.z, yaw: p.yaw, room: p.room, prompt: h.prompt(), fr: window.__navFrames || 0 }; });

  /* ---- real touch input ----
     The software renderer here settles at about 1 frame per second and every touch event is
     acknowledged only after a frame, so the controller sends ONE touch event per control cycle that
     carries both fingers: finger 1 on the joystick, finger 2 resting on the 3D view. */
  const fingers = new Map(); // id -> {x,y}; CDP wants the full set of active points on every event
  const pts = () => [...fingers.entries()].map(([id, p]) => ({ x: Math.round(p.x), y: Math.round(p.y), id }));
  const touch = async (type) => { await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : pts() }); };
  const releaseAll = async () => { if (fingers.size) { fingers.clear(); await touch('touchEnd'); } };
  const frames = (n) => page.evaluate((k) => new Promise((r) => { let i = 0; const f = () => { if (++i > k) r(); else requestAnimationFrame(f); }; requestAnimationFrame(f); }), n);
  let joyC = null; let lookAt = null;
  const locateControls = async () => {
    const r = await page.evaluate(() => {
      const j = document.querySelector('.house3d-joy'); if (!j) return null;
      const b = j.getBoundingClientRect();
      const x = Math.round(window.innerWidth * 0.64); const y = Math.round(window.innerHeight * 0.42);
      const el = document.elementFromPoint(x, y);
      return { jx: b.left + b.width / 2, jy: b.top + b.height / 2, x, y, tag: el ? el.tagName : '' };
    });
    if (!r) throw new Error('touch joystick .house3d-joy is not on screen (touch UI not active?)');
    if (r.tag !== 'CANVAS') throw new Error(`look-drag point (${r.x},${r.y}) is covered by <${r.tag}>, not the 3D canvas`);
    joyC = [r.jx, r.jy]; lookAt = [r.x, r.y];
  };
  const LOOK_MIN = VW * 0.3; const LOOK_MAX = VW * 0.97; const LOOK_STEP = 85; // game clips a single event at 90 px
  // One control cycle: stick vector (nx, ny) in the unit disc (ny = -1 is "up" = forward) and a
  // look-drag of `lookPx` horizontal pixels (|lookPx| <= 85), both in a single touchMove.
  const drive = async (nx, ny, lookPx) => {
    const jx = joyC[0] + nx * 40; const jy = joyC[1] + ny * 40;
    if (fingers.has(2)) { // thumb about to slide off the view: lift and put both fingers back down
      const x2 = fingers.get(2).x + lookPx;
      if (x2 < LOOK_MIN || x2 > LOOK_MAX) await releaseAll();
    }
    if (!fingers.has(1) || !fingers.has(2)) {
      await releaseAll();
      fingers.set(1, { x: joyC[0], y: joyC[1] });
      fingers.set(2, { x: Math.max(LOOK_MIN, Math.min(LOOK_MAX, lookAt[0] - lookPx / 2)), y: lookAt[1] });
      await touch('touchStart');
    }
    fingers.set(1, { x: jx, y: jy });
    fingers.set(2, { x: fingers.get(2).x + lookPx, y: lookAt[1] });
    await touch('touchMove');
  };
  const joyRelease = releaseAll;

  /* ---- start the demo game exactly like a player ---- */
  await page.goto(url);
  await page.getByText(/▶ לשחק/).first().tap();
  await page.getByText('קדימה, בואו נתחיל').tap();
  await page.getByText('התחל משחק').tap();
  await waitHouse();
  await locateControls();
  const fps = await page.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(); const f = () => { n++; if (performance.now() - t > 3000) r(n / 3); else requestAnimationFrame(f); }; requestAnimationFrame(f); }));
  await page.evaluate(() => { window.__navFrames = 0; window.__navT0 = performance.now(); const f = () => { window.__navFrames++; requestAnimationFrame(f); }; requestAnimationFrame(f); });
  const s0 = await sense();
  console.log(`INFO  viewport ${VW}x${VH}, software WebGL at ~${fps.toFixed(1)} fps in the first seconds (it drops to roughly 1-4 fps once the furniture models are in, depending on machine load); spawn (${f2(s0.x)}, ${f2(s0.z)}) room=${s0.room} yaw=${f2(s0.yaw)}`);
  console.log('INFO  input = CDP touch events only (finger 1 joystick, finger 2 look-drag, taps); debug hook used read-only (pos, prompt)');

  /* ---- calibrate the look direction with a small real drag ---- */
  let lookSign = -1; // expected from the code: yaw -= dx * LOOK_SENS
  {
    const a = await sense(); await drive(0, 0, 40); await frames(2); const b = await sense(); await releaseAll();
    const dy = wrap(b.yaw - a.yaw);
    if (Math.abs(dy) < 0.02) { console.log(`FAIL  look calibration: a 40 px touch drag changed yaw by ${dy.toFixed(4)} rad — touch look does not work`); await browser.close(); process.exit(1); }
    lookSign = Math.sign(dy);
    console.log(`INFO  look calibration: +40 px touch drag -> yaw ${dy >= 0 ? '+' : ''}${dy.toFixed(3)} rad (code predicts ${(-40 * LOOK_SENS).toFixed(3)}); sign ${lookSign > 0 ? '+' : '-'}`);
  }

  /* ---- navigator ---- */
  const stuckLog = []; const slowSegs = []; const walkStat = { frames: 0, ms: 0 };
  // Walk the segment from -> name. Steering aims at a look-ahead point on the segment's centre line
  // (so the player stays in the middle of doorways). The view is turned towards the aim point by
  // look-drag; the stick is pushed towards the aim point (straight up once the view is aligned) and
  // is left alone while the view is still more than ~70 degrees off. The waypoint counts as reached
  // within `tol` of it, or once its finish line is crossed close to the centre line.
  // Returns { ok, reason, walked }.
  const walkTo = async (name, tol, deadline, from, slowArrive) => {
    const wp = NODES[name];
    let last = await sense(); let walked = 0; let noProg = 0; let blocked = 0; const tSeg = Date.now(); const startD = dist([last.x, last.z], wp);
    const A = from || [last.x, last.z]; const segLen = Math.max(1e-6, dist(A, wp)); const ux = (wp[0] - A[0]) / segLen; const uz = (wp[1] - A[1]) / segLen;
    let best = startD; let pushing = false; let progFr = last.fr; let tPrev = Date.now();
    for (;;) {
      const s = await sense();
      if (!s) return { ok: false, reason: 'the 3D house disappeared while walking', walked };
      const step = Math.hypot(s.x - last.x, s.z - last.z); walked += step;
      walkStat.frames += Math.max(0, s.fr - last.fr); walkStat.ms += Date.now() - tPrev; tPrev = Date.now(); last = s;
      const d = Math.hypot(wp[0] - s.x, wp[1] - s.z);
      const along = (s.x - A[0]) * ux + (s.z - A[1]) * uz; const cross = (s.x - A[0]) * -uz + (s.z - A[1]) * ux;
      if (TRACE) console.log(`  .. ${name} pos (${f2(s.x)}, ${f2(s.z)}) yaw ${f2(s.yaw)} d ${f2(d)} along ${f2(along)}/${f2(segLen)} cross ${f2(cross)} step ${step.toFixed(3)} t+${((Date.now() - tSeg) / 1000).toFixed(1)}`);
      if (pushing && step < 0.004) blocked++;
      if (d <= tol || (along >= segLen - 0.03 && Math.abs(cross) <= tol)) {
        const secs = (Date.now() - tSeg) / 1000;
        if (blocked >= 4) slowSegs.push(`towards ${name} (${f2(wp[0])}, ${f2(wp[1])}): ${blocked} control cycles pushing the stick with no movement, last at (${f2(s.x)}, ${f2(s.z)}), ${secs.toFixed(0)} s for ${f2(startD)} m`);
        return { ok: true, walked };
      }
      if (Date.now() > deadline) { await joyRelease(); return { ok: false, reason: `time budget ran out ${f2(d)} m before waypoint ${name} at (${f2(s.x)}, ${f2(s.z)}) room=${s.room}`, timeout: true, walked }; }
      if (d < best - 0.01 || !pushing) { if (d < best) best = d; progFr = s.fr; }
      noProg = s.fr - progFr;
      if (noProg >= STUCK_FRAMES) {
        await joyRelease();
        const msg = `STUCK at (${f2(s.x)}, ${f2(s.z)}) room=${s.room} yaw=${f2(s.yaw)} while heading to ${name} (${f2(wp[0])}, ${f2(wp[1])}), ${f2(d)} m short, no progress for ${noProg} rendered frames with the stick pushed`;
        stuckLog.push(msg);
        return { ok: false, reason: msg, walked };
      }
      // aim point: on the centre line, 0.7 m ahead of the player's projection, never beyond the waypoint
      const la = Math.min(segLen, Math.max(0, along) + 0.7);
      let ax = A[0] + ux * la; let az = A[1] + uz * la;
      if (along >= segLen - 0.03) { ax = wp[0]; az = wp[1]; } // crossed the line off-centre: come back to the point
      const want = Math.atan2(-(ax - s.x), -(az - s.z)); const err = wrap(want - s.yaw);
      const lookPx = Math.abs(err) > 0.03 ? Math.max(-LOOK_STEP, Math.min(LOOK_STEP, (err / LOOK_SENS) * lookSign)) : 0;
      const errAfter = err - lookPx * lookSign * LOOK_SENS; // what is left once this cycle's drag has landed
      if (Math.abs(errAfter) > 1.2) { pushing = false; await drive(0, 0, lookPx); await frames(1); continue; } // re-orient first
      const mag = slowArrive ? Math.max(0.3, Math.min(1, d / 0.6)) : 1;
      pushing = true;
      await drive(Math.sin(-errAfter) * mag, -Math.cos(errAfter) * mag, lookPx);
      await frames(1); // the game integrates input once per rendered frame
    }
  };
  // What is on screen right now — printed with every FAIL so the report says more than "timeout".
  const diag = async () => {
    try {
      const d = await page.evaluate(() => ({
        house: !!window.__escapeHouse, joy: !!document.querySelector('.house3d-joy'),
        note: !!document.querySelector('[data-testid=item-note]'), stage: !!document.querySelector('[data-testid=back-to-house]'),
        ctxLost: !!document.querySelector('[data-testid=house-ctxlost]'), loading: !!document.querySelector('.house3d-loading'),
        zoom: window.visualViewport ? +window.visualViewport.scale.toFixed(2) : 1, scrollY: Math.round(window.scrollY),
        prompt: (document.querySelector('[data-testid=house-prompt]') || {}).textContent || '',
        toast: (document.querySelector('.house3d-toast.show') || {}).textContent || '',
        text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 120),
      }));
      if (process.env.NAV_SHOTS) await page.screenshot({ path: `${process.env.NAV_SHOTS}/nav3d-fail-${Date.now()}.png` }).catch(() => undefined);
      return `[screen: house=${d.house} joystick=${d.joy} note=${d.note} stageScreen=${d.stage} ctxLost=${d.ctxLost} loading=${d.loading} zoom=${d.zoom} scrollY=${d.scrollY} prompt="${d.prompt}" toast="${d.toast}" text="${d.text}"]`;
    } catch (e) { return `[screen: unavailable — ${String(e.message).split('\n')[0]}]`; }
  };
  const nearestNode = (s) => Object.keys(NODES).reduce((a, b) => (dist(NODES[a], [s.x, s.z]) <= dist(NODES[b], [s.x, s.z]) ? a : b));

  /* ---- DOM sensors + real finger taps (touchStart + touchEnd at the element's centre) ----
     Everything after the game has started goes through these helpers, so no synthetic click is ever
     used. The tap point is hit-tested first: if something covers the control, a player could not
     press it either. `spec` is a CSS selector, or { text } for "the first button with this text". */
  const FIND = `(spec) => typeof spec === 'string' ? document.querySelector(spec) : [...document.querySelectorAll('button')].find((b) => b.textContent.includes(spec.text)) || null`;
  const textOf = (spec) => page.evaluate(`(() => { const el = (${FIND})(${JSON.stringify(spec)}); return el ? el.innerText.replace(/\\s+/g, ' ').trim() : null; })()`);
  const waitSel = async (spec, ms, gone) => {
    const until = Date.now() + ms;
    for (;;) {
      const t = await textOf(spec);
      if (gone ? t === null : t !== null) return t;
      if (Date.now() > until) throw new Error(`${gone ? 'still on screen' : 'did not appear'} after ${Math.round(ms / 1000)} s: ${JSON.stringify(spec)}`);
      await sleep(250);
    }
  };
  const boxOf = (spec) => page.evaluate(`(() => { const el = (${FIND})(${JSON.stringify(spec)}); if (!el) return null;
      let b = el.getBoundingClientRect();
      if (b.top < 0 || b.bottom > window.innerHeight) { el.scrollIntoView({ block: 'center' }); b = el.getBoundingClientRect(); }
      const x = b.left + b.width / 2; const y = b.top + b.height / 2; const top = document.elementFromPoint(x, y);
      return { x, y, hit: top === el || el.contains(top), topTag: top ? top.tagName + '.' + top.className : 'nothing', disabled: !!el.disabled }; })()`);
  const tapSel = async (spec) => {
    await releaseAll();
    // like a person, wait until the control has stopped moving (screens pop in with an animation)
    let r = await boxOf(spec);
    for (let i = 0; i < 20 && r; i++) {
      await sleep(200);
      const n = await boxOf(spec);
      const still = n && Math.abs(n.x - r.x) < 0.5 && Math.abs(n.y - r.y) < 0.5 && n.hit;
      r = n; if (still) break;
    }
    if (!r) throw new Error(`control is not on screen: ${JSON.stringify(spec)}`);
    if (!r.hit) throw new Error(`control ${JSON.stringify(spec)} at (${Math.round(r.x)}, ${Math.round(r.y)}) is covered by ${r.topTag}`);
    if (r.disabled) throw new Error(`control ${JSON.stringify(spec)} is disabled`);
    // one finger down + up at the control's centre (Playwright's touchscreen = the same CDP touch events,
    // sent as a single clean tap so slow software rendering cannot split or swallow it)
    await page.touchscreen.tap(r.x, r.y);
  };
  const tapInteract = () => tapSel('[data-testid=house-interact]');

  /* ---- legs ---- */
  const results = []; let poisoned = null; let here = 'spawn';
  for (const legName of legNames) {
    const leg = LEGS[legName]; const t0 = Date.now(); const deadline = t0 + LEG_TIMEOUT_MS;
    const rec = { leg: legName, status: 'FAIL', walked: 0, secs: 0, room: '?', note: '' };
    results.push(rec);
    const finish = (status, note) => { rec.status = status; rec.note = note; };
    try {
      if (poisoned) { finish('NOT COMPLETED', `skipped: ${poisoned}`); continue; }
      const s = await sense();
      if (!s) { finish('FAIL', 'the 3D house is not on screen at the start of the leg'); poisoned = `player state unknown after leg before "${legName}"`; continue; }
      // sanity: the bookkeeping node must match where the player really is
      if (dist(NODES[here], [s.x, s.z]) > 0.6) here = nearestNode(s);
      const path = route(here, leg.node);
      let nav = { ok: true };
      const startAtNode = dist(NODES[here], [s.x, s.z]) <= 0.3;
      let prevPt = startAtNode ? NODES[here] : null;
      for (const n of path.slice(startAtNode ? 1 : 0)) {
        const isLast = n === leg.node;
        nav = await walkTo(n, isLast ? 0.22 : (TIGHT.has(n) ? 0.13 : 0.3), deadline, prevPt, isLast || NARROW_AHEAD.has(n));
        rec.walked += nav.walked || 0;
        if (!nav.ok) break;
        here = n; prevPt = NODES[n];
      }
      await joyRelease();
      await frames(3); // let the player glide to a stop and the prompt settle
      const at = await sense();
      rec.room = at ? at.room : '?';
      if (!nav.ok) {
        finish(nav.timeout ? 'NOT COMPLETED' : 'FAIL', nav.reason);
        poisoned = `leg "${legName}" did not arrive, the player is somewhere between waypoints`;
        // the player still stands in the house, so later legs can try again from the nearest node
        if (at) { here = nearestNode(at); poisoned = null; }
        continue;
      }
      const promptDom = (await textOf('[data-testid=house-prompt]')) || '';
      const promptShown = (await textOf('.house3d-promptbar.show')) !== null;
      const where = `arrived (${f2(at.x)}, ${f2(at.z)}) room=${at.room}`;
      if (!promptShown || !leg.expect.test(promptDom)) { finish('FAIL', `${where}; prompt is "${promptDom}"${promptShown ? '' : ' (hidden)'}, expected ${leg.expect}`); continue; }

      if (leg.kind === 'pickup') {
        await tapInteract();
        const note = await waitSel('[data-testid=item-note]', 60000);
        await tapSel('[data-testid=item-note-close]');
        await waitSel('[data-testid=item-note]', 60000, true);
        const inv = (await textOf('[data-testid=inv-code-note]')) !== null;
        if (!/412/.test(note)) { finish('FAIL', `${where}; note opened but does not show the code: "${note.slice(0, 80)}"`); continue; }
        finish('PASS', `${where}; prompt "${promptDom}"; note opened with code 412 and closed; item in bag: ${inv ? 'yes' : 'NO'}`);
      } else if (leg.kind === 'stage') {
        await tapInteract();
        await waitSel('[data-testid=back-to-house]', 60000);
        const hud = (await textOf('.hud')) || '';
        const titleOk = leg.expect.test(hud);
        await tapSel('[data-testid=back-to-house]');
        await waitHouse(); await locateControls(); await frames(2);
        const back = await sense();
        const drift = Math.hypot(back.x - at.x, back.z - at.z);
        if (!titleOk) { finish('FAIL', `${where}; a stage screen opened but its HUD does not name the stage: "${hud.slice(0, 80)}"`); continue; }
        if (drift > 0.3) { finish('FAIL', `${where}; stage opened, but after "back to house" the player is ${f2(drift)} m away at (${f2(back.x)}, ${f2(back.z)})`); continue; }
        finish('PASS', `${where}; prompt "${promptDom}"; stage screen opened; back to house resumed ${f2(drift)} m from the same spot`);
      } else if (leg.kind === 'code') {
        await tapInteract();
        await waitSel('[data-testid=inroom-puzzle]', 60000);
        for (const k of ['4', '1', '2']) { await tapSel(`.inroom-key[data-key="${k}"]`); await sleep(350); }
        await waitSel('[data-testid=inroom-finish]', 30000);
        await tapSel('[data-testid=inroom-finish]');
        await waitSel('[data-testid=inroom-finish]', 30000, true);
        await waitSel({ text: 'חזרה לבית' }, 30000);
        await tapSel({ text: 'חזרה לבית' });
        await waitHouse(); await locateControls(); await frames(3);
        const back = await sense();
        const drift = Math.hypot(back.x - at.x, back.z - at.z);
        const after = back.prompt || '';
        // The stage must be marked done. The prompt shows it only while the player stands closest to this object
        // (arrival spots differ by a few cm between runs), so the HUD chip with the stage title is the reliable sign.
        const hudDone = await page.evaluate(() => [...document.querySelectorAll('.house3d-chip.done')].map((c) => c.getAttribute('title') || ''));
        if (!/הושלם/.test(after) && !hudDone.some((t) => /מנעול קוד/.test(t))) { finish('FAIL', `${where}; code 412 entered, but back in the house the prompt is "${after}" and no HUD chip is marked done (done chips: ${JSON.stringify(hudDone)})`); continue; }
        finish('PASS', `${where}; prompt "${promptDom}"; code lock opened with 412; back in the house ${f2(drift)} m from the same spot, prompt now "${after}"`);
      } else { // final target: must refuse while stages are open
        if (!/🔒/.test(promptDom)) { finish('FAIL', `${where}; prompt "${promptDom}" does not show the lock although stages are still open`); continue; }
        await tapInteract();
        const toast = await waitSel('.house3d-toast.show', 30000);
        const stillHouse = !!(await sense()) && (await textOf('[data-testid=back-to-house]')) === null;
        if (!stillHouse || !toast) { finish('FAIL', `${where}; tapping the locked safe gave toast "${toast}", house on screen: ${stillHouse}`); continue; }
        finish('PASS', `${where}; prompt "${promptDom}"; locked message shown: "${toast}"`);
      }
    } catch (e) {
      finish('FAIL', `exception: ${String(e && e.message ? e.message : e).split('\n')[0]} ${await diag()}`);
      await releaseAll().catch(() => undefined);
      const s = await sense().catch(() => null);
      if (!s) poisoned = `after leg "${legName}" the 3D house is not on screen`;
    } finally {
      rec.secs = (Date.now() - t0) / 1000;
      console.log(`${rec.status}  leg ${legName} — ${leg.what} — walked ${rec.walked.toFixed(1)} m in ${rec.secs.toFixed(0)} s, final room ${rec.room} — ${rec.note}`);
    }
  }
  await releaseAll().catch(() => undefined);

  /* ---- summary ---- */
  const pass = results.filter((r) => r.status === 'PASS'); const fail = results.filter((r) => r.status === 'FAIL'); const nc = results.filter((r) => r.status === 'NOT COMPLETED');
  console.log('');
  console.log(`SUMMARY  ${pass.length} PASS, ${fail.length} FAIL, ${nc.length} NOT COMPLETED out of ${results.length} legs; total walked ${results.reduce((a, r) => a + r.walked, 0).toFixed(1)} m; wall clock ${((Date.now() - T0) / 1000).toFixed(0)} s`);
  console.log(`  completed by normal navigation: ${pass.map((r) => r.leg).join(', ') || '(none)'}`);
  console.log(`  NOT completed: ${[...fail, ...nc].map((r) => `${r.leg} [${r.status}] ${r.note}`).join(' | ') || '(none)'}`);
  const notRun = Object.keys(LEGS).filter((n) => !legNames.includes(n));
  if (notRun.length) console.log(`  not attempted in this run (not selected): ${notRun.join(', ')}`);
  console.log(`  stuck events: ${stuckLog.length ? stuckLog.join(' | ') : '(none)'}`);
  console.log(`  awkward segments (>= 4 control cycles pushing without moving): ${slowSegs.length ? slowSegs.join(' | ') : '(none)'}`);
  const avg = walkStat.ms > 0 ? walkStat.frames / (walkStat.ms / 1000) : NaN;
  console.log(`  frame rate while walking: ${avg.toFixed(2)} fps (game time advances at most 0.05 s per frame, so full-stick walking here is ~${Math.min(2.6, avg * 0.13).toFixed(2)} m/s; on a phone it is 2.6 m/s)`);
  console.log(`  page errors: ${pageErrors.length ? pageErrors.join(' | ') : '(none)'}`);
  await browser.close();
  process.exit(fail.length ? 1 : 0);
})().catch((e) => { console.log(`FAIL  harness crashed: ${e && e.stack ? e.stack : e}`); process.exit(1); });
