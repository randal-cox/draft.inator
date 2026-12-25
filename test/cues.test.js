// Cues the writer confirms (issue #122): a cue equal to its work's note is the generated one and is refreshed when the
// note changes; a cue that differs is the writer's own and is never changed without Use. Keep mine is remembered
// outside the page. DOIs typed by hand resolve to a readable cue, offered as a suggestion. Synthetic references only
// (10.5555 is Crossref's test prefix).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBlock, roundtrip } from './harness.js';
import { cueSuggestions, applyCues, refreshCues, keptCues, cueKey, newsworthy, doiOf, undescribedDois, resolveDoi, recordForDoi, noteFor, lookupWith } from '../src/editor/cues.js';
import { describeCitation } from '../vendor/citation-inator/citation-tools.mjs';

const here = new URL('.', import.meta.url).pathname;
const WORKS = [
  { id: 'smith-2024-tides', note: 'Smith & Lee 2024', title: 'Tides of practice', year: 2024 },
  { id: 'okafor-2019-masks', note: 'Okafor 2019', title: 'Masks and makers', year: 2019 }
];
const fresh = () => {
  const { components, window } = loadBlock(here + '../src/blocks/citation.js', structuredClone(WORKS));
  return { cite: components.citation, block: window.DRAFT_CITATION };
};
const memory = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

const PAGE = [
  'Generated {cite smith-2024-tides | cue:"Smith & Lee 2024" | locator:4}.',
  'Own {cite smith-2024-tides | cue:"Smith 2024" | label:"chapter"}.',
  'Spaced {cite okafor-2019-masks cue:"Okafor, 2019" locator:"p. 7"}.',
  'Lines {\n  cite\n  okafor-2019-masks\n  cue:"Okafor 2019"\n}.',
  'Code `{cite smith-2024-tides | cue:"Smith 2024"}` stays.',
  ''
].join('\n');

test('round trip: an unchanged citation comes back byte for byte, generated or the writer\'s own, and a second pass changes nothing', () => {
  const { cite } = fresh();
  const once = roundtrip(cite, PAGE);
  assert.equal(once, PAGE, 'every cue, generated or own, is kept exactly');
  assert.equal(roundtrip(cite, once), once, 'a second pass changes nothing');
  for (const raw of ['{cite smith-2024-tides | cue:"Smith 2024"}', '{cite local:smith-2024-tides  |  cue:"S. & L., 2024"  |  locator:3}',
    '{cite okafor-2019-masks | comment:"mine" | cue:"Okafor (2019)" | tags:"a, b"}']) {
    const again = roundtrip(cite, raw);
    assert.equal(again, raw, raw);
    assert.equal(roundtrip(cite, again), raw, 'second pass: ' + raw);
  }
});

test('the old note: still moves to cue:, keeping its words when they are the writer\'s own', () => {
  const { cite, block } = fresh();
  assert.equal(roundtrip(cite, '{cite smith-2024-tides | note:"Smith & Lee 2024" | locator:4}'), '{cite smith-2024-tides | cue:"Smith & Lee 2024" | locator:4}');
  const own = roundtrip(cite, '{cite smith-2024-tides | note:"Smith 2024"}');
  assert.equal(own, '{cite smith-2024-tides | cue:"Smith 2024"}', 'moved, not overwritten');
  assert.equal(roundtrip(cite, own), own);
  const [s] = cueSuggestions('{cite smith-2024-tides | note:"Smith 2024"}', { cite, block });
  assert.equal(s.own, 'Smith 2024', 'and the note is suggested, as for a cue:');
});

test('a marker with no cue, a new work, and a changed work get the generated cue, as before', () => {
  const { cite, block } = fresh();
  assert.equal(roundtrip(cite, '{cite okafor-2019-masks | locator:2}'), '{cite okafor-2019-masks | cue:"Okafor 2019" | locator:2}');
  assert.equal(block.build([{ work: 'smith-2024-tides' }]), '{cite smith-2024-tides | cue:"Smith & Lee 2024"}');
  const [item] = block.parse('smith-2024-tides | cue:"Smith 2024"');
  item.work = 'okafor-2019-masks';
  assert.equal(block.build([item]), '{cite okafor-2019-masks | cue:"Okafor 2019"}', 'the writer\'s words belong to the old work');
  assert.equal(block.suggestion(item), null, 'nothing to suggest: it gets the note anyway');
});

test('suggestions: every citation whose work is described differently from its cue, outside code', () => {
  const { cite, block } = fresh();
  const list = cueSuggestions(PAGE, { cite, block });
  assert.deepEqual(list.map(s => [s.work, s.own, s.suggested, s.item]), [
    ['smith-2024-tides', 'Smith 2024', 'Smith & Lee 2024', 0],
    ['okafor-2019-masks', 'Okafor, 2019', 'Okafor 2019', 0]]);
  assert.equal(list[0].raw, '{cite smith-2024-tides | cue:"Smith 2024" | label:"chapter"}');
  assert.equal(list[0].key, cueKey(list[0]));
  const none = cueSuggestions('{cite okafor-2019-masks}', { cite, block });
  assert.deepEqual(none.map(s => [s.own, s.suggested]), [['', 'Okafor 2019']], 'a marker with no cue is listed, so the writer can add it');
  assert.deepEqual(cueSuggestions('{cite unknown-2001 | cue:"Who 2001"}', { cite, block }), [], 'an undescribed work has nothing to suggest');
});

test('Use: only that cue changes, in place; the rest of the text and marker is untouched; a second pass changes nothing', () => {
  const { cite, block } = fresh();
  const [own, spaced] = cueSuggestions(PAGE, { cite, block });
  const r = applyCues(PAGE, [own], { cite });
  assert.equal(r.count, 1);
  assert.equal(r.text, PAGE.replace('cue:"Smith 2024" | label', 'cue:"Smith & Lee 2024" | label'));
  assert.equal(PAGE.slice(0, r.start) + r.insert + PAGE.slice(r.end), r.text, 'one stretch, for one undoable step');
  assert.equal(roundtrip(cite, r.text), r.text);
  assert.equal(cueSuggestions(r.text, { cite, block }).length, 1, 'the other is still offered');
  const all = applyCues(PAGE, [own, spaced], { cite });
  assert.equal(all.count, 2, 'Use all');
  assert.ok(all.text.includes('{cite okafor-2019-masks cue:"Okafor 2019" locator:"p. 7"}'), 'its own separators kept');
  assert.ok(all.text.includes('`{cite smith-2024-tides | cue:"Smith 2024"}`'), 'code untouched');
  assert.deepEqual(cueSuggestions(all.text, { cite, block }), []);
  assert.equal(applyCues(PAGE.replace('label:"chapter"', 'label:"part"'), [own], { cite }), null, 'a marker changed since: skipped, not guessed');
});

test('Keep mine: remembered outside the page, for that work, cue, and suggestion; a new suggestion is offered again', () => {
  const { cite, block } = fresh();
  const storage = memory(), kept = keptCues(storage);
  const [own] = cueSuggestions(PAGE, { cite, block });
  kept.add(own.key);
  assert.deepEqual(cueSuggestions(PAGE, { cite, block, kept }).map(s => s.own), ['Okafor, 2019'], 'not offered again');
  assert.ok(keptCues(storage).has(own.key), 'kept in the browser\'s storage, so a reload remembers');
  assert.equal(roundtrip(cite, PAGE), PAGE, 'the page is not touched');
  block.updateWorks([{ ...WORKS[0], note: 'Smith and Lee 2024' }]);
  assert.ok(cueSuggestions(PAGE, { cite, block, kept }).some(s => s.own === 'Smith 2024' && s.suggested === 'Smith and Lee 2024'), 'a different suggestion asks again');
  const quiet = keptCues(null);
  quiet.add('x');
  assert.ok(quiet.has('x'), 'without storage, kept while the page is open');
  kept.clear();
  assert.ok(!keptCues(storage).has(own.key));
});

test('a generated cue is refreshed when its work\'s description changes; the writer\'s own is not, and is offered the new one', () => {
  const { cite, block } = fresh();
  const changes = block.updateWorks([{ ...WORKS[0], note: 'Smith & Lee, 2024' }, { id: 'new-2020', note: 'New 2020', title: '' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(changes)), [{ id: 'smith-2024-tides', was: 'Smith & Lee 2024', now: 'Smith & Lee, 2024' }]);
  assert.equal(block.note('new-2020'), 'New 2020', 'a new work is added');
  const r = refreshCues(PAGE, changes, { cite });
  assert.equal(r.count, 1);
  assert.ok(r.text.includes('Generated {cite smith-2024-tides | cue:"Smith & Lee, 2024" | locator:4}'), 'the generated cue follows');
  assert.ok(r.text.includes('Own {cite smith-2024-tides | cue:"Smith 2024" | label:"chapter"}'), 'the writer\'s own stays');
  assert.ok(r.text.includes('`{cite smith-2024-tides | cue:"Smith 2024"}`'), 'code untouched');
  assert.equal(roundtrip(cite, r.text), r.text, 'a second pass changes nothing');
  assert.deepEqual(cueSuggestions(r.text, { cite, block }).map(s => [s.own, s.suggested])[0], ['Smith 2024', 'Smith & Lee, 2024']);
  assert.equal(refreshCues(PAGE, [], { cite }), null);
  assert.equal(block.updateWorks([{ ...WORKS[1] }]).length, 0, 'the same description: nothing changed');
});

test('the form offers the suggestion under the work, with Use suggestion and Keep mine', () => {
  const { cite } = fresh();
  const pattern = new RegExp(cite.pattern.source);
  const data = cite.fromBlock('{cite smith-2024-tides | cue:"Smith 2024" | locator:4}'.match(pattern));
  assert.equal(cite.suggest.after, 'cueText', 'under the Cue field');
  const s = cite.suggest.of(data.items[0]);
  assert.deepEqual({ ...s }, { work: 'smith-2024-tides', own: 'Smith 2024', suggested: 'Smith & Lee 2024' });
  assert.equal(cite.toBlock(data), '{cite smith-2024-tides | cue:"Smith 2024" | locator:4}', 'opening the form changes nothing');
  cite.suggest.use(data.items[0], s);
  assert.equal(cite.toBlock(data), '{cite smith-2024-tides | cue:"Smith & Lee 2024" | locator:4}', 'Use suggestion');
  assert.equal(cueField(cite).value(data.items[0]), 'Smith & Lee 2024', 'and it fills the Cue field');
  assert.equal(cite.suggest.of(data.items[0]), null, 'and then nothing is offered');
  assert.equal(cite.suggest.of(cite.fromBlock('{cite smith-2024-tides}'.match(pattern)).items[0]), null, 'no cue yet: the form shows the one it writes');
  assert.equal(cite.toPreview(cite.fromBlock('{cite smith-2024-tides | cue:"Smith 2024"}'.match(pattern))), '(Smith 2024)', 'the preview reads the cue kept');
});

test('the bar is for news: a cue that merely differs is listed in Check cues, but only this session\'s news makes the bar', () => {
  const { cite, block } = fresh();
  const all = cueSuggestions(PAGE, { cite, block });
  assert.equal(all.length, 2, 'Check cues lists every suggestion');
  assert.deepEqual(newsworthy(all, new Set()), [], 'on load, nothing is news: no bar');
  assert.deepEqual(newsworthy(all, new Set(['okafor-2019-masks'])).map(s => s.work), ['okafor-2019-masks'], 'a work whose description changed');
  assert.deepEqual(newsworthy(all, ['smith-2024-tides']).map(s => s.work), ['smith-2024-tides'], 'a list works too');
  assert.deepEqual(newsworthy(null, null), []);
});

// The Cue field (Randal on #133: "I don't know how I COULD add my own cue!"). The form's own code (forms.js) needs a
// page; here the field is driven as the form drives it: `value` is what it shows, typing sets cueText and `touched`,
// Use generated sets cueText to `generated`. Sveltia sets only cueText.
const cueField = cite => cite.fields[0].fields.find(f => f.name === 'cueText');
const type = (cite, item, text) => { item.cueText = text; item[cueField(cite).touched] = true; };
const cues = s => (s.match(/(^|[\s|])cue:/g) || []).length;

test('the Cue field shows the cue the marker will have, generated or the writer\'s own, and says which', () => {
  const { cite } = fresh();
  const pattern = new RegExp(cite.pattern.source);
  const f = cueField(cite);
  assert.equal(f.widget, 'string');
  assert.match(f.label, /^Cue \(/);
  assert.match(f.hint, /Readers see the formatted citation/);
  const gen = cite.fromBlock('{cite smith-2024-tides | locator:4}'.match(pattern)).items[0];
  assert.equal(f.value(gen), 'Smith & Lee 2024', 'no cue yet: the generated one');
  assert.equal(f.generated(gen), 'Smith & Lee 2024');
  const own = cite.fromBlock('{cite smith-2024-tides | cue:"Smith 2024"}'.match(pattern)).items[0];
  assert.equal(f.value(own), 'Smith 2024', 'the writer\'s own');
  assert.notEqual(f.value(own), f.generated(own));
  assert.equal(f.value({}), '', 'no work yet: empty');
  assert.equal(f.generated({}), '');
  const unknown = cite.fromBlock('{cite unknown-2001}'.match(pattern)).items[0];
  assert.equal(f.generated(unknown), 'unknown-2001', 'a work the site doesn\'t describe: its id');
  // A changed work shows the new work's cue, as it will be written.
  own.work = 'okafor-2019-masks';
  assert.equal(f.value(own), 'Okafor 2019');
});

test('typing a cue saves exactly that cue:, quoted and escaped; reopening shows it; a second pass changes nothing', () => {
  const { cite } = fresh();
  const pattern = new RegExp(cite.pattern.source);
  const open = raw => cite.fromBlock(raw.match(pattern));
  for (const [raw, typed, want] of [
    ['{cite smith-2024-tides | locator:4}', 'Smith, tides', '{cite smith-2024-tides | cue:"Smith, tides" | locator:4}'],
    ['{cite smith-2024-tides | cue:"Smith & Lee 2024" | locator:4 | label:"a"}', 'The "tides" book \\ one', '{cite smith-2024-tides | cue:"The \\"tides\\" book \\\\ one" | locator:4 | label:"a"}'],
    ['{cite okafor-2019-masks cue:"Okafor 2019" locator:"p. 7"}', '  Okafor;  masks ', '{cite okafor-2019-masks cue:"Okafor; masks" locator:"p. 7"}'],
    ['{cite smith-2024-tides | note:"Smith 2024"}', 'S&L', '{cite smith-2024-tides | cue:"S&L"}'],
    ['{cite unknown-2001 | comment:"x"}', 'Who 2001', '{cite unknown-2001 | cue:"Who 2001" | comment:"x"}']
  ]) {
    const data = open(raw);
    type(cite, data.items[0], typed);
    const out = cite.toBlock(data);
    assert.equal(out, want, raw);
    assert.equal(cues(out), 1, 'one cue: ' + out);
    const again = open(out);
    assert.equal(cueField(cite).value(again.items[0]), typed.replace(/\s+/g, ' ').trim(), 'reopening shows it');
    assert.equal(cite.toBlock(again), out, 'a second pass changes nothing');
    assert.equal(roundtrip(cite, out), out);
  }
  // A cue typed for a newly added work (the form's Add a work), and for a changed work, is kept.
  const fresh1 = { work: 'okafor-2019-masks' };
  type(cite, fresh1, 'Masks book');
  assert.equal(cite.toBlock({ items: [fresh1] }), '{cite okafor-2019-masks | cue:"Masks book"}');
  const changed = open('{cite smith-2024-tides | cue:"Smith 2024"}');
  changed.items[0].work = 'okafor-2019-masks';
  type(cite, changed.items[0], 'Okafor on masks');
  assert.equal(cite.toBlock(changed), '{cite okafor-2019-masks | cue:"Okafor on masks"}');
  // Sveltia: no touched flag, only the field's value; a change is seen against what it first showed.
  const sv = open('{cite smith-2024-tides | cue:"Smith & Lee 2024"}');
  sv.items[0].cueText = 'Tides';
  assert.equal(cite.toBlock(sv), '{cite smith-2024-tides | cue:"Tides"}');
  const svSame = open('{cite smith-2024-tides | cue:"Smith 2024"}');
  svSame.items[0].work = 'okafor-2019-masks';
  assert.equal(cite.toBlock(svSame), '{cite okafor-2019-masks | cue:"Okafor 2019"}', 'untouched field, changed work: the new work\'s cue');
});

test('an emptied Cue field writes the generated cue; Use generated restores it; the suggestion is not offered over a typed cue', () => {
  const { cite } = fresh();
  const pattern = new RegExp(cite.pattern.source);
  const open = raw => cite.fromBlock(raw.match(pattern));
  const f = cueField(cite);
  const own = open('{cite smith-2024-tides | cue:"Smith 2024" | locator:4}');
  type(cite, own.items[0], '');
  assert.equal(cite.toBlock(own), '{cite smith-2024-tides | cue:"Smith & Lee 2024" | locator:4}', 'empty: the generated cue');
  const sv = open('{cite smith-2024-tides | cue:"Smith 2024"}');
  delete sv.items[0].cueText;   // Sveltia may drop an emptied string
  assert.equal(cite.toBlock(sv), '{cite smith-2024-tides | cue:"Smith & Lee 2024"}');
  const unknown = open('{cite unknown-2001 | cue:"Who 2001"}');
  type(cite, unknown.items[0], '   ');
  assert.equal(cite.toBlock(unknown), '{cite unknown-2001 | cue:"unknown-2001"}', 'never no cue: the id, for a work the site doesn\'t describe');
  // Use generated: the field takes the generated cue.
  const typed = open('{cite smith-2024-tides | cue:"Smith 2024"}');
  type(cite, typed.items[0], 'Mine');
  assert.equal(cite.suggest.of(typed.items[0]), null, 'just typed: nothing suggested over it');
  type(cite, typed.items[0], f.generated(typed.items[0]));
  const out = cite.toBlock(typed);
  assert.equal(out, '{cite smith-2024-tides | cue:"Smith & Lee 2024"}');
  assert.equal(f.value(open(out).items[0]), f.generated(open(out).items[0]), 'reopened: the generated cue');
  assert.equal(cite.toBlock(open(out)), out);
  // A cue: among the other options (#135) never makes a second: the Cue field wins, and one cue: is written.
  const extra = { work: 'smith-2024-tides', extra: 'cue:"Host 2024" | label:"a"' };
  type(cite, extra, 'Mine 2024');
  assert.equal(cite.toBlock({ items: [extra] }), '{cite smith-2024-tides | cue:"Mine 2024" | label:"a"}');
  const extra2 = { work: 'someone-2001-unknown', extra: 'cue:"Someone, 2001"' };
  type(cite, extra2, 'Someone');
  assert.equal(cite.toBlock({ items: [extra2] }), '{cite someone-2001-unknown | cue:"Someone"}');
  // Untouched, nothing changes, whichever cue it holds.
  for (const raw of ['{cite smith-2024-tides | cue:"Smith 2024"}', '{cite smith-2024-tides | cue:"Smith & Lee 2024"}', '{cite smith-2024-tides cue:"A" cue:"B"}']) {
    const d = open(raw); d.items[0].cueText = f.value(d.items[0]);
    assert.equal(cues(cite.toBlock(d)), 1, raw);
  }
});

// A synthetic record, as cite.inator's Crossref lookup returns one.
const RECORD = { id: 'crossref-10-5555-12345678', type: 'article-journal', state: 'resolved', title: 'A synthetic study of tides',
  authors: [{ family: 'Doe', given: 'Jane' }, { family: 'Roe', given: 'Rick' }], issued: [2021], identifiers: [{ scheme: 'doi', value: '10.5555/12345678' }] };
const describe = (id, cache) => describeCitation(id, cache, { citationStyle: 'apa' }).text;

test('DOIs typed by hand: found, resolved from the site\'s cache offline, or looked up only when the host turns lookups on', async () => {
  const { cite, block } = fresh();
  assert.equal(doiOf('doi:10.5555/12345678'), '10.5555/12345678');
  assert.equal(doiOf('https://doi.org/10.5555/12345678'), '10.5555/12345678');
  assert.equal(doiOf('smith-2024-tides'), null);
  const text = '… as shown before {cite doi:10.5555/12345678}, and {cite 10.5555/87654321 | cue:"10.5555/87654321"} and {cite smith-2024-tides}.';
  assert.deepEqual(undescribedDois(text, { cite, block }), ['doi:10.5555/12345678', '10.5555/87654321']);
  const cache = { schema: 'citation-inator.cache.v1', records: [RECORD] };
  assert.equal(recordForDoi(cache, 'doi:10.5555/12345678'), RECORD);
  assert.equal(recordForDoi({ records: [{ ...RECORD, identifiers: ['doi:10.5555/12345678'] }] }, '10.5555/12345678').id, RECORD.id, 'identifiers written as text');
  const offline = await resolveDoi('doi:10.5555/12345678', { cache, describe });
  assert.deepEqual([offline.note, offline.from, offline.title], ['Doe & Roe, 2021', 'cache', 'A synthetic study of tides']);
  assert.equal(await resolveDoi('doi:10.5555/12345678', { cache: { records: [] } }), null, 'no cache entry and no lookup: nothing (no network unless the host enables it)');
  const asked = [];
  const online = await resolveDoi('doi:10.5555/12345678', { describe, lookup: async id => { asked.push(id); return RECORD; } });
  assert.deepEqual([online.note, online.from, asked], ['Doe & Roe, 2021', 'lookup', ['doi:10.5555/12345678']]);
  assert.equal((await resolveDoi('doi:10.5555/12345678', { lookup: async () => RECORD })).note, 'Doe & Roe 2021', 'without describe(): the works list\'s own wording');
  await assert.rejects(resolveDoi('doi:10.5555/1', { lookup: async () => { throw new Error('Provider returned HTTP 404.'); } }), /404/);
});

test('a resolved DOI is a suggestion: nothing in the page changes until Use', async () => {
  const { cite, block } = fresh();
  const text = '… as shown before {cite doi:10.5555/12345678}.';
  const r = await resolveDoi('doi:10.5555/12345678', { describe, lookup: async () => RECORD });
  block.addWorks([{ id: r.id, note: r.note, title: r.title }]);
  const list = cueSuggestions(text, { cite, block });
  assert.deepEqual(list.map(s => [s.work, s.own, s.suggested]), [['doi:10.5555/12345678', '', 'Doe & Roe, 2021']]);
  const used = applyCues(text, list, { cite });
  assert.equal(used.text, '… as shown before {cite doi:10.5555/12345678 | cue:"Doe & Roe, 2021"}.', 'the issue\'s example: only cue: is added');
  assert.equal(roundtrip(cite, used.text), used.text, 'a second pass changes nothing');
  // A cue the block wrote as the work's id before it was described is offered too, not replaced.
  const idCue = '{cite doi:10.5555/12345678 | cue:"doi:10.5555/12345678"}';
  assert.equal(roundtrip(cite, idCue), idCue);
  assert.equal(cueSuggestions(idCue, { cite, block })[0].suggested, 'Doe & Roe, 2021');
});

test('lookupWith: a DOI through cite.inator\'s browser enrichment, one identifier at a time', async () => {
  const calls = [];
  const lookup = lookupWith({ lookup: async (source, opts) => { calls.push([source, opts]); return { candidates: [RECORD] }; } });
  assert.equal(await lookup('https://doi.org/10.5555/12345678'), RECORD);
  assert.deepEqual(calls, [[{}, { identifier: 'doi:10.5555/12345678' }]]);
  assert.equal(await lookup('smith-2024-tides'), null, 'not a DOI: nothing is sent');
  assert.equal(noteFor({ authors: [{ family: 'A' }, { family: 'B' }, { family: 'C' }], issued: [1999] }), 'A et al. 1999');
  assert.equal(noteFor({ authors: [{ literal: 'Collective' }] }), 'Collective n.d.');
});
