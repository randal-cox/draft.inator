// What changed inside a tag, said by its options (src/editor/tag-options.js), and where it is said: Compare versions
// (diff-view.js, fromCompare's notes; authorship.js, compareSummary) and Who wrote what (authorship.js, describe).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTagOptions, diffTagOptions, describeTagChange, changeText, tagTitle, tagsIn, tagChanges } from '../src/editor/tag-options.js';
import { fromCompare, partNotes } from '../src/editor/diff-view.js';
import { compare } from '../src/editor/merge.js';
import { blame, blameText, runs, describe, compareSummary } from '../src/editor/authorship.js';

const WAVE = '{figure js:wave | label:fig:wave | alt:"A wave | rising" | caption:"Two waves {cite bell-1992 | cue:\\"Bell\\"}" | frequency:2 | colour:blue}';

test('parseTagOptions reads the word, the head, and every option, pipes inside quotes and markers kept', () => {
  const p = parseTagOptions(WAVE);
  assert.equal(p.word, 'figure');
  assert.equal(p.items.length, 1);
  assert.equal(p.items[0].head, 'js:wave');
  assert.deepEqual(p.items[0].options.map(o => o.key), ['label', 'alt', 'caption', 'frequency', 'colour']);
  assert.equal(p.items[0].options[1].value, 'A wave | rising');
  const c = parseTagOptions('{cite bell-1992 | cue:"Bell 1992"; guest-2006 | locator:12}');
  assert.deepEqual(c.items.map(i => i.head), ['bell-1992', 'guest-2006']);
  assert.equal(parseTagOptions('{box end}').items[0].head, 'end');
  assert.equal(parseTagOptions('not a tag'), null);
  assert.equal(parseTagOptions('{figurex}').word, 'figurex');
});

test('diffTagOptions compares options by key: changed, added, removed; order and spacing alone are no change', () => {
  const after = WAVE.replace('frequency:2', 'frequency:3').replace(' | colour:blue', ' | style:bars');
  const d = diffTagOptions(WAVE, after);
  assert.deepEqual(d.changes, [
    { item: null, key: 'frequency', from: '2', to: '3' },
    { item: null, key: 'colour', from: 'blue', to: null },
    { item: null, key: 'style', from: null, to: 'bars' }]);
  assert.deepEqual(diffTagOptions(WAVE, WAVE.replace(' | frequency:2 | colour:blue', ' |  colour:blue | frequency:2')).changes, [], 'moved and respaced: nothing changed');
  assert.deepEqual(diffTagOptions('{figure a.png | alt:x}', '{figure a.png | alt:"x"}').changes, [], 'quoted or bare, the same value');
  assert.equal(diffTagOptions('{figure a.png}', '{box note}'), null, 'different tags');
  assert.deepEqual(diffTagOptions('{figure a.png | alt:x}', '{figure b.png | alt:x}').changes, [{ item: null, key: null, from: 'a.png', to: 'b.png' }]);
  // A key written twice is compared occurrence by occurrence; an option without a key, by its text.
  assert.deepEqual(diffTagOptions('{figure a | k:1 | k:2 | odd}', '{figure a | k:1 | k:5 | odd}').changes, [{ item: null, key: 'k', from: '2', to: '5' }]);
  assert.deepEqual(diffTagOptions('{figure a | odd}', '{figure a}').changes, [{ item: null, key: null, from: 'odd', to: null }]);
});

test('a change in words: "Figure 2 (wave): frequency 2 → 3", boxes and citations too', () => {
  const d = diffTagOptions(WAVE, WAVE.replace('frequency:2', 'frequency:3').replace('colour:blue', 'colour:teal'));
  assert.equal(describeTagChange(d, { number: 2 }), 'Figure 2 (wave): frequency 2 → 3; colour blue → teal');
  assert.equal(describeTagChange(d, { title: false }), 'frequency 2 → 3; colour blue → teal');
  assert.equal(describeTagChange(d), 'Figure (wave): frequency 2 → 3; colour blue → teal');
  assert.equal(describeTagChange(diffTagOptions('{figure /a.png | label:fig:a | alt:x}', '{figure /a.png | label:fig:a | alt:y | wrap:yes}'), { number: 3 }), 'Figure 3: alt x → y; wrap yes (added)');
  assert.equal(describeTagChange(diffTagOptions('{figure /a.png | label:fig:a | width:half}', '{figure /a.png | label:fig:a}')), 'Figure (fig:a): width half (removed)');
  assert.equal(describeTagChange(diffTagOptions('{box read-aloud | border:2}', '{box read-aloud | border:3}')), 'Box (read-aloud): border 2 → 3');
  assert.equal(describeTagChange(diffTagOptions('{box note}', '{box warning}')), 'Box (warning): preset note → warning');
  assert.equal(describeTagChange(diffTagOptions('{cite bell-1992 | locator:12}', '{cite bell-1992 | locator:14}')), 'Citation (bell-1992): locator 12 → 14');
  assert.equal(describeTagChange(diffTagOptions('{cite a | locator:1; b | locator:2}', '{cite a | locator:1; b | locator:3}')), 'Citation (a, b): b: locator 2 → 3');
  assert.equal(changeText({ key: 'caption', from: 'Short', to: 'A caption long enough that it has to be shortened here' }), 'caption Short → “A caption long enough that it h…”');
  assert.equal(describeTagChange(diffTagOptions(WAVE, WAVE)), '', 'nothing changed: nothing said');
  assert.equal(tagTitle(parseTagOptions('{box | title:"Hi"}')), 'Box');
});

test('tagsIn and tagChanges find the tags in a changed stretch and pair them by word', () => {
  assert.deepEqual(tagsIn('a {figure x | k:{cite y}} b {1} { b} {box note}').map(t => t.word), ['figure', 'box']);
  const before = 'Text ' + WAVE + ' and {box note | border:1}', after = 'Text ' + WAVE.replace('frequency:2', 'frequency:3') + ' and {box note | border:1}';
  const c = tagChanges(before, after);
  assert.equal(c.length, 1, 'the unchanged box is left out');
  assert.equal(describeTagChange(c[0].diff), 'Figure (wave): frequency 2 → 3');
  assert.deepEqual(tagChanges('{table | x:1}', '{table | x:2}'), [], 'only the tags a dialog edits are described');
});

test('Compare: a changed setting is said in words above the raw change, the figure numbered as in the newer text', () => {
  const a = '# T\n\n{figure /a.png | label:fig:a | alt:"An image"}\n\nIntro.\n\n' + WAVE + '\n\nEnd.\n';
  const b = a.replace('frequency:2', 'frequency:3');
  const blocks = fromCompare(compare(a, b), a, b);
  const changed = blocks.filter(x => x.type !== 'same');
  assert.equal(changed.length, 1);
  assert.deepEqual(changed[0].notes, ['Figure 2 (wave): frequency 2 → 3']);
  assert.ok(changed[0].parts.some(p => p.type === 'del') && changed[0].parts.some(p => p.type === 'ins'), 'the raw change is still there');
  assert.deepEqual(partNotes([{ type: 'del', text: '{box note | border:1}' }, { type: 'ins', text: '{box note | border:2}' }]), ['Box (note): border 1 → 2']);
  assert.equal(fromCompare(compare('One.', 'Two.'), 'One.', 'Two.')[0].notes, undefined, 'no tag: no notes');
  // The summary no longer calls a settings change "only spacing".
  const r = compare(a, b);
  assert.equal(compareSummary(r).text, 'only spacing differs');
  assert.equal(compareSummary(r, { tags: 1 }).text, 'settings changed in 1 tag');
  assert.equal(compareSummary(compare('A b.', 'A b c.'), { tags: 2 }).text, '+1 word, settings changed in 2 tags');
});

test('Who wrote what: "Brad Lee changed frequency 2 → 3 on 24 Dec"; the rest of the figure keeps its writer', () => {
  const ada = { id: 'ada', name: 'Ada Quinn' }, brad = { id: 'brad', name: 'Brad Lee' };
  const t1 = '# T\n\nIntro.\n\n' + WAVE + '\n\nEnd.\n', t2 = t1.replace('frequency:2', 'frequency:3');
  const now = Date.parse('2026-12-25T12:00:00Z');
  const b = blame([{ id: '1', at: '2026-12-20T10:00:00Z', reason: 'save', actor: ada, text: t1 },
    { id: '2', at: '2026-12-24T10:00:00Z', reason: 'save', base: '1', actor: brad, text: t2 }]).get('2');
  const said = runs(b).map(r => [t2.slice(r.start, r.end), describe(r.attr, { now })]);
  assert.deepEqual(said.find(([t]) => t === '3'), ['3', 'Brad Lee changed frequency 2 → 3 on 24 Dec']);
  assert.ok(said.every(([t, d]) => t === '3' || d === 'Ada Quinn, 20 Dec'), JSON.stringify(said));
  // Not yet in a version: said as such.
  const pending = blameText(blame([{ id: '1', at: '2026-12-20T10:00:00Z', reason: 'save', actor: ada, text: t1 }]).get('1'), t2, { actor: brad });
  const at = t2.indexOf('frequency:3') + 'frequency:'.length;
  assert.equal(describe(pending.attr[at], { now }), 'Brad Lee changed frequency 2 → 3 (not yet in a version)');
  // A change of words in prose is said as before.
  const p = blame([{ id: '1', at: '2026-12-20T10:00:00Z', reason: 'save', actor: ada, text: 'One two.' },
    { id: '2', at: '2026-12-24T10:00:00Z', reason: 'save', base: '1', actor: brad, text: 'One three.' }]).get('2');
  assert.equal(describe(p.attr[4], { now }), 'Brad Lee, 24 Dec, replaced Ada Quinn’s wording');
});
