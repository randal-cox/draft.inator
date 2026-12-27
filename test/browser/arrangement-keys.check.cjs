// A browser check of the arrangement keys, in headless Chromium (not part of `npm test`, which runs on Node alone).
// Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8871 &
//   node test/browser/arrangement-keys.check.cjs       (DRAFT_URL=… for another address)
// It needs Playwright (require('playwright')) with its Chromium. Ctrl+\ toggles Write only and the two panes, and
// Ctrl+Alt+1 to 4 choose an arrangement (⌘ and ⌥⌘ on a Mac; headless Chromium on Linux is "elsewhere"), in Tidy view
// and in the plain text box; the choice is remembered and announced; View → Arrangement shows the keys; `layouts` and
// `layoutKeys: false` are kept to (Randal, 25 Dec 2026).
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8871/demo/editor/';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n     ')); }
}
async function open(browser, query, { clear = true } = {}) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE + query, { waitUntil: 'networkidle' });
  if (clear) { await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle' }); }
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  page.errors = errors;
  return { page, context };
}
const layout = page => page.evaluate(() => document.querySelector('.di-editor').dataset.layout);
// The live region is cleared and refilled 30 ms later (announce): wait for the words wanted.
const said = (page, want) => page.waitForFunction(w => document.querySelector('.di-status [role=status]').textContent === w, want, { timeout: 2000 }).then(() => want);
const focusText = page => page.evaluate(() => (document.querySelector('.di-tidy-host')?.shadowRoot.querySelector('.cm-content') || document.querySelector('.di-source')).focus());
async function press(page, key, want) {
  await page.keyboard.press(key);
  assert.equal(await layout(page), want, `${key} → ${want}`);
}

(async () => {
  const browser = await chromium.launch();
  for (const query of ['', '?tidy=off']) {
    const where = query ? 'the plain text box' : 'Tidy view';
    await check(`${where}: Ctrl+\\ toggles Write only and back; Ctrl+Alt+1–4 choose; remembered and announced`, async () => {
      const { page, context } = await open(browser, query);
      await focusText(page);
      const before = await page.evaluate(() => window.draftEditor.text);
      assert.equal(await layout(page), 'split');
      await press(page, 'Control+Backslash', 'write');
      assert.equal(await said(page, 'Write only.'), 'Write only.');
      await press(page, 'Control+Backslash', 'split');
      await press(page, 'Control+Alt+Digit2', 'stacked');
      assert.equal(await said(page, 'Stacked.'), 'Stacked.');
      await press(page, 'Control+Backslash', 'write');
      await press(page, 'Control+Backslash', 'stacked');   // back to Stacked, the two panes it came from
      await press(page, 'Control+Alt+Digit4', 'preview');
      await press(page, 'Control+Backslash', 'write');
      await press(page, 'Control+Backslash', 'stacked');
      await press(page, 'Control+Alt+Digit3', 'write');
      await press(page, 'Control+Alt+Digit1', 'split');
      await press(page, 'Control+Alt+Digit3', 'write');
      assert.equal(await page.evaluate(() => window.draftEditor.text), before, 'nothing typed into the text');
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForFunction(() => window.draftEditor);
      assert.equal(await layout(page), 'write', 'remembered');
      assert.deepEqual(page.errors, []);
      await context.close();
    });
  }
  await check('View → Arrangement shows each key, and the toggle with its key', async () => {
    const { page, context } = await open(browser, '');
    const rows = await page.evaluate(() => [...document.querySelectorAll('.di-submenu[aria-label=Arrangement] [role^=menuitem]')]
      .map(b => [b.textContent.replace(/\s+/g, ' ').trim(), b.querySelector('kbd.di-key')?.textContent]));
    assert.deepEqual(rows, [['Side by sideCtrl+Alt+1', 'Ctrl+Alt+1'], ['StackedCtrl+Alt+2', 'Ctrl+Alt+2'], ['Write onlyCtrl+Alt+3', 'Ctrl+Alt+3'],
      ['Preview onlyCtrl+Alt+4', 'Ctrl+Alt+4'], ['Show or hide the previewCtrl+\\', 'Ctrl+\\']]);
    await page.locator('.di-menubar .di-menu-button', { hasText: 'View' }).click();
    await page.locator('.di-has-sub', { hasText: 'Arrangement' }).hover();   // hovering opens it (a click would close it again)
    await page.locator('[data-cmd=layout-toggle]').click();
    assert.equal(await layout(page), 'write', 'the toggle from the menu');
    await context.close();
  });
  await check('with nothing focused (one editor on the page) the keys still work; in a modal dialog they do not', async () => {
    const { page, context } = await open(browser, '');
    await page.evaluate(() => document.activeElement?.blur());
    await press(page, 'Control+Backslash', 'write');
    await focusText(page);
    await page.keyboard.press('Control+f');   // Find is a window, not modal: the keys still work there
    await press(page, 'Control+Backslash', 'split');
    await page.keyboard.press('Escape');
    await page.locator('.di-menubar .di-menu-button', { hasText: 'File' }).click();
    await page.locator('[data-cmd=settings]').click();
    await page.waitForSelector('dialog[open]');
    await press(page, 'Control+Backslash', 'split');
    await context.close();
  });
  await check('layouts limited (split, write): keys for the others do nothing, the toggle stays between the two', async () => {
    const { page, context } = await open(browser, '?layouts=split,write');
    await focusText(page);
    await press(page, 'Control+Alt+Digit2', 'split');
    await press(page, 'Control+Alt+Digit4', 'split');
    await press(page, 'Control+Backslash', 'write');
    await press(page, 'Control+Backslash', 'split');
    await press(page, 'Control+Alt+Digit3', 'write');
    await context.close();
  });
  await check('layouts limited (stacked, preview): the toggle is Preview only and Stacked', async () => {
    const { page, context } = await open(browser, '?layouts=stacked,preview');
    await focusText(page);
    assert.equal(await layout(page), 'stacked');
    await press(page, 'Control+Backslash', 'preview');
    await press(page, 'Control+Backslash', 'stacked');
    await press(page, 'Control+Alt+Digit1', 'stacked');
    await context.close();
  });
  await check('layoutKeys: false leaves the keys alone, and the menu shows none', async () => {
    const { page, context } = await open(browser, '?layoutkeys=off');
    await focusText(page);
    await press(page, 'Control+Backslash', 'split');
    await press(page, 'Control+Alt+Digit3', 'split');
    assert.equal(await page.locator('.di-submenu[aria-label=Arrangement] kbd').count(), 0);
    await context.close();
  });
  await browser.close();
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} ok, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
