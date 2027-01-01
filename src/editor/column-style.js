// draft.inator: the space and the line between a section's columns, `{break section | columns:2 | gap:1cm | divider:yes}`
// (docs/data-contract.md, "Breaks"). The line is a class, di-columns-divider. The gap is the writer's own length, so the
// wrapper carries it as data-di-column-gap, never a style attribute (a strict Content Security Policy refuses those):
// applyColumnGaps() sets it through the CSSOM in the preview, and columnStyleCSS() writes rules for print, Pages, and a
// downloaded page. Every value is checked here, so the text can't put other CSS on the page. An article with neither
// option gets no attribute, class, or rule. Pure, but for applyColumnGaps (given the elements).

const MM = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: 25.4 / 96 };
/** The widest gap a section can ask for, in millimeters (about 4 inches). */
export const MAX_GAP = 100;

/** Whether a gap is one the editor draws: 0, or a number with mm, cm, in, pt, pc, or px, up to MAX_GAP. */
export function validGap(v) {
  const m = /^(\d{1,4}(?:\.\d{1,3})?)(mm|cm|in|pt|pc|px)$/.exec(String(v ?? ''));
  return v === '0' || (!!m && m[1] * MM[m[2]] <= MAX_GAP);
}

/**
 * The CSS column-gap for a section of n columns: as written, but all its gaps together always less than half the
 * width, so a wide gap on a narrow page or screen leaves the columns room for words.
 */
export const gapValue = (gap, n) => `min(${gap === '0' ? '0px' : gap}, ${Math.round(5000 / n) / 100}%)`;

/** Give sections with data-di-column-gap their gap (the CSSOM; allowed under a strict policy). Returns how many. */
export function applyColumnGaps(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return 0;
  let n = 0;
  for (const d of root.querySelectorAll('.di-columns[data-di-column-gap]')) {
    const gap = d.getAttribute('data-di-column-gap'), columns = /\bdi-columns-([2-6])\b/.exec(d.className)?.[1];
    if (columns && validGap(gap)) { d.style.setProperty('column-gap', gapValue(gap, +columns)); n++; }
  }
  return n;
}

/** Rules for the gaps and dividers an article uses, under `scope`; '' when it uses none. */
export function columnStyleCSS(html, scope = '.di-paper') {
  const rules = new Set(), s = String(html ?? '');
  for (const [tag, n] of s.matchAll(/<div class="di-columns di-columns-([2-6])\b[^>]*>/g)) {
    const gap = /\sdata-di-column-gap="([^"]*)"/.exec(tag)?.[1];
    if (validGap(gap)) rules.add(`${scope} .di-columns-${n}[data-di-column-gap="${gap}"] { column-gap: ${gapValue(gap, +n)}; }`);
    if (/^[^>]*class="[^"]*\bdi-columns-divider\b/.test(tag)) rules.add(`${scope} .di-columns-divider { column-rule: .5pt solid #777; }`);
  }
  return [...rules].join('\n');
}
