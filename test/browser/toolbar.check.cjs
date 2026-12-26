// A browser check of the toolbar and the menus drawn from one layout (commands.js), in headless Chromium (not part of
// `npm test`, which runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8874 &
//   node test/browser/toolbar.check.cjs       (DRAFT_URL=… for another address; SHOTS=<folder> to keep screenshots)
// It needs Playwright (require('playwright')) with its Chromium. It checks:
//   - the menubar reads File, Edit, View, Format, Insert, Tools;
//   - the Format and Insert menus, as drawn, have the rows' order and groups for the commands both have (the guard
//     test, test/commands.test.js, checks the layout; this checks the page);
//   - at 1280, 900, 600, and 400 px the rows wrap only at their dividers: no group split across lines (unless the group
//     alone is wider than a line), no divider at the start of a line, every button inside the window, and Box in view;
//   - View → Toolbar → Customize…: a button hidden and one moved, kept after a reload, then Restore defaults.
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

// The rows as drawn: each group's buttons, its lines, and whether its divider shows.
const measure = page => page.evaluate(() => [...document.querySelectorAll('.di-row')].map(frame => {
  const fr = frame.getBoundingClientRect();
  return [...frame.querySelectorAll('.di-group')].filter(g => getComputedStyle(g).display !== 'none').map(g => {
    const buttons = [...g.querySelectorAll('button[data-cmd]')].filter(b => !b.hidden);
    const tops = [...new Set(buttons.map(b => Math.round(b.getBoundingClientRect().top)))];
    const gr = g.getBoundingClientRect();
    const before = getComputedStyle(g, '::before');
    const dividerX = gr.left + parseFloat(before.left);
    // Its width on one line, and the room a line of the row has: a group wider than a whole line is the one case
    // that may wrap inside itself (four labelled buttons at 400 px), rather than be cut off.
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
      console.log(`     lines: format ${lines[0]}, insert ${lines[1]}`);
      if (SHOTS && width === 600) await page.screenshot({ path: path.join(SHOTS, 'toolbar-wrap-600.png'), clip: { x: 0, y: 0, width: 600, height: 300 } });
      await page.close();
    });
  }

  await check('View → Toolbar → Customize…: hide a button, move one, kept after a reload; Restore defaults', async () => {
    const page = await open(context);
    await page.evaluate(() => localStorage.removeItem('draft-inator:toolbar'));
    await menu(page, 'View').click();
    await page.getByRole('menuitem', { name: 'Toolbar' }).hover();
    await page.getByRole('menuitem', { name: 'Customize…' }).click();
    const dialog = page.locator('dialog.di-toolbar-dialog');
    await dialog.waitFor();
    assert.equal(await dialog.getAttribute('aria-labelledby') !== null, true);
    // Strikethrough off; Box up three places (ahead of Page break and Horizontal rule); Heading 1 added.
    await dialog.getByRole('checkbox', { name: 'Strikethrough' }).uncheck();
    await dialog.getByRole('checkbox', { name: 'Heading 1' }).check();
    for (let i = 0; i < 2; i++) await dialog.getByRole('button', { name: 'Move Box up' }).click();
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Move Box up', 'focus stays on the button');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'customize-toolbar.png') });
    await dialog.getByRole('button', { name: 'Save' }).click();
    const rowCmds = () => page.evaluate(() => [...document.querySelectorAll('.di-row-format [data-cmd], .di-row-insert [data-cmd]')].map(b => b.dataset.cmd));
    let cmds = await rowCmds();
    assert.ok(!cmds.includes('strike'), 'Strikethrough hidden');
    assert.ok(cmds.includes('h1'), 'Heading 1 shown');
    assert.ok(cmds.indexOf('box') < cmds.indexOf('rule'), 'Box ahead of the rule');
    assert.deepEqual(await page.getByRole('menuitem', { name: 'Strikethrough', includeHidden: true }).count(), 1, 'still in the Format menu');
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('draft-inator:toolbar')));
    assert.ok(stored.format.includes('h1') && !stored.format.includes('strike'));
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.draftEditor);
    await page.evaluate(() => window.draftEditor.ready);
    await page.waitForTimeout(100);
    cmds = await rowCmds();
    assert.ok(!cmds.includes('strike') && cmds.includes('h1'), 'kept after a reload');
    await menu(page, 'View').click();
    await page.getByRole('menuitem', { name: 'Toolbar' }).hover();
    await page.getByRole('menuitem', { name: 'Customize…' }).click();
    await dialog.waitFor();
    await dialog.getByRole('button', { name: 'Restore defaults' }).click();
    assert.equal(await dialog.getByRole('checkbox', { name: 'Strikethrough' }).isChecked(), true);
    await dialog.getByRole('button', { name: 'Save' }).click();
    cmds = await rowCmds();
    assert.ok(cmds.includes('strike') && !cmds.includes('h1') && cmds.indexOf('box') > cmds.indexOf('rule'), 'the defaults again');
    assert.equal(await page.evaluate(() => localStorage.getItem('draft-inator:toolbar')), null, 'the stored layout forgotten');
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  await browser.close();
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
