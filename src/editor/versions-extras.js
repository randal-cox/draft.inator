// draft.inator: the parts of versions beyond the list itself, apart from the page so they can be tested in Node:
// Find in versions, Download and Load all versions (one JSON file), Remove all, two tabs of one document (presence
// and per-tab recovery copies), the offline outbox kept in IndexedDB across a reload, and the line an export carries
// naming its version. Plain browser JavaScript; no build step. See docs/versions-and-save.md, sections 4 and 8, and
// docs/editor.md, "Versions".
import { VERSION_KINDS, indexedDBStore, kindLabel } from './versions.js';
import { searchText } from './edit-menu.js';

const newId = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12));
const timeOf = iso => { const t = Date.parse(iso); return Number.isFinite(t) ? t : NaN; };

// ---------- Find in versions ----------

/**
 * The pattern for a word or phrase, case-insensitive: the query's own spacing folded, so "open  access" finds "open
 * access" across a line break. Null for an empty query.
 */
export function findPattern(query) {
  const q = String(query ?? '').normalize('NFC').trim();
  if (!q) return null;
  return new RegExp(q.split(/\s+/u).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'giu');
}

/** Where a word or phrase is in a text: [{ start, end }], at most `limit`. */
export function findMatches(text, query, { limit = 1000 } = {}) {
  const re = typeof query === 'string' || query == null ? findPattern(query) : query;
  if (!re) return [];
  re.lastIndex = 0;
  const out = [];
  for (let m; out.length < limit && (m = re.exec(text));) {
    if (!m[0]) { re.lastIndex++; continue; }
    out.push({ start: m.index, end: m.index + m[0].length });
  }
  return out;
}

/** A few words either side of a match, for the list of results: { before, match, after } (`before`/`after` may start or end with "…"). */
export function snippet(text, { start, end }, { around = 40 } = {}) {
  const a = Math.max(0, start - around), b = Math.min(text.length, end + around);
  const fold = s => s.replace(/\s+/gu, ' ');
  return { before: (a > 0 ? '…' : '') + fold(text.slice(a, start)).trimStart(), match: fold(text.slice(start, end)), after: fold(text.slice(end, b)).trimEnd() + (b < text.length ? '…' : '') };
}

/**
 * Every version holding a word or phrase, newest first, read a page at a time (so a store of thousands of versions is
 * searched lazily, and a new search can stop the last). Yields { type: 'match', info, count, snippet } for each
 * version that holds it, and { type: 'progress', read, more, slow } after each page.
 *
 * With `compiled` (edit-menu.js, compileFind: match case, whole word, or a regular expression), that is the pattern;
 * a regular expression is run a line at a time and gives up on a version after `budget` ms (`slow` counts those, and
 * a match found before it stopped says `stopped`).
 * @param {object} store  The storage interface (list, read).
 * @param {string} query
 * @param {{ pageSize?: number, signal?: AbortSignal, compiled?: { re: RegExp, regex: boolean }, budget?: number }} [options]
 */
export async function* searchVersions(store, query, { pageSize = 20, signal, compiled = null, budget = 200 } = {}) {
  const re = compiled ? compiled.re : findPattern(query);
  if (!re) return;
  let slow = 0;
  let before, read = 0;
  for (;;) {
    if (signal?.aborted) return;
    const page = await store.list({ ...(before ? { before } : {}), limit: pageSize });
    for (const info of page.items) {
      if (signal?.aborted) return;
      let text;
      try { text = (await store.read(info.id)).text; } catch { continue; }   // gone since it was listed
      read++;
      let found, stopped = false;
      if (compiled) ({ matches: found, stopped } = searchText(text, compiled, { limit: 1000, budget }));
      else found = findMatches(text, re);
      if (stopped) slow++;
      if (found.length) yield { type: 'match', info, count: found.length, snippet: snippet(text, found[0]), ...(stopped ? { stopped: true } : {}) };
    }
    yield { type: 'progress', read, more: !!page.more, slow };
    if (!page.more || !page.items.length) return;
    before = page.items[page.items.length - 1].id;
  }
}

// ---------- Download and Load all versions ----------

/** The JSON file's `format`. */
export const VERSIONS_FILE = 'draft-inator-versions';

/** Every VersionInfo in a store, newest first, a page at a time. */
export async function allVersionInfo(store, { pageSize = 100 } = {}) {
  const out = [];
  let before;
  for (;;) {
    const page = await store.list({ ...(before ? { before } : {}), limit: pageSize });
    out.push(...page.items);
    if (!page.more || !page.items.length) return out;
    before = page.items[page.items.length - 1].id;
  }
}

/**
 * Every version with its text: the store's own `export()` where it has one (the browser store's, which carries each
 * version's idempotency key), else list and read.
 */
export async function collectVersions(store) {
  if (typeof store.export === 'function') return store.export();
  const out = [];
  for (const info of await allVersionInfo(store)) {
    try { out.push({ ...info, text: (await store.read(info.id)).text }); } catch { /* gone since it was listed */ }
  }
  return out;
}

/** The file Download all versions writes: records and texts, newest first. */
export function versionsFile({ key = null, title = '', versions = [], now = Date.now() } = {}) {
  return { format: VERSIONS_FILE, formatVersion: 1, key, title, exported: new Date(now).toISOString(), count: versions.length, versions };
}

/**
 * Read a file Download all versions wrote (a string or the parsed object). Throws a plain Error when it isn't one.
 * Versions without a text, a time, or a known kind are counted in `invalid`, not loaded.
 * @returns {{ key: string | null, title: string, exported: string | null, versions: object[], invalid: number }}
 */
export function parseVersionsFile(input) {
  let data = input;
  if (typeof input === 'string') {
    try { data = JSON.parse(input); } catch { throw new Error('That file isn’t a versions file (it isn’t JSON).'); }
  }
  if (!data || typeof data !== 'object' || data.format !== VERSIONS_FILE || !Array.isArray(data.versions)) throw new Error('That file isn’t a versions file from draft.inator.');
  if (Number(data.formatVersion) > 1) throw new Error('That versions file is from a newer draft.inator: update this one to load it.');
  const versions = [];
  let invalid = 0;
  for (const v of data.versions) {
    if (!v || typeof v !== 'object' || typeof v.text !== 'string' || !Number.isFinite(timeOf(v.at)) || (v.kind !== undefined && !VERSION_KINDS.includes(v.kind)) || (v.id !== undefined && typeof v.id !== 'string')) { invalid++; continue; }
    versions.push(v);
  }
  return { key: typeof data.key === 'string' ? data.key : null, title: typeof data.title === 'string' ? data.title : '', exported: typeof data.exported === 'string' ? data.exported : null, versions, invalid };
}

/**
 * Which versions from a file Load adds: never one already here (the same id, or the same idempotency key), nor a
 * second copy of one the file holds twice. Nothing here is replaced.
 * @param {Array<{ id, key? }>} existing  What the store has.
 * @param {Array<{ id?, key? }>} incoming
 * @returns {{ add: object[], skip: object[] }}
 */
export function planLoad(existing, incoming) {
  const ids = new Set(existing.map(v => v.id).filter(Boolean));
  const keys = new Set(existing.map(v => v.key).filter(k => k != null).map(String));
  // An exact duplicate: the same time and the same text (a file exported from another browser, whose ids differ).
  const twin = v => (typeof v.text === 'string' ? `${timeOf(v.at)}\u0000${v.text}` : null);
  const twins = new Set(existing.map(twin).filter(Boolean));
  const add = [], skip = [];
  for (const v of incoming) {
    const t = twin(v);
    if ((v.id && ids.has(v.id)) || (v.key != null && keys.has(String(v.key))) || (t && twins.has(t))) { skip.push(v); continue; }
    add.push(v);
    if (v.id) ids.add(v.id);
    if (v.key != null) keys.add(String(v.key));
    if (t) twins.add(t);
  }
  return { add, skip };
}

/**
 * The versions Export writes: the chosen ones (by id), or all of them when none is chosen, newest first, each record
 * whole (any field this editor doesn't know is kept).
 * @param {object[]} versions  collectVersions' result.
 * @param {Iterable<string>} [ids]
 */
export function exportChoice(versions, ids = []) {
  const want = new Set(ids);
  return want.size ? versions.filter(v => want.has(v.id)) : versions.slice();
}

/**
 * Import versions through a store: its `import` where it has one (the browser store's, which keeps ids and times),
 * else `add` for each, oldest first (any host store can take them so; `at`, `kind`, `name`, `key`, and the rest of
 * what add() takes are passed on). Returns { added, skipped }.
 */
export async function importInto(store, records) {
  if (typeof store.import === 'function') { const r = await store.import(records); return { added: r.added, skipped: r.skipped || 0, kept: r.kept ?? r.added }; }
  let added = 0, skipped = 0;
  for (const v of [...records].sort((a, b) => timeOf(a.at) - timeOf(b.at))) {
    const r = await store.add({ text: v.text, kind: v.kind || 'auto', reason: v.reason, name: v.name, base: v.base, restoredFrom: v.restoredFrom,
      sitting: v.sitting, actor: v.actor ?? null, at: v.at, ...(v.key != null ? { key: v.key } : {}) });
    if (r?.duplicate || r?.unchanged) skipped++; else added++;
  }
  return { added, skipped, kept: added };
}

/**
 * Remove every version of this document: the store's `clear()` where it has one, else each version it may remove.
 * @returns {Promise<{ removed: number, kept: number }>}  `kept`: versions the store marks `removable: false`.
 */
export async function removeAllVersions(store) {
  if (typeof store.clear === 'function') return { removed: await store.clear(), kept: 0 };
  if (typeof store.remove !== 'function') throw new Error('This store can’t remove versions.');
  let removed = 0, kept = 0;
  for (const info of await allVersionInfo(store)) {
    if (info.removable === false) { kept++; continue; }
    try { await store.remove(info.id); removed++; } catch (e) { if (e?.code !== 'not-found') throw e; }
  }
  return { removed, kept };
}

// ---------- Choosing versions to remove ----------

/** The ages "Select automatic versions older than…" offers. */
export const AGE_CHOICES = Object.freeze([
  { id: 'day', label: 'a day', ms: 864e5 }, { id: 'week', label: 'a week', ms: 7 * 864e5 },
  { id: 'month', label: 'a month', ms: 30 * 864e5 }, { id: 'quarter', label: 'three months', ms: 91 * 864e5 }
]);

/** Whether a version may be chosen for removal at all (the store hasn't marked it `removable: false`). */
export const choosable = info => !!info && info.removable !== false;

/**
 * The automatic versions (no name; not saved, restored, or set aside) made before `now - ms`, that may be removed:
 * what "Select automatic versions older than…" chooses. Never the newest version, which the editor compares with.
 * @param {Array<{ id, at, kind, name?, removable? }>} infos  Newest first, as listed.
 */
export function olderAutomatic(infos, ms, { now = Date.now() } = {}) {
  const cut = now - ms;
  const newest = infos.reduce((a, v) => (!a || timeOf(v.at) > timeOf(a.at) ? v : a), null);
  return infos.filter(v => v !== newest && v.kind === 'auto' && !v.name && choosable(v) && timeOf(v.at) < cut);
}

/** A sitting's checkbox: 'all', 'some', or 'none' of its choosable versions chosen. */
export function sittingState(infos, chosen) {
  const ids = infos.filter(choosable).map(v => v.id);
  const n = ids.filter(id => chosen.has(id)).length;
  return !ids.length || !n ? 'none' : n === ids.length ? 'all' : 'some';
}

/** Tick a sitting's checkbox: all of its choosable versions chosen, or, when they all were, none. Returns a new Set. */
export function toggleSitting(infos, chosen) {
  const next = new Set(chosen);
  const all = sittingState(infos, chosen) === 'all';
  for (const v of infos.filter(choosable)) all ? next.delete(v.id) : next.add(v.id);
  return next;
}

const listWords = words => (words.length < 3 ? words.join(' and ') : words.slice(0, -1).join(', ') + ', and ' + words[words.length - 1]);

/**
 * What Remove selected… says before it removes: how many of each kind, the named ones by name, and whether to ask a
 * second time (only when named or saved versions are among them: those were kept on purpose).
 * @param {Array<{ id, at, kind, name?, removable? }>} infos  The versions chosen.
 * @param {{ where?: string, undoable?: boolean, when?: (iso: string) => string, most?: number }} [o]
 * @returns {{ remove: object[], kept: number, counts: object, named: string[], second: boolean, text: string,
 *   secondText: string, yes: string }}
 */
export function removalSummary(infos, { where = 'this browser', undoable = false, when = iso => iso, most = 8 } = {}) {
  const remove = infos.filter(choosable), kept = infos.length - remove.length;
  const counts = {};
  for (const v of remove) { const k = kindLabel(v); counts[k] = (counts[k] || 0) + 1; }
  const order = ['automatic', 'saved', 'restored', 'set aside', 'named'];
  const parts = order.filter(k => counts[k]).map(k => `${counts[k]} ${k}`);
  const namedList = remove.filter(v => v.name).map(v => v.name);
  const quoted = namedList.slice(0, most).map(n => `“${n}”`).concat(namedList.length > most ? [`${namedList.length - most} more`] : []);
  const saved = remove.filter(v => !v.name && v.kind === 'saved');
  const n = remove.length;
  const what = n === 1 ? 'this version' : `these ${n} versions`;
  const text = !n ? 'None of these versions can be removed here.'
    : `Remove ${what} from ${where}? ${n === 1 ? 'It is' : 'They are'} ${listWords(parts)}${quoted.length ? ` (named: ${quoted.join(', ')})` : ''}.` +
      (kept ? ` ${kept} can’t be removed here and will stay.` : '') +
      (undoable ? ' Undo, in this panel, puts them back.' : ' This can’t be undone.') + ' The text in the page stays as it is.';
  const second = !!(namedList.length || saved.length);
  const onPurpose = [namedList.length && `${namedList.length} named (${quoted.join(', ')})`, saved.length && `${saved.length} saved${saved.length <= 3 ? ` (${saved.map(v => when(v.at)).join(', ')})` : ''}`].filter(Boolean);
  const secondText = second ? `${listWords(onPurpose)} ${namedList.length + saved.length === 1 ? 'was' : 'were'} kept on purpose, and pruning would never remove ${namedList.length + saved.length === 1 ? 'it' : 'them'}. Remove ${namedList.length + saved.length === 1 ? 'it' : 'them'} too? Cancel removes nothing.` : '';
  return { remove, kept, counts, named: namedList, second, text, secondText, yes: n === 1 ? 'Remove it' : `Remove ${n} versions` };
}

/**
 * The versions about to be removed, with their texts (and the browser store's idempotency keys), so an Undo can put
 * them back with `import`. Null where the store can't import (removal then can't be undone, and says so first).
 */
export async function keepForUndo(store, infos) {
  if (typeof store.import !== 'function') return null;
  const ids = new Set(infos.map(v => v.id));
  if (typeof store.export === 'function') return (await store.export()).filter(v => ids.has(v.id));
  const out = [];
  for (const info of infos) { try { out.push({ ...info, text: (await store.read(info.id)).text }); } catch { /* gone */ } }
  return out;
}

// ---------- Two tabs of one document ----------

/** This tab's id, kept in sessionStorage so a reload of the tab keeps it (and finds its own recovery copy). */
export function tabId(session = globalThis.sessionStorage, { renew = false } = {}) {
  const k = 'draft-inator:tab';
  try {
    let t = renew ? null : session?.getItem(k);
    if (!t) { t = newId(); session?.setItem(k, t); }
    return t;
  } catch { return newId(); }
}

/** The recovery copy's name under the host's storageKey ("draft:<tab>"), so two tabs never overwrite each other's. */
export const tabDraftName = tab => 'draft:' + tab;

/**
 * The recovery copies kept for a document, from localStorage's keys: this version's per-tab copies
 * (`<storageKey>:draft:<tab>`) and the single copy earlier versions kept (`<storageKey>:draft`, tab null).
 * @param {string[]} keys  Every key in localStorage.
 * @returns {Array<{ name: string, tab: string | null }>}  `name`, under the storageKey.
 */
export function keptDraftNames(keys, storageKey) {
  const out = [];
  const p = storageKey + ':';
  for (const k of keys) {
    if (typeof k !== 'string' || !k.startsWith(p)) continue;
    const rest = k.slice(p.length);
    if (rest === 'draft') out.push({ name: 'draft', tab: null });
    else if (rest.startsWith('draft:') && rest.length > 6) out.push({ name: rest, tab: rest.slice(6) });
  }
  return out;
}

/**
 * Which kept copies to offer when the page opens, and which to forget. A copy whose tab is open now is that tab's,
 * not offered here; one identical to the page's text, or to a newer copy, is forgotten. This tab's own copy (a reload)
 * comes first, then the newest.
 * @param {object} p
 * @param {Array<{ name, tab, draft: { text, base?, at? } }>} p.drafts
 * @param {string} p.given  The page's text as the site gave it.
 * @param {string} p.tab  This tab.
 * @param {Iterable<string>} [p.liveTabs]  Other tabs of this document open now.
 * @returns {{ offer: Array<{ name, tab, draft, changed: boolean }>, forget: string[] }}
 */
export function draftsToOffer({ drafts, given, tab, liveTabs = [] }) {
  const live = new Set(liveTabs);
  live.delete(tab);
  const forget = [], offer = [], seen = new Set();
  const sorted = drafts.filter(d => d?.draft && typeof d.draft.text === 'string' && !(d.tab && live.has(d.tab)))
    .sort((a, b) => (b.tab === tab) - (a.tab === tab) || (b.draft.at || 0) - (a.draft.at || 0));
  for (const d of sorted) {
    if (d.draft.text === given || seen.has(d.draft.text)) { forget.push(d.name); continue; }
    seen.add(d.draft.text);
    offer.push({ ...d, changed: d.draft.base !== undefined && d.draft.base !== given });
  }
  return { offer, forget };
}

/** How often a tab says it's still here, and how long others wait before taking it as gone (ms). A hidden tab's
 * timers may run only once a minute (Chrome throttles them after five minutes in the background), so a tab that last
 * said it was hidden is given longer. */
export const PRESENCE_TIMES = { beat: 2000, expire: 6000, expireHidden: 150000 };

/**
 * The bookkeeping behind tabPresence, with no channel and no clock of its own (so a test can drive it): which other
 * tabs are live, when each was last heard, and when each goes. A tab is gone when it says bye, or when nothing has
 * been heard from it for `expire` ms (`expireHidden` if it last said it was hidden): a tab closed by a crash, a
 * killed process, or a lost bye. A sweep after this tab itself was asleep longer than that (a frozen or suspended
 * page) only starts the clocks again, so the others aren't dropped for this tab's own silence.
 * @param {{ beat?: number, expire?: number, expireHidden?: number }} [times]
 */
export function presenceBook(times = {}) {
  const t = { ...PRESENCE_TIMES, ...times };
  const live = new Map();   // tab → { inst, at, hidden }
  let swept = null;
  return {
    /** Heard from a tab at `at`. True if it is new (it wasn't live). */
    heard(tab, inst, at, hidden = false) {
      const was = live.get(tab);
      live.set(tab, { inst, at, hidden: !!hidden });
      return !was;
    },
    /** A tab said bye. True if that took it away (the bye came from the instance this knows). */
    gone(tab, inst) {
      if (live.get(tab)?.inst !== inst) return false;
      live.delete(tab);
      return true;
    },
    /** Take away the tabs not heard from in time; returns those taken. */
    sweep(at) {
      const asleep = swept != null && at - swept > t.expire;
      swept = at;
      if (asleep) { for (const v of live.values()) v.at = at; return []; }
      const out = [];
      for (const [tab, v] of live) if (at - v.at > (v.hidden ? t.expireHidden : t.expire)) { live.delete(tab); out.push(tab); }
      return out;
    },
    get tabs() { return new Set(live.keys()); },
    get size() { return live.size; }
  };
}

/**
 * Which other tabs of this document are open, by BroadcastChannel: a tab says hello as it opens, and every other tab
 * of the document answers. While open, each tab says it's still here every `beat` ms, and says bye as it goes
 * (pagehide); a tab not heard from in time is taken as gone (presenceBook). `onOther(tab)` is called once, the first
 * time another tab is heard (both tabs hear each other); `onChange(tabs)` each time the set of other tabs changes,
 * a tab coming or going, so a notice can come and go with them. A duplicated tab copies sessionStorage, and so this
 * tab's id: the newcomer hears its own id answered, and `onClash()` gives it a new one.
 * @param {object} p
 * @param {string} p.name  The document (its storageKey or versions key).
 * @param {string} p.tab
 * @param {(tab: string) => void} [p.onOther]
 * @param {(tabs: Set<string>) => void} [p.onChange]
 * @param {() => string} [p.onClash]  Returns the new tab id.
 * @param {Function} [p.Channel]  BroadcastChannel (tests may pass their own).
 * @param {{ beat?: number, expire?: number, expireHidden?: number }} [p.times]  PRESENCE_TIMES by default.
 * @param {() => boolean} [p.hidden]  Whether this tab is hidden now (document.visibilityState by default).
 */
export function tabPresence({ name, tab, onOther = () => {}, onChange = () => {}, onClash = null, Channel = globalThis.BroadcastChannel,
  times = {}, hidden = () => globalThis.document?.visibilityState === 'hidden' }) {
  const t = { ...PRESENCE_TIMES, ...times };
  const book = presenceBook(t);
  const me = { tab, inst: newId() };
  let told = false, ch = null, timer = null;
  if (typeof Channel === 'function') {
    try { ch = new Channel('draft-inator-tabs:' + name); } catch { ch = null; }
  }
  ch?.unref?.();   // Node: an open channel mustn't keep the process alive
  const isHidden = () => { try { return !!hidden(); } catch { return false; } };
  const post = m => { try { ch?.postMessage({ ...m, tab: me.tab, inst: me.inst, hidden: isHidden() }); } catch { /* closed */ } };
  const other = t => { if (told) return; told = true; try { onOther(t); } catch { /* the page's trouble */ } };
  const changed = () => { try { onChange(book.tabs); } catch { /* the page's trouble */ } };
  const heard = m => { if (book.heard(m.tab, m.inst, Date.now(), m.hidden)) changed(); other(m.tab); };
  if (ch) ch.onmessage = e => {
    const m = e.data;
    if (!m || typeof m !== 'object' || m.inst === me.inst || typeof m.tab !== 'string') return;
    if (m.type === 'hello') {
      post({ type: 'here' });
      if (m.tab !== me.tab) heard(m);   // a duplicate of this tab renames itself, then says hello again
    } else if (m.type === 'here') {
      if (m.tab === me.tab) {   // a duplicated tab: this one is the newcomer, and takes a new id
        heard(m);
        me.tab = (onClash && onClash()) || newId();
        post({ type: 'hello' });
        return;
      }
      heard(m);
    } else if (m.type === 'beat') {
      if (m.tab !== me.tab) heard(m);
    } else if (m.type === 'bye') { if (book.gone(m.tab, m.inst)) changed(); }
  };
  const tick = () => { post({ type: 'beat' }); if (book.sweep(Date.now()).length) changed(); };
  const start = () => {
    if (!ch || timer) return;
    timer = setInterval(tick, t.beat);
    timer?.unref?.();
  };
  const stop = () => { if (timer) clearInterval(timer); timer = null; };
  post({ type: 'hello' });
  start();
  return {
    get tab() { return me.tab; },
    /** Other tabs open now (heard, and not gone). */
    get tabs() { return book.tabs; },
    /** Wait a moment for answers, then the other tabs heard. */
    settle(ms = 250) { return new Promise(ok => { setTimeout(() => ok(book.tabs), ch ? ms : 0); }); },
    /** The page is going away (pagehide): say bye and stop beating; hello() again if it comes back (pageshow from
     * the back-forward cache). */
    bye() { post({ type: 'bye' }); stop(); },
    hello() { post({ type: 'hello' }); start(); },
    /** Say it's still here now (on visibilitychange, so others learn at once whether it's hidden). Nothing after
     * bye(): a page going away turns hidden after its pagehide, and must not say it's here again. */
    beat() { if (timer) post({ type: 'beat' }); },
    close() { stop(); try { ch?.close(); } catch { /* closed */ } ch = null; }
  };
}

/** What the editor says while the same document is open in another tab. */
export function otherTabText({ versions = false } = {}) {
  return versions ? 'This page is also open in another tab; changes in both are kept as separate versions.'
    : 'This page is also open in another tab; each tab keeps its own copy of its changes in this browser.';
}

// ---------- The outbox, kept across a reload ----------

/** What of an outbox entry is kept: everything a retry sends unchanged (`at`, `base`, `key`), and its tries. */
export const outboxRecord = e => ({ key: e.key, fields: { ...e.fields }, captured: e.captured, at: e.at, base: e.base ?? null, sitting: e.sitting ?? null, tries: e.tries || 0 });

/**
 * Versions waiting to be sent, kept in IndexedDB (a database of their own, `draft-inator-outbox`, opened only when
 * first used) so they survive a reload and are sent on the next load. For a host's store (a server): the browser
 * store needs no outbox. `versionSender({ persist })` uses it.
 * @param {{ key: string, kv?: object }} p  The document, and the key-value store (tests pass memoryStore()).
 */
export function persistentOutbox({ key, kv } = {}) {
  if (typeof key !== 'string' || !key) throw new TypeError('persistentOutbox({ key }): key must be a non-empty string.');
  const db = kv || indexedDBStore({ name: 'draft-inator-outbox', tables: ['outbox'] });
  return {
    key,
    /** This document's waiting versions, oldest first. */
    async all() {
      return (await db.all('outbox')).filter(r => r.doc === key).sort((a, b) => a.captured - b.captured || String(a.at).localeCompare(String(b.at)))
        .map(({ doc, ...r }) => r);
    },
    put(entry) { return db.put('outbox', entry.key, { doc: key, ...outboxRecord(entry) }); },
    delete(k) { return db.delete('outbox', k); },
    /** Forget this document's waiting versions; with `prefix`, every document whose key starts with it. */
    async clear({ prefix } = {}) {
      const gone = (await db.all('outbox')).filter(r => (prefix != null ? String(r.doc).startsWith(prefix) : r.doc === key));
      for (const r of gone) await db.delete('outbox', r.key);
      return gone.length;
    }
  };
}

// ---------- Export names its version ----------

const utc = iso => new Date(iso).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

/**
 * Which version an export comes from, in words: the newest version when the text is still its text ("the saved
 * version of 2026-12-24 14:02 UTC, “sent out”"), otherwise "unsaved changes" (since the newest version, if any).
 * @param {{ text: string, latest: { id, text, info } | null }} p
 * @returns {{ label: string, unsaved: boolean, id?: string, at?: string, name?: string, kind?: string, since?: string }}
 */
export function versionNote({ text, latest }) {
  const info = latest?.info;
  if (!info) return { label: 'unsaved changes', unsaved: true };
  const when = utc(info.at);
  if (latest.text === text) {
    const kind = kindLabel({ ...info, name: undefined });
    return { label: `the ${kind} version of ${when}${info.name ? `, “${info.name}”` : ''}`, unsaved: false, id: info.id, at: info.at, kind: info.kind, ...(info.name ? { name: info.name } : {}) };
  }
  return { label: `unsaved changes since the version of ${when}`, unsaved: true, since: info.id };
}

/**
 * The Markdown export with a line at the end naming its version, as an HTML comment (Markdown renderers don't show
 * it). `--` in a name is broken up so the comment can't end early.
 */
export function markdownWithVersion(text, note, { at = new Date() } = {}) {
  if (!note) return text;
  const safe = s => String(s).replace(/--/g, '- -');
  const line = `<!-- Exported from draft.inator, ${utc(at)}: ${safe(note.label)}${note.id ? ` (version ${safe(note.id)})` : ''}. -->`;
  return text + (text === '' || text.endsWith('\n') ? '' : '\n') + '\n' + line + '\n';
}
