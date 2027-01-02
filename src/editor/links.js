// draft.inator: Markdown's inline links, [the lab site](https://example.org/masks "Masks"), as Tidy view shows them: the
// words stay ordinary text (so spelling, Grammarly, and Find read them), "[" is a small corner mark, and "](address)" is a small
// chip after the words, "↗". The text never changes: these are only where a link's parts are.
//
// Found by CommonMark's rules: brackets pair up, a backslash makes one plain text, an address may hold balanced
// parentheses or be written in <…>, a title is in "…", '…', or (…), and a link holds no other link (the inner one is
// the link). Left as text, with no chip: reference links ([words][label]) and their definitions, bare addresses and
// <https://…>, images, a link in code, math, a table (a card in Tidy view), an HTML tag or comment, or a {…} marker,
// one whose address runs over a line end, and one with no address yet ([words](), [words](https://)).
//
// Pure: no window, no document. test/links.test.js.

import { codeRanges } from './code.js';
import { explainLink } from './explain.js';

const PUNCT = '[!-/:-@[-`{-~]';
const ESCAPED = new RegExp(`\\\\(${PUNCT})`, 'g');
const unescape = s => s.replace(ESCAPED, '$1');
// A backslash that would be read as an escape (before punctuation, or before what closes it), doubled.
const slashes = s => s.replace(new RegExp(`\\\\(?=${PUNCT}|$)`, 'g'), '\\\\');

/** Is this an address a link can go to yet? Not when it is empty, or only its start ("https://", "mailto:"). */
export const isAddress = a => !!String(a ?? '').trim() && !/^[a-z][a-z0-9+.-]*:\/{0,2}$/i.test(String(a).trim());

// Where a {…} tag starting at `at` ends (braces nest; a blank line ends the search), or -1. Only a brace before a
// letter, "/", or "#" starts one.
const TAG = /\{\s*[a-z/#]/iy, BLANK = /\n[ \t]*(?:\n|$)/y;
function tagEnd(t, at) {
  TAG.lastIndex = at;
  if (!TAG.test(t)) return -1;
  for (let i = at, depth = 0; i < t.length; i++) {
    if (t[i] === '{') depth++;
    else if (t[i] === '}' && --depth === 0) return i + 1;
    else if (t[i] === '\n') { BLANK.lastIndex = i; if (BLANK.test(t)) return -1; }
  }
  return -1;
}
const HTML = /<!--[\s\S]*?-->|<[a-z][a-z0-9+.-]*:[^<>\s]*>|<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>/iy;
const FOOTNOTE = /\[\^[^\]\s]+\]/y;

// "(address "title")" from its "(": { end, dest: [from, to], title: [from, to]|null }, or null. All on one line.
function tail(t, at) {
  let i = at + 1;
  const gap = () => { const a = i; while (t[i] === ' ' || t[i] === '\t') i++; return i > a; };
  gap();
  const from = i;
  if (t[i] === '<') {
    for (i++; t[i] !== '>'; i++) { if (i >= t.length || t[i] === '\n' || t[i] === '<') return null; if (t[i] === '\\' && t[i + 1] !== '\n') i++; }
    i++;
  } else {
    for (let depth = 0; i < t.length && t.charCodeAt(i) > 32 && t.charCodeAt(i) !== 127; i++) {
      if (t[i] === '\\' && /[!-~]/.test(t[i + 1] || '')) i++;
      else if (t[i] === '(') depth++;
      else if (t[i] === ')' && --depth < 0) break;
    }
  }
  const dest = [from, i], spaced = gap(), close = { '"': '"', "'": "'", '(': ')' }[t[i]];
  let title = null;
  if (spaced && close) {
    const a = i;
    for (i++; t[i] !== close; i++) { if (i >= t.length || t[i] === '\n' || (close === ')' && t[i] === '(')) return null; if (t[i] === '\\' && t[i + 1] !== '\n') i++; }
    title = [a, ++i];
    gap();
  }
  return t[i] === ')' ? { end: i + 1, dest, title } : null;
}

// A line that starts something of its own: a link's words don't run on to it.
const OWN_LINE = /[ \t]*(?:\n|$)|[ \t]*(?:#{1,6}[ \t]|>|[-*+][ \t]|\d{1,9}[.)][ \t]|```|~~~|\||\{|[-=_*]{3,}[ \t]*(?:\n|$))/y;
const HEADING = /^ {0,3}#{1,6}(?:[ \t]|$)/;

/**
 * Every inline link with an address, in order.
 * @param {string} text
 * @param {{ skip?: Array<{ start: number, end: number }> }} [o]  Stretches read as something else (citations, figures,
 *   math, tables): no link starts in one or has its address in one, though one may stand in a link's words. Code, HTML,
 *   and {…} markers are found here.
 * @returns {Array<{ start: number, end: number, open: { start: number, end: number }, words: { start: number, end: number },
 *   close: { start: number, end: number }, dest: { start: number, end: number }, titleAt: { start: number, end: number }|null,
 *   address: string, title: string, raw: string }>}  `open` is "[", `close` is `](address "title")`; `address` and
 *   `title` are read (escapes undone; an entity such as &amp; stays as written).
 */
export function findLinks(text, { skip = [] } = {}) {
  const t = String(text ?? ''), out = [];
  if (!t.includes('](')) return out;
  const taken = [...codeRanges(t), ...skip.map(s => [s.start, s.end])].filter(([a, z]) => z > a).sort((a, b) => a[0] - b[0]);
  const at = (re, i) => { re.lastIndex = i; const m = re.exec(t); return m ? i + m[0].length : -1; };
  let k = 0, stack = [];   // open brackets: { at, image, off }
  for (let i = 0; i < t.length; i++) {
    while (k < taken.length && taken[k][1] <= i) k++;
    if (k < taken.length && taken[k][0] <= i) { i = taken[k][1] - 1; continue; }
    const c = t[i];
    if (c === '\\') { if (t[i + 1] !== '\n') i++; continue; }
    if (c === '\n') {
      if (at(OWN_LINE, i + 1) >= 0 || HEADING.test(t.slice(t.lastIndexOf('\n', i - 1) + 1, i))) stack = [];
      continue;
    }
    if (c === '{') { const z = tagEnd(t, i); if (z > 0) i = z - 1; continue; }
    if (c === '<') { const z = at(HTML, i); if (z > 0) i = z - 1; continue; }
    if (c === '[') {
      const note = at(FOOTNOTE, i);
      if (note > 0) { i = note - 1; continue; }
      stack.push({ at: i, image: t[i - 1] === '!' && t[i - 2] !== '\\' });
      continue;
    }
    if (c !== ']' || !stack.length) continue;
    const open = stack.pop();
    if (open.off || t[i + 1] !== '(') continue;
    const r = tail(t, i + 1);
    if (!r) continue;
    let across = false;
    for (let j = k; j < taken.length && taken[j][0] < r.end; j++) if (taken[j][1] > i) across = true;
    if (across) continue;
    if (!open.image) {
      for (const b of stack) if (!b.image) b.off = true;   // no link holds another
      const raw = t.slice(...r.dest), address = unescape(raw[0] === '<' ? raw.slice(1, -1) : raw);
      if (isAddress(address)) {
        out.push({ start: open.at, end: r.end, open: { start: open.at, end: open.at + 1 }, words: { start: open.at + 1, end: i },
          close: { start: i, end: r.end }, dest: { start: r.dest[0], end: r.dest[1] }, titleAt: r.title && { start: r.title[0], end: r.title[1] },
          address, title: r.title ? unescape(t.slice(r.title[0] + 1, r.title[1] - 1)) : '', raw: t.slice(open.at, r.end) });
      }
    }
    i = r.end - 1;
  }
  return out.sort((a, b) => a.start - b.start);
}

/** The link the selection is in: in its words or its address, or exactly the whole link. */
export const linkAt = (links, a, z = a) => links.find(l => (a > l.start && z < l.end) || (a === l.start && z === l.end)) || null;

/**
 * Tidy view's two chips for each link: "[" (`quiet`: a thin mark, passed over by Enter and Backspace) and the address
 * after the words. Each names the other as its `pair`, so neither is ever left alone (tidy.js), and both are `fixed`:
 * half a link can't be moved.
 */
export function linkChips(text, links = findLinks(text)) {
  return links.flatMap(l => {
    const a = { from: l.open.start, to: l.open.end }, z = { from: l.close.start, to: l.close.end };
    const words = String(text).slice(l.words.start, l.words.end), name = `Link to ${l.address}`;
    return [{ ...a, kind: 'link-open', text: '', fixed: true, quiet: true, pair: z, title: `Start of a link to ${l.address}` },
      { ...z, kind: 'link', text: '↗', fixed: true, pair: a, explain: explainLink({ words, address: l.address, title: l.title }),
        title: `${name}. Click, or press Enter just before it, to change it.` }];
  });
}

const balanced = s => { let d = 0; for (const c of s) { if (c === '(') d++; else if (c === ')' && --d < 0) return false; } return d === 0; };

/** An address as Markdown writes it: as it is where it can be, in <…> with a space in it (or `angle`), escapes added. */
export function writeAddress(address, angle = false) {
  const a = String(address ?? '').replace(/[\r\n\t]+/g, ' ').trim(), s = slashes(a);
  if (angle || /\s/.test(a)) return `<${s.replace(/[<>]/g, '\\$&')}>`;
  return (balanced(a) ? s : s.replace(/[()]/g, '\\$&')).replace(/^</, '\\<');
}
function writeTitle(title, quote = '"') {
  const s = slashes(String(title).replace(/\s+/g, ' ').trim());
  return quote === '(' ? `(${s.replace(/[()]/g, '\\$&')})` : quote + s.replaceAll(quote, '\\' + quote) + quote;
}

/**
 * A link's `](address "title")` with a new address or title: only what changed is written again, the rest kept byte
 * for byte (so the same address and title give the same text back).
 * @param {object} link  One of findLinks'.
 * @param {{ address?: string, title?: string }} next
 */
export function writeLinkEnd(link, { address = link.address, title = link.title } = {}) {
  const cut = (a, z) => link.raw.slice(a - link.start, z - link.start), { close, dest, titleAt } = link;
  const same = (a, b) => String(a).trim() === String(b).trim();
  const was = cut(dest.start, dest.end), to = same(address, link.address) ? was : writeAddress(address, was[0] === '<');
  const after = titleAt ? titleAt.end : dest.end;
  const said = same(title, link.title) ? cut(dest.end, after)
    : String(title).trim() ? (titleAt ? cut(dest.end, titleAt.start) : ' ') + writeTitle(title, titleAt ? cut(titleAt.start, titleAt.start + 1) : '"') : '';
  return cut(close.start, dest.start) + to + said + cut(after, close.end);
}
