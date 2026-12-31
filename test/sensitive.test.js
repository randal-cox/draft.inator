// Names and topics the app asks to keep private (src/editor/sensitive.js) and how the check fixes and OKs them
// (anonymity.js). Every name here is invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../src/editor/sensitive.js';
import * as A from '../src/editor/anonymity.js';
import { findComments, stripComments } from '../src/editor/comments.js';
import { accessText, findAccess } from '../src/editor/access.js';
import { merge3 } from '../src/editor/merge.js';

const LIST = [{ name: 'Jun Park', also: ['Juno'], use: 'Tomas', note: 'A client' }, { topic: 'The clinic', words: ['clinic', 'diagnos*'], use: 'the studio' }];
const look = (text, list = LIST, o) => S.sensitiveFindings(text, S.readSensitive(list), o);
const words = (text, list, o) => look(text, list, o).map(f => f.text);
const put = (text, r) => text.slice(0, r.start) + r.replace + text.slice(r.end);
const fixAll = (text, list) => { const f = look(text, list).filter(x => x.fix); return f.length ? put(text, A.fixAll(text, f)) : text; };

test('malformed entries, and a list that is none, are left out safely', () => {
  for (const x of [null, undefined, 'x', 7, {}, () => 1]) assert.deepEqual(S.readSensitive(x), []);
  const bad = { get name() { throw new Error('no'); } };
  const r = S.readSensitive([null, 3, {}, { name: 7 }, { name: '  ' }, { name: '*' }, { topic: 'x' }, { topic: '***' }, { topic: 'a*' }, [], bad, { name: 'Jun Park', also: [null, 4, ''], use: 9, note: {} }, 'Mara Ellison']);
  assert.deepEqual(r.map(e => [e.kind, e.label, e.use]), [['name', 'Jun Park', '[withheld]'], ['name', 'Mara Ellison', '[withheld]']]);
});

test('a name: in full, by another name, and by either part; possessives, line breaks, accents, and both apostrophes', () => {
  assert.deepEqual(words('Jun Park came. Juno sat. Jun’s coat, and Park\'s. JUN PARK! Park, Jun.'), ['Jun Park', 'Juno', 'Jun', 'Park', 'JUN PARK', 'Park, Jun']);
  assert.deepEqual(words('So Jun\nPark spoke.\n\n> Jun\n> Park again. Jun\u00a0Park.'), ['Jun\nPark', 'Jun\n> Park', 'Jun\u00a0Park']);
  assert.deepEqual(words('Jun\n\nPark'), ['Jun', 'Park'], 'not across a blank line');
  const n = [{ name: 'Zoë O\'Neill-Peña' }];
  for (const t of ['Zoë O’Neill-Peña', 'Zoe O\'Neill‑Pena', 'Zoe\u0308 O’Neill-Pen\u0303a']) assert.deepEqual(words(`With ${t}, then.`, n), [t]);
  assert.deepEqual(words('Jun H. Park and Dr. Jun Park', [{ name: 'Dr. Jun H. Park, PhD' }]), ['Jun H. Park', 'Jun Park']);
  assert.deepEqual(words('Park, Jun', [{ name: 'Park, Jun' }]), ['Park, Jun']);
  assert.deepEqual(words('昨日李明说', [{ name: '李明' }]), ['李明']);
});

test('whole words only, and a name of one word only with its capital', () => {
  assert.deepEqual(words('June parked the Parker car in the park; jun, juno, Junot, éJun.'), []);
  assert.deepEqual(words('Will you ask Will? He will.', [{ name: 'Will Sato' }]), ['Will', 'Will']);
  assert.ok(look('Will you?', [{ name: 'Will Sato' }])[0].careful, 'an ordinary word: each place on its own');
  assert.ok(look('Quill came with a quill.', [{ name: 'Quill Sato' }])[0].careful, 'the page has the word in lower case');
  assert.ok(!look('Jun has [a page](https://example.org/jun).')[0].careful, 'an address loses its capitals');
  assert.ok(!look('Jun came.')[0].careful); assert.ok(!look('Jun Park came.')[0].careful);
});

test('a topic: any capitals, whole words, a star for any ending; characters a pattern would read', () => {
  assert.deepEqual(words('Clinic, CLINIC, clinics, clinical. A diagnosis was diagnosed; Diagnóstico.'), ['Clinic', 'CLINIC', 'diagnosis', 'diagnosed', 'Diagnóstico']);
  assert.deepEqual(words('the red room', [{ topic: 'Red room' }]), ['red room'], 'no words: the topic itself');
  assert.deepEqual(words('A (b.c) [d+ and C.I.A. files; xCIAx', [{ topic: 'x', words: ['(b.c)', 'c.i.a.', '[d+', '(', '.*'] }]), ['b.c', 'C.I.A']);
  assert.deepEqual(look('Clinic day. The clinic.').map(f => f.fix.put), ['The studio', 'the studio']);
});

test('one fix changes the words for everyone, every passage included; a second pass finds and changes nothing', () => {
  const text = 'Jun Park went to the clinic.\n\n{access audience:reviewer}Juno{access otherwise}Jun’s friend{access end} stayed.\n\n{access medium:print}\nPark again.\n{access end}\n';
  const out = fixAll(text);
  assert.equal(out, 'Tomas went to the the studio.\n\n{access audience:reviewer}Tomas{access otherwise}Tomas’s friend{access end} stayed.\n\n{access medium:print}\nTomas again.\n{access end}\n');
  assert.deepEqual(look(out), []); assert.equal(fixAll(out), out);
  assert.equal(findAccess(out).items.length, 2);
});

test('words to use that are on the list themselves are not used', () => {
  assert.equal(fixAll('Jun Park and Mara.', [{ name: 'Jun Park', use: 'Mara' }, { name: 'Mara Ellison', use: 'Jun' }]), '[withheld] and [withheld].');
});

test('what stands in can’t turn into a link, a definition, or a marker; none leaves the words out', () => {
  assert.equal(fixAll('Jun: hello', ['Jun Park']), '\\[withheld\\]: hello');
  assert.equal(fixAll('[Jun](https://example.org/a)', ['Jun Park']), '[[withheld]](https://example.org/a)');
  const text = 'So Jun said.', [f] = look(text), w = t => put(text, A.fixAll(text, [A.withWords(f, t, text)]));
  assert.equal(w('  a\n friend '), 'So a friend said.'); assert.equal(w(''), 'So  said.');
  assert.equal(w('{x'), 'So \\{x said.'); assert.equal(findAccess(w('{access end}')).problems.length, 0);
});

test('in a tag, an address, a file name, math, code, an HTML comment, or the front matter: flagged, with no fix', () => {
  const at = (text, where, o) => { const f = look(text, LIST, o); assert.equal(f.length, 1, text); assert.equal(f[0].fix, null, text); assert.equal(f[0].where, where, text); assert.match(f[0].message, /change it there by hand/); };
  at('{figure /a.png | alt:"Jun at work"}', 'tag'); at('{cite smith-2020 | cue:"Park 2020"}', 'tag'); at('{access audience:reviewer:"Jun" | otherwise:"x"}', 'tag');
  at('[a link](https://example.org/jun-park/)', 'address'); at('See https://example.org/junpark now', 'address'); at('jun_park@example.org', 'address'); at('[x]: https://example.org/jun', 'address');
  at('[a link](/a "By Jun")', 'address'); at('Open jun-park.pdf', 'file'); at('So $x_{Jun}$ holds', 'math'); at('$$\nJun\n$$', 'math');
  at('`Jun`', 'code'); at('```\nJun\n```', 'code'); at('<!-- ask Jun\n\nlater -->', 'comment'); at('<img alt="Jun">', 'html');
  at('A[^Jun]', 'label'); assert.deepEqual(look('[Jun]\n\n[jun]: https://example.org/a').map(f => [f.where, f.fix]), [['label', null], ['address', null]]);
  at('---\ntitle: With Jun\n---\nText', 'details');
  at('Text', 'details', { frontMatter: '---\nslug: a\ntitle: "With Jun"\n---\n' });
  const [f] = look('Text', LIST, { frontMatter: '---\nslug: a\ntitle: "With Jun"\n---\n' });
  assert.equal(f.start, -1); assert.match(f.message, /details \(title\)/);
  assert.deepEqual(look('*Jun* and [Park](https://example.org/a), {access audience:reviewer}Jun{access end}').map(x => !!x.fix), [true, true, true]);
});

test('an OK keeps none of the words, holds for every copy and after a neighbor is fixed, and goes when taken back', () => {
  const text = 'Before, Jun Park and Juno sat near the clinic.\n', list = look(text), [, juno, clinic] = list;
  const r = A.setOks(text, [juno, clinic], true, { copy: 'audience:reviewer', by: 'Mara Ellison', at: '2026-12-31T12:00:00Z' });
  const store = r.text.slice(findComments(r.text).store.start);
  assert.doesNotMatch(store, /jun|park|clinic|diagnos|tomas|studio|client|audience/i);
  assert.deepEqual(A.readOks(r.text)[juno.id], { rule: 'sensitive-name', by: 'Mara Ellison', at: '2026-12-31T12:00:00Z' });
  assert.equal(stripComments(r.text), text);
  const again = look(r.text);
  assert.equal(again.length, 3, 'the store is not looked at'); assert.deepEqual(again.map(f => f.id), list.map(f => f.id));
  const fixed = put(r.text, A.fixAll(r.text, [again[0]])), oks = A.readOks(fixed);
  assert.deepEqual(look(fixed).map(f => f.id in oks), [true, true]);
  assert.equal(A.setOks(r.text, [juno, clinic], false).text, text);
});

test('an OK for another kind of finding leaves out words that hold a private one', () => {
  const entries = S.readSensitive(LIST), hide = t => S.holdsSensitive(t, entries), o = { at: '2026-12-31T12:00:00Z', hide };
  const r = A.setOks('Text.\n', [{ id: 'section-1', rule: 'section', text: 'We thank Jun Park.' }, { id: 'name-1', rule: 'name', text: 'Ada Lovelace' }], true, o);
  assert.deepEqual(A.readOks(r.text), { 'section-1': { rule: 'section', at: o.at }, 'name-1': { rule: 'name', text: 'Ada Lovelace', at: o.at } });
});

test('taken back to the same bytes, and never put where other words like it stand', () => {
  const text = 'Jun, Jun Park, and Juno. Tomas too.', r = A.fixAll(text, look(text)), out = put(text, r);
  const back = (t, edits) => [...edits].sort((a, b) => b.start - a.start).reduce((x, e) => { const i = A.locateEdit(x, e); return i < 0 ? x : x.slice(0, i) + e.was + x.slice(i + e.now.length); }, t);
  assert.equal(out, 'Tomas, Tomas, and Tomas. Tomas too.'); assert.equal(back(out, r.edits), text);
  assert.equal(A.locateEdit('Now Tomas.', { start: 0, now: 'Tomas', was: 'Jun', plain: true }), -1);
});

test('merging two writers’ OKs keeps both, and no words', () => {
  const text = 'Jun came.\n\nThe clinic closed.\n', [a, b] = look(text), ok = f => A.setOks(text, [f], true, { at: '2026-12-31T12:00:00Z' }).text;
  const m = merge3(text, ok(a), ok(b));
  assert.deepEqual(Object.keys(A.readOks(m.text)).sort(), [a.id, b.id].sort());
});

test('the demo page: everything that can be fixed is, in one pass', () => {
  const text = readFileSync(new URL('../demo/editor/sample-private.md', import.meta.url), 'utf8'), out = fixAll(text);
  assert.ok(look(text).some(f => !f.fix)); assert.ok(look(out).every(f => !f.fix)); assert.equal(fixAll(out), out);
  assert.doesNotMatch(accessText(out, { audience: 'reviewer' }, { conditions: [{ id: 'audience', values: [{ id: 'public' }, { id: 'reviewer' }] }] }), /\bJun\b|Juno|clinic/);
});

test('a long list and a long page in a moment, and long unbroken stretches too', () => {
  const list = Array.from({ length: 3000 }, (_, i) => ({ name: `Given${i} Family${i}`, also: [`Nick${i}`] })), text = 'Words of the page go on here, Family7 said.\n\n'.repeat(1500);
  const t = performance.now();
  assert.equal(look(text, list).length, 1500); look('a'.repeat(200000)); look('[('.repeat(20000)); look('{'.repeat(3000)); look('$a '.repeat(20000));
  assert.ok(performance.now() - t < 5000, `${performance.now() - t} ms`);
});
