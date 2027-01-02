// draft.inator: boxes. A border around some text, as a highlight: sidebars, callouts, notes, warnings, and the
// read-aloud boxes of a game module. A block in the shared tag language (docs/tag-language.md, PR #132): an opener
// line, Markdown, and an end line, each line of its own, at the top level, outside code:
//
//   {box | title:"Read aloud" | border:2 | style:solid | fill:parchment | width:fit | float:right}
//   The bell tolls *twice* beneath the black water[^1].
//   {box end}
//
//   {box read-aloud}                               a preset (the head): a named bundle of the options below
//   {box note | title:"Before you start" | label:box:start}
//
// The head is optional and is a preset's name (sidebar, note, warning, read-aloud, or one the site defines in
// window.DRAFT_BOXES or the editor's `boxes` option). Options, each optional, override the preset's:
//
//   title    a heading on the box's top line (its accessible name); may hold citations and math
//   label    box:name, so {ref box:name} can point at it (boxes aren't numbered: a reference reads as the title)
//   border   thin, medium, thick, or a number of pixels (0 to 16)
//   style    solid, dashed, dotted, double, or none
//   color    the border's color: a named color from the palette, or a CSS color
//   fill     the background: a named fill from the palette (light, dark, and print each have their own), or a CSS
//            color; none for no fill
//   radius   none, small, medium, large, or pixels (0 to 64)
//   padding  none, small, medium, large, or a length in em, rem, or px
//   width    fit (shrinks to its content), full (the text column), a percentage, or a length in em or ch
//   align    left, center, or right, for a box that doesn't float
//   float    none, left, or right: text wraps around a floated box; below a narrow width it is full width again
//
// Round-trip safety: every line is kept byte for byte; writeBoxOpen() changes only the options a dialog changed, in
// place, and keeps everything else (options this doesn't know, `comment:`, spelling, quoting, separators) as written.
// Values that aren't safe (a fill that isn't a color, a width that isn't a length) are kept in the text, reported as
// problems, and never reach the page: nothing typed in a tag becomes CSS except through the checks here. Pure: no
// window, no document (applyBoxStyles takes the elements it's given); Node, a Worker, and the browser alike.

import { codeFinder, fenceMarks, containerMarks } from './code.js';
import { explainBox, explainBoxEnd } from './explain.js';

export const TAG = 'box';
export const BOX_LABEL = /^box:[a-z0-9][a-z0-9_-]*$/;
const PRESET_NAME = /^[a-z][a-z0-9-]*(?::[a-z][a-z0-9-]*)?$/;

/** The palette: fills (and border colors of the same names) that work in light, dark, and print (editor.css). */
export const FILLS = Object.freeze([
  { id: 'parchment', label: 'Parchment' }, { id: 'sky', label: 'Sky' }, { id: 'mint', label: 'Mint' },
  { id: 'rose', label: 'Rose' }, { id: 'lilac', label: 'Lilac' }, { id: 'stone', label: 'Stone' }
]);
/** Border colors: the fills' names (a stronger shade of each), and three from the page: ink, muted, and accent. */
export const COLORS = Object.freeze([...FILLS, { id: 'ink', label: 'Ink (the text color)' }, { id: 'muted', label: 'Muted' }, { id: 'accent', label: 'Accent' }]);
export const BORDERS = Object.freeze(['thin', 'medium', 'thick']);
export const STYLES = Object.freeze(['solid', 'dashed', 'dotted', 'double', 'none']);
export const SIZES = Object.freeze(['none', 'small', 'medium', 'large']);
export const FLOATS = Object.freeze(['none', 'left', 'right']);
/** A box's sides when it doesn't float (center: US spelling, the only one; Randal, 26 Dec 2026). */
export const ALIGNS = Object.freeze(['left', 'center', 'right']);

/** The built-in presets. A site adds its own (or changes these) with window.DRAFT_BOXES = { presets: { … } }. */
export const PRESETS = Object.freeze({
  sidebar: { label: 'Sidebar', border: 'thin', fill: 'stone', float: 'right', width: '40%' },
  note: { label: 'Note', title: 'Note', border: 'thin', color: 'sky', fill: 'sky' },
  warning: { label: 'Warning', title: 'Warning', border: 'medium', color: 'rose', fill: 'rose' },
  'read-aloud': { label: 'Read aloud', title: 'Read aloud', border: 'medium', style: 'double', color: 'parchment', fill: 'parchment', radius: 'small' }
});

/** The options a box reads, in the order a dialog shows them and new ones are written. */
export const BOX_OPTIONS = Object.freeze(['title', 'label', 'border', 'style', 'color', 'fill', 'radius', 'padding', 'width', 'align', 'float']);

// CSS's named colors (CSS Color 4), the only words besides the palette a color may be.
const NAMED = new Set(('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood ' +
  'cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey ' +
  'darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey ' +
  'darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite ' +
  'gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon ' +
  'lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue ' +
  'lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid ' +
  'mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin ' +
  'navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip ' +
  'peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna ' +
  'silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke ' +
  'yellow yellowgreen').split(' '));
const NUM = '[+-]?(?:\\d{1,3}(?:\\.\\d{1,4})?|\\.\\d{1,4})';
const PCT = `${NUM}%`;
const ALPHA = `(?:${NUM}%?)`;
const HUE = `${NUM}(?:deg|turn|rad)?`;
const RGB = new RegExp(`^rgba?\\(\\s*(?:(?:${NUM}|${PCT})\\s*,\\s*(?:${NUM}|${PCT})\\s*,\\s*(?:${NUM}|${PCT})(?:\\s*,\\s*${ALPHA})?|(?:${NUM}|${PCT})\\s+(?:${NUM}|${PCT})\\s+(?:${NUM}|${PCT})(?:\\s*\\/\\s*${ALPHA})?)\\s*\\)$`);
const HSL = new RegExp(`^hsla?\\(\\s*(?:${HUE}\\s*,\\s*${PCT}\\s*,\\s*${PCT}(?:\\s*,\\s*${ALPHA})?|${HUE}\\s+${PCT}\\s+${PCT}(?:\\s*\\/\\s*${ALPHA})?)\\s*\\)$`);
// The newer notations, always with spaces: hwb(), lab(), lch(), oklab(), oklch(), and color(display-p3 …), of plain
// numbers, percentages, angles, and `none`; rgb() and hsl() may use `none` too.
const PART = `(?:${NUM}(?:%|deg|grad|rad|turn)?|none)`;
const MODERN = new RegExp(`^(?:(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\\(\\s*|color\\(\\s*(?:srgb|srgb-linear|display-p3|a98-rgb|prophoto-rgb|rec2020|xyz|xyz-d50|xyz-d65)\\s+)${PART}\\s+${PART}\\s+${PART}(?:\\s*\\/\\s*(?:${NUM}%?|none))?\\s*\\)$`);

/**
 * A CSS color this lets through to the page, normalized (lower case), or null: #rgb, #rgba, #rrggbb, #rrggbbaa,
 * rgb(), hsl(), hwb(), lab(), lch(), oklab(), oklch(), and color() of plain numbers, and CSS's named colors. Nothing
 * else: no var(), url(), or other functions, no `;`, no comments, so a value can never carry other CSS.
 */
export function safeColor(v) {
  const s = String(v ?? '').trim().toLowerCase();
  if (s.length > 64) return null;
  if (/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(s)) return s;
  if (NAMED.has(s) || s === 'transparent') return s;
  if (RGB.test(s) || HSL.test(s) || MODERN.test(s)) return s.replace(/\s+/g, ' ');
  return null;
}

const num = (s, re) => { const m = re.exec(s); return m ? +m[1] : null; };
// Each option's check: { ok, value (normalized), css (a custom value, for the page), message }.
const CHECKS = {
  title: v => ({ ok: true, value: v }),
  label: v => (BOX_LABEL.test(v) ? { ok: true, value: v } : { ok: false, message: `A box's label is box:name (lowercase letters, digits, - and _), such as box:spell; not ${v || 'empty'}.` }),
  border: v => {
    if (BORDERS.includes(v)) return { ok: true, value: v };
    const n = num(v, /^(\d{1,2}(?:\.\d{1,2})?)(?:px)?$/);
    return n != null && n <= 16 ? { ok: true, value: v, css: `${n}px` } : { ok: false, message: `border: thin, medium, thick, or a number of pixels up to 16; not ${v || 'empty'}.` };
  },
  style: v => (STYLES.includes(v) ? { ok: true, value: v } : { ok: false, message: `style: ${STYLES.join(', ')}; not ${v || 'empty'}.` }),
  color: v => {
    if (COLORS.some(c => c.id === v)) return { ok: true, value: v };
    const c = safeColor(v);
    return c ? { ok: true, value: v, css: c } : { ok: false, message: `color: a named color (${COLORS.map(c => c.id).join(', ')}) or a CSS color such as #7a2e1f; not ${v || 'empty'}.` };
  },
  fill: v => {
    if (v === 'none' || FILLS.some(c => c.id === v)) return { ok: true, value: v };
    const c = safeColor(v);
    return c ? { ok: true, value: v, css: c } : { ok: false, message: `fill: none, a named fill (${FILLS.map(c => c.id).join(', ')}), or a CSS color such as #f6edd6; not ${v || 'empty'}.` };
  },
  radius: v => {
    if (SIZES.includes(v)) return { ok: true, value: v };
    const n = num(v, /^(\d{1,2}(?:\.\d{1,2})?)(?:px)?$/);
    return n != null && n <= 64 ? { ok: true, value: v, css: `${n}px` } : { ok: false, message: `radius: none, small, medium, large, or pixels up to 64; not ${v || 'empty'}.` };
  },
  padding: v => {
    if (SIZES.includes(v)) return { ok: true, value: v };
    const m = /^(\d{1,2}(?:\.\d{1,2})?)(em|rem|px)$/.exec(v);
    const max = m && { em: 6, rem: 6, px: 96 }[m[2]];
    return m && +m[1] <= max ? { ok: true, value: v, css: `${+m[1]}${m[2]}` } : { ok: false, message: `padding: none, small, medium, large, or a length such as 1.5em (em, rem, or px); not ${v || 'empty'}.` };
  },
  width: v => {
    if (v === 'fit' || v === 'full') return { ok: true, value: v };
    const m = /^(\d{1,3}(?:\.\d{1,2})?)(%|em|ch)$/.exec(v);
    const [min, max] = m ? { '%': [10, 100], em: [5, 80], ch: [10, 160] }[m[2]] : [];
    return m && +m[1] >= min && +m[1] <= max ? { ok: true, value: v, css: `${+m[1]}${m[2]}` }
      : { ok: false, message: `width: fit, full, a percentage (10% to 100%), or a length in em (5 to 80) or ch (10 to 160); not ${v || 'empty'}.` };
  },
  align: v => (ALIGNS.includes(v) ? { ok: true, value: v } : { ok: false, message: `align: left, center, or right; not ${v || 'empty'}.` }),
  float: v => (FLOATS.includes(v) ? { ok: true, value: v } : { ok: false, message: `float: none, left, or right; not ${v || 'empty'}.` })
};

/** Check one option's value: { ok, value, css?, message? }. Unknown keys are always ok (kept). */
export function checkBoxOption(key, value) {
  const check = CHECKS[key];
  return check ? check(String(value ?? '').trim()) : { ok: true, value };
}

// ---------- Reading a tag ----------
const blankAt = (s, j) => /^\n[ \t]*\n/.test(s.slice(j, j + 40));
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
// $…$ math by Pandoc's rule: the index after it, or -1.
function mathEnd(s, i) {
  if (s[i + 1] === '$' || !s[i + 1] || /\s/.test(s[i + 1])) return -1;
  for (let j = i + 1; j < s.length; j++) {
    const c = s[j];
    if (c === '\\') { j++; continue; }
    if (c === '\n') return -1;
    if (c === '$' && !/\s/.test(s[j - 1]) && !/\d/.test(s[j + 1] || '')) return j + 1;
  }
  return -1;
}

/**
 * Split a tag's body (what follows the tag word, up to its closing brace) at each `|` that isn't quoted, escaped, or
 * inside a whole tag or math. Every segment keeps its white space, so `segments.join('|')` is the body again.
 */
export function splitSegments(body) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '\\' && i + 1 < body.length) { cur += c + body[++i]; continue; }
    if (c === '{') { const e = braceEnd(body, i); if (e > 0) { cur += body.slice(i, e); i = e - 1; continue; } }
    if (c === '$') { const e = mathEnd(body, i); if (e > 0) { cur += body.slice(i, e); i = e - 1; continue; } }
    if (c === '"') q = !q;
    if (c === '|' && !q) { out.push(cur); cur = ''; continue; }
    cur += c;
  }
  out.push(cur);
  return out;
}

/**
 * A value as written → what it means: a quoted value loses its quotes, and `\"`, `\\`, `\|`, `\;`, `\{`, and `\}`
 * become the character; any other backslash is kept, both characters; whole tags and math are kept as written.
 * Returns { value, quoted, error? } (error: a quote that isn't closed, or something after the closing quote).
 */
export function decodeValue(raw) {
  const s = String(raw ?? '').trim();
  const un = c => '"\\|;{}'.includes(c);
  let out = '';
  if (s[0] !== '"') {
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '\\' && i + 1 < s.length) { out += un(s[i + 1]) ? s[i + 1] : c + s[i + 1]; i++; continue; }
      if (c === '{') { const e = braceEnd(s, i); if (e > 0) { out += s.slice(i, e); i = e - 1; continue; } }
      out += c;
    }
    return { value: out, quoted: false };
  }
  for (let i = 1; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length) { out += un(s[i + 1]) ? s[i + 1] : c + s[i + 1]; i++; continue; }
    if (c === '{') { const e = braceEnd(s, i); if (e > 0) { out += s.slice(i, e); i = e - 1; continue; } }
    if (c === '$') { const e = mathEnd(s, i); if (e > 0) { out += s.slice(i, e); i = e - 1; continue; } }
    if (c === '"') return i === s.length - 1 ? { value: out, quoted: true } : { value: out, quoted: true, error: 'Something follows the closing quote.' };
    out += c;
  }
  return { value: out, quoted: true, error: 'A quote isn\'t closed.' };
}

/**
 * A value as the shared tag language writes it: bare when it is a plain word or number, else in double quotes with
 * `"` and `\` escaped. Whole tags ({cite …}) and math inside it are kept as they are; any other brace is escaped.
 */
export function encodeValue(v) {
  const s = String(v ?? '');
  if (s && /^[A-Za-z0-9#%.,()/+-]+$/.test(s) && !/^"/.test(s)) return s;
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '{') { const e = braceEnd(s, i); if (e > 0 && TAGLIKE.test(s.slice(i, e))) { out += s.slice(i, e); i = e - 1; continue; } out += '\\{'; continue; }
    if (c === '$') { const e = mathEnd(s, i); if (e > 0) { out += s.slice(i, e); i = e - 1; continue; } }
    if (c === '}') { out += '\\}'; continue; }
    if (c === '"' || c === '\\') { out += '\\' + c; continue; }
    out += c === '\n' ? ' ' : c;
  }
  return `"${out}"`;
}

// A whole tag (a tag word first, or a {#label} attribute): kept as it is inside a value written by encodeValue.
const TAGLIKE = /^\{(?:#|[ \t]*[a-z][a-z0-9-]*(?::[a-z][a-z0-9-]*)?(?=[\s|}]))/;
// A block line: up to three spaces, "{", optional white space, the tag word, then a space, a |, or the closing brace.
const LINE_START = /^( {0,3})\{[ \t]*box(?=[ \t|}])/;

/**
 * Read one line as a box line, or null when it isn't one. Returns { type: 'open' | 'end' | 'otherwise' | 'case',
 * raw, lead (what comes before "box" inside the braces, kept), segments, head, options, problems }.
 * Each option is { key (as written), name (what it means: the same as key), raw (the segment, trimmed),
 * index (its segment), value, quoted, known, ok, css?, message? }.
 */
export function readBoxLine(line) {
  const m = LINE_START.exec(line);
  if (!m) return null;
  const open = m[1].length, wordEnd = m[0].length;
  const close = braceEnd(line, open);
  if (close < 0 || line.slice(close).trim() !== '') return null;
  const body = line.slice(wordEnd, close - 1), lead = line.slice(open + 1, wordEnd - TAG.length);
  const segments = splitSegments(body), problems = [];
  const first = segments[0].trim();
  const asOption = /^[A-Za-z][A-Za-z0-9_-]*:/.test(first) && !/^case[ \t]*:/.test(first);
  const head = asOption ? '' : first;
  if (head === 'end') {
    if (segments.length > 1) problems.push('{box end} takes no options; they are kept as written.');
    return { type: 'end', raw: line, lead, segments, head, options: [], problems };
  }
  if (head === 'otherwise' || /^case[ \t]*:/.test(first)) return { type: head === 'otherwise' ? 'otherwise' : 'case', raw: line, lead, segments, head, options: [], problems };
  if (head && !PRESET_NAME.test(head)) problems.push(`“${head}” isn't a preset name (lowercase letters, digits, and hyphens). It's kept as written.`);
  const options = [], seen = new Set();
  segments.forEach((seg, index) => {
    if (index === 0 && !asOption) return;
    const t = seg.trim();
    if (!t) { if (index > 0) problems.push('An empty option (two | together) is kept as written.'); return; }
    const kv = /^([A-Za-z][A-Za-z0-9_-]*):([\s\S]*)$/.exec(t);
    if (!kv) { options.push({ key: null, name: null, raw: t, index, known: false, ok: true }); return; }
    const key = kv[1], name = key, d = decodeValue(kv[2]);
    const known = BOX_OPTIONS.includes(name);
    const o = { key, name, raw: t, index, value: d.value, quoted: d.quoted, known, ok: true };
    if (d.error) { o.ok = false; o.message = `${key}: ${d.error}`; }
    else if (known) Object.assign(o, checkBoxOption(name, d.value));
    if (known && seen.has(name)) { o.ok = false; o.duplicate = true; o.message = `${key} is given twice; the first is used.`; }
    if (known) seen.add(name);
    if (!o.ok) problems.push(o.message);
    options.push(o);
  });
  return { type: 'open', raw: line, lead, segments, head, options, problems };
}

/**
 * The presets in force: the built-in ones, then the site's (window.DRAFT_BOXES.presets, or `extra`), each value
 * checked like an option (a site's value that isn't safe is dropped, with a note in `problems`).
 * @param {object} [extra]  { name: { label?, title?, border?, … } }, or { presets: { … } }.
 * @returns {{ presets: Record<string, object>, problems: string[] }}
 */
export function boxPresets(...extras) {
  const presets = {}, problems = [];
  const add = (name, p) => {
    if (!PRESET_NAME.test(name) || !p || typeof p !== 'object') { problems.push(`The box preset “${name}” isn't usable (name or settings).`); return; }
    const out = { label: typeof p.label === 'string' ? p.label : name };
    for (const k of Object.keys(p)) {
      const n = k;
      if (k === 'label') continue;
      if (!BOX_OPTIONS.includes(n) || n === 'label') { problems.push(`The box preset “${name}” has ${k}, which boxes don't read.`); continue; }
      const c = checkBoxOption(n, p[k]);
      if (c.ok) out[n] = String(p[k]).trim(); else problems.push(`The box preset “${name}”: ${c.message}`);
    }
    presets[name] = out;
  };
  for (const [n, p] of Object.entries(PRESETS)) add(n, p);
  for (const e of extras) {
    const list = e && typeof e === 'object' ? (e.presets && typeof e.presets === 'object' ? e.presets : e) : null;
    if (list) for (const [n, p] of Object.entries(list)) if (n !== 'presets') add(n, p);
  }
  return { presets, problems };
}

/**
 * What a box looks like, all said: its preset's settings, then its own valid options. { preset, presetKnown,
 * title, label, border, style, color, fill, radius, padding, width, align, float, css: { name: value } }, where css
 * holds the custom values (pixels, lengths, CSS colors) that classes can't say.
 */
export function resolveBox(opener, presets = boxPresets().presets) {
  const preset = opener.head || '', p = preset ? presets[preset] : null;
  const r = { preset, presetKnown: !preset || !!p, presetLabel: p?.label || '', css: {} };
  for (const k of BOX_OPTIONS) {
    const own = opener.options.find(o => o.known && o.name === k && o.ok);
    const v = own ? own.value : p && p[k] != null ? p[k] : '';
    r[k] = v;
    if (v !== '' && k !== 'title' && k !== 'label') {
      const c = checkBoxOption(k, v);
      if (c.ok) { r[k] = c.value; if (c.css) r.css[k] = c.css; } else r[k] = '';
    }
  }
  return r;
}

/** A problem located in the text: { start, end, line, column, message } (line and column from 1). */
function located(text, start, end, message) {
  const before = text.slice(0, start), line = (before.match(/\n/g) || []).length + 1;
  return { code: 'box', start, end, at: start, line, column: start - (before.lastIndexOf('\n') + 1) + 1, message };
}

/** Does the text have anything that may be a box line? Cheap. */
export const hasBoxes = text => /\{[ \t]*box[ \t|}]/.test(String(text ?? ''));

/**
 * Every box in a text, outside code, and every problem. One pass over the block lines with a stack, as the tag
 * language finds blocks; boxes don't nest (an opener inside an open box is a problem, and so is its box).
 * @param {string} text
 * @param {{ presets?: Record<string, object> }} [options]
 * @returns {{ boxes: Array<{ start, end, raw, open: { start, end, line }, close: { start, end, raw }, inner: { start, end },
 *   box: object }>, problems: Array<{ start, end, line, column, message }> }}  `open.line` is readBoxLine's result;
 *   `box` resolveBox's; `inner` the lines between the two (with the last one's line ending).
 */
export function findBoxes(text, { presets } = {}) {
  text = String(text ?? '');
  const boxes = [], problems = [];
  if (!hasBoxes(text)) return { boxes, problems };
  const all = presets || boxPresets().presets;
  const inCode = codeFinder(text);
  const lines = text.split('\n'), fenced = fenceMarks(lines), inside = containerMarks(lines, fenced);
  let at = 0, openBox = null, nested = null, refused = 0;
  for (const [i, line] of lines.entries()) {
    const start = at, end = at + line.length;
    at = end + 1;
    if (fenced[i] || !line.includes('{')) continue;
    const r = readBoxLine(line);
    const brace = start + line.indexOf('{');
    if (!r) {
      // A box tag inside a line of other text isn't a block line: it stays text, with a note when it reads as one.
      if (/^(?: {4,}|\t)/.test(line)) continue;   // perhaps indented code: no note
      for (const m of line.matchAll(/\{[ \t]*box(?=[ \t|}])/g)) {
        const a = start + m.index;
        if (inCode(a) || braceEnd(text, a) < 0) continue;
        const nested = /^ {0,3}(?:>[ \t]?|[-*+][ \t]+|\d{1,9}[.)][ \t]+)+$/.test(line.slice(0, m.index)) && readBoxLine(line.slice(m.index));
        problems.push(located(text, a, a + m[0].length, nested
          ? 'Boxes go at the top level of the page, not inside a list or a quote. This one is kept as text.'
          : 'A box line goes on a line of its own: {box …} above the text, {box end} below it. This one is kept as text.'));
      }
      continue;
    }
    if (inCode(brace)) continue;
    const here = { start, end };
    if (r.type === 'otherwise' || r.type === 'case') {
      problems.push(located(text, brace, end, `Boxes have no ${r.type === 'case' ? 'case: branches' : 'otherwise part'}. The line is kept as text.`));
      continue;
    }
    if (r.type === 'end') {
      if (nested) { nested = null; continue; }
      // The end of a box whose opening line was refused (below): its note already says why.
      if (!openBox && refused) { refused--; continue; }
      if (!openBox) { problems.push(located(text, brace, end, '{box end} with no {box …} line before it. It is kept as text.')); continue; }
      const o = openBox; openBox = null;
      boxes.push({ start: o.start, end, raw: text.slice(o.start, end), open: { start: o.start, end: o.end, line: o.line },
        close: { start, end, raw: line }, inner: { start: Math.min(o.end + 1, start), end: start }, box: resolveBox(o.line, all) });
      for (const p of o.line.problems) problems.push(located(text, o.brace, o.end, p));
      if (o.line.head && !all[o.line.head] && PRESET_NAME.test(o.line.head)) problems.push(located(text, o.brace, o.end, `No box preset is called “${o.line.head}” here: the box is drawn with its own options. It's kept as written.`));
      continue;
    }
    if (!openBox && inside[i]) {
      // An opening line inside a quote or a list item (indented under the item, or straight after its text or the
      // quote's with no blank line between, so Markdown reads it as part of that paragraph): boxes count only at the
      // top level (docs/tag-language.md, question 7), so it stays text, as written. A box may hold a whole quote or
      // list; the end line after one closes its box as before.
      problems.push(located(text, brace, end, inside[i] === 'quote'
        ? 'This box line is inside the quote above it (there is no blank line between, so Markdown reads it as part of the quote). Boxes go at the top level: put a blank line before it, or put the whole quote inside the box. It is kept as text.'
        : 'This box line is inside the list item above it (indented under it, or with no blank line between). Boxes go at the top level: put a blank line before it and take out its indent, or put the whole list inside the box. It is kept as text.'));
      refused++;
      continue;
    }
    if (openBox) {
      // No nesting: the inner box's lines stay text, and the outer box is still closed by the end after them.
      problems.push(located(text, brace, end, 'A box can\'t go inside another box. Close the first one ({box end}) before starting the next.'));
      nested = here;
      continue;
    }
    openBox = { ...here, line: r, brace };
  }
  if (nested) problems.push(located(text, nested.start, nested.end, 'This box inside a box is never closed.'));
  if (openBox) problems.push(located(text, openBox.brace, openBox.end, 'This box is never closed: add {box end} on a line of its own after its text. Until then it is shown as text.'));
  boxes.sort((a, b) => a.start - b.start);
  return { boxes, problems };
}

/** The box whose lines (opener, text, or end) hold an offset, or null. */
export function boxAt(text, pos, options) {
  return findBoxes(text, options).boxes.find(b => pos >= b.start && pos <= b.end) || null;
}

// ---------- Writing ----------
/**
 * The opener line with `changes` made ({ key: value }, value '' or null to take the option out; `head` for the
 * preset, '' for none). Everything else stays as written: options this doesn't know, `comment:`, the spelling of a
 * key (color), quoting, white space, and separators. A changed option keeps its place; a new one goes at the end.
 * With no changes (or changes that are what's written already), the line comes back byte for byte.
 * @param {object|string} was  readBoxLine's result, or the line itself; null for a new box.
 * @param {Record<string, string|null>} changes
 */
export function writeBoxOpen(was, changes = {}) {
  const r = typeof was === 'string' ? readBoxLine(was) : was;
  if (!r) {
    const head = changes.head ? ' ' + changes.head : '';
    const parts = BOX_OPTIONS.filter(k => changes[k] != null && changes[k] !== '').map(k => `${k}:${encodeValue(changes[k])}`);
    return `{box${head}${parts.length ? ' | ' + parts.join(' | ') : ''}}`;
  }
  let segs = [...r.segments];
  const indent = /^ */.exec(r.raw)[0], trail = /[ \t]*$/.exec(r.raw)[0];
  const keepSpace = (old, inner) => { const a = /^\s*/.exec(old)[0] || ' ', z = /\s*$/.exec(old)[0]; return a + inner + z; };
  const headIsOption = r.options.some(o => o.index === 0);
  let shift = 0;
  if ('head' in changes && (changes.head || '') !== r.head) {
    const h = changes.head || '';
    if (headIsOption) { if (h) { segs.unshift(` ${h} `); shift = 1; } }
    else if (h) segs[0] = segs.length > 1 ? ` ${h} ` : ` ${h}`;
    else segs[0] = segs.length > 1 ? ' ' : '';
  }
  const drop = new Set(), added = [];
  for (const k of BOX_OPTIONS) {
    if (!(k in changes)) continue;
    const want = changes[k] == null ? '' : String(changes[k]);
    const own = r.options.filter(o => o.known && o.name === k);
    const first = own.find(o => !o.duplicate) || own[0];
    if (!first) { if (want !== '') added.push(`${k}:${encodeValue(want)}`); continue; }
    if (want === '') { for (const o of own) drop.add(o.index + shift); continue; }
    if (first.ok && first.value === want) continue;
    segs[first.index + shift] = keepSpace(segs[first.index + shift], `${first.key}:${encodeValue(want)}`);
  }
  if (drop.size) {
    const lastDropped = drop.has(segs.length - 1);
    segs = segs.filter((_, i) => !drop.has(i));
    if (lastDropped && segs.length) segs[segs.length - 1] = segs[segs.length - 1].trimEnd();
  }
  if (added.length) {
    const last = segs.length - 1;
    if (!segs[last].trim()) segs[last] = ' ';
    else if (!/\s$/.test(segs[last])) segs[last] += ' ';
    segs = segs.concat(added.map((a, i) => ` ${a}${i < added.length - 1 ? ' ' : ''}`));
  }
  let body = segs.join('|');
  if (!body.trim()) body = '';
  else if (/^[^\s|]/.test(body)) body = ' ' + body;
  return `${indent}{${r.lead}box${body}}${trail}`;
}

/** The stylesheet for boxes (the same rules as editor.css, "Boxes"), for a page or an export that doesn't load it. */
export const BOX_CSS = `
/* Boxes ({box …} … {box end}; box.js). The same rules are in editor.css and in box.js's BOX_CSS (for exports and
   paper), and a test keeps them equal. Named fills and border colors are --di-fill-* and --di-line-* variables, with
   light, dark, and print values; a site may set its own. A custom value (a CSS color, pixels, a length) arrives as
   a --di-box-* property set through the CSSOM (applyBoxStyles), never as a style attribute. In a dark scheme a custom
   fill is mixed with the page (--di-box-mix), so text stays readable; on paper it is mixed with white. */
:root, [data-di-theme="light"] {
  --di-fill-parchment: #f6edd6; --di-line-parchment: #a8864f; --di-fill-sky: #e4eef8; --di-line-sky: #5b86b0;
  --di-fill-mint: #e2f2e8; --di-line-mint: #4f8f6a; --di-fill-rose: #f8e3e4; --di-line-rose: #b5545c;
  --di-fill-lilac: #ece6f5; --di-line-lilac: #7d68a8; --di-fill-stone: #eeece8; --di-line-stone: #8a847a;
  --di-box-mix: 100%; --di-box-under: #ffffff;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-di-theme="light"]) {
    --di-fill-parchment: #3a3120; --di-line-parchment: #c9a66b; --di-fill-sky: #1d2c3c; --di-line-sky: #7fa8d1;
    --di-fill-mint: #1c3127; --di-line-mint: #74b48e; --di-fill-rose: #3a2226; --di-line-rose: #d98088;
    --di-fill-lilac: #2c2540; --di-line-lilac: #a893d6; --di-fill-stone: #2a2825; --di-line-stone: #9a948a;
    --di-box-mix: 30%; --di-box-under: #171614;
  }
  [data-di-theme="light"] { --di-box-mix: 100%; --di-box-under: #ffffff; }
}
[data-di-theme="dark"] {
  --di-fill-parchment: #3a3120; --di-line-parchment: #c9a66b; --di-fill-sky: #1d2c3c; --di-line-sky: #7fa8d1;
  --di-fill-mint: #1c3127; --di-line-mint: #74b48e; --di-fill-rose: #3a2226; --di-line-rose: #d98088;
  --di-fill-lilac: #2c2540; --di-line-lilac: #a893d6; --di-fill-stone: #2a2825; --di-line-stone: #9a948a;
  --di-box-mix: 30%; --di-box-under: #171614;
}
:where(.di-article) .di-box {
  display: flow-root; box-sizing: border-box; max-width: 100%; margin: 1.25rem 0;
  padding: var(--di-box-padding, var(--di-box-p, 1em 1.25em));
  border: var(--di-box-border, var(--di-box-bw, 1px)) var(--di-box-style, solid) var(--di-box-color, var(--di-box-line, var(--di-line, #c9c3b8)));
  border-radius: var(--di-box-radius, var(--di-box-r, 6px));
  background: var(--di-box-bg, transparent);
  break-inside: avoid; page-break-inside: avoid;
}
:where(.di-article) .di-box > :first-child { margin-top: 0; }
:where(.di-article) .di-box > :last-child { margin-bottom: 0; }
:where(.di-article) .di-box-title { margin: 0 0 .65rem; font: 700 .78rem/1.3 var(--di-sans, system-ui, sans-serif); letter-spacing: .07em; text-transform: uppercase; }
.di-box-border-thin { --di-box-bw: 1px; } .di-box-border-medium { --di-box-bw: 2px; } .di-box-border-thick { --di-box-bw: 4px; }
.di-box-style-solid { --di-box-style: solid; } .di-box-style-dashed { --di-box-style: dashed; } .di-box-style-dotted { --di-box-style: dotted; }
.di-box-style-double { --di-box-style: double; --di-box-bw: 3px; } .di-box-style-double.di-box-border-thick { --di-box-bw: 5px; }
.di-box-style-none { --di-box-style: none; }
.di-box-radius-none { --di-box-r: 0; } .di-box-radius-small { --di-box-r: 3px; } .di-box-radius-medium { --di-box-r: 6px; } .di-box-radius-large { --di-box-r: 14px; }
.di-box-padding-none { --di-box-p: 0; } .di-box-padding-small { --di-box-p: .55em .8em; } .di-box-padding-medium { --di-box-p: 1em 1.25em; } .di-box-padding-large { --di-box-p: 1.5em 1.85em; }
.di-box-color-parchment { --di-box-line: var(--di-line-parchment); } .di-box-color-sky { --di-box-line: var(--di-line-sky); }
.di-box-color-mint { --di-box-line: var(--di-line-mint); } .di-box-color-rose { --di-box-line: var(--di-line-rose); }
.di-box-color-lilac { --di-box-line: var(--di-line-lilac); } .di-box-color-stone { --di-box-line: var(--di-line-stone); }
.di-box-color-ink { --di-box-line: var(--di-ink, currentColor); } .di-box-color-muted { --di-box-line: var(--di-muted, #5d5850); }
.di-box-color-accent { --di-box-line: var(--di-accent, #7a2e1f); }
.di-box-fill-none { --di-box-bg: transparent; }
.di-box-fill-parchment { --di-box-bg: var(--di-fill-parchment); } .di-box-fill-sky { --di-box-bg: var(--di-fill-sky); }
.di-box-fill-mint { --di-box-bg: var(--di-fill-mint); } .di-box-fill-rose { --di-box-bg: var(--di-fill-rose); }
.di-box-fill-lilac { --di-box-bg: var(--di-fill-lilac); } .di-box-fill-stone { --di-box-bg: var(--di-fill-stone); }
.di-box-fill-custom { --di-box-bg: color-mix(in srgb, var(--di-box-fill, transparent) var(--di-box-mix, 100%), var(--di-box-under, #ffffff)); }
/* Floats first, so a width given beside them wins. A floated box keeps the same 1.25rem from the text beside and
   below it as a box that doesn't float keeps above and below. */
:where(.di-article) .di-box-float-left { float: left; width: 40%; max-width: 60%; margin: .3rem 1.25rem 1.25rem 0; }
:where(.di-article) .di-box-float-right { float: right; width: 40%; max-width: 60%; margin: .3rem 0 1.25rem 1.25rem; }
:where(.di-article) .di-box-width-fit { width: fit-content; }
:where(.di-article) .di-box-width-full { width: auto; }
:where(.di-article) .di-box-width-custom { width: var(--di-box-width, auto); }
:where(.di-article) .di-box-align-left { margin-right: auto; }
:where(.di-article) .di-box-align-center { margin-inline: auto; }
:where(.di-article) .di-box-align-right { margin-left: auto; margin-right: 0; }
/* What follows a floated box starts below it at the notes or a break; and the article ends below it. Headings stop it
   by the document's layout.clear_at (# and ## by default), with a .di-clear before them, as {break wrap} does anywhere. */
:where(.di-article) :is(.di-box-float-left, .di-box-float-right) ~ :is(.endnotes, .citation-endnotes, .footnotes, .footnote, .di-break) { clear: both; }
:where(.di-article):has(.di-box-float-left, .di-box-float-right)::after { content: ""; display: block; clear: both; }
/* Narrow: a floated box is full width again. */
@media (max-width: 36rem) {
  :where(.di-article) :is(.di-box-float-left, .di-box-float-right) { float: none; width: auto; max-width: 100%; margin: 1.25rem 0; }
}
@container di-read (max-width: 30rem) {
  :where(.di-article) :is(.di-box-float-left, .di-box-float-right) { float: none; width: auto; max-width: 100%; margin: 1.25rem 0; }
}
/* Paper: short boxes never split (break-inside above), floats still float, and fills print lightly. */
@media print {
  :root, [data-di-theme], .di-editor[data-di-theme] {
    --di-fill-parchment: #fbf6ea; --di-line-parchment: #a8864f; --di-fill-sky: #f1f6fb; --di-line-sky: #5b86b0;
    --di-fill-mint: #f0f8f3; --di-line-mint: #4f8f6a; --di-fill-rose: #fcf1f2; --di-line-rose: #b5545c;
    --di-fill-lilac: #f5f2fa; --di-line-lilac: #7d68a8; --di-fill-stone: #f6f5f3; --di-line-stone: #8a847a;
    --di-box-mix: 40%; --di-box-under: #ffffff;
  }
  :where(.di-article) .di-box { print-color-adjust: exact; -webkit-print-color-adjust: exact; color: #000; }
  :where(.di-article) :is(.di-box-float-left, .di-box-float-right) { max-width: 50%; }
}
`;

/** The end line. */
export const BOX_END = '{box end}';

/**
 * Where Insert → Box goes: around the selection's whole lines (or at the cursor, with an empty line for the text),
 * with blank lines around the block as needed. With the cursor or the selection in a block quote or a list, around
 * the whole quote or list (`around` says which). Returns { start, end, text, caret: [a, b], around? } (the caret, from
 * start). `asIs` skips that widening; `close` is the end line (BOX_END; align.js passes its own).
 */
export function boxInsert(value, start, end, opener, { asIs = false, close = BOX_END } = {}) {
  const v = String(value);
  // In a block quote or a list (the cursor, or either end of the selection): around the whole quote or list, since a
  // box can't go inside one (findBoxes refuses it there), and splitting one would split its sentences.
  const whole = !asIs && containerAround(v, start, end);
  if (whole) return { ...boxInsert(v, whole.start, whole.end, opener, { asIs: true, close }), around: whole.kind };
  if (start !== end) {
    let a = v.lastIndexOf('\n', start - 1) + 1, z = v.indexOf('\n', end - (v[end - 1] === '\n' ? 1 : 0));
    if (z < 0) z = v.length;
    const inner = v.slice(a, z).replace(/^\n+|\n+$/g, '');
    const before = v.slice(0, a), after = v.slice(z);
    const pre = !before ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
    const post = !after ? '\n' : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
    const text = pre + opener + '\n' + inner + '\n' + close + post;
    const from = pre.length + opener.length + 1;
    return { start: a, end: z, text, caret: [from, from + inner.length] };
  }
  const before = v.slice(0, start), after = v.slice(end);
  const pre = !before ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const post = after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  const text = pre + opener + '\n\n' + close + post;
  const from = pre.length + opener.length + 1;
  return { start, end, text, caret: [from, from] };
}

/**
 * The block quote or list a cursor or selection is in, from its first line to the end of its last: { kind: 'quote' |
 * 'list', start, end }, or null at the top level (containerMarks, code.js). A list runs across blank lines between
 * its items.
 */
export function containerAround(value, start, end = start) {
  const v = String(value ?? ''), lines = v.split('\n'), marks = containerMarks(lines);
  const lineOf = pos => (v.slice(0, pos).match(/\n/g) || []).length;
  let a = lineOf(start), z = lineOf(Math.max(start, end - (end > start && v[end - 1] === '\n' ? 1 : 0)));
  const kind = marks[a] || marks[z];
  if (!kind) return null;
  if (!marks[a]) a = z;
  if (!marks[z]) z = a;
  const joins = (j, step) => marks[j] === kind || (kind === 'list' && !lines[j].trim() && marks[j + step] === 'list');
  while (a > 0 && joins(a - 1, -1)) a--;
  while (z < lines.length - 1 && joins(z + 1, 1)) z++;
  while (!lines[a].trim() && a < z) a++;
  while (!lines[z].trim() && z > a) z--;
  const offset = j => lines.slice(0, j).reduce((n, l) => n + l.length + 1, 0);
  return { kind, start: offset(a), end: offset(z) + lines[z].length };
}

/**
 * What Delete (keep the text) takes out: the opener's and end's lines, with their line endings, so the text inside
 * stays where it was. Returns two ranges, later first, to apply in that order.
 */
export function boxUnwrap(value, b) {
  const lineEnd = (z) => (value[z] === '\n' ? z + 1 : z);
  return [{ start: b.close.start, end: lineEnd(b.close.end) }, { start: b.open.start, end: lineEnd(b.open.end) }];
}

// ---------- Drawing ----------
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CSS_NAMES = { border: 'border', color: 'color', fill: 'fill', radius: 'radius', padding: 'padding', width: 'width' };

/** A box's classes: what the stylesheet (editor.css, "Boxes") draws. Only known words become classes. */
export function boxClasses(box) {
  const c = ['di-box'];
  if (box.preset && box.presetKnown) c.push('di-box-preset-' + box.preset.replace(/:/g, '-'));
  if (box.border) c.push(box.css.border ? 'di-box-border-custom' : 'di-box-border-' + box.border);
  if (box.style) c.push('di-box-style-' + box.style);
  if (box.color) c.push(box.css.color ? 'di-box-color-custom' : 'di-box-color-' + box.color);
  if (box.fill) c.push(box.css.fill ? 'di-box-fill-custom' : 'di-box-fill-' + box.fill);
  if (box.radius) c.push(box.css.radius ? 'di-box-radius-custom' : 'di-box-radius-' + box.radius);
  if (box.padding) c.push(box.css.padding ? 'di-box-padding-custom' : 'di-box-padding-' + box.padding);
  if (box.width) c.push(box.css.width ? 'di-box-width-custom' : 'di-box-width-' + box.width);
  if (box.float && box.float !== 'none') c.push('di-box-float-' + box.float);
  else if (box.align) c.push('di-box-align-' + box.align);
  if (box.title) c.push('di-box-titled');
  return c;
}

/**
 * The custom values as CSS custom properties: { '--di-box-fill': '#f6edd6', '--di-box-width': '40%' }. Every value
 * has passed checkBoxOption, so it is a color, a number of pixels, or a length, and nothing else.
 */
export function boxStyleVars(box) {
  return Object.fromEntries(Object.entries(box.css || {}).map(([k, v]) => ['--di-box-' + CSS_NAMES[k], v]));
}

/**
 * The opening of a box's HTML, up to and including its title. A host closes it with BOX_CLOSE.
 *   <aside class="di-box di-box-preset-read-aloud …" id="box:spell" aria-labelledby="box:spell-title"
 *     data-di-box-fill="#f6edd6"><p class="di-box-title" id="box:spell-title">Read aloud</p>
 * Custom values travel as data-di-box-* attributes, never as a style attribute (a strict Content Security Policy
 * refuses those): applyBoxStyles() turns them into custom properties through the CSSOM, which the policy allows.
 * @param {object} box  resolveBox's result.
 * @param {{ id?: string, titleHTML?: string }} [o]  An id for the title (when the box has no label), and the title as
 *   HTML (its citations and math drawn); default the title, escaped.
 */
export function boxOpenHTML(box, { id = '', titleHTML } = {}) {
  const label = BOX_LABEL.test(box.label || '') ? box.label : '';
  const tid = (label || id) ? `${label || id}-title` : '';
  const named = box.title ? (tid ? ` aria-labelledby="${esc(tid)}"` : ` aria-label="${esc(box.title)}"`)
    : ` aria-label="${esc(box.presetLabel || 'Box')}"`;
  const data = Object.entries(box.css || {}).map(([k, v]) => ` data-di-box-${CSS_NAMES[k]}="${esc(v)}"`).join('');
  const title = box.title ? `<p class="di-box-title"${tid ? ` id="${esc(tid)}"` : ''}>${titleHTML ?? esc(box.title)}</p>` : '';
  return `<aside class="${esc(boxClasses(box).join(' '))}"${label ? ` id="${esc(label)}"` : ''}${named}${data}>${title}`;
}
export const BOX_CLOSE = '</aside>';

/**
 * Give boxes their custom values (data-di-box-* → --di-box-* custom properties), checked again here, so HTML from
 * anywhere can't put other CSS on the page. Call it on the element the article's HTML went into (the editor's
 * preview does). Allowed under a strict Content Security Policy: it sets properties through the CSSOM.
 * @param {ParentNode} root
 */
export function applyBoxStyles(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return 0;
  let n = 0;
  for (const el of root.querySelectorAll('.di-box')) {
    for (const k of Object.values(CSS_NAMES)) {
      const v = el.getAttribute('data-di-box-' + k);
      if (v == null) continue;
      const c = checkBoxOption(k, v);
      if (c.ok && c.css) { el.style.setProperty('--di-box-' + k, c.css); n++; }
    }
  }
  return n;
}

/** What a box is called, for chips and speech: "Box: Read aloud · floats right", "Box (note)". */
export function boxLabel(box, joiner = ' · ') {
  const name = box.title ? `Box: ${box.title.replace(/\s+/g, ' ')}` : box.preset ? `Box (${box.presetLabel || box.preset})` : 'Box';
  const bits = [box.float && box.float !== 'none' && `floats ${box.float}`, box.width && box.width !== 'full' && `width ${box.width}`,
    box.fill && box.fill !== 'none' && `${box.css.fill ? box.css.fill : box.fill} fill`];
  return [name, ...bits.filter(Boolean)].join(joiner);
}

/** The two chips Tidy view shows for a box: its opener and its end. */
export function boxChips(b, plain = s => s) {
  const box = { ...b.box, title: plain(b.box.title || '') };
  const label = boxLabel(box);
  return [
    { from: b.open.start + (/^ */.exec(b.open.line.raw)[0].length), to: b.open.end - (/[ \t]*$/.exec(b.open.line.raw)[0].length), kind: 'box', text: label, explain: explainBox(box),
      title: `${boxLabel(box, ', ')}: the start of a box. Click, or press Enter just before it, to change it.` },
    { from: b.close.start + (/^ */.exec(b.close.raw)[0].length), to: b.close.end - (/[ \t]*$/.exec(b.close.raw)[0].length), kind: 'box-end', text: 'End of box', explain: explainBoxEnd(box),
      title: `The end of ${box.title ? `the box “${box.title}”` : 'a box'}. Click, or press Enter just before it, to change the box.` }
  ];
}
