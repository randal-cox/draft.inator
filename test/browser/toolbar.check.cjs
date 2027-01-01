// A browser check of the toolbar and the menus drawn from one layout (commands.js), in headless Chromium (not part of
// `npm test`, which runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8874 &
//   node test/browser/toolbar.check.cjs       (DRAFT_URL=… for another address; SHOTS=<folder> to keep screenshots)
// It needs Playwright (require('playwright')) with its Chromium. It checks:
//   - the menubar reads File, Edit, View, Format, Insert, Tools;
//   - the Format and Insert menus, as drawn, have the rows' order and groups for the commands both have (the guard
//     test, test/commands.test.js, checks the layout; this checks the page);
//   - the View menu, as drawn, agrees with the view row (each menu button standing for its submenu), every View
//     command that can be a button is one (a name, a tooltip, an icon; toggles pressed or not), and Customize… edits
//     the view row (a layout kept before it existed shows its defaults; Restore defaults);
//   - at 1280, 900, 600, and 400 px the rows (the view row too) wrap only at their dividers: no group split across lines (unless the group
//     alone is wider than a line), no divider at the start of a line, every button inside the window, and Box in view;
//   - View → Customize toolbar…: the checkbox focus ring only from the keyboard, round the whole line; a row per
//     disclosure, in the order drawn (the first, View, open) with its summary; no Move up / Move down on a button's
//     line (only on whole rows); a button hidden and one added; Box
//     dragged by its grip with the pointer (a drop line shown) and one moved with the keyboard (Space, arrows, Space;
//     Escape puts back); a divider added, dragged, one removed by its × and one by dragging it out; kept after a
//     reload, drawn with the writer's dividers; then Restore defaults;
//   - Space and Line break reach the insert row whatever toolbar a person had: (a) a fresh profile, nothing saved; (b) a
//     toolbar saved on main, before Space and Line break existed (rows only, in localStorage); (b2) one saved by this
//     change's first, unreleased form (with `known`, Line break only in Customize then); (c) a writer who took Space
//     out in Customize…: Line break shows, Space stays out, after a reload too;
//   - the rows drawn in the menubar's order (View, Format, Insert); Customize toolbar… at the View menu's top level, the
//     view row's last button, and in the palette; whole rows reordered in Customize toolbar by Move up and Move down,
//     a row's grip from the keyboard, and a drag of a row's header, kept after a reload, nothing kept when back to the
//     default, and a saved order from before a row existed gets that row where the default has it.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

const BASE = process.env.DRAFT_URL || 'http://localhost:8874/demo/editor/';
const SHOTS = process.env.SHOTS || null;
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 5).join('\n     ')); }
}
async function open(context, width = 1280) {
  const page = await context.newPage();
  await page.setViewportSize({ width, height: 800 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  page.errors = errors;
  return page;
}
const menu = (page, name) => page.locator('.di-menubar > .di-view > .di-menu-button', { hasText: name });

// The rows as drawn (format, insert, view, whatever order they're drawn in): each group's buttons, its lines, and
// whether its divider shows.
const measure = page => page.evaluate(() => ['format', 'insert', 'view'].map(r => document.querySelector(`.di-row[data-row=${r}]`)).filter(Boolean).map(frame => {
  const fr = frame.getBoundingClientRect();
  return [...frame.querySelectorAll('.di-group')].filter(g => getComputedStyle(g).display !== 'none').map(g => {
    const buttons = [...g.querySelectorAll('button[data-cmd]')].filter(b => !b.hidden);
    const tops = [...new Set(buttons.map(b => Math.round(b.getBoundingClientRect().top)))];
    const gr = g.getBoundingClientRect();
    const before = getComputedStyle(g, '::before');
    const dividerX = gr.left + parseFloat(before.left);
    // Its width on one line, and the room a line of the row has: a group wider than a whole line is the one case
    // that may wrap inside itself (four labeled buttons at 400 px), rather than be cut off.
    const gap = parseFloat(getComputedStyle(g).columnGap) || 0;
    const natural = buttons.reduce((w, b) => w + b.getBoundingClientRect().width, 0) + gap * (buttons.length - 1);
    const room = fr.width - parseFloat(getComputedStyle(frame).paddingRight) - parseFloat(getComputedStyle(g.parentElement).paddingLeft) - 1;
    return { group: g.dataset.group, cmds: buttons.map(b => b.dataset.cmd), top: Math.round(gr.top), tops, fits: natural <= room,
      dividerShown: dividerX >= fr.left, inside: buttons.every(b => { const r = b.getBoundingClientRect(); return r.left >= fr.left - 1 && r.right <= fr.right + 1 && r.right <= innerWidth; }) };
  });
}));
// A menu as drawn: its items' commands in groups (submenus' items in their place).
const menuGroups = (page, name) => page.evaluate(name => {
  const panel = [...document.querySelectorAll('.di-menubar > .di-view')].find(v => v.querySelector('.di-menu-button').textContent === name).querySelector('.di-menu');
  const groups = [[]];
  for (const x of panel.children) {
    if (x.getAttribute('role') === 'separator') { if (!x.hidden) groups.push([]); continue; }
    for (const b of x.matches('[data-cmd]') ? [x] : x.querySelectorAll('.di-submenu [data-cmd]')) if (!b.hidden) groups[groups.length - 1].push(b.dataset.cmd);
  }
  return groups.filter(g => g.length);
}, name);

(async () => {
  const { compareSurfaces } = await import(path.join(__dirname, '../../src/editor/commands.js'));
  const browser = await chromium.launch();
  const context = await browser.newContext();

  await check('the menubar: File, Edit, View, Format, Insert, Tools', async () => {
    const page = await open(context);
    assert.deepEqual(await page.locator('.di-menubar .di-menu-button').allInnerTexts(), ['File', 'Edit', 'View', 'Format', 'Insert', 'Tools']);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  await check('the Format and Insert menus, as drawn, have the rows\' order and groups', async () => {
    const page = await open(context);
    const rows = await measure(page);
    for (const [k, name] of [[0, 'Format'], [1, 'Insert']]) {
      const row = rows[k].map(g => ({ group: g.group, items: g.cmds.map(id => ({ id })) }));
      const drawn = (await menuGroups(page, name)).map(ids => ({ items: ids.map(id => ({ id })) }));
      assert.deepEqual(compareSurfaces(drawn, row), [], name);
    }
    const ids = rows.flat().flatMap(g => g.cmds);
    assert.ok(ids.includes('box'), 'Box is a button');
    assert.deepEqual(rows[0].map(g => g.group), ['headings', 'emphasis', 'code', 'blocks']);
    await page.close();
  });

  // The view row is the View menu's commands as buttons (Randal, 27 Dec 2026), so the menu as drawn and the row agree:
  // a menu button stands for its menu's items (Zoom for Zoom ▸, Arrangement for Arrangement ▸), Pages for Layout ▸.
  await check('the View menu, as drawn, has the view row\'s order and groups; every button-able View command is a button', async () => {
    const page = await open(context);
    await page.evaluate(() => { localStorage.removeItem('draft-inator:toolbar'); });
    await page.reload({ waitUntil: 'networkidle' }); await page.evaluate(() => window.draftEditor.ready);
    const rows = await measure(page);
    assert.equal(rows.length, 3, 'three rows: view, format, insert');
    const stands = { zoom: ['zoom-in', 'zoom-out', 'zoom-reset'], arrangement: ['layout', 'layout-toggle'], web: ['view-web'], pages: ['view-pages'], annotated: ['view-annotated'] };
    // Those that act on the preview alone are over it, in its bar (Randal, 31 Dec 2026), each in the place it has in the menu.
    const over = await page.evaluate(() => [...document.querySelectorAll('.di-row-preview .di-group')].map(g => ({ group: g.dataset.group, cmds: [...g.querySelectorAll('[data-cmd]')].map(b => b.dataset.cmd) })));
    assert.deepEqual(over, [{ group: 'arrange', cmds: ['web', 'pages', 'annotated'] }, { group: 'page', cmds: ['page-settings'] }, { group: 'zoom', cmds: ['zoom'] }, { group: 'comments', cmds: ['preview-comments'] }]);
    const both = rows[2].map(g => ({ group: g.group, cmds: [...g.cmds, ...(over.find(o => o.group === g.group)?.cmds || []).filter(id => id !== 'zoom')] }));
    const row = both.map(g => ({ group: g.group, items: g.cmds.flatMap(id => (stands[id] || [id]).map(x => ({ id: x }))) }));
    const drawn = (await menuGroups(page, 'View')).map(ids => ({ items: [...new Set(ids)].map(id => ({ id })) }));
    assert.deepEqual(compareSurfaces(drawn, row), [], 'View');
    const { familyCommands, commandDef } = await import(path.join(__dirname, '../../src/editor/commands.js'));
    const shown = new Set([...both, ...over].flatMap(g => g.cmds));
    const offeredHere = { tidy: true, 'show-resolved': true, 'preview-comments': true, arrangement: true, web: true, pages: true, annotated: true, 'page-settings': true };
    for (const x of familyCommands('view')) if (!commandDef(x.id).menuOnly && (offeredHere[x.id] ?? true)) assert.ok(shown.has(x.id), `${x.id} in the view row, or over the preview`);
    // Each a real button with a name, a tooltip, and an icon; the toggles with aria-pressed, the menu buttons aria-haspopup.
    for (const b of await page.locator(':is(.di-row-view, .di-row-preview) button[data-cmd]').all()) {
      const d = commandDef(await b.getAttribute('data-cmd'));
      assert.ok(await b.getAttribute('aria-label'), d.id);
      assert.ok(await b.getAttribute('title'), d.id);
      assert.equal(await b.locator('svg.di-icon').count(), 1, `${d.id} has an icon`);
      if (d.toggle) assert.match(await b.getAttribute('aria-pressed'), /^(true|false)$/, d.id);
      if (d.menuButton) assert.equal(await b.getAttribute('aria-haspopup'), 'menu', d.id);
    }
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  for (const width of [1280, 900, 600, 400]) {
    await check(`${width} px: the rows wrap at their dividers, never inside a group, and Box stays in view`, async () => {
      const page = await open(context, width);
      const rows = await measure(page);
      const lines = [];
      for (const row of rows) {
        lines.push(new Set(row.flatMap(g => g.tops)).size);   // lines of buttons as drawn
        for (const [i, g] of row.entries()) {
          if (g.fits) assert.equal(g.tops.length, 1, `${g.group}: its buttons on one line (${g.tops.join(', ')})`);
          else console.log(`     ${g.group} is wider than a line here, so it wraps inside itself (${g.tops.length} lines)`);
          assert.ok(g.inside, `${g.group}: every button inside the window`);
          const startsLine = i === 0 || row[i - 1].top !== g.top;
          assert.equal(g.dividerShown, !startsLine, `${g.group}: a divider only between groups on one line`);
        }
      }
      const box = await page.locator('.di-row-insert [data-cmd=box]').boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= width, 'Box in view');
      console.log(`     lines: format ${lines[0]}, insert ${lines[1]}, view ${lines[2]}`);
      if (SHOTS && width === 600) await page.screenshot({ path: path.join(SHOTS, 'toolbar-wrap-600.png'), clip: { x: 0, y: 0, width: 600, height: 300 } });
      await page.close();
    });
  }

  const openCustomize = async page => {
    await menu(page, 'View').click();
    await page.getByRole('menuitem', { name: 'Customize toolbar…' }).click();
    const dialog = page.locator('dialog.di-toolbar-dialog');
    await dialog.waitFor();
    return dialog;
  };
  // A row's lines in the dialog, in order: command ids, '|' for a divider.
  const lines = (dialog, row) => dialog.locator(`details[data-row=${row}] li.di-tbc-item`).evaluateAll(ls => ls.map(l => l.dataset.cmd || '|'));
  const rowCmds = page => page.evaluate(() => [...document.querySelectorAll('.di-row-format [data-cmd], .di-row-insert [data-cmd]')].map(b => b.dataset.cmd));
  const insertGroups = page => page.evaluate(() => [...document.querySelectorAll('.di-row-insert .di-group')].map(g => [...g.querySelectorAll('[data-cmd]')].map(b => b.dataset.cmd).join(' ')));
  // Drag a line's grip with the pointer, in steps, as a finger or a mouse would. `to` is a point, or a locator: the
  // pointer heads for the top of that line, held inside the list's scrolling frame, so the list scrolls (as it does
  // for a person) until the line is in view.
  const dragGrip = async (page, grip, to, { shot } = {}) => {
    await grip.scrollIntoViewIfNeeded();
    const b = await grip.boundingBox();
    let x = b.x + b.width / 2, y = b.y + b.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    const target = async () => {
      if (!to.boundingBox) return to;
      const t = await to.boundingBox(), fr = await page.locator('.di-tbc-rows').boundingBox();
      return { x: t.x + 40, y: Math.max(fr.y + 6, Math.min(fr.y + fr.height - 6, t.y + 3)) };
    };
    for (let i = 0; i < 40; i++) {
      const t = await target();
      const k = Math.min(1, 4 / Math.max(1, 30 - i));
      x += (t.x - x) * Math.max(k, .25); y += (t.y - y) * Math.max(k, .25);
      await page.mouse.move(x, y);
      if (i > 20 && Math.abs(t.x - x) < 1 && Math.abs(t.y - y) < 1) break;
    }
    if (to.boundingBox) {   // let the scrolling settle, then the line's exact top
      await page.waitForTimeout(150);
      const t = await to.boundingBox();
      await page.mouse.move(t.x + 40, t.y + 3);
    }
    if (shot) await shot();
    await page.mouse.up();
  };

  await check('Customize…: disclosures, summaries, no arrow buttons, and the checkbox ring only from the keyboard', async () => {
    const page = await open(context);
    await page.evaluate(() => { localStorage.removeItem('draft-inator:toolbar'); sessionStorage.clear(); });
    const dialog = await openCustomize(page);
    assert.deepEqual(await dialog.locator('.di-tbc-rowwrap').evaluateAll(ws => ws.map(w => w.dataset.row)), ['view', 'format', 'insert'], 'the rows in the menubar\'s order');
    assert.equal(await dialog.locator('details[data-row=view]').getAttribute('open'), '', 'the first row (View) open');
    assert.equal(await dialog.locator('details[data-row=format]').getAttribute('open'), null, 'Format row closed');
    assert.equal(await dialog.locator('details[data-row=insert]').getAttribute('open'), null, 'Insert row closed');
    await dialog.locator('details[data-row=format] > summary').click();
    assert.equal(await dialog.locator('details[data-row=format] .di-disclosure-sum').innerText(), '13 shown, 3 hidden');
    // Align is one line (the one menu button), never its four choices.
    assert.equal(await dialog.locator('details[data-row=format] li[data-cmd="align"]').count(), 1);
    assert.equal(await dialog.locator('details[data-row=format] li[data-cmd^="align-"]').count(), 0);
    assert.match(await dialog.locator('details[data-row=insert] .di-disclosure-sum').innerText(), /^13 shown, 3 hidden$/);
    assert.equal(await dialog.locator('li.di-tbc-item').getByRole('button', { name: /^Move .* (up|down)$/ }).count(), 0, 'no Move up / Move down on a button\'s line');
    assert.equal(await dialog.getByRole('button', { name: /^Move the .* row (up|down)$/ }).count(), 6, 'Move up and Move down for each whole row');
    assert.deepEqual((await lines(dialog, 'format')).slice(0, 4), ['heading', '|', 'bold', 'italic']);
    // A click on the checkbox: no ring. Tab to it: the ring, round the whole line, and not on the box itself.
    const box = dialog.getByRole('checkbox', { name: 'Bold' });
    await box.click(); await box.click();
    const ring = () => box.evaluate(b => ({ line: getComputedStyle(b.closest('li')).outlineStyle, box: getComputedStyle(b).outlineStyle }));
    assert.deepEqual(await ring(), { line: 'none', box: 'none' }, 'no ring after a click');
    await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label') || document.activeElement.id), await box.getAttribute('id'));
    assert.deepEqual(await ring(), { line: 'solid', box: 'none' }, 'the ring from the keyboard, round the line');
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  await check('Customize…: drag and keyboard reorder, dividers added and removed, kept after a reload; Restore defaults', async () => {
    const page = await open(context);
    await page.evaluate(() => { localStorage.removeItem('draft-inator:toolbar'); sessionStorage.clear(); });
    const dialog = await openCustomize(page);
    await dialog.locator('details[data-row=format] > summary').click();
    // Format: Strikethrough off, Heading 1 on.
    await dialog.getByRole('checkbox', { name: 'Strikethrough' }).uncheck();
    await dialog.getByRole('checkbox', { name: 'Heading 1' }).check();
    assert.equal(await dialog.locator('details[data-row=format] .di-disclosure-sum').innerText(), '13 shown, 3 hidden');
    // Insert: open it, drag Box by its grip above Horizontal rule.
    await dialog.locator('details[data-row=insert] > summary').click();
    const insertLine = cmd => dialog.locator(`details[data-row=insert] li[data-cmd="${cmd}"]`);
    let lineSeen = false;
    await dragGrip(page, insertLine('box').locator('.di-tbc-grip'), insertLine('rule'), { shot: async () => {
      lineSeen = await dialog.locator('.di-tbc-dropline:not([hidden])').count() === 1;
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'customize-drag.png') });
    } });
    assert.ok(lineSeen, 'a drop line while dragging');
    assert.equal(await dialog.locator('.di-tbc-dropline').count(), 0, 'gone after the drop');
    let ins = await lines(dialog, 'insert');
    assert.ok(ins.indexOf('box') === ins.indexOf('rule') - 1, `Box ahead of the rule: ${ins.join(' ')}`);
    // Keyboard: Edit's grip, Space, ArrowUp twice, Space: Edit moves up past the divider and Box... then Escape test.
    const editGrip = insertLine('edit').locator('.di-tbc-grip');
    await editGrip.focus();
    const live = () => page.evaluate(() => new Promise(r => setTimeout(() => r(document.querySelector('.di-editor .di-sr[role=status][aria-live]')?.textContent || ''), 80)));
    await page.keyboard.press('Space');
    assert.match(await live(), /^Edit the block at the cursor picked up/);
    await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
    assert.match(await live(), /moved to/);
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Move Edit the block at the cursor', 'focus stays on the grip');
    await page.keyboard.press('Escape');
    assert.match(await live(), /put back/);
    assert.ok(await dialog.isVisible(), 'Escape while a line is up keeps the dialog open');
    ins = await lines(dialog, 'insert');
    await page.keyboard.press('Space'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Space');
    assert.match(await live(), /dropped at/);
    const after = await lines(dialog, 'insert');
    const e0 = ins.indexOf('edit');
    assert.equal(after.indexOf('edit'), e0 - 1, 'Edit up one, ahead of the divider before it');
    // Dividers: add one (after the shown buttons), drag it between Equation and Figure; remove another by its ×,
    // and one by dragging it out of the list.
    await dialog.locator('details[data-row=insert]').getByRole('button', { name: '+ Add divider' }).click();
    ins = await lines(dialog, 'insert');
    const added = dialog.locator('details[data-row=insert] li.di-tbc-divider').nth((ins.slice(0, ins.lastIndexOf('|') + 1).filter(x => x === '|').length) - 1);
    await dragGrip(page, added.locator('.di-tbc-grip'), insertLine('figure'));
    ins = await lines(dialog, 'insert');
    assert.deepEqual(ins.slice(0, 3), ['equation', '|', 'figure'], `a divider between Equation and Figure: ${ins.join(' ')}`);
    const dividers = () => dialog.locator('details[data-row=insert] li.di-tbc-divider');
    const before = await dividers().count();
    // The divider after Table (between table and footnote): its × shows on hover.
    const afterTable = dialog.locator('details[data-row=insert] li[data-cmd=table] + li.di-tbc-divider');
    await afterTable.hover();
    assert.equal(await afterTable.locator('.di-tbc-remove').evaluate(b => getComputedStyle(b).opacity), '1', '× shows on hover');
    await afterTable.getByRole('button', { name: 'Remove divider' }).click();
    assert.equal(await dividers().count(), before - 1);
    const out = dividers().last();
    await out.scrollIntoViewIfNeeded();
    const db = await dialog.boundingBox();
    await dragGrip(page, out.locator('.di-tbc-grip'), { x: db.x + db.width + 60, y: (await out.boundingBox()).y });
    assert.equal(await dividers().count(), before - 2, 'dragged out: removed');
    const expected = await lines(dialog, 'insert');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'customize-toolbar.png') });
    await dialog.getByRole('button', { name: 'Save' }).click();
    let cmds = await rowCmds(page);
    assert.ok(!cmds.includes('strike') && cmds.includes('h1'), 'Strikethrough hidden, Heading 1 shown');
    assert.ok(cmds.indexOf('box') < cmds.indexOf('rule'), 'Box ahead of the rule');
    assert.equal((await insertGroups(page))[0], 'equation', 'the row split at the new divider');
    assert.ok(!(await insertGroups(page)).includes('figure table'), 'figure and table share a group');
    assert.deepEqual(await page.getByRole('menuitem', { name: 'Strikethrough', includeHidden: true }).count(), 1, 'still in the Format menu');
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('draft-inator:toolbar')));
    assert.ok(stored.format.includes('h1') && !stored.format.includes('strike'));
    assert.equal(stored.insert[1], '|', 'dividers stored as |');
    const drawn = await insertGroups(page);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.draftEditor);
    await page.evaluate(() => window.draftEditor.ready);
    await page.waitForTimeout(100);
    cmds = await rowCmds(page);
    assert.ok(!cmds.includes('strike') && cmds.includes('h1'), 'kept after a reload');
    assert.deepEqual(await insertGroups(page), drawn, 'the same dividers after a reload');
    // Restore defaults, per row: both rows, then Save forgets the stored layout.
    const again = await openCustomize(page);
    assert.deepEqual((await lines(again, 'insert')).filter(x => x !== '|').slice(0, 3), expected.filter(x => x !== '|').slice(0, 3));
    await again.locator('details[data-row=format]').evaluate(d => { d.open = true; });
    await again.locator('details[data-row=format]').getByRole('button', { name: /Restore/ }).click();
    assert.equal(await again.getByRole('checkbox', { name: 'Strikethrough' }).isChecked(), true);
    await again.locator('details[data-row=insert]').evaluate(d => { d.open = true; });   // remembered open, or not
    await again.locator('details[data-row=insert]').getByRole('button', { name: /Restore/ }).click();
    await again.getByRole('button', { name: 'Save' }).click();
    cmds = await rowCmds(page);
    assert.ok(cmds.includes('strike') && !cmds.includes('h1') && cmds.indexOf('box') > cmds.indexOf('rule'), 'the defaults again');
    assert.deepEqual(await insertGroups(page), ['equation figure table', 'footnote citation reference comment', 'rule break-page space line-break box', 'edit']);
    assert.equal(await page.evaluate(() => localStorage.getItem('draft-inator:toolbar')), null, 'the stored layout forgotten');
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  await check('Customize…: the view row, editable like the others; a layout kept before it existed shows its defaults', async () => {
    const page = await open(context);
    // A layout stored by an older version: format and insert only.
    await page.evaluate(() => localStorage.setItem('draft-inator:toolbar', JSON.stringify({ format: ['bold', 'italic'], insert: ['box'] })));
    await page.reload({ waitUntil: 'networkidle' }); await page.evaluate(() => window.draftEditor.ready); await page.waitForTimeout(100);
    const viewCmds = () => page.evaluate(() => [...document.querySelectorAll('.di-row-view [data-cmd]')].map(b => b.dataset.cmd));
    assert.ok((await viewCmds()).includes('focus-mode') && (await viewCmds()).includes('zoom'), 'the view row\'s defaults');
    const dialog = await openCustomize(page);
    const view = dialog.locator('details[data-row=view]');
    assert.equal(await view.locator('summary .di-disclosure-label').innerText(), 'View row');
    assert.match(await view.locator('.di-disclosure-sum').innerText(), /^\d+ shown/);
    await view.evaluate(d => { d.open = true; });
    assert.equal(await view.locator('li[data-cmd="zoom"]').count(), 1, 'Zoom is one line');
    assert.equal(await view.locator('li[data-cmd^="zoom-"]').count(), 0, 'its steps are not');
    await dialog.getByRole('checkbox', { name: 'Proofread: just the prose' }).uncheck();
    await dialog.getByRole('button', { name: 'Save' }).click();
    assert.ok(!(await viewCmds()).includes('proofread'), 'hidden from the row');
    assert.equal(await page.getByRole('menuitem', { name: 'Proofread: just the prose', includeHidden: true }).count(), 1, 'still in the View menu');
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('draft-inator:toolbar')));
    assert.ok(Array.isArray(stored.view) && !stored.view.includes('proofread'));
    // Restore defaults for the view row brings it back.
    const again = await openCustomize(page);
    await again.locator('details[data-row=view]').evaluate(d => { d.open = true; });
    await again.locator('details[data-row=view]').getByRole('button', { name: /Restore/ }).click();
    await again.getByRole('button', { name: 'Save' }).click();
    assert.ok((await viewCmds()).includes('proofread'));
    await page.evaluate(() => localStorage.removeItem('draft-inator:toolbar'));
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  // Auto-population, end to end: the insert row as a person sees it, from three (and one more) starting profiles.
  const ROW_KEY = 'draft-inator:toolbar';
  // A toolbar saved on main before Space and Line break existed: main's rows (defaultToolbarLayout there), the writer
  // having taken Comment out and Strikethrough out, as main's toolbarStore kept it: { format, insert }, nothing else.
  const MAIN_SAVED = { format: ['heading', '|', 'bold', 'italic', 'underline', 'sup', 'sub', '|', 'link', 'code', '|', 'ul', 'ol', 'quote', 'align'],
    insert: ['equation', 'figure', 'table', '|', 'footnote', 'citation', 'reference', '|', 'rule', 'break-page', 'box', '|', 'edit'] };
  async function profile(stored) {
    const ctx = await browser.newContext();
    if (stored !== undefined) await ctx.addInitScript(([k, v]) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem(k, v); sessionStorage.setItem('seeded', '1'); } }, [ROW_KEY, JSON.stringify(stored)]);
    const page = await open(ctx);
    return { ctx, page };
  }
  const insertRow = page => page.evaluate(() => [...document.querySelectorAll('.di-row-insert button[data-cmd]')].filter(b => b.getClientRects().length).map(b => b.dataset.cmd));
  const visible = async (page, name) => page.locator('.di-row-insert').getByRole('button', { name, exact: true }).isVisible();

  await check('auto-population (a): a fresh profile shows Space and Line break side by side on the insert row', async () => {
    const { ctx, page } = await profile();
    assert.equal(await page.evaluate(k => localStorage.getItem(k), ROW_KEY), null, 'nothing saved');
    const row = await insertRow(page);
    assert.ok(row.includes('space') && row.includes('line-break'), row.join(' '));
    assert.equal(row.indexOf('line-break'), row.indexOf('space') + 1, 'next to each other');
    assert.equal(await visible(page, 'Space'), true);
    assert.equal(await visible(page, 'Line break'), true);
    assert.deepEqual(page.errors, []);
    await ctx.close();
  });

  await check('auto-population (b): a toolbar saved on main, before Space and Line break, gets both, and keeps the writer\'s choices', async () => {
    const { ctx, page } = await profile(MAIN_SAVED);
    const row = await insertRow(page);
    assert.deepEqual(row, ['equation', 'figure', 'table', 'footnote', 'citation', 'reference', 'rule', 'break-page', 'space', 'line-break', 'box'], 'Edit is hidden while Tidy is on');
    assert.equal(await visible(page, 'Space'), true);
    assert.equal(await visible(page, 'Line break'), true);
    assert.equal(await page.locator('.di-row-format [data-cmd=strike]').count(), 0, 'Strikethrough, taken out on main, stays out');
    // Saving from Customize… now keeps what the default rows hold, and the two stay.
    await page.evaluate(() => document.querySelector('[data-cmd="toolbar-customize"]').click());
    const dialog = page.locator('dialog.di-toolbar-dialog');
    await dialog.waitFor();
    await dialog.getByRole('button', { name: 'Save' }).click();
    const kept = JSON.parse(await page.evaluate(k => localStorage.getItem(k), ROW_KEY));
    assert.ok(kept.insert.includes('space') && kept.insert.includes('line-break') && kept.defaults.includes('line-break'), JSON.stringify(kept));
    await page.reload({ waitUntil: 'networkidle' });
    await page.evaluate(() => window.draftEditor.ready);
    assert.ok((await insertRow(page)).includes('line-break'), 'after a reload');
    assert.deepEqual(page.errors, []);
    await ctx.close();
  });

  await check('auto-population (b2): a toolbar saved by this change\'s first form (`known`, Line break only in Customize then) gets Line break', async () => {
    const known = ['heading', 'h1', 'h3', 'bold', 'italic', 'underline', 'strike', 'sup', 'sub', 'link', 'code', 'ul', 'ol', 'quote', 'align',
      'equation', 'figure', 'table', 'footnote', 'citation', 'reference', 'comment', 'rule', 'break-page', 'space', 'line-break', 'box', 'edit'];
    const { ctx, page } = await profile({ format: MAIN_SAVED.format, insert: ['equation', 'figure', 'table', '|', 'footnote', 'citation', 'reference', 'comment', '|', 'rule', 'break-page', 'space', 'box', '|', 'edit'], known });
    const row = await insertRow(page);
    assert.ok(row.includes('space') && row.includes('line-break'), row.join(' '));
    assert.deepEqual(page.errors, []);
    await ctx.close();
  });

  await check('auto-population (c): a writer who took Space out sees Line break but not Space, after a reload too', async () => {
    const { ctx, page } = await profile();
    await page.evaluate(() => document.querySelector('[data-cmd="toolbar-customize"]').click());
    const dialog = page.locator('dialog.di-toolbar-dialog');
    await dialog.waitFor();
    await dialog.locator('details[data-row=insert]').evaluate(d => { d.open = true; });
    await dialog.getByRole('checkbox', { name: 'Space', exact: true }).uncheck();
    await dialog.getByRole('button', { name: 'Save' }).click();
    for (const when of ['saved', 'after a reload']) {
      const row = await insertRow(page);
      assert.ok(!row.includes('space'), `${when}: Space stays out (${row.join(' ')})`);
      assert.ok(row.includes('line-break'), `${when}: Line break shows`);
      assert.equal(await visible(page, 'Line break'), true);
      if (when === 'saved') { await page.reload({ waitUntil: 'networkidle' }); await page.evaluate(() => window.draftEditor.ready); await page.waitForTimeout(100); }
    }
    const kept = JSON.parse(await page.evaluate(k => localStorage.getItem(k), ROW_KEY));
    assert.ok(!kept.insert.includes('space') && kept.defaults.includes('space'), 'kept: Space out, and known as a default then');
    assert.deepEqual(page.errors, []);
    await ctx.close();
  });

  // Rows follow the menus (Randal, 30 Dec 2026), and a writer can reorder whole rows; Customize toolbar… is easy to find.
  await check('the rows in the menubar\'s order; Customize toolbar… top level in View, the view row\'s last button, and in the palette', async () => {
    const page = await open(context);
    await page.evaluate(() => { localStorage.removeItem('draft-inator:toolbar'); sessionStorage.clear(); });
    await page.reload({ waitUntil: 'networkidle' }); await page.evaluate(() => window.draftEditor.ready);
    const order = () => page.evaluate(() => [...document.querySelectorAll('.di-toolbars > .di-row')].map(f => f.dataset.row));
    assert.deepEqual(await order(), ['view', 'format', 'insert']);
    // In the View menu itself, not in a submenu.
    assert.equal(await page.locator('.di-menubar > .di-view').filter({ hasText: 'View' }).first().locator('.di-menu > [data-cmd="toolbar-customize"]').count(), 1, 'top level in View');
    const last = await page.evaluate(() => [...document.querySelectorAll('.di-row-view button[data-cmd]')].filter(b => b.getClientRects().length).pop()?.dataset.cmd);
    assert.equal(last, 'toolbar-customize', 'the view row\'s last button');
    const btn = page.locator('.di-row-view [data-cmd="toolbar-customize"]');
    assert.equal(await btn.getAttribute('aria-label'), 'Customize toolbar');
    await btn.click();
    await page.locator('dialog.di-toolbar-dialog').waitFor();
    await page.locator('dialog.di-toolbar-dialog').getByRole('button', { name: 'Cancel' }).click();
    // The palette finds it.
    await page.locator('.di-editor textarea, .di-editor .cm-content').first().click({ position: { x: 200, y: 20 } });   // its first line, not a chip
    await page.keyboard.press('ControlOrMeta+Slash');
    await page.locator('dialog.di-palette-dialog[open]').waitFor();   // loaded when first asked for
    await page.keyboard.type('customize');
    const found = await page.locator('[role=option]').allInnerTexts();
    assert.ok(found.some(t => /Customize toolbar/.test(t)), `palette: ${found.join(' / ')}`);
    await page.keyboard.press('Escape');
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  await check('Customize toolbar: whole rows reordered by Move up/down, the keyboard, and a drag; kept after a reload; Restore order', async () => {
    const page = await open(context);
    await page.evaluate(() => { localStorage.removeItem('draft-inator:toolbar'); sessionStorage.clear(); });
    await page.reload({ waitUntil: 'networkidle' }); await page.evaluate(() => window.draftEditor.ready);
    const order = () => page.evaluate(() => [...document.querySelectorAll('.di-toolbars > .di-row')].map(f => f.dataset.row));
    const live = () => page.evaluate(() => new Promise(r => setTimeout(() => r(document.querySelector('.di-editor .di-sr[role=status][aria-live]')?.textContent || ''), 80)));
    let dialog = await openCustomize(page);
    const dOrder = () => dialog.locator('.di-tbc-rowwrap').evaluateAll(ws => ws.map(w => w.dataset.row));
    // Move up: Insert above Format; the button keeps focus.
    await dialog.getByRole('button', { name: 'Move the Insert row up' }).click();
    assert.deepEqual(await dOrder(), ['view', 'insert', 'format']);
    assert.match(await live(), /^Insert row moved to 2 of 3\.$/);
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Move the Insert row up', 'focus stays');
    // At the top its Move up is disabled, and focus goes to its Move down.
    await page.keyboard.press('Enter');
    assert.deepEqual(await dOrder(), ['insert', 'view', 'format']);
    assert.equal(await dialog.getByRole('button', { name: 'Move the Insert row up' }).isDisabled(), true);
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Move the Insert row down');
    // The keyboard on a row's grip: Space, End, Space puts View last.
    await dialog.getByRole('button', { name: 'Move the View row', exact: true }).focus();
    await page.keyboard.press('Space'); await page.keyboard.press('End'); await page.keyboard.press('Space');
    assert.deepEqual(await dOrder(), ['insert', 'format', 'view']);
    assert.match(await live(), /dropped at 3 of 3/);
    assert.ok(await dialog.isVisible());
    // A drag by the row's header: Format's heading dragged above Insert's.
    const head = dialog.locator('details[data-row=format] > summary'), target = dialog.locator('.di-tbc-rowwrap[data-row=insert]');
    const wasOpen = await dialog.locator('details[data-row=format]').evaluate(d => d.open);
    const hb = await head.boundingBox(), tb = await target.boundingBox();
    await page.mouse.move(hb.x + 60, hb.y + hb.height / 2); await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(hb.x + 60, hb.y + hb.height / 2 + (tb.y + 2 - hb.y - hb.height / 2) * i / 12);
    await page.mouse.up();
    assert.deepEqual(await dOrder(), ['format', 'insert', 'view']);
    assert.equal(await dialog.locator('details[data-row=format]').evaluate(d => d.open), wasOpen, 'a drag doesn\'t open or close the row');
    await dialog.getByRole('button', { name: 'Save' }).click();
    assert.deepEqual(await order(), ['format', 'insert', 'view'], 'drawn in the new order');
    let stored = await page.evaluate(() => JSON.parse(localStorage.getItem('draft-inator:toolbar')));
    assert.deepEqual(stored.order, ['format', 'insert', 'view']);
    await page.reload({ waitUntil: 'networkidle' }); await page.evaluate(() => window.draftEditor.ready); await page.waitForTimeout(100);
    assert.deepEqual(await order(), ['format', 'insert', 'view'], 'kept after a reload');
    // Back to the menubar's order: nothing kept.
    dialog = await openCustomize(page);
    assert.deepEqual(await dOrder(), ['format', 'insert', 'view'], 'the dialog shows the order drawn');
    await dialog.getByRole('button', { name: 'Move the View row up' }).click();
    await dialog.getByRole('button', { name: 'Move the View row up' }).click();
    await dialog.getByRole('button', { name: 'Save' }).click();
    assert.deepEqual(await order(), ['view', 'format', 'insert']);
    assert.equal(await page.evaluate(() => localStorage.getItem('draft-inator:toolbar')), null, 'the default again: nothing kept');
    // A saved order from before a row existed (format then insert): the view row arrives where the default has it.
    await page.evaluate(() => localStorage.setItem('draft-inator:toolbar', JSON.stringify({ order: ['insert', 'format'] })));
    await page.reload({ waitUntil: 'networkidle' }); await page.evaluate(() => window.draftEditor.ready); await page.waitForTimeout(100);
    assert.deepEqual(await order(), ['view', 'insert', 'format']);
    await page.evaluate(() => localStorage.removeItem('draft-inator:toolbar'));
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  await check('Customize…: a finger drags a line too (touch pointer events)', async () => {
    const touch = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 420, height: 800 } });
    const page = await touch.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.evaluate(() => window.draftEditor.ready);
    await page.evaluate(() => { localStorage.removeItem('draft-inator:toolbar'); sessionStorage.clear(); });
    // Open the dialog from the page (menus by touch are another check's business).
    await page.evaluate(() => document.querySelector('[data-cmd="toolbar-customize"]').click());
    const dialog = page.locator('dialog.di-toolbar-dialog');
    await dialog.waitFor();
    await dialog.locator('details[data-row=format]').evaluate(d => { d.open = true; });
    const grip = dialog.locator('details[data-row=format] li[data-cmd=quote] .di-tbc-grip');
    assert.equal(await grip.evaluate(g => getComputedStyle(g).touchAction), 'none', 'the grip takes the finger, not the scroll');
    await grip.scrollIntoViewIfNeeded();
    const g = await grip.boundingBox(), top = await dialog.locator('details[data-row=format] li[data-cmd=ul]').boundingBox();
    const cdp = await touch.newCDPSession(page);
    const pt = (x, y) => [{ x, y }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(g.x + g.width / 2, g.y + g.height / 2) });
    for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(g.x + g.width / 2, g.y + g.height / 2 + (top.y + 3 - g.y - g.height / 2) * i / 10) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const ls = await lines(dialog, 'format');
    assert.equal(ls.indexOf('quote'), ls.indexOf('ul') - 1, `Quote dragged ahead of Bulleted list: ${ls.join(' ')}`);
    assert.deepEqual(errors, []);
    await touch.close();
  });

  await browser.close();
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
