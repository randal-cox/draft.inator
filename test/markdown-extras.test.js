// The Markdown beyond CommonMark and GFM (src/editor/markdown-extras.js): footnotes, superscript, subscript, drawn the
// way Python-Markdown (footnotes) and pymdown-extensions (caret, tilde) draw them, so a Python site matches.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Marked } from '../demo/vendor/marked/marked.esm.js';
import { markdownExtras, liftFootnotes } from '../src/editor/markdown-extras.js';

const md = () => { const m = new Marked({ gfm: true }); m.use(markdownExtras(m)); return s => m.parse(s); };

test('superscript and subscript, Pandoc style; strikethrough is still ~~', () => {
  const r = md();
  assert.equal(r('The 1^st^ test of H~2~O.'), '<p>The 1<sup>st</sup> test of H<sub>2</sub>O.</p>\n');
  assert.equal(r('x^a\\ b^'), '<p>x<sup>a b</sup></p>\n', 'an escaped space');
  assert.equal(r('~~gone~~'), '<p><del>gone</del></p>\n');
  assert.equal(r('2^10 and a ~ b ~ c'), '<p>2^10 and a ~ b ~ c</p>\n', 'a lone mark, or one with spaces, is text');
  assert.equal(r('`H~2~O` and $x^2$'), '<p><code>H~2~O</code> and $x^2$</p>\n', 'code is code (maths is held by the editor before this)');
});

test('footnotes: numbered in order of first use, with back-links, as Python-Markdown writes them', () => {
  const html = md()('A[^b] b[^a] c[^b] d[^none].\n\n[^a]: First *note*.\n\n    Its second paragraph.\n[^b]: Second.\n');
  assert.match(html, /A<sup id="fnref:b"><a class="footnote-ref" href="#fn:b">1<\/a><\/sup>/);
  assert.match(html, /b<sup id="fnref:a"><a class="footnote-ref" href="#fn:a">2<\/a><\/sup>/);
  assert.match(html, /c<sup id="fnref2:b"><a class="footnote-ref" href="#fn:b">1<\/a><\/sup>/, 'used again: the same number');
  assert.match(html, /d\[\^none\]\./, 'no such note: left as written');
  assert.match(html, /<div class="footnote">\n<hr>\n<ol>\n<li id="fn:b">/, 'listed in order of first use');
  assert.match(html, /<li id="fn:a"><p>First <em>note<\/em>.<\/p>\n<p>Its second paragraph.&#160;<a class="footnote-backref" href="#fnref:a"/);
  assert.equal((html.match(/href="#fnref2?:b"/g) || []).length, 2, 'one back-link per use');
});

test('footnote definitions in code are code, and a parse starts fresh', () => {
  assert.deepEqual([...liftFootnotes('```\n[^a]: x\n```\n[^b]: y').notes.keys()], ['b']);
  const r = md();
  r('A[^a].\n\n[^a]: x');
  assert.doesNotMatch(r('Plain.'), /footnote/, "the last article's notes don't carry over");
});
