// draft.inator: the command palette's logic (View → Command palette…, ⌘/ or Ctrl+/). Every command the editor's menus
// offer, found by typing: a fuzzy match on its name, its menu path, and its synonyms (commands.js, SYNONYMS: "hr" or
// "line" finds Horizontal rule, "word" finds Count…), recently used ones first. Algorithmic and simple: a score for
// each match (whole name, start of the name, start of a word, inside a word, letters in order), never a guess beyond
// that. Pure (no window, no document), so Node tests it (test/palette.test.js); palette-dialog.js draws it.
//
// What the palette lists is what the menus hold: the editor builds the list from its menus as drawn, so a command a
// host turned off (`insert`, `layouts`, `file`, `edit`, `tools`, …) is never there, and neither is it here.

import { SYNONYMS } from './commands.js';

/** The separator in a command's menu path: "Insert ▸ Break ▸ Page break". */
export const PATH_SEPARATOR = ' ▸ ';

/** How many recently used commands are remembered. */
export const RECENT_MAX = 8;

/** Text as matched: lowercase, accents off, the "…" of a menu item and punctuation as spaces. */
export function fold(text) {
  return String(text ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[…:()[\],.'’"“”/]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * How well `query` matches `text`, from 0 (not at all) to 100 (the whole text). Both are folded. In order: the whole
 * text (100), its start (90), the start of a word (80; the earlier the word, the better), inside a word (60), the
 * starts of its words in order, as initials ("cv" for Compare versions, 55), then the letters in order, more for runs
 * and for letters at the start of a word (up to 50).
 */
export function fuzzyScore(query, text) {
  const q = fold(query), t = fold(text);
  if (!q) return 0;
  if (!t) return 0;
  if (t === q) return 100;
  if (t.startsWith(q)) return 90;
  const words = t.split(' ');
  const w = words.findIndex(x => x.startsWith(q));
  if (w >= 0) return 80 - Math.min(w, 5);
  if (t.includes(q)) return 60;
  const compact = q.replace(/ /g, '');
  if (compact.length > 1 && words.map(x => x[0]).join('').startsWith(compact)) return 55;
  // Letters in order: each found letter scores, more when it follows the last (a run) or starts a word. Not for one
  // or two letters, which are found in order in nearly everything.
  if (compact.length < 3) return 0;
  // Letters in order: each found letter scores, more when it follows the last (a run) or starts a word.
  let at = 0, score = 0, last = -2;
  for (const c of compact) {
    const i = t.indexOf(c, at);
    if (i < 0) return 0;
    score += 1 + (i === last + 1 ? 2 : 0) + (i === 0 || t[i - 1] === ' ' ? 2 : 0);
    last = i; at = i + 1;
  }
  return Math.max(1, Math.min(50, Math.round(50 * score / (compact.length * 5)) - Math.min(10, Math.floor((t.length - compact.length) / 8))));
}

/**
 * How well a query matches a command: its best score over its label, its synonyms (a little less), and its menu path
 * (less again). With several words in the query, every word must match something; the score is their average.
 * @param {string} query
 * @param {{ label: string, path?: string[], synonyms?: string[] }} entry
 */
export function matchCommand(query, entry) {
  const words = fold(query).split(' ').filter(Boolean);
  if (!words.length) return 0;
  const one = word => Math.max(fuzzyScore(word, entry.label),
    ...(entry.synonyms || []).map(s => fuzzyScore(word, s) * 0.9),
    ...(entry.path || []).map(p => fuzzyScore(word, p) * 0.5));
  // The whole query against the label first, so "page break" scores as a whole name.
  const whole = Math.max(fuzzyScore(query, entry.label), ...(entry.synonyms || []).map(s => fuzzyScore(query, s) * 0.9));
  if (words.length === 1) return Math.round(one(words[0]));
  const each = words.map(one);
  if (each.some(s => s <= 0)) return Math.round(whole);
  return Math.round(Math.max(whole, each.reduce((a, b) => a + b, 0) / each.length));
}

/**
 * The commands the palette lists, from the menus as the editor drew them: `menus` is
 * `[{ name, items: [{ id, label, key?, icon?, disabled?, reason?, submenu?: { label, items } }] }]`. Each command once
 * (the first place it is found), with its `path` (["Insert", "Break"]), `pathText` ("Insert ▸ Break ▸ Page break"),
 * and its synonyms (SYNONYMS, by id, and `synonyms` given on the item). `hidden`: ids left out whatever the menus say.
 * @returns {Array<{ id, label, key, icon, disabled, reason, path, pathText, synonyms, order }>}
 */
export function paletteEntries(menus, { hidden = new Set(), synonyms = SYNONYMS } = {}) {
  const out = [], seen = new Set();
  const walk = (items, path) => {
    for (const it of items || []) {
      if (!it) continue;
      if (it.submenu) { walk(it.submenu.items, [...path, it.submenu.label || it.label]); continue; }
      if (!it.id || seen.has(it.id) || hidden.has(it.id)) continue;
      seen.add(it.id);
      const label = String(it.label || it.id).trim();
      out.push({ id: it.id, label, key: it.key || '', icon: it.icon || null, disabled: !!it.disabled, reason: it.disabled ? it.reason || '' : '',
        path, pathText: [...path, label].join(PATH_SEPARATOR), synonyms: [...(synonyms[it.id] || []), ...(it.synonyms || [])], order: out.length });
    }
  };
  for (const m of menus || []) walk(m.items, [m.name]);
  return out;
}

/**
 * The palette's list for a query: the commands that match, best first; recently used ones (`recent`, most recent
 * first) get a lift, so of two equal matches the recent one leads, and with an empty query they come first, then the
 * rest in menu order. Ties keep menu order.
 */
export function rankCommands(entries, query = '', recent = []) {
  const lift = id => { const i = recent.indexOf(id); return i < 0 ? 0 : 30 - i * 2; };
  if (!fold(query)) {
    const mine = recent.map(id => entries.find(e => e.id === id)).filter(Boolean);
    return [...mine, ...entries.filter(e => !recent.includes(e.id))].map(e => ({ ...e, score: 0, recent: recent.includes(e.id) }));
  }
  return entries.map(e => ({ ...e, match: matchCommand(query, e) })).filter(e => e.match > 0)
    .map(e => ({ ...e, score: e.match + (e.match >= 40 ? lift(e.id) : lift(e.id) / 3), recent: recent.includes(e.id) }))
    .sort((a, b) => b.score - a.score || a.order - b.order);
}

/** The recent list after using `id`: it first, no repeats, at most `max`. */
export function useRecent(list, id, max = RECENT_MAX) {
  return [id, ...(Array.isArray(list) ? list : []).filter(x => x !== id && typeof x === 'string')].slice(0, max);
}

/**
 * Where the recently used commands are kept: this browser's localStorage under `key` (one list per person, across
 * documents), else memory (storage off: as long as the page). `get()` gives the ids, most recent first; `use(id)` puts
 * one first.
 */
export function createRecentStore({ storage = globalThis.localStorage, key = 'draft-inator:palette-recent', max = RECENT_MAX } = {}) {
  let memory = [];
  const read = () => {
    try { const s = storage?.getItem(key); if (s != null) { const v = JSON.parse(s); if (Array.isArray(v)) return v.filter(x => typeof x === 'string').slice(0, max); } } catch { /* storage off, or not JSON */ }
    return memory;
  };
  return {
    get: read,
    use(id) {
      memory = useRecent(read(), id, max);
      try { storage?.setItem(key, JSON.stringify(memory)); } catch { /* kept in memory */ }
      return memory;
    }
  };
}

/**
 * The palette's own key: ⌘/ on a Mac, Ctrl+/ elsewhere (no Shift, no Alt). ⇧⌘P, the code editors' key, opens a
 * private window in Firefox and Edge, which a page can't stop, so it isn't used. Read from the physical key too
 * (`code` Slash), since "/" is Shift+7 on some layouts.
 */
export function paletteShortcut(e, mac) {
  if (!e || e.altKey || e.shiftKey && e.key !== '/') return false;
  if (mac ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey) return false;
  return e.key === '/' || (e.code === 'Slash' && !e.shiftKey);
}
