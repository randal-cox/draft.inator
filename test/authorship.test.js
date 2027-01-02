// Who wrote what (src/editor/authorship.js), actors and sources on versions (src/editor/versions.js), the demo's
// made-up history (demo/editor/history.js), and Compare versions' summary.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { blame, blameText, runs, legend, describe, compareSummary, readHistory, carry, actorLabel, dayLabel } from '../src/editor/authorship.js';
import { createBrowserVersions, memoryStore, versionSender, normalizeActor, normalizeSources } from '../src/editor/versions.js';
import { compare, merge3, resolve } from '../src/editor/merge.js';
import { fromCompare } from '../src/editor/diff-view.js';
import { colorMap, versionChoiceLabel, sharePct } from '../src/editor/history-panels.js';
import { buildHistory, seedHistory, edit, PEOPLE } from '../demo/editor/history.js';

const SAMPLE = fs.readFileSync(new URL('../demo/editor/sample.md', import.meta.url), 'utf8');
const M = { id: 'mara', name: 'Mara', kind: 'human' }, J = { id: 'jun', name: 'Jun', kind: 'human' }, A = { id: 'ada', name: 'Ada', kind: 'human' };
const BOT = { id: 'bot', name: 'Review bot', kind: 'model' };
let n = 0;
const v = (text, actor, base, more = {}) => ({ id: 'v' + ++n, at: `2026-12-${String(10 + n).padStart(2, '0')}T12:00:00Z`, kind: 'auto', reason: 'pause', base, actor, text, ...more });
// Who wrote `words` (the first place they appear) in a blame result.
const whoWrote = (r, words) => { const i = r.text.indexOf(words); assert.ok(i >= 0, `“${words}” is in the text`); return r.attr[i]; };
const allBy = (r, words) => { const i = r.text.indexOf(words); return new Set([...words].map((ch, k) => (/\s/.test(ch) ? null : r.attr[i + k]?.who?.id ?? 'unknown')).filter(Boolean)); };

test('blame: the first version is its actor’s; an insertion is the inserter’s; deleted words drop', () => {
  const a = v('A mask changes who may speak.\n\nIt hides a face.', M, null);
  const b = v('A mask changes who may speak.\n\nIt hides a face.\n\nJun adds a paragraph here.', J, a.id);
  const c = v('A mask changes who may speak.\n\nJun adds a paragraph here.', A, b.id);
  const bl = blame([c, a, b]);   // any order
  assert.deepEqual(allBy(bl.get(a.id), 'A mask changes who may speak.'), new Set(['mara']));
  assert.deepEqual(allBy(bl.get(b.id), 'Jun adds a paragraph here.'), new Set(['jun']));
  const r = bl.get(c.id);
  assert.equal(r.text.includes('It hides'), false);
  assert.deepEqual(new Set(legend(r).people.map(p => p.key)), new Set(['actor:mara', 'actor:jun']), 'Ada deleted only: she wrote nothing that is left');
});

test('blame: a replacement is the replacer’s, and says whose wording it replaced', () => {
  const a = v('In the threshold the wearer is neither who they were nor who they will be.', M, null);
  const b = v('In the threshold the wearer stands apart, not yet who they will be.', A, a.id);
  const r = blame([a, b]).get(b.id);
  const x = whoWrote(r, 'stands apart');
  assert.equal(x.who.id, 'ada');
  assert.deepEqual(x.replaced.map(y => y.who.id), ['mara']);
  assert.match(describe(x), /^Ada, \d+ Dec( \d{4})?, replaced Mara’s wording$/);
  assert.equal(whoWrote(r, 'threshold').who.id, 'mara');
});

test('blame: a paragraph moved whole keeps its author', () => {
  const a = v('First, by Mara.\n\nSecond, by Mara too.', M, null);
  const b = v('First, by Mara.\n\nSecond, by Mara too.\n\nThird, by Jun.', J, a.id);
  const c = v('Third, by Jun.\n\nFirst, by Mara.\n\nSecond, by Mara too.', A, b.id);
  const r = blame([a, b, c]).get(c.id);
  assert.deepEqual(allBy(r, 'Third, by Jun.'), new Set(['jun']));
  assert.deepEqual(allBy(r, 'First, by Mara.'), new Set(['mara']));
  assert.ok(compare(b.text, c.text).blocks.some(x => x.type === 'moved'), 'compare saw a move');
});

test('blame: two paragraphs joined, or a sentence moved to another paragraph, keep their authors', () => {
  const a = v('Mara wrote this opening paragraph.', M, null);
  const b = v('Mara wrote this opening paragraph.\n\nJun wrote this second paragraph, quite a long one.', J, a.id);
  const c = v('Mara wrote this opening paragraph. Ada joins them here. Jun wrote this second paragraph, quite a long one.', A, b.id);
  const r = blame([a, b, c]).get(c.id);
  assert.deepEqual(allBy(r, 'Ada joins them here.'), new Set(['ada']));
  assert.deepEqual(allBy(r, 'Mara wrote this opening paragraph.'), new Set(['mara']));
  assert.deepEqual(allBy(r, 'Jun wrote this second paragraph, quite a long one.'), new Set(['jun']), 'joined to Mara’s, still Jun’s');
});

test('blame: inside a marker or a table, a changed part is the changer’s and the rest stays its writer’s', () => {
  const a = v('A claim {cite bell-1992 | cue:"Bell 1992"}.\n\n{table}\n| A | B |\n| - | - |\n| 1 | 2 |\n{/table}', M, null);
  const b = v('A claim {cite bell-1992 | cue:"Bell 1992" | locator:94}.\n\n{table}\n| A | B |\n| - | - |\n| 1 | 2 |\n| 3 | 4 |\n{/table}', J, a.id);
  const r = blame([a, b]).get(b.id);
  assert.equal(whoWrote(r, 'locator:94').who.id, 'jun');
  assert.equal(whoWrote(r, 'bell-1992').who.id, 'mara');
  assert.equal(whoWrote(r, '| 3 | 4 |').who.id, 'jun');
  assert.equal(whoWrote(r, '| 1 | 2 |').who.id, 'mara');
});

test('blame: concurrent edits and a merge: the merge’s sources keep each side’s words theirs', () => {
  const base = v('It marks a time as set apart. It hides a face.', M, null);
  const jun = v('It marks a time as set apart from ordinary days. It hides a face.', J, base.id);
  const ada = v('It marks a time, and a place, as set apart. It hides one face.', A, base.id);
  const m = merge3(base.text, jun.text, ada.text);
  assert.equal(m.conflicts.length, 1, 'the same sentence, changed by both: a conflict');
  const r0 = resolve(m, { [m.conflicts[0].id]: 'theirs' });
  const sources = r0.sources.filter(s => ['theirs', 'chosen'].includes(s.from)).map(s => ({ start: s.start, end: s.end, version: ada.id }));
  const merged = v(r0.text, M, jun.id, { kind: 'saved', reason: 'merge', sources });
  const r = blame([base, jun, ada, merged]).get(merged.id);
  assert.equal(r.text, 'It marks a time, and a place, as set apart. It hides one face.');
  assert.equal(whoWrote(r, 'and a place').who.id, 'ada');
  assert.equal(whoWrote(r, 'one').who.id, 'ada');
  assert.equal(whoWrote(r, 'It marks').who.id, 'mara');
  // Without the sources, Ada's words would look like the merger's: the sources are what keep them hers.
  const bare = blame([base, jun, ada, { ...merged, sources: undefined }]).get(merged.id);
  assert.equal(whoWrote(bare, 'and a place').who.id, 'mara');
  assert.equal(whoWrote(bare, 'and a place').resolved, undefined, 'without sources it can’t say a conflict was resolved there');
  assert.equal(whoWrote(r, 'It marks').resolved, undefined);
});

test('blame: an accepted suggestion shows the model as composer and the person as acceptor', () => {
  const a = v('It hides a face, and shows another.', M, null);
  const text = 'It hides one face and offers another.';
  const b = v(text, M, a.id, { kind: 'saved', reason: 'suggestion', sources: [{ start: 0, end: text.length, actor: BOT }] });
  const r = blame([a, b]).get(b.id);
  const x = whoWrote(r, 'offers');
  assert.equal(x.who.id, 'bot');
  assert.equal(x.acceptedBy.id, 'mara');
  assert.match(describe(x), /^Review bot \(model\), \d+ Dec( \d{4})?, suggested; accepted by Mara/);
  assert.equal(whoWrote(r, 'face').who.id, 'mara', 'words the model kept are still Mara’s');
  const lg = legend(r);
  assert.equal(lg.people.find(p => p.key === 'actor:bot').accepted, lg.people.find(p => p.key === 'actor:bot').words);
});

test('blame: unknown origin stays unknown, never guessed', () => {
  const a = v('Words by Mara.', M, null);
  const b = v('Words by Mara. Words from nobody named.', null, a.id, { kind: 'set-aside', reason: 'recovered' });
  const c = v('Words by Mara. Words from nobody named. A pasted passage.', J, b.id, { reason: 'paste' });
  const d = v('Edited from a version that is gone.', M, 'gone');
  const bl = blame([a, b, c, d]);
  const r = bl.get(c.id);
  const x = whoWrote(r, 'nobody');
  assert.equal(x.who, null); assert.equal(x.unknown, 'no-actor');
  assert.match(describe(x), /^Unknown: the version that brought these words in doesn’t say who made it/);
  const p = whoWrote(r, 'pasted');
  assert.equal(p.who, null); assert.equal(p.unknown, 'entry'); assert.equal(p.enteredBy.id, 'jun');
  assert.match(describe(p), /Unknown origin: came in by a paste, in a version by Jun/);
  assert.equal(whoWrote(bl.get(d.id), 'Edited').unknown, 'missing');
  assert.equal(blame([d], { truncated: true }).get(d.id).attr[0].unknown, 'earlier');
  assert.equal(legend(r).people.at(-1).key, 'unknown', 'unknown is listed last');
});

test('blame: a restored version takes its words from the version restored; the restorer is not their author', () => {
  const a = v('The original wording, by Mara.', M, null);
  const b = v('Rewritten by Ada entirely, here.', A, a.id);
  const c = v(a.text, J, b.id, { kind: 'restored', reason: 'restore', restoredFrom: a.id });
  assert.deepEqual(allBy(blame([a, b, c]).get(c.id), 'The original wording, by Mara.'), new Set(['mara']));
});

test('blameText: what isn’t a version yet is the writer’s, marked not yet in a version', () => {
  const a = v('Kept words.', M, null);
  const from = blame([a]).get(a.id);
  const r = blameText(from, 'Kept words. New ones.', { actor: J });
  assert.equal(whoWrote(r, 'New').who.id, 'jun');
  assert.equal(whoWrote(r, 'New').pending, true);
  assert.match(describe(whoWrote(r, 'New')), /^Jun, not yet in a version/);
  assert.equal(whoWrote(blameText(from, 'Kept words. More.'), 'More').who, null, 'no actor: unknown');
  assert.equal(whoWrote(blameText(null, 'All new.'), 'All').pending, true);
});

test('runs and legend: words counted once, shares add up, unknown last', () => {
  const a = v('One two three.', M, null), b = v('One two three four five.', J, a.id);
  const r = blame([a, b]).get(b.id);
  const lg = legend(r);
  assert.equal(lg.words, 5);
  assert.deepEqual(lg.people.map(p => [p.key, p.words]), [['actor:mara', 3], ['actor:jun', 2]]);
  assert.equal(lg.people.reduce((s, p) => s + p.share, 0), 1);
  assert.equal(runs(r).map(x => r.text.slice(x.start, x.end)).join(''), r.text, 'runs cover the text');
});

test('carry: an identical text keeps every attribution', () => {
  const t = 'Para one.\n\nPara two {cite x}.';
  const attr = Array.from(t, () => ({ who: M }));
  assert.ok(carry(t, attr, t, () => { throw new Error('nothing is new'); }).attr.every((x, i) => /\s/.test(t[i]) || x.who === M));
});

test('compareSummary: words added and removed, and paragraphs moved', () => {
  assert.equal(compareSummary(compare('a b c', 'a b c')).text, 'No differences.');
  assert.equal(compareSummary(compare('One two three.', 'One two three four.')).text, '+1 word');
  const r = compare('First para here.\n\nSecond para here.\n\nThird para.', 'Second para here.\n\nFirst para here.\n\nThird para, changed a bit more.');
  const s = compareSummary(r);
  assert.equal(s.moved, 1);
  assert.equal(s.text, '+6 words, −2, 1 paragraph moved');
  assert.equal(compareSummary(compare('A.\n\nB.', 'B.\n\nA.')).text, '1 paragraph moved');
  // Comment changes (comments.js threadChanges) are counted, never said as spacing.
  assert.equal(compareSummary(compare('a b c', 'a b c'), { comments: 2 }).text, '2 comment changes');
  assert.equal(compareSummary(compare('One two.', 'One two three.'), { comments: 1 }).text, '+1 word, 1 comment change');
});

test('fromCompare: blocks for the shared drawing, with the text filled in', () => {
  const a = 'Same.\n\nOld words here.\n\nGone.', b = 'Same.\n\nNew words here.\n\nAdded.';
  const blocks = fromCompare(compare(a, b), a, b);
  assert.deepEqual(blocks[0], { type: 'same', text: 'Same.' });
  assert.equal(blocks[1].type, 'changed');
  assert.deepEqual(blocks[1].parts.map(p => p.type), ['del', 'ins', 'same']);
  assert.ok(blocks.some(x => x.type === 'ins' && x.text === 'Added.') && blocks.some(x => x.type === 'del' && x.text === 'Gone.'));
});

test('actors: normalized, kinds kept apart, unknown stays null', () => {
  assert.equal(normalizeActor(null), null);
  assert.equal(normalizeActor({}), null);
  assert.deepEqual(normalizeActor({ id: 'a', name: 'Ada', kind: 'human', basis: 'signed-in', extra: 1 }), { id: 'a', name: 'Ada', kind: 'human', basis: 'signed-in' });
  assert.deepEqual(normalizeActor({ name: 'Bot', kind: 'robot' }), { id: 'Bot', name: 'Bot' }, 'an unknown kind is left out, not guessed');
  assert.deepEqual(normalizeActor(() => ({ id: 'x' })), { id: 'x', name: 'x' });
  assert.equal(actorLabel(BOT), 'Review bot (model)');
  assert.deepEqual([sharePct(0.004), sharePct(0.87), sharePct(0)], ['under 1%', '87%', '0%']);
  assert.equal(actorLabel({ name: 'A model', kind: 'model' }), 'A model');
  assert.deepEqual(normalizeSources([{ start: 0, end: 4, actor: BOT }, { start: 3, end: 2, version: 'x' }, { start: 0, end: 99, version: 'y' }, { start: 1, end: 2 }], 10), [{ start: 0, end: 4, actor: BOT }]);
  assert.equal(dayLabel('2026-12-23T12:00:00Z', { now: Date.parse('2026-12-24T00:00:00Z') }), '23 Dec');
  assert.equal(dayLabel('2025-12-23T12:00:00Z', { now: Date.parse('2026-12-24T00:00:00Z') }), '23 Dec 2025');
});

test('the browser store keeps an actor and sources; without one, actor stays null', async () => {
  const s = createBrowserVersions({ key: 'doc', kv: memoryStore(), broadcast: false, compress: false });
  const a = await s.add({ text: 'Mara’s words.', actor: { id: 'mara', name: 'Mara', kind: 'human', basis: 'declared' } });
  assert.deepEqual(a.version.actor, { id: 'mara', name: 'Mara', kind: 'human', basis: 'declared' });
  const b = await s.add({ text: 'Mara’s words. Bot’s words.', base: a.version.id, kind: 'saved', reason: 'suggestion', actor: M, sources: [{ start: 14, end: 26, actor: BOT }, { start: -1, end: 3, version: 'x' }] });
  assert.deepEqual(b.version.sources, [{ start: 14, end: 26, actor: BOT }]);
  const c = await s.add({ text: 'Unknown hands.' });
  assert.equal(c.version.actor, null);
  assert.equal((await s.read(b.version.id)).reason, 'suggestion');
  s.close();
});

test('versionSender sends the actor option with each version, and a version’s own actor wins', async () => {
  const s = createBrowserVersions({ key: 'doc2', kv: memoryStore(), broadcast: false, compress: false });
  let who = { id: 'ada', name: 'Ada' };
  const send = versionSender({ store: s, actor: () => who });
  const r1 = await send.add({ text: 'one', kind: 'auto', reason: 'pause' });
  assert.equal(r1.version.actor.id, 'ada');
  const r2 = await send.add({ text: 'two', kind: 'saved', reason: 'save', actor: { id: 'jun', name: 'Jun' } });
  assert.equal(r2.version.actor.id, 'jun');
  who = null;
  const r3 = await send.add({ text: 'three', kind: 'auto', reason: 'pause' });
  assert.equal(r3.version.actor, null);
  send.stop(); s.close();
});

test('the store counts a version’s words against its base (a concurrent edit isn’t counted against the other side)', async () => {
  const s = createBrowserVersions({ key: 'doc3', kv: memoryStore(), broadcast: false, compress: false });
  const base = await s.add({ text: 'one two three', at: '2026-12-01T10:00:00Z' });
  await s.add({ text: 'one two three four five six', base: base.version.id, at: '2026-12-01T10:01:00Z' });
  const other = await s.add({ text: 'one two three seven', base: base.version.id, at: '2026-12-01T10:02:00Z' });
  assert.deepEqual([other.version.added, other.version.removed], [1, 0]);
  s.close();
});

test('the demo’s history: built the same every time, from the sample, by fictional people', () => {
  const h1 = buildHistory(SAMPLE), h2 = buildHistory(SAMPLE);
  assert.deepEqual(h1, h2, 'deterministic');
  assert.equal(JSON.stringify(h1), JSON.stringify(h2));
  const vs = h1.versions;
  assert.ok(vs.length >= 10 && vs.length <= 14, `${vs.length} versions`);
  assert.deepEqual(vs.map(x => x.id), vs.map((_, i) => 'h' + String(i + 1).padStart(2, '0')));
  assert.ok(vs.every((x, i) => !i || Date.parse(x.at) >= Date.parse(vs[i - 1].at)), 'oldest first');
  assert.equal(h1.text, vs.at(-1).text);
  const names = new Set(vs.map(x => x.actor?.name ?? null));
  assert.deepEqual(names, new Set(['Mara Ellison', 'Jun Park', 'Ada Quinn', null]));
  const merges = vs.filter(x => x.reason === 'merge');
  assert.equal(merges.length, 2);
  assert.ok(merges.every(x => x.conflicts >= 1 && x.sources.length && x.sources.every(s => s.version)), 'each merge settled a conflict and says where its stretches came from');
  const sugg = vs.find(x => x.reason === 'suggestion');
  assert.equal(sugg.actor.id, 'mara-ellison');
  assert.equal(sugg.sources[0].actor.kind, 'model');
  // Each step changed the text (no empty versions), and every concurrent pair shares a base.
  assert.ok(vs.every((x, i) => !i || x.text !== vs.find(y => y.id === x.base)?.text));
  assert.throws(() => edit('abc abc', 'abc', 'x'), /exactly one/);
  // The merges kept the text's shape: three list items, each on its own line, and the table whole.
  assert.equal(h1.text.split('\n').filter(l => l.startsWith('- ')).length, 3);
  assert.match(h1.text, /\n- It marks a time, and a place, as \*\*set apart\*\* from ordinary days\.\n- It lets/);
  assert.match(h1.text, /\| Initiation  \|     9 \|        6 \|\n\{\/table\}/);
});

test('the demo’s history, blamed: each person’s words where the script put them', () => {
  const h = buildHistory(SAMPLE);
  const r = blame(h.versions).get(h.versions.at(-1).id);
  const who = w => whoWrote(r, w).who?.id ?? 'unknown';
  assert.equal(who('In the harvest rites we watched'), 'jun-park', 'Ada moved Jun’s paragraph: still Jun’s');
  assert.equal(who('the crowd'), 'ada-quinn');
  assert.deepEqual(whoWrote(r, 'never the dancer').replaced.map(x => x.who.id), ['jun-park']);
  assert.equal(who('Between one state'), 'ada-quinn');
  assert.equal(who('| Initiation'), 'jun-park');
  assert.equal(who('locator:94'), 'jun-park');
  assert.equal(who('and a place'), 'ada-quinn', 'the first merge: Ada’s words in Mara’s resolution');
  assert.equal(who('from ordinary days'), 'jun-park', 'and Jun’s');
  assert.equal(who('for whom'), 'ada-quinn', 'Ada’s heading, merged without a conflict');
  assert.equal(who('least 14 rites'), 'jun-park', 'the second merge chose Jun’s');
  assert.equal(r.text.includes('calls for'), false);
  assert.equal(who('in its place'), 'ada-quinn', 'Ada’s list item, merged on its own');
  assert.equal(whoWrote(r, 'offers').who.id, 'review-bot');
  assert.equal(whoWrote(r, 'offers').acceptedBy.id, 'mara-ellison');
  assert.equal(who('Two of the rites'), 'unknown');
  assert.equal(who('A mask changes who may speak'), 'mara-ellison');
  const keys = legend(r).people.map(p => p.key);
  assert.deepEqual(new Set(keys), new Set(['actor:mara-ellison', 'actor:jun-park', 'actor:ada-quinn', 'actor:review-bot', 'unknown']));
  assert.deepEqual([...colorMap(h.versions).entries()], [['actor:mara-ellison', 0], ['actor:jun-park', 1], ['actor:ada-quinn', 2], ['actor:review-bot', 3]]);
});

test('the demo’s history goes into a store and reads back the same (ids mapped), and blames the same', async () => {
  const h = buildHistory(SAMPLE);
  const s = createBrowserVersions({ key: 'history', kv: memoryStore(), broadcast: false, compress: false, limits: { keepAllHours: Infinity } });
  const ids = await seedHistory(s, h);
  assert.equal(ids.length, h.versions.length);
  const read = await readHistory(s);
  assert.equal(read.truncated, false);
  assert.deepEqual(read.versions.map(x => x.text), h.versions.map(x => x.text));
  const merge = read.versions.find(x => x.reason === 'merge');
  assert.ok(merge.sources.every(src => ids.includes(src.version)), 'sources name the store’s ids');
  const a = legend(blame(read.versions).get(read.versions.at(-1).id));
  const b = legend(blame(h.versions).get(h.versions.at(-1).id));
  assert.deepEqual(a, b);
  assert.match(versionChoiceLabel(read.versions.at(-1), { now: Date.parse('2027-03-01') }), /Ada Quinn · automatic$/);
  const small = await readHistory(s, { limit: 3 });
  assert.equal(small.truncated, true);
  assert.equal(small.versions.length, 3);
  s.close();
});
