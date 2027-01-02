// Comments beside the page (Randal, 31 Dec 2026: "we don't have the comments ON the page at the right"; "We would LIKE
// to print comments sometimes"): each thread as a note in the margin, level with its words, in the preview (Web and
// Pages) and, only through File → Print with comments…, on paper.
//
//   stackNotes(notes, { gap, top, bottom })  where each goes: level with its words, moved only as far as it must be so
//                                      that no two overlap. Pure (test/comment-notes.test.js).
//   noteNode(bridge, thread, options)  one thread as a note.
//   shownIds(root)                     the threads whose words are highlighted in `root`, in order, each with its first
//                                      mark: what a copy hides (comments, a passage) has no mark, so it has no note.
//   frameSheets(sheets, share)         drawn pages made smaller inside their own paper, with room for notes at the right
//                                      (Randal, 1 Jan 2027: as Word does), and unframeSheets, which puts them back.
//   linePath(…), linesNode(doc)        the line from a comment's words to its note.
//   notePages(into, bridge, thread)    printed pages with their notes: the page made smaller, its notes at the right,
//                                      and what doesn't fit on a page of its own after it.
//
// Nothing here changes the text. Plain browser JavaScript, no inline handlers, no style attributes (positions are set
// through the CSSOM).
import { whenText, decidedAs } from './comments.js';
import { messageNodes, authorNode, changeNode } from './comments-dialog.js';

/**
 * @param {{ at: number, height: number }[]} notes  In order; `at` is the top of the note's words.
 * @returns {number[]} the top of each. With `bottom`, a run that would pass it moves up, never above `top`.
 */
export function stackNotes(notes, { gap = 8, top = 0, bottom = Infinity } = {}) {
  const tops = [];
  let free = top;
  for (const n of notes) { const y = Math.max(n.at, free); tops.push(y); free = y + n.height + gap; }
  let limit = bottom;
  for (let i = notes.length - 1; i >= 0 && Number.isFinite(limit); i--) {
    if (tops[i] + notes[i].height <= limit) break;
    tops[i] = Math.max(top, limit - notes[i].height);
    limit = tops[i] - gap;
  }
  return tops;
}

/** The threads with highlighted words in `root`: [{ id, mark }], in the order of the page. */
export function shownIds(root) {
  const seen = new Map();
  for (const m of root.querySelectorAll('.di-comment-mark:not(.di-comment-quiet), .di-comment-point:not(.di-comment-quiet)')) if (!seen.has(m.dataset.diComment)) seen.set(m.dataset.diComment, m);
  return [...seen].map(([id, mark]) => ({ id, mark }));
}

/**
 * One thread as a note: who, when, and what they said, with its replies. On the screen a long thread shows its first
 * message and its last, says how many are between, and has a Reply button, which opens the thread; `full` (on paper)
 * has every word and no button.
 */
export function noteNode(bridge, t, { full = false, number = null } = {}) {
  const { el } = bridge, all = t.messages, some = full || all.length < 3 ? all : [all[0], null, all.at(-1)];
  const message = m => (m ? el('div', { class: 'di-note-message' }, [
    el('p', { class: 'di-note-who' }, [authorNode(bridge, m.by || 'Someone', m.actor), el('time', { datetime: m.at || '', text: whenText(m.at) })]),
    el('div', { class: 'di-note-text' }, messageNodes(m.text))]) : el('p', { class: 'di-note-more', text: `${all.length - 2} more ${all.length === 3 ? 'reply' : 'replies'}` }));
  const by = all[0]?.by || 'someone';
  const state = [t.urgent && t.open && 'Urgent', !t.open && `${decidedAs(t).replace(/^./, c => c.toUpperCase())}${t.resolved?.by ? ` by ${t.resolved.by}` : ''}`].filter(Boolean).join(' · ');
  return el('div', { class: 'di-margin-note' + (t.urgent && t.open ? ' di-note-urgent' : '') + (t.open ? '' : ' di-note-resolved'), role: 'group', 'aria-label': `${t.suggest ? 'Suggestion' : 'Comment'} by ${by}`, 'data-di-comment': t.id }, [
    number && el('span', { class: 'di-note-number', text: String(number) }),
    state && el('p', { class: 'di-note-state', text: state }),
    t.suggest && changeNode(bridge, t.suggest),
    ...some.map(message),
    !full && el('button', { type: 'button', class: 'di-link-button di-note-reply', text: !t.open ? 'Open' : t.suggest ? 'Decide' : 'Reply', 'aria-label': `${!t.open ? 'Open' : t.suggest ? 'Decide on' : 'Reply to'} the ${t.suggest ? 'suggestion' : 'comment'} by ${by}` })
  ].filter(Boolean));
}

/** On paper, how much of the page's width its notes have. On the screen it may be more, so they stay readable. */
export const NOTES_SHARE = 0.27;
// Around the smaller page, as a part of the paper's width.
const EDGE = 0.015;

/** Put each .di-sheet in `into` inside paper of its own size (.di-noted), made smaller to leave `share` of the width. */
export function frameSheets(into, share = NOTES_SHARE) {
  const scale = 1 - share - EDGE;
  for (const sheet of into.querySelectorAll('.di-sheet')) {
    let paper = sheet.parentElement;
    if (!paper.classList.contains('di-noted')) { paper = into.ownerDocument.createElement('div'); paper.className = 'di-noted'; sheet.replaceWith(paper); paper.append(sheet); }
    paper.classList.toggle('di-noted-turned', sheet.classList.contains('di-sheet-turned'));
    paper.style.setProperty('--di-noted-scale', String(scale));
  }
  return scale;
}
/** The pages as they were before frameSheets. */
export function unframeSheets(into) { for (const paper of into.querySelectorAll('.di-noted')) paper.replaceWith(paper.querySelector('.di-sheet')); }

/** The framed pages' look, on the screen and on paper: `setup` is the page's (pageSetup). */
export const notedCSS = setup => `
.di-noted { position: relative; box-sizing: border-box; flex: none; width: ${setup.width}; height: ${setup.height}; background: #fff; color-scheme: light; box-shadow: 0 1px 3px rgba(0,0,0,.25), 0 6px 18px rgba(0,0,0,.08); }
.di-noted > .di-sheet { position: absolute; left: ${EDGE * 100}%; top: 14px; transform: scale(var(--di-noted-scale)); transform-origin: 0 0; box-shadow: none; outline: 2.5px solid #9a9a9a; }
.di-noted.di-noted-turned { width: ${setup.height}; height: ${setup.width}; }
`;

/**
 * The line from a comment's words to its note: along under the words' line to the page's edge, then across to the note.
 * @param {{ x: number, y: number }} from  Where the words end, at the foot of their line.
 * @param {number} edge  The page's right edge.
 * @param {{ x: number, y: number }} to  The note's left edge, level with its first line.
 */
export const linePath = (from, edge, to) => `M${[from.x, from.y, Math.max(from.x, edge), from.y, to.x, to.y].map(n => Math.round(n * 10) / 10).join(' ')}`;
const SVG = 'http://www.w3.org/2000/svg';
/** An empty drawing for the lines: decoration, since each note says whose comment it is. */
export function linesNode(doc) {
  const svg = doc.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'di-note-lines'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
  return svg;
}
/** Draw `lines` ([{ id, d }]) in `svg`, one path each, keeping the paths already there. */
export function drawLines(svg, lines) {
  while (svg.childElementCount > lines.length) svg.lastElementChild.remove();
  lines.forEach(({ id, d, urgent }, i) => {
    const path = svg.children[i] || svg.appendChild(svg.ownerDocument.createElementNS(SVG, 'path'));
    path.setAttribute('d', d); path.setAttribute('data-di-comment', id); path.classList.toggle('di-note-urgent', !!urgent);
  });
}

/** The look on paper: `setup` is the page's (pageSetup). The colors are fixed: paper is white in a dark theme too. */
export const notePrintCSS = setup => notedCSS(setup) + `
.di-noted { height: calc(${setup.height} - 1px); overflow: hidden; break-after: page; box-shadow: none; }
.di-noted:last-child, .di-noted-more:last-child { break-after: auto; }
.di-noted .di-sheet { top: calc((1 - var(--di-noted-scale)) * 50%); height: ${setup.height} !important; break-after: auto !important; outline: .3mm solid #888; }
.di-note-lines { position: absolute; left: 0; top: 0; width: 100%; height: 100%; overflow: visible; }
.di-note-lines path { fill: none; stroke: #8a6100; stroke-width: 1; stroke-dasharray: 3 2; }
.di-noted-side { position: absolute; left: calc(${(1 - NOTES_SHARE) * 100}% + 4mm); right: 6mm; top: 0; height: 100%; }
.di-noted-side > .di-margin-note { position: absolute; left: 0; right: 0; }
.di-noted-more { box-sizing: border-box; width: ${setup.width}; padding: 18mm; break-after: page; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
.di-noted-more h2 { margin: 0 0 5mm; font: 600 12pt/1.3 system-ui, sans-serif; color: #000; }
.di-noted-more .di-margin-note { margin: 0 0 4mm; }
.di-margin-note { box-sizing: border-box; padding: 0 0 0 5.5mm; font: 7.5pt/1.35 system-ui, sans-serif; color: #000; overflow-wrap: anywhere; }
.di-margin-note p { margin: 0; } .di-note-text p + p { margin-top: 1mm; }
.di-note-message + .di-note-message { margin-top: 1.5mm; padding-top: 1.5mm; border-top: .2mm solid #ccc; }
.di-note-who time { margin-left: 1.5mm; color: #555; } .di-note-state { font-weight: 700; }
.di-note-text a { color: #000; } .di-avatar, .di-sr { display: none; }
.di-note-number { position: absolute; left: 0; top: 0; }
.di-noted-more .di-margin-note { position: relative; }
.di-sheet-body { overflow: visible; }   /* a number at a line's start stands in the margin */
.di-note-number, .di-sheet [data-di-note]::after { box-sizing: border-box; min-width: 4mm; padding: 0 .8mm; border: .25mm solid #000; border-radius: 2mm; background: #fff; color: #000; font: 700 6.5pt/3.5mm system-ui, sans-serif; text-align: center; text-indent: 0; }
.di-sheet [data-di-note] { position: relative; }
.di-sheet [data-di-note]::after { content: attr(data-di-note); position: absolute; left: -2.4mm; top: -1.9mm; min-width: 3.4mm; padding: 0 .5mm; font-size: 6pt; line-height: 2.9mm; }
.di-sheet mark.di-comment-mark { background: #fff3c4; color: inherit; border-bottom: .25mm solid #8a6100; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.di-sheet mark.di-comment-quiet { background: none; border: 0; }
`;

/**
 * Put notes beside the printed pages in `into` (a .di-sheets of .di-sheet, styled and laid out). `thread(id)` gives a
 * thread, or null. Resolves to how many threads are on the paper. Each has a number, by its words and on its note.
 */
export function notePages(into, bridge, thread) {
  const doc = into.ownerDocument, done = new Set();
  const make = (tag, props = {}, kids = []) => doc.importNode(bridge.el(tag, props, kids), true);
  let number = 0;
  frameSheets(into);
  for (const [i, sheet] of [...into.querySelectorAll('.di-sheet')].entries()) {
    for (const m of sheet.querySelectorAll('.di-comment-mark, .di-comment-point')) for (const a of ['tabindex', 'role', 'aria-label']) m.removeAttribute(a);
    const page = sheet.parentElement, side = make('div', { class: 'di-noted-side' }), lines = linesNode(doc);
    page.append(lines, side);
    const here = shownIds(sheet).filter(({ id }) => !done.has(id) && thread(id)), box = page.getBoundingClientRect();
    const notes = here.map(({ id, mark }) => {
      done.add(id);
      mark.dataset.diNote = String(++number);
      const node = doc.importNode(noteNode(bridge, thread(id), { full: true, number }), true);
      side.append(node);
      const first = mark.getClientRects()[0] || mark.getBoundingClientRect();
      return { id, node, at: first.top - box.top, from: { x: first.right - box.left, y: first.bottom - box.top }, height: node.getBoundingClientRect().height };
    });
    // As many as the page has room for, in order; the rest on a page of their own after it, whole.
    const top = 30, bottom = box.height - 30, gap = 10;
    let used = 0, fit = 0;
    while (fit < notes.length && used + notes[fit].height <= bottom - top) used += notes[fit++].height + gap;
    const tops = stackNotes(notes.slice(0, fit), { gap, top, bottom });
    notes.slice(0, fit).forEach((n, k) => n.node.style.setProperty('top', `${tops[k]}px`));
    const edge = sheet.getBoundingClientRect().right - box.left, left = side.getBoundingClientRect().left - box.left;
    drawLines(lines, notes.slice(0, fit).map((n, k) => ({ id: n.id, d: linePath(n.from, edge, { x: left - 3, y: tops[k] + 7 }) })));
    if (fit < notes.length) page.after(make('div', { class: 'di-noted-more' }, [bridge.el('h2', { text: `Comments on page ${sheet.dataset.page || i + 1}, continued` })])), page.nextSibling.append(...notes.slice(fit).map(n => n.node));
  }
  return done.size;
}
