// A browser check of aligned text ({align center} … {align end}; align.js), in headless Chromium (not part of
// `npm test`, which runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8895 &
//   node test/browser/align.check.cjs       (DRAFT_URL=… for another address)
// It needs Playwright (require('playwright')) with its Chromium. Under the demo's strict Content Security Policy: the
// preview centers and right-aligns the text in a block; Format → Align ▸ Center wraps the selected paragraphs and
// Right changes the block's side; one block switched center → right → left → none from the toolbar's Align button,
// from its chip in Tidy view, and from the context menu's Format ▸ Align ▸ (each time only the head word changes, and
// one Undo puts the block back); Tidy view's chips carry their sentence; Pages layout keeps the side (a centered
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

  await check('the preview: centered and right-aligned paragraphs, by class, under the policy', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    await page.evaluate(t => { window.draftEditor.text = t; }, TEXT);
    await page.waitForFunction(() => document.querySelectorAll('.di-article .di-align').length === 2);
    const got = await page.evaluate(() => [...document.querySelectorAll('.di-article p')].map(p => [p.textContent, getComputedStyle(p).textAlign]));
    assert.deepEqual(got, [['A module for four players', 'center'], ['by the Lantern Guild', 'center'], ['Ordinary words.', 'left'], ['Printed in the marsh', 'right']]);
    assert.equal(await page.evaluate(() => document.querySelectorAll('.di-article [style]').length), 0, 'no style attribute');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Format → Align ▸ Center wraps the selected paragraphs; Right changes the block\'s side', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    await page.evaluate(() => { window.draftEditor.text = 'Before.\n\nTitle\nSubtitle\n\nAfter.'; });
    await page.evaluate(() => { const s = document.querySelector('.di-source'); s.focus(); s.setSelectionRange(11, 11); });
    await menu(page, 'Format').click();
    await page.getByRole('menuitem', { name: 'Align' }).press('ArrowRight');
    assert.equal(await page.getByRole('menuitemradio', { name: 'No alignment' }).getAttribute('aria-checked'), 'true', 'no block yet: No alignment checked');
    await page.getByRole('menuitemradio', { name: 'Center' }).press('Enter');
    assert.equal(await page.evaluate(() => window.draftEditor.text), 'Before.\n\n{align center}\nTitle\nSubtitle\n{align end}\n\nAfter.');
    await page.evaluate(() => { const s = document.querySelector('.di-source'); s.focus(); s.setSelectionRange(26, 26); });
    await menu(page, 'Format').click();
    await page.getByRole('menuitem', { name: 'Align' }).press('ArrowRight');
    assert.equal(await page.getByRole('menuitemradio', { name: 'Center' }).getAttribute('aria-checked'), 'true', 'the current side checked');
    await page.getByRole('menuitemradio', { name: 'Right' }).press('Enter');
    assert.equal(await page.evaluate(() => window.draftEditor.text), 'Before.\n\n{align right}\nTitle\nSubtitle\n{align end}\n\nAfter.');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  // One block, switched center → right → left → none from each entry point. Only the head word changes; options and
  // comments stay; No alignment takes both lines away and keeps the text; one Undo puts the block back.
  const ONE = 'Before.\n\n{align center | comment:"title page"}\nTitle\nSubtitle\n{align end}\n\nAfter.';
  const as = side => ONE.replace('align center', 'align ' + side);
  const NONE = 'Before.\n\nTitle\nSubtitle\n\nAfter.';
  const textOf = page => page.evaluate(() => window.draftEditor.text);

  await check('the toolbar\'s Align button: one menu button showing the side; center → right → left → none; Undo restores', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    await page.evaluate(t => { window.draftEditor.text = t; }, ONE);
    const src = page.locator('.di-source');
    const put = async at => { await src.evaluate((s, n) => { s.focus(); s.setSelectionRange(n, n); s.dispatchEvent(new Event('select')); }, at); await page.waitForTimeout(200); };
    const button = page.getByRole('toolbar', { name: 'Formatting' }).locator('button.di-align-button');
    assert.equal(await page.getByRole('toolbar', { name: 'Formatting' }).locator('[data-cmd^="align-"]').count(), 0, 'no separate Left, Center, Right buttons');
    await put(ONE.indexOf('Subtitle'));
    assert.equal(await button.getAttribute('aria-label'), 'Align: center');
    assert.equal(await button.getAttribute('aria-haspopup'), 'menu');
    for (const [side, label, want] of [['right', 'Right', as('right')], ['left', 'Left', as('left')], [null, 'No alignment', NONE]]) {
      await button.click();
      assert.equal(await button.getAttribute('aria-expanded'), 'true');
      const menuEl = page.locator('.di-align-menu');
      assert.deepEqual(await menuEl.locator('[role=menuitemradio]').allTextContents(), ['Left', 'Center', 'Right', 'No alignment']);
      assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-checked')), 'true', 'focus on the current side');
      await menuEl.getByRole('menuitemradio', { name: label }).click();
      assert.equal(await textOf(page), want, `${label}: only the head word changes`);
      assert.equal(await page.evaluate(() => document.activeElement.classList.contains('di-align-button')), true, 'focus back on the button');
      await put(want.indexOf('Subtitle'));
      assert.equal(await button.getAttribute('aria-label'), `Align: ${side || 'none'}`);
    }
    // From the keyboard: Down opens it on the checked choice (No alignment), Up and Enter choose Right; Escape closes.
    await button.focus(); await button.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'No alignment');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.di-align-menu').count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains('di-align-button')), true);
    await src.evaluate(s => s.focus());
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
    assert.equal(await textOf(page), as('left'), 'one Undo puts the block back');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('the chip in Tidy view: a click opens the same choice; center → right → left → none', async () => {
    const { page, context } = await open(browser, '?versions=off');
    await page.evaluate(t => { window.draftEditor.text = t; }, ONE);
    const chip = () => page.locator('.di-tidy-align').first();
    await chip().waitFor();
    for (const [label, want] of [['Right', as('right')], ['Left', as('left')]]) {
      await chip().click();
      const menuEl = page.locator('.di-align-menu');
      await menuEl.waitFor();
      assert.deepEqual(await menuEl.locator('[role^=menuitem]').allTextContents(), ['Left', 'Center', 'Right', 'No alignment', 'Select the text inside']);
      await page.keyboard.press(label[0].toLowerCase() === 'r' ? 'r' : 'l');
      await page.keyboard.press('Enter');
      assert.equal(await textOf(page), want);
      await page.waitForTimeout(150);
    }
    // Select the text inside, still there.
    await chip().click();
    await page.locator('.di-align-menu').getByRole('menuitem', { name: 'Select the text inside' }).click();
    await page.keyboard.type('X');
    assert.equal(await textOf(page), as('left').replace('Title\nSubtitle', 'X'), 'the text inside was selected, and typing replaced it');
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
    assert.equal(await textOf(page), as('left'));
    await chip().click();
    await page.locator('.di-align-menu').getByRole('menuitemradio', { name: 'No alignment' }).click();
    assert.equal(await textOf(page), NONE);
    assert.equal(await page.locator('.di-tidy-align').count(), 0);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('the context menu inside a block: Format ▸ Align ▸ with the side checked, and No alignment; center → right → left → none', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    await page.evaluate(t => { window.draftEditor.text = t; }, ONE);
    const src = page.locator('.di-source');
    for (const [now, label, want] of [['Center', 'Right', as('right')], ['Right', 'Left', as('left')], ['Left', 'No alignment', NONE]]) {
      await src.evaluate((s, n) => { s.focus(); s.setSelectionRange(n, n); }, (await textOf(page)).indexOf('Subtitle') + 2);
      await page.keyboard.press('Shift+F10');
      const ctx = page.locator('.di-context-menu');
      await ctx.getByRole('menuitem', { name: 'Format' }).press('ArrowRight');
      await ctx.getByRole('menuitem', { name: 'Align' }).press('ArrowRight');
      const radios = ctx.locator('[data-ctx^="align-"]');
      assert.deepEqual(await radios.allTextContents(), ['Left', 'Center', 'Right', 'No alignment']);
      assert.deepEqual(await radios.evaluateAll(l => l.filter(b => b.getAttribute('aria-checked') === 'true').map(b => b.textContent)), [now]);
      await ctx.getByRole('menuitemradio', { name: label }).click();
      assert.equal(await textOf(page), want);
    }
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Tidy view: the two lines are chips, each with its sentence', async () => {
    const { page, context } = await open(browser, '?versions=off');
    await page.evaluate(t => { window.draftEditor.text = t; }, TEXT);
    await page.waitForFunction(() => document.querySelector('.di-tidy-host')?.shadowRoot?.querySelectorAll('.di-tidy-align').length === 2);
    const chips = await page.evaluate(() => [...document.querySelector('.di-tidy-host').shadowRoot.querySelectorAll('.di-tidy-align, .di-tidy-align-end')]
      .map(c => [c.dataset.words, c.getAttribute('aria-description')]));
    assert.deepEqual(chips, [['Align: center', 'Centers the text down to its end line.'], ['End of align', 'Ends the centered text.'],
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
