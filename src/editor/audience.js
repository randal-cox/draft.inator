// draft.inator: audience passages, `{access …}`, one family for every host (docs/data-contract.md, "Audience
// passages"; Randal, 24 Dec 2026: tag word first, always `{access …}`, so reading it is never ambiguous). Text for
// some readers only, chosen *before* rendering, so words a reader shouldn't see never reach the Markdown renderer.
//
//   Inline, for a word or a phrase inside a paragraph (each option an audience and what it reads; `otherwise:` for
//   everyone else; an empty string leaves it out):
//     {access reviewers:"An earlier study" | otherwise:"Our earlier study"} found a small effect.
//     Code is available{access reviewers:"" | otherwise:" on [GitHub](https://example.org/)"}.
//
//   A block, for longer passages, each marker a line of its own (`{access otherwise}` is optional):
//     {access reviewers}                    {access case: members}
//     Acknowledgements withheld for review.   Members read this.
//     {access otherwise}                    {access case: reviewers, editors}
//     ## Acknowledgements                     Reviewers and editors read this.
//     We thank …                            {access otherwise}
//     {access end}                            Everyone else reads this.
//                                           {access end}
//
// `{access X}` opens a block whose first case is X; `{access case: X}` opens one too, or, inside an open block,
// starts its next case. A reader is one or more audiences (open-ended names a host declares: public, members,
// reviewers, final, …). A block shows the first case naming one of the reader's audiences, else its otherwise part,
// else nothing; an inline passage reads the first option naming one of them, else `otherwise:`, else nothing. The
// editor's reviewer copy is the audience `reviewers`; its public copy, `public`. Choosing a copy is not access
// control: a host that keeps words from readers (cms.inator) does that on its server, with this same grammar.
//
// Names: lowercase letters, digits, `_` and `-`, starting with a letter; `case`, `otherwise`, and `end` are the
// grammar's own. Values are quoted as in {figure …}: a backslash escapes `"` and `\`; any other backslash is kept, so
// Markdown's escapes (\*, \[, \{) pass through; whole markers ({cite …}, {ref …}) inside a value are kept as written,
// quotes and all. Malformed passages, nested passages, and passages inside another marker, maths, or an HTML comment
// are problems, located by line and column, and audienceText() refuses (fails closed) rather than guess. Earlier
// spellings ({anonymous …}, {only …} … {otherwise} … {end only}) are problems too, with their {access …} rewriting.
// Code (fenced or in a span) is never read. Pure: no window, no document; Node, a Worker, and the browser alike.
//
// A host's `access` options (mountEditor's `access`, renderArticle's `access`, the last argument here):
//   groups: ['members', 'reviewers']  the audiences the site has; any other name in a passage is a problem.
//   acceptEarlier: true               cms.inator's earlier block spelling ({only …}, {otherwise}, {end only}, each a
//                                     line of its own) is read as {access …}, {access otherwise}, and {access end}:
//                                     no problem, only a note. A text that mixes it with {access …} gets no such
//                                     leniency: every earlier marker is a problem again (fails closed).
//                                     contamination's {anonymous …} is never accepted.
// The one module that reads and writes the grammar, so it can follow the shared tag-language spec as that settles.

import { codeFinder, fenceMarks } from './code.js';
import { explainAccess } from './explain.js';
import { hasComments, stripComments, blankComments } from './comments.js';
import { splitFrontMatter } from './frontmatter.js';

export const TAG = 'access';
export const RESERVED = Object.freeze(['case', 'otherwise', 'end']);
/** The editor's two copies: the audience each reads as. */
export const REVIEWERS = 'reviewers';
export const PUBLIC = 'public';
const NAME_SRC = '[a-z][a-z0-9_-]*';
const NAME = new RegExp(NAME_SRC, 'y');
const LIST = `${NAME_SRC}(?:[ \\t]*,[ \\t]*${NAME_SRC})*`;
// A block line: `{access <list>}`, `{access case: <list>}`, `{access otherwise}`, `{access end}`, options after `|`.
const BLOCK_LINE = new RegExp(`^ {0,3}\\{${TAG}[ \\t]+(?:(case)[ \\t]*:[ \\t]*(${LIST})|(${LIST}))[ \\t]*(\\|[^\\n]*)?\\}[ \\t]*$`);

/** A problem found in the text, with where it is: { start, end, line, column, message } (line and column from 1). */
function located(text, start, end, message, extra = {}) {
  const before = text.slice(0, start), line = (before.match(/\n/g) || []).length + 1;
  return { start, end, line, column: start - (before.lastIndexOf('\n') + 1) + 1, message, ...extra };
}

/** The error audienceText() throws: `problems` lists each, located. */
export class AudienceError extends Error {
  constructor(problems) {
    super(problems.map(p => `${p.line}:${p.column} ${p.message}`).join('\n'));
    this.name = 'AudienceError';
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

/**
 * Read an inline passage at `at` (text[at] is its "{", and `skip` characters of tag word follow: `access` by default).
 * Returns { end, options } or { end, options, error, errorAt }. Each option is { key, raw (as written, trimmed), value
 * (decoded), quoted, valueStart, valueEnd } in the text's offsets.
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
    NAME.lastIndex = i;
    const n = NAME.exec(s);
    if (!n) return fail(options.length ? 'Expected an audience name (such as reviewers) after |.' : 'Expected an audience and its wording, such as {access reviewers:"One" | otherwise:"Our"}.');
    i = NAME.lastIndex;
    while (s[i] === ' ' || s[i] === '\t') i++;
    if (s[i] !== ':') return fail(`Expected : after ${n[0]}.`);
    if (n[0] === 'case' || n[0] === 'end') return fail(`“${n[0]}” is part of the block form: {access case: …} and {access end} go on lines of their own.`, optStart);
    i++;
    while (s[i] === ' ' || s[i] === '\t') i++;
    let value = '', valueStart = i, quoted = false;
    if (s[i] === '"') {
      quoted = true; valueStart = ++i;
      for (;;) {
        if (i >= s.length) return fail(`The wording for ${n[0]} has no closing quote.`, valueStart - 1);
        const c = s[i];
        if (c === '\n' && blankAt(s, i)) return fail(`The wording for ${n[0]} runs past the end of its paragraph (no closing quote?).`, valueStart - 1);
        if (c === '"') break;
        if (c === '\\' && i + 1 < s.length) { const d = s[i + 1]; value += d === '"' || d === '\\' ? d : c + d; i += 2; continue; }
        if (c === '{') {
          const e = braceEnd(s, i);
          if (e < 0) return fail(`A brace in the wording for ${n[0]} isn't closed. Write \\{ for a brace that is text.`, i);
          if (new RegExp(`^\\{\\s*${TAG}[\\s|}]`).test(s.slice(i, e))) return fail('Passages for an audience can\'t be nested. Write the alternatives side by side instead.', i);
          value += s.slice(i, e); i = e; continue;
        }
        if (c === '}') return fail(`A closing brace in the wording for ${n[0]} has no opening one. Write \\} for a brace that is text.`, i);
        value += c; i++;
      }
      const valueEnd = i; i++;
      options.push({ key: n[0], raw: s.slice(optStart, i), value, quoted, valueStart, valueEnd });
    } else {
      while (i < s.length && !/[|}\n"{]/.test(s[i])) i++;
      if (s[i] === '"' || s[i] === '{') return fail(`Quote the wording for ${n[0]}: ${n[0]}:"…".`, s[i] === '"' ? i : valueStart);
      const v = s.slice(valueStart, i);
      value = v.trim();
      options.push({ key: n[0], raw: s.slice(optStart, i).trim(), value, quoted, valueStart, valueEnd: valueStart + v.trimEnd().length });
    }
    if (!space()) return fail('This passage runs past the end of its paragraph. Close it with }.');
    if (s[i] === '|') { i++; continue; }
    if (s[i] === '}') return { end: i + 1, options };
    return fail(i >= s.length ? 'This passage has no closing }.' : `Expected | or } after the wording for ${n[0]}.`);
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

const names = list => list.split(',').map(x => x.trim());

/** A host's `access` options, made safe to read: { groups: Set | null, acceptEarlier: boolean }. */
export function accessOptions(access) {
  const a = access && typeof access === 'object' ? access : {};
  const groups = Array.isArray(a.groups) ? new Set(a.groups.map(String)) : null;
  return { groups, acceptEarlier: a.acceptEarlier === true };
}
const LOOKS = new RegExp(`\\{\\s*(?:${TAG}|anonymous|only)\\b|\\{(?:otherwise|end only)\\}`);

/** Does the text have any audience passage (or an earlier spelling of one)? Cheap. */
export const hasAudience = text => LOOKS.test(String(text ?? ''));

/**
 * An earlier spelling's {access …} rewriting: contamination's `{anonymous public:"P" | review:"R"}` becomes
 * `{access reviewers:"R" | otherwise:"P"}`; cms.inator's `{only X}`, `{otherwise}`, and `{end only}` lines become
 * `{access X}`, `{access otherwise}`, and `{access end}`. Returns { start, end, replace } or null (can't rewrite).
 */
function earlierSpelling(text, at, word, line, lineStart) {
  if (word === 'anonymous') {
    const r = readInline(text, at, 'anonymous'.length);
    if (r.error) return null;
    const get = k => r.options.find(o => o.key === k);
    const pub = get('public'), rev = get('review') || get('reviewer') || get('reviewers');
    if (!pub || !rev || r.options.length !== 2) return null;
    return { start: at, end: r.end, replace: `{${TAG} ${REVIEWERS}:${quoteValue(rev.value)} | otherwise:${quoteValue(pub.value)}}` };
  }
  const t = line.trim();
  const only = new RegExp(`^\\{only[ \\t]+(${LIST})\\}$`).exec(t);
  if (word === 'only' && only) return { start: lineStart, end: lineStart + line.length, replace: `{${TAG} ${names(only[1]).join(', ')}}` };
  if (t === '{otherwise}') return { start: lineStart, end: lineStart + line.length, replace: `{${TAG} otherwise}` };
  if (t === '{end only}') return { start: lineStart, end: lineStart + line.length, replace: `{${TAG} end}` };
  return null;
}

/**
 * Every audience passage in a text, outside code, and every problem.
 * @param {string} text
 * @param {{ groups?: string[], acceptEarlier?: boolean }} [access]  The host's grammar (accessOptions, above).
 * @returns {{ items: Array<object>, problems: Array<{ start, end, line, column, message, rewrite? }>, notes: Array }}
 *   `notes`: earlier spellings read as {access …} under `acceptEarlier` (located, with `rewrite`), never blocking.
 *   An inline item: { kind: 'inline', start, end, raw, options }. A block: { kind: 'block', start, end, raw,
 *   cases: [{ audiences, options (after `|`, as written), line: {start, end}, part: {start, end}, form: 'case'|'plain' }],
 *   otherwise: { line: {start, end}, part: {start, end} } | null, close: {start, end} }. A part is the lines between
 *   two markers, with the last one's line ending. A problem for an earlier spelling carries `rewrite`
 *   ({ start, end, replace }), its {access …} form.
 */
export function findAudience(text, access) {
  text = String(text ?? '');
  const items = [], problems = [], notes = [];
  if (!hasAudience(text)) return { items, problems, notes };
  const { groups, acceptEarlier } = accessOptions(access);
  let sawEarlier = false, sawAccess = false;
  const inCode = codeFinder(text);
  const lines = text.split('\n'), fenced = fenceMarks(lines), starts = [];
  let at = 0; for (const l of lines) { starts.push(at); at += l.length + 1; }
  const lineOf = pos => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= pos) lo = mid; else hi = mid - 1; } return lo; };
  const shielded = mathAndComments(text, inCode);
  const inShield = pos => shielded.some(([a, z]) => pos > a && pos < z);
  let block = null;
  // Close the part before a marker line: from the end of the previous marker's line to the start of this one.
  const endPart = (lineStart) => {
    const last = block.otherwise || block.cases[block.cases.length - 1];
    last.part = { start: Math.min(last.line.end + 1, lineStart), end: lineStart };
  };
  // One pass from the left: braces counted (outside code, reset at each blank line), so a passage inside another
  // marker is seen; block markers by their lines; inline passages read whole.
  let depth = 0;
  const headRe = new RegExp(`^\\{(${TAG}|anonymous|only|otherwise\\}|end only\\})(?=[\\s|}]|$)`);
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') { if (blankAt(text, i)) depth = 0; continue; }
    if (c === '\\') { i++; continue; }
    if (c !== '{' && c !== '}') continue;
    if (inCode(i)) continue;
    if (c === '}') { if (depth) depth--; continue; }
    const head = headRe.exec(text.slice(i, i + 16));
    if (!head) { depth++; continue; }
    const li = lineOf(i), line = lines[li], lineStart = starts[li], lineEnd = lineStart + line.length;
    const word = head[1].replace(/\}$/, '');
    let earlier = null;   // an earlier spelling read as {access …} (acceptEarlier): its rewriting
    if (word !== TAG) {
      const rewrite = earlierSpelling(text, i, word, line, lineStart);
      const readable = acceptEarlier && rewrite && word !== 'anonymous' && !fenced[li]
        && !(word === 'only' && names(/^\{only[ \t]+([^}]*)\}/.exec(line.trim())[1]).some(x => RESERVED.includes(x)));
      if (readable) earlier = rewrite;
    }
    if (word !== TAG && !earlier) {
      const rewrite = earlierSpelling(text, i, word, line, lineStart);
      const said = { anonymous: '{anonymous public:"…" | review:"…"}', only: '{only …}', otherwise: '{otherwise}', 'end only': '{end only}' }[word];
      problems.push(located(text, i, rewrite ? rewrite.end : i + word.length + 1,
        `${said} is an earlier spelling: draft.inator reads ${word === 'anonymous' ? '{access reviewers:"…" | otherwise:"…"}' : word === 'only' ? '{access …}' : word === 'otherwise' ? '{access otherwise}' : '{access end}'}.${rewrite ? ` Rewrite it as ${rewrite.replace}.` : ''}`, { spelling: true, rewrite }));
      if (rewrite && rewrite.end > i + 1) i = rewrite.end - 1; else depth++;
      continue;
    }
    if (depth || inShield(i)) {
      problems.push(located(text, i, i + 1 + TAG.length, `A passage for an audience can't go inside ${inShield(i) ? 'maths or an HTML comment' : 'another marker'}. Put it around the whole thing instead.`));
      depth++; continue;
    }
    const alone = !fenced[li] && text.slice(lineStart, i).trim() === '';
    const m = alone ? BLOCK_LINE.exec(earlier ? earlier.replace : line) : null;
    if (earlier) {
      sawEarlier = true;
      notes.push(located(text, earlier.start, earlier.end, `${line.trim()} is the earlier spelling, read as ${earlier.replace}.`, { spelling: true, rewrite: earlier }));
    } else sawAccess = true;
    if (m) {
      const isCase = !!m[1], list = names(m[2] || m[3]), options = splitOptions((m[4] || '').slice(1));
      const one = list.length === 1 && list[0];
      const lineR = { start: lineStart, end: lineEnd };
      if (!isCase && one === 'otherwise') {
        if (!block) problems.push(located(text, i, lineEnd, '{access otherwise} with no {access …} line before it.'));
        else if (block.otherwise) problems.push(located(text, i, lineEnd, 'A second {access otherwise} in one passage.'));
        else { endPart(lineStart); block.otherwise = { line: lineR, options }; }
      } else if (!isCase && one === 'end') {
        if (!block) problems.push(located(text, i, lineEnd, '{access end} with no {access …} line before it.'));
        else {
          endPart(lineStart);
          block.close = lineR; block.end = lineEnd; block.raw = text.slice(block.start, block.end);
          items.push(block); block = null;
        }
      } else if (list.some(x => RESERVED.includes(x))) {
        problems.push(located(text, i, lineEnd, `“${list.find(x => RESERVED.includes(x))}” is part of the grammar, not an audience: write {access case: name}, {access otherwise}, or {access end}.`));
      } else if (block && isCase && !block.otherwise) {
        endPart(lineStart); block.cases.push({ audiences: list, options, line: lineR, form: 'case' });
      } else if (block) {
        problems.push(located(text, i, lineEnd, isCase ? '{access case: …} after {access otherwise}: the otherwise part comes last.' : 'Passages for an audience can\'t be nested: close the one above with {access end} first (or start its next case with {access case: …}).'));
      } else block = { kind: 'block', start: lineStart, cases: [{ audiences: list, options, line: lineR, form: isCase ? 'case' : 'plain' }], otherwise: null };
      i = lineEnd - 1; continue;
    }
    const r = readInline(text, i);
    if (r.error) {
      // A block word mid-line is a mistake, never prose.
      const bw = new RegExp(`^\\{${TAG}[ \\t]+(?:case[ \\t]*:|otherwise\\}|end\\})`).exec(text.slice(i, i + 30));
      problems.push(bw ? located(text, i, Math.min((text.indexOf('}', i) + 1) || lineEnd, lineEnd), `${bw[0].replace(/[ \t]*:$/, ':')}… must be on a line of its own.`) : located(text, r.errorAt, r.end, r.error));
      depth++; continue;
    }
    const item = { kind: 'inline', start: i, end: r.end, raw: text.slice(i, r.end), options: r.options };
    const seen = new Set();
    for (const o of r.options) { if (seen.has(o.key)) problems.push(located(text, o.valueStart, o.valueEnd, `${o.key}: is given twice in one passage.`)); seen.add(o.key); }
    if (block) problems.push(located(text, i, r.end, 'Passages for an audience can\'t be nested: this one is inside an {access …} block.'));
    else items.push(item);
    i = r.end - 1;
  }
  if (block) { const l = block.cases[0].line; problems.push(located(text, l.start, l.end, `${text.slice(l.start, l.end).trim()} is never closed: add {access end} on a line of its own after the passage.`)); }
  // Mixed spellings in one text: no leniency, so every earlier marker is a problem again, with its rewriting.
  if (sawEarlier && sawAccess) {
    const strict = findAudience(text, { ...access, acceptEarlier: false });
    for (const p of strict.problems) if (p.spelling) p.message += ' This text mixes the earlier spelling with {access …}, so the earlier one isn’t accepted here: write every passage one way.';
    return strict;
  }
  // Audiences the site doesn't have (`groups`).
  if (groups) {
    const unknown = list => list.filter(a => !groups.has(a));
    const say = list => `${list.map(a => `“${a}”`).join(', ')} ${list.length === 1 ? 'isn’t an audience' : 'aren’t audiences'} this site has (it has ${[...groups].join(', ') || 'none'}).`;
    for (const it of items) {
      if (it.kind === 'block') for (const c of it.cases) { const u = unknown(c.audiences); if (u.length) problems.push(located(text, c.line.start, c.line.end, say(u), { audience: u })); }
      else for (const o of it.options) if (o.key !== 'otherwise' && !groups.has(o.key)) problems.push(located(text, text.lastIndexOf(o.key, o.valueStart), o.valueEnd, say([o.key]), { audience: [o.key] }));
    }
  }
  const seenAt = new Set();
  return { items, problems: problems.sort((a, b) => a.start - b.start).filter(p => !seenAt.has(p.start) && seenAt.add(p.start)), notes };
}

/**
 * What the editor offers for audiences, from mountEditor's options: `copies`, View → Audience's list (the host's
 * `audiences`, or Public and Reviewer copy; none with `audiences: false`), each { id, label, audiences }; `reviewer`,
 * the copy with id 'reviewers' or null (with it come View → Audience: Reviewer copy and File → Download reviewer copy);
 * and `anonymous`, whether Insert → Anonymous wording… and Tools → Check anonymity… are offered (a reviewer copy, and
 * `insert` not `false` or `{ anonymous: false }`: a host whose grammar refuses what they write turns them off).
 */
export function audienceOffers(o = {}) {
  const copies = o.audiences === false ? [] : (Array.isArray(o.audiences) && o.audiences.length ? o.audiences : [{ id: PUBLIC, label: 'Public' }, { id: REVIEWERS, label: 'Reviewer copy' }])
    .map(a => ({ id: String(a.id), label: a.label || String(a.id), audiences: [].concat(a.audiences || a.id).map(String) }));
  const reviewer = copies.find(a => a.id === REVIEWERS) || null;
  return { copies, reviewer, anonymous: !!reviewer && o.insert !== false && o.insert?.anonymous !== false };
}

const groupsOf = audience => (audience instanceof Set ? audience : new Set([].concat(audience ?? PUBLIC).map(String)));

/** Which option of an inline passage a reader reads: the option, or null (nothing). */
export function inlineChoice(item, audience) {
  const groups = groupsOf(audience);
  return item.options.find(o => o.key !== 'otherwise' && groups.has(o.key)) || item.options.find(o => o.key === 'otherwise') || null;
}
/** Which part of a block a reader sees: { start, end } (maybe empty), or null (nothing). */
export function blockChoice(item, audience) {
  const groups = groupsOf(audience);
  const c = item.cases.find(x => x.audiences.some(a => groups.has(a)));
  return c ? c.part : item.otherwise ? item.otherwise.part : null;
}

/**
 * The stretches of the text a reader sees, in order: { start, end } over the original text, with `inline` or `block`
 * (the passage) when the stretch is inside one. Problems make this best-effort; resolveAudience() says.
 */
export function visibleRanges(text, audience, found = findAudience(text)) {
  const out = [];
  let at = 0;
  for (const it of found.items) {
    if (it.start > at) out.push({ start: at, end: it.start });
    if (it.kind === 'inline') { const o = inlineChoice(it, audience); if (o) out.push({ start: o.valueStart, end: o.valueEnd, inline: it }); }
    else { const p = blockChoice(it, audience); if (p && p.end > p.start) out.push({ start: p.start, end: p.end, block: it }); }
    at = it.end;
  }
  if (at < text.length) out.push({ start: at, end: text.length });
  return out;
}

/**
 * The text for an audience, and the problems found. Text with no passages comes back as it was, byte for byte. A
 * block's marker lines go, each with its line ending; a block that shows nothing goes with one of the blank lines
 * around it, so paragraphs stay one blank line apart. An inline passage that reads nothing takes a space before it
 * with it when a space or punctuation follows.
 * @param {string} text
 * @param {string|string[]} [audience='public']  The reader's audience or audiences.
 * @param {object} [access]  The host's grammar: { groups, acceptEarlier } (findAudience).
 * @returns {{ text: string, problems: Array, notes: Array }}
 */
export function resolveAudience(text, audience = PUBLIC, access) {
  text = String(text ?? '');
  const found = findAudience(text, access);
  if (!found.items.length) return { text, problems: found.problems, notes: found.notes };
  const groups = groupsOf(audience);
  let out = '', at = 0;
  for (const it of found.items) {
    let before = text.slice(at, it.start), piece, next = it.end;
    if (it.kind === 'inline') {
      const o = inlineChoice(it, groups);
      piece = o ? o.value : '';
      if (!piece && / $/.test(before) && (text[next] === ' ' || /^[.,;:!?)]/.test(text.slice(next)))) before = before.slice(0, -1);
    } else {
      const p = blockChoice(it, groups);
      piece = p ? text.slice(p.start, p.end) : '';
      if (text[next] === '\n') next++;
      if (!piece.trim()) {
        piece = '';
        const blankAfter = /^[ \t]*\n/.exec(text.slice(next));
        if (blankAfter && (before === '' || /\n[ \t]*\n$/.test(before))) next += blankAfter[0].length;
      }
    }
    out += before + piece;
    at = next;
  }
  return { text: out + text.slice(at), problems: found.problems, notes: found.notes };
}

/**
 * The text for an audience ('public', 'reviewers', or a host's audience or audiences). Throws AudienceError, listing
 * each problem with its line and column, rather than give a copy that might hold the wrong words.
 */
export function audienceText(text, audience = PUBLIC, access) {
  const r = resolveAudience(text, audience, access);
  if (r.problems.length) throw new AudienceError(r.problems);
  return r.text;
}

/**
 * Whether a reader's audiences make an anonymous copy: one that includes `reviewers` (the editor's reviewer copy, or a
 * host's copy that names it). Such a copy leaves out what names the authors outside the passages too: the front
 * matter (author, authors), comments (their authors), and `{author}` in headers and footers.
 */
export function isAnonymous(audience) { return groupsOf(audience).has(REVIEWERS); }

/**
 * A copy of a whole page for an audience, as a file to send: the front matter left out (it names the authors), every
 * comment taken out (comments are never published, and name their authors), then the passages chosen
 * (resolveAudience). `{ text, problems, notes }`; a copy with problems must not be sent (audienceCopyText throws).
 */
export function audienceCopy(text, audience = PUBLIC, access) {
  text = String(text ?? '');
  const { frontMatter, body } = splitFrontMatter(text);
  const copy = resolveAudience(hasComments(body) ? stripComments(body) : body, audience, access);
  if (!copy.problems.length && !copy.notes.length || !frontMatter && !hasComments(body)) return copy;
  // Problems and notes located in the text as given (its lines and columns): read again with the front matter and
  // the comments blanked to spaces, so every offset stays where it was.
  const blank = frontMatter.replace(/[^\n]/g, ' ') + (hasComments(body) ? blankComments(body) : body);
  const located = resolveAudience(blank, audience, access);
  return { text: copy.text, problems: located.problems, notes: located.notes };
}
/** audienceCopy's text, or an AudienceError (each problem located) rather than a copy that may hold the wrong words. */
export function audienceCopyText(text, audience = PUBLIC, access) {
  const r = audienceCopy(text, audience, access);
  if (r.problems.length) throw new AudienceError(r.problems);
  return r.text;
}

/**
 * Zones for merges (merge.js's `zones` option, docs/merging.md 3a), from this grammar: marker lines and an inline
 * passage's syntax are markers; a block case's part is zone "access:a,b" and its otherwise part "otherwise:<every
 * case's audiences>"; an inline value is zone "access:<audience>" (or "otherwise:…"); problems are problems.
 */
export function audienceZones(text, access) {
  const found = findAudience(text, access), out = [];
  for (const it of found.items) {
    if (it.kind === 'block') {
      const all = [...new Set(it.cases.flatMap(c => c.audiences))].join(',');
      for (const c of it.cases) {
        out.push({ ...c.line, marker: true });
        if (c.part.end > c.part.start) out.push({ ...c.part, zone: 'access:' + c.audiences.join(',') });
      }
      if (it.otherwise) {
        out.push({ ...it.otherwise.line, marker: true });
        if (it.otherwise.part.end > it.otherwise.part.start) out.push({ ...it.otherwise.part, zone: 'otherwise:' + all });
      }
      out.push({ ...it.close, marker: true });
    } else {
      const named = it.options.filter(o => o.key !== 'otherwise').map(o => o.key).join(',');
      let at = it.start;
      for (const o of it.options) {
        if (o.valueStart > at) out.push({ start: at, end: o.valueStart, marker: true });
        if (o.valueEnd > o.valueStart) out.push({ start: o.valueStart, end: o.valueEnd, zone: o.key === 'otherwise' ? 'otherwise:' + named : 'access:' + o.key });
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
 * Write an inline passage. `values` maps audience → wording ({ reviewers: 'One', otherwise: 'Our' }), in the order
 * to write them. With `was` (the passage as found), its options stay where they were and as written while their values
 * don't change; options not in `values` are kept; a changed value is written quoted in place; null takes one out; a
 * new one goes at the end.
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
  for (const [k, v] of Object.entries(values)) if (!done.has(k) && v != null) out.push(`${k}:${quoteValue(v)}`);
  return `{${TAG} ${out.join(' | ')}}`;
}

/**
 * Write a block. `cases`: [{ audiences, text, options? }]; `otherwise`: a string, or null for none. The first case is
 * written `{access X}` (or `{access case: X}` with `form: 'case'`, as a case block reads better with several), each
 * later one `{access case: X}`. A part's text is trimmed of blank lines at its ends.
 */
export function writeBlock({ cases, otherwise = null, form = cases.length > 1 ? 'case' : 'plain' }) {
  const trim = s => String(s ?? '').replace(/^\n+|\n+$/g, '');
  const head = (c, i) => `{${TAG} ${i || form === 'case' ? 'case: ' : ''}${c.audiences.join(', ')}${c.options?.length ? ' | ' + c.options.join(' | ') : ''}}`;
  const out = [];
  cases.forEach((c, i) => { out.push(head(c, i)); if (trim(c.text)) out.push(trim(c.text)); });
  if (otherwise != null) { out.push(`{${TAG} otherwise}`); if (trim(otherwise)) out.push(trim(otherwise)); }
  out.push(`{${TAG} end}`);
  return out.join('\n');
}

/** Is this wording more than a phrase (paragraphs, a heading, a list, a fence, a table)? Then it needs the block. */
export const needsBlock = s => /\n[ \t]*\n/.test(s) || (/\n/.test(s) && /^\s*(#{1,6}\s|[-*+]\s|\d+[.)]\s|>|```|~~~|\||\{)/m.test(s));

/**
 * Public and reviewer wording as written: `{access reviewers:"R" | otherwise:"P"}` for a phrase, else the block
 * `{access reviewers}` R `{access otherwise}` P `{access end}`. Empty reviewer wording leaves it out of the reviewer copy.
 */
export function writeAnonymous(publicText, reviewText = '') {
  if (needsBlock(publicText) || needsBlock(reviewText)) return writeBlock({ cases: [{ audiences: [REVIEWERS], text: reviewText }], otherwise: publicText });
  return writeInline({ [REVIEWERS]: reviewText, otherwise: publicText });
}

/**
 * What a passage says for the editor's two copies: { public, reviewers } (the wording each reads, '' for nothing),
 * `simple` when it's exactly a reviewers/otherwise pair the Anonymous dialog can change, and `audiences`.
 */
export function describePassage(it, text = '') {
  if (it.kind === 'inline') {
    const pick = a => { const o = inlineChoice(it, a); return o ? o.value : ''; };
    const keys = it.options.map(o => o.key);
    return { public: pick(PUBLIC), reviewers: pick(REVIEWERS), audiences: keys,
      simple: keys.length === 2 && keys.includes(REVIEWERS) && keys.includes('otherwise') };
  }
  const part = p => (p ? text.slice(p.start, p.end).replace(/\n$/, '') : '');
  const audiences = it.cases.flatMap(c => c.audiences);
  return { public: part(blockChoice(it, PUBLIC)), reviewers: part(blockChoice(it, REVIEWERS)), audiences,
    simple: it.cases.length === 1 && audiences.length === 1 && audiences[0] === REVIEWERS && !it.cases[0].options.length };
}

/** Chips for Tidy view: an inline passage as one chip; a block's marker lines one chip each. */
export function audienceChips(text, found = findAudience(text)) {
  const words = s => { const t = String(s).replace(/\{[^{}]*\}/g, '…').replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim(); return t.length > 40 ? t.slice(0, 39).trimEnd() + '…' : t; };
  const who = a => (a === 'otherwise' ? 'everyone else' : a);
  const out = [];
  for (const it of found.items) {
    if (it.kind === 'inline') {
      const d = describePassage(it);
      const label = d.simple ? `${words(d.public) || '(nothing)'} ⇄ ${d.reviewers ? words(d.reviewers) : 'omitted for reviewers'}`
        : it.options.map(o => `${who(o.key)}: ${words(o.value) || '(nothing)'}`).join(' · ');
      const said = d.simple ? `Anonymous wording: the public copy reads “${words(d.public)}”; ${d.reviewers ? `the reviewer copy reads “${words(d.reviewers)}”` : 'the reviewer copy leaves it out'}`
        : `Wording by audience: ${it.options.map(o => `${who(o.key)} ${o.value ? `reads “${words(o.value)}”` : 'reads nothing'}`).join('; ')}`;
      out.push({ from: it.start, to: it.end, kind: 'access', text: label, explain: explainAccess({ options: it.options.map(o => ({ key: o.key, value: words(o.value) })) }), title: `${said}. Click, or press Enter just before it, to change it.` });
      continue;
    }
    const d = describePassage(it, text);
    it.cases.forEach((c, i) => {
      const list = c.audiences.join(', ');
      const label = d.simple ? `Reviewers read${c.part.end > c.part.start ? '' : ': nothing'}` : `${i ? 'Or ' : ''}${list} read${c.audiences.length === 1 && !/s$/.test(list) ? 's' : ''}`;
      out.push({ from: c.line.start, to: c.line.end, kind: 'access', text: label, explain: explainAccess({ audience: c.audiences }),
        title: `${i ? 'The next case' : 'The start of a passage'}: what ${list} read${c.part.end > c.part.start ? ' follows' : ' is nothing'}. Click, or press Enter just before it, to change it.` });
    });
    if (it.otherwise) out.push({ from: it.otherwise.line.start, to: it.otherwise.line.end, kind: 'access', text: d.simple ? 'Public copy reads' : 'Everyone else reads', explain: explainAccess({ otherwise: true }),
      title: `{access otherwise}: what everyone else${d.simple ? ', the public copy included,' : ''} reads follows. Click to change the passage.` });
    out.push({ from: it.close.start, to: it.close.end, kind: 'access', text: 'End of passage by audience', explain: explainAccess({ end: true }), title: '{access end}: the end of the passage. Click to change it.' });
  }
  return out;
}
