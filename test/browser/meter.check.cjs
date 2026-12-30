// A browser check of the limit meter (limits.js; the bar between the menus and the text), in headless Chromium (not
// part of `npm test`, which runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8837 &
//   node test/browser/meter.check.cjs            (DRAFT_URL=… for another address; SHOTS=<folder> for pictures)
// It needs Playwright (require('playwright')) with its Chromium. On ?sample=limit (limits the site sets: 275 words,
// 1,500 characters, and 1 page at 300 words a page) it checks that the meter shows with role meter and its aria
// values; that typing moves it; that crossing 90% and then 100% is said once each, not on every keystroke; the
// colors by level; the tooltip on hover and on focus, listing every limit, with Escape to hide it; that clicking it
// and Enter open Count, which lists the limits with bars; that the sample essay without limits has no meter; and that
// ?meter=off hides it.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8837/demo/editor/';
const SHOTS = process.env.SHOTS || '';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n     ')); }
}
async function open(browser, query, { dark = false, scale = 1 } = {}) {
  const context = await browser.newContext({ colorScheme: dark ? 'dark' : 'light', viewport: { width: 1280, height: 760 }, deviceScaleFactor: scale });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE + query, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  page.errors = errors;
  // Everything the editor's live region says, in order.
  await page.evaluate(() => {
    window.__said = [];
    const live = document.querySelector('.di-status [aria-live]');
    new MutationObserver(() => { if (live.textContent) window.__said.push(live.textContent); }).observe(live, { childList: true, characterData: true, subtree: true });
  });
  return { page, context };
}
const meterOf = page => page.locator('.di-meter');
const state = page => page.evaluate(() => {
  const m = document.querySelector('.di-meter');
  return { hidden: m.hidden, level: m.dataset.level, now: +m.getAttribute('aria-valuenow'), max: +m.getAttribute('aria-valuemax'),
    text: m.getAttribute('aria-valuetext'), label: m.querySelector('.di-meter-label').textContent, fill: m.querySelector('.di-meter-fill').style.width };
});
// Words typed at the end of the text, as a writer types them.
async function typeAtEnd(page, words) {
  // At the end of the first paragraph before "## What a mask does": body text, which counts (the essay ends in its
  // footnote and the works cited, which don't).
  await page.evaluate(() => { const t = document.querySelector('textarea.di-source'); const at = t.value.indexOf('\n\n## What'); t.focus(); t.setSelectionRange(at, at); });
  await page.keyboard.type(' ' + Array.from({ length: words }, (_, i) => 'word' + (i % 7)).join(' '), { delay: 0 });
  await page.waitForTimeout(400);
}
const sentence = n => Array.from({ length: n }, (_, i) => 'word' + (i % 7)).join(' ');

(async () => {
  const browser = await chromium.launch();

  await check('?sample=limit: the meter shows the closest limit, with role meter and its aria values', async () => {
    const { page, context } = await open(browser, '?sample=limit&tidy=off');
    const s = await state(page);
    assert.equal(s.hidden, false);
    assert.equal(await meterOf(page).getAttribute('role'), 'meter');
    assert.equal(await meterOf(page).getAttribute('tabindex'), '0');
    assert.equal(s.max, 100);
    const words = await page.evaluate(() => window.draftEditor.wordCount().words);
    const pct = Math.floor(words / 275 * 100);
    assert.equal(s.now, pct, 'words are the closest to full');
    assert.equal(s.label, pct + '%');
    assert.equal(s.fill, pct + '%');
    assert.equal(s.level, 'ok');
    assert.match(s.text, new RegExp(`^${words} of 275 words \\(${pct}%\\), set by the site; and [\\d,]+ of 1,500 characters \\(\\d+%\\), set by the site; and about [\\d.]+ of 1 page \\(\\d+%\\), set by the site\\. Pages are an estimate, at 300 counted words a page\\.$`));
    // Between the menus and the text.
    const order = await page.evaluate(() => [...document.querySelector('.di-editor').children].map(c => c.className.split(' ')[0]));
    assert.ok(order.indexOf('di-meter') === order.indexOf('di-toolbars') + 1 && order.indexOf('di-panes') === order.indexOf('di-meter') + 1, order.join());
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('typing moves it; 90% and 100% are each said once; colors by level; the status line keeps “n / 275 words”', async () => {
    const { page, context } = await open(browser, '?sample=limit&tidy=off');
    const start = await page.evaluate(() => window.draftEditor.wordCount().words);
    const color = () => page.waitForTimeout(350).then(() => page.evaluate(() => getComputedStyle(document.querySelector('.di-meter-fill')).backgroundColor));
    const ok = await color();
    await typeAtEnd(page, 3);
    let s = await state(page);
    const now3 = await page.evaluate(() => window.draftEditor.wordCount().words);
    assert.ok(now3 > start, 'three words more');
    assert.equal(s.now, Math.floor(now3 / 275 * 100), 'moved with them');
    assert.equal(s.level, 'ok');
    assert.deepEqual(await page.evaluate(() => window.__said), [], 'nothing said under 90%');
    // To 90% (248 words) and a little past, a word at a time.
    for (let i = now3; i < 252; i++) { await page.keyboard.type(' more', { delay: 0 }); }
    await page.waitForTimeout(400);
    s = await state(page);
    assert.equal(s.level, 'near');
    assert.match(s.text, /^Near the limit: 25\d of 275 words/);
    const near = await color();
    assert.notEqual(near, ok, 'a warning color');
    let said = await page.evaluate(() => window.__said);
    assert.equal(said.filter(t => /^Near the limit/.test(t)).length, 1, 'said once: ' + JSON.stringify(said));
    if (SHOTS) {
      await page.locator('.di-meter').hover();
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${SHOTS}/meter-near-light.png`, clip: { x: 0, y: 0, width: 1280, height: 260 } });
    }
    // Past 100%.
    for (let i = 0; i < 40; i++) await page.keyboard.type(' more', { delay: 0 });
    await page.waitForTimeout(400);
    s = await state(page);
    const words = await page.evaluate(() => window.draftEditor.wordCount().words);
    assert.ok(words > 275);
    assert.equal(s.level, 'over');
    assert.equal(s.fill, '100%', 'the bar full');
    assert.equal(s.now, 100, 'aria-valuenow stays in range');
    assert.equal(s.label, Math.ceil(words / 275 * 100) + '%', 'the label says how far over');
    assert.match(s.text, /^Over the limit: /);
    assert.notEqual(await color(), near, 'a distinct over color');
    said = await page.evaluate(() => window.__said);
    assert.equal(said.filter(t => /^Over the limit/.test(t)).length, 1, 'over said once: ' + JSON.stringify(said));
    assert.equal(said.filter(t => /^Near the limit/.test(t)).length, 1, 'near not said again');
    assert.equal(said.filter(t => /word limit/.test(t)).length, 0, 'the status line leaves it to the meter');
    // More typing over the limit says nothing more.
    for (let i = 0; i < 5; i++) await page.keyboard.type(' more', { delay: 0 });
    await page.waitForTimeout(400);
    assert.equal((await page.evaluate(() => window.__said)).length, said.length, 'nothing more on each keystroke');
    const status = await page.locator('.di-status > span').first().innerText();
    const last = await page.evaluate(() => window.draftEditor.wordCount().words);
    assert.match(status, new RegExp(`^${last.toLocaleString('en-US')} / 275 words`));
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('hover and focus show every limit; Escape hides it; click and Enter open Count, with each limit and its bar', async () => {
    const { page, context } = await open(browser, '?sample=limit&tidy=off');
    const tip = page.locator('.di-meter-tip');
    assert.equal(await tip.isVisible(), false);
    await meterOf(page).hover();
    await page.waitForTimeout(200);
    assert.equal(await tip.isVisible(), true);
    const text = (await tip.innerText()).replace(/\s*\n\s*/g, " ");
    assert.match(text, /of 275 words \(\d+%\), set by the site; and .* characters .*; and about .* of 1 page/);
    assert.match(text, /Click for Count\.$/);
    assert.equal(await meterOf(page).getAttribute('aria-describedby'), await tip.getAttribute('id'));
    await page.mouse.move(5, 700);
    await page.waitForTimeout(200);
    assert.equal(await tip.isVisible(), false);
    // Focus it by keyboard: Tab from the last toolbar button (the last row's: the insert row, under View and Format).
    await page.locator('.di-toolbars .di-row:last-child button:not([disabled])').last().focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'di-meter di-meter-opens');
    await page.waitForTimeout(200);
    assert.equal(await tip.isVisible(), true, 'shown on focus');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    assert.equal(await tip.isVisible(), false, 'Escape hides it');
    await page.keyboard.press('Enter');
    const dialog = page.locator('dialog.di-wc-dialog');
    await dialog.waitFor({ state: 'visible' });
    const rows = dialog.locator('.di-wc-limits li');
    assert.equal(await rows.count(), 3, 'three limits');
    assert.match(await rows.first().innerText(), /of 275 words/);
    assert.equal(await dialog.locator('.di-wc-limits .di-wc-bar[aria-hidden=true]').count(), 3);
    assert.match(await dialog.locator('.di-wc-limit-note').textContent(), /^Limits: 275 words, set by the site; 1,500 characters, set by the site; 1 page \(estimated\), set by the site\.$/);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await meterOf(page).click();
    await dialog.waitFor({ state: 'visible' });
    await page.keyboard.press('Escape');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('no limit: no meter; ?meter=off: none even with limits', async () => {
    let { page, context } = await open(browser, '?tidy=off');
    assert.equal(await page.evaluate(() => document.querySelector('.di-meter').hidden), true);
    await context.close();
    ({ page, context } = await open(browser, '?sample=limit&meter=off&tidy=off'));
    assert.equal(await page.locator('.di-meter').count(), 0);
    assert.match(await page.locator('.di-status > span').first().innerText(), / \/ 275 words/, 'the status line still has the limit');
    await context.close();
  });

  await check('a limit set in File → Document settings… shows the meter at once', async () => {
    const { page, context } = await open(browser, '?tidy=off');
    await page.evaluate(() => window.draftEditor.focus());
    await page.locator('.di-menubar .di-menu-button', { hasText: 'File' }).click();
    await page.getByRole('menuitem', { name: /Document settings/ }).click();
    const d = page.locator('dialog.di-doc-dialog');
    await d.waitFor({ state: 'visible' });
    // Paragraph limit is in What counts, in the Other limits disclosure.
    await d.getByRole('tab', { name: 'What counts' }).click();
    const more = d.locator('details[data-key="document-settings:limits"]');
    if (!(await more.evaluate(x => x.open))) await more.locator('summary').click();
    await d.getByRole('spinbutton', { name: 'Paragraph limit' }).fill('20');
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => document.querySelector('.di-meter').hidden), false, 'the preview follows the draft');
    assert.match(await page.locator('.di-meter').getAttribute('aria-valuetext'), /of 20 paragraphs \(\d+%\), set for this page\.$/);
    await d.getByRole('button', { name: 'Cancel' }).click();
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => document.querySelector('.di-meter').hidden), true, 'Cancel puts it back');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('looks and dark mode: each level has its own color in KR, Inator, and Plain, light and dark', async () => {
    for (const look of ['kr', 'inator', 'plain']) for (const mode of ['light', 'dark']) {
      const { page, context } = await open(browser, `?sample=limit&tidy=off&look=${look}&mode=${mode}`, { dark: mode === 'dark' });
      const colors = {};
      for (const level of ['ok', 'near', 'over']) {
        colors[level] = await page.evaluate(l => { const m = document.querySelector('.di-meter'); m.dataset.level = l; return new Promise(ok => setTimeout(ok, 350)).then(() => getComputedStyle(m.querySelector('.di-meter-fill')).backgroundColor); }, level);
      }
      const track = await page.evaluate(() => getComputedStyle(document.querySelector('.di-meter-track')).backgroundColor);
      assert.equal(new Set(Object.values(colors)).size, 3, `${look} ${mode}: ${JSON.stringify(colors)}`);
      assert.ok(!Object.values(colors).includes(track), `${look} ${mode}: the fill stands out from the track`);
      await context.close();
    }
  });

  if (SHOTS) await check('pictures: about 80% and over the limit, with the tooltip, in dark mode', async () => {
    for (const [name, extra] of [['meter-80-dark', 0], ['meter-over-dark', 80]]) {
      const { page, context } = await open(browser, '?sample=limit&tidy=off&look=kr&mode=dark', { dark: true, scale: 2 });
      if (extra) await typeAtEnd(page, extra);
      await meterOf(page).hover();
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${SHOTS}/${name}.png`, clip: { x: 0, y: 0, width: 1280, height: 250 } });
      await context.close();
    }
  });

  await browser.close();
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} of ${results.length} passed`);
  process.exit(failed ? 1 : 0);
})();
