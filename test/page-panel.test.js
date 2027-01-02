import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageProblems } from '../src/editor/page-panel.js';

test('page setup for another app: what is wrong with its settings, with no browser', () => {
  assert.deepEqual(pageProblems(undefined), []);
  assert.deepEqual(pageProblems({ size: 'letter', margin: { top: '1in' }, header: { right: '{test}' }, app_note: 1 }), [], 'an app’s own keys are its own');
  assert.deepEqual(pageProblems({ size: 'custom', width: '11in' }).map(p => p.path), ['height']);
  assert.deepEqual(pageProblems({ size: 'huge', margin: { top: 'wide' } }).map(p => p.path), ['size', 'margin.top']);
});
