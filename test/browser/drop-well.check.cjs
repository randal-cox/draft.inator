// A browser check of the Figure dialog's drop well (src/editor/forms.js, DraftForms.dropWell), in headless Chromium
// (not part of `npm test`). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8925 &
//   DRAFT_URL=http://localhost:8925/demo/editor/ node test/browser/drop-well.check.cjs
// It needs Playwright with its Chromium. The well is a dashed zone with a real button (Upload an image) that opens the
// file picker, keyboard included; dragging files over it shows the drag-over state; a dropped image goes through the
// same upload as a chosen one (the host's images.import and its "Importing…" on ?host=seams); a file that isn't an
// image is refused with a clear message and nothing changes; a file dropped elsewhere in the dialog opens nothing.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8925/demo/editor/';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 6).join('\n     ')); }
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
const menu = (page, name) => page.locator('.di-menubar > .di-view > .di-menu-button', { hasText: name });
async function insertFigure(page) {
  await page.locator('.di-source').click();
  await page.keyboard.press('Control+End');
  await menu(page, 'Insert').click();
  await page.locator('[data-cmd=figure]').first().click();
  const dialog = page.locator('dialog.di-jsfig-dialog[open]');
  await dialog.waitFor();
  return dialog;
}
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
// Fire a drag of files at the element `selector` matches, as the browser does: dragenter, dragover, then drop (or
// dragleave). Returns whether the drop's default (the browser opening the file) was prevented.
function drag(page, selector, files, { end = 'drop' } = {}) {
  return page.evaluate(({ selector, files, end, PNG }) => {
    const target = document.querySelector(selector);
    const dt = new DataTransfer();
    for (const f of files) {
      const bytes = f.png ? Uint8Array.from(atob(PNG), c => c.charCodeAt(0)) : new TextEncoder().encode('not an image');
      dt.items.add(new File([bytes], f.name, { type: f.type }));
    }
    const fire = type => { const e = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }); target.dispatchEvent(e); return e; };
    fire('dragenter'); const over = fire('dragover');
    const overState = document.querySelector('.di-drop-well').classList.contains('di-drag-over');
    if (end === 'none') return { overPrevented: over.defaultPrevented, overState };
    const last = fire(end);
    return { overPrevented: over.defaultPrevented, overState, prevented: last.defaultPrevented,
      after: document.querySelector('.di-drop-well').classList.contains('di-drag-over') };
  }, { selector, files, end, PNG });
}

(async () => {
  const browser = await chromium.launch();

  await check('the well: a dashed zone with a real button that opens the file picker, by click and by keyboard', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    const dialog = await insertFigure(page);
    const well = dialog.locator('.image-field .di-drop-well');
    assert.equal(await well.count(), 1);
    assert.equal(await well.evaluate(w => getComputedStyle(w).borderStyle), 'dashed');
    const button = well.locator('button.di-drop-button');
    assert.equal(await button.innerText(), 'Upload an image');
    assert.equal(await button.getAttribute('type'), 'button');
    assert.match(await page.locator('#' + await button.getAttribute('aria-describedby')).innerText(), /or drop an image here/);
    const input = well.locator('input[type=file]');
    assert.equal(await input.getAttribute('tabindex'), '-1', 'the button, not the hidden input, takes the focus');
    const [byClick] = await Promise.all([page.waitForEvent('filechooser'), button.click()]);
    assert.ok(byClick);
    await button.focus();
    const [byKey] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Enter')]);
    await byKey.setFiles({ name: 'keyed.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    await page.waitForFunction(() => document.querySelector('dialog.di-jsfig-dialog .image-field select').value === '/uploads/keyed.png');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('dragging files over the well shows the drag-over state; leaving clears it; a dropped image is uploaded', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    await insertFigure(page);
    const left = await drag(page, 'dialog.di-jsfig-dialog .di-drop-well', [{ name: 'a.png', type: 'image/png', png: true }], { end: 'dragleave' });
    assert.equal(left.overPrevented, true, 'the well accepts the drag');
    assert.equal(left.overState, true, 'drag-over state shown');
    assert.equal(left.after, false, 'and cleared on leaving');
    assert.match(await page.locator('dialog.di-jsfig-dialog .di-drop-hint').innerText(), /or drop an image here/);
    const shot = await drag(page, 'dialog.di-jsfig-dialog .di-drop-well', [{ name: 'dropped photo.png', type: 'image/png', png: true }], { end: 'none' });
    assert.equal(shot.overState, true);
    assert.match(await page.locator('dialog.di-jsfig-dialog .di-drop-hint').innerText(), /Drop to upload/);
    const r = await drag(page, 'dialog.di-jsfig-dialog .di-drop-well', [{ name: 'dropped photo.png', type: 'image/png', png: true }]);
    assert.equal(r.prevented, true, 'the browser doesn’t open the file');
    assert.equal(r.after, false);
    await page.waitForFunction(() => document.querySelector('dialog.di-jsfig-dialog .image-field select').value === '/uploads/dropped-photo.png');
    assert.match(await page.locator('dialog.di-jsfig-dialog .di-jsfig-shown img').getAttribute('src'), /^blob:/);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('a dropped file that isn’t an image is refused with a clear message, and the image stays as it was', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    const dialog = await insertFigure(page);
    const before = await dialog.locator('.image-field select').inputValue();
    const r = await drag(page, 'dialog.di-jsfig-dialog .di-drop-well', [{ name: 'paper.pdf', type: 'application/pdf' }]);
    assert.equal(r.prevented, true);
    assert.match(await dialog.locator('.di-import-note[role=alert]').innerText(), /^paper\.pdf isn’t an image\. Drop or choose an image file/);
    assert.equal(await dialog.locator('.image-field select').inputValue(), before);
    assert.equal(await dialog.locator('.image-field[data-di-import]').count(), 0, 'not an import failure: Insert isn’t held by it');
    // The picker refuses the same way (its "All files" choice lets anything through).
    await dialog.locator('.image-field input[type=file]').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
    assert.match(await dialog.locator('.di-import-note[role=alert]').innerText(), /^notes\.txt isn’t an image\./);
    // Of several files, the first image is used, and the writer is told.
    await drag(page, 'dialog.di-jsfig-dialog .di-drop-well', [{ name: 'x.pdf', type: 'application/pdf' }, { name: 'b.png', type: 'image/png', png: true }, { name: 'c.png', type: 'image/png', png: true }]);
    await page.waitForFunction(() => document.querySelector('dialog.di-jsfig-dialog .image-field select').value === '/uploads/b.png');
    assert.match(await dialog.locator('.di-import-note').innerText(), /Only b\.png was used: a figure holds one image\./);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('a file dropped elsewhere in the dialog opens nothing, and points to the well', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    const dialog = await insertFigure(page);
    const before = await dialog.locator('.image-field select').inputValue();
    for (const where of ['dialog.di-jsfig-dialog textarea', 'dialog.di-jsfig-dialog .di-jsfig-shown', 'dialog.di-jsfig-dialog']) {
      const r = await drag(page, where, [{ name: 'stray.png', type: 'image/png', png: true }]);
      assert.equal(r.prevented, true, where + ': the browser doesn’t navigate to the file');
    }
    assert.match(await dialog.locator('.di-import-note').innerText(), /Drop the image on the dashed box, or use Upload an image\./);
    assert.equal(await dialog.locator('.image-field select').inputValue(), before, 'nothing uploaded');
    assert.ok(await page.locator('dialog.di-jsfig-dialog[open]').count(), 'still open');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('a drop goes through the host’s images.import: "Importing…", the well held, the host’s path written', async () => {
    const { page, context } = await open(browser, '?host=seams&versions=off&tidy=off');
    const dialog = await insertFigure(page);
    await drag(page, 'dialog.di-jsfig-dialog .di-drop-well', [{ name: 'photo.png', type: 'image/png', png: true }]);
    await dialog.locator('.image-field[data-di-import="pending"]').waitFor();
    assert.match(await dialog.locator('.di-import-note').innerText(), /Importing photo\.png…/);
    assert.equal(await dialog.locator('.di-drop-well[data-di-off]').count(), 1, 'the well is held while importing');
    assert.equal(await dialog.locator('.di-drop-button').getAttribute('aria-disabled'), 'true');
    const held = await drag(page, 'dialog.di-jsfig-dialog .di-drop-well', [{ name: 'second.png', type: 'image/png', png: true }]);
    assert.equal(held.overState, false, 'no drag-over state while held');
    assert.equal(held.prevented, true, 'and still nothing opened');
    await dialog.locator('.image-field:not([data-di-import])').waitFor();
    assert.equal(await dialog.locator('.image-field select').inputValue(), 'asset:up-1', 'the first drop’s import, not the second');
    await dialog.locator('textarea').first().fill('A photo');
    await dialog.locator('button[type=submit]').click();
    await page.waitForFunction(() => !document.querySelector('dialog.di-jsfig-dialog[open]'));
    assert.match(await page.evaluate(() => window.draftEditor.text), /^\{figure "asset:up-1" \| alt:"A photo"\}$/m);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await browser.close();
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
