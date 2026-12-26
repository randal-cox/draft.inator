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

test('underlining: ++words++ as <u> (an addition to Markdown); not C++, not with spaces inside, not in code; escapes hold', () => {
  const r = md();
  assert.equal(r('a ++b c++ d'), '<p>a <u>b c</u> d</p>\n');
  assert.equal(r('C++ and C++, a++b++'), '<p>C++ and C++, a++b++</p>\n', 'after a letter or digit it is text');
  assert.equal(r('x ++ not++ and ++not ++'), '<p>x ++ not++ and ++not ++</p>\n', 'a space just inside: text');
  assert.equal(r('++**bold** and ~~gone~~++'), '<p><u><strong>bold</strong> and <del>gone</del></u></p>\n');
  assert.equal(r('`++code++` and \\+\\+kept\\+\\+'), '<p><code>++code++</code> and ++kept++</p>\n');
  assert.equal(r('(++y++) ++a+b++ +++no+++'), '<p>(<u>y</u>) <u>a+b</u> +++no+++</p>\n');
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

test('footnote ids never collide: the slug, then -2, -3 in order of first use; references and back-links agree', () => {
  const html = md()('A[^a.b] B[^a-b] C[^a b] D[^a.b] E[^café] F[^cafè] G[^a-b-2].\n\n[^a.b]: One.\n[^a-b]: Two.\n' +
    '[^a b]: x\n[^café]: Four.\n[^cafè]: Five.\n[^a-b-2]: Six.\n');
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length, `every id once: ${ids.join(' ')}`);
  assert.match(html, /A<sup id="fnref:a-b"><a class="footnote-ref" href="#fn:a-b">1<\/a>/, 'the first keeps its readable id');
  assert.match(html, /B<sup id="fnref:a-b-2"><a class="footnote-ref" href="#fn:a-b-2">2<\/a>/);
  assert.match(html, /D<sup id="fnref2:a-b"><a class="footnote-ref" href="#fn:a-b">1<\/a>/, 'a second use of the first');
  assert.match(html, /E<sup id="fnref:caf-"><a class="footnote-ref" href="#fn:caf-">3<\/a>/);
  assert.match(html, /F<sup id="fnref:caf--2"><a class="footnote-ref" href="#fn:caf--2">4<\/a>/, 'café and cafè');
  assert.match(html, /G<sup id="fnref:a-b-2-2"><a class="footnote-ref" href="#fn:a-b-2-2">5<\/a>/, 'a label that is itself a suffixed id');
  // Every link goes to an id on the page; each note's back-links go to its own references.
  for (const [, to] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(to), `#${to} is on the page`);
  assert.match(html, /<li id="fn:a-b"><p>One\.&#160;<a class="footnote-backref" href="#fnref:a-b"[^>]*>&#8617;<\/a> <a class="footnote-backref" href="#fnref2:a-b"/);
  assert.match(html, /<li id="fn:a-b-2"><p>Two\.&#160;<a class="footnote-backref" href="#fnref:a-b-2"/);
  assert.match(html, /<li id="fn:caf--2"><p>Five\.&#160;<a class="footnote-backref" href="#fnref:caf--2"/);
  assert.equal(md()('A[^a.b] B[^a-b].\n\n[^a.b]: One.\n[^a-b]: Two.\n'), md()('A[^a.b] B[^a-b].\n\n[^a.b]: One.\n[^a-b]: Two.\n'), 'the same each time');
  const r = md();
  r('A[^a.b] B[^a-b].\n\n[^a.b]: One.\n[^a-b]: Two.\n');
  assert.match(r('C[^a-b].\n\n[^a-b]: Two.\n'), /<sup id="fnref:a-b">/, 'ids start afresh with each article');
});

test('footnote definitions in code are code, and a parse starts fresh', () => {
  assert.deepEqual([...liftFootnotes('```\n[^a]: x\n```\n[^b]: y').notes.keys()], ['b']);
  const r = md();
  r('A[^a].\n\n[^a]: x');
  assert.doesNotMatch(r('Plain.'), /footnote/, "the last article's notes don't carry over");
});

test("the demos' renderer escapes a picture's description and title, and refuses script addresses", async () => {
  globalThis.fetch ??= async () => ({ ok: false });
  const { render } = await import('../demo/editor/setup.mjs');
  const html = render('![x" onerror="alert(1)](/a.png) ![s](javascript:alert(1)) ![r](pic.png "a \\"b\\"")');
  assert.match(html, /alt="x&quot; onerror=&quot;alert\(1\)"/);
  assert.doesNotMatch(html, /" onerror=/, "no attribute escapes the description");
  assert.match(html, /<img src="" alt="s">/);
  assert.match(html, /<img src="pic.png" alt="r" title="a &quot;b&quot;">/);
});
