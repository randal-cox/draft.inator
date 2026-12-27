#!/usr/bin/env node
// Made-up Google Docs files (File → Download → Microsoft Word) for the tests and for trying Import a file by hand.
// The XML is written by hand to look like Google's export: its style ids (Title, Subtitle, Heading1…, a lower-case
// "normal"), w:rsid… attributes of 00000000 and <w:rtl w:val="0"/> on every run, toggles written as w:val="1", links
// coloured and underlined by hand (no Hyperlink style), a list per w:num with its own w:abstractNum, footnotes with
// separator ids -1 and 0, pictures named image1.png with an always-present (uncropped) a:srcRect, and comments with
// their replies linked in commentsExtended. Nothing here comes from a real document: the adventure is invented.
//
// A second, fieldGuide(), has the shapes a real, long Google Doc showed when Randal tried one (26 Dec 2026), with
// invented words: a short one-column opening, Google's table of contents (a content control holding a TOC field and a
// link to each heading), then the rest in two columns (the body's own section properties), many boxes in a few looks
// (one-cell tables, dotted bordered paragraphs with a fill, plain bordered ones), small floating icons with text
// wrapped round them, a cropped picture, a picture framed by a one-cell table, underlining, a link to a heading and
// one to a bookmark, column breaks, and a comment inside a box.
//
//   node tools/gdocs-fixture.js            writes test/fixtures/gdocs-adventure.docx and gdocs-field-guide.docx
//   node tools/gdocs-fixture.js out.docx   writes the adventure somewhere else
//
// docs/import-google-docs.md lists the quirks this imitates and how draft reads each.
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// ---------- A zip (deflated entries, no timestamps, so the same input gives the same bytes) ----------
export function zip(files) {
  const parts = [], central = []; let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content), comp = zlib.deflateRawSync(data, { level: 9 }), nm = Buffer.from(name);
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

// A one-colour PNG, w × h, that browsers draw.
const CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = b => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4), tc = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); len.writeUInt32BE(data.length); c.writeUInt32BE(crc(tc)); return Buffer.concat([len, tc, c]); };
export function png([r, g, b], w = 64, h = 40) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(w).fill([r, g, b]).flat())]);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}

// ---------- WordprocessingML, Google's way ----------
const NS = 'xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" ' +
  'xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
  'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:v="urn:schemas-microsoft-com:vml" ' +
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:w10="urn:schemas-microsoft-com:office:word" ' +
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" ' +
  'xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" mc:Ignorable="w14 w15 wp14"';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const RSID = 'w:rsidDel="00000000" w:rsidR="00000000" w:rsidRPr="00000000"';

/** A run: text with Google's run properties (b, i, u, strike, sup, sub, color, size in half-points). */
export function r(text, o = {}) {
  const pr = [o.b && '<w:b w:val="1"/>', o.i && '<w:i w:val="1"/>', o.strike && '<w:strike w:val="1"/>', o.color && `<w:color w:val="${o.color}"/>`,
    o.size && `<w:sz w:val="${o.size}"/><w:szCs w:val="${o.size}"/>`, o.u && '<w:u w:val="single"/>', o.sup && '<w:vertAlign w:val="superscript"/>',
    o.sub && '<w:vertAlign w:val="subscript"/>', '<w:rtl w:val="0"/>'].filter(Boolean).join('');
  return `<w:r ${RSID}><w:rPr>${pr}</w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
}
/** A paragraph: runs, with a style (Google's ids: Title, Subtitle, Heading1…), list numbering, borders, shading. */
export function p(runs, o = {}) {
  const pr = [o.style && `<w:pStyle w:val="${o.style}"/>`, o.num && `<w:numPr><w:ilvl w:val="${o.num[1] || 0}"/><w:numId w:val="${o.num[0]}"/></w:numPr>`,
    o.keep !== false && '<w:keepNext w:val="0"/><w:keepLines w:val="0"/>', o.border && border('pBdr', o.border), o.shd && `<w:shd w:fill="${o.shd}" w:val="clear"/>`,
    o.tabs && `<w:tabs>${o.tabs.map(([val, pos]) => `<w:tab w:val="${val}" w:pos="${pos}"/>`).join('')}</w:tabs>`,
    '<w:spacing w:after="0" w:before="0" w:line="276" w:lineRule="auto"/>', o.ind && `<w:ind w:left="${o.ind[0]}" w:right="${o.ind[1]}"/>`, o.jc && `<w:jc w:val="${o.jc}"/>`, o.sect, '<w:rPr/>'].filter(Boolean).join('');
  return `<w:p ${RSID.replace('w:rsidRPr', 'w:rsidRDefault')}><w:pPr>${pr}</w:pPr>${o.bookmark ? `<w:bookmarkStart w:colFirst="0" w:colLast="0" w:name="${o.bookmark}" w:id="0"/><w:bookmarkEnd w:id="0"/>` : ''}${Array.isArray(runs) ? runs.join('') : runs}</w:p>`;
}
const border = (tag, { sz = 8, color = '000000', val = 'single', sides = ['top', 'left', 'bottom', 'right'] } = {}) =>
  `<w:${tag}>${sides.map(s => `<w:${s} w:color="${color}" w:space="5" w:sz="${sz}" w:val="${val}"/>`).join('')}</w:${tag}>`;
/** A link, as Google writes one: a relationship to the address, its runs blue and underlined by hand. */
export const link = (rid, text) => `<w:hyperlink r:id="${rid}">${r(text, { color: '1155cc', u: true })}</w:hyperlink>`;
/** A picture: Google's inline drawing, docPr named after the file, its alt text in descr (and title). */
// (Sizes in EMU, 914400 to the inch; a crop in thousandths of a percent off each side, as a:srcRect has it.)
const graphic = (rid, n, cx, cy, crop) => `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="image${n}.png"/><pic:cNvPicPr preferRelativeResize="0"/></pic:nvPicPr>` +
  `<pic:blipFill><a:blip r:embed="${rid}"/><a:srcRect b="${crop.b || 0}" l="${crop.l || 0}" r="${crop.r || 0}" t="${crop.t || 0}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
  `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"/><a:ln/></pic:spPr></pic:pic></a:graphicData></a:graphic>`;
const docPr = (n, descr, title) => `<wp:docPr id="${n}" name="image${n}.png"${descr ? ` descr="${esc(descr)}"` : ''}${title ? ` title="${esc(title)}"` : ''}/>`;
export const image = (rid, n, { descr = '', title = '', cx = 2743200, cy = 1714500, crop = {} } = {}) => `<w:r ${RSID}><w:drawing><wp:inline distB="114300" distT="114300" distL="114300" distR="114300">` +
  `<wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent b="0" l="0" r="0" t="0"/>${docPr(n, descr, title)}` + graphic(rid, n, cx, cy, crop) + '</wp:inline></w:drawing></w:r>';
/** A floating picture, as Google writes one: wp:anchor, placed from the column's edge, text wrapped square round it. */
export const floating = (rid, n, { descr = '', cx = 457200, cy = 457200, offset = 0, wrap = 'wrapSquare' } = {}) => `<w:r ${RSID}><w:drawing>` +
  `<wp:anchor allowOverlap="1" behindDoc="0" distB="114300" distT="114300" distL="114300" distR="114300" hidden="0" layoutInCell="1" locked="0" relativeHeight="0" simplePos="0">` +
  `<wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:posOffset>${offset}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV>` +
  `<wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent b="0" l="0" r="0" t="0"/><wp:${wrap} wrapText="bothSides"/>${docPr(n, descr)}` + graphic(rid, n, cx, cy, {}) + '</wp:anchor></w:drawing></w:r>';
export const footnoteRef = id => `<w:r ${RSID}><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:customMarkFollows="0" w:id="${id}"/></w:r>`;
export const pageBreak = `<w:r ${RSID}><w:br w:type="page"/></w:r>`;
export const columnBreak = `<w:r ${RSID}><w:br w:type="column"/></w:r>`;
/** A link to a bookmark in the same document, as Google writes one (w:hyperlink w:anchor, underlined and blue by hand). */
export const anchorLink = (name, text) => `<w:hyperlink w:anchor="${name}">${r(text, { color: '1155cc', u: true })}</w:hyperlink>`;
/**
 * Google's table of contents: a content control (docPartGallery "Table of Contents") holding a TOC field that runs
 * over its paragraphs, each a link to its heading's bookmark with the page number after a tab.
 * @param {Array<[string, string, number]>} entries  [bookmark, text, page]
 */
export function tocBlock(entries) {
  const fld = t => `<w:r ${RSID}><w:fldChar w:fldCharType="${t}"/></w:r>`;
  const paras = entries.map(([name, text, page], i) => `<w:p ${RSID.replace('w:rsidRPr', 'w:rsidRDefault')}><w:pPr><w:tabs><w:tab w:val="right" w:leader="none" w:pos="9360"/></w:tabs><w:spacing w:after="80" w:before="80" w:lineRule="auto"/></w:pPr>` +
    (i === 0 ? fld('begin') + `<w:r ${RSID}><w:instrText xml:space="preserve"> TOC \\h \\u \\z \\t "Heading 1,1,Heading 2,2,"</w:instrText></w:r>` + fld('separate') : '') +
    `<w:hyperlink w:anchor="${name}">${r(text, { u: false })}<w:r ${RSID}><w:tab/></w:r>${r(String(page))}</w:hyperlink>` + (i === entries.length - 1 ? fld('end') : '') + '</w:p>');
  return `<w:sdt><w:sdtPr><w:id w:val="1"/><w:docPartObj><w:docPartGallery w:val="Table of Contents"/><w:docPartUnique w:val="1"/></w:docPartObj></w:sdtPr><w:sdtContent>${paras.join('')}</w:sdtContent></w:sdt>`;
}
/** A section's end (Google puts it in the pPr of the section's last paragraph): how it starts, and its columns. */
// `refs`: its header and footer references ([kind, type, rId], as ['header', 'default', 'rId40']); `titlePg`: a first
// page of its own; `size`: [w, h] in twips (Letter by default).
export const sect = ({ type = 'nextPage', cols = 1, explicit = false, refs = [], titlePg = false, size = [12240, 15840] } = {}) => `<w:sectPr>${refs.map(([kind, t, id]) => `<w:${kind}Reference r:id="${id}" w:type="${t}"/>`).join('')}${type ? `<w:type w:val="${type}"/>` : ''}<w:pgSz w:h="${size[1]}" w:w="${size[0]}" w:orient="portrait"/>` +
  `<w:pgMar w:bottom="1440" w:top="1440" w:left="1440" w:right="1440" w:header="720" w:footer="720"/><w:pgNumType w:start="1"/>` +
  (explicit && cols > 1 ? `<w:cols w:equalWidth="0" w:num="${cols}">${Array.from({ length: cols }, (_, i) => `<w:col w:space="${i < cols - 1 ? 720 : 0}" w:w="${(9360 - 720 * (cols - 1)) / cols}"/>`).join('')}</w:cols>`
    : `<w:cols w:equalWidth="${cols > 1 ? 1 : 0}" w:num="${cols}"${cols > 1 ? ' w:space="720"' : ''}>${cols > 1 ? '' : '<w:col w:space="720" w:w="9360"/>'}</w:cols>`) + (titlePg ? '<w:titlePg w:val="1"/>' : '') + '</w:sectPr>';
/** A PAGE (or NUMPAGES) field, as Google writes it in a header: the field's code, and the number it last drew. */
export const field = (code, shown = '1') => `<w:r ${RSID}><w:fldChar w:fldCharType="begin"/></w:r><w:r ${RSID}><w:instrText xml:space="preserve"> ${code} </w:instrText></w:r>` +
  `<w:r ${RSID}><w:fldChar w:fldCharType="separate"/></w:r>${r(shown)}<w:r ${RSID}><w:fldChar w:fldCharType="end"/></w:r>`;
export const tab = `<w:r ${RSID}><w:tab/></w:r>`;
export const commentStart = id => `<w:commentRangeStart w:id="${id}"/>`;
export const commentEnd = id => `<w:commentRangeEnd w:id="${id}"/><w:r ${RSID}><w:rPr><w:rStyle w:val="CommentReference"/></w:rPr><w:commentReference w:id="${id}"/></w:r>`;
export const ins = (id, who, when, runs) => `<w:ins w:author="${esc(who)}" w:id="${id}" w:date="${when}">${runs}</w:ins>`;
export const del = (id, who, when, text) => `<w:del w:author="${esc(who)}" w:id="${id}" w:date="${when}"><w:r ${RSID}><w:rPr><w:rtl w:val="0"/></w:rPr><w:delText xml:space="preserve">${esc(text)}</w:delText></w:r></w:del>`;

/** A table: rows of cells; a cell is text, or { text, span, vmerge: 'restart'|'continue', paras, borders, shd }. */
export function table(rows, { borders = null, cols, tblW = '' } = {}) {
  const width = cols || Math.max(...rows.map(row => row.reduce((n, c) => n + ((typeof c === 'object' && c.span) || 1), 0)));
  const cell = c => {
    const o = typeof c === 'object' ? c : { text: c };
    const pr = [`<w:tcW w:w="${Math.round(9360 / width) * (o.span || 1)}.0" w:type="dxa"/>`, o.span > 1 && `<w:gridSpan w:val="${o.span}"/>`,
      o.vmerge && `<w:vMerge w:val="${o.vmerge}"/>`, o.borders && border('tcBorders', o.borders), `<w:shd w:fill="${o.shd || 'auto'}" w:val="clear"/>`,
      '<w:tcMar><w:top w:w="100.0" w:type="dxa"/><w:left w:w="100.0" w:type="dxa"/><w:bottom w:w="100.0" w:type="dxa"/><w:right w:w="100.0" w:type="dxa"/></w:tcMar><w:vAlign w:val="top"/>'].filter(Boolean).join('');
    return `<w:tc><w:tcPr>${pr}</w:tcPr>${o.paras ? o.paras.join('') : p(r(o.text || ''), { keep: false })}</w:tc>`;
  };
  return `<w:tbl><w:tblPr><w:tblStyle w:val="Table${width}"/><w:tblW w:w="${tblW || '9360.0'}" w:type="dxa"/><w:jc w:val="left"/>${borders ? border('tblBorders', borders) : ''}` +
    `<w:tblLayout w:type="fixed"/><w:tblLook w:val="0600"/></w:tblPr><w:tblGrid>${Array(width).fill(`<w:gridCol w:w="${Math.round(9360 / width)}"/>`).join('')}</w:tblGrid>` +
    rows.map(row => `<w:tr><w:trPr><w:cantSplit w:val="0"/><w:tblHeader w:val="0"/></w:trPr>${row.map(cell).join('')}</w:tr>`).join('') + '</w:tbl>';
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:cs="Arial" w:eastAsia="Arial" w:hAnsi="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
  `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="normal"/><w:qFormat w:val="1"/></w:style>` +
  [1, 2, 3, 4, 5, 6].map(n => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext w:val="1"/><w:keepLines w:val="1"/><w:spacing w:after="${[120, 120, 80, 80, 80, 80][n - 1]}" w:before="${[400, 360, 320, 280, 240, 240][n - 1]}" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="${[40, 32, 28, 24, 22, 22][n - 1]}"/></w:rPr></w:style>`).join('') +
  `<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext w:val="1"/><w:keepLines w:val="1"/><w:spacing w:after="60" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="52"/></w:rPr></w:style>` +
  `<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext w:val="1"/><w:keepLines w:val="1"/><w:spacing w:after="320" w:lineRule="auto"/></w:pPr><w:rPr><w:color w:val="666666"/><w:sz w:val="30"/></w:rPr></w:style>` +
  `<w:style w:type="paragraph" w:customStyle="1" w:styleId="StatBlock"><w:name w:val="Stat Block"/><w:basedOn w:val="Normal"/><w:rPr><w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/></w:rPr></w:style>` +
  `<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0.0" w:type="dxa"/><w:tblCellMar><w:top w:w="0.0" w:type="dxa"/><w:left w:w="108.0" w:type="dxa"/><w:bottom w:w="0.0" w:type="dxa"/><w:right w:w="108.0" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>` +
  `</w:styles>`;

/** numbering.xml: lists = [[fmt for level 0, level 1, …], …]; list k is numId k + 1 with its own abstractNum. */
export function numbering(lists) {
  const glyphs = ['●', '○', '■'];
  const lvl = (fmt, i) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${fmt === 'bullet' ? glyphs[i % 3] : `%${i + 1}.`}"/><w:lvlJc w:val="left"/>` +
    `<w:pPr><w:ind w:hanging="360" w:left="${720 * (i + 1)}"/></w:pPr>${fmt === 'bullet' ? '<w:rPr><w:u w:val="none"/></w:rPr>' : ''}</w:lvl>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering ${NS}>` +
    lists.map((levels, k) => `<w:abstractNum w:abstractNumId="${k + 1}">${levels.map(lvl).join('')}</w:abstractNum>`).join('') +
    lists.map((_, k) => `<w:num w:numId="${k + 1}"><w:abstractNumId w:val="${k + 1}"/></w:num>`).join('') + '</w:numbering>';
}

/**
 * A Google-style .docx.
 * @param {{ body: string, footnotes?: string[], comments?: Array<{ id, author, date, text, paraId, parent?, done? }>,
 *   images?: Buffer[], links?: string[], lists?: string[][] }} parts  `images[k]` is rId{k + 10} (image{k + 1}.png),
 *   `links[k]` rId{k + 30}; footnote k is w:id k + 1.
 */
// `headers`: header and footer parts, { id: 'rId40', kind: 'header' | 'footer', xml } (xml: its paragraphs or table).
export function gdocx({ body, footnotes = [], comments = [], images = [], links = [], lists = [], last = sect(), headers = [] }) {
  const rel = (id, type, target, ext) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${esc(target)}"${ext ? ' TargetMode="External"' : ''}/>`;
  const rels = [rel('rId1', 'theme', 'theme/theme1.xml'), rel('rId2', 'settings', 'settings.xml'), rel('rId3', 'fontTable', 'fontTable.xml'),
    rel('rId4', 'numbering', 'numbering.xml'), rel('rId5', 'styles', 'styles.xml'), footnotes.length && rel('rId6', 'footnotes', 'footnotes.xml'),
    comments.length && rel('rId7', 'comments', 'comments.xml'), comments.length && rel('rId8', 'commentsExtended', 'commentsExtended.xml'),
    ...images.map((_, k) => rel(`rId${k + 10}`, 'image', `media/image${k + 1}.png`)), ...links.map((u, k) => rel(`rId${k + 30}`, 'hyperlink', u, true)),
    ...headers.map((h, k) => rel(h.id, h.kind, `${h.kind}${k + 1}.xml`))].filter(Boolean);
  const files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default ContentType="image/png" Extension="png"/><Default ContentType="application/xml" Extension="xml"/><Default ContentType="application/vnd.openxmlformats-package.relationships+xml" Extension="rels"/><Override ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml" PartName="/word/document.xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}${last}</w:body></w:document>`,
    'word/_rels/document.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`,
    'word/styles.xml': STYLES,
    'word/numbering.xml': numbering(lists),
    'word/settings.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings ${NS}><w:displayBackgroundShape w:val="1"/><w:defaultTabStop w:val="720"/><w:compat><w:compatSetting w:val="15" w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word"/></w:compat></w:settings>`,
    'word/fontTable.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:fonts ${NS}><w:font w:name="Arial"><w:altName w:val="Arial"/></w:font></w:fonts>`,
    'word/theme/theme1.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Office Theme"/>'
  };
  if (footnotes.length) {
    files['word/footnotes.xml'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:footnotes ${NS}>` +
      `<w:footnote w:type="separator" w:id="-1"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:separator/></w:r></w:p></w:footnote>` +
      `<w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>` +
      footnotes.map((t, k) => `<w:footnote w:id="${k + 1}"><w:p><w:pPr><w:spacing w:after="0" w:before="0" w:line="240" w:lineRule="auto"/><w:rPr><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr></w:pPr>` +
        `<w:r ${RSID}><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteRef/></w:r><w:r ${RSID}><w:rPr><w:sz w:val="20"/><w:szCs w:val="20"/><w:rtl w:val="0"/></w:rPr><w:t xml:space="preserve"> ${esc(t)}</w:t></w:r></w:p></w:footnote>`).join('') + '</w:footnotes>';
  }
  if (comments.length) {
    files['word/comments.xml'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:comments ${NS}>` + comments.map(c =>
      `<w:comment w:author="${esc(c.author)}" w:id="${c.id}" w:date="${c.date}" w:initials="${esc(c.author.split(/\s+/).map(w => w[0]).join(''))}">` +
      `<w:p w14:paraId="${c.paraId}" w14:textId="77777777"><w:pPr><w:pStyle w:val="CommentText"/></w:pPr><w:r><w:rPr><w:rStyle w:val="CommentReference"/></w:rPr><w:annotationRef/></w:r>${r(c.text)}</w:p></w:comment>`).join('') + '</w:comments>';
    files['word/commentsExtended.xml'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w15:commentsEx ${NS}>` + comments.map(c =>
      `<w15:commentEx w15:paraId="${c.paraId}"${c.parent ? ` w15:paraIdParent="${c.parent}"` : ''} w15:done="${c.done ? 1 : 0}"/>`).join('') + '</w15:commentsEx>';
  }
  images.forEach((bytes, k) => { files[`word/media/image${k + 1}.png`] = bytes; });
  headers.forEach((h, k) => { files[`word/${h.kind}${k + 1}.xml`] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:${h.kind === 'header' ? 'hdr' : 'ftr'} ${NS}>${h.xml}</w:${h.kind === 'header' ? 'hdr' : 'ftr'}>`; });
  return zip(files);
}

/**
 * The adventure: one invented short module that uses everything Google Docs' export can hold and draft reads (title
 * and subtitle, headings 1–3, nested, restarted, and numbered lists, footnotes, a table with merged cells, pictures with
 * and without alt text, a page break, a two-column section, a horizontal line, links and emphasis, comments with a
 * reply and a resolved one, suggestions, a bordered paragraph and a one-cell table used as boxes, and a style the
 * editor doesn't know).
 */
export function adventure() {
  const A = 'Ada Quill', B = 'Bo Rivet', T1 = '2026-12-01T10:00:00Z', T2 = '2026-12-01T11:30:00Z', T3 = '2026-12-02T09:15:00Z';
  const body = [
    p(r('The Beetle Crossing'), { style: 'Title', bookmark: '_gjdgxs' }),
    p(r('An adventure for three to five players'), { style: 'Subtitle' }),
    p(r('Introduction'), { style: 'Heading1', bookmark: 'h.30j0zll' }),
    p([r('The players reach the '), commentStart(0), r('copper bridge'), commentEnd(0), r(' at dusk. Read the '), r('warning', { b: true }), r(' aloud, '),
      r('slowly', { i: true }), r(', and remember the toll is '), r('two', { strike: true }), r(' three coins.'), footnoteRef(1)]),
    p([r('Water boils at 100 °C; the brine is H'), r('2', { sub: true }), r('O and salt, and the 1'), r('st', { sup: true }), r(' night is the worst. See the '),
      link('rId30', 'beetle bestiary'), r(' for the swarm.')]),
    p([r('The keeper '), del(5, B, T3, 'shouts'), ins(6, B, T3, r('whispers')), r(' the password'), ins(7, B, T3, r(' twice')), r('.')]),
    p(r('Read aloud'), { style: 'Heading2' }),
    p(r('Before you start', { b: true }), { border: { sz: 12, color: '783f04' }, shd: 'fce5cd' }),
    p(r('The bell tolls beneath the black water. Something answers.'), { border: { sz: 12, color: '783f04' }, shd: 'fce5cd' }),
    p(r('Supplies'), { style: 'Heading2' }),
    p(r('Rope'), { num: [1, 0] }), p(r('Lantern'), { num: [1, 0] }), p(r('Oil, two flasks'), { num: [1, 1] }), p(r('Chalk'), { num: [1, 0] }),
    p(r('Getting across:')),
    p(r('Pay the toll'), { num: [2, 0] }), p(r('Cross in single file'), { num: [2, 0] }), p(r('Count to ten'), { num: [2, 1] }),
    p(r('If the bridge shakes, start again:')),
    p(r('Wait for the swarm'), { num: [3, 0] }), p(r('Cross again'), { num: [3, 0] }),
    p(r('The swarm'), { style: 'Heading2' }),
    table([[{ text: 'Creature', shd: 'd9d9d9' }, { text: 'Count', shd: 'd9d9d9' }, { text: 'Notes', shd: 'd9d9d9' }],
      ['Copper beetle', '12', { text: 'Bites; flees from light', vmerge: 'restart' }],
      ['Glass beetle', '3', { text: '', vmerge: 'continue' }],
      [{ text: 'Queen (one only)', span: 2 }, 'Never leaves the nest']], { borders: { sz: 8 } }),
    p(image('rId10', 1, { descr: 'A copper beetle on a bridge plank, drawn in ink' })),
    p(r('The copper beetle, life size.', { i: true })),
    table([[{ paras: [p(r('Swarm rules', { b: true }), { keep: false }), p(r('A swarm moves once per round. Light drives it back one square.'), { keep: false })],
      borders: { sz: 16, color: '38761d' }, shd: 'd9ead3' }]]),
    p(r('STR 8  DEX 14  CON 10'), { style: 'StatBlock' }),
    p('', { border: { sides: ['bottom'], sz: 6, color: 'auto' } }),
    p([pageBreak, r('The far bank', {})], { style: 'Heading1' }),
    p([r('Across the river the path splits. '), commentStart(2), r('The left path climbs'), commentEnd(2), r(' to the hive.')], { sect: sect({ type: 'nextPage', cols: 1 }) }),
    p(r('Two columns follow: the hive map and its key.')),
    p(r('Room one holds the eggs.'), { sect: sect({ type: 'nextPage', cols: 1 }) }),
    p(r('Room two holds the queen.')),
    p(image('rId11', 2)),
    p(r('Room three is empty, except for one shoe.'), { sect: sect({ type: 'continuous', cols: 2 }) }),
    p(r('The end.'))
  ].join('');
  return gdocx({
    body,
    footnotes: ['Three coins in the 2nd printing.'],
    comments: [
      { id: 0, author: A, date: T1, text: 'Is it copper or bronze?', paraId: '1A2B3C4D' },
      { id: 1, author: B, date: T2, text: 'Copper: the map says so.', paraId: '1A2B3C4E', parent: '1A2B3C4D' },
      { id: 2, author: A, date: T3, text: 'Mark the left path on the map.', paraId: '1A2B3C4F', done: true }
    ],
    images: [png([180, 110, 40]), png([90, 140, 60])],
    links: ['https://example.org/beetles (bestiary)'],
    lists: [['bullet', 'bullet'], ['decimal', 'lowerLetter'], ['decimal']]
  });
}

/**
 * The field guide: an invented booklet with the structure of a long Google Doc (see the top of this file). Its words
 * are made up; only its shapes and counts echo what a real export showed.
 */
export function fieldGuide() {
  const A = 'Ada Quill', B = 'Bo Rivet', T1 = '2026-12-10T09:00:00Z', T2 = '2026-12-10T10:00:00Z', T3 = '2026-12-11T08:30:00Z';
  const dotted = { border: { sz: 4, val: 'dotted' }, shd: 'efefef' }, plain = { border: { sz: 4 } };
  const tableBox = paras => table([[{ paras: paras.map(t => p(t, { keep: false })) }]], { borders: { sz: 8 } });
  const icon = (rid, n, side, words) => p([floating(rid, n, { offset: side === 'left' ? 0 : 2286000 }), r(words)]);
  const body = [
    // A one-column opening: the title, a line, and a short welcome; its section ends here (no columns).
    p(r('A Field Guide to Garden Moths'), { style: 'Title' }),
    p(r('For the night walk, second edition'), { style: 'Subtitle' }),
    p(r('Walk slowly, carry a red torch, and write down what you see.'), { sect: sect({ type: '', cols: 1 }) }),
    // Google's table of contents, linking to each heading.
    tocBlock([['h.moth1', 'Before you go', 1], ['h.moth2', 'Night flyers', 2], ['h.moth3', 'Day resters', 3], ['h.moth4', 'Keeping a record', 4]]),
    // Everything after it is in two columns (the body's own section properties, at the very end).
    p(r('Before you go'), { style: 'Heading1', bookmark: 'h.moth1' }),
    icon('rId11', 2, 'left', 'Bring a notebook. Moths come to a pale sheet and a lamp within the hour.'),
    p([r('Never use a '), r('white', { u: true }), r(' torch: it blinds them. See '), anchorLink('h.moth2', 'Night flyers'), r(' for what to look for, and the '), anchorLink('kix.sheet', 'sheet diagram'), r('.')]),
    tableBox([[r('Pack a spare battery.')], [r('Tell someone where you are.')]]),
    p(r('Ask permission', { b: true }), dotted), p(r('Gardens are private: always ask first.'), dotted),
    p(r('Night flyers'), { style: 'Heading1', bookmark: 'h.moth2' }),
    icon('rId12', 3, 'right', 'The large yellow underwing flashes orange when it lifts off.'),
    tableBox([[commentStart(0), r('Count each moth once.'), commentEnd(0)]]),
    p(r('Wings folded flat over the back mean it is resting, not dead.'), dotted),
    p(r('A moth on the sheet at dawn is a gift: photograph it, then let it go.'), plain),
    p(image('rId13', 4, { cx: 1828800, cy: 1371600, crop: { l: 12000, r: 8000 } })),
    p([columnBreak, r('Day resters')], { style: 'Heading1', bookmark: 'h.moth3' }),
    tableBox([[r('Look under leaves and on fence posts.')]]),
    p(r('Do not touch the wings: the scales rub off.'), dotted),
    table([[{ paras: [p(image('rId14', 5, { cx: 914400, cy: 914400 }), { keep: false })], borders: { sz: 8, val: 'dashed' }, shd: 'efefef' }]]),
    p(r('Some rest with their wings open, like a butterfly.'), plain),
    p(r('Keeping a record'), { style: 'Heading1', bookmark: 'h.moth4' }),
    tableBox([[r('Write the date, the time, and the weather.')]]),
    p([commentStart(1), r('Send your list to the county recorder.'), commentEnd(1)])
  ].join('');
  return gdocx({
    body, last: sect({ cols: 2, explicit: true }),
    comments: [
      { id: 0, author: A, date: T1, text: 'Once per night, or once per sheet?', paraId: '2A000001' },
      { id: 2, author: B, date: T2, text: 'Per night.', paraId: '2A000002', parent: '2A000001' },
      { id: 1, author: B, date: T3, text: 'Add the recorder’s address.', paraId: '2A000003', done: true }
    ],
    images: [png([200, 180, 120]), png([120, 100, 60], 32, 32), png([160, 120, 40], 32, 32), png([90, 110, 140], 80, 60), png([140, 140, 140], 40, 40)]
  });
}

const here = path.dirname(fileURLToPath(import.meta.url));
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv[2] || path.join(here, '..', 'test', 'fixtures', 'gdocs-adventure.docx');
  fs.writeFileSync(out, adventure());
  console.log('wrote ' + out);
  if (!process.argv[2]) { const guide = path.join(here, '..', 'test', 'fixtures', 'gdocs-field-guide.docx'); fs.writeFileSync(guide, fieldGuide()); console.log('wrote ' + guide); }
}
