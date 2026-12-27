// Aligned text ({align left|center|right} … {align end}; src/editor/align.js; Randal, 26 Dec 2026): found only as
// block lines outside code, kept byte for byte (options this doesn't know too), its side the only thing a writer
// changes, drawn with classes (no style attribute), and its rules the same in editor.css, print, Pages, and exports.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { Marked } from '../demo/vendor/marked/marked.esm.js';
import { markdownExtras } from '../src/editor/markdown-extras.js';
import { findAligns, readAlignLine, writeAlignOpen, alignInsert, alignUnwrap, alignRemove, alignAt, alignChips, alignLabel, alignClasses, alignOpenHTML,
  hasAligns, ALIGN_CSS, ALIGN_END, ALIGN_CLOSE, SIDES } from '../src/editor/align.js';
import { findBoxes } from '../src/editor/box.js';
import { explainAlign } from '../src/editor/explain.js';
import { wordCount } from '../src/editor/wordcount.js';
import { printCSS } from '../src/editor/print.js';
import { standaloneHTML } from '../src/editor/file-menu.js';
import { loadBlock, roundtripMarkdown } from './harness.js';

const root = new URL('..', import.meta.url).pathname;
const works = JSON.parse(fs.readFileSync(root + 'test/fixtures/works.json', 'utf8'));
globalThis.window = globalThis.window || {};
Object.assign(globalThis.window, { DRAFT_WORKS: works });
const ctx = vm.createContext({ window: globalThis.window });
for (const f of ['src/editor/forms.js', 'src/blocks/citation.js', 'src/blocks/figure.js']) {
  vm.runInContext(fs.readFileSync(root + f, 'utf8'), Object.assign(ctx, { CMS: globalThis.window.CMS }));
}
const { renderArticle } = await import('../src/editor/editor.js');
const marked = () => { const m = new Marked({ gfm: true }); m.use(markdownExtras(m)); return s => m.parse(s); };

const PAGE = `# The Fen Road

{align center}
**A module for four players**

by the Lantern Guild {cite bell-1992-ritual | cue:"Bell 1992"}
{align end}

Ordinary words, left as the page sets them.

  {  align center | comment:"for the title page" | zz:"kept | as written" | flag }
{figure /uploads/map.png | alt:"A map of the fen" | caption:"The fen road"}
{align end}

{align right}
Printed in the marsh, 1923
{align end}

{align left |  note:x}
Ragged on paper.
{align end}

{align justify}
A side this editor doesn't know: drawn as usual.
{align end}

\`\`\`
{align center}
not a block
{align end}
\`\`\`
`;

test('blocks are found as block lines outside code, and every line is kept byte for byte', () => {
  const { aligns, problems } = findAligns(PAGE);
  assert.deepEqual(aligns.map(a => a.side), ['center', 'center', 'right', 'left', '']);
  assert.deepEqual(aligns.map(a => a.open.line.head), ['center', 'center', 'right', 'left', 'justify']);
  for (const a of aligns) assert.equal(PAGE.slice(a.start, a.end), a.raw);
  assert.ok(!aligns.some(a => a.raw.includes('not a block')), 'fenced code is never read');
  assert.equal(problems.length, 1);
  assert.match(problems[0].message, /“justify” isn't a side text can be aligned to here \(left, center, or right\)\. It's kept as written, and the text is drawn as usual\./);
  assert.equal(problems[0].line, 23);
  assert.equal(hasAligns('No aligned text.'), false);
  assert.deepEqual(readAlignLine('  {  align center | comment:"for the title page" | zz:"kept | as written" | flag }').options.map(o => o.raw),
    ['comment:"for the title page"', 'zz:"kept | as written"', 'flag'], 'options it doesn\'t know are kept, quoted pipes and all');
  assert.equal(alignAt(PAGE, PAGE.indexOf('Printed')).side, 'right');
  assert.equal(alignAt(PAGE, PAGE.indexOf('Ordinary')), null);
});

test('round trip: the Cite and Figure blocks and the side writer bring every line back unchanged; a second pass changes nothing', () => {
  for (const id of ['citation', 'figure']) {
    const block = loadBlock(root + `src/blocks/${id}.js`, works).components[id];
    const once = roundtripMarkdown(block, PAGE);
    assert.equal(once, PAGE, `${id}: unchanged`);
    assert.equal(roundtripMarkdown(block, once), once, `${id}: a second pass changes nothing`);
  }
  // Writing each opener back with the side it already has is byte-identical, twice over.
  const same = l => { const r = readAlignLine(l); return r?.type === 'open' && r.side ? writeAlignOpen(r, r.side) : l; };
  const once = PAGE.split('\n').map(same).join('\n');
  assert.equal(once, PAGE);
  assert.equal(once.split('\n').map(same).join('\n'), once);
});

test('Align changes only the head word; options and spaces are kept', () => {
  const line = '  {  align center | comment:"for the title page" | zz:"kept | as written" | flag }';
  const right = writeAlignOpen(line, 'right');
  assert.equal(right, '  {  align right | comment:"for the title page" | zz:"kept | as written" | flag }');
  assert.equal(writeAlignOpen(right, 'right'), right, 'the same side again changes nothing');
  assert.equal(writeAlignOpen(right, 'center'), '  {  align center | comment:"for the title page" | zz:"kept | as written" | flag }');
  assert.equal(writeAlignOpen('{align justify | x:1}', 'left'), '{align left | x:1}', 'an unknown side is replaced only when a writer chooses one');
  assert.equal(writeAlignOpen('{align comment:"x"}', 'center'), '{align center | comment:"x"}', 'a side goes before options written without one');
  assert.equal(writeAlignOpen('{align}', 'right'), '{align right}');
  assert.equal(writeAlignOpen(null, 'center'), '{align center}');
  assert.throws(() => writeAlignOpen(null, 'justify'), /No such side/);
  assert.throws(() => writeAlignOpen(null, 'centre'), /No such side/, 'center is the only spelling');
});

test('centre is not a side (Randal, 26 Dec 2026: center is the only spelling): reported as any unknown side, kept as written, never guessed', () => {
  const t = '{align centre}\nTitle.\n{align end}\n';
  const { aligns, problems } = findAligns(t);
  assert.deepEqual(aligns.map(a => [a.side, a.open.line.head]), [['', 'centre']]);
  assert.match(problems[0].message, /“centre” isn't a side text can be aligned to here \(left, center, or right\)/);
  assert.match(renderArticle(t, { render: marked() }).html, /<div class="di-align">\s*<p>Title\.<\/p>/, 'drawn as usual, no side class');
  assert.equal(alignLabel(aligns[0]), 'Align: centre (not known)');
  assert.equal(writeAlignOpen(aligns[0].open.line, 'center'), '{align center}', 'replaced only when a writer chooses a side');
});

test('alignInsert: around the selected lines, the cursor\'s paragraph, or a whole quote or list', () => {
  const v = 'Before.\n\nTitle line\nsecond line\n\nAfter.';
  const at = v.indexOf('second');
  const cur = alignInsert(v, at, at, 'center');
  const out = v.slice(0, cur.start) + cur.text + v.slice(cur.end);
  assert.equal(out, 'Before.\n\n{align center}\nTitle line\nsecond line\n{align end}\n\nAfter.');
  const sel = alignInsert(v, 0, v.indexOf('second') + 3, 'right');
  assert.equal(v.slice(0, sel.start) + sel.text + v.slice(sel.end), '{align right}\nBefore.\n\nTitle line\nsecond line\n{align end}\n\nAfter.');
  const q = 'Intro.\n\n> A quote\n> goes on.\n\nEnd.';
  const qi = alignInsert(q, q.indexOf('goes'), q.indexOf('goes'), 'center');
  assert.equal(qi.around, 'quote');
  assert.equal(q.slice(0, qi.start) + qi.text + q.slice(qi.end), 'Intro.\n\n{align center}\n> A quote\n> goes on.\n{align end}\n\nEnd.');
  const empty = alignInsert('One.\n\n\n\nTwo.', 6, 6, 'center');
  assert.equal(empty.text, '{align center}\n\n' + ALIGN_END, 'on an empty line: an empty block, the cursor inside');
  // Taking a block away keeps its text where it was.
  const t = 'A.\n\n{align center}\nMiddle.\n{align end}\n\nB.';
  let u = t;
  for (const r of alignUnwrap(t, findAligns(t).aligns[0])) u = u.slice(0, r.start) + u.slice(r.end);
  assert.equal(u, 'A.\n\nMiddle.\n\nB.');
});

test('No alignment (alignRemove): both lines go, the text stays as written, in one replacement; a selection keeps its words', () => {
  const apply = (t, r) => t.slice(0, r.start) + r.text + t.slice(r.end);
  const t = 'A.\n\n{align center | comment:"title"}\nMiddle line.\nSecond.\n{align end}\n\nB.';
  const [a] = findAligns(t).aligns;
  const r = alignRemove(t, a);
  assert.equal(apply(t, r), 'A.\n\nMiddle line.\nSecond.\n\nB.');
  const at = t.indexOf('line'), now = apply(t, r);
  assert.equal(now.slice(r.map(at), r.map(at) + 4), 'line', 'an offset in the text moves with it');
  assert.equal(r.map(t.indexOf('B.')), now.indexOf('B.'), 'after the block');
  assert.equal(r.map(1), 1, 'before the block');
  assert.equal(r.map(t.indexOf('{align center')), now.indexOf('Middle'), 'on the opening line: the start of the text');
  // At the end of the text, with no newline after the end line; and an empty block.
  const end = 'Top.\n\n{align right}\nSigned.\n{align end}';
  assert.equal(apply(end, alignRemove(end, findAligns(end).aligns[0])), 'Top.\n\nSigned.');
  const empty = '{align center}\n{align end}\nNext.';
  assert.equal(apply(empty, alignRemove(empty, findAligns(empty).aligns[0])), 'Next.');
  // Changing the side, then taking the block away: every other byte as it was (center -> right -> left -> none).
  let v = t;
  for (const side of ['right', 'left']) {
    const b = findAligns(v).aligns[0], line = writeAlignOpen(b.open.line, side);
    v = v.slice(0, b.open.start) + line + v.slice(b.open.end);
  }
  assert.equal(v, t.replace('align center', 'align left'), 'only the head word changed, options and comment kept');
  assert.equal(apply(v, alignRemove(v, findAligns(v).aligns[0])), 'A.\n\nMiddle line.\nSecond.\n\nB.');
});

test('problems: nesting, unclosed, a stray end, inside a quote or a list, inside a line, and across a box\'s edge', () => {
  const nested = findAligns('{align center}\nA\n{align right}\nB\n{align end}\nC\n{align end}\n');
  assert.equal(nested.aligns.length, 1);
  assert.match(nested.problems[0].message, /can't go inside other aligned text/);
  assert.match(findAligns('{align center}\nNever closed.').problems[0].message, /never closed/);
  assert.match(findAligns('Text.\n\n{align end}\n').problems[0].message, /with no \{align …\} line before it/);
  const quote = findAligns('> A quote\n{align center}\nB\n{align end}\n');
  assert.equal(quote.aligns.length, 0);
  assert.match(quote.problems[0].message, /inside the quote above it/);
  assert.equal(quote.problems.length, 1, 'its end line goes with it, unremarked');
  assert.match(findAligns('Words {align center} more.').problems[0].message, /on a line of its own/);
  // A box may hold a block, and a block may hold a box; crossing an edge is refused.
  const inside = '{box note}\n{align center}\nA\n{align end}\n{box end}\n\n{align right}\n{box}\nB\n{box end}\n{align end}\n';
  const boxes = findBoxes(inside).boxes;
  assert.deepEqual(findAligns(inside, { boxes }).aligns.map(a => a.side), ['center', 'right']);
  assert.deepEqual(findAligns(inside, { boxes }).problems, []);
  const cross = '{box note}\n{align center}\nA\n{box end}\n{align end}\n';
  const crossed = findAligns(cross, { boxes: findBoxes(cross).boxes });
  assert.equal(crossed.aligns.length, 0);
  assert.match(crossed.problems[0].message, /starts inside a box and ends outside it/);
});

test('drawn as the data contract says: a div with classes, the text inside drawn as the rest is, no style attribute', () => {
  const r = renderArticle(PAGE, { render: marked() });
  const html = r.html;
  assert.match(html, /<div class="di-align di-align-center">\s*<p><strong>A module for four players<\/strong><\/p>\s*<p>by the Lantern Guild <a class="cite"[^>]*>[^<]*<\/a><\/p>\s*<\/div>/);
  assert.match(html, /<div class="di-align di-align-right">\s*<p>Printed in the marsh, 1923<\/p>\s*<\/div>/);
  assert.match(html, /<div class="di-align di-align-left">/);
  assert.match(html, /<div class="di-align">\s*<p>A side this editor/, 'an unknown side: the block, no side class');
  assert.match(html, /<div class="di-align di-align-center">\s*<figure class="fig/, 'a figure inside, drawn as a figure');
  assert.ok(!/\{align/.test(html.replace(/<pre>[\s\S]*?<\/pre>/g, '')), 'no tag line shows outside code');
  assert.ok(!/ style="/.test(html));
  assert.equal(r.crossref.filter(c => c.code === 'align').length, 1, 'the unknown side is listed');
  assert.equal((html.match(/<div class="di-align/g) || []).length, 5);
  assert.equal(alignOpenHTML({ side: 'center' }), '<div class="di-align di-align-center">');
  assert.deepEqual(alignClasses({ side: 'nope' }), ['di-align']);
  assert.equal(ALIGN_CLOSE, '</div>');
  // A box around aligned text, and aligned text around a box, nest in the HTML too.
  const nest = renderArticle('{box note}\n{align center}\nIn a box.\n{align end}\n{box end}\n\n{align right}\n{box}\nA box.\n{box end}\n{align end}\n', { render: marked() }).html;
  assert.match(nest, /<aside class="di-box[^"]*"[^>]*><p class="di-box-title"[^>]*>Note<\/p>\s*<div class="di-align di-align-center">\s*<p>In a box\.<\/p>\s*<\/div>\s*<\/aside>/);
  assert.match(nest, /<div class="di-align di-align-right">\s*<aside class="di-box[^"]*"[^>]*>\s*<p>A box\.<\/p>\s*<\/aside>\s*<\/div>/);
});

test('words: the two lines count as no words; the text inside counts as usual', () => {
  const plain = 'A module for four players.\n\nBy the guild.\n';
  const aligned = '{align center}\nA module for four players.\n\nBy the guild.\n{align end}\n';
  assert.equal(wordCount(aligned, {}).words, wordCount(plain, {}).words);
});

test('Tidy view: two chips with a sentence each; the explanation for every side', () => {
  const [a] = findAligns('{align center | x:1}\nTitle.\n{align end}\n').aligns;
  const [open, end] = alignChips(a);
  assert.deepEqual([open.kind, open.text, open.from, open.to], ['align', 'Align: center', 0, 20]);
  assert.deepEqual([end.kind, end.text], ['align-end', 'End of align']);
  assert.equal(open.explain, 'Centers the text down to its end line.');
  assert.equal(end.explain, 'Ends the centered text.');
  assert.match(open.title, /to change its side/, 'a click opens the choice of side');
  assert.equal(explainAlign({ side: 'right' }), 'Sets the text flush right, down to its end line.');
  assert.equal(explainAlign({ side: 'left' }), 'Sets the text flush left, down to its end line, as the page usually is.');
  assert.equal(explainAlign({ side: 'right', end: true }), 'Ends the right-aligned text.');
  assert.equal(explainAlign({ side: '', head: 'justify' }), 'Aligns the text “justify”, a side this editor doesn’t know, kept as written; the text is drawn as usual.');
  assert.equal(explainAlign({ side: '', end: true }), 'Ends the aligned text opened above.');
  assert.ok(!/click/i.test(open.explain + end.explain), 'no narration');
  assert.equal(alignLabel({ side: '', open: { line: { head: 'justify' } } }), 'Align: justify (not known)');
  assert.deepEqual(SIDES.map(s => s.label), ['Left', 'Center', 'Right'], 'US spelling (Randal, 26 Dec 2026)');
  assert.deepEqual(SIDES.map(s => s.said), ['left-aligned', 'centered', 'right-aligned']);
});

test('the stylesheet: editor.css carries ALIGN_CSS as it is; print, Pages, and exports carry it; classes only', () => {
  const css = fs.readFileSync(root + 'src/editor/editor.css', 'utf8');
  assert.ok(css.includes(ALIGN_CSS.trim()), 'editor.css and ALIGN_CSS are the same rules');
  assert.ok(printCSS({}).includes(ALIGN_CSS.trim()), 'print');
  assert.ok(standaloneHTML({ title: 'x', article: '' }).includes(ALIGN_CSS), 'HTML export');
  const editor = fs.readFileSync(root + 'src/editor/editor.js', 'utf8');
  assert.match(editor, /const pagesCSS = [^\n]*ALIGN_CSS\.trim\(\)/, 'Pages layout');
  assert.match(ALIGN_CSS, /\.di-paper \.di-align\.di-align-center :is\(p, li, h1, h2, h3, h4, h5, h6\) \{ text-align: center; text-indent: 0; \}/);
  assert.match(ALIGN_CSS, /\.di-paper:not\(\.di-ragged\) \.di-align p\.di-split \{ text-align-last: auto; \}/, 'a split paragraph keeps its side');
  assert.ok(!/url\(|expression|var\(/.test(ALIGN_CSS));
});

test('the demo (?sample=align): left, center, and right blocks, none a problem, and a round trip unchanged', () => {
  const text = fs.readFileSync(root + 'demo/editor/sample-align.md', 'utf8');
  const found = findAligns(text, { boxes: findBoxes(text).boxes });
  assert.deepEqual(found.problems, []);
  assert.deepEqual(found.aligns.map(a => a.side), ['center', 'right', 'left', 'center']);
  const r = renderArticle(text, { render: marked() });
  assert.equal(r.crossref.filter(c => c.code === 'align').length, 0);
  for (const side of ['left', 'center', 'right']) assert.match(r.html, new RegExp(`<div class="di-align di-align-${side}">`));
  assert.match(r.html, /<div class="di-align di-align-center">\s*<h1[^>]*>The Fen Road<\/h1>/);
  for (const id of ['citation', 'figure']) {
    const block = loadBlock(root + `src/blocks/${id}.js`, works).components[id];
    assert.equal(roundtripMarkdown(block, text), text, `${id}: unchanged`);
  }
});

test('the Figure block writes center, the only spelling; a figure that says centre keeps it as an option it doesn\'t know, unchanged', () => {
  const block = loadBlock(root + 'src/blocks/figure.js', works).components.figure;
  const read = t => block.fromBlock(new RegExp(block.pattern.source).exec(t));
  const now = '{figure /uploads/map.png | alt:"A map" | align:center | width:half}';
  assert.equal(read(now).align, 'center');
  assert.equal(block.toBlock(read(now)), now);
  assert.equal(block.toBlock({ src: '/uploads/map.png', alt: 'A map', align: 'center' }), '{figure /uploads/map.png | alt:"A map" | align:center}');
  assert.equal(block.fields.find(f => f.name === 'align').options.map(o => o.value).join(' '), 'left right center wide full');
  const old = '{figure /uploads/map.png | alt:"A map" | align:centre | width:half}';
  assert.equal(read(old).align, undefined, 'not read as center');
  assert.equal(read(old).extra, 'align:centre');
  assert.equal(block.toBlock(read(old)), old, 'kept as written');
  assert.match(renderArticle(now, { render: marked() }).html, /class="fig align-center width-half"/);
});
