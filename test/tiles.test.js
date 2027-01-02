import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tilePlan, largerThanUsual, pieceWords, pieceMarks, pieceLines, tilesCSS, TILE_PAPERS } from '../src/editor/tiles.js';
import { PAPER, pageSetup } from '../src/editor/print.js';

test('a large page on sheets: every bit of it on a sheet, pieces overlapping, and the way that takes fewer', () => {
  for (const [width, height, paper, across, down, lying] of [['11in', '13in', 'letter', 2, 2, false], ['594mm', '841mm', 'a4', 3, 5, true], ['11in', '13in', 'legal', 2, 1, false]]) {
    const p = tilePlan({ width, height }, paper);
    assert.deepEqual([p.across, p.down, p.lying, p.pieces.length, p.fits], [across, down, lying, across * down, false], `${width} × ${height}`);
    const W = parseFloat(width) * (width.endsWith('in') ? 25.4 : 1), H = parseFloat(height) * (height.endsWith('in') ? 25.4 : 1), last = p.pieces.at(-1);
    assert.ok(Math.abs(last.x + last.width - W) < 1e-6 && Math.abs(last.y + last.height - H) < 1e-6, 'to its far corner');
    assert.ok(p.pieces.every(x => x.width > 0 && x.height > 0 && x.width <= p.width - 2 * p.edge + 1e-6 && x.height <= p.height - 2 * p.edge + 1e-6));
    if (across > 1) assert.ok(Math.abs(p.pieces[0].x + p.pieces[0].width - p.pieces[1].x - p.overlap) < 1e-6, 'overlap');
  }
  assert.ok(TILE_PAPERS.every(k => PAPER[k]));
  assert.equal(tilePlan({ width: '11in', height: '8.5in' }, 'letter').fits, true, 'a sheet on its side');
  assert.equal(tilePlan({ width: '11in', height: '13in' }, 'letter', { lying: true }).lying, true);
});

test('which pages are offered it, and what each sheet says', () => {
  const setup = (page, locale) => pageSetup({ settings: { page }, locale });
  assert.equal(largerThanUsual(setup({ size: 'letter', orientation: 'landscape' }, 'en-US'), 'en-US'), false);
  assert.equal(largerThanUsual(setup({ size: 'a5' }, 'de-DE'), 'de-DE'), false);
  assert.equal(largerThanUsual(setup({ size: 'legal' }, 'en-US'), 'en-US'), true);
  assert.equal(largerThanUsual(setup({ size: 'custom', width: '11in', height: '13in' }, 'de-DE'), 'de-DE'), true);
  const grid = { across: 2, down: 2 };
  assert.equal(pieceWords({ row: 0, column: 0 }, grid, 1, 1), 'row 1 of 2, column 1 of 2');
  assert.equal(pieceWords({ row: 0, column: 1 }, grid, 3, 4), 'Page 3, row 1 of 2, column 2 of 2');
  const lines = (row, column, g) => pieceLines({ row, column, width: 100, height: 200 }, { edge: 10, overlap: 10, ...g }).map(l => `${l.side} ${l.cut ? 'cut' : l.at}`).join(', ');
  assert.equal(lines(0, 0, grid), 'right 100, bottom 200'); assert.equal(lines(0, 1, grid), 'left cut, bottom 200'); assert.equal(lines(1, 1, grid), 'left cut, top cut');
  assert.equal(lines(1, 0, { across: 1, down: 2 }), 'top cut'); assert.equal(lines(0, 0, { across: 1, down: 1 }), '');
  assert.match(tilesCSS(tilePlan({ width: '11in', height: '13in' }, 'letter')), /@page \{ size: 215\.9mm 279\.4mm; margin: 0; \}[\s\S]*contain: strict/);
});

const SIZES = [['11in', '13in', 'letter'], ['594mm', '841mm', 'a4'], ['11in', '13in', 'legal'], ['8.5in', '14in', 'letter']];
test('registration marks: at the same place on the page for two sheets that join, on the seam', () => {
  for (const [width, height, paper] of SIZES) for (const overlap of [5, 12.7, 25.4]) {
    const plan = tilePlan({ width, height }, paper, { overlap }), at = (r, c) => plan.pieces.find(p => p.row === r && p.column === c);
    const onPage = p => pieceMarks(p, plan).map(m => [p.x + m.x - plan.edge, p.y + m.y - plan.edge]), shared = (a, b) => onPage(a).filter(m => onPage(b).some(n => Math.hypot(m[0] - n[0], m[1] - n[1]) < 1e-6));
    for (const p of plan.pieces) {
      const right = at(p.row, p.column + 1), below = at(p.row + 1, p.column);
      if (right && p.row + 1 < plan.down) assert.ok(shared(p, right).some(m => Math.abs(m[0] - right.x) < 1e-6), `${width} ${paper}: on the seam to the right`);
      if (below && p.column + 1 < plan.across) assert.ok(shared(p, below).some(m => Math.abs(m[1] - below.y) < 1e-6), 'and to the one below');
      // The solid line is where the next sheet is cut.
      const solid = side => pieceLines(p, plan).find(l => l.side === side)?.at - plan.edge;
      if (right) assert.ok(Math.abs(p.x + solid('right') - right.x) < 1e-6); if (below) assert.ok(Math.abs(p.y + solid('bottom') - below.y) < 1e-6);
    }
  }
});

test('joined, no mark or line is left: each is cut off, or under the next sheet, with the outside uncut', () => {
  for (const [width, height, paper] of SIZES) for (const overlap of [5, 12.7, 25.4]) {
    const plan = tilePlan({ width, height }, paper, { overlap });
    // Each sheet's paper on the page, once cut, in the order they are laid.
    const lies = plan.pieces.map(p => ({ l: p.x - (p.column ? 0 : plan.edge), t: p.y - (p.row ? 0 : plan.edge), r: p.x - plan.edge + plan.width, b: p.y - plan.edge + plan.height }));
    const shows = (i, x, y) => x > lies[i].l && y > lies[i].t && x < lies[i].r && y < lies[i].b && !lies.slice(i + 1).some(s => x >= s.l && y >= s.t && x <= s.r && y <= s.b);
    plan.pieces.forEach((p, i) => {
      const dx = p.x - plan.edge, dy = p.y - plan.edge;
      for (const m of pieceMarks(p, plan)) for (let a = 0; a < 24; a++) assert.ok(!shows(i, m.x + dx + 2.3 * Math.cos(a * Math.PI / 12), m.y + dy + 2.3 * Math.sin(a * Math.PI / 12)), `${width} on ${paper}, sheet ${i + 1}`);
      for (const l of pieceLines(p, plan)) for (let k = 0.01; k < 1; k += 0.07) {
        const on = l.at + (l.cut ? -0.1 : 0.3), [x, y] = /left|right/.test(l.side) ? [on, k * plan.height] : [k * plan.width, on];
        assert.ok(!shows(i, x + dx, y + dy), `${width} on ${paper}, sheet ${i + 1}, ${l.side}`);
      }
    });
  }
});
