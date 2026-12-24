// editor.destroy() can only take away what it knows about. The editor runs in a browser, so the full check (20
// mounts and destroys, counting listeners, observers, timers, and channels) is test/browser/host-hardening.check.cjs;
// this keeps the source honest on Node: every listener on the document or window goes through `listen`, and every
// observer and subscription is noted for destroy().
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../src/editor/editor.js', import.meta.url), 'utf8').replace(/^\s*(\/\/|\*).*$/gm, '');

test('the editor adds no listener on the document or window except through listen()', () => {
  const raw = src.match(/\b(document|window|globalThis)\s*\.\s*addEventListener\s*\(/g) || [];
  assert.deepEqual(raw, []);
  assert.ok((src.match(/\blisten\((document|window|globalThis),/g) || []).length >= 10, 'listen() is used');
});

test('observers and the store subscription are noted for destroy()', () => {
  for (const m of src.matchAll(/new (MutationObserver|ResizeObserver|IntersectionObserver)\(/g)) {
    const after = src.slice(m.index, m.index + 600);
    assert.match(after, /cleanups\.push\(\(\) => \w+\.disconnect\(\)\)/, m[1] + ' is disconnected on destroy');
  }
  assert.match(src, /const unsubscribe = vstore\.subscribe\?\.\(/);
  assert.match(src, /cleanups\.push\(unsubscribe\)/);
});

test('destroy() clears every named timer the editor sets', () => {
  const named = new Set([...src.matchAll(/\b(\w+) = setTimeout\(/g)].map(m => m[1]));
  const cleared = /for \(const t of \[([^\]]+)\]\) clearTimeout\(t\)/.exec(src);
  assert.ok(cleared, 'destroy() clears timers');
  const list = cleared[1].split(',').map(s => s.trim());
  for (const n of named) assert.ok(list.includes(n), `${n} is cleared on destroy`);
});

test('Tidy view takes CodeMirror down, and its spelling is a compartment', () => {
  const tidy = fs.readFileSync(new URL('../src/editor/tidy.js', import.meta.url), 'utf8');
  assert.match(tidy, /destroy\(\) \{[^}]*view\.destroy\(\)/);
  assert.match(tidy, /spelling\.reconfigure\(/);
});
