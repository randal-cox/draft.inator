// The text's context menu (context-menu.js): which items it holds where it was opened, the registry and the option
// other features and hosts add items through, and removing a chip (only its own bytes, and a space or blank line).
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONTEXT_ITEMS, CONTEXT_KINDS, CONTEXT_SUBMENUS, RESERVED_CONTEXT, createContextItems, resolveContextMenu, contextOf, contextMenuItems, removeChip, lineContext, lineFormat } from '../src/editor/context-menu.js';
import { findTables } from '../src/editor/tables.js';
import { findBoxes } from '../src/editor/box.js';
import { codeFinder } from '../src/editor/numbering.js';

const ALL = { cut: true, copy: true, paste: true, copyTag: true, citation: true, reference: true, footnote: true, box: true, align: true, equation: true, figure: true, table: true, break: true, move: true, find: false, count: true };
// The menu as a string: '|' a separator, a submenu as id[…], a checked item with ✓.
const show = l => l.map(x => (x === 'separator' ? '|' : x.submenu ? `${x.id}[${show(x.submenu)}]` : x.id + (x.checked ? '✓' : ''))).join(' ');
const menu = (ctx, added) => show(contextMenuItems(ctx, added));
const ids = (ctx, added) => contextMenuItems(ctx, added).map(x => (x === 'separator' ? '|' : x.id));
const sub = (ctx, id) => { const s = contextMenuItems(ctx).find(x => x.id === id); return s ? show(s.submenu) : null; };
// The line an offset is on, as the editor finds it.
const lineOf = (text, at) => lineContext(text, at, { tables: findTables(text), boxes: findBoxes(text).boxes, inCode: codeFinder(text) });

test('on a selection: Cut, Copy, Paste; Bold, Italic, Link; then Format ▸ and Insert ▸; then Count…', () => {
  assert.equal(menu({ kind: 'selection', has: ALL }),
    'cut copy paste | bold italic link | format[h1 h2 h3 normal✓ | underline strike sup sub | code | ul ol quote align[align-left align-center align-right align-none✓]] ' +
    'insert[equation figure table | footnote citation reference | break[break-page break-column break-section break-wrap] box] | count');
});

test('on a chip: that chip\'s Edit…, Remove, Copy tag, and Move, and nothing for text', () => {
  assert.deepEqual(ids({ kind: 'chip', has: ALL }), ['chip-edit', 'chip-remove', 'chip-copy', 'chip-move', '|', 'count']);
  // Move only in Tidy view (move: false in the plain text box); Copy tag only with a clipboard.
  assert.deepEqual(ids({ kind: 'chip', has: { ...ALL, move: false, copyTag: false } }), ['chip-edit', 'chip-remove', '|', 'count']);
});

test('on a footnote\'s chips: Edit… names where it goes; a note\'s marker, fixed to its note, has no Remove', () => {
  const labels = ctx => contextMenuItems(ctx).filter(i => i !== 'separator').map(i => i.label);
  assert.deepEqual(labels({ kind: 'chip', chip: { kind: 'footnote' }, has: ALL }), ['Go to note', 'Remove', 'Copy tag', 'Move', 'Count…']);
  // The editor gives a fixed chip move: false.
  assert.deepEqual(labels({ kind: 'chip', chip: { kind: 'footnote-def', fixed: true }, has: { ...ALL, move: false } }), ['Go to where it’s used', 'Copy tag', 'Count…']);
  assert.deepEqual(labels({ kind: 'chip', chip: { kind: 'citation' }, has: ALL }).slice(0, 2), ['Edit…', 'Remove']);
});

test('on empty text: Paste, then Insert ▸, then Format ▸ (the line\'s heading level, Quote, lists)', () => {
  assert.equal(menu({ kind: 'empty', has: ALL }),
    'paste | insert[equation figure table | footnote citation reference | break[break-page break-column break-section break-wrap] box] ' +
    'format[h1 h2 h3 normal✓ | ul ol quote align[align-left align-center align-right align-none✓]] | count');
});

test('on a ## heading: Format ▸ has Heading 2 checked; selected words in it still get Bold, Italic, and Link', () => {
  const t = 'Intro.\n\n## The bell tolls\n\nMore.';
  const at = t.indexOf('bell'), line = lineOf(t, at);
  assert.deepEqual(line, { heading: 2, list: null, quote: false, table: false, box: false, align: null, code: false });
  assert.equal(sub({ kind: 'empty', has: ALL, line }, 'format'), 'h1 h2✓ h3 normal | quote align[align-left align-center align-right align-none✓]');
  const sel = { kind: 'selection', has: ALL, line };
  assert.deepEqual(ids(sel).slice(0, 8), ['cut', 'copy', 'paste', '|', 'bold', 'italic', 'link', '|']);
  assert.equal(sub(sel, 'format'), 'h1 h2✓ h3 normal | underline strike sup sub | code | quote align[align-left align-center align-right align-none✓]');
  // Lists, and blocks of lines (a figure, a box, a table, a break), don't go in a heading.
  assert.equal(sub(sel, 'insert'), 'equation | footnote citation reference');
  assert.equal(lineOf('# One', 2).heading, 1);
  assert.equal(lineOf('###### Six', 2).heading, 6);
  assert.equal(lineOf('#hashtag', 2).heading, 0, 'no space: not a heading');
});

test('in a list item: the list checked, no headings, no blocks of lines', () => {
  const t = 'Some:\n\n- one\n- two\n\n1. first\n';
  const ul = lineOf(t, t.indexOf('two')), ol = lineOf(t, t.indexOf('first'));
  assert.equal(ul.list, 'ul'); assert.equal(ol.list, 'ol');
  assert.equal(sub({ kind: 'empty', has: ALL, line: ul }, 'format'), 'ul✓ ol quote align[align-left align-center align-right align-none✓]');
  assert.equal(sub({ kind: 'selection', has: ALL, line: ol }, 'format'), 'underline strike sup sub | code | ul ol✓ quote align[align-left align-center align-right align-none✓]');
  assert.equal(sub({ kind: 'empty', has: ALL, line: ul }, 'insert'), 'equation | footnote citation reference');
});

test('in a quote: Quote checked; no headings, no box (boxes go at the top level)', () => {
  const t = '> A quoted line.\n';
  const line = lineOf(t, 4);
  assert.equal(line.quote, true);
  assert.equal(sub({ kind: 'empty', has: ALL, line }, 'format'), 'ul ol quote✓ align[align-left align-center align-right align-none✓]');
  assert.ok(!sub({ kind: 'empty', has: ALL, line }, 'insert').includes('box'));
});

test('in a table: no Table inside a table, no headings, lists, or quote; in a box: no Box inside a box', () => {
  const t = 'Before.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n{box note}\nInside.\n{box end}\n';
  const row = lineOf(t, t.indexOf('| 1')), inBox = lineOf(t, t.indexOf('Inside'));
  assert.equal(row.table, true); assert.equal(inBox.box, true); assert.equal(inBox.table, false);
  assert.equal(sub({ kind: 'empty', has: ALL, line: row }, 'format'), null, 'nothing in Format ▸ fits a table row on empty text: left out');
  assert.equal(sub({ kind: 'empty', has: ALL, line: row }, 'insert'), 'equation | footnote citation reference');
  assert.equal(sub({ kind: 'selection', has: ALL, line: row }, 'format'), 'underline strike sup sub | code');
  const boxIns = sub({ kind: 'empty', has: ALL, line: inBox }, 'insert');
  assert.ok(!boxIns.includes('box') && boxIns.includes('table') && boxIns.includes('figure'), boxIns);
  assert.equal(sub({ kind: 'empty', has: ALL, line: inBox }, 'format'), 'h1 h2 h3 normal✓ | ul ol quote align[align-left align-center align-right align-none✓]');
});

test('in code: no formatting and nothing inserted; Paste and the end stay', () => {
  const t = 'Text.\n\n```\nlet x = 1;\n```\n';
  const line = lineOf(t, t.indexOf('let'));
  assert.equal(line.code, true);
  assert.equal(menu({ kind: 'selection', has: ALL, line }), 'cut copy paste | count');
});

test('less, not everything: what the editor doesn\'t offer, or the browser doesn\'t allow, is left out (no broken items)', () => {
  const none = { ...ALL, cut: false, copy: false, paste: false, copyTag: false, reference: false, equation: false, citation: false, figure: false, break: false };
  assert.equal(menu({ kind: 'selection', has: none }), 'bold italic link | format[h1 h2 h3 normal✓ | underline strike sup sub | code | ul ol quote align[align-left align-center align-right align-none✓]] insert[table | footnote | box] | count');
  assert.equal(menu({ kind: 'empty', has: { ...none, footnote: false, table: false, box: false, count: false }, line: { table: true } }), '');
  assert.equal(menu({ kind: 'empty', has: { ...none, count: false, find: true } }), 'insert[table | footnote | box] format[h1 h2 h3 normal✓ | ul ol quote align[align-left align-center align-right align-none✓]] | find');
  assert.deepEqual(ids({ kind: 'empty', has: { ...ALL, find: true } }).slice(-3), ['|', 'find', 'count'], 'Find… then Count…, always last');
  // Never a separator at either end, or two together, at the top or in a submenu.
  const ok = l => { const x = l.map(y => (y === 'separator' ? '|' : y)); return x[0] !== '|' && x[x.length - 1] !== '|' && !x.some((y, i) => y === '|' && x[i + 1] === '|') && l.every(y => !y.submenu || ok(y.submenu)); };
  for (const kind of CONTEXT_KINDS) for (const has of [ALL, none, {}]) for (const line of [{}, { heading: 2 }, { list: 'ul' }, { table: true }, { box: true }, { code: true }]) {
    assert.ok(ok(contextMenuItems({ kind, has, line })), `${kind} ${JSON.stringify(line)}: ${menu({ kind, has, line })}`);
  }
});

test('Format ▸ changes only the line\'s marks: Heading 3 on a ## line, Normal text, and twice changes nothing more', () => {
  const t = 'Intro.\n\n## The bell {cite bell-1992 | cue:"Bell" | odd:"kept"} tolls\n\nMore.';
  const at = t.indexOf('bell');
  const apply = (x, r) => x.slice(0, r.start) + r.text + x.slice(r.end);
  const r3 = lineFormat(t, at, at, 3), t3 = apply(t, r3);
  assert.equal(t3, t.replace('## The', '### The'));
  assert.equal(r3.start + r3.select[0], at + 1, 'the caret stays on its word');
  assert.equal(apply(t3, lineFormat(t3, at + 1, at + 1, 3)), t3, 'a second pass changes nothing');
  const t0 = apply(t3, lineFormat(t3, at, at, 0));
  assert.equal(t0, t.replace('## The', 'The'));
  assert.equal(apply(t0, lineFormat(t0, at, at, 0)), t0);
  assert.equal(apply(t0, lineFormat(t0, at - 3, at - 3, 2)), t, 'and back');
  // A selection across lines: each line, blank lines left alone; a selection ending at a line's start doesn't take it.
  const two = 'One\n\nTwo\nThree';
  assert.equal(apply(two, lineFormat(two, 0, 8, 1)), '# One\n\n# Two\nThree');
  // Toggles: on, and off again where every line has it; a list item of the other kind changes kind.
  const l = 'a\nb';
  const ul = apply(l, lineFormat(l, 0, 3, 'ul'));
  assert.equal(ul, '- a\n- b');
  assert.equal(apply(ul, lineFormat(ul, 0, ul.length, 'ol')), '1. a\n2. b');
  assert.equal(apply(ul, lineFormat(ul, 0, ul.length, 'ul')), l);
  const q = apply('Said.', lineFormat('Said.', 2, 2, 'quote'));
  assert.equal(q, '> Said.');
  assert.equal(apply(q, lineFormat(q, 3, 3, 'quote')), 'Said.');
  assert.equal(apply('* star', lineFormat('* star', 3, 3, 'ul')), 'star', 'a * item counts as bulleted: off');
});

test('every item has an icon the editor draws, and a label', () => {
  // Every item has a label; every top-level and Format ▸ or Insert ▸ item an icon (Break ▸'s are words, as in the menubar).
  for (const it of CONTEXT_ITEMS) { assert.ok(it.label && (it.icon || it.menu === 'break'), it.id); assert.equal(typeof it.when, 'function'); }
  for (const it of CONTEXT_ITEMS.filter(i => i.role !== 'menuitem')) assert.equal(typeof it.checked, 'function', it.id);
  assert.deepEqual(RESERVED_CONTEXT, [...CONTEXT_ITEMS.map(i => i.id), ...CONTEXT_SUBMENUS.map(i => i.id)]);
});

test('the registry: other features add items (comments: Comment… on a selection), shown before Find… and Count…', () => {
  const reg = createContextItems();
  const off = reg.add({ id: 'comment', label: 'Comment…', icon: 'comment', when: ctx => ctx.kind === 'selection', run() {} });
  reg.add({ id: 'open-thread', label: 'Open comment thread', when: ctx => ctx.inComment, run() {} });
  // Its slot: at the top, after Format ▸ and Insert ▸, before Count….
  assert.deepEqual(ids({ kind: 'selection', has: ALL }, reg.list()).slice(-6), ['format', 'insert', '|', 'comment', '|', 'count']);
  assert.throws(() => reg.add({ id: 'insert', label: 'X', run() {} }), /editor’s own/, 'a submenu\'s id is taken too');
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

test('Stop wrapping: in Insert ▸ Break ▸ always, and at the top as Stop wrapping here only just after a floated figure or box', () => {
  assert.match(sub({ kind: 'empty', has: ALL }, 'insert'), /break\[break-page break-column break-section break-wrap\]/);
  assert.ok(!ids({ kind: 'empty', has: ALL }).includes('wrap-here'), 'not offered at the top elsewhere');
  assert.deepEqual(ids({ kind: 'empty', has: ALL, afterFloat: true }).slice(0, 5), ['paste', '|', 'wrap-here', 'insert', 'format']);
  const it = contextMenuItems({ kind: 'empty', has: ALL, afterFloat: true }).find(x => x.id === 'wrap-here');
  assert.equal(it.label, 'Stop wrapping here');
  // Only at a caret, only where breaks are offered, and not in a heading, a list, a quote, a table, or code.
  assert.ok(!ids({ kind: 'selection', has: ALL, afterFloat: true }).includes('wrap-here'));
  assert.ok(!ids({ kind: 'empty', has: { ...ALL, break: false }, afterFloat: true }).includes('wrap-here'));
  assert.ok(!ids({ kind: 'empty', has: ALL, afterFloat: true, line: { heading: 2 } }).includes('wrap-here'));
});
