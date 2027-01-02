// A host's own toolbar buttons and menu items (src/editor/toolbar.js): what an item may say, its defaults, and where
// a menu of its own goes. Drawing them is checked in a browser (test/browser/host-hardening.check.cjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalizeToolbarItem, menuIndex, findMenu, isPathData, placeItem, TOOLBAR_ROWS, TOOLBAR_GROUPS, MENU_ORDER } from '../src/editor/toolbar.js';
import { createCommandRegistry, layoutFor, rowLayout, rowChoices, compareSurfaces, LAYOUT, MENUBAR_ORDER, ROWS } from '../src/editor/commands.js';

const onClick = () => {};

test('an item gets its defaults: a button in the insert row without a menu, none with one', () => {
  const a = normalizeToolbarItem({ id: 'count', label: ' Word count ', onClick });
  assert.equal(a.row, 'insert');
  assert.equal(a.menu, null);
  assert.equal(a.group, 'host');
  assert.equal(a.label, 'Word count');
  assert.equal(a.showLabel, true, 'no icon: the label is shown');
  const b = normalizeToolbarItem({ id: 'count', label: 'Word count', icon: 'table', menu: 'Tools', onClick });
  assert.equal(b.row, false);
  assert.equal(b.menu, 'Tools');
  assert.equal(b.showLabel, false);
  const c = normalizeToolbarItem({ id: 'c', label: 'C', icon: 'table', menu: 'Tools', row: 'format', group: 'lists', showLabel: true, key: 'Shift+L', onClick });
  assert.deepEqual([c.row, c.group, c.showLabel, c.key], ['format', 'lists', true, 'Shift+L']);
});

test('a bad item is refused with a TypeError that says why', () => {
  const bad = [
    null, {}, { id: 'a b', label: 'X', onClick }, { id: 'a', label: '', onClick }, { id: 'a', label: 'X' },
    { id: 'a', label: 'X', onClick, isEnabled: true }, { id: 'a', label: 'X', onClick, row: 'side' },
    { id: 'a', label: 'X', onClick, row: false }, { id: 'a', label: 'X', onClick, glyph: 'long' },
    { id: 'a', label: 'X', onClick, group: 'a group' }, { id: 'a', label: 'X', onClick, menu: ' ' },
    { id: 'a', label: 'X', onClick, row: 'format', menu: 'Insert' }
  ];
  for (const item of bad) assert.throws(() => normalizeToolbarItem(item), TypeError, JSON.stringify(item));
});

test('a new menu goes in the menubar\'s order (File, Edit, View, Format, Insert, Tools); others last', () => {
  const now = ['File', 'View', 'Format', 'Insert'];
  assert.equal(menuIndex(now, 'Tools'), 4);
  assert.equal(menuIndex(now, 'Edit'), 1, 'Edit goes after File');
  assert.equal(menuIndex(now, 'Review'), 4);
  assert.equal(menuIndex([...now, 'Tools'], 'Review'), 5);
  assert.equal(menuIndex(['View', 'Insert'], 'File'), 0, 'a host File when the editor has none');
  assert.equal(findMenu(now, 'insert'), 'Insert');
  assert.equal(findMenu(now, 'Tools'), null);
  assert.equal(MENU_ORDER, MENUBAR_ORDER, 'one order, the command registry\'s');
});

test('icons are an icon name or SVG path data; the rows and groups are the command registry\'s', () => {
  assert.equal(isPathData('M4 12h16'), true);
  assert.equal(isPathData('m4 5 16 0z'), true);
  assert.equal(isPathData('table'), false);
  assert.equal(isPathData('M4 <script>'), false);
  assert.equal(TOOLBAR_ROWS, ROWS);
  for (const r of ROWS) assert.deepEqual(TOOLBAR_GROUPS[r], LAYOUT[r].map(g => g.id));
  assert.ok(TOOLBAR_GROUPS.insert.includes('edit') && TOOLBAR_GROUPS.insert.includes('host'));
});

// Host items go through the command registry (commands.js), as the editor's own Format and Insert commands do: one
// definition, and the rows, the menus, and Customize… all drawn from the one layout.
test('placeItem: a row button, its Format or Insert menu item, or a menu of its own', () => {
  const n = x => normalizeToolbarItem({ onClick, label: 'X', ...x });
  assert.deepEqual(placeItem(n({ id: 'a' })), { family: 'insert', group: 'host', on: ['row'] });
  assert.deepEqual(placeItem(n({ id: 'a', row: 'insert', menu: 'insert', group: 'numbered' })), { family: 'insert', group: 'numbered', on: ['row', 'menu'] });
  assert.deepEqual(placeItem(n({ id: 'a', menu: 'Format' })), { family: 'format', group: 'host', on: ['menu'] });
  assert.deepEqual(placeItem(n({ id: 'a', row: 'format', group: 'mine', menu: 'Tools' })), { family: 'format', group: 'host', on: ['row'] }, 'a group of its own is the host group');
  assert.deepEqual(placeItem(n({ id: 'a', menu: 'Tools' })), { family: null, group: null, on: [] });
});

test('a host item in the registry: in the rows and menus where its place says, run through REG.run with its isEnabled, and removed again', () => {
  const ran = [];
  const reg = createCommandRegistry();
  let enabled = true;
  const item = normalizeToolbarItem({ id: 'Count_words', label: 'Count words', row: 'insert', menu: 'Insert', onClick });
  const p = placeItem(item);
  reg.define({ id: 'host:' + item.id, label: item.label, host: item, run: () => ran.push(item.id), isEnabled: () => enabled }, p);
  const extra = reg.extra();
  const ids = groups => groups.map(g => g.items.map(i => i.id).join(' ')).join(' | ');
  assert.equal(ids(layoutFor('insert', 'row', { extra })), 'equation figure table | footnote citation reference comment | rule break-page space line-break box | host:Count_words | edit');
  assert.equal(ids(rowLayout('insert', null, { extra })), ids(layoutFor('insert', 'row', { extra })));
  assert.ok(rowChoices('insert', { extra }).some(c => c.id === 'host:Count_words' && c.shown), 'Customize… offers it');
  // The guard holds with it: the Insert menu and the insert row agree.
  assert.deepEqual(compareSurfaces(layoutFor('insert', 'menu', { extra }), layoutFor('insert', 'row', { extra })), []);
  reg.run('host:Count_words'); enabled = false; reg.run('host:Count_words');
  assert.deepEqual(ran, ['Count_words'], 'not run while isEnabled says no');
  // A menu-only item elsewhere (Tools) is a command too, in no layout.
  reg.define({ id: 'host:tidy', label: 'Tidy', run: () => ran.push('tidy') }, { family: null });
  assert.ok(!reg.extra().some(x => x.id === 'host:tidy'));
  reg.run('host:tidy'); assert.deepEqual(ran, ['Count_words', 'tidy']);
  assert.throws(() => reg.define({ id: 'host:tidy', label: 'Again' }, { family: null }), /already defined/);
  assert.equal(reg.remove('host:Count_words'), true);
  assert.equal(reg.get('host:Count_words'), null);
  assert.equal(ids(layoutFor('insert', 'row', { extra: reg.extra() })), 'equation figure table | footnote citation reference comment | rule break-page space line-break box | edit');
  assert.equal(reg.remove('bold'), false, 'never one of the editor\'s own');
  assert.ok(reg.get('bold'));
});

test('editor.js defines host items in the registry and draws their buttons from the layout, never by hand', () => {
  const src = fs.readFileSync(new URL('../src/editor/editor.js', import.meta.url), 'utf8');
  assert.match(src, /REG\.define\(\{ id: cmd,/);
  assert.match(src, /COMMANDS\[cmd\] = \(\) => REG\.run\(cmd\)/);
  assert.match(src, /REG\.remove\(entry\.cmd\)/);
  assert.doesNotMatch(src, /row\.querySelector\(`:scope > \.di-group/, 'no host group made by hand in a row');
});
