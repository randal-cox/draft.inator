// Tables (src/editor/tables.js): Markdown tables read and written, the {table …} wrapper, and pastes from spreadsheets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTable, writeTable, parsePastedGrid, pastedTable, parseTableOptions, writeTableOptions, writeTableBlock, findTables, tableAt, splitRow } from '../src/editor/tables.js';

test('a Markdown table reads into header, alignment, and rows, and writes back padded', () => {
  const t = parseTable('| Interviews | Themes |\n| ---: | :-: |\n| 10 | 6 |\n| 20 | 9 |');
  assert.deepEqual(t, { header: ['Interviews', 'Themes'], align: ['right', 'center'], rows: [['10', '6'], ['20', '9']] });
  assert.equal(writeTable(t), '| Interviews | Themes |\n| ---------: | :----: |\n| 10         | 6      |\n| 20         | 9      |');
  assert.deepEqual(parseTable(writeTable(t)), t, 'and reads back the same');
});

test('bars inside cells: escaped ones stay in the cell, and code keeps its own', () => {
  assert.deepEqual(splitRow('| a \\| b | `x|y` | c |'), ['a \\| b', '`x|y`', 'c']);
  const t = { header: ['A', 'B'], align: [], rows: [['one | two', 'x']] };
  assert.match(writeTable(t), /one \\\| two/, 'a typed bar is escaped');
});

test('ragged rows are filled out; not-a-table is null', () => {
  assert.deepEqual(parseTable('a | b | c\n--|--|--\n1').rows, [['1', '', '']]);
  assert.equal(parseTable('just | text'), null);
});

test('a paste from Excel or Google Sheets becomes rows, quoted cells and all', () => {
  assert.deepEqual(parsePastedGrid('Name\tScore\r\nAnn\t10\r\nBo\t"7, ""approx"""\r\n'), [['Name', 'Score'], ['Ann', '10'], ['Bo', '7, "approx"']]);
  assert.deepEqual(parsePastedGrid('a\t"two\nlines"\tc'), [['a', 'two lines', 'c']]);
});

test('the wrapper: options read and written; unknown ones kept', () => {
  const o = parseTableOptions('{table label:tab:themes | caption:"Themes, \\"found\\"" | style:compact | notes:"From 12." | float:right}');
  assert.deepEqual(o, { label: 'tab:themes', caption: 'Themes, "found"', style: 'compact', notes: 'From 12.', extra: ['float:right'] });
  assert.equal(writeTableOptions(o), '{table label:tab:themes | caption:"Themes, \\"found\\"" | style:compact | notes:"From 12." | float:right}');
  assert.equal(parseTableOptions('{table}').label, '');
  assert.equal(parseTableOptions('{tablet x}'), null);
});

test('findTables: wrapped and bare tables, with ranges; code is skipped', () => {
  const text = 'Intro.\n\n{table label:tab:a | caption:"A"}\n| x | y |\n|---|---|\n| 1 | 2 |\n{/table}\n\n| p | q |\n|---|---|\n| 3 | 4 |\n\n```\n| no | table |\n|---|---|\n```\n';
  const ts = findTables(text);
  assert.equal(ts.length, 2);
  assert.equal(text.slice(ts[0].start, ts[0].end), '{table label:tab:a | caption:"A"}\n| x | y |\n|---|---|\n| 1 | 2 |\n{/table}');
  assert.equal(ts[0].options.label, 'tab:a');
  assert.equal(text.slice(ts[1].start, ts[1].end), '| p | q |\n|---|---|\n| 3 | 4 |');
  assert.equal(ts[1].options, null);
  assert.equal(tableAt(text, text.indexOf('| 1')).options.caption, 'A');
  assert.equal(tableAt(text, 2), null);
});

test('writeTableBlock: wrapped only when it has something to say', () => {
  const t = { header: ['a'], align: [''], rows: [['1']] };
  assert.equal(writeTableBlock({ label: '', caption: '', style: '', notes: '', extra: [] }, t), '| a   |\n| --- |\n| 1   |');
  assert.equal(writeTableBlock({ caption: 'C' }, t), '{table caption:"C"}\n| a   |\n| --- |\n| 1   |\n{/table}');
});

test('a wrapped table draws as a numbered figure-like frame: caption above, notes below, numbered apart from figures', async () => {
  const { Marked } = await import('../demo/vendor/marked/marked.esm.js');
  const m = new Marked({ gfm: true });
  globalThis.window ??= {};
  const { renderArticle } = await import('../src/editor/editor.js');
  const text = '{table label:tab:themes | caption:"Themes by $n$" | style:compact | notes:"From 12 studies."}\n| n | Themes |\n| ---: | ---: |\n| 10 | 6 |\n{/table}\n\nSee {ref tab:themes}.';
  const r = renderArticle(text, { render: s => m.parse(s), math: null });
  assert.match(r.html, /<figure class="di-table style-compact" id="tab:themes"><figcaption><span class="di-fig-number">Table 1\.<\/span> Themes by/);
  assert.match(r.html, /<table>[\s\S]*<td align="right">10<\/td>[\s\S]*<\/table>\s*<p class="di-table-notes">From 12 studies\.<\/p><\/figure>/);
  assert.match(r.html, /href="#tab:themes">Table 1</, 'the reference reads Table 1');
  assert.doesNotMatch(r.html, /\{table|\{\/table\}/, 'no wrapper text left over');
});

test('cells pasted from a spreadsheet become a Markdown table; ordinary text does not', () => {
  assert.equal(pastedTable('Interviews\tThemes\n10\t6\n20\t9\n'),
    '| Interviews | Themes |\n| ---------- | ------ |\n| 10         | 6      |\n| 20         | 9      |');
  assert.equal(pastedTable('one line\twith a tab'), null);              // a single row
  assert.equal(pastedTable('a\nb\nc'), null);                             // no tabs
  assert.equal(pastedTable('Intro paragraph\nName\tScore\nAnn\t10'), null); // a line without a tab: not a grid
  assert.equal(pastedTable('a\tb\r\n"x\ny"\tz\r\n'), '| a   | b   |\n| --- | --- |\n| x y | z   |');
});
