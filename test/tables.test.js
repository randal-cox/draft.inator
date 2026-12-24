// Tables (src/editor/tables.js): Markdown tables read and written, the {table …} wrapper, and pastes from spreadsheets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTable, writeTable, parsePastedGrid, pastedTable, parseTableOptions, writeTableOptions, writeTableBlock, findTables, tableAt, splitRow, tableSummary, numberTables, isNumbered, suggestLabel } from '../src/editor/tables.js';
import { quoteValue, unquoteValue, splitValues } from '../src/editor/values.js';
import { loadBlock } from './harness.js';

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
  const o = parseTableOptions('{table label:tab:themes | title:"Themes, \\"found\\"" | caption:"From 12." | style:compact | float:right}');
  assert.deepEqual(o, { label: 'tab:themes', title: 'Themes, "found"', caption: 'From 12.', style: 'compact', extra: ['float:right'] });
  assert.equal(writeTableOptions(o), '{table label:tab:themes | title:"Themes, \\"found\\"" | caption:"From 12." | style:compact | float:right}');
  assert.equal(parseTableOptions('{table}').label, '');
  assert.equal(parseTableOptions('{tablet x}'), null);
  // An option the editor doesn't know (here an older name) is kept as written, in its place among the unknowns.
  const old = parseTableOptions('{table notes:"Kept." | title:"T"}');
  assert.deepEqual(old.extra, ['notes:"Kept."']);
  assert.equal(writeTableOptions(old), '{table title:"T" | notes:"Kept."}');
});

test('round trip: every table reads and writes back unchanged, and a second pass changes nothing', () => {
  const texts = [
    '{table label:tab:a | title:"A $x$" | caption:"See {cite local:smith-2003 | note:Smith 2003}." | style:striped | span:2}\n| x   | y   |\n| --- | --: |\n| 1   | 2   |\n{/table}',
    '| p   | q   |\n| :-: | --- |\n| 3   | 4   |'];
  for (const md of texts) {
    const [t] = findTables(md);
    const once = writeTableBlock(t.options, t.table);
    assert.equal(once, md);
    const [t2] = findTables(once);
    assert.equal(writeTableBlock(t2.options, t2.table), once);
  }
});

test('title and caption follow the Figure block\u2019s value rule: markers and maths kept as written, other braces escaped', () => {
  // Each line reads, writes back byte for byte, and a second pass changes nothing.
  const lines = [
    '{table title:"$\\frac{a}{b}$"}',
    '{table title:"see {cite x | cue:"Bell"}" | style:compact}',
    '{table label:tab:a | title:"Costs $5 and $10, $p \\ge 0.10$" | caption:"From {cite guest-2006 | cue:"Guest et al. 2006" | locator:3} and {ref fig:1}."}',
    '{table title:"A \\"quoted\\" \\\\ title" | caption:"An \\{ open and a \\} close" | float:right}',
    '{table title:"Nested {cite a | cue:"x {y} z"}" | caption:"Deeper \\{{{deep}}\\} stays text"}',
    '{table caption:"\\$a\\\\\\$"}'];
  for (const line of lines) {
    const once = writeTableOptions(parseTableOptions(line));
    assert.equal(once, line, 'written back byte for byte');
    assert.equal(writeTableOptions(parseTableOptions(once)), once, 'a second pass changes nothing');
  }
  assert.equal(parseTableOptions(lines[0]).title, '$\\frac{a}{b}$', 'the backslash in maths is kept');
  assert.deepEqual(parseTableOptions(lines[1]), { label: '', title: 'see {cite x | cue:"Bell"}', caption: '', style: 'compact', extra: [] },
    'the pipe and quotes inside the citation end nothing');
  assert.equal(parseTableOptions(lines[3]).caption, 'An \\{ open and a \\} close', 'escaped braces that would pair up stay escaped: text, not a marker');
  assert.equal(parseTableOptions('{table title:"a \\{ b"}').title, 'a { b', 'a lone escaped brace reads as a brace');
  assert.equal(parseTableOptions(lines[5]).caption, '$a\\$');
  // From the dialog: text in, escaped only where needed.
  const fresh = { title: 'Costs $5 and $10 {cite bell-1992 | cue:"Bell 1992"}', caption: 'a } b { "c" \\ d $x^{2}$' };
  const w = writeTableOptions(fresh);
  assert.equal(w, '{table title:"Costs $5 and $10 {cite bell-1992 | cue:"Bell 1992"}" | caption:"a \\} b \\{ \\"c\\" \\\\ d $x^{2}$"}');
  const back = parseTableOptions(w);
  assert.equal(back.title, fresh.title);
  assert.equal(back.caption, fresh.caption);
  assert.equal(writeTableOptions({ ...back, written: back.written, title: 'New {cite x}' }),
    '{table title:"New {cite x}" | caption:"a \\} b \\{ \\"c\\" \\\\ d $x^{2}$"}', 'only the changed value is rewritten');
  // Without `written` (a copy that dropped it), the same lines are still written back byte for byte.
  for (const line of lines) assert.equal(writeTableOptions({ ...parseTableOptions(line) }), line, 'canonical: ' + line);
  // In a page: the wrapped table is still found, and the whole block writes back unchanged.
  const md = lines[2] + '\n| x   | y   |\n| --- | --- |\n| 1   | 2   |\n{/table}';
  const [t] = findTables(md);
  assert.equal(writeTableBlock(t.options, t.table), md);
});

test('values.js and the Figure block read and write values the same way', () => {
  const { window } = loadBlock(new URL('../src/blocks/figure.js', import.meta.url).pathname);
  const { build, parse } = window.DRAFT_FIGURE;
  const texts = ['$\\frac{a}{b}$', 'see {cite x | cue:"Bell"}', 'Costs $5 and $10', 'a { b } "c" \\ d', '$a\\$', '{{{deep}}}',
    'x {cite a | cue:"y {z}"} $p \\ge 0$', 'back\\slash \\$ \\"', 'the set \\{a, b\\}', 'odd "quote', '{ref fig:1}.', 'Costs $5 "and" $10 $x^{2}$'];
  for (const text of texts) {
    const q = quoteValue(text);
    // Braces three deep can't be whole (the line's pattern allows two), so they come back escaped, as in the figure.
    if (text !== '{{{deep}}}') assert.equal(unquoteValue(q), text, 'reads back as the same text: ' + text);
    const fig = build({ src: 'a.png', caption: text });
    assert.equal(fig, '{figure a.png | caption:' + q + '}', 'the figure writes it the same: ' + text);
    assert.equal(parse(fig.slice(8, -1)).caption, unquoteValue(q), 'and reads it the same: ' + text);
    assert.deepEqual(splitValues('a | caption:' + q + ' | b'), ['a', 'caption:' + q, 'b']);
  }
});

test('findTables: wrapped and bare tables, with ranges; code is skipped', () => {
  const text = 'Intro.\n\n{table label:tab:a | title:"A"}\n| x | y |\n|---|---|\n| 1 | 2 |\n{/table}\n\n| p | q |\n|---|---|\n| 3 | 4 |\n\n```\n| no | table |\n|---|---|\n```\n';
  const ts = findTables(text);
  assert.equal(ts.length, 2);
  assert.equal(text.slice(ts[0].start, ts[0].end), '{table label:tab:a | title:"A"}\n| x | y |\n|---|---|\n| 1 | 2 |\n{/table}');
  assert.equal(ts[0].options.label, 'tab:a');
  assert.equal(text.slice(ts[1].start, ts[1].end), '| p | q |\n|---|---|\n| 3 | 4 |');
  assert.equal(ts[1].options, null);
  assert.equal(tableAt(text, text.indexOf('| 1')).options.title, 'A');
  assert.equal(tableAt(text, 2), null);
});

test('writeTableBlock: wrapped only when it has something to say; a bare table saved with nothing stays bare', () => {
  const t = { header: ['a'], align: [''], rows: [['1']] };
  assert.equal(writeTableBlock({ label: '', title: '', caption: '', style: '', extra: [] }, t), '| a   |\n| --- |\n| 1   |');
  assert.equal(writeTableBlock(null, t), '| a   |\n| --- |\n| 1   |');
  assert.equal(writeTableBlock({ title: 'T' }, t), '{table title:"T"}\n| a   |\n| --- |\n| 1   |\n{/table}');
  assert.equal(writeTableBlock({ caption: 'C' }, t), '{table caption:"C"}\n| a   |\n| --- |\n| 1   |\n{/table}');
});

test('a wrapped table draws as a numbered frame: "Table 1." and the title above, the caption below, numbered apart from figures', async () => {
  const { Marked } = await import('../demo/vendor/marked/marked.esm.js');
  const m = new Marked({ gfm: true });
  globalThis.window ??= {};
  const { renderArticle } = await import('../src/editor/editor.js');
  const text = '{table label:tab:themes | title:"Themes by $n$" | caption:"From 12 studies." | style:compact}\n| n | Themes |\n| ---: | ---: |\n| 10 | 6 |\n{/table}\n\nSee {ref tab:themes}.';
  const r = renderArticle(text, { render: s => m.parse(s), math: null });
  assert.match(r.html, /<figure class="di-table style-compact" id="tab:themes"><figcaption class="di-table-title"><span class="di-fig-number">Table 1\.<\/span> Themes by/);
  assert.match(r.html, /<table>[\s\S]*<td align="right">10<\/td>[\s\S]*<\/table>\s*<p class="di-table-caption">From 12 studies\.<\/p><\/figure>/);
  assert.match(r.html, /href="#tab:themes">Table 1</, 'the reference reads Table 1');
  assert.doesNotMatch(r.html, /\{table|\{\/table\}/, 'no wrapper text left over');
  // A label with no title: just "Table 1."; only a caption (or a style): not numbered, no heading at all.
  const n = renderArticle('{table label:tab:x}\n| a |\n|---|\n| 1 |\n{/table}', { render: s => m.parse(s), math: null }).html;
  assert.match(n, /<figcaption class="di-table-title"><span class="di-fig-number">Table 1\.<\/span><\/figcaption>/);
  const c = renderArticle('{table caption:"Only a caption."}\n| a |\n|---|\n| 1 |\n{/table}', { render: s => m.parse(s), math: null }).html;
  assert.doesNotMatch(c, /figcaption/);
  assert.match(c, /<p class="di-table-caption">Only a caption\.<\/p><\/figure>/);
});

test('what a table chip says: its number, title or headings, and size, with a full description', () => {
  const t = parseTable('| Interviews | Themes | Source |\n|---|---|---|\n| 1 | 2 | a |\n| 3 | 4 | b |');
  assert.deepEqual(tableSummary(t, { title: 'Themes found' }, 1),
    { name: 'Table 1', title: 'Themes found', cells: 'Interviews · Themes · Source', size: '3 columns × 2 rows',
      description: 'Table 1: Themes found; headings Interviews, Themes, Source; 3 columns × 2 rows' });
  const bare = tableSummary(parseTable('| a |  |\n|---|---|\n| 1 | 2 |'), null, undefined);
  assert.equal(bare.name, 'Table');
  assert.equal(bare.size, '2 columns × 1 row');
  assert.equal(bare.description, 'Table; headings a, (blank); 2 columns × 1 row');
});

test('cells pasted from a spreadsheet become a Markdown table; ordinary text does not', () => {
  assert.equal(pastedTable('Interviews\tThemes\n10\t6\n20\t9\n'),
    '| Interviews | Themes |\n| ---------- | ------ |\n| 10         | 6      |\n| 20         | 9      |');
  assert.equal(pastedTable('one line\twith a tab'), null);              // a single row
  assert.equal(pastedTable('a\nb\nc'), null);                             // no tabs
  assert.equal(pastedTable('Intro paragraph\nName\tScore\nAnn\t10'), null); // a line without a tab: not a grid
  assert.equal(pastedTable('a\tb\r\n"x\ny"\tz\r\n'), '| a   | b   |\n| --- | --- |\n| x y | z   |');
});

test('tables with a title or a label are numbered in order, labelled or not; bare ones and caption-only ones are not', () => {
  const text = [
    '{table title:"First"}\n| a |\n|---|\n| 1 |\n{/table}',
    '| bare | table |\n|---|---|\n| 1 | 2 |',
    '{table caption:"Only a caption."}\n| a |\n|---|\n| 1 |\n{/table}',
    '{table label:tab:second}\n| a |\n|---|\n| 1 |\n{/table}',
    '{table label:tab:third | title:"Third"}\n| a |\n|---|\n| 1 |\n{/table}',
    '{table label:tab:second | title:"Same label again"}\n| a |\n|---|\n| 1 |\n{/table}'].join('\n\n');
  const ts = findTables(text);
  assert.deepEqual(ts.map(isNumbered), [true, false, false, true, true, true]);
  const { byStart, byLabel } = numberTables(ts);
  assert.deepEqual(ts.map(t => byStart.get(t.start) || null), [1, null, null, 2, 3, 4]);
  assert.deepEqual([...byLabel], [['tab:second', 2], ['tab:third', 3]], 'a label used twice keeps its first number');
});

test('a label suggested from the title: a couple of its words, never one already taken', () => {
  assert.equal(suggestLabel('Themes found by sample size'), 'themes-found');
  assert.equal(suggestLabel('The effect of $n$ on {cite x} recall'), 'effect-recall');
  assert.equal(suggestLabel('Café résumés'), 'cafe-resumes');
  assert.equal(suggestLabel('Themes found', new Set(['tab:themes-found', 'tab:themes-found-2'])), 'themes-found-3');
  assert.equal(suggestLabel(''), '');
  assert.equal(suggestLabel('???'), '');
});

test('the preview numbers titled tables without labels, and references still find labelled ones', async () => {
  const { Marked } = await import('../demo/vendor/marked/marked.esm.js');
  const m = new Marked({ gfm: true });
  globalThis.window ??= {};
  const { renderArticle } = await import('../src/editor/editor.js');
  const text = '{table title:"No label"}\n| a |\n|---|\n| 1 |\n{/table}\n\n| bare |\n|---|\n| x |\n\n'
    + '{table label:tab:later | title:"Labelled"}\n| a |\n|---|\n| 1 |\n{/table}\n\nSee {ref tab:later}.';
  const r = renderArticle(text, { render: s => m.parse(s), math: null });
  assert.match(r.html, /<figure class="di-table"><figcaption class="di-table-title"><span class="di-fig-number">Table 1\.<\/span> No label/, 'no label: numbered, no id');
  assert.match(r.html, /<figure class="di-table" id="tab:later"><figcaption class="di-table-title"><span class="di-fig-number">Table 2\.<\/span> Labelled/);
  assert.match(r.html, /href="#tab:later">Table 2</, 'the reference reads the same number the table shows');
  assert.equal((r.html.match(/di-fig-number/g) || []).length, 2, 'the bare table is not numbered');
  assert.deepEqual(r.crossref, []);
});
