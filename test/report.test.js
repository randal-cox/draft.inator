// Copy report (src/editor/report.js): the plain text and the simple table a tool dialog puts on the clipboard, and
// what happens where the browser won't copy for the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { reportText, reportHTML, reportDate, copyReport } from '../src/editor/report.js';

const REPORT = {
  title: 'Count: Masks & <rites>',
  date: '24 Dec 2026',
  sections: [
    { heading: 'Text', columns: ['Whole text', 'Selection'], rows: [['Words', '4,212', '35'], ['Paragraphs', '13', '1']] },
    { heading: 'Things in it', rows: [['Figures', '3 (2 numbered)']], note: 'A note.' }
  ],
  notes: ['Counted: body text and headings; citations not counted.', '']
};

test('a report as plain text: columns lined up, values on the right', () => {
  assert.equal(reportText(REPORT), [
    'Count: Masks & <rites>',
    '24 Dec 2026',
    '',
    'Text',
    '            Whole text  Selection',
    'Words            4,212         35',
    'Paragraphs          13          1',
    '',
    'Things in it',
    'Figures  3 (2 numbered)',
    'A note.',
    '',
    'Counted: body text and headings; citations not counted.',
    ''
  ].join('\n'));
  assert.equal(reportText({}), '\n');
  assert.equal(reportText({ sections: [{ rows: [['a', 1], ['bbb', 22]] }] }), 'a     1\nbbb  22\n');
});

test('a report as simple HTML: a table per section, everything escaped', () => {
  const h = reportHTML(REPORT);
  assert.match(h, /^<p><strong>Count: Masks &amp; &lt;rites&gt;<\/strong><br>24 Dec 2026<\/p>/);
  assert.match(h, /<caption align="top">Text<\/caption><thead><tr><td><\/td><th scope="col" align="right">Whole text<\/th><th scope="col" align="right">Selection<\/th><\/tr><\/thead>/);
  assert.match(h, /<tr><th scope="row" align="left">Words<\/th><td align="right">4,212<\/td><td align="right">35<\/td><\/tr>/);
  assert.match(h, /<p>A note\.<\/p>/);
  assert.doesNotMatch(h, /<script|<rites>/);
  assert.equal((h.match(/<table/g) || []).length, 2);
});

test('a report\'s date reads as the house writes dates', () => {
  assert.equal(reportDate(new Date(2026, 11, 24)), '24 Dec 2026');
  assert.equal(reportDate(new Date(2027, 0, 1)), '1 Jan 2027');
});

test('copyReport: both flavours where it can, plain text where only that works, by hand where nothing does', async () => {
  const said = [];
  const announce = m => said.push(m);
  const had = globalThis.ClipboardItem;
  globalThis.ClipboardItem = class { constructor(parts) { this.parts = parts; } };
  try {
    let wrote = null;
    assert.equal(await copyReport(REPORT, { announce, clipboard: { write: async items => { wrote = items; } } }), 'copied');
    assert.deepEqual(Object.keys(wrote[0].parts), ['text/plain', 'text/html']);
    assert.equal(await wrote[0].parts['text/plain'].text(), reportText(REPORT));
    assert.equal(await wrote[0].parts['text/html'].text(), reportHTML(REPORT));
    assert.deepEqual(said, ['Copied']);

    // HTML refused: plain text.
    let plain = null;
    assert.equal(await copyReport(REPORT, { announce, clipboard: { write: async () => { throw new Error('no'); }, writeText: async t => { plain = t; } } }), 'copied');
    assert.equal(plain, reportText(REPORT));
  } finally { globalThis.ClipboardItem = had; }

  // No clipboard at all, or it refuses: the fallback gets the text, and the writer is told how to copy it.
  let shown = null;
  said.length = 0;
  assert.equal(await copyReport(REPORT, { announce, clipboard: null, fallback: t => { shown = t; } }), 'manual');
  assert.equal(shown, reportText(REPORT));
  assert.match(said[0], /the report is selected; press (⌘C|Ctrl\+C) to copy it\.$/);
  shown = null;
  assert.equal(await copyReport(REPORT, { clipboard: { writeText: async () => { throw new Error('denied'); } }, fallback: t => { shown = t; } }), 'manual');
  assert.ok(shown);
});
