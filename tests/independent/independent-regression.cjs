// Independent QA only. Does not edit the application or repository.
// Run against the v10 Vite dev server: node independent-regression.cjs http://localhost:5198
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const base = process.argv[2] || 'http://localhost:5198';
const out = __dirname;
const results = [];
const record = (name, ok, evidence) => {
  results.push({ name, ok, evidence });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${JSON.stringify(evidence)}`);
};
(async () => {
  const browser = await chromium.launch({ args: ['--disable-gpu', '--disable-webgl', '--disable-3d-apis'] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const start = async () => {
    await page.getByText('▶ לשחק', { exact: true }).click();
    await page.getByText('קדימה, בואו נתחיל').click();
    await page.getByText('התחל משחק').click();
  };
  await page.goto(base);
  await start();
  await page.getByRole('button', { name: /המקרר/ }).click();
  await page.locator('[data-testid=item-note-close]').click();
  await page.getByRole('button', { name: /הספרייה הגדולה/ }).click();
  await page.getByRole('button', { name: /רמז.*נותרו 2/ }).click();
  for (let i = 0; i < 3; i++) await page.locator('.inroom-key[data-key="1"]').click();
  const before = await page.locator('body').innerText();
  await page.screenshot({ path: path.join(out, 'refresh-before.png') });
  await page.reload();
  const stored = await page.evaluate(() => Object.entries(localStorage)
    .filter(([key]) => key.startsWith('escapeme.session.'))
    .map(([key, value]) => ({ key, session: JSON.parse(value) })));
  await page.getByRole('button', { name: /המשך משחק/ }).click();
  await page.locator('[data-testid=resume-game]').click();
  await page.getByRole('button', { name: /הספרייה הגדולה/ }).click();
  const after = await page.locator('body').innerText();
  record('Active puzzle: hint survives direct reload', /נותרו 1/.test(after), {
    beforeHintUsed: /נותרו 1/.test(before),
    afterHintUsed: /נותרו 1/.test(after),
    storedCarry: stored[0]?.session.carry,
    inventoryPreserved: stored[0]?.session.inventory.includes('code-note'),
  });
  record('Active puzzle: -15 penalty survives direct reload', /-15/.test(after), {
    beforePenalty: /-15/.test(before), afterPenalty: /-15/.test(after),
  });
  await page.screenshot({ path: path.join(out, 'refresh-after.png') });

  for (const variant of ['duplicate-names', 'empty-name']) {
    const info = await page.evaluate(async (variant) => {
      const { DEMO_CONFIG } = await import('/src/demo.ts');
      const { parseGame, encodeConfig } = await import('/src/store.ts');
      const { checkReadiness } = await import('/src/validation.ts');
      const c = structuredClone(DEMO_CONFIG);
      c.celebrantName = `QA-${variant}`;
      const f = c.contents['family-tree'];
      f.slots = variant === 'duplicate-names'
        ? [{ id: 'a', role: 'אבא', name: 'דוד', gen: 1 }, { id: 'b', role: 'סבא', name: 'דוד', gen: 0 }]
        : [{ id: 'a', role: 'אבא', name: 'דוד', gen: 1 }, { id: 'b', role: 'אמא', name: 'מיכל', gen: 1 }, { id: 'c', role: 'אח', name: '', gen: 2 }];
      f.decoys = [];
      return { errors: checkReadiness(c).errors, accepted: parseGame(c).ok, url: `${location.origin}/#g=${encodeConfig(c)}` };
    }, variant);
    await page.goto(info.url);
    await page.waitForTimeout(1500); await page.waitForSelector('.home-title'); // v11.1: the app reloads itself on a pasted #g= link
    await start();
    await page.getByRole('button', { name: /תמונת המשפחה/ }).click();
    await page.locator('.ft-chip').filter({ hasText: /^דוד$/ }).first().click();
    // Armed slots pulse continuously; click the real button without waiting for animation stability.
    await page.getByRole('button', { name: 'אבא מי כאן? 🤔', exact: true }).click({ force: true });
    if (variant === 'empty-name') {
      await page.locator('.ft-chip').filter({ hasText: /^מיכל$/ }).click();
      await page.getByRole('button', { name: 'אמא מי כאן? 🤔', exact: true }).click({ force: true });
      await page.locator('.ft-chip').click(); // empty chip is rendered but cannot be selected meaningfully
      await page.getByRole('button', { name: 'אח מי כאן? 🤔', exact: true }).click({ force: true });
    }
    const state = {
      readinessErrors: info.errors,
      importAccepted: info.accepted,
      unfilledSlots: await page.locator('.ft-slot.empty').count(),
      remainingChips: await page.locator('.ft-chip').allTextContents(),
      success: await page.locator('.ft-success').count(),
    };
    record(`Family tree rejects or supports ${variant}`, !info.accepted || state.unfilledSlots === 0, state);
    await page.screenshot({ path: path.join(out, `${variant}.png`) });
  }
  record('No uncaught page errors in independent regressions', errors.length === 0, errors);
  fs.writeFileSync(path.join(out, 'independent-results.json'), JSON.stringify(results, null, 2));
  await browser.close();
  process.exitCode = results.some(r => !r.ok) ? 1 : 0;
})().catch(err => { console.error(err); process.exit(2); });
