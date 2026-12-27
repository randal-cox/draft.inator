// draft.inator: Tools → Compare versions… and Tools → Who wrote what. Two panels in the preview's place (as the
// Versions panel is), so the writer can keep the text in view. Both read the versions the editor keeps (the host's
// store, or this browser's), and change nothing: they never make a version and never touch the text.
//
// Compare versions…: any two versions, or a version and the current text, word by word (merge.js's compare:
// paragraphs aligned first, so a moved paragraph shows as moved; markers whole), inline or side by side, drawn by
// diff-view.js (the Versions panel's own drawing), with Next change and Previous change and a summary.
//
// Who wrote what: the current text (or any version), each stretch underlined in its composer's colour and line style
// (authorship.js's blame), a legend (people, words, share), filters (one person; people or models), and on hover or
// focus what's known ("Ada Quinn, 20 Dec, replaced Jun Park's wording"). Unknown stays unknown.
//
// Plain browser JavaScript; no inline handlers and no style attributes (colours are classes, di-ww-c0 to di-ww-c5;
// the tooltip is placed through CSSOM custom properties, which a strict Content Security Policy allows).
import { compare } from './merge.js';
import { fromCompare, renderInline, renderSideBySide, moveToChange, commentChipNodes, renderThreadChanges } from './diff-view.js';
import { storeless, threadChanges } from './comments.js';
import { blame, blameText, runs, legend, describe, compareSummary, readHistory, actorLabel, personKey, dayLabel } from './authorship.js';
import { kindLabel, whenLabel } from './versions.js';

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
const NOW = 'now';
/** "87%", or "under 1%" for a share that would round to nothing. */
export const sharePct = x => (x > 0 && x < 0.005 ? 'under 1%' : `${Math.round(x * 100)}%`);

/** A version in a list of choices: "21 Dec, 12:00 · Mara Ellison · merged". */
export function versionChoiceLabel(v, { now } = {}) {
  return [whenLabel(v.at, { now }), actorLabel(v.actor) || 'unknown', v.name ? `“${v.name}”` : kindLabel(v)].join(' · ');
}

// The parts both panels share: a heading, Close, a note, Escape to close, focus back to the text when closed.
function shell({ title, onClose, icon }) {
  const id = 'di-h-' + ++uid;
  // The tool's icon from the Tools menu (editor.js passes its maker; aria-hidden, so the heading reads as its words).
  const heading = el('h2', { id: id + '-h', tabindex: '-1' }, [icon?.(), title].filter(Boolean));
  const closeButton = el('button', { type: 'button', class: 'di-quiet', text: 'Close' });
  const note = el('p', { class: 'di-v-note', role: 'status', 'aria-live': 'polite' });
  const element = el('section', { class: 'di-pane di-versions di-history', 'aria-labelledby': id + '-h', hidden: true }, [el('div', { class: 'di-v-head' }, [heading, closeButton]), note]);
  let open = false;
  const api = {
    id, element, heading, note,
    get isOpen() { return open; },
    show() { open = true; element.hidden = false; },
    close() { if (!open) return; open = false; element.hidden = true; onClose?.(); },
    say(msg) { note.textContent = msg; }
  };
  closeButton.addEventListener('click', () => api.close());
  element.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); api.close(); } });
  return api;
}

async function listAll(store, limit = 400) {
  const out = [];
  let before, more = true;
  while (more && out.length < limit) {
    const r = await store.list({ ...(before ? { before } : {}), limit: Math.min(100, limit - out.length) });
    out.push(...r.items); more = !!r.more && r.items.length > 0; before = r.items[r.items.length - 1]?.id;
  }
  return out;   // newest first
}

/**
 * Tools → Compare versions….
 * @param {{ store: object, getText: () => string, announce: (msg: string) => void, onClose: () => void }} p
 */
export function createComparePanel({ store, getText, announce, onClose, icon }) {
  const s = shell({ title: 'Compare versions', onClose, icon });
  const { id } = s;
  const older = el('select', { id: id + '-a' }), newer = el('select', { id: id + '-b' });
  const swap = el('button', { type: 'button', class: 'di-quiet', text: 'Swap' });
  const inline = el('input', { type: 'radio', name: id + '-view', id: id + '-inline', value: 'inline', checked: true });
  const sbs = el('input', { type: 'radio', name: id + '-view', id: id + '-sbs', value: 'side' });
  const prev = el('button', { type: 'button', class: 'di-quiet', text: 'Previous change' });
  const next = el('button', { type: 'button', class: 'di-quiet', text: 'Next change' });
  const summary = el('p', { class: 'di-v-summary', role: 'status' });
  const legendLine = el('p', { class: 'di-v-legend' }, [el('del', { text: 'only in the older' }), document.createTextNode(' · '), el('ins', { text: 'only in the newer' })]);
  const diff = el('div', { class: 'di-v-diff', role: 'region', 'aria-label': 'What changed between the two' });
  // The comment threads: said in words (comments.js threadChanges), never compared as their JSON.
  const threadsBox = el('div', { class: 'di-v-threads-box', role: 'region', 'aria-label': 'What changed in the comments', hidden: true });
  s.element.append(
    el('div', { class: 'di-cmp-pick' }, [
      el('label', { for: older.id }, ['Older', older]), el('label', { for: newer.id }, ['Newer', newer]), swap]),
    // Two radios drawn as a segmented control: each input comes just before its label, so the label shows its state.
    el('fieldset', { class: 'di-cmp-view' }, [el('legend', { text: 'Show' }),
      el('div', { class: 'di-seg' }, [inline, el('label', { for: inline.id, text: 'Inline' }), sbs, el('label', { for: sbs.id, text: 'Side by side' })])]),
    el('div', { class: 'di-v-tools' }, [legendLine, prev, next]), summary, threadsBox, diff);

  let items = [], at = -1;
  const texts = new Map();
  const textOf = async v => {
    if (v === NOW) return getText();
    if (!texts.has(v)) texts.set(v, (await store.read(v)).text);
    return texts.get(v);
  };
  const label = v => (v === NOW ? 'the current text' : versionChoiceLabel(items.find(x => x.id === v) || { at: '' }));
  async function draw() {
    at = -1;
    const a = older.value, b = newer.value;
    if (!a || !b) return;
    let ta, tb;
    try { [ta, tb] = await Promise.all([textOf(a), textOf(b)]); }
    catch (e) { s.say('That version couldn’t be read: ' + (e?.message || e)); return; }
    const threads = threadChanges(ta, tb), sa = storeless(ta), sb = storeless(tb);
    const r = compare(sa.text, sb.text), blocks = fromCompare(r, sa.text, sb.text);
    const comments = threads.filter(c => c.kind !== 'unreadable').length;
    const sum = compareSummary(r, { tags: blocks.reduce((n, x) => n + (x.notes?.length || 0), 0), comments });
    renderThreadChanges(threadsBox, a === b ? [] : threads);
    summary.textContent = a === b ? 'The same version on both sides.' : ta === tb ? 'These two are the same.' : `From ${label(a)} to ${label(b)}: ${sum.text}.`;
    const labels = { del: 'Paragraph only in the older', ins: 'Paragraph only in the newer', moved: 'Moved here in the newer', movedFrom: 'Was here in the older (moved)',
      older: 'Older: ' + label(a), newer: 'Newer: ' + label(b) };
    (sbs.checked ? renderSideBySide : renderInline)(diff, blocks, labels);
  }
  function fill() {
    const opts = sel => {
      const keep = sel.value;
      sel.replaceChildren(el('option', { value: NOW, text: 'The current text' }), ...items.map(v => el('option', { value: v.id, text: versionChoiceLabel(v) })));
      if (keep && [...sel.options].some(o => o.value === keep)) sel.value = keep;
    };
    opts(older); opts(newer);
  }
  const move = step => { const r = moveToChange(diff, at, step); if (r.at < 0) { s.say('No changes to move between.'); return; } at = r.at; s.say(`Change ${r.at + 1} of ${r.of}.`); };
  prev.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  older.addEventListener('change', draw); newer.addEventListener('change', draw);
  inline.addEventListener('change', draw); sbs.addEventListener('change', draw);
  swap.addEventListener('click', () => { const x = older.value; older.value = newer.value; newer.value = x; draw(); });

  return {
    element: s.element,
    get isOpen() { return s.isOpen; },
    close: () => s.close(),
    say: s.say,
    /** Open it; `pick`: { older, newer } (version ids, or 'now'). Default: the newest version against the current text. */
    async open(pick = {}) {
      s.show();
      try { items = await listAll(store); } catch (e) { s.say('The versions couldn’t be read: ' + (e?.message || e)); items = []; }
      fill();
      older.value = pick.older && [...older.options].some(o => o.value === pick.older) ? pick.older : items[0]?.id || NOW;
      newer.value = pick.newer && [...newer.options].some(o => o.value === pick.newer) ? pick.newer : NOW;
      if (!items.length) s.say('No versions yet: there is only the current text to compare.');
      await draw();
      s.heading.focus();
      announce(`Compare versions: ${items.length} version${items.length === 1 ? '' : 's'} to choose from.`);
    },
    /** Set both sides and compare (for hosts and tests). */
    async choose(a, b) { older.value = a; newer.value = b; await draw(); },
    async refresh() { if (!s.isOpen) return; items = await listAll(store); fill(); await draw(); },
    textChanged() { if (s.isOpen && (older.value === NOW || newer.value === NOW)) draw(); }
  };
}

/** How many colours (and line styles) the panel has; more people than this share them, told apart by their labels. */
export const PALETTE_SIZE = 6;

/**
 * Who gets which colour: people in order of first appearance in the history (so a colour doesn't move as the text
 * changes), models and humans alike; unknown is always its own (grey, dotted).
 * @returns {Map<string, number>}  personKey → colour index
 */
export function colourMap(versions) {
  const m = new Map();
  const see = a => { const k = personKey(a); if (k !== 'unknown' && !m.has(k)) m.set(k, m.size % PALETTE_SIZE); };
  for (const v of versions) { see(v.actor); for (const s of v.sources || []) if (s.actor) see(s.actor); }
  return m;
}

/**
 * Tools → Who wrote what.
 * @param {{ store: object, getText: () => string, actor?: () => object|null, announce: (msg: string) => void, onClose: () => void }} p
 */
export function createAuthorshipPanel({ store, getText, actor = () => null, announce, onClose, icon }) {
  const s = shell({ title: 'Who wrote what', onClose, icon });
  const { id } = s;
  const asOf = el('select', { id: id + '-of' });
  const show = el('select', { id: id + '-show' });
  const legendTable = el('table', { class: 'di-ww-legend' });
  const explain = el('p', { class: 'di-v-legend', text: 'Each stretch is underlined in the colour and line of the person whose version brought it in. Hover or focus a stretch (Tab to the text, then the arrow keys) to see who, when, and how. Words whose origin isn’t recorded are marked unknown, never guessed.' });
  const textBox = el('div', { class: 'di-ww-text', role: 'region', tabindex: '0', 'aria-label': 'The text, marked by who wrote each stretch. Arrow keys move between stretches.' });
  const tip = el('div', { class: 'di-ww-tip', role: 'tooltip', id: id + '-tip', hidden: true });
  s.element.append(
    el('div', { class: 'di-cmp-pick' }, [el('label', { for: asOf.id }, ['Text', asOf]), el('label', { for: show.id }, ['Show', show])]),
    legendTable, explain, textBox, tip);

  let history = { versions: [], truncated: false }, result = null, colours = new Map(), spans = [], focusAt = -1;

  const cls = x => {
    const k = personKey(x?.who);
    if (k === 'unknown') return 'di-ww-unknown';
    return `di-ww-c${colours.get(k) ?? 0}` + (x.who.kind === 'model' ? ' di-ww-model' : '');
  };
  function matches(x) {
    const f = show.value;
    if (!f || f === 'all') return true;
    if (f === 'humans') return !!x?.who && x.who.kind !== 'model';
    if (f === 'models') return x?.who?.kind === 'model';
    return personKey(x?.who) === f;
  }
  function drawLegend(lg) {
    const row = p => {
      const sample = el('span', { class: 'di-ww-swatch ' + (p.key === 'unknown' ? 'di-ww-unknown' : `di-ww-c${colours.get(p.key) ?? 0}` + (p.kind === 'model' ? ' di-ww-model' : '')), 'aria-hidden': 'true', text: 'Abc' });
      const name = p.key === 'unknown' ? 'Unknown' : actorLabel(p.actor);
      const kind = p.key === 'unknown' ? 'not recorded' : p.kind === 'model' ? 'model' : p.kind === 'system' ? 'system' : 'person';
      return el('tr', {}, [el('th', { scope: 'row' }, [sample, ' ', name]), el('td', { text: kind }),
        el('td', { text: String(p.words) }), el('td', { text: sharePct(p.share) }),
        el('td', { text: p.accepted ? `${p.accepted} accepted by others` : '' })]);
    };
    legendTable.replaceChildren(el('caption', { text: `Who wrote the ${lg.words} words` }),
      el('thead', {}, [el('tr', {}, ['Who', 'Kind', 'Words', 'Share', 'Notes'].map(t => el('th', { scope: 'col', text: t })))]),
      el('tbody', {}, lg.people.map(row)));
    const keep = show.value;
    show.replaceChildren(el('option', { value: 'all', text: 'Everyone' }), el('option', { value: 'humans', text: 'People only' }), el('option', { value: 'models', text: 'Models only' }),
      ...lg.people.map(p => el('option', { value: p.key, text: p.key === 'unknown' ? 'Unknown only' : `Only ${actorLabel(p.actor)}` })));
    if ([...show.options].some(o => o.value === keep)) show.value = keep;
  }
  function drawText() {
    textBox.replaceChildren(); spans = []; focusAt = -1;
    if (!result) return;
    for (const r of runs(result)) {
      const t = result.text.slice(r.start, r.end);
      if (!r.attr) { textBox.append(...commentChipNodes(t)); continue; }
      const on = matches(r.attr);
      const span = el('span', { class: 'di-ww-run ' + (on ? cls(r.attr) : 'di-ww-dim'), 'data-i': String(spans.length) }, commentChipNodes(t));
      textBox.append(span);
      spans.push({ span, attr: r.attr, on });
    }
  }
  async function compute() {
    const which = asOf.value || NOW;
    const b = blame(history.versions, { truncated: history.truncated });
    const newest = history.versions[history.versions.length - 1];
    result = which === NOW ? blameText(newest ? b.get(newest.id) : null, storeless(getText()).text, { actor: actor() }) : b.get(which);
    if (!result) { s.say('That version couldn’t be read.'); return; }
    const lg = legend(result);
    drawLegend(lg); drawText();
    const top = lg.people.filter(p => p.key !== 'unknown').slice(0, 3).map(p => `${actorLabel(p.actor)} ${sharePct(p.share)}`).join(', ');
    s.say(`${lg.people.length} ${lg.people.length === 1 ? 'source' : 'sources'} of wording${top ? ': ' + top : ''}.` + (history.truncated ? ' Only the newest versions were read: words older than them show as unknown.' : '') + (result.simplified ? ' Part of it was too long to compare word by word: those words show as unknown.' : ''));
  }
  function tipFor(i, anchor) {
    const sp = spans[i];
    if (!sp) { tip.hidden = true; return; }
    tip.textContent = describe(sp.attr);
    tip.hidden = false;
    const box = s.element.getBoundingClientRect(), r = anchor.getBoundingClientRect();
    tip.style.setProperty('--di-tip-x', `${Math.max(0, r.left - box.left)}px`);
    tip.style.setProperty('--di-tip-y', `${r.bottom - box.top + s.element.scrollTop + 4}px`);
  }
  textBox.addEventListener('mouseover', e => { const t = e.target.closest('.di-ww-run'); if (t) tipFor(+t.dataset.i, t); });
  textBox.addEventListener('mouseleave', () => { if (document.activeElement !== textBox) tip.hidden = true; });
  // The text is one stop for Tab; the arrow keys move a highlight between stretches, which the tooltip describes and
  // a screen reader hears (aria-activedescendant names the stretch; the tooltip describes it).
  function focusRun(i) {
    if (!spans.length) return;
    spans[focusAt]?.span.classList.remove('di-ww-current');
    focusAt = (i + spans.length) % spans.length;
    const sp = spans[focusAt];
    sp.span.id = sp.span.id || `${id}-r${focusAt}`;
    sp.span.classList.add('di-ww-current');
    textBox.setAttribute('aria-activedescendant', sp.span.id);
    sp.span.setAttribute('aria-describedby', tip.id);
    sp.span.scrollIntoView?.({ block: 'nearest' });
    tipFor(focusAt, sp.span);
    s.say(`${describe(sp.attr)}: “${sp.span.textContent.trim().slice(0, 80)}”`);
  }
  textBox.addEventListener('keydown', e => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (e.key === 'Home') { e.preventDefault(); focusRun(0); return; }
    if (e.key === 'End') { e.preventDefault(); focusRun(spans.length - 1); return; }
    if (!step) return;
    e.preventDefault();
    // With a filter on, move between the stretches it shows.
    let i = focusAt < 0 ? (step > 0 ? -1 : 0) : focusAt;
    for (let n = 0; n < spans.length; n++) { i = (i + step + spans.length) % spans.length; if (spans[i].on) break; }
    focusRun(i);
  });
  textBox.addEventListener('focus', () => { if (focusAt >= 0) tipFor(focusAt, spans[focusAt].span); });
  textBox.addEventListener('blur', () => { tip.hidden = true; });
  show.addEventListener('change', () => { drawText(); s.say(show.value === 'all' ? 'Showing everyone.' : `Showing: ${show.selectedOptions[0]?.text}.`); });
  asOf.addEventListener('change', compute);

  return {
    element: s.element,
    get isOpen() { return s.isOpen; },
    close: () => s.close(),
    say: s.say,
    async open() {
      s.show();
      s.say('Reading the versions…');
      try { history = await readHistory(store); history = { ...history, versions: history.versions.map(v => ({ ...v, text: storeless(v.text).text })) }; } catch (e) { s.say('The versions couldn’t be read: ' + (e?.message || e)); history = { versions: [], truncated: false }; }
      colours = colourMap(history.versions);
      const keep = asOf.value;
      asOf.replaceChildren(el('option', { value: NOW, text: 'The current text' }), ...[...history.versions].reverse().map(v => el('option', { value: v.id, text: versionChoiceLabel(v) })));
      if ([...asOf.options].some(o => o.value === keep)) asOf.value = keep;
      await compute();
      s.heading.focus();
      announce('Who wrote what: ' + s.note.textContent);
    },
    async refresh() { if (s.isOpen) await this.open(); },
    textChanged() { if (s.isOpen && asOf.value === NOW) compute(); },
    /** For hosts and tests: the current result ({ text, attr }) and its legend. */
    get result() { return result; },
    dayLabel
  };
}
