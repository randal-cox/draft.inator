// The demo's stand-in for someone else saving the same page, so the merge view can be tried without a host
// (docs/merging.md; docs/editor.md, "Merging"). In the demo only: File → Simulate someone else's save. A real host's
// `save` refuses with `conflict` when the page changed since it was opened, and its `merge.fetch` returns the two
// texts; here a "site" in memory does the same.
import { splitUnits, compare } from '../../src/editor/merge.js';

const PROSE = /^(?![#{|>!\-*+$`<]|\d+\.\s)/;
const words = s => (s.match(/[\p{L}\p{N}]+/gu) || []).length;
const prose = u => PROSE.test(u.content) && words(u.content) >= 8 && !u.content.includes('\n|') && /[.!?…]["”’)\]]*\s*$/.test(u.content);

// The sentence of a paragraph that holds position `at` (offsets in the paragraph): [start, end).
function sentenceAt(p, at) {
  const starts = [0];
  for (const m of p.matchAll(/[.!?…]["”’)\]]*\s+(?=[\p{Lu}“"‘(\[])/gu)) starts.push(m.index + m[0].length);
  let s = 0;
  for (const x of starts) if (x <= at) s = x;
  const next = starts.find(x => x > s);
  return [s, next ?? p.length];
}

// "In short, …" at the start of a sentence: a plausible edit by someone else, in the same sentence.
const reword = sentence => {
  const m = /^(\s*)(\p{Lu})(?=\p{Ll}|\s)(?!\s)|^(\s*)(A)(?=\s)/u.exec(sentence);
  if (!m) return 'In short: ' + sentence;
  const lead = m[1] ?? m[3], letter = m[2] ?? m[4];
  return lead + 'In short, ' + letter.toLowerCase() + sentence.slice(m[0].length);
};
const CHECKED = ' This was checked again against the sources.';

/**
 * Someone else's version of `from` (the text last saved), made while the writer turned it into `current`.
 * - 'elsewhere': a sentence added to a paragraph the writer didn't change (merges on its own).
 * - 'clash': that, and the sentence the writer changed reworded differently (a conflict).
 * - 'open-part': a part for some readers only opened to everyone (its marker lines taken out); with a change of the
 *   writer's inside it, an `audience` conflict.
 * Returns { text, said } or { error }.
 */
export function someoneElse(from, current, mode) {
  const { prefix, units, trailing } = splitUnits(from);
  const out = units.map(u => u.content);
  const join = () => prefix + out.map((c, n) => c + (n < units.length - 1 ? (units[n].sep || '\n\n') : '')).join('') + trailing;
  const r = compare(from, current);
  const changed = r.blocks.find(b => b.type === 'changed' || (b.type === 'moved' && b.parts));
  const unitAt = a => units.findIndex(u => u.start === a);
  const target = changed ? unitAt(changed.a[0]) : -1;
  const touched = new Set(r.blocks.filter(b => b.a && b.type !== 'same').map(b => unitAt(b.a[0])));
  if (mode === 'open-part') {
    const open = units.findIndex(u => /^\{access (?!otherwise\}|end\}|case:)[^}]+\}$/.test(u.content.trim()));
    const end = units.findIndex((u, n) => n > open && /^\{access end\}$/.test(u.content.trim()));
    if (open < 0 || end < 0) return { error: 'This sample has no part for some readers only. Open the sample “with a part for members” (File, then Open…).' };
    const inside = [...touched].some(n => n > open && n < end);
    out.splice(end, 1); units.splice(end, 1);
    out.splice(open, 1); units.splice(open, 1);
    return { text: join(), said: 'Ana opened the members’ part to everyone (took out its two marker lines).' + (inside ? '' : ' You changed nothing inside it, so this will merge on its own; change a sentence inside it first to see who would read what.') };
  }
  // Another paragraph of prose the writer didn't change, not next to the clash if there is one.
  const free = (u, n) => prose(u) && !touched.has(n) && n !== target;
  let other = units.findIndex((u, n) => free(u, n) && Math.abs(n - target) > 1);
  if (other < 0) other = units.findIndex(free);
  if (mode === 'clash') {
    if (target < 0) return { error: 'Change a sentence first (any sentence of prose), then try again: a clash needs a change of yours to clash with.' };
    const p = out[target];
    let at = 0, lastA = 0;
    for (const part of changed.parts) {
      if (part.type === 'same') { lastA = part.a[1]; continue; }
      at = (part.type === 'del' ? part.a[0] : lastA) - units[target].start;
      break;
    }
    const [s, e] = sentenceAt(p, Math.max(0, Math.min(p.length, at)));
    out[target] = p.slice(0, s) + reword(p.slice(s, e)) + p.slice(e);
  }
  if (other < 0 && mode === 'elsewhere') return { error: 'There’s no paragraph of prose left that you haven’t changed: undo a change, or try the clash.' };
  if (other >= 0) out[other] = out[other].replace(/\s*$/, '') + CHECKED;
  return { text: join(), said: mode === 'clash' ? 'Ana reworded the sentence you changed, and added a sentence to another paragraph.' : 'Ana added a sentence to a paragraph you haven’t changed.' };
}

/**
 * The host's audience zones for the demo's member-only parts, in draft.inator's {access …} grammar (cms.inator is
 * moving to it from {only …}): {access members} opens a part for that group, {access otherwise} turns it to everyone
 * else, {access end} closes it. (audience.js's audienceZones() gives zones for the whole grammar; the demo keeps its
 * own, simpler, to show a host's.) Marker lines are structure; broken
 * structure is reported as a `problem`, never guessed at (docs/merging.md, section 3a).
 */
export function demoZones(text) {
  const out = [];
  let at = 0, open = null;
  const close = end => {
    if (!open.words) out.push({ start: open.marker[0], end, problem: 'empty' });
    out.push({ start: open.from, end: open.end ?? end, zone: open.zone });
  };
  for (const line of text.split('\n')) {
    const s = at, e = at + line.length, t = line.trim();
    let m;
    if ((m = /^\{access (?!otherwise\}|end\}|case:)([^}|]+)\}$/.exec(t))) {
      if (open) out.push({ start: s, end: e, problem: 'nested' });
      else open = { zone: m[1].trim(), from: e, words: false, marker: [s, e] };
      out.push({ start: s, end: e, marker: true });
    } else if (t === '{access otherwise}') {
      out.push({ start: s, end: e, marker: true });
      if (!open) out.push({ start: s, end: e, problem: 'unmatched' });
      else { open.end = s; close(s); open = { zone: 'not ' + open.zone, from: e, words: true, marker: [s, e] }; }
    } else if (t === '{access end}') {
      out.push({ start: s, end: e, marker: true });
      if (!open) out.push({ start: s, end: e, problem: 'unmatched' });
      else { open.end = s; close(s); open = null; }
    } else if (open && t) open.words = true;
    at = e + 1;
  }
  if (open) { out.push({ start: open.marker[0], end: open.marker[1], problem: 'unclosed' }); out.push({ start: open.from, end: text.length, zone: open.zone }); }
  return out;
}

/** A zone's readers in words, for the merge view. */
export const demoZoneLabel = name => (name === null ? null : name.startsWith('not ') ? `everyone but ${name.slice(4)}` : `${name} only`);   // null: text outside every zone (everyone)
