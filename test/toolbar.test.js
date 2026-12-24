// A host's own toolbar buttons and menu items (src/editor/toolbar.js): what an item may say, its defaults, and where
// a menu of its own goes. Drawing them is checked in a browser (test/browser/host-hardening.check.cjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalizeToolbarItem, menuIndex, findMenu, isPathData, groupBefore, TOOLBAR_ROWS, TOOLBAR_GROUPS, MENU_ORDER } from '../src/editor/toolbar.js';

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
    { id: 'a', label: 'X', onClick, group: 'a group' }, { id: 'a', label: 'X', onClick, menu: ' ' }
  ];
  for (const item of bad) assert.throws(() => normalizeToolbarItem(item), TypeError, JSON.stringify(item));
});

test('a new menu goes in File, Edit, View, Insert, Format, Tools order; others last', () => {
  const now = ['File', 'View', 'Insert', 'Format'];
  assert.equal(menuIndex(now, 'Tools'), 4);
  assert.equal(menuIndex(now, 'Edit'), 1, 'Edit (pull request #106) goes after File');
  assert.equal(menuIndex(now, 'Review'), 4);
  assert.equal(menuIndex([...now, 'Tools'], 'Review'), 5);
  assert.equal(menuIndex(['View', 'Insert'], 'File'), 0, 'a host File when the editor has none');
  assert.equal(findMenu(now, 'insert'), 'Insert');
  assert.equal(findMenu(now, 'Tools'), null);
  assert.deepEqual(MENU_ORDER, ['File', 'Edit', 'View', 'Insert', 'Format', 'Tools']);
});

test('icons are an icon name or SVG path data; host groups go before Edit', () => {
  assert.equal(isPathData('M4 12h16'), true);
  assert.equal(isPathData('m4 5 16 0z'), true);
  assert.equal(isPathData('table'), false);
  assert.equal(isPathData('M4 <script>'), false);
  assert.equal(groupBefore('insert'), 'edit');
  assert.equal(groupBefore('format'), null);
  assert.deepEqual(TOOLBAR_ROWS, ['format', 'insert']);
  assert.ok(TOOLBAR_GROUPS.insert.includes('edit'));
});

test("the editor's rows name their groups as TOOLBAR_GROUPS does", () => {
  const src = fs.readFileSync(new URL('../src/editor/editor.js', import.meta.url), 'utf8');
  for (const g of [...TOOLBAR_GROUPS.format, ...TOOLBAR_GROUPS.insert]) assert.match(src, new RegExp(`'data-group': '${g}'`), g);
});
