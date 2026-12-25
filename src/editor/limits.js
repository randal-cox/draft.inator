// draft.inator: limits, and the live limit meter's words (docs/document-settings.md, "Limits"). Pure: no window, no
// document, no browser or Node APIs, so the editor's meter, its Count dialog, a host's server, and a site's build read
// one text's limits the same way.
//
//   limitStatus(wordCount(text, settings), settings, from)  →  { limits: [...], closest, percent, level }
//
// A limit is set in the document settings (document.js), from any layer (built-in, site, collection, host, article):
//
//   word_count:
//     limit: 4000              # words (since 0.5; `limits.words` is another way to write it)
//     limits:
//       characters: 25000      # with spaces
//       characters_no_spaces: 21000
//       paragraphs: 40
//       pages: 10              # an estimate: counted words ÷ words_per_page
//     words_per_page: 500      # for the page estimate (default 500)
//
// Each counts by the What counts rules (wordcount.js): only the parts that count, citations as the settings say.
// Pages are an estimate, never a measurement: draft.inator has no page layout of its own (print is the browser's), so
// a page is `words_per_page` counted words (500 by default: a single-spaced page of 12-point type with one-inch
// margins). Every phrase that shows pages says "about", and the meter's text says it is an estimate.
import { LAYERS } from './document.js';

/** The words a page holds, for the page estimate, when the settings don't say. */
export const WORDS_PER_PAGE = 500;

/** How near a limit counts as near (the meter's warning colour, and the one announcement): 90%. */
export const NEAR = 0.9;

/**
 * The units a limit can be in, in the order the meter and the dialog list them: { id, one, many, count(result, wpp),
 * estimate? }. `id` is the key under `word_count.limits` (words is also `word_count.limit`).
 */
export const LIMIT_UNITS = [
  { id: 'words', one: 'word', many: 'words', count: r => r.words || 0 },
  { id: 'characters', one: 'character', many: 'characters', count: r => r.characters || 0 },
  { id: 'characters_no_spaces', one: 'character without spaces', many: 'characters without spaces', count: r => r.charactersNoSpaces || 0 },
  { id: 'paragraphs', one: 'paragraph', many: 'paragraphs', count: r => r.paragraphs || 0 },
  { id: 'pages', one: 'page', many: 'pages', estimate: true, count: (r, wpp) => Math.max(0, r.words || 0) / wpp }
];

/** How each layer that set a limit reads after it: "set by the site". The built-in layer sets none. */
export const LIMIT_FROM = { site: 'set by the site', collection: 'set for this kind of page', host: 'set for this page', article: 'set for this page' };

const fmt = (n, digits = 0) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: digits });

/**
 * About how many pages `words` counted words fill, to one decimal place.
 * @param {number} words
 * @param {number} [wordsPerPage=WORDS_PER_PAGE]  0 or less: the default.
 * @returns {number}
 */
export function pagesEstimate(words, wordsPerPage = WORDS_PER_PAGE) {
  const wpp = Number.isFinite(wordsPerPage) && wordsPerPage > 0 ? wordsPerPage : WORDS_PER_PAGE;
  return Math.round((Math.max(0, words || 0) / wpp) * 10) / 10;
}

/**
 * The limits a document has, from its settings (resolveDocument's, every layer resolved) and where each came from
 * (describeDocument's `from`): only those set (above 0), in LIMIT_UNITS' order.
 * @param {object} settings
 * @param {Record<string, string>} [from]
 * @returns {Array<{ unit: string, limit: number, from: string }>}
 */
export function documentLimits(settings, from = {}) {
  const wc = settings?.word_count || {};
  const out = [];
  for (const u of LIMIT_UNITS) {
    const path = u.id === 'words' ? 'word_count.limit' : `word_count.limits.${u.id}`;
    const v = u.id === 'words' ? wc.limit : wc.limits?.[u.id];
    if (Number.isInteger(v) && v > 0) out.push({ unit: u.id, limit: v, from: LAYERS.includes(from[path]) ? from[path] : 'builtIn' });
  }
  return out;
}

/**
 * How full a ratio reads: 'ok', 'near' (at NEAR or more), or 'over' (past the limit; at it exactly is near).
 * @param {number} ratio  count ÷ limit
 * @returns {'ok'|'near'|'over'}
 */
export const limitLevel = ratio => (ratio > 1 ? 'over' : ratio >= NEAR ? 'near' : 'ok');

/**
 * A ratio as a whole percent, never rounding across the limit: under it, down (99.6% reads 99%); over it, up
 * (100.02% reads 101%); at it, 100%.
 * @param {number} ratio
 * @returns {number}
 */
export const limitPercent = ratio => (ratio > 1 ? Math.ceil(ratio * 100 - 1e-9) : Math.floor(ratio * 100 + 1e-9));

/**
 * Where a text stands against each of its limits, and the one closest to full (the meter shows it).
 * @param {object} result  wordCount's result (words, characters, charactersNoSpaces, paragraphs: what counts).
 * @param {object} settings  The settings in force (resolveDocument's).
 * @param {Record<string, string>} [from]  describeDocument's `from`, for who set each.
 * @returns {{ limits: Array<{ unit: string, one: string, many: string, limit: number, count: number, ratio: number,
 *   percent: number, level: 'ok'|'near'|'over', from: string, estimate: boolean, wordsPerPage?: number }>,
 *   closest: object|null, percent: number, level: 'none'|'ok'|'near'|'over' }}
 *   `limits` in LIMIT_UNITS' order; `closest` the fullest (the first of equals); `percent` and `level` its, or 0 and
 *   'none' when no limit is set.
 */
export function limitStatus(result, settings, from = {}) {
  const r = result || {};
  const wppSet = settings?.word_count?.words_per_page;
  const wpp = Number.isInteger(wppSet) && wppSet > 0 ? wppSet : WORDS_PER_PAGE;
  const limits = documentLimits(settings, from).map(l => {
    const u = LIMIT_UNITS.find(x => x.id === l.unit);
    const count = u.count(r, wpp), ratio = count / l.limit;
    return { unit: u.id, one: u.one, many: u.many, limit: l.limit, count, ratio, percent: limitPercent(ratio), level: limitLevel(ratio),
      from: l.from, estimate: !!u.estimate, ...(u.estimate && { wordsPerPage: wpp }) };
  });
  let closest = null;
  for (const l of limits) if (!closest || l.ratio > closest.ratio) closest = l;
  return { limits, closest, percent: closest ? closest.percent : 0, level: closest ? closest.level : 'none' };
}

/**
 * One limit in words: "3,240 of 4,000 words (81%), set by the site"; pages, "about 6.5 of 10 pages (65%)".
 * @param {object} l  One of limitStatus's `limits`.
 * @param {{ from?: boolean }} [o]  `from: false` leaves out who set it.
 * @returns {string}
 */
export function limitPhrase(l, { from = true } = {}) {
  const count = l.estimate ? `about ${fmt(l.count, 1)}` : fmt(l.count);
  const unit = l.limit === 1 ? l.one : l.many;
  const who = from && LIMIT_FROM[l.from] ? `, ${LIMIT_FROM[l.from]}` : '';
  return `${count} of ${fmt(l.limit)} ${unit} (${l.percent}%)${who}`;
}

/**
 * The meter's words, for its tooltip and for a screen reader (aria-valuetext): the closest limit first, then "and"
 * each other one; "Over the limit:" or "Near the limit:" before them when the closest is; and, when pages are among
 * them, how they're estimated. Empty when there's no limit.
 * @param {object} status  limitStatus's result.
 * @returns {string}
 */
export function meterText(status) {
  return meterLines(status).join(' ');
}

/**
 * The meter's words as lines, for its tooltip, punctuated so that joined with spaces they read as meterText: the
 * closest limit ("Over the limit: 4,480 of 4,000 words (112%), set by the site;"), each other limit ("and 18,200 of
 * 25,000 characters (73%)."), and, when pages are among them, how they're estimated.
 * @param {object} status  limitStatus's result.
 * @returns {string[]}
 */
export function meterLines(status) {
  if (!status?.closest) return [];
  const lead = status.level === 'over' ? 'Over the limit: ' : status.level === 'near' ? 'Near the limit: ' : '';
  const ls = [lead + limitPhrase(status.closest), ...status.limits.filter(l => l !== status.closest).map(l => `and ${limitPhrase(l)}`)];
  const lines = ls.map((t, i) => t + (i < ls.length - 1 ? ';' : '.'));
  const pages = status.limits.find(l => l.estimate);
  if (pages) lines.push(`Pages are an estimate, at ${fmt(pages.wordsPerPage)} counted words a page.`);
  return lines;
}

/**
 * The limits as Count's What counts lists them: "Limits: 4,000 words, set by the site; 25,000 characters, set for this
 * page." or "No limits." (one limit of words alone reads as before: "Word limit: 4,000 words, set by the site.").
 * @param {object} status  limitStatus's result.
 * @returns {string}
 */
export function limitsNote(status) {
  const ls = status?.limits || [];
  if (!ls.length) return 'No limits.';
  const one = l => `${fmt(l.limit)} ${l.limit === 1 ? l.one : l.many}${l.estimate ? ' (estimated)' : ''}${LIMIT_FROM[l.from] ? ', ' + LIMIT_FROM[l.from] : ''}`;
  if (ls.length === 1 && ls[0].unit === 'words') return `Word limit: ${one(ls[0])}.`;
  return `${ls.length === 1 ? 'Limit' : 'Limits'}: ${ls.map(one).join('; ')}.`;
}

/**
 * What to say as a text crosses its limits, once each way: when the fullest limit reaches NEAR, and when it goes
 * past 100%. Each is said again only after the text has dropped back below it by `slack` (two points by default), so
 * typing and deleting at the edge says nothing more. The first drawing says nothing (`state` null).
 * @param {{ near: boolean, over: boolean }|null} state  What has been said (null: nothing drawn yet).
 * @param {object} status  limitStatus's result.
 * @param {number} [slack=0.02]
 * @returns {{ state: { near: boolean, over: boolean }, say: 'near'|'over'|null }}
 */
export function limitCrossing(state, status, slack = 0.02) {
  const ratio = status?.closest ? status.closest.ratio : 0;
  const was = state || { near: ratio >= NEAR, over: ratio > 1 };
  const next = { near: was.near ? ratio >= NEAR - slack : ratio >= NEAR, over: was.over ? ratio > 1 - slack : ratio > 1 };
  let say = null;
  if (state) { if (next.over && !was.over) say = 'over'; else if (next.near && !was.near && !next.over) say = 'near'; }
  return { state: next, say };
}
