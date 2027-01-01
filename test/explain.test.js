// Explain this chip (src/editor/explain.js): one plain sentence per kind of chip, built from the parsed tag. Each test
// reads a synthetic tag with the module that reads it in the editor, then checks the sentence; and every sentence
// keeps the no-narration rule (one sentence, no "Click", no "this chip").
import test from 'node:test';
import assert from 'node:assert/strict';
import { accessChips, findAccess } from '../src/editor/access.js';
import { explainCitation, explainBreak, explainBox, explainBoxEnd, explainAccess, explainComment, explainFootnote, explainSlot,
  explainEquation, explainRef, explainTable, explainFigure, listWords, locatorWords, countWord } from '../src/editor/explain.js';
import { findBreaks, breakChip } from '../src/editor/breaks.js';
import { findBoxes, boxChips } from '../src/editor/box.js';
import { findComments } from '../src/editor/comments.js';
import { footnoteChips } from '../src/editor/markdown-extras.js';
import { findMath } from '../src/editor/crossref.js';
import { findTables, tableSummary } from '../src/editor/tables.js';
import { findSlotBlocks } from '../src/editor/pages.js';
import { parseFigure, SHARED_OPTIONS } from '../src/editor/js-figures.js';

const said = [];
const check = (s, want) => { said.push(s); assert.equal(s, want); };

// A citation marker read as the Cite block reads one (src/blocks/citation.js needs a browser): works by ';', options by '|'.
const citeItems = tag => /^\{cite (.*)\}$/.exec(tag)[1].split(';').map(part => {
  const [work, ...opts] = part.split('|').map(x => x.trim());
  const it = { work };
  for (const o of opts) { const m = /^([a-z]+):(.*)$/.exec(o); it[m[1] === 'note' ? 'cue' : m[1]] = m[2].replace(/^"(.*)"$/, '$1'); }
  return it;
});

test('the small words: lists with the Oxford comma, pages, and counts', () => {
  assert.equal(listWords(['a']), 'a');
  assert.equal(listWords(['a', 'b']), 'a and b');
  assert.equal(listWords(['a', 'b', 'c']), 'a, b, and c');
  assert.equal(locatorWords('94'), 'page 94');
  assert.equal(locatorWords('4-6'), 'pages 4–6');
  assert.equal(locatorWords('chapter 3'), 'chapter 3');
  assert.equal(countWord(2), 'two');
  assert.equal(countWord(12), '12');
});

test('a citation: the work, its page, and what the chip shows', () => {
  check(explainCitation(citeItems('{cite bell-1992 | cue:"Bell 1992" | locator:94}'), { shown: '(Bell 1992, 94)' }),
    'Cites Bell 1992, page 94, shown as “Bell 1992, 94”.');
  check(explainCitation(citeItems('{cite bell-1992 | cue:"Bell 1992" | prefix:"see also"; cox-1995 | cue:"Cox 1995"}'), { shown: '(see also Bell 1992; Cox 1995)' }),
    'Cites Bell 1992, after “see also”; and Cox 1995, shown as “see also Bell 1992; Cox 1995”.');
  check(explainCitation(citeItems('{cite guest-2006 | form:narrative}')), 'Cites guest-2006, read as part of the sentence.');
});

test('a break: each kind, and a section with its options', () => {
  const one = tag => explainBreak(findBreaks(tag)[0]);
  check(one('{break page}'), 'Starts a new page here in print and PDF.');
  check(one('{break column}'), 'Starts the next column here, in a section with columns.');
  check(one('{break section | start:continuous | columns:2}'), 'Starts a new section on the same page, in two columns.');
  check(one('{break section | first_page:no_header}'), 'Starts a new section on a new page, with no header on its first page.');
  check(one('{break wrap}'), 'Stops text wrapping beside the floated figure or box above.');
  check(one('{break spread}'), 'A “spread” break, a kind this editor doesn’t know, kept as written.');
  assert.equal(breakChip(findBreaks('{break page}')[0]).explain, 'Starts a new page here in print and PDF.');
});

test('a box: its opener and its end', () => {
  const [b] = findBoxes('{box | title:"Read aloud" | float:right | width:40%}\nThe bell tolls.\n{box end}\n').boxes;
  check(explainBox(b.box), 'Draws a border around the text down to its end line, titled “Read aloud”, floated right, with text wrapping beside it, 40% wide.');
  check(explainBoxEnd(b.box), 'Ends the box “Read aloud”.');
  const [open, end] = boxChips(b);
  assert.equal(open.explain, explainBox(b.box));
  assert.equal(end.explain, 'Ends the box “Read aloud”.');
  const [plain] = findBoxes('{box}\nText.\n{box end}\n').boxes;
  check(explainBox(plain.box), 'Draws a border around the text down to its end line.');
  check(explainBoxEnd(plain.box), 'Ends the box opened above.');
});

test('an access passage', () => {
  const aud = (values, labels) => ({ condition: 'audience', conditionLabel: 'Audience', values, labels });
  check(explainAccess({ terms: [aud(['reviewer'], ['Reviewer'])] }), 'Only readers whose audience is Reviewer see this passage.');
  check(explainAccess({ terms: [aud(['reviewer', 'editor'], ['Reviewer', 'Editor']), { condition: 'medium', conditionLabel: 'Medium', values: ['print'], labels: ['Print'] }] }),
    'Only readers whose audience is Reviewer or Editor and whose medium is Print see this passage.');
  check(explainAccess({ terms: [aud(['a', 'b', 'c'])], next: true }), 'Otherwise, readers whose audience is a, b, or c see this passage.');
  check(explainAccess({ terms: [{ condition: null, values: ['members'] }] }), 'Only readers with members (no condition named) see this passage.');
  check(explainAccess({ otherwise: true }), 'Readers no case above matches see this passage.');
  check(explainAccess({ end: true }), 'Ends the access passage.');
  check(explainAccess({ options: [{ terms: [aud(['reviewer'], ['Reviewer'])], value: 'An earlier study' }, { otherwise: true, value: 'Our earlier study' }] }),
    'Readers whose audience is Reviewer read “An earlier study”; everyone else reads “Our earlier study”.');
  check(explainAccess({ options: [{ otherwise: true, value: 'We thank the Example Trust.' }, { terms: [aud(['reviewer'])], value: '' }] }),
    'Everyone else reads “We thank the Example Trust.”; readers whose audience is reviewer read nothing here.');
  check(explainAccess({}), 'Marks a passage for readers it doesn’t name, kept as written.');
});

test('an access passage: the chips Tidy view draws carry the sentence, with the app\'s labels', () => {
  const host = { defaultCondition: 'groups', conditions: [{ id: 'groups', label: 'Group', values: [{ id: 'members', label: 'Members' }] },
    { id: 'audience', label: 'Audience', values: [{ id: 'reviewer', label: 'Reviewer' }] }] };
  const t1 = '{access audience:reviewer:"An earlier study" | otherwise:"Our earlier study"} found it.\n';
  const inline = accessChips(t1, findAccess(t1, host));
  assert.equal(inline.length, 3, 'its syntax as three chips, its wordings text (#203)');
  assert.ok(inline.every(c => c.explain === inline[0].explain));
  assert.equal(inline[0].explain, 'Readers whose audience is Reviewer read “An earlier study”; everyone else reads “Our earlier study”.');
  const t2 = '{access case: members}\nMembers read this.\n{access otherwise}\nOthers read this.\n{access end}\n';
  assert.deepEqual(accessChips(t2, findAccess(t2, host)).map(c => c.explain), ['Only readers whose group is Members see this passage.',
    'Readers no case above matches see this passage.', 'Ends the access passage.']);
});

test('a comment: who, how many replies, urgent, resolved, and its end', () => {
  const text = 'The {comment id:k3x9}bell tolls{comment end | id:k3x9} twice{comment point | id:p2} here.\n\n{comment threads}\n'
    + JSON.stringify({ k3x9: { tags: ["urgent"], messages: [{ by: 'Mara Ellison', at: '2026-12-24T10:00:00Z', text: 'Twice?' },
      { by: 'Jun Park', at: '2026-12-24T11:00:00Z', text: 'Three.' }, { by: 'Mara Ellison', at: '2026-12-24T12:00:00Z', text: 'Fine.' }] },
    p2: { messages: [{ by: 'Jun Park', at: '2026-12-24T10:00:00Z', text: 'Here.' }], resolved: { by: 'Jun Park', at: '2026-12-24T13:00:00Z' } } }, null, 2)
    + '\n{comment end}\n';
  const { anchors, threads } = findComments(text);
  const of = id => threads.find(t => t.id === id), a = anchors.find(x => x.id === 'k3x9'), p = anchors.find(x => x.id === 'p2');
  check(explainComment({ thread: of('k3x9'), point: a.point }), 'Comment by Mara Ellison, two replies, urgent.');
  check(explainComment({ thread: of('k3x9'), end: true }), 'Ends the words Mara Ellison commented on.');
  check(explainComment({ thread: of('p2'), point: p.point }), 'Resolved comment at a point by Jun Park.');
  check(explainComment({ thread: null, id: 'zz' }), 'A comment (zz) whose thread isn’t in this document.');
});

test('a footnote: its reference and its note', () => {
  const chips = footnoteChips('Bell tolls.[^1] Again.[^1]\n\n[^1]: The keeper’s *notes* say three.\n');
  const ref = chips.find(c => c.kind === 'footnote'), def = chips.find(c => c.kind === 'footnote-def');
  check(ref.explain, 'Footnote 1, which reads “The keeper’s notes say three.”');
  check(def.explain, 'Holds the text of footnote 1, used twice.');
  check(explainFootnote({ definition: true, label: 'x', first: true, uses: 0 }), 'Holds the text of the note [^x], which the text never uses, so readers don’t see it.');
});

test('a header or footer block', () => {
  const [b] = findSlotBlocks('## One\n\n{header left}\nDraft\n{header end}\n').blocks;
  check(explainSlot({ row: b.row, col: b.col, used: b.used }), 'Sets this section’s header, on the left, on every page.');
  check(explainSlot({ row: 'footer', col: 'center', end: true }), 'Ends the text of this section’s footer, in the center.');
});

test('an equation, inline and displayed and numbered', () => {
  const [inline] = findMath('So $E = mc^2$ holds.');
  check(explainEquation(inline), 'Math in the line: E = mc^2.');
  const [shown] = findMath('$$\na^2 + b^2 = c^2\n$$ {#eq:pyth}\n');
  check(explainEquation({ ...shown, number: 'Eq. 3' }), `Eq. 3 (${shown.label}), on a line of its own: a^2 + b^2 = c^2.`);
});

test('a cross-reference', () => {
  const [r] = findMath('As {ref eq:depth} shows.');
  check(explainRef({ label: r.label, words: 'Eq. 1' }), 'Shows “Eq. 1”, the number of eq:depth, kept up to date.');
  check(explainRef({ label: 'fig:none' }), 'Points to fig:none, which nothing in the text is labeled.');
});

test('a table card', () => {
  const [t] = findTables('| Theme | Count | Share |\n|---|---|---|\n| Bells | 3 | .5 |\n| Water | 2 | .3 |\n');
  const d = tableSummary(t.table, { title: 'Themes by sample' }, 2);
  check(explainTable({ name: d.name, title: d.title, columns: t.table.header.length, rows: t.table.rows.length, headings: t.table.header }),
    'Table 2, “Themes by sample”, three columns by two rows, headed Theme, Count, and Share.');
});

test('a figure: live, with its settings, and an image with its caption', () => {
  const fig = parseFigure('{figure js:wave | label:fig:wave | alt:"A wave" | frequency:2 | amplitude:.60}');
  const settings = fig.options.filter(o => o.key && !SHARED_OPTIONS.includes(o.key)).map(o => [o.key, o.raw]);
  check(explainFigure({ name: 'Figure 2', src: fig.src, live: 'Wave', settings }), 'Figure 2 (live: Wave), frequency 2, amplitude .60.');
  check(explainFigure({ name: 'Figure 3', src: 'js:saved-9f2', live: 'Contrast at 20%', saved: true }), 'Figure 3 (saved: Contrast at 20%).');
  check(explainFigure({ name: 'Figure 1', src: 'js:chart', live: true, settings: [] }), 'Figure 1 (live: chart, not drawn on this page).');
  check(explainFigure({ name: 'Figure 1', src: '/uploads/mask.jpg', caption: 'A carved mask, 1910' }), 'Figure 1 (image: mask.jpg), captioned “A carved mask, 1910”.');
});

test('no narration: one sentence each, no "Click", no "this chip"', () => {
  assert.ok(said.length > 20);
  for (const s of said) {
    assert.doesNotMatch(s, /click|press enter|this chip/i, s);
    assert.match(s, /^[A-Z“]/, s);
    assert.match(s, /[.”]$/, s);
  }
});
