// A browser check of Google Docs import, in headless Chromium (not part of `npm test`, which runs on Node alone).
// Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8870 &
//   node test/browser/gdocs-import.check.cjs       (DRAFT_URL=… for another address; SHOT=path.png for a screenshot)
// It needs Playwright (require('playwright')) with its Chromium. The made-up Google Docs export
// (test/fixtures/gdocs-adventure.docx, from tools/gdocs-fixture.js) through File → Import a file…: the suggested
// changes asked about first, then headings, a footnote chip, a figure, and a table in the text, and the import review
// with two box proposals and the file's comments listed; Make the box writes {box …}. Then the host's import source
// (File → Google Docs (sample)…), and pasting Google Docs' HTML (converted) and plain text (as it was). Nothing may be
// refused by the demo's Content Security Policy.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

const BASE = process.env.DRAFT_URL || 'http://localhost:8870/demo/editor/';
const FIXTURE = path.join(__dirname, '..', 'fixtures', 'gdocs-adventure.docx');
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 6).join('\n     ')); }
}
async function open(browser, query) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE + query, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  page.errors = errors;
  return { page, context };
}
const menu = (page, name) => page.locator('.di-menubar > .di-view > .di-menu-button', { hasText: name });
// The demo's pictures go to a host that isn't there, and Google's addresses aren't reachable: not this check's errors.
const real = errors => errors.filter(e => !/Failed to load resource|ERR_|net::|404/.test(e));

(async () => {
  const browser = await chromium.launch();

  await check('File → Import a file…: suggestions asked first, then headings, a footnote chip, a figure, a table, and the review with box proposals', async () => {
    const { page, context } = await open(browser, '?versions=off');
    await menu(page, 'File').click();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('menuitem', { name: 'Import a file…' }).click()]);
    await chooser.setFiles(FIXTURE);
    // The suggested changes: asked about before anything goes in.
    const ask = page.locator('dialog.di-suggest');
    await ask.waitFor({ state: 'visible' });
    assert.match(await ask.locator('h2').textContent(), /Suggested changes in gdocs-adventure\.docx/);
    assert.equal(await ask.locator('.di-suggest-list li').count(), 2);
    assert.match(await ask.textContent(), /replaces “shouts” with “whispers”/);
    await ask.getByRole('button', { name: 'Reject all' }).click();
    // The article has text: replace it.
    await page.locator('dialog.di-ask:not(.di-suggest)').getByRole('button', { name: 'Replace the article' }).click();
    const review = page.locator('dialog.di-cap-dialog');
    await review.waitFor({ state: 'visible' });
    assert.equal(await review.locator('h2').first().textContent(), 'Review the import');
    assert.equal(await review.locator('.di-review-box').count(), 2, 'a bordered paragraph and a one-cell table, proposed as boxes');
    assert.match(await review.locator('.di-review-notes').textContent(), /Comments \(2\)[\s\S]*Ada Quill on “copper bridge”[\s\S]*Bo Rivet: Copper: the map says so\./);
    assert.match(await review.locator('.di-review-notes').textContent(), /“Stat Block”/);
    if (process.env.SHOT) await review.screenshot({ path: process.env.SHOT });
    const text = await page.evaluate(() => window.draftEditor.text);
    assert.match(text, /^# The Beetle Crossing\n\n\*An adventure for three to five players\*\n\n# Introduction/);
    assert.match(text, /^## Supplies$/m);
    assert.match(text, /coins\.\[\^1\]/);
    assert.match(text, /^\{figure \S+gdocs-adventure-image1\.png \| alt:"A copper beetle on a bridge plank, drawn in ink"\}$/m);
    assert.match(text, /^\| Creature \| Count \| Notes \|$/m);
    assert.match(text, /^\{break section \| start:continuous \| columns:2\}$/m);
    assert.match(text, /The keeper shouts the password\./, 'rejected: the text as it was');
    assert.ok(!/\{comment/.test(text), 'no comment tags where the editor has no comments');
    // Make the box: the first proposal.
    await review.locator('.di-review-box').first().getByRole('button', { name: 'Make the box' }).click();
    await page.waitForFunction(() => /\{box \| title:"Before you start"/.test(window.draftEditor.text));
    const after = await page.evaluate(() => window.draftEditor.text);
    assert.match(after, /\{box \| title:"Before you start" \| border:medium \| colour:#783f04 \| fill:#fce5cd\}\nThe bell tolls beneath the black water\. Something answers\.\n\{box end\}/);
    assert.equal(await review.locator('.di-review-box').count(), 1, 'one box left to confirm');
    await review.getByRole('button', { name: 'Close' }).click();
    // Tidy view (on in the demo; its text is in a shadow root, which Playwright's CSS reaches): the footnote's chip.
    const chips = page.locator('.di-tidy-host .di-tidy-footnote');
    await chips.first().waitFor({ timeout: 5000 });
    // The preview: headings, the footnote, the figure, the table, and the box.
    await page.waitForFunction(() => document.querySelectorAll('.di-article h1').length >= 2);
    const shown = await page.evaluate(() => ({
      h1: [...document.querySelectorAll('.di-article h1')].map(h => h.textContent.trim()),
      table: !!document.querySelector('.di-article table'), figure: !!document.querySelector('.di-article figure img'),
      box: document.querySelector('.di-article .di-box')?.textContent || '', footnote: !!document.querySelector('.di-article .footnote, .di-article [id^="fn"]')
    }));
    assert.deepEqual(shown.h1.slice(0, 2), ['The Beetle Crossing', 'Introduction']);
    assert.ok(shown.table && shown.figure && shown.footnote, JSON.stringify(shown));
    assert.match(shown.box, /Before you start[\s\S]*The bell tolls/);
    const chipSays = await chips.first().evaluate(c => c.textContent + ' / ' + (c.getAttribute('title') || c.getAttribute('aria-label') || ''));
    assert.match(chipSays, /1|Footnote 1/, 'the footnote chip in Tidy view: ' + chipSays);
    assert.deepEqual(real(page.errors), []);
    await context.close();
  });

  await check('a host\'s source (File → Google Docs (sample)…) goes through the same import', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    await page.evaluate(() => { window.draftEditor.text = ''; });
    await menu(page, 'File').click();
    await page.getByRole('menuitem', { name: 'Google Docs (sample)…' }).click();
    await page.locator('dialog.di-suggest').getByRole('button', { name: 'Accept all' }).click();
    await page.locator('dialog.di-cap-dialog').waitFor({ state: 'visible' });
    const text = await page.evaluate(() => window.draftEditor.text);
    assert.match(text, /The keeper whispers the password twice\./, 'accepted');
    assert.match(await page.locator('.di-done[aria-label="Import result"]').textContent(), /The Beetle Crossing\.docx brought in/);
    assert.deepEqual(real(page.errors), []);
    await context.close();
  });

  await check('pasting from Google Docs gives Markdown; a plain paste stays plain', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    await page.evaluate(() => { window.draftEditor.text = 'Start.\n'; });
    const paste = (html, plain) => page.evaluate(([h, t]) => {
      const box = document.querySelector('.di-source');
      box.focus(); box.setSelectionRange(box.value.length, box.value.length);
      const dt = new DataTransfer();
      if (h) dt.setData('text/html', h);
      dt.setData('text/plain', t);
      box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, [html, plain]);
    const html = '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1a2b3c4d-7fff-0000"><h2 dir="ltr"><span style="font-weight:400">Supplies</span></h2>' +
      '<p dir="ltr"><span style="font-weight:700">Rope</span><span style="font-weight:400"> and a </span><a href="https://example.org/lamp"><span style="color:#1155cc;text-decoration:underline">lamp</span></a></p>' +
      '<ul><li aria-level="1" style="list-style-type:disc"><p role="presentation"><span>Chalk</span></p></li></ul></b>';
    await paste(html, 'Supplies\nRope and a lamp\nChalk');
    await page.locator('.di-paste-ask').waitFor({ state: 'visible' });
    assert.equal(await page.locator('.di-paste-ask button').first().textContent(), 'Formatted');
    assert.equal(await page.evaluate(() => window.draftEditor.text), 'Start.\n\n## Supplies\n\n**Rope** and a [lamp](https://example.org/lamp)\n\n- Chalk\n');
    await page.locator('.di-paste-ask').getByRole('button', { name: 'Text' }).click();
    assert.equal(await page.evaluate(() => window.draftEditor.text), 'Start.\nSupplies\nRope and a lamp\nChalk');
    await paste('<p>Some <b>bold</b> page</p>', ' Plain words.');
    await page.waitForTimeout(100);
    assert.ok(await page.locator('.di-paste-ask').isHidden(), 'HTML from elsewhere is not converted');
    assert.deepEqual(real(page.errors), []);
    await context.close();
  });

  await browser.close();
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
