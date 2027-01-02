// The Figure dialog's pure parts (src/editor/js-figure-dialog.js): which disclosures start open and how that is
// remembered for the session, their one-line summaries, and switching between Image and Live figure keeping the shared
// fields. The dialog itself is checked in Chromium: test/browser/js-figures.check.cjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { disclosureStates, readDisclosures, rememberDisclosure, settingsSummary, layoutSummary, creditSummary, licenseChoices, LICENSES, GROUPS, TOP_FIELDS, switchKind, SHARED_FIELDS, LAYOUT_FIELDS, DISCLOSURE_KEY, rendererChoice, drawnKind, shortLabels } from '../src/editor/js-figure-dialog.js';

const wave = { params: {
  amplitude: { type: 'number', default: 0.8 }, frequency: { type: 'number', default: 2 },
  color: { type: 'enum', choices: ['blue', 'teal'], default: 'blue' }, smooth: { type: 'boolean', default: true } } };
const memory = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };

const closed = { credit: false, layout: false, writes: true };
test('disclosures: no Description (alt text and caption are always in view); Credit and Layout closed, What it writes open; Settings open when inserting, closed when editing; problems open them', () => {
  assert.deepEqual(disclosureStates({ editing: false }), { settings: true, ...closed });
  assert.deepEqual(disclosureStates({ editing: true }), { settings: false, ...closed });
  assert.deepEqual(disclosureStates({ editing: true, problems: true }), { settings: true, ...closed });
});

test('the groups: alt text, caption, and label are always in view at the top, in that order; every other shared field is in a disclosure', () => {
  assert.deepEqual(TOP_FIELDS, ['alt', 'caption', 'label']);
  assert.deepEqual(Object.keys(GROUPS), ['credit', 'layout']);
  assert.deepEqual(GROUPS.credit, ['credit', 'licence', 'source']);
  assert.deepEqual(GROUPS.layout, LAYOUT_FIELDS);
  const grouped = Object.values(GROUPS).flat();
  for (const k of SHARED_FIELDS) assert.ok(TOP_FIELDS.includes(k) ? !grouped.includes(k) : grouped.includes(k), k);
  // A disclosure never hides a required field: alt text, the caption (nearly required), and the label are never in one.
  for (const k of ['alt', 'caption', 'label']) assert.ok(!grouped.includes(k), k);
});

test('each group keeps its state for the session, apart from the others', () => {
  const store = memory();
  rememberDisclosure(store, 'credit', true);
  rememberDisclosure(store, 'description', false);   // remembered by an older dialog this session: ignored
  rememberDisclosure(store, 'writes', false);
  const r = readDisclosures(store);
  assert.deepEqual(disclosureStates({ editing: true, remembered: r }), { settings: false, credit: true, layout: false, writes: false });
  assert.deepEqual(disclosureStates({ editing: false, remembered: r }), { settings: true, credit: true, layout: false, writes: false });
  rememberDisclosure(store, 'credit', false);
  assert.equal(disclosureStates({ editing: true, remembered: readDisclosures(store) }).credit, false);
});

test('the credit summary', () => {
  assert.equal(creditSummary({}), 'None given');
  assert.equal(creditSummary({ credit: 'Ann Cox', licence: 'CC BY 4.0', source: 'archive.org' }), 'Ann Cox, CC BY 4.0, archive.org');
  assert.equal(creditSummary({ licence: 'CC0 1.0' }), 'CC0 1.0');
});

test('the license menu: the standard licenses in order, then the host\'s, each once', () => {
  assert.deepEqual(LICENSES, ['CC BY 4.0', 'CC BY-SA 4.0', 'CC BY-NC 4.0', 'CC BY-ND 4.0', 'CC BY-NC-SA 4.0', 'CC0 1.0', 'Public domain', 'All rights reserved']);
  assert.deepEqual(licenseChoices().map(c => c.value), LICENSES);
  const more = licenseChoices(['Used with permission', { value: 'OGL-UK-3.0', label: 'Open Government Licence v3.0' }, 'cc by 4.0', '', null]);
  assert.deepEqual(more.slice(LICENSES.length), [{ value: 'Used with permission', label: 'Used with permission' }, { value: 'OGL-UK-3.0', label: 'Open Government Licence v3.0' }]);
  assert.equal(more.length, LICENSES.length + 2, 'a repeat of a standard one, in any case, is left out');
  assert.deepEqual(licenseChoices('not a list').map(c => c.value), LICENSES);
});

test('disclosures are remembered for the session, settings apart for inserting and editing', () => {
  const store = memory();
  rememberDisclosure(store, 'settingsEdit', true);
  rememberDisclosure(store, 'layout', true);
  const r = readDisclosures(store);
  assert.deepEqual(r, { settingsEdit: true, layout: true });
  assert.deepEqual(disclosureStates({ editing: true, remembered: r }), { ...closed, settings: true, layout: true });
  assert.deepEqual(disclosureStates({ editing: false, remembered: r }), { ...closed, settings: true, layout: true }, 'inserting keeps its own default');
  rememberDisclosure(store, 'settingsInsert', false);
  assert.equal(disclosureStates({ editing: false, remembered: readDisclosures(store) }).settings, false);
  rememberDisclosure(store, 'kind', 'live');
  assert.equal(readDisclosures(store).kind, 'live');
  // Broken or missing storage: the defaults, and no throw.
  store.m.set(DISCLOSURE_KEY, '{not json');
  assert.deepEqual(readDisclosures(store), {});
  assert.deepEqual(readDisclosures(null), {});
  assert.doesNotThrow(() => rememberDisclosure({ getItem: () => null, setItem: () => { throw new Error('quota'); } }, 'layout', true));
});

test('the settings summary: each as written, defaults marked, settings the renderer doesn\'t know kept as written', () => {
  assert.equal(settingsSummary(wave, 'amplitude:1.5 | frequency:3 | color:teal | smooth:no'), 'amplitude 1.5, frequency 3, color teal, smooth no');
  assert.equal(settingsSummary(wave, 'frequency:.50'), 'amplitude 0.8 (default), frequency .50, color blue (default), smooth yes (default)');
  assert.equal(settingsSummary(wave, 'frequency:3 | seed:1992'), 'amplitude 0.8 (default), frequency 3, color blue (default), smooth yes (default), seed 1992');
  assert.equal(settingsSummary(null, 'b0:.60'), 'b0 .60', 'a renderer not on the page: as written');
  assert.equal(settingsSummary({ params: {} }, ''), 'No settings');
});

test('the layout summary', () => {
  assert.equal(layoutSummary({}), 'The site\'s defaults');
  assert.equal(layoutSummary({ align: 'center', width: 'full', wrap: false }), 'Center, full width');
  assert.equal(layoutSummary({ align: 'right', width: 'third', wrap: true }), 'Right, a third of the width, text wraps');
});

test('switching between Image and Live figure keeps the shared fields, and brings back what the other kind had', () => {
  assert.deepEqual(LAYOUT_FIELDS, ['align', 'width', 'wrap']);
  for (const k of ['alt', 'caption', 'credit', 'licence', 'source', 'label', 'align', 'width', 'wrap']) assert.ok(SHARED_FIELDS.includes(k), k);
  const image = { src: '/uploads/a.png', alt: 'A mask', caption: 'Mask', credit: 'Ann', licence: 'CC BY', source: 'x.org', label: 'fig:mask', align: 'right', width: 'half', wrap: true, extra: 'odd:1', order: ['alt'] };
  const fresh = { src: 'js:wave', alt: '', label: 'fig:wave', extra: 'amplitude:0.8 | frequency:2' };
  const live = switchKind(image, fresh);
  assert.deepEqual(live, { src: 'js:wave', alt: 'A mask', caption: 'Mask', credit: 'Ann', licence: 'CC BY', source: 'x.org', label: 'fig:mask', align: 'right', width: 'half', wrap: true, extra: 'amplitude:0.8 | frequency:2' });
  // Edited as a live figure, then back: the image's path and its own options come back, with the shared fields as now.
  const back = switchKind({ ...live, alt: 'A carved mask', width: '' }, image);
  assert.equal(back.src, '/uploads/a.png');
  assert.equal(back.extra, 'odd:1');
  assert.equal(back.alt, 'A carved mask');
  assert.equal(back.width, undefined, 'a shared field cleared stays cleared');
  assert.equal(back.order, undefined, 'the old option order is dropped');
  // No label yet: the live figure's own.
  assert.equal(switchKind({ src: '', alt: 'x' }, fresh).label, 'fig:wave');
});

test('the renderer: one is named in plain text ("Draws: Wave", its js: name beside it), two or more are a select, none is nothing', () => {
  assert.equal(rendererChoice(new Map()), null);
  assert.deepEqual(rendererChoice(new Map([['wave', { label: 'Wave' }]])), { select: false, text: 'Draws: Wave', source: 'js:wave' });
  assert.deepEqual(rendererChoice(new Map([['bare', {}]])), { select: false, text: 'Draws: bare', source: 'js:bare' });
  assert.deepEqual(rendererChoice(new Map([['wave', { label: 'Wave' }], ['bars', { label: 'Bars' }]])),
    { select: true, options: [{ value: 'wave', text: 'Wave (js:wave)' }, { value: 'bars', text: 'Bars (js:bars)' }] });
});

test('a saved figure (`saved: true`) is named by its label and called saved, with no js: name; only true counts', () => {
  const kept = { label: 'Contrast at 20%', saved: true }, wave = { label: 'Wave' };
  assert.deepEqual(rendererChoice(new Map([['saved-9f2', kept]])), { select: false, text: 'Saved: Contrast at 20%', source: null });
  assert.deepEqual(rendererChoice(new Map([['wave', wave], ['saved-9f2', kept]])),
    { select: true, options: [{ value: 'wave', text: 'Wave (js:wave)' }, { value: 'saved-9f2', text: 'Contrast at 20% (saved)' }] });
  assert.equal(drawnKind(new Map([['wave', wave]])), 'Live figure');
  assert.equal(drawnKind(new Map([['k', kept]])), 'Saved figure');
  assert.equal(drawnKind(new Map([['wave', wave], ['k', kept]])), 'Live or saved figure');
  assert.equal(drawnKind(new Map([['k', { ...kept, saved: 'yes' }]])), 'Live figure');
});

test('short labels: "Alt text", not a sentence; the explanation is the placeholder and hover title, for an image or a figure', () => {
  for (const kind of ['image', 'live']) {
    const s = shortLabels(kind);
    assert.equal(s.alt.label, 'Alt text');
    assert.match(s.alt.placeholder, kind === 'live' ? /the figure shows/ : /the image shows/);
    assert.equal(s.alt.title, s.alt.placeholder);
    for (const [k, v] of Object.entries(s)) assert.ok(v.label.length <= 32 && !/:/.test(v.label), `${k}: ${v.label}`);
    assert.equal(s.label.label, 'Label'); assert.match(s.label.title, /\{ref fig:/);
  }
});
