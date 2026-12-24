// draft.inator: option values in a marker line ({figure …}, {table …}). The rule (Randal, 26 Nov 2026): a value may
// hold whole {…} markers (braces two deep) and $…$ maths, kept exactly as written, such as
//   caption:"Sample size against $p$ {cite guest-2006 | cue:"Guest et al. 2006"}"
// Inside a marker or maths nothing is an escape, and quotes and pipes don't end anything. Elsewhere a backslash escapes
// the next character (citation.inator's notation), and a writer escapes quotes, backslashes, and braces that aren't
// part of a whole marker or maths (\{, \}). Escaped braces that would pair up once unescaped ("the set \{a, b\}") are
// text, not a marker: the value as read keeps them as \{ and \}, and they are written back so.
//
// src/blocks/figure.js is a classic script (Sveltia loads it without modules), so it keeps its own copy of these
// functions; test/tables.test.js checks the two agree. Change both together. Plain JavaScript, no dependencies.

/** s[i] is "{": the index after its matching "}", or -1 (unbalanced, across a line, or nested deeper than `deep`). */
export function braceEnd(s, i, deep) {
  for (let j = i, depth = 0; j < s.length; j++) {
    const c = s[j];
    if (c === '\\') { j++; continue; }
    if (c === '\n') return -1;
    if (c === '{' && ++depth > (deep || Infinity)) return -1;
    else if (c === '}' && --depth === 0) return j + 1;
  }
  return -1;
}

/** s[i] is "$": the index after the closing "$", or -1 (Pandoc's rule, so "$5 and $10" isn't maths; no quote inside). */
export function mathEnd(s, i) {
  if (s[i + 1] === '$' || !s[i + 1] || /\s/.test(s[i + 1])) return -1;
  for (let j = i + 1; j < s.length; j++) {
    const c = s[j];
    if (c === '\\') { j++; continue; }
    if (c === '\n' || c === '"') return -1;   // never across a line, or past a quote (the end of a value)
    if (c === '$' && !/\s/.test(s[j - 1]) && !/\d/.test(s[j + 1] || '')) return j + 1;
  }
  return -1;
}

/**
 * Walk a value: each({ raw: a marker or maths, as is } | { esc: "\x", as written } | { ch: one character } | { lit: a
 * backslash that is text, "\\" before a brace }). `escapes`: true for a value as the tag writes it (a backslash escapes
 * anything); 'form' for a value as read (as a form holds it), where a backslash is text except before a brace: "\{" is
 * a literal brace and "\\" a backslash. `deep`: markers nested deeper aren't whole.
 */
export function walk(s, escapes, each, deep) {
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (c === '\\' && escapes === 'form') {
      let k = 0; while (s[i + k] === '\\') k++;
      if (/[{}]/.test(s[i + k] || '')) {
        for (let p = 0; p < k >> 1; p++) each({ lit: '\\\\' });
        i += k & ~1;
        if (k & 1) { each({ esc: s.slice(i, i + 2) }); i += 2; }
      } else for (; k > 0; k--, i++) each({ ch: '\\' });
      continue;
    }
    const e = c === '{' ? braceEnd(s, i, deep) : c === '$' ? mathEnd(s, i) : -1;
    if (e > 0) { each({ raw: s.slice(i, e) }); i = e; }
    else if (escapes === true && c === '\\' && i + 1 < s.length) { each({ esc: s.slice(i, i + 2) }); i += 2; }
    else { each({ ch: c }); i++; }
  }
}

/** Split options on `sep` outside quotes, markers, and maths; escapes stay as written. Parts are trimmed. */
export function splitValues(s, sep = '|') {
  const out = []; let cur = '', q = false;
  walk(s, true, t => {
    if (t.raw || t.esc) { cur += t.raw || t.esc; return; }
    if (t.ch === '"') q = !q;
    if (t.ch === sep && !q) { out.push(cur); cur = ''; return; }
    cur += t.ch;
  });
  out.push(cur);
  return out.map(x => x.trim());
}

/**
 * A value as written (quoted or bare) to its text. Escapes are undone, except an escaped brace that would then make a
 * whole marker with another brace: it stays \{. A backslash just before a brace reads as "\\", so the text's own
 * reading (walk, 'form') says the same thing.
 */
export function unquoteValue(v) {
  v = v.trim();
  if (v.length > 1 && v[0] === '"' && v[v.length - 1] === '"') v = v.slice(1, -1);
  const toks = [], keep = {};
  let out;
  walk(v, true, t => { toks.push(t); });
  for (let more = true; more;) {
    const pieces = toks.map((t, n) => {
      if (t.esc === '\\\\') return { lit: true };
      if (t.esc && /[{}]/.test(t.esc[1])) return keep[n] ? { text: t.esc, brace: true } : { text: t.esc[1], brace: true, loose: n };
      return { text: t.raw || (t.esc ? t.esc[1] : t.ch) };
    });
    const loose = [];
    out = '';
    pieces.forEach((x, n) => {
      if (x.lit) {
        let j = n + 1; while (pieces[j] && pieces[j].lit) j++;
        out += pieces[j] && (pieces[j].brace || /^[{}]/.test(pieces[j].text)) ? '\\\\' : '\\';
        return;
      }
      if (x.loose !== undefined) loose.push([out.length, x.loose]);
      out += x.text;
    });
    const inMarker = {}; let at = 0;
    walk(out, 'form', t => {
      const w = t.raw || t.esc || t.lit || t.ch;
      if (t.raw) for (let k = 0; k < w.length; k++) inMarker[at + k] = true;
      at += w.length;
    });
    more = false;
    loose.forEach(l => { if (inMarker[l[0]]) { keep[l[1]] = true; more = true; } });
  }
  return out;
}

// A written value whose braces nest at most two deep, as a marker line's pattern allows (the Figure block's).
const BRACES = /^(?:[^{}\\\n]|\\.|\{(?:[^{}\\\n]|\\.|\{(?:[^{}\\\n]|\\.)*\})*\})*$/;

/** Escape the braces in s that don't pair up (\x skipped): for maths that would otherwise unbalance the line. */
export function escapeLoneBraces(s) {
  const open = [], lone = {};
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\') i++;
    else if (s[i] === '{') open.push(i);
    else if (s[i] === '}') { if (open.length) open.pop(); else lone[i] = true; }
  }
  open.forEach(i => { lone[i] = true; });
  return s.replace(/[\s\S]/g, (c, i) => (lone[i] ? '\\' + c : c));
}

/**
 * Text to a quoted value: markers and maths go in as they are; quotes, backslashes, and braces outside them are
 * escaped. `how`: 'bare' leaves lone braces bare; 'strict' also escapes markers nested more than two deep, and lone
 * braces inside maths; 'dollar' is 'strict' and escapes every "$" outside whole maths too ("$a\$"). Without `how`:
 * the first of the usual form, 'bare', and 'strict' that reads back as the same text with braces at most two deep (as
 * the Figure block's pattern needs), else 'dollar'.
 */
export function quoteValue(v, how) {
  if (!how) {
    for (const h of ['escape', 'bare', 'strict']) {
      const q = quoteValue(v, h);
      if (BRACES.test(q) && unquoteValue(q) === String(v)) return q;
    }
    return quoteValue(v, 'dollar');
  }
  let out = '';
  const strict = how === 'strict' || how === 'dollar', special = how === 'bare' ? /["\\]/ : how === 'dollar' ? /["\\{}$]/ : /["\\{}]/;
  walk(String(v), 'form', t => {
    out += t.raw ? (strict && t.raw[0] === '$' ? escapeLoneBraces(t.raw) : t.raw) :
      t.lit || t.esc || (special.test(t.ch) ? '\\' + t.ch : t.ch);
  }, strict ? 2 : 0);
  return '"' + out + '"';
}
