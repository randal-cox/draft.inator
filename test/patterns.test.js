// The blocks' patterns run in linear time and match exactly what the older patterns matched.
//
// The Cite block's older pattern let three quantifiers share one run of spaces ("\s+", a lazy body that also took
// spaces, then "\s*"), so "{cite " and thousands of spaces with no closing brace took seconds (×8 for each doubling).
// The wrapped table's opening line and the delimiter row had the same fault, more mildly (×4). The patterns now take
// each run of spaces whole. Each older pattern is kept here, word for word, and the new one must agree with it on every
// string: the same matches, at the same places, with the same groups, found one at a time, all at once ('g'), and
// anchored (as test/conformance.test.js uses the Cite block's). Locally this was run on 400,000 strings per pattern
// with no difference; a seeded few thousand are checked on each run.
//
// 0.6.x: the Cite pattern reads a quoted value whole, as citation.inator's markerKind does (cite.inator's shared
// compatibility fixtures, 5ca53a5): braces inside quotes are part of the value ({cite a | prefix:"see {ref eq:a}"}),
// and a quote left open means it isn't a marker ({cite a cue:"unfinished}). So the reference is the older pattern
// with one more alternative, a quoted value, and a bare quote no longer a character of its own (CITE_SPEC). On text
// with no quote the two references are the same, and the new pattern still agrees with OLD_CITE there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { citePattern, FIGURE_PATTERN } from '../src/editor/numbering.js';
import { DELIM, TABLE_OPEN } from '../src/editor/tables.js';
import { BREAK } from '../src/editor/breaks.js';
import { findMath } from '../src/editor/crossref.js';
import { numberDocument } from '../src/editor/numbering.js';

const root = new URL('..', import.meta.url).pathname;

// The older patterns, as they were in 0.5.0.
const OLD_CITE = kw => new RegExp('\\{\\s*' + kw + '\\s+(?!\\s*(?:endnote(?:[\\s|}])|(?:list|nocite|tags)\\s|(?:evidence|credit)(?:[\\s|}])))((?:[^{}\\\\]|\\\\.)*?)\\s*\\}');
const CITE_SPEC = kw => new RegExp('\\{\\s*' + kw + '\\s+(?!\\s*(?:endnote(?:[\\s|}])|(?:list|nocite|tags)\\s|(?:evidence|credit)(?:[\\s|}])))((?:[^{}\\\\"]|\\\\.|"(?:[^"\\\\]|\\\\.)*")*?)\\s*\\}');
const OLD_DELIM = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;
const OLD_TABLE_OPEN = /^\{table(?:\s+(.*))?\}\s*$/;

// The Cite block itself, for a keyword (window.DRAFT_CITATION_KEYWORD), as Sveltia loads it.
function blockPattern(keyword) {
  const captured = {}, win = { DRAFT_WORKS: [], ...(keyword && { DRAFT_CITATION_KEYWORD: keyword }) };
  win.CMS = { registerEditorComponent: c => { captured[c.id] = c; } };
  vm.runInNewContext(fs.readFileSync(root + 'src/blocks/citation.js', 'utf8'), { window: win, CMS: win.CMS });
  return captured.citation.pattern;
}

// A small seeded generator (the same strings on every run).
function random(seed) {
  return () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
}
const KEYWORDS = ['cite', 'citation', 'c-x'];
const PIECES = ['{', '}', '\\', '\\', ' ', ' ', '  ', '\t', '\n', '\r', '\u00a0', '\u2028', '|', ':', '"', '$', 'a', 'b', 'x1', '-',
  'endnote', 'list', 'nocite', 'tags', 'evidence', 'credit', 'list-2001', 'endnotes', 'cue:', 'form:', 'locator:12',
  '\\{', '\\}', '\\ ', '\\\n', '{cite ', '{ \n cite\n ', '{figure ', '$a{b}$'];
PIECES.push('"', '"{', '}"', 'prefix:"see {ref eq:a}"', '\\"');
function marker(rnd, kw) {
  const pick = a => a[Math.floor(rnd() * a.length)];
  // Markers start whole, split over lines, after text, and nested in a figure's caption.
  let s = rnd() < 0.85 ? pick(['{' + kw + ' ', '{' + kw, '{ ' + kw + '\n', '{\n  ' + kw + '\n  ', 'x {' + kw + '  ',
    '{figure /a.png | caption:"see {' + kw + ' ']) : '';
  for (let i = Math.floor(rnd() * 14); i > 0; i--) s += rnd() < 0.15 ? kw : pick(PIECES);
  if (rnd() < 0.5) s += pick(['}', ' }', '\n}', '}"', '} x', '}}', '\\}', '} {' + kw + ' b}', ' | label:fig:a}']);
  return s;
}
const one = (re, s) => JSON.stringify((m => m && [m.index, ...m])(re.exec(s)));
const every = (re, s) => JSON.stringify([...s.matchAll(re)].map(m => [m.index, ...m]));
function agree(oldRe, newRe, s, label) {
  const g = r => new RegExp(r.source, r.flags + 'g'), a = r => new RegExp('^(?:' + r.source + ')$', r.flags);
  assert.equal(one(newRe, s), one(oldRe, s), `${label}, exec: ${JSON.stringify(s)}`);
  assert.equal(every(g(newRe), s), every(g(oldRe), s), `${label}, all: ${JSON.stringify(s)}`);
  assert.equal(one(a(newRe), s), one(a(oldRe), s), `${label}, anchored: ${JSON.stringify(s)}`);
}

test('the Cite pattern matches exactly what the reference does, groups and all (seeded strings, every keyword)', () => {
  const rnd = random(20261224), blocks = Object.fromEntries(KEYWORDS.map(k => [k, blockPattern(k === 'cite' ? null : k)]));
  let matched = 0, quoted = 0, unquoted = 0;
  for (let i = 0; i < 6000; i++) {
    const kw = rnd() < 0.7 ? 'cite' : KEYWORDS[Math.floor(rnd() * KEYWORDS.length)], s = marker(rnd, kw);
    agree(CITE_SPEC(kw), citePattern(kw), s, 'citePattern(' + kw + ')');
    agree(CITE_SPEC(kw), blocks[kw], s, 'the block, ' + kw);
    if (!s.includes('"')) { agree(OLD_CITE(kw), citePattern(kw), s, 'citePattern(' + kw + '), no quotes, as 0.5.0'); unquoted++; }
    if (CITE_SPEC(kw).test(s)) { matched++; if (/"/.test(CITE_SPEC(kw).exec(s)[0])) quoted++; }
  }
  assert.ok(matched > 1000 && quoted > 100 && unquoted > 1000, `enough of them are markers (${matched}, ${quoted} with quotes; ${unquoted} strings without)`);
});

test('the Cite pattern agrees on the cases that matter by name', () => {
  const cases = ['{cite a}', '{cite  a  }', '{cite\n a\n}', '{ cite a}', '{cite}', '{cite }', '{cite   }', '{cite a\\}', '{cite a\\ }',
    '{cite a\\\\ }', '{cite a\\\nb}', '{cite a {b}', '{cite a\u00a0}', '{cite a\u2028b }', '{cite endnote}', '{cite  endnote | x}',
    '{cite endnotes}', '{cite list a}', '{cite list-2001}', '{cite listing}', '{cite tags x}', '{cite tags}', '{cite evidence}',
    '{cite credit-x}', '{cite nocite a}', '{cite\tnocite\ta}', '{figure /a.png | caption:"{cite a | cue:\\"x\\"}" | label:fig:a}',
    '{cite a | locator:"p. 3" | cue:"Bell 1992"}', '{cite a}{cite b}', '\\{cite a}', '{cite a; b}', '{citation a}',
    '{cite work cue:"unfinished}', '{cite work | prefix:"see {ref eq:a}"}', '{cite a | cue:"x\\"}', '{cite a | cue:"x\\\\"}',
    '{cite a"b}', '{cite a "} b" }', '{cite a | cue:"x"} "y"}', '{cite a | cue:"} {cite b}'];
  for (const kw of KEYWORDS) for (const s of cases) {
    agree(CITE_SPEC(kw), citePattern(kw), s.replace(/cite/g, kw), kw);
    if (!s.includes('"')) agree(OLD_CITE(kw), citePattern(kw), s.replace(/cite/g, kw), kw + ', as 0.5.0');
  }
});

test('the table patterns match exactly what the older ones did', () => {
  const rnd = random(7), pick = a => a[Math.floor(rnd() * a.length)];
  let rows = 0, opens = 0;
  for (let i = 0; i < 4000; i++) {
    const row = Array.from({ length: Math.floor(rnd() * 12) }, () => pick(['|', '-', '-', '--', ':', ' ', '\t', ' ', 'x', '\n', '\u00a0'])).join('');
    agree(OLD_DELIM, DELIM, row, 'delimiter row');
    if (OLD_DELIM.test(row)) rows++;
    const open = '{table' + Array.from({ length: Math.floor(rnd() * 10) }, () => pick([' ', ' ', '\t', '\n', '\u2028', 'label:tab:a', '|', '}', '"', 'x', '{'])).join('')
      + pick(['}', ' }', '}  ', '} x', '', '}\n']);
    agree(OLD_TABLE_OPEN, TABLE_OPEN, open, 'table opening line');
    if (OLD_TABLE_OPEN.test(open)) opens++;
  }
  assert.ok(rows > 500 && opens > 300, `enough of them match (${rows} rows, ${opens} opening lines)`);
});

// Each takes well under a millisecond now; 50 ms leaves room for a slow machine. The older Cite pattern took about
// 2.8 s on 2,000 spaces, and would take hours on 20,000.
const K = 20000, SPACES = ' '.repeat(K);
const quick = (label, run) => {
  run();   // once to compile
  const t = performance.now();
  run();
  const ms = performance.now() - t;
  assert.ok(ms < 50, `${label}: ${ms.toFixed(1)} ms`);
};

test('the Cite pattern runs in linear time on adversarial text', () => {
  const g = new RegExp(citePattern().source, 'g'), block = new RegExp(blockPattern(null).source, 'g');
  for (const [label, s] of [
    ['20,000 spaces, no closing brace', '{cite ' + SPACES],
    ['spaces, then a word', '{cite ' + SPACES + 'x'],
    ['spaces, then an opening brace', '{cite a' + SPACES + '{'],
    ['backslashes', '{cite ' + '\\'.repeat(K)],
    ['escaped spaces', '{cite ' + '\\ '.repeat(K / 2)],
    ['tabs, line breaks, and spaces', '{cite ' + ' \t\n\r'.repeat(K / 4)],
    ['many short words, no closing brace', '{cite ' + 'a '.repeat(K / 2)],
    ['many markers left open', '{cite  '.repeat(K / 7)],
    ['spaces before the keyword', '{' + SPACES + 'cite'],
    ['spaces before a directive', '{cite' + SPACES + 'endnote'],
    ['a quote left open', '{cite a "' + 'x '.repeat(K / 2)],
    ['a quote left open, braces after it', '{cite a "' + '{} '.repeat(K / 3)],
    ['many quotes, the last left open', '{cite a ' + '"x" '.repeat(K / 4) + '"'],
    ['many markers, each with a quote left open', '{cite a "'.repeat(K / 9)],
    ['quotes and braces alternating', '{cite a "{cite b "'.repeat(K / 18)],
    ['escaped quotes inside a quote', '{cite a "' + '\\"'.repeat(K / 2)]]) {
    quick(label, () => [...s.matchAll(g)]);
    quick(label + ' (the block)', () => [...s.matchAll(block)]);
  }
  quick('numberDocument on 5,000 spaces', () => numberDocument('{cite ' + ' '.repeat(5000)));
});

test('the other block patterns run in linear time on adversarial text', () => {
  quick('table opening line', () => TABLE_OPEN.exec('{table' + SPACES + 'x'));
  quick('table opening line, many braces', () => TABLE_OPEN.exec('{table' + ' a}'.repeat(K / 3) + 'x'));
  quick('delimiter row, spaces', () => DELIM.exec('-' + SPACES + 'x'));
  quick('delimiter row, leading spaces', () => DELIM.exec(SPACES + 'x'));
  quick('delimiter row, cells', () => DELIM.exec('|' + ' - |'.repeat(K / 4) + 'x'));
  quick('figure, spaces', () => FIGURE_PATTERN.exec('{figure ' + SPACES));
  quick('figure, nested markers', () => FIGURE_PATTERN.exec('{figure ' + '{a{b}c}'.repeat(K / 7) + 'x'));
  quick('figure, backslashes', () => FIGURE_PATTERN.exec('{figure ' + '\\'.repeat(K)));
  quick('break', () => BREAK.exec('   {break   ' + 'a'.repeat(K) + SPACES + '|' + SPACES + 'x'));
  quick('maths, unclosed $$', () => findMath('$$a' + '\n$'.repeat(K / 2)));
  quick('maths, many $', () => findMath(('$a' + ' '.repeat(50)).repeat(K / 52)));
  quick('maths, backslashes', () => findMath('$' + '\\a'.repeat(K / 2)));
  quick('refs', () => findMath('{ref eq:' + 'a'.repeat(K)));
});
