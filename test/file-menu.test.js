// The File menu decided by configuration, export file names, and the standalone HTML file (src/editor/file-menu.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveFileMenu, exportName, standaloneHTML, EXPORT_FORMATS } from '../src/editor/file-menu.js';

const save = async () => 'Saved';

test('defaults keep what hosts had: Import a file always, Import citations with an importer, Save with save()', () => {
  assert.deepEqual(resolveFileMenu({}), {
    new: false, open: false, importFile: true, importCitations: false, save: false,
    saveVersion: false, versions: false, revert: false, settings: true, export: ['markdown', 'plain-markdown', 'html', 'pdf'], print: true, printOptions: {}, more: [], importSources: []
  });
  const r = resolveFileMenu({ save, importer: { process() {} } });
  assert.equal(r.save, true);
  assert.equal(r.importCitations, true);
  assert.equal(resolveFileMenu({ showImport: true }).importCitations, 'disabled', 'showImport: shown, grayed, as before');
});

test('openFiles: false (the older name) still turns Import a file off; file.importFile wins over it', () => {
  assert.equal(resolveFileMenu({ openFiles: false }).importFile, false);
  assert.equal(resolveFileMenu({ openFiles: false, file: { importFile: true } }).importFile, true);
  assert.equal(resolveFileMenu({ file: { importFile: false } }).importFile, false);
  const fn = () => {};
  assert.equal(resolveFileMenu({ file: { importFile: fn } }).importFile, fn);
});

test('New and Open… need a host function; true alone shows nothing', () => {
  const fn = () => {};
  assert.equal(resolveFileMenu({ file: { new: true, open: true } }).new, false);
  assert.equal(resolveFileMenu({ file: { new: true, open: true } }).open, false);
  const r = resolveFileMenu({ file: { new: fn, open: fn } });
  assert.equal(r.new, fn);
  assert.equal(r.open, fn);
});

test('Save a named version and Versions: on with versions; a host function wins; Document settings on unless false', () => {
  const fn = () => {};
  const off = resolveFileMenu({ file: { saveVersion: true, versions: true, settings: true } });
  assert.deepEqual([off.saveVersion, off.versions, off.settings], [false, false, true]);
  assert.equal(resolveFileMenu({ file: { settings: false } }).settings, false, 'false takes Document settings… out');
  const on = resolveFileMenu({ file: { saveVersion: fn, versions: fn, settings: fn } });
  assert.deepEqual([on.saveVersion, on.versions, on.settings], [fn, fn, fn]);
  const store = { list() {}, read() {}, add() {} };
  const v = resolveFileMenu({ versions: true });
  assert.deepEqual([v.save, v.saveVersion, v.versions, v.settings], [true, true, true, true]);   // Save makes a version
  assert.deepEqual(Object.values(resolveFileMenu({ versions: store })).slice(5, 7), [true, true]);
  const own = resolveFileMenu({ versions: true, file: { versions: fn, saveVersion: false } });
  assert.equal(own.versions, fn);   // cms.inator's History page
  assert.equal(own.saveVersion, false);
  const offAll = resolveFileMenu({ versions: false, file: { saveVersion: true, versions: true } });
  assert.deepEqual([offAll.save, offAll.saveVersion, offAll.versions], [false, false, false]);
  assert.equal(resolveFileMenu({ versions: true, file: { save: false } }).save, false);
});

test('Save follows save(): file.save can take it out of the menu, never add it without save()', () => {
  assert.equal(resolveFileMenu({ file: { save: true } }).save, false);
  assert.equal(resolveFileMenu({ save, file: { save: false } }).save, false);
  assert.equal(resolveFileMenu({ save, file: {} }).save, true);
});

test('Import citations: off, grayed without an importer, or the host\'s', () => {
  const importer = { process() {} }, fn = () => {};
  assert.equal(resolveFileMenu({ importer, file: { importCitations: false } }).importCitations, false);
  assert.equal(resolveFileMenu({ showImport: true, file: { importCitations: false } }).importCitations, false);
  assert.equal(resolveFileMenu({ file: { importCitations: true } }).importCitations, 'disabled');
  assert.equal(resolveFileMenu({ file: { importCitations: fn } }).importCitations, fn);
});

test('export: formats in menu order, unknown ones dropped, none for false or []; PDF needs Print', () => {
  assert.deepEqual(resolveFileMenu({ file: { export: [] } }).export, []);
  assert.deepEqual(resolveFileMenu({ file: { export: false } }).export, []);
  assert.deepEqual(resolveFileMenu({ file: { export: true } }).export, EXPORT_FORMATS);
  assert.deepEqual(resolveFileMenu({ file: { export: ['html', 'docx', 'markdown'] } }).export, ['markdown', 'html']);
  assert.deepEqual(resolveFileMenu({ file: { print: false } }).export, ['markdown', 'plain-markdown', 'html']);
  const fn = () => {};
  const r = resolveFileMenu({ file: { print: fn } });
  assert.equal(r.print, fn);
  assert.ok(r.export.includes('pdf'), 'a host\'s own Print still makes PDFs');
  const none = resolveFileMenu({ file: { export: [], print: false } });
  assert.deepEqual([none.export, none.print], [[], false]);
});

test('export names: the slug, else the title, made safe, else "article"', () => {
  assert.equal(exportName({ slug: 'masks-in-ritual', title: 'Masks' }, 'md'), 'masks-in-ritual.md');
  assert.equal(exportName({ title: 'Masks, “Faces,” & Café Rituals!' }, 'html'), 'masks-faces-cafe-rituals.html');
  assert.equal(exportName({ title: '../../etc/passwd' }, 'md'), 'etc-passwd.md');
  assert.equal(exportName({ title: '   ' }, 'md'), 'article.md');
  assert.equal(exportName({}, 'html'), 'article.html');
  assert.equal(exportName({ title: 'Λόγος και τελετή' }, 'md'), 'λογος-και-τελετη.md');
  assert.ok(exportName({ title: 'a'.repeat(200) }, 'md').length <= 83);
});

test('the standalone HTML: the article, its title escaped, its own styles, when it was exported, and no scripts', () => {
  const at = new Date('2026-12-24T14:02:00Z');
  const html = standaloneHTML({ title: 'Masks <&> "faces"', article: '<h1>Masks</h1>\n<p>Text.</p>', at, articleClass: 'essay bad"class', lang: 'en' });
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.match(html, /<title>Masks &lt;&amp;&gt; &quot;faces&quot;<\/title>/);
  assert.match(html, /<article class="di-article essay">\n<h1>Masks<\/h1>\n<p>Text\.<\/p>\n<\/article>/);
  assert.match(html, /<meta name="dcterms\.modified" content="2026-12-24T14:02:00\.000Z">/);
  assert.match(html, /Exported from draft\.inator, 2026-12-24 14:02 UTC\./);
  assert.match(html, /<style>[\s\S]*\.di-break-page[\s\S]*<\/style>/);
  assert.doesNotMatch(html, /<script|<link /);
  assert.equal(standaloneHTML({ article: 'x', at }), standaloneHTML({ article: 'x', at }), 'the same input, the same file');
});

test('file.more: the host\'s own items, and submenus of them; entries without a label and a function are left out', () => {
  const run = () => {};
  const r = resolveFileMenu({ file: { more: [{ label: 'One', run }, { label: 'No function' }, null, { label: 'Sub', items: [{ label: 'A', run }, { label: 'B' }] }, { label: 'Empty', items: [] }] } });
  assert.deepEqual(r.more, [{ label: 'One', run }, { label: 'Sub', items: [{ label: 'A', run }] }]);
  assert.deepEqual(resolveFileMenu({ file: { more: 'x' } }).more, []);
});

test('a host\'s import sources (Google Docs…) come after Import a file, only with a label and a picker', () => {
  const pick = async () => null;
  const r = resolveFileMenu({ import: { sources: [{ id: 'gdocs', label: 'Google Docs…', pick }, { label: 'No picker' }, null, { label: '', pick }, { label: 'Dropbox…', pick }] } });
  assert.deepEqual(r.importSources.map(x => [x.id, x.label]), [['gdocs', 'Google Docs…'], ['source-5', 'Dropbox…']]);
  assert.equal(r.importSources[0].pick, pick);
  assert.deepEqual(resolveFileMenu({ import: { sources: 'gdocs' } }).importSources, []);
  assert.deepEqual(resolveFileMenu({ import: true, openFiles: false }).importSources, [], 'Import a file off leaves no sources either way');
  assert.equal(resolveFileMenu({ openFiles: false, import: { sources: [{ label: 'Google Docs…', pick }] } }).importSources.length, 1, 'a source stands on its own');
});
