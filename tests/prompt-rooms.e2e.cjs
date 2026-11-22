// EscapeMe — an object in the next room must never be offered through a wall.
//   node tests/prompt-rooms.e2e.cjs <dev-url>
// The player stands in the kitchen, pressed against the wall that separates it from the hallway, about
// 1.6 m from the family picture on the other side. The prompt must not offer it ("עץ משפחתי"); in the hallway it must.
// Walking is done with the keyboard (desktop input); the debug hook is only used to read position/prompt and to start in a room.
const { chromium } = require('playwright');
const url = process.argv[2] || 'http://localhost:5173';
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`); if (!ok) failed++; };
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await browser.newContext({ viewport: { width: 450, height: 900 } })).newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.getByText(/▶ לשחק/).first().click(); await page.getByText('קדימה, בואו נתחיל').click(); await page.getByText('התחל משחק').click();
  await page.waitForFunction(() => window.__escapeHouse, null, { timeout: 120000 }); await page.waitForTimeout(8000);
  const pos = () => page.evaluate(() => ({ ...window.__escapeHouse.pos(), prompt: window.__escapeHouse.prompt() }));
  const turnTo = async (target) => { // drag until yaw is close to target (mouse drag = the same look control as a finger)
    for (let i = 0; i < 40; i++) {
      const y = (await pos()).yaw; let d = target - y; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      if (Math.abs(d) < 0.08) return;
      const px = Math.max(-150, Math.min(150, -d / 0.0048));
      await page.mouse.move(225, 450); await page.mouse.down(); await page.mouse.move(225 + px, 450, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(300);
    }
  };
  await page.evaluate(() => window.__escapeHouse.teleport('kitchen'));
  await page.waitForTimeout(2000);
  await turnTo(Math.PI); // facing +z, towards the hallway wall
  await page.keyboard.down('KeyW');
  for (let i = 0; i < 120; i++) { await page.waitForTimeout(500); if ((await pos()).z > -1.1) break; }
  await page.waitForTimeout(2500);
  await page.keyboard.up('KeyW');
  const k = await pos();
  console.log(`INFO  kitchen side: (${k.x.toFixed(2)}, ${k.z.toFixed(2)}) room=${k.room} prompt="${k.prompt}"`);
  check('player stands in the kitchen next to the hallway wall', k.room === 'kitchen' && k.z > -1.3, `room=${k.room} z=${k.z.toFixed(2)}`);
  check('the hallway picture is NOT offered from the kitchen side', !/עץ משפחתי/.test(k.prompt || ''), `prompt="${k.prompt}"`);
  await page.evaluate(() => window.__escapeHouse.teleportToHotspot('hallway', 'picture')); await page.waitForTimeout(2500);
  const h = await pos();
  check('the picture IS offered from inside the hallway', /עץ משפחתי/.test(h.prompt || ''), `room=${h.room} prompt="${h.prompt}"`);
  check('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : '\nALL PROMPT-ROOM CHECKS PASSED');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
