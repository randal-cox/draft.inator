// Inline wraps leave spaces and a heading's `# ` outside the markers (#198): Bold, Italic, Strikethrough, Underline,
// Superscript, and Subscript wrap only the words chosen; spaces inside stay inside; whitespace-only selections and
// empty ones put the placeholder in without taking anything out. Checked by rendering with the editor's Markdown.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Marked } from '../demo/vendor/marked/marked.esm.js';
import { markdownExtras } from '../src/editor/markdown-extras.js';
import { inlineWrap } from '../src/editor/inline-wrap.js';

const md = (() => { const m = new Marked({ gfm: true }); m.use(markdownExtras(m)); return s => m.parse(s); })();
// Apply a wrap as the editor does: one replacement, then the selection it leaves.
function apply(value, a, b, before = '**', after = before, ph = 'bold text') {
  const w = inlineWrap(value, a, b, before, after, ph);
  const text = value.slice(0, w.start) + w.text + value.slice(w.end);
  return { text, sel: text.slice(w.start + w.select[0], w.start + w.select[1]), w };
}
const at = (value, part) => { const i = value.indexOf(part); return [i, i + part.length]; };

test('heading: the space after # chosen with the words stays outside, and the H1 renders bold, no stars', () => {
  const v = '# Review note';
  for (const [a, b] of [[1, v.length], [0, v.length], [2, v.length]]) {
    const r = apply(v, a, b);
    assert.equal(r.text, '# **Review note**', `selection ${a}-${b}`);
    assert.equal(r.sel, 'Review note');
    assert.match(md(r.text), /<h1[^>]*><strong>Review note<\/strong><\/h1>/);
    assert.doesNotMatch(md(r.text), /\*/);
  }
});

test('heading: a leading space inside a heading that already has its separator stays outside', () => {
  const v = '##   Review note  ';
  const r = apply(v, 3, v.length);
  assert.equal(r.text, '##   **Review note**  ');
  assert.match(md(r.text), /<h2[^>]*><strong>Review note<\/strong><\/h2>/);
});

test('heading: choosing only the marker, or the marker and its space, puts the placeholder after it', () => {
  for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) {
    assert.equal(apply('# Title', a, b).text, '# **bold text**Title', `selection ${a}-${b}`);
  }
  assert.equal(apply('# Title', 0, 0).text, '# **bold text**Title');
});

test('paragraph: leading and trailing spaces, tabs, and newlines stay outside; inner spaces stay inside', () => {
  const v = 'Some  words here  and more';
  const r = apply(v, ...at(v, '  words here  '));
  assert.equal(r.text, 'Some  **words here**  and more');
  assert.equal(r.sel, 'words here');
  assert.match(md(r.text), /<strong>words here<\/strong>/);
  assert.equal(apply('a\tb c\n', 1, 6).text, 'a\t**b c**\n');
});

test('every trimming wrap: Italic, Strikethrough, Underline, Superscript, Subscript', () => {
  const v = 'x  word  y', [a, b] = at(v, '  word  ');
  for (const [m, ph] of [['*', 'italic text'], ['~~', 'struck text'], ['++', 'underlined text'], ['^', 'sup'], ['~', 'sub']]) {
    assert.equal(apply(v, a, b, m, m, ph).text, `x  ${m}word${m}  y`, m);
  }
  assert.match(md(apply(v, a, b, '*', '*').text), /<em>word<\/em>/);
  assert.match(md(apply(v, a, b, '~~', '~~').text), /<del>word<\/del>/);
});

test('whitespace-only selections: nothing is taken out, and the placeholder goes in after the spaces', () => {
  const v = 'a   b';
  const r = apply(v, 1, 4);
  assert.equal(r.text, 'a   **bold text**b');
  assert.equal(r.sel, 'bold text');
  assert.equal(r.text.replace('**bold text**', ''), v);
  assert.equal(apply(' \n ', 0, 3).text, ' \n **bold text**');
});

test('empty selection keeps the placeholder at the caret; a reversed selection reads the same as a forward one', () => {
  assert.equal(apply('ab', 1, 1).text, 'a**bold text**b');
  assert.equal(apply('a word b', 7, 1).text, 'a **word** b');
});

test('a second wrap of the same words nests cleanly; one replacement each time (one undo step)', () => {
  const v = '# Review note', r1 = apply(v, 0, v.length);
  assert.equal(typeof r1.w.start, 'number');
  const r2 = apply(r1.text, 0, r1.text.length, '*', '*', 'italic text');
  assert.equal(r2.text, '# ***Review note***');
  assert.match(md(r2.text), /<h1[^>]*><em><strong>Review note<\/strong><\/em><\/h1>|<h1[^>]*><strong><em>Review note<\/em><\/strong><\/h1>/);
});

test('the editor uses inlineWrap for the emphasis commands, and keeps code spans whole', () => {
  const src = fs.readFileSync(new URL('../src/editor/editor.js', import.meta.url), 'utf8');
  assert.match(src, /import \{ inlineWrap \} from '\.\/inline-wrap\.js'/);
  for (const c of ['bold', 'italic', 'strike', 'underline', 'sup', 'sub']) assert.match(src, new RegExp(`\\b${c}: \\(\\) => wrap\\(`), c);
  assert.match(src, /code: \(\) => wrapCode\('`'/);
});
