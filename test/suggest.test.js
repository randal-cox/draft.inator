// Suggested changes (suggest.js): round trips, accepting and rejecting, what is never published, and merging.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/editor/suggest.js';
import * as C from '../src/editor/comments.js';
import { merge3 } from '../src/editor/merge.js';

const A = 'Gray water laps the lowest pews.\nThe villagers leave *salt* on the bank {cite doe-2021 | pages:4}.\n';
const at = '2027-01-02T10:00:00Z', later = '2027-01-02T11:00:00Z';
const jun = { id: 'jun-park', name: 'Jun Park' }, mara = 'Mara Ellison';
const on = (text, words, to, more = {}) => {
  const i = text.indexOf(words);
  const r = S.addSuggestion(text, { start: i, end: i + words.length, to, by: jun, at, id: 's1', ...more });
  assert.ok(!r.error, r.error);
  return r.text;
};
const accept = (t, id = 's1', o = {}) => S.acceptSuggestion(t, id, { by: mara, at: later, ...o });

test('suggesting writes a comment thread that holds the words, and leaves the article as it was', () => {
  const t = on(A, 'lowest pews', 'front pews', { why: 'Plainer.' });
  assert.match(t, /laps the \{comment id:s1\}lowest pews\{comment end \| id:s1\}\./);
  assert.equal(C.stripComments(t), A);
  const [s] = S.findSuggestions(t);
  assert.deepEqual([s.kind, s.was, s.text, s.state, s.stale, s.by], ['replace', 'lowest pews', 'front pews', 'open', false, 'Jun Park']);
  assert.deepEqual(C.findComments(t).problems, []);
  assert.deepEqual(JSON.parse(C.findComments(t).store.json).s1,
    { messages: [{ by: 'Jun Park', at, text: 'Plainer.', actor: { id: 'jun-park' } }], suggest: { was: 'lowest pews', text: 'front pews' } });
});

test('the store round trips, unknown keys and options kept, and a second pass changes nothing', () => {
  let t = on(A, 'lowest pews', 'front {cite doe-2021} pews').replace('"text": "front', '"mood": "calm", "text": "front').replace('{comment id:s1}', '{comment id:s1 | zeta:9}');
  const again = C.writeStore(t, C.readThreads(t));
  assert.equal(C.writeStore(again, C.readThreads(again)), again);
  assert.ok(!/\{cite/.test(C.findComments(again).store.json), 'braces are escaped, so nothing in the store reads as a tag');
  const done = accept(again).text;
  assert.match(done, /\{comment id:s1 \| zeta:9\}front \{cite doe-2021\} pews\{comment end/);
  assert.equal(C.readThreads(done).s1.suggest.mood, 'calm');
});

test('accepting changes only those words; rejecting changes none', () => {
  const t = on(A, 'lowest pews', 'front pews');
  const yes = accept(t);
  assert.equal(C.stripComments(yes.text), A.replace('lowest pews', 'front pews'));
  assert.equal(yes.text.slice(yes.start, yes.end), 'front pews');
  const s = S.suggestionOf(yes.text, 's1');
  assert.deepEqual([s.state, s.decided, s.thread.open], ['accepted', { by: mara, at: later }, false]);
  const no = S.rejectSuggestion(t, 's1', { by: mara, at: later }).text;
  assert.equal(C.stripComments(no), A);
  assert.equal(S.suggestionOf(no, 's1').state, 'rejected');
  assert.match(accept(no).error, /already rejected/);
  assert.match(S.rejectSuggestion(yes.text, 's1', { by: mara }).error, /already accepted/);
});

test('words put in at a point, and words taken out', () => {
  const i = A.indexOf(' laps');
  const put = S.addSuggestion(A, { start: i, end: i, to: ' slowly', by: jun, at, id: 's1' }).text;
  assert.equal(S.findSuggestions(put)[0].kind, 'insert');
  assert.equal(C.stripComments(accept(put).text), A.replace(' laps', ' slowly laps'));
  const cut = on(A, ' lowest', '');
  assert.equal(S.findSuggestions(cut)[0].kind, 'delete');
  assert.equal(C.stripComments(accept(cut).text), A.replace(' lowest', ''));
});

test('a suggestion may span lines and hold Markdown and tags', () => {
  const words = A.slice(A.indexOf('lowest'), A.indexOf('on the bank') + 6), to = 'front pews.\n\nThe villagers leave **salt** by';
  const t = on(A, words, to);
  assert.equal(S.findSuggestions(t)[0].was, words);
  assert.equal(C.stripComments(accept(t).text), A.replace(words, to));
  const cite = on(A, '{cite doe-2021 | pages:4}', '{cite doe-2021 | pages:5}');
  assert.equal(C.stripComments(accept(cite).text), A.replace('pages:4', 'pages:5'));
});

test('words changed since: said, and not accepted until asked again', () => {
  const t = on(A, 'lowest pews', 'front pews').replace('lowest pews{', 'lowest oak pews{');
  assert.equal(S.suggestionOf(t, 's1').stale, true);
  const r = accept(t);
  assert.equal(r.stale, true); assert.equal(r.text, undefined);
  assert.equal(C.stripComments(accept(t, 's1', { force: true }).text), A.replace('lowest pews', 'front pews'));
  const gone = t.replace(/\{comment id:s1\}.*?\{comment end \| id:s1\}/, '');
  assert.match(accept(gone, 's1', { force: true }).error, /gone from the text/);
});

test('comments inside the stretch keep their tags and their words', () => {
  let t = A;
  const i = t.indexOf('pews');
  t = C.addComment(t, { start: i, end: i + 4, by: mara, text: 'Oak?', at, id: 'c1' }).text;
  const a = t.indexOf('water'), z = t.indexOf('.\n');
  t = S.addSuggestion(t, { start: a, end: z, to: 'water covers the front pews slowly', by: jun, at, id: 's1' }).text;
  assert.equal(S.suggestionOf(t, 's1').was, 'water laps the lowest pews');
  const r = accept(t);
  assert.ok(!r.error, r.error);
  assert.match(r.text, /front \{comment id:c1\}pews\{comment end \| id:c1\} slowly\{comment end \| id:s1\}/);
  assert.equal(C.stripComments(r.text), A.replace('water laps the lowest pews', 'water covers the front pews slowly'));
});

test('suggestions may cross; accepting one leaves the other in place', () => {
  let t = on(A, 'water laps the', 'water covers the');
  const i = t.indexOf('the{comment'), z = t.indexOf('.\n');
  t = S.addSuggestion(t, { start: i, end: z, to: 'the front pews', by: mara, at, id: 's2' }).text;
  const r = accept(t);
  assert.ok(!r.error, r.error);
  assert.equal(C.stripComments(r.text), A.replace('laps', 'covers'));
  assert.equal(S.suggestionOf(r.text, 's2').stale, false);
  assert.equal(C.stripComments(accept(r.text, 's2').text), A.replace('laps the lowest', 'covers the front'));
});

test('refused: nothing changed, comment tags, code, no name, and words that would swallow a tag', () => {
  const i = A.indexOf('lowest'), add = (text, o) => S.addSuggestion(text, { start: i, end: i + 6, by: jun, at, to: 'x', ...o });
  assert.match(add(A, { to: 'lowest' }).error, /Nothing is changed/);
  assert.match(add(A, { to: 'a {comment id:z}b' }).error, /comment tag/);
  assert.match(add(A, { by: '' }).error, /name/);
  const ticks = A.replace('pews.', 'pews `x`.');
  assert.match(add(ticks, { to: 'front `' }).error, /break a tag/);
  const code = '```\nlet a = 1;\n```\n';
  assert.match(S.addSuggestion(code, { start: 6, end: 9, to: 'x', by: jun }).error, /code/);
  const bad = A + '\n{comment threads}\n{ nope\n{comment end}\n';
  assert.match(add(bad, {}).error, /aren't valid JSON/);
});

test('reopening: a rejected one is open again, an accepted one is not', () => {
  const t = on(A, 'lowest pews', 'front pews'), no = S.rejectSuggestion(t, 's1', { by: mara, at: later }).text;
  const back = C.setResolved(no, 's1', false, { by: mara, at: later }).text;
  assert.equal(S.suggestionOf(back, 's1').state, 'open');
  assert.match(C.setResolved(accept(t).text, 's1', false, { by: mara }).error, /was accepted/);
  const closed = C.setResolved(t, 's1', true, { by: mara, at: later }).text;   // an older draft.inator's Resolve
  assert.equal(S.suggestionOf(closed, 's1').state, 'closed');
});

test('a suggestion this can\'t read is an ordinary comment, kept as written', () => {
  const t = on(A, 'lowest pews', 'front pews').replace('"was": "lowest pews"', '"was": 7');
  assert.deepEqual(S.findSuggestions(t), []);
  const r = C.replyTo(t, 's1', { by: mara, text: 'Hm.', at: later }).text;
  assert.deepEqual(C.readThreads(r).s1.suggest, { was: 7, text: 'front pews' });
});

test('said in words: lists, reports, and what changed between versions', () => {
  const t = on(A, 'lowest pews', 'front pews', { why: 'Plainer.' }), th = C.findComments(t).threads;
  assert.equal(C.threadSummary(th[0]), 'Jun Park: Replace “lowest pews” with “front pews”. Plainer.');
  assert.equal(C.countText(th), '1 suggestion');
  assert.match(C.threadChanges(A, t)[0].text, /^New suggestion by Jun Park on “lowest pews”/);
  assert.match(C.threadChanges(t, accept(t).text).map(c => c.text).join('\n'), /Suggestion s1 accepted by Mara Ellison/);
  assert.deepEqual(C.commentsReport(t).sections[0].rows[0], ['Suggestion', 'Replace “lowest pews” with “front pews”.']);
});

test('the editor\'s marks in a page are a leak', () => {
  assert.equal(C.commentLeaks('<p>a <ins class="di-suggest-ins">b</ins></p>')[0].kind, 'mark');
});

test('parts: exactly the old words and the new ones', () => {
  for (const [a, b] of [['the lowest pews', 'the front pews'], ['', 'new'], ['gone', ''], ['one two', 'three four'], ['a *b* c', 'a **b** c, d']]) {
    const p = S.suggestionParts(a, b), join = x => p.filter(y => y.type !== x).map(y => y.text).join('');
    assert.equal(join('ins'), a); assert.equal(join('del'), b);
  }
  assert.deepEqual(S.suggestionParts('the lowest pews', 'the front pews').map(p => p.type), ['same', 'del', 'ins', 'same']);
});

test('merging: both sides\' suggestions are kept, and accepted wins over rejected', () => {
  const base = A, mine = on(A, 'lowest pews', 'front pews');
  const i = A.indexOf('villagers'), theirs = S.addSuggestion(A, { start: i, end: i + 9, to: 'islanders', by: mara, at, id: 's2' }).text;
  const both = merge3(base, mine, theirs);
  assert.equal(both.conflicts.length, 0);
  assert.deepEqual(S.findSuggestions(both.text).map(s => [s.id, s.state, s.stale]), [['s1', 'open', false], ['s2', 'open', false]]);
  const yes = accept(mine).text, no = S.rejectSuggestion(mine, 's1', { by: 'Ada Quinn', at: '2027-01-02T12:00:00Z' }).text;
  for (const [m, t] of [[yes, no], [no, yes]]) {
    const r = merge3(mine, m, t), s = S.suggestionOf(r.text, 's1');
    assert.equal(s.state, 'accepted');
    assert.deepEqual(s.decided, { by: mara, at: later });
    assert.equal(C.stripComments(r.text), A.replace('lowest pews', 'front pews'));
  }
});

test('an edited passage is narrowed to what changed, at spaces and never inside a tag', () => {
  const t = 'One two three four {cite doe-2021 | pages:4} five.\n', end = t.length - 1;
  const narrow = to => { const r = S.narrowSuggestion(t, { start: 0, end, to }); assert.equal(t.slice(0, r.start) + r.to + t.slice(r.end), to + '\n'); return [t.slice(r.start, r.end), r.to]; };
  assert.deepEqual(narrow('One two tres four {cite doe-2021 | pages:4} five.'), ['three', 'tres']);
  assert.deepEqual(narrow('One two big three four {cite doe-2021 | pages:4} five.'), ['', 'big ']);
  assert.deepEqual(narrow('One two four {cite doe-2021 | pages:4} five.'), ['three ', '']);
  assert.deepEqual(narrow('One two three four {cite doe-2021 | pages:5} five.'), ['{cite doe-2021 | pages:4}', '{cite doe-2021 | pages:5}']);
  assert.deepEqual(narrow('Uno two three four {cite doe-2021 | pages:4} cinco.'), ['One two three four {cite doe-2021 | pages:4} five.', 'Uno two three four {cite doe-2021 | pages:4} cinco.']);
});
