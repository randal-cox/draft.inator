/* draft.inator: cues the writer confirms (issue #122). A citation's cue: tells anyone reading the file which work it
   is ("Bell 1992"). The Cite block keeps the cue a marker has: equal to the work's description (DRAFT_WORKS[].note), it
   is the generated cue; different, it is the writer's own. When the description would read differently, draft
   suggests it, and nothing changes until the writer chooses Use or Keep mine. This file finds those suggestions in a
   whole article, applies the ones the writer accepts, refreshes generated cues when a work's description changes
   while the page is open, resolves DOIs typed by hand into readable cues (from the site's citation cache, or a
   lookup the host turns on), and draws the review dialog. No page marker records which cues are generated: the
   comparison is enough, and Keep mine is remembered in this browser, never in the page. Plain browser JavaScript. */
import { codeFinder } from './code.js';
import { citationContext } from './importer.js';

/** The name of one suggestion, for remembering Keep mine: its work, the cue it has, and the cue suggested. */
export function cueKey(s) { return JSON.stringify([s.work, s.own, s.suggested]); }

/**
 * The writer's Keep mine choices, in this browser's storage (not in the page), so the same suggestion isn't offered
 * again for that work and that cue. A new suggestion (the work's description changed again) is offered afresh.
 * @param {Storage | null} [storage]  Default: localStorage, when it works; otherwise only while the page is open.
 * @param {string} [name]  The storage key.
 * @returns {{ has(key: string): boolean, add(key: string): void, clear(): void }}
 */
export function keptCues(storage = (typeof localStorage !== 'undefined' ? localStorage : null), name = 'draft-inator:cues-kept') {
  // The storage is the record when it works (another tab, or clearing it, is seen at once); memory otherwise.
  let mem = new Set();
  const read = () => {
    try { const v = storage && JSON.parse(storage.getItem(name) || '[]'); if (Array.isArray(v)) mem = new Set(v); } catch { /* memory only */ }
    return mem;
  };
  const unsaved = new Set();   // kept while the page is open when storage refuses to take them
  const write = () => { try { storage.setItem(name, JSON.stringify([...mem].slice(-500))); return true; } catch { return false; } };
  return {
    has: k => read().has(k) || unsaved.has(k),
    add: k => { read().add(k); if (!write()) unsaved.add(k); },
    clear: () => { mem = new Set(); unsaved.clear(); try { storage?.removeItem(name); } catch { /* nothing kept */ } }
  };
}

// Every citation marker outside code, read by the block: { start, end, raw, data }.
function markers(text, cite) {
  const inCode = codeFinder(text), out = [];
  for (const m of text.matchAll(new RegExp(cite.pattern.source, 'g'))) {
    if (inCode(m.index)) continue;
    out.push({ start: m.index, end: m.index + m[0].length, raw: m[0], data: cite.fromBlock(m) });
  }
  return out;
}

/**
 * Every citation in the article with a suggested cue: its work is described, and the description differs from the cue
 * the marker has (its own words, or none). Those the writer kept (`kept`) are left out.
 * @param {string} text
 * @param {{ cite: object, block: object, kept?: { has(key): boolean } }} env  The Cite block's component and
 *   window.DRAFT_CITATION.
 * @returns {Array<{ key, work, own, suggested, start, end, raw, item }>}  `own` is '' when the marker has no cue;
 *   `item` is the work's place in the marker.
 */
export function cueSuggestions(text, { cite, block, kept = null }) {
  const out = [];
  for (const m of markers(text, cite)) {
    m.data.items.forEach((it, item) => {
      const s = block.suggestion(it);
      if (!s) return;
      const one = { ...s, start: m.start, end: m.end, raw: m.raw, item };
      one.key = cueKey(one);
      if (!kept?.has(one.key)) out.push(one);
    });
  }
  return out;
}

// Rewrite markers: for each marker, change(items) sets the cues it should have; returns the new text and the one
// stretch that changed (so it can be one undoable step), or null when nothing did.
function rewrite(text, cite, change) {
  let next = text, count = 0;
  for (const m of markers(text, cite).reverse()) {
    const n = change(m);
    if (!n) continue;
    const out = cite.toBlock(m.data);
    if (out === m.raw) continue;
    next = next.slice(0, m.start) + out + next.slice(m.end);
    count += n;
  }
  if (next === text) return null;
  let a = 0; while (a < text.length && text[a] === next[a]) a++;
  let b = 0; while (b < text.length - a && b < next.length - a && text[text.length - 1 - b] === next[next.length - 1 - b]) b++;
  return { text: next, start: a, end: text.length - b, insert: next.slice(a, next.length - b), count };
}

/**
 * The suggestions worth a bar above the text: those for works with news this session (`news`, a set of work ids:
 * descriptions that changed, works described for the first time, DOIs resolved). A cue that merely differs from its
 * work's description is no news: older pages have many, and Tools → Check cues… lists them all.
 * @param {Array<{ work: string }>} list  From cueSuggestions.
 * @param {Set<string> | string[]} news
 */
export function newsworthy(list, news) {
  const ids = news instanceof Set ? news : new Set(news || []);
  return (list || []).filter(s => ids.has(s.work));
}

/**
 * Apply the suggestions the writer accepted (Use, Use all): each named citation's cue becomes the suggested one, and
 * nothing else in its marker changes. A suggestion whose marker has changed since it was found is skipped.
 * @returns {null | { text, start, end, insert, count }}  The new text, and the stretch to replace with `insert`.
 */
export function applyCues(text, list, { cite }) {
  const wanted = new Map();
  for (const s of list) wanted.set(s.start + ':' + s.item, s);
  return rewrite(text, cite, m => {
    let n = 0;
    m.data.items.forEach((it, i) => {
      const s = wanted.get(m.start + ':' + i);
      if (!s || m.raw !== s.raw || it.work !== s.work) return;
      it.cue = s.suggested; it.note = ''; n++;
    });
    return n;
  });
}

/**
 * The site's description of works changed while the page is open (window.DRAFT_CITATION.updateWorks returned these
 * changes): every cue that was the generated one (equal to the old description) becomes the new one. Cues that
 * differ are the writer's own and stay; the editor offers the new description for them instead.
 * @param {Array<{ id, was, now }>} changes
 * @returns {null | { text, start, end, insert, count }}
 */
export function refreshCues(text, changes, { cite }) {
  const by = new Map(changes.filter(c => c.was && c.now && c.was !== c.now).map(c => [c.id, c]));
  if (!by.size) return null;
  return rewrite(text, cite, m => {
    let n = 0;
    m.data.items.forEach(it => {
      const c = by.get(it.work), own = it.cue || it.note;
      const same = it.written && it.written.replace(/^local:/, '') === it.work;
      if (c && same && own === c.was) { it.cue = c.now; it.note = ''; n++; }
    });
    return n;
  });
}

const DOI = /^(?:doi:|https?:\/\/(?:dx\.)?doi\.org\/)?(10\.\d{4,9}\/\S+)$/i;
/** The DOI in a work's id as written in a marker (doi:10.5555/12345678, 10.5555/12345678, or a doi.org address). */
export function doiOf(id) { const m = DOI.exec(String(id || '')); return m ? m[1] : null; }

/** The works cited by DOI that the site doesn't describe yet (no DRAFT_WORKS entry): each id once, in order. */
export function undescribedDois(text, { cite, block }) {
  const seen = new Set();
  for (const m of markers(text, cite)) for (const it of m.data.items) if (it.work && doiOf(it.work) && !block.note(it.work)) seen.add(it.work);
  return [...seen];
}

/** A short description of a record, as the works list writes them ("Doe 2021", "Doe & Roe 2021", "Doe et al. 2021"),
 * for when the host gives no describe(). */
export function noteFor(r) {
  const names = (r?.authors || []).map(a => a.family || a.literal).filter(Boolean);
  const who = names.length > 2 ? names[0] + ' et al.' : names.join(' & ') || r?.title || '';
  return who ? `${who} ${r?.issued?.[0] ?? 'n.d.'}` : '';
}

const sameDoi = (x, doi) => {
  const v = typeof x === 'string' ? x : x && (x.scheme ? `${x.scheme}:${x.value}` : x.value);
  return doiOf(v)?.toLowerCase() === doi.toLowerCase();
};
/** The record in a citation cache that a DOI names: by id, or by its identifiers. */
export function recordForDoi(cache, id) {
  const doi = doiOf(id);
  if (!doi) return null;
  return (cache?.records || []).find(r => r.id === id || sameDoi(r.id, doi) || (r.identifiers || []).some(x => sameDoi(x, doi))) || null;
}

/**
 * A DOI typed in a marker, resolved to a work with a readable cue: first from the site's citation cache (offline),
 * then, only if the host turned it on, from `lookup` (a network lookup, through cite.inator). The result is a
 * suggestion: the editor adds the work to its list, and the writer confirms the cue.
 * @param {string} id  The work's id as written (doi:10.5555/12345678).
 * @param {{ cache?: object, describe?: Function, lookup?: (id: string) => Promise<object | null> }} how
 * @returns {Promise<null | { id, note, title, record, from: 'cache' | 'lookup' }>}
 */
export async function resolveDoi(id, { cache = null, describe = null, lookup = null } = {}) {
  const say = (record, c) => {
    let note = '';
    try { note = describe ? describe(id, c) || '' : ''; } catch { note = ''; }
    if (!note || note === id) note = noteFor(record);
    return note || null;
  };
  const local = recordForDoi(cache, id);
  if (local && local.state !== 'unresolved') {
    const note = say(local, cache);
    if (note) return { id, note, title: local.title || '', record: local, from: 'cache' };
  }
  if (!lookup) return null;
  const record = await lookup(id);
  if (!record) return null;
  const note = say(record, { schema: 'citation-inator.cache.v1', records: [record] });
  return note ? { id, note, title: record.title || '', record, from: 'lookup' } : null;
}

/**
 * A `lookup` for resolveDoi from cite.inator's browser enrichment (createBrowserEnrichment, in
 * citation-import.mjs): one DOI at a time, from Crossref, rate-limited and cached by cite.inator. The host's Content
 * Security Policy must allow api.crossref.org (connect-src).
 */
export function lookupWith(enrichment) {
  return async id => {
    const doi = doiOf(id);
    if (!doi) return null;
    const r = await enrichment.lookup({}, { identifier: 'doi:' + doi });
    return r?.candidates?.[0] || null;
  };
}

// ---------- The dialog ----------

/**
 * The cues to check, across the article: each citation with a suggested cue, in its sentence, with Use and Keep
 * mine, and Use all and Keep all. `editor`: { el, root, getText, replace(start, end, text), announce, focus, cite,
 * block, kept, used(list), always }: `always` opens it even when there is nothing to check (Tools → Check cues…).
 */
export function openCueReview(editor) {
  const { el, root, cite, block, kept } = editor;
  let items = [];
  const live = el('p', { class: 'di-sr', role: 'status', 'aria-live': 'polite' });
  const say = m => { live.textContent = ''; setTimeout(() => { live.textContent = m; }, 30); };
  const heading = el('h2', { id: 'di-cue-title', text: 'Check cues' });
  const intro = el('p', { id: 'di-cue-intro', class: 'di-cap-intro' });
  const list = el('div', { class: 'di-cap-list' });
  const useAll = el('button', { type: 'button', class: 'di-primary', text: 'Use all' });
  const keepAll = el('button', { type: 'button', class: 'di-quiet', text: 'Keep all' });
  const closeB = el('button', { type: 'button', class: 'di-quiet', text: 'Close' });
  const dlg = el('dialog', { class: 'di-dialog di-cap-dialog di-cue-dialog', 'aria-labelledby': 'di-cue-title', 'aria-describedby': 'di-cue-intro' },
    [heading, intro, list, live, el('div', { class: 'di-actions di-cap-actions' }, [closeB, keepAll, useAll])]);
  const finish = () => { dlg.close(); dlg.remove(); editor.changed?.(); editor.focus(); };
  closeB.addEventListener('click', finish);
  dlg.addEventListener('cancel', e => { e.preventDefault(); finish(); });
  const read = () => cueSuggestions(editor.getText(), { cite, block, kept });
  const name = s => (s.own ? `“${s.own}”` : 'no cue');

  // The edit goes into the text box itself, so the dialog steps aside for it (a modal dialog makes the text inert),
  // and comes back with what is left.
  function apply(chosen, focusIndex) {
    const text = editor.getText(), r = applyCues(text, chosen, { cite });
    dlg.close();
    if (r) { editor.replace(r.start, r.end, r.insert); editor.used?.(chosen); }
    draw();
    if (items.length) { dlg.showModal(); focusAt(focusIndex); } else { dlg.remove(); editor.changed?.(); editor.focus(); }
    return r ? r.count : 0;
  }
  function focusAt(i) {
    const boxes = list.querySelectorAll('[data-key]');
    const box = boxes[Math.min(i || 0, boxes.length - 1)];
    (box?.querySelector('.di-cue-use') || useAll).focus();
  }
  function draw() {
    items = read();
    const n = items.length;
    intro.textContent = n
      ? `The site describes ${n === 1 ? 'this work' : 'these works'} differently from the cue in the text. A cue tells anyone reading the file which work a citation is; readers see it only while the work is unresolved. Use writes the suggestion; Keep mine leaves your cue, and it won’t be suggested again. Nothing changes until you choose.`
      : 'No citation has a suggested cue: each cue matches how the site describes its work, or you chose to keep it.';
    useAll.hidden = keepAll.hidden = n < 2;
    useAll.textContent = `Use all ${n}`; keepAll.textContent = `Keep all ${n}`;
    list.replaceChildren(...items.map((s, i) => card(s, i, n)));
  }
  function card(s, i, n) {
    const id = 'di-cue-' + i, text = editor.getText();
    const box = el('fieldset', { class: 'di-cap-item di-cue-item', 'data-key': s.key });
    box.append(el('legend', { text: `${s.suggested} (${i + 1} of ${n})` }));
    const { before, after } = citationContext(text, s.start, s.end);
    const quote = el('p', { class: 'di-import-context' }, [document.createTextNode(before), el('mark', { text: s.raw }), document.createTextNode(after)]);
    const lines = el('dl', { class: 'di-cue-pair', id: id + '-pair' }, [
      el('dt', { text: 'Yours' }), el('dd', { text: s.own ? `“${s.own}”` : 'No cue yet' }),
      el('dt', { text: 'Suggested' }), el('dd', { text: `“${s.suggested}”` })]);
    const keepB = el('button', { type: 'button', class: 'di-quiet di-cue-keep', text: 'Keep mine', 'aria-label': `Keep ${name(s)} for ${s.suggested}`, 'aria-describedby': id + '-pair' });
    const useB = el('button', { type: 'button', class: 'di-primary di-cue-use', text: 'Use', 'aria-label': `Use “${s.suggested}”`, 'aria-describedby': id + '-pair' });
    keepB.addEventListener('click', () => {
      kept.add(s.key); draw(); say(`Kept ${name(s)}.`);
      if (items.length) focusAt(i); else { finish(); editor.announce('Cues checked.'); }
    });
    useB.addEventListener('click', () => { apply([s], i); editor.announce(`Cue: ${s.suggested}. Undo takes it back.`); });
    box.append(quote, lines, el('div', { class: 'di-actions di-cap-buttons' }, [keepB, useB]));
    return box;
  }
  useAll.addEventListener('click', () => {
    const k = apply(items.slice(), 0);
    editor.announce(`${k} cue${k === 1 ? '' : 's'} changed. Undo takes ${k === 1 ? 'it' : 'them'} back.`);
  });
  keepAll.addEventListener('click', () => {
    const k = items.length;
    for (const s of items) kept.add(s.key);
    finish(); editor.announce(`Kept ${k} cue${k === 1 ? '' : 's'} as written.`);
  });

  draw();
  // From the bar, there is always something to check; from Tools → Check cues… (`always`), the dialog opens even with
  // nothing, and says so.
  if (!items.length && !editor.always) { editor.announce('No cues to check.'); return null; }
  root.append(dlg); dlg.showModal();
  if (items.length) focusAt(0); else closeB.focus();
  return dlg;
}
