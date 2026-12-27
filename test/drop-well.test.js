// The drop well's pure parts (src/editor/forms.js, DraftForms.dropWell): which dropped or chosen file an image upload
// takes, the message when none is an image, and whether a drag carries files at all. The well itself (the button, the
// drag-over state, the host's import, a drop beside it opening nothing) is checked in Chromium:
// test/browser/drop-well.check.cjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const root = new URL('..', import.meta.url).pathname;
const ctx = vm.createContext({ window: {} });
vm.runInContext(fs.readFileSync(root + 'src/editor/forms.js', 'utf8'), ctx);
const { chooseImageFile, dragHasFiles, dropWell } = ctx.window.DraftForms;
const file = (name, type) => ({ name, type });

test('chooseImageFile: one image is taken, with nothing to say', () => {
  const png = file('mask.png', 'image/png');
  const c = chooseImageFile([png]);
  assert.equal(c.file, png); assert.equal(c.message, '');
  assert.equal(chooseImageFile([file('chart.svg', 'image/svg+xml')]).file.name, 'chart.svg');
});

test('chooseImageFile: a file with no type is judged by its name', () => {
  assert.equal(chooseImageFile([file('photo.JPEG', '')]).file.name, 'photo.JPEG');
  assert.equal(chooseImageFile([file('notes', '')]).file, null);
});

test('chooseImageFile: a file that isn’t an image is refused with a clear message, and nothing is taken', () => {
  const c = chooseImageFile([file('paper.pdf', 'application/pdf')]);
  assert.equal(c.file, null);
  assert.match(c.message, /^paper\.pdf isn’t an image\. Drop or choose an image file/);
  assert.match(chooseImageFile([file('a.docx', 'application/msword'), file('b.txt', 'text/plain')]).message, /^None of those 2 files is an image\./);
  // A name that says image doesn't override a type that says otherwise.
  assert.equal(chooseImageFile([file('trick.png', 'text/html')]).file, null);
});

test('chooseImageFile: of several files, the first image is taken and the rest are said to be left out', () => {
  const c = chooseImageFile([file('a.pdf', 'application/pdf'), file('b.png', 'image/png'), file('c.jpg', 'image/jpeg')]);
  assert.equal(c.file.name, 'b.png');
  assert.equal(c.message, 'Only b.png was used: a figure holds one image.');
});

test('chooseImageFile: nothing chosen (the picker canceled) says nothing', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(chooseImageFile([]))), { file: null, message: '' });
  assert.deepEqual(JSON.parse(JSON.stringify(chooseImageFile(null))), { file: null, message: '' });
});

test('dragHasFiles: only a drag carrying files counts (not text or a link dragged from the page)', () => {
  assert.equal(dragHasFiles({ dataTransfer: { types: ['Files'] } }), true);
  assert.equal(dragHasFiles({ dataTransfer: { types: ['text/plain', 'text/uri-list'] } }), false);
  assert.equal(dragHasFiles({}), false);
  assert.equal(dragHasFiles(null), false);
});

test('one shared component: DraftForms.dropWell, with no inline handlers in its markup', () => {
  assert.equal(typeof dropWell, 'function');
  const src = fs.readFileSync(root + 'src/editor/forms.js', 'utf8');
  assert.doesNotMatch(src, /\bon(click|change|drop|dragover|dragenter|dragleave)\s*[:=]/i);
  // The image field uses it rather than a picker of its own.
  assert.equal((src.match(/type: 'file'/g) || []).length, 1, 'one file input, in dropWell');
  assert.match(src, /dropWell\(\{ refuse:/);
});
