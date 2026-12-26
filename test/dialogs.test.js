// Dialogs (docs/editor.md, "Design rules"): every dialog the editor makes can be moved, through one hook
// (floating.js, watchDialogs on the editor's root), so each must open inside the editor where the hook sees it; ⌘F,
// ⌘G, and ⇧⌘G heard on the window (edit-menu.js, findShortcut); the Versions list's pages (list-select.js); and
// Recently deleted in the browser store (versions.js). Dragging and the arrow keys on a real dialog need a browser:
// test/browser/find-and-versions.check.cjs opens the editor's dialogs and checks each is movable, and
// test/browser/resize.check.cjs resizes them (the pure parts of resizing are tested here).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dialogKey, clampSize, nudgeSize, edgeAt, sizeKey, readSize, writeSize, RESIZE } from '../src/editor/floating.js';
import { findShortcut } from '../src/editor/edit-menu.js';
import { pageOf, pageWith, listFooter, PAGE_SIZES, DEFAULT_PAGE_SIZE, headerState, cycleSelectAll } from '../src/editor/list-select.js';
import { createBrowserVersions, memoryStore } from '../src/editor/versions.js';
import { allVersionInfo } from '../src/editor/versions-extras.js';

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const files = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(d => (d.isDirectory() ? files(path.join(dir, d.name)) : d.name.endsWith('.js') ? [path.join(dir, d.name)] : []));

// Every <dialog> made in src/: its variable, and where it is put. Each must go into the editor's root (root,
// editor.root, or bridge.root, which the editor passes as its root), or into the Versions panel (which is in the
// editor's root), so watchDialogs sees it open.
function dialogsIn(file) {
  const text = fs.readFileSync(file, 'utf8');
  const out = [];
  for (const m of text.matchAll(/(?:const|let)\s+(\w+)\s*=\s*(?:[\w.]+\s*&&\s*)?(?:el|T)\(\s*'dialog'|(?:const|let)\s+(\w+)\s*=\s*document\.createElement\(\s*'dialog'/g)) out.push(m[1] || m[2]);
  return { text, names: out };
}
const intoRoot = (text, name) => new RegExp(`\\b(?:root|editor\\.root|bridge\\.root)\\.append\\([^;]*\\b${name}\\b`).test(text);
// The Versions panel holds its dialogs among the panel's own children.
const intoPanel = (text, name) => new RegExp(`el\\('section', \\{ class: 'di-pane di-versions'[^;]*\\b${name}\\b`).test(text) ||
  new RegExp(`confirm: ${name}\\b|^\\s*find,\\s*$`, 'm').test(text);

test('every dialog the editor makes opens inside the editor, where the one movable hook sees it', () => {
  const found = [];
  for (const f of files(SRC)) {
    const { text, names } = dialogsIn(f);
    for (const name of names) {
      found.push(path.basename(f) + ':' + name);
      assert.ok(intoRoot(text, name) || intoPanel(text, name), `${path.basename(f)}: the dialog \`${name}\` must be put in the editor's root (or the Versions panel)`);
    }
  }
  // The ones known today, so a dialog made some other way is noticed (add it here once it opens inside the editor).
  for (const known of ['editor.js:nameDialog', 'editor.js:dialog', 'editor.js:ask', 'breaks.js:dialog', 'caption-review.js:dlg', 'document-dialog.js:dialog',
    'equation.js:dialog', 'importer.js:dialog', 'table-dialog.js:dialog', 'versions-panel.js:two', 'versions-panel.js:detail', 'versions-tools.js:askBox', 'versions-tools.js:find']) {
    assert.ok(found.includes(known), 'found ' + known);
  }
  // Tools → Count… (PR #105, not on this branch) is made the same way: el('dialog', …) put in bridge.root.
  assert.ok(intoRoot("const dialog = el('dialog', { class: 'di-dialog di-wc-dialog' }, [form]);\n  bridge.root.append(dialog);", 'dialog'));
  const editor = fs.readFileSync(path.join(SRC, 'editor', 'editor.js'), 'utf8');
  assert.match(editor, /watchDialogs\(root\b/, 'the editor watches its root for dialogs');
  // Nothing in src/ shows a dialog outside the editor (document.body would be out of the hook's sight).
  for (const f of files(SRC)) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /document\.body\.append\([^)]*dialog/i, path.basename(f));
});

test('a dialog’s place is remembered by its kind', () => {
  assert.equal(dialogKey({ className: 'di-dialog di-ask di-break-dialog' }), 'draft-inator:dialog:di-break-dialog');
  assert.equal(dialogKey({ className: 'di-dialog di-import di-moved' }), 'draft-inator:dialog:di-import');
  assert.equal(dialogKey({ className: 'di-v-dialog di-v-detail' }), 'draft-inator:dialog:di-v-dialog');
  assert.equal(dialogKey({ className: 'di-dialog' }, 'di-ask-title'), 'draft-inator:dialog:di-ask-title');
  assert.equal(dialogKey({ className: '' }), 'draft-inator:dialog:dialog');
});

test('a dialog’s size: never below the minimum, never past the window (from its corner, or fitting it anywhere)', () => {
  const view = { width: 1400, height: 900 };
  assert.deepEqual(clampSize({ width: 700.4, height: 500.6 }, view), { width: 700, height: 501 }, 'whole pixels');
  assert.deepEqual(clampSize({ width: 10, height: -40 }, view), { width: RESIZE.minWidth, height: RESIZE.minHeight }, 'the minimum');
  assert.deepEqual(clampSize({ width: 5000, height: 5000 }, view), { width: 1400 - 16, height: 900 - 16 }, 'the window less a margin each side');
  assert.deepEqual(clampSize({ width: 5000, height: 5000 }, view, { at: { left: 220, top: 115 } }), { width: 1400 - 8 - 220, height: 900 - 8 - 115 }, 'from its top-left corner to the far edges');
  assert.deepEqual(clampSize({ width: 600, height: 400 }, { width: 200, height: 120 }), { width: 184, height: 104 }, 'a window smaller than the minimum wins');
  assert.deepEqual(clampSize({ width: 600, height: 400 }, view, { at: { left: 1395, top: 895 } }), { width: 0, height: 0 }, 'no room is no size, never negative');
  assert.deepEqual(clampSize({ width: NaN, height: undefined }, view), { width: RESIZE.minWidth, height: RESIZE.minHeight });
  assert.deepEqual(clampSize({ width: 300, height: 300 }, view, { minWidth: 400, minHeight: 100, margin: 0 }), { width: 400, height: 300 });
});

test('a dialog’s size from the keyboard: Right and Left wider and narrower, Down and Up taller and shorter, Shift further', () => {
  const s = { width: 600, height: 400 };
  assert.deepEqual(nudgeSize(s, 'ArrowRight'), { width: 610, height: 400 });
  assert.deepEqual(nudgeSize(s, 'ArrowLeft', { shift: true }), { width: 550, height: 400 });
  assert.deepEqual(nudgeSize(s, 'ArrowDown'), { width: 600, height: 410 });
  assert.deepEqual(nudgeSize(s, 'ArrowUp', { shift: true }), { width: 600, height: 350 });
  assert.equal(nudgeSize(s, 'Enter'), null);
  assert.equal(nudgeSize(s, 'a'), null);
});

test('a dialog’s edges: the right, the bottom, and the corner where they meet', () => {
  const box = { right: 800, bottom: 600 };
  assert.equal(edgeAt({ x: 798, y: 300 }, box), 'e');
  assert.equal(edgeAt({ x: 400, y: 595 }, box), 's');
  assert.equal(edgeAt({ x: 795, y: 599 }, box), 'se');
  assert.equal(edgeAt({ x: 790, y: 300 }, box), '', 'not near enough');
  assert.equal(edgeAt({ x: 801, y: 300 }, box), '', 'past the edge (a scroll bar, or outside)');
  assert.equal(edgeAt({ x: 790, y: 300 }, box, 12), 'e', 'a wider band');
});

test('a dialog’s size is remembered for the session beside its place, and forgotten for its usual size', () => {
  const store = new Map();
  const storage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  const key = dialogKey({ className: 'di-dialog di-jsfig-dialog di-resizable di-dlg-own-body di-sized' });
  assert.equal(key, 'draft-inator:dialog:di-jsfig-dialog', 'the classes resizing adds never change its name');
  assert.equal(sizeKey(key), 'draft-inator:dialog:di-jsfig-dialog:size', 'beside its place’s key');
  assert.equal(readSize(storage, key), null, 'never resized');
  assert.equal(writeSize(storage, key, { width: 1100.4, height: 699.6 }), true);
  assert.deepEqual(readSize(storage, key), { width: 1100, height: 700 });
  store.set(key, JSON.stringify({ left: 18, top: 58 }));
  assert.deepEqual(readSize(storage, key), { width: 1100, height: 700 }, 'its place is kept apart');
  assert.deepEqual(JSON.parse(store.get(key)), { left: 18, top: 58 }, 'and untouched');
  assert.equal(writeSize(storage, key, null), true);
  assert.equal(readSize(storage, key), null, 'forgotten: back to its usual size');
  assert.equal(store.has(key), true, 'its place stays');
  for (const bad of ['{', 'null', '{"width":0,"height":5}', '{"width":"a","height":5}', '[1,2]']) {
    store.set(sizeKey(key), bad);
    assert.equal(readSize(storage, key), null, bad);
  }
  assert.equal(readSize(null, key), null, 'no storage');
  assert.equal(writeSize(null, key, { width: 1, height: 1 }), false);
  const full = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('quota'); }, removeItem: () => { throw new Error('denied'); } };
  assert.equal(readSize(full, key), null, 'private mode: not read');
  assert.equal(writeSize(full, key, { width: 1, height: 1 }), false, 'private mode: not kept, and no error');
});

test('⌘F, ⌘G, and ⇧⌘G on the window: taken in the editor or from the page’s body, left alone elsewhere', () => {
  const mac = (key, o = {}) => ({ key, metaKey: true, ...o });
  assert.equal(findShortcut(mac('f'), 'ours'), 'find');
  assert.equal(findShortcut(mac('F'), 'nobody'), 'find', 'from document.body (Safari’s own find otherwise)');
  assert.equal(findShortcut({ key: 'f', ctrlKey: true }, 'ours'), 'find', 'Ctrl on Windows and Linux');
  assert.equal(findShortcut(mac('g'), 'ours'), 'next');
  assert.equal(findShortcut(mac('g', { shiftKey: true }), 'nobody'), 'previous');
  assert.equal(findShortcut(mac('f'), 'elsewhere'), null, 'another field on the page keeps the key');
  assert.equal(findShortcut(mac('f'), 'modal'), null, 'one of the editor’s modal dialogs is open');
  assert.equal(findShortcut(mac('f'), 'own'), null, 'the Find window and the Versions panel answer it themselves');
  assert.equal(findShortcut(mac('f', { shiftKey: true }), 'ours'), null);
  assert.equal(findShortcut(mac('f', { altKey: true }), 'ours'), null);
  assert.equal(findShortcut({ key: 'f' }, 'ours'), null);
  assert.equal(findShortcut(mac('s'), 'ours'), null);
});

test('pages: 25 rows to start, 10, 25, 50, or 100; kept inside the pages there are; the footer says which rows', () => {
  const rows = Array.from({ length: 60 }, (_, i) => 'v' + i);
  assert.deepEqual(PAGE_SIZES, [10, 25, 50, 100]);
  assert.equal(DEFAULT_PAGE_SIZE, 25);
  let p = pageOf(rows);
  assert.deepEqual([p.rows.length, p.page, p.pages, p.from, p.size], [25, 0, 3, 0, 25]);
  p = pageOf(rows, { page: 2 });
  assert.deepEqual([p.rows[0], p.rows.length, p.from], ['v50', 10, 50]);
  assert.equal(pageOf(rows, { page: 9 }).page, 2, 'past the end: the last page');
  assert.equal(pageOf(rows, { page: -3 }).page, 0);
  assert.equal(pageOf(rows, { size: 7 }).size, 25, 'a size not offered: the default');
  assert.deepEqual([pageOf([]).pages, pageOf([]).rows.length], [1, 0], 'empty: one empty page');
  assert.equal(pageWith(rows, 'v30', 10), 3);
  assert.equal(pageWith(rows, 'gone', 10), 0);
  assert.equal(listFooter({ shown: 25, total: 60, selected: 3, from: 25 }), '26–50 of 60 · 3 selected');
  assert.equal(listFooter({ shown: 10, total: 60, from: 50 }), '51–60 of 60 · 0 selected');
  assert.equal(listFooter({ shown: 0, total: 0, noun: 'deleted versions' }), 'No deleted versions');
});

test('select all acts on the page shown; the selection on other pages is kept', () => {
  const rows = Array.from({ length: 30 }, (_, i) => 'v' + i);
  const page2 = pageOf(rows, { page: 1, size: 10 }).rows;
  const before = new Set(['v0', 'v1']);   // on page 1
  const r = cycleSelectAll({ selected: before, visible: page2 });
  assert.equal(r.state, 'all');
  assert.equal(r.selected.size, 12, 'page 2’s ten, and page 1’s two kept');
  assert.equal(headerState(r.selected, pageOf(rows, { page: 0, size: 10 }).rows), 'some', 'page 1 shows a dash');
  const r2 = cycleSelectAll({ selected: r.selected, visible: page2, memo: r.memo });
  assert.deepEqual([...r2.selected].sort(), ['v0', 'v1'], 'the second click clears the page, not the others');
});

const store = (opts = {}) => createBrowserVersions({ key: 'doc', kv: memoryStore(), broadcast: false, ...opts });
const clock = (start = '2026-12-24T10:00:00Z') => { const c = { t: Date.parse(start) }; c.now = () => c.t; return c; };

test('Recently deleted: trash leaves the list, is listed with its time, read still reads it, untrash puts it back where it was', async () => {
  const c = clock();
  const s = store({ now: c.now });
  const a = (await s.add({ text: 'One.', kind: 'saved', at: '2026-12-24T09:00:00Z' })).version;
  const b = (await s.add({ text: 'Two.', kind: 'saved', name: 'Kept', at: '2026-12-24T09:10:00Z' })).version;
  const d = (await s.add({ text: 'Three.', kind: 'saved', at: '2026-12-24T09:20:00Z' })).version;
  c.t += 60e3;
  const t = await s.trash(b.id);
  assert.equal(t.deletedAt, '2026-12-24T10:01:00.000Z');
  assert.deepEqual((await s.list()).items.map(v => v.id), [d.id, a.id], 'off the list');
  assert.deepEqual((await allVersionInfo(s)).map(v => v.id), [d.id, a.id]);
  const gone = (await s.deleted()).items;
  assert.deepEqual(gone.map(v => [v.id, v.name, v.deletedAt]), [[b.id, 'Kept', '2026-12-24T10:01:00.000Z']]);
  assert.equal((await s.read(b.id)).text, 'Two.', 'read still reads it (for its dialog)');
  assert.deepEqual((await s.export()).map(v => v.id), [d.id, a.id], 'Export leaves it out');
  assert.equal((await s.trash(b.id)).deletedAt, t.deletedAt, 'a second trash changes nothing');
  const back = await s.untrash(b.id);
  assert.equal(back.deletedAt, undefined);
  assert.deepEqual((await s.list()).items.map(v => v.id), [d.id, b.id, a.id], 'back in its place by time');
  assert.deepEqual((await s.deleted()).items, []);
  // remove deletes at once, from Recently deleted too.
  await s.trash(a.id); await s.remove(a.id);
  assert.deepEqual((await s.deleted()).items, []);
  await assert.rejects(s.read(a.id), e => e.code === 'not-found');
});

test('Recently deleted: kept 30 days, then gone for good at the next pruning; a deleted version is never the newest', async () => {
  const c = clock();
  const s = store({ now: c.now });
  const a = (await s.add({ text: 'Older.', kind: 'saved', at: '2026-12-24T09:00:00Z' })).version;
  const b = (await s.add({ text: 'Newer.', kind: 'saved', at: '2026-12-24T09:30:00Z' })).version;
  await s.trash(b.id);
  // The newest the list knows is the one before; a new version is made from it.
  const n = await s.add({ text: 'Newest.', kind: 'saved', base: a.id });
  assert.equal(n.newer, null, 'the deleted one is not taken for a newer version');
  assert.equal(n.version.base, a.id);
  c.t += 29 * 864e5;
  await s.add({ text: 'Later.', kind: 'saved' });
  assert.equal((await s.deleted()).items.length, 1, 'still there after 29 days');
  c.t += 2 * 864e5;
  assert.equal((await s.deleted()).items.length, 0, 'not listed after 30 days');
  await s.add({ text: 'Later still.', kind: 'saved' });
  await assert.rejects(s.read(b.id), e => e.code === 'not-found', 'and removed at the next pruning');
  assert.equal(s.limits.keepDeletedDays, 30);
});

test('Recently deleted: an imported file with a deletedAt field keeps it as a field it doesn’t read (not deleted)', async () => {
  const s = store();
  await s.import([{ id: 'x1', at: '2026-12-20T10:00:00Z', kind: 'saved', text: 'From a file.', deletedAt: '2026-12-21T10:00:00Z' }]);
  assert.deepEqual((await s.list()).items.map(v => v.id), ['x1']);
  assert.equal((await s.export())[0].deletedAt, '2026-12-21T10:00:00Z', 'written back out as it came in');
});
