// Where code is (src/editor/code.js), by CommonMark's rules, and that every finder that skips code uses it: nothing in
// code is numbered, drawn as a block, or taken for a break, a table, or a footnote.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codeRanges, codeFinder, fenceMarks } from '../src/editor/code.js';
import { numberDocument } from '../src/editor/numbering.js';
import { findBreaks } from '../src/editor/breaks.js';
import { findTables } from '../src/editor/tables.js';
import { liftFootnotes } from '../src/editor/markdown-extras.js';
import { checkText } from '../tools/check.js';
import { migrateText } from '../tools/migrate.js';

const marks = text => fenceMarks(text.split('\n')).map(m => m ? m[0] : '.').join('');

test('fences: backticks or tildes, three or more, indented up to three spaces', () => {
  assert.equal(marks('a\n```\nb\n```\nc'), '.occ.');
  assert.equal(marks('~~~\nb\n~~~'), 'occ');
  assert.equal(marks('   ```\nb\n   ```'), 'occ', 'three spaces is a fence');
  assert.equal(marks('    ```\nb\n```'), '..o', 'four spaces is not (it would be indented code)');
  assert.equal(marks('\t```\nb'), '..', 'a tab is four spaces');
  assert.equal(marks('``\nb\n``'), '...', 'two is not a fence');
});

test('fences: the closing fence is the same character, at least as long, with nothing after it', () => {
  assert.equal(marks('````\n```\n## x\n````'), 'occc', 'a shorter fence inside is code');
  assert.equal(marks('```\n~~~\n```'), 'occ', 'tildes don’t close backticks');
  assert.equal(marks('~~~\n```\n~~~~~'), 'occ', 'a longer fence closes');
  assert.equal(marks('```\n``` x\n```'), 'occ', 'text after it: not a closing fence');
  assert.equal(marks('```\n```  \t\nb'), 'oc.', 'spaces and tabs after it are fine');
  assert.equal(marks('```\n    ```\n```'), 'occ', 'a closing fence indented four spaces is code');
});

test('fences: info strings, and a backtick fence’s info string can’t hold a backtick', () => {
  assert.equal(marks('```js title="a"\nb\n```'), 'occ');
  assert.equal(marks('~~~ `odd` but fine\nb\n~~~'), 'occ');
  assert.equal(marks('``` a`b\nc'), '..', 'not a fence (a code span, if anything)');
});

test('fences: one never closed runs to the end of the text', () => {
  assert.equal(marks('a\n```\n## not a heading\n$$x$$ {#eq:x}'), '.occ');
  const text = 'a\n~~~\n$$x$$';
  assert.deepEqual(codeRanges(text), [[2, text.length]]);
});

test('fences in a block quote or a list item, which end where it does', () => {
  assert.equal(marks('> ```\n> ## x\n> ```\nb'), 'occ.');
  assert.equal(marks('> ```\n> x\nb\n```'), 'oc.o', 'the quote ended, so did the fence; the last line opens one');
  assert.equal(marks('- ```\n  x\n\n  y\n  ```\nz'), 'occcc.');
  assert.equal(marks('- ```\n  x\nz\n```'), 'oc.o', 'the item ended');
  assert.equal(marks('1. ~~~\n   x\n   ~~~'), 'occ');
});

test('code ranges: fences from their first backtick, and code spans by CommonMark’s rules', () => {
  const t = 'a `b` c\n```\nd\n```\ne';
  assert.deepEqual(codeRanges(t), [[2, 5], [8, 17]]);
  const s = t => codeRanges(t).map(([a, z]) => t.slice(a, z));
  assert.deepEqual(s('``a ` b`` and `c`'), ['``a ` b``', '`c`'], 'a span closes at a run of exactly as many');
  assert.deepEqual(s('`a ``b'), [], 'never closed: plain text');
  assert.deepEqual(s('`a\nb`'), ['`a\nb`'], 'a span may run over a line break');
  assert.deepEqual(s('`a\n\nb`'), [], 'but not out of its paragraph');
  assert.deepEqual(s('\\`a` b`'), ['` b`'], 'an escaped backtick isn’t one');
  assert.deepEqual(s('- ```\n  x\n  ```'), ['```\n  x\n  ```']);
  const inCode = codeFinder(t);
  assert.equal([...t].map((_, i) => inCode(i) ? 1 : 0).join(''), '0011100011111111100');
});

test('code spans in a pipe table: found cell by cell, never across a cell border (GFM)', () => {
  const s = t => codeRanges(t).map(([a, z]) => t.slice(a, z));
  const row = '| a ` | {ref eq:one} and $y$ | b ` |';
  const table = '| h1 | h2 | h3 |\n|---|---|---|\n' + row;
  assert.deepEqual(s(table), [], 'a backtick in one cell can’t pair with one in another');
  const n = numberDocument('$$x$$ {#eq:one}\n\n' + table);
  assert.deepEqual(n.refs.map(r => r.words), ['Eq. 1'], 'so the reference between them is numbered');
  assert.deepEqual(s('| `a` | b `c` |\n| - | - |\n| `x` | y |'), ['`a`', '`c`', '`x`'], 'spans inside a cell still count');
  assert.deepEqual(s('| `a\\|b` | c |\n|-|-|'), ['`a\\|b`'], 'an escaped bar is part of the cell (and the span)');
  assert.deepEqual(s('| `a | b` |\n|-|-|'), [], 'an unescaped bar ends the cell, even inside backticks');
  assert.deepEqual(s('| `a\\\\|b` |\n|-|-|'), [], 'a bar after an escaped backslash is a border');
  assert.deepEqual(s('`a\n| b | c |\n|-|-|\nd`'), [], 'nor does a span run from text above a table into it');
  assert.deepEqual(s('| h |\n|-|\n| r |\n`a\nb`'), ['`a\nb`'], 'text after a table is read as before');
});

test('code spans over line breaks outside tables are found as before', () => {
  const s = t => codeRanges(t).map(([a, z]) => t.slice(a, z));
  assert.deepEqual(s('A `code\nspan` over two lines.'), ['`code\nspan`']);
  assert.deepEqual(s('a | b `c\nd` e | f'), ['`c\nd`'], 'bars in a paragraph that isn’t a table change nothing');
  assert.deepEqual(s('One `x\n- y` two'), ['`x\n- y`']);
  assert.deepEqual(s('``a\n`b`\nc``'), ['``a\n`b`\nc``']);
});

test('code spans in tables stay linear: long rows and many rows of backticks and bars', () => {
  for (const body of ['| `'.repeat(40000), '| \\'.repeat(40000) + '`', ('| ` |\n').repeat(20000), '`|'.repeat(40000)]) {
    const text = '| a | b |\n|---|---|\n' + body, t0 = performance.now();
    codeRanges(text);
    assert.ok(performance.now() - t0 < 500, `${JSON.stringify(body.slice(0, 8))}…: ${Math.round(performance.now() - t0)} ms`);
  }
});

test('nothing in ~~~ fences, long fences, or unclosed fences is numbered', () => {
  const text = [
    '## One', '', '$$a$$ {#eq:a}', '',
    '~~~', '## not a section', '$$b$$ {#eq:b}', '~~~', '',
    '````md', '```', '$$c$$ {#eq:c}', '```', '## nor this', '````', '',
    '  ```', '{figure /a.png | label:fig:a}', '  ```', '',
    '{ref eq:a} {ref eq:b}', '', '```', '$$d$$ {#eq:d}', '## nor this'].join('\n');
  const n = numberDocument(text, { numbering: { equation_style: 'by_section' } });
  assert.deepEqual(Object.keys(n.labels), ['eq:a']);
  assert.deepEqual(n.refs.map(r => r.words), ['Eq. 1.1', null]);
  assert.deepEqual(n.figures, []);
});

test('breaks, tables, footnotes, the check, and the keyword migration all skip the same code', () => {
  const fenced = body => ['````', '```', body, '```', '````', '~~~', body, '~~~', '```', '``` x', body].join('\n');
  assert.deepEqual(findBreaks(fenced('{break page}')), []);
  assert.deepEqual(findTables(fenced('| a |\n| - |\n| 1 |')), []);
  assert.equal(liftFootnotes(fenced('[^1]: a note')).notes.size, 0);
  assert.deepEqual(checkText(fenced('{ref eq:missing}')), []);
  assert.deepEqual(migrateText(fenced('{citation a}')).changes, []);
  // and outside code they still count
  assert.equal(findBreaks('```\nx\n```\n{break page}').length, 1);
  assert.equal(migrateText('`{citation a}` {citation b} <code>{citation c}</code>').changes.length, 1);
});
