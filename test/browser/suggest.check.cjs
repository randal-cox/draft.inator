// A browser check of suggested changes (suggest.js), in headless Chromium (not part of `npm test`). Serve the
// repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8842 &
//   node test/browser/suggest.check.cjs       (DRAFT_URL=… for another address; SHOTS=folder keeps screenshots)
// On the demo's ?sample=suggest page, under its strict Content Security Policy: how suggestions look in both panes,
// suggesting one, accepting and rejecting, Undo and Redo, words changed since, going through them, comment-only mode,
// and an HTML export holding nothing of them.
const playwright = require('playwright');
const assert = require('node:assert/strict');
const BASE = process.env.DRAFT_URL || 'http://localhost:8842/demo/editor/';
let bad = 0;
async function check(name, fn) {
  try { await fn(); console.log('ok   ' + name); } catch (e) { bad++; console.log('FAIL ' + name + '\n     ' + String(e.stack || e).split('\n').slice(0, 6).join('\n     ')); }
}
async function open(browser, query, extra = {}) {
  const context = await browser.newContext({ viewport: { width: 1300, height: 900 }, acceptDownloads: true, ...extra });
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  page.on('console', m => { if (/Content Security Policy/i.test(m.text())) page.errors.push(m.text()); });
  await page.goto(BASE + query, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  return { page, context };
}
const text = page => page.evaluate(() => window.draftEditor.text);
const shot = async (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
const openOne = (page, id) => page.locator(`.di-article mark[data-di-comment="${id}"]`).first().click();
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

(async () => {
  const browser = await playwright[process.env.BROWSER || 'chromium'].launch();
  const Q = '?sample=suggest&versions=off';

  await check('the preview shows each open suggestion, and the article\'s own words are unchanged', async () => {
    const { page, context } = await open(browser, Q);
    const r = await page.evaluate(() => ({ del: [...document.querySelectorAll('.di-article mark.di-suggest-del')].map(m => m.textContent.trim()),
      ins: [...document.querySelectorAll('.di-article ins.di-suggest-ins')].map(m => m.textContent.trim()), count: document.querySelector('.di-comment-count-button').textContent }));
    assert.deepEqual(r.del, ['very old and very deep', 'entirely', 'a full minute later']);
    assert.deepEqual(r.ins, ['older than the bell', 'too low', 'a full minute later, from the far side of the river']);
    assert.equal(r.count, '1 comment, 4 suggestions, 1 resolved');
    await shot(page, 'panes');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('accept puts the words in; Undo opens it again, and Redo accepts it', async () => {
    const { page, context } = await open(browser, Q + '&tidy=off');
    const before = await text(page);
    await openOne(page, 'b4t2');
    await shot(page, 'thread');
    await page.locator('.di-comment-thread button', { hasText: /^Accept$/ }).click();
    const after = await text(page);
    assert.match(after, /\{comment id:b4t2\}older than the bell\{comment end \| id:b4t2\}/);
    assert.match(after, /"accepted": \{ "by": "Ada Quinn"/);
    assert.equal(await page.locator('.di-article ins.di-suggest-ins').count(), 2);
    await page.locator('.di-source').focus();
    await page.keyboard.press(MOD + '+z');
    assert.equal(await text(page), before);
    await page.keyboard.press(MOD + '+Shift+z');
    assert.equal(await text(page), after);
    await context.close();
  });

  await check('accepted from the list, in the plain text box: the list stays, and Undo still works', async () => {
    const { page, context } = await open(browser, Q + '&tidy=off');
    const before = await text(page);
    await page.locator('.di-comment-count-button').click();
    await page.locator('.di-comment-row').first().click();
    await page.locator('.di-comment-thread button', { hasText: /^Accept$/ }).click();
    assert.equal(await page.locator('.di-comment-thread').count(), 0);
    assert.equal(await page.locator('.di-comment-row').count(), 4);
    await page.keyboard.press('Escape');
    await page.locator('.di-source').focus();
    await page.keyboard.press(MOD + '+z');
    assert.equal(await text(page), before);
    await context.close();
  });

  await check('the same in Tidy view', async () => {
    const { page, context } = await open(browser, Q);
    const before = await text(page);
    await openOne(page, 'd2k9');
    await page.locator('.di-comment-thread button', { hasText: /^Accept$/ }).click();
    assert.match(await text(page), /something\nelse\{comment id:d2k9\}\{comment end/);
    await page.keyboard.press(MOD + '+z');
    assert.equal(await text(page), before);
    await context.close();
  });

  await check('reject leaves the article as it was', async () => {
    const { page, context } = await open(browser, Q + '&tidy=off');
    const body = () => page.evaluate(() => document.querySelector('.di-source').value), was = await body();
    await openOne(page, 'b4t2');
    await page.locator('.di-comment-thread button', { hasText: /^Reject$/ }).click();
    assert.equal(await body(), was);
    assert.match(await text(page), /"rejected": \{ "by": "Ada Quinn"/);
    await context.close();
  });

  await check('suggest a change: only the words edited are marked, and the article stays', async () => {
    const { page, context } = await open(browser, Q + '&tidy=off');
    await page.evaluate(() => { const s = document.querySelector('.di-source'), w = 'The chamber smells of tallow', i = s.value.indexOf(w); s.focus(); s.setSelectionRange(i, i + w.length); });
    await page.locator('.di-menubar > .di-view > .di-menu-button', { hasText: 'Insert' }).click();
    await page.locator('[data-cmd="suggest"]:visible').first().click();
    const d = page.locator('.di-suggest-new');
    assert.equal(await d.locator('button[type=submit]').isDisabled(), true);
    await d.locator('textarea').fill('The chamber reeks of tallow');
    await d.locator('input').first().fill('Stronger.');
    await shot(page, 'new');
    await d.locator('button[type=submit]').click();
    const t = await text(page);
    assert.match(t, /The chamber \{comment id:\w+\}smells\{comment end \| id:\w+\} of tallow/);
    assert.match(t, /"text": "Stronger\."[^\n]*\n {4}\],\n {4}"suggest": \{ "was": "smells", "text": "reeks" \}/);
    await context.close();
  });

  await check('words changed since: said, and put in only when asked again', async () => {
    const { page, context } = await open(browser, Q + '&tidy=off');
    await page.evaluate(() => { const s = document.querySelector('.di-source'), i = s.value.indexOf('very old'); s.focus(); s.setSelectionRange(i, i + 4); });
    await page.keyboard.type('quite');
    await page.waitForFunction(() => /quite old/.test(document.querySelector('.di-article').textContent));
    await openOne(page, 'b4t2');
    const d = page.locator('.di-comment-thread');
    await d.locator('button', { hasText: /^Accept$/ }).click();
    assert.match(await d.locator('.di-error').textContent(), /have changed since/);
    assert.match(await text(page), /quite old and very deep/);
    await d.locator('button', { hasText: 'Replace them anyway' }).click();
    assert.match(await text(page), /\}older than the bell\{/);
    await context.close();
  });

  await check('going through them: accept and reject from the bar', async () => {
    const { page, context } = await open(browser, Q + '&tidy=off');
    await page.locator('.di-comment-count-button').click();
    await shot(page, 'list');
    await page.locator('.di-comment-walk-start').click();
    await shot(page, 'walk');
    const bar = page.locator('.di-comment-walk');
    await bar.locator('button', { hasText: 'Accept' }).click();
    await bar.locator('button', { hasText: 'Reject' }).click();
    const t = await text(page);
    assert.match(t, /\}older than the bell\{/); assert.match(t, /A lantern hung\{comment point \| id:c7m3\} at/);
    assert.match(await bar.textContent(), /1 of 3 open/);
    await context.close();
  });

  await check('comment-only: suggesting works, deciding isn\'t offered', async () => {
    const { page, context } = await open(browser, Q + '&mode=comment');
    await openOne(page, 'b4t2');
    assert.equal(await page.locator('.di-comment-thread button:visible', { hasText: /^(Accept|Reject|Resolve)$/ }).count(), 0);
    await context.close();
  });

  await check('never on a page: Print, Annotated, and what the printer gets have the article\'s own words', async () => {
    const { page, context } = await open(browser, Q);
    for (const view of ['Print', 'Annotated']) {
      await page.locator(`.di-row-preview button[aria-label^="${view}"], .di-preview-tools button[aria-label^="${view}"], button[title^="${view}:"]:visible`).first().click({ timeout: 5000 });
      await page.waitForFunction(() => document.querySelector('.di-pages')?.shadowRoot?.querySelector('.di-sheet')?.textContent.includes('bell tower'));
      const t = await page.evaluate(() => [...document.querySelector('.di-pages').shadowRoot.querySelectorAll('.di-sheet')].map(s => s.textContent).join(' '));
      assert.ok(t.includes('very old and very deep') && !/older than the bell|too low|far side/.test(t), view);
    }
    await shot(page, 'annotated');
    await context.close();
    const two = await open(browser, Q);
    await two.page.emulateMedia({ media: 'print' });
    assert.equal(await two.page.locator('.di-article ins.di-suggest-ins').first().isVisible(), false);
    await two.context.close();
  });

  await check('an HTML export holds nothing of them', async () => {
    const { page, context } = await open(browser, Q);
    const html = await page.evaluate(async () => { const { renderArticle } = await import(new URL('../../src/editor/editor.js', location.href)); return renderArticle(window.draftEditor.text, { render: s => s }).html; });
    assert.ok(/very old and very deep/.test(html) && !/older than the bell|di-suggest|too low|\{comment/.test(html));
    await context.close();
  });

  for (const [name, extra, q] of [['phone', { viewport: { width: 390, height: 800 } }, ''], ['dark', { colorScheme: 'dark' }, '']]) await check('looks: ' + name, async () => {
    const { page, context } = await open(browser, Q + q, extra);
    await page.evaluate(() => document.querySelector('.di-comment-count-button').click());
    await page.locator('.di-comment-row').first().click();
    await shot(page, name);
    assert.ok(await page.evaluate(() => { const d = document.querySelector('.di-comment-thread').getBoundingClientRect(); return d.left >= 0 && d.right <= innerWidth; }));
    await context.close();
  });
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
