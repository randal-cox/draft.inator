// A browser check of File → Document settings… in headless Chromium (not part of `npm test`, which runs on Node
// alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8862 &
//   node test/browser/doc-settings.check.cjs      (DRAFT_URL=… for another address; SHOTS=<folder> for pictures)
// It needs Playwright (require('playwright')) with its Chromium. It checks the tabs on the left (seven, a tab list
// with the arrow keys, Home, and End, only the selected one in the Tab order, the last one remembered for the
// session), the disclosures (closed by default, a summary while closed, the state remembered), the badges (none for
// built-in values; "Set in this document" and Reset after a change), the bundle's line at the top, the footer in view
// at 900×640 with only the settings scrolling, and the tabs across the top in a narrow window.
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
    assert.match(await dialog.getByRole('tabpanel', { name: 'Page' }).innerText(), /Nothing to set here yet/);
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

  await check('the bundle stays in view at the top: "APA 7, changed: figures inline"', async () => {
    const { page, context } = await open(browser, '?sample=details&look=inator');
    const dialog = await openDialog(page);
    const line = dialog.locator('.di-doc-bundle-line');
    assert.equal(await line.innerText(), 'No bundle: each setting on its own.');
    await dialog.getByLabel('Start from', { exact: true }).selectOption({ label: 'APA 7' });
    assert.equal(await line.innerText(), 'APA 7');
    assert.equal(await dialog.locator('[data-path="placement.figures"] .di-doc-badge').innerText(), 'From APA 7');
    await dialog.getByRole('tab', { name: 'Placement' }).click();
    await dialog.getByLabel('Figures go', { exact: true }).selectOption({ label: 'Inline: where each is written' });
    assert.equal(await line.innerText(), 'APA 7, changed: figures inline');
    assert.ok(await inView(page, line), 'the line is in view on another tab');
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
    await check('pictures: two tabs, one with a disclosure open (Inator look, scale 2)', async () => {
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
