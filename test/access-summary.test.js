// The access summary (src/editor/access-summary.js): who reads which words, and what can't be read. Synthetic text only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { accessSummary, hasSummary, readableWording, readersOf, readerSays, summaryLine, summaryReport } from '../src/editor/access-summary.js';
import { accessChips, findAccess, resolveAccess, withDocumentValues } from '../src/editor/access.js';
import { reportText, reportHTML } from '../src/editor/report.js';

const HOST = { defaultCondition: 'audience', documentValues: true, conditions: [
  { id: 'audience', label: 'Audience', default: 'public', values: [{ id: 'public', label: 'Public' }, { id: 'reviewer', label: 'Reviewer' }, { id: 'editor', label: 'Editor' }] },
  { id: 'medium', label: 'Medium', default: 'web', values: [{ id: 'web', label: 'Web page' }, { id: 'print', label: 'Print' }] }] };
const sum = (text, host = HOST) => accessSummary(text, host, accessChips(text, findAccess(text, host)));
const said = p => p.readers.map(r => `${r.who}: ${readerSays(r)}`);
const put = (text, f) => { assert.equal(text.slice(f.start, f.end), f.was); return text.slice(0, f.start) + f.replace + text.slice(f.end); };

test('inline, quoted, bare, and block passages in the order of the text, in the app’s labels', () => {
  const text = '# T\n\nThe {access audience:reviewer}An earlier study{access otherwise}Our *earlier* study{access end} and {access audience:reviewer:"a \\"b\\"" | otherwise:""}.\n\n{access editor}\n## Note\n\nTwo parts.\n{access end}\n';
  const s = sum(text);
  assert.deepEqual(s.broken, []);
  assert.deepEqual(s.passages.map(p => [p.line, p.kind]), [[3, 'inline'], [3, 'inline'], [5, 'block']]);
  assert.deepEqual(s.passages.map(said), [
    ['Reviewer: “An earlier study”', 'Everyone else: “Our earlier study”'],
    ['Reviewer: “a "b"”', 'Everyone else: left out'],
    ['Editor: “Note Two parts.”', 'Everyone else: left out']]);
  assert.equal(text.slice(s.passages[2].start, s.passages[2].end), '{access editor}\n## Note\n\nTwo parts.\n{access end}');
  assert.equal(summaryLine(s), '3 passages, in the order of the text.');
});

test('several conditions at once: or within one, and across them; a reader who fits two lines reads the first', () => {
  const s = sum('{access audience:reviewer,editor medium:print}\nA\n{access medium:web}\nB\n{access otherwise}\nC\n{access end}\n\n{access audience:editor medium:print}x{access medium:print}y{access end}\n');
  assert.deepEqual(s.passages.map(said), [['Reviewer or Editor, and Print: “A”', 'Web page: “B”', 'Everyone else: “C”'], ['Editor and Print: “x”', 'Print: “y”', 'Everyone else: left out']]);
  assert.deepEqual(s.passages.map(p => p.first), [false, true]);
});

test('nobody else left, and a line nobody reaches, are said', () => {
  const [p, q] = sum('{access medium:web}a{access medium:print}b{access otherwise}c{access end} {access audience:reviewer,editor}a{access audience:editor}b{access end}').passages;
  assert.deepEqual(said(p), ['Web page: “a”', 'Print: “b”', 'Everyone else: never read: these readers get the words above (“c”)']);
  assert.deepEqual(p.readers.map(r => r.never), [false, false, true]);
  assert.deepEqual(q.readers.map(r => r.never), [false, true, false]);
  assert.deepEqual(sum('{access medium:web}a{access medium:print}b{access end}').passages[0].readers.length, 2, 'no “everyone else” when there is none');
});

test('who reads what agrees with the copies made', () => {
  const text = '{access audience:editor}one{access medium:web}two{access audience:reviewer medium:print}three{access otherwise}four{access end}';
  const { readers } = sum(text).passages[0], got = new Set();
  for (const audience of ['public', 'reviewer', 'editor']) for (const medium of ['web', 'print']) got.add(resolveAccess(text, { audience, medium }, HOST).text);
  assert.deepEqual([...got].sort(), readers.filter(r => !r.never).map(r => r.words).sort());
});

test('a value the document adds; two conditions with a value of the same name', () => {
  const host = withDocumentValues(HOST, 'access: { audience: [bob] }\n');
  assert.deepEqual(said(sum('{access audience:bob}for bob{access end}', host).passages[0]), ['bob: “for bob”', 'Everyone else: left out']);
  const two = { conditions: [{ id: 'a', label: 'Ages', values: [{ id: 'x', label: 'All' }] }, { id: 'b', label: 'Places', values: [{ id: 'y', label: 'All' }, { id: 'z', label: 'Here' }] }] };
  assert.equal(readersOf([{ condition: 'a', values: ['x'] }, { condition: 'b', values: ['y', 'z'] }], two), 'Ages: All, and Places: All or Here');
});

test('what can’t be read comes with what is wrong, in the app’s labels, and its fixes, which work', () => {
  const s = sum('A {access audience:bob}x{access end}.\n\nB {access club:gold}y{access end}.\n\nC {access audience:reviewer}ok{access end}.\n');
  assert.equal(s.passages.length, 1);
  assert.deepEqual(s.broken.map(b => b.problems[0].message), ['“bob” isn’t in this app’s list for Audience: Public, Reviewer, or Editor.', 'This app doesn’t know “club”. Its passages can go by Audience or Medium.']);
  assert.deepEqual(s.broken.map(b => b.line), [1, 3]);
  assert.deepEqual(s.broken[0].problems[0].fixes[0].addValues, [{ condition: 'audience', value: 'bob' }]);
  assert.equal(s.broken[0].raw, '{access audience:bob}x{access end}');
  assert.match(summaryLine(s), /^2 places can’t be read, so every copy leaves them out\. 1 passage, in the order of the text\.$/);
  // Each kind of fix writes text the summary then reads.
  for (const text of ['{access audience:reviewer}\nNever closed.\n', 'In {access audience:reviewer}a line.\n\nMore.\n', '{access audience:reviewer}\nOne.\n\nTwo{access end} here.\n',
    '{access audience:reviewer}a{access:otherwise}b{access end}', '{anonymous public:"P" | review:"R"}', '{access audience:reviewer}a{access otherwise}b{access otherwise}']) {
    let now = text;
    for (let k = 0; k < 3 && sum(now).broken.length; k++) { const f = sum(now).broken[0].problems.flatMap(p => p.fixes)[0]; assert.ok(f, text); now = put(now, f); }
    assert.equal(sum(now).broken.length, 0, now); assert.equal(sum(now).passages.length, 1, now);
  }
});

test('a passage a stray end leaves out with it is not listed as read', () => {
  const s = sum('{access audience:reviewer}\nA\n{access end}\n\nB\n\n{access end}\n\n{access audience:editor}c{access end}\n');
  assert.equal(s.broken.length, 1); assert.deepEqual(s.passages.map(said), [['Editor: “c”', 'Everyone else: left out']]);
});

test('a problem in the app’s own declaration comes first, with no place to go to', () => {
  const s = sum('{access audience:reviewer}a{access end}', { ...HOST, defaultCondition: 'nope' });
  assert.equal(s.broken[0].line, 0); assert.match(s.broken[0].problems[0].message, /every copy leaves every passage out\.$/);
});

test('nothing to show: no passage, or only one in code; a near miss is something', () => {
  for (const t of ['', 'Words.', '`{access audience:reviewer}x{access end}`', '\\{access audience:reviewer}']) assert.equal(hasSummary(t, HOST), false, t);
  for (const t of ['{access audience:reviewer}x{access end}', '{Access reviewer}', '{access end}']) assert.equal(hasSummary(t, HOST), true, t);
  assert.equal(hasSummary('Words.', { conditions: [{ id: 'a', values: ['x', 'x'] }] }), true);
});

test('wording as words: chips, Markdown, and long wording cut short', () => {
  assert.equal(readableWording('See {cite x} in **bold**', [{ from: 4, to: 12, text: 'Bell 1992' }]), 'See Bell 1992 in bold');
  assert.equal(readableWording('## A\n\n- [one](https://example.org)\n'), 'A one');
  const long = sum(`{access reviewer}${'word '.repeat(80)}{access end}`).passages[0].readers[0].words;
  assert.ok(long.length <= 110); assert.match(long, /word…$/);
  assert.equal(sum('{access reviewer}<br>{access end}').passages[0].readers[0].words, '<br>', 'never said to be left out');
});

test('the report: every reader’s words, what is wrong, and a note; everything escaped', () => {
  const s = sum('{access audience:reviewer}a <b> & c{access otherwise}d{access end}\n\n{access audience:bob}x{access end}\n');
  const r = summaryReport(s, { title: 'Access summary: T', date: '1 Jan 2027' }), t = reportText(r);
  assert.equal(t, ['Access summary: T', '1 Jan 2027', '', 'Can’t be read', 'Line 3  “bob” isn’t in this app’s list for Audience: Public, Reviewer, or Editor.', '', 'Who reads what',
    '        Who            Reads', 'Line 1  Reviewer       “a & c”', '        Everyone else  “d”', '', 'This report holds every reader’s words.', ''].join('\n'));
  assert.match(reportHTML(r), /<td align="left">“a &amp; c”<\/td>/);
});

test('the sample page, a hundred passages, and the text left alone', () => {
  const sample = readFileSync(new URL('../demo/editor/sample-access.md', import.meta.url), 'utf8');
  assert.equal(sum(sample).passages.length, 4);
  const many = Array.from({ length: 100 }, (_, k) => `Line {access audience:reviewer}r${k}{access otherwise}p${k}{access end}.`).join('\n\n');
  const s = sum(many);
  assert.equal(s.passages.length, 100); assert.equal(s.passages[99].line, 199); assert.equal(s.passages[99].readers[0].words, 'r99');
  assert.deepEqual(sum('{access reviewer}\r\nA\r\n{access end}\r\n\r\n{access editor}b{access end}').passages.map(p => p.line), [1, 5]);
});
