// A browser check of access passages and the Access bar, in headless Chromium (not part of `npm test`, which runs on
// Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8921 &
//   DRAFT_URL=http://localhost:8921/demo/editor/ node test/browser/access.check.cjs   (SHOT=path.png for a screenshot)
// It needs Playwright (require('playwright')) with its Chromium. The demo declares two condition sets (audience:
// public, reviewer, editor; medium: web, print, and documentValues). The preview control is one button,
// "Previewing: Public · Web page ▾", opening a panel with one labelled select per condition (no ⓘ, no disclaimer
// anywhere in the page); Tidy view shows passages as chips that name the condition and values; Insert → Access…
// offers the app's values and writes the passage; Tools → Check anonymity… lists suggestions (the app's
// identity terms and its own findings) and wraps one in one click; File → Download this copy and
// editor.accessText() give the same text; Find's "This copy" searches the bar's copy. On ?sample=access: the
// reviewer copy names nobody (no comment highlights, no comment authors, no other wording in the preview, Export →
// HTML, or the download) and counts its own words, and editor + print shows the passage for both. A passage that
// can't be read stops Print, Export → HTML, and the download, while the text itself is kept. The Access dialog keeps
// focus on a value ticked from the keyboard; a click on the line before an Access block edits that line, even after a
// press on the opener was let go elsewhere (#196); and the bar shows only with passages, with this copy's wording
// and its problems in disclosures (#197). Randal's one-line natural passage (30 Dec 2026) works inline with a chip per
// marker, a typo is a problem chip with its fix, and an unknown value offers "Add bob as an audience in this document",
// which writes the front matter. The preview is exactly the copy (no tint); "Wording in this copy" highlights each
// copy's wording instead. The Access dialog says why it can't save, beside Save, naming and marking the case, and
// never shows broken output (Randal, 30 Dec 2026). An inline passage walked step by step into a block is, at each
// step, a passage that works or a problem chip whose fix (from the chip, the Access dialog, the preview control's
// list, or the context menu) makes it one. Synthetic text only.
const playwright = require('playwright');   // BROWSER=webkit runs it there instead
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
// Choose a value in the preview control: open its panel, then choose in the condition's select.
const openPanel = async page => { const bar = page.locator('.di-access-bar'); if (await bar.locator('.di-access-panel').isHidden()) await bar.locator('button.di-access-toggle').click(); return bar.locator('.di-access-panel'); };
const pick = async (page, cond, value) => { const panel = await openPanel(page); await panel.locator(`select[data-condition="${cond}"]`).selectOption(value); };

(async () => {
  const browser = await playwright[process.env.BROWSER || 'chromium'].launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE + '?versions=off', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(async t => { await window.draftEditor.ready; window.draftEditor.text = t; }, TEXT);

  await check('the preview control: one button, "Previewing: Public · Web page ▾", a panel with one labelled select per condition, and no disclaimer anywhere', async () => {
    const bar = page.locator('.di-access-bar');
    const toggle = bar.locator('button.di-access-toggle');
    assert.match(await toggle.innerText(), /^Previewing: Public · Web page\s*▾$/);
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    assert.equal(await bar.locator('.di-access-panel').isHidden(), true);
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
    const panel = bar.locator('.di-access-panel');
    assert.equal(await panel.getAttribute('role'), 'group');
    assert.equal(await panel.locator('select').count(), 2);
    assert.equal(await panel.getByLabel('Audience').inputValue(), 'public');
    assert.equal(await panel.getByLabel('Medium').inputValue(), 'web');
    // Escape closes it, back on the button.
    await panel.getByLabel('Audience').focus();
    await page.keyboard.press('Escape');
    assert.equal(await panel.isHidden(), true);
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains('di-access-toggle')), true);
    // No ⓘ and no disclaimer anywhere in the editor, hidden places included (text, titles, aria attributes).
    const all = await page.evaluate(() => { const e = document.querySelector('.di-editor'); return e.textContent + [...e.querySelectorAll('*')].flatMap(n => [...n.attributes].map(a => a.value)).join(' '); });
    assert.doesNotMatch(all, /ⓘ|not access control|About this view/);
    assert.equal(await page.locator('.di-access-info, .di-access-note').count(), 0);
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
    assert.match(await page.locator('button.di-access-toggle').innerText(), /^Previewing: Reviewer · Web page/);
    assert.equal(await page.evaluate(() => window.draftEditor.access.audience), 'reviewer');
  });

  await check('Tidy view: an inline passage\'s wordings are text between syntax chips; a block\'s marker lines are chips', async () => {
    const chips = page.locator('.di-tidy-host').locator('.di-tidy-access-syntax');
    assert.equal(await chips.count(), 3);
    assert.deepEqual(await chips.evaluateAll(cs => cs.map(c => c.dataset.words)), ['Access: Audience Reviewer “', '” or otherwise “', '”']);
    assert.match(await chips.first().getAttribute('aria-label'), /Access, for Audience Reviewer.*Click/);
    assert.equal(await chips.first().getAttribute('aria-description'), 'Readers whose audience is Reviewer read “An earlier study”; everyone else reads “Our earlier study”.');
    // The wordings are the line's own text (Grammarly and spelling read it); the chips are pictures, never text.
    const line = await page.locator('.di-tidy-host .cm-line', { hasText: 'found that masks' }).first().evaluate(l => l.textContent);
    assert.equal(line, 'An earlier studyOur earlier study found that masks change how a line is said.');
    assert.equal(await page.locator('.di-tidy-host .di-tidy-access').count(), 3, 'the block\'s three marker lines');
    assert.equal(await page.evaluate(() => window.draftEditor.text.split('\n')[2]), '{access audience:reviewer:"An earlier study" | otherwise:"Our earlier study"} found that masks change how a line is said.');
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
    await dialog.getByRole('button', { name: 'Add a case' }).click();
    const second = dialog.locator('.di-access-case').nth(1);
    await second.getByLabel('Everyone else', { exact: true }).check();
    await second.getByLabel('They read').fill('Many lines');
    await dialog.locator('summary', { hasText: 'What it writes' }).click();
    assert.equal(await dialog.locator('output').innerText(), '{access audience:editor medium:print}Most lines{access otherwise}Many lines{access end}');
    assert.match(await dialog.locator('.di-access-explain').innerText(), /Only readers whose audience is Editor and whose medium is Print see this passage/);
    await dialog.getByRole('button', { name: 'Insert' }).click();
    assert.match(await page.evaluate(() => window.draftEditor.text), /\{access audience:editor medium:print\}Most lines\{access otherwise\}Many lines\{access end\} were louder/);
    await page.keyboard.press('Control+z');
  });

  await check('Tools → Check anonymity… lists suggestions for the bar\'s copy, and one click withholds a name', async () => {
    await choose(page, 'Tools', 'Check anonymity…');
    const dialog = page.locator('dialog.di-reveal-check');
    await dialog.waitFor();
    const text = await dialog.innerText();
    for (const re of [/the copy you are previewing \(Reviewer · Web page\) for anything that could show who wrote it\./, /places to look at/, /Names/, /Ada Lovelace/, /our previous work/, /lovelace-lab/]) assert.match(text, re);
    assert.ok(!/Example Foundation/.test(text), 'the acknowledgements are already left out of this copy');
    const before = await dialog.locator('.di-reveal-hit').count();
    if (process.env.SHOT) {
      await dialog.evaluate(d => { d.style.margin = '0'; d.style.left = '16px'; d.style.top = '200px'; d.style.maxHeight = '660px'; d.style.width = '640px'; });
      await page.screenshot({ path: process.env.SHOT });
    }
    await dialog.locator('.di-reveal-hit', { hasText: 'Ada Lovelace' }).getByRole('button', { name: 'Withhold in this copy' }).click();
    assert.equal(await dialog.locator('.di-reveal-hit').count(), before - 1);
    assert.match(await page.evaluate(() => window.draftEditor.text), /\{access audience:reviewer\}\[Author\]\{access otherwise\}Ada Lovelace\{access end\} ran/);
    await dialog.getByRole('button', { name: 'Close' }).click();
  });

  await check('?sample=members: Check anonymity… is grayed out, with its reason, when there is nothing to check, in the menu and the palette', async () => {
    const p3 = await context.newPage();
    p3.on('pageerror', e => errors.push(e.message));
    await p3.goto(BASE + '?sample=members&versions=off', { waitUntil: 'networkidle' });
    await p3.waitForFunction(() => window.draftEditor);
    await p3.evaluate(async () => { await window.draftEditor.ready; });
    // The item as Tools opens from the keyboard, and the item Up from the first goes to (the last one that can run).
    const tools = async () => {
      await menu(p3, 'Tools').focus();
      await p3.keyboard.press('ArrowDown');
      const item = await p3.locator('.di-menu[aria-label="Tools"] [data-cmd="reveals"]').evaluate(x => ({ shown: getComputedStyle(x).display !== 'none', off: x.disabled, title: x.title, opacity: getComputedStyle(x).opacity }));
      await p3.keyboard.press('ArrowUp');
      const last = await p3.evaluate(() => document.activeElement.dataset.cmd);
      await p3.keyboard.press('Escape');
      assert.equal(await p3.evaluate(() => document.activeElement.textContent), 'Tools');
      return { ...item, last };
    };
    const inPalette = async () => {
      await choose(p3, 'View', 'Command palette…');   // its key differs by computer (⌘/ or Ctrl+/)
      const d = p3.locator('.di-palette-dialog'); await d.waitFor();
      await d.locator('input').fill('anonymity');
      const o = d.locator('[role=option][data-cmd="reveals"]');
      const got = { off: await o.getAttribute('aria-disabled'), text: await o.innerText() };
      await p3.keyboard.press('Escape'); await d.waitFor({ state: 'detached' });
      return got;
    };
    const full = await p3.evaluate(() => window.draftEditor.text);
    const on = { shown: true, off: false, title: '', opacity: '1', last: 'reveals' };
    assert.deepEqual(await tools(), on);
    assert.equal((await inPalette()).off, null);
    await p3.evaluate(() => { window.draftEditor.text = window.draftEditor.text.replace(/\{access (members|end)\}\n\n?/g, ''); });
    assert.deepEqual(await tools(), { shown: true, off: true, title: 'Nothing on this page to check', opacity: '0.45', last: 'check-cues' });
    const off = await inPalette();
    assert.equal(off.off, 'true'); assert.match(off.text, /nothing on this page to check/);
    await p3.evaluate(t => { window.draftEditor.text = t; }, full);
    assert.deepEqual(await tools(), on);
    // The opening: which copy, and what for; names not looked for is said, never "Nothing found".
    await choose(p3, 'Tools', 'Check anonymity…');
    const d = p3.locator('dialog.di-reveal-check');
    assert.equal(await d.locator('h2').innerText(), 'Check anonymity');
    assert.equal(await d.locator('.di-reveal-head').innerText(), 'This checks the copy you are previewing (Everyone) for access passages that can’t be read, and references that lead nowhere.');
    assert.equal(await d.locator('.di-reveal-summary').innerText(), 'This copy isn’t meant to hide the writers, so names weren’t looked for.');
    assert.equal(await d.evaluate(x => x.getAttribute('aria-describedby').split(' ').every(i => document.getElementById(i))), true);
    await p3.close();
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
    await choose(p2, 'Tools', 'Check anonymity…');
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
    // No "anonymous" (the spelling {access …} replaced) in the menus; Check anonymity… is the check's own name.
    const menusText = await p2.evaluate(() => [...document.querySelectorAll('.di-menubar [role^=menuitem]')].map(n => n.textContent).join(' '));
    assert.doesNotMatch(menusText, /anonymous/i);
    await pick(p2, 'audience', 'public');
    assert.ok(await p2.locator('.di-article .di-comment-mark').count() > 0, 'back in the public copy, the highlight is back');
    await p2.close();
  });

  await check('a malformed passage: the bar says so, the passage is left out, and no copy is printed, exported, or downloaded', async () => {
    await page.evaluate(() => { window.draftEditor.text += '\n{access audience:reviewer:"x"\n'; });
    assert.match(await page.locator('.di-access-status').innerText(), /can’t be read and is left out/);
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

  // A fresh editor page holding `text` (Tidy view, the demo's conditions).
  const fresh = async (text, query = '') => {
    const p = await context.newPage();
    p.on('pageerror', e => errors.push(e.message));
    await p.goto(BASE + '?versions=off' + query, { waitUntil: 'networkidle' });
    await p.waitForFunction(() => window.draftEditor);
    await p.evaluate(async t => { await window.draftEditor.ready; window.draftEditor.text = t; }, text);
    return p;
  };
  const deepActive = p => p.evaluate(() => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a ? { id: a.id, checked: a.checked } : null; });

  await check('the Access dialog: a value ticked from the keyboard keeps focus after the cases redraw', async () => {
    const p = await fresh('Most lines were louder.\n');
    await p.evaluate(() => { const v = document.querySelector('.di-tidy-host').tidyView; v.dispatch({ selection: { anchor: 0, head: 'Most lines'.length } }); });
    await choose(p, 'Insert', 'Access…');
    const dialog = p.locator('dialog.di-access-dialog');
    await dialog.waitFor();
    const reviewer = dialog.getByLabel('Reviewer', { exact: true });
    await reviewer.focus();
    await p.keyboard.press('Space');
    const id = await reviewer.getAttribute('id');
    assert.deepEqual(await deepActive(p), { id, checked: true }, 'focus stays on the box just ticked');
    await p.keyboard.press('Tab');
    const next = await deepActive(p);
    assert.match(next.id, /-audience-editor$/, 'Tab goes on to the next value');
    await p.keyboard.press('Space');
    assert.deepEqual(await deepActive(p), { id: next.id, checked: true });
    await p.keyboard.press('Space');
    assert.deepEqual(await deepActive(p), { id: next.id, checked: false }, 'and unticking it too');
    assert.equal(await dialog.locator('output').textContent(), '{access audience:reviewer}Most lines{access end}');
    await p.keyboard.press('Escape');
    await p.close();
  });

  await check('#203: the Access dialog puts a red box round what stops a save, folds the cases that are done, and lists Everyone else as a choice', async () => {
    const p = await fresh('Most lines were louder.\n');
    await p.evaluate(() => { const v = document.querySelector('.di-tidy-host').tidyView; v.dispatch({ selection: { anchor: 0, head: 'Most lines'.length } }); });
    await choose(p, 'Insert', 'Access…');
    const dialog = p.locator('dialog.di-access-dialog');
    await dialog.waitFor();
    const out = dialog.locator('output'), why = dialog.locator('.di-access-why'), save = dialog.locator('button[type=submit]');
    const cases = dialog.locator('.di-access-case'), red = dialog.locator('.di-access-invalid'), err = dialog.locator('.di-access-case-error:visible');
    const open = () => cases.evaluateAll(cs => cs.map(c => c.open));
    const saveOff = async () => await save.getAttribute('aria-disabled') === 'true';
    const values = i => cases.nth(i).locator('.di-access-values');
    // One case, nothing ticked: its choices are in the red box, with what to do, and nothing far away beside Save.
    assert.deepEqual(await open(), [true]);
    assert.equal(await red.count(), 1);
    assert.equal(await err.innerText(), 'Tick who reads this.');
    assert.equal(await values(0).evaluate(v => { const s = getComputedStyle(v), [r, g, b] = s.borderTopColor.match(/\d+/g).map(Number); return s.borderTopWidth === '2px' && r > 150 && r > 2 * g && r > 2 * b; }), true, 'the box is red');
    assert.equal(await why.innerText(), '');
    assert.equal(await saveOff(), true);
    assert.equal(await save.getAttribute('aria-describedby'), await err.getAttribute('id'));
    assert.equal(await dialog.getByText(/Everyone else reads|Something for everyone else/).count(), 0, 'no section of its own for everyone else');
    assert.equal(await out.isVisible(), false, 'What it writes starts folded');
    assert.doesNotMatch(await dialog.innerText(), /first case that matches/i);
    // Everyone else, with no other case: it says so.
    await cases.nth(0).getByLabel('Everyone else', { exact: true }).check();
    assert.match(await err.innerText(), /^“Everyone else” needs another case beside it/);
    // A value ticked unticks it: they never go together.
    await cases.nth(0).getByLabel('Reviewer', { exact: true }).check();
    assert.equal(await cases.nth(0).getByLabel('Everyone else', { exact: true }).isChecked(), false);
    assert.equal(await red.count(), 0); assert.equal(await saveOff(), false);
    assert.equal(await out.textContent(), '{access audience:reviewer}Most lines{access end}');
    // Another case: the one that is done folds to a line saying who reads what; the new one is marked.
    await dialog.getByRole('button', { name: 'Add a case' }).click();
    assert.deepEqual(await open(), [false, true]);
    assert.match((await cases.nth(0).innerText()).replace(/\s+/g, ' '), /^Case 1 · Reviewer Most lines$/);
    assert.equal(await out.textContent(), '{access audience:reviewer}Most lines{access end}', 'never broken output');
    const boxes = values(1).locator('input');
    assert.deepEqual([...new Set(await boxes.evaluateAll(bs => bs.map(b => `${b.getAttribute('aria-invalid')} ${b.getAttribute('aria-describedby')}`)))], [`true ${await err.getAttribute('id')}`]);
    // Insert (still pressable) takes focus to the message.
    await save.click({ force: true });
    assert.equal(await p.evaluate(() => document.activeElement.textContent), 'Tick who reads this.');
    assert.equal(await dialog.isVisible(), true, 'nothing written, the dialog stays');
    // Opening another case leaves one with a problem open; folded by hand, its header says the problem, in red.
    await cases.nth(0).locator('summary').click();
    assert.deepEqual(await open(), [true, true]);
    await cases.nth(1).locator('summary').click();
    assert.deepEqual(await open(), [true, false]);
    assert.match(await cases.nth(1).locator('summary').innerText(), /Tick who reads this\./);
    // From the keyboard: focus stays on the header; Insert opens the case again.
    await cases.nth(1).locator('summary').focus(); await p.keyboard.press('Enter');
    assert.deepEqual(await open(), [false, true], 'case 1 has no problem, so it folds');
    assert.equal(await p.evaluate(() => document.activeElement.tagName), 'SUMMARY');
    await p.keyboard.press('Enter'); await save.click({ force: true });
    assert.deepEqual(await open(), [false, true]);
    // The same readers as case 1, or fewer: never shown.
    await cases.nth(1).getByLabel('Reviewer', { exact: true }).check();
    assert.equal(await err.innerText(), 'Case 2 is for the same readers as case 1, so it would never be shown: tick other values, or remove it.');
    await cases.nth(1).getByLabel('Reviewer', { exact: true }).uncheck();
    await cases.nth(1).getByLabel('Everyone else', { exact: true }).check();
    assert.equal(await red.count(), 0); assert.equal(await saveOff(), false);
    // Wording that is more than a phrase: the wording is in the red box, not the choices.
    await cases.nth(1).locator('textarea').fill('A.\n\nB.');
    assert.equal(await err.innerText(), 'Case 2’s wording is more than a phrase (paragraphs, a heading, or a list): choose Block.');
    assert.equal(await cases.nth(1).locator('.di-access-field').evaluate(f => f.classList.contains('di-access-invalid')), true);
    assert.equal(await cases.nth(1).locator('textarea').getAttribute('aria-invalid'), 'true');
    assert.equal(await values(1).evaluate(f => f.classList.contains('di-access-invalid')), false);
    await cases.nth(1).locator('textarea').fill('Many lines');
    // A case after Everyone else's: Everyone else is taken there, and is still written last.
    await dialog.getByRole('button', { name: 'Add a case' }).click();
    assert.equal(await cases.nth(2).getByLabel('Everyone else (in case 2)').isDisabled(), true);
    await cases.nth(2).getByLabel('Editor', { exact: true }).check();
    await cases.nth(2).locator('textarea').fill('Few lines');
    assert.equal(await out.textContent(), '{access audience:reviewer}Most lines{access audience:editor}Few lines{access otherwise}Many lines{access end}');
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace(/\.png$/, '-dialog.png') });
    await dialog.getByRole('button', { name: 'Remove case 3' }).click();
    await save.click();
    assert.equal(await p.evaluate(() => window.draftEditor.text), '{access audience:reviewer}Most lines{access otherwise}Many lines{access end} were louder.\n');
    await p.close();
  });

  await check('the Access dialog on a passage: everyone else is its last case, the document\'s own values are choices, nothing changes unless changed, and taking Everyone else out works', async () => {
    const src = '---\naccess: { audience: [bob] }\n---\nA.\n\n{access audience:reviewer}\nFor reviewers.\n{access audience:bob}\nFor Bob.\n{access otherwise}\nFor the rest.\n{access end}\n';
    const p = await fresh(src);
    await p.locator('.di-tidy-host [data-words^="Access"]').first().click();
    const dialog = p.locator('dialog.di-access-dialog'), cases = dialog.locator('.di-access-case');
    await dialog.waitFor();
    const heads = await cases.evaluateAll(cs => cs.map(c => `${c.open} ${c.querySelector('.di-disclosure-label').textContent} | ${c.querySelector('.di-disclosure-sum').textContent}`));
    assert.deepEqual(heads.map(h => h.toLowerCase()), ['true case 1 · reviewer | for reviewers.', 'false case 2 · bob | for bob.', 'false case 3 · everyone else | for the rest.']);
    assert.equal(await cases.nth(0).getByLabel(/^bob$/i).count(), 1, 'Bob is a choice in every case');
    assert.equal(await dialog.locator('.di-access-why').innerText(), 'Nothing changed yet.');
    assert.equal(await dialog.locator('output').textContent(), src.slice(src.indexOf('{access audience:reviewer'), -1));
    await cases.nth(2).locator('summary').click();
    assert.deepEqual(await cases.evaluateAll(cs => cs.map(c => c.open)), [false, false, true]);
    await dialog.getByRole('button', { name: 'Remove case 3' }).click();
    await dialog.getByRole('button', { name: 'Save' }).click();
    assert.equal(await p.evaluate(() => window.draftEditor.text), src.replace('{access otherwise}\nFor the rest.\n', ''));
    await p.close();
  });

  await check('a marker typed last in the text, with nothing under it: "End it here" adds {access end} and puts the cursor between', async () => {
    const p = await fresh('Before.\n');
    await p.locator('.di-tidy-host .cm-line', { hasText: 'Before.' }).click();
    await p.keyboard.press('End'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter');
    await p.keyboard.type('{access audience:reviewer}'); await p.keyboard.press('Enter');
    await p.locator('.di-tidy-host .di-tidy-problem').first().click();
    await p.locator('dialog.di-access-fix').getByRole('button', { name: 'End it here' }).click();
    await p.waitForFunction(() => !document.querySelector('.di-tidy-host .di-tidy-problem'));
    await p.keyboard.type('For reviewers.');
    assert.match(await p.evaluate(() => window.draftEditor.text), /^Before\.\n\n\{access audience:reviewer\}\nFor reviewers\.\n\{access end\}\s*$/);
    await p.close();
  });

  for (const gap of ['', '\n']) {
    await check(`#196: a click on the sentence just before an Access block edits the sentence${gap ? ' (a blank line between)' : ''}, even after a press on the opener let go elsewhere; the opener still opens`, async () => {
      const text = `This is an ordinary sentence.\n${gap}{access audience:reviewer}\nReviewer text.\n{access end}\n`;
      const p = await fresh(text);
      const at = word => p.evaluate(w => { const v = document.querySelector('.di-tidy-host').tidyView; const c = v.coordsAtPos(v.state.doc.toString().indexOf(w) + 2); return { x: c.left + 1, y: (c.top + c.bottom) / 2 }; }, word);
      const head = () => p.evaluate(() => document.querySelector('.di-tidy-host').tidyView.state.selection.main.head);
      const opener = p.locator('.di-tidy-host .di-tidy-access').first();
      const ob = await opener.boundingBox();
      // A stationary click on the sentence.
      let c = await at('ordinary');
      await p.mouse.click(c.x, c.y);
      await p.waitForTimeout(200);
      assert.equal(await p.locator('dialog[open]').count(), 0, 'no dialog after a click on the sentence');
      assert.ok(await head() < 'This is an ordinary sentence.'.length, 'the caret is in the sentence');
      // A press on the opener, let go over the menu bar (no move inside the text), then a click on the sentence.
      const bar = await p.locator('.di-menubar').boundingBox();
      await p.mouse.move(ob.x + ob.width / 2, ob.y + ob.height / 2);
      await p.mouse.down();
      await p.mouse.move(bar.x + bar.width - 20, bar.y + bar.height / 2);
      await p.mouse.up();
      c = await at('sentence');
      await p.mouse.click(c.x, c.y);
      await p.waitForTimeout(300);
      assert.equal(await p.locator('dialog[open]').count(), 0, 'the stale press on the chip is not finished by this click');
      assert.ok(await head() < 'This is an ordinary sentence.'.length, 'the caret is in the sentence');
      await p.keyboard.type('Z');
      const now = await p.evaluate(() => window.draftEditor.text);
      assert.ok(now.split('\n')[0].includes('Z'), 'typing edits the sentence');
      assert.equal(now.slice(now.indexOf('\n')), text.slice(text.indexOf('\n')), 'the passage is untouched');
      // A press and release on the opener still opens it.
      await opener.click();
      await p.locator('dialog.di-access-dialog').waitFor({ timeout: 3000 });
      await p.keyboard.press('Escape');
      await p.close();
    });
  }

  await check('#197: the Access bar shows only with passages or problems, lists this copy\'s wording and who reads the rest, and its problems without rewritings', async () => {
    const p = await fresh('Plain text, with no passages.\n');
    const bar = p.locator('.di-access-bar');
    assert.equal(await bar.isHidden(), true, 'no passages, no problems: no bar');
    const both = 'The {access audience:reviewer:"recent study" | otherwise:"our recent study"} found an effect.\n\n{access audience:reviewer}\nReviewers read this block.\n{access otherwise}\nEveryone else reads this block.\n{access end}\n';
    await p.evaluate(t => { window.draftEditor.text = t; }, both);
    await bar.waitFor({ state: 'visible' });
    const wording = bar.locator('details.di-access-wording');
    await openPanel(p);
    assert.equal(await wording.locator('summary').innerText(), 'Wording in this copy (2 passages)');
    await wording.locator('summary').click();
    let list = await wording.locator('li').allInnerTexts();
    // One terse line per passage (#203).
    assert.deepEqual(list, ['Line 1: “our recent study” because no wording matched (otherwise)', 'Line 3: “Everyone else reads this block.” because no case matched (otherwise)']);
    await pick(p, 'audience', 'reviewer');
    assert.equal(await p.evaluate(() => window.draftEditor.text), both, 'switching the copy leaves the text as it was');
    list = await wording.locator('li').allInnerTexts();
    assert.deepEqual(list, ['Line 1: “recent study” because audience is Reviewer', 'Line 3: “Reviewers read this block.” because audience is Reviewer']);
    // A click on a line puts the cursor on that line in the text (and closes the panel).
    await wording.locator('li button').nth(1).click();
    assert.equal(await bar.locator('.di-access-panel').isHidden(), true);
    assert.equal(await p.evaluate(() => { const v = document.querySelector('.di-tidy-host').tidyView; return v.state.doc.lineAt(v.state.selection.main.head).number; }), 3);
    // Nothing shown, tersely.
    await p.evaluate(t => { window.draftEditor.text = t; }, 'A {access audience:editor:"secret"} b.\n');
    await openPanel(p);
    assert.deepEqual(await wording.locator('li').allInnerTexts(), ['Line 1: nothing shown, because no wording matched and there is no otherwise']);
    await p.evaluate(t => { window.draftEditor.text = t; }, both);
    assert.match(await p.locator('.di-article').innerText(), /The recent study found/);
    assert.equal(await bar.locator('details.di-access-problems').isHidden(), true);
    // Problems: listed in their own disclosure, located, with no rewriting (which would quote the other wording).
    await p.evaluate(t => { window.draftEditor.text = t + '\n{anonymous public:"Our own lab" | review:"A lab"} ran it.\n'; }, both);
    const probs = bar.locator('details.di-access-problems');
    await openPanel(p);
    await probs.waitFor({ state: 'visible' });
    assert.equal(await probs.locator('summary').innerText(), 'One passage can’t be read');
    await probs.locator('summary').click();
    const said = await probs.locator('li').innerText();
    assert.match(said, /^Line 9: \{anonymous public:"…" \| review:"…"\} is an earlier spelling/);
    assert.ok(!/Our own lab|A lab|Rewrite/.test(said), said);
    assert.equal(await probs.locator('ol').getAttribute('tabindex'), '0', 'the list scrolls from the keyboard');
    // A narrow window: the button and its panel stay inside the preview, nothing runs off its side.
    await p.setViewportSize({ width: 480, height: 820 });
    await p.waitForTimeout(200);
    if (await bar.isVisible()) {
      assert.ok(await bar.evaluate(b => b.scrollWidth <= b.clientWidth + 1), 'no sideways overflow');
      const fits = await p.evaluate(() => { const r = document.querySelector('.di-read').getBoundingClientRect(), q = document.querySelector('.di-access-panel').getBoundingClientRect(); return q.right <= r.right + 1 && q.left >= r.left - 1; });
      assert.ok(fits, 'the panel stays inside the preview');
    }
    await p.close();
  });

  await check('the panel\'s selects are the dialogs\' (height, font, radius); each label sits level with its select, one row per condition; the button is the house button', async () => {
    const p = await fresh('The {access audience:reviewer:"recent study" | otherwise:"our recent study"} found it.\n');
    const bar = p.locator('.di-access-bar');
    await bar.waitFor({ state: 'visible' });
    await openPanel(p);
    const got = await p.evaluate(() => {
      const panel = document.querySelector('.di-access-panel');
      const sel = panel.querySelector('select'), cs = getComputedStyle(sel);
      // A dialog's select, as Document settings draws it, for comparison.
      const d = document.createElement('dialog'); d.className = 'di-dialog'; const s2 = document.createElement('select'); s2.append(new Option('x')); d.append(s2);
      document.querySelector('.di-editor').append(d);
      const ds = getComputedStyle(s2);
      const pick = st => [st.minHeight, st.fontSize, st.fontFamily, st.fontWeight, st.borderTopLeftRadius, st.appearance, st.paddingRight];
      const r = { panel: pick(cs), dialog: pick(ds) };
      d.remove();
      const mid = n => { const b = n.getBoundingClientRect(); return (b.top + b.bottom) / 2; };
      r.rows = [...panel.querySelectorAll('.di-access-pick')].map(pk => Math.abs(mid(pk.querySelector('label')) - mid(pk.querySelector('select'))));
      r.labelWeight = getComputedStyle(panel.querySelector('label')).fontWeight;
      const t = document.querySelector('.di-access-toggle'), ts = getComputedStyle(t);
      r.toggle = [ts.fontWeight, ts.borderTopLeftRadius, ts.cursor];
      return r;
    });
    assert.deepEqual(got.panel, got.dialog);
    assert.equal(got.rows.length, 2);
    assert.ok(got.rows.every(d => d <= 2), 'each label level with its select: ' + got.rows);
    assert.equal(got.labelWeight, '600');
    assert.deepEqual(got.toggle, ['600', '6px', 'pointer']);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace(/\.png$/, '-panel.png') });
    await p.close();
  });

  await check('#203: Tidy view: typing in a wording edits it in place; a quote mark typed there is escaped; an escape is a small chip', async () => {
    const p = await fresh('The {access audience:reviewer:"recent study" | otherwise:"our \\"recent\\" study"} found it.\n');
    assert.deepEqual(await p.locator('.di-tidy-host .di-tidy-access-escape').evaluateAll(cs => cs.map(c => c.dataset.words)), ['"', '"']);
    await p.evaluate(() => { const v = document.querySelector('.di-tidy-host').tidyView; const a = v.state.doc.toString().indexOf('study"'); v.focus(); v.dispatch({ selection: { anchor: a } }); });
    await p.keyboard.type('"big" ');
    const text = await p.evaluate(() => window.draftEditor.text);
    assert.equal(text, 'The {access audience:reviewer:"recent \\"big\\" study" | otherwise:"our \\"recent\\" study"} found it.\n');
    await pick(p, 'audience', 'reviewer');
    assert.match(await p.locator('.di-article').innerText(), /The recent "big" study found it\./);
    assert.equal(await p.locator('.di-access-bar.di-access-trouble').count(), 0);
    await p.close();
  });

  await check('#203: the color goes in "Wording in this copy", never the preview or Pages, which are exactly the copy', async () => {
    const t = 'The {access audience:reviewer:"recent study" | otherwise:"our recent study"} found it.\n\n{access audience:reviewer}\n## Reviewers\n\nReviewers read this block.\n{access end}\n\nThe end.\n';
    const p = await fresh(t);
    await pick(p, 'audience', 'reviewer');
    // The preview: no tint, no marker, no title; the same HTML as a host's renderArticle for this copy.
    assert.equal(await p.locator('.di-article .di-access-shown, .di-article .di-access-anchor, .di-article [title^="Shown because"]').count(), 0);
    assert.match(await p.locator('.di-article').innerText(), /The recent study found it\./);
    assert.equal(await p.locator('.di-article h2', { hasText: 'Reviewers' }).count(), 1, 'the block keeps its heading');
    // The disclosure: each line's quoted wording in a highlight.
    const wording = p.locator('.di-access-bar details.di-access-wording');
    await wording.locator('summary').click();
    const words = wording.locator('li .di-access-words');
    assert.deepEqual(await words.allInnerTexts(), ['recent study', 'Reviewers Reviewers read this block.']);
    assert.deepEqual(await wording.locator('li').allInnerTexts(), ['Line 1: “recent study” because audience is Reviewer', 'Line 3: “Reviewers Reviewers read this block.” because audience is Reviewer']);
    // A real highlight: clearly apart from the panel, with the text well readable on it, in light and dark.
    const contrast = () => words.first().evaluate(m => {
      const rgb = s => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = s; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
      const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      let bgEl = m.parentElement; while (bgEl && getComputedStyle(bgEl).backgroundColor === 'rgba(0, 0, 0, 0)') bgEl = bgEl.parentElement;
      const panel = rgb(getComputedStyle(bgEl).backgroundColor), tint = rgb(getComputedStyle(m).backgroundColor), ink = rgb(getComputedStyle(m).color);
      return { text: ratio(ink, tint), diff: Math.max(...panel.map((v, i) => Math.abs(v - tint[i]))) };
    });
    let c = await contrast();
    assert.ok(c.text >= 4.5 && c.diff >= 25, 'light: ' + JSON.stringify(c));
    await p.emulateMedia({ colorScheme: 'dark' });
    c = await contrast();
    assert.ok(c.text >= 4.5 && c.diff >= 25, 'dark: ' + JSON.stringify(c));
    await p.emulateMedia({ colorScheme: 'light' });
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace(/\.png$/, '-wording.png') });
    // Another copy fills in other wording, and the list says so.
    await pick(p, 'audience', 'public');
    assert.deepEqual(await words.allInnerTexts(), ['our recent study']);
    // The preview's HTML is a host's renderArticle's for the same copy.
    const host = await p.evaluate(async t => { const m = await import('/src/editor/editor.js'); return m.renderArticle(t, { access: { audience: ['public'] }, conditions: window.draftEditor.options?.access || { conditions: [{ id: 'audience', values: [{ id: 'public' }, { id: 'reviewer' }] }] } }).html; }, t);
    assert.doesNotMatch(host, /di-access|\u2045/);
    // Pages: no tint either.
    await p.evaluate(() => { window.draftEditor.pageView = 'pages'; });
    await p.waitForFunction(() => document.querySelector('.di-pages')?.shadowRoot?.querySelector('.di-sheets .di-sheet'), null, { timeout: 8000 });
    assert.equal(await p.evaluate(() => document.querySelector('.di-pages').shadowRoot.querySelectorAll('.di-access-shown, .di-access-anchor').length), 0);
    await p.close();
  });

  await check('Randal\'s one line: natural markers inline, a chip for each, the wording text; each reader reads theirs; bob added to the document in one click', async () => {
    const line = '{access audience:reviewer}this is reviewer text{access audience:bob}some stuff for bob{access otherwise}for everyone else{access end}';
    const p = await fresh(`Before.\n\n${line}\n\nAfter.\n`);
    const chips = p.locator('.di-tidy-host .di-tidy-access-syntax');
    assert.deepEqual(await chips.evaluateAll(cs => cs.map(c => c.dataset.words)), ['Access: Audience Reviewer', 'or Audience bob', 'otherwise', 'end']);
    const text = await p.locator('.di-tidy-host .cm-line', { hasText: 'reviewer text' }).first().evaluate(l => l.textContent);
    assert.equal(text, 'this is reviewer textsome stuff for bobfor everyone else');
    // bob isn't a value the app declares: a problem chip, and the passage is left out of every copy until it's fixed.
    const bob = p.locator('.di-tidy-host .di-tidy-problem');
    assert.equal(await bob.count(), 1);
    assert.match(await bob.getAttribute('aria-label'), /“bob” isn’t a value of audience[\s\S]*Add bob as an audience in this document/);
    assert.doesNotMatch(await p.locator('.di-article').innerText(), /everyone else|reviewer text/);
    await bob.click();
    const dialog = p.locator('dialog.di-access-fix');
    await dialog.waitFor();
    assert.match(await dialog.innerText(), /gives nobody access on the site’s server/);
    await dialog.getByRole('button', { name: 'Add bob as an audience in this document' }).click();
    const now = await p.evaluate(() => window.draftEditor.text);
    assert.ok(now.startsWith('---\naccess:\n  audience: [bob]\n---\n'), now.slice(0, 60));
    assert.ok(now.endsWith(`Before.\n\n${line}\n\nAfter.\n`), 'the passage itself is untouched');
    await p.waitForFunction(() => !document.querySelector('.di-tidy-host .di-tidy-problem'));
    assert.match(await p.locator('.di-article').innerText(), /Before\.\s+for everyone else\s+After\./);
    // The control lists bob as this document's own value.
    const panel = await openPanel(p);
    assert.deepEqual(await panel.locator('select[data-condition="audience"] optgroup').evaluateAll(g => g.map(x => [x.label, [...x.children].map(o => o.textContent)])), [['Added by this document', ['bob']]]);
    await pick(p, 'audience', 'bob');
    assert.match(await p.locator('button.di-access-toggle').innerText(), /Previewing: bob \(this document\) · Web page/);
    assert.match(await p.locator('.di-article').innerText(), /Before\.\s+some stuff for bob\s+After\./);
    await pick(p, 'audience', 'reviewer');
    assert.match(await p.locator('.di-article').innerText(), /this is reviewer text/);
    // Inside a sentence too.
    await p.evaluate(() => { window.draftEditor.text = 'The study {access audience:reviewer}found{access otherwise}we found{access end} an effect.\n'; });
    assert.match(await p.locator('.di-article').innerText(), /The study found an effect\./);
    await p.close();
  });

  await check('a typo such as {access:otherwise} is a problem chip whose fix writes {access otherwise}', async () => {
    const p = await fresh('A {access audience:reviewer}r{access:otherwise}o{access end} z.\n');
    const chip = p.locator('.di-tidy-host .di-tidy-problem');
    assert.equal(await chip.count(), 1);
    assert.match(await chip.getAttribute('aria-label'), /Did you mean \{access otherwise\}\?/);
    await openPanel(p);
    assert.match(await p.locator('.di-access-status').innerText(), /can’t be read/);
    await chip.click();
    const dialog = p.locator('dialog.di-access-fix');
    await dialog.getByRole('button', { name: 'Change it to {access otherwise}' }).click();
    assert.equal(await p.evaluate(() => window.draftEditor.text), 'A {access audience:reviewer}r{access otherwise}o{access end} z.\n');
    assert.match(await p.locator('.di-article').innerText(), /A o z\./);
    await p.close();
  });

  await check('"Wording in this copy" shows readable text: a citation as its chip\'s words, no Markdown', async () => {
    const t = '{access audience:reviewer}\n## Reviewers [read](https://example.org) **this** {cite bell-1992-ritual | cue:"Bell 1992"}\n{access end}\n';
    const p = await fresh(t);
    await pick(p, 'audience', 'reviewer');
    const w = p.locator('details.di-access-wording');
    await w.locator('summary').click();
    const said = await w.locator('li').first().innerText();
    assert.doesNotMatch(said, /##|\]\(|\*\*|\{cite/);
    assert.match(said, /“Reviewers read this .*” because audience is Reviewer/);
    await p.close();
  });

  // One rule (Randal, 30 Dec 2026): markers inside one paragraph are inline, each on a line of its own a block, and
  // anything else a problem with a fix. An inline passage turned into a block one keystroke at a time: every step is
  // either a passage that works (its chips open the Access dialog) or a problem chip whose fix makes it a block.
  await check('an inline passage walked step by step into a block: each step works, or is a problem chip with the fix', async () => {
    const A = '{access audience:reviewer}', O = '{access otherwise}', E = '{access end}';
    const wrap = s => `Before.\n\n${s}\n\nAfter.\n`;
    const steps = [
      [`The study ${A}found${O}we found${E} an effect.`, 'ok'],
      [`The study\n${A}found${O}we found${E} an effect.`, 'ok'],
      [`The study\n${A}\nfound${O}we found${E} an effect.`, 'ok'],
      [`The study\n${A}\nfound\n${O}we found${E} an effect.`, 'ok'],
      [`The study\n${A}\nfound\n\n${O}we found${E} an effect.`, 'mixed'],           // a blank line before an inline marker
      [`The study\n${A}\nfound\n${O}\nwe found${E} an effect.`, 'ok'],
      [`The study\n${A}\nfound\n${O}\nwe found\n${E} an effect.`, 'ok'],
      [`The study\n${A}\nfound\n${O}\nwe found\n\n${E} an effect.`, 'mixed'],       // the end inside a later paragraph
      [`The study\n${A}\nfound\n${O}\nwe found\n${E}\nan effect.`, 'ok'],            // every marker on a line of its own
      [`The study\n\n${A}\nfound\n\n${O}\nwe found\n${E}\n\nan effect.`, 'ok']       // a block across paragraphs
    ];
    const p = await fresh(wrap(steps[0][0]));
    const article = () => p.locator('.di-article').innerText();
    for (const [k, [s, want]] of steps.entries()) {
      await p.evaluate(t => { window.draftEditor.text = t; }, wrap(s));
      await p.waitForTimeout(150);
      const problems = p.locator('.di-tidy-host .di-tidy-problem');
      const chips = p.locator('.di-tidy-host .di-tidy-access-syntax, .di-tidy-host .di-tidy-access');
      assert.equal(await chips.count(), 3, `step ${k}: a chip per marker`);
      if (want === 'ok') {
        assert.equal(await problems.count(), 0, `step ${k}: no problem chip`);
        assert.match(await article(), /we found/, `step ${k}: the public copy reads the otherwise wording`);
        await chips.first().click();
        const d = p.locator('dialog.di-access-dialog');
        await d.waitFor({ timeout: 3000 });
        assert.equal(await d.locator('.di-access-mixed').count(), 0, `step ${k}: no problem in the dialog`);
        await d.getByRole('button', { name: 'Cancel' }).click();
        continue;
      }
      // A problem: the opener is a problem chip that says what is wrong; nothing of the passage is in the copy.
      assert.equal(await problems.count(), 1, `step ${k}: one problem chip`);
      assert.match(await problems.getAttribute('aria-label'), /is on a line of its own, but .*inside a line, in a later paragraph[\s\S]*Put each marker on a line of its own/, `step ${k}`);
      assert.doesNotMatch(await article(), /found/, `step ${k}: left out of the copy`);
      // The preview control's list says so too, with the same fix.
      const panel = await openPanel(p);
      const box = panel.locator('details.di-access-problems');
      if (!(await box.evaluate(d => d.open))) await box.locator('summary').click();
      await box.locator('button.di-access-fix-go', { hasText: 'Put each marker on a line of its own' }).waitFor({ timeout: 3000 });   // the list offers the fix
      await p.keyboard.press('Escape');
      // A click on another of its chips opens the Access dialog, which shows the problem and the fix.
      await chips.last().click();
      const d = p.locator('dialog.di-access-dialog');
      await d.waitFor({ timeout: 3000 });
      assert.match(await d.locator('.di-access-mixed').innerText(), /A passage is inline \(every marker inside one paragraph\) or a block/);
      assert.equal(await d.locator('.di-access-mixed button', { hasText: 'Put each marker on a line of its own' }).count(), 1);
      assert.equal(await d.locator('.di-access-mixed button', { hasText: 'Join it into one paragraph' }).count(), 1);
      await d.getByRole('button', { name: 'Cancel' }).click();
      // The problem chip opens the problem with both fixes; the first writes each marker on a line of its own.
      await problems.click();
      const fx = p.locator('dialog.di-access-fix');
      await fx.waitFor();
      assert.match(await fx.innerText(), /left out of every copy/);
      assert.equal(await fx.getByRole('button', { name: 'Join it into one paragraph' }).count(), 1);
      await fx.getByRole('button', { name: 'Put each marker on a line of its own' }).click();
      await p.waitForFunction(() => !document.querySelector('.di-tidy-host .di-tidy-problem'));
      const now = await p.evaluate(() => window.draftEditor.text);
      for (const l of now.split('\n')) if (l.includes('{access')) assert.match(l, /^\{access [^}]*\}$/, `step ${k}: ${JSON.stringify(now)}`);
      assert.match(await article(), /we found/, `step ${k}: fixed, the copy reads again`);
      // Undo takes the fix back in one step.
      await p.evaluate(() => window.draftEditor.focus?.());
      await p.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
      await p.waitForTimeout(150);
      assert.equal(await p.evaluate(() => window.draftEditor.text), wrap(s), `step ${k}: one Undo step`);
    }
    // Join it into one paragraph, from the context menu: right-click the problem chip, Edit…, then the join.
    await p.evaluate(t => { window.draftEditor.text = t; }, wrap(steps[4][0]));
    await p.waitForTimeout(150);
    const chip = p.locator('.di-tidy-host .di-tidy-problem');
    const box = await chip.boundingBox();
    await p.mouse.click(box.x + 4, box.y + box.height / 2, { button: 'right' });
    const cm = p.locator('.di-context-menu');
    await cm.waitFor({ timeout: 2000 });
    assert.equal(await cm.getAttribute('aria-label'), 'Actions for the access');
    await cm.locator('[data-ctx="chip-edit"]').click();
    const fx = p.locator('dialog.di-access-fix');
    await fx.waitFor();
    await fx.getByRole('button', { name: 'Join it into one paragraph' }).click();
    await p.waitForFunction(() => !document.querySelector('.di-tidy-host .di-tidy-problem'));
    assert.equal(await p.evaluate(() => window.draftEditor.text), wrap(`The study\n${A}\nfound\n${O}we found${E} an effect.`));
    assert.match(await article(), /we found an effect/);
    await p.close();
  });

  // Randal's try of #203 (31 Dec 2026).
  await check('a snippet pasted with line breaks inside its markers: every marker a chip, and each copy reads right', async () => {
    const p = await fresh('Before.\n\n{access\n      audience:reviewer}this is reviewer text{access audience:editor}\n      some stuff for the editor{access otherwise}for everyone else{access end}\n');
    assert.equal(await p.locator('.di-tidy-host .di-tidy-access-syntax').count(), 4);
    assert.match(await p.locator('.di-article').innerText(), /for everyone else/);
    assert.doesNotMatch(await p.locator('.di-article').innerText(), /reviewer text|\{access/);
    await pick(p, 'audience', 'reviewer');
    assert.match(await p.locator('.di-article').innerText(), /this is reviewer text/);
    await p.close();
  });
  await check('an opener typed with no end: it says so, later markers are chips, and its fix (or a typed end) closes it', async () => {
    const study = 'The study {access audience:reviewer}found{access otherwise}we found{access end} an effect.';
    const start = `First.\n\nthem.\n\n${study}\n`;
    const type = async (p, words) => { await p.locator('.di-tidy-host .cm-line', { hasText: 'them.' }).click(); await p.keyboard.press('Home'); await p.keyboard.type(words); };
    for (const how of ['fix', 'typed']) {
      const p = await fresh(start);
      await type(p, '{access audience:reviewer}');
      await p.keyboard.press('Enter');
      await p.waitForTimeout(250);
      const bad = p.locator('.di-tidy-host .di-tidy-problem');
      assert.equal(await bad.count(), 4, 'the opener and the three later markers');
      assert.doesNotMatch(await p.locator('.di-tidy-host .cm-content').innerText(), /\{access/, 'no marker shows as bare text');
      if (how === 'fix') { await bad.first().click(); await p.locator('dialog.di-access-fix').getByRole('button', { name: 'End it after this paragraph' }).click(); }
      else { await p.keyboard.press('End'); await p.keyboard.press('Enter'); await p.keyboard.type('{access end}'); }
      await p.waitForFunction(() => !document.querySelector('.di-tidy-host .di-tidy-problem'));
      assert.equal(await p.evaluate(() => window.draftEditor.text), `First.\n\n{access audience:reviewer}\nthem.\n{access end}\n\n${study}\n`, how);
      assert.match(await p.locator('.di-article').innerText(), /The study we found an effect/);
      await p.close();
    }
  });
  await check('{access, typed with a stray comma and a line break: a red chip that offers the marker it means', async () => {
    const p = await fresh('Before.\n');
    await p.locator('.di-tidy-host .cm-line', { hasText: 'Before.' }).click();
    await p.keyboard.press('End'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter');
    await p.keyboard.type('{access,'); await p.keyboard.press('Enter');
    await p.keyboard.type('audience:reviewer}one{access otherwise}two{access end}');
    await p.waitForTimeout(250);
    assert.doesNotMatch(await p.locator('.di-article').innerText(), /one|two/);
    await p.locator('.di-tidy-host .di-tidy-problem').first().click();
    await p.locator('dialog.di-access-fix').getByRole('button', { name: 'Change it to {access audience:reviewer}' }).click();
    await p.waitForFunction(() => !document.querySelector('.di-tidy-host .di-tidy-problem'));
    assert.match(await p.locator('.di-article').innerText(), /two/);
    await p.close();
  });
  await check('a second {access otherwise} is a red chip, never bare text, and its fix writes {access end} in one Undo step', async () => {
    const src = 'X.\n\n{access audience:reviewer}\nthis is\n{access otherwise}\nstill inside a line\n{access otherwise}\n\n## Method\n\n{access audience:editor}\nFor the editor.\n{access end}\n';
    const p = await fresh(src);
    assert.doesNotMatch(await p.locator('.di-tidy-host .cm-content').innerText(), /\{access/);
    await p.locator('.di-tidy-host .di-tidy-problem').first().click();
    const d = p.locator('dialog.di-access-fix');
    assert.match(await d.innerText(), /A second \{access otherwise\}/);
    await d.getByRole('button', { name: 'Change it to {access end}' }).click();
    await p.waitForFunction(() => !document.querySelector('.di-tidy-host .di-tidy-problem'));
    assert.equal(await p.evaluate(() => window.draftEditor.text), src.replace('line\n{access otherwise}', 'line\n{access end}'));
    await p.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
    await p.waitForTimeout(200);
    assert.equal(await p.evaluate(() => window.draftEditor.text), src);
    await p.close();
  });
  await check('the preview menu closes on a click anywhere outside it, the strip beside its button included', async () => {
    const p = await fresh('A {access audience:reviewer}r{access otherwise}o{access end} z.\n');
    for (const where of ['.di-access-bar', '.di-article', '.di-tidy-host .cm-content', '.di-menubar']) {
      const panel = await openPanel(p);
      assert.equal(await panel.isVisible(), true);
      const b = await p.locator(where).first().boundingBox();
      await p.mouse.click(b.x + b.width - 12, b.y + (where === '.di-access-bar' ? b.height / 2 : 6));
      assert.equal(await panel.isHidden(), true, where);
    }
    const panel = await openPanel(p);
    await panel.locator('select').first().focus();
    await panel.click({ position: { x: 3, y: 3 } });
    assert.equal(await panel.isVisible(), true, 'a click inside keeps it open');
    await p.close();
  });

  await check('no errors in the console', async () => assert.deepEqual(errors, []));
  await browser.close();
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})();
