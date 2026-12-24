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
const load = withDetails ? sampleArticle : async () => (await fetch(new URL(FILES[sample] || 'sample.md', import.meta.url))).text();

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

// Versions and recovery copies are kept in this browser for this site. On GitHub Pages the site is the account's whole
// origin (randal-cox.github.io), which every Pages project of the account shares and can read: said once, until the
// writer chooses OK. ?pagesnote=1 shows it anywhere (to try it locally).
const versionsOn = new URLSearchParams(location.search).get('versions') !== 'off';
function pagesNote() {
  const seenKey = 'draft-inator-demo:pages-note-seen';
  const forced = new URLSearchParams(location.search).get('pagesnote') === '1';
  let seen = false;
  try { seen = localStorage.getItem(seenKey) === '1'; } catch { /* storage off: show it */ }
  if (!versionsOn || (!forced && (seen || !location.hostname.endsWith('.github.io')))) return undefined;
  const box = document.createElement('div');
  box.className = 'demo-pages-note';
  box.setAttribute('role', 'region');
  box.setAttribute('aria-label', 'Where this demo keeps your writing');
  const text = document.createElement('p');
  text.textContent = `This demo keeps versions of your writing in this browser, for ${location.host}. Every GitHub Pages project of this account shares that storage and can read it, so don’t keep confidential writing here.`;
  const ok = document.createElement('button');
  ok.type = 'button'; ok.className = 'di-quiet'; ok.textContent = 'OK';
  ok.addEventListener('click', () => {
    try { localStorage.setItem(seenKey, '1'); } catch { /* shown again next time */ }
    box.hidden = true;
    window.draftEditor?.focus();
  });
  box.append(text, ok);
  return box;
}
const note = pagesNote();

// window.draftEditor: the editor's API for hosts, to try in the console, for example
//   draftEditor.on('change', e => console.log(e.source, e.text.length)); draftEditor.on('provenance', console.log)
window.draftEditor = mountEditor(document.getElementById('editor'), {
  fullWindow: true,
  label: 'draft.inator',
  ...(note && { header: note }),   // the GitHub Pages note, above the text
  ...(bodyOnly ? {} : { collection: 'essays', slug: 'masks-in-ritual' }),   // the Details panel (collections.js)
  text: load,
  reset: load,
  ...(new URLSearchParams(location.search).get('save') === 'host' && { save: async text => demoSave(text) }),
  // Versions in this browser (IndexedDB): automatic ones as you write, a saved one on ⌘S, named ones from File. Each
  // sample has its own. ?versions=off for none (no IndexedDB database is made).
  versions: !versionsOn ? false
    : { key: 'draft-inator-demo:' + (sample || 'essay'), limits: { keepAllHours: 72 } },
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
  storageKey: importSample ? 'draft-inator-editor-import' : sample === 'equations' ? 'draft-inator-editor-equations' : withDetails ? 'draft-inator-editor-file' : 'draft-inator-editor-essay',   // whole files: a body-only draft from 0.4 isn't offered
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
