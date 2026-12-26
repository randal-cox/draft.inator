// Confirming probable captions (src/editor/caption-review.js): what is proposed for each layout, what attaching
// writes, that every other option in the tag survives, and that a second pass changes nothing. Every fixture is made
// up; the BEST-like one reproduces the layout of a hand-set paper (bold "Figure N", italic title, picture, italic legend).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { docxToMarkdown } from '../src/editor/docx.js';
import { proposeCaptions, attachCaption, captionFor, numberNote, seedFrom, stripNumber, paragraphs, suggestFigureLabel, groupCaptions } from '../src/editor/caption-review.js';
import { parseTableOptions, writeTableOptions, findTables } from '../src/editor/tables.js';
import { loadBlock } from './harness.js';
import { parseXML } from './xml.js';
import { bestLike, docx, p, run, drawing, png } from './docx-build.js';

const here = new URL('.', import.meta.url).pathname;
const { components, window } = loadBlock(here + '../src/blocks/figure.js');
const figure = window.DRAFT_FIGURE;
const figureLine = new RegExp(components.figure.pattern.source, 'gm');
const load = bytes => docxToMarkdown(bytes, { parseXML, mediaPath: n => '/uploads/paper-' + n });
const propose = (text, seed, left) => proposeCaptions(text, { seed, figure, left });

// Every figure tag reads back, and writes back, unchanged through the Figure block; twice over.
function roundTrips(text) {
  for (const line of text.match(figureLine) || []) {
    const once = figure.build(figure.parse(line.slice(8, -1)));
    assert.equal(once, line);
    assert.equal(figure.build(figure.parse(once.slice(8, -1))), once);
  }
}
// Attach every item as shown, one after another, as Attach all does.
function attachAll(text, seed) {
  for (;;) {
    const [it] = propose(text, seed);
    if (!it) return text;
    text = attachCaption(text, it, {}, figure).text;
  }
}

test('BEST-like: each figure is proposed its "Figure N" line and title, ticked, and its italic legend, ticked', async () => {
  const r = await load(bestLike(4));
  assert.equal(r.carried.captions, undefined, 'the import attaches nothing');
  const seed = seedFrom(r.probable);
  assert.deepEqual(seed.figures, [1, 2, 3, 4].map(n => `/uploads/paper-image${n}.png`));
  const items = propose(r.markdown, seed);
  assert.equal(items.length, 4);
  items.forEach((it, i) => {
    assert.equal(it.kind, 'figure');
    assert.equal(it.written, i + 1);
    assert.equal(it.targets[it.target].path, `/uploads/paper-image${i + 1}.png`);
    assert.deepEqual(it.paras.map(x => [x.role, x.text, x.checked]), [
      ['number', `**Figure ${i + 1}**`, true],
      ['title', `*Snorkel plot ${i + 1}*`, true],
      ['legend', `*Legend for plot ${i + 1}: each dot is one zibber, with wibbles shaded.*`, true]]);
    assert.equal(it.labelled, false);
    assert.equal(it.alt, '');
  });
  // The sentence "as Figure 1 shows" is far from any picture: never proposed.
  assert.ok(!items.some(it => it.paras.some(x => /shows/.test(x.text))));
});

test('attaching moves the chosen paragraphs into the caption, keeps "Figure 1" (no label), and the rest stays', async () => {
  const r = await load(bestLike(2));
  const seed = seedFrom(r.probable);
  const [it] = propose(r.markdown, seed);
  const out = attachCaption(r.markdown, it, { alt: 'Dots rising left to right' }, figure);
  assert.deepEqual(out.text.trim().split('\n\n'), [
    'Glorp counts rose in every zibber we visited, as Figure 1 shows.',
    'The wibble rate held steady.',
    '{break page}',
    '{figure /uploads/paper-image1.png | alt:"Dots rising left to right" | caption:"Figure 1. Snorkel plot 1. Legend for plot 1: each dot is one zibber, with wibbles shaded."}',
    '**Figure 2**', '*Snorkel plot 2*', '{figure /uploads/paper-image2.png}', '*Legend for plot 2: each dot is one zibber, with wibbles shaded.*']);
  // The edit is one stretch: the old text with `insert` in place of start…end.
  assert.equal(r.markdown.slice(0, out.start) + out.insert + r.markdown.slice(out.end), out.text);
  roundTrips(out.text);
  // A second pass: the attached figure has a caption, so it isn't proposed again; the other one still is.
  const again = propose(out.text, seed);
  assert.deepEqual(again.map(x => x.written), [2]);
});

test('unticked paragraphs stay as text where they were; nothing ticked attaches nothing', async () => {
  const r = await load(bestLike(1));
  const seed = seedFrom(r.probable);
  const [it] = propose(r.markdown, seed);
  const out = attachCaption(r.markdown, it, { include: [true, true, false] }, figure);
  assert.ok(out.text.endsWith('{figure /uploads/paper-image1.png | caption:"Figure 1. Snorkel plot 1"}\n\n*Legend for plot 1: each dot is one zibber, with wibbles shaded.*\n'));
  assert.throws(() => attachCaption(r.markdown, it, { include: [false, false, false] }, figure), /at least one/);
});

test('"Number it" gives a label, and only then does "Figure N" come off the caption; the dialog says why', async () => {
  const r = await load(bestLike(2));
  const seed = seedFrom(r.probable);
  const [it] = propose(r.markdown, seed);
  assert.match(numberNote(it, {}), /no label, so the editor doesn't number it: the caption keeps “Figure 1” as written/);
  const label = suggestFigureLabel(r.markdown, it.written, figure);
  assert.equal(label, 'fig:1');
  const cap = captionFor(it, { label });
  assert.equal(cap.caption, 'Snorkel plot 1. Legend for plot 1: each dot is one zibber, with wibbles shaded.');
  assert.ok(cap.stripped);
  assert.match(numberNote(it, { label }), /With a label \(fig:1\) the editor numbers this figure itself \(“Figure 1\.”\)/);
  const out = attachCaption(r.markdown, it, { label }, figure);
  assert.match(out.text, /\{figure \/uploads\/paper-image1\.png \| caption:"Snorkel plot 1\. Legend[^"]*" \| label:fig:1\}/);
  roundTrips(out.text);
  // The second figure, with the first labelled: the editor would call it Figure 2 if labelled; unlabelled, it keeps its words.
  const [second] = propose(out.text, seed);
  assert.equal(second.number, 2);
  assert.equal(captionFor(second, {}).caption.slice(0, 18), 'Figure 2. Snorkel ');
});

test('a figure that already has a label loses "Figure N" when attached, and every other option survives', () => {
  const text = '**Fig. 3:** Zorp lattice\n\n{figure "/uploads/a b.png" | width:half | zoom:2 | label:fig:zorp | credit:"Ann"}\n\nAfter.\n\nMore.\n';
  const [it] = propose(text, { figures: ['/uploads/a b.png'] });
  assert.ok(it.labelled);
  assert.match(numberNote(it), /has a label, so the editor numbers it \(“Figure 1\.”\)/);
  const out = attachCaption(text, it, {}, figure);
  assert.equal(out.text, '{figure "/uploads/a b.png" | width:half | zoom:2 | label:fig:zorp | credit:"Ann" | caption:"Zorp lattice"}\n\nAfter.\n\nMore.\n');
  roundTrips(out.text);
});

test('stripNumber takes off "Figure 2." in its usual forms, and only that', () => {
  assert.equal(stripNumber('Figure 2. Mice'), 'Mice');
  assert.equal(stripNumber('Fig. 2: Mice'), 'Mice');
  assert.equal(stripNumber('**Figure 2.** Mice'), 'Mice');
  assert.equal(stripNumber('**Figure 2 Mice and men**'), '**Mice and men**');
  assert.equal(stripNumber('Table 4 — Counts'), 'Counts');
  assert.equal(stripNumber('Figures of speech'), 'Figures of speech');
});

test('a caption under its picture (picture, "Figure 1. …", legend) is proposed too', () => {
  const text = 'Intro.\n\n{figure /m/1.png}\n\nFigure 1. Mice in a maze.\n\n*Each line is one mouse.*\n\nThe text goes on.\n';
  const [it] = propose(text, { figures: ['/m/1.png'] });
  assert.deepEqual(it.paras.map(x => [x.role, x.checked]), [['number', true], ['title', true]]);
  assert.equal(captionFor(it).caption, 'Figure 1. Mice in a maze. Each line is one mouse.');
  assert.equal(attachCaption(text, it, {}, figure).text, 'Intro.\n\n{figure /m/1.png | caption:"Figure 1. Mice in a maze. Each line is one mouse."}\n\nThe text goes on.\n');
});

test('a plain paragraph after the picture is offered as a legend, ticked only when it stands alone before the next figure', () => {
  const text = '**Figure 1**\n\n{figure /m/1.png}\n\nThe study ran for a year.\n\nIt ended in May.\n';
  const [it] = propose(text, { figures: ['/m/1.png'] });
  assert.deepEqual(it.paras.map(x => [x.role, x.checked]), [['number', true], ['legend', false]]);
  // A plain legend between a picture and the next "Figure 2" line (or the end of the text) is the legend.
  const two = ' **Figure 1**\n\n*Mice*\n\n{figure /m/1.png}\n\nEach line is one mouse.\n\n **Figure 2**\n\n*Rats*\n\n{figure /m/2.png}\n\nEach line is one rat.\n';
  const items = propose(two, { figures: ['/m/1.png', '/m/2.png'] });
  assert.deepEqual(items.map(x => x.paras.map(y => y.checked)), [[true, true, true], [true, true, true]]);
  assert.deepEqual(items.map(x => captionFor(x).caption), ['Figure 1. Mice. Each line is one mouse.', 'Figure 2. Rats. Each line is one rat.']);
});

test('a caption between two figures is a choice of whose, suggesting the one its number matches', async () => {
  const r = await load(docx(p(drawing('rId1', 'a')) + p(run('Figure 2. Whose?'), 'Caption') + p(drawing('rId2', 'b')), [png([1, 2, 3]), png([4, 5, 6])]));
  const seed = seedFrom(r.probable);
  const [it] = propose(r.markdown, seed);
  assert.equal(it.targets.length, 2);
  assert.equal(it.targets[it.target].path, '/uploads/paper-image2.png', 'Figure 2 is the second picture');
  const below = attachCaption(r.markdown, it, {}, figure).text;
  assert.equal(below, '{figure /uploads/paper-image1.png | alt:"a"}\n\n{figure /uploads/paper-image2.png | alt:"b" | caption:"Figure 2. Whose?"}\n');
  const above = attachCaption(r.markdown, it, { target: 0 }, figure).text;
  assert.equal(above, '{figure /uploads/paper-image1.png | alt:"a" | caption:"Figure 2. Whose?"}\n\n{figure /uploads/paper-image2.png | alt:"b"}\n');
});

test('only figures the import named are proposed; one left as text isn\'t proposed again', () => {
  const text = '**Figure 1**\n\n{figure /m/1.png}\n\n**Figure 2**\n\n{figure /m/2.png}\n';
  assert.deepEqual(propose(text, { figures: ['/m/2.png'] }).map(x => x.written), [2]);
  const [one] = propose(text, { figures: ['/m/1.png', '/m/2.png'] });
  assert.deepEqual(propose(text, { figures: ['/m/1.png', '/m/2.png'] }, new Set([one.key])).map(x => x.written), [2]);
  assert.deepEqual(propose(text, {}), []);
});

test('a table: "Table N" and its title become the title (numbered by the editor), the legend its caption', async () => {
  const tbl = `<w:tbl>${[['Glorp', 'Count'], ['a', '1']].map(r => `<w:tr>${r.map(c => `<w:tc><w:p>${run(c)}</w:p></w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;
  const r = await load(docx(p(run('Table 1', '<w:b/>')) + p(run('Glorp counts', '<w:i/>')) + tbl + p(run('Counted by hand, twice.', '<w:i/>')) + p(run('More text.'))));
  const seed = seedFrom(r.probable);
  assert.equal(seed.tables.length, 1);
  const [it] = propose(r.markdown, seed);
  assert.equal(it.kind, 'table');
  assert.deepEqual(it.paras.map(x => [x.role, x.checked]), [['number', true], ['title', true], ['legend', true]]);
  assert.deepEqual(captionFor(it), { title: 'Glorp counts', caption: 'Counted by hand, twice.', numbered: true, stripped: true });
  assert.match(numberNote(it), /will read “Table 1\.” before its title, and “Table 1” comes off the title/);
  const out = attachCaption(r.markdown, it, {}, figure).text;
  assert.equal(out, '{table title:"Glorp counts" | caption:"Counted by hand, twice."}\n| Glorp | Count |\n| --- | --- |\n| a | 1 |\n{/table}\n\nMore text.\n');
  const line = out.split('\n')[0];
  assert.equal(writeTableOptions(parseTableOptions(line)), line, 'the wrapper reads back unchanged');
  assert.deepEqual(propose(out, seed), [], 'a second pass proposes nothing');
});

test('a wrapped table keeps its own options when it gets a title', () => {
  const text = 'Table 2. Fizz by week\n\n{table style:compact | colour:teal}\n| Week | Fizz |\n| --- | --- |\n{/table}\n';
  const inner = '| Week | Fizz |\n| --- | --- |';
  const [it] = propose(text, { tables: [inner] });
  assert.equal(it.number, 1);
  assert.match(numberNote(it), /The file calls it Table 2; in this text it is the 1st numbered table/);
  const out = attachCaption(text, it, {}, figure).text;
  assert.equal(out, '{table title:"Fizz by week" | style:compact | colour:teal}\n| Week | Fizz |\n| --- | --- |\n{/table}\n');
  assert.equal(findTables(out).length, 1);
});

test('attach all, as shown, gives every BEST-like figure its caption, and a second pass changes nothing', async () => {
  const r = await load(bestLike(4));
  const seed = seedFrom(r.probable);
  const out = attachAll(r.markdown, seed);
  const tags = out.match(figureLine);
  assert.equal(tags.length, 4);
  tags.forEach((t, i) => assert.ok(t.includes(`caption:"Figure ${i + 1}. Snorkel plot ${i + 1}. Legend for plot ${i + 1}`), t));
  assert.ok(!/\*\*Figure \d\*\*/.test(out), 'no number line is left as text');
  roundTrips(out);
  assert.equal(attachAll(out, seed), out);
  assert.deepEqual(paragraphs(out).map(x => x.kind), ['text', 'text', 'block', 'figure', 'figure', 'figure', 'figure']);
});

test('a caption with a brace that doesn\'t close is shown but can\'t be attached here', () => {
  const text = '**Figure 1** costs {a lot\n\n{figure /m/1.png}\n';
  const [it] = propose(text, { figures: ['/m/1.png'] });
  assert.match(it.blocked, /brace/);
  assert.throws(() => attachCaption(text, it, {}, figure), /brace/);
});

test('captions of the same shape are gathered, to be decided once; ones with a choice to make stay one by one', () => {
  const it = (key, side, roles, extra = {}) => ({ key, kind: 'figure', targets: [{ start: side === 'below' ? 0 : 100 }], paras: roles.map(r => ({ start: 50, role: r, checked: true })), blocked: '', ...extra });
  const gs = groupCaptions([it('a', 'below', ['number', 'legend']), it('b', 'below', ['number', 'legend']), it('c', 'above', ['number']),
    it('d', 'below', ['number', 'legend'], { targets: [{ start: 0 }, { start: 90 }] }), it('e', 'below', ['number', 'legend'])]);
  assert.deepEqual(gs.map(g => [g.signature, g.items.map(x => x.key).join('')]), [['figure|below|number+legend', 'abe'], ['figure|above|number', 'c'], ['', 'd']]);
});
