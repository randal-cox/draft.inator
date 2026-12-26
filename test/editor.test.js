// renderArticle (src/editor/editor.js): the article as readers see it, from the same blocks the editor uses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const root = new URL('..', import.meta.url).pathname;
const works = JSON.parse(fs.readFileSync(root + 'test/fixtures/works.json', 'utf8'));
globalThis.window = { DRAFT_WORKS: works };
const ctx = vm.createContext({ window: globalThis.window });
for (const f of ['src/editor/forms.js', 'src/blocks/citation.js', 'src/blocks/figure.js']) {
  vm.runInContext(fs.readFileSync(root + f, 'utf8'), Object.assign(ctx, { CMS: globalThis.window.CMS }));
}
const { renderArticle } = await import('../src/editor/editor.js');
const md = s => s.split(/\n{2,}/).map(p => (p.startsWith('<') || /^DRAFT/.test(p) ? p : `<p>${p}</p>`)).join('\n');

test('figures are laid out as their tags say, escaped', () => {
  const r = renderArticle('{figure /uploads/a.png | alt:"A <mask>" | caption:"Cap & co" | credit:"Ann" | align:right | width:half | wrap:yes}', { render: md });
  assert.equal(r.html, '<figure class="fig align-right width-half wrap"><img src="/uploads/a.png" alt="A &lt;mask&gt;"><figcaption>Cap &amp; co <small>Ann</small></figcaption></figure>');
  assert.equal(r.figures, 1);
});

test('citations show their notes and are listed at {cite endnote}', () => {
  const r = renderArticle('First {cite bell-1992-ritual | locator:12}.\n\n{cite endnote}\n\nAfter.', { render: md });
  assert.match(r.html, /<a class="cite" href="#di-ref-bell-1992-ritual">\(Bell 1992, 12\)<\/a>/);
  assert.ok(r.html.indexOf('Works cited') < r.html.indexOf('After.'), 'the list goes where {cite endnote} is');
  assert.match(r.html, /<li id="di-ref-bell-1992-ritual">Bell 1992\. <cite>Ritual Theory, Ritual Practice<\/cite>\.<\/li>/);
});

test('without {cite endnote} the list goes at the end; unknown works are marked', () => {
  const r = renderArticle('A {cite someone-2001-unknown}.', { render: md });
  assert.ok(r.html.trimEnd().endsWith('</section>'));
  assert.match(r.html, /someone-2001-unknown <span class="unresolved">\(not yet found\)<\/span>/);
});

test('markers in code are left as text', () => {
  const r = renderArticle('Code: `{cite bell-1992-ritual}` and `{figure /a.png | alt:x}`', { render: md });
  assert.equal(r.citations, 0);
  assert.ok(r.html.includes('`{cite bell-1992-ritual}`'));
});

test('an image that is not available says so instead of breaking', () => {
  const r = renderArticle('{figure /uploads/gone.png | alt:"Gone"}', { render: md, imageURL: () => null });
  assert.match(r.html, /<div class="di-missing" role="img" aria-label="Gone">\/uploads\/gone\.png isn't in this browser/);
});

test('title and counts', () => {
  const r = renderArticle('# A title\n\nTwo words {cite bell-1992-ritual}.', { render: md });
  assert.equal(r.title, 'A title');
  assert.equal(r.words, 4);
  assert.equal(r.citations, 1);
});

test('counts: a citation in a figure\'s caption is counted, as Tools → Word count… counts it', () => {
  const r = renderArticle('{figure /a.png | alt:"x" | caption:"Masks {cite bell-1992-ritual}"}\n\nText {cite bell-1992-ritual}.', { render: md });
  assert.equal(r.citations, 2);
  assert.equal(r.figures, 1);
});

test('a block that is not enabled is skipped: its tags stay as text', async () => {
  const r = renderArticle('A {cite bell-1992-ritual}.\n\n{figure /a.png | alt:"x"}', { render: md, blocks: ['citation'] });
  assert.equal(r.citations, 1);
  assert.equal(r.figures, 0);
  assert.ok(r.html.includes('{figure /a.png | alt:"x"}'));
});

test('with a block not loaded at all, rendering still works', async () => {
  const saved = globalThis.window.DraftForms.components.figure;
  delete globalThis.window.DraftForms.components.figure;
  try {
    const r = renderArticle('A {cite bell-1992-ritual}. {figure /a.png | alt:"x"}', { render: md });
    assert.equal(r.citations, 1);
  } finally { globalThis.window.DraftForms.components.figure = saved; }
});

test('bodyKind tells an HTML body from a Markdown one', async () => {
  const { bodyKind } = await import('../src/editor/editor.js');
  assert.equal(bodyKind('# Title\n\nA paragraph with <em>a little</em> HTML.\n'), 'markdown');
  assert.equal(bodyKind('<p data-comment-target="a">One.</p>\n<ul class="cc-list"><li>Two</li></ul>\n<p>Three, longer, and more.</p>'), 'html');
  assert.equal(bodyKind(''), 'markdown');
});

test('the editor box stays hidden when a site hides it', () => {
  const css = fs.readFileSync(root + 'src/editor/editor.css', 'utf8');
  assert.match(css, /\.di-editor\[hidden\]\s*\{\s*display:\s*none\s*!important;?\s*\}/,
    '.di-editor sets display: flex, which would otherwise override the hidden attribute');
});

test('a kept draft is offered, never loaded unasked', async () => {
  const { recoveryChoice } = await import('../src/editor/editor.js');
  assert.equal(recoveryChoice('page', null), 'none');
  assert.equal(recoveryChoice('page', { text: 'page' }), 'same', 'identical: nothing to offer');
  assert.equal(recoveryChoice('page v1', { text: 'my edit', base: 'page v1' }), 'offer');
  assert.equal(recoveryChoice('page v2', { text: 'my edit', base: 'page v1' }), 'offer-changed', 'someone saved since: warn');
  assert.equal(recoveryChoice('page', { text: 'old plain draft' }), 'offer', 'drafts kept by 0.3.0 (no base) are offered');
});

test('with citation.inator\'s compiler and a cache, the preview has formatted citations and endnotes', async () => {
  const { compileHTML } = await import('../vendor/citation-inator/citation-compiler.mjs');
  const cache = JSON.parse(fs.readFileSync(root + 'examples/sample-site/citations.json', 'utf8'));
  const text = 'Practice *first* {cite bell-1992-ritual | cue:"Bell 1992" | locator:12}.\n\n{figure /uploads/a.png | alt:"A"}\n\nCode: `{cite bell-1992-ritual}`';
  const withCode = m => md(m).replace(/`([^`]+)`/g, '<code>$1</code>');   // as marked does
  const r = renderArticle(text, { render: withCode, citations: { compileHTML, cache } });
  assert.equal(r.formatted, true);
  assert.match(r.html, /class="citation-cite"[^>]*>Bell 1992, 12<\/a>/, 'formatted, Chicago author-date');
  assert.match(r.html, /citation-endnotes[\s\S]*Ritual Theory, Ritual Practice/, 'endnotes added though the text has no endnote marker');
  assert.match(r.html, /<figure class="fig"><img src="\/uploads\/a.png" alt="A">/, 'figures as before');
  assert.equal((r.html.match(/citation-cite/g) || []).length, 1, 'the marker in code is not a citation');
});

test('if the compiler stops, the preview shows notes and says why', () => {
  const r = renderArticle('A {cite bell-1992-ritual}.', { render: md, citations: { compileHTML: () => { throw new Error('boom'); }, cache: { records: [] } } });
  assert.equal(r.formatted, false);
  assert.equal(r.compileError, 'boom');
  assert.match(r.html, /<a class="cite"/);
});

// cite.inator 0.6 (#55): what readers get from cue: and comment:.
test('readers see an unresolved cue, flagged; a resolved work replaces its cue; comments never reach readers', async () => {
  const { compileMarkdown } = await import('../vendor/citation-inator/citation-compiler.mjs');
  const cache = JSON.parse(fs.readFileSync(root + 'examples/sample-site/citations.json', 'utf8'));
  const text = 'A {cite missing-cox | cue:"Cox, 1995" | comment:"secret one"} and {cite bell-1992-ritual | cue:"Zed 2099" | comment:"secret two"}.';
  const r = compileMarkdown(text, cache, { citationStyle: 'chicago-author-date' });
  assert.match(r.html, /aria-description="Unresolved"[^>]*>Cox, 1995</, 'the unresolved cue is the provisional citation, flagged');
  assert.match(r.html, />Bell 1992</, 'a resolved work is formatted from its record');
  assert.ok(!r.html.includes('Zed 2099'), 'its cue is not shown');
  assert.ok(!/secret/.test(r.html + JSON.stringify(r.citationDescriptions || {}) + JSON.stringify(r.occurrences || {})), 'comments are in no reader output');
  assert.ok(r.diagnostics.some(d => d.code === 'citation-unresolved-placeholder' && d.identifier === 'local:missing-cox'), 'still unresolved: the cue resolved nothing');
});

test('a cue written with &quot; in HTML compiles as one written with quotes (#55, cite.inator 0.6)', async () => {
  const { compileHTML } = await import('../vendor/citation-inator/citation-compiler.mjs');
  const cache = JSON.parse(fs.readFileSync(root + 'examples/sample-site/citations.json', 'utf8'));
  const opts = { citationStyle: 'chicago-author-date', citationKeyword: 'cite', namespace: 't' };
  const strip = h => h.replace(/ data-ci[\w-]*="[^"]*"/g, '');
  const plain = compileHTML('<p>A {cite bell-1992-ritual | cue:"Bell 1992" | locator:"p. 12"}.</p>', cache, opts);
  const encoded = compileHTML('<p>A {cite bell-1992-ritual | cue:&quot;Bell 1992&quot; | locator:&quot;p. 12&quot;}.</p>', cache, opts);
  assert.deepEqual(encoded.diagnostics, []);
  assert.equal(strip(encoded.html), strip(plain.html));
});

test('a figure source that isn\'t an image address (js:…) is never put in an <img>', async () => {
  const { notImageFile } = await import('../src/editor/editor.js');
  for (const s of ['js:contamination', 'chart:x', 'javascript:alert(1)']) assert.ok(notImageFile(s), s);
  for (const s of ['/uploads/a.png', 'a.png', 'https://x.org/a.png', 'http://x/a', 'data:image/png;base64,AA', 'blob:https://x/1', '']) assert.ok(!notImageFile(s), s);
  const r = renderArticle('{figure js:contamination | alt:"A chart" | caption:"Cap"}', { render: md, imageURL: p => p });
  assert.doesNotMatch(r.html, /<img/);
  assert.match(r.html, /Needs js:contamination/);   // a live figure whose renderer isn't on the page
  const other = renderArticle('{figure chart:x | alt:"A chart"}', { render: md, imageURL: p => p });
  assert.doesNotMatch(other.html, /<img/);
  assert.match(other.html, /chart:x isn't an image file/);
  assert.equal(globalThis.window.DraftForms.imageLoadable('js:contamination'), false);
  assert.equal(globalThis.window.DraftForms.imageLoadable('/uploads/a.png'), true);
});

test('a backtick in one table cell and one in another make no code span: the reference and maths between them are drawn', () => {
  const r = renderArticle('$$x$$ {#eq:one}\n\n| h1 | h2 | h3 |\n|---|---|---|\n| a ` | {ref eq:one} and $y$ | b ` |', { render: s => s });
  assert.match(r.html, /\| a ` \| <a class="di-ref" href="#eq:one">Eq\. 1<\/a> and <span class="di-math">/);
  assert.doesNotMatch(r.html, /\{ref eq:one\}/);
});

// The toolbar's buttons (commands.js, drawn by editor.js): a button that shows a glyph is named starting with it, as
// the Equation palette's keys are (WCAG 2.5.3, Label in Name), and a hint goes in the tooltip, never in the name. The
// DOM itself is checked in a browser: test/browser/toolbar-names.check.cjs.
test('toolbar names: glyph buttons say their glyph ("x², Superscript"); hints stay out of names', async () => {
  const { COMMAND_DEFS, layoutFor, buttonText, glyphName } = await import('../src/editor/commands.js');
  const inRow = new Set(['format', 'insert'].flatMap(r => layoutFor(r, 'row').flatMap(g => g.items.map(i => i.id))));
  const glyphs = COMMAND_DEFS.filter(d => d.glyph && inRow.has(d.id)).map(d => [d.id, buttonText(d).name]);
  assert.deepEqual(glyphs, [['heading', 'Heading'], ['bold', 'Bold'], ['italic', 'Italic'], ['underline', 'Underline'], ['strike', 'Strikethrough'],
    ['sup', 'x², Superscript'], ['sub', 'x₂, Subscript']]);
  for (const d of COMMAND_DEFS.filter(x => x.glyph)) {
    const name = buttonText(d).name;
    assert.ok(name.startsWith(d.glyph) || name.includes(d.glyph), `${name} holds what the button shows, ${d.glyph}`);
  }
  assert.equal(glyphName('H1', 'Heading 1'), 'H1, Heading 1');
  for (const d of COMMAND_DEFS) assert.doesNotMatch(buttonText(d).name, /\(/, `${d.id}: a hint belongs in the tooltip, not the name`);
  const page = buttonText(COMMAND_DEFS.find(d => d.id === 'break-page'));
  assert.deepEqual([page.name, page.tooltip], ['Page break', 'Page break (Insert, then Break, has column and section breaks)']);
});
