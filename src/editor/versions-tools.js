// draft.inator: the Versions panel's tools for all of a document's versions: Find in versions (with the words found
// marked in the chosen version's view), Select (checkboxes per version and per sitting, "Select automatic versions
// older than…", and selecting the versions Find found) with Remove selected… and its Undo, Download all versions,
// Load versions…, and, under More, Remove all versions…. Kept apart from versions-panel.js, which places two elements and watches its comparison.
// The pure parts are in versions-extras.js. Plain browser JavaScript; no inline handlers.
import { kindLabel, whenLabel } from './versions.js';
import { compileFind } from './edit-menu.js';
import { searchVersions, findPattern, collectVersions, versionsFile, parseVersionsFile, planLoad, allVersionInfo, removeAllVersions, AGE_CHOICES, olderAutomatic, sittingState, toggleSitting, removalSummary, keepForUndo, choosable } from './versions-extras.js';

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
 * @param {() => void} [p.redraw]  Draws the list again (Select shows or hides its checkboxes).
 * @param {() => object[]} [p.shown]  The versions the list shows now.
 * @param {boolean} [p.findOnDemand]  The editor's Find bar drives Find in versions (its All versions scope): the
 *   panel shows only what it found, and hides it with Close.
 * @param {() => void} [p.onFindClosed]  The versions found were closed.
 * @param {number} [p.undoFor]  How long a removal can be undone, in ms (where the store can import).
 */
export function createVersionsTools({ store, where, select, reload, say, fileName = () => 'versions.json', download = null, docKey = null, title = () => '', onRemoved = () => {}, redraw = () => {}, shown = () => [], findOnDemand = false, undoFor = 30000, onFindClosed = () => {} }) {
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
  // The question appears just after `near` (the bar or group that asked), so it is where the writer is looking.
  function ask(text, yes, { danger = true, near = null } = {}) {
    if (answer) answer(false);
    askText.textContent = text; askYes.textContent = yes; askYes.className = danger ? 'di-danger' : 'di-primary';
    askFrom = document.activeElement;
    if (near && near.nextSibling !== askBox) near.after(askBox);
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
  const closeFind = el('button', { type: 'button', class: 'di-quiet', text: 'Close', hidden: !findOnDemand, 'aria-label': 'Close the versions found' });
  // Its own Match case and Regular expression, for a page without the Edit menu's Find bar (which drives it otherwise).
  const caseBox = el('input', { type: 'checkbox', id: id + '-case' });
  const regexBox = el('input', { type: 'checkbox', id: id + '-re' });
  const ownRow = el('div', { class: 'di-v-find-own', hidden: findOnDemand }, [
    el('label', { for: input.id, text: 'Find in versions' }),
    el('span', { class: 'di-v-find-row' }, [input, findButton]),
    el('span', { class: 'di-v-find-row' }, [el('label', { for: caseBox.id }, [caseBox, document.createTextNode(' Match case')]),
      el('label', { for: regexBox.id, title: 'Regular expression' }, [regexBox, document.createTextNode(' .* Regular expression')])])
  ]);
  const heading = el('p', { class: 'di-v-find-head', hidden: !findOnDemand, text: 'Found in versions' });
  const find = el('form', { class: 'di-v-find', role: 'search', 'aria-label': 'Find in versions', hidden: findOnDemand }, [
    ownRow, heading, el('span', { class: 'di-v-find-row' }, [stopButton, clearButton, closeFind]),
    findStatus, results, el('div', { class: 'di-v-actions' }, [nextHit, canRemove ? removeFound : null])
  ]);
  let query = '', found = [], searching = null, hitAt = -1, watched = null, compiled = null, described = '';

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
  // `how`: compileFind's result (match case, whole word, regular expression); a plain search without it.
  async function runFind(q, how = null) {
    searching?.abort();
    const ctrl = new AbortController();
    searching = ctrl;
    compiled = how?.re ? how : null;
    described = compiled?.regex ? `match /${q}/` : `hold “${q}”`;
    query = q; found = []; results.replaceChildren(); results.hidden = true; removeFound.hidden = true;
    find.hidden = false;
    results.setAttribute('aria-label', `Versions that ${described}`);
    stopButton.hidden = false; clearButton.hidden = findOnDemand;
    findStatus.textContent = 'Searching…';
    rehighlight();
    let read = 0, slow = 0;
    try {
      for await (const r of searchVersions(store, q, { signal: ctrl.signal, compiled })) {
        if (ctrl.signal.aborted) return;
        if (r.type === 'match') { found.push(r); results.hidden = false; results.append(resultItem(r)); }
        else { read = r.read; slow = r.slow || 0; if (r.more) findStatus.textContent = `Searching… ${plural(read, 'version')} read, ${found.length} found.`; }
      }
      if (ctrl.signal.aborted) return;
      const tooSlow = slow ? ` The pattern took too long on ${plural(slow, 'version')} (over 200 ms each), so ${slow === 1 ? 'it was' : 'they were'} searched only in part: try a simpler pattern.` : '';
      findStatus.textContent = (found.length ? `${plural(found.length, 'version')} of ${read} ${described.replace(/^hold /, found.length === 1 ? 'holds ' : 'hold ').replace(/^match /, found.length === 1 ? 'matches ' : 'match ')}. Choose one to see it, with the words marked.` : `No version ${described.replace(/^hold /, 'holds ').replace(/^match /, 'matches ')} (${plural(read, 'version')} read).`) + tooSlow;
      foundLabel();
    } catch (e) {
      if (!ctrl.signal.aborted) findStatus.textContent = 'The versions couldn’t be searched: ' + (e?.message || e);
    } finally {
      if (searching === ctrl) { searching = null; stopButton.hidden = true; }
    }
  }
  find.addEventListener('submit', e => {
    e.preventDefault();
    const q = regexBox.checked ? input.value : input.value.trim();
    if (!q) { clearFind(); findStatus.textContent = 'Type a word or phrase to find.'; input.focus(); return; }
    const how = compileFind(q, { matchCase: caseBox.checked, regex: regexBox.checked });
    if (how.error) { findStatus.textContent = how.error; input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
    input.removeAttribute('aria-invalid');
    runFind(q, caseBox.checked || regexBox.checked ? how : null);
  });
  stopButton.addEventListener('click', () => {
    searching?.abort(); searching = null; stopButton.hidden = true;
    findStatus.textContent = `Stopped: ${plural(found.length, 'version')} found so far.`;
    foundLabel();
    (ownRow.hidden ? closeFind : input).focus();
  });
  function clearFind() {
    searching?.abort(); searching = null;
    query = ''; found = []; input.value = ''; compiled = null;
    if (findOnDemand) find.hidden = true;
    results.replaceChildren(); results.hidden = true; removeFound.hidden = true; stopButton.hidden = true; clearButton.hidden = true; nextHit.hidden = true;
    findStatus.textContent = '';
    rehighlight();
  }
  clearButton.addEventListener('click', () => { clearFind(); input.focus(); });
  // Opened from Edit → Find in versions…, the search hides again with Close (or Escape in an empty box).
  function hideFind() { clearFind(); find.hidden = true; input.removeAttribute('aria-invalid'); say('Find in versions closed.'); onFindClosed(); }
  closeFind.addEventListener('click', () => { hideFind(); selectToggle.focus(); });
  // Escape in a search box with words in it clears them, rather than closing the panel.
  input.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (input.value || query) { e.preventDefault(); e.stopPropagation(); clearFind(); }
    else if (findOnDemand) { e.preventDefault(); e.stopPropagation(); hideFind(); selectToggle.focus(); }
  });

  // The words found, marked in the chosen version's view (the panel's comparison): text nodes only, outside the
  // panel's own labels. A match split by a change mark (part deleted, part kept) isn't marked.
  function unmark(root) {
    for (const m of [...root.querySelectorAll('mark.di-v-hit')]) m.replaceWith(...m.childNodes);
    root.normalize();
  }
  function mark(root) {
    unmark(root);
    hitAt = -1;
    const re = compiled ? new RegExp(compiled.re.source, compiled.re.flags) : findPattern(query);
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
  // The versions found can be selected (all, or those that may be removed), then removed with Remove selected….
  function foundLabel() {
    const n = found.filter(r => choosable(r.info)).length;
    removeFound.textContent = n === 1 ? 'Select the version found' : `Select the ${n} versions found`;
    removeFound.hidden = !canRemove || !n;
  }
  removeFound.addEventListener('click', () => {
    const list = found.map(r => r.info).filter(choosable);
    if (!list.length) { say('None of these versions can be removed here.'); return; }
    for (const v of list) { chosen.set(v.id, v); }
    setSelecting(true);
    say(`${plural(list.length, 'version')} holding “${query}” selected (${chosen.size} in all). Remove selected… removes them; you can untick any first.`);
    removeChosen.focus();
  });

  // ---------- Select, and Remove selected ----------
  const chosen = new Map();   // id → VersionInfo
  let selecting = false;
  const selectToggle = el('button', { type: 'button', class: 'di-quiet', 'aria-pressed': 'false', text: 'Select', hidden: !canRemove });
  const chosenCount = el('span', { class: 'di-v-chosen', role: 'status', 'aria-live': 'polite' });
  const ageSelect = el('select', { id: id + '-age' }, AGE_CHOICES.map(a => el('option', { value: a.id, text: a.label })));
  ageSelect.value = 'week';
  const ageButton = el('button', { type: 'button', class: 'di-quiet', text: 'Select' });
  const noneButton = el('button', { type: 'button', class: 'di-quiet', text: 'Select none' });
  const removeChosen = el('button', { type: 'button', class: 'di-danger', text: 'Remove selected…', disabled: true });
  const selectTools = el('div', { class: 'di-v-select-tools', role: 'group', 'aria-label': 'Select versions to remove', hidden: true }, [
    el('p', { class: 'di-v-age' }, [el('label', { for: ageSelect.id, text: 'Select automatic versions older than ' }), ageSelect, ageButton]),
    el('div', { class: 'di-v-actions' }, [chosenCount, noneButton, removeChosen])
  ]);
  const selectBar = el('div', { class: 'di-v-select' }, [el('div', { class: 'di-v-actions' }, [selectToggle]), selectTools]);
  const undoText = el('span', { role: 'status', 'aria-live': 'polite' });
  const undoButton = el('button', { type: 'button', class: 'di-quiet', text: 'Undo' });
  const undoBar = el('div', { class: 'di-v-undo', hidden: true }, [undoText, undoButton]);
  let undoRecords = null, undoTimer = null;

  function counted() {
    const n = chosen.size;
    chosenCount.textContent = n ? `${plural(n, 'version')} selected` : 'None selected';
    removeChosen.disabled = !n;
    removeChosen.textContent = n ? `Remove ${n === 1 ? 'the selected version' : `${n} selected`}…` : 'Remove selected…';
  }
  function setSelecting(on) {
    selecting = on;
    selectToggle.setAttribute('aria-pressed', String(on));
    selectToggle.textContent = on ? 'Done selecting' : 'Select';
    selectTools.hidden = !on;
    if (!on) chosen.clear();
    counted();
    redraw();
  }
  selectToggle.addEventListener('click', () => {
    setSelecting(!selecting);
    say(selecting ? 'Select: tick versions, or a whole sitting, then Remove selected….' : 'Selection cleared.');
  });
  noneButton.addEventListener('click', () => { chosen.clear(); counted(); redraw(); say('None selected.'); });
  ageButton.addEventListener('click', async () => {
    const age = AGE_CHOICES.find(a => a.id === ageSelect.value) || AGE_CHOICES[1];
    let all;
    try { all = await allVersionInfo(store); } catch (e) { say('The versions couldn’t be read: ' + (e?.message || e)); return; }
    const list = olderAutomatic(all, age.ms);
    for (const v of list) chosen.set(v.id, v);
    counted(); redraw();
    say(list.length ? `${plural(list.length, 'automatic version')} older than ${age.label} selected (${chosen.size} in all). Named, saved, and restored versions are never chosen this way.` : `No automatic versions are older than ${age.label}.`);
  });
  /** A version's checkbox, in Select mode. */
  function checkbox(v, label) {
    if (!selecting) return null;
    const box = el('input', { type: 'checkbox', class: 'di-v-check', 'data-id': v.id, 'aria-label': 'Select ' + label, disabled: !choosable(v) });
    box.checked = chosen.has(v.id);
    if (!choosable(v)) box.title = 'This version can’t be removed here' + (v.whyNot ? ': ' + v.whyNot : '.');
    box.addEventListener('change', () => { box.checked ? chosen.set(v.id, v) : chosen.delete(v.id); counted(); redraw(); });
    return box;
  }
  /** A sitting's checkbox (all, some, or none of its versions), in Select mode. */
  function sittingCheckbox(infos, label) {
    if (!selecting) return null;
    const box = el('input', { type: 'checkbox', class: 'di-v-check' });
    const ids = new Set([...chosen.keys()]);
    const state = sittingState(infos, ids);
    box.checked = state === 'all'; box.indeterminate = state === 'some';
    box.disabled = !infos.some(choosable);
    box.addEventListener('change', () => {
      const next = toggleSitting(infos, new Set([...chosen.keys()]));
      for (const v of infos) next.has(v.id) ? chosen.set(v.id, v) : chosen.delete(v.id);
      counted(); redraw();
      say(`${sittingState(infos, next) === 'all' ? 'Selected' : 'Unselected'} the ${plural(infos.length, 'version')} of ${label}.`);
    });
    return el('label', { class: 'di-v-sitting-check' }, [box, document.createTextNode(` Select all ${infos.length} of ${label}`)]);
  }

  // Removing, with an Undo for a short while where the store can put versions back (import), else said first.
  async function removeVersions(list, { near, all = false } = {}) {
    const undoable = typeof store.import === 'function' && undoFor > 0;
    const sum = removalSummary(list, { where: here, undoable, when: whenLabel });
    if (!sum.remove.length) { say(sum.text); return false; }
    const first = all ? `Remove all ${plural(sum.remove.length, 'version')} of this document from ${here}? ` + sum.text.replace(/^Remove [^?]*\? /, '') : sum.text;
    if (!await ask(first, all ? 'Remove all' : sum.yes, { near })) { say('Nothing removed.'); return false; }
    if (all || sum.second) {
      const again = sum.second ? sum.secondText : `All ${plural(sum.remove.length, 'version')} will go. Are you sure? Cancel removes nothing.`;
      if (!await ask(again, all ? 'Yes, remove all' : 'Remove them too', { near })) { say('Nothing removed.'); return false; }
    }
    let records = null;
    if (undoable) { try { records = await keepForUndo(store, sum.remove); } catch { records = null; } }
    let removed = 0;
    try {
      if (all && typeof store.clear === 'function' && !sum.kept) removed = (await removeAllVersions(store)).removed;
      else for (const v of sum.remove) {
        try { await store.remove(v.id); removed++; } catch (e) { if (e?.code !== 'not-found') throw e; }
      }
    } catch (e) { say(`${plural(removed, 'version')} removed; then: ` + (e?.message || e)); }
    onRemoved();
    for (const v of sum.remove) chosen.delete(v.id);
    if (selecting) setSelecting(false);
    await reload();
    if (all) clearFind(); else if (query) runFind(query);
    const msg = `Removed ${plural(removed, 'version')} from ${here}.`;
    if (records && removed) offerUndo(records, msg);
    else say(msg + ' The text in the page stays as it is.');
    return true;
  }
  function offerUndo(records, msg) {
    clearTimeout(undoTimer);
    undoRecords = records;
    undoText.textContent = msg + ' ';
    undoBar.hidden = false;
    say(msg + ` Undo puts ${records.length === 1 ? 'it' : 'them'} back, for ${Math.round(undoFor / 1000)} seconds.`);
    undoButton.focus();
    undoTimer = setTimeout(() => { undoBar.hidden = true; undoRecords = null; }, undoFor);
  }
  undoButton.addEventListener('click', async () => {
    const records = undoRecords;
    clearTimeout(undoTimer); undoBar.hidden = true; undoRecords = null;
    if (!records) return;
    try {
      const r = await store.import(records);
      onRemoved();
      await reload();
      if (query) runFind(query);
      say(`${plural(r.added, 'version')} put back.`);
    } catch (e) { say('They couldn’t be put back: ' + (e?.message || e)); }
    selectToggle.focus();
  });
  removeChosen.addEventListener('click', () => removeVersions([...chosen.values()], { near: selectTools }));

  // ---------- Download, Load, and Remove all ----------
  const downloadButton = el('button', { type: 'button', class: 'di-quiet', text: 'Download all versions', hidden: !download });
  const loadButton = el('button', { type: 'button', class: 'di-quiet', text: 'Load versions…', hidden: typeof store.import !== 'function' });
  const removeAll = el('button', { type: 'button', class: 'di-quiet di-danger', text: 'Remove all versions…', hidden: !canRemove });
  const fileInput = el('input', { type: 'file', accept: '.json,application/json', hidden: true, tabindex: '-1', 'aria-hidden': 'true' });
  const more = el('details', { class: 'di-v-more', hidden: !canRemove }, [el('summary', { text: 'More' }), el('div', { class: 'di-v-actions' }, [removeAll])]);
  const manage = el('div', { class: 'di-v-manage', role: 'group', 'aria-labelledby': id + '-m' }, [
    el('h3', { id: id + '-m', text: 'All versions of this document' }),
    el('div', { class: 'di-v-actions' }, [downloadButton, loadButton]), more, fileInput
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
    await removeVersions(all, { near: more, all: true });
    if (!document.activeElement || document.activeElement === document.body) removeAll.focus();
  });

  return {
    /** The Find in versions form, for the top of the panel. */
    find,
    /** Download, Load, Remove all (under More), and the question they ask, for the foot of the list. */
    manage: el('div', {}, [manage, askBox]),
    /** Select, its tools, and the Undo after a removal, for the top of the list. */
    selectBar: el('div', {}, [undoBar, selectBar]),
    get query() { return query; },
    get selecting() { return selecting; },
    checkbox, sittingCheckbox,
    /** Edit → Find in versions…: show the search and put the cursor in it. */
    showFind() { find.hidden = false; if (!ownRow.hidden) { input.focus(); input.select(); } },
    /** The Find bar's All versions: search with its query and options (compileFind's result). */
    findIn(q, how) { runFind(q, how); },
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
    stop() { searching?.abort(); answer?.(false); if (selecting) setSelecting(false); }
  };
}
