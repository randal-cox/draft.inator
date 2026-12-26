// A browser check of File → Document settings… in headless Chromium (not part of `npm test`, which runs on Node
// alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8862 &
//   node test/browser/doc-settings.check.cjs      (DRAFT_URL=… for another address; SHOTS=<folder> for pictures)
// It needs Playwright (require('playwright')) with its Chromium. It checks the tabs on the left (seven, a tab list
// with the arrow keys, Home, and End, only the selected one in the Tab order, the last one remembered for the
// session), the disclosures (closed by default, a summary while closed, the state remembered), the badges (none for
// built-in values; "Set in this document" and Reset after a change), the bundle's line at the top (none without a
// bundle), no sentence narrating what the dialog shows, the tabs' live examples, a bundle reading "APA 7 (customized)"
// after a change and put back by choosing it again after a confirm (and the saved front matter keeping `bundle:` with
// the changes), the selected tab filled with no outline unless the keyboard brought focus, the footer in view at
// 900×640 with only the settings scrolling, and the tabs across the top in a narrow window.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8862/demo/editor/';
const SHOTS = process.env.SHOTS || '';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n     ')); }
}
async function open(browser, query, { width = 1400, height = 900, scale = 1, context } = {}) {
  context = context || await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale });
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
const openDialog = async page => {
  await page.evaluate(() => window.draftEditor.openDocumentSettings());
  const dialog = page.locator('dialog.di-doc-dialog');
  await dialog.waitFor({ state: 'visible' });
  return dialog;
};
const inView = async (page, loc) => {
  const b = await loc.boundingBox(), v = page.viewportSize();
  return b && b.y >= 0 && b.y + b.height <= v.height && b.x >= 0 && b.x + b.width <= v.width;
};

(async () => {
  const browser = await chromium.launch();

  await check('seven tabs on the left, a tab list the arrow keys, Home, and End move through', async () => {
    const { page, context } = await open(browser, '?sample=details&look=inator');
    const dialog = await openDialog(page);
    const tabs = dialog.getByRole('tab');
    assert.deepEqual((await tabs.allInnerTexts()).map(t => t.trim()), ['General', 'Numbering', 'Placement', 'Citations', 'What counts', 'Layout', 'Page']);
    assert.equal(await dialog.getByRole('tablist').getAttribute('aria-orientation'), 'vertical');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'General', 'the selected tab has focus');
    assert.equal(await dialog.locator('[role=tab][tabindex="0"]').count(), 1, 'one tab in the Tab order');
    // Tabs are left of the settings.
    const t = await dialog.locator('.di-doc-tabs').boundingBox(), p = await dialog.locator('.di-doc-panels').boundingBox();
    assert.ok(t.x + t.width <= p.x + 1 && Math.abs(t.y - p.y) < 2, 'tabs on the left, settings on the right');
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Numbering');
    assert.equal(await dialog.getByRole('tabpanel', { name: 'Numbering' }).isVisible(), true);
    await page.keyboard.press('End');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Page');
    // Page is filled by the paged preview's settings (page-settings.js): paper, the small page, first pages.
    const pagePanel = dialog.getByRole('tabpanel', { name: 'Page' });
    assert.equal(await pagePanel.locator('.di-mini-page .di-mini-slot').count(), 6);
    assert.match((await pagePanel.innerText()).replace(/\s+/g, ' '), /Paper size .* Headers, footers, and margins .* On the first page .* Section first pages/);
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'General', 'wraps');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Home');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'General');
    // Layout holds #146's layout.clear_at.
    await dialog.getByRole('tab', { name: 'Layout' }).click();
    assert.equal(await dialog.getByRole('tabpanel', { name: 'Layout' }).locator('[data-path="layout.clear_at"] select').count(), 1);
    // What counts holds every word-count setting main added.
    await dialog.getByRole('tab', { name: 'What counts' }).click();
    const counts = dialog.getByRole('tabpanel', { name: 'What counts' });
    for (const name of ['Body text', 'Footnotes', 'Citations count as their cue words', 'Word limit']) assert.equal(await counts.getByLabel(name, { exact: true }).count(), 1, name);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('no badge for built-in values; a change says "Set in this document", with Reset', async () => {
    const { page, context } = await open(browser, '?sample=details&look=inator');
    const dialog = await openDialog(page);
    await dialog.getByRole('tab', { name: 'Placement' }).click();
    const panel = dialog.getByRole('tabpanel', { name: 'Placement' });
    assert.equal(await panel.locator('.di-doc-badge:visible').count(), 0, 'no "From: built-in" anywhere');
    assert.equal(await dialog.locator('text=From: built-in').count(), 0);
    await panel.getByLabel('Figures go', { exact: true }).selectOption({ label: 'At the end of the document' });
    const row = panel.locator('[data-path="placement.figures"]');
    assert.equal(await row.locator('.di-doc-badge').innerText(), 'Set in this document');
    const reset = row.getByRole('button', { name: /Figures go: reset to/ });
    assert.equal(await reset.isVisible(), true);
    await reset.click();
    assert.equal(await row.locator('.di-doc-badge:visible').count(), 0);
    await page.keyboard.press('Escape');
    await context.close();
  });

  await check('no narration: no line without a bundle, no "where it is kept" footer, no "Reads as" box', async () => {
    const { page, context } = await open(browser, '?sample=details&look=inator');
    const dialog = await openDialog(page);
    assert.equal(await dialog.locator('.di-doc-bundle-line').isVisible(), false, 'no line under the title without a bundle');
    const all = async () => (await dialog.evaluate(d => d.textContent)).replace(/\s+/g, ' ');
    for (const tab of ['General', 'Numbering', 'Placement', 'Citations', 'What counts', 'Layout', 'Page']) await dialog.getByRole('tab', { name: tab }).click();
    const text = await all();
    for (const said of ['each setting on its own', 'keeps them in this page', 'under document:', 'Reads as', 'Word count:', 'wait on citation.inator', 'formats every citation', 'Use the bundle’s values again', 'comes here'])
      assert.ok(!text.includes(said), `no “${said}”`);
    assert.equal(await dialog.locator('.di-doc-example, .di-doc-where').count(), 0);
    await page.keyboard.press('Escape');
    await context.close();
  });

  await check('each tab\'s live example follows its settings: Numbering, Placement, Citations, What counts', async () => {
    const { page, context } = await open(browser, '?sample=details&look=inator');
    const dialog = await openDialog(page);
    const sample = tab => dialog.locator(`.di-doc-sample[data-tab="${tab}"] dl`);
    const lines = async tab => (await sample(tab).innerText()).replace(/\s+/g, ' ').trim();
    await dialog.getByRole('tab', { name: 'Numbering' }).click();
    assert.equal(await lines('numbering'), 'In the text see Eq. 1 Equation (1) Figure Figure 1. Table Table 1.');
    // Beside the settings, not under them.
    const ex = await dialog.locator('.di-doc-sample[data-tab="numbering"]').boundingBox(), first = await dialog.locator('[data-path="numbering.equations"]').boundingBox();
    assert.ok(ex.x > first.x + first.width - 1 && Math.abs(ex.y - first.y) < 40, 'beside the settings');
    await dialog.getByLabel('By section: (2.1), restarting at each section').check();
    await dialog.getByLabel('A figure is called', { exact: true }).fill('Fig.');
    assert.equal(await lines('numbering'), 'In the text see Eq. 2.1 Equation (2.1) Figure Fig. 1. Table Table 1.');
    await dialog.getByRole('tab', { name: 'Placement' }).click();
    assert.equal(await lines('placement'), 'Each section Text with figures and tables At the end References → Notes');
    await dialog.getByLabel('Figures go', { exact: true }).selectOption('end_placeholder');
    await dialog.getByLabel('Footnotes go', { exact: true }).selectOption('section');
    assert.equal(await lines('placement'), 'Each section Text with “[Fig. 1 about here]” and tables, then notes At the end References → Figures');
    await dialog.getByRole('tab', { name: 'Citations' }).click();
    assert.match(await lines('citations'), /^In the text \(.+\) .+$/);
    const before = await lines('citations');
    await dialog.getByLabel('Citation style', { exact: true }).selectOption('apa');
    assert.match(await lines('citations'), /^In the text \(Bell, 1992\) Endnotes Bell, C\. \(1992\)\. Ritual Theory, Ritual Practice\.$/, 'the list under citation.inator’s own heading');
    await dialog.locator('details[data-key="document-settings:citations"] summary').click();
    await dialog.getByLabel('The list of works is called', { exact: true }).fill('References');
    assert.match(await lines('citations'), /^In the text \(Bell, 1992\) References Bell, C\. \(1992\)\./);
    assert.notEqual(await lines('citations'), before);
    assert.equal(await dialog.locator('.di-doc-intext').isVisible(), false, 'citation.inator\'s example replaces the in-text line');
    await dialog.getByRole('tab', { name: 'What counts' }).click();
    assert.match(await lines('counts'), /^This page [\d,]+ words$/);
    assert.deepEqual(page.errors, []);
    await page.keyboard.press('Escape');
    await context.close();
  });

  await check('a changed bundle reads "APA 7 (customized)", never None; choosing APA 7 again restores after a confirm', async () => {
    const { page, context } = await open(browser, '?sample=details&look=inator');
    const dialog = await openDialog(page);
    const line = dialog.locator('.di-doc-bundle-line');
    const start = dialog.getByLabel('Start from', { exact: true });
    const chosen = () => start.evaluate(s => s.selectedOptions[0].text);
    await start.selectOption({ label: 'APA 7' });
    assert.equal(await line.innerText(), 'APA 7');
    assert.equal(await chosen(), 'APA 7');
    assert.equal(await dialog.locator('[data-path="placement.figures"] .di-doc-badge').innerText(), 'From APA 7');
    await dialog.getByRole('tab', { name: 'Placement' }).click();
    await dialog.getByLabel('Figures go', { exact: true }).selectOption({ label: 'Inline: where each is written' });
    await dialog.getByLabel('Tables go', { exact: true }).selectOption({ label: 'Inline: where each is written' });
    assert.equal(await line.innerText(), 'APA 7 (customized) · figures inline; tables inline');
    assert.ok(await inView(page, line), 'the line is in view on another tab');
    await dialog.getByRole('tab', { name: 'General' }).click();
    assert.equal(await chosen(), 'APA 7 (customized)');
    assert.deepEqual(await start.locator('option').allInnerTexts(), ['None', 'APA 7 (customized)', 'APA 7', 'Chicago (author–date)']);
    // Declined: nothing changes.
    let asked = null;
    page.once('dialog', d => { asked = d.message(); d.dismiss(); });
    await start.selectOption({ index: 2 });
    assert.equal(asked, 'Use APA 7’s values again? This undoes 2 changes.');
    assert.equal(await chosen(), 'APA 7 (customized)');
    // Accepted: the bundle's values are back.
    page.once('dialog', d => d.accept());
    await start.selectOption({ index: 2 });
    assert.equal(await chosen(), 'APA 7');
    assert.equal(await line.innerText(), 'APA 7');
    assert.equal(await dialog.locator('[data-path="placement.figures"] select').inputValue(), 'end');
    // Saved: bundle: apa-7 with the change beside it.
    await dialog.getByRole('tab', { name: 'Placement' }).click();
    await dialog.getByLabel('Figures go', { exact: true }).selectOption({ label: 'Inline: where each is written' });
    await dialog.getByRole('button', { name: 'Save' }).click();
    await dialog.waitFor({ state: 'detached' });
    assert.deepEqual(await page.evaluate(() => window.draftEditor.document), { bundle: 'apa-7', placement: { figures: 'inline' } });
    assert.match(await page.evaluate(() => window.draftEditor.text), /\ndocument:\n  bundle: apa-7\n  placement:\n    figures: inline\n/);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('the selected tab is filled across its row, with no outline; a focus ring only for keyboard focus', async () => {
    const { page, context } = await open(browser, '?sample=details&look=inator');
    const dialog = await openDialog(page);
    const numbering = dialog.getByRole('tab', { name: 'Numbering' });
    await numbering.click();
    const style = loc => loc.evaluate(t => { const c = getComputedStyle(t); return { bg: c.backgroundColor, outline: c.outlineStyle, shadow: c.boxShadow, width: t.getBoundingClientRect().width, list: t.parentElement.getBoundingClientRect().width }; });
    const sel = await style(numbering), other = await style(dialog.getByRole('tab', { name: 'Placement' }));
    assert.notEqual(sel.bg, other.bg, 'filled');
    assert.notEqual(sel.bg, 'rgba(0, 0, 0, 0)');
    assert.equal(sel.shadow, 'none', 'no stripe or box');
    assert.equal(sel.outline, 'none', 'no ring after a click');
    assert.ok(sel.width > sel.list * 0.8, 'the whole row');
    await page.keyboard.press('ArrowDown');
    const kb = await style(dialog.getByRole('tab', { name: 'Placement' }));
    assert.equal(kb.outline, 'solid', 'a ring for keyboard focus');
    assert.equal(await dialog.getByRole('tab', { name: 'Placement' }).evaluate(t => getComputedStyle(t).outlineOffset), '-2px', 'inside the fill: one shape');
    for (const mode of ['dark']) {
      await page.evaluate(m => document.documentElement.setAttribute('data-mode', m), mode);
      const d = await style(dialog.getByRole('tab', { name: 'Placement' })), o = await style(dialog.getByRole('tab', { name: 'General' }));
      assert.notEqual(d.bg, o.bg, 'filled in dark mode too');
    }
    await page.keyboard.press('Escape');
    await context.close();
  });

  await check('disclosures: closed by default with a summary, opened state and the last tab remembered for the session', async () => {
    const { page, context } = await open(browser, '?sample=details&look=inator');
    let dialog = await openDialog(page);
    await dialog.getByRole('tab', { name: 'Numbering' }).click();
    const more = () => dialog.locator('details.di-disclosure[data-key="document-settings:numbering"]');
    assert.equal(await more().evaluate(d => d.open), false, 'closed by default');
    assert.match(await more().locator('summary').innerText(), /More numbering options[\s\S]*sections/);
    assert.equal(await dialog.getByLabel('A section starts at', { exact: true }).isVisible(), false);
    await more().locator('summary').focus();
    await page.keyboard.press('Enter');
    assert.equal(await more().evaluate(d => d.open), true);
    assert.equal(await dialog.getByLabel('A section starts at', { exact: true }).isVisible(), true);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    dialog = await openDialog(page);
    assert.equal(await dialog.getByRole('tab', { selected: true }).innerText(), 'Numbering', 'the last tab, remembered');
    assert.equal(await more().evaluate(d => d.open), true, 'the disclosure, remembered');
    await page.keyboard.press('Escape');
    await context.close();
  });

  await check('at 900×640 the heading, the bundle, Cancel, and Save stay in view; only the settings scroll', async () => {
    const { page, context } = await open(browser, '?sample=details&look=inator', { width: 900, height: 640 });
    const dialog = await openDialog(page);
    await dialog.getByRole('tab', { name: 'General' }).click();
    await dialog.getByLabel('Start from', { exact: true }).selectOption({ label: 'APA 7' });
    await dialog.getByRole('tab', { name: 'What counts' }).click();
    await dialog.locator('details[data-key="document-settings:limits"] summary').click();
    const panels = dialog.locator('.di-doc-panels');
    assert.ok(await panels.evaluate(p => p.scrollHeight > p.clientHeight), 'the settings scroll');
    assert.equal(await dialog.evaluate(d => d.scrollHeight <= d.clientHeight + 1), true, 'the dialog itself doesn’t');
    await panels.evaluate(p => { p.scrollTop = p.scrollHeight; });
    for (const loc of [dialog.locator('h2'), dialog.locator('.di-doc-bundle-line'), dialog.getByRole('button', { name: 'Cancel' }), dialog.getByRole('button', { name: 'Save' })])
      assert.ok(await inView(page, loc), await loc.innerText());
    await page.keyboard.press('Escape');
    await context.close();
  });

  await check('in a narrow window the tabs go across the top', async () => {
    const { page, context } = await open(browser, '?sample=details&look=inator', { width: 520, height: 720 });
    const dialog = await openDialog(page);
    assert.equal(await dialog.getByRole('tablist').getAttribute('aria-orientation'), 'horizontal');
    const t = await dialog.locator('.di-doc-tabs').boundingBox(), p = await dialog.locator('.di-doc-panels').boundingBox();
    assert.ok(t.y + t.height <= p.y + 1, 'tabs above the settings');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Numbering');
    assert.ok(await inView(page, dialog.getByRole('button', { name: 'Save' })));
    await page.keyboard.press('Escape');
    await context.close();
  });

  if (SHOTS) {
    await check('pictures: two tabs, one with a disclosure open, APA 7 (customized) (Inator look, scale 2)', async () => {
      const context = await browser.newContext({ viewport: { width: 1400, height: 860 }, deviceScaleFactor: 2 });
      const { page } = await open(browser, '?sample=details&look=inator&mode=light', { context });
      let dialog = await openDialog(page);
      await dialog.getByRole('tab', { name: 'General' }).click();
      await dialog.getByLabel('Start from', { exact: true }).selectOption({ label: 'APA 7' });
      await dialog.getByRole('tab', { name: 'Placement' }).click();
      await dialog.getByLabel('Figures go', { exact: true }).selectOption({ label: 'Inline: where each is written' });
      await page.mouse.move(0, 0);
      await page.screenshot({ path: SHOTS + '/doc-settings-placement.png' });
      await dialog.getByRole('tab', { name: 'Numbering' }).click();
      const more = dialog.locator('details[data-key="document-settings:numbering"]');
      if (!(await more.evaluate(d => d.open))) await more.locator('summary').click();
      await dialog.getByLabel('A reference to an equation says', { exact: true }).fill('Eq.');
      await page.mouse.move(0, 0);
      await page.screenshot({ path: SHOTS + '/doc-settings-numbering.png' });
      await context.close();
    });
  }

  await browser.close();
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
