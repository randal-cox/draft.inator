// draft.inator: a figure's width as a share of the text column, `width:46%` (unreleased, additive; docs/data-contract.md,
// "Figure"). The Figure block's menu offers third, half, two-thirds, and full; an import from Word or Google Docs
// writes the picture's own size in the file as a percentage instead (src/editor/docx.js), so a 0.4-inch icon doesn't
// come in at its 1000 pixels. The Figure form keeps such a value as written, among its other settings.
//
// Never a style attribute (a strict Content Security Policy refuses those): the figure carries the value as
// data-di-fig-width and the class width-custom; applyFigureWidths() sets it through the CSSOM in the preview, and
// figureWidthCSS() writes a rule per value for print, where there is no script. Every value is checked here, so the
// text can't put other CSS on the page. Pure, but for applyFigureWidths (given the elements).

/** A width the editor draws: 1% to 100%, up to two decimals. */
export const FIG_WIDTH = /^(?:100(?:\.0{1,2})?|[1-9]\d?(?:\.\d{1,2})?)%$/;

/**
 * The figure's percentage width, or '': its own width if that's a percentage, else a `width:` among the options the
 * Figure block keeps as written (`extra`, "a | b").
 * @param {{ width?: string, extra?: string }} data  The Figure block's parse.
 */
export function figureWidth(data = {}) {
  if (FIG_WIDTH.test(String(data.width || '').trim())) return String(data.width).trim();
  for (const bit of String(data.extra || '').split('|')) {
    const m = /^\s*width:\s*"?([^"|]*?)"?\s*$/.exec(bit);
    if (m && FIG_WIDTH.test(m[1])) return m[1];
  }
  return '';
}

/** Give figures with data-di-fig-width their width (the CSSOM; allowed under a strict policy). Returns how many. */
export function applyFigureWidths(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return 0;
  let n = 0;
  for (const f of root.querySelectorAll('figure[data-di-fig-width]')) {
    const v = f.getAttribute('data-di-fig-width');
    if (FIG_WIDTH.test(v)) { f.style.setProperty('--di-fig-width', v); n++; }
  }
  return n;
}

/** Print rules for the article's figure widths: .di-paper figure[data-di-fig-width="46%"] { --di-fig-width: 46%; } */
export function figureWidthCSS(html) {
  const rules = new Set();
  for (const [, v] of String(html ?? '').matchAll(/\sdata-di-fig-width="([^"]*)"/g)) if (FIG_WIDTH.test(v)) rules.add(`.di-paper figure[data-di-fig-width="${v}"] { --di-fig-width: ${v}; }`);
  return [...rules].join('\n');
}
