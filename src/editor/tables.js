// draft.inator: tables. A table is an ordinary Markdown (GFM) table, optionally wrapped so it can have a caption, a
// label (numbered on its own: Table 1, Table 2, apart from figures and equations), notes, and a style from the site's
// list:
//
//   {table label:tab:themes | caption:"Themes found by sample size" | style:compact | notes:"Counts from 12 studies."}
//   | Interviews | Themes |
//   | ---: | ---: |
//   | 10 | 6 |
//   {/table}
//
// The table inside stays readable in any Markdown tool; the wrapper is a marker like a figure's. Pure functions here:
// read and write a table, read and write the wrapper, find the table the cursor is in, and turn a paste from a
// spreadsheet into rows. Options the editor doesn't know are kept as written. Plain JavaScript, no dependencies.

export const TABLE_LABEL = /^tab:[a-z0-9][a-z0-9_-]*$/;
export const TABLE_STYLES = ['', 'compact', 'striped', 'plain'];

/** Split one table row into cells: outer bars optional, "\|" is a bar inside a cell, `code` keeps its bars. */
export function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = []; let cur = '', code = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && s[i + 1] === '|') { cur += '\\|'; i++; continue; }
    if (c === '`') { let n = 1; while (s[i + n] === '`') n++; code = code === n ? 0 : code || n; cur += s.slice(i, i + n); i += n - 1; continue; }
    if (c === '|' && !code) { cells.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  cells.push(cur.trim());
  return cells;
}

const DELIM = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;
const alignOf = c => (/^:-+:$/.test(c) ? 'center' : /^-+:$/.test(c) ? 'right' : /^:-+$/.test(c) ? 'left' : '');

/**
 * Read a Markdown table: { header: [..], align: ['', 'left', 'center', 'right'], rows: [[..]] }, or null.
 * Cells are kept as written (their Markdown, escapes and all).
 */
export function parseTable(md) {
  const lines = md.replace(/\s+$/, '').split('\n');
  if (lines.length < 2 || !lines[0].includes('|') || !DELIM.test(lines[1])) return null;
  const header = splitRow(lines[0]), align = splitRow(lines[1]).map(alignOf);
  const width = Math.max(header.length, align.length);
  const pad = r => r.concat(Array(Math.max(0, width - r.length)).fill('')).slice(0, Math.max(width, r.length));
  const rows = lines.slice(2).filter(l => l.trim()).map(l => pad(splitRow(l)));
  const w = Math.max(width, ...rows.map(r => r.length));
  const fit = r => r.concat(Array(w - r.length).fill(''));
  return { header: fit(header), align: fit(align), rows: rows.map(fit) };
}

/** Write a table, its columns padded so the Markdown reads as a table too. A bar typed in a cell is escaped. */
export function writeTable({ header, align = [], rows = [] }) {
  const width = Math.max(header.length, ...rows.map(r => r.length), 1);
  const cell = c => String(c ?? '').replace(/\r?\n/g, ' ').replace(/(^|[^\\])\|/g, '$1\\|').trim();
  const all = [header, ...rows].map(r => Array.from({ length: width }, (_, i) => cell(r[i])));
  const size = Array.from({ length: width }, (_, i) => Math.max(3, ...all.map(r => r[i].length)));
  const line = r => '| ' + r.map((c, i) => c.padEnd(size[i])).join(' | ') + ' |';
  const delim = '| ' + size.map((n, i) => {
    const a = align[i] || '';
    return a === 'center' ? ':' + '-'.repeat(n - 2) + ':' : a === 'right' ? '-'.repeat(n - 1) + ':' : a === 'left' ? ':' + '-'.repeat(n - 1) : '-'.repeat(n);
  }).join(' | ') + ' |';
  return [line(all[0]), delim, ...all.slice(1).map(line)].join('\n');
}

/** A paste from Excel, Google Sheets, or Numbers (tab-separated, quoted cells may hold tabs, quotes, line breaks). */
export function parsePastedGrid(text) {
  const rows = []; let row = [], cur = '', q = false;
  const s = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"' && cur === '') q = true;
    else if (c === '\t') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  row.push(cur); rows.push(row);
  const w = Math.max(...rows.map(r => r.length));
  return rows.map(r => r.concat(Array(w - r.length).fill('')).map(c => c.replace(/\n/g, ' ').trim()));
}

/**
 * Cells copied from a spreadsheet, as a Markdown table; or null if the paste isn't a grid. A grid has at least two rows
 * and two columns, and every line has a tab (so ordinary text that happens to hold a tab stays text). The first row is
 * the header, as spreadsheets usually have one.
 */
export function pastedTable(text) {
  const s = String(text || '').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  if (!s.includes('\t') || !s.includes('\n')) return null;
  const rows = parsePastedGrid(s).filter(r => r.some(c => c !== ''));
  if (rows.length < 2 || rows[0].length < 2) return null;
  // Every line of the paste (outside quoted cells) has a tab: a quoted cell may hold a line break, so check rows.
  const lines = s.split('\n');
  if (!s.includes('"') && lines.some(l => l.trim() !== '' && !l.includes('\t'))) return null;
  return writeTable({ header: rows[0], rows: rows.slice(1) });
}

// ---------- The wrapper ----------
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
const unquote = v => (/^"(.*)"$/s.test(v) ? v.slice(1, -1).replace(/\\(.)/g, '$1') : v);
const quote = v => '"' + String(v).replace(/["\\]/g, '\\$&') + '"';
const KNOWN = ['label', 'caption', 'style', 'notes'];

/** `{table …}` options: { label, caption, style, notes, extra: ['other:option', …] } (extra kept as written). */
export function parseTableOptions(line) {
  const m = /^\{table(?:\s+(.*))?\}\s*$/.exec(line.trim());
  if (!m) return null;
  const o = { label: '', caption: '', style: '', notes: '', extra: [] };
  for (const part of splitOptions(m[1] || '')) {
    const kv = /^([a-z][a-z-]*):([\s\S]*)$/.exec(part);
    if (kv && KNOWN.includes(kv[1])) o[kv[1]] = unquote(kv[2].trim());
    else o.extra.push(part);
  }
  return o;
}

/** Write the opening line; empty options are left out, other options go back where they were (at the end). */
export function writeTableOptions({ label = '', caption = '', style = '', notes = '', extra = [] }) {
  const parts = [label && 'label:' + label, caption && 'caption:' + quote(caption), style && 'style:' + style, notes && 'notes:' + quote(notes), ...extra].filter(Boolean);
  return '{table' + (parts.length ? ' ' + parts.join(' | ') : '') + '}';
}

/** A wrapped table and its parts: whole range, options, and the table's own Markdown. */
export function writeTableBlock(options, table) {
  const wrapped = options && (options.label || options.caption || options.style || options.notes || options.extra?.length);
  return wrapped ? writeTableOptions(options) + '\n' + writeTable(table) + '\n{/table}' : writeTable(table);
}

/**
 * Every table in a text: { start, end, options|null, table, inner: {start, end} }. A wrapped table's range covers its
 * {table …} and {/table} lines; a bare one, its own lines. Fenced code is skipped.
 */
export function findTables(text) {
  const out = [], lines = text.split('\n'), starts = [];
  let at = 0; for (const l of lines) { starts.push(at); at += l.length + 1; }
  const endOf = i => starts[i] + lines[i].length;
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(lines[i]);
    if (fence) { if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null; continue; }
    if (f) { fence = f[1]; continue; }
    const opts = parseTableOptions(lines[i]);
    if (opts) {
      let j = i + 1; while (j < lines.length && !/^\s*\{\/table\}\s*$/.test(lines[j])) j++;
      if (j >= lines.length) continue;   // no {/table}: not a table block
      const innerText = lines.slice(i + 1, j).join('\n'), table = parseTable(innerText);
      if (table) out.push({ start: starts[i], end: endOf(j), options: opts, table, inner: { start: starts[i + 1], end: i + 1 < j ? endOf(j - 1) : starts[i + 1] } });
      i = j; continue;
    }
    if (lines[i].includes('|') && i + 1 < lines.length && DELIM.test(lines[i + 1])) {
      let j = i + 2; while (j < lines.length && lines[j].trim() && lines[j].includes('|')) j++;
      const table = parseTable(lines.slice(i, j).join('\n'));
      if (table) out.push({ start: starts[i], end: endOf(j - 1), options: null, table, inner: { start: starts[i], end: endOf(j - 1) } });
      i = j - 1;
    }
  }
  return out;
}

/** The table the cursor is in (or right at the edge of), or null. */
export const tableAt = (text, pos) => findTables(text).find(t => pos >= t.start && pos <= t.end) || null;
