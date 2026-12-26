// A browser check of typographic chips (src/editor/spaces.js and space-dialog.js), in headless Chromium (not part of
// `npm test`, which runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8903 &
//   node test/browser/spaces.check.cjs       (DRAFT_URL=… for another address; SHOTS=<folder> to keep screenshots)
// It needs Playwright (require('playwright')) with its Chromium. It checks, on ?sample=spaces:
//   - the text loads unchanged, and every kind shows as a chip in Tidy view (no-break, thin, and forced spaces, soft
//     and no-break hyphens, line breaks written three ways, and blank space), each with its sentence;
//   - the preview draws {space} as spans of its characters, {break line} as <br>, and blank space as blocks with a
//     height, with no style attributes; Pages layout keeps the blank space's height;
//   - clicking a chip (or Enter just before it) opens the Space dialog, which changes it in place: a forced space's
//     width, a no-break space into a thin one, a line break into {break line}, blank space's height; Undo puts it back;
//   - Insert ▸ Space ▸ puts in a no-break space, a forced space, a line break (a backslash and a new line), and blank
//     space of a custom height (its own paragraph); the context menu and the command palette have them too;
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
  const page = await browser.newPage();
  await page.setViewportSize({ width: 1360, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE + '?sample=spaces', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (/draft-inator-editor/.test(k)) localStorage.removeItem(k); });
  const text = () => page.evaluate(() => window.draftEditor.text);
  const setText = t => page.evaluate(x => { window.draftEditor.text = x; }, t);
  const chips = kind => page.locator(`.di-tidy-host .di-tidy-${kind}`);
  const dlg = page.locator('dialog.di-space-dialog');
  const select = (a, z = a) => page.evaluate(([a, z]) => { const v = document.querySelector('.di-tidy-host').tidyView; v.focus(); v.dispatch({ selection: { anchor: a, head: z } }); }, [a, z]);
  const menuItem = async (menu, ...path) => {
    await page.locator('.di-menubar .di-menu-button', { hasText: menu }).click();
    for (const p of path.slice(0, -1)) await page.locator('.di-menu .di-has-sub', { hasText: p }).first().hover();
    await page.locator(`.di-menu [data-cmd="${path[path.length - 1]}"]`).first().click();
  };

  await check('the sample loads unchanged; every kind is a chip, with its sentence', async () => {
    assert.equal(await text(), SAMPLE, 'byte for byte');
    const counts = {};
    for (const k of ['nbsp', 'thin-space', 'nb-hyphen', 'soft-hyphen', 'space', 'line-break', 'vspace']) counts[k] = await chips(k).count();
    assert.deepEqual(counts, { nbsp: 3, 'thin-space': 1, 'nb-hyphen': 2, 'soft-hyphen': 1, space: 6, 'line-break': 4, vspace: 2 });
    assert.equal(await chips('space').first().getAttribute('data-words'), '␣ ×4');
    assert.equal(await chips('vspace').first().getAttribute('data-words'), '↕ 2 lines');
    assert.equal(await chips('nbsp').first().getAttribute('aria-description'), 'A non-breaking space: the words either side stay on one line.');
    assert.equal(await chips('line-break').nth(3).getAttribute('data-words'), '↵ spaces');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'spaces-tidy.png') });
  });

  await check('the preview: spans of characters, <br>, and blank space with a height; no style attributes', async () => {
    const p = page.locator('.di-article[aria-label="Preview"]');
    assert.equal(await p.locator('span.di-space').count(), 6);
    assert.equal(await p.locator('span.di-space[data-di-space="2em"]').textContent(), '\u2003\u2003');
    assert.equal(await p.locator('br.di-break-line').count(), 1);
    assert.ok(await p.locator('br:not(.di-break-line)').count() >= 3, 'Markdown’s own line breaks');
    const h = await p.locator('.di-vspace').evaluateAll(xs => xs.map(x => x.getBoundingClientRect().height));
    assert.equal(h.length, 2);
    assert.ok(h[0] > 40 && h[1] > 8 && h[0] > h[1] * 3, `heights ${h}`);
    assert.equal(await p.locator('.di-space[style], .di-vspace[style]').count(), 0);
  });

  await check('Pages layout keeps the blank space', async () => {
    await menuItem('View', 'Layout', 'view-pages');
    await page.waitForSelector('.di-sheet .di-vspace');
    const h = await page.locator('.di-sheet .di-vspace').first().evaluate(x => x.getBoundingClientRect().height);
    assert.ok(h > 20, `height ${h}`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'spaces-pages.png') });
    await menuItem('View', 'Layout', 'view-web');
  });

  await check('a forced space\'s chip: the Space dialog changes its width in place; Undo puts it back', async () => {
    const before = await text();
    await chips('space').first().click();
    await dlg.waitFor();
    assert.equal(await dlg.locator('h2').textContent(), 'Space');
    assert.equal(await dlg.locator('input[type=radio]:checked + label').textContent(), 'Forced space (a width you choose)');
    assert.equal(await dlg.locator('input[type=number]').inputValue(), '4');
    assert.equal(await dlg.locator('button[type=submit]').getAttribute('aria-disabled'), 'true', 'nothing changed yet');
    await dlg.locator('input[type=number]').fill('1.5');
    await dlg.locator('select').selectOption('em');
    assert.equal(await dlg.locator('output').textContent(), '{space 1.5em}');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'spaces-dialog.png') });
    await dlg.locator('button[type=submit]').click();
    await dlg.waitFor({ state: 'detached' });
    const after = await text();
    assert.equal(after, before.replace('Name:{space 4}', 'Name:{space 1.5em}'));
    await page.keyboard.press('Control+z');
    assert.equal(await text(), before);
  });

  await check('Enter just before a no-break space opens it; it becomes a thin space', async () => {
    const before = await text(), at = before.indexOf('p.\u00a094') + 2;
    await select(at);
    await page.keyboard.press('Enter');
    await dlg.waitFor();
    await dlg.getByLabel('Thin space').check();
    await dlg.locator('button[type=submit]').click();
    await dlg.waitFor({ state: 'detached' });
    assert.equal(await text(), before.replace('p.\u00a094', 'p.\u200994'));
    await page.keyboard.press('Control+z');
  });

  await check('a line break written with a backslash becomes {break line}; blank space gets a new height', async () => {
    const before = await text();
    await chips('line-break').first().click();
    await dlg.waitFor();
    await dlg.getByLabel('{break line}, spelled out').check();
    await dlg.locator('button[type=submit]').click();
    await dlg.waitFor({ state: 'detached' });
    assert.equal(await text(), before.replace('saints,\\\n', 'saints,{break line}\n'));
    await page.keyboard.press('Control+z');
    assert.equal(await text(), before);
    await chips('vspace').first().click();
    await dlg.waitFor();
    assert.equal(await dlg.locator('h2').textContent(), 'Blank space');
    await dlg.locator('input[type=number]').fill('1');
    await dlg.locator('button[type=submit]').click();
    await dlg.waitFor({ state: 'detached' });
    assert.equal(await text(), before.replace('{break space 2}', '{break space 1}'));
    await page.keyboard.press('Control+z');
  });

  await check('Insert ▸ Space ▸: a no-break space, a forced space, a line break, and custom blank space', async () => {
    await setText('One two three.\n\nFour.');
    await page.waitForTimeout(100);
    await select(3);
    await menuItem('Insert', 'Space', 'space-nbsp');
    assert.equal(await text(), 'One\u00a0 two three.\n\nFour.');
    await select(8);
    await menuItem('Insert', 'Space', 'space-forced');
    assert.equal(await text(), 'One\u00a0 two{space} three.\n\nFour.');
    await setText('One two.');
    await select(3);
    await menuItem('Insert', 'Space', 'space-line-break');
    assert.equal(await text(), 'One\\\n two.');
    await setText('One.\n\nTwo.');
    await select(4);
    await menuItem('Insert', 'Space', 'space-v-custom');
    await dlg.waitFor();
    assert.equal(await dlg.locator('button[type=submit]').textContent(), 'Insert');
    await dlg.locator('input[type=number]').fill('3');
    await dlg.locator('button[type=submit]').click();
    await dlg.waitFor({ state: 'detached' });
    assert.equal(await text(), 'One.\n\n{break space 3}\n\nTwo.');
  });

  await check('the context menu and the command palette offer them', async () => {
    await setText('One two.');
    await select(3);
    await page.keyboard.press('Shift+F10');
    await page.locator('.di-context-menu').waitFor();
    const space = page.locator('.di-context-menu [data-ctx-sub=space]');
    assert.equal(await space.count(), 1);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+/');
    const pal = page.locator('dialog.di-palette-dialog');
    await pal.waitFor();
    await pal.locator('.di-pal-field').fill('nbsp');
    const first = pal.locator('.di-pal-item').first();
    assert.equal(await first.getAttribute('data-cmd'), 'space-nbsp');
    assert.equal(await first.locator('.di-pal-path').textContent(), 'Insert ▸ Space');
    await pal.locator('.di-pal-field').press('Escape');
  });

  await check('with the markers shown as written, the same stretches are marked', async () => {
    await setText(SAMPLE);
    await page.waitForTimeout(100);
    await menuItem('View', 'tidy');
    await page.waitForTimeout(100);
    const marks = await page.locator('.di-tidy-host .di-typo-mark').count();
    assert.ok(marks >= 15, `${marks} marks`);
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
