// The merge view's pure part (src/editor/merge-view.js; docs/merging.md, section 4): decisions as Undo steps, what
// holds Accept back (conflicts, the host's items, and audience changes not confirmed), cms.inator's condition on an
// answer confirming an audience change, the second round's carry-over, and the demo's stand-in for someone else's
// save. The panel itself is checked in a browser: test/browser/merge-view.check.cjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMergeModel, choicesFor, choiceDone, zoneNamesIn, readersText, changeKey, withSpacing } from '../src/editor/merge-view.js';
import { merge3, resolve } from '../src/editor/merge.js';
import { versionSender } from '../src/editor/versions.js';
import { someoneElse, demoZones } from '../demo/editor/simulate.mjs';

const P = (...paras) => paras.join('\n\n') + '\n';
const base = P('The first paragraph sets the scene. It has two sentences.', 'The second paragraph explains the method. Samples were taken weekly.', 'The third paragraph discusses limits.');
const mine = base.replace('sets the scene', 'sets the whole scene').replace('discusses limits', 'discusses its limits');
const theirs = base.replace('sets the scene', 'sets a different scene').replace('explains the method', 'describes the method');

const OPEN = '{access members}', END = '{access end}';   // the demo's parts, in draft.inator's grammar (audience.js)
const A_ = 'A paragraph everyone reads.', G_ = 'G paragraph for members only.', X_ = 'X another members paragraph.', Z_ = 'Z closing paragraph for all.';
const S_ = 'S a secret sentence.';

test('choices: the usual five; a move is a place; a deletion has no "both"; a broken marker is keep or edit', () => {
  const ids = c => choicesFor(c).map(x => x.id);
  assert.deepEqual(ids({ kind: 'edit', base: 'a', mine: 'b', theirs: 'c' }), ['mine', 'theirs', 'both', 'base', 'edit']);
  assert.deepEqual(choicesFor({ kind: 'move', base: 'a', mine: 'a', theirs: 'a2' }).map(x => x.label), ['Your place', 'Their place', 'Both places', 'Edit…']);
  assert.deepEqual(ids({ kind: 'delete-edit', base: 'a', mine: '', theirs: 'b' }), ['mine', 'theirs', 'base', 'edit']);
  assert.deepEqual(ids({ kind: 'audience', problem: 'empty', base: 'x', mine: 'x', theirs: 'x' }), ['mine', 'edit']);
  assert.equal(choiceDone('theirs'), 'took theirs');
  assert.equal(choiceDone('mine'), 'kept yours');
  assert.equal(choiceDone({ text: 'x' }), 'your own wording');
});

test('Accept waits for every conflict; each choice is one Undo step; the text is resolve()d from the decisions', () => {
  const m = createMergeModel({ base, mine, theirs });
  assert.equal(m.conflicts.length, 1);
  const id = m.conflicts[0].id;
  assert.equal(m.text(), merge3(base, mine, theirs).text, 'undecided: the writer’s words at the conflict');
  assert.deepEqual(m.gate().undecided, [id]);
  assert.equal(m.gate().ok, false);
  m.decide(id, 'theirs');
  assert.equal(m.gate().ok, true);
  assert.match(m.text(), /sets a different scene/);
  assert.match(m.text(), /describes the method/, 'their clean change is in');
  assert.match(m.text(), /discusses its limits/, 'yours is in');
  m.decide(id, { text: withSpacing(m.conflicts[0], 'The first paragraph sets our scene.') });
  assert.match(m.text(), /sets our scene\. It has/);
  assert.equal(m.undo(), true);
  assert.match(m.text(), /sets a different scene/, 'Undo takes back one choice');
  assert.equal(m.undo(), true);
  assert.equal(m.gate().ok, false, 'and the one before it');
  assert.equal(m.undo(), false);
  assert.equal(m.redo(), true);
  assert.match(m.text(), /sets a different scene/);
  m.reopen(id);
  assert.equal(m.decision(id), null);
  assert.equal(withSpacing({ mine: 'One sentence. ' }, '  New words.\n'), 'New words. ', 'the space after the sentence is kept');
  assert.equal(withSpacing({ mine: '', theirs: '\n\nA paragraph' }, 'Mine'), '\n\nMine');
  assert.equal(withSpacing({ mine: 'x ' }, '   '), '', 'nothing written: nothing put in');
  assert.throws(() => m.decide(id, 'nonsense'), TypeError);
  assert.throws(() => m.decide('c99', 'mine'), RangeError);
});

test('a clean merge still goes through the view: nothing to decide, Accept ready, and what merged listed', () => {
  const t = base.replace('explains the method', 'describes the method');
  const m = createMergeModel({ base, mine, theirs: t });
  assert.equal(m.clean, true);
  assert.equal(m.gate().ok, true);
  assert.equal(m.merged().length, 1);
  assert.equal(m.text(), mine.replace('explains the method', 'describes the method'));
});

test('resolve() says where each answer stands (settled), for the audience check', () => {
  const r = merge3(base, mine, theirs);
  const out = resolve(r, { [r.conflicts[0].id]: 'theirs' });
  assert.equal(out.settled.length, 1);
  const s = out.settled[0];
  assert.equal(out.text.slice(s.start, s.end), r.conflicts[0].regions[0].text.theirs);
});

test('audience: who reads each choice; an answer with its readers shown confirms what it changes', () => {
  const b = P(A_, OPEN, G_, X_, END, Z_);
  const my = P(A_, OPEN, G_ + ' ' + S_, X_, END, Z_);
  const th = P(A_, G_, X_, Z_);   // theirs took the markers out
  const m = createMergeModel({ base: b, mine: my, theirs: th, zones: demoZones });
  const c = m.conflicts.find(x => x.kind === 'audience');
  assert.ok(c);
  assert.deepEqual(c.zones.mine, ['members']);
  assert.deepEqual(m.readersOf(c.id, 'mine').names, [null], 'kept as yours, everyone reads it (the markers are gone)');
  assert.ok(m.unconfirmed().some(ch => /S a secret/.test(ch.text)), 'held, the secret is listed');
  // Answered without the readers shown: confirms nothing.
  m.decide(c.id, 'mine', { shown: false });
  assert.equal(m.gate().ok, false);
  assert.equal(m.gate().unconfirmed.length, 1);
  // The same answer, with the readers shown first: confirmed.
  m.undo();
  m.decide(c.id, 'mine', { shown: true });
  assert.equal(m.gate().ok, true, JSON.stringify(m.gate()));
  // Or confirmed on its own.
  m.undo();
  m.decide(c.id, 'mine');
  const ch = m.unconfirmed()[0];
  m.confirm(ch);
  assert.equal(m.isConfirmed(ch), true);
  assert.equal(m.gate().ok, true);
  m.undo();
  assert.equal(m.gate().ok, false, 'a confirmation is an Undo step too');
  // Taking theirs (G without S) puts no secret anywhere: nothing to confirm.
  m.decide(c.id, 'theirs');
  assert.equal(m.gate().ok, true);
  assert.doesNotMatch(m.text(), /secret/);
});

test('audience: a change outside an answered audience conflict needs its own confirmation', () => {
  const b = P(A_, OPEN, G_, END, Z_);
  const m = createMergeModel({ base: b, mine: P(A_, OPEN, G_ + ' ' + S_, END, Z_), theirs: P(A_, G_, Z_), zones: demoZones });
  // An answer of the person's own wording, written for no one in particular, placed in the public text: the check runs
  // on whatever the answers make.
  for (const c of m.conflicts) m.decide(c.id, 'mine', { shown: c.kind !== 'audience' });
  const g = m.gate();
  assert.equal(g.ok, false);
  assert.ok(g.unconfirmed.length >= 1);
  for (const ch of g.unconfirmed) m.confirm(ch);
  assert.equal(m.gate().ok, true);
  assert.equal(typeof changeKey(g.unconfirmed[0]), 'string');
});

test('the host’s own items hold Accept until each is resolved, and are carried into a second round', () => {
  const t = base.replace('explains the method', 'describes the method');
  const items = [{ id: 'audience', title: 'Who can read it', choices: [{ id: 'mine', label: 'Members' }, { id: 'theirs', label: 'Everyone' }] }];
  const m = createMergeModel({ base, mine, theirs: t, extraItems: items });
  assert.deepEqual(m.gate().extras, ['audience']);
  assert.equal(m.gate().ok, false);
  m.updateExtra('audience', { chosen: 'mine' });
  assert.equal(m.gate().ok, false, 'chosen is not resolved: the host says when it is');
  m.updateExtra('audience', { resolved: true, summary: 'Members only' });
  assert.equal(m.gate().ok, true);
  assert.equal(m.extras()[0].summary, 'Members only');
  assert.equal(m.updateExtra('nope', { resolved: true }), false);
  const next = createMergeModel({ base, mine, theirs: t + '\nMore.\n', previous: m });
  assert.equal(next.extras()[0].resolved, true);
  assert.equal(items[0].resolved, undefined, 'the host’s array is not changed');
});

test('second round: a decision whose conflict is unchanged is carried over; one that changed is asked again, with a note', () => {
  const m = createMergeModel({ base, mine, theirs });
  m.decide(m.conflicts[0].id, 'theirs', { shown: true });
  // Someone saves again, elsewhere: the same conflict, decided as before.
  const t2 = theirs.replace('discusses limits', 'discusses the limits');
  const again = createMergeModel({ base, mine, theirs: t2, previous: m });
  assert.equal(again.conflicts.length, 2, JSON.stringify(again.conflicts.map(c => c.mine)));
  const same = again.conflicts.find(c => /scene/.test(c.base));
  assert.deepEqual(again.decision(same.id), { choice: 'theirs', shown: true, carried: true });
  // They change the same sentence again: asked again.
  const t3 = base.replace('sets the scene', 'sets the very scene').replace('explains the method', 'describes the method');
  const third = createMergeModel({ base, mine, theirs: t3, previous: m });
  const c = third.conflicts.find(x => /scene/.test(x.base));
  assert.equal(third.decision(c.id), null);
  assert.equal(third.note(c.id), 'theirs-changed');
  // The writer changes their own words there: asked again, said so.
  const fourth = createMergeModel({ base, mine: mine.replace('the whole scene', 'the entire scene'), theirs, previous: m });
  assert.equal(fourth.note(fourth.conflicts[0].id), 'mine-changed');
  // An edit answer carries over too.
  const e = createMergeModel({ base, mine, theirs });
  e.decide(e.conflicts[0].id, { text: 'Our own words.' });
  const e2 = createMergeModel({ base, mine, theirs, previous: e });
  assert.deepEqual(e2.decision(e2.conflicts[0].id).choice, { text: 'Our own words.' });
});

test('after an accepted merge is refused again, the merged text is mine: only what changed since comes back', () => {
  const m = createMergeModel({ base, mine, theirs });
  m.decide(m.conflicts[0].id, 'mine');
  const accepted = m.text();
  const newest = theirs.replace('Samples were taken weekly.', 'Samples were taken every week.');
  const round2 = createMergeModel({ base: theirs, mine: accepted, theirs: newest, previous: m });
  assert.equal(round2.clean, true);
  assert.match(round2.text(), /sets the whole scene/);
  assert.match(round2.text(), /every week/);
});

test('zone names in a stretch, and who reads them in words', () => {
  const t = P(A_, OPEN, G_, END);
  const g = t.indexOf('G'), a = t.indexOf('A');
  assert.deepEqual(zoneNamesIn(demoZones(t), t, g, g + G_.length).names, ['members']);
  assert.deepEqual(zoneNamesIn(demoZones(t), t, a, a + A_.length).names, [null]);
  assert.deepEqual(zoneNamesIn(demoZones(t), t, 0, t.length).names, [null, 'members'], 'marker lines don’t count');
  assert.equal(zoneNamesIn([{ start: 0, end: 1, problem: 'x' }], 'ab', 0, 2).problem, true);
  assert.equal(readersText([null]), 'everyone');
  assert.equal(readersText(['members']), 'only “members”');
  assert.equal(readersText(['members'], n => n + ' only'), 'members only');
  assert.equal(readersText([null, 'members']), 'partly everyone, partly only “members”');
  assert.equal(readersText([]), 'nobody: no words are left here');
});

test('versionSender.adopt: a merged-with version becomes the newest this window knows (the next version’s base)', async () => {
  const added = [];
  const store = {
    async list() { return { items: [], more: false }; }, async read() { return { text: '' }; },
    async add(f) { added.push(f); return { version: { id: 'v' + added.length, at: new Date(Date.now() + added.length).toISOString() }, newer: null }; }
  };
  const s = versionSender({ store });
  await s.adopt({ id: 'theirs-1', at: new Date().toISOString() }, 'their text');
  assert.equal(s.latest.id, 'theirs-1');
  await s.add({ text: 'merged', kind: 'saved', reason: 'save' });
  assert.equal(added[0].base, 'theirs-1');
});

test('the demo’s stand-in for someone else’s save: elsewhere merges, a clash conflicts, opening a part asks who reads', () => {
  const t = P('# A title', 'A mask changes who may speak in the rite. The wearer is someone else for a while.', 'The second paragraph has enough words to count as prose here.', 'Short.', 'A fourth paragraph also has enough words to count as prose.');
  const cur = t.replace('who may speak', 'who is allowed to speak');
  const elsewhere = someoneElse(t, cur, 'elsewhere');
  assert.equal(merge3(t, cur, elsewhere.text).clean, true);
  const clash = someoneElse(t, cur, 'clash');
  const r = merge3(t, cur, clash.text);
  assert.deepEqual(r.conflicts.map(c => c.kind), ['edit']);
  assert.match(clash.text, /In short, a mask changes who may speak/);
  assert.match(someoneElse(t, t, 'clash').error, /Change a sentence first/);
  const mt = P(A_, OPEN, G_, END, Z_), mc = mt.replace('G paragraph', 'G warm paragraph');
  const open = someoneElse(mt, mc, 'open-part');
  assert.equal(open.text, P(A_, G_, Z_));
  assert.ok(merge3(mt, mc, open.text, { zones: demoZones }).conflicts.some(c => c.kind === 'audience'));
  assert.match(someoneElse(t, cur, 'open-part').error, /no part for some readers only/);
});

test('zoneLabel(null) names the readers of text outside every zone; "everyone" only when it says nothing', async () => {
  const { readersText } = await import('../src/editor/merge-view.js');
  assert.equal(readersText([null], n => (n === null ? 'members' : `${n} only`)), 'members');
  assert.equal(readersText([null], n => (n === null ? '' : `${n} only`)), 'everyone');
  assert.equal(readersText([null]), 'everyone');
});
