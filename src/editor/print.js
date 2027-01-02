// draft.inator: the article on paper. Pure (no window, no document, no browser or Node APIs), so the editor's
// File → Print…, a host's own page, and a server with headless Chrome all make the same paper document:
//
//   printHTML({ article, title, settings, page, locale, … })  →  one HTML document, with its own print stylesheet
//   printCSS({ … })                                             →  that stylesheet alone (for a page under a strict CSP,
//                                                                  which adopts it rather than inlining it)
//
// `article` is the article's HTML as renderArticle (editor.js) or the preview draws it; editor.js's printDocument(text,
// settings, options) renders the Markdown and calls printHTML in one step. See docs/editor.md, "Printing and PDF".
//
// What CSS can't do (Chromium, Dec 2026): notes at the foot of their page (no `float: footnote`), so footnotes print
// where the settings draw them on screen (with `placement.footnotes: page_foot`, at the end of their section); a blank
// page to reach an odd or even page (break-after: right and left break the page, nothing more); a running head that
// follows each heading (no string-set; a section's title works, by named pages: pages.js); restarting or offsetting
// page numbers, or counting a section's pages; and page numbers in browsers without @page margin boxes (Firefox,
// Safari), where the browser's own header and footer are the fallback. The editor's Pages layout (paginate.js) draws
// pages itself, and File → Print prints those when a document needs what CSS can't do.

import { BOX_CSS, checkBoxOption } from './box.js';
import { LINE_BREAK_CSS } from './spaces.js';
import { figureWidthCSS } from './figure-width.js';
import { columnStyleCSS } from './column-style.js';
import { ALIGN_CSS } from './align.js';
import { lengthMM, paperSizeName, validValue } from './document.js';
import { pageBoxCSS, htmlSections, usesSection, formatDate } from './pages.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// A string for a CSS `content:` value: quotes and backslashes escaped, line breaks and controls dropped.
const cssString = v => '"' + String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/["\\]/g, c => '\\' + c) + '"';

/** Paper sizes by name: width, height, and default margins, as CSS lengths (wider at the sides, for a readable measure). */
export const PAPER = {
  a4: { name: 'A4', width: '210mm', height: '297mm', margin: { top: '25mm', right: '30mm', bottom: '25mm', left: '30mm' } },
  letter: { name: 'Letter', width: '8.5in', height: '11in', margin: { top: '1in', right: '1.25in', bottom: '1in', left: '1.25in' } },
  legal: { name: 'Legal', width: '8.5in', height: '14in', margin: '1in' },
  a5: { name: 'A5', width: '148mm', height: '210mm', margin: '18mm' }
};

// Regions that use US Letter (the rest of the world uses A4).
const LETTER_REGIONS = new Set(['US', 'CA', 'MX', 'PH', 'CL', 'CO', 'VE', 'GT', 'PR', 'CR', 'PA', 'NI', 'SV', 'DO', 'BZ']);
const LENGTH = /^(?:0|\d+(?:\.\d+)?(?:mm|cm|in|pt|pc|px))$/;

/**
 * The page: its size and margins. From the document's settings (`page.size` and `page.margin.*`, docs/document-settings.md,
 * "Page"), where they say more than "auto" and "the paper's own"; then the given page (a host's print options); then
 * the locale: Letter in the US, Canada, and the other countries that use it, A4 everywhere else.
 * A `custom` size takes its `width` and `height` as written; without both, in a size paper can have, it is left aside as
 * "auto" is. Landscape (`page.orientation`) puts the longer side across; the margins stay on the sides they name.
 * @param {{ page?: { size?: string, width?: string, height?: string, margin?: string | { top, right, bottom, left } }, settings?: object, locale?: string }} [given]
 * @returns {{ size: string, width: string, height: string, margin: { top: string, right: string, bottom: string, left: string } }}
 *   `size` is the page in words: "Letter", "Letter, landscape", or "11 × 13 in".
 */
export function pageSetup({ page, settings, locale } = {}) {
  const doc = settings && typeof settings.page === 'object' && settings.page ? settings.page : {};
  const host = page && typeof page === 'object' ? page : {};
  const region = (/[-_]([A-Za-z]{2})\b/.exec(String(locale || '')) || [])[1];
  const byLocale = region && LETTER_REGIONS.has(region.toUpperCase()) ? 'letter' : 'a4';
  const paper = paperOf(doc) || paperOf(host) || PAPER[byLocale];
  const turned = doc.orientation === 'landscape' && lengthMM(paper.width) < lengthMM(paper.height);
  const [width, height] = turned ? [paper.height, paper.width] : [paper.width, paper.height];
  const sides = ['top', 'right', 'bottom', 'left'];
  const ok = v => typeof v === 'string' && LENGTH.test(v.trim()) ? v.trim() : null;
  const side = (m, s) => ok(typeof m === 'object' && m ? m[s] : m);
  const margin = Object.fromEntries(sides.map(s => [s, side(doc.margin, s) || side(host.margin, s) || (typeof paper.margin === 'object' ? paper.margin[s] : paper.margin)]));
  return { size: paper.name ? paper.name + (turned ? ', landscape' : '') : paperSizeName(width, height), width, height, margin };
}

// A page group's paper: one of PAPER, or a custom one (no name of its own); null when it names none. A custom paper's
// own margins are an inch (25 mm), and less on a small one, in proportion (18 mm on one the size of A5).
function paperOf(p) {
  const size = String(p.size || '').toLowerCase();
  if (size !== 'custom') return Object.hasOwn(PAPER, size) ? PAPER[size] : null;
  const [width, height] = ['width', 'height'].map(k => (typeof p[k] === 'string' && p[k].trim() && validValue('page.' + k, p[k].trim()) ? p[k].trim() : null));
  if (!width || !height) return null;
  const short = Math.min(lengthMM(width), lengthMM(height));
  return { width, height, margin: short < 180 ? `${Math.round(short * 0.12)}mm` : width.endsWith('in') ? '1in' : '25mm' };
}

/** The same page the other way around, for a section whose `orientation` isn't how the page lies; else null. */
export function turnedSetup(setup, orientation) {
  const w = lengthMM(setup.width), h = lengthMM(setup.height);
  return (orientation === 'landscape' && w < h) || (orientation === 'portrait' && w > h) ? { ...setup, width: setup.height, height: setup.width } : null;
}

/** The room a page leaves for its text inside the margins, in millimeters: { width, height } (0 when there is none). */
export function textRoom({ width, height, margin: m }) {
  const room = (all, a, b) => Math.max(0, lengthMM(all) - (lengthMM(a) ?? 0) - (lengthMM(b) ?? 0));
  return { width: room(width, m.left, m.right), height: room(height, m.top, m.bottom) };
}

/** On a short page, pictures no taller than most of it, so one and its caption fit (elsewhere PRINT_CSS's 13 cm holds). */
export function shortPageCSS(setup) {
  const most = Math.floor(textRoom(setup).height * 0.8);
  return most > 0 && most < 130 ? `.di-paper .fig img { max-height: ${most}mm; }` : '';
}

/** How tall a picture can be on a page, in millimeters: PRINT_CSS's 13 cm, or less on a short one (shortPageCSS). */
export const figureMost = setup => Math.min(130, Math.floor(textRoom(setup).height * 0.8) || 130);

/**
 * Landscape pages drawn as sheets (paginate.js, comment-notes.js), for a browser that prints them on upright paper:
 * WebKit (Safari, 27.2) ignores `@page { size }` and prints on the print window's paper, upright unless the writer
 * chooses Landscape there. Each sheet is turned a quarter, so it fills the upright paper. The body's width is the test,
 * by a container query: `(orientation)` and `(width)` answer for the print frame there, not for the paper. WebKit gives
 * a page 1.25 CSS pixels a point, then widens it to what it holds: for Letter, 765 px upright (816 once turned) and
 * 990 px lying, so the line is just past the sheet's shorter side. A browser that honors the size never meets it.
 * Nearly square paper is left as it is. The scale keeps rounding from running a sheet onto a page after it.
 */
export function turnedPrintCSS(setup, { mixed = false } = {}) {
  // Sections that lie the other way (paginate.js, di-sheet-turned): of the two kinds of sheet, the one lying is turned.
  const other = mixed && lengthMM(setup.width) < lengthMM(setup.height);
  if (other) setup = { ...setup, width: setup.height, height: setup.width };
  const pick = (c, x) => (!mixed ? c : other ? `${c}${x}` : `${c}:not(${x})`);
  const w = lengthMM(setup.width), h = lengthMM(setup.height), mm = n => `${Math.round(n * 1000) / 1000}mm`;
  if (!(w > h * 1.15)) return '';
  return `
@media print {
  body { container-type: inline-size; }
  @container (max-width: ${mm(h * 1.04)}) {
    ${`.di-sheets > :is(${pick('.di-sheet', '.di-sheet-turned')}, ${pick('.di-noted', '.di-noted-turned')})`} { transform: translateX(${mm(h)}) rotate(90deg) scale(.995); transform-origin: 0 0; margin: 0 ${mm(h - w)} ${mm(w - h - 1)} 0; }
${other ? '' : `    .di-sheets > .di-noted-more { width: ${mm(h)}; }\n`}  }
}`;
}

/** The drawn sheets of sections that lie the other way, on paper: pages of their own size, where the browser honors one. */
export const turnedSheetsCSS = setup => `
@page di-turned { size: ${setup.height} ${setup.width}; margin: 0; }
@media print {
  .di-sheets > :is(.di-sheet-turned, .di-noted-turned) { page: di-turned; }
  .di-sheet.di-sheet-turned, .di-noted.di-noted-turned { height: calc(${setup.width} - 1px); }
  .di-noted-turned > .di-sheet.di-sheet-turned { height: ${setup.width} !important; }
}`;

/**
 * The paper to choose in the print window, in words ("11 × 13 in", "A5"), where the browser can't say it itself and the
 * page isn't on the locale's everyday paper; '' when it is. Upright, as print windows list paper.
 */
export function paperToChoose(setup, locale) {
  const sides = s => [lengthMM(s.width), lengthMM(s.height)].sort((a, b) => a - b), own = sides(setup), usual = sides(pageSetup({ locale }));
  if (own.every((v, i) => Math.abs(v - usual[i]) < 1)) return '';
  const named = Object.values(PAPER).find(p => sides(p).every((v, i) => Math.abs(v - own[i]) < 0.5));
  return named ? named.name : lengthMM(setup.width) > lengthMM(setup.height) ? paperSizeName(setup.height, setup.width) : paperSizeName(setup.width, setup.height);
}

/**
 * The Paper size setting's first choice in words, with the paper it gives here: "Automatic (Letter)". The same in the
 * preview's bar and in Document settings.
 * @param {(settings: object) => { size: string }} setupFor  The page some settings give (pageSetup, with the host's
 *   page and the locale).
 */
export const automaticPaper = setupFor => `Automatic (${setupFor({ page: { size: 'auto' } }).size})`;

/** The serif text face, from fonts already on the reader's system: nothing is fetched. */
export const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Charter, "Bitstream Charter", "Sitka Text", Cambria, "Noto Serif", "DejaVu Serif", Georgia, serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace';

/**
 * The print stylesheet's fixed part: paper typography for an article as renderArticle draws it. printCSS adds the
 * page (size, margins, page numbers, running head) and the choices.
 */
export const PRINT_CSS = `
:root { color-scheme: light only; }
html { background: #fff; color: #000; }
body { margin: 0; background: #fff; color: #000; }
.di-paper { font: 11pt/1.4 ${SERIF}; font-kerning: normal; font-variant-ligatures: common-ligatures;
  text-rendering: optimizeLegibility; hyphens: auto; -webkit-hyphens: auto; orphans: 3; widows: 3; }
.di-paper * { color: inherit; background: transparent; box-shadow: none; text-shadow: none; }
.di-paper p { margin: 0; text-align: justify; text-wrap: pretty; }
.di-paper.di-ragged p { text-align: left; }
.di-paper p + p { text-indent: 1.4em; }
.di-paper :where(ul, ol, blockquote, pre, figure, table, .di-equation) { margin: .7em 0; }
.di-paper :is(ul, ol) { padding-left: 1.6em; }
.di-paper li { margin: .15em 0; }
.di-paper li > p { text-indent: 0; }
.di-paper blockquote { margin-inline: 1.6em; padding: 0; border: 0; font-size: .95em; }
.di-paper blockquote p { text-indent: 0; }
.di-paper :is(h1, h2, h3, h4, h5, h6) { font-family: ${SERIF}; color: #000; break-after: avoid-page; break-inside: avoid; hyphens: manual;
  text-align: left; line-height: 1.25; }
/* Keep a heading with the start of what follows (Chromium honors break-after: avoid only partly). */
.di-paper :is(h2, h3, h4, h5, h6)::after { content: ""; display: block; height: 3.5em; margin-bottom: -3.5em; }
.di-paper h1 { font-size: 18pt; font-weight: 600; text-align: center; margin: 0 0 1.4em; line-height: 1.2; text-wrap: balance; }
.di-paper h2 { font-size: 12pt; font-weight: 700; margin: 1.5em 0 .5em; }
.di-paper h3 { font-size: 10.5pt; font-weight: 700; margin: 1.2em 0 .4em; }
.di-paper :is(h4, h5, h6) { font-size: 10.5pt; font-weight: 400; font-style: italic; margin: 1em 0 .3em; }
.di-paper :is(h1, h2, h3, h4, h5, h6) + p { text-indent: 0; }
.di-paper :is(figure, .di-equation, table, pre) + p { text-indent: 0; }
.di-paper sup, .di-paper sub { line-height: 0; font-size: .72em; }
.di-paper code { font: .88em/1.3 ${MONO}; background: none; padding: 0; }
.di-paper pre { font-size: .9em; white-space: pre-wrap; border-left: 1.5pt solid #999; padding-left: .8em; break-inside: avoid; }
.di-paper pre code { font-size: 1em; }
.di-paper hr { border: 0; border-top: .5pt solid #000; margin: 1.2em 25%; }
.di-paper img, .di-paper svg { max-width: 100%; }

/* Links print as their words; a cross-reference as its number ("Figure 2"); a citation as its text. */
.di-paper a { color: inherit; text-decoration: none; border: 0; }
.di-urls .di-paper a[href^="http"]:not(.citation-cite):not(.cite)::after { content: " <" attr(href) ">"; font-size: .85em; word-break: break-all; hyphens: none; }

/* Figures and tables: never split, captions kept with them; numbers in bold ("Figure 2.") as papers set them. */
.di-paper figure { break-inside: avoid; page-break-inside: avoid; }
.di-paper .fig { margin: 1.1em auto; text-align: center; }
.di-paper .fig img { display: block; margin: 0 auto; width: auto; max-width: 100%; max-height: 13cm; height: auto; border-radius: 0; }
.di-paper .fig.width-third { width: 33.333%; } .di-paper .fig.width-half { width: 50%; }
.di-paper .fig.width-custom { width: var(--di-fig-width, auto); max-width: 100%; } .di-paper .fig.width-two-thirds { width: 66.666%; } .di-paper .fig:is(.width-full, .align-full, .align-wide) { width: 100%; margin-inline: 0; }
.di-paper .fig.align-left:not(.wrap) { margin-left: 0; } .di-paper .fig.align-right:not(.wrap) { margin-right: 0; }
.di-paper .fig.align-left.wrap { float: left; margin: .2em 1.2em .6em 0; }
.di-paper .fig.align-right.wrap { float: right; margin: .2em 0 .6em 1.2em; }
.di-paper .fig.wrap img { width: 100%; }
.di-paper figcaption, .di-paper .di-table-caption { font-size: 9pt; line-height: 1.35; text-align: left; hyphens: auto; color: #000; font-family: ${SERIF}; }
.di-paper .fig figcaption { margin-top: .45em; }
.di-paper .fig figcaption small { display: block; font-size: 8pt; color: #333; margin-top: .1em; }
.di-paper .di-fig-number { font-weight: 700; }
.di-paper .di-missing { border: .5pt dashed #777; padding: 2em 1em; font-size: 9pt; text-align: center; color: #333; }
.di-paper .di-table { display: table; margin: 1.1em auto; max-width: 100%; }
.di-paper .di-table-title { display: table-caption; caption-side: top; margin: 0 0 .4em; }
.di-paper .di-table-caption { display: table-caption; caption-side: bottom; margin: .4em 0 0; text-indent: 0; }
/* Tables as papers set them (booktabs): rules above and below, a thin one under the header, no lines between columns. */
.di-paper table { border-collapse: collapse; margin-inline: auto; font-size: 9.5pt; line-height: 1.3; font-variant-numeric: tabular-nums lining-nums;
  border-top: 1pt solid #000; border-bottom: 1pt solid #000; }
.di-paper .di-table table { width: auto; min-width: 16em; margin: 0; }
.di-paper thead { display: table-header-group; }
.di-paper tr { break-inside: avoid; }
.di-paper th, .di-paper td { border: 0; padding: .25em .7em; text-align: left; vertical-align: top; background: none; }
.di-paper th { font-weight: 600; border-bottom: .5pt solid #000; }
.di-paper :is(th, td):first-child { padding-left: 0; } .di-paper :is(th, td):last-child { padding-right: 0; }
.di-paper :is(th, td)[align="right"] { text-align: right; } .di-paper :is(th, td)[align="center"] { text-align: center; }
.di-paper caption { caption-side: top; font-size: 9pt; text-align: left; padding-bottom: .4em; }

/* Displayed equations: centered, with the number flush right. */
.di-paper .di-equation { display: grid; grid-template-columns: 3em minmax(0, 1fr) 3em; align-items: center; break-inside: avoid; padding: 0; margin: .8em 0; }
.di-paper .di-equation > :first-child { grid-column: 2; text-align: center; display: block; overflow: visible; }
.di-paper .di-equation math { display: inline-block; font-size: 1.05em; }
.di-paper .di-eq-number { grid-column: 3; justify-self: end; font-variant-numeric: tabular-nums lining-nums; white-space: nowrap; }
.di-paper math { font-family: "STIX Two Math", "Cambria Math", "Latin Modern Math", "DejaVu Math TeX Gyre", math, ${SERIF}; }
.di-paper .di-math-message, .di-paper .di-math-error { font-size: 9pt; }

/* Notes and references at the end: small, with hanging indents for the references. */
.di-paper :is(.footnote, .endnotes, .citation-endnotes) { clear: both; margin-top: 1.6em; font-size: 9pt; line-height: 1.35; border: 0; padding: 0; }
.di-paper :is(.footnote, .endnotes, .citation-endnotes) h2 { font: 700 10.5pt/1.25 ${SERIF}; margin: 0 0 .6em; }
.di-paper .footnote hr { display: none; }
.di-paper .footnote ol { padding-left: 1.4em; margin: 0; }
.di-paper .footnote li { margin: 0 0 .3em; }
.di-paper .footnote li p { text-align: left; }
.di-paper :is(.endnotes, .citation-endnotes) li { text-align: left; margin: 0 0 .35em; break-inside: avoid; hyphens: manual; }
.di-paper:not(.di-refs-numbered) :is(.endnotes, .citation-endnotes) ol { list-style: none; padding: 0; margin: 0; }
.di-paper:not(.di-refs-numbered) :is(.endnotes, .citation-endnotes) li { padding-left: 1.6em; text-indent: -1.6em; }
.di-paper.di-refs-numbered :is(.endnotes, .citation-endnotes) ol { padding-left: 2em; margin: 0; }
.di-paper .unresolved { font-style: italic; }
.di-paper [data-ci-state="unresolved-placeholder"] { font-style: italic; }

/* Breaks: the break and no marker. A box that isn't drawn can't break a page, so the marker is emptied, not removed. */
.di-paper .di-break { display: block; height: 0; margin: 0; padding: 0; border: 0; overflow: hidden; visibility: hidden; clear: both; }
.di-paper .di-break::before, .di-paper .di-break::after { content: none; }
.di-paper :is(.di-break-page, .di-break-start-new-page) { break-after: page; page-break-after: always; }
.di-paper .di-break-start-odd { break-after: right; page-break-after: right; }
.di-paper .di-break-start-even { break-after: left; page-break-after: left; }
.di-paper .di-break-column { break-after: column; }
/* Stop wrapping ({break wrap}, and before a heading at layout.clear_at): an empty block that clears, never seen. */
.di-paper :is(.di-break-wrap, .di-clear) { display: block; clear: both; height: 0; margin: 0; padding: 0; border: 0; }
.di-paper .di-columns { column-gap: 7mm; column-fill: balance; margin: .7em 0; }
.di-paper .di-columns-2 { column-count: 2; } .di-paper .di-columns-3 { column-count: 3; } .di-paper .di-columns-4 { column-count: 4; }
.di-paper .di-columns-5 { column-count: 5; } .di-paper .di-columns-6 { column-count: 6; }
.di-paper .di-columns :is(figure, table) { break-inside: avoid-column; }
.di-paper .di-columns-fill { column-fill: auto; }
.di-paper .di-columns p { text-align: left; }
.di-paper .di-new-page { break-before: page; page-break-before: always; }

/* Nothing that only works on screen: buttons, chips, hover panels, note actions, back-links, and a figure's live
   version (its static copy, [data-print-static], prints instead). */
.di-paper :is(button, input, select, textarea, dialog, [role="dialog"], [role="tooltip"], .di-no-print, [data-print-live], [data-print="hide"],
  .citation-note-actions, .citation-backlinks, .footnote-backref, .di-notes-said, .di-chip, .citation-inspector-panel, .di-here::after) { display: none !important; }
.di-paper [data-print-static] { display: block !important; }
.di-paper span[data-print-static] { display: inline !important; }
`.trim();

/**
 * Boxes ({box}, box.js) on paper, after BOX_CSS: PRINT_CSS clears every background, so a box's fill is given back
 * (box.js's print palette, light); its title keeps its own spacing; and floats still float, since a page's text width
 * (about 36rem) would otherwise meet BOX_CSS's narrow-screen rule, which unfloats them. Widths given beside a float win.
 */
export const PRINT_BOX_CSS = `
.di-paper .di-box { background: var(--di-box-bg, transparent); break-inside: avoid; page-break-inside: avoid; margin: 1em 0; }
.di-paper .di-box-title { margin: 0 0 .45em; text-indent: 0; text-align: left; hyphens: manual; }
.di-paper .di-box > p:first-of-type, .di-paper .di-box-title + p { text-indent: 0; }
.di-paper .di-box-float-left { float: left; width: 40%; max-width: 50%; margin: .2em 1.2em .6em 0; }
.di-paper .di-box-float-right { float: right; width: 40%; max-width: 50%; margin: .2em 0 .6em 1.2em; }
.di-paper .di-box-width-fit { width: fit-content; } .di-paper .di-box-width-full { width: auto; }
.di-paper .di-box-width-custom { width: var(--di-box-width, auto); }
.di-paper .di-box-float-left.di-box-width-full, .di-paper .di-box-float-right.di-box-width-full { width: auto; max-width: 100%; }
`.trim();

const BOX_VALUE = /\sdata-di-box-(border|color|fill|radius|padding|width)="([^"]*)"/g;
const unescapeAttr = v => v.replace(/&(?:quot|#34|#x22);/gi, '"').replace(/&(?:#39|#x27|apos);/gi, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/**
 * A box's custom values (data-di-box-* attributes; box.js's boxOpenHTML) as rules of the print stylesheet itself:
 *   .di-paper .di-box[data-di-box-fill="#f6edd6"] { --di-box-fill: #f6edd6; }
 * so they reach paper with no style attribute (a strict CSP refuses those) and no script (a server's PDF has none).
 * Each value is checked again (checkBoxOption), so the article can't put other CSS in the stylesheet.
 * @param {string} html  The article's HTML.
 * @returns {string}
 */
export function boxValueCSS(html) {
  const rules = new Set();
  for (const [, k, raw] of String(html ?? '').matchAll(BOX_VALUE)) {
    const v = unescapeAttr(raw), c = checkBoxOption(k, v);
    if (c.ok && c.css) rules.add(`.di-paper .di-box[data-di-box-${k}=${cssString(v)}] { --di-box-${k}: ${c.css}; }`);
  }
  return [...rules].join('\n');
}

/** The running title ({title} in a header or footer): the runningHead given (false: none), else the title, shortened. */
export function runningTitle(o = {}) {
  const head = o.runningHead === false ? '' : String(o.runningHead || o.title || '').trim();
  return head.length > 70 ? head.slice(0, 68).replace(/\s+\S*$/, '') + '…' : head;
}

// The article's sections, when the headers and footers need them in CSS (a slot uses {section}, or a section break
// sets slots of its own), or one lies its own way: each gets a named page.
function printSections(o) {
  const level = o.settings?.numbering?.section_level || 2;
  const sections = htmlSections(paperArticle(o.article, o), level);
  return { sections, named: sections.length > 1 && (usesSection(o.settings, sections) || sections.some(s => s.orientation)) };
}

/**
 * The whole print stylesheet: PRINT_CSS, then the page: its size and margins, and the six header and footer slots of
 * the document's settings (`page.header.*` and `page.footer.*`) as @page margin boxes (pages.js, pageBoxCSS). The
 * built-in slots are the title at the upper right from the second page and the page number at the foot.
 * @param {object} [o]  As printHTML's options: page, settings, locale, title, date, author, runningHead (false: none),
 *   pageNumbers (false: none), and article (its boxes' custom values become rules: boxValueCSS; its sections, named pages).
 */
export function printCSS(o = {}) {
  const p = pageSetup(o);
  const m = p.margin;
  const face = SERIF.replace(/"/g, "'");
  const values = [boxValueCSS(o.article), figureWidthCSS(o.article), columnStyleCSS(o.article)].filter(Boolean).join('\n');
  const { sections, named } = printSections(o);
  const pages = pageBoxCSS(o.settings, { setup: p, title: runningTitle(o), date: formatDate(o.date, o.locale), author: o.author || '',
    sections, named, pageNumbers: o.pageNumbers !== false, face });
  const sectionRules = named ? '\n' + sections.slice(1).map((x, i) => `.di-paper .di-section-${i + 1} { page: di-section-${i + 1}; }`).join('\n') : '';
  // Sections that lie the other way: their named page's size, and how tall a picture can be on it.
  const turned = named ? sections.flatMap((x, i) => { const t = i && turnedSetup(p, x.orientation); return t ? [`@page di-section-${i} { size: ${t.width} ${t.height}; }\n.di-paper .di-section-${i} .fig img { max-height: ${figureMost(t)}mm; }`] : []; }).join('\n') : '';
  return `${PRINT_CSS}
${BOX_CSS.trim()}
${PRINT_BOX_CSS}
${LINE_BREAK_CSS}
${ALIGN_CSS.trim()}${values ? '\n' + values : ''}${sectionRules}
${shortPageCSS(p)}
${pages}${turned ? '\n' + turned : ''}
@media screen {
  html { background: #e9e7e3; }
  body { box-sizing: border-box; width: ${p.width}; min-height: ${p.height}; margin: 2rem auto; padding: ${m.top} ${m.right} ${m.bottom} ${m.left};
    background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,.2); }
}`;
}

/**
 * The article's HTML made ready for paper, as text (no DOM, so a server can run it): each break's marker emptied
 * (the break itself is kept, for its print rule), cite.inator's panel element unwrapped, attributes that make a
 * citation a button (role, aria-haspopup, aria-expanded, tabindex) dropped, a box's style attribute dropped (its
 * data-di-box-* values stay, for boxValueCSS), the footnotes given a heading ("Notes")
 * and moved before the references when both are there, and a [data-print-static] copy kept beside a live figure.
 * @param {string} html
 * @param {{ notesHeading?: string }} [o]
 */
export function paperArticle(html, { notesHeading = 'Notes' } = {}) {
  let out = String(html ?? '');
  // A break's marker: <div class="di-break …" role="separator" aria-label="Page break"><span>Page break</span></div>.
  out = out.replace(/<div class="(di-break[^"]*)" role="separator" aria-label="[^"]*"((?: data-di-[a-z-]+="[^"]*")*)><span>[^<]*<\/span><\/div>/g,
    (m, cls, slots) => `<div class="${cls}" aria-hidden="true"${slots}></div>`);
  out = out.replace(/<\/?citation-inspector\b[^>]*>/g, '');
  // A box copied from the preview carries its custom values twice: as data-di-box-* (kept: printCSS turns them into
  // rules) and as the style attribute applyBoxStyles set there, which a strict CSP refuses in the print frame.
  out = out.replace(/<aside class="di-box\b[^>]*>/g, tag => tag.replace(/\sstyle="[^"]*"/g, ''));
  // A figure's percentage width likewise (figure-width.js: data-di-fig-width stays, for figureWidthCSS).
  out = out.replace(/<figure\b[^>]*\sdata-di-fig-width="[^"]*"[^>]*>/g, tag => tag.replace(/\sstyle="[^"]*"/g, ''));
  // And a gap between columns (column-style.js: data-di-column-gap stays, for columnStyleCSS).
  out = out.replace(/<div class="di-columns\b[^>]*>/g, tag => tag.replace(/\sstyle="[^"]*"/g, ''));
  out = out.replace(/\s(?:role="button"|aria-haspopup="[^"]*"|aria-expanded="[^"]*"|tabindex="-?\d+")/g, '');
  // Footnotes (markdown-extras.js): <div class="footnote">\n<hr>\n<ol>…</ol>\n</div>, at the very end.
  const notes = /<div class="footnote">\s*<hr>\s*(<ol>[\s\S]*?<\/ol>)\s*<\/div>/.exec(out);
  if (notes) {
    const block = `<section class="footnote" aria-label="${esc(notesHeading)}">${notesHeading ? `<h2>${esc(notesHeading)}</h2>` : ''}${notes[1]}</section>`;
    out = out.slice(0, notes.index) + out.slice(notes.index + notes[0].length);
    const refs = /<section class="(?:citation-endnotes|endnotes)"/.exec(out);
    out = refs ? out.slice(0, refs.index) + block + out.slice(refs.index) : out + block;
  }
  return out;
}

/**
 * One HTML document for paper: the article (paperArticle's clean-up applied), its print stylesheet inlined (or left
 * out, for a page that adopts printCSS itself under a strict CSP), nothing else: no scripts, nothing fetched but the
 * images left at their addresses. Open it in a browser and print, or hand it to headless Chrome's page.pdf().
 * @param {object} o
 * @param {string} o.article  The article's HTML (renderArticle's `html`, or the preview's).
 * @param {string} [o.title]  The document's title (its <title>, and the running head).
 * @param {string} [o.lang]  Its language (default 'en'); hyphenation follows it.
 * @param {object} [o.settings]  The document's settings (resolveDocument's result).
 * @param {{ size?: string, width?: string, height?: string, margin?: string|object }} [o.page]  Paper size ('A4',
 *   'Letter', 'Legal', 'A5', or 'custom' with a width and height, CSS lengths) and margins (one CSS length, or { top, right, bottom, left }). Default: by locale.
 * @param {string} [o.locale]  For the default paper size ('en-US' → Letter; default A4).
 * @param {boolean} [o.urls]  Print each web link's address after its words (default false: the words alone).
 * @param {boolean} [o.referencesNumbered]  The references as a numbered list (numeric citation styles); default a
 *   list with hanging indents and no numbers.
 * @param {boolean} [o.justify]  Justified text, hyphenated (default true); false: ragged right.
 * @param {string|false} [o.runningHead]  What {title} reads in a header or footer (default: the title; false: nothing).
 * @param {boolean} [o.pageNumbers]  Page numbers in headers and footers (default true; false: {page} and the other
 *   numbers read as nothing).
 * @param {string} [o.date]  {date}: an ISO date is written out long, in the locale (default: today).
 * @param {string} [o.author]  {author}.
 * @param {string} [o.notesHeading]  The footnotes' heading (default "Notes").
 * @param {boolean} [o.css]  Inline the stylesheet (default true).
 * @param {string} [o.articleClass]  More classes for the article (the site's previewClass).
 */
export function printHTML(o = {}) {
  const css = o.css === false ? '' : `<style>\n${printCSS(o)}\n</style>\n`;
  const cls = paperClass(o);
  const { sections, named } = printSections(o);
  const body = named ? sections.map((x, i) => `<div class="di-section di-section-${i}">${x.html}</div>`).join('') : paperArticle(o.article, o);
  return `<!DOCTYPE html>
<html lang="${esc(o.lang || 'en')}" data-di-theme="light"${o.urls ? ' class="di-urls"' : ''}>
<head>
<meta charset="utf-8">
<meta name="generator" content="draft.inator">
<title>${esc(o.title || 'Article')}</title>
${css}</head>
<body>
<article class="${esc(cls)}">
${body}
</article>
</body>
</html>
`;
}

/** The paper article's classes: di-article di-paper, then di-refs-numbered, di-ragged, and the site's own (articleClass). */
export function paperClass(o = {}) {
  return ['di-article', 'di-paper', o.referencesNumbered && 'di-refs-numbered', o.justify === false && 'di-ragged',
    ...String(o.articleClass || '').split(/\s+/).filter(c => /^[\w-]+$/.test(c) && !['di-article', 'di-paper'].includes(c))].filter(Boolean).join(' ');
}
