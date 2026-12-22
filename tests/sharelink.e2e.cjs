// Share-link round trip through the real UI (Playwright, 2D). usage: node tests/sharelink.e2e.cjs <dev-url>
// creator edits -> "העתקת קישור" -> clipboard -> NEW browser context -> the player sees the creator's content.
// Also: a link pasted into an already-open tab (hash-only navigation) is honoured.
const path = require('path');
const { chromium } = require('playwright');
let failed = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); if (!ok) failed++; };
const NO_GL = ['--disable-gpu', '--disable-webgl', '--disable-3d-apis'];
const T = 60000;
const ORANGE = path.join(__dirname, 'independent', 'orange-fixture.png');
const NAME = 'שרית-בדיקה';
const CAPTION = 'כיתוב מיוחד של שרית על הים';
const TREE_TEXT = 'הוראות עץ מיוחדות של שרית';
const PHOTO_TEXT = 'הוראות פאזל מיוחדות של שרית';
const HINT = 'רמז מיוחד של שרית';

(async () => {
  const url = process.argv[2];
  if (!url) { console.error('usage: node tests/sharelink.e2e.cjs <dev-url>'); process.exit(2); }
  const browser = await chromium.launch({ args: NO_GL });
  const mk = async (opts = {}) => browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, ...opts });
  const page = async (ctx, to) => { const p = await ctx.newPage(); p.setDefaultTimeout(T); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message)); await p.goto(to); await p.waitForSelector('.home-title'); return p; };
  const next = async (p, n = 1) => { for (let i = 0; i < n; i++) await p.getByRole('button', { name: /הבא →|המשיכו לסיום/ }).click(); };
  const body = async (p) => (await p.locator('body').innerText()).replace(/\s+/g, ' ');

  /* ---- creator ---- */
  const cctx = await mk({ permissions: ['clipboard-read', 'clipboard-write'] });
  const c = await page(cctx, url);
  await c.locator('[data-testid=home-create]').click();
  await c.locator('[data-testid=name-input]').fill(NAME);
  await next(c, 3);
  // a distinctive orange picture (orange so the colour task accepts it), uploaded through the real file input
  const pngB64 = await c.evaluate(() => {
    const cv = document.createElement('canvas'); cv.width = 120; cv.height = 90; const g = cv.getContext('2d');
    g.fillStyle = '#ff7a00'; g.fillRect(0, 0, 120, 90); g.fillStyle = '#12306b'; g.fillRect(10, 10, 40, 25); g.fillStyle = '#ffffff'; g.fillRect(70, 50, 30, 30);
    return cv.toDataURL('image/png').split(',')[1];
  });
  await c.locator('[data-testid=content-photo-puzzle]').click();
  await c.locator('[data-testid=photo-upload-input]').setInputFiles({ name: 'sarit.png', mimeType: 'image/png', buffer: Buffer.from(pngB64, 'base64') });
  await c.locator('[data-testid=photo-upload-status]').filter({ hasText: 'מתאימה לשיתוף' }).waitFor();
  const card = c.locator('[data-stage=photo-puzzle]');
  await card.getByLabel('כיתוב לתמונה').fill(CAPTION);
  await card.getByLabel(/הוראות לשחקנים/).fill(PHOTO_TEXT);
  await card.getByLabel(/רמזים \(עד 2\) — פריט 1/).fill(HINT);
  await c.locator('[data-testid=content-family-tree]').click();
  await c.locator('[data-stage=family-tree]').getByLabel(/הוראות לשחקנים/).fill(TREE_TEXT);
  await c.waitForTimeout(900); // autosave
  const stored = await c.evaluate(() => JSON.parse(localStorage.getItem('escapeme.draft.v2') || 'null')?.config?.contents?.['photo-puzzle']);
  check('creator: the edits are in the saved draft', stored?.caption === CAPTION && stored?.hints?.[0] === HINT && (stored?.imageUrl || '').startsWith('data:image/') && !stored.imageUrl.startsWith('data:image/svg'));
  await next(c);
  await c.waitForSelector('[data-testid=creator-share]');
  await c.locator('[data-testid=creator-share]').click();
  await c.getByText('הועתק').first().waitFor();
  const link = await c.evaluate(() => navigator.clipboard.readText());
  check('creator: the copied text is an app link with #g=', /#g=[A-Za-z0-9\-_.]+$/.test(link), link.slice(0, 70));
  check('creator: no page errors', c.errors.length === 0, c.errors[0]);
  await cctx.close();

  /* ---- player: brand-new context ---- */
  const pctx = await mk();
  const p = await page(pctx, link);
  const home = await body(p);
  check('player: opened as a game from a link, with the creator\'s name', /הוזמנתם לחדר הבריחה של/.test(home) && home.includes(NAME), home.slice(0, 120));
  await p.getByText(/▶ לשחק/).first().click();
  await p.getByText('קדימה, בואו נתחיל').click();
  await p.getByText('התחל משחק').click();
  await p.waitForSelector('[data-testid=house-2d]');
  await p.locator('[data-testid=spot-family-tree]').click();
  await p.locator('.ft-slot').first().waitFor();
  check('player: family-tree shows the creator\'s instructions', (await body(p)).includes(TREE_TEXT));
  await p.locator('[data-testid=back-to-house]').first().click().catch(() => {});
  if ((await p.locator('[data-testid=house-2d]').count()) === 0) await p.getByRole('button', { name: /חזרה/ }).first().click();
  await p.waitForSelector('[data-testid=house-2d]');
  await p.locator('[data-testid=spot-photo-puzzle]').click();
  await p.getByText('משימת צבע').waitFor();
  check('player: photo puzzle shows the creator\'s instructions (not the default)', (await body(p)).includes(PHOTO_TEXT) && !(await body(p)).includes('הבית של נועה'));
  await p.locator('[data-testid=photo-gallery-input]').setInputFiles(ORANGE);
  await p.locator('.photo-grid').waitFor();
  const tileBg = await p.locator('.photo-tile').first().evaluate((el) => el.style.backgroundImage);
  check('player: the puzzle tiles use the creator\'s uploaded picture', tileBg.includes(stored.imageUrl.slice(0, 60)) && !tileBg.includes('svg'), tileBg.slice(0, 80));
  await p.getByText(/הצג מקור/).click();
  const orig = await p.locator('.photo-original').first().evaluate((el) => ({ src: el.getAttribute('src'), alt: el.getAttribute('alt') }));
  check('player: "show original" shows the creator\'s picture and caption', orig.src === stored.imageUrl && orig.alt === CAPTION, `${orig.alt}`);
  check('player: no page errors', p.errors.length === 0, p.errors[0]);
  await pctx.close();

  /* ---- a link pasted into an already-open tab (hash-only navigation) ---- */
  const hctx = await mk();
  const h = await page(hctx, url);
  check('hash tab: starts on the demo / own game, not the link', !(await body(h)).includes(NAME));
  await h.goto(link.slice(link.indexOf('#g=')).replace(/^/, url.replace(/#.*$/, '')));
  await h.waitForFunction((n) => document.body.innerText.includes(n), NAME);
  check('hash tab: pasting a link into the open tab loads the link game', /הוזמנתם לחדר הבריחה של/.test(await body(h)) && (await body(h)).includes(NAME));
  check('hash tab: no page errors', h.errors.length === 0, h.errors[0]);
  await hctx.close();

  await browser.close();
  console.log(failed === 0 ? '\nALL SHARELINK E2E CHECKS PASSED' : `\n${failed} CHECK(S) FAILED`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
