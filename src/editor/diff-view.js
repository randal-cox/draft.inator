// draft.inator: drawing a comparison of two texts, shared by the Versions panel (versions-panel.js) and Tools →
// Compare versions… (history-panels.js), so both read the same way: unchanged paragraphs folded, changed ones word by
// word with <del> and <ins> (screen readers say "deleted" and "inserted", not only colour), paragraphs added, removed,
// and moved flagged in words, and Next change and Previous change between them. Inline (one column) or side by side
// (the older text on the left, the newer on the right). Plain browser JavaScript; no inline handlers.
//
// It draws blocks, not texts: compareVersions's (versions.js) or compare's (merge.js, through fromCompare), each
// { type: 'same' | 'changed' | 'del' | 'ins' | 'moved' | 'moved-from', text?, parts?, spacing?, notes? }.
// `notes`: a changed tag said in words ("Figure 2 (wave): frequency 2 → 3"), from tag-options.js, shown above the
// paragraph's word-by-word change, since a marker is compared whole and its raw text says little on its own.

import { tagChanges, describeTagChange, tagsIn } from './tag-options.js';
import { numberDocument } from './numbering.js';
import { anchorChip } from './comments.js';

function el(tag, attrs = {}, kids = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') n.append(...commentChipNodes(v));
    else if (k === 'class') n.className = v;
    else if (v === true) n.setAttribute(k, '');
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  for (const kid of [].concat(kids)) if (kid) n.append(kid);
  return n;
}

/**
 * A stretch of compared text as DOM nodes, each comment anchor ({comment id:…}, {comment end | id:…}, {comment point
 * | id:…}) a small chip ("Comment", "end", "point", its id in the title), like Tidy view's, so anchors don't read as
 * raw tags in a comparison. Other text stays text.
 * @param {string} text
 * @returns {Node[]}
 */
export function commentChipNodes(text) {
  const s = String(text ?? '');
  if (!/\{[ \t\n]*comment/.test(s)) return [document.createTextNode(s)];
  const out = [];
  let at = 0;
  for (const t of tagsIn(s)) {
    const c = t.word === 'comment' && anchorChip(t.tag);
    if (!c) continue;
    if (t.start > at) out.push(document.createTextNode(s.slice(at, t.start)));
    const words = { start: 'Comment', end: 'end', point: 'Comment' }[c.kind];
    out.push(el('span', { class: 'di-v-chip di-v-comment di-v-comment-' + c.kind, title: `${c.kind === 'end' ? 'The end of the comment' : c.kind === 'point' ? 'A comment at a point' : 'The start of the comment'} ${c.id}`, text: words }));
    at = t.end;
  }
  if (at < s.length) out.push(document.createTextNode(s.slice(at)));
  return out;
}

/**
 * What happened to the comment threads (comments.js threadChanges), drawn above a comparison: a heading and a list,
 * each entry's new words after it. Nothing (the container emptied and hidden) when nothing changed.
 * @param {HTMLElement} container
 * @param {Array<{ kind: string, text: string, detail?: string }>} list
 */
export function renderThreadChanges(container, list) {
  container.replaceChildren();
  container.hidden = !list.length;
  if (!list.length) return;
  container.append(el('h3', { class: 'di-v-threads-h', text: 'Comments' }),
    el('ul', { class: 'di-v-threads' }, list.map(c => el('li', { class: 'di-v-thread di-v-thread-' + c.kind },
      [el('span', { text: c.text }), c.detail && el('span', { class: 'di-v-thread-words', text: ` “${c.detail}”` })]))));
}

/** The Versions panel's words: a version against the current text. */
export const VERSION_LABELS = Object.freeze({
  del: 'Paragraph only in this version', ins: 'Paragraph only in the current text',
  moved: 'Moved here since this version', movedFrom: 'Was here in this version (moved)',
  older: 'This version', newer: 'The current text'
});

/**
 * A changed marker's option changes in words, for a block's parts (a marker is one part, removed whole and added whole):
 * "Figure 2 (wave): frequency 2 → 3". `numberOf(parsed)` gives a figure's number, when known.
 * @param {Array<{ type: string, text: string }>} parts
 * @param {{ numberOf?: Function }} [o]
 * @returns {string[]}
 */
export function partNotes(parts, { numberOf } = {}) {
  const notes = [];
  for (let n = 0; n + 1 < parts.length; n++) {
    if (parts[n].type !== 'del' || parts[n + 1].type !== 'ins') continue;
    for (const c of tagChanges(parts[n].text, parts[n + 1].text)) notes.push(describeTagChange(c.diff, { number: numberOf ? numberOf(c.diff.after) : null }));
  }
  return notes;
}

/**
 * compare()'s result (merge.js) as blocks this module draws: the text of each block filled in from `a` and `b`, and a
 * changed tag's options said in words (`notes`), its figure numbered as in `b`.
 * @param {object} r  compare(a, b)
 */
export function fromCompare(r, a, b) {
  let numbers = null;
  const numberOf = parsed => {
    const label = parsed.items[0]?.options.find(o => o.key === 'label')?.value;
    if (!label) return null;
    if (!numbers) { try { numbers = numberDocument(b).numbers; } catch { numbers = new Map(); } }
    return numbers.get(label) ?? null;
  };
  const withNotes = (block, parts) => {
    const notes = partNotes(parts, { numberOf });
    return notes.length ? { ...block, notes } : block;
  };
  return r.blocks.map(x => {
    if (x.type === 'same') return { type: 'same', text: b.slice(x.b[0], x.b[1]), ...(x.spacing ? { spacing: true } : {}) };
    if (x.type === 'changed') return withNotes({ type: 'changed', parts: x.parts.map(p => ({ type: p.type, text: p.text })) }, x.parts);
    if (x.type === 'moved') return withNotes({ type: 'moved', text: x.text, ...(x.parts ? { parts: x.parts.map(p => ({ type: p.type, text: p.text })) } : {}), ...(x.spacing ? { spacing: true } : {}) }, x.parts || []);
    return { type: x.type, text: x.text };
  });
}

// A changed tag's options in words, above its paragraph's word-by-word change.
const notesOf = b => (b.notes || []).map(t => el('span', { class: 'di-v-flag di-v-opts', text: t }));

const partsInto = (node, parts, keep = ['same', 'del', 'ins']) => {
  for (const part of parts) {
    if (!keep.includes(part.type)) continue;
    node.append(...(part.type === 'same' ? commentChipNodes(part.text) : [el(part.type, { text: part.text })]));
  }
  return node;
};

/** One block, inline. */
function para(b, L) {
  if (b.type === 'same') return el('p', { class: 'di-v-same' + (b.spacing ? ' di-v-spacing' : '') }, [...commentChipNodes(b.text), b.spacing && el('span', { class: 'di-v-flag', text: ' (spacing changed)' })]);
  if (b.type === 'changed') {
    const p = partsInto(el('p', { class: 'di-v-changed', 'data-change': '', tabindex: '-1' }), b.parts);
    p.prepend(...notesOf(b));
    return p;
  }
  if (b.type === 'del') return el('div', { class: 'di-v-para di-v-del', 'data-change': '', tabindex: '-1' }, [el('span', { class: 'di-v-flag', text: L.del }), el('del', { text: b.text })]);
  if (b.type === 'ins') return el('div', { class: 'di-v-para di-v-ins', 'data-change': '', tabindex: '-1' }, [el('span', { class: 'di-v-flag', text: L.ins }), el('ins', { text: b.text })]);
  if (b.type === 'moved') return el('div', { class: 'di-v-para di-v-moved', 'data-change': '', tabindex: '-1' }, [
    el('span', { class: 'di-v-flag', text: L.moved + (b.parts ? ' (and changed)' : b.spacing ? ' (spacing changed)' : '') }), ...notesOf(b),
    b.parts ? partsInto(el('p'), b.parts) : el('p', { text: b.text })]);
  return el('div', { class: 'di-v-para di-v-moved-from' }, [el('span', { class: 'di-v-flag', text: L.movedFrom }), el('p', { text: b.text })]);
}

/**
 * Draw blocks into `container`, one column: unchanged paragraphs fold in runs of three or more ("12 unchanged
 * paragraphs"); every change has `data-change` and can take the focus.
 * @param {HTMLElement} container
 * @param {Array<object>} blocks
 * @param {object} [labels]  VERSION_LABELS by default.
 */
export function renderInline(container, blocks, labels = VERSION_LABELS) {
  const L = { ...VERSION_LABELS, ...labels };
  container.replaceChildren();
  let same = [];
  const foldSame = () => {
    if (!same.length) return;
    if (same.length < 3) for (const b of same) container.append(para(b, L));
    else {
      container.append(para(same[0], L));
      const mid = same.slice(1, -1);
      container.append(el('details', { class: 'di-v-fold' }, [el('summary', { text: `${mid.length} unchanged paragraph${mid.length === 1 ? '' : 's'}` }), ...mid.map(b => para(b, L))]));
      container.append(para(same[same.length - 1], L));
    }
    same = [];
  };
  for (const b of blocks) {
    if (b.type === 'same') { same.push(b); continue; }
    foldSame();
    container.append(para(b, L));
  }
  foldSame();
}

/**
 * Draw blocks side by side: a table of rows, the older text on the left and the newer on the right (a real table,
 * with column headers, so a screen reader says which side each cell is). Unchanged runs fold as inline; a paragraph
 * only on one side leaves the other cell empty, and says so.
 */
export function renderSideBySide(container, blocks, labels = VERSION_LABELS) {
  const L = { ...VERSION_LABELS, ...labels };
  container.replaceChildren();
  const body = el('tbody');
  const table = el('table', { class: 'di-diff-sbs' }, [
    el('thead', {}, [el('tr', {}, [el('th', { scope: 'col', text: L.older }), el('th', { scope: 'col', text: L.newer })])]), body]);
  const cell = (kids, change) => el('td', change ? { 'data-change': '', tabindex: '-1' } : {}, kids);
  const none = text => el('span', { class: 'di-v-flag', text });
  const row = (left, right, cls = '') => body.append(el('tr', cls ? { class: cls } : {}, [left, right]));
  const sameRow = b => row(cell([el('p', { class: 'di-v-same', text: b.text })]), cell([el('p', { class: 'di-v-same', text: b.text }), b.spacing && none('(spacing changed)')]));
  let same = [];
  const foldSame = () => {
    if (!same.length) return;
    if (same.length < 3) same.forEach(sameRow);
    else {
      sameRow(same[0]);
      const mid = same.slice(1, -1);
      const d = el('details', { class: 'di-v-fold' }, [el('summary', { text: `${mid.length} unchanged paragraph${mid.length === 1 ? '' : 's'}` })]);
      const inner = el('table', { class: 'di-diff-sbs di-diff-inner' }, [el('tbody', {}, mid.map(b => el('tr', {}, [el('td', {}, [el('p', { class: 'di-v-same', text: b.text })]), el('td', {}, [el('p', { class: 'di-v-same', text: b.text })])])))]);
      d.append(inner);
      body.append(el('tr', { class: 'di-diff-foldrow' }, [el('td', { colspan: '2' }, [d])]));
      sameRow(same[same.length - 1]);
    }
    same = [];
  };
  for (const b of blocks) {
    if (b.type === 'same') { same.push(b); continue; }
    foldSame();
    if (b.type === 'changed') row(cell([partsInto(el('p'), b.parts, ['same', 'del'])]), cell([...notesOf(b), partsInto(el('p'), b.parts, ['same', 'ins'])], true), 'di-diff-changed');
    else if (b.type === 'del') row(cell([el('del', { class: 'di-diff-block', text: b.text })], true), cell([none(L.del)]), 'di-diff-del');
    else if (b.type === 'ins') row(cell([none(L.ins)]), cell([el('ins', { class: 'di-diff-block', text: b.text })], true), 'di-diff-ins');
    else if (b.type === 'moved') row(cell([none(L.moved)]), cell([none(L.moved + (b.parts ? ' (and changed)' : '')), ...notesOf(b), b.parts ? partsInto(el('p'), b.parts, ['same', 'ins']) : el('p', { text: b.text })], true), 'di-diff-moved');
    else row(cell([none(L.movedFrom), el('p', { text: b.text })]), cell([]), 'di-diff-moved-from');
  }
  foldSame();
  container.append(table);
}

/**
 * Move to the next (step 1) or previous (−1) change in `container`, opening a fold if it is in one. Returns
 * { at, of } (at is −1 when there are none), for the caller to say.
 */
export function moveToChange(container, at, step) {
  const all = [...container.querySelectorAll('[data-change]')];
  if (!all.length) return { at: -1, of: 0 };
  const next = ((at < 0 && step < 0 ? 0 : at) + step + all.length) % all.length;
  const t = all[next];
  t.closest('details')?.setAttribute('open', '');
  t.focus({ preventScroll: true }); t.scrollIntoView?.({ block: 'nearest' });   // never scrolls the page (a dialog over the list stays put)
  return { at: next, of: all.length };
}
