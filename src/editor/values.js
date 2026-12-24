// draft.inator: option values in a marker line ({figure …}, {table …}). The rule (Randal, 26 Nov 2026): a value may
// hold whole {…} markers (braces two deep) and $…$ maths, kept exactly as written, such as
//   caption:"Sample size against $p$ {cite guest-2006 | cue:"Guest et al. 2006"}"
// Inside a marker or maths nothing is an escape, and quotes and pipes don't end anything. Elsewhere a backslash escapes
// the next character (citation.inator's notation), and a writer escapes quotes, backslashes, and braces.
//
// src/blocks/figure.js is a classic script (Sveltia loads it without modules), so it keeps its own copy of these few
// functions; test/tables.test.js checks the two agree. Change both together. Plain JavaScript, no dependencies.

/** s[i] is "{": the index after its matching "}", or -1 (unbalanced, nested deeper than two, or across a line). */
export function braceEnd(s, i) {
  for (let j = i, depth = 0; j < s.length; j++) {
    const c = s[j];
    if (c === '\\') { j++; continue; }
    if (c === '\n') return -1;
    if (c === '{') { if (++depth > 2) return -1; }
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

/** Walk a value: each({ raw: a marker or maths, as is } | { esc: "\x", as written } | { ch: one character }). */
export function walk(s, escapes, each) {
  for (let i = 0; i < s.length;) {
    const c = s[i], e = c === '{' ? braceEnd(s, i) : c === '$' ? mathEnd(s, i) : -1;
    if (e > 0) { each({ raw: s.slice(i, e) }); i = e; }
    else if (escapes && c === '\\' && i + 1 < s.length) { each({ esc: s.slice(i, i + 2) }); i += 2; }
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

/** A value as written (quoted or bare) to its text: escapes undone outside markers and maths. */
export function unquoteValue(v) {
  v = v.trim();
  if (v.length > 1 && v[0] === '"' && v[v.length - 1] === '"') v = v.slice(1, -1);
  let out = '';
  walk(v, true, t => { out += t.raw || (t.esc ? t.esc[1] : t.ch); });
  return out;
}

/**
 * Text to a quoted value: markers and maths go in as they are; quotes, backslashes, and braces outside them are
 * escaped. A "$" stays bare ("$5 and $10") unless that would read back as maths; then every bare "$" is escaped.
 */
export function quoteValue(v) {
  const write = dollar => {
    let out = '';
    walk(String(v), false, t => { out += t.raw || ((dollar ? /["\\{}$]/ : /["\\{}]/).test(t.ch) ? '\\' + t.ch : t.ch); });
    return '"' + out + '"';
  };
  const q = write(false);
  return unquoteValue(q) === String(v) ? q : write(true);
}
