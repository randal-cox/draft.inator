// A browser check of the "open in another tab" bar, in headless Chromium (not part of `npm test`, which runs on Node
// alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8859 &
//   node test/browser/other-tab.check.cjs       (DRAFT_URL=… for another address)
// It needs Playwright (require('playwright')) with its Chromium. Two pages of the demo in one browser context (so
// they share a BroadcastChannel, as two tabs do), under the demo's strict Content Security Policy: both show the bar;
// closing one takes it away in the other (by its bye, and, for a tab that dies without one, within the timeout); a
// third tab brings it back; and OK hides it for the tabs open now, with a new tab showing it again.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8859/demo/editor/';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n     ')); }
}
async function tab(context, query = '') {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE + query, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  page.errors = errors;
  return page;
}
const note = page => page.locator('.di-tab-note');
const shown = async page => !(await note(page).evaluate(n => n.hidden));
const live = page => page.locator('[aria-live]').allTextContents().then(x => x.join(' '));

(async () => {
  const browser = await chromium.launch();

  await check('two tabs of one document: both show the bar; close one and it goes from the other; a third brings it back', async () => {
    const context = await browser.newContext({ viewport: { width: 1200, height: 800 } });
    const a = await tab(context);
    assert.equal(await shown(a), false, 'alone: no bar');
    const b = await tab(context);
    await a.waitForFunction(() => !document.querySelector('.di-tab-note').hidden, null, { timeout: 2000 });
    await b.waitForFunction(() => !document.querySelector('.di-tab-note').hidden, null, { timeout: 2000 });
    assert.match(await note(a).textContent(), /also open in another tab/);
    assert.equal(await note(a).getAttribute('role'), 'region');
    await b.close({ runBeforeUnload: true });   // a normal close: pagehide, and its bye
    await a.waitForFunction(() => document.querySelector('.di-tab-note').hidden, null, { timeout: 1500 });
    await a.waitForTimeout(100);   // announce() sets the live region's text a moment later
    assert.match(await live(a), /no longer open in another tab/, 'and screen readers are told');
    const c = await tab(context);
    await a.waitForFunction(() => !document.querySelector('.di-tab-note').hidden, null, { timeout: 2000 });
    assert.equal(await shown(c), true);
    await c.close({ runBeforeUnload: true });
    await a.waitForFunction(() => document.querySelector('.di-tab-note').hidden, null, { timeout: 1500 });
    assert.deepEqual(a.errors, []);
    await context.close();
  });

  await check('a tab that dies without a bye: the bar goes within the timeout (6 s)', async () => {
    const context = await browser.newContext({ viewport: { width: 1200, height: 800 } });
    const a = await tab(context);
    const b = await tab(context);
    await a.waitForFunction(() => !document.querySelector('.di-tab-note').hidden, null, { timeout: 2000 });
    // Silence b as a crash would: no pagehide, no bye, no more beats (its channel closes with it).
    await b.evaluate(() => { const C = BroadcastChannel.prototype; C.postMessage = function () {}; });
    const t0 = Date.now();
    await a.waitForFunction(() => document.querySelector('.di-tab-note').hidden, null, { timeout: 10000 });
    const took = Date.now() - t0;
    assert.ok(took >= 3000 && took <= 9000, `gone after about the timeout (${took} ms)`);
    assert.deepEqual(a.errors, []);
    await context.close();
  });

  await check('OK hides the bar for the tabs open now; a tab opened after that shows it again', async () => {
    const context = await browser.newContext({ viewport: { width: 1200, height: 800 } });
    const a = await tab(context);
    const b = await tab(context);
    await a.waitForFunction(() => !document.querySelector('.di-tab-note').hidden, null, { timeout: 2000 });
    await note(a).getByRole('button', { name: 'OK' }).click();
    assert.equal(await shown(a), false);
    await a.waitForTimeout(2500);   // b's beats don't bring it back
    assert.equal(await shown(a), false, 'stays hidden while the same tab is open');
    const c = await tab(context);
    await a.waitForFunction(() => !document.querySelector('.di-tab-note').hidden, null, { timeout: 2000 });
    await b.close(); await c.close({ runBeforeUnload: true });
    await a.waitForFunction(() => document.querySelector('.di-tab-note').hidden, null, { timeout: 1500 });
    assert.deepEqual(a.errors, []);
    await context.close();
  });

  await browser.close();
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
})();
