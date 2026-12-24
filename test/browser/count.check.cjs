// A browser check of Tools → Count… and the text pane's focus ring, in headless Chromium (not part of `npm test`,
// which runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8810 &
//   node test/browser/count.check.cjs            (DRAFT_URL=… for another address; SHOTS=<folder> for pictures)
// It needs Playwright (require('playwright')) with its Chromium. It checks the Count dialog: its name and the menu's
// icon, its icons (aria-hidden, every row named in text), and column headers only with a selection. The text pane's
// focus ring (no flash after Start again or opening Tools) is test/browser/focus-ring.check.cjs.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8810/demo/editor/';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n     ')); }
}
async function open(browser, query, { dark = false, scale = 1 } = {}) {
  const context = await browser.newContext({ colorScheme: dark ? 'dark' : 'light', viewport: { width: 1400, height: 900 }, deviceScaleFactor: scale });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE + query, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  page.errors = errors;
  return { page, context };
}
const menu = (page, name) => page.locator('.di-menubar > .di-view > .di-menu-button', { hasText: name });

(async () => {
  const browser = await chromium.launch();

  await check('Tools → Count…: its name and icon, no header row for the whole text alone, icons hidden from a screen reader', async () => {
    const { page, context } = await open(browser, '');
    await menu(page, 'Tools').click();
    const item = page.getByRole('menuitem', { name: 'Count…' });
    assert.equal(await item.count(), 1);
    assert.equal(await item.locator('svg.di-icon[aria-hidden=true]').count(), 1, 'Count… has its icon');
    await item.click();
    const dialog = page.locator('dialog.di-wc-dialog');
    await dialog.waitFor({ state: 'visible' });
    assert.equal(await dialog.locator('h2').innerText(), 'Count');
    assert.equal(await dialog.getAttribute('aria-labelledby'), await dialog.locator('h2').getAttribute('id'));
    assert.equal(await dialog.locator('.di-wc-summary thead, .di-wc-things thead').count(), 0, 'no header row without a selection');
    const rows = dialog.locator('.di-wc-summary tbody th[scope=row], .di-wc-things tbody th[scope=row]');
    assert.equal(await rows.count(), 10);
    assert.equal(await rows.locator('svg[aria-hidden=true]').count(), 10, 'an icon on every row, aria-hidden');
    assert.deepEqual((await rows.allInnerTexts()).map(t => t.trim()),
      ['Words', 'Characters (with spaces)', 'Characters (no spaces)', 'Paragraphs', 'Figures', 'Tables', 'Equations', 'Citations', 'Footnotes', 'Cross-references']);
    // Each row's accessible name is its text alone.
    const snap = await dialog.locator('.di-wc-things').ariaSnapshot();
    assert.match(snap, /rowheader "Figures"/);
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Close');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('with a selection: "Whole text" and "Selection" as column headers, styled apart from the numbers', async () => {
    const { page, context } = await open(browser, '');
    await page.evaluate(() => { const t = window.draftEditor.text; const at = t.indexOf('mask'); window.draftEditor.select?.(at, at + 200); });
    const selected = await page.evaluate(() => !!window.draftEditor.wordCount({ selection: true }).selection);
    if (!selected) {   // no select() in the API: select in the pane itself
      await page.locator('.di-write').click({ position: { x: 200, y: 200 } });
      await page.keyboard.press('Shift+ArrowDown'); await page.keyboard.press('Shift+ArrowDown');
    }
    await menu(page, 'Tools').click();
    await page.getByRole('menuitem', { name: 'Count…' }).click();
    const dialog = page.locator('dialog.di-wc-dialog');
    await dialog.waitFor({ state: 'visible' });
    const heads = dialog.locator('.di-wc-summary thead th[scope=col]');
    assert.deepEqual(await heads.allInnerTexts(), ['WHOLE TEXT', 'SELECTION'].map(t => t), 'shown in small capitals');
    assert.deepEqual(await heads.evaluateAll(h => h.map(x => x.textContent)), ['Whole text', 'Selection'], 'read as written');
    const look = await heads.first().evaluate(h => { const s = getComputedStyle(h); return { tt: s.textTransform, border: s.borderBottomWidth }; });
    assert.deepEqual(look, { tt: 'uppercase', border: '2px' });
    await page.keyboard.press('Escape');
    await context.close();
  });

  // Pictures for a person to look at (light and dark, at twice the pixels), in the folder given, if any.
  if (process.env.SHOTS) for (const dark of [false, true]) for (const sel of [false, true]) {
    const { page, context } = await open(browser, '', { dark, scale: 2 });
    if (sel) {
      await page.locator('.di-write').click({ position: { x: 200, y: 200 } });
      for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowDown');
    }
    await menu(page, 'Tools').click();
    await page.getByRole('menuitem', { name: 'Count…' }).click();
    const dialog = page.locator('dialog.di-wc-dialog');
    await dialog.waitFor({ state: 'visible' });
    await dialog.screenshot({ path: `${process.env.SHOTS}/count-dialog-${dark ? 'dark' : 'light'}${sel ? '-selection' : ''}.png` });
    if (!sel) {   // the Tools menu, with its icon
      await page.keyboard.press('Escape');
      await page.mouse.click(700, 890);
      await menu(page, 'Tools').click();
      await page.locator('.di-menu:not([hidden])').screenshot({ path: `${process.env.SHOTS}/count-dialog-menu-${dark ? 'dark' : 'light'}.png` });
    }
    await context.close();
  }

  await browser.close();
  const failed = results.filter(r => r[0] !== 'ok').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
