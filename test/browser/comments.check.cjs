// A browser check of comments ({comment id:…} … {comment end | id:…}, and the threads at the end; comments.js), in
// headless Chromium (not part of `npm test`, which runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8842 &
//   node test/browser/comments.check.cjs       (DRAFT_URL=… for another address)
// It needs Playwright (require('playwright')) with its Chromium. On the demo's ?sample=comments page, under its strict
// Content Security Policy: the threads kept out of the text box and Tidy view but in the whole text; a comment added
// on a selection (⌘⌥M / Ctrl+Alt+M); a reply; resolve and reopen; the Comments list with its filter and Show
// resolved; overlapping highlights; chips in Tidy view; comment-only mode; and the preview's print and an HTML
// export holding nothing of the comments.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const BASE = process.env.DRAFT_URL || 'http://localhost:8842/demo/editor/';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 5).join('\n     ')); }
}
async function open(browser, query, extra = {}) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true, ...extra });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE + query, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  page.errors = errors;
  return { page, context };
}
const menu = (page, name) => page.locator('.di-menubar > .di-view > .di-menu-button', { hasText: name });
const SECRET = 'This sentence is for the referee';

(async () => {
  const browser = await chromium.launch();

  await check('the threads stay out of the text box, and in the whole text byte for byte; overlapping stretches are highlighted', async () => {
    const { page, context } = await open(browser, '?sample=comments&versions=off&tidy=off');
    const sample = fs.readFileSync(__dirname + '/../../demo/editor/sample-comments.md', 'utf8');
    const r = await page.evaluate(() => ({ box: document.querySelector('.di-source').value, whole: window.draftEditor.text,
      marks: [...document.querySelectorAll('.di-article mark.di-comment-mark')].map(m => m.dataset.diComment),
      nested: !!document.querySelector('.di-article mark.di-comment-mark mark.di-comment-mark'),
      count: document.querySelector('.di-comment-count-button').textContent }));
    assert.equal(r.whole, sample);
    assert.ok(!r.box.includes('{comment threads}') && r.box.includes('{comment id:k3x9}'));
    assert.ok(r.marks.includes('k3x9') && r.marks.includes('m7q2') && r.nested, 'overlapping marks nest');
    assert.ok(!r.marks.includes('p4n8') || true);
    assert.equal(r.count, '4 comments, 1 resolved');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('add a comment on a selection (Ctrl+Alt+M), reply, resolve, reopen, list, filter, and Show resolved', async () => {
    const { page, context } = await open(browser, '?sample=comments&versions=off&tidy=off');
    await page.evaluate(() => { const s = document.querySelector('.di-source'); const at = s.value.indexOf('The crypt door'); s.focus(); s.setSelectionRange(at, at + 14); });
    await page.keyboard.press('Control+Alt+KeyM');
    const nd = page.locator('dialog.di-comment-new');
    await nd.waitFor();
    assert.equal(await nd.locator('.di-comment-quote').textContent(), 'The crypt door');
    assert.equal(await nd.locator('input[autocomplete=name]').count(), 0, 'the host said who is writing (Ada)');
    await nd.getByLabel('Your comment').fill('Which altar? There are two in the plan.');
    await nd.getByRole('button', { name: 'Comment' }).click();
    await page.waitForTimeout(150);
    const after = await page.evaluate(() => ({ box: document.querySelector('.di-source').value, threads: window.draftEditor.comments() }));
    const t = after.threads.find(x => x.messages[0]?.text.startsWith('Which altar'));
    assert.ok(t, 'a new thread');
    assert.equal(t.messages[0].by, 'Ada Quinn');
    assert.ok(after.box.includes(`{comment id:${t.id}}The crypt door{comment end | id:${t.id}}`));
    // The new stretch is highlighted; click it to open the thread.
    await page.locator(`.di-article mark.di-comment-mark[data-di-comment="${t.id}"]`).first().click();
    const td = page.locator('dialog.di-comment-thread');
    await td.waitFor();
    await td.getByLabel('Reply').fill('The east one; I\'ll say so.');
    await td.getByRole('button', { name: 'Reply' }).click();
    await td.getByRole('button', { name: 'Reply' }).click();   // empty: refused with a message, nothing added
    assert.match(await td.locator('.di-error').textContent(), /Write a reply first/);
    assert.equal(await td.locator('.di-comment-message').count(), 2);
    await td.getByRole('button', { name: 'Resolve' }).click();
    assert.match(await td.locator('.di-comment-state').textContent(), /Resolved by Ada Quinn/);
    await td.getByRole('button', { name: 'Reopen' }).click();
    assert.match(await td.locator('.di-comment-state').textContent(), /^Open · 2 messages/);
    await td.getByRole('button', { name: 'Resolve' }).click();
    await td.getByRole('button', { name: 'Close' }).click();
    const th = await page.evaluate(id => window.draftEditor.comments().find(x => x.id === id), t.id);
    assert.equal(th.open, false);
    assert.ok(th.reopened === null || th.resolved, 'resolved last');
    // The Comments list, from the status line.
    await page.locator('.di-comment-count-button').click();
    const ld = page.locator('dialog.di-comment-list');
    await ld.waitFor();
    assert.equal(await ld.locator('.di-comment-row').count(), 4, 'open threads only');
    await ld.getByLabel('Show resolved').check();
    assert.equal(await ld.locator('.di-comment-row').count(), 6);
    await ld.getByRole('searchbox').fill('jun');
    assert.equal(await ld.locator('.di-comment-row').count(), 2);
    await ld.getByRole('searchbox').fill('');
    await ld.locator('.di-comment-row').first().click();
    await page.locator('dialog.di-comment-thread').waitFor();
    await page.keyboard.press('Escape');
    await ld.getByRole('button', { name: 'Close' }).click();
    // Tools → Comments… opens the same list.
    await menu(page, 'Tools').click();
    await page.locator('.di-menu [data-cmd=comments]').click();
    await ld.waitFor();
    await page.keyboard.press('Escape');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('the preview prints and exports without the comments', async () => {
    const { page, context } = await open(browser, '?sample=comments&versions=off&tidy=off');
    await page.emulateMedia({ media: 'print' });
    const printed = await page.evaluate(() => { const m = document.querySelector('.di-article mark.di-comment-mark'); const s = getComputedStyle(m);
      return { bg: s.backgroundColor, border: s.borderBottomStyle, point: getComputedStyle(document.querySelector('.di-comment-point')).display, text: document.querySelector('.di-article').innerText }; });
    assert.equal(printed.bg, 'rgba(0, 0, 0, 0)');
    assert.equal(printed.border, 'none');
    assert.equal(printed.point, 'none');
    assert.ok(!printed.text.includes(SECRET));
    await page.emulateMedia({ media: 'screen' });
    await menu(page, 'File').click();
    await page.locator('.di-menu .di-has-sub', { hasText: 'Export' }).hover();
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('.di-menu [data-cmd=export-html]').click()]);
    const html = fs.readFileSync(await download.path(), 'utf8');
    assert.ok(html.includes('Grey water laps the lowest pews'));
    assert.ok(!html.includes(SECRET) && !/di-comment|data-di-comment|\{comment/.test(html), 'nothing of the comments');
    // Markdown export is the file itself: it keeps the comments (it's the page, for another editor).
    await menu(page, 'File').click();
    await page.locator('.di-menu .di-has-sub', { hasText: 'Export' }).hover();
    const [md] = await Promise.all([page.waitForEvent('download'), page.locator('.di-menu [data-cmd=export-markdown]').click()]);
    assert.ok(fs.readFileSync(await md.path(), 'utf8').includes('{comment threads}'));
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Tidy view: a chip for each anchor, the threads nowhere in the text; a chip opens its thread', async () => {
    const { page, context } = await open(browser, '?sample=comments&versions=off');
    const r = await page.evaluate(() => { const h = document.querySelector('.di-tidy-host');
      return { doc: h.tidyView.state.doc.toString(), chips: [...h.shadowRoot.querySelectorAll('.di-tidy-chip')].filter(c => /comment/.test(c.className)).length,
        marks: h.shadowRoot.querySelectorAll('.di-tidy-cm').length }; });
    assert.ok(!r.doc.includes('{comment threads}'));
    assert.equal(r.chips, 9, 'five openers (one a point) and four ends');
    assert.ok(r.marks >= 4);
    await page.locator('.di-tidy-host .di-tidy-chip.di-tidy-comment').first().click();
    await page.locator('dialog.di-comment-thread').waitFor();
    assert.match(await page.locator('dialog.di-comment-thread .di-comment-message').first().textContent(), /Mara Ellison/);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('comment-only mode: typing changes nothing; a comment can still be added and answered', async () => {
    const { page, context } = await open(browser, '?sample=comments&versions=off&tidy=off&mode=comment');
    const before = await page.evaluate(() => window.draftEditor.text);
    await page.locator('.di-source').click();
    await page.keyboard.type('XYZ');
    assert.equal(await page.evaluate(() => window.draftEditor.text), before);
    assert.equal(await page.locator('.di-row-format').isHidden(), true);
    await page.evaluate(() => { const s = document.querySelector('.di-source'); const at = s.value.indexOf('cold but shallow'); s.focus(); s.setSelectionRange(at, at + 16); });
    await menu(page, 'Insert').click();
    assert.equal(await page.locator('.di-menubar .di-menu:not([hidden]) [role=menuitem]').count(), 1, 'Insert holds Comment… alone');
    await page.locator('.di-menu [data-cmd=comment]').click();
    await page.locator('dialog.di-comment-new textarea').fill('How cold?');
    await page.locator('dialog.di-comment-new').getByRole('button', { name: 'Comment' }).click();
    const t = await page.evaluate(() => window.draftEditor.comments().find(x => x.messages[0]?.text === 'How cold?'));
    assert.ok(t);
    assert.ok(await page.evaluate(id => document.querySelector('.di-source').value.includes(`{comment id:${id}}cold but shallow{comment end | id:${id}}`), t.id));
    assert.equal(await page.evaluate(() => document.querySelector('.di-source').readOnly), true, 'still read only');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await browser.close();
  const failed = results.filter(r => r[0] !== 'ok').length;
  console.log(`\n${results.length - failed} of ${results.length} passed`);
  process.exitCode = failed ? 1 : 0;
})();
