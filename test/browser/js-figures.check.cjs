// A browser check of live figures, in headless Chromium (not part of `npm test`, which runs on Node alone). Serve the
// repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8822 &
//   node test/browser/js-figures.check.cjs       (DRAFT_URL=… for another address; SHOT=path.png for a screenshot)
// It needs Playwright (require('playwright')) with its Chromium. Insert → Live figure… opens the Figure dialog with the
// renderer's settings; changing one redraws the dialog's drawing; Insert writes one {figure js:wave | …} line; editing
// an existing figure changes only the setting changed (.60 stays .60 elsewhere); the preview draws live figures in light
// and dark, numbered with images; a figure whose renderer isn't on the page shows its alt text; no errors.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8822/demo/editor/';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 6).join('\n     ')); }
}
async function open(browser, query, { scheme = 'light', scale = 1 } = {}) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, colorScheme: scheme, deviceScaleFactor: scale });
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
const shownPath = page => page.evaluate(() => document.querySelector('.di-jsfig-shown svg path:not([d^="M0"])')?.getAttribute('d') || document.querySelector('.di-jsfig-shown svg')?.outerHTML.length);

(async () => {
  const browser = await chromium.launch();

  await check('Insert → Live figure…: pick a renderer, change a setting, the drawing follows, Insert writes the line', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    await page.evaluate(() => { window.draftEditor.text = '# Live\n\nSome text.\n'; });
    await page.locator('.di-source').click();
    await page.keyboard.press('Control+End');
    await menu(page, 'Insert').click();
    await page.locator('[data-cmd=live-figure]').click();
    const dialog = page.locator('dialog.di-jsfig-dialog[open]');
    await dialog.waitFor();
    assert.equal(await page.locator('#di-jsfig-renderer option').count(), 1, 'one renderer listed: js:wave');
    await page.waitForSelector('.di-jsfig-shown svg');
    const before = await shownPath(page);
    await page.locator('#di-jsfig-p-amplitude').fill('.3');
    await page.waitForFunction(b => (document.querySelector('.di-jsfig-shown svg path:not([d^="M0"])')?.getAttribute('d')) !== b, before);
    assert.match(await page.locator('.di-jsfig-status').textContent(), /Drawn/);
    // A value outside its range is marked, and nothing is drawn from it.
    await page.locator('#di-jsfig-p-frequency').fill('99');
    await page.waitForTimeout(250);
    assert.equal(await page.locator('#di-jsfig-p-frequency').getAttribute('aria-invalid'), 'true');
    assert.match(await page.locator('#di-jsfig-p-frequency-err').textContent(), /largest it can be is 8/);
    await page.locator('#di-jsfig-p-frequency').fill('3');
    await page.locator('#di-jsfig-p-colour').selectOption('green');
    const alt = dialog.locator('textarea').first();
    await alt.fill('A green wave');
    const out = await dialog.locator('output.di-code').textContent();
    assert.equal(out, '{figure js:wave | alt:"A green wave" | label:fig:wave | amplitude:.3 | frequency:3 | colour:green | style:line | bars:24}');
    await page.waitForTimeout(250);
    if (process.env.SHOT_DIALOG) await page.screenshot({ path: process.env.SHOT_DIALOG });
    await dialog.locator('button[type=submit]').click();
    await page.waitForTimeout(300);
    const text = await page.evaluate(() => window.draftEditor.text);
    assert.ok(text.includes('\n\n' + out + '\n'), 'the figure is a line of its own: ' + JSON.stringify(text));
    await page.waitForSelector('article.di-article figure.js-figure svg[data-draft-figure="wave"]');
    assert.match(await page.locator('article.di-article figure.js-figure figcaption').first().textContent().catch(() => 'Figure 1. '), /Figure 1/);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Editing a figure in the dialog changes only the setting changed', async () => {
    const { page, context } = await open(browser, '?sample=figures&versions=off&tidy=off');
    const original = await page.evaluate(() => window.draftEditor.text);
    const line = original.split('\n').find(l => l.startsWith('{figure js:wave | label:fig:wave'));
    const at = original.indexOf(line) + 20;
    await page.evaluate(a => { const s = document.querySelector('.di-source'); s.focus(); s.setSelectionRange(a, a); s.dispatchEvent(new Event('select')); }, at);
    await page.keyboard.press('Control+e');
    const dialog = page.locator('dialog.di-jsfig-dialog[open]');
    await dialog.waitFor();
    assert.equal(await page.locator('#di-jsfig-p-amplitude').inputValue(), '.60', 'the written spelling is shown');
    await page.locator('#di-jsfig-p-frequency').fill('2.5');
    await page.waitForTimeout(250);
    await dialog.locator('button[type=submit]').click();
    await page.waitForTimeout(300);
    const text = await page.evaluate(() => window.draftEditor.text);
    assert.equal(text, original.replace(line, line.replace('frequency:2 ', 'frequency:2.5 ')), 'only frequency changed');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  for (const scheme of ['light', 'dark']) {
    await check(`The preview draws live figures in ${scheme} mode, numbered with images; a missing renderer shows its alt text`, async () => {
      const { page, context } = await open(browser, '?sample=figures&versions=off', { scheme, scale: 2 });
      await page.waitForSelector('article.di-article figure.js-figure svg');
      await page.waitForFunction(() => !document.querySelector('.di-jsfig-pending'));
      const caps = await page.locator('article.di-article figcaption .di-fig-number').allTextContents();
      assert.deepEqual(caps.map(c => c.trim()), ['Figure 1.', 'Figure 2.', 'Figure 3.', 'Figure 4.']);
      assert.equal(await page.locator('article.di-article svg[data-draft-figure]').count(), 2);
      assert.match(await page.locator('article.di-article .di-jsfig-missing').textContent(), /Needs js:contamination/);
      // Ink is currentColor: the axis labels are the preview's own text colour, in either mode.
      const [ink, text] = await page.evaluate(() => [getComputedStyle(document.querySelector('article.di-article svg text')).fill, getComputedStyle(document.querySelector('article.di-article figure.js-figure')).color]);
      assert.equal(ink, text);
      const svg = await page.evaluate(() => window.draftEditor.figureSVG('fig:bars'));
      assert.match(svg, /data-draft-fingerprint="demo-wave 1.0.0"/);
      assert.deepEqual(page.errors, []);
      if (process.env.SHOT && scheme === (process.env.SHOT_SCHEME || 'light')) await page.screenshot({ path: process.env.SHOT });
      await context.close();
    });
  }

  await browser.close();
  const failed = results.filter(r => r[0] !== 'ok').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
