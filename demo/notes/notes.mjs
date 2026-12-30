// A notes editor, as a host embeds one (issues #201 and #202): the body alone, citations and figures off through the
// public options only. ?blocks=on turns them back on, to compare.
import { mountEditor } from '../../src/editor/editor.js';

const on = new URLSearchParams(location.search).get('blocks') === 'on';
const editor = mountEditor(document.getElementById('editor'), {
  label: 'Notes',
  text: on ? 'Practice note, after {cite bell-1992-ritual}.' : 'Practice note.',
  storageKey: null,
  bodyOnly: true,
  layout: 'split',
  ...(!on && { blocks: [], insert: { citation: false, figure: false } })
});
window.draftEditor = editor;
