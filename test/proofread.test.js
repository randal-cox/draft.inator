// The Proofread view's mapping (src/editor/proofread.js): prose only, kept pieces put back exactly, and only the prose
// a change covers is written.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { proseBlocks, blockEdits, applyEdits, oneReplacement, shownAs } from '../src/editor/proofread.js';

const root = new URL('..', import.meta.url).pathname;
const SAMPLES = ['demo/editor/sample-article.md', 'demo/editor/sample-equations.md', 'demo/editor/sample-import.md', 'demo/editor/sample.md', 'test/fixtures/figures.md']
  .filter(f => fs.existsSync(root + f)).map(f => [f, fs.readFileSync(root + f, 'utf8')]);

const ARTICLE = `---
title: A test
---
# Masks in *ritual* {#masks}

A mask changes who may speak {cite bell-1992-ritual | note:"Bell 1992" | locator:94}. It's
used in a threshold, see [the site](https://example.org/a_(b)) and $n = 29$ samples[^1].

{figure /uploads/red-mask.png | alt:"A red mask" | caption:"A red mask"}

\`\`\`js
const x = "teh code";
\`\`\`

| Column | Column |
| --- | --- |
| teh | cell |

- It hides a face, and **shows** another.
- It uses \`inline code\` and $p \\ge 0.10$
  over two lines.

> The secure base comes first {ref eq:depth}.

$$ n \\ge \\frac{a}{b} $$ {#eq:depth}

<div class="aside">
teh html
</div>

---

[^1]: A footnote, with a <sup>tag</sup> and H~2~O.
`;

// What the box would hold after the writer changed it: each prose gap through fn, the kept words as they were.
const edited = (block, fn) => { const s = shownAs(block); return { ...s, gaps: s.gaps.map((g, k) => fn(g, k)) }; };
const allEdits = (text, fn) => proseBlocks(text).flatMap(b => blockEdits(b, edited(b, fn)).edits);

test('only prose is shown: code, tables, figures, displayed math, HTML blocks, rules, and front matter are left out', () => {
  const shown = proseBlocks(ARTICLE).map(b => b.prose.map(p => p.text).join('·')).join('\n');
  for (const gone of ['teh code', 'teh | cell', 'red-mask', '\\frac', 'teh html', 'title: A test', '---']) assert.ok(!shown.includes(gone), gone);
  const kinds = proseBlocks(ARTICLE).map(b => b.kind + (b.quote ? '>' : ''));
  assert.deepEqual(kinds, ['heading', 'paragraph', 'item', 'item', 'paragraph>', 'note']);
});

test('structure is kept, as words Grammarly can read or as marks it can\'t', () => {
  const [h, p, , item2, quote, note] = proseBlocks(ARTICLE);
  assert.deepEqual(h.prose.map(x => x.text), ['Masks in ', 'ritual', ''], 'the {#masks} attribute and the # are outside the block');
  assert.deepEqual(p.kept.map(k => k.show), ['(citation)', '', '', '(math)', '']);
  assert.deepEqual(p.kept.map(k => k.what), ['citation', 'link', 'link', 'math', 'footnote']);
  assert.equal(p.prose.map(x => x.text).join('|'), 'A mask changes who may speak |. It\'s used in a threshold, see |the site| and | samples|.',
    'the line break shows as a space; the link\'s words stay prose');
  assert.deepEqual(item2.kept.map(k => k.show), ['inline code', '(math)']);
  assert.ok(item2.prose.at(-1).text === ' over two lines.', 'an item\'s next line joins it');
  assert.deepEqual(quote.kept.map(k => k.what), ['ref']);
  assert.deepEqual(note.kept.map(k => k.what), ['html', 'html', 'emphasis', 'emphasis']);
});

test('the editor\'s chip words are used when given', () => {
  const t = 'As shown {cite bell-1992-ritual | note:"Bell 1992"} in {ref fig:a}.';
  const b = proseBlocks(t, { chips: [{ from: 9, to: 51, kind: 'citation', text: '(Bell 1992)' }, { from: 55, to: 66, kind: 'ref', text: 'Figure 1' }] })[0];
  assert.deepEqual(b.kept.map(k => k.show), ['(Bell 1992)', 'Figure 1']);
  assert.equal(b.kept[0].source, t.slice(9, 51));
});

test('every block maps back exactly: prose and kept pieces tile it, and nothing changed writes nothing', () => {
  for (const [name, text] of [['article', ARTICLE], ...SAMPLES]) {
    const blocks = proseBlocks(text);
    assert.ok(blocks.length, name);
    for (const b of blocks) {
      let at = b.start;
      b.prose.forEach((p, k) => {
        assert.equal(p.from, at, `${name}: prose starts where the last piece ended`);
        assert.equal(p.map.length, p.text.length + 1);
        assert.equal(p.map[0], p.from); assert.equal(p.map.at(-1), p.to);
        for (let i = 0; i < p.text.length; i++) {
          assert.ok(p.map[i + 1] > p.map[i], 'the map moves forward');
          if (p.text[i] !== ' ' || text[p.map[i]] === ' ') assert.equal(text[p.map[i]], p.text[i], `${name}: shown as written`);
        }
        const kp = b.kept[k];
        if (kp) { assert.equal(kp.from, p.to); assert.equal(text.slice(kp.from, kp.to), kp.source); at = kp.to; }
        else assert.equal(p.to, b.end);
      });
      assert.deepEqual(blockEdits(b, shownAs(b)), { edits: [] }, `${name}: no change, no edits`);
    }
    assert.equal(applyEdits(text, allEdits(text, g => g)), text, `${name}: byte for byte`);
  }
});

test('a change to prose edits only the characters it covers', () => {
  const text = 'Teh mask changes who may speak {cite bell | note:"Bell 1992"}, and it\nchange the wearer.\n';
  const out = applyEdits(text, allEdits(text, g => g.replace('Teh', 'The').replace('it change', 'it changes')));
  assert.equal(out, 'The mask changes who may speak {cite bell | note:"Bell 1992"}, and it\nchanges the wearer.\n', 'the line break stays');
  const two = applyEdits(text, allEdits(text, g => g.replace('who may', 'who can')));
  assert.equal(two, text.replace('who may', 'who can'));
});

test('several changes in one paragraph are separate edits; the rest is untouched', () => {
  const text = 'One teh two\nthree teh four, five teh six.';
  const edits = allEdits(text, g => g.replaceAll('teh', 'the'));
  assert.equal(edits.length, 3);
  assert.ok(edits.every(e => e.end - e.start === 3));
  assert.equal(applyEdits(text, edits), text.replaceAll('teh', 'the'));
  const one = oneReplacement(text, edits);
  assert.equal(text.slice(0, one.start) + one.text + text.slice(one.end), applyEdits(text, edits), 'one replacement, one undo step');
  assert.equal(oneReplacement(text, []), null);
});

test('words typed beside a kept piece go beside it in the source', () => {
  const text = 'See {cite a | note:"A"}.';
  const out = applyEdits(text, allEdits(text, (g, k) => (k === 1 ? ' for more' + g : g)));
  assert.equal(out, 'See {cite a | note:"A"} for more.');
  const between = 'A {ref eq:a}{ref eq:b} b.';
  const b = proseBlocks(between)[0];
  assert.equal(b.prose[1].text, '');
  assert.equal(applyEdits(between, blockEdits(b, edited(b, (g, k) => (k === 1 ? ' and ' : g))).edits), 'A {ref eq:a} and {ref eq:b} b.');
});

test('the browser\'s non-breaking spaces and invisible characters are not changes', () => {
  const text = 'It cost money, at the end ';
  const b = proseBlocks(text)[0];
  assert.deepEqual(blockEdits(b, edited(b, g => g.replace(/ /g, '\u00a0') + '\u200b')).edits, []);
});

test('a disturbed kept piece refuses the block: removed, added, moved, or changed', () => {
  const b = proseBlocks('See {cite a | note:"A"} and {ref eq:x}.')[0];
  const s = shownAs(b);
  assert.match(blockEdits(b, { gaps: ['See ', ' and .'], kept: [s.kept[0]] }).damaged, /removed/);
  assert.match(blockEdits(b, { gaps: [...s.gaps, ''], kept: [...s.kept, s.kept[0]] }).damaged, /copied or added/);
  assert.match(blockEdits(b, { gaps: s.gaps, kept: [s.kept[1], s.kept[0]] }).damaged, /out of order/);
  assert.match(blockEdits(b, { gaps: s.gaps, kept: [{ i: 0, text: '(Bell)' }, s.kept[1]] }).damaged, /changed/);
});

test('fuzz: random edits to prose never touch a kept piece, and each lands where it was made', () => {
  let seed = 7;
  const rand = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  for (const [name, text] of [['article', ARTICLE], ...SAMPLES]) {
    for (let round = 0; round < 40; round++) {
      const blocks = proseBlocks(text);
      const edits = blocks.flatMap(b => blockEdits(b, edited(b, g => {
        if (!g || rand(3)) return g;
        const at = rand(g.length + 1), len = rand(Math.min(6, g.length - at) + 1);
        return g.slice(0, at) + ['', 'X', ' word ', 'é'][rand(4)] + g.slice(at + len);
      })).edits);
      const out = applyEdits(text, edits);
      // Every kept piece is still there, in order, and so is everything outside the blocks.
      let from = 0;
      for (const b of blocks) for (const k of b.kept) { const i = out.indexOf(k.source, from); assert.ok(i >= 0, `${name}: ${k.source}`); from = i + k.source.length; }
      for (const e of edits) for (const b of blocks) for (const k of b.kept) assert.ok(e.end <= k.from || e.start >= k.to, `${name}: an edit inside a kept piece`);
      assert.ok(edits.every(e => blocks.some(b => e.start >= b.start && e.end <= b.end)), `${name}: an edit outside the prose`);
    }
  }
});

test('access passages: the wording of one copy is prose in its sentence; markers and other wordings are kept (#195)', async () => {
  const { resolveAccess } = await import('../src/editor/access.js');
  const { accessForProofread } = await import('../src/editor/proofread.js');
  const HOST = { conditions: [{ id: 'audience', default: 'public', values: [{ id: 'public' }, { id: 'reviewer' }, { id: 'author' }] }] };
  const text = 'The {access audience:reviewer:"recent study" | otherwise:"our \\"recent\\" study"} found an effect.\n\n'
    + '{access audience:reviewer}\n{access otherwise}\nA. Author and B. Author\n\nExample Universty\n{access end}\n';
  const view = ctx => proseBlocks(text, { access: accessForProofread(resolveAccess(text, ctx, HOST)) });
  // The author's copy: the otherwise wording and both byline paragraphs, each its own block.
  const pub = view({ audience: 'author' });
  assert.deepEqual(pub.map(b => b.prose.map(p => p.text).join('')), ['The our recent study found an effect.', 'A. Author and B. Author', 'Example Universty']);
  // The reviewer's copy: the reviewer wording; the byline is absent.
  const rev = view({ audience: 'reviewer' });
  assert.deepEqual(rev.map(b => b.prose.map(p => p.text).join('')), ['The recent study found an effect.']);
  // A change in the wording is written in place, quoted; the markers and the other wording keep their bytes; one step.
  const edit = (blocks, fn) => blocks.flatMap(b => blockEdits(b, { ...shownAs(b), gaps: shownAs(b).gaps.map(fn) }).edits);
  const r1 = applyEdits(text, edit(rev, g => g.replace('recent study', 'recent "large" study')));
  assert.equal(r1, text.replace('reviewer:"recent study"', 'reviewer:"recent \\"large\\" study"'));
  assert.equal(resolveAccess(r1, { audience: 'reviewer' }, HOST).text.split('\n')[0], 'The recent "large" study found an effect.');
  const r2 = applyEdits(text, edit(pub, g => g.replace('Universty', 'University')));
  assert.equal(r2, text.replace('Universty', 'University'));
  assert.ok(oneReplacement(text, edit(pub, g => g.replace('Universty', 'University').replace('effect', 'affect'))));
  // Nothing changed writes nothing; without the access option the passage is one kept piece, as before.
  assert.deepEqual(edit(rev, g => g), []);
  assert.equal(proseBlocks(text)[0].prose.map(p => p.text).join('|'), 'The | found an effect.');
});

test('access passages in the natural form: the wording is prose; a quote mark is written as typed, a brace escaped (Randal, 30 Dec 2026)', async () => {
  const { resolveAccess } = await import('../src/editor/access.js');
  const { accessForProofread } = await import('../src/editor/proofread.js');
  const HOST = { conditions: [{ id: 'audience', default: 'public', values: [{ id: 'public' }, { id: 'reviewer' }] }] };
  const text = 'The {access audience:reviewer}recent study{access otherwise}our study{access end} found an effect.\n';
  const rev = proseBlocks(text, { access: accessForProofread(resolveAccess(text, { audience: 'reviewer' }, HOST)) });
  assert.deepEqual(rev.map(b => b.prose.map(p => p.text).join('')), ['The recent study found an effect.']);
  const edit = (blocks, fn) => blocks.flatMap(b => blockEdits(b, { ...shownAs(b), gaps: shownAs(b).gaps.map(fn) }).edits);
  const r = applyEdits(text, edit(rev, g => g.replace('recent study', 'recent "large" {x} study')));
  assert.equal(r, text.replace('recent study', 'recent "large" \\{x\\} study'));
  assert.deepEqual(resolveAccess(r, { audience: 'reviewer' }, HOST).problems, []);
});
