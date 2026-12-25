// The text's context menu (context-menu.js): which items it holds where it was opened, the registry and the option
// other features and hosts add items through, and removing a chip (only its own bytes, and a space or blank line).
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONTEXT_ITEMS, CONTEXT_KINDS, RESERVED_CONTEXT, createContextItems, resolveContextMenu, contextOf, contextMenuItems, removeChip } from '../src/editor/context-menu.js';

const ALL = { cut: true, copy: true, paste: true, copyTag: true, citation: true, reference: true, footnote: true, box: true, equation: true, figure: true, table: true, move: true, find: false, count: true };
const ids = (ctx, added) => contextMenuItems(ctx, added).map(x => (x === 'separator' ? '|' : x.id));

test('on a selection: clipboard, formatting, what points elsewhere, and a box; then Count…', () => {
  assert.deepEqual(ids({ kind: 'selection', has: ALL }),
    ['cut', 'copy', 'paste', '|', 'bold', 'italic', 'link', '|', 'citation', 'reference', 'footnote', 'box', '|', 'count']);
});

test('on a chip: that chip\'s Edit…, Remove, Copy tag, and Move, and nothing for text', () => {
  assert.deepEqual(ids({ kind: 'chip', has: ALL }), ['chip-edit', 'chip-remove', 'chip-copy', 'chip-move', '|', 'count']);
  // Move only in Tidy view (move: false in the plain text box); Copy tag only with a clipboard.
  assert.deepEqual(ids({ kind: 'chip', has: { ...ALL, move: false, copyTag: false } }), ['chip-edit', 'chip-remove', '|', 'count']);
});

test('on empty text: Paste, then the things to insert', () => {
  assert.deepEqual(ids({ kind: 'empty', has: ALL }), ['paste', '|', 'citation', 'reference', 'footnote', 'equation', 'figure', 'table', '|', 'count']);
});

test('less, not everything: what the editor doesn\'t offer, or the browser doesn\'t allow, is left out (no broken items)', () => {
  const none = { ...ALL, cut: false, copy: false, paste: false, copyTag: false, reference: false, equation: false, citation: false, figure: false };
  assert.deepEqual(ids({ kind: 'selection', has: none }), ['bold', 'italic', 'link', '|', 'footnote', 'box', '|', 'count']);
  assert.deepEqual(ids({ kind: 'empty', has: { ...none, footnote: false, table: false, count: false } }), []);
  assert.deepEqual(ids({ kind: 'empty', has: { ...none, count: false, find: true } }), ['footnote', 'table', '|', 'find']);
  assert.deepEqual(ids({ kind: 'empty', has: { ...ALL, find: true } }).slice(-3), ['|', 'find', 'count'], 'Find… then Count…, always last');
  // Never a separator at either end, or two together.
  for (const kind of CONTEXT_KINDS) for (const has of [ALL, none, {}]) {
    const l = ids({ kind, has });
    assert.ok(l[0] !== '|' && l[l.length - 1] !== '|' && !l.some((x, i) => x === '|' && l[i + 1] === '|'), `${kind}: ${l}`);
  }
});

test('every item has an icon the editor draws, and a label', () => {
  for (const it of CONTEXT_ITEMS) { assert.ok(it.icon && it.label, it.id); assert.equal(typeof it.when, 'function'); }
  assert.deepEqual(RESERVED_CONTEXT, CONTEXT_ITEMS.map(i => i.id));
});

test('the registry: other features add items (comments: Comment… on a selection), shown before Find… and Count…', () => {
  const reg = createContextItems();
  const off = reg.add({ id: 'comment', label: 'Comment…', icon: 'comment', when: ctx => ctx.kind === 'selection', run() {} });
  reg.add({ id: 'open-thread', label: 'Open comment thread', when: ctx => ctx.inComment, run() {} });
  assert.deepEqual(ids({ kind: 'selection', has: ALL }, reg.list()).slice(-5), ['box', '|', 'comment', '|', 'count']);
  assert.deepEqual(ids({ kind: 'empty', has: ALL, inComment: true }, reg.list()).slice(-3), ['open-thread', '|', 'count']);
  assert.ok(!ids({ kind: 'empty', has: ALL }, reg.list()).includes('comment'));
  off();
  assert.deepEqual(reg.list().map(i => i.id), ['open-thread']);
  reg.remove('open-thread');
  assert.deepEqual(reg.list(), []);
  assert.throws(() => reg.add({ id: 'count', label: 'X', run() {} }), /editor’s own/);
  assert.throws(() => reg.add({ id: 'Bad id', label: 'X', run() {} }), /lowercase/);
  assert.throws(() => reg.add({ id: 'x', label: 'X' }), /run/);
  reg.add({ id: 'x', label: 'X', run() {} });
  assert.throws(() => reg.add({ id: 'x', label: 'Y', run() {} }), /used twice/);
});

test('an added item whose when() throws is left out, not the whole menu', () => {
  const reg = createContextItems();
  reg.add({ id: 'boom', label: 'Boom', when() { throw new Error('no'); }, run() {} });
  assert.deepEqual(ids({ kind: 'empty', has: ALL }, reg.list()).slice(-1), ['count']);
});

test('the contextMenu option: false for the browser\'s own menu; items checked, bad ones said why', () => {
  assert.deepEqual(resolveContextMenu({ contextMenu: false }), { on: false, items: [], problems: [] });
  assert.deepEqual(resolveContextMenu({}), { on: true, items: [], problems: [] });
  const r = resolveContextMenu({ contextMenu: { items: [
    { id: 'define', label: 'Look up…', run() {} },
    { id: 'define', label: 'Again', run() {} },
    { id: 'cut', label: 'Mine', run() {} },
    { id: 'nolabel', run() {} },
    { id: 'when', label: 'W', when: 'yes', run() {} }] } });
  assert.deepEqual(r.items.map(i => i.id), ['define']);
  assert.equal(r.items[0].when({}), true, 'shown everywhere unless when() says otherwise');
  assert.equal(r.problems.length, 4);
  assert.match(resolveContextMenu({ contextMenu: { items: {} } }).problems[0], /list/);
});

test('where it was opened: a chip hit, a selection that is a chip or inside one, a caret in or before a chip', () => {
  const chips = [{ from: 10, to: 20, kind: 'citation' }];
  assert.equal(contextOf({ start: 3, end: 3, chips }).kind, 'empty');
  assert.equal(contextOf({ start: 3, end: 8, chips }).kind, 'selection');
  assert.equal(contextOf({ start: 3, end: 15, chips }).kind, 'selection', 'a selection across a chip is a selection');
  assert.equal(contextOf({ start: 10, end: 20, chips }).chip, chips[0]);
  assert.equal(contextOf({ start: 12, end: 14, chips }).kind, 'chip', 'a word picked inside the marker (a Mac right-click)');
  assert.equal(contextOf({ start: 10, end: 10, chips }).kind, 'chip', 'just before it (Tidy view\'s caret)');
  assert.equal(contextOf({ start: 15, end: 15, chips }).kind, 'chip', 'inside its text (the plain text box)');
  assert.equal(contextOf({ start: 20, end: 20, chips }).kind, 'empty', 'just after it');
  assert.equal(contextOf({ start: 3, end: 3, chips, hit: chips[0] }).chip, chips[0]);
});

const apply = (t, r) => t.slice(0, r.start) + r.text + t.slice(r.end);

test('Remove takes the chip and one space beside it, never more', () => {
  const C = '{cite bell-1992 | cue:"Bell 1992" | odd:"kept"}';
  const t = `The bell ${C} tolls. Water ${C}. Then\n${C} rings.`;
  const at = (n) => { let i = -1; for (let k = 0; k <= n; k++) i = t.indexOf(C, i + 1); return { from: i, to: i + C.length, kind: 'citation' }; };
  assert.equal(apply(t, removeChip(t, at(0))), `The bell tolls. Water ${C}. Then\n${C} rings.`);
  assert.equal(apply(t, removeChip(t, at(1))), `The bell ${C} tolls. Water. Then\n${C} rings.`, 'no space before the full stop');
  assert.equal(apply(t, removeChip(t, at(2))), `The bell ${C} tolls. Water ${C}. Then\nrings.`, 'at a line\'s start, the space after');
});

test('Remove on lines of their own: the lines and one blank line; a box\'s start or end takes both its lines', () => {
  const t = 'One.\n\n{break page}\n\nTwo.\n';
  const a = t.indexOf('{break'), chip = { from: a, to: a + '{break page}'.length, kind: 'break' };
  assert.equal(apply(t, removeChip(t, chip)), 'One.\n\nTwo.\n');
  const e = 'One.\n\n{break page}\n';
  assert.equal(apply(e, removeChip(e, { from: 6, to: 18, kind: 'break' })), 'One.\n');
  const b = 'Before.\n\n{box note}\nInside, kept.\n{/box}\n\nAfter.\n';
  const open = { from: b.indexOf('{box'), to: b.indexOf('{box') + '{box note}'.length, kind: 'box' };
  const close = { from: b.indexOf('{/box}'), to: b.indexOf('{/box}') + 6, kind: 'box-end' };
  assert.equal(apply(b, removeChip(b, open, { pair: close })), 'Before.\n\nInside, kept.\n\nAfter.\n');
  assert.equal(apply(b, removeChip(b, close, { pair: open })), 'Before.\n\nInside, kept.\n\nAfter.\n');
});
