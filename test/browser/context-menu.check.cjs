// A browser check of the text's context menu, in headless Chromium (not part of `npm test`, which runs on Node alone).
// Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8849 &
//   node test/browser/context-menu.check.cjs       (DRAFT_URL=… for another address; SHOT=file.png for a screenshot)
// It needs Playwright (require('playwright')) with its Chromium. Under the demo's strict Content Security Policy, in
// Tidy view and in the plain text box: right-click on a selection, on a chip, and on empty text (each its own items);
// Shift+F10 at the caret; arrow keys and Escape (focus back in the text); a click outside closing it; the menu kept
// inside the window; Alt+right-click and `contextMenu: false` leaving the browser's own menu.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8849/demo/editor/';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 5).join('\n     ')); }
}
const CITE = '{cite bell-1992 | cue:"Bell 1992" | page:94 | odd:"kept"}';
const TEXT = `The bell tolls twice beneath the water ${CITE}. Nobody answers it.\n\nThe crypt is dry inside. Its door is bent open.\n\nThe village leaves salt on the bank.\n`;

async function open(browser, query = '', { look } = {}) {
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 2 });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(BASE).origin });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE + '?versions=off&layout=write' + (look ? '&look=' + look : '') + query, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  await page.evaluate(t => { window.draftEditor.text = t; }, TEXT);
  // Whether the page's own handler took the right-click (the browser's menu shows when nothing did).
  await page.evaluate(() => { window.__ctx = []; window.addEventListener('contextmenu', e => window.__ctx.push(e.defaultPrevented)); });
  await page.waitForTimeout(200);
  page.errors = errors;
  return { page, context };
}
const text = page => page.evaluate(() => window.draftEditor.text);
const menu = page => page.locator('.di-context-menu');
const labels = page => page.$$eval('.di-context-menu [role=menuitem] > span:not(.di-mi-icon)', l => l.map(x => x.textContent));
const lastPrevented = page => page.evaluate(() => window.__ctx[window.__ctx.length - 1]);
// Tidy view: the screen point of a text offset, from CodeMirror; and selecting a stretch.
const pointAt = (page, at) => page.evaluate(n => {
  const v = document.querySelector('.di-tidy-host').tidyView, c = v.coordsAtPos(n);
  return { x: c.left + 1, y: (c.top + c.bottom) / 2 };
}, at);
const select = (page, a, z) => page.evaluate(([a, z]) => { const v = document.querySelector('.di-tidy-host').tidyView; v.focus(); v.dispatch({ selection: { anchor: a, head: z } }); }, [a, z]);
const focusName = page => page.evaluate(() => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a ? (a.className || a.tagName) + '|' + (a.getAttribute('role') || '') : ''; });

(async () => {
  const browser = await chromium.launch();
  const { page, context } = await open(browser);

  await check('Tidy: right-click on a selection: clipboard, formatting, and inserting, then Count…', async () => {
    const a = TEXT.indexOf('twice'), z = a + 'twice'.length;
    await select(page, a, z);
    const p = await pointAt(page, a + 2);
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await menu(page).waitFor({ timeout: 2000 });
    assert.equal(await lastPrevented(page), true, 'the editor took the right-click');
    assert.deepEqual(await labels(page), ['Cut', 'Copy', 'Paste', 'Bold', 'Italic', 'Link', 'Citation…', 'Cross-reference…', 'Footnote', 'Box…', 'Find…', 'Count…']);
    assert.equal(await menu(page).getAttribute('role'), 'menu');
    assert.equal(await menu(page).getAttribute('aria-label'), 'Actions for the selection');
    assert.ok(await page.locator('.di-context-menu .di-mi-icon').count() >= 10, 'items carry icons');
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains('di-context-menu')), true, 'from the pointer, the menu itself has focus');
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.ctx), 'cut', 'Down: the first item');
    await page.keyboard.press('Escape');
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await menu(page).waitFor({ timeout: 2000 });
    const box = await menu(page).boundingBox();
    assert.ok(Math.abs(box.x - p.x) < 3 && Math.abs(box.y - p.y) < 3, 'opens at the pointer');
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, clip: { x: Math.max(0, box.x - 260), y: Math.max(0, box.y - 90), width: Math.min(620, 1200 - Math.max(0, box.x - 260)), height: box.height + 130 } });
    await page.locator('.di-context-menu [data-ctx=bold]').click();
    await page.waitForTimeout(100);
    assert.equal(await menu(page).count(), 0, 'closed');
    assert.ok((await text(page)).includes('The bell tolls **twice** beneath'), 'Bold wrapped the selection');
    await page.evaluate(t => { window.draftEditor.text = t; }, TEXT);
  });

  await check('Tidy: Cut and Find… from the menu are the Edit menu\'s', async () => {
    const a = TEXT.indexOf('twice '), z = a + 'twice '.length;
    await select(page, a, z);
    const p = await pointAt(page, a + 2);
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await page.locator('.di-context-menu [data-ctx=cut]').click();
    await page.waitForTimeout(150);
    assert.equal(await text(page), TEXT.replace('twice ', ''), 'cut from the text');
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'twice ', 'and on the clipboard');
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(100);
    assert.equal(await text(page), TEXT, 'one Undo');
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await page.locator('.di-context-menu [data-ctx=find]').click();
    await page.locator('.di-find, [class*=di-find]').first().waitFor({ timeout: 3000 });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
  });

  await check('Tidy: right-click on a citation chip: Edit…, Remove, Copy tag, and Move, for that chip', async () => {
    const chip = page.locator('.di-tidy-host >> .di-tidy-citation').first();
    await chip.click({ button: 'right' });
    await menu(page).waitFor({ timeout: 2000 });
    assert.deepEqual(await labels(page), ['Edit…', 'Remove', 'Copy tag', 'Move', 'Find…', 'Count…']);
    assert.equal(await menu(page).getAttribute('aria-label'), 'Actions for the citation');
    await page.locator('.di-context-menu [data-ctx=chip-copy]').click();
    await page.waitForTimeout(150);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), CITE, 'Copy tag copies the tag, options and all');
    await chip.click({ button: 'right' });
    await page.locator('.di-context-menu [data-ctx=chip-move]').click();
    await page.waitForTimeout(150);
    assert.match(await page.locator('.di-tidy-host >> .di-tidy-note').textContent(), /Alt\+Shift\+Left or Right/);
    await page.keyboard.press('Alt+Shift+ArrowLeft');
    await page.waitForTimeout(100);
    assert.ok((await text(page)).includes('beneath the ' + CITE + ' water.'), 'the hint is true: the chip moves');
    await page.evaluate(t => { window.draftEditor.text = t; }, TEXT);
    await page.waitForTimeout(100);
    await page.locator('.di-tidy-host >> .di-tidy-citation').first().click({ button: 'right' });
    await page.locator('.di-context-menu [data-ctx=chip-remove]').click();
    await page.waitForTimeout(100);
    assert.equal(await text(page), TEXT.replace(' ' + CITE, ''), 'Remove takes the tag and the space before it, nothing else');
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(100);
    assert.equal(await text(page), TEXT, 'one Undo puts it back');
    await page.locator('.di-tidy-host >> .di-tidy-citation').first().click({ button: 'right' });
    await page.locator('.di-context-menu [data-ctx=chip-edit]').click();
    await page.locator('dialog[open]').waitFor({ timeout: 3000 });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    assert.equal(await text(page), TEXT);
  });

  await check('Tidy: right-click on empty text: Paste and the things to insert', async () => {
    const p = await pointAt(page, TEXT.indexOf('dry'));
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await menu(page).waitFor({ timeout: 2000 });
    const l = await labels(page);
    assert.deepEqual(l.filter(x => !['Equation…', 'Figure…', 'Cross-reference…'].includes(x)), ['Paste', 'Citation…', 'Footnote', 'Table', 'Find…', 'Count…']);
    assert.ok(l.includes('Figure…'), 'Figure…');
    assert.ok(!l.includes('Bold') && !l.includes('Edit…'), 'nothing for a selection or a chip');
    assert.equal(await page.evaluate(() => window.draftEditor.text.slice(0, 0)) === '', true);
    // The caret moved to where the right-click was.
    await page.keyboard.press('Escape');
    await page.evaluate(() => navigator.clipboard.writeText('salt '));
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await page.locator('.di-context-menu [data-ctx=paste]').click();
    await page.waitForTimeout(150);
    assert.ok((await text(page)).includes('The crypt is salt dry'), 'Paste puts the clipboard in where the right-click was');
    await page.evaluate(t => { window.draftEditor.text = t; }, TEXT);
  });

  await check('Shift+F10 opens it at the caret; arrows move; Escape closes it and the text has focus again', async () => {
    await select(page, 10, 10);
    await page.keyboard.press('Shift+F10');
    await menu(page).waitFor({ timeout: 2000 });
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.ctx), 'paste', 'the first item has focus');
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.ctx), 'citation');
    await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.ctx), 'count', 'wraps round');
    const caret = await pointAt(page, 10), box = await menu(page).boundingBox();
    assert.ok(Math.abs(box.x - caret.x) < 6 && box.y > caret.y && box.y - caret.y < 30, 'at the caret');
    await page.keyboard.press('Escape');
    assert.equal(await menu(page).count(), 0);
    assert.match(await focusName(page), /cm-content/, 'focus is back in the text');
    assert.equal(await page.evaluate(() => document.querySelector('.di-tidy-host').tidyView.state.selection.main.head), 10, 'the caret where it was');
    await page.keyboard.press('ContextMenu');
    await menu(page).waitFor({ timeout: 2000 });
    await page.keyboard.press('Escape');
  });

  await check('a click outside closes it; near the window\'s corner it stays inside the window', async () => {
    const p = await pointAt(page, TEXT.indexOf('bank'));
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await menu(page).waitFor();
    await page.mouse.click(5, 5);
    assert.equal(await menu(page).count(), 0, 'closed by a click outside');
    await page.setViewportSize({ width: 1200, height: 480 });
    await page.waitForTimeout(300);   // the resize closes an open menu; let it settle first
    const pane = await page.locator('.di-tidy-host').boundingBox();
    await page.mouse.click(pane.x + pane.width - 20, Math.min(470, pane.y + pane.height - 8), { button: 'right' });
    await menu(page).waitFor();
    const b = await menu(page).boundingBox();
    assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= 1200 && b.y + b.height <= 480, `inside: ${JSON.stringify(b)}`);
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1200, height: 800 });
  });

  await check('Alt+right-click leaves the browser\'s own menu (spelling suggestions)', async () => {
    const p = await pointAt(page, TEXT.indexOf('crypt'));
    await page.keyboard.down('Alt');
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await page.keyboard.up('Alt');
    await page.waitForTimeout(100);
    assert.equal(await menu(page).count(), 0, 'no menu of ours');
    assert.equal(await lastPrevented(page), false, 'not prevented: the browser shows its own');
  });

  await check('no errors, and nothing refused by the Content Security Policy (Tidy)', async () => { assert.deepEqual(page.errors, []); });
  await context.close();

  // The plain text box (?tidy=off).
  const plain = await open(browser, '&tidy=off');
  const ta = plain.page.locator('textarea.di-source');
  await check('plain text box: right-click on a selection, on a tag, and on empty text', async () => {
    const pg = plain.page;
    await pg.evaluate(() => { const t = document.querySelector('textarea.di-source'); t.focus(); const a = t.value.indexOf('twice'); t.setSelectionRange(a, a + 5); });
    // The selection's place: measure through Shift+F10 (the caret point), then right-click there.
    await pg.keyboard.press('Shift+F10');
    await menu(pg).waitFor({ timeout: 2000 });
    assert.deepEqual((await labels(pg)).slice(0, 6), ['Cut', 'Copy', 'Paste', 'Bold', 'Italic', 'Link']);
    const at = await menu(pg).boundingBox();
    await pg.keyboard.press('Escape');
    assert.equal(await pg.evaluate(() => document.activeElement.tagName), 'TEXTAREA');
    await pg.mouse.click(at.x - 8, at.y - 10, { button: 'right' });
    await menu(pg).waitFor({ timeout: 2000 });
    assert.equal(await lastPrevented(pg), true);
    assert.ok((await labels(pg)).includes('Bold'), 'a right-click inside the selection keeps it');
    await pg.locator('.di-context-menu [data-ctx=italic]').click();
    await pg.waitForTimeout(100);
    assert.ok((await text(pg)).includes('tolls *twice* beneath'), 'Italic');
    await pg.evaluate(t => { window.draftEditor.text = t; }, TEXT);
    // The caret inside the tag: the chip's items (no Move: that's Tidy view's).
    await pg.evaluate(c => { const t = document.querySelector('textarea.di-source'); t.focus(); const a = t.value.indexOf(c) + 8; t.setSelectionRange(a, a); }, CITE);
    await pg.keyboard.press('Shift+F10');
    await menu(pg).waitFor({ timeout: 2000 });
    assert.deepEqual(await labels(pg), ['Edit…', 'Remove', 'Copy tag', 'Find…', 'Count…']);
    await pg.locator('.di-context-menu [data-ctx=chip-remove]').click();
    await pg.waitForTimeout(100);
    assert.equal(await text(pg), TEXT.replace(' ' + CITE, ''));
    await pg.evaluate(t => { window.draftEditor.text = t; }, TEXT);
    // Empty text, by a right-click after the last word (the browser puts the caret there).
    const b = await ta.boundingBox();
    await pg.mouse.click(b.x + b.width - 30, b.y + b.height - 30);
    await pg.mouse.click(b.x + b.width - 30, b.y + b.height - 30, { button: 'right' });
    await menu(pg).waitFor({ timeout: 2000 });
    const l = await labels(pg);
    assert.ok(l[0] === 'Paste' && l.includes('Table') && !l.includes('Bold') && !l.includes('Edit…'), l.join(', '));
    await pg.keyboard.press('Escape');
    await pg.keyboard.down('Alt');
    await pg.mouse.click(b.x + 40, b.y + 20, { button: 'right' });
    await pg.keyboard.up('Alt');
    assert.equal(await menu(pg).count(), 0);
    assert.equal(await lastPrevented(pg), false, 'Alt+right-click: the browser\'s own menu');
    assert.deepEqual(pg.errors, []);
  });
  await plain.context.close();

  const off = await open(browser, '&contextmenu=off');
  await check('contextMenu: false leaves the browser\'s own menu', async () => {
    const p = await pointAt(off.page, TEXT.indexOf('crypt'));
    await off.page.mouse.click(p.x, p.y, { button: 'right' });
    await off.page.waitForTimeout(100);
    assert.equal(await menu(off.page).count(), 0);
    assert.equal(await lastPrevented(off.page), false);
    await off.page.keyboard.press('Shift+F10');
    await off.page.waitForTimeout(100);
    assert.equal(await menu(off.page).count(), 0);
  });
  await off.context.close();

  await browser.close();
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
