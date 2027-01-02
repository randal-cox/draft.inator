// The text pane's accessible name (issue #202): a host names it with `textLabel` ("Notes"); without one, or with one
// that has no words, it is what it is in an article editor. mountEditor gives the same name to the plain text box and
// to Tidy view (test/browser/notes.check.cjs checks both in a browser).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const root = new URL('..', import.meta.url).pathname;
globalThis.window = { DRAFT_WORKS: [] };
const ctx = vm.createContext({ window: globalThis.window });
vm.runInContext(fs.readFileSync(root + 'src/editor/forms.js', 'utf8'), ctx);
const { textLabel, DEFAULT_TEXT_LABEL } = await import('../src/editor/editor.js');

test('a host names the text pane; the default stays useful for an article editor', () => {
  assert.equal(DEFAULT_TEXT_LABEL, 'The article, in Markdown');
  assert.equal(textLabel('Notes'), 'Notes');
  assert.equal(textLabel('  Reviewer notes  '), 'Reviewer notes', 'trimmed');
  for (const none of [undefined, null, '', '   ', 42, {}, ['Notes']]) assert.equal(textLabel(none), DEFAULT_TEXT_LABEL, JSON.stringify(none));
});

test('the editor gives both kinds of text pane the one name, apart from the badge', () => {
  const src = fs.readFileSync(root + 'src/editor/editor.js', 'utf8').replace(/^\s*(\/\/|\*).*$/gm, '');   // code, not comments
  assert.equal((src.match(/The article, in Markdown/g) || []).length, 1, 'the default is written once, in DEFAULT_TEXT_LABEL');
  assert.match(src, /tidySource\(o\.tidy\.codemirror, \{ label: TEXT_LABEL,/, 'Tidy view');
  assert.match(src, /el\('textarea', \{ class: 'di-source',[^\n]*'aria-label': TEXT_LABEL \}\)/, 'the plain text box');
});
