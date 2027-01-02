import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadBlock, roundtripMarkdown } from './harness.js';

const here = new URL('.', import.meta.url).pathname;
const src = fs.readFileSync(here + 'fixtures/figures.md', 'utf8');
const { components, window } = loadBlock(here + '../src/blocks/figure.js');
const figure = components.figure;
const { parse, build } = window.DRAFT_FIGURE;
const all = new RegExp(figure.pattern.source, 'gm');

test('registers a Figure block that Sveltia treats as a block, not inline', () => {
  assert.ok(figure, 'registerEditorComponent was not called with id "figure"');
  assert.equal(figure.label, 'Figure');
  assert.ok(figure.pattern.flags.includes('m'), 'Sveltia treats a pattern with the m flag as a block');
});

test('reading and writing back changes nothing at all', () => {
  assert.equal(roundtripMarkdown(figure, src), src);
});

test('a second pass changes nothing', () => {
  const once = roundtripMarkdown(figure, src);
  assert.equal(roundtripMarkdown(figure, once), once);
});

test('every figure line is found; inline mentions and code are not', () => {
  const prose = src.split(/(```[\s\S]*?```|`[^`\n]*`)/).filter((_, i) => i % 2 === 0).join('');   // as Sveltia: code is text
  const found = [...prose.matchAll(all)].map(m => m[0]);
  assert.equal(found.length, 7);
  assert.ok(!found.some(f => f.includes('/uploads/e.png') || f.includes('in-code')));
});

test('values the menus do not offer are kept as written, not lost', () => {
  const d = parse('/uploads/c.png | alt:x | align:middle | width:quarter | wrap:maybe');
  assert.equal(d.align, undefined);
  assert.equal(d.width, undefined);
  assert.equal(d.extra, 'align:middle | width:quarter | wrap:maybe');
});

test('a new figure from the form', () => {
  assert.equal(build({ src: '/uploads/new.png', alt: 'A blue: square', caption: 'Square', credit: 'Ann Cox',
    licence: 'CC BY 4.0', align: 'right', width: 'half', wrap: true }),
  '{figure /uploads/new.png | alt:"A blue: square" | caption:"Square" | credit:"Ann Cox" | licence:"CC BY 4.0" | align:right | width:half | wrap:yes}');
  assert.equal(build({ src: '/uploads/my photo.png', alt: 'x' }), '{figure "/uploads/my photo.png" | alt:"x"}');
});

test('editing in the form changes only what was edited', () => {
  const d = parse('/uploads/d.png | caption:"Caption before alt" | data-id:7 | alt:"Order kept" | wrap:no');
  d.caption = 'A new caption';
  d.wrap = true;
  assert.equal(build(d), '{figure /uploads/d.png | caption:"A new caption" | data-id:7 | alt:"Order kept" | wrap:yes}');
  delete d.caption;
  assert.equal(build(d), '{figure /uploads/d.png | data-id:7 | alt:"Order kept" | wrap:yes}');
});

test('the preview shows the image, escaped, with caption and credit', () => {
  const html = figure.toPreview(parse('/uploads/a.png | alt:"<b>x</b>" | caption:"A & B" | credit:"Ann" | licence:"CC BY"'),
    path => ({ url: 'blob:' + path }));
  assert.equal(html, '<figure><img src="blob:/uploads/a.png" alt="&lt;b&gt;x&lt;/b&gt;"><figcaption>A &amp; B <small>Ann, CC BY</small></figcaption></figure>');
  assert.equal(figure.toPreview({}), '', 'an empty figure (as Sveltia first calls it) previews as nothing');
  assert.equal(figure.toBlock({}), '{figure ""}', 'and toBlock copes with no values');
});

test('the image field never offers stock photo services', () => {
  const image = figure.fields.find(f => f.name === 'src');
  assert.equal(JSON.stringify(image.media_libraries), '{"stock_assets":false}');
});

test('a label is read, written back as it was, and a bad one is kept as another option', () => {
  const pattern = new RegExp(figure.pattern.source);
  const again = t => figure.toBlock(figure.fromBlock(t.match(pattern)));
  const t = '{figure /a.png | alt:"A" | label:fig:depth | width:half}';
  assert.equal(again(t), t);
  assert.equal(figure.fromBlock(t.match(pattern)).label, 'fig:depth');
  const odd = '{figure /a.png | alt:"A" | label:Not A Label}';
  assert.equal(again(odd), odd);
  assert.equal(figure.fromBlock(odd.match(pattern)).label, undefined);
});

test('a caption may hold citations and math, kept exactly as written (Randal, 26 Nov 2026)', () => {
  const line = '{figure media/image1.png | alt:"A curve" | label:fig:1 | caption:"Sample size against $p \\ge 0.10$ and $\\frac{a}{b}$ {cite guest-2006 | cue:"Guest et al. 2006" | locator:3}." | credit:"A \\"quoted\\" credit"}';
  const re = new RegExp(figure.pattern.source, 'm');
  const m = line.match(re);
  assert.ok(m, 'the line is a figure even with braces inside');
  const d = figure.fromBlock(m);
  assert.equal(d.caption, 'Sample size against $p \\ge 0.10$ and $\\frac{a}{b}$ {cite guest-2006 | cue:"Guest et al. 2006" | locator:3}.',
    'the citation and the math come through as written: no escapes undone, no pipe split');
  assert.equal(d.credit, 'A "quoted" credit', 'outside markers and math, escapes work as before');
  assert.equal(d.label, 'fig:1');
  assert.equal(figure.toBlock(d), line, 'written back byte for byte');
  assert.equal(figure.toBlock(figure.fromBlock(figure.toBlock(d).match(re))), line, 'a second pass changes nothing');
  const fresh = build({ src: 'a.png', alt: 'x', caption: 'Costs $5 and $10, see {cite bell-1992-ritual | cue:"Bell 1992"} and $x^{2}$.' });
  assert.equal(fresh, '{figure a.png | alt:"x" | caption:"Costs $5 and $10, see {cite bell-1992-ritual | cue:"Bell 1992"} and $x^{2}$."}',
    'from the form: markers and math go in as they are; "$5 and $10" is money, not math');
  assert.equal(parse(fresh.slice(8, -1)).caption, 'Costs $5 and $10, see {cite bell-1992-ritual | cue:"Bell 1992"} and $x^{2}$.');
  assert.equal(build({ src: 'a.png', alt: 'x', caption: 'a \\ b "c"' }), '{figure a.png | alt:"x" | caption:"a \\\\ b \\"c\\""}', 'plain text is escaped as before');
  assert.ok(!re.test('{figure a.png | caption:"{{{deep}}}"}'), 'braces nest two deep at most; deeper stays text, unchanged');
});

test('a lone brace in a value is written escaped, so the figure is still found (found building Word captions, #93)', () => {
  const re = new RegExp(figure.pattern.source, 'm');
  const again = t => figure.toBlock(figure.fromBlock(t.match(re)));
  // From the form: a lone { and a lone } are escaped; the figure is found again and reads the same.
  const tag = build({ src: 'a.png', alt: 'x', caption: 'The set {a, b', credit: 'Ann } Cox' });
  assert.equal(tag, '{figure a.png | alt:"x" | caption:"The set \\{a, b" | credit:"Ann \\} Cox"}');
  const d = figure.fromBlock(tag.match(re));
  assert.ok(d, 'the figure is still found');
  assert.equal(d.caption, 'The set {a, b', 'the reader undoes the escape');
  assert.equal(d.credit, 'Ann } Cox');
  assert.equal(again(tag), tag, 'written back byte for byte');
  assert.equal(again(again(tag)), tag, 'a second pass changes nothing');
  // Edited in the form to hold a lone brace: written escaped and found again.
  const e = parse('/a.png | alt:"A" | caption:"Before"');
  e.caption = 'Before } after {';
  const edited = build(e);
  assert.equal(edited, '{figure /a.png | alt:"A" | caption:"Before \\} after \\{"}');
  assert.equal(figure.fromBlock(edited.match(re)).caption, 'Before } after {');
  // The image path, and options the form doesn't show, too.
  assert.equal(build({ src: 'odd{name.png', alt: 'x' }), '{figure "odd\\{name.png" | alt:"x"}');
  const o = parse('/a.png | alt:"A" | data-id:7');
  o.extra = 'data-id:"7 {"';
  assert.ok(re.test(build(o)), 'a lone brace typed in "Other settings" is escaped too');
  assert.equal(build(o), '{figure /a.png | alt:"A" | data-id:"7 \\{"}');
});

test('escaped braces read and write back byte for byte, a literal pair staying literal', () => {
  const re = new RegExp(figure.pattern.source, 'm');
  const again = t => figure.toBlock(figure.fromBlock(t.match(re)));
  for (const t of [
    '{figure a.png | alt:"x" | caption:"The set \\{a, b"}',
    '{figure a.png | alt:"x" | caption:"Closing \\} only" | data-id:"\\{"}',
    // Escaped braces that would pair up once unescaped are literal text, not a marker: they stay escaped.
    '{figure a.png | alt:"x" | caption:"The set \\{a, b\\} and {cite bell-1992-ritual | cue:\\"Bell 1992\\"}"}',
    '{figure a.png | alt:"x" | caption:"$x^{2}$, \\{ and \\} {ref fig:a}"}',
    // A backslash that is text, just before a literal brace or a marker.
    '{figure a.png | alt:"x" | caption:"A \\\\\\{ b \\\\{ref fig:a} c \\\\\\{d\\\\\\}"}'
  ]) {
    assert.ok(re.test(t), t);
    assert.equal(again(t), t, 'byte for byte: ' + t);
    assert.equal(again(again(t)), t, 'a second pass changes nothing: ' + t);
  }
  const d = figure.fromBlock('{figure a.png | alt:"x" | caption:"The set \\{a, b\\} and \\{c"}'.match(re));
  assert.equal(d.caption, 'The set \\{a, b\\} and {c', 'a literal pair shows escaped in the form; a lone brace does not');
  d.caption += ' more';
  assert.equal(build(d), '{figure a.png | alt:"x" | caption:"The set \\{a, b\\} and \\{c more"}', 'and editing keeps it literal');
});

test('markers and math in a value stay as written; only what would lose the figure is escaped', () => {
  const re = new RegExp(figure.pattern.source, 'm');
  assert.equal(build({ src: 'a.png', alt: 'x', caption: 'See {cite guest-2006 | cue:"Guest"} and $\\frac{a}{b}$, then {' }),
    '{figure a.png | alt:"x" | caption:"See {cite guest-2006 | cue:"Guest"} and $\\frac{a}{b}$, then \\{"}');
  // Typed in the form: math with a lone brace, and braces three deep, would hide the figure, so they're escaped.
  const math = build({ src: 'a.png', alt: 'x', caption: 'Broken $a{b$ math' });
  assert.equal(math, '{figure a.png | alt:"x" | caption:"Broken $a\\{b$ math"}');
  assert.ok(re.test(math));
  const deep = build({ src: 'a.png', alt: 'x', caption: '{{{deep}}}' });
  assert.ok(re.test(deep), deep);
  const again = t => figure.toBlock(figure.fromBlock(t.match(re)));
  assert.equal(again(math), math, 'and they are stable from then on');
  assert.equal(again(deep), deep);
  // Lone braces in math and text that the pattern reads as a pair are found already, and left as written.
  for (const t of ['{figure a.png | alt:"x" | caption:"$a{$ and $b}$"}', '{figure a.png | alt:"x" | caption:"$a{$ b} c"}']) {
    assert.equal(again(t), t);
  }
});

test('the preview shows a literal brace as a brace, not its escape', () => {
  const html = figure.toPreview({ src: '/a.png', alt: 'x', caption: 'The set \\{a, b\\} and {c' });
  assert.equal(html, '<figure><img src="/a.png" alt="x"><figcaption>The set {a, b} and {c</figcaption></figure>');
});

test('a figure comes back as it was typed: spacing, quotes, escapes, and a bare web address (Randal, 2 Jan 2027)', () => {
  const re = new RegExp(figure.pattern.source, 'm');
  const again = t => figure.toBlock(figure.fromBlock(t.match(re)));
  for (const t of [
    '{figure js:wave|label:fig:tight|alt:"Odd"|amplitude:1e-3   |  frequency:+2|data-id:7 | bars:12}',
    '{figure https://example.org/a.png | alt:x}',
    '{figure asset:a.png|alt:x}',
    '{figure  "/a b.png"  |  alt: "Space after the colon"  | align:"left" | width: half }',
    '{figure /a.png | alt:"" | caption:bare: with a colon | wrap:no}',
    '{figure /a.png | alt:"An \\escape nobody needs" || credit:Ann | }',
    '{figure /a.png | alt:"one" | alt:"two" | wrap:"yes"}',
    '{figure /a.png\t|\talt:x}'
  ]) {
    assert.ok(re.test(t), t);
    assert.equal(again(t), t);
    assert.equal(again(again(t)), t, 'a second pass changes nothing: ' + t);
  }
});

test('changing one option of an oddly spaced figure leaves the rest as typed', () => {
  const t = 'https://example.org/a.png|alt:x  |  data-id:7|width: half | caption:"C" ';
  const edit = change => { const d = parse(t); change(d); return build(d); };
  assert.equal(edit(d => { d.alt = 'A new one'; }), '{figure https://example.org/a.png|alt:A new one  |  data-id:7|width: half | caption:"C" }');
  assert.equal(edit(d => { d.width = 'third'; }), '{figure https://example.org/a.png|alt:x  |  data-id:7|width:third | caption:"C" }');
  assert.equal(edit(d => { delete d.alt; }), '{figure https://example.org/a.png|  data-id:7|width: half | caption:"C" }');
  assert.equal(edit(d => { d.caption = ''; }), '{figure https://example.org/a.png|alt:x  |  data-id:7|width: half }');
  assert.equal(edit(d => { d.credit = 'Ann'; }), '{figure https://example.org/a.png|alt:x  |  data-id:7|width: half | caption:"C" | credit:"Ann" }');
  assert.equal(edit(d => { d.extra = 'data-id:8'; }), '{figure https://example.org/a.png|alt:x  |  data-id:8|width: half | caption:"C" }');
  assert.equal(edit(d => { d.extra = ''; }), '{figure https://example.org/a.png|alt:x  |width: half | caption:"C" }');
  assert.equal(edit(d => { d.src = '/b.png'; }), '{figure /b.png|alt:x  |  data-id:7|width: half | caption:"C" }');
  // A form that doesn't pass the hidden field back still writes a correct figure, as before.
  assert.equal(edit(d => { delete d.written; }), '{figure "https://example.org/a.png" | alt:x | data-id:7 | width:half | caption:"C"}');
});

test('a quote never closed doesn\'t swallow a change made in the form', () => {
  const body = '/a.png | data-id:7 | alt:"never closed';
  assert.equal(build(parse(body)), `{figure ${body}}`, 'left alone, it stays as typed');
  const d = parse(body);
  d.credit = 'Ann';
  const back = parse(build(d).slice(8, -1));
  assert.equal(back.credit, 'Ann');
  assert.equal(back.alt, d.alt);
});
