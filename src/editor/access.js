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
//   Cases, the first that matches wins:   {access case: audience:editor} … {access case: audience:reviewer} …
//   Inline, inside a paragraph:            {access audience:reviewer:"An earlier study" | otherwise:"Our earlier study"}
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
const BLOCK_LINE = new RegExp(`^ {0,3}\\{${TAG}[ \\t]+([^"{}|\\n]*?)[ \\t]*(\\|[^\\n]*)?\\}[ \\t]*$`);

/** A problem found in the text, with where it is: { start, end, line, column, message } (line and column from 1). */
function located(text, start, end, message, extra = {}) {
  const before = text.slice(0, start), line = (before.match(/\n/g) || []).length + 1;
  return { start, end, line, column: start - (before.lastIndexOf('\n') + 1) + 1, message, ...extra };
}
/** A problem that isn't in the text (the host's catalogue, or the reader context): { where, message }. */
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

// ---------- The host's catalogue ----------

const asList = v => (v == null ? [] : Array.isArray(v) ? v : v instanceof Set ? [...v] : [v]).map(String);

/**
 * The host's declaration, made safe to read. `host` is mountEditor's `access` option (or just its `conditions` list).
 * @returns {{ conditions: Map<string, { id, label, values: Map<string, { id, label, conceal: string[] }>, default: string[]|null }>,
 *   defaultCondition: string|null, forms: Set<string>|null, problems: Array, declared: boolean }}
 *   `problems`: what the declaration gets wrong (an unknown concealment kind, a default that isn't one of its values,
 *   names that clash). Each makes every copy refuse, as a passage problem does.
 */
export function accessCatalogue(host) {
  if (host && host.__catalogue) return host;
  const a = Array.isArray(host) ? { conditions: host } : host && typeof host === 'object' ? host : {};
  const problems = [], conditions = new Map();
  for (const c of Array.isArray(a.conditions) ? a.conditions : []) {
    const id = String(c?.id ?? '');
    if (!NAME_ONLY.test(id) || RESERVED.includes(id)) { problems.push(unplaced('catalogue', `“${id}” can’t be a condition’s id: use lowercase letters, digits, _ and -, starting with a letter (not case, otherwise, or end).`)); continue; }
    if (conditions.has(id)) { problems.push(unplaced('catalogue', `The condition “${id}” is declared twice.`)); continue; }
    const values = new Map();
    for (const v of Array.isArray(c.values) ? c.values : []) {
      const vid = String((v && typeof v === 'object' ? v.id : v) ?? '');
      if (!NAME_ONLY.test(vid) || RESERVED.includes(vid)) { problems.push(unplaced('catalogue', `“${vid}” can’t be a value of ${id}: use lowercase letters, digits, _ and -, starting with a letter.`)); continue; }
      if (values.has(vid)) { problems.push(unplaced('catalogue', `${id} declares the value “${vid}” twice.`)); continue; }
      const conceal = asList(v?.conceal);
      for (const k of conceal) if (!CONCEAL_KINDS.includes(k) && !/^field:[A-Za-z_][\w-]*$/.test(k)) problems.push(unplaced('catalogue', `${id}:${vid} conceals “${k}”, which draft.inator doesn’t know (it knows ${CONCEAL_KINDS.join(', ')}, and field:<name>).`));
      values.set(vid, { id: vid, label: String(v?.label || vid), conceal });
    }
    let def = c.default == null ? null : asList(c.default);
    if (def) for (const d of def) if (!values.has(d)) { problems.push(unplaced('catalogue', `${id}’s default “${d}” isn’t one of its values.`)); def = null; break; }
    conditions.set(id, { id, label: String(c.label || id), values, default: def });
  }
  let defaultCondition = a.defaultCondition == null ? null : String(a.defaultCondition);
  if (defaultCondition && !conditions.has(defaultCondition)) { problems.push(unplaced('catalogue', `defaultCondition “${defaultCondition}” isn’t a declared condition.`)); defaultCondition = null; }
  const forms = Array.isArray(a.forms) ? new Set(a.forms.map(String).filter(f => ACCESS_FORMS.includes(f))) : null;
  return { __catalogue: true, conditions, defaultCondition, forms, problems, declared: conditions.size > 0 };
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
  const ws = () => { while (i < s.length && (s[i] === ' ' || s[i] === '\t')) i++; };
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

// Maths ($…$ by Pandoc's rule, $$…$$) and HTML comments: [start, end) pairs, for "inside maths" problems.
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

const LOOKS = new RegExp(`\\{[\\s\\u00a0\\u00ad\\u200b-\\u200f\\u2060\\ufeff]*(?:${TAG}|anonymous|only)|\\{(?:otherwise|end only)\\}`, 'i');
/** Does the text have any access passage (or an earlier spelling, or a near miss)? Cheap. */
export const hasAccess = text => LOOKS.test(String(text ?? ''));

// The value an earlier reviewer spelling becomes: the catalogue's own reviewer value when it has one.
function reviewerSelector(cat) {
  for (const c of cat?.conditions?.values() || []) for (const v of ['reviewer', 'reviewers']) if (c.values.has(v)) return `${c.id}:${v}`;
  return 'audience:reviewer';
}

/**
 * An earlier spelling's {access …} rewriting: contamination's `{anonymous public:"P" | review:"R"}` becomes
 * `{access audience:reviewer:"R" | otherwise:"P"}` (the catalogue's own reviewer value, when it has one);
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
    return { start: at, end: e, replace: `{${TAG} ${reviewerSelector(cat)}:${quoteValue(rev)} | otherwise:${quoteValue(pub)}}` };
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
export function parseAccess(text, cat = null) {
  text = String(text ?? '');
  const items = [], problems = [];
  if (!hasAccess(text)) return { items, problems };
  const inCode = codeFinder(text);
  const lines = text.split('\n'), fenced = fenceMarks(lines), starts = [];
  let at = 0; for (const l of lines) { starts.push(at); at += l.length + 1; }
  const lineOf = pos => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= pos) lo = mid; else hi = mid - 1; } return lo; };
  const shielded = mathAndComments(text, inCode);
  const inShield = pos => shielded.some(([a, z]) => pos > a && pos < z);
  const markerEnd = i => { const e = braceEnd(text, i); return e > 0 ? e : paragraphEnd(text, i); };
  // A line that reads as `{access end}` once its invisible characters and case are set aside: where a near miss stops.
  const endLike = from => {
    for (let li = lineOf(from) + 1; li < lines.length; li++) {
      const t = lines[li].replace(INVISIBLES, '').toLowerCase();
      if (t === '{accessend}' || t === '{endonly}') return starts[li] + lines[li].length;
    }
    return text.length;
  };
  let block = null;
  const endPart = lineStart => {
    const last = block.otherwise || block.cases[block.cases.length - 1];
    last.part = { start: Math.min(last.line.end + 1, lineStart), end: lineStart };
  };
  let depth = 0;
  const headRe = new RegExp(`^\\{(${TAG}|anonymous|only|otherwise\\}|end only\\})(?=[ \\t\\n|}]|$)`);
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') { if (blankAt(text, i)) depth = 0; continue; }
    if (c === '\\') { i++; continue; }
    if (c !== '{' && c !== '}') continue;
    if (inCode(i)) continue;
    if (c === '}') { if (depth) depth--; continue; }
    const head = headRe.exec(text.slice(i, i + 16));
    const li = lineOf(i), line = lines[li], lineStart = starts[li], lineEnd = lineStart + line.length;
    if (!head) {
      // A near miss: `{ access …}`, `{Access …}`, or an invisible character in the word. Never read as text.
      const squeezed = text.slice(i + 1, i + 40).replace(INVISIBLES, '').toLowerCase();
      if (/^access/.test(squeezed) && !text.startsWith('{access', i) || text.startsWith('{access', i) && INVISIBLE.test(text[i + 7] || '')) {
        const alone = !fenced[li] && text.slice(lineStart, i).trim() === '' && /\}[ \t]*$/.test(line);
        const word = squeezed.replace(/^access/, '').replace(/[|}][\s\S]*$/, '');
        const opener = alone && word !== 'otherwise' && word !== 'end';
        const end = markerEnd(i);
        problems.push(located(text, i, end, `This looks like {access …} but isn’t written exactly so (a space, a capital, or an invisible character in “{access”). Retype it as {access …}.`,
          { code: 'near-miss', omit: { start: opener ? lineStart : i, end: opener ? endLike(i) : end, block: opener } }));
        i = (opener ? endLike(i) : end) - 1; continue;
      }
      depth++; continue;
    }
    const word = head[1].replace(/\}$/, '');
    if (word !== TAG) {
      const rewrite = earlierSpelling(text, i, word, line, lineStart, cat);
      const said = { anonymous: '{anonymous public:"…" | review:"…"}', only: '{only …}', otherwise: '{otherwise}', 'end only': '{end only}' }[word];
      const now = word === 'anonymous' ? `{access ${reviewerSelector(cat)}:"…" | otherwise:"…"}` : word === 'only' ? '{access …}' : word === 'otherwise' ? '{access otherwise}' : '{access end}';
      // What a copy leaves out: the whole marker; for {only …}, everything to its {end only} (it may be restricted).
      const omit = word === 'only' ? { start: lineStart, end: endLike(i), block: true } : word === 'anonymous' ? { start: i, end: rewrite ? rewrite.end : markerEnd(i) } : { start: lineStart, end: lineEnd, block: true };
      problems.push(located(text, i, rewrite ? rewrite.end : i + word.length + 1,
        `${said} is an earlier spelling: draft.inator reads ${now}.${rewrite ? ` Rewrite it as ${rewrite.replace}.` : ''}`, { code: 'earlier-spelling', spelling: true, rewrite, omit }));
      if (rewrite && rewrite.end > i + 1) i = rewrite.end - 1; else depth++;
      continue;
    }
    if (depth || inShield(i)) {
      const end = markerEnd(i);
      problems.push(located(text, i, i + 1 + TAG.length, `An access passage can't go inside ${inShield(i) ? 'maths or an HTML comment' : 'another marker'}. Put it around the whole thing instead.`, { code: 'inside-marker', omit: { start: i, end } }));
      depth++; continue;
    }
    const alone = !fenced[li] && text.slice(lineStart, i).trim() === '';
    const m = alone ? BLOCK_LINE.exec(line) : null;
    if (m) {
      const inner = m[1], options = splitOptions((m[2] || '').slice(1));
      const lineR = { start: lineStart, end: lineEnd };
      const innerAt = lineStart + line.indexOf(inner, line.indexOf('{' + TAG) + TAG.length + 1);
      const caseM = /^case[ \t]*:[ \t]*/.exec(inner);
      if (!caseM && inner === 'otherwise') {
        if (!block) problems.push(located(text, i, lineEnd, '{access otherwise} with no {access …} line before it.', { code: 'orphan', omit: { start: lineStart, end: lineEnd, block: true } }));
        else if (block.otherwise) problems.push(located(text, i, lineEnd, 'A second {access otherwise} in one passage.', { code: 'order' }));
        else { endPart(lineStart); block.otherwise = { line: lineR, options }; }
      } else if (!caseM && inner === 'end') {
        if (!block) problems.push(located(text, i, lineEnd, '{access end} with no {access …} line before it.', { code: 'orphan', omit: { start: lineStart, end: lineEnd, block: true } }));
        else {
          endPart(lineStart);
          block.close = lineR; block.end = lineEnd; block.raw = text.slice(block.start, block.end);
          items.push(block); block = null;
        }
      } else {
        const selSrc = caseM ? inner.slice(caseM[0].length) : inner, selAt = innerAt + (caseM ? caseM[0].length : 0);
        const p = parseSelector(selSrc);
        const reserved = !p.error && p.terms.flatMap(t => [t.condition, ...t.values]).find(x => RESERVED.includes(x));
        const kase = { terms: p.error ? null : p.terms, key: selSrc, keyAt: selAt, options, line: lineR, form: caseM ? 'case' : 'plain', broken: !!p.error };
        if (p.error) problems.push(located(text, selAt + p.at, lineEnd, p.error, { code: 'syntax' }));
        else if (reserved) problems.push(located(text, i, lineEnd, `“${reserved}” is part of the grammar, not a condition or a value: write {access case: …}, {access otherwise}, or {access end}.`, { code: 'reserved' }));
        if (block && caseM && !block.otherwise) { endPart(lineStart); block.cases.push(kase); }
        else if (block) problems.push(located(text, i, lineEnd, caseM ? '{access case: …} after {access otherwise}: the otherwise part comes last.' : 'Access passages can\'t be nested: close the one above with {access end} first (or start its next case with {access case: …}).', { code: caseM ? 'order' : 'nested' }));
        else block = { kind: 'block', start: lineStart, cases: [kase], otherwise: null, close: null };
      }
      i = lineEnd - 1; continue;
    }
    const r = readInline(text, i);
    if (r.error) {
      const bw = new RegExp(`^\\{${TAG}[ \\t]+(?:case[ \\t]*:|otherwise\\}|end\\})`).exec(text.slice(i, i + 30));
      const end = markerEnd(i);
      problems.push(bw ? located(text, i, Math.min(end, lineEnd), `${bw[0].replace(/[ \t]*:$/, ':')}… must be on a line of its own.`, { code: 'syntax', omit: { start: i, end } })
        : located(text, r.errorAt, Math.max(r.end, r.errorAt + 1), r.error, { code: /nested/.test(r.error) ? 'nested' : 'syntax', omit: { start: i, end } }));
      i = end - 1; continue;
    }
    const item = { kind: 'inline', start: i, end: r.end, raw: text.slice(i, r.end), options: r.options };
    const seen = new Set();
    for (const o of r.options) {
      const k = o.otherwise ? 'otherwise' : selectorKey(o.terms);
      if (seen.has(k)) problems.push(located(text, o.keyStart, o.valueEnd, `${o.key}: is given twice in one passage.`, { code: 'duplicate' }));
      seen.add(k);
    }
    if (block) problems.push(located(text, i, r.end, 'Access passages can\'t be nested: this one is inside an {access …} block.', { code: 'nested' }));
    else items.push(item);
    i = r.end - 1;
  }
  if (block) {
    const l = block.cases[0].line;
    block.end = text.length; block.raw = text.slice(block.start); block.unclosed = true;
    const last = block.otherwise || block.cases[block.cases.length - 1];
    last.part = { start: Math.min(last.line.end + 1, text.length), end: text.length };
    items.push(block);
    // A broken opener has its own problem already: the copy leaves out everything after it either way.
    if (!block.cases[0].broken) problems.push(located(text, l.start, l.end, `${text.slice(l.start, l.end).trim()} is never closed: add {access end} on a line of its own after the passage.`, { code: 'unclosed' }));
  }
  const seenAt = new Set();
  return { items, problems: problems.sort((a, b) => a.start - b.start).filter(p => !seenAt.has(p.start) && seenAt.add(p.start)) };
}

// Bind each selector's terms to the catalogue: bare terms to the default condition; problems for what it lacks.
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
    if (unknown.length) { say(`${unknown.map(v => `“${v}”`).join(', ')} ${unknown.length === 1 ? 'isn’t a value' : 'aren’t values'} of ${cond} (it has ${[...c.values.keys()].join(', ')}).`, t, 'unknown-value'); return null; }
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
 * @param {object} [host]  The host's declaration (accessCatalogue).
 * @returns {{ items, problems, catalogue }}
 */
export function findAccess(text, host) {
  text = String(text ?? '');
  const cat = accessCatalogue(host);
  const { items, problems } = parseAccess(text, cat);
  const forms = cat.forms;
  const add = (it, start, end, message, extra) => { problems.push(located(text, start, end, message, extra)); it.bad = true; };
  for (const it of items) {
    const units = it.kind === 'inline' ? it.options.filter(o => !o.otherwise).map(o => ({ terms: o.terms, at: o.keyStart, holder: o }))
      : it.cases.map(c => ({ terms: c.terms, at: c.keyAt, holder: c }));
    for (const u of units) {
      if (!u.terms) { u.holder.bound = null; continue; }
      u.holder.bound = bindTerms(u.terms, cat, (msg, t, code) => add(it, u.at + t.start, u.at + t.end, msg, { code, condition: t.condition, values: t.values }));
    }
    if (forms) {
      const used = new Set([it.kind === 'inline' ? 'inline' : it.cases.some(c => c.form === 'case') ? 'case' : 'block']);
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
  return { items, problems: problems.sort((a, b) => a.start - b.start).filter(p => !seenAt.has(`${p.start}:${p.message}`) && seenAt.add(`${p.start}:${p.message}`)), catalogue: cat };
}

// ---------- The reader ----------

/**
 * A reader context made safe to read: `{ audience: ['reviewer'], medium: 'print' }` (a value or a list per condition).
 * A condition left out takes its declared default, if it has one. Problems: a condition or value the host doesn't
 * declare.
 * @returns {{ values: Map<string, Set<string>>, problems: Array, missing: Set<string> }}
 */
export function readerContext(context, host) {
  const cat = accessCatalogue(host), values = new Map(), problems = [];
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
  const cat = accessCatalogue(host), ctx = context?.values instanceof Map ? context : readerContext(context, cat), out = new Set();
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
  if (item.bad) return { kind: 'omitted', why: 'Left out for every reader: the passage has a problem to fix first.' };
  const units = item.kind === 'inline' ? item.options.filter(o => !o.otherwise) : item.cases;
  for (const [n, u] of units.entries()) {
    const m = selectorMatches(u.bound, ctx);
    if (m && m.missing) return { kind: 'omitted', why: `Left out: the reader context has no ${m.missing}, and it has no default.`, missing: m.missing };
    if (m === true) return item.kind === 'inline'
      ? { kind: 'option', index: n, option: u, why: `Reads the ${n ? `${ordinal(n)} wording, the first that matches` : 'first wording'}: ${reasons(u.bound).join(' and ')}.` }
      : { kind: 'case', index: n, part: u.part, why: `${units.length > 1 ? (n ? `Case ${n + 1} matched, the first that does` : 'Case 1 matched') : 'Shown'}: ${reasons(u.bound).join(' and ')}.` };
  }
  const other = item.kind === 'inline' ? item.options.find(o => o.otherwise) : item.otherwise;
  if (other) return item.kind === 'inline' ? { kind: 'otherwise', option: other, why: 'No wording matched, so the otherwise wording is read.' } : { kind: 'otherwise', part: other.part, why: `No case matched, so the otherwise part is shown.` };
  return { kind: 'none', why: `No ${item.kind === 'inline' ? 'wording' : 'case'} matched and there is no otherwise part, so nothing is shown.` };
}
const ordinal = n => ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'][n] || `${n + 1}th`;

/** One sentence: which case of a passage a reader gets, and why. */
export const explainMatch = (item, context, host) => {
  const cat = accessCatalogue(host);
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
 * @param {object} host  The host's declaration (accessCatalogue).
 * @returns {{ text, problems, matches: Array<{ item, choice }>, segments: Array<{ from, to, at }>, conceal: Set }}
 *   `segments` maps the copy back to the source: copy [from, to) came from source offset `at` (for "Go to it").
 */
export function resolveAccess(text, context, host) {
  text = String(text ?? '');
  const cat = accessCatalogue(host);
  const ctx = readerContext(context, cat);
  const conceal = concealFor(ctx, cat);
  const found = findAccess(text, cat);
  const problems = [...cat.problems, ...ctx.problems, ...found.problems];
  if (!found.items.length && !found.problems.some(p => p.omit)) return { text, problems: found.items.length || found.problems.length ? problems : [...cat.problems, ...(hasAccess(text) ? ctx.problems : [])], matches: [], segments: [{ from: 0, to: text.length, at: 0 }], conceal };
  // A reader context that can't be read leaves every passage out.
  const blind = ctx.problems.length > 0 || cat.problems.length > 0;
  const ranges = [], matches = [];
  for (const it of found.items) {
    let choice;
    if (blind) choice = { kind: 'omitted', why: 'Left out: the reader context or the app’s conditions have a problem.' };
    else {
      choice = accessChoice(it, ctx, cat);
      if (choice.missing) {
        const at = it.kind === 'inline' ? it.start : it.cases[0].line.start;
        problems.push(located(text, at, it.kind === 'inline' ? it.end : it.cases[0].line.end, `The reader context has no ${choice.missing}, and ${choice.missing} has no default: say which ${choice.missing} the copy is for.`, { code: 'missing-context', missing: choice.missing }));
      }
    }
    matches.push({ item: it, choice });
    ranges.push({ start: it.start, end: it.end, block: it.kind === 'block', item: it, choice });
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
      if (!piece && / $/.test(before) && (text[next] === ' ' || /^[.,;:!?)]/.test(text.slice(next)))) before = before.slice(0, -1);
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
    put(before, at); put(piece, pieceAt);
    at = next;
  }
  put(text.slice(at), at);
  const seen = new Set();
  return { text: out, problems: problems.filter(p => { const k = `${p.where || ''}${p.start}:${p.message}`; return !seen.has(k) && seen.add(k); }), matches, segments, conceal };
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

/**
 * Write a block. `cases`: [{ selector (as written, `audience:reviewer`), text, options? }]; `otherwise`: a string, or
 * null for none. The first case is written `{access X}` (or `{access case: X}` with `form: 'case'`, as a case block
 * reads better with several), each later one `{access case: X}`. A part's text is trimmed of blank lines at its ends.
 */
export function writeBlock({ cases, otherwise = null, form = cases.length > 1 ? 'case' : 'plain' }) {
  const trim = s => String(s ?? '').replace(/^\n+|\n+$/g, '');
  const head = (c, i) => `{${TAG} ${i || form === 'case' ? 'case: ' : ''}${c.selector}${c.options?.length ? ' | ' + c.options.join(' | ') : ''}}`;
  const out = [];
  cases.forEach((c, i) => { out.push(head(c, i)); if (trim(c.text)) out.push(trim(c.text)); });
  if (otherwise != null) { out.push(`{${TAG} otherwise}`); if (trim(otherwise)) out.push(trim(otherwise)); }
  out.push(`{${TAG} end}`);
  return out.join('\n');
}

/** Is this wording more than a phrase (paragraphs, a heading, a list, a fence, a table)? Then it needs the block. */
export const needsBlock = s => /\n[ \t]*\n/.test(s) || (/\n/.test(s) && /^\s*(#{1,6}\s|[-*+]\s|\d+[.)]\s|>|```|~~~|\||\{)/m.test(s));

/**
 * Wording for one selector, and for everyone else, as written: `{access S:"R" | otherwise:"P"}` for a phrase, else the
 * block `{access S}` R `{access otherwise}` P `{access end}`. Empty wording for S leaves it out of that copy. The
 * one-click fixes of Tools → Check what this copy reveals write this.
 */
export function writeAlternative(selector, otherText, selectedText = '') {
  if (needsBlock(otherText) || needsBlock(selectedText)) return writeBlock({ cases: [{ selector, text: selectedText }], otherwise: otherText });
  return writeInline({ [selector]: selectedText, otherwise: otherText });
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
  return { kind: 'block', form: it.cases[0].form, cases: it.cases.map(c => ({ selector: c.key, terms: c.terms, text: part(c.part), options: c.options })), otherwise: it.otherwise ? part(it.otherwise.part) : null };
}

/** Words for a selector, with the host's labels: "audience reviewer or editor · medium print". */
export function selectorWords(terms, host) {
  const cat = accessCatalogue(host);
  return (terms || []).map(t => {
    const cond = t.condition || cat.defaultCondition;
    const c = cond && cat.conditions.get(cond);
    const vals = t.values.map(v => c?.values.get(v)?.label || v);
    return `${c?.label || cond || '?'} ${vals.join(' or ')}`;
  }).join(' · ');
}

/** Chips for Tidy view: an inline passage as one chip; a block's marker lines one chip each. */
export function accessChips(text, found = findAccess(text)) {
  const cat = found.catalogue || accessCatalogue(null);
  const words = s => { const t = String(s).replace(/\{[^{}]*\}/g, '…').replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim(); return t.length > 40 ? t.slice(0, 39).trimEnd() + '…' : t; };
  const termsFor = terms => (terms || []).map(t => ({ condition: t.condition || cat.defaultCondition || null, values: t.values, labels: t.values.map(v => cat.conditions.get(t.condition || cat.defaultCondition)?.values.get(v)?.label || v), conditionLabel: cat.conditions.get(t.condition || cat.defaultCondition)?.label }));
  const out = [];
  const trouble = it => (it.bad ? ' It has a problem, so every copy leaves it out.' : '');
  for (const it of found.items) {
    if (it.kind === 'inline') {
      const label = 'Access: ' + it.options.map(o => `${o.otherwise ? 'otherwise' : selectorWords(o.terms, cat)} “${words(o.value) || '(nothing)'}”`).join(' · ');
      const explain = explainAccess({ options: it.options.map(o => ({ otherwise: o.otherwise, terms: termsFor(o.terms), value: words(o.value) })) });
      out.push({ from: it.start, to: it.end, kind: 'access', text: label, bad: !!it.bad, explain, title: `${label}.${trouble(it)} Click, or press Enter just before it, to change it.` });
      continue;
    }
    it.cases.forEach((c, i) => {
      const said = c.terms ? selectorWords(c.terms, cat) : c.key;
      const label = `${i ? 'Or ' : 'Access: '}${said}${c.part && c.part.end > c.part.start ? '' : ' (nothing)'}`;
      const explain = explainAccess({ terms: termsFor(c.terms), next: i > 0 });
      out.push({ from: c.line.start, to: c.line.end, kind: 'access', text: label, bad: !!it.bad, explain, title: `${label}.${trouble(it)} Click, or press Enter just before it, to change it.` });
    });
    if (it.otherwise) out.push({ from: it.otherwise.line.start, to: it.otherwise.line.end, kind: 'access', text: 'Otherwise', bad: !!it.bad, explain: explainAccess({ otherwise: true }),
      title: `Otherwise: what readers no case matches read follows.${trouble(it)} Click to change the passage.` });
    if (it.close) out.push({ from: it.close.start, to: it.close.end, kind: 'access', text: 'End of access passage', bad: !!it.bad, explain: explainAccess({ end: true }), title: `End of access passage.${trouble(it)} Click to change it.` });
  }
  return out;
}
