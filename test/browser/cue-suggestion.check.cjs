// A browser check of suggested cues (#122), in headless Chromium (not part of `npm test`, which runs on Node alone).
// Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8810 &
//   node test/browser/cue-suggestion.check.cjs     (DRAFT_URL=… for another address; CUE_SHOT=file.png for pictures)
// It needs Playwright (require('playwright')) with its Chromium. In the plain text box and in Tidy view: new works
// change nothing in the text; a changed description refreshes the generated cue and keeps the writer's own; the form
// offers the suggestion and opening it changes nothing; Use suggestion and Keep mine; Check the cues with Use, Use
// all, Keep all, and Undo; no console errors. Synthetic works only.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const BASE = process.env.DRAFT_URL || 'http://localhost:8810/demo/editor/';
const SHOT = process.env.CUE_SHOT || '';
(async () => {
  const browser = await chromium.launch();
  const results = [];
  const check = async (name, fn) => { try { await fn(); results.push('ok   ' + name); } catch (e) { results.push('FAIL ' + name + '\n   ' + String(e.stack || e).split('\n').slice(0, 3).join('\n   ')); } };
  for (const tidy of ['off', 'on']) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(BASE + '?versions=off' + (tidy === 'off' ? '&tidy=off' : ''), { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.draftEditor);
    await page.evaluate(() => window.draftEditor.ready);
    const TEXT = 'Tides of practice shape the rite {cite smith-2024-tides | cue:"Smith 2024" | locator:12}, and later work agrees {cite okafor-2019-masks | cue:"Okafor 2019"}. Typed by DOI {cite doi:10.5555/12345678}.\n';
    await page.evaluate(t => { window.draftEditor.text = t; }, TEXT);
    // Synthetic works join the list, as a host's build would give them.
    const res = await page.evaluate(() => window.draftEditor.updateWorks([
      { id: 'smith-2024-tides', note: 'Smith & Lee, 2024', title: 'Tides of practice', year: 2024 },
      { id: 'okafor-2019-masks', note: 'Okafor 2019', title: 'Masks and makers', year: 2019 }]));
    await check(`[tidy ${tidy}] new works: nothing refreshed, text unchanged`, async () => {
      assert.deepEqual(res, { refreshed: 0, suggested: 1 });
      assert.equal(await page.evaluate(() => window.draftEditor.text), TEXT);
    });
    await check(`[tidy ${tidy}] the bar offers Review cues`, async () => {
      await page.waitForSelector('.di-cues:not([hidden])');
      const t = await page.textContent('.di-cues');
      assert.match(t, /1 citation has a suggested cue, such as “Smith & Lee, 2024” for “Smith 2024”/);
    });
    await check(`[tidy ${tidy}] a description change refreshes the generated cue silently, keeps the own one`, async () => {
      const r = await page.evaluate(() => window.draftEditor.updateWorks([{ id: 'okafor-2019-masks', note: 'Okafor, 2019', title: 'Masks and makers' }]));
      assert.deepEqual(r, { refreshed: 1, suggested: 1 });
      const text = await page.evaluate(() => window.draftEditor.text);
      assert.ok(text.includes('{cite okafor-2019-masks | cue:"Okafor, 2019"}'));
      assert.ok(text.includes('cue:"Smith 2024" | locator:12'));
    });
    if (tidy === 'off') {
      await check('the form shows the suggestion; opening changes nothing; screenshot', async () => {
        await page.evaluate(() => { const s = document.querySelector('.di-source'); const at = s.value.indexOf('smith-2024'); s.focus(); s.setSelectionRange(at, at); });
        await page.keyboard.press('Control+e');
        await page.waitForSelector('dialog[open] .di-suggest');
        const t = await page.textContent('dialog[open] .di-suggest');
        assert.match(t, /Suggested cue: Smith & Lee, 2024/);
        assert.match(t, /Your cue: “Smith 2024”/);
        assert.equal(await page.textContent('dialog[open] output'), '{cite smith-2024-tides | cue:"Smith 2024" | locator:12}');
        assert.equal(await page.getAttribute('dialog[open] button[type=submit]', 'aria-disabled'), 'true');
        if (SHOT) await page.locator('dialog[open]').screenshot({ path: SHOT });
      });
      await check('Use suggestion changes only the cue, and Save writes it', async () => {
        await page.click('dialog[open] .di-suggest button:has-text("Use suggestion")');
        assert.equal(await page.textContent('dialog[open] output'), '{cite smith-2024-tides | cue:"Smith & Lee, 2024" | locator:12}');
        assert.equal(await page.locator('dialog[open] .di-suggest').count(), 0);
        await page.click('dialog[open] button[type=submit]');
        const text = await page.evaluate(() => window.draftEditor.text);
        assert.ok(text.includes('{cite smith-2024-tides | cue:"Smith & Lee, 2024" | locator:12}'));
        await page.waitForSelector('.di-cues[hidden]', { state: 'attached' });
      });
      await check('Keep mine in the form is remembered, without touching the page', async () => {
        await page.evaluate(t => { window.draftEditor.text = t; }, TEXT.replace('Okafor 2019', 'Okafor, 2019'));
        await page.evaluate(() => { const s = document.querySelector('.di-source'); const at = s.value.indexOf('smith-2024'); s.focus(); s.setSelectionRange(at, at); });
        await page.keyboard.press('Control+e');
        await page.click('dialog[open] .di-suggest button:has-text("Keep mine")');
        assert.equal(await page.locator('dialog[open] .di-suggest').count(), 0);
        await page.click('dialog[open] button:has-text("Cancel")');
        const kept = await page.evaluate(() => localStorage.getItem('draft-inator:cues-kept'));
        assert.match(kept, /Smith 2024/);
        await page.evaluate(() => window.draftEditor.text = window.draftEditor.text + ' ');
        await page.waitForTimeout(600);
        assert.ok(await page.locator('.di-cues').isHidden(), 'not offered again');
        await page.evaluate(() => localStorage.removeItem('draft-inator:cues-kept'));
      });
    }
    await check(`[tidy ${tidy}] Check the cues: Use all, one undo step; Keep all; keyboard`, async () => {
      await page.evaluate(() => localStorage.removeItem('draft-inator:cues-kept'));
      const T2 = 'A {cite smith-2024-tides | cue:"Smith 2024"} and B {cite okafor-2019-masks | cue:"Okafor 2019" | locator:3}.\n';
      await page.evaluate(t => { window.draftEditor.text = t; }, T2);
      await page.evaluate(() => window.draftEditor.updateWorks([]));
      await page.waitForSelector('.di-cues:not([hidden])');
      await page.click('.di-cues button:has-text("Review cues")');
      await page.waitForSelector('dialog.di-cue-dialog[open]');
      assert.equal(await page.locator('.di-cue-item').count(), 2);
      const focused = await page.evaluate(() => document.activeElement.textContent);
      assert.equal(focused, 'Use', 'focus on the first Use');
      if (tidy === 'off' && SHOT) await page.locator('dialog.di-cue-dialog').screenshot({ path: SHOT.replace('.png', '-review.png') });
      await page.click('dialog.di-cue-dialog button:has-text("Use all")');
      const text = await page.evaluate(() => window.draftEditor.text);
      assert.equal(text, 'A {cite smith-2024-tides | cue:"Smith & Lee, 2024"} and B {cite okafor-2019-masks | cue:"Okafor, 2019" | locator:3}.\n');
      assert.equal(await page.locator('dialog.di-cue-dialog').count(), 0);
      // Keep all
      await page.evaluate(t => { window.draftEditor.text = t; }, T2);
      await page.evaluate(() => window.draftEditor.updateWorks([]));
      await page.click('.di-cues button:has-text("Review cues")');
      await page.click('dialog.di-cue-dialog button:has-text("Keep all")');
      assert.equal(await page.evaluate(() => window.draftEditor.text), T2);
      await page.evaluate(() => window.draftEditor.updateWorks([]));
      assert.ok(await page.locator('.di-cues').isHidden());
      await page.evaluate(() => localStorage.removeItem('draft-inator:cues-kept'));
    });
    await check(`[tidy ${tidy}] Use one, then Undo`, async () => {
      const T2 = 'A {cite smith-2024-tides | cue:"Smith 2024"}.\n';
      await page.evaluate(t => { window.draftEditor.text = t; }, T2);
      await page.evaluate(() => window.draftEditor.updateWorks([]));
      await page.click('.di-cues button:has-text("Review cues")');
      await page.click('dialog.di-cue-dialog .di-cue-use');
      assert.equal(await page.evaluate(() => window.draftEditor.text), 'A {cite smith-2024-tides | cue:"Smith & Lee, 2024"}.\n');
      await page.keyboard.press('Control+z');
      await page.waitForTimeout(200);
      assert.equal(await page.evaluate(() => window.draftEditor.text), T2);
    });
    await check(`[tidy ${tidy}] no console errors`, async () => assert.deepEqual(errors, []));
    await context.close();
  }
  await browser.close();
  console.log(results.join('\n'));
  const failed = results.filter(r => r.startsWith('FAIL')).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})();
