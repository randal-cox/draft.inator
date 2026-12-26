// draft.inator: placement in HTML, the parts of laying out a page that work on what a Markdown renderer gave back
// (docs/document-settings.md, "Placement"). Pure: strings in, strings out; no window, no document, so the editor's
// preview, cms.inator's server, and a site's build can share it. Where each thing goes is decided by placeDocument in
// numbering.js; this only draws markers and moves footnotes, which a renderer collects at the end of its HTML.
//
// The footnote list is found as Python-Markdown and the editor's marked extension draw it (<div class="footnote">), and
// as markdown-it draws it (<section class="footnotes">); its items are the <li id="fn:…"> in it.

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slug = s => String(s).replace(/[^\w-]/g, '-');
// Each note's id as markdown-extras.js gives it: its slug, and -2, -3, … for a later note whose slug is taken, in order
// of first use (each footnote's `number`).
const noteIds = footnotes => {
  const ids = new Map(), taken = new Set();
  for (const f of [...footnotes].sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity))) {
    if (ids.has(f.label)) continue;
    const base = slug(f.label);
    let id = base;
    for (let k = 2; taken.has(id); k++) id = `${base}-${k}`;
    taken.add(id); ids.set(f.label, id);
  }
  return ids;
};

/** What a new page from the settings says, on screen (print breaks the page; the data contract's `.page-break`). */
export const NEW_PAGE_WORDS = 'New page (from the document settings)';

/** The marker for a new page the settings ask for (before References, Tables, …): the same rule `{break page}` uses. */
export function newPageHTML() {
  return `<div class="di-break di-break-page di-break-settings page-break" role="separator" aria-label="${NEW_PAGE_WORDS}"><span>${NEW_PAGE_WORDS}</span></div>`;
}

/**
 * Where a figure or table was, when it's drawn at the end: "[Figure 2 about here]", a link to it when it has a label.
 * @param {string} words  How it's named ("Figure 2"; "Figure" when it has no number).
 * @param {string|null} id  Its label, the id it's drawn with.
 */
export function placeholderHTML(words, id) {
  const said = `[${words} about here]`;
  return `<p class="di-placeholder">${id ? `<a href="#${esc(id)}">${esc(said)}</a>` : esc(said)}</p>`;
}

/** A small copy of a figure where it was, linked to the figure at the end. */
export function thumbnailHTML(words, id, src) {
  return `<p class="di-thumb-wrap"><a class="di-thumb" href="#${esc(id)}" aria-label="${esc(words)}, at the end"><img src="${esc(src)}" alt=""></a></p>`;
}

const BLOCK = /\n?<(div|section) class="footnotes?"[^>]*>/g;

/**
 * The renderer's list of footnotes: where it starts in the HTML (null when there's none) and its items by id.
 * @returns {{ at: number|null, block: string, items: Map<string, { html: string, number: number }> }}
 */
export function footnoteList(html) {
  let at = null;
  for (const m of html.matchAll(BLOCK)) at = m.index;
  if (at === null) return { at: null, block: '', items: new Map() };
  const block = html.slice(at);
  const items = new Map();
  let n = 0;
  for (const m of block.matchAll(/<li\b[^>]*\bid="fn:([^"]+)"[^>]*>[\s\S]*?<\/li>(?=\s*(?:<li\b[^>]*\bid="fn:|<\/ol>))/g)) items.set(m[1], { html: m[0], number: ++n });
  return { at, block, items };
}

/** What a section's notes say when they belong at the foot of each page (`page_foot`), on screen only (print hides it). */
export const PAGE_FOOT_WORDS = 'At the foot of each page in a typeset PDF; in a browser, here.';

// A group of notes, each keeping its number.
const group = (tag, cls, list, said = '') => `<${tag} class="footnote ${cls}"${tag === 'aside' ? ' aria-label="Notes"' : ''}>${said}<ol>${list.map(i => i.html.replace(/^<li\b/, `<li value="${i.number}"`)).join('')}</ol></${tag}>`;
const marker = name => new RegExp(`<p>${name}<\\/p>\\n?|${name}`, 'g');

/**
 * Put the renderer's footnotes where the settings say. Markers the renderer left as paragraphs say where:
 * `DRAFTFNSLOTX` (the notes' place at the end) and `DRAFTFNSEC<i>X` (the end of section i). Inline, each note goes
 * after the paragraph (list item, table cell, caption, or heading) that first refers to it. Numbers never change: each
 * moved note keeps its number (`<li value="3">`). With no footnotes, the markers are removed.
 * @param {string} html
 * @param {Array<{ label: string, section: number }>} footnotes  placeDocument's footnotes.
 * @param {{ mode: 'end'|'section'|'inline', newPage?: string, pageFoot?: boolean }} options  `newPage`: HTML put
 *   before the notes at the end. `pageFoot` (with mode 'section'): the notes belong at the foot of each page
 *   (`placement.footnotes: page_foot`), which browsers can't do; each section's group says so (`di-notes-page-foot`,
 *   with a `.di-notes-said` line that print hides).
 * @returns {string}
 */
export function placeFootnotesHTML(html, footnotes, { mode = 'end', newPage = '', pageFoot = false } = {}) {
  const list = footnoteList(html);
  const strip = h => h.replace(marker('DRAFTFNSLOTX'), '').replace(marker('DRAFTFNSEC\\d+X'), '');
  if (list.at === null) return strip(html);
  let body = html.slice(0, list.at);
  if (mode === 'end') {
    if (!/DRAFTFNSLOTX/.test(body)) return strip(html);
    return strip(body.replace(marker('DRAFTFNSLOTX'), () => newPage + list.block.replace(/^\n/, '') + '\n'));
  }
  const left = new Map(list.items), idOf = noteIds(footnotes);
  if (mode === 'section') {
    body = body.replace(marker('DRAFTFNSEC(\\d+)X'), (m, i) => {
      const mine = footnotes.filter(f => f.section === Number(i)).map(f => idOf.get(f.label)).filter(id => left.has(id));
      const items = mine.map(id => left.get(id)); mine.forEach(id => left.delete(id));
      return items.length ? (pageFoot ? group('div', 'di-notes-section di-notes-page-foot', items, `<p class="di-notes-said">${PAGE_FOOT_WORDS}</p>`) : group('div', 'di-notes-section', items)) + '\n' : '';
    });
  } else {
    body = strip(body);
    const at = new Map();
    for (const f of footnotes) {
      const id = idOf.get(f.label), item = left.get(id);
      if (!item) continue;
      const ref = body.indexOf(`id="fnref:${id}"`);
      if (ref < 0) continue;
      const end = /<\/(p|h[1-6]|blockquote)>|<\/(li|td|th|figcaption|dd)>/g;
      end.lastIndex = ref;
      const m = end.exec(body);
      if (!m) continue;
      const pos = m[1] ? m.index + m[0].length : m.index;
      if (!at.has(pos)) at.set(pos, []);
      at.get(pos).push(item); left.delete(id);
    }
    for (const pos of [...at.keys()].sort((a, b) => b - a)) body = body.slice(0, pos) + group('aside', 'di-notes-inline', at.get(pos)) + body.slice(pos);
  }
  body = strip(body);
  // Anything the plan didn't place stays in a list at the end, as the renderer drew it.
  if (left.size) body += '\n' + group('div', 'di-notes-rest', [...left.values()]) + '\n';
  return body;
}
