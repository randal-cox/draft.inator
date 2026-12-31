// Links as chips (src/editor/links.js): where a link's parts are by CommonMark's rules, checked against marked; the two
// chips Tidy view draws for each; and the Link dialog's writing, which changes only the address or title that changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Marked } from '../demo/vendor/marked/marked.esm.js';
import { findLinks, linkAt, linkChips, isAddress, writeAddress, writeLinkEnd } from '../src/editor/links.js';
import { explainLink } from '../src/editor/explain.js';
import { proseBlocks } from '../src/editor/proofread.js';
import { contextMenuItems } from '../src/editor/context-menu.js';
import { findMath } from '../src/editor/crossref.js';
import { findTables } from '../src/editor/tables.js';

const LAB = '[the lab site](https://example.org/lovelace-lab/masks)';
const found = (t, o) => findLinks(t, o).map(l => [t.slice(l.words.start, l.words.end), l.address, l.title]);
const none = (t, o) => assert.deepEqual(found(t, o), [], t);

test('a link: its words, its address, and its title', () => {
  assert.deepEqual(found(`See ${LAB}.`), [['the lab site', 'https://example.org/lovelace-lab/masks', '']]);
  for (const [t, title] of [['[a](b "c")', 'c'], ["[a](b 'c')", 'c'], ['[a](b (c))', 'c'], ['[a]( b  "say \\"hi\\"" )', 'say "hi"'], ['[a](b "")', '']]) assert.deepEqual(found(t), [['a', 'b', title]], t);
  const t = `x ${LAB} y`, [l] = findLinks(t);
  assert.equal(t.slice(l.start, l.end), LAB);
  assert.equal(t.slice(l.open.start, l.open.end) + t.slice(l.words.start, l.words.end) + t.slice(l.close.start, l.close.end), LAB);
});

test('parentheses, escapes, and angle brackets in an address', () => {
  assert.deepEqual(found('[a](https://example.org/Mask_(theater)) b)'), [['a', 'https://example.org/Mask_(theater)', '']]);
  assert.deepEqual(found('[a](https://example.org/x\\)y)'), [['a', 'https://example.org/x)y', '']]);
  assert.deepEqual(found('[a](<https://example.org/a b(c>)'), [['a', 'https://example.org/a b(c', '']]);
  assert.deepEqual(found('[a \\] b](c)'), [['a \\] b', 'c', '']]);
  none('\\[a](b)'); none('[a\\](b)'); none('[a](b c)'); none('[a](b(c)'); none('[a](<b)'); none('[a](b "c)');
});

test('left as text: references, bare addresses, images, unfinished links, and an address over a line end', () => {
  for (const t of ['[a][b]', '[b]', '[b]: https://example.org', 'https://example.org/x', '<https://example.org/x>', '![a](b.png)', '[a]()', '[a](https://)', '[a](mailto:)',
    '[a](http', '[a](https://example.org', '[a] (b)', '[^1](b)', '[a](\nb)']) none(t);
  assert.equal(isAddress('#light'), true); assert.equal(isAddress('/about'), true); assert.equal(isAddress(' '), false);
});

test('inside code, math, tables, HTML, and other markers a link is left alone', () => {
  for (const t of ['`[a](b)`', '```\n[a](b)\n```', '~~~\n[a](b)', '<!-- [a](b) -->', '<a title="[a](b)">', '{cite x | note:"[a](b)"}', '{box | title:"[a](b)"}', '{access audience:reviewer:"[a](b)"}']) none(t);
  const math = '$[a](b)$ and [c](d)', table = '| x |\n|---|\n| [a](b) |\n\n[c](d)';
  assert.deepEqual(found(math, { skip: findMath(math) }), [['c', 'd', '']]);
  assert.deepEqual(found(table, { skip: findTables(table) }), [['c', 'd', '']]);
  const half = '[a](b$x) and y$';   // math that starts in the address
  none(half, { skip: findMath(half) });
});

test('words may hold a citation, an image, code, or brackets; a link holds no other link', () => {
  assert.deepEqual(found('[see {cite x | cue:"a](b)"} now](c)'), [['see {cite x | cue:"a](b)"} now', 'c', '']]);
  assert.deepEqual(found('[![alt](i.png)](c)'), [['![alt](i.png)', 'c', '']]);
  assert.deepEqual(found('[a `]` b](c)'), [['a `]` b', 'c', '']]);
  assert.deepEqual(found('[a [b] c](d)'), [['a [b] c', 'd', '']]);
  assert.deepEqual(found('[a [b](c) d](e)'), [['b', 'c', '']]);
  assert.deepEqual(found('word[^1] [a[^2]](b)'), [['a[^2]', 'b', '']]);
});

test('words may run over a soft line end, never into another block', () => {
  assert.deepEqual(found('[two\nlines](a)'), [['two\nlines', 'a', '']]);
  for (const t of ['[a\n\nb](c)', '- [a\n- b](c)', '# [a\nb](c)', '[a\n# b](c)', '[a\n{break page}\nb](c)', '[a\n> b](c)']) none(t);
});

test('the same links as marked finds, on the sample and in odd places', () => {
  const marked = new Marked();
  const theirs = t => { const out = []; marked.walkTokens(marked.lexer(t), k => { if (k.type === 'link' && k.raw.startsWith('[') && k.raw.endsWith(')') && isAddress(k.href)) out.push(k.raw); }); return out; };
  const sample = fs.readFileSync(new URL('../demo/editor/sample-links.md', import.meta.url), 'utf8');
  assert.equal(theirs(sample).length, 10);
  for (const t of [sample, '([a](b))', '[a](b)[c](d)', '**[a](b)**', '> [a](b)\n> - [c](d "e")', '1. [a](b)', '# [a](b) c', '[a](b).', 'a\\\\[b](c)', '!\\[a](b)', '[a](b\\\\)', '[*a*](b)', '[]( b )', '[a](#x)'])
    assert.deepEqual(findLinks(t).map(l => l.raw), theirs(t), t);
});

test('a long text of brackets is read quickly', () => {
  const t0 = performance.now();
  findLinks('['.repeat(20000) + '](b)'); findLinks('[a](b) '.repeat(5000)); findLinks('[a]('.repeat(5000));
  assert.ok(performance.now() - t0 < 2000, `${performance.now() - t0} ms`);
});

test('two chips for a link, the words between them text; each names the other', () => {
  const t = `See ${LAB}.`, [a, z] = linkChips(t);
  assert.equal(t.slice(a.from, a.to), '[');
  assert.equal(t.slice(a.to, z.from), 'the lab site');
  assert.equal(t.slice(z.from, z.to), '](https://example.org/lovelace-lab/masks)');
  assert.deepEqual([a.pair, z.pair], [{ from: z.from, to: z.to }, { from: a.from, to: a.to }]);
  assert.ok(a.fixed && z.fixed && a.quiet && !z.quiet);
  assert.match(z.title, /^Link to https:\/\/example\.org\/lovelace-lab\/masks\. Click, or press Enter/);
  assert.equal(z.explain, 'https://example.org/lovelace-lab/masks is where “the lab site” goes.');
  assert.equal(explainLink({ words: '**the** {cite x} list', address: '/a', title: 'T' }), '/a is where “the … list” goes, titled “T”.');
  assert.equal(explainLink({ address: '/a' }), '/a is where this link, which has no words yet, goes.');
});

test('the link the cursor is in: its words, its address, or all of it, not beside it', () => {
  const t = 'a [b](c) d', links = findLinks(t);
  assert.equal(linkAt(links, 2), null); assert.equal(linkAt(links, 8), null);
  for (const [a, z] of [[3, 3], [3, 4], [4, 4], [6, 6], [2, 8]]) assert.ok(linkAt(links, a, z), `${a}–${z}`);
  assert.equal(linkAt(links, 0, 4), null);
});

test('writing: nothing changed gives the same bytes; otherwise only the part that changed', () => {
  const end = (t, next) => { const [l] = findLinks(t); return t.slice(0, l.close.start) + writeLinkEnd(l, next) + t.slice(l.end); };
  const odd = "[a](  <b c>   'd \\' e'  ) f";
  assert.equal(end(odd), odd);
  assert.equal(end(odd, { address: 'b c', title: "d ' e" }), odd);
  assert.equal(end(odd, { address: 'x' }), "[a](  <x>   'd \\' e'  ) f");
  assert.equal(end(odd, { title: "it's" }), "[a](  <b c>   'it\\'s'  ) f");
  assert.equal(end(odd, { title: '' }), '[a](  <b c>  ) f');
  assert.equal(end('[a](b)', { title: 'say "c"' }), '[a](b "say \\"c\\"")');
  assert.equal(end('[a](b?x=1&amp;y=2)', { title: 't' }), '[a](b?x=1&amp;y=2 "t")');
});

test('any address and title typed read back as typed, and a second pass changes nothing', () => {
  const [l] = findLinks('[a](b)');
  for (const address of ['https://example.org/Mask_(theater)', 'https://example.org/a)b', 'a b', 'a\\', 'a\\)b', 'a b\\', '<x>', '<x y>', '#light', 'c:\\new folder\\[x]'])
    for (const title of ['', 'T', 'a "b" c', 'a\\', '\\"', "it's (so)"]) {
      const t = '[a' + writeLinkEnd(l, { address, title }), [r] = findLinks(t);
      assert.ok(r && r.end === t.length, t);
      assert.deepEqual([r.address, r.title], [address, title], t);
      assert.equal('[a' + writeLinkEnd(r, { address, title }), t);
    }
  assert.equal(writeAddress('https://example.org/a_(b)'), 'https://example.org/a_(b)');
});

test('Proofread still reads a link’s words as prose, with or without its chips', () => {
  const t = `See ${LAB} today.`, plain = proseBlocks(t);
  assert.deepEqual(proseBlocks(t, { chips: linkChips(t) }), plain);
  assert.deepEqual(plain[0].prose.map(p => p.text), ['See ', 'the lab site', ' today.']);
});

test('the context menu on a link’s chip: Edit link…, Remove link, and Copy address, never Move', () => {
  const items = contextMenuItems({ kind: 'chip', chip: { kind: 'link', fixed: true }, has: { copyTag: true, move: false } });
  assert.deepEqual(items.map(i => i.label), ['Edit link…', 'Remove link', 'Copy address']);
  assert.ok(!contextMenuItems({ kind: 'chip', chip: { kind: 'footnote-def', fixed: true }, has: {} }).some(i => i.id === 'chip-remove'));
});
