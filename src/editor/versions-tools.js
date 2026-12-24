// draft.inator: the Versions panel's tools for all of a document's versions: Find in versions (with the words found
// marked in the chosen version's view), Download all versions, Load versions…, and Remove all versions…, and removing
// the versions Find found. Kept apart from versions-panel.js, which places two elements and watches its comparison.
// The pure parts are in versions-extras.js. Plain browser JavaScript; no inline handlers.
import { kindLabel, whenLabel } from './versions.js';
import { searchVersions, findPattern, collectVersions, versionsFile, parseVersionsFile, planLoad, allVersionInfo, removeAllVersions } from './versions-extras.js';

function el(tag, attrs = {}, kids = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') n.textContent = v;
    else if (k === 'class') n.className = v;
    else if (v === true) n.setAttribute(k, '');
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  for (const kid of [].concat(kids)) if (kid) n.append(kid);
  return n;
}
let uid = 0;
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/**
 * @param {object} p
 * @param {object} p.store  The storage interface. Load needs `import` (the browser store's); Remove all needs `clear`
 *   or `remove`; Find and Download need only `list` and `read`.
 * @param {string} p.where  The store's `where` ("this browser", "the site").
 * @param {(info: object) => void} p.select  Shows a version in the panel.
 * @param {() => Promise<void>} p.reload  Lists the versions again.
 * @param {(msg: string) => void} p.say  The panel's status line.
 * @param {() => string} [p.fileName]  Download all versions' file name.
 * @param {(name: string, content: string, type: string) => void} [p.download]
 * @param {string | null} [p.docKey]  The document's key, written in the file and compared on Load.
 * @param {() => string} [p.title]  The document's title, written in the file.
 * @param {() => void} [p.onRemoved]  Versions were removed (the editor checks which is now the newest).
 */
export function createVersionsTools({ store, where, select, reload, say, fileName = () => 'versions.json', download = null, docKey = null, title = () => '', onRemoved = () => {} }) {
  const id = 'di-vt-' + ++uid;
  const here = where === 'this browser' ? 'this browser' : where;
  const fromHere = 'from ' + here;
  const canRemove = typeof store.remove === 'function' || typeof store.clear === 'function';

  // A question in place, with a button to go on and Cancel (Escape cancels). Resolves to whether to go on.
  const askText = el('span');
  const askYes = el('button', { type: 'button', class: 'di-danger' });
  const askNo = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const askBox = el('div', { class: 'di-v-confirm', role: 'group', 'aria-labelledby': id + '-ask', hidden: true }, [askText, el('span', { class: 'di-v-actions' }, [askYes, askNo])]);
  askText.id = id + '-ask';
  let answer = null, askFrom = null;
  function ask(text, yes, { danger = true } = {}) {
    if (answer) answer(false);
    askText.textContent = text; askYes.textContent = yes; askYes.className = danger ? 'di-danger' : 'di-primary';
    askFrom = document.activeElement;
    askBox.hidden = false; askNo.focus();
    return new Promise(ok => { answer = v => { answer = null; askBox.hidden = true; ok(v); }; });
  }
  const done = v => { const back = askFrom; answer?.(v); if (!v && back?.isConnected) back.focus(); };
  askYes.addEventListener('click', () => answer?.(true));
  askNo.addEventListener('click', () => done(false));
  askBox.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } });

  // ---------- Find in versions ----------
  const input = el('input', { type: 'search', id: id + '-q', autocomplete: 'off', spellcheck: 'false' });
  const findButton = el('button', { type: 'submit', class: 'di-quiet', text: 'Find' });
  const stopButton = el('button', { type: 'button', class: 'di-quiet', text: 'Stop', hidden: true });
  const clearButton = el('button', { type: 'button', class: 'di-quiet', text: 'Clear', hidden: true });
  const findStatus = el('p', { class: 'di-v-find-status', role: 'status', 'aria-live': 'polite' });
  const results = el('ul', { class: 'di-v-results', hidden: true });
  const removeFound = el('button', { type: 'button', class: 'di-quiet', hidden: true });
  const nextHit = el('button', { type: 'button', class: 'di-quiet', text: 'Next match', hidden: true });
  const find = el('form', { class: 'di-v-find', role: 'search', 'aria-label': 'Find in versions' }, [
    el('label', { for: input.id, text: 'Find in versions' }),
    el('span', { class: 'di-v-find-row' }, [input, findButton, stopButton, clearButton]),
    findStatus, results, el('div', { class: 'di-v-actions' }, [nextHit, canRemove ? removeFound : null])
  ]);
  let query = '', found = [], searching = null, hitAt = -1, watched = null;

  function resultItem({ info, count, snippet }) {
    const kind = kindLabel(info);
    const b = el('button', { type: 'button', class: 'di-v-item di-v-result', 'data-id': info.id }, [
      el('span', { class: 'di-v-time', text: whenLabel(info.at) }), el('span', { class: 'di-v-kind', text: kind }),
      info.name && el('span', { class: 'di-v-name', text: info.name }), el('span', { class: 'di-v-size', text: plural(count, 'match', 'matches') }),
      el('span', { class: 'di-v-snippet' }, [document.createTextNode(snippet.before), el('mark', { text: snippet.match }), document.createTextNode(snippet.after)])
    ]);
    b.setAttribute('aria-label', `${whenLabel(info.at)} · ${kind}${info.name ? ` · “${info.name}”` : ''} · ${plural(count, 'match', 'matches')}: ${snippet.before}${snippet.match}${snippet.after}`);
    b.addEventListener('click', () => select(info));
    return el('li', {}, [b]);
  }
  async function runFind(q) {
    searching?.abort();
    const ctrl = new AbortController();
    searching = ctrl;
    query = q; found = []; results.replaceChildren(); results.hidden = true; removeFound.hidden = true;
    results.setAttribute('aria-label', `Versions holding “${q}”`);
    stopButton.hidden = false; clearButton.hidden = false;
    findStatus.textContent = 'Searching…';
    rehighlight();
    let read = 0;
    try {
      for await (const r of searchVersions(store, q, { signal: ctrl.signal })) {
        if (ctrl.signal.aborted) return;
        if (r.type === 'match') { found.push(r); results.hidden = false; results.append(resultItem(r)); }
        else { read = r.read; if (r.more) findStatus.textContent = `Searching… ${plural(read, 'version')} read, ${found.length} found.`; }
      }
      if (ctrl.signal.aborted) return;
      findStatus.textContent = found.length ? `${plural(found.length, 'version')} of ${read} hold “${q}”. Choose one to see it, with the words marked.` : `No version holds “${q}” (${plural(read, 'version')} read).`;
      removeFound.textContent = `Remove ${found.length === 1 ? 'this version' : `these ${found.length} versions`}…`;
      removeFound.hidden = !found.length;
    } catch (e) {
      if (!ctrl.signal.aborted) findStatus.textContent = 'The versions couldn’t be searched: ' + (e?.message || e);
    } finally {
      if (searching === ctrl) { searching = null; stopButton.hidden = true; }
    }
  }
  find.addEventListener('submit', e => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) { clearFind(); findStatus.textContent = 'Type a word or phrase to find.'; input.focus(); return; }
    runFind(q);
  });
  stopButton.addEventListener('click', () => {
    searching?.abort(); searching = null; stopButton.hidden = true;
    findStatus.textContent = `Stopped: ${plural(found.length, 'version')} found so far.`;
    removeFound.textContent = `Remove ${found.length === 1 ? 'this version' : `these ${found.length} versions`}…`;
    removeFound.hidden = !found.length;
    input.focus();
  });
  function clearFind() {
    searching?.abort(); searching = null;
    query = ''; found = []; input.value = '';
    results.replaceChildren(); results.hidden = true; removeFound.hidden = true; stopButton.hidden = true; clearButton.hidden = true; nextHit.hidden = true;
    findStatus.textContent = '';
    rehighlight();
  }
  clearButton.addEventListener('click', () => { clearFind(); input.focus(); });
  // Escape in a search box with words in it clears them, rather than closing the panel.
  input.addEventListener('keydown', e => { if (e.key === 'Escape' && (input.value || query)) { e.preventDefault(); e.stopPropagation(); clearFind(); } });

  // The words found, marked in the chosen version's view (the panel's comparison): text nodes only, outside the
  // panel's own labels. A match split by a change mark (part deleted, part kept) isn't marked.
  function unmark(root) {
    for (const m of [...root.querySelectorAll('mark.di-v-hit')]) m.replaceWith(...m.childNodes);
    root.normalize();
  }
  function mark(root) {
    unmark(root);
    hitAt = -1;
    const re = findPattern(query);
    if (!re) { nextHit.hidden = true; return 0; }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => (n.parentElement?.closest('summary, .di-v-flag') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    let count = 0;
    for (const node of nodes) {
      const text = node.nodeValue;
      re.lastIndex = 0;
      let m, last = 0;
      const parts = [];
      while ((m = re.exec(text))) {
        if (!m[0]) { re.lastIndex++; continue; }
        if (m.index > last) parts.push(document.createTextNode(text.slice(last, m.index)));
        parts.push(el('mark', { class: 'di-v-hit', tabindex: '-1', text: m[0] }));
        last = m.index + m[0].length; count++;
      }
      if (!parts.length) continue;
      if (last < text.length) parts.push(document.createTextNode(text.slice(last)));
      node.replaceWith(...parts);
    }
    // A match inside folded, unchanged paragraphs opens them.
    for (const m of root.querySelectorAll('mark.di-v-hit')) m.closest('details')?.setAttribute('open', '');
    nextHit.hidden = count === 0;
    return count;
  }
  let observer = null, marking = false;
  function rehighlight() {
    if (!watched || marking) return;
    marking = true;
    try {
      const n = mark(watched);
      nextHit.textContent = `Next match (${n} in this view)`;
    } finally { observer?.takeRecords(); marking = false; }
  }
  nextHit.addEventListener('click', () => {
    const all = watched ? [...watched.querySelectorAll('mark.di-v-hit')] : [];
    if (!all.length) { say('No matches in this view.'); return; }
    hitAt = (hitAt + 1) % all.length;
    all[hitAt].focus(); all[hitAt].scrollIntoView?.({ block: 'center' });
    say(`Match ${hitAt + 1} of ${all.length} for “${query}” in this view.`);
  });
  removeFound.addEventListener('click', async () => {
    const list = found.map(r => r.info).filter(v => v.removable !== false);
    if (!list.length) { say('None of these versions can be removed here.'); return; }
    const named = list.filter(v => v.name);
    if (!await ask(`Remove the ${plural(list.length, 'version')} holding “${query}” ${fromHere}? They can’t be brought back.`, 'Remove them')) return;
    if (named.length && !await ask(`${named.length === list.length ? (list.length === 1 ? 'It has' : 'They all have') : named.length === 1 ? 'One of them has' : `${named.length} of them have`} a name (${named.slice(0, 3).map(v => `“${v.name}”`).join(', ')}${named.length > 3 ? ', …' : ''}). Remove ${named.length === 1 ? 'it' : 'those'} too?`, 'Remove named ones too')) { say('Nothing removed.'); return; }
    let removed = 0;
    try {
      for (const v of list) {
        try { await store.remove(v.id); removed++; } catch (e) { if (e?.code !== 'not-found') throw e; }
      }
    } catch (e) { say(`${plural(removed, 'version')} removed; then: ` + (e?.message || e)); }
    onRemoved();
    const q = query;
    await reload();
    say(`${plural(removed, 'version')} removed ${fromHere}. The text in the page, its Undo history, and its recovery copy may still hold “${q}”: change the text, then reload the page to clear Undo.`);
    runFind(q);
    input.focus();
  });

  // ---------- Download, Load, and Remove all ----------
  const downloadButton = el('button', { type: 'button', class: 'di-quiet', text: 'Download all versions', hidden: !download });
  const loadButton = el('button', { type: 'button', class: 'di-quiet', text: 'Load versions…', hidden: typeof store.import !== 'function' });
  const removeAll = el('button', { type: 'button', class: 'di-quiet di-danger', text: 'Remove all versions…', hidden: !canRemove });
  const fileInput = el('input', { type: 'file', accept: '.json,application/json', hidden: true, tabindex: '-1', 'aria-hidden': 'true' });
  const manage = el('div', { class: 'di-v-manage', role: 'group', 'aria-labelledby': id + '-m' }, [
    el('h3', { id: id + '-m', text: 'All versions of this document' }),
    el('div', { class: 'di-v-actions' }, [downloadButton, loadButton, removeAll]), fileInput
  ]);

  downloadButton.addEventListener('click', async () => {
    downloadButton.disabled = true;
    try {
      const versions = await collectVersions(store);
      if (!versions.length) { say('No versions to download yet.'); return; }
      const name = fileName();
      download(name, JSON.stringify(versionsFile({ key: docKey, title: title(), versions }), null, 1), 'application/json;charset=utf-8');
      say(`Downloaded ${plural(versions.length, 'version')} as ${name}. Load versions… brings them back, here or in another browser.`);
    } catch (e) { say('The versions couldn’t be downloaded: ' + (e?.message || e)); }
    finally { downloadButton.disabled = false; }
  });
  loadButton.addEventListener('click', () => { fileInput.value = ''; fileInput.click(); });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    let parsed;
    try { parsed = parseVersionsFile(await file.text()); }
    catch (e) { say(e?.message || String(e)); loadButton.focus(); return; }
    let plan;
    try { plan = planLoad(await collectVersions(store), parsed.versions); }
    catch (e) { say('The versions here couldn’t be read: ' + (e?.message || e)); loadButton.focus(); return; }
    const bad = parsed.invalid ? ` ${plural(parsed.invalid, 'version')} in it can’t be read and ${parsed.invalid === 1 ? 'is' : 'are'} left out.` : '';
    if (!plan.add.length) { say(`Nothing to load: ${parsed.versions.length ? (parsed.versions.length === 1 ? 'the version' : `all ${parsed.versions.length} versions`) + ' in that file ' + (parsed.versions.length === 1 ? 'is' : 'are') + ' already here.' : 'that file holds no versions.'}${bad}`); loadButton.focus(); return; }
    const other = parsed.key && docKey && parsed.key !== docKey ? ` It was downloaded from another document (${parsed.title ? `“${parsed.title}”, ` : ''}${parsed.key}).` : '';
    const n = plan.skip.length;
    const skip = n ? ` ${n} ${n === 1 ? 'is' : 'are'} already here and skipped.` : '';
    if (!await ask(`Load ${plural(plan.add.length, 'version')} from ${file.name} into ${here}?${skip}${bad}${other} Nothing here is replaced.`, 'Load them', { danger: !!other })) { say('Nothing loaded.'); return; }
    try {
      const r = await store.import(plan.add);
      await reload();
      const thinned = r.added - r.kept;
      say(`Loaded ${plural(r.added, 'version')}${r.skipped ? ` (${r.skipped} skipped)` : ''}.` + (thinned > 0 ? ` ${plural(thinned, 'older automatic version')} ${thinned === 1 ? 'was' : 'were'} thinned by the usual pruning.` : ''));
    } catch (e) { say('Not loaded: ' + (e?.message || e)); }
    loadButton.focus();
  });
  removeAll.addEventListener('click', async () => {
    let all;
    try { all = await allVersionInfo(store); } catch (e) { say('The versions couldn’t be read: ' + (e?.message || e)); return; }
    if (!all.length) { say('No versions to remove.'); return; }
    const named = all.filter(v => v.name);
    const fixed = all.filter(v => v.removable === false).length;
    if (!await ask(`Remove all ${plural(all.length, 'version')} of this document ${fromHere}? They can’t be brought back. The text in the page stays as it is.` + (fixed ? ` ${fixed} can’t be removed here and will stay.` : ''), 'Remove all')) return;
    if (named.length && !await ask(`${named.length === all.length ? (all.length === 1 ? 'It has' : 'They all have') : named.length === 1 ? 'One of them has' : `${named.length} of them have`} a name (${named.slice(0, 3).map(v => `“${v.name}”`).join(', ')}${named.length > 3 ? ', …' : ''}), and pruning would never have removed ${named.length === 1 ? 'it' : 'them'}. Remove ${named.length === 1 ? 'it' : 'those'} too? Cancel keeps every version.`, 'Remove named ones too')) { say('Nothing removed.'); return; }
    try {
      const r = await removeAllVersions(store);
      onRemoved();
      clearFind();
      await reload();
      say(`${plural(r.removed, 'version')} removed ${fromHere}.` + (r.kept ? ` ${r.kept} couldn’t be removed here.` : ''));
    } catch (e) { onRemoved(); await reload(); say('Not all removed: ' + (e?.message || e)); }
    removeAll.focus();
  });

  return {
    /** The Find in versions form, for the top of the panel. */
    find,
    /** Download, Load, Remove all, and the question they ask, for the foot of the list. */
    manage: el('div', {}, [manage, askBox]),
    get query() { return query; },
    /** Mark the words found in this element (the comparison) now and whenever it is drawn again. */
    watch(root) {
      watched = root;
      observer?.disconnect();
      if (typeof MutationObserver === 'function') {
        observer = new MutationObserver(() => rehighlight());
        observer.observe(root, { childList: true, subtree: true, characterData: true });
      }
      rehighlight();
    },
    /** The panel is closing: stop a search and any question. */
    stop() { searching?.abort(); answer?.(false); }
  };
}
