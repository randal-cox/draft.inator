// draft.inator: who wrote what, from the versions. Pure functions, no DOM: plain JavaScript that runs in the browser
// and in Node (test/authorship.test.js). Tools → Who wrote what draws it (history-panels.js); Tools → Compare
// versions… uses compareSummary.
//
// A "blame": the versions are walked oldest to newest, each compared with the version it was edited from (merge.js's
// compare: paragraphs aligned first, then words; markers whole), and every stretch of text carries the attribution it
// had. Words a version brings in are attributed to that version's actor; words it deletes drop; a paragraph moved
// whole keeps its author; a restored version takes its words' attributions from the version restored; and a merge's
// `sources` say which stretch came from which side, so those words keep the attributions they had there. A model's
// suggestion is recorded as a source with the model as its actor: its words show the model as their composer and the
// version's actor (the person who accepted it) as the acceptor, kept apart.
//
// Nothing is guessed (CLAUDE.md). Words show as unknown when the version that brought them in names no actor, when
// the version they were edited from is missing (pruned, or never read), when they came in by a paste, Import a file,
// or a replacement of the whole text (a paste is an entry method, not the composer: the shared PRD), and when a
// comparison was too long to make word by word. docs/versions-and-save.md, section 7.

import { compare } from './merge.js';
import { WORD, myers, budgetOf } from './words.js';
import { changeLabel } from './versions.js';
import { tagChanges, describeTagChange } from './tag-options.js';

/** Reasons whose new words came from somewhere the editor can't see: their composer is unknown. */
export const ENTRY_REASONS = Object.freeze(['paste', 'open-file', 'replace']);

/** How many versions readHistory reads at most (oldest beyond it are left out, and their words show as unknown). */
export const HISTORY_LIMIT = 400;

/** "Ada Quinn", or "Review bot (model)" when the actor is a model and its name doesn't say so. */
export const actorLabel = a => (!a?.name ? '' : a.kind === 'model' && !/model/i.test(a.name) ? `${a.name} (model)` : a.name);
/** The key a person is counted under: their id, or 'unknown'. */
export const personKey = a => (a?.id ? 'actor:' + a.id : 'unknown');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "23 Dec" (with the year when it isn't `now`'s). */
export function dayLabel(iso, { now = Date.now() } = {}) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== new Date(now).getFullYear() ? ' ' + d.getFullYear() : ''}`;
}

// ---------- Carrying attributions from one text to the next ----------

const isSpace = ch => /\s/u.test(ch);
const TOKEN = new RegExp(WORD.source + '|\\s+|.', 'gsu');
const tokens = (text, [s, e]) => [...text.slice(s, e).matchAll(TOKEN)].map(m => ({ text: m[0], at: s + m.index, key: /^\s+$/u.test(m[0]) ? ' ' : m[0].normalize('NFC'), word: /[\p{L}\p{N}]/u.test(m[0]) }));

/**
 * Attributions for `b`, carried from `a` (whose attributions are `aAttr`, one per character): characters compare
 * matches keep theirs; inserted ones get `fresh(replaced)`, where `replaced` is the list of attributions of the words
 * deleted right beside them (a replacement), or empty. Whitespace between paragraphs stays undefined.
 * @returns {{ attr: Array<object|undefined>, simplified: boolean }}
 */
export function carry(a, aAttr, b, fresh, { maxWork } = {}) {
  const r = compare(a, b, maxWork ? { maxWork } : {});
  const out = new Array(b.length);
  const copy = (ra, rb) => {
    const [a0, a1] = ra, [b0, b1] = rb;
    for (let i = b0; i < b1; i++) out[i] = a1 > a0 ? aAttr[Math.min(a0 + (i - b0), a1 - 1)] : undefined;
  };
  const deleted = ranges => {
    const seen = new Map();
    for (const [s, e] of ranges) for (let i = s; i < e; i++) {
      const x = aAttr[i];
      if (!x || isSpace(a[i])) continue;
      const k = personKey(x.who);
      if (!seen.has(k)) seen.set(k, x);
    }
    return [...seen.values()];
  };
  const fill = (rb, replaced, change) => { const f = fresh(replaced, null, change); for (let i = rb[0]; i < rb[1]; i++) out[i] = f; };
  // A changed tag's options in words ("frequency 2 → 3"), for the new words inside it: tag-options.js.
  const tagChange = (ranges, rb) => {
    const said = ranges.flatMap(ra => tagChanges(a.slice(ra[0], ra[1]), b.slice(rb[0], rb[1]))).map(c => describeTagChange(c.diff, { title: false }));
    return said.length ? said.join('; ') : null;
  };
  // Inside a changed marker or table (compare keeps them whole), the words that stayed keep their author: a row added
  // to a table is the adder's, the rest of the table its writer's.
  // Returns the deleted ranges no word of which stayed (what was truly replaced).
  const refine = (ra, rb) => {
    const A = tokens(a, ra), B = tokens(b, rb);
    const pairs = A.length * B.length <= 250000 ? myers(A.map(t => t.key), B.map(t => t.key), budgetOf(500000)) : null;
    if (!pairs || !pairs.some(([i]) => !isSpace(A[i].text))) return false;
    for (const [i, j] of pairs) copy([A[i].at, A[i].at + A[i].text.length], [B[j].at, B[j].at + B[j].text.length]);
    return true;
  };
  const parts = list => list.forEach((p, n) => {
    if (p.type === 'same') copy(p.a, p.b);
    else if (p.type === 'ins') {
      const near = [list[n - 1], list[n + 1]].filter(q => q && q.type === 'del').map(q => q.a);
      const kept = near.filter(ra => b.slice(p.b[0], p.b[1]).length && /[{$`<|]/.test(a.slice(ra[0], ra[1])));
      fill(p.b, kept.length ? [] : deleted(near), kept.length ? tagChange(kept, p.b) : null);
      if (kept.length && !kept.some(ra => refine(ra, p.b))) fill(p.b, deleted(near));
    }
  });
  r.blocks.forEach((x, n) => {
    if (x.type === 'same') copy(x.a, x.b);
    else if (x.type === 'changed') parts(x.parts);
    else if (x.type === 'moved') { if (x.parts) parts(x.parts); else copy(x.a, x.b); }
    else if (x.type === 'ins') {
      const near = [];
      for (let k = n - 1; k >= 0 && r.blocks[k].type === 'del'; k--) near.push(r.blocks[k].a);
      for (let k = n + 1; k < r.blocks.length && r.blocks[k].type === 'del'; k++) near.push(r.blocks[k].a);
      fill(x.b, deleted(near));
    }
  });
  // Anything compare left out that isn't whitespace (it shouldn't happen) is new: never someone else's.
  for (let i = 0; i < b.length; i++) if (out[i] === undefined && !isSpace(b[i])) out[i] = fresh([]);
  // Words that look new but were deleted elsewhere in the same change (two paragraphs joined, a sentence moved to
  // another paragraph) keep their author, when at least SALVAGE_WORDS words in a row match.
  if (!r.simplified) salvage(r, a, aAttr, b, out);
  return { attr: out, simplified: r.simplified };
}

/** How many words in a row must match for words that look new to keep the author they had elsewhere. */
export const SALVAGE_WORDS = 4;

function salvage(r, a, aAttr, b, out) {
  const gone = [];
  const addGone = rng => { if (rng && rng[1] > rng[0]) gone.push(rng); };
  for (const x of r.blocks) {
    if (x.type === 'del') addGone(x.a);
    for (const p of x.parts || []) if (p.type === 'del') addGone(p.a);
  }
  if (!gone.length) return;
  const fresh = [];
  for (const x of r.blocks) {
    if (x.type === 'ins') fresh.push(x.b);
    for (const p of x.parts || []) if (p.type === 'ins') fresh.push(p.b);
  }
  const A = gone.flatMap(rng => tokens(a, rng)), B = fresh.flatMap(rng => tokens(b, rng));
  if (!A.length || !B.length || A.length * B.length > 1_000_000) return;
  const pairs = myers(A.map(t => t.key), B.map(t => t.key), budgetOf(2_000_000));
  if (!pairs) return;
  // Runs of pairs consecutive on both sides (and in the texts), kept when they hold enough words.
  let run = [];
  const flush = () => {
    if (run.filter(([i]) => A[i].word).length >= SALVAGE_WORDS)
      for (const [i, j] of run) for (let k = 0; k < B[j].text.length; k++) out[B[j].at + k] = aAttr[Math.min(A[i].at + k, A[i].at + A[i].text.length - 1)];
    run = [];
  };
  for (const pr of pairs) {
    const last = run[run.length - 1];
    if (last && !(pr[0] === last[0] + 1 && pr[1] === last[1] + 1 && A[pr[0]].at === A[last[0]].at + A[last[0]].text.length && B[pr[1]].at === B[last[1]].at + B[last[1]].text.length)) flush();
    run.push(pr);
  }
  flush();
}

// ---------- The blame ----------

/**
 * Who wrote what in each version.
 * @param {Array<{ id, at, kind, reason, base?, restoredFrom?, actor?, sources?, text }>} versions  Any order.
 * @param {{ maxWork?: number, truncated?: boolean }} [options]  `truncated`: older versions were left out (so a
 *   missing base is said as "older than the versions read").
 * @returns {{ get(id): { text, attr, simplified } | null, ids: string[] }}
 *
 * An attribution: { who (actor or null), version, at, reason, kind?, acceptedBy?, enteredBy?, via?, replaced?,
 * resolved?, change?, unknown? } where `change` says, for new words inside a changed tag, which of its options they
 * changed ("frequency 2 → 3"), and `unknown` says why `who` is null: 'no-actor', 'entry', 'missing', 'earlier', or
 * 'too-long'.
 */
export function blame(versions, { maxWork, truncated = false } = {}) {
  const byId = new Map(versions.filter(v => v && v.id != null && typeof v.text === 'string').map(v => [String(v.id), v]));
  const memo = new Map(), busy = new Set();
  function freshFor(v, sources) {
    const cache = new Map();
    const base = { version: v.id, at: v.at, reason: v.reason, kind: v.kind };
    return (replaced = [], how = null, change = null) => {
      const key = (how || '') + '|' + replaced.map(x => personKey(x.who)).join(',') + '|' + (change || '');
      if (cache.has(key)) return cache.get(key);
      let f;
      if (how === 'missing' || how === 'earlier' || how === 'too-long') f = { ...base, who: null, unknown: how };
      else if (ENTRY_REASONS.includes(v.reason)) f = { ...base, who: null, unknown: 'entry', via: v.reason, ...(v.actor ? { enteredBy: v.actor } : {}) };
      else if (!v.actor) f = { ...base, who: null, unknown: 'no-actor' };
      else f = { ...base, who: v.actor, ...(v.reason === 'merge' && v.sources?.length ? { resolved: true } : {}) };
      if (replaced.length) f.replaced = replaced;
      if (change && f.who) f.change = change;
      cache.set(key, f);
      return f;
    };
  }
  function compute(id) {
    if (memo.has(id)) return memo.get(id);
    const v = byId.get(id);
    if (!v) return null;
    if (busy.has(id)) return null;   // a loop in the records: treated as missing
    busy.add(id);
    const fresh = freshFor(v);
    const parentId = v.kind === 'restored' && v.restoredFrom != null ? String(v.restoredFrom) : v.base != null ? String(v.base) : null;
    let res;
    if (parentId == null) {
      const c = carry('', [], v.text, (r, _h, ch) => fresh(r, null, ch), { maxWork });
      res = { text: v.text, attr: c.attr, simplified: c.simplified };
    } else {
      const parent = compute(parentId);
      if (!parent) {
        const why = truncated ? 'earlier' : 'missing';
        const f = fresh([], why);
        res = { text: v.text, attr: Array.from(v.text, ch => (isSpace(ch) ? undefined : f)), simplified: false };
      } else {
        const c = carry(parent.text, parent.attr, v.text, (r, _h, ch) => fresh(r, null, ch), { maxWork });
        res = { text: v.text, attr: c.attr, simplified: c.simplified };
        if (c.simplified) { const f = fresh([], 'too-long'); res.attr = res.attr.map(x => (x && x.version === v.id && x.who !== null ? f : x)); }
      }
    }
    // Sources: a merge's other side (the words keep the attributions they had there), and composers (a suggestion).
    const own = x => x && x.version === v.id;
    for (const s of Array.isArray(v.sources) ? v.sources : []) {
      const start = Math.max(0, s.start | 0), end = Math.min(v.text.length, s.end | 0);
      if (end <= start) continue;
      if (s.version != null && String(s.version) !== parentId) {
        const other = compute(String(s.version));
        if (!other) continue;
        const NEW = {};
        const c = carry(other.text, other.attr, v.text, () => NEW, { maxWork });
        for (let i = start; i < end; i++) if (c.attr[i] && c.attr[i] !== NEW) res.attr[i] = c.attr[i];
      } else if (s.actor) {
        const cache = new Map();
        for (let i = start; i < end; i++) {
          const x = res.attr[i];
          if (!own(x) || x.unknown === 'too-long') continue;
          if (!cache.has(x)) {
            const { unknown, enteredBy, via, resolved, ...rest } = x;
            cache.set(x, { ...rest, who: s.actor, ...(v.actor && personKey(v.actor) !== personKey(s.actor) ? { acceptedBy: v.actor } : {}) });
          }
          res.attr[i] = cache.get(x);
        }
      }
    }
    busy.delete(id);
    memo.set(id, res);
    return res;
  }
  return { get: id => compute(String(id)), ids: [...byId.keys()] };
}

/**
 * Who wrote what in a text that isn't a version yet (the text in the pane): carried from the newest version, with
 * anything new attributed to `actor` (the editor's, or null) and marked `pending`.
 * @param {{ text, attr } | null} from  The newest version's blame (blame(...).get(id)), or null when there's none.
 */
export function blameText(from, text, { actor = null, maxWork } = {}) {
  const f = { who: actor || null, pending: true, version: null, ...(actor ? {} : { unknown: 'no-actor' }) };
  const cache = new Map();
  const fresh = (replaced, _how, change) => {
    if (!replaced.length && !change) return f;
    const k = replaced.map(x => personKey(x.who)).join(',') + '|' + (change || '');
    if (!cache.has(k)) cache.set(k, { ...f, ...(replaced.length ? { replaced } : {}), ...(change && f.who ? { change } : {}) });
    return cache.get(k);
  };
  const c = carry(from ? from.text : '', from ? from.attr : [], text, fresh, { maxWork });
  return { text, attr: c.attr, simplified: c.simplified };
}

// ---------- Reading it out ----------

/**
 * Runs of one attribution: [{ start, end, attr }] covering the text (whitespace between runs joins the run before;
 * `attr` undefined only for leading whitespace).
 */
export function runs({ text, attr }) {
  const out = [];
  for (let i = 0; i < text.length; i++) {
    const x = attr[i] === undefined && out.length ? out[out.length - 1].attr : attr[i];
    const last = out[out.length - 1];
    if (last && last.attr === x) last.end = i + 1;
    else out.push({ start: i, end: i + 1, attr: x });
  }
  return out;
}

/**
 * The legend: each person (composer) with their words and share, most words first, unknown last. A word counts for
 * the attribution of its first character. `accepted`: words of theirs someone else accepted (a model's suggestion).
 * @returns {{ people: Array<{ key, actor, kind, words, share, accepted }>, words: number }}
 */
export function legend({ text, attr }) {
  const m = new Map();
  let total = 0;
  WORD.lastIndex = 0;
  for (const w of text.matchAll(WORD)) {
    const x = attr[w.index];
    const k = personKey(x?.who);
    if (!m.has(k)) m.set(k, { key: k, actor: x?.who || null, kind: x?.who?.kind || (x?.who ? 'human' : 'unknown'), words: 0, accepted: 0 });
    const p = m.get(k);
    p.words++; if (x?.acceptedBy) p.accepted++;
    total++;
  }
  const people = [...m.values()].map(p => ({ ...p, share: total ? p.words / total : 0 }))
    .sort((x, y) => (x.key === 'unknown') - (y.key === 'unknown') || y.words - x.words || String(x.actor?.name).localeCompare(String(y.actor?.name)));
  return { people, words: total };
}

const UNKNOWN_WHY = {
  'no-actor': 'the version that brought these words in doesn’t say who made it',
  missing: 'the version these words were edited from is no longer here',
  earlier: 'they are older than the versions read',
  'too-long': 'the comparison was too long to make word by word',
  entry: null
};
const VIA = { paste: 'a paste', 'open-file': 'Import a file', replace: 'a replacement of the whole text' };
const names = list => {
  const n = [...new Set(list.map(x => actorLabel(x.who) || 'someone unknown'))];
  return n.length < 3 ? n.join(' and ') : n.slice(0, -1).join(', ') + ', and ' + n[n.length - 1];
};

/**
 * What a stretch's attribution says, for its tooltip and screen readers: "Ada Quinn, 23 Dec, replaced Jun Park’s
 * wording"; "Review bot (model), 23 Dec, suggested; accepted by Mara Ellison"; "Unknown: …". Never a guess.
 */
export function describe(x, { now } = {}) {
  if (!x) return 'Unknown';
  const day = x.at ? dayLabel(x.at, { now }) : '';
  if (!x.who) {
    if (x.pending) return 'Not yet in a version, and the editor doesn’t know who is writing';
    if (x.unknown === 'entry') return `Unknown origin: came in by ${VIA[x.via] || x.via}` + (x.enteredBy ? `, in a version by ${actorLabel(x.enteredBy)}` : '') + (day ? `, ${day}` : '');
    return `Unknown: ${UNKNOWN_WHY[x.unknown] || 'not recorded'}` + (day ? ` (${day})` : '');
  }
  // A setting changed in a tag (a figure's frequency): "Brad Lee changed frequency 2 → 3 on 24 Dec".
  if (x.change) {
    const extra = [x.acceptedBy && `suggested; accepted by ${actorLabel(x.acceptedBy)}`, x.resolved && 'resolving a conflict in a merge'].filter(Boolean);
    return `${actorLabel(x.who)} changed ${x.change}` + (x.pending ? ' (not yet in a version)' : day ? ` on ${day}` : '') + (extra.length ? ', ' + extra.join(', ') : '');
  }
  const bits = [actorLabel(x.who)];
  if (x.pending) bits.push('not yet in a version');
  else if (day) bits.push(day);
  const others = (x.replaced || []).filter(r => personKey(r.who) !== personKey(x.who));
  if (x.acceptedBy) bits.push(`suggested; accepted by ${actorLabel(x.acceptedBy)}`);
  if (x.resolved) bits.push('resolving a conflict in a merge');
  if (others.length) bits.push(others.length === 1 ? `replaced ${names(others)}’s wording` : `replaced wording by ${names(others)}`);
  else if ((x.replaced || []).length) bits.push('rewrote their own wording');
  return bits.join(', ');
}

// ---------- Comparing two versions: the summary ----------

/**
 * compare()'s result in a line: "+120 words, −45, 3 paragraphs moved"; with `tags`, how many tags had settings changed
 * (diff-view.js's notes: "settings changed in 1 tag"), so a change only of settings isn't said as spacing; with
 * `comments`, how many comment threads changed (comments.js threadChanges: "2 comment changes"), likewise.
 * @param {object} r  compare(a, b)
 * @param {{ tags?: number }} [o]
 */
export function compareSummary(r, { tags = 0, comments = 0 } = {}) {
  if (r.identical && !comments) return { added: 0, removed: 0, moved: 0, text: 'No differences.' };
  const moved = r.blocks.filter(b => b.type === 'moved').length;
  const words = r.identical ? 'no change in words' : changeLabel(r);
  const bits = [words === 'no change in words' ? (moved || tags || comments ? '' : 'only spacing differs') : words];
  if (tags) bits.push(`settings changed in ${tags} tag${tags === 1 ? '' : 's'}`);
  if (comments) bits.push(`${comments} comment change${comments === 1 ? '' : 's'}`);
  if (moved) bits.push(`${moved} paragraph${moved === 1 ? '' : 's'} moved`);
  return { added: r.added, removed: r.removed, moved, text: bits.filter(Boolean).join(', ') + (r.simplified ? ' (simplified: too long to compare word by word)' : '') };
}

// ---------- Reading the versions from a store ----------

/**
 * Every version (to `limit`) with its text, oldest first, from a store (list and read). `truncated`: there were more.
 * A version whose text can't be read is left out (its words then show as unknown, never guessed).
 */
export async function readHistory(store, { limit = HISTORY_LIMIT } = {}) {
  const infos = [];
  let before, more = true;
  while (more && infos.length < limit) {
    const r = await store.list({ ...(before ? { before } : {}), limit: Math.min(100, limit - infos.length) });
    infos.push(...r.items);
    more = !!r.more && r.items.length > 0;
    before = r.items[r.items.length - 1]?.id;
  }
  const versions = [];
  for (const v of infos) {
    try { versions.push({ ...v, text: (await store.read(v.id)).text }); } catch { /* left out */ }
  }
  versions.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return { versions, truncated: more };
}
