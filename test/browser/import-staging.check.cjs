// A browser check of what an import does when the site can't keep its new works (docs/data-contract.md, "What the host
// keeps at save"): nothing in the article changes, and the writer is told. Not part of `npm test`.
//   NO_OPEN=1 node scripts/serve.js 8810 &
//   BROWSER=webkit node test/browser/import-staging.check.cjs     (chromium by default; DRAFT_URL=… for another address)
// Synthetic works only.
const pw = require('playwright');
const assert = require('node:assert/strict');
const BASE = process.env.DRAFT_URL || 'http://localhost:8810/demo/editor/';
const TEXT = 'Ferries mattered (Alder, 1991).\n\n## References\n\nAlder, R. (1991). Salt and rope on the northern ferries. Harbor Press.\n', ALONE = 'Ferries mattered (Birch, 1984).\n';
(async () => {
  const browser = await pw[process.env.BROWSER || 'chromium'].launch();
  const results = [], errors = [];
  const open = async start => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US' })).newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror', e => errors.push(e.message));
    // The demo's own onRecords, handed to the test.
    await page.route('**/demo/editor/editor.mjs*', async route => {
      const r = await route.fetch(), body = await r.text(), at = body.replace(/onRecords: records => console\.info\(.*\)\n/, 'onRecords: (...a) => window.keepWorks(...a)\n');
      assert.notEqual(at, body, 'the demo still has an onRecords to replace');
      await route.fulfill({ response: r, body: at });
    });
    await page.addInitScript(() => { window.calls = []; window.keepWorks = records => { window.calls.push({ n: records.length, text: window.draftEditor.text }); return window.answer?.(); }; });
    await page.goto(BASE + '?versions=off', { waitUntil: 'networkidle' });
    await page.evaluate(async t => { await window.draftEditor.ready; window.draftEditor.text = t; }, start.slice(0, -1));
    await page.locator('.di-source').click(); await page.keyboard.press('Control+End'); await page.keyboard.press('Meta+ArrowDown');
    await page.keyboard.type('\n');   // typed, as a writer would: the bar looks
    assert.equal(await page.evaluate(() => window.draftEditor.text), start);
    await page.locator('.di-typed').waitFor({ state: 'visible' });
    return page;
  };
  const text = page => page.evaluate(() => window.draftEditor.text);
  const calls = page => page.evaluate(() => window.calls);
  const toApply = async page => {
    await page.locator('.di-typed').getByRole('button', { name: 'Import citations' }).click();
    const d = page.locator('dialog.di-import');
    await d.waitFor();
    const keep = d.locator('#di-import-refs input[type=radio], .di-import-refs input[type=radio]').last();
    if (await keep.count()) await keep.check();
    const go = d.locator('.di-actions button.di-primary');
    await page.waitForFunction(() => { const b = document.querySelector('dialog.di-import .di-actions button.di-primary'); return b && !b.disabled; }, null, { timeout: 5000 });
    return { d, go };
  };
  const check = async (name, fn, start = TEXT) => {
    let page;
    try { page = await open(start); await fn(page); results.push('ok   ' + name); }
    catch (e) { results.push('FAIL ' + name + '\n     ' + String(e.stack || e).split('\n').slice(0, 5).join('\n     ')); }
    await page?.context().close();
  };
  const FAILS = { 'the site throws': () => { throw new Error('no room'); }, 'the site refuses later': () => new Promise((_, no) => setTimeout(() => no(new Error('no room')), 150)) };
  for (const [how, answer] of Object.entries(FAILS)) {
    await check(`Import citations, and ${how}: the article is unchanged, and the dialog stays open and says so`, async page => {
      await page.evaluate(`window.answer = ${answer}`);
      const { d, go } = await toApply(page);
      await go.click(); await page.waitForTimeout(400);
      assert.equal((await calls(page)).length, 1);
      assert.equal(await text(page), TEXT);
      assert.ok(await d.isVisible(), 'still open');
      assert.match(await d.locator('.di-error').textContent(), /couldn’t keep the new works.*no room.*Nothing was changed/i);
      await page.evaluate(() => { window.answer = null; });   // and it can be tried again
      await go.click(); await page.waitForTimeout(200);
      assert.match(await text(page), /\{cite /); assert.ok(await d.isHidden());
    });
    await check(`Save without importing, and ${how}: the article is unchanged, and the bar says so`, async page => {
      await page.evaluate(`window.answer = ${answer}`);
      await page.getByRole('button', { name: 'Save without importing' }).click(); await page.waitForTimeout(400);
      assert.equal((await calls(page)).length, 1);
      assert.equal(await text(page), ALONE);
      assert.match(await page.locator('.di-done:visible, .di-bar:visible').allTextContents().then(a => a.join(' ')), /couldn’t keep.*no room.*Nothing was changed/i);
      assert.ok(await page.locator('.di-typed').isVisible(), 'the citation still counts as typed');
    }, ALONE);
  }
  await check('The site takes its time: the works go first, then the text, in one step to undo', async page => {
    await page.evaluate(() => { window.answer = () => new Promise(ok => { window.done = ok; }); });
    const { d, go } = await toApply(page);
    await go.click(); await page.waitForTimeout(150);
    assert.equal(await text(page), TEXT, 'not before the site has them');
    assert.ok(await go.isDisabled(), 'not twice');
    await page.evaluate(() => window.done()); await page.waitForTimeout(250);
    assert.ok(await d.isHidden());
    assert.match(await text(page), /\{cite /);
    const c = await calls(page); assert.deepEqual([c.length, c[0].n, c[0].text], [1, 1, TEXT]);
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z'); await page.waitForTimeout(100);
    assert.equal(await text(page), TEXT, 'one Undo');
  });
  await check('Canceled while the site is busy: nothing changes when it answers', async page => {
    await page.evaluate(() => { window.answer = () => new Promise(ok => { window.done = ok; }); });
    const { d, go } = await toApply(page);
    await go.click(); await d.getByRole('button', { name: 'Cancel' }).click();
    await page.evaluate(() => window.done()); await page.waitForTimeout(250);
    assert.equal(await text(page), TEXT);
  });
  results.push(errors.length ? 'FAIL no errors\n     ' + errors.slice(0, 4).join('\n     ') : 'ok   no errors');
  await browser.close();
  console.log(results.join('\n'));
  if (results.some(r => r.startsWith('FAIL'))) process.exit(1);
  console.log('\nall passed');
})();
