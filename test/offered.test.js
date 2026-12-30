// What the editor offers, from its options (src/editor/offered.js): Insert items and arrangements a host turns off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INSERT_ITEMS, LAYOUT_IDS, resolveInsert, hiddenCommands, resolveLayouts, pickLayout, layoutShortcut, layoutKeyNames, toggleLayout, toggleLabel, shownBlocks } from '../src/editor/offered.js';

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
  assert.deepEqual([...hiddenCommands(resolveInsert({ insert: { align: false } }))], ['align', 'align-left', 'align-center', 'align-right', 'align-none'], 'the Align button and Format → Align ▸ too');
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

// The arrangement keys (Randal, 25 Dec 2026): ⌘\ toggles Write only and the two panes; ⌥⌘1 to ⌥⌘4 choose one.
test('layoutShortcut: ⌘\\ and ⌥⌘1–4 on a Mac, Ctrl+\\ and Ctrl+Alt+1–4 elsewhere; AltGr and Shift left alone', () => {
  const mac = (k, more = {}) => layoutShortcut({ metaKey: true, ...k, ...more }, true);
  const pc = (k, more = {}) => layoutShortcut({ ctrlKey: true, ...k, ...more }, false);
  assert.deepEqual(mac({ key: '\\', code: 'Backslash' }), { toggle: true });
  assert.deepEqual(pc({ key: '\\', code: 'Backslash' }), { toggle: true });
  assert.deepEqual(pc({ key: '#', code: 'Backslash' }), { toggle: true }, 'the physical key, whatever it types');
  assert.deepEqual(mac({ key: '\\', code: 'IntlBackslash' }), { toggle: true }, 'or a key that types \\');
  assert.deepEqual(['¡', '™', '£', '¢'].map((key, i) => mac({ key, code: 'Digit' + (i + 1), altKey: true })),
    LAYOUT_IDS.map(layout => ({ layout })), 'Option changes the key on a Mac: read the code');
  assert.deepEqual(pc({ key: '3', code: 'Digit3', altKey: true }), { layout: 'write' });
  assert.equal(pc({ key: '²', code: 'Digit2', altKey: true, altGraph: true }), null, 'AltGr+2 types ²');
  assert.equal(pc({ code: 'Digit5', altKey: true }), null);
  assert.equal(pc({ code: 'Numpad1', altKey: true }), null, 'not the number pad');
  assert.equal(mac({ key: '\\', code: 'Backslash', shiftKey: true }), null, '⇧⌘\\ is the text pane\'s matching bracket');
  assert.equal(mac({ key: '«', code: 'Backslash', altKey: true }), null, '⌥⌘\\ is the text pane\'s indent');
  assert.equal(mac({ key: '1', code: 'Digit1' }), null, '⌘1 is the browser\'s first tab');
  assert.equal(layoutShortcut({ ctrlKey: true, key: '\\', code: 'Backslash' }, true), null, 'Ctrl on a Mac is not ⌘');
  assert.equal(layoutShortcut({ metaKey: true, key: '\\', code: 'Backslash' }, false), null, 'the Windows key is not Ctrl');
  assert.equal(mac({ key: '\\', code: 'Backslash', ctrlKey: true }), null);
  assert.equal(layoutShortcut({ key: '\\', code: 'Backslash' }, true), null, 'a plain \\ is typing');
});

test('layoutKeyNames: as the menus show keys', () => {
  assert.deepEqual(layoutKeyNames(true), { split: '⌥⌘1', stacked: '⌥⌘2', write: '⌥⌘3', preview: '⌥⌘4', toggle: '⌘\\' });
  assert.deepEqual(layoutKeyNames(false), { split: 'Ctrl+Alt+1', stacked: 'Ctrl+Alt+2', write: 'Ctrl+Alt+3', preview: 'Ctrl+Alt+4', toggle: 'Ctrl+\\' });
});

test('toggleLayout: Side by side ↔ Write only; from Stacked or Preview only to Write only and back to the two panes', () => {
  const all = LAYOUT_IDS.slice();
  assert.equal(toggleLayout('split', all), 'write');
  assert.equal(toggleLayout('write', all), 'split', 'back to Side by side when no two-pane arrangement was used yet');
  assert.equal(toggleLayout('stacked', all, 'stacked'), 'write');
  assert.equal(toggleLayout('write', all, 'stacked'), 'stacked', 'Stacked → Write only → Stacked');
  assert.equal(toggleLayout('preview', all, 'stacked'), 'write');
  assert.equal(toggleLayout('write', all, 'split'), 'split', 'Preview only → Write only → the two panes used before');
  assert.equal(toggleLayout('write', all, 'preview'), 'split', 'back is only ever a two-pane arrangement');
  assert.equal(toggleLayout('write', all, 'nope'), 'split');
});

test('toggleLayout keeps to the layouts offered', () => {
  assert.equal(toggleLayout('write', ['write']), null, 'one arrangement: nowhere to go');
  assert.equal(toggleLayout('write', ['stacked', 'write'], 'split'), 'stacked', 'Side by side not offered: Stacked');
  assert.equal(toggleLayout('stacked', ['stacked', 'write']), 'write');
  assert.equal(toggleLayout('write', ['write', 'preview']), 'preview', 'no two panes: the other single pane');
  assert.equal(toggleLayout('preview', ['write', 'preview']), 'write');
  assert.equal(toggleLayout('split', ['split', 'preview']), 'preview', 'no Write only: Preview only takes its place');
  assert.equal(toggleLayout('preview', ['split', 'preview']), 'split');
  assert.equal(toggleLayout('stacked', ['split', 'stacked', 'preview'], 'stacked'), 'preview');
  assert.equal(toggleLayout('preview', ['split', 'stacked', 'preview'], 'stacked'), 'stacked');
  assert.equal(toggleLayout('split', ['split', 'stacked']), 'stacked', 'only two panes: flip between them');
  assert.equal(toggleLayout('stacked', ['split', 'stacked']), 'split');
  for (const offered of [['write', 'preview'], ['split', 'write'], ['stacked', 'preview'], ['split', 'stacked'], LAYOUT_IDS.slice()])
    for (const from of offered) for (const back of ['split', 'stacked']) {
      const to = toggleLayout(from, offered, back);
      assert.ok(offered.includes(to) && to !== from, `${from} in [${offered}] goes to an offered arrangement`);
    }
});

test('toggleLabel: what the toggle does, for the arrangements offered', () => {
  assert.equal(toggleLabel(LAYOUT_IDS.slice()), 'Show or hide the preview');
  assert.equal(toggleLabel(['split', 'preview']), 'Show or hide the text');
  assert.equal(toggleLabel(['split', 'stacked']), 'Side by side or stacked');
  assert.equal(toggleLabel(['write']), null);
});

test('the preview and status line speak only of blocks the editor has on (issue #201)', () => {
  const block = {};
  const notes = shownBlocks({ cite: null, figure: null, insert: resolveInsert({ insert: { citation: false, figure: false } }) });
  assert.deepEqual(notes, { citations: false, figures: false }, 'blocks: [] and Insert off: neither');
  assert.deepEqual(shownBlocks({ cite: block, figure: block, insert: resolveInsert({}) }), { citations: true, figures: true }, 'both on by default, even at zero');
  assert.deepEqual(shownBlocks({ cite: block, figure: block, insert: resolveInsert({ insert: { citation: false, figure: false } }) }),
    { citations: false, figures: false }, 'loaded, but Insert off and none in the text');
  assert.deepEqual(shownBlocks({ cite: block, figure: block, insert: resolveInsert({ insert: { citation: false, figure: false } }), citations: 2, figures: 1 }),
    { citations: true, figures: true }, 'Insert off, but some already written: still counted');
  assert.deepEqual(shownBlocks({ cite: null, figure: block, insert: resolveInsert({}), citations: 3 }), { citations: false, figures: true },
    'a block the page did not load (tags left as text) is never counted');
  assert.deepEqual(shownBlocks(), { citations: false, figures: false });
});
