// Made-up Word files for the tests: a zip writer, WordprocessingML pieces, and real (tiny) PNGs. Nothing here comes
// from a real paper. `node test/docx-build.js out.docx` writes the BEST-like fixture, for trying Import a file by hand.
import zlib from 'node:zlib';
import fs from 'node:fs';

export function zip(files) {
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

// A one-colour PNG, w × h, that browsers draw.
const CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = b => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4), tc = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); len.writeUInt32BE(data.length); c.writeUInt32BE(crc(tc)); return Buffer.concat([len, tc, c]); };
export function png([r, g, b], w = 48, h = 32) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(w).fill([r, g, b]).flat())]);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}

export const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
export const run = (t, pr = '') => `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}<w:t xml:space="preserve">${t}</w:t></w:r>`;
export const p = (body, style = '') => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${body}</w:p>`;
export const drawing = (rid, alt = '') => `<w:r><w:drawing><wp:inline><wp:docPr id="1" name="Picture 1"${alt ? ` descr="${alt}"` : ''}/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill><a:blip r:embed="${rid}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
export const pageBreak = p('<w:r><w:br w:type="page"/></w:r>');

/** A .docx from a body and its pictures (rId1, rId2, … in order). */
export function docx(body, images = []) {
  const rels = images.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${i + 1}.png"/>`).join('');
  const files = {
    'word/document.xml': `<?xml version="1.0"?><w:document ${NS}><w:body>${body}</w:body></w:document>`,
    'word/_rels/document.xml.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`
  };
  images.forEach((bytes, i) => { files[`word/media/image${i + 1}.png`] = bytes; });
  return zip(files);
}

/**
 * A paper laid out as many are by hand (and as the paper that prompted this was): the text, a page break, then each
 * figure as a bold "Figure N" line, an italic short title, a paragraph holding only the picture, and an italic legend.
 * No Caption style, no SEQ field, no alt text.
 */
export function bestLike(n = 4) {
  const colours = [[200, 60, 40], [40, 120, 200], [60, 160, 80], [220, 180, 40], [120, 60, 160]];
  let body = p(run('Glorp counts rose in every zibber we visited, as Figure 1 shows.')) + p(run('The wibble rate held steady.')) + pageBreak;
  for (let i = 1; i <= n; i++) {
    body += p(run(`Figure ${i}`, '<w:b/>')) + p(run(`Snorkel plot ${i}`, '<w:i/>')) + p(drawing('rId' + i)) +
      p(run(`Legend for plot ${i}: each dot is one zibber, with wibbles shaded.`, '<w:i/>'));
  }
  return docx(body, colours.slice(0, n).map(c => png(c)));
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop()) && process.argv[2]) fs.writeFileSync(process.argv[2], bestLike());
