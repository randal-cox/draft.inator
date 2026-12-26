// A browser check of the text pane's focus ring, in headless Chromium (not part of `npm test`, which runs on Node
// alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8810 &
//   node test/browser/focus-ring.check.cjs       (DRAFT_URL=… for another address)
// It needs Playwright (require('playwright')) with its Chromium. In Tidy view and in the plain text box, File → Start
// again and opening a menu with the mouse never show the ring, sampled every frame (Randal, 24 Dec 2026: Start again
// "briefly highlights the editor window … then went away"), while the keyboard still shows it. And a dialog's buttons:
// Revert's confirm, opened with the mouse, shows no ring on Cancel, which has the focus (Randal, 26 Dec 2026, Safari:
// a doubled ring outside the border); opened from the keyboard, one ring lying over the border (offset -1px).
// ENGINE=webkit runs it in WebKit.
const playwright = require('playwright');
const engine = playwright[process.env.ENGINE || process.env.BROWSER || 'chromium'];
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8810/demo/editor/';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n     ')); }
}
async function open(browser, query) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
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
// The text pane: Tidy view's editor inside its shadow root, or the text box.
const PANE = "document.querySelector('.di-tidy-host')?.shadowRoot.querySelector('.cm-editor') || document.querySelector('.di-source')";
// Watch the ring every frame.
const watchRing = page => page.evaluate(pane => {
  const el = new Function('return ' + pane)();
  window.__ring = 0;
  const tick = () => { if (getComputedStyle(el).boxShadow !== 'none') window.__ring++; requestAnimationFrame(tick); };
  tick();
}, PANE);
const ringFrames = page => page.evaluate(() => { const n = window.__ring; window.__ring = 0; return n; });
const ringNow = page => page.evaluate(pane => getComputedStyle(new Function('return ' + pane)()).boxShadow !== 'none', PANE);
const menu = (page, name) => page.locator('.di-menubar > .di-view > .di-menu-button', { hasText: name });

(async () => {
  const browser = await engine.launch();
  for (const query of ['', '?tidy=off']) {
    const where = query ? 'the plain text box' : 'Tidy view';
    await check(`${where}: Start again and opening a menu never flash the focus ring; the keyboard still shows it`, async () => {
      const { page, context } = await open(browser, query);
      await watchRing(page);
      await menu(page, 'File').click();
      await page.locator('[data-cmd=reset]').click();
      await page.waitForTimeout(600);
      assert.equal(await page.evaluate(() => !!document.activeElement.closest('.di-write')), true, 'Start again leaves focus in the text');
      assert.equal(await ringFrames(page), 0, 'no ring after Start again, chosen with the mouse');
      await menu(page, 'Format').click();
      await page.waitForTimeout(300);
      assert.equal(await ringFrames(page), 0, 'no ring while opening a menu');
      await page.keyboard.press('Escape');
      await page.locator('.di-write').click({ position: { x: 200, y: 200 } });
      await page.waitForTimeout(200);
      assert.equal(await ringFrames(page), 0, 'no ring after a click in the text');
      // From the keyboard: Start again by Enter in the File menu leaves the ring on the text, where focus went.
      await menu(page, 'File').focus();
      await page.keyboard.press('Enter');
      await page.locator('[data-cmd=reset]').focus();
      await page.keyboard.press('Enter');
      await page.waitForTimeout(600);
      assert.equal(await ringNow(page), true, 'the keyboard brought focus to the text: the ring shows');
      await menu(page, 'Format').click();
      await page.waitForTimeout(100);
      assert.equal(await ringNow(page), false, 'and goes when focus leaves');
      assert.deepEqual(page.errors, []);
      await context.close();
    });
  }
  for (const query of ['', '?tidy=off']) {
    const where = query ? 'the plain text box' : 'Tidy view';
    await check(`${where}: a dialog's buttons show no ring after the mouse, and one ring over the border from the keyboard`, async () => {
      const { page, context } = await open(browser, query);
      const ring = () => page.evaluate(() => { const a = document.activeElement, s = getComputedStyle(a); return { text: a.textContent, style: s.outlineStyle, offset: s.outlineOffset }; });
      const box = query ? page.locator('.di-source') : page.locator('.di-tidy-host .cm-content');
      await box.focus(); await page.keyboard.press('Control+End'); await page.keyboard.type('\n\nSaved words.');
      await page.locator('.di-head button', { hasText: /^Save$/ }).click();
      await page.waitForFunction(() => /version saved/i.test(document.querySelector('.di-status').textContent));
      await box.focus(); await page.keyboard.press('Control+End'); await page.keyboard.type(' Typed since.');
      await page.waitForFunction(() => document.querySelector('.di-head .di-revert').getAttribute('aria-disabled') === 'false');
      const revert = page.locator('.di-head .di-revert'), dialog = page.locator('.di-revert-dialog');
      await revert.click();
      await dialog.waitFor();
      await page.waitForTimeout(100);
      let r = await ring();
      assert.equal(r.text, 'Cancel', 'Cancel has the focus');
      assert.equal(r.style, 'none', 'opened with the mouse: no ring');
      assert.match(await dialog.textContent(), /saved at \d{1,2}:\d\d/, 'a time in the question');
      assert.doesNotMatch(await dialog.textContent(), /at 0\d:\d\d [AP]M/, 'no leading zero on a 12-hour clock');
      // Tab to Revert: now from the keyboard, one ring over its border.
      await page.keyboard.press('Tab');
      r = await ring();
      assert.equal(r.text, 'Revert');
      assert.equal(r.style, 'solid', 'Tab shows the ring');
      assert.equal(r.offset, '-1px', 'over the border, not outside it');
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      // Opened from the keyboard: Enter on the head's Revert.
      await revert.focus();
      await page.keyboard.press('Enter');
      await dialog.waitFor();
      r = await ring();
      assert.equal(r.text, 'Cancel');
      assert.equal(r.style, 'solid', 'opened from the keyboard: the ring shows');
      assert.equal(r.offset, '-1px');
      await page.keyboard.press('Escape');
      // Another dialog's buttons share the rule: Save a named version…, its Cancel clicked into focus, then Tab.
      await menu(page, 'File').click();
      await page.locator('[data-cmd=save-version]').click();
      const name = page.locator('.di-name-dialog');
      await name.waitFor();
      const cancel = name.locator('button', { hasText: /^Cancel$/ });
      await cancel.evaluate(b => b.focus());   // focus by script after the mouse chose the menu item
      r = await ring();
      assert.equal(r.style, 'none', 'Save a named version…: no ring on a button focused after the mouse');
      await page.keyboard.press('Tab');
      r = await ring();
      assert.equal(r.style, 'solid'); assert.equal(r.offset, '-1px');
      assert.deepEqual(page.errors, []);
      await context.close();
    });
  }
  await browser.close();
  const failed = results.filter(r => r[0] !== 'ok').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
