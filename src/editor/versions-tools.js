// draft.inator: the Versions panel's list tools, in the "inator" list style (Randal, 24 Dec 2026, after his look at
// PR #106): a button bar on top (Undo, Redo, Delete, Export, Import, Compare, Restore; icon over label), a filter
// below it, and a list that is always choosable: a checkbox on every row, a header checkbox that cycles all → none →
// the selection you had (list-select.js), Shift for ranges, and a footer "1–N of M · K selected". Delete asks first,
// naming the count; Undo and Redo cover removals, renames, and imports for as long as the panel is open. Export writes
// the chosen versions (or all) as one JSON file; Import reads one (or a file dropped on its button) and adds what isn't
// here already. Find in versions (the Find window's All versions) lists what it found above the list, with the words
// marked in the chosen version's view. Kept apart from versions-panel.js, which places these and draws the rows. The
// pure parts are in versions-extras.js and list-select.js. Plain browser JavaScript; no inline handlers.
import { kindLabel, whenLabel } from './versions.js';
import { searchVersions, findPattern, collectVersions, versionsFile, parseVersionsFile, planLoad, allVersionInfo, AGE_CHOICES, olderAutomatic, removalSummary, keepForUndo, choosable, exportChoice, importInto } from './versions-extras.js';
import { headerState, cycleSelectAll, rangeSelect, listFooter } from './list-select.js';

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

// The bar's icons: simple strokes in the text colour (currentColor), drawn from these paths.
const ICONS = {
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  delete: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  export: 'M12 3v12M7 8l5-5 5 5M5 15v5h14v-5',
  import: 'M12 15V3M7 10l5 5 5-5M5 15v5h14v-5',
  compare: 'M8 4v16M16 4v16M4 8h4M16 16h4M4 12h4M16 12h4',
  restore: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 3'
};
function icon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'di-v-icon');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

/**
 * @param {object} p
 * @param {object} p.store  The storage interface. Import needs `import` or `add`; Delete needs `remove`; Undo of a
 *   removal needs `import`; Find, Filter, and Export need only `list` and `read`.
 * @param {string} p.where  The store's `where` ("this browser", "the site").
 * @param {(info: object) => void} p.select  Shows a version in the panel (compared with the current text).
 * @param {(a: object, b: object) => void} [p.compareTwo]  Compares two versions (the older first).
 * @param {(info: object) => void} [p.restore]  Restores a version.
 * @param {() => Promise<void>} p.reload  Lists the versions again.
 * @param {(msg: string) => void} p.say  The panel's status line.
 * @param {() => string} [p.fileName]  Export's file name.
 * @param {(name: string, content: string, type: string) => void} [p.download]
 * @param {string | null} [p.docKey]  The document's key, written in the file and compared on Import.
 * @param {() => string} [p.title]  The document's title, written in the file.
 * @param {() => void} [p.onRemoved]  Versions were removed or put back (the editor checks which is now the newest).
 * @param {() => void} [p.redraw]  Draws the list again.
 * @param {() => object[]} [p.all]  Every version listed (newest first).
 * @param {() => void} [p.onFindClosed]  The versions found were closed.
 */
export function createVersionsTools({ store, where, select, compareTwo = null, restore = null, reload, say, fileName = () => 'versions.json', download = null, docKey = null, title = () => '', onRemoved = () => {}, redraw = () => {}, all: allListed = () => [], onFindClosed = () => {} }) {
  const id = 'di-vt-' + ++uid;
  const here = where === 'this browser' ? 'this browser' : where;
  const canRemove = typeof store.remove === 'function';
  const canImport = typeof store.import === 'function' || typeof store.add === 'function';
  const canUndoRemove = typeof store.import === 'function';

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

  // ---------- The selection ----------
  const chosen = new Map();   // id → VersionInfo
  let anchor = null, memo = null;
  const visibleIds = () => visible(allListed()).map(v => v.id);
  const chosenSet = () => new Set(chosen.keys());
  function setChosen(ids) {
    const byId = new Map(allListed().map(v => [v.id, v]));
    for (const k of [...chosen.keys()]) if (!ids.has(k)) chosen.delete(k);
    for (const k of ids) if (!chosen.has(k) && byId.has(k)) chosen.set(k, byId.get(k));
  }
  const changed = () => { counted(); redraw(); };

  // ---------- The button bar ----------
  const barButton = (name, label, cls = '') => el('button', { type: 'button', class: ('di-v-tool ' + cls).trim(), 'data-tool': name }, [icon(name), el('span', { text: label })]);
  const undoB = barButton('undo', 'Undo'), redoB = barButton('redo', 'Redo');
  const deleteB = barButton('delete', 'Delete', 'di-v-tool-danger');
  const exportB = barButton('export', 'Export'), importB = barButton('import', 'Import');
  const compareB = barButton('compare', 'Compare'), restoreB = barButton('restore', 'Restore');
  deleteB.hidden = !canRemove; importB.hidden = !canImport; exportB.hidden = !download; restoreB.hidden = !restore;
  const fileInput = el('input', { type: 'file', accept: '.json,application/json', hidden: true, tabindex: '-1', 'aria-hidden': 'true' });
  const bar = el('div', { class: 'di-v-bar', role: 'toolbar', 'aria-label': 'Versions: act on the selected versions', 'aria-controls': id + '-list' },
    [undoB, redoB, el('span', { class: 'di-v-bar-gap', 'aria-hidden': 'true' }), deleteB, exportB, importB, el('span', { class: 'di-v-bar-gap', 'aria-hidden': 'true' }), compareB, restoreB, fileInput]);
  const tools = () => [...bar.querySelectorAll('.di-v-tool')].filter(b => !b.hidden);
  // A toolbar is one stop for Tab; the arrow keys move between its buttons (disabled ones too, so they can be read).
  function rove(to) { for (const b of tools()) b.tabIndex = b === to ? 0 : -1; }
  bar.addEventListener('keydown', e => {
    const list = tools(), i = list.indexOf(document.activeElement);
    if (i < 0) return;
    const t = e.key === 'ArrowRight' ? list[(i + 1) % list.length] : e.key === 'ArrowLeft' ? list[(i - 1 + list.length) % list.length] : e.key === 'Home' ? list[0] : e.key === 'End' ? list[list.length - 1] : null;
    if (!t) return;
    e.preventDefault(); rove(t); t.focus();
  });
  bar.addEventListener('focusin', e => { if (e.target.classList?.contains('di-v-tool')) rove(e.target); });
  // Disabled buttons stay focusable in the bar (aria-disabled), so a screen reader hears why they do nothing.
  const enable = (b, on, why) => { b.setAttribute('aria-disabled', String(!on)); b.title = why; b.classList.toggle('di-v-off', !on); };
  function counted() {
    const n = chosen.size, sel = [...chosen.values()];
    const removable = sel.filter(choosable).length;
    enable(deleteB, removable > 0, !n ? 'Delete: select versions first' : removable ? `Delete the ${plural(removable, 'selected version')}` : 'None of the selected versions can be removed here');
    enable(exportB, true, n ? `Export the ${plural(n, 'selected version')} as a JSON file` : 'Export every version as a JSON file (none selected)');
    exportB.lastChild.textContent = n ? `Export ${n}` : 'Export all';
    enable(compareB, n === 1 || n === 2, n === 1 ? 'Compare the selected version with the current text' : n === 2 ? 'Compare the two selected versions' : 'Compare: select one version (with the current text) or two');
    enable(restoreB, n === 1, n === 1 ? 'Restore the selected version' : 'Restore: select one version');
    enable(importB, true, 'Import versions from a JSON file (or drop one here)');
    enable(undoB, done_.length > 0, done_.length ? 'Undo: ' + done_[done_.length - 1].label : 'Nothing to undo');
    enable(redoB, undone.length > 0, undone.length ? 'Redo: ' + undone[undone.length - 1].label : 'Nothing to redo');
    const shown = visibleIds();
    const state = headerState(chosenSet(), shown);
    headBox.checked = state === 'all'; headBox.indeterminate = state === 'some';
    headBox.disabled = !shown.length;
    footer.textContent = listFooter({ shown: shown.length, total: allListed().length, selected: n }) + (filterIds ? ' (filtered)' : '');
  }
  const off = b => b.getAttribute('aria-disabled') === 'true';

  // ---------- Undo and Redo (removals, renames, and imports, while the panel is open) ----------
  const done_ = [], undone = [];
  function record(step) { done_.push(step); undone.length = 0; counted(); }
  async function step(from, to, back) {
    const s = from.pop();
    if (!s) return;
    try { await (back ? s.undo() : s.redo()); to.push(s); say((back ? 'Undone: ' : 'Redone: ') + s.label + '.'); }
    catch (e) { say(`Couldn’t ${back ? 'undo' : 'redo'} ${s.label}: ` + (e?.message || e)); }
    onRemoved();
    await reload();
    counted();
  }
  undoB.addEventListener('click', () => { if (!off(undoB)) step(done_, undone, true); });
  redoB.addEventListener('click', () => { if (!off(redoB)) step(undone, done_, false); });

  // ---------- Delete ----------
  async function removeIds(ids) {
    let removed = 0;
    for (const vid of ids) { try { await store.remove(vid); removed++; } catch (e) { if (e?.code !== 'not-found') throw e; } }
    return removed;
  }
  deleteB.addEventListener('click', async () => {
    if (off(deleteB)) { say(deleteB.title + '.'); return; }
    const list = [...chosen.values()];
    const sum = removalSummary(list, { where: here, undoable: canUndoRemove, when: whenLabel });
    if (!sum.remove.length) { say(sum.text); return; }
    const total = allListed().length, everything = sum.remove.length === total && total > 1;
    const first = everything ? `Remove all ${plural(total, 'version')} of this document from ${here}? ` + sum.text.replace(/^Remove [^?]*\? /, '') : sum.text;
    if (!await ask(first, everything ? `Remove all ${total}` : sum.yes)) { say('Nothing removed.'); return; }
    if (sum.second && !await ask(sum.secondText, 'Remove them too')) { say('Nothing removed.'); return; }
    let records = null;
    if (canUndoRemove) { try { records = await keepForUndo(store, sum.remove); } catch { records = null; } }
    let removed = 0;
    try { removed = await removeIds(sum.remove.map(v => v.id)); }
    catch (e) { say(`${plural(removed, 'version')} removed; then: ` + (e?.message || e)); }
    onRemoved();
    for (const v of sum.remove) chosen.delete(v.id);
    await reload();
    if (query) runFind(query, compiled);
    const label = `remove ${plural(removed, 'version')}`;
    if (records?.length && removed) {
      const ids = records.map(r => r.id);
      record({ label, undo: () => store.import(records), redo: () => removeIds(ids) });
      say(`Removed ${plural(removed, 'version')} from ${here}. Undo puts ${removed === 1 ? 'it' : 'them'} back.`);
    } else say(`Removed ${plural(removed, 'version')} from ${here}. The text in the page stays as it is.`);
    (document.activeElement === document.body || !document.activeElement?.isConnected) && deleteB.focus();
  });

  // ---------- Export and Import ----------
  exportB.addEventListener('click', async () => {
    try {
      const versions = exportChoice(await collectVersions(store), chosen.keys());
      if (!versions.length) { say('No versions to export yet.'); return; }
      const name = fileName();
      download(name, JSON.stringify(versionsFile({ key: docKey, title: title(), versions }), null, 1), 'application/json;charset=utf-8');
      say(`Exported ${plural(versions.length, 'version')} as ${name}. Import brings them back, here or in another browser.`);
    } catch (e) { say('The versions couldn’t be exported: ' + (e?.message || e)); }
  });
  importB.addEventListener('click', () => { fileInput.value = ''; fileInput.click(); });
  fileInput.addEventListener('change', () => { const f = fileInput.files?.[0]; if (f) importFile(f); });
  // A file dropped on Import is imported the same way.
  importB.addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); importB.classList.add('di-v-drop'); } });
  importB.addEventListener('dragleave', () => importB.classList.remove('di-v-drop'));
  importB.addEventListener('drop', e => {
    e.preventDefault(); importB.classList.remove('di-v-drop');
    const f = e.dataTransfer?.files?.[0];
    if (f) importFile(f);
  });
  async function importFile(file) {
    let parsed;
    try { parsed = parseVersionsFile(await file.text()); }
    catch (e) { say(e?.message || String(e)); importB.focus(); return; }
    let before, plan;
    try { before = await collectVersions(store); plan = planLoad(before, parsed.versions); }
    catch (e) { say('The versions here couldn’t be read: ' + (e?.message || e)); importB.focus(); return; }
    const bad = parsed.invalid ? ` ${plural(parsed.invalid, 'version')} in it couldn’t be read and ${parsed.invalid === 1 ? 'was' : 'were'} left out.` : '';
    const n = plan.skip.length, skip = n ? ` ${n} already here ${n === 1 ? 'was' : 'were'} skipped.` : '';
    if (!plan.add.length) { say(`Nothing imported from ${file.name}: ${parsed.versions.length ? (parsed.versions.length === 1 ? 'its version is' : `all ${parsed.versions.length} of its versions are`) + ' already here.' : 'it holds no versions.'}${bad}`); importB.focus(); return; }
    if (parsed.key && docKey && parsed.key !== docKey) {
      const other = `${file.name} was exported from another document (${parsed.title ? `“${parsed.title}”, ` : ''}${parsed.key}). Import its ${plural(plan.add.length, 'version')} into this one?`;
      if (!await ask(other, 'Import them', { danger: false })) { say('Nothing imported.'); return; }
    }
    try {
      const r = await importInto(store, plan.add);
      const had = new Set(before.map(v => v.id));
      const ids = (await allVersionInfo(store)).map(v => v.id).filter(x => !had.has(x));
      await reload();
      const thinned = r.added - (r.kept ?? r.added);
      const label = `import ${plural(r.added, 'version')}`;
      if (canRemove && ids.length) record({ label, undo: () => removeIds(ids), redo: () => importInto(store, plan.add) });
      say(`Imported ${plural(r.added, 'version')} from ${file.name}.${skip}${r.skipped ? ` ${r.skipped} more matched one here and ${r.skipped === 1 ? 'was' : 'were'} skipped.` : ''}${bad}` +
        (thinned > 0 ? ` ${plural(thinned, 'older automatic version')} ${thinned === 1 ? 'was' : 'were'} thinned by the usual pruning.` : ''));
    } catch (e) { say('Not imported: ' + (e?.message || e)); }
    importB.focus();
  }

  // ---------- Compare and Restore ----------
  compareB.addEventListener('click', () => {
    if (off(compareB)) { say(compareB.title + '.'); return; }
    const sel = [...chosen.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    if (sel.length === 1) select(sel[0]); else compareTwo?.(sel[0], sel[1]);
  });
  restoreB.addEventListener('click', () => {
    if (off(restoreB)) { say(restoreB.title + '.'); return; }
    restore?.([...chosen.values()][0]);
  });

  // ---------- The filter ----------
  const filterInput = el('input', { type: 'search', id: id + '-filter', class: 'di-v-filter-q', autocomplete: 'off', spellcheck: 'false', placeholder: 'Filter by name or text' });
  const ageSelect = el('select', { id: id + '-age', class: 'di-v-age-select' }, AGE_CHOICES.map(a => el('option', { value: a.id, text: a.label })));
  ageSelect.value = 'week';
  const ageButton = el('button', { type: 'button', class: 'di-quiet', text: 'Select' });
  const filterBar = el('div', { class: 'di-v-filter', role: 'search', 'aria-label': 'Filter versions' }, [
    el('label', { for: filterInput.id, class: 'di-sr', text: 'Filter versions by name or text' }), filterInput,
    el('span', { class: 'di-v-age' }, [el('label', { for: ageSelect.id, text: 'Automatic, older than' }), ageSelect, ageButton])
  ]);
  let filterIds = null, filtering = null, filterTimer = null;
  const visible = items => (filterIds ? items.filter(v => filterIds.has(v.id)) : items);
  async function runFilter() {
    filtering?.abort();
    const q = filterInput.value.trim();
    if (!q) { filterIds = null; changed(); return; }
    const ctrl = new AbortController(); filtering = ctrl;
    const words = q.toLowerCase();
    const ids = new Set(allListed().filter(v => (v.name || '').toLowerCase().includes(words) || kindLabel(v).includes(words)).map(v => v.id));
    filterIds = new Set(ids); changed();
    try {
      for await (const r of searchVersions(store, q, { signal: ctrl.signal })) {
        if (ctrl.signal.aborted) return;
        if (r.type === 'match') ids.add(r.info.id);
      }
    } catch { /* a version that can't be read is left out */ }
    if (ctrl.signal.aborted) return;
    filterIds = ids; filtering = null; changed();
    say(`${plural(visible(allListed()).length, 'version')} ${visible(allListed()).length === 1 ? 'matches' : 'match'} “${q}”.`);
  }
  filterInput.addEventListener('input', () => { clearTimeout(filterTimer); filterTimer = setTimeout(runFilter, 250); });
  filterInput.addEventListener('keydown', e => { if (e.key === 'Escape' && filterInput.value) { e.preventDefault(); e.stopPropagation(); filterInput.value = ''; runFilter(); } });
  ageButton.addEventListener('click', async () => {
    const age = AGE_CHOICES.find(a => a.id === ageSelect.value) || AGE_CHOICES[1];
    let all;
    try { all = await allVersionInfo(store); } catch (e) { say('The versions couldn’t be read: ' + (e?.message || e)); return; }
    const list = olderAutomatic(all, age.ms);
    for (const v of list) chosen.set(v.id, v);
    changed();
    say(list.length ? `${plural(list.length, 'automatic version')} older than ${age.label} selected (${chosen.size} in all). Named, saved, and restored versions are never chosen this way.` : `No automatic versions are older than ${age.label}.`);
  });

  // ---------- The list's header and footer ----------
  const headBox = el('input', { type: 'checkbox', id: id + '-all', class: 'di-v-check' });
  const head = el('div', { class: 'di-v-listhead' }, [headBox, el('label', { for: headBox.id, text: 'Select all shown' }), el('span', { class: 'di-v-listhead-change', text: 'Change', 'aria-hidden': 'true' })]);
  const footer = el('p', { class: 'di-v-footer' });
  headBox.addEventListener('click', () => {
    const r = cycleSelectAll({ selected: chosenSet(), visible: visibleIds(), memo });
    memo = r.memo;
    setChosen(r.selected);
    changed();
    say(r.state === 'all' ? `All ${plural(visibleIds().length, 'version')} shown selected.` : chosen.size ? `${plural(chosen.size, 'version')} selected, as before.` : 'None selected.');
  });

  /** A version's checkbox. Shift-click selects the range from the last one ticked. */
  function checkbox(v, label) {
    const box = el('input', { type: 'checkbox', class: 'di-v-check', 'data-id': v.id, 'aria-label': 'Select ' + label });
    box.checked = chosen.has(v.id);
    box.addEventListener('click', e => {
      const on = box.checked;
      if (e.shiftKey && anchor) setChosen(rangeSelect(visibleIds(), anchor, v.id, chosenSet(), { on }));
      else if (on) chosen.set(v.id, v); else chosen.delete(v.id);
      anchor = v.id;
      changed();
      refocus(v.id, 'check');
    });
    return box;
  }
  // After a redraw, put the focus back on the same row.
  function refocus(vid, part) {
    const root = bar.closest('.di-versions');
    const row = root?.querySelector(`.di-v-row[data-id="${CSS.escape(vid)}"]`);
    (part === 'check' ? row?.querySelector('.di-v-check') : row?.querySelector('.di-v-item'))?.focus();
  }
  function toggle(vid) {
    const v = allListed().find(x => x.id === vid);
    if (!v) return;
    if (chosen.has(vid)) chosen.delete(vid); else chosen.set(vid, v);
    anchor = vid;
    changed();
    say(`${chosen.has(vid) ? 'Selected' : 'Unselected'}. ${plural(chosen.size, 'version')} selected.`);
  }
  /**
   * The list's keys, from the panel: Space toggles the row; Shift+Up and Shift+Down extend the selection; Cmd or
   * Ctrl+A selects every row shown. Returns true when it handled the key.
   */
  function listKeydown(e) {
    const row = e.target.closest?.('.di-v-row');
    if (!row) return false;
    const vid = row.dataset.id, part = e.target.classList.contains('di-v-check') ? 'check' : 'item';
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key || '').toLowerCase() === 'a') {
      e.preventDefault();
      setChosen(new Set([...chosen.keys(), ...visibleIds()])); changed(); refocus(vid, part);
      say(`All ${plural(visibleIds().length, 'version')} shown selected.`);
      return true;
    }
    if (e.key === ' ' && part === 'item' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); toggle(vid); refocus(vid, part); return true; }
    if (e.shiftKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      const order = visibleIds(), i = order.indexOf(vid);
      const to = order[Math.max(0, Math.min(order.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
      if (!anchor || !order.includes(anchor)) anchor = vid;
      setChosen(rangeSelect(order, anchor, to, rangeSelect(order, anchor, vid, chosenSet(), { on: false }), { on: true }));
      changed(); refocus(to, part);
      say(`${plural(chosen.size, 'version')} selected.`);
      return true;
    }
    return false;
  }
  /** A click on a row (not its checkbox): Shift selects the range, Cmd or Ctrl toggles. Returns true when handled. */
  function rowClick(e, v) {
    if (e.shiftKey) { setChosen(rangeSelect(visibleIds(), anchor || v.id, v.id, chosenSet())); anchor = anchor || v.id; changed(); refocus(v.id, 'item'); return true; }
    if (e.metaKey || e.ctrlKey) { toggle(v.id); refocus(v.id, 'item'); return true; }
    return false;
  }

  // ---------- Find in versions (driven by the Find window's All versions) ----------
  const stopButton = el('button', { type: 'button', class: 'di-quiet', text: 'Stop', hidden: true });
  const findStatus = el('p', { class: 'di-v-find-status', role: 'status', 'aria-live': 'polite' });
  const results = el('ul', { class: 'di-v-results', hidden: true });
  const selectFound = el('button', { type: 'button', class: 'di-quiet', hidden: true });
  const nextHit = el('button', { type: 'button', class: 'di-quiet', text: 'Next match', hidden: true });
  const closeFind = el('button', { type: 'button', class: 'di-quiet', text: 'Close', 'aria-label': 'Close the versions found' });
  const find = el('div', { class: 'di-v-find', role: 'region', 'aria-label': 'Found in versions', hidden: true }, [
    el('p', { class: 'di-v-find-head', text: 'Found in versions' }), el('span', { class: 'di-v-find-row' }, [stopButton, closeFind]),
    findStatus, results, el('div', { class: 'di-v-actions' }, [nextHit, selectFound])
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
  // `how`: compileFind's result (case, entire word, grep); a plain search without it.
  async function runFind(q, how = null) {
    searching?.abort();
    const ctrl = new AbortController();
    searching = ctrl;
    compiled = how?.re ? how : null;
    described = compiled?.regex ? `match /${q}/` : `hold “${q}”`;
    query = q; found = []; results.replaceChildren(); results.hidden = true; selectFound.hidden = true;
    find.hidden = false;
    results.setAttribute('aria-label', `Versions that ${described}`);
    stopButton.hidden = false;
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
  stopButton.addEventListener('click', () => {
    searching?.abort(); searching = null; stopButton.hidden = true;
    findStatus.textContent = `Stopped: ${plural(found.length, 'version')} found so far.`;
    foundLabel();
    closeFind.focus();
  });
  function clearFind() {
    searching?.abort(); searching = null;
    query = ''; found = []; compiled = null;
    find.hidden = true;
    results.replaceChildren(); results.hidden = true; selectFound.hidden = true; stopButton.hidden = true; nextHit.hidden = true;
    findStatus.textContent = '';
    rehighlight();
  }
  closeFind.addEventListener('click', () => { clearFind(); say('Find in versions closed.'); onFindClosed(); filterInput.focus(); });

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
  function foundLabel() {
    const n = found.length;
    selectFound.textContent = n === 1 ? 'Select the version found' : `Select the ${n} versions found`;
    selectFound.hidden = !n;
  }
  selectFound.addEventListener('click', () => {
    for (const r of found) chosen.set(r.info.id, r.info);
    changed();
    say(`${plural(found.length, 'version')} holding “${query}” selected (${chosen.size} in all). The bar above acts on them: Delete, Export, or Compare.`);
    deleteB.focus();
  });

  counted();
  return {
    /** What Find in versions found, for the top of the panel. */
    find,
    /** The button bar, the filter, the list's header, and the question they ask, for above the list. */
    top: el('div', { class: 'di-v-top' }, [bar, askBox, filterBar, head]),
    /** "1–N of M · K selected", for below the list. */
    footer,
    get query() { return query; },
    get chosen() { return chosenSet(); },
    checkbox, listKeydown, rowClick,
    /** The versions to list now (the filter applied). */
    visible,
    /** The list was drawn again: forget versions no longer there, and update the bar and the footer. */
    listed() {
      const ids = new Set(allListed().map(v => v.id));
      for (const k of [...chosen.keys()]) if (!ids.has(k)) chosen.delete(k);
      counted();
    },
    /** Edit → Find in versions… without the Find window: the filter takes the cursor. */
    showFind() { filterInput.focus(); filterInput.select(); },
    /** The Find window's All versions: search with its query and options (compileFind's result). */
    findIn(q, how) { runFind(q, how); },
    /** Remove one version (the detail's Remove…): it becomes the selection, and Delete asks as usual. */
    removeOne(v) { chosen.clear(); chosen.set(v.id, v); anchor = v.id; changed(); deleteB.click(); },
    /** A version was renamed from this panel (`from` → `to`): Undo can take it back. */
    renamed(vid, from, to) {
      if (typeof store.rename !== 'function' || from === to) return;
      record({ label: to ? `rename to “${to}”` : 'remove a name', undo: () => store.rename(vid, from || ''), redo: () => store.rename(vid, to || '') });
    },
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
    /** The panel is closing: stop a search and any question; Undo and Redo start afresh next time. */
    stop() { searching?.abort(); filtering?.abort(); answer?.(false); done_.length = 0; undone.length = 0; counted(); }
  };
}
