// draft.inator: page breaks for print and PDF (docs/data-contract.md, "Page breaks").
//
//   {pagebreak}
//
// on a line of its own starts a new page when the article is printed or saved as a PDF. On screen it's a labelled
// marker (a dashed rule saying "Page break"); in print the marker is hidden and only the break is left. Options after
// the keyword ({pagebreak odd}) are for later: they're read and kept as written, and for now every break is a plain
// one. Text that only mentions {pagebreak} inside a line, and any in code, stays text.
// Plain browser JavaScript, no dependencies.

/** The line: up to three spaces, `{pagebreak}` or `{pagebreak options}`, then only spaces. */
export const PAGE_BREAK = /^ {0,3}\{pagebreak(?:[ \t]+([^{}\n]*?))?[ \t]*\}[ \t]*$/;

/** What Insert, Page break writes. */
export const PAGE_BREAK_LINE = '{pagebreak}';

/** The HTML a host renders for a page break (the class's print rule does the breaking). */
export const PAGE_BREAK_HTML = '<div class="page-break" role="separator" aria-label="Page break"><span>Page break</span></div>';

/**
 * The page breaks in Markdown, outside fenced code (``` and ~~~) and outside inline code.
 * @param {string} text
 * @param {(at: number) => boolean} [inCode]  Another test for code (the editor's), checked as well.
 * @returns {Array<{ kind: 'pagebreak', start: number, end: number, raw: string, options: string }>}
 */
export function findPageBreaks(text, inCode = () => false) {
  const found = [];
  let at = 0, fence = null;
  for (const line of String(text).split('\n')) {
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) { if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !line.slice(f[0].length).trim()) fence = null; }
    else if (f) fence = f[1];
    else {
      const m = PAGE_BREAK.exec(line);
      if (m && !inCode(at)) found.push({ kind: 'pagebreak', start: at, end: at + line.length, raw: line, options: (m[1] || '').trim() });
    }
    at += line.length + 1;
  }
  return found;
}

/** What a chip in Tidy view shows for a page break. */
export function pageBreakChip(b) {
  return { from: b.start, to: b.end, kind: 'pagebreak', text: 'Page break',
    title: `Page break${b.options ? ` (${b.options})` : ''}: a new page starts here in print and PDF.` };
}

/**
 * Where Insert, Page break goes: its own paragraph at the cursor (or in place of the selection), with blank lines
 * around it as needed.
 * @returns {{ text: string, caret: number }}  The text to put in, and where the cursor goes after it, from its start.
 */
export function pageBreakInsert(value, start, end = start) {
  const before = value.slice(0, start), after = value.slice(end);
  const pre = !before ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const post = after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  const text = pre + PAGE_BREAK_LINE + post;
  return { text, caret: text.length };
}
