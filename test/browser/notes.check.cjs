// A browser check of the notes editor (demo/notes/: issues #201 and #202), in headless Chromium (not part of `npm test`, which
// runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8939 &
//   node test/browser/notes.check.cjs            (DRAFT_URL=… for another address)
// It needs Playwright (require('playwright')) with its Chromium. With citations and figures off by the options alone,
// the preview and its accessible tree have no citation setup note, and the status line keeps the word count without
// citation or figure counts; with them on, both counts and the note come back. With `textLabel: 'Notes'`, the editing
// control is named "Notes" in the plain text box and in Tidy view, and keeps it when Tidy is turned off and on; the
// badge and the preview keep their own names.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8939/demo/notes/';
let failed = 0;
async function check(name, fn) {
  try { await fn(); console.log('ok   ' + name); }
  catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n     ')); }
}
async function open(browser, query) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(BASE + query, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  await page.waitForTimeout(300);
  page.errors = errors;
  return page;
}
const status = page => page.evaluate(() => [...document.querySelectorAll('#editor span')].find(s => !s.children.length && /\bwords?\b/.test(s.textContent))?.textContent);

(async () => {
  const browser = await chromium.launch();

  await check('citations and figures off: no setup note in the preview or its accessible tree, words only', async () => {
    const page = await open(browser, '');
    assert.equal(await status(page), '2 words');
    assert.equal(await page.locator('.di-note').isVisible(), false);
    const tree = await page.locator('.di-read').ariaSnapshot();
    assert.ok(!/citation/i.test(tree), tree);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  await check('citations and figures on: their counts and the setup note are there', async () => {
    const page = await open(browser, '?blocks=on');
    assert.match(await status(page), /^\d+ words · 1 citation · 0 figures$/);
    assert.equal(await page.locator('.di-note').isVisible(), true);
    await page.close();
  });

  await check('the plain text box is named by textLabel, apart from the badge and the preview', async () => {
    const page = await open(browser, '');
    assert.equal(await page.locator('textarea.di-source').getAttribute('aria-label'), 'Notes');
    await page.getByRole('textbox', { name: 'Notes', exact: true }).focus();
    assert.equal(await page.evaluate(() => document.activeElement.matches('textarea.di-source')), true);
    assert.equal(await page.locator('.di-article').getAttribute('aria-label'), 'Preview');
    await page.close();
  });

  await check('Tidy view: the editing control is named by textLabel, and keeps it when Tidy is turned off and on', async () => {
    const page = await open(browser, '?tidy=on');
    const name = () => page.locator('.cm-content').getAttribute('aria-label');
    assert.equal(await name(), 'Notes');
    for (const _ of [1, 2]) {
      await page.locator('.di-menubar > .di-view > .di-menu-button', { hasText: 'View' }).click();
      await page.getByRole('menuitemcheckbox', { name: /Tidy/ }).click();
      assert.equal(await name(), 'Notes');
    }
    assert.equal(await page.getByRole('textbox', { name: 'Notes', exact: true }).count(), 1);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  await check('without textLabel the default name stays', async () => {
    const page = await browser.newPage();
    await page.goto(BASE.replace(/demo\/notes\/$/, 'test/browser/host.html'));
    const label = await page.evaluate(async () => {
      const { mountEditor } = await import('/src/editor/editor.js');
      const host = document.createElement('div'); host.style.height = '500px'; document.body.append(host);
      const ed = mountEditor(host, { text: 'An article.', bodyOnly: true, storageKey: null }); await ed.ready;
      return host.querySelector('.di-source').getAttribute('aria-label');
    });
    assert.equal(label, 'The article, in Markdown');
    await page.close();
  });

  await browser.close();
  process.exit(failed ? 1 : 0);
})();
