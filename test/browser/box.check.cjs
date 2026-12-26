// A browser check of boxes ({box …} … {box end}), in headless Chromium (not part of `npm test`, which runs on Node
// alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8810 &
//   node test/browser/box.check.cjs       (DRAFT_URL=… for another address)
// It needs Playwright (require('playwright')) with its Chromium. The demo's ?sample=boxes page, under its strict
// Content Security Policy: boxes drawn with their classes and checked custom values, a floated box with text beside
// it, Insert → Box… wrapping the selected lines, a chip opening the dialog, a change writing only that option, the
// dialog's layout (Preset, Title, and Label at the top; Border & fill and Layout closed with their summaries; two
// panels when wide, stacked when narrow, the buttons always in view), Padding, and nothing refused by the policy.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8810/demo/editor/';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n     ')); }
}
async function open(browser, query, extra = {}) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, ...extra });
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

(async () => {
  const browser = await chromium.launch();
  await check('the preview draws boxes: a floated one with text beside it, a filled one, custom values through the CSSOM', async () => {
    const { page, context } = await open(browser, '?sample=boxes&versions=off&tidy=off');
    const boxes = await page.evaluate(() => [...document.querySelectorAll('.di-article .di-box')].map(b => {
      const s = getComputedStyle(b), r = b.getBoundingClientRect(), next = b.nextElementSibling?.getBoundingClientRect();
      return { tag: b.tagName, name: b.getAttribute('aria-labelledby') && document.getElementById(b.getAttribute('aria-labelledby'))?.textContent,
        float: s.float, width: r.width, parent: (a => a.clientWidth - parseFloat(getComputedStyle(a).paddingLeft) - parseFloat(getComputedStyle(a).paddingRight))(b.closest('.di-article')), bg: s.backgroundColor, border: s.borderTopWidth,
        beside: next ? next.top < r.bottom && next.left < r.left : false, style: b.getAttribute('style') };
    }));
    assert.equal(boxes.length, 2);
    assert.equal(boxes[0].tag, 'ASIDE');
    assert.equal(boxes[0].name, 'Read aloud');
    assert.equal(boxes[0].float, 'right');
    assert.ok(Math.abs(boxes[0].width / boxes[0].parent - 0.4) < 0.02, `width:40% (${boxes[0].width} of ${boxes[0].parent})`);
    assert.equal(boxes[0].border, '2px');
    assert.ok(boxes[0].beside, 'the next paragraph runs beside the floated box');
    assert.equal(boxes[1].bg, 'rgb(228, 238, 248)', 'fill:sky');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('narrow: a floated box is full width', async () => {
    const { page, context } = await open(browser, '?sample=boxes&versions=off&tidy=off&layout=preview', { viewport: { width: 480, height: 900 } });
    const f = await page.evaluate(() => getComputedStyle(document.querySelector('.di-article .di-box')).float);
    assert.equal(f, 'none');
    await context.close();
  });

  await check('Insert → Box… wraps the selected lines; the dialog previews and writes the opener', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    await page.evaluate(() => { window.draftEditor.text = 'Before.\n\nThe bell tolls.\n\nAfter.'; });
    await page.evaluate(() => { const s = document.querySelector('.di-source'); s.focus(); s.setSelectionRange(9, 24); });
    await menu(page, 'Insert').click();
    await page.locator('.di-menu [data-cmd=box]').click();
    const dialog = page.locator('dialog.di-box-dialog');
    await dialog.waitFor();
    assert.equal(await dialog.getAttribute('aria-labelledby') !== null, true);
    await dialog.getByLabel('Preset').selectOption('read-aloud');
    await dialog.locator('details.di-disclosure', { hasText: 'Layout' }).locator('summary').click();
    await dialog.getByLabel('Float').selectOption('right');
    assert.equal(await dialog.locator('output').textContent(), '{box read-aloud | float:right}');
    assert.match(await dialog.locator('.di-box-stage .di-box').getAttribute('class'), /di-box-float-right/);
    await dialog.locator('details.di-disclosure', { hasText: 'Border & fill' }).locator('summary').click();
    await dialog.getByLabel('Fill', { exact: true }).selectOption({ label: 'A CSS colour…' });
    await page.keyboard.type('url(x)');
    await dialog.getByRole('button', { name: 'Insert' }).click();
    assert.match(await dialog.locator('.di-boxdlg-problem').textContent(), /fill:/, 'an unsafe colour is refused');
    await dialog.locator('input[aria-label="fill, custom value"]').fill('#e8f0d8');
    await dialog.getByRole('button', { name: 'Insert' }).click();
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.draftEditor.text), 'Before.\n\n{box read-aloud | fill:#e8f0d8 | float:right}\nThe bell tolls.\n{box end}\n\nAfter.');
    const style = await page.evaluate(() => document.querySelector('.di-article .di-box').style.getPropertyValue('--di-box-fill'));
    assert.equal(style.trim(), '#e8f0d8');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Tidy view: the opener is a chip; its dialog changes only what changed; Escape cancels', async () => {
    const { page, context } = await open(browser, '?sample=boxes&versions=off');
    const before = await page.evaluate(() => window.draftEditor.text);
    const chip = page.locator('.di-tidy-host').locator('css=.di-tidy-box').first();
    await chip.click();
    const dialog = page.locator('dialog.di-box-dialog');
    await dialog.waitFor();
    assert.equal(await dialog.getByRole('button', { name: 'Save' }).getAttribute('aria-disabled'), 'true', 'nothing changed yet');
    await dialog.locator('details.di-disclosure', { hasText: 'Layout' }).locator('summary').click();
    await dialog.getByLabel('Float').selectOption('left');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await page.waitForTimeout(200);
    const after = await page.evaluate(() => window.draftEditor.text);
    assert.equal(after, before.replace('width:40% | float:right}', 'width:40% | float:left}'));
    await page.locator('.di-tidy-host').locator('css=.di-tidy-box-end').first().click();
    await dialog.waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('dialog.di-box-dialog').count(), 0);
    assert.equal(await page.evaluate(() => window.draftEditor.text), after);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('the dialog: Preset, Title, and Label on top; closed disclosures with summaries; two panels, then stacked; no narrating hints', async () => {
    const { page, context } = await open(browser, '?sample=boxes&versions=off');
    await page.locator('.di-tidy-host').locator('css=.di-tidy-box').nth(1).click();   // {box note | title:… | label:box:tolls | fill:sky}
    const dialog = page.locator('dialog.di-box-dialog');
    await dialog.waitFor();
    const top = await dialog.locator('.di-boxdlg-top label').allTextContents();
    assert.deepEqual(top, ['Preset', 'Title', 'Label']);
    const groups = await dialog.locator('.di-boxdlg-fields details.di-disclosure').evaluateAll(ds => ds.map(d => ({
      label: d.querySelector('.di-disclosure-label').textContent, open: d.open, sum: d.querySelector('.di-disclosure-sum').textContent,
      fields: [...d.querySelectorAll('.di-boxdlg-field > label')].map(l => l.textContent) })));
    assert.deepEqual(groups, [
      { label: 'Border & fill', open: false, sum: 'thin solid sky, fill sky', fields: ['Border', 'Border style', 'Border colour', 'Fill'] },
      { label: 'Layout', open: false, sum: 'Full width, normal padding', fields: ['Width', 'Float', 'Align', 'Padding'] }]);
    assert.equal(await dialog.getByLabel('Title', { exact: true }).getAttribute('placeholder'), 'Default: the preset’s “Note”');
    assert.equal(await dialog.locator('.hint').count(), 0, 'no help lines under the fields');
    // Wide: the form on the left, Preview and What it writes on the right.
    const r = await page.evaluate(() => { const b = s => document.querySelector('dialog.di-box-dialog ' + s).getBoundingClientRect();
      return { form: b('.di-boxdlg-fields'), look: b('.di-boxdlg-look'), writes: b('.di-boxdlg-writes') }; });
    assert.ok(r.look.left > r.form.right && r.writes.top > r.look.top, 'two panels');
    // Padding: Roomy writes padding:large and the preview has more room inside.
    const inner = () => dialog.locator('.di-box-stage .di-box').evaluate(b => parseFloat(getComputedStyle(b).paddingLeft));
    const before = await inner();
    await dialog.locator('details.di-disclosure', { hasText: 'Layout' }).locator('summary').click();
    await dialog.getByLabel('Padding', { exact: true }).selectOption({ label: 'Roomy' });
    assert.match(await dialog.locator('output').textContent(), /\| padding:large\}$/);
    assert.ok(await inner() > before, 'roomy padding is wider');
    await dialog.getByLabel('Padding', { exact: true }).selectOption({ label: 'Other…' });
    await page.keyboard.type('9em');
    await dialog.getByRole('button', { name: 'Save' }).click();
    assert.match(await dialog.locator('.di-boxdlg-problem').textContent(), /padding:/);
    await dialog.locator('input[aria-label="padding, custom value"]').fill('2em');
    assert.equal(await dialog.locator('.di-boxdlg-problem').textContent(), '', 'the complaint goes when fixed');
    await page.keyboard.press('Escape');
    await context.close();
    // Narrow: stacked, the preview on top, and the buttons in view.
    const n = await open(browser, '?sample=boxes&versions=off', { viewport: { width: 560, height: 700 } });
    await n.page.locator('.di-tidy-host').locator('css=.di-tidy-box').first().click();
    await n.page.locator('dialog.di-box-dialog').waitFor();
    const s = await n.page.evaluate(() => { const b = q => document.querySelector('dialog.di-box-dialog ' + q).getBoundingClientRect();
      return { look: b('.di-boxdlg-look'), form: b('.di-boxdlg-fields'), save: b('.di-actions .di-primary'), h: innerHeight }; });
    assert.ok(s.look.bottom <= s.form.top + 1, 'the preview above the form');
    assert.ok(s.save.bottom <= s.h, 'Save in view');
    assert.deepEqual(n.page.errors, []);
    await n.context.close();
  });

  await browser.close();
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
})();
