// A Word file (.docx, as Word, Google Docs, and LibreOffice save it) to Markdown for the editor: paragraphs, headings,
// the title and subtitle, emphasis, lists (Word's and Google's numbering), links, footnotes, tables, page and section
// breaks, horizontal lines, equations as LaTeX ($…$, $$…$$, from Word's math; src/editor/omml.js), pictures as figures
// ({figure …}) with their captions where Word marks them as captions, comments (as comment threads, or listed), and
// suggestions (tracked changes: listed, and accepted, rejected, or kept as comments as asked). What it can't carry
// (images inside text, text boxes, crops) is counted and named, never dropped silently; what it can only guess at (a
// caption, a box drawn as a border or a one-cell table) is named for a person to check, never applied. Underlining
// becomes ++underline++ (an addition to Markdown: docs/data-contract.md); a table of contents is left out (the editor
// makes its own); a link to a heading becomes a link to its anchor, [text](#slug).
// docs/import-google-docs.md has Google's quirks. Plain JavaScript: the browser's DecompressionStream unzips, and
// DOMParser (or one passed in) reads the XML.
import { ommlToLatex, tidyLatex, text as symbolsToLatex } from './omml.js';
import { attributeComment } from './people.js';
import { validValue } from './document.js';
import { writeStore, readThreads } from './comments.js';
import { findSuggestions } from './suggest.js';

/** The files in a zip, by name, as bytes (stored or deflated entries; enough for Office files). */
export async function unzip(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('This isn\'t a Word file (no zip directory found).');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = {};
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('This Word file is damaged (bad zip directory).');
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), commentLen = dv.getUint16(p + 32, true);
    const offset = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nameLen));
    files[name] = { method, size, offset };
    p += 46 + nameLen + extraLen + commentLen;
  }
  const read = async name => {
    const f = files[name]; if (!f) return null;
    const start = f.offset + 30 + dv.getUint16(f.offset + 26, true) + dv.getUint16(f.offset + 28, true);
    const raw = b.subarray(start, start + f.size);
    if (f.method === 0) return raw;
    if (f.method !== 8) throw new Error(`This Word file uses a compression the editor can't read (${f.method}).`);
    const out = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
    return new Uint8Array(out);
  };
  return { names: Object.keys(files), read };
}

const local = n => (n.localName || n.nodeName || '').replace(/^.*:/, '');
const kids = n => [...(n.childNodes || [])].filter(c => c.nodeType === 1);
const kid = (n, name) => kids(n).find(c => local(c) === name);
const attr = (n, name) => { for (const a of n?.attributes || []) if ((a.localName || a.name).replace(/^.*:/, '') === name) return a.value; return null; };
const on = e => !!e && !['0', 'false', 'off'].includes(attr(e, 'val') ?? 'true');
// "++" where it could open underlining (++text++; not "C++") is escaped too, so text never turns into it. A "[" is left
// bare and its "]" escaped: "[6\]" can't be a link, a footnote, or a task, and reads as "[6]", while "\[" stays free to
// mean "not a citation" (a bracket the writer chose to leave as typed in Import citations, importer.js).
const escapeMd = s => s.replace(/([\\*_`$\]^~])/g, '\\$1').replace(/(^|[^\w+\\])\+\+(?=[^\s+])/g, '$1\\+\\+');
// Superscript and subscript as Pandoc writes them (^st^, H~2~O): no unescaped spaces inside.
const script = (mark, core) => mark + core.replace(/ /g, '\\ ') + mark;
const andList = a => (a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ', and ' + a[a.length - 1]);
const plural = (n, one, many) => (n === 1 ? one : many);

// A value in a {figure …} tag, quoted as the Figure block writes it (src/blocks/figure.js): whole {…} markers and $…$
// math kept as they are, " and \ escaped elsewhere, and a lone brace escaped so the tag stays one tag.
function braceEnd(s, i) {
  for (let j = i, depth = 0; j < s.length; j++) {
    const c = s[j];
    if (c === '\\') { j++; continue; }
    if (c === '\n') return -1;
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return j + 1;
  }
  return -1;
}
function mathEnd(s, i) {
  if (s[i + 1] === '$' || !s[i + 1] || /\s/.test(s[i + 1])) return -1;
  for (let j = i + 1; j < s.length; j++) {
    const c = s[j];
    if (c === '\\') { j++; continue; }
    if (c === '\n') return -1;
    if (c === '$' && !/\s/.test(s[j - 1]) && !/\d/.test(s[j + 1] || '')) return j + 1;
  }
  return -1;
}
export function quoteValue(v) {
  let out = '';
  for (let i = 0; i < v.length;) {
    const c = v[i], e = c === '{' ? braceEnd(v, i) : c === '$' ? mathEnd(v, i) : -1;
    if (e > 0) { out += v.slice(i, e); i = e; continue; }
    out += /["\\{}]/.test(c) ? '\\' + c : c; i++;
  }
  return '"' + out + '"';
}
const tableQuote = v => '"' + String(v).replace(/["\\]/g, '\\$&') + '"';   // as src/editor/tables.js writes
const IMAGE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp', bmp: 'image/bmp' };

// A drawing in a run: one picture ({ kind: 'image', id, alt, anchored }), or something else (a text box, a group of
// shapes, a chart), which the editor can't carry as a figure.
// (Its alt text: Word's and Google's Description, else their alt Title.)
function picture(d) {
  const all = name => d.getElementsByTagNameNS('*', name);
  if (all('txbx').length || all('textbox').length) return { kind: 'other' };
  const blips = all('blip');
  if (blips.length !== 1 || all('wgp').length || all('grpSp').length) return { kind: 'other' };
  const holder = kids(d).find(c => local(c) === 'inline' || local(c) === 'anchor');
  const pr = all('docPr')[0], extent = holder && kid(holder, 'extent'), anchored = !!holder && local(holder) === 'anchor';
  // Its size on the page (EMU: 914400 to the inch), and, floating, whether text wraps round it and on which side it sits.
  const cx = Number(attr(extent, 'cx')) || 0, cy = Number(attr(extent, 'cy')) || 0;
  let wrap = false, side = '';
  if (anchored) {
    wrap = kids(holder).some(c => ['wrapSquare', 'wrapTight', 'wrapThrough'].includes(local(c)));
    const ph = kid(holder, 'positionH'), al = ph && kid(ph, 'align'), off = ph && kid(ph, 'posOffset');
    const a = al && al.textContent.trim();
    if (a === 'left' || a === 'inside') side = 'left'; else if (a === 'right' || a === 'outside') side = 'right'; else if (a === 'center') side = 'center';
    else if (off) side = { offset: Number(off.textContent) || 0, from: attr(ph, 'relativeFrom') || 'column' };
  }
  // A crop (a:srcRect: thousandths of a percent off each side; Google writes zeros on every picture).
  const sr = all('srcRect')[0], crop = {};
  if (sr) for (const k of ['l', 't', 'r', 'b']) { const v = Number(attr(sr, k)) || 0; if (v > 0) crop[k] = v / 1000; }
  return { kind: 'image', id: attr(blips[0], 'embed'), link: attr(blips[0], 'link'), alt: (pr && (attr(pr, 'descr') || attr(pr, 'title')) || '').trim(), anchored, cx, cy, wrap, side, crop };
}
// A paragraph's caption, if it is one: Word's Caption style, or a SEQ field (Insert Caption writes both) makes it sure;
// a plain paragraph starting "Figure 3" or "Table 2" only probable. Its number, and its text after "Figure 3.".
const LEAD = /^(\**)\s*(Figure|Fig\.|Fig|Table)\s+(\d+)(\s*[.:–—-])?(\**)(\s*[.:–—-])?\s*/i;
function captionOf(md, { styled, seq }) {
  const m = LEAD.exec(md);
  let rest = null;
  if (m && (m[1] === m[5] || !m[5])) rest = (m[1] && !m[5] ? m[1] : '') + md.slice(m[0].length);
  const seqKind = seq && (/^tab/i.test(seq.id) ? 'table' : /^fig/i.test(seq.id) ? 'figure' : null);
  const textKind = m ? (/^table/i.test(m[2]) ? 'table' : 'figure') : null;
  if (seqKind || styled) {
    const kind = seqKind || textKind || 'figure';
    return { sure: true, kind, number: seq && Number.isFinite(seq.n) ? seq.n : m ? +m[3] : null, rest: rest ?? md };
  }
  if (m && rest !== null) return { sure: false, kind: textKind, number: +m[3], rest };
  return null;
}


// Paragraph styles the editor knows by name, besides headings, Title, Subtitle, quotes, and Caption: these are ordinary
// paragraphs, so they aren't named as styles it couldn't match. Names as styles.xml gives them (Word's English names,
// which Google Docs uses too), lower case.
const PLAIN_STYLES = new Set(['normal', 'default', 'default paragraph font', 'list paragraph', 'footnote text', 'endnote text', 'no spacing',
  'body text', 'body text 2', 'body text 3', 'body text indent', 'body text first indent', 'first paragraph', 'compact', 'normal (web)',
  'plain text', 'table paragraph', 'annotation text', 'comment text', 'header', 'footer', 'toc heading', 'list', 'list bullet', 'list number',
  'list continue', 'balloon text', 'macro text', 'normal indent', 'bibliography', ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => 'toc ' + n)]);
const QUOTE_STYLES = new Set(['quote', 'intense quote', 'block text', 'block quote']);
// A border on a paragraph or a cell, read from w:pBdr / w:tcBorders / w:tblBorders: the sides that show.
const SIDES = ['top', 'left', 'bottom', 'right', 'start', 'end'];
function bordersOf(holder) {
  const out = {};
  for (const c of holder ? kids(holder) : []) {
    const side = local(c), val = attr(c, 'val');
    if (!SIDES.includes(side) || !val || ['none', 'nil'].includes(val)) continue;
    out[side === 'start' ? 'left' : side === 'end' ? 'right' : side] = { val, sz: Number(attr(c, 'sz')) || 4, color: attr(c, 'color') || 'auto' };
  }
  return out;
}
const hex = v => (v && /^[0-9a-f]{6}$/i.test(v) ? '#' + v.toLowerCase() : null);
// A box's options, from a border and a shading, in the Box block's words (src/editor/box.js): only what differs from a
// plain thin solid border. Sizes are in eighths of a point.
function boxOptions(sides, shd) {
  const s = sides.top || sides.left || sides.bottom || sides.right || {};
  const o = {};
  if (s.sz > 18) o.border = 'thick'; else if (s.sz > 6) o.border = 'medium';
  const style = { double: 'double', dashed: 'dashed', dashSmallGap: 'dashed', dotted: 'dotted', dotDash: 'dashed' }[s.val];
  if (style) o.style = style;
  const color = hex(s.color);
  if (color && color !== '#000000') o.color = color;
  const fill = shd && hex(attr(shd, 'fill'));
  if (fill && fill !== '#ffffff') o.fill = fill;
  return o;
}
const boxSides = b => ['top', 'left', 'bottom', 'right'].filter(k => b[k]).length;
// An instant as comment threads write it (src/editor/comments.js, stamp): ISO 8601 in UTC, to the second.
/** Who resolved a thread brought in from a file that doesn't say: nobody named, no time. */
export const UNKNOWN_RESOLVER = Object.freeze({ by: 'Unknown', at: '', actor: Object.freeze({ kind: 'system' }), imported: true });
const stamp = v => { const d = new Date(v); return Number.isNaN(+d) ? String(v || '') : d.toISOString().replace(/\.\d{3}Z$/, 'Z'); };
// The comment threads' JSON exactly as src/editor/comments.js writes it (formatStore): two-space indents, one message
// per line, braces escaped so nothing in a message reads as a tag. Kept in step by test/gdocs.test.js.
export function formatThreads(data) {
  const j = v => JSON.stringify(v).replace(/[{}\u2028\u2029]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  const ids = Object.keys(data || {});
  if (!ids.length) return '{}';
  const obj = m => (m && typeof m === 'object' && !Array.isArray(m) ? '{ ' + Object.keys(m).map(k => `${j(k)}: ${valueOf(m[k])}`).join(', ') + ' }' : j(m));
  const valueOf = v => (v && typeof v === 'object' && !Array.isArray(v) ? obj(v)
    : Array.isArray(v) && v.every(x => x === null || typeof x !== 'object') ? '[' + v.map(j).join(', ') + ']' : j(v));
  const thread = t => '{\n' + Object.keys(t).map(k => (k === 'messages' && Array.isArray(t.messages)
    ? `    "messages": [${t.messages.length ? '\n' + t.messages.map(m => '      ' + obj(m)).join(',\n') + '\n    ' : ''}]`
    : `    ${j(k)}: ${valueOf(t[k])}`)).join(',\n') + '\n  }';
  return '{\n' + ids.map(id => `  ${j(id)}: ${thread(data[id])}`).join(',\n') + '\n}';
}
// A link's address as Markdown can hold it: spaces and brackets percent-encoded (Python-Markdown and marked agree).
const href = u => String(u).trim().replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29');

/**
 * Markdown from a .docx (Word's, Google Docs', or LibreOffice's).
 * @param {ArrayBuffer|Uint8Array} bytes
 * @param {{ parseXML?: (xml: string) => Document, mediaPath?: (name: string) => string, comments?: 'notes'|'threads',
 *   suggestions?: 'reject'|'accept'|'keep'|'comments', commenters?: { aliases?, prefixes? }, people?: object|Function }} [options]
 *   `commenters` and `people`: who each comment is from in the app's own people (people.js, attributeComment). `mediaPath` says where each picture will live ('image1.png'
 *   → '/uploads/paper-image1.png'); the figure tags name that path. `comments`: 'threads' writes the file's comments as
 *   comment anchors and threads (src/editor/comments.js); 'notes' (the default) only lists them in `comments`, for the
 *   import review. `suggestions` (tracked changes; Google Docs' suggestions): 'reject' (the default: the text as it was
 *   before them), 'accept', 'keep' (as before them, each one a suggestion to accept or reject here, suggest.js; with
 *   `comments: 'threads'` only), or 'comments' (the same, as plain comments that say what was suggested). Whichever, every suggestion is listed in `suggestions`: the editor asks which before the text goes in.
 * @returns {Promise<{ markdown: string, equations: number, notes: string[], review: string[], carried: object,
 *   media: Array<{ path: string, name: string, type: string, bytes: Uint8Array }>,
 *   probable: Array<{ kind: 'figure'|'table', number: number, near?: number[], why: string }>,
 *   boxes: Array<{ text: string, from: 'border'|'table', options: object, title: string, titleText: string, width: string }>,
 *   comments: Array<{ id: string, by: string, at: string, text: string, quote: string, resolved: boolean, replies: Array<{ by, at, text }> }>,
 *   suggestions: Array<{ kind: 'insert'|'delete'|'replace', by: string, at: string, text: string, was: string, context: string }>,
 *   styles: Array<{ name: string, count: number, example: string }>, title: string, subtitle: string, titleBlock: string,
 *   page: object | null, aligned: Array<{ how: 'centered'|'right-aligned', text: string }> }>}
 *   `notes` is what wasn't carried over; `review` what a person should check (captions only guessed at, no alt text,
 *   merged cells); `boxes` bordered paragraphs and one-cell tables, which may be boxes ({box}), for a person to confirm
 *   (`width`: how wide the file drew it, as a share of its column); `page` the file's paper, margins, and first page, as
 *   document settings (`page.*`) to offer; `aligned` the centered and right-aligned list items, which came in left-aligned
 *   (other centered and right-aligned paragraphs come in as align blocks, counted in `carried.aligns`).
 */
export async function docxToMarkdown(bytes, { parseXML = s => new DOMParser().parseFromString(s, 'application/xml'), mediaPath = name => 'media/' + name,
  comments: commentMode = 'notes', suggestions: suggestionMode = 'reject', commenters = null, people = null } = {}) {
  const zip = await unzip(bytes);
  const xml = await zip.read('word/document.xml');
  if (!xml) throw new Error('This isn\'t a Word document (no word/document.xml).');
  const readXml = async name => { const x = await zip.read(name); return x ? parseXML(new TextDecoder().decode(x)) : null; };
  const doc = parseXML(new TextDecoder().decode(xml));
  const body = doc.getElementsByTagNameNS('*', 'body')[0] || (doc.documentElement && kid(doc.documentElement, 'body'));
  if (!body) throw new Error('This Word document has no body.');
  const threadsOn = commentMode === 'threads';
  const lost = { tables: 0, images: 0, drawings: 0, formats: new Set(), unknownMath: new Set(), internalLinks: 0, lettered: new Set(), joinedLists: 0, cropped: [], toc: 0, sizes: 0, frames: 0, indents: 0, nested: 0, centered: [], headerPictures: 0 };
  // Where each picture and link goes (the relationships: rId7 → media/image1.png), and the paragraph styles by id.
  let rels = {};
  const relsXml = await readXml('word/_rels/document.xml.rels');
  if (relsXml) for (const r of relsXml.getElementsByTagNameNS('*', 'Relationship')) rels[attr(r, 'Id')] = { target: attr(r, 'Target'), external: attr(r, 'TargetMode') === 'External' };
  const captionStyles = new Set(['caption']), styleName = {}, styleJc = {};
  const stylesXml = await readXml('word/styles.xml');
  if (stylesXml) for (const st of stylesXml.getElementsByTagNameNS('*', 'style')) {
    const name = attr(kid(st, 'name'), 'val'), id = (attr(st, 'styleId') || '').toLowerCase();
    if (name) styleName[id] = name;
    if (name && name.toLowerCase() === 'caption') captionStyles.add(id);
    const sj = attr(kid(kid(st, 'pPr') || st, 'jc'), 'val');
    if (sj) styleJc[id] = sj;
  }
  // Lists (word/numbering.xml): each w:num is one list, pointing at a w:abstractNum whose levels say bullet or number.
  // Google Docs gives every list its own pair, and a list restarted at 1 a new one.
  const nums = {}, abstracts = {};
  const numXml = await readXml('word/numbering.xml');
  if (numXml) {
    for (const a of numXml.getElementsByTagNameNS('*', 'abstractNum')) {
      const lv = {};
      for (const l of kids(a).filter(x => local(x) === 'lvl')) lv[attr(l, 'ilvl')] = { fmt: attr(kid(l, 'numFmt'), 'val') || 'decimal', start: Number(attr(kid(l, 'start'), 'val') ?? 1) };
      abstracts[attr(a, 'abstractNumId')] = lv;
    }
    for (const n of numXml.getElementsByTagNameNS('*', 'num')) {
      const over = {};
      for (const o of kids(n).filter(x => local(x) === 'lvlOverride')) { const s = kid(o, 'startOverride'); if (s) over[attr(o, 'ilvl')] = Number(attr(s, 'val')); }
      nums[attr(n, 'numId')] = { abs: attr(kid(n, 'abstractNumId'), 'val'), over };
    }
  }
  // Comments (word/comments.xml) and, in word/commentsExtended.xml, which is a reply to which and which are done.
  const commentEls = {}, byPara = {}, ext = {};
  const commentsXml = await readXml('word/comments.xml');
  if (commentsXml) for (const c of commentsXml.getElementsByTagNameNS('*', 'comment')) {
    const ps = kids(c).filter(p => local(p) === 'p'), id = attr(c, 'id');
    commentEls[id] = { id, by: attr(c, 'author') || 'Someone', at: attr(c, 'date') || '', ps };
    const para = ps.length ? attr(ps[ps.length - 1], 'paraId') : null;
    if (para) byPara[para] = id;
  }
  const extXml = await readXml('word/commentsExtended.xml');
  if (extXml) for (const e of extXml.getElementsByTagNameNS('*', 'commentEx')) ext[attr(e, 'paraId')] = { parent: attr(e, 'paraIdParent'), done: ['1', 'true'].includes(attr(e, 'done')) };
  const paraOf = id => { const ps = commentEls[id]?.ps; return ps?.length ? attr(ps[ps.length - 1], 'paraId') : null; };
  const rootOf = {};
  for (const id of Object.keys(commentEls)) {
    let r = id;
    for (let hops = 0; hops < 50; hops++) { const parent = ext[paraOf(r)]?.parent, up = parent && byPara[parent]; if (!up || up === r) break; r = up; }
    rootOf[id] = r;
  }
  const threadIds = new Map(), commentState = {}, quotes = {}, openQuotes = new Set();
  const threadId = root => { if (!threadIds.has(root)) threadIds.set(root, `gc${threadIds.size + 1}`); return threadIds.get(root); };
  // Footnotes and endnotes become Markdown footnotes ([^1] in the text, "[^1]: …" at the end), numbered in the order
  // the text first refers to them.
  const noteXml = {};
  for (const kind of ['footnotes', 'endnotes']) {
    const x = await readXml(`word/${kind}.xml`);
    if (!x) continue;
    for (const n of x.getElementsByTagNameNS('*', kind.slice(0, -1))) {
      const type = attr(n, 'type');
      if (!type || type === 'normal') noteXml[kind + ':' + attr(n, 'id')] = n;
    }
  }
  const noteOrder = [];   // keys ('footnotes:2'), in the order referred to
  let carried = { footnotes: 0, tables: 0, scripts: 0 }, made = { figures: 0, captions: 0, titles: 0, references: 0, links: 0, anchors: 0, breaks: 0, rules: 0, lists: 0, underlines: 0, sized: 0, slots: 0, aligns: 0 };   // made: named only when there are any
  // Word's fields, as a paragraph is read: a SEQ field (a caption's number) is noted; a REF field (a cross-reference to
  // a bookmark, such as a caption's) keeps its text between markers, \u0001n\u0002 … \u0003, until the end, when it
  // becomes {ref fig:n} if the bookmark turned out to be a labeled caption's, and its own text again if not. A page
  // break is \u0004 until its paragraph is split there, a column break \u0005, and a horizontal line \u0006.
  const refs = [];   // { name, text }
  // A link to a place in the document (w:hyperlink w:anchor, or HYPERLINK \l "name"): its text between \u000en\u0002
  // and \u000f until the end, when it becomes [text](#slug) for a heading, {ref …} or [text](#label) for a labeled
  // figure or table, or its text again (counted and named) for any other bookmark.
  const internal = [];   // { name }
  const headingAt = {};   // bookmark name → the heading's anchor (slug)
  const slugsUsed = {};
  let fieldInfo = null;   // { seq: { id, n } | null } for the paragraph being read
  let inSlot = false;   // reading a header or footer
  let equations = 0;
  const suggestions = [];   // tracked changes, in order
  const suggestionThreads = [];   // with suggestions: 'comments', each one's thread: { id, s }

  const math = (m, display) => {
    const unknown = [];
    const tex = tidyLatex(ommlToLatex(m, unknown));
    unknown.forEach(u => lost.unknownMath.add(u));
    equations++;
    return display ? `$$ ${tex} $$` : `$${tex}$`;
  };
  // An equation set on a line of its own the way Google Docs (and many Word users) do it: math inside an ordinary
  // paragraph, perhaps with part of the formula typed as text ("C ≥ 1-"), tabs to center it, and its number typed
  // at the end ("(Eq 3)"). Such a paragraph becomes one displayed equation, its number a label ({#eq:3}). A paragraph
  // with words in it (three letters or more outside the math) is prose, and its math stays inline.
  function displayed(p) {
    const parts = [];
    for (const c of kids(p)) {
      if (local(c) === 'oMath') parts.push({ math: c });
      else if (local(c) === 'r') parts.push({ text: kids(c).map(x => (local(x) === 't' ? x.textContent : local(x) === 'tab' ? ' ' : '')).join('') });
      else if (local(c) !== 'pPr' && local(c) !== 'bookmarkStart' && local(c) !== 'bookmarkEnd') return null;
    }
    if (!parts.some(x => x.math)) return null;
    let words = parts.filter(x => x.text != null).map(x => x.text).join('');
    const tag = /\(\s*(?:Eq\.?|Equation)\s*(\d+)\s*\)\s*$/i.exec(words);
    if (tag) words = words.slice(0, tag.index);
    if (/[A-Za-z]{3,}/.test(words) || words.trim().length > 24) return null;
    // The number's own text run(s) are dropped; everything else, text and math, in order.
    let tagLeft = tag ? tag[0].length : 0;
    for (let i = parts.length - 1; i >= 0 && tagLeft > 0; i--) {
      if (parts[i].text == null) break;
      const cut = Math.min(tagLeft, parts[i].text.length);
      parts[i].text = parts[i].text.slice(0, parts[i].text.length - cut); tagLeft -= cut;
    }
    const unknown = [];
    const tex = tidyLatex(parts.map(x => (x.math ? ommlToLatex(x.math, unknown) : symbolsToLatex(x.text))).join(' '));
    unknown.forEach(u => lost.unknownMath.add(u));
    equations++;
    if (tag) labeled.push(tag[1]);
    return `$$ ${tex} $$` + (tag ? ` {#eq:${tag[1]}}` : '');
  }
  const labeled = [], asText = [];
  // The words a tracked change holds (inserted text, or deleted text in w:delText).
  const changeText = c => [...c.getElementsByTagNameNS('*', 't'), ...c.getElementsByTagNameNS('*', 'delText')].map(x => x.textContent).join('');
  // A run's text, with its emphasis. Adjacent runs with the same emphasis are joined first, so "*a**b*" can't happen.
  function inline(p, drawings = null) {
    const pieces = [];
    const stack = [];   // complex fields open in this paragraph: { instr, result, ref, seq, link }
    const info = fieldInfo = { seq: null };
    let inLink = 0, inDeleted = 0, lastChange = null;
    const fieldText = t => { for (const f of stack) if (f.result) f.text += t; };
    const linkOpen = () => pieces.push({ raw: '[' }) - 1;
    const linkClose = (at, url) => {
      if (!pieces.slice(at + 1).some(x => x.t && x.t.trim())) { pieces.splice(at, 1); return; }   // no words: no link
      pieces.push({ raw: `](${href(url)})` }); made.links++;
    };
    const innerOpen = name => { const k = internal.push({ name }) - 1; inLink++; return pieces.push({ raw: `\u000e${k}\u0002` }) - 1; };
    const innerClose = () => { inLink--; pieces.push({ raw: '\u000f' }); };
    const opened = f => {
      const ref = /^\s*REF\s+(\S+)/i.exec(f.instr), seq = /^\s*SEQ\s+(\S+)/i.exec(f.instr), link = /^\s*HYPERLINK\s+(\\l\s+)?"([^"]*)"/i.exec(f.instr);
      if (ref) { f.ref = refs.push({ name: ref[1], text: '' }) - 1; pieces.push({ raw: `\u0001${f.ref}\u0002` }); }
      if (seq && !info.seq) f.seq = info.seq = { id: seq[1], n: NaN };
      if (link && !link[1] && link[2]) { f.link = link[2]; f.linkAt = linkOpen(); inLink++; }
      else if (link && link[2]) { innerOpen(link[2]); f.inner = true; }
      // In a header or footer, the page number and count are the slot's tokens (pages.js), not the number Word last drew.
      const token = inSlot && /^\s*(PAGE|NUMPAGES|SECTIONPAGES)\b/i.exec(f.instr);
      if (token) { pieces.push({ raw: `{${{ PAGE: 'page', NUMPAGES: 'pages', SECTIONPAGES: 'section-pages' }[token[1].toUpperCase()]}}` }); f.token = true; }
    };
    const closed = f => {
      if (f.ref != null) { refs[f.ref].text = f.text; pieces.push({ raw: '\u0003' }); }
      if (f.seq) f.seq.n = parseInt(f.text.replace(/\D+/g, ''), 10);
      if (f.link) { linkClose(f.linkAt, f.link); inLink--; }
      if (f.inner) innerClose();
    };
    const drawing = x => {
      if (drawings) { drawings.push(x); return; }
      if (picture(x).kind === 'image') lost.images++; else lost.drawings++;
    };
    // A comment's anchors, where the file marks its range (only the thread's first comment's: replies share it).
    const commentMark = (id, what) => {
      const root = rootOf[id];
      if (root == null || root !== id) return;
      const st = commentState[id] ||= {};
      const tag = t => { if (threadsOn) pieces.push({ raw: t }); };
      if (what === 'start' && !st.started) { st.started = true; openQuotes.add(id); tag(`{comment id:${threadId(id)}}`); }
      else if ((what === 'end' || what === 'ref') && st.started && !st.ended) { st.ended = true; openQuotes.delete(id); tag(`{comment end | id:${threadId(id)}}`); }
      else if (what === 'ref' && !st.started) { st.started = st.ended = true; tag(`{comment point | id:${threadId(id)}}`); }
    };
    // A suggestion (tracked change): listed; its words in or out as `suggestions` says; with 'comments', anchored.
    const change = (c, inserted, prevEl) => {
      const by = attr(c, 'author') || 'Someone', at = attr(c, 'date') || '', words = changeText(c);
      const context = pieces.filter(x => x.t).map(x => x.t).join('').slice(-60);
      let s;
      // A deletion straight followed by an insertion from the same person is one suggestion: a replacement.
      if (inserted && lastChange && lastChange.el === prevEl && lastChange.s.kind === 'delete' && lastChange.s.by === by) { s = lastChange.s; s.kind = 'replace'; s.text = words; }
      else { s = { kind: inserted ? 'insert' : 'delete', by, at, text: inserted ? words : '', was: inserted ? '' : words, context }; suggestions.push(s); }
      lastChange = { el: c, s };
      const asComments = ['keep', 'comments'].includes(suggestionMode) && threadsOn;
      const tid = () => { let t = suggestionThreads.find(x => x.s === s); if (!t) suggestionThreads.push(t = { id: `gs${suggestionThreads.length + 1}`, s }); return t.id; };
      if (suggestionMode === 'accept') { if (inserted) walk(c); return; }
      if (inserted) { if (asComments && s.kind === 'insert') pieces.push({ raw: `{comment point | id:${tid()}}` }); return; }
      if (asComments) pieces.push({ raw: `{comment id:${tid()}}` });
      inDeleted++; walk(c); inDeleted--;
      if (asComments) pieces.push({ raw: `{comment end | id:${tid()}}` });
    };
    const walk = n => {
      let prevEl = null;
      for (const c of kids(n)) {
        const k = local(c);
        if (k === 'r') {
          const pr = kid(c, 'rPr'), i = on(pr && kid(pr, 'i')), b = on(pr && kid(pr, 'b')), s = on(pr && kid(pr, 'strike')) || on(pr && kid(pr, 'dstrike'));
          const va = attr(pr && kid(pr, 'vertAlign'), 'val'), sc = va === 'superscript' ? '^' : va === 'subscript' ? '~' : '';
          const u = pr && kid(pr, 'u'), underlined = !!u && !['none', '0', 'false'].includes(attr(u, 'val') ?? 'single');
          let t = '';
          const parts = kids(c).flatMap(x => (local(x) === 'AlternateContent' ? kids(kid(x, 'Choice') || kid(x, 'Fallback') || x) : [x]));
          const ul = underlined && !inLink;   // Google underlines every link by hand: that isn't underlining
          const flush = () => { if (t) { pieces.push({ t, i, b, sc, s, u: ul }); t = ''; } };
          for (const x of parts) {
            const kk = local(x);
            if (kk === 'fldChar') {
              flush();
              const type = attr(x, 'fldCharType');
              if (type === 'begin') stack.push({ instr: '', result: false, text: '' });
              else if (type === 'separate' && stack.length) { const f = stack[stack.length - 1]; f.result = true; opened(f); }
              else if (type === 'end' && stack.length) { const f = stack.pop(); if (!f.result) opened(f); closed(f); }
              continue;
            }
            if (kk === 'instrText') { if (stack.length && !stack[stack.length - 1].result) stack[stack.length - 1].instr += x.textContent; continue; }
            if (kk === 't' || (kk === 'delText' && inDeleted)) {
              if (stack.some(f => f.token && f.result)) continue;   // the number a token stands for
              t += x.textContent; fieldText(x.textContent);
              for (const id of openQuotes) quotes[id] = (quotes[id] || '') + x.textContent;
            }
            else if (kk === 'tab') t += '\t';
            else if (kk === 'br' || kk === 'cr') {
              const type = attr(x, 'type');
              if (type === 'page' || type === 'column') { flush(); pieces.push({ raw: type === 'page' ? '\u0004' : '\u0005' }); }
              else t += '\n';
            }
            else if (kk === 'footnoteReference' || kk === 'endnoteReference') {
              flush();
              const key = (kk === 'footnoteReference' ? 'footnotes:' : 'endnotes:') + attr(x, 'id');
              if (!noteOrder.includes(key)) noteOrder.push(key);
              pieces.push({ raw: `[^${noteOrder.indexOf(key) + 1}]` });
            }
            else if (kk === 'commentReference') { flush(); commentMark(attr(x, 'id'), 'ref'); }
            else if (kk === 'drawing') drawing(x);
            else if (kk === 'pict' || kk === 'object') {
              // Word's horizontal line (and Google's, in some exports) is a VML rectangle marked o:hr="t".
              if ([...x.getElementsByTagNameNS('*', 'rect')].some(r => attr(r, 'hr') === 't')) { flush(); pieces.push({ raw: '\u0006' }); }
              else lost.images++;
            }
          }
          flush();
        } else if (k === 'oMath') pieces.push({ raw: math(c, false) });
        else if (k === 'fldSimple') {
          const f = { instr: attr(c, 'instr') || '', result: true, text: '' };
          stack.push(f); opened(f); walk(c); stack.pop(); closed(f);
        }
        else if (k === 'hyperlink') {
          // Google Docs writes a link as w:hyperlink with a relationship to the address (underlined and blue by hand,
          // not Word's Hyperlink style); a link to a heading in the same document is w:anchor, kept as its text.
          const rel = rels[attr(c, 'id')];
          if (rel && rel.external && rel.target) { const at = linkOpen(); inLink++; walk(c); inLink--; linkClose(at, rel.target); }
          else if (attr(c, 'anchor')) { innerOpen(attr(c, 'anchor')); walk(c); innerClose(); }
          else walk(c);
        }
        else if (k === 'commentRangeStart') commentMark(attr(c, 'id'), 'start');
        else if (k === 'commentRangeEnd') commentMark(attr(c, 'id'), 'end');
        else if (k === 'ins' || k === 'moveTo') change(c, true, prevEl);
        else if (k === 'del' || k === 'moveFrom') change(c, false, prevEl);
        else if (k === 'smartTag' || k === 'sdt' || k === 'sdtContent') walk(c);
        prevEl = c;
      }
    };
    walk(p);
    const merged = [];
    for (const x of pieces) {
      const last = merged[merged.length - 1];
      if (last && !x.raw && !last.raw && last.i === x.i && last.b === x.b && last.sc === x.sc && last.s === x.s && last.u === x.u) last.t += x.t; else merged.push({ ...x });
    }
    return merged.map(x => {
      if (x.raw) return x.raw;
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(x.t), core = escapeMd(m[2]);
      if (!core) return x.t;
      const mark = x.b && x.i ? '***' : x.b ? '**' : x.i ? '*' : '', strike = x.s ? '~~' : '';
      if (x.sc) carried.scripts++;
      const inner = x.sc ? script(x.sc, core) : core, u = x.u ? '++' : '';
      if (u) made.underlines++;
      return m[1] + u + strike + mark + inner + mark + strike + u + m[3];
    }).join('');
  }
  const flat = s => s.replace(/[\u0004-\u0006]/g, ' ');

  // A table, as a Markdown (GFM) table: its first row the header, each cell's paragraphs on one line, a merged cell
  // repeated as empty cells. A table inside a table (a character sheet's boxes) can't be written that way: the outer
  // table is kept, and the inner one flattened into its cell's text, row by row ("Name: value; …"), and counted.
  const merges = { cells: 0, tables: 0 }, joined = { cells: 0 };
  const cellParts = c => kids(c).flatMap(x => (local(x) === 'sdt' ? kids(kid(x, 'sdtContent') || x) : [x]));
  function flatTable(t) {
    lost.nested++;
    return kids(t).filter(r => local(r) === 'tr').map(r => {
      const cells = kids(r).filter(c => local(c) === 'tc').map(c => cellText(c)).filter(Boolean);
      return cells.length === 2 ? `${cells[0].replace(/[:\s]+$/, '')}: ${cells[1]}` : cells.join(' · ');
    }).filter(Boolean).join('; ');
  }
  const cellText = c => cellParts(c).map(x => (local(x) === 'p' ? flat(inline(x)).replace(/\s+/g, ' ').trim() : local(x) === 'tbl' ? flatTable(x) : '')).filter(Boolean).join(' ');
  function table(t, count = true) {
    let merged = 0;
    const rows = kids(t).filter(r => local(r) === 'tr').map(r => {
      const cells = [];
      for (const c of kids(r).filter(c => local(c) === 'tc')) {
        const pr = kid(c, 'tcPr'), span = Number(attr(pr && kid(pr, 'gridSpan'), 'val')) || 1;
        const vm = pr && kid(pr, 'vMerge'), cont = vm && attr(vm, 'val') !== 'restart';
        if (span > 1 || cont) merged++;
        const paras = kids(c).filter(p => local(p) === 'p');
        const texts = cont ? [] : cellParts(c).map(x => (local(x) === 'p' ? flat(inline(x)).replace(/\s+/g, ' ').trim() : local(x) === 'tbl' ? flatTable(x) : '')).filter(Boolean);
        if (count && (texts.length > 1 || paras.some(p => kid(kid(p, 'pPr') || p, 'numPr')))) joined.cells++;
        cells.push(texts.join(' ').replace(/\|/g, '\\|'));
        for (let k = 1; k < span; k++) cells.push('');
      }
      return cells;
    }).filter(r => r.length);
    if (!rows.length) return null;
    if (merged && count) { merges.cells += merged; merges.tables++; }
    const width = Math.max(...rows.map(r => r.length));
    const line = r => '| ' + [...r, ...Array(width - r.length).fill('')].map(c => c || ' ').join(' | ') + ' |';
    return [line(rows[0]), '|' + Array(width).fill(' --- ').join('|') + '|', ...rows.slice(1).map(line)].join('\n');
  }

  // The body, as items: text (a paragraph's Markdown, with its caption reading if it may be one), tables, and figures.
  const items = [];
  const bookmarks = p => [...p.getElementsByTagNameNS('*', 'bookmarkStart')].map(b => attr(b, 'name'));
  async function figure(pic) {
    const rel = pic.id && rels[pic.id];
    if (!rel || rel.external) { lost.images++; return null; }
    const target = rel.target.replace(/^\/?(word\/)?/, '');
    const data = await zip.read('word/' + target) || await zip.read(rel.target.replace(/^\//, ''));
    const name = target.split('/').pop(), ext = (/\.([a-z0-9]+)$/i.exec(name) || [])[1]?.toLowerCase();
    if (!data) { lost.images++; return null; }
    if (!IMAGE_TYPES[ext]) { lost.images++; lost.formats.add((ext || '?').toUpperCase()); return null; }
    const path = mediaPath(name);
    if (!media.some(m => m.path === path)) media.push({ path, name, type: IMAGE_TYPES[ext], bytes: data });
    made.figures++;
    return { kind: 'figure', path, alt: pic.alt, n: made.figures, caption: null, label: null };
  }
  const media = [];
  // A picture's size in the file, as a share of the text column it sits in (the section's page width less its margins,
  // and, with columns, one column), so it comes in at the size it had, not at its pixels'. Floating with text wrapped
  // round it, it floats to the side it sat on.
  function sizeFigure(f, pic) {
    const col = columnWidth(sects[curSect]);
    if (!pic.cx || !col) { if (pic.cx) lost.sizes++; return; }
    const pct = Math.max(1, Math.min(100, Math.round(pic.cx / 635 / col * 100)));
    f.width = pct + '%'; made.sized++;
    if (pic.anchored && pic.wrap && pct < 100) {
      let side = pic.side;
      if (side && typeof side === 'object') {   // offset from the column (or margin, or page edge), in EMU
        const at = side.offset / 635 - (side.from === 'page' ? marginLeft(sects[curSect]) : 0);
        side = at + pic.cx / 635 / 2 < col / 2 ? 'left' : 'right';
      }
      if (side === 'left' || side === 'right') { f.align = side; f.wrap = true; }
    }
  }
  // Where the body is, as it's read: lists (their counters and indents), boxes (bordered paragraphs, one-cell tables),
  // styles the editor doesn't know, and the title.
  const counters = {};
  let indents = [0], lastList = null, inTableBox = 0, borderRun = null, carry = '';
  const boxGroups = [], unknownStyles = new Map();
  let title = '', subtitle = '', titleItems = [];
  const push = it => { if (carry && it.kind === 'text') { it.md = carry + it.md; carry = ''; } items.push(it); return it; };
  function listItem(pr, text) {
    const np = kid(pr, 'numPr'), numId = attr(np && kid(np, 'numId'), 'val'), level = Math.min(8, Number(attr(np && kid(np, 'ilvl'), 'val')) || 0);
    const num = nums[numId], lv = num && abstracts[num.abs]?.[level];
    let marker = '-', ordered = false;
    const c = counters[numId] ||= [];
    if (lv && lv.fmt !== 'bullet' && lv.fmt !== 'none') {
      if (c[level] == null) c[level] = (num.over[level] ?? lv.start) - 1;
      c[level]++;
      marker = c[level] + '.'; ordered = true;
      if (!/^decimal/.test(lv.fmt)) lost.lettered.add(lv.fmt);
    }
    c.length = level + 1;
    // A numbered list straight after another (a restart): Markdown would run them together.
    if (lastList && lastList.numId !== numId && ordered && lastList.ordered && level === 0 && lastList.level === 0 && lastList.index === items.length - 1) lost.joinedLists++;
    if (!lastList || lastList.index !== items.length - 1) { indents = [0]; made.lists++; }
    for (let l = 1; l <= level; l++) if (indents[l] == null) indents[l] = indents[l - 1] + 2;
    const pad = indents[level];
    indents[level + 1] = pad + marker.length + 1; indents.length = level + 2;
    const md = ' '.repeat(pad) + marker + ' ' + text.replace(/\n/g, '\n' + ' '.repeat(indents[level + 1]));
    push({ kind: 'text', md, list: true });
    lastList = { numId, ordered, level, index: items.length - 1 };
  }
  function roleOf(style) {
    const id = style.toLowerCase(), name = (styleName[id] || style).toLowerCase();
    const h = /^(heading|berschrift|titre)\s*([1-6])$/.exec(id) || /^(heading)\s*([1-6])$/.exec(name);
    if (h) return { heading: +h[2] };
    if (id === 'title' || name === 'title') return { title: true };
    if (id === 'subtitle' || name === 'subtitle') return { subtitle: true };
    if (QUOTE_STYLES.has(name) || QUOTE_STYLES.has(id.replace(/(quote|text)$/, ' $1'))) return { quote: true };
    if (!id || captionStyles.has(id) || PLAIN_STYLES.has(name) || PLAIN_STYLES.has(id)) return {};
    return { unknown: styleName[id] || style };
  }
  async function paragraph(n) {
    const para = kid(n, 'oMathPara');
    if (para) { push({ kind: 'text', md: math(para, true) }); return; }
    const shown = displayed(n);
    if (shown) { push({ kind: 'text', md: shown }); return; }
    const pr = kid(n, 'pPr'), style = attr(pr && kid(pr, 'pStyle'), 'val') || '';
    const role = roleOf(style);
    const drawings = [];
    const raw = inline(n, drawings).replace(/\s+$/, '');
    const seq = fieldInfo.seq;
    if (pr && on(kid(pr, 'pageBreakBefore'))) { push({ kind: 'text', md: '{break page}' }); made.breaks++; }
    // Pictures: a paragraph of nothing but pictures becomes figures; a picture floating beside text (anchored) becomes
    // a figure just before the text; one set inside a line of text can't be a figure, and is named.
    const anchorsOnly = s => s.replace(/[\u0001\u000e]\d+\u0002|[\u0003\u000f]|\{comment[^{}\n]*\}/g, '');
    const bare = anchorsOnly(raw), alone = !bare.replace(/[\u0004-\u0006]/g, '').trim();
    for (const d of drawings) {
      const pic = picture(d);
      if (pic.kind !== 'image') { lost.drawings++; continue; }
      if (!alone && !pic.anchored) { lost.images++; continue; }
      const f = await figure(pic);
      if (!f) continue;
      if (Object.keys(pic.crop).length) lost.cropped.push({ name: f.path.split('/').pop(), crop: pic.crop });
      sizeFigure(f, pic);
      push(f);
    }
    // A paragraph with a border all round (or three sides) is a box, perhaps: consecutive ones with the same border
    // are one, as Word and Google Docs draw them. A border on one side only, with no text, is a horizontal line.
    const sides = bordersOf(pr && kid(pr, 'pBdr'));
    if (alone) {
      if (!drawings.length) pendingMarks.push(...bookmarks(n));
      // Comment anchors on a paragraph that comes to nothing go with the next one.
      carry += (raw.match(/\{comment[^{}\n]*\}/g) || []).join('');
      if (/\u0006/.test(raw) || (boxSides(sides) === 1 && (sides.top || sides.bottom))) { push({ kind: 'text', md: '---' }); made.rules++; }
      else for (const ch of raw) if (ch === '\u0004' || ch === '\u0005') { push({ kind: 'text', md: ch === '\u0004' ? '{break page}' : '{break column}' }); made.breaks++; }
      return;
    }
    if (role.unknown) {
      const u = unknownStyles.get(role.unknown) || { name: role.unknown, count: 0, example: '' };
      u.count++; if (!u.example) u.example = anchorsOnly(raw).replace(/[*_\\~^]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
      unknownStyles.set(role.unknown, u);
    }
    // Page and column breaks inside the paragraph split it there.
    const segments = raw.split(/([\u0004\u0005])/);
    segments.forEach((seg, si) => {
      if (seg === '\u0004' || seg === '\u0005') { push({ kind: 'text', md: seg === '\u0004' ? '{break page}' : '{break column}' }); made.breaks++; return; }
      const text = seg.replace(/\u0006/g, '').replace(/^\s+(?=\S)/, si ? '' : '$&').replace(/\s+$/, '');
      if (!anchorsOnly(text).trim()) { carry += (text.match(/\{comment[^{}\n]*\}/g) || []).join(''); return; }
      emit(text, n, pr, role, seq, sides);
    });
  }
  function emit(text, n, pr, role, seq, sides) {
    // An equation typed as plain text, with its number: say so, since it can't become math on its own.
    const typedEq = /\(\s*(?:Eq\.?|Equation)\s*(\d+)\s*\)\s*$/i.exec(text);
    if (typedEq && !/\$/.test(text) && !/[A-Za-z]{3,}/.test(text.slice(0, typedEq.index))) asText.push(typedEq[1]);   // no words: a formula
    const before = items.length;
    if (role.heading || role.title) {   // its bookmarks (what a link in the document points at) name its anchor
      const slug = slugFor(text);
      for (const b of bookmarks(n)) headingAt[b] = slug;
      for (const b of pendingMarks) headingAt[b] = slug;
    }
    pendingMarks = [];
    // Centered (or right-aligned) text: an align block ({align center} … {align end}, align.js; Randal, 26 Dec 2026),
    // consecutive paragraphs set the same way in one (below, where the Markdown is put together). Left, justified, and
    // start are the page's usual, never written; the Title and Subtitle are the page's own fields, so they stay out.
    const jc = attr(pr && kid(pr, 'jc'), 'val') || styleJc[(attr(pr && kid(pr, 'pStyle'), 'val') || '').toLowerCase()] || '';
    const side = jc === 'center' ? 'center' : jc === 'right' || jc === 'end' ? 'right' : '';
    if (role.heading) push({ kind: 'text', md: '#'.repeat(role.heading) + ' ' + text.replace(/^\*+|\*+$/g, '') });
    else if (role.title) { push({ kind: 'text', md: '# ' + text.replace(/^\*+|\*+$/g, '') }); if (!title) { title = plain(text); titleItems.push(items.length - 1); } }
    else if (role.subtitle) {
      const inner = text.replace(/^\*+|\*+$/g, '');
      push({ kind: 'text', md: `*${inner}*` });
      if (!subtitle) { subtitle = plain(text); if (titleItems.length === 1 && titleItems[0] === items.length - 2) titleItems.push(items.length - 1); }
    }
    else if (pr && kid(pr, 'numPr') && attr(kid(kid(pr, 'numPr'), 'numId'), 'val') !== '0') listItem(pr, text);
    else if (role.quote) push({ kind: 'text', md: '> ' + text.replace(/\n/g, '\n> ') });
    else {
      // A paragraph starting with a tab or four spaces would read as code in Markdown: its indent is left out, and said.
      if (/^(\t| {4})/.test(text)) lost.indents++;
      if (/^[ \t]+\S/.test(text)) text = text.replace(/^[ \t]+/, '');
      const cap = captionOf(text.replace(/^\s+/, ''), { styled: captionStyles.has((attr(pr && kid(pr, 'pStyle'), 'val') || '').toLowerCase()), seq });
      push({ kind: 'text', md: text, cap: cap && { ...cap, bookmarks: bookmarks(n) } });
    }
    // The side goes on what this paragraph became: not a list item (a block can't go inside a list: listed instead),
    // and not a caption (its figure or table draws it).
    if (side && !role.title && !role.subtitle) {
      const mine = items.slice(before).filter(it => it.kind === 'text');
      if (mine.some(it => it.list)) lost.centered.push({ how: side === 'center' ? 'centered' : 'right-aligned', text: plain(anchorsOff(text)).slice(0, 60) });
      else for (const it of mine) if (!it.cap) it.align = side;
    }
    // Boxes made of bordered paragraphs (outside a one-cell table, which is a box of its own).
    const key = boxSides(sides) >= 3 && !inTableBox ? JSON.stringify(sides) : null;
    if (key && borderRun && borderRun.key === key && borderRun.last === before - 1) borderRun.last = items.length - 1;
    else if (key) {
      const ind = kid(pr, 'ind'), col = columnWidth(sects[curSect]);
      const inset = twips(ind, 'left') + twips(ind, 'start') + twips(ind, 'right') + twips(ind, 'end');
      borderRun = { key, from: 'border', options: boxOptions(sides, kid(pr, 'shd')), first: before, last: items.length - 1, width: col && inset > 0 ? pctOf(col - inset, col) : '100%' };
      boxGroups.push(borderRun);
    }
  }
  // A heading's anchor as hosts make it (GitHub's and Python-Markdown's toc, near enough): its words in lower case,
  // punctuation gone, spaces as hyphens; a second heading with the same words gets -1, the third -2.
  function slugFor(text) {
    const base = plain(text.replace(/[\u0001\u000e]\d+\u0002|[\u0003\u000f]/g, '')).replace(/\+\+/g, '').toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-') || 'section';
    const n = slugsUsed[base] = (slugsUsed[base] ?? -1) + 1;
    return n ? `${base}-${n}` : base;
  }
  const anchorsOff = s => s.replace(/[\u0001\u000e]\d+\u0002|[\u0003\u000f]/g, '');
  let pendingMarks = [];   // bookmarks on an empty paragraph just before a heading (Google puts some there)
  const plain = s => s.replace(/\{comment[^{}\n]*\}/g, '').replace(/\\(.)/g, '$1').replace(/[*_]+/g, '').replace(/\s+/g, ' ').trim();
  // How wide a box was drawn, as a share of its column (shown in the review, so a person sees what they're replacing):
  // a table's w:tblW in twips (dxa) or fiftieths of a percent (pct, or "NN%"); auto is the full column.
  const pctOf = (w, col) => Math.max(1, Math.min(100, Math.round(w / col * 100))) + '%';
  function drawnWidth(w) {
    const type = attr(w, 'type') || 'dxa', v = attr(w, 'w') || '';
    if (!w || type === 'auto' || type === 'nil' || !parseFloat(v)) return '100%';
    if (type === 'pct') return /%$/.test(v) ? pctOf(parseFloat(v), 100) : pctOf(Number(v) / 50, 100);
    const col = columnWidth(sects[curSect]);
    return col ? pctOf(Number(v), col) : '100%';
  }
  async function tableBlock(n) {
    const rows = kids(n).filter(r => local(r) === 'tr'), cells = rows.flatMap(r => kids(r).filter(c => local(c) === 'tc'));
    // A table of one cell is how many writers draw a box (Randal's event manuscripts do): its contents come in as text,
    // and the box is proposed for a person to confirm.
    const words = cells.length === 1 && cells[0].getElementsByTagNameNS('*', 't').length && [...cells[0].getElementsByTagNameNS('*', 't')].some(t => t.textContent.trim());
    if (rows.length === 1 && cells.length === 1 && words && !n.getElementsByTagNameNS('*', 'tbl').length) {
      const tcPr = kid(cells[0], 'tcPr'), tblPr = kid(n, 'tblPr');
      let sides = bordersOf(tcPr && kid(tcPr, 'tcBorders'));
      if (!boxSides(sides)) sides = bordersOf(tblPr && kid(tblPr, 'tblBorders'));
      const g = { from: 'table', options: boxOptions(sides, (tcPr && kid(tcPr, 'shd')) || (tblPr && kid(tblPr, 'shd'))), first: items.length, width: drawnWidth(kid(tblPr || n, 'tblW') || kid(tcPr || n, 'tcW')) };
      inTableBox++;
      for (const x of kids(cells[0])) await block(x);
      inTableBox--;
      g.last = items.length - 1;
      // As a one-cell table too, from what was just read (reading the cell a second time would lose its comment
      // anchors and count its links twice): a table caption beside it makes it a table after all (see below).
      const cell = items.slice(g.first).filter(it => it.kind === 'text').map(it => flat(it.md).replace(/\s+/g, ' ').trim()).filter(Boolean).join(' ').replace(/\|/g, '\\|');
      g.tableMd = cell ? `| ${cell} |\n| --- |` : '';
      if (g.last >= g.first) boxGroups.push(g);
      lastList = null;
      return;
    }
    // A table of one cell holding only a picture is a frame round it: the picture comes in as a figure, the frame is named.
    if (rows.length === 1 && cells.length === 1 && !words && cells[0].getElementsByTagNameNS('*', 'drawing').length && !n.getElementsByTagNameNS('*', 'tbl').length) {
      inTableBox++;
      for (const x of kids(cells[0])) await block(x);
      inTableBox--;
      lost.frames++; lastList = null;
      return;
    }
    const t = table(n);
    if (t) { carried.tables++; push({ kind: 'table', md: t, n: carried.tables }); } else lost.tables++;
  }
  async function block(n) {
    const k = local(n);
    if (k === 'tbl') return tableBlock(n);
    if (k === 'sdt') { const c = kid(n, 'sdtContent'); if (c) for (const x of kids(c)) await block(x); return; }
    if (k === 'p') return paragraph(n);
  }
  // Sections: each ends at a paragraph holding a w:sectPr (the last section's is the body's own). A break between two
  // says how the next one starts (w:type: a new page unless continuous, odd, or even) and its columns (w:cols).
  const sectOf = n => { const pr = local(n) === 'p' && kid(n, 'pPr'); return pr ? kid(pr, 'sectPr') : null; };
  const sects = [];
  let curSect = 0;   // the section being read
  const collect = n => { for (const x of kids(n)) { if (local(x) === 'sdt') { const c = kid(x, 'sdtContent'); if (c) collect(c); } const s = sectOf(x); if (s) sects.push(s); } };
  collect(body);
  if (kid(body, 'sectPr')) sects.push(kid(body, 'sectPr'));
  const colsOf = s => Math.max(1, Math.min(6, Number(attr(s && kid(s, 'cols'), 'num')) || 1));
  // A section's text column, in twips: the page less its margins; with columns, the first column's width (its own,
  // or an equal share after the gaps). 0 when the file doesn't say.
  const twips = (el, name) => Number(attr(el, name)) || 0;
  const marginLeft = s => twips(s && kid(s, 'pgMar'), 'left');
  function columnWidth(s) {
    const sz = s && kid(s, 'pgSz'), mar = s && kid(s, 'pgMar');
    const w = twips(sz, 'w') - twips(mar, 'left') - twips(mar, 'right');
    if (!sz || w <= 0) return 0;
    const n = colsOf(s);
    if (n === 1) return w;
    const cols = kid(s, 'cols'), own = kids(cols).filter(c => local(c) === 'col').map(c => twips(c, 'w')).filter(Boolean);
    if (own.length) return own[0];
    return (w - (Number(attr(cols, 'space')) || 720) * (n - 1)) / n;
  }
  // Which way a section's pages lie; null when the file doesn't say.
  const wide = s => { const z = s && kid(s, 'pgSz'); return z ? attr(z, 'orient') === 'landscape' || twips(z, 'w') > twips(z, 'h') : null; };
  const sectionBreak = (s, startAs) => {
    // Turned from the first section's way, which is the document's. Word starts a turned section on a new page always.
    const was = wide(sects[0]), lies = wide(s), before = wide(sects[sects.indexOf(s) - 1]);
    const own = startAs || was === null || lies === null || lies === was ? '' : lies ? 'landscape' : 'portrait';
    let type = startAs || attr(kid(s, 'type'), 'val') || 'nextPage';
    if (type === 'continuous' && before !== null && lies !== null && before !== lies) type = 'nextPage';
    const cols = colsOf(s), opts = [];
    const start = { continuous: 'continuous', oddPage: 'odd', evenPage: 'even' }[type];
    if (start) opts.push('start:' + start);
    if (cols > 1) opts.push('columns:' + cols);   // one column is what a section break goes back to by itself
    if (own && type !== 'continuous') opts.push('orientation:' + own);
    made.breaks++;
    return `{break section${opts.length ? ' | ' + opts.join(' | ') : ''}}`;
  };
  if (sects.length && colsOf(sects[0]) > 1) push({ kind: 'text', md: sectionBreak(sects[0], 'continuous'), sect: 0 });   // it starts in columns
  // A table of contents (Word's and Google's: a content control marked "Table of Contents", or a TOC field running
  // over paragraphs) is left out: the editor makes its own from the headings.
  const isTocSdt = n => local(n) === 'sdt' && [...(kid(n, 'sdtPr')?.getElementsByTagNameNS('*', 'docPartGallery') || [])].some(g => /table of contents/i.test(attr(g, 'val') || ''));
  const fieldDepth = p => { let d = 0; for (const f of p.getElementsByTagNameNS('*', 'fldChar')) { const t = attr(f, 'fldCharType'); if (t === 'begin') d++; else if (t === 'end') d--; } return d; };
  const startsToc = p => [...p.getElementsByTagNameNS('*', 'instrText')].some(t => /^\s*TOC\b/.test(t.textContent)) || [...p.getElementsByTagNameNS('*', 'fldSimple')].some(f => /^\s*TOC\b/.test(attr(f, 'instr') || ''));
  let tocDepth = 0;
  const tocEntries = n => kids(kid(n, 'sdtContent') || n).filter(p => local(p) === 'p' && p.getElementsByTagNameNS('*', 't').length).length;
  const walkBody = async n => {
    for (const x of kids(n)) {
      if (isTocSdt(x)) { lost.toc += tocEntries(x); for (const p of x.getElementsByTagNameNS('*', 'p')) { const s = sectOf(p); if (s) sectEnded(s); } continue; }
      if (local(x) === 'sdt') { const c = kid(x, 'sdtContent'); if (c) await walkBody(c); continue; }
      if (local(x) === 'p' && (tocDepth > 0 || startsToc(x))) {
        tocDepth += fieldDepth(x);
        if (x.getElementsByTagNameNS('*', 't').length) lost.toc++;
        if (tocDepth < 0) tocDepth = 0;
        const s = sectOf(x); if (s) sectEnded(s);
        continue;
      }
      await block(x);
      const s = sectOf(x);
      if (s) sectEnded(s);
    }
  };
  function sectEnded(s) {
    const i = sects.indexOf(s);
    if (i >= 0 && sects[i + 1]) { push({ kind: 'text', md: sectionBreak(sects[i + 1]), sect: i + 1 }); lastList = null; curSect = i + 1; }
  }
  await walkBody(body);
  if (carry) {
    const last = [...items].reverse().find(it => it.kind === 'text');
    if (last) last.md += carry; else items.push({ kind: 'text', md: carry });
    carry = '';
  }

  // Headers and footers (word/header1.xml …, by each section's w:headerReference and w:footerReference): each becomes
  // the page's slots (pages.js), written as blocks in the text, {header left} … {header end}, where a section's own go.
  // A paragraph's place: its alignment, or, with tabs, the tab stops (Word's Header style: center, then right); a
  // table of three cells (left, center, right) is read cell by cell. PAGE and NUMPAGES fields are {page} and {pages}.
  // The paper (size, margins, the first page's header) is offered as page settings, never put in unasked.
  const slotCache = new Map();
  const SLOT_COLS = ['left', 'center', 'right'];
  const slotText = md => md.replace(/\[([^\]\n]*)\]\([^)\s]*\)/g, '$1').replace(/\+\+/g, '').replace(/~~/g, '').replace(/\\([^*])/g, '$1').replace(/[\u0000-\u0008\u000e-\u001f]/g, '').replace(/[ \t]+/g, ' ').trim();
  async function readSlots(rid) {
    if (slotCache.has(rid)) return slotCache.get(rid);
    const rel = rels[rid], out = { left: [], center: [], right: [] };
    slotCache.set(rid, out);
    if (!rel || rel.external) return out;
    const name = 'word/' + rel.target.replace(/^\/?(word\/)?/, '');
    const x = await readXml(name);
    if (!x) return out;
    const own = {}, rx = await readXml(name.replace(/([^/]+)$/, '_rels/$1.rels'));
    if (rx) for (const r of rx.getElementsByTagNameNS('*', 'Relationship')) own[attr(r, 'Id')] = { target: attr(r, 'Target'), external: attr(r, 'TargetMode') === 'External' };
    const was = rels; rels = own; inSlot = true;
    const stopsOf = p => { const pr = kid(p, 'pPr'), tabs = pr && kid(pr, 'tabs'); return tabs ? kids(tabs).filter(t => local(t) === 'tab' && attr(t, 'val') !== 'clear').map(t => attr(t, 'val')) : []; };
    const colOf = (p, fallback) => { const j = attr(kid(kid(p, 'pPr') || p, 'jc'), 'val'); return j === 'center' ? 'center' : j === 'right' || j === 'end' ? 'right' : j === 'left' || j === 'start' ? 'left' : fallback; };
    const para = (p, fallback = 'left') => {
      const drawings = [];
      const md = inline(p, drawings);
      lost.headerPictures += drawings.length;
      const parts = md.split('\t');
      if (parts.length === 1) { const t = slotText(md); if (t) out[colOf(p, fallback)].push(t); return; }
      const stops = stopsOf(p), as = v => (v === 'center' ? 'center' : v === 'right' || v === 'end' ? 'right' : 'left');
      parts.forEach((part, k) => {
        const t = slotText(part);
        if (!t) return;
        out[k === 0 ? colOf(p, 'left') : as(stops[k - 1] || (k === 1 ? 'center' : 'right'))].push(t);
      });
    };
    try {
      for (const n of kids(x.documentElement)) {
        if (local(n) === 'p') para(n);
        else if (local(n) === 'tbl') for (const r of kids(n).filter(r => local(r) === 'tr')) {
          const cells = kids(r).filter(c => local(c) === 'tc');
          cells.forEach((c, k) => {
            const by = cells.length === 3 ? SLOT_COLS[k] : cells.length === 2 ? (k ? 'right' : 'left') : 'left';
            for (const p of c.getElementsByTagNameNS('*', 'p')) para(p, by);
          });
        }
        else if (local(n) === 'sdt') for (const p of n.getElementsByTagNameNS('*', 'p')) para(p);
      }
    } finally { rels = was; inSlot = false; }
    return out;
  }
  // Each section's header and footer, as Word reads them: a section with no reference of a kind keeps the one before.
  const slotsBySect = [];
  let firstPage = null, evenPages = 0, firstDiffers = 0;
  for (let i = 0, last = { header: null, footer: null }; i < sects.length; i++) {
    const s = sects[i], now = { ...last };
    const ref = (row, type) => kids(s).find(c => local(c) === row + 'Reference' && (attr(c, 'type') || 'default') === type);
    for (const row of ['header', 'footer']) {
      const r = ref(row, 'default');
      if (r) now[row] = await readSlots(attr(r, 'id'));
      if (ref(row, 'even')) evenPages++;
    }
    const titlePg = on(kid(s, 'titlePg'));
    if (i === 0) {
      if (!titlePg) firstPage = 'same';
      else {
        const fh = ref('header', 'first'), ff = ref('footer', 'first');
        const has = async r => { if (!r) return false; const v = await readSlots(attr(r, 'id')); return SLOT_COLS.some(c => v[c].length); };
        const h = await has(fh), f = await has(ff);
        firstPage = !h && !f ? 'blank' : !h ? 'no_header' : 'same';
        if (h || f) firstDiffers++;
      }
    } else if (titlePg) firstDiffers++;
    slotsBySect.push(now);
    last = now;
  }
  const slotKey = v => (v ? JSON.stringify(v) : '');
  const slotBlocks = i => {
    const now = slotsBySect[i], before = i ? slotsBySect[i - 1] : null, out = [];
    if (!now) return out;
    for (const row of ['header', 'footer']) for (const col of SLOT_COLS) {
      const lines = now[row]?.[col] || [], was = before?.[row]?.[col] || [];
      if (before ? slotKey(lines) === slotKey(was) : !lines.length) continue;
      out.push(`{${row} ${col}}\n${lines.join('\n')}${lines.length ? '\n' : ''}{${row} end}`);
      made.slots++;
    }
    return out;
  };
  const hasSlots = slotsBySect.some(v => ['header', 'footer'].some(row => v[row] && SLOT_COLS.some(c => v[row][c].length)));
  // The paper: Letter, A4, Legal, or A5 by its size in twips, or a custom one; whether it is landscape; and its margins in inches.
  const paper = (() => {
    const s = sects[0], sz = s && kid(s, 'pgSz'), mar = s && kid(s, 'pgMar');
    if (!sz) return null;
    let w = twips(sz, 'w'), h = twips(sz, 'h');
    const landscape = attr(sz, 'orient') === 'landscape' || w > h;
    if (w > h) [w, h] = [h, w];
    const near = (a, b) => Math.abs(w - a) <= 30 && Math.abs(h - b) <= 30;
    const inch = v => `${Math.round(v / 1440 * 100) / 100}in`;
    // Another size is a custom paper, its sides as the page lies; one too small or too large for that is reported.
    const sides = (landscape ? [h, w] : [w, h]).map(inch), custom = ['width', 'height'].every((k, i) => validValue('page.' + k, sides[i]));
    const size = near(12240, 15840) ? 'letter' : near(11906, 16838) ? 'a4' : near(12240, 20160) ? 'legal' : near(8391, 11906) ? 'a5' : custom ? 'custom' : '';
    const margin = mar ? Object.fromEntries(['top', 'right', 'bottom', 'left'].map(k => [k, inch(Math.abs(twips(mar, k)))])) : null;
    const start = Number(attr(kid(s, 'pgNumType'), 'start'));
    return { size, sides, landscape, margin, start: Number.isFinite(start) && start > 1 ? start : 0 };
  })();
  let page = null;
  if (paper || hasSlots) {
    page = {};
    if (paper?.size) page.size = paper.size;
    if (paper?.size === 'custom') [page.width, page.height] = paper.sides;
    if (paper?.landscape) page.orientation = 'landscape';
    if (paper?.margin) page.margin = paper.margin;
    if (hasSlots) {
      // The file's headers and footers say what every slot holds: the defaults ({title}, {page}) step aside.
      page.header = { left: '', center: '', right: '' }; page.footer = { left: '', center: '', right: '' };
      if (firstPage) page.first_page = firstPage;
    }
    if (paper?.start) page.numbering = { start: paper.start };
  }

  // A one-cell table with a table caption just before or after it ("Table 3", or Word's Caption style) is a table,
  // not a box: its text goes back to being one.
  for (const g of [...boxGroups].sort((a, b) => b.first - a.first)) {
    if (g.from !== 'table' || !g.tableMd || !boxGroups.includes(g)) continue;
    const capBy = it => it?.kind === 'text' && it.cap?.kind === 'table';
    if (!capBy(items[g.first - 1]) && !capBy(items[g.last + 1])) continue;
    const gone = g.last - g.first + 1;
    items.splice(g.first, gone, { kind: 'table', md: g.tableMd, n: 0 });
    const keep = boxGroups.filter(o => o !== g && !(o.first >= g.first && o.last <= g.last));   // one inside it goes with it
    for (const o of keep) if (o.first > g.last) { o.first -= gone - 1; o.last -= gone - 1; }
    boxGroups.length = 0; boxGroups.push(...keep);
    titleItems = titleItems.filter(i => i < g.first).concat(titleItems.filter(i => i > g.last).map(i => i - gone + 1));
  }
  carried.tables = 0;
  for (const it of items) if (it.kind === 'table') it.n = ++carried.tables;

  // The notes' own text, in the order the article refers to them; a note's paragraphs indented under it.
  const noteBlocks = [];
  let missingNotes = 0;
  for (let k = 0; k < noteOrder.length; k++) {   // a note can refer to another: the list may grow as it's read
    const n = noteXml[noteOrder[k]];
    if (!n) { missingNotes++; noteBlocks.push(`[^${k + 1}]: (This note's text wasn't in the file.)`); continue; }
    const paras = kids(n).filter(p => local(p) === 'p').map(p => flat(inline(p)).replace(/^\s+|\s+$/g, '')).filter(Boolean);
    noteBlocks.push(`[^${k + 1}]: ` + (paras.join('\n\n    ') || ' '));
    carried.footnotes++;
  }

  // Captions. A sure one (Caption style, or a SEQ field) goes with the figure or table just before or just after it.
  // Where it sits between two, the one the other caption doesn't take is its own (figure, caption, figure, caption);
  // if that still leaves two, it's only probable. A "Figure 3" paragraph without Word's marks is never attached.
  const probable = [];
  const near = (i, kind) => [i - 1, i + 1].filter(j => items[j]?.kind === kind && !items[j].captioned);
  const take = (it, j) => { items[j].captioned = it; it.taken = items[j]; };
  for (let pass = 0; pass < 2; pass++) {
    let changed = true;
    while (changed) {
      changed = false;
      items.forEach((it, i) => {
        if (!it.cap?.sure || it.taken) return;
        const c = near(i, it.cap.kind);
        if (c.length === 1) { take(it, c[0]); changed = true; }
      });
    }
    if (pass) break;
    // Still two on each side (figure, caption, figure, caption, figure): the document's own habit decides, when every
    // caption left has a figure on one side (all below their figures, or all above).
    for (const kind of ['figure', 'table']) {
      const left = items.map((it, i) => [it, i]).filter(([it, i]) => it.cap?.sure && !it.taken && it.cap.kind === kind && near(i, kind).length);
      const before = left.filter(([, i]) => near(i, kind).includes(i - 1)), after = left.filter(([, i]) => near(i, kind).includes(i + 1));
      // If captions both above and below would fit, Word's own numbers settle it when only one way gives every caption
      // the number of its figure's place (the first figure's caption says 1), with two captions or more to go on.
      const fits = d => (d === -1 ? before : after).length === left.length, numbered = d => left.every(([it, i]) => it.cap.number === items[i + d].n);
      const sides = [-1, 1].filter(fits), settled = sides.length === 2 ? (left.length > 1 ? sides.filter(numbered) : []) : sides;
      const side = settled.length === 1 ? settled[0] : 0;
      if (side) for (const [it, i] of left) if (!items[i + side].captioned) take(it, i + side);
    }
  }
  // Tables are numbered by the editor (every titled table, in order), so Word's number must agree to be dropped.
  let titled = 0;
  for (const it of items) {
    if (it.kind !== 'table' || !it.captioned) continue;
    const cap = it.captioned.cap;
    if (!cap.rest.trim() || (cap.number != null && cap.number !== titled + 1)) {
      it.captioned.taken = null; it.captioned = null;
      probable.push({ kind: 'table', number: cap.number, tableItem: it, why: cap.rest.trim() ? 'its number differs from where the table sits' : 'it has no title after its number' });
      continue;
    }
    titled++;
  }
  const figures = items.filter(x => x.kind === 'figure');
  items.forEach((it, i) => {
    if (!it.cap || it.taken) return;
    const { kind, number, sure } = it.cap;
    // A plain "Figure 3" line may have a title between it and the picture (or table): two paragraphs away counts.
    const by = sure ? near(i, kind) : [i - 2, i - 1, i + 1, i + 2].filter(j => items[j]?.kind === kind && !items[j].captioned
      && !items.slice(Math.min(i, j) + 1, Math.max(i, j)).some(x => x.kind !== 'text'));
    if (!by.length) return;
    if (kind === 'figure') probable.push({ kind, number, near: by.map(j => items[j].n), paths: by.map(j => items[j].path), why: sure ? 'it sits between two figures' : 'it is plain text, not a Word caption' });
    else probable.push({ kind, number, tableItem: items[by[0]], why: sure ? 'it sits between two tables' : 'it is plain text, not a Word caption' });
  });

  // Labels: only for a caption something in the document refers to (a REF field to its bookmark), and only when the
  // editor's own numbering (labeled figures, in order) gives the number Word did; otherwise the reference stays text.
  const targets = new Set([...refs.map(r => r.name), ...internal.map(l => l.name)]), labelOf = {}, unlabeled = [];
  let labeledFigures = 0;
  for (const it of items) {
    if ((it.kind !== 'figure' && it.kind !== 'table') || !it.captioned) continue;
    const cap = it.captioned.cap;
    const pointed = cap.bookmarks.filter(b => targets.has(b));
    if (!pointed.length || cap.number == null) continue;
    const kind = it.kind === 'figure' ? 'fig' : 'tab';
    if (it.kind === 'figure' && cap.number !== labeledFigures + 1) { unlabeled.push(cap.number); continue; }
    if (it.kind === 'figure') labeledFigures++;
    it.label = `${kind}:${cap.number}`;
    for (const b of pointed) labelOf[b] = it.label;
  }
  let refsAsText = 0;
  const innerLinks = s => s.replace(/\u000e(\d+)\u0002([\s\S]*?)\u000f/g, (m, i, inner) => {
    const name = internal[+i].name, words = plain(inner), first = !internal[+i].counted;
    internal[+i].counted = true;
    if (!words) return inner;
    if (headingAt[name]) { if (first) made.anchors++; return `[${inner}](#${headingAt[name]})`; }
    const label = labelOf[name];
    if (label) {
      const said = /^\s*(Figure|Fig\.?|Table)\s*(\d+)\s*$/i.exec(words);
      if (first) made.anchors++;
      if (said && `${/^t/i.test(said[1]) ? 'tab' : 'fig'}:${said[2]}` === label) { if (first) made.references++; return `{ref ${label}}`; }
      return `[${inner}](#${label})`;
    }
    if (first) lost.internalLinks++;
    return inner;
  });
  const resolve = s => innerLinks(s).replace(/\u0001(\d+)\u0002([\s\S]*?)\u0003/g, (m, i, inner) => {
    const r = refs[+i], label = labelOf[r.name];
    if (label) {
      const said = /^\s*(Figure|Fig\.?|Table)\s*(\d+)\s*$/i.exec(r.text);
      if (said && `${/^t/i.test(said[1]) ? 'tab' : 'fig'}:${said[2]}` === label) { made.references++; return `{ref ${label}}`; }
      refsAsText++;
    }
    return inner;
  }).replace(/\u0001\d+\u0002|\u0003/g, '');
  // The table each probable table caption sits by, as it will read, so the caption review can find it again.
  for (const p of probable) if (p.tableItem) { p.table = resolve(p.tableItem.md); delete p.tableItem; }
  const oneLine = s => resolve(s).replace(/\s*\n\s*/g, ' ').replace(/\t/g, ' ').trim();

  const blocks = [];   // { md, item (its index in items, or -1), list }
  items.forEach((it, idx) => {
    if (it.kind === 'text') {
      if (!it.taken) blocks.push({ md: resolve(it.md), item: idx, list: !!it.list, align: it.list ? '' : it.align || '' });
      if (it.sect != null) for (const md of slotBlocks(it.sect)) blocks.push({ md, item: -1 });
      return;
    }
    if (it.kind === 'table') {
      const cap = it.captioned?.cap;
      if (cap) made.titles++;
      blocks.push({ md: cap ? `{table ${[it.label && 'label:' + it.label, 'title:' + tableQuote(oneLine(cap.rest))].filter(Boolean).join(' | ')}}\n${resolve(it.md)}\n{/table}` : resolve(it.md), item: idx });
      return;
    }
    const cap = it.captioned?.cap;
    if (cap) made.captions++;
    // A labeled figure's number is drawn by the editor ("Figure 1."), so it leaves the caption; an unlabeled one keeps
    // its "Figure 1." as written, so nothing is lost.
    const caption = cap && oneLine(it.label ? cap.rest : it.captioned.md);
    blocks.push({ md: `{figure ${/[\s"|{}\\;:]/.test(it.path) ? quoteValue(it.path) : it.path}${it.alt ? ` | alt:${quoteValue(it.alt.replace(/\s+/g, ' '))}` : ''}${caption ? ` | caption:${quoteValue(caption)}` : ''}${it.label ? ` | label:${it.label}` : ''}${it.align ? ` | align:${it.align}` : ''}${it.width ? ` | width:${it.width}` : ''}${it.wrap ? ' | wrap:yes' : ''}}`, item: idx });
  });
  // The first section's headers and footers go at the top (after the title, which a host may take out), unless a
  // section break opens the text (it starts in columns): then just after it, in the section they belong to.
  if (!items.some(it => it.sect === 0)) {
    const lead = titleItems.map(i => blocks.findIndex(b => b.item === i)).filter(b => b >= 0);
    const at0 = lead.length && lead.every((b, k) => b === k) ? lead.length : 0;
    blocks.splice(at0, 0, ...slotBlocks(0).map(md => ({ md, item: -1 })));
  }
  blocks.push(...noteBlocks.map(md => ({ md: resolve(md), item: -1 })));

  // Comments, as threads: each root comment with its replies, in the order their anchors come.
  const threads = [];
  for (const id of Object.keys(commentEls)) if (rootOf[id] === id && !threadIds.has(id)) threadId(id);   // unanchored ones last
  const commentText = c => c.ps.map(p => resolve(flat(inline(p))).trim()).filter(Boolean).join('\n\n');
  for (const [root, tid] of threadIds) {
    const all = Object.keys(commentEls).filter(id => rootOf[id] === root).map(id => commentEls[id]);
    all.sort((a, b) => (a.id === root ? -1 : b.id === root ? 1 : (a.at || '').localeCompare(b.at || '')));
    // Each message's author as the app knows them, where the host's rules say (`commenters`: people.js, attributeComment).
    const msgs = all.map(c => { const a = attributeComment({ by: c.by, text: commentText(c) || '(no words)' }, commenters, people); return { by: a.by, at: stamp(c.at), text: a.text, ...(a.actor && { actor: a.actor }) }; });
    const done = all.some(c => ext[paraOf(c.id)]?.done);
    threads.push({ id: tid, by: msgs[0].by, at: msgs[0].at, text: msgs[0].text, quote: (quotes[root] || '').replace(/\s+/g, ' ').trim(), resolved: done, replies: msgs.slice(1), anchored: !!commentState[root]?.started, messages: msgs });
  }
  if (threadsOn && (threads.length || suggestionThreads.length)) {
    const data = {};
    for (const t of threads) {
      data[t.id] = { messages: t.messages };
      // Word and Google mark a thread done, not who closed it or when: nobody is guessed at (Randal, 26 Dec 2026). The
      // resolver is "Unknown", a system actor, and the time is left empty.
      if (t.resolved) data[t.id].resolved = { ...UNKNOWN_RESOLVER };
    }
    const say = s => (s.kind === 'insert' ? `Suggested inserting “${s.text.trim()}”` : s.kind === 'delete' ? 'Suggested deleting this' : `Suggested replacing this with “${s.text.trim()}”`);
    // Kept: `was` is filled in from the finished Markdown, below.
    for (const { id, s } of suggestionThreads) data[id] = suggestionMode === 'keep' ? { messages: [{ by: s.by, at: stamp(s.at), text: '' }], suggest: { was: '', text: escapeMd(s.text) } }
      : { messages: [{ by: s.by, at: stamp(s.at), text: say(s) }] };
    blocks.push({ md: `{comment threads}\n${formatThreads(data)}\n{comment end}`, item: -1 });
  }

  // Align blocks: each run of consecutive paragraphs with the same side is one, {align center} … {align end}. A run
  // stops at a proposed box's edge, so a block never crosses a box (findAligns refuses one that does).
  const outer = boxGroups.filter(g => !boxGroups.some(o => o !== g && o.first <= g.first && o.last >= g.last && (o.first < g.first || o.last > g.last)));
  const boxOf = idx => outer.findIndex(g => idx >= g.first && idx <= g.last);
  const sameRun = (x, y) => !!x && !!y && x.align && x.align === y.align && boxOf(x.item) === boxOf(y.item);
  blocks.forEach((b, i) => {
    if (!b.align) return;
    if (!sameRun(blocks[i - 1], b)) { b.md = `{align ${b.align}}\n` + b.md; made.aligns++; }
    if (!sameRun(b, blocks[i + 1])) b.md += '\n{align end}';
  });
  // The Markdown, and where each block sits in it: consecutive list items stay one list.
  let markdown = '';
  const at = [];
  blocks.forEach((b, i) => {
    if (i) markdown += b.list && blocks[i - 1].list ? '\n' : '\n\n';
    at.push(markdown.length); markdown += b.md;
  });
  markdown += '\n';
  // Boxes to propose: the exact stretch of Markdown each covers, so the review can find it in the editor's text. One
  // inside another (a one-cell table in a one-cell table) isn't proposed apart from the outer one.
  const boxes = [];
  for (const g of boxGroups) {
    if (boxGroups.some(o => o !== g && o.first <= g.first && o.last >= g.last && (o.first < g.first || o.last > g.last))) continue;
    const bs = blocks.map((b, i) => [b, i]).filter(([b]) => b.item >= g.first && b.item <= g.last);
    if (!bs.length) continue;
    const a = at[bs[0][1]], z = at[bs[bs.length - 1][1]] + bs[bs.length - 1][0].md.length;
    const first = bs[0][0].md, tm = bs.length > 1 && /^\*\*([^*\n]{1,80})\*\*$/.exec(first);
    boxes.push({ text: markdown.slice(a, z), from: g.from, options: g.options, title: tm ? tm[1] : '', titleText: tm ? first : '', width: g.width || '100%' });
  }
  // The title and subtitle, as the first lines of the Markdown, so a host with a title field can take them out.
  const titleBlocks = titleItems.map(i => blocks.findIndex(b => b.item === i));
  const titleBlock = title && titleBlocks[0] === 0 && titleBlocks.every((b, k) => b === k) ? markdown.slice(0, at[titleBlocks.length - 1] + blocks[titleBlocks.length - 1].md.length) : '';

  const notes = [], review = [];
  if (missingNotes) notes.push(`${missingNotes} note${missingNotes === 1 ? "'s" : "s'"} text (not in the file)`);
  if (lost.tables) notes.push(`${lost.tables} table${lost.tables === 1 ? '' : 's'} inside another table`);
  if (lost.centered.length) {
    const c = lost.centered, k = c.filter(x => x.how === 'centered').length, rgt = c.length - k;
    const what = andList([k && `${k} centered`, rgt && `${rgt} right-aligned`].filter(Boolean));
    notes.push(`the alignment of ${what} list item${plural(c.length, '', 's')} (the words came in, left-aligned; an align block can't go inside a list): ${c.slice(0, 8).map(x => `“${x.text}”${rgt && k ? ` (${x.how})` : ''}`).join(', ')}${c.length > 8 ? `, and ${c.length - 8} more` : ''}`);
  }
  if (lost.headerPictures) notes.push(`${lost.headerPictures} picture${plural(lost.headerPictures, '', 's')} in a header or footer (add ${plural(lost.headerPictures, 'it', 'them')} to the header block as an image: ![words](path))`);
  if (evenPages) notes.push('the different header or footer on even pages (the odd pages\' is used on every page)');
  if (firstDiffers && firstPage !== 'blank' && firstPage !== 'no_header') notes.push('a first page with a header or footer of its own (the other pages\' is used)');
  if (paper && !paper.size) notes.push('the paper size (smaller or larger than a page can be here): the page settings keep the site\'s');
  if (lost.nested) notes.push(`${lost.nested} table${plural(lost.nested, '', 's')} inside another table, flattened into ${plural(lost.nested, 'its cell', 'their cells')} as text (each row's cells joined, rows separated by “;”), since Markdown tables can't hold tables`);
  if (lost.images) notes.push(`${lost.images} image${plural(lost.images, '', 's')} set inside text or a table${lost.formats.size ? ` or in a format browsers can't show (${[...lost.formats].join(', ')})` : ''} (add ${plural(lost.images, 'it', 'them')} with Figure)`);
  if (lost.drawings) notes.push(`${lost.drawings} text box${plural(lost.drawings, '', 'es')}, chart${plural(lost.drawings, '', 's')}, or grouped drawing${plural(lost.drawings, '', 's')}`);
  if (lost.frames) notes.push(`the frame${plural(lost.frames, '', 's')} round ${lost.frames} picture${plural(lost.frames, '', 's')} (a table of one cell): the picture${plural(lost.frames, ' is a figure', 's are figures')}, without ${plural(lost.frames, 'it', 'them')}`);
  if (lost.indents) notes.push(`the indent at the start of ${lost.indents} paragraph${plural(lost.indents, '', 's')} (a tab or spaces, which Markdown would read as code)`);
  if (lost.toc) notes.push(`the table of contents (${lost.toc} entr${plural(lost.toc, 'y', 'ies')}): left out, use draft's own`);
  if (lost.internalLinks) notes.push(`${lost.internalLinks} link${plural(lost.internalLinks, '', 's')} to a place in the same document that isn't a heading or a numbered figure or table (kept as text)`);
  if (lost.sizes) notes.push(`the size of ${lost.sizes} picture${plural(lost.sizes, '', 's')} (the file doesn't give its page's width), so ${plural(lost.sizes, 'it comes', 'they come')} in at the site's default size`);
  if (lost.lettered.size) notes.push(`lettered or roman list numbers (${[...lost.lettered].join(', ')}), written as 1, 2, 3`);
  if (lost.cropped.length) {
    const sides = { l: 'left', t: 'top', r: 'right', b: 'bottom' }, pc = v => (Math.round(v * 10) / 10) + '%';
    const said = lost.cropped.slice(0, 8).map(({ name, crop }) => `${name} (${Object.entries(crop).map(([k, v]) => `${pc(v)} off the ${sides[k]}`).join(', ')})`);
    notes.push(`the cropping of ${lost.cropped.length} picture${plural(lost.cropped.length, '', 's')}, so the whole picture came in: ${said.join('; ')}${lost.cropped.length > 8 ? `; and ${lost.cropped.length - 8} more` : ''}`);
  }
  if (labeled.length) notes.push(`equation numbers ${labeled.join(', ')} became labels (eq:${labeled[0]}…); where the text says "Eq. ${labeled[0]}", change it to {ref eq:${labeled[0]}} to keep it in step`);
  if (asText.length) notes.push(`equation${asText.length === 1 ? '' : 's'} ${asText.join(', ')} ${asText.length === 1 ? 'is' : 'are'} typed as text, not as Word math: retype ${asText.length === 1 ? 'it' : 'them'} with Equation`);
  if (lost.unknownMath.size) notes.push(`math the editor doesn't know (${[...lost.unknownMath].join(', ')}) kept as text: check those equations`);
  // What a person should check: captions only guessed at (left as they were), and figures without alt text.
  for (const kind of ['figure', 'table']) {
    const these = probable.filter(p => p.kind === kind);
    if (!these.length) continue;
    const Name = kind === 'figure' ? 'Figure' : 'Table';
    const nums = these.filter(p => p.number != null).map(p => p.number), others = these.length - nums.length;
    const said = andList([nums.length && `${Name}${plural(nums.length, '', 's')} ${andList(nums)}`, others && `${others} other ${kind} caption${plural(others, '', 's')}`].filter(Boolean));
    review.push(`${said} may be ${plural(these.length, `a ${kind}'s caption`, `${kind}s' captions`)}, left as text (${andList([...new Set(these.map(p => p.why.replace(/^it (is |sits )?/, '')))])}): if so, move ${plural(these.length, 'it', 'each')} into ${plural(these.length, 'the', 'its')} ${kind}'s caption with ${Name}`);
  }
  if (unlabeled.length || refsAsText) review.push(`cross-references to ${unlabeled.length ? andList(unlabeled.map(n => 'Figure ' + n)) : 'captions'} were kept as their text${unlabeled.length ? " (the editor would number those figures differently)" : ''}`);
  const noAlt = figures.filter(f => !f.alt).length;
  if (noAlt) review.push(`${noAlt} figure${plural(noAlt, ' has', 's have')} no alt text: describe ${plural(noAlt, 'it', 'them')} with Figure`);
  if (merges.cells) review.push(`${merges.cells} merged cell${plural(merges.cells, '', 's')} in ${merges.tables} table${plural(merges.tables, '', 's')}: Markdown tables can't merge cells, so each merged cell's text is in its first cell and the cells it covered are empty`);
  if (joined.cells) review.push(`${joined.cells} table cell${plural(joined.cells, '', 's')} held several paragraphs or a list, now joined on one line`);
  if (lost.joinedLists) review.push(`${lost.joinedLists} numbered list${plural(lost.joinedLists, '', 's')} restart${plural(lost.joinedLists, 's', '')} straight after another: Markdown runs them together, so put a line of text between them`);
  if (boxes.length) review.push(`${boxes.length} bordered paragraph${plural(boxes.length, '', 's')} or one-cell table${plural(boxes.length, '', 's')} may be ${plural(boxes.length, 'a box', 'boxes')}: confirm each in the review`);
  const styles = [...unknownStyles.values()];
  if (styles.length) review.push(`paragraph style${plural(styles.length, '', 's')} the editor doesn't know (${andList(styles.map(s => `“${s.name}”`))}) came in as ordinary paragraphs`);
  if (suggestions.length) {
    const how = suggestionMode === 'accept' ? 'accepted' : suggestionMode === 'keep' && threadsOn ? 'kept, to accept or reject here' : suggestionMode === 'comments' && threadsOn ? 'kept as comments' : 'left out (the text is as it was before them)';
    review.push(`${suggestions.length} suggested change${plural(suggestions.length, '', 's')} ${how}`);
  }
  if (threads.length && !threadsOn) review.push(`${threads.length} comment${plural(threads.length, '', 's')} (listed in the review, not in the text)`);
  for (const [k, v] of Object.entries(made)) if (v) carried[k] = v;
  if (threadsOn && threads.length) carried.comments = threads.length;
  const comments = threads.map(({ messages, anchored, ...t }) => t);
  if (suggestionMode === 'keep' && suggestionThreads.length && threadsOn) {
    const data = readThreads(markdown);
    for (const s of findSuggestions(markdown)) if (data[s.id] && s.now != null) data[s.id].suggest.was = s.now;
    markdown = writeStore(markdown, data);
  }
  return { markdown, equations, notes, review, carried, media, probable, boxes, comments, suggestions, styles, title, subtitle, titleBlock, page, aligned: lost.centered.slice() };
}
