// A browser check of the close flow (file.close: Done, Save, and Discard changes…), in headless Chromium (not part of
// `npm test`, which runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8937 &
//   DRAFT_URL=http://localhost:8937/demo/editor/ node test/browser/close.check.cjs
// It needs Playwright (require('playwright')) with its Chromium. The demo's ?host=close is a pretend host that shows
// the editor in its dialog and logs each close (window.demoCloses). Checked: the head (Done primary and last, Save
// secondary, Discard changes… quiet, × in a dialog) and File; Done with nothing changed closes without a write or a
// version; Done after typing saves, then closes; a failed save keeps the editor open with the error; Save stays;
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
    assert.match(await head(page).locator('[data-cmd=discard]').getAttribute('class'), /di-subtle/);
    await page.locator('.di-menu-button', { hasText: /^File$/ }).click();
    const file = await page.locator('.di-menu:not([hidden]) [role=menuitem]').evaluateAll(bs => bs.map(b => b.textContent));
    assert.ok(file.includes('SaveCtrl+S'), file.join(' | '));
    assert.ok(file.includes('DoneCtrl+Enter'), file.join(' | '));
    assert.ok(file.includes('Discard changes…'), file.join(' | '));
    assert.deepEqual(page.errors, []);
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

  await check('a failed save keeps the editor open, with the error and the edits', async () => {
    const { page, context } = await open(browser, '?host=close&tidy=off');
    await page.evaluate(() => { document.getElementById('demo-fail-save').checked = true; });   // behind the host's modal dialog
    await typeAtEnd(page, '\n\nThese must survive.');
    const typed = await text(page);
    await page.keyboard.press('Control+Enter');
    await page.waitForFunction(() => /Not saved/.test(document.querySelector('.di-status').textContent));
    assert.match(await status(page), /pretend host refused/);
    assert.equal((await closes(page)).length, 0, 'not closed');
    assert.equal(await hostDialogOpen(page), true);
    assert.equal(await text(page), typed, 'the edits are there');
    // Then Done again (the box unchecked itself): saved and closed.
    await page.keyboard.press('Control+Enter');
    await page.waitForFunction(() => (window.demoCloses || []).length === 1);
    await context.close();
  });

  await check('Save saves and stays (⌘S as now)', async () => {
    const { page, context } = await open(browser, '?host=close&tidy=off');
    await typeAtEnd(page, '\n\nSaved, still editing.');
    await page.keyboard.press('Control+s');
    await page.waitForFunction(() => /version saved/i.test(document.querySelector('.di-status').textContent));
    assert.equal((await closes(page)).length, 0);
    assert.equal(await hostDialogOpen(page), true);
    await head(page).locator('[data-cmd=save]').click({ force: true });   // aria-disabled (nothing to save), still pressable: it says why
    await page.waitForFunction(() => /Nothing to save/.test(document.querySelector('.di-status').textContent));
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
    await page.keyboard.press('Control+Enter');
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
    await page.keyboard.press('Control+Enter');
    await page.waitForFunction(() => (window.demoCloses || []).length === 1);
    assert.equal((await closes(page))[0].length, typed.length, 'closed with the typed text, no line added');
    await context.close();
  });

  await browser.close();
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
})();
