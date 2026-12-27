import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadBlock, roundtrip } from './harness.js';
import { markerKind } from '../vendor/citation-inator/citation-tools.mjs';

const here = new URL('.', import.meta.url).pathname;
const works = JSON.parse(fs.readFileSync(here + 'fixtures/works.json', 'utf8'));
const src = fs.readFileSync(here + 'fixtures/markers.txt', 'utf8');
const { components, window } = loadBlock(here + '../src/blocks/citation.js', works);
const cite = components.citation;
const withoutCues = s => s.replace(/ \| cue:"(?:[^"\\]|\\.)*"/g, '');

test('registers a Citation block', () => {
  assert.ok(cite, 'registerEditorComponent was not called with id "citation"');
  assert.equal(cite.label, 'Citation');
});

test('reading and writing back changes nothing but the cues', () => {
  const out = roundtrip(cite, src);
  assert.equal(withoutCues(out), withoutCues(src));
});

test('a second pass changes nothing', () => {
  const once = roundtrip(cite, src);
  assert.equal(roundtrip(cite, once), once);
});

test('every citing marker without a cue gets one; a cue it has is kept; list, endnote, and nocite are left alone', () => {
  const out = roundtrip(cite, src);
  assert.match(out, /Plain: \{cite bell-1992-ritual \| cue:"Bell 1992"\}/, 'a missing cue is the work\'s note');
  assert.match(out, /\{cite bell-1992-ritual \| cue:"Bell 1991" \| locator:2\}/, 'a cue that differs is the writer\'s own: kept (#122)');
  assert.match(out, /\{cite ainsworth-1978-patterns \| cue:"Ainsworth et al\. 1978" \| form:narrative \| locator:7\}/,
    'the marker keeps its own option order');
  assert.ok(out.includes('{cite endnote} {cite list | tags:consent} {cite nocite bell-1992-ritual}'));
});

test('options the form does not show are kept', () => {
  const out = roundtrip(cite, src);
  assert.ok(out.includes('label:"chapter"'));
});

test('unknown options separated by known ones each stay where they were', () => {
  const marker = '{cite bell-1992-ritual | cue:"Bell 1992" | label:"chapter" | locator:3 | suppress-year-letter:yes}';
  assert.equal(roundtrip(cite, marker), marker);
  const [item] = window.DRAFT_CITATION.parse('bell-1992-ritual | label:"a" | locator:3 | x:1');
  item.extra = 'label:"b"';   // the writer edited "Other options": what's left goes where the first one was
  assert.equal(window.DRAFT_CITATION.build([item]), '{cite bell-1992-ritual | cue:"Bell 1992" | label:"b" | locator:3}');
});

test('parse and build agree', () => {
  const { parse, build } = window.DRAFT_CITATION;
  const items = parse('bell-1992-ritual | locator:12 | tags:a,b; turner-1969-ritual | prefix:"see also"');
  assert.deepEqual(JSON.parse(JSON.stringify(items.map(i => [i.work, i.locator, i.prefix, i.tags]))),
    [['bell-1992-ritual', '12', '', ['a', 'b']], ['turner-1969-ritual', '', 'see also', []]]);
  assert.equal(build(items),
    '{cite bell-1992-ritual | cue:"Bell 1992" | locator:12 | tags:a,b; turner-1969-ritual | cue:"Turner 1969" | prefix:"see also"}');
});

test('an unknown work keeps its id as its note', () => {
  assert.equal(window.DRAFT_CITATION.build([{ work: 'someone-2001-unknown' }]),
    '{cite someone-2001-unknown | cue:"someone-2001-unknown"}');
});

test('the preview reads like the page', () => {
  assert.equal(cite.toPreview(cite.fromBlock(['', 'bell-1992-ritual | locator:12'])), '(Bell 1992, 12)');
  assert.equal(cite.toPreview(cite.fromBlock(['', 'bell-1992-ritual; turner-1969-ritual | prefix:"see also"'])),
    '(Bell 1992; see also Turner 1969)');
});

test('works added later (by an import) get their notes and appear in the form', () => {
  const { addWorks, build } = window.DRAFT_CITATION;
  assert.equal(build([{ work: 'ref-new' }]), '{cite ref-new | cue:"ref-new"}');
  addWorks([{ id: 'ref-new', note: 'Cox 1995', title: 'Masks and makers' }]);
  assert.equal(build([{ work: 'ref-new' }]), '{cite ref-new | cue:"Cox 1995"}');
  assert.equal(build(window.DRAFT_CITATION.parse('local:ref-new')), '{cite local:ref-new | cue:"Cox 1995"}', 'written local:, found all the same');
  const options = cite.fields[0].fields.find(f => f.name === 'work').options;
  assert.ok(options.some(o => o.value === 'ref-new' && o.label === 'Cox 1995 · Masks and makers'));
  assert.equal(cite.toPreview(cite.fromBlock(['', 'local:ref-new | locator:3'])), '(Cox 1995, 3)');
});

test('local: ids are the same work: chosen in the picker, noted, and written back as they were', () => {
  const { parse, build } = window.DRAFT_CITATION;
  const [item] = parse('local:bell-1992-ritual | locator:"p. 94"');
  assert.equal(item.work, 'bell-1992-ritual', 'the picker sees the work');
  assert.equal(build([item]), '{cite local:bell-1992-ritual | cue:"Bell 1992" | locator:"p. 94"}', 'the note is the work\'s; the form stays');
  const [bare] = parse('bell-1992-ritual');
  assert.equal(build([bare]), '{cite bell-1992-ritual | cue:"Bell 1992"}', 'bare stays bare');
});

test('a changed or new work is written bare, unless that would read as a directive', () => {
  const { parse, build } = window.DRAFT_CITATION;
  const [item] = parse('local:bell-1992-ritual');
  item.work = 'turner-1969-ritual';
  assert.match(build([item]), /^\{cite turner-1969-ritual \|/);
  assert.match(build([{ work: 'list' }]), /^\{cite local:list \|/);
  assert.match(build([{ work: 'list-2001' }]), /^\{cite list-2001 \|/);
});

test('fields separated by spaces (cite.inator 0.5.1) are read, and written back in the style they had', () => {
  const pattern = new RegExp(cite.pattern.source);
  const again = m => cite.toBlock(cite.fromBlock(m.match(pattern)));
  assert.equal(again('{cite bell-1992-ritual cue:"Bell 1992" locator:12}'), '{cite bell-1992-ritual cue:"Bell 1992" locator:12}', 'spaces stay spaces');
  assert.equal(again('{cite bell-1992-ritual cue:"Bell 1991" locator:12}'), '{cite bell-1992-ritual cue:"Bell 1991" locator:12}', 'a cue of the writer\'s own keeps them');
  assert.equal(again('{cite bell-1992-ritual locator:12}'), '{cite bell-1992-ritual cue:"Bell 1992" locator:12}', 'a new cue follows the style');
  assert.equal(again('{cite bell-1992-ritual | locator:12}'), '{cite bell-1992-ritual | cue:"Bell 1992" | locator:12}', 'pipes stay pipes');
  assert.equal(again('{cite bell-1992-ritual  |  cue:"Bell 1992"  |  locator:12}'), '{cite bell-1992-ritual  |  cue:"Bell 1992"  |  locator:12}', 'exact separators kept');
  const [item] = window.DRAFT_CITATION.parse('bell-1992-ritual prefix:see also locator:"p. 4" label:"a | b"');
  assert.deepEqual([item.prefix, item.locator, item.extra], ['see also', 'p. 4', 'label:"a | b"'], 'quoted pipes and spaced values');
  assert.ok(!pattern.test('{cite tags bell-1992-ritual methods:"Methods"}'), 'the tags directive is left alone');
  assert.ok(!pattern.test('{cite endnote heading:"Notes"}'), 'a directive with space-separated options is left alone');
});

test('an import placeholder opens as a citation and keeps its unresolved: option (cite.inator 0.5.1)', () => {
  const pattern = new RegExp(cite.pattern.source);
  const raw = '{cite pending-rivera-2020 | cue:"(Rivera, 2020)" | unresolved:"(Rivera, 2020)"}';
  assert.ok(pattern.test(raw), 'a placeholder is a citation');
  const once = cite.toBlock(cite.fromBlock(raw.match(pattern)));
  assert.equal(once, raw, 'its words are kept: the site has no description of a placeholder');
  assert.equal(cite.toBlock(cite.fromBlock(once.match(pattern))), once, 'a second pass changes nothing');
});

test('finishing a placeholder drops its unresolved:, and only that; a same-work edit keeps everything', () => {
  const pattern = new RegExp(cite.pattern.source);
  const raw = '{cite pending-rivera-2020 | unresolved:"(Rivera, 2020)" | label:"chapter" | locator:12}';
  const data = cite.fromBlock(raw.match(pattern));
  assert.equal(cite.toBlock(data), '{cite pending-rivera-2020 | cue:"pending-rivera-2020" | unresolved:"(Rivera, 2020)" | label:"chapter" | locator:12}', 'same work: kept (no words to keep, so its id)');
  data.items[0].work = 'bell-1992-ritual';
  assert.equal(cite.toBlock(data), '{cite bell-1992-ritual | cue:"Bell 1992" | label:"chapter" | locator:12}', 'new work: unresolved: dropped, the rest left to the writer');
  const again = cite.toBlock(cite.fromBlock(cite.toBlock(data).match(pattern)));
  assert.equal(again, cite.toBlock(data), 'a second pass changes nothing');
  assert.equal(JSON.stringify(cite.bound.fields), '["locator","prefix","tags","extra"]', 'the form marks these when the work changes');
  assert.equal(cite.bound.show('prefix', 'see'), 'Words before it: \u201csee\u201d');
  assert.equal(cite.bound.show('locator', '45'), 'Page: 45');
  // Each option is checked on its own: each tag, each other setting.
  assert.equal(JSON.stringify(cite.bound.parts('tags', ['a', 'b'])), '["a","b"]');
  assert.equal(JSON.stringify(cite.bound.parts('extra', 'label:"chapter" | x:"a | b"')), '["label:\\"chapter\\"","x:\\"a | b\\""]');
  assert.equal(cite.bound.without('extra', 'label:"chapter" | x:"a | b"', 'label:"chapter"'), 'x:"a | b"');
  assert.equal(cite.bound.with('extra', 'x:1', 'label:"chapter"'), 'x:1 | label:"chapter"');
});

test('How it reads shows each choice with the chosen work: cite.inator\'s words when given, an outline from the note without', () => {
  const { components, window } = loadBlock(here + '../src/blocks/citation.js', [{ id: 'bell-1992-ritual', note: 'Bell 1992', title: 'Ritual Theory, Ritual Practice' }]);
  const form = components.citation.fields[0].fields.find(f => f.name === 'form');
  const labels = item => [...form.options(item).map(o => o.label)];
  assert.deepEqual(labels({ work: 'bell-1992-ritual' }), ['(Bell 1992) \u2014 the usual', 'Bell (1992) \u2014 in the sentence',
    'Bell \u2014 author only', '(1992) \u2014 year only', '(Bell) \u2014 no year']);
  assert.deepEqual([...form.options({}).map(o => o.value)], ['', 'narrative', 'author-only', 'suppress-author', 'suppress-year']);
  const asked = [];
  window.DraftForms = { citeExample: m => { asked.push(m); return 'from cite.inator'; } };
  assert.equal(labels({ work: 'bell-1992-ritual' })[1], 'from cite.inator \u2014 in the sentence');
  assert.equal(asked[1], '{cite bell-1992-ritual | form:narrative}');
});

test('a placeholder keeps its words after a reload; a new work never inherits them', () => {
  const pattern = new RegExp(cite.pattern.source);
  const raw = '{cite missing-cox | cue:"Cox, 1995" | locator:"p. 42"}';
  const data = cite.fromBlock(raw.match(pattern));
  assert.equal(cite.toBlock(data), raw, 'the words stay: nothing describes missing-cox');
  assert.equal(cite.toPreview(data), '(Cox, 1995, p. 42)');
  data.items[0].work = 'bell-1992-ritual';
  assert.match(cite.toBlock(data), /^\{cite bell-1992-ritual \| cue:"Bell 1992"/, 'the site describes the new work');
  data.items[0].work = 'other-unknown';
  assert.match(cite.toBlock(data), /^\{cite other-unknown \| cue:"other-unknown"/, 'the old words belong to the old work');
  const known = cite.fromBlock('{cite bell-1992-ritual | cue:"Bell 1991"}'.match(pattern));
  assert.equal(cite.toBlock(known), '{cite bell-1992-ritual | cue:"Bell 1991"}', 'a described work keeps a cue of the writer\'s own (#122)');
  assert.deepEqual({ ...window.DRAFT_CITATION.suggestion(known.items[0]) }, { work: 'bell-1992-ritual', own: 'Bell 1991', suggested: 'Bell 1992' }, 'and the note is suggested instead');
});

test('markers written on several lines open in the block and keep their lines', () => {
  const pattern = new RegExp(cite.pattern.source);
  const again = m => cite.toBlock(cite.fromBlock(m.match(pattern)));
  const multi = '{\n  cite\n  bell-1992-ritual\n  cue:"Bell 1992"\n  locator:"p. 2"\n}';
  assert.ok(pattern.test(multi), 'space and line breaks around the keyword');
  assert.equal(again(multi), multi, 'kept byte for byte');
  assert.equal(again(again(multi)), multi, 'a second pass changes nothing');
  assert.equal(again('{cite\n  bell-1992-ritual\n  locator:12\n}'), '{cite\n  bell-1992-ritual\n  cue:"Bell 1992"\n  locator:12\n}', 'a new cue goes on its own line');
  const data = cite.fromBlock(multi.match(pattern));
  data.items[0].prefix = 'see';
  assert.equal(cite.toBlock(data), '{\n  cite\n  bell-1992-ritual\n  cue:"Bell 1992"\n  locator:"p. 2"\n  prefix:see\n}', 'an added field goes on its own line');
  const two = '{cite bell-1992-ritual | cue:"Bell 1992";\n  turner-1969-ritual | cue:"Turner 1969"}';
  assert.equal(again(two), two, 'the break between works is kept');
  const three = cite.fromBlock(two.match(pattern));
  three.items.push({ work: 'bell-1992-ritual' });
  assert.equal(cite.toBlock(three), '{cite bell-1992-ritual | cue:"Bell 1992";\n  turner-1969-ritual | cue:"Turner 1969";\n  bell-1992-ritual | cue:"Bell 1992"}', 'an added work follows it');
  assert.equal(again('{cite  bell-1992-ritual | cue:"Bell 1992" }'), '{cite  bell-1992-ritual | cue:"Bell 1992" }', 'odd spacing kept');
  for (const d of ['{\n cite\n endnote\n}', '{cite\nlist tags:consent}', '{ cite nocite\n bell-1992-ritual}', '{cite\n  tags bell-1992-ritual methods:"M"}'])
    assert.ok(!pattern.test(d), 'a directive on several lines is still left alone: ' + JSON.stringify(d));
  assert.ok(!pattern.test('{citex bell-1992-ritual}') && !pattern.test('{cite}'), 'only the keyword, followed by a work');
});

test('several-line markers survive a whole page round trip', () => {
  const page = 'Before {\n  cite\n  bell-1992-ritual\n  cue:"Bell 1991"\n} and {cite turner-1969-ritual | locator:3} after.\n';
  const once = roundtrip(cite, page);
  assert.equal(once, 'Before {\n  cite\n  bell-1992-ritual\n  cue:"Bell 1991"\n} and {cite turner-1969-ritual | cue:"Turner 1969" | locator:3} after.\n');
  assert.equal(roundtrip(cite, once), once);
});

test('tags written with spaces or quotes come back as written while unchanged', () => {
  const pattern = new RegExp(cite.pattern.source);
  for (const raw of ['{cite bell-1992-ritual | cue:"Bell 1992" | tags:ritual-theory, consent}',
    '{cite bell-1992-ritual | cue:"Bell 1992" | tags:"ritual-theory, consent"}']) {
    const data = cite.fromBlock(raw.match(pattern));
    assert.equal(cite.toBlock(data), raw, 'unchanged: byte for byte');
    data.items[0].tags = ['consent'];
    assert.equal(cite.toBlock(data), '{cite bell-1992-ritual | cue:"Bell 1992" | tags:consent}', 'changed: written fresh');
  }
});

// cite.inator 0.6 renamed the marker's note: to cue: (a note: marker is malformed in 0.6) and added comment:, the
// writer's own words in the source. The block owns cue:, moves an old note: to it, and never touches comment:.
test('cite.inator 0.6: a cue: marker comes back byte for byte, and a second pass changes nothing', () => {
  const pattern = new RegExp(cite.pattern.source);
  const again = m => cite.toBlock(cite.fromBlock(m.match(pattern)));
  for (const raw of ['{cite bell-1992-ritual | cue:"Bell 1992" | locator:12 | tags:ritual-theory}',
    '{cite bell-1992-ritual cue:"Bell 1992" locator:12}', '{cite local:bell-1992-ritual  |  label:"chapter" |  cue:"Bell 1992"}',
    '{\n  cite\n  bell-1992-ritual\n  cue:"Bell 1992"\n  locator:"p. 2"\n}']) {
    assert.equal(again(raw), raw, raw);
    assert.equal(again(again(raw)), raw, 'second pass: ' + raw);
    assert.equal(markerKind(raw), 'citation', 'cite.inator reads it: ' + raw);
  }
});

test('cite.inator 0.6: an old note: becomes cue:, with every other byte unchanged', () => {
  const pattern = new RegExp(cite.pattern.source);
  const again = m => cite.toBlock(cite.fromBlock(m.match(pattern)));
  const cases = [
    ['{cite bell-1992-ritual | note:"Bell 1992" | locator:12 | tags:ritual-theory, consent}', '{cite bell-1992-ritual | cue:"Bell 1992" | locator:12 | tags:ritual-theory, consent}'],
    ['{cite bell-1992-ritual | note:"Bell 1991" | label:"chapter"}', '{cite bell-1992-ritual | cue:"Bell 1991" | label:"chapter"}'],
    ['{cite bell-1992-ritual note:"Bell 1992" locator:12 prefix:"see"}', '{cite bell-1992-ritual cue:"Bell 1992" locator:12 prefix:"see"}'],
    ['{cite local:bell-1992-ritual  |  locator:3  |  note:"Bell 1992"}', '{cite local:bell-1992-ritual  |  locator:3  |  cue:"Bell 1992"}'],
    ['{\n  cite\n  bell-1992-ritual\n  note:"Bell 1992"\n  locator:"p. 2"\n}', '{\n  cite\n  bell-1992-ritual\n  cue:"Bell 1992"\n  locator:"p. 2"\n}'],
    ['{cite bell-1992-ritual | note:"Bell 1992";\n  turner-1969-ritual | note:"Turner 1969"}', '{cite bell-1992-ritual | cue:"Bell 1992";\n  turner-1969-ritual | cue:"Turner 1969"}'],
    ['{cite missing-cox | note:"Cox, 1995" | locator:"p. 42"}', '{cite missing-cox | cue:"Cox, 1995" | locator:"p. 42"}']
  ];
  for (const [old, now] of cases) {
    assert.equal(markerKind(old), 'malformed', 'cite.inator 0.6 no longer reads it: ' + old);
    assert.equal(again(old), now, old);
    assert.equal(again(now), now, 'a second pass changes nothing: ' + now);
    assert.equal(markerKind(now), 'citation', now);
  }
  assert.equal(cite.toPreview(cite.fromBlock('{cite missing-cox | note:"Cox, 1995"}'.match(pattern))), '(Cox, 1995)', 'an unknown work keeps the old note\'s words');
  assert.equal(cite.toBlock({ items: [{ work: 'missing-cox', written: 'missing-cox', note: 'Cox, 1995' }] }), '{cite missing-cox | cue:"Cox, 1995"}', 'form data saved before 0.6 keeps its words too');
});

test('cite.inator 0.6: a marker with both note: and cue: keeps its cue: and drops the old note:', () => {
  const pattern = new RegExp(cite.pattern.source);
  const again = m => cite.toBlock(cite.fromBlock(m.match(pattern)));
  assert.equal(again('{cite missing-cox | cue:"Cox, 1995" | note:"Cox 1995" | locator:4}'), '{cite missing-cox | cue:"Cox, 1995" | locator:4}');
  assert.equal(again('{cite missing-cox | note:"Cox 1995" | cue:"Cox, 1995" | locator:4}'), '{cite missing-cox | cue:"Cox, 1995" | locator:4}');
  assert.equal(again('{cite missing-cox cue:"Cox, 1995" note:"x" locator:4}'), '{cite missing-cox cue:"Cox, 1995" locator:4}', 'spaces stay spaces');
});

test('cite.inator 0.6: comment: is never touched, in place, through edits and a changed work', () => {
  const pattern = new RegExp(cite.pattern.source);
  const raw = '{cite bell-1992-ritual | comment:"check p. 12; \\"quoted\\" | piped" | cue:"Bell 1992" | locator:12}';
  const data = cite.fromBlock(raw.match(pattern));
  assert.equal(cite.toBlock(data), raw, 'byte for byte');
  data.items[0].locator = '13';
  assert.equal(cite.toBlock(data), raw.replace('locator:12', 'locator:13'), 'an edit elsewhere leaves it alone');
  data.items[0].work = 'turner-1969-ritual';
  assert.match(cite.toBlock(data), /^\{cite turner-1969-ritual \| comment:"check p\. 12; \\"quoted\\" \| piped" \| cue:"Turner 1969"/,
    'a changed work: kept as written (the form asks the writer about it with the other settings)');
  const old = '{cite bell-1992-ritual | note:"Bell 1992" | comment:"mine"}';
  assert.equal(cite.toBlock(cite.fromBlock(old.match(pattern))), '{cite bell-1992-ritual | cue:"Bell 1992" | comment:"mine"}');
});

test('cite.inator 0.6: an import placeholder keeps its own cue and its comment', () => {
  const pattern = new RegExp(cite.pattern.source);
  const raw = '{cite pending-okafor-2019 | cue:"Okafor, 2019" | comment:"Original: (Okafor, 2019) No matching bibliography entry."}';
  const data = cite.fromBlock(raw.match(pattern));
  assert.equal(cite.toBlock(data), raw, 'the site has no description of a placeholder: its words stay');
  assert.equal(cite.toPreview(data), '(Okafor, 2019)');
  assert.equal(markerKind(raw), 'citation');
  data.items[0].work = 'bell-1992-ritual';
  assert.match(cite.toBlock(data), /cue:"Bell 1992"/, 'the chosen work gets its own cue, never the placeholder\'s');
});

test('cite.inator 0.6: a whole page with old note: markers, on one line and several, settles in one pass', () => {
  const page = 'A {cite bell-1992-ritual | note:"Bell 1991" | locator:3}, and {\n  cite\n  turner-1969-ritual\n  note:"Turner 1969"\n  prefix:"see"\n}.\n';
  const once = roundtrip(cite, page);
  assert.equal(once, 'A {cite bell-1992-ritual | cue:"Bell 1991" | locator:3}, and {\n  cite\n  turner-1969-ritual\n  cue:"Turner 1969"\n  prefix:"see"\n}.\n');
  assert.equal(roundtrip(cite, once), once);
});

// A host's trial (contamination's writing desk): its 0.4.0-era wrapper put its own cue: in the item's other options,
// and the block wrote a second cue:, which cite.inator reads as malformed. The block owns cue: and writes one.
test('a cue: among the other options is replaced by the block\'s, never written as a second one', () => {
  const { build } = window.DRAFT_CITATION;
  const one = build([{ work: 'bell-1992-ritual', extra: 'cue:"Bell, 1992"' }]);
  assert.equal(one, '{cite bell-1992-ritual | cue:"Bell 1992"}');
  assert.equal(markerKind(one), 'citation');
  assert.equal(build([{ work: 'bell-1992-ritual', locator: '4', extra: 'label:"a" | cue:"Bell, 1992" | x:1' }]),
    '{cite bell-1992-ritual | cue:"Bell 1992" | locator:4 | label:"a" | x:1}', 'the other options stay, in order');
  assert.equal(build([{ work: 'someone-2001-unknown', extra: 'cue:"Someone, 2001"' }]), '{cite someone-2001-unknown | cue:"Someone, 2001"}',
    'a work the site doesn\'t describe keeps the words given with it');
  const pattern = new RegExp(cite.pattern.source);
  const again = m => cite.toBlock(cite.fromBlock(m.match(pattern)));
  assert.equal(again(one), one, 'a second pass changes nothing');
});

test('a marker read with two cue: keeps the first, says so, and saving repairs it', () => {
  const pattern = new RegExp(cite.pattern.source);
  const raw = '{cite missing-cox | cue:"Cox (1995)" | locator:4 | cue:"Cox, 1995"}';
  assert.equal(markerKind(raw), 'malformed');
  const data = cite.fromBlock(raw.match(pattern));
  assert.equal(data.items[0].cue, 'Cox (1995)', 'the first is kept');
  const out = cite.toBlock(data);
  assert.equal(out, '{cite missing-cox | cue:"Cox (1995)" | locator:4}');
  assert.equal(markerKind(out), 'citation');
  assert.equal(cite.repairs(data).length, 1, 'the form is told, so Save is available');
  assert.match(cite.repairs(data)[0], /second cue/);
  assert.equal(cite.repairs(cite.fromBlock(out.match(pattern))).length, 0, 'once repaired, nothing to say');
  assert.equal(cite.toBlock(cite.fromBlock(out.match(pattern))), out, 'a second pass changes nothing');
  const three = '{cite bell-1992-ritual cue:"Bell 1992" cue:"x" cue:"y" locator:2}';
  const d3 = cite.fromBlock(three.match(pattern));
  assert.equal(cite.toBlock(d3), '{cite bell-1992-ritual cue:"Bell 1992" locator:2}', 'spaces stay spaces');
  assert.match(cite.repairs(d3)[0], /2 extra cues/);
  assert.equal(cite.repairs(cite.fromBlock('{cite bell-1992-ritual | cue:"Bell 1992" | note:"x"}'.match(pattern))).length, 0, 'an old note: beside a cue: is not a second cue');
});

// cite.inator's shared compatibility fixtures (commit 5ca53a5, fixtures/shared-citation-compatibility.json).
test('a marker with a quote left open is not opened, so it stays exactly as written', () => {
  const raw = '{cite bell-1992-ritual cue:"unfinished}';
  assert.equal(markerKind(raw), 'malformed');
  for (const page of [raw, 'Before ' + raw + ' after.', 'A ' + raw + ' and {cite bell-1992-ritual} b.', raw + '\n\nLater "quoted" words.'])
    assert.equal(withoutCues(roundtrip(cite, page)), withoutCues(page), JSON.stringify(page));
  assert.equal(roundtrip(cite, 'A ' + raw + ' and {cite bell-1992-ritual} b.'),
    'A ' + raw + ' and {cite bell-1992-ritual | cue:"Bell 1992"} b.', 'the next marker still opens');
});

test('braces inside a quoted value: the marker opens, and goes back unchanged but for its cue', () => {
  const raw = '{cite bell-1992-ritual | prefix:"see {ref eq:a}"}';
  assert.equal(markerKind(raw), 'citation');
  const pattern = new RegExp(cite.pattern.source);
  const data = cite.fromBlock(raw.match(pattern));
  assert.equal(data.items[0].prefix, 'see {ref eq:a}');
  const out = cite.toBlock(data);
  assert.equal(out, '{cite bell-1992-ritual | cue:"Bell 1992" | prefix:"see {ref eq:a}"}');
  assert.equal(markerKind(out), 'citation');
  assert.equal(cite.toBlock(cite.fromBlock(out.match(pattern))), out, 'a second pass changes nothing');
  const page = 'See ' + raw + ' and {cite a | label:"x}y" | locator:"{3}"} too.';
  const once = roundtrip(cite, page);
  assert.equal(withoutCues(once), withoutCues(page));
  assert.equal(roundtrip(cite, once), once, 'a second pass over the page changes nothing');
  // A brace typed into the form is written quoted, and read back the same.
  const typed = cite.toBlock({ items: [{ work: 'bell-1992-ritual', prefix: 'see {x}' }] });
  assert.equal(typed, '{cite bell-1992-ritual | cue:"Bell 1992" | prefix:"see {x}"}');
  assert.equal(markerKind(typed), 'citation');
  assert.equal(cite.fromBlock(typed.match(pattern)).items[0].prefix, 'see {x}');
});
