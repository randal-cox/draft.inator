// draft.inator: typographic chips (roadmap 0.9, "Typographic chips"). Markdown's space rules hide some characters and
// throw others away; these make them visible in Tidy view, each as a small chip, and write them back exactly as they
// came in (a chip is only how a stretch of text is shown: nothing here rewrites the text).
//
//   U+00A0 (a literal character)   a non-breaking space: "p. 94" and "10 km" stay on one line
//   {space}, {space 3}, {space 2em} a forced space, for space Markdown would collapse: one space, three, or 2em wide
//   \ at the end of a line         a line break inside a paragraph (Markdown's own); two or more spaces at the end of a
//                                  line are read the same way, and kept as typed, but shown as a chip so they're seen
//   U+2009                         a thin space
//   U+00AD                         a soft hyphen: a place a long word may break
//   U+2011                         a non-breaking hyphen
//   {break line}                   the same line break, spelled out (anywhere in a line, or on a line of its own)
//   {break space}, {break space 2}, {break space 1.5em}
//                                  blank space between paragraphs, which Markdown collapses: one line (the default),
//                                  two lines, or 1.5em high; a line of its own
//
// The literal characters pass through every Markdown renderer as they are. A host renders the tags itself: `{space …}`
// as its characters (spacesToText, before its Markdown renderer) or as a span (spaceHTML), `{break line}` as a <br>
// (spacesToText makes it Markdown's backslash), and `{break space …}` as an empty block of a height class (vspaceHTML,
// VSPACE_CSS); or strips them (stripSpaces). See docs/data-contract.md, "Typographic characters, {space}, and line and
// blank space". Options after `|` are kept as written, and so is an amount this doesn't know (drawn as the default,
// and reported).
// Pure (no window, no document): Node tests it (test/spaces.test.js). No dependencies but code.js and explain.js.

import { codeFinder } from './code.js';
import { explainTypographic } from './explain.js';

/** `{space}`, `{space 3}`, `{space 2em}`, each optionally with options after `|` (`{space 2em | comment:"x"}`). */
export const SPACE = /\{space(?:[ \t]+([^\s|{}]+))?[ \t]*(\|[^{}\n]*)?\}/;
/** The most spaces `{space N}` draws, and the widest `{space Nem}` (in quarters of an em). */
export const MAX_SPACES = 24;
export const MAX_EM = 12;

/** `{break line}`, anywhere in a line, with options after `|` kept as written. */
export const BREAK_LINE = /\{break[ \t]+line[ \t]*(\|[^{}\n]*)?\}/;
/** `{break space}`, `{break space 2}`, `{break space 1.5em}`: a line of its own (up to three spaces before it). */
export const VSPACE = /^ {0,3}\{break[ \t]+space(?:[ \t]+([^\s|{}]+))?[ \t]*(\|[^{}\n]*)?\}[ \t]*$/;
/** The most blank space `{break space …}` draws: lines in halves up to MAX_LINES, or em in quarters up to MAX_VEM. */
export const MAX_LINES = 6;
export const MAX_VEM = 8;

/** The literal characters shown as chips: their kind, a chip's words, and their name. */
export const TYPO_CHARS = Object.freeze({
  '\u00a0': Object.freeze({ kind: 'nbsp', words: 'nbsp', name: 'Non-breaking space' }),
  '\u2009': Object.freeze({ kind: 'thin-space', words: 'thin', name: 'Thin space' }),
  '\u00ad': Object.freeze({ kind: 'soft-hyphen', words: 'soft -', name: 'Soft hyphen' }),
  '\u2011': Object.freeze({ kind: 'nb-hyphen', words: 'nb -', name: 'Non-breaking hyphen' })
});
const CHAR_RUN = /([\u00a0\u2009\u00ad\u2011])\1*/g;

/**
 * Insert ▸ Space ▸, in menu order: each command's id, its label, and what it puts in at the cursor (in place of a
 * selection). The line break is Markdown's backslash and a new line.
 */
export const SPACE_INSERTS = Object.freeze([
  Object.freeze({ id: 'space-nbsp', label: 'Non-breaking space', text: '\u00a0', kind: 'nbsp' }),
  Object.freeze({ id: 'space-forced', label: 'Forced space', text: '{space}', kind: 'space' }),
  Object.freeze({ id: 'space-line-break', label: 'Line break', text: '\\\n', kind: 'line-break' }),
  Object.freeze({ id: 'space-thin', label: 'Thin space', text: '\u2009', kind: 'thin-space' }),
  Object.freeze({ id: 'space-soft-hyphen', label: 'Soft hyphen', text: '\u00ad', kind: 'soft-hyphen' }),
  Object.freeze({ id: 'space-nb-hyphen', label: 'Non-breaking hyphen', text: '\u2011', kind: 'nb-hyphen' }),
  // Blank space between paragraphs, its own paragraph at the cursor; Custom… asks for the amount (space-dialog.js).
  Object.freeze({ id: 'space-v-half', label: 'Blank space, ½ line', text: '{break space 0.5}', kind: 'vspace', block: true }),
  Object.freeze({ id: 'space-v-1', label: 'Blank space, 1 line', text: '{break space 1}', kind: 'vspace', block: true }),
  Object.freeze({ id: 'space-v-2', label: 'Blank space, 2 lines', text: '{break space 2}', kind: 'vspace', block: true }),
  Object.freeze({ id: 'space-v-custom', label: 'Blank space, custom…', text: null, kind: 'vspace', block: true })
]);

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * A forced space's width, read: `{ count }` (`{space}` is one; `{space 3}` three spaces), `{ em }` (`{space 2em}`, in
 * quarters of an em up to MAX_EM), or `{ problem }` for a width this doesn't know (kept as written, drawn as one space).
 * @param {string|undefined} width  The word after `space`, as written.
 */
export function spaceWidth(width) {
  if (width === undefined || width === '') return { count: 1 };
  if (/^[1-9]\d*$/.test(width)) return +width <= MAX_SPACES ? { count: +width } : { problem: `{space ${width}}: at most ${MAX_SPACES} spaces` };
  const m = /^(\d+(?:\.\d+)?|\.\d+)em$/.exec(width);
  if (m) {
    const em = +m[1];
    if (em > 0 && em <= MAX_EM && Number.isInteger(em * 4)) return { em };
    return { problem: `{space ${width}}: a width in em is a quarter, a half, or three quarters of one, or whole, up to ${MAX_EM}em` };
  }
  return { problem: `{space ${width}}: the width is a number of spaces ({space 3}) or a length in em ({space 2em})` };
}

/**
 * Every `{space …}` in a text, outside code: `{ start, end, raw, width, options, count?, em?, problem? }`. `width` is
 * the word as written (or null); `options` the text after `|`, as written (or '').
 * @param {string} text
 * @param {(pos: number) => boolean} [inCode]
 */
export function findSpaces(text, inCode = codeFinder(String(text ?? ''))) {
  const t = String(text ?? ''), out = [];
  for (const m of t.matchAll(new RegExp(SPACE.source, 'g'))) {
    if (inCode(m.index)) continue;
    out.push({ start: m.index, end: m.index + m[0].length, raw: m[0], width: m[1] ?? null, options: m[2] ? m[2].slice(1).trim() : '', ...spaceWidth(m[1]) });
  }
  return out;
}

/** The characters a forced space stands for: N no-break spaces, or em, en, and four-per-em spaces for a width in em. */
export function spaceChars(s = {}) {
  if (s.em) {
    const whole = Math.floor(s.em), part = s.em - whole;
    return '\u2003'.repeat(whole) + (part === 0.25 ? '\u2005' : part === 0.5 ? '\u2002' : part === 0.75 ? '\u2002\u2005' : '');
  }
  return '\u00a0'.repeat(s.count || 1);
}

/** A forced space as HTML: a span with a class, holding its characters (no style attribute). */
export function spaceHTML(s = {}) {
  const w = s.problem ? '' : s.em ? `${s.em}em` : String(s.count || 1);
  return `<span class="di-space"${w ? ` data-di-space="${esc(w)}"` : ''}>${spaceChars(s.problem ? {} : s)}</span>`;
}

/**
 * For a host's renderer: every `{space …}` outside code made its characters, so any Markdown renderer shows the space
 * (no HTML needed). Everything else is left exactly as it was.
 * @param {string} markdown
 */
export function spacesToText(markdown) {
  const t = String(markdown ?? ''), inCode = codeFinder(t);
  const edits = [...findSpaces(t, inCode).map(s => ({ ...s, to: spaceChars(s.problem ? {} : s) })),
    ...findBreakLines(t, inCode).map(b => ({ ...b, to: t[b.end] === '\n' ? '\\' : '\\\n' })),
    ...findVSpaces(t, inCode).map(v => ({ ...v, to: '' }))];
  return applyEdits(t, edits);
}

/**
 * For a host that doesn't draw them: each `{space …}` outside code made one ordinary space, each `{break line}` a
 * space (the lines join, as Markdown joins lines), and each `{break space …}` line left empty.
 */
export function stripSpaces(markdown) {
  const t = String(markdown ?? ''), inCode = codeFinder(t);
  return applyEdits(t, [...findSpaces(t, inCode).map(s => ({ ...s, to: ' ' })),
    ...findBreakLines(t, inCode).map(b => ({ ...b, to: t[b.end] === '\n' ? '' : ' ' })), ...findVSpaces(t, inCode).map(v => ({ ...v, to: '' }))]);
}
function applyEdits(t, edits) {
  let out = '', at = 0;
  for (const e of edits.sort((a, b) => a.start - b.start)) { if (e.start < at) continue; out += t.slice(at, e.start) + e.to; at = e.end; }
  return out + t.slice(at);
}

/** Every `{break line}` outside code: `{ start, end, raw, options }` (in a line, or a line of its own). */
export function findBreakLines(text, inCode = codeFinder(String(text ?? ''))) {
  const t = String(text ?? ''), out = [];
  for (const m of t.matchAll(new RegExp(BREAK_LINE.source, 'g'))) {
    if (inCode(m.index)) continue;
    out.push({ start: m.index, end: m.index + m[0].length, raw: m[0], options: m[1] ? m[1].slice(1).trim() : '' });
  }
  return out;
}

/**
 * Blank space's amount, read: `{ lines }` (`{break space}` is one; `{break space 2}`, in halves up to MAX_LINES),
 * `{ em }` (`{break space 1.5em}`, in quarters up to MAX_VEM), or `{ problem }` (kept as written, drawn as one line).
 * @param {string|undefined} amount  The word after `space`, as written.
 */
export function vspaceAmount(amount) {
  if (amount === undefined || amount === '') return { lines: 1 };
  const n = /^(\d+(?:\.\d+)?|\.\d+)$/.exec(amount), e = /^(\d+(?:\.\d+)?|\.\d+)em$/.exec(amount);
  if (n) { const v = +n[1]; return v > 0 && v <= MAX_LINES && Number.isInteger(v * 2) ? { lines: v } : { problem: `{break space ${amount}}: lines in halves, from 0.5 to ${MAX_LINES}` }; }
  if (e) { const v = +e[1]; return v > 0 && v <= MAX_VEM && Number.isInteger(v * 4) ? { em: v } : { problem: `{break space ${amount}}: a height in em in quarters, up to ${MAX_VEM}em` }; }
  return { problem: `{break space ${amount}}: the amount is a number of lines ({break space 2}) or a height in em ({break space 1.5em})` };
}

/**
 * Every `{break space …}` line, outside fenced code: `{ start, end, raw, amount, options, lines?, em?, problem? }`;
 * `start` and `end` are the line's (spaces included), as findBreaks gives a break's.
 */
export function findVSpaces(text, inCode = codeFinder(String(text ?? ''))) {
  const t = String(text ?? ''), out = [];
  let at = 0;
  for (const line of t.split('\n')) {
    const m = VSPACE.exec(line);
    if (m && !inCode(at + line.indexOf('{'))) out.push({ start: at, end: at + line.length, raw: line, amount: m[1] ?? null, options: m[2] ? m[2].slice(1).trim() : '', ...vspaceAmount(m[1]) });
    at += line.length + 1;
  }
  return out;
}

/** The height class for an amount: `di-vspace-l4` (four half lines, so two lines) or `di-vspace-e6` (six quarter ems). */
export const vspaceClass = v => (v.em ? `di-vspace-e${Math.round(v.em * 4)}` : `di-vspace-l${Math.round((v.problem ? 1 : v.lines || 1) * 2)}`);

/** Blank space as HTML: an empty block with a height class (no style attribute), hidden from screen readers. */
export function vspaceHTML(v = {}) {
  const ok = !v.problem, said = ok ? (v.em ? `${v.em}em` : String(v.lines || 1)) : '';
  return `<div class="di-vspace ${vspaceClass(ok ? v : {})}"${said ? ` data-di-vspace="${esc(said)}"` : ''} aria-hidden="true"></div>`;
}

/**
 * The height classes, for a host's stylesheet (editor.css and print.js carry the same): a line is
 * `--di-vspace-line` (default 1.6em, a body line's height), a quarter em a quarter of the text's size.
 */
export const VSPACE_CSS = [
  '.di-vspace { display: block; margin: 0; padding: 0; border: 0; break-inside: avoid; }',
  ...Array.from({ length: MAX_LINES * 2 }, (_, i) => `.di-vspace-l${i + 1} { height: calc(var(--di-vspace-line, 1.6em) * ${(i + 1) / 2}); }`),
  ...Array.from({ length: MAX_VEM * 4 }, (_, i) => `.di-vspace-e${i + 1} { height: ${(i + 1) / 4}em; }`)
].join('\n');

/**
 * A `{space …}` or `{break space …}` with a new amount (the Space dialog): only the amount word changes; the options
 * after `|`, and the spaces around them, stay as written. An amount of null (or the default) leaves the word out.
 * @param {string} raw  The tag (or the line) as written.
 * @param {string|null} amount  `3`, `2em`, `1.5`, …
 */
export function writeSpaceAmount(raw, amount) {
  const m = /^(\s*\{(?:break[ \t]+)?space)(?:[ \t]+[^\s|{}]+)?([\s\S]*)$/.exec(raw);
  if (!m) return raw;
  const word = amount ? ` ${amount}` : '';
  return m[1] + word + m[2];
}

// A line that starts a block of its own, so the line before it ends its paragraph (and a break there is no break).
const NEW_BLOCK = /^ {0,3}(?:#{1,6}(?:[ \t]|$)|[-+*][ \t]|\d{1,9}[.)][ \t]|(?:`{3,}|~{3,})|(?:[-*_][ \t]*){3,}$|=+[ \t]*$|\[\^[^\]\s]+\]:|\{\/?[a-z][a-z-]*(?:[\s|][^\n]*)?\}[ \t]*$)/;
const ATX = /^ {0,3}#{1,6}(?:[ \t]|$)/;
const BLOCK_TAG = /^ {0,3}\{\/?[a-z][a-z-]*(?:[\s|][^\n]*)?\}[ \t]*$/;
const unquote = line => line.replace(/^(?: {0,3}>[ ]?)+/, '');

/**
 * Line breaks inside a paragraph: a backslash at the end of a line (`form: 'backslash'`, the backslash alone), or two or
 * more spaces there (`form: 'spaces'`, the spaces), when the next line goes on with the same paragraph; and each
 * `{break line}` (`form: 'tag'`, the tag). Outside code; not on a heading or a tag's line. `{ start, end, form }`.
 * @param {string} text
 * @param {(pos: number) => boolean} [inCode]
 */
export function findLineBreaks(text, inCode = codeFinder(String(text ?? ''))) {
  const t = String(text ?? ''), lines = t.split('\n'), out = findBreakLines(t, inCode).map(b => ({ start: b.start, end: b.end, form: 'tag' }));
  let at = 0;
  for (let i = 0; i < lines.length - 1; at += lines[i].length + 1, i++) {
    const line = lines[i], next = lines[i + 1];
    const body = unquote(line), after = unquote(next);
    if (!body.trim() || !after.trim() || /^\s*\|/.test(body) || ATX.test(body) || BLOCK_TAG.test(body) || NEW_BLOCK.test(after)) continue;
    const slash = /(\\+)$/.exec(line), spaces = / {2,}$/.exec(line);
    if (slash && slash[1].length % 2 === 1) {
      const p = at + line.length - 1;
      if (!inCode(p)) out.push({ start: p, end: p + 1, form: 'backslash' });
    } else if (spaces && line.trim()) {
      const p = at + spaces.index;
      if (!inCode(p) && !inCode(p - 1)) out.push({ start: p, end: at + line.length, form: 'spaces' });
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
const lineWords = n => (n === 0.5 ? '½ line' : n === 1 ? '1 line' : `${String(n).replace(/\.5$/, '½').replace(/^0½/, '½')} lines`);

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
    const words = '␣' + (s.problem ? ` ${s.width}?` : s.em ? ` ${s.em}em` : times(s.count));
    out.push({ from: s.start, to: s.end, kind: 'space', text: words, explain: explainTypographic({ kind: 'space', count: s.count, em: s.em, width: s.width, problem: !!s.problem }),
      title: `Forced space${s.problem ? `, width ${s.width} not known` : s.em ? `, ${s.em}em` : s.count > 1 ? `, ${s.count} spaces` : ''}.` });
  }
  for (const b of findLineBreaks(text, inCode)) {
    out.push({ from: b.start, to: b.end, kind: 'line-break', text: b.form === 'spaces' ? '↵ spaces' : '↵', fixed: b.form !== 'tag',
      explain: explainTypographic({ kind: 'line-break', form: b.form }), title: `Line break${b.form === 'spaces' ? ', written as spaces at the end of the line' : ''}.` });
  }
  for (const v of findVSpaces(text, inCode)) {
    const a = /^ */.exec(v.raw)[0].length, z = v.raw.replace(/[ \t]+$/, '').length;
    const words = v.problem ? `${v.amount}?` : v.em ? `${v.em}em` : `${lineWords(v.lines)}`;
    out.push({ from: v.start + a, to: v.start + z, kind: 'vspace', text: `↕ ${words}`, explain: explainTypographic({ kind: 'vspace', lines: v.lines, em: v.em, width: v.amount, problem: !!v.problem }),
      title: `Blank space, ${v.problem ? `${v.amount}, an amount not known` : words}.` });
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
export const TYPO_KINDS = Object.freeze(['nbsp', 'space', 'line-break', 'thin-space', 'soft-hyphen', 'nb-hyphen', 'vspace']);

const CHAR_OF = Object.freeze(Object.fromEntries(Object.entries(TYPO_CHARS).map(([ch, d]) => [d.kind, ch])));
/** The kinds a chip can be changed to, by what it is (the Space dialog's choices): spaces, hyphens, line breaks. */
export const TYPO_GROUPS = Object.freeze({
  space: Object.freeze(['nbsp', 'thin-space', 'space']),
  hyphen: Object.freeze(['soft-hyphen', 'nb-hyphen']),
  'line-break': Object.freeze(['line-break']),
  vspace: Object.freeze(['vspace'])
});
/** The group a chip's kind is in. */
export const typoGroup = kind => Object.keys(TYPO_GROUPS).find(g => TYPO_GROUPS[g].includes(kind)) || null;

/**
 * What changing a typographic chip writes, as one replacement `{ start, end, text }`. `found` is the chip's stretch
 * (`{ start, end, kind, raw?, count?, form? }`: findTypoChars, findSpaces, findLineBreaks, or findVSpaces); `choice`
 * is `{ kind, amount?, form? }`. A run of characters keeps its length; a forced space or blank space keeps its options
 * (only the amount word changes); a line break becomes Markdown's backslash (`form: 'backslash'`) or `{break line}`
 * (`'tag'`), the new line after it kept. The same choice as what's there gives the same text back.
 */
export function typoReplacement(text, found, choice = {}) {
  const t = String(text ?? ''), { start, end } = found, now = t.slice(start, end);
  const k = choice.kind;
  if (CHAR_OF[k]) return { start, end, text: CHAR_OF[k].repeat(CHAR_OF[found.kind] ? found.count || 1 : 1) };
  if (k === 'space') return { start, end, text: writeSpaceAmount(found.kind === 'space' ? found.raw : '{space}', choice.amount ?? null) };
  if (k === 'vspace') return { start, end, text: writeSpaceAmount(found.kind === 'vspace' ? found.raw : '{break space}', choice.amount ?? null) };
  if (k === 'line-break') {
    if (!choice.form || choice.form === found.form) return { start, end, text: now };
    if (choice.form === 'tag') return { start, end, text: '{break line}' };
    return { start, end, text: t[end] === '\n' ? '\\' : '\\\n' };
  }
  return { start, end, text: now };
}
