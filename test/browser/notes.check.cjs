// A browser check of the notes editor (demo/notes/: issue #201), in headless Chromium (not part of `npm test`, which
// runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8939 &
//   node test/browser/notes.check.cjs            (DRAFT_URL=… for another address)
// It needs Playwright (require('playwright')) with its Chromium. With citations and figures off by the options alone,
// the preview and its accessible tree have no citation setup note, and the status line keeps the word count without
// citation or figure counts; with them on, both counts and the note come back.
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

  await browser.close();
  process.exit(failed ? 1 : 0);
})();
