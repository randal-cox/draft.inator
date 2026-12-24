// The demo's whole-window editor: draft.inator's editor (src/editor/editor.js) with the sample essay (the text alone,
// as a CMS mounts it; ?sample=details adds its front matter in a Details panel), images, marked (vendored) as the
// preview's Markdown renderer, and cite.inator's importer and compiler (vendored). ?sample=import opens an essay
// with citations written out by hand, to try Import citations; ?sample=equations, numbered equations.
import { mountEditor } from '../../src/editor/editor.js';
import { splitFrontMatter } from '../../src/editor/frontmatter.js';
import { render, SAMPLE_IMAGES, sampleArticle } from './setup.mjs';
import { processImportRequest } from '../../vendor/citation-inator/citation-import.mjs';
import { describeCitation } from '../../vendor/citation-inator/citation-tools.mjs';
import { compileHTML } from '../../vendor/citation-inator/citation-compiler.mjs';
import katex from '../../vendor/katex/katex.mjs';
import * as codemirror from '../../vendor/codemirror/codemirror.mjs';
import { createBrowserVersions } from '../../src/editor/versions.js';
import { buildHistory, seedHistory, PEOPLE } from './history.js';

// The sample site's own citation records: for the formatted preview, and so the importer can offer works it has.
const siteCache = await (await fetch(new URL('../../examples/sample-site/citations.json', import.meta.url))).json();

const sample = new URLSearchParams(location.search).get('sample');
const importSample = sample === 'import';
// ?sample=equations: numbered equations and figures with {ref …}; move one and every number follows.
// ?sample=details: the essay with its front matter, edited in a Details panel (as KR's edit page does); a CMS keeps
// page details itself, so the other samples are the text alone.
const withDetails = sample === 'details';
const bodyOnly = !withDetails;
const FILES = { import: 'sample-import.md', equations: 'sample-equations.md' };
const fetchSample = async () => (await fetch(new URL(FILES[sample] || 'sample.md', import.meta.url))).text();

// ?sample=history: the essay with a made-up history (history.js): versions by Mara Ellison, Jun Park, Ada Quinn, and
// Review bot (a model), two merges, an accepted suggestion, and a version nobody is named on. They go into this
// browser's versions (under their own key) only when there are none there yet; File → Start again puts them back as
// they were (it reloads the page, so nothing of the old history is carried over). The writer here is Mara.
const historySample = sample === 'history';
const HISTORY_KEY = 'draft-inator-demo:history', HISTORY_DRAFT = 'draft-inator-editor-history', HISTORY_RESET = 'draft-inator-demo:history-reset';
let historyStore = null, history = null;
if (historySample) history = buildHistory(await fetchSample());
if (historySample && new URLSearchParams(location.search).get('versions') !== 'off') {
  historyStore = createBrowserVersions({ key: HISTORY_KEY, limits: { keepAllHours: Infinity } });   // the history is never pruned
  try {
    if (sessionStorage.getItem(HISTORY_RESET)) {   // File → Start again: forget the old history and the kept draft
      sessionStorage.removeItem(HISTORY_RESET);
      await historyStore.clear();
      for (const k of Object.keys(localStorage)) if (k.startsWith(HISTORY_DRAFT + ':')) localStorage.removeItem(k);
    }
  } catch { /* storage off: nothing kept to forget */ }
  try { if (!(await historyStore.list({ limit: 1 })).items.length) await seedHistory(historyStore, history); }
  catch (e) { console.warn('draft.inator demo: the history couldn’t be put in this browser’s versions:', e); }
}
const load = withDetails ? sampleArticle : historySample ? async () => history.text : fetchSample;

// Save here makes a saved version in this browser (File → Versions… lists them). With ?save=host it also acts as a
// host's save would, sending nothing: it says how much of the file a real save would change, against the sample.
const original = await load();
const changedLines = (a, b) => {   // lines added or removed, counted as a multiset
  const count = new Map();
  for (const l of a.split('\n')) count.set(l, (count.get(l) || 0) + 1);
  let n = 0;
  for (const l of b.split('\n')) { const c = count.get(l) || 0; if (c) count.set(l, c - 1); else n++; }
  return Math.max(n, [...count.values()].reduce((x, y) => x + y, 0));   // an edited line is one change, not two
};
function demoSave(text) {
  const was = splitFrontMatter(original), now = splitFrontMatter(text);
  const fm = changedLines(was.frontMatter, now.frontMatter), body = changedLines(was.body, now.body);
  if (!fm && !body) return 'Nothing changed (demo: nothing is sent)';
  const lines = n => `${n} line${n === 1 ? '' : 's'}`;
  return `Ready: ${lines(fm)} of front matter and ${lines(body)} of body changed (demo: nothing is sent)`;
}

// File → New and Open…: a host with somewhere to put a new document, and a list to open, passes them (docs/editor.md,
// "The File menu"). Here New starts an empty article in this window, and Open… lists the demo's sample articles.
const SAMPLES = [
  { href: './', label: 'Masks in ritual (the sample essay)' },
  { href: '?sample=equations', label: 'Numbered equations and cross-references' },
  { href: '?sample=import', label: 'An essay with citations typed by hand, for Import citations' },
  { href: '?sample=history', label: 'The sample essay with a history by several (made-up) people, for Tools: Compare versions and Who wrote what' },
  { href: '?sample=details', label: 'The sample essay with its page details (front matter in a Details panel, as KR\'s edit page has)' }
];
function openList() {
  const close = document.createElement('button');
  close.type = 'button'; close.className = 'di-quiet'; close.textContent = 'Cancel';
  const list = document.createElement('ul');
  list.className = 'demo-open-list';
  for (const s of SAMPLES) {
    const a = document.createElement('a'); a.href = s.href; a.textContent = s.label;
    const li = document.createElement('li'); li.append(a); list.append(li);
  }
  const heading = document.createElement('h2'); heading.textContent = 'Open a sample';
  const actions = document.createElement('div'); actions.className = 'di-actions'; actions.append(close);
  const dialog = document.createElement('dialog');
  dialog.className = 'di-dialog'; dialog.setAttribute('aria-label', 'Open a sample');
  dialog.append(heading, list, actions);
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => dialog.remove());
  document.getElementById('editor').append(dialog);
  dialog.showModal();
  list.querySelector('a').focus();
}
const blank = bodyOnly ? '' : '---\ntitle: Untitled\n---\n\n';

// window.draftEditor: the editor's API for hosts, to try in the console, for example
//   draftEditor.on('change', e => console.log(e.source, e.text.length)); draftEditor.on('provenance', console.log)
window.draftEditor = mountEditor(document.getElementById('editor'), {
  fullWindow: true,
  label: 'draft.inator',
  ...(bodyOnly ? {} : { collection: 'essays', slug: 'masks-in-ritual' }),   // the Details panel (collections.js)
  text: load,
  reset: historySample ? () => { try { sessionStorage.setItem(HISTORY_RESET, '1'); } catch { /* reloads all the same */ } location.reload(); return new Promise(() => {}); } : load,
  // Who is writing: the demo's history sample says Mara Ellison (declared, not signed in); the others don't say.
  ...(historySample && { actor: PEOPLE.mara }),
  ...(new URLSearchParams(location.search).get('save') === 'host' && { save: async text => demoSave(text) }),
  // Versions in this browser (IndexedDB): automatic ones as you write, a saved one on ⌘S, named ones from File. Each
  // sample has its own. ?versions=off for none (no IndexedDB database is made).
  versions: new URLSearchParams(location.search).get('versions') === 'off' ? false
    : historyStore || { key: 'draft-inator-demo:' + (sample || 'essay'), limits: { keepAllHours: 72 } },
  // Every File item the editor has today: New and Open… (the demo's own), Import a file, Import citations, Save (⌘S),
  // Save a named version…, Versions…, Export (Markdown, HTML, and PDF by Print), and Print. A CMS might pass { export: [], print: false }.
  file: {
    new: editor => { if (editor.text === blank || confirm('Start a new, empty article? This one is replaced (the demo keeps nothing).')) { editor.text = blank; editor.focus(); } },
    open: () => openList(),
    export: ['markdown', 'html', 'pdf'],
    print: true
  },
  render,
  images: SAMPLE_IMAGES,
  storageKey: historySample ? HISTORY_DRAFT : importSample ? 'draft-inator-editor-import' : sample === 'equations' ? 'draft-inator-editor-equations' : withDetails ? 'draft-inator-editor-file' : 'draft-inator-editor-essay',   // whole files: a body-only draft from 0.4 isn't offered
  citations: { compileHTML, cache: structuredClone(siteCache), citationStyle: 'chicago-author-date' },
  tidy: new URLSearchParams(location.search).get('tidy') === 'off' ? null : { codemirror },   // Tidy view: citations, figures, and maths as chips (?tidy=off for the plain text box)
  math: { katex },   // LaTeX maths as MathML; numbered equations and figures, and {ref …}   // formatted, with endnotes
  importer: {
    process: processImportRequest,
    siteCache,   // a reference the site already has is offered as that work, not a new one
    siteWorks: 'prefer',   // the site's own works are selected even when written a little differently
    // handTyped: 'block' is the default: Save waits while citations are typed by hand. Try ?handTyped=require (no way
    // round it) or ?handTyped=warn.
    handTyped: ['require', 'block', 'warn', 'off'].find(v => v === new URLSearchParams(location.search).get('handTyped')) || 'block',
    describe: (id, cache) => describeCitation(id, cache, { citationStyle: 'chicago-author-date' }).text,
    onRecords: records => console.info(`New works: ${records.map(r => r.id).join(', ') || 'none'}. A site would keep them with the page.`)
  }
});

// Document settings (File → Document settings…): with the Details panel they're the front matter's document: key; in
// the body-only samples the editor hands them to the host, as cms.inator would keep them with the page. The demo keeps
// them only while the page is open, and says what a host would write.
window.draftEditor.on('document', ({ changes, paths }) => console.info(`Document settings changed (${paths.join(', ')}). A host would write only these:`, changes));
