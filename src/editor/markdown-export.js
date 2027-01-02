// draft.inator: an article as ordinary Markdown, for use elsewhere (GitHub, Pandoc, a blog), and a list of what that
// loses. Pure (no window, no document), so the editor, Node, and a Worker all make the same file:
//
//   cleanMarkdown(text, options)  →  { markdown, lost: [{ kind, how, what, count, where? }], problems }
//
// It only reads. The copy is the one the preview and the HTML export show: comments out and the passages chosen for one
// reader first (access.js, accessCopy), then the numbers (numbering.js), then each tag said in plain Markdown, with
// citations worded by cite.inator. What each tag becomes is in docs/editor.md, "Plain Markdown".
//
// Nothing goes silently: whatever is dropped, flattened, or kept as written is counted in `lost`. And nothing private
// stays: no comment, no `comment:` option (in a tag kept as written too), and no note only another reader's passage uses.
import { splitFrontMatter } from './frontmatter.js';
import { readFrontMatter } from './yaml.js';
import { findMath, refText } from './crossref.js';
import { codeFinder } from './code.js';
import { numberDocument, citePattern, FIGURE_PATTERN } from './numbering.js';
import { asSettings, readDocumentSettings, documentNames, captionSeparator, citationOptions } from './document.js';
import { AccessError, accessCopy, findAccess, hasAccess, withDocumentValues } from './access.js';
import { hasComments, findComments, stripComments, assertNoComments } from './comments.js';
import { findBoxes, boxPresets } from './box.js';
import { findAligns } from './align.js';
import { findBreaks, knownKind } from './breaks.js';
import { findSpaces, findBreakLines, gapClass } from './spaces.js';
import { findSlotBlocks } from './pages.js';
import { findTables } from './tables.js';
import { findFootnotes, UNDERLINE } from './markdown-extras.js';
import { parseFigure } from './js-figures.js';
import { resolveImages, hostImageURL, isImageAddress } from './images.js';
import { citationWords, citationWorks } from './wordcount.js';

// ---------- What is lost, in words ----------

const s = (n, one, many) => (n === 1 ? `1 ${one}` : `${n} ${many}`);
/**
 * Every kind of loss, in the order the list gives them: [how, words(count, detail)]. `how`: 'check' (a person should
 * look first), 'changed' (still there, as something plainer), 'left-out', or 'kept' (as written, though other tools
 * may not read it).
 */
const KINDS = {
  'access-problem': ['check', n => `${s(n, 'passage for some readers has a mistake, so it was', 'passages for some readers have mistakes, so they were')} left out`],
  'private-tag': ['check', n => `${s(n, 'tag that can’t be read holds a private note, so the whole tag was', 'tags that can’t be read hold private notes, so the whole tags were')} left out`],
  'broken-tag': ['check', n => `${s(n, 'tag with a mistake was', 'tags with mistakes were')} kept as written`],
  'unknown-tag': ['check', n => `${s(n, 'tag the editor doesn’t know was', 'tags the editor doesn’t know were')} kept as written`],
  'missing-reference': ['check', n => `${s(n, 'cross-reference points to nothing and was', 'cross-references point to nothing and were')} kept as written`],
  'open-html-comment': ['check', n => `${s(n, 'hidden note (<!--) is never closed and was', 'hidden notes (<!--) are never closed and were')} made visible text`],
  'figure-missing': ['check', n => `${s(n, 'figure has', 'figures have')} no picture other tools can reach: the description is in its place`],
  'figure-live': ['check', n => `${s(n, 'live figure', 'live figures')} can’t be drawn in Markdown: the description is in its place`],
  'citation-format': ['check', (n, d) => `Citations couldn’t be formatted${d ? ` (${d})` : ''}: their cues are used instead`],
  'citation-unresolved': ['check', n => `${s(n, 'cited work has', 'cited works have')} no full reference yet`],
  'image-address': ['check', n => `${s(n, 'picture is', 'pictures are')} at an address on your own site: send the file along, or give its full address`],
  citation: ['changed', n => `${s(n, 'citation', 'citations')} became the words readers see, without the link to the work`],
  'reference-list': ['changed', n => `${s(n, 'list of works', 'lists of works')} became ordinary text`],
  reference: ['changed', n => `${s(n, 'cross-reference', 'cross-references')} became words, without the link`],
  'equation-number': ['changed', n => `${s(n, 'equation number is', 'equation numbers are')} written after the equation`],
  figure: ['changed', n => `${s(n, 'figure became a picture with its', 'figures became pictures with their')} caption as text`],
  table: ['changed', n => `${s(n, 'table’s title or caption', 'tables’ titles or captions')} became ordinary paragraphs`],
  box: ['changed', n => `${s(n, 'box', 'boxes')} became ordinary paragraphs`],
  align: ['changed', n => `${s(n, 'stretch of aligned text is', 'stretches of aligned text are')} at the usual side`],
  columns: ['changed', n => `${s(n, 'part in columns', 'parts in columns')} became one column`],
  space: ['changed', n => `${s(n, 'set space became an ordinary space', 'set spaces became ordinary spaces')}`],
  'line-break-html': ['changed', n => `${s(n, 'line break is', 'line breaks are')} written as <br>, since Markdown has no other way there`],
  underline: ['changed', n => `${s(n, 'underlined stretch', 'underlined stretches')} lost the underline`],
  'notes-place': ['changed', n => `${s(n, 'footnote goes', 'footnotes go')} where the other tool puts notes, not where your settings say`],
  access: ['left-out', n => `${s(n, 'passage differs', 'passages differ')} by reader: this copy has only its own reader’s words`],
  comment: ['left-out', n => `${s(n, 'comment was', 'comments were')} left out`],
  'private-note': ['left-out', n => `${s(n, 'private note in a tag was', 'private notes in tags were')} left out`],
  'html-comment': ['left-out', n => `${s(n, 'hidden note (<!-- … -->) was', 'hidden notes (<!-- … -->) were')} left out`],
  'front-matter': ['left-out', n => `The page’s details were left out (${s(n, 'field', 'fields')})`],
  'header-footer': ['left-out', n => `${s(n, 'header or footer was', 'headers and footers were')} left out`],
  'unused-note': ['left-out', n => `${s(n, 'footnote nothing in this copy points to was', 'footnotes nothing in this copy points to were')} left out`],
  'page-break': ['left-out', n => `${s(n, 'page break was', 'page breaks were')} left out`],
  'column-break': ['left-out', n => `${s(n, 'column break was', 'column breaks were')} left out`],
  'section-break': ['left-out', n => `${s(n, 'section break was left out, with its', 'section breaks were left out, with their')} page settings`],
  'wrap-break': ['left-out', n => `${s(n, '“stop wrapping” mark was', '“stop wrapping” marks were')} left out`],
  'line-space': ['left-out', n => `Extra space was left out after ${s(n, 'line', 'lines')}`],
  label: ['left-out', n => `${s(n, 'label (a name to refer to) was', 'labels (names to refer to) were')} left out`],
  'figure-look': ['left-out', n => `The size or place of ${s(n, 'figure', 'figures')} was left out`],
  'figure-source': ['left-out', n => `The source of ${s(n, 'figure', 'figures')}, which readers don’t see, was left out`],
  'table-look': ['left-out', n => `The style of ${s(n, 'table', 'tables')} was left out`],
  setting: ['left-out', n => `${s(n, 'other setting in a tag was', 'other settings in tags were')} left out`],
  'citation-instruction': ['left-out', n => `${s(n, 'instruction to the citation list was', 'instructions to the citation list were')} left out`],
  script: ['kept', n => `${s(n, 'raised or lowered word keeps', 'raised or lowered words keep')} the signs ^ or ~, which Pandoc reads and some tools don’t`]
};

// ---------- Text made safe for Markdown ----------

const TAG_START = /\{(?=\s*\/?[a-z])/g;
/** Plain words as Markdown that reads as exactly those words; web addresses as <links>. */
function plain(words) {
  return String(words ?? '').split(/(https?:\/\/[^\s<>]*[^\s<>.,;:!?'"”’])/).map((t, i) => (i % 2 ? `<${t}>` : t
    .replace(/\\(?=[!-/:-@[-`{-~]|$)|[`*[\]~^]/g, '\\$&')
    .replace(/(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, '\\_')
    .replace(/<(?=[A-Za-z/!?])|&(?=#?\w+;)|\+(?=\+)|(?<=\+)\+/g, '\\$&')
    .replace(TAG_START, '&#123;'))).join('');
}
/** A paragraph's first characters kept from reading as a list, a heading, or a quote. */
const notBlock = t => t.replace(/^(\d{1,9})(?=[.)](?:\s|$))/, '$1\\').replace(/^(?=[-+>#=])/, '\\');
// What a line may not begin with after a line break, or it would be read as a block.
const STARTS_BLOCK = /^[ \t]*(?:#{1,6}(?:[ \t]|$)|[-+*](?:[ \t]|$)|\d{1,9}[.)](?:[ \t]|$)|>|`{3}|~{3}|(?:[-*_][ \t]*){3,}$|=+[ \t]*$|\|)/;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
const decode = t => t.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, h, d, n) => (h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : ENTITIES[n] ?? m));
const VOID = new Set(['br', 'hr', 'img', 'input', 'wbr', 'path', 'circle', 'rect', 'line', 'use']);

/** cite.inator's HTML (citations, and its lists of works) as Markdown. Its buttons and back links stay behind, but a
 * web address only a button held is written out. */
function citationMarkdown(html) {
  const out = [];
  let block = false, skip = null, href = null, item = 0, list = false;   // list: between a list's items
  const open = [];
  const mark = { em: '*', i: '*', cite: '*', strong: '**', b: '**' };
  for (const m of String(html).matchAll(/<(\/?)([a-z][a-z0-9]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+|<)/gi)) {
    const [, end, name, attrs = '', words] = m;
    if (words !== undefined) { if (!skip && (!list || words.trim())) out.push({ text: decode(words) }); continue; }
    const tag = name.toLowerCase(), alone = VOID.has(tag) || /\/$/.test(attrs);
    if (skip) {
      if (!end && tag === 'a' && !href) href = /\shref="(https?:[^"]+)"/.exec(attrs)?.[1] ?? null;
      if (tag === skip.tag && !alone) skip.depth += end ? -1 : 1;
      if (!skip.depth) { if (href) out.push({ address: decode(href) }); skip = href = null; }
      continue;
    }
    if (!end && !alone && (tag === 'svg' || /\bcitation-(?:note-actions|backlinks|icon)\b|\baria-hidden="true"/.test(attrs))) { skip = { tag, depth: 1 }; continue; }
    if (/^h[1-6]$/.test(tag)) { block = true; out.push({ raw: end ? '\n\n' : `\n\n${'#'.repeat(+tag[1])} ` }); }
    else if (tag === 'ol' || tag === 'ul') { block = true; list = !end; if (!end) item = 0; out.push({ raw: '\n\n' }); }
    else if (tag === 'li') { list = !!end; if (!end) out.push({ raw: item++ ? `\n${item}. ` : '1. ', item: true }); }
    else if (mark[tag]) {
      if (!end) { open.push(tag); out.push({ raw: mark[tag] }); } else if (open.pop()) out.push({ raw: mark[tag] });
    } else if (tag === 'sup' || tag === 'sub') out.push({ raw: `<${end}${tag}>` });
    else if (tag === 'br') out.push({ raw: '<br>' });
  }
  let md = '', line = '';
  for (const p of out) {
    if (p.item) line = '';
    if (p.text !== undefined) { const t = plain(p.text.replace(/\s+/g, ' ')); md += /(?:^|\n|\. )$/.test(md) && !line ? t.trimStart() : t; line += p.text; }
    else if (p.address !== undefined) { if (!line.includes(p.address.replace(/^https?:\/\/(?:(?:dx\.)?doi\.org\/)?/, ''))) { md = md.trimEnd() + ` <${p.address}>`; line += p.address; } }
    else md = (/^\n/.test(p.raw) ? md.replace(/[ \t]+$/, '') : md) + p.raw;
  }
  return { md: md.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(), block };
}

// ---------- Tags kept as written ----------

/** Where a tag that opens at `at` ends (after its `}`), or -1: quotes and inner tags are its own; never past a blank line. */
function tagEnd(text, at) {
  let q = false, depth = 0;
  for (let i = at; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') { i++; continue; }
    if (c === '\n' && /^\n[ \t]*(?:\n|$)/.test(text.slice(i, i + 200))) return -1;
    if (c === '"') q = !q;
    else if (c === '{' && !q) depth++;
    else if (c === '}' && !q && --depth === 0) return i + 1;
  }
  return -1;
}
const QUOTED = '"(?:[^"\\\\]|\\\\.)*"';
const NOTE = new RegExp(`${QUOTED}|(?:\\s*\\|\\s*|\\s+)comment\\s*:\\s*(?:${QUOTED}|[^|;}]*)`, 'g');
const HOLDS_NOTE = /[\s|]comment\s*:/;
/** A tag as written, without its `comment:` options: { text, notes }; text is null when one may still be in it. */
function withoutNotes(raw) {
  let notes = 0;
  const text = raw.replace(NOTE, m => (m[0] === '"' ? m : (notes++, '')));
  return HOLDS_NOTE.test(text.replace(new RegExp(QUOTED, 'g'), '""')) || /\|\s*comment\s*:/.test(text) ? { text: null, notes: notes + 1 } : { text, notes };
}
/** HTML comments outside code, in order: { start, end, open } (open: never closed, so only its `<!--` is given). */
function htmlNotes(text) {
  const inCode = codeFinder(text), out = [];
  for (let i = text.indexOf('<!--'); i >= 0; i = text.indexOf('<!--', i)) {
    if (inCode(i) || /(?:^|[^\\])(?:\\\\)*\\$/.test(text.slice(Math.max(0, i - 20), i))) { i += 4; continue; }
    const z = text.indexOf('-->', i + 4), end = z < 0 ? i + 4 : z + 3;
    out.push({ start: i, end, open: z < 0 });
    i = end;
  }
  return out;
}
// Mistakes that leave it unsure which words a passage holds, so leaving it out could leave some of them in.
const UNSURE = new Set(['orphan', 'inside-marker', 'near-miss', 'earlier-spelling', 'nested']);
const KNOWN_TAGS = new Set(['figure', 'ref', 'break', 'table', 'access', 'box', 'align', 'header', 'footer', 'space', 'comment']);
const TAG = /\{[ \t]*\/?[ \t]*([a-z][a-z0-9-]*(?::[a-z][a-z0-9-]*)?)(?=[\s|}])/g;

/** Tags nobody here draws, as they stand in a text: { start, end, raw, word, open } (open: never closed). */
function looseTags(text, inCode) {
  const out = [];
  let past = 0;
  for (const m of text.matchAll(TAG)) {
    const at = m.index;
    if (at < past || inCode(at) || /(?:^|[^\\])(?:\\\\)*\\$/.test(text.slice(Math.max(0, at - 20), at)) || /\\[a-zA-Z]+\*?$/.test(text.slice(Math.max(0, at - 30), at))) continue;
    let end = tagEnd(text, at), open = false;
    if (end < 0) {
      // A quote left open: the tag as its first } ends it, or, with no }, the rest of its paragraph.
      const para = /\n[ \t]*(?:\n|$)/.exec(text.slice(at)), stop = para ? at + para.index : text.length, brace = text.indexOf('}', at);
      open = brace < 0 || brace >= stop;
      end = open ? stop : brace + 1;
      const rest = text.slice(end, stop);
      if (HOLDS_NOTE.test(text.slice(at, end)) && /^[^{\n]*\}/.test(rest)) end += rest.indexOf('}') + 1;
    }
    if (open && !HOLDS_NOTE.test(text.slice(at, end))) continue;   // an unfinished tag is only text
    out.push({ start: at, end, raw: text.slice(at, end), word: m[1], open });
    past = end;
  }
  return out;
}

// ---------- Writing ----------

/** Text built up with blocks in it, each with one blank line around it. */
function writer() {
  let out = '', gap = false;
  const w = {
    get text() { return out; },
    add(t) {
      if (gap) { t = t.replace(/^(?:[ \t]*\n)+/, ''); if (!t) return; if (out) out += '\n\n'; gap = false; }
      out += t;
    },
    block(t = '') {
      let i = out.length;
      while (i > 0 && /[ \t\n]/.test(out[i - 1])) i--;
      out = out.slice(0, i); gap = true;
      if (t) { w.add(t); gap = true; }
    },
    /** A mark of a place, which takes no room. */
    place(t) { w.block(); out += t; }
  };
  return w;
}

/**
 * An article as ordinary Markdown, and what that loses. Options are renderArticle's, by the same names.
 *
 * @param {string} text  The page: front matter (if any), body, and comments.
 * @param {object} [options]
 * @param {object} [options.document]  The document's settings (numbers, words, placement). Default: the page's own.
 * @param {object} [options.refNames]  How cross-references read, over the settings' words.
 * @param {{ compileHTML: Function, cache: object, citationStyle?: string }} [options.citations]  cite.inator's compiler
 *   and the site's cache. Without it, citations read as their cues and the list as the works' notes, as in the preview.
 * @param {object} [options.components]  The blocks ({ citation }), to word a citation with no compiler.
 * @param {object[]} [options.works]  The works list, for the plain list of works.
 * @param {string} [options.citationKeyword]  The site's keyword (default 'cite').
 * @param {object} [options.boxes]  The site's box presets.
 * @param {Array|object} [options.images]  The host's images, for addresses such as `asset:abc`.
 * @param {object} [options.access]  The reader: a value or values per condition.
 * @param {object} [options.conditions]  The app's access conditions.
 * @param {number} [options.linesBefore]  Lines at the top the writer doesn't see (front matter kept in fields), taken off
 *   the line numbers in `where`.
 * @returns {{ markdown: string, lost: Array<{ kind: string, how: 'check'|'changed'|'left-out'|'kept', what: string,
 *   count: number, where?: string[] }>, problems: object[] }}  `where`: the tags, fields, or places, for the kinds that
 *   have them. `problems`: access passages left out because they can't be read, { line, column, code, message }, never
 *   their words.
 * Throws an AccessError, naming each place, when a mistake leaves it unsure which words a passage holds (a marker with
 * no start, say), and a CommentLeakError rather than return a comment.
 */
export function cleanMarkdown(text, options = {}) {
  const source = String(text ?? ''), crlf = /\r\n/.test(source), given = source.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  const losses = new Map(), before = options.linesBefore || 0;
  const lose = (kind, { n = 1, where, detail } = {}) => {
    const l = losses.get(kind) || losses.set(kind, { n: 0, where: [], detail }).get(kind);
    l.n += n;
    if (where && !l.where.includes(where)) l.where.push(where);
  };
  let { frontMatter, body: written } = splitFrontMatter(given);
  if (frontMatter) {
    let keys = [];
    try { keys = readFrontMatter(frontMatter).order; } catch { /* kept out all the same */ }
    lose('front-matter', { n: keys.length || 1 });
    keys.forEach(k => lose('front-matter', { n: 0, where: k }));
  }

  // One reader's copy, before anything else: comments out, then the passages chosen; one that can't be read is left out.
  const host = withDocumentValues(options.conditions, frontMatter);
  for (let unclosed; (unclosed = htmlNotes(written).find(c => c.open));) {
    // It would hide every tag after it from the readers below (a comment's too), and the rest of the article from
    // whoever opens the file: written as the plain characters, so all that follows is read as usual.
    lose('open-html-comment', { where: `line ${frontMatter.split('\n').length - before + written.slice(0, unclosed.start).split('\n').length - 1}` });
    written = `${written.slice(0, unclosed.start)}\\${written.slice(unclosed.start)}`;
  }
  if (hasComments(written)) { const n = findComments(written).threads.length; if (n) lose('comment', { n }); }
  const copy = accessCopy(frontMatter + written, options.access || {}, options.conditions);
  const unsure = copy.problems.filter(p => UNSURE.has(p.code));
  if (unsure.length) throw new AccessError(unsure);
  const body = copy.text;
  if (hasAccess(written)) {
    const n = findAccess(hasComments(written) ? stripComments(written) : written, host).items.filter(i => !i.bad).length;
    if (n) lose('access', { n });
    for (const p of copy.problems) lose('access-problem', { where: p.line ? `line ${p.line - before}: ${p.message}` : p.message });
  }

  // Numbers and places, as the preview has them.
  let settings = options.document;
  if (settings === undefined) try { settings = readDocumentSettings(frontMatter).value; } catch { /* the built-in settings */ }
  settings = asSettings(settings);
  const names = { ...documentNames(settings), ...(options.refNames || {}) }, after = captionSeparator(settings);
  const kw = /^[a-z][a-z-]*$/.test(options.citationKeyword || '') ? options.citationKeyword : 'cite';
  const cite = citePattern(kw);
  const numbered = numberDocument(body, settings, { cite, names, boxes: options.boxes });
  const plan = numbered.placement, inCode = codeFinder(body);
  const isLabel = (kind, label) => !!label && numbered.labels[label]?.kind === kind;

  // ---------- Everything there is to change, in order ----------
  const items = [], tables = findTables(body).filter(t => !inCode(t.start));
  const add = (kind, start, end, more) => items.push({ kind, start, end, ...more });
  for (const c of htmlNotes(body)) add(c.open ? 'open-html-comment' : 'html-comment', c.start, c.end);
  for (const b of findSlotBlocks(body).blocks) add('slot', b.start, b.end);
  for (const m of body.matchAll(new RegExp(FIGURE_PATTERN.source, 'gm'))) if (!inCode(m.index)) add('figure', m.index, m.index + m[0].length, { raw: m[0] });
  for (const t of tables) {
    if (!t.options) continue;
    add('table-open', t.start, body.indexOf('\n', t.start), { table: t });
    add('table-close', body.lastIndexOf('\n', t.end - 1) + 1, t.end, { table: t });
  }
  const boxes = findBoxes(body, { presets: boxPresets(options.boxes).presets }).boxes;
  for (const b of boxes) { add('box', b.open.start, b.open.end, { box: b }); add('line', b.close.start, b.close.end); }
  for (const a of findAligns(body, { boxes }).aligns) { add('align', a.open.start, a.open.end, { raw: body.slice(a.open.start, a.open.end) }); add('line', a.close.start, a.close.end); }
  for (const b of findBreaks(body, inCode)) if (knownKind(b.type)) add('break', b.start, b.end, { b });
  for (const p of findMath(body, inCode)) add(p.kind, p.start, p.end, { m: p });
  for (const m of body.matchAll(new RegExp(cite.source, 'g'))) if (!inCode(m.index)) add('cite', m.index, m.index + m[0].length, { raw: m[0], match: m });
  for (const m of body.matchAll(new RegExp(`\\{\\s*${kw}\\s+(endnote|list|nocite|tags|evidence|credit)(?=[\\s|}])(?:"[^"\\n]*"|[^}"])*\\}`, 'g'))) if (!inCode(m.index)) add('directive', m.index, m.index + m[0].length, { raw: m[0], word: m[1] });
  for (const p of findSpaces(body, inCode)) add('space', p.start, p.end, { p });
  for (const p of findBreakLines(body, inCode)) add('line-break', p.start, p.end, { p });
  // Once what draft knows is found, whatever else looks like a tag. A tag inside a known one is that one's.
  const taken = at => items.some(x => at >= x.start && at < x.end);
  for (const t of looseTags(body, at => inCode(at) || taken(at))) add('loose', t.start, t.end, { t });
  // ++Underlined++ words: the signs go, and nothing else has them (markdown-extras.js).
  for (const m of body.matchAll(/(^|[^\w+\\])\+\+(?=[^\s+])/g)) {
    const at = m.index + m[1].length;
    if (inCode(at) || taken(at)) continue;
    const u = UNDERLINE.exec(body.slice(at).split(/\n[ \t]*\n/)[0]), z = u && at + u[0].length - 2;
    if (!u || inCode(z) || taken(z) || items.some(x => x.kind === 'sign' && x.start >= at - 1 && x.start < z)) continue;
    add('sign', at, at + 2); add('sign', z, z + 2);
    lose('underline');
  }
  for (const m of body.matchAll(/(?<![[\\^])\^(?:\\.|[^\s^\\[\]])+\^|(?<![~\\])~(?!~)(?:\\.|[^\s~\\])+~(?!~)/g)) if (!inCode(m.index) && !taken(m.index)) lose('script');

  // ---------- Drawing each ----------
  // Citations are worded together at the end, once their order is known: each leaves a mark no text has.
  const [A, Z] = ['\ue000', '\ue001'].map(c => { while (body.includes(c)) c += c; return c; });
  const marks = [];
  const hold = m => A + (marks.push(m) - 1) + Z;
  const kept = t => {
    const r = withoutNotes(t.raw);
    if (r.notes) lose('private-note', { n: r.notes });
    if (r.text !== null && t.open) return r.text;
    if (r.text === null) { lose('private-tag'); return ''; }
    lose(KNOWN_TAGS.has(t.word) || t.word === kw ? 'broken-tag' : 'unknown-tag', { where: r.text });
    return r.text;
  };
  // Line breaks: Markdown's own, or <br> where that can't be (a table, a heading, or before what would read as a block).
  const breakAt = (rest, { cell = false, heading = false } = {}) => {
    if (!rest.trim()) return '';
    if (!cell && !heading && !STARTS_BLOCK.test(rest)) return '\\\n';
    lose('line-break-html');
    return '<br>';
  };
  const spaceAt = (p, before, rest) => {
    lose('space');
    if (/comment\s*:/.test(p.options)) lose('private-note'); else if (p.options) lose('setting');
    if (!rest || /^[ \t]*(?:\n|$)/.test(rest)) return '';
    if (/(?:^|\n)[ \t>]*$/.test(before)) return '\u00a0';   // an ordinary space there would be read as indentation, or go
    return p.keep ? '\u00a0' : / $/.test(before) || /^ /.test(rest) ? '' : ' ';
  };
  const gapLost = p => {
    if (gapClass(p) || p.problem) lose('line-space');
    if (/comment\s*:/.test(p.options)) lose('private-note'); else if (p.options) lose('setting');
  };
  const sayRef = label => { const said = refText(label, numbered.numbers, names); return said && (lose('reference'), plain(said)); };
  /** A caption's or a title's words: plain text, but for its citations, math, references, and spaces. */
  const caption = v => {
    const found = [], free = (a, z) => !found.some(x => a < x.end && z > x.start);
    for (const m of v.matchAll(new RegExp(cite.source, 'g'))) found.push({ kind: 'cite', start: m.index, end: m.index + m[0].length, raw: m[0], match: m });
    for (const m of findMath(v)) if ((m.kind !== 'math' || !m.display) && free(m.start, m.end)) found.push({ kind: m.kind, start: m.start, end: m.end, m, raw: v.slice(m.start, m.end) });
    for (const p of findSpaces(v, () => false)) if (free(p.start, p.end)) found.push({ kind: 'space', start: p.start, end: p.end, p });
    for (const p of findBreakLines(v, () => false)) if (free(p.start, p.end)) found.push({ kind: 'line-break', start: p.start, end: p.end, p });
    for (const t of looseTags(v, at => found.some(x => at >= x.start && at < x.end))) if (free(t.start, t.end)) found.push({ kind: 'loose', start: t.start, end: t.end, t });
    found.sort((a, b) => a.start - b.start);
    const words = t => plain(t.replace(/\\([{}])/g, '$1'));
    let out = '', at = 0;
    for (const x of found) { const before = out + words(v.slice(at, x.start)); out = before + inline(x, before, v.slice(x.end), {}); at = x.end; }
    return (out + words(v.slice(at))).trim();
  };
  function inline(x, before, rest, where) {
    if (x.kind === 'cite') { lose('citation'); return hold({ type: 'cite', raw: x.raw, match: x.match, cell: where.cell }); }
    if (x.kind === 'ref') { const said = sayRef(x.m.label); if (!said) lose('missing-reference', { where: `{ref ${x.m.label}}` }); return said || `{ref ${x.m.label}}`; }
    if (x.kind === 'space') return spaceAt(x.p, before, rest);
    if (x.kind === 'line-break') { gapLost(x.p); return breakAt(rest.split('\n')[0] || (/^\n(?![ \t]*(?:\n|$))/.test(rest) && !STARTS_BLOCK.test(rest.slice(1)) ? 'x' : ''), where).replace(/\n$/, rest[0] === '\n' ? '' : '\n'); }
    if (x.kind === 'loose') return kept(x.t);
    return x.raw;   // math, as written
  }
  const optionsLost = (list, seen) => {
    for (const o of list) {
      if (o.key === 'comment') lose('private-note');
      else if (!seen.has(o.key)) lose('setting', { where: o.key || o.raw });
    }
  };
  const named = (words, rest) => [words && `**${plain(words)}**`, rest].filter(Boolean).join(' ');
  const hostImages = options.images ? resolveImages(options.images) : null;
  const FIGURE_OPTIONS = new Set(['alt', 'caption', 'credit', 'licence', 'source', 'align', 'width', 'wrap', 'label']);
  /** Where a picture is for someone else: its address as written, or the host's for one the host keeps; null for none. */
  const pictureAddress = src => {
    if (!src || /^blob:/i.test(src)) return null;
    if (isImageAddress(src)) return src;
    const url = hostImages && hostImageURL(src, hostImages);
    return url && !/^blob:/i.test(url) ? url : null;
  };
  function figure(x) {
    const f = parseFigure(x.raw), d = {};
    for (const o of f.options) if (o.key && !(o.key in d)) d[o.key] = o.value;
    const n = numbered.figures.find(k => k.start === x.start), alt = plain(String(d.alt || '').replace(/\\([{}])/g, '$1').replace(/\s+/g, ' ')).trim();
    if (!f.name) optionsLost(f.options, FIGURE_OPTIONS);
    else for (const o of f.options) if (o.key === 'comment') lose('private-note');
    if (d.align || d.width || d.wrap) lose('figure-look');
    if (d.source) lose('figure-source');
    if (n) lose('label');
    const url = f.name ? null : pictureAddress(f.src);
    let picture;
    if (url) {
      picture = `![${alt}](${/[\s()<>\\]/.test(url) ? `<${url.replace(/[<>\\]/g, '\\$&')}>` : url})`;
      if (!/^(?:https?:|data:|\/\/)/i.test(url)) lose('image-address', { where: url });
    } else {
      picture = `*Picture${alt ? `: ${alt}` : ''}*`;
      if (f.name) lose('figure-live', { where: `js:${f.name}` }); else lose('figure-missing', { where: f.src || undefined });
    }
    const credit = [d.credit, d.licence].filter(Boolean).join(', ');
    const words = named(n ? refText(n.label, numbered.numbers, names) + after : '', [d.caption ? caption(d.caption) : '', credit ? `(${plain(credit.replace(/\\([{}])/g, '$1'))})` : ''].filter(Boolean).join(' '));
    lose('figure');
    return { drawn: picture + (words ? '\n\n' + (n ? words : notBlock(words)) : ''), said: n ? refText(n.label, numbered.numbers, names) : names.fig('').trim() };
  }

  // ---------- Writing it out, placed as the settings say (renderArticle's plan) ----------
  const main = writer(), appendix = writer(), sectionEnds = new Map(), endFigures = [], endTables = [];
  const fnMode = settings.placement.footnotes, endOf = part => plan.end.find(e => e.part === part);
  const places = { figure: new Map(plan.figures.map(f => [f.start, f])), table: new Map(plan.tables.map(t => [t.start, t])) };
  const moved = [...plan.figures, ...plan.tables].some(x => x.place === 'section') || (fnMode !== 'end' && plan.footnotes.length > 0);
  const moveAppendices = plan.appendices !== null && endOf('appendices').moves;
  if (moved) plan.sections.slice(1).forEach((sec, i) => add('section-end', sec.start, sec.start, { index: i }));
  if (moveAppendices) add('appendix', plan.appendices, plan.appendices);
  const rank = x => (x.kind === 'section-end' ? 0 : x.kind === 'appendix' ? 1 : 2);
  items.sort((x, y) => x.start - y.start || rank(x) - rank(y) || y.end - x.end);
  const toSection = (i, t) => sectionEnds.set(i, [...(sectionEnds.get(i) || []), t]);
  let cur = main, last = 0, back = null;
  const flush = i => { for (const t of sectionEnds.get(i) || []) cur.block(t); cur.place(hold({ type: 'place', section: i })); };
  const about = (pl, said) => { if (pl.marker !== 'none') cur.block(`\\[${plain(said)} about here\\]`); };
  const newPage = part => { if (endOf(part)?.newPage) lose('page-break'); };
  const cellAt = at => tables.some(t => at >= t.inner.start && at < t.inner.end);
  for (const x of items) {
    if (x.start < last) continue;
    cur.add(body.slice(last, x.start));
    last = x.end;
    const rest = body.slice(x.end, x.end + 400);
    const ownLine = /(?:^|\n)[ \t]*$/.test(body.slice(Math.max(0, x.start - 80), x.start)) && /^[ \t]*(?:\n|$)/.test(rest);
    switch (x.kind) {
      case 'section-end': flush(x.index); break;
      case 'appendix': if (!back) cur = appendix; break;
      case 'slot': lose('header-footer'); cur.block(); break;
      case 'line': cur.block(); break;
      case 'sign': break;
      case 'html-comment': lose('html-comment'); if (ownLine) cur.block(); else if (/ $/.test(cur.text) && /^ /.test(rest)) last++; break;
      case 'open-html-comment': lose('open-html-comment'); cur.add('\\<!--'); break;
      case 'figure': {
        const { drawn, said } = figure(x), pl = places.figure.get(x.start);
        if (!pl || pl.place === 'inline') { cur.block(drawn); break; }
        if (pl.place === 'section') toSection(pl.section, drawn); else endFigures.push(drawn);
        about(pl, said);
        break;
      }
      case 'table-open': {
        const t = x.table, d = t.options, pl = places.table.get(t.start), n = numbered.byStart.get(t.start);
        if (pl && pl.place !== 'inline' && !back) { back = cur; cur = writer(); }
        if (d.title || d.caption || n) lose('table');
        if (d.style) lose('table-look');
        if (isLabel('tab', d.label)) lose('label');
        for (const e of d.extra.filter(Boolean)) if (/^comment\s*:/.test(e)) lose('private-note'); else lose('setting', { where: /^([\w-]+)\s*:/.exec(e)?.[1] || e });
        const title = d.title ? caption(d.title) : '';
        cur.block(n ? named(names.tab(n) + after, title) : title && notBlock(title));
        break;
      }
      case 'table-close': {
        const t = x.table, pl = places.table.get(t.start), n = numbered.byStart.get(t.start);
        cur.block(t.options.caption ? notBlock(caption(t.options.caption)) : '');
        if (!back) break;
        const drawn = cur.text;
        cur = back; back = null;
        if (pl.place === 'section') toSection(pl.section, drawn); else endTables.push(drawn);
        about(pl, n ? names.tab(n) : names.tab('').trim());
        break;
      }
      case 'box': {
        lose('box');
        if (x.box.box.label && numbered.boxes.some(b => b.start === x.box.start && b.label)) lose('label');
        for (const o of x.box.open.line.options) if (o.key === 'comment') lose('private-note'); else if (!o.known) lose('setting', { where: o.key || o.raw });
        cur.block(x.box.box.title ? `**${caption(x.box.box.title)}**` : '');
        break;
      }
      case 'align': lose('align'); { const r = withoutNotes(x.raw); if (r.notes) lose('private-note', { n: r.notes }); } cur.block(); break;
      case 'break': {
        lose(`${x.b.type}-break`);
        if (x.b.type === 'section' && x.b.columns > 1) lose('columns');
        const r = withoutNotes(x.b.raw); if (r.notes) lose('private-note', { n: r.notes });
        cur.block();
        break;
      }
      case 'math': {
        const raw = body.slice(x.start, x.end), n = x.m.display ? numbered.byStart.get(x.start) : undefined;
        if (x.m.label) lose('label');
        const math = x.m.label ? raw.replace(/[ \t]*\{#[^{}]*\}$/, '') : raw;
        // A copy already made has its number after it: not said twice.
        const said = n !== undefined && !(!x.m.label && new RegExp(`^[ \\t]*\\(${String(n).replace('.', '\\.')}\\)`).test(rest));
        if (said) lose('equation-number');
        cur.add(said ? `${math.trimEnd()} (${n})` : math);
        break;
      }
      case 'line-break': if (x.p.alone) { gapLost(x.p); cur.block(); break; }
      // falls through
      case 'cite': case 'ref': case 'space': case 'loose': {
        const line = body.slice(body.lastIndexOf('\n', x.start - 1) + 1, x.start);
        const put = inline(x, cur.text, rest, { cell: cellAt(x.start), heading: /^ {0,3}#{1,6}[ \t]/.test(line) });
        cur.add(put);
        break;
      }
      case 'directive': {
        const r = withoutNotes(x.raw); if (r.notes) lose('private-note', { n: r.notes });
        if (x.word === 'evidence' || x.word === 'credit') { lose('citation-instruction', { where: `{${kw} ${x.word}}` }); if (ownLine) cur.block(); break; }
        const mark = hold({ type: x.word === 'endnote' ? 'endnote' : 'directive', raw: x.raw, ownLine });
        if (ownLine || x.word === 'endnote') cur.block(mark); else cur.add(mark);
        break;
      }
    }
  }
  cur.add(body.slice(last));
  if (moved) flush(plan.sections.length - 1);
  const asked = marks.some(m => m.type === 'endnote');
  for (const { part } of plan.end) {
    if (part === 'appendices' && moveAppendices && appendix.text.trim()) { newPage(part); main.block(appendix.text); }
    else if (part === 'references' && !asked) { main.block(hold({ type: 'endnote', raw: `{${kw} endnote}`, own: true })); }
    else if (part === 'footnotes') main.place(hold({ type: 'place', section: 'end' }));
    else if (part === 'tables' && endTables.length) { newPage(part); endTables.forEach(t => main.block(t)); }
    else if (part === 'figures' && endFigures.length) { newPage(part); endFigures.forEach(t => main.block(t)); }
  }

  // ---------- Notes readers don't see, out (one only another reader's passage refers to, say) ----------
  let out = main.text;
  const lineEnd = (start, n) => { let at = out.indexOf('\n', start); for (; n > 1 && at >= 0; n--) at = out.indexOf('\n', at + 1); return at < 0 ? out.length : at; };
  const notesIn = () => findFootnotes(out).defs.map(d => ({ ...d, start: out.lastIndexOf('\n', d.start) + 1, end: lineEnd(d.start, d.note.split('\n').length) }));
  for (const d of notesIn().filter(x => x.n === null).reverse()) {
    const before = out.slice(0, d.start), next = out.slice(d.end).replace(/^\n/, '');
    out = before + (!before || /\n[ \t]*\n$/.test(before) ? next.replace(/^(?:[ \t]*\n)+/, '') : next);
    lose('unused-note');
  }

  // ---------- Citations, worded together in the order readers meet them ----------
  const MARK = new RegExp(`${A}(\\d+)${Z}`, 'g');
  const found = [...out.matchAll(MARK)].map(m => ({ at: m.index, id: +m[1], ...marks[+m[1]] }));
  const defs = notesIn(), placeOf = section => found.find(f => f.type === 'place' && f.section === section)?.at ?? out.length;
  const noteAt = d => {
    if (fnMode === 'end') return placeOf('end');
    if (fnMode === 'inline') { const r = findFootnotes(out).refs.find(x => x.label === d.label), e = r ? out.indexOf('\n\n', r.start) : -1; return e < 0 ? out.length : e; }
    return placeOf(plan.footnotes.find(f => f.label === d.label)?.section ?? 'end');
  };
  for (const d of defs) { d.place = noteAt(d); }
  for (const f of found) { const d = defs.find(x => f.at >= x.start && f.at < x.end); f.order = d ? [d.place, d.n, f.at] : [f.at, 0, 0]; }
  if (fnMode !== 'end' && defs.length) lose('notes-place', { n: defs.length });
  const inOrder = found.filter(f => f.type !== 'place').sort((a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1] || a.order[2] - b.order[2]);
  const cites = inOrder.filter(f => f.type === 'cite');
  const said = wordCitations(inOrder, { ...options, kw, settings, lose });
  // Words that go back into a table's cell: its bars escaped.
  const end = writer();
  last = 0;
  for (const f of found) {
    end.add(out.slice(last, f.at));
    last = f.at + A.length + String(f.id).length + Z.length;
    const r = said.get(f.id);
    if (f.type === 'place') { end.block(); continue; }
    if (f.type === 'endnote' && r?.md) { lose('reference-list'); if (f.own || cites.length) newPage('references'); }
    if (r?.raw) end.add(kept({ raw: f.raw, word: kw }));
    else if (r?.block || (f.type !== 'cite' && f.ownLine) || f.type === 'endnote') end.block(r?.md || '');
    else end.add(f.cell ? (r?.md || '').replace(/\|/g, '\\|') : r?.md || '');
  }
  end.add(out.slice(last));

  let markdown = end.text.replace(/^(?:[ \t]*\n)+/, '').replace(/[ \t\n]+$/, '');
  if (markdown) markdown += '\n';
  // A rule at the very top could be read as the start of front matter.
  if (splitFrontMatter(markdown).frontMatter) markdown = markdown.replace(/^---[ \t]*/, '***');
  // Last, a tag only what was left out had hidden (an open quote before it, say): no note of its own either.
  for (const t of looseTags(markdown, codeFinder(markdown)).reverse()) {
    const c = withoutNotes(t.raw);
    if (!c.notes) continue;
    lose(c.text === null ? 'private-tag' : 'private-note');
    markdown = markdown.slice(0, t.start) + (c.text ?? '') + markdown.slice(t.end);
  }
  assertNoComments(markdown, given);
  const order = Object.keys(KINDS);
  const lost = [...losses].filter(([, l]) => l.n > 0).sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
    .map(([kind, l]) => ({ kind, how: KINDS[kind][0], what: KINDS[kind][1](l.n, l.detail), count: l.n, ...(l.where.length ? { where: l.where } : {}) }));
  return { markdown: crlf ? markdown.replace(/\n/g, '\r\n') : markdown, lost, problems: copy.problems.map(({ line, column, code, message }) => ({ line, column, code, message })) };
}

/** Each citation, instruction, and list of works in Markdown, by mark: { md, block } (or { raw: true }: can't be read). */
function wordCitations(list, { citations, components, works, kw, settings, lose }) {
  const said = new Map(), cites = list.filter(f => f.type === 'cite');
  const compiler = citations?.compileHTML && citations.cache ? citations : null;
  if (compiler) {
    try {
      const esc = v => v.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      const r = compiler.compileHTML(list.map(f => `<div data-di-md="${f.id}"><p>${esc(f.raw)}</p></div>`).join('\n'), compiler.cache, { ...citationOptions(settings, compiler), citationKeyword: kw, namespace: 'di-markdown' });
      const parts = r.html.split(/<div data-di-md="(\d+)">/);
      for (let i = 1; i < parts.length; i += 2) {
        const f = list.find(x => x.id === +parts[i]), { md, block } = citationMarkdown(parts[i + 1]);
        // What the compiler can't read it gives back as written.
        if (f.type === 'cite' ? !/\bdata-citation-part=/.test(parts[i + 1]) : f.type === 'directive' && /&#123;/.test(md)) said.set(f.id, { raw: true });
        else if (f.type === 'endnote' && !/<li\b/.test(parts[i + 1])) said.set(f.id, { md: '' });
        else { said.set(f.id, { md, block }); if (f.type === 'directive') lose(block ? 'reference-list' : 'citation-instruction'); }
      }
      const open = new Set((r.diagnostics || []).filter(d => d.state === 'unresolved').map(d => String(d.identifier || d.original).replace(/^local:/, '')));
      for (const id of open) lose('citation-unresolved', { where: id });
      return said;
    } catch (e) { said.clear(); lose('citation-format', { detail: e.message }); }
  }
  // No formatter: the cues, and the works' notes, as the preview shows them then.
  const WORKS = new Map((works || []).map(w => [w.id, w])), cited = [], block = components?.citation;
  for (const f of cites) {
    for (const id of citationWorks(f.match[1])) if (!cited.includes(id)) cited.push(id);
    if (withoutNotes(f.raw).text === null) { said.set(f.id, { raw: true }); continue; }   // a quote left open over its note
    said.set(f.id, { md: plain(block ? block.toPreview(block.fromBlock(f.match)) : `(${citationWords(f.match[1])})`) });
  }
  const rows = cited.map((id, i) => { const w = WORKS.get(id); return `${i + 1}. ${plain(w?.note || id)}${w?.title ? `. *${plain(w.title)}*.` : ' (not yet found)'}`; });
  for (const id of cited) if (!WORKS.get(id)?.title) lose('citation-unresolved', { where: id });
  for (const f of list) {
    if (f.type === 'endnote') said.set(f.id, { block: true, md: rows.length ? `## ${plain(settings.citations.heading || 'Works cited')}\n\n${rows.join('\n')}` : '' });
    else if (f.type === 'directive') said.set(f.id, { raw: true });
  }
  return said;
}
