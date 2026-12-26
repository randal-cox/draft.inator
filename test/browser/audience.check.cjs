// A browser check of audience passages and the reviewer copy, in headless Chromium (not part of `npm test`, which runs
// on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8810 &
//   node test/browser/audience.check.cjs        (DRAFT_URL=… for another address; SHOT=path.png for a screenshot)
// It needs Playwright (require('playwright')) with its Chromium. View → Audience → Reviewer copy shows the reviewer
// copy with its banner; Tidy view shows a passage as a chip; Insert → Anonymous wording… prefills Public from the
// selection and writes the passage; Tools → Check anonymity… lists suggestions and wraps one in one click; File →
// Download reviewer copy and editor.audienceText('reviewers') give the same text. The anonymous part, on the demo's
// ?sample=anonymous: the reviewer copy names nobody (no comment highlights, no comment authors, no public wording in
// the preview, Export → HTML, or the download), counts its own words, and the palette lists each copy; a passage that
// can't be read stops Print and Export → HTML as it stops the download. Synthetic text only.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8810/demo/editor/';
const TEXT = `# A synthetic study of masks

{access reviewers:"An earlier study" | otherwise:"Our earlier study"} found that masks change how a line is said.
Ada Lovelace ran the sessions. In our previous work we counted the lines.

The data are on [the lab site](https://example.org/lovelace-lab/data).

{access reviewers}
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
  // A submenu opens on hover (a click on its item toggles it), as a pointer user meets it.
  for (const [i, p] of path.entries()) {
    const item = page.locator('.di-menu:not([hidden]) [role^=menuitem]', { hasText: p }).first();
    if (i < path.length - 1) await item.hover(); else await item.click();
  }
}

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

  await check('the public preview reads the public wording, with no banner', async () => {
    const html = await page.locator('.di-article').innerText();
    assert.match(html, /Our earlier study found/);
    assert.match(html, /Acknowledgements/);
    assert.equal(await page.locator('.di-audience-bar').isHidden(), true);
  });

  await check('View → Audience → Reviewer copy: reviewer wording, a banner, and the menu item checked', async () => {
    await choose(page, 'View', 'Audience', 'Reviewer copy');
    const html = await page.locator('.di-article').innerText();
    assert.match(html, /An earlier study found/);
    assert.ok(!/Our earlier study|Example Foundation/.test(html));
    assert.match(await page.locator('.di-audience-bar').innerText(), /Reviewer copy/i);
    assert.equal(await page.locator('button[data-audience="reviewers"]').getAttribute('aria-checked'), 'true');
    assert.equal(await page.evaluate(() => window.draftEditor.audience), 'reviewers');
  });

  await check('Tidy view shows each passage as a chip with a spoken name', async () => {
    const chips = page.locator('.di-tidy-host').locator('.di-tidy-access');
    assert.ok(await chips.count() >= 4);
    assert.match(await chips.first().getAttribute('aria-label'), /Anonymous wording: the public copy reads “Our earlier study”/);
    // Explain this chip (#175's explainAccess): the sentence, as the chip's description and its tooltip's text.
    assert.equal(await chips.first().getAttribute('aria-description'), 'Reviewers read “An earlier study”; everyone else reads “Our earlier study”.');
    await chips.first().hover();
    await page.locator('.di-tidy-tip:not([hidden])').first().waitFor({ timeout: 3000 });
    assert.match(await page.locator('.di-tidy-tip:not([hidden])').first().innerText(), /Reviewers read “An earlier study”/);
  });

  await check('Insert → Anonymous wording… prefills Public from the selection; Omit writes review:""', async () => {
    await page.evaluate(() => { const src = document.querySelector('.di-tidy-host').tidyView; const t = src.state.doc.toString(); const a = t.indexOf('Most lines'); src.dispatch({ selection: { anchor: a, head: a + 'Most lines'.length } }); });
    await choose(page, 'Insert', 'Anonymous wording…');
    const dialog = page.locator('dialog.di-anon-dialog');
    await dialog.waitFor();
    assert.equal(await dialog.getAttribute('aria-labelledby') !== null, true);
    assert.equal(await dialog.locator('textarea').first().inputValue(), 'Most lines');
    await dialog.getByLabel('Omit for reviewers (the reviewer copy leaves it out)').check();
    assert.equal(await dialog.locator('textarea').nth(1).isDisabled(), true);
    assert.equal(await dialog.locator('output').innerText(), '{access reviewers:"" | otherwise:"Most lines"}');
    await dialog.getByRole('button', { name: 'Insert' }).click();
    assert.match(await page.evaluate(() => window.draftEditor.text), /\{access reviewers:"" \| otherwise:"Most lines"\} were louder/);
    await page.keyboard.press('Control+z');
  });

  await check('Tools → Check anonymity… lists suggestions, and one click wraps a name', async () => {
    await choose(page, 'Tools', 'Check anonymity…');
    const dialog = page.locator('dialog.di-anon-check');
    await dialog.waitFor();
    const text = await dialog.innerText();
    for (const re of [/Author names/, /Ada Lovelace/, /our previous work/, /lovelace-lab/]) assert.match(text, re);
    assert.ok(!/Example Foundation/.test(text), 'the acknowledgements are already left out of the reviewer copy');
    const before = await dialog.locator('.di-anon-hit').count();
    // For the screenshot only: the dialog moved over the text, so the reviewer-copy preview shows beside it.
    if (process.env.SHOT) {
      await dialog.evaluate(d => { d.style.margin = '0'; d.style.left = '16px'; d.style.top = '200px'; d.style.maxHeight = '660px'; d.style.width = '640px'; });
      await page.screenshot({ path: process.env.SHOT });
    }
    await dialog.locator('.di-anon-hit', { hasText: 'Ada Lovelace' }).getByRole('button', { name: 'Wrap in anonymous wording' }).click();
    assert.equal(await dialog.locator('.di-anon-hit').count(), before - 1);
    assert.match(await page.evaluate(() => window.draftEditor.text), /\{access reviewers:"\[Author\]" \| otherwise:"Ada Lovelace"\} ran/);
    await dialog.getByRole('button', { name: 'Close' }).click();
  });

  await check('File → Download reviewer copy gives editor.audienceText("reviewers")', async () => {
    const [dl] = await Promise.all([page.waitForEvent('download'), choose(page, 'File', 'Download reviewer copy (.md)')]);
    assert.match(dl.suggestedFilename(), /-reviewer-copy\.md$/);
    const got = require('node:fs').readFileSync(await dl.path(), 'utf8');
    assert.equal(got, await page.evaluate(() => window.draftEditor.audienceText('reviewers')));
    assert.ok(!/Ada Lovelace|Our earlier|Example Foundation/.test(got));
  });

  await check('the anonymous sample: the reviewer copy names nobody, in the preview, Export → HTML, and the download', async () => {
    const p2 = await context.newPage();
    p2.on('pageerror', e => errors.push(e.message));
    await p2.goto(BASE + '?sample=anonymous&versions=off', { waitUntil: 'networkidle' });
    await p2.waitForFunction(() => window.draftEditor);
    await p2.evaluate(async () => { await window.draftEditor.ready; localStorage.removeItem('draft-inator:palette-recent'); });
    const art = () => p2.locator('.di-article').innerText();
    // The public copy: the public wording, and the comment highlighted (the editor only).
    assert.match(await art(), /Our earlier study \(Lovelace and Hopper 2024\)/);
    assert.ok(await p2.locator('.di-article .di-comment-mark').count() > 0, 'the public preview highlights the comment');
    const publicWords = await p2.evaluate(() => window.draftEditor.wordCount().words);
    await choose(p2, 'View', 'Audience', 'Reviewer copy');
    const text = await art();
    assert.match(text, /An earlier study \[anonymised citation\]/);
    for (const re of [/Hopper 2024/, /Example Foundation/, /Mara Ellison/, /Jun Park/]) assert.doesNotMatch(text, re);
    assert.equal(await p2.locator('.di-article .di-comment-mark, .di-article .di-comment-anchor, .di-article .di-comment-point').count(), 0, 'no comment highlights in the reviewer copy');
    // The status line, Count…, and the meter count the reviewer copy's words.
    const reviewerWords = await p2.evaluate(() => window.draftEditor.wordCount().words);
    assert.ok(reviewerWords < publicWords, `reviewer ${reviewerWords} < public ${publicWords}`);
    // Export → HTML follows the preview, and names nobody from the comments or the acknowledgements.
    const [html] = await Promise.all([p2.waitForEvent('download'), choose(p2, 'File', 'Export', 'HTML (.html)')]);
    const page = require('node:fs').readFileSync(await html.path(), 'utf8');
    assert.match(page, /An earlier study/);
    for (const re of [/Hopper 2024/, /Example Foundation/, /Mara Ellison/, /Jun Park/, /di-comment/, /draft-inator-version/]) assert.doesNotMatch(page, re);
    // The download: body only, no comments, no public wording.
    const [dl] = await Promise.all([p2.waitForEvent('download'), choose(p2, 'File', 'Download reviewer copy (.md)')]);
    const md = require('node:fs').readFileSync(await dl.path(), 'utf8');
    for (const re of [/\{comment/, /Mara Ellison/, /Jun Park/, /Hopper 2024/, /Example Foundation/, /\{access/]) assert.doesNotMatch(md, re);
    assert.equal(md, await p2.evaluate(() => window.draftEditor.audienceText('reviewers')));
    // The palette lists each copy as its own command, and runs it.
    await p2.keyboard.press('Control+/');
    const dlg = p2.locator('dialog.di-palette-dialog');
    await dlg.waitFor();
    await dlg.locator('.di-pal-field').fill('public copy');
    const first = dlg.locator('.di-pal-item').first();
    assert.equal(await first.getAttribute('data-cmd'), 'audience-public');
    assert.equal(await first.locator('.di-pal-path').textContent(), 'View ▸ Audience');
    await dlg.locator('.di-pal-field').fill('reviewer copy');
    assert.ok(await dlg.locator('.di-pal-item[data-cmd="audience-reviewers"]').count() === 1);
    await dlg.locator('.di-pal-field').fill('public copy');
    await dlg.locator('.di-pal-field').press('Enter');
    await p2.waitForFunction(() => window.draftEditor.audience === 'public');
    assert.ok(await p2.locator('.di-article .di-comment-mark').count() > 0, 'back in the public copy, the highlight is back');
    await p2.close();
  });

  await check('a malformed passage: the banner says so, and no reviewer copy is made', async () => {
    await page.evaluate(() => { window.draftEditor.text += '\n{access reviewers:"x"\n'; });
    assert.match(await page.locator('.di-audience-bar').innerText(), /can’t be read/);
    await choose(page, 'File', 'Download reviewer copy (.md)');
    assert.match(await page.locator('.di-status').innerText(), /Reviewer copy not made/);
    const thrown = await page.evaluate(() => { try { window.draftEditor.audienceText('reviewers'); return null; } catch (e) { return [e.name, e.problems.length]; } });
    assert.deepEqual(thrown, ['AudienceError', 1]);
    // Print and Export → HTML would show the passage as written, so they stop too.
    await choose(page, 'File', 'Print…');
    assert.match(await page.locator('.di-status').innerText(), /Print not made/);
    let exported = false;
    page.once('download', () => { exported = true; });
    await choose(page, 'File', 'Export', 'HTML (.html)');
    await page.waitForTimeout(300);
    assert.equal(exported, false);
    assert.match(await page.locator('.di-status').innerText(), /HTML export not made/);
  });

  await check('no errors in the console', async () => assert.deepEqual(errors, []));
  await browser.close();
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})();
