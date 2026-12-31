// draft.inator: Copy report, for any tool dialog that sums something up (Tools → Count… first; later Check anonymity,
// Compare versions, Who wrote what, Proofread's results, and To check lists). Randal (24 Dec 2026): "copy of tool
// summaries should be a general goal", so a writer can paste one into an email.
//
// A report is plain data: { title, date, sections: [{ heading, columns?, rows: [[label, value, …]], note?, align? }], notes? }.
// Values line up on the right, as numbers do; `align: 'left'` is for a section of words.
// reportText() writes it as plain text, columns lined up; reportHTML() as a simple HTML table per section (the second
// clipboard flavor, for mail programs that paste tables); copyReport() puts both on the clipboard, and where the
// browser won't, hands the text to a fallback that shows it selected for ⌘C. Plain browser JavaScript; the first two
// also run in Node (test/report.test.js).

const str = v => (v === null || v === undefined ? '' : String(v));
const esc = s => str(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * A date as a report gives it: "24 Dec 2026".
 * @param {Date} [d]
 * @returns {string}
 */
export function reportDate(d = new Date()) {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

/**
 * A report as plain text: the title, the date, then each section (its heading, its column headers if any, its rows
 * with the labels padded and the values lined up on the right, and its note), and the notes, one per line.
 * @param {{ title?: string, date?: string, sections?: Array<{ heading?: string, columns?: string[]|null, rows?: Array<Array<string|number>>, note?: string, align?: 'left' }>, notes?: string[] }} report
 * @returns {string}
 */
export function reportText(report = {}) {
  const out = [];
  if (report.title) out.push(str(report.title));
  if (report.date) out.push(str(report.date));
  for (const s of report.sections || []) {
    if (out.length) out.push('');
    if (s.heading) out.push(str(s.heading));
    const rows = (s.rows || []).map(r => r.map(str));
    const head = s.columns ? ['', ...s.columns.map(str)] : null;
    const all = head ? [head, ...rows] : rows;
    const n = Math.max(0, ...all.map(r => r.length));
    const width = Array.from({ length: n }, (_, i) => Math.max(0, ...all.map(r => (r[i] || '').length)));
    const line = r => Array.from({ length: n }, (_, i) => (i === 0 || s.align === 'left' ? (r[i] || '').padEnd(width[i]) : (r[i] || '').padStart(width[i]))).join('  ').trimEnd();
    for (const r of all) out.push(line(r));
    if (s.note) out.push(str(s.note));
  }
  const notes = (report.notes || []).filter(Boolean);
  if (notes.length) { out.push(''); for (const t of notes) out.push(str(t)); }
  return out.join('\n') + '\n';
}

/**
 * A report as simple HTML: the title in bold and the date, then a table per section (its heading as the caption,
 * column headers if any, a header cell naming each row), its note, and the notes. Everything is escaped.
 * @param {object} report  As reportText takes.
 * @returns {string}
 */
export function reportHTML(report = {}) {
  const out = [];
  if (report.title || report.date) out.push(`<p>${report.title ? `<strong>${esc(report.title)}</strong>` : ''}${report.title && report.date ? '<br>' : ''}${esc(report.date)}</p>`);
  for (const s of report.sections || []) {
    const side = s.align === 'left' ? 'left' : 'right';
    const head = s.columns ? `<thead><tr><td></td>${s.columns.map(c => `<th scope="col" align="${side}">${esc(c)}</th>`).join('')}</tr></thead>` : '';
    const body = (s.rows || []).map(r => `<tr><th scope="row" align="left">${esc(r[0])}</th>${r.slice(1).map(v => `<td align="${side}">${esc(v)}</td>`).join('')}</tr>`).join('');
    out.push(`<table border="1" cellpadding="4" cellspacing="0">${s.heading ? `<caption align="top">${esc(s.heading)}</caption>` : ''}${head}<tbody>${body}</tbody></table>`);
    if (s.note) out.push(`<p>${esc(s.note)}</p>`);
  }
  for (const t of (report.notes || []).filter(Boolean)) out.push(`<p>${esc(t)}</p>`);
  return out.join('\n');
}

/**
 * Put a report on the clipboard: plain text and, where the browser takes it, the HTML table too. Call it straight from
 * a click or a key (browsers only let a page write the clipboard then). Where there is no clipboard, or it refuses,
 * `fallback(text)` is called so the dialog can show the text selected for the writer to copy.
 * @param {object} report  As reportText takes.
 * @param {{ announce?: (msg: string) => void, fallback?: (text: string) => void, clipboard?: object }} [o]
 *   `announce` says "Copied" (or how to copy it by hand) to a screen reader; `clipboard` is for tests.
 * @returns {Promise<'copied'|'manual'>}
 */
export async function copyReport(report, { announce = () => {}, fallback = null, clipboard = globalThis.navigator?.clipboard } = {}) {
  const text = reportText(report), html = reportHTML(report);
  const manual = () => {
    if (fallback) fallback(text);
    announce(`This browser won’t copy for the page: the report is selected; press ${/Mac|iPhone|iPad/.test(globalThis.navigator?.platform || '') ? '⌘C' : 'Ctrl+C'} to copy it.`);
    return 'manual';
  };
  try {
    const Item = globalThis.ClipboardItem;
    if (clipboard && typeof clipboard.write === 'function' && typeof Item === 'function') {
      await clipboard.write([new Item({ 'text/plain': new Blob([text], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]);
    } else if (clipboard && typeof clipboard.writeText === 'function') {
      await clipboard.writeText(text);
    } else return manual();
  } catch {
    // Some browsers take plain text but not HTML: try that before asking the writer to copy it by hand.
    try { if (clipboard && typeof clipboard.writeText === 'function') await clipboard.writeText(text); else return manual(); } catch { return manual(); }
  }
  announce('Copied');
  return 'copied';
}
