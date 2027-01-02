// draft.inator: breaks for print and PDF (docs/data-contract.md, "Breaks"). One line of its own:
//
//   {break page}                                  a new page starts here
//   {break column}                                the next column starts here (inside columns)
//   {break section}                               a new section, on a new page
//   {break section | start:continuous | columns:2}   a new section on the same page, in two columns
//   {break section | columns:2 | gap:1cm | divider:yes}   the columns 1 cm apart, with a line between them
//   {break section | orientation:landscape}       its pages lie on their side (or portrait); not for start:continuous
//   {break section | columns:2 | divider:yes | divider_width:2pt | divider_style:dashed | divider_color:rose}   its look
//   {break section | columns:2 | balance:no}      on paper, each column fills the page before the next one starts
//   {break wrap}                                  stop wrapping: what follows starts below a floated figure or box
//
// On screen each is a labeled marker (a dashed rule saying "Page break"); in print the marker is hidden and only the
// break is left. Options after a `|`, as in {cite …} and {figure …}; ones this doesn't know, and kinds it doesn't know,
// are kept as written. Text that only mentions {break page} inside a line, and any in code, stays text.
// Plain browser JavaScript, no dependencies but code.js (where fenced code is), explain.js, column-style.js, and disclosure.js; the dialog builds its elements with the editor's el() (no inline handlers).

import { fenceMarks, containerMarks } from './code.js';
import { explainBreak } from './explain.js';
import { validGap, readGap, validLineWidth, validLineColor, readLineColor, LINE_STYLES } from './column-style.js';
import { COLORS } from './box.js';
import { makeDisclosure } from './disclosure.js';

/** The line: up to three spaces, `{break kind}` or `{break kind | options}`, then only spaces. */
export const BREAK = /^ {0,3}\{break[ \t]+([a-z][a-z0-9-]*)[ \t]*(\|[^{}\n]*)?\}[ \t]*$/;

/** The kinds this knows, in the order the menus and the dialog list them. */
export const KINDS = [
  { id: 'page', label: 'Page break', hint: 'A new page starts here.' },
  { id: 'column', label: 'Column break', hint: 'The next column starts here. Only does something inside a section with columns.' },
  { id: 'section', label: 'Section break', hint: 'A new section starts here: on a new page or not, with its own number of columns.' },
  // Word's "text wrapping break": on screen and on paper alike, what follows starts below any floated figure or box
  // instead of beside it (clear: both). Headings of level 2 and above do it by themselves (layout.clear_at).
  { id: 'wrap', label: 'Stop wrapping', hint: 'What follows starts below a floated figure or box, not beside it.' }
];

/** Where a section starts (`start:`), the first being the default. Word's and LibreOffice's four section starts. */
export const STARTS = [
  { id: 'new-page', words: 'new page', label: 'On a new page' },
  { id: 'continuous', words: 'continuous', label: 'On the same page (continuous)' },
  { id: 'odd', words: 'odd page', label: 'On the next odd (right-hand) page' },
  { id: 'even', words: 'even page', label: 'On the next even (left-hand) page' }
];

/**
 * What the section's first page carries (`first_page:`): its headers and footers as every page (`same`), no header
 * (`no_header`, the footer stays), or nothing (`blank`). Not given: the section before's, back to the document's
 * page.section_first_page (pages.js, slotsOff).
 */
export const FIRST_PAGE_CHOICES = [
  { id: 'same', words: 'first page as the rest', label: 'The same headers and footers' },
  { id: 'no_header', words: 'no header on its first page', label: 'No header (the footer stays)' },
  { id: 'blank', words: 'nothing on its first page', label: 'No header or footer' }
];

/** Which way a section's pages lie (`orientation:`). Not given: the document's page.orientation. */
export const ORIENTATIONS = [
  { id: 'portrait', label: 'Portrait' },
  { id: 'landscape', label: 'Landscape' }
];

/** How many columns a section can have (`columns:`). One is the default: the columns of the section before end. */
export const MAX_COLUMNS = 6;

const OPTION = /^([a-z][a-z0-9_-]*)[ \t]*:[ \t]*(.*)$/i;
const unquote = v => (/^"(.*)"$/.test(v) ? v.slice(1, -1) : v);
const valid = {
  start: v => STARTS.some(s => s.id === v),
  columns: v => /^[1-9]\d*$/.test(v) && +v <= MAX_COLUMNS,
  first_page: v => FIRST_PAGE_CHOICES.some(f => f.id === v),
  orientation: v => ORIENTATIONS.some(o => o.id === v),
  gap: validGap,
  divider: v => v === 'yes' || v === 'no',
  divider_width: validLineWidth,
  divider_style: v => LINE_STYLES.includes(v),
  divider_color: validLineColor,
  balance: v => v === 'yes' || v === 'no'
};
// The options that say how columns look, and the break's own names for them. The line's look needs the line.
const LOOK = { gap: 'gap', divider: 'divider', divider_width: 'lineWidth', divider_style: 'lineStyle', divider_color: 'lineColor', balance: 'balance' };
const LINE_LOOK = ['divider_width', 'divider_style', 'divider_color'];

/**
 * Read a break's options: `start:`, `columns:`, and the rest of a section's when their values are ones this knows;
 * everything else, in place and as written, in `options` too, so it's written back. `gap` and `divider` say how the
 * columns are set apart, and do nothing in a section without columns.
 * @param {string} kind
 * @param {string} text  What follows the kind: '' or '| start:odd | columns:2'.
 */
export function parseBreak(kind, text = '') {
  const options = String(text).replace(/^\|/, '').split('|').map(raw => {
    raw = raw.trim();
    const m = OPTION.exec(raw), key = m ? m[1].toLowerCase() : null, value = m ? unquote(m[2].trim()) : null;
    return { raw, key, value, known: kind === 'section' && !!key && !!valid[key] && valid[key](value) };
  }).filter(o => o.raw);
  const get = k => options.find(o => o.known && o.key === k)?.value;
  return { kind, options, start: get('start') || 'new-page', columns: get('columns') ? +get('columns') : null, firstPage: get('first_page') || null,
    orientation: get('orientation') || null, gap: get('gap') ?? null, divider: get('divider') === 'yes',
    lineWidth: get('divider_width') ?? null, lineStyle: get('divider_style') ?? null, lineColor: get('divider_color') ?? null, balance: get('balance') !== 'no' };
}

/**
 * The breaks in Markdown, outside fenced code (``` and ~~~, by CommonMark's rules: code.js) and outside inline code.
 * `{break line …}` is left out: a line break, which spaces.js reads (findBreakLines).
 * @param {string} text
 * @param {(at: number) => boolean} [inCode]  Another test for code (the editor's), checked as well.
 * @returns {Array<{ kind: 'break', type: string, start: number, end: number, raw: string, options: Array,
 *   begins: string, columns: number|null, firstPage: string|null, orientation: string|null, gap: string|null, divider: boolean,
 *   lineWidth: string|null, lineStyle: string|null, lineColor: string|null, balance: boolean }>}  `type` is the break's kind (page, column,
 *   section, or one not known); `begins`, `columns`, and `firstPage` are a section's start:, columns:, and first_page:
 *   (new-page, null, and null when not given); `gap` and `divider` its gap: and divider: (null and false);
 *   `lineWidth`, `lineStyle`, and `lineColor` the line's divider_width:, divider_style:, and divider_color: (null), and
 *   `balance` is false for balance:no; `orientation` its orientation: (null), which does nothing in a section that
 *   begins `continuous`.
 */
export function findBreaks(text, inCode = () => false) {
  const found = [];
  const lines = String(text).split('\n'), fenced = fenceMarks(lines);
  let at = 0;
  for (const [i, line] of lines.entries()) {
    if (!fenced[i]) {
      const m = BREAK.exec(line);
      // {break line} is spaces.js's: a line break, not a page, column, or section break.
      if (m && !inCode(at) && m[1] !== 'line') {
        const b = parseBreak(m[1], m[2] || '');
        found.push({ kind: 'break', type: b.kind, start: at, end: at + line.length, raw: line, options: b.options, begins: b.start, columns: b.columns, firstPage: b.firstPage, orientation: b.orientation, gap: b.gap, divider: b.divider,
          lineWidth: b.lineWidth, lineStyle: b.lineStyle, lineColor: b.lineColor, balance: b.balance });
      }
    }
    at += line.length + 1;
  }
  return found;
}

/** Is this a kind this knows? */
export const knownKind = type => KINDS.some(k => k.id === type);

/** A line's own look in words, "2pt dashed rose", or ''. */
export const lineWords = b => [b.lineWidth, b.lineStyle !== 'solid' && b.lineStyle, b.lineColor].filter(Boolean).join(' ');

/**
 * What a break is called, in the order a reader wants it: "Page break", "Section break · new page · 2 columns".
 * A kind this doesn't know reads "Break: rule".
 * @param {{ type: string, begins?: string, columns?: number|null }} b
 * @param {string} [joiner]  ' · ' to show, ', ' to say.
 */
export function breakLabel(b, joiner = ' · ') {
  const kind = KINDS.find(k => k.id === b.type);
  if (!kind) return `Break: ${b.type}`;
  if (b.type !== 'section') return kind.label;
  const start = STARTS.find(s => s.id === (b.begins || 'new-page'));
  return [kind.label, start.words, b.columns && `${b.columns} column${b.columns === 1 ? '' : 's'}`, b.columns > 1 && b.gap && `${b.gap} gap`, b.columns > 1 && b.divider && [lineWords(b), 'line between'].filter(Boolean).join(' '),
    b.columns > 1 && b.balance === false && 'each column filled in turn',
    turns(b) && b.orientation,
    FIRST_PAGE_CHOICES.find(f => f.id === b.firstPage)?.words].filter(Boolean).join(joiner);
}

/** Whether a section's orientation: is read: a continuous one shares its first page with the section before. */
const turns = b => b.type === 'section' && !!b.orientation && valid.orientation(b.orientation) && b.begins !== 'continuous';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * The HTML a host renders for a break's marker (the classes' print rules do the breaking):
 *   <div class="di-break di-break-section di-break-start-odd" role="separator"
 *     aria-label="Section break, odd page, 2 columns"><span>Section break · odd page · 2 columns</span></div>
 * except {break wrap}, which only stops the wrap: an empty block, with no words, no marker, and nothing for a screen
 * reader (Randal: "that should be invisible"). The writer sees it as a chip in Tidy view's source.
 *   <div class="di-break-wrap" aria-hidden="true"></div>
 */
export function breakHTML(b) {
  if (b.type === 'wrap') return WRAP_HTML;
  const cls = ['di-break', 'di-break-' + b.type, b.type === 'section' && 'di-break-start-' + (b.begins || 'new-page')].filter(Boolean).join(' ');
  const first = b.type === 'section' && FIRST_PAGE_CHOICES.some(f => f.id === b.firstPage) ? ` data-di-first-page="${b.firstPage}"` : '';
  return `<div class="${esc(cls)}" role="separator" aria-label="${esc(breakLabel(b, ', '))}"${first}${turns(b) ? ` data-di-orientation="${b.orientation}"` : ''}><span>${esc(breakLabel(b))}</span></div>`;
}

/** The wrapper a section with columns puts around what follows it, up to the next section break or the end. */
export function columnsOpen(n, { gap = null, divider = false, lineWidth = null, lineStyle = null, lineColor = null, balance = true } = {}) {
  const at = [['data-di-column-gap', validGap(gap) && gap], ['data-di-divider-width', divider && validLineWidth(lineWidth) && lineWidth],
    ['data-di-divider-style', divider && LINE_STYLES.includes(lineStyle) && lineStyle], ['data-di-divider-color', divider && validLineColor(lineColor) && lineColor]];
  return `<div class="di-columns di-columns-${n}${divider ? ' di-columns-divider' : ''}${balance === false ? ' di-columns-fill' : ''}"${at.map(([k, v]) => (v ? ` ${k}="${esc(v)}"` : '')).join('')}>`;
}
export const COLUMNS_CLOSE = '</div>';

/**
 * Where floats stop by themselves: the start of each heading of level `level` or above (`#` … `#`×level), written
 * with #s (ATX), at the top level (not in a quote or a list), outside code. `level` is the document's
 * layout.clear_at: 2 by default, 0 for never. Setext headings (a line underlined with === or ---) aren't counted.
 * @param {string} text
 * @param {number} [level]
 * @param {(at: number) => boolean} [inCode]
 * @returns {number[]}
 */
export function headingClears(text, level = 2, inCode = () => false) {
  const out = [];
  if (!(level >= 1)) return out;
  const lines = String(text).split('\n'), fenced = fenceMarks(lines), inside = containerMarks(lines, fenced);
  let at = 0;
  for (const [i, line] of lines.entries()) {
    const m = !fenced[i] && !inside[i] && /^ {0,3}(#{1,6})(?=[ \t]|$)/.exec(line);
    if (m && m[1].length <= level && !inCode(at)) out.push(at);
    at += line.length + 1;
  }
  return out;
}

/** What goes before such a heading when a float comes before it (and nothing has stopped it since): clear: both. */
export const CLEAR_HTML = '<div class="di-clear" aria-hidden="true"></div>';
/** What {break wrap} renders: the same empty block, marked as the writer's own stop. */
export const WRAP_HTML = '<div class="di-break-wrap" aria-hidden="true"></div>';

/** What a chip in Tidy view shows for a break. */
export function breakChip(b) {
  const label = breakLabel(b);
  const does = { page: 'a new page starts here in print and PDF', column: 'the next column starts here, inside columns',
    section: 'a new section starts here', wrap: 'what follows starts below any floated figure or box' }[b.type] || 'kept as written; this editor doesn\'t know this kind';
  return { from: b.start, to: b.end, kind: 'break', text: label, explain: explainBreak(b), title: `${label}: ${does}. Click, or press Enter just before it, to change it.` };
}

/**
 * The line a break is written as. With `was` (the break as it was found), its options stay where they were and as
 * they were written: ones this doesn't know always, `start:`, `columns:`, and `first_page:` while their values don't
 * change. A value changed to the default (start:new-page, columns:1, first_page: none, the section before's) is taken
 * out; a new one goes at the end. Section options go when the kind is no longer a section, `gap:`, `divider:`, and
 * `balance:` when its columns do, the line's look when its line does, and `orientation:` when the section becomes
 * continuous. Any of these left undefined stay as they were.
 * @param {{ type: string, begins?: string, columns?: number|null, firstPage?: string|null, gap?: string|null, divider?: boolean, orientation?: string|null }} b
 * @param {{ options: Array }} [was]
 */
export function writeBreak(b, was = null) {
  const section = b.type === 'section';
  const had = k => was?.options?.find(o => o.known && o.key === k)?.value;
  const many = section && b.columns > 1, hadMany = +had('columns') > 1;
  const orientation = b.orientation === undefined ? had('orientation') ?? null : b.orientation || null, own = start => start !== 'continuous';
  const now = { start: b.begins || 'new-page', columns: String(b.columns || 1), first_page: b.firstPage || null, orientation };
  const want = { start: section && now.start !== 'new-page' ? now.start : null, columns: many ? String(b.columns) : null,
    first_page: section && valid.first_page(b.firstPage) ? b.firstPage : null,
    orientation: section && own(now.start) && orientation && valid.orientation(orientation) ? orientation : null };
  const yes = { divider: 'no', balance: 'yes' };   // the two that are yes or no, and what each is when not given
  for (const [k, name] of Object.entries(LOOK)) now[k] = b[name] === undefined ? had(k) ?? yes[k] ?? null : k in yes ? (b[name] ? 'yes' : 'no') : b[name];
  const read = k => many && (!LINE_LOOK.includes(k) || now.divider === 'yes'), wasRead = k => hadMany && (!LINE_LOOK.includes(k) || had('divider') === 'yes');
  for (const k of Object.keys(LOOK)) want[k] = read(k) && now[k] !== yes[k] && now[k] != null && valid[k](now[k]) ? now[k] : null;
  const out = [], done = {};
  for (const o of was?.options || []) {
    if (o.known) {
      if (!section || done[o.key]) continue;
      done[o.key] = true;
      if (o.key in LOOK && !read(o.key)) { if (!wasRead(o.key)) out.push(o.raw); continue; }   // never read there, so not this change's to drop
      if (o.key === 'orientation' && !own(now.start)) { if (!own(had('start'))) out.push(o.raw); continue; }   // the same
      if (now[o.key] === o.value) out.push(o.raw);
      else if (want[o.key]) out.push(`${o.key}:${want[o.key]}`);
    } else if (section && o.key in want && want[o.key] && !done[o.key]) { done[o.key] = true; out.push(`${o.key}:${want[o.key]}`); }
    else out.push(o.raw);
  }
  for (const k of ['start', 'columns', ...Object.keys(LOOK), 'orientation', 'first_page']) if (want[k] && !done[k]) out.push(`${k}:${want[k]}`);
  return `{break ${b.type}${out.length ? ' | ' + out.join(' | ') : ''}}`;
}

/**
 * Where Insert, Break goes: its own paragraph at the cursor (or in place of the selection), with blank lines around
 * it as needed.
 * @returns {{ text: string, caret: number }}  The text to put in, and where the cursor goes after it, from its start.
 */
export function breakInsert(value, start, end = start, line = '{break page}') {
  const before = value.slice(0, start), after = value.slice(end);
  const pre = !before ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const post = after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  const text = pre + line + post;
  return { text, caret: text.length };
}

/**
 * Whether an offset is just after a floated figure or box, where the context menu offers "Stop wrapping here": only
 * spaces and line endings between the end of a float (`floatEnds`: where each floated figure's line, or a floated box's
 * {box end} line, ends) and `at`, and the next line with anything on it isn't already a {break wrap}.
 * @param {string} text
 * @param {number} at
 * @param {number[]} floatEnds
 * @returns {boolean}
 */
export function afterFloat(text, at, floatEnds = []) {
  const t = String(text);
  if (!floatEnds.some(e => e <= at && /^[ \t\n]*$/.test(t.slice(e, at)))) return false;
  const next = t.slice(at).split('\n').find(l => l.trim()) || '';
  const m = BREAK.exec(next);
  return !(m && m[1] === 'wrap');
}

/**
 * What Delete takes out: the break's line, its line ending, and one blank line, so the paragraphs either side are
 * separated by one blank line again.
 * @returns {{ start: number, end: number }}
 */
export function breakDeletion(value, b) {
  let z = b.end;
  if (value[z] === '\n') z++;
  if (value[z] === '\n' && (b.start === 0 || value.slice(b.start - 2, b.start) === '\n\n')) z++;
  return { start: b.start, end: z };
}

let ids = 0;
/**
 * The Break dialog: the kind, a section's options, what it writes; Save (once something changed), Delete, Cancel.
 * @param {object} editor  The editor's bridge: { el, root, getText, replace, announce, focus }.
 * @param {object} found  The break, as findBreaks gives it.
 */
export function openBreak(editor, found) {
  const { el } = editor, n = ++ids;
  const state = { type: found.type, begins: found.begins || 'new-page', columns: found.columns, firstPage: found.firstPage || null, orientation: found.orientation || null, gap: found.gap ?? null, divider: found.divider === true,
    lineWidth: found.lineWidth ?? null, lineStyle: found.lineStyle ?? null, lineColor: found.lineColor ?? null, balance: found.balance !== false };
  const opened = writeBreak(found, found);
  const opener = document.activeElement;
  // Short on purpose (Randal, 1 Jan 2027: "I am sensitive here to the length of this dialog"): choices as menus, two to
  // a row, with the chosen one's hint, and what is rarely changed in disclosures that say what they hold.
  const select = (name, label, list, value, change, hint = null) => {
    const id = `di-break-${n}-${name}`;
    const s = el('select', { id, 'aria-describedby': hint ? id + '-hint' : null }, list.map(x => el('option', { value: x.id, text: x.label })));
    s.value = value;
    s.addEventListener('change', () => { change(s.value); draw(); });
    return { select: s, node: el('div', { class: 'di-break-field' }, [el('label', { for: id, text: label }), s, hint && el('p', { class: 'hint', id: id + '-hint', text: hint })]) };
  };
  // A kind this doesn't know stays one of the choices, so it can be kept.
  const kinds = knownKind(found.type) ? KINDS : [...KINDS, { id: found.type, label: `Keep as written: ${found.type}`, hint: 'This editor doesn\'t know this kind.' }];
  const kind = select('kind', 'Kind', kinds, state.type, v => { state.type = v; });
  const kindHint = el('p', { class: 'hint', id: `di-break-${n}-kind-hint` });
  kind.select.setAttribute('aria-describedby', kindHint.id);
  const begins = select('start', 'The section starts', STARTS, state.begins, v => { state.begins = v; });
  const columns = select('columns', 'Columns', Array.from({ length: MAX_COLUMNS }, (_, i) => ({ id: String(i + 1), label: i ? `${i + 1} columns` : '1 column' })), String(state.columns || 1), v => { state.columns = +v; });
  // How the columns are set apart, beside their number: shown once there are two or more.
  const gapId = `di-break-${n}-gap`, divId = `di-break-${n}-divider`, locale = typeof navigator === 'undefined' ? '' : navigator.language;
  const usual = 'Empty for the usual gap.';
  let badGap = false;
  const gapInput = el('input', { type: 'text', id: gapId, autocomplete: 'off', spellcheck: 'false', maxlength: '12', placeholder: 'Such as 1cm', 'aria-describedby': gapId + '-hint' });
  const gapHint = el('p', { class: 'hint', id: gapId + '-hint', 'aria-live': 'polite', text: usual });
  // What is wrong is said under the box it is about, and the box turns red.
  const gapError = el('p', { class: 'di-error', id: gapId + '-error', role: 'alert' });
  gapInput.value = state.gap ?? '';
  gapInput.addEventListener('input', () => {
    const r = readGap(gapInput.value, locale);
    badGap = !r.ok;
    if (r.ok) state.gap = r.gap;
    gapHint.textContent = r.ok && r.guessed ? `Read as ${r.gap}.` : usual;
    gapHint.hidden = badGap;
    draw();
  });
  // Left, the box shows what is written.
  gapInput.addEventListener('change', () => { if (!badGap) { gapInput.value = state.gap ?? ''; gapHint.textContent = usual; } });
  const gapField = el('div', { class: 'di-break-field' }, [el('label', { for: gapId, text: 'Gap between columns' }), gapInput, gapHint, gapError]);
  const divBox = el('input', { type: 'checkbox', id: divId });
  divBox.checked = state.divider;
  divBox.addEventListener('change', () => { state.divider = divBox.checked; draw(); });
  const divField = el('div', { class: 'di-break-divider' }, [divBox, el('label', { for: divId, text: 'A line between the columns' })]);
  const turn = select('orientation', 'This section’s pages', [{ id: '', label: 'As the document’s' }, ...ORIENTATIONS], state.orientation || '', v => { state.orientation = v || null; },
    'In Print and on paper, up to the next section break.');
  const turnHint = turn.node.querySelector('.hint'), turnUsual = turnHint.textContent;
  const turnBox = makeDisclosure(el, { key: 'break-orientation', label: 'Orientation', kids: [turn.node] });
  // The line's look, in one row, once there is a line. A thickness the menu doesn't list stays one of its choices.
  const widths = [['', 'Thin'], ['1pt', '1 pt'], ['1.5pt', '1½ pt'], ['2pt', '2 pt'], ['3pt', '3 pt'], ['4.5pt', '4½ pt'], ['6pt', '6 pt']];
  if (state.lineWidth && !widths.some(w => w[0] === state.lineWidth)) widths.push([state.lineWidth, state.lineWidth]);
  const choices = list => list.map(([id, label]) => ({ id, label })), cap = x => x[0].toUpperCase() + x.slice(1);
  const lineWidth = select('line-width', 'Thickness', choices(widths), state.lineWidth || '', v => { state.lineWidth = v || null; });
  const lineStyle = select('line-style', 'Style', choices(LINE_STYLES.map(s => [s === 'solid' ? '' : s, cap(s)])), state.lineStyle === 'solid' ? '' : state.lineStyle || '', v => { state.lineStyle = v || null; });
  const named = c => !c || COLORS.some(x => x.id === c), OTHER = 'css';
  const colorInput = el('input', { type: 'text', 'aria-label': 'Line color, as CSS', 'aria-describedby': `di-break-${n}-color-hint di-break-${n}-color-error`, placeholder: 'Such as #7a2e1f', maxlength: '64', autocomplete: 'off', spellcheck: 'false' });
  colorInput.value = named(state.lineColor) ? '' : state.lineColor;
  const colorUsual = 'A name such as teal, a hex color such as #73a or #7a2e1f, or any other CSS color, such as oklch(60% .15 30).';
  const colorHint = el('p', { class: 'hint', id: `di-break-${n}-color-hint`, 'aria-live': 'polite', text: colorUsual });
  const colorError = el('p', { class: 'di-error', id: `di-break-${n}-color-error`, role: 'alert' });
  // `noColor`: "A CSS color…" chosen and nothing typed yet, which is marked only once Save is pressed.
  let badColor = false, noColor = false;
  const readColor = () => {
    const r = readLineColor(colorInput.value);
    noColor = !r.color; badColor = !r.ok;
    colorHint.textContent = r.ok && r.guessed ? `Read as ${r.color}.` : colorUsual;
    if (r.ok && r.color) state.lineColor = r.color;
  };
  const lineColor = select('line-color', 'Color', choices([['', 'Gray'], ...COLORS.map(c => [c.id, c.label]), [OTHER, 'A CSS color…']]), named(state.lineColor) ? state.lineColor || '' : OTHER, v => {
    if (v === OTHER) readColor(); else { badColor = noColor = false; state.lineColor = v || null; }
  });
  colorInput.addEventListener('input', () => { readColor(); draw(); });
  colorInput.addEventListener('change', () => { if (!badColor && !noColor) { colorInput.value = state.lineColor; colorHint.textContent = colorUsual; } });
  lineColor.node.append(colorInput);
  const lineRow = el('div', { class: 'di-break-row di-break-line' }, [lineWidth.node, lineStyle.node, lineColor.node]);
  const colorNotes = el('div', { class: 'di-break-notes' }, [colorHint, colorError]);
  const balId = `di-break-${n}-balance`, balBox = el('input', { type: 'checkbox', id: balId, 'aria-describedby': balId + '-hint' });
  balBox.checked = state.balance;
  balBox.addEventListener('change', () => { state.balance = balBox.checked; draw(); });
  const balField = el('div', { class: 'di-break-divider' }, [balBox, el('label', { for: balId, text: 'Balance the columns' })]);
  const balHint = el('p', { class: 'hint', id: balId + '-hint', text: 'In Print, each column fills the page before the next one starts.' });
  const first = select('first', 'Headers and footers on it', [{ id: '', label: 'As the section before' }, ...FIRST_PAGE_CHOICES], state.firstPage || '', v => { state.firstPage = v || null; },
    'For this section’s first page only. To give the section a header or footer of its own, use Insert, Header or footer, in the section.');
  const firstBox = makeDisclosure(el, { key: 'break-first-page', label: 'First page', kids: [first.node] });
  const extras = found.options.filter(o => !o.known);
  const kept = extras.length ? el('p', { class: 'hint', text: `Also kept as written: ${extras.map(o => o.raw).join(' | ')}` }) : null;
  const out = el('output', { class: 'di-code' });
  const outBox = makeDisclosure(el, { key: 'break-writes', label: 'What it writes', kids: [out] });
  const problem = el('p', { class: 'di-error', role: 'alert' });
  const cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const remove = el('button', { type: 'button', class: 'di-quiet di-danger', text: 'Delete' });
  const save = el('button', { type: 'submit', class: 'di-primary', text: 'Save' });
  const titleId = `di-break-${n}-title`;
  const form = el('form', { method: 'dialog' }, [el('h2', { id: titleId, text: 'Break' }),
    el('div', { class: 'di-break-row' }, [kind.node, begins.node]), kindHint, el('div', { class: 'di-break-row' }, [columns.node, gapField]), divField, lineRow, colorNotes, balField, balHint, turnBox, firstBox, kept, outBox, problem, el('div', { class: 'di-actions' }, [remove, el('span', { class: 'di-spacer' }), cancel, save])]);
  const dialog = el('dialog', { class: 'di-dialog di-ask di-break-dialog', 'aria-labelledby': titleId }, [form]);
  editor.root.append(dialog);

  function mark(input, error, text) {
    if (text) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    if (error.textContent !== (text || '')) error.textContent = text || '';
    error.hidden = !text;
  }
  function draw() {
    const section = state.type === 'section', many = section && state.columns > 1;
    for (const x of [begins.node, columns.node, firstBox]) x.hidden = !section;
    // A section that starts on the same page shares it with the section before, so it can't turn: the choice stays in
    // sight, and says what to change (Randal, 2 Jan 2027, who looked for it there).
    const shares = state.begins === 'continuous';
    turnBox.hidden = !section; turn.select.disabled = shares;
    const why = shares ? 'This section starts on the same page as the one before, so it can’t turn. To turn it, choose “On a new page” under “The section starts”.' : turnUsual;
    if (turnHint.textContent !== why) turnHint.textContent = why;
    turnBox.setSummary(shares ? 'Needs a new page' : turn.select.selectedOptions[0]?.textContent || '');
    gapField.hidden = divField.hidden = balField.hidden = !many;
    lineRow.hidden = !many || !state.divider;
    balHint.hidden = !many || state.balance;
    colorInput.hidden = lineColor.select.value !== OTHER;
    kindHint.textContent = kinds.find(k => k.id === state.type)?.hint || '';
    firstBox.setSummary(first.select.selectedOptions[0]?.textContent || '');
    out.textContent = writeBreak(state, found);
    outBox.setSummary(out.textContent);
    const css = !lineRow.hidden && !colorInput.hidden, wrong = badGap && many, wrongColor = css && badColor;
    colorNotes.hidden = !css; colorHint.hidden = wrongColor;
    mark(gapInput, gapError, wrong && 'This needs a length up to 10cm (4in), such as 1cm, 8mm, or 0.5in.');
    mark(colorInput, colorError, wrongColor && 'This isn’t a CSS color. Try a name such as teal, or a hex color such as #73a or #7a2e1f.');
    problem.textContent = '';
    // Save stays unavailable until the break would be written differently. A mistake doesn't gray it: its box is red, and
    // Save goes to it.
    if (wrong || wrongColor || (css && noColor)) { save.removeAttribute('aria-disabled'); save.removeAttribute('title'); }
    else if (out.textContent === opened) { save.setAttribute('aria-disabled', 'true'); save.title = 'Nothing changed yet'; }
    else { save.removeAttribute('aria-disabled'); save.removeAttribute('title'); }
  }
  const close = () => { dialog.close(); dialog.remove(); if (opener?.isConnected) opener.focus(); else editor.focus(); };
  // The article mustn't have changed under the dialog: the line is where it was, as it was.
  const still = () => editor.getText().slice(found.start, found.end) === found.raw;
  cancel.addEventListener('click', close);
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  remove.addEventListener('click', () => {
    if (!still()) { problem.textContent = 'The article changed while this was open. Cancel and try again.'; return; }
    const d = breakDeletion(editor.getText(), found);
    dialog.close(); dialog.remove();
    editor.replace(d.start, d.end, '', [0, 0]);
    editor.announce(`${breakLabel(found, ', ')} deleted.`);
  });
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (badGap && !gapField.hidden) { gapInput.focus(); return; }
    if ((badColor || noColor) && !lineRow.hidden) {
      if (noColor) { colorHint.hidden = true; mark(colorInput, colorError, 'Type a color here, such as teal or #73a, or choose one under Color.'); }
      colorInput.focus(); return;
    }
    if (save.getAttribute('aria-disabled') === 'true') { problem.textContent = 'Nothing changed yet.'; return; }
    if (!still()) { problem.textContent = 'The article changed while this was open. Cancel and try again.'; return; }
    const line = writeBreak(state, found);
    dialog.close(); dialog.remove();
    editor.replace(found.start, found.end, line, [line.length, line.length]);
    editor.announce(`Saved: ${breakLabel({ ...state }, ', ')}.`);
  });
  draw();
  dialog.showModal();
  kind.select.focus();
}
