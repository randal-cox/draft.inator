// Zoom per pane, focus mode, and the status line's items (view-modes.js): how the editor is shown, never what it
// writes. The browser check (test/browser/view-modes.check.cjs) drives the keys, the dimming, and Escape.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ZOOM_MIN, ZOOM_MAX, ZOOM_STEP, ZOOM_PANES, clampZoom, zoomStep, zoomScale, readZoom, zoomLabel, zoomKey, focusKey,
  paragraphAt, typewriterTop, STATUS_ITEMS, resolveStatus, hostOwnsSaving, statusCounts } from '../src/editor/view-modes.js';

test('zoom: 80% to 200% in steps of 10%', () => {
  assert.deepEqual([ZOOM_MIN, ZOOM_MAX, ZOOM_STEP], [80, 200, 10]);
  assert.deepEqual(ZOOM_PANES, ['text', 'preview']);
  assert.equal(clampZoom(100), 100);
  assert.equal(clampZoom(114), 110);
  assert.equal(clampZoom(115), 120);
  assert.equal(clampZoom(10), 80);
  assert.equal(clampZoom(900), 200);
  assert.equal(clampZoom('abc'), 100);
  assert.equal(clampZoom(undefined), 100);
  // In and out by a step; actual size; stays put at the ends.
  assert.equal(zoomStep(100, 1), 110);
  assert.equal(zoomStep(100, -1), 90);
  assert.equal(zoomStep(150, 0), 100);
  assert.equal(zoomStep(200, 1), 200);
  assert.equal(zoomStep(80, -1), 80);
  let z = 100; for (let i = 0; i < 20; i++) z = zoomStep(z, 1);
  assert.equal(z, 200);
  for (let i = 0; i < 20; i++) z = zoomStep(z, -1);
  assert.equal(z, 80);
  assert.equal(zoomScale(120), 1.2);
  assert.equal(zoomScale(80), 0.8);
  assert.equal(zoomLabel('text', 120), 'Text 120%');
  assert.equal(zoomLabel('preview', 90), 'Preview 90%');
});

test('zoom: each pane its own, as kept for the session', () => {
  assert.deepEqual(readZoom(null), { text: 100, preview: 100 });
  assert.deepEqual(readZoom('not json'), { text: 100, preview: 100 });
  assert.deepEqual(readZoom('{"text":130}'), { text: 130, preview: 100 });
  assert.deepEqual(readZoom({ text: 999, preview: 87 }), { text: 200, preview: 90 });
  assert.deepEqual(readZoom('[1,2]'), { text: 100, preview: 100 });
});

test('zoom keys: ⌘+ or ⌘=, ⌘−, ⌘0 on a Mac; Ctrl elsewhere; never with Alt (AltGr)', () => {
  const mac = (key, code, more = {}) => zoomKey({ key, code, metaKey: true, ...more }, true);
  assert.equal(mac('=', 'Equal'), 'in');
  assert.equal(mac('+', 'Equal', { shiftKey: true }), 'in');
  assert.equal(mac('+', 'NumpadAdd'), 'in');
  assert.equal(mac('-', 'Minus'), 'out');
  assert.equal(mac('-', 'NumpadSubtract'), 'out');
  assert.equal(mac('0', 'Digit0'), 'reset');
  assert.equal(mac('0', 'Numpad0'), 'reset');
  assert.equal(mac('ß', 'Minus'), 'out', 'by its place, on a layout where the key differs');
  assert.equal(mac('=', 'Equal', { altKey: true }), null, '⌥⌘= is macOS Zoom');
  assert.equal(mac('=', 'Equal', { ctrlKey: true }), null);
  assert.equal(mac('a', 'KeyA'), null);
  assert.equal(zoomKey({ key: '=', code: 'Equal', ctrlKey: true }, true), null, 'Ctrl on a Mac is not the zoom key');
  assert.equal(zoomKey({ key: '=', code: 'Equal', ctrlKey: true }, false), 'in');
  assert.equal(zoomKey({ key: '0', code: 'Digit0', ctrlKey: true, altKey: true }, false), null, 'Ctrl+Alt+0 is AltGr+0, "}"');
  assert.equal(zoomKey({ key: '0', code: 'Digit0', ctrlKey: true, altGraph: true }, false), null);
  assert.equal(zoomKey({ key: '=', code: 'Equal' }, false), null);
});

test('focus mode\'s key: ⇧⌘F, free of ⌘F (Find) and ⇧⌘G (previous match)', () => {
  assert.equal(focusKey({ key: 'f', code: 'KeyF', metaKey: true, shiftKey: true }, true), true);
  assert.equal(focusKey({ key: 'F', code: 'KeyF', ctrlKey: true, shiftKey: true }, false), true);
  assert.equal(focusKey({ key: 'f', code: 'KeyF', metaKey: true }, true), false, '⌘F is Find');
  assert.equal(focusKey({ key: 'g', code: 'KeyG', metaKey: true, shiftKey: true }, true), false);
  assert.equal(focusKey({ key: 'f', code: 'KeyF', metaKey: true, shiftKey: true, altKey: true }, true), false);
});

test('focus mode: the paragraph around the caret', () => {
  const t = 'One line.\nStill one.\n\nTwo here.\n\n\nThree.';
  assert.deepEqual(paragraphAt(t, 0), { from: 0, to: 20 });
  assert.deepEqual(paragraphAt(t, 15), { from: 0, to: 20 });
  assert.equal(t.slice(...Object.values(paragraphAt(t, 25))), 'Two here.');
  assert.deepEqual(paragraphAt(t, 21), { from: 21, to: 21 }, 'a blank line: nothing bright');
  assert.equal(t.slice(...Object.values(paragraphAt(t, t.length))), 'Three.');
  assert.deepEqual(paragraphAt('', 0), { from: 0, to: 0 });
  assert.deepEqual(paragraphAt('a\n  \nb', 0), { from: 0, to: 1 }, 'a line of spaces is blank');
  assert.deepEqual(paragraphAt('abc', 99), { from: 0, to: 3 });
});

test('focus mode: typewriter scrolling keeps the caret\'s line in the middle', () => {
  assert.equal(typewriterTop(1000, 20, 600), 710);
  assert.equal(typewriterTop(100, 20, 600), 0, 'never above the top');
});

test('status: false, an object of items, and "kept" off where the host saves', () => {
  assert.deepEqual(STATUS_ITEMS, ['words', 'citations', 'figures', 'comments', 'problems', 'grammarly', 'kept']);
  const all = resolveStatus(undefined);
  assert.equal(all.on, true);
  assert.ok(STATUS_ITEMS.every(k => all.items[k]));
  assert.equal(resolveStatus(undefined, { hostSaves: true }).items.kept, false);
  assert.equal(resolveStatus(true, { hostSaves: true }).items.words, true);
  const off = resolveStatus(false);
  assert.equal(off.on, false);
  assert.ok(STATUS_ITEMS.every(k => !off.items[k]));
  const some = resolveStatus({ citations: false, kept: true }, { hostSaves: true });
  assert.equal(some.items.citations, false);
  assert.equal(some.items.kept, true, 'a host may turn it back on');
  assert.equal(some.items.words, true);
  const odd = resolveStatus({ wrods: false, figures: 'no' });
  assert.equal(odd.problems.length, 2);
  assert.equal(odd.items.figures, true);
  assert.equal(resolveStatus('yes').problems.length, 1);
  assert.equal(resolveStatus('yes').on, true);
});

test('status: who owns saving', () => {
  assert.equal(hostOwnsSaving({}), false);
  assert.equal(hostOwnsSaving({ file: { save: false } }), true);
  assert.equal(hostOwnsSaving({ file: { save: true } }), false);
  assert.equal(hostOwnsSaving({}, { on: true, store: {} }), true, 'a versions store of the host\'s own');
  assert.equal(hostOwnsSaving({}, { on: true, browser: { key: 'k' } }), false, 'versions in this browser');
});

test('status: the counts, item by item', () => {
  const parts = { words: '120 words', citations: '3 citations', figures: '1 figure', problems: '' };
  const items = resolveStatus(undefined).items;
  assert.deepEqual(statusCounts(parts, items).map(x => x.item), ['words', 'citations', 'figures']);
  assert.deepEqual(statusCounts({ ...parts, problems: '2 to fix' }, resolveStatus({ citations: false }).items).map(x => x.text), ['120 words', '1 figure', '2 to fix']);
  assert.deepEqual(statusCounts(parts, resolveStatus(false).items), []);
});
