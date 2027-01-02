// A browser check of Pages layout (src/editor/paginate.js, pages.js), in headless Chromium, or
// WebKit with BROWSER=webkit, which writes no PDF to count (not part of `npm test`,
// which runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8861 &
//   node test/browser/pages.check.cjs       (DRAFT_URL=… for another address)
// It needs Playwright (require('playwright')) with its Chromium; with pdftotext (poppler) it also reads the PDF of
// what File → Print prints.
//
// ?sample=pages opens in Pages layout (the demo passes pageView: { default: 'pages' }), A5, with the site's headers and
// footers ("Page {page} of {pages}", the same on the first page), a masthead block at the upper left (a synthetic mark,
// "Example Press", and a line under it), and two sections that set a header of their own with {header right} blocks,
// the first with no header on its first page ({break section | first_page:no_header}), the last setting it back.
// ?sample=columns opens a note whose two-column section holds a box too tall for its first column.
// SHOTS=dir saves paged-brand.png (a page with the masthead) and page-grid-expanded.png (a slot opened out) there.
const playwright = require('playwright');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const BASE = process.env.DRAFT_URL || 'http://localhost:8861/demo/editor/';
const SHOTS = process.env.SHOTS || '', KIND = process.env.BROWSER || 'chromium';
const BRAND = 'Example Press Notes from the river towns';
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

// Safari's note about the paper (A5 and custom sizes here), which Chromium never shows.
const pastNote = async page => { if (KIND === 'webkit') await page.locator('dialog.di-print-paper .di-print-go').click(); };

(async () => {
  const browser = await playwright[KIND].launch();

  await check('Pages layout: N pages, "Page 1 of N" at the foot, the site\'s header from page 2, each section\'s own header', async () => {
    const { page, context } = await open(browser);
    await waitPages(page);
    const s = await sheets(page), n = s.length;
    assert.ok(n >= 4, `several A5 pages: ${n}`);
    assert.equal(s[0].fc, `Page 1 of ${n}`);
    assert.equal(s[n - 1].fc, `Page ${n} of ${n}`);
    assert.equal(s[0].hl, BRAND, 'the masthead on the first page too (the site\'s first_page: same)');
    assert.equal(s[1].hl, BRAND, 'the masthead block, before the first section break, holds in every section');
    assert.equal(s[1].hr, 'How the town crossed its river', '{section}: the first section\'s title');
    // Section 2's break says first_page:no_header: its first page has no header, its footer stays; later pages do.
    const two = s.findIndex(x => /Keeping them standing/.test(x.text));
    assert.deepEqual([s[two].hl, s[two].hr], ['', ''], 'no header on section 2\'s first page');
    assert.equal(s[two].fc, `Page ${two + 1} of ${n}`, 'its footer stays');
    assert.equal(s[two + 1].hr, 'Part two: Keeping them standing');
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
    assert.doesNotMatch(text, /Part two|Hollowmere · appendix|\{header|Notes from the river towns|first_page/, 'blocks are never part of the text');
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
    await page.click('.di-preview-bar [data-cmd="page-settings"]');
    const dialog = page.locator('.di-doc-dialog[open]');
    await dialog.waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.labels?.[0]?.textContent), 'Paper size', 'the button opens the Page tab');
    await dialog.getByText('Page numbers', { exact: true }).click();
    await dialog.getByRole('checkbox', { name: /Restart page numbers/ }).check();
    await dialog.getByRole('button', { name: 'Apply' }).click();
    await waitPages(page, true);
    const s = await sheets(page);
    const firstOf2 = s.findIndex(x => /Keeping them standing/.test(x.text));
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
    await page.locator('.di-doc-dialog .di-mini-slot[data-slot="footer.left"]').click();
    await page.keyboard.type('Draft ');
    await page.getByRole('button', { name: 'Insert {date}, date' }).click();
    assert.match(await page.locator('.di-doc-dialog [data-path="page.footer.left"] input').inputValue(), /^Draft \{date\}$/);
    assert.match(await page.locator('.di-mini-slot[data-slot="footer.left"]').getAttribute('aria-label'), /Lower left: “Draft \d{1,2} \w+ 20\d\d”/, 'the little page shows it filled in');
    await page.keyboard.press('Escape');
    await context.close();
  });

  await check('A masthead block: the icon on the left, vertically centered, as tall as the title and the line under it; an SVG under the CSP', async () => {
    const { page, context } = await open(browser);
    await waitPages(page);
    await page.waitForFunction(() => { const i = document.querySelector('.di-pages').shadowRoot.querySelector('.di-sheet .di-brand-icon'); return i && i.complete && i.naturalWidth > 0; });
    const m = await page.locator('.di-pages').evaluate(h => {
      const s = h.shadowRoot.querySelectorAll('.di-sheet')[1], box = x => x.getBoundingClientRect();
      const icon = s.querySelector('.di-brand-icon'), text = s.querySelector('.di-brand-text'), title = s.querySelector('.di-brand-title'), sub = s.querySelector('.di-brand-sub');
      const i = box(icon), t = box(text);
      return { i: { top: i.top, h: i.height, right: i.right, w: i.width }, t: { top: t.top, h: t.height, left: t.left }, src: icon.getAttribute('src'),
        titleSize: parseFloat(getComputedStyle(title).fontSize), subSize: parseFloat(getComputedStyle(sub).fontSize), alt: icon.alt, title: title.textContent, sub: sub.textContent };
    });
    assert.ok(Math.abs(m.i.h - m.t.h) <= Math.max(1.5, m.t.h * 0.05), `icon ${m.i.h}px tall, text block ${m.t.h}px`);
    assert.ok(Math.abs((m.i.top + m.i.h / 2) - (m.t.top + m.t.h / 2)) <= 1, 'centered on the text block');
    assert.ok(m.i.right <= m.t.left, 'the icon on the left');
    assert.ok(m.titleSize > m.subSize * 1.5, `the title large (${m.titleSize}px), the line under it small (${m.subSize}px)`);
    assert.deepEqual([m.alt, m.title, m.sub], ['Example Press', 'Example Press', 'Notes from the river towns']);
    assert.match(m.src, /^http:\/\/[^/]+\/demo\/editor\/example-press-mark\.svg$/, 'the image by an absolute address (for the print frame)');
    assert.deepEqual(page.errors, [], 'no errors, nothing refused by the CSP (img-src)');
    if (SHOTS) {
      await page.setViewportSize({ width: 1400, height: 1300 });
      await page.locator('.di-pages').evaluate(h => h.shadowRoot.querySelectorAll('.di-sheet')[1].scrollIntoView({ block: 'start' }));
      await page.waitForTimeout(300);
      const sheet = await page.locator('.di-pages').evaluateHandle(h => h.shadowRoot.querySelectorAll('.di-sheet')[1]);
      await sheet.asElement().screenshot({ path: path.join(SHOTS, 'paged-brand.png') });
    }
    await context.close();
  });

  await check('Page tab: six places on a small page; choosing one reveals its editor (text, tokens, how it reads), the place highlighted', async () => {
    const { page, context } = await open(browser);
    await waitPages(page);
    await page.click('.di-preview-bar [data-cmd="page-settings"]');
    const dialog = page.locator('.di-doc-dialog[open]');
    await dialog.waitFor();
    assert.equal(await dialog.getByRole('tab', { name: 'Page' }).getAttribute('aria-selected'), 'true', 'opens on the Page tab');
    const mini = dialog.locator('.di-mini-page');
    assert.equal(await mini.locator('.di-mini-slot').count(), 6);
    assert.match(await mini.locator('[data-slot="header.right"]').getAttribute('aria-label'), /^Upper right: “How the town crossed its river”$/, 'a hint of what each says');
    assert.equal(await mini.locator('[aria-pressed="true"]').count(), 0, 'Page… opens at the paper: no place chosen yet');
    await mini.locator('[data-slot="footer.center"]').click();
    assert.equal(await mini.locator('[data-slot="footer.center"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await mini.locator('[aria-pressed="true"]').count(), 1);
    const editor = dialog.locator('.di-slot-editor');
    assert.equal(await editor.getByRole('heading').textContent(), 'Lower center footer');
    const input = dialog.locator('[data-path="page.footer.center"] input');
    assert.ok(await input.isVisible() && !(await dialog.locator('[data-path="page.header.left"] input').isVisible()), 'only the chosen slot\'s text shows');
    assert.equal(await page.evaluate(() => document.activeElement.labels?.[0]?.textContent), 'Lower center', 'its text focused');
    const w = await input.evaluate(n => n.getBoundingClientRect().width), m = await mini.evaluate(n => n.getBoundingClientRect().width);
    assert.ok(w > m * 1.2, `room to work: the text ${Math.round(w)}px wide, beside a ${Math.round(m)}px page`);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Page {page} · ');
    await editor.getByRole('button', { name: 'Insert {title}, title' }).click();
    assert.equal(await input.inputValue(), 'Page {page} · {title}');
    assert.match(await editor.locator('.di-slot-reads').textContent(), /^On page 2 it reads: “Page 2 · The bridges of Hollowmere”\.$/, 'how it reads, live');
    assert.match(await mini.locator('[data-slot="footer.center"]').textContent(), /Page 2 · The bridges/, 'and on the small page');
    assert.match(await editor.locator('.di-slot-section').textContent(), /uses this setting/);
    if (SHOTS) await dialog.screenshot({ path: path.join(SHOTS, 'page-grid-expanded.png') });
    // Section first pages, beside the first page's.
    assert.equal(await dialog.getByRole('group', { name: 'Section first pages' }).count(), 1);
    assert.deepEqual(page.errors, []);
    await page.keyboard.press('Escape');
    await context.close();
  });

  await check('Margins on the small page: drawn to scale; a margin clicked reveals four sides with units, or one for all; the page follows live', async () => {
    const { page, context } = await open(browser);
    await waitPages(page);
    await page.click('.di-preview-bar [data-cmd="page-settings"]');
    const dialog = page.locator('.di-doc-dialog[open]');
    await dialog.waitFor();
    const mini = dialog.locator('.di-mini-page');
    const inset = () => mini.evaluate(m => { const p = m.getBoundingClientRect(), b = m.querySelector('.di-mini-body').getBoundingClientRect();
      return { top: (b.top - p.top) / p.height, left: (b.left - p.left) / p.width, ratio: p.width / p.height }; });
    const a = await inset();
    assert.ok(Math.abs(a.ratio - 148 / 210) < 0.01, `A5's shape: ${a.ratio}`);
    assert.ok(Math.abs(a.top - 22 / 210) < 0.01, `the site's 22 mm top margin, to scale: ${a.top}`);
    assert.ok(Math.abs(a.left - 18 / 148) < 0.01, `A5's own 18 mm at the side: ${a.left}`);
    // All four margin controls show, each with its arrow, and can be reached and named; the help beside the page is short.
    const controls = await mini.locator('.di-mini-margin').evaluateAll(bs => bs.map(b => {
      const r = b.getBoundingClientRect(), a = b.querySelector('.di-mini-arrow'), cs = a && getComputedStyle(a);
      return { side: b.dataset.side, w: r.width, h: r.height, arrow: a?.textContent, shown: !!a && cs.visibility === 'visible' && Number(cs.opacity) > 0.5,
        label: b.getAttribute('aria-label'), tab: b.tabIndex };
    }));
    assert.deepEqual(controls.map(c => c.side).sort(), ['bottom', 'left', 'right', 'top']);
    for (const c of controls) {
      assert.ok(c.w >= 12 && c.h >= 12 && c.shown, `the ${c.side} margin control is visible: ${JSON.stringify(c)}`);
      assert.equal(c.arrow, c.side === 'left' || c.side === 'right' ? '↔' : '↕', `the ${c.side} margin's arrow`);
      assert.match(c.label, new RegExp(`^${c.side[0].toUpperCase()}${c.side.slice(1)} margin: \\d`), 'named with its value');
      assert.equal(c.tab, 0, `the ${c.side} margin control is in the tab order`);
    }
    for (const side of ['top', 'right', 'bottom', 'left']) {
      await mini.locator(`.di-mini-margin-${side}`).focus();
      assert.match(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), new RegExp(`^${side[0].toUpperCase()}${side.slice(1)} margin`));
    }
    assert.match(await mini.getAttribute('aria-label'), /^Headers, footers, and margins, as on page 2 of \d+, in “/, 'which page is said, not shown');
    assert.doesNotMatch(await dialog.locator('.di-page-slots').innerText(), /Choose a place|Page 2 of \d+, in/);
    if (SHOTS) await mini.screenshot({ path: path.join(SHOTS, 'page-tab-mini.png') });
    assert.equal(await dialog.locator('.di-margin-editor').isVisible(), false, 'closed until a margin is chosen');
    await mini.locator('.di-mini-margin-left').click();
    const editor = dialog.locator('.di-margin-editor');
    assert.ok(await editor.isVisible());
    assert.equal(await dialog.locator('.di-slot-editor:not(.di-margin-editor)').isVisible(), false, 'in the place the slot editor uses');
    assert.equal(await dialog.getByRole('checkbox', { name: 'Same on all sides' }).isChecked(), false, 'the sides differ (22 mm at the top)');
    assert.equal(await dialog.locator('[data-path="page.margin.left"] input').getAttribute('placeholder'), 'Paper’s own: 18mm');
    assert.equal(await page.evaluate(() => document.activeElement.labels?.[0]?.textContent), 'Left margin');
    await page.keyboard.type('30mm');
    assert.ok(Math.abs((await inset()).left - 30 / 148) < 0.01, 'the small page follows as it is typed');
    await dialog.getByRole('checkbox', { name: 'Same on all sides' }).check();
    assert.equal(await dialog.locator('[data-path="page.margin.right"]').isVisible(), false, 'one field for all sides');
    await dialog.locator('[data-path="page.margin.top"] input').fill('25mm');
    for (const side of ['right', 'bottom', 'left']) assert.equal(await dialog.locator(`[data-path="page.margin.${side}"] input`).inputValue(), '25mm');
    const b = await inset();
    assert.ok(Math.abs(b.top - 25 / 210) < 0.01 && Math.abs(b.left - 25 / 148) < 0.01, 'all four sides at 25 mm');
    if (SHOTS) await dialog.screenshot({ path: path.join(SHOTS, 'page-margins.png') });
    await dialog.getByRole('button', { name: 'Apply' }).click();
    await page.waitForFunction(() => { const s = document.querySelector('.di-pages').shadowRoot.querySelector('.di-sheet'), b = s?.querySelector('.di-sheet-body');
      return b && Math.abs((b.getBoundingClientRect().left - s.getBoundingClientRect().left) / s.getBoundingClientRect().width - 25 / 148) < 0.01; }, null, { timeout: 15000 });
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Edit for this section in the text: goes to the section\'s own block, or writes one from the setting', async () => {
    const { page, context } = await open(browser);
    await waitPages(page);
    // A header clicked on a page of section 2 (its header right is a block): the note says so, and the button selects it.
    await page.locator('.di-pages').evaluate(h => { const s = [...h.shadowRoot.querySelectorAll('.di-sheet')].find(x => x.querySelector('[data-slot="header.right"]').textContent.startsWith('Part two')); s.querySelector('[data-slot="header.right"]').click(); });
    const dialog = page.locator('.di-doc-dialog[open]');
    await dialog.waitFor();
    assert.match(await dialog.locator('.di-slot-section').textContent(), /^In “Keeping them standing”, a block in the text sets this place: “Part two: \{section\}”/);
    await dialog.getByRole('button', { name: 'Edit for this section in the text' }).click();
    await dialog.waitFor({ state: 'detached' });
    const sel = () => page.evaluate(() => { const t = window.draftEditor.text, v = document.querySelector('.di-tidy-host')?.tidyView; const r = v ? v.state.selection.main : null; return r ? v.state.doc.sliceString(r.from, r.to) : ''; });
    assert.equal(await sel(), 'Part two: {section}', 'the block\'s text selected');
    // Lower right in section 2 has no block: one is written at the section's start, holding the setting's text.
    await page.locator('.di-pages').evaluate(h => { const s = [...h.shadowRoot.querySelectorAll('.di-sheet')].find(x => x.querySelector('[data-slot="header.right"]').textContent.startsWith('Part two')); s.querySelector('[data-slot="footer.right"]').click(); });
    await dialog.waitFor();
    await dialog.locator('[data-path="page.footer.right"] input').fill('Draft');
    await dialog.getByRole('button', { name: 'Edit for this section in the text' }).click();
    await dialog.waitFor({ state: 'detached' });
    const text = await page.evaluate(() => window.draftEditor.text);
    assert.match(text, /\{break section \| first_page:no_header\}\n\n\{footer right\}\nDraft\n\{footer end\}\n\n\{header right\}/, 'at the section\'s start');
    assert.equal(await sel(), 'Draft', 'its text selected, to change');
    assert.equal(await page.evaluate(() => window.draftEditor.documentSettings.page.footer.right), 'Draft', 'the change made in the dialog was kept (applied)');
    await context.close();
  });

  await check('Insert → Header or footer → Upper right writes a block at the cursor, the cursor on its empty line', async () => {
    const { page, context } = await open(browser);
    await waitPages(page);
    await page.evaluate(() => { window.draftEditor.text = '# T\n\nOne.\n'; });
    await page.locator('.di-write').click({ position: { x: 200, y: 200 } });
    await page.keyboard.press('ControlOrMeta+End');
    await page.getByRole('menuitem', { name: 'Insert' }).click();
    await page.getByRole('menuitem', { name: 'Header or footer' }).press('ArrowRight');
    await page.getByRole('menuitem', { name: 'Upper right' }).press('Enter');
    await page.keyboard.type('Running head');
    assert.match(await page.evaluate(() => window.draftEditor.text), /One\.\n\n\{header right\}\nRunning head\n\{header end\}\n/);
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
    await pastNote(page);
    await page.waitForFunction(() => window.__printed, null, { timeout: 10000 });
    const p = await page.evaluate(() => window.__printed);
    assert.equal(p.sheets, n);
    assert.equal(p.adopted, 1);
    assert.equal(p.styles, 0);
    // The same document as a PDF: one PDF page a sheet, the footers on them.
    if (KIND !== 'chromium') { await context.close(); return; }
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
    // The lines drawn are the ones in view: section 3's blocks, near the end. Scrolled to by CodeMirror's own view.
    await page.evaluate(() => {
      const view = document.querySelector('.di-tidy-host').tidyView, at = view.state.doc.toString().indexOf('Part three: {section}');
      view.dispatch({ selection: { anchor: at }, scrollIntoView: true });
    });
    await page.waitForTimeout(400);
    await page.locator('.di-tidy-host >> .di-tidy-slot-end').first().waitFor();
    const words = sel => page.locator('.di-tidy-host >> ' + sel).evaluateAll(cs => cs.map(c => c.dataset.words || c.textContent));
    const chips = [...await words('.di-tidy-slot'), ...await words('.di-tidy-slot-end')];
    assert.ok(chips.includes('Header, right') && chips.includes('End of header') && chips.includes('Footer, left'), JSON.stringify(chips));
    assert.equal(await page.locator('.di-tidy-host >> .cm-line', { hasText: 'Part three: {section}' }).count(), 1, 'the slot\'s text is a plain line');
    await context.close();
  });

  await check('Columns (?sample=columns): a box that doesn\'t fit goes on in the next column, then the next page; the cursor is followed to its part', async () => {
    const { page, context } = await open(browser, '?sample=columns&tidy=off&paper=a5');
    await waitPages(page);
    const boxes = await page.evaluate(() => [...document.querySelector('.di-pages').shadowRoot.querySelectorAll('.di-sheet')].map(s => {
      const body = s.querySelector('.di-sheet-body'), b = body.getBoundingClientRect(), mid = b.left + b.width / 2;
      return [...body.querySelectorAll('.di-box')].map(x => ({ cols: [...x.getClientRects()].map(r => (r.left < mid ? 1 : 2)), over: body.scrollHeight - body.clientHeight }));
    }));
    assert.deepEqual(boxes[0].map(b => b.cols), [[1, 2]], 'page 1: the box starts in the first column and goes on in the second: ' + JSON.stringify(boxes));
    assert.equal(boxes[1].length, 1, 'and only then on page 2');
    assert.ok(boxes.flat().every(b => b.over <= 1), 'nothing runs over a page');
    // The cursor in the box's third paragraph, which goes on to page 2: the part there is marked, one mark at a time.
    const marked = async phrase => page.evaluate(async phrase => {
      const ta = document.querySelector('textarea.di-source'), at = ta.value.indexOf(phrase) + phrase.length;
      ta.focus(); ta.setSelectionRange(at, at);
      ta.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise(r => setTimeout(r, 400));
      return [...document.querySelector('.di-pages').shadowRoot.querySelectorAll('.di-here')].map(h => ({ page: h.closest('.di-sheet').dataset.page, text: h.textContent.trim().slice(0, 30) }));
    }, phrase);
    assert.deepEqual((await marked('The ferry at Hollowmere')).map(m => m.page), ['1']);
    const late = await marked('these he never charged');
    assert.equal(late.length, 1, 'one mark at a time');
    assert.equal(late[0].page, '2', 'the part on page 2: ' + JSON.stringify(late));
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('{heading}: each page says the first heading that starts on it, or the one still running; deeper ones don’t count; print too', async () => {
    const { page, context } = await open(browser), W = n => 'The ferry crossed at dawn and came back with salt. '.repeat(n);
    try {
      await page.evaluate(t => { window.draftEditor.pageView = 'pages'; window.draftEditor.text = t; },
        `{header left}\n{heading}\n{header end}\n\n# Crossings\n\n${W(8)}\n\n## The ferry\n\n${W(70)}\n\n### Salt\n\n${W(4)}\n\n## The *river*\n\n${W(3)}\n\n## The bell\n\n${W(60)}\n`);
      await page.waitForTimeout(2200);
      const r = await page.evaluate(() => [...document.querySelector('.di-pages').shadowRoot.querySelectorAll('.di-sheets .di-sheet')].map(s => [s.querySelector('.di-sheet-head .di-slot-left').textContent, [...s.querySelectorAll('.di-sheet-body :is(h1, h2)')].map(h => h.textContent.trim())]));
      let held = '';
      for (const [said, on] of r) { assert.equal(said, on[0] ?? held, JSON.stringify(r)); held = on.at(-1) ?? held; }
      // The settings box says what page 2 really shows.
      await page.evaluate(() => { window.draftEditor.text = window.draftEditor.text.replace(/^\{header left\}[\s\S]*?\{header end\}\n\n/, ''); window.draftEditor.openDocumentSettings(); });
      await page.waitForTimeout(1500);
      const d = page.locator('dialog.di-doc-dialog'); await d.getByRole('tab', { name: 'Page' }).click(); await d.getByRole('button', { name: /^Upper left/ }).click();
      await d.locator('.di-slot-input').filter({ visible: true }).fill('{heading}');
      const second = await page.evaluate(() => { const on = [...document.querySelector('.di-pages').shadowRoot.querySelectorAll('.di-sheets .di-sheet')].map(s => [...s.querySelectorAll('.di-sheet-body :is(h1, h2)')].map(h => h.textContent.trim())); return on[1][0] ?? on[0].at(-1); });
      assert.match(await d.textContent(), new RegExp(`On page 2 it reads: “${second}”`));
      assert.ok(r.length > 3 && r.some(([s, on]) => s === 'The ferry' && !on.length) && r.some(([s, on]) => s === 'The bell' && !on.length), JSON.stringify(r));
    } finally { await context.close(); }
  });
  await check('Landscape on upright paper: each sheet turned to fill it, straight on landscape paper and where the browser takes the size; Safari says what it can’t choose', async () => {
    const { page, context } = await open(browser);
    await waitPages(page);
    const print = () => page.evaluate(() => new Promise(done => {
      new MutationObserver((l, o) => { for (const m of l) for (const n of m.addedNodes) {
        if (n.classList?.contains('di-print-paper')) { o.disconnect(); const said = n.textContent, go = n.querySelector('.di-print-go'); watch(said); setTimeout(() => go.click(), 50); return; }
        if (n.classList?.contains('di-print-frame')) { o.disconnect(); watch('', n); return; } } }).observe(document.querySelector('.di-pages').closest('.di-editor'), { childList: true, subtree: true });
      function watch(said, frame) {
        const take = n => { n.contentWindow.print = () => { const d = n.contentDocument; done({ said, html: d.querySelector('.di-sheets')?.outerHTML || '', css: [...d.adoptedStyleSheets[0].cssRules].map(r => r.cssText).join('\n') }); }; };
        if (frame) take(frame); else new MutationObserver((l, o) => { for (const m of l) for (const n of m.addedNodes) if (n.classList?.contains('di-print-frame')) { o.disconnect(); take(n); } }).observe(document.body, { childList: true, subtree: true });
      }
      document.querySelector('.di-menubar [data-cmd="print"]').click();
    }));
    const paper = async (size, landscape) => {
      await page.evaluate(() => window.draftEditor.openDocumentSettings()); const d = page.locator('.di-doc-dialog[open]'); await d.getByRole('tab', { name: 'Page' }).click();
      await d.locator('[data-path="page.size"] select').selectOption(size); await d.getByRole('radio', { name: landscape ? 'Landscape' : 'Portrait', exact: true }).check();
      await d.getByRole('button', { name: 'Apply' }).click(); await page.waitForTimeout(1200); await waitPages(page);
    };
    await paper('a4', true);
    const r = await print();
    assert.equal(r.said, '', 'the everyday paper (A4 here), turned by itself: nothing to say');
    // The print frame's own page, as wide as WebKit makes it on each paper.
    const sheet = await (await browser.newContext()).newPage(); await sheet.emulateMedia({ media: 'print' });
    const at = async width => { await sheet.setViewportSize({ width, height: 800 }); return sheet.evaluate(() => [...document.querySelectorAll('.di-sheets > .di-sheet')].slice(0, 2).map(s => { const b = s.getBoundingClientRect(), t = s.querySelector('.di-sheet-head').getBoundingClientRect(); return { w: Math.round(b.width / 9.6), h: Math.round(b.height / 9.6), fills: Math.abs(b.left) < 5, headRight: t.left > b.left + b.width / 2, turned: getComputedStyle(s).transform !== 'none' }; })); };
    await sheet.setContent(`<!DOCTYPE html><html><head><style>${r.css}</style></head><body>${r.html}</body></html>`);
    for (const width of [744, 699, 794]) for (const s of await at(width)) assert.deepEqual(s, { w: 82, h: 116, fills: true, headRight: true, turned: true }, `upright A4, ${width} px wide`);
    for (const width of [1052, 1007, 1123]) for (const s of await at(width)) assert.deepEqual([s.turned, s.w, s.h], [false, 117, 83], `A4 lying, ${width} px wide`);
    // Upright pages have no such rule at all.
    await paper('a4', false); assert.ok(!/rotate\(90deg\)/.test((await print()).css));
    // Another paper, and Landscape from Web: said before printing, in WebKit alone, and once.
    await paper('a5', true); const a5 = await print();
    assert.match(a5.said, KIND === 'webkit' ? /^Choose A5 paper in the print window/ : /^$/); assert.equal((await print()).said, '', 'once');
    assert.deepEqual(page.errors, []);
    await context.close();
    // From Web: WebKit prints the drawn pages, turned and whole; Chromium the flowing text, on paper it is told of.
    const web = await open(browser, '?sample=comments&versions=off');
    await web.page.evaluate(() => { const e = window.draftEditor; e.pageView = 'web'; e.text = '# A long walk\n\n' + 'The path went on over the hill and down again to the water.\n\n'.repeat(90) + 'The very end.\n'; e.openDocumentSettings(); });
    const d = web.page.locator('.di-doc-dialog[open]'); await d.getByRole('tab', { name: 'Page' }).click(); await d.getByRole('radio', { name: 'Landscape', exact: true }).check(); await d.locator('button[type=submit]').click();
    await web.page.evaluate(() => { new MutationObserver(l => { for (const m of l) for (const n of m.addedNodes) if (n.classList?.contains('di-print-frame')) n.contentWindow.print = () => { const c = n.contentDocument; window.__p = { sheets: c.querySelectorAll('.di-sheet').length, end: /The very end/.test(c.body.textContent), turns: [...c.adoptedStyleSheets[0].cssRules].some(r => /rotate\(90deg\)/.test(r.cssText)) }; }; }).observe(document.body, { childList: true, subtree: true }); });
    await web.page.waitForTimeout(700);
    await web.page.evaluate(() => document.querySelector('.di-menubar [data-cmd="print"]').click());
    await web.page.waitForFunction(() => window.__p, null, { timeout: 8000 });
    const p = await web.page.evaluate(() => window.__p);
    assert.ok(p.end, 'the whole article'); assert.deepEqual([p.sheets > 1, p.turns], KIND === 'webkit' ? [true, true] : [false, false]);
    assert.equal(await web.page.locator('dialog.di-print-paper').count(), 0, 'nothing to say');
    // A site that prints no drawn pages: the words flow, so Safari's writer is asked for Landscape. Cancel prints nothing.
    if (KIND === 'webkit') {
      await web.page.evaluate(async () => {
        const { mountEditor } = await import(new URL('../../src/editor/editor.js', location.href)); document.body.replaceChildren();
        window.__p = null; await mountEditor(document.body.appendChild(document.createElement('div')), { text: 'A short synthetic page.\n', document: { page: { orientation: 'landscape' } }, storageKey: null, versions: false, file: { print: { pages: false } } }).ready;
        document.querySelector('.di-menubar [data-cmd="print"]').click();
      });
      const note = web.page.locator('dialog.di-print-paper'); await note.waitFor({ timeout: 8000 });
      assert.equal(await note.locator('h2').textContent(), 'Choose Landscape in the print window');
      await note.getByRole('button', { name: 'Cancel' }).click(); await web.page.waitForTimeout(400); assert.equal(await web.page.evaluate(() => window.__p), null);
      await web.page.evaluate(() => document.querySelector('.di-menubar [data-cmd="print"]').click()); await note.getByRole('button', { name: 'Print…' }).click();
      await web.page.waitForFunction(() => window.__p, null, { timeout: 8000 });
    }
    await web.context.close();
  });

  await check('Landscape and a custom paper: chosen in the Page tab; the small page, the pages, and print follow; a size no page can be is said', async () => {
    const { page, context } = await open(browser);
    await waitPages(page);
    await page.locator('.di-pages').evaluate(h => h.shadowRoot.querySelectorAll('.di-sheet')[1].querySelector('[data-slot="header.right"]').click());
    const dialog = page.locator('.di-doc-dialog[open]');
    await dialog.waitFor();
    const mini = dialog.locator('.di-mini-page'), ratio = () => mini.evaluate(m => { const r = m.getBoundingClientRect(); return r.width / r.height; });
    const near = async (want, said) => { const r = await ratio(); assert.ok(Math.abs(r - want) < 0.02, `${said}: ${r}, not ${want}`); };
    const size = dialog.locator('[data-path="page.size"] select'), field = side => dialog.locator(`[data-path="page.${side}"] input`);
    const way = name => dialog.getByRole('radio', { name, exact: true });
    const box = () => mini.evaluate(m => [m.offsetWidth, m.offsetHeight]), upright = await box();
    assert.ok(await way('Portrait').isChecked());
    assert.equal(await field('width').isVisible(), false, 'a width and a height only for Custom');
    await way('Landscape').check();
    await near(210 / 148, 'A5 on its side');
    const lying = await box();
    assert.ok(Math.abs(lying[0] - upright[1]) <= 1 && Math.abs(lying[1] - upright[0]) <= 1, `one scale: portrait ${upright}, landscape ${lying}`);
    await page.setViewportSize({ width: 380, height: 800 });
    const fits = await mini.evaluate(m => { const a = m.getBoundingClientRect(), d = m.closest('dialog').getBoundingClientRect(); return [a.left >= d.left, a.right <= d.right, a.width > 150]; });
    assert.deepEqual(fits, [true, true, true], 'in a narrow dialog');
    if (SHOTS) await dialog.screenshot({ path: path.join(SHOTS, `page-narrow-${KIND}.png`) });
    await page.setViewportSize({ width: 1400, height: 900 });
    // Custom starts from the page as it is, then takes what is typed; a page wider than tall is landscape.
    await size.selectOption('custom');
    assert.deepEqual([await field('width').inputValue(), await field('height').inputValue()], ['210mm', '148mm']);
    await field('width').fill('11 in');
    await field('height').fill('13in');
    await near(11 / 13, '11 × 13 in');
    assert.ok(await way('Portrait').isChecked(), 'taller than wide: portrait');
    await field('width').fill('900in');
    assert.match(await dialog.locator('[data-path="page.width"] .di-doc-note').textContent(), /^From 2in .*10 meters/);
    assert.equal(await field('width').getAttribute('aria-invalid'), 'true');
    await near(11 / 13, 'the last good size is kept');
    await field('width').fill('11in');
    assert.equal(await dialog.locator('[data-path="page.width"] .di-doc-note').isVisible(), false);
    // A number alone takes the writer's own unit (Randal, 2 Jan 2027), said while typing and written on leaving the box.
    const inches = await page.evaluate(() => /-(US|LR)$/i.test(navigator.language)), h = inches ? ['13', '13in'] : ['330', '330mm'];
    await field('height').fill(h[0]); assert.equal(await field('height').inputValue(), h[0], 'not while typing');
    assert.match(await dialog.locator('[data-path="page.height"] .di-doc-unit').textContent(), new RegExp(`^Read as ${h[1]}\\.$`));
    await near(11 / (inches ? 13 : 330 / 25.4), 'read at once');
    await field('width').focus(); assert.equal(await field('height').inputValue(), h[1]); await field('height').fill('13in');
    await way('Landscape').check();
    assert.deepEqual([await field('width').inputValue(), await field('height').inputValue()], ['13in', '11in'], 'turned: the fields say the page as it lies');
    await near(13 / 11, '13 × 11 in');
    if (SHOTS) await dialog.screenshot({ path: path.join(SHOTS, 'page-custom.png') });
    await dialog.locator('.di-mini-margin-left').click();
    await dialog.locator('[data-path="page.margin.left"] input').fill('12.5in');
    assert.match(await dialog.locator('.di-paper-note').textContent(), /^These margins leave too little room for text/);
    await dialog.locator('[data-path="page.margin.left"] input').fill('');
    assert.equal(await dialog.locator('.di-paper-note').isVisible(), false);
    await dialog.getByRole('button', { name: 'Apply' }).click();
    await page.waitForFunction(() => /· 13 × 11 in ·/.test(document.querySelector('.di-pages-count').textContent), null, { timeout: 15000 });
    const shape = await page.locator('.di-pages').evaluate(h => { const s = h.shadowRoot.querySelector('.di-sheet'); return [s.offsetWidth, s.offsetHeight]; });
    assert.deepEqual(shape, [13 * 96, 11 * 96]);
    assert.ok((await sheets(page)).every(s => s.over <= 1), 'nothing runs past a margin');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'pages-landscape.png') });
    const doc = await page.evaluate(() => window.draftEditor.documentSettings.page);
    assert.deepEqual([doc.size, doc.width, doc.height, doc.orientation], ['custom', '13in', '11in', 'landscape']);
    // Print: the same sheets, on paper of that shape.
    await page.evaluate(() => {
      window.__rule = null;
      new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.classList?.contains('di-print-frame'))
        n.contentWindow.print = () => { window.__rule = [...n.contentDocument.adoptedStyleSheets[0].cssRules].map(r => r.cssText).filter(t => t.startsWith('@page')).join(' '); }; }).observe(document.body, { childList: true, subtree: true });
    });
    await page.evaluate(() => window.draftEditor.printHTML()).then(html => assert.match(html, /@page \{ size: 13in 11in;/));
    await page.locator('.di-write').click({ position: { x: 200, y: 200 } });
    await page.keyboard.press('ControlOrMeta+p');
    await pastNote(page);
    await page.waitForFunction(() => window.__rule !== null, null, { timeout: 10000 });
    if (KIND === 'chromium') assert.match(await page.evaluate(() => window.__rule), /size: 13in 11in/);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await browser.close();
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
