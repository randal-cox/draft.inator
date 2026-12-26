// Word pictures and their captions (src/editor/docx.js): figures with the caption Word marks as one (Caption style, or
// a SEQ field), labels only where a cross-reference points to the caption, and captions only guessed at (a plain
// "Figure 3" paragraph, or one sitting between two figures) left as text and named for a person to check. Every
// fixture here is made up; each reproduces one way Word lays out a figure or a table and its caption.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { docxToMarkdown } from '../src/editor/docx.js';
import { parseTableOptions, writeTableOptions } from '../src/editor/tables.js';
import { loadBlock } from './harness.js';
import { parseXML } from './xml.js';

const here = new URL('.', import.meta.url).pathname;
const { components, window } = loadBlock(here + '../src/blocks/figure.js');
const { parse, build } = window.DRAFT_FIGURE;
const figureLine = new RegExp(components.figure.pattern.source, 'gm');

function zip(files) {
  const parts = [], central = []; let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content), comp = zlib.deflateRawSync(data), nm = Buffer.from(name);
    const head = Buffer.alloc(30); head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(8, 8);
    head.writeUInt32LE(comp.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(nm.length, 26);
    const dir = Buffer.alloc(46); dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(20, 4); dir.writeUInt16LE(20, 6); dir.writeUInt16LE(8, 10);
    dir.writeUInt32LE(comp.length, 20); dir.writeUInt32LE(data.length, 24); dir.writeUInt16LE(nm.length, 28); dir.writeUInt32LE(offset, 42);
    parts.push(head, nm, comp); central.push(dir, nm); offset += 30 + nm.length + comp.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, cd, end]));
}

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"';
const run = (t, pr = '') => `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}<w:t xml:space="preserve">${t}</w:t></w:r>`;
const p = (body, style = '') => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${body}</w:p>`;
// A picture as Word writes it: inline (in the line) or anchored (floating), its alt text in docPr's descr.
const drawing = (rid, { alt = '', anchored = false } = {}) => {
  const holder = anchored ? 'wp:anchor' : 'wp:inline';
  return `<w:r><w:drawing><${holder}><wp:docPr id="1" name="Picture 1"${alt ? ` descr="${alt}"` : ''}/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill><a:blip r:embed="${rid}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></${holder}></w:drawing></w:r>`;
};
const textBox = `<w:r><w:drawing><wp:anchor><wp:docPr id="9" name="Text Box 9"/><a:graphic><a:graphicData><wps:wsp><wps:txbx><w:txbxContent><w:p>${run('Boxed')}</w:p></w:txbxContent></wps:txbx></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`;
// Word's fields: a complex one (begin, instruction, separate, result, end), and a simple one.
const field = (instr, result) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${run(result)}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
const simple = (instr, result) => `<w:fldSimple w:instr=" ${instr} ">${run(result)}</w:fldSimple>`;
const mark = (name, inner) => `<w:bookmarkStart w:id="0" w:name="${name}"/>${inner}<w:bookmarkEnd w:id="0"/>`;
const tbl = cells => `<w:tbl>${cells.map(r => `<w:tr>${r.map(c => `<w:tc><w:p>${run(c)}</w:p></w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;
const STYLES = `<w:styles ${NS}><w:style w:type="paragraph" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Beschriftung"><w:name w:val="caption"/></w:style></w:styles>`;
const PNG = Buffer.from('89504e470d0a1a0a', 'hex');   // enough of a picture for these tests

async function load(body, { images = ['image1.png', 'image2.png', 'image3.png'], styles = STYLES } = {}) {
  const rels = images.map((n, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${n}"/>`).join('');
  const files = {
    'word/document.xml': `<?xml version="1.0"?><w:document ${NS}><w:body>${body}</w:body></w:document>`,
    'word/_rels/document.xml.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`,
    'word/styles.xml': styles
  };
  for (const n of images) files['word/media/' + n] = PNG;
  return docxToMarkdown(zip(files), { parseXML, mediaPath: n => '/uploads/paper-' + n });
}
// Every figure tag the import writes reads back, and writes back, unchanged (src/blocks/figure.js); twice over.
function roundTrips(markdown) {
  const lines = markdown.match(figureLine) || [];
  for (const line of lines) {
    const once = build(parse(line.slice(8, -1)));
    assert.equal(once, line, 'the Figure block writes the imported tag back unchanged');
    assert.equal(build(parse(once.slice(8, -1))), once, 'and a second pass changes nothing');
  }
  return lines;
}

test('a Caption-styled paragraph under a picture becomes its caption, with the alt text; no reference, so no label', async () => {
  const r = await load(
    p(run('Before the picture.')) +
    p(drawing('rId1', { alt: 'A blue square on grey' })) +
    p('') +   // an empty paragraph between them changes nothing
    p(run('Figure 1', '<w:b/>') + run('. Wobbly ') + run('frandle', '<w:i/>') + run(' counts "per glim"'), 'Caption') +
    p(run('After it.')));
  assert.equal(r.markdown, [
    'Before the picture.', '',
    '{figure /uploads/paper-image1.png | alt:"A blue square on grey" | caption:"**Figure 1**. Wobbly *frandle* counts \\"per glim\\""}', '',
    'After it.', ''].join('\n'));
  assert.deepEqual(r.media.map(m => [m.path, m.name, m.type]), [['/uploads/paper-image1.png', 'image1.png', 'image/png']]);
  assert.deepEqual({ ...r.carried }, { footnotes: 0, tables: 0, scripts: 0, figures: 1, captions: 1 });
  assert.deepEqual(r.probable, []);
  assert.deepEqual(r.review, []);
  const [line] = roundTrips(r.markdown);
  assert.equal(parse(line.slice(8, -1)).caption, '**Figure 1**. Wobbly *frandle* counts "per glim"');
});

test('a caption with a SEQ field above its picture, referred to by a REF field, gets a label and the text a {ref}', async () => {
  const caption = mark('_Ref101', run('Figure ') + field('SEQ Figure \\* ARABIC', '1')) + run(': Zorp lattice, $5 a ') + run('{', '') + run('gram');
  const r = await load(
    p(run('As ') + field('REF _Ref101 \\h', 'Figure 1') + run(' shows, zorps line up.')) +
    p(caption) +   // no Caption style here: the SEQ field alone marks it
    p(drawing('rId1')) +
    p(run('See ') + simple('REF _Ref101 \\h', 'Figure 1') + run(' again; page ') + field('PAGEREF _Ref101 \\h', '4') + run('.')));
  assert.equal(r.markdown, [
    'As {ref fig:1} shows, zorps line up.', '',
    '{figure /uploads/paper-image1.png | caption:"Zorp lattice, \\\\$5 a \\{gram" | label:fig:1}', '',
    'See {ref fig:1} again; page 4.', ''].join('\n'));
  assert.equal(r.carried.references, 2);
  assert.deepEqual(r.review, ['1 figure has no alt text: describe it with Figure']);
  // A lone brace is escaped so the tag stays one tag the Figure block finds, and reads back as written. (The block
  // itself writes a lone brace back bare, which its own pattern then misses: a block issue, not round-tripped here.)
  const [line] = r.markdown.match(figureLine);
  assert.equal(parse(line.slice(8, -1)).caption, 'Zorp lattice, \\$5 a {gram');
});

test('captions under each of two figures, and a simple SEQ field under a floating picture, each go to their own', async () => {
  const r = await load(
    p(drawing('rId1', { alt: 'one' })) + p(run('Figure ') + simple('SEQ Figure', '1') + run('. First blarg.'), 'Beschriftung') +
    p(drawing('rId2', { alt: 'two' })) + p(run('Figure ') + simple('SEQ Figure', '2') + run('. Second blarg.'), 'Beschriftung') +
    p(drawing('rId3', { alt: 'three', anchored: true }) + run('Text the picture floats beside.')) +
    p(run('Figure ') + simple('SEQ Figure', '3') + run('. Third blarg.')));
  assert.deepEqual(r.markdown.trim().split('\n\n'), [
    '{figure /uploads/paper-image1.png | alt:"one" | caption:"Figure 1. First blarg."}',
    '{figure /uploads/paper-image2.png | alt:"two" | caption:"Figure 2. Second blarg."}',
    '{figure /uploads/paper-image3.png | alt:"three"}',
    'Text the picture floats beside.',
    'Figure 3. Third blarg.']);
  // The third caption follows the floating picture's paragraph of text, not the picture: it isn't next to a figure,
  // so it stays text (and, being Word's own caption, isn't reported as a guess either).
  assert.deepEqual(r.probable, []);
  roundTrips(r.markdown);
});

test('a caption between two figures, with nothing to settle whose it is, is left as text and named', async () => {
  const r = await load(p(drawing('rId1', { alt: 'a' })) + p(run('Figure 1. Whose?'), 'Caption') + p(drawing('rId2', { alt: 'b' })));
  assert.equal(r.markdown, '{figure /uploads/paper-image1.png | alt:"a"}\n\nFigure 1. Whose?\n\n{figure /uploads/paper-image2.png | alt:"b"}\n');
  assert.deepEqual(r.probable, [{ kind: 'figure', number: 1, near: [1, 2], paths: ['/uploads/paper-image1.png', '/uploads/paper-image2.png'], why: 'it sits between two figures' }]);
  assert.match(r.review[0], /^Figure 1 may be a figure's caption, left as text \(between two figures\)/);
});

test('a plain bold "Figure 1" line, a title, the picture, and a legend: nothing is attached, and it is named for checking', async () => {
  // A paper that sets its figures by hand: no Caption style, no SEQ field, no bookmark.
  const fig = (n, rid) => p(run(`Figure ${n}`, '<w:b/>')) + p(run(`Snorkel plot ${n}`, '<w:i/>')) + p(drawing(rid)) + p(run(`Legend for plot ${n}, with wibbles.`, '<w:i/>'));
  const r = await load(p(run('Figure 1 shows the plan.')) + p('<w:r><w:br w:type="page"/></w:r>') + fig(1, 'rId1') + fig(2, 'rId2'));
  assert.deepEqual(r.markdown.trim().split('\n\n'), [
    'Figure 1 shows the plan.', '{break page}',
    '**Figure 1**', '*Snorkel plot 1*', '{figure /uploads/paper-image1.png}', '*Legend for plot 1, with wibbles.*',
    '**Figure 2**', '*Snorkel plot 2*', '{figure /uploads/paper-image2.png}', '*Legend for plot 2, with wibbles.*']);
  assert.deepEqual(r.probable.map(x => [x.number, x.why]), [[1, 'it is plain text, not a Word caption'], [2, 'it is plain text, not a Word caption']]);
  assert.deepEqual(r.review, [
    "Figures 1 and 2 may be figures' captions, left as text (plain text, not a Word caption): if so, move each into its figure's caption with Figure",
    '2 figures have no alt text: describe them with Figure']);
  assert.equal(r.carried.captions, undefined);
});

test('a reference to a figure the editor would number differently stays as its text, and says so', async () => {
  const cap = (n, ref) => p(ref ? mark(ref, run('Figure ') + field('SEQ Figure', String(n))) + run('. Thing.') : run('Figure ') + field('SEQ Figure', String(n)) + run('. Thing.'), 'Caption');
  const r = await load(p(drawing('rId1', { alt: 'x' })) + cap(1) + p(drawing('rId2', { alt: 'y' })) + cap(2, '_Ref7') + p(run('In ') + field('REF _Ref7 \\h', 'Figure 2') + run('.')));
  assert.deepEqual(r.markdown.trim().split('\n\n'), [
    '{figure /uploads/paper-image1.png | alt:"x" | caption:"Figure 1. Thing."}',
    '{figure /uploads/paper-image2.png | alt:"y" | caption:"Figure 2. Thing."}',
    'In Figure 2.']);
  assert.deepEqual(r.review, ['cross-references to Figure 2 were kept as their text (the editor would number those figures differently)']);
});

test('Word table captions above their tables become the wrapper\'s title, labelled only when referred to', async () => {
  const r = await load(
    p(mark('_Ref20', run('Table ') + field('SEQ Table \\* ARABIC', '1')) + run('. Glorp counts'), 'Caption') +
    tbl([['Glorp', 'Count'], ['a', '1']]) +
    p(run('Table ') + simple('SEQ Table', '2') + run(': Fizz by week')) +
    tbl([['Week', 'Fizz']]) +
    p(run('Table 3. Typed by hand')) + tbl([['x']]) +
    p(run('As ') + field('REF _Ref20 \\h', 'Table 1') + run(' says.')), { images: [] });
  assert.deepEqual(r.markdown.trim().split('\n\n'), [
    '{table label:tab:1 | title:"Glorp counts"}\n| Glorp | Count |\n| --- | --- |\n| a | 1 |\n{/table}',
    '{table title:"Fizz by week"}\n| Week | Fizz |\n| --- | --- |\n{/table}',
    'Table 3. Typed by hand', '| x |\n| --- |',
    'As {ref tab:1} says.']);
  assert.deepEqual(r.probable.map(x => [x.kind, x.number]), [['table', 3]]);
  assert.deepEqual({ ...r.carried }, { footnotes: 0, tables: 3, scripts: 0, titles: 2, references: 1 });
  for (const line of r.markdown.match(/^\{table .*\}$/gm)) assert.equal(writeTableOptions(parseTableOptions(line)), line, 'the table wrapper reads back unchanged');
});

test('pictures it can\'t make figures of are named, never dropped: in a line of text, in a table, text boxes, and EMF', async () => {
  const r = await load(
    p(run('Words ') + drawing('rId1') + run(' around a picture.')) +
    `<w:tbl><w:tr><w:tc><w:p>${drawing('rId2')}</w:p></w:tc></w:tr></w:tbl>` +
    p(textBox) +
    p(drawing('rId3')), { images: ['image1.png', 'image2.png', 'image3.emf'] });
  // A table of one cell round a picture alone is a frame: the picture comes in, the frame is named.
  assert.equal(r.markdown, 'Words  around a picture.\n\n{figure /uploads/paper-image2.png}\n');
  assert.deepEqual(r.notes, [
    "2 images set inside text or a table or in a format browsers can't show (EMF) (add them with Figure)",
    '1 text box, chart, or grouped drawing',
    'the frame round 1 picture (a table of one cell): the picture is a figure, without it']);
  assert.deepEqual(r.media.map(m => m.name), ['image2.png']);
});
