// The article on paper (src/editor/print.js, and printDocument in editor.js): breaks become CSS breaks with their
// markers removed, captions stay with their figures and tables, numbers are the preview's, footnotes print as notes
// before the references, and the page follows the options, the settings, or the locale. Pure: no window here at all,
// as on a server (the blocks are handed in as `components`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { printHTML, printCSS, paperArticle, pageSetup, PRINT_CSS, PRINT_BOX_CSS, boxValueCSS, PAPER } from '../src/editor/print.js';
import { BOX_CSS } from '../src/editor/box.js';
import { printDocument } from '../src/editor/editor.js';
import { resolveFileMenu } from '../src/editor/file-menu.js';
import { breakHTML } from '../src/editor/breaks.js';
import { Marked } from '../demo/vendor/marked/marked.esm.js';
import { markdownExtras } from '../src/editor/markdown-extras.js';

const root = new URL('..', import.meta.url).pathname;
const works = JSON.parse(fs.readFileSync(root + 'test/fixtures/works.json', 'utf8'));
// The blocks, loaded into a sandbox of their own: this process has no window, as a server wouldn't.
const sandbox = { DRAFT_WORKS: works };
const ctx = vm.createContext({ window: sandbox });
for (const f of ['src/editor/forms.js', 'src/blocks/citation.js', 'src/blocks/figure.js']) vm.runInContext(fs.readFileSync(root + f, 'utf8'), Object.assign(ctx, { CMS: sandbox.CMS }));
const components = sandbox.DraftForms.components;
const md = new Marked({ gfm: true });
md.use(markdownExtras(md));
const render = s => md.parse(s);
const opts = { render, components, works, locale: 'en-GB' };

const PAPER_TEXT = `# On masks

A mask changes who may speak {cite bell-1992-ritual | cue:"Bell 1992" | locator:12}.[^1] See {ref fig:red}, {ref tab:counts}, and {ref eq:seen}.

{figure /uploads/red-mask.png | alt:"A red mask" | caption:"A red mask" | label:fig:red}

{table label:tab:counts | title:"Masks counted" | caption:"Made up."}
| Rite | Masks |
| ---- | ----: |
| Harvest | 12 |
{/table}

$$ P = 1 - (1-p)^n $$ {#eq:seen}

$$ n \\ge 1 $$ {#eq:enough}

Then {ref eq:enough}.

{break page}

## Appendix

{break section | columns:2}

Left.

{break column}

Right.

[^1]: A note.
`;

test('printDocument runs with no window: one document, its stylesheet inlined, the article in it', () => {
  assert.equal(typeof globalThis.window, 'undefined');
  const html = printDocument(PAPER_TEXT, {}, opts);
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /<title>On masks<\/title>/, 'the title from the first # heading');
  assert.match(html, /<style>[\s\S]*@page \{ size: 210mm 297mm;[\s\S]*<\/style>/, 'A4 for en-GB');
  assert.match(html, /<article class="di-article di-paper">/);
  assert.doesNotMatch(html, /<script/i, 'no scripts');
});

test('breaks become CSS breaks, and their on-screen markers are gone', () => {
  const html = printDocument(PAPER_TEXT, {}, opts);
  assert.doesNotMatch(html, /Page break|Section break|Column break/, 'no marker words');
  assert.doesNotMatch(html, /role="separator"/);
  assert.match(html, /<div class="di-break di-break-page" aria-hidden="true"><\/div>/);
  assert.match(html, /<div class="di-break di-break-section di-break-start-new-page" aria-hidden="true"><\/div>\s*<div class="di-columns di-columns-2">/);
  assert.match(html, /<div class="di-break di-break-column" aria-hidden="true"><\/div>/);
  assert.match(PRINT_CSS, /:is\(\.di-break-page, \.di-break-start-new-page\) \{ break-after: page;/);
  assert.match(PRINT_CSS, /\.di-break-column \{ break-after: column; \}/);
  assert.match(PRINT_CSS, /\.di-columns-2 \{ column-count: 2; \}/);
  // Every kind's marker, as breaks.js draws it, is emptied.
  for (const b of [{ type: 'page' }, { type: 'column' }, { type: 'section', begins: 'odd', columns: 3 }, { type: 'later' }]) {
    const out = paperArticle(breakHTML(b));
    assert.doesNotMatch(out, /<span>/, b.type);
    assert.match(out, /^<div class="di-break[^"]*" aria-hidden="true"><\/div>$/, b.type);
  }
});

test('captions stay with their figures and tables, which never split; numbers are the preview\'s', () => {
  const html = printDocument(PAPER_TEXT, {}, opts);
  assert.match(html, /<figure class="fig" id="fig:red"><img [^>]*><figcaption><span class="di-fig-number">Figure 1\.<\/span> A red mask<\/figcaption><\/figure>/);
  assert.match(html, /<figure class="di-table" id="tab:counts"><figcaption class="di-table-title"><span class="di-fig-number">Table 1\.<\/span> Masks counted<\/figcaption>[\s\S]*?<table>[\s\S]*?<\/table>\s*<p class="di-table-caption">Made up\.<\/p><\/figure>/);
  assert.match(PRINT_CSS, /\.di-paper figure \{ break-inside: avoid;/);
  // Equations numbered (1) and (2), flush right; cross-references print as their numbers, as plain text.
  assert.match(html, /<div class="di-equation" id="eq:seen">[\s\S]*?<span class="di-eq-number">\(1\)<\/span><\/div>/);
  assert.match(html, /<span class="di-eq-number">\(2\)<\/span>/);
  assert.match(html, />Figure 1<\/a>, <a class="di-ref" href="#tab:counts">Table 1<\/a>, and <a class="di-ref" href="#eq:seen">Eq\. 1<\/a>/);
  assert.match(html, />Eq\. 2<\/a>/);
  assert.match(PRINT_CSS, /\.di-paper a \{ color: inherit; text-decoration: none;/);
  assert.match(PRINT_CSS, /\.di-eq-number \{ grid-column: 3; justify-self: end;/);
});

test('numbering follows the document settings (by section, other words)', () => {
  const html = printDocument('# T\n\n## One\n\n$$ a $$ {#eq:a}\n\n## Two\n\n$$ b $$ {#eq:b}\n\n{ref eq:b}', { numbering: { equation_style: 'by_section' }, words: { eq: 'Equation' } }, opts);
  assert.match(html, /<span class="di-eq-number">\(1\.1\)<\/span>/);
  assert.match(html, /<span class="di-eq-number">\(2\.1\)<\/span>/);
  assert.match(html, />Equation 2\.1<\/a>/);
});

test('footnotes print as notes, with a heading, before the references; back-links and citation buttons don\'t print', () => {
  const html = printDocument(PAPER_TEXT, {}, opts);
  const notes = html.indexOf('<section class="footnote"'), refs = html.indexOf('<section class="endnotes">');
  assert.ok(notes > 0 && refs > notes, 'notes, then references');
  assert.match(html, /<section class="footnote" aria-label="Notes"><h2>Notes<\/h2><ol>/);
  assert.doesNotMatch(html, /<div class="footnote">/);
  assert.match(PRINT_CSS, /\.footnote-backref/);
  assert.match(PRINT_CSS, /\.citation-note-actions/);
  // cite.inator's formatted citations are buttons on screen; on paper, text.
  const cited = '<citation-inspector panel-title="x"><p><a class="citation-cite" href="#n" role="button" aria-haspopup="dialog" aria-expanded="false" tabindex="0">Bell 1992</a></p></citation-inspector>';
  assert.equal(paperArticle(cited), '<p><a class="citation-cite" href="#n">Bell 1992</a></p>');
  assert.match(paperArticle('<p>x</p>\n<div class="footnote">\n<hr>\n<ol><li id="fn:1">n</li></ol>\n</div>', { notesHeading: 'Endnotes' }), /<h2>Endnotes<\/h2>/);
});

test('the references: hanging indents, or numbered for a numeric style', () => {
  assert.match(PRINT_CSS, /:not\(\.di-refs-numbered\) :is\(\.endnotes, \.citation-endnotes\) li \{ padding-left: 1\.6em; text-indent: -1\.6em; \}/);
  assert.match(printHTML({ article: '', referencesNumbered: true }), /class="di-article di-paper di-refs-numbered"/);
  assert.match(printDocument('x', {}, { ...opts, citations: { citationStyle: 'vancouver' } }), /di-refs-numbered/);
});

test('the page: from the settings, then the options, then the locale', () => {
  assert.deepEqual(pageSetup({ locale: 'en-US' }), { size: 'Letter', width: '8.5in', height: '11in', margin: { top: '1in', right: '1.25in', bottom: '1in', left: '1.25in' } });
  assert.equal(pageSetup({ locale: 'en-CA' }).size, 'Letter');
  assert.equal(pageSetup({ locale: 'fr-FR' }).size, 'A4');
  assert.equal(pageSetup({ locale: 'en' }).size, 'A4', 'no region: A4');
  assert.equal(pageSetup({}).size, 'A4');
  assert.equal(pageSetup({ locale: 'en-US', page: { size: 'a4' } }).size, 'A4', 'the option wins over the locale');
  assert.equal(pageSetup({ locale: 'en-GB', settings: { page: { size: 'Letter' } } }).size, 'Letter', 'settings carrying a page group');
  assert.equal(pageSetup({ settings: { page: { size: 'Letter' } }, page: { size: 'A5' } }).size, 'Letter', 'the document\'s page size wins over the host\'s option (since page settings)');
  assert.equal(pageSetup({ settings: { page: { size: 'auto' } }, page: { size: 'A5' } }).size, 'A5', '"auto" leaves it to the option');
  assert.deepEqual(pageSetup({ settings: { page: { margin: { top: '', left: '2cm' } } }, page: { margin: '1in' } }).margin, { top: '1in', right: '1in', bottom: '1in', left: '2cm' }, 'side by side');
  assert.deepEqual(pageSetup({ page: { margin: '20mm' } }).margin, { top: '20mm', right: '20mm', bottom: '20mm', left: '20mm' });
  assert.deepEqual(pageSetup({ page: { margin: { top: '1in', left: 'evil; }' } } }).margin, { top: '1in', right: '30mm', bottom: '25mm', left: '30mm' }, 'anything not a length is ignored');
  assert.equal(pageSetup({ page: { size: 'tabloid' } }).size, 'A4', 'an unknown size: the default');
  assert.deepEqual(Object.keys(PAPER), ['a4', 'letter', 'legal', 'a5']);
  assert.match(printCSS({ page: { size: 'Letter', margin: '1in' } }), /@page \{ size: 8\.5in 11in; margin: 1in 1in 1in 1in;/);
});

test('page numbers and the running head (escaped), each can be turned off; links as words, or with addresses', () => {
  const css = printCSS({ title: 'Masks "and" \\faces\n' });
  assert.match(css, /@bottom-center \{ content: counter\(page\);/);
  assert.match(css, /@top-right \{ content: "Masks \\"and\\" \\\\faces"; /);
  assert.match(css, /@page :first \{[^\n]*@top-right \{ content: none; \}/);
  assert.doesNotMatch(printCSS({ title: 'T', runningHead: false, pageNumbers: false }), /@top-right \{ content: "|@bottom-center/);
  assert.match(printCSS({ title: 'x'.repeat(100) }), /content: "x{68}…"|content: "…"|content: "x+…"/, 'a long title is shortened');
  assert.doesNotMatch(printHTML({ article: '' }), /class="di-urls"/);
  assert.match(printHTML({ article: '', urls: true }), /<html lang="en" data-di-theme="light" class="di-urls">/);
  assert.match(PRINT_CSS, /\.di-urls \.di-paper a\[href\^="http"\]/);
  assert.match(printHTML({ article: '', justify: false }), /class="di-article di-paper di-ragged"/, 'ragged right, if asked');
});

test('a page under a strict CSP: css:false leaves the stylesheet out (adopt printCSS instead); light colors always', () => {
  const html = printHTML({ article: '<p>x</p>', title: '<T>', css: false });
  assert.doesNotMatch(html, /<style/);
  assert.match(html, /<title>&lt;T&gt;<\/title>/);
  assert.match(PRINT_CSS, /:root \{ color-scheme: light only; \}/, 'dark mode never reaches paper');
  assert.doesNotMatch(PRINT_CSS, /prefers-color-scheme/);
  assert.match(PRINT_CSS, /\[data-print-static\] \{ display: block !important; \}/, 'the hook for JS figures');
  assert.match(PRINT_CSS, /\[data-print-live\]/);
});

test('File → Print… with options: an object is the editor\'s own Print, set up; false and a function as before', () => {
  const render = () => '<p>x</p>';
  const r = resolveFileMenu({ file: { print: { render, page: { size: 'A4' }, urls: true } } });
  assert.equal(r.print, true);
  assert.equal(r.printOptions.render, render);
  assert.deepEqual(r.printOptions.page, { size: 'A4' });
  assert.deepEqual(r.export, ['markdown', 'plain-markdown', 'html', 'pdf']);
  assert.equal(resolveFileMenu({ file: { print: false } }).print, false);
  assert.deepEqual(resolveFileMenu({ file: { print: false } }).export, ['markdown', 'plain-markdown', 'html']);
  const fn = () => {};
  assert.equal(resolveFileMenu({ file: { print: fn } }).print, fn);
  assert.deepEqual(resolveFileMenu({}).printOptions, {});
});

test('boxes on paper: a filled box and a floated box keep their classes and fills, and floats still float', () => {
  const text = `# Boxes

{box | title:"Read aloud" | fill:parchment | color:parchment | width:40% | float:right}
Black water fills the chapel.
{box end}

{box | title:"Custom" | fill:#ffeecc | border:3}
A custom fill.
{box end}

After.
`;
  const html = printDocument(text, undefined, opts);
  // The boxes are there, with their classes, and the custom values as data attributes, never a style attribute.
  assert.match(html, /<aside class="di-box[^"]*\bdi-box-fill-parchment\b[^"]*\bdi-box-float-right\b[^"]*"/);
  assert.match(html, /<aside class="di-box[^"]*\bdi-box-fill-custom\b[^"]*"[^>]*data-di-box-fill="#ffeecc"/);
  assert.doesNotMatch(html, /<aside[^>]*\sstyle=/);
  assert.match(html, /<html lang="en" data-di-theme="light">/, 'the light palette, whatever the reader\'s system');
  // The box stylesheet comes after PRINT_CSS (which clears backgrounds), then paper's own box rules, then the values.
  const css = /<style>\n([\s\S]*?)\n<\/style>/.exec(html)[1];
  const at = s => css.indexOf(s);
  assert.ok(at(PRINT_CSS) === 0 && at(BOX_CSS.trim()) > 0 && at(PRINT_BOX_CSS) > at(BOX_CSS.trim()));
  assert.match(css, /\.di-box-fill-parchment \{ --di-box-bg: var\(--di-fill-parchment\); \}/);
  assert.match(css, /@media print \{[\s\S]*--di-fill-parchment: #fbf6ea;/, 'fills print lightly (box.js\'s print palette)');
  assert.match(css, /\.di-paper \.di-box \{ background: var\(--di-box-bg, transparent\); break-inside: avoid;/);
  assert.match(css, /\.di-paper \.di-box-float-right \{ float: right;/, 'floats survive a page narrower than 36rem');
  assert.match(css, /\.di-paper \.di-box\[data-di-box-fill="#ffeecc"\] \{ --di-box-fill: #ffeecc; \}/);
  assert.match(css, /\.di-paper \.di-box\[data-di-box-border="3px"\] \{ --di-box-border: 3px; \}/);
  assert.match(css, /\.di-paper \.di-box\[data-di-box-width="40%"\] \{ --di-box-width: 40%; \}/);
});

test('boxes on paper: values are checked again, and a preview\'s style attribute is dropped', () => {
  assert.equal(boxValueCSS('<aside class="di-box" data-di-box-fill="red;} body{display:none"></aside>'), '');
  assert.equal(boxValueCSS('<aside class="di-box" data-di-box-fill="url(x)"></aside>'), '');
  assert.equal(boxValueCSS('<aside class="di-box" data-di-box-width="40%" data-di-box-width="40%"></aside>'),
    '.di-paper .di-box[data-di-box-width="40%"] { --di-box-width: 40%; }');
  const preview = '<aside class="di-box di-box-fill-custom" aria-label="Box" data-di-box-fill="#ffeecc" style="--di-box-fill: #ffeecc;"><p>x</p></aside>';
  const out = paperArticle(preview);
  assert.doesNotMatch(out, /style=/);
  assert.match(out, /data-di-box-fill="#ffeecc"/);
  assert.match(printCSS({ article: out }), /\[data-di-box-fill="#ffeecc"\] \{ --di-box-fill: #ffeecc; \}/);
});
