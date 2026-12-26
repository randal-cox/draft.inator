// A browser check of the Google Docs import's third round, in headless Chromium (not part of `npm test`). Serve the
// repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8870 &
//   node test/browser/import-round3.check.cjs      (DRAFT_URL=… for another address; SHOT=path.png for the review)
// It needs Playwright with its Chromium. A made-up Google-style .docx (tools/gdocs-fixture.js, built here) with two
// one-cell tables drawn alike at half the column, a header and footer, and two comment threads: the review draws the
// box as the file did (fill, border, half width); the file's page setup is offered and taken; a group made into boxes
// of a named style; the header and footer as blocks. Then the comments: a thread closes when resolved; Tools →
// Comments → Go through them, Resolve and on to the next, with a count; no name asked once one is known. Then the
// Figure dialog offers "As imported (17%)"; and Import citations' Leave as typed marks "[6]" so the banner goes.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

const BASE = process.env.DRAFT_URL || 'http://localhost:8870/demo/editor/';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 6).join('\n     ')); }
}
async function open(browser, query) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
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
const real = errors => errors.filter(e => !/Failed to load resource|ERR_|net::|404/.test(e));

(async () => {
  const F = await import(path.join(__dirname, '..', '..', 'tools', 'gdocs-fixture.js'));
  const { gdocx, p, r, table, sect, field, tab, commentStart, commentEnd } = F;
  const boxCell = text => table([[{ text, borders: { sz: 12, color: '38761d' }, shd: 'd9ead3' }]], { tblW: '4680' });
  const docx = Buffer.from(gdocx({
    body: [p(r('The Fen Road'), { style: 'Heading1' }), p([r('The '), commentStart(0), r('causeway'), commentEnd(0), r(' floods at dusk.')]),
      boxCell('Swarms move once a round.'), p(r('Between the boxes.')), boxCell('Light drives them back.'),
      p([r('Pay the '), commentStart(1), r('toll'), commentEnd(1), r(' twice.')])].join(''),
    comments: [{ id: 0, author: 'Wren Alder', date: '2026-12-01T10:00:00Z', paraId: '1A2B3C4D', text: 'Which dusk?' },
      { id: 1, author: 'Wren Alder', date: '2026-12-01T10:05:00Z', paraId: '1A2B3C4E', text: 'How much?' }],
    headers: [{ id: 'rId40', kind: 'header', xml: p([r('Lantern Press'), tab, r('Page '), field('PAGE')], { tabs: [['center', 4680], ['right', 9360]] }) },
      { id: 'rId41', kind: 'footer', xml: p(r('Draft'), { jc: 'center' }) }],
    last: sect({ refs: [['header', 'default', 'rId40'], ['footer', 'default', 'rId41']] })
  }));
  const browser = await chromium.launch();
  const { page, context } = await open(browser, '?versions=off&tidy=off');   // the plain text box, to read its selection

  await check('the review draws the box as the file did, offers the page setup, and makes a named style', async () => {
    await page.evaluate(() => { window.draftEditor.text = ''; });
    await menu(page, 'File').click();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('menuitem', { name: 'Import a file…' }).click()]);
    await chooser.setFiles({ name: 'fen-road.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: docx });
    const dlg = page.locator('dialog.di-cap-dialog');
    await dlg.waitFor();
    const look = dlg.locator('.di-review-look-page aside.di-box').first();
    const drawn = await look.evaluate(a => { const cs = getComputedStyle(a), page = a.parentElement.getBoundingClientRect(); return { bg: cs.backgroundColor, border: cs.borderTopWidth, style: cs.borderTopStyle, share: a.getBoundingClientRect().width / page.width }; });
    assert.notEqual(drawn.bg, 'rgba(0, 0, 0, 0)', 'filled');
    assert.equal(drawn.style, 'solid');
    assert.ok(drawn.share > 0.4 && drawn.share < 0.6, 'about half the column: ' + drawn.share);
    assert.match(await dlg.locator('.di-review-look-said').first().textContent(), /50% of the column/);
    if (process.env.SHOT) await dlg.screenshot({ path: process.env.SHOT });
    // The page setup: offered, and taken on a click.
    await dlg.getByRole('button', { name: 'Use the file\'s page setup' }).click();
    const settings = await page.evaluate(() => window.draftEditor.documentSettings.page);
    assert.equal(settings.size, 'letter'); assert.equal(settings.first_page, 'same'); assert.equal(settings.header.right, '');
    // A named style for the group.
    const group = dlg.locator('.di-review-group').first();
    await group.locator('select').selectOption('new');
    await group.locator('input[type=text]').fill('Swarm note');
    await group.locator('.di-cap-attach').click();
    const text = await page.evaluate(() => window.draftEditor.text);
    assert.equal((text.match(/\{box swarm-note \| /g) || []).length, 2, 'the name and the look (the demo keeps no presets)');
    assert.match(text, /^\{header left\}\nLantern Press\n\{header end\}\n\n\{header center\}\nPage \{page\}\n\{header end\}\n\n\{footer center\}\nDraft\n\{footer end\}/);
    if (await dlg.isVisible()) await dlg.getByRole('button', { name: 'Close' }).click();
    assert.deepEqual(real(page.errors), []);
  });

  await check('comments: resolving closes the thread; Go through them resolves and moves on, with a count, asking no name twice', async () => {
    await page.evaluate(() => localStorage.setItem('draft.inator:commenter', 'Tester'));
    await page.evaluate(() => window.draftEditor.openComments());
    const list = page.locator('dialog.di-comment-list');
    await list.waitFor();
    await list.locator('.di-comment-row').first().click();
    const thread = page.locator('dialog.di-comment-thread');
    await thread.waitFor();
    assert.match(await thread.locator('.di-comment-as').textContent(), /As Tester/);
    await thread.getByRole('button', { name: 'Resolve' }).click();
    await thread.waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => window.draftEditor.comments().filter(t => t.open).length), 1);
    // Back in the list: go through what's open.
    await list.getByRole('button', { name: /Go through 1 open/ }).click();
    const bar = page.locator('.di-comment-walk');
    await bar.waitFor();
    assert.match(await bar.locator('.di-comment-walk-pos').textContent(), /Comment 1 of 1 open · on “toll”/);
    assert.equal(await page.evaluate(() => { const t = document.querySelector('.di-source'); return t.value.slice(t.selectionStart, t.selectionEnd); }), 'toll');
    await bar.getByRole('button', { name: 'Resolve' }).click();
    await bar.waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => window.draftEditor.comments().filter(t => t.open).length), 0);
    const resolved = await page.evaluate(() => window.draftEditor.comments().map(t => t.resolved?.by));
    assert.deepEqual(resolved, ['Tester', 'Tester']);
  });

  await check('the Figure dialog offers the imported width', async () => {
    await page.evaluate(() => { window.draftEditor.text = '{figure /uploads/r3.png | alt:"A map" | width:17%}\n'; });
    await page.evaluate(() => { const t = document.querySelector('.di-source'); t.focus(); t.setSelectionRange(3, 3); });
    await page.keyboard.press('Control+e');
    const opt = page.locator('dialog select option', { hasText: 'As imported (17%)' });
    await opt.waitFor({ state: 'attached' });
    assert.equal(await opt.evaluate(o => o.selected), true);
    await page.keyboard.press('Escape');
  });
  await check('Pages layout draws a figure at its imported width, as the Web preview does', async () => {
    await page.evaluate(() => { window.draftEditor.text = 'Words before.\n\n{figure /uploads/red-mask.png | alt:"A red mask" | width:17%}\n\nWords after.\n'; });
    await page.evaluate(() => { window.draftEditor.pageView = 'pages'; });
    await page.waitForFunction(() => /\d+ pages?/.test(document.querySelector('.di-pages-count')?.textContent || ''));
    await page.waitForTimeout(500);
    const share = await page.evaluate(() => {
      const host = [...document.querySelectorAll('*')].find(e => e.shadowRoot && e.shadowRoot.querySelector('.di-sheet'));
      const fig = host.shadowRoot.querySelector('.di-sheet-body figure');
      return fig.getBoundingClientRect().width / fig.closest('.di-sheet-body').getBoundingClientRect().width;
    });
    assert.ok(Math.abs(share - 0.17) < 0.02, 'about 17% of the column: ' + share);
    await page.evaluate(() => { window.draftEditor.pageView = 'web'; });
  });
  await context.close();

  await check('Import citations: Leave as typed marks "[6]" so it isn\'t suggested again, and the banner goes', async () => {
    const { page, context } = await open(browser, '?versions=off');
    await page.evaluate(() => { window.draftEditor.text = 'The crossing took (May 2025) to plan, as Harbor Almanac: Tide Tables said.'; });
    await page.locator('.di-source').click();
    await page.keyboard.press('End'); await page.keyboard.press('Control+End');
    await page.keyboard.type('\n');   // typed, as a writer would: the banner looks
    const bar = page.locator('.di-typed');
    await bar.waitFor({ state: 'visible', timeout: 5000 });
    await bar.getByRole('button', { name: 'Import citations' }).click();
    const dlg = page.locator('dialog.di-import');
    await dlg.waitFor();
    await dlg.locator('label', { hasText: 'Leave as typed' }).first().click();
    const apply = dlg.locator('.di-actions .di-primary');
    assert.match(await apply.textContent(), /Leave 1 as typed/);
    await apply.click();
    assert.equal(await page.evaluate(() => window.draftEditor.text), 'The crossing took \\(May 2025) to plan, as Harbor Almanac: Tide Tables said.\n');
    await page.waitForTimeout(1500);
    assert.equal(await bar.isVisible(), false, 'the banner went');
    assert.match(await page.locator('.di-article').first().textContent(), /took \(May 2025\) to plan/);
    await context.close();
  });

  await browser.close();
  const failed = results.filter(x => x[0] !== 'ok').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
