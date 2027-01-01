// draft.inator: names and topics the app asks to keep out of a page (mountEditor's `sensitive`; Randal, 31 Dec 2026:
// "Not just authors but special topics and names"). Tools → Check anonymity… lists them first. Unlike what shows who
// wrote a page (reveals.js), these matter to every reader, so the text is read once, as written, every passage
// included, and a fix changes the words themselves, for everyone: never an {access …} passage, which would keep the
// real name for somebody. Words in a tag, a file name, math, code, an HTML comment, or the front matter are flagged,
// with no one-key fix, since changing them there can break something. An address with such words in it is one finding,
// the whole of it, and is never changed in part: a link can be removed, keeping its words, and any other is flagged.
//
//   [{ name: 'Jun Park', also: ['Juno'], use: 'Tomas', note: 'A client' },
//    { topic: 'The clinic', words: ['clinic', 'diagnos*'], use: 'the studio' }]
//
// The list is never written anywhere: not in the page, the comments' store, a version, or the console. Pure: no
// window, no document.

import { codeRanges } from './code.js';
import { findLinks } from './links.js';
import { findComments } from './comments.js';
import { splitFrontMatter } from './frontmatter.js';
import { personNames } from './reveals.js';
import { naturalValue } from './access.js';

/** What a match reads when the app gives no words of its own. */
export const WITHHELD = '[withheld]';
/** Is a finding one of these? (Its fix is for everyone, and its OK keeps no words.) */
export const isSensitive = f => f?.rule === 'sensitive-name' || f?.rule === 'sensitive-topic';

// Given names and surnames that are ordinary English words too: each place is looked at on its own, never all at once.
// A name whose word the page also has in lower case is treated the same, in any language.
const WORDS = new Set(('amber angel april archer art ash august autumn baker bill bishop black bob brook brown carol chance chase christian clay cliff cook '
  + 'crystal daisy dale dawn dean destiny drew duke earl eve faith field fisher forest frank gene glen grace grant gray green harmony heath hill holly '
  + 'hope hunter iris ivy jack jade jasmine jean jewel joy june king lane lily long love major mark marsh mason max may melody mercy miles mills moon noble '
  + 'norm olive page park parks pat patience pearl penny piper poppy price prince ray reed rich rob robin rock rose ruby rusty sage sandy sky smith star stone '
  + 'sue summer sunny violet wade ward west white will winter wood woods young').split(' '));
const TITLES = /^(?:dr|mr|mrs|ms|mx|miss|prof|professor|sir|dame|rev)\.?$/i, SUFFIXES = /^(?:jr|sr|ii|iii|iv|phd|md)\.?$/i;
// Scripts written without spaces between words: a name in one of them can touch other letters.
const JOINED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Khmer}\p{Script=Lao}\p{Script=Myanmar}]/u;

// ---------- Reading words ----------
// The text in lower case without accents, curly marks made straight, and characters that don't show left out, with
// where each character was (`at`), so that a match is found in the text as written.
function fold(text) {
  let s = '';
  const at = [];
  for (let i = 0; i < text.length;) {
    const code = text.charCodeAt(i);
    if (code < 128 && code !== 96 && code !== 9 && code !== 13) { s += text[i].toLowerCase(); at.push(i++); continue; }
    const c = String.fromCodePoint(text.codePointAt(i));
    const f = /[\u00ad\u200b-\u200f\u2060\ufeff]/.test(c) ? '' : /[\u2018\u2019\u02bc\uff07\u0060\u00b4]/.test(c) ? "'" : /[\u2010-\u2013\u2212]/.test(c) ? '-'
      : /[\t\u00a0\u2000-\u200a\u202f\u3000\r]/.test(c) ? ' ' : c.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\p{M}/gu, '');
    for (let k = 0; k < f.length; k++) at.push(i);
    s += f; i += c.length;
  }
  at.push(text.length);
  return { s, at };
}
const tokens = s => [...s.matchAll(/[\p{L}\p{N}]+/gu)].map(m => ({ w: m[0], a: m.index, z: m.index + m[0].length }));
const startsUpper = s => { const c = /\p{L}/u.exec(s)?.[0] || ''; return c !== c.toLowerCase(); };

// One thing to look for: its words, folded, and what stands between them. Null when there is too little to look for.
function needle(raw, how) {
  if (typeof raw !== 'string') return null;
  const star = /\*\s*$/.test(raw), src = raw.replace(/\*\s*$/, '').trim(), { s } = fold(src), ts = tokens(s);
  if (!ts.length || (ts.reduce((n, t) => n + t.w.length, 0) < 2 && !JOINED.test(s)) || (star && ts[ts.length - 1].w.length < 2)) return null;
  return { how, star, words: ts.map(t => t.w), gaps: ts.slice(1).map((t, i) => s.slice(ts[i].z, t.a)), joined: JOINED.test(s) && ts.length === 1 ? s : null,
    // A name of one word, written with a capital, is only a name with one: "Will", never "will".
    cased: how !== 'topic' && ts.length === 1 && startsUpper(src), careful: false };
}
const text1 = v => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

/**
 * The app's list, made safe: anything that isn't a name or a topic is left out, never an error.
 * @param {Array} list  `{ name, also?, use?, note? }`, `{ topic, words?, use?, note? }`, or a name alone as a string.
 * @returns {Array<{ kind: 'name'|'topic', label, use, note, needles }>}
 */
export function readSensitive(list) {
  const out = [];
  for (const e of Array.isArray(list) ? list : []) {
    try {
      const x = typeof e === 'string' ? { name: e } : e;
      if (!x || typeof x !== 'object') continue;
      const strings = v => [].concat(v ?? []).filter(s => typeof s === 'string' && s.trim());
      const item = { kind: text1(x.name) ? 'name' : 'topic', label: text1(x.name) || text1(x.topic), use: text1(x.use), note: text1(x.note), needles: [] };
      if (item.kind === 'name') {
        const [p] = personNames([item.label.replace(/,\s*(?:ph\.?d|m\.?d|jr|sr|ii|iii|iv)\.?$/i, '')]);
        const parts = p.full.split(/\s+/).filter((w, i, all) => all.length < 2 || !(i === 0 && TITLES.test(w)) && !SUFFIXES.test(w));
        const full = parts.join(' '), first = parts[0], last = parts[parts.length - 1];
        item.needles.push(needle(full, 'full'), ...strings(x.also).map(s => needle(s, 'also')));
        // "Park, Jun", as in a list of references, and the two names without the ones between.
        if (parts.length > 1) item.needles.push(needle(`${last}, ${parts.slice(0, -1).join(' ')}`, 'full'), needle(`${first} ${last}`, 'full'));
        if (parts.length > 1) for (const w of [first, last]) { const n = needle(w, 'part'); if (n) { n.cased = startsUpper(w); item.needles.push(n); } }
        // Run together, as in an address or a handle: "junpark".
        if (parts.length > 1) { const n = needle(`${first}${last}`.replace(/[^\p{L}\p{N}]/gu, ''), 'full'); if (n) { n.cased = false; item.needles.push(n); } }
        for (const n of item.needles) if (n?.words.length === 1 && WORDS.has(n.words[0])) n.careful = true;
      } else {
        const words = strings(x.words);
        item.needles = (words.length ? words : [item.label]).map(s => needle(s, 'topic'));
      }
      item.needles = item.needles.filter(Boolean);
      if (item.label && item.needles.length) out.push(item);
    } catch { /* not something to look for */ }
  }
  // Words to use that would be found again themselves can't stand in for anything.
  const ix = indexOf(out);
  for (const e of out) if (!e.use || matches(e.use, ix).length) e.use = WITHHELD;
  return out;
}

// Needles by their first word, so that a long list costs no more than a short one.
function indexOf(entries) {
  const first = new Map(), stars = new Map(), joined = [];
  const put = (m, k, v) => (m.has(k) ? m.get(k).push(v) : m.set(k, [v]));
  for (const entry of entries) for (const n of entry.needles) {
    if (n.joined) joined.push({ entry, n });
    else put(n.star && n.words.length === 1 ? stars : first, n.words[0], { entry, n });
  }
  return { first, stars, joined, longest: Math.max(0, ...[...stars.keys()].map(k => k.length)) };
}
// What may stand between a name's words: what the app wrote, or white space, with a line break in it but no blank line
// (a quote's ">" may start the next line).
const SPACE = /^\.?(?: *\n[ >]*| +)$/;
const gapOK = (want, got, loose) => (loose && /^[ ._+-]+$/.test(got)) || (/^\.? +$/.test(want) ? SPACE.test(got) : /^, +$/.test(want) ? /^,(?: *\n[ >]*| +)$/.test(got) : want === got);

// Every match, the longest where two overlap: { start, end, entry, n }. `loose(at)`: is this place in an address or a
// file name, where words run together and capitals are lost? `cut(a, z)`: would a match run over an address's edge?
function matches(text, ix, loose = () => false, cut = () => false) {
  const { s, at } = fold(text), ts = tokens(s), found = [];
  const add = (a, z, entry, n) => {
    let end = at[z - 1] + String.fromCodePoint(text.codePointAt(at[z - 1])).length;
    for (let m; (m = /^\p{M}/u.exec(text.slice(end, end + 2)));) end += m[0].length;
    found.push({ start: at[a], end, entry, n });
  };
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i], near = [...(ix.first.get(t.w) || [])];
    for (let k = Math.min(ix.longest, t.w.length); k > 1; k--) near.push(...(ix.stars.get(t.w.slice(0, k)) || []));
    if (!near.length) continue;
    const easy = loose(at[t.a]), upper = startsUpper(text.slice(at[t.a], at[t.a] + 2));
    for (const { entry, n } of near) {
      if (n.cased && !upper && (!easy || n.careful)) continue;
      const last = ts[i + n.words.length - 1];
      if (!last) continue;
      if (n.words.every((w, k) => (k === n.words.length - 1 && n.star ? ts[i + k].w.startsWith(w) : ts[i + k].w === w)
        && (!k || gapOK(n.gaps[k - 1], s.slice(ts[i + k - 1].z, ts[i + k].a), easy)))
        && !cut(at[t.a], at[last.z - 1] + 1)) add(t.a, last.z, entry, n);
    }
  }
  for (const { entry, n } of ix.joined) for (let i = s.indexOf(n.joined); i >= 0; i = s.indexOf(n.joined, i + 1)) add(i, i + n.joined.length, entry, n);
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  let z = 0;
  return found.filter(m => m.start >= z && ((z = m.end), true));
}

/** Whether a text holds any of these words: for what must not be kept elsewhere. */
export const holdsSensitive = (text, entries) => entries.length > 0 && matches(String(text ?? ''), indexOf(entries)).length > 0;

// ---------- Where a fix could break something ----------
const WHERE = { tag: 'inside a tag', address: 'in an address', title: 'in a link’s title', file: 'in a file name', math: 'in math', code: 'in code', comment: 'in a hidden HTML comment',
  html: 'inside an HTML tag', label: 'in a label that a link or footnote uses', details: 'in the page’s details' };
// The end of a {…} marker, braces inside it and all; -1 where it isn't closed before a blank line.
function braceEnd(t, i) {
  for (let depth = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '\\') i++;
    else if (c === '{') depth++;
    else if (c === '}' && !--depth) return i + 1;
    else if (c === '\n' && /^\n[ \t\r]*\n/.test(t.slice(i, i + 60))) return -1;
  }
  return -1;
}
const FILE = /[^\s()[\]{}<>"'|]{1,200}\.(?:png|jpe?g|gif|webp|svg|avif|heic|tiff?|bmp|pdf|docx?|xlsx?|pptx?|odt|csv|tsv|txt|md|rtf|zip|mp[34]|m4a|mov|wav|html?|json|ya?ml)(?![\p{L}\p{N}])/giu;
function protectedRanges(text) {
  const out = [], add = (a, z, kind) => { if (z > a) out.push({ a, z, kind }); };
  const each = (re, kind, group = 0) => { for (const m of text.matchAll(re)) { const a = m.index + (group ? m[0].indexOf(m[group]) : 0); add(a, a + m[group].length, kind); } };
  add(0, splitFrontMatter(text).frontMatter.length, 'details');
  each(/<!--[\s\S]*?(?:-->|$)/g, 'comment');
  for (const [a, z] of codeRanges(text)) add(a, z, 'code');
  each(/(?<!\\)\$\$[\s\S]*?\$\$/g, 'math');
  each(/(?<![\\$])\$(?=[^\s$])(?:[^$\n\\]|\\.)*?(?<=\S)\$(?![\d$])/g, 'math');
  for (let i = text.indexOf('{'); i >= 0; i = text.indexOf('{', i)) {
    const z = text[i - 1] === '\\' ? -1 : braceEnd(text, i);
    if (z > 0) add(i, z, 'tag');
    i = z > 0 ? z : i + 1;
  }
  for (const l of findLinks(text)) { if (l.titleAt) add(l.titleAt.start, l.titleAt.end, 'title'); add(l.close.start, l.close.end, 'address'); }
  each(/!?\[[^\]\n]*\](\([^()\n]*\))/g, 'address', 1);
  each(/<[a-z][a-z0-9+.-]*:[^>\s]*>|\b(?:https?|ftp):\/\/[^\s<>)\]"]+|\bmailto:[^\s<>)\]"]+|\bwww\.[^\s<>)\]"]+|[\p{L}\p{N}._%+-]{1,64}@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/giu, 'address');
  each(/<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>/gi, 'html');
  each(FILE, 'file');
  // Labels: a footnote's, a reference link's and its definition's.
  each(/\[\^[^\]\s]+\]/g, 'label');
  const key = s => s.replace(/\s+/g, ' ').trim().toLowerCase(), defined = new Set();
  for (const m of text.matchAll(/^ {0,3}\[([^\]^][^\]]*)\]:[ \t]*\S[^\n]*$/gm)) { defined.add(key(m[1])); add(m.index, m.index + m[0].length, 'address'); }
  if (defined.size) for (const m of text.matchAll(/(?:\[([^\][]*)\])?\[([^\][]*)\]/g)) {
    const label = m[2] || m[1] || '';
    if (defined.has(key(label))) { const a = m.index + m[0].lastIndexOf(label); add(a, a + label.length, 'label'); }
  }
  return out;
}

// ---------- Whole addresses ----------
const URLS = /<[a-z][a-z0-9+.-]*:[^>\s]*>|\b(?:https?|ftp):\/\/[^\s<>){}|\]"]+|\bmailto:[^\s<>){}|\]"]+|\bwww\.[^\s<>){}|\]"]+|[\p{L}\p{N}._%+-]{1,64}@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/giu;
// Every address, each once and whole, in order: { a, z, link }. `link` is findLinks', for one that [words](address)
// goes to; the others are bare, or an image's, a figure's, an HTML tag's, or a reference definition's.
function addresses(text, links) {
  const all = [], add = (a, z, link = null) => {
    if (text[a] === '<' && text[z - 1] === '>') { a++; z--; }
    if (z > a) all.push({ a, z, link });
  };
  for (const l of links) add(l.dest.start, l.dest.end, l);
  const first = re => { for (const m of text.matchAll(re)) add(m.index + m[1].length, m.index + m[1].length + m[2].length); };
  first(/(!?\[[^\]\n]*\]\([ \t]*)(<[^>\n]*>|[^\s()]+)/g);
  first(/(^ {0,3}\[[^\]\n]+\]:[ \t]*)(<[^>\n]*>|\S+)/gm);
  first(/(\{\s*figure\s+)([^\s|{}"]+)(?=[\s|}])/gi);
  first(/(<[a-z][^<>]*?\s(?:src|href|poster|cite|action|data)\s*=\s*["'])([^"'<>\n]+)/gi);
  for (const m of text.matchAll(URLS)) {
    // A ")" that closes a "(" of the address's own is part of it.
    let s = m[0], n;
    while (s.split('(').length > s.split(')').length && (n = /^\)[^\s<>(){}|\]"]*/.exec(text.slice(m.index + s.length, m.index + s.length + 500)))) s += n[0];
    add(m.index, m.index + s.replace(/[.,;:!?'*_’”]+$/, '').length);
  }
  all.sort((x, y) => x.a - y.a || y.z - x.z);
  let z = 0;
  return all.filter(x => x.a >= z && ((z = x.z), true));
}
// The address a place is in, or null.
function finder(list) {
  return i => {
    let lo = 0, hi = list.length - 1;
    while (lo <= hi) { const k = (lo + hi) >> 1; if (list[k].z <= i) lo = k + 1; else if (list[k].a > i) hi = k - 1; else return list[k]; }
    return null;
  };
}

/** Words at the start of a line that would become a heading, a list, a quote, a block of their own. */
const STARTS = /^(?:#{1,6}(?:\s|$)|>|[-*+]\s|\d{1,9}[.)]\s|```|~~~|\||\{|:|[-=_*]{3,}\s*$|\[[^\]]*\]:|\s)/, LEAD = /^[ \t>]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)*$/;
/**
 * The links that can be removed, keeping their words: only where the text, read again without them, has every other
 * link, tag, label, piece of code, and formula as it was (as reveals.js does for its own fixes). Read with all of them
 * removed at once; if that isn't so, each is tried alone, in its own paragraph.
 */
function removable(text, wanted) {
  const words = l => text.slice(l.words.start, l.words.end);
  const list = wanted.filter(l => words(l).trim() && !(STARTS.test(words(l)) && LEAD.test(text.slice(text.lastIndexOf('\n', l.start - 1) + 1, l.start))));
  const read = (t, not = () => false) => JSON.stringify([findLinks(t).filter(l => !not(l)).map(l => l.raw),
    protectedRanges(t).filter(r => !['address', 'title', 'file'].includes(r.kind)).map(r => r.kind + t.slice(r.a, r.z))]);
  const works = (some, from, to) => {
    const t = text.slice(from, to), starts = new Set(some.map(l => l.start - from));
    if (findLinks(t).filter(l => starts.has(l.start)).length !== some.length) return null;   // not read here as it is in the page
    let out = '', at = 0;
    for (const l of some) { out += t.slice(at, l.start - from) + words(l); at = l.end - from; }
    return read(t, l => starts.has(l.start)) === read(out + t.slice(at));
  };
  if (!list.length || works(list, 0, text.length)) return new Set(list);
  return new Set(list.filter(l => {
    const z = text.indexOf('\n\n', l.end), alone = works([l], Math.max(0, text.lastIndexOf('\n\n', l.start) + 1), z < 0 ? text.length : z);
    return alone ?? works([l], 0, text.length);
  }));
}

// ---------- The check ----------
/** A fix for everyone: `put` over the words. White space is one space, a stray brace is only a brace, and `[withheld]`
 * before "(" or ":" can't turn into a link. */
export function sensitiveFix(text, start, end, words) {
  const put = String(words ?? '').replace(/\s+/g, ' ').trim();
  let replace = naturalValue(put);
  if (/^\[[^\]]*\]$/.test(replace) && /^[(:[]/.test(text.slice(end, end + 1))) replace = '\\' + replace.slice(0, -1) + '\\]';
  return { kind: 'replace', start, end, put, replace };
}
function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

/**
 * Every place a text, or the front matter kept beside it, has one of the app's names or topics.
 * @param {string} text  The body, as written, every reader's passages included.
 * @param {Array} entries  readSensitive's.
 * @param {{ frontMatter?: string }} [o]  The front matter as written, when the editor keeps it out of `text`.
 * @returns {Array<{ rule, start, end, text, message, fix, id, careful, where }>}  In the order of the text, names and
 *   topics together; a front-matter one has start -1. `careful`: the word may be an ordinary one, so each is its own.
 */
export function sensitiveFindings(text, entries, { frontMatter = '' } = {}) {
  text = String(text ?? '');
  if (!entries.length) return [];
  const ix = indexOf(entries), out = [];
  // The comment threads are private and in no copy: not looked at.
  const store = /\{\s*comment/.test(text) ? findComments(text).store : null, body = store ? text.slice(0, store.start) : text;
  const kept = protectedRanges(body), over = (a, z) => kept.find(r => a < r.z && z > r.a);
  const links = findLinks(body), whole = finder(addresses(body, links));
  const edge = near => (a, z) => near(a) !== near(z - 1);
  const loose = at => !!whole(at) || kept.some(x => at >= x.a && at < x.z && (x.kind === 'address' || x.kind === 'file'));
  // A place's own id: its words and the few around it, never the copy. Other private words nearby, and what stands in
  // for them, count for nothing, nor does a link's address, so fixing a neighbor doesn't undo an OK.
  const uses = [...new Set([WITHHELD, ...entries.map(e => e.use)])].sort((a, b) => b.length - a.length);
  const calm = s => {
    let r = '', at = 0;
    for (const m of matches(s, ix)) { r += s.slice(at, m.start); at = m.end; }
    r += s.slice(at);
    for (const u of uses) r = r.split(u).join('');
    return r.replace(/\{access [^{}]*\}|\{comment [^{}]*\}/g, '').replace(/\]\([^()\n]*\)|[[\]]/g, '').replace(/[\s\\]+/g, ' ');
  };
  const id = (rule, words, before, after) => `${rule}-${hash([rule, words.replace(/\s+/g, ' '), calm(before).trim().slice(-24), calm(after).trim().slice(0, 24)].join('\u0000'))}`;
  const say = (m, words, where) => {
    const { entry: e, n } = m;
    return [e.kind === 'topic' ? `“${words}” is on the app’s list of topics to keep private${e.label && words.toLowerCase() !== e.label.toLowerCase() ? ` (${e.label})` : ''}.`
      : n.how === 'full' ? `“${words}” is a name the app asks to keep private.` : `“${words}” may be ${e.label}, a name the app asks to keep private.`,
    e.note && (/[.!?]$/.test(e.note) ? e.note : e.note + '.'), m.careful && 'It can be an ordinary word too, so look at each place on its own.', where && `It is ${where}, so change it there by hand.`].filter(Boolean).join(' ');
  };
  // The page's words in lower case; an address loses its capitals, so one there says nothing.
  let small = null;
  const lower = w => (small ||= new Set([...body.matchAll(/[\p{L}\p{N}]+/gu)].filter(m => !startsUpper(m[0]) && !over(m.index, m.index + 1)).map(m => m[0]))).has(w);
  const isCareful = (m, words) => m.n.careful || (m.n.how !== 'topic' && m.n.cased && lower(words.toLowerCase()));
  // An address with any of the words in it, whole and once, whichever of them it has and however often.
  const inside = new Map(), split = (list, near) => list.filter(m => {
    const x = near(m.start);
    if (!x) return true;
    if (inside.has(x)) inside.get(x).push(m); else inside.set(x, [m]);
    return false;
  });
  const sayAddress = (list, src, where, fix) => {
    const said = new Map();
    for (const m of list) {
      const w = src.slice(m.start, m.end), k = w.toLowerCase(), e = m.entry;
      if (!said.has(k)) said.set(k, e.kind === 'topic' ? `“${w}”, on the app’s list of topics to keep private${e.label && k !== e.label.toLowerCase() ? ` (${e.label})` : ''}`
        : m.n.how === 'full' ? `“${w}”, a name the app asks to keep private` : `“${w}”, which may be ${e.label}, a name the app asks to keep private`);
    }
    const notes = [...new Set(list.map(m => m.entry.note).filter(Boolean))].map(n => (/[.!?]$/.test(n) ? n : n + '.'));
    return [`This address has ${[...said.values()].join('; and ')}.`, ...notes, fix ? 'Remove the link takes the address out for everyone, and keeps the link’s words.'
      : `${where ? `It is ${where}. ` : ''}Part of an address can’t be changed without breaking it, so change or remove it there by hand.`].join(' ');
  };
  const found = split(matches(body, ix, loose, edge(whole)), whole);
  const free = removable(body, [...inside.keys()].filter(x => x.link && over(x.a, x.z)?.kind === 'address').map(x => x.link));
  for (const [x, list] of inside) {
    const words = body.slice(x.a, x.z), rule = `sensitive-${list[0].entry.kind}`, r = over(x.a, x.z), l = free.has(x.link) ? x.link : null;
    const from = Math.max(0, body.lastIndexOf('\n\n', x.a - 1) + 1, x.a - 400), stop = body.indexOf('\n\n', x.z);
    out.push({ rule, start: x.a, end: x.z, text: words, careful: list.every(m => isCareful(m, body.slice(m.start, m.end))), where: r?.kind === 'file' ? 'address' : r?.kind || 'address',
      message: sayAddress(list, body, r && !['address', 'file'].includes(r.kind) ? WHERE[r.kind] : '', l),
      fix: l && { kind: 'unlink', start: l.start, end: l.end, was: l.raw, replace: body.slice(l.words.start, l.words.end) },
      id: id(rule, words, body.slice(from, x.a), body.slice(x.z, Math.min(x.z + 400, stop < 0 ? body.length : stop))) });
  }
  for (const m of found) {
    const words = body.slice(m.start, m.end), rule = `sensitive-${m.entry.kind}`, r = over(m.start, m.end), careful = isCareful(m, words);
    // "Clinic" at the start of a sentence: "Studio".
    const { use } = m.entry, put = m.entry.kind === 'topic' && startsUpper(words) ? use.replace(/^\p{Ll}/u, c => c.toUpperCase()) : use;
    const from = Math.max(0, body.lastIndexOf('\n\n', m.start - 1) + 1, m.start - 400), stop = body.indexOf('\n\n', m.end);
    out.push({ rule, start: m.start, end: m.end, text: words, careful, where: r?.kind || null, message: say({ ...m, careful }, words, r && WHERE[r.kind]),
      fix: r ? null : sensitiveFix(body, m.start, m.end, put),
      id: id(rule, words, body.slice(from, m.start), body.slice(m.end, Math.min(m.end + 400, stop < 0 ? body.length : stop))) });
  }
  out.sort((a, b) => a.start - b.start);
  const field = at => { const k = [...frontMatter.slice(0, at).matchAll(/^([^\s#:'"-][^:\n]*):/gm)].pop()?.[1].trim() || ''; return { k, where: `in the page’s details${k && !holdsSensitive(k, entries) ? ` (${k})` : ''}` }; };
  const there = finder(frontMatter ? addresses(frontMatter, []) : []);
  inside.clear();
  const rest = frontMatter ? split(matches(frontMatter, ix, at => !!there(at), edge(there)), there) : [];
  for (const [x, list] of inside) {
    const words = frontMatter.slice(x.a, x.z), rule = `sensitive-${list[0].entry.kind}`, { k, where } = field(x.a);
    out.push({ rule, start: -1, end: -1, text: words, careful: list.every(m => isCareful(m, frontMatter.slice(m.start, m.end))), where: 'details', message: sayAddress(list, frontMatter, where, null), fix: null, id: id(rule, words, `details:${k}`, '') });
  }
  for (const m of rest) {
    const words = frontMatter.slice(m.start, m.end), rule = `sensitive-${m.entry.kind}`, careful = isCareful(m, words);
    const { k, where } = field(m.end);
    out.push({ rule, start: -1, end: -1, text: words, careful, where: 'details', message: say({ ...m, careful }, words, where), fix: null,
      id: id(rule, words, `details:${k}`, '') });
  }
  // The same words with the same words around them, twice: told apart by their order.
  const seen = new Map();
  for (const f of out) { const n = (seen.get(f.id) || 0) + 1; seen.set(f.id, n); if (n > 1) f.id += `-${n}`; }
  return out;
}
