// A browser check of spaces and line breaks (src/editor/spaces.js and space-dialog.js), in headless Chromium (not part
// of `npm test`, which runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8903 &
//   node test/browser/spaces.check.cjs       (DRAFT_URL=… for another address; SHOTS=<folder> to keep screenshots)
// It needs Playwright (require('playwright')) with its Chromium. It checks, on ?sample=spaces:
//   - the text loads unchanged, and every kind shows as a chip in Tidy view (spaces, kept together or not; no-break and
//     thin spaces; line breaks written three ways and with space after them; soft and no-break hyphens), each with its
//     sentence;
//   - the preview draws {space} as spans of its characters and {break line …} as <br> with a gap of the right height,
//     with no style attributes; Pages layout keeps the gap;
//   - clicking a chip (or Enter just before it) opens its dialog, which changes it in place: a space's amount and Keep
//     words together, a no-break space into {space 3 nobreak}, a backslash line break into double, a hyphen's kind;
//     Undo puts it back; Delete takes one out;
//   - Insert ▸ Space… and Insert ▸ Line break… open their dialogs, the default ready (Enter inserts); Line break's
//     Double is one click, and Custom takes points; Insert ▸ Special character ▸ puts in a soft hyphen;
//   - the Space and Line break buttons are side by side on the insert row and open their dialogs; both are in
//     Customize toolbar's list;
//   - the context menu and the command palette offer them;
//   - a radio clicked with the mouse shows no focus ring (no square box); from the keyboard a round one, in the Line
//     break dialog and the Break dialog alike;
//   - with the markers shown as written, the same stretches are marked;
//   - no errors, and nothing refused by the Content Security Policy.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const BASE = process.env.DRAFT_URL || 'http://localhost:8903/demo/editor/';
const SHOTS = process.env.SHOTS || null;
const SAMPLE = fs.readFileSync(path.join(__dirname, '../../demo/editor/sample-spaces.md'), 'utf8');
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 6).join('\n     ')); }
}

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.setViewportSize({ width: 1360, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE + '?sample=spaces', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (/draft-inator/.test(k)) localStorage.removeItem(k); });
  const text = () => page.evaluate(() => window.draftEditor.text);
  const setText = async t => { await page.evaluate(x => { window.draftEditor.text = x; }, t); await page.waitForTimeout(80); };
  const chips = kind => page.locator(`.di-tidy-host .di-tidy-${kind}`);
  const spaceDlg = page.locator('dialog.di-space-dialog'), lineDlg = page.locator('dialog.di-line-break-dialog'), hyDlg = page.locator('dialog.di-hyphen-dialog');
  const select = (a, z = a) => page.evaluate(([a, z]) => { const v = document.querySelector('.di-tidy-host').tidyView; v.focus(); v.dispatch({ selection: { anchor: a, head: z } }); }, [a, z]);
  const menuItem = async (menu, ...path) => {
    await page.locator('.di-menubar .di-menu-button', { hasText: menu }).click();
    for (const p of path.slice(0, -1)) await page.locator('.di-menu .di-has-sub', { hasText: p }).first().hover();
    await page.locator(`.di-menu [data-cmd="${path[path.length - 1]}"]`).first().click();
  };
  const submit = async d => { await d.locator('button[type=submit]').click(); await d.waitFor({ state: 'detached' }); };

  await check('the sample loads unchanged; every kind is a chip, with its sentence', async () => {
    assert.equal(await text(), SAMPLE, 'byte for byte');
    const counts = {};
    for (const k of ['nbsp', 'thin-space', 'thin-nbsp', 'nb-hyphen', 'soft-hyphen', 'space', 'line-break']) counts[k] = await chips(k).count();
    assert.deepEqual(counts, { nbsp: 3, 'thin-space': 1, 'thin-nbsp': 1, 'nb-hyphen': 2, 'soft-hyphen': 1, space: 7, 'line-break': 8 });
    assert.equal(await chips('space').first().getAttribute('data-words'), '␣ ×4');
    assert.equal(await chips('space').nth(6).getAttribute('data-words'), '␣ ×2 nb');
    assert.deepEqual(await chips('line-break').evaluateAll(xs => xs.map(x => x.dataset.words)), ['↵', '↵', '↵', '↵ spaces', '↵ double', '↵ 1.5', '↵ 12pt', '↵ 3 lines']);
    assert.equal(await chips('nbsp').first().getAttribute('aria-description'), 'A non-breaking space: the words either side stay on one line.');
    assert.equal(await chips('line-break').nth(4).getAttribute('aria-description'), 'Starts a new line without starting a new paragraph, with a blank line before it (double spacing).');
    assert.equal(await page.locator('.di-tidy-host .di-tidy-vspace').count(), 0, 'no blank-space chips: it is a line break now');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'spaces-tidy.png') });
  });

  await check('the preview: spans of characters, <br>, and gaps with a height; no style attributes', async () => {
    const p = page.locator('.di-article[aria-label="Preview"]');
    assert.equal(await p.locator('span.di-space').count(), 7);
    assert.equal(await p.locator('span.di-space[data-di-space="2em"]').textContent(), '\u2003\u2003');
    assert.equal(await p.locator('span.di-space[data-di-space="2 nobreak"]').textContent(), '\u00a0\u00a0');
    assert.equal(await p.locator('br.di-break-line').count(), 4);
    assert.ok(await p.locator('br:not(.di-break-line)').count() >= 3, 'Markdown’s own line breaks');
    const gap = sel => p.locator(sel).evaluate(x => x.getBoundingClientRect().height);
    const dbl = await gap('span.di-gap-l4'), half = await gap('span.di-gap-l2'), pt = await gap('span.di-gap-p12'), block = await gap('div.di-gap-l8');
    assert.ok(Math.abs(dbl - 2 * half) < 1.5 && dbl > 15, `double ${dbl}, 1.5 ${half}`);
    assert.ok(Math.abs(pt - 16) < 1, `12pt is 16px, ${pt}`);
    assert.ok(Math.abs(block - 2 * dbl) < 2, `three lines adds two: ${block}`);
    assert.equal(await p.locator('.di-space[style], .di-break-gap[style], br[style]').count(), 0);
  });

  await check('Pages layout keeps the gaps', async () => {
    await menuItem('View', 'Layout', 'view-pages');
    await page.waitForSelector('.di-sheet .di-break-gap');
    const h = await page.locator('.di-sheet div.di-break-gap').first().evaluate(x => x.getBoundingClientRect().height);
    assert.ok(h > 20, `height ${h}`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'spaces-pages.png') });
    await menuItem('View', 'Layout', 'view-web');
  });

  await check('a space\'s chip: the Space dialog changes its amount and Keep words together in place; Undo puts it back', async () => {
    const before = await text();
    await chips('space').first().click();
    await spaceDlg.waitFor();
    assert.equal(await spaceDlg.locator('h2').textContent(), 'Space');
    assert.equal(await spaceDlg.locator('input[type=number]').inputValue(), '4');
    assert.equal(await spaceDlg.locator('select').inputValue(), 'spaces');
    assert.equal(await spaceDlg.getByLabel('Keep words together').isChecked(), false);
    assert.equal(await spaceDlg.locator('input[type=radio]').count(), 0, 'no kinds of space to choose among');
    assert.equal(await spaceDlg.locator('button[type=submit]').getAttribute('aria-disabled'), 'true', 'nothing changed yet');
    await spaceDlg.locator('input[type=number]').fill('1.5');
    await spaceDlg.locator('select').selectOption('em');
    await spaceDlg.getByLabel('Keep words together').check();
    assert.equal(await spaceDlg.locator('output').textContent(), '{space 1.5em nobreak}');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'spaces-dialog.png') });
    await submit(spaceDlg);
    assert.equal(await text(), before.replace('Name:{space 4}', 'Name:{space 1.5em nobreak}'));
    await page.keyboard.press('Control+z');
    assert.equal(await text(), before);
  });

  await check('Enter just before a no-break space opens it: 1 space, kept together; 3 spaces writes {space 3 nobreak}', async () => {
    const before = await text(), at = before.indexOf('p.\u00a094') + 2;
    await select(at);
    await page.keyboard.press('Enter');
    await spaceDlg.waitFor();
    assert.equal(await spaceDlg.locator('input[type=number]').inputValue(), '1');
    assert.equal(await spaceDlg.getByLabel('Keep words together').isChecked(), true);
    assert.equal(await spaceDlg.locator('output').textContent(), '⍽');
    await spaceDlg.locator('input[type=number]').fill('3');
    await submit(spaceDlg);
    assert.equal(await text(), before.replace('p.\u00a094', 'p.{space 3 nobreak}94'));
    await page.keyboard.press('Control+z');
    assert.equal(await text(), before);
  });

  await check('a backslash line break: Double in one click writes {break line 2}; Single keeps the backslash', async () => {
    const before = await text();
    await chips('line-break').first().click();
    await lineDlg.waitFor();
    assert.equal(await lineDlg.locator('h2').textContent(), 'Line break');
    assert.equal(await lineDlg.locator('input[type=radio]:checked + label span').textContent(), 'Single');
    assert.ok(await lineDlg.locator('input[type=number]').isHidden(), 'custom amount hidden until Custom');
    await lineDlg.locator('input[type=radio][value=double]').click();
    assert.equal(await lineDlg.locator('output').textContent(), '{break line 2}');
    await submit(lineDlg);
    assert.equal(await text(), before.replace('saints,\\\n', 'saints,{break line 2}\n'));
    await page.keyboard.press('Control+z');
    assert.equal(await text(), before);
    // A double one, made custom in points.
    await chips('line-break').nth(4).click();
    await lineDlg.waitFor();
    assert.equal(await lineDlg.locator('input[type=radio]:checked + label span').textContent(), 'Double');
    await lineDlg.locator('input[type=radio][value=custom]').click();
    await lineDlg.locator('input[type=number]').fill('18');
    await lineDlg.locator('select').selectOption('pt');
    await submit(lineDlg);
    assert.equal(await text(), before.replace('double spacing{break line 2}', 'double spacing{break line 18pt}'));
    await page.keyboard.press('Control+z');
  });

  await check('a hyphen\'s chip opens the Hyphen dialog; Delete takes a space out, leaving an ordinary one', async () => {
    const before = await text();
    await chips('nb-hyphen').first().click();
    await hyDlg.waitFor();
    await hyDlg.locator('input[type=radio][value=soft-hyphen]').check();
    await submit(hyDlg);
    assert.equal(await text(), before.replace('non\u2011breaking', 'non\u00adbreaking'));
    await page.keyboard.press('Control+z');
    await chips('space').nth(3).click();
    await spaceDlg.waitFor();
    await spaceDlg.getByRole('button', { name: 'Delete' }).click();
    await spaceDlg.waitFor({ state: 'detached' });
    assert.equal(await text(), before.replace('A space holds its width: {space} one', 'A space holds its width:  one'));
    await page.keyboard.press('Control+z');
    assert.equal(await text(), before);
  });

  await check('Insert ▸ Space… and Line break…: their dialogs, the default ready; Special character ▸ a soft hyphen', async () => {
    await setText('One two three.');
    await select(3);
    await menuItem('Insert', 'space');
    await spaceDlg.waitFor();
    assert.equal(await spaceDlg.locator('button[type=submit]').textContent(), 'Insert');
    assert.equal(await spaceDlg.locator('output').textContent(), '{space}');
    await page.keyboard.press('Enter');
    await spaceDlg.waitFor({ state: 'detached' });
    assert.equal(await text(), 'One{space} two three.');
    await setText('One two.');
    await select(3);
    await menuItem('Insert', 'line-break');
    await lineDlg.waitFor();
    assert.equal(await lineDlg.locator('output').textContent(), '\\⏎');
    await page.keyboard.press('Enter');
    await lineDlg.waitFor({ state: 'detached' });
    assert.equal(await text(), 'One\\\n two.');
    await setText('One two.');
    await select(3);
    await menuItem('Insert', 'line-break');
    await lineDlg.waitFor();
    await lineDlg.locator('input[type=radio][value=one-half]').click();
    await submit(lineDlg);
    assert.equal(await text(), 'One{break line 1.5}\n two.');
    await setText('Extraordinary.');
    await select(5);
    await menuItem('Insert', 'Special character', 'soft-hyphen');
    assert.equal(await text(), 'Extra\u00adordinary.');
  });

  await check('the Space and Line break buttons are side by side on the insert row, and in Customize toolbar\'s list', async () => {
    const btn = page.locator('.di-row-insert button[data-cmd=space]'), lb = page.locator('.di-row-insert button[data-cmd=line-break]');
    assert.equal(await btn.count(), 1);
    assert.equal(await lb.count(), 1);
    assert.equal(await lb.isVisible(), true);
    assert.equal(await page.evaluate(() => document.querySelector('.di-row-insert button[data-cmd=space]').nextElementSibling?.dataset.cmd), 'line-break', 'next to Space');
    await setText('A B');
    await select(1);
    await btn.click();
    await spaceDlg.waitFor();
    await page.keyboard.press('Escape');
    await spaceDlg.waitFor({ state: 'detached' });
    await lb.click();
    await lineDlg.waitFor();
    await page.keyboard.press('Escape');
    await lineDlg.waitFor({ state: 'detached' });
    await menuItem('View', 'Toolbar', 'toolbar-customize');
    const tb = page.locator('dialog.di-toolbar-dialog');
    await tb.waitFor();
    await tb.locator('summary', { hasText: 'Insert' }).click();
    const names = await tb.locator('.di-tbc-name').allTextContents();
    assert.ok(names.some(n => /Space/.test(n)) && names.some(n => /Line break/.test(n)), names.join(', '));
    await tb.getByRole('button', { name: 'Cancel' }).click();
  });

  await check('the context menu and the command palette offer them', async () => {
    await setText('One two.');
    await select(3);
    await page.keyboard.press('Shift+F10');
    await page.locator('.di-context-menu').waitFor();
    const insert = page.locator('.di-context-menu [data-ctx-sub=insert]');
    await insert.hover();
    assert.equal(await page.locator('.di-context-menu [data-ctx=space]').count(), 1);
    assert.equal(await page.locator('.di-context-menu [data-ctx=line-break]').count(), 1);
    assert.equal(await page.locator('.di-context-menu [data-ctx-sub=special]').count(), 1);
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    await page.keyboard.press('Control+/');
    const pal = page.locator('dialog.di-palette-dialog');
    await pal.waitFor();
    await pal.locator('.di-pal-field').fill('nbsp');
    assert.equal(await pal.locator('.di-pal-item').first().getAttribute('data-cmd'), 'space');
    await pal.locator('.di-pal-field').fill('double space');
    assert.equal(await pal.locator('.di-pal-item').first().getAttribute('data-cmd'), 'line-break');
    await pal.locator('.di-pal-field').press('Escape');
  });

  await check('radios: no ring after a mouse click, a round one from the keyboard, in the Line break and Break dialogs', async () => {
    const ring = loc => loc.evaluate(r => { const s = getComputedStyle(r); return { on: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0, radius: s.borderRadius, shadow: s.boxShadow }; });
    await setText('One two.');
    await select(3);
    await menuItem('Insert', 'line-break');
    await lineDlg.waitFor();
    const dbl = lineDlg.locator('input[type=radio][value=double]');
    await page.mouse.click(...await dbl.boundingBox().then(b => [b.x + b.width / 2, b.y + b.height / 2]));
    assert.ok(await dbl.evaluate(r => r === document.activeElement && r.checked));
    let r = await ring(dbl);
    assert.ok(!r.on && r.shadow === 'none', `mouse: ${JSON.stringify(r)}`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'radio-mouse.png') });
    await page.keyboard.press('ArrowDown');
    const custom = lineDlg.locator('input[type=radio][value=custom]');
    r = await ring(custom);
    assert.ok(r.on && r.radius === '50%', `keyboard: ${JSON.stringify(r)}`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'radio-keyboard.png') });
    await page.keyboard.press('Escape');
    await lineDlg.waitFor({ state: 'detached' });
    // The Break dialog (the screenshot's): a page break's chip, a radio clicked.
    await setText('One.\n\n{break page}\n\nTwo.');
    await page.locator('.di-tidy-host .di-tidy-chip').first().click();
    const brk = page.locator('dialog.di-break-dialog');
    await brk.waitFor();
    const col = brk.locator('input[type=radio][value=column]');
    await page.mouse.click(...await col.boundingBox().then(b => [b.x + b.width / 2, b.y + b.height / 2]));
    r = await ring(col);
    assert.ok(!r.on && r.shadow === 'none', `Break dialog, mouse: ${JSON.stringify(r)}`);
    await page.keyboard.press('ArrowDown');
    r = await ring(brk.locator('input[type=radio][value=section]'));
    assert.ok(r.on && r.radius === '50%', `Break dialog, keyboard: ${JSON.stringify(r)}`);
    await page.keyboard.press('Escape');
  });

  await check('with the markers shown as written, the same stretches are marked', async () => {
    await setText(SAMPLE);
    await menuItem('View', 'tidy');
    await page.waitForTimeout(100);
    const marks = await page.locator('.di-tidy-host .di-typo-mark').count();
    assert.ok(marks >= 20, `${marks} marks`);
    assert.equal(await chips('nbsp').count(), 0);
    await menuItem('View', 'tidy');
    assert.equal(await page.locator('.di-tidy-host .di-typo-mark').count(), 0, 'chips again, no marks');
  });

  await check('no errors, and nothing refused by the Content Security Policy', async () => { assert.deepEqual(errors, []); });
  await browser.close();
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
