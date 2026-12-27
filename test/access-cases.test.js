// The shared access cases (test/fixtures/access-cases.json, docs/access-cases.md): each source, reader context, and
// host catalogue gives exactly the expected text and the expected problems (by code, line, and column), the
// concealment, and, where the case says, that saving keeps the exact source while the export is refused. Any host
// can run the same file against its own reader; this is draft.inator's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { resolveAccess, accessText, AccessError } from '../src/editor/access.js';

const file = JSON.parse(fs.readFileSync(new URL('./fixtures/access-cases.json', import.meta.url), 'utf8'));

test('the shared cases file is well formed', () => {
  assert.equal(file.version, 1);
  assert.ok(file.cases.length >= 30);
  for (const c of file.cases) {
    assert.ok(c.name && typeof c.source === 'string' && c.context && typeof c.text === 'string' && Array.isArray(c.problems), c.name);
    assert.ok(file.hosts[c.host], `${c.name}: host ${c.host}`);
  }
  assert.equal(new Set(file.cases.map(c => c.name)).size, file.cases.length, 'names are unique');
});

for (const c of file.cases) {
  test(`shared case: ${c.name}`, () => {
    const host = file.hosts[c.host];
    const r = resolveAccess(c.source, c.context, host);
    assert.equal(r.text, c.text, 'the copy');
    assert.deepEqual(r.problems.map(p => (p.line ? { code: p.code, line: p.line, column: p.column } : { code: p.code })), c.problems, 'the problems');
    assert.deepEqual([...r.conceal].sort(), c.conceal || [], 'the concealment');
    if (c.problems.length) assert.throws(() => accessText(c.source, c.context, host), AccessError, 'no copy while a problem remains');
    else assert.equal(accessText(c.source, c.context, host), c.text);
    if ('saved' in c) {
      assert.equal(c.saved, c.source, 'saving keeps the exact source, problems and all');
      assert.equal(c.export, c.problems.length ? 'refused' : 'allowed');
    }
    // A second pass over a copy with no problems changes nothing.
    if (!c.problems.length) assert.equal(resolveAccess(c.text, c.context, host).text, c.text);
  });
}
