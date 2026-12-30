// draft.inator: what the editor offers a writer, decided by configuration: which Insert items (the `insert` option of
// mountEditor) and which arrangements in View → Arrangement (the `layouts` option). A host whose renderer can't show
// a footnote or a page break turns them off, so a writer can't put in what the host's pages would print as literal
// text. Kept apart from editor.js so Node can test it (test/offered.test.js). Plain browser JavaScript; also runs in
// Node.

/** The Insert items a host can turn off, in menu order. Equation and Cross-reference also need `math`; Figure and
 * Citation need their block (`blocks`). `space` is Space… ({space …} and the no-break and thin spaces), `lineBreak`
 * Line break… ({break line …}), `special` Special character ▸ (the soft and non-breaking hyphens). */
export const INSERT_ITEMS = Object.freeze(['equation', 'figure', 'table', 'footnote', 'citation', 'reference', 'rule', 'break', 'space', 'lineBreak', 'special', 'box', 'align', 'access']);

/** The arrangements, in View → Arrangement's order. */
export const LAYOUT_IDS = Object.freeze(['split', 'stacked', 'write', 'preview']);

// The editor's commands each Insert item stands for (its menu items, its button, and its key).
const COMMANDS = { equation: ['equation'], figure: ['figure'], table: ['table'], footnote: ['footnote'], citation: ['citation'],
  reference: ['reference'], rule: ['rule'], break: ['break-page', 'break-column', 'break-section', 'break-wrap'],
  space: ['space'], lineBreak: ['line-break'], special: ['soft-hyphen', 'nb-hyphen'], box: ['box'],
  // Format → Align ▸ ({align …} … {align end}): a Format command, turned off here too, since a host's renderer may not draw it.
  align: ['align', 'align-left', 'align-center', 'align-right', 'align-none'],
  // Insert → Access… ({access …} passages, access.js): a host whose renderer doesn't read them turns it off.
  access: ['access'] };

/**
 * Which Insert items are on. `insert` is `{ table: false, footnote: false, … }` (an item left out stays on), or `false`
 * for none of them. An item turned off is absent from the Insert menu and the insert row, and its key goes too
 * (⌘M for Equation); one already in the text is still opened by Edit (⌘E), so nothing written becomes unreachable.
 * Turning Table off also stops cells pasted from a spreadsheet becoming a table.
 * @param {object} o  mountEditor's options.
 * @returns {Record<string, boolean>}  One entry per INSERT_ITEMS.
 */
export function resolveInsert(o = {}) {
  const given = o.insert;
  const out = {};
  for (const k of INSERT_ITEMS) out[k] = given === false ? false : !(given && typeof given === 'object' && given[k] === false);
  return out;
}

/** The editor's commands for the Insert items that are off (a Set of command names). */
export function hiddenCommands(insert) {
  return new Set(INSERT_ITEMS.filter(k => insert && insert[k] === false).flatMap(k => COMMANDS[k]));
}

/**
 * Which arrangements View → Arrangement offers, in its order. `layouts` is a list of LAYOUT_IDS, such as `['write']`
 * for a host with its own preview; unknown ids are ignored, and none known (or no list) means all four. With one
 * arrangement, View → Arrangement is left out.
 * @param {object} o  mountEditor's options.
 * @returns {string[]}
 */
export function resolveLayouts(o = {}) {
  const given = Array.isArray(o.layouts) ? o.layouts : null;
  const list = given ? LAYOUT_IDS.filter(id => given.includes(id)) : [];
  return list.length ? list : LAYOUT_IDS.slice();
}

/**
 * The arrangement to show: the first of `wanted` (a remembered choice, the `layout` option, …) that is offered, else
 * the first offered.
 * @param {string[]} offered  resolveLayouts' result.
 * @param {Array<string | null | undefined>} wanted
 */
export function pickLayout(offered, wanted) {
  return wanted.find(id => id && offered.includes(id)) || offered[0];
}

// ---------- Keys for the arrangements (Randal, 25 Dec 2026: "keystroke shortcuts to switch between side-by-side
// and edit-only… mostly in Tidy view with the preview at the side") ----------

/** The arrangements with both panes: where the toggle comes back to. */
const TWO_PANES = ['split', 'stacked'];

/**
 * ⌘\ (Ctrl+\ elsewhere), the toggle, and ⌥⌘1 to ⌥⌘4 (Ctrl+Alt+1 to 4), one per arrangement in View → Arrangement's
 * order: what a key press asks for, or null. Read from the physical key (`code`), since Option changes `key` on a Mac
 * ("¡" for 1); the toggle also answers a `key` of "\" from a key elsewhere on the keyboard. Shift, or the other
 * platform's modifier, means it isn't ours. AltGr (Ctrl+Alt on Windows layouts that have it, where Ctrl+Alt+2 types
 * "²") is left alone, as ⌘⌥M is: `altGraph` is `e.getModifierState('AltGraph')`.
 * @param {{ key?: string, code?: string, metaKey?: boolean, ctrlKey?: boolean, altKey?: boolean, shiftKey?: boolean, altGraph?: boolean }} e
 * @param {boolean} mac  ⌘ on a Mac, Ctrl elsewhere.
 * @returns {{ toggle: true } | { layout: string } | null}
 */
export function layoutShortcut(e, mac) {
  if (!e || e.shiftKey || e.altGraph) return null;
  if (mac ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey) return null;
  if (!e.altKey) return e.code === 'Backslash' || e.key === '\\' ? { toggle: true } : null;
  const m = /^Digit([1-4])$/.exec(e.code || '');
  return m ? { layout: LAYOUT_IDS[m[1] - 1] } : null;
}

/** The keys as View → Arrangement shows them: `{ split: '⌥⌘1', …, toggle: '⌘\' }`, or Ctrl+Alt+1 and Ctrl+\ elsewhere. */
export function layoutKeyNames(mac) {
  const out = {};
  LAYOUT_IDS.forEach((id, i) => { out[id] = mac ? `⌥⌘${i + 1}` : `Ctrl+Alt+${i + 1}`; });
  out.toggle = mac ? '⌘\\' : 'Ctrl+\\';
  return out;
}

/**
 * Where the toggle (⌘\) goes from `current`: to Write only from any other arrangement, and from Write only back to the
 * last two-pane arrangement (`back`: Side by side or Stacked, Side by side if none yet), so Stacked → Write only →
 * Stacked, and Preview only → Write only → the two panes used before. Only arrangements `offered`: without Write only,
 * Preview only takes its place; without either two-pane arrangement, the other single pane; with only Side by side
 * and Stacked, it flips between them. Null when there is nowhere else to go (one arrangement offered).
 * @param {string} current
 * @param {string[]} offered  resolveLayouts' result.
 * @param {string} [back]  The last two-pane arrangement shown.
 * @returns {string | null}
 */
export function toggleLayout(current, offered, back = 'split') {
  if (!Array.isArray(offered) || offered.length < 2) return null;
  const solo = ['write', 'preview'].find(id => offered.includes(id));
  if (!solo) return current === 'split' ? 'stacked' : 'split';
  const home = [back, ...TWO_PANES].find(id => TWO_PANES.includes(id) && offered.includes(id)) ||
    ['write', 'preview'].find(id => id !== solo && offered.includes(id));
  const to = current === solo ? home : solo;
  return to && to !== current ? to : null;
}

/** The toggle's name in View → Arrangement, for the arrangements offered (null when it has nowhere to go). */
export function toggleLabel(offered) {
  if (!Array.isArray(offered) || offered.length < 2) return null;
  const solo = ['write', 'preview'].find(id => offered.includes(id));
  return !solo ? 'Side by side or stacked' : solo === 'write' ? 'Show or hide the preview' : 'Show or hide the text';
}

/**
 * Which blocks the preview and the status line speak of (issue #201): a block the editor has (the page loaded it and
 * `blocks` allows it) whose Insert item is on, or one already in the text, so nothing written goes uncounted. A notes
 * editor with citations and figures off (`blocks: []`, or `insert: { citation: false, figure: false }` on empty text)
 * shows neither the citation note nor "0 citations · 0 figures"; the word count always stays.
 * @param {{ cite?: unknown, figure?: unknown, insert?: Record<string, boolean>, citations?: number, figures?: number }} s
 *   `cite` and `figure`: the blocks the editor has; `insert`: resolveInsert's result; `citations`, `figures`: how many
 *   the text has.
 * @returns {{ citations: boolean, figures: boolean }}
 */
export function shownBlocks({ cite, figure, insert = {}, citations = 0, figures = 0 } = {}) {
  return {
    citations: !!cite && (insert.citation !== false || citations > 0),
    figures: !!figure && (insert.figure !== false || figures > 0)
  };
}
