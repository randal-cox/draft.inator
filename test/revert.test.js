// Revert (src/editor/revert.js): which version it goes back to, when it is dimmed, its steps, and its words; and the
// File option that turns it on (file-menu.js) and the pruning rule that keeps what it set aside (versions.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { revertTargets, revertState, planRevert, revertWhen, revertQuestion, REVERT_NAMED_LIMIT } from '../src/editor/revert.js';
import { resolveFileMenu } from '../src/editor/file-menu.js';
import { prunable, memoryStore, createBrowserVersions, VERSION_REASONS } from '../src/editor/versions.js';
import { applyReplace } from '../src/editor/versions.js';

const at = m => new Date(Date.UTC(2026, 11, 26, 10, m)).toISOString();
const v = (id, m, kind = 'auto', extra = {}) => ({ id, at: at(m), kind, reason: 'pause', ...extra });

test('last save: the newest saved version, named or not; automatic and restored ones never count', () => {
  const list = [v('a5', 50, 'restored'), v('a4', 40), v('s3', 30, 'saved'), v('s2', 20, 'saved', { name: 'sent out' }), v('a1', 10)];
  assert.equal(revertTargets(list).last.id, 's3');
  assert.equal(revertTargets(list.slice().reverse()).last.id, 's3', 'any order: newest by time');
  assert.equal(revertTargets([v('n', 30, 'saved', { name: 'x' }), v('s', 20, 'saved')]).last.id, 'n', 'a named save is a save');
  assert.equal(revertTargets([v('a', 10), v('r', 20, 'restored')]).last, null, 'nothing saved: no target');
  assert.equal(revertTargets([]).last, null);
  assert.equal(revertTargets(null).last, null);
});

test('named versions: newest first, of any kind, at most five, then "more"', () => {
  const named = Array.from({ length: 7 }, (_, i) => v('n' + i, i * 5, i % 2 ? 'saved' : 'auto', { name: 'v' + i }));
  const t = revertTargets([...named, v('plain', 60, 'saved'), v('blank', 61, 'saved', { name: '  ' })]);
  assert.equal(REVERT_NAMED_LIMIT, 5);
  assert.deepEqual(t.named.map(x => x.id), ['n6', 'n5', 'n4', 'n3', 'n2']);
  assert.equal(t.more, true);
  assert.equal(t.last.id, 'blank', 'a blank name is no name, but it is still the last save');
  const few = revertTargets(named.slice(0, 5));
  assert.equal(few.named.length, 5);
  assert.equal(few.more, false, 'exactly five: no More…');
  assert.equal(revertTargets(named, { limit: 2 }).named.length, 2);
});

test('versions in Recently deleted never count', () => {
  const t = revertTargets([v('s2', 20, 'saved', { name: 'gone', deletedAt: at(25) }), v('s1', 10, 'saved')]);
  assert.equal(t.last.id, 's1');
  assert.deepEqual(t.named, []);
});

test('dimmed: no target, its text still being read, or the text already matching it', () => {
  const target = v('s', 10, 'saved');
  assert.deepEqual(revertState({ target: null, current: 'x' }), { enabled: false, why: 'none' });
  assert.deepEqual(revertState({ target, targetText: null, current: 'x' }), { enabled: false, why: 'reading' });
  assert.deepEqual(revertState({ target, targetText: 'same', current: 'same' }), { enabled: false, why: 'same' });
  assert.deepEqual(revertState({ target, targetText: 'old', current: 'new' }), { enabled: true, why: null });
  assert.deepEqual(revertState({ target, targetText: '', current: 'typed' }), { enabled: true, why: null }, 'an empty saved text is a target');
  assert.deepEqual(revertState({ target, targetText: 'a ', current: 'a' }).enabled, true, 'spacing is part of the source');
  assert.deepEqual(revertState(), { enabled: false, why: 'none' });
});

test('the steps: keep what is there (before-revert), replace it all, then a restored version (revert)', () => {
  const steps = planRevert({ current: 'mine, typed since', target: { id: 's1', text: 'as saved' } });
  assert.deepEqual(steps, [
    { add: { text: 'mine, typed since', kind: 'auto', reason: 'before-revert' } },
    { replace: { start: 0, end: 17, text: 'as saved' } },
    { add: { text: 'as saved', kind: 'restored', reason: 'revert', restoredFrom: 's1' } }
  ]);
  assert.equal(applyReplace('mine, typed since', steps[1].replace), 'as saved');
  assert.ok(VERSION_REASONS.includes('before-revert') && VERSION_REASONS.includes('revert'));
});

test('what a Revert kept is never pruned', () => {
  assert.equal(prunable({ kind: 'auto', reason: 'before-revert' }), false);
  assert.equal(prunable({ kind: 'auto', reason: 'pause' }), true);
});

test('the confirm says when, and that nothing is lost', () => {
  const now = Date.parse('2026-12-26T18:00:00');
  const today = new Date('2026-12-26T14:32:00').toISOString();
  const time = new Date(today).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  assert.equal(revertWhen(today, { now }), time);
  // As the Versions list writes it (whenLabel): no leading zero on the hour (Randal, 26 Dec 2026: "06:46 PM").
  const us = { now, locale: 'en-US' };
  assert.equal(revertWhen(new Date('2026-12-24T18:46:00').toISOString(), us), 'Dec 24, 6:46 PM');
  assert.equal(revertQuestion({ at: new Date('2026-12-24T18:46:00').toISOString(), kind: 'saved' }, us).question,
    'Revert to the version saved on Dec 24, 6:46 PM?');
  assert.equal(revertQuestion({ at: new Date('2026-12-25T09:05:00').toISOString(), kind: 'saved' }, us).question,
    'Revert to the version saved yesterday at 9:05 AM?');
  assert.equal(revertQuestion({ at: today, kind: 'saved' }, us).question, 'Revert to the version saved at 2:32 PM?');
  assert.equal(revertWhen(new Date('2026-12-25T09:05:00').toISOString(), us), 'Yesterday, 9:05 AM');
  assert.deepEqual(revertQuestion({ at: today, kind: 'saved' }, { now }), {
    question: `Revert to the version saved at ${time}?`,
    note: 'Your changes since then are kept as a version you can go back to.'
  });
  assert.equal(revertQuestion({ at: today, kind: 'saved', name: 'sent out' }, { now }).question, `Revert to “sent out”, saved at ${time}?`);
  assert.equal(revertQuestion({ at: today, kind: 'auto', name: 'draft' }, { now }).question, `Revert to “draft”, kept at ${time}?`);
  const before = new Date('2026-12-24T09:05:00').toISOString();
  assert.match(revertQuestion({ at: before, kind: 'saved' }, { now }).question, /^Revert to the version saved on .*24.*, .*\?$/);
  assert.match(revertWhen(new Date('2025-03-01T09:05:00').toISOString(), { now }), /2025/, 'another year names it');
  assert.equal(revertWhen('nonsense'), 'an unknown time');
});

test('File → Revert: on with versions (a host store too, with save: false); off without; false takes it out; a function wins', () => {
  const store = { list: async () => ({ items: [] }), read: async () => ({}), add: async () => ({}) };
  assert.equal(resolveFileMenu({}).revert, false, 'no versions, nothing to revert to: absent');
  assert.equal(resolveFileMenu({ save: async () => 'ok' }).revert, false, 'a host save alone keeps no versions');
  assert.equal(resolveFileMenu({ versions: {} }).revert, true);
  assert.equal(resolveFileMenu({ versions: store, file: { save: false } }).revert, true, 'the host owns saving: its store’s versions');
  assert.equal(resolveFileMenu({ versions: {}, file: { revert: false } }).revert, false);
  assert.equal(resolveFileMenu({ file: { revert: true } }).revert, false, 'true alone can’t make versions');
  const fn = () => {};
  assert.equal(resolveFileMenu({ file: { revert: fn } }).revert, fn);
});

test('with the browser store: a save, more typing, then Revert’s steps leave both texts in the list', async () => {
  let t = Date.parse('2026-12-26T10:00:00Z');
  const store = createBrowserVersions({ key: 'doc', kv: memoryStore(), now: () => (t += 1000), compress: false, broadcast: false });
  await store.add({ text: 'first draft', kind: 'saved', reason: 'save' });
  await store.add({ text: 'first draft, named', kind: 'saved', reason: 'save', name: 'sent out' });
  await store.add({ text: 'first draft, named, and more', kind: 'auto', reason: 'pause' });
  const { last, named } = revertTargets((await store.list()).items);
  assert.equal((await store.read(last.id)).text, 'first draft, named');
  assert.deepEqual(named.map(x => x.name), ['sent out']);
  const current = 'first draft, named, and more, typed since';
  for (const s of planRevert({ current, target: { id: last.id, text: (await store.read(last.id)).text } })) if (s.add) await store.add(s.add);
  const items = (await store.list()).items;
  assert.equal(items[0].kind, 'restored');
  assert.equal(items[0].restoredFrom, last.id);
  assert.equal(items[1].reason, 'before-revert');
  assert.equal((await store.read(items[1].id)).text, current);
  assert.equal(revertTargets(items).last.id, last.id, 'Revert again goes back to the same save, not to what Revert made');
});
