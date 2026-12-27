// A browser check of access passages and the Access bar, in headless Chromium (not part of `npm test`, which runs on
// Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8921 &
//   DRAFT_URL=http://localhost:8921/demo/editor/ node test/browser/access.check.cjs   (SHOT=path.png for a screenshot)
// It needs Playwright (require('playwright')) with its Chromium. The demo declares two condition sets (audience:
// public, reviewer, editor; medium: web, print). The Access bar has one dropdown per condition and a note that a view
// isn't access control; Tidy view shows passages as chips that name the condition and values; Insert → Access…
// offers the app's values and writes the passage; Tools → Check what this copy reveals… lists suggestions (the app's
// identity terms and its own findings) and wraps one in one click; File → Download this copy and
// editor.accessText() give the same text; Find's "This copy" searches the bar's copy. On ?sample=access: the
// reviewer copy names nobody (no comment highlights, no comment authors, no other wording in the preview, Export →
// HTML, or the download) and counts its own words, and editor + print shows the passage for both. A passage that
// can't be read stops Print, Export → HTML, and the download, while the text itself is kept. Synthetic text only.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8921/demo/editor/';
const TEXT = `# A synthetic study of masks

{access audience:reviewer:"An earlier study" | otherwise:"Our earlier study"} found that masks change how a line is said.
Ada Lovelace ran the sessions. In our previous work we counted the lines.

The data are on [the lab site](https://example.org/lovelace-lab/data).

{access audience:reviewer}
{access otherwise}
## Acknowledgements

We thank the Example Foundation for the card and paint.
{access end}

## Results

Most lines were louder with a mask on.
`;
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 5).join('\n     ')); }
}
const menu = (page, name) => page.locator('.di-menubar > .di-view > .di-menu-button', { hasText: name });
async function choose(page, top, ...path) {
  await menu(page, top).click();
  for (const [i, p] of path.entries()) {
    const item = page.locator('.di-menu:not([hidden]) [role^=menuitem]', { hasText: p }).first();
    if (i < path.length - 1) await item.hover(); else await item.click();
  }
}
const pick = (page, cond, value) => page.locator(`.di-access-bar select[data-condition="${cond}"]`).selectOption(value);

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE + '?versions=off', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(async t => { await window.draftEditor.ready; window.draftEditor.text = t; }, TEXT);

  await check('the Access bar: one dropdown per condition, the defaults chosen, and a note that a view is not access control', async () => {
    const bar = page.locator('.di-access-bar');
    assert.equal(await bar.getAttribute('role'), 'group');
    assert.equal(await bar.locator('select').count(), 2);
    assert.equal(await bar.getByLabel('Audience').inputValue(), 'public');
    assert.equal(await bar.getByLabel('Medium').inputValue(), 'web');
    assert.match(await bar.innerText(), /A view, not access control/);
    assert.deepEqual(await page.evaluate(() => window.draftEditor.access), { audience: 'public', medium: 'web' });
    const html = await page.locator('.di-article').innerText();
    assert.match(html, /Our earlier study found/);
    assert.match(html, /Acknowledgements/);
  });

  await check('Audience: Reviewer shows the reviewer wording, and says what the copy conceals', async () => {
    await pick(page, 'audience', 'reviewer');
    const html = await page.locator('.di-article').innerText();
    assert.match(html, /An earlier study found/);
    assert.ok(!/Our earlier study|Example Foundation/.test(html));
    assert.match(await page.locator('.di-access-note').innerText(), /conceals authors, comments, versions, running/);
    assert.equal(await page.evaluate(() => window.draftEditor.access.audience), 'reviewer');
  });

  await check('Tidy view shows each passage as a chip that names the condition and values, with its sentence', async () => {
    const chips = page.locator('.di-tidy-host').locator('.di-tidy-access');
    assert.ok(await chips.count() >= 4);
    assert.match(await chips.first().getAttribute('data-words'), /^Access: Audience Reviewer “An earlier study” · otherwise “Our earlier study”$/);
    assert.match(await chips.first().getAttribute('aria-label'), /^Access: Audience Reviewer “An earlier study”.*Click/);
    assert.equal(await chips.first().getAttribute('aria-description'), 'Readers whose audience is Reviewer read “An earlier study”; everyone else reads “Our earlier study”.');
    await chips.first().hover();
    await page.locator('.di-tidy-tip:not([hidden])').first().waitFor({ timeout: 3000 });
    assert.match(await page.locator('.di-tidy-tip:not([hidden])').first().innerText(), /audience is Reviewer read/);
  });

  await check('Insert → Access… offers the app\'s values for the selection and writes the passage', async () => {
    await page.evaluate(() => { const src = document.querySelector('.di-tidy-host').tidyView; const t = src.state.doc.toString(); const a = t.indexOf('Most lines'); src.dispatch({ selection: { anchor: a, head: a + 'Most lines'.length } }); });
    await choose(page, 'Insert', 'Access…');
    const dialog = page.locator('dialog.di-access-dialog');
    await dialog.waitFor();
    assert.ok(await dialog.getAttribute('aria-labelledby'));
    assert.equal(await dialog.getByLabel('They read').inputValue(), 'Most lines');
    for (const v of ['Public', 'Reviewer', 'Editor', 'Web page', 'Print']) assert.equal(await dialog.getByLabel(v, { exact: true }).count(), 1, v);
    await dialog.getByLabel('Editor', { exact: true }).check();
    await dialog.getByLabel('Print', { exact: true }).check();
    await dialog.getByLabel('Something for everyone else (otherwise)').check();
    await dialog.getByLabel('Everyone else reads').fill('Many lines');
    assert.equal(await dialog.locator('output').innerText(), '{access audience:editor medium:print:"Most lines" | otherwise:"Many lines"}');
    assert.match(await dialog.locator('.di-access-explain').innerText(), /Only readers whose audience is Editor and whose medium is Print see this passage/);
    await dialog.getByRole('button', { name: 'Insert' }).click();
    assert.match(await page.evaluate(() => window.draftEditor.text), /\{access audience:editor medium:print:"Most lines" \| otherwise:"Many lines"\} were louder/);
    await page.keyboard.press('Control+z');
  });

  await check('Tools → Check what this copy reveals… lists suggestions for the bar\'s copy, and one click withholds a name', async () => {
    await choose(page, 'Tools', 'Check what this copy reveals…');
    const dialog = page.locator('dialog.di-reveal-check');
    await dialog.waitFor();
    const text = await dialog.innerText();
    for (const re of [/For Audience: Reviewer · Medium: Web page/, /Names/, /Ada Lovelace/, /our previous work/, /lovelace-lab/]) assert.match(text, re);
    assert.ok(!/Example Foundation/.test(text), 'the acknowledgements are already left out of this copy');
    const before = await dialog.locator('.di-reveal-hit').count();
    if (process.env.SHOT) {
      await dialog.evaluate(d => { d.style.margin = '0'; d.style.left = '16px'; d.style.top = '200px'; d.style.maxHeight = '660px'; d.style.width = '640px'; });
      await page.screenshot({ path: process.env.SHOT });
    }
    await dialog.locator('.di-reveal-hit', { hasText: 'Ada Lovelace' }).getByRole('button', { name: 'Withhold in this copy' }).click();
    assert.equal(await dialog.locator('.di-reveal-hit').count(), before - 1);
    assert.match(await page.evaluate(() => window.draftEditor.text), /\{access audience:reviewer:"\[Author\]" \| otherwise:"Ada Lovelace"\} ran/);
    await dialog.getByRole('button', { name: 'Close' }).click();
  });

  await check('File → Download this copy gives editor.accessText()', async () => {
    const [dl] = await Promise.all([page.waitForEvent('download'), choose(page, 'File', 'Download this copy (.md)')]);
    assert.match(dl.suggestedFilename(), /-reviewer-web\.md$/);
    const got = require('node:fs').readFileSync(await dl.path(), 'utf8');
    assert.equal(got, await page.evaluate(() => window.draftEditor.accessText()));
    assert.equal(got, await page.evaluate(() => window.draftEditor.accessText({ audience: 'reviewer', medium: 'web' })));
    assert.ok(!/Ada Lovelace|Our earlier|Example Foundation/.test(got));
  });

  await check('Find: This copy searches the bar\'s copy; This text the exact source', async () => {
    await page.keyboard.press('Escape');
    await page.evaluate(() => document.querySelector('.di-tidy-host').tidyView.focus());
    await page.keyboard.press('Control+f');
    const fd = page.locator('.di-find-dialog');
    await fd.waitFor();
    await fd.getByLabel('This copy').check();
    await fd.locator('.di-fd-q').fill('earlier study');
    assert.match(await fd.locator('.di-fd-status').innerText(), /of 1\b/);
    await fd.locator('.di-fd-q').fill('Our earlier');
    const none = await fd.locator('.di-fd-status').innerText();
    assert.doesNotMatch(none, /of \d/, none);
    await fd.getByLabel('This text (exact source)').check();
    assert.match(await fd.locator('.di-fd-status').innerText(), /of 1\b/);
    await page.keyboard.press('Escape');
  });

  await check('?sample=access: two condition sets; the reviewer copy names nobody, in the preview, Export → HTML, and the download', async () => {
    const p2 = await context.newPage();
    p2.on('pageerror', e => errors.push(e.message));
    await p2.goto(BASE + '?sample=access&versions=off', { waitUntil: 'networkidle' });
    await p2.waitForFunction(() => window.draftEditor);
    await p2.evaluate(async () => { await window.draftEditor.ready; });
    const art = () => p2.locator('.di-article').innerText();
    assert.match(await art(), /Our earlier study \(Lovelace and Hopper 2024\)/);
    assert.match(await art(), /can be downloaded from the results page/, 'medium web: the web case');
    assert.doesNotMatch(await art(), /Line numbers are printed/);
    assert.ok(await p2.locator('.di-article .di-comment-mark').count() > 0, 'the public preview highlights the comment');
    const publicWords = await p2.evaluate(() => window.draftEditor.wordCount().words);
    // Editor on paper: the passage for reviewers or editors in print, and the editor's case first.
    await pick(p2, 'audience', 'editor'); await pick(p2, 'medium', 'print');
    assert.match(await art(), /Line numbers are printed/);
    assert.match(await art(), /Note for the editor/);
    // The reviewer copy, on the web.
    await pick(p2, 'audience', 'reviewer'); await pick(p2, 'medium', 'web');
    const text = await art();
    assert.match(text, /An earlier study \[withheld\]/);
    for (const re of [/Hopper 2024/, /Example Foundation/, /Mara Ellison/, /Jun Park/, /Line numbers/]) assert.doesNotMatch(text, re);
    assert.equal(await p2.locator('.di-article .di-comment-mark, .di-article .di-comment-anchor, .di-article .di-comment-point').count(), 0, 'no comment highlights in a copy that conceals comments');
    const reviewerWords = await p2.evaluate(() => window.draftEditor.wordCount().words);
    assert.ok(reviewerWords < publicWords, `reviewer ${reviewerWords} < public ${publicWords}`);
    // The check: the app's own finding (a link to its results page) for this copy, and names.
    await choose(p2, 'Tools', 'Check what this copy reveals…');
    const dialog = p2.locator('dialog.di-reveal-check');
    await dialog.waitFor();
    await p2.waitForFunction(() => /The app’s own check found/.test(document.querySelector('dialog.di-reveal-check')?.innerText || ''));
    assert.match(await dialog.innerText(), /Found by the app[\s\S]*results page, which only signed-in members can open/);
    assert.match(await dialog.innerText(), /Ada Lovelace/);
    await dialog.getByRole('button', { name: 'Close' }).click();
    // Export → HTML follows the bar, and names nobody.
    const [html] = await Promise.all([p2.waitForEvent('download'), choose(p2, 'File', 'Export', 'HTML (.html)')]);
    const pageHTML = require('node:fs').readFileSync(await html.path(), 'utf8');
    assert.match(pageHTML, /An earlier study/);
    for (const re of [/Hopper 2024/, /Example Foundation/, /Mara Ellison/, /Jun Park/, /di-comment/, /draft-inator-version/]) assert.doesNotMatch(pageHTML, re);
    const [dl] = await Promise.all([p2.waitForEvent('download'), choose(p2, 'File', 'Download this copy (.md)')]);
    const md = require('node:fs').readFileSync(await dl.path(), 'utf8');
    for (const re of [/\{comment/, /Mara Ellison/, /Jun Park/, /Hopper 2024/, /Example Foundation/, /\{access/]) assert.doesNotMatch(md, re);
    assert.equal(md, await p2.evaluate(() => window.draftEditor.accessText()));
    // Export → Markdown is the exact source, labelled so.
    await menu(p2, 'File').click();
    await p2.locator('.di-menu:not([hidden]) [role^=menuitem]', { hasText: 'Export' }).first().hover();
    assert.equal(await p2.locator('.di-menu:not([hidden]) [role^=menuitem]', { hasText: 'Markdown, the exact source (.md)' }).count(), 1);
    await p2.keyboard.press('Escape'); await p2.keyboard.press('Escape');
    // No "anonymous" anywhere in the menus.
    const menusText = await p2.evaluate(() => [...document.querySelectorAll('.di-menubar [role^=menuitem]')].map(n => n.textContent).join(' '));
    assert.doesNotMatch(menusText, /anonym/i);
    await pick(p2, 'audience', 'public');
    assert.ok(await p2.locator('.di-article .di-comment-mark').count() > 0, 'back in the public copy, the highlight is back');
    await p2.close();
  });

  await check('a malformed passage: the bar says so, the passage is left out, and no copy is printed, exported, or downloaded', async () => {
    await page.evaluate(() => { window.draftEditor.text += '\n{access audience:reviewer:"x"\n'; });
    assert.match(await page.locator('.di-access-note').innerText(), /can’t be read and is left out/);
    assert.ok(await page.locator('.di-access-bar.di-access-trouble').count() === 1);
    await choose(page, 'File', 'Download this copy (.md)');
    assert.match(await page.locator('.di-status').innerText(), /This copy wasn’t made/);
    const thrown = await page.evaluate(() => { try { window.draftEditor.accessText(); return null; } catch (e) { return [e.name, e.problems.length, e.problems[0].code]; } });
    assert.deepEqual(thrown, ['AccessError', 1, 'syntax']);
    await choose(page, 'File', 'Print…');
    assert.match(await page.locator('.di-status').innerText(), /Print not made/);
    let exported = false;
    page.once('download', () => { exported = true; });
    await choose(page, 'File', 'Export', 'HTML (.html)');
    await page.waitForTimeout(300);
    assert.equal(exported, false);
    assert.match(await page.locator('.di-status').innerText(), /HTML export not made/);
    // The exact source is kept as written, so it can be saved and repaired.
    assert.match(await page.evaluate(() => window.draftEditor.text), /\{access audience:reviewer:"x"\n$/);
  });

  await check('no errors in the console', async () => assert.deepEqual(errors, []));
  await browser.close();
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})();
