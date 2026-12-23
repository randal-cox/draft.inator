// Versions (src/editor/versions.js): the browser store's logic on an in-memory key-value store, pruning, sittings,
// automatic-version timing with a fake clock, the word comparison, and Restore's plan. The page parts (the panel,
// IndexedDB itself) need a browser; the pull request says what was checked in one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createBrowserVersions, memoryStore, prunePlan, pruneTotal, groupSittings, autoVersions, planRestore, applyReplace,
  compareVersions, lineDiff, wordDelta, resolveVersions, isVersionStore, kindLabel, changeLabel, versionError,
  DEFAULT_LIMITS, pack, unpack
} from '../src/editor/versions.js';

const H = 3600e3, D = 24 * H;
const store = (opts = {}) => createBrowserVersions({ key: 'doc', kv: memoryStore(), broadcast: false, ...opts });

test('add, list (newest first), and read give back the exact text', async () => {
  let t = Date.parse('2026-12-24T10:00:00Z');
  const s = store({ now: () => t });
  const text1 = 'One two three.\n\n  Spacing  kept\texactly.  \n';
  const a = await s.add({ text: text1, reason: 'pause' });
  t += 60e3;
  const b = await s.add({ text: text1 + 'More words here.', kind: 'saved', base: a.version.id });
  assert.equal(b.newer, null);
  const { items, more } = await s.list();
  assert.deepEqual(items.map(v => v.id), [b.version.id, a.version.id]);
  assert.equal(more, false);
  assert.equal(items[0].kind, 'saved');
  assert.equal(items[0].reason, 'save');
  assert.equal(items[0].base, a.version.id);
  assert.equal(items[0].added, 3);
  assert.equal(items[0].removable, true);
  assert.equal(items[0].actor, null);   // the browser store never claims who wrote
  assert.equal((await s.read(a.version.id)).text, text1);
  const older = await s.list({ before: b.version.id });
  assert.deepEqual(older.items.map(v => v.id), [a.version.id]);
  const one = await s.list({ limit: 1 });
  assert.equal(one.more, true);
});

test('identical text makes no second version; Save marks the newest instead; Restore always adds', async () => {
  const s = store();
  const a = await s.add({ text: 'Same words.' });
  const again = await s.add({ text: 'Same words.' });
  assert.equal(again.unchanged, true);
  assert.equal(again.version.id, a.version.id);
  const saved = await s.add({ text: 'Same words.', kind: 'saved' });
  assert.equal(saved.version.id, a.version.id);
  assert.equal(saved.version.kind, 'saved');
  const named = await s.add({ text: 'Same words.', kind: 'saved', name: 'sent to Christopher' });
  assert.equal(named.version.id, a.version.id);
  assert.equal(named.version.name, 'sent to Christopher');
  const other = await s.add({ text: 'Same words.', kind: 'saved', name: 'another name' });
  assert.notEqual(other.version.id, a.version.id);   // two names for one text: both kept
  const restored = await s.add({ text: 'Same words.', kind: 'restored', restoredFrom: a.version.id });
  assert.equal(restored.unchanged, undefined);
  assert.equal(restored.version.restoredFrom, a.version.id);
  assert.equal((await s.list()).items.length, 3);
});

test('a whitespace-only change still makes a version, marked as spacing', async () => {
  const s = store();
  await s.add({ text: 'Words here.' });
  const b = await s.add({ text: 'Words  here.' });
  assert.equal(b.unchanged, undefined);
  assert.equal(b.version.spacing, true);
  assert.equal(changeLabel(b.version), 'only spacing changed');
});

test('another window’s newer version comes back as `newer`; nothing conflicts', async () => {
  const kv = memoryStore();
  const one = createBrowserVersions({ key: 'doc', kv, broadcast: false });
  const two = createBrowserVersions({ key: 'doc', kv, broadcast: false });
  const a = await one.add({ text: 'start' });
  const b = await two.add({ text: 'from two', base: a.version.id });
  const c = await one.add({ text: 'from one', base: a.version.id });
  assert.equal(c.newer.id, b.version.id);
  assert.equal((await one.list()).items.length, 3);
});

test('rename, remove, and not-found', async () => {
  const s = store();
  const a = await s.add({ text: 'first' });
  await s.add({ text: 'second' });
  assert.equal((await s.rename(a.version.id, '  before the reviewers  ')).name, 'before the reviewers');
  assert.equal((await s.rename(a.version.id, '')).name, undefined);
  await s.remove(a.version.id);
  assert.equal((await s.list()).items.length, 1);
  await assert.rejects(s.read(a.version.id), e => e.code === 'not-found');
  await assert.rejects(s.remove(a.version.id), e => e.code === 'not-found');
});

test('keys are isolated (the host’s key may include the person); clear() and clear({ prefix })', async () => {
  const kv = memoryStore();
  const mk = key => createBrowserVersions({ key, kv, broadcast: false });
  const ann = mk('ann:essays/masks'), ann2 = mk('ann:essays/rites'), bob = mk('bob:essays/masks');
  const x = await ann.add({ text: 'Ann’s words' });
  await ann2.add({ text: 'Ann’s other essay' });
  await bob.add({ text: 'Bob’s words' });
  assert.equal((await bob.list()).items.length, 1);
  await assert.rejects(bob.read(x.version.id), e => e.code === 'not-found');
  await assert.rejects(bob.remove(x.version.id), e => e.code === 'not-found');
  assert.equal(await ann.clear(), 1);
  assert.equal((await ann.list()).items.length, 0);
  assert.equal((await ann2.list()).items.length, 1);
  assert.equal(await bob.clear({ prefix: 'ann:' }), 1);   // signing Ann out
  assert.equal((await ann2.list()).items.length, 0);
  assert.equal((await bob.list()).items.length, 1);
  assert.equal(kv.tables.text.size, 1);   // texts go with their records
});

test('subscribe hears versions added', async () => {
  const s = store(), heard = [];
  const stop = s.subscribe(v => heard.push(v.id));
  const a = await s.add({ text: 'x' });
  stop();
  await s.add({ text: 'y' });
  assert.deepEqual(heard, [a.version.id]);
});

test('texts are stored compressed and come back exactly', async () => {
  const text = 'A sentence that repeats. '.repeat(400) + 'é ü — “quotes” 😀';
  const p = await pack(text);
  assert.equal(p.enc, 'gzip');
  assert.ok(p.data.byteLength < text.length / 5);
  assert.equal(await unpack(p), text);
  assert.equal(await unpack(await pack(text, { compress: false })), text);
});

test('pruning keeps every recent version, then a sitting a day, then a week, and never named, saved, set-aside, restored, or the newest', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  const v = (id, ageH, extra = {}) => ({ id, at: new Date(now - ageH * H).toISOString(), kind: 'auto', stored: 10, ...extra });
  const infos = [
    v('new', 0.1, { sitting: 's0' }), v('recent', 5, { sitting: 's0' }),
    v('s1-last', 30, { sitting: 's1' }), v('s1-early', 31, { sitting: 's1' }),
    v('s2-named', 50, { sitting: 's2', name: 'keep me' }), v('s2-early', 51, { sitting: 's2' }),
    v('saved', 52, { sitting: 's3', kind: 'saved' }), v('aside', 53, { kind: 'set-aside' }), v('restored', 54, { kind: 'restored' }),
    v('w-late', 40 * 24, { sitting: 'a' }), v('w-early', 40 * 24 + 1, { sitting: 'b' }),
    v('w2', 60 * 24, { sitting: 'c' })
  ];
  const { remove, over } = prunePlan(infos, { now });
  assert.deepEqual(remove.sort(), ['s1-early', 's2-early', 'w-early'].sort());
  assert.equal(over, false);
  // Room: the oldest automatic versions go first; protected ones never do.
  const tight = prunePlan(infos, { now, limits: { perDocumentBytes: 60 } });
  for (const keep of ['new', 's2-named', 'saved', 'aside', 'restored']) assert.ok(!tight.remove.includes(keep), keep);
  assert.ok(tight.remove.includes('w2') && tight.remove.includes('w-late'));
  assert.equal(tight.over, false);
  // Still over with only protected versions left: say so.
  assert.equal(prunePlan(infos, { now, limits: { perDocumentBytes: 1 } }).over, true);
  // Named versions survive any pruning.
  const all = prunePlan(infos, { now, limits: { keepAllHours: 0, keepSittingsDays: 0, keepWeekly: false, maxVersions: 0 } });
  assert.ok(!all.remove.includes('s2-named'));
  assert.ok(!all.remove.includes('new'));
  // Limits are the host's to raise (Randal).
  assert.deepEqual(prunePlan(infos, { now, limits: { keepAllHours: 24 * 365 } }).remove, []);
});

test('pruning across documents keeps each document’s newest', () => {
  const v = (id, doc, at, extra = {}) => ({ id, doc, at: new Date(at).toISOString(), kind: 'auto', stored: 10, ...extra });
  const all = [v('a1', 'a', 1), v('a2', 'a', 5), v('b1', 'b', 2), v('b2', 'b', 3, { name: 'n' }), v('b3', 'b', 6)];
  assert.deepEqual(pruneTotal(all, 30).remove, ['a1', 'b1']);
  assert.equal(pruneTotal(all, 1).over, true);
  assert.deepEqual(pruneTotal(all, 1000).remove, []);
});

test('the store prunes as it adds, and refuses automatic versions when a document is out of room', async () => {
  let t = Date.parse('2026-12-01T00:00:00Z');
  const s = store({ now: () => t, compress: false, limits: { keepAllHours: 1, keepSittingsDays: 0, keepWeekly: false } });
  await s.add({ text: 'named one', kind: 'saved', name: 'n' });
  for (let i = 0; i < 5; i++) { t += 2 * H; await s.add({ text: 'auto ' + i }); }
  const kinds = (await s.list()).items.map(v => v.name || v.kind);
  assert.deepEqual(kinds, ['auto', 'n']);   // the old automatic ones went; the named one and the newest stayed
  const small = store({ compress: false, limits: { perDocumentBytes: 30 } });
  await small.add({ text: 'x'.repeat(20), kind: 'saved' });
  await assert.rejects(small.add({ text: 'y'.repeat(20) }), e => e.code === 'full');
  const r = await small.add({ text: 'z'.repeat(20), kind: 'saved' });   // Save still tries, and says it's full
  assert.equal(r.full, true);
  assert.equal(DEFAULT_LIMITS.perDocumentBytes, 20 * 1024 * 1024);
});

test('sittings group the list; named and saved versions are notable', () => {
  const v = (id, at, sitting, extra = {}) => ({ id, at, sitting, kind: 'auto', added: 1, removed: 0, ...extra });
  const groups = groupSittings([
    v('c', '2026-12-24T10:40:00Z', 's2'), v('b', '2026-12-24T09:30:00Z', 's2', { kind: 'saved' }), v('a', '2026-12-23T09:00:00Z', 's1')
  ]);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0].items.map(x => x.id), ['c', 'b']);
  assert.equal(groups[0].from, '2026-12-24T09:30:00Z');
  assert.equal(groups[0].to, '2026-12-24T10:40:00Z');
  assert.equal(groups[0].added, 2);
  assert.deepEqual(groups[0].notable.map(x => x.id), ['b']);
  // Without sitting ids, a 30-minute gap starts a new one.
  const byGap = groupSittings([v('y', '2026-12-24T10:20:00Z'), v('x', '2026-12-24T10:00:00Z'), v('w', '2026-12-24T09:00:00Z')].map(x => ({ ...x, sitting: undefined })));
  assert.deepEqual(byGap.map(g => g.items.length), [2, 1]);
  assert.equal(kindLabel({ kind: 'auto', name: 'x' }), 'named');
  assert.equal(kindLabel({ kind: 'set-aside' }), 'set aside');
});

// A fake clock, so timing is tested without waiting.
function clock(start = 0) {
  let now = start, next = 1;
  const timers = new Map();
  return {
    now: () => now,
    setTimer: (fn, ms) => { const id = next++; timers.set(id, { fn, at: now + ms }); return id; },
    clearTimer: id => timers.delete(id),
    advance(ms) {
      const end = now + ms;
      for (;;) {
        const due = [...timers].filter(([, t]) => t.at <= end).sort((x, y) => x[1].at - y[1].at)[0];
        if (!due) break;
        timers.delete(due[0]); now = due[1].at; due[1].fn();
      }
      now = end;
    }
  };
}
function harness(timing) {
  const c = clock(1_000_000);
  let text = 'Start.';
  const made = [];
  let n = 0;
  const auto = autoVersions({ read: () => text, make: (reason, t) => { made.push([reason, t ?? text]); auto.made(t ?? text); }, timing, now: c.now, setTimer: c.setTimer, clearTimer: c.clearTimer, newSitting: () => 's' + ++n });
  auto.baseline(text);
  const type = (s, wait = 1000) => { const before = text; text += s; auto.changed(before); c.advance(wait); };
  return { c, auto, made, type, get text() { return text; }, set text(v) { text = v; } };
}

test('automatic versions: a pause after 20 words, not after a few', () => {
  const h = harness();
  h.type(' A few words.');
  h.c.advance(30_000);
  assert.deepEqual(h.made, []);   // under 20 words and under 2 minutes of work
  for (let i = 0; i < 5; i++) h.type(' one two three four five');
  h.c.advance(28_000);   // 29 s since the last change (type() waited 1 s)
  assert.equal(h.made.length, 0);
  h.c.advance(1000);
  assert.deepEqual(h.made.map(m => m[0]), ['pause']);
  h.c.advance(60_000);
  assert.equal(h.made.length, 1);   // nothing new: no second version
});

test('automatic versions: a pause after 2 minutes of work, even with few words', () => {
  const h = harness();
  for (let i = 0; i < 130; i++) { h.text = h.text.endsWith('x') ? h.text.slice(0, -1) : h.text + 'x'; h.auto.changed(); h.c.advance(1000); }
  if (h.text === 'Start.') { h.text += '!'; h.auto.changed(); }
  h.c.advance(30_000);
  assert.deepEqual(h.made.map(m => m[0]), ['pause']);
});

test('automatic versions: at most one every 5 minutes while typing goes on', () => {
  const h = harness();
  for (let i = 0; i < 11 * 60; i++) h.type('a', 1000);   // 11 minutes of steady typing, never pausing 30 s
  assert.deepEqual(h.made.map(m => m[0]), ['timer', 'timer']);
});

test('automatic versions: leaving, and a new sitting keeps the text as it was first', () => {
  const h = harness();
  h.type(' typed');
  h.auto.leave();
  assert.deepEqual(h.made.map(m => m[0]), ['leave']);
  h.auto.leave();
  assert.equal(h.made.length, 1);   // nothing changed since
  assert.equal(h.auto.sitting(), 's1');
  h.c.advance(31 * 60_000);
  h.text = 'Changed elsewhere.';   // e.g. Reset or a host's text, not yet a version
  h.type(' more');
  assert.equal(h.auto.sitting(), 's2');
  assert.deepEqual(h.made[1], ['sitting', 'Changed elsewhere.']);
  assert.equal(h.auto.isBig('word '.repeat(200)), true);
  assert.equal(h.auto.isBig('word '.repeat(199)), false);
});

test('automatic versions: timing is adjustable', () => {
  const h = harness({ pause: 5000, minWords: 1 });
  h.type(' hi');
  h.c.advance(5000);
  assert.deepEqual(h.made.map(m => m[0]), ['pause']);
});

test('the comparison shows insertions and deletions inside a paragraph', () => {
  const r = compareVersions('The quick brown fox jumps over the dog.', 'The slow brown fox leaps over the lazy dog.');
  assert.equal(r.blocks.length, 1);
  const b = r.blocks[0];
  assert.equal(b.type, 'changed');
  const shown = b.parts.map(p => (p.type === 'same' ? p.text : p.type === 'del' ? `[-${p.text}-]` : `{+${p.text}+}`)).join('');
  assert.equal(shown, 'The [-quick-]{+slow+} brown fox [-jumps-]{+leaps+} over the{+ lazy+} dog.');
  assert.equal(r.added, 3);
  assert.equal(r.removed, 2);
  // Reading only the kept and inserted parts gives the newer text; kept and deleted, the older.
  assert.equal(b.parts.filter(p => p.type !== 'del').map(p => p.text).join(''), 'The slow brown fox leaps over the lazy dog.');
  assert.equal(b.parts.filter(p => p.type !== 'ins').map(p => p.text).join(''), 'The quick brown fox jumps over the dog.');
});

test('the comparison keeps numbers whole and shows changed punctuation', () => {
  const r = compareVersions('It cost 12.5 dollars, then.', 'It cost 13.5 dollars; then.');
  const parts = r.blocks[0].parts;
  assert.deepEqual(parts.filter(p => p.type !== 'same').map(p => [p.type, p.text]), [['del', '12.5'], ['ins', '13.5'], ['del', ','], ['ins', ';']]);
});

test('the comparison: whole paragraphs added, removed, and moved; unchanged ones kept', () => {
  const before = 'Alpha paragraph stays put.\n\nBeta paragraph will move down.\n\nGamma goes away entirely now.\n\nDelta stays.';
  const after = 'Alpha paragraph stays put.\n\nDelta stays.\n\nBeta paragraph will move down.\n\nA brand new paragraph.';
  const r = compareVersions(before, after);
  const types = r.blocks.map(b => b.type + ':' + (b.text || '').split(' ')[0]);
  assert.ok(types.includes('moved:Beta') && types.includes('moved-from:Beta'), types.join(' '));
  assert.ok(types.includes('del:Gamma'), types.join(' '));
  assert.ok(types.includes('ins:A'), types.join(' '));
  assert.equal(r.blocks.filter(b => b.type === 'same').length, 2);
  assert.equal(r.identical, false);
});

test('the comparison: spacing only, identical, and the bounded fallback', () => {
  const sp = compareVersions('One.\n\nTwo  words.', 'One.\n\n\nTwo words.');
  assert.equal(sp.spacingOnly, true);
  assert.equal(sp.changed, 0);
  assert.ok(sp.blocks.some(b => b.spacing));
  assert.equal(compareVersions('Same.', 'Same.').identical, true);
  const big = compareVersions('a b c d e f g h', 'h g f e d c b a', { maxWork: 5 });
  assert.equal(big.simplified, true);
  assert.ok(big.blocks.some(b => b.type === 'del') && big.blocks.some(b => b.type === 'ins'));
});

test('the exact-source view: a bounded line comparison', () => {
  const r = lineDiff('a\nb\nc', 'a\nB\nc');
  assert.deepEqual(r.rows.map(x => x.kind), ['same', 'remove', 'add', 'same']);
  assert.equal(lineDiff('a\nb', 'c\nd', { maxCells: 1 }).simplified, true);
});

test('wordDelta counts words added and removed', () => {
  assert.deepEqual(wordDelta('one two three', 'one three four five'), { added: 2, removed: 1, spacing: false });
  assert.equal(wordDelta('a  b', 'a b').spacing, true);
});

test('Restore: keep the current text first, replace as one change, then a restored version', () => {
  const chosen = { id: 'v1', text: 'The old text,\nexactly.' };
  const steps = planRestore({ current: 'Newer words.', latest: { id: 'v2', text: 'Older newest.' }, chosen });
  assert.deepEqual(steps.map(s => Object.keys(s)[0]), ['add', 'replace', 'add']);
  assert.deepEqual(steps[0].add, { text: 'Newer words.', kind: 'auto', reason: 'restore' });
  const replaces = steps.filter(s => s.replace);
  assert.equal(replaces.length, 1);   // one change: one Undo step
  const restored = applyReplace('Newer words.', replaces[0].replace);
  assert.equal(restored, chosen.text);   // the exact bytes
  assert.deepEqual(steps[2].add, { text: chosen.text, kind: 'restored', reason: 'restore', restoredFrom: 'v1' });
  // The current text already the newest version: not kept twice.
  assert.deepEqual(planRestore({ current: 'X', latest: { id: 'v2', text: 'X' }, chosen }).map(s => Object.keys(s)[0]), ['replace', 'add']);
  // A second restore of the same version changes nothing in the text.
  const again = planRestore({ current: restored, latest: { id: 'v3', text: restored }, chosen });
  assert.equal(applyReplace(restored, again.find(s => s.replace).replace), restored);
});

test('Restore through a store: the replaced text is kept, and the restored version names its source', async () => {
  const s = store();
  const v1 = await s.add({ text: 'first draft' });
  await s.add({ text: 'second draft' });
  const current = 'second draft, edited';
  const latest = (await s.list({ limit: 1 })).items[0];
  const steps = planRestore({ current, latest: { id: latest.id, text: (await s.read(latest.id)).text }, chosen: { id: v1.version.id, text: (await s.read(v1.version.id)).text } });
  let text = current;
  for (const st of steps) { if (st.add) await s.add(st.add); else text = applyReplace(text, st.replace); }
  assert.equal(text, 'first draft');
  const items = (await s.list()).items;
  assert.deepEqual(items.map(v => v.kind), ['restored', 'auto', 'auto', 'auto']);
  assert.equal(items[0].restoredFrom, v1.version.id);
  assert.equal((await s.read(items[1].id)).text, current);
});

test('the versions option: off unless given; a host store; browser options', () => {
  assert.deepEqual(resolveVersions({}), { on: false });
  assert.deepEqual(resolveVersions({ storageKey: 'k' }), { on: false });   // storageKey alone makes no IndexedDB copy
  assert.deepEqual(resolveVersions({ versions: false, storageKey: 'k' }), { on: false });
  const host = { list() {}, read() {}, add() {} };
  assert.equal(isVersionStore(host), true);
  assert.equal(resolveVersions({ versions: host }).store, host);
  assert.equal(resolveVersions({ versions: { store: host, timing: { pause: 5 } } }).timing.pause, 5);
  const b = resolveVersions({ versions: true, storageKey: 'k' });
  assert.deepEqual(b.browser, { key: 'k', limits: undefined });
  const c = resolveVersions({ versions: { key: 'ann:essays/x', limits: { perDocumentBytes: 1e9 } } });
  assert.equal(c.browser.key, 'ann:essays/x');
  assert.equal(c.browser.limits.perDocumentBytes, 1e9);
  const e = versionError('conflict', 'Refused', { newer: { id: 'x' } });
  assert.equal(e.code, 'conflict');
  assert.equal(e.newer.id, 'x');
});
