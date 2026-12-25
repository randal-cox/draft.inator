// A browser check of Pages layout (src/editor/paginate.js, pages.js), in headless Chromium (not part of `npm test`,
// which runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8861 &
//   node test/browser/pages.check.cjs       (DRAFT_URL=… for another address)
// It needs Playwright (require('playwright')) with its Chromium; with pdftotext (poppler) it also reads the PDF of
// what File → Print prints.
//
// ?sample=pages opens in Pages layout (the demo passes pageView: { default: 'pages' }), A5, with the site's headers and
// footers ("Page {page} of {pages}") and two sections that set a header of their own with {header right} blocks.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const BASE = process.env.DRAFT_URL || 'http://localhost:8861/demo/editor/';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n     ')); }
}
async function open(browser, query = '?sample=pages') {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: 'en-GB' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' || /Content Security Policy/.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE + query, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => { localStorage.clear(); return window.draftEditor.ready; });
  page.errors = errors;
  return { page, context };
}
// The pages as drawn: each sheet's six slots, by place.
const sheets = page => page.evaluate(() => [...document.querySelector('.di-pages').shadowRoot.querySelectorAll('.di-sheets .di-sheet')].map(s => {
  const slot = p => s.querySelector(`[data-slot="${p}"]`).textContent;
  const body = s.querySelector('.di-sheet-body');
  return { label: s.getAttribute('aria-label'), hl: slot('header.left'), hr: slot('header.right'), fl: slot('footer.left'), fc: slot('footer.center'),
    text: body.textContent, over: body.scrollHeight - body.clientHeight, columns: body.querySelectorAll('.di-columns').length };
}));
const waitPages = (page, restarted = false) => page.waitForFunction(want => {
  const r = document.querySelector('.di-pages')?.shadowRoot, s = r && [...r.querySelectorAll('.di-sheets .di-sheet')];
  if (!s || !s.length) return false;
  return !want || s.some((x, i) => i > 0 && x.querySelector('[data-slot="footer.center"]').textContent.startsWith('Page 1 of'));
}, restarted, { timeout: 15000 });

(async () => {
  const browser = await chromium.launch();

  await check('Pages layout: N pages, "Page 1 of N" at the foot, the site\'s header from page 2, each section\'s own header', async () => {
    const { page, context } = await open(browser);
    await waitPages(page);
    const s = await sheets(page), n = s.length;
    assert.ok(n >= 4, `several A5 pages: ${n}`);
    assert.equal(s[0].fc, `Page 1 of ${n}`);
    assert.equal(s[n - 1].fc, `Page ${n} of ${n}`);
    assert.equal(s[0].hl, '', 'no header on the first page (the built-in first_page: no_header)');
    assert.equal(s[1].hl, 'Hollowmere Review', 'the site\'s header (documentDefaults) from page 2');
    assert.equal(s[1].hr, 'How the town crossed its river', '{section}: the first section\'s title');
    assert.ok(s.some(x => x.hr === 'Part two: Keeping them standing'), 'section 2\'s own {header right} block');
    assert.ok(s.some(x => x.hr === 'Part three: Appendix: the survey form' && x.fl === 'Hollowmere · appendix'), 'section 3\'s header and footer blocks');
    assert.equal(s.filter(x => x.fl).length, s.filter(x => x.hr.startsWith('Part three')).length, 'a section\'s footer block holds where its header does');
    // Section 3 is continuous, in two columns: it starts part way down a page that keeps section 2's header (Word's
    // rule), and its own header starts on the next page; its columns go on across the page break, nothing cut off.
    const starts = s.findIndex(x => /Appendix: the survey form/.test(x.text));
    assert.equal(s[starts].hr, 'Part two: Keeping them standing', 'the page a continuous section starts on keeps its header');
    assert.equal(s[starts + 1].hr, 'Part three: Appendix: the survey form', 'the next page has the section\'s own');
    assert.ok(s[starts].columns && s[starts + 1].columns, 'two-column parts on both pages');
    assert.deepEqual(s.map(x => x.over <= 1), s.map(() => true), 'nothing runs past a page\'s margin');
    assert.match(await page.locator('.di-pages-count').textContent(), new RegExp(`^${n} pages · A5 · 3 sections$`));
    assert.equal(s[0].label, `Page 1 of ${n}`, 'each page is named for a screen reader');
    assert.deepEqual(page.errors, [], 'no errors, nothing refused by the CSP');
    await context.close();
  });

  await check('Web layout: the header and footer blocks never show in the text; View → Layout switches back', async () => {
    const { page, context } = await open(browser);
    await waitPages(page);
    await page.getByRole('menuitem', { name: 'View' }).click();
    await page.getByRole('menuitem', { name: 'Layout' }).press('ArrowRight');
    await page.getByRole('menuitemradio', { name: /^Web/ }).press('Enter');
    await page.waitForFunction(() => !document.querySelector('.di-read article.di-article').hidden);
    const text = await page.locator('.di-read article.di-article').innerText();
    assert.match(text, /Keeping them standing/);
    assert.doesNotMatch(text, /Part two|Hollowmere · appendix|\{header/, 'blocks are never part of the text');
    assert.ok(await page.locator('.di-pages').isHidden());
    assert.match(await page.locator('.di-status').innerText(), /\b1,\d{3} words\b/);
    assert.equal(await page.evaluate(() => window.draftEditor.pageView), 'web');
    await page.evaluate(() => { window.draftEditor.pageView = 'pages'; });
    await waitPages(page);
    await context.close();
  });

  await check('Restarting page numbers at each section (Document settings, Page numbers): section 2 starts at Page 1 again', async () => {
    const { page, context } = await open(browser);
    await waitPages(page);
    const before = await sheets(page);
    await page.click('.di-pages-bar button');
    const dialog = page.locator('.di-doc-dialog[open]');
    await dialog.waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.labels?.[0]?.textContent), 'Upper left', 'the button opens the slots');
    await dialog.getByText('Page numbers', { exact: true }).click();
    await dialog.getByRole('checkbox', { name: /Restart page numbers/ }).check();
    await dialog.getByRole('button', { name: 'Apply' }).click();
    await waitPages(page, true);
    const s = await sheets(page);
    const firstOf2 = s.findIndex(x => x.hr.startsWith('Part two'));
    assert.equal(s[firstOf2].fc, `Page 1 of ${s.length}`, 'restarted');
    assert.equal(s[firstOf2 + 1].fc, `Page 2 of ${s.length}`);
    assert.equal(s.length, before.length);
    await context.close();
  });

  await check('A header clicked in Pages opens Document settings at that slot; a token goes in at the cursor', async () => {
    const { page, context } = await open(browser);
    await waitPages(page);
    await page.locator('.di-pages').evaluate(h => h.shadowRoot.querySelectorAll('.di-sheet')[1].querySelector('[data-slot="header.right"]').click());
    await page.locator('.di-doc-dialog[open]').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.labels?.[0]?.textContent), 'Upper right');
    await page.locator('.di-doc-dialog [data-path="page.footer.left"] input').click();
    await page.keyboard.type('Draft ');
    await page.getByRole('button', { name: 'Insert {date}, date' }).click();
    assert.match(await page.locator('.di-doc-dialog [data-path="page.footer.left"] input').inputValue(), /^Draft \{date\}$/);
    assert.match(await page.locator('.di-page-thumb').getAttribute('aria-label'), /Lower left: “Draft \d{1,2} \w+ 20\d\d”/, 'the little page shows it filled in');
    await page.keyboard.press('Escape');
    await context.close();
  });

  await check('Print in Pages layout prints the drawn pages, one sheet a page, under the CSP', async () => {
    const { page, context } = await open(browser);
    await waitPages(page);
    const n = (await sheets(page)).length;
    await page.evaluate(() => {
      window.__printed = null;
      new MutationObserver(ms => { for (const m of ms) for (const node of m.addedNodes) {
        if (!node.classList?.contains('di-print-frame')) continue;
        node.contentWindow.print = () => { const d = node.contentDocument;
          window.__printed = { sheets: d.querySelectorAll('.di-sheet').length, adopted: d.adoptedStyleSheets.length, styles: d.querySelectorAll('style').length, html: d.documentElement.outerHTML,
            css: [...d.adoptedStyleSheets[0].cssRules].map(r => r.cssText).join('\n') }; };
      } }).observe(document.body, { childList: true, subtree: true });
    });
    await page.locator('.di-write').click({ position: { x: 200, y: 200 } });
    await page.keyboard.press('ControlOrMeta+p');
    await page.waitForFunction(() => window.__printed, null, { timeout: 10000 });
    const p = await page.evaluate(() => window.__printed);
    assert.equal(p.sheets, n);
    assert.equal(p.adopted, 1);
    assert.equal(p.styles, 0);
    // The same document as a PDF: one PDF page a sheet, the footers on them.
    const paper = await context.newPage();
    await paper.setContent(p.html.replace('</head>', `<style>${p.css}</style></head>`), { waitUntil: 'load' });
    const file = path.join(os.tmpdir(), `draft-pages-${process.pid}.pdf`);
    await paper.pdf({ path: file, preferCSSPageSize: true });
    const pdfPages = (fs.readFileSync(file, 'latin1').match(/\/Type\s*\/Page(?!s)/g) || []).length;
    assert.equal(pdfPages, n, `one PDF page a sheet (${pdfPages} of ${n})`);
    try {
      const text = execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' });
      assert.match(text, new RegExp(`Page 1 of ${n}`));
      assert.match(text, /Part two: Keeping them standing/);
    } catch (e) { if (e.code !== 'ENOENT') throw e; console.log('     (no pdftotext: the PDF\'s text not read)'); }
    fs.unlinkSync(file);
    await context.close();
  });

  await check('Tidy view: a block\'s two lines are chips, the text between stays plain', async () => {
    const { page, context } = await open(browser);
    await waitPages(page);
    await page.locator('.di-write').click({ position: { x: 200, y: 200 } });
    await page.keyboard.press('ControlOrMeta+End');   // the lines drawn are the ones in view: section 3's blocks, near the end
    for (let i = 0; i < 3 && !(await page.locator('.di-tidy-host >> .cm-line', { hasText: 'Part three: {section}' }).count()); i++) { await page.keyboard.press('PageUp'); await page.waitForTimeout(200); }
    await page.waitForTimeout(300);
    await page.locator('.di-tidy-host >> .di-tidy-slot-end').first().waitFor();
    const words = sel => page.locator('.di-tidy-host >> ' + sel).evaluateAll(cs => cs.map(c => c.dataset.words || c.textContent));
    const chips = [...await words('.di-tidy-slot'), ...await words('.di-tidy-slot-end')];
    assert.ok(chips.includes('Header, right') && chips.includes('End of header') && chips.includes('Footer, left'), JSON.stringify(chips));
    assert.equal(await page.locator('.di-tidy-host >> .cm-line', { hasText: 'Part three: {section}' }).count(), 1, 'the slot\'s text is a plain line');
    await context.close();
  });

  await browser.close();
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
