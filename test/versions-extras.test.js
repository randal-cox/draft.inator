// The parts of versions beyond the list (src/editor/versions-extras.js, and the browser store's export and import):
// Find in versions, Download and Load (the file and its merge rules), Remove all, two tabs (per-tab recovery copies and
// presence over BroadcastChannel), the outbox kept across a reload (on the in-memory key-value store), and the line
// an export carries naming its version. The panel's buttons need a browser; the pull request says what was checked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserVersions, memoryStore, versionSender, versionError, troubleText, resolveVersions } from '../src/editor/versions.js';
import {
  findPattern, findMatches, snippet, searchVersions, versionsFile, parseVersionsFile, planLoad, collectVersions, removeAllVersions,
  allVersionInfo, tabId, tabDraftName, keptDraftNames, draftsToOffer, tabPresence, presenceBook, PRESENCE_TIMES, otherTabText, persistentOutbox, versionNote,
  markdownWithVersion, VERSIONS_FILE, AGE_CHOICES, olderAutomatic, sittingState, toggleSitting, removalSummary, keepForUndo, choosable,
  exportChoice, importInto
} from '../src/editor/versions-extras.js';
import { headerState, cycleSelectAll, rangeSelect, listFooter } from '../src/editor/list-select.js';
import { compileFind } from '../src/editor/edit-menu.js';
import { standaloneHTML } from '../src/editor/file-menu.js';

const store = (opts = {}) => createBrowserVersions({ key: 'doc', kv: memoryStore(), broadcast: false, ...opts });
const clock = (start = '2026-12-24T10:00:00Z') => { const c = { t: Date.parse(start) }; c.now = () => c.t; return c; };

// ---------- Find in versions ----------

test('find: case-insensitive, a phrase across any spacing, the query taken literally', () => {
  const text = 'Masks in ritual.\nThe MASK makers\tand open\naccess (1.5) [sic].';
  assert.deepEqual(findMatches(text, 'mask').map(m => text.slice(m.start, m.end)), ['Mask', 'MASK']);
  assert.deepEqual(findMatches(text, 'open access').map(m => text.slice(m.start, m.end)), ['open\naccess']);
  assert.deepEqual(findMatches(text, '  OPEN    ACCESS ').length, 1, 'the query’s own spacing is folded');
  assert.equal(findMatches(text, '(1.5)').length, 1);
  assert.equal(findMatches(text, '[sic]').length, 1);
  assert.equal(findMatches(text, '1x5').length, 0, 'a dot is a dot, not any character');
  assert.equal(findPattern('   '), null);
  assert.deepEqual(findMatches(text, ''), []);
  assert.equal(findMatches('Éclat, éclat', 'ÉCLAT').length, 2, 'accented letters fold case too');
  assert.equal(findMatches('aaaa', 'a', { limit: 2 }).length, 2);
  const s = snippet('x'.repeat(100) + ' needle ' + 'y'.repeat(100), { start: 101, end: 107 }, { around: 10 });
  assert.equal(s.match, 'needle');
  assert.match(s.before, /^…x+ $/);
  assert.match(s.after, /^ y+…$/);
});

test('searchVersions reads a page at a time, newest first, and stops when asked', async () => {
  const c = clock(), s = store({ now: c.now });
  for (let i = 0; i < 30; i++) { c.t += 60e3; await s.add({ text: `Draft ${i}. ${i % 3 === 0 ? 'The Needle is here.' : 'Nothing.'}`, kind: 'saved' }); }
  const seen = [];
  const progress = [];
  for await (const r of searchVersions(s, 'needle', { pageSize: 7 })) (r.type === 'match' ? seen : progress).push(r);
  assert.equal(seen.length, 10);
  assert.match(seen[0].snippet.before, /Draft 27/, 'newest first');
  assert.equal(seen[0].count, 1);
  assert.equal(seen[0].snippet.match, 'Needle');
  assert.deepEqual(progress.map(p => p.read), [7, 14, 21, 28, 30]);
  assert.equal(progress.at(-1).more, false);
  // Stopping: a new search aborts the last; nothing more is read.
  const ctrl = new AbortController();
  let reads = 0;
  const counting = { list: o => s.list(o), read: id => { reads++; if (reads === 3) ctrl.abort(); return s.read(id); } };
  const got = [];
  for await (const r of searchVersions(counting, 'needle', { pageSize: 7, signal: ctrl.signal })) got.push(r);
  assert.equal(reads, 3);
  assert.ok(got.length <= 1);
  // A version removed between list and read is skipped, not an error.
  const gone = { list: o => s.list(o), read: async id => { throw versionError('not-found'); } };
  const none = [];
  for await (const r of searchVersions(gone, 'needle')) none.push(r);
  assert.deepEqual(none.filter(r => r.type === 'match'), []);
});

// ---------- Download and Load ----------

test('the versions file: written, read back, and refused when it isn’t one', () => {
  const f = versionsFile({ key: 'doc', title: 'Masks', versions: [{ id: 'a', at: '2026-12-24T10:00:00.000Z', kind: 'saved', name: 'sent', text: 'One.' }], now: Date.parse('2026-12-24T12:00:00Z') });
  assert.equal(f.format, VERSIONS_FILE);
  assert.equal(f.formatVersion, 1);
  assert.equal(f.count, 1);
  assert.equal(f.exported, '2026-12-24T12:00:00.000Z');
  const back = parseVersionsFile(JSON.stringify(f));
  assert.equal(back.key, 'doc');
  assert.equal(back.title, 'Masks');
  assert.deepEqual(back.versions, f.versions);
  assert.equal(back.invalid, 0);
  const mixed = parseVersionsFile({ ...f, versions: [...f.versions, { id: 'b', at: 'never', text: 'x' }, { id: 'c', at: f.versions[0].at }, { id: 'd', at: f.versions[0].at, text: 'x', kind: 'mystery' }, null] });
  assert.equal(mixed.versions.length, 1);
  assert.equal(mixed.invalid, 4);
  assert.throws(() => parseVersionsFile('not json'), /isn’t JSON/);
  assert.throws(() => parseVersionsFile({ format: 'something-else', versions: [] }), /isn’t a versions file/);
  assert.throws(() => parseVersionsFile({ ...f, formatVersion: 2 }), /newer draft\.inator/);
});

test('planLoad: never one already here (by id or key), nor a second copy from the file', () => {
  const existing = [{ id: 'a', key: 'k1' }, { id: 'b' }];
  const incoming = [{ id: 'a', text: 'same id' }, { id: 'z', key: 'k1', text: 'same key' }, { id: 'c', key: 'k3' }, { id: 'c', key: 'k4' }, { id: 'd', key: 'k3' }, { id: 'e' }];
  const { add, skip } = planLoad(existing, incoming);
  assert.deepEqual(add.map(v => v.id), ['c', 'e']);
  assert.deepEqual(skip.map(v => v.id), ['a', 'z', 'c', 'd']);
});

test('Download then Load: every version comes back exactly, once; loading again adds nothing; nothing is replaced', async () => {
  const c = clock(), a = store({ now: c.now });
  const v1 = await a.add({ text: 'First words.\n\n  spacing kept  ', key: 'idem-1' });
  c.t += 3600e3;
  await a.add({ text: 'First words. More.', kind: 'saved', name: 'sent to Christopher', base: v1.version.id });
  c.t += 3600e3;
  await a.add({ text: 'Restored.', kind: 'restored', restoredFrom: v1.version.id });
  const records = await collectVersions(a);
  assert.equal(records.length, 3);
  assert.equal(records[2].key, 'idem-1', 'the browser store’s export carries the idempotency key');
  const file = parseVersionsFile(JSON.stringify(versionsFile({ key: 'doc', versions: records })));

  const b = store({ now: c.now });
  await b.add({ text: 'Already in the other browser.' });
  const r = await b.import(file.versions);
  assert.deepEqual(r, { added: 3, skipped: 0, kept: 3 });
  const listed = (await b.list()).items;
  assert.equal(listed.length, 4);
  const before = (await a.list()).items;
  for (const v of before) {
    const got = await b.read(v.id);
    assert.equal(got.text, (await a.read(v.id)).text, 'the exact text');
    for (const k of ['at', 'kind', 'name', 'base', 'restoredFrom', 'reason']) assert.equal(got[k], v[k], k);
  }
  assert.deepEqual(await b.import(file.versions), { added: 0, skipped: 3, kept: 0 }, 'a second Load adds nothing');
  assert.equal((await b.list()).items.length, 4);
  // A key already here (the same version sent twice under another id) is skipped too.
  const again = await b.import([{ ...records[2], id: 'another-id' }]);
  assert.equal(again.added, 0);
  // Into the store it came from: nothing new.
  assert.equal((await a.import(records)).added, 0);
  // An add after the Load with the same idempotency key is a duplicate, as it would be in the first browser.
  assert.equal((await b.add({ text: 'anything', key: 'idem-1' })).duplicate, true);
});

test('Load: an id another document uses gets a new one; old automatic versions are thinned, named ones kept', async () => {
  const kv = memoryStore();
  const c = clock('2026-12-24T10:00:00Z');
  const other = createBrowserVersions({ key: 'other', kv, broadcast: false, now: c.now });
  const theirs = await other.add({ text: 'Another document.' });
  const doc = createBrowserVersions({ key: 'doc', kv, broadcast: false, now: c.now });
  const old = t => new Date(c.t - t).toISOString();
  const r = await doc.import([
    { id: theirs.version.id, at: old(1e3), kind: 'saved', text: 'Mine, same id by chance.' },
    // Sixty days ago, one sitting: only its last automatic version stays (plus the named one).
    ...Array.from({ length: 5 }, (_, i) => ({ id: 'auto' + i, at: old(60 * 864e5 - i * 60e3), kind: 'auto', sitting: 's-old', text: 'old ' + i })),
    { id: 'named', at: old(60 * 864e5 - 10 * 60e3), kind: 'auto', name: 'keep me', sitting: 's-old', text: 'named' }
  ]);
  assert.equal(r.added, 7);
  assert.ok(r.kept < r.added, 'thinned by the usual pruning');
  const items = (await doc.list()).items;
  assert.ok(items.some(v => v.name === 'keep me'));
  assert.ok(items.some(v => v.kind === 'saved' && v.id !== theirs.version.id));
  assert.equal((await other.read(theirs.version.id)).text, 'Another document.', 'the other document’s version is untouched');
});

test('Remove all: the store’s clear, or each version it may remove', async () => {
  const s = store();
  await s.add({ text: 'a' }); await s.add({ text: 'b', kind: 'saved', name: 'named' });
  assert.deepEqual(await removeAllVersions(s), { removed: 2, kept: 0 });
  assert.equal((await s.list()).items.length, 0);
  // A host store with remove() only, and one version it can't remove.
  const items = [{ id: '1', at: '2026-12-24T10:00:00Z' }, { id: '2', at: '2026-12-24T09:00:00Z', removable: false, whyNot: 'published' }, { id: '3', at: '2026-12-24T08:00:00Z' }];
  const host = {
    async list({ before, limit = 50 } = {}) { let all = items; if (before) all = all.slice(all.findIndex(v => v.id === before) + 1); return { items: all.slice(0, limit), more: all.length > limit }; },
    async read(id) { return { ...items.find(v => v.id === id), text: id }; },
    async add() {},
    async remove(id) { const i = items.findIndex(v => v.id === id); if (i < 0) throw versionError('not-found'); items.splice(i, 1); }
  };
  assert.equal((await allVersionInfo(host, { pageSize: 1 })).length, 3);
  assert.deepEqual(await removeAllVersions(host), { removed: 2, kept: 1 });
  assert.deepEqual(items.map(v => v.id), ['2']);
  await assert.rejects(removeAllVersions({ list: host.list, read: host.read, add() {} }), /can’t remove/);
});

test('searchVersions with the Find bar’s options: match case, a regular expression, and a slow pattern counted', async () => {
  const s = store();
  await s.add({ text: 'The Needle.' }); await s.add({ text: 'a needle, b2' }); await s.add({ text: 'nothing here' });
  const all = async (q, how, o = {}) => { const out = []; for await (const r of searchVersions(s, q, { compiled: how, ...o })) out.push(r); return out; };
  const cased = await all('Needle', compileFind('Needle', { matchCase: true }));
  assert.deepEqual(cased.filter(r => r.type === 'match').map(r => r.snippet.match), ['Needle']);
  const re = await all('[ab]\\d', compileFind('[ab]\\d', { regex: true }));
  assert.deepEqual(re.filter(r => r.type === 'match').map(r => r.snippet.match), ['b2']);
  const slow = await all('e', compileFind('e', { regex: true }), { budget: -1 });
  assert.equal(slow.at(-1).slow, 0, 'one-line texts finish before the clock is looked at');
});

// ---------- Choosing versions to remove ----------

const V = (id, at, extra = {}) => ({ id, at, kind: 'auto', ...extra });

test('Select automatic versions older than…: only unnamed automatic ones that may be removed, never the newest', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  const day = 864e5;
  const list = [
    V('new', '2026-12-24T11:00:00Z'), V('old-auto', '2026-12-10T10:00:00Z'), V('old-named', '2026-12-10T10:00:00Z', { name: 'sent out' }),
    V('old-saved', '2026-12-01T10:00:00Z', { kind: 'saved' }), V('old-fixed', '2026-12-01T10:00:00Z', { removable: false }), V('recent', '2026-12-23T10:00:00Z')
  ];
  assert.deepEqual(olderAutomatic(list, 7 * day, { now }).map(v => v.id), ['old-auto']);
  assert.deepEqual(olderAutomatic(list, day, { now }).map(v => v.id), ['old-auto', 'recent']);
  assert.deepEqual(olderAutomatic([V('only', '2020-01-01T00:00:00Z')], day, { now }), [], 'the newest stays even when old');
  assert.deepEqual(AGE_CHOICES.map(a => a.label), ['a day', 'a week', 'a month', 'three months']);
});

test('a sitting’s checkbox: all, some, or none; ticking it chooses all, or none when all were', () => {
  const sit = [V('a', '2026-12-24T10:00:00Z'), V('b', '2026-12-24T10:05:00Z'), V('c', '2026-12-24T10:10:00Z', { removable: false })];
  assert.equal(sittingState(sit, new Set()), 'none');
  assert.equal(sittingState(sit, new Set(['a'])), 'some');
  assert.equal(sittingState(sit, new Set(['a', 'b'])), 'all', 'one that can’t be removed doesn’t count');
  const on = toggleSitting(sit, new Set(['a', 'x']));
  assert.deepEqual([...on].sort(), ['a', 'b', 'x'], 'other sittings’ choices kept; the fixed one never chosen');
  assert.deepEqual([...toggleSitting(sit, on)], ['x']);
  assert.equal(choosable({ removable: false }), false);
  assert.equal(sittingState([V('z', '2026-12-24T10:00:00Z', { removable: false })], new Set()), 'none');
});

test('Remove selected… says what goes: counts by kind, named ones by name, a second question only for kept-on-purpose ones', () => {
  const autos = [V('1', '2026-12-24T10:00:00Z'), V('2', '2026-12-24T10:01:00Z')];
  const plain = removalSummary(autos, { where: 'this browser', undoable: true });
  assert.equal(plain.text, 'Remove these 2 versions from this browser? They are 2 automatic. Undo, in this panel, puts them back. The text in the page stays as it is.');
  assert.equal(plain.second, false);
  assert.equal(plain.yes, 'Remove 2 versions');
  const mixed = removalSummary([...autos, V('3', '2026-12-24T10:02:00Z', { kind: 'saved' }), V('4', '2026-12-24T10:03:00Z', { name: 'sent out' }),
    V('5', '2026-12-24T10:04:00Z', { kind: 'saved', name: 'draft 2' }), V('6', '2026-12-24T10:05:00Z', { removable: false })], { where: 'the site', when: () => 'Today, 10:02' });
  assert.equal(mixed.remove.length, 5);
  assert.equal(mixed.kept, 1);
  assert.deepEqual(mixed.counts, { automatic: 2, saved: 1, named: 2 });
  assert.equal(mixed.text, 'Remove these 5 versions from the site? They are 2 automatic, 1 saved, and 2 named (named: “sent out”, “draft 2”). 1 can’t be removed here and will stay. This can’t be undone. The text in the page stays as it is.');
  assert.equal(mixed.second, true);
  assert.equal(mixed.secondText, '2 named (“sent out”, “draft 2”) and 1 saved (Today, 10:02) were kept on purpose, and pruning would never remove them. Remove them too? Cancel removes nothing.');
  const one = removalSummary([V('n', '2026-12-24T10:00:00Z', { name: 'x' })]);
  assert.equal(one.yes, 'Remove it');
  assert.match(one.text, /^Remove this version from this browser\? It is 1 named \(named: “x”\)\./);
  assert.match(one.secondText, /^1 named \(“x”\) was kept on purpose, and pruning would never remove it\. Remove it too\?/);
  assert.equal(removalSummary([V('f', '2026-12-24T10:00:00Z', { removable: false })]).text, 'None of these versions can be removed here.');
  const many = removalSummary(Array.from({ length: 10 }, (_, i) => V('m' + i, '2026-12-24T10:00:00Z', { name: 'n' + i })), { most: 3 });
  assert.match(many.text, /\(named: “n0”, “n1”, “n2”, 7 more\)/);
});

test('Undo a removal: the records kept first put every version back exactly, with its key', async () => {
  const s = store();
  await s.add({ text: 'one', key: 'k1' });
  const named = (await s.add({ text: 'two', kind: 'saved', name: 'keep me' })).version;
  await s.add({ text: 'three' });
  const before = await collectVersions(s);
  const chosen = before.filter(v => v.text !== 'three');
  const records = await keepForUndo(s, chosen);
  assert.deepEqual(records.map(r => r.text).sort(), ['one', 'two']);
  assert.equal(records.find(r => r.text === 'one').key, 'k1');
  for (const v of chosen) await s.remove(v.id);
  assert.equal((await s.list()).items.length, 1);
  const r = await s.import(records);
  assert.equal(r.added, 2);
  const after = await collectVersions(s);
  const strip = l => l.map(({ id, at, kind, name, key, text }) => ({ id, at, kind, name, key, text })).sort((a, b) => a.id.localeCompare(b.id));
  assert.deepEqual(strip(after), strip(before));
  assert.equal(after.find(v => v.id === named.id).name, 'keep me');
  assert.equal(await keepForUndo({ list() {}, read() {}, add() {}, remove() {} }, chosen), null, 'a store without import: no undo, said first');
});

// ---------- Two tabs ----------

test('per-tab recovery copies: names, which to offer, which to forget', () => {
  assert.equal(tabDraftName('t1'), 'draft:t1');
  const keys = ['kr:essay:draft', 'kr:essay:draft:t1', 'kr:essay:draft:t2', 'kr:essay:draft:', 'kr:essay:layout', 'kr:essay2:draft:t9', 'other'];
  assert.deepEqual(keptDraftNames(keys, 'kr:essay'), [{ name: 'draft', tab: null }, { name: 'draft:t1', tab: 't1' }, { name: 'draft:t2', tab: 't2' }]);
  const drafts = [
    { name: 'draft', tab: null, draft: { text: 'legacy copy', base: 'page', at: 1 } },
    { name: 'draft:t1', tab: 't1', draft: { text: 'mine, before the reload', base: 'page', at: 2 } },
    { name: 'draft:t2', tab: 't2', draft: { text: 'a tab open now', base: 'page', at: 5 } },
    { name: 'draft:t3', tab: 't3', draft: { text: 'a closed tab', base: 'page v0', at: 4 } },
    { name: 'draft:t4', tab: 't4', draft: { text: 'page', base: 'page', at: 6 } },
    { name: 'draft:t5', tab: 't5', draft: { text: 'a closed tab', base: 'page', at: 3 } }
  ];
  const { offer, forget } = draftsToOffer({ drafts, given: 'page', tab: 't1', liveTabs: ['t2', 't1'] });
  assert.deepEqual(offer.map(d => d.name), ['draft:t1', 'draft:t3', 'draft', ], 'this tab’s own first, then the newest; never a live tab’s');
  assert.deepEqual(offer.map(d => d.changed), [false, true, false]);
  assert.deepEqual(forget.sort(), ['draft:t4', 'draft:t5'], 'identical to the page, or to a newer copy');
  // Nothing open: every differing copy is offered.
  assert.equal(draftsToOffer({ drafts, given: 'page', tab: 'new' }).offer.length, 4);
  // tabId: kept for the tab's life (a reload), renewed on request.
  const session = new Map();
  const ss = { getItem: k => session.get(k) ?? null, setItem: (k, v) => session.set(k, v) };
  const t = tabId(ss);
  assert.equal(tabId(ss), t);
  assert.notEqual(tabId(ss, { renew: true }), t);
  assert.ok(tabId({ getItem() { throw new Error('off'); } }), 'storage off: a fresh id');
  assert.match(otherTabText({ versions: true }), /kept as separate versions/);
  assert.doesNotMatch(otherTabText(), /versions/);
});

const wait = ms => new Promise(ok => setTimeout(ok, ms));

test('tab presence: two tabs of one document hear each other once; other documents don’t; bye forgets', async () => {
  const heard = { a: [], b: [], c: [] };
  const a = tabPresence({ name: 'doc-p1', tab: 'A', onOther: t => heard.a.push(t) });
  const c = tabPresence({ name: 'another-doc-p1', tab: 'C', onOther: t => heard.c.push(t) });
  await wait(30);
  assert.deepEqual(heard.a, [], 'alone');
  const b = tabPresence({ name: 'doc-p1', tab: 'B', onOther: t => heard.b.push(t) });
  assert.deepEqual([...await b.settle(60)], ['A']);
  await wait(20);
  assert.deepEqual(heard.a, ['B']);
  assert.deepEqual(heard.b, ['A']);
  assert.deepEqual(heard.c, []);
  b.hello(); await wait(20);
  assert.deepEqual(heard.a, ['B'], 'told once');
  b.bye(); await wait(20);
  assert.deepEqual([...a.tabs], []);
  for (const p of [a, b, c]) p.close();
});

test('presence bookkeeping: a tab heard is live; bye or silence past the timeout takes it away; a sleeping tab drops no one', () => {
  const book = presenceBook({ expire: 5000, expireHidden: 60000 });
  assert.equal(book.heard('B', 'b1', 0), true, 'new');
  assert.equal(book.heard('B', 'b1', 1000), false, 'already live');
  assert.equal(book.heard('C', 'c1', 1000), true);
  assert.deepEqual(book.sweep(1000), []);
  // B keeps beating; C goes quiet (a tab that died without a bye).
  book.heard('B', 'b1', 3000); assert.deepEqual(book.sweep(3000), []);
  book.heard('B', 'b1', 5000); assert.deepEqual(book.sweep(5000), []);
  assert.deepEqual(book.sweep(6000), [], 'exactly at the timeout: still live');
  book.heard('B', 'b1', 7000); assert.deepEqual(book.sweep(7000), ['C'], 'C not heard for more than 5 s');
  assert.deepEqual([...book.tabs], ['B']);
  // A bye from another instance with the same id (a reload) doesn't take the live one away; its own does.
  assert.equal(book.gone('B', 'old'), false);
  assert.equal(book.gone('B', 'b1'), true);
  assert.equal(book.size, 0);
  assert.equal(book.heard('B', 'b2', 9000), true, 'a tab opened again is new again');
  // A hidden tab (its timers throttled) is given longer.
  book.heard('H', 'h1', 9000, true);
  for (let at = 11000; at <= 61000; at += 2000) { book.heard('B', 'b2', at); assert.deepEqual(book.sweep(at), []); }
  assert.deepEqual(book.sweep(63000), []); assert.deepEqual(book.sweep(65000), []);
  assert.deepEqual(book.sweep(67000), ['B'], 'B silent past 5 s; H, hidden, still within its minute');
  assert.deepEqual(book.sweep(69000), [], 'exactly a minute: H still live');
  assert.deepEqual(book.sweep(71000), ['H']);
  // This tab asleep (frozen) longer than the timeout: the clocks start again rather than dropping everyone.
  const b2 = presenceBook({ expire: 5000 });
  b2.heard('X', 'x', 0); b2.sweep(0);
  assert.deepEqual(b2.sweep(60000), [], 'woke after a minute');
  assert.deepEqual(b2.sweep(64000), []);
  assert.deepEqual(b2.sweep(66000), ['X'], 'and then X, still silent, goes');
  assert.ok(PRESENCE_TIMES.expire > 2 * PRESENCE_TIMES.beat, 'two beats can be missed');
});

test('tab presence: onChange as tabs come and go, by bye and by silence (a tab that died without a word)', async () => {
  const times = { beat: 20, expire: 80, expireHidden: 80 };
  const seen = [];
  const a = tabPresence({ name: 'doc-p3', tab: 'A', times, onChange: t => seen.push([...t].sort().join(',')) });
  const b = tabPresence({ name: 'doc-p3', tab: 'B', times });
  await wait(40);
  assert.deepEqual(seen, ['B']);
  b.bye(); await wait(20);
  assert.deepEqual(seen, ['B', ''], 'gone at its bye');
  b.hello(); await wait(30);
  assert.deepEqual(seen, ['B', '', 'B'], 'back when it opens again');
  // A tab that dies: its channel closes with no bye, so its beats stop.
  const c = tabPresence({ name: 'doc-p3', tab: 'C', times });
  await wait(30);
  assert.deepEqual(seen.at(-1), 'B,C');
  c.close();
  await wait(200);
  assert.deepEqual(seen.at(-1), 'B', 'C taken away after the timeout');
  assert.deepEqual([...a.tabs], ['B'], 'B, beating, stays');
  for (const p of [a, b]) p.close();
});

test('tab presence: a duplicated tab (the same id from sessionStorage) takes a new one', async () => {
  const a = tabPresence({ name: 'doc-p2', tab: 'SAME' });
  let renamed = 0, heard = [];
  const b = tabPresence({ name: 'doc-p2', tab: 'SAME', onClash: () => { renamed++; return 'NEW'; }, onOther: t => heard.push(t) });
  await wait(60);
  assert.equal(renamed, 1);
  assert.equal(b.tab, 'NEW');
  assert.equal(a.tab, 'SAME');
  assert.deepEqual([...a.tabs], ['NEW']);
  assert.deepEqual([...b.tabs], ['SAME'], 'the original’s copy is a live tab’s, not offered');
  assert.deepEqual(heard, ['SAME']);
  a.close(); b.close();
  // Without BroadcastChannel: nothing heard, nothing thrown.
  const none = tabPresence({ name: 'x', tab: 't', Channel: undefined });
  assert.deepEqual([...await none.settle()], []);
  none.bye(); none.close();
});

// ---------- The outbox, kept across a reload ----------

function server() {
  const items = [];
  let n = 0;
  const s = {
    where: 'the site', mode: 'ok', calls: [],
    async list({ limit = 50 } = {}) { const all = [...items].sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.n - a.n); return { items: all.slice(0, limit), more: all.length > limit }; },
    async read(id) { const v = items.find(i => i.id === id); if (!v) throw versionError('not-found'); return { ...v }; },
    async add(f) {
      s.calls.push({ ...f });
      if (s.mode === 'offline') throw versionError('offline', 'No network.');
      if (s.mode === '500') throw new Error('500');
      if (s.mode === 'forbidden') throw versionError('forbidden', 'Signed out');
      const seen = f.key && items.find(i => i.key === f.key);
      if (seen) return { version: { ...seen }, newer: null, unchanged: true, duplicate: true };
      const v = { id: 's' + ++n, n, at: f.at, kind: f.kind, base: f.base ?? null, text: f.text, key: f.key };
      items.push(v);
      return { version: { ...v }, newer: null };
    },
    items
  };
  return s;
}

test('the store’s notice of an add says its key; the sender knows its own, and a host’s own add isn’t taken for one', async () => {
  const s = store();
  const notices = [];
  s.subscribe((info, meta) => notices.push(meta));
  const sender = versionSender({ store: s });
  await sender.start();
  await sender.add({ text: 'the editor’s own', kind: 'auto', reason: 'pause' });
  await s.add({ text: 'a host’s add, through editor.versions', kind: 'saved', actor: { name: 'Ana' } });
  assert.equal(notices.length, 2);
  assert.ok(notices.every(m => m.local));
  assert.equal(sender.own(notices[0].key), true);
  assert.equal(sender.own(notices[1].key), false);
  assert.equal(sender.own(null), false);
});

test('the outbox survives a reload: sent on the next load with its original at, base, and key', async () => {
  const kv = memoryStore(), c = clock('2026-12-24T12:00:00Z'), s = server();
  const page1 = versionSender({ store: s, now: c.now, persist: persistentOutbox({ key: 'doc', kv }) });
  await page1.start();
  const first = await page1.add({ text: 'one', kind: 'saved', reason: 'save' });
  s.mode = 'offline';
  c.t += 60e3;
  await assert.rejects(page1.add({ text: 'two, offline', kind: 'auto', reason: 'pause' }), e => e.code === 'offline');
  c.t += 60e3;
  await assert.rejects(page1.add({ text: 'three, offline', kind: 'saved', reason: 'save' }), e => e.code === 'offline');
  await wait(0);
  const kept = await persistentOutbox({ key: 'doc', kv }).all();
  assert.deepEqual(kept.map(r => r.fields.text), ['two, offline', 'three, offline']);
  assert.equal(kept[0].base, first.version.id);
  const sentBefore = s.calls.filter(x => x.text === 'two, offline');
  page1.stop();

  // The tab is closed and opened again, an hour later, back online.
  c.t += 3600e3;
  s.mode = 'ok';
  let revived = 0;
  const page2 = versionSender({ store: s, now: c.now, persist: persistentOutbox({ key: 'doc', kv }), onRevived: n => { revived = n; } });
  await page2.start();
  assert.equal(revived, 2);
  const two = s.items.find(i => i.text === 'two, offline'), three = s.items.find(i => i.text === 'three, offline');
  assert.ok(two && three, 'both sent');
  const last = s.calls.filter(x => x.text === 'two, offline').at(-1);
  assert.equal(last.at, sentBefore[0].at, 'its original time');
  assert.equal(last.key, sentBefore[0].key, 'its original key');
  assert.equal(last.base, first.version.id, 'its original base');
  assert.equal(last.age, 3600e3 + 60e3, 'age counts from capture, across the reload');
  assert.equal(three.base, first.version.id);
  assert.ok(s.items.indexOf(two) < s.items.indexOf(three), 'oldest first');
  await wait(0);
  assert.deepEqual(await persistentOutbox({ key: 'doc', kv }).all(), [], 'sent: gone from the kept outbox');
  // A third load sends nothing again.
  const calls = s.calls.length;
  await versionSender({ store: s, now: c.now, persist: persistentOutbox({ key: 'doc', kv }) }).start();
  assert.equal(s.calls.length, calls);
});

test('the kept outbox: tries are kept, a version given up is forgotten, other documents are left alone', async () => {
  const kv = memoryStore(), c = clock(), s = server();
  const timers = [];
  const v = versionSender({ store: s, now: c.now, persist: persistentOutbox({ key: 'doc', kv }), setTimer: (fn, ms) => { timers.push(fn); return timers.length; }, clearTimer: () => {}, retry: { tries: 3, waits: [1] } });
  await v.start();
  s.mode = '500';
  await assert.rejects(v.add({ text: 'x', kind: 'auto', reason: 'pause' }), e => e.willRetry);
  await wait(0);
  assert.equal((await persistentOutbox({ key: 'doc', kv }).all())[0].tries, 1);
  await v.retry();
  await wait(0);
  assert.equal((await persistentOutbox({ key: 'doc', kv }).all())[0].tries, 2);
  await v.retry();   // the third failure gives it up
  await wait(0);
  assert.deepEqual(await persistentOutbox({ key: 'doc', kv }).all(), []);
  // A final refusal of a revived version drops it too.
  const other = persistentOutbox({ key: 'other-doc', kv });
  await other.put({ key: 'k-other', fields: { text: 'theirs', kind: 'auto' }, captured: c.t, at: new Date(c.t).toISOString(), base: null, tries: 0 });
  const mine = persistentOutbox({ key: 'doc', kv });
  await mine.put({ key: 'k-mine', fields: { text: 'mine', kind: 'saved' }, captured: c.t, at: new Date(c.t).toISOString(), base: null, tries: 0 });
  s.mode = 'forbidden';
  const v2 = versionSender({ store: s, now: c.now, persist: mine });
  await v2.start();
  await wait(0);
  assert.deepEqual(await mine.all(), []);
  assert.equal((await other.all()).length, 1, 'another document’s waiting version stays');
  assert.equal(await other.clear({ prefix: 'other' }), 1);
});

test('the outbox option and its words', () => {
  const host = { list() {}, read() {}, add() {}, key: 'site:essays/x' };
  assert.equal(resolveVersions({ versions: host }).outbox, true);
  assert.equal(resolveVersions({ versions: host }).key, 'site:essays/x');
  assert.equal(resolveVersions({ versions: { store: host, outbox: false } }).outbox, false);
  assert.equal(resolveVersions({ versions: { store: { list() {}, read() {}, add() {} } }, storageKey: 'kr:x' }).key, 'kr:x');
  assert.equal(resolveVersions({ versions: true, storageKey: 'k' }).outbox, undefined, 'the browser store has none');
  assert.equal(troubleText(versionError('offline'), 'the site', { outbox: 'browser' }), 'Can’t reach the site: versions are kept in this browser until you’re back online.');
  assert.match(troubleText(Object.assign(new Error('500'), { willRetry: true }), 'the site', { outbox: 'browser' }), /kept in this browser and will be tried again/);
  assert.throws(() => persistentOutbox({}), /key/);
});

// ---------- Export names its version ----------

test('an export names its version, or says the changes are unsaved', () => {
  const info = { id: 'v-123', at: '2026-12-24T14:02:30.000Z', kind: 'saved', name: 'sent out' };
  const same = versionNote({ text: 'Words.', latest: { id: 'v-123', text: 'Words.', info } });
  assert.equal(same.label, 'the saved version of 2026-12-24 14:02 UTC, “sent out”');
  assert.equal(same.unsaved, false);
  assert.equal(same.id, 'v-123');
  assert.equal(versionNote({ text: 'Words.', latest: { text: 'Words.', info: { id: 'a', at: info.at, kind: 'auto' } } }).label, 'the automatic version of 2026-12-24 14:02 UTC');
  const changed = versionNote({ text: 'Words, changed.', latest: { id: 'v-123', text: 'Words.', info } });
  assert.equal(changed.label, 'unsaved changes since the version of 2026-12-24 14:02 UTC');
  assert.equal(changed.unsaved, true);
  assert.equal(versionNote({ text: 'x', latest: { id: null, text: null, info: null } }).label, 'unsaved changes');
  const at = new Date('2026-12-24T15:00:00Z');
  assert.equal(markdownWithVersion('Text.', same, { at }), 'Text.\n\n<!-- Exported from draft.inator, 2026-12-24 15:00 UTC: the saved version of 2026-12-24 14:02 UTC, “sent out” (version v-123). -->\n');
  assert.equal(markdownWithVersion('Text.\n', changed, { at }), 'Text.\n\n<!-- Exported from draft.inator, 2026-12-24 15:00 UTC: unsaved changes since the version of 2026-12-24 14:02 UTC. -->\n');
  assert.equal(markdownWithVersion('Text.', null), 'Text.', 'versions off: the text exactly');
  assert.doesNotMatch(markdownWithVersion('x', { label: 'the saved version, “a --> b”' }).slice(0, -5), /-->(?!\n)/, 'a name can’t end the comment early');
  const html = standaloneHTML({ article: '<p>x</p>', at, version: same });
  assert.match(html, /<meta name="draft-inator-version" content="the saved version of 2026-12-24 14:02 UTC, “sent out”">/);
  assert.match(html, /<meta name="draft-inator-version-id" content="v-123">/);
  assert.match(html, /Exported from draft\.inator, 2026-12-24 15:00 UTC, from the saved version of 2026-12-24 14:02 UTC, “sent out”\./);
  const plain = standaloneHTML({ article: '<p>x</p>', at });
  assert.doesNotMatch(plain, /draft-inator-version/);
  assert.match(plain, /Exported from draft\.inator, 2026-12-24 15:00 UTC\.<\/p>/);
  assert.match(standaloneHTML({ article: 'x', at, version: { label: 'a "quoted" <name>' } }), /content="a &quot;quoted&quot; &lt;name&gt;"/);
});

// ---------- The list, in the inator style (Randal, 24 Dec 2026): select all, ranges, Export, and Import ----------

test('select all: all, then none, then the selection from before; indeterminate when some are selected', () => {
  const visible = ['a', 'b', 'c', 'd'];
  const S = (...x) => new Set(x);
  assert.equal(headerState(S(), visible), 'none');
  assert.equal(headerState(S('b'), visible), 'some');
  assert.equal(headerState(S('a', 'b', 'c', 'd'), visible), 'all');
  assert.equal(headerState(S('a'), []), 'none', 'no rows shown');
  let r = cycleSelectAll({ selected: S('b', 'd'), visible });
  assert.deepEqual([...r.selected].sort(), visible, 'first click: all');
  assert.equal(r.state, 'all');
  r = cycleSelectAll({ selected: r.selected, visible, memo: r.memo });
  assert.deepEqual([...r.selected], [], 'second click: none');
  assert.equal(r.state, 'none');
  r = cycleSelectAll({ selected: r.selected, visible, memo: r.memo });
  assert.deepEqual([...r.selected].sort(), ['b', 'd'], 'third click: back to what you had');
  assert.equal(r.state, 'some');
  assert.equal(r.memo, null, 'and the cycle starts again');
  r = cycleSelectAll({ selected: r.selected, visible, memo: r.memo });
  assert.equal(r.state, 'all', 'a fourth click is a first click again');
});

test('select all: from none or all it is just all and none; a change in between starts the cycle again', () => {
  const visible = ['a', 'b', 'c'];
  let r = cycleSelectAll({ selected: new Set(), visible });
  assert.equal(r.state, 'all');
  r = cycleSelectAll({ selected: r.selected, visible, memo: r.memo });
  assert.equal(r.state, 'none');
  r = cycleSelectAll({ selected: r.selected, visible, memo: r.memo });
  assert.equal(r.state, 'all', 'nothing to go back to: all again');
  r = cycleSelectAll({ selected: new Set(['a', 'b', 'c']), visible });
  assert.equal(r.state, 'none', 'all selected: the first click clears');
  // Some selected → all; then a row is unticked by hand: the next click is a first click (all), not "none".
  r = cycleSelectAll({ selected: new Set(['a']), visible });
  const handEdited = new Set(r.selected); handEdited.delete('c');
  r = cycleSelectAll({ selected: handEdited, visible, memo: r.memo });
  assert.equal(r.state, 'all');
});

test('select all: rows hidden by the filter keep their selection', () => {
  const r = cycleSelectAll({ selected: new Set(['hidden', 'a']), visible: ['a', 'b'] });
  assert.deepEqual([...r.selected].sort(), ['a', 'b', 'hidden']);
  const r2 = cycleSelectAll({ selected: r.selected, visible: ['a', 'b'], memo: r.memo });
  assert.deepEqual([...r2.selected], ['hidden'], 'none of the rows shown; the hidden one stays');
  const r3 = cycleSelectAll({ selected: r2.selected, visible: ['a', 'b'], memo: r2.memo });
  assert.deepEqual([...r3.selected].sort(), ['a', 'hidden']);
});

test('range select (Shift-click, Shift+arrow) and the footer', () => {
  const order = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual([...rangeSelect(order, 'b', 'd', new Set(['a']))].sort(), ['a', 'b', 'c', 'd']);
  assert.deepEqual([...rangeSelect(order, 'd', 'b', new Set())].sort(), ['b', 'c', 'd'], 'either way');
  assert.deepEqual([...rangeSelect(order, 'b', 'c', new Set(order), { on: false })].sort(), ['a', 'd', 'e'], 'unticking a range');
  assert.deepEqual([...rangeSelect(order, 'gone', 'c', new Set())], ['c'], 'no anchor: just that row');
  assert.equal(listFooter({ shown: 12, total: 40, selected: 3 }), '1–12 of 40 · 3 selected');
  assert.equal(listFooter({ shown: 0, total: 40 }), '0 of 40 · 0 selected');
  assert.equal(listFooter({ shown: 0, total: 0 }), 'No versions');
});

test('Export then Import: the versions JSON round-trips, unknown fields kept; exact duplicates skipped', async () => {
  const c = clock(), a = store({ now: c.now });
  await a.add({ text: 'One.', key: 'k1' });
  c.t += 60e3;
  await a.add({ text: 'Two.', kind: 'saved', name: 'sent' });
  // A version from another tool, with fields this editor doesn't know, at the top level and nested.
  await a.import([{ id: 'ext-1', at: '2026-12-24T09:00:00.000Z', kind: 'auto', text: 'From elsewhere.', reviewer: 'Ana', meta: { colour: 'teal', n: [1, 2] } }]);
  const all = await collectVersions(a);
  assert.equal(all.length, 3);
  const ext = all.find(v => v.id === 'ext-1');
  assert.equal(ext.reviewer, 'Ana', 'export keeps a field the store doesn’t know');
  assert.deepEqual(ext.meta, { colour: 'teal', n: [1, 2] });
  // Export the selection (two of three), or everything when nothing is selected.
  assert.deepEqual(exportChoice(all, ['ext-1']).map(v => v.id), ['ext-1']);
  assert.equal(exportChoice(all).length, 3);
  const json = JSON.stringify(versionsFile({ key: 'doc', title: 'Masks', versions: all, now: c.t }));
  const parsed = parseVersionsFile(json);
  assert.deepEqual(parsed.versions, JSON.parse(json).versions, 'reading the file changes nothing in it');
  // Into a fresh store and out again: the same records, unknown fields and all.
  const b = store({ now: c.now });
  assert.deepEqual(await importInto(b, planLoad(await collectVersions(b), parsed.versions).add), { added: 3, skipped: 0, kept: 3 });
  const again = await collectVersions(b);
  const strip = v => { const { n, ...rest } = v; return rest; };
  assert.deepEqual(again.map(strip), all.map(strip), 'a second export is the first, field for field');
  assert.equal(JSON.stringify(versionsFile({ key: 'doc', title: 'Masks', versions: again, now: c.t })), json, 'and the file is byte for byte the same');
  // The same file again: nothing added. The same versions under other ids (another browser's export): skipped as exact duplicates.
  assert.equal(planLoad(again, parsed.versions).add.length, 0);
  const renamed = parsed.versions.map((v, i) => ({ ...v, id: 'other-' + i, key: undefined }));
  const plan = planLoad(again, renamed);
  assert.equal(plan.add.length, 0, 'same time and same text: an exact duplicate');
  assert.equal(plan.skip.length, 3);
  const changed = { ...renamed[0], text: renamed[0].text + ' Edited.' };
  assert.equal(planLoad(again, [changed]).add.length, 1, 'a different text at the same time is a different version');
});

test('Import into a store without import(): through add(), oldest first, duplicates by key skipped', async () => {
  const added = [];
  const host = {
    list: async () => ({ items: [], more: false }), read: async () => ({}),
    add: async v => { if (added.some(x => x.key != null && x.key === v.key)) return { version: {}, duplicate: true }; added.push(v); return { version: { id: 'v' + added.length } }; }
  };
  const r = await importInto(host, [
    { at: '2026-12-24T11:00:00Z', text: 'Later.', kind: 'saved', name: 'sent', key: 'k2' },
    { at: '2026-12-24T10:00:00Z', text: 'Earlier.', key: 'k1' },
    { at: '2026-12-24T12:00:00Z', text: 'Again.', key: 'k1' }
  ]);
  assert.deepEqual(r, { added: 2, skipped: 1, kept: 2 });
  assert.deepEqual(added.map(v => v.text), ['Earlier.', 'Later.'], 'oldest first');
  assert.equal(added[1].kind, 'saved'); assert.equal(added[1].name, 'sent'); assert.equal(added[1].at, '2026-12-24T11:00:00Z');
});

test('Download then Load keeps who made a version and where its stretches came from (actor and sources)', async () => {
  const c = clock(), a = store({ now: c.now });
  const ada = { id: 'ada', name: 'Ada Quinn', kind: 'human' }, model = { id: 'm1', name: 'A model', kind: 'model' };
  const v = await a.add({ text: 'Ada wrote this. A model suggested this.', actor: ada, sources: [{ start: 16, end: 39, actor: model }] });
  const records = await collectVersions(a);
  const file = parseVersionsFile(JSON.stringify(versionsFile({ key: 'doc', versions: records })));
  const b = store({ now: c.now });
  assert.equal((await b.import(file.versions)).added, 1);
  const [got] = (await b.list()).items;
  assert.equal(got.id, v.version.id);
  assert.equal(got.actor.name, 'Ada Quinn');
  assert.deepEqual(got.sources, (await a.list()).items[0].sources, 'sources come back as sources, not as an unknown field');
  const again = await collectVersions(b);
  assert.equal(again[0].extra, undefined);
  assert.deepEqual(again[0].sources, records[0].sources, 'and are exported again unchanged');
});
