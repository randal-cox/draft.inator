// draft.inator: moving a chip (Tidy view's drag, and Alt+Shift+Arrow). A chip is a stretch of text shown compactly:
// a citation, maths, a reference, a footnote, or, on lines of their own, a box's opener or end, a break, a figure, a
// table. Moving one moves its text byte for byte, options and all; the only other bytes that change are a single space
// added or taken away beside it (so it doesn't glue to a word, or leave two spaces behind), or, for a block on lines of
// its own, the blank line that keeps it a paragraph. So nothing a block reads or writes changes: the round-trip rule is
// untouched. The result is one replacement, so a move is one transaction and one Undo step.
//
// Pure: no window, no document. tidy.js calls it while dragging and for the keyboard; Node tests it.

import { findBoxes } from './box.js';
import { codeFinder } from './code.js';

/** Chips that sit on lines of their own and move as whole lines. */
export const LINE_KINDS = Object.freeze(['box', 'box-end', 'break', 'figure', 'table']);
// Of those, the ones that are paragraphs of their own (blank lines around); a box's two lines hug its text instead.
const PARAGRAPH_KINDS = new Set(['break', 'figure', 'table', 'whole-box']);

// Chips that hug what's before them, with no space: a footnote's mark. (Another footnote's mark may follow at once.)
const GLUED = new Set(['footnote']);
const GLUED_NEXT = /\[/;
const WORD = /[\p{L}\p{N}_'’-]/u;
const CLOSING = /[.,;:!?)\]}”’»…]/;
const OPENING = /[(\[{“‘«"'/—–]/;
const isWord = ch => !!ch && WORD.test(ch);

const lineStart = (t, at) => t.lastIndexOf('\n', at - 1) + 1;
const lineEnd = (t, at) => { const z = t.indexOf('\n', at); return z < 0 ? t.length : z; };
const blank = (t, at) => t.slice(lineStart(t, at), lineEnd(t, at)).trim() === '';

/** Does this chip move as whole lines? (Its kind is a line kind, and nothing else shares its lines.) */
export function isLineChip(text, chip) {
  if (!chip || !LINE_KINDS.includes(chip.kind)) return false;
  const t = String(text);
  return t.slice(lineStart(t, chip.from), chip.from).trim() === '' && t.slice(chip.to, lineEnd(t, chip.to)).trim() === '';
}

// The lines a line chip (or a whole box) covers: [start of its first line, end of its last line).
function linesOf(t, chip) { return [lineStart(t, chip.from), lineEnd(t, chip.to)]; }

// The line ranges no line may be put inside: other cards and blocks' lines (a table's rows), fenced code.
function lineSpans(t, chips, self) {
  return (chips || []).filter(c => c !== self && !(c.from === self?.from && c.to === self?.to) && isLineChip(t, c)).map(c => linesOf(t, c));
}

/**
 * Where a dragged inline chip would land if let go at `pos`: never inside a word (the nearer end of it), never inside
 * another chip (its nearer edge), never on a line that is a box, break, figure, or table, and never in code. Null when
 * there's nowhere to drop near `pos`.
 * @param {string} text
 * @param {number} pos  Where the pointer is, as an offset in the text.
 * @param {{ chips?: Array<{from: number, to: number, kind: string}>, chip?: {from: number, to: number} }} [o]
 */
export function inlineTarget(text, pos, { chips = [], chip = null } = {}) {
  const t = String(text);
  let p = Math.max(0, Math.min(t.length, pos));
  for (const c of chips) if (p > c.from && p < c.to) p = p - c.from <= c.to - p ? c.from : c.to;
  if (isWord(t[p - 1]) && isWord(t[p]) && !chips.some(c => c.from === p || c.to === p)) {
    let a = p, z = p;
    while (a > 0 && isWord(t[a - 1])) a--;
    while (z < t.length && isWord(t[z])) z++;
    p = p - a < z - p ? a : z;
  }
  if (chip && p > chip.from && p < chip.to) p = chip.from;
  const ls = lineStart(t, p);
  if (chips.some(c => c !== chip && isLineChip(t, c) && p >= lineStart(t, c.from) && p <= lineEnd(t, c.to))) return null;
  if (/^ {0,3}(```|~~~)/.test(t.slice(ls, lineEnd(t, p)))) return null;
  const inCode = codeFinder(t);
  if (p > 0 && inCode(p - 1) && inCode(p)) return null;
  return p;
}

// Every place a line chip could go: the start of a line, or the end of the text. A box's lines may go between any two
// lines (they hug the text they enclose); a paragraph block (a break, a figure, a table, a whole box) only between
// paragraphs. Neither inside another block's lines (a table's rows) or a fence.
function lineGaps(t, chip, chips, kind) {
  const spans = lineSpans(t, chips, chip);
  const fences = [];
  { const lines = t.split('\n'); let at = 0, open = null;
    for (const l of lines) { if (/^ {0,3}(```|~~~)/.test(l)) { if (open == null) open = at; else { fences.push([open, at + l.length]); open = null; } } at += l.length + 1; }
    if (open != null) fences.push([open, t.length]); }
  const inside = g => spans.some(([a, z]) => g > a && g <= z) || fences.some(([a, z]) => g > a && g <= z);
  const lineChipAt = g => spans.some(([a, z]) => g === a || g === z + 1);
  const gaps = [];
  for (let g = 0; g <= t.length; g = t.indexOf('\n', g) < 0 ? t.length + 1 : t.indexOf('\n', g) + 1) {
    if (g > t.length) break;
    if (inside(g)) continue;
    if (PARAGRAPH_KINDS.has(kind)) {
      const atStart = g === 0, prevBlank = g > 0 && blank(t, g - 1), hereBlank = g < t.length && blank(t, g);
      if (!(atStart || g === t.length || prevBlank || hereBlank || lineChipAt(g) || (g > 0 && spans.some(([, z]) => g === z + 1)))) continue;
    }
    gaps.push(g);
  }
  if (!t.endsWith('\n') && gaps[gaps.length - 1] !== t.length) gaps.push(t.length);
  return gaps;
}

/**
 * Where a dragged line chip (or a whole box, `whole`) would land if let go at `pos`: the nearest gap between lines (a
 * box's lines), or between paragraphs (a break, a figure, a table, a whole box). Null when there is none.
 * @param {string} text
 * @param {number} pos
 * @param {{ chip: {from: number, to: number, kind: string}, chips?: Array, whole?: boolean }} o
 */
export function lineTarget(text, pos, { chip, chips = [], whole = false }) {
  const t = String(text);
  const self = whole ? wholeBox(t, chip) || chip : chip;
  const gaps = lineGaps(t, self, chips, whole ? 'whole-box' : chip.kind);
  if (!gaps.length) return null;
  // The nearer edge of the line under the pointer, then the gap nearest that.
  const ls = lineStart(t, pos), le = lineEnd(t, pos);
  const edge = pos - ls <= le - pos ? ls : Math.min(t.length, le + 1);
  let best = null;
  for (const g of gaps) if (best == null || Math.abs(g - edge) < Math.abs(best - edge)) best = g;
  return best;
}

// The box an opener (or end) chip belongs to, as a chip covering all its lines.
function wholeBox(t, chip) {
  const b = findBoxes(t).boxes.find(x => (chip.from >= x.open.start && chip.from <= x.open.end) || (chip.from >= x.close.start && chip.from <= x.close.end));
  return b ? { from: b.start, to: b.end, kind: 'whole-box' } : null;
}

// One replacement for the change from `a` to `b`: what they don't share at either end.
function oneChange(a, b) {
  let s = 0;
  const n = Math.min(a.length, b.length);
  while (s < n && a[s] === b[s]) s++;
  let e = 0;
  while (e < n - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  return { from: s, to: a.length - e, insert: b.slice(s, b.length - e) };
}

const BOX_WORDS = {
  box: 'A box’s start has to stay above its end, or the box would be turned inside out. To move the box with its text, hold Alt (Option) as you drop.',
  'box-end': 'A box’s end has to stay below its start, or the box would be turned inside out.',
  inside: 'A box can’t go inside another box.'
};

/**
 * Move a chip's text to `target` (an offset in the text as it is now, from inlineTarget or lineTarget).
 * @param {string} text
 * @param {{from: number, to: number, kind: string}} chip
 * @param {number} target
 * @param {{ chips?: Array, whole?: boolean }} [o]  `whole`: a box's opener (or end) brings its text and other line.
 * @returns {null | { refused: string } | { text: string, changes: Array<{from: number, to: number, insert: string}>,
 *   from: number, to: number, line: boolean }}  Null when nothing would change. `from` and `to`: where the chip's text
 *   is afterwards. `changes`: one replacement (one transaction) turning the text into the result.
 */
export function moveChip(text, chip, target, { chips = [], whole = false } = {}) {
  const t = String(text);
  if (target == null || !chip || !(chip.to > chip.from)) return null;
  const line = whole || isLineChip(t, chip);
  let out, at, len;
  if (!line) {
    const tag = t.slice(chip.from, chip.to);
    // Take it out with a space, when leaving it would double one or put one before punctuation or a line's end.
    let rs = chip.from, re = chip.to;
    const b = t[rs - 1], a = t[re];
    if (b === ' ' && (a === ' ' || a == null || a === '\n' || CLOSING.test(a))) rs--;
    else if (a === ' ' && (b == null || b === '\n' || OPENING.test(b))) re++;
    const rest = t.slice(0, rs) + t.slice(re);
    let p = target <= rs ? target : target >= re ? target - (re - rs) : rs;
    const before = rest[p - 1], after = rest[p];
    // A footnote's mark hugs the word or full stop before it ("water.[^1]"), as footnotes are written: no space before.
    const glued = GLUED.has(chip.kind);
    const pre = !glued && before != null && !/\s/.test(before) && !OPENING.test(before) ? ' ' : '';
    const post = after != null && !/\s/.test(after) && !CLOSING.test(after) && !(glued && GLUED_NEXT.test(after)) ? ' ' : '';
    out = rest.slice(0, p) + pre + tag + post + rest.slice(p);
    at = p + pre.length; len = tag.length;
  } else {
    const self = whole ? wholeBox(t, chip) : chip;
    if (!self) return null;
    const kind = whole ? 'whole-box' : chip.kind;
    const [ls, le] = linesOf(t, self);
    const block = t.slice(ls, le);
    if (target > ls && target <= le) return null;   // inside itself
    let rs = ls, re = le;
    if (PARAGRAPH_KINDS.has(kind)) {
      // Its line ending, and a blank line, so the paragraphs either side are one blank line apart again.
      if (t[re] === '\n') re++;
      if (t[re] === '\n' && (ls === 0 || t.slice(ls - 2, ls) === '\n\n')) re++;
      if (re >= t.length && ls > 0) { rs = t[le] === '\n' ? (t.slice(ls - 2, ls) === '\n\n' ? ls - 1 : ls) : ls - (t.slice(ls - 2, ls) === '\n\n' ? 2 : 1); re = t.length; }
    } else if (t[re] === '\n') re++;
    else if (ls > 0) rs = ls - 1;
    const rest = t.slice(0, rs) + t.slice(re);
    let p = target <= rs ? target : target >= re ? target - (re - rs) : rs;
    if (p > rest.length) p = rest.length;
    const before = rest.slice(0, p), after = rest.slice(p);
    let insert;
    if (PARAGRAPH_KINDS.has(kind)) {
      const pre = !before ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
      const post = !after ? (before.endsWith('\n') || !before ? '\n' : '') : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
      insert = pre + block + post;
      at = p + pre.length;
    } else if (!after && before && !before.endsWith('\n')) { insert = '\n' + block; at = p + 1; }
    else { insert = block + '\n'; at = p; }
    out = before + insert + after;
    // Where the chip itself is in what was put in (a whole box: its opener or end, as dragged).
    at += chip.from - ls; len = chip.to - chip.from;
    if (/^(box|box-end|whole-box)$/.test(kind) || chip.kind === 'box' || chip.kind === 'box-end') {
      const was = findBoxes(t), now = findBoxes(out);
      const nested = now.problems.some(x => /inside another box/.test(x.message)) && !was.problems.some(x => /inside another box/.test(x.message));
      if (now.boxes.length < was.boxes.length || now.problems.length > was.problems.length) return { refused: nested ? BOX_WORDS.inside : BOX_WORDS[chip.kind] || BOX_WORDS.inside };
    }
  }
  if (out === t) return null;
  return { text: out, changes: [oneChange(t, out)], from: at, to: at + len, line };
}

/**
 * The keyboard's move (Alt+Shift+Arrow): an inline chip one word left or right; a box's line one line up or down; a
 * break, figure, or table past the next paragraph up or down. The same result as moveChip, or null at an end (or for
 * a direction that doesn't apply: left and right for a line chip, up and down for an inline one).
 * @param {string} text
 * @param {{from: number, to: number, kind: string}} chip
 * @param {'left'|'right'|'up'|'down'} dir
 * @param {{ chips?: Array }} [o]
 */
export function stepChip(text, chip, dir, { chips = [] } = {}) {
  const t = String(text);
  const line = isLineChip(t, chip);
  if (line !== (dir === 'up' || dir === 'down')) return null;
  if (line) {
    const gaps = lineGaps(t, chip, chips, chip.kind);
    const [ls, le] = linesOf(t, chip);
    const list = dir === 'up' ? gaps.filter(g => g < ls).reverse() : gaps.filter(g => g > le);
    for (const g of list) { const r = moveChip(t, chip, g, { chips }); if (r) return r; }
    return null;
  }
  // It stops at each edge of a word (so before a full stop, too) and each edge of another chip, skipping a stop that
  // would give the same text; a blank line (a new paragraph) is as far as it goes.
  const others = chips.filter(c => !(c.from === chip.from && c.to === chip.to));
  const right = dir === 'right';
  let p = right ? chip.to : chip.from;
  while (right ? p < t.length : p > 0) {
    if (right ? t[p] === '\n' && t[p + 1] === '\n' : t[p - 1] === '\n' && t[p - 2] === '\n') return null;
    const inside = others.find(c => (right ? p >= c.from && p < c.to : p > c.from && p <= c.to));
    p = inside ? (right ? inside.to : inside.from) : p + (right ? 1 : -1);
    const edge = isWord(t[p - 1]) !== isWord(t[p]) || others.some(c => c.from === p || c.to === p);
    if (!edge || inlineTarget(t, p, { chips: others, chip }) !== p) continue;
    const r = moveChip(t, chip, p, { chips });
    if (r && !r.refused) return r;
  }
  return null;
}
