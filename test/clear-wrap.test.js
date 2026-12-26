// Stopping text wrapping beside a floated figure or box (Randal, 25 Dec 2026): the {break wrap} line, a heading of the
// document's layout.clear_at level or above (2 by default, 0 for never), and boxes refused inside a block quote or a
// list (where Markdown reads the line as part of the quote or the item), with Insert → Box going around the whole
// quote or list instead of splitting it. Round-trip safe: nothing here rewrites a line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { Marked } from '../demo/vendor/marked/marked.esm.js';
import { markdownExtras } from '../src/editor/markdown-extras.js';
import { findBreaks, breakHTML, breakLabel, breakChip, writeBreak, headingClears, CLEAR_HTML, WRAP_HTML, KINDS } from '../src/editor/breaks.js';
import { findBoxes, boxInsert, containerAround } from '../src/editor/box.js';
import { containerMarks } from '../src/editor/code.js';
import { resolveDocument, describeDocument, DEFAULTS } from '../src/editor/document.js';
import { wordCount } from '../src/editor/wordcount.js';
import { loadBlock, roundtripMarkdown } from './harness.js';

const root = new URL('..', import.meta.url).pathname;
const works = JSON.parse(fs.readFileSync(root + 'test/fixtures/works.json', 'utf8'));
globalThis.window = globalThis.window || {};
Object.assign(globalThis.window, { DRAFT_WORKS: works });
const ctx = vm.createContext({ window: globalThis.window });
for (const f of ['src/editor/forms.js', 'src/blocks/citation.js', 'src/blocks/figure.js']) {
  vm.runInContext(fs.readFileSync(root + f, 'utf8'), Object.assign(ctx, { CMS: globalThis.window.CMS }));
}
const { renderArticle, printDocument } = await import('../src/editor/editor.js');
const marked = () => { const m = new Marked({ gfm: true }); m.use(markdownExtras(m)); return s => m.parse(s); };
const clears = html => html.split(CLEAR_HTML).length - 1;

const FIG = '{figure /uploads/a.png | alt:"A mask" | caption:"A mask" | align:right | width:third | wrap:yes}';
const PAGE = `# Floats

${FIG}

Beside the figure.

{break wrap}

Below it.

{box sidebar | title:"Aside" | zz:kept}
In the margin.
{box end}

> A quote that wraps beside the box.

## Next section

Text.

  {break wrap | why:"kept as written"}
`;

test('a page with {break wrap} comes back byte for byte through the blocks, and a second pass changes nothing', () => {
  for (const id of ['citation', 'figure']) {
    const block = loadBlock(root + `src/blocks/${id}.js`, works).components[id];
    const once = roundtripMarkdown(block, PAGE);
    assert.equal(once, PAGE, `${id}: unchanged`);
    assert.equal(roundtripMarkdown(block, once), once, `${id}: a second pass changes nothing`);
  }
  const found = findBreaks(PAGE);
  assert.deepEqual(found.map(b => b.type), ['wrap', 'wrap']);
  // Its options aren't known, so they're kept, in place; the dialog writes back what is there.
  assert.deepEqual(found[1].options.map(o => [o.raw, o.known]), [['why:"kept as written"', false]]);
  assert.equal(writeBreak(found[1], found[1]), found[1].raw.trim());
  assert.equal(writeBreak(found[0], found[0]), '{break wrap}');
  // Changing a page break to stop wrapping keeps an option it doesn't know; section options go.
  const sec = findBreaks('{break section | columns:2 | zz:1}')[0];
  assert.equal(writeBreak({ ...sec, type: 'wrap' }, sec), '{break wrap | zz:1}');
});

test('{break wrap}: a kind of break, named, a chip in the source, and invisible in the article (an empty block that clears)', () => {
  assert.ok(KINDS.some(k => k.id === 'wrap'), 'offered in Insert → Break and the dialog');
  const b = findBreaks('{break wrap}')[0];
  assert.equal(breakLabel(b), 'Stop wrapping');
  // Randal: "in the actual render it says 'Stop wrapping' and that should be invisible": no words, no marker, no role,
  // and hidden from screen readers.
  assert.equal(breakHTML(b), WRAP_HTML);
  assert.equal(WRAP_HTML, '<div class="di-break-wrap" aria-hidden="true"></div>');
  assert.doesNotMatch(breakHTML({ ...b, columns: 2 }), /Stop wrapping|separator|di-break /);
  assert.match(breakChip(b).title, /below any floated figure or box/);
  // Only on a line of its own, outside code and quotes.
  assert.equal(findBreaks('Type {break wrap} here.\n\n```\n{break wrap}\n```\n\n> {break wrap}').length, 0);
  // Not words.
  assert.equal(wordCount('One two.\n\n{break wrap}\n\nThree.').words, 3);
  // The stylesheets clear it: the editor's (screen and print) and an export's.
  const css = fs.readFileSync(root + 'src/editor/editor.css', 'utf8');
  assert.match(css, /di-break-wrap, \.di-clear \{ clear: both; \}/);
  assert.match(css, /:where\(\.di-break-wrap, \.di-clear\) \{ clear: both; height: 0; margin: 0; padding: 0; border: 0; \}/);
  assert.doesNotMatch(css, /di-break-wrap\)::(before|after)/, 'no marker drawn on screen');
  assert.match(fs.readFileSync(root + 'src/editor/file-menu.js', 'utf8'), /\.di-article \.di-break-wrap, \.di-article \.di-clear \{ clear: both; \}/);
});

test('layout.clear_at: a document setting, 2 by default, 0 for never', () => {
  assert.equal(DEFAULTS.layout.clear_at, 2);
  assert.equal(resolveDocument({ article: { layout: { clear_at: 0 } } }).layout.clear_at, 0);
  assert.equal(resolveDocument({ site: { layout: { clear_at: 3 } } }).layout.clear_at, 3);
  const d = describeDocument({ article: { layout: { clear_at: 9 } } });
  assert.equal(d.settings.layout.clear_at, 2, 'a level that isn\'t one falls through');
  assert.deepEqual(d.notes.map(n => `${n.problem}:${n.path}`), ['invalid:layout.clear_at']);
});

test('headingClears: top-level # headings of the level or above, outside code, quotes, and lists', () => {
  const text = '# One\n\n## Two\n\n### Three\n\n```\n## code\n```\n\n> ## quoted\n\n- item\n  ## in the item\n\n#no space\n\n   ## indented';
  const at = s => text.indexOf(s);
  assert.deepEqual(headingClears(text), [at('# One'), at('## Two'), at('   ## indented')]);
  assert.deepEqual(headingClears(text, 3), [at('# One'), at('## Two'), at('### Three'), at('   ## indented')]);
  assert.deepEqual(headingClears(text, 1), [at('# One')]);
  assert.deepEqual(headingClears(text, 0), []);
});

test('the article: a heading after a float starts below it; {break wrap} anywhere; nothing added without a float', () => {
  const md = marked();
  const r = renderArticle(PAGE, { render: md }).html;
  // The figure is stopped by {break wrap}; the box by "## Next section" (no clear before "# Floats": nothing floats).
  assert.equal(clears(r), 1);
  assert.ok(r.indexOf(CLEAR_HTML) < r.indexOf('<h2'), 'the clear comes just before the heading');
  assert.ok(r.indexOf('In the margin') < r.indexOf(CLEAR_HTML));
  assert.ok(r.includes(WRAP_HTML));
  assert.doesNotMatch(r, /Stop wrapping/);
  // On paper (File → Print…): the same empty block, no words, and the paper stylesheet clears it.
  const paper = printDocument(PAGE, {}, { render: md });
  assert.ok(paper.includes(WRAP_HTML));
  assert.doesNotMatch(paper.slice(paper.indexOf("<article")), /Stop wrapping/);
  assert.match(paper, /\.di-paper :is\(\.di-break-wrap, \.di-clear\) \{ display: block; clear: both; height: 0;/);
  // No float, no clear: a page without floats renders as before.
  assert.equal(clears(renderArticle('# A\n\nText.\n\n## B\n\nMore.', { render: md }).html), 0);
  // A figure that doesn't wrap doesn't float.
  assert.equal(clears(renderArticle(`${FIG.replace(' | wrap:yes', '')}\n\n## B\n\nMore.`, { render: md }).html), 0);
  // A float, then two headings: one clear, before the first.
  const two = renderArticle(`${FIG}\n\nBeside.\n\n## B\n\nMore.\n\n## C\n\nMore.`, { render: md }).html;
  assert.equal(clears(two), 1);
  assert.ok(two.indexOf(CLEAR_HTML) < two.indexOf('<h2'));
  // A ### heading doesn't stop it by default; with clear_at: 3 it does; with 0 nothing does.
  const h3 = `${FIG}\n\nBeside.\n\n### Small\n\nMore.`;
  assert.equal(clears(renderArticle(h3, { render: md }).html), 0);
  assert.equal(clears(renderArticle(h3, { render: md, document: { layout: { clear_at: 3 } } }).html), 1);
  assert.equal(clears(renderArticle(`${FIG}\n\n## B`, { render: md, document: { layout: { clear_at: 0 } } }).html), 0);
  // A heading inside a floated box doesn't end the box's own float; the heading after the box does.
  const boxed = renderArticle('{box | float:left}\n## Inside\nText.\n{box end}\n\nBeside.\n\n## After\n\nBelow.', { render: md }).html;
  assert.equal(clears(boxed), 1);
  assert.ok(boxed.indexOf(CLEAR_HTML) > boxed.indexOf('</aside>') && boxed.indexOf(CLEAR_HTML) < boxed.indexOf('After'));
  // A heading straight after a paragraph (no blank line) still gets its clear before it, not inside the paragraph.
  const tight = renderArticle(`${FIG}\n\nBeside.\n## B\nMore.`, { render: md }).html;
  assert.match(tight, /<p>Beside.<\/p>\s*<div class="di-clear" aria-hidden="true"><\/div>\s*<h2/);
});

test('containerMarks: quotes and lists as Markdown reads them, lazy lines included', () => {
  const lines = ['Top.', '> Quote', 'lazy', '', 'Top again.', '- item', '  under it', '', '  still the item', 'lazy, straight after the item', '',
    'Top.', '- item', 'lazy item', '', '1. one', '', '# heading', '> q', '## not lazy'];
  assert.deepEqual(containerMarks(lines), [null, 'quote', 'quote', null, null, 'list', 'list', null, 'list', 'list', null,
    null, 'list', 'list', null, 'list', null, null, 'quote', null]);
});

test('boxes: refused inside a quote or a list item, kept as written with a note; a box may hold a whole quote', () => {
  const lazyQuote = '> The quote begins\n{box note}\ninside\n{box end}\nand ends.';
  const r = findBoxes(lazyQuote);
  assert.equal(r.boxes.length, 0);
  assert.equal(r.problems.length, 1, 'one note, at the opener (its end line is quietly text too)');
  assert.match(r.problems[0].message, /inside the quote above it/);
  assert.equal(r.problems[0].line, 2);
  const list = findBoxes('- item one\n  {box note}\n  inside\n  {box end}\n- item two');
  assert.equal(list.boxes.length, 0);
  assert.match(list.problems[0].message, /inside the list item/);
  assert.equal(findBoxes('- item\n{box}\nx\n{box end}').boxes.length, 0, 'straight after an item, with no blank line: in the item');
  // After a blank line, at the top level: a box, as before; and a box around a whole quote or list closes as before.
  assert.equal(findBoxes('> A quote.\n\n{box}\nx\n{box end}').boxes.length, 1);
  assert.equal(findBoxes('{box}\n> A quote.\n{box end}').boxes.length, 1);
  assert.equal(findBoxes('{box}\n- a\n- b\n{box end}').boxes.length, 1);
  assert.equal(findBoxes('Paragraph.\n{box}\nx\n{box end}').boxes.length, 1, 'straight after a top-level paragraph: as before');
  // A refused box, then a good one: each end line goes with its own opener.
  const both = findBoxes('> q\n{box}\nx\n{box end}\n\n{box note}\ny\n{box end}');
  assert.equal(both.boxes.length, 1);
  assert.equal(both.boxes[0].open.line.head, 'note');
  // The article: the quote stays one quote, its sentence whole, the box lines shown as written.
  const html = renderArticle(lazyQuote, { render: marked() });
  assert.equal(html.boxes, 0);
  assert.match(html.html, /<blockquote>\s*<p>The quote begins\n\{box note\}\ninside\n\{box end\}\nand ends.<\/p>\s*<\/blockquote>/);
  assert.ok(html.crossref.some(p => /inside the quote/.test(p.message)));
});

test('Insert → Box in a quote or a list goes around the whole of it, never splitting it', () => {
  const put = (v, a, b) => { const p = boxInsert(v, a, b, '{box}'); return { text: v.slice(0, p.start) + p.text + v.slice(p.end), around: p.around }; };
  const q = 'Before.\n\n> The quick brown fox\n> jumps over the lazy dog.\n\nAfter.';
  // The cursor in the middle of a sentence of the quote.
  const mid = put(q, q.indexOf('brown'), q.indexOf('brown'));
  assert.equal(mid.text, 'Before.\n\n{box}\n> The quick brown fox\n> jumps over the lazy dog.\n{box end}\n\nAfter.');
  assert.equal(mid.around, 'quote');
  assert.equal(findBoxes(mid.text).boxes.length, 1, 'and it is a box');
  // A selection of part of the quote: the whole quote.
  assert.equal(put(q, q.indexOf('jumps'), q.indexOf('lazy')).text, mid.text);
  // A lazy line belongs to the quote.
  const lazy = '> One\ntwo\n\nAfter.';
  assert.equal(put(lazy, lazy.indexOf('two'), lazy.indexOf('two')).text, '{box}\n> One\ntwo\n{box end}\n\nAfter.');
  // A list, across the blank lines between its items.
  const l = 'Intro.\n\n- one\n\n- two\n  more\n\nOutro.';
  const li = put(l, l.indexOf('more'), l.indexOf('more'));
  assert.equal(li.text, 'Intro.\n\n{box}\n- one\n\n- two\n  more\n{box end}\n\nOutro.');
  assert.equal(li.around, 'list');
  // At the top level: as before, and containerAround says so.
  assert.equal(containerAround(q, 2), null);
  assert.equal(put('One.\n\nTwo.', 6, 6).around, undefined);
  assert.equal(put('One.\n\nTwo.', 6, 6).text, 'One.\n\n{box}\n\n{box end}\n\nTwo.');
});

test('afterFloat: just after a floated figure or box (its line, then only blank lines), and not where {break wrap} already follows', async () => {
  const { afterFloat } = await import('../src/editor/breaks.js');
  const end = PAGE.indexOf(FIG) + FIG.length;
  assert.equal(afterFloat(PAGE, end, [end]), true, 'at the end of the figure line');
  assert.equal(afterFloat(PAGE, end + 2, [end]), true, 'at the start of the paragraph after it');
  assert.equal(afterFloat(PAGE, end + 5, [end]), false, 'inside that paragraph');
  assert.equal(afterFloat(PAGE, end - 3, [end]), false, 'before the end of the figure');
  assert.equal(afterFloat(PAGE, end, []), false, 'no float');
  const done = `${FIG}\n\n{break wrap}\n\nBelow.`, e2 = FIG.length;
  assert.equal(afterFloat(done, e2 + 1, [e2]), false, 'a {break wrap} is already next');
});
