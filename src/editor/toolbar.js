// draft.inator: a host's own toolbar buttons and menu items (the `toolbar` option, editor.addToolbarItem and
// removeToolbarItem). This module only reads and checks an item and says where it goes; editor.js defines each in the
// command registry (commands.js: `createCommandRegistry().define`, as `host:<id>`), so its button is drawn from the
// same layout as the editor's own, in the rows, Customize…, and the palette, and it runs and is enabled through the
// registry. A host never reaches into `.di-toolbar` itself. Pure: no DOM, safe in Node.

import { ROWS, LAYOUT, MENUBAR_ORDER } from './commands.js';

/** The two rows of buttons under the menu bar (commands.js ROWS). */
export const TOOLBAR_ROWS = ROWS;

/**
 * The editor's own groups in each row, in order (commands.js LAYOUT), `host` among them. A host item whose `group`
 * names one joins it, at its end; any other name goes in the `host` group (in the format row, last; in the insert
 * row, before Edit).
 */
export const TOOLBAR_GROUPS = Object.freeze(Object.fromEntries(ROWS.map(r => [r, Object.freeze(LAYOUT[r].map(g => g.id))])));

/** Where menus go, left to right (commands.js MENUBAR_ORDER). A host item for a menu the editor doesn't have makes
 *  it, in this order; a name not listed goes after all of these. */
export const MENU_ORDER = MENUBAR_ORDER;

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
 *   the host calls editor.refreshToolbar(); false grays the button and the menu item.
 * @param {string} [item.icon]  One of the editor's icon names (`'table'`, `'link'`, …) or SVG path data for a 24 × 24 box.
 * @param {string} [item.glyph]  Or up to three characters drawn as the icon (`'H'`, `'¶'`).
 * @param {boolean} [item.showLabel]  Show the label beside the icon on the button (as Equation, Figure, and Table do).
 *   Default: only when there is no icon or glyph.
 * @param {string} [item.title]  A longer tooltip. Default: the label (and the key, with `key`).
 * @param {string} [item.key]  A key shown beside the item and in the tooltip (`'Shift+L'`): shown only; the host binds it.
 * @param {'format' | 'insert' | false} [item.row]  The row for its button. Default: `'insert'` without `menu`, none with one.
 * @param {string} [item.group]  The group in that row (TOOLBAR_GROUPS); any other name is the `host` group. Default `'host'`.
 * @param {string} [item.menu]  The menu for its item: `'File'`, `'View'`, `'Insert'`, `'Format'`, `'Tools'`, or another
 *   name (a menu of its own). Matched without regard to case. With a row, Format or Insert must be that row's menu.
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
  const fam = menu && ROWS.find(r => r === menu.trim().toLowerCase());
  if (row && fam && fam !== row) throw new TypeError(`Toolbar item '${id}': a button in the ${row} row has its menu item in ${row[0].toUpperCase() + row.slice(1)}, not ${menu.trim()}.`);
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

/**
 * Where an item goes in the command registry (`define(def, place)`): `{ family, group, on }`. `family` is its row, or
 * the Format or Insert menu it names (null for an item only in another menu); `group` a group of that family
 * (TOOLBAR_GROUPS) or `host`; `on` the surfaces: `row` for its button, `menu` when its menu is the family's own.
 */
export function placeItem(item) {
  const menuFam = item.menu && ROWS.find(r => r === item.menu.toLowerCase());
  const family = item.row || menuFam || null;
  if (!family) return { family: null, group: null, on: [] };
  const group = TOOLBAR_GROUPS[family].includes(item.group) ? item.group : 'host';
  return { family, group, on: [item.row && 'row', menuFam === family && 'menu'].filter(Boolean) };
}
