// What the editor offers, from its options (src/editor/offered.js): Insert items and arrangements a host turns off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INSERT_ITEMS, LAYOUT_IDS, resolveInsert, hiddenCommands, resolveLayouts, pickLayout } from '../src/editor/offered.js';

test('every Insert item is on unless the host turns it off', () => {
  assert.deepEqual(resolveInsert({}), Object.fromEntries(INSERT_ITEMS.map(k => [k, true])));
  const r = resolveInsert({ insert: { table: false, footnote: false, rule: false, break: false, other: false } });
  assert.deepEqual(INSERT_ITEMS.filter(k => !r[k]), ['table', 'footnote', 'rule', 'break']);
  assert.ok(INSERT_ITEMS.every(k => resolveInsert({ insert: false })[k] === false), 'insert: false turns them all off');
  assert.ok(resolveInsert({ insert: { table: 0 } }).table, 'only false turns one off');
});

test('the commands an item stands for: Break is every break, stop wrapping too; Box is Box…', () => {
  assert.deepEqual([...hiddenCommands(resolveInsert({ insert: { break: false, table: false } }))].sort(),
    ['break-column', 'break-page', 'break-section', 'break-wrap', 'table']);
  assert.deepEqual([...hiddenCommands(resolveInsert({ insert: { box: false } }))], ['box']);
  assert.equal(resolveInsert({ insert: false }).box, false);
  assert.equal(hiddenCommands(resolveInsert({})).size, 0);
});

test('layouts: only those given, in menu order; none known means all four', () => {
  assert.deepEqual(resolveLayouts({}), LAYOUT_IDS.slice());
  assert.deepEqual(resolveLayouts({ layouts: ['write'] }), ['write']);
  assert.deepEqual(resolveLayouts({ layouts: ['preview', 'write', 'nope'] }), ['write', 'preview']);
  assert.deepEqual(resolveLayouts({ layouts: ['nope'] }), LAYOUT_IDS.slice());
  assert.deepEqual(resolveLayouts({ layouts: 'write' }), LAYOUT_IDS.slice(), 'a list, not a string');
});

test('pickLayout: the first wanted arrangement that is offered, else the first offered', () => {
  assert.equal(pickLayout(['write'], ['split', 'write']), 'write');
  assert.equal(pickLayout(['write'], [null, 'split']), 'write');
  assert.equal(pickLayout(LAYOUT_IDS, ['stacked', 'split']), 'stacked');
});
