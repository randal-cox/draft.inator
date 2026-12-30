// View → Customize toolbar… (toolbar-dialog.js): the list logic, without a browser. Reordering from the keyboard (the
// sortable-list pattern: Space picks a line up, the arrow keys move it, Space drops it, Escape puts it back), moving a
// line by dragging, where a dragged line lands, and a row's summary. The dialog itself is checked in a browser
// (test/browser/toolbar.check.cjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { reorderKey, moveItem, dropIndex, rowSummary, orderToKeep } from '../src/editor/toolbar-dialog.js';

const name = k => ({ b: 'Bold', i: 'Italic', d: 'Divider', q: 'Quote' })[k] || k;

test('moveItem: a line moved to its new place, the list itself untouched', () => {
  const list = ['a', 'b', 'c', 'd'];
  assert.deepEqual(moveItem(list, 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveItem(list, 3, 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(moveItem(list, 1, 1), list);
  assert.deepEqual(moveItem(list, 1, 99), ['a', 'c', 'd', 'b'], 'clamped to the end');
  assert.deepEqual(moveItem(list, 9, 0), list, 'no such line: unchanged');
  assert.deepEqual(list, ['a', 'b', 'c', 'd']);
});

test('dropIndex: a dragged line lands before the first line whose middle is below the pointer', () => {
  const mids = [10, 30, 50];
  assert.equal(dropIndex(mids, 0), 0);
  assert.equal(dropIndex(mids, 29), 1);
  assert.equal(dropIndex(mids, 31), 2);
  assert.equal(dropIndex(mids, 99), 3);
  assert.equal(dropIndex([], 5), 0);
});

test('keyboard: Space picks up, arrows move, Space drops, each announced', () => {
  let s = { order: ['b', 'i', 'd', 'q'], lifted: null };
  const press = (key, focus = 'i') => (s = reorderKey(s, key, focus, name));
  assert.equal(press('ArrowDown').handled, false, 'arrows do nothing until the line is picked up');
  assert.deepEqual(s.order, ['b', 'i', 'd', 'q']);
  press(' ');
  assert.equal(s.handled, true);
  assert.deepEqual(s.lifted, { key: 'i', origin: 1 });
  assert.match(s.message, /^Italic picked up, at 2 of 4\. Arrow keys to move it, Space to drop it, Escape to put it back\.$/);
  press('ArrowDown');
  assert.deepEqual(s.order, ['b', 'd', 'i', 'q']);
  assert.equal(s.message, 'Italic moved to 3 of 4.');
  press('End');
  assert.deepEqual(s.order, ['b', 'd', 'q', 'i']);
  press('ArrowDown');
  assert.deepEqual(s.order, ['b', 'd', 'q', 'i'], 'stays at the end');
  assert.equal(s.message, 'Italic is last, at 4 of 4.');
  press('Home');
  assert.deepEqual(s.order, ['i', 'b', 'd', 'q']);
  press('ArrowUp');
  assert.equal(s.message, 'Italic is first, at 1 of 4.');
  press('ArrowDown');
  press(' ');
  assert.equal(s.lifted, null);
  assert.deepEqual(s.order, ['b', 'i', 'd', 'q']);
  assert.equal(s.message, 'Italic dropped at 2 of 4.');
  // Enter drops too.
  press('Enter', 'd'); press('ArrowUp', 'd'); press('Enter', 'd');
  assert.deepEqual(s.order, ['b', 'd', 'i', 'q']);
  assert.equal(s.message, 'Divider dropped at 2 of 4.');
});

test('keyboard: Escape puts the line back where it was picked up, and only then is it handled', () => {
  let s = { order: ['b', 'i', 'd', 'q'], lifted: null };
  assert.equal(reorderKey(s, 'Escape', 'b', name).handled, false, 'Escape closes the dialog as usual when nothing is up');
  s = reorderKey(s, ' ', 'b', name);
  s = reorderKey(s, 'ArrowDown', 'b', name);
  s = reorderKey(s, 'ArrowDown', 'b', name);
  assert.deepEqual(s.order, ['i', 'd', 'b', 'q']);
  s = reorderKey(s, 'Escape', 'b', name);
  assert.equal(s.handled, true);
  assert.deepEqual(s.order, ['b', 'i', 'd', 'q']);
  assert.equal(s.lifted, null);
  assert.equal(s.message, 'Bold put back at 1 of 4.');
  assert.equal(reorderKey(s, 'Tab', 'b', name).handled, false, 'other keys pass');
  assert.equal(reorderKey(s, ' ', 'nope', name).handled, false, 'a line not in the list');
});

test('a row\'s summary counts its commands, not its dividers', () => {
  const items = [{ id: 'bold', on: true }, { id: '|', on: true }, { id: 'italic', on: true }, { id: 'h1', on: false }];
  assert.equal(rowSummary(items), '2 shown, 1 hidden');
  assert.equal(rowSummary([]), '0 shown, 0 hidden');
});

test('orderToKeep: the rows\' order kept only where the writer changed it', () => {
  assert.equal(orderToKeep(['view', 'format', 'insert'], ['view', 'format', 'insert']), null);
  assert.deepEqual(orderToKeep(['format', 'view', 'insert'], ['view', 'format', 'insert']), ['format', 'view', 'insert']);
  // Moving whole rows is the same sortable list as buttons (reorderKey), by row.
  let s = { order: ['view', 'format', 'insert'], lifted: null };
  s = reorderKey(s, ' ', 'insert', r => r + ' row');
  s = reorderKey(s, 'Home', 'insert', r => r + ' row');
  assert.deepEqual(s.order, ['insert', 'view', 'format']);
  assert.equal(s.message, 'insert row moved to 1 of 3.');
});
