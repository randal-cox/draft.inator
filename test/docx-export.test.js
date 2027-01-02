// An article to a Word file and back (src/editor/docx-export.js, src/editor/mathml.js, and the import, docx.js): what
// each part becomes, what comes back, that the file holds together, what's listed as lost, and what never goes out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import katex from '../vendor/katex/katex.mjs';
import { Marked } from '../demo/vendor/marked/marked.esm.js';
import { compileHTML } from '../vendor/citation-inator/citation-compiler.mjs';
import { markdownExtras } from '../src/editor/markdown-extras.js';
import { articleToDocx, htmlToDocx, pictureInfo, zip } from '../src/editor/docx-export.js';
import { mathmlToOmml, MathError } from '../src/editor/mathml.js';
import { docxToMarkdown } from '../src/editor/docx.js';
import { AccessError } from '../src/editor/access.js';
import { loadBlock } from './harness.js';
import { png } from './docx-build.js';
import { parseXML } from './xml.js';

const marked = new Marked({ gfm: true });
marked.use(markdownExtras(marked));
const root = new URL('..', import.meta.url).pathname;
const components = { citation: loadBlock(root + 'src/blocks/citation.js').components.citation, figure: loadBlock(root + 'src/blocks/figure.js').components.figure };
const cache = JSON.parse(fs.readFileSync(root + 'examples/sample-site/citations.json', 'utf8'));
const red = new Uint8Array(png([200, 30, 30], 60, 40));
const at = new Date('2026-11-21T12:00:00Z');
const base = { render: s => marked.parse(s), components, math: katex, citations: { compileHTML, cache }, locale: 'en-US', at, image: ({ src }) => (/red/.test(src || '') ? red : null) };
const make = (text, o = {}) => articleToDocx(text, { ...base, ...o });
const article = fs.readFileSync(new URL('./fixtures/docx-export.md', import.meta.url), 'utf8');

// The file's entries, read by the zip's own directory: { name: Buffer }, in order.
function unzip(bytes) {
  const b = Buffer.from(bytes), out = {};
  let p = b.readUInt32LE(b.length - 6);
  for (let n = b.readUInt16LE(b.length - 12); n > 0; n--) {
    assert.equal(b.readUInt32LE(p), 0x02014b50);
    const method = b.readUInt16LE(p + 10), crc = b.readUInt32LE(p + 16), size = b.readUInt32LE(p + 20), full = b.readUInt32LE(p + 24), len = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42);
    const name = b.toString('utf8', p + 46, p + 46 + len);
    assert.equal(b.readUInt32LE(at), 0x04034b50);
    assert.equal(b.toString('utf8', at + 30, at + 30 + b.readUInt16LE(at + 26)), name);
    const body = b.subarray(at + 30 + len, at + 30 + len + size), data = method === 8 ? zlib.inflateRawSync(body) : body;
    assert.equal(data.length, full);
    if (zlib.crc32) assert.equal(zlib.crc32(data), crc, name);
    out[name] = data;
    p += 46 + len;
  }
  return out;
}
const texts = bytes => Object.fromEntries(Object.entries(unzip(bytes)).filter(([n]) => /\.(xml|rels)$/.test(n)).map(([n, b]) => [n, b.toString('utf8')]));
const documentOf = r => texts(r.bytes)['word/document.xml'];
const back = async r => docxToMarkdown(r.bytes, { parseXML, mediaPath: n => '/img/' + n });
const lostOf = r => Object.fromEntries(r.lost.map(x => [x.kind, x.count]));

// Well-formed: every tag closed in turn, attributes quoted and not repeated, entities known, prefixes declared.
function wellFormed(xml, name) {
  const stack = [], seen = new Set();
  let end = 0;
  for (const m of xml.matchAll(/<\?[^>]*\?>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)>/g)) {
    const between = xml.slice(end, m.index);
    assert.ok(!/[<>]/.test(between), `${name}: stray mark near ${between.slice(0, 80)}`);
    assert.ok(!/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/i.test(between + (m[3] || '')), `${name}: bare & near ${between.slice(0, 80)}`);
    end = m.index + m[0].length;
    if (!m[2]) continue;
    if (m[1]) { assert.equal(stack.pop(), m[2], name); continue; }
    const attrs = [...m[3].matchAll(/([\w:.-]+)="/g)].map(a => a[1]);
    assert.equal(new Set(attrs).size, attrs.length, `${name}: an attribute twice in <${m[2]}>`);
    for (const a of attrs) if (a.startsWith('xmlns:')) seen.add(a.slice(6));
    for (const x of [m[2], ...attrs]) { const p = /^([\w.-]+):/.exec(x)?.[1]; if (p && p !== 'xmlns' && p !== 'xml') assert.ok(seen.has(p), `${name}: prefix ${p} not declared`); }
    if (!m[4]) stack.push(m[2]);
  }
  assert.equal(xml.slice(end).trim(), '', name);
  assert.deepEqual(stack, [], name);
  assert.ok(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(xml), name);
}
// The file holds together: parts well formed, each with a content type; every relationship used, and leading somewhere.
function holds(bytes) {
  const all = unzip(bytes), parts = texts(bytes);
  assert.equal(Object.keys(all)[0], '[Content_Types].xml');
  for (const [name, xml] of Object.entries(parts)) wellFormed(xml, name);
  const types = parts['[Content_Types].xml'];
  for (const name of Object.keys(all).slice(1)) assert.ok(types.includes(`PartName="/${name}"`) || types.includes(`Extension="${name.split('.').pop()}"`), `no content type for ${name}`);
  for (const [, p] of types.matchAll(/PartName="\/([^"]+)"/g)) assert.ok(all[p], `a content type for ${p}, which isn't there`);
  for (const [name, xml] of Object.entries(parts)) {
    if (name.endsWith('.rels')) {
      const dir = name.replace(/_rels\/[^/]+$/, '');
      for (const [r] of xml.matchAll(/<Relationship [^>]*>/g)) if (!/TargetMode="External"/.test(r)) assert.ok(all[dir + /Target="([^"]*)"/.exec(r)[1]], `${name}: ${r}`);
      continue;
    }
    const rels = parts[name.replace(/([^/]+)$/, '_rels/$1.rels')] || '';
    for (const [, id] of xml.matchAll(/ r:(?:id|embed)="([^"]+)"/g)) assert.ok(rels.includes(`Id="${id}"`), `${name}: ${id} leads nowhere`);
  }
  const doc = parts['word/document.xml'], everything = Object.values(parts).join('');
  const marks = [...everything.matchAll(/<w:bookmarkStart w:id="(\d+)" w:name="([^"]+)"/g)];
  assert.equal(new Set(marks.map(m => m[1])).size, marks.length, 'bookmark ids are unique');
  assert.equal(new Set(marks.map(m => m[2])).size, marks.length, 'bookmark names are unique');
  assert.equal((everything.match(/<w:bookmarkEnd /g) || []).length, marks.length);
  for (const [, name] of everything.matchAll(/(?:w:anchor="| (?:NOTE)?REF )(_di\w+)/g)) assert.ok(marks.some(m => m[2] === name), `nothing is marked ${name}`);
  for (const [, id] of doc.matchAll(/<w:numId w:val="(\d+)"/g)) assert.ok(parts['word/numbering.xml'].includes(`<w:num w:numId="${id}">`));
  for (const [, id] of everything.matchAll(/<w:(?:p|r|tbl)Style w:val="([^"]+)"/g)) assert.ok(parts['word/styles.xml'].includes(`w:styleId="${id}"`), `no style ${id}`);
  for (const kind of ['footnote', 'endnote']) for (const [, id] of doc.matchAll(new RegExp(`<w:${kind}Reference w:id="(\\d+)"`, 'g'))) assert.ok(parts[`word/${kind}s.xml`].includes(`<w:${kind} w:id="${id}">`));
  for (const [cell] of everything.matchAll(/<w:tc>(?:(?!<w:tc>)[\s\S])*?<\/w:tc>/g)) assert.match(cell, /(<\/w:p>|<w:p\/>)<\/w:tc>$/, 'a cell ends with a paragraph');
  return parts;
}

test('a whole article goes out as a Word file that holds together', async () => {
  const r = await make(article), parts = holds(r.bytes), doc = parts['word/document.xml'];
  assert.equal(r.title, 'The fen road');
  assert.deepEqual(r.counts, { images: 1, notes: 2, equations: 3, tables: 1 });
  for (const s of ['Title', 'Subtitle', 'Heading2', 'Heading3', 'Quote', 'Caption', 'PlainText', 'Bibliography']) assert.ok(doc.includes(`<w:pStyle w:val="${s}"/>`), s);
  assert.equal(doc.match(/<w:pStyle w:val="Title"\/>/g).length, 1, 'the title is there once');
  assert.match(doc, /<w:instrText[^>]*> SEQ Figure/);
  assert.match(doc, /<w:instrText[^>]*> SEQ Table/);
  assert.match(doc, /<m:nary>/);
  assert.match(doc, /descr="A red cart on a &quot;low&quot; road"/);
  assert.match(parts['docProps/core.xml'], /<dc:title>The fen road<\/dc:title><dc:creator>Ada Example &amp; Ben Sample<\/dc:creator>/);
  assert.deepEqual((await make(article)).bytes, r.bytes, 'the same article gives the same file');
});

test('out to Word and back: what comes back is what went out', async () => {
  const r = await make(article), b = await back(r), md = b.markdown;
  const has = (...lines) => { for (const l of lines) assert.ok(md.includes(l), `missing: ${l}\n\n${md}`); };
  has('# The fen road', '*Notes from a dry summer*', 'Ada Example & Ben Sample', '\n## What we did\n', '\n### Two columns\n');
  has('The road is *old*, **wide**, ***both***, ++low++, ~~dry~~, and plain. H~2~O rises 3^rd^.[^1]');
  has('A [map](https://example.org/map?a=1&b=2) shows it, and [the methods](#what-we-did) say how. (Bell 1992) agrees.');
  has('1. Walk the road.\n2. Count the carts:\n   - by day\n   - by night\n     1. before twelve\n     2. after twelve\n3. Write it down.');
  has('- Salt\n- Rope', '> A road remembers & forgets more than a river.', '> So they say.');
  has('$c=\\frac{a}{b}$', '$$ \\sum_{i=1}^{n} c_{i}\\le \\sqrt{x^{2}+y^{2}} $$ {#eq:1}', '{ref fig:1} and {ref tab:1}');
  has('alt:"A red cart on a \\"low\\" road" | caption:"The red cart, $n=2$" | label:fig:1 | width:50%}');
  has('{table label:tab:1 | title:"Carts by night"}\n| Night | Carts | Loads |', '| First | 12 | **3** |\n| Second | 4 | a\\|b |');
  has('{align center}\nThe gate\n\nstands open\n{align end}', '\n---\n', '{break page}', '{break section | start:continuous | columns:2}', '{break column}', '{break section | orientation:landscape}');
  has('{header left}\nAda Example & Ben Sample\n{header end}', '{header right}\nDraft of **November 21, 2026**\n{header end}', '{footer center}\nPage {page} of {pages}\n{footer end}', '{footer center}\nSheet {page}\n{footer end}');
  has('[^1]: Because of the *fen*, as a [page](https://example.org/fen) says.', '[^2]: A second note.\n\n    With two paragraphs.');
  has('## Endnotes', 'Bell, Catherine. 1992. *Ritual Theory, Ritual Practice*.');
  assert.deepEqual([b.page.size, b.page.margin, b.page.first_page], ['letter', { top: '1in', right: '0.9in', bottom: '1in', left: '0.9in' }, 'no_header']);
  assert.equal(b.media.length, 1);
  assert.deepEqual([b.boxes[0].title, b.boxes[0].options.fill], ['Aside', '#f6edd6']);
});

test('what is flattened or left out is listed, in plain words with a count', async () => {
  const r = await make(article);
  assert.deepEqual(lostOf(r), { comments: 1, citations: 1, 'reference-words': 1, images: 1, figures: 1 });
  assert.deepEqual(r.lost.find(x => x.kind === 'images').items, ['A cart that left']);
  assert.match(documentOf(r), /\[Picture: A cart that left\]/);
  const more = await make(`<!-- hidden --> Words [here](/about) and [there](#nope), {ref fig:no}.\n\n- [ ] one\n- [x] two\n\n> - quoted\n\n{figure /red.png | alt:A | caption:C | align:left | wrap:yes}\n\n{box | title:T | width:50%}\n{break page}\n\nIn.\n{box end}\n\n$$ \\cancel{x} $$\n\n$\\color{red}{y}$ a[^a]\n\n[^a]: See[^b].\n[^b]: Inner.`);
  holds(more.bytes);
  assert.deepEqual(lostOf(more), { 'hidden-notes': 1, equations: 1, 'equation-colors': 1, wraps: 1, boxes: 1, quotes: 1, checkboxes: 2, 'note-in-note': 1, links: 1, 'site-links': 1, references: 1, 'breaks-in-boxes': 1 });
  for (const x of more.lost) assert.ok(x.what && !/undefined|\bnull\b/.test(x.what));
  assert.match(more.lost.find(x => x.kind === 'checkboxes').what, /^checkboxes/);
  assert.match(documentOf(more), /\$\$ ?\\cancel\{x\} ?\$\$/);
  assert.deepEqual((await make('Only words.')).lost, []);
});

test('never in the file: comments, a tag\'s comment, hidden notes, other readers\' passages, or another person\'s name', async () => {
  const text = `${article}\n\n<!-- HIDDEN-NOTE -->\n\n{nobody:knows | comment:"PRIVATE-TAG" | a:b} {figure /red.png | alt:x | comment:"PRIVATE-FIG"}`;
  const r = await make(text, { author: 'Edith Editor' }), all = Object.values(texts(r.bytes)).join('\n');
  for (const no of ['SECRET-MESSAGE', 'Cara', 'Critic', 'PRIVATE', 'HIDDEN-NOTE', 'Edith', 'comment threads', 'lastModifiedBy']) assert.ok(!all.includes(no), no);
  assert.ok(!Object.keys(unzip(r.bytes)).some(n => /comment|people|custom|app\.xml/i.test(n)));
  assert.match(text, /PRIVATE-CITE/);
  // Code is the writer's words: a tag shown in code stays as it is written.
  assert.match(documentOf(await make('`{cite a | comment:"shown"}`')), /comment:&quot;shown&quot;/);
  // The host's words for the signed-in writer fill {author} in a header only, never the file's properties.
  const h = texts((await make('---\ndocument:\n  page:\n    header:\n      left: "{author}"\n---\nWords.', { author: 'Edith Editor' })).bytes);
  assert.match(h['word/header1.xml'], /Edith Editor/);
  assert.ok(!h['docProps/core.xml'].includes('Edith') && !h['word/document.xml'].includes('Edith'));
});

test('access: this reader\'s words only, and nothing at all when a passage can\'t be read', async () => {
  const text = fs.readFileSync(root + 'demo/editor/sample-access.md', 'utf8');
  await assert.rejects(make(text), AccessError);
  const conditions = { conditions: [{ id: 'role', values: [{ id: 'reader' }, { id: 'board' }] }] }, passage = 'Open.\n\n{access role:board}\nFor the board.\n{access end}\n\nDone.';
  const reader = await make(passage, { conditions, access: { role: 'reader' } }), board = await make(passage, { conditions, access: { role: 'board' } });
  assert.ok(!Object.values(texts(reader.bytes)).join('').includes('For the board'));
  assert.match(documentOf(board), /For the board/);
  assert.deepEqual([lostOf(reader), lostOf(board)], [{ passages: 1 }, { passages: 1 }]);
});

test('notes: footnotes at the foot of the page, endnotes at the end, as the settings say or as asked', async () => {
  const text = 'A[^1] B[^1]\n\n[^1]: Note.', kinds = async (t, o) => Object.keys(unzip((await make(t, o)).bytes)).filter(n => /word\/\w+notes\.xml/.test(n));
  assert.deepEqual(await kinds(text), ['word/endnotes.xml']);
  assert.deepEqual(await kinds(text, { notes: 'footnotes' }), ['word/footnotes.xml']);
  assert.deepEqual(await kinds('---\ndocument:\n  placement:\n    footnotes: page_foot\n---\n' + text), ['word/footnotes.xml']);
  const r = await make(text);
  holds(r.bytes);
  assert.match(documentOf(r), /NOTEREF _diNote1/);
});

test('the title: once, above the words, and the front matter\'s above another heading', async () => {
  const styles = async t => [...documentOf(await make(t)).matchAll(/<w:pStyle w:val="(Title|Subtitle|Heading1)"/g)].map(m => m[1]);
  assert.deepEqual(await styles('# One\n\nWords.'), ['Title']);
  assert.deepEqual(await styles('---\ntitle: One\n---\n# One\n\nWords.'), ['Title']);
  assert.deepEqual(await styles('---\ntitle: Two\n---\n# One\n\nWords.'), ['Title', 'Heading1']);
  assert.deepEqual(await styles('---\ntitle: Two\n---\nWords.\n\n# One'), ['Title', 'Heading1']);
  const own = await make('Words.', { title: 'The host\'s title' });
  assert.ok(!documentOf(own).includes('host'));
  assert.match(texts(own.bytes)['docProps/core.xml'], /The host's title/);
});

test('sections: a break that opens the article makes no empty section; numbering starts where it is told', async () => {
  const r = await make('---\ntitle: T\ndocument:\n  page:\n    numbering:\n      start: 5\n---\n{break section | columns:2 | divider:yes}\n\nA.\n\n{break section | start:odd}\n\nB.\n\n| t |\n|---|\n| u |\n\n{break section | start:even}\n\nC.'), doc = documentOf(r);
  holds(r.bytes);
  assert.deepEqual([...doc.matchAll(/<w:sectPr>/g)].length, 3);
  assert.deepEqual([...doc.matchAll(/<w:type w:val="(\w+)"/g)].map(m => m[1]), ['nextPage', 'oddPage', 'evenPage']);
  assert.deepEqual([...doc.matchAll(/<w:pgNumType w:start="(\d+)"/g)].map(m => m[1]), ['5']);
  assert.equal([...doc.matchAll(/<w:cols w:num="2" w:sep="1"/g)].length, 1);
});

test('odd text: characters XML can\'t hold, emoji, half a surrogate, no-break spaces, and an empty article', async () => {
  const r = await make('A\u0001B \ud800 🎭 & <b>x</b> a\u00a0b "q"'), doc = documentOf(r);
  holds(r.bytes);
  assert.match(doc, /AB \ufffd 🎭 &amp; /);
  assert.match(doc, / a\u00a0b /);
  for (const t of ['', '---\ntitle: x\n---\n', '{break page}', '| a |\n|---|\n| b |']) holds((await make(t)).bytes);
});

test('pictures: PNG, JPEG, GIF, and BMP are known by their bytes; others are named and listed', async () => {
  assert.deepEqual(pictureInfo(red), { ext: 'png', type: 'image/png', width: 60, height: 40 });
  assert.equal(pictureInfo(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null);
  assert.deepEqual(pictureInfo(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 20, 0, 30, 1, 0, 0, 0, 0)), { ext: 'jpeg', type: 'image/jpeg', width: 30, height: 20 });
  const fig = '{figure /x.svg | alt:"A wave"}';
  assert.deepEqual(lostOf(await make(fig, { image: async () => new TextEncoder().encode('<svg/>') })), { 'image-types': 1 });
  assert.deepEqual(lostOf(await make(fig, { image: () => { throw new Error('no'); } })), { images: 1 });
  assert.deepEqual(lostOf(await make(fig, { image: async () => ({ bytes: red.buffer.slice(red.byteOffset, red.byteOffset + red.length) }) })), {});
  const twice = await make('{figure /red.png | alt:a}\n\n{figure /red.png | alt:b}');
  assert.equal(Object.keys(unzip(twice.bytes)).filter(n => n.includes('media/')).length, 1, 'the same picture goes in once');
});

test('MathML to Word math: what it writes, and what it says it can\'t', () => {
  const tree = s => { const conv = n => (n.nodeType === 3 ? { text: n.data } : { tag: n.localName, attrs: Object.fromEntries(n.attributes.map(a => [a.name, a.value])), children: n.childNodes.map(conv) }); return conv(parseXML(s).documentElement); };
  const omml = tex => mathmlToOmml(tree(/<math[\s\S]*<\/math>/.exec(katex.renderToString(tex, { output: 'mathml', displayMode: true }))[0]));
  for (const [tex, want] of [['\\frac{a}{b}', '<m:f>'], ['x_i^2', '<m:sSubSup>'], ['\\sqrt[3]{x}', '<m:rad>'], ['\\sum_{i}^{n} i', '<m:nary>'], ['\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}', '<m:m>'], ['\\overline{z}', '<m:bar>'], ['\\hat{y}', '<m:acc>'], ['\\left(\\frac12\\right)', '<m:d>']]) {
    const x = omml(tex);
    assert.ok(x.includes(want), `${tex}: ${x}`);
    wellFormed(`<r xmlns:m="m" xmlns:w="w">${x}</r>`, tex);
  }
  assert.throws(() => omml('\\cancel{x}'), MathError);
});

test('the zip: entries stored where there is no CompressionStream, and read back whole', async () => {
  const had = globalThis.CompressionStream;
  try {
    delete globalThis.CompressionStream;
    const r = await make(article);
    holds(r.bytes);
    assert.match((await back(r)).markdown, /# The fen road/);
  } finally { globalThis.CompressionStream = had; }
  assert.equal(unzip(await zip([['é.txt', 'héllo']]))['é.txt'].toString(), 'héllo');
  assert.ok((await htmlToDocx('<p>x</p>')).bytes.length);
});

test('the import reads a note\'s links from the note\'s own part, not the document\'s', async () => {
  const r = await make('A [one](https://example.org/one).[^1]\n\n[^1]: A [two](https://example.org/two).', { notes: 'footnotes' });
  const { markdown } = await back(r);
  assert.match(markdown, /A \[one\]\(https:\/\/example\.org\/one\)\.\[\^1\]/);
  assert.match(markdown, /\[\^1\]: A \[two\]\(https:\/\/example\.org\/two\)\./);
});
