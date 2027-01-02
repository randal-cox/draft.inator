// draft.inator: the article as pages, drawn in the browser (View → Layout → Pages, and File → Print when a document
// has headers, footers, or numbering of its own). Browsers don't show CSS paged media on screen, so this lays the
// paper article (print.js) into page boxes of the paper's size itself, measuring as it goes:
//
//   - each block goes on the page while it fits; a paragraph or list item that doesn't is split at a line (never
//     inside a word, at least two lines left behind); lists, quotes, boxes, columns, notes, and tables (by rows, the
//     header repeated) are split between their parts; headings, figures, equations, and code are kept whole, and a
//     heading is kept with what follows it; in columns, a box that doesn't fit goes on in the next column, and only
//     from the last column on to the next page (overflowPlan);
//   - page breaks, section breaks (on a new page, or continuous), and odd and even starts (with a blank page between
//     when needed, which CSS can't do) are honored;
//   - each page gets its six header and footer slots (pages.js): the document's settings, or a section's own blocks.
//
// It uses the print stylesheet (printCSS) for the text, so a page here is a page on paper. It runs in steps, giving
// way to typing every few milliseconds, and stops when a newer run starts. No inline styles (the page sizes are rules
// of an adopted stylesheet), no inline handlers. Plain browser JavaScript; the arithmetic is pages.js's, tested in Node.

import { pageNumbers, slotTexts, slotsOff, inheritSlots, sectionOrientations, runningHeadings, pageValues, fillTemplate, SLOTS } from './pages.js';
import { SERIF, shortPageCSS, turnedSetup, figureMost } from './print.js';

/**
 * The stylesheet for the pages (with printCSS before it): each sheet the paper's size, its text inside the margins,
 * its header and footer in them, and the sheets one under another.
 * @param {{ width: string, height: string, margin: { top: string, right: string, bottom: string, left: string } }} setup
 *   print.js's pageSetup.
 */
export function sheetCSS(setup) {
  const m = setup.margin, face = SERIF.replace(/"/g, "'");
  return `
:host { display: block; } :host([hidden]) { display: none; }
.di-sheets { display: flex; flex-direction: column; align-items: center; gap: 24px; padding: 16px 0 32px; transform-origin: top center; }
.di-stage { position: absolute; left: -100000px; top: 0; visibility: hidden; }
.di-sheet { position: relative; box-sizing: border-box; flex: none; width: ${setup.width}; height: ${setup.height}; background: #fff; color: #000;
  box-shadow: 0 1px 3px rgba(0,0,0,.25), 0 6px 18px rgba(0,0,0,.08); overflow: hidden; contain: layout paint; color-scheme: light; }
.di-sheet-body { position: absolute; top: ${m.top}; right: ${m.right}; bottom: ${m.bottom}; left: ${m.left}; display: flow-root; overflow: hidden; }
.di-sheet-band { position: absolute; left: ${m.left}; right: ${m.right}; box-sizing: border-box; display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); gap: 4mm; }
.di-sheet-head { top: 0; height: ${m.top}; align-items: end; padding-bottom: 5mm; font: italic 8.5pt/1.2 ${face}; color: #333; }
.di-sheet-foot { bottom: 0; height: ${m.bottom}; align-items: start; padding-top: 6mm; font: 9pt/1.2 ${face}; color: #000; }
.di-slot { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-height: 1.2em; border-radius: 2px; }
.di-slot.di-slot-rich { white-space: normal; overflow: visible; text-overflow: clip; }
.di-slot-img { height: 1.2em; width: auto; vertical-align: text-bottom; }
.di-brand { display: inline-flex; align-items: center; gap: 2.5mm; vertical-align: bottom; text-align: left; font-style: normal; color: #000;
  --di-brand-title: 13pt; --di-brand-sub: 7.5pt; --di-brand-h: calc(var(--di-brand-title) * 1.1); }
.di-brand-lines-2 { --di-brand-h: calc(var(--di-brand-title) * 1.1 + var(--di-brand-sub) * 1.3); }
.di-brand-lines-3 { --di-brand-h: calc(var(--di-brand-title) * 1.1 + var(--di-brand-sub) * 2.6); }
.di-brand-lines-4 { --di-brand-h: calc(var(--di-brand-title) * 1.1 + var(--di-brand-sub) * 3.9); }
.di-brand-icon { display: block; flex: none; height: var(--di-brand-h); width: auto; max-width: 40mm; }
.di-brand-text { display: flex; flex-direction: column; justify-content: center; min-width: 0; }
.di-brand-title { display: block; font: 600 var(--di-brand-title)/1.1 ${face}; letter-spacing: .01em; white-space: nowrap; }
.di-brand-sub { display: block; font: italic var(--di-brand-sub)/1.3 ${face}; color: #444; white-space: nowrap; }
.di-brand-title strong { font-weight: inherit; }
${shortPageCSS(setup)}
/* A section that lies the other way (orientation:): the same paper, turned. */
.di-sheet.di-sheet-turned { width: ${setup.height}; height: ${setup.width}; }
.di-sheet-turned .di-paper .fig img, .di-sheet-turned > .di-paper .fig img { max-height: ${figureMost({ ...setup, width: setup.height, height: setup.width })}mm; }
.di-slot-left { text-align: left; } .di-slot-center { text-align: center; } .di-slot-right { text-align: right; }
.di-sheets.di-editable .di-slot { cursor: pointer; }
.di-sheets.di-editable .di-sheet-band:hover .di-slot { outline: 1px dashed #9a9a9a; outline-offset: 2px; }
.di-paper .di-cont { text-indent: 0 !important; }
.di-paper li.di-cont { list-style: none; counter-increment: none; }
.di-paper:not(.di-ragged) p.di-split { text-align-last: justify; }
.di-paper:not(.di-ragged) .di-columns p.di-split { text-align-last: auto; }
.di-paper .di-columns .di-box.di-flow { break-inside: auto; page-break-inside: auto; }
/* Measured balanced; columns filled in turn (balance:no) get their height once the page's text is settled (fillColumns). */
.di-paper .di-columns-fill:not([data-di-fill]) { column-fill: balance; }
/* Its title stays in one piece; boxesWhole() keeps it with the box's top edge and its first lines. */
.di-paper .di-columns .di-box-title { break-inside: avoid; }
.di-paper .di-columns .di-box.di-next-column { break-before: column; margin-top: 0; }
.di-paper .di-here { animation: di-here-page 1.6s ease-out; outline: 2px solid transparent; outline-offset: 2px; }
@keyframes di-here-page { from { outline-color: #c9a227; background: rgba(201, 162, 39, .18); } 70% { outline-color: #c9a227; } to { outline-color: transparent; background: transparent; } }
@media (prefers-reduced-motion: reduce) { .di-paper .di-here { animation: none; outline-color: #c9a227; } }
@media print {
  .di-sheets { display: block; padding: 0; gap: 0; transform: none !important; }
  .di-sheet { box-shadow: none; break-after: page; page-break-after: always; }
  .di-sheet:last-child { break-after: auto; page-break-after: auto; }
  .di-sheets.di-editable .di-sheet-band:hover .di-slot { outline: none; }
}`;
}

const CANCELED = Symbol('canceled');
const AVOID = 'h1, h2, h3, h4, h5, h6, figure, pre, .di-equation, aside, table, tr, thead, img, .di-missing, hr';
const CONTAINER = 'ul, ol, blockquote, section, div:not(.di-equation):not(.di-missing):not(.di-break), aside, figure.di-table, table, tbody, li, dl';
const BLOCK_CHILD = 'p, ul, ol, div, blockquote, table, figure, pre, section, aside, h1, h2, h3, h4, h5, h6, dl, hr';
const isHeading = n => n?.nodeType === 1 && /^H[1-6]$/.test(n.tagName);

/**
 * What to do with a block that doesn't fit in the room left where it was put.
 * @param {{ whole: boolean, placed: number, columns: boolean, box: boolean }} b  `whole`: kept whole if it can be
 *   (a heading, figure, table, box, …); `placed`: blocks already on this page; `columns`: inside a section with
 *   columns; `box`: a {box …}.
 * @returns {'next-page'|'split'}  'next-page': moved whole to the next page (and split there only if it is taller than
 *   a page); 'split': split here between its parts or lines, what doesn't fit going on in the next column, or from the
 *   last column on the next page. A box in columns is split rather than moved: the room left in this column and the
 *   columns after it on this page are used before the next page.
 */
export function overflowPlan({ whole, placed, columns, box }) {
  if (whole && placed > 0 && !(columns && box)) return 'next-page';
  return 'split';
}
/**
 * Which part of a block split across columns or pages holds its k-th word (counted from 0): the preview follows the
 * cursor to that part, not only to where the block starts.
 * @param {number[]} counts  The words in each part, in order.
 * @param {number} k
 * @returns {{ part: number, word: number }}  The part, and the word's place in it (the last word when k is past them).
 */
export function partAt(counts, k) {
  let left = Math.max(0, Math.floor(k) || 0);
  for (let i = 0; i < counts.length; i++) {
    if (left < counts[i]) return { part: i, word: left };
    left -= counts[i];
  }
  const last = counts.length - 1;
  return last < 0 ? { part: 0, word: 0 } : { part: last, word: Math.max(0, counts[last] - 1) };
}
// A box split in columns keeps its top edge, its title, and its first lines together. Browsers don't all do that: a
// title moved to the next column can leave the box's top edge at the foot of the one before (WebKit), and a title can
// stay there alone. In both, the whole box starts in the next column. Asked again each time the page's text changes.
function boxesWhole(body) {
  const range = body.ownerDocument.createRange(), firstLine = n => { range.selectNodeContents(n); return [...range.getClientRects()].find(r => r.height > 0); };
  for (const title of body.querySelectorAll('.di-columns .di-box.di-flow:not(.di-cont) > .di-box-title:first-child')) {
    const box = title.parentElement;
    box.classList.remove('di-next-column');
    const d = box.closest('.di-columns').getBoundingClientRect(), t = firstLine(title), next = title.nextElementSibling && firstLine(title.nextElementSibling);
    if (!t) continue;
    const moved = t.left - d.left > d.width / 8 && t.top - d.top < t.height * 3, alone = next && next.top < t.top;
    if (moved || alone) box.classList.add('di-next-column');
  }
}

// Columns filled in turn (balance:no): as tall as the page has room for, so the first column runs to its foot before the
// second starts; all in the first column, as tall as its words, so what follows comes straight after. Kept balanced if
// filling this way would lose words off the side.
function fillColumns(columns, body) {
  const box = columns.getBoundingClientRect(), room = Math.floor(body.getBoundingClientRect().bottom - box.top), count = +/\bdi-columns-([2-6])\b/.exec(columns.className)?.[1];
  if (!count || room < 20) return;
  const set = h => { columns.dataset.diFill = String(h); columns.style.setProperty('height', `${h}px`); columns.style.setProperty('margin-bottom', h === room ? '0' : ''); };
  const back = () => { delete columns.dataset.diFill; columns.style.removeProperty('height'); columns.style.removeProperty('margin-bottom'); if (!columns.getAttribute('style')) columns.removeAttribute('style'); };
  set(room);
  if (columns.scrollWidth > columns.clientWidth + 1) return back();
  const range = columns.ownerDocument.createRange();
  range.selectNodeContents(columns);
  const rects = [...range.getClientRects()].filter(r => r.width > 0 && r.height > 0);
  if (!rects.length) return back();
  if (rects.every(r => r.left < box.left + box.width / count)) set(Math.min(room, Math.ceil(Math.max(...rects.map(r => r.bottom)) - box.top)));
}

/** Whether a box split in columns may break between them (the `di-flow` class; boxes otherwise never break inside). */
export const flowsAcrossColumns = ({ columns, box }) => columns && box;

/**
 * Lay an article out as pages.
 * @param {object} o
 * @param {string} o.html  The paper article (print.js's paperArticle).
 * @param {HTMLElement} o.into  Where the sheets go (an empty element, laid out, where sheetCSS and printCSS apply;
 *   it may be off screen, but not display: none).
 * @param {object} o.settings  The document's settings (page.*, numbering.section_level).
 * @param {object} [o.setup]  print.js's pageSetup, to tell which sections lie the other way (`orientation:`); without it none do.
 * @param {{ title?: string, date?: string, author?: string }} [o.ctx]  {title}, {date}, and {author}.
 * @param {string} [o.articleClass]  The classes of each page's text (print.js's paperClass).
 * @param {() => boolean} [o.canceled]  Asked between steps: true stops the run (it rejects with paginate.CANCELED).
 * @param {number} [o.slice=12]  Milliseconds of work between giving way.
 * @returns {Promise<{ pages: Array<{ sheet: HTMLElement, body: HTMLElement, section: number, blank: boolean, slots: object }>,
 *   sections: Array<{ title: string, slots: object }>, numbers: object[] }>}
 */
export async function paginate({ html, into, settings, setup = null, ctx = {}, articleClass = 'di-article di-paper', canceled = () => false, slice = 12 }) {
  const doc = into.ownerDocument, level = settings?.numbering?.section_level || 2;
  const tpl = doc.createElement('template');
  tpl.innerHTML = html;
  const nodes = [...tpl.content.childNodes];

  // Sections: what comes up to and including each section break's marker. Each one's title and its own slots.
  const sections = [{ title: '', slots: {}, ownRich: {}, heads: [] }];
  const sectionOf = new Map();
  for (const n of nodes) {
    const s = sections.length - 1;
    sectionOf.set(n, s);
    if (n.nodeType !== 1) continue;
    for (const t of [n, ...n.querySelectorAll('template.di-slot')].filter(x => x.matches('template.di-slot'))) {
      const path = t.getAttribute('data-di-slot');
      if (!t.hasAttribute('data-di-unused') && !(path in sections[s].slots)) {
        // A block with an image or formatting (pages.js, slotMarkup) is laid out as HTML; its text is for the rest.
        const rich = !!t.content.querySelector('*');
        sections[s].slots[path] = rich ? [...t.content.childNodes].map(x => x.textContent).join('').replace(/\s+/g, ' ').trim() : t.content.textContent;
        if (rich) sections[s].ownRich[path] = t.innerHTML;
      }
      t.remove();
    }
    sections[s].heads.push(...(isHeading(n) ? [n] : n.querySelectorAll('h1, h2, h3, h4, h5, h6')));
    // A section break's first_page: is the next section's (what its first page carries).
    if (n.matches('.di-break-section')) sections.push({ title: '', slots: {}, ownRich: {}, heads: [], ...(n.dataset.diFirstPage && { ownFirstPage: n.dataset.diFirstPage }),
      continuous: n.matches('.di-break-start-continuous'), ownOrientation: n.dataset.diOrientation });
  }
  for (const s of sections) {
    const h = s.heads.find(x => +x.tagName[1] === level) || s.heads[0];
    s.title = h ? h.textContent.replace(/\s+/g, ' ').trim() : '';
    delete s.heads;
  }
  // A section with no block for a slot holds the one the section before held (pages.js, inheritSlots).
  const held = inheritSlots(sections);
  sections.forEach((s, i) => { s.own = held[i].own; s.slots = held[i].slots; s.rich = held[i].rich; s.firstPage = held[i].firstPage; });

  const turned = sectionOrientations(sections).map(o => !!(setup && o && turnedSetup(setup, o)));

  // Pictures drawn first, so they take their real height (each waits at most a few seconds).
  const probe = doc.createElement('div');
  probe.className = articleClass;
  into.append(probe);
  probe.append(...nodes);
  await Promise.all([...probe.querySelectorAll('img')].map(img => (img.complete ? null : Promise.race([
    new Promise(ok => { img.addEventListener('load', ok, { once: true }); img.addEventListener('error', ok, { once: true }); }),
    new Promise(ok => setTimeout(ok, 3000))]))));
  await doc.fonts?.ready;
  nodes.forEach(n => n.remove());
  probe.remove();

  const pages = [];
  let page = null, stack = [], sec = 0, pending = null, last = performance.now();
  const pause = async () => {
    if (canceled()) throw CANCELED;
    if (performance.now() - last < slice) return;
    await new Promise(r => setTimeout(r, 0));
    if (canceled()) throw CANCELED;
    last = performance.now();
  };
  const el = (cls, kids = []) => { const d = doc.createElement('div'); d.className = cls; d.append(...kids); return d; };
  const band = row => el(`di-sheet-band di-sheet-${row === 'header' ? 'head' : 'foot'}`, ['left', 'center', 'right'].map(c => {
    const s = doc.createElement('span');
    s.className = `di-slot di-slot-${c}`;
    s.dataset.slot = `${row}.${c}`;
    return s;
  }));
  function sheet({ blank = false, of = sec } = {}) {
    const body = el(articleClass + ' di-sheet-body');
    const head = band('header'), foot = band('footer');
    const s = el(turned[of] ? 'di-sheet di-sheet-turned' : 'di-sheet', [head, body, foot]);
    s.setAttribute('role', 'group');
    into.append(s);
    const p = { sheet: s, body, head, foot, section: of, present: new Set([of]), blank, placed: 0, slots: null };
    pages.push(p);
    return p;
  }
  const target = () => (stack.length ? stack[stack.length - 1].out : page.body);
  // `whole`: measured with its boxes kept whole at the top (boxesWhole), which can take more room.
  const overflows = (whole = false) => {
    if (inColumns()) { if (whole) boxesWhole(page.body); else for (const b of page.body.querySelectorAll('.di-next-column')) b.classList.remove('di-next-column'); }
    return page.body.scrollHeight > page.body.clientHeight + 1;
  };
  const empty = n => !n.textContent.trim() && !n.querySelector?.('img, svg, math, hr, table');
  function newPage() {
    // A heading left at the foot of the page goes on with what follows it.
    const was = target(), tail = was.lastElementChild;
    const carry = (isHeading(tail) || tail?.matches?.('.di-box-title')) && page.placed > 1 ? tail : null;
    if (carry) carry.remove();
    // Shells left empty at the foot (a list whose first item didn't fit) go.
    for (let n = was; n && n !== page.body && empty(n);) { const up = n.parentElement; n.remove(); n = up; }
    for (const s of stack) if (s.out.matches('.di-columns-fill') && !empty(s.out) && s.out.isConnected) fillColumns(s.out, page.body);
    page = sheet();
    let parent = page.body;
    for (const s of stack) {
      s.count += s.out.querySelectorAll?.(':scope > li').length || 0;
      const c = s.src.cloneNode(false);
      c.removeAttribute('id');
      c.classList.add('di-cont');
      if (s.flow) c.classList.add('di-flow');
      if (c.tagName === 'OL') c.setAttribute('start', String((parseInt(s.src.getAttribute('start'), 10) || 1) + s.count - (s.splitLi ? 1 : 0)));
      if (c.tagName === 'TABLE') { const th = s.src.querySelector(':scope > thead'); if (th) c.append(th.cloneNode(true)); }
      parent.append(c);
      s.out = c;
      s.splitLi = false;
      parent = c;
    }
    if (carry) { target().append(carry); page.placed = 1; }
  }
  function breakPage() {
    const kind = pending;
    pending = null;
    if (kind === 'odd' || kind === 'even') {
      const next = pages.length + 1;
      if ((kind === 'odd') !== (next % 2 === 1)) sheet({ blank: true, of: pages.at(-1)?.section ?? sec });
    }
    newPage();
  }

  // A paragraph (or other run of text) that doesn't fit: the part that does stays, the rest is returned for the next
  // page. Null when not even two lines fit.
  function splitLines(node) {
    const limit = page.body.getBoundingClientRect().bottom;
    const walker = doc.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const texts = [];
    let total = 0;
    for (let t = walker.nextNode(); t; t = walker.nextNode()) { texts.push({ t, at: total }); total += t.data.length; }
    if (!total) return null;
    const range = doc.createRange();
    const locate = i => { let lo = 0, hi = texts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (texts[mid].at <= i) lo = mid; else hi = mid - 1; } return { t: texts[lo].t, off: i - texts[lo].at }; };
    const rect = i => {
      for (let j = i; j < total; j++) {
        const { t, off } = locate(j);
        if (off >= t.data.length) continue;
        range.setStart(t, off); range.setEnd(t, off + 1);
        const r = range.getBoundingClientRect();
        if (r.height > 0) return r;
      }
      return null;
    };
    const charAt = i => { const { t, off } = locate(i); return t.data[off] || ''; };
    let lo = 0, hi = total;   // the first character below the page
    while (lo < hi) { const mid = (lo + hi) >> 1, r = rect(mid); if (r && r.bottom > limit + 0.5) hi = mid; else lo = mid + 1; }
    if (lo >= total) return null;
    const first = rect(0), line = rect(lo);
    if (!first || !line) return null;
    let j = lo;
    while (j > 0) { const r = rect(j - 1); if (r && r.top < line.top - 2) break; j--; }
    while (j > 0 && !/\s/.test(charAt(j - 1))) j--;   // never inside a word (a hyphenated one moves whole)
    const lineHeight = Math.max(1, line.height);
    // Widows: one line alone at the top of the next page takes a line from this one with it.
    const lastRect = (() => { for (let k = total - 1; k >= 0; k--) { const r = rect(k); if (r) return r; } return null; })();
    if (j > 0 && lastRect && lastRect.top < (rect(j)?.top ?? line.top) + lineHeight / 2) {
      const prev = rect(j - 1);
      if (prev) { let k = j - 1; while (k > 0) { const r = rect(k - 1); if (r && r.top < prev.top - 2) break; k--; } while (k > 0 && !/\s/.test(charAt(k - 1))) k--; j = k; }
    }
    const kept = rect(j);
    if (j === 0 || !kept || (kept.top - first.top) / lineHeight < 1.5) return null;   // fewer than two lines would stay
    return splitAt(node, j);
  }
  // Split a run of text at its j-th character: the head stays where the node was, the rest is returned (detached).
  function splitAt(node, j) {
    const walker = doc.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    let t = walker.nextNode(), at = 0;
    while (t && at + t.data.length < j) { at += t.data.length; t = walker.nextNode(); }
    if (!t) return null;
    const off = j - at, range = doc.createRange();
    range.setStart(node, 0); range.setEnd(t, off);
    const head = node.cloneNode(false);
    head.append(range.extractContents());
    node.before(head);
    head.classList.add('di-split');
    node.removeAttribute('id');
    node.classList.add('di-cont');
    const lead = doc.createTreeWalker(node, NodeFilter.SHOW_TEXT).nextNode();
    if (lead) lead.data = lead.data.replace(/^\s+/, '');
    node.remove();
    if (node.tagName === 'LI' && stack.length) stack[stack.length - 1].splitLi = true;
    return node;
  }

  // In columns, text runs down one column and on into the next, so where a character sits says nothing about whether
  // the part before it fits: try the part up to a character instead (the columns balance, so more text is taller),
  // finding the most that fits by halving, then go back to the start of that word.
  function splitByFit(node) {
    const text = node.textContent, total = text.length;
    if (!total) return null;
    const upTo = k => {
      const c = node.cloneNode(true), w = doc.createTreeWalker(c, NodeFilter.SHOW_TEXT);
      let at = 0;
      for (let t = w.nextNode(); t; t = w.nextNode()) { const len = t.data.length; if (at >= k) t.data = ''; else if (at + len > k) t.data = t.data.slice(0, k - at); at += len; }
      return c;
    };
    const fits = (k, whole) => { const probe = upTo(k); node.replaceWith(probe); const ok = !overflows(whole); probe.replaceWith(node); return ok; };
    const most = whole => {   // the most characters that fit, back to the start of that word
      let lo = 0, hi = total;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (fits(mid, whole)) lo = mid; else hi = mid - 1; }
      while (lo > 0 && !/\s/.test(text[lo - 1])) lo--;
      return lo;
    };
    // The page is filled first: its columns are at their longest then, and a box's title may sit well as it is.
    let j = most(false);
    if (!fits(j, true)) j = most(true);
    if (j < 40) return null;   // not enough for a line or two in a column
    return splitAt(node, j);
  }
  const inColumns = () => stack.some(x => x.src.matches?.('.di-columns'));

  async function place(node) {
    await pause();
    if (node.nodeType !== 1) {
      if (node.nodeType === 3 && node.data.trim() && pending) breakPage();
      target().append(node);
      return;
    }
    if (node.matches('template')) return;
    if (pending && !node.matches('.di-break')) breakPage();
    if (!node.matches('.di-break')) page.present.add(sec);   // a continuous section that begins part way down this page
    if (node.matches('.di-new-page') && page.placed > 0) newPage();
    target().append(node);
    if (!overflows()) { page.placed++; return after(node); }
    const box = node.matches('.di-box');
    if (overflowPlan({ whole: node.matches(AVOID), placed: page.placed, columns: inColumns(), box }) === 'next-page') {
      node.remove(); newPage(); target().append(node);
      if (!overflows()) { page.placed++; return after(node); }
    }
    const blocks = node.matches(CONTAINER) && [...node.children].some(c => c.matches(BLOCK_CHILD) || c.matches('li, tr, thead, tbody, dt, dd, figcaption'));
    if (blocks) {
      node.remove();
      const shell = node.cloneNode(false), flow = flowsAcrossColumns({ columns: inColumns(), box });
      if (flow) shell.classList.add('di-flow');
      target().append(shell);
      stack.push({ src: node, out: shell, count: 0, splitLi: false, flow });
      for (const k of [...node.childNodes]) await place(k);
      stack.pop();
      page.placed++;
      return after(node);
    }
    if (!node.matches(AVOID)) {
      let rest = node;
      for (let guard = 0; guard < 200; guard++) {
        const tail = inColumns() ? splitByFit(rest) : splitLines(rest);
        if (!tail) {
          if (page.placed > 0) { rest.remove(); newPage(); target().append(rest); if (!overflows()) break; continue; }
          break;   // taller than a page and can't be split: kept on a page of its own (clipped at the margin)
        }
        page.placed++;
        newPage();
        target().append(tail);
        rest = tail;
        if (!overflows()) break;
      }
      page.placed++;
      return after(node);
    }
    page.placed++;   // whole, and taller than a page: it runs over, rather than being lost
    return after(node);
  }
  function after(node) {
    const last = node.matches('.di-columns-fill') && target().lastElementChild;
    if (last && last.matches('.di-columns-fill')) fillColumns(last, page.body);
    if (node.matches('.di-break-section')) sec++;
    if (node.matches('.di-break-page, .di-break-start-new-page')) pending = 'page';
    else if (node.matches('.di-break-start-odd')) pending = 'odd';
    else if (node.matches('.di-break-start-even')) pending = 'even';
  }

  try {
    page = sheet();
    for (const n of nodes) await place(n);
  } catch (e) {
    if (e === CANCELED) { into.replaceChildren(); throw e; }
    throw e;
  }
  if (pages.length > 1 && pages.at(-1).placed === 0 && empty(pages.at(-1).body)) { pages.at(-1).sheet.remove(); pages.pop(); }

  // The last words taken from a page may have changed its columns; a page that holds no more keeps them as they were.
  for (const { body } of pages) {
    const before = [...body.querySelectorAll('.di-next-column')];
    boxesWhole(body);
    if (body.scrollHeight <= body.clientHeight + 1 && ![...body.querySelectorAll('[data-di-fill]')].some(d => d.scrollWidth > d.clientWidth + 1)) continue;
    for (const b of body.querySelectorAll('.di-next-column')) b.classList.remove('di-next-column');
    for (const b of before) b.classList.add('di-next-column');
  }

  // The furniture: each page's six slots, and its name for a screen reader.
  const numbers = pageNumbers(pages.map(p => [p.section, ...[...p.present].filter(x => x !== p.section)]), settings);
  // {heading}: the headings that start on each page, down to the sections' level.
  const heads = runningHeadings(pages.map(p => [...p.body.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter(h => +h.tagName[1] <= level).map(h => h.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean)));
  numbers.forEach((n, i) => { n.heading = pages[i].heading = heads[i]; });
  const shared = { ...ctx, sections };
  pages.forEach((p, i) => {
    p.slots = slotTexts(i, numbers[i], shared, settings, { blank: p.blank });
    const off = slotsOff(i, numbers[i], shared, settings, { blank: p.blank }), rich = sections[numbers[i].section]?.rich || {};
    let values = null;
    for (const s of SLOTS) {
      const span = (s.row === 'header' ? p.head : p.foot).querySelector(`.di-slot-${s.col}`);
      if (rich[s.path] && !off[s.row]) {
        // Laid out: the block's HTML (made by pages.js, escaped there), its tokens filled in where they are text.
        values ||= pageValues(numbers[i], shared);
        const t = doc.createElement('template');
        t.innerHTML = rich[s.path];
        const w = doc.createTreeWalker(t.content, NodeFilter.SHOW_TEXT);
        for (let x = w.nextNode(); x; x = w.nextNode()) x.data = fillTemplate(x.data, values);
        span.classList.add('di-slot-rich');
        span.replaceChildren(t.content);
        for (const img of span.querySelectorAll('img')) img.setAttribute('src', img.src);   // absolute, for the print frame
      } else span.textContent = p.slots[s.row][s.col];
    }
    p.sheet.setAttribute('aria-label', `Page ${i + 1} of ${pages.length}${p.blank ? ', left blank' : ''}`);
    p.sheet.dataset.page = String(i + 1);
    p.sections = [...p.present];
    delete p.placed; delete p.present;
  });
  return { pages, sections, numbers };
}
paginate.CANCELED = CANCELED;
