// A browser check of the text's context menu, in headless Chromium (not part of `npm test`, which runs on Node alone).
// Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8849 &
//   node test/browser/context-menu.check.cjs       (DRAFT_URL=… for another address; SHOT=file.png for a screenshot)
// It needs Playwright (require('playwright')) with its Chromium (ENGINE=webkit for WebKit). Under the demo's strict Content Security Policy, in
// Tidy view and in the plain text box: right-click on a selection, on a chip, and on empty text (each its own items);
// Shift+F10 at the caret; arrow keys and Escape (focus back in the text); a click outside closing it; the menu kept
// inside the window; Alt+right-click and `contextMenu: false` leaving the browser's own menu. Format ▸ and Insert ▸
// (the menubar's submenus): on a ## heading, Heading 2 checked and changed to Heading 3; a submenu opened and closed by
// the keyboard (Right, Left; Insert ▸ Break ▸); words selected in a heading still get Bold. A footnote's chips: Go to
// note and back, Copy tag, Move, and Remove for a reference; no Remove or Move for a note's fixed marker.
// Stop wrapping in Insert ▸ Break ▸, and Stop wrapping here at the top just after a floated figure (and only there).
// SHOT2=file.png saves the menu on a heading with Format ▸ open.
// The demo's ?sample=access as it comes, in the Public and the Reviewer copy (the Access bar): every chip ({access …} passages'
// included) and text inside a passage right-clicked at the pane's bottom edge keeps its menu open; the plain text box too.
const playwright = require('playwright');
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
  if ((process.env.ENGINE || 'chromium') === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(BASE).origin });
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
// The labels of a menu's own items (the top's, or a submenu's), a submenu's with ' ▸'.
const labels = (page, sel = '.di-context-menu') => page.$eval(sel, m => [...m.querySelectorAll(':scope > [role^=menuitem], :scope > .di-subwrap > [role^=menuitem]')]
  .map(b => b.querySelector('span:not(.di-mi-icon):not(.di-key)').textContent + (b.getAttribute('aria-haspopup') ? ' ▸' : '')));
const subLabels = (page, id) => labels(page, `.di-context-menu [data-ctx-sub=${id}] + .di-submenu`);
const active = page => page.evaluate(() => document.activeElement?.dataset.ctx || (document.activeElement?.dataset.ctxSub && document.activeElement.dataset.ctxSub + ' ▸') || null);
const lastPrevented = page => page.evaluate(() => window.__ctx[window.__ctx.length - 1]);
// Tidy view: the screen point of a text offset, from CodeMirror; and selecting a stretch.
const pointAt = (page, at) => page.evaluate(n => {
  const v = document.querySelector('.di-tidy-host').tidyView, c = v.coordsAtPos(n);
  return { x: c.left + 1, y: (c.top + c.bottom) / 2 };
}, at);
const select = (page, a, z) => page.evaluate(([a, z]) => { const v = document.querySelector('.di-tidy-host').tidyView; v.focus(); v.dispatch({ selection: { anchor: a, head: z } }); }, [a, z]);
const focusName = page => page.evaluate(() => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a ? (a.className || a.tagName) + '|' + (a.getAttribute('role') || '') : ''; });

(async () => {
  const browser = await playwright[process.env.ENGINE || 'chromium'].launch();
  const { page, context } = await open(browser, '', { look: 'inator' });

  await check('Tidy: right-click on a selection: clipboard, formatting, and inserting, then Count…', async () => {
    const a = TEXT.indexOf('twice'), z = a + 'twice'.length;
    await select(page, a, z);
    const p = await pointAt(page, a + 2);
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await menu(page).waitFor({ timeout: 2000 });
    assert.equal(await lastPrevented(page), true, 'the editor took the right-click');
    assert.deepEqual(await labels(page), ['Cut', 'Copy', 'Paste', 'Bold', 'Italic', 'Link', 'Format ▸', 'Insert ▸', 'Comment…', 'Find…', 'Count…']);
    // In the Format and Insert menus' order and groups (commands.js, LAYOUT).
    assert.deepEqual(await subLabels(page, 'format'), ['Heading 1', 'Heading 2', 'Heading 3', 'Normal text', 'Underline', 'Strikethrough', 'Superscript', 'Subscript', 'Code', 'Bulleted list', 'Numbered list', 'Quote', 'Align ▸']);
    assert.deepEqual(await subLabels(page, 'insert'), ['Equation…', 'Figure…', 'Table', 'Footnote', 'Citation…', 'Cross-reference…', 'Break ▸', 'Space…', 'Line break…', 'Special character ▸', 'Box…']);
    assert.equal(await page.locator('.di-context-menu [data-ctx-sub=format]').getAttribute('aria-haspopup'), 'menu');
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

  await check('Tidy: a footnote\'s chips: Go to note, Copy tag, Move; the note\'s fixed marker has no Remove or Move', async () => {
    const FN = 'The bell tolls twice[^1] beneath the water.\n\n[^1]: Twice, by the old count.\n';
    await page.evaluate(t => { window.draftEditor.text = t; }, FN);
    await page.waitForTimeout(150);
    const ref = page.locator('.di-tidy-host >> .di-tidy-footnote').first();
    await ref.click({ button: 'right' });
    await menu(page).waitFor({ timeout: 2000 });
    assert.deepEqual(await labels(page), ['Go to note', 'Remove', 'Copy tag', 'Move', 'Find…', 'Count…']);
    assert.equal(await menu(page).getAttribute('aria-label'), 'Actions for the footnote');
    await page.locator('.di-context-menu [data-ctx=chip-copy]').click();
    await page.waitForTimeout(150);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '[^1]', 'Copy tag');
    await ref.click({ button: 'right' });
    await page.locator('.di-context-menu [data-ctx=chip-move]').click();
    await page.waitForTimeout(150);
    assert.match(await page.locator('.di-tidy-host >> .di-tidy-note').textContent(), /Alt\+Shift\+Left or Right/);
    await ref.click({ button: 'right' });
    await page.locator('.di-context-menu [data-ctx=chip-edit]').click();
    await page.waitForTimeout(150);
    const caret = await page.evaluate(() => document.querySelector('.di-tidy-host').tidyView.state.selection.main.head);
    assert.equal(caret, FN.indexOf('Twice,'), 'Go to note puts the cursor at the note\'s text');
    const def = page.locator('.di-tidy-host >> .di-tidy-footnote-def').first();
    await def.click({ button: 'right' });
    await menu(page).waitFor({ timeout: 2000 });
    assert.deepEqual(await labels(page), ['Go to where it’s used', 'Copy tag', 'Find…', 'Count…']);
    await page.locator('.di-context-menu [data-ctx=chip-edit]').click();
    await page.waitForTimeout(150);
    assert.equal(await page.evaluate(() => document.querySelector('.di-tidy-host').tidyView.state.selection.main.head), FN.indexOf('[^1]') + 4, 'back to where it\'s used');
    await ref.click({ button: 'right' });
    await page.locator('.di-context-menu [data-ctx=chip-remove]').click();
    await page.waitForTimeout(100);
    assert.equal(await text(page), FN.replace('[^1]', ''), 'Remove takes only the reference, hugging no space');
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(100);
    assert.equal(await text(page), FN, 'one Undo puts it back');
    await page.evaluate(t => { window.draftEditor.text = t; }, TEXT);
    await page.waitForTimeout(100);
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

  await check('Tidy: right-click on empty text: Paste, then Insert ▸, then Format ▸', async () => {
    const p = await pointAt(page, TEXT.indexOf('dry'));
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await menu(page).waitFor({ timeout: 2000 });
    const l = await labels(page);
    assert.deepEqual(l, ['Paste', 'Insert ▸', 'Format ▸', 'Find…', 'Count…']);
    assert.deepEqual(await subLabels(page, 'format'), ['Heading 1', 'Heading 2', 'Heading 3', 'Normal text', 'Bulleted list', 'Numbered list', 'Quote', 'Align ▸'], 'nothing for a selection');
    const ins = await subLabels(page, 'insert');
    assert.ok(['Citation…', 'Footnote', 'Figure…', 'Box…', 'Table', 'Break ▸'].every(x => ins.includes(x)), ins.join(', '));
    // A pointer over Insert ▸ opens it, as in the menubar.
    await page.locator('.di-context-menu [data-ctx-sub=insert]').hover();
    assert.equal(await page.locator('.di-context-menu [data-ctx-sub=insert]').getAttribute('aria-expanded'), 'true');
    assert.ok(await page.locator('.di-context-menu [data-ctx=table]').isVisible());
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
    assert.equal(await active(page), 'insert ▸');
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

  const HEAD = 'Intro words here.\n\n## The drowned bell\n\nThe bell tolls twice.\n';
  await check('Tidy: on a ## heading, Format ▸ has Heading 2 checked; Heading 3 changes it', async () => {
    await page.evaluate(t => { window.draftEditor.text = t; }, HEAD);
    await page.waitForTimeout(100);
    const p = await pointAt(page, HEAD.indexOf('drowned') + 2);
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await menu(page).waitFor({ timeout: 2000 });
    assert.deepEqual(await labels(page), ['Paste', 'Insert ▸', 'Format ▸', 'Find…', 'Count…']);
    const fmt = page.locator('.di-context-menu [data-ctx-sub=format]');
    assert.equal(await fmt.getAttribute('aria-expanded'), 'false');
    await fmt.click();
    assert.equal(await fmt.getAttribute('aria-expanded'), 'true');
    assert.deepEqual(await subLabels(page, 'format'), ['Heading 1', 'Heading 2', 'Heading 3', 'Normal text', 'Quote', 'Align ▸'], 'no lists on a heading');
    const h2 = page.locator('.di-context-menu [data-ctx=h2]');
    assert.equal(await h2.getAttribute('role'), 'menuitemradio');
    assert.equal(await h2.getAttribute('aria-checked'), 'true', 'Heading 2 ✓');
    assert.equal(await page.locator('.di-context-menu [data-ctx=h3]').getAttribute('aria-checked'), 'false');
    assert.ok(!(await subLabels(page, 'insert')).includes('Table'), 'no table inside a heading');
    if (process.env.SHOT2) {
      await page.waitForTimeout(100);
      const a = await menu(page).boundingBox(), b = await page.locator('.di-context-menu [data-ctx-sub=format] + .di-submenu').boundingBox();
      const x0 = Math.max(0, Math.min(a.x, b.x) - 200), y0 = Math.max(0, Math.min(a.y, b.y) - 70);
      await page.screenshot({ path: process.env.SHOT2, clip: { x: x0, y: y0, width: Math.min(1200 - x0, Math.max(a.x + a.width, b.x + b.width) - x0 + 30), height: Math.min(800 - y0, Math.max(a.y + a.height, b.y + b.height) - y0 + 30) } });
    }
    await page.locator('.di-context-menu [data-ctx=h3]').click();
    await page.waitForTimeout(100);
    assert.equal(await menu(page).count(), 0);
    assert.equal(await text(page), HEAD.replace('## The', '### The'), 'Heading 3: ###, the words untouched');
    await page.mouse.click(p.x + 8, p.y, { button: 'right' });
    await page.locator('.di-context-menu [data-ctx-sub=format]').click();
    assert.equal(await page.locator('.di-context-menu [data-ctx=h3]').getAttribute('aria-checked'), 'true', 'now Heading 3 ✓');
    await page.locator('.di-context-menu [data-ctx=normal]').click();
    await page.waitForTimeout(100);
    assert.equal(await text(page), HEAD.replace('## The', 'The'), 'Normal text takes the marks off');
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(100);
    assert.equal(await text(page), HEAD.replace('## The', '### The'), 'one Undo each');
  });

  await check('a submenu by keyboard: Right opens it (focus on the checked item), Left closes it; Insert ▸ Break ▸', async () => {
    await page.evaluate(t => { window.draftEditor.text = t; }, HEAD);
    await page.waitForTimeout(100);
    const at = HEAD.indexOf('drowned');
    await select(page, at, at);
    await page.keyboard.press('Shift+F10');
    await menu(page).waitFor({ timeout: 2000 });
    assert.equal(await active(page), 'paste');
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
    assert.equal(await active(page), 'format ▸');
    const fmt = page.locator('.di-context-menu [data-ctx-sub=format]');
    await page.keyboard.press('ArrowRight');
    assert.equal(await fmt.getAttribute('aria-expanded'), 'true');
    assert.equal(await active(page), 'h2', 'focus on Heading 2, the checked one');
    await page.keyboard.press('ArrowDown');
    assert.equal(await active(page), 'h3');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await fmt.getAttribute('aria-expanded'), 'false', 'Left closes it');
    assert.equal(await active(page), 'format ▸', 'and goes back to its item');
    assert.equal(await menu(page).count(), 1, 'the menu stays open');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowRight');
    assert.equal(await active(page), 'equation', 'Insert ▸ starts with the numbered things, as the Insert menu does');
    await page.keyboard.press('ArrowRight');
    assert.equal(await active(page), 'equation', 'Right on an item that is no submenu does nothing');
    await page.keyboard.press('Escape');
    assert.equal(await active(page), 'insert ▸', 'Escape in a submenu goes back one level');
    // Back in, then a submenu inside a submenu: on a plain line, Insert ▸ ends with Break ▸, Space…, Line break…,
    // Special character ▸, and Box….
    await page.keyboard.press('Escape');
    assert.equal(await menu(page).count(), 0, 'Escape at the top closes the menu');
    const plainAt = HEAD.indexOf('tolls');
    await select(page, plainAt, plainAt);
    await page.keyboard.press('Shift+F10');
    await menu(page).waitFor({ timeout: 2000 });
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('End'); await page.keyboard.press('ArrowUp');
    assert.equal(await active(page), 'special ▸');
    await page.keyboard.press('ArrowUp');
    assert.equal(await active(page), 'line-break');
    await page.keyboard.press('ArrowUp');
    assert.equal(await active(page), 'space');
    await page.keyboard.press('ArrowUp');
    assert.equal(await active(page), 'break ▸');
    await page.keyboard.press('ArrowRight');
    assert.equal(await active(page), 'break-page');
    assert.equal(await page.locator('.di-context-menu [data-ctx-sub=insert]').getAttribute('aria-expanded'), 'true', 'Insert ▸ stays open around it');
    await page.keyboard.press('Enter');
    await menu(page).waitFor({ state: 'detached', timeout: 2000 });
    assert.ok((await text(page)).includes('{break page}'), 'Enter on Page break inserts one');
    await page.evaluate(t => { window.draftEditor.text = t; }, HEAD);
  });

  await check('words selected in a heading: Bold, Italic, and Link at the top; Format ▸ still knows the heading', async () => {
    await page.evaluate(t => { window.draftEditor.text = t; }, HEAD);
    await page.waitForTimeout(100);
    const a = HEAD.indexOf('drowned'), z = a + 'drowned'.length;
    await select(page, a, z);
    const p = await pointAt(page, a + 2);
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await menu(page).waitFor({ timeout: 2000 });
    assert.deepEqual(await labels(page), ['Cut', 'Copy', 'Paste', 'Bold', 'Italic', 'Link', 'Format ▸', 'Insert ▸', 'Comment…', 'Find…', 'Count…']);
    assert.deepEqual(await subLabels(page, 'format'), ['Heading 1', 'Heading 2', 'Heading 3', 'Normal text', 'Underline', 'Strikethrough', 'Superscript', 'Subscript', 'Code', 'Quote', 'Align ▸']);
    assert.equal(await page.locator('.di-context-menu [data-ctx=h2]').getAttribute('aria-checked'), 'true');
    await page.locator('.di-context-menu [data-ctx=italic]').click();
    await page.waitForTimeout(100);
    assert.equal(await text(page), HEAD.replace('drowned', '*drowned*'), 'Italic inside the heading');
    await page.evaluate(t => { window.draftEditor.text = t; }, TEXT);
    await page.waitForTimeout(100);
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
    assert.ok(l[0] === 'Paste' && l.includes('Insert ▸') && !l.includes('Bold') && !l.includes('Edit…'), l.join(', '));
    assert.ok((await subLabels(pg, 'insert')).includes('Table'));
    await pg.keyboard.press('Escape');
    await pg.keyboard.down('Alt');
    await pg.mouse.click(b.x + 40, b.y + 20, { button: 'right' });
    await pg.keyboard.up('Alt');
    assert.equal(await menu(pg).count(), 0);
    assert.equal(await lastPrevented(pg), false, 'Alt+right-click: the browser\'s own menu');
    assert.deepEqual(pg.errors, []);
  });
  await plain.context.close();

  // Stop wrapping (Randal, 26 Dec 2026: hard to find): in Insert ▸ Break ▸ with the other breaks, and at the top as
  // "Stop wrapping here" only just after a floated figure or box.
  const FIG = '{figure /uploads/red-mask.png | alt:"A mask" | caption:"A mask" | align:right | width:third | wrap:yes}';
  const FLOAT = `${FIG}\n\nBeside the figure, a few words.\n\nStill beside it.\n`;
  for (const query of ['', '&tidy=off']) {
    const where = query ? 'Plain' : 'Tidy';
    const w = await open(browser, query);
    await check(`${where}: Stop wrapping in Insert ▸ Break ▸, and Stop wrapping here just after a floated figure`, async () => {
      const pg = w.page;
      await pg.evaluate(t => { window.draftEditor.text = t; }, FLOAT);
      await pg.waitForTimeout(200);
      // At a caret just after the figure (the start of the paragraph after it), from the keyboard (Shift+F10).
      const caret = async at => { await pg.evaluate(n => { window.draftEditor.focus(); }, at);
        await pg.evaluate(n => { const h = document.querySelector('.di-tidy-host'); if (h?.tidyView) h.tidyView.dispatch({ selection: { anchor: n } }); else document.querySelector('.di-source').setSelectionRange(n, n); }, at); };
      await caret(FLOAT.indexOf('Beside'));
      await pg.keyboard.press('Shift+F10');
      await menu(pg).waitFor({ timeout: 2000 });
      const top = await labels(pg);
      assert.ok(top.includes('Stop wrapping here'), top.join(', '));
      assert.ok(top.indexOf('Stop wrapping here') < top.indexOf('Insert ▸'), 'beside Insert ▸');
      assert.deepEqual(await subLabels(pg, 'break'), ['Page break', 'Column break', 'Section break', 'Stop wrapping']);
      await pg.locator('.di-context-menu [data-ctx=wrap-here]').click();
      await pg.waitForTimeout(150);
      assert.equal(await text(pg), FLOAT.replace('\n\nBeside', '\n\n{break wrap}\n\nBeside'), 'the break went in after the figure');
      // There now, it isn't offered again; nor inside a paragraph, which still has it in Insert ▸ Break ▸.
      await caret((await text(pg)).indexOf('Beside'));
      await pg.keyboard.press('Shift+F10');
      await menu(pg).waitFor({ timeout: 2000 });
      assert.ok(!(await labels(pg)).includes('Stop wrapping here'), 'not with a {break wrap} already next');
      await pg.keyboard.press('Escape');
      await caret((await text(pg)).indexOf('few'));
      await pg.keyboard.press('Shift+F10');
      await menu(pg).waitFor({ timeout: 2000 });
      assert.ok(!(await labels(pg)).includes('Stop wrapping here'), 'not inside a paragraph');
      assert.ok((await subLabels(pg, 'break')).includes('Stop wrapping'));
      await pg.keyboard.press('Escape');
      assert.deepEqual(pg.errors, []);
    });
    await w.context.close();
  }

  // The demo's ?sample=access as it comes ({access …} passages, a comment), in the Public and the Reviewer copy
  // (the Access bar): every chip right-clicked in the middle of the pane and at its bottom edge, where the caret put
  // on the chip used to scroll the text and so close the menu at once (#134: Randal's "the context menu is not
  // working"); text near the bottom edge too; and the plain text box inside a passage.
  const anon = await (async () => {
    const context = await browser.newContext({ viewport: { width: 1200, height: 800 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) errors.push(m.text()); });
    page.errors = errors;
    return { page, context };
  })();
  const sampleAt = async (page, query) => {
    await page.goto(BASE + '?versions=off&sample=access' + query, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.draftEditor);
    await page.evaluate(() => window.draftEditor.ready);
    await page.waitForTimeout(200);
  };
  // Scroll the pane so an element's bottom is 3px above the pane's (or its top at the middle).
  const placeIn = (page, sel, i, where) => page.evaluate(([sel, i, where]) => {
    const sc = document.querySelector('.di-tidy-host').shadowRoot.querySelector('.cm-scroller'), c = sc.querySelectorAll(sel)[i];
    const r = c.getBoundingClientRect(), s = sc.getBoundingClientRect();
    sc.scrollTop += where === 'bottom' ? r.bottom - (s.bottom - 3) : r.top - (s.top + s.height / 2);
    const n = c.getBoundingClientRect();
    return { x: n.left + Math.min(10, n.width / 2), y: n.top + n.height / 2, bottom: n.bottom, paneBottom: s.bottom };
  }, [sel, i, where]);
  for (const copy of ['public', 'reviewers']) {
    await check(`?sample=access, ${copy === 'public' ? 'Public' : 'Reviewer'} copy (Tidy): each chip, an {access …} passage's included, has its menu, in the middle and at the bottom edge`, async () => {
      const { page } = anon;
      await sampleAt(page, '');
      if (copy === 'reviewers') {
        // The preview control: its button opens the panel with one select per condition.
        await page.locator('.di-access-bar button.di-access-toggle').click();
        await page.locator('.di-access-panel select[data-condition="audience"]').selectOption('reviewer');
        await page.keyboard.press('Escape');
        assert.deepEqual(await page.evaluate(() => window.draftEditor.access), { audience: 'reviewer', medium: 'web' });
      }
      const n = await page.locator('.di-tidy-host .di-tidy-chip').count();
      assert.ok(await page.locator('.di-tidy-host .di-tidy-access').count() >= 3, 'the sample\'s passages are chips');
      for (let i = 0; i < n; i++) {
        for (const where of ['middle', 'bottom']) {
          const p = await placeIn(page, '.di-tidy-chip', i, where);
          await page.waitForTimeout(150);   // the pane's own scroll event, before the right-click
          const access = await page.locator('.di-tidy-host .di-tidy-chip').nth(i).evaluate(c => c.classList.contains('di-tidy-access'));
          await page.mouse.click(p.x, p.y, { button: 'right' });
          await page.waitForTimeout(250);
          assert.equal(await menu(page).count(), 1, `chip ${i} (${access ? 'access' : 'other'}), ${where}: the menu stays open`);
          if (access) {
            assert.equal(await menu(page).getAttribute('aria-label'), 'Actions for the access');
            assert.ok((await labels(page)).includes('Edit…'), 'Edit… on a passage chip');
          }
          await page.keyboard.press('Escape');
          assert.equal(await menu(page).count(), 0);
        }
      }
      // Edit… on the passage's first chip opens the Access dialog.
      const p = await placeIn(page, '.di-tidy-access', 0, 'bottom');
      await page.waitForTimeout(150);   // the pane's own scroll event, before the right-click
      await page.mouse.click(p.x, p.y, { button: 'right' });
      await menu(page).waitFor({ timeout: 2000 });
      await page.keyboard.press('ArrowDown');
      assert.equal(await active(page), 'chip-edit');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => document.querySelector('dialog[open] h2')?.textContent), 'Access passage');
      await page.keyboard.press('Escape');
      // Text inside the block passage, at the bottom edge: the caret goes there, and the menu stays.
      const line = await page.evaluate(() => [...document.querySelector('.di-tidy-host').shadowRoot.querySelectorAll('.cm-line')].findIndex(l => l.textContent.startsWith('We thank')));
      const t = await placeIn(page, '.cm-line', line, 'bottom');
      await page.waitForTimeout(150);
      await page.mouse.click(t.x + 30, t.y, { button: 'right' });
      await page.waitForTimeout(250);
      assert.equal(await menu(page).count(), 1, 'inside a passage, at the bottom edge');
      assert.ok((await labels(page)).includes('Insert ▸'));
      await page.keyboard.press('Escape');
    });
  }
  await check('?sample=access, plain text box, Reviewer copy: right-click inside a passage', async () => {
    const { page } = anon;
    await sampleAt(page, '&tidy=off');
    await page.evaluate(() => { window.draftEditor.access = { audience: 'reviewer' }; });
    await page.waitForTimeout(150);
    const ta = page.locator('textarea.di-source');
    // On the passage's syntax, the passage's menu; in its wording, which is text (#203), the text's.
    const v = await ta.inputValue(), at = v.indexOf('An earlier study');
    for (const [where, want] of [[v.lastIndexOf('{access', at) + 3, 'Actions for the access'], [at + 3, 'Actions for the text']]) {
      await ta.evaluate((t, at) => { t.focus(); t.setSelectionRange(at, at); }, where);
      await page.waitForTimeout(150);   // the text box's scroll to the caret, before the menu
      await page.keyboard.press('Shift+F10');
      await menu(page).waitFor({ timeout: 2000 });
      assert.equal(await menu(page).getAttribute('aria-label'), want);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(100);
    }
    await page.waitForTimeout(150);
    const bb = await ta.boundingBox();
    await page.mouse.click(bb.x + 40, Math.min(bb.y + bb.height, page.viewportSize().height) - 30, { button: 'right' });
    await page.waitForTimeout(200);
    assert.equal(await menu(page).count(), 1);
    await page.keyboard.press('Escape');
  });
  await check('?sample=access: no errors, and nothing refused by the Content Security Policy', async () => { assert.deepEqual(anon.page.errors, []); });
  await anon.context.close();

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
