// draft.inator: the text's context menu (right-click, Shift+F10, or the menu key). Which items it holds, decided by
// where it was opened: on a selection, on a chip (a citation, math, a figure, a break, …), or on empty text. Pure
// (no window, no document), so Node tests it (test/context-menu.test.js); editor.js draws the menu with the menubar's
// own menu styles and runs the items.
//
// Randal (25 Dec 2026): "I realize I am hungering for a contextual menu for these sorts of things" (comments,
// citations, and so on). It shows less, not everything: what fits where it was opened, then Find… and Count….
// His review: "When I select a ## heading, the contextual menu does not show things like that … Perhaps we have some
// frequently used things in the base of the menu and some submenus for insertions and so on." So the top holds the
// few things used most (Cut, Copy, Paste; Bold, Italic, Link), and Format ▸ and Insert ▸ the rest, as the menubar's
// submenus do. The menu knows the line it was opened on (lineContext): a heading's level is checked in Format ▸ and
// can be changed there (lineFormat), and what doesn't fit the line is left out (no Table in a table, no Box in a box).
//
// Other features add their own items through the registry (createContextItems: `add({ id, label, icon, when, run })`),
// as comments do ("Comment…" on a selection, "Open comment thread" in one). Hosts add theirs with the `contextMenu` option:
//
//   contextMenu: false                                   no menu: the browser's own, as before
//   contextMenu: { items: [{ id: 'define', label: 'Look up…', when: ctx => ctx.kind === 'selection',
//                            run: (editor, ctx) => … }] }  the host's items, after the editor's, before Find… and Count…
//
// Holding Alt (Option on a Mac) while right-clicking always gives the browser's menu, with its spelling suggestions.

import { isLineChip } from './chip-move.js';
import { contextPlace, contextSections } from './commands.js';
import { SPECIAL_INSERTS } from './spaces.js';

/** Where the menu was opened: on a selection, on a chip, or on empty text (a caret). */
export const CONTEXT_KINDS = Object.freeze(['selection', 'chip', 'empty']);

const ALL = ['selection', 'chip', 'empty'];
const TEXT = ['selection', 'empty'];
const on = (...kinds) => ctx => kinds.includes(ctx.kind);
const has = (name, ...kinds) => ctx => kinds.includes(ctx.kind) && !!ctx.has?.[name];
// The line the menu was opened on (lineContext): a heading, a list item, a quote, a table row, inside a box, or code.
const line = ctx => ctx.line || {};
const not = (...what) => ctx => !what.some(w => (w === 'heading' ? line(ctx).heading > 0 : !!line(ctx)[w]));
const and = (...fs) => ctx => fs.every(f => f(ctx));

function placed(id) { const p = contextPlace(id); return p ? { section: p.section, order: p.order } : {}; }

/**
 * The submenus, drawn with the menubar's own submenu (Insert → Break): Format ▸ and Insert ▸ at the top, Break ▸ inside
 * Insert ▸. On a selection Format ▸ comes first; on empty text, Insert ▸.
 */
export const CONTEXT_SUBMENUS = Object.freeze([
  { id: 'format', label: 'Format', icon: 'format', menu: null, section: 'menus' },
  { id: 'insert', label: 'Insert', icon: 'insert', menu: null, section: 'menus' },
  { id: 'break', label: 'Break', icon: 'break', menu: 'insert', ...placed('break') },
  { id: 'special', label: 'Special character', icon: 'special', menu: 'insert', ...placed('special') },
  { id: 'align', label: 'Align', icon: 'align', menu: 'format', ...placed('align') }
]);

/**
 * The editor's own items, in the order they're shown, each in a section (a separator between sections) of a menu: the
 * top (`menu` null) or a submenu's (`menu`: format, insert, break). `icon` names one of the editor's icons (or
 * letters: B, I, H1); `key` is the shortcut shown beside it, if any (a letter with ⌘ or Ctrl, or a full name);
 * `role` is menuitemradio or menuitemcheckbox for an item with a check (`checked(ctx)`: Heading 2 ✓ on a ## line).
 * `when(ctx)` decides whether it's there: by where it was opened (`kind`), what the editor offers (`has`), and the
 * line (`line`: no Table inside a table, no Box inside a box).
 */
const radio = 'menuitemradio', check = 'menuitemcheckbox';
// Format ▸, Insert ▸, and Break ▸ take their order and their sections (groups) from the editor's one layout
// (commands.js), as the menubar's Format and Insert menus and the rows of buttons do: they can't drift apart (placed).
const headingOK = and(on(...TEXT), not('list', 'quote', 'table', 'code'));
const alignOK = and(ctx => !!ctx.has?.align && (TEXT.includes(ctx.kind) || /^align/.test(ctx.chip?.kind || '')), not('table', 'code'));
export const CONTEXT_ITEMS = Object.freeze([
  // The clipboard: the Edit menu's Cut, Copy, and Paste, where the Edit menu has them (Paste only where the browser lets
  // a page read the clipboard); otherwise the items are left out.
  { id: 'cut', section: 'clipboard', label: 'Cut', icon: 'cut', key: 'X', when: has('cut', 'selection') },
  { id: 'copy', section: 'clipboard', label: 'Copy', icon: 'copy', key: 'C', when: has('copy', 'selection') },
  { id: 'paste', section: 'clipboard', label: 'Paste', icon: 'paste', key: 'V', when: has('paste', 'selection', 'empty') },
  // The most used formatting, on a selection (a heading's words too), not in code.
  { id: 'bold', section: 'format', label: 'Bold', icon: 'bold', key: 'B', when: and(on('selection'), not('code')) },
  { id: 'italic', section: 'format', label: 'Italic', icon: 'italic', key: 'I', when: and(on('selection'), not('code')) },
  { id: 'link', section: 'format', label: 'Link', icon: 'link', key: 'K', when: and(on('selection'), not('code')) },
  // Format ▸: the rest of the formatting on a selection; the line's heading level (checked), Quote, and lists.
  { id: 'underline', menu: 'format', label: 'Underline', icon: 'underline', key: 'U', when: and(on('selection'), not('code')) },
  { id: 'strike', menu: 'format', label: 'Strikethrough', icon: 'strike', when: and(on('selection'), not('code')) },
  { id: 'sup', menu: 'format', label: 'Superscript', icon: 'sup', when: and(on('selection'), not('code')) },
  { id: 'sub', menu: 'format', label: 'Subscript', icon: 'sub', when: and(on('selection'), not('code')) },
  { id: 'code', menu: 'format', label: 'Code', icon: 'code', when: and(on('selection'), not('code')) },
  { id: 'h1', menu: 'format', label: 'Heading 1', icon: 'h1', role: radio, checked: ctx => line(ctx).heading === 1, when: headingOK },
  { id: 'h2', menu: 'format', label: 'Heading 2', icon: 'heading', role: radio, checked: ctx => line(ctx).heading === 2, when: headingOK },
  { id: 'h3', menu: 'format', label: 'Heading 3', icon: 'h3', role: radio, checked: ctx => line(ctx).heading === 3, when: headingOK },
  { id: 'normal', menu: 'format', label: 'Normal text', icon: 'normal', role: radio, checked: ctx => !line(ctx).heading, when: headingOK },
  { id: 'quote', menu: 'format', label: 'Quote', icon: 'quote', role: check, checked: ctx => !!line(ctx).quote, when: and(on(...TEXT), not('table', 'code')) },
  { id: 'ul', menu: 'format', label: 'Bulleted list', icon: 'ul', role: check, checked: ctx => line(ctx).list === 'ul', when: and(on(...TEXT), not('heading', 'table', 'code')) },
  { id: 'ol', menu: 'format', label: 'Numbered list', icon: 'ol', role: check, checked: ctx => line(ctx).list === 'ol', when: and(on(...TEXT), not('heading', 'table', 'code')) },
  // Align ▸ (a submenu of Format ▸, as in the menubar, and the row's Align button): the side of the block the caret is
  // in, checked (No alignment where there is none), or the selected paragraphs, or the caret's, set to one
  // ({align …} … {align end}, align.js). On an align block's chip too; not in a table or code.
  ...[['align-left', 'Left', 'left'], ['align-center', 'Center', 'center'], ['align-right', 'Right', 'right'], ['align-none', 'No alignment', null]]
    .map(([id, label, side]) => ({ id, menu: 'align', label, icon: id, role: radio, checked: ctx => (line(ctx).align ?? null) === side, when: alignOK })),
  // Insert ▸: what points elsewhere (after a selection, never in place of it), then the numbered things and blocks, each
  // only where the editor offers it (the insert option, the blocks, math) and where it fits the line: blocks of lines
  // (a figure, a box, a table, a break) not in a heading, a list, a quote, or a table; no Box inside a box.
  { id: 'citation', menu: 'insert', label: 'Citation…', icon: 'citation', when: and(has('citation', ...TEXT), not('code')) },
  { id: 'reference', menu: 'insert', label: 'Cross-reference…', icon: 'reference', when: and(has('reference', ...TEXT), not('code')) },
  { id: 'footnote', menu: 'insert', label: 'Footnote', icon: 'footnote', when: and(has('footnote', ...TEXT), not('code')) },
  { id: 'equation', menu: 'insert', label: 'Equation…', icon: 'equation', key: 'M', when: and(has('equation', ...TEXT), not('code')) },
  { id: 'figure', menu: 'insert', label: 'Figure…', icon: 'figure', when: and(has('figure', ...TEXT), not('heading', 'list', 'quote', 'table', 'code')) },
  { id: 'box', menu: 'insert', label: 'Box…', icon: 'box', when: and(has('box', ...TEXT), not('heading', 'list', 'quote', 'table', 'box', 'code')) },
  { id: 'table', menu: 'insert', label: 'Table', icon: 'table', when: and(has('table', ...TEXT), not('heading', 'list', 'quote', 'table', 'code')) },
  // Break ▸ (a submenu of Insert ▸, as in the menubar): a page, column, or section break.
  { id: 'break-page', menu: 'break', label: 'Page break', icon: null, when: and(has('break', ...TEXT), not('heading', 'list', 'quote', 'table', 'code')) },
  { id: 'break-column', menu: 'break', label: 'Column break', icon: null, when: and(has('break', ...TEXT), not('heading', 'list', 'quote', 'table', 'code')) },
  { id: 'break-section', menu: 'break', label: 'Section break', icon: null, when: and(has('break', ...TEXT), not('heading', 'list', 'quote', 'table', 'code')) },
  { id: 'break-wrap', menu: 'break', label: 'Stop wrapping', icon: null, when: and(has('break', ...TEXT), not('heading', 'list', 'quote', 'table', 'code')) },
  // Space… and Line break… (spaces.js), anywhere but code; each opens its dialog. Special character ▸: the hyphens.
  { id: 'space', menu: 'insert', label: 'Space…', icon: 'space', when: and(has('space', ...TEXT), not('code')) },
  { id: 'line-break', menu: 'insert', label: 'Line break…', icon: 'line-break', when: and(has('lineBreak', ...TEXT), not('heading', 'table', 'code')) },
  ...SPECIAL_INSERTS.map(sp => ({ id: sp.id, menu: 'special', label: sp.label, icon: sp.id, when: and(has('special', ...TEXT), not('code')) })),
  // Stop wrapping, offered at the top only where it does something: the caret just after a floated figure or box
  // (`ctx.afterFloat`, breaks.js afterFloat). Randal (26 Dec 2026): it was hard to find, only in Insert → Break.
  { id: 'wrap-here', section: 'menus', label: 'Stop wrapping here', icon: 'break-wrap', when: and(has('break', 'empty'), ctx => !!ctx.afterFloat, not('heading', 'list', 'quote', 'table', 'code')) },
  // On a chip: that chip's own actions.
  // A footnote's chips go somewhere rather than open a form: a reference to its note, a note's marker back to where
  // it's used. A note's marker is fixed to its note (tidy.js `fixed`), so it can't be removed or moved on its own.
  // A link's chip (links.js) is its address: Remove link keeps the words.
  { id: 'chip-edit', section: 'chip', label: 'Edit…', labels: { link: 'Edit link…', footnote: 'Go to note', 'footnote-def': 'Go to where it’s used' }, icon: 'edit', when: on('chip') },
  { id: 'chip-remove', section: 'chip', label: 'Remove', labels: { link: 'Remove link' }, icon: 'remove', when: and(on('chip'), ctx => !ctx.chip?.fixed || ctx.chip.kind === 'link') },
  { id: 'chip-copy', section: 'chip', label: 'Copy tag', labels: { link: 'Copy address' }, icon: 'copy', when: has('copyTag', 'chip') },
  { id: 'chip-move', section: 'chip', label: 'Move', icon: 'move', key: 'Alt+Shift+Arrow', when: has('move', 'chip') },
  // Always at the end.
  { id: 'find', section: 'end', label: 'Find…', icon: 'find', key: 'F', when: has('find', ...ALL) },
  { id: 'count', section: 'end', label: 'Count…', icon: 'count', when: has('count', ...ALL) }
].map(it => ({ menu: null, role: 'menuitem', ...it, ...(it.menu && placed(it.id)) })));
/** Ids the editor's own items and submenus use, which other items can't take. */
export const RESERVED_CONTEXT = Object.freeze([...CONTEXT_ITEMS.map(i => i.id), ...CONTEXT_SUBMENUS.map(s => s.id)]);
// The sections of each menu, in order. Added items go in the top's `more`: after the editor's own and the submenus,
// before Find… and Count… (comments' Comment… goes there, on a selection).
const SECTIONS = { top: ['clipboard', 'format', 'menus', 'chip', 'more', 'end'], ...contextSections() };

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
 * The menu's items for a context, in order, with 'separator' between sections (never at either end, never two), and
 * each submenu as `{ id, label, icon, submenu: [...] }` (left out when nothing in it is there). Items with a check carry
 * `checked` (true or false) for this context.
 * `ctx`: `{ kind, line, has, chip }`: `chip` the chip it was opened on (`{ kind, fixed }`; a footnote's chips name
 * Edit… for where it goes, and a fixed one has no Remove), `line` is lineContext's (`{ heading, list, quote, table, box, code }`), `has` what the
 * editor offers (`{ cut, copy, paste, copyTag, citation, reference, footnote, box, align, equation, figure, table, break,
 * move, find, count }`), and whatever added items' `when` reads. `added`: added items (the registry's, then the
 * host's). An added item whose `when` throws is left out.
 * @returns {Array<object|'separator'>}
 */
export function contextMenuItems(ctx, added = []) {
  const shown = [...CONTEXT_ITEMS, ...added.map(i => ({ menu: null, role: 'menuitem', ...i }))]
    .filter(it => { try { return !!it.when(ctx); } catch { return false; } })
    .map(it => (it.checked ? { ...it, checked: !!it.checked(ctx) } : it))
    .map(it => (it.labels?.[ctx.chip?.kind] ? { ...it, label: it.labels[ctx.chip.kind] } : it));
  const build = menu => {
    const subs = CONTEXT_SUBMENUS.filter(s => s.menu === menu).map(s => ({ ...s, submenu: build(s.id) })).filter(s => s.submenu.length);
    // On empty text Insert ▸ comes before Format ▸ (there's nothing selected to format).
    if (menu === null && ctx.kind === 'empty') subs.reverse();
    const here = [...shown.filter(it => it.menu === menu), ...subs];
    const out = [];
    for (const s of SECTIONS[menu ?? 'top']) {
      const part = here.filter(it => it.section === s).sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
      if (!part.length) continue;
      if (out.length) out.push('separator');
      out.push(...part);
    }
    return out;
  };
  return build(null);
}

const HEADING = /^( {0,3})#{1,6}(?:[ \t]+|$)/;
const LIST = /^( {0,3})(?:([-*+])|\d{1,9}[.)])[ \t]+/;
const QUOTE = /^( {0,3})>[ \t]?/;

/**
 * The line an offset is on, as the context menu needs it: `{ heading, list, quote, table, box, align, code }`. `heading` is
 * the level of a `## …` line (0 if it isn't one); `list` 'ul' or 'ol' for a list item; `quote` a `> …` line; `table` a
 * line of a table; `box` inside a box's lines (or on them); `align` the side of the align block it is in (left,
 * center, right, or unknown for a side align.js doesn't know), or null; `code` in code (fenced, or a `code` span). What
 * tables.js, box.js, align.js, and code.js find is passed in (`tables`: findTables, `boxes`: findBoxes().boxes,
 * `aligns`: findAligns().aligns, `inCode`: codeFinder), so this stays small; without them, those aren't seen.
 */
export function lineContext(text, at, { tables = null, boxes = null, aligns = null, inCode = null } = {}) {
  const t = String(text), a = lineStart(t, at), l = t.slice(a, lineEnd(t, at));
  const code = !!inCode?.(at);
  const h = !code && HEADING.exec(l), m = !code && LIST.exec(l);
  return {
    heading: h ? h[0].trim().length : 0,
    list: m ? (m[2] ? 'ul' : 'ol') : null,
    quote: !code && QUOTE.test(l),
    table: !code && !!tables?.some(x => at >= x.start && at <= x.end),
    box: !code && !!boxes?.some(x => at >= x.start && at <= x.end),
    align: code ? null : (b => (b ? b.side || 'unknown' : null))(aligns?.find(x => at >= x.start && at <= x.end)),
    code
  };
}

/**
 * Change the lines a selection touches (or the caret's line) as Format ▸ does, as one replacement
 * `{ start, end, text, select }` (`select`: the selection after, from `start`). `what`: a heading level 1–6, or 0 for
 * Normal text (the heading marks taken off); 'quote', 'ul', or 'ol', which take the mark off where every line already
 * has it, and otherwise put it on (a list item of the other kind changes kind). Only the marks change: the words, and
 * blank lines, stay as they are, and doing it twice changes nothing more (or, for the toggles, puts it back).
 */
export function lineFormat(text, start, end, what) {
  const t = String(text);
  let s = Math.min(start, end), e = Math.max(start, end);
  if (e > s && t[e - 1] === '\n') e--;   // a selection ending at the start of a line doesn't take that line
  const a = lineStart(t, s), b = lineEnd(t, e);
  const lines = t.slice(a, b).split('\n');
  const used = lines.filter(l => l.trim());
  const re = what === 'quote' ? QUOTE : what === 'ul' || what === 'ol' ? LIST : HEADING;
  const kindOf = l => { const m = LIST.exec(l); return m ? (m[2] ? 'ul' : 'ol') : null; };
  const off = what === 'quote' ? used.every(l => QUOTE.test(l)) : (what === 'ul' || what === 'ol') ? used.every(l => kindOf(l) === what) : false;
  let n = 0;
  const parts = lines.map(l => {
    if (!l.trim()) return { l, old: 0, now: 0 };
    const m = re.exec(l), old = m ? m[0].length : 0, indent = m ? m[1] : '', rest = l.slice(old);
    if (what === 'quote' && !off) return { l: '> ' + l, old: 0, now: 2 };
    const mark = typeof what === 'number' ? (what > 0 ? '#'.repeat(Math.min(6, what)) + ' ' : '')
      : off || what === 'quote' ? '' : what === 'ul' ? '- ' : `${++n}. `;
    return { l: indent + mark + rest, old, now: indent.length + mark.length };
  });
  const next = parts.map(p => p.l).join('\n');
  // Where an offset in the old lines goes: past the marks, it moves with the words; within them, to after the new ones.
  const map = p => {
    let at = a, to = 0;
    for (const [i, x] of parts.entries()) {
      const len = lines[i].length;
      if (p <= at + len) { const k = p - at; return to + (k < x.old ? x.now : k - x.old + x.now); }
      at += len + 1; to += x.l.length + 1;
    }
    return next.length;
  };
  return { start: a, end: b, text: next, select: [map(Math.min(start, end)), map(Math.max(start, end))] };
}

const lineStart = (t, at) => t.lastIndexOf('\n', at - 1) + 1;
const lineEnd = (t, at) => { const z = t.indexOf('\n', at); return z < 0 ? t.length : z; };

/**
 * Remove a chip from the text, as one replacement `{ start, end, text }` (one Undo step). Only the chip's own bytes go,
 * and the space or blank line that would be left over: a chip in a line takes one space beside it with it (not two
 * left, not a space before punctuation); a chip on lines of its own (a break, a figure, a table) takes its lines and
 * one blank line. A box's start or end takes both of the box's lines (`pair`: the other one, { from, to }), keeping
 * the text between them. A no-break, thin, or forced space (spaces.js) leaves an ordinary space, unless there is
 * already one beside it.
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
  // A no-break, thin, or forced space becomes an ordinary space (the words either side stay apart), unless one is there.
  if (chip.kind === 'nbsp' || chip.kind === 'thin-space' || chip.kind === 'thin-nbsp' || chip.kind === 'space') {
    const spaced = /[ \t\n]/.test(before || '\n') || /[ \t\n]/.test(after || '\n');
    return { start: a, end: z, text: spaced ? '' : ' ' };
  }
  if (before === ' ' && (after === undefined || after === ' ' || after === '\n' || /[.,;:!?)\]}”’»…]/.test(after))) a--;
  else if ((before === undefined || before === '\n') && after === ' ') z++;
  return { start: a, end: z, text: '' };
}
