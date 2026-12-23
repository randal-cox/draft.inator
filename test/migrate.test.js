// Moving a site to one citation keyword (tools/migrate.js; cite.inator 0.5.1, draft.inator #33).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { migrateText } from '../tools/migrate.js';
import { main } from '../tools/cli.js';
import { markerKind } from '../vendor/citation-inator/citation-tools.mjs';

const before = 'A {citation bell-1992-ritual | locator:12}. Short {cite turner-1969}. Tagged {citation tags}.\n\n' +
  '`{citation in code}`\n\n```\n{citation fenced}\n```\n\nEscaped \\{citation x}. <code>{citation html}</code>\n\n{endnotes}\n\n{citation endnote}\n';

test('only the keyword changes; code, escapes, and other text are untouched', () => {
  const { text, changes } = migrateText(before);
  assert.equal(text, before
    .replace('{citation bell-1992-ritual', '{cite bell-1992-ritual')
    .replace('{citation tags}', '{cite local:tags}')
    .replace('{endnotes}', '{cite endnote}')
    .replace('{citation endnote}', '{cite endnote}'));
  assert.equal(changes.filter(c => !c.review).length, 4);
  for (const m of text.match(/(?<![`\\])\{cite [^}]*\}/g)) assert.notEqual(markerKind(m), 'malformed', m);
  assert.equal(markerKind('{cite local:tags}'), 'citation', 'a work named tags stays a work');
});

test('running it again changes nothing', () => {
  const once = migrateText(before).text;
  const twice = migrateText(once);
  assert.equal(twice.text, once);
  assert.deepEqual(twice.changes, []);
});

test('an old short-form {cite <directive word>} is flagged for a person, never rewritten', () => {
  const { text, changes } = migrateText('Old {citation a}. Ambiguous {cite endnote}.');
  assert.equal(text, 'Old {cite a}. Ambiguous {cite endnote}.');
  assert.match(changes.find(c => c.review).review, /Check it by hand/);
  assert.deepEqual(migrateText(text).changes, [], 'once migrated, {cite endnote} is the directive and not flagged again');
});

test('another target keyword rewrites the old short form too', () => {
  assert.equal(migrateText('{citation a} {cite b} {cite list}', { to: 'reference' }).text, '{reference a} {reference b} {reference local:list}');
});

test('the command: exits 1 while markers are left, rewrites with --write, then passes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'draft-migrate-'));
  fs.writeFileSync(path.join(dir, 'a.md'), before);
  const lines = [], out = s => lines.push(s), err = s => lines.push(s);
  assert.equal(main(['migrate', dir], { out, err }), 1);
  assert.equal(fs.readFileSync(path.join(dir, 'a.md'), 'utf8'), before, 'check mode writes nothing');
  assert.equal(main(['migrate', '--write', dir], { out, err }), 0);
  assert.equal(main(['migrate', dir], { out, err }), 0);
  assert.match(lines.at(-1), /Every marker uses \{cite …\}/);
});

test('the command names each line to check by file, line, and column', async () => {
  const { main } = await import('../tools/cli.js');
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'di-migrate-')), file = path.join(dir, 'a.md');
  fs.writeFileSync(file, '{citation x}\n\n{cite endnote}\n');
  const errs = [];
  main(['migrate', file], { out: () => {}, err: s => errs.push(s) });
  assert.match(errs[0], /a\.md:3:1: check: /);
});

// cite.inator 0.6 renamed the marker's note: to cue:. migrate moves it too, by cite.inator's own migrateCitationCues:
// only the field's name changes; code and prose are left alone. No citation cache is needed.
test('migrate moves note: to cue: (cite.inator 0.6), leaves code and prose alone, and settles', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'draft-cue-'));
  const md = 'A {citation bell-1992-ritual | note:"Bell 1992" | locator:12}, a note: in prose, and `{cite x | note:"in code"}`.\n\n' +
    '```\n{cite y | note:"fenced"}\n```\n\n{\n  cite\n  turner-1969-ritual\n  note:"Turner 1969"\n}\n';
  const html = '<p>B {cite bell-1992-ritual | note:"Bell 1992" | comment:"note: mine"}</p><code>{cite z | note:"code"}</code>\n';
  fs.writeFileSync(path.join(dir, 'a.md'), md);
  fs.writeFileSync(path.join(dir, 'b.html'), html);
  const lines = [], out = s => lines.push(s), err = s => lines.push(s);
  assert.equal(main(['migrate', dir], { out, err }), 1, 'check mode: changes are left');
  assert.equal(fs.readFileSync(path.join(dir, 'a.md'), 'utf8'), md, 'check mode writes nothing');
  assert.equal(main(['migrate', '--write', dir], { out, err }), 0);
  assert.equal(fs.readFileSync(path.join(dir, 'a.md'), 'utf8'), md
    .replace('{citation bell-1992-ritual | note:', '{cite bell-1992-ritual | cue:')
    .replace('  note:"Turner 1969"', '  cue:"Turner 1969"'));
  assert.equal(fs.readFileSync(path.join(dir, 'b.html'), 'utf8'), html.replace('| note:"Bell 1992"', '| cue:"Bell 1992"'), 'comment: and code untouched');
  assert.equal(main(['migrate', dir], { out, err }), 0);
  assert.match(lines.at(-1), /Every marker uses \{cite …\} and cue:/);
});

test('the cues command (notes is its old name) fails on an old note:, and --write moves it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'draft-cues-'));
  const cache = path.join(dir, 'citations.json');
  fs.copyFileSync(new URL('../examples/sample-site/citations.json', import.meta.url), cache);
  fs.writeFileSync(path.join(dir, 'a.md'), 'A {cite bell-1992-ritual | note:"Bell 1992" | locator:12}.\n');
  const lines = [], out = s => lines.push(s), err = s => lines.push(s);
  const args = ['--cache', cache, '--style', 'chicago-author-date', path.join(dir, 'a.md')];
  assert.equal(main(['cues', ...args], { out, err }), 1);
  assert.ok(lines.some(l => /a\.md:1:28 {2}note: → cue:/.test(l)), lines.join('\n'));
  assert.equal(main(['notes', ...args], { out, err }), 1, 'the old name still works');
  assert.equal(main(['cues', '--write', ...args], { out, err }), 0);
  assert.equal(fs.readFileSync(path.join(dir, 'a.md'), 'utf8'), 'A {cite bell-1992-ritual | cue:"Bell 1992" | locator:12}.\n');
  assert.equal(main(['cues', ...args], { out, err }), 0);
  assert.match(lines.at(-1), /All cues are current/);
});
