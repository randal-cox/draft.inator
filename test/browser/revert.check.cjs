// A browser check of Revert, in headless Chromium (not part of `npm test`, which runs on Node alone). Serve the
// repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8879 &
//   DRAFT_URL=http://localhost:8879/demo/editor/ node test/browser/revert.check.cjs
// It needs Playwright (require('playwright')) with its Chromium. In the plain text box and in Tidy view: the head's
// Revert is dimmed before anything is saved; type, Save, type more; Revert (the button) asks first, and Cancel changes
// nothing; Revert puts the saved text back, and the list holds a "before revert" version with what was typed; Undo
// puts that back in one step, and Redo the Revert again (⌘⇧Z with Caps Lock on too); then Save a named version…,
// type, and File → Revert to a named version ▸ goes back to it. File → Revert to last save is dimmed when the text
// matches the last save.
const playwright = require('playwright');
const engine = playwright[process.env.BROWSER || 'chromium'];
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8879/demo/editor/';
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
const fileMenu = async page => { await page.locator('.di-menu-button', { hasText: /^File$/ }).click(); await page.waitForTimeout(250); };
const listed = page => page.evaluate(async () => (await window.draftEditor.versions.list({ limit: 50 })).items);

(async () => {
  const browser = await engine.launch();
  for (const query of ['?tidy=off', '']) {
    const label = query ? 'the plain text box' : 'Tidy view';
    await check(`${label}: type, save, type more, revert, and back to a named version`, async () => {
      const { page, context } = await open(browser, query);
      const button = page.locator('.di-head .di-revert');
      assert.equal(await button.getAttribute('aria-disabled'), 'true', 'nothing saved yet: dimmed');
      assert.match(await button.getAttribute('class'), /di-quiet/);
      assert.doesNotMatch(await button.getAttribute('class'), /di-primary/, 'never primary');
      const box = query ? page.locator('.di-source') : page.locator('.di-tidy-host .cm-content');
      await box.click(); await page.keyboard.press('Control+End');
      await page.keyboard.type('\n\nFirst saved words.');
      await page.locator('.di-head button', { hasText: /^Save$/ }).click();
      await page.waitForFunction(() => /version saved/i.test(document.querySelector('.di-status').textContent));
      const saved = await text(page);
      await page.waitForFunction(() => document.querySelector('.di-head .di-revert').getAttribute('aria-disabled') === 'true');
      await box.click(); await page.keyboard.press('Control+End');
      await page.keyboard.type(' Then words typed since.');
      await page.waitForFunction(() => document.querySelector('.di-head .di-revert').getAttribute('aria-disabled') === 'false');
      const typed = await text(page);

      await button.click();
      const dialog = page.locator('.di-revert-dialog');
      assert.equal(await dialog.isVisible(), true);
      assert.match(await dialog.textContent(), /Revert to the version saved at .+\?Your changes since then are kept as a version you can go back to\./);
      assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Cancel', 'Cancel has the focus');
      await page.keyboard.press('Enter');
      assert.equal(await dialog.isVisible(), false);
      assert.equal(await text(page), typed, 'Cancel changes nothing');

      await button.click();
      await dialog.locator('button', { hasText: /^Revert$/ }).click();
      await page.waitForFunction(() => /Reverted to/.test(document.querySelector('.di-status').textContent));
      assert.equal(await text(page), saved, 'the saved text is back');
      assert.match(await status(page), /Undo puts back what you had/);
      const items = await listed(page);
      const before = items.find(v => v.reason === 'before-revert');
      assert.ok(before, 'a “before revert” version');
      assert.equal(await page.evaluate(id => window.draftEditor.versions.read(id).then(r => r.text), before.id), typed, 'holding what was typed');
      assert.equal(items[0].kind, 'restored');
      await page.waitForFunction(() => document.querySelector('.di-head .di-revert').getAttribute('aria-disabled') === 'true');
      await fileMenu(page);
      assert.equal(await page.locator('[data-cmd=revert]').isDisabled(), true, 'File → Revert to last save is dimmed: the text matches it');
      await page.keyboard.press('Escape');

      await page.locator('.di-menu-button', { hasText: /^Edit$/ }).click();
      await page.locator('[data-cmd=undo]').click();
      await page.waitForTimeout(200);
      assert.equal(await text(page), typed, 'one Undo puts back what was typed');
      // Redo brings the reverted text back, and no further. The key goes as "z" with Shift held, as with Caps Lock on:
      // Tidy view read that as Undo, which took out the typing before the Revert too.
      await page.keyboard.press('Control+Shift+z');
      await page.waitForTimeout(200);
      assert.equal(await text(page), saved, 'Redo puts the reverted text back');
      await page.keyboard.press('Control+z');
      await page.waitForTimeout(200);
      assert.equal(await text(page), typed, 'and Undo the typing again');

      // Save a named version…, type, then File → Revert to a named version ▸.
      await fileMenu(page);
      await page.locator('[data-cmd=save-version]').click();
      await page.locator('.di-name-dialog input').fill('sent to the editor');
      await page.locator('.di-name-dialog button[type=submit]').click();
      await page.waitForFunction(() => /sent to the editor/.test(document.querySelector('.di-status').textContent));
      const named = await text(page);
      await box.click(); await page.keyboard.press('Control+End');
      await page.keyboard.type(' And a last sentence.');
      await page.waitForTimeout(300);
      await fileMenu(page);
      const sub = page.locator('.di-has-sub', { hasText: 'Revert to a named version' });
      await page.waitForFunction(() => { const b = [...document.querySelectorAll('.di-has-sub')].find(x => /Revert to a named version/.test(x.textContent)); return b && !b.disabled; });
      await sub.hover();
      const item = page.locator('[data-cmd^=revert-named-]', { hasText: 'sent to the editor' });
      await item.waitFor();
      await item.click();
      await dialog.waitFor();
      assert.match(await dialog.textContent(), /Revert to “sent to the editor”, saved at/);
      await dialog.locator('button', { hasText: /^Revert$/ }).click();
      await page.waitForFunction(() => /Reverted to “sent to the editor”/.test(document.querySelector('.di-status').textContent));
      assert.equal(await text(page), named, 'the named version’s text is back');
      assert.ok((await listed(page)).filter(v => v.reason === 'before-revert').length >= 2, 'and a second “before revert”');
      assert.deepEqual(page.errors, []);
      await context.close();
    });
  }
  await check('versions off: no Revert button and no Revert in File', async () => {
    const { page, context } = await open(browser, '?versions=off');
    assert.equal(await page.locator('.di-head .di-revert').count(), 0);
    assert.equal(await page.locator('[data-cmd=revert]').count(), 0);
    await context.close();
  });
  await browser.close();
  if (failed) { console.log(`${failed} failed`); process.exit(1); }
})();
