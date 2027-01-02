// draft.inator: the space and the line between a section's columns, `{break section | columns:2 | gap:1cm | divider:yes}`
// (docs/data-contract.md, "Breaks"). The line is a class, di-columns-divider. The gap is the writer's own length, so the
// wrapper carries it as data-di-column-gap, never a style attribute (a strict Content Security Policy refuses those):
// applyColumnGaps() sets it through the CSSOM in the preview, and columnStyleCSS() writes rules for print, Pages, and a
// downloaded page. Every value is checked here, so the text can't put other CSS on the page. An article with neither
// option gets no attribute, class, or rule. The line's own look (divider_width:, divider_style:, divider_color:) goes the
// same way, in data-di-divider-* attributes. Pure, but for applyColumnGaps (given the elements).

import { COLORS, FILLS, safeColor } from './box.js';

const MM = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: 25.4 / 96 };
/** The widest gap a section can ask for, in millimeters (about 4 inches). */
export const MAX_GAP = 100;

/** Whether a gap is one the editor draws: 0, or a number with mm, cm, in, pt, pc, or px, up to MAX_GAP. */
export function validGap(v) {
  const m = /^(\d{1,4}(?:\.\d{1,3})?)(mm|cm|in|pt|pc|px)$/.exec(String(v ?? ''));
  return v === '0' || (!!m && m[1] * MM[m[2]] <= MAX_GAP);
}

/** The thickest line between columns, in millimeters (12 points). */
export const MAX_LINE = 12 * MM.pt + 0.001;
/** How a line between columns can be drawn. */
export const LINE_STYLES = Object.freeze(['solid', 'dashed', 'dotted', 'double']);
/** Whether a line's thickness is one the editor draws: a number over 0 with mm, cm, in, pt, pc, or px, up to 12 points. */
export function validLineWidth(v) {
  const m = /^(\d{1,3}(?:\.\d{1,3})?)(mm|cm|in|pt|pc|px)$/.exec(String(v ?? ''));
  return !!m && +m[1] > 0 && m[1] * MM[m[2]] <= MAX_LINE;
}
/** Whether a line's color is one the editor draws: a box's named colors (box.js), or a plain CSS color. */
export const validLineColor = v => COLORS.some(c => c.id === v) || (v !== 'transparent' && !!safeColor(v));
/**
 * A line's color as the writer typed it, as it is written: a palette name in any case ("Rose"), and a hex color typed
 * without its # ("73a") gets one, which `guessed` says, so the writer can be told.
 * @returns {{ color: string|null, guessed: boolean, ok: boolean }}  `color` null for an empty box.
 */
export function readLineColor(typed) {
  const v = String(typed ?? '').trim(), low = v.toLowerCase();
  if (!v) return { color: null, guessed: false, ok: true };
  if (COLORS.some(c => c.id === low)) return { color: low, guessed: false, ok: true };
  if (validLineColor(v)) return { color: v, guessed: false, ok: true };
  const guessed = validLineColor('#' + v);
  return { color: guessed ? '#' + v : v, guessed, ok: guessed };
}
// Named colors are box.js's variables, with their light values behind them for a page without them.
const NAMED_LINES = { parchment: '#a8864f', sky: '#5b86b0', mint: '#4f8f6a', rose: '#b5545c', lilac: '#7d68a8', stone: '#8a847a' };
const lineColor = v => (FILLS.some(f => f.id === v) ? `var(--di-line-${v}, ${NAMED_LINES[v]})`
  : { ink: 'var(--di-ink, currentColor)', muted: 'var(--di-muted, #5d5850)', accent: 'var(--di-accent, #7a2e1f)' }[v] || safeColor(v));

/**
 * A line's look as CSS, each part null where the text says nothing: `{ width, style, color }`. A double line is thick
 * enough to show as two, and no line is wider than a gap the text gives, so it never covers words.
 */
export function lineLook({ width = null, style = null, color = null, gap = null } = {}) {
  const s = LINE_STYLES.includes(style) ? style : null;
  let w = validLineWidth(width) ? width : s === 'double' ? '2.25pt' : s === 'dotted' ? '1.5pt' : null;
  if (w && s === 'double' && w !== '2.25pt') w = `max(2.25pt, ${w})`;
  if (w && validGap(gap)) w = `min(${w}, ${gap === '0' ? '1px' : gap})`;
  return { width: w, style: s, color: validLineColor(color) ? lineColor(color) : null };
}
const lookOf = get => lineLook({ width: get('data-di-divider-width'), style: get('data-di-divider-style'), color: get('data-di-divider-color'), gap: get('data-di-column-gap') });

// Where lengths are in inches; everywhere else, metric.
const INCHES = new Set(['US', 'LR']);
/**
 * A gap as the writer typed it, as it is written: a space before the unit goes, a decimal comma is a point, and a
 * number alone gets the unit its reader would expect from the locale: up to 3, centimeters (inches in the US); more,
 * millimeters (points in the US). The unit is always written, so the text means the same for everyone who opens it.
 * @param {string} typed
 * @param {string} [locale]  The writer's (navigator.language); metric when it names no country.
 * @returns {{ gap: string|null, guessed: boolean, ok: boolean }}  `gap` null for an empty box (the usual gap).
 */
export function readGap(typed, locale = '') {
  const v = String(typed ?? '').trim().toLowerCase().replace(/^(\d*),(\d)/, '$1.$2').replace(/^\./, '0.').replace(/(\d)\s+(?=[a-z]+$)/, '$1');
  if (!v) return { gap: null, guessed: false, ok: true };
  const bare = /^\d+(?:\.\d+)?$/.test(v) && +v > 0;
  const us = INCHES.has((/[-_]([a-z]{2})\b/i.exec(String(locale || ''))?.[1] || '').toUpperCase());
  const gap = /^0+(?:\.0+)?$/.test(v) ? '0' : bare ? v + (+v <= 3 ? (us ? 'in' : 'cm') : us ? 'pt' : 'mm') : v;
  return { gap, guessed: bare, ok: validGap(gap) };
}

/**
 * The CSS column-gap for a section of n columns: as written, but all its gaps together always less than half the
 * width, so a wide gap on a narrow page or screen leaves the columns room for words.
 */
export const gapValue = (gap, n) => `min(${gap === '0' ? '0px' : gap}, ${Math.round(5000 / n) / 100}%)`;

/** Give sections their own gap, and their line its look (the CSSOM; allowed under a strict policy). Returns how many gaps. */
export function applyColumnGaps(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return 0;
  let n = 0;
  for (const d of root.querySelectorAll('.di-columns[data-di-column-gap]')) {
    const gap = d.getAttribute('data-di-column-gap'), columns = /\bdi-columns-([2-6])\b/.exec(d.className)?.[1];
    if (columns && validGap(gap)) { d.style.setProperty('column-gap', gapValue(gap, +columns)); n++; }
  }
  for (const d of root.querySelectorAll('.di-columns-divider')) {
    const look = lookOf(k => d.getAttribute(k));
    if (look.width) d.style.setProperty('column-rule-width', `max(1px, ${look.width})`);
    if (look.style) d.style.setProperty('column-rule-style', look.style);
    if (look.color) d.style.setProperty('column-rule-color', look.color);
  }
  return n;
}

// The line is a whole pixel: Safari draws none at all for half a one on a page shown smaller than life. On paper,
// print-columns.js draws its own, half a point.
/** Rules for the gaps and dividers an article uses, under `scope`; '' when it uses none. */
export function columnStyleCSS(html, scope = '.di-paper') {
  const rules = new Set(), s = String(html ?? '');
  for (const [tag, n] of s.matchAll(/<div class="di-columns di-columns-([2-6])\b[^>]*>/g)) {
    const gap = /\sdata-di-column-gap="([^"]*)"/.exec(tag)?.[1];
    if (validGap(gap)) rules.add(`${scope} .di-columns-${n}[data-di-column-gap="${gap}"] { column-gap: ${gapValue(gap, +n)}; }`);
    if (!/^[^>]*class="[^"]*\bdi-columns-divider\b/.test(tag)) continue;
    rules.add(`${scope} .di-columns-divider { column-rule: 1px solid #777; }`);
    // Each look by the attributes it has; a rule with more of them is the more particular one, and wins.
    const get = k => new RegExp(`\\s${k}="([^"]*)"`).exec(tag)?.[1], look = lookOf(get), { width = null, style, color } = look;
    if (!width && !style && !color) continue;
    const ok = { 'data-di-divider-width': validLineWidth, 'data-di-divider-style': v => LINE_STYLES.includes(v), 'data-di-divider-color': validLineColor, 'data-di-column-gap': validGap };
    const at = Object.keys(ok).filter(k => get(k) != null && ok[k](get(k))).map(k => `[${k}="${get(k)}"]`).join('');
    // The same look for the lines print-columns.js draws, without the screen's whole pixel.
    rules.add(`${scope} .di-columns-divider${at} { column-rule: ${width ? `max(1px, ${width})` : '1px'} ${style || 'solid'} ${color || '#777'};`
      + ` --di-rule-width: ${width || '.5pt'}; --di-rule-style: ${style || 'solid'}; --di-rule-color: ${color || '#777'}; }`);
  }
  return [...rules].join('\n');
}
