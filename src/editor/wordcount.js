// draft.inator: Tools → Count…, the counting. Pure (no window, no document, no browser or Node APIs), so the
// editor's dialog, its status line, a host's server, and a site's build count one text the same way, by the rules in
// the document's settings (document.js, the `word_count` group):
//
//   wordCount(body, settings, { selection, references })  →  { words, characters, …, parts, citations, maths, … }
//
// What a word is: words.js's WORD, the same tokenizer the Versions panel counts with (Unicode letters and numbers,
// internal apostrophes and hyphens; "12.5" is one word). Nothing is guessed: each line of the text belongs to one part
// by its Markdown, and a section belongs to the Abstract or the References only when its heading says so, exactly.
//
//   Parts (each counted or not, as the settings say): body text (paragraphs and lists), headings, the abstract,
//   block quotes, captions (a figure's caption; a table's title and caption), table cells, footnotes (the `[^1]: …`
//   definitions), and references (the works cited list, which the caller passes in, and a section headed
//   References, Bibliography, Works cited, Literature cited, or Reference list).
//
//   Never counted: front matter; code (fenced blocks and `code spans`); displayed maths ($$…$$); markers that are a
//   line of their own ({cite endnote}, {break page}, {/table}, a host's {only …}); comments; images; a link's address
//   (its words count); footnote marks ([^1]); HTML tags.
//
//   Counted in place: inline maths ($x$) is one word, wherever it is (it stands in a sentence for a word or a name;
//   left out, "where $n$ is the sample size" would read short); a cross-reference counts as it reads ("Figure 2" is
//   two words); a citation counts as its cue words ("Bell 1992, 94"), with any prefix and page, when the settings say
//   citations count, in the part it's in; a web address is one word.
//
// Things are counted too (`things`), for the whole text and the selection, with the editor's own finders so the counts
// match the preview's numbering: figures, tables, and displayed equations (each with how many are numbered),
// citations (and the distinct works they cite), footnotes (notes with a mark in the text), and cross-references. A
// citation in a figure's caption or a table's title or caption is a citation like any other: the status line and the
// dialog both count it. Nothing in code counts.
import { WORD } from './words.js';
import { splitFrontMatter } from './frontmatter.js';
import { codeRanges, codeFinder, fenceMarks } from './code.js';
import { findMath } from './crossref.js';
import { findTables } from './tables.js';
import { findBreaks } from './breaks.js';
import { findSlotBlocks } from './pages.js';
import { asSettings, documentNames, WORD_COUNT_PARTS } from './document.js';
import { numberDocument, FIGURE_PATTERN, citePattern, figureOptions } from './numbering.js';

/** The parts a count is made of, in order: { id, label, counts (by default), hint? }. */
export const PARTS = WORD_COUNT_PARTS;

/** How many words in a piece of text (words.js's WORD). */
export const wordsIn = s => (String(s ?? '').match(WORD) || []).length;

// A list of things split at a separator, outside "quotes", with backslash escapes kept.
function splitTop(s, sep) {
  const out = [];
  let cur = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length) { cur += c + s[++i]; continue; }
    if (c === '"') q = !q;
    if (c === sep && !q) { out.push(cur); cur = ''; continue; }
    cur += c;
  }
  out.push(cur);
  return out;
}
/** The things counted, in the order the dialog shows them: { id, label }. */
export const THINGS = [
  { id: 'figures', label: 'Figures' }, { id: 'tables', label: 'Tables' }, { id: 'equations', label: 'Equations' },
  { id: 'citations', label: 'Citations' }, { id: 'footnotes', label: 'Footnotes' }, { id: 'crossrefs', label: 'Cross-references' }
];

const unquote = v => { v = v.trim(); if (v.length > 1 && v[0] === '"' && v[v.length - 1] === '"') v = v.slice(1, -1); return v.replace(/\\(.)/g, '$1'); };

/**
 * What a citation counts as: its cue words, as the Cite block's own preview reads it (prefix, cue, page), each work
 * in turn. A work with no cue counts as its id. `body` is what follows the keyword in the tag ({cite …}).
 * @param {string} body
 * @returns {string}
 */
export function citationWords(body) {
  return splitTop(String(body ?? ''), ';').map(work => {
    const bits = splitTop(work, '|').map(b => b.trim());
    const o = {};
    for (const b of bits.slice(1)) {
      const m = /^([a-z][a-z-]*):([\s\S]*)$/.exec(b);
      if (m && !Object.prototype.hasOwnProperty.call(o, m[1])) o[m[1]] = unquote(m[2]);
    }
    const cue = o.cue || o.note || bits[0].replace(/^local:/, '');   // note: is what the cue was called before 0.6
    return [o.prefix, cue, o.locator].filter(Boolean).join(' ');
  }).filter(Boolean).join('; ');
}

/**
 * The works a citation cites, by id, as the Cite block reads them (a `local:` id is the same work as the bare one).
 * `body` is what follows the keyword in the tag ({cite …}).
 * @returns {string[]}
 */
export function citationWorks(body) {
  return splitTop(String(body ?? ''), ';').map(work => splitTop(work, '|')[0].trim().replace(/^local:/, '')).filter(Boolean);
}

const HEADING = /^ {0,3}(#{1,6})(?=[ \t]|$)/;
const SETEXT = /^ {0,3}(?:=+|-+)[ \t]*$/;
const QUOTES = /^(?: {0,3}>[ \t]?)+/;
const FOOTNOTE = /^ {0,3}\[\^([^\]\s]+)\]:[ \t]?/;
const NOTE_MARK = /\[\^([^\]\s]+)\](?!:)/g;
const ITEM = /^ {0,3}(?:[-+*]|\d{1,9}[.)])(?:[ \t]+(?:\[[ xX]\][ \t]+)?|$)/;
const LINK_DEF = /^ {0,3}\[[^\]^\n][^\]\n]*\]:[ \t]*\S/;
const MARKER_LINE = /^[ \t]*\{\/?[a-z][a-z-]*(?:[\s|][^\n]*)?\}[ \t]*$/;
const DELIM_ROW = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
const SECTIONS = [['abstract', /^abstract$/], ['references', /^(?:references|bibliography|works cited|literature cited|reference list)$/]];

// A heading's words, for matching a section's name: no marks, numbers ("2." or "2.1"), emphasis, or a closing colon.
const headingName = s => s.replace(/^ {0,3}#{1,6}[ \t]*/, '').replace(/[ \t]+#+[ \t]*$/, '').replace(/\{#[^}]*\}[ \t]*$/, '')
  .replace(/[*_`]/g, '').replace(/^\d+(?:\.\d+)*\.?[ \t]+/, '').replace(/[:.][ \t]*$/, '').trim().toLowerCase();

// What markup is left in counted text, for counting characters: emphasis marks, table pipes, and escapes.
const forCharacters = s => s.replace(/\*+|~~|`+/g, '').replace(/(^|[^\p{L}\p{N}])_+|_+(?=[^\p{L}\p{N}]|$)/gu, '$1')
  .replace(/\|/g, ' ').replace(/\\([^\p{L}\p{N}\s])/gu, '$1');

// Spans inside one stretch of text that read differently from their source: images and comments (nothing), links (their
// words), footnote marks (nothing), web addresses (one word), HTML tags (nothing), entities (a gap), citations (cue
// words), inline maths (one word), displayed maths (nothing, counted apart), and cross-references (as they read).
function inlineSpans(text, inCode, ctx) {
  const out = [];
  const add = (re, make) => { for (const m of text.matchAll(re)) if (!inCode(m.index)) { const s = make(m); if (s) out.push({ start: m.index, end: m.index + m[0].length, ...s }); } };
  add(/<!--[\s\S]*?-->/g, () => ({ kind: 'skip' }));
  add(/!\[[^\]\n]*\]\((?:[^()\s]|\([^()\s]*\))*(?:[ \t]+"[^"\n]*")?\)/g, () => ({ kind: 'skip' }));
  add(/\[([^\]\n]*)\]\((?:[^()\s]|\([^()\s]*\))*(?:[ \t]+"[^"\n]*")?\)/g, m => ({ kind: 'text', text: m[1] }));
  add(/\[([^\]\n^][^\]\n]*)\]\[[^\]\n]*\]/g, m => ({ kind: 'text', text: m[1] }));
  add(/\[\^[^\]\s]+\](?!:)/g, () => ({ kind: 'skip' }));
  add(/<(https?:\/\/[^>\s]+)>|\bhttps?:\/\/[^\s<>"'\])]*[^\s<>"'\]).,;:!?]/g, m => ({ kind: 'url', text: m[1] || m[0], words: 1 }));
  add(/<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^>\n]*)?\/?>/g, () => ({ kind: 'skip' }));
  add(/&(?:#\d+|#x[\da-fA-F]+|[A-Za-z][A-Za-z\d]*);/g, () => ({ kind: 'skip' }));
  // A space ({space 2em nobreak}, spaces.js) and a line break ({break line 2}) are gaps, never words.
  add(/\{space(?:[ \t]+[^\s|{}]+)*[ \t]*(?:\|[^{}\n]*)?\}/g, () => ({ kind: 'skip' }));
  add(/\{break[ \t]+line(?:[ \t]+[^\s|{}]+)?[ \t]*(?:\|[^{}\n]*)?\}/g, () => ({ kind: 'skip' }));
  if (ctx.cite) add(new RegExp(ctx.cite.source, 'g'), m => ({ kind: 'cite', text: citationWords(m[1]), works: citationWorks(m[1]) }));
  for (const m of findMath(text, inCode)) {
    if (m.kind === 'ref') out.push({ start: m.start, end: m.end, kind: 'ref', text: ctx.refWords(m.label), missing: !ctx.known(m.label) });
    else if (m.display) out.push({ start: m.start, end: m.end, kind: 'display' });
    else out.push({ start: m.start, end: m.end, kind: 'math', text: m.tex.trim(), words: 1 });
  }
  return out;
}

// Spans sorted and made disjoint: the one that starts first wins, and of two starting together, the longer.
function disjoint(spans) {
  const out = [];
  let end = -1;
  for (const s of spans.sort((a, b) => a.start - b.start || b.end - a.end)) if (s.start >= end && s.end > s.start) { out.push(s); end = s.end; }
  return out;
}

// A caption (or a table's title) as pieces: its own citations, maths, and references read as they do in the text.
function captionPieces(str, ctx) {
  const spans = disjoint(inlineSpans(str, () => false, ctx));
  const out = [];
  let at = 0;
  for (const s of spans) {
    if (s.start > at) out.push({ kind: 'text', text: str.slice(at, s.start) });
    if (s.kind !== 'skip' && s.kind !== 'display') out.push({ kind: s.kind, text: s.text, words: s.words, works: s.works, missing: s.missing });
    if (s.kind === 'display') ctx.displayed++;
    at = s.end;
  }
  if (at < str.length) out.push({ kind: 'text', text: str.slice(at) });
  return out;
}

const emptyTally = () => ({ words: 0, characters: 0, charactersNoSpaces: 0, paragraphs: 0 });

/**
 * Count one text's words, characters, and paragraphs, by part, as the document's settings say.
 *
 * @param {string} text  The article's Markdown (a body; front matter at its top is never counted).
 * @param {object} [settings]  The document's settings (resolveDocument's result, or a partial object).
 * @param {object} [options]
 * @param {{ start: number, end: number }|null} [options.selection]  Also count this stretch of `text` (positions in
 *   `text` as given). An empty selection is none.
 * @param {string[]} [options.references]  The works cited list as readers see it, one entry each (the editor takes it
 *   from the preview; a server from its compiled page). It's in the References part; never in a selection.
 * @param {RegExp|null} [options.figure]  The Figure block's tag (default FIGURE_PATTERN; null: figures aren't blocks).
 * @param {RegExp|null} [options.cite]  The Cite block's tag (default citePattern('cite'); null: citations are text).
 * @param {object} [options.names]  How cross-references read ({ eq, fig, tab }); default the settings' words.
 * @returns {{ words: number, characters: number, charactersNoSpaces: number, paragraphs: number,
 *   parts: Array<{ id: string, label: string, counts: boolean, words: number, characters: number, charactersNoSpaces: number, paragraphs: number }>,
 *   citations: { count: number, words: number, counted: boolean }, maths: { inline: number, displayed: number },
 *   things: { figures, tables, equations: { count, numbered }, citations: { count, works }, footnotes: { count },
 *     crossrefs: { count, missing } },
 *   code: number, limit: number, over: number, selection: object|null }}
 *   `words` and the rest are what counts (the parts the settings count); `parts` has every part, counted or not;
 *   `limit` is the settings' (0: none) and `over` how far over it the count is (0 when it isn't). `selection` has the
 *   same shape as the whole (without limit), or is null. `things` (THINGS' order) counts every figure, table,
 *   displayed equation, citation, footnote, and cross-reference, whichever parts count, as the preview numbers them; a
 *   thing is in the selection when any of it is.
 */
export function wordCount(text, settings, { selection = null, references = [], figure = FIGURE_PATTERN, cite = citePattern(), names } = {}) {
  const s = asSettings(settings);
  const wc = s.word_count;
  const whole = String(text ?? '');
  const { frontMatter } = splitFrontMatter(whole);
  const off = frontMatter.length, body = whole.slice(off);
  const numbered = numberDocument(body, s, { figure, cite, names: { ...documentNames(s), ...(names || {}) } });
  const ctx = { cite, displayed: 0, refWords: label => numbered.labels[label]?.words || label, known: label => !!numbered.labels[label] };
  const inCode = codeFinder(body);
  const code = codeRanges(body);

  // Lines: each belongs to one part, by its Markdown.
  const lines = body.split('\n'), starts = [];
  { let at = 0; for (const l of lines) { starts.push(at); at += l.length + 1; } }
  const lineAt = pos => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= pos) lo = mid; else hi = mid - 1; } return lo; };
  const fenced = fenceMarks(lines);
  const part = new Array(lines.length).fill('body'), role = new Array(lines.length).fill('');
  const spans = code.map(([a, z]) => ({ start: a, end: z, kind: 'code' }));
  const tables = findTables(body).filter(t => !inCode(t.start)), figs = [], notes = new Set();
  for (const t of tables) {
    const first = lineAt(t.start), last = lineAt(t.end);
    for (let i = first; i <= last; i++) { part[i] = 'tables'; role[i] = 'table'; }
    if (t.options) {
      role[first] = 'caption'; role[last] = 'marker'; part[first] = 'captions';
      const words = [t.options.title, t.options.caption].filter(Boolean).join('\n');
      spans.push({ start: starts[first], end: starts[first] + lines[first].length, kind: 'caption', pieces: captionPieces(words, ctx) });
      spans.push({ start: starts[last], end: starts[last] + lines[last].length, kind: 'skip' });
    }
  }
  if (figure) for (const m of body.matchAll(new RegExp(figure.source, 'gm'))) {
    if (inCode(m.index)) continue;
    const i = lineAt(m.index);
    part[i] = 'captions'; role[i] = 'caption';
    figs.push({ start: m.index, end: m.index + m[0].length });
    spans.push({ start: m.index, end: m.index + m[0].length, kind: 'caption', pieces: captionPieces(figureOptions(m[1]).caption || '', ctx) });
  }
  for (const b of findBreaks(body, inCode)) { role[lineAt(b.start)] = 'marker'; spans.push({ start: b.start, end: b.end, kind: 'skip' }); }
  // Header and footer blocks (pages.js) are page furniture, not the text: none of their lines count.
  for (const b of findSlotBlocks(body).blocks) { for (let i = lineAt(b.start); i <= lineAt(b.end); i++) role[i] = 'marker'; spans.push({ start: b.start, end: b.end, kind: 'skip' }); }

  // Each line's part, top to bottom: quotes and footnotes run on until a blank line (a footnote, on through lines
  // indented four spaces); a section headed Abstract or References runs to the next heading of its level or above.
  const citeLine = cite && new RegExp('^\\s*' + cite.source + '\\s*$');
  let quote = false, foot = false, gap = false, section = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], at = starts[i];
    if (fenced[i]) { part[i] = 'code'; role[i] = 'code'; gap = false; continue; }
    if (!line.trim()) { part[i] = 'blank'; quote = false; gap = true; continue; }
    if (role[i] === 'caption' || role[i] === 'marker') { gap = false; continue; }
    const wasGap = gap; gap = false;
    if (role[i] === 'table') { if (DELIM_ROW.test(line)) spans.push({ start: at, end: at + line.length, kind: 'skip' }); if (section) part[i] = section.part; continue; }
    if (MARKER_LINE.test(line) && !(citeLine && citeLine.test(line)) && !/^\s*\{ref /.test(line)) { role[i] = 'marker'; spans.push({ start: at, end: at + line.length, kind: 'skip' }); continue; }
    if (LINK_DEF.test(line)) { role[i] = 'marker'; spans.push({ start: at, end: at + line.length, kind: 'skip' }); continue; }
    const h = HEADING.exec(line);
    if (h) {
      const level = h[1].length, name = headingName(line);
      if (section && level <= section.level) section = null;
      const named = SECTIONS.find(([, re]) => re.test(name));
      if (named) section = { part: named[0], level };
      part[i] = section ? section.part : 'headings'; role[i] = 'heading'; quote = foot = false;
      const mark = /^ {0,3}#{1,6}[ \t]*/.exec(line)[0];
      spans.push({ start: at, end: at + mark.length, kind: 'skip' });
      const close = /(?:[ \t]+#+)?(?:[ \t]*\{#[^}\n]*\})?[ \t]*$/.exec(line);
      if (close && close[0].length && close.index > mark.length) spans.push({ start: at + close.index, end: at + line.length, kind: 'skip' });
      continue;
    }
    // A setext heading: the paragraph line above a line of === or ---.
    if (SETEXT.test(line) && i > 0 && part[i - 1] === 'body' && role[i - 1] === '' && !ITEM.test(lines[i - 1])) {
      const name = headingName(lines[i - 1]), level = line.trim()[0] === '=' ? 1 : 2;
      if (section && level <= section.level) section = null;
      const named = SECTIONS.find(([, re]) => re.test(name));
      if (named) section = { part: named[0], level };
      part[i - 1] = section ? section.part : 'headings'; role[i - 1] = 'heading';
      role[i] = 'marker'; spans.push({ start: at, end: at + line.length, kind: 'skip' });
      continue;
    }
    let rest = line, used = 0, p;
    const q = QUOTES.exec(rest);
    if (q) { spans.push({ start: at, end: at + q[0].length, kind: 'skip' }); used = q[0].length; rest = rest.slice(used); }
    const f = FOOTNOTE.exec(rest);
    if (f) { notes.add(f[1]); foot = true; quote = false; spans.push({ start: at + used, end: at + used + f[0].length, kind: 'skip' }); role[i] = 'item'; p = 'footnotes'; used += f[0].length; rest = rest.slice(f[0].length); }
    else if (foot && (!wasGap || /^(?: {4}|\t)/.test(line))) p = 'footnotes';
    else {
      foot = false;
      if (q) { quote = true; p = 'quotes'; } else if (quote) p = 'quotes'; else p = 'body';
    }
    // A list item's marks ("- ", "1. ", "- [x] "), nested ones too ("- 1. "): not words.
    for (let it; (it = ITEM.exec(rest)) && it[0].length;) { spans.push({ start: at + used, end: at + used + it[0].length, kind: 'skip' }); role[i] = 'item'; used += it[0].length; rest = rest.slice(it[0].length); }
    part[i] = section && p !== 'footnotes' ? section.part : p;
  }

  spans.push(...inlineSpans(body, inCode, ctx));
  const kept = disjoint(spans);
  let displayed = 0;
  for (const sp of kept) if (sp.kind === 'display') displayed++;

  // Pieces: the text between spans, and what each span reads as, each with its part, line, and paragraph.
  const para = new Array(lines.length).fill(-1);
  { let n = -1, prev = null, prevLine = -2;
    for (let i = 0; i < lines.length; i++) {
      if (part[i] === 'blank' || part[i] === 'code' || role[i] === 'marker') continue;
      const joins = prev && prevLine === i - 1 && part[i] === prev.part && prev.role !== 'heading' && prev.role !== 'caption' &&
        role[i] !== 'heading' && role[i] !== 'caption' && (role[i] !== 'item' || prev.role === 'table');
      if (!joins) n++;
      para[i] = n; prev = { part: part[i], role: role[i] }; prevLine = i;
    }
  }
  const pieces = [];
  let j = 0;
  for (let i = 0; i < lines.length; i++) {
    const ls = starts[i], le = ls + lines[i].length;
    if (para[i] < 0) { while (j < kept.length && kept[j].end <= le) j++; continue; }
    while (j < kept.length && kept[j].end <= ls) j++;
    let pos = ls;
    const piece = (o) => pieces.push({ part: part[i], line: i, para: para[i], ...o });
    for (let k = j; k < kept.length && kept[k].start < le; k++) {
      const sp = kept[k];
      if (sp.start > pos) piece({ kind: 'text', start: pos, end: sp.start, text: body.slice(pos, sp.start), clip: true });
      if (sp.start >= ls) {
        if (sp.kind === 'caption') for (const c of sp.pieces) piece({ ...c, part: 'captions', start: sp.start, end: sp.end });
        else if (sp.kind !== 'skip' && sp.kind !== 'code' && sp.kind !== 'display') piece({ kind: sp.kind, start: sp.start, end: sp.end, text: sp.text, words: sp.words, works: sp.works, missing: sp.missing });
      }
      pos = Math.max(pos, sp.end);
    }
    if (pos < le) piece({ kind: 'text', start: pos, end: le, text: body.slice(pos, le), clip: true });
  }
  let n = Math.max(-1, ...para);
  for (const r of Array.isArray(references) ? references : []) if (String(r ?? '').trim()) pieces.push({ part: 'references', kind: 'text', para: ++n, line: -1, start: -1, end: -1, text: String(r), reference: true });

  // Things found by where they are: figures, tables, displayed equations, and footnote marks (a mark whose note is
  // defined; the same note marked twice is one footnote). Numbered ones are numberDocument's, as the preview draws them.
  const displays = kept.filter(sp => sp.kind === 'display');
  const figNumbered = new Set(numbered.figures.map(x => x.start)), tabNumbered = new Set(numbered.tables.map(x => x.start));
  const eqNumbered = new Set(numbered.equations.map(x => x.start));
  const marks = [...body.matchAll(NOTE_MARK)].filter(m => notes.has(m[1]) && !inCode(m.index))
    .map(m => ({ start: m.index, end: m.index + m[0].length, label: m[1] }));
  const thingsIn = (a, z, citations, refs) => {
    const inside = x => x.start < z && x.end > a;
    const f = figs.filter(inside), t = tables.filter(inside), e = displays.filter(inside);
    return {
      figures: { count: f.length, numbered: f.filter(x => figNumbered.has(x.start)).length },
      tables: { count: t.length, numbered: t.filter(x => tabNumbered.has(x.start)).length },
      equations: { count: e.length, numbered: e.filter(x => eqNumbered.has(x.start)).length },
      citations: { count: citations.count, works: citations.works.size },
      footnotes: { count: new Set(marks.filter(inside).map(m => m.label)).size },
      crossrefs: { count: refs.count, missing: refs.missing }
    };
  };

  const tally = list => {
    const byPart = Object.fromEntries(PARTS.map(p => [p.id, emptyTally()]));
    const paras = new Map();
    const citations = { count: 0, words: 0, counted: wc.citations };
    const works = new Set(), refs = { count: 0, missing: 0 };
    let inline = 0;
    for (const pc of list) {
      if (!byPart[pc.part]) continue;
      if (pc.kind === 'ref') { refs.count++; if (pc.missing) refs.missing++; }
      if (pc.kind === 'cite') { citations.count++; citations.words += wordsIn(pc.text); for (const w of pc.works || []) works.add(w); if (!wc.citations) continue; }
      if (pc.kind === 'math') inline++;
      const w = pc.words ?? wordsIn(pc.text);
      byPart[pc.part].words += w;
      const key = pc.para, rec = paras.get(key) || { part: pc.part, text: '', line: pc.line, words: 0 };
      rec.text += (rec.text && rec.line !== pc.line ? ' ' : '') + (pc.kind === 'text' ? forCharacters(pc.text) : pc.text);
      rec.line = pc.line; rec.words += w; rec.part = pc.part;
      paras.set(key, rec);
    }
    for (const rec of paras.values()) {
      const t = rec.text.replace(/\s+/gu, ' ').trim(), b = byPart[rec.part];
      b.characters += t.length; b.charactersNoSpaces += t.replace(/\s/gu, '').length;
      if (rec.words > 0) b.paragraphs++;
    }
    const parts = PARTS.map(p => ({ id: p.id, label: p.label, counts: !!wc[p.id], ...byPart[p.id] }));
    const total = emptyTally();
    for (const p of parts) if (p.counts) for (const k of Object.keys(total)) total[k] += p[k];
    return { ...total, parts, citations, maths: { inline, displayed: 0 }, works, refs };
  };

  const finish = (t, a, z) => { const { works, refs, ...rest } = t; return { ...rest, things: thingsIn(a, z, { count: t.citations.count, works }, refs) }; };
  const all = finish(tally(pieces), 0, body.length + 1);
  all.maths.displayed = displayed + ctx.displayed;
  let sel = null;
  if (selection && Number.isInteger(selection.start) && Number.isInteger(selection.end) && selection.end > selection.start) {
    const a = selection.start - off, z = selection.end - off;
    const inside = [];
    for (const pc of pieces) {
      if (pc.reference || pc.end <= a || pc.start >= z) continue;
      if (pc.clip) { const from = Math.max(a, pc.start), to = Math.min(z, pc.end); inside.push({ ...pc, start: from, end: to, text: body.slice(from, to) }); }
      else inside.push(pc);
    }
    sel = finish(tally(inside), a, z);
    sel.maths.displayed = kept.filter(sp => sp.kind === 'display' && sp.start < z && sp.end > a).length;
    sel.code = kept.filter(sp => sp.kind === 'code' && sp.start < z && sp.end > a).length;
  }
  const limit = wc.limit || 0;
  return { ...all, code: code.length, limit, over: limit && all.words > limit ? all.words - limit : 0, selection: sel };
}

const fmt = n => Number(n || 0).toLocaleString('en-US');

/** A count as people write it: 4,212. */
export const formatCount = fmt;

/**
 * The status line's words: "4,212 words", or with a limit "3,900 / 4,000 words" (and the same over it; `over` says
 * whether to warn). `result` is wordCount's.
 * @returns {{ text: string, over: boolean, said: string }}  `said` is for a screen reader ("4,212 words, 212 over the
 *   limit of 4,000").
 */
export function wordCountLine(result) {
  const w = result?.words || 0, limit = result?.limit || 0, over = result?.over || 0;
  if (!limit) return { text: `${fmt(w)} word${w === 1 ? '' : 's'}`, over: false, said: `${fmt(w)} word${w === 1 ? '' : 's'}` };
  return { text: `${fmt(w)} / ${fmt(limit)} words`, over: over > 0,
    said: over > 0 ? `${fmt(w)} words, ${fmt(over)} over the limit of ${fmt(limit)}` : `${fmt(w)} words of a limit of ${fmt(limit)}` };
}
