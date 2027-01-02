// A browser check of the page setup panel in another app (docs/page-setup.md, demo/page-setup). Not part of `npm test`.
//   NO_OPEN=1 node scripts/serve.js 8810 &
//   BROWSER=webkit node test/browser/page-panel.check.cjs     (chromium by default; DRAFT_URL=…/demo/page-setup/; SHOTS=folder)
const pw = require('playwright');
const assert = require('node:assert/strict');
const BASE = (process.env.DRAFT_URL || 'http://localhost:8810/demo/page-setup/').replace('/demo/editor/', '/demo/page-setup/'), SHOTS = process.env.SHOTS || '';
(async () => {
  const browser = await pw[process.env.BROWSER || 'chromium'].launch();
  const page = await (await browser.newContext({ viewport: { width: 1100, height: 950 }, locale: 'en-US' })).newPage();
  page.setDefaultTimeout(5000);
  const results = [], errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/Content Security Policy/i.test(m.text()) && !SHOTS) errors.push(m.text()); });
  const check = async (name, fn) => { try { await fn(); results.push('ok   ' + name); } catch (e) { results.push('FAIL ' + name + '\n     ' + String(e.stack || e).split('\n').slice(0, 6).join('\n     ')); } };
  await page.goto(BASE, { waitUntil: 'networkidle' });
  const d = page.locator('#dialog'), kept = async () => JSON.parse(await page.locator('#kept').textContent());
  const open = () => page.getByRole('button', { name: 'Page setup…' }).click(), save = () => d.getByRole('button', { name: 'Save', exact: true }).click({ force: true });
  const was = await kept();
  await check('Opened and saved with nothing changed: the app’s settings are as they were, its own key included', async () => {
    await open(); await save(); assert.deepEqual(await kept(), was); assert.ok(await d.isHidden());
  });
  await check('The app’s own tokens, read the app’s way; a token put in at the cursor', async () => {
    await open();
    assert.equal(await d.locator('[data-slot="header.right"] .di-mini-text').textContent(), 'Version B');
    await d.locator('[data-slot="header.left"]').click();
    assert.deepEqual(await d.locator('.di-token').allTextContents(), ['{page}', '{test}', '{version}']);
    await d.locator('.di-token', { hasText: '{test}' }).click();
    assert.match(await d.locator('.di-slot-reads').textContent(), /“Knots and splices”/);
    if (SHOTS) await page.screenshot({ path: SHOTS + '/panel.png' });
  });
  await check('Paper, orientation, and margins: the app’s preview follows, and Save gives only what changed', async () => {
    await d.getByLabel('Landscape').check();
    assert.match(await page.locator('#preview').textContent(), /Letter, landscape, 11in × 8\.5in/);
    await d.locator('[data-side="top"]').click();
    await d.locator('.di-margin-editor input[type=checkbox]').setChecked(false);
    await d.getByLabel('Top margin', { exact: true }).fill('1.5in');
    await save();
    assert.deepEqual(await kept(), { ...was, orientation: 'landscape', header: { right: was.header.right, left: '{test}' }, margin: { top: '1.5in' } });
  });
  await check('A custom paper with no height, or a margin that isn’t one: said, and Save waits', async () => {
    const before = await kept();
    await open(); await d.getByLabel('Paper size').selectOption('custom'); await d.getByLabel('Height', { exact: false }).first().fill('tall');
    assert.match(await page.locator('#preview').textContent(), /From 2in/); await save();
    assert.ok(await d.isVisible()); assert.deepEqual(await kept(), before);
    await d.getByLabel('Height', { exact: false }).first().fill('13 in'); await save();
    assert.deepEqual([(await kept()).size, (await kept()).height], ['custom', '13in']);
  });
  await check('Narrow: nothing wider than the dialog', async () => {
    await page.setViewportSize({ width: 390, height: 800 }); await open();
    if (SHOTS) await page.screenshot({ path: SHOTS + '/panel-narrow.png' });
    const wide = await d.evaluate(x => [...x.querySelectorAll('*')].filter(n => n.getBoundingClientRect().right > x.getBoundingClientRect().right).map(n => n.className || n.tagName).slice(0, 6));
    assert.deepEqual(wide, []);
  });
  await check('no errors, and nothing refused by the Content Security Policy', async () => assert.deepEqual(errors, []));
  await browser.close();
  console.log(results.join('\n'));
  if (results.some(r => r.startsWith('FAIL'))) process.exit(1);
  console.log('\nall passed');
})();
