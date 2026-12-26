// Google Docs into draft: its .docx export (src/editor/docx.js), its HTML from the clipboard or Drive
// (src/editor/gdocs-html.js), and what the import review proposes (src/editor/import-review.js). Every document here is
// made up by tools/gdocs-fixture.js in Google's XML style; none comes from a real one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { docxToMarkdown, formatThreads } from '../src/editor/docx.js';
import { googleDocsToMarkdown, isGoogleDocsHTML, readHTML } from '../src/editor/gdocs-html.js';
import { proposeBoxes, applyBox, boxFor, importNotes } from '../src/editor/import-review.js';
import { findBoxes, readBoxLine, writeBoxOpen } from '../src/editor/box.js';
import { findBreaks, writeBreak } from '../src/editor/breaks.js';
import { findTables } from '../src/editor/tables.js';
import { loadBlock } from './harness.js';
import { parseXML } from './xml.js';
import { adventure, gdocx, p, r, link, image, table, sect, pageBreak, commentStart, commentEnd, ins, del, png } from '../tools/gdocs-fixture.js';

const here = new URL('.', import.meta.url).pathname;
const { components, window } = loadBlock(here + '../src/blocks/figure.js');
const figure = window.DRAFT_FIGURE;
const figureLine = new RegExp(components.figure.pattern.source, 'gm');
const FIXTURE = here + 'fixtures/gdocs-adventure.docx';
const load = (bytes, o = {}) => docxToMarkdown(bytes, { parseXML, mediaPath: n => '/uploads/adv-' + n, ...o });
const one = (body, extra = {}) => load(gdocx({ body, ...extra }));
const blocks = md => md.trim().split('\n\n');

test('the committed fixture is what tools/gdocs-fixture.js writes (same bytes)', () => {
  assert.deepEqual(Buffer.from(adventure()), fs.readFileSync(FIXTURE));
});

test('Title and Subtitle: a heading and a subtitle line, named so a host can take them for its title field', async () => {
  const r0 = await load(fs.readFileSync(FIXTURE));
  assert.equal(r0.title, 'The Beetle Crossing');
  assert.equal(r0.subtitle, 'An adventure for three to five players');
  assert.equal(r0.titleBlock, '# The Beetle Crossing\n\n*An adventure for three to five players*');
  assert.ok(r0.markdown.startsWith(r0.titleBlock + '\n\n# Introduction\n\n'));
  // A title further down isn't a title block.
  const later = await one(p(r('First words')) + p(r('A title'), { style: 'Title' }));
  assert.equal(later.title, 'A title');
  assert.equal(later.titleBlock, '');
});

test('headings 1 to 6 by Google\'s style ids, emphasis off inside them', async () => {
  const body = [1, 2, 3, 4, 5, 6].map(n => p(r('Level ' + n, n === 2 ? { b: true } : {}), { style: 'Heading' + n })).join('');
  assert.deepEqual(blocks((await one(body)).markdown), ['# Level 1', '## Level 2', '### Level 3', '#### Level 4', '##### Level 5', '###### Level 6']);
});

test('Google\'s lists: bullets, nested levels, numbered lists, a restarted list, and lettered levels said', async () => {
  const r0 = await load(fs.readFileSync(FIXTURE));
  assert.ok(r0.markdown.includes('- Rope\n- Lantern\n  - Oil, two flasks\n- Chalk\n\nGetting across:\n\n1. Pay the toll\n2. Cross in single file\n   1. Count to ten\n\nIf the bridge shakes, start again:\n\n1. Wait for the swarm\n2. Cross again'));
  assert.match(r0.notes.join(' | '), /lettered or roman list numbers \(lowerLetter\), written as 1, 2, 3/);
  // A numbered list restarted straight after another: Markdown would join them, so it's named.
  const back = await one(p(r('a'), { num: [1, 0] }) + p(r('b'), { num: [2, 0] }), { lists: [['decimal'], ['decimal']] });
  assert.equal(back.markdown, '1. a\n1. b\n');
  assert.match(back.review.join(' | '), /restarts straight after another/);
  // A list item's soft line break stays inside the item.
  const soft = await one(p(r('one') + '<w:r><w:br/></w:r>' + r('two'), { num: [1, 1] }), { lists: [['bullet', 'bullet']] });
  assert.equal(soft.markdown, '  - one\n    two\n');
});

test('footnotes become [^n], Google\'s separators skipped, numbered by first reference', async () => {
  const r0 = await load(fs.readFileSync(FIXTURE));
  assert.match(r0.markdown, /three coins\.\[\^1\]/);
  assert.match(r0.markdown, /\n\[\^1\]: Three coins in the 2nd printing\.\n/);
  assert.equal(r0.carried.footnotes, 1);
});

test('tables: merged cells written once, the rest empty, and said; the header row first', async () => {
  const r0 = await load(fs.readFileSync(FIXTURE));
  assert.ok(r0.markdown.includes('| Creature | Count | Notes |\n| --- | --- | --- |\n| Copper beetle | 12 | Bites; flees from light |\n| Glass beetle | 3 |   |\n| Queen (one only) |   | Never leaves the nest |'));
  assert.match(r0.review.join(' | '), /2 merged cells in 1 table/);
});

test('pictures: figures with alt text from the description (the title if there is none), crops said only when cropped', async () => {
  const r0 = await load(fs.readFileSync(FIXTURE));
  assert.match(r0.markdown, /^\{figure \/uploads\/adv-image1\.png \| alt:"A copper beetle on a bridge plank, drawn in ink"\}$/m);
  assert.match(r0.markdown, /^\{figure \/uploads\/adv-image2\.png\}$/m);
  assert.match(r0.review.join(' | '), /1 figure has no alt text/);
  assert.ok(!r0.notes.some(n => /cropping/.test(n)), 'Google\'s zero a:srcRect on every picture is not a crop');
  const titled = await one(p(image('rId10', 1, { title: 'A map' })), { images: [png([1, 2, 3])] });
  assert.equal(titled.markdown, '{figure /uploads/adv-image1.png | alt:"A map"}\n');
  const cropped = gdocx({ body: p(image('rId10', 1).replace('<a:srcRect b="0" l="0" r="0" t="0"/>', '<a:srcRect b="0" l="12000" r="0" t="0"/>')), images: [png([1, 2, 3])] });
  assert.match((await load(cropped)).notes.join(' | '), /the cropping of 1 picture/);
});

test('page breaks and section breaks: {break page}, and {break section} with how it starts and its columns', async () => {
  const r0 = await load(fs.readFileSync(FIXTURE));
  assert.ok(r0.markdown.includes('---\n\n{break page}\n\n# The far bank'), 'a page break before a heading splits it off');
  assert.ok(r0.markdown.includes('to the hive.\n\n{break section}\n\nTwo columns follow'));
  assert.ok(r0.markdown.includes('Room one holds the eggs.\n\n{break section | start:continuous | columns:2}\n\nRoom two'));
  assert.ok(r0.markdown.includes('one shoe.\n\n{break section}\n\nThe end.'));
  // A paragraph with text, then a page break, then more text: split there.
  const mid = await one(p(r('before') + pageBreak + r('after')));
  assert.deepEqual(blocks(mid.markdown), ['before', '{break page}', 'after']);
  // A document that starts in two columns.
  const cols = await one(p(r('Two columns from the start.'), { sect: sect({ type: 'nextPage', cols: 2 }) }) + p(r('Then one.')));
  assert.deepEqual(blocks(cols.markdown), ['{break section | start:continuous | columns:2}', 'Two columns from the start.', '{break section}', 'Then one.']);
  for (const b of findBreaks(r0.markdown + cols.markdown)) { assert.equal(writeBreak(b, b), b.raw); assert.equal(writeBreak(b), b.raw); }
});

test('horizontal rules: an empty paragraph with a bottom border, and Word\'s VML line', async () => {
  const r0 = await load(fs.readFileSync(FIXTURE));
  assert.match(r0.markdown, /CON 10\n\n---\n\n/);
  const vml = await one(p(r('a')) + p('<w:r><w:pict><v:rect style="width:0;height:1.5pt" o:hralign="center" o:hrstd="t" o:hr="t" fillcolor="#a0a0a0" stroked="f"/></w:pict></w:r>') + p(r('b')));
  assert.deepEqual(blocks(vml.markdown), ['a', '---', 'b']);
  assert.deepEqual(vml.notes, []);
});

test('links, bold, italic, strikethrough, superscript, and subscript', async () => {
  const r0 = await load(fs.readFileSync(FIXTURE));
  assert.ok(r0.markdown.includes('Read the **warning** aloud, *slowly*, and remember the toll is ~~two~~ three coins.'));
  assert.ok(r0.markdown.includes('the brine is H~2~O and salt, and the 1^st^ night is the worst. See the [beetle bestiary](https://example.org/beetles%20%28bestiary%29) for the swarm.'));
  assert.ok(!r0.notes.some(n => /underlin/.test(n)), 'a link\'s hand-made underline is not lost underlining');
  // A link to a heading in the same document is kept as its text, and said; plain underlining too.
  const inner = await one(p('<w:hyperlink w:anchor="h.30j0zll">' + r('see above') + '</w:hyperlink>' + r(' and ') + r('this', { u: true })));
  assert.equal(inner.markdown, 'see above and this\n');
  assert.match(inner.notes.join(' | '), /1 link to a place in the same document/);
  assert.match(inner.notes.join(' | '), /underlining/);
  // Word's HYPERLINK field, too.
  const field = await one(p('<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> HYPERLINK "https://example.org/" </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>' + r('a site') + '<w:r><w:fldChar w:fldCharType="end"/></w:r>'));
  assert.equal(field.markdown, '[a site](https://example.org/)\n');
});

test('comments as notes (the default): listed with their words, replies, and resolved state; nothing in the text', async () => {
  const r0 = await load(fs.readFileSync(FIXTURE));
  assert.ok(!/\{comment/.test(r0.markdown));
  assert.deepEqual(r0.comments.map(c => [c.id, c.by, c.quote, c.text, c.resolved, c.replies.map(x => x.by + ': ' + x.text)]), [
    ['gc1', 'Ada Quill', 'copper bridge', 'Is it copper or bronze?', false, ['Bo Rivet: Copper: the map says so.']],
    ['gc2', 'Ada Quill', 'The left path climbs', 'Mark the left path on the map.', true, []]]);
  assert.match(r0.review.join(' | '), /2 comments \(listed in the review, not in the text\)/);
  const notes = importNotes(r0);
  assert.equal(notes.comments.length, 2);
  assert.deepEqual(notes.styles.map(s => [s.name, s.count, s.example]), [['Stat Block', 1, 'STR 8 DEX 14 CON 10']]);
  assert.equal(importNotes(r0, { commentsInText: true }).comments.length, 0);
});

test('comments as threads (once #143 is in): id-paired anchors, and the threads as #143 writes them', async () => {
  const r0 = await load(fs.readFileSync(FIXTURE), { comments: 'threads' });
  assert.ok(r0.markdown.includes('The players reach the {comment id:gc1}copper bridge{comment end | id:gc1} at dusk.'));
  assert.ok(r0.markdown.includes('splits. {comment id:gc2}The left path climbs{comment end | id:gc2} to the hive.'));
  const store = r0.markdown.slice(r0.markdown.indexOf('{comment threads}'));
  assert.equal(store, '{comment threads}\n{\n  "gc1": {\n    "messages": [\n' +
    '      { "by": "Ada Quill", "at": "2026-12-01T10:00:00Z", "text": "Is it copper or bronze?" },\n' +
    '      { "by": "Bo Rivet", "at": "2026-12-01T11:30:00Z", "text": "Copper: the map says so." }\n    ]\n  },\n' +
    '  "gc2": {\n    "messages": [\n      { "by": "Ada Quill", "at": "2026-12-02T09:15:00Z", "text": "Mark the left path on the map." }\n    ],\n' +
    '    "resolved": { "by": "Ada Quill", "at": "2026-12-02T09:15:00Z" }\n  }\n}\n{comment end}\n', 'the store is the last thing, after the notes');
  assert.equal(r0.carried.comments, 2);
  // Braces in a message can never read as a tag.
  assert.equal(formatThreads({ a1: { messages: [{ by: 'X', text: 'a {tag}' }] } }), '{\n  "a1": {\n    "messages": [\n      { "by": "X", "text": "a \\u007btag\\u007d" }\n    ]\n  }\n}');
  // A comment with no range (a point), and one whose range never ends: a point, and an end at its reference.
  const pt = await one(p(r('The bell') + '<w:r><w:commentReference w:id="4"/></w:r>' + r(' tolls.')), { comments: [{ id: 4, author: 'Ada Quill', date: '2026-12-01T10:00:00Z', text: 'Twice?', paraId: '0000000A' }] });
  assert.equal(pt.markdown, 'The bell tolls.\n');
  const ptT = await load(gdocx({ body: p(r('The bell') + '<w:r><w:commentReference w:id="4"/></w:r>' + r(' tolls.')), comments: [{ id: 4, author: 'Ada Quill', date: '2026-12-01T10:00:00Z', text: 'Twice?', paraId: '0000000A' }] }), { comments: 'threads' });
  assert.match(ptT.markdown, /^The bell\{comment point \| id:gc1\} tolls\.\n\n\{comment threads\}/);
});

test('suggestions: listed, and never applied unasked; reject (the default), accept, or keep as comments', async () => {
  const bytes = fs.readFileSync(FIXTURE);
  const rej = await load(bytes);
  assert.deepEqual(rej.suggestions.map(s => [s.kind, s.by, s.was, s.text.trim()]), [['replace', 'Bo Rivet', 'shouts', 'whispers'], ['insert', 'Bo Rivet', '', 'twice']]);
  assert.match(rej.markdown, /The keeper shouts the password\./);
  assert.match(rej.review.join(' | '), /2 suggested changes left out/);
  assert.match((await load(bytes, { suggestions: 'accept' })).markdown, /The keeper whispers the password twice\./);
  const kept = await load(bytes, { suggestions: 'comments', comments: 'threads' });
  assert.match(kept.markdown, /The keeper \{comment id:gs1\}shouts\{comment end \| id:gs1\} the password\{comment point \| id:gs2\}\./);
  assert.match(kept.markdown, /"gs1": \{\n {4}"messages": \[\n {6}\{ "by": "Bo Rivet", "at": "2026-12-02T09:15:00Z", "text": "Suggested replacing this with “whispers”" \}/);
  assert.match(kept.markdown, /"text": "Suggested inserting “twice”"/);
  // Without comment threads, "comments" can't be kept: the text as it was.
  assert.match((await load(bytes, { suggestions: 'comments' })).markdown, /The keeper shouts the password\./);
  // A deletion alone.
  const d = await one(p(r('Keep ') + del(1, 'Ada Quill', '2026-12-03T00:00:00Z', 'this ') + r('end.')));
  assert.equal(d.markdown, 'Keep this end.\n');
  assert.deepEqual(d.suggestions.map(s => s.kind), ['delete']);
});

test('boxes: a bordered paragraph run and a one-cell table are proposed, with the file\'s border, colour, and fill', async () => {
  const r0 = await load(fs.readFileSync(FIXTURE));
  assert.deepEqual(r0.boxes, [
    { text: '**Before you start**\n\nThe bell tolls beneath the black water. Something answers.', from: 'border', options: { border: 'medium', colour: '#783f04', fill: '#fce5cd' }, title: 'Before you start', titleText: '**Before you start**' },
    { text: '**Swarm rules**\n\nA swarm moves once per round. Light drives it back one square.', from: 'table', options: { border: 'medium', colour: '#38761d', fill: '#d9ead3' }, title: 'Swarm rules', titleText: '**Swarm rules**' }]);
  assert.match(r0.review.join(' | '), /2 bordered paragraphs or one-cell tables may be boxes: confirm each in the review/);
  assert.ok(!findBoxes(r0.markdown).boxes.length, 'nothing is boxed by the import itself');
  // A one-cell table beside a table caption is a table; one with only a picture is a table too.
  const capd = await one(p(r('Table 1. Costs')) + table([['Five coins']]));
  assert.deepEqual(capd.boxes, []);
  assert.match(capd.markdown, /\| Five coins \|/);
  // Paragraphs with different borders are separate boxes; a border on one side with text is no box.
  const two = await one(p(r('a'), { border: { color: '111111' } }) + p(r('b'), { border: { color: '222222' } }) + p(r('c'), { border: { sides: ['left'] } }));
  assert.deepEqual(two.boxes.map(b => b.text), ['a', 'b']);
});

test('confirming a box: {box …} round the stretch, its title from the bold line, and a second pass proposes nothing', async () => {
  const r0 = await load(fs.readFileSync(FIXTURE));
  const seed = { seed: r0.boxes, left: new Set() };
  let text = r0.markdown;
  const items = proposeBoxes(text, seed);
  assert.equal(items.length, 2);
  const a = applyBox(text, items[0], { as: 'box' });
  assert.equal(a.insert, '{box | title:"Before you start" | border:medium | colour:#783f04 | fill:#fce5cd}\nThe bell tolls beneath the black water. Something answers.\n{box end}');
  text = a.text;
  const b = proposeBoxes(text, seed);
  assert.equal(b.length, 1);
  text = applyBox(text, b[0], { title: false }).text;
  assert.ok(text.includes('{box | border:medium | colour:#38761d | fill:#d9ead3}\n**Swarm rules**\n\nA swarm moves'));
  assert.deepEqual(proposeBoxes(text, seed), [], 'a second pass changes nothing');
  assert.equal(findBoxes(text).boxes.length, 2);
  for (const bx of findBoxes(text).boxes) { const line = text.slice(bx.open.start, bx.open.end); assert.equal(writeBoxOpen(readBoxLine(line)), line); }
  // A one-cell table kept as a table; left ones aren't proposed again; a changed text is refused.
  const t = proposeBoxes(r0.markdown, seed)[1];
  assert.equal(boxFor(t, { as: 'table' }).insert, '| **Swarm rules** A swarm moves once per round. Light drives it back one square. |\n| --- |');
  assert.deepEqual(proposeBoxes(r0.markdown, { seed: r0.boxes, left: new Set([t.key]) }).map(x => x.from), ['border']);
  assert.throws(() => applyBox(r0.markdown.replace('The bell', 'A bell'), items[0]), /changed/);
});

test('round trip: importing twice gives the same text, every tag reads back unchanged, and applying the review twice changes nothing', async () => {
  const bytes = fs.readFileSync(FIXTURE);
  for (const o of [{}, { comments: 'threads', suggestions: 'comments' }, { suggestions: 'accept' }]) {
    const a = await load(bytes, o), b = await load(bytes, o);
    assert.equal(a.markdown, b.markdown);
    for (const line of a.markdown.match(figureLine) || []) assert.equal(figure.build(figure.parse(line.slice(8, -1))), line);
    for (const brk of findBreaks(a.markdown)) assert.equal(writeBreak(brk, brk), brk.raw);
    assert.equal(findTables(a.markdown).length, 1);
    // Accept every box, then again: the second pass is the same text.
    const seed = { seed: a.boxes, left: new Set() };
    let text = a.markdown;
    for (let it; (it = proposeBoxes(text, seed)[0]);) text = applyBox(text, it).text;
    let again = text;
    for (let it; (it = proposeBoxes(again, seed)[0]);) again = applyBox(again, it).text;
    assert.equal(again, text);
  }
});

test('styles the editor doesn\'t know are named; Quote styles are quotes; Google\'s own styles are not "unknown"', async () => {
  const r0 = await load(fs.readFileSync(FIXTURE));
  assert.deepEqual(r0.styles.map(s => s.name), ['Stat Block']);
  assert.match(r0.review.join(' | '), /paragraph style the editor doesn't know \(“Stat Block”\)/);
  const q = await load(gdocx({ body: p(r('A saying.'), { style: 'Quote' }) }));
  assert.equal(q.markdown, '> A saying.\n');
});

// ---------- Paste, and Drive's HTML export ----------
const GUID = 'id="docs-internal-guid-4f1c2d3e-7fff-1a2b-3c4d-5e6f7a8b9c0d"';
const span = (t, css = '') => `<span style="font-size:11pt;font-family:Arial,sans-serif;color:#000000;background-color:transparent;font-weight:400;font-style:normal;font-variant:normal;text-decoration:none;vertical-align:baseline;white-space:pre;white-space:pre-wrap;${css}">${t}</span>`;
const clip = inner => `<meta charset="utf-8"><b style="font-weight:normal;" ${GUID}>${inner}</b>`;

test('only Google Docs\' HTML is converted: not Sheets, not other pages', () => {
  assert.equal(isGoogleDocsHTML(clip('<p>x</p>')), true);
  assert.equal(isGoogleDocsHTML('<p><b>bold</b> from a page</p>'), false);
  assert.equal(isGoogleDocsHTML('<google-sheets-html-origin><table><tr><td>1</td></tr></table>'), false);
  assert.equal(isGoogleDocsHTML(''), false);
});

test('the clipboard: the wrapper isn\'t bold; headings, spans\' emphasis, links, lists by aria-level, tables, pictures, rules', () => {
  const html = clip(`<h1 dir="ltr">${span('The Beetle Crossing')}</h1><p dir="ltr">${span('The toll is ')}${span('three', 'font-weight:700;')}${span(' coins, ')}${span('paid', 'font-style:italic;')}${span(' at the ')}` +
    `<a href="https://example.org/bridge" style="text-decoration:none;">${span('bridge', 'color:#1155cc;text-decoration:underline;')}</a>${span(' (not ')}${span('now', 'text-decoration:line-through;')}${span('), H')}${span('2', 'vertical-align:sub;font-size:0.6em;')}${span('O, x')}${span('2', 'vertical-align:super;')}${span('.')}</p><br>` +
    `<ul style="margin-top:0;"><li dir="ltr" style="list-style-type:disc;" aria-level="1"><p dir="ltr" role="presentation">${span('Rope')}</p></li><ul><li dir="ltr" style="list-style-type:circle;" aria-level="2"><p role="presentation">${span('Oil')}</p></li></ul><li aria-level="1" style="list-style-type:disc;"><p role="presentation">${span('Chalk')}</p></li></ul><br>` +
    `<ol><li style="list-style-type:decimal;" aria-level="1"><p role="presentation">${span('Pay')}</p></li><li style="list-style-type:decimal;" aria-level="1"><p role="presentation">${span('Cross')}</p></li></ol>` +
    `<div dir="ltr" align="left"><table style="border:none;border-collapse:collapse;"><colgroup><col width="200"><col width="200"></colgroup><tbody><tr><td rowspan="2"><p>${span('Beetle', 'font-weight:700;')}</p></td><td><p>${span('12 | many')}</p></td></tr><tr><td><p>${span('3')}</p></td></tr><tr><td colspan="2"><p>${span('Queen')}</p></td></tr></tbody></table></div>` +
    `<p dir="ltr">${span('<span style="border:none;display:inline-block;overflow:hidden;width:300px;height:200px;"><img src="https://lh7-rt.googleusercontent.com/docsz/AD_4nX?key=k" width="300" height="200"></span>')}</p><hr>`);
  const r0 = googleDocsToMarkdown(html);
  assert.equal(r0.markdown, [
    '# The Beetle Crossing', '',
    'The toll is **three** coins, *paid* at the [bridge](https://example.org/bridge) (not ~~now~~), H~2~O, x^2^.', '',
    '- Rope', '  - Oil', '- Chalk', '',
    '1. Pay', '2. Cross', '',
    '| **Beetle** | 12 \\| many |', '| --- | --- |', '|   | 3 |', '| Queen |   |', '',
    '{figure "https://lh7-rt.googleusercontent.com/docsz/AD_4nX?key=k"}', '',
    '---', ''].join('\n'));
  assert.deepEqual(r0.images, [{ src: 'https://lh7-rt.googleusercontent.com/docsz/AD_4nX?key=k', alt: '' }]);
  assert.match(r0.review.join(' | '), /1 picture came in as figure, 1 without alt text/);
  assert.match(r0.review.join(' | '), /at Google's address, which stops working/);
  assert.match(r0.review.join(' | '), /2 merged table cells/);
  for (const line of r0.markdown.match(figureLine) || []) assert.equal(figure.build(figure.parse(line.slice(8, -1))), line);
});

test('Drive\'s HTML export: classes for emphasis, wrapped links unwrapped, lst-kix levels and starts, footnotes, comments, title', () => {
  const html = '<html><head><meta content="text/html; charset=UTF-8" http-equiv="content-type"><style type="text/css">ol{margin:0}.lst-kix_a1-0>li:before{content:"\\0025cf  "}.c1{font-weight:700}.c2{font-style:italic}.c3{text-decoration:line-through}.c9{font-weight:400}.title{font-size:26pt}.doc-content{max-width:468pt}</style></head>' +
    '<body class="c4 doc-content"><p class="c5 title" id="h.abc"><span class="c9">The Beetle Crossing</span></p><p class="subtitle"><span>For three players</span></p>' +
    '<p class="c0"><span class="c1">Bold</span><span> and </span><span class="c2">italic</span><span> and </span><span class="c3">gone</span><span>, see </span><span><a class="c8" href="https://www.google.com/url?q=https://example.org/map&amp;sa=D&amp;source=editors&amp;ust=1">the map</a></span><sup><a href="#ftnt1" id="ftnt_ref1">[1]</a></sup><sup><a href="#cmnt1" id="cmnt_ref1">[a]</a></sup></p>' +
    '<ul class="c6 lst-kix_a1-0 start"><li class="c0 li-bullet-0"><span>Rope</span></li></ul><ul class="c6 lst-kix_a1-1 start"><li class="c0 li-bullet-0"><span>Oil</span></li></ul>' +
    '<ol class="c6 lst-kix_b2-0 start" start="3"><li class="c0 li-bullet-0"><span>Third</span></li></ol>' +
    '<p><a href="javascript:alert(1)">bad</a></p>' +
    '<hr class="c7"><div><p class="c10"><a href="#ftnt_ref1" id="ftnt1">[1]</a><span class="c11">&nbsp;Three coins.</span></p></div>' +
    '<div class="c12"><p class="c0"><a href="#cmnt_ref1" id="cmnt1">[a]</a><span>Is it copper?</span></p></div></body></html>';
  assert.equal(isGoogleDocsHTML(html), true);
  const r0 = googleDocsToMarkdown(html);
  assert.equal(r0.markdown, [
    '# The Beetle Crossing', '', '*For three players*', '',
    '**Bold** and *italic* and ~~gone~~, see [the map](https://example.org/map)[^1]', '',
    '- Rope', '', '  - Oil', '', '3. Third', '', 'bad', '', '---', '', '[^1]: Three coins.', ''].join('\n'));
  assert.deepEqual(r0.comments, ['Is it copper?']);
  assert.match(r0.notes.join(' | '), /1 link that weren't web or mail addresses/);
});

test('the HTML reader is forgiving and runs nothing: void elements, stray end tags, scripts dropped, entities read', () => {
  const t = readHTML('<p>a<br>b</span>&amp;&#x41;&nbsp;<script>alert(1)</script><img src=x onerror=y></p><p>c');
  assert.equal(t.children.length, 2);
  assert.equal(JSON.stringify(t).includes('alert'), false);
  assert.equal(googleDocsToMarkdown(clip('<p>a &lt;b&gt; *c*</p>')).markdown, 'a <b> \\*c\\*\n');
  assert.equal(googleDocsToMarkdown(clip('')).markdown, '');
});

test('host import sources and the review notes: a Markdown-only result has nothing to list', () => {
  assert.equal(importNotes({ markdown: 'x' }).empty, true);
  assert.equal(importNotes({ notes: ['1 table inside another table'] }).empty, false);
});
