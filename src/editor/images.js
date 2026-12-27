// draft.inator: the host's images (the `images` option), pure, with no window or document. What the editor, a
// server's renderArticle, and the tests share: the option read, a host import's answer checked, a figure's image
// found through the host (a retained reference such as `asset:abc` included), and the figure sources in a text that
// a Save shouldn't carry (an import still under way, one that failed, an upload only in this browser, or a reference
// the host doesn't know). docs/api.md, "images.js"; docs/data-contract.md, "Host images".
import { codeFinder } from './code.js';
import { parseFigure } from './js-figures.js';

const isFn = f => typeof f === 'function';
const IMAGE_ADDRESS = /^(https?:|data:image\/|blob:)/i;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/** A path or id a figure tag can hold bare, and every other place reads the same way: no spaces, quotes, braces,
 *  pipes, or backslashes, and not a `js:` source. */
export const IMAGE_PATH = /^(?!js:)[^\s"'{}|\\]+$/;

/**
 * What the `images` option means: `{ items, import, resolve }`. An array is the list of images a figure can choose
 * (`{ label, path, url? }`, as before); an object may add `import(file)` (the host keeps an upload and answers with
 * the image to write) and `resolve(src)` (the address of an image the host retains, `asset:abc`, or null).
 * @param {Array<object> | { items?: Array<object>, import?: Function, resolve?: Function } | undefined} option
 * @returns {{ items: Array<{ label: string, path: string, url?: string }>, import: Function | null, resolve: Function | null, problems: string[] }}
 */
export function resolveImages(option) {
  const problems = [];
  const o = Array.isArray(option) ? { items: option } : option && typeof option === 'object' ? option : {};
  if (option != null && !Array.isArray(option) && typeof option !== 'object') problems.push('images: expected a list of images, or { items, import, resolve }.');
  const items = [];
  for (const it of Array.isArray(o.items) ? o.items : []) {
    if (it && typeof it.path === 'string' && it.path) items.push({ label: typeof it.label === 'string' && it.label ? it.label : it.path, path: it.path, ...(typeof it.url === 'string' && it.url ? { url: it.url } : {}) });
    else problems.push('images: an item without a path was left out.');
  }
  if (o.import != null && !isFn(o.import)) problems.push('images.import: expected a function.');
  if (o.resolve != null && !isFn(o.resolve)) problems.push('images.resolve: expected a function.');
  return { items, import: isFn(o.import) ? o.import : null, resolve: isFn(o.resolve) ? o.resolve : null, problems };
}

/** Whether an address may go in an `<img>`: http(s), `data:image/…`, `blob:`, or a path (no scheme of its own). */
export function isImageAddress(url) {
  const s = String(url ?? '').trim();
  return !!s && (IMAGE_ADDRESS.test(s) || !SCHEME.test(s));
}

/**
 * A host import's answer, checked: `{ label, path, url? }`. Throws an Error that says what is wrong (the Figure
 * dialog shows it and writes nothing).
 * @param {unknown} answer  What `images.import(file)` resolved to.
 * @param {{ name?: string }} [file]  The file chosen, for a label when the host gives none.
 */
export function importedImage(answer, file = {}) {
  if (!answer || typeof answer !== 'object') throw new Error('the app didn’t say where the image is kept');
  const path = typeof answer.path === 'string' ? answer.path.trim() : '';
  if (!path) throw new Error('the app didn’t give the image a path');
  if (!IMAGE_PATH.test(path)) throw new Error(`the app gave a path a figure can’t hold (${path}): no spaces, quotes, braces, pipes, or backslashes`);
  const url = typeof answer.url === 'string' && answer.url.trim() ? answer.url.trim() : null;
  if (url && !isImageAddress(url)) throw new Error(`the app gave an address an image can’t load from (${url})`);
  if (!url && SCHEME.test(path) && !IMAGE_ADDRESS.test(path)) throw new Error(`the app gave ${path} but no address to show it from`);
  const label = typeof answer.label === 'string' && answer.label.trim() ? answer.label.trim() : String(file.name || path);
  return { label, path, ...(url ? { url } : {}) };
}

/**
 * Where a figure's image is drawn from, through the host: an item's `url` (or its path), else, for a source with a
 * scheme of its own (`asset:abc`), `resolve(src)`'s answer (a string or `{ url }`) when it is an image address.
 * `undefined`: the host has nothing to say about it (the caller's own rules apply); `null`: the host claims it and
 * has no image for it (missing, fail closed).
 * @param {string} src
 * @param {{ items?: Array<object>, resolve?: Function | null }} images  resolveImages' result.
 * @returns {string | null | undefined}
 */
export function hostImageURL(src, images = {}) {
  const s = String(src ?? '').trim();
  if (!s) return undefined;
  const item = (images.items || []).find(i => i.path === s);
  if (item) return item.url || (isImageAddress(item.path) ? item.path : null);
  if (!SCHEME.test(s) || IMAGE_ADDRESS.test(s) || /^js:/i.test(s) || !isFn(images.resolve)) return undefined;
  let r;
  try { r = images.resolve(s); } catch { return null; }
  const url = typeof r === 'string' ? r : r && typeof r === 'object' && typeof r.url === 'string' ? r.url : null;
  return url && isImageAddress(url) ? url : null;
}

/**
 * Every image figure's source in a text, outside code (live `js:` figures left out): `[{ src, start, end }]`.
 * @param {string} text
 */
export function figureSources(text) {
  const t = String(text ?? ''), inCode = codeFinder(t), out = [];
  for (const m of t.matchAll(/^\{figure [^\n]*\}$/gm)) {
    if (inCode(m.index)) continue;
    const fig = parseFigure(m[0]);
    if (!fig || fig.name || !fig.src) continue;
    out.push({ src: fig.src, start: m.index, end: m.index + m[0].length });
  }
  return out;
}

/** The states imageProblems reports, in words. */
export const IMAGE_STATES = Object.freeze({
  pending: 'is still being imported',
  failed: 'couldn’t be imported',
  local: 'is only in this browser (an upload the app hasn’t kept)',
  missing: 'is not available from the app'
});

/**
 * The figure sources in a text a Save shouldn't carry: `[{ src, state, message, start, end }]`, one per figure,
 * `state` one of IMAGE_STATES. `stateOf(src)` says what the editor knows of each (`'ready'` or undefined: fine).
 * @param {string} text
 * @param {(src: string) => ({ state: string, message?: string } | string | null | undefined)} stateOf
 */
export function imageProblems(text, stateOf) {
  const out = [];
  for (const f of figureSources(text)) {
    const got = stateOf(f.src);
    const state = typeof got === 'string' ? got : got?.state;
    if (!state || !IMAGE_STATES[state]) continue;
    const detail = typeof got === 'object' && got?.message ? `: ${got.message}` : '';
    out.push({ src: f.src, state, message: `${f.src} ${IMAGE_STATES[state]}${detail}`, start: f.start, end: f.end });
  }
  return out;
}

/** imageProblems' list as one sentence for a status line: "2 images can't be saved: …". Empty for none. */
export function imageProblemsText(list) {
  if (!list?.length) return '';
  const lines = [...new Map(list.map(p => [p.src, p.message])).values()];
  return `${lines.length === 1 ? 'An image' : lines.length + ' images'} can’t be saved with the page: ${lines.join('; ')}. Upload ${lines.length === 1 ? 'it' : 'them'} again, or remove ${lines.length === 1 ? 'the figure' : 'those figures'}.`;
}
