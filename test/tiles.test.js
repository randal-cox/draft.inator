import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tilePlan, largerThanUsual, pieceWords, tilesCSS, TILE_PAPERS } from '../src/editor/tiles.js';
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
  assert.equal(pieceWords({ row: 0, column: 0 }, grid, 1, 1), 'row 1 of 2, column 1 of 2.');
  assert.equal(pieceWords({ row: 0, column: 1 }, grid, 3, 4), 'Page 3, row 1 of 2, column 2 of 2. Cut along the dashed line and lay it over the sheet on its left.');
  assert.match(tilesCSS(tilePlan({ width: '11in', height: '13in' }, 'letter')), /@page \{ size: 215\.9mm 279\.4mm; margin: 0; \}[\s\S]*contain: strict/);
});
