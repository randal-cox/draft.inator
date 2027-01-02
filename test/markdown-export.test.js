// An article as ordinary Markdown (markdown-export.js): what each tag becomes, what the list of losses says, and what
// must never be in the file. Every example is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { cleanMarkdown } from '../src/editor/markdown-export.js';
import { compileHTML } from '../vendor/citation-inator/citation-compiler.mjs';

const at = p => new URL(`../${p}`, import.meta.url);
const cache = JSON.parse(readFileSync(at('examples/sample-site/citations.json'), 'utf8'));
const citations = { compileHTML, cache };
const clean = (text, options = {}) => cleanMarkdown(text, options);
const md = (text, options) => clean(text, options).markdown;
const kinds = r => Object.fromEntries(r.lost.map(l => [l.kind, l.count]));
const CONDITIONS = { conditions: [{ id: 'audience', label: 'Reader', values: ['public', 'editor', 'reviewer'] }] };

test('ordinary Markdown goes through untouched, with nothing to list', () => {
  const t = '# One\n\nWords *here* and **there**, `code`, [a link](https://example.org).\n\n- a\n- b\n\n\n\n> quote  \n> more\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n---\n\n[^1]: note\n\nText.[^1]\n';
  assert.deepEqual(clean(t), { markdown: t, lost: [], problems: [] });
  assert.deepEqual(clean(''), { markdown: '', lost: [], problems: [] });
});

test('front matter is left out, and its fields are named', () => {
  const r = clean('---\ntitle: A made-up title\nsecret_id: 12\n---\n\n# One\n');
  assert.equal(r.markdown, '# One\n');
  assert.deepEqual(r.lost, [{ kind: 'front-matter', how: 'left-out', what: 'The page’s details were left out (2 fields)', count: 2, where: ['title', 'secret_id'] }]);
  // A rule left at the top isn't taken for front matter the next time.
  const top = md('{break page}\n\n---\n\na: b\n\n---\n\nText\n');
  assert.equal(md(top), top);
});

test('the article’s own settings in its front matter choose the words and places', () => {
  const t = '---\ndocument:\n  words:\n    fig: Plate\n  placement:\n    figures: end\n---\nSee {ref fig:a}.\n\n{figure https://example.org/a.png | alt:"A" | caption:"First" | label:fig:a}\n\nLast words.\n';
  const out = md(t);
  assert.match(out, /^See Plate 1\./);
  assert.match(out, /Last words\.[\s\S]*!\[A\]\(https:\/\/example\.org\/a\.png\)\n\n\*\*Plate 1\.\*\* First/);
  assert.equal(md(out), out);
});

test('citations become the words readers see, with the list of works', () => {
  const r = clean('Masks matter {cite bell-1992-ritual | prefix:see | cue:"Bell 1992" | locator:94 | comment:"PRIVATE"}.\n', { citations });
  assert.match(r.markdown, /^Masks matter \(see Bell,? 1992, (?:p\. )?94\)\.\n\n## .+\n\n1\. Bell, Catherine\. 1992\. \*Ritual Theory, Ritual Practice\*\./);
  assert.doesNotMatch(r.markdown, /\{cite|<a|PRIVATE/);
  assert.equal(kinds(r).citation, 1);
  assert.equal(kinds(r)['reference-list'], 1);
});

test('without a formatter, citations read as their cues and the works as their notes', () => {
  const works = [{ id: 'made-up-1999', title: 'A Made-up Book', note: 'Ames 1999' }];
  const r = clean('One {cite made-up-1999 | cue:"Ames 1999"} and {cite gone-2000 | cue:"Gone 2000"}.\n', { works });
  assert.match(r.markdown, /^One \(Ames 1999\) and \(Gone 2000\)\./);
  assert.match(r.markdown, /1\. Ames 1999\. \*A Made-up Book\*\.\n2\. gone-2000 \(not yet found\)/);
  assert.deepEqual(r.lost.find(l => l.kind === 'citation-unresolved').where, ['gone-2000']);
});

test('a formatter that fails is said, and the cues are used', () => {
  const r = clean('One {cite a | cue:"Ames 1999"}.\n', { citations: { compileHTML() { throw new Error('no cache'); }, cache: {} } });
  assert.match(r.markdown, /^One \(Ames 1999\)\./);
  assert.match(r.lost[0].what, /couldn’t be formatted \(no cache\)/);
});

test('the list of works stands where {cite endnote} puts it, once', () => {
  const out = md('A {cite bell-1992-ritual | cue:"Bell 1992"}.\n\n{cite endnote}\n\nAfter the list.\n', { citations });
  assert.match(out, /1\. Bell, Catherine[^\n]*\n\nAfter the list\.\n$/);
  assert.equal(out.match(/Ritual Practice/g).length, 1);
});

test('figures become pictures with the caption as text', () => {
  const r = clean('Before.\n{figure https://example.org/a.png | alt:"A [red] mask" | caption:"A mask, $n = 2$, *not* italic" | credit:"Ames" | licence:"CC0" | source:"PRIVATE-SOURCE" | align:left | width:40% | comment:"PRIVATE" | label:fig:mask | odd:1}\nAfter {ref fig:mask}.\n');
  assert.equal(r.markdown, 'Before.\n\n![A \\[red\\] mask](https://example.org/a.png)\n\n**Figure 1.** A mask, $n = 2$, \\*not\\* italic (Ames, CC0)\n\nAfter Figure 1.\n');
  const k = kinds(r);
  for (const [kind, n] of Object.entries({ figure: 1, 'figure-look': 1, 'figure-source': 1, label: 1, 'private-note': 1, setting: 1, reference: 1 })) assert.equal(k[kind], n, kind);
  assert.doesNotMatch(JSON.stringify(r), /PRIVATE/);
});

test('a picture others can’t reach is described instead, and one on this site is listed', () => {
  const r = clean('{figure asset:abc | alt:"Kept here" | label:fig:a}\n\n{figure js:wave | alt:"A wave" | amount:2 | label:fig:b}\n\n{figure /uploads/c.png | alt:"C"}\n');
  assert.match(r.markdown, /\*Picture: Kept here\*\n\n\*\*Figure 1\.\*\*\n\n\*Picture: A wave\*\n\n\*\*Figure 2\.\*\*\n\n!\[C\]\(\/uploads\/c\.png\)/);
  assert.deepEqual(r.lost.filter(l => l.how === 'check').map(l => [l.kind, l.where]), [['figure-missing', ['asset:abc']], ['figure-live', ['js:wave']], ['image-address', ['/uploads/c.png']]]);
  assert.match(md('{figure asset:abc | alt:"K"}\n', { images: { resolve: s => `https://example.org/${s.slice(6)}.png` } }), /!\[K\]\(https:\/\/example\.org\/abc\.png\)/);
});

test('tables keep their title, their caption, and their bars', () => {
  const r = clean('{table title:"Counts" | caption:"Made up." | label:tab:c | style:compact}\n| a | b |\n| - | - |\n| {cite x | cue:"A | B"} | 2{break line}3 |\n{/table}\n\nSee {ref tab:c}.\n');
  assert.match(r.markdown, /^\*\*Table 1\.\*\* Counts\n\n\| a \| b \|\n\| - \| - \|\n\| \(A \\\| B\) \| 2<br>3 \|\n\nMade up\.\n\nSee Table 1\./);
  assert.equal(kinds(r).table, 1);
  assert.equal(kinds(r)['table-look'], 1);
});

test('equations keep their math, with the number said', () => {
  const r = clean('$$ a = b $$ {#eq:one}\n\nBy {ref eq:one}, $x$.\n\n$$ c $$\n');
  assert.equal(r.markdown, '$$ a = b $$ (1)\n\nBy Eq. 1, $x$.\n\n$$ c $$\n');
  assert.equal(kinds(r)['equation-number'], 1);
  assert.equal(md(r.markdown), r.markdown);
});

test('a cross-reference to nothing is kept and listed', () => {
  const r = clean('See {ref fig:gone}.\n');
  assert.equal(r.markdown, 'See {ref fig:gone}.\n');
  assert.deepEqual(r.lost.map(l => [l.kind, l.where]), [['missing-reference', ['{ref fig:gone}']]]);
});

test('boxes, alignment, breaks, columns, headers, and footers become plain text or go', () => {
  const r = clean('{header left}\nRUNNING HEAD\n{header end}\n\n{box note | title:"Mind *this*"}\nIn the box.\n{box end}\n\n{box}\nA second.\n{box end}\n\n{align center}\nMiddle.\n{align end}\n\n{break page}\n\nNext.\n\n{break section | columns:2}\n\nIn columns.\n\n{break column}\n\nMore.\n\n{break wrap}\n\nEnd.\n');
  assert.equal(r.markdown, '**Mind \\*this\\***\n\nIn the box.\n\nA second.\n\nMiddle.\n\nNext.\n\nIn columns.\n\nMore.\n\nEnd.\n');
  const k = kinds(r);
  for (const [kind, n] of Object.entries({ box: 2, align: 1, 'page-break': 1, 'section-break': 1, columns: 1, 'column-break': 1, 'wrap-break': 1, 'header-footer': 1 })) assert.equal(k[kind], n, kind);
  assert.equal(r.lost.find(l => l.kind === 'box').what, '2 boxes became ordinary paragraphs');
});

test('set spaces and line breaks become Markdown’s own', () => {
  const r = clean('A{space 3}b and p.{space nobreak}9.\nOne{break line 2}\ntwo{break line}three\n\n{break line 3}\n\n# A{break line}B\n\nx{break line}- y\n');
  assert.equal(r.markdown, 'A b and p.\u00a09.\nOne\\\ntwo\\\nthree\n\n# A<br>B\n\nx<br>- y\n');
  assert.equal(kinds(r).space, 2);
  assert.equal(kinds(r)['line-break-html'], 2);
});

test('underline goes, and raised and lowered words stay in Pandoc’s form', () => {
  const r = clean('An ++underlined words++ stretch, x^2^, H~2~O, C++ and ~~struck~~.\n');
  assert.equal(r.markdown, 'An underlined words stretch, x^2^, H~2~O, C++ and ~~struck~~.\n');
  assert.deepEqual(kinds(r), { underline: 1, script: 2 });
});

test('footnotes keep the common form, and a note nothing points to goes', () => {
  const r = clean('Text.[^a] More.[^b]\n\n[^a]: First, {ref eq:x}.\n[^b]: Second.\n\n    Its second paragraph.\n[^c]: PRIVATE, never pointed to.\n\n$$ x $$ {#eq:x}\n');
  assert.match(r.markdown, /^Text\.\[\^a\] More\.\[\^b\]\n\n\[\^a\]: First, Eq\. 1\.\n\[\^b\]: Second\.\n\n {4}Its second paragraph\.\n/);
  assert.doesNotMatch(r.markdown, /PRIVATE/);
  assert.equal(kinds(r)['unused-note'], 1);
});

test('tag-like text in code and math is left alone', () => {
  const t = 'Write `{box note}` or `{cite x}`, and `<!-- this -->`.\n\n```\n{box note}\n{cite x | comment:"shown, as code"}\n{figure a.png | label:fig:a}\n++u++ [^9]\n{box end}\n```\n\n$\\frac{a}{b}$ and \\{box}.\n';
  assert.deepEqual(clean(t), { markdown: t, lost: [], problems: [] });
});

test('comments and their store are never in the result', () => {
  const r = clean('Say {comment id:a1}this{comment end | id:a1} now.\n\n{comment threads}\n{ "a1": { "messages": [ { "by": "Pat Made-up", "at": "2026-12-24T10:02:00Z", "text": "PRIVATE thought" } ] } }\n{comment end}\n');
  assert.equal(r.markdown, 'Say this now.\n');
  assert.equal(kinds(r).comment, 1);
  assert.doesNotMatch(JSON.stringify(r), /PRIVATE|Pat Made-up/);
});

test('private notes in any tag never leave, in the file or in the list', () => {
  const tags = ['{unknown x | comment:"PRIVATE"}', '{unknown comment:PRIVATE}', '{ref nope:x | comment:"PRIVATE"}', '{break odd | comment:"PRIVATE"}', '{cite a | cue:"b" | comment:"PRIVATE"}',
    '{cite a | cue:"b | comment:"PRIVATE"}', '{unknown x | comment:"PRIVATE', '{unknown "a | comment:PRIVATE}', '{space 2 | comment:"PRIVATE"}', '{break line | comment:"PRIVATE"}',
    '{box | comment:"PRIVATE"}\nx\n{box end}', '{align left | comment:"PRIVATE"}\nx\n{align end}', '{break page | comment:"PRIVATE"}', '{figure a.png | comment:"PRIVATE"}', '{table title:"T" | comment:"PRIVATE"}\n| a |\n| - |\n| b |\n{/table}',
    '{box | comment:"PRIVATE"}\nnever closed', '{cite nocite a | comment:"PRIVATE"}', '{cite endnote | comment:"PRIVATE"}', '{unknown x | comment: "PRIVATE } PRIVATE"}'];
  for (const tag of tags) for (const o of [{}, { citations }]) for (const t of [`${tag}\n`, `Before.\n\n${tag}\n\nAfter.\n`, `Words ${tag} words.\n`]) {
    const r = clean(t, o);
    assert.doesNotMatch(JSON.stringify(r), /PRIVATE/, t);
    if (t.includes('After.')) assert.match(r.markdown, /Before\.[\s\S]*After\./, t);
    assert.ok(r.lost.some(l => /private/.test(l.kind)) || /^\{cite/.test(tag), t);
  }
});

const PASSAGES = 'All read this.\n\n{access case: audience:editor}\nEDITORS ONLY.[^e]\n{access case: audience:reviewer}\nREVIEWERS ONLY.\n{access otherwise}\nEveryone else.\n{access end}\n\n[^e]: EDITORS NOTE.\n';
test('a passage for other readers, and a note only it points to, are never in the result', () => {
  const r = clean(PASSAGES, { conditions: CONDITIONS, access: { audience: 'public' } });
  assert.equal(r.markdown, 'All read this.\n\nEveryone else.\n');
  assert.doesNotMatch(JSON.stringify(r), /ONLY|EDITORS/);
  assert.equal(kinds(r).access, 1);
  const e = clean(PASSAGES, { conditions: CONDITIONS, access: { audience: 'editor' } }).markdown;
  assert.match(e, /EDITORS ONLY\.\[\^e\][\s\S]*\[\^e\]: EDITORS NOTE/);
  assert.doesNotMatch(e, /REVIEWERS|Everyone else/);
});

test('a passage with a mistake is left out, and said', () => {
  for (const o of [{}, { conditions: CONDITIONS, access: {} }]) {
    const r = clean('Start.\n\n{access audience:nobody}\nSECRET words.\n{access end}\n\nEnd.\n', o);
    assert.equal(r.markdown, 'Start.\n\nEnd.\n');
    assert.equal(r.lost[0].kind, 'access-problem');
    assert.match(r.lost[0].where[0], /^line 3: /);
    assert.equal(r.problems.length, 1);
    assert.doesNotMatch(JSON.stringify(r), /SECRET/);
  }
});

test('a mistake that leaves a passage’s words unsure stops the export, and says where', () => {
  for (const t of ['A {stray\n{access audience:editor}\nSECRET\n{access end}\n', 'A.\n\nSECRET\n\n{access end}\n']) {
    assert.throws(() => clean(t, { conditions: CONDITIONS, access: { audience: 'public' } }), e => e.name === 'AccessError' && e.problems[0].line > 1 && !/SECRET/.test(e.message));
  }
});

test('a hidden note never closed hides nothing that follows, comments and passages included', () => {
  const r = clean('---\ntitle: T\n---\nA <!-- x {comment id:a1}this{comment end | id:a1}.\n\n{access audience:editor}\nSECRET\n{access end}\n\nMore {ref eq:a}. $$ x $$ {#eq:a}\n\n{comment threads}\n{ "a1": { "messages": [ { "by": "Pat", "at": "2026-12-24T10:02:00Z", "text": "SECRET too" } ] } }\n{comment end}\n', { conditions: CONDITIONS, access: { audience: 'public' } });
  assert.equal(r.markdown, 'A \\<!-- x this.\n\nMore Eq. 1. $$ x $$ (1)\n');
  assert.deepEqual(r.lost[0].where, ['line 4']);
  assert.doesNotMatch(JSON.stringify(r), /SECRET/);
  assert.equal(md(r.markdown), r.markdown);
});

test('hidden HTML notes go', () => {
  const r = clean('One <!-- PRIVATE --> two.\n\n<!-- PRIVATE\n\n{box} -->\n\nThree.\n');
  assert.equal(r.markdown, 'One two.\n\nThree.\n');
  assert.deepEqual(kinds(r), { 'html-comment': 2 });
});

test('an unknown tag is kept as written, and listed', () => {
  const r = clean('A {widget big | color:red} here, and {box} in a line.\n');
  assert.equal(r.markdown, 'A {widget big | color:red} here, and {box} in a line.\n');
  assert.deepEqual(r.lost.map(l => [l.kind, l.how, l.count, l.where]), [['broken-tag', 'check', 1, ['{box}']], ['unknown-tag', 'check', 1, ['{widget big | color:red}']]]);
});

test('words from tags can’t turn into Markdown or tags of their own', () => {
  const out = md('{figure https://example.org/a.png | alt:"a" | caption:"1. not a list \\{box\\} <b> [x](y) a_b _c_"}\n');
  assert.match(out, /\n\n1\\\. not a list &#123;box\} \\<b> \\\[x\\\]\(y\) a_b \\_c\\_\n$/);
  assert.equal(md(out), out);
});

test('Windows line endings are kept, and the text given isn’t changed', () => {
  const t = 'A\r\n\r\n{break page}\r\n\r\nB\r\n';
  assert.equal(md(t), 'A\r\n\r\nB\r\n');
  assert.equal(t.length, 24);
});

test('every demo article: a second export changes nothing, and every loss has words and a count', () => {
  for (const f of readdirSync(at('demo/editor/')).filter(x => x.endsWith('.md'))) for (const c of [citations, undefined]) {
    const r = clean(readFileSync(at(`demo/editor/${f}`), 'utf8'), { citations: c });
    for (const l of r.lost) assert.ok(l.count > 0 && /\w{3}/.test(l.what) && ['check', 'changed', 'left-out', 'kept'].includes(l.how), `${f}: ${l.kind}`);
    const again = clean(r.markdown, { citations: f.includes('cite-quotes') ? undefined : c });
    if (!f.includes('cite-quotes')) assert.equal(again.markdown, r.markdown, f);
    assert.doesNotMatch(r.markdown, /[\ue000\ue001]|\{comment |\{access /, f);
  }
});
