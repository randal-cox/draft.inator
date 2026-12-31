// Try it's starting points: whole pages that work, each showing one thing a site would change.
const HTML = (extra = '') => `<link rel="stylesheet" href="../src/editor/editor.css">
${extra}<div id="editor"></div>

<script src="../src/editor/forms.js"></script>
<script src="../src/blocks/citation.js"></script>
<script src="../src/blocks/figure.js"></script>`;
const CSS = `html, body { height: 100%; margin: 0; }
#editor { height: 100%; }`;
const START = `import { mountEditor } from '../src/editor/editor.js';
import { marked } from '../demo/vendor/marked/marked.esm.js';

// HTML typed into an article shows as text.
const plain = ({ text }) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
marked.use({ renderer: { html: plain } });
`;

export const STARTERS = [
  { id: 'small', title: 'The smallest editor', say: 'An article, a preview, and a Save of your own.',
    html: HTML(), css: CSS, js: `${START}
mountEditor(document.getElementById('editor'), {
  text: '# Hello\\n\\nWrite **here**, and see it there.',
  render: markdown => marked.parse(markdown),
  save: async text => {
    // Send the text to your own server here.
    return 'Saved ' + text.length + ' characters';
  }
});` },
  { id: 'look', title: 'Your own colors and type', say: 'The editor takes its look from a few CSS properties. Try changing --di-accent.',
    html: HTML(), css: `${CSS}

#editor.di-editor {
  --di-bg: #fdf6ec;
  --di-surface: #fffdf8;
  --di-ink: #3b2a1a;
  --di-muted: #7a6550;
  --di-line: #e2d2bb;
  --di-accent: #a8321f;
  --di-focus: #a8321f;
  --di-serif: "Palatino", Georgia, serif;
  --di-radius: 4px;
}`, js: `${START}
mountEditor(document.getElementById('editor'), {
  text: '# Marmalade\\n\\nSlice six bitter oranges, and keep the pips.\\n\\n> Patience is the only secret ingredient.',
  render: markdown => marked.parse(markdown)
});` },
  { id: 'works', title: 'A library of your own', say: 'Give the editor your works, then choose Insert, then Citation.',
    html: HTML(`<script>
  window.DRAFT_WORKS = [
    { id: 'shelley-1818', note: 'Shelley 1818', title: 'Frankenstein', year: 1818 },
    { id: 'austen-1813', note: 'Austen 1813', title: 'Pride and Prejudice', year: 1813 }
  ];
</script>
`), css: CSS, js: `${START}
mountEditor(document.getElementById('editor'), {
  text: '# Two books\\n\\nOne begins with a storm {cite shelley-1818 | cue:"Shelley 1818"}. The other begins with a bachelor.',
  render: markdown => marked.parse(markdown)
});` },
  { id: 'listen', title: 'Listen as someone writes', say: 'The page counts down to a thousand words, from the editor’s own events.',
    html: `<p id="count" role="status">Start writing.</p>\n${HTML()}`, css: `html, body { height: 100%; margin: 0; }
body { display: flex; flex-direction: column; }
#count {
  margin: 0;
  padding: .6rem 1rem;
  font: 600 1rem system-ui;
  color: white;
  background: #1f6f54;
}
#editor { flex: 1; min-height: 0; }`, js: `${START}
const editor = mountEditor(document.getElementById('editor'), {
  text: '# A thousand words\\n\\nOnce upon a time',
  render: markdown => marked.parse(markdown)
});

editor.on('change', ({ text }) => {
  const words = text.split(/\\s+/).filter(Boolean).length;
  document.getElementById('count').textContent =
    words < 1000 ? (1000 - words) + ' words to go' : 'Done. Go outside.';
});` },
  { id: 'notes', title: 'A small notes box', say: 'Citations and figures off, for comments, notes, or a biography.',
    html: `<h1>About you</h1>\n${HTML()}`, css: `body { margin: 1.5rem; font-family: system-ui; }
#editor { height: 24rem; }`, js: `${START}
mountEditor(document.getElementById('editor'), {
  label: 'About you',
  text: 'I collect maps of places that *do not exist*.',
  render: markdown => marked.parse(markdown),
  blocks: [],
  insert: { citation: false, figure: false },
  layout: 'write'
});` }
];
