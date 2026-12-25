// draft.inator: the text's context menu (right-click, Shift+F10, or the menu key). Which items it holds, decided by
// where it was opened: on a selection, on a chip (a citation, maths, a figure, a break, …), or on empty text. Pure
// (no window, no document), so Node tests it (test/context-menu.test.js); editor.js draws the menu with the menubar's
// own menu styles and runs the items.
//
// Randal (25 Dec 2026): "I realize I am hungering for a contextual menu for these sorts of things" (comments,
// citations, and so on). It shows less, not everything: what fits where it was opened, then Find… and Count….
//
// Other features add their own items through the registry (createContextItems: `add({ id, label, icon, when, run })`),
// as comments will ("Comment…" on a selection). Hosts add theirs with the `contextMenu` option:
//
//   contextMenu: false                                   no menu: the browser's own, as before
//   contextMenu: { items: [{ id: 'define', label: 'Look up…', when: ctx => ctx.kind === 'selection',
//                            run: (editor, ctx) => … }] }  the host's items, after the editor's, before Find… and Count…
//
// Holding Alt (Option on a Mac) while right-clicking always gives the browser's menu, with its spelling suggestions.

import { isLineChip } from './chip-move.js';

/** Where the menu was opened: on a selection, on a chip, or on empty text (a caret). */
export const CONTEXT_KINDS = Object.freeze(['selection', 'chip', 'empty']);

const ALL = ['selection', 'chip', 'empty'];
const on = (...kinds) => ctx => kinds.includes(ctx.kind);
const has = (name, ...kinds) => ctx => kinds.includes(ctx.kind) && !!ctx.has?.[name];

/**
 * The editor's own items, in the order they're shown, each in a section (a separator between sections). `icon` names
 * one of the editor's icons (or letters: B, I); `key` is the shortcut shown beside it, if any (a letter with ⌘ or
 * Ctrl, or a full name). `when(ctx)` decides whether it's there.
 */
export const CONTEXT_ITEMS = Object.freeze([
  // The clipboard: the Edit menu's Cut, Copy, and Paste, where the Edit menu has them (Paste only where the browser lets
  // a page read the clipboard); otherwise the items are left out.
  { id: 'cut', section: 'clipboard', label: 'Cut', icon: 'cut', key: 'X', when: has('cut', 'selection') },
  { id: 'copy', section: 'clipboard', label: 'Copy', icon: 'copy', key: 'C', when: has('copy', 'selection') },
  { id: 'paste', section: 'clipboard', label: 'Paste', icon: 'paste', key: 'V', when: has('paste', 'selection', 'empty') },
  // Formatting, on a selection.
  { id: 'bold', section: 'format', label: 'Bold', icon: 'bold', key: 'B', when: on('selection') },
  { id: 'italic', section: 'format', label: 'Italic', icon: 'italic', key: 'I', when: on('selection') },
  { id: 'link', section: 'format', label: 'Link', icon: 'link', key: 'K', when: on('selection') },
  // Inserting: what points elsewhere on a selection (after it, never in place of it), and the numbered things too on
  // empty text. Each only where the editor offers it (the insert option, the blocks, maths).
  { id: 'citation', section: 'insert', label: 'Citation…', icon: 'citation', when: has('citation', 'selection', 'empty') },
  { id: 'reference', section: 'insert', label: 'Cross-reference…', icon: 'reference', when: has('reference', 'selection', 'empty') },
  { id: 'footnote', section: 'insert', label: 'Footnote', icon: 'footnote', when: has('footnote', 'selection', 'empty') },
  { id: 'box', section: 'insert', label: 'Box…', icon: 'box', when: has('box', 'selection') },
  { id: 'equation', section: 'insert', label: 'Equation…', icon: 'equation', key: 'M', when: has('equation', 'empty') },
  { id: 'figure', section: 'insert', label: 'Figure…', icon: 'figure', when: has('figure', 'empty') },
  { id: 'table', section: 'insert', label: 'Table', icon: 'table', when: has('table', 'empty') },
  // On a chip: that chip's own actions.
  { id: 'chip-edit', section: 'chip', label: 'Edit…', icon: 'edit', when: on('chip') },
  { id: 'chip-remove', section: 'chip', label: 'Remove', icon: 'remove', when: on('chip') },
  { id: 'chip-copy', section: 'chip', label: 'Copy tag', icon: 'copy', when: has('copyTag', 'chip') },
  { id: 'chip-move', section: 'chip', label: 'Move', icon: 'move', key: 'Alt+Shift+Arrow', when: has('move', 'chip') },
  // Always at the end.
  { id: 'find', section: 'end', label: 'Find…', icon: 'find', key: 'F', when: has('find', ...ALL) },
  { id: 'count', section: 'end', label: 'Count…', icon: 'count', when: has('count', ...ALL) }
]);
/** Ids the editor's own items use, which other items can't take. */
export const RESERVED_CONTEXT = Object.freeze(CONTEXT_ITEMS.map(i => i.id));
// Where added items go: after the editor's own, before Find… and Count….
const SECTIONS = ['clipboard', 'format', 'insert', 'chip', 'more', 'end'];

const ID = /^[a-z][a-z0-9-]{0,39}$/;
const isFn = v => typeof v === 'function';

// One added item checked: { item } or { problem }.
function checkItem(it, where, taken) {
  const id = it && typeof it.id === 'string' ? it.id : '';
  const label = it && typeof it.label === 'string' ? it.label.trim() : '';
  if (!ID.test(id)) return { problem: `${where}: the id must be lowercase letters, numbers, and hyphens, starting with a letter.` };
  if (taken.has(id)) return { problem: `${where}: the id "${id}" is ${RESERVED_CONTEXT.includes(id) ? 'the editor’s own' : 'used twice'}.` };
  if (!label) return { problem: `${where} ("${id}"): needs a label.` };
  if (!isFn(it.run)) return { problem: `${where} ("${id}"): needs a run function.` };
  if (it.when !== undefined && !isFn(it.when)) return { problem: `${where} ("${id}"): when, if given, must be a function.` };
  return { item: { id, label, icon: typeof it.icon === 'string' ? it.icon : null, key: typeof it.key === 'string' ? it.key : null,
    section: 'more', when: it.when || (() => true), run: it.run } };
}

/**
 * A registry of added items (other features' and the host's), shown after the editor's own. `add(item)` takes
 * `{ id, label, icon?, key?, when?(ctx), run(ctx) }` and returns a function that takes it away again; a bad item
 * throws, saying why. `remove(id)`; `list()` gives them in the order added.
 */
export function createContextItems() {
  const items = new Map();
  return {
    add(it) {
      const r = checkItem(it, 'contextItems.add', new Set([...RESERVED_CONTEXT, ...items.keys()]));
      if (r.problem) throw new TypeError(r.problem);
      items.set(r.item.id, r.item);
      return () => { if (items.get(r.item.id) === r.item) items.delete(r.item.id); };
    },
    remove(id) { items.delete(id); },
    list() { return [...items.values()]; }
  };
}

/**
 * The `contextMenu` option, read: `{ on, items, problems }`. `false` turns the menu off (the browser's own stays);
 * `{ items }` are the host's, checked as Tools items are (an id of lowercase letters, numbers, and hyphens, not one of
 * the editor's, unique; a label; `run(editor, ctx)`; `when(ctx)` if given). Others are left out, and `problems` says
 * why (the editor writes them to the console).
 */
export function resolveContextMenu(o = {}) {
  if (o.contextMenu === false) return { on: false, items: [], problems: [] };
  const c = o.contextMenu && typeof o.contextMenu === 'object' ? o.contextMenu : {};
  const items = [], problems = [], taken = new Set(RESERVED_CONTEXT);
  if (c.items !== undefined && !Array.isArray(c.items)) problems.push('contextMenu.items should be a list of { id, label, run }.');
  for (const [k, it] of (Array.isArray(c.items) ? c.items : []).entries()) {
    const r = checkItem(it, `contextMenu.items[${k}]`, taken);
    if (r.problem) { problems.push(r.problem); continue; }
    taken.add(r.item.id);
    items.push(r.item);
  }
  return { on: true, items, problems };
}

/**
 * What the menu was opened on. `start`/`end` are the selection (equal for a caret); `chips` the chips in the text
 * ({ from, to, kind }); `hit` a chip the pointer was on (Tidy view knows it from the page), if any.
 * A chip: the one hit, the one the selection is exactly (or lies inside, as a word picked in the marker's text), or the
 * one the caret is in or just before. Otherwise a selection, or empty.
 * @returns {{ kind: 'selection'|'chip'|'empty', chip: object|null }}
 */
export function contextOf({ start, end, chips = [], hit = null }) {
  if (hit) return { kind: 'chip', chip: hit };
  const a = Math.min(start, end), z = Math.max(start, end);
  const chip = a === z ? chips.find(c => a >= c.from && a < c.to) : chips.find(c => a >= c.from && z <= c.to);
  if (chip) return { kind: 'chip', chip };
  return { kind: a === z ? 'empty' : 'selection', chip: null };
}

/**
 * The menu's items for a context, in order, with 'separator' between sections (never at either end, never two).
 * `ctx`: `{ kind, has: { cut, copy, paste, copyTag, citation, reference, footnote, box, equation, figure, table, move, find, count } }`
 * and whatever added items' `when` reads. `added`: added items (the registry's, then the host's). An added item whose
 * `when` throws is left out.
 * @returns {Array<object|'separator'>}
 */
export function contextMenuItems(ctx, added = []) {
  const shown = [...CONTEXT_ITEMS, ...added].filter(it => { try { return !!it.when(ctx); } catch { return false; } });
  const out = [];
  for (const s of SECTIONS) {
    const here = shown.filter(it => it.section === s);
    if (!here.length) continue;
    if (out.length) out.push('separator');
    out.push(...here);
  }
  return out;
}

const lineStart = (t, at) => t.lastIndexOf('\n', at - 1) + 1;
const lineEnd = (t, at) => { const z = t.indexOf('\n', at); return z < 0 ? t.length : z; };

/**
 * Remove a chip from the text, as one replacement `{ start, end, text }` (one Undo step). Only the chip's own bytes go,
 * and the space or blank line that would be left over: a chip in a line takes one space beside it with it (not two
 * left, not a space before punctuation); a chip on lines of its own (a break, a figure, a table) takes its lines and
 * one blank line. A box's start or end takes both of the box's lines (`pair`: the other one, { from, to }), keeping
 * the text between them.
 */
export function removeChip(text, chip, { pair = null } = {}) {
  const t = String(text);
  if (pair && (chip.kind === 'box' || chip.kind === 'box-end')) {
    const [first, last] = chip.from < pair.from ? [chip, pair] : [pair, chip];
    const a1 = lineStart(t, first.from), z1 = Math.min(t.length, lineEnd(t, first.to) + 1);
    const a2 = lineStart(t, last.from), z2 = Math.min(t.length, lineEnd(t, last.to) + 1);
    return { start: a1, end: z2, text: t.slice(z1, a2) };
  }
  if (isLineChip(t, chip)) {
    let a = lineStart(t, chip.from), z = lineEnd(t, chip.to);
    if (z < t.length) z++;   // its newline
    // And one blank line, so the paragraphs around it stay apart by one.
    if (t.slice(z, lineEnd(t, z)).trim() === '' && z < t.length) z = Math.min(t.length, lineEnd(t, z) + 1);
    else if (a > 0 && t.slice(lineStart(t, a - 1), a - 1).trim() === '') a = lineStart(t, a - 1);
    return { start: a, end: z, text: '' };
  }
  let a = chip.from, z = chip.to;
  const before = t[a - 1], after = t[z];
  if (before === ' ' && (after === undefined || after === ' ' || after === '\n' || /[.,;:!?)\]}”’»…]/.test(after))) a--;
  else if ((before === undefined || before === '\n') && after === ' ') z++;
  return { start: a, end: z, text: '' };
}
