// Tidy view's footnote chips (findFootnotes and footnoteChips, src/editor/markdown-extras.js): which [^label]s are
// chips, and the number each shows, the same as the preview's. Showing chips changes no byte of the text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Marked } from '../demo/vendor/marked/marked.esm.js';
import { markdownExtras, findFootnotes, footnoteChips } from '../src/editor/markdown-extras.js';
import { moveChip, inlineTarget } from '../src/editor/chip-move.js';

const md = () => { const m = new Marked({ gfm: true }); m.use(markdownExtras(m)); return s => m.parse(s); };
const at = (text, s, from = 0) => text.indexOf(s, from);

test('references and definitions: the number the reader sees, in order of first use', () => {
  const t = 'Water[^b] and salt[^a], water again[^b].\n\n[^a]: Salt is *kept*.\n[^b]: Water.\n    More water.\n';
  const { refs, defs } = findFootnotes(t);
  assert.deepEqual(refs.map(r => [t.slice(r.start, r.end), r.n]), [['[^b]', 1], ['[^a]', 2], ['[^b]', 1]]);
  assert.deepEqual(defs.map(d => [t.slice(d.start, d.end), d.n, d.uses]), [['[^a]:', 2, 1], ['[^b]:', 1, 2]]);
  assert.equal(defs[1].note, 'Water.\nMore water.');
  const chips = footnoteChips(t);
  assert.deepEqual(chips.map(c => [c.kind, c.text]), [['footnote', '1'], ['footnote', '2'], ['footnote', '1'], ['footnote-def', '2'], ['footnote-def', '1']]);
  assert.match(chips[1].title, /^Footnote 2: “Salt is kept\.”\. Click/, 'a hint of the note, its marks taken out');
  assert.equal(chips[3].fixed, true, "a definition's marker can't be dragged away from its note");
  assert.ok(!chips[0].fixed);
});

test('the numbers match what the preview draws, notes that refer to notes included', () => {
  const t = 'One[^z] two[^y].\n\n[^y]: Why, see[^x].\n[^z]: Zed.\n[^x]: Ex.\n[^w]: Never used.\n';
  const html = md()(t);
  const drawn = [...html.matchAll(/<a class="footnote-ref" href="#fn:([^"]+)">(\d+)<\/a>/g)].map(m => [m[1], +m[2]]);
  const { refs, defs } = findFootnotes(t);
  assert.deepEqual(refs.map(r => [r.label, r.n]), drawn);
  assert.deepEqual(defs.map(d => [d.label, d.n]), [['y', 2], ['z', 1], ['x', 3], ['w', null]]);
  assert.equal(footnoteChips(t).find(c => c.label === 'w').text, 'not used');
});

test('code, fences, escapes, link addresses, and autolinks are left alone; a label with no note too', () => {
  const t = [
    'Real[^1]. `code [^1]` and ``two `[^1]` ticks``. \\[^1] escaped. [a link](http://x.org/[^1]) and <http://x.org/[^1]>.',
    'Bare http://x.org/a[^1]b too. Nothing[^none] here. [In the link text[^1]](http://x.org/) is drawn as a footnote.',
    '```', '[^1] in a fence', '[^1]: not a definition', '```', '',
    '[^1]: The note.'
  ].join('\n');
  const { refs, defs } = findFootnotes(t);
  assert.deepEqual(refs.map(r => r.start), [at(t, '[^1]'), at(t, '[^1]', at(t, 'link text'))]);
  assert.equal(defs.length, 1);
  assert.equal(defs[0].start, t.lastIndexOf('[^1]:'));
  // The preview agrees: two footnote marks, and the rest as written.
  assert.equal((md()(t).match(/class="footnote-ref"/g) || []).length, 2);
});

test('a definition counts only at the start of a line (up to three spaces); only the first of a label', () => {
  const t = 'A[^n].\n\n   [^n]: First.\n[^n]: Second.\n    [^n]: Indented code, not a note.\n';
  const { defs } = findFootnotes(t);
  assert.deepEqual(defs.map(d => [d.start, d.first]), [[at(t, '[^n]:'), true], [at(t, '[^n]: Second'), false]]);
  const chips = footnoteChips(t);
  assert.equal(chips.find(c => c.from === at(t, '[^n]: Second')).text, 'repeat');
});

test('showing chips changes nothing: each chip is exactly its marker, and the text is untouched', () => {
  const t = 'A[^1] b[^long-label].\n\n[^1]: One.\n[^long-label]: Two.\n';
  const copy = String(t);
  const chips = footnoteChips(t);
  assert.equal(t, copy);
  assert.deepEqual(chips.map(c => t.slice(c.from, c.to)), ['[^1]', '[^long-label]', '[^1]:', '[^long-label]:']);
  assert.deepEqual(footnoteChips(t), chips, 'a second pass finds the same');
  assert.deepEqual(footnoteChips(''), []);
  assert.deepEqual(footnoteChips('No notes here.'), []);
});

test("a footnote's chip moves like a citation's, byte for byte, hugging the word before it", () => {
  const t = 'The bell tolls.[^1] Nobody answers it.\n\n[^1]: A note.\n';
  const c = { from: at(t, '[^1]'), to: at(t, '[^1]') + 4, kind: 'footnote' };
  const target = inlineTarget(t, at(t, 'answers') - 1, { chips: [c], chip: c });
  const r = moveChip(t, c, target, { chips: [c] });
  assert.equal(r.text, 'The bell tolls. Nobody[^1] answers it.\n\n[^1]: A note.\n');
  assert.equal(r.text.slice(r.from, r.to), '[^1]');
  assert.equal(r.changes.length, 1);
});
