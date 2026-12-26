// A browser check of aligned text ({align center} … {align end}; align.js), in headless Chromium (not part of
// `npm test`, which runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8895 &
//   node test/browser/align.check.cjs       (DRAFT_URL=… for another address)
// It needs Playwright (require('playwright')) with its Chromium. Under the demo's strict Content Security Policy: the
// preview centres and right-aligns the text in a block; Format → Align ▸ Centre wraps the selected paragraphs and
// Right changes the block's side; Tidy view's chips carry their sentence; Pages layout keeps the side (a centred
// paragraph on paper isn't justified or indented), with nothing refused by the policy.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8895/demo/editor/';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n     ')); }
}
async function open(browser, query) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE + query, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => { localStorage.clear(); return window.draftEditor.ready; });
  page.errors = errors;
  return { page, context };
}
const menu = (page, name) => page.locator('.di-menubar > .di-view > .di-menu-button', { hasText: name });
const TEXT = '# The Fen Road\n\n{align center}\nA module for four players\n\nby the Lantern Guild\n{align end}\n\nOrdinary words.\n\n{align right}\nPrinted in the marsh\n{align end}\n';

(async () => {
  const browser = await chromium.launch();

  await check('the preview: centred and right-aligned paragraphs, by class, under the policy', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    await page.evaluate(t => { window.draftEditor.text = t; }, TEXT);
    await page.waitForFunction(() => document.querySelectorAll('.di-article .di-align').length === 2);
    const got = await page.evaluate(() => [...document.querySelectorAll('.di-article p')].map(p => [p.textContent, getComputedStyle(p).textAlign]));
    assert.deepEqual(got, [['A module for four players', 'center'], ['by the Lantern Guild', 'center'], ['Ordinary words.', 'left'], ['Printed in the marsh', 'right']]);
    assert.equal(await page.evaluate(() => document.querySelectorAll('.di-article [style]').length), 0, 'no style attribute');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Format → Align ▸ Centre wraps the selected paragraphs; Right changes the block\'s side', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    await page.evaluate(() => { window.draftEditor.text = 'Before.\n\nTitle\nSubtitle\n\nAfter.'; });
    await page.evaluate(() => { const s = document.querySelector('.di-source'); s.focus(); s.setSelectionRange(11, 11); });
    await menu(page, 'Format').click();
    await page.getByRole('menuitem', { name: 'Align' }).press('ArrowRight');
    await page.getByRole('menuitem', { name: 'Centre' }).press('Enter');
    assert.equal(await page.evaluate(() => window.draftEditor.text), 'Before.\n\n{align center}\nTitle\nSubtitle\n{align end}\n\nAfter.');
    await page.evaluate(() => { const s = document.querySelector('.di-source'); s.focus(); s.setSelectionRange(26, 26); });
    await menu(page, 'Format').click();
    await page.getByRole('menuitem', { name: 'Align' }).press('ArrowRight');
    await page.getByRole('menuitem', { name: 'Right' }).press('Enter');
    assert.equal(await page.evaluate(() => window.draftEditor.text), 'Before.\n\n{align right}\nTitle\nSubtitle\n{align end}\n\nAfter.');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Tidy view: the two lines are chips, each with its sentence', async () => {
    const { page, context } = await open(browser, '?versions=off');
    await page.evaluate(t => { window.draftEditor.text = t; }, TEXT);
    await page.waitForFunction(() => document.querySelector('.di-tidy-host')?.shadowRoot?.querySelectorAll('.di-tidy-align').length === 2);
    const chips = await page.evaluate(() => [...document.querySelector('.di-tidy-host').shadowRoot.querySelectorAll('.di-tidy-align, .di-tidy-align-end')]
      .map(c => [c.dataset.words, c.getAttribute('aria-description')]));
    assert.deepEqual(chips, [['Align: centre', 'Centres the text down to its end line.'], ['End of align', 'Ends the centred text.'],
      ['Align: right', 'Sets the text flush right, down to its end line.'], ['End of align', 'Ends the right-aligned text.']]);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Pages layout: the side kept on paper (no justification, no first-line indent)', async () => {
    const { page, context } = await open(browser, '?sample=pages&versions=off');
    await page.waitForFunction(() => document.querySelector('.di-pages')?.shadowRoot?.querySelector('.di-sheet'), null, { timeout: 15000 });
    await page.evaluate(t => { window.draftEditor.text = t; }, TEXT);
    await page.waitForFunction(() => document.querySelector('.di-pages').shadowRoot.querySelectorAll('.di-sheet .di-align').length === 2, null, { timeout: 15000 });
    const got = await page.evaluate(() => [...document.querySelector('.di-pages').shadowRoot.querySelectorAll('.di-sheet-body p')]
      .map(p => [p.textContent, getComputedStyle(p).textAlign, getComputedStyle(p).textIndent]));
    assert.deepEqual(got.find(x => x[0] === 'by the Lantern Guild'), ['by the Lantern Guild', 'center', '0px']);
    assert.deepEqual(got.find(x => x[0] === 'Printed in the marsh').slice(0, 2), ['Printed in the marsh', 'right']);
    assert.equal(got.find(x => x[0] === 'Ordinary words.')[1], 'justify', 'other paragraphs as before');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await browser.close();
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})();
