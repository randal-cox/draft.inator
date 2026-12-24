// The documentation keeps up with the code (tools/docs-check.js): every export of src/editor/, every option
// mountEditor reads, and every host event is named in docs/api.md; every relative link in the Markdown resolves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { undocumented, brokenLinks, exportsOf, slug, anchorsOf, editorOptions } from '../tools/docs-check.js';

test('the checker reads exports, options, and anchors as GitHub does', () => {
  assert.deepEqual(exportsOf('export function a() {}\nexport const b = 1;\nexport async function c() {}\nexport { d, e as f } from "./x.js";\nexport class G {}').sort(), ['G', 'a', 'b', 'c', 'd', 'f']);
  assert.equal(slug('Tag totals: `draft-inator tags`'), 'tag-totals-draft-inator-tags');
  assert.equal(slug('15. Upgrading from 0.4.0'), '15-upgrading-from-040');
  assert.deepEqual([...anchorsOf('# A\n## A\n```\n# not\n```\n')], ['a', 'a-1']);
  for (const o of ['text', 'render', 'save', 'file', 'versions', 'bodyOnly', 'math', 'tidy', 'zones']) assert.ok(editorOptions().includes(o), o);
});

test('docs/api.md names every export, option, and event', () => {
  const u = undocumented();
  assert.deepEqual(u.exports, [], 'exports missing from docs/api.md');
  assert.deepEqual(u.options, [], 'mountEditor options missing from docs/api.md');
  assert.deepEqual(u.events, [], 'events missing from docs/api.md');
});

test('every relative link in the Markdown resolves', () => {
  assert.deepEqual(brokenLinks(), []);
});
