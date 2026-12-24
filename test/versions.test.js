// Versions (src/editor/versions.js): the browser store's logic on an in-memory key-value store, pruning, sittings,
// automatic-version timing with a fake clock, the word comparison, and Restore's plan. The page parts (the panel,
// IndexedDB itself) need a browser; the pull request says what was checked in one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createBrowserVersions, memoryStore, prunePlan, pruneTotal, groupSittings, autoVersions, planRestore, applyReplace,
  compareVersions, lineDiff, wordDelta, resolveVersions, isVersionStore, kindLabel, changeLabel, versionError,
  DEFAULT_LIMITS, pack, unpack, versionSender, setAsideKept, SET_ASIDE_SLOW, troubleText, inWhere, FINAL_ERRORS, RETRY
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

// ---------- The editor's side: versionSender (cms.inator's review of PR #87) ----------

// A store in front of the in-memory browser store that can be offline, lose its answers, or refuse, and records
// every add it was asked for (as a server store would see them).
function serverish(opts = {}) {
  // A fixed clock near the sender's: with the real clock, pruning saw these versions as days old.
  const inner = store({ now: () => Date.parse('2026-12-23T12:00:00Z'), ...opts });
  const calls = [];
  const s = {
    where: 'the site', mode: 'ok',
    list: o => inner.list(o), read: id => inner.read(id), subscribe: fn => inner.subscribe(fn),
    async add(fields) {
      calls.push(fields);
      if (s.mode === 'offline') throw versionError('offline', 'No network.');
      if (s.mode === 'forbidden') throw versionError('forbidden', 'You were signed out.');
      const r = await inner.add(fields);
      if (s.mode === 'lost') throw versionError('offline', 'The answer was lost.');
      return r;
    },
    inner, calls
  };
  return s;
}
function sender(s, extra = {}) {
  let now = Date.parse('2026-12-23T10:00:00Z'), k = 0, sit = 's1';
  const said = { paused: [], elsewhere: [] };
  const v = versionSender({
    store: s, now: () => now, newKey: () => 'k' + ++k, sitting: () => sit,
    onPause: e => said.paused.push(e.code), onElsewhere: i => said.elsewhere.push(i.id), ...extra
  });
  return { v, said, tick: (ms = 60_000) => { now += ms; }, newSitting: id => { sit = id; } };
}

test('versionSender: an offline version keeps its base, time, and key, and goes first when back', async () => {
  const s = serverish(), { v, tick } = sender(s);
  const a = await v.add({ text: 'one', kind: 'auto', reason: 'pause' });
  tick();
  s.mode = 'offline';
  await assert.rejects(v.add({ text: 'two', kind: 'auto', reason: 'pause' }), e => e.code === 'offline');
  assert.equal(v.outbox.length, 1);
  const first = s.calls.at(-1);
  assert.equal(first.base, a.version.id);
  tick();
  await assert.rejects(v.add({ text: 'three', kind: 'auto', reason: 'pause' }), e => e.code === 'offline');   // waits behind it
  assert.equal(v.outbox.length, 2);
  s.mode = 'ok';
  await v.retry();
  assert.equal(v.outbox.length, 0);
  const sent = s.calls.slice(-2);
  assert.deepEqual(sent.map(c => c.text), ['two', 'three']);
  assert.equal(sent[0].base, a.version.id);   // the base it had when captured
  assert.equal(sent[0].at, first.at);
  assert.equal(sent[0].key, first.key);
  assert.equal(v.latest.text, 'three');
  assert.equal((await s.list()).items.length, 3);
});

test('versionSender: a retried text older than the newest doesn’t become the newest', async () => {
  const s = serverish(), { v, tick } = sender(s);
  await v.add({ text: 'body', kind: 'auto', reason: 'pause' });
  tick();
  s.mode = 'offline';
  await assert.rejects(v.add({ text: 'body, typed offline', kind: 'auto', reason: 'pause' }), e => e.code === 'offline');
  s.mode = 'ok';
  // Meanwhile a later version reached the store (the host's own, captured after) and this window heard it.
  tick();
  const later = await s.inner.add({ text: 'body', kind: 'restored', reason: 'restore', at: '2026-12-23T10:05:00.000Z' });
  assert.equal(await v.heard(later.version), true);
  await v.retry();
  assert.equal(v.latest.id, later.version.id);   // not moved back to the older text
  assert.equal(v.latest.text, 'body');
  const items = (await s.list()).items;
  assert.equal(items[0].id, later.version.id);    // and the store keeps it newest: `at` orders the list
  assert.equal((await s.read(items[1].id)).text, 'body, typed offline');
});

test('versionSender: a lost answer is retried with the same key, and the store adds one version', async () => {
  const s = serverish(), { v } = sender(s);
  s.mode = 'lost';
  await assert.rejects(v.add({ text: 'arrived', kind: 'auto', reason: 'pause' }), e => e.code === 'offline');
  s.mode = 'ok';
  await v.retry();
  assert.equal(s.calls.length, 2);
  assert.equal(s.calls[0].key, s.calls[1].key);
  assert.equal((await s.list()).items.length, 1);
  assert.equal(v.latest.text, 'arrived');
});

test('the browser store honours `key` and `at`', async () => {
  const s = store();
  const a = await s.add({ text: 'x', key: 'one' });
  const again = await s.add({ text: 'x', key: 'one' });
  assert.equal(again.duplicate, true);
  assert.equal(again.version.id, a.version.id);
  const b = await s.add({ text: 'y', key: 'two' });
  assert.equal((await s.add({ text: 'y changed', key: 'two' })).version.id, b.version.id);   // the key wins
  const old = await s.add({ text: 'captured earlier', at: '2000-01-01T00:00:00.000Z' });
  assert.equal(old.version.at, '2000-01-01T00:00:00.000Z');
  assert.equal((await s.list()).items[0].id, b.version.id);
  assert.equal((await s.list()).items.length, 3);
});

// A body-only host's store, as a server would keep it: every add is a version (the host's details, such as the title,
// aren't in the text, so the same body can make a second version).
function hostStore() {
  const items = [], fns = new Set();
  let n = 0;
  return {
    where: 'the site',
    async list({ limit = 50 } = {}) { const all = [...items].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)); return { items: all.slice(0, limit), more: all.length > limit }; },
    async read(id) { const v = items.find(i => i.id === id); if (!v) throw versionError('not-found'); return { ...v }; },
    async add({ text, kind = 'auto', name, at, key, base }) {
      this.lastBase = base;
      const seen = key && items.find(i => i.key === key);
      if (seen) return { version: seen, newer: null, unchanged: true };
      const v = { id: 'h' + ++n, at: at || new Date().toISOString(), kind, ...(name ? { name } : {}), text, key };
      items.push(v); for (const fn of fns) fn(v);
      return { version: v, newer: null };
    },
    subscribe(fn) { fns.add(fn); return () => fns.delete(fn); }
  };
}

test('versionSender: a version the host adds for its own details moves `latest`; another branch is only said', async () => {
  const s = hostStore();
  let pane = 'the body';
  const { v, said, tick } = sender(s, { getText: () => pane });
  s.subscribe(info => v.heard(info));
  await v.add({ text: 'the body', kind: 'auto', reason: 'pause' });
  tick();
  // The host saves a new audience: the same body, a new version in its store.
  const host = await s.add({ text: 'the body', kind: 'saved', name: 'audience changed', at: '2026-12-23T10:01:00.000Z' });
  await v.settled();
  assert.equal(v.latest.id, host.version.id);
  // The pane has moved on, and the host saves that body with a new title: still this window's text.
  pane = 'the body, edited';
  const host2 = await s.add({ text: pane, kind: 'saved', name: 'title changed', at: '2026-12-23T10:02:00.000Z' });
  await v.settled();
  assert.equal(v.latest.id, host2.version.id);
  assert.equal(v.latest.text, 'the body, edited');
  // The editor's next version names it as its base.
  tick(); tick();
  pane = 'the body, edited again';
  const next = await v.add({ text: pane, kind: 'auto', reason: 'pause' });
  assert.equal(next.moved, true);
  assert.equal(s.lastBase, host2.version.id);
  // Someone else's text: told, and `latest` stays.
  const other = await s.add({ text: 'another tab’s words', at: '2026-12-23T10:09:00.000Z' });
  await v.settled();
  assert.equal(v.latest.id, next.version.id);
  assert.deepEqual(said.elsewhere, [other.version.id]);
});

test('messages name where the store keeps versions; offline says this tab', () => {
  assert.equal(inWhere('this browser'), 'in this browser');
  assert.equal(inWhere('the site'), 'on the site');
  assert.equal(troubleText(versionError('full'), 'the site'), 'Versions aren’t being kept: there’s no room left on the site.');
  assert.equal(troubleText(versionError('full'), 'this browser'), 'Versions aren’t being kept: there’s no room left in this browser.');
  assert.equal(troubleText(versionError('offline'), 'the site'), 'Can’t reach the site: versions are kept in this tab until you’re back online.');
  assert.doesNotMatch(troubleText(versionError('offline'), 'the site'), /browser/);
  assert.equal(troubleText(versionError('forbidden', 'You were signed out'), 'the site'), 'Versions aren’t being kept: You were signed out.');
});

test('versionSender: after `forbidden`, no automatic versions for the rest of the sitting; Save still tries', async () => {
  const s = serverish(), { v, said, newSitting } = sender(s);
  s.mode = 'forbidden';
  await assert.rejects(v.add({ text: 'a', kind: 'auto', reason: 'pause' }), e => e.code === 'forbidden');
  assert.deepEqual(said.paused, ['forbidden']);
  assert.equal(v.paused, true);
  const before = s.calls.length;
  assert.deepEqual(await v.add({ text: 'ab', kind: 'auto', reason: 'timer' }), { skipped: 'forbidden' });
  assert.deepEqual(await v.add({ text: 'abc', kind: 'auto', reason: 'pause' }), { skipped: 'forbidden' });
  assert.equal(s.calls.length, before);   // nothing resent
  await assert.rejects(v.add({ text: 'abc', kind: 'saved', reason: 'save' }), e => e.code === 'forbidden');   // Save reports it
  assert.equal(s.calls.length, before + 1);
  assert.deepEqual(said.paused, ['forbidden']);   // told once
  // Signed back in: a Save that gets through ends the pause.
  s.mode = 'ok';
  await v.add({ text: 'abc', kind: 'saved', reason: 'save' });
  assert.equal(v.paused, false);
  assert.equal((await v.add({ text: 'abcd', kind: 'auto', reason: 'pause' })).skipped, undefined);
  // And a new sitting starts afresh.
  s.mode = 'forbidden';
  await assert.rejects(v.add({ text: 'abcde', kind: 'auto', reason: 'pause' }));
  assert.equal(v.paused, true);
  newSitting('s2');
  assert.equal(v.paused, false);
});

// ---------- cms.inator's second review: clocks that differ, and brief server errors ----------

// A store shared between computers, as a server keeps it: it times each version by its own clock (its now minus the
// `age` the editor sends), never the computer's `at`, and tells every subscriber of each version added.
function sharedServer(start = '2026-12-23T12:00:00Z') {
  const clock = { now: Date.parse(start) };
  const items = [], fns = new Set(), calls = [];
  let n = 0;
  const s = {
    where: 'the site', clock, calls, mode: 'ok',
    async list({ limit = 50 } = {}) { const all = [...items].sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.n - a.n); return { items: all.slice(0, limit), more: all.length > limit }; },
    async read(id) { const v = items.find(i => i.id === id); if (!v) throw versionError('not-found'); return { ...v }; },
    async add(fields) {
      calls.push({ ...fields, serverNow: clock.now });
      if (s.mode === 'offline') throw versionError('offline', 'No network.');
      if (s.mode === '500') { s.mode = 'ok'; throw new Error('500'); }
      if (s.mode === 'always500') throw new Error('500');
      if (FINAL_ERRORS.includes(s.mode)) throw versionError(s.mode, 'Refused: ' + s.mode);
      const seen = fields.key && items.find(i => i.key === fields.key);
      if (seen) return { version: { ...seen }, newer: null, unchanged: true, duplicate: true };
      return { version: s.put(fields), newer: null };
    },
    put({ text, kind = 'auto', name, base, key, age = 0 }) {
      const v = { id: 's' + ++n, n, at: new Date(clock.now - age).toISOString(), kind, ...(name ? { name } : {}), base: base ?? null, text, key };
      items.push(v);
      for (const fn of fns) fn({ ...v });
      return { ...v };
    },
    subscribe(fn) { fns.add(fn); return () => fns.delete(fn); },
    items
  };
  return s;
}
// A computer whose clock is `skew` milliseconds off the server's.
const computer = (s, skew, extra = {}) => versionSender({ store: s, now: () => s.clock.now + skew, sitting: () => 's1', ...extra });

test('versionSender: a slow clock doesn’t put an older text on top; the store’s time decides', async () => {
  const s = sharedServer();
  const a = computer(s, 0), b = computer(s, -10 * 60e3);   // B is 10 minutes slow
  const one = await a.add({ text: 'one', kind: 'auto', reason: 'pause' });   // 12:00
  await b.start();
  assert.equal(b.latest.id, one.version.id);
  s.clock.now += 5 * 60e3;                                                     // 12:05, though B thinks 11:55
  const two = await b.add({ text: 'one two', kind: 'auto', reason: 'pause' });
  assert.equal(s.calls.at(-1).at, '2026-12-23T11:55:00.000Z');                 // B's own clock, sent as it is
  assert.equal(s.calls.at(-1).age, 0);
  assert.equal(two.version.at, '2026-12-23T12:05:00.000Z');                    // stored by the server's
  assert.equal(two.moved, true);
  assert.equal(b.latest.id, two.version.id);
  assert.equal(b.latest.text, 'one two');
  assert.equal((await s.list()).items[0].id, two.version.id);
  s.clock.now += 60e3;
  await b.add({ text: 'one two three', kind: 'auto', reason: 'pause' });
  assert.equal(s.calls.at(-1).base, two.version.id);                           // the right base next time
});

test('versionSender: with a fast clock, a version the server adds for the details is still heard', async () => {
  const s = sharedServer();
  const b = computer(s, 10 * 60e3);   // B is 10 minutes fast
  s.subscribe(info => b.heard(info));
  const mine = await b.add({ text: 'the body', kind: 'auto', reason: 'pause' });
  assert.equal(mine.version.at, '2026-12-23T12:00:00.000Z');
  assert.equal(b.latest.at, Date.parse('2026-12-23T12:00:00Z'));              // the store's time, not B's 12:10
  s.clock.now += 5 * 60e3;
  const title = s.put({ text: 'the body', kind: 'saved', name: 'title changed' });   // 12:05 on the server
  await b.settled();
  assert.equal(b.latest.id, title.id);
  s.clock.now += 60e3;
  await b.add({ text: 'the body, edited', kind: 'auto', reason: 'pause' });
  assert.equal(s.calls.at(-1).base, title.id);
});

test('versionSender: `age` is recomputed on every retry, so a late version keeps its place by the server’s clock', async () => {
  const s = sharedServer();
  const b = computer(s, -7 * 60e3);   // and B's clock is wrong, too
  await b.add({ text: 'one', kind: 'auto', reason: 'pause' });
  s.clock.now += 60e3;
  s.mode = 'offline';
  await assert.rejects(b.add({ text: 'one, offline', kind: 'auto', reason: 'pause' }), e => e.code === 'offline');   // 12:01
  s.clock.now += 60e3;
  s.mode = 'ok';
  const later = s.put({ text: 'one', kind: 'saved', name: 'host’s' });       // 12:02, on the server
  await b.heard(later);
  s.clock.now += 3 * 60e3;                                                     // back online at 12:05
  await b.retry();
  const [first, again] = s.calls.slice(-2);
  assert.equal(first.key, again.key);
  assert.equal(first.at, again.at);
  assert.equal(first.age, 0);
  assert.equal(again.age, 4 * 60e3);
  const late = s.items.find(i => i.text === 'one, offline');
  assert.equal(late.at, '2026-12-23T12:01:00.000Z');                            // when it was written, by the server's clock
  assert.equal(b.latest.id, later.id);                                         // not moved back to the older text
  assert.equal((await s.list()).items[0].id, later.id);
});

test('the browser store keeps `at` (one clock), and uses `age` only when `at` is missing', async () => {
  let t = Date.parse('2026-12-23T12:00:00Z');
  const s = store({ now: () => t });
  assert.equal((await s.add({ text: 'a', at: '2026-12-23T11:00:00.000Z', age: 5000 })).version.at, '2026-12-23T11:00:00.000Z');
  assert.equal((await s.add({ text: 'b', age: 60e3 })).version.at, '2026-12-23T11:59:00.000Z');
});

// A fake timer: the retry the sender asked for, run by hand.
function timers() {
  const q = [];
  return { q, setTimer: (fn, ms) => { const h = { fn, ms }; q.push(h); return h; }, clearTimer: h => { const i = q.indexOf(h); if (i >= 0) q.splice(i, 1); },
    async run() { const h = q.shift(); h.fn(); } };
}

test('versionSender: a brief server error on a retry doesn’t lose the waiting version; it is kept once', async () => {
  const s = sharedServer(), tm = timers(), gaveUp = [];
  const b = computer(s, 0, { setTimer: tm.setTimer, clearTimer: tm.clearTimer, onGiveUp: (e, entry) => gaveUp.push([e.message, entry.fields.text]) });
  s.mode = 'offline';
  await assert.rejects(b.add({ text: 'written offline', kind: 'auto', reason: 'pause' }), e => e.code === 'offline');
  assert.equal(tm.q.length, 0);                                                // offline waits for `online`
  s.mode = '500';                                                              // the first retry meets a 500…
  await b.retry();
  assert.equal(b.outbox.length, 1);                                            // …and the version is kept
  assert.equal(b.outbox[0].tries, 1);
  assert.equal(tm.q.length, 1);
  assert.equal(tm.q[0].ms, RETRY.waits[0]);                                    // tried again after a wait
  await tm.run(); await b.settled();                                           // the next succeeds
  assert.equal(b.outbox.length, 0);
  assert.deepEqual(s.items.map(i => i.text), ['written offline']);             // kept, once
  assert.equal(b.latest.text, 'written offline');
  assert.equal(new Set(s.calls.map(c => c.key)).size, 1);
  assert.deepEqual(gaveUp, []);
  assert.equal(tm.q.length, 0);
});

test('versionSender: a server error on a first send keeps the version too, and later ones wait behind it, in order', async () => {
  const s = sharedServer(), tm = timers();
  const b = computer(s, 0, { setTimer: tm.setTimer, clearTimer: tm.clearTimer });
  s.mode = '500';
  const e = await b.add({ text: 'one', kind: 'auto', reason: 'pause' }).catch(x => x);
  assert.equal(e.willRetry, true);
  assert.match(troubleText(e, 'the site'), /^Version not sent yet \(500\): it’s kept in this tab and will be tried again\.$/);
  s.mode = 'always500';
  await assert.rejects(b.add({ text: 'one two', kind: 'auto', reason: 'pause' }), x => x.willRetry === true);
  assert.deepEqual(b.outbox.map(x => x.fields.text), ['one', 'one two']);
  assert.equal(tm.q.at(-1).ms, RETRY.waits[1]);                                // the wait grows
  s.mode = 'ok';
  await tm.run(); await b.settled();
  assert.deepEqual(s.items.map(i => i.text), ['one', 'one two']);
  assert.equal(b.latest.text, 'one two');
});

test('versionSender: a version that keeps failing is given up after RETRY.tries, and the writer is told once', async () => {
  const s = sharedServer(), tm = timers(), gaveUp = [];
  const b = computer(s, 0, { setTimer: tm.setTimer, clearTimer: tm.clearTimer, onGiveUp: (e, entry) => gaveUp.push([e.message, entry.fields.text]) });
  s.mode = 'always500';
  await assert.rejects(b.add({ text: 'doomed', kind: 'auto', reason: 'pause' }));
  while (tm.q.length) { await tm.run(); await b.settled(); }
  assert.equal(s.calls.length, RETRY.tries);
  assert.equal(b.outbox.length, 0);
  assert.deepEqual(gaveUp, [['500', 'doomed']]);
  await b.retry();
  assert.equal(s.calls.length, RETRY.tries);                                    // not tried again
});

test('versionSender: a waiting version refused for good is dropped and said; forbidden is said by onPause', async () => {
  for (const code of FINAL_ERRORS) {
    const s = sharedServer(), gaveUp = [], paused = [];
    const b = computer(s, 0, { onGiveUp: e => gaveUp.push(e.code), onPause: e => paused.push(e.code) });
    s.mode = 'offline';
    await assert.rejects(b.add({ text: 'x', kind: 'saved', reason: 'save' }));
    s.mode = code;
    await b.retry();
    assert.equal(b.outbox.length, 0, code);
    assert.equal(s.calls.length, 2, code);
    assert.deepEqual(gaveUp, code === 'forbidden' ? [] : [code], code);
    assert.deepEqual(paused, code === 'forbidden' ? ['forbidden'] : [], code);
  }
  // On a first send, a final refusal is thrown to the caller and nothing waits.
  const s = sharedServer(), b = computer(s, 0);
  s.mode = 'full';
  await assert.rejects(b.add({ text: 'y', kind: 'auto', reason: 'pause' }), e => e.code === 'full' && !e.willRetry);
  assert.equal(b.outbox.length, 0);
});

// ---------- Set aside (the recovery banner): it always answers ----------
// The cause of "Set aside does nothing" after an import: the import's automatic versions (just before and just after)
// go first, one add at a time, and Set aside's version waited silently behind them. A slow or stuck earlier add left
// the banner as it was, with no word; an earlier one waiting to be retried made Set aside say "Not set aside" while its
// version stayed in the outbox and was kept later.
function asideLog(extra = {}) {
  const log = [], tm = timers();
  let forgot = 0;
  const run = add => setAsideKept({ add, forget: () => { forgot++; }, busy: m => log.push(['busy', m]), done: (m, r) => log.push(['done', m, r.ok]),
    say: m => log.push(['say', m]), setTimer: tm.setTimer, clearTimer: tm.clearTimer, ...extra });
  return { log, tm, run, forgot: () => forgot };
}
const tick = () => new Promise(r => setTimeout(r, 0));

test('Set aside answers at once, then says it is still waiting when an earlier version is stuck; kept when that ends', async () => {
  // A store whose first add (the import's automatic version) doesn't answer until released.
  let release;
  const s = createBrowserVersions({ key: 'doc', kv: memoryStore(), broadcast: false });
  const slow = { ...s, add: async f => { if (f.kind === 'auto' && !release) await new Promise(r => { release = r; }); return s.add(f); } };
  const sender = versionSender({ store: slow, sitting: () => 's1' });
  const imported = sender.add({ text: 'the imported paper', kind: 'auto', reason: 'open-file' });
  const A = asideLog();
  const aside = A.run(() => sender.add({ text: 'kept words', kind: 'set-aside', reason: 'recovered' }));
  assert.deepEqual(A.log, [['busy', 'Setting aside…']]);                      // at once, not after the queue
  await tick();
  assert.equal(A.log.length, 1);                                               // the store hasn't answered…
  assert.equal(A.tm.q.length, 1); assert.equal(A.tm.q[0].ms, SET_ASIDE_SLOW);
  await A.tm.run();                                                            // …so after a moment it says so
  assert.equal(A.log[1][0], 'done'); assert.match(A.log[1][1], /^Still setting aside: an earlier version/); assert.equal(A.log[1][2], null);
  assert.equal(A.forgot(), 0);                                                 // the kept copy stays until it is kept
  release(); await imported; await aside.done;
  assert.deepEqual(A.log[2], ['say', 'Set aside as a version.']);
  assert.equal(A.forgot(), 1);
  assert.deepEqual((await s.list()).items.map(i => i.kind), ['set-aside', 'auto']);
});

test('Set aside behind an earlier version waiting to be retried: says it will be kept then, and is, once', async () => {
  const s = sharedServer(), tm = timers();
  let aside;
  const b = computer(s, 0, { setTimer: tm.setTimer, clearTimer: tm.clearTimer,
    onAdded: (r, entry) => { if (entry.fields.kind === 'set-aside') aside?.sent(); },
    onGiveUp: (e, entry) => { if (entry.fields.kind === 'set-aside') aside?.gaveUp(e); } });
  s.mode = 'always500';                                                        // the import's version meets server errors
  await assert.rejects(b.add({ text: 'the imported paper', kind: 'auto', reason: 'open-file' }), e => e.willRetry);
  const A = asideLog({ trouble: e => troubleText(e, 'the site') });
  aside = A.run(() => b.add({ text: 'kept words', kind: 'set-aside', reason: 'recovered' }));
  await aside.done;
  assert.equal(A.log[1][0], 'done');
  assert.match(A.log[1][1], /^Set aside, but not kept yet: .* It will be kept when the earlier version is sent/);
  assert.doesNotMatch(A.log[1][1], /Not set aside/);
  assert.equal(A.forgot(), 0);
  assert.equal(b.outbox.length, 2);                                            // both wait, in order
  s.mode = 'ok';
  await tm.run(); await b.settled();
  assert.deepEqual(s.items.map(i => i.text), ['the imported paper', 'kept words']);
  assert.deepEqual(A.log.at(-1), ['say', 'Set aside as a version.']);
  assert.equal(A.forgot(), 1);
  assert.equal(A.log.filter(l => l[0] !== 'busy').length, 2);                  // each outcome said once
});

test('Set aside refused for good says why, keeps the kept copy, and an error in the page doesn’t silence it', async () => {
  const A = asideLog({ busy: () => { throw new Error('page trouble'); } });
  const aside = A.run(async () => { throw versionError('forbidden', 'Signed out.'); });
  await aside.done;
  assert.equal(A.log.length, 1);
  assert.equal(A.log[0][0], 'done'); assert.match(A.log[0][1], /^Not set aside: Versions aren’t being kept: Signed out\. Your kept changes stay/);
  assert.equal(A.log[0][2], false);
  assert.equal(A.forgot(), 0);
  assert.equal(A.tm.q.length, 0);                                              // no "still waiting" after the answer
});

test('Set aside with a store that answers: kept, the copy forgotten, no waiting message', async () => {
  const s = store(), sender = versionSender({ store: s });
  const A = asideLog();
  await A.run(() => sender.add({ text: 'kept words', kind: 'set-aside', reason: 'recovered' })).done;
  assert.deepEqual(A.log, [['busy', 'Setting aside…'], ['done', 'Set aside as a version.', true]]);
  assert.equal(A.forgot(), 1); assert.equal(A.tm.q.length, 0);
});
