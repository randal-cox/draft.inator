// draft.inator: access passages, `{access …}`: text for some readers only, by conditions the host (the app) declares
// (docs/data-contract.md, "Access conditions"). Chosen *before* rendering, so words a reader shouldn't see never
// reach the Markdown renderer. Randal, 26 Dec 2026: the app supplies the conditions and draft responds; nothing here
// is built in ("public" and "reviewer" are a host's values, not draft's).
//
//   The host declares its conditions, each with values (mountEditor's `access`, renderArticle's `conditions`):
//     { conditions: [{ id: 'audience', label: 'Audience', values: [{ id: 'public', label: 'Public' },
//         { id: 'reviewer', label: 'Reviewer', conceal: ['authors', 'comments'] }], default: 'public' },
//       { id: 'medium', label: 'Medium', values: [{ id: 'web' }, { id: 'print' }] }],
//       defaultCondition: 'audience', forms: ['block', 'inline', 'case', 'qualified', 'bare'] }
//
//   A block, each marker a line of its own (`{access otherwise}` is optional):
//     {access audience:reviewer,editor medium:print}     ← AND across conditions, OR within one
//     Line numbers are shown for review.
//     {access otherwise}
//     Everyone else reads this.
//     {access end}
//
//   Cases, the first that matches wins: a new {access …} inside an open passage starts the next one (`case:` is read
//   too):                                  {access audience:editor} … {access audience:reviewer} … {access otherwise} …
//   Inline, inside one paragraph (the natural form, Randal, 30 Dec 2026):
//     {access audience:reviewer}this is reviewer text{access audience:bob}for bob{access otherwise}for everyone{access end}
//   and the quoted form, still read:       {access audience:reviewer:"An earlier study" | otherwise:"Our earlier study"}
//   Bare, for the host's default condition only (`defaultCondition`):   {access members} … {access members, studio}
//
// A reader is a set of values per condition ({ audience: ['reviewer'], medium: ['print'] }). A selector matches when,
// for every condition it names, the reader has one of its values. A block shows its first matching case, else its
// otherwise part, else nothing; an inline passage reads its first matching option, else `otherwise:`, else nothing.
//
// Fails closed. Malformed syntax, a condition or value the host doesn't declare, a bare value with no default
// condition (or one that is also a condition's id), a form the host doesn't accept, and a condition the reader
// context lacks (with no declared default) are problems, located by line and column. A passage with a problem is
// left out for every reader (never its otherwise part), and accessText() refuses to make a copy at all. Earlier
// spellings ({anonymous …}, {only …} … {otherwise} … {end only}) are problems too, each with its rewriting. Code
// (fenced or in a span) is never read. Choosing a copy is not access control: a host that keeps words from readers
// selects them on its server, with this same evaluator, before they leave it. Pure: no window, no document.

import { codeFinder, fenceMarks } from './code.js';
import { explainAccess } from './explain.js';
import { hasComments, stripComments, blankComments } from './comments.js';
import { splitFrontMatter } from './frontmatter.js';
import { readFrontMatter, writeFrontMatter } from './yaml.js';

export const TAG = 'access';
/** The grammar's own words, never a condition or a value. */
export const RESERVED = Object.freeze(['case', 'otherwise', 'end']);
/** The forms a host can accept (`forms`): the block, the inline passage, cases, and the two spellings of a selector. */
export const ACCESS_FORMS = Object.freeze(['block', 'inline', 'case', 'qualified', 'bare']);
/** What a value can ask a copy to conceal (`conceal`). `field:<name>` names one front-matter field. */
export const CONCEAL_KINDS = Object.freeze(['authors', 'comments', 'versions', 'running', 'front-matter']);
const NAME_SRC = '[a-z][a-z0-9_-]*';
const NAME = new RegExp(NAME_SRC, 'y');
const NAME_ONLY = new RegExp(`^${NAME_SRC}$`);
// Characters that don't show: a marker with one of these in it is a near miss, never read as text.
const INVISIBLE = /[\u00a0\u00ad\u200b-\u200f\u2028\u2029\u2060\ufeff]/;
const INVISIBLES = /[\s\u00a0\u00ad\u200b-\u200f\u2028\u2029\u2060\ufeff]/g;
// A block line: `{access <selector>}`, `{access case: <selector>}`, `{access otherwise}`, `{access end}`, options
// after `|`. The part before `|` has no quotes or braces (an inline passage always quotes its wording).
// White space inside a marker: spaces, tabs, and line breaks, never a blank line (Randal, 31 Dec 2026: "any whitespace
// we want"; text pasted from a terminal or an email arrives wrapped).
const GAP = '(?:[ \\t]|\\n(?![ \\t]*\\n))', WITHIN = '(?:[^"{}|\\n]|\\n(?![ \\t]*\\n))';
const BLOCK_LINE = new RegExp(`^ {0,3}\\{${TAG}${GAP}+(${WITHIN}*?)${GAP}*(\\|[^\\n]*)?\\}[ \\t]*$`);
// A marker inside a paragraph, the natural form (Randal, 30 Dec 2026): `{access <selector>}`, `{access case: …}`,
// `{access otherwise}`, or `{access end}`, with no quotes, braces, or `|` in it. The wording runs from one marker to the
// next, in the same paragraph.
const NATURAL = new RegExp(`^\\{${TAG}${GAP}+(${WITHIN}*?)${GAP}*\\}`);
// A marker as a message shows it: on one line.
const oneLine = t => String(t).replace(/\s*\n\s*/g, ' ').trim();
// The marker that fills its line, or its lines when it is wrapped, whose "{" is at text[i]: { m (BLOCK_LINE's match),
// src, end (the end of its last line) }, or null.
function blockMarker(text, i, lineStart, lineEnd) {
  const src = text.slice(lineStart, lineEnd), m = BLOCK_LINE.exec(src);
  if (m) return { m, src, end: lineEnd };
  const close = text.slice(i, i + 400).indexOf('}');
  if (close < 0 || i + close < lineEnd) return null;
  const nl = text.indexOf('\n', i + close), end = nl < 0 ? text.length : nl;
  const all = text.slice(lineStart, end), w = BLOCK_LINE.exec(all);
  return w ? { m: w, src: all, end } : null;
}

/** A problem found in the text, with where it is: { start, end, line, column, message } (line and column from 1). */
function located(text, start, end, message, extra = {}) {
  const before = text.slice(0, start), line = (before.match(/\n/g) || []).length + 1;
  return { start, end, line, column: start - (before.lastIndexOf('\n') + 1) + 1, message, ...extra };
}
/** A problem that isn't in the text (the host's catalog, or the reader context): { where, message }. */
const unplaced = (where, message) => ({ where, code: where, start: -1, end: -1, line: 0, column: 0, message });

/** The error accessText() and accessCopyText() throw: `problems` lists each, located. */
export class AccessError extends Error {
  constructor(problems) {
    super(problems.map(p => (p.line ? `${p.line}:${p.column} ${p.message}` : `${p.where}: ${p.message}`)).join('\n'));
    this.name = 'AccessError';
    this.problems = problems;
  }
}

const blankAt = (s, j) => /^\n[ \t]*\n/.test(s.slice(j, j + 40));
// The index after a balanced {…} starting at s[i] (a backslash skips the next character), or -1. Not across a blank line.
function braceEnd(s, i) {
  for (let j = i, depth = 0; j < s.length; j++) {
    const c = s[j];
    if (c === '\\') { j++; continue; }
    if (c === '\n' && blankAt(s, j)) return -1;
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return j + 1;
  }
  return -1;
}
// The end of the paragraph holding s[i] (the start of its blank line, or the end of the text).
function paragraphEnd(s, i) {
  for (let j = i; j < s.length; j++) if (s[j] === '\n' && blankAt(s, j)) return j;
  return s.length;
}

// ---------- The host's catalog ----------

const asList = v => (v == null ? [] : Array.isArray(v) ? v : v instanceof Set ? [...v] : [v]).map(String);

/**
 * The host's declaration, made safe to read. `host` is mountEditor's `access` option (or just its `conditions` list).
 * @returns {{ conditions: Map<string, { id, label, values: Map<string, { id, label, conceal: string[] }>, default: string[]|null }>,
 *   defaultCondition: string|null, forms: Set<string>|null, problems: Array, declared: boolean }}
 *   `problems`: what the declaration gets wrong (an unknown concealment kind, a default that isn't one of its values,
 *   names that clash). Each makes every copy refuse, as a passage problem does.
 */
export function accessCatalog(host) {
  if (host && host.__catalog) return host;
  const a = Array.isArray(host) ? { conditions: host } : host && typeof host === 'object' ? host : {};
  const problems = [], conditions = new Map();
  for (const c of Array.isArray(a.conditions) ? a.conditions : []) {
    const id = String(c?.id ?? '');
    if (!NAME_ONLY.test(id) || RESERVED.includes(id)) { problems.push(unplaced('catalog', `“${id}” can’t be a condition’s id: use lowercase letters, digits, _ and -, starting with a letter (not case, otherwise, or end).`)); continue; }
    if (conditions.has(id)) { problems.push(unplaced('catalog', `The condition “${id}” is declared twice.`)); continue; }
    const values = new Map();
    for (const v of Array.isArray(c.values) ? c.values : []) {
      const vid = String((v && typeof v === 'object' ? v.id : v) ?? '');
      if (!NAME_ONLY.test(vid) || RESERVED.includes(vid)) { problems.push(unplaced('catalog', `“${vid}” can’t be a value of ${id}: use lowercase letters, digits, _ and -, starting with a letter.`)); continue; }
      if (values.has(vid)) { problems.push(unplaced('catalog', `${id} declares the value “${vid}” twice.`)); continue; }
      const conceal = asList(v?.conceal);
      for (const k of conceal) if (!CONCEAL_KINDS.includes(k) && !/^field:[A-Za-z_][\w-]*$/.test(k)) problems.push(unplaced('catalog', `${id}:${vid} conceals “${k}”, which draft.inator doesn’t know (it knows ${CONCEAL_KINDS.join(', ')}, and field:<name>).`));
      values.set(vid, { id: vid, label: String(v?.label || vid), conceal, document: !!v?.document });
    }
    let def = c.default == null ? null : asList(c.default);
    if (def) for (const d of def) if (!values.has(d)) { problems.push(unplaced('catalog', `${id}’s default “${d}” isn’t one of its values.`)); def = null; break; }
    conditions.set(id, { id, label: String(c.label || id), values, default: def });
  }
  let defaultCondition = a.defaultCondition == null ? null : String(a.defaultCondition);
  if (defaultCondition && !conditions.has(defaultCondition)) { problems.push(unplaced('catalog', `defaultCondition “${defaultCondition}” isn’t a declared condition.`)); defaultCondition = null; }
  const forms = Array.isArray(a.forms) ? new Set(a.forms.map(String).filter(f => ACCESS_FORMS.includes(f))) : null;
  for (const m of Array.isArray(a.documentProblems) ? a.documentProblems : []) problems.push(unplaced('catalog', m));
  return { __catalog: true, conditions, defaultCondition, forms, problems, declared: conditions.size > 0, documentValues: a.documentValues === true };
}

// ---------- Document values (`access.documentValues: true`) ----------
// An app that allows it lets a document add values to the app's declared conditions, in its front matter:
//   access: { audience: [reviewer-2, bob] }      (or the same as a block map)
// Values only, never a condition. They make copies; they never grant access on a host's server.

// A one-line flow map, `{ audience: [reviewer-2, bob], medium: print }`: { audience: [...], medium: ['print'] }, or null.
function flowMap(src) {
  const m = /^\s*\{([\s\S]*)\}\s*(?:#.*)?$/.exec(String(src));
  if (!m) return null;
  const out = {}, re = /\s*([A-Za-z_][\w-]*)\s*:\s*(\[[^\]]*\]|[^,\[\]{}]+?)\s*(?:,|$)/y;
  const body = m[1].trim();
  let r;
  re.lastIndex = 0;
  while (re.lastIndex < body.length && (r = re.exec(body))) {
    const v = r[2].trim();
    out[r[1]] = (v.startsWith('[') ? v.slice(1, -1).split(',') : [v]).map(x => x.trim().replace(/^(["'])(.*)\1$/, '$2')).filter(Boolean);
  }
  return re.lastIndex >= body.length || !body ? out : null;
}
const ACCESS_LINE = /^access[ \t]*:[ \t]*(\{.*\})[ \t]*$/m;

/**
 * The values a document adds, from its front matter (the `access` key): { values: { condition: [ids] }, problems }.
 * `problems` are sentences (a value that isn't a name, an `access` key written in a form draft can't read).
 */
export function documentValuesIn(frontMatter) {
  const fm = String(frontMatter ?? ''), problems = [];
  if (!fm || !/^access[ \t]*:/m.test(fm)) return { values: {}, problems };
  let raw = null;
  try {
    const r = readFrontMatter(fm, { maps: true });
    if ('access' in r.values && !r.complex.includes('access')) raw = r.values.access;
  } catch { /* read below */ }
  if (raw == null) { const line = ACCESS_LINE.exec(fm); raw = line ? flowMap(line[1]) : null; }
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return { values: {}, problems: ['This document’s access values (its front matter’s access key) can’t be read: write them as access: { audience: [bob] }.'] };
  const values = {};
  for (const [k, v] of Object.entries(raw)) {
    const list = asList(v).map(x => x.trim()).filter(Boolean);
    const bad = list.filter(x => !NAME_ONLY.test(x) || RESERVED.includes(x));
    if (bad.length) problems.push(`This document adds ${bad.map(x => `“${x}”`).join(', ')} to ${k}: a value is lowercase letters, digits, _ and -, starting with a letter.`);
    values[k] = list.filter(x => !bad.includes(x));
  }
  return { values, problems };
}

/**
 * The app's declaration with a document's values added (each marked `document: true`), when the app allows it
 * (`documentValues: true`); else the declaration as it is. A condition the app doesn't declare is a problem with the
 * declaration (`catalog`): a document adds values, never a condition.
 */
export function withDocumentValues(host, frontMatter) {
  if (!host || typeof host !== 'object' || Array.isArray(host) || host.documentValues !== true || host.__documentMerged) return host;
  const { values, problems } = documentValuesIn(frontMatter);
  const declared = new Set((host.conditions || []).map(c => String(c?.id)));
  for (const k of Object.keys(values)) if (!declared.has(k)) problems.push(`This document adds values to “${k}”, which isn’t a condition this app declares: a document can add values, not conditions.`);
  const conditions = (host.conditions || []).map(c => {
    const have = new Set((c.values || []).map(v => String(v && typeof v === 'object' ? v.id : v)));
    const add = (values[c.id] || []).filter(v => !have.has(v) && (have.add(v), true));
    return add.length ? { ...c, values: [...(c.values || []), ...add.map(id => ({ id, label: id, document: true }))] } : c;
  });
  return { ...host, conditions, documentProblems: [...(host.documentProblems || []), ...problems], __documentMerged: true };
}

/**
 * The front matter with `value` added to the document's values for `condition` (Add bob as an audience in this
 * document). Keeps the rest of the front matter as written; a one-line `access: { … }` stays one line. Throws when the
 * `access` key is written in a form draft keeps as it is.
 */
export function addDocumentValue(frontMatter, condition, value) {
  const fm = String(frontMatter ?? '');
  const { values } = documentValuesIn(fm);
  const next = { ...values, [condition]: [...new Set([...(values[condition] || []), value])] };
  const line = ACCESS_LINE.exec(fm);
  if (line && flowMap(line[1])) {
    const flow = `access: { ${Object.entries(next).map(([k, v]) => `${k}: [${v.join(', ')}]`).join(', ')} }`;
    return fm.slice(0, line.index) + flow + fm.slice(line.index + line[0].length);
  }
  return writeFrontMatter(fm, { access: { [condition]: next[condition] } });
}

// ---------- Selectors ----------

/**
 * Read a selector (`audience:reviewer,editor medium:print`, or bare `members, studio`).
 * @returns {{ terms: Array<{ condition: string|null, values: string[], start, end, qualified: boolean }>, error?, at? }}
 *   offsets within `src`.
 */
export function parseSelector(src) {
  const s = String(src ?? ''), terms = [];
  let i = 0;
  const ws = () => { while (i < s.length && (s[i] === ' ' || s[i] === '\t' || s[i] === '\n')) i++; };
  const name = () => { NAME.lastIndex = i; const m = NAME.exec(s); if (!m) return null; i = NAME.lastIndex; return m[0]; };
  const list = first => {
    const vals = [first];
    for (;;) {
      const save = i; ws();
      if (s[i] !== ',') { i = save; return { vals }; }
      i++; ws();
      const n = name();
      if (!n) return { error: s[i] && INVISIBLE.test(s[i]) ? 'An invisible character is in the way here: retype this part.' : 'Expected a value after the comma.', at: i };
      vals.push(n);
    }
  };
  ws();
  if (i >= s.length) return { terms, error: 'Expected who sees it, such as audience:reviewer.', at: 0 };
  while (i < s.length) {
    const start = i, n = name();
    if (!n) return { terms, error: INVISIBLE.test(s[i]) ? 'An invisible character is in the way here: retype this part.' : `Expected a condition or a value here, not “${s[i]}”. Names are lowercase letters, digits, _ and -.`, at: i };
    const after = i; ws();
    if (s[i] === ':') {
      i++; ws();
      const v = name();
      if (!v) return { terms, error: `Expected a value of ${n} after “${n}:”.`, at: i };
      const l = list(v);
      if (l.error) return { terms, error: l.error, at: l.at };
      terms.push({ condition: n, values: l.vals, start, end: i, qualified: true });
    } else {
      i = after;
      const l = list(n);
      if (l.error) return { terms, error: l.error, at: l.at };
      terms.push({ condition: null, values: l.vals, start, end: i, qualified: false });
    }
    const before = i; ws();
    if (i < s.length && i === before) return { terms, error: INVISIBLE.test(s[i]) ? 'An invisible character is in the way here: retype this part.' : s[i] === ':' ? 'A second colon: inline wording is quoted, such as audience:reviewer:"…", and a block line names its readers only.' : `Expected a space before the next condition, not “${s[i]}”.`, at: i };
  }
  return { terms };
}

/** A selector as written: `audience:reviewer,editor medium:print`, or `members, studio` (bare). */
export function selectorText(terms) {
  return (terms || []).map(t => (t.condition && t.qualified !== false ? `${t.condition}:${t.values.join(',')}` : t.values.join(', '))).join(' ');
}
const selectorKey = terms => (terms || []).map(t => `${t.condition || ''}:${[...t.values].sort().join(',')}`).sort().join(' ');

// ---------- Reading the text ----------

/**
 * Read an inline passage at `at` (text[at] is its "{", and `skip` characters of tag word follow: `access` by default).
 * Returns { end, options } or { end, options, error, errorAt }. Each option is { key (its selector as written, or
 * `otherwise`), terms (null for otherwise), otherwise, raw (as written, trimmed), value (decoded), valueStart,
 * valueEnd, keyStart } in the text's offsets.
 */
export function readInline(text, at, skip = TAG.length) {
  const s = text, options = [];
  let i = at + 1 + skip;
  const fail = (message, where = i) => ({ end: Math.min(where + 1, s.length), options, error: message, errorAt: where });
  const space = () => { while (i < s.length && /[ \t\n]/.test(s[i])) { if (s[i] === '\n' && blankAt(s, i)) return false; i++; } return true; };
  for (;;) {
    if (!space()) return fail('This passage runs past the end of its paragraph. Close it with } first, or use the block form ({access …} on a line of its own, then {access end}).');
    if (s[i] === '}' && options.length) return { end: i + 1, options };
    const optStart = i;
    let j = i;
    while (j < s.length && /[a-z0-9_:, \t-]/.test(s[j])) j++;
    const keyText = s.slice(i, j).trimEnd();
    if (s[j] !== '"') {
      if (!keyText) return fail(options.length ? 'Expected who reads the next wording after |, such as audience:editor:"…".' : 'Expected who reads it and its wording, such as {access audience:reviewer:"An earlier study" | otherwise:"Our earlier study"}.', s[i] && INVISIBLE.test(s[i]) ? i : optStart);
      if (s[j] === '}' && !options.length && !/:$/.test(keyText)) return fail(`{access ${keyText}} with no wording must be on a line of its own, opening a block (then {access end}).`, optStart);
      if (j < s.length && INVISIBLE.test(s[j])) return fail('An invisible character is in the way here: retype this part.', j);
      return fail(/:$/.test(keyText) ? `Quote the wording: ${keyText}"…".` : `Expected : and the quoted wording after ${keyText}.`, j);
    }
    if (!/:$/.test(keyText)) return fail(`Expected : between ${keyText || 'who reads it'} and the wording.`, j);
    const selSrc = keyText.slice(0, -1).trim();
    let terms = null, otherwise = false;
    if (selSrc === 'otherwise') otherwise = true;
    else if (selSrc === 'case' || selSrc === 'end') return fail(`“${selSrc}” is part of the block form: {access case: …} and {access end} go on lines of their own.`, optStart);
    else {
      const p = parseSelector(selSrc);
      if (p.error) return fail(p.error, optStart + p.at);
      if (p.terms.some(t => t.values.some(v => RESERVED.includes(v)) || RESERVED.includes(t.condition))) return fail('“case”, “otherwise”, and “end” are part of the grammar, not conditions or values.', optStart);
      terms = p.terms;
    }
    i = j;
    const n = selSrc || 'it';
    let value = '';
    const valueStart = ++i;
    for (;;) {
      if (i >= s.length) return fail(`The wording for ${n} has no closing quote.`, valueStart - 1);
      const c = s[i];
      if (c === '\n' && blankAt(s, i)) return fail(`The wording for ${n} runs past the end of its paragraph (no closing quote?).`, valueStart - 1);
      if (c === '"') break;
      if (c === '\\' && i + 1 < s.length) { const d = s[i + 1]; value += d === '"' || d === '\\' ? d : c + d; i += 2; continue; }
      if (c === '{') {
        const e = braceEnd(s, i);
        if (e < 0) return fail(`A brace in the wording for ${n} isn't closed. Write \\{ for a brace that is text.`, i);
        if (new RegExp(`^\\{\\s*${TAG}[\\s|}]`).test(s.slice(i, e))) return fail('Access passages can\'t be nested. Write the alternatives side by side instead.', i);
        value += s.slice(i, e); i = e; continue;
      }
      if (c === '}') return fail(`A closing brace in the wording for ${n} has no opening one. Write \\} for a brace that is text.`, i);
      value += c; i++;
    }
    const valueEnd = i; i++;
    options.push({ key: otherwise ? 'otherwise' : selSrc, terms, otherwise, raw: s.slice(optStart, i), value, quoted: true, valueStart, valueEnd, keyStart: optStart });
    if (!space()) return fail('This passage runs past the end of its paragraph. Close it with }.');
    if (s[i] === '|') { i++; continue; }
    if (s[i] === '}') return { end: i + 1, options };
    return fail(i >= s.length ? 'This passage has no closing }.' : `Expected | or } after the wording for ${n}.`);
  }
}

// Each option of a block line after a `|`, as written (kept, never read: there are none yet).
function splitOptions(s) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length) { cur += c + s[++i]; continue; }
    if (c === '"') q = !q;
    if (c === '|' && !q) { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  out.push(cur.trim());
  return out.filter(Boolean);
}

// Math ($…$ by Pandoc's rule, $$…$$) and HTML comments: [start, end) pairs, for "inside math" problems.
function mathAndComments(text, inCode) {
  const out = [];
  for (const m of text.matchAll(/<!--[\s\S]*?-->/g)) if (!inCode(m.index)) out.push([m.index, m.index + m[0].length]);
  for (const m of text.matchAll(/\$\$[\s\S]+?\$\$/g)) if (!inCode(m.index)) out.push([m.index, m.index + m[0].length]);
  for (const m of text.matchAll(/(^|[^\\$])\$(?=[^\s$])((?:[^$\\\n]|\\.)*?[^\s\\])\$(?!\d)/g)) {
    const a = m.index + m[1].length;
    if (!inCode(a) && !out.some(([x, z]) => a >= x && a < z)) out.push([a, a + m[0].length - m[1].length]);
  }
  return out;
}

const LOOKS = new RegExp(`\\{[\\s\\u00a0\\u00ad\\u200b-\\u200f\\u2060\\ufeff]*(?:${TAG}|anonymous|only|\\/[\\s\\u00a0\\u00ad\\u200b-\\u200f\\u2060\\ufeff]*${TAG}|end[\\s\\u00a0\\u00ad\\u200b-\\u200f\\u2060\\ufeff]+${TAG})|\\{[ \\t]*(?:otherwise|end[ \\t]+only)[ \\t]*\\}`, 'i');
/** Does the text have any access passage (or an earlier spelling, or a near miss, full-width braces included)? Cheap. */
export const hasAccess = text => { const t = String(text ?? ''); return LOOKS.test(t) || (/[^\x00-\x7f]/.test(t) && LOOKS.test(t.normalize('NFKC'))); };
// A stretch as compatibility folding (NFKC) reads it, with the invisible characters left out and in lowercase:
// full-width ｛access｝ reads as {access}, a no-break space as a space. For finding near misses only; never for reading.
const folded = s => s.normalize('NFKC').replace(INVISIBLES_ONLY, '').toLowerCase();
const INVISIBLES_ONLY = /[\u00ad\u200b-\u200f\u2028\u2029\u2060\ufeff]/g;
// The marker a folded stretch starts with, when it is one draft.inator must not read past: an access marker not
// written exactly, a stray closer, or an earlier spelling in any case.
function foldedMarker(f) {
  if (/^\{\s*access(?=[\s|}]|$)/.test(f)) return 'access';
  // A typo for a marker: `{access:otherwise}`, `{access-end}`, `{accessotherwise}`.
  if (/^\{\s*access(?:[:=.,;-]|(?:otherwise|end|case)(?=[\s|}:]|$))/.test(f)) return 'typo';
  if (/^\{\s*(?:\/\s*access|end\s+access)(?=[\s|}]|$)/.test(f)) return 'closer';
  const e = /^\{\s*(only|anonymous)(?=[\s|}]|$)|^\{\s*(otherwise|end\s+only)\s*\}/.exec(f);
  return e ? (e[1] || e[2].replace(/\s+/, ' ')) : null;
}

// The value an earlier reviewer spelling becomes: the catalog's own reviewer value when it has one.
function reviewerSelector(cat) {
  for (const c of cat?.conditions?.values() || []) for (const v of ['reviewer', 'reviewers']) if (c.values.has(v)) return `${c.id}:${v}`;
  return 'audience:reviewer';
}

/**
 * An earlier spelling's {access …} rewriting: contamination's `{anonymous public:"P" | review:"R"}` becomes
 * `{access audience:reviewer:"R" | otherwise:"P"}` (the catalog's own reviewer value, when it has one);
 * cms.inator's `{only X}`, `{otherwise}`, and `{end only}` lines become `{access X}`, `{access otherwise}`, and
 * `{access end}`. Returns { start, end, replace } or null (can't rewrite).
 */
function earlierSpelling(text, at, word, line, lineStart, cat) {
  if (word === 'anonymous') {
    const e = braceEnd(text, at);
    if (e < 0) return null;
    const opts = {};
    const body = text.slice(at + '{anonymous'.length, e - 1);
    const re = /\s*([a-z]+)\s*:\s*"((?:[^"\\]|\\.)*)"\s*(\||$)/y;
    let m, n = 0;
    while (re.lastIndex < body.length && (m = re.exec(body))) { opts[m[1]] = m[2].replace(/\\(["\\])/g, '$1'); n++; if (!m[3]) break; }
    if (re.lastIndex !== body.length && body.slice(re.lastIndex).trim()) return null;
    const pub = opts.public, rev = opts.review ?? opts.reviewer ?? opts.reviewers;
    if (pub == null || rev == null || n !== 2) return null;
    return { start: at, end: e, replace: writeNatural({ [reviewerSelector(cat)]: rev, otherwise: pub }) };
  }
  const t = line.trim();
  const only = new RegExp(`^\\{only[ \\t]+(${NAME_SRC}(?:[ \\t]*,[ \\t]*${NAME_SRC})*)\\}$`).exec(t);
  if (word === 'only' && only) return { start: lineStart, end: lineStart + line.length, replace: `{${TAG} ${only[1].split(',').map(x => x.trim()).join(', ')}}` };
  if (t === '{otherwise}') return { start: lineStart, end: lineStart + line.length, replace: `{${TAG} otherwise}` };
  if (t === '{end only}') return { start: lineStart, end: lineStart + line.length, replace: `{${TAG} end}` };
  return null;
}

/**
 * Every access passage in a text, outside code, and every problem of syntax: nothing about the host's conditions
 * (findAccess adds those). Merges' zones use this, so moving a page between apps never changes how it merges.
 * @returns {{ items: Array<object>, problems: Array<{ start, end, line, column, message, rewrite?, omit? }> }}
 *   An inline item: { kind: 'inline', start, end, raw, options }. A block: { kind: 'block', start, end, raw,
 *   cases: [{ terms, key (selector as written), options (after `|`, as written), line: {start, end}, part: {start, end},
 *   form: 'case'|'plain' }], otherwise: { line, part } | null, close: {start, end} | null }. A part is the lines between
 *   two markers, with the last one's line ending. A problem for an earlier spelling carries `rewrite`
 *   ({ start, end, replace }). `omit` ({ start, end }) is what a copy leaves out because of a problem outside any item.
 */
// ---------- Inline, block, or neither: one rule ----------
// Randal, 30 Dec 2026: markers inside one paragraph (no blank line between the first and the last), however its lines
// are broken, are an inline passage. Markers each on a line of their own are a block, which may span paragraphs.
// Anything else (an opener on a line of its own with its end inside a later paragraph, say) is a passage with a
// problem, `mixed`: never left unread, left out of every copy, with a fix. The parser, Tidy's chips, the Access
// dialog, the context menu, and the preview control's list all read passages from here, so they agree.

// The natural form's markers, in order, outside code, math, HTML comments, and other braces:
// [{ at, end, kind: 'select'|'otherwise'|'end', alone, nat, options, para, lineStart, lineEnd }]. `alone`: the marker
// is its line (a block line); `nat`: it reads as a marker inside a line too; `options`: it has options after `|`.
function naturalMarkers(text, { inCode, inShield, lines, starts, fenced, lineOf }) {
  const out = [];
  let depth = 0, para = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') { if (blankAt(text, i)) { depth = 0; para++; } continue; }
    if (c === '\\') { i++; continue; }
    if (c !== '{' && c !== '}') continue;
    if (inCode(i)) continue;
    if (c === '}') { if (depth) depth--; continue; }
    const li = lineOf(i), lineStart = starts[li];
    const whole = !fenced[li] && text.slice(lineStart, i).trim() === '' ? blockMarker(text, i, lineStart, lineStart + lines[li].length) : null;
    const alone = whole && whole.m, lineEnd = whole ? whole.end : lineStart + lines[li].length;
    const m = NATURAL.exec(text.slice(i, i + 400));
    if (!alone && !m) { depth++; continue; }
    const end = alone ? lineEnd : i + m[0].length;
    if (depth || inShield(i)) { i = end - 1; continue; }
    const inner = (alone ? alone[1] : m[1]).trim();
    const kind = !/^case\s*:/.test(inner) && (inner === 'otherwise' || inner === 'end') ? inner : 'select';
    out.push({ at: i, end, kind, alone: !!alone, nat: !!m, options: !!(alone && alone[2]), para, lineStart, lineEnd, li });
    i = end - 1;
  }
  return out;
}

// Each passage's form, by its first marker's offset: Map(at → { form: 'inline'|'block'|'mixed', markers }). A
// passage runs from an opener to the first {access end}. After an opener inside a line, an opener inside a line of a
// later paragraph starts a new passage (the first one is unclosed), and one on a line of its own continues it; after an opener on a line of its own, a complete inline
// passage in a later paragraph is one nested inside the block, a problem of its own (`nested`). A passage never
// closed isn't planned here: it is `unclosed`.
function planPassages(text, ctx) {
  const ms = naturalMarkers(text, ctx), plan = new Map();
  for (let i = 0; i < ms.length;) {
    const first = ms[i];
    if (first.kind !== 'select') { i++; continue; }
    const group = [first];
    let j = i + 1, closed = false;
    while (j < ms.length) {
      const m = ms[j], prev = group[group.length - 1];
      if (m.kind === 'select' && !first.alone && !m.alone && m.para !== prev.para) break;
      if (first.alone && m.kind === 'select' && !m.alone && m.para !== first.para) {
        let k = j;
        while (k + 1 < ms.length && ms[k].kind !== 'end' && !ms[k + 1].alone && ms[k + 1].para === m.para) k++;
        if (ms[k].kind === 'end' && !ms[k].alone && ms[k].para === m.para) { j = k + 1; continue; }
      }
      group.push(m); j++;
      if (m.kind === 'end') { closed = true; break; }
    }
    i = j;
    if (!closed) continue;
    const last = group[group.length - 1];
    const form = group.every(m => m.alone) ? 'block'
      : group.every(m => m.nat) && first.para === last.para ? 'inline' : 'mixed';
    plan.set(first.at, { form, markers: group });
  }
  return plan;
}

const BLOCKISH = /^[ \t]*(#{1,6}[ \t]|[-*+][ \t]|\d+[.)][ \t]|>|```|~~~|\|)/m;
const END_MARKER = new RegExp(`\\{${TAG}${GAP}+end${GAP}*\\}`);
// The fix for a passage never closed: { label, start, end, replace, was, form: 'close' }, putting {access end} where the
// paragraph ends: inside it (closeAt), or on a line of its own after the first paragraph under a marker (closeAfter).
const CLOSE_LABEL = 'End it after this paragraph';
function closeAt(text, start, end) {
  const was = text.slice(start, end), body = was.trimEnd();
  return { label: CLOSE_LABEL, start, end, was, replace: `${body}{${TAG} end}${was.slice(body.length)}`, form: 'close' };
}
function closeAfter(text, line) {
  const gap = /^\s*/.exec(text.slice(line.end))[0].length, from = line.end + gap;
  // Nothing under the marker (the text ends there, or only the comments' store follows): it ends here, with an empty
  // line between for its wording, where the cursor goes (`caret`).
  if (from >= text.length || /^\{comment threads\b/.test(text.slice(from, from + 40))) {
    const was = text.slice(line.start, line.end);
    return { label: 'End it here', start: line.start, end: line.end, was, replace: `${was}\n\n{${TAG} end}`, form: 'close', caret: was.length + 1,
      said: `Added {${TAG} end}. Type the wording between the two markers.` };
  }
  const end = paragraphEnd(text, from), was = text.slice(line.start, end);
  return { label: CLOSE_LABEL, start: line.start, end, was, replace: `${was.trimEnd()}\n{${TAG} end}`, form: 'close' };
}
// The fixes for a marker after {access otherwise} (`order`): a second {access otherwise} most likely meant {access end},
// unless the passage's end comes next (then it is one too many); an opener there most likely starts a new passage.
// `from` to `to` is the marker, or its whole line when it is on one of its own (`alone`).
function orderFixes(text, from, to, kind, alone) {
  const was = text.slice(from, to), end = `{${TAG} end}`;
  if (kind !== 'otherwise') return { fixes: [{ label: 'End the passage before it', start: from, end: to, was, replace: alone ? `${end}\n\n${was}` : end + was, form: 'order', said: `Added ${end} before it: it starts a passage of its own.` }] };
  const next = NEXT_MARKER.exec(text.slice(to)), lineTo = alone && text[to] === '\n' ? to + 1 : to;
  const change = { label: `Change it to ${end}`, start: from, end: to, was, replace: end, form: 'order', said: `Changed to ${end}.` };
  const out = { label: 'Take this marker out', start: from, end: lineTo, was: text.slice(from, lineTo), replace: '', form: 'order', said: 'Took the marker out. Its wording stays, as part of the otherwise wording.' };
  return { fixes: next && next[1] === 'end' ? [out] : [change, out] };
}
const NEXT_MARKER = new RegExp(`\\{${TAG}${GAP}+(${WITHIN}*?)${GAP}*\\}`);
const order = (text, from, to, message, kind, alone) => {
  const { fixes } = orderFixes(text, from, to, kind, alone);
  return located(text, from, to, message, { code: 'order', fix: fixes[0], fixes });
};
// A passage whose markers are neither all inside one paragraph nor each on a line of its own (planPassages): an item
// read as a block (so the Access dialog, the chips, and the copy treat it as one), `bad`, with its problem (`mixed`)
// and fixes: { label, start, end, replace, was }, the first putting each marker on a line of its own, the second
// (where it can be done) joining its paragraphs into one.
function mixedPassage(text, planned, cat, verify = true) {
  const ms = planned.markers, first = ms[0], last = ms[ms.length - 1];
  const start = first.alone ? first.lineStart : first.at, end = last.alone ? last.lineEnd : last.end;
  const range = m => (m.alone ? { start: m.lineStart, end: m.lineEnd } : { start: m.at, end: m.end });
  const markerText = m => text.slice(m.at, m.alone ? m.lineEnd : m.end).trim(), said = m => oneLine(markerText(m));
  const problems = [], cases = [];
  let otherwise = null, close = null;
  ms.forEach((m, k) => {
    const r = range(m), next = ms[k + 1];
    const part = next ? { start: m.alone ? Math.min(m.lineEnd + 1, range(next).start) : m.end, end: range(next).start } : null;
    if (m.kind === 'end') { close = r; return; }
    if (m.kind === 'otherwise') {
      if (!otherwise) otherwise = { line: r, options: [], optionsAt: -1, part };
      else problems.push(order(text, m.at, r.end, 'A second {access otherwise} in one passage.', 'otherwise', m.alone));
      return;
    }
    const raw = markerText(m);
    const inner = (m.alone ? BLOCK_LINE.exec(text.slice(m.lineStart, m.lineEnd))[1] : NATURAL.exec(raw)[1]).trim();
    const caseM = /^case\s*:\s*/.exec(inner), selSrc = caseM ? inner.slice(caseM[0].length) : inner;
    const selAt = m.at + raw.indexOf(selSrc, 1 + TAG.length);
    const p = parseSelector(selSrc);
    if (p.error) problems.push(located(text, selAt + p.at, r.end, p.error, { code: 'syntax' }));
    const alone = m.alone && BLOCK_LINE.exec(text.slice(m.lineStart, m.lineEnd));
    const options = alone && alone[2] ? splitOptions(alone[2].slice(1)) : [];
    cases.push({ terms: p.error ? null : p.terms, key: selSrc, keyAt: selAt, options, optionsAt: options.length ? m.lineStart + text.slice(m.lineStart, m.lineEnd).lastIndexOf(alone[2]) : -1, line: r, part, form: caseM ? 'case' : 'plain', broken: !!p.error });
  });
  // What is wrong, plainly: the first marker that doesn't match the opener (or the one in a later paragraph).
  const odd = ms.find(m => m.alone !== first.alone) || ms.find(m => m.para !== first.para) || last;
  const where = m => (m.alone ? 'on a line of its own' : 'inside a line');
  const later = odd.para !== first.para ? (first.alone === odd.alone ? ' in a later paragraph' : ', in a later paragraph') : '';
  const message = `${said(first)} is ${where(first)}, but ${said(odd)} is ${first.alone === odd.alone ? 'in a later paragraph' : `${where(odd)}${later}`}. `
    + 'A passage is inline (every marker inside one paragraph) or a block (every marker on a line of its own), so this one is left out of every copy until it is one or the other.';
  // The fixes: each marker on a line of its own, keeping every wording; joining the paragraphs into one.
  const fixes = [];
  {
    let a = start, b = end, pre = '', post = '';
    if (!first.alone) { while (a > 0 && /[ \t]/.test(text[a - 1])) a--; if (a > 0 && text[a - 1] !== '\n') pre = '\n'; }
    if (!last.alone) { while (b < text.length && /[ \t]/.test(text[b])) b++; if (b < text.length && text[b] !== '\n') post = '\n'; }
    const out = [];
    ms.forEach((m, k) => {
      out.push(markerText(m));
      const next = ms[k + 1];
      if (!next) return;
      const w = text.slice(m.alone ? Math.min(m.lineEnd + 1, range(next).start) : m.end, range(next).start).replace(/^[ \t]*\n?/, '').replace(/\n?[ \t]*$/, '');
      if (w.trim()) out.push(w);
    });
    const replace = pre + out.join('\n') + post;
    fixes.push({ label: 'Put each marker on a line of its own', start: a, end: b, replace, was: text.slice(a, b), form: 'block' });
  }
  const inner = text.slice(start, end);
  if (!ms.some(m => m.options) && !BLOCKISH.test(inner.slice(inner.indexOf('\n') + 1)) && /\n[ \t]*\n/.test(inner)) {
    const replace = inner.replace(/\n[ \t]*\n(?:[ \t]*\n)*/g, '\n');
    fixes.push({ label: 'Join it into one paragraph', start, end, replace, was: inner, form: 'inline' });
  }
  // An opener in a later paragraph may be the next passage's, taken in because this one was never closed: closing this
  // one is then offered too.
  const next = ms.findIndex((m, k) => k && m.kind === 'select' && m.para !== first.para);
  if (next > 0) {
    const prev = ms[next - 1], f = prev.alone ? closeAfter(text, { start, end: range(prev).end }) : closeAt(text, start, paragraphEnd(text, prev.end));
    if (f && f.end < range(ms[next]).start) fixes.splice(1, 0, f);
  }
  // A fix is offered only where what it writes reads back as one passage of that form.
  // (Read in the whole text: what follows the passage on its line decides whether a marker is on a line of its own;
  // that reading doesn't check the fixes of other passages again.)
  const ok = !verify ? fixes : fixes.filter(f => {
    // The paragraphs it touches are enough to read it in.
    const m = /\n[ \t]*\n(?![\s\S]*\n[ \t]*\n)/.exec(text.slice(0, f.start)), from = m ? m.index + m[0].length : 0;
    const to = paragraphEnd(text, f.end);
    const a = f.start - from, z = a + f.replace.length;
    const back = parseAccessLF(text.slice(from, f.start) + f.replace + text.slice(f.end, to), cat, false);
    const it = back.items.filter(x => x.start < z && x.end > a);
    if (f.form === 'close') return it.length > 0 && it[0].start === a && !it[0].mixed && !back.problems.some(p => p.start >= a && p.start < z);
    return it.length === 1 && !it[0].mixed && it[0].kind === (f.form === 'block' ? 'block' : 'inline')
      && !back.problems.some(p => p.start >= a && p.start < z && (p.code === 'mixed' || p.code === 'unclosed' || p.code === 'orphan'));
  });
  const problem = located(text, first.at, range(first).end, message, { code: 'mixed', fix: ok[0] || null, fixes: ok, omit: { start, end, block: true } });
  problems.unshift(problem);
  return { kind: 'block', mixed: problem, start, end, raw: text.slice(start, end), cases, otherwise, close, problems };
}

function parseAccessLF(text, cat = null, verify = true) {
  text = String(text ?? '');
  const items = [], problems = [];
  if (!hasAccess(text)) return { items, problems };
  const inCode = codeFinder(text);
  const lines = text.split('\n'), fenced = fenceMarks(lines), starts = [];
  let at = 0; for (const l of lines) { starts.push(at); at += l.length + 1; }
  const lineOf = pos => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= pos) lo = mid; else hi = mid - 1; } return lo; };
  const shielded = mathAndComments(text, inCode);
  const inShield = pos => shielded.some(([a, z]) => pos > a && pos < z);
  // Where a marker ends: its balanced closing brace; for one opened by a full-width brace, the first character that
  // folds to "}" in its paragraph; else the end of its paragraph.
  const markerEnd = i => {
    if (text[i] !== '{') {
      const z = paragraphEnd(text, i);
      for (let j = i + 1; j < z; j++) if (text[j].normalize('NFKC') === '}') return j + 1;
      return z;
    }
    const e = braceEnd(text, i); return e > 0 ? e : paragraphEnd(text, i);
  };
  // A line that reads as `{access end}` (or a closer written another way) once folded, its invisible characters and
  // case set aside: where a near miss stops.
  const endLike = from => {
    for (let li = lineOf(from) + 1; li < lines.length; li++) {
      const t = lines[li].normalize('NFKC').replace(INVISIBLES, '').toLowerCase();
      if (t === '{accessend}' || t === '{endonly}' || t === '{endaccess}' || /^\{\/access[^{}]*\}$/.test(t)) return starts[li] + lines[li].length;
    }
    return text.length;
  };
  // One rule for which form a passage is (Randal, 30 Dec 2026), decided before reading it, so every view agrees:
  // markers inside one paragraph, however its lines are broken, are an inline passage; markers each on a line of their
  // own are a block, which may span paragraphs; anything else is a passage with a problem (`mixed`), left out of every
  // copy, with a fix that puts each marker on a line of its own (and, where it can be, one that joins its paragraphs).
  const plan = planPassages(text, { inCode, inShield, lines, starts, fenced, lineOf });
  let block = null;
  const endPart = lineStart => {
    const last = block.otherwise || block.cases[block.cases.length - 1];
    last.part = { start: Math.min(last.line.end + 1, lineStart), end: lineStart };
  };
  // Natural inline passages (Randal, 30 Dec 2026): `{access audience:reviewer}reviewer text{access audience:bob}for
  // bob{access otherwise}for everyone else{access end}`, inside one paragraph. Each case is an option, as the quoted
  // form's are: its wording runs from its marker to the next one (`valueStart` to `valueEnd`), kept as written.
  let inl = null;
  const naturalAt = at => {
    const m = NATURAL.exec(text.slice(at, at + 400));
    if (!m) return null;
    const inner = m[1], caseM = /^case\s*:\s*/.exec(inner);
    const innerAt = at + m[0].indexOf(inner, 1 + TAG.length);
    if (!caseM && (inner === 'otherwise' || inner === 'end')) return { kind: inner, end: at + m[0].length };
    const selSrc = caseM ? inner.slice(caseM[0].length) : inner, selAt = innerAt + (caseM ? caseM[0].length : 0);
    return { kind: 'select', end: at + m[0].length, selSrc, selAt, form: caseM ? 'case' : 'plain' };
  };
  const naturalOption = (nat, at) => {
    const o = { key: nat.kind === 'otherwise' ? 'otherwise' : nat.selSrc, terms: null, otherwise: nat.kind === 'otherwise', natural: true,
      keyStart: at, selAt: nat.kind === 'select' ? nat.selAt : at, marker: { start: at, end: nat.end }, markerRaw: text.slice(at, nat.end),
      valueStart: nat.end, valueEnd: nat.end, value: '', raw: text.slice(at, nat.end), form: nat.form || 'plain' };
    if (nat.kind === 'select') {
      const p = parseSelector(nat.selSrc);
      const reserved = !p.error && p.terms.flatMap(t => [t.condition, ...t.values]).find(x => RESERVED.includes(x));
      if (p.error) problems.push(located(text, nat.selAt + p.at, nat.end, p.error, { code: 'syntax' }));
      else if (reserved) problems.push(located(text, at, nat.end, `“${reserved}” is part of the grammar, not a condition or a value: write {access case: …}, {access otherwise}, or {access end}.`, { code: 'reserved' }));
      else o.terms = p.terms;
    }
    return o;
  };
  const finishOption = at => {
    const last = inl.options[inl.options.length - 1];
    last.valueEnd = at; last.value = text.slice(last.valueStart, at); last.raw = text.slice(last.keyStart, at);
  };
  const openInline = (nat, at) => { inl = { kind: 'inline', natural: true, start: at, options: [naturalOption(nat, at)], close: null }; };
  const inlineMarker = (nat, at) => {
    finishOption(at);
    if (nat.kind === 'end') {
      inl.close = { start: at, end: nat.end }; inl.end = nat.end; inl.raw = text.slice(inl.start, nat.end);
      duplicates(inl); items.push(inl); inl = null; return;
    }
    if (inl.options.some(o => o.otherwise)) problems.push(order(text, at, nat.end, nat.kind === 'otherwise' ? 'A second {access otherwise} in one passage.' : `${oneLine(text.slice(at, nat.end))} after {access otherwise}: the otherwise part comes last.`, nat.kind, false));
    inl.options.push(naturalOption(nat, at));
  };
  // A passage that starts inside a paragraph ends there: one that runs on is left out to the paragraph's end.
  const unclosedInline = at => {
    finishOption(at);
    inl.end = at; inl.raw = text.slice(inl.start, at); inl.unclosed = true;
    items.push(inl);
    problems.push(located(text, inl.start, inl.options[0].marker.end, `${oneLine(inl.options[0].markerRaw)} starts inside a paragraph, so it must end there: add {access end} before the paragraph ends (or put each marker on a line of its own, for a block).`, { code: 'unclosed', fix: closeAt(text, inl.start, at) }));
    inl = null;
  };
  const duplicates = item => {
    const seen = new Set();
    for (const o of item.options) {
      if (!o.otherwise && !o.terms) continue;
      const k = o.otherwise ? 'otherwise' : selectorKey(o.terms);
      if (seen.has(k) && !(o.otherwise && o.natural)) problems.push(located(text, o.keyStart, o.natural ? o.marker.end : o.valueEnd, o.natural ? `${oneLine(o.markerRaw)} is given twice in one passage.` : `${o.key}: is given twice in one passage.`, { code: 'duplicate' }));
      seen.add(k);
    }
  };
  let depth = 0;
  const headRe = new RegExp(`^\\{(${TAG}|anonymous|only|otherwise\\}|end only\\})(?=[ \\t\\n|}]|$)`);
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') { if (blankAt(text, i)) { depth = 0; if (inl) unclosedInline(i); } continue; }
    if (c === '\\') { i++; continue; }
    // A brace written another way (full-width ｛, small ﹛) is never a marker, but one that folds to a marker is a
    // near miss, never text (it would show the words to every reader).
    const wide = c > '\x7f' && c.normalize('NFKC') === '{';
    if (c !== '{' && c !== '}' && !wide) continue;
    if (inCode(i)) continue;
    if (c === '}') { if (depth) depth--; continue; }
    const head = wide ? null : headRe.exec(text.slice(i, i + 16));
    const li = lineOf(i), line = lines[li], lineStart = starts[li], lineEnd = lineStart + line.length;
    const fold = head ? null : folded(text.slice(i, i + 48));
    const foldWord = fold && foldedMarker(fold);
    if (!head && foldWord === 'typo') {
      // A typo for a marker (`{access:otherwise}`): a near miss, with what it most likely means.
      const alone = !fenced[li] && text.slice(lineStart, i).trim() === '' && /\}[ \t]*$/.test(line.normalize('NFKC'));
      const rest = fold.replace(/^\{\s*access[:=.,;-]*\s*/, '').replace(/[|}][\s\S]*$/, '').replace(/[:\s]+$/, '').replace(/\s+/g, ' ').trim();
      const meant = `{${TAG} ${rest || '…'}}`;
      const opener = alone && rest !== 'otherwise' && rest !== 'end';
      const end = alone ? lineEnd : markerEnd(i);
      // An opener inside a line: the wording after it, to its {access end} in the paragraph, is left out with it.
      const stop = !alone && !inl && rest !== 'otherwise' && rest !== 'end' && END_MARKER.exec(text.slice(end, paragraphEnd(text, end)));
      problems.push(located(text, i, end, `This looks like an access marker with a typo. Did you mean ${meant}?`,
        { code: 'near-miss', meant, omit: { start: alone ? lineStart : i, end: opener ? endLike(i) : stop ? end + stop.index + stop[0].length : end, block: alone } }));
      i = (opener ? endLike(i) : end) - 1; continue;
    }
    if (!head && (foldWord === TAG || foldWord === 'closer')) {
      // A near miss: `{ access …}`, `{Access …}`, `｛access …｝`, an invisible character in the word, or a closer
      // written as `{/access}` or `{end access}`. Never read as text.
      const alone = !fenced[li] && text.slice(lineStart, i).trim() === '' && /\}[ \t]*$/.test(line.normalize('NFKC'));
      const word = fold.replace(INVISIBLES, '').replace(/^\{access/, '').replace(/[|}][\s\S]*$/, '');
      const opener = alone && foldWord === TAG && word !== 'otherwise' && word !== 'end';
      const end = alone ? lineEnd : markerEnd(i);
      problems.push(located(text, i, end, foldWord === 'closer'
        ? 'This looks like the end of an access passage, but draft.inator closes one with {access end} on a line of its own. Retype it as {access end}.'
        : `This looks like {access …} but isn’t written exactly so (a space, a capital, a full-width brace, or an invisible character in “{access”). Retype it as {access …}.`,
      { code: 'near-miss', omit: { start: alone ? lineStart : i, end: opener ? endLike(i) : end, block: alone } }));
      i = (opener ? endLike(i) : end) - 1; continue;
    }
    if (!head && !foldWord) { if (!wide) depth++; continue; }
    // An earlier spelling written in another case ({Only …}, {End only}) or with a full-width brace: read as one.
    const word = head ? head[1].replace(/\}$/, '') : foldWord;
    if (word !== TAG) {
      const rewrite = head ? earlierSpelling(text, i, word, line, lineStart, cat) : null;
      const said = { anonymous: '{anonymous public:"…" | review:"…"}', only: '{only …}', otherwise: '{otherwise}', 'end only': '{end only}' }[word];
      const now = word === 'anonymous' ? `{access ${reviewerSelector(cat)}:"…" | otherwise:"…"}` : word === 'only' ? '{access …}' : word === 'otherwise' ? '{access otherwise}' : '{access end}';
      // What a copy leaves out: the whole marker; for {only …}, everything to its {end only} (it may be restricted).
      const omit = word === 'only' ? { start: lineStart, end: endLike(i), block: true } : word === 'anonymous' ? { start: i, end: rewrite ? rewrite.end : markerEnd(i) } : { start: lineStart, end: lineEnd, block: true };
      problems.push(located(text, i, rewrite ? rewrite.end : head ? i + word.length + 1 : Math.min(markerEnd(i), lineEnd),
        `${said} is an earlier spelling${head ? '' : ' (written in another case, or with a brace written another way)'}: draft.inator reads ${now}.${rewrite ? ` Rewrite it as ${rewrite.replace}.` : ''}`, { code: 'earlier-spelling', spelling: true, rewrite, omit }));
      if (rewrite && rewrite.end > i + 1) i = rewrite.end - 1; else if (head) depth++; else i = Math.max(i, (word === 'anonymous' ? omit.end : Math.min(markerEnd(i), lineEnd)) - 1);
      continue;
    }
    if (depth || inShield(i)) {
      const end = markerEnd(i);
      problems.push(located(text, i, i + 1 + TAG.length, `An access passage can't go inside ${inShield(i) ? 'math or an HTML comment' : 'another marker'}. Put it around the whole thing instead.`, { code: 'inside-marker', omit: { start: i, end } }));
      depth++; continue;
    }
    const nat = naturalAt(i);
    const planned = !inl && !block ? plan.get(i) : null;
    if (planned?.form === 'mixed') {
      const it = mixedPassage(text, planned, cat, verify);
      problems.push(...it.problems); delete it.problems;
      items.push(it);
      i = it.end - 1; continue;
    }
    // An opener on a line of its own whose passage ends in its paragraph, with a marker inside a line: inline.
    if (planned?.form === 'inline' && nat) { openInline(nat, i); i = nat.end - 1; continue; }
    // Inside an open inline passage, every marker in its paragraph is its own: the next case, otherwise, or its end.
    if (inl) {
      if (nat) { inlineMarker(nat, i); i = nat.end - 1; continue; }
      const r = readInline(text, i), end = r.error ? markerEnd(i) : r.end;
      problems.push(located(text, i, end, r.error || 'Access passages can\'t be nested: this one is inside another that started earlier in the paragraph. Close that one with {access end} first.', { code: r.error ? 'syntax' : 'nested', omit: { start: i, end } }));
      i = end - 1; continue;
    }
    const alone = !fenced[li] && text.slice(lineStart, i).trim() === '';
    const whole = alone ? blockMarker(text, i, lineStart, lineEnd) : null;
    const m = whole && whole.m;
    // A line that is a block marker only once folded (`{access members｝`, a no-break space before `}`): a near miss
    // that, as an opener, is left out to its end, as `｛access …｝` is.
    const nearLine = alone && !m && BLOCK_LINE.exec(line.normalize('NFKC').replace(INVISIBLES_ONLY, ''));
    if (nearLine) {
      const w = nearLine[1].trim(), opener = w !== 'otherwise' && w !== 'end';
      problems.push(located(text, i, lineEnd, 'This looks like an {access …} line but isn’t written exactly so (a full-width brace, or an invisible character). Retype it as {access …}.',
        { code: 'near-miss', omit: { start: lineStart, end: opener ? endLike(i) : lineEnd, block: true } }));
      i = (opener ? endLike(i) : lineEnd) - 1; continue;
    }
    if (m) {
      const src = whole.src, markEnd = whole.end;
      const inner = m[1], options = splitOptions((m[2] || '').slice(1));
      const optionsAt = m[2] ? lineStart + src.lastIndexOf(m[2]) : -1;
      const lineR = { start: lineStart, end: markEnd };
      const innerAt = lineStart + src.indexOf(inner, src.indexOf('{' + TAG) + TAG.length + 1);
      const caseM = /^case\s*:\s*/.exec(inner);
      if (!caseM && inner === 'otherwise') {
        if (!block) problems.push(located(text, i, markEnd, '{access otherwise} with no {access …} line before it.', { code: 'orphan', omit: { start: lineStart, end: markEnd, block: true } }));
        else if (block.otherwise) problems.push(order(text, i, markEnd, 'A second {access otherwise} in one passage.', 'otherwise', true));
        else { endPart(lineStart); block.otherwise = { line: lineR, options, optionsAt }; }
      } else if (!caseM && inner === 'end') {
        if (!block) {
          // A stray end may close a passage that ended early (a second opener now starts the next case, so a block
          // written inside another closes the outer one): the block before it is left out with it, to be safe.
          const last = items[items.length - 1];
          const prev = last && last.kind === 'inline' && paragraphEnd(text, last.start) >= i ? last : [...items].reverse().find(x => x.kind === 'block');
          problems.push(located(text, i, markEnd, '{access end} with no {access …} line before it.' + (prev ? ' The passage before it is left out too, in case this end was meant for it.' : ''), { code: 'orphan', omit: { start: prev ? prev.start : lineStart, end: markEnd, block: true } }));
        }
        else {
          endPart(lineStart);
          block.close = lineR; block.closeOptions = options; block.closeOptionsAt = optionsAt; block.end = markEnd; block.raw = text.slice(block.start, block.end);
          items.push(block); block = null;
        }
      } else {
        const selSrc = caseM ? inner.slice(caseM[0].length) : inner, selAt = innerAt + (caseM ? caseM[0].length : 0);
        const p = parseSelector(selSrc);
        const reserved = !p.error && p.terms.flatMap(t => [t.condition, ...t.values]).find(x => RESERVED.includes(x));
        const kase = { terms: p.error ? null : p.terms, key: selSrc, keyAt: selAt, options, optionsAt, line: lineR, form: caseM ? 'case' : 'plain', broken: !!p.error };
        if (p.error) problems.push(located(text, selAt + p.at, markEnd, p.error, { code: 'syntax' }));
        else if (reserved) problems.push(located(text, i, markEnd, `“${reserved}” is part of the grammar, not a condition or a value: write {access case: …}, {access otherwise}, or {access end}.`, { code: 'reserved' }));
        // Inside an open block, a new {access …} line starts its next case (with or without `case:`).
        if (block && !block.otherwise) { endPart(lineStart); block.cases.push(kase); }
        else if (block) problems.push(order(text, i, markEnd, `${oneLine(text.slice(i, markEnd))} after {access otherwise}: the otherwise part comes last.`, 'select', true));
        else block = { kind: 'block', start: lineStart, cases: [kase], otherwise: null, close: null };
      }
      i = markEnd - 1; continue;
    }
    if (nat && block) {
      problems.push(located(text, i, nat.end, nat.kind === 'select'
        ? 'Access passages can\'t be nested: this one is inside an {access …} block. Inside a block, each marker goes on a line of its own.'
        : `Inside a block, {access ${nat.kind}} goes on a line of its own.`, { code: nat.kind === 'select' ? 'nested' : 'syntax', omit: { start: i, end: nat.end } }));
      i = nat.end - 1; continue;
    }
    if (nat) {
      if (nat.kind === 'select') openInline(nat, i);
      else {
        // An orphan: for an end, the inline passage before it in the paragraph is left out with it, to be safe.
        const prev = items[items.length - 1];
        const back = nat.kind === 'end' && prev && prev.kind === 'inline' && paragraphEnd(text, prev.start) >= i ? prev.start : i;
        problems.push(located(text, i, nat.end, `{access ${nat.kind}} with no {access …} before it in this paragraph.`, { code: 'orphan', omit: { start: back, end: nat.end } }));
      }
      i = nat.end - 1; continue;
    }
    const r = readInline(text, i);
    if (r.error) {
      const bw = new RegExp(`^\\{${TAG}[ \\t]+(?:case[ \\t]*:|otherwise\\}|end\\})`).exec(text.slice(i, i + 30));
      // A marker that can't be read but has no quoted wording opens a natural passage: its wording is left out with it, to
      // its {access end} in the paragraph, never shown to every reader.
      let end = markerEnd(i);
      if (!bw && !text.slice(i, end).includes('"')) {
        const stop = END_MARKER.exec(text.slice(end, paragraphEnd(text, end)));
        if (stop) end += stop.index + stop[0].length;
      }
      problems.push(bw ? located(text, i, Math.min(end, lineEnd), `${bw[0].replace(/[ \t]*:$/, ':')}… must be on a line of its own.`, { code: 'syntax', omit: { start: i, end } })
        : located(text, r.errorAt, Math.max(r.end, r.errorAt + 1), r.error, { code: /nested/.test(r.error) ? 'nested' : 'syntax', omit: { start: i, end } }));
      i = end - 1; continue;
    }
    const item = { kind: 'inline', start: i, end: r.end, raw: text.slice(i, r.end), options: r.options };
    duplicates(item);
    if (block) problems.push(located(text, i, r.end, 'Access passages can\'t be nested: this one is inside an {access …} block.', { code: 'nested' }));
    else items.push(item);
    i = r.end - 1;
  }
  if (inl) unclosedInline(text.length);
  if (block) {
    const l = block.cases[0].line;
    block.end = text.length; block.raw = text.slice(block.start); block.unclosed = true;
    const last = block.otherwise || block.cases[block.cases.length - 1];
    last.part = { start: Math.min(last.line.end + 1, text.length), end: text.length };
    items.push(block);
    // A broken opener has its own problem already: the copy leaves out everything after it either way.
    if (!block.cases[0].broken) problems.push(located(text, l.start, l.end, `${oneLine(text.slice(l.start, l.end))} is never closed, so everything after it is left out: add {access end} on a line of its own where the passage ends.`, { code: 'unclosed', fix: closeAfter(text, last.line) }));
  }
  const seenAt = new Set();
  return { items, problems: problems.sort((a, b) => a.start - b.start).filter(p => !seenAt.has(p.start) && seenAt.add(p.start)) };
}

// ---------- Line endings ----------
// CR and CRLF line endings are read as LF (so `{access end}\r\n` closes a passage, and a lone CR can't hide a marker
// line inside another), and every offset, `raw`, and value given back is in the text as written: its own bytes.

// The text with LF line endings, and the way back: toOrig(p) maps an offset in it to one in the text as written, and
// restore(s, at) puts back the endings of the line breaks that follow `at` into a string read from there.
function lineEnds(text) {
  if (!text.includes('\r')) return null;
  let norm = '';
  const drops = [], ends = new Map();
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c !== '\r') { norm += c; continue; }
    if (text[i + 1] === '\n') { drops.push(norm.length); ends.set(norm.length, '\r\n'); i++; } else ends.set(norm.length, '\r');
    norm += '\n';
  }
  const toOrig = p => {
    if (!(p >= 0)) return p;
    let lo = 0, hi = drops.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (drops[mid] < p) lo = mid + 1; else hi = mid; }
    return p + lo;
  };
  const restore = (str, at) => {
    if (!str.includes('\n')) return str;
    let k = at;
    return str.replace(/\n/g, () => { k = norm.indexOf('\n', k); if (k < 0) return '\n'; const e = ends.get(k) || '\n'; k++; return e; });
  };
  return { norm, toOrig, restore, slice: (a, b) => text.slice(toOrig(a), toOrig(b)) };
}
const OFFSET_KEYS = new Set(['start', 'end', 'keyAt', 'keyStart', 'selAt', 'valueStart', 'valueEnd', 'optionsAt', 'closeOptionsAt']);
// Every offset in a result read from the LF text, mapped back to the text as written (in place, each object once).
function toWritten(x, L, text, seen = new Set()) {
  if (!x || typeof x !== 'object' || seen.has(x)) return;
  seen.add(x);
  if (Array.isArray(x)) { for (const y of x) toWritten(y, L, text, seen); return; }
  if (typeof x.value === 'string' && Number.isInteger(x.valueStart)) x.value = L.restore(x.value, x.valueStart);
  for (const [k, v] of Object.entries(x)) {
    if (k === 'terms' || k === 'bound' || k === 'catalog') continue;   // a selector's own offsets, and the host's
    if (OFFSET_KEYS.has(k) && typeof v === 'number') x[k] = L.toOrig(v);
    else if (v && typeof v === 'object') toWritten(v, L, text, seen);
  }
  if (typeof x.raw === 'string') {
    if (x.kind && Number.isInteger(x.start)) x.raw = text.slice(x.start, x.end);
    else if (Number.isInteger(x.keyStart)) x.raw = text.slice(x.keyStart, x.valueEnd + (x.natural ? 0 : 1));
  }
  if (typeof x.markerRaw === 'string' && x.marker) x.markerRaw = text.slice(x.marker.start, x.marker.end);
}

/**
 * Every access passage in a text, outside code, and every problem of syntax: nothing about the host's conditions
 * (findAccess adds those). Merges' zones use this, so moving a page between apps never changes how it merges.
 * CR and CRLF line endings are read as LF; offsets are in the text as written. See parseAccessLF for the shapes.
 */
export function parseAccess(text, cat = null) {
  text = String(text ?? '');
  const L = lineEnds(text);
  if (!L) return parseAccessLF(text, cat);
  const r = parseAccessLF(L.norm, cat);
  toWritten(r, L, text);
  return r;
}

/**
 * Every access passage in a text and every problem, syntax and the host's conditions both (findAccessLF). CR and
 * CRLF line endings are read as LF; offsets are in the text as written.
 * @param {string} text
 * @param {object} [host]  The host's declaration (accessCatalog).
 * @returns {{ items, problems, catalog }}
 */
export function findAccess(text, host) {
  text = String(text ?? '');
  const L = lineEnds(text);
  if (!L) return findAccessLF(text, host);
  const r = findAccessLF(L.norm, host);
  toWritten({ items: r.items, problems: r.problems }, L, text);
  return r;
}

// Bind each selector's terms to the catalog: bare terms to the default condition; problems for what it lacks.
function bindTerms(terms, cat, say) {
  const out = [], seen = new Set();
  for (const t of terms) {
    let cond = t.condition;
    if (!t.qualified) {
      const clash = t.values.find(v => cat.conditions.has(v));
      if (clash) { say(`“${clash}” is a condition’s id, so {access ${clash}} can’t be read as one of its values: write it qualified, such as ${cat.defaultCondition || clash}:…`, t, 'bare-clash'); return null; }
      if (!cat.defaultCondition) {
        const homes = [...cat.conditions.values()].filter(c => t.values.every(v => c.values.has(v))).map(c => c.id);
        say(`${t.values.join(', ')} names ${t.values.length === 1 ? 'a value' : 'values'} without a condition, and this app has no default condition: write ${homes.length === 1 ? `${homes[0]}:${t.values.join(',')}` : `the condition first, such as audience:${t.values.join(',')}`}.`, t, 'bare-without-default');
        return null;
      }
      cond = cat.defaultCondition;
    }
    const c = cat.conditions.get(cond);
    if (!c) { say(cat.declared ? `“${cond}” isn’t a condition this app declares (it has ${[...cat.conditions.keys()].join(', ')}).` : `This app declares no access conditions, so “${cond}” can’t be read.`, t, 'unknown-condition'); return null; }
    const unknown = t.values.filter(v => !c.values.has(v));
    if (unknown.length) {
      // With document values allowed (`documentValues`), one click adds them to this document's front matter.
      const what = c.label.toLowerCase(), an = /^[aeiou]/.test(what) ? 'an' : 'a';
      const fix = cat.documentValues && unknown.every(v => NAME_ONLY.test(v)) ? { label: `Add ${unknown.join(' and ')} as ${unknown.length === 1 ? `${an} ${what}` : `${what} values`} in this document`, addValues: unknown.map(value => ({ condition: cond, value })) } : null;
      say(`${unknown.map(v => `“${v}”`).join(', ')} ${unknown.length === 1 ? 'isn’t a value' : 'aren’t values'} of ${cond} (it has ${[...c.values.keys()].join(', ')}).${fix ? ' This app lets a document add its own values: add it to this document, or choose one it has.' : ''}`, t, 'unknown-value', fix ? { fix } : {});
      return null;
    }
    if (seen.has(cond)) { say(`${cond} is named twice in one selector: list its values together, such as ${cond}:a,b.`, t, 'duplicate'); return null; }
    seen.add(cond);
    out.push({ condition: cond, values: t.values, bare: !t.qualified });
  }
  return out;
}

/**
 * Every access passage in a text and every problem, syntax and the host's conditions both. Each case and option
 * gets `bound`: its terms tied to the host's conditions ({ condition, values, bare }), or null when it has a problem.
 * An item with any problem is `bad: true`, and every copy leaves it out whole.
 * @param {string} text
 * @param {object} [host]  The host's declaration (accessCatalog).
 * @returns {{ items, problems, catalog }}
 */
function findAccessLF(text, host) {
  const cat = accessCatalog(host);
  const { items, problems } = parseAccessLF(text, cat);
  const forms = cat.forms;
  const add = (it, start, end, message, extra) => { problems.push(located(text, start, end, message, extra)); it.bad = true; };
  for (const it of items) {
    const units = it.kind === 'inline' ? it.options.filter(o => !o.otherwise).map(o => ({ terms: o.terms, at: o.selAt ?? o.keyStart, holder: o }))
      : it.cases.map(c => ({ terms: c.terms, at: c.keyAt, holder: c }));
    for (const u of units) {
      if (!u.terms) { u.holder.bound = null; continue; }
      u.holder.bound = bindTerms(u.terms, cat, (msg, t, code, more) => add(it, u.at + t.start, u.at + t.end, msg, { code, condition: t.condition, values: t.values, ...more }));
    }
    // Options after `|` on a block's lines: none are read yet, so each is unknown. Kept as written, and reported: a
    // host that reads one (a later version) might show the passage differently, so it is left out until then.
    if (it.kind === 'block') {
      for (const o of [...it.cases, it.otherwise, it.close && { options: it.closeOptions, optionsAt: it.closeOptionsAt, line: it.close }].filter(Boolean)) {
        if (!o.options?.length) continue;
        add(it, o.optionsAt + 1 + /^[ \t]*/.exec(text.slice(o.optionsAt + 1))[0].length, o.line.end, `${o.options.map(x => `“${x}”`).join(', ')} ${o.options.length === 1 ? 'is an option' : 'are options'} draft.inator doesn’t read on an access line (it reads none yet), so the passage is left out of every copy. Take ${o.options.length === 1 ? 'it' : 'them'} off, or wait for a version that reads ${o.options.length === 1 ? 'it' : 'them'}; ${o.options.length === 1 ? 'it is' : 'they are'} kept as written.`, { code: 'unknown-option', options: o.options });
      }
    }
    if (forms) {
      const used = new Set([it.kind === 'inline' ? 'inline' : it.cases.length > 1 || it.cases.some(c => c.form === 'case') ? 'case' : 'block']);
      for (const u of units) for (const t of u.terms || []) used.add(t.qualified ? 'qualified' : 'bare');
      const off = [...used].filter(f => !forms.has(f));
      if (off.length) add(it, it.start, it.kind === 'inline' ? it.end : it.cases[0].line.end, `This app doesn’t accept the ${off.join(' and ')} form${off.length === 1 ? '' : 's'} of {access …} (it accepts ${[...forms].join(', ') || 'none'}). Rewrite it in one it accepts.`, { code: 'form', form: off });
    }
  }
  // Problems of syntax inside a passage make it bad too.
  for (const p of problems) {
    if (p.item) continue;
    const it = items.find(x => p.start >= x.start && p.start < x.end);
    if (it) it.bad = true;
  }
  const seenAt = new Set();
  return { items, problems: problems.sort((a, b) => a.start - b.start).filter(p => !seenAt.has(`${p.start}:${p.message}`) && seenAt.add(`${p.start}:${p.message}`)), catalog: cat };
}

// ---------- The reader ----------

/**
 * A reader context made safe to read: `{ audience: ['reviewer'], medium: 'print' }` (a value or a list per condition).
 * A condition left out takes its declared default, if it has one. Problems: a condition or value the host doesn't
 * declare.
 * @returns {{ values: Map<string, Set<string>>, problems: Array, missing: Set<string> }}
 */
export function readerContext(context, host) {
  const cat = accessCatalog(host), values = new Map(), problems = [];
  const given = context && typeof context === 'object' && !Array.isArray(context) ? context : {};
  for (const [k, v] of Object.entries(given)) {
    const c = cat.conditions.get(k);
    if (!c) { problems.push(unplaced('context', `The reader context names “${k}”, which isn’t a condition this app declares.`)); continue; }
    const vals = asList(v), bad = vals.filter(x => !c.values.has(x));
    if (bad.length) { problems.push(unplaced('context', `The reader context gives ${k} ${bad.map(x => `“${x}”`).join(', ')}, which ${bad.length === 1 ? 'isn’t one of its values' : 'aren’t among its values'}.`)); continue; }
    values.set(k, new Set(vals));
  }
  const missing = new Set();
  for (const c of cat.conditions.values()) if (!values.has(c.id) && !given[c.id]) { if (c.default) values.set(c.id, new Set(c.default)); else missing.add(c.id); }
  return { values, problems, missing };
}

/** Does a bound selector match the reader? true, false, or { missing: condition }. */
export function selectorMatches(bound, ctx) {
  for (const t of bound) {
    const have = ctx.values.get(t.condition);
    if (!have) return { missing: t.condition };
    if (!t.values.some(v => have.has(v))) return false;
  }
  return true;
}

/** What concealment a reader's copy needs: every `conceal` of every value the reader has (restrictive). A Set. */
export function concealFor(context, host) {
  const cat = accessCatalog(host), ctx = context?.values instanceof Map ? context : readerContext(context, cat), out = new Set();
  for (const [cond, vals] of ctx.values) for (const v of vals) for (const k of cat.conditions.get(cond)?.values.get(v)?.conceal || []) if (CONCEAL_KINDS.includes(k) || /^field:[A-Za-z_][\w-]*$/.test(k)) out.add(k);
  return out;
}

/**
 * Which part of a passage a reader gets: { kind: 'case'|'option'|'otherwise'|'none'|'omitted', index, part|option,
 * why } — `why` a sentence saying which case matched and why (explainMatch).
 */
export function accessChoice(item, ctx, cat) {
  const label = (c, v) => cat?.conditions?.get(c)?.values?.get(v)?.label || v;
  const reasons = bound => bound.map(t => `${cat?.conditions?.get(t.condition)?.label?.toLowerCase() || t.condition} is ${[...ctx.values.get(t.condition)].filter(v => t.values.includes(v)).map(v => label(t.condition, v)).join(' and ')}`);
  if (item.bad) return { kind: 'omitted', because: 'the passage has a problem', why: 'Left out for every reader: the passage has a problem to fix first.' };
  const units = item.kind === 'inline' ? item.options.filter(o => !o.otherwise) : item.cases;
  for (const [n, u] of units.entries()) {
    const m = selectorMatches(u.bound, ctx);
    if (m && m.missing) return { kind: 'omitted', because: `the reader context has no ${m.missing}`, why: `Left out: the reader context has no ${m.missing}, and it has no default.`, missing: m.missing };
    if (m === true) return item.kind === 'inline'
      ? { kind: 'option', index: n, option: u, because: reasons(u.bound).join(' and '), why: `Reads the ${n ? `${ordinal(n)} wording, the first that matches` : 'first wording'}: ${reasons(u.bound).join(' and ')}.` }
      : { kind: 'case', index: n, part: u.part, because: reasons(u.bound).join(' and '), why: `${units.length > 1 ? (n ? `Case ${n + 1} matched, the first that does` : 'Case 1 matched') : 'Shown'}: ${reasons(u.bound).join(' and ')}.` };
  }
  const other = item.kind === 'inline' ? item.options.find(o => o.otherwise) : item.otherwise;
  // `because`: the reason in a few words, for the preview control's list ("audience is Reviewer").
  if (other) return item.kind === 'inline' ? { kind: 'otherwise', option: other, because: 'no wording matched (otherwise)', why: 'No wording matched, so the otherwise wording is read.' } : { kind: 'otherwise', part: other.part, because: 'no case matched (otherwise)', why: `No case matched, so the otherwise part is shown.` };
  return { kind: 'none', because: `no ${item.kind === 'inline' ? 'wording' : 'case'} matched and there is no otherwise`, why: `No ${item.kind === 'inline' ? 'wording' : 'case'} matched and there is no otherwise part, so nothing is shown.` };
}
const ordinal = n => ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'][n] || `${n + 1}th`;

/** One sentence: which case of a passage a reader gets, and why. */
export const explainMatch = (item, context, host) => {
  const cat = accessCatalog(host);
  return accessChoice(item, context?.values instanceof Map ? context : readerContext(context, cat), cat).why;
};

// ---------- Copies ----------

/**
 * The text for a reader, and the problems found. Text with no passages comes back as it was, byte for byte. A
 * block's marker lines go, each with its line ending; a block that shows nothing goes with one of the blank lines
 * around it, so paragraphs stay one blank line apart. An inline passage that reads nothing takes a space before it
 * with it when a space or punctuation follows. A passage with a problem is left out whole, for every reader.
 * @param {string} text
 * @param {object} context  The reader's values per condition ({ audience: ['reviewer'] }).
 * @param {object} host  The host's declaration (accessCatalog).
 * @returns {{ text, problems, matches: Array<{ item, choice }>, segments: Array<{ from, to, at }>, conceal: Set }}
 *   `segments` maps the copy back to the source: copy [from, to) came from source offset `at` (for "Go to it").
 */
function resolveAccessLF(text, context, host) {
  const cat = accessCatalog(host);
  const ctx = readerContext(context, cat);
  const conceal = concealFor(ctx, cat);
  const found = findAccessLF(text, cat);
  const problems = [...cat.problems, ...ctx.problems, ...found.problems];
  if (!found.items.length && !found.problems.some(p => p.omit)) return { text, problems: found.items.length || found.problems.length ? problems : [...cat.problems, ...(hasAccess(text) ? ctx.problems : [])], matches: [], segments: [{ from: 0, to: text.length, at: 0 }], conceal };
  // A reader context that can't be read leaves every passage out.
  const blind = ctx.problems.length > 0 || cat.problems.length > 0;
  const ranges = [], matches = [];
  for (const it of found.items) {
    let choice;
    if (blind) choice = { kind: 'omitted', because: 'the reader context or the app’s conditions have a problem', why: 'Left out: the reader context or the app’s conditions have a problem.' };
    else {
      choice = accessChoice(it, ctx, cat);
      if (choice.missing) {
        const at = it.kind === 'inline' ? it.start : it.cases[0].line.start;
        problems.push(located(text, at, it.kind === 'inline' ? it.end : it.cases[0].line.end, `The reader context has no ${choice.missing}, and ${choice.missing} has no default: say which ${choice.missing} the copy is for.`, { code: 'missing-context', missing: choice.missing }));
      }
    }
    matches.push({ item: it, choice });
    // A passage with a problem of form (`mixed`) that starts or ends inside a line is left out as words are.
    const lines = it.kind === 'block' && (!it.mixed || ((it.start === 0 || text[it.start - 1] === '\n') && (it.end >= text.length || text[it.end] === '\n')));
    ranges.push({ start: it.start, end: it.end, block: lines, item: it, choice });
  }
  for (const p of found.problems) if (p.omit && !found.items.some(it => p.omit.start >= it.start && p.omit.end <= it.end)) ranges.push({ start: p.omit.start, end: p.omit.end, block: !!p.omit.block, choice: { kind: 'omitted' } });
  ranges.sort((a, b) => a.start - b.start || b.end - a.end);
  // Overlaps become one range left out whole.
  const merged = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r.start < last.end) { last.end = Math.max(last.end, r.end); last.block = last.block || r.block; last.choice = { kind: 'omitted' }; last.item = null; continue; }
    merged.push({ ...r });
  }
  let out = '', at = 0;
  const segments = [];
  const put = (s, srcAt) => { if (s) { segments.push({ from: out.length, to: out.length + s.length, at: srcAt }); out += s; } };
  for (const r of merged) {
    let before = text.slice(at, r.start), piece = '', pieceAt = r.start, next = r.end;
    if (!r.block) {
      const ch = r.choice;
      if (ch.option) { piece = ch.option.value; pieceAt = ch.option.valueStart; }
      // A marker on a line of its own inside the paragraph takes its line break with it, so the copy never gains a
      // blank line (a new paragraph) where the passage was one paragraph.
      if (/\n$/.test(out + before) || r.start === 0) { if (piece.startsWith('\n')) { piece = piece.slice(1); pieceAt++; } }
      if (piece.endsWith('\n') && text[next] === '\n') piece = piece.slice(0, -1);
      if (!piece && /\n$/.test(out + before) && text[next] === '\n') next++;
      if (!piece && / $/.test(before) && (text[next] === ' ' || text[next] === '\n' || next >= text.length || /^[.,;:!?)]/.test(text.slice(next)))) before = before.slice(0, -1);
      else if (!piece && text[next] === ' ' && /(^|\n)$/.test(out + before)) next++;
    } else {
      const p = r.choice.part;
      if (p) { piece = text.slice(p.start, p.end); pieceAt = p.start; }
      if (text[next] === '\n') next++;
      if (!piece.trim()) {
        piece = '';
        const blankAfter = /^[ \t]*\n/.exec(text.slice(next));
        const prev = out + before;
        if (blankAfter && (prev.trim() === '' || /\n[ \t]*\n$/.test(prev))) next += blankAfter[0].length;
        else if (next >= text.length && /\n[ \t]*\n$/.test(before)) before = before.replace(/[ \t]*\n$/, '');
      }
    }
    put(before, at);
    put(piece, pieceAt);
    at = next;
  }
  put(text.slice(at), at);
  const seen = new Set();
  return { text: out, problems: problems.filter(p => { const k = `${p.where || ''}${p.start}:${p.message}`; return !seen.has(k) && seen.add(k); }), matches, segments, conceal };
}
/**
 * The text for a reader, and the problems found (resolveAccessLF). CR and CRLF line endings are read as LF; the copy
 * keeps the text's own line endings, and every offset is in the text as written.
 * @returns {{ text, problems, matches, segments, conceal }}
 */
export function resolveAccess(text, context, host) {
  text = String(text ?? '');
  const L = lineEnds(text);
  if (!L) return resolveAccessLF(text, context, host);
  const r = resolveAccessLF(L.norm, context, host);
  let out = '';
  const segments = [];
  for (const g of r.segments) {
    const piece = r.text.slice(g.from, g.to), n = g.to - g.from;
    const back = L.norm.slice(g.at, g.at + n) === piece ? L.slice(g.at, g.at + n) : L.restore(piece, g.at);
    segments.push({ from: out.length, to: out.length + back.length, at: L.toOrig(g.at) });
    out += back;
  }
  toWritten({ problems: r.problems, matches: r.matches }, L, text);
  return { ...r, text: out, segments };
}

/** A position in a copy, as a position in the source (resolveAccess's `segments`), or -1. With `end`, a position
 * between two segments belongs to the one before it (the end of a stretch). */
export function sourceOffset(segments, pos, end = false) {
  const s = (end && segments.find(x => pos === x.to && x.to > x.from)) || segments.find(x => pos >= x.from && pos < x.to) || segments.find(x => pos === x.to);
  return s ? s.at + (pos - s.from) : -1;
}

/**
 * The text for a reader. Throws AccessError, listing each problem with its line and column, rather than give a copy
 * that might hold the wrong words.
 */
export function accessText(text, context, host) {
  const r = resolveAccess(text, context, host);
  if (r.problems.length) throw new AccessError(r.problems);
  return r.text;
}

/**
 * A copy of a whole page for a reader, as a file to send: the front matter left out, every comment taken out
 * (comments are never published, and name their authors), then the passages chosen (resolveAccess).
 * `{ text, problems, conceal }`; a copy with problems must not be sent (accessCopyText throws).
 */
export function accessCopy(text, context, host) {
  text = String(text ?? '');
  const { frontMatter, body } = splitFrontMatter(text);
  host = withDocumentValues(host, frontMatter);
  const copy = resolveAccess(hasComments(body) ? stripComments(body) : body, context, host);
  if (!copy.problems.some(p => p.line) || !frontMatter && !hasComments(body)) return { text: copy.text, problems: copy.problems, conceal: copy.conceal };
  // Problems located in the page as given (its lines and columns): read again with the front matter and the
  // comments blanked to spaces, so every offset stays where it was.
  const blank = frontMatter.replace(/[^\n]/g, ' ') + (hasComments(body) ? blankComments(body) : body);
  return { text: copy.text, problems: resolveAccess(blank, context, host).problems, conceal: copy.conceal };
}
/** accessCopy's text, or an AccessError (each problem located) rather than a copy that may hold the wrong words. */
export function accessCopyText(text, context, host) {
  const r = accessCopy(text, context, host);
  if (r.problems.length) throw new AccessError(r.problems);
  return r.text;
}

/**
 * Zones for merges (merge.js's `zones` option, docs/merging.md 3a), from the syntax alone (no host's conditions, so
 * moving a page between apps never changes how it merges): marker lines and an inline passage's syntax are markers;
 * a block case's part is zone "access:<selector>" and its otherwise part "otherwise:<every case's selector>"; an
 * inline wording is zone "access:<selector>" (or "otherwise:…"); problems are problems.
 */
export function accessZones(text) {
  const found = parseAccess(text), out = [];
  for (const it of found.items) {
    if (it.kind === 'block') {
      const all = it.cases.map(c => c.key).join(' | ');
      for (const c of it.cases) {
        out.push({ ...c.line, marker: true });
        if (c.part && c.part.end > c.part.start) out.push({ ...c.part, zone: 'access:' + c.key });
      }
      if (it.otherwise) {
        out.push({ ...it.otherwise.line, marker: true });
        if (it.otherwise.part.end > it.otherwise.part.start) out.push({ ...it.otherwise.part, zone: 'otherwise:' + all });
      }
      if (it.close) out.push({ ...it.close, marker: true });
    } else {
      const named = it.options.filter(o => !o.otherwise).map(o => o.key).join(' | ');
      let at = it.start;
      for (const o of it.options) {
        if (o.valueStart > at) out.push({ start: at, end: o.valueStart, marker: true });
        if (o.valueEnd > o.valueStart) out.push({ start: o.valueStart, end: o.valueEnd, zone: o.otherwise ? 'otherwise:' + named : 'access:' + o.key });
        at = o.valueEnd;
      }
      out.push({ start: at, end: it.end, marker: true });
    }
  }
  for (const p of found.problems) out.push({ start: p.start, end: p.end, problem: p.message });
  return out.sort((a, b) => a.start - b.start);
}

// ---------- Writing ----------

/** A value as a passage writes it: quoted; `"` and a backslash before `"`, `\`, or the end escaped; whole markers kept
 * as written; a brace that isn't part of one escaped (\{, \}). Reading it back gives the same value. */
export function quoteValue(v) {
  const s = String(v ?? '');
  let out = '"';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') {
      const d = s[i + 1];
      if (d === undefined || d === '"' || d === '\\') out += '\\\\';
      else { out += c + d; i++; }
      continue;
    }
    if (c === '{') { const e = braceEnd(s, i); if (e > 0) { out += s.slice(i, e); i = e - 1; } else out += '\\{'; continue; }
    if (c === '}') { out += '\\}'; continue; }
    out += c === '"' ? '\\"' : c;
  }
  return out + '"';
}

/**
 * Write an inline passage. `values` maps a selector as written (`audience:reviewer`, or `otherwise`) → wording, in the
 * order to write them. With `was` (the passage as found), its options stay where they were and as written while
 * their values don't change; options not in `values` are kept; a changed value is written quoted in place; null
 * takes one out; a new one goes at the end (before `otherwise`).
 */
export function writeInline(values, was = null) {
  if (was?.natural) return writeNatural(values, was);
  const out = [], done = new Set();
  for (const o of was?.options || []) {
    if (o.key in values) {
      done.add(o.key);
      if (values[o.key] == null) continue;
      out.push(values[o.key] === o.value ? o.raw : `${o.key}:${quoteValue(values[o.key])}`);
    } else out.push(o.raw);
  }
  const fresh = Object.entries(values).filter(([k, v]) => !done.has(k) && v != null);
  const other = out.findIndex(x => /^otherwise\s*:/.test(x));
  const named = fresh.filter(([k]) => k !== 'otherwise').map(([k, v]) => `${k}:${quoteValue(v)}`);
  if (other >= 0) out.splice(other, 0, ...named); else out.push(...named);
  for (const [k, v] of fresh) if (k === 'otherwise') out.push(`otherwise:${quoteValue(v)}`);
  return `{${TAG} ${out.join(' | ')}}`;
}

/** Wording as the natural form writes it, between markers: whole markers kept as written; a brace that isn't part of
 * one, and a backslash at the end, escaped (\{, \}, \\), so the wording never reads as a marker. Markdown shows each
 * escape as the character itself. */
export function naturalValue(v) {
  const s = String(v ?? '');
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') { if (i + 1 >= s.length) out += '\\\\'; else { out += c + s[i + 1]; i++; } continue; }
    if (c === '{') { const e = braceEnd(s, i); if (e > 0 && !new RegExp(`^\\{\\s*${TAG}\\b`, 'i').test(s.slice(i, e))) { out += s.slice(i, e); i = e - 1; } else out += '\\{'; continue; }
    out += c === '}' ? '\\}' : c;
  }
  return out;
}

/**
 * Write an inline passage in the natural form (Randal, 30 Dec 2026): `{access audience:reviewer}An earlier
 * study{access otherwise}Our earlier study{access end}`. `values` maps a selector as written (or `otherwise`) →
 * wording, in order. With `was` (a natural passage as found), its markers and unchanged wordings stay as written;
 * options not in `values` are kept; null takes one out; a new one goes before `otherwise`.
 */
export function writeNatural(values, was = null) {
  const out = [], done = new Set();
  for (const o of was?.natural ? was.options : []) {
    if (o.key in values) {
      done.add(o.key);
      if (values[o.key] == null) continue;
      out.push({ key: o.key, text: values[o.key] === o.value ? o.raw : o.markerRaw + naturalValue(values[o.key]) });
    } else out.push({ key: o.key, text: o.raw });
  }
  const marker = k => `{${TAG} ${k}}`;
  const fresh = Object.entries(values).filter(([k, v]) => !done.has(k) && v != null);
  const named = fresh.filter(([k]) => k !== 'otherwise').map(([k, v]) => ({ key: k, text: marker(k) + naturalValue(v) }));
  const other = out.findIndex(x => x.key === 'otherwise');
  if (other >= 0) out.splice(other, 0, ...named); else out.push(...named);
  for (const [k, v] of fresh) if (k === 'otherwise') out.push({ key: k, text: marker('otherwise') + naturalValue(v) });
  const close = was?.natural && was.close ? was.raw.slice(was.close.start - was.start) : marker('end');
  return out.map(x => x.text).join('') + close;
}

/**
 * Write a block. `cases`: [{ selector (as written, `audience:reviewer`), text, options? }]; `otherwise`: a string, or
 * null for none. The first case is written `{access X}` (or `{access case: X}` with `form: 'case'`, as a case block
 * reads better with several), each later one `{access case: X}`; a case with a `form` of its own ('plain' or 'case', as
 * describePassage gives it) keeps that. A part's text is trimmed of blank lines at its ends.
 */
export function writeBlock({ cases, otherwise = null, form = cases.length > 1 ? 'case' : 'plain' }) {
  const trim = s => String(s ?? '').replace(/^\n+|\n+$/g, '');
  const head = (c, i) => `{${TAG} ${(c.form || (i ? 'case' : form)) === 'case' ? 'case: ' : ''}${c.selector}${c.options?.length ? ' | ' + c.options.join(' | ') : ''}}`;
  const out = [];
  cases.forEach((c, i) => { out.push(head(c, i)); if (trim(c.text)) out.push(trim(c.text)); });
  if (otherwise != null) { out.push(`{${TAG} otherwise}`); if (trim(otherwise)) out.push(trim(otherwise)); }
  out.push(`{${TAG} end}`);
  return out.join('\n');
}

/** Is this wording more than a phrase (paragraphs, a heading, a list, a fence, a table)? Then it needs the block. */
export const needsBlock = s => /\n[ \t]*\n/.test(s) || (/\n/.test(s) && /^\s*(#{1,6}\s|[-*+]\s|\d+[.)]\s|>|```|~~~|\||\{)/m.test(s));

/**
 * Wording for one selector, and for everyone else, as written: `{access S}R{access otherwise}P{access end}` for a phrase, else the
 * block `{access S}` R `{access otherwise}` P `{access end}`. Empty wording for S leaves it out of that copy. The
 * one-click fixes of Tools → Check what this copy reveals write this.
 */
export function writeAlternative(selector, otherText, selectedText = '') {
  if (needsBlock(otherText) || needsBlock(selectedText)) return writeBlock({ cases: [{ selector, text: selectedText }], otherwise: otherText });
  return writeNatural({ [selector]: selectedText, otherwise: otherText });
}

/**
 * A passage, as the Access dialog edits it: { kind, cases: [{ selector (as written), terms, text, options }],
 * otherwise: string|null, form }. Inline options are cases too.
 */
export function describePassage(it, text = '') {
  if (it.kind === 'inline') {
    const other = it.options.find(o => o.otherwise);
    return { kind: 'inline', form: 'inline', cases: it.options.filter(o => !o.otherwise).map(o => ({ selector: o.key, terms: o.terms, text: o.value, options: [] })), otherwise: other ? other.value : null };
  }
  const part = p => (p ? text.slice(p.start, p.end).replace(/\n$/, '') : '');
  return { kind: 'block', form: it.cases[0].form, cases: it.cases.map(c => ({ selector: c.key, terms: c.terms, text: part(c.part), options: c.options, form: c.form })), otherwise: it.otherwise ? part(it.otherwise.part) : null };
}

/** Words for a selector, with the host's labels: "audience reviewer or editor · medium print". */
export function selectorWords(terms, host) {
  const cat = accessCatalog(host);
  return (terms || []).map(t => {
    const cond = t.condition || cat.defaultCondition;
    const c = cond && cat.conditions.get(cond);
    const vals = t.values.map(v => c?.values.get(v)?.label || v);
    return `${c?.label || cond || '?'} ${vals.join(' or ')}`;
  }).join(' · ');
}

/** Chips for Tidy view: an inline passage's syntax (its wordings stay text, with an escape such as \" one small chip
 * showing the character it stands for); a block's marker lines one chip each. */
export function accessChips(text, found = findAccess(text)) {
  // An escape inside a wording (\" \\ \{ \}): one chip showing what it reads as, so the words around it read whole
  // and a quote mark in the wording is never mistaken for its end.
  const escapeChips = (a, z) => {
    const got = [];
    for (let i = a; i < z - 1; i++) {
      if (text[i] !== '\\') continue;
      const d = text[i + 1];
      if ('"\\{}'.includes(d)) got.push({ from: i, to: i + 2, kind: 'access-escape', fixed: true, text: d,
        title: `${d === '"' ? 'A quote mark' : d === '\\' ? 'A backslash' : 'A brace'} in the wording, written \\${d} so it reads as text.` });
      i++;
    }
    return got;
  };
  const cat = found.catalog || accessCatalog(null);
  const words = s => { const t = String(s).replace(/\{[^{}]*\}/g, '…').replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim(); return t.length > 40 ? t.slice(0, 39).trimEnd() + '…' : t; };
  const termsFor = terms => (terms || []).map(t => ({ condition: t.condition || cat.defaultCondition || null, values: t.values, labels: t.values.map(v => cat.conditions.get(t.condition || cat.defaultCondition)?.values.get(v)?.label || v), conditionLabel: cat.conditions.get(t.condition || cat.defaultCondition)?.label }));
  const out = [];
  const trouble = it => (it.bad ? ' It has a problem, so every copy leaves it out.' : '');
  // A chip's own problem (the first located inside it), with its one-click fix where there is one.
  const problems = found.problems || [];
  const own = (from, to) => problems.find(p => p.start >= from && p.start < to) || null;
  const withProblem = c => {
    const p = own(c.from, c.to);
    if (!p) return c;
    return { ...c, bad: true, problem: p.message, fix: p.fix || null, ...(p.fixes?.length && { fixes: p.fixes }), title: `Problem: ${p.message}${p.fix ? ` Click for the fix: ${p.fix.label}.` : ' Click to change it.'}` };
  };
  for (const it of found.items) {
    if (it.kind === 'inline' && it.natural) {
      // The natural form (Randal, 30 Dec 2026): every marker is a chip, and each wording between two of them is
      // ordinary text (spelling, Grammarly, and Proofread read it). The chips can't be moved apart.
      const who = o => (o.otherwise ? 'otherwise' : o.terms ? selectorWords(o.terms, cat) : o.key);
      const label = 'Access: ' + it.options.map(o => `${who(o)} “${words(o.value) || '(nothing)'}”`).join(' · ');
      const explain = explainAccess({ options: it.options.map(o => ({ otherwise: o.otherwise, terms: termsFor(o.terms), value: words(o.value) })) });
      it.options.forEach((o, k) => {
        const text = o.otherwise ? 'otherwise' : k ? `or ${who(o)}` : `Access: ${who(o)}`;
        out.push(withProblem({ from: o.marker.start, to: o.marker.end, kind: 'access-syntax', fixed: true, bad: !!it.bad, text, explain,
          title: `${o.otherwise ? 'Otherwise: the wording that follows is for everyone else' : `${k ? 'Or, for' : 'Access, for'} ${who(o)}: the wording that follows`}. ${label}.${trouble(it)} Click to change the passage.` }));
      });
      if (it.close) out.push(withProblem({ from: it.close.start, to: it.close.end, kind: 'access-syntax', fixed: true, bad: !!it.bad, text: 'end', explain,
        title: `End of access passage. ${label}.${trouble(it)} Click to change it.` }));
      continue;
    }
    if (it.kind === 'inline') {
      const label = 'Access: ' + it.options.map(o => `${o.otherwise ? 'otherwise' : selectorWords(o.terms, cat)} “${words(o.value) || '(nothing)'}”`).join(' · ');
      const explain = explainAccess({ options: it.options.map(o => ({ otherwise: o.otherwise, terms: termsFor(o.terms), value: words(o.value) })) });
      const opts = it.options;
      // Its wordings are text (so spelling, Grammarly, and Proofread read them), and only the syntax round them is
      // chips: `{access audience:reviewer:"`, `" | otherwise:"`, and `"}` (#203). A passage that can't be read, or
      // one whose wordings weren't found, stays one chip. The chips can't be moved: that would break the passage.
      const split = !it.bad && opts.length && opts.every((o, k) => Number.isInteger(o.valueStart) && Number.isInteger(o.valueEnd)
        && o.valueStart <= o.valueEnd && o.valueStart > (k ? opts[k - 1].valueEnd : it.start) && o.valueEnd < it.end);
      if (!split) {
        out.push({ from: it.start, to: it.end, kind: 'access', text: label, bad: !!it.bad, explain, title: `${label}.${trouble(it)} Click, or press Enter just before it, to change it.` });
        continue;
      }
      const who = o => (o.otherwise ? 'otherwise' : selectorWords(o.terms, cat));
      opts.forEach((o, k) => {
        const from = k ? opts[k - 1].valueEnd : it.start;
        const text = k ? `” or ${who(o)} “` : `Access: ${who(o)} “`;
        out.push(withProblem({ from, to: o.valueStart, kind: 'access-syntax', fixed: true, text, explain,
          title: `${k ? `Or, for ${who(o)}` : `Access, for ${who(o)}`}: the wording that follows. ${label}. Click to change the passage.` }));
        out.push(...escapeChips(o.valueStart, o.valueEnd));
      });
      out.push({ from: opts[opts.length - 1].valueEnd, to: it.end, kind: 'access-syntax', fixed: true, text: '”', explain,
        title: `End of access passage. ${label}. Click to change it.` });
      continue;
    }
    if (it.mixed) {
      // A passage of mixed form (`mixed`): a chip per marker, as the natural form has, marked; the opener carries the
      // problem and its fixes, so a click on it says what is wrong and offers them.
      const marks = [...it.cases.map((c, i) => ({ r: c.line, text: i ? `or ${c.terms ? selectorWords(c.terms, cat) : c.key}` : `Access: ${c.terms ? selectorWords(c.terms, cat) : c.key}` })),
        it.otherwise && { r: it.otherwise.line, text: 'otherwise' }, it.close && { r: it.close, text: 'end' }].filter(Boolean).sort((a, b) => a.r.start - b.r.start);
      for (const m of marks) {
        const c = withProblem({ from: m.r.start, to: m.r.end, kind: 'access-syntax', fixed: true, bad: true, text: m.text,
          title: `${m.text}. This passage’s markers are neither all inside one paragraph nor each on a line of its own, so every copy leaves it out. Click to fix it.` });
        if (c.problem && it.mixed.fixes?.length) c.fixes = it.mixed.fixes;
        out.push(c);
      }
      continue;
    }
    it.cases.forEach((c, i) => {
      const said = c.terms ? selectorWords(c.terms, cat) : c.key;
      const label = `${i ? 'Or ' : 'Access: '}${said}${c.part && c.part.end > c.part.start ? '' : ' (nothing)'}`;
      const explain = explainAccess({ terms: termsFor(c.terms), next: i > 0 });
      out.push(withProblem({ from: c.line.start, to: c.line.end, kind: 'access', text: label, bad: !!it.bad, explain, title: `${label}.${trouble(it)} Click, or press Enter just before it, to change it.` }));
    });
    if (it.otherwise) out.push(withProblem({ from: it.otherwise.line.start, to: it.otherwise.line.end, kind: 'access', text: 'Otherwise', bad: !!it.bad, explain: explainAccess({ otherwise: true }),
      title: `Otherwise: what readers no case matches read follows.${trouble(it)} Click to change the passage.` }));
    if (it.close) out.push(withProblem({ from: it.close.start, to: it.close.end, kind: 'access', text: 'End of access passage', bad: !!it.bad, explain: explainAccess({ end: true }), title: `End of access passage.${trouble(it)} Click to change it.` }));
  }
  // A marker that is a problem of its own, outside any passage (a typo such as {access:otherwise}, a stray end): a
  // problem chip on its one line, with its fix where there is one (the marker it most likely means).
  for (const p of problems) {
    // A marker inside a passage never closed (`nested`, or an end or otherwise there), or after
    // its {access otherwise} (`order`), is one too, never bare text.
    const marker = NATURAL.exec(text.slice(p.start, p.end))?.[0].length === p.end - p.start;
    if (!(['near-miss', 'orphan'].includes(p.code) || (marker && ['nested', 'syntax', 'order'].includes(p.code))) || !(p.end > p.start) || (!marker && !p.meant && text.slice(p.start, p.end).includes('\n'))) continue;
    // Not while it is being typed: a chip over an unfinished marker would take in the words after it, and the cursor.
    if (!text.slice(p.start, p.end).trimEnd().normalize('NFKC').endsWith('}')) continue;
    if (out.some(c => p.start < c.to && p.end > c.from)) continue;
    const fix = p.meant ? { label: `Change it to ${p.meant}`, start: p.start, end: p.end, replace: p.meant } : p.fix || null;
    out.push({ from: p.start, to: p.end, kind: 'access-syntax', fixed: true, bad: true, problem: p.message, fix, ...(p.fixes?.length && { fixes: p.fixes }), text: `⚠ ${oneLine(text.slice(p.start, p.end))}`,
      title: `Problem: ${p.message}${fix ? ` Click for the fix: ${fix.label}.` : ''}` });
  }
  return out.sort((a, b) => a.from - b.from);
}
