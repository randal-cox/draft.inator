// A browser check of Tools → Count… and the text pane's focus ring, in headless Chromium (not part of `npm test`,
// which runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8810 &
//   node test/browser/count.check.cjs            (DRAFT_URL=… for another address; SHOTS=<folder> for pictures)
// It needs Playwright (require('playwright')) with its Chromium. It checks the Count dialog: its name and the menu's
// icon, its icons (aria-hidden, every row named in text), and column headers only with a selection; with a selection,
// in the plain text box and in Tidy view, in a short window, that it opens at its top with every row and both columns
// (Randal's "half-dialog, half-menu with no contents" in Safari); the switches for this count, Back to document
// settings, and Use for the document (with its Undo); the notes that apply; and Copy report. The text pane's
// focus ring (no flash after Start again or opening Tools) is test/browser/focus-ring.check.cjs.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8810/demo/editor/';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n     ')); }
}
async function open(browser, query, { dark = false, scale = 1, height = 900 } = {}) {
  const context = await browser.newContext({ colorScheme: dark ? 'dark' : 'light', viewport: { width: 1400, height }, deviceScaleFactor: scale });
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


  // Select a stretch of prose in the text pane: the plain text box, or Tidy view (CodeMirror, in a shadow root).
  const selectProse = page => page.evaluate(() => {
    const t = window.draftEditor.text, a = t.indexOf('A mask changes'), z = a + 220;
    const host = document.querySelector('.di-tidy-host');
    if (host) { host.tidyView.focus(); host.tidyView.dispatch({ selection: { anchor: a, head: z } }); }
    else { const ta = document.querySelector('.di-write textarea'); ta.focus(); ta.setSelectionRange(a, z); }
    return window.draftEditor.wordCount({ selection: true }).selection?.words || 0;
  });
  // The status line's counts ("219 words · 7 citations · …").
  const statusLine = page => page.evaluate(() => [...document.querySelectorAll('.di-editor span')].find(x => /^[\d,]+ (\/ [\d,]+ )?words? · /.test(x.textContent))?.textContent);
  const openCountFromMenu = async page => {
    await menu(page, 'Tools').click();
    await page.getByRole('menuitem', { name: 'Count…' }).click();
    const dialog = page.locator('dialog.di-wc-dialog');
    await dialog.waitFor({ state: 'visible' });
    return dialog;
  };

  for (const [view, query] of [['the plain text box', '?tidy=off'], ['Tidy view', '']]) {
    await check(`with a selection in ${view}, in a short window: the dialog opens at its top, with every row and both columns`, async () => {
      const { page, context } = await open(browser, query, { height: 640 });
      assert.equal(await page.locator('.di-tidy-host').count(), query ? 0 : 1, view);
      assert.ok(await selectProse(page) > 0, 'something is selected');
      const dialog = await openCountFromMenu(page);
      // Every row, with its name and both columns.
      for (const t of ['.di-wc-summary', '.di-wc-things']) {
        const rows = dialog.locator(`${t} tbody tr`);
        assert.equal(await rows.count(), t === '.di-wc-summary' ? 4 : 6, t);
        assert.deepEqual(await rows.evaluateAll(rs => rs.map(r => r.children.length)), Array(t === '.di-wc-summary' ? 4 : 6).fill(3), 'a name and two numbers in each row');
        assert.deepEqual(await dialog.locator(`${t} thead th[scope=col]`).evaluateAll(h => h.map(x => x.textContent)), ['Whole text', 'Selection']);
      }
      assert.ok(Number(await dialog.locator('.di-wc-summary tbody tr:first-child td:last-child').innerText()) > 0, 'the selection is counted');
      // Opened at its top: the heading and Close both in the window, and the dialog itself not scrolled.
      const geo = await dialog.evaluate(d => {
        const h = d.querySelector('h2').getBoundingClientRect(), c = d.querySelector('.di-actions .di-primary').getBoundingClientRect(), r = d.getBoundingClientRect();
        return { scroll: d.scrollTop, hTop: h.top, hBottom: h.bottom, cTop: c.top, cBottom: c.bottom, top: r.top, bottom: r.bottom, vh: innerHeight };
      });
      assert.equal(geo.scroll, 0, 'the dialog is not scrolled as a whole');
      assert.ok(geo.hTop >= geo.top && geo.hBottom <= geo.vh, `the heading is in view (${JSON.stringify(geo)})`);
      assert.ok(geo.cBottom <= geo.bottom && geo.cBottom <= geo.vh, 'Close is in view');
      assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Close');
      // The numbers are text a writer can select.
      assert.notEqual(await dialog.locator('.di-wc-summary td').first().evaluate(td => getComputedStyle(td).userSelect), 'none');
      // Built as floating.js's watchDialogs expects: a <dialog> named by its <h2>.
      assert.equal(await dialog.getAttribute('aria-labelledby'), await dialog.locator('h2').getAttribute('id'));
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' });
      assert.deepEqual(page.errors, []);
      await context.close();
    });
  }

  await check('for this count: switches change the numbers shown, say so, Back to document settings goes back, and nothing is saved', async () => {
    const { page, context } = await open(browser, '?tidy=off');
    await page.evaluate(() => localStorage.setItem('draft.inator:word-count:open', '{"parts":true}'));
    const status = await statusLine(page);
    const dialog = await openCountFromMenu(page);
    const words = () => dialog.locator('.di-wc-summary tbody tr:first-child td').first().innerText();
    const before = await words();
    assert.equal(await dialog.locator('.di-wc-state-text').innerText(), 'Matches the document’s settings.');
    assert.ok(await dialog.getByRole('button', { name: 'Back to document settings' }).isHidden());
    assert.ok(await dialog.getByRole('button', { name: 'Use for the document' }).isHidden(), 'no buttons while the choices match');
    const headings = dialog.getByRole('checkbox', { name: 'Headings counts' });
    assert.ok(await headings.isChecked());
    await headings.press('Space');
    assert.notEqual(await words(), before, 'the count changed');
    assert.equal(await dialog.locator('.di-wc-state-text').innerText(), 'Changed for this count.');
    await page.waitForFunction(() => /^Changed for this count: [\d,]+ words\.$/.test(document.querySelector('dialog.di-wc-dialog [role=status]').textContent));
    assert.equal(await page.evaluate(() => window.draftEditor.documentSettings.word_count.headings), true, 'the document\'s settings are unchanged');
    assert.equal(await statusLine(page), status, 'the status line still counts by them');
    await dialog.getByRole('checkbox', { name: 'Citations count as their cue words' }).check();
    // Kept for the session: open again, still changed.
    await page.keyboard.press('Escape');
    const again = await openCountFromMenu(page);
    assert.equal(await again.locator('.di-wc-state-text').innerText(), 'Changed for this count.');
    assert.ok(!(await again.getByRole('checkbox', { name: 'Headings counts' }).isChecked()));
    assert.ok(await again.getByRole('button', { name: 'Use for the document' }).isVisible());
    await again.getByRole('button', { name: 'Back to document settings' }).click();
    assert.ok(await again.getByRole('button', { name: 'Back to document settings' }).isHidden());
    assert.equal(await again.locator('.di-wc-state-text').innerText(), 'Matches the document’s settings.');
    assert.equal(await again.locator('.di-wc-summary tbody tr:first-child td').first().innerText(), before);
    assert.equal(await again.locator('.di-wc-settings').innerText(), 'Change the document’s settings…');
    await again.locator('.di-wc-settings').click();
    await page.locator('dialog.di-doc-dialog').waitFor({ state: 'visible' });
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  for (const [where, query] of [['the front matter', '?sample=details&tidy=off'], ['a body-only host', '?tidy=off']]) await check(`Use for the document, in ${where}: written, the status line follows, said, and Undo puts it back`, async () => {
    const { page, context } = await open(browser, query);
    const inFront = query.includes('details');
    await page.evaluate(() => localStorage.setItem('draft.inator:word-count:open', '{"parts":true,"notes":true}'));
    const page0 = await page.evaluate(() => window.draftEditor.text);
    const status = await statusLine(page);
    let changes = 0;
    await page.exposeFunction('countChange', () => { changes++; });
    await page.evaluate(() => window.draftEditor.on('document', () => window.countChange()));
    const dialog = await openCountFromMenu(page);
    // Only the notes that apply to the sample (it has citations and figures; no maths, code, or front matter).
    const notes = await dialog.locator('.di-wc-more').nth(1).locator('li').allInnerTexts();
    assert.ok(notes.some(t => /citations? \(/.test(t)), notes.join(' | '));
    const fm = await page.evaluate(() => window.draftEditor.text.startsWith('---'));
    assert.equal(notes.some(t => /^Front matter/.test(t)), fm, 'front matter only when the page has it');
    assert.ok(!notes.some(t => /^Code/.test(t)), 'no code in the sample, so no note on code: ' + notes.join(' | '));
    assert.match(await dialog.locator('.di-wc-limit-note').innerText(), /^No word limit\.$|^Word limit: /);
    await dialog.getByRole('checkbox', { name: 'Headings counts' }).uncheck();
    const words = await dialog.locator('.di-wc-summary tbody tr:first-child td').first().innerText();
    const use = dialog.getByRole('button', { name: 'Use for the document' });
    await use.click();
    assert.equal(await dialog.locator('.di-wc-state-text').innerText(), 'Matches the document’s settings.');
    assert.ok(await use.isHidden() && await dialog.getByRole('button', { name: 'Back to document settings' }).isHidden());
    await page.waitForFunction(() => /^Saved to the document’s settings: [\d,]+ words\.$/.test(document.querySelector('dialog.di-wc-dialog [role=status]').textContent));
    assert.equal(await page.evaluate(() => window.draftEditor.documentSettings.word_count.headings), false, 'in the document\'s settings now');
    if (inFront) assert.match(await page.evaluate(() => window.draftEditor.text), /document:\n(?:.*\n)*?  word_count:\n    headings: false\n/, 'in the front matter');
    else assert.equal(await page.evaluate(() => window.draftEditor.document.word_count.headings), false, 'handed to the host');
    assert.equal(changes, 1, 'one \'document\' event');
    await page.waitForFunction(w => document.querySelector('.di-editor').textContent.includes(w + ' words'), words);
    assert.notEqual(await statusLine(page), status, 'the status line follows the new settings');
    assert.equal(await dialog.locator('.di-wc-summary tbody tr:first-child td').first().innerText(), words, 'the count is the same');
    const undo = dialog.getByRole('button', { name: 'Undo' });
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Undo', 'focus goes to Undo');
    await undo.click();
    assert.equal(await page.evaluate(() => window.draftEditor.text), page0, 'the page is back, byte for byte');
    assert.equal(await dialog.locator('.di-wc-state-text').innerText(), 'Changed for this count.', 'the switches are as they were');
    assert.ok(await use.isVisible());
    await page.waitForFunction(() => /^Document settings put back: /.test(document.querySelector('dialog.di-wc-dialog [role=status]').textContent));
    assert.equal(await statusLine(page), status);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Copy report: plain text on the clipboard, and "Copied" said', async () => {
    const { page, context } = await open(browser, '?tidy=off');
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(BASE).origin });
    await selectProse(page);
    const dialog = await openCountFromMenu(page);
    await dialog.getByRole('button', { name: 'Copy report' }).click();
    await page.waitForFunction(() => document.querySelector('dialog.di-wc-dialog [role=status]').textContent === 'Copied');
    const text = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(text, /^Count: Masks in ritual\n\d+ \w{3} \d{4}\n\nText\n +Whole text  Selection\nWords +[\d,]+ +\d+\n/);
    assert.match(text, /\nCounted: body text, headings, abstract, and block quotes; citations not counted\.\n/);
    assert.deepEqual(page.errors, []);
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
