// draft.inator: a section's columns set as real ones for print. Safari (and any WebKit) ignores CSS columns on paper:
// it prints them as one, whatever the styles say, so the drawn pages (paginate.js), measured in columns, came out in
// one column and ran off the foot of the page (Randal, 1 Jan 2027: "I am not able to print the two columns"). A grid
// prints as it is. So, just before printing, each section in columns is taken apart where the browser's own columns
// break, found by measuring, and each column becomes a cell. Every browser prints this way, so they print alike.
//
// The pages must be laid out (not display: none), in their own document. Sizes are set through the CSSOM, never a style
// attribute in markup (a strict Content Security Policy). Plain browser JavaScript, no dependencies.

/** The rules for columns set this way; they follow the print stylesheet and sheetCSS. */
export const PRINT_COLUMNS_CSS = `
.di-paper .di-columns.di-colset { column-count: auto; column-rule: none; display: grid; align-items: start; }
.di-col { position: relative; min-width: 0; }
.di-colset-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); } .di-colset-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.di-colset-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); } .di-colset-5 { grid-template-columns: repeat(5, minmax(0, 1fr)); }
.di-colset-6 { grid-template-columns: repeat(6, minmax(0, 1fr)); }
.di-columns-divider > .di-col { align-self: stretch; }
.di-columns-divider > .di-col + .di-col:not(:empty)::before { content: ""; position: absolute; top: 0; bottom: 0; left: calc((var(--di-col-gap, 7mm) + var(--di-rule-width, .5pt)) / -2);
  border-left: var(--di-rule-width, .5pt) var(--di-rule-style, solid) var(--di-rule-color, #777); }
.di-col-open.di-box { border-bottom: 0 !important; padding-bottom: 0 !important; border-bottom-left-radius: 0 !important; border-bottom-right-radius: 0 !important; }
.di-col-cont.di-box { border-top: 0 !important; padding-top: 0 !important; border-top-left-radius: 0 !important; border-top-right-radius: 0 !important; }
.di-paper .di-col-cont { text-indent: 0 !important; margin-top: 0 !important; }
.di-paper li.di-col-cont { list-style: none; }
/* A split paragraph that came out a line longer than measured (text-wrap: pretty looks again at its last lines). */
.di-paper .di-colset-plain :is(.di-col-open, .di-col-cont) { text-wrap: wrap; }
.di-paper .di-col-top { margin-top: 0 !important; }
`;

// Kept in one piece when a column starts inside them: the column starts before them.
const WHOLE = 'tr, figure, svg, math, .katex, img, pre, h1, h2, h3, h4, h5, h6';

/** Set every section in columns under `root` as real columns. Returns how many were. */
export function setPrintColumns(root) {
  let n = 0;
  for (const d of root.querySelectorAll('.di-columns:not(.di-colset)')) if (setOne(d)) n++;
  return n;
}

function setOne(d) {
  // Columns filled in turn (balance:no) keep the height they were filled to (paginate.js), which the copy for print carries.
  const filled = +d.dataset?.diFill;
  if (filled > 0) d.style.setProperty('height', `${filled}px`);
  const doc = d.ownerDocument, win = doc.defaultView, style = win.getComputedStyle(d), count = parseInt(style.columnCount, 10);
  if (!(count > 1 && count <= 6)) return false;
  const box = d.getBoundingClientRect(), scale = d.offsetWidth ? box.width / d.offsetWidth : 1;
  if (!box.width || !box.height) return false;
  // The gap as used: a percentage in min() is of the width.
  const probe = doc.createElement('div');
  probe.style.setProperty('position', 'absolute'); probe.style.setProperty('visibility', 'hidden');
  const px = parseFloat(style.columnGap), pct = /([\d.]+)%/.exec(style.columnGap);
  let gap = /^[\d.]+px$/.test(style.columnGap) ? px : 0;
  if (!gap && style.columnGap !== '0px') {
    probe.style.setProperty('width', style.columnGap === 'normal' ? '1em' : style.columnGap);
    d.parentElement.append(probe);
    gap = pct ? Math.min(probe.getBoundingClientRect().width / scale || Infinity, (d.offsetWidth * +pct[1]) / 100) : probe.getBoundingClientRect().width / scale;
    probe.remove();
  }
  const step = ((d.offsetWidth - (count - 1) * gap) / count + gap) * scale, rtl = style.direction === 'rtl';
  const columnOf = r => { const x = rtl ? box.right - r.right : r.left - box.left; return Math.min(count - 1, Math.max(0, Math.floor((x + 1) / step))); };

  // Where each column after the first starts: the first thing, in the order of the text, that sits in it.
  const starts = [], range = doc.createRange();
  const walk = doc.createTreeWalker(d, 5 /* elements and text */);
  let next = 1;
  for (let x = walk.nextNode(); x && next < count; x = walk.nextNode()) {
    if (x.nodeType === 1) {
      if (!/^(img|svg|math|hr|br|video|canvas)$/i.test(x.localName) || x.localName === 'br') continue;
      const r = x.getClientRects()[0];
      while (r && next < count && columnOf(r) >= next) { starts.push(before(d, x)); next++; }
      continue;
    }
    if (!x.data.trim()) continue;
    range.selectNodeContents(x);
    const rects = [...range.getClientRects()].filter(r => r.width > 0);
    while (rects.length && next < count && rects.some(r => columnOf(r) >= next)) {
      const at = k => { for (let i = k; i < x.data.length; i++) { range.setStart(x, i); range.setEnd(x, i + 1); const rs = range.getClientRects(), r = rs[rs.length - 1]; if (r && r.width > 0) return columnOf(r); } return count; };
      let lo = 0, hi = x.data.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (at(mid) >= next) hi = mid; else lo = mid + 1; }
      while (lo < x.data.length && /\s/.test(x.data[lo])) lo++;
      starts.push(lo >= x.data.length ? null : place(d, x, lo));
      next++;
    }
  }
  while (starts.length < count - 1) starts.push(null);

  const height = d.offsetHeight, cells = [];
  for (let k = count - 1; k >= 1; k--) cells.unshift(starts[k - 1] ? cut(doc, d, starts[k - 1]) : doc.createDocumentFragment());
  const first = doc.createDocumentFragment();
  first.append(...d.childNodes);
  d.append(...[first, ...cells].map(part => { const c = doc.createElement('div'); c.className = 'di-col'; c.append(part); return c; }));
  d.classList.add('di-colset', `di-colset-${count}`);
  d.style.setProperty('--di-col-gap', `${gap}px`);
  // By its words, not its box: space under the last paragraph is no reason to set it again.
  const foot = box.top + (height + 1) * scale;
  const low = [...d.children].some(c => { range.selectNodeContents(c); return [...range.getClientRects()].some(r => r.bottom > foot + 1 && r.height < 60 * scale); });
  if (low) d.classList.add('di-colset-plain');
  d.style.setProperty('height', `${height}px`);   // what follows stays where it was measured
  return true;
}

/** A place before an element, moved out past everything it is the first thing in (so no empty shell is left behind). */
function before(d, x) {
  let n = x;
  for (let w = x.parentElement?.closest(WHOLE); w && d.contains(w) && w !== d; w = w.parentElement?.closest(WHOLE)) n = w;
  const leads = e => { for (let p = e.previousSibling; p; p = p.previousSibling) if (p.nodeType === 1 || p.data?.trim()) return false; return true; };
  while (n.parentElement !== d && leads(n)) n = n.parentElement;
  return { before: n };
}
function place(d, text, at) {
  const whole = text.parentElement.closest(WHOLE);
  if ((whole && d.contains(whole) && whole !== d) || !text.data.slice(0, at).trim()) return before(d, text);
  return { text, at };
}

/** Take out everything from a place to the end of the section: the next column. What was open is closed and reopened. */
function cut(doc, d, start) {
  const range = doc.createRange(), win = doc.defaultView;
  const node = start.before || start.text, open = [];
  for (let p = node.parentElement; p && p !== d; p = p.parentElement) open.unshift(p);
  if (start.text) {
    // A word broken by automatic hyphenation keeps the hyphen the browser drew.
    const { text, at } = start, a = text.data[at - 1], b = text.data[at];
    range.setStart(text, at);
    if (/\p{L}/u.test(a) && /\p{L}/u.test(b)) { text.insertData(at, '-'); range.setStart(text, at + 1); }
    else if (a === '\u00AD') { text.replaceData(at - 1, 1, '-'); range.setStart(text, at); }
  } else range.setStartBefore(node);
  range.setEnd(d, d.childNodes.length);
  const lists = open.map(e => (e.localName === 'ol' ? (parseInt(e.getAttribute('start'), 10) || 1) : 0));
  const justify = open.map(e => /^(p|li)$/.test(e.localName) && win.getComputedStyle(e).textAlign === 'justify');
  const part = range.extractContents();
  let c = part.firstChild;
  open.forEach((e, i) => {
    while (c && c.nodeType !== 1) c = c.nextSibling;
    if (!c) return;
    c.removeAttribute('id');
    c.classList.add('di-col-cont');
    e.classList.add('di-col-open');
    if (justify[i] && start.text) e.style.setProperty('text-align-last', 'justify');
    if (lists[i]) c.setAttribute('start', String(lists[i] + e.querySelectorAll(':scope > li').length - (open[i + 1]?.localName === 'li' ? 1 : 0)));
    c = c.firstChild;
  });
  // Space above is dropped at the top of a column, as columns do, unless a column break put it there.
  if (!/\bdi-break-column\b/.test((node.previousSibling?.className || '') + (d.lastElementChild?.className || ''))) {
    for (let t = part.firstElementChild; t; t = t.firstElementChild) t.classList.add('di-col-top');
  }
  return part;
}
