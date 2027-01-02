// draft.inator: one large page printed across several sheets of everyday paper, to be joined (File → Print across
// sheets…). Each drawn page (paginate.js) is laid on a grid of sheets, each showing its own piece, the pieces
// overlapping so there is something to glue. Every sheet keeps a blank edge, since printers can't print to it. A sheet is
// cut (a dashed line) only where it lies over another: its left side, its top, or both. Its cut edge goes on the other
// sheet's solid line, and registration marks (a cross in a circle, half of it cut away) meet. All of these are in what is
// cut off, or on the overlap, which the next sheet covers: once joined, none is left, and the outside needs no cutting
// (Randal, 2 Jan 2027). Small gray corners say where the page itself ends, for a writer who wants it trimmed.
// Nothing is saved: the page's settings and its text stay as they
// are. tilePlan is pure; tileSheets works on the elements it is given, its sizes set through the CSSOM, never a style
// attribute (a strict Content Security Policy refuses those).

import { lengthMM } from './document.js';
import { PAPER, pageSetup } from './print.js';

const SVG = 'http://www.w3.org/2000/svg';
/** The sheets offered, by PAPER's names. */
export const TILE_PAPERS = Object.freeze(['letter', 'a4', 'legal']);
/** The blank edge each sheet keeps, in millimeters. */
export const TILE_EDGE = 10;
/** More sheets than this aren't printed at once. */
export const MOST_TILES = 400;

const along = (length, room, overlap) => (length <= room + 0.5 ? 1 : Math.ceil((length - overlap - 0.5) / (room - overlap)));

/**
 * How a page goes on sheets: the sheets lie whichever way takes fewer (upright when it's the same).
 * @param {{ width: string, height: string }} page  Its size, as CSS lengths (pageSetup).
 * @param {string} paper  One of PAPER's names.
 * @param {{ overlap?: number, edge?: number, lying?: boolean }} [o]  `overlap` between pieces and the blank `edge`, in
 *   millimeters; `lying` to say which way the sheets lie instead of choosing.
 * @returns {{ width: number, height: number, lying: boolean, across: number, down: number, overlap: number, edge: number,
 *   fits: boolean, pieces: Array<{ row: number, column: number, x: number, y: number, width: number, height: number }> }}
 *   The sheet as it lies, and each piece's place and size on the page, all in millimeters, row by row; `fits`: the
 *   page is no larger than one sheet.
 */
export function tilePlan(page, paper, { overlap = 10, edge = TILE_EDGE, lying } = {}) {
  const W = lengthMM(page.width), H = lengthMM(page.height), sides = [PAPER[paper].width, PAPER[paper].height].map(v => Math.round(lengthMM(v) * 1000) / 1000);
  const way = lie => {
    const [width, height] = lie ? [sides[1], sides[0]] : sides;
    return { width, height, lying: lie, across: along(W, width - 2 * edge, overlap), down: along(H, height - 2 * edge, overlap) };
  };
  const up = way(false), over = way(true), best = lying === undefined ? (over.across * over.down < up.across * up.down ? over : up) : lying ? over : up;
  const room = { w: best.width - 2 * edge, h: best.height - 2 * edge }, pieces = [];
  for (let row = 0; row < best.down; row++) for (let column = 0; column < best.across; column++) {
    const x = column * (room.w - overlap), y = row * (room.h - overlap);
    pieces.push({ row, column, x, y, width: Math.min(room.w, W - x), height: Math.min(room.h, H - y) });
  }
  const fits = [[W, H], [H, W]].some(([a, b]) => a <= sides[0] + 0.5 && b <= sides[1] + 0.5);
  return { ...best, overlap, edge, fits, pieces };
}

/** Whether a page is larger than the locale's everyday paper, whichever way it lies. */
export function largerThanUsual(setup, locale) {
  const usual = pageSetup({ locale });
  return !tilePlan(setup, Object.keys(PAPER).find(k => PAPER[k].name === usual.size) || 'a4').fits;
}

/** A registration mark's size, in millimeters: it fits in the smallest overlap. */
const MARK = 4.4;
/**
 * Where a sheet's registration marks go: their centers on the sheet, in millimeters. Two sheets that join have one at the
 * same place on the page, on the line where the upper one is cut, and on an overlap that a later sheet covers: a seam
 * between columns has it where the row below goes, and one between rows where the next column does. So a page in one row
 * or one column has none: its cut edge and its solid line are all there is to match, with the words on each side.
 */
export function pieceMarks({ row, column, width, height }, { edge, across, down, overlap }) {
  const right = edge + width - overlap, foot = edge + height - overlap, marks = [];
  if (row + 1 < down) for (const x of [column && edge, column + 1 < across && right]) if (x) marks.push({ x, y: foot + overlap / 2 });
  if (column + 1 < across) for (const y of [row && edge, row + 1 < down && foot]) if (y) marks.push({ x: right + overlap / 2, y });
  return marks;
}

/**
 * A sheet's lines: `cut` ones (dashed), where it lies over the sheet on its left or above, and the others (solid), where
 * the next sheet's cut edge goes. `at` is the line's place on the sheet, in millimeters.
 * @returns {Array<{ side: 'left'|'top'|'right'|'bottom', at: number, cut: boolean, words: string }>}
 */
export function pieceLines({ row, column, width, height }, { edge, across, down, overlap }) {
  const cut = (side, where) => ({ side, at: edge, cut: true, words: `Cut here. This edge goes on the solid line of the sheet ${where}` });
  return [
    column && cut('left', 'on the left'), row && cut('top', 'above'),
    column + 1 < across && { side: 'right', at: edge + width - overlap, cut: false, words: 'The next sheet’s cut edge goes on the solid line' },
    row + 1 < down && { side: 'bottom', at: edge + height - overlap, cut: false, words: 'The cut edge of the sheet below goes on the solid line' }
  ].filter(Boolean);
}

/** Which piece a sheet is. */
export const pieceWords = ({ row, column }, { across, down }, page, pages) => `${pages > 1 ? `Page ${page}, ` : ''}row ${row + 1} of ${down}, column ${column + 1} of ${across}`;

/**
 * The sheets' rules, after the pages' own (sheetCSS and the print frame's). `contain: strict` keeps each piece in one: a
 * browser that is paginating otherwise breaks what is hidden of the page too, and moves its lines down past the page's foot.
 */
export const tilesCSS = plan => `
@page { size: ${plan.width}mm ${plan.height}mm; margin: 0; }
.di-sheets > .di-sheet.di-tile { width: ${plan.width}mm; height: ${plan.height}mm; }
.di-tile-window { position: absolute; left: ${plan.edge}mm; top: ${plan.edge}mm; overflow: hidden; contain: strict; }
.di-tile-window > .di-sheet { position: absolute; box-shadow: none; break-after: auto !important; page-break-after: auto !important; }
.di-tile-guide { position: absolute; left: 0; top: 0; width: ${plan.width}mm; height: ${plan.height}mm; }
.di-tile-line { stroke: #000; stroke-width: .2; }
.di-tile-cut { stroke-dasharray: 2.4 1.6; }
.di-tile-mark * { fill: none; stroke: #000; stroke-width: .2; }
.di-tile-mark circle { fill: #fff; }
.di-tile-corner { stroke: #999; stroke-width: .15; fill: none; }
.di-tile-guide text { font: 2.1px system-ui, sans-serif; fill: #000; }
@media print { .di-sheets > .di-sheet.di-tile { height: calc(${plan.height}mm - 1px); } }`;

/**
 * Put each page in `into` on its sheets, in place.
 * @param {HTMLElement} into  The drawn pages' parent (.di-sheets).
 * @param {{ width: string, height: string }} setup  The pages' size (pageSetup).
 * @param {{ paper: string, overlap: number }} choice
 * @returns {number}  How many sheets.
 */
export function tileSheets(into, setup, { paper, overlap }) {
  const doc = into.ownerDocument, pages = [...into.children], plan = tilePlan(setup, paper, { overlap }), mm = n => `${Math.round(n * 1000) / 1000}mm`;
  const make = (cls, place = {}) => { const d = doc.createElement('div'); d.className = cls; for (const [k, v] of Object.entries(place)) d.style.setProperty(k, mm(v)); return d; };
  // The lines, the marks, and their words: one drawing over the sheet, in millimeters.
  const guide = (piece, own, words) => {
    const add = (to, name, at, text = '') => { const n = doc.createElementNS(SVG, name); for (const [k, v] of Object.entries(at)) n.setAttribute(k, String(v)); if (text) n.textContent = text; to.append(n); return n; };
    const svg = doc.createElementNS(SVG, 'svg'), W = own.width, H = own.height, { edge } = own, right = edge + piece.width, foot = edge + piece.height;
    svg.setAttribute('class', 'di-tile-guide'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('aria-hidden', 'true');
    const lines = pieceLines(piece, own), name = lines.find(l => l.cut) || lines.at(-1);   // the sheet's name goes where it is cut off or covered
    for (const line of lines) {
      const { side, at, cut, words: says } = line, up = side === 'left' || side === 'right';
      // A cut line is just outside its cut, and a solid one a little under the sheet that goes there, so that a cut not
      // quite straight still covers it: no ink stays.
      const on = at + (cut ? -0.1 : 0.3), from = edge + MARK, text = line === name ? `${words}. ${says}` : says;
      add(svg, 'line', { class: `di-tile-line${cut ? ' di-tile-cut' : ''}`, 'data-side': side, ...(up ? { x1: on, x2: on, y1: 0, y2: H } : { x1: 0, x2: W, y1: on, y2: on }) });
      const out = side === 'left' ? at - 2.9 : side === 'top' ? at - 1.3 : side === 'right' ? right + 1.3 : foot + 2.9;
      add(svg, 'text', { ...(up ? { transform: `translate(${out} ${from}) rotate(90)` } : { x: from, y: out }), ...(line === name && { class: 'di-tile-words' }) }, text);
    }
    for (const { x, y } of pieceMarks(piece, own)) {
      const g = add(svg, 'g', { class: 'di-tile-mark' }), r = MARK / 2;
      add(g, 'circle', { cx: x, cy: y, r: 1.5 }); add(g, 'path', { d: `M${x - r} ${y}H${x + r}M${x} ${y - r}V${y + r}` });
    }
    // The page's own corners, short and gray, outside it.
    for (const [x, sx, mine] of [[edge, -1, !piece.column], [right, 1, piece.column + 1 === own.across]]) for (const [y, sy, its] of [[edge, -1, !piece.row], [foot, 1, piece.row + 1 === own.down]])
      if (mine && its) add(svg, 'path', { class: 'di-tile-corner', d: `M${x + sx} ${y}h${sx * 4}M${x} ${y + sy}v${sy * 4}` });
    return svg;
  };
  let count = 0;
  pages.forEach((page, i) => {
    // A section can lie the other way (paginate.js): its pieces follow its own sides, on sheets that lie as the rest do.
    const own = page.matches('.di-sheet-turned') ? tilePlan({ width: setup.height, height: setup.width }, paper, { overlap, lying: plan.lying }) : plan;
    const sheets = own.pieces.map(piece => {
      const copy = page.cloneNode(true), view = make('di-tile-window', { width: piece.width, height: piece.height });
      copy.style.setProperty('left', mm(-piece.x)); copy.style.setProperty('top', mm(-piece.y));
      view.append(copy);
      const sheet = make('di-sheet di-tile');
      sheet.append(view);
      sheet.append(guide(piece, own, pieceWords(piece, own, i + 1, pages.length)));
      return sheet;
    });
    count += sheets.length;
    page.replaceWith(...sheets);
  });
  return count;
}

/** The page with its pieces' edges, to scale: decoration, since the words beside it say the same. */
function drawing(doc, setup, plan) {
  const W = lengthMM(setup.width), H = lengthMM(setup.height), svg = doc.createElementNS(SVG, 'svg');
  const line = (name, at) => { const n = doc.createElementNS(SVG, name); for (const [k, v] of Object.entries(at)) n.setAttribute(k, String(v)); svg.append(n); };
  svg.setAttribute('viewBox', `-2 -2 ${W + 4} ${H + 4}`); svg.setAttribute('class', 'di-tiles-drawing'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
  line('rect', { x: 0, y: 0, width: W, height: H, class: 'di-tiles-page' });
  for (const p of plan.pieces) {
    if (p.column && !p.row) line('line', { x1: p.x + plan.overlap / 2, x2: p.x + plan.overlap / 2, y1: 0, y2: H });
    if (p.row && !p.column) line('line', { y1: p.y + plan.overlap / 2, y2: p.y + plan.overlap / 2, x1: 0, x2: W });
  }
  return svg;
}

let ids = 0;
/**
 * The Print across sheets dialog: the paper, the overlap, and how many sheets it takes.
 * @param {{ el: Function, root: HTMLElement, setup: object, pages: number|null, locale: string, webkit: boolean }} o
 *   `pages`: how many the article has, when known; `webkit`: the browser isn't told the paper, so the dialog says it.
 * @returns {Promise<{ paper: string, overlap: number } | null>}
 */
export function askTiles({ el, root, setup, pages = null, locale = '', webkit = false }) {
  const n = ++ids, usual = pageSetup({ locale }).size, inches = usual === 'Letter';
  const overlaps = inches ? [[6.35, '¼ in'], [12.7, '½ in'], [25.4, '1 in']] : [[5, '5 mm'], [10, '10 mm'], [20, '20 mm']];
  const field = (id, label, list, value) => {
    const s = el('select', { id: `di-tiles-${n}-${id}` }, list.map(([v, text]) => el('option', { value: String(v), text })));
    s.value = String(value);
    s.addEventListener('change', draw);
    return { s, node: el('div', { class: 'di-break-field' }, [el('label', { for: s.id, text: label }), s]) };
  };
  const paper = field('paper', 'Sheets of', TILE_PAPERS.map(k => [k, PAPER[k].name]), TILE_PAPERS.find(k => PAPER[k].name === usual) || 'a4');
  const overlap = field('overlap', 'Overlap', overlaps, overlaps[1][0]);
  const picture = el('div', { class: 'di-tiles-picture' }), says = el('p', { role: 'status', class: 'di-tiles-says' }), note = el('p', { class: 'hint' });
  const go = el('button', { type: 'submit', class: 'di-primary di-tiles-go', text: 'Print…' }), cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const dialog = el('dialog', { class: 'di-dialog di-ask di-break-dialog di-tiles', 'aria-labelledby': `di-tiles-${n}-title` }, [
    el('form', { method: 'dialog' }, [el('h2', { id: `di-tiles-${n}-title`, text: 'Print across sheets' }),
      el('p', { class: 'hint', text: `Each ${setup.size} page is printed in pieces, to be joined. Cut each sheet along its dashed lines only, and lay the cut edge on the solid line of the sheet before it, so that the round marks meet. The next sheet covers them.` }),
      el('div', { class: 'di-break-row' }, [paper.node, overlap.node]), el('div', { class: 'di-tiles-shown' }, [picture, says]), note,
      el('div', { class: 'di-actions' }, [el('span', { class: 'di-spacer' }), cancel, go])])]);
  function draw() {
    const plan = tilePlan(setup, paper.s.value, { overlap: +overlap.s.value }), each = plan.pieces.length, all = each * (pages || 1), name = PAPER[paper.s.value].name;
    picture.replaceChildren(drawing(root.ownerDocument, setup, plan));
    const stop = plan.fits ? `The page fits on one sheet of ${name}: use Print….` : all > MOST_TILES ? `That is ${all} sheets, more than can be printed at once. Choose larger sheets.` : '';
    says.textContent = stop || `${each} sheets a page, ${plan.across} across and ${plan.down} down${pages > 1 ? `: ${all} sheets in all` : ''}.`;
    note.textContent = webkit && name !== usual ? `In the print window, set Paper Size to ${name}: Safari can’t choose it for you.` : '';
    note.hidden = !note.textContent;
    if (stop) go.setAttribute('aria-disabled', 'true'); else go.removeAttribute('aria-disabled');
  }
  return new Promise(resolve => {
    const done = choice => { dialog.close(); dialog.remove(); resolve(choice); };
    cancel.addEventListener('click', () => done(null));
    dialog.addEventListener('cancel', e => { e.preventDefault(); done(null); });
    dialog.querySelector('form').addEventListener('submit', e => {
      e.preventDefault();
      if (go.getAttribute('aria-disabled') !== 'true') done({ paper: paper.s.value, overlap: +overlap.s.value });
    });
    draw();
    root.append(dialog); dialog.showModal(); paper.s.focus();
  });
}
