import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tilePlan, largerThanUsual, pieceWords, pieceMarks, pieceCuts, tilesCSS, TILE_PAPERS } from '../src/editor/tiles.js';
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
  const cuts = (row, column, g) => pieceCuts({ row, column, width: 100, height: 200 }, { edge: 10, ...g }).map(c => `${c.side} ${c.step}`).join(', ');
  assert.equal(cuts(0, 0, grid), 'left 3, top 3, bottom 2'); assert.equal(cuts(1, 1, grid), 'left 1, top 2, right 3, bottom 3');
  assert.equal(cuts(1, 0, { across: 1, down: 2 }), 'left 2, top 1, right 2, bottom 2'); assert.equal(cuts(0, 1, { across: 2, down: 1 }), 'left 1, top 2, right 2, bottom 2');
  assert.match(tilesCSS(tilePlan({ width: '11in', height: '13in' }, 'letter')), /@page \{ size: 215\.9mm 279\.4mm; margin: 0; \}[\s\S]*contain: strict/);
});

test('registration marks: the same places on the page for two sheets that join, at both ends of the seam, and never on the page', () => {
  for (const [width, height, paper] of [['11in', '13in', 'letter'], ['594mm', '841mm', 'a4'], ['11in', '13in', 'legal']]) for (const overlap of [5, 12.7, 25.4]) {
    const plan = tilePlan({ width, height }, paper, { overlap }), at = (r, c) => plan.pieces.find(p => p.row === r && p.column === c);
    const onPage = p => pieceMarks(p, plan).map(m => [p.x + m.x - plan.edge, p.y + m.y - plan.edge].map(v => v.toFixed(3)).join());
    for (const p of plan.pieces) {
      for (const m of pieceMarks(p, plan)) {
        assert.ok(Math.min(m.x, m.y, plan.width - m.x, plan.height - m.y) >= 6.9, 'clear of the paper’s own edge');
        assert.ok(m.x < plan.edge || m.x > plan.edge + p.width || m.y < plan.edge || m.y > plan.edge + p.height, 'in the blank edge');
      }
      const right = at(p.row, p.column + 1);
      if (right) assert.equal(onPage(p).filter(k => onPage(right).includes(k)).length, 2, `${width} ${paper}: a sheet and the one on its right share two`);
    }
    for (let r = 1; r < plan.down; r++) {
      const row = n => plan.pieces.filter(p => p.row === n).flatMap(onPage), both = row(r - 1).filter(k => row(r).includes(k));
      assert.equal(both.length, 2, 'two rows share the two at their ends');
    }
  }
});

test('once every dashed line is cut, no registration mark is left, and each is cut off only after it was used', () => {
  for (const [width, height, paper] of [['11in', '13in', 'letter'], ['594mm', '841mm', 'a4'], ['11in', '13in', 'legal'], ['8.5in', '14in', 'letter']]) for (const overlap of [5, 12.7, 25.4]) {
    const plan = tilePlan({ width, height }, paper, { overlap });
    for (const p of plan.pieces) {
      const cuts = pieceCuts(p, plan), at = side => cuts.find(c => c.side === side);
      const past = (m, half) => cuts.filter(c => ({ left: m.x + half <= c.at, top: m.y + half <= c.at, right: m.x - half >= c.at, bottom: m.y - half >= c.at })[c.side]);
      for (const m of pieceMarks(p, plan)) {
        const gone = past(m, 2.75);
        assert.ok(gone.length, `${width} on ${paper}: the whole mark at ${m.x}, ${m.y} is past a line`);
        // A mark at a seam between columns (cut 1) goes at cut 2 or later; one between rows, at the last.
        const seam = m.y < plan.edge || m.y > plan.edge + p.height ? 1 : plan.across > 1 ? 2 : 1;
        assert.ok(Math.min(...gone.map(c => c.step)) > seam, 'not before its join');
      }
      for (const [side, last] of [['left', !p.column], ['top', !p.row], ['right', p.column + 1 === plan.across], ['bottom', p.row + 1 === plan.down]]) if (last) assert.ok(at(side), 'every side of the page is cut');
    }
  }
});
