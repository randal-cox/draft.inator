// A browser check of the close flow (file.close: Done, Save, and Discard changes…), in headless Chromium (not part of
// `npm test`, which runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8937 &
//   DRAFT_URL=http://localhost:8937/demo/editor/ node test/browser/close.check.cjs
// It needs Playwright (require('playwright')) with its Chromium. The demo's ?host=close is a pretend host that shows
// the editor in its dialog and logs each close (window.demoCloses). Checked: the head (Done primary and last, Save
// secondary, Discard changes… a real quiet button, × in a dialog) and File; Save, Discard changes…, and Revert lit
// only when there is something to save, discard, or revert, following the text and a save (Done always on); Discard's
// keyboard-only focus ring; Done with nothing changed closes without a write or a version; Done after typing saves,
// then closes; a failed save keeps the editor open with the error and the text, reached as a person would (the host's
// "Fail saves" box clicked, Done clicked, double-clicked, and ⌘Enter; Randal, 30 Dec 2026: the old check set a
// one-shot box from script and pressed once, so it never saw a double-click's second click save again and close);
// Save stays;
// Discard changes… says what would be lost, Cancel changes nothing, and Discard keeps a "before discard" version,
// restores the opening text, and closes; Escape closes when clean, asks when not (Keep editing stays), and never in
// a page; ⌘Enter (Ctrl+Enter) is Done; a page reads "Back"; without close, Save alone, as before.
const playwright = require('playwright');
const engine = playwright[process.env.BROWSER || 'chromium'];
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8937/demo/editor/';
let failed = 0;
async function check(name, fn) {
  try { await fn(); console.log('ok   ' + name); }
  catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 5).join('\n     ')); }
}
async function open(browser, query) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(BASE + query, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  page.errors = errors;
  return { page, context };
}
const text = page => page.evaluate(() => window.draftEditor.text);
const status = page => page.locator('.di-status').textContent();
const closes = page => page.evaluate(() => window.demoCloses || []);
const listed = page => page.evaluate(async () => (await window.draftEditor.versions.list({ limit: 80 })).items);
const head = page => page.locator('.di-head');
const typeAtEnd = async (page, words) => {
  const box = page.locator('.di-source');
  await box.click(); await page.keyboard.press('Control+End');
  await page.keyboard.type(words);
};
const hostDialogOpen = page => page.evaluate(() => document.querySelector('.demo-close-dialog').open);

(async () => {
  const browser = await engine.launch();

  await check('the head and File: Done primary and last, Save secondary, Discard quiet, × in a dialog', async () => {
    const { page, context } = await open(browser, '?host=close&tidy=off');
    const names = await head(page).locator('button').evaluateAll(bs => bs.map(b => b.getAttribute('aria-label') || b.textContent));
    assert.deepEqual(names.slice(-4), ['Discard changes…', 'Save', 'Done', 'Close'], names.join(' | '));
    assert.match(await head(page).locator('[data-cmd=done]').getAttribute('class'), /di-primary/);
    assert.doesNotMatch(await head(page).locator('[data-cmd=save]').getAttribute('class'), /di-primary/, 'Save is not primary');
    const discard = head(page).locator('[data-cmd=discard]');
    assert.match(await discard.getAttribute('class'), /di-quiet/, 'a real button, Revert\'s look');
    const look = await discard.evaluate(b => { const s = getComputedStyle(b); return { border: s.borderTopStyle, width: parseFloat(s.borderTopWidth), color: s.borderTopColor }; });
    assert.ok(['solid', 'dashed'].includes(look.border) && look.width >= 1 && look.color !== 'rgba(0, 0, 0, 0)', 'it has a border, like the other buttons (dashed while dimmed): ' + JSON.stringify(look));
    await page.locator('.di-menu-button', { hasText: /^File$/ }).click();
    const file = await page.locator('.di-menu:not([hidden]) [role=menuitem]').evaluateAll(bs => bs.map(b => b.textContent));
    const MAC = process.platform === 'darwin';
    assert.ok(file.includes(MAC ? 'Save⌘S' : 'SaveCtrl+S'), file.join(' | '));
    assert.ok(file.includes(MAC ? 'Done⌘Enter' : 'DoneCtrl+Enter'), file.join(' | '));
    assert.ok(file.includes('Discard changes…'), file.join(' | '));
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Save, Discard changes…, and Revert follow the text; Done stays on', async () => {
    const { page, context } = await open(browser, '?host=close&tidy=off');
    const state = async () => page.evaluate(() => Object.fromEntries(['save', 'discard', 'revert', 'done'].map(id => {
      const b = document.querySelector(id === 'revert' ? '.di-head .di-revert' : `.di-head [data-cmd=${id}]`);
      return [id, { off: b.getAttribute('aria-disabled') === 'true', title: b.title, opacity: getComputedStyle(b).opacity }];
    })));
    let s = await state();
    assert.ok(s.save.off && s.discard.off && s.revert.off, 'all three dimmed at opening: ' + JSON.stringify(s));
    assert.equal(s.save.title, 'No changes since you opened this');
    assert.equal(s.discard.title, 'No changes since you opened this');
    assert.ok(Number(s.save.opacity) < 0.8 && Number(s.discard.opacity) < 0.8, 'visibly dimmed');
    assert.ok(!s.done.off && s.done.opacity === '1', 'Done is on');
    // File's item too; pressing the dimmed head button does nothing on the page (its tooltip says why).
    await page.locator('.di-menu-button', { hasText: /^File$/ }).click();
    assert.equal(await page.locator('.di-menu:not([hidden]) [data-cmd=discard]').isDisabled(), true);
    await page.keyboard.press('Escape');
    await head(page).locator('[data-cmd=discard]').click({ force: true });
    await page.waitForTimeout(150);
    assert.doesNotMatch(await page.locator('.di-saved').textContent(), /Nothing to discard/);
    assert.equal(await page.locator('.di-close-dialog').isVisible(), false, 'no question');
    assert.equal((await closes(page)).length, 0, 'not closed');
    // Typing lights Save and Discard (live, without waiting for a pause).
    await typeAtEnd(page, ' Lit.');
    s = await state();
    assert.ok(!s.save.off && !s.discard.off, 'lit after typing: ' + JSON.stringify(s));
    assert.equal(s.save.opacity, '1'); assert.equal(s.discard.opacity, '1');
    assert.match(s.discard.title, /^Go back to the text as it was when you opened it/);
    assert.ok(!s.revert.off, 'Revert lit too: back to the last save, the text as it was opened');
    assert.equal(s.revert.title, 'Go back to the text as you opened it');
    // After a save: Save dims (since your last save), Discard stays lit (it goes back to the opening text).
    await page.keyboard.press('ControlOrMeta+s');
    await page.waitForFunction(() => /version saved/i.test(document.querySelector('.di-status').textContent));
    await page.waitForTimeout(400);
    s = await state();
    assert.ok(s.save.off, 'Save dimmed after the save'); assert.equal(s.save.title, 'No changes since your last save');
    assert.ok(!s.discard.off, 'Discard still lit');
    assert.ok(s.revert.off, 'Revert dimmed: the text is the saved version');
    // More typing: Save and Revert light.
    await typeAtEnd(page, ' More.');
    await page.waitForFunction(() => document.querySelector('.di-head .di-revert').getAttribute('aria-disabled') === 'false');
    s = await state();
    assert.ok(!s.save.off && !s.discard.off && !s.revert.off, 'all lit: ' + JSON.stringify(s));
    // Typed back to the opening text: Discard dims again.
    await page.evaluate(() => { window.draftEditor.focus(); });
    for (let i = 0; i < ' Lit. More.'.length; i++) await page.keyboard.press('Backspace');
    await page.waitForTimeout(200);
    s = await state();
    assert.ok(s.discard.off, 'back to the opening text: nothing to discard');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Discard changes…: keyboard-focusable, with the ring from the keyboard only', async () => {
    const { page, context } = await open(browser, '?host=close&tidy=off');
    await typeAtEnd(page, ' x');
    const ring = () => page.evaluate(() => { const b = document.activeElement; const s = getComputedStyle(b); return { cmd: b.dataset.cmd, ring: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 }; });
    // From the keyboard: Shift+Tab back from Save reaches it, with the ring.
    await head(page).locator('[data-cmd=save]').focus();
    await page.keyboard.press('Shift+Tab');
    let r = await ring();
    assert.equal(r.cmd, 'discard'); assert.ok(r.ring, 'the ring from the keyboard');
    // With the mouse: no ring (Cancel the question it opens, then look at a click's focus without it).
    await page.mouse.click(10, 10);
    const box = await head(page).locator('[data-cmd=discard]').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
    r = await ring();
    assert.notEqual(r.cmd, 'discard', 'a press leaves the focus where it was, so there is no ring on the button');
    await page.mouse.up();
    await page.locator('.di-close-dialog').waitFor({ state: 'visible' });
    await context.close();
  });

  await check('Done with nothing changed: closes, without a write or a version', async () => {
    const { page, context } = await open(browser, '?host=close&tidy=off');
    const before = (await listed(page)).filter(v => v.kind === 'saved').length;
    await head(page).locator('[data-cmd=done]').click();
    await page.waitForFunction(() => (window.demoCloses || []).length === 1);
    assert.equal((await closes(page))[0].reason, 'done');
    assert.equal(await hostDialogOpen(page), false, 'the host closed its dialog');
    assert.equal((await listed(page)).filter(v => v.kind === 'saved').length, before, 'no saved version');
    assert.doesNotMatch(await page.locator('.demo-close-log').textContent(), /save:/, 'no host save');
    await context.close();
  });

  await check('Done after typing: saves, then closes; a second click meanwhile does nothing more', async () => {
    const { page, context } = await open(browser, '?host=close&tidy=off');
    await typeAtEnd(page, '\n\nWords for Done.');
    const done = head(page).locator('[data-cmd=done]');
    await done.click(); await done.click({ force: true }).catch(() => {});
    await page.waitForFunction(() => (window.demoCloses || []).length >= 1);
    await page.waitForTimeout(400);
    assert.equal((await closes(page)).length, 1, 'closed once');
    const log = await page.locator('.demo-close-log').textContent();
    assert.equal((log.match(/save: \d/g) || []).length, 1, 'saved once: ' + log);
    assert.ok(log.indexOf('close:') < log.indexOf('save:'), 'the save came first (the log is newest first)');
    assert.ok((await listed(page)).some(v => v.kind === 'saved'), 'a saved version');
    await context.close();
  });

  await check('a failed save keeps the editor open, with the error and the edits (clicked, double-clicked, ⌘Enter)', async () => {
    const { page, context } = await open(browser, '?host=close&tidy=off');
    // As a person would: the host's "Fail saves" box, in its bar inside the dialog, clicked.
    await page.locator('.demo-close-dialog label[for=demo-fail-save]').click();
    assert.equal(await page.isChecked('#demo-fail-save'), true);
    await typeAtEnd(page, '\n\nThese must survive.');
    const typed = await text(page);
    const done = head(page).locator('[data-cmd=done]');
    const refusals = () => page.evaluate(() => (document.querySelector('.demo-close-log').textContent.match(/save: refused/g) || []).length);
    let seen = 0;
    const stillOpen = async how => {
      await page.waitForFunction(n => (document.querySelector('.demo-close-log').textContent.match(/save: refused/g) || []).length > n, seen);
      seen = await refusals();
      await page.waitForFunction(() => !document.querySelector('.di-head [data-cmd=done]').disabled);
      await page.waitForTimeout(600);   // the host's close takes 150 ms: long enough to have closed, had it been called
      assert.match(await status(page), /pretend host refused/, how + ': ' + await status(page));
      assert.equal((await closes(page)).length, 0, how + ': close never called');
      assert.equal(await hostDialogOpen(page), true, how + ': still open');
      assert.doesNotMatch(await page.locator('.demo-close-log').textContent(), /close:/, how + ': the host heard no close');
      assert.equal(await text(page), typed, how + ': the edits are there');
      // The focus stays in the editor (a disabled Done once pushed it to the host's dialog, so ⌘Enter reached nobody).
      assert.equal(await page.evaluate(() => !!document.activeElement.closest('.di-editor')), true, how + ': the focus is still in the editor');
    };
    await done.click();
    await stillOpen('clicked');
    // A double-click, its second click after the failed save gave the button back (Randal's case).
    await done.click(); await page.waitForTimeout(120); await done.click({ clickCount: 2, delay: 0 }).catch(() => {});
    await stillOpen('double-clicked');
    await done.dblclick();
    await stillOpen('dblclick');
    await page.keyboard.press('ControlOrMeta+Enter');
    await stillOpen('⌘Enter');
    // A host that fails once (the box unchecks itself at the refusal, as the old one-shot box did): a double-click's
    // second click is not a second press, so it doesn't save again and close.
    await page.evaluate(() => {
      const box = document.getElementById('demo-fail-save'), log = document.querySelector('.demo-close-log');
      const watch = new MutationObserver(() => { if (/save: refused/.test(log.firstChild?.textContent || '')) { box.checked = false; watch.disconnect(); } });
      watch.observe(log, { childList: true });
    });
    await done.dblclick();
    await stillOpen('double-clicked, failing once');
    assert.equal(await page.isChecked('#demo-fail-save'), false);
    await page.locator('.demo-close-dialog label[for=demo-fail-save]').click();   // on again, for the check below
    // Unchecked: Done saves and closes.
    await page.locator('.demo-close-dialog label[for=demo-fail-save]').click();
    await done.click();
    await page.waitForFunction(() => (window.demoCloses || []).length === 1);
    assert.equal(await hostDialogOpen(page), false);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Save saves and stays (⌘S as now)', async () => {
    const { page, context } = await open(browser, '?host=close&tidy=off');
    await typeAtEnd(page, '\n\nSaved, still editing.');
    await page.keyboard.press('ControlOrMeta+s');
    await page.waitForFunction(() => /version saved/i.test(document.querySelector('.di-status').textContent));
    assert.equal((await closes(page)).length, 0);
    assert.equal(await hostDialogOpen(page), true);
    const before = await page.locator('.di-saved').textContent();
    await head(page).locator('[data-cmd=save]').click({ force: true });   // dimmed (nothing to save): nothing changes on the page
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.di-saved').textContent(), before);
    await context.close();
  });

  await check('Discard changes…: says what would be lost, Cancel changes nothing, Discard keeps a version, restores, and closes', async () => {
    const { page, context } = await open(browser, '?host=close&tidy=off');
    const opening = await text(page);
    await typeAtEnd(page, '\n\nThree words more.');
    const typed = await text(page);
    await head(page).locator('[data-cmd=discard]').click();
    const dialog = page.locator('.di-close-dialog');
    await dialog.waitFor({ state: 'visible' });
    assert.match(await dialog.textContent(), /Discard your changes\?/);
    assert.match(await dialog.textContent(), /Your changes since \d{1,2}:\d{2}\s?[AP]M: 3 words added\./);
    assert.match(await dialog.textContent(), /before discard/);
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Cancel', 'Cancel has the focus');
    await page.keyboard.press('Enter');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await text(page), typed, 'Cancel: nothing changed');
    assert.equal((await closes(page)).length, 0);
    // From File this time.
    await page.locator('.di-menu-button', { hasText: /^File$/ }).click();
    await page.locator('.di-menu:not([hidden]) [data-cmd=discard]').click();
    await dialog.locator('button', { hasText: /^Discard changes$/ }).click();
    await page.waitForFunction(() => (window.demoCloses || []).length === 1);
    const c = (await closes(page))[0];
    assert.equal(c.reason, 'discard');
    assert.equal(c.length, opening.length);
    assert.equal(await text(page), opening, 'the opening text is back');
    const kept = (await listed(page)).find(v => v.reason === 'before-discard');
    assert.ok(kept, 'a “before discard” version');
    const keptText = await page.evaluate(async id => (await window.draftEditor.versions.read(id)).text, kept.id);
    assert.equal(keptText, typed, 'it holds what was typed');
    await context.close();
  });

  await check('Escape in a dialog: closes when clean; asks when not, and Keep editing stays', async () => {
    const { page, context } = await open(browser, '?host=close&tidy=off');
    await typeAtEnd(page, '\n\nNot saved yet.');
    await page.keyboard.press('Escape');
    const dialog = page.locator('.di-close-dialog');
    await dialog.waitFor({ state: 'visible' });
    assert.match(await dialog.textContent(), /aren’t saved/);
    const choices = await dialog.locator('.di-actions button').evaluateAll(bs => bs.map(b => b.textContent));
    assert.deepEqual(choices, ['Keep editing', 'Discard changes', 'Done']);
    await page.keyboard.press('Enter');   // Keep editing has the focus
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await hostDialogOpen(page), true, 'still open');
    assert.equal((await closes(page)).length, 0);
    // The × asks the same; Done there saves and closes.
    await head(page).locator('.di-close-x').click();
    await dialog.waitFor({ state: 'visible' });
    await dialog.locator('button', { hasText: /^Done$/ }).click();
    await page.waitForFunction(() => (window.demoCloses || []).length === 1);
    assert.equal(await hostDialogOpen(page), false);
    // Open again: clean now, so Escape closes at once.
    await page.locator('.demo-close-edit').click();
    await page.locator('.di-source').click();
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => (window.demoCloses || []).length === 2);
    assert.equal((await closes(page))[1].reason, 'done');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('a page: Done reads Back, Escape closes nothing, no ×', async () => {
    const { page, context } = await open(browser, '?host=close&context=page&tidy=off');
    assert.equal(await head(page).locator('[data-cmd=done]').textContent(), 'Back');
    assert.equal(await head(page).locator('.di-close-x').count(), 0);
    await typeAtEnd(page, ' More.');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.di-close-dialog').isVisible(), false);
    assert.equal((await closes(page)).length, 0);
    await head(page).locator('[data-cmd=done]').click();
    await page.waitForFunction(() => (window.demoCloses || []).length === 1);
    assert.equal(await page.locator('.demo-close-shell').isHidden(), true, 'the host went back to its list');
    await context.close();
  });

  await check('without close: Save alone, primary, as before; no Done, no Discard', async () => {
    const { page, context } = await open(browser, '?tidy=off');
    assert.equal(await head(page).locator('[data-cmd=done], [data-cmd=discard], .di-close-x').count(), 0);
    const save = head(page).locator('button', { hasText: /^Save$/ });
    assert.match(await save.getAttribute('class'), /di-primary/);
    await page.locator('.di-menu-button', { hasText: /^File$/ }).click();
    assert.equal(await page.locator('.di-menu:not([hidden]) [data-cmd=done], .di-menu:not([hidden]) [data-cmd=discard]').count(), 0);
    await page.keyboard.press('Escape');
    await typeAtEnd(page, ' x');
    await page.keyboard.press('ControlOrMeta+Enter');
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.di-close-dialog').count(), 0);
    await context.close();
  });

  await check('Tidy view: ⌘Enter is Done, not a new line', async () => {
    const { page, context } = await open(browser, '?host=close');
    const box = page.locator('.di-tidy-host .cm-content');
    await box.click(); await page.keyboard.press('Control+End');
    await page.keyboard.type(' Tidy words.');
    const typed = await text(page);
    await page.keyboard.press('ControlOrMeta+Enter');
    await page.waitForFunction(() => (window.demoCloses || []).length === 1);
    assert.equal((await closes(page))[0].length, typed.length, 'closed with the typed text, no line added');
    await context.close();
  });

  await browser.close();
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
})();
