// draft.inator: the Versions panel's list tools, in the "inator" list style (Randal, 24 Dec 2026, after his look at
// PR #106): a button bar on top (Undo, Redo, Delete, Export, Import, Compare, Restore, Recently deleted; icon over
// label), a filter below it, and a list that is always choosable: a checkbox on every row, a header checkbox that
// cycles all → none → the selection you had for the page shown (list-select.js), Shift for ranges, pages of 10, 25,
// 50, or 100 rows (the choice kept for the session), and a footer "1–25 of M · K selected" with the rows choice and
// ‹ page / pages ›. The selection is kept across pages.
//
// Delete moves versions to Recently deleted (where the store offers it: `trash`, `untrash`, `deleted`), kept 30 days,
// from where they can be put back or deleted permanently (asked first, naming the count); a store without it removes
// at once, asked first. Either way a notice says "Deleted 1 version. Undo" until it is dismissed or something else is
// done, and Undo in the bar takes it back, for as long as the page is open (closing the panel keeps the history: the
// lost delete Randal met, 24 Dec 2026, was the history being dropped when the panel closed). Export writes the chosen
// versions (or all) as one JSON file; Import reads one (or a file dropped on its button) and adds what isn't here
// already. Find in versions (the Find window's All versions) lists what it found in a dialog, with the words marked in
// the chosen version's view. Questions are dialogs; nothing opens below the list. Kept apart from versions-panel.js,
// which places these and draws the rows. The pure parts are in versions-extras.js and list-select.js. Plain browser
// JavaScript; no inline handlers.
import { kindLabel, whenLabel } from './versions.js';
import { searchVersions, findPattern, collectVersions, versionsFile, parseVersionsFile, planLoad, allVersionInfo, AGE_CHOICES, olderAutomatic, removalSummary, keepForUndo, choosable, exportChoice, importInto } from './versions-extras.js';
import { headerState, cycleSelectAll, rangeSelect, listFooter, pageOf, PAGE_SIZES, DEFAULT_PAGE_SIZE } from './list-select.js';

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
  restore: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 3',
  trash: 'M4 7h16M6 7l1 13h10l1-13M9 7V4h6v3M10 11l4 4M14 11l-4 4',
  putback: 'M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10H8',
  purge: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3'
};
const ROWS_KEY = 'draft-inator:versions-rows';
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
 * @param {() => void} [p.onMode]  The list switched between the versions and Recently deleted (the panel lists again).
 * @param {(v: object) => void} [p.open]  Shows a version in the detail dialog without asking (a result of Find).
 */
export function createVersionsTools({ store, where, select, compareTwo = null, restore = null, reload, say, fileName = () => 'versions.json', download = null, docKey = null, title = () => '', onRemoved = () => {}, redraw = () => {}, all: allListed = () => [], onFindClosed = () => {}, onMode = () => {} }) {
  const id = 'di-vt-' + ++uid;
  const here = where === 'this browser' ? 'this browser' : where;
  const canRemove = typeof store.remove === 'function';
  const canTrash = typeof store.trash === 'function' && typeof store.untrash === 'function' && typeof store.deleted === 'function';
  const canImport = typeof store.import === 'function' || typeof store.add === 'function';
  const canUndoRemove = typeof store.import === 'function';
  let mode = 'versions';   // or 'deleted': Recently deleted

  // A question, as a small dialog (movable, as every dialog is: floating.js): a button to go on, and Cancel (Escape
  // cancels). Resolves to whether to go on; the focus goes back where it was.
  const askTitle = el('h2', { id: id + '-ask-h' });
  const askText = el('p', { id: id + '-ask' });
  const askYes = el('button', { type: 'button', class: 'di-danger' });
  const askNo = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const askBox = el('dialog', { class: 'di-dialog di-ask di-v-confirm', 'aria-labelledby': id + '-ask-h', 'aria-describedby': id + '-ask' },
    [askTitle, askText, el('div', { class: 'di-actions' }, [askNo, askYes])]);
  let answer = null, askFrom = null;
  function ask(text, yes, { danger = true, heading = 'Are you sure?' } = {}) {
    if (answer) answer(false);
    askTitle.textContent = heading; askText.textContent = text; askYes.textContent = yes; askYes.className = danger ? 'di-danger' : 'di-primary';
    askFrom = document.activeElement;
    if (!askBox.open) { try { askBox.showModal(); } catch { askBox.setAttribute('open', ''); } }
    askNo.focus();
    return new Promise(ok => { answer = v => { answer = null; if (askBox.open) askBox.close(); ok(v); }; });
  }
  const done = v => { const back = askFrom; answer?.(v); if (!v && back?.isConnected) back.focus({ preventScroll: true }); };
  askYes.addEventListener('click', () => answer?.(true));
  askNo.addEventListener('click', () => done(false));
  askBox.addEventListener('cancel', e => { e.preventDefault(); done(false); });
  askBox.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } });

  // ---------- The notice: "Deleted 1 version. Undo" ----------
  // Stays until dismissed (×) or something else is done in the panel; its Undo is the bar's, for that delete.
  const noticeText = el('span', { class: 'di-v-notice-text' });
  const noticeUndo = el('button', { type: 'button', class: 'di-v-notice-undo', text: 'Undo' });
  const noticeClose = el('button', { type: 'button', class: 'di-v-notice-close', text: '×', 'aria-label': 'Dismiss', title: 'Dismiss' });
  const notice = el('div', { class: 'di-v-notice', role: 'status', 'aria-live': 'polite', hidden: true }, [noticeText, noticeUndo, noticeClose]);
  let noticeStep = null;
  function showNotice(text, stepToUndo) {
    noticeText.textContent = text; noticeStep = stepToUndo || null;
    noticeUndo.hidden = !noticeStep; notice.hidden = false;
  }
  function hideNotice() { notice.hidden = true; noticeStep = null; }
  noticeClose.addEventListener('click', () => { const back = notice.contains(document.activeElement); hideNotice(); if (back) bar.querySelector('.di-v-tool:not([hidden])')?.focus({ preventScroll: true }); });
  noticeUndo.addEventListener('click', async () => {
    const s = noticeStep;
    hideNotice();
    if (!s) return;
    const i = done_.lastIndexOf(s);
    if (i < 0) { say('That was already undone.'); return; }
    done_.splice(i, 1); done_.push(s);   // the delete the notice is about, even if something came after it
    await step(done_, undone, true);
  });

  // ---------- The selection ----------
  const chosen = new Map();   // id → VersionInfo
  let anchor = null, memo = null;
  // The rows on the page shown: what the header checkbox, Shift ranges, and Cmd or Ctrl+A act on.
  const visibleIds = () => page_().rows.map(v => v.id);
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
  const putBackB = barButton('putback', 'Put back'), purgeB = barButton('purge', 'Delete permanently', 'di-v-tool-danger');
  const trashB = barButton('trash', 'Recently deleted');
  trashB.setAttribute('aria-pressed', 'false');
  const fileInput = el('input', { type: 'file', accept: '.json,application/json', hidden: true, tabindex: '-1', 'aria-hidden': 'true' });
  const gap = () => el('span', { class: 'di-v-bar-gap', 'aria-hidden': 'true' });
  const bar = el('div', { class: 'di-v-bar', role: 'toolbar', 'aria-label': 'Versions: act on the selected versions', 'aria-controls': id + '-list' },
    [undoB, redoB, gap(), deleteB, putBackB, purgeB, exportB, importB, gap(), compareB, restoreB, gap(), trashB, fileInput]);
  // Which buttons the list shows: the versions, or Recently deleted.
  function showButtons() {
    const del = mode === 'deleted';
    deleteB.hidden = del || !canRemove && !canTrash; importB.hidden = del || !canImport; exportB.hidden = del || !download;
    compareB.hidden = del; restoreB.hidden = del || !restore;
    putBackB.hidden = !del; purgeB.hidden = !del || !canRemove;
    trashB.hidden = !canTrash;
    trashB.setAttribute('aria-pressed', String(del));
    trashB.lastChild.textContent = del ? 'Back to versions' : 'Recently deleted';
    bar.setAttribute('aria-label', del ? 'Recently deleted: act on the selected versions' : 'Versions: act on the selected versions');
    ageBox.hidden = del;
    trashNote.hidden = !del;
  }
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
    enable(deleteB, removable > 0, !n ? 'Delete: select versions first' : removable ? `Delete the ${plural(removable, 'selected version')}` + (canTrash ? ' (to Recently deleted)' : '') : 'None of the selected versions can be removed here');
    enable(putBackB, n > 0, n ? `Put back the ${plural(n, 'selected version')}` : 'Put back: select versions first');
    enable(purgeB, n > 0, n ? `Delete the ${plural(n, 'selected version')} permanently` : 'Delete permanently: select versions first');
    enable(trashB, true, mode === 'deleted' ? 'Back to the list of versions' : 'Recently deleted: versions deleted in the last 30 days, to put back');
    enable(exportB, true, n ? `Export the ${plural(n, 'selected version')} as a JSON file` : 'Export every version as a JSON file (none selected)');
    exportB.lastChild.textContent = n ? `Export ${n}` : 'Export all';
    enable(compareB, n === 1 || n === 2, n === 1 ? 'Compare the selected version with the current text' : n === 2 ? 'Compare the two selected versions' : 'Compare: select one version (with the current text) or two');
    enable(restoreB, n === 1, n === 1 ? 'Restore the selected version' : 'Restore: select one version');
    enable(importB, true, 'Import versions from a JSON file (or drop one here)');
    enable(undoB, done_.length > 0, done_.length ? 'Undo: ' + done_[done_.length - 1].label : 'Nothing to undo');
    enable(redoB, undone.length > 0, undone.length ? 'Redo: ' + undone[undone.length - 1].label : 'Nothing to redo');
    const pg = page_();
    const shown = pg.rows.map(v => v.id);
    const state = headerState(chosenSet(), shown);
    headBox.checked = state === 'all'; headBox.indeterminate = state === 'some';
    headBox.disabled = !shown.length;
    const total = visible(allListed()).length;
    footText.textContent = listFooter({ shown: shown.length, total, selected: n, from: pg.from, noun: mode === 'deleted' ? 'deleted versions' : 'versions' }) +
      (filterIds ? ` (filtered from ${allListed().length})` : '');
    pageText.textContent = `${pg.page + 1} / ${pg.pages}`;
    prevPage.disabled = pg.page <= 0; nextPage.disabled = pg.page >= pg.pages - 1;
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
  undoB.addEventListener('click', () => { hideNotice(); if (!off(undoB)) step(done_, undone, true); });
  redoB.addEventListener('click', () => { hideNotice(); if (!off(redoB)) step(undone, done_, false); });

  // ---------- Delete ----------
  async function removeIds(ids) {
    let removed = 0;
    for (const vid of ids) { try { await store.remove(vid); removed++; } catch (e) { if (e?.code !== 'not-found') throw e; } }
    return removed;
  }
  async function trashIds(ids) {
    let n = 0;
    for (const vid of ids) { try { await store.trash(vid); n++; } catch (e) { if (e?.code !== 'not-found') throw e; } }
    return n;
  }
  async function untrashIds(ids) { for (const vid of ids) { try { await store.untrash(vid); } catch (e) { if (e?.code !== 'not-found') throw e; } } }
  /** Delete versions: to Recently deleted where the store keeps one (no question: Undo, or Put back, brings them back). */
  async function deleteVersions(list) {
    hideNotice();
    const sum = removalSummary(list, { where: here, undoable: canUndoRemove, when: whenLabel });
    if (!sum.remove.length) { say(sum.text); return; }
    const ids = sum.remove.map(v => v.id);
    if (canTrash) {
      let n = 0;
      try { n = await trashIds(ids); }
      catch (e) { say(`${plural(n, 'version')} deleted; then: ` + (e?.message || e)); }
      onRemoved();
      for (const v of sum.remove) chosen.delete(v.id);
      await reload();
      if (query) runFind(query, compiled);
      if (!n) return;
      const s = { label: `delete ${plural(n, 'version')}`, undo: () => untrashIds(ids), redo: () => trashIds(ids) };
      record(s);
      showNotice(`Deleted ${plural(n, 'version')}. ${n === 1 ? 'It is' : 'They are'} in Recently deleted for 30 days.`, s);
      say(`Deleted ${plural(n, 'version')}: Undo, or Recently deleted in the bar, puts ${n === 1 ? 'it' : 'them'} back.`);
      (document.activeElement === document.body || !document.activeElement?.isConnected) && deleteB.focus({ preventScroll: true });
      return;
    }
    // A store without Recently deleted: removed at once, asked first (as before), and Undo puts them back where it can.
    const total = allListed().length, everything = sum.remove.length === total && total > 1;
    const first = everything ? `Remove all ${plural(total, 'version')} of this document from ${here}? ` + sum.text.replace(/^Remove [^?]*\? /, '') : sum.text;
    if (!await ask(first, everything ? `Remove all ${total}` : sum.yes, { heading: 'Remove versions' })) { say('Nothing removed.'); return; }
    if (sum.second && !await ask(sum.secondText, 'Remove them too', { heading: 'Remove kept versions' })) { say('Nothing removed.'); return; }
    let records = null;
    if (canUndoRemove) { try { records = await keepForUndo(store, sum.remove); } catch { records = null; } }
    let removed = 0;
    try { removed = await removeIds(ids); }
    catch (e) { say(`${plural(removed, 'version')} removed; then: ` + (e?.message || e)); }
    onRemoved();
    for (const v of sum.remove) chosen.delete(v.id);
    await reload();
    if (query) runFind(query, compiled);
    const label = `delete ${plural(removed, 'version')}`;
    if (records?.length && removed) {
      const rids = records.map(r => r.id);
      const s = { label, undo: () => store.import(records), redo: () => removeIds(rids) };
      record(s);
      showNotice(`Deleted ${plural(removed, 'version')}.`, s);
      say(`Removed ${plural(removed, 'version')} from ${here}. Undo puts ${removed === 1 ? 'it' : 'them'} back.`);
    } else if (removed) {
      showNotice(`Deleted ${plural(removed, 'version')}. This store can’t put ${removed === 1 ? 'it' : 'them'} back.`, null);
      say(`Removed ${plural(removed, 'version')} from ${here}. The text in the page stays as it is.`);
    }
    (document.activeElement === document.body || !document.activeElement?.isConnected) && deleteB.focus({ preventScroll: true });
  }
  deleteB.addEventListener('click', () => {
    if (off(deleteB)) { say(deleteB.title + '.'); return; }
    return deleteVersions([...chosen.values()]);
  });

  // ---------- Recently deleted ----------
  async function putBack(list) {
    hideNotice();
    const ids = list.map(v => v.id);
    if (!ids.length) return;
    try { await untrashIds(ids); }
    catch (e) { say('Not put back: ' + (e?.message || e)); return; }
    for (const v of list) chosen.delete(v.id);
    const s = { label: `put back ${plural(ids.length, 'version')}`, undo: () => trashIds(ids), redo: () => untrashIds(ids) };
    record(s);
    onRemoved();
    await reload();
    say(`Put back ${plural(ids.length, 'version')}, in ${ids.length === 1 ? 'its' : 'their'} place in the list by time.`);
  }
  async function purge(list) {
    hideNotice();
    const n = list.length;
    if (!n) return;
    if (!await ask(`Delete ${n === 1 ? 'this version' : `these ${n} versions`} permanently from ${here}? This can’t be undone. The text in the page stays as it is.`,
      n === 1 ? 'Delete permanently' : `Delete ${n} permanently`, { heading: n === 1 ? 'Delete 1 version permanently' : `Delete ${n} versions permanently` })) { say('Nothing deleted.'); return; }
    let removed = 0;
    try { removed = await removeIds(list.map(v => v.id)); }
    catch (e) { say(`${plural(removed, 'version')} deleted; then: ` + (e?.message || e)); }
    for (const v of list) chosen.delete(v.id);
    await reload();
    say(`Deleted ${plural(removed, 'version')} permanently.`);
    (document.activeElement === document.body || !document.activeElement?.isConnected) && trashB.focus({ preventScroll: true });
  }
  putBackB.addEventListener('click', () => { if (off(putBackB)) { say(putBackB.title + '.'); return; } putBack([...chosen.values()]); });
  purgeB.addEventListener('click', () => { if (off(purgeB)) { say(purgeB.title + '.'); return; } purge([...chosen.values()]); });
  async function setMode(next) {
    if (next === mode) return;
    hideNotice();
    mode = next; chosen.clear(); anchor = null; memo = null; page = 0;
    filterInput.value = ''; filterIds = null;
    showButtons();
    await onMode();
    counted();
    say(mode === 'deleted' ? `Recently deleted: ${plural(allListed().length, 'version')}. Kept 30 days after deletion, then gone for good.` : `Versions: ${plural(allListed().length, 'version')}.`);
  }
  trashB.addEventListener('click', () => setMode(mode === 'deleted' ? 'versions' : 'deleted'));

  // ---------- Export and Import ----------
  exportB.addEventListener('click', async () => {
    hideNotice();
    try {
      const versions = exportChoice(await collectVersions(store), chosen.keys());
      if (!versions.length) { say('No versions to export yet.'); return; }
      const name = fileName();
      download(name, JSON.stringify(versionsFile({ key: docKey, title: title(), versions }), null, 1), 'application/json;charset=utf-8');
      say(`Exported ${plural(versions.length, 'version')} as ${name}. Import brings them back, here or in another browser.`);
    } catch (e) { say('The versions couldn’t be exported: ' + (e?.message || e)); }
  });
  importB.addEventListener('click', () => { hideNotice(); fileInput.value = ''; fileInput.click(); });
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
      if (!await ask(other, 'Import them', { danger: false, heading: 'Import versions from another document' })) { say('Nothing imported.'); return; }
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
    hideNotice();
    if (off(compareB)) { say(compareB.title + '.'); return; }
    const sel = [...chosen.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    if (sel.length === 1) select(sel[0]); else compareTwo?.(sel[0], sel[1]);
  });
  restoreB.addEventListener('click', () => {
    hideNotice();
    if (off(restoreB)) { say(restoreB.title + '.'); return; }
    restore?.([...chosen.values()][0]);
  });

  // ---------- The filter ----------
  const filterInput = el('input', { type: 'search', id: id + '-filter', class: 'di-v-filter-q', autocomplete: 'off', spellcheck: 'false', placeholder: 'Filter by name or text' });
  const ageSelect = el('select', { id: id + '-age', class: 'di-v-age-select' }, AGE_CHOICES.map(a => el('option', { value: a.id, text: a.label })));
  ageSelect.value = 'week';
  const ageButton = el('button', { type: 'button', class: 'di-quiet', text: 'Select' });
  const ageBox = el('span', { class: 'di-v-age' }, [el('label', { for: ageSelect.id, text: 'Select automatic, older than' }), ageSelect, ageButton]);
  const trashNote = el('span', { class: 'di-v-age', text: 'Kept 30 days after deletion, then gone for good.', hidden: true });
  const filterBar = el('div', { class: 'di-v-filter', role: 'search', 'aria-label': 'Filter versions' }, [
    el('label', { for: filterInput.id, class: 'di-sr', text: 'Filter versions by name or text' }), filterInput, ageBox, trashNote
  ]);
  let filterIds = null, filtering = null, filterTimer = null;
  const visible = items => (filterIds ? items.filter(v => filterIds.has(v.id)) : items);
  async function runFilter() {
    filtering?.abort();
    page = 0;
    const q = filterInput.value.trim();
    if (!q) { filterIds = null; changed(); return; }
    const ctrl = new AbortController(); filtering = ctrl;
    const words = q.toLowerCase();
    const ids = new Set(allListed().filter(v => (v.name || '').toLowerCase().includes(words) || kindLabel(v).includes(words)).map(v => v.id));
    filterIds = new Set(ids); changed();
    if (mode === 'deleted') {   // Recently deleted: by name and kind only (a search reads the versions listed)
      filtering = null;
      say(`${plural(visible(allListed()).length, 'version')} ${visible(allListed()).length === 1 ? 'matches' : 'match'} “${q}”.`);
      return;
    }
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
    hideNotice();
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
  // The footer: "1–25 of M · K selected" on the left; on the right, the rows choice and ‹ page / pages ›.
  let size = DEFAULT_PAGE_SIZE, page = 0;
  try { const n = Number(globalThis.sessionStorage?.getItem(ROWS_KEY)); if (PAGE_SIZES.includes(n)) size = n; } catch { /* not kept */ }
  const footText = el('span', { class: 'di-v-foot-text', role: 'status', 'aria-live': 'polite' });
  const rowsSel = el('select', { id: id + '-rows', class: 'di-v-rows' }, PAGE_SIZES.map(n => el('option', { value: String(n), text: String(n) })));
  rowsSel.value = String(size);
  const prevPage = el('button', { type: 'button', class: 'di-v-page', text: '‹', 'aria-label': 'Previous page', title: 'Previous page' });
  const nextPage = el('button', { type: 'button', class: 'di-v-page', text: '›', 'aria-label': 'Next page', title: 'Next page' });
  const pageText = el('span', { class: 'di-v-page-text' });
  const pager = el('span', { class: 'di-v-pager' }, [el('label', { for: rowsSel.id, text: 'Rows' }), rowsSel, prevPage, pageText, nextPage]);
  const footer = el('div', { class: 'di-v-footer' }, [footText, pager]);
  const page_ = () => pageOf(visible(allListed()), { page, size });
  function goPage(p) {
    const pg = pageOf(visible(allListed()), { page: p, size });
    if (pg.page === page) return;
    page = pg.page; memo = null;
    changed();
    say(`Page ${pg.page + 1} of ${pg.pages}.`);
  }
  prevPage.addEventListener('click', () => goPage(page - 1));
  nextPage.addEventListener('click', () => goPage(page + 1));
  rowsSel.addEventListener('change', () => {
    const first = page_().rows[0]?.id;
    size = Number(rowsSel.value) || DEFAULT_PAGE_SIZE;
    try { globalThis.sessionStorage?.setItem(ROWS_KEY, String(size)); } catch { /* not kept */ }
    const ids = visible(allListed()).map(v => v.id), i = ids.indexOf(first);
    page = i < 0 ? 0 : Math.floor(i / size); memo = null;
    changed();
  });
  headBox.addEventListener('click', () => {
    const r = cycleSelectAll({ selected: chosenSet(), visible: visibleIds(), memo });
    memo = r.memo;
    setChosen(r.selected);
    changed();
    say(r.state === 'all' ? `All ${plural(visibleIds().length, 'version')} on this page selected (${chosen.size} in all).` : chosen.size ? `${plural(chosen.size, 'version')} selected.` : 'None selected.');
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
      say(`All ${plural(visibleIds().length, 'version')} on this page selected (${chosen.size} in all).`);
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
  const closeFind = el('button', { type: 'button', class: 'di-v-dlg-close', text: '×', 'aria-label': 'Close the versions found', title: 'Close (Escape)' });
  // A dialog over the list (not a section above it), movable as every dialog is.
  const find = el('dialog', { class: 'di-v-dialog di-v-find', 'aria-labelledby': id + '-find-h' }, [
    el('div', { class: 'di-v-dlg-head' }, [el('h3', { id: id + '-find-h', tabindex: '0', text: 'Found in versions' }), closeFind]),
    el('span', { class: 'di-v-find-row' }, [stopButton]),
    findStatus, results, el('div', { class: 'di-v-actions' }, [nextHit, selectFound])
  ]);
  find.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFind.click(); } });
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
    if (mode === 'deleted') await setMode('versions');
    if (!find.open) find.show();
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
    if (find.open) find.close();
    results.replaceChildren(); results.hidden = true; selectFound.hidden = true; stopButton.hidden = true; nextHit.hidden = true;
    findStatus.textContent = '';
    rehighlight();
  }
  closeFind.addEventListener('click', () => { clearFind(); say('Find in versions closed.'); onFindClosed(); filterInput.focus({ preventScroll: true }); });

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
    deleteB.focus({ preventScroll: true });
  });

  showButtons();
  counted();
  return {
    /** What Find in versions found: a dialog, for the panel to hold. */
    find,
    /** The question they ask: a dialog, for the panel to hold. */
    confirm: askBox,
    /** "Deleted 1 version. Undo": for the editor to hold, so it stays when the panel closes. */
    notice,
    /** The button bar, the filter, and the list's header, for above the list. */
    top: el('div', { class: 'di-v-top' }, [bar, filterBar, head]),
    /** "1–25 of M · K selected", the rows choice, and the pages, for below the list. */
    footer,
    /** 'versions', or 'deleted' (Recently deleted). */
    get mode() { return mode; },
    setMode,
    /** The page of rows to draw: { rows, page, pages, from, size }. */
    page: () => page_(),
    /** Put back, or delete permanently, one version from Recently deleted (the detail dialog's buttons). */
    putBackOne(v) { return putBack([v]); },
    purgeOne(v) { return purge([v]); },
    /** Something else was done in the panel: the notice goes. */
    acted() { hideNotice(); },
    get query() { return query; },
    get chosen() { return chosenSet(); },
    checkbox, listKeydown, rowClick,
    /** The versions to list now (the filter applied). */
    visible,
    /** The list was drawn again: forget versions no longer there, and update the bar and the footer. */
    listed() {
      const ids = new Set(allListed().map(v => v.id));
      for (const k of [...chosen.keys()]) if (!ids.has(k)) chosen.delete(k);
      page = page_().page;   // kept inside the pages there now are
      counted();
    },
    /** Edit → Find in versions… without the Find window: the filter takes the cursor. */
    showFind() { filterInput.focus(); filterInput.select(); },
    /** The Find window's All versions: search with its query and options (compileFind's result). */
    findIn(q, how) { runFind(q, how); },
    /** Delete one version (the dialog's Delete): it becomes the selection, and goes as Delete in the bar sends it. */
    removeOne(v) { chosen.clear(); chosen.set(v.id, v); anchor = v.id; changed(); return deleteVersions([v]); },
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
    /**
     * The panel is closing: stop a search and any question. Undo and Redo keep their history (and the notice stays),
     * so a delete can still be taken back after the panel closes and opens again.
     */
    stop() { searching?.abort(); filtering?.abort(); answer?.(false); if (find.open) find.close(); counted(); }
  };
}
