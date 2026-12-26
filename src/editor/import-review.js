// draft.inator: what the import review proposes besides captions (src/editor/caption-review.js has those). A Word or
// Google Docs file often draws a box as a bordered paragraph or a one-cell table (Randal's event manuscripts do); the
// import (src/editor/docx.js) brings its text in as ordinary paragraphs and names each such stretch in `boxes`. Here a
// person confirms each: Make the box wraps the stretch in {box …} … {box end} (src/editor/box.js), with the file's
// border, colour, and fill, and its bold first line as the title if they want; a one-cell table can go back to being a
// table; Leave as paragraphs changes nothing. Nothing is boxed without a click.
//
// Pure (no DOM): proposeBoxes(text, { seed, left }) finds each proposed stretch still in the editor's text, outside any
// box; boxFor(item, choice) says what it will become; applyBox(text, item, choice) makes the edit. importNotes(result)
// gathers what the review lists without proposing anything (comments the editor can't hold yet, styles it doesn't
// know, what wasn't carried over).
import { findBoxes, writeBoxOpen, BOX_END } from './box.js';

// A short, stable key for a stretch of text (FNV-1a), so a choice survives the review being drawn again.
function hash(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); }

/**
 * The proposed boxes still in the text, in order.
 * @param {string} text  The editor's text.
 * @param {{ seed?: Array<{ text, options, title, titleText, from }>, left?: Set<string> }} options  `seed`: the
 *   import's `boxes`; `left`: keys a person chose to leave as paragraphs.
 * @returns {Array<{ key, start, end, text, options, title, titleText, from }>}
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
    out.push({ key, start: at, end: at + s.text.length, text: s.text, options: { ...(s.options || {}) }, title: s.title || '', titleText: s.titleText || '', from: s.from || 'border' });
  }
  return out.sort((a, b) => a.start - b.start);
}

/**
 * What confirming writes, for a choice: { as: 'box' | 'table', title: boolean (use the bold first line as the title;
 * default yes when there is one) }. Returns { insert, opener }.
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
  const opener = writeBoxOpen(null, { ...item.options, ...(useTitle ? { title: item.title } : {}) });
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
 * What the review lists without proposing anything, from an import's result: the file's comments (when the editor
 * can't hold them as comment threads), paragraph styles it doesn't know, and what wasn't carried over.
 * @param {{ comments?: object[], styles?: object[], notes?: string[] }} result  docxToMarkdown's (or the paste's).
 * @param {{ commentsInText?: boolean }} [options]  true when the comments went into the text as threads.
 * @returns {{ comments: object[], styles: object[], lost: string[], empty: boolean }}
 */
export function importNotes(result = {}, { commentsInText = false } = {}) {
  const comments = commentsInText ? [] : (result.comments || []);
  const styles = result.styles || [], lost = result.notes || [];
  return { comments, styles, lost, empty: !comments.length && !styles.length && !lost.length };
}
