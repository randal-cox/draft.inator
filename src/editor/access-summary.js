// draft.inator: Tools → Access summary…, worked out. Randal, on first meeting Check anonymity…: "In my head i was
// thinking it was just a quick summary of what was under access". So: every {access …} passage in the order of the
// text, who reads which words in the app's own labels, and the ones that can't be read first, each with what is wrong
// and its fixes. It only reads (access.js finds the passages and decides who reads what). Pure: no window, no document.
import { hasAccess, findAccess, accessCatalog, selectorMatches } from './access.js';

/** The longest wording the summary shows, in characters; longer ones are cut short with an ellipsis. */
export const WORDING_LENGTH = 110;
const short = (t, n) => { const c = [...t]; return c.length > n ? c.slice(0, n - 1).join('').trimEnd() + '…' : t; };
const oneLine = t => String(t ?? '').replace(/\s+/g, ' ').trim();

/**
 * Wording as a reader would read it, on one line, cut short: chips as their labels ({cite …} as "Bell 1992"; a link's
 * two chips, its brackets and address, as nothing, so only its words are left), and Markdown taken out (headings,
 * emphasis, links, images, lists, quotes). "Wording in this copy" and the access summary both show this.
 * @param {string} text
 * @param {Array<{ from, to, text?, title?, pair? }>} [chips]  Tidy view's chips for that text (offsets within it).
 */
export function readableWording(text, chips = [], max = 60) {
  let w = String(text || '');
  for (const c of chips.filter(c => c.to > c.from).sort((a, b) => b.from - a.from)) w = w.slice(0, c.from) + (c.pair ? '' : c.text || String(c.title || '').split(/\. (?:Click|Enter)/)[0] || '') + w.slice(c.to);
  w = w.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]*)\]\[[^\]]*\]/g, '$1')
    .replace(/^[ \t]{0,3}(?:#{1,6}[ \t]+|>[ \t]?|[-*+][ \t]+|\d+[.)][ \t]+)/gm, '').replace(/(\*\*|__|\*|_|~~|`)(?=\S)([\s\S]*?\S)\1/g, '$2')
    .replace(/<[^>]+>/g, '').replace(/\\([\\`*_{}\[\]()#+\-.!|"])/g, '$1');
  return short(oneLine(w), max);
}

const joined = (list, word) => (list.length < 3 ? list.join(` ${word} `) : `${list.slice(0, -1).join(', ')}, ${word} ${list.at(-1)}`);

/** Who a case is for, in the app's labels: "Reviewer", "Reviewer or Editor, and Print". `bound` is findAccess's. */
export function readersOf(bound, host) {
  const cat = accessCatalog(host), all = [...cat.conditions.values()];
  // Two conditions with a value of the same name: say which is meant.
  const label = (c, v) => {
    const l = c.values.get(v)?.label || v;
    return all.some(x => x !== c && [...x.values.values()].some(y => y.label === l)) ? `${c.label}: ${l}` : l;
  };
  const parts = (bound || []).map(t => joined(t.values.map(v => label(cat.conditions.get(t.condition), v)), 'or'));
  return parts.join((bound || []).some(t => t.values.length > 1) && parts.length > 1 ? ', and ' : ' and ');
}

// Which cases some reader reads, whether anyone is left for "everyone else", and whether a reader can fit two cases.
// Tried with one value per condition: a reader with several fits every case one of theirs does, so none is missed.
// Values the passage doesn't name all read alike, so one stands for them.
function reach(units, cat) {
  const named = new Map();
  for (const u of units) for (const t of u.bound) { const s = named.get(t.condition) || new Set(); t.values.forEach(v => s.add(v)); named.set(t.condition, s); }
  let readers = [new Map()];
  for (const [id, vals] of named) {
    const other = [...cat.conditions.get(id).values.keys()].find(v => !vals.has(v));
    const tries = other === undefined ? [...vals] : [...vals, other];
    if (readers.length * tries.length > 4000) return { read: units.map(() => true), others: true, overlap: true };
    readers = readers.flatMap(r => tries.map(v => new Map(r).set(id, new Set([v]))));
  }
  const read = units.map(() => false);
  let others = false, overlap = false;
  for (const values of readers) {
    const fits = units.flatMap((u, k) => (selectorMatches(u.bound, { values }) === true ? [k] : []));
    if (fits.length) read[fits[0]] = true; else others = true;
    if (fits.length > 1) overlap = true;
  }
  return { read, others, overlap };
}

// What is wrong, in plain words: where access.js's message names a selector's parts, the app's labels instead.
function plainly(p, cat) {
  const names = [...cat.conditions.values()].map(c => c.label), c = cat.conditions.get(p.condition || cat.defaultCondition);
  if (p.code === 'unknown-value' && c) {
    const bad = p.values.filter(v => !c.values.has(v)).map(v => `“${v}”`);
    return `${joined(bad, 'and')} ${bad.length === 1 ? 'isn’t' : 'aren’t'} in this app’s list for ${c.label}: ${joined([...c.values.values()].map(v => v.label), 'or')}.`;
  }
  if (p.code === 'unknown-condition') return `This app doesn’t know “${p.condition}”. Its passages can go by ${joined(names, 'or')}.`;
  return String(p.message).replace(/\s*Rewrite it as [\s\S]*$/, '');
}

// A problem's one-click fixes, each { label, start, end, replace, was, … } (or `addValues`), as its chip, the Access
// dialog, and Check anonymity… have them.
function fixesFor(p, text) {
  const given = p.fixes?.length ? p.fixes : p.fix ? [p.fix] : [];
  if (given.length) return given;
  const swap = (label, start, end, replace) => ({ label, start, end, replace, was: text.slice(start, end), said: `Changed to ${short(oneLine(replace), 60)}.` });
  if (p.rewrite) return [swap('Rewrite it', p.rewrite.start, p.rewrite.end, p.rewrite.replace)];
  if (p.meant && !p.meant.includes('…')) return [swap(`Change it to ${p.meant}`, p.start, p.end, p.meant)];
  return [];
}

/** Is there anything for the summary to show: a passage, a problem, or a problem in the app's declaration? */
export function hasSummary(text, host) {
  const cat = accessCatalog(host);
  if (cat.problems.length) return true;
  if (!hasAccess(text)) return false;
  const f = findAccess(text, cat);
  return f.items.length > 0 || f.problems.length > 0;
}

/**
 * Who reads what, for the whole text.
 * @param {string} text
 * @param {object} host  The app's declaration (mountEditor's `access`), or accessCatalog's reading of it.
 * @param {Array} [chips]  Tidy view's chips for the whole text, so wording reads as words.
 * @returns {{ broken: Array<{ line, start, end, raw, problems: Array<{ message, line, fixes }> }>,
 *   passages: Array<{ line, start, end, kind, readers: Array<{ who, words, never }>, first: boolean }> }}
 *   `broken`: what no copy can read, first the declaration's own problems (`line` 0, no place). `start` and `end` are
 *   what to select in the text. `words` is '' where the words are left out; `never`: an earlier case takes all its
 *   readers. `first`: some reader fits two cases, and reads the first.
 */
export function accessSummary(text, host, chips = []) {
  text = String(text ?? '');
  const { items, problems, catalog: cat } = findAccess(text, host);
  const overlaps = (a, b) => a.start < b.end && b.start < a.end;
  // A stretch no copy reads: a passage with a problem, or what a problem outside one leaves out (a stray end takes the
  // passage before it too). Those that overlap are one.
  const out = problems.map(p => p.omit || { start: p.start, end: Math.max(p.end, p.start + 1) });
  const left = problems.flatMap((p, k) => (p.omit ? [out[k]] : []));
  const isBroken = it => it.bad || left.some(o => overlaps(o, it));
  const stretches = [];
  for (const s of [...items.filter(isBroken), ...out].sort((a, b) => a.start - b.start || b.end - a.end)) {
    const last = stretches.at(-1);
    if (last && overlaps(s, last)) last.end = Math.max(last.end, s.end);
    else stretches.push({ start: s.start, end: s.end });
  }
  const broken = stretches.map(s => {
    const own = problems.filter(p => p.start >= s.start && p.start < s.end);
    return { line: own[0].line, start: own[0].start, end: own[0].end, raw: short(oneLine(text.slice(s.start, s.end)), WORDING_LENGTH),
      problems: own.map(p => ({ message: plainly(p, cat), line: p.line, fixes: fixesFor(p, text) })) };
  });
  const sorted = chips.filter(c => c.to > c.from).sort((a, b) => a.from - b.from);
  const wording = (start, end) => {
    const inside = sorted.filter(c => c.from >= start && c.to <= end).map(c => ({ ...c, from: c.from - start, to: c.to - start }));
    const raw = text.slice(start, end);
    // Words are there but none are left once read (an HTML tag alone, say): shown as written, not as left out.
    return readableWording(raw, inside, WORDING_LENGTH) || short(oneLine(raw), WORDING_LENGTH);
  };
  let line = 1, at = 0;
  const passages = items.filter(it => !isBroken(it)).map(it => {
    for (; at < it.start; at++) if (text[at] === '\n') line++;
    const inline = it.kind === 'inline';
    const units = inline ? it.options.filter(o => !o.otherwise) : it.cases, other = inline ? it.options.find(o => o.otherwise) : it.otherwise;
    const words = u => (!u ? '' : inline ? wording(u.valueStart, u.valueEnd) : u.part ? wording(u.part.start, u.part.end) : '');
    const r = reach(units, cat);
    const readers = units.map((u, k) => ({ who: readersOf(u.bound, cat), words: words(u), never: !r.read[k] }));
    if (r.others) readers.push({ who: 'Everyone else', words: words(other), never: false });
    else if (other && words(other)) readers.push({ who: 'Everyone else', words: words(other), never: true });
    return { line, start: it.start, end: it.end, kind: it.kind, readers, first: r.overlap };
  });
  return { broken: [...cat.problems.map(p => ({ line: 0, start: -1, end: -1, raw: '', problems: [{ message: `${p.message} Until this is fixed, every copy leaves every passage out.`, line: 0, fixes: [] }] })), ...broken], passages };
}

const NEVER = 'never read: these readers get the words above';
/** What a reader's line says: the words, or that they are left out, or never read. */
export const readerSays = r => (r.never ? `${NEVER}${r.words ? ` (“${r.words}”)` : ''}` : r.words ? `“${r.words}”` : 'left out');
/** Under a passage where one reader can fit two lines. */
export const FIRST_NOTE = 'Someone who fits two of these reads the first.';
/** Beside Copy report, and in the report. */
export const REPORT_NOTE = 'A copied report holds every reader’s words.';

/** The summary in a sentence or two: "4 passages. One more can’t be read, so every copy leaves it out." */
export function summaryLine({ broken, passages }) {
  const n = passages.length, placed = broken.filter(b => b.line).length;
  const ok = n ? `${n} passage${n === 1 ? '' : 's'}, in the order of the text.` : '';
  const bad = placed ? `${placed === 1 ? 'One place' : `${placed} places`} can’t be read, so every copy leaves ${placed === 1 ? 'it' : 'them'} out.` : '';
  return [bad, ok].filter(Boolean).join(' ') || (broken.length ? 'The app’s own list of readers has a problem.' : 'No passages for some readers on this page.');
}

/** The summary for Copy report (report.js): the places that can't be read, then a row for each passage and reader. */
export function summaryReport(summary, { title = 'Access summary', date = '' } = {}) {
  const where = x => (x.line ? `Line ${x.line}` : 'The app');
  const bad = summary.broken.flatMap(b => b.problems.map(p => [where(p), p.message]));
  const rows = summary.passages.flatMap(p => p.readers.map((r, k) => [k ? '' : where(p), r.who, readerSays(r)]));
  return {
    title, date,
    sections: [bad.length && { heading: 'Can’t be read', align: 'left', rows: bad },
      rows.length && { heading: 'Who reads what', align: 'left', columns: ['Who', 'Reads'], rows }].filter(Boolean),
    notes: [summary.passages.some(p => p.first) && FIRST_NOTE, 'This report holds every reader’s words.'].filter(Boolean)
  };
}
