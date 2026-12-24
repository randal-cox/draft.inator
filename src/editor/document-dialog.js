// draft.inator: File → Document settings…, the dialog. Each setting (document.js) as a labelled control in its group's
// fieldset, saying where its value comes from (built-in, the site, the collection, or this article), with a way back
// to the inherited value. The preview follows each change as it's made; Cancel (or Escape) puts it back; Save writes
// only what changed. A real form: labels, fieldset names, keyboard order, and a polite live example of how things now
// read. No inline handlers, no inline styles: the host's Content Security Policy is strict.
import { SETTINGS, GROUPS, LAYER_NAMES, BUNDLES, describeDocument, getPath, withSetting, documentChanges, documentNames, captionSeparator, validValue, sameValue, shortValue, inTextKind, endOrder } from './document.js';

/** The dialog's tabs, in order, and the groups each holds. */
export const DOCUMENT_TABS = Object.freeze([
  { id: 'general', label: 'General', groups: ['general'] },
  { id: 'numbering', label: 'Numbering', groups: ['numbering', 'words'] },
  { id: 'placement', label: 'Placement', groups: ['placement'] },
  { id: 'citations', label: 'Citations', groups: ['citations'] }]);

/**
 * Which tab a key moves to in a vertical tab list (Up and Down, also Left and Right; Home and End), wrapping; null
 * for any other key.
 */
export function tabKey(key, index, count) {
  if (key === 'ArrowDown' || key === 'ArrowRight') return (index + 1) % count;
  if (key === 'ArrowUp' || key === 'ArrowLeft') return (index - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

let uid = 0;
// A value as a writer reads it: a choice by its name ("By section"), a word in quotes, nothing as "(nothing)".
const show = (v, s) => {
  if (s && (s.type === 'order' || s.type === 'set' || s.type === 'choice')) return shortValue(s, v);
  if (Array.isArray(v)) return v.join(', ') || 'nothing';
  return v === '' ? '(nothing)' : typeof v === 'string' ? `“${v}”` : String(v);
};

/**
 * Open the dialog.
 * @param {object} bridge  What the editor gives it:
 * @param {Function} bridge.el  The editor's element maker.
 * @param {HTMLElement} bridge.root  Where the dialog goes.
 * @param {() => { layers: object, article: { readable: boolean, kept: string[] } }} bridge.state  The layers now.
 * @param {'article'|'host'} bridge.target  The layer the writer's settings go in (the front matter, or the host's).
 * @param {string} bridge.where  One sentence on where the dialog's button keeps them.
 * @param {string} [bridge.applyLabel='Save']  The button's words ("Save" when the editor stores them itself; "Apply",
 *   or the host's own, when they go to the host, which stores them with its own Save).
 * @param {(value: object|undefined) => void} bridge.preview  Draw the preview with this as the target layer.
 * @param {(value: object|undefined) => void} bridge.save  Keep it (throws with a message the writer can act on).
 * @param {() => void} bridge.cancel  Put the preview back.
 * @param {(message: string) => void} bridge.announce
 * @param {object} [bridge.refNames]  The host's refNames, which win over the words.
 */
export function openDocumentSettings(bridge) {
  const { el } = bridge;
  const opener = document.activeElement;
  const start = bridge.state();
  const target = bridge.target;
  const original = start.layers[target];
  let draft = original === undefined ? undefined : structuredClone(original);
  const readable = start.article.readable;
  const id = 'di-doc-' + (++uid);

  const inherited = layers => describeDocument({ ...layers, [target]: undefined });
  const resolved = () => describeDocument({ ...start.layers, [target]: draft });

  const title = el('h2', { id: id + '-t', text: 'Document settings' });
  const intro = el('p', { class: 'di-hint', text: 'How this text is numbered and worded. References renumber themselves: the text keeps its labels, never numbers. ' + bridge.where });
  const example = el('p', { class: 'di-doc-example', role: 'status', 'aria-live': 'polite', id: id + '-ex' });
  const error = el('p', { class: 'di-error', role: 'alert' });
  const cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const applyLabel = String(bridge.applyLabel || 'Save').trim() || 'Save';
  const saves = applyLabel === 'Save';
  const save = el('button', { type: 'submit', class: 'di-primary', text: applyLabel });
  const form = el('form', { method: 'dialog', class: 'di-doc-form', 'aria-describedby': id + '-intro' });
  intro.id = id + '-intro';
  const dialog = el('dialog', { class: 'di-dialog di-doc-dialog', 'aria-labelledby': title.id }, [form]);

  const parts = [title, intro];
  if (!readable) parts.push(el('p', { class: 'di-doc-warn', role: 'note', text: 'This page’s document: key is written in a form the editor keeps as is (on one line, or as a single value), so these settings come from the site, and they can’t be changed here. Change them in the file itself.' }));

  const rows = new Map();
  const groupFieldset = g => {
    const fs = el('fieldset', { class: 'di-doc-group' }, [el('legend', { text: g.label })]);
    for (const s of SETTINGS.filter(x => x.group === g.id)) {
      const rid = `${id}-${s.path.replace(/\W/g, '-')}`;
      const fromId = rid + '-from', hintId = rid + '-hint';
      const from = el('span', { class: 'di-doc-from', id: fromId });
      const reset = el('button', { type: 'button', class: 'di-link-button di-doc-reset' });
      const note = el('p', { class: 'di-doc-note', hidden: true });
      const hint = s.hint ? el('p', { class: 'di-hint', id: hintId, text: s.hint }) : null;
      const describedBy = [fromId, hint && hintId].filter(Boolean).join(' ');
      const meta = el('div', { class: 'di-doc-meta' }, [from, reset]);
      let control, read, write, extra = null;
      if (s.type === 'choice' && s.choices.length <= 2) {
        // A pair of choices: radios, in a fieldset of their own so a screen reader names the question.
        const radios = s.choices.map((c, i) => {
          const r = el('input', { type: 'radio', name: rid, id: `${rid}-${i}`, value: String(c.value), disabled: !readable });
          r.addEventListener('change', () => changed(s, c.value));
          return { r, c, label: el('label', { for: `${rid}-${i}`, class: 'di-doc-radio' }, [r, document.createTextNode(' ' + c.label)]) };
        });
        control = el('fieldset', { class: 'di-doc-choice', 'aria-describedby': describedBy }, [el('legend', { text: s.label }), ...radios.map(x => x.label)]);
        read = () => radios.find(x => x.r.checked)?.c.value;
        write = v => radios.forEach(x => { x.r.checked = x.c.value === v; });
        fs.append(el('div', { class: 'di-doc-row', 'data-path': s.path }, [control, meta, hint, note].filter(Boolean)));
      } else if (s.type === 'choice') {
        control = el('select', { id: rid, 'aria-describedby': describedBy, disabled: !readable }, s.choices.map(c => el('option', { value: String(c.value), text: c.label })));
        control.addEventListener('change', () => changed(s, s.choices[control.selectedIndex].value));
        read = () => s.choices[control.selectedIndex]?.value;
        write = v => { const i = s.choices.findIndex(c => c.value === v); if (i >= 0) control.selectedIndex = i; };
        if (s.path === 'citations.style') extra = el('p', { class: 'di-hint di-doc-intext', id: rid + '-intext' });
        fs.append(el('div', { class: 'di-doc-row', 'data-path': s.path }, [el('label', { for: rid, text: s.label }), control, extra, meta, hint, note].filter(Boolean)));
      } else if (s.type === 'set') {
        // Checkboxes, one per part, in a fieldset that names the question.
        const boxes = s.items.map((it, i) => {
          const c = el('input', { type: 'checkbox', id: `${rid}-${i}`, value: it.value, disabled: !readable });
          c.addEventListener('change', () => changed(s, s.items.filter((x, j) => boxes[j].c.checked).map(x => x.value)));
          return { c, it, label: el('label', { for: `${rid}-${i}`, class: 'di-doc-radio' }, [c, document.createTextNode(' ' + it.label)]) };
        });
        control = el('fieldset', { class: 'di-doc-choice di-doc-set', 'aria-describedby': describedBy }, [el('legend', { text: s.label }), ...boxes.map(x => x.label)]);
        read = () => s.items.filter((x, j) => boxes[j].c.checked).map(x => x.value);
        write = v => boxes.forEach(x => { x.c.checked = v.includes(x.it.value); });
        fs.append(el('div', { class: 'di-doc-row', 'data-path': s.path }, [control, meta, hint, note].filter(Boolean)));
      } else if (s.type === 'order') {
        // A list in order, each part with Move up and Move down (buttons, so it works from the keyboard and a screen
        // reader names each); focus stays on the part moved.
        const labelId = rid + '-label';
        const list = el('ol', { class: 'di-doc-order', 'aria-labelledby': labelId, 'aria-describedby': describedBy });
        let value = [];
        const move = (part, by) => {
          const v = [...value], i = v.indexOf(part), j = i + by;
          if (i < 0 || j < 0 || j >= v.length) return;
          [v[i], v[j]] = [v[j], v[i]];
          changed(s, v);
          const name = s.items.find(x => x.value === part).label;
          bridge.announce(`${name} moved to ${j + 1} of ${v.length}.`);
          const again = list.querySelector(`[data-part="${part}"] [data-by="${by}"]`);
          (again && !again.disabled ? again : list.querySelector(`[data-part="${part}"] button:not([disabled])`))?.focus();
        };
        write = v => {
          value = endOrder({ placement: { end_order: v } });
          list.replaceChildren(...value.map((part, i) => {
            const name = s.items.find(x => x.value === part).label;
            const up = el('button', { type: 'button', class: 'di-quiet di-doc-move', 'data-by': '-1', 'aria-label': `Move ${name} up`, text: '↑', disabled: !readable || i === 0 });
            const down = el('button', { type: 'button', class: 'di-quiet di-doc-move', 'data-by': '1', 'aria-label': `Move ${name} down`, text: '↓', disabled: !readable || i === value.length - 1 });
            up.addEventListener('click', () => move(part, -1)); down.addEventListener('click', () => move(part, 1));
            return el('li', { 'data-part': part }, [el('span', { text: name }), up, down]);
          }));
        };
        read = () => value;
        control = list;
        fs.append(el('div', { class: 'di-doc-row', 'data-path': s.path }, [el('span', { class: 'di-doc-label', id: labelId, text: s.label }), list, meta, hint, note].filter(Boolean)));
      } else {
        const listId = rid + '-list';
        const list = el('datalist', { id: listId }, (s.suggestions || []).filter(Boolean).map(w => el('option', { value: w })));
        control = el('input', { type: 'text', id: rid, class: 'di-short', list: listId, maxlength: String(s.max), autocomplete: 'off', spellcheck: 'false', 'aria-describedby': describedBy, disabled: !readable });
        control.addEventListener('input', () => {
          const v = control.value;
          if (!validValue(s, v)) { note.textContent = s.empty ? 'Too long, or not one line.' : 'Needs a word: it can’t be empty.'; note.hidden = false; control.setAttribute('aria-invalid', 'true'); return; }
          control.removeAttribute('aria-invalid');
          changed(s, v);
        });
        read = () => control.value;
        write = v => { if (control.value !== v) control.value = v; };
        fs.append(el('div', { class: 'di-doc-row', 'data-path': s.path }, [el('label', { for: rid, text: s.label }), control, list, meta, hint, note].filter(Boolean)));
      }
      reset.addEventListener('click', () => {
        draft = withSetting(draft, s.path, undefined);
        if (draft && !Object.keys(draft).length) draft = original === undefined ? undefined : {};
        sync();
        const r = resolved();
        bridge.announce(`${s.label}: back to the ${sourceName(r, s.path)} setting, ${show(getPath(r.settings, s.path), s)}.`);
        (rows.get(s.path).focusable() || save).focus();
      });
      rows.set(s.path, { s, from, reset, note, write, read, control, extra,
        focusable: () => (control.tagName === 'FIELDSET' ? control.querySelector('input:checked') || control.querySelector('input') : control.tagName === 'OL' ? control.querySelector('button:not([disabled])') : control) });
    }
    return fs;
  };

  // The bundle: what it is, what it set, and what was changed since ("APA 7, changed: figures inline").
  const bundleBox = el('div', { class: 'di-doc-bundle' });
  const bundleSummaryLine = el('p', { class: 'di-doc-bundle-summary', role: 'status', 'aria-live': 'polite', id: id + '-bundle' });
  const bundleAbout = el('p', { class: 'di-hint' });
  const bundleList = el('ul', { class: 'di-doc-bundle-list', 'aria-label': 'What the bundle sets' });
  const bundleClear = el('button', { type: 'button', class: 'di-link-button', text: 'Use the bundle’s values again' });
  bundleBox.append(bundleSummaryLine, bundleAbout, bundleList, bundleClear);
  bundleClear.addEventListener('click', () => {
    const r = resolved();
    if (!r.bundle) return;
    for (const p of r.bundle.changed) if (getPath(draft, p) !== undefined) draft = withSetting(draft, p, undefined);
    sync();
    bridge.announce(`Back to the ${r.bundle.label} bundle’s values for this article’s changes.`);
    (rows.get('bundle').focusable() || save).focus();
  });

  // Tabs down the left: a tab list (Up and Down move and show; Home and End), each panel a group or two.
  const tablist = el('div', { role: 'tablist', 'aria-orientation': 'vertical', 'aria-label': 'Settings', class: 'di-doc-tabs' });
  const panels = el('div', { class: 'di-doc-panels' });
  const tabs = DOCUMENT_TABS.map((t, i) => {
    const tab = el('button', { type: 'button', role: 'tab', id: `${id}-tab-${t.id}`, 'aria-controls': `${id}-panel-${t.id}`, 'aria-selected': i === 0 ? 'true' : 'false', tabindex: i === 0 ? '0' : '-1', text: t.label, class: 'di-doc-tab' });
    const panel = el('div', { role: 'tabpanel', id: `${id}-panel-${t.id}`, 'aria-labelledby': tab.id, class: 'di-doc-panel', hidden: i !== 0 });
    for (const gid of t.groups) panel.append(groupFieldset(GROUPS.find(g => g.id === gid)));
    if (t.id === 'general') panel.append(bundleBox);
    if (t.id === 'citations') panel.append(el('p', { class: 'di-hint', text: 'Notes style (citations as footnotes, as in Chicago’s notes and bibliography) and a sort order of your own wait on citation.inator; each style sorts its list in its own way.' }));
    tablist.append(tab); panels.append(panel);
    return { tab, panel, t };
  });
  const showTab = (i, focus) => {
    tabs.forEach((x, j) => { x.tab.setAttribute('aria-selected', String(i === j)); x.tab.tabIndex = i === j ? 0 : -1; x.panel.hidden = i !== j; });
    if (focus) tabs[i].tab.focus();
  };
  tabs.forEach((x, i) => {
    x.tab.addEventListener('click', () => showTab(i, true));
    x.tab.addEventListener('keydown', e => { const to = tabKey(e.key, i, tabs.length); if (to === null) return; e.preventDefault(); showTab(to, true); });
  });
  parts.push(el('div', { class: 'di-doc-body' }, [tablist, panels]));

  const unknown = start.article.kept.concat(describeDocument({ [target]: original }).notes.filter(n => n.layer === target && n.problem === 'unknown').map(n => n.path));
  if (unknown.length) parts.push(el('p', { class: 'di-hint di-doc-kept', text: `Also in this article’s settings, kept as written: ${unknown.join(', ')}.` }));
  parts.push(example, error, el('div', { class: 'di-actions' }, [cancel, save]));
  form.append(...parts);

  function changed(s, v) {
    draft = withSetting(draft, s.path, v);
    sync();
  }

  // Bring every row, the example, Save, and the preview up to date with the draft.
  const layerName = layer => (layer === 'builtIn' ? 'built-in' : LAYER_NAMES[layer].toLowerCase());
  // Where a value comes from, in words: "site’s APA 7 bundle", or a layer's name.
  const sourceName = (r, path) => (!r.bundled?.[path] ? layerName(r.from[path])
    : r.from[path] === target ? `${BUNDLES[r.bundled[path]].label} bundle’s` : `${layerName(r.from[path])}’s ${BUNDLES[r.bundled[path]].label} bundle`);
  function sync() {
    const r = resolved(), up = inherited(start.layers);
    for (const [path, row] of rows) {
      // What removing this one setting would give: the layers below and, here, the article's bundle.
      const below = mine0 => (mine0 === undefined ? up : describeDocument({ ...start.layers, [target]: withSetting(draft, path, undefined) }));
      const upHere = below(getPath(draft, path));
      const mine = getPath(draft, path), v = getPath(r.settings, path), was = getPath(upHere.settings, path);
      if (row.extra) { const k = inTextKind(v); row.extra.textContent = k ? `Cites in the text: ${k}.` : 'Cites in the text as the site’s style does.'; }
      const set = mine !== undefined && validValue(row.s, mine);
      row.write(v);
      if (row.control.getAttribute('aria-invalid') === 'true' && validValue(row.s, row.read())) row.control.removeAttribute('aria-invalid');
      const bundledHere = r.bundled?.[path] && r.from[path] === target;
      row.from.textContent = set ? 'Set for this article' : bundledHere ? `From: the ${BUNDLES[r.bundled[path]].label} bundle` : `From: ${r.bundled?.[path] ? 'the ' : ''}${sourceName(r, path)}`;
      row.reset.hidden = !set || !readable;
      row.reset.textContent = `Use the ${sourceName(upHere, path)} setting (${show(was, row.s)})`;
      row.reset.setAttribute('aria-label', `${row.s.label}: use the ${sourceName(upHere, path)} setting, ${show(was, row.s)}`);
      if (mine !== undefined && !validValue(row.s, mine)) {
        row.note.textContent = `This article says ${show(mine, null)}, which this setting doesn’t take: kept as written, and the inherited value used.`;
        row.note.hidden = false;
      } else if (row.control.getAttribute('aria-invalid') !== 'true') row.note.hidden = true;
    }
    // The bundle, and what has been changed since it was chosen.
    if (r.bundle) {
      const def = BUNDLES[r.bundle.id];
      bundleSummaryLine.textContent = `${r.bundle.summary}. A starting point, not a check that the page follows the style.`;
      bundleAbout.textContent = def.about;
      bundleList.replaceChildren(...r.bundle.sets.map(p => {
        const s = SETTINGS.find(x => x.path === p), own = getPath(BUNDLES[r.bundle.id].settings, p), now = getPath(r.settings, p);
        const changedHere = !sameValue(own, now, s);
        return el('li', { class: changedHere ? 'di-doc-changed' : '' }, [document.createTextNode(`${s.label}: ${show(own, s)}`),
          changedHere ? el('strong', { text: ` (changed: ${show(now, s)})` }) : null].filter(Boolean));
      }));
      bundleList.hidden = false; bundleAbout.hidden = false;
      bundleClear.hidden = !readable || !r.bundle.changed.some(p => getPath(draft, p) !== undefined);
    } else {
      bundleSummaryLine.textContent = 'No bundle: each setting on its own.';
      bundleList.replaceChildren(); bundleList.hidden = true; bundleAbout.hidden = true; bundleClear.hidden = true;
    }
    const names = { ...documentNames(r.settings), ...(bridge.refNames || {}) }, sep = captionSeparator(r.settings);
    const eqN = r.settings.numbering.equation_style === 'by_section' ? '2.1' : '1';
    example.textContent = `Reads as: equation (${eqN}), “${names.eq(eqN)}” in the text; “${names.fig(1)}${sep}” and “${names.tab(1)}${sep}” before captions.`;
    const dirty = readable && documentChanges(original, draft).paths.length > 0;
    if (dirty) { save.removeAttribute('aria-disabled'); save.removeAttribute('title'); }
    else { save.setAttribute('aria-disabled', 'true'); save.title = readable ? 'Nothing has changed yet' : 'These settings can’t be changed here'; }
    error.textContent = '';
    bridge.preview(draft);
  }

  let closed = false;
  function close(kept) {
    if (closed) return;
    closed = true;
    if (!kept) bridge.cancel();
    dialog.close(); dialog.remove();
    if (opener && opener.isConnected && typeof opener.focus === 'function' && !opener.closest('.di-menu')) opener.focus();
    else bridge.focus?.();
  }
  cancel.addEventListener('click', () => close(false));
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(false); });
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (save.getAttribute('aria-disabled') === 'true') { bridge.announce(save.title + '.'); return; }
    try {
      const { paths } = documentChanges(original, draft);
      bridge.save(draft);
      close(true);
      bridge.announce(`Document settings ${saves ? 'saved' : 'applied'}: ${paths.length} change${paths.length === 1 ? '' : 's'}.`);
    } catch (err) { error.textContent = (saves ? 'Not saved: ' : 'Not applied: ') + (err?.message || err); }
  });

  bridge.root.append(dialog);
  sync();
  dialog.showModal();
  const first = [...rows.values()][0];
  (first && readable ? first.focusable() : tabs[0].tab).focus();
  return dialog;
}
