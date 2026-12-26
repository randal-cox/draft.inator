// The command palette's logic (src/editor/palette.js): fuzzy matching and its scores, synonyms (commands.js,
// SYNONYMS), recently used first, the menu paths, the key, and that a command a host turned off is never listed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fold, fuzzyScore, matchCommand, paletteEntries, rankCommands, useRecent, createRecentStore, paletteShortcut, PATH_SEPARATOR } from '../src/editor/palette.js';
import { layoutFor, createCommandRegistry, SYNONYMS, COMMAND_DEFS } from '../src/editor/commands.js';
import { resolveInsert, hiddenCommands, resolveLayouts } from '../src/editor/offered.js';
import { resolveToolsMenu } from '../src/editor/tools-menu.js';

// The menus as the editor draws them, built the same way: Format and Insert from the registry's layout (what the
// editor doesn't offer left out), View's arrangements from `layouts`, Tools from `tools`.
function menusFor(o = {}) {
  const REG = createCommandRegistry(), off = hiddenCommands(resolveInsert(o));
  const has = id => !!REG.get(id) && !off.has(id);
  const fam = name => layoutFor(name, 'menu', { has }).flatMap(g => g.items.map(it => (it.submenu
    ? { submenu: { label: it.label, items: it.submenu.map(id => ({ id, label: REG.get(id).label })) } }
    : { id: it.id, label: REG.get(it.id).label, key: REG.get(it.id).key })));
  const layouts = resolveLayouts(o), tools = resolveToolsMenu(o);
  return [
    { name: 'View', items: [layouts.length > 1 && { submenu: { label: 'Arrangement', items: layouts.map(l => ({ id: 'layout-' + l, label: l })) } },
      { id: 'plain', label: 'Plain: just the text' }].filter(Boolean) },
    { name: 'Format', items: fam('format') },
    { name: 'Insert', items: fam('insert') },
    { name: 'Tools', items: [tools.count && { id: 'count', label: 'Count…' }, ...tools.items.map(t => ({ id: 'tool-' + t.id, label: t.label }))].filter(Boolean) }
  ].filter(m => m.items.length);
}
const top = (entries, q, recent = []) => rankCommands(entries, q, recent)[0]?.id;

test('folding: case, accents, and the menu’s ellipsis', () => {
  assert.equal(fold('Équation…'), 'equation');
  assert.equal(fold('  Plain:  just the TEXT '), 'plain just the text');
});

test('fuzzy scores, best first: whole, start, word start, inside, initials, letters in order', () => {
  const s = q => fuzzyScore(q, 'Compare versions');
  assert.equal(s('compare versions'), 100);
  assert.equal(s('comp'), 90);
  assert.equal(s('vers'), 79);   // 80, less one for the second word
  assert.equal(s('ersion'), 60);
  assert.equal(s('cv'), 55);
  const letters = s('cmpvrs');
  assert.ok(letters > 0 && letters <= 50, String(letters));
  assert.equal(s('xyz'), 0);
  assert.equal(s(''), 0);
  assert.ok(fuzzyScore('tbl', 'Table') > fuzzyScore('tbl', 'Stop wrapping (a table later)'));
});

test('a query of several words needs each word to match', () => {
  const e = { label: 'Page break', path: ['Insert', 'Break'], synonyms: [] };
  assert.equal(matchCommand('page break', e), 100);
  assert.ok(matchCommand('insert page', e) > 0);
  assert.equal(matchCommand('page zebra', e), 0);
});

test('synonyms: "hr" and "line" find Horizontal rule, "word" finds Count, "maths" finds Equation', () => {
  const entries = paletteEntries(menusFor({ math: true }));
  assert.equal(top(entries, 'hr'), 'rule');
  assert.equal(top(entries, 'line'), 'rule');
  assert.equal(top(entries, 'word'), 'count');
  assert.equal(top(entries, 'maths'), 'equation');
  assert.equal(top(entries, 'image'), 'figure');
  // Every synonym is for a command the editor has, or one of the menubar's own.
  const ids = new Set(COMMAND_DEFS.map(d => d.id));
  for (const id of ['rule', 'count', 'equation', 'find', 'palette']) assert.ok(SYNONYMS[id], id);
  assert.ok(Object.keys(SYNONYMS).filter(id => ids.has(id)).length > 20);
});

test('entries: each once, with its menu path, key, and synonyms; submenus in the path', () => {
  const entries = paletteEntries(menusFor());
  const page = entries.find(e => e.id === 'break-page');
  assert.deepEqual(page.path, ['Insert', 'Break']);
  assert.equal(page.pathText, ['Insert', 'Break', 'Page break'].join(PATH_SEPARATOR));
  assert.equal(page.pathText, 'Insert ▸ Break ▸ Page break');
  assert.equal(entries.find(e => e.id === 'bold').key, 'B');
  assert.ok(entries.find(e => e.id === 'rule').synonyms.includes('hr'));
  assert.equal(new Set(entries.map(e => e.id)).size, entries.length);
  // Menu-only commands are there (Heading 1, Code block, Column break), and Tools items.
  for (const id of ['h1', 'codeblock', 'break-column', 'count']) assert.ok(entries.some(e => e.id === id), id);
});

test('a disabled command is listed, with its reason; the reason only when disabled', () => {
  const entries = paletteEntries([{ name: 'Insert', items: [{ id: 'edit', label: 'Edit the block at the cursor', disabled: true, reason: 'put the cursor in a block' },
    { id: 'table', label: 'Table', reason: 'ignored' }] }]);
  assert.deepEqual(entries.map(e => [e.id, e.disabled, e.reason]), [['edit', true, 'put the cursor in a block'], ['table', false, '']]);
});

test('host options: what a host turns off is never listed', () => {
  const all = paletteEntries(menusFor()).map(e => e.id);
  const some = paletteEntries(menusFor({ insert: { rule: false, break: false, table: false } })).map(e => e.id);
  for (const id of ['rule', 'break-page', 'break-column', 'break-section', 'break-wrap', 'table']) { assert.ok(all.includes(id), id); assert.ok(!some.includes(id), id); }
  assert.ok(!paletteEntries(menusFor({ insert: false })).some(e => ['footnote', 'box', 'rule'].includes(e.id)));
  // One arrangement: no Arrangement submenu, so none of its items.
  assert.ok(!paletteEntries(menusFor({ layouts: ['write'] })).some(e => e.id.startsWith('layout-')));
  assert.equal(paletteEntries(menusFor({ layouts: ['write', 'preview'] })).filter(e => e.id.startsWith('layout-')).length, 2);
  // Tools: Count… off, and a host's own tool on.
  const tools = paletteEntries(menusFor({ tools: { count: false, items: [{ id: 'readability', label: 'Readability…', run() {} }] } })).map(e => e.id);
  assert.ok(!tools.includes('count'));
  assert.ok(tools.includes('tool-readability'));
  // Never matched, whatever the query.
  assert.ok(!rankCommands(paletteEntries(menusFor({ insert: { rule: false } })), 'hr').some(e => e.id === 'rule'));
  // And `hidden` leaves out ids whatever the menus hold.
  assert.ok(!paletteEntries(menusFor(), { hidden: new Set(['bold']) }).some(e => e.id === 'bold'));
});

test('recently used first: with no query, in recency order; with one, a lift among equals', () => {
  const entries = paletteEntries(menusFor());
  const empty = rankCommands(entries, '', ['count', 'table']);
  assert.deepEqual(empty.slice(0, 2).map(e => e.id), ['count', 'table']);
  assert.ok(empty[0].recent && !empty[2].recent);
  assert.equal(empty.length, entries.length);
  // "break" matches the four breaks equally by their path; the recent one leads.
  const before = rankCommands(entries, 'break').map(e => e.id);
  const after = rankCommands(entries, 'break', ['break-wrap']).map(e => e.id);
  assert.notEqual(before[0], 'break-wrap');
  assert.equal(after[0], 'break-wrap');
  // A recent command never outranks a far better match.
  assert.equal(top(entries, 'table', ['bold']), 'table');
});

test('the recent list: first, no repeats, at most eight, kept in storage or memory', () => {
  assert.deepEqual(useRecent(['a', 'b', 'c'], 'b'), ['b', 'a', 'c']);
  assert.equal(useRecent(Array.from({ length: 20 }, (_, i) => 'c' + i), 'x').length, 8);
  const mem = new Map(), storage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const r = createRecentStore({ storage });
  r.use('table'); r.use('bold'); r.use('table');
  assert.deepEqual(r.get(), ['table', 'bold']);
  assert.deepEqual(createRecentStore({ storage }).get(), ['table', 'bold']);
  const off = createRecentStore({ storage: { getItem() { throw new Error('off'); }, setItem() { throw new Error('off'); } } });
  off.use('count');
  assert.deepEqual(off.get(), ['count']);
  mem.set('draft-inator:palette-recent', 'not json');
  assert.deepEqual(createRecentStore({ storage }).get(), []);
});

test('the key: ⌘/ on a Mac, Ctrl+/ elsewhere; not with Alt, nor the other platform’s modifier', () => {
  assert.equal(paletteShortcut({ key: '/', code: 'Slash', metaKey: true }, true), true);
  assert.equal(paletteShortcut({ key: '/', code: 'Slash', ctrlKey: true }, false), true);
  assert.equal(paletteShortcut({ key: '/', code: 'Slash', ctrlKey: true }, true), false);
  assert.equal(paletteShortcut({ key: '/', code: 'Slash', metaKey: true, altKey: true }, true), false);
  assert.equal(paletteShortcut({ key: 'p', code: 'KeyP', metaKey: true, shiftKey: true }, true), false);
  // "/" typed with Shift on a layout that has it there (Shift+7) still counts.
  assert.equal(paletteShortcut({ key: '/', code: 'Digit7', ctrlKey: true, shiftKey: true }, false), true);
});
