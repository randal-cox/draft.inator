// The build tools, on the sample site (examples/sample-site). Each test works on a fresh copy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { loadSettings } from '../tools/site.js';
import { checkCues, checkNotes } from '../tools/notes.js';
import { totalTags, recordTags } from '../tools/tags.js';
import { buildWorks, worksJs, topicsFrom } from '../tools/works.js';
import { main } from '../tools/cli.js';
import { loadBlock, roundtrip, roundtripMarkdown } from './harness.js';

const here = path.dirname(new URL(import.meta.url).pathname);
function site() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'draft-inator-'));
  fs.cpSync(path.join(here, '../examples/sample-site'), dir, { recursive: true });
  return { dir, settings: loadSettings(path.join(dir, 'draft-inator.json')), read: f => fs.readFileSync(path.join(dir, 'content/essays', f), 'utf8') };
}
const quiet = () => { const lines = []; return { out: s => lines.push(s), err: s => lines.push(s), lines }; };
// What the cues check may change: a cue, and the name of an old note: (cite.inator 0.6).
const withoutCues = s => s.replace(/ \| (?:cue|note):"(?:[^"\\]|\\.)*"/g, '');

test('cues: check mode finds stale and missing cues, and an old note:, and changes nothing', () => {
  const { settings, read } = site();
  const before = read('ritual.md');
  const result = checkCues(settings);
  assert.equal(result.stale, 2);
  assert.equal(result.migrated, 1, 'the sample keeps one marker written before cite.inator 0.6');
  assert.deepEqual(result.files[0].migrated.map(m => [m.at, m.was, m.now]), [['5:38', 'note:', 'cue:']]);
  assert.deepEqual(result.files[0].stale.map(s => [s.was, s.now]),
    [['', ' | cue:"Turner 1969"'], ['cue:"Bell 1991"', 'cue:"Bell 1992"']]);
  assert.equal(read('ritual.md'), before);
  assert.equal(checkNotes, checkCues, 'the old name still works');
});

test('cues: writing changes nothing but cues (and an old note:\'s name), and a second pass changes nothing', () => {
  const { settings, read } = site();
  const before = read('ritual.md');
  checkCues(settings, { write: true });
  const after = read('ritual.md');
  assert.equal(withoutCues(after), withoutCues(before));
  assert.ok(after.includes('{cite bell-1992-ritual | cue:"Bell 1992" | tags:ritual-theory,attachment}'), 'the old note: is now a current cue: in place');
  assert.ok(!/note:/.test(after));
  assert.ok(after.includes('`{citation bell-1992-ritual}`'), 'code is left alone (the migration left it too)');
  assert.ok(after.includes('{cite smith-2003-rites | cue:"Smith 2003"}'), 'an unresolved work keeps its note');
  assert.ok(after.includes('{cite endnote}'));
  const again = checkCues(settings, { write: true });
  assert.equal(again.stale, 0);
  assert.equal(again.migrated, 0);
  assert.deepEqual(again.written, []);
});

test('cues: unresolved works are reported, not rewritten', () => {
  const { settings } = site();
  const d = checkCues(settings).files.flatMap(f => f.diagnostics);
  // cite.inator 0.6: an unresolved work with a cue is a placeholder, its cue the provisional citation.
  assert.ok(d.some(x => x.code === 'citation-unresolved-placeholder' && x.identifier === 'local:smith-2003-rites'));
});

test('tags: totals from markers, with curator additions and blocks, all reported', () => {
  const { settings } = site();
  const result = totalTags(settings);
  assert.deepEqual(recordTags(result), {
    'ainsworth-1978-patterns': ['attachment'],
    'bell-1992-ritual': ['consent', 'ritual-theory'],
    'turner-1969-ritual': ['ritual-theory']
  });
  assert.deepEqual(result.works['bell-1992-ritual'].counts, { attachment: 1, 'ritual-theory': 3 });
  assert.deepEqual(result.works['bell-1992-ritual'].added, ['consent']);
  assert.deepEqual(result.works['bell-1992-ritual'].blocked, ['attachment']);
  // cite.inator's tools also report the sample's deliberately unresolved work, which is right. The marker still
  // written note: is counted as if it said cue: (not reported as malformed).
  assert.deepEqual(result.notes.map(n => n.replace(/^.*: /, '')), ['citation-unresolved-placeholder local:smith-2003-rites']);
});

test('tags: unknown topics and stray curation are noted, never dropped silently', () => {
  const { settings } = site();
  settings.curation = { 'turner-1969-ritual': { add: ['liminality'] }, 'nobody-2000': { add: ['consent'] } };
  const { works, notes } = totalTags(settings);
  assert.ok(works['turner-1969-ritual'].tags.includes('performance'), 'kept: unknown topics are a note, not a removal');
  assert.ok(notes.includes('turner-1969-ritual: performance is not a known topic'));
  assert.ok(notes.includes('turner-1969-ritual: liminality is not a known topic'));
  assert.ok(notes.includes('curation for nobody-2000: no citation of it carries tags'));
  assert.ok(notes.includes('nobody-2000: not in the citation cache'));
});

test('works: every record, its note in the site style, unresolved ones listed', () => {
  const { settings } = site();
  const { works, unresolved } = buildWorks(settings);
  assert.deepEqual(works.map(w => [w.id, w.note]), [
    ['ainsworth-1978-patterns', 'Ainsworth et al. 1978'], ['bell-1992-ritual', 'Bell 1992'],
    ['smith-2003-rites', 'Smith 2003'], ['turner-1969-ritual', 'Turner 1969']]);
  assert.deepEqual(unresolved, [{ id: 'smith-2003-rites', note: 'Smith 2003', from: 'citationText' }]);
  assert.equal(buildWorks({ ...settings, style: undefined }).works[1].note, 'Bell, 1992', 'the style decides the wording');
});

test('works: works.js loads in a browser context and is stable', () => {
  const { settings } = site();
  const text = worksJs({ ...buildWorks(settings), topics: topicsFrom(settings) });
  const window = {};
  vm.runInNewContext(text, { window });
  assert.equal(window.DRAFT_WORKS.length, 4);
  assert.equal(window.DRAFT_TOPICS[0].id, 'ritual-theory');
  assert.equal(worksJs({ ...buildWorks(settings), topics: topicsFrom(settings) }), text);
});

test('the Cite block and the cues check agree, so saving in the editor never makes a cue stale', () => {
  const { settings, read } = site();
  const { components } = loadBlock(path.join(here, '../src/blocks/citation.js'), buildWorks(settings).works);
  const file = path.join(settings.content[0], 'essays/ritual.md');
  fs.writeFileSync(file, roundtrip(components.citation, read('ritual.md')));
  // The missing cue is written; the one cue that differs from its work's note is the writer's own (#122), kept, and
  // still reported by the check (for draft-inator cues --write, a person's explicit choice).
  const after = checkCues(settings);
  assert.deepEqual(after.files.flatMap(f => f.stale.map(s => [s.was, s.now])), [['cue:"Bell 1991"', 'cue:"Bell 1992"']]);
});

test('command line: cues exits 1 when stale, 0 after --write; works --check', () => {
  const { dir } = site();
  const config = path.join(dir, 'draft-inator.json');
  assert.equal(main(['cues', '--config', config], quiet()), 1);
  assert.equal(main(['cues', '--config', config, '--write'], quiet()), 0);
  assert.equal(main(['cues', '--config', config], quiet()), 0);
  fs.rmSync(path.join(dir, 'works.js'));
  assert.equal(main(['works', '--config', config, '--check'], quiet()), 1, 'no works.js yet');
  assert.equal(main(['works', '--config', config], quiet()), 0);
  assert.equal(main(['works', '--config', config, '--check'], quiet()), 0);
  assert.equal(main(['bogus'], quiet()), 2);
});

test('the sample site\'s works.js (used by the demos) is current', () => {
  const config = path.join(here, '../examples/sample-site/draft-inator.json');
  assert.equal(main(['works', '--config', config, '--check'], quiet()), 0, 'run: node tools/cli.js works --config examples/sample-site/draft-inator.json');
});

test('year letters: the notes check, works.js, and the Cite block all say "Cox 1995", so they never undo each other', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'draft-inator-'));
  const rec = (id, given) => ({ id, type: 'book', state: 'resolved', title: 'On ' + given, authors: [{ family: 'Cox', given }], issued: [1995] });
  const cache = { schema: 'citation-inator.cache.v1', records: [rec('cox-1995-rites', 'Ann'), rec('cox-1995-masks', 'Ann')] };
  fs.writeFileSync(path.join(dir, 'page.md'), 'Rites {cite cox-1995-rites} and masks {cite cox-1995-masks | locator:4}.\n');
  const settings = { cache, style: 'chicago-author-date', content: [dir] };
  checkCues(settings, { write: true });
  const written = fs.readFileSync(path.join(dir, 'page.md'), 'utf8');
  assert.equal(written, 'Rites {cite cox-1995-rites | cue:"Cox 1995"} and masks {cite cox-1995-masks | locator:4 | cue:"Cox 1995"}.\n');
  const { components } = loadBlock(path.join(here, '../src/blocks/citation.js'), buildWorks(settings).works);
  fs.writeFileSync(path.join(dir, 'page.md'), roundtrip(components.citation, written));
  assert.equal(checkCues(settings).stale, 0, 'saving in the editor leaves nothing stale');
  settings.noteContext = 'article';
  assert.equal(checkCues(settings).stale, 2, 'a site that wants article notes can still have them');
});

test('repeated cycles of editor save, notes --write, and check stay stable', () => {
  const { settings, read } = site();
  const { components } = loadBlock(path.join(here, '../src/blocks/citation.js'), buildWorks(settings).works);
  const file = path.join(settings.content[0], 'essays/ritual.md');
  checkCues(settings, { write: true });
  const settled = read('ritual.md');
  for (let i = 0; i < 3; i++) {
    fs.writeFileSync(file, roundtripMarkdown(components.citation, read('ritual.md')));   // a writer opens and saves every citation
    assert.equal(checkCues(settings, { write: true }).written.length, 0, `cycle ${i + 1}: notes --write changed nothing`);
    assert.equal(checkCues(settings).stale, 0, `cycle ${i + 1}: the check passes`);
    assert.equal(read('ritual.md'), settled, `cycle ${i + 1}: the file is byte-for-byte the same`);
  }
});
