// A browser check of the host seams of docs.inator's 0014 and 0015, in headless Chromium (not part of `npm test`).
// Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8911 &
//   DRAFT_URL=http://localhost:8911/demo/editor/ node test/browser/host-seams.check.cjs
// It needs Playwright with its Chromium. On the demo's ?host=seams: the Figure dialog's upload goes through the host's
// images.import (shown as importing, Insert held until it answers, the host's path written, never a blob); a failed
// import keeps the dialog open with the reason and writes nothing; a retained id (asset:contrast@1) is drawn from the
// host's address and an unknown one (asset:gone) is said to be missing, reported by imageProblems(), and refused by
// Save; {author} in Pages comes from the host's context; a host's own DraftForms.onUpload is kept. On
// ?sample=history&host=seams the Versions panel reads the history, offers nothing that writes, and writing or Restore
// adds no version.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8911/demo/editor/';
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
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

(async () => {
  const browser = await chromium.launch();

  await check('a retained id is drawn from the host’s address; an unknown one is missing, reported, and refused by Save', async () => {
    const { page, context } = await open(browser, '?host=seams&versions=off&tidy=off');
    await page.evaluate(() => window.draftEditor.pageView = 'web');
    await page.waitForFunction(() => document.querySelector('article.di-article img[alt="A retained rendition"]'));
    const src = await page.getAttribute('article.di-article img[alt="A retained rendition"]', 'src');
    assert.match(src, /red-mask\.png$/);
    assert.match(await page.locator('article.di-article').innerText(), /asset:gone isn't available from the app\./);
    const problems = await page.evaluate(() => window.draftEditor.imageProblems());
    assert.deepEqual(problems.map(p => [p.src, p.state]), [['asset:gone', 'missing']]);
    await page.evaluate(() => window.draftEditor.insert('A change. ', { at: 0 }));
    await page.keyboard.press('Control+s');
    await page.waitForFunction(() => /can’t be saved with the page: asset:gone is not available from the app/.test(document.querySelector('.di-editor').innerText));
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('{author} in Pages comes from the host’s context when the text names no one', async () => {
    const { page, context } = await open(browser, '?host=seams&versions=off');
    await page.waitForFunction(() => /Example Author \(from the app\)/.test(document.querySelector('.di-pages')?.shadowRoot?.querySelector('.di-sheet-foot')?.textContent || ''), null, { timeout: 15000 });
    assert.ok(!/author:/.test(await page.evaluate(() => window.draftEditor.text)), 'nothing written into the text');
    await context.close();
  });

  await check('the Figure dialog’s upload goes through images.import: importing, Insert held, the host’s path written', async () => {
    const { page, context } = await open(browser, '?host=seams&versions=off&tidy=off');
    const dialog = await insertFigure(page);
    await dialog.locator('.image-field input[type=file]').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: PNG });
    await dialog.locator('.image-field[data-di-import="pending"]').waitFor();
    assert.match(await dialog.locator('.di-import-note').innerText(), /Importing photo\.png…/);
    assert.equal(await dialog.locator('.image-field select').isDisabled(), true);
    await dialog.locator('textarea').first().fill('A photo');
    await dialog.locator('button[type=submit]').click();
    assert.match(await dialog.locator('.di-jsfig-problem').innerText(), /Wait: the image is still being imported\./);
    assert.ok(await page.locator('dialog.di-jsfig-dialog[open]').count(), 'still open');
    await dialog.locator('.image-field:not([data-di-import])').waitFor();
    assert.equal(await dialog.locator('.image-field select').inputValue(), 'asset:up-1');
    assert.match(await dialog.locator('.di-jsfig-shown img').getAttribute('src'), /^blob:/, 'shown from the host’s address');
    await dialog.locator('button[type=submit]').click();
    await page.waitForFunction(() => !document.querySelector('dialog.di-jsfig-dialog[open]'));
    const text = await page.evaluate(() => window.draftEditor.text);
    assert.match(text, /^\{figure "asset:up-1" \| alt:"A photo"\}$/m, 'the host’s id, quoted as the block quotes a value with a colon');
    assert.ok(!/\/uploads\/photo\.png/.test(text), 'no frame-local path written');
    assert.deepEqual((await page.evaluate(() => window.draftEditor.imageProblems())).map(p => p.src), ['asset:gone']);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('a failed import keeps the dialog open with the reason and writes nothing', async () => {
    const { page, context } = await open(browser, '?host=seams&versions=off&tidy=off');
    const before = await page.evaluate(() => window.draftEditor.text);
    const dialog = await insertFigure(page);
    await dialog.locator('textarea').first().fill('Will fail');
    await dialog.locator('.image-field input[type=file]').setInputFiles({ name: 'fail.png', mimeType: 'image/png', buffer: PNG });
    await dialog.locator('.image-field[data-di-import="failed"]').waitFor();
    assert.match(await dialog.locator('.di-import-note[role=alert]').innerText(), /fail\.png couldn’t be imported: the demo app refused it/);
    await dialog.locator('button[type=submit]').click();
    assert.match(await dialog.locator('.di-jsfig-problem').innerText(), /couldn’t be imported.*Choose an image, or upload it again\./);
    assert.ok(await page.locator('dialog.di-jsfig-dialog[open]').count(), 'still open');
    await dialog.locator('button', { hasText: 'Cancel' }).click();
    assert.equal(await page.evaluate(() => window.draftEditor.text), before, 'nothing written');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('a Word file’s pictures go through images.import before the text is put in; the host’s ids are written', async () => {
    const { page, context } = await open(browser, '?host=seams&versions=off&tidy=off');
    await page.evaluate(() => { window.draftEditor.text = ''; });
    await menu(page, 'File').click();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.di-menu [data-cmd=open]').first().click()]);
    // A made-up Word file with pictures (test/docx-build.js writes it).
    const docx = require('node:path').join(require('node:os').tmpdir(), 'draft-host-seams.docx');
    require('node:child_process').execFileSync(process.execPath, [require('node:path').join(__dirname, '../docx-build.js'), docx]);
    await chooser.setFiles(docx);
    await page.waitForFunction(() => /^\{figure "?asset:up-\d+/m.test(window.draftEditor.text), null, { timeout: 20000 });
    const text = await page.evaluate(() => window.draftEditor.text);
    assert.ok(!/\{figure \/uploads\//.test(text), 'no browser-only upload path left');
    assert.deepEqual(await page.evaluate(() => window.draftEditor.imageProblems()), []);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('a host’s own DraftForms.onUpload, set before mounting, is kept and called', async () => {
    const { page, context } = await open(browser, '?versions=off');
    const r = await page.evaluate(async () => {
      const F = window.DraftForms, heard = [];
      F.onUpload = (path, file) => heard.push([path, file.name]);
      const { mountEditor } = await import('/src/editor/editor.js');
      const box = document.createElement('div'); box.style.height = '300px'; document.body.append(box);
      const ed = mountEditor(box, { text: 'Hello', versions: false });
      await ed.ready;
      F.onUpload('/uploads/x.png', new File([new Uint8Array([1])], 'x.png', { type: 'image/png' }));
      return { heard, own: F.onUpload.draftOwn === true };
    });
    assert.deepEqual(r.heard, [['/uploads/x.png', 'x.png']]);
    assert.equal(r.own, true);
    await context.close();
  });

  await check('read-only history: the panel reads the history, offers nothing that writes; typing and Restore add no version', async () => {
    const { page, context } = await open(browser, '?sample=history&host=seams&tidy=off');
    const count = () => page.evaluate(async () => { let n = 0, before; for (;;) { const r = await window.draftEditor.versions.list({ before, limit: 100 }); n += r.items.length; if (!r.more || !r.items.length) return n; before = r.items.at(-1).id; } });
    const n0 = await count();
    assert.ok(n0 > 5, 'the history is there');
    await menu(page, 'File').click();
    assert.equal(await page.locator('[data-cmd=save-version]').count(), 0, 'no Save a named version');
    assert.equal(await page.locator('[data-cmd=revert]').count(), 0, 'no Revert');
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.draftEditor.openVersions());
    await page.locator('.di-v-item').first().waitFor();
    await page.locator('.di-v-item').nth(2).click();
    assert.equal(await page.locator('.di-v-actions button', { hasText: 'Rename…' }).isVisible(), false);
    assert.equal(await page.locator('.di-v-actions button', { hasText: /^Delete(…)?$/ }).isVisible(), false);
    const before = await page.evaluate(() => window.draftEditor.text);
    await page.locator('.di-v-actions button', { hasText: 'Restore this version' }).click();
    await page.waitForFunction(b => window.draftEditor.text !== b, before);
    await page.evaluate(() => window.draftEditor.insert('More words here for an automatic version. ', { at: 0 }));
    await page.evaluate(() => window.draftEditor.flush());
    await page.waitForTimeout(1200);
    assert.equal(await count(), n0, 'no version written');
    await assert.rejects(page.evaluate(() => window.draftEditor.saveVersion('x')), /read only/);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await browser.close();
  const failed = results.filter(r => r[0] !== 'ok').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
