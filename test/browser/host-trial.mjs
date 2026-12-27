// Mounts the editor the way a host with its own preview does; ?insert=off, ?blocks=both, ?delay=0 change it.
import { mountEditor } from '../../src/editor/editor.js';
import katex from '../../vendor/katex/katex.mjs';

const q = new URLSearchParams(location.search);
const text = [
  '# A letter', '', 'Some words {cite bell-1992-ritual | cue:"Bell (1992)" | cue:"Bell, 1992"} and more.', '',
  '$$ \\Delta(f)=(1-f)\\,(r_{b0}-r_{b1})+f\\,(r_{e0}-r_{e1})+\\frac{a}{b}+\\frac{c}{d}+\\frac{e}{f}+\\sum_{i=1}^{n} x_i $$ {#eq:delta}', '',
  '{figure js:demo-chart | label:fig:demo | caption:"A computed chart"}', '', 'See {ref fig:demo}.', ''
].join('\n');
const editor = mountEditor(document.getElementById('editor'), {
  text, storageKey: null, bodyOnly: true, layout: 'write', render: () => '', math: { katex },
  blocks: q.get('blocks') === 'both' ? ['citation', 'figure'] : ['citation'],
  file: { importFile: false, save: false, saveVersion: false, versions: false, settings: false, export: [], print: false, importCitations: false },
  ...(q.get('insert') === 'off' && { insert: { table: false, footnote: false, rule: false, break: false, equation: false }, layouts: ['write'] }),
  ...(q.has('delay') && { changeDelay: +q.get('delay') })
});
window.draftEditor = editor;
window.heard = { change: [], input: [], selection: [] };
for (const t of Object.keys(window.heard)) editor.on(t, p => window.heard[t].push(p));
