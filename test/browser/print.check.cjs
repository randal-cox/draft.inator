// A browser check of printing (src/editor/print.js), in headless Chromium (not part of `npm test`, which runs on Node
// alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8823 &
//   node test/browser/print.check.cjs       (DRAFT_URL=… for another address; PDF_OUT=file.pdf keeps the PDF)
// It needs Playwright (require('playwright')) with its Chromium, and pdftotext (poppler) for the PDF's text; without
// pdftotext the text checks read the paper document instead, and say so.
//
// ⌘P in the editor prints the paper document from a frame of its own (stylesheet adopted under the demo's strict CSP,
// no markers, no buttons, light in dark mode); and the same document, made into a PDF by headless Chrome, has the
// expected pages, its figure and table captions, its equation numbers, and the references after the page break.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const BASE = process.env.DRAFT_URL || 'http://localhost:8823/demo/editor/';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n     ')); }
}
async function open(browser, { colorScheme = 'light' } = {}) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, colorScheme, locale: 'en-US' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  page.errors = errors;
  return { page, context };
}
// Catch the print frame as it's made, and replace its print() (headless Chromium has no print dialog) with a look
// at what would print.
const watchPrint = page => page.evaluate(() => {
  window.__printed = null;
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) {
    if (!n.classList?.contains('di-print-frame')) continue;
    n.contentWindow.print = () => {
      const d = n.contentDocument, a = d.querySelector('article'), cs = getComputedStyle(a);
      window.__printed = { sheets: d.adoptedStyleSheets.length, styles: d.querySelectorAll('style, link[rel=stylesheet]').length,
        font: cs.fontFamily, colour: cs.color, background: getComputedStyle(d.body).backgroundColor, scheme: cs.colorScheme,
        markers: d.querySelectorAll('.di-break span, [role=separator]').length, breaks: d.querySelectorAll('.di-break-page').length,
        breakAfter: d.querySelector('.di-break-page') && getComputedStyle(d.querySelector('.di-break-page')).breakAfter,
        buttons: d.querySelectorAll('button, [role=button], citation-inspector').length,
        backrefs: [...d.querySelectorAll('.footnote-backref, .citation-note-actions')].filter(x => getComputedStyle(x).display !== 'none').length,
        text: a.textContent };
    };
  } }).observe(document.body, { childList: true, subtree: true });
});
const pdftotext = (file, page) => {
  try { return execFileSync('pdftotext', [...(page ? ['-f', String(page), '-l', String(page)] : []), '-layout', file, '-'], { encoding: 'utf8' }); }
  catch (e) { if (e.code === 'ENOENT') return null; throw e; }
};

(async () => {
  const browser = await chromium.launch();

  await check('⌘P in the editor prints the paper document from its own frame: styled under the CSP, no markers, no buttons', async () => {
    const { page, context } = await open(browser);
    await watchPrint(page);
    await page.locator('.di-write').click({ position: { x: 200, y: 200 } });
    await page.keyboard.press('ControlOrMeta+p');
    await page.waitForFunction(() => window.__printed, null, { timeout: 8000 });
    const p = await page.evaluate(() => window.__printed);
    assert.equal(p.sheets, 1, 'the print stylesheet is adopted');
    assert.equal(p.styles, 0, 'nothing inline for the CSP to block');
    assert.match(p.font, /Iowan Old Style|Charter|serif/, 'a serif text face');
    assert.equal(p.markers, 0, 'no break markers');
    assert.equal(p.breaks, 1, 'the page break is still there');
    assert.equal(p.breakAfter, 'page', 'and breaks the page');
    assert.equal(p.buttons, 0, 'no buttons, citation panels, or chips');
    assert.equal(p.backrefs, 0, 'no back-links or note actions');
    assert.match(p.text, /Figure 1\. A red mask/);
    assert.doesNotMatch(p.text, /Page break/);
    // The editor's own page is untouched: nothing of the paper stylesheet reached it.
    assert.equal(await page.evaluate(() => document.adoptedStyleSheets.length), 0);
    assert.deepEqual(page.errors, [], 'no errors (a CSP refusal would be one)');
    await context.close();
  });

  await check('File → Print… does the same; in dark mode the paper stays black on white', async () => {
    const { page, context } = await open(browser, { colorScheme: 'dark' });
    await watchPrint(page);
    await page.locator('.di-menubar > .di-view > .di-menu-button', { hasText: 'File' }).click();
    await page.locator('[data-cmd=print]').click();
    await page.waitForFunction(() => window.__printed, null, { timeout: 8000 });
    const p = await page.evaluate(() => window.__printed);
    assert.equal(p.colour, 'rgb(0, 0, 0)');
    assert.equal(p.background, 'rgb(255, 255, 255)');
    assert.match(p.scheme, /light/);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('the sample article as a PDF: its pages, captions, equation numbers, and references after the page break', async () => {
    const { page, context } = await open(browser, { colorScheme: 'dark' });
    const html = await page.evaluate(() => window.draftEditor.printHTML());
    const paper = await context.newPage();
    await paper.emulateMedia({ colorScheme: 'dark' });
    await paper.setContent(html, { waitUntil: 'load' });
    const file = process.env.PDF_OUT || path.join(os.tmpdir(), `draft-print-${process.pid}.pdf`);
    await paper.pdf({ path: file, preferCSSPageSize: true });
    const bytes = fs.readFileSync(file, 'latin1');
    const pages = (bytes.match(/\/Type\s*\/Page(?!s)/g) || []).length;
    assert.ok(pages >= 2 && pages <= 4, `2 to 4 pages (the sample has a page break before its references): ${pages}`);
    assert.match(bytes, /\/MediaBox\s*\[\s*0 0 612 792\s*\]/, 'US Letter, from the en-US locale');
    const text = pdftotext(file);
    if (text === null) console.log('     (no pdftotext: checking the paper document\'s text instead of the PDF\'s)');
    const all = text ?? await paper.evaluate(() => document.body.innerText);
    for (const want of [/Figure 1\.\s+A red mask/, /Figure 2\.\s+A blue mask/, /Table 1\.\s+Masks seen in three rites/, /Table 2\.\s+Who spoke/,
      /Counts are made up/, /\(1\)/, /\(2\)/, /Eq\. 1/, /Notes/, /Bell, Catherine\. 1992/]) assert.match(all, want);
    assert.doesNotMatch(all, /Page break|Inspect citation|↩/);
    if (text !== null) {
      const last = pdftotext(file, pages);
      assert.match(last, /Bell, Catherine/, 'the references are on the last page');
      assert.doesNotMatch(last, /Try it/, 'after the page break, nothing of the body');
      assert.match(pdftotext(file, 2), /Masks in ritual/, 'the running head from page 2');
      assert.match(pdftotext(file, 1), /\n\s*1\s*\n?\s*$/, 'a page number in the footer');
    }
    if (!process.env.PDF_OUT) fs.unlinkSync(file);
    await context.close();
  });

  await browser.close();
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
