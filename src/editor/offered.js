// draft.inator: what the editor offers a writer, decided by configuration: which Insert items (the `insert` option of
// mountEditor) and which arrangements in View → Arrangement (the `layouts` option). A host whose renderer can't show
// a footnote or a page break turns them off, so a writer can't put in what the host's pages would print as literal
// text. Kept apart from editor.js so Node can test it (test/offered.test.js). Plain browser JavaScript; also runs in
// Node.

/** The Insert items a host can turn off, in menu order. Equation and Cross-reference also need `math`; Figure and
 * Citation need their block (`blocks`). */
export const INSERT_ITEMS = Object.freeze(['equation', 'figure', 'table', 'footnote', 'citation', 'reference', 'rule', 'break', 'box']);

/** The arrangements, in View → Arrangement's order. */
export const LAYOUT_IDS = Object.freeze(['split', 'stacked', 'write', 'preview']);

// The editor's commands each Insert item stands for (its menu items, its button, and its key).
const COMMANDS = { equation: ['equation'], figure: ['figure'], table: ['table'], footnote: ['footnote'], citation: ['citation'],
  reference: ['reference'], rule: ['rule'], break: ['break-page', 'break-column', 'break-section', 'break-wrap'], box: ['box'] };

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
