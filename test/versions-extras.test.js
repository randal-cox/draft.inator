// The parts of versions beyond the list (src/editor/versions-extras.js, and the browser store's export and import):
// Find in versions, Download and Load (the file and its merge rules), Remove all, two tabs (per-tab recovery copies and
// presence over BroadcastChannel), the outbox kept across a reload (on the in-memory key-value store), and the line
// an export carries naming its version. The panel's buttons need a browser; the pull request says what was checked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserVersions, memoryStore, versionSender, versionError, troubleText, resolveVersions } from '../src/editor/versions.js';
import {
  findPattern, findMatches, snippet, searchVersions, versionsFile, parseVersionsFile, planLoad, collectVersions, removeAllVersions,
  allVersionInfo, tabId, tabDraftName, keptDraftNames, draftsToOffer, tabPresence, otherTabText, persistentOutbox, versionNote,
  markdownWithVersion, VERSIONS_FILE
} from '../src/editor/versions-extras.js';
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
