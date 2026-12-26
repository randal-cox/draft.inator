// draft.inator: aligned text. Lines set centered, flush right, or flush left: a title page, a dedication, an address,
// a signature. Markdown has no way to say it, so it is a block in the shared tag language, in the shape of the other
// paired blocks ({box …} … {box end}, {header right} … {header end}): an opening line with the side as its head word,
// the article's own Markdown, and an end line, each line of its own, at the top level, outside code.
//
//   {align center}
//   **The Fen Road**
//
//   A module for four players
//   {align end}
//
// The head is left, center (US spelling, the only one), or right; justify isn't one (Randal, 26 Dec
// 2026: not asked for). Left is the page's usual alignment: it says so inside a box or a section that isn't, and an
// import never writes it. Options after `|` (none are read yet; `comment:` and any others) are kept as written.
//
// Round-trip safety: every line is kept byte for byte; writeAlignOpen() changes only the head word, in place. A head
// this doesn't know (`{align justify}`) is still a block, kept as written and reported, and its text is drawn as usual,
// so a page written for a later version reads sensibly here. Blocks don't nest; a box may hold one, and one may hold a
// box, but a block that starts inside a box and ends outside it (or the other way round) is a problem, and stays text.
// Pure: no window, no document; Node, a Worker, and the browser alike (docs/data-contract.md, "Aligned text").

import { codeFinder, fenceMarks, containerMarks } from './code.js';
import { splitSegments, decodeValue, boxInsert, boxUnwrap } from './box.js';
import { explainAlign } from './explain.js';

export const TAG = 'align';
/** The sides, as written by draft (center, as CSS and HTML spell it), with how each is said. */
export const SIDES = Object.freeze([
  { id: 'left', label: 'Left', said: 'left-aligned' },
  { id: 'center', label: 'Center', said: 'centered' },
  { id: 'right', label: 'Right', said: 'right-aligned' }
]);
const SIDE = { left: 'left', center: 'center', right: 'right' };
/** The end line. */
export const ALIGN_END = '{align end}';

// A block line: up to three spaces, "{", optional white space, the tag word, then a space, a |, or the closing brace.
const LINE_START = /^( {0,3})\{[ \t]*align(?=[ \t|}])/;
const blankLine = s => !s.trim();

// The index after a balanced {…} starting at s[i] (a backslash skips the next character), or -1. Within one line.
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

/**
 * Read one line as an align line, or null when it isn't one. Returns { type: 'open' | 'end', raw, lead, segments,
 * head (as written), side ('left', 'center', 'right', or '' for a head this doesn't know), options, problems }.
 * Each option is { key, raw (the segment, trimmed), index (its segment), value, quoted }: all kept, none read yet.
 */
export function readAlignLine(line) {
  const m = LINE_START.exec(line);
  if (!m) return null;
  const open = m[1].length, wordEnd = m[0].length;
  const close = braceEnd(line, open);
  if (close < 0 || line.slice(close).trim() !== '') return null;
  const body = line.slice(wordEnd, close - 1), lead = line.slice(open + 1, wordEnd - TAG.length);
  const segments = splitSegments(body), problems = [];
  const first = segments[0].trim();
  const asOption = /^[A-Za-z][A-Za-z0-9_-]*:/.test(first);
  const head = asOption ? '' : first;
  if (head === 'end') {
    if (segments.length > 1) problems.push('{align end} takes no options; they are kept as written.');
    return { type: 'end', raw: line, lead, segments, head, side: '', options: [], problems };
  }
  const side = SIDE[head] || '';
  if (!side) problems.push(head
    ? `“${head}” isn't a side text can be aligned to here (left, center, or right). It's kept as written, and the text is drawn as usual.`
    : 'An align line needs a side: {align left}, {align center}, or {align right}. It\'s kept as written, and the text is drawn as usual.');
  const options = [];
  segments.forEach((seg, index) => {
    if (index === 0 && !asOption) return;
    const t = seg.trim();
    if (!t) { if (index > 0) problems.push('An empty option (two | together) is kept as written.'); return; }
    const kv = /^([A-Za-z][A-Za-z0-9_-]*):([\s\S]*)$/.exec(t);
    if (!kv) { options.push({ key: null, raw: t, index }); return; }
    const d = decodeValue(kv[2]);
    options.push({ key: kv[1], raw: t, index, value: d.value, quoted: d.quoted });
    if (d.error) problems.push(`${kv[1]}: ${d.error}`);
  });
  return { type: 'open', raw: line, lead, segments, head, side, options, problems };
}

/** A problem located in the text: { code, start, end, at, line, column, message } (line and column from 1). */
function located(text, start, end, message) {
  const before = text.slice(0, start), line = (before.match(/\n/g) || []).length + 1;
  return { code: 'align', start, end, at: start, line, column: start - (before.lastIndexOf('\n') + 1) + 1, message };
}

/** Does the text have anything that may be an align line? Cheap. */
export const hasAligns = text => /\{[ \t]*align[ \t|}]/.test(String(text ?? ''));

/**
 * Every align block in a text, outside code, and every problem, as findBoxes finds boxes: one pass over the block
 * lines; blocks don't nest; an opening line inside a quote or a list item is text.
 * @param {string} text
 * @param {{ boxes?: Array<{ open: { start, end }, close: { start, end } }> }} [o]  The text's boxes (findBoxes), so a
 *   block that crosses a box's edge is refused (it would tangle the page's HTML).
 * @returns {{ aligns: Array<{ start, end, raw, side, open: { start, end, line }, close: { start, end, raw },
 *   inner: { start, end } }>, problems: Array<{ start, end, line, column, message }> }}
 */
export function findAligns(text, { boxes = [] } = {}) {
  text = String(text ?? '');
  const aligns = [], problems = [];
  if (!hasAligns(text)) return { aligns, problems };
  const inCode = codeFinder(text);
  const lines = text.split('\n'), fenced = fenceMarks(lines), inside = containerMarks(lines, fenced);
  let at = 0, open = null, nested = null, refused = 0;
  for (const [i, line] of lines.entries()) {
    const start = at, end = at + line.length;
    at = end + 1;
    if (fenced[i] || !line.includes('{')) continue;
    const r = readAlignLine(line);
    const brace = start + line.indexOf('{');
    if (!r) {
      if (/^(?: {4,}|\t)/.test(line)) continue;   // perhaps indented code: no note
      for (const m of line.matchAll(/\{[ \t]*align(?=[ \t|}])/g)) {
        const a = start + m.index;
        if (inCode(a) || braceEnd(text, a) < 0) continue;
        problems.push(located(text, a, a + m[0].length, 'An align line goes on a line of its own: {align …} above the text, {align end} below it. This one is kept as text.'));
      }
      continue;
    }
    if (inCode(brace)) continue;
    if (r.type === 'end') {
      if (nested) { nested = null; continue; }
      if (!open && refused) { refused--; continue; }
      if (!open) { problems.push(located(text, brace, end, '{align end} with no {align …} line before it. It is kept as text.')); continue; }
      const o = open; open = null;
      aligns.push({ start: o.start, end, raw: text.slice(o.start, end), side: o.line.side, open: { start: o.start, end: o.end, line: o.line },
        close: { start, end, raw: line }, inner: { start: Math.min(o.end + 1, start), end: start } });
      for (const p of o.line.problems) problems.push(located(text, o.brace, o.end, p));
      continue;
    }
    if (!open && inside[i]) {
      problems.push(located(text, brace, end, `This align line is inside the ${inside[i] === 'quote' ? 'quote' : 'list item'} above it. Aligned text goes at the top level: put a blank line before it${inside[i] === 'quote' ? '' : ' and take out its indent'}, or put the whole ${inside[i] === 'quote' ? 'quote' : 'list'} inside the block. It is kept as text.`));
      refused++;
      continue;
    }
    if (open) {
      problems.push(located(text, brace, end, 'Aligned text can\'t go inside other aligned text. End the first block ({align end}) before starting the next.'));
      nested = { start, end };
      continue;
    }
    open = { start, end, line: r, brace };
  }
  if (nested) problems.push(located(text, nested.start, nested.end, 'This align block inside another is never closed.'));
  if (open) problems.push(located(text, open.brace, open.end, 'This align block is never closed: add {align end} on a line of its own after its text. Until then it is shown as text.'));
  // A block and a box must nest, one wholly inside the other, or not touch.
  const kept = aligns.filter(a => {
    const crosses = boxes.some(b => {
      const aIn = a.open.start > b.open.end && a.open.start < b.close.start, zIn = a.close.start > b.open.end && a.close.start < b.close.start;
      return aIn !== zIn;
    });
    if (crosses) problems.push(located(text, a.open.start, a.open.end, 'This align block starts inside a box and ends outside it, or the other way round. Put the whole block inside the box, or the whole box inside the block. It is kept as text.'));
    return !crosses;
  });
  return { aligns: kept, problems };
}

/** The align block whose lines (opener, text, or end) hold an offset, or null. */
export function alignAt(text, pos, options) {
  return findAligns(text, options).aligns.find(a => pos >= a.start && pos <= a.end) || null;
}

/**
 * The opening line with its side changed (`left`, `center`, or `right`), everything else as written: options,
 * `comment:`, white space, and separators. Null `was` gives a new line, `{align center}`.
 * @param {object|string|null} was  readAlignLine's result, or the line itself.
 * @param {string} side
 */
export function writeAlignOpen(was, side) {
  const want = SIDE[side];
  if (!want) throw new TypeError(`No such side: ${side} (left, center, or right).`);
  const r = typeof was === 'string' ? readAlignLine(was) : was;
  if (!r || r.type !== 'open') return `{align ${want}}`;
  if (r.side === want) return r.raw;
  const segs = [...r.segments];
  const headIsOption = r.options.some(o => o.index === 0);
  if (headIsOption) segs.unshift(` ${want} `);
  else if (!r.head) segs[0] = segs.length > 1 ? ` ${want} ` : ` ${want}`;
  else segs[0] = segs[0].replace(r.head, want);
  let body = segs.join('|');
  if (/^[^\s|]/.test(body)) body = ' ' + body;
  const indent = /^ */.exec(r.raw)[0], trail = /[ \t]*$/.exec(r.raw)[0];
  return `${indent}{${r.lead}align${body}}${trail}`;
}

/**
 * Where Format → Align puts a block: around the selection's whole lines (or the cursor's paragraph), with blank lines
 * around it as needed; in a quote or a list, around the whole of it (boxInsert's rules, box.js). Returns { start,
 * end, text, caret: [a, b], around? } (the caret, from start).
 */
export function alignInsert(value, start, end, side = 'center') {
  const v = String(value ?? '');
  let a = start, z = end;
  if (a === z) {
    // No selection: the paragraph the cursor is in, from the blank line before it to the blank line after it.
    const lines = v.split('\n');
    let at = 0, i = 0;
    for (; i < lines.length - 1 && at + lines[i].length < a; i++) at += lines[i].length + 1;
    if (!blankLine(lines[i] ?? '')) {
      let first = i, last = i;
      while (first > 0 && !blankLine(lines[first - 1])) first--;
      while (last < lines.length - 1 && !blankLine(lines[last + 1])) last++;
      const off = j => lines.slice(0, j).reduce((n, l) => n + l.length + 1, 0);
      a = off(first); z = off(last) + lines[last].length;
    }
  }
  return boxInsert(v, a, z, writeAlignOpen(null, side), { close: ALIGN_END });
}

/** What taking a block away keeps: the text inside, where it was (the two lines, later first: boxUnwrap's ranges). */
export const alignUnwrap = (value, a) => boxUnwrap(value, a);

/**
 * "No alignment": a block's two lines taken away, its text kept as written, as one replacement (one Undo step):
 * `{ start, end, text, map }`, `map(offset)` saying where an offset in the old text is in the new (a selection kept on
 * the same words). `a` is findAligns' entry.
 */
export function alignRemove(value, a) {
  const v = String(value ?? '');
  const closeEnd = v[a.close.end] === '\n' ? a.close.end + 1 : a.close.end;
  let text = v.slice(a.inner.start, a.inner.end);
  if (closeEnd === a.close.end && text.endsWith('\n')) text = text.slice(0, -1);   // the block ended the text
  const start = a.open.start, end = closeEnd, cut = a.inner.start - start;
  const map = p => (p <= start ? p : p < a.inner.start ? start : p <= a.inner.start + text.length ? p - cut : p >= end ? p - (end - start - text.length) : start + text.length);
  return { start, end, text, map };
}

// ---------- Drawing ----------
/** A block's classes: `di-align`, and `di-align-<side>` for a side this knows. */
export function alignClasses(a) { return ['di-align', ...(SIDE[a?.side] ? ['di-align-' + SIDE[a.side]] : [])]; }
/** The HTML a block's opening line becomes: `<div class="di-align di-align-center">`. A host closes it with ALIGN_CLOSE. */
export function alignOpenHTML(a) { return `<div class="${alignClasses(a).join(' ')}">`; }
export const ALIGN_CLOSE = '</div>';

/** The stylesheet for aligned text (the same rules as editor.css, "Aligned text"), for a page or paper that doesn't load it. */
export const ALIGN_CSS = `
/* Aligned text ({align …} … {align end}; align.js). The same rules are in editor.css and in align.js's ALIGN_CSS (for
   exports, paper, and Pages), and a test keeps them equal. Classes only: nothing typed in a tag becomes CSS. On paper,
   aligned paragraphs drop the first-line indent and justification, and a paragraph split between pages keeps its side. */
:where(.di-article) .di-align-left { text-align: left; }
:where(.di-article) .di-align-center { text-align: center; }
:where(.di-article) .di-align-right { text-align: right; }
:where(.di-article) .di-align-center > :is(table, figure, .di-box:not(.di-box-float-left):not(.di-box-float-right)) { margin-inline: auto; }
:where(.di-article) .di-align-right > :is(table, figure, .di-box:not(.di-box-float-left):not(.di-box-float-right)) { margin-left: auto; margin-right: 0; }
.di-paper .di-align.di-align-left :is(p, li, h1, h2, h3, h4, h5, h6) { text-align: left; text-indent: 0; }
.di-paper .di-align.di-align-center :is(p, li, h1, h2, h3, h4, h5, h6) { text-align: center; text-indent: 0; }
.di-paper .di-align.di-align-right :is(p, li, h1, h2, h3, h4, h5, h6) { text-align: right; text-indent: 0; }
.di-paper:not(.di-ragged) .di-align p.di-split { text-align-last: auto; }
`;

/** What a block is called, for chips and speech: "Align: center", "Align: justify (not known)". */
export function alignLabel(a) {
  const s = SIDES.find(x => x.id === a.side);
  return s ? `Align: ${s.label.toLowerCase()}` : `Align: ${a.open?.line?.head || 'no side'} (not known)`;
}

/** The two chips Tidy view shows for a block: its opener and its end. */
export function alignChips(a) {
  const trim = (from, to, raw) => ({ from: from + /^ */.exec(raw)[0].length, to: to - /[ \t]*$/.exec(raw)[0].length });
  const label = alignLabel(a), head = a.open.line.head;
  return [
    { ...trim(a.open.start, a.open.end, a.open.line.raw), kind: 'align', text: label, explain: explainAlign({ side: a.side, head }),
      title: `${label}: the start of aligned text. Click, or press Enter just before it, to change its side.` },
    { ...trim(a.close.start, a.close.end, a.close.raw), kind: 'align-end', text: 'End of align', explain: explainAlign({ side: a.side, head, end: true }),
      title: 'The end of aligned text. Click, or press Enter just before it, to change its side.' }
  ];
}
