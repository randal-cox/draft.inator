// cite.inator fixes draft.inator relies on, checked against the vendored bundles (issues #70, #76, #99).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compileMarkdown } from '../vendor/citation-inator/citation-compiler.mjs';
import * as importer from '../vendor/citation-inator/citation-import.mjs';

const cache = JSON.parse(fs.readFileSync(new URL('../examples/sample-site/citations.json', import.meta.url), 'utf8'));

test('#70: a quoted tag list means the same as the bare list; a space inside one tag is still malformed', () => {
  const codes = md => (compileMarkdown(md, cache, {}).diagnostics || []).map(d => d.code);
  assert.ok(!codes('X {cite bell-1992-ritual | tags:"ritual-theory, consent"}.').includes('citation-malformed'));
  assert.ok(codes('X {cite bell-1992-ritual | tags:"a b"}.').includes('citation-malformed'));
});

test('#76: no lone "·" before the back-links of a work without access links', () => {
  const r = compileMarkdown('Practice matters {cite bell-1992-ritual}.\n\n{cite endnote}\n', cache, { citationStyle: 'chicago-author-date' });
  assert.ok(!/backlink-separator/.test(r.html), 'no separator with nothing before the back-links');
});

test('#99: a long run of backslashes no longer stalls the importer', () => {
  const s = 'Text ' + '\\'.repeat(20000) + ' end.';
  const t = performance.now();
  importer.partitionImportDocument(s, {});
  assert.ok(performance.now() - t < 1000, 'well under a second (0.6.1 took about 0.4 s at 20,000 and grew with the square)');
});
