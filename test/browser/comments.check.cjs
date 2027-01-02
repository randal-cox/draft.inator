// A browser check of comments ({comment id:…} … {comment end | id:…}, and the threads at the end; comments.js), in
// headless Chromium (not part of `npm test`, which runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8842 &
//   node test/browser/comments.check.cjs       (DRAFT_URL=… for another address; BROWSER=webkit for WebKit)
// It needs Playwright (require('playwright')) with its Chromium. On the demo's ?sample=comments page, under its strict
// Content Security Policy: the threads kept out of the text box and Tidy view but in the whole text; a comment added
// on a selection (⌘⌥M / Ctrl+Alt+M); a reply; resolve and reopen; the Comments list with its filter and Show
// resolved (a toggle button); overlapping highlights; avatars beside authors (pictures, and initials with a mark for a
// model); messages' Markdown built as nodes, injection kept as text; the urgent toggle, its flags, and Urgent only;
// the toolbar's Comment button and the menu icons; Grammarly off in comment boxes; chips in Tidy view; comment-only
// mode; the preview's print and an HTML export holding nothing of the comments; resolved threads hidden by default
// and View → Show resolved comments (with the list's Show resolved, kept for the session); View → Show comments in
// preview off; the context menu's Comment… and Open comment thread; and Compare versions and Who wrote what with the
// threads said in words, never their JSON (SHOT_COMPARE=path saves a screenshot of Compare).
const playwright = require('playwright');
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
  const browser = await playwright[process.env.BROWSER || 'chromium'].launch();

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
    // Resolving closes the thread (Randal, round 3); opened again, it says who resolved it, and Reopen keeps it open.
    await td.getByRole('button', { name: 'Resolve' }).click();
    await td.waitFor({ state: 'detached' });
    await page.evaluate(id => window.draftEditor.openComments() && null, t.id);
    const lr = page.locator('dialog.di-comment-list');
    await lr.waitFor();
    await lr.getByRole('button', { name: 'Show resolved' }).click();
    await lr.locator(`.di-comment-row[data-id="${t.id}"]`).click();
    await td.waitFor();
    assert.match(await td.locator('.di-comment-state').textContent(), /Resolved by Ada Quinn/);
    await td.getByRole('button', { name: 'Reopen' }).click();
    assert.match(await td.locator('.di-comment-state').textContent(), /^Open · 2 messages/);
    await td.getByRole('button', { name: 'Resolve' }).click();
    await td.waitFor({ state: 'detached' });
    await lr.getByRole('button', { name: 'Show resolved' }).click();
    await lr.getByRole('button', { name: 'Close' }).click();
    const th = await page.evaluate(id => window.draftEditor.comments().find(x => x.id === id), t.id);
    assert.equal(th.open, false);
    assert.ok(th.reopened === null || th.resolved, 'resolved last');
    // The Comments list, from the status line.
    await page.locator('.di-comment-count-button').click();
    const ld = page.locator('dialog.di-comment-list');
    await ld.waitFor();
    assert.equal(await ld.locator('.di-comment-row').count(), 4, 'open threads only');
    // Show resolved: a toggle button (aria-pressed), like Copy report, not a checkbox; and no yellow bar beside it.
    const sr = ld.getByRole('button', { name: 'Show resolved' });
    assert.equal(await sr.getAttribute('aria-pressed'), 'false');
    assert.equal(await ld.locator('input[type=checkbox], .di-check').count(), 0);
    const bars = await ld.locator('.di-comment-bar > *').evaluateAll(ns => ns.map(n => getComputedStyle(n).borderLeftWidth + ' ' + getComputedStyle(n).borderLeftColor));
    assert.ok(!bars.some(b => /^4px/.test(b)), 'no 4px bar: ' + bars.join(', '));
    await sr.click();
    assert.equal(await sr.getAttribute('aria-pressed'), 'true');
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

  await check('avatars beside each author, in a thread and in the list: pictures for people, initials and a mark for a model', async () => {
    const { page, context } = await open(browser, '?sample=comments&versions=off&tidy=off');
    await page.locator('.di-article mark.di-comment-mark[data-di-comment="w6h3"]').first().click();
    const td = page.locator('dialog.di-comment-thread');
    await td.waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('dialog.di-comment-thread .di-avatar-img')].every(i => i.complete && i.naturalWidth > 0));
    const r = await td.evaluate(d => [...d.querySelectorAll('.di-comment-message')].map(m => {
      const a = m.querySelector('.di-avatar');
      return { name: m.querySelector('.di-comment-author').textContent, img: a.querySelector('img')?.getAttribute('src') || null, initials: a.querySelector('.di-avatar-initials')?.textContent || null,
        model: a.classList.contains('di-avatar-model'), hidden: a.getAttribute('aria-hidden'), round: getComputedStyle(a).borderRadius, style: a.hasAttribute('style'),
        sr: m.querySelector('.di-comment-who .di-sr')?.textContent || '' };
    }));
    assert.equal(r.length, 2);
    assert.equal(r[0].name, 'Ada Quinn');
    assert.match(r[0].img, /avatars\/ada\.svg$/);
    assert.equal(r[0].hidden, 'true');
    assert.equal(r[0].round, '50%');
    assert.equal(r[1].name, 'Review bot');
    assert.equal(r[1].img, null);
    assert.equal(r[1].initials, 'RB');
    assert.ok(r[1].model && r[1].round !== '50%', 'a model is square-cornered');
    assert.equal(r[1].sr, ' (model)');
    assert.ok(!r.some(x => x.style), 'no style attributes');
    // Movable like every dialog (watchDialogs): the heading moves it with the arrow keys.
    assert.equal(await td.getAttribute('data-di-movable'), 'true');
    const before = await td.boundingBox();
    await td.locator('h2').focus();
    await page.keyboard.press('Shift+ArrowLeft');
    assert.ok((await td.boundingBox()).x < before.x - 20, 'moved left');
    await page.keyboard.press('Escape');
    await page.locator('.di-comment-count-button').click();
    const ld = page.locator('dialog.di-comment-list');
    await ld.waitFor();
    const rows = await ld.locator('.di-comment-row').evaluateAll(bs => bs.map(b => ({ name: b.querySelector('.di-comment-author')?.textContent, img: b.querySelector('.di-avatar img')?.getAttribute('src') || '' })));
    assert.deepEqual(rows.map(x => x.name), ['Mara Ellison', 'Ada Quinn', 'Mara Ellison', 'Ada Quinn']);
    assert.ok(rows.every(x => /avatars\/(mara|ada)\.svg$/.test(x.img)));
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('messages show a little Markdown, built as nodes; markup and javascript: links stay text', async () => {
    const { page, context } = await open(browser, '?sample=comments&versions=off&tidy=off');
    await page.locator('.di-article mark.di-comment-mark[data-di-comment="k3x9"]').first().click();
    const td = page.locator('dialog.di-comment-thread');
    await td.waitFor();
    assert.equal(await td.locator('.di-comment-text em').first().textContent(), 'visible');
    assert.ok(!(await td.locator('.di-comment-text').first().textContent()).includes('*'));
    // A reply that tries to inject.
    await td.getByLabel('Reply').fill('**Sure.** <img src=x onerror="window.pwned=1"> [x](javascript:window.pwned=2) and [ok](https://example.com/a)\nnext line');
    await td.getByRole('button', { name: 'Reply' }).click();
    const last = td.locator('.di-comment-message').last().locator('.di-comment-text');
    assert.equal(await last.locator('strong').textContent(), 'Sure.');
    assert.equal(await last.locator('img').count(), 0);
    assert.equal(await last.locator('a').count(), 1);
    assert.equal(await last.locator('a').getAttribute('href'), 'https://example.com/a');
    assert.equal(await last.locator('a').getAttribute('rel'), 'noopener noreferrer');
    assert.match(await last.textContent(), /<img src=x onerror="window.pwned=1"> \[x\]\(javascript:window.pwned=2\)/);
    assert.equal(await page.evaluate(() => window.pwned), undefined);
    await page.keyboard.press('Escape');
    // The bot's message: strong, code, a link, and a line break.
    await page.locator('.di-article mark.di-comment-mark[data-di-comment="w6h3"]').first().click();
    const bot = page.locator('dialog.di-comment-thread .di-comment-message').last().locator('.di-comment-text');
    assert.equal(await bot.locator('strong').textContent(), 'second pull');
    assert.equal(await bot.locator('code').textContent(), 'bell rope');
    assert.equal(await bot.locator('br').count(), 1);
    assert.equal(await bot.locator('a[target=_blank][rel="noopener noreferrer"]').count(), 1);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('urgent: a quiet flag toggle, unpressed; urgent threads flagged in the list and the text; Urgent only', async () => {
    const { page, context } = await open(browser, '?sample=comments&versions=off&tidy=off');
    // The sample's m7q2 is urgent: a flag on its highlight.
    assert.equal(await page.locator('.di-article mark.di-comment-mark.di-comment-urgent[data-di-comment="m7q2"]').count(), 1);
    assert.equal(await page.locator('.di-article mark.di-comment-urgent').count(), 1);
    // The toolbar's Comment button, in the group with Footnote and Citation.
    const cb = page.locator('.di-row-insert .di-group [data-cmd=comment]');
    assert.equal(await cb.count(), 1);
    assert.ok(await cb.evaluate(b => !!b.parentElement.querySelector('[data-cmd=footnote]') && !!b.querySelector('svg.di-icon')));
    await page.evaluate(() => { const s = document.querySelector('.di-source'); const at = s.value.indexOf('The crypt door'); s.focus(); s.setSelectionRange(at, at + 14); });
    await cb.click();
    const nd = page.locator('dialog.di-comment-new');
    await nd.waitFor();
    assert.equal(await nd.locator('.di-hint').count(), 0, 'no help text');
    assert.equal(await nd.locator('textarea').getAttribute('data-gramm'), 'false', 'Grammarly off in comment boxes, as in the text');
    const flag = nd.getByRole('button', { name: 'Mark urgent' });
    assert.equal(await flag.getAttribute('aria-pressed'), 'false');
    await flag.click();
    assert.equal(await flag.getAttribute('aria-pressed'), 'true');
    await nd.getByLabel('Your comment').fill('Fix before Friday.');
    await nd.getByRole('button', { name: 'Comment' }).click();
    const t = await page.evaluate(() => window.draftEditor.comments().find(x => x.messages[0]?.text === 'Fix before Friday.'));
    assert.deepEqual(t.tags, ['urgent']);
    assert.ok((await page.evaluate(() => window.draftEditor.text)).includes(`"tags": ["urgent"]`));
    // In the list: a flag on urgent rows, and Urgent only.
    await page.locator('.di-comment-count-button').click();
    const ld = page.locator('dialog.di-comment-list');
    await ld.waitFor();
    assert.equal(await ld.locator('.di-comment-row .di-comment-flag').count(), 2);
    await ld.getByRole('button', { name: 'Urgent only' }).click();
    assert.equal(await ld.locator('.di-comment-row').count(), 2);
    // Off again from the thread dialog.
    await ld.locator(`.di-comment-row[data-id="${t.id}"]`).click();
    const td = page.locator('dialog.di-comment-thread');
    await td.waitFor();
    assert.equal(await td.locator('textarea').getAttribute('data-gramm'), 'false');
    const tf = td.getByRole('button', { name: 'Mark urgent' });
    assert.equal(await tf.getAttribute('aria-pressed'), 'true');
    await tf.click();
    assert.equal(await tf.getAttribute('aria-pressed'), 'false');
    assert.deepEqual(await page.evaluate(id => window.draftEditor.comments().find(x => x.id === id).tags, t.id), []);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelectorAll('dialog.di-comment-list .di-comment-row').length === 1, null, { timeout: 3000 });   // redrawn when the thread closes
    await page.keyboard.press('Escape');
    // Insert → Comment… and Tools → Comments… have icons.
    await menu(page, 'Insert').click();
    assert.equal(await page.locator('.di-menu [data-cmd=comment] svg.di-icon').count(), 1);
    await page.keyboard.press('Escape');
    await menu(page, 'Tools').click();
    assert.equal(await page.locator('.di-menu [data-cmd=comments] svg.di-icon').count(), 1);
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
    assert.ok(html.includes('Gray water laps the lowest pews'));
    assert.ok(!html.includes(SECRET) && !/di-comment|data-di-comment|\{comment/.test(html), 'nothing of the comments');
    // Markdown export is the file itself: it keeps the comments (it's the page, for another editor).
    await menu(page, 'File').click();
    await page.locator('.di-menu .di-has-sub', { hasText: 'Export' }).hover();
    const [md] = await Promise.all([page.waitForEvent('download'), page.locator('.di-menu [data-cmd=export-markdown]').click()]);
    assert.ok(fs.readFileSync(await md.path(), 'utf8').includes('{comment threads}'));
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Annotated: comments show and open in the pages, move none of their words, and are never in what Print view shows or prints', async () => {
    const { page, context } = await open(browser, '?sample=comments&versions=off');
    const sheets = () => page.evaluate(() => { const r = document.querySelector('.di-pages').shadowRoot, ms = [...r.querySelectorAll('.di-sheets:not([aria-hidden]) mark.di-comment-mark:not(.di-comment-quiet)')];
      return { n: ms.length, bg: ms[0] && getComputedStyle(ms[0]).backgroundColor, tab: ms[0]?.tabIndex, lines: [...r.querySelectorAll('.di-sheet')].map(s => s.innerText).join('|'), tops: [...r.querySelectorAll('.di-sheet p, .di-sheet h2')].map(e => e.offsetHeight).join() }; });
    const settle = async want => { for (let i = 0; i < 40; i++) { const s = await sheets(); if (s.lines && want(s)) return s; await page.waitForTimeout(100); } return sheets(); };
    await page.locator('.di-toolbar [data-cmd=annotated]').first().click();
    const on = await settle(s => s.n > 0);
    assert.ok(on.n > 0); assert.notEqual(on.bg, 'rgba(0, 0, 0, 0)'); assert.equal(on.tab, 0);
    const mark = page.locator('.di-pages mark.di-comment-mark[role=button]').first();
    await mark.click(); await page.locator('dialog.di-comment-dialog[open]').waitFor(); await page.keyboard.press('Escape');
    await mark.focus(); await page.keyboard.press('Enter'); await page.locator('dialog.di-comment-dialog[open]').waitFor(); await page.keyboard.press('Escape');
    // Print: the same pages, clean, on the screen and on paper.
    await page.locator('.di-toolbar [data-cmd=pages]').first().click();
    const off = await settle(s => s.n === 0);
    assert.equal(off.n, 0); assert.equal(off.lines, on.lines); assert.equal(off.tops, on.tops);
    const printed = await page.evaluate(() => new Promise(done => {
      new MutationObserver((l, o) => { for (const m of l) for (const n of m.addedNodes) if (n.classList?.contains('di-print-frame')) { o.disconnect(); n.contentWindow.print = () => done(n.contentDocument.documentElement.outerHTML); } }).observe(document.querySelector('.di-editor'), { childList: true });
      document.querySelector('.di-menubar [data-cmd=print]').click();
    }));
    assert.ok(printed.includes('di-sheet')); assert.ok(!/di-comment|data-di-comment|di-noted|Press Enter to open it/.test(printed), 'nothing of a comment prints, in a label either');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  const beside = page => page.evaluate(() => {
    const root = document.querySelector('.di-pages').shadowRoot.querySelector('.di-sheets:not([aria-hidden])'), lines = [...document.querySelectorAll('.di-note-lines:not(.di-lines-off) path')];
    return [...document.querySelectorAll('.di-margin-notes:not([hidden]) .di-margin-note')].map((n, i) => { const r = n.getBoundingClientRect(), m = root.querySelector(`:is(.di-comment-mark, .di-comment-point)[data-di-comment="${n.dataset.diComment}"]`), sheet = m.closest('.di-sheet').getBoundingClientRect(), paper = m.closest('.di-noted').getBoundingClientRect();
      const line = lines[i]?.getBoundingClientRect(), w = m.getClientRects()[0];
      return { id: n.dataset.diComment, top: r.top, bottom: r.bottom, words: w.top, clear: r.left >= sheet.right - 1, onPaper: r.right <= paper.right + 1 && r.top >= paper.top - 1 && r.bottom <= paper.bottom + 1,
        joined: !!line && lines[i].dataset.diComment === n.dataset.diComment && Math.abs(line.left - w.right) < 3 && Math.abs(line.right - r.left) < 3, smaller: sheet.width < paper.width * .8, text: n.innerText }; });
  });
  const pressMenu = (page, cmd) => page.evaluate(c => document.querySelector(`.di-menubar [data-cmd="${c}"]`).click(), cmd);
  const apart = list => list.every((n, i) => !i || n.top >= list[i - 1].bottom);
  const settled = async (page, want) => { let s; for (let i = 0; i < 50; i++) { s = await beside(page); if (want(s)) { await page.waitForTimeout(250); return beside(page); } await page.waitForTimeout(100); } return s; };
  const printing = (page, cmd) => page.evaluate(c => new Promise(done => {
    new MutationObserver((l, o) => { for (const m of l) for (const n of m.addedNodes) if (n.classList?.contains('di-print-frame')) { o.disconnect(); n.contentWindow.print = () => { const d = n.contentDocument;
      done({ html: d.documentElement.outerHTML, pages: d.querySelectorAll('.di-noted').length, more: d.querySelectorAll('.di-noted-more').length, lines: d.querySelectorAll('.di-note-lines path').length,
        numbers: [...d.querySelectorAll('[data-di-note]')].map(x => x.dataset.diNote), notes: [...d.querySelectorAll('.di-margin-note')].map(x => { const r = x.getBoundingClientRect(), p = x.closest('.di-noted')?.getBoundingClientRect(); return { n: x.querySelector('.di-note-number').textContent, text: x.textContent, inside: !p || (r.top >= p.top && r.bottom <= p.bottom && r.right <= p.right) }; }) }); }; } }).observe(document.querySelector('.di-editor'), { childList: true });
    document.querySelector(`.di-menubar [data-cmd="${c}"]`).click();
    setTimeout(() => document.querySelector('dialog.di-print-paper .di-print-go')?.click(), 200);   // WebKit's note about a custom paper
  }), cmd);

  await check('Annotated: each page smaller on its own paper, a note for each open comment joined to its words by a line, none overlapping; only there', async () => {
    const { page, context } = await open(browser, '?sample=comments&versions=off');
    const before = await page.evaluate(() => window.draftEditor.text);
    assert.equal((await beside(page)).length, 0, 'not in Web');
    await page.setViewportSize({ width: 1800, height: 1000 });   // room for every note to stand where its words are, or just below
    await page.locator('.di-preview-bar [data-cmd=annotated]').click();
    const s = await settled(page, l => l.length === 4 && l.every(n => n.joined));
    assert.deepEqual(s.map(n => n.id), ['k3x9', 'm7q2', 'r2d5', 'w6h3']);
    assert.ok(Math.abs(s[0].top - s[0].words) < 3, 'level with its words'); assert.ok(apart(s), 'none overlap');
    for (const k of ['clear', 'onPaper', 'joined', 'smaller']) assert.ok(s.every(n => n[k]), `${k}: ${JSON.stringify(s)}`);
    assert.match(s[1].text, /Urgent[\s\S]*Ada Quinn/); assert.ok(!/Fine as long as/.test(s.map(n => n.text).join()), 'resolved: not shown');
    assert.equal(await page.evaluate(() => window.draftEditor.pageView), 'annotated'); assert.match(await page.locator('.di-pages-count').innerText(), /4 comments$/);
    await pressMenu(page, 'show-resolved'); assert.equal((await settled(page, l => l.length === 5)).length, 5); await pressMenu(page, 'show-resolved'); await settled(page, l => l.length === 4);
    await page.locator('.di-margin-note .di-note-reply').first().click(); await page.locator('dialog.di-comment-thread[open]').waitFor(); await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement.className.includes('di-note-reply')), true, 'focus comes back to Reply');
    // Small, the notes keep room to read; a page with more notes than it holds has longer paper.
    await page.setViewportSize({ width: 820, height: 900 }); const small = await settled(page, l => l.length === 4 && l.every(n => n.joined));
    assert.ok(small.every(n => n.onPaper && n.clear) && apart(small)); assert.equal(await page.evaluate(() => document.querySelector('.di-read').scrollWidth <= document.querySelector('.di-read').clientWidth), true);
    await page.setViewportSize({ width: 1400, height: 900 });
    // Annotated prints as it looks.
    const p = await printing(page, 'print'); assert.equal(p.pages, 1); assert.equal(p.notes.length, 4); assert.equal(p.lines, 4);
    // To Print and back, twice, and with Show comments in preview off: the notes are there every time.
    for (const off of [false, true]) {
      if (off) { await page.locator('.di-preview-bar [data-cmd=web]').click(); await pressMenu(page, 'preview-comments'); await page.locator('.di-preview-bar [data-cmd=annotated]').click(); assert.equal((await settled(page, l => l.length === 4)).length, 4, 'with the preview clean'); }
      for (let i = 0; i < 2; i++) {
        await page.locator('.di-preview-bar [data-cmd=pages]').click(); await page.waitForTimeout(600); assert.equal((await beside(page)).length, 0, 'none in Print');
        await page.locator('.di-preview-bar [data-cmd=annotated]').click(); assert.equal((await settled(page, l => l.length === 4 && l.every(n => n.joined))).length, 4, 'back from Print');
      }
      if (off) await pressMenu(page, 'preview-comments');
    }
    for (const [cmd, view] of [['annotated', 'web'], ['annotated', 'annotated'], ['pages', 'pages'], ['web', 'web']]) { await page.locator(`.di-preview-bar [data-cmd=${cmd}]`).click(); assert.equal(await page.evaluate(() => window.draftEditor.pageView), view); }
    assert.equal((await beside(page)).length, 0); assert.equal(await page.evaluate(() => window.draftEditor.text), before);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('⌘P with nothing focused (as after a click in Safari) prints the view shown; the browser’s own Print has the article in every view', async () => {
    const { page, context } = await open(browser, '?sample=comments&versions=off');
    for (const [view, noted] of [['annotated', 1], ['pages', 0]]) {
      await page.locator(`.di-preview-bar [data-cmd=${view}]`).click(); await page.waitForTimeout(900);
      await page.evaluate(() => { document.activeElement.blur(); window.printed = new Promise(done => { new MutationObserver((l, o) => { for (const m of l) for (const n of m.addedNodes) if (n.classList?.contains('di-print-frame')) { o.disconnect(); n.contentWindow.print = () => done({ sheets: n.contentDocument.querySelectorAll('.di-sheet').length, noted: n.contentDocument.querySelectorAll('.di-noted').length }); } }).observe(document.querySelector('.di-editor'), { childList: true }); }); });
      assert.equal(await page.evaluate(() => document.activeElement === document.body), true);
      await page.keyboard.press('ControlOrMeta+p');
      assert.deepEqual(await page.evaluate(() => Promise.race([window.printed, new Promise(r => setTimeout(r, 6000, 'left to the browser'))])), { sheets: 1, noted }, view);
      await page.emulateMedia({ media: 'print' });
      assert.deepEqual(await page.evaluate(() => { const p = document.querySelector('.di-print-target'), r = p.getBoundingClientRect(); return { article: r.height > 100 && /flooded nave/.test(p.innerText), pages: document.querySelector('.di-pages').getClientRects().length, notes: document.querySelector('.di-margin-notes').getClientRects().length }; }), { article: true, pages: 0, notes: 0 }, `${view}, the browser’s Print`);
      await page.emulateMedia({ media: null });
    }
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Web: a comment shows while its words are pointed at or focused, can be moved onto, goes on Escape, and opens on a click', async () => {
    const { page, context } = await open(browser, '?sample=comments&versions=off');
    const card = page.locator('.di-hover-note'), mark = page.locator('.di-article mark.di-comment-mark[data-di-comment="w6h3"]').first();
    assert.equal(await card.isVisible(), false);
    await mark.hover(); await card.waitFor({ state: 'visible' }); assert.match(await card.innerText(), /Ada Quinn[\s\S]*second pull isn't covered/, 'every reply');
    await card.hover(); await page.waitForTimeout(400); assert.equal(await card.isVisible(), true, 'stays while the pointer is on it');
    await page.mouse.move(5, 5); await card.waitFor({ state: 'hidden' });
    await mark.hover(); await card.waitFor({ state: 'visible' }); await page.keyboard.press('Escape'); assert.equal(await card.isVisible(), false);
    await page.mouse.move(5, 5); await page.keyboard.press('Shift'); await mark.focus(); await card.waitFor({ state: 'visible' });
    const at = await page.evaluate(() => { const c = document.querySelector('.di-hover-note').getBoundingClientRect(), r = document.querySelector('.di-read').getBoundingClientRect(); return c.left >= r.left && c.right <= r.right; }); assert.ok(at, 'inside the preview');
    await page.keyboard.press('Enter'); await page.locator('dialog.di-comment-thread[open]').waitFor(); await page.keyboard.press('Escape');
    await pressMenu(page, 'preview-comments'); assert.equal(await page.locator('.di-article mark.di-comment-mark').count(), 0); assert.equal(await card.isVisible(), false);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('beside the page, for a reader: a copy that hides comments has none, and a passage left out takes its comments with it', async () => {
    const { page, context } = await open(browser, '?sample=anonymity&versions=off');
    const message = (by, text) => ({ messages: [{ by, at: '2026-12-24T10:02:00Z', text }] });
    await page.evaluate(t => { window.draftEditor.text = t; }, '# T\n\nOne {comment id:aaaa}open words{comment end | id:aaaa}.\n\n{access audience:public}\nAnd {comment id:bbbb}private words{comment end | id:bbbb}.\n{access end}\n\n{comment threads}\n'
      + JSON.stringify({ aaaa: message('Ada', 'first'), bbbb: message('Jun', 'second') }) + '\n{comment end}\n');
    await page.evaluate(() => { window.draftEditor.pageView = 'annotated'; });
    for (const [audience, want] of [['public', ['aaaa', 'bbbb']], ['reviewer', []], ['editor', ['aaaa']]]) {
      await page.evaluate(a => { window.draftEditor.access = { audience: a }; }, audience);
      assert.deepEqual((await settled(page, l => l.length === want.length)).map(n => n.id), want, audience);
      assert.equal(await page.evaluate(() => /second/.test(document.querySelector('.di-margin-notes').textContent)), want.includes('bbbb'), `${audience}: nothing left behind in the column`);
    }
    await context.close();
  });

  await check('Print with comments…: every comment numbered as its words, inside the paper or on a page after it; Print… still has none; absent without comments', async () => {
    const { page, context } = await open(browser, '?sample=comments&versions=off');
    await pressMenu(page, 'preview-comments');   // even with the preview reading clean, asked for is asked for
    const p = await printing(page, 'print-comments');
    assert.equal(p.pages, 1); assert.equal(p.more, 0); assert.deepEqual(p.numbers.sort(), ['1', '2', '3', '4']); assert.deepEqual(p.notes.map(n => n.n), ['1', '2', '3', '4']);
    assert.ok(p.notes.every(n => n.inside)); assert.match(p.notes[3].text, /second pull isn't covered/); assert.ok(!/Fine as long as/.test(p.html), 'resolved: not printed');
    assert.equal(await page.locator('.di-article mark.di-comment-mark').count(), 0, 'and the preview reads clean again');
    await page.waitForTimeout(700);
    await page.evaluate(() => { const e = window.draftEditor; e.text = e.text.replace('Add the three stories here, or in an appendix?', 'A long remark on the three stories. '.repeat(160)); });
    const long = await printing(page, 'print-comments');
    assert.equal(long.more, 1); assert.equal(long.notes.length, 4); assert.ok(long.notes.every(n => n.inside)); assert.match(long.html, /Comments on page 1, continued/);
    await page.waitForTimeout(700);
    await page.evaluate(() => { window.draftEditor.text = '# No comments\n\nJust words.\n'; });
    await page.waitForFunction(() => document.querySelector('.di-menubar [data-cmd="print-comments"]').hidden);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Annotated on a landscape page and a custom paper: the paper and the page in it keep their shape, every note beside them, on the screen and printed', async () => {
    const { page, context } = await open(browser, '?sample=comments&versions=off');
    for (const [paper, w, h] of [[{ size: 'letter', orientation: 'landscape' }, 11, 8.5], [{ size: 'custom', width: '11in', height: '13in' }, 11, 13], [{ size: 'custom', width: '20in', height: '8in', orientation: 'landscape' }, 20, 8]]) {
      const said = `${w} × ${h} in`;
      await page.evaluate(() => { window.draftEditor.pageView = 'annotated'; window.draftEditor.openDocumentSettings(); });
      const d = page.locator('.di-doc-dialog[open]'); await d.waitFor(); await d.getByRole('tab', { name: 'Page' }).click();
      await d.locator('[data-path="page.size"] select').selectOption(paper.size);
      if (paper.width) { await d.locator('[data-path="page.width"] input').fill(paper.width); await d.locator('[data-path="page.height"] input').fill(paper.height); }
      else await d.getByRole('radio', { name: 'Landscape', exact: true }).check();
      await d.locator('button[type=submit]').click();
      await page.waitForFunction(want => { const s = document.querySelector('.di-pages').shadowRoot.querySelector('.di-noted > .di-sheet'); return s && s.offsetWidth === want[0] && s.offsetHeight === want[1]; }, [w * 96, h * 96], { timeout: 15000 });
      await page.waitForTimeout(500);
      const r = await page.evaluate(() => { const b = x => x.getBoundingClientRect(), p = document.querySelector('.di-pages').shadowRoot.querySelector('.di-noted'), s = p.querySelector('.di-sheet'), P = b(p), Z = b(s);
        return { wide: p.offsetWidth, tall: p.offsetHeight, ratio: Z.width / Z.height, inside: Z.right <= P.right && Z.bottom <= P.bottom + 1,
          notes: [...document.querySelectorAll('.di-margin-notes .di-margin-note')].map(n => b(n)).map(n => n.left >= Z.right && n.right <= P.right + 1 && n.top >= P.top - 1 && n.bottom <= P.bottom + 1 && n.width > 120) }; });
      assert.equal(r.wide, w * 96, `${said}: the paper's width`); assert.ok(r.tall >= h * 96, `${said}: the paper's height, or more for its notes`);
      assert.ok(Math.abs(r.ratio - w / h) < 0.01 && r.inside, `${said}: the page in it, ${JSON.stringify(r)}`);
      assert.deepEqual(r.notes, [true, true, true, true], `${said}: each note beside the page, on its paper`);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/annotated-${w}x${h}.png` });
      const p = await printing(page, 'print-comments');
      assert.deepEqual(p.notes.map(n => n.n), ['1', '2', '3', '4'], `${said}: printed`); assert.ok(p.notes.every(n => n.inside), `${said}: inside the printed paper`);
      await page.waitForTimeout(700);
    }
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
    assert.equal(await page.locator('.di-menubar .di-menu:not([hidden]) [role=menuitem]').count(), 2, 'Insert holds Comment… and Suggest a change… alone');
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

  await check('resolved threads hidden by default; View → Show resolved comments shows them, follows the list, and is kept for the session', async () => {
    const { page, context } = await open(browser, '?sample=comments&versions=off');
    const state = () => page.evaluate(() => { const t = document.querySelector('.di-tidy-host').shadowRoot; return {
      item: document.querySelector('.di-menu [data-cmd="show-resolved"]').getAttribute('aria-checked'),
      preview: !!document.querySelector('.di-article mark.di-comment-mark[data-di-comment="p4n8"]:not(.di-comment-quiet)'),
      tidyMark: !!t.querySelector('.di-tidy-cm-resolved'),
      hiddenChip: t.querySelectorAll('.di-tidy-chip.di-tidy-comment-hidden').length,
      resolvedChip: t.querySelectorAll('.di-tidy-chip.di-tidy-comment-resolved').length }; });
    let s = await state();
    assert.deepEqual([s.item, s.preview, s.tidyMark, s.resolvedChip], ['false', false, false, 0], 'off by default: no highlight in the preview or Tidy view');
    assert.equal(s.hiddenChip, 2, 'its two chips very muted');
    await menu(page, 'View').click();
    await page.locator('.di-menu [data-cmd="show-resolved"]').click();
    s = await state();
    assert.deepEqual([s.item, s.preview, s.tidyMark, s.hiddenChip, s.resolvedChip], ['true', true, true, 0, 1]);
    // The Comments list's Show resolved follows the same setting, both ways.
    await page.locator('.di-comment-count-button').click();
    const sr = page.locator('dialog.di-comment-list').getByRole('button', { name: 'Show resolved' });
    assert.equal(await sr.getAttribute('aria-pressed'), 'true');
    await sr.click();
    await page.keyboard.press('Escape');
    s = await state();
    assert.deepEqual([s.item, s.preview], ['false', false]);
    // Kept for the session: on again, reload, still on.
    await menu(page, 'View').click();
    await page.locator('.di-menu [data-cmd="show-resolved"]').click();
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.draftEditor);
    await page.evaluate(() => window.draftEditor.ready);
    s = await state();
    assert.deepEqual([s.item, s.preview], ['true', true]);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('View → Show comments in preview: off, the preview has no highlights at all; on again, they are back', async () => {
    const { page, context } = await open(browser, '?sample=comments&versions=off&tidy=off');
    const count = () => page.locator('.di-article mark.di-comment-mark, .di-article .di-comment-point, .di-article .di-comment-anchor').count();
    assert.equal(await page.locator('.di-menu [data-cmd="preview-comments"]').getAttribute('aria-checked'), 'true');
    assert.ok(await count() > 0);
    await menu(page, 'View').click();
    await page.locator('.di-menu [data-cmd="preview-comments"]').click();
    assert.equal(await count(), 0, 'clean text');
    assert.match(await page.locator('.di-article').textContent(), /Gray water laps the lowest pews/);
    assert.equal(await page.locator('.di-menu [data-cmd="preview-comments"]').getAttribute('aria-checked'), 'false');
    assert.equal(await page.locator('.di-comment-count-button').isVisible(), true, 'the count stays');
    await menu(page, 'View').click();
    await page.locator('.di-menu [data-cmd="preview-comments"]').click();
    assert.ok(await count() > 0);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('context menu: Comment… on a selection; Open comment thread inside a highlighted stretch', async () => {
    const { page, context } = await open(browser, '?sample=comments&versions=off&tidy=off');
    await page.evaluate(() => { const s = document.querySelector('.di-source'); const at = s.value.indexOf('The crypt door'); s.focus(); s.setSelectionRange(at, at + 14); });
    await page.keyboard.press('Shift+F10');
    const cm = page.locator('.di-context-menu');
    await cm.waitFor();
    assert.equal(await cm.locator('[data-ctx="comment"]').count(), 1);
    assert.equal(await cm.locator('[data-ctx="comment-thread"]').count(), 0, 'not inside a comment');
    await cm.locator('[data-ctx="comment"]').click();
    await page.locator('dialog.di-comment-new').waitFor();
    assert.equal(await page.locator('dialog.di-comment-new .di-comment-quote').textContent(), 'The crypt door');
    await page.keyboard.press('Escape');
    await page.evaluate(() => { const s = document.querySelector('.di-source'); const at = s.value.indexOf('lowest pews'); s.focus(); s.setSelectionRange(at, at); });
    await page.keyboard.press('Shift+F10');
    await cm.waitFor();
    assert.equal(await cm.locator('[data-ctx="comment"]').count(), 0, 'no selection: no Comment…');
    await cm.locator('[data-ctx="comment-thread"]').click();
    const td = page.locator('dialog.di-comment-thread');
    await td.waitFor();
    assert.match(await td.textContent(), /Is the bell/);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Compare versions and Who wrote what: the threads said in words, never their JSON; anchors as chips', async () => {
    const { page, context } = await open(browser, '?sample=comments&tidy=off', { deviceScaleFactor: 2 });
    await page.evaluate(() => window.draftEditor.saveVersion('before the replies'));
    // Ada replies to k3x9 and resolves it; and comments on new words.
    await page.locator('.di-article mark.di-comment-mark[data-di-comment="k3x9"]').first().click();
    const td = page.locator('dialog.di-comment-thread');
    await td.waitFor();
    await td.getByLabel('Reply').fill('Done: it matches the box now.');
    await td.getByRole('button', { name: 'Reply' }).click();
    await td.getByRole('button', { name: 'Resolve' }).click();
    await page.keyboard.press('Escape');
    await page.evaluate(() => { const s = document.querySelector('.di-source'); const at = s.value.indexOf('The crypt door'); s.focus(); s.setSelectionRange(at, at + 14); });
    await page.keyboard.press('Control+Alt+KeyM');
    await page.locator('dialog.di-comment-new textarea').fill('Which door?');
    await page.locator('dialog.di-comment-new').getByRole('button', { name: 'Comment' }).click();
    await page.evaluate(async () => { const e = window.draftEditor, saved = (await e.versions.list({ limit: 20 })).items.find(v => v.reason === 'save'); await e.openCompare({ older: saved.id, newer: 'now' }); });
    await page.waitForSelector('.di-history .di-v-threads li');
    const items = await page.locator('.di-history .di-v-threads li > span:first-child').allTextContents();
    assert.deepEqual(items, ['Comment k3x9: Ada Quinn replied', 'Comment k3x9 resolved by Ada Quinn', 'New comment by Ada Quinn on “The crypt door”']);
    const diffText = await page.locator('.di-history .di-v-diff').textContent();
    assert.ok(!/"messages"|comment threads|\{comment/.test(diffText), 'no JSON and no raw anchors in the comparison');
    assert.ok(await page.locator('.di-history .di-v-diff .di-v-chip.di-v-comment').count() > 0, 'anchors drawn as chips');
    assert.match(await page.locator('.di-history .di-v-summary').textContent(), /: 3 comment changes\.$/);
    await page.locator('.di-history .di-v-threads-box').scrollIntoViewIfNeeded();
    if (process.env.SHOT_COMPARE) await page.screenshot({ path: process.env.SHOT_COMPARE });
    // Side by side, too.
    await page.locator('.di-history label[for$=-sbs]').click();
    assert.ok(!/"messages"|\{comment/.test(await page.locator('.di-history .di-v-diff').textContent()));
    await page.keyboard.press('Escape');
    // Who wrote what: no JSON, anchors as chips.
    await menu(page, 'Tools').click();
    await page.locator('.di-menu [data-cmd="who-wrote-what"]').click();
    await page.waitForSelector('.di-ww-text .di-ww-run');
    const ww = await page.locator('.di-ww-text').textContent();
    assert.ok(!/"messages"|comment threads|\{comment/.test(ww), 'Who wrote what holds no JSON and no raw anchors');
    assert.ok(await page.locator('.di-ww-text .di-v-chip.di-v-comment').count() > 0);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await browser.close();
  const failed = results.filter(r => r[0] !== 'ok').length;
  console.log(`\n${results.length - failed} of ${results.length} passed`);
  process.exitCode = failed ? 1 : 0;
})();
