// draft.inator: a host's own toolbar buttons and menu items (the `toolbar` option, editor.addToolbarItem and
// removeToolbarItem). This module only reads and checks an item and says where it goes; editor.js draws it with the
// same markup, keys, tooltips, and menus as its own buttons, so a host never reaches into `.di-toolbar` itself.
// Pure: no DOM, safe in Node.

/** The two rows of buttons under the menu bar. */
export const TOOLBAR_ROWS = Object.freeze(['format', 'insert']);

/**
 * The editor's own groups in each row, in order. A host item whose `group` names one joins it, at its end; any other
 * name makes a group of the host's own, after the editor's (before Edit, in the insert row).
 */
export const TOOLBAR_GROUPS = Object.freeze({
  format: Object.freeze(['text', 'link', 'lists']),
  insert: Object.freeze(['numbered', 'pointers', 'layout', 'edit'])
});

/** Where menus go, left to right. A host item for a menu the editor doesn't have makes it, in this order; a name not
 *  listed goes after all of these. */
export const MENU_ORDER = Object.freeze(['File', 'Edit', 'View', 'Insert', 'Format', 'Tools']);

const ID = /^[A-Za-z0-9][\w-]*$/;
// SVG path data in a 24 × 24 box, drawn with a 1.8 stroke in currentColor, as the editor's own icons are.
const PATH = /^[Mm][\d\s.,+\-MmLlHhVvCcSsQqTtAaZz]*$/;

/** Whether `s` looks like SVG path data (`'M4 12h16'`) rather than the name of one of the editor's icons. */
export const isPathData = s => typeof s === 'string' && PATH.test(s.trim());

/**
 * A host item, checked and with its defaults. Throws a TypeError naming what's wrong.
 * @param {object} item
 * @param {string} item.id  Unique among the host's items: letters, digits, `-`, and `_`.
 * @param {string} item.label  The words: the menu item's text, the button's spoken name and tooltip.
 * @param {(editor: object) => void} item.onClick  Called with the editor object (typing still waiting is reported first).
 * @param {(editor: object) => boolean} [item.isEnabled]  Asked whenever the cursor or the text moves, a menu opens, or
 *   the host calls editor.refreshToolbar(); false greys the button and the menu item.
 * @param {string} [item.icon]  One of the editor's icon names (`'table'`, `'link'`, …) or SVG path data for a 24 × 24 box.
 * @param {string} [item.glyph]  Or up to three characters drawn as the icon (`'H'`, `'¶'`).
 * @param {boolean} [item.showLabel]  Show the label beside the icon on the button (as Equation, Figure, and Table do).
 *   Default: only when there is no icon or glyph.
 * @param {string} [item.title]  A longer tooltip. Default: the label (and the key, with `key`).
 * @param {string} [item.key]  A key shown beside the item and in the tooltip (`'Shift+L'`): shown only; the host binds it.
 * @param {'format' | 'insert' | false} [item.row]  The row for its button. Default: `'insert'` without `menu`, none with one.
 * @param {string} [item.group]  The group in that row (TOOLBAR_GROUPS, or a name of the host's own). Default `'host'`.
 * @param {string} [item.menu]  The menu for its item: `'File'`, `'View'`, `'Insert'`, `'Format'`, `'Tools'`, or another
 *   name (a menu of its own). Matched without regard to case.
 * @returns {object}
 */
export function normalizeToolbarItem(item) {
  if (!item || typeof item !== 'object') throw new TypeError('A toolbar item is an object: { id, label, onClick, … }.');
  const { id, label, onClick, isEnabled, icon, glyph, showLabel, title, key, group, menu } = item;
  if (typeof id !== 'string' || !ID.test(id)) throw new TypeError(`A toolbar item's id is letters, digits, - and _ (got ${JSON.stringify(id)}).`);
  if (typeof label !== 'string' || !label.trim()) throw new TypeError(`Toolbar item '${id}' needs a label.`);
  if (typeof onClick !== 'function') throw new TypeError(`Toolbar item '${id}' needs an onClick(editor) function.`);
  if (isEnabled != null && typeof isEnabled !== 'function') throw new TypeError(`Toolbar item '${id}': isEnabled must be a function.`);
  if (icon != null && (typeof icon !== 'string' || !icon.trim())) throw new TypeError(`Toolbar item '${id}': icon is an icon name or SVG path data.`);
  if (glyph != null && (typeof glyph !== 'string' || !glyph.trim() || [...glyph.trim()].length > 3)) throw new TypeError(`Toolbar item '${id}': glyph is one to three characters.`);
  if (menu != null && (typeof menu !== 'string' || !menu.trim())) throw new TypeError(`Toolbar item '${id}': menu is a menu's name, such as 'Tools'.`);
  if (group != null && (typeof group !== 'string' || !ID.test(group))) throw new TypeError(`Toolbar item '${id}': group is letters, digits, - and _.`);
  let row = item.row;
  if (row === undefined || row === null) row = menu ? false : 'insert';
  if (row !== false && !TOOLBAR_ROWS.includes(row)) throw new TypeError(`Toolbar item '${id}': row is 'format', 'insert', or false.`);
  if (!row && !menu) throw new TypeError(`Toolbar item '${id}' has neither a row nor a menu, so it would be nowhere.`);
  const trimmed = label.trim();
  return {
    id, label: trimmed, onClick, isEnabled: isEnabled || null,
    icon: icon ? icon.trim() : null, glyph: glyph ? glyph.trim() : null,
    showLabel: showLabel == null ? !icon && !glyph : !!showLabel,
    title: typeof title === 'string' && title.trim() ? title.trim() : null,
    key: typeof key === 'string' && key.trim() ? key.trim() : null,
    row, group: group || 'host', menu: menu ? menu.trim() : null
  };
}

/** The menu called `name` among `names`, matched without regard to case; or null. */
export const findMenu = (names, name) => names.find(n => n.toLowerCase() === String(name).toLowerCase()) ?? null;

/**
 * Where a new menu called `name` goes among the menus there now (`names`, left to right): the index to insert it at.
 * MENU_ORDER decides; names it doesn't list go last, in the order they came.
 */
export function menuIndex(names, name) {
  const rank = n => { const i = MENU_ORDER.findIndex(m => m.toLowerCase() === n.toLowerCase()); return i < 0 ? MENU_ORDER.length : i; };
  const r = rank(name);
  const at = names.findIndex(n => rank(n) > r);
  return at < 0 ? names.length : at;
}

/** Where a host group goes in a row: before the group called `before` (the insert row's Edit), or at the end. */
export const groupBefore = row => (row === 'insert' ? 'edit' : null);
