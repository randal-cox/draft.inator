// draft.inator: the editor's commands, defined once, and where each is shown. The View, Format, and Insert menus, the
// three rows of buttons, and the context menu's Format ▸ and Insert ▸ are all drawn from this file, so their order and
// their groups can't drift apart (Randal, 26 Dec 2026: "Can we make this happen automatically without you constantly having
// to repair it?"). Pure (no window, no document), so Node tests it (test/commands.test.js); editor.js draws the
// buttons and menu items, and binds each command's run, isEnabled, and isChecked.
//
// To add a command: one entry in COMMAND_DEFS (its label, and its key if it has one), one place in LAYOUT (a group,
// and the surfaces it's on), and its run in editor.js (COMMANDS). docs/editor.md, "Commands and the toolbar".

import { SLOTS } from './pages.js';
import { SPECIAL_INSERTS } from './spaces.js';

/**
 * The menubar's menus, in order. The rows of buttons follow it (ROWS, below): the view row, then format, then insert,
 * as View comes before Format and Format before Insert (Randal, 30 Dec 2026: rows follow the menus).
 */
export const MENUBAR_ORDER = Object.freeze(['File', 'Edit', 'View', 'Format', 'Insert', 'Tools']);

/** The surfaces a command can be on: a row of buttons, the menubar's menu, the text's context menu. */
export const SURFACES = Object.freeze(['row', 'menu', 'context']);

/** The families with a place in the text's context menu (Format ▸, Insert ▸). View has none. */
export const CONTEXT_FAMILIES = Object.freeze(['format', 'insert']);

/** Each row's name, for Customize… and the row's own label. */
export const ROW_LABELS = Object.freeze({ format: 'Format row', insert: 'Insert row', view: 'View row' });

/**
 * Every View, Format, and Insert command once. `label`: its name in a menu; `button`: its name on a button, where shorter;
 * `glyph`: what a button shows instead of an icon (its name then starts with it: "x², Superscript"); `key`: the
 * shortcut, a letter with ⌘ or Ctrl (Shift+ or Alt+ for one with ⇧ or ⌥ too); `show`: the button shows its name beside its icon;
 * `hint`: more, in the button's tooltip only; `title`: a tooltip of its own; `className`: the button's look (B bold);
 * `needs`: what must be on for it to be there (`math`, `figure`, `cite`, `comments`, `pages`, `access`), else it's absent everywhere;
 * `menuOnly`: never offered as a button (Customize… leaves it out: the header and footer places); `view`: a View
 * command, whose key is read by view-modes.js rather than as a letter in the text; `check`: a menu checkbox; `radio`: a
 * choice among its submenu's, drawn checked or not; `menuButton`: a row button that opens a menu of choices (Align, Zoom,
 * Arrangement); `preview`: a row button that acts on the preview alone, drawn in the preview's bar; `toggle`: a row button that is on or off (aria-pressed), as its menu item is checked or not.
 * Icons are the editor's, by the command's id (ICONS in editor.js).
 */
export const COMMAND_DEFS = Object.freeze([
  // Format
  { id: 'h1', label: 'Heading 1', glyph: 'H1' },
  { id: 'heading', label: 'Heading 2', button: 'Heading', glyph: 'H' },
  { id: 'h3', label: 'Heading 3', glyph: 'H3' },
  { id: 'bold', label: 'Bold', glyph: 'B', key: 'B', className: 'di-b' },
  { id: 'italic', label: 'Italic', glyph: 'I', key: 'I', className: 'di-i' },
  // Underlining, ++words++: an addition to Markdown (docs/data-contract.md, "The Markdown").
  { id: 'underline', label: 'Underline', glyph: 'U', key: 'U', className: 'di-u' },
  { id: 'strike', label: 'Strikethrough', glyph: 'S', className: 'di-s' },
  { id: 'sup', label: 'Superscript', glyph: 'x²' },
  { id: 'sub', label: 'Subscript', glyph: 'x₂' },
  { id: 'link', label: 'Link', key: 'K' },
  { id: 'code', label: 'Code' },
  { id: 'codeblock', label: 'Code block' },
  { id: 'ul', label: 'Bulleted list' },
  { id: 'ol', label: 'Numbered list' },
  { id: 'quote', label: 'Quote' },
  // Align (align.js): one control, {align left|center|right} … {align end}. In a row it is a menu button showing the
  // side of the paragraph at the cursor; in the menus, Format → Align ▸. Its four choices are radios (the current side
  // checked; No alignment where there is no block), never buttons of their own (Randal, 26 Dec 2026: one control, not
  // three separate things).
  { id: 'align', label: 'Align', menuButton: true, title: 'Align: the paragraph at the cursor set left, center, or right' },
  { id: 'align-left', label: 'Left', menuOnly: true, radio: true, title: 'Align the selected paragraphs left' },
  { id: 'align-center', label: 'Center', menuOnly: true, radio: true, title: 'Center the selected paragraphs' },
  { id: 'align-right', label: 'Right', menuOnly: true, radio: true, title: 'Align the selected paragraphs right' },
  { id: 'align-none', label: 'No alignment', menuOnly: true, radio: true, title: 'Take the align block away, keeping its text' },
  // Insert
  { id: 'equation', label: 'Equation…', button: 'Equation', key: 'M', show: true, needs: 'math' },
  { id: 'figure', label: 'Figure…', button: 'Figure', show: true, needs: 'figure' },
  { id: 'table', label: 'Table', show: true },
  { id: 'footnote', label: 'Footnote', show: true },
  { id: 'citation', label: 'Citation…', button: 'Citation', show: true, needs: 'cite' },
  { id: 'reference', label: 'Cross-reference…', button: 'Cross-ref', show: true, needs: 'math' },
  { id: 'comment', label: 'Comment…', button: 'Comment', key: 'Alt+M', show: true, needs: 'comments', title: 'Comment on the selected words' },
  { id: 'suggest', label: 'Suggest a change…', button: 'Suggest', needs: 'comments', title: 'Suggest other words for the selected ones, for someone to accept or reject' },
  { id: 'rule', label: 'Horizontal rule' },
  { id: 'break-page', label: 'Page break', hint: 'Insert, then Break, has column and section breaks' },
  { id: 'break-column', label: 'Column break' },
  { id: 'break-section', label: 'Section break' },
  { id: 'break-wrap', label: 'Stop wrapping' },
  // Spaces and line breaks (spaces.js), two things (Randal, 26 Dec 2026): Space… (a space Markdown keeps, as wide as
  // chosen, and whether the words either side stay together) and Line break… (single, 1.5, double, or a custom amount
  // of space after it). Each opens its dialog, the usual choice ready, so Enter puts it in. Both are on the insert row by
  // default, side by side (Randal looked for each there).
  { id: 'space', label: 'Space…', button: 'Space', title: 'Space: one Markdown won’t collapse, as wide as you choose, or keeping the words either side together' },
  { id: 'line-break', label: 'Line break…', button: 'Line break', title: 'Line break: a new line in the same paragraph, single, 1.5, double, or with space you choose after it' },
  // Insert → Special character ▸: the hyphens, which are neither spaces nor line breaks.
  ...SPECIAL_INSERTS.map(sp => ({ id: sp.id, label: sp.label, menuOnly: true })),
  // Insert → Header or footer ▸ (Pages layout): a block for one of the six places, in the menu only.
  ...SLOTS.map(sl => ({ id: 'slot-' + sl.path.replace('.', '-'), label: sl.label, needs: 'pages', menuOnly: true })),
  // Insert → Access… (#134): wording for some readers only, by the conditions the app declares (access.js).
  // In the menu only, as it was before the registry (and in the palette); never a button.
  { id: 'access', label: 'Access…', needs: 'access', menuOnly: true },
  { id: 'box', label: 'Box…', button: 'Box', show: true, title: 'Box: a border around text (around the selected lines; in a quote or a list, around all of it)' },
  { id: 'edit', label: 'Edit the block at the cursor', button: 'Edit', key: 'E', show: true,
    title: 'Put the cursor in a citation, figure, equation, reference, break, or box' },
  // View: the editor's ways of showing the text, never what it says. Every one is in the View menu; each that makes
  // sense as a button is in the view row too. Their keys are read where the editor reads them (view-modes.js: zoomKey,
  // focusKey; the palette's ⌘/; the arrangements' ⌥⌘1…), never as letters in the text (`view`).
  // Arrangement: in the row a menu button with the host's arrangements and the toggle (⌘\); in the menu, Arrangement ▸.
  { id: 'arrangement', label: 'Arrangement', menuButton: true, needs: 'arrangement', view: true, title: 'Arrangement: the text and the preview side by side, stacked, or one alone' },
  // Layout ▸ (Web, Print, Annotated) in the menu; in the row, one button each, the one in view pressed (Randal, 1 Jan
  // 2027: "So are we converging on these views? Print, Web, Annotated"). `pages` keeps its id from when it was alone.
  { id: 'page-layout', label: 'Layout', menuOnly: true, needs: 'pageViews', view: true },
  { id: 'web', label: 'Web view', toggle: true, needs: 'pageViews', view: true, preview: true, title: 'Web: the page flowing, as a site shows it' },
  { id: 'pages', label: 'Print view', toggle: true, needs: 'pageViews', view: true, preview: true, title: 'Print: the pages as they print' },
  { id: 'annotated', label: 'Annotated view', toggle: true, needs: 'annotated', view: true, preview: true, title: 'Annotated: the pages made smaller, with their comments beside them' },
  // Page: the paper, margins, headers, and footers, in Document settings (Randal, 1 Jan 2027: one button, as the
  // settings have one tab).
  { id: 'page-settings', label: 'Page…', needs: 'pageSettings', view: true, preview: true, title: 'Page: the paper, margins, headers, and footers, in Document settings' },
  // Zoom: one choice in the row's layout, drawn as two menu buttons, one over each pane, showing its size; the menu is
  // Zoom in, Zoom out, 80% to 200%, and Actual size. In the menu, Zoom ▸.
  { id: 'zoom', label: 'Zoom', menuButton: true, view: true, title: 'Zoom the text, and the preview: a button over each' },
  { id: 'zoom-in', label: 'Zoom in', key: '+', view: true, menuOnly: true },
  { id: 'zoom-out', label: 'Zoom out', key: '−', view: true, menuOnly: true },
  { id: 'zoom-reset', label: 'Actual size', key: '0', view: true, menuOnly: true },
  { id: 'focus-mode', label: 'Focus mode', key: 'Shift+F', check: true, toggle: true, view: true,
    title: 'Focus mode: the paragraph you are in bright, the rest dimmed' },
  { id: 'tidy', label: 'Tidy: markers as chips', button: 'Tidy', check: true, toggle: true, needs: 'tidy', view: true,
    title: 'Tidy: citations, figures, and math shown as chips' },
  // Show toolbar and Grammarly: the menu's only. A button that hides the buttons would hide itself, and Grammarly shows
  // only once its extension is seen. Customize toolbar… is at the top of the View menu, in the palette, and a button
  // at the view row's end (Randal, 30 Dec 2026: he looked for it in View and didn't see it under Toolbar ▸).
  { id: 'toolbar', label: 'Show toolbar', check: true, menuOnly: true, view: true },
  { id: 'toolbar-customize', label: 'Customize toolbar…', view: true, title: 'Customize toolbar: which buttons each row shows, and the rows\' order' },
  { id: 'grammarly', label: 'Grammarly', check: true, menuOnly: true, view: true },
  { id: 'show-resolved', label: 'Show resolved comments', check: true, toggle: true, needs: 'comments', view: true,
    title: 'Show resolved comments' },
  { id: 'preview-comments', label: 'Show comments in preview', check: true, toggle: true, needs: 'comments', view: true, preview: true,
    title: 'Show comments in the Web preview (off: it reads clean)' },
  { id: 'plain', label: 'Plain: just the text', view: true, title: 'Plain: just the text (Escape leaves)' },
  { id: 'proofread', label: 'Proofread: just the prose', view: true, title: 'Proofread: just the prose, for a grammar checker' },
  { id: 'palette', label: 'Command palette…', key: '/', needs: 'palette', view: true, title: 'Command palette: find any command' }
].map(d => Object.freeze(d)));

/**
 * The commands that finish or keep a sitting, defined here as the Format and Insert ones are, so the head's buttons,
 * File, and the command palette (which reads the menus as drawn) share one label and one key. Not in a family: never
 * a row button, so Customize toolbar leaves them out (`menuOnly`); the head holds them (`head`). `file`: a File
 * command, whose key editor.js binds itself (⌘S from anywhere in the editor, ⌘Enter for Done), never the text pane's.
 * Done and Discard changes… are there only when the host passes `file.close` (close.js); Done's label is the host's
 * `file.doneLabel` where given. docs/versions-and-save.md, "Done, Save, and Discard".
 */
export const FILE_COMMAND_DEFS = Object.freeze([
  { id: 'done', label: 'Done', key: 'Enter', file: true, head: true, menuOnly: true, title: 'Save, then go back' },
  { id: 'save', label: 'Save', key: 'S', file: true, head: true, menuOnly: true, title: 'Save and keep editing' },
  { id: 'discard', label: 'Discard changes…', file: true, head: true, menuOnly: true, title: 'Go back to the text as it was when you opened it, then close' }
].map(d => Object.freeze(d)));

/**
 * Other words for commands, for the command palette (palette.js): typing one finds the command ("hr" or "line" finds
 * Horizontal rule, "word" finds Count…). By command id, for the Format and Insert commands above and for the menubar's
 * own (File, Edit, View, Tools). Words only: they change nothing a menu or a button shows.
 */
export const SYNONYMS = Object.freeze({
  h1: ['title', 'heading'], heading: ['subheading', 'h2', 'section title'], h3: ['subsection'],
  bold: ['strong', 'emphasis'], italic: ['emphasis', 'slant', 'em'], strike: ['strikeout', 'delete', 'cross out'],
  sup: ['superscript', 'raise', 'power'], sub: ['subscript', 'lower'], link: ['url', 'hyperlink', 'web address'],
  code: ['monospace', 'inline code'], codeblock: ['fenced code', 'pre', 'listing'], ul: ['bullets', 'unordered list'],
  ol: ['numbers', 'ordered list'], quote: ['blockquote', 'quotation'],
  'align-left': ['align left', 'flush left', 'ragged right'], 'align-center': ['center', 'align center', 'centered'],
  'align-right': ['align right', 'flush right'], 'align-none': ['unalign', 'remove alignment', 'no align', 'plain alignment'],
  equation: ['maths', 'math', 'formula', 'latex', 'tex'], figure: ['image', 'picture', 'photo', 'chart', 'graphic'],
  table: ['grid', 'rows', 'columns', 'spreadsheet'], footnote: ['note', 'endnote'],
  citation: ['cite', 'reference', 'source', 'bibliography'], reference: ['cross-reference', 'xref', 'ref', 'see figure'],
  comment: ['note', 'annotate', 'remark', 'feedback'], suggest: ['suggestion', 'track changes', 'tracked changes', 'propose', 'edit', 'review'], rule: ['hr', 'line', 'divider', 'separator'],
  'break-page': ['new page', 'page break'], 'break-column': ['new column'], 'break-section': ['new section', 'columns'],
  'break-wrap': ['clear', 'stop wrap', 'float'],
  space: ['nbsp', 'non-breaking space', 'no-break space', 'hard space', 'keep together', 'extra space', 'gap', 'wide space', 'em space', 'thin space', 'narrow space'],
  'line-break': ['new line', 'soft return', 'br', 'shift enter', 'double space', 'line spacing', 'blank line', 'vertical space'],
  'soft-hyphen': ['shy', 'hyphenation', 'discretionary hyphen', 'special character'], 'nb-hyphen': ['hard hyphen', 'no-break hyphen', 'special character'],
  box: ['border', 'callout', 'sidebar', 'frame', 'aside'],
  edit: ['open', 'change block'], access: ['audience', 'reviewer', 'restrict', 'only', 'condition', 'blind review', 'members'],
  'access-copy': ['download', 'reviewer copy', 'copy for', 'audience'], reveals: ['anonymous', 'anonymize', 'blind review', 'names', 'self-citation', 'identity', 'reveal', 'what this copy reveals', 'private names', 'private topics', 'sensitive words'],
  'access-summary': ['audience', 'who reads', 'who sees', 'readers', 'passages', 'reviewer', 'condition', 'overview'],
  'access-bar': ['audience', 'preview as', 'condition', 'view as'],
  'file-new': ['blank', 'start'], 'file-open': ['load'], open: ['import file', 'docx', 'word file', 'markdown file'],
  import: ['bibtex', 'ris', 'references'], save: ['keep', 'store'], 'save-version': ['snapshot', 'checkpoint', 'name version'],
  versions: ['history', 'snapshots'], revert: ['undo all', 'go back', 'restore'], settings: ['document settings', 'preferences', 'options'],
  print: ['pdf', 'paper'], undo: ['back'], redo: ['again'], 'select-all': ['everything'], find: ['search', 'replace'],
  'find-versions': ['search history'], tidy: ['chips', 'markers'], toolbar: ['buttons'], 'toolbar-customize': ['buttons', 'arrange toolbar'],
  plain: ['focus', 'distraction free', 'just text'], proofread: ['grammar', 'spelling', 'grammarly'],
  'show-resolved': ['resolved comments'], 'preview-comments': ['highlights'], 'print-comments': ['pdf', 'paper', 'margin'], 'print-tiles': ['poster', 'tile', 'large paper', 'join', 'several sheets'],
  count: ['word', 'word count', 'words', 'characters', 'length', 'statistics'], comments: ['threads', 'discussion', 'review'],
  'compare-versions': ['diff', 'changes', 'compare'], 'who-wrote-what': ['authorship', 'blame', 'authors'],
  'check-cues': ['citations', 'cues'], 'layout-toggle': ['preview', 'side by side'], 'view-web': ['web page'], 'view-pages': ['pages', 'print layout', 'pagination'], 'view-annotated': ['comments', 'margin', 'sidebar', 'notes', 'review'], 'page-settings': ['paper size', 'margins', 'headers', 'footers', 'page setup'],
  palette: ['commands', 'search menus', 'actions'],
  done: ['close', 'finish', 'save and close', 'back', 'exit'], discard: ['throw away', 'cancel changes', 'abandon', 'revert all', 'close without saving']
});

const R = 'row', M = 'menu', C = 'context';
const at = (id, on, extra = {}) => Object.freeze({ id, on: Object.freeze(on), ...extra });

/**
 * The one layout: for each family (format, insert), its groups in order, and in each group its commands in order,
 * each with the surfaces it's on. A row, a menu, and a context submenu are this list filtered to their surface, so
 * where a command is on two of them, its order and its group are the same on both. A separator (a menu's line, a
 * row's divider) goes between groups. A submenu (`submenu`: its commands) stands in the menus where a row has one
 * of them as a button (Insert → Break ▸ where the row has Page break). `context`: the context menu's id for it,
 * where that differs (h2: the line's heading level, a radio). Hosts' commands go in the `host` group (empty here).
 */
export const LAYOUT = Object.freeze({
  format: Object.freeze([
    Object.freeze({ id: 'headings', items: Object.freeze([at('h1', [M, C]), at('heading', [R, M, C], { context: 'h2' }), at('h3', [M, C]), at('normal', [C])]) }),
    Object.freeze({ id: 'emphasis', items: Object.freeze([at('bold', [R, M]), at('italic', [R, M]), at('underline', [R, M, C]), at('strike', [R, M, C]), at('sup', [R, M, C]), at('sub', [R, M, C])]) }),
    Object.freeze({ id: 'code', items: Object.freeze([at('link', [R, M]), at('code', [R, M, C]), at('codeblock', [M])]) }),
    Object.freeze({ id: 'blocks', items: Object.freeze([at('ul', [R, M, C]), at('ol', [R, M, C]), at('quote', [R, M, C]),
      at('align', [R, M, C], { label: 'Align', icon: 'align', submenu: Object.freeze(['align-left', 'align-center', 'align-right', 'align-none']) })]) }),
    Object.freeze({ id: 'host', items: Object.freeze([]) })
  ]),
  insert: Object.freeze([
    // Randal's three groups: the numbered things; the things that point elsewhere; layout. Then Edit.
    Object.freeze({ id: 'numbered', items: Object.freeze([at('equation', [R, M, C]), at('figure', [R, M, C]), at('table', [R, M, C])]) }),
    // Comment… with them (Randal's review of #143); in the context menu it's an added item at the top (comments.js).
    Object.freeze({ id: 'pointers', items: Object.freeze([at('footnote', [R, M, C]), at('citation', [R, M, C]), at('reference', [R, M, C]), at('comment', [R, M]), at('suggest', [M])]) }),
    // Access… (#134): a group of its own in the Insert menu, as the passage is for some readers only.
    Object.freeze({ id: 'access', items: Object.freeze([at('access', [M])]) }),
    Object.freeze({ id: 'layout', items: Object.freeze([at('rule', [R, M]), at('break-page', [R]),
      at('break', [M, C], { label: 'Break', icon: 'break', submenu: Object.freeze(['break-page', 'break-column', 'break-section', 'break-wrap']) }),
      at('space', [R, M, C]), at('line-break', [R, M, C]),
      at('special', [M, C], { label: 'Special character', icon: 'special', submenu: Object.freeze(SPECIAL_INSERTS.map(sp => sp.id)) }),
      at('slot', [M], { label: 'Header or footer', submenu: Object.freeze(SLOTS.map(sl => 'slot-' + sl.path.replace('.', '-'))) }),
      at('box', [R, M, C])]) }),
    Object.freeze({ id: 'host', items: Object.freeze([]) }),
    Object.freeze({ id: 'edit', items: Object.freeze([at('edit', [R, M])]) })
  ]),
  // View: the View menu, and the view row (each command here that isn't menu-only), in the menu's order. Arrangement
  // and Layout are drawn by the editor (the host's arrangements, the page views it offers).
  view: Object.freeze([
    Object.freeze({ id: 'arrange', items: Object.freeze([at('arrangement', [R, M]), at('page-layout', [M]), at('web', [R]), at('pages', [R]), at('annotated', [R])]) }),
    Object.freeze({ id: 'page', items: Object.freeze([at('page-settings', [R, M])]) }),
    Object.freeze({ id: 'zoom', items: Object.freeze([at('zoom', [R, M], { label: 'Zoom', icon: 'zoom', submenu: Object.freeze(['zoom-in', 'zoom-out', 'zoom-reset']) })]) }),
    Object.freeze({ id: 'focus', items: Object.freeze([at('focus-mode', [R, M])]) }),
    Object.freeze({ id: 'display', items: Object.freeze([at('tidy', [R, M]), at('grammarly', [M])]) }),
    Object.freeze({ id: 'comments', items: Object.freeze([at('show-resolved', [R, M]), at('preview-comments', [R, M])]) }),
    Object.freeze({ id: 'modes', items: Object.freeze([at('plain', [R, M]), at('proofread', [R, M])]) }),
    Object.freeze({ id: 'host', items: Object.freeze([]) }),
    Object.freeze({ id: 'palette', items: Object.freeze([at('palette', [R, M])]) }),
    // The toolbar itself: Show toolbar and Customize toolbar…, top level in the menu; Customize toolbar… last in the row.
    Object.freeze({ id: 'toolbar', items: Object.freeze([at('toolbar', [M]), at('toolbar-customize', [R, M])]) })
  ])
});

/**
 * The rows of buttons, in their default order, and the family of commands each holds (the menu of the same name): the
 * view row, the format row, and the insert row (Randal, 27 Dec 2026: "the View menu gets put into a row of buttons like
 * Format and Insert. And automatically. But allowing the user to edit this."). Read from MENUBAR_ORDER, so the rows
 * are always in the menus' order; a writer may reorder them in Customize toolbar (rowOrder).
 */
export const ROWS = Object.freeze(MENUBAR_ORDER.map(m => m.toLowerCase()).filter(m => Object.hasOwn(LAYOUT, m)));

/** The families of commands, one for each row, in the menubar's order: view, format, and insert. */
export const FAMILIES = ROWS;

const DEFS = new Map(COMMAND_DEFS.map(d => [d.id, d]));

/** A command's definition, or null. */
export function commandDef(id) { return DEFS.get(id) || null; }

/**
 * A button's spoken name: its visible text, starting with what it shows (WCAG 2.5.3, Label in Name), as the Equation
 * palette's keys do: "x², Superscript". A name that already holds its glyph ("Bold" for B) stays as it is; a hint
 * never goes in the name.
 */
export function glyphName(glyph, label) { return !glyph || label.includes(glyph) ? label : `${glyph}, ${label}`; }

/** A command's button: `{ name, label, tooltip }`; `keyName` words a key for this computer (⌘B or Ctrl+B). */
export function buttonText(def, keyName = k => k) {
  const label = def.button || def.label.replace(/…$/, '');
  return { label, name: glyphName(def.glyph, label), tooltip: def.title ? def.title + (def.key ? ` (${keyName(def.key)})` : '')
    : label + (def.hint ? ` (${def.hint})` : '') + (def.key ? ` (${keyName(def.key)})` : '') };
}

const family = name => {
  if (!LAYOUT[name]) throw new TypeError(`No such family: ${name} (format, insert, or view).`);
  return LAYOUT[name];
};

/**
 * A surface's groups, in order: `layoutFor('insert', 'menu', { has })` is the Insert menu, `('format', 'row')` the
 * format row, `('insert', 'context')` the context menu's Insert ▸. Each group is a list of entries, `{ id }` or, for
 * a submenu, `{ id, label, icon, submenu: [ids] }`. `has(id)` says whether the editor offers a command here (its
 * block loaded, the host's `insert` option): one it doesn't is left out, and so is a group or a submenu left empty.
 * `ids: 'context'` gives the context menu's ids (h2 for heading). `extra`: hosts' entries, `{ id, group, on }`.
 * @returns {Array<{ group: string, items: Array<object> }>}
 */
export function layoutFor(name, surface, { has = () => true, ids = null, extra = [] } = {}) {
  const out = [];
  for (const g of family(name)) {
    const items = [...g.items, ...extra.filter(x => x.group === g.id && x.family === name)];
    const list = [];
    for (const it of items) {
      if (!it.on.includes(surface)) continue;
      if (it.submenu) {
        const sub = it.submenu.filter(id => has(id));
        if (sub.length) list.push({ id: it.id, label: it.label, icon: it.icon, submenu: sub });
      } else if (has(it.id)) list.push({ id: ids === 'context' && it.context ? it.context : it.id });
    }
    if (list.length) out.push({ group: g.id, items: list });
  }
  return out;
}

/** Every command of a family, in layout order, submenus' commands in their place (each once). */
export function familyCommands(name, { has = () => true, extra = [] } = {}) {
  const seen = new Set(), out = [];
  for (const g of family(name)) {
    for (const it of [...g.items, ...extra.filter(x => x.group === g.id && x.family === name)]) {
      // A menu button (Align) is a command of its own, before its choices.
      for (const id of it.submenu ? [...(DEFS.get(it.id)?.menuButton ? [it.id] : []), ...it.submenu] : [it.id]) {
        if (seen.has(id) || !DEFS.has(id) && !extra.some(x => x.id === id) || !has(id)) continue;
        seen.add(id); out.push({ id, group: g.id });
      }
    }
  }
  return out;
}

/** The group a command belongs to in its family, or null. */
export function groupOf(name, id, extra = []) {
  return familyCommands(name, { extra }).find(x => x.id === id)?.group || null;
}

/**
 * Where a command sits in the context menu's submenus: `{ menu, section, order }` (`menu`: format, insert, or break;
 * `section`: its group; `order`: its place), or null for one that isn't in them. context-menu.js orders Format ▸ and
 * Insert ▸ by this, so they follow the menubar's menus.
 */
export function contextPlace(contextId) {
  let order = 0;
  for (const name of CONTEXT_FAMILIES) {
    for (const g of family(name)) {
      for (const it of g.items) {
        order++;
        if (!it.on.includes(C)) continue;
        if ((it.context || it.id) === contextId) return { menu: name, section: g.id, order };
        if (it.submenu?.includes(contextId)) return { menu: it.id, section: it.id, order: order + it.submenu.indexOf(contextId) / 100 };
      }
    }
  }
  return null;
}

/** The context submenus' sections, in order: { format: [...group ids], insert: [...], break: ['break'] }. */
export function contextSections() {
  const out = {};
  for (const name of CONTEXT_FAMILIES) {
    out[name] = family(name).map(g => g.id);
    for (const g of family(name)) for (const it of g.items) if (it.submenu) out[it.id] = [it.id];
  }
  return out;
}

/**
 * Compare two surfaces' groups (layoutFor's results) over the commands both have, submenus' commands in their place:
 * the same order, and two commands share a group on one exactly when they share one on the other. Returns the
 * problems in words (an empty list when they agree). The guard test runs it on the Format and Insert menus against
 * the rows, and the browser check on the menus and rows as drawn.
 */
export function compareSurfaces(a, b) {
  const flat = groups => groups.flatMap((g, k) => g.items.flatMap(it => (it.submenu || [it.id]).map(id => ({ id, k }))));
  const fa = flat(a), fb = flat(b);
  const both = new Set(fa.map(x => x.id).filter(id => fb.some(y => y.id === id)));
  const ca = fa.filter(x => both.has(x.id)), cb = fb.filter(x => both.has(x.id));
  const problems = [];
  const oa = ca.map(x => x.id).join(' '), ob = cb.map(x => x.id).join(' ');
  if (oa !== ob) problems.push(`order differs: ${oa} / ${ob}`);
  for (let i = 0; i < ca.length; i++) {
    for (let j = i + 1; j < ca.length; j++) {
      const y = cb.find(x => x.id === ca[j].id), x = cb.find(z => z.id === ca[i].id);
      if ((ca[i].k === ca[j].k) !== (x.k === y.k)) problems.push(`${ca[i].id} and ${ca[j].id} are ${ca[i].k === ca[j].k ? '' : 'not '}in one group on the first, but ${x.k === y.k ? '' : 'not '}on the second`);
    }
  }
  return problems;
}

// ---------- Customizing the rows (View → Customize toolbar…) ----------

/**
 * A divider in a stored row: `{ format: ['heading', '|', 'bold', 'italic', …] }`. A row wraps at its dividers when
 * narrow, never between two buttons with no divider between them. By default a divider goes between the layout's
 * groups; a writer may add, move, and remove them.
 */
export const TOOLBAR_DIVIDER = '|';

/**
 * What a writer may put in a row: every command of its family the editor offers, in layout order (`{ id, group,
 * shown }`; `shown`: in the row by default). Menu-only commands (Heading 1, Code block, Column break) can be added.
 */
export function rowChoices(row, { has = () => true, extra = [] } = {}) {
  const inRow = new Set(layoutFor(row, R, { has, extra }).flatMap(g => g.items.map(i => i.id)));
  return familyCommands(row, { has, extra }).filter(x => !DEFS.get(x.id)?.menuOnly).map(x => ({ ...x, shown: inRow.has(x.id) }));
}

/** A row's list with its dividers tidied: none at the start or the end, and never two together. */
export function tidyDividers(list) {
  const out = [];
  for (const x of list) {
    if (x === TOOLBAR_DIVIDER && (!out.length || out[out.length - 1] === TOOLBAR_DIVIDER)) continue;
    out.push(x);
  }
  if (out[out.length - 1] === TOOLBAR_DIVIDER) out.pop();
  return out;
}

/** A row's groups (layoutFor's or rowLayout's results) as a stored row holds them: ids, a divider between groups. */
export function layoutList(groups) {
  return groups.flatMap((g, k) => [...(k ? [TOOLBAR_DIVIDER] : []), ...g.items.map(i => i.id)]);
}

/**
 * A stored toolbar layout, checked: `{ view: [ids], format: [ids], insert: [ids], order?: [rows] }`, each the commands
 * shown in that row, in order, with TOOLBAR_DIVIDER (`'|'`) where a divider goes, and `order` the rows' order where the
 * writer changed it (rowOrder). A row left out (or not a list) is the default (so a
 * layout stored before the view row existed shows the view row's defaults); unknown ids and
 * repeats are dropped, and dividers tidied (tidyDividers). Anything else gives null (the defaults). Never throws: a
 * layout stored by another version reads as well as it can.
 */
export function normalizeToolbarLayout(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const out = {};
  for (const row of ROWS) {
    if (!Array.isArray(value[row])) continue;
    const known = new Set(familyCommands(row).filter(x => !DEFS.get(x.id)?.menuOnly).map(x => x.id)), seen = new Set();
    out[row] = tidyDividers(value[row].filter(id => id === TOOLBAR_DIVIDER
      || typeof id === 'string' && known.has(id) && !seen.has(id) && seen.add(id)));
  }
  // The writer's order of the rows (Customize toolbar), where they changed it: known rows, each once.
  if (Array.isArray(value.order)) {
    const order = [...new Set(value.order.filter(r => ROWS.includes(r)))];
    if (order.length) out.order = order;
  }
  if (!Object.keys(out).length) return null;
  // The buttons the default rows held when it was saved (toolbarDefaults), so buttons that joined a default row since
  // can join it too (rowLayout). An unreleased form of this branch kept `known` (every button a writer could choose);
  // it isn't read: a button that was only in Customize toolbar's list then and is on a default row now never reached
  // such a layout. Without `defaults`, ROW_ADDITIONS decide.
  if (Array.isArray(value.defaults)) out.defaults = [...new Set(value.defaults.filter(id => typeof id === 'string' && /^[a-z][a-z0-9-]{0,39}$/.test(id)))];
  return out;
}

/**
 * Buttons added to a default row after toolbar layouts were first kept (0.6.0). A kept layout that doesn't say what
 * the default rows held (no `defaults`, from before 0.6.1) gets these as new; one that does gets every default button
 * that wasn't on a default row when it was saved (withNewDefaults).
 */
export const ROW_ADDITIONS = Object.freeze(['space', 'line-break']);

/** Every button a writer could choose now, in both rows (hosts' too): what Customize toolbar can offer. */
export function toolbarKnown({ extra = [] } = {}) {
  return ROWS.flatMap(row => familyCommands(row, { extra }).filter(x => !DEFS.get(x.id)?.menuOnly).map(x => x.id));
}

/**
 * The buttons on the default rows now, in both rows (hosts' too, whatever a host turns off): kept with a writer's
 * layout as its `defaults`, so a button that joins a default row later, even one that was in Customize toolbar's list
 * already, still reaches them, and one they took out of a default row stays out.
 */
export function toolbarDefaults({ extra = [] } = {}) {
  return ROWS.flatMap(row => layoutList(layoutFor(row, R, { extra })).filter(id => id !== TOOLBAR_DIVIDER));
}

/**
 * A writer's row with the default buttons added since they saved it (Randal, 26 Dec 2026: Space "does not seem to show
 * up in the insert bar"): a kept layout listed only what was there when it was saved, so a button that joined the
 * default row later, the editor's or a host's, never reached anyone who had customized. Each default button that wasn't
 * on a default row when the layout was saved (`defaults`; without it, ROW_ADDITIONS) goes in beside a neighbor from its own default group that the
 * writer's row has (after the one before it, or before the one after it), or else in a group of its own where the
 * default row has it. One the writer took out of a default row stays out: it was among the defaults then.
 * @param {string} row
 * @param {string[]} mine  The writer's row, with dividers.
 * @param {string[]|undefined} defaults  The default rows' buttons when it was saved (toolbarDefaults).
 */
export function withNewDefaults(row, mine, defaults, { has = () => true, extra = [] } = {}) {
  const def = layoutList(layoutFor(row, R, { has, extra })), knew = Array.isArray(defaults) ? new Set(defaults) : null;
  const out = mine.slice();
  def.forEach((id, i) => {
    if (id === TOOLBAR_DIVIDER || out.includes(id) || (knew ? knew.has(id) : !ROW_ADDITIONS.includes(id))) return;
    // Beside a neighbor from its own group, if the writer's row has one; else a group of its own, after the run that
    // holds the nearest button before it (or first, when there is none).
    const a = def.lastIndexOf(TOOLBAR_DIVIDER, i) + 1, z = def.indexOf(TOOLBAR_DIVIDER, i) < 0 ? def.length : def.indexOf(TOOLBAR_DIVIDER, i);
    const present = x => x !== TOOLBAR_DIVIDER && out.includes(x);
    const before = def.slice(a, i).reverse().find(present), after = def.slice(i + 1, z).find(present);
    if (before) out.splice(out.indexOf(before) + 1, 0, id);
    else if (after) out.splice(out.indexOf(after), 0, id);
    else {
      const prev = def.slice(0, i).reverse().find(present);
      if (!prev) { out.unshift(id, TOOLBAR_DIVIDER); return; }
      const end = out.indexOf(TOOLBAR_DIVIDER, out.indexOf(prev));
      out.splice(end < 0 ? out.length : end, 0, TOOLBAR_DIVIDER, id);
    }
  });
  return tidyDividers(out);
}

/**
 * A row's groups as shown: the default (the layout's row surface, a divider between its groups), or the writer's own
 * list (`user[row]`, from normalizeToolbarLayout) in their order, split at their dividers. Commands the editor doesn't
 * offer here are left out either way, and so is a group left empty. A writer's group is named for its first command's
 * group in the layout. Default buttons added since the writer saved their list join it (withNewDefaults).
 * @returns {Array<{ group: string, items: Array<{ id }> }>}
 */
export function rowLayout(row, user, { has = () => true, extra = [] } = {}) {
  const mine = user && Array.isArray(user[row]) ? withNewDefaults(row, user[row], user.defaults, { has, extra }) : null;
  if (!mine) return layoutFor(row, R, { has, extra });
  const out = [];
  let open = false;
  for (const id of mine) {
    if (id === TOOLBAR_DIVIDER) { open = false; continue; }
    if (!has(id)) continue;
    const group = groupOf(row, id, extra);
    if (!group) continue;
    // A menu button (Align) carries its choices, as the default row has them.
    const lay = family(row).flatMap(g => g.items).find(it => it.id === id && it.submenu);
    const item = lay ? { id, label: lay.label, icon: lay.icon, submenu: lay.submenu.filter(x => has(x)) } : { id };
    if (open) out[out.length - 1].items.push(item);
    else { out.push({ group, items: [item] }); open = true; }
  }
  return out;
}

/**
 * The rows in the order they're drawn: the writer's (`user.order`, from Customize toolbar), else the default (ROWS, the
 * menubar's order). A row the writer's order doesn't name (one added to the editor since they saved it) goes in where
 * the default has it: after the nearest row before it in ROWS that their order has, or first.
 * @param {{ order?: string[] }|null} user  A stored layout (normalizeToolbarLayout), or null.
 * @returns {string[]}
 */
export function rowOrder(user) {
  const out = user && Array.isArray(user.order) ? [...new Set(user.order.filter(r => ROWS.includes(r)))] : [];
  if (!out.length) return ROWS.slice();
  ROWS.forEach((row, i) => {
    if (out.includes(row)) return;
    const prev = ROWS.slice(0, i).reverse().find(r => out.includes(r));
    out.splice(prev ? out.indexOf(prev) + 1 : 0, 0, row);
  });
  return out;
}

/** The default layout as a stored layout would hold it (for Restore defaults, and to tell whether one is changed). */
export function defaultToolbarLayout({ has = () => true, extra = [] } = {}) {
  return Object.fromEntries(ROWS.map(row => [row, layoutList(layoutFor(row, R, { has, extra }))]));
}

/**
 * Where a writer's toolbar layout is kept: the host's store (`toolbarStore`: `{ get(), set(layout | null) }`, either
 * may return a promise), else this browser's localStorage under `key` (one layout per person, across documents), else
 * nowhere (storage off: the layout lasts as long as the page). `set(null)` forgets it (Restore defaults).
 */
export function createToolbarStore(host, { storage = globalThis.localStorage, key = 'draft-inator:toolbar' } = {}) {
  if (host && typeof host.get === 'function' && typeof host.set === 'function') {
    return { async get() { try { return normalizeToolbarLayout(await host.get()); } catch { return null; } },
      async set(v) { try { await host.set(v ? normalizeToolbarLayout(v) : null); return true; } catch { return false; } } };
  }
  let memory = null;
  return {
    async get() {
      try { const s = storage?.getItem(key); if (s != null) return normalizeToolbarLayout(JSON.parse(s)); } catch { /* storage off, or not JSON */ }
      return memory;
    },
    async set(v) {
      memory = v ? normalizeToolbarLayout(v) : null;
      try { if (memory) storage.setItem(key, JSON.stringify(memory)); else storage.removeItem(key); return true; } catch { return false; }
    }
  };
}

/**
 * The commands themselves, for one editor: each definition with `run`, `isEnabled`, and `isChecked` bound by the
 * editor (`bind(id, { run, isEnabled, isChecked })`; by default `run` calls `fallback(id)`, and a command is enabled
 * and unchecked). `define(def, { family, group, on })` adds a host's command to a group of the layout (the `host`
 * groups), on the surfaces given (default row and menu); its id must be new. `family: null` adds a command that is in
 * neither row nor the Format and Insert menus (a host's item in File, Edit, View, Tools, or a menu of its own), so it
 * still runs, and is enabled, through the registry. A host's toolbar items (toolbar.js) are `host:<id>`.
 * `remove(id)` takes an added command away again (never one of the editor's own).
 */
export function createCommandRegistry({ fallback = () => {} } = {}) {
  const cmds = new Map([...COMMAND_DEFS, ...FILE_COMMAND_DEFS].map(d => [d.id, { ...d, group: null }]));
  const extra = [];
  for (const name of FAMILIES) for (const x of familyCommands(name)) cmds.get(x.id).group = x.group;
  const api = {
    get: id => cmds.get(id) || null,
    list: () => [...cmds.values()],
    extra: () => extra.slice(),
    bind(id, fns = {}) { const c = cmds.get(id); if (!c) throw new TypeError(`No command "${id}".`); Object.assign(c, fns); return c; },
    define(def, { family: fam = 'insert', group = 'host', on = [R, M] } = {}) {
      if (!def || typeof def.id !== 'string' || !/^(?:[a-z][a-z0-9-]{0,39}|host:[A-Za-z0-9][\w-]{0,39})$/.test(def.id)) throw new TypeError('A command needs an id of lowercase letters, numbers, and hyphens.');
      if (cmds.has(def.id)) throw new TypeError(`The command "${def.id}" is already defined.`);
      if (typeof def.label !== 'string' || !def.label.trim()) throw new TypeError(`The command "${def.id}" needs a label.`);
      if (fam === null) { cmds.set(def.id, { ...def, group: null, added: true }); return cmds.get(def.id); }
      if (!family(fam).some(g => g.id === group)) throw new TypeError(`No group "${group}" in ${fam}.`);
      cmds.set(def.id, { ...def, group, added: true });
      extra.push(Object.freeze({ id: def.id, family: fam, group, on: Object.freeze(on.filter(s => s !== C)) }));
      return cmds.get(def.id);
    },
    remove(id) {
      if (!cmds.get(id)?.added) return false;
      cmds.delete(id);
      const at = extra.findIndex(x => x.id === id);
      if (at >= 0) extra.splice(at, 1);
      return true;
    },
    run(id) { const c = cmds.get(id); if (!c || !api.isEnabled(id)) return undefined; return c.run ? c.run() : fallback(id); },
    isEnabled(id) { const c = cmds.get(id); return !!c && (typeof c.isEnabled === 'function' ? !!c.isEnabled() : true); },
    isChecked(id) { const c = cmds.get(id); return !!c && typeof c.isChecked === 'function' && !!c.isChecked(); }
  };
  return api;
}
