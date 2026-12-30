// A browser check of View → Proofread, in headless Chromium (not part of `npm test`, which runs on Node alone). Serve
// the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8921 &
//   DRAFT_URL=http://localhost:8921/demo/editor/ node test/browser/proofread.check.cjs
// It needs Playwright (require('playwright')) with its Chromium. Prose is edited in place and Done writes it back as
// one Undo step; gray words can't be changed. With access passages (#195), the copy the Access bar shows is what is
// proofread: its inline wording is prose in its sentence, a block part it doesn't read is absent, and a change keeps
// the markers and the other wording exactly. Synthetic text only.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8921/demo/editor/';
const TEXT = `# A synthetic study

The {access audience:reviewer:"recent study" | otherwise:"our recnt study"} found an efect {cite bell-1992-ritual | cue:"Bell 1992"}.

{access audience:reviewer}
{access otherwise}
A. Author and B. Author

Example Universty
{access end}
`;
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 5).join('\n     ')); }
}
const menu = (page, name) => page.locator('.di-menubar > .di-view > .di-menu-button', { hasText: name });
async function choose(page, top, item) {
  await menu(page, top).click();
  await page.locator('.di-menu:not([hidden]) [role^=menuitem]', { hasText: item }).first().click();
}
// The preview control: its button opens the panel with one select per condition.
const pick = async (page, cond, value) => {
  const bar = page.locator('.di-access-bar');
  if (await bar.locator('.di-access-panel').isHidden()) await bar.locator('button.di-access-toggle').click();
  await bar.locator(`.di-access-panel select[data-condition="${cond}"]`).selectOption(value);
};
// Select `word` in the box holding it, and type over it (as a writer, or Grammarly, would).
async function retype(page, word, by) {
  await page.evaluate(w => {
    for (const box of document.querySelectorAll('.di-pf-text')) {
      const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const i = n.nodeValue.indexOf(w);
        if (i < 0) continue;
        box.focus();
        const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + w.length);
        const s = getSelection(); s.removeAllRanges(); s.addRange(r);
        return;
      }
    }
    throw new Error('not shown: ' + w);
  }, word);
  await page.keyboard.type(by);
}
const boxes = page => page.locator('.di-proofread .di-pf-text').allInnerTexts();

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  const open = async () => {
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(BASE + '?versions=off', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.draftEditor);
    await page.evaluate(async t => { await window.draftEditor.ready; window.draftEditor.text = t; }, TEXT);
    return page;
  };

  await check('the public copy: its wording is prose in its sentence, the byline is two paragraphs, and the citation is a gray word', async () => {
    const page = await open();
    await choose(page, 'View', 'Proofread: just the prose');
    await page.locator('.di-proofread').waitFor();
    const shown = await boxes(page);
    assert.ok(shown.some(t => /^The our recnt study found an efect/.test(t)), shown.join(' | '));
    assert.ok(shown.includes('A. Author and B. Author') && shown.includes('Example Universty'), shown.join(' | '));
    assert.ok(!shown.join(' ').includes('recent study'), 'the reviewer wording is not on this surface');
    assert.match(await page.locator('.di-pf-copy').innerText(), /the copy for Audience: Public/);
    assert.equal(await page.locator('.di-pf-keep.di-pf-citation').count(), 1);
    await retype(page, 'recnt', 'recent');
    await retype(page, 'efect', 'effect');
    await retype(page, 'Universty', 'University');
    await page.getByRole('button', { name: 'Done (Esc)' }).click();
    const now = await page.evaluate(() => window.draftEditor.text);
    assert.equal(now, TEXT.replace('recnt', 'recent').replace('efect', 'effect').replace('Universty', 'University'), 'only the prose changed; markers and the reviewer wording kept exactly');
    await page.evaluate(() => document.querySelector('.di-tidy-host').tidyView.focus());
    await page.keyboard.press('Control+z');
    assert.equal(await page.evaluate(() => window.draftEditor.text), TEXT, 'one Undo takes the whole session back');
    await page.close();
  });

  await check('the reviewer copy: the reviewer wording is prose, the byline is absent, and a quote typed in the wording is written escaped', async () => {
    const page = await open();
    await pick(page, 'audience', 'reviewer');
    await choose(page, 'View', 'Proofread: just the prose');
    await page.locator('.di-proofread').waitFor();
    const shown = await boxes(page);
    assert.ok(shown.some(t => /^The recent study found an efect/.test(t)), shown.join(' | '));
    assert.ok(!/Author|Universty|our recnt/.test(shown.join(' ')), shown.join(' | '));
    await retype(page, 'recent study', 'recent "large" study');
    await page.getByRole('button', { name: 'Done (Esc)' }).click();
    const now = await page.evaluate(() => window.draftEditor.text);
    assert.equal(now, TEXT.replace('reviewer:"recent study"', 'reviewer:"recent \\"large\\" study"'));
    assert.match(await page.locator('.di-article').innerText(), /The recent "large" study found/);
    await page.close();
  });

  await check('without access passages Proofread is as before: no copy note, and a gray word can\'t be changed', async () => {
    const page = await open();
    await page.evaluate(() => { window.draftEditor.text = 'A mask chnages who may speak {cite bell-1992-ritual | cue:"Bell 1992"}.\n'; });
    await choose(page, 'View', 'Proofread: just the prose');
    await page.locator('.di-proofread').waitFor();
    assert.equal(await page.locator('.di-pf-copy').count(), 0);
    await retype(page, 'chnages', 'changes');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => window.draftEditor.text), 'A mask changes who may speak {cite bell-1992-ritual | cue:"Bell 1992"}.\n');
    await page.close();
  });

  await check('no errors in the console', async () => assert.deepEqual(errors, []));
  await browser.close();
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})();
