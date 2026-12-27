// draft.inator: spaces and line breaks (roadmap 0.9, "Typographic chips"). Markdown's space rules hide some characters
// and throw others away; these make them visible in Tidy view, each as a small chip, and write them back exactly as
// they came in (a chip is only how a stretch of text is shown: nothing here rewrites the text). Two things, kept apart
// (Randal, 26 Dec 2026: "we mean two separate things: spaces and line breaks"):
//
// Space (across the line), one tag and two literal characters:
//   {space}, {space 3}, {space 2em}  a space Markdown won't collapse: one space, three, or 2em wide; a line may wrap
//                                    after it
//   {space 3 nobreak}                the same, and the words either side stay on one line
//   U+00A0 (a literal character)     one non-breaking space, the plain keep-together case ("p. 94", "10 km")
//   U+2009, U+202F                   a thin space, and a thin one that keeps the words together
//
// Line break (down the page), one concept whose setting is the space after it:
//   \ at the end of a line           Markdown's own line break inside a paragraph (single); two or more spaces at the
//                                    end of a line are read the same way, and kept as typed, but shown as a chip
//   {break line}                     the same single line break, spelled out (anywhere in a line)
//   {break line 1.5}, {break line 2} line spacing: the next line starts 1.5 or 2 lines down (2 is double)
//   {break line 12pt}, {break line 1em}  a single line break and that much blank space after it
//   A {break line …} alone between blank lines adds the same space between the paragraphs.
//
// Soft and non-breaking hyphens (U+00AD, U+2011) are neither: they're shown as chips too, and inserted from
// Insert ▸ Special character ▸.
//
// The literal characters pass through every Markdown renderer as they are. A host renders the tags itself: `{space …}`
// as its characters (spacesToText, before its Markdown renderer) or as a span (spaceHTML), and `{break line …}` as a
// <br> and an empty span of a height class (lineBreakHTML, LINE_BREAK_CSS; spacesToText makes a single one
// Markdown's backslash); or strips them (stripSpaces). See docs/data-contract.md, "Spaces and line breaks". Options
// after `|` are kept as written, and so is an amount or a word this doesn't know (drawn as the default, and reported).
// Pure (no window, no document): Node tests it (test/spaces.test.js). No dependencies but code.js and explain.js.

import { codeFinder } from './code.js';
import { explainTypographic } from './explain.js';

/** `{space}`, `{space 3}`, `{space 2em nobreak}`, each optionally with options after `|` (`{space 2em | comment:"x"}`). */
export const SPACE = /\{space((?:[ \t]+[^\s|{}]+)*)[ \t]*(\|[^{}\n]*)?\}/;
/** The most spaces `{space N}` draws, and the widest `{space Nem}` (in quarters of an em). */
export const MAX_SPACES = 24;
export const MAX_EM = 12;
/** The word that keeps the words either side of a `{space …}` together. */
export const NOBREAK = 'nobreak';

/** `{break line}`, `{break line 2}`, `{break line 12pt}`, anywhere in a line, with options after `|` kept as written. */
export const BREAK_LINE = /\{break[ \t]+line(?:[ \t]+([^\s|{}]+))?[ \t]*(\|[^{}\n]*)?\}/;
/** The most a line break's spacing goes to: lines (in quarters, from 1), points (whole, from 1), em (in quarters). */
export const MAX_LINES = 6;
export const MAX_PT = 72;
export const MAX_VEM = 6;
/** The line breaks offered with one click (the Line break dialog): their amount as written, and their names. */
export const LINE_SPACINGS = Object.freeze([
  Object.freeze({ id: 'single', amount: null, label: 'Single', hint: 'a new line, no space added' }),
  Object.freeze({ id: 'one-half', amount: '1.5', label: '1.5', hint: 'half a line of space after it' }),
  Object.freeze({ id: 'double', amount: '2', label: 'Double', hint: 'a blank line after it' })
]);

const NB = '\u00a0', THIN = '\u2009', NNBSP = '\u202f', WJ = '\u2060', ZWSP = '\u200b';
/** The literal characters shown as chips: their kind, a chip's words, and their name. */
export const TYPO_CHARS = Object.freeze({
  [NB]: Object.freeze({ kind: 'nbsp', words: 'nbsp', name: 'Non-breaking space' }),
  [THIN]: Object.freeze({ kind: 'thin-space', words: 'thin', name: 'Thin space' }),
  [NNBSP]: Object.freeze({ kind: 'thin-nbsp', words: 'thin nb', name: 'Thin non-breaking space' }),
  '\u00ad': Object.freeze({ kind: 'soft-hyphen', words: 'soft -', name: 'Soft hyphen' }),
  '\u2011': Object.freeze({ kind: 'nb-hyphen', words: 'nb -', name: 'Non-breaking hyphen' })
});
const CHAR_RUN = /([\u00a0\u2009\u202f\u00ad\u2011])\1*/g;

/** Insert ▸ Special character ▸: the two hyphens, each put in as its character. */
export const SPECIAL_INSERTS = Object.freeze([
  Object.freeze({ id: 'soft-hyphen', label: 'Soft hyphen', text: '\u00ad' }),
  Object.freeze({ id: 'nb-hyphen', label: 'Non-breaking hyphen', text: '\u2011' })
]);

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const NUM = /^(\d+(?:\.\d+)?|\.\d+)$/;

/**
 * A `{space …}`'s words, read: `{ count }` (`{space}` is one; `{space 3}` three spaces) or `{ em }` (`{space 2em}`, in
 * quarters of an em up to MAX_EM), `keep` (`nobreak`: the words either side stay together), and `problem` for a word
 * this doesn't know (kept as written, drawn as one space).
 * @param {string|string[]|undefined} words  The words after `space`, as written.
 */
export function spaceWidth(words) {
  const list = Array.isArray(words) ? words : String(words ?? '').split(/[ \t]+/).filter(Boolean);
  const out = { count: 1, keep: false };
  let amount = null;
  for (const w of list) {
    if (w === NOBREAK && !out.keep) { out.keep = true; continue; }
    if (amount === null && /^[1-9]\d*$/.test(w)) {
      amount = w;
      if (+w <= MAX_SPACES) out.count = +w; else return { ...out, count: 1, problem: `{space ${w}}: at most ${MAX_SPACES} spaces` };
      continue;
    }
    const m = amount === null && /^(\d+(?:\.\d+)?|\.\d+)em$/.exec(w);
    if (m) {
      amount = w;
      const em = +m[1];
      if (em > 0 && em <= MAX_EM && Number.isInteger(em * 4)) { delete out.count; out.em = em; continue; }
      return { ...out, problem: `{space ${w}}: a width in em is a quarter, a half, or three quarters of one, or whole, up to ${MAX_EM}em` };
    }
    return { ...out, count: 1, problem: `{space ${list.join(' ')}}: “${w}” isn’t a width (a number of spaces, {space 3}, or em, {space 2em}) or “${NOBREAK}”` };
  }
  return out;
}

/**
 * Every `{space …}` in a text, outside code: `{ start, end, raw, words, options, count?, em?, keep, problem? }`.
 * `words` is the words as written (a list); `options` the text after `|`, as written (or '').
 * @param {string} text
 * @param {(pos: number) => boolean} [inCode]
 */
export function findSpaces(text, inCode = codeFinder(String(text ?? ''))) {
  const t = String(text ?? ''), out = [];
  for (const m of t.matchAll(new RegExp(SPACE.source, 'g'))) {
    if (inCode(m.index)) continue;
    const words = (m[1] || '').split(/[ \t]+/).filter(Boolean);
    out.push({ start: m.index, end: m.index + m[0].length, raw: m[0], words, options: m[2] ? m[2].slice(1).trim() : '', ...spaceWidth(words) });
  }
  return out;
}

/**
 * The characters a `{space …}` stands for. N spaces are N no-break spaces, and then a zero-width space, so a line may
 * wrap after them but they never collapse; with `keep`, no zero-width space, so the words either side stay together.
 * A width in em is em, en, and four-per-em spaces; with `keep`, held together by word joiners.
 */
export function spaceChars(s = {}) {
  if (s.problem) return NB;
  if (s.em) {
    const whole = Math.floor(s.em), part = s.em - whole;
    const chars = '\u2003'.repeat(whole) + (part === 0.25 ? '\u2005' : part === 0.5 ? '\u2002' : part === 0.75 ? '\u2002\u2005' : '');
    return s.keep ? WJ + [...chars].join(WJ) + WJ : chars;
  }
  return NB.repeat(s.count || 1) + (s.keep ? '' : ZWSP);
}

/** What a space's width is called in `data-di-space`: `3`, `2em`, `3 nobreak`. */
const spaceSaid = s => (s.problem ? '' : (s.em ? `${s.em}em` : String(s.count || 1)) + (s.keep ? ` ${NOBREAK}` : ''));

/** A `{space …}` as HTML: a span with a class, holding its characters (no style attribute). */
export function spaceHTML(s = {}) {
  const w = spaceSaid(s);
  return `<span class="di-space"${w ? ` data-di-space="${esc(w)}"` : ''}>${spaceChars(s)}</span>`;
}

/**
 * A line break's amount, read: `{ lines }` (none is single, 1; `{break line 2}` double; in quarters from 1 up to
 * MAX_LINES), `{ pt }` (`{break line 12pt}`: blank space after it, whole points up to MAX_PT), `{ em }` (`{break line
 * 1em}`, in quarters up to MAX_VEM), or `{ lines: 1, problem }` (kept as written, drawn as a single line break).
 * @param {string|undefined} amount  The word after `line`, as written.
 */
export function lineAmount(amount) {
  if (amount === undefined || amount === null || amount === '') return { lines: 1 };
  const n = NUM.exec(amount), p = /^(\d+)pt$/.exec(amount), e = /^(\d+(?:\.\d+)?|\.\d+)em$/.exec(amount);
  if (n) { const v = +n[1]; return v >= 1 && v <= MAX_LINES && Number.isInteger(v * 4) ? { lines: v } : { lines: 1, problem: `{break line ${amount}}: line spacing in quarters of a line, from 1 (single) to ${MAX_LINES}` }; }
  if (p) { const v = +p[1]; return v >= 1 && v <= MAX_PT ? { pt: v } : { lines: 1, problem: `{break line ${amount}}: space after it in whole points, from 1pt to ${MAX_PT}pt` }; }
  if (e) { const v = +e[1]; return v > 0 && v <= MAX_VEM && Number.isInteger(v * 4) ? { em: v } : { lines: 1, problem: `{break line ${amount}}: space after it in em, in quarters, up to ${MAX_VEM}em` }; }
  return { lines: 1, problem: `{break line ${amount}}: the amount is line spacing ({break line 2}) or space after it in points ({break line 12pt}) or em ({break line 1em})` };
}

/**
 * Every `{break line …}` outside code: `{ start, end, raw, amount, options, alone, lines?, pt?, em?, problem? }`.
 * `alone`: on a line of its own between blank lines (or the text's start or end), so between paragraphs.
 */
export function findBreakLines(text, inCode = codeFinder(String(text ?? ''))) {
  const t = String(text ?? ''), out = [];
  for (const m of t.matchAll(new RegExp(BREAK_LINE.source, 'g'))) {
    if (inCode(m.index)) continue;
    const start = m.index, end = start + m[0].length;
    const ls = t.lastIndexOf('\n', start - 1) + 1, le = t.indexOf('\n', end) < 0 ? t.length : t.indexOf('\n', end);
    const own = /^ {0,3}$/.test(t.slice(ls, start)) && /^[ \t]*$/.test(t.slice(end, le));
    const prev = ls === 0 ? '' : t.slice(t.lastIndexOf('\n', ls - 2) + 1, ls - 1), next = le >= t.length ? '' : t.slice(le + 1, t.indexOf('\n', le + 1) < 0 ? t.length : t.indexOf('\n', le + 1));
    const alone = own && !prev.trim() && !next.trim();
    out.push({ start, end, raw: m[0], amount: m[1] ?? null, options: m[2] ? m[2].slice(1).trim() : '', alone, ...lineAmount(m[1]) });
  }
  return out;
}

/** The gap class for a line break's amount (none for single): `di-gap-l4` (four quarter lines more), `di-gap-p12`, `di-gap-e4`. */
export function gapClass(b = {}) {
  if (b.problem) return null;
  if (b.pt) return `di-gap-p${b.pt}`;
  if (b.em) return `di-gap-e${Math.round(b.em * 4)}`;
  const k = Math.round(((b.lines || 1) - 1) * 4);
  return k > 0 ? `di-gap-l${k}` : null;
}
const lineSaid = b => (b.problem ? '' : b.pt ? `${b.pt}pt` : b.em ? `${b.em}em` : b.lines && b.lines !== 1 ? String(b.lines) : '');

/**
 * A `{break line …}` as HTML, with no style attribute: a `<br>`, and for space after it an empty span of a gap class
 * (`display: block`, LINE_BREAK_CSS), hidden from screen readers. Alone between paragraphs (`alone`) it is the gap
 * alone, as a block (nothing for a single one).
 */
export function lineBreakHTML(b = {}) {
  const gap = gapClass(b), said = lineSaid(b), data = said ? ` data-di-break="${esc(said)}"` : '';
  if (b.alone) return gap ? `<div class="di-break-gap ${gap}"${data} aria-hidden="true"></div>` : '';
  return `<br class="di-break-line"${data}>${gap ? `<span class="di-break-gap ${gap}" aria-hidden="true"></span>` : ''}`;
}

/**
 * The gap classes, for a host's stylesheet (editor.css, print.js, and the HTML export carry the same): a line is
 * `--di-line-pitch` (default 1.6em, a body line's height); points and em as they are.
 */
export const LINE_BREAK_CSS = [
  '.di-break-gap { display: block; margin: 0; padding: 0; border: 0; break-inside: avoid; }',
  ...Array.from({ length: (MAX_LINES - 1) * 4 }, (_, i) => `.di-gap-l${i + 1} { height: calc(var(--di-line-pitch, 1.6em) * ${(i + 1) / 4}); }`),
  ...Array.from({ length: MAX_PT }, (_, i) => `.di-gap-p${i + 1} { height: ${i + 1}pt; }`),
  ...Array.from({ length: MAX_VEM * 4 }, (_, i) => `.di-gap-e${i + 1} { height: ${(i + 1) / 4}em; }`)
].join('\n');

/**
 * For a host's renderer: every `{space …}` outside code made its characters, and every single `{break line}`
 * Markdown's backslash, so any Markdown renderer shows them (no HTML needed); a `{break line}` with space after it
 * becomes its HTML (lineBreakHTML), which needs LINE_BREAK_CSS. Everything else is left exactly as it was.
 * @param {string} markdown
 */
export function spacesToText(markdown) {
  const t = String(markdown ?? ''), inCode = codeFinder(t);
  return applyEdits(t, [...findSpaces(t, inCode).map(s => ({ ...s, to: spaceChars(s) })),
    ...findBreakLines(t, inCode).map(b => ({ ...b, to: gapClass(b) ? lineBreakHTML(b) : b.alone ? '' : t[b.end] === '\n' ? '\\' : '\\\n' }))]);
}

/**
 * For a host that doesn't draw them: each `{space …}` outside code made one ordinary space, and each `{break line …}`
 * a space (the lines join, as Markdown joins lines), or nothing on a line of its own.
 */
export function stripSpaces(markdown) {
  const t = String(markdown ?? ''), inCode = codeFinder(t);
  return applyEdits(t, [...findSpaces(t, inCode).map(s => ({ ...s, to: ' ' })),
    ...findBreakLines(t, inCode).map(b => ({ ...b, to: b.alone || t[b.end] === '\n' ? '' : ' ' }))]);
}
function applyEdits(t, edits) {
  let out = '', at = 0;
  for (const e of edits.sort((a, b) => a.start - b.start)) { if (e.start < at) continue; out += t.slice(at, e.start) + e.to; at = e.end; }
  return out + t.slice(at);
}

// A line that starts a block of its own, so the line before it ends its paragraph (and a break there is no break).
const NEW_BLOCK = /^ {0,3}(?:#{1,6}(?:[ \t]|$)|[-+*][ \t]|\d{1,9}[.)][ \t]|(?:`{3,}|~{3,})|(?:[-*_][ \t]*){3,}$|=+[ \t]*$|\[\^[^\]\s]+\]:|\{\/?[a-z][a-z-]*(?:[\s|][^\n]*)?\}[ \t]*$)/;
const ATX = /^ {0,3}#{1,6}(?:[ \t]|$)/;
const BLOCK_TAG = /^ {0,3}\{\/?[a-z][a-z-]*(?:[\s|][^\n]*)?\}[ \t]*$/;
const unquote = line => line.replace(/^(?: {0,3}>[ ]?)+/, '');

/**
 * Line breaks: a backslash at the end of a line (`form: 'backslash'`, the backslash alone), or two or more spaces there
 * (`form: 'spaces'`, the spaces), when the next line goes on with the same paragraph; and each `{break line …}`
 * (`form: 'tag'`, the tag, with its amount). Outside code; not on a heading or a tag's line.
 * `{ start, end, form, lines?, pt?, em?, problem?, amount?, options?, alone? }`.
 * @param {string} text
 * @param {(pos: number) => boolean} [inCode]
 */
export function findLineBreaks(text, inCode = codeFinder(String(text ?? ''))) {
  const t = String(text ?? ''), lines = t.split('\n'), out = findBreakLines(t, inCode).map(b => ({ ...b, form: 'tag' }));
  let at = 0;
  for (let i = 0; i < lines.length - 1; at += lines[i].length + 1, i++) {
    const line = lines[i], next = lines[i + 1];
    const body = unquote(line), after = unquote(next);
    if (!body.trim() || !after.trim() || /^\s*\|/.test(body) || ATX.test(body) || BLOCK_TAG.test(body) || NEW_BLOCK.test(after)) continue;
    const slash = /(\\+)$/.exec(line), spaces = / {2,}$/.exec(line);
    if (slash && slash[1].length % 2 === 1) {
      const p = at + line.length - 1;
      if (!inCode(p)) out.push({ start: p, end: p + 1, form: 'backslash', lines: 1 });
    } else if (spaces && line.trim()) {
      const p = at + spaces.index;
      if (!inCode(p) && !inCode(p - 1)) out.push({ start: p, end: at + line.length, form: 'spaces', lines: 1 });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** The literal characters, outside code, a run of one character as one: `{ start, end, char, count, kind }`. */
export function findTypoChars(text, inCode = codeFinder(String(text ?? ''))) {
  const t = String(text ?? ''), out = [];
  for (const m of t.matchAll(CHAR_RUN)) {
    if (inCode(m.index)) continue;
    out.push({ start: m.index, end: m.index + m[0].length, char: m[1], count: m[0].length, kind: TYPO_CHARS[m[1]].kind });
  }
  return out;
}

const times = n => (n > 1 ? ` ×${n}` : '');
/** A line break's amount in a few words: '1.5', 'double', '3 lines', '12pt', '1em'. */
export const lineWords = b => (b.pt ? `${b.pt}pt` : b.em ? `${b.em}em` : b.lines === 2 ? 'double' : b.lines === 1 ? 'single' : Number.isInteger(b.lines) ? `${b.lines} lines` : String(b.lines));

/**
 * Every typographic stretch of a text, outside code, as Tidy view's chips:
 * `{ from, to, kind, text, title, explain, fixed? }`, sorted. A line break written as a backslash or spaces is
 * `fixed` (moving it would make it something else); the others, `{break line}` too, move like any chip.
 * @param {string} text
 * @param {(pos: number) => boolean} [inCode]
 */
export function typographicChips(text, inCode = codeFinder(String(text ?? ''))) {
  const out = [];
  for (const c of findTypoChars(text, inCode)) {
    const d = TYPO_CHARS[c.char], explain = explainTypographic({ kind: c.kind, count: c.count });
    out.push({ from: c.start, to: c.end, kind: c.kind, text: d.words + times(c.count), explain, title: `${d.name}${c.count > 1 ? `s (${c.count})` : ''}.` });
  }
  for (const s of findSpaces(text, inCode)) {
    const words = '␣' + (s.problem ? ` ${s.words.join(' ')}?` : (s.em ? ` ${s.em}em` : times(s.count)) + (s.keep ? ' nb' : ''));
    out.push({ from: s.start, to: s.end, kind: 'space', text: words,
      explain: explainTypographic({ kind: 'space', count: s.count, em: s.em, keep: s.keep, width: s.words.join(' '), problem: !!s.problem }),
      title: `Space${s.problem ? `, ${s.words.join(' ')} not known` : (s.em ? `, ${s.em}em` : s.count > 1 ? `, ${s.count} spaces` : '') + (s.keep ? ', keeping the words together' : '')}.` });
  }
  for (const b of findLineBreaks(text, inCode)) {
    const said = b.problem ? ` ${b.amount}?` : b.form === 'spaces' ? ' spaces' : b.lines === 1 && !b.pt && !b.em ? '' : ` ${lineWords(b)}`;
    // A tag alone on its line: the chip covers the tag, not the spaces around it.
    out.push({ from: b.start, to: b.end, kind: 'line-break', text: '↵' + said, fixed: b.form !== 'tag',
      explain: explainTypographic({ kind: 'line-break', form: b.form, lines: b.lines, pt: b.pt, em: b.em, alone: !!b.alone, width: b.amount, problem: !!b.problem }),
      title: `Line break${b.form === 'spaces' ? ', written as spaces at the end of the line' : b.problem ? `, ${b.amount} not known` : b.lines === 1 && !b.pt && !b.em ? '' : `, ${lineWords(b)}`}.` });
  }
  return out.sort((a, b) => a.from - b.from);
}

/**
 * The same stretches as marks, for the text shown as written (Tidy's "Show markers"): `{ from, to, class, title }`,
 * so a no-break space or the spaces of a line break can be seen without chips.
 */
export function typographicMarks(text, inCode = codeFinder(String(text ?? ''))) {
  return typographicChips(text, inCode).map(c => ({ from: c.from, to: c.to, class: `di-typo-mark di-typo-mark-${c.kind}`, title: c.explain }));
}

/** The chip kinds this module makes. */
export const TYPO_KINDS = Object.freeze(['nbsp', 'space', 'thin-space', 'thin-nbsp', 'line-break', 'soft-hyphen', 'nb-hyphen']);
/** The chip kinds that are spaces (the Space dialog), and the hyphens (the Hyphen dialog). */
export const SPACE_KINDS = Object.freeze(['nbsp', 'space', 'thin-space', 'thin-nbsp']);
export const HYPHEN_KINDS = Object.freeze(['soft-hyphen', 'nb-hyphen']);

/**
 * A space's setting as the Space dialog shows it: `{ unit: 'spaces'|'em'|'thin', number, keep }`, read from what's
 * written (a run of no-break spaces is that many spaces kept together; a width not known reads as one space).
 * @param {object} found  findSpaces' or findTypoChars' stretch, with `kind`.
 */
export function spaceSetting(found) {
  if (found.kind === 'nbsp') return { unit: 'spaces', number: found.count || 1, keep: true };
  if (found.kind === 'thin-space') return { unit: 'thin', number: found.count || 1, keep: false };
  if (found.kind === 'thin-nbsp') return { unit: 'thin', number: found.count || 1, keep: true };
  if (found.problem) return { unit: 'spaces', number: 1, keep: !!found.keep };
  return found.em ? { unit: 'em', number: found.em, keep: !!found.keep } : { unit: 'spaces', number: found.count || 1, keep: !!found.keep };
}

/**
 * What a space setting writes. One space kept together is the literal U+00A0; thin spaces are their characters
 * (U+2009, or U+202F to keep the words together); anything else is `{space …}`. `raw`: the `{space …}` it replaces,
 * whose options after `|` (and the spaces around them) are kept; with options, a tag is written even for one space
 * kept together (`{space nobreak | …}`), so nothing is dropped. Thin spaces can't carry options: `{ problem }`.
 * @param {{ unit: 'spaces'|'em'|'thin', number: number, keep: boolean }} s
 * @param {string} [raw]
 * @returns {{ text: string } | { problem: string }}
 */
export function writeSpace(s, raw = '') {
  const m = /^\{space(?:[ \t]+[^\s|{}]+)*([ \t]*(?:\|[^{}\n]*)?\})$/.exec(raw), tail = m ? m[1] : '}', opts = /\|/.test(tail);
  const n = +s.number;
  if (s.unit === 'thin') {
    if (opts) return { problem: 'Thin spaces are characters, which can’t keep this space’s options. Choose spaces or em, or remove the options first.' };
    return { text: (s.keep ? NNBSP : THIN).repeat(n) };
  }
  if (s.unit === 'spaces' && n === 1 && s.keep && !opts) return { text: NB };
  const words = [s.unit === 'em' ? `${n}em` : n === 1 ? '' : String(n), s.keep ? NOBREAK : ''].filter(Boolean);
  return { text: `{space${words.map(w => ' ' + w).join('')}${tail}` };
}

/** A space setting checked: `{ problem }` in words for the dialog, or `{}`. */
export function checkSpace(s) {
  const n = String(s.number ?? '').trim();
  if (!NUM.test(n)) return { problem: 'Type a number.' };
  const v = +n;
  if (s.unit === 'em') return v > 0 && v <= MAX_EM && Number.isInteger(v * 4) ? {} : { problem: `In em, quarters of one, up to ${MAX_EM}.` };
  return Number.isInteger(v) && v >= 1 && v <= MAX_SPACES ? {} : { problem: `A whole number of ${s.unit === 'thin' ? 'thin spaces' : 'spaces'}, from 1 to ${MAX_SPACES}.` };
}

/**
 * A line break's setting as the Line break dialog shows it: `{ choice, number, unit }`; `choice` one of
 * LINE_SPACINGS' ids, or 'custom' with a number in 'lines', 'pt', or 'em'.
 */
export function lineSetting(found = {}) {
  if (found.problem || (!found.pt && !found.em && (found.lines ?? 1) === 1)) return { choice: 'single', number: 1, unit: 'lines' };
  if (found.pt) return { choice: 'custom', number: found.pt, unit: 'pt' };
  if (found.em) return { choice: 'custom', number: found.em, unit: 'em' };
  const one = LINE_SPACINGS.find(x => x.amount === String(found.lines));
  return one ? { choice: one.id, number: found.lines, unit: 'lines' } : { choice: 'custom', number: found.lines, unit: 'lines' };
}

/** A line break setting's amount as written (`null` for single, `2`, `12pt`, `1em`), or `{ problem }`. */
export function lineAmountOf(s) {
  if (s.choice !== 'custom') return { amount: LINE_SPACINGS.find(x => x.id === s.choice)?.amount ?? null };
  const n = String(s.number ?? '').trim();
  if (!NUM.test(n)) return { problem: 'Type a number.' };
  const amount = s.unit === 'pt' ? `${+n}pt` : s.unit === 'em' ? `${+n}em` : String(+n);
  const r = lineAmount(amount);
  if (r.problem) return { problem: r.problem.replace(/^\{[^}]*\}: /, '').replace(/^./, c => c.toUpperCase()) + '.' };
  return { amount: amount === '1' ? null : amount };
}

/**
 * What a line break with a new amount writes, replacing `found` (findLineBreaks' stretch) in `text`:
 * `{ start, end, text }`. Single keeps Markdown's backslash (or the spaces) as typed, and a single `{break line}` as it
 * is; a backslash or spaces given an amount become `{break line N}` (the new line after it kept). A tag keeps its
 * options after `|`. The same amount as what's there gives the same text back.
 */
export function writeLineBreak(text, found, amount) {
  const t = String(text ?? ''), { start, end } = found, now = t.slice(start, end);
  const had = found.form === 'tag' ? (found.problem ? found.amount : lineSaid(found) || null) : null;
  if ((amount ?? null) === had) return { start, end, text: now };
  if (found.form === 'tag') {
    const m = /^(\{break[ \t]+line)(?:[ \t]+[^\s|{}]+)?([\s\S]*)$/.exec(now);
    return { start, end, text: m[1] + (amount ? ` ${amount}` : '') + m[2] };
  }
  if (!amount) return { start, end, text: now };
  // From a backslash: the tag in its place (the new line after it stays). From trailing spaces: the same.
  return { start, end, text: `{break line ${amount}}` };
}
