// draft.inator: confirming probable captions after Import a file. A paper that sets its figures by hand (a bold
// "Figure 2" line, an italic title, the picture, an italic legend; no Word Caption style or SEQ field) comes in with
// its captions as text, since nothing marks them as captions for sure (src/editor/docx.js names them under "To
// check"). Here a person confirms each one: the dialog shows the picture (or the table) beside the paragraphs proposed
// as its caption, ticked as the layout suggests, and nothing moves until they click Attach (or Attach all as shown).
//
// The pure part (no DOM) reads the editor's current text, so the review can be reopened later and shows only what is
// still there: proposeCaptions(text, { seed, figure }) lists the items, captionFor(item, choice) says what the caption
// (or a table's title and caption) will be, and attachCaption(text, item, choice, figure) makes the edit: the chosen
// paragraphs leave the text and go into the figure's caption:, or the table's title: and caption:, every other option
// in the tag kept as written. openCaptionReview(editor) draws the dialog. No inline handlers, no inline styles.
import { findTables, parseTableOptions, writeTableOptions, isNumbered } from './tables.js';
import { proposeBoxes, boxFor, applyBox, applyBoxes, groupBoxes, describeLook, presetName, presetFrom, describePage } from './import-review.js';
import { writeBoxOpen, readBoxLine, resolveBox, boxClasses, boxStyleVars } from './box.js';

const LEAD = /^\s*([*_]{0,3})\s*(Figure|Fig\.|Fig|Table)\s+(\d+)\b/i;
const FIGURE_LINE = /^\{figure\s[^\n]*\}$/;
const LABEL = /^[a-z][a-z0-9]*:[a-z0-9][a-z0-9_-]*$/;

/**
 * The text's paragraphs (runs of lines between blank lines), each with what it is: 'figure' (a {figure …} line),
 * 'table', 'heading', 'list', 'block' (anything else the editor sets apart: a marker line, maths, code, a quote, a
 * footnote), or 'text'.
 * @returns {Array<{ start: number, end: number, text: string, kind: string }>}
 */
export function paragraphs(text) {
  const out = [], tables = findTables(text), lines = text.split('\n');
  let at = 0, from = -1, to = -1;
  const close = () => {
    if (from < 0) return;
    const start = from, end = to, t = text.slice(start, end);
    from = -1;
    const table = tables.find(x => x.start < end && x.end > start);
    if (table) {   // a wrapped table's lines can hold a blank line only inside {table}…{/table}: one paragraph
      const last = out[out.length - 1];
      if (last && last.table === table) { last.end = Math.max(last.end, end); last.text = text.slice(last.start, last.end); return; }
      const s0 = Math.min(start, table.start), e0 = Math.max(end, table.end);
      out.push({ start: s0, end: e0, text: text.slice(s0, e0), kind: 'table', table });
      return;
    }
    const kind = FIGURE_LINE.test(t.trim()) ? 'figure'
      : /^#{1,6}\s/.test(t) ? 'heading'
      : /^\s*([-*+]|\d+[.)])\s/.test(t) ? 'list'
      : /^\s*(\{|\$\$|```|~~~|>|\[\^[^\]]+\]:|<)/.test(t) ? 'block'
      : 'text';
    out.push({ start, end, text: t, kind });
  };
  for (const line of lines) {
    if (!line.trim()) close();
    else { if (from < 0) from = at; to = at + line.length; }
    at += line.length + 1;
  }
  close();
  return out;
}

// A paragraph wholly in emphasis (*…*, **…**, _…_): the paper's styling of a caption as a whole, not words stressed.
const wrapped = s => { const m = /^([*_]{1,3})(?![\s*_])([\s\S]*?\S)\1$/.exec(s.trim()); return m && !m[2].includes(m[1]) ? m : null; };
export const unwrap = s => { const t = s.trim().replace(/\s*\n\s*/g, ' '), m = wrapped(t); return m ? m[2] : t; };

/** A caption's leading "Figure 2." (or "Fig. 2:", "**Table 3.**"), taken off; emphasis around it alone goes with it. */
export function stripNumber(s) {
  const m = /^([*_]{0,3})\s*(?:Figure|Fig\.|Fig|Table)\s+\d+\s*([.:–—-])?\s*/i.exec(s);
  if (!m) return s;
  let rest = s.slice(m[0].length);
  if (m[1]) {
    const close = new RegExp('^' + m[1].replace(/[*]/g, '\\*') + '\\s*([.:–—-]\\s*)?');
    const c = close.exec(rest);
    rest = c ? rest.slice(c[0].length) : m[1] + rest;   // "**Figure 1 Title**" keeps its "**" round the title
  }
  return rest.trim();
}

// Paragraphs joined into one caption: a full stop between two when the first doesn't end in its own punctuation.
function join(pieces) {
  return pieces.reduce((out, p) => (!out ? p : out + (/[.:;!?…]["'”’)\]]*$/.test(out) ? ' ' : '. ') + p), '');
}

// A brace that doesn't close (or close what it opens) would split the tag the caption goes into.
function loneBrace(s) {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s[i] === '{') depth++;
    else if (s[i] === '}' && --depth < 0) return true;
  }
  return depth !== 0;
}

/**
 * The probable captions still in the text, one item per figure (or table).
 * @param {string} text  The editor's text.
 * @param {{ seed: { figures?: string[], tables?: string[] }, figure: { parse: Function, build: Function },
 *   left?: Set<string> }} options  `seed`: the pictures' paths and the tables' Markdown the import named as having a
 *   probable caption (nothing else is proposed); `figure`: the Figure block's parse and build; `left`: items a person
 *   chose to leave as text (their keys).
 * @returns {Array<object>} items: { key, kind, targets: [{ start, end, path?, data?, options?, inner?, ordinal }],
 *   target (index of the suggested one), paras: [{ start, end, text, role, checked }], written (the number the text
 *   gives), labelled (a figure that already has a label), number (the editor's number for it, when it gets one),
 *   alt (the picture's alt text), blocked (why it can't be attached here, or '') }
 */
export function proposeCaptions(text, { seed = {}, figure, left = new Set() } = {}) {
  const ps = paragraphs(text);
  const figPaths = new Set(seed.figures || []), tableMds = new Set((seed.tables || []).map(s => s.trim()));
  // Every figure and table, numbered in order; the seeded ones without a caption (title) are what can take one.
  let fOrd = 0, tOrd = 0;
  const seen = {};
  ps.forEach((p, i) => {
    p.i = i;
    if (p.kind === 'figure') {
      p.ordinal = ++fOrd;
      try { p.data = figure.parse(p.text.trim().slice(8, -1)); } catch { p.data = null; }
      const path = p.data?.src;
      seen[path] = (seen[path] || 0) + 1;
      p.key = `figure:${path}#${seen[path]}`;
      p.open = !!p.data && figPaths.has(path) && !p.data.caption;
    } else if (p.kind === 'table') {
      p.ordinal = ++tOrd;
      const inner = text.slice(p.table.inner.start, p.table.inner.end).trim();
      seen[inner] = (seen[inner] || 0) + 1;
      p.key = `table:${inner}#${seen[inner]}`;
      p.open = tableMds.has(inner) && !p.table.options?.title;
    }
  });
  const kindOf = p => (p.kind === 'figure' ? 'figure' : p.kind === 'table' ? 'table' : null);
  const leadOf = p => {
    if (p.kind !== 'text') return null;
    const m = LEAD.exec(p.text);
    return m ? { kind: /^t/i.test(m[2]) ? 'table' : 'figure', number: +m[3] } : null;
  };
  const isText = p => p && p.kind === 'text' && !leadOf(p);
  // Each lead ("Figure 2" …) and the figures (tables) it could belong to: just after it (perhaps with one paragraph,
  // a title, between), or just before it.
  const leads = [];
  ps.forEach((p, i) => {
    const lead = leadOf(p);
    if (!lead) return;
    const cands = [];
    for (const d of [1, 2, -1, -2]) {
      const t = ps[i + d];
      if (!t || kindOf(t) !== lead.kind || !t.open) continue;
      if (Math.abs(d) === 2 && !isText(ps[i + d / 2])) continue;
      cands.push({ t, d });
    }
    if (cands.length) leads.push({ p, lead, cands });
  });
  // Settle whose each lead is: the only one; else the one whose place matches the number ("Figure 2" by the second
  // figure); else the nearer. Two equally likely stay a choice for the person, suggesting the paper's usual side.
  const sideOf = {};
  const settle = (l, c) => { l.chosen = c; sideOf[l.lead.kind] = (sideOf[l.lead.kind] || 0) + Math.sign(c.d); };
  for (const l of leads) {
    if (l.cands.length === 1) { settle(l, l.cands[0]); continue; }
    const byNumber = l.cands.filter(c => c.t.ordinal === l.lead.number);
    if (byNumber.length === 1) { settle(l, byNumber[0]); continue; }
    const near = Math.min(...l.cands.map(c => Math.abs(c.d))), nearest = l.cands.filter(c => Math.abs(c.d) === near);
    if (nearest.length === 1) settle(l, nearest[0]);
    else l.nearest = nearest;
  }
  // A figure two leads settled on keeps the better one (its number, then the nearer); the other stays text.
  const owner = new Map();
  for (const l of leads.filter(x => x.chosen)) {
    const t = l.chosen.t, had = owner.get(t);
    const score = x => (x.chosen.t.ordinal === x.lead.number ? 10 : 0) - Math.abs(x.chosen.d);
    if (!had || score(l) > score(had)) owner.set(t, l);
  }
  const used = new Set();
  const items = [];
  for (const [t, l] of owner) {
    const i = l.p.i, d = l.chosen.d, paras = [];
    const add = (p, role, checked) => { if (p && !used.has(p)) { used.add(p); paras.push({ start: p.start, end: p.end, text: p.text, role, checked }); } };
    add(l.p, 'number', true);
    // Settled by its number, but a figure as near on the other side is free too: the person still chooses, and only
    // the number line is proposed (what else belongs depends on whose it is).
    const alts = l.cands.filter(c => Math.abs(c.d) === Math.abs(d) && c.t !== t && !owner.has(c.t)).map(c => c.t);
    if (alts.length) {
      const targets = [t, ...alts].sort((a, b) => a.start - b.start);
      used.add(l.p);
      items.push(item(t, targets, targets.indexOf(t), l, paras));
      continue;
    }
    if (d === 2) add(ps[i + 1], 'title', true);   // between the number and the picture: its title
    if (d === -2) add(ps[i - 1], 'legend', !!wrapped(ps[i - 1].text));
    // After the picture (caption above it) or after the number (caption below it): a legend, ticked when it is set
    // in emphasis like a caption, or when it is all that stands before the next figure (its number line) or the end;
    // more paragraphs in emphasis after it are offered too, unticked.
    let j = d > 0 ? t.i + 1 : i + 1;
    if (isText(ps[j])) {
      const next = ps[j + 1], closes = !next || !!leadOf(next) || !!kindOf(next);
      add(ps[j], d > 0 ? 'legend' : 'title', !!wrapped(ps[j].text) || closes);
      for (let k = 1; k <= 2 && isText(ps[j + k]) && wrapped(ps[j + k].text) && wrapped(ps[j + k - 1].text); k++) add(ps[j + k], 'legend', false);
    }
    paras.sort((a, b) => a.start - b.start);
    used.add(l.p);
    items.push(item(t, [t], 0, l, paras));
  }
  for (const l of leads.filter(x => !x.chosen && !used.has(x.p))) {
    const targets = l.nearest.map(c => c.t).filter(t => !owner.has(t));
    if (!targets.length) continue;
    const usual = Math.sign(sideOf[l.lead.kind] || 0) || -1;   // captions under their pictures, unless the paper says otherwise
    const pick = Math.max(0, l.nearest.findIndex(c => Math.sign(c.d) === usual && targets.includes(c.t)));
    const paras = [{ start: l.p.start, end: l.p.end, text: l.p.text, role: 'number', checked: true }];
    if (Math.abs(l.nearest[0].d) === 2) for (const c of l.nearest) { const b = ps[l.p.i + c.d / 2]; paras.push({ start: b.start, end: b.end, text: b.text, role: 'title', checked: true }); }
    paras.sort((a, b) => a.start - b.start);
    items.push(item(l.nearest[pick].t, targets, Math.max(0, targets.indexOf(l.nearest[pick].t)), l, paras));
  }
  function item(t, targets, target, l, paras) {
    const kind = kindOf(t);
    const tg = targets.map(x => (kind === 'figure'
      ? { start: x.start, end: x.end, path: x.data.src, data: x.data, ordinal: x.ordinal, key: x.key, labelled: LABEL.test(x.data.label || '') }
      : { start: x.start, end: x.end, options: x.table.options, inner: x.table.inner, table: x.table.table, ordinal: x.ordinal, key: x.key }));
    return { key: t.key, kind, targets: tg, target, paras, written: l.lead.number, alt: kind === 'figure' ? t.data.alt || '' : '', labelled: kind === 'figure' && LABEL.test(t.data.label || '') };
  }
  // The editor's numbers: figures with a label, in order; tables with a title or a label, in order (a table given a
  // title here becomes numbered).
  const labelledBefore = at => ps.filter(p => p.kind === 'figure' && p.start < at && p.data && LABEL.test(p.data.label || '')).length;
  const numberedBefore = at => findTables(text).filter(x => x.start < at && isNumbered(x)).length;
  return items.filter(x => !left.has(x.key)).sort((a, b) => a.paras[0].start - b.paras[0].start).map(x => {
    for (const t of x.targets) t.number = x.kind === 'figure' ? labelledBefore(t.start) + 1 : numberedBefore(t.start) + 1;
    x.number = x.targets[x.target].number;
    x.blocked = loneBrace(x.paras.map(p => p.text).join(' ')) ? 'its text has a brace that doesn\'t close, which would break the tag: attach it with Figure by hand' : '';
    return x;
  });
}

/** A label for a figure that has none: fig:N (Word's number) unless taken, then fig:N-2, … */
export function suggestFigureLabel(text, n, figure) {
  const taken = new Set();
  for (const m of text.matchAll(/^\{figure\s[^\n]*\}$/gm)) { try { const d = figure.parse(m[0].slice(8, -1)); if (d.label) taken.add(d.label); } catch { /* not ours */ } }
  for (const m of text.matchAll(/\{#([a-z][a-z0-9]*:[a-z0-9][a-z0-9_-]*)\}|label:([a-z][a-z0-9]*:[a-z0-9][a-z0-9_-]*)/g)) taken.add(m[1] || m[2]);
  let name = `fig:${n}`, k = 2;
  while (taken.has(name)) name = `fig:${n}-${k++}`;
  return name;
}

/**
 * What attaching will write, for a choice: { caption } for a figure (and `numbered`, `stripped`), or { title, caption }
 * for a table. `choice`: { include: boolean per paragraph (default: as ticked), label: a new figure label or '' }.
 */
export function captionFor(item, choice = {}) {
  const include = choice.include || item.paras.map(p => p.checked);
  const chosen = item.paras.filter((p, i) => include[i]);
  const tgt = item.targets[choice.target ?? item.target];
  if (item.kind === 'figure') {
    const numbered = tgt.labelled || !!choice.label;
    const pieces = chosen.map(p => unwrap(p.text));
    const all = join(pieces);
    const caption = numbered ? join([stripNumber(pieces[0] || ''), ...pieces.slice(1)].filter(Boolean)) : all;
    return { caption, numbered, stripped: numbered && caption !== all };
  }
  // A table: the number line and its title above the table become the title, the rest its caption. Tables with a
  // title are numbered by the editor, so the title loses its "Table 3."
  const top = [], rest = [];
  for (const p of chosen) (p.role === 'legend' ? rest : top).push(unwrap(p.text));
  let title = join([stripNumber(top[0] || ''), ...top.slice(1)].filter(Boolean));
  if (!title && rest.length) title = rest.shift();
  return { title, caption: join(rest), numbered: true, stripped: true };
}

/** In plain words: whether the caption keeps its "Figure 2", and why. */
export function numberNote(item, choice = {}) {
  const N = item.written, tgt = item.targets[choice.target ?? item.target];
  item = { ...item, labelled: tgt.labelled ?? item.labelled, number: tgt.number ?? item.number };
  if (item.kind === 'table') {
    return `The editor numbers a table that has a title, so this one will read “Table ${item.number}.” before its title, and “Table ${N}” comes off the title so it isn't said twice.` +
      (item.number !== N ? ` (The file calls it Table ${N}; in this text it is the ${ordinal(item.number)} numbered table.)` : '');
  }
  if (item.labelled) return `This figure has a label, so the editor numbers it (“Figure ${item.number}.”): “Figure ${N}” comes off the caption so it isn't said twice.`;
  if (choice.label) {
    return `With a label (${choice.label}) the editor numbers this figure itself (“Figure ${item.number}.”), and the text can refer to it with {ref ${choice.label}}: “Figure ${N}” comes off the caption so it isn't said twice.` +
      (item.number !== N ? ` The editor counts only figures with labels, so it would be Figure ${item.number}, not ${N}, unless the figures before it get labels too.` : '');
  }
  return `This figure has no label, so the editor doesn't number it: the caption keeps “Figure ${N}” as written. Tick “Number it” to give it a label; then the editor writes the number and “Figure ${N}” comes off.`;
}
const andWords = a => (a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ', and ' + a[a.length - 1]);
const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

/**
 * The edit that attaching makes, on the text the item was read from: the chosen paragraphs leave the text (with the
 * blank line after each), and the figure tag (or the table's {table …} line) gets the caption, every other option kept
 * as written. Paragraphs left unticked stay where they are. Returns { text, start, end, insert }: the new text, and the
 * stretch of the old text replaced by `insert`.
 * @param {string} text
 * @param {object} item  From proposeCaptions(text).
 * @param {{ include?: boolean[], alt?: string, label?: string, target?: number }} choice
 * @param {{ parse: Function, build: Function }} figure
 */
export function attachCaption(text, item, choice = {}, figure) {
  if (item.blocked) throw new Error(item.blocked);
  const include = choice.include || item.paras.map(p => p.checked);
  if (!include.some(Boolean)) throw new Error('Choose at least one paragraph for the caption.');
  const t = item.targets[choice.target ?? item.target];
  let tag;
  if (item.kind === 'figure') {
    const { caption } = captionFor(item, { include, target: choice.target, label: !t.labelled && choice.label });
    const d = { ...t.data, caption };
    if (!d.alt && choice.alt && choice.alt.trim()) d.alt = choice.alt.trim().replace(/\s+/g, ' ');
    if (!t.labelled && choice.label && LABEL.test(choice.label)) d.label = choice.label;
    tag = figure.build(d);
    const back = figure.parse(tag.slice(8, -1));
    if (back.caption !== caption || /\n/.test(tag)) throw new Error('The caption would not read back as written; attach it with Figure by hand.');
  } else {
    const { title, caption } = captionFor(item, { include });
    const o = { ...(t.options || { label: '', title: '', caption: '', style: '', extra: [] }) };
    o.extra = (o.extra || []).slice();
    o.title = title;
    if (caption) o.caption = o.caption ? o.caption + ' ' + caption : caption;
    tag = writeTableOptions(o) + '\n' + text.slice(t.inner.start, t.inner.end) + '\n{/table}';
  }
  // Rebuild the stretch from the first paragraph involved to the last, one blank line between what stays.
  const gone = item.paras.filter((p, i) => include[i]);
  const start = Math.min(t.start, ...gone.map(p => p.start)), end = Math.max(t.end, ...gone.map(p => p.end));
  const keep = paragraphs(text.slice(start, end)).map(p => ({ start: p.start + start, end: p.end + start }))
    .filter(p => !gone.some(g => g.start === p.start));
  const insert = keep.map(p => (p.start === t.start ? tag : text.slice(p.start, p.end))).join('\n\n');
  return { text: text.slice(0, start) + insert + text.slice(end), start, end, insert };
}

/**
 * Captions of the same shape, gathered so they can be decided once (as boxes are, import-review.js): the same kind
 * (figure or table), on the same side of it, with the same paragraphs proposed (a number line and an italic legend,
 * say). Only items with one figure to go with and nothing blocking them are gathered; the rest are groups of one.
 * @returns {Array<{ key, signature, items, side, roles }>}
 */
export function groupCaptions(items = []) {
  const groups = new Map(), out = [];
  for (const it of items) {
    if (it.targets.length !== 1 || it.blocked) { out.push({ key: 'one:' + it.key, signature: '', items: [it] }); continue; }
    const side = it.targets[0].start < it.paras[0].start ? 'below' : 'above';
    const roles = it.paras.map(p => p.role + (p.checked ? '' : '?')).join('+');
    const sig = `${it.kind}|${side}|${roles}`;
    if (!groups.has(sig)) { const g = { key: 'caps:' + sig, signature: sig, items: [], side, roles: it.paras.map(p => p.role) }; groups.set(sig, g); out.push(g); }
    groups.get(sig).items.push(it);
  }
  return out;
}

/** The import's probable captions as a seed for proposeCaptions: the figures' paths and the tables' Markdown. */
export function seedFrom(probable = []) {
  const figures = new Set(), tables = new Set();
  for (const p of probable) {
    for (const path of p.paths || []) figures.add(path);
    if (p.table) tables.add(p.table.trim());
  }
  return { figures: [...figures], tables: [...tables] };
}

// ---------- The dialog ----------

/**
 * The import review (Check the captions, or Review the import when there is more than captions). `editor`: { el, root,
 * getText, replace(start, end, text, detail), undo(), announce, focus, imageURL(path), figure (parse, build), seed, left
 * (a Set, kept between openings), changed(), boxes ({ seed, left }: boxes to propose, src/editor/import-review.js),
 * notes (importNotes(): comments, styles, and what wasn't carried over, listed) }.
 */
export function openCaptionReview(editor) {
  const { el, root, figure } = editor;
  let items = [], boxItems = [], attached = 0;
  const choices = new Map();   // key → { include, alt, label, number, target }, kept while the dialog is open
  const boxChoices = new Map();   // key → { as: 'box' | 'table', title: boolean }
  const groupChoices = new Map();   // a group's key → { as: 'box' | 'table' | 'leave', title, preset, look, named } (boxes),
  //                                  or { as: 'attach' | 'leave', number } (captions)
  // Groups opened out ("Choose one by one"), kept between openings of the review.
  const expanded = editor.expanded instanceof Set ? editor.expanded : (editor.expanded = new Set());
  const presets = editor.presets || {};
  let groups = [], capGroups = [];
  const notes = editor.notes && !editor.notes.empty ? editor.notes : null;
  const live = el('p', { class: 'di-sr', role: 'status', 'aria-live': 'polite' });
  const say = m => { live.textContent = ''; setTimeout(() => { live.textContent = m; }, 30); };
  const heading = el('h2', { id: 'di-cap-title', text: 'Check the captions' });
  const intro = el('p', { id: 'di-cap-intro', class: 'di-cap-intro' });
  const list = el('div', { class: 'di-cap-list' });
  const allB = el('button', { type: 'button', class: 'di-primary', text: 'Attach all as shown' });
  const closeB = el('button', { type: 'button', class: 'di-quiet', text: 'Close' });
  // Undo, here: the dialog steps aside, the text box undoes its last step (the attaching), and the item comes back.
  const undoB = el('button', { type: 'button', class: 'di-quiet', text: 'Undo', hidden: true });
  const dlg = el('dialog', { class: 'di-dialog di-cap-dialog', 'aria-labelledby': 'di-cap-title', 'aria-describedby': 'di-cap-intro' },
    [heading, intro, list, live, el('div', { class: 'di-actions di-cap-actions' }, [closeB, undoB, allB])]);
  const finish = () => { dlg.close(); dlg.remove(); editor.changed?.(); editor.focus(); };
  closeB.addEventListener('click', finish);
  dlg.addEventListener('cancel', e => { e.preventDefault(); finish(); });

  const choiceOf = it => {
    if (!choices.has(it.key)) choices.set(it.key, { include: it.paras.map(p => p.checked), alt: '', number: false, label: '', target: it.target });
    const c = choices.get(it.key);
    if (c.include.length !== it.paras.length) c.include = it.paras.map(p => p.checked);
    c.label = c.number && !it.targets[c.target].labelled ? suggestFigureLabel(editor.getText(), it.written, figure) : '';
    return c;
  };
  const read = () => (editor.seed ? proposeCaptions(editor.getText(), { seed: editor.seed, figure, left: editor.left }) : []);
  const readBoxes = () => (editor.boxes ? proposeBoxes(editor.getText(), editor.boxes) : []);
  const boxChoiceOf = it => { if (!boxChoices.has(it.key)) boxChoices.set(it.key, { as: 'box', title: !!it.title }); return boxChoices.get(it.key); };
  const left = () => items.length + boxItems.length;
  // What the file drew, drawn the same way (Randal, round 3: "the example shows only the text"): the box's border,
  // colour, fill, and width as a share of the column, with its first paragraphs inside, so a person sees the table or
  // the bordered paragraphs they're replacing. Drawn as a box is (box.js), custom values through the CSSOM.
  function lookPreview(it, label) {
    const width = it.width && it.width !== '100%' ? it.width : '';
    const box = resolveBox(readBoxLine(writeBoxOpen(null, { ...(it.options || {}), ...(width ? { width } : {}) })), {});
    const aside = el('aside', { class: boxClasses(box).join(' '), 'aria-label': label });
    for (const [k, v] of Object.entries(boxStyleVars(box))) aside.style.setProperty(k, v);
    const paras = it.text.split(/\n\n+/);
    for (const t of paras.slice(0, 4)) aside.append(el('p', { text: t.length > 160 ? t.slice(0, 157) + '…' : t }));
    if (paras.length > 4) aside.append(el('p', { text: `… and ${paras.length - 4} more` }));
    const said = `As the file drew it: ${it.from === 'table' ? 'a table of one cell, ' : ''}${describeLook(it.options)}, ${width ? `${width} of the column` : 'the full width of the column'}.`;
    return el('div', { class: 'di-review-look' }, [el('div', { class: 'di-article di-review-look-page' }, [aside]), el('p', { class: 'hint di-review-look-said', text: said })]);
  }

  // The edit goes into the text box itself, so the dialog steps aside for it (a modal dialog makes the text inert),
  // and comes back with what is left.
  function edit(fn, focusKey) {
    dlg.close();
    fn();
    draw();
    if (left() || notes) { dlg.showModal(); focusItem(focusKey); }
    else { dlg.remove(); editor.changed?.(); editor.focus(); }
  }
  function attach(it, quiet) {
    const c = choiceOf(it);
    const r = attachCaption(editor.getText(), it, c, figure);
    editor.replace(r.start, r.end, r.insert, { block: it.kind });
    attached++; undoB.hidden = false;
    if (!quiet) say(`${name(it)}: caption attached. Undo takes it back.`);
  }
  const name = it => `${it.kind === 'figure' ? 'Figure' : 'Table'} ${it.written}`;

  function focusItem(key) {
    const box = list.querySelector(`[data-key="${CSS.escape(key || '')}"]`) || list.querySelector('[data-key]');
    (box?.querySelector('.di-cap-attach') || allB).focus();
  }

  const grouped = g => g.items.length > 1 && !expanded.has(g.key);
  function draw() {
    items = read(); boxItems = readBoxes();
    groups = groupBoxes(boxItems); capGroups = groupCaptions(items);
    const n = items.length, nb = boxItems.length, mixed = !!(nb || notes);
    heading.textContent = mixed ? 'Review the import' : 'Check the captions';
    const kinds = groups.length;
    const caps = n ? `The file set ${n === 1 ? 'this caption' : `these ${n} captions`} as ordinary paragraphs, so ${n === 1 ? "it wasn't" : "they weren't"} attached. Tick the paragraphs that belong to each caption, then Attach.` : '';
    const bx = !nb ? '' : nb === 1 ? 'The file drew a border round one stretch (bordered paragraphs, or a table of one cell), which may be a box: Make the box, or leave it as paragraphs.'
      : `The file drew borders round ${nb} stretches (bordered paragraphs, or tables of one cell)${kinds < nb ? `, in ${kinds} look${kinds === 1 ? '' : 's'}` : ''}, which may be boxes. ${kinds < nb ? 'Each look is asked about once, for all of its kind; Choose one by one for exceptions.' : 'Make each box, or leave it as paragraphs.'}`;
    intro.textContent = n || nb ? [caps, bx, 'Nothing changes until you click, and Undo takes it back.'].filter(Boolean).join(' ')
      : notes ? 'Nothing left to confirm. What the import couldn\'t carry, or carried only as a note, is below.' : 'Nothing left to check.';
    const total = n + nb;
    allB.textContent = nb ? (total > 1 ? `Accept all ${total} as shown` : 'Accept as shown') : n > 1 ? `Attach all ${n} as shown` : 'Attach as shown';
    allB.hidden = !total;
    const cards = [];
    capGroups.forEach(g => { if (grouped(g)) cards.push(capGroupCard(g)); else g.items.forEach(it => cards.push(card(it, items.indexOf(it), n))); });
    groups.forEach((g, gi) => { if (grouped(g)) cards.push(groupCard(g, gi)); else g.items.forEach(it => cards.push(boxCard(it, boxItems.indexOf(it), nb))); });
    list.replaceChildren(...cards, ...(notes ? [notesSection()] : []));
  }

  // ---------- Groups: one decision for every proposal of the same kind ----------
  const groupChoiceOf = g => {
    if (!groupChoices.has(g.key)) groupChoices.set(g.key, { as: 'box', title: g.titled > 0, preset: '', look: 'file', named: '' });
    return groupChoices.get(g.key);
  };
  // Where the group's choice says to put the boxes' look: a preset's name (and, for a new style, the file's look too).
  // A box style named here becomes a site preset (Randal, round 3): handed to the host to keep (the `boxes` option's
  // save), and known to this editor at once. Where the host keeps it, the boxes are written with its name alone
  // ({box tip}), so changing the preset later changes them all; where it can't, with the file's look as well.
  const presetOf = c => (c.preset === 'new' ? presetName(c.named) : c.preset);
  const madeHere = editor.madePresets instanceof Set ? editor.madePresets : (editor.madePresets = new Set());
  const known = name => !!name && Object.prototype.hasOwnProperty.call(presets, name) && !madeHere.has(name);
  const lookOf = c => {
    if (c.preset && c.preset !== 'new') return 'preset';
    const name = presetName(c.named);
    return c.preset === 'new' && (known(name) || editor.savesPresets) ? 'preset' : 'file';
  };
  function savePreset(g, c) {
    const name = c.as === 'box' && c.preset === 'new' ? presetName(c.named) : '';
    if (!name || known(name) || madeHere.has(name)) return;   // an existing preset's name means that preset, as it is
    madeHere.add(name);
    editor.savePreset?.(name, presetFrom(g.options, c.named));
  }
  function applyGroup(g, c) {
    if (c.as === 'leave') { for (const it of g.items) editor.boxes.left.add(it.key); return 0; }
    savePreset(g, c);
    const before = editor.getText();
    const r = applyBoxes(before, editor.boxes, g.items.map(it => it.key), { as: c.as, title: c.title, preset: presetOf(c), look: lookOf(c) });
    if (r.text !== before) replaceAll(before, r.text, c.as === 'table' ? 'table' : 'box');
    return r.done;
  }
  // The text changed from `before` to `after` as one step: the stretch between what's the same at each end.
  function replaceAll(before, after, block) {
    let a = 0; while (a < before.length && before[a] === after[a]) a++;
    let b = 0; while (b < before.length - a && b < after.length - a && before[before.length - 1 - b] === after[after.length - 1 - b]) b++;
    editor.replace(a, before.length - b, after.slice(a, after.length - b), { block });
    attached++; undoB.hidden = false;
  }
  function groupCard(g, gi) {
    const c = groupChoiceOf(g), id = 'di-rgrp-' + gi, k = g.items.length, ex = g.items[0];
    const box = el('fieldset', { class: 'di-cap-item di-review-box di-review-group', 'data-key': g.key });
    const what = g.from === 'table' ? 'Tables of one cell' : 'Bordered paragraphs';
    box.append(el('legend', { text: `${what}, ${describeLook(g.options)}: ${k} like this` }));
    const preview = el('div', { class: 'di-cap-thumb di-review-example' }, [
      el('p', { class: 'di-review-count', text: `Example (1 of ${k})` }), lookPreview(ex, 'The first of them, as the file drew it')]);
    const side = el('div', { class: 'di-cap-paras' });
    side.append(el('p', { class: 'di-cap-say', text: `The file drew ${k} stretches this way. Decide for all ${k} at once:` }));
    const g1 = el('div', { class: 'di-cap-which', role: 'radiogroup', 'aria-label': `What all ${k} become` });
    const options = [['box', `Make ${k} boxes`], ...(g.from === 'table' ? [['table', `Keep ${k} tables`]] : []), ['leave', 'Leave as paragraphs']];
    for (const [as, words] of options) {
      const rid = `${id}-${as}`, r = el('input', { type: 'radio', name: `${id}-as`, id: rid });
      r.checked = c.as === as;
      r.addEventListener('change', () => { c.as = as; update(); });
      g1.append(el('label', { for: rid, class: 'di-cap-check' }, [r, el('span', { text: words })]));
    }
    side.append(g1);
    // The boxes' style: the file's look, a preset's (the site's or the built-in ones), or a style named here.
    const sel = el('select', { id: `${id}-preset` });
    sel.append(el('option', { value: '', text: `As in the file (${describeLook(g.options)})` }));
    for (const [name, pr] of Object.entries(presets)) sel.append(el('option', { value: name, text: `Preset: ${pr.label || name}` }));
    sel.append(el('option', { value: 'new', text: 'A box style named…' }));
    sel.value = c.preset;
    const named = el('input', { type: 'text', id: `${id}-named`, value: c.named, autocomplete: 'off', placeholder: 'such as side-note', 'aria-describedby': `${id}-named-hint` });
    const namedHint = el('p', { class: 'hint', id: `${id}-named-hint`, text: editor.savesPresets
      ? 'Saved as one of the site\'s box styles, with the file\'s look, and the boxes written with its name alone: change the style later, and every box of this kind follows it.'
      : 'Added to this page\'s box styles, with the file\'s look; the boxes are written with its name and the look, since this site can\'t keep new box styles.' });
    const namedRow = el('div', { class: 'di-review-named' }, [el('label', { for: `${id}-named`, text: 'Box style name' }), named, namedHint]);
    sel.addEventListener('change', () => { c.preset = sel.value; update(); });
    named.addEventListener('input', () => { c.named = named.value; update(); });
    const styleRow = el('div', { class: 'di-review-style' }, [el('label', { for: `${id}-preset`, text: 'Box style' }), sel]);
    side.append(styleRow, namedRow);
    let titleBox = null;
    if (g.titled) {
      titleBox = el('input', { type: 'checkbox', id: `${id}-title` });
      titleBox.checked = c.title;
      titleBox.addEventListener('change', () => { c.title = titleBox.checked; update(); });
      side.append(el('div', { class: 'di-cap-check' }, [titleBox, el('label', { for: `${id}-title`, text: `Use the bold first line as the title (${g.titled === k ? `all ${k} have one` : `${g.titled} of ${k} have one`})` })]));
    }
    const out = el('code', { class: 'di-cap-out di-review-opener', id: `${id}-out` });
    const doB = el('button', { type: 'button', class: 'di-primary di-cap-attach', 'aria-describedby': `${id}-out` });
    const oneB = el('button', { type: 'button', class: 'di-quiet di-review-one', text: 'Choose one by one' });
    side.append(el('div', { class: 'di-cap-will' }, [el('strong', { text: 'They will read: ' }), out]), el('div', { class: 'di-actions di-cap-buttons' }, [oneB, doB]));
    box.append(el('div', { class: 'di-cap-body' }, [preview, side]));
    function update() {
      const making = c.as === 'box';
      styleRow.hidden = !making; namedRow.hidden = !making || c.preset !== 'new';
      if (titleBox) titleBox.disabled = !making;
      const bad = making && c.preset === 'new' && !presetOf(c);
      out.textContent = c.as === 'leave' ? `${k} stretches of ordinary paragraphs, as now` : c.as === 'table' ? `${k} tables of one cell`
        : bad ? '(give the style a name)' : `${boxFor(ex, { title: c.title, preset: presetOf(c), look: lookOf(c) }).opener} … {box end}, and ${k - 1} more like it`;
      doB.textContent = c.as === 'leave' ? `Leave all ${k}` : c.as === 'table' ? `Keep all ${k} tables` : `Make all ${k} boxes`;
      if (bad) doB.setAttribute('aria-disabled', 'true'); else doB.removeAttribute('aria-disabled');
    }
    update();
    doB.addEventListener('click', () => {
      if (doB.getAttribute('aria-disabled') === 'true') { say('Give the box style a name first.'); named.focus(); return; }
      const next = nextKey(g.key);
      if (c.as === 'leave') { applyGroup(g, c); draw(); say(`${k} left as paragraphs.`); if (left() || notes) focusItem(next); else { finish(); editor.announce('Import reviewed.'); } return; }
      edit(() => { const done = applyGroup(g, c); say(`${done} ${c.as === 'table' ? 'kept as tables' : 'boxes made'}. Undo takes ${done === 1 ? 'it' : 'them all'} back.`); }, next);
    });
    oneB.addEventListener('click', () => {
      expanded.add(g.key);
      draw();
      say(`${k} shown one by one.`);
      focusItem(g.items[0].key);
    });
    return box;
  }
  // Captions of the same shape: the first as an example, and one choice for all of them.
  function capGroupCard(g) {
    const k = g.items.length, ex = g.items[0], id = 'di-cgrp-' + capGroups.indexOf(g);
    if (!groupChoices.has(g.key)) groupChoices.set(g.key, { as: 'attach', number: false });
    const c = groupChoices.get(g.key);
    const box = el('fieldset', { class: 'di-cap-item di-review-group', 'data-key': g.key });
    const Kind = ex.kind === 'figure' ? 'Figure' : 'Table';
    const said = { number: 'its number line', title: 'its title', legend: 'its legend' };
    box.append(el('legend', { text: `${Kind} captions ${g.side} their ${ex.kind}s, as ${andWords(g.roles.map(r => said[r]))}: ${k} like this` }));
    const t = ex.targets[0];
    let shown;
    if (ex.kind === 'figure') {
      const url = editor.imageURL(t.path);
      shown = url ? el('img', { class: 'di-cap-thumb', src: url, alt: t.data.alt ? `The first picture: ${t.data.alt}` : `The first picture (${t.path.split('/').pop()}), no alt text yet` })
        : el('div', { class: 'di-cap-thumb di-cap-missing', role: 'img', 'aria-label': `The picture ${t.path}, not in this browser`, text: t.path.split('/').pop() });
    } else shown = el('div', { class: 'di-cap-thumb di-cap-tablebox', text: `Table ${t.ordinal}` });
    const side = el('div', { class: 'di-cap-paras' });
    side.append(el('p', { class: 'di-cap-say', text: `Example (${name(ex)}, 1 of ${k}):` }),
      el('p', { class: 'di-cap-out' }, [el('span', { text: captionFor(ex).caption || captionFor(ex).title || '' })]));
    let numberBox = null;
    if (ex.kind === 'figure') {
      numberBox = el('input', { type: 'checkbox', id: `${id}-num` });
      numberBox.checked = c.number;
      numberBox.addEventListener('change', () => { c.number = numberBox.checked; });
      side.append(el('div', { class: 'di-cap-check di-cap-number' }, [numberBox, el('label', { for: `${id}-num`, text: 'Number them (give each a label, so the editor writes “Figure N.” and the text can refer to it)' })]));
    }
    const doB = el('button', { type: 'button', class: 'di-primary di-cap-attach', text: `Attach all ${k}` });
    const leaveB = el('button', { type: 'button', class: 'di-quiet di-cap-leave', text: `Leave all ${k} as text` });
    const oneB = el('button', { type: 'button', class: 'di-quiet di-review-one', text: 'Choose one by one' });
    side.append(el('div', { class: 'di-actions di-cap-buttons' }, [oneB, leaveB, doB]));
    box.append(el('div', { class: 'di-cap-body' }, [shown, side]));
    doB.addEventListener('click', () => { const next = nextKey(g.key); edit(() => { const done = attachGroup(g, c); say(`${done} caption${done === 1 ? '' : 's'} attached. Undo takes ${done === 1 ? 'it' : 'them all'} back.`); }, next); });
    leaveB.addEventListener('click', () => {
      const next = nextKey(g.key);
      for (const it of g.items) editor.left.add(it.key);
      draw(); say(`${k} captions left as text.`);
      if (left() || notes) focusItem(next); else { finish(); editor.announce('Captions checked.'); }
    });
    oneB.addEventListener('click', () => { expanded.add(g.key); draw(); say(`${k} shown one by one.`); focusItem(g.items[0].key); });
    return box;
  }
  function attachGroup(g, c) {
    const before = editor.getText();
    const text = attachCaptions(before, g.items.map(it => it.key), c);
    if (text.text !== before) replaceAll(before, text.text, g.items[0].kind);
    return text.done;
  }
  // Captions attached in turn, each found again in the text so far; numbered (labelled) as asked.
  function attachCaptions(text, keys, c = {}) {
    let done = 0;
    for (const key of keys) {
      const it = proposeCaptions(text, { seed: editor.seed, figure, left: editor.left }).find(x => x.key === key);
      if (!it || it.blocked) continue;
      const own = choices.get(key);
      const choice = own && own.include.length === it.paras.length ? { ...own } : { include: it.paras.map(p => p.checked), alt: '', target: it.target };
      if (c.number && it.kind === 'figure' && !it.targets[choice.target ?? it.target].labelled) choice.label = suggestFigureLabel(text, it.written, figure);
      else if (own) choice.label = own.number && !it.targets[choice.target ?? it.target].labelled ? suggestFigureLabel(text, it.written, figure) : '';
      try { text = attachCaption(text, it, choice, figure).text; done++; } catch { /* left for the person */ }
    }
    return { text, done };
  }
  // The card after a group's, to move to once it's decided.
  function nextKey(key) {
    const keys = [...list.querySelectorAll('[data-key]')].map(x => x.dataset.key);
    return keys[keys.indexOf(key) + 1];
  }

  // A proposed box: the stretch, what it will be, and Make the box or Leave as paragraphs.
  function boxCard(it, idx, n) {
    const c = boxChoiceOf(it), id = 'di-rbox-' + idx;
    const box = el('fieldset', { class: 'di-cap-item di-review-box', 'data-key': it.key });
    box.append(el('legend', { text: `${it.from === 'table' ? 'A table of one cell' : 'Bordered paragraphs'} (box ${idx + 1} of ${n})` }));
    const preview = el('div', { class: 'di-cap-thumb di-review-example' }, [lookPreview(it, 'The text the file drew a border round, as it drew it')]);
    const side = el('div', { class: 'di-cap-paras' });
    side.append(el('p', { class: 'di-cap-say', text: it.from === 'table' ? 'The file drew this as a table of one cell: a box, perhaps.' : 'The file drew a border round these paragraphs: a box, perhaps.' }));
    if (it.from === 'table') {
      const g = el('div', { class: 'di-cap-which', role: 'radiogroup', 'aria-label': 'What it becomes' });
      for (const [as, words] of [['box', 'A box'], ['table', 'A table of one cell, as in the file']]) {
        const rid = `${id}-${as}`, r = el('input', { type: 'radio', name: `${id}-as`, id: rid });
        r.checked = c.as === as;
        r.addEventListener('change', () => { c.as = as; update(); });
        g.append(el('label', { for: rid, class: 'di-cap-check' }, [r, el('span', { text: words })]));
      }
      side.append(g);
    }
    let titleBox = null;
    if (it.title) {
      titleBox = el('input', { type: 'checkbox', id: `${id}-title` });
      titleBox.checked = c.title;
      titleBox.addEventListener('change', () => { c.title = titleBox.checked; update(); });
      side.append(el('div', { class: 'di-cap-check' }, [titleBox, el('label', { for: `${id}-title`, text: `Use “${it.title}” as its title (the bold line leaves the text)` })]));
    }
    const out = el('code', { class: 'di-cap-out di-review-opener', id: `${id}-out` });
    const doB = el('button', { type: 'button', class: 'di-primary di-cap-attach', 'aria-describedby': `${id}-out` });
    const leaveB = el('button', { type: 'button', class: 'di-quiet di-cap-leave', text: 'Leave as paragraphs' });
    side.append(el('div', { class: 'di-cap-will' }, [el('strong', { text: 'It will read: ' }), out]), el('div', { class: 'di-actions di-cap-buttons' }, [leaveB, doB]));
    box.append(el('div', { class: 'di-cap-body' }, [preview, side]));
    function update() {
      const w = boxFor(it, c);
      out.textContent = c.as === 'table' ? 'a table of one cell' : `${w.opener} … {box end}`;
      if (titleBox) titleBox.disabled = c.as === 'table';
      doB.textContent = c.as === 'table' ? 'Keep the table' : 'Make the box';
    }
    update();
    doB.addEventListener('click', () => {
      const key = it.key, next = boxItems[idx + 1]?.key;
      edit(() => {
        const now = readBoxes().find(x => x.key === key) || it;
        const r = applyBox(editor.getText(), now, c);
        editor.replace(r.start, r.end, r.insert, { block: c.as === 'table' ? 'table' : 'box' });
        attached++; undoB.hidden = false;
        say(c.as === 'table' ? 'Kept as a table. Undo takes it back.' : 'Box made. Undo takes it back.');
      }, next);
    });
    leaveB.addEventListener('click', () => {
      editor.boxes.left.add(it.key);
      const next = boxItems[idx + 1]?.key;
      draw();
      say('Left as paragraphs.');
      if (left() || notes) focusItem(next); else { finish(); editor.announce('Import reviewed.'); }
    });
    return box;
  }

  // What the import lists without proposing anything: comments the editor can't keep yet, styles it doesn't know, and
  // what wasn't carried over.
  function notesSection() {
    const sec = el('section', { class: 'di-review-notes', 'aria-labelledby': 'di-review-notes-h' }, [el('h3', { id: 'di-review-notes-h', text: 'Notes from the import' })]);
    // The page already had a title, so the file's stayed at the top of the text: offered, never put in unasked.
    if (notes.title && editor.useTitle) {
      const t = notes.title, useB = el('button', { type: 'button', class: 'di-quiet di-review-use-title', text: 'Use as the title' });
      sec.append(el('h4', { text: 'The file\'s title' }), el('div', { class: 'di-review-title-offer' }, [
        el('p', { text: `Use “${t.title}”${t.subtitle ? ` (and “${t.subtitle}” as the subtitle)` : ''} as the page's title? It has one already, so the file's title came in as the first lines of the text.` }), useB]));
      useB.addEventListener('click', () => {
        dlg.close();
        const said = editor.useTitle(t);
        draw();
        if (left() || (notes && !notes.empty)) { dlg.showModal(); focusItem(); } else { dlg.remove(); editor.changed?.(); editor.focus(); }
        say(said ? `“${t.title}” is now the page's title. Undo takes the text back.` : 'The title couldn\'t be set here.');
      });
    }
    // The file's paper, margins, and first page: page settings, offered (a page's settings are never changed unasked).
    if (notes.page && editor.usePage) {
      const useB = el('button', { type: 'button', class: 'di-quiet di-review-use-page', text: 'Use the file\'s page setup' });
      sec.append(el('h4', { text: 'The file\'s page setup' }), el('div', { class: 'di-review-page-offer' }, [
        el('p', { text: `${describePage(notes.page)}. For Pages layout and printing; the page's own settings stay until you choose this.` }), useB]));
      useB.addEventListener('click', () => {
        const said = editor.usePage(notes.page);
        notes.page = null;
        draw(); focusItem();
        say(said || 'The page setup couldn\'t be changed here.');
      });
    }
    if (notes.comments.length) {
      const k = notes.comments.length;
      sec.append(el('h4', { text: `Comments (${k})` }),
        el('p', { class: 'hint', text: `This editor doesn't keep comments in the text, so ${k === 1 ? "the file's comment is" : `the file's ${k} comments are`} listed here, with the words ${k === 1 ? 'it was' : 'each was'} on. Copy what you need before you close this.` }),
        el('ul', { class: 'di-review-comments' }, notes.comments.map(cm => el('li', {}, [
          el('p', {}, [el('strong', { text: cm.by || 'A comment' }), document.createTextNode(`${cm.quote ? ` on “${cm.quote}”` : ''}${cm.resolved ? ' (resolved)' : ''}: ${cm.text}`)]),
          cm.replies?.length ? el('ul', {}, cm.replies.map(rp => el('li', {}, [el('strong', { text: rp.by }), document.createTextNode(': ' + rp.text)]))) : null]))));
    }
    if (notes.styles.length) {
      sec.append(el('h4', { text: 'Styles the editor doesn\'t know' }),
        el('ul', {}, notes.styles.map(st => el('li', { text: `“${st.name}”: ${st.count} paragraph${st.count === 1 ? '' : 's'}${st.example ? `, such as “${st.example}”` : ''}, came in as ordinary text.` }))));
    }
    if (notes.lost.length) sec.append(el('h4', { text: 'Not carried over' }), el('ul', {}, notes.lost.map(t => el('li', { text: t[0].toUpperCase() + t.slice(1) + '.' }))));
    return sec;
  }

  function card(it, idx, n) {
    const c = choiceOf(it), id = 'di-cap-' + idx;
    const t = it.targets[c.target];
    const box = el('fieldset', { class: 'di-cap-item', 'data-key': it.key });
    box.append(el('legend', { text: `${name(it)} (${idx + 1} of ${n})` }));
    // What it goes with: the picture, or the top of the table.
    let shown;
    if (it.kind === 'figure') {
      const url = editor.imageURL(t.path);
      shown = url ? el('img', { class: 'di-cap-thumb', src: url, alt: t.data.alt ? `The picture: ${t.data.alt}` : `The picture (${t.path.split('/').pop()}), no alt text yet` })
        : el('div', { class: 'di-cap-thumb di-cap-missing', role: 'img', 'aria-label': `The picture ${t.path}, not in this browser`, text: t.path.split('/').pop() });
    } else {
      const tb = el('table', { class: 'di-cap-table', 'aria-label': 'The top of the table' });
      const rows = [t.table.header, ...t.table.rows.slice(0, 2)];
      rows.forEach((r, ri) => tb.append(el('tr', {}, r.slice(0, 4).map(cell => el(ri ? 'td' : 'th', { text: cell.replace(/\\\|/g, '|') })))));
      shown = el('div', { class: 'di-cap-thumb di-cap-tablebox' }, [tb]);
    }
    const side = el('div', { class: 'di-cap-paras' });
    if (it.targets.length > 1) {
      const g = el('div', { class: 'di-cap-which', role: 'radiogroup', 'aria-label': `Which ${it.kind} this caption belongs to` });
      it.targets.forEach((x, ti) => {
        const rid = `${id}-t${ti}`, r = el('input', { type: 'radio', name: `${id}-which`, id: rid });
        r.checked = ti === c.target;
        r.addEventListener('change', () => { c.target = ti; redraw(it); });
        const where = x.start < it.paras[0].start ? 'above' : 'below';
        g.append(el('label', { for: rid, class: 'di-cap-check' }, [r, el('span', { text: `The ${it.kind} ${where} it (${it.kind === 'figure' ? x.path.split('/').pop() : `table ${x.ordinal}`})` })]));
      });
      side.append(el('p', { class: 'hint', text: `It sits between two ${it.kind}s: choose whose caption it is.` }), g);
    }
    side.append(el('p', { class: 'di-cap-say', text: it.paras.length > 1 ? 'Proposed as its caption (tick what belongs):' : 'Proposed as its caption:' }));
    it.paras.forEach((p, pi) => {
      const cid = `${id}-p${pi}`, cb = el('input', { type: 'checkbox', id: cid, 'aria-describedby': `${id}-role${pi}` });
      cb.checked = c.include[pi];
      cb.addEventListener('change', () => { c.include[pi] = cb.checked; update(); });
      const role = { number: 'its number line', title: 'its title', legend: 'its legend' }[p.role];
      side.append(el('label', { for: cid, class: 'di-cap-check di-cap-para' }, [cb, el('span', { class: 'di-cap-text', text: p.text.trim() }),
        el('span', { class: 'di-cap-role', id: `${id}-role${pi}`, text: role })]));
    });
    let altInput = null, numberBox = null;
    if (it.kind === 'figure' && !t.data.alt) {
      altInput = el('input', { type: 'text', id: `${id}-alt`, value: c.alt, autocomplete: 'off', 'aria-describedby': `${id}-alt-hint` });
      altInput.addEventListener('input', () => { c.alt = altInput.value; });
      side.append(el('label', { for: `${id}-alt`, text: 'Alt text (what the picture shows, for people who can\'t see it)' }), altInput,
        el('p', { class: 'hint', id: `${id}-alt-hint`, text: 'The file gave none. You can add it later with Figure.' }));
    }
    if (it.kind === 'figure' && !t.labelled) {
      numberBox = el('input', { type: 'checkbox', id: `${id}-num` });
      numberBox.checked = c.number;
      numberBox.addEventListener('change', () => { c.number = numberBox.checked; choiceOf(it); update(); });
      side.append(el('div', { class: 'di-cap-check di-cap-number' }, [numberBox, el('label', { for: `${id}-num`, text: 'Number it (give it a label, so the editor writes “Figure N.” and the text can refer to it)' })]));
    }
    const note = el('p', { class: 'hint di-cap-note', id: `${id}-note` });
    const out = el('p', { class: 'di-cap-out', id: `${id}-out` });
    const attachB = el('button', { type: 'button', class: 'di-primary di-cap-attach', text: 'Attach', 'aria-describedby': `${id}-out` });
    const leaveB = el('button', { type: 'button', class: 'di-quiet di-cap-leave', text: 'Leave as text' });
    const blocked = it.blocked ? el('p', { class: 'di-error', text: `Can't attach here: ${it.blocked}.` }) : null;
    side.append(...[el('div', { class: 'di-cap-will' }, [el('strong', { text: 'It will read: ' }), out]), note, blocked,
      el('div', { class: 'di-actions di-cap-buttons' }, [leaveB, attachB])].filter(Boolean));
    box.append(el('div', { class: 'di-cap-body' }, [shown, side]));
    function update() {
      const cap = captionFor(it, c);
      const none = !c.include.some(Boolean);
      if (it.kind === 'figure') out.textContent = none ? '(nothing ticked)' : (cap.numbered ? `Figure ${t.number}. ` : '') + cap.caption;
      else out.textContent = none ? '(nothing ticked)' : `Table ${t.number}. ${cap.title}` + (cap.caption ? ` (above it); under it: ${cap.caption}` : '');
      note.textContent = numberNote(it, c);
      if (none || it.blocked) attachB.setAttribute('aria-disabled', 'true'); else attachB.removeAttribute('aria-disabled');
    }
    update();
    attachB.addEventListener('click', () => {
      if (attachB.getAttribute('aria-disabled') === 'true') { say(it.blocked ? `Can't attach: ${it.blocked}.` : 'Tick at least one paragraph first.'); return; }
      const key = it.key, next = items[idx + 1]?.key;
      edit(() => attach(read().find(x => x.key === key) || it), next);
    });
    leaveB.addEventListener('click', () => {
      editor.left.add(it.key);
      const next = items[idx + 1]?.key;
      draw();
      say(`${name(it)}: left as text.`);
      if (left() || notes) focusItem(next); else { finish(); editor.announce('Captions checked.'); }
    });
    return box;
    function redraw() { const fresh = card(it, idx, n); box.replaceWith(fresh); fresh.querySelector('input[type=radio]:checked')?.focus(); }
  }

  allB.addEventListener('click', () => {
    // One step for them all: each group as it's set (a group left as paragraphs stays so), each one-by-one item as
    // shown, in turn on the text so far, then the whole stretch replaced at once.
    const before = editor.getText();
    let text = before, count = 0;
    for (const g of capGroups) {
      const c = grouped(g) ? groupChoices.get(g.key) || { as: 'attach', number: false } : null;
      if (c && c.as === 'leave') continue;
      const r = attachCaptions(text, g.items.map(it => it.key), c || {});
      text = r.text; count += r.done;
    }
    for (const g of groups) {
      if (grouped(g)) {
        const c = groupChoiceOf(g);
        if (c.as === 'leave') { for (const it of g.items) editor.boxes.left.add(it.key); continue; }
        if (c.as === 'box' && c.preset === 'new' && !presetOf(c)) continue;   // no name yet: left for the person
        savePreset(g, c);
        const r = applyBoxes(text, editor.boxes, g.items.map(it => it.key), { as: c.as, title: c.title, preset: presetOf(c), look: lookOf(c) });
        text = r.text; count += r.done;
      } else for (const b0 of g.items) {
        const b = proposeBoxes(text, editor.boxes).find(x => x.key === b0.key);
        if (b) try { text = applyBox(text, b, boxChoiceOf(b0)).text; count++; } catch { /* left for the person */ }
      }
    }
    edit(() => { if (text !== before) replaceAll(before, text, items.some(x => x.kind === 'figure') ? 'figure' : boxItems.length ? 'box' : 'table'); });
    editor.announce(boxItems.length ? `${count} change${count === 1 ? '' : 's'} made. Undo takes ${count === 1 ? 'it' : 'them'} back.` : `${count} caption${count === 1 ? '' : 's'} attached. Undo takes ${count === 1 ? 'it' : 'them'} back.`);
  });

  undoB.addEventListener('click', () => {
    edit(() => { editor.undo(); attached = Math.max(0, attached - 1); undoB.hidden = !attached; });
    say('Undone: the caption is text again.');
  });

  draw();
  if (!left() && !notes) { editor.announce(editor.boxes ? 'Nothing left to review.' : 'No captions left to check.'); return null; }
  root.append(dlg); dlg.showModal(); focusItem();
  return dlg;
}
