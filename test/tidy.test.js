// Tidy view (src/editor/tidy.js): the vendored CodeMirror loads, and has what tidy.js uses. The chips themselves are
// checked in a browser (see the pull request); Node has no DOM to draw them in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';

test('the vendored CodeMirror is the one the README names, and exports what Tidy view uses', async () => {
  const file = new URL('../vendor/codemirror/codemirror.mjs', import.meta.url);
  const sum = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  assert.match(fs.readFileSync(new URL('../vendor/codemirror/README.md', import.meta.url), 'utf8'), new RegExp(sum), 'README has its SHA-256');
  const cm = await import(file);
  for (const name of ['EditorState', 'EditorView', 'StateField', 'StateEffect', 'Decoration', 'WidgetType', 'keymap', 'history',
    'historyKeymap', 'defaultKeymap', 'Prec', 'drawSelection', 'undo', 'redo']) assert.ok(cm[name], name);
  const { tidySource } = await import('../src/editor/tidy.js');
  assert.equal(typeof tidySource, 'function');
});
