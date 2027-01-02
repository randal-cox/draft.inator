// The editor's commands, defined once (commands.js): the Format and Insert menus, the rows of buttons, and the context
// menu's submenus drawn from one layout; the guard that they can't drift apart; and a writer's own toolbar layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { COMMAND_DEFS, LAYOUT, MENUBAR_ORDER, ROWS, layoutFor, compareSurfaces, rowChoices, rowLayout, normalizeToolbarLayout,
  defaultToolbarLayout, toolbarKnown, toolbarDefaults, withNewDefaults, rowOrder, ROW_ADDITIONS, createToolbarStore, createCommandRegistry, FAMILIES, tidyDividers, layoutList, TOOLBAR_DIVIDER, contextPlace, familyCommands, buttonText, commandDef } from '../src/editor/commands.js';
import { contextMenuItems } from '../src/editor/context-menu.js';

const show = groups => groups.map(g => g.items.map(i => (i.submenu ? `${i.id}[${i.submenu.join(' ')}]` : i.id)).join(' ')).join(' | ');

test('the menus and rows, drawn from the one layout', () => {
  assert.equal(show(layoutFor('format', 'row')), 'heading | bold italic underline strike sup sub | link code | ul ol quote align[align-left align-center align-right align-none]');
  assert.equal(show(layoutFor('format', 'menu')), 'h1 heading h3 | bold italic underline strike sup sub | link code codeblock | ul ol quote align[align-left align-center align-right align-none]');
  // Align is one control: one menu button in the row (offered in Customize… as one), its four choices never buttons.
  assert.ok(!rowChoices('format').some(c => c.id.startsWith('align-')));
  assert.equal(rowChoices('format').filter(c => c.id === 'align').length, 1);
  assert.ok(commandDef('align').menuButton);
  assert.deepEqual(['align-left', 'align-center', 'align-right', 'align-none'].map(id => commandDef(id).label), ['Left', 'Center', 'Right', 'No alignment']);
  assert.equal(show(layoutFor('insert', 'row')), 'equation figure table | footnote citation reference comment | rule break-page space line-break box | edit');
  assert.equal(show(layoutFor('insert', 'menu')),
    'equation figure table | footnote citation reference comment suggest | access | rule break[break-page break-column break-section break-wrap] '
    + 'space line-break special[soft-hyphen nb-hyphen] '
    + 'slot[slot-header-left slot-header-center slot-header-right slot-footer-left slot-footer-center slot-footer-right] box | edit');
  // Header or footer ▸ is the menu's only (Pages layout): never a button, nor offered in Customize….
  assert.ok(!rowChoices('insert').some(c => c.id.startsWith('slot-')));
  assert.equal(normalizeToolbarLayout({ insert: ['slot-header-left', 'box'] }).insert.join(' '), 'box');
  assert.equal(show(layoutFor('format', 'context', { ids: 'context' })), 'h1 h2 h3 normal | underline strike sup sub | code | ul ol quote align[align-left align-center align-right align-none]');
  assert.equal(show(layoutFor('insert', 'context')), 'equation figure table | footnote citation reference | break[break-page break-column break-section break-wrap] '
    + 'space line-break special[soft-hyphen nb-hyphen] box');
  assert.deepEqual(MENUBAR_ORDER, ['File', 'Edit', 'View', 'Format', 'Insert', 'Tools']);
  assert.deepEqual(ROWS, ['view', 'format', 'insert'], 'the rows in the menubar\'s order: View, then Format, then Insert');
});

test('what the editor doesn\'t offer is left out, with its group and submenu when they\'re left empty', () => {
  const off = new Set(['equation', 'figure', 'table', 'break-page', 'break-column', 'break-section', 'break-wrap', 'rule', 'box', 'space', 'line-break', 'soft-hyphen', 'nb-hyphen']);
  const has = id => !off.has(id) && !id.startsWith('slot-');
  assert.equal(show(layoutFor('insert', 'menu', { has })), 'footnote citation reference comment suggest | access | edit');
  // Access… (#134) is the menu's only, there with the app's access conditions (needs: 'access'); its group goes with it.
  assert.equal(show(layoutFor('insert', 'menu', { has: id => has(id) && id !== 'access' })), 'footnote citation reference comment suggest | edit');
  assert.equal(show(layoutFor('insert', 'row', { has })), 'footnote citation reference comment | edit');
});

test('every command in the layout is defined once, with a label; every definition is placed', () => {
  const ids = COMMAND_DEFS.map(d => d.id);
  assert.equal(new Set(ids).size, ids.length, 'no id twice');
  const placed = FAMILIES.flatMap(r => familyCommands(r).map(x => x.id));
  assert.deepEqual([...placed].sort(), [...ids].sort());
  for (const d of COMMAND_DEFS) assert.ok(d.label && !/\s$/.test(d.label), d.id);
  for (const r of ROWS) for (const g of LAYOUT[r]) for (const it of g.items) assert.ok(it.on.length, `${it.id} is on some surface`);
  assert.equal(commandDef('box').button, 'Box');
  assert.equal(buttonText(commandDef('bold'), k => '⌘' + k).tooltip, 'Bold (⌘B)');
});

// The guard (Randal, 26 Dec 2026): the Format and Insert menus have the rows' order and groups for every command on
// both. It runs on every combination of what a host can turn off, so no configuration can make them disagree; the
// browser check (test/browser/toolbar.check.cjs) runs the same comparison on the menus and rows as drawn.
test('guard: the Format and Insert menus agree with the button rows, and the context submenus with the menus', () => {
  const optional = ['equation', 'figure', 'citation', 'reference', 'comment', 'table', 'footnote', 'rule', 'box', 'break-page'];
  for (let mask = 0; mask < 1 << optional.length; mask += 7) {
    const off = new Set(optional.filter((_, i) => mask & (1 << i)));
    const has = id => !off.has(id) && !(off.has('break-page') && id.startsWith('break-'));
    for (const fam of ROWS) {
      assert.deepEqual(compareSurfaces(layoutFor(fam, 'menu', { has }), layoutFor(fam, 'row', { has })), [], `${fam}, without ${[...off]}`);
      assert.deepEqual(compareSurfaces(layoutFor(fam, 'context', { has }), layoutFor(fam, 'menu', { has })), [], `${fam} ▸, without ${[...off]}`);
    }
  }
  // It does catch a difference: a menu out of order, or a group split.
  const row = layoutFor('format', 'row');
  const swapped = [{ items: [{ id: 'bold' }, { id: 'heading' }] }, ...row.slice(2)];
  assert.ok(compareSurfaces(swapped, row).some(p => /order differs/.test(p)));
  const split = [row[0], { items: [{ id: 'bold' }, { id: 'italic' }] }, { items: [{ id: 'strike' }, { id: 'sup' }, { id: 'sub' }] }, ...row.slice(2)];
  assert.ok(compareSurfaces(split, row).some(p => /italic and strike are not in one group/.test(p)));
});

test('guard: editor.js draws the Format and Insert menus and the rows from the layout, never by hand', () => {
  const src = fs.readFileSync(new URL('../src/editor/editor.js', import.meta.url), 'utf8');
  assert.match(src, /\['Format', formatMenu\]/);
  assert.match(src, /\['Insert', insertMenu\]/);
  assert.match(src, /const formatMenu = menuFrom\('format'\), insertMenu = menuFrom\('insert'\)/);
  assert.match(src, /const viewMenu = menuFrom\('view', \{ arrangement: arrangeSub, 'page-layout': viewSub \}\)/, 'the View menu from the registry');
  assert.match(src, /\['View', viewMenu\]/, 'and nothing else in it');
  assert.match(src, /rowLayout\(row, userToolbar/);
  const ids = COMMAND_DEFS.map(d => d.id.replace(/-/g, '\\-')).join('|');
  assert.doesNotMatch(src, new RegExp(`\\bmi\\('(${ids})'`), 'no Format or Insert menu item written by hand');
  assert.doesNotMatch(src, new RegExp(`\\bib\\('(${ids})'`), 'no button written by hand');
  assert.match(src, /\.sort\(\(\[a\], \[b\]\) => MENUBAR_ORDER\.indexOf\(a\) - MENUBAR_ORDER\.indexOf\(b\)\)/, 'the menubar in MENUBAR_ORDER');
});

test('the context menu\'s Format ▸ and Insert ▸ follow the layout', () => {
  const ALL = { cut: true, copy: true, paste: true, copyTag: true, citation: true, reference: true, footnote: true, box: true, align: true, equation: true, figure: true, table: true, break: true, move: true, count: true };
  const sub = id => contextMenuItems({ kind: 'selection', has: ALL }).find(x => x.id === id).submenu;
  const groups = list => list.reduce((out, x) => (x === 'separator' ? out.push({ items: [] }) : out[out.length - 1].items.push(x.submenu ? { id: x.id, submenu: x.submenu.filter(y => y !== 'separator').map(y => y.id) } : { id: x.id }), out), [{ items: [] }]);
  const heading = l => l.map(g => ({ items: g.items.map(i => (i.id === 'h2' ? { id: 'heading' } : i)) }));
  assert.deepEqual(compareSurfaces(heading(groups(sub('format'))), layoutFor('format', 'menu')), []);
  assert.deepEqual(compareSurfaces(groups(sub('insert')), layoutFor('insert', 'menu')), []);
  assert.deepEqual(contextPlace('h2'), { menu: 'format', section: 'headings', order: 2 });
  assert.equal(contextPlace('break-wrap').menu, 'break');
  assert.equal(contextPlace('bold'), null, 'Bold is at the context menu\'s top, not in Format ▸');
});

test('the registry: run, isEnabled, isChecked bound by the editor; a host\'s command in the host group', () => {
  const ran = [];
  const reg = createCommandRegistry({ fallback: id => ran.push(id) });
  assert.equal(reg.get('box').group, 'layout');
  assert.equal(reg.get('break-wrap').group, 'layout');
  reg.run('box');
  assert.deepEqual(ran, ['box'], 'run falls back to the editor\'s command');
  let on = false;
  reg.bind('edit', { isEnabled: () => on, isChecked: () => true, run: () => ran.push('edit!') });
  assert.equal(reg.run('edit'), undefined); assert.deepEqual(ran, ['box'], 'not run while disabled');
  on = true; reg.run('edit'); assert.deepEqual(ran, ['box', 'edit!']);
  assert.equal(reg.isChecked('edit'), true); assert.equal(reg.isChecked('bold'), false);
  assert.throws(() => reg.bind('nope', {}), /No command/);
  reg.define({ id: 'define', label: 'Look up', run: () => ran.push('define') });
  assert.equal(show(layoutFor('insert', 'row', { extra: reg.extra() })), 'equation figure table | footnote citation reference comment | rule break-page space line-break box | define | edit');
  assert.equal(show(layoutFor('insert', 'menu', { extra: reg.extra() })).split(' | ')[4], 'define');
  assert.deepEqual(compareSurfaces(layoutFor('insert', 'menu', { extra: reg.extra() }), layoutFor('insert', 'row', { extra: reg.extra() })), []);
  assert.throws(() => reg.define({ id: 'box', label: 'Box' }), /already defined/);
  assert.throws(() => reg.define({ id: 'Bad id', label: 'x' }), /lowercase/);
  assert.throws(() => reg.define({ id: 'x', label: 'x' }, { group: 'nope' }), /No group/);
});

test('a writer\'s toolbar: which commands each row shows, in their order, split at their dividers', () => {
  const choices = rowChoices('format');
  assert.deepEqual(choices.filter(c => c.shown).map(c => c.id), ['heading', 'bold', 'italic', 'underline', 'strike', 'sup', 'sub', 'link', 'code', 'ul', 'ol', 'quote', 'align']);
  assert.ok(choices.some(c => c.id === 'h1' && !c.shown), 'menu-only commands can be added');
  assert.equal(TOOLBAR_DIVIDER, '|');
  const user = normalizeToolbarLayout({ format: ['|', 'bold', 'italic', '|', '|', 'h1', 'nope', 'bold', 3, '|', 'quote', '|'], insert: 'not a list', other: [] });
  assert.deepEqual(user, { format: ['bold', 'italic', '|', 'h1', '|', 'quote'] }, 'unknown ids, repeats, and non-lists dropped; dividers tidied');
  assert.equal(show(rowLayout('format', user)), 'bold italic | h1 | quote');
  // The writer's dividers, not the layout's groups: two groups' commands may share a divider-less run, and one group may be split.
  assert.equal(show(rowLayout('format', { format: ['heading', 'bold', '|', 'italic', 'quote'] })), 'heading bold | italic quote');
  assert.equal(show(rowLayout('format', { format: ['bold', 'italic', 'strike'] })), 'bold italic strike', 'no dividers: one group');
  assert.deepEqual(rowLayout('format', { format: ['heading', '|', 'bold'] }).map(g => g.group), ['headings', 'emphasis'], 'each named for its first command\'s group');
  assert.equal(show(rowLayout('insert', user)), show(layoutFor('insert', 'row')), 'a row left out is the default');
  assert.equal(show(rowLayout('insert', { insert: ['box', '|', 'figure', '|', 'equation', 'citation'], defaults: toolbarDefaults() }, { has: id => id !== 'figure' })), 'box | equation citation',
    'a group left empty by a command the editor doesn\'t offer goes, with its divider');
  for (const bad of [null, 'x', [], { format: 'x' }, { known: ['bold'] }, { defaults: ['bold'] }]) assert.equal(normalizeToolbarLayout(bad), null);
  assert.deepEqual(defaultToolbarLayout().insert, ['equation', 'figure', 'table', '|', 'footnote', 'citation', 'reference', 'comment', '|', 'rule', 'break-page', 'space', 'line-break', 'box', '|', 'edit']);
  assert.deepEqual(defaultToolbarLayout().format, layoutList(layoutFor('format', 'row')));
  // The default, stored and read back, draws the default row.
  for (const row of ROWS) assert.equal(show(rowLayout(row, normalizeToolbarLayout(defaultToolbarLayout()))), show(layoutFor(row, 'row')));
  assert.deepEqual(tidyDividers(['|', '|']), []);
  assert.deepEqual(tidyDividers(['a', '|', '|', 'b', '|']), ['a', '|', 'b']);
});

// The guard for auto-population (Randal, 26 Dec 2026: Space "does not seem to show up in the insert bar"): every command
// that can be a button (a definition without menuOnly, the editor's or a host's) reaches a row by default or Customize
// toolbar's list, on every combination of what a host turns off; and a default button added after a writer saved
// their own toolbar still reaches them.
test('guard: every command that can be a button reaches a row or Customize toolbar, and new default buttons reach a saved toolbar', () => {
  const reg = createCommandRegistry();
  reg.define({ id: 'host-tool', label: 'Host tool' });
  const extra = reg.extra();
  const buttons = reg.list().filter(c => !c.menuOnly).map(c => c.id);
  const optional = ['space', 'line-break', 'box', 'rule', 'break-page', 'equation', 'comment', 'suggest'];
  for (let mask = 0; mask < 1 << optional.length; mask++) {
    const off = new Set(optional.filter((_, i) => mask & (1 << i)));
    const has = id => !off.has(id);
    for (const id of buttons.filter(has)) {
      const row = ROWS.find(r => familyCommands(r, { extra }).some(x => x.id === id));
      assert.ok(row, `${id} is placed in a family`);
      const inRow = layoutList(layoutFor(row, 'row', { has, extra })).includes(id);
      const offered = rowChoices(row, { has, extra }).some(c => c.id === id);
      assert.ok(inRow || offered, `${id} reaches the ${row} row or Customize toolbar, without ${[...off]}`);
      assert.ok(offered, `${id} is in Customize toolbar's list`);
      assert.ok(toolbarKnown({ extra }).includes(id), `${id} is known to a saved toolbar`);
    }
  }
  // Space and Line break are both on the insert row by default (Randal, 27 Dec 2026: "I do not see a button for
  // vertical spaces"), and in Customize toolbar's list.
  assert.ok(defaultToolbarLayout().insert.includes('space'));
  assert.ok(defaultToolbarLayout().insert.includes('line-break') && rowChoices('insert').some(c => c.id === 'line-break' && c.shown));
  assert.deepEqual(ROW_ADDITIONS, ['space', 'line-break']);
  // A toolbar saved before Space and Line break existed (main's form: rows only, no `defaults`): both join it, beside
  // Box in its own group.
  const old = normalizeToolbarLayout({ insert: ['equation', 'citation', '|', 'rule', 'box'] });
  assert.equal(show(rowLayout('insert', old)), 'equation citation | rule space line-break box');
  // One saved with Space on the default row, without it: the writer took it out, so it stays out; Line break, on the
  // row then too, stays as the writer left it.
  const mine = normalizeToolbarLayout({ insert: ['equation', '|', 'line-break', 'box'], defaults: toolbarDefaults() });
  assert.equal(show(rowLayout('insert', mine)), 'equation | line-break box');
  // One saved while Line break was only in Customize toolbar's list (on the row since): it joins; Space, removed then,
  // stays out.
  const before = toolbarDefaults().filter(id => id !== 'line-break');
  assert.equal(show(rowLayout('insert', { insert: ['equation', '|', 'rule', 'box'], defaults: before })), 'equation | rule line-break box');
  // A host's button that joins its row's default after the writer saved: it reaches them, in a group of its own where
  // the default row has it.
  const later = { insert: ['equation', 'figure', '|', 'edit'], defaults: toolbarDefaults() };
  assert.equal(show(rowLayout('insert', later, { extra })), 'equation figure | host-tool | edit');
  assert.deepEqual(withNewDefaults('insert', ['citation'], toolbarDefaults().filter(id => id !== 'edit')), ['citation', '|', 'edit']);
  assert.deepEqual(withNewDefaults('insert', ['edit'], toolbarDefaults().filter(id => id !== 'equation')), ['equation', '|', 'edit']);
  // `defaults` is kept through storage; the unreleased `known` isn't read; a layout without rows is none.
  assert.deepEqual(normalizeToolbarLayout({ format: ['bold'], defaults: ['bold', 3, 'Bad id', 'bold'] }), { format: ['bold'], defaults: ['bold'] });
  assert.deepEqual(normalizeToolbarLayout({ insert: ['box'], known: toolbarKnown() }), { insert: ['box'] });
  assert.equal(show(rowLayout('insert', normalizeToolbarLayout({ insert: ['equation', '|', 'box'], known: toolbarKnown() }))), 'equation | space line-break box',
    'a layout from before `defaults` gets ROW_ADDITIONS');
});

test('the toolbar store: this browser\'s storage, or the host\'s; Restore defaults forgets it', async () => {
  const mem = new Map();
  const storage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) };
  const s = createToolbarStore(null, { storage });
  assert.equal(await s.get(), null);
  await s.set({ format: ['bold'], insert: ['box'] });
  assert.equal(mem.get('draft-inator:toolbar'), '{"format":["bold"],"insert":["box"]}');
  assert.deepEqual(await s.get(), { format: ['bold'], insert: ['box'] });
  await s.set(null);
  assert.equal(mem.has('draft-inator:toolbar'), false, 'Restore defaults: nothing stored');
  assert.equal(await s.get(), null);
  mem.set('draft-inator:toolbar', '{not json'); assert.equal(await s.get(), null, 'a broken value reads as the defaults');
  // Storage off (private windows, a strict browser): kept for the page's life only.
  const off = createToolbarStore(null, { storage: { getItem() { throw new Error('off'); }, setItem() { throw new Error('off'); }, removeItem() { throw new Error('off'); } } });
  assert.equal(await off.set({ format: ['bold'] }), false);
  assert.deepEqual(await off.get(), { format: ['bold'] });
  // The host's own store (a profile on its server), checked the same way.
  let kept = 'unset';
  const host = createToolbarStore({ get: async () => ({ format: ['italic', 'zzz'] }), set: async v => { kept = v; } });
  assert.deepEqual(await host.get(), { format: ['italic'] });
  await host.set(null); assert.equal(kept, null);
  const broken = createToolbarStore({ get() { throw new Error('down'); }, set() { throw new Error('down'); } });
  assert.equal(await broken.get(), null); assert.equal(await broken.set({ format: [] }), false);
});

test('the view row: the View menu\'s commands, each that can be a button, in the menu\'s order', () => {
  assert.deepEqual(FAMILIES, ['view', 'format', 'insert']);
  // Customize toolbar… at the View menu's top level (not in a submenu), and a button at the view row's end.
  assert.equal(show(layoutFor('view', 'menu')),
    'arrangement page-layout | page-settings | zoom[zoom-in zoom-out zoom-reset] | focus-mode | tidy grammarly | show-resolved preview-comments | plain proofread | palette | toolbar toolbar-customize');
  assert.equal(show(layoutFor('view', 'row')), 'arrangement web pages annotated | page-settings | zoom[zoom-in zoom-out zoom-reset] | focus-mode | tidy | show-resolved preview-comments | plain proofread | palette | toolbar-customize');
  assert.deepEqual(defaultToolbarLayout().view, ['arrangement', 'web', 'pages', 'annotated', '|', 'page-settings', '|', 'zoom', '|', 'focus-mode', '|', 'tidy', '|', 'show-resolved', 'preview-comments', '|', 'plain', 'proofread', '|', 'palette', '|', 'toolbar-customize']);
  assert.equal(commandDef('toolbar-customize').label, 'Customize toolbar…');
  assert.ok(!commandDef('toolbar-customize').menuOnly, 'Customize toolbar… can be a button (default on), and hidden in Customize toolbar');
  // Zoom is one control (a menu button), its steps never buttons of their own; Focus mode a toggle with its key.
  assert.ok(commandDef('zoom').menuButton && commandDef('arrangement').menuButton);
  for (const id of ['zoom-in', 'zoom-out', 'zoom-reset']) assert.ok(commandDef(id).menuOnly, id);
  assert.ok(commandDef('focus-mode').check && commandDef('focus-mode').toggle);
  assert.equal(commandDef('focus-mode').key, 'Shift+F');
  // Every View command is `view`: its key is never read as a letter in the text.
  for (const x of familyCommands('view')) assert.ok(commandDef(x.id).view, x.id);
  // What the editor doesn't offer is left out of both (no Tidy view, no comments, one arrangement, one page view).
  const has = id => !['tidy', 'show-resolved', 'preview-comments', 'arrangement', 'page-layout', 'web', 'pages', 'annotated', 'page-settings'].includes(id);
  assert.equal(show(layoutFor('view', 'row', { has })), 'zoom[zoom-in zoom-out zoom-reset] | focus-mode | plain proofread | palette | toolbar-customize');
  // Editable like the other rows, and a layout stored before the view row existed shows its defaults.
  assert.deepEqual(normalizeToolbarLayout({ view: ['palette', '|', 'focus-mode', 'zoom-in', 'toolbar', 'nope'] }).view, ['palette', '|', 'focus-mode']);
  assert.equal(show(rowLayout('view', { format: ['bold'], insert: ['box'] })), show(layoutFor('view', 'row')));
  assert.equal(show(rowLayout('view', { view: ['focus-mode', 'zoom'] })), 'focus-mode zoom[zoom-in zoom-out zoom-reset]');
  // Not in the context menu.
  assert.equal(contextPlace('focus-mode'), null);
  const reg = createCommandRegistry();
  assert.equal(reg.get('focus-mode').group, 'focus');
  assert.equal(reg.get('zoom-out').group, 'zoom');
  assert.equal(reg.get('palette').group, 'palette');
});

// The guard for the view row (Randal, 27 Dec 2026: "And automatically. But allowing the user to edit this."): every
// View command that can be a button reaches the view row by default and Customize…; the rest are the menu's only, on
// purpose; and the View menu as editor.js draws it holds every View command, from this one layout.
test('guard: every View command that can be a button is in the view row and in Customize…', () => {
  const choices = rowChoices('view'), shown = new Set(layoutFor('view', 'row').flatMap(g => g.items.map(i => i.id)));
  const menuOnly = new Set(['page-layout', 'zoom-in', 'zoom-out', 'zoom-reset', 'toolbar', 'grammarly']);
  for (const x of familyCommands('view')) {
    if (commandDef(x.id).menuOnly) { assert.ok(menuOnly.has(x.id), `${x.id} is menu-only on purpose`); continue; }
    assert.ok(shown.has(x.id), `${x.id} in the view row by default`);
    assert.ok(choices.some(c => c.id === x.id && c.shown), `${x.id} in Customize…`);
  }
  // Every View menu command is on the menu, and each button-able one on the row, except the three views (the menu's Layout ▸).
  const inMenu = new Set(layoutFor('view', 'menu').flatMap(g => g.items.flatMap(i => [i.id, ...(i.submenu || [])])));
  for (const x of familyCommands('view')) if (!['web', 'pages', 'annotated'].includes(x.id)) assert.ok(inMenu.has(x.id), `${x.id} in the View menu`);
  assert.deepEqual(compareSurfaces(layoutFor('view', 'menu'), layoutFor('view', 'row')), [], 'the row in the menu\'s order and groups');
  // editor.js has no View item of the registry's written by hand (the arrangements and page views are drawn from the host's).
  const src = fs.readFileSync(new URL('../src/editor/editor.js', import.meta.url), 'utf8');
  const ids = familyCommands('view').map(x => x.id.replace(/-/g, '\\-')).join('|');
  assert.doesNotMatch(src, new RegExp(`\\bmi\\('(${ids})'`));
  // The host can leave the row out; the toolbar is drawn from the rows shown.
  assert.match(src, /toolbarRows/);
  assert.match(src, /SHOWN_ROWS\.map\(row => \[row, el\('div', \{ class: 'di-row'/);
  assert.match(src, /rowOrder\(userToolbar\)/, 'the rows drawn in the writer\'s order, else the menubar\'s');
});

test('the view row and saved layouts: one from before the row shows its defaults; a button new to the row reaches a saved one', () => {
  const def = layoutList(layoutFor('view', 'row')).filter(id => id !== TOOLBAR_DIVIDER);
  // Saved on main (0.6.1, with `defaults`), before the view row: the row is its defaults.
  const before = normalizeToolbarLayout({ format: ['bold'], insert: ['box'], defaults: ['bold', 'box'] });
  assert.deepEqual(layoutList(rowLayout('view', before)), layoutList(layoutFor('view', 'row')));
  // Saved with the view row, Proofread taken out, before Command palette joined it: the palette arrives, Proofread stays out.
  const mine = layoutList(layoutFor('view', 'row')).filter(id => id !== 'proofread' && id !== 'palette');
  const saved = normalizeToolbarLayout({ view: mine, defaults: [...toolbarDefaults()].filter(id => id !== 'palette') });
  const got = layoutList(rowLayout('view', saved));
  assert.ok(got.includes('palette') && !got.includes('proofread'), got.join(' '));
  assert.ok(def.every(id => id === 'proofread' || got.includes(id)));
  // Saved now: every view default is known, so nothing is added back.
  assert.ok(toolbarDefaults().includes('focus-mode') && toolbarDefaults().includes('zoom'));
});

// Rows follow the menus (Randal, 30 Dec 2026: the View row sat below Format and Insert, while View comes first in the
// menubar). The rows' default order is read from MENUBAR_ORDER, the one definition, so they can't drift apart.
test('guard: the rows\' default order is the menubar\'s order', () => {
  const menus = MENUBAR_ORDER.map(m => m.toLowerCase());
  assert.deepEqual(ROWS, menus.filter(m => ROWS.includes(m)), 'each row where its menu is in the menubar');
  assert.deepEqual([...ROWS].sort(), Object.keys(LAYOUT).sort(), 'every family has a row, and a menu');
  for (const r of ROWS) assert.ok(MENUBAR_ORDER.includes(r[0].toUpperCase() + r.slice(1)), `${r} has a menu`);
  assert.equal(FAMILIES, ROWS);
  assert.deepEqual(Object.keys(defaultToolbarLayout()), ROWS);
  assert.deepEqual(rowOrder(null), ROWS);
  // editor.js draws the rows in rowOrder's order, never a list of its own.
  const src = fs.readFileSync(new URL('../src/editor/editor.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /\[\s*'(format|insert|view)'\s*,\s*'(format|insert|view)'/, 'no row order written by hand');
});

test('the rows\' order: a writer\'s is kept, and a row new since they saved it goes in where the default has it', () => {
  assert.deepEqual(rowOrder({ format: ['bold'] }), ['view', 'format', 'insert'], 'no order saved: the menubar\'s');
  assert.deepEqual(rowOrder({ order: ['insert', 'format', 'view'] }), ['insert', 'format', 'view']);
  // Saved before the view row existed (format then insert): the view row arrives first, where the default has it.
  assert.deepEqual(rowOrder({ order: ['insert', 'format'] }), ['view', 'insert', 'format']);
  assert.deepEqual(rowOrder({ order: ['format'] }), ['view', 'format', 'insert']);
  assert.deepEqual(rowOrder({ order: ['insert', 'view'] }), ['insert', 'view', 'format']);
  assert.deepEqual(rowOrder({ order: ['nope', 'insert', 'insert'] }), ['view', 'format', 'insert']);
  // Kept by normalizeToolbarLayout (unknown rows and repeats dropped), alone or with rows' buttons.
  assert.deepEqual(normalizeToolbarLayout({ order: ['insert', 'nope', 'view', 'insert'] }), { order: ['insert', 'view'] });
  assert.deepEqual(rowOrder(normalizeToolbarLayout({ order: ['insert', 'view', 'format'], view: ['palette'] })), ['insert', 'view', 'format']);
  assert.equal(normalizeToolbarLayout({ order: 'insert' }), null);
});

test('Customize toolbar… reaches a layout saved before it was a button, and stays out where the writer took it out', () => {
  // Saved with the view row before Customize toolbar… joined it: the button arrives at the row's end.
  const before = normalizeToolbarLayout({ view: ['focus-mode', '|', 'palette'], defaults: toolbarDefaults().filter(id => id !== 'toolbar-customize') });
  assert.deepEqual(layoutList(rowLayout('view', before)), ['focus-mode', '|', 'palette', '|', 'toolbar-customize']);
  // Taken out since: it stays out.
  const out = normalizeToolbarLayout({ view: ['focus-mode', '|', 'palette'], defaults: toolbarDefaults() });
  assert.deepEqual(layoutList(rowLayout('view', out)), ['focus-mode', '|', 'palette']);
});
