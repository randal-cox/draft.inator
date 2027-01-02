// Google Docs import, round 3 (Randal's second try with a real export, 26 Dec 2026): headers and footers, centered
// paragraphs, tables inside tables, how wide a box was drawn, a bracket left as typed in Import citations, underlining,
// a figure's imported width in its form, who an imported comment is from, and a box style named in the review as a
// preset. Every document here is made up by tools/gdocs-fixture.js in Google's XML style; none comes from a real one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { docxToMarkdown } from '../src/editor/docx.js';
import { findSlotBlocks } from '../src/editor/pages.js';
import { pageSetup } from '../src/editor/print.js';
import { importNotes, describePage, presetFrom, proposeBoxes, applyBoxes, boxFor } from '../src/editor/import-review.js';
import { maskEscaped, unmaskEscaped, leaveEdit, applyEdits, findHandTyped, planReplacement } from '../src/editor/importer.js';
import { attributeComment } from '../src/editor/people.js';
import { boxPresets, findBoxes } from '../src/editor/box.js';
import { findAligns } from '../src/editor/align.js';
import { findComments } from '../src/editor/comments.js';
import { processImportRequest } from '../vendor/citation-inator/citation-import.mjs';
import { loadBlock } from './harness.js';
import { parseXML } from './xml.js';
import { gdocx, p, r, table, sect, field, tab, commentStart, commentEnd } from '../tools/gdocs-fixture.js';

const here = new URL('.', import.meta.url).pathname;
const load = (bytes, o = {}) => docxToMarkdown(bytes, { parseXML, mediaPath: n => '/uploads/r3-' + n, ...o });
const one = (body, extra = {}, o = {}) => load(gdocx({ body, ...extra }), o);

// A header as Google writes one: a paragraph with a center and a right tab stop, the page number and count as fields.
const HEADER = p([r('Lantern Press'), tab, r('Page '), field('PAGE', '3'), r(' of '), field('NUMPAGES', '9'), tab, r('Draft two')],
  { tabs: [['center', 4680], ['right', 9360]] });
const FOOTER = p(r('© 2026 The Lantern Guild'), { jc: 'center' });
const parts = [{ id: 'rId40', kind: 'header', xml: HEADER }, { id: 'rId41', kind: 'footer', xml: FOOTER },
  { id: 'rId42', kind: 'header', xml: p(r('Part two: the marsh'), { jc: 'right' }) }];

test('headers and footers: their slots as header and footer blocks, the page number and count as tokens', async () => {
  const body = p(r('The Fen Road'), { style: 'Heading1' }) + p(r('Mist on the causeway.'))
    + p(r('Last of part one.'), { sect: sect({ refs: [['header', 'default', 'rId40'], ['footer', 'default', 'rId41']] }) })
    + p(r('The Marsh'), { style: 'Heading1' }) + p(r('Reeds as tall as a door.'));
  const res = await one(body, { headers: parts, last: sect({ refs: [['header', 'default', 'rId42']] }) });
  const md = res.markdown;
  assert.ok(md.startsWith('{header left}\nLantern Press\n{header end}\n\n{header center}\nPage {page} of {pages}\n{header end}\n\n{header right}\nDraft two\n{header end}\n\n{footer center}\n© 2026 The Lantern Guild\n{footer end}\n\n# The Fen Road'), md.slice(0, 300));
  // The second section changes its header: a right-hand block just after its break, the left and center cleared; the
  // footer it keeps isn't written again.
  assert.match(md, /\{break section\}\n\n\{header left\}\n\{header end\}\n\n\{header center\}\n\{header end\}\n\n\{header right\}\nPart two: the marsh\n\{header end\}\n\n# The Marsh/);
  assert.equal((md.match(/\{footer center\}/g) || []).length, 1);
  // The page reads them as Pages layout does: the first section's slots, then the second's.
  const slots = findSlotBlocks(md);
  assert.deepEqual(slots.problems, []);
  assert.equal(slots.sections[0]['header.center'], 'Page {page} of {pages}');
  assert.equal(slots.sections[1]['header.right'], 'Part two: the marsh');
  assert.equal(slots.sections[1]['header.left'], '');
  assert.equal(slots.sections[1]['footer.center'], '© 2026 The Lantern Guild');
  assert.equal(res.carried.slots, 7);
  // The paper, offered as page settings: Letter, inch margins, the header on the first page too (no titlePg), and the
  // default header and footer cleared.
  assert.deepEqual(res.page, { size: 'letter', margin: { top: '1in', right: '1in', bottom: '1in', left: '1in' },
    header: { left: '', center: '', right: '' }, footer: { left: '', center: '', right: '' }, first_page: 'same' });
  assert.equal(describePage(res.page), 'Letter paper; margins 1in all round; the header and footer on the first page too; the default header and footer cleared (the file\'s are in the text, as header and footer blocks)');
  const notes = importNotes(res, { commentsInText: true });
  assert.equal(notes.page, res.page);
  assert.equal(notes.empty, false);
});

test('a header drawn as a table of three cells, a first page without a header, and A4 paper', async () => {
  const cells = table([['Character sheet', 'The Fen Road', 'Player: ____']]);
  const res = await one(p(r('Words.')), { headers: [{ id: 'rId40', kind: 'header', xml: cells }, { id: 'rId41', kind: 'header', xml: p(r('')) }],
    last: sect({ refs: [['header', 'default', 'rId40'], ['header', 'first', 'rId41']], titlePg: true, size: [11906, 16838] }) });
  assert.match(res.markdown, /^\{header left\}\nCharacter sheet\n\{header end\}\n\n\{header center\}\nThe Fen Road\n\{header end\}\n\n\{header right\}\nPlayer: \\?_\\?_\\?_\\?_\n\{header end\}\n\nWords\.\n$/);
  assert.equal(res.page.size, 'a4');
  assert.equal(res.page.first_page, 'blank');
  // No headers at all: the paper is still offered, and the default header and footer stay.
  const plain = await one(p(r('Words.')));
  assert.deepEqual(plain.page, { size: 'letter', margin: { top: '1in', right: '1in', bottom: '1in', left: '1in' } });
  assert.equal(plain.markdown, 'Words.\n');
});

test('a landscape page and a paper of another size are kept; a section turned the other way keeps its orientation', async () => {
  const page = async (size, body = p(r('Words.'))) => { const res = await one(body, { last: sect({ size }) }); return { res, page: res.page }; };
  const wide = await page([15840, 12240]);
  assert.deepEqual([wide.page.size, wide.page.orientation, wide.page.width], ['letter', 'landscape', undefined]);
  assert.match(describePage(wide.page), /^Letter paper; landscape; margins/);
  assert.ok(!wide.res.notes.some(n => /landscape|portrait|paper size/.test(n)), wide.res.notes.join(' | '));
  const odd = await page([15840, 18720]);
  assert.deepEqual([odd.page.size, odd.page.width, odd.page.height, odd.page.orientation], ['custom', '11in', '13in', undefined]);
  assert.match(describePage(odd.page), /^11 × 13 in paper; margins/);
  const both = await page([18720, 15840]);
  assert.deepEqual([both.page.width, both.page.height, both.page.orientation], ['13in', '11in', 'landscape']);
  assert.equal(pageSetup({ settings: { page: both.page } }).size, '13 × 11 in');
  const tiny = await page([1440, 1440]);
  assert.equal(tiny.page.size, undefined);
  assert.ok(tiny.res.notes.some(n => /^the paper size \(smaller or larger/.test(n)));
  const mixed = await page([15840, 12240], p(r('One.'), { sect: sect({}) }) + p(r('Two.')));
  assert.equal(mixed.page.orientation, undefined, 'the first section\'s page');
  assert.match(mixed.res.markdown, /One\.\n\n\{break section \| orientation:landscape\}\n\nTwo\./);
  assert.ok(!mixed.res.notes.some(n => /landscape|portrait/.test(n)), mixed.res.notes.join(' | '));
  // Three sections, the middle one turned: the last goes back by itself.
  const three = await page([12240, 15840], p(r('One.'), { sect: sect({}) }) + p(r('Two.'), { sect: sect({ size: [15840, 12240] }) }) + p(r('Three.')));
  assert.match(three.res.markdown, /\{break section \| orientation:landscape\}\n\nTwo\.\n\n\{break section\}\n\nThree\./);
});

test('centered and right-aligned paragraphs: align blocks, a run of the same side in one (Randal, 26 Dec 2026)', async () => {
  const body = p(r('The Fen Road'), { style: 'Title', jc: 'center' }) + p(r('A module for four players'), { jc: 'center' })
    + p(r('by the Lantern Guild'), { jc: 'center' }) + p(r('Printed in the marsh'), { jc: 'right' }) + p(r('Ordinary words.'))
    + p(r('Justified words.'), { jc: 'both' }) + p(r('Left words.'), { jc: 'left' }) + p(r('Credits'), { style: 'Heading2', jc: 'center' }) + p(r('Maps by Ada.'), { jc: 'end' });
  const res = await one(body);
  assert.equal(res.markdown, '# The Fen Road\n\n{align center}\nA module for four players\n\nby the Lantern Guild\n{align end}\n\n'
    + '{align right}\nPrinted in the marsh\n{align end}\n\nOrdinary words.\n\nJustified words.\n\nLeft words.\n\n'
    + '{align center}\n## Credits\n{align end}\n\n{align right}\nMaps by Ada.\n{align end}\n');
  assert.equal(res.carried.aligns, 4);
  assert.deepEqual(res.aligned, [], 'nothing is left out');
  assert.ok(!res.notes.some(n => /alignment/.test(n)));
  assert.equal(res.titleBlock, '# The Fen Road', 'the Title stays out of a block, for a host to take');
  // What it writes reads back as blocks, with no problems, and round-trips.
  const found = findAligns(res.markdown);
  assert.deepEqual(found.aligns.map(a => a.side), ['center', 'right', 'center', 'right']);
  assert.deepEqual(found.problems, []);
  // Main's align tag (#186): center is the only spelling, and every block's head is a side it knows.
  assert.ok(!/centre/.test(res.markdown), 'the import writes center, never centre');
  assert.deepEqual(found.aligns.map(a => a.open.line.head), ['center', 'right', 'center', 'right']);
});

test('alignment: a centered list item stays a list (listed); a run stops at a box; a box holds a whole block', async () => {
  const list = await one(p(r('Bring a lantern'), { num: [1, 0], jc: 'center' }) + p(r('After.')), { lists: [['bullet']] });
  assert.ok(!/\{align/.test(list.markdown), list.markdown);
  assert.deepEqual(list.aligned, [{ how: 'centered', text: 'Bring a lantern' }]);
  assert.match(list.notes.join(' | '), /the alignment of 1 centered list item \(the words came in, left-aligned; an align block can't go inside a list\)/);
  // Centered paragraphs in a one-cell table and just after it: two blocks, one inside the proposed box, one after it.
  const boxed = await one(table([[{ paras: [p(r('Read this aloud.'), { jc: 'center', keep: false })] }]], { borders: {} }) + p(r('Then roll.'), { jc: 'center' }));
  assert.equal(boxed.markdown, '{align center}\nRead this aloud.\n{align end}\n\n{align center}\nThen roll.\n{align end}\n');
  assert.equal(boxed.boxes.length, 1);
  assert.equal(boxed.boxes[0].text, '{align center}\nRead this aloud.\n{align end}', 'the box proposal holds the whole block');
  const seed = { seed: boxed.boxes, left: new Set() };
  const { text } = applyBoxes(boxed.markdown, seed, proposeBoxes(boxed.markdown, seed).map(x => x.key), { as: 'box', look: 'file' });
  assert.match(text, /^\{box[^\n]*\}\n\{align center\}\nRead this aloud\.\n\{align end\}\n\{box end\}/);
  const boxes = findBoxes(text).boxes, aligns = findAligns(text, { boxes });
  assert.equal(boxes.length, 1); assert.equal(aligns.aligns.length, 2); assert.deepEqual(aligns.problems, []);
});

test('a table inside a table: the outer table kept, the inner one flattened into its cell, and said', async () => {
  const inner = table([['Strength', '12'], ['Speed', '3']]);
  const outer = table([['Name', 'Scores'], ['Moth knight', { paras: [p(r('Rolled at dawn.'), { keep: false }), inner] }]]);
  const res = await one(outer);
  assert.equal(res.markdown, '| Name | Scores |\n| --- | --- |\n| Moth knight | Rolled at dawn. Strength: 12; Speed: 3 |\n');
  assert.equal(res.carried.tables, 1);
  assert.match(res.notes.join(' | '), /1 table inside another table, flattened into its cell as text/);
  // Three cells a row are joined with a dot.
  const wide = await one(table([['Sheet'], [{ paras: [table([['Stat', 'Score', 'Bonus'], ['Wit', '14', '+2']])] }]]));
  assert.match(wide.markdown, /\| Stat · Score · Bonus; Wit · 14 · \+2 \|/);
});

test('a box is proposed with the width the file drew it at, as a share of the column', async () => {
  const half = await one(table([[{ text: 'A narrow note.', borders: { sz: 8, color: '000000' } }]], { tblW: '4680' }));
  assert.equal(half.boxes[0].width, '50%');
  assert.equal(proposeBoxes(half.markdown, { seed: half.boxes })[0].width, '50%', 'the review gets it');
  const indented = await one(p(r('Indented and boxed.'), { border: { color: '333333' }, ind: [1872, 1872] }));
  assert.equal(indented.boxes[0].width, '60%');
  const full = await one(p(r('Full width.'), { border: { color: '333333' } }));
  assert.equal(full.boxes[0].width, '100%');
});

test('underlining comes in as ++…++ (a link\'s underline doesn\'t)', async () => {
  const res = await one(p([r('Never '), r('ever', { u: true }), r(' cross at night.')]));
  assert.equal(res.markdown, 'Never ++ever++ cross at night.\n');
  assert.equal(res.carried.underlines, 1);
});

test('brackets: a Word import writes "[6\\]", still found; Leave as typed escapes it, and it is never offered again', async () => {
  const res = await one(p(r('The crossing took [6] days, and [7] nights.')));
  assert.equal(res.markdown, 'The crossing took [6\\] days, and [7\\] nights.\n');
  // A synthetic numbered reference list makes cite.inator read them as citations, as a real document can.
  const text = res.markdown + '\n1. Reed, A. On marsh roads. 2001.\n';
  const found = findHandTyped(text, processImportRequest);
  assert.equal(found.count, 2);
  // Leave as typed: a backslash before the first bracket, which Markdown drops, and the finder skips.
  const at = text.indexOf('[6');
  const e = leaveEdit(text, at, at + 4);
  assert.deepEqual(e, { start: at, end: at, text: '\\' });
  const left = applyEdits(text, [e]);
  assert.ok(left.includes('took \\[6\\] days'));
  assert.equal(findHandTyped(left, processImportRequest).count, 1, 'only [7] is left to suggest');
  assert.equal(leaveEdit(left, at, at + 5), null, 'already escaped: a second pass changes nothing');
  // The mask keeps every position, and comes off again.
  assert.equal(maskEscaped(left).length, left.length);
  assert.equal(unmaskEscaped(maskEscaped(left)), left);
  assert.equal(maskEscaped('a \\\\[b'), 'a \\\\[b', 'an escaped backslash leaves the bracket a bracket');
  // An author–date false positive: "(May 2025)" after a source's name.
  const src = 'We took the map from Harbor Almanac: Tide Tables (May 2025). It helped.';
  assert.equal(findHandTyped(src, processImportRequest).count, 1);
  const k = src.indexOf('(May');
  const done = applyEdits(src, [leaveEdit(src, k, k + 10)]);
  assert.equal(done, 'We took the map from Harbor Almanac: Tide Tables \\(May 2025). It helped.');
  assert.equal(findHandTyped(done, processImportRequest).count, 0);
});

test('applying an import with citations converted and others left as typed: one edit, positions right', () => {
  const analyzed = 'One (Bell, 1992) and two (Cox, 2001) here.';
  const conv = { start: 4, end: 16, text: '{cite bell-1992}' };
  const leave = leaveEdit(analyzed, 25, 36);
  const edits = [conv, leave];
  const plan = planReplacement(analyzed, { edits, source: applyEdits(analyzed, edits) }, null, 'cite');
  const out = analyzed.slice(0, plan.start) + plan.text + analyzed.slice(plan.end);
  assert.equal(out, 'One {cite bell-1992} and two \\(Cox, 2001) here.');
});

test('the Figure form: a percentage width is the figure\'s width, offered "As imported (17%)", and written back as it was', () => {
  const { components, window } = loadBlock(here + '../src/blocks/figure.js');
  const fig = window.DRAFT_FIGURE;
  const tag = '{figure /uploads/r3-image2.png | align:left | width:17% | wrap:yes}';
  const d = fig.parse(tag.slice(8, -1));
  assert.equal(d.width, '17%');
  assert.equal(d.extra, '');
  assert.equal(fig.build(d), tag, 'round trip');
  assert.equal(fig.build(fig.parse(fig.build(d).slice(8, -1))), tag, 'a second pass changes nothing');
  const spec = components.figure.fields.find(f => f.name === 'width');
  assert.equal(spec.unlisted.replace('{value}', d.width), 'As imported (17%)');
  // Choosing a named width replaces it; a width that isn't a share of the column stays an unknown option.
  assert.equal(fig.build({ ...d, width: 'half' }), '{figure /uploads/r3-image2.png | align:left | width:half | wrap:yes}');
  assert.equal(fig.parse('/a.png | width:300%').extra, 'width:300%');
});

test('who an imported comment is from: the host\'s aliases and prefixes, nothing hard-coded', async () => {
  const rules = { aliases: { 'Wren Alder': 'wren' }, prefixes: { 'OK:': 'oak', 'OKR:': 'okra' } };
  const people = { wren: { name: 'Wren A.' }, oak: { name: 'Oak Hollis' } };
  assert.deepEqual(attributeComment({ by: 'wren alder', text: 'Tighten this.' }, rules, people), { by: 'Wren A.', text: 'Tighten this.', actor: { id: 'wren', kind: 'human' } });
  assert.deepEqual(attributeComment({ by: 'Wren Alder', text: 'OK: the map is wrong.' }, rules, people), { by: 'Oak Hollis', text: 'the map is wrong.', actor: { id: 'oak', kind: 'human' } });
  assert.deepEqual(attributeComment({ by: 'Shared', text: 'OKR: longest prefix first.' }, rules, people), { by: 'okra', text: 'longest prefix first.', actor: { id: 'okra', kind: 'human' } });
  assert.deepEqual(attributeComment({ by: 'Someone', text: 'No rule.' }, rules, people), { by: 'Someone', text: 'No rule.' });
  assert.deepEqual(attributeComment({ by: 'Someone', text: 'x' }, null), { by: 'Someone', text: 'x' });
  // Through the import: the thread's message carries the person's name and id.
  const body = p([commentStart(0), r('the causeway'), commentEnd(0), r(' floods.')]);
  const res = await one(body, { comments: [{ id: 0, author: 'Team Account', date: '2026-12-01T10:00:00Z', paraId: '1A2B3C4D', text: 'OK: check the tide table.' }] },
    { comments: 'threads', commenters: rules, people });
  const t = findComments(res.markdown).threads[0];
  assert.equal(t.messages[0].by, 'Oak Hollis');
  assert.equal(t.messages[0].text, 'check the tide table.');
  assert.deepEqual(t.messages[0].actor, { id: 'oak', kind: 'human' });
});

test('a box style named in the review: a preset in DRAFT_BOXES\'s shape, and boxes written with its name', async () => {
  const preset = presetFrom({ border: 'medium', style: 'dotted', color: '#783f04', fill: '#fce5cd' }, 'Side note');
  assert.deepEqual(preset, { label: 'Side note', border: 'medium', style: 'dotted', color: '#783f04', fill: '#fce5cd' });
  const checked = boxPresets({ 'side-note': preset });
  assert.deepEqual(checked.problems, []);
  assert.deepEqual(checked.presets['side-note'], preset);
  // With the host keeping it, the boxes say only its name; without, the name and the look.
  const res = await one(p(r('Mind the reeds.'), { border: { sz: 12, color: '783f04', val: 'dotted' }, shd: 'fce5cd' }));
  const it = proposeBoxes(res.markdown, { seed: res.boxes })[0];
  assert.equal(boxFor(it, { preset: 'side-note', look: 'preset' }).opener, '{box side-note}');
  assert.equal(boxFor(it, { preset: 'side-note', look: 'file' }).opener, '{box side-note | border:medium | style:dotted | color:#783f04 | fill:#fce5cd}');
  const made = applyBoxes(res.markdown, { seed: res.boxes, left: new Set() }, [it.key], { as: 'box', preset: 'side-note', look: 'preset' });
  assert.equal(made.text, '{box side-note}\nMind the reeds.\n{box end}\n');
  assert.equal(findBoxes(made.text, { presets: checked.presets }).problems.length, 0);
  assert.equal(proposeBoxes(made.text, { seed: res.boxes }).length, 0, 'a second pass proposes nothing');
});
