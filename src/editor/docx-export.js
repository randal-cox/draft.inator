// draft.inator: an article as a Word file (.docx), with a list of what Word can't hold or this doesn't write yet. The
// way back is docx.js (Import a file…), and the two are tested together (test/docx-export.test.js).
//
// The article is read once, by renderArticle (editor.js), as the preview, Print, and the HTML export read it: so the
// numbers, cross-references, citations, notes, and the passages for this reader are the ones the writer sees, and
// comments are out before anything is drawn. This module turns that HTML into Word's parts: real heading styles, lists
// with Word's numbering, footnotes and endnotes, captions Word can count, equations as Word math (mathml.js), sections
// with their pages, headers, and footers.
//
// Nothing is lost silently: whatever is flattened or left out is counted in `lost`, in plain words. Never in the file:
// comments and their threads, a tag's private `comment:`, hidden <!-- notes -->, passages for other readers, and any
// name but the article's own author. Pure: no window and no document, so it runs in Node, a Worker, and the browser.
import { splitFrontMatter } from './frontmatter.js';
import { readFrontMatter } from './yaml.js';
import { asSettings, readDocumentSettings, getPath, lengthMM, documentNames, citationOptions, inTextKind } from './document.js';
import { htmlSections, templateParts, frontMatterValues, joinNames } from './pages.js';
import { pageSetup, turnedSetup, figureMost, runningTitle } from './print.js';
import { hasAccess, findAccess, concealFor, withDocumentValues, AccessError } from './access.js';
import { hasComments, findComments, stripComments, commentLeaks, CommentLeakError } from './comments.js';
import { codeFinder } from './numbering.js';
import { splitTop } from './js-figures.js';
import { BOX_CSS } from './box.js';
import { mathmlToOmml, MathError } from './mathml.js';

/** The file's media type. */
export const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

// What can be lost, in the order it's listed: one of them, and more than one.
const LOST = {
  comments: ['comment, which stays in the article: comments never go in this file', 'comments, which stay in the article: comments never go in this file'],
  'hidden-notes': ['hidden note in the source (<!-- … -->), left out', 'hidden notes in the source (<!-- … -->), left out'],
  passages: ['passage that differs by reader: only this copy’s words are in the file', 'passages that differ by reader: only this copy’s words are in the file'],
  citations: ['citation, as its words: Word won’t know it is a citation', 'citations, as their words: Word won’t know they are citations'],
  'reference-words': ['cross-reference, as its words: its number won’t change by itself', 'cross-references, as their words: their numbers won’t change by themselves'],
  images: ['picture that couldn’t be read: its description is in its place', 'pictures that couldn’t be read: their descriptions are in their place'],
  'image-types': ['picture in a format Word can’t show: its description is in its place', 'pictures in a format Word can’t show: their descriptions are in their place'],
  figures: ['live figure that isn’t drawn here: its description is in its place', 'live figures that aren’t drawn here: their descriptions are in their place'],
  media: ['video, sound, or embedded page, left out', 'videos, sounds, or embedded pages, left out'],
  equations: ['equation that Word math can’t hold: it is written as its source', 'equations that Word math can’t hold: they are written as their source'],
  'equation-colors': ['equation’s colors', 'equations’ colors'],
  wraps: ['figure with text beside it: it is on a line of its own', 'figures with text beside them: each is on a line of its own'],
  boxes: ['box’s look (rounded corners, or text beside it): it is a bordered box as wide as the text', 'boxes’ look (rounded corners, or text beside them): each is a bordered box as wide as the text'],
  'table-styles': ['table’s own style (compact, striped, or plain): it has Word’s lines', 'tables’ own styles (compact, striped, or plain): they have Word’s lines'],
  'merged-cells': ['table cell that covers several rows: only its first row has its words', 'table cells that cover several rows: only their first rows have their words'],
  quotes: ['list inside a quotation: it reads as a list of its own', 'lists inside quotations: they read as lists of their own'],
  checkboxes: ['checkbox, as a sign you can’t tick', 'checkboxes, as signs you can’t tick'],
  'deep-lists': ['list item more than nine levels deep: it is on the ninth', 'list items more than nine levels deep: they are on the ninth'],
  'note-in-note': ['note inside another note: its words are in brackets there', 'notes inside other notes: their words are in brackets there'],
  'note-places': ['note’s place beside the text or after its section', 'notes’ places beside the text or after their section'],
  links: ['link to a place that isn’t in the article: its words stay', 'links to places that aren’t in the article: their words stay'],
  'site-links': ['link to a page of this site: it opens only from the site', 'links to pages of this site: they open only from the site'],
  references: ['cross-reference that points to nothing', 'cross-references that point to nothing'],
  gaps: ['extra space after a line break', 'extra spaces after line breaks'],
  'breaks-in-boxes': ['page, column, or section break inside a box or aligned text', 'page, column, or section breaks inside boxes or aligned text'],
  breaks: ['break of a kind Word doesn’t have', 'breaks of a kind Word doesn’t have'],
  'column-lines': ['line between columns: it is there, in Word’s own look', 'lines between columns: they are there, in Word’s own look'],
  thumbnails: ['small copy of a figure where it was first written: its name is there', 'small copies of figures where they were first written: their names are there'],
  'page-tokens': ['number in a header or footer that Word can’t work out', 'numbers in headers or footers that Word can’t work out'],
  'page-pictures': ['layout of a picture with lines beside it, in a header or footer: they are in one line', 'layouts of a picture with lines beside it, in headers or footers: they are in one line']
};

/** What the file loses, from counts: `[{ kind, what, count, items? }]`, in a settled order. */
function lostList() {
  const counts = new Map();
  return {
    add(kind, item = '', n = 1) {
      const c = counts.get(kind) || { n: 0, items: [] };
      c.n += n;
      if (item && !c.items.includes(item)) c.items.push(item);
      counts.set(kind, c);
    },
    list: () => Object.keys(LOST).filter(k => counts.get(k)?.n).map(kind => {
      const { n, items } = counts.get(kind);
      return { kind, what: LOST[kind][n === 1 ? 0 : 1], count: n, ...(items.length && { items }) };
    })
  };
}

// ---------- The text, before it's drawn ----------
// A tag's private `comment:` taken out, in tags of any word (one nobody here knows is drawn as its text, options and
// all), and in tags inside a tag's values.
function dropPrivate(text, inCode) {
  let out = '', at = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\') { i++; continue; }
    if (text[i] !== '{' || !/[a-z]/i.test(text[i + 1] || '') || inCode(i)) continue;
    const m = /^\{[a-z][\w-]*(?::[\w-]+)?(?=[\s|}])/i.exec(text.slice(i, i + 80));
    if (!m) continue;
    let depth = 0, j = i;
    for (; j < text.length; j++) {
      if (text[j] === '\\') { j++; continue; }
      if (text[j] === '\n' && text[j + 1] === '\n') break;
      if (text[j] === '{') depth++; else if (text[j] === '}' && --depth === 0) break;
    }
    if (depth !== 0 || text[j] !== '}') continue;
    const body = text.slice(i + 1, j);
    if (/\bcomment\s*:/.test(body)) {
      const kept = splitTop(body, ';').map(item => splitTop(item, '|').filter((p, k) => !k || !/^\s*comment\s*:/.test(p)).join('|')).join(';');
      out += text.slice(at, i) + '{' + dropPrivate(kept, () => false) + '}';
      at = j + 1;
    }
    i = j;
  }
  return out + text.slice(at);
}
function dropHidden(text, inCode, lost) {
  return text.replace(/<!--[\s\S]*?(?:-->|$)/g, (m, at) => { if (inCode(at)) return m; lost.add('hidden-notes'); return ''; });
}

/**
 * An article as a Word file.
 * @param {string} text  The article: its Markdown, with or without front matter.
 * @param {object} [options]  renderArticle's options (render, components, works, citations, math, mathMacros, refNames,
 *   boxes, blocks, images, imageURL, figures, access, conditions), and:
 * @param {object} [options.document]  The document's settings; default, the front matter's `document:`.
 * @param {(image: { src?: string, svg?: string, alt: string }) => any} [options.image]  A picture's bytes: a Uint8Array,
 *   an ArrayBuffer, or `{ bytes }` (PNG, JPEG, GIF, or BMP), or a promise of them; null when it can't be read. `src` is
 *   the address the preview would load; `svg` a live figure's drawing, to be made a PNG.
 * @param {string} [options.title]  The title for headers and the file's properties when the article names none.
 * @param {string|string[]} [options.author]  Who `{author}` names in headers when the front matter names no one. Never
 *   put in the file's properties or under the title.
 * @param {{ size?, width?, height?, margin? }} [options.page]  The host's paper, as File → Print takes it.
 * @param {string} [options.locale]  For the paper ("en-US": Letter) and the date.
 * @param {string} [options.lang]  The article's language (default 'en').
 * @param {string} [options.date]  `{date}`; default the front matter's, else today.
 * @param {string|false} [options.runningHead]  What `{title}` says in headers; false for nothing.
 * @param {boolean} [options.pageNumbers]  false: no page numbers.
 * @param {boolean} [options.referencesNumbered]  The reference list with numbers; default by the citation style.
 * @param {'footnotes'|'endnotes'} [options.notes]  Which of Word's notes; default by the document's settings
 *   (`placement.footnotes`: at the foot of each page, or beside the text, footnotes; otherwise endnotes).
 * @param {{ renderArticle: Function, concealFrontMatter: Function }} [options.from]  editor.js's own, from a caller that has
 *   them; otherwise editor.js is loaded.
 * @param {Date} [options.at]  When the file says it was made (default now).
 * @returns {Promise<{ bytes: Uint8Array, lost: Array<{ kind: string, what: string, count: number, items?: string[] }>,
 *   title: string, counts: { images: number, notes: number, equations: number, tables: number } }>}
 *   Throws an AccessError when an access passage can't be read, and a CommentLeakError if a comment would be in it.
 */
export async function articleToDocx(text, options = {}) {
  const original = String(text ?? ''), lost = lostList();
  const { renderArticle, concealFrontMatter } = options.from || await import('./editor.js');
  const conditions = options.conditions?.documentValues === true ? withDocumentValues(options.conditions, splitFrontMatter(original).frontMatter) : options.conditions;
  const accessOn = options.access != null || conditions != null || hasAccess(original);
  const conceal = accessOn ? concealFor(options.access || {}, conditions) : new Set();
  let source = original;
  if (hasComments(source)) { const n = findComments(source).threads.length; if (n) lost.add('comments', '', n); source = stripComments(source); }
  const { frontMatter, body: written } = splitFrontMatter(conceal.size ? concealFrontMatter(source, conceal) : source);
  let body = dropHidden(written, codeFinder(written), lost);
  body = dropPrivate(body, codeFinder(body));
  if (accessOn) { const n = findAccess(body, conditions).items?.length || 0; if (n) lost.add('passages', '', n); }
  let fm = {};
  try { fm = frontMatter ? readFrontMatter(frontMatter).values || {} : {}; } catch { fm = {}; }
  const settings = asSettings(options.document ?? readDocumentSettings(frontMatter).value);

  const r = renderArticle(body, { ...options, conditions, comments: 'strip', accessMarks: false, hoverTitles: false, document: settings, figures: { ...(options.figures || {}), notes: false } });
  if (r.access?.length) throw new AccessError(r.access);

  const str = v => (typeof v === 'string' ? v.trim() : '');
  const noAuthor = conceal.has('authors') || conceal.has('running');
  const names = frontMatterValues(fm, { title: options.title || r.title, locale: options.locale, author: noAuthor ? null : options.author });
  const style = options.citations ? citationOptions(settings, options.citations).citationStyle : '';
  const made = await htmlToDocx(r.html, {
    ...options, settings, lost,
    title: str(fm.title), subtitle: str(fm.subtitle), byline: joinNames(fm.author ?? fm.authors ?? []),
    fallbackTitle: names.title,
    values: { title: runningTitle({ title: names.title, runningHead: options.runningHead }), date: options.date || names.date, author: noAuthor ? '' : names.author },
    referencesNumbered: options.referencesNumbered ?? inTextKind(style) === 'numeric'
  });
  // Every word that went out is checked against the comments once more, as the HTML export's are.
  if (hasComments(original)) {
    const leaks = commentLeaks(made.words, original).filter(l => l.kind === 'message');
    if (leaks.length) throw new CommentLeakError(leaks);
  }
  return { bytes: made.bytes, lost: made.lost, title: made.title, counts: made.counts };
}

// ---------- The HTML, as a tree ----------
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: '\u00a0', ndash: '–', mdash: '—', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
  copy: '©', reg: '®', trade: '™', times: '×', divide: '÷', plusmn: '±', deg: '°', middot: '·', bull: '•', sect: '§', para: '¶', laquo: '«', raquo: '»', frac12: '½', frac14: '¼', frac34: '¾',
  thinsp: '\u2009', ensp: '\u2002', emsp: '\u2003', shy: '\u00ad', zwnj: '\u200c', zwj: '\u200d', larr: '←', rarr: '→', uarr: '↑', darr: '↓', harr: '↔', minus: '−', le: '≤', ge: '≥', ne: '≠', euro: '€', pound: '£', cent: '¢', yen: '¥' };
const decode = s => s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z][a-z0-9]*));/gi, (m, d, h, name) => {
  if (name) return ENTITIES[name] ?? m;
  const c = d ? parseInt(d, 10) : parseInt(h, 16);
  return c > 0 && c <= 0x10ffff && !(c >= 0xd800 && c <= 0xdfff) ? String.fromCodePoint(c) : '\ufffd';
});
const TAG = /<!--[\s\S]*?-->|<(\/?)([a-z][a-z0-9:-]*)((?:[^<>"']|"[^"]*"|'[^']*')*)>/gi;
const ATTR = /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;

/** HTML as a tree of `{ tag, attrs, children }` and `{ text }` nodes: enough for what a Markdown renderer writes. */
function parseHTML(html) {
  const root = { tag: '#root', attrs: {}, children: [] }, stack = [root], s = String(html ?? '');
  const text = t => { if (t) stack.at(-1).children.push({ text: decode(t) }); };
  let at = 0;
  for (const m of s.matchAll(TAG)) {
    text(s.slice(at, m.index));
    at = m.index + m[0].length;
    if (!m[2]) continue;
    const tag = m[2].toLowerCase();
    if (m[1]) {
      const k = stack.findLastIndex(n => n.tag === tag);
      if (k > 0) stack.length = k;
      continue;
    }
    const attrs = {};
    for (const a of m[3].matchAll(ATTR)) if (a[1] !== '/') attrs[a[1].toLowerCase()] = decode(a[2] ?? a[3] ?? a[4] ?? '');
    // End tags HTML lets a writer leave out.
    const top = stack.at(-1).tag;
    if ((tag === 'p' && top === 'p') || (tag === 'li' && top === 'li') || (/^t[dh]$/.test(tag) && /^t[dh]$/.test(top))) stack.pop();
    const n = { tag, attrs, children: [], start: m.index };
    stack.at(-1).children.push(n);
    if (!VOID.has(tag) && !/\/\s*$/.test(m[3])) stack.push(n);
    n.inner = at;
  }
  text(s.slice(at));
  return root;
}
const has = (n, cls) => !!n.attrs && (' ' + (n.attrs.class || '') + ' ').includes(' ' + cls + ' ');
const classMatch = (n, re) => re.exec(n.attrs?.class || '');
const textOf = n => (n.text != null ? n.text : n.children.map(textOf).join(''));
const squash = s => s.replace(/[ \t\n\r\f]+/g, ' ').trim();
function* walk(n) { yield n; for (const c of n.children || []) yield* walk(c); }
const find = (n, test) => { for (const x of walk(n)) if (x.tag && test(x)) return x; return null; };

// ---------- XML and the zip ----------
// Characters XML can't hold at all are left out (none is a word), and half a pair of surrogates becomes "�".
const clean = s => String(s ?? '').toWellFormed().replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');
const esc = s => clean(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = ['w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', 'r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"',
  'm="http://schemas.openxmlformats.org/officeDocument/2006/math"', 'wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"',
  'a="http://schemas.openxmlformats.org/drawingml/2006/main"', 'pic="http://schemas.openxmlformats.org/drawingml/2006/picture"'].map(x => 'xmlns:' + x).join(' ');
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
const CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

/**
 * A zip of `[name, string or bytes]` entries, compressed where the browser (or Node) has CompressionStream. Every entry
 * has the zip format's first date: a file says nothing of when its parts were written.
 * @param {Array<[string, string|Uint8Array]>} files
 * @returns {Promise<Uint8Array>}
 */
export async function zip(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let offset = 0;
  for (const [name, content] of files) {
    const data = typeof content === 'string' ? enc.encode(content) : content, nm = enc.encode(name);
    let body = data, method = 0;
    if (typeof CompressionStream === 'function' && data.length > 64) {
      const small = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
      if (small.length < data.length) { body = small; method = 8; }
    }
    // The fields a local entry and the directory share: version, flags (names are UTF-8), method, time, date, sums.
    const shared = v => { const d = new DataView(new ArrayBuffer(26)); d.setUint16(0, v, true); d.setUint16(2, 0x800, true); d.setUint16(4, method, true); d.setUint16(8, 0x21, true);
      d.setUint32(10, crc32(data), true); d.setUint32(14, body.length, true); d.setUint32(18, data.length, true); d.setUint16(22, nm.length, true); return new Uint8Array(d.buffer); };
    const sig = n => { const d = new DataView(new ArrayBuffer(4)); d.setUint32(0, n, true); return new Uint8Array(d.buffer); };
    const tail = new DataView(new ArrayBuffer(14)); tail.setUint32(10, offset, true);
    parts.push(sig(0x04034b50), shared(20), nm, body);
    central.push(sig(0x02014b50), Uint8Array.of(20, 0), shared(20), new Uint8Array(tail.buffer), nm);
    offset += 30 + nm.length + body.length;
  }
  const size = central.reduce((n, x) => n + x.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)], out = new Uint8Array(all.reduce((n, x) => n + x.length, 0));
  let at = 0;
  for (const x of all) { out.set(x, at); at += x.length; }
  return out;
}

/** What a picture's bytes are, and its size in pixels: `{ ext, type, width, height }`, or null for a format Word can't show. */
export function pictureInfo(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), n = b.length;
  if (n > 24 && v.getUint32(0) === 0x89504e47) return { ext: 'png', type: 'image/png', width: v.getUint32(16), height: v.getUint32(20) };
  if (n > 10 && v.getUint32(0) === 0x47494638) return { ext: 'gif', type: 'image/gif', width: v.getUint16(6, true), height: v.getUint16(8, true) };
  if (n > 26 && v.getUint16(0) === 0x424d) return { ext: 'bmp', type: 'image/bmp', width: v.getInt32(18, true), height: Math.abs(v.getInt32(22, true)) };
  if (n > 4 && v.getUint16(0) === 0xffd8) {
    for (let p = 2; p + 9 < n;) {
      if (b[p] !== 0xff) { p++; continue; }
      const k = b[p + 1];
      if (k >= 0xc0 && k <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(k)) return { ext: 'jpeg', type: 'image/jpeg', width: v.getUint16(p + 7), height: v.getUint16(p + 5) };
      if (k === 0xff) { p++; continue; }
      p += k === 0x01 || (k >= 0xd0 && k <= 0xd9) ? 2 : 2 + v.getUint16(p + 2);
    }
  }
  return null;
}

// ---------- Styles ----------
const FONT = 'Georgia', MONO = 'Courier New';
const HEADING_SIZES = [32, 28, 24, 22, 22, 22];   // in half points
function stylesXML(lang) {
  const fonts = f => `<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:eastAsia="${f}" w:cs="${f}"/>`;
  const style = (type, id, name, { based = type === 'paragraph' ? 'Normal' : type === 'character' ? 'DefaultParagraphFont' : 'TableNormal', next = '', p = '', r = '', more = '', attrs = '' } = {}) =>
    `<w:style w:type="${type}"${attrs} w:styleId="${id}"><w:name w:val="${name}"/>${based ? `<w:basedOn w:val="${based}"/>` : ''}${next ? `<w:next w:val="${next}"/>` : ''}<w:qFormat/>${p ? `<w:pPr>${p}</w:pPr>` : ''}${r ? `<w:rPr>${r}</w:rPr>` : ''}${more}</w:style>`;
  const size = n => `<w:sz w:val="${n}"/><w:szCs w:val="${n}"/>`, space = (b, a, line = '') => `<w:spacing w:before="${b}" w:after="${a}"${line}/>`;
  const edge = k => `<w:${k} w:val="single" w:sz="4" w:space="0" w:color="BFBAB0"/>`;
  return XML + `<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr>${fonts(FONT)}${size(22)}<w:lang w:val="${esc(lang)}"/></w:rPr></w:rPrDefault>`
    + `<w:pPrDefault><w:pPr>${space(0, 160, ' w:line="276" w:lineRule="auto"')}</w:pPr></w:pPrDefault></w:docDefaults>`
    + [style('paragraph', 'Normal', 'Normal', { based: '', attrs: ' w:default="1"' }),
      style('character', 'DefaultParagraphFont', 'Default Paragraph Font', { based: '', attrs: ' w:default="1"' }),
      style('table', 'TableNormal', 'Normal Table', { based: '', attrs: ' w:default="1"', more: '<w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr>' }),
      style('paragraph', 'Title', 'Title', { next: 'Normal', p: '<w:keepNext/>' + space(0, 160, ' w:line="240" w:lineRule="auto"'), r: `<w:b/><w:bCs/>${size(44)}` }),
      style('paragraph', 'Subtitle', 'Subtitle', { next: 'Normal', p: '<w:keepNext/>' + space(0, 160), r: `<w:color w:val="595959"/>${size(28)}` }),
      ...HEADING_SIZES.map((s, i) => style('paragraph', 'Heading' + (i + 1), 'heading ' + (i + 1), { next: 'Normal', p: `<w:keepNext/><w:keepLines/>${space(i < 2 ? 320 : 240, 100, ' w:line="240" w:lineRule="auto"')}<w:outlineLvl w:val="${i}"/>`, r: `<w:b/><w:bCs/>${i > 2 ? '<w:i/><w:iCs/>' : ''}${size(s)}` })),
      style('paragraph', 'Quote', 'Quote', { p: '<w:ind w:left="720" w:right="720"/>', r: '<w:color w:val="404040"/>' }),
      style('paragraph', 'ListParagraph', 'List Paragraph', { p: '<w:ind w:left="720"/><w:contextualSpacing/>' }),
      style('paragraph', 'PlainText', 'Plain Text', { p: `<w:shd w:val="clear" w:color="auto" w:fill="F3F1EC"/>${space(80, 160, ' w:line="240" w:lineRule="auto"')}`, r: fonts(MONO) + '<w:noProof/>' + size(19) }),
      style('paragraph', 'Caption', 'caption', { next: 'Normal', p: space(80, 200, ' w:line="240" w:lineRule="auto"'), r: size(19) }),
      style('paragraph', 'BodyText3', 'Body Text 3', { p: space(80, 200), r: size(18) }),
      style('paragraph', 'Bibliography', 'Bibliography', { p: `${space(0, 100)}<w:ind w:left="480" w:hanging="480"/>` }),
      style('paragraph', 'FootnoteText', 'footnote text', { p: space(0, 60, ' w:line="240" w:lineRule="auto"'), r: size(18) }),
      style('paragraph', 'EndnoteText', 'endnote text', { p: space(0, 60, ' w:line="240" w:lineRule="auto"'), r: size(18) }),
      style('paragraph', 'Header', 'header', { p: space(0, 0, ' w:line="240" w:lineRule="auto"'), r: size(18) }),
      style('paragraph', 'Footer', 'footer', { p: space(0, 0, ' w:line="240" w:lineRule="auto"'), r: size(18) }),
      style('character', 'FootnoteReference', 'footnote reference', { r: '<w:vertAlign w:val="superscript"/>' }),
      style('character', 'EndnoteReference', 'endnote reference', { r: '<w:vertAlign w:val="superscript"/>' }),
      style('character', 'Hyperlink', 'Hyperlink', { r: '<w:color w:val="0563C1"/><w:u w:val="single"/>' }),
      style('character', 'HTMLCode', 'HTML Code', { r: fonts(MONO) + '<w:noProof/>' + size(20) }),
      style('table', 'ArticleTable', 'Article Table', { p: space(40, 40, ' w:line="240" w:lineRule="auto"'), r: size(20), more: `<w:tblPr><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(edge).join('')}</w:tblBorders></w:tblPr><w:tblStylePr w:type="firstRow"><w:rPr><w:b/><w:bCs/></w:rPr><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="F3F1EC"/></w:tcPr></w:tblStylePr>` })
    ].join('') + '</w:styles>';
}

// ---------- Paragraphs and runs ----------
const TWIP = 1440 / 25.4, EMU = 635;   // twips in a millimeter; EMU in a twip
const twips = v => Math.round((lengthMM(v) ?? 0) * TWIP);
// A paragraph's properties, in the order the format wants them.
function pPr(o) {
  const x = [o.style && `<w:pStyle w:val="${o.style}"/>`, o.keepNext && '<w:keepNext/>',
    o.num && `<w:numPr><w:ilvl w:val="${o.num[1]}"/><w:numId w:val="${o.num[0]}"/></w:numPr>`,
    o.rule && '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="8A847A"/></w:pBdr>',
    o.tabs && `<w:tabs>${o.tabs.map(([v, pos]) => `<w:tab w:val="${v}" w:pos="${pos}"/>`).join('')}</w:tabs>`,
    o.exact && `<w:spacing w:before="0" w:after="0" w:line="${o.exact}" w:lineRule="exact"/>`,
    (o.left != null || o.right != null) && `<w:ind${o.left != null ? ` w:left="${o.left}"` : ''}${o.right != null ? ` w:right="${o.right}"` : ''}/>`,
    o.jc && `<w:jc w:val="${o.jc}"/>`, o.sectPr].filter(Boolean).join('');
  return x ? `<w:pPr>${x}</w:pPr>` : '';
}
const FMT = { strong: { b: 1 }, b: { b: 1 }, em: { i: 1 }, i: { i: 1 }, cite: { i: 1 }, dfn: { i: 1 }, var: { i: 1 }, u: { u: 1 }, ins: { u: 1 }, s: { s: 1 }, del: { s: 1 }, strike: { s: 1 },
  sup: { v: 'superscript' }, sub: { v: 'subscript' }, code: { code: 1 }, kbd: { code: 1 }, samp: { code: 1 }, tt: { code: 1 }, mark: { mark: 1 } };
function rPr(f) {
  const x = [f.style ? `<w:rStyle w:val="${f.style}"/>` : f.link ? '<w:rStyle w:val="Hyperlink"/>' : f.code ? '<w:rStyle w:val="HTMLCode"/>' : '',
    f.link && f.code ? `<w:rFonts w:ascii="${MONO}" w:hAnsi="${MONO}"/>` : '', f.b && '<w:b/><w:bCs/>', f.i && '<w:i/><w:iCs/>', f.s && '<w:strike/>', f.mark && '<w:highlight w:val="yellow"/>',
    f.u && '<w:u w:val="single"/>', f.v && `<w:vertAlign w:val="${f.v}"/>`].filter(Boolean).join('');
  return x ? `<w:rPr>${x}</w:rPr>` : '';
}
// Text in a run: tabs and no-break hyphens have elements of their own.
const textRun = (t, f = {}) => `<w:r>${rPr(f)}${clean(t).split(/(\t|\u2011)/).map(x => (x === '\t' ? '<w:tab/>' : x === '\u2011' ? '<w:noBreakHyphen/>' : x && `<w:t xml:space="preserve">${esc(x)}</w:t>`)).join('')}</w:r>`;
const field = (instr, shown, f = {}) => { const r = x => `<w:r>${rPr(f)}${x}</w:r>`; return r('<w:fldChar w:fldCharType="begin"/>') + r(`<w:instrText xml:space="preserve"> ${esc(instr)} </w:instrText>`) + r('<w:fldChar w:fldCharType="separate"/>') + textRun(shown, f) + r('<w:fldChar w:fldCharType="end"/>'); };

const BLOCKS = new Set(['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'blockquote', 'pre', 'table', 'hr', 'figure', 'figcaption', 'aside', 'section', 'article', 'main', 'header', 'footer', 'nav', 'dl', 'dt', 'dd', 'details', 'summary', 'address', 'template']);
const SKIP = new Set(['script', 'style', 'template', 'button', 'noscript', 'title', 'head']);
const SKIP_CLASS = ['citation-note-actions', 'footnote-backref', 'di-jsfig-saved-note', 'di-notes-said', 'di-clear', 'di-break-wrap', 'di-math-message'];
const MEDIA = new Set(['video', 'audio', 'iframe', 'object', 'embed', 'canvas']);
const skipped = n => SKIP.has(n.tag) || SKIP_CLASS.some(c => has(n, c));
// The preview's named colors, as they are on a light page.
const named = (kind, name) => new RegExp(`--di-${kind}-${name}:\\s*#([0-9a-f]{6})`, 'i').exec(BOX_CSS)?.[1];
const hexOf = v => { const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(v || '')); return m ? (m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1]).toUpperCase() : null; };

/**
 * The article's HTML (renderArticle's) as a Word file: what articleToDocx does once the article is drawn.
 * @param {string} html
 * @param {object} [o]  articleToDocx's options, with `settings`, `title`, `subtitle`, and `byline` (put at the top
 *   when given; the title only where the article doesn't open with it), and `values` for the headers' tokens.
 * @returns {Promise<{ bytes: Uint8Array, lost: Array, title: string, counts: object, words: string }>}  `words`: all
 *   the text that went into the file, for a last check.
 */
export async function htmlToDocx(html, o = {}) {
  const lost = o.lost || lostList(), settings = asSettings(o.settings), tree = parseHTML(html), names = documentNames(settings);
  const counts = { images: 0, notes: 0, equations: 0, tables: 0 };
  const setup = pageSetup({ settings, page: o.page, locale: o.locale });
  const sheet = s => { const w = twips(s.width), h = twips(s.height), m = Object.fromEntries(Object.entries(s.margin).map(([k, v]) => [k, twips(v)])); return { w, h, m, text: Math.max(720, w - m.left - m.right) }; };
  const upright = sheet(setup);
  const sections = htmlSections(html, settings.numbering?.section_level || 2);
  const pageOf = i => { const t = sections[i]?.orientation && turnedSetup(setup, sections[i].orientation); return t ? sheet(t) : upright; };

  // The parts of the file, each with its own relationships (a picture or a link in a note belongs to the notes' part).
  const files = [], types = new Map(), media = new Map();
  const part = name => { const rels = []; return { name, rels, rel(type, target, external = false) {
    const k = rels.findIndex(r => r.type === type && r.target === target);
    return 'rId' + (k >= 0 ? k + 1 : rels.push({ type, target, external }));
  } }; };
  const addPart = (p, xml, type) => {
    files.push([`word/${p.name}`, XML + xml]);
    types.set(`/word/${p.name}`, CT + type);
    if (p.rels.length) files.push([`word/_rels/${p.name}.rels`, relsXML(p.rels)]);
  };
  const relsXML = rels => XML + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.map((r, i) => `<Relationship Id="rId${i + 1}" Type="${/^http/.test(r.type) ? r.type : REL + r.type}" Target="${esc(r.target)}"${r.external ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;
  const main = part('document.xml');

  // ---------- Read ahead: pictures, notes, captions, and what links point to ----------
  const pictures = new Map();   // a node, or a header picture's address → { bytes, info } or null
  async function load(key, ask) {
    if (pictures.has(key)) return;
    let given = null;
    try { given = o.image ? await o.image(ask) : null; } catch { given = null; }
    const raw = given?.bytes ?? given;
    const bytes = raw instanceof Uint8Array ? raw : raw instanceof ArrayBuffer ? new Uint8Array(raw) : ArrayBuffer.isView(raw) ? new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength) : null;
    const info = bytes?.length ? pictureInfo(bytes) : null;
    pictures.set(key, info && info.width > 0 && info.height > 0 ? { bytes, info } : bytes?.length ? { bytes: null } : null);
  }
  const svgOf = n => { const s = find(n, x => x.tag === 'svg'); return s ? html.slice(s.start, svgEnd(s)) : null; };
  const svgEnd = s => { let depth = 1; const re = /<(\/?)svg\b[^>]*?(\/?)>/gi; re.lastIndex = s.inner; for (let m; (m = re.exec(html));) { if (m[2]) continue; depth += m[1] ? -1 : 1; if (!depth) return m.index + m[0].length; } return html.length; };
  const notes = new Map();      // a note's id → its <li>
  const captions = new Map();   // a label → { words, name, seq }
  const targets = new Set(), marks = new Map();   // ids that links point to; an id → its bookmark
  const seqs = { Figure: 0, Table: 0 };
  const altOf = n => squash(n.attrs.alt || n.attrs['aria-label'] || '');
  for (const n of walk(tree)) {
    if (!n.tag) continue;
    if (n.tag === 'li' && /^fn/.test(n.attrs.id || '')) notes.set(n.attrs.id, n);
    if (n.tag === 'a' && /^#./.test(n.attrs.href || '')) targets.add(decodeURI_(n.attrs.href.slice(1)));
    if (n.tag === 'img' && n.attrs.src) await load(n.attrs.src, { src: n.attrs.src, alt: altOf(n) });
    if (has(n, 'di-jsfig')) { const svg = svgOf(n); if (svg) await load(n, { svg, alt: altOf(n) || altOf(find(n, x => x.tag === 'svg')) }); }
    if (n.tag === 'figure') {
      const span = find(n, x => has(x, 'di-fig-number')), m = span && /^([\s\S]*?)(\d+)(\D*)$/.exec(squash(span.text ?? textOf(span))), kind = has(n, 'di-table') ? 'Table' : 'Figure';
      if (span) {
        // Word counts captions one by one: a number of another shape ("2.1"), or out of turn, is written as it is.
        const counted = !!m && !/\d/.test(m[1]) && +m[2] === seqs[kind] + 1;
        if (counted) seqs[kind]++;
        n.caption = { kind, counted, lead: m?.[1] ?? '', number: m?.[2] ?? '', tail: m?.[3] ?? '', whole: squash(textOf(span)), name: n.attrs.id ? bookmarkName(n.attrs.id) : '' };
        if (n.attrs.id) captions.set(n.attrs.id, { words: n.caption.lead + n.caption.number, name: n.caption.name, counted });
      }
    }
  }
  function decodeURI_(s) { try { return decodeURIComponent(s); } catch { return s; } }
  function bookmarkName(id) {
    if (!marks.has(id)) marks.set(id, `_di${marks.size + 1}_${id.replace(/[^A-Za-z0-9]+/g, '_').slice(0, 28)}`);
    return marks.get(id);
  }
  // A heading's anchor, as hosts make it and as the import makes it back (docx.js, slugFor).
  const slugs = {}, ids = new Set();
  for (const n of walk(tree)) {
    if (!n.tag) continue;
    if (/^h[1-6]$/.test(n.tag)) {
      const base = squash(textOf(n)).toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-') || 'section', k = slugs[base] = (slugs[base] ?? -1) + 1;
      n.anchors = [k ? `${base}-${k}` : base, n.attrs.id].filter(Boolean);
      n.anchors.forEach(a => ids.add(a));
    } else if (n.attrs.id) ids.add(n.attrs.id);
  }
  let bookmarkId = 0;
  const mark = (name, xml) => { const id = ++bookmarkId; return `<w:bookmarkStart w:id="${id}" w:name="${name}"/>${xml}<w:bookmarkEnd w:id="${id}"/>`; };
  const markAll = (list, xml) => list.filter(id => id && targets.has(id)).reduce((x, id) => mark(bookmarkName(id), x), xml);

  // ---------- Notes ----------
  const asked = settings.placement?.footnotes;
  const foot = o.notes ? o.notes === 'footnotes' : asked === 'page_foot' || asked === 'inline';
  const note = foot ? 'footnote' : 'endnote', notePart = part(note + 's.xml'), noteRefs = new Map(), noteXML = [];
  const noteOf = n => (n.tag === 'a' && /^#fn/.test(n.attrs.href || '') ? notes.get(decodeURI_(n.attrs.href.slice(1))) : null);
  const NOTE_STYLE = foot ? 'FootnoteReference' : 'EndnoteReference';
  function noteReference(li, c) {
    if (c.note) { lost.add('note-in-note'); return { xml: textRun(` [${squash(noteWords(li))}]`) }; }
    const before = noteRefs.get(li);
    // The same note again: Word points back to its first mark.
    if (before) return { xml: field(`NOTEREF ${before.name} \\f \\h`, String(before.n), { v: 'superscript' }) };
    const n = noteRefs.size + 1, me = { n, name: `_diNote${n}` };
    noteRefs.set(li, me); counts.notes++;
    const out = [];
    flow(li.children, { ...ROOT, note: { n, pending: true }, part: notePart, width: upright.text }, out);
    if (!out.length) para([], { ...ROOT, note: { n, pending: true }, part: notePart }, out, {}, true);
    noteXML[n] = `<w:${note} w:id="${n}">${assemble(out, true)}</w:${note}>`;
    return { xml: mark(me.name, `<w:r><w:rPr><w:rStyle w:val="${NOTE_STYLE}"/></w:rPr><w:${note}Reference w:id="${n}"/></w:r>`) };
  }
  const noteWords = n => (n.text != null ? n.text : skipped(n) ? '' : n.children.map(noteWords).join(BLOCKS.has(n.tag) ? ' ' : ''));

  // ---------- Words in a line ----------
  // Pieces in order: { t, f } text, { xml } anything drawn, { mark } a link's start or end. White space is joined as
  // a browser joins it; a no-break space and its like are kept.
  function inline(nodes, c, f = {}) {
    const pieces = [];
    let space = true;   // at the start of a line, or after a space: the next space is dropped
    const put = (xml, glue = false) => { pieces.push({ xml }); space = glue; };
    const text = (t, fmt) => {
      let s = t.replace(/[ \t\n\r\f]+/g, ' ');
      if (space && s[0] === ' ') s = s.slice(1);
      if (!s) return;
      space = s.endsWith(' ');
      const last = pieces.at(-1);
      if (last?.t != null && JSON.stringify(last.f) === JSON.stringify(fmt)) last.t += s; else pieces.push({ t: s, f: fmt });
    };
    const trim = () => { for (let i = pieces.length - 1; i >= 0; i--) { const x = pieces[i]; if (x.mark) continue; if (x.t == null) break; x.t = x.t.replace(c.note ? /[ \u00a0]+$/ : / +$/, ''); if (x.t) break; pieces.splice(i, 1); } };
    const visit = (n, fmt) => {
      if (n.text != null) { text(n.text, fmt); return; }
      if (skipped(n)) return;
      const go = g => n.children.forEach(x => visit(x, g));
      if (MEDIA.has(n.tag)) { lost.add('media'); return; }
      if (n.tag === 'br') { trim(); put(`<w:r>${rPr(fmt)}<w:br/></w:r>`, true); return; }
      if (has(n, 'di-break-gap')) { lost.add('gaps'); return; }
      if (has(n, 'di-space')) { const t = textOf(n); pieces.push({ t, f: fmt }); space = false; return; }
      if (n.tag === 'wbr') { text('\u200b', fmt); return; }
      if (n.tag === 'input') { if (n.attrs.type === 'checkbox') { lost.add('checkboxes'); text(('checked' in n.attrs ? '☑' : '☐') + ' ', fmt); } return; }
      if (n.tag === 'img') { const d = inlinePicture(n, c); if (d) put(d); else { pictureLost(n); text(describe(altOf(n)), fmt); } return; }
      if (n.tag === 'math' || has(n, 'di-math') || has(n, 'di-math-source')) { const m = equation(n); if (m.omml) put(m.omml); else text(m.source, { ...fmt, code: 1 }); return; }
      if (n.tag === 'svg') return;
      if (has(n, 'di-ref-missing')) { lost.add('references'); text(squash(textOf(n)), fmt); return; }
      if (has(n, 'di-thumb')) { lost.add('thumbnails'); text(`[${(n.attrs['aria-label'] || 'Figure').replace(/, at the end$/, '')}]`, fmt); return; }
      const li = noteOf(n) || (n.tag === 'sup' && n.children.filter(x => x.tag || x.text.trim()).length === 1 && n.children.find(x => x.tag) && noteOf(n.children.find(x => x.tag)));
      if (li) { put(noteReference(li, c).xml); return; }
      if (n.tag === 'a') { link(n, fmt, go); return; }
      if (n.tag === 'q') { text('“', fmt); go(fmt); text('”', fmt); return; }
      if (has(n, 'citation-cluster')) lost.add('citations');
      go(FMT[n.tag] ? { ...fmt, ...FMT[n.tag] } : fmt);
    };
    const link = (n, fmt, go) => {
      const href = n.attrs.href || '', words = squash(textOf(n));
      if (has(n, 'cite')) lost.add('citations');
      if (!href || has(n, 'cite') || has(n, 'citation-cite')) { go(fmt); return; }
      const wrap = open => { pieces.push({ mark: open }); go({ ...fmt, link: 1 }); pieces.push({ mark: '</w:hyperlink>' }); };
      if (href[0] === '#') {
        const id = decodeURI_(href.slice(1)), cap = captions.get(id);
        if (has(n, 'di-ref')) {
          // A figure's or a table's name is a field that follows its caption; any other reference is its words.
          if (cap?.counted && cap.words === words) put(field(`REF ${cap.name} \\h`, words, fmt)); else { lost.add('reference-words'); go(fmt); }
        } else if (ids.has(id)) wrap(`<w:hyperlink w:anchor="${bookmarkName(id)}" w:history="1">`);
        else { if (!has(n.children[0] || {}, 'di-thumb')) lost.add('links'); go(fmt); }
        return;
      }
      if (!/^[a-z][a-z0-9+.-]*:/i.test(href)) lost.add('site-links', href);
      else if (!/^(https?|mailto|ftp|tel|doi):/i.test(href)) { lost.add('links'); go(fmt); return; }
      const title = n.attrs.title ? ` w:tooltip="${esc(n.attrs.title.slice(0, 250))}"` : '';
      wrap(`<w:hyperlink r:id="${c.part.rel('hyperlink', href.trim().replace(/[\s<>"{}|\\^`]/g, x => encodeURIComponent(x)), true)}"${title} w:history="1">`);
    };
    nodes.forEach(n => visit(n, f));
    trim();
    return { xml: pieces.map(x => x.xml ?? x.mark ?? textRun(x.t, x.f)).join(''), empty: !pieces.some(x => x.xml || x.t) };
  }

  // ---------- Equations ----------
  function equation(n) {
    counts.equations++;
    const math = find(n, x => x.tag === 'math'), tex = math && find(math, x => x.tag === 'annotation'), display = math?.attrs.display === 'block';
    const source = tex ? (display ? `$$${textOf(tex)}$$` : `$${textOf(tex)}$`) : squash(textOf(n));
    if (!math) { lost.add('equations', source.slice(0, 60)); return { source }; }
    try {
      const omml = mathmlToOmml(math);
      if (find(math, x => x.attrs.mathcolor || x.attrs.mathbackground)) lost.add('equation-colors');
      return { omml };
    } catch (e) {
      if (!(e instanceof MathError)) throw e;
      lost.add('equations', `${source.slice(0, 60)}: ${e.message}`);
      return { source };
    }
  }

  // ---------- Pictures ----------
  let drawingId = 0;
  const describe = alt => `[Picture${alt ? ': ' + alt : ''}]`;
  const pictureLost = n => lost.add(pictures.get(n.attrs?.src) ? 'image-types' : 'images', altOf(n) || (n.attrs?.src || '').split('/').pop().slice(0, 80));
  function drawing(p, { width, height = 0, alt, title = '', side = '' }, to) {
    const { bytes, info } = p;
    if (!media.has(bytes)) { const name = `media/image${media.size + 1}.${info.ext}`; media.set(bytes, name); types.set('.' + info.ext, info.type); }
    const id = ++drawingId, rid = to.rel('image', media.get(bytes)), cx = Math.max(1, Math.round(width * EMU)), cy = Math.max(1, Math.round((height || width * info.height / info.width) * EMU));
    counts.images++;
    const core = `<wp:docPr id="${id}" name="Picture ${id}" descr="${esc(alt)}"${title ? ` title="${esc(title)}"` : ''}/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>`
      + `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${media.get(bytes).slice(6)}"/><pic:cNvPicPr/></pic:nvPicPr>`
      + `<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`;
    const extent = `<wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>`;
    return `<w:r><w:drawing>${side ? `<wp:anchor distT="0" distB="114300" distL="114300" distR="114300" simplePos="0" relativeHeight="${id}" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="0"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:align>${side}</wp:align></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV>${extent}<wp:wrapSquare wrapText="bothSides"/>${core}</wp:anchor>`
      : `<wp:inline distT="0" distB="0" distL="0" distR="0">${extent}${core}</wp:inline>`}</w:drawing></w:r>`;
  }
  // A picture in a line of text: at its own size (96 pixels to the inch), no wider than the column.
  function inlinePicture(n, c) {
    const p = pictures.get(n.attrs.src);
    return p?.bytes ? drawing(p, { width: Math.min(c.width, p.info.width * 15), alt: altOf(n), title: n.attrs.title }, c.part) : '';
  }

  // ---------- Blocks ----------
  const ROOT = { part: main, width: 0 };
  function para(nodes, c, out, props = {}, keep = false, wrap = x => x) {
    const line = inline(nodes, c, props.fmt);
    if (line.empty && !keep && !c.item?.pending) return false;
    return paraXML(wrap(line.xml), c, out, props);
  }
  // Every paragraph is made here, so a list item's number, a note's mark, and the side it's set to go on the right one.
  function paraXML(xml, c, out, { fmt: _, ...props } = {}) {
    const p = { ...props };
    if (c.item) {
      if (c.quoted && !c.item.pending && !p.style) { p.style = 'Quote'; p.left ??= 720 * (c.item.level + 2); }
      if (c.item.pending) { p.num ??= [c.item.num, c.item.level]; c.item.pending = false; } else if (!p.num && p.left == null) p.left = 720 * (c.item.level + 1);
      p.style ??= 'ListParagraph';
    }
    if (c.quote && !p.style) p.style = 'Quote';
    if (c.quote > 1 && p.style === 'Quote') p.left = 720 * c.quote;
    if (c.note) {
      p.style ??= foot ? 'FootnoteText' : 'EndnoteText';
      if (c.note.pending) { xml = `<w:r><w:rPr><w:rStyle w:val="${NOTE_STYLE}"/></w:rPr><w:${note}Ref/></w:r>` + textRun(' ') + xml; c.note.pending = false; }
    }
    if (c.jc) p.jc ??= c.jc;
    out.push({ p, xml });
    return true;
  }
  // A container's children: runs of words become a paragraph, and blocks their own.
  function flow(nodes, c, out) {
    let line = [];
    const flush = () => { if (line.length) { para(line, c, out); line = []; } };
    for (const n of nodes) {
      if (n.tag && skipped(n)) continue;
      if (n.tag && (BLOCKS.has(n.tag) || (n.children.length && !FMT[n.tag] && n.tag !== 'a' && n.tag !== 'math' && n.tag !== 'svg' && n.children.some(x => BLOCKS.has(x.tag))))) { flush(); block(n, c, out); } else line.push(n);
    }
    flush();
  }
  function block(n, { top: atTop, ...c }, out) {
    const t = n.tag;
    if (has(n, 'footnote') || has(n, 'footnotes')) { if (asked === 'inline' || asked === 'section') lost.add('note-places', '', [...walk(n)].filter(x => x.tag === 'li' && notes.has(x.attrs.id)).length); return; }
    if (has(n, 'di-break')) { breakBlock(n, c, out, atTop); return; }
    if (has(n, 'di-break-gap')) {
      const m = classMatch(n, /\bdi-gap-([lpe])(\d+)\b/), pt = m ? { l: m[2] / 4 * 16, p: +m[2], e: m[2] / 4 * 11 }[m[1]] : 11;
      paraXML('', { ...c, item: null }, out, { exact: Math.round(pt * 20) });
      return;
    }
    if (has(n, 'di-equation')) { displayEquation(n, c, out); return; }
    if (has(n, 'di-columns')) { columns(n, c, out); return; }
    if (has(n, 'di-align')) { const s = classMatch(n, /\bdi-align-(left|center|right)\b/)?.[1]; flow(n.children, { ...c, jc: s || c.jc }, out); return; }
    if (has(n, 'di-box')) { box(n, c, out); return; }
    if (has(n, 'endnotes') || has(n, 'citation-endnotes')) { references(n, c, out); return; }
    if (has(n, 'di-missing') || has(n, 'di-jsfig')) { para(pictureNodes(n), c, out); return; }
    if (t === 'figure') { if (has(n, 'di-table')) tableFigure(n, c, out); else figure(n, c, out); return; }
    if (t === 'table') { table(n, c, out); return; }
    if (/^h[1-6]$/.test(t)) {
      const wrap = x => markAll(n.anchors || [], x);
      if (n === opening) { para(n.children, c, out, { style: 'Title' }, false, wrap); byline(out); } else para(n.children, c, out, { style: 'Heading' + t[1] }, false, wrap);
      return;
    }
    if (t === 'ul' || t === 'ol') { list(n, c, out); return; }
    if (t === 'blockquote') { flow(n.children, { ...c, quote: (c.quote || 0) + 1, quoted: !!c.item }, out); return; }
    if (t === 'pre') {
      const lines = textOf(n).replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
      paraXML(lines.map((l, i) => (i ? '<w:r><w:br/></w:r>' : '') + (l ? textRun(l) : '')).join(''), c, out, { style: 'PlainText' });
      return;
    }
    if (t === 'hr') { paraXML('', { ...c, item: null }, out, { rule: true }); return; }
    if (t === 'dt') { para(n.children, c, out, { fmt: { b: 1 }, keepNext: true }); return; }
    if (t === 'dd') { const mine = []; flow(n.children, c, mine); for (const x of mine) if (x.p && x.p.left == null && !x.p.num) x.p.left = 720; out.push(...mine); return; }
    if (n.attrs.id && targets.has(n.attrs.id) && t === 'p') { para(n.children, c, out, {}, false, x => markAll([n.attrs.id], x)); return; }
    flow(n.children, c, out);
  }

  // ---------- Lists ----------
  const abstracts = [];   // each list's levels: 'bullet' or 'decimal', and where it starts
  function list(n, c, out) {
    if (c.item?.pending) paraXML('', c, out);   // an item that opens with a list of its own
    const ordered = n.tag === 'ol', start = Math.max(0, parseInt(n.attrs.start, 10) || (n.attrs.start === '0' ? 0 : 1)), depth = c.item ? c.item.level + 1 : 0, level = Math.min(8, depth);
    if (depth > 8) lost.add('deep-lists', '', n.children.filter(x => x.tag === 'li').length);
    if (c.quote && !c.item) lost.add('quotes');
    const kind = ordered ? 'decimal' : 'bullet';
    // A list inside an item goes on in the same Word list, where it can (so its items can be moved in and out).
    let num = c.item?.num, lv = num && abstracts[num - 1];
    if (!lv || depth > 8 || c.item.nested || start !== 1 || (lv[level] && lv[level].kind !== kind)) { num = abstracts.push([]); lv = abstracts[num - 1]; }
    lv[level] ||= { kind, start };
    if (c.item) c.item.nested = true;
    for (const li of n.children) {
      if (li.tag !== 'li') { if (li.tag) flow([li], c, out); continue; }
      const item = { num, level, pending: true };
      flow(li.children, { ...c, item, quoted: false }, out);
      if (item.pending) paraXML('', { ...c, item }, out);
    }
  }
  const BULLETS = ['•', '◦', '▪'];
  const numberingXML = () => `<w:numbering ${NS}>` + abstracts.map((lv, i) => `<w:abstractNum w:abstractNumId="${i}"><w:multiLevelType w:val="hybridMultilevel"/>${Array.from({ length: 9 }, (_, l) => {
    const k = lv[l]?.kind || (lv.find(Boolean)?.kind ?? 'bullet');
    return `<w:lvl w:ilvl="${l}"><w:start w:val="${lv[l]?.start ?? 1}"/><w:numFmt w:val="${k}"/><w:lvlText w:val="${k === 'bullet' ? BULLETS[l % 3] : `%${l + 1}.`}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (l + 1)}" w:hanging="360"/></w:pPr></w:lvl>`;
  }).join('')}</w:abstractNum>`).join('') + abstracts.map((_, i) => `<w:num w:numId="${i + 1}"><w:abstractNumId w:val="${i}"/></w:num>`).join('') + '</w:numbering>';

  // ---------- Equations on their own line, figures, and captions ----------
  function displayEquation(n, c, out) {
    const m = equation(n), number = squash(textOf(find(n, x => has(x, 'di-eq-number')) || { text: '' }));
    const here = { ...c, item: null, jc: null }, wrap = x => markAll([n.attrs.id], x);
    if (!m.omml) { paraXML(wrap(textRun(m.source, { code: 1 }) + (number ? textRun('\t' + number) : '')), here, out, number ? { tabs: [['right', c.width]] } : {}); return; }
    if (!number) { paraXML(wrap(`<m:oMathPara>${m.omml}</m:oMathPara>`), here, out); return; }
    // The number at the right, named as the article names it, which the import reads as the equation's own ("(Eq. 1)").
    // One it couldn't read ("2.1") is held apart, so it is never taken for part of the equation.
    const word = names.eq(7).replace(/\s*7$/, ''), plain = /^\((\d+)\)$/.exec(number);
    const said = plain && /^(Eq\.?|Equation)$/i.test(word) ? textRun(`(${word} ${plain[1]})`) : `<w:sdt><w:sdtContent>${textRun(number)}</w:sdtContent></w:sdt>`;
    paraXML(wrap(textRun('\t') + m.omml + textRun('\t') + said), here, out, { tabs: [['center', Math.round(c.width / 2)], ['right', c.width]] });
  }
  const pictureNodes = n => {   // what stands for a picture that isn't there
    const alt = altOf(n) || (() => { const i = find(n, x => x.attrs['aria-label'] || x.attrs.alt); return i ? altOf(i) : ''; })() || (has(n, 'di-jsfig') ? squash(textOf(find(n, x => x.tag === 'p' && !has(x, 'di-jsfig-note')) || { text: '' })) : '');
    lost.add(has(n, 'di-jsfig') ? 'figures' : 'images', alt.slice(0, 80));
    return [{ text: describe(alt) }];
  };
  function captionRuns(cap, nodes, c, fig) {
    const rest = nodes.filter(x => !has(x, 'di-fig-number')), line = inline([...rest], c);
    let lead = '';
    if (cap) {
      const name = cap.counted ? textRun(cap.lead) + field(`SEQ ${cap.kind} \\* ARABIC`, cap.number) : textRun(cap.lead + cap.number || cap.whole);
      lead = (cap.name && (targets.has(fig.attrs.id)) ? mark(cap.name, name) : name) + textRun(cap.tail + (line.empty ? '' : ' '));
    }
    return { xml: lead + line.xml, empty: !cap && line.empty };
  }
  const SHARE = { third: 1 / 3, half: 1 / 2, 'two-thirds': 2 / 3, full: 1 };
  function figure(n, c, out) {
    const img = find(n, x => x.tag === 'img'), live = find(n, x => has(x, 'di-jsfig')), cap = n.children.find(x => x.tag === 'figcaption');
    const side = classMatch(n, /\balign-(left|right|center)\b/)?.[1] || '', wraps = has(n, 'wrap') && (side === 'left' || side === 'right');
    const pct = parseFloat(n.attrs['data-di-fig-width']), share = pct > 0 ? Math.min(1, pct / 100) : SHARE[classMatch(n, /\bwidth-([a-z-]+)\b/)?.[1]] || 1;
    const here = { ...c, item: null, quote: 0, jc: side || c.jc }, p = img ? pictures.get(img.attrs.src) : live ? pictures.get(live) : null;
    if (wraps && cap) lost.add('wraps');
    if (p?.bytes) {
      // As wide as its tag says (or the column), and no taller than File → Print lets it be.
      const tallest = figureMost(setup) * TWIP, width = Math.min(c.width * share, tallest * p.info.width / p.info.height);
      const float = wraps && !cap;
      paraXML(drawing(p, { width, alt: img ? altOf(img) : altOf(live) || altOf(find(live, x => x.tag === 'svg')), side: float ? side : '' }, c.part), float ? { ...here, jc: null } : here, out, { keepNext: !!cap && !float });
    } else if (img) { pictureLost(img); para([{ text: describe(altOf(img)) }], here, out, { keepNext: !!cap }); }
    else {
      const gone = live || n.children.find(x => has(x, 'di-missing'));
      if (gone) para(pictureNodes(gone), here, out, { keepNext: !!cap });
      else flow(n.children.filter(x => x !== cap), c, out);
    }
    if (cap) { const line = captionRuns(n.caption, cap.children, here, n); if (!line.empty) paraXML(line.xml, here, out, { style: 'Caption' }); }
  }

  // ---------- Tables and boxes ----------
  function tableFigure(n, c, out) {
    const here = { ...c, item: null, quote: 0 };
    if (classMatch(n, /\bstyle-(compact|striped|plain)\b/)) lost.add('table-styles');
    for (const k of n.children) {
      if (k.tag === 'figcaption') { const line = captionRuns(n.caption, k.children, here, n); if (!line.empty) paraXML(line.xml, here, out, { style: 'Caption', keepNext: true }); }
      else if (has(k, 'di-table-caption')) para(k.children, here, out, { style: 'BodyText3' });
      else if (k.tag || k.text.trim()) flow([k], here, out);
    }
  }
  function table(n, c, out) {
    const own = (x, tag) => x.children.flatMap(k => (k.tag === tag ? [k] : ['thead', 'tbody', 'tfoot'].includes(k.tag) ? own(k, tag) : []));
    const head = n.children.find(k => k.tag === 'thead'), rows = own(n, 'tr').map(r => ({ head: !!head && head.children.includes(r), cells: r.children.filter(x => x.tag === 'td' || x.tag === 'th') })).filter(r => r.cells.length);
    const title = n.children.find(k => k.tag === 'caption');
    if (title) para(title.children, { ...c, item: null }, out, { style: 'Caption', keepNext: true });
    if (!rows.length) return;
    counts.tables++;
    const span = x => Math.max(1, parseInt(x.attrs.colspan, 10) || 1), width = Math.max(...rows.map(r => r.cells.reduce((a, x) => a + span(x), 0)));
    // Columns as wide as their words, within reason: none under half an even share.
    const long = Array(width).fill(6);
    for (const r of rows) { let k = 0; for (const x of r.cells) { const s = span(x); if (s === 1) long[k] = Math.max(long[k], Math.min(60, squash(textOf(x)).length)); k += s; } }
    const all = long.reduce((a, b) => a + b, 0), least = c.width / width / 2, room = c.width - least * width, cols = long.map(l => Math.floor(least + room * l / all));
    const sideOf = x => /^(left|center|right)$/.exec((x.attrs.align || /text-align:\s*(\w+)/.exec(x.attrs.style || '')?.[1] || '').toLowerCase())?.[1];
    const xml = rows.map(r => {
      let k = 0;
      const cells = r.cells.map(x => {
        const s = span(x), w = cols.slice(k, k + s).reduce((a, b) => a + b, 0), inside = [], side = sideOf(x);
        k += s;
        if (parseInt(x.attrs.rowspan, 10) > 1) lost.add('merged-cells');
        flow(x.children, { part: c.part, note: c.note && { n: c.note.n }, width: Math.max(300, w - 216), cell: true, jc: side && side !== 'left' ? side : null }, inside);
        return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${s > 1 ? `<w:gridSpan w:val="${s}"/>` : ''}</w:tcPr>${assemble(inside, true)}</w:tc>`;
      });
      while (k < width) cells.push(`<w:tc><w:tcPr><w:tcW w:w="${cols[k++]}" w:type="dxa"/></w:tcPr><w:p/></w:tc>`);
      return `<w:tr><w:trPr><w:cantSplit/>${r.head ? '<w:tblHeader/>' : ''}</w:trPr>${cells.join('')}</w:tr>`;
    }).join('');
    out.push({ tbl: `<w:tbl><w:tblPr><w:tblStyle w:val="ArticleTable"/><w:tblW w:w="${cols.reduce((a, b) => a + b, 0)}" w:type="dxa"/>${c.jc && c.jc !== 'left' ? `<w:jc w:val="${c.jc}"/>` : ''}<w:tblLook w:val="${rows[0].head ? '0620' : '0600'}" w:firstRow="${rows[0].head ? 1 : 0}" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/></w:tblPr><w:tblGrid>${cols.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${xml}</w:tbl>` });
  }
  // A box is a table of one cell, as writers draw one in Word, and as the import proposes one.
  function box(n, c, out) {
    const look = k => classMatch(n, new RegExp(`\\bdi-box-${k}-([a-z0-9-]+)\\b`))?.[1], inside = [], width = c.width;
    const edge = { thick: 24, medium: 12 }[look('border')] || 6, line = { dashed: 'dashed', dotted: 'dotted', double: 'double' }[look('style')] || 'single';
    const color = hexOf(n.attrs['data-di-box-color']) || named('line', look('color') || '') || 'C9C3B8', fill = hexOf(n.attrs['data-di-box-fill']) || named('fill', look('fill') || '');
    if (look('float') || look('radius') || look('align') || (look('width') && look('width') !== 'full') || look('border') === 'custom' || look('padding')) lost.add('boxes');
    const here = { part: c.part, note: c.note && { n: c.note.n }, width: Math.max(300, width - 288), cell: true };
    for (const k of n.children) {
      if (has(k, 'di-box-title')) para(k.children, here, inside, { fmt: { b: 1 }, keepNext: true }, false, x => markAll([k.attrs.id, n.attrs.id], x)); else flow([k], here, inside);
    }
    const sides = ['top', 'left', 'bottom', 'right'].map(s => `<w:${s} w:val="${line}" w:sz="${edge}" w:space="0" w:color="${color.toUpperCase()}"/>`).join('');
    if (look('border') === 'none') { lost.add('boxes'); }
    out.push({ tbl: `<w:tbl><w:tblPr><w:tblW w:w="${width}" w:type="dxa"/><w:tblBorders>${look('border') === 'none' ? '' : sides}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="100" w:type="dxa"/><w:left w:w="144" w:type="dxa"/><w:bottom w:w="20" w:type="dxa"/><w:right w:w="144" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="${width}"/></w:tblGrid>`
      + `<w:tr><w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill.toUpperCase()}"/>` : ''}</w:tcPr>${assemble(inside, true)}</w:tc></w:tr></w:tbl>` });
  }

  // ---------- The reference list ----------
  function references(n, c, out) {
    const h = n.children.find(x => /^h[1-6]$/.test(x.tag)), ol = find(n, x => x.tag === 'ol' || x.tag === 'ul');
    if (h) para(h.children, c, out, { style: 'Heading' + h.tag[1] }, false, x => markAll(h.anchors || [], x));
    const num = o.referencesNumbered ? abstracts.push([{ kind: 'decimal', start: 1 }]) : 0;
    for (const li of ol?.children || []) if (li.tag === 'li') para(li.children, c, out, { style: 'Bibliography', ...(num && { num: [num, 0] }) });
  }

  // ---------- Breaks and sections ----------
  const done = [];   // finished sections: { blocks, index, type, cols }
  let blocks = [], index = 0, type = 'nextPage', cols = null;
  function endSection() {
    // A break that opens the article only says how its first page is: no empty section before it.
    if (blocks.length || done.length) done.push({ blocks, index, type, cols });
    blocks = []; cols = null;
  }
  function breakBlock(n, c, out, atTop) {
    const kind = classMatch(n, /\bdi-break-(page|column|section)\b/)?.[1];
    if (!kind) { lost.add('breaks'); return; }
    if (c.cell || c.note || (kind === 'section' && !atTop)) { if (kind === 'section') index++; lost.add('breaks-in-boxes'); return; }
    if (kind !== 'section') { paraXML(`<w:r><w:br w:type="${kind}"/></w:r>`, { ...c, jc: null, item: null, quote: 0 }, out); return; }
    endSection();
    index++;
    type = { continuous: 'continuous', odd: 'oddPage', even: 'evenPage' }[classMatch(n, /\bdi-break-start-([a-z-]+)\b/)?.[1]] || 'nextPage';
  }
  function columns(n, c, out) {
    const count = +classMatch(n, /\bdi-columns-(\d)\b/)?.[1] || 1, gap = n.attrs['data-di-column-gap'], at = gap ? Math.round(lengthMM(gap === '0' ? '0mm' : gap) * TWIP) : 567;
    const real = out === blocks && !c.cell;
    if (real) cols = { count, gap: at, line: has(n, 'di-columns-divider') };
    if (n.attrs['data-di-divider-width'] || n.attrs['data-di-divider-style'] || n.attrs['data-di-divider-color']) lost.add('column-lines');
    top(n.children, { ...c, width: real ? Math.max(720, Math.floor((c.width - at * (count - 1)) / count)) : c.width });
  }

  // Paragraphs and tables as XML. Word joins tables that touch, and needs a paragraph after one at the end of a cell.
  const SMALL = '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="120" w:lineRule="exact"/></w:pPr></w:p>';
  function assemble(list, last = false) {
    let out = '', was = true;
    for (const b of list) { if (b.tbl && was && out) out += SMALL; out += b.tbl || `<w:p>${pPr(b.p)}${b.xml}</w:p>`; was = !!b.tbl; }
    return out + (last && was ? SMALL : '') || '<w:p/>';
  }

  // ---------- Headers and footers ----------
  const slotParts = new Map();
  let pagesSaid = false;
  function slotPart(row, i, empty = false) {
    const page = pageOf(i), s = sections[i] || {};
    const from = Math.max(1, getPath(settings, 'page.numbering.from_section') || 1), restart = getPath(settings, 'page.numbering.restart_at_sections') === true, first = getPath(settings, 'page.numbering.start') || 1;
    const numbered = o.pageNumbers !== false && i >= from - 1;
    const p = part('pending'), c = { part: p, width: page.text };
    const fill = template => templateParts(template).map(x => {
      if ('text' in x) return { kind: 'text', text: x.text };
      const t = x.token;
      if (t === 'page') return numbered ? { kind: 'field', text: 'PAGE', shown: String(first) } : null;
      if (t === 'pages') {
        if (!numbered) return null;
        if ((first !== 1 || from !== 1) && !pagesSaid) { pagesSaid = true; lost.add('page-tokens', 'the page count, which counts every page'); }
        return { kind: 'field', text: 'NUMPAGES', shown: '1' };
      }
      if (t === 'section-pages') return o.pageNumbers === false ? null : { kind: 'field', text: 'SECTIONPAGES', shown: '1' };
      if (t === 'section-page') {
        if (o.pageNumbers === false) return null;
        if ((restart && first === 1) || (sections.length === 1 && first === 1)) return { kind: 'field', text: 'PAGE', shown: '1' };
        lost.add('page-tokens', 'a page’s place in its section'); return null;
      }
      if (t === 'heading') {
        // Word's own running head follows one style: the sections' headings.
        const level = [settings.numbering?.section_level || 2, 2, 1, 3].find(l => find(tree, n => n.tag === 'h' + l && n !== opening));
        if (!level) return null;
        if (level > 1 && find(tree, n => n.tag === 'h1' && n !== opening)) lost.add('page-tokens', 'the running heading, which follows one level of heading');
        return { kind: 'field', text: `STYLEREF "Heading ${level}"`, shown: squash(textOf(find(tree, n => n.tag === 'h' + level && n !== opening))) };
      }
      return { kind: 'text', text: t === 'section' ? s.title || '' : o.values?.[t] || '' };
    }).filter(Boolean);
    const pieces = (template, fmt) => fill(template).map(x => (x.kind === 'field' ? field(x.text, x.shown, fmt) : x.text ? textRun(x.text, fmt) : '')).join('');
    const rich = (n, fmt = {}) => {
      if (n.text != null) return pieces(n.text, fmt);
      if (n.tag === 'img') {
        const pic = pictures.get(n.attrs.src);
        if (pic?.bytes) { const h = Math.min(480, page.m.top / 2 || 480); return drawing(pic, { width: Math.min(page.text / 3, h * pic.info.width / pic.info.height), alt: altOf(n) }, p) + textRun(' '); }
        pictureLost(n); return textRun(altOf(n) + ' ', fmt);
      }
      return n.children.map(x => rich(x, { ...fmt, ...(FMT[n.tag] || (has(n, 'di-brand-title') ? { b: 1 } : {})) })).join('');
    };
    const at = ['left', 'center', 'right'].map(col => {
      const path = `${row}.${col}`;
      if (empty) return '';
      if (s.rich?.[path]) { if (/di-brand-icon|di-brand-sub/.test(s.rich[path])) lost.add('page-pictures'); return rich(parseHTML(s.rich[path])); }
      return pieces(String(s.slots?.[path] ?? getPath(settings, 'page.' + path) ?? ''), {});
    });
    const tabs = at[2] || at[1] ? [['center', Math.round(c.width / 2)], ['right', c.width]] : null;
    const xml = at[0] + (at[1] || at[2] ? textRun('\t') + at[1] : '') + (at[2] ? textRun('\t') + at[2] : '');
    const body = `<w:p>${pPr({ style: row === 'header' ? 'Header' : 'Footer', tabs })}${xml}</w:p>`, tag = row === 'header' ? 'hdr' : 'ftr', key = row + '\u0000' + body + p.rels.map(r => r.target);
    if (!slotParts.has(key)) {
      p.name = `${row}${[...slotParts.keys()].filter(k => k.startsWith(row)).length + 1}.xml`;
      addPart(p, `<w:${tag} ${NS}>${body}</w:${tag}>`, row + '+xml');
      slotParts.set(key, { rid: main.rel(row, p.name), empty: !xml });
    }
    return slotParts.get(key);
  }
  function sectPr(sec, k) {
    const i = sec.index, page = pageOf(i);
    const rule = k === 0 ? getPath(settings, 'page.first_page') : sections[i]?.firstPage ?? getPath(settings, 'page.section_first_page');
    const first = (rule === 'no_header' || rule === 'blank') && !(k && sec.type === 'continuous'), refs = [];
    for (const row of ['header', 'footer']) {
      refs.push(`<w:${row}Reference w:type="default" r:id="${slotPart(row, i).rid}"/>`);
      if (first) refs.push(`<w:${row}Reference w:type="first" r:id="${slotPart(row, i, row === 'header' || rule === 'blank').rid}"/>`);
    }
    const start = getPath(settings, 'page.numbering.start') || 1, from = Math.max(1, getPath(settings, 'page.numbering.from_section') || 1), restart = getPath(settings, 'page.numbering.restart_at_sections') === true;
    const startsHere = i >= from - 1 && (k === 0 ? start !== 1 : restart || (from > 1 && (done[k - 1]?.index ?? -1) < from - 1));
    const c = sec.cols, near = v => Math.min(720, Math.round(v / 2));
    return `<w:sectPr>${refs.join('')}<w:type w:val="${sec.type}"/><w:pgSz w:w="${page.w}" w:h="${page.h}"${page.w > page.h ? ' w:orient="landscape"' : ''}/>`
      + `<w:pgMar w:top="${page.m.top}" w:right="${page.m.right}" w:bottom="${page.m.bottom}" w:left="${page.m.left}" w:header="${near(page.m.top)}" w:footer="${near(page.m.bottom)}" w:gutter="0"/>`
      + `${startsHere ? `<w:pgNumType w:start="${start}"/>` : ''}<w:cols${c ? ` w:num="${c.count}"${c.line ? ' w:sep="1"' : ''}` : ''} w:space="${c ? c.gap : 720}"/>${first ? '<w:titlePg/>' : ''}</w:sectPr>`;
  }

  // ---------- The article ----------
  // The title: the article's opening # heading, or the front matter's title above it where they aren't the same.
  const firstBlock = nodes => { for (const n of nodes) { if (n.text != null) { if (n.text.trim()) return n; continue; } if (skipped(n) || has(n, 'di-break') || has(n, 'di-break-gap')) continue; return ['div', 'section', 'article', 'main'].includes(n.tag) && !has(n, 'di-equation') ? firstBlock(n.children) || n : n; } return null; };
  const head = firstBlock(tree.children), opens = head?.tag === 'h1' ? squash(noteWords(head)) : '';
  const opening = opens && (!o.title || o.title === opens) ? head : null;
  function byline(out) {
    const c = { ...ROOT, width: upright.text };
    if (o.subtitle) paraXML(textRun(o.subtitle), c, out, { style: 'Subtitle' });
    if (o.byline) paraXML(textRun(o.byline), c, out, {});
  }
  // The top level, where a section can end: each block goes to the section being written.
  function top(nodes, c) {
    let line = [];
    const flush = () => { if (line.some(x => x.tag || x.text.trim())) { lead(); para(line, c, blocks); } line = []; };
    for (const n of nodes) {
      if (!n.tag || (!BLOCKS.has(n.tag) && !skipped(n))) { line.push(n); continue; }
      flush();
      if (!skipped(n) && !has(n, 'di-break') && !has(n, 'di-columns')) lead();
      if (has(n, 'di-columns')) columns(n, { ...c, width: pageOf(index).text }, blocks); else if (!skipped(n)) block(n, { ...c, top: true, width: cols ? c.width : pageOf(index).text }, blocks);
    }
    flush();
  }
  // The title goes above the first words, and after a break that opens the article (it says how the first page is).
  let led = !!opening;
  function lead() { if (led) return; led = true; if (o.title) paraXML(textRun(o.title), ROOT, blocks, { style: 'Title' }); byline(blocks); }
  top(tree.children, { ...ROOT, width: upright.text });
  lead();
  if (blocks.length || !done.length) done.push({ blocks, index, type, cols });

  // Each section's page goes on its last paragraph; the last section's at the end of the body.
  const body = done.map((sec, k) => {
    const pr = sectPr(sec, k);
    if (k === done.length - 1) return assemble(sec.blocks) + pr;
    const last = sec.blocks.at(-1);
    if (last?.p && !last.p.rule && !/<w:br w:type=/.test(last.xml)) last.p.sectPr = pr; else sec.blocks.push({ p: { sectPr: pr }, xml: '' });
    return assemble(sec.blocks);
  }).join('');

  if (noteXML.length) {
    const sep = (id, kind, x) => `<w:${note} w:type="${kind}" w:id="${id}"><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:${x}/></w:r></w:p></w:${note}>`;
    addPart(notePart, `<w:${note}s ${NS}>${sep(-1, 'separator', 'separator')}${sep(0, 'continuationSeparator', 'continuationSeparator')}${noteXML.join('')}</w:${note}s>`, note + 's+xml');
    main.rel(note + 's', note + 's.xml');
  }
  const side = (name, xml, kind = name) => { addPart(part(name + '.xml'), xml, kind + '+xml'); main.rel(name, name + '.xml'); };
  if (abstracts.length) side('numbering', numberingXML());
  files.push(['word/styles.xml', stylesXML(o.lang || 'en')]); types.set('/word/styles.xml', CT + 'styles+xml'); main.rel('styles', 'styles.xml');
  side('settings', `<w:settings ${NS}><w:characterSpacingControl w:val="doNotCompress"/>${noteXML.length ? `<w:${note}Pr><w:numFmt w:val="decimal"/><w:${note} w:id="-1"/><w:${note} w:id="0"/></w:${note}Pr>` : ''}<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`);
  addPart(main, `<w:document ${NS}><w:body>${body}</w:body></w:document>`, 'document.main+xml');
  for (const [bytes, name] of media) files.push(['word/' + name, bytes]);

  // The file's properties: the article's title and its own author, and when it was made. No one else is named.
  const title = o.title || opens || o.fallbackTitle || '', at = (o.at instanceof Date && !isNaN(o.at) ? o.at : new Date()).toISOString().replace(/\.\d+Z$/, 'Z');
  const core = XML + `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">${title ? `<dc:title>${esc(title)}</dc:title>` : ''}${o.byline ? `<dc:creator>${esc(o.byline)}</dc:creator>` : ''}<dcterms:created xsi:type="dcterms:W3CDTF">${at}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${at}</dcterms:modified></cp:coreProperties>`;
  const typesXML = XML + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>`
    + [...types].map(([k, v]) => (k[0] === '.' ? `<Default Extension="${k.slice(1)}" ContentType="${v}"/>` : '')).join('') + [...types].map(([k, v]) => (k[0] === '/' ? `<Override PartName="${k}" ContentType="${v}"/>` : '')).join('')
    + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>';
  const all = [['[Content_Types].xml', typesXML],
    ['_rels/.rels', relsXML([{ type: 'officeDocument', target: 'word/document.xml' }, { type: 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', target: 'docProps/core.xml' }])],
    ['docProps/core.xml', core], ...files];
  const words = all.filter(([, x]) => typeof x === 'string').map(([, x]) => decode(x.replace(/<\/w:p>/g, ' ').replace(/ (?:descr|title|w:tooltip)="([^"]*)"/g, '> $1 <').replace(/<[^>]*>/g, ''))).join('\n');
  return { bytes: await zip(all), lost: lost.list(), title, counts, words };
}
