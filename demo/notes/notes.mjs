// A notes editor, as a host embeds one (issues #201 and #202): the body alone, citations and figures off through the
// public options only, and the text named "Notes" for a screen reader (`textLabel`). ?blocks=on turns citations and
// figures back on, to compare; ?tidy=on uses Tidy view (CodeMirror) instead of the plain text box.
import { mountEditor } from '../../src/editor/editor.js';
import * as codemirror from '../../vendor/codemirror/codemirror.mjs';

const q = new URLSearchParams(location.search);
const on = q.get('blocks') === 'on';
const editor = mountEditor(document.getElementById('editor'), {
  label: 'Notes',
  textLabel: 'Notes',
  text: on ? 'Practice note, after {cite bell-1992-ritual}.' : 'Practice note.',
  storageKey: null,
  bodyOnly: true,
  layout: 'split',
  ...(q.get('tidy') === 'on' && { tidy: { codemirror } }),
  ...(!on && { blocks: [], insert: { citation: false, figure: false } })
});
window.draftEditor = editor;
