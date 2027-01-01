// draft.inator: what the import review proposes besides captions (src/editor/caption-review.js has those). A Word or
// Google Docs file often draws a box as a bordered paragraph or a one-cell table (Randal's event manuscripts do); the
// import (src/editor/docx.js) brings its text in as ordinary paragraphs and names each such stretch in `boxes`. Here a
// person confirms each: Make the box wraps the stretch in {box …} … {box end} (src/editor/box.js), with the file's
// border, color, and fill, and its bold first line as the title if they want; a one-cell table can go back to being a
// table; Leave as paragraphs changes nothing. Nothing is boxed without a click.
//
// A long document draws the same kind of box many times (Randal, 26 Dec 2026: "It is a little onerous to click Make a
// box a LOT of times … It would be great to get asked once"), so the review asks once per kind: proposals with the same
// look (where they came from, and the border's width, style, and color, and the fill) are one group, shown by its
// first example and a count, decided together (Make boxes, Keep tables, or Leave as paragraphs, in the file's look,
// a preset's, or a box style named for them), with "Choose one by one" for the exceptions.
//
// Pure (no DOM): proposeBoxes(text, { seed, left }) finds each proposed stretch still in the editor's text, outside any
// box; groupBoxes(items) gathers them by look; boxFor(item, choice) says what one will become; applyBox(text, item,
// choice) makes the edit, and applyBoxes(text, seed, keys, choice) makes it for a group, in one step. importNotes(result)
// gathers what the review lists without proposing anything (comments the editor can't hold, styles it doesn't know,
// what wasn't carried over).
import { findBoxes, writeBoxOpen, BOX_END } from './box.js';
import { paperSizeName } from './document.js';

const PRESET_NAME = /^[a-z][a-z0-9-]*$/;

// A short, stable key for a stretch of text (FNV-1a), so a choice survives the review being drawn again.
function hash(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); }

/**
 * The proposed boxes still in the text, in order.
 * @param {string} text  The editor's text.
 * @param {{ seed?: Array<{ text, options, title, titleText, from }>, left?: Set<string> }} options  `seed`: the
 *   import's `boxes`; `left`: keys a person chose to leave as paragraphs.
 * @returns {Array<{ key, start, end, text, options, title, titleText, from, width }>}
 */
export function proposeBoxes(text, { seed = [], left = new Set() } = {}) {
  const boxes = findBoxes(text).boxes, out = [], used = [];
  const inBox = (a, z) => boxes.some(b => a < b.end && z > b.start);
  const seen = {};
  for (const s of seed) {
    if (!s?.text) continue;
    const base = 'box:' + hash(s.text);
    seen[base] = (seen[base] || 0) + 1;
    const key = `${base}#${seen[base]}`;
    if (left.has(key)) continue;
    // Its own paragraphs: a blank line (or the start or end of the text) on each side.
    let at = -1, from = 0;
    while ((at = text.indexOf(s.text, from)) >= 0) {
      const z = at + s.text.length;
      const whole = (at === 0 || /\n\n$/.test(text.slice(Math.max(0, at - 2), at)) || /^\n?$/.test(text.slice(0, at)))
        && (z === text.length || /^\n(\n|$)/.test(text.slice(z, z + 2)));
      if (whole && !inBox(at, z) && !used.some(([a, b]) => at < b && z > a)) break;
      from = at + 1;
    }
    if (at < 0) continue;
    used.push([at, at + s.text.length]);
    out.push({ key, start: at, end: at + s.text.length, text: s.text, options: { ...(s.options || {}) }, title: s.title || '', titleText: s.titleText || '', from: s.from || 'border', width: s.width || '100%' });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** A proposal's look, as a key: two with the same key are decided together. */
export function boxSignature(item) {
  const o = item.options || {};
  return [item.from || 'border', o.border || 'thin', o.style || 'solid', o.color || '', o.fill || ''].join('|');
}

/** Its look in words: "thin solid border", "medium dotted border in #783f04, fill #fce5cd". */
export function describeLook(options = {}) {
  return `${options.border || 'thin'} ${options.style || 'solid'} border${options.color ? ` in ${options.color}` : ''}${options.fill ? `, fill ${options.fill}` : ''}`;
}

/**
 * The proposals gathered by look, in the order each look first comes: { key, signature, from, options, items, titled
 * (how many have a bold first line) }. A look with one proposal is a group of one.
 * @param {Array<object>} items  From proposeBoxes.
 */
export function groupBoxes(items = []) {
  const groups = new Map();
  for (const it of items) {
    const sig = boxSignature(it);
    if (!groups.has(sig)) groups.set(sig, { key: 'group:' + hash(sig), signature: sig, from: it.from || 'border', options: { ...(it.options || {}) }, items: [] });
    groups.get(sig).items.push(it);
  }
  return [...groups.values()].map(g => ({ ...g, titled: g.items.filter(x => x.title).length }));
}

/** A box style's name as a preset name can be: lower case, letters, digits, and hyphens ("Side note" → "side-note"). */
export function presetName(words) {
  return String(words || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+|-+$/g, '');
}

/**
 * A box style named in the review, as a site preset (window.DRAFT_BOXES's shape, docs/data-contract.md): the file's
 * look (border, style, color, fill) and the name as typed for its label. { label, border?, style?, color?, fill? }.
 * @param {object} options  The proposals' look (a group's `options`).
 * @param {string} words  The name as typed ("Side note").
 */
export function presetFrom(options = {}, words = '') {
  const out = { label: String(words || '').trim() || presetName(words) };
  for (const k of ['border', 'style', 'color', 'fill']) if (options[k]) out[k] = String(options[k]);
  return out;
}

/**
 * What confirming writes, for a choice: { as: 'box' | 'table', title: boolean (use the bold first line as the title;
 * default yes when there is one), preset: a preset's name, or a new box style's ('' for none), look: 'file' (the
 * file's border and fill, written out; the default with no preset or a new one) or 'preset' (the preset's own look:
 * nothing written but its name) }. Returns { insert, opener }.
 */
export function boxFor(item, choice = {}) {
  const as = choice.as || 'box';
  if (as === 'table') {
    const cell = item.text.replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|').trim();
    return { insert: `| ${cell || ' '} |\n| --- |`, opener: '' };
  }
  const useTitle = !!item.title && choice.title !== false;
  let inner = item.text;
  if (useTitle && item.titleText && inner.startsWith(item.titleText)) inner = inner.slice(item.titleText.length).replace(/^\n+/, '');
  const head = PRESET_NAME.test(choice.preset || '') ? choice.preset : '';
  const look = head && choice.look === 'preset' ? {} : item.options;
  const opener = writeBoxOpen(null, { ...(head ? { head } : {}), ...look, ...(useTitle ? { title: item.title } : {}) });
  return { insert: `${opener}\n${inner}\n${BOX_END}`, opener };
}

/**
 * The edit confirming makes, on the text the item was read from: { text, start, end, insert }.
 * @param {string} text
 * @param {object} item  From proposeBoxes(text).
 * @param {{ as?: 'box'|'table', title?: boolean }} [choice]
 */
export function applyBox(text, item, choice = {}) {
  if (text.slice(item.start, item.end) !== item.text) throw new Error('The text has changed since the review was drawn. Open it again.');
  const { insert } = boxFor(item, choice);
  return { text: text.slice(0, item.start) + insert + text.slice(item.end), start: item.start, end: item.end, insert };
}

/**
 * One choice for many proposals (a group), as one edit: each found again in the text as it stands after the last, so
 * the stretches stay right. Returns { text, done } (how many were made); proposals no longer in the text are skipped.
 * @param {string} text
 * @param {{ seed, left }} boxes  What proposeBoxes reads.
 * @param {string[]} keys  The proposals' keys.
 * @param {object} choice  As boxFor's; `as: 'leave'` changes nothing (the caller adds the keys to `left`).
 */
export function applyBoxes(text, boxes, keys, choice = {}) {
  let done = 0;
  if (choice.as === 'leave') return { text, done };
  for (const key of keys) {
    const it = proposeBoxes(text, boxes).find(x => x.key === key);
    if (!it) continue;
    const as = choice.as === 'table' && it.from !== 'table' ? 'box' : choice.as;
    text = applyBox(text, it, { ...choice, as }).text; done++;
  }
  return { text, done };
}

/**
 * What the review lists without proposing anything, from an import's result: the file's comments (when the editor
 * can't hold them as comment threads), paragraph styles it doesn't know, and what wasn't carried over.
 * @param {{ comments?: object[], styles?: object[], notes?: string[] }} result  docxToMarkdown's (or the paste's).
 * @param {{ commentsInText?: boolean }} [options]  true when the comments went into the text as threads.
 * @returns {{ comments: object[], styles: object[], lost: string[], empty: boolean }}
 */
export function importNotes(result = {}, { commentsInText = false } = {}) {
  const comments = commentsInText ? [] : (result.comments || []);
  const styles = result.styles || [], lost = result.notes || [];
  const page = result.page && typeof result.page === 'object' && Object.keys(result.page).length ? result.page : null;
  return { comments, styles, lost, page, empty: !comments.length && !styles.length && !lost.length && !page };
}

/**
 * The file's page setup (docx.js's `page`), in words, for the review's offer: "Letter paper; margins 1in all round; the
 * header on the first page too; the default header and footer cleared (the file's are in the text)".
 * @param {object} page  Document settings' `page` group, partial.
 * @returns {string}
 */
export function describePage(page = {}) {
  const out = [];
  const paper = page.size === 'custom' && page.width && page.height ? paperSizeName(page.width, page.height) : { letter: 'Letter', a4: 'A4', legal: 'Legal', a5: 'A5' }[page.size] || page.size;
  if (paper) out.push(`${paper} paper`);
  if (page.orientation) out.push(page.orientation);
  const m = page.margin;
  if (m) {
    const v = ['top', 'right', 'bottom', 'left'].map(k => m[k]);
    out.push(v.every(x => x === v[0]) ? `margins ${v[0]} all round` : `margins ${v.join(', ')} (top, right, bottom, left)`);
  }
  if (page.first_page) out.push({ same: 'the header and footer on the first page too', no_header: 'no header on the first page', blank: 'nothing in the first page\'s margins' }[page.first_page]);
  if (page.numbering?.start) out.push(`pages numbered from ${page.numbering.start}`);
  if (page.header || page.footer) out.push('the default header and footer cleared (the file\'s are in the text, as header and footer blocks)');
  return out.filter(Boolean).join('; ');
}
