// draft.inator: headers, footers, and page numbers (docs/document-settings.md, "Page"). Pure (no window, no document,
// no browser or Node APIs), so the editor's Pages layout (paginate.js), File → Print, and a server's printHTML all fill
// the same six slots the same way:
//
//   upper left    upper center    upper right        page.header.left    page.header.center    page.header.right
//   ...                                              ...
//   lower left    lower center    lower right        page.footer.left    page.footer.center    page.footer.right
//
// Each slot is a short template: text with tokens ({page}, {pages}, {section}, {heading}, {section-page},
// {section-pages}, {title}, {date}, {author}). A token this doesn't know stays as written. Sections are the parts of the text between
// section breaks ({break section}, breaks.js); a section's title is its first heading at the numbering's section level
// (## by default), or else its first heading.
//
// The six document settings are the defaults. A section can set a slot of its own with a block, anywhere in it (before
// its section break, or the end), written as other blocks are (the tag word, the position as its head word, and an
// end line), with the slot's text as ordinary prose between, so it stays editable and spell-checked:
//
//   {header right}
//   Chapter 2: {section}
//   {header end}
//
// It holds from the section's first page to its last; slots a section doesn't set are the document's. A block before
// the first section break sets the first section's. Two blocks for one slot in one section: the first wins, and the
// second is reported. The blocks are never drawn in the text: only in the page margins (Pages layout and print).

// Two ways to put them on paper. paginate.js draws each page itself, so every token, restarts, and odd and even
// starts work in every browser. pageBoxCSS writes CSS @page margin boxes for printHTML (a server's headless Chrome),
// which is what CSS can do in Chromium (Dec 2026): {page} and {pages} as the page counters, from 1; a section's title
// by named pages (which start each section on a new page); and the rest as fixed text. It can't restart or offset the
// page counter, or count pages in a section: customPages(settings) says when a document needs the drawn pages.

import { DEFAULTS, getPath } from './document.js';
import { fenceMarks } from './code.js';

/** What a first page carries: `same` (as every page), `no_header` (the footer stays), or `blank` (nothing). */
export const FIRST_PAGES = Object.freeze(['same', 'no_header', 'blank']);

const isMap = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const cssString = v => '"' + String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/["\\]/g, c => '\\' + c) + '"';

/** The six slots, in reading order: where each lives in the settings, its name, and its CSS @page margin box. */
export const SLOTS = Object.freeze([
  { path: 'header.left', row: 'header', col: 'left', label: 'Upper left', box: 'top-left' },
  { path: 'header.center', row: 'header', col: 'center', label: 'Upper center', box: 'top-center' },
  { path: 'header.right', row: 'header', col: 'right', label: 'Upper right', box: 'top-right' },
  { path: 'footer.left', row: 'footer', col: 'left', label: 'Lower left', box: 'bottom-left' },
  { path: 'footer.center', row: 'footer', col: 'center', label: 'Lower center', box: 'bottom-center' },
  { path: 'footer.right', row: 'footer', col: 'right', label: 'Lower right', box: 'bottom-right' }
].map(Object.freeze));

/** The tokens a slot can hold, in the order the dialog offers them. */
export const TOKENS = Object.freeze([
  { id: 'page', label: 'Page number', hint: 'This page’s number; empty before numbering starts.' },
  { id: 'pages', label: 'Page count', hint: 'The last page’s number, counting without restarts.' },
  { id: 'section', label: 'Section title', hint: 'The first heading of this page’s section.' },
  { id: 'heading', label: 'Heading', hint: 'The first heading that starts on this page, or else the one before it. Sections’ headings (##) and above.' },
  { id: 'section-page', label: 'Page in section', hint: 'This page’s place in its section, from 1.' },
  { id: 'section-pages', label: 'Pages in section', hint: 'How many pages this page’s section has.' },
  { id: 'title', label: 'Title', hint: 'The document’s title.' },
  { id: 'date', label: 'Date', hint: 'The front matter’s date, or else today’s.' },
  { id: 'author', label: 'Author', hint: 'The front matter’s author or authors.' }
].map(Object.freeze));
const KNOWN = new Set(TOKENS.map(t => t.id));
const TOKEN = /\{([a-z][a-z-]*)\}/g;

/**
 * A template as parts: text, and the tokens this knows. A token it doesn't know ("{chapter}") is text.
 * @param {string} template
 * @returns {Array<{ text: string } | { token: string }>}
 */
export function templateParts(template) {
  const t = String(template ?? ''), out = [];
  let at = 0;
  const text = s => { if (!s) return; if (out.length && 'text' in out.at(-1)) out.at(-1).text += s; else out.push({ text: s }); };
  for (const m of t.matchAll(TOKEN)) {
    text(t.slice(at, m.index));
    if (KNOWN.has(m[1])) out.push({ token: m[1] }); else text(m[0]);
    at = m.index + m[0].length;
  }
  text(t.slice(at));
  return out;
}

/** The tokens a template uses. */
export const tokensIn = template => new Set(templateParts(template).filter(p => p.token).map(p => p.token));

/**
 * A template filled in: each token by its value (a missing one is empty), everything else as written.
 * @param {string} template
 * @param {Record<string, string|number|null|undefined>} values  By token: { page: 3, pages: 12, section: 'Methods', … }.
 */
export function fillTemplate(template, values = {}) {
  return templateParts(template).map(p => ('text' in p ? p.text : values[p.token] == null ? '' : String(values[p.token]))).join('');
}

// The page group of the settings, filled in from the defaults (a partial object or nothing works too).
function pageGroup(settings) {
  const p = isMap(settings?.page) ? settings.page : {};
  const get = path => { const v = getPath(p, path); return v === undefined ? getPath(DEFAULTS.page, path) : v; };
  return {
    header: Object.fromEntries(['left', 'center', 'right'].map(c => [c, String(get('header.' + c) ?? '')])),
    footer: Object.fromEntries(['left', 'center', 'right'].map(c => [c, String(get('footer.' + c) ?? '')])),
    first: FIRST_PAGES.includes(get('first_page')) ? get('first_page') : 'no_header',
    start: Number.isInteger(get('numbering.start')) && get('numbering.start') >= 1 ? get('numbering.start') : 1,
    from: Number.isInteger(get('numbering.from_section')) && get('numbering.from_section') >= 1 ? get('numbering.from_section') : 1,
    restart: get('numbering.restart_at_sections') === true,
    sectionFirst: FIRST_PAGES.includes(get('section_first_page')) ? get('section_first_page') : 'same'
  };
}

/**
 * The numbers each page gets, from the sections each page holds.
 * @param {Array<number | number[]>} sectionOf  For each page, in order, its section: the index of the section at its
 *   top (0 for the part before the first section break), or a list, that one first and then any section that begins
 *   further down the page (after a continuous section break). A page that only makes the next section start on an odd
 *   or even page belongs to the section before.
 * @param {object} [settings]  The document's settings (page.numbering: start, from_section, restart_at_sections).
 * @returns {Array<{ page: number|null, pages: number|null, section: number, sectionPage: number, sectionPages: number,
 *   sectionStart: boolean }>}
 *   `sectionStart` is true on the first page whose top is in a section other than the page before's (a section's first
 *   page, for page.section_first_page and a break's first_page:; never the document's first page). `section` is the section at the page's top: a section that begins part way down a page (continuous) takes over
 *   from the next page that begins within it, as in Word, so its headers, footers, and restarted numbers start there.
 *   `page` is null on pages before numbering starts (the first page that begins in the section from_section names);
 *   `pages` is the last page's number counted without restarts (start − 1 + the pages from where numbering starts),
 *   null when nothing is numbered. `sectionPages` counts every page holding any of the section, and `sectionPage` is
 *   this page's place among them, from 1 (so a continuous section's first, shared page is its page 1).
 */
export function pageNumbers(sectionOf, settings) {
  const g = pageGroup(settings), n = sectionOf.length;
  const lists = sectionOf.map(x => (Array.isArray(x) ? [...new Set(x)] : [x]));
  const top = lists.map(l => l[0]);
  const first = top.findIndex(s => s >= g.from - 1);
  const pages = first < 0 ? null : g.start - 1 + (n - first);
  const inSection = new Map();
  for (const l of lists) for (const s of l) inSection.set(s, (inSection.get(s) || 0) + 1);
  const out = [], seen = new Map();
  let num = null;
  for (let i = 0; i < n; i++) {
    for (const s of lists[i]) seen.set(s, (seen.get(s) || 0) + 1);
    const s = top[i];
    if (first < 0 || i < first) num = null;
    else if (i === first || (g.restart && s !== top[i - 1])) num = g.start;
    else num += 1;
    out.push({ page: num, pages, section: s, sectionPage: seen.get(s), sectionPages: inSection.get(s), sectionStart: i > 0 && s !== top[i - 1] });
  }
  return out;
}

/**
 * Each section's slots as they hold: the slots its own blocks set, over the ones the section before held (and so on
 * back), over nothing (the document's settings). A section with no block for a slot inherits it from the last section
 * that set it, not straight from the document's. The same for the slots' laid-out HTML (`ownRich`: a block with an
 * image or formatting, slotMarkup) and for what the section's first page carries (`ownFirstPage`, from its section
 * break's first_page:).
 * @param {Array<{ slots?: Record<string, string>, own?: Record<string, string>, ownRich?: Record<string, string>,
 *   ownFirstPage?: string }>} sections  In order, each with the slots its own blocks set.
 * @returns {Array<object>}  The same sections, each with `own` (its own blocks'), `slots` (as they hold), `rich` (the
 *   laid-out HTML of the slots that have it, as they hold), and `firstPage` (as it holds; undefined for the document's).
 */
export function inheritSlots(sections) {
  let held = {}, heldRich = {}, heldFirst;
  return sections.map(x => {
    const own = { ...(x?.own || x?.slots || {}) }, ownRich = { ...(x?.ownRich || {}) };
    held = { ...held, ...own };
    heldRich = { ...heldRich };
    for (const path of Object.keys(own)) { if (path in ownRich) heldRich[path] = ownRich[path]; else delete heldRich[path]; }
    if (FIRST_PAGES.includes(x?.ownFirstPage)) heldFirst = x.ownFirstPage;
    return { ...x, own, slots: { ...held }, rich: { ...heldRich }, firstPage: heldFirst };
  });
}

/**
 * What {heading} says on each page, as a dictionary's or Word's running heads do (STYLEREF): the first heading that
 * starts on the page, or else the last one before it; '' before any.
 * @param {string[][]} starts  For each page, in order, the headings that start on it, at the levels that count.
 * @returns {string[]}
 */
export function runningHeadings(starts) {
  let held = '';
  return starts.map(list => { const first = list[0] ?? held; held = list.at(-1) ?? held; return first; });
}

/**
 * Which way each section's pages lie, in order: 'portrait', 'landscape', or null for the document's own way. A section
 * keeps to its own section break's orientation:; one that begins on the page before (start:continuous) keeps that page's.
 * @param {Array<{ continuous?: boolean, ownOrientation?: string }>} sections
 * @returns {Array<string|null>}
 */
export function sectionOrientations(sections) {
  let held = null;
  return sections.map(s => (held = s?.continuous ? held : ['portrait', 'landscape'].includes(s?.ownOrientation) ? s.ownOrientation : null));
}

/**
 * The token values for one page.
 * @param {{ page: number|null, pages: number|null, section: number, sectionPage: number, sectionPages: number }} n
 *   That page's numbers (pageNumbers), with `heading` where the pages are drawn (runningHeadings).
 * @param {{ title?: string, date?: string, author?: string, sections?: Array<{ title: string }> }} [ctx]
 */
export function pageValues(n, ctx = {}) {
  return { page: n.page, pages: n.pages, section: ctx.sections?.[n.section]?.title || '', heading: n.heading || '', 'section-page': n.sectionPage,
    'section-pages': n.sectionPages, title: ctx.title || '', date: ctx.date || '', author: ctx.author || '' };
}

/**
 * What each of a page's six slots says.
 * @param {number} index  The page's place, from 0.
 * @param {object} numbers  Its numbers (pageNumbers).
 * @param {object} ctx  As pageValues.
 * @param {object} [settings]  The document's settings.
 * @param {{ blank?: boolean }} [o]  blank: a page left empty so a section starts on an odd or even page (nothing on it).
 * @returns {{ header: { left: string, center: string, right: string }, footer: { left: string, center: string, right: string } }}
 */
export function slotTexts(index, numbers, ctx, settings, { blank = false } = {}) {
  const g = pageGroup(settings), values = pageValues(numbers, ctx), own = ctx?.sections?.[numbers.section]?.slots || {};
  const off = slotsOff(index, numbers, ctx, settings, { blank });
  const row = name => Object.fromEntries(['left', 'center', 'right'].map(c => [c, off[name] ? '' : fillTemplate(own[`${name}.${c}`] ?? g[name][c], values).trim()]));
  return { header: row('header'), footer: row('footer') };
}

/**
 * Whether a page's header and footer are left off: on a page left blank; on the document's first page by
 * page.first_page; and on a section's first page (numbers.sectionStart) by its section break's first_page: (as it
 * holds: a section without one has the section before's, inheritSlots), else page.section_first_page.
 * @returns {{ header: boolean, footer: boolean, rule: string|null }}  `rule` is the first-page rule that applied.
 */
export function slotsOff(index, numbers, ctx, settings, { blank = false } = {}) {
  const g = pageGroup(settings);
  const rule = index === 0 ? g.first : numbers?.sectionStart ? (ctx?.sections?.[numbers.section]?.firstPage ?? g.sectionFirst) : null;
  return { header: blank || rule === 'blank' || rule === 'no_header', footer: blank || rule === 'blank', rule };
}

/**
 * Whether the document's headers, footers, or page numbering are its own (differ from the built-in: the title at the
 * upper right from the second page, and the page number at the foot), or a section sets slots of its own. The editor's
 * File → Print prints the drawn pages (paginate.js) then, so every browser prints them alike and restarts work;
 * otherwise it prints with CSS, as before.
 * @param {object} settings
 * @param {Array<{ slots?: object }>} [sections]  The sections (htmlSections, or the breaks' `slots`).
 */
export function customPages(settings, sections = []) {
  const g = pageGroup(settings), d = pageGroup(DEFAULTS);
  return sections.some(x => x && (Object.keys(x.own || x.slots || {}).length || (x.ownFirstPage && x.ownFirstPage !== 'same'))) ||
    g.sectionFirst !== d.sectionFirst ||
    ['header', 'footer'].some(r => ['left', 'center', 'right'].some(c => g[r][c] !== d[r][c])) ||
    g.first !== d.first || g.start !== d.start || g.from !== d.from || g.restart !== d.restart;
}

/** A date for {date}: an ISO date (2026-11-21) as a long date in the locale ("21 November 2026"), else as written; today's when none. */
export function formatDate(value, locale = 'en-GB', today = new Date()) {
  const v = value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? '').trim();
  const long = d => { try { return new Intl.DateTimeFormat(locale || 'en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(d); } catch { return d.toISOString().slice(0, 10); } };
  if (!v) return long(new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())));
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/.exec(v);
  return m ? long(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))) : v;
}

/** Names as a list: "A", "A & B", "A, B, & C" (Oxford comma before the ampersand). */
export function joinNames(list) {
  const a = (Array.isArray(list) ? list : [list]).map(x => (isMap(x) ? x.name || x.title || '' : String(x ?? ''))).map(s => s.trim()).filter(Boolean);
  return a.length < 3 ? a.join(' & ') : a.slice(0, -1).join(', ') + ', & ' + a.at(-1);
}

/**
 * {title}, {date}, and {author} from a page's front matter values (yaml.js's readFrontMatter `values`): `title`;
 * `date`; `author`, else `authors` (a name or a list). The title falls back to the one given (the first heading);
 * the author to `author` given (a name or a list: the host's context, mountEditor's `context.author`), only when the
 * front matter names no one. Nothing is written back.
 * @param {object} [values]
 * @param {{ title?: string, locale?: string, today?: Date, author?: string | string[] }} [o]
 */
export function frontMatterValues(values = {}, { title = '', locale, today, author = null } = {}) {
  const v = isMap(values) ? values : {};
  const t = typeof v.title === 'string' && v.title.trim() ? v.title.trim() : String(title || '').trim();
  const own = joinNames(v.author ?? v.authors ?? []);
  return { title: t, date: formatDate(v.date, locale, today), author: own || joinNames(author ?? []) };
}

const decode = s => s.replace(/&(amp|lt|gt|quot|#39|#34|nbsp);/g, (m, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#34': '"', nbsp: ' ' }[e]));
const plain = html => decode(String(html).replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();

/** A header or footer block's lines: `{header right}` (left, center, or right) and `{header end}`. */
export const SLOT_OPEN = /^ {0,3}\{(header|footer)[ \t]+(left|center|right)[ \t]*\}[ \t]*$/;
// A line shaped like one, with a place that isn't one (`{header middle}`): reported, never guessed.
const SLOT_ODD = /^ {0,3}\{(header|footer)[ \t]+([^\s{}|]+)[ \t]*\}[ \t]*$/;
export const SLOT_CLOSE = /^ {0,3}\{(header|footer)[ \t]+end[ \t]*\}[ \t]*$/;
const SECTION_BREAK = /^ {0,3}\{break[ \t]+section\b[^\n]*\}[ \t]*$/;

/**
 * The header and footer blocks in a text, outside fenced code, each with its section, and the problems.
 * @param {string} text
 * @returns {{ blocks: Array<{ row: string, col: string, path: string, start: number, end: number,
 *   open: { start: number, end: number }, close: { start: number, end: number }, inner: { start: number, end: number },
 *   text: string, section: number, used: boolean }>, sections: Array<Record<string, string>>,
 *   own: Array<Record<string, string>>, problems: Array<{ start: number, end: number, message: string }> }}
 *   `text` is the lines between, joined by spaces (`lines`, each trimmed, the empty ones left out); `used` is false for a second block of one slot in one section (the
 *   first wins); `own[i]` the slots section i's blocks set ({ 'header.right': 'Chapter 2' }), and `sections[i]` the
 *   ones that hold in it (its own over the section before's: inheritSlots).
 */
export function findSlotBlocks(text) {
  const lines = String(text ?? '').split('\n'), blocks = [], problems = [], sections = [{}];
  const fenced = fenceMarks(lines);
  let at = 0, section = 0, open = null, odd = null;
  for (const [i, line] of lines.entries()) {
    const start = at, end = at + line.length;
    at = end + 1;
    if (fenced[i] || !line.includes('{')) continue;
    if (!open && SECTION_BREAK.test(line)) { section++; sections[section] = {}; continue; }
    const o = SLOT_OPEN.exec(line), c = SLOT_CLOSE.exec(line), x = !o && !c && !open && SLOT_ODD.exec(line);
    if (x) { problems.push({ start, end, message: `“${x[2]}” isn't a place for a ${x[1]} (left, center, or right). Kept as text.` }); odd = x[1]; continue; }
    if (c && !open && odd === c[1]) { odd = null; continue; }
    if (o) {
      if (open) { problems.push({ start, end, message: `A ${o[1]} block can't go inside another: close the first ({${open.row} end}) before this one. Kept as text.` }); continue; }
      open = { row: o[1], col: o[2], start, end };
    } else if (c) {
      if (!open || open.row !== c[1]) { problems.push({ start, end, message: `{${c[1]} end} with no {${c[1]} …} line before it. Kept as text.` }); continue; }
      const path = `${open.row}.${open.col}`;
      const body = String(text).slice(Math.min(open.end + 1, start), start).split('\n').map(l => l.trim()).filter(Boolean).join(' ');
      const used = !(path in sections[section]);
      if (used) sections[section][path] = body;
      else problems.push({ start: open.start, end, message: `This section already has a ${open.row} block for the ${open.col}: the first one is used, and this one is ignored.` });
      const lines = String(text).slice(Math.min(open.end + 1, start), start).split('\n').map(l => l.trim()).filter(Boolean);
      blocks.push({ row: open.row, col: open.col, path, start: open.start, end, open: { start: open.start, end: open.end }, close: { start, end },
        inner: { start: Math.min(open.end + 1, start), end: start }, text: body, lines, section, used });
      open = null;
    }
  }
  if (open) problems.push({ start: open.start, end: open.end, message: `This ${open.row} block is never closed: add {${open.row} end} on a line of its own after its text. Until then it is shown as text.` });
  return { blocks, sections: inheritSlots(sections.map(own => ({ own }))).map(x => x.slots), own: sections, problems };
}

const escHTML = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const IMAGE = /!\[([^\]\n]*)\]\(\s*<?([^\s<>()]+)>?(?:\s+"[^"\n]*")?\s*\)/g;
const LEADING_IMAGE = new RegExp('^' + IMAGE.source);
// A slot image's address: by default a path on the site or an http(s) address; no other scheme (javascript:, data:).
const safeImage = p => (/^(?:https?:\/\/|\/|\.{0,2}\/|[\w-][\w.~%-]*(?:\/|$|\.))/i.test(p) && !/^[a-z][a-z0-9+.-]*:(?!\/\/)/i.test(p) ? p : null);

// One line's inline Markdown: **strong** and *emphasis*, and images (small, inline, a line high). Everything else text.
function inlineMarkup(line, imageURL) {
  let out = '', at = 0;
  const text = t => escHTML(t).replace(/\*\*(?=\S)([^*]*?\S)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*\w])\*(?=[^\s*])([^*]*?[^\s*])\*(?![*\w])/g, '$1<em>$2</em>');
  for (const m of line.matchAll(IMAGE)) {
    out += text(line.slice(at, m.index));
    const url = imageURL(m[2]);
    out += url ? `<img class="di-slot-img" src="${escHTML(url)}" alt="${escHTML(m[1])}">` : escHTML(m[1]);
    at = m.index + m[0].length;
  }
  return out + text(line.slice(at));
}

/**
 * A header or footer block's lines laid out: plain text as it was (the lines joined by spaces), with **strong** and
 * *emphasis* drawn; and a block whose first line starts with an image (`![Example Press](mark.svg)`) as a brand: the
 * image on the left, vertically centered, as tall as the text beside it, and the other lines stacked beside it, the
 * first as a title in large type and the rest as small lines under it (the icon, title, and subtitle of a masthead).
 *
 *   {header left}
 *   ![Example Press](example-press-mark.svg)
 *   **Example Press**
 *   Notes from the river towns
 *   {header end}
 *
 * The image is an <img> (the page's img-src rules apply; an SVG prints as vector). Tokens stay as written, for the
 * page to fill in.
 * @param {string[]} lines  The block's lines (findSlotBlocks's `lines`).
 * @param {{ imageURL?: (path: string) => string|null }} [o]  Where an image loads from (the editor's imageURL); null
 *   leaves it out, its alt text in its place. By default site paths and http(s) addresses, nothing else.
 * @returns {{ html: string, text: string, rich: boolean, brand: boolean }}  `text` is what it says, as plain text
 *   (images left out, formatting marks taken away); `rich` whether `html` has any markup.
 */
export function slotMarkup(lines, { imageURL = safeImage } = {}) {
  const ls = (Array.isArray(lines) ? lines : [lines]).map(l => String(l ?? '').trim()).filter(Boolean);
  const url = p => { try { return imageURL(p) || null; } catch { return null; } };
  const plainLine = l => l.replace(IMAGE, '').replace(/\*\*(?=\S)([^*]*?\S)\*\*/g, '$1').replace(/(^|[^*\w])\*(?=[^\s*])([^*]*?[^\s*])\*(?![*\w])/g, '$1$2').replace(/\s+/g, ' ').trim();
  const lead = ls.length ? LEADING_IMAGE.exec(ls[0]) : null;
  if (lead) {
    const rest = [ls[0].slice(lead[0].length).trim(), ...ls.slice(1)].filter(Boolean);
    const src = url(lead[2]);
    const icon = src ? `<img class="di-brand-icon" src="${escHTML(src)}" alt="${escHTML(lead[1])}">` : '';
    const n = Math.min(rest.length, 4);
    const body = rest.map((l, i) => `<span class="${i ? 'di-brand-sub' : 'di-brand-title'}">${inlineMarkup(l, url)}</span>`).join(' ');
    return { html: `<span class="di-brand di-brand-lines-${n}">${icon}${n ? `<span class="di-brand-text">${body}</span>` : ''}</span>`,
      text: rest.map(plainLine).filter(Boolean).join(' ') || lead[1].trim(), rich: true, brand: true };
  }
  const joined = ls.join(' '), html = inlineMarkup(joined, url);
  return { html, text: plainLine(joined), rich: html !== escHTML(joined), brand: false };
}

/**
 * The HTML a header or footer block leaves in the article: a <template>, never drawn, read by paginate.js and print.
 * Its content is the block's text, escaped, or, when it has an image or formatting, slotMarkup's HTML.
 * @param {{ path: string, text: string, lines?: string[], used?: boolean }} b  A block (findSlotBlocks).
 * @param {{ imageURL?: (path: string) => string|null }} [o]  As slotMarkup.
 */
export function slotHTML(b, o = {}) {
  const m = slotMarkup(b.lines || [b.text], o);
  return `<template class="di-slot" data-di-slot="${b.path}"${b.used ? '' : ' data-di-unused=""'}>${m.rich ? m.html : escHTML(b.text)}</template>`;
}
const SLOT_TEMPLATE = /<template class="di-slot" data-di-slot="((?:header|footer)\.(?:left|center|right))"( data-di-unused="")?>([\s\S]*?)<\/template>/g;

/** The marker a section break leaves in paper HTML (print.js's paperArticle, or breaks.js's breakHTML). */
const SECTION_MARK = /<div class="di-break di-break-section[^"]*"[^>]*>(?:<span>[^<]*<\/span>)?<\/div>/g;

/**
 * The sections of an article's HTML, as text: each part up to and including its section break's marker, its title
 * (the first heading at `level`, else the first heading), the slots its own header and footer blocks set (`own`), and
 * the slots that hold in it (`slots`: its own over the section before's, inheritSlots), with `ownRich` and `rich` for
 * slots laid out as HTML (slotMarkup), and `ownFirstPage` and `firstPage` from section breaks' first_page:,
 * and `orientation` where a section's pages have their own (sectionOrientations).
 * @param {string} html
 * @param {number} [level=2]
 * @returns {Array<{ html: string, title: string, own: Record<string, string>, slots: Record<string, string> }>}
 */
export function htmlSections(html, level = 2) {
  const s = String(html ?? ''), parts = [], firsts = [undefined], turns = [{}];
  let at = 0;
  for (const m of s.matchAll(SECTION_MARK)) {
    parts.push(s.slice(at, m.index + m[0].length)); at = m.index + m[0].length;
    turns.push({ continuous: /\bdi-break-start-continuous\b/.test(m[0]), ownOrientation: / data-di-orientation="([a-z]+)"/.exec(m[0])?.[1] });
    firsts.push(/ data-di-first-page="([a-z_]+)"/.exec(m[0])?.[1]);
  }
  parts.push(s.slice(at));
  const lie = sectionOrientations(turns);
  return inheritSlots(parts.map((part, i) => {
    const heads = [...part.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/g)];
    const h = heads.find(x => +x[1] === level) || heads[0];
    const own = {};
    const ownRich = {};
    for (const m of part.matchAll(SLOT_TEMPLATE)) if (!m[2] && !(m[1] in own)) {
      if (/</.test(m[3])) { own[m[1]] = plain(m[3].replace(/<\/span>\s*<span/g, '</span> <span')); ownRich[m[1]] = m[3]; } else own[m[1]] = decode(m[3]);
    }
    return { html: part, title: h ? plain(h[2]) : '', own, ownRich, ...(firsts[i] && { ownFirstPage: firsts[i] }), ...(lie[i] && { orientation: lie[i] }) };
  }));
}

/**
 * The CSS @page rules for the six slots (for printHTML: CSS paged media, Chromium 131 and later; Firefox and Safari
 * print the browser's own header and footer instead). {page} and {pages} are the page counters, from 1; {title},
 * {date}, and {author} are fixed text; {section} is the first section's title, and with `named` each later section's
 * (and the slots a section sets itself) by a named page (`di-section-N`, which the article's sections must carry:
 * printHTML wraps them); {section-page} and
 * {section-pages} are the page counters when there is one section, and empty when there are more; {heading} is empty (CSS in Chromium can't
 * follow headings: the drawn pages can). A slot that comes
 * out empty is left out.
 * @param {object} settings  The document's settings.
 * @param {object} o
 * @param {{ width: string, height: string, margin: { top, right, bottom, left } }} o.setup  pageSetup's result.
 * @param {string} [o.title]  The running title ({title}).
 * @param {string} [o.date]
 * @param {string} [o.author]
 * @param {Array<{ title: string }>} [o.sections]  The article's sections (htmlSections); default one, untitled.
 * @param {boolean} [o.named]  Give each section after the first its own named page.
 * @param {boolean} [o.pageNumbers=true]  false: {page}, {pages}, {section-page}, and {section-pages} are empty.
 * @param {string} [o.face]  The font family for the slots.
 */
export function pageBoxCSS(settings, { setup, title = '', date = '', author = '', sections = [{ title: '' }], named = false, pageNumbers = true, face = 'serif' } = {}) {
  const g = pageGroup(settings), many = sections.length > 1;
  const style = { header: `vertical-align: bottom; padding-bottom: 5mm; font: italic 8.5pt/1 ${face}; color: #333;`,
    footer: `vertical-align: top; padding-top: 6mm; font: 9pt/1 ${face}; color: #000;` };
  const content = (template, section) => {
    const out = [];   // text (merged) and counters, in order
    const text = t => { if (!t) return; if (typeof out.at(-1) === 'object') out.at(-1).text += t; else out.push({ text: t }); };
    for (const p of templateParts(template)) {
      if ('text' in p) { text(p.text); continue; }
      const t = p.token;
      if (['page', 'pages', 'section-page', 'section-pages'].includes(t)) {
        if (pageNumbers && (t === 'page' || t === 'pages' || !many)) out.push(t.endsWith('pages') ? 'counter(pages)' : 'counter(page)');
      } else if (t === 'section') text(sections[section]?.title || '');
      else text({ title, date, author }[t] || '');
    }
    return out.length ? out.map(x => (typeof x === 'object' ? cssString(x.text) : x)).join(' ') : null;
  };
  const boxes = (section, only) => SLOTS.map(s => {
    const own = sections[section]?.slots?.[s.path];
    const tpl = own ?? g[s.row][s.col];
    if (only && own === undefined && !tokensIn(tpl).has('section')) return '';
    const c = content(tpl, section);
    return c ? `\n  @${s.box} { content: ${c}; ${style[s.row]} }` : only ? `\n  @${s.box} { content: none; }` : '';
  }).join('');
  const m = setup.margin;
  const firstOff = SLOTS.filter(s => g.first === 'blank' || (g.first === 'no_header' && s.row === 'header')).map(s => `@${s.box} { content: none; }`).join(' ');
  const rules = [`@page { size: ${setup.width} ${setup.height}; margin: ${m.top} ${m.right} ${m.bottom} ${m.left};${boxes(0, false)} }`];
  if (named && many) for (let i = 1; i < sections.length; i++) rules.push(`@page di-section-${i} {${boxes(i, true)} }`);
  if (firstOff) rules.push(`@page :first { ${firstOff} }`);
  return rules.join('\n');
}

/** Whether sections need named pages in CSS: a slot uses {section}, or a section sets slots of its own. */
export const usesSection = (settings, sections = []) => { const g = pageGroup(settings); return sections.some(x => Object.keys(x?.slots || {}).length) || SLOTS.some(s => tokensIn(g[s.row][s.col]).has('section')); };
