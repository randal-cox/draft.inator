// The smallest host app (docs/integration.md): one text, body only, kept in this browser. A real host loads the text
// from its own store and saves it there; everything else is the same.
import { mountEditor } from '../../src/editor/editor.js';
import { marked } from '../../demo/vendor/marked/marked.esm.js';
import { markdownExtras } from '../../src/editor/markdown-extras.js';

const KEY = 'draft-inator-embed-example';
const status = document.getElementById('app-status');

// The preview's Markdown renderer. It must not pass raw HTML through: shown as text here.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
marked.use({ gfm: true, renderer: { html: ({ text }) => esc(text) } });
marked.use(markdownExtras(marked));

const START = '# A short note\n\nWrite here. Insert a citation {cite bell-1992-ritual | cue:"Bell 1992"}, a table, or a footnote.[^1]\n\n[^1]: A footnote.\n\n{cite endnote}\n';

const editor = mountEditor(document.getElementById('editor'), {
  text: async () => localStorage.getItem(KEY) ?? START,
  render: md => marked.parse(md),
  label: 'Example',
  bodyOnly: true,
  storageKey: KEY + ':draft',                      // the recovery copy and View choices, in this browser
  versions: { key: KEY },                          // versions in this browser (IndexedDB)
  save: async text => { localStorage.setItem(KEY, text); return 'Saved in this browser'; },
  file: { export: ['markdown', 'html'] }           // no PDF item; Print stays
});

editor.on('change', ({ source }) => { status.textContent = `Changed (${source})`; });
editor.on('version', info => { status.textContent = `Version kept (${info.kind})`; });
await editor.ready;
editor.focus();
window.draftEditor = editor;                       // to try the API in the console
