// draft.inator: document settings, how one text is numbered, worded, and counted (docs/document-settings.md). Pure: no window,
// no document, no browser or Node APIs, so the editor's preview, cms.inator's server (Node or a Cloudflare Worker), and
// a site's build all resolve and number the same way, with the layers passed in.
//
//   resolveDocument({ builtIn, site, collection, host, article })  →  one plain object of settings
//
// Layers, later winning key by key (Randal, 24 Dec 2026: "cascading precedence"):
//   builtIn     today's behavior (DEFAULTS), unless a caller passes its own
//   site        window.DRAFT_DOCUMENT (without `collections` and `profiles`), with mountEditor's documentDefaults over it
//   collection  DRAFT_DOCUMENT.collections[<the page's collection>]
//   host        a body-only host's `document` option (the article's settings, kept by the host)
//   article     the page's front matter `document:` key; it wins over `host` when the editor has both
//
// A layer may hold keys and values this version doesn't know (a later setting, a site's own, a typo). They are
// ignored when resolving, reported in describeDocument()'s notes, never removed from the layer, and never written over:
// documentChanges() names only the settings a writer changed, so the front matter writer touches nothing else.
import { readFrontMatter, writeFrontMatter } from './yaml.js';

const WORD = { type: 'word', max: 30 };
/** A CSS length a margin can be: 0, or a number with mm, cm, in, pt, pc, or px. */
export const LENGTH = /^(?:0|\d{1,4}(?:\.\d{1,3})?(?:mm|cm|in|pt|pc|px))$/;
const MM = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: 25.4 / 96 };
/** A CSS length ("18mm", "1in", "54pt") in millimeters; null for anything else. */
export function lengthMM(v) {
  const m = /^(\d+(?:\.\d+)?|0)(mm|cm|in|pt|pc|px)?$/.exec(String(v ?? '').trim());
  return m ? +m[1] * (MM[m[2] || 'mm'] ?? 1) : null;
}
// Where lengths are in inches; everywhere else, metric (as column-style.js reads a gap).
const INCHES = new Set(['US', 'LR']);
/**
 * A length as the writer typed it, as it is written: "11 in" is 11in, a decimal comma is a point, and a number alone
 * gets the unit its writer would expect from the locale (Randal, 2 Jan 2027). A paper's side is in inches in the US, and
 * elsewhere in centimeters under 100, else millimeters. A margin up to 3 is in inches or centimeters; more, in points
 * or millimeters. The unit is always written, so the text means the same for everyone who opens it.
 * @param {string} typed
 * @param {string} [locale]  The writer's (navigator.language); metric when it names no country.
 * @param {{ paper?: boolean }} [o]  `paper`: a paper's width or height, not a margin.
 * @returns {{ value: string, guessed: boolean }}  `value` as typed when it isn't a length.
 */
export function readLength(typed, locale = '', { paper = false } = {}) {
  const v = String(typed ?? '').trim().replace(/^(\d*),(\d)/, '$1.$2').replace(/^\./, '0.').replace(/(\d)\s+(?=[a-z]+$)/i, '$1').replace(/[a-z]+$/i, u => u.toLowerCase());
  if (!/^\d+(?:\.\d+)?$/.test(v) || +v === 0) return { value: v, guessed: false };
  const us = INCHES.has((/[-_]([a-z]{2})\b/i.exec(String(locale || ''))?.[1] || '').toUpperCase());
  return { value: v + (paper ? (us ? 'in' : +v < 100 ? 'cm' : 'mm') : +v <= 3 ? (us ? 'in' : 'cm') : us ? 'pt' : 'mm'), guessed: true };
}
/**
 * The smallest and largest width or height a custom paper can have, in millimeters (about 2 inches, and 10 meters: a
 * long banner). It catches a slip such as 1100in, and stays where every browser still prints: Chrome's PDFs fail
 * somewhere past 20 meters. The smallest keeps a long article from becoming thousands of pages.
 */
export const PAPER_RANGE = Object.freeze([50, 10000]);
/** A paper's size in words, from its width and height: "11 × 13 in", or "11 in × 30 cm" in two units. */
export function paperSizeName(width, height) {
  const [w, h] = [width, height].map(v => /^([\d.]+)([a-z]+)$/.exec(String(v)) || [v, v, '']);
  return w[2] === h[2] ? `${w[1]} × ${h[1]} ${w[2]}`.trim() : `${w[1]} ${w[2]} × ${h[1]} ${h[2]}`;
}

/**
 * What can collect after the text, in a default order (`placement.end_order`). Appendices are the part of the text from
 * its first "Appendix" heading on (numbering.js, `appendixStart`); left first, they stay where they're written.
 */
export const END_PARTS = Object.freeze([
  { value: 'appendices', label: 'Appendices' }, { value: 'references', label: 'References' },
  { value: 'footnotes', label: 'Notes' }, { value: 'tables', label: 'Tables' }, { value: 'figures', label: 'Figures' }]);
const PART_VALUES = END_PARTS.map(p => p.value);

/**
 * The citation styles citation.inator 0.6.3 formats (its compiler's `citationStyle`), and how each cites in the text.
 * `site` is "whatever the site gives the compiler". draft.inator never formats a citation itself.
 */
export const CITATION_STYLES = Object.freeze([
  { value: 'site', label: 'The site’s own style', short: 'the site’s style', inText: null },
  { value: 'apa', label: 'APA (author–date)', short: 'APA', inText: 'author–date' },
  { value: 'chicago-author-date', label: 'Chicago (author–date)', short: 'Chicago author–date', inText: 'author–date' },
  { value: 'harvard', label: 'Harvard (author–date)', short: 'Harvard', inText: 'author–date' },
  { value: 'mla', label: 'MLA (author–page)', short: 'MLA', inText: 'author–page' },
  { value: 'vancouver', label: 'Vancouver (numeric)', short: 'Vancouver', inText: 'numeric' },
  { value: 'default', label: 'citation.inator’s default', short: 'citation.inator’s default', inText: 'author–date' }]);

/**
 * Bundles: named groups of settings a writer picks at once (`document: { bundle: apa-7 }`). Each is a **starting
 * point**, never a promise that a page meets a style guide or a journal's rules; any setting written beside it wins.
 * Only settings citation.inator and the renderer can honor are set (no note-style citations: see the roadmap).
 */
export const BUNDLES = Object.freeze({
  'apa-7': {
    label: 'APA 7',
    about: 'A starting point for an APA 7 manuscript: APA citations and References; tables and figures after the references, each part on a new page. Not a check that the page meets APA 7 or a journal’s rules.',
    settings: {
      words: { eq: 'Equation' },
      placement: { figures: 'end', tables: 'end', footnotes: 'end', end_order: ['references', 'footnotes', 'tables', 'figures', 'appendices'] },
      print: { new_page_before: ['references', 'footnotes', 'tables', 'figures', 'appendices'] },
      citations: { style: 'apa', heading: 'References' }
    }
  },
  'chicago-author-date': {
    label: 'Chicago (author–date)',
    about: 'A starting point for Chicago’s author–date system: Chicago citations and References after the notes; figures and tables where they’re written; References on a new page. Not a check that the page meets Chicago or a publisher’s rules.',
    settings: {
      placement: { figures: 'inline', tables: 'inline', footnotes: 'end', end_order: ['appendices', 'footnotes', 'references', 'tables', 'figures'] },
      print: { new_page_before: ['references'] },
      citations: { style: 'chicago-author-date', heading: 'References' }
    }
  }
});

/**
 * The parts of a text a word count can include (wordcount.js finds them), in the order the dialogs show them, and
 * whether each counts by default. Front matter, code, and displayed math are never parts: they never count.
 */
export const WORD_COUNT_PARTS = [
  { id: 'body', label: 'Body text', counts: true, hint: 'Paragraphs and lists.' },
  { id: 'headings', label: 'Headings', counts: true },
  { id: 'abstract', label: 'Abstract', counts: true, hint: 'A section headed “Abstract”, to the next heading of its level or above.' },
  { id: 'quotes', label: 'Block quotes', counts: true },
  { id: 'captions', label: 'Captions', counts: false, hint: 'Figure captions, and table titles and captions.' },
  { id: 'tables', label: 'Table cells', counts: false },
  { id: 'footnotes', label: 'Footnotes', counts: false },
  { id: 'references', label: 'References', counts: false,
    hint: 'The list of works cited, and a section headed “References”, “Bibliography”, “Works cited”, “Literature cited”, or “Reference list”.' }
];

/**
 * Every setting this version knows, in the order the dialog shows them. `path` is where it lives in a layer
 * (`numbering.equations` is `document: { numbering: { equations: … } }`); `default` is today's behavior; `short` is how
 * a bundle's summary names it ("changed: figures inline").
 */
export const SETTINGS = [
  { path: 'bundle', group: 'general', type: 'choice', default: 'none', label: 'Start from', short: 'bundle',
    choices: [{ value: 'none', label: 'None' }, ...Object.entries(BUNDLES).map(([value, b]) => ({ value, label: b.label }))],
    hint: 'A starting point, not a check that the page follows the style.' },
  { path: 'numbering.equations', group: 'numbering', type: 'choice', default: 'labeled', label: 'Which equations are numbered', short: 'equations numbered',
    choices: [{ value: 'labeled', label: 'Only labeled ones' }, { value: 'all', label: 'Every displayed equation' }],
    hint: 'An unlabeled equation gets a number nothing can refer to.' },
  { path: 'numbering.equation_style', group: 'numbering', type: 'choice', default: 'plain', label: 'Equation numbers', short: 'equation numbers',
    choices: [{ value: 'plain', label: 'Plain: (1), (2)' }, { value: 'by_section', label: 'By section: (2.1), restarting at each section' }] },
  { path: 'numbering.section_level', group: 'numbering', type: 'choice', default: 2, label: 'A section starts at', short: 'sections',
    choices: [1, 2, 3, 4, 5, 6].map(n => ({ value: n, label: `${'#'.repeat(n)} headings (level ${n})` })),
    hint: 'For numbers by section, and for things placed at each section’s end.' },
  { path: 'words.fig', group: 'words', ...WORD, empty: false, default: 'Figure', label: 'A figure is called', short: 'figure word', suggestions: ['Figure', 'Fig.'] },
  { path: 'words.tab', group: 'words', ...WORD, empty: false, default: 'Table', label: 'A table is called', short: 'table word', suggestions: ['Table', 'Tab.'] },
  { path: 'words.eq', group: 'words', ...WORD, empty: true, default: 'Eq.', label: 'A reference to an equation says', short: 'equation word', suggestions: ['Eq.', 'Equation', ''],
    hint: 'Empty for a bare “(3)”.' },
  { path: 'words.separator', group: 'words', ...WORD, empty: true, default: '.', label: 'After the number in a caption', short: 'caption separator', suggestions: ['.', ':', ''],
    hint: 'As in “Figure 2. A mask”.' },
  { path: 'placement.figures', group: 'placement', type: 'choice', default: 'inline', label: 'Figures go', short: 'figures',
    choices: [{ value: 'inline', label: 'Inline: where each is written', short: 'inline' },
      { value: 'section', label: 'At the end of their section', short: 'at the end of each section' },
      { value: 'end', label: 'At the end of the document', short: 'at the end' },
      { value: 'end_placeholder', label: 'At the end, with “[Figure 2 about here]” where each was', short: 'at the end, with placeholders' },
      { value: 'end_thumbnail', label: 'At the end, with a small copy where each was', short: 'at the end, with thumbnails' }],
    hint: 'Numbers follow where each is written.' },
  { path: 'placement.tables', group: 'placement', type: 'choice', default: 'inline', label: 'Tables go', short: 'tables',
    choices: [{ value: 'inline', label: 'Inline: where each is written', short: 'inline' },
      { value: 'section', label: 'At the end of their section', short: 'at the end of each section' },
      { value: 'end', label: 'At the end of the document', short: 'at the end' },
      { value: 'end_placeholder', label: 'At the end, with “[Table 1 about here]” where each was', short: 'at the end, with placeholders' }] },
  { path: 'placement.footnotes', group: 'placement', type: 'choice', default: 'end', label: 'Footnotes go', short: 'footnotes',
    choices: [{ value: 'inline', label: 'Inline: after the paragraph that first refers to each', short: 'inline' },
      { value: 'section', label: 'At the end of the section that first refers to each', short: 'at the end of each section' },
      { value: 'end', label: 'At the end of the document', short: 'at the end' },
      { value: 'page_foot', label: 'At the foot of each page (on screen, at the end of the section)', short: 'at the foot of each page' }],
    hint: 'One numbering through the whole text. Browsers can’t print notes at a page’s foot: they print at the end of the section.' },
  { path: 'placement.end_order', group: 'placement', type: 'order', items: END_PARTS, default: PART_VALUES,
    label: 'The order at the end', short: 'end order',
    hint: 'Only parts the text has. Appendices first stay where they’re written; so do References at {cite endnote}.' },
  { path: 'print.new_page_before', group: 'placement', type: 'set', items: END_PARTS, default: [],
    label: 'A new page before', short: 'new pages before', hint: 'In print and PDF; a dashed line in the preview.' },
  { path: 'citations.style', group: 'citations', type: 'choice', default: 'site', label: 'Citation style', short: 'citation style',
    choices: CITATION_STYLES.map(c => ({ value: c.value, label: c.label, short: c.short })) },
  { path: 'citations.heading', group: 'citations', type: 'word', max: 60, empty: true, default: '', label: 'The list of works is called', short: 'references heading',
    suggestions: ['References', 'Works cited', 'Bibliography', 'Sources'], hint: 'Empty for citation.inator’s own.' },
  // Layout: where text stops wrapping beside a floated figure or box by itself (Randal, 25 Dec 2026: "stopping by
  // header value"). A heading of this level or above starts below any float before it; {break wrap} does it anywhere.
  { path: 'layout.clear_at', group: 'layout', type: 'choice', default: 2, label: 'Text stops wrapping beside a floated figure or box at',
    choices: [{ value: 0, label: 'Never by itself (only at {break wrap})' },
      ...[1, 2, 3, 4, 5, 6].map(n => ({ value: n, label: n === 1 ? 'Level 1 headings (#)' : `Headings of level ${n} and above (# to ${'#'.repeat(n)})` }))],
    hint: 'What follows a floated figure or box wraps beside it until a heading of this level or above, or a {break wrap} line.' },
  // Word count (wordcount.js): which parts of the text count, whether citations do, and a limit. Today's status line
  // counted body text, headings, and quotes, and left citations out; these defaults keep that.
  ...WORD_COUNT_PARTS.map(p => ({ path: `word_count.${p.id}`, group: 'word_count', type: 'flag', default: p.counts, label: p.label,
    states: ['Counted', 'Not counted'], ...(p.hint && { hint: p.hint }) })),
  { path: 'word_count.citations', group: 'word_count', type: 'flag', default: false, label: 'Citations count as their cue words',
    states: ['Yes', 'No'], hint: 'As the cue reads, with any prefix and page: {cite bell-1992 | cue:"Bell 1992" | locator:94} is three words.' },
  { path: 'word_count.limit', group: 'word_count', type: 'count', default: 0, max: 10000000, label: 'Word limit',
    aliases: ['word_count.limits.words'],
    hint: 'Over it, the status line warns (“4,212 / 4,000 words”).' },
  // Limits in other units (limits.js): each counts by the rules above, and the meter above the text shows the one
  // closest to full. `limits.words` is another way to write `limit` (an alias: read, never written).
  { path: 'word_count.limits.characters', group: 'word_count', type: 'count', default: 0, max: 100000000, label: 'Character limit',
    hint: 'With spaces, in what counts.' },
  { path: 'word_count.limits.characters_no_spaces', group: 'word_count', type: 'count', default: 0, max: 100000000, label: 'Character limit (no spaces)' },
  { path: 'word_count.limits.paragraphs', group: 'word_count', type: 'count', default: 0, max: 1000000, label: 'Paragraph limit' },
  { path: 'word_count.limits.pages', group: 'word_count', type: 'count', default: 0, max: 100000, label: 'Page limit',
    hint: 'An estimate, from the words a page below.' },
  { path: 'word_count.words_per_page', group: 'word_count', type: 'count', default: 500, min: 1, max: 100000, label: 'Words a page',
    hint: 'About 500 single-spaced, 250 double-spaced.' },
  // The page (pages.js, print.js): paper, margins, and the six header and footer slots, for File → Print and View →
  // Layout → Pages. The defaults are what printing did before these settings: the paper by the reader's country, the
  // paper's own margins, the title at the upper right from the second page, and the page number at the foot.
  { path: 'page.size', group: 'page', type: 'choice', default: 'auto', label: 'Paper size',
    // Shown with the paper it gives here, "Automatic (Letter)" (print.js, automaticPaper).
    hint: 'Automatic is the site’s own paper, if it has one; otherwise Letter in the US and Canada, and A4 in most other countries.',
    choices: [{ value: 'auto', label: 'Automatic' }, { value: 'a4', label: 'A4 (210 × 297 mm)' },
      { value: 'letter', label: 'Letter (8.5 × 11 in)' }, { value: 'legal', label: 'Legal (8.5 × 14 in)' }, { value: 'a5', label: 'A5 (148 × 210 mm)' },
      { value: 'custom', label: 'Custom' }] },
  // A custom paper's two sides, read only when the size is `custom` (print.js, pageSetup); `range` is in millimeters.
  ...['width', 'height'].map(side => ({ path: `page.${side}`, group: 'page', type: 'length', default: '', max: 12, range: PAPER_RANGE,
    label: `Paper ${side}`, placeholder: side === 'width' ? 'Such as 11in' : 'Such as 13in' })),
  // Landscape puts the longer side across, whatever the paper.
  { path: 'page.orientation', group: 'page', type: 'choice', default: 'portrait', label: 'Orientation',
    choices: [{ value: 'portrait', label: 'Portrait' }, { value: 'landscape', label: 'Landscape' }] },
  ...['top', 'right', 'bottom', 'left'].map(side => ({ path: `page.margin.${side}`, group: 'page', type: 'length', default: '', max: 12,
    label: `${side[0].toUpperCase()}${side.slice(1)} margin`, placeholder: 'Paper’s own' })),
  ...['header', 'footer'].flatMap(row => ['left', 'center', 'right'].map(col => ({ path: `page.${row}.${col}`, group: 'page', type: 'template', max: 200,
    default: row === 'header' && col === 'right' ? '{title}' : row === 'footer' && col === 'center' ? '{page}' : '',
    label: `${row === 'header' ? 'Upper' : 'Lower'} ${col}` }))),
  { path: 'page.first_page', group: 'page', type: 'choice', default: 'no_header', label: 'On the first page',
    choices: [{ value: 'same', label: 'The same headers and footers' }, { value: 'no_header', label: 'No header (the footer stays)' },
      { value: 'blank', label: 'No header or footer' }] },
  { path: 'page.section_first_page', group: 'page', type: 'choice', default: 'same', label: 'Section first pages',
    choices: [{ value: 'same', label: 'The same headers and footers' }, { value: 'no_header', label: 'No header (the footer stays)' }],
    hint: 'The first page of each section after the first. A section break can set its own: {break section | first_page:no_header} (or same, or blank); later sections keep it until one sets another.' },
  { path: 'page.numbering.start', group: 'page', type: 'count', default: 1, min: 1, max: 9999, label: 'First page number',
    hint: 'The number the first numbered page gets.' },
  { path: 'page.numbering.from_section', group: 'page', type: 'count', default: 1, min: 1, max: 999, label: 'Number pages from section',
    hint: 'Sections are divided by section breaks ({break section}). Pages before this section have no number.' },
  { path: 'page.numbering.restart_at_sections', group: 'page', type: 'flag', default: false, label: 'Restart page numbers at each section',
    states: ['Yes', 'No'], hint: 'Each section’s first page gets the first page number again.' }
];
for (const s of SETTINGS) if (Array.isArray(s.default)) Object.freeze(s.default);

/** The groups, in order, with their headings. */
export const GROUPS = [{ id: 'general', label: 'Bundle' }, { id: 'numbering', label: 'Numbering' }, { id: 'words', label: 'Words' },
  { id: 'placement', label: 'Placement' }, { id: 'citations', label: 'Citations' }, { id: 'layout', label: 'Layout' }, { id: 'word_count', label: 'What counts' },
  { id: 'page', label: 'Page' }];

/** The layers, weakest first, and how each is named to a writer. */
export const LAYERS = ['builtIn', 'site', 'collection', 'host', 'article'];
export const LAYER_NAMES = { builtIn: 'Built-in', site: 'Site', collection: 'Collection', host: 'This article', article: 'This article' };

const isMap = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** The value at a dotted path, or undefined. */
export function getPath(obj, path) {
  let v = obj;
  for (const k of path.split('.')) { if (!isMap(v) || !own(v, k)) return undefined; v = v[k]; }
  return v;
}
// A copy with the value at `path` set (undefined removes it, and maps left empty go with it). Nothing else changes.
function setPath(obj, path, value) {
  const [k, ...rest] = path.split('.');
  const out = isMap(obj) ? { ...obj } : {};
  if (!rest.length) { if (value === undefined) delete out[k]; else out[k] = value; return out; }
  if (value === undefined && !isMap(out[k])) return out;   // nothing there to remove; a scalar in the way is kept
  const inner = setPath(out[k], rest.join('.'), value);
  if (Object.keys(inner).length || (isMap(out[k]) && value !== undefined)) out[k] = inner; else delete out[k];
  return out;
}

const SETTING = Object.fromEntries(SETTINGS.map(s => [s.path, s]));
// Other ways to write a setting (`word_count.limits.words` for `word_count.limit`): read as the setting, never
// written, and never reported as unknown. In one layer, the setting itself wins over its alias.
const ALIAS = Object.fromEntries(SETTINGS.flatMap(s => (s.aliases || []).map(a => [a, s.path])));

/** Whether two values of a setting are the same (lists by their items; a set in any order). */
export function sameValue(a, b, setting) {
  if (Array.isArray(a) && Array.isArray(b)) {
    const s = typeof setting === 'string' ? SETTING[setting] : setting;
    const x = s?.type === 'set' ? [...a].sort() : a, y = s?.type === 'set' ? [...b].sort() : b;
    return x.length === y.length && x.every((v, i) => v === y[i]);
  }
  return a === b;
}

/** Whether a value is one this setting takes. */
export function validValue(setting, v) {
  const s = typeof setting === 'string' ? SETTING[setting] : setting;
  if (!s) return false;
  if (s.type === 'choice') return s.choices.some(c => c.value === v);
  if (s.type === 'word') return typeof v === 'string' && v.length <= s.max && !/[\u0000-\u001f\u007f]/.test(v) && (s.empty || v.trim() !== '');
  if (s.type === 'order' || s.type === 'set') {
    const known = s.items.map(i => i.value);
    return Array.isArray(v) && (s.type === 'set' || v.length > 0) && v.every(x => known.includes(x)) && new Set(v).size === v.length;
  }
  if (s.type === 'flag') return typeof v === 'boolean';
  if (s.type === 'count') return Number.isInteger(v) && v >= (s.min || 0) && v <= s.max;
  // A length for a margin (20mm, 2cm, 0.75in, 54pt, 1pc, 72px, or 0), or '' for the paper's own; for a custom paper's
  // side, one in its range, or '' for none given.
  if (s.type === 'length') return typeof v === 'string' && (v === '' || (LENGTH.test(v) && (!s.range || (lengthMM(v) >= s.range[0] && lengthMM(v) <= s.range[1]))));
  // A header or footer slot: one line of text with {page}-style tokens (pages.js), or '' for nothing.
  if (s.type === 'template') return typeof v === 'string' && v.length <= s.max && !/[\u0000-\u001f\u007f]/.test(v);
  return false;
}

/** Today's behavior, as one settings object. */
export const DEFAULTS = Object.freeze(SETTINGS.reduce((o, s) => setPath(o, s.path, s.default), {}));

// Every leaf path in a layer (for notes on keys this version doesn't know).
function leaves(obj, prefix = '') {
  const out = [];
  for (const [k, v] of Object.entries(isMap(obj) ? obj : {})) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (isMap(v) && !SETTING[p] && !ALIAS[p]) out.push(...leaves(v, p)); else out.push(p);
  }
  return out;
}

/**
 * The settings a page ends up with, where each came from, and what was ignored.
 *
 * A layer's `bundle:` expands at that layer, before the layer's own keys (so anything written beside it wins). A bundle
 * named at a stronger layer (even `none`) replaces one named below it: what the weaker bundle set, and nothing since
 * changed, goes back to the value it had before.
 * @param {{ builtIn?: object, site?: object, collection?: object, host?: object, article?: object }} [layers]
 * @returns {{ settings: object, from: Record<string, string>, bundled: Record<string, string>,
 *   bundle: null | { id: string, label: string, layer: string, sets: string[], changed: string[], summary: string },
 *   notes: Array<{ layer: string, path: string, problem: 'unknown'|'invalid', value?: any }> }}
 *   `from[path]` is the layer that set it ('builtIn' when none did); `bundled[path]` the bundle whose value stands
 *   there; `bundle` the bundle in effect (the strongest layer's), the settings it sets, and those changed since (their
 *   value differs from the bundle's); notes list keys no setting has, and values a setting doesn't take (both kept in
 *   the layer as written, and otherwise treated as not set there).
 */
export function describeDocument(layers = {}) {
  let settings = {}, bundle = null;
  const from = {}, notes = [], bundled = {}, before = {};
  for (const layer of LAYERS) {
    const given = layer === 'builtIn' && layers.builtIn === undefined ? DEFAULTS : layers[layer];
    if (given === undefined || given === null) continue;
    if (!isMap(given)) { notes.push({ layer, path: '', problem: 'invalid', value: given }); continue; }
    const b = getPath(given, 'bundle');
    if (b !== undefined && validValue('bundle', b)) {
      for (const p of Object.keys(bundled)) { settings = setPath(settings, p, before[p].value); from[p] = before[p].from; delete bundled[p]; }
      if (BUNDLES[b]) for (const s of SETTINGS) {
        const v = getPath(BUNDLES[b].settings, s.path);
        if (v === undefined) continue;
        before[s.path] = { value: getPath(settings, s.path), from: from[s.path] };
        settings = setPath(settings, s.path, v); from[s.path] = layer; bundled[s.path] = b;
      }
      bundle = b === 'none' ? null : { id: b, layer };
    }
    for (const s of SETTINGS) {
      let v = getPath(given, s.path), at = s.path;
      if (v === undefined) for (const a of s.aliases || []) { v = getPath(given, a); at = a; if (v !== undefined) break; }
      if (v === undefined) continue;
      if (!validValue(s, v)) { notes.push({ layer, path: at, problem: 'invalid', value: v }); continue; }
      if (s.path === 'bundle') { settings = setPath(settings, s.path, v); from[s.path] = layer; continue; }
      settings = setPath(settings, s.path, v); from[s.path] = layer; delete bundled[s.path];
    }
    for (const p of leaves(given)) if (!SETTING[p] && !ALIAS[p]) notes.push({ layer, path: p, problem: 'unknown' });
  }
  for (const s of SETTINGS) if (getPath(settings, s.path) === undefined) { settings = setPath(settings, s.path, s.default); from[s.path] = 'builtIn'; }
  if (bundle) {
    const def = BUNDLES[bundle.id];
    const sets = SETTINGS.filter(s => s.path !== 'bundle' && getPath(def.settings, s.path) !== undefined).map(s => s.path);
    const changed = sets.filter(p => !sameValue(getPath(settings, p), getPath(def.settings, p), p));
    bundle = { ...bundle, label: def.label, sets, changed };
    bundle.summary = bundleSummary(bundle, settings);
  }
  return { settings, from, bundled, bundle, notes };
}

/** A value as a short phrase ("inline", "References, Notes"), for summaries. */
export function shortValue(setting, v) {
  const s = typeof setting === 'string' ? SETTING[setting] : setting;
  if (!s) return String(v);
  if (s.type === 'choice') { const c = s.choices.find(x => x.value === v); return c ? (c.short || c.label.split(':')[0]) : String(v); }
  if (s.type === 'order' || s.type === 'set') return v.length ? v.map(x => s.items.find(i => i.value === x)?.label || x).join(', ') : 'nothing';
  return v === '' ? '(nothing)' : `“${v}”`;
}

/**
 * The bundle in words, with what was changed afterwards: "APA 7", or "APA 7, changed: figures inline, tables inline".
 * @param {{ label: string, changed: string[] }} bundle  describeDocument()'s `bundle`.
 * @param {object} settings  describeDocument()'s `settings`.
 */
export function bundleSummary(bundle, settings) {
  if (!bundle) return '';
  if (!bundle.changed.length) return bundle.label;
  return `${bundle.label}, changed: ${bundle.changed.map(p => `${SETTING[p].short || SETTING[p].label.toLowerCase()} ${shortValue(p, getPath(settings, p))}`).join('; ')}`;
}

/** The settings a page ends up with: one plain object, every known setting filled in. See describeDocument. */
export function resolveDocument(layers = {}) {
  return describeDocument(layers).settings;
}

/**
 * Settings to draw or number with, from whatever was given: resolveDocument's result as it is, a partial object
 * (`{ words: { fig: 'Fig.' } }`) filled in from the defaults (values a setting doesn't take are ignored), and anything
 * else (undefined, null) the built-in settings.
 */
export function asSettings(given) {
  if (!isMap(given)) return DEFAULTS;
  return resolveDocument({ article: given });
}

/**
 * A deep merge of plain objects, `b` winning key by key; neither is changed. For two layers of the same rank (the
 * site's global and mountEditor's documentDefaults).
 */
export function mergeLayers(a, b) {
  if (!isMap(b)) return isMap(a) ? { ...a } : b === undefined ? a : b;
  const out = isMap(a) ? { ...a } : {};
  for (const [k, v] of Object.entries(b)) out[k] = isMap(v) && isMap(out[k]) ? mergeLayers(out[k], v) : v;
  return out;
}

/**
 * The site and collection layers from `window.DRAFT_DOCUMENT` and mountEditor's `documentDefaults` (which wins).
 * @param {{ global?: object, defaults?: object, collection?: string|null }} given
 * @returns {{ site: object|undefined, collection: object|undefined }}
 */
export function siteLayers({ global, defaults, collection } = {}) {
  const g = isMap(global) ? global : {};
  const { collections, profiles, ...siteOwn } = g;   // eslint-disable-line no-unused-vars
  const site = mergeLayers(Object.keys(siteOwn).length ? siteOwn : undefined, isMap(defaults) ? defaults : undefined);
  const coll = collection && isMap(collections) && isMap(collections[collection]) ? collections[collection] : undefined;
  return { site: isMap(site) && Object.keys(site).length ? site : undefined, collection: coll };
}

/**
 * What changed between two versions of an article's own layer, as changes for the front matter writer: only the
 * settings that differ, nested as they're written; `undefined` removes one (back to the inherited value). Keys no
 * setting has are never named, so they're never touched.
 * @returns {{ changes: object, paths: string[] }}
 */
export function documentChanges(before, after) {
  let changes = {};
  const paths = [];
  for (const s of SETTINGS) {
    const b = getPath(before, s.path), a = getPath(after, s.path);
    if (sameValue(a, b, s)) continue;
    paths.push(s.path);
    changes = setPathKeep(changes, s.path, a);
  }
  return { changes, paths };
}
// Like setPath, but an `undefined` is kept as a key (the writer's "remove this").
function setPathKeep(obj, path, value) {
  const [k, ...rest] = path.split('.');
  const out = { ...obj };
  out[k] = rest.length ? setPathKeep(isMap(out[k]) ? out[k] : {}, rest.join('.'), value) : value;
  return out;
}

/**
 * An article layer with one setting set, or removed (`undefined`: use the inherited value). Everything else in the
 * layer, known or not, is kept; a map left empty goes.
 */
export function withSetting(article, path, value) {
  return setPath(isMap(article) ? article : {}, path, value);
}

/**
 * The `document:` key of a page's front matter (as splitFrontMatter gives it), read with the minimal-edit reader.
 * @returns {{ value: object|undefined, readable: boolean, kept: string[] }}  `value` is undefined when there is no key;
 *   `readable` is false when the key is written in a form the editor keeps as is (a flow map, a scalar); `kept` lists
 *   paths inside it that are kept as written but not read.
 */
export function readDocumentSettings(frontMatter) {
  const r = readFrontMatter(frontMatter, { maps: true });
  if (!r.order.includes('document')) return { value: undefined, readable: true, kept: [] };
  const v = r.values.document;
  if (v === null && r.editable.document) return { value: undefined, readable: true, kept: [] };   // `document:` alone
  if (!isMap(v)) return { value: undefined, readable: false, kept: [] };
  return { value: v, readable: true, kept: (r.complex || []).filter(p => p.startsWith('document.')).map(p => p.slice(9)) };
}

/**
 * Write an article's settings into its front matter, changing only the settings that differ between `before` and
 * `after` (each in the style it was written in), and nothing else: other keys, unknown settings, comments, and order
 * stay byte for byte. An emptied `document:` (or group in it) is removed. Throws when a change targets something
 * written in a form the editor keeps as is.
 */
export function writeDocumentSettings(frontMatter, before, after) {
  const { changes, paths } = documentChanges(before, after);
  if (!paths.length) return frontMatter;
  return writeFrontMatter(frontMatter, { document: changes });
}

// ---------- Numbering ----------

/**
 * Where each section starts: the ATX headings (`## Methods`) of the given level, outside code, in order.
 * @param {string} text
 * @param {number} [level=2]
 * @param {(at: number) => boolean} [inCode]
 * @returns {number[]}
 */
export function sectionStarts(text, level = 2, inCode = () => false) {
  const out = [];
  const re = /^ {0,3}(#{1,6})(?=[ \t]|$)/gm;
  for (const m of String(text).matchAll(re)) if (m[1].length === level && !inCode(m.index)) out.push(m.index);
  return out;
}

/**
 * How a reference and a caption read, from the settings' words: { eq, fig, tab } functions of a number, as
 * crossref.js's REF_NAMES. An empty `words.eq` reads as a bare "(3)".
 */
export function documentNames(settings = DEFAULTS) {
  const w = { ...DEFAULTS.words, ...(isMap(settings?.words) ? settings.words : {}) };
  return { eq: n => (w.eq ? `${w.eq} ${n}` : `(${n})`), fig: n => `${w.fig} ${n}`, tab: n => `${w.tab} ${n}`, box: t => (t ? `“${t}”` : 'the box') };
}

/** What follows a number in a caption ("." by default). */
export function captionSeparator(settings = DEFAULTS) {
  const s = settings?.words?.separator;
  return typeof s === 'string' ? s : DEFAULTS.words.separator;
}

// ---------- Placement and citations ----------

/**
 * What collects after the text, in order, every part once: `placement.end_order` as written, then any part it leaves
 * out (appendices first, as they're written; the rest after, in the default order).
 * @returns {string[]}
 */
export function endOrder(settings = DEFAULTS) {
  const given = settings?.placement?.end_order;
  const list = validValue('placement.end_order', given) ? [...given] : [...PART_VALUES];
  if (!list.includes('appendices')) list.unshift('appendices');
  for (const p of PART_VALUES) if (!list.includes(p)) list.push(p);
  return list;
}

/** Whether the text's appendices move: only when something comes before them at the end. */
export function appendicesMove(settings = DEFAULTS) {
  return endOrder(settings)[0] !== 'appendices';
}

/** How a citation style cites in the text: 'author–date', 'author–page', 'numeric', or null (the site's choice). */
export function inTextKind(style) {
  return CITATION_STYLES.find(c => c.value === style)?.inText ?? null;
}

/**
 * The options citation.inator's compiler takes from the settings: `citationStyle` (the settings' style, or the site's
 * when it's `site`) and, when the settings name the list, `endnotesHeading`. draft.inator formats nothing itself.
 * @param {object} settings
 * @param {{ citationStyle?: string }} [site]  What the site gives the compiler (default 'chicago-author-date').
 * @returns {{ citationStyle: string, endnotesHeading?: string }}
 */
export function citationOptions(settings = DEFAULTS, site = {}) {
  const style = settings?.citations?.style;
  const out = { citationStyle: style && style !== 'site' && validValue('citations.style', style) ? style : site.citationStyle || 'chicago-author-date' };
  const heading = settings?.citations?.heading;
  if (typeof heading === 'string' && heading.trim()) out.endnotesHeading = heading.trim();
  return out;
}
