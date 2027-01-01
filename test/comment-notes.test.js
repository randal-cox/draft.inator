import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stackNotes } from '../src/editor/comment-notes.js';

const H = (...pairs) => pairs.map(([at, height]) => ({ at, height }));

test('notes with room stand level with their words; crowded ones move down only as far as they must', () => {
  assert.deepEqual(stackNotes(H([10, 50], [200, 50]), { gap: 10 }), [10, 200]);
  assert.deepEqual(stackNotes(H([10, 50], [20, 50], [300, 20]), { gap: 10 }), [10, 70, 300]);
  assert.deepEqual(stackNotes([], {}), []);
  assert.deepEqual(stackNotes(H([-20, 5]), { top: 8 }), [8]);
});

test('on paper, a run that would pass the bottom moves up, and stays in order without overlapping', () => {
  assert.deepEqual(stackNotes(H([10, 20], [80, 30], [90, 30]), { gap: 5, bottom: 120 }), [10, 55, 90]);
  assert.deepEqual(stackNotes(H([10, 20], [50, 30]), { gap: 5, bottom: 120 }), [10, 50]);
});
