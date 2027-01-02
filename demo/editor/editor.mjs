// The demo's whole-window editor: draft.inator's editor (src/editor/editor.js) with the sample essay (the text alone,
// as a CMS mounts it; ?sample=details adds its front matter in a Details panel), images, marked (vendored) as the
// preview's Markdown renderer, and cite.inator's importer and compiler (vendored). ?sample=import opens an essay
// with citations written out by hand, to try Import citations; ?sample=equations, numbered equations; ?sample=limit,
// the sample essay with small limits set by the site, to see the limit meter fill as you type; ?sample=figures, live
// figures drawn by the demo's js:wave renderer (wave.mjs; Insert → Figure… offers them in every sample).
import { mountEditor } from '../../src/editor/editor.js';
import { splitFrontMatter } from '../../src/editor/frontmatter.js';
import { render, SAMPLE_IMAGES, sampleArticle } from './setup.mjs';
import { someoneElse, demoZones, demoZoneLabel } from './simulate.mjs';
import { processImportRequest } from '../../vendor/citation-inator/citation-import.mjs';
import { describeCitation } from '../../vendor/citation-inator/citation-tools.mjs';
import { compileHTML } from '../../vendor/citation-inator/citation-compiler.mjs';
import katex from '../../vendor/katex/katex.mjs';
import * as codemirror from '../../vendor/codemirror/codemirror.mjs';
import { wave } from './wave.mjs';
import { renderStatic } from '../../src/editor/js-figures.js';
import { createBrowserVersions } from '../../src/editor/versions.js';
import { buildHistory, seedHistory, PEOPLE } from './history.js';
import { hostItemsOn, spellcheckAtStart, hostToolbarItems, hostHeader } from './host-items.mjs';
import { closeHostOn, closeHost } from './close-host.mjs';

// The sample site's own citation records: for the formatted preview, and so the importer can offer works it has.
const siteCache = await (await fetch(new URL('../../examples/sample-site/citations.json', import.meta.url))).json();

const sample = new URLSearchParams(location.search).get('sample');
const importSample = sample === 'import';
// ?sample=equations: numbered equations and figures with {ref …}; move one and every number follows.
// ?sample=details: the essay with its front matter, edited in a Details panel (as KR's edit page does); a CMS keeps
// page details itself, so the other samples are the text alone.
const withDetails = sample === 'details';
const bodyOnly = !withDetails;
const FILES = { import: 'sample-import.md', suggest: 'sample-suggest.md', equations: 'sample-equations.md', members: 'sample-members.md', boxes: 'sample-boxes.md', figures: 'sample-figures.md', pages: 'sample-pages.md', columns: 'sample-columns.md', align: 'sample-align.md', 'cite-quotes': 'sample-cite-quotes.md', private: 'sample-private.md', comments: 'sample-comments.md', access: 'sample-access.md', spaces: 'sample-spaces.md', links: 'sample-links.md', anonymity: 'sample-anonymity.md' };
// ?sample=links: links as chips, and the kinds left as text.
// ?sample=spaces: typographic chips (spaces, no-break and thin spaces, line breaks with space after them, and hyphens).
// ?sample=comments: a game module's room with comment threads by Mara Ellison, Jun Park, and Ada Quinn (overlapping
// stretches, one inside a box, a point, and a resolved thread). The writer here is Ada. ?mode=comment opens any
// sample comment-only: the text is read only, and comments can still be added, answered, and resolved.
// ?sample=suggest: the same people's suggested changes, to accept or reject (suggest.js).
const commentSample = sample === 'comments' || sample === 'suggest';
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
// ?host=seams: a paper app's host seams (data contract, "Host images", "Byline context", "Read-only history"). The
// app keeps uploads: images.import answers after a short wait with a retained id (asset:up-1, …), and refuses a file
// whose name has "fail" in it; images.resolve draws asset:contrast@1 (a retained rendition) and knows nothing of
// asset:gone, so Save refuses until that figure goes. {author} in the footer comes from the app's context (the essay's
// text has no front matter). With ?sample=history the Versions panel reads the history without writing to it.
const hostSeams = new URLSearchParams(location.search).get('host') === 'seams';
const retained = new Map([['asset:contrast@1', SAMPLE_IMAGES[0].url]]);
let uploadsKept = 0;
const seamImages = {
  items: [...SAMPLE_IMAGES, { label: 'Contrast, retained (asset:contrast@1)', path: 'asset:contrast@1', url: SAMPLE_IMAGES[0].url }],
  import: async file => {
    await new Promise(r => setTimeout(r, 900));
    if (/fail/i.test(file.name)) throw new Error('the demo app refused it (its name has “fail” in it)');
    const path = 'asset:up-' + (++uploadsKept);
    retained.set(path, URL.createObjectURL(file));
    return { label: file.name + ' (kept by the app)', path, url: retained.get(path) };
  },
  resolve: src => retained.get(src) || null
};
const seamFigures = '\n\n{figure asset:contrast@1 | alt:"A retained rendition" | caption:"Retained by the app (asset:contrast@1)."}\n\n{figure asset:gone | alt:"A missing rendition" | caption:"Not known to the app (asset:gone): Save refuses until it goes."}\n';
// ?host=compact: an app that shows the title itself (data contract, "A compact editor"). Save is at the right of the
// menus with no strip over them, the closed Details line leaves the title out, and js:saved-wave is a figure the app
// kept: called Saved, with no settings. ?sample=details&host=compact has the Details line.
const hostCompact = new URLSearchParams(location.search).get('host') === 'compact';
const savedWave = { saved: true, label: 'Wave, as saved on 3 March', fingerprint: 'wave 1.0.0', render: () => savedWave.toSVG(),
  toSVG: () => wave.toSVG({ amplitude: 0.6, frequency: 3, color: 'green', style: 'line', bars: 24 }) };
const savedFigure = '\n\n{figure js:saved-wave | label:fig:saved | alt:"A green sine wave, three waves long." | caption:"A figure the app saved."}\n';
// ?host=saved: an app that keeps each live figure's drawing (docs/editor.md, "Saved drawings"). One was kept with the
// settings the text still has, one with older ones, and one is damaged. A new drawing a writer chooses is kept in memory.
const hostSaves = new URLSearchParams(location.search).get('host') === 'saved';
const keptDrawings = new Map();
const WAVES = [['same', 0.6, 3], ['older', 0.4, 3], ['damaged', 0.6, 2]];
const waveTag = (id, a, f) => `{figure js:wave | label:fig:${id} | alt:"A sine wave, ${f} waves long." | caption:"The app's ${id} figure." | amplitude:${a} | frequency:${f} | color:green | style:line | bars:24}`;
const savedWaves = '\n\n' + WAVES.map(([id, , f]) => waveTag(id, 0.6, f)).join('\n\n') + '\n';
if (hostSaves) {
  for (const [id, a, f] of WAVES) { const [d] = await renderStatic(waveTag(id, a, f), { wave }); keptDrawings.set('fig:' + id, { svg: d.svg, valid: id !== 'damaged' }); }
}
const baseLoad = withDetails ? sampleArticle : historySample ? async () => history.text : fetchSample;
const load = hostSeams && !historySample ? async () => (await baseLoad()).replace(/\n*$/, '') + seamFigures
  : hostCompact ? async () => (await baseLoad()).replace(/\n*$/, '') + savedFigure
  : hostSaves ? async () => (await baseLoad()).replace(/\n*$/, '') + savedWaves : baseLoad;

// Save here acts as a host's save would, sending nothing, and makes a saved version in this browser (File → Versions…
// lists them). With ?save=host it says how much of the file a real save would change, against the sample.
const original = await load();
const changedLines = (a, b) => {   // lines added or removed, counted as a multiset
  const count = new Map();
  for (const l of a.split('\n')) count.set(l, (count.get(l) || 0) + 1);
  let n = 0;
  for (const l of b.split('\n')) { const c = count.get(l) || 0; if (c) count.set(l, c - 1); else n++; }
  return Math.max(n, [...count.values()].reduce((x, y) => x + y, 0));   // an edited line is one change, not two
};
// Someone else saving the same page, in the demo only (docs/editor.md, "Merging"): File → Simulate someone else's
// save makes "Ana"'s version of the text last saved, keeps it as the site's newest, and refuses the next Save with
// `conflict`, as a real host's save would; merge.fetch gives the editor the two texts, and merge.accepted says the
// writer has merged with it (the next Save is against it). With versions on, Ana's version is also added to this
// browser's versions, as another tab's would be, so the editor offers to bring in her changes before any Save.
// site.text: Ana's newest (null once the writer has saved over it); mergedWith: the text of hers the writer last merged.
const site = { text: null, version: 0, merged: 0, mergedWith: null, texts: new Map() };
let lastSaved = original;
function conflict() { return Object.assign(new Error('Someone else saved this page since you opened it.'), { code: 'conflict' }); }
async function hostSave(text) {
  if (site.version !== site.merged) throw conflict();
  lastSaved = text; site.text = null; site.mergedWith = null;
  return new URLSearchParams(location.search).get('save') === 'host' ? demoSave(text) : 'Saved (the demo sends nothing)';
}
function simulate(editor, mode) {
  const r = someoneElse(site.text ?? lastSaved, editor.text, mode);
  if (r.error) { notice('Nothing simulated', r.error); return; }
  site.text = r.text; site.version++; site.texts.set(site.version, r.text);
  editor.versions?.add({ text: r.text, kind: 'saved', reason: 'save', actor: { name: 'Ana (simulated)' } }).catch(() => {});
  notice('Ana saved this page (simulated)', r.said + ' Now Save (⌘S): your Save is refused, and the merge view opens. Or bring in her changes from the bar above the text.');
}
function notice(title, text) {
  const ok = document.createElement('button');
  ok.type = 'button'; ok.className = 'di-primary'; ok.textContent = 'OK';
  const heading = document.createElement('h2'); heading.textContent = title;
  const p = document.createElement('p'); p.textContent = text;
  const actions = document.createElement('div'); actions.className = 'di-actions'; actions.append(ok);
  const dialog = document.createElement('dialog');
  dialog.className = 'di-dialog demo-notice'; dialog.setAttribute('aria-label', title);
  dialog.append(heading, p, actions);
  ok.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { dialog.remove(); window.draftEditor.focus(); });
  document.getElementById('editor').append(dialog);
  dialog.showModal(); ok.focus();
}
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
  { href: '?sample=figures', label: 'Live figures, drawn by the site\'s own code from settings in the text' },
  { href: '?sample=import', label: 'An essay with citations typed by hand, for Import citations' },
  { href: '?sample=history', label: 'The sample essay with a history by several (made-up) people, for Tools: Compare versions and Who wrote what' },
  { href: '?sample=details', label: 'The sample essay with its page details (front matter in a Details panel, as KR\'s edit page has)' },
  { href: '?sample=access', label: 'A short paper with passages for some readers, by two conditions (audience and medium): the Access bar over the preview; Tools, then Access summary…; Tools, then Check anonymity…; File, then Download this copy' },
  { href: '?sample=anonymity', label: 'A page full of clues to who wrote it, for Tools, then Check anonymity… (and the mark beside Previewing, over the preview)' },
  { href: '?sample=private', label: 'Notes that name someone the app asks to keep private, for Tools, then Check anonymity… (&access=off: the same in an app with no access conditions)' },
  { href: '?sample=members', label: 'Workshop notes with a part for members only (try File, then Simulate someone else’s save)' },
  { href: '?sample=limit', label: 'The sample essay with small limits (275 words, 1,500 characters, and 1 page), to watch the limit meter' },
  { href: '?sample=boxes', label: 'A game module’s room, with a read-aloud box that floats and a note (Insert → Box…)' },
  { href: '?sample=comments', label: 'The same room with comments from Mara, Jun, and Ada (Tools → Comments…; ?mode=comment for comment-only)' },
  { href: '?sample=pages', label: 'A report in three sections, opened in Pages layout, with headers and footers (File, then Document settings, then Page)' },
  { href: '?sample=columns', label: 'A section in two columns with a long box, opened in Pages layout (the box goes on in the next column)' },
  { href: '?sample=align', label: 'A module’s title page with centered, right-aligned, and left-aligned blocks (the Align button)' },
  { href: '?host=close', label: 'The sample essay in a pretend host’s dialog, with Done, Save, and Discard changes… (&context=page: a page of its own, Done reading Back)' },
  { href: '?host=items', label: 'The sample essay in a host that adds its own toolbar items (Word of the day, and one in Tools) and a Browser spellcheck switch' },
  { href: '?sample=cite-quotes', label: 'Two citations with quoted values: a quote left open (left as text) and braces inside a quote (opens in the Cite form)' },
  { href: '?sample=spaces', label: 'Spaces and line breaks you can see, as chips: spaces, kept together or not, and line breaks with space after them (Insert, then Space… or Line break…)' },
  { href: '?sample=links', label: 'Links as chips: the words are text, the address is behind a small arrow (and the kinds of link left as written)' }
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
// origin (evilgeniusofevil.github.io), which every Pages project of the account shares and can read: said once, until the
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
// ?host=items: the page acts as a host with toolbar items of its own and a Browser spellcheck switch (host-items.mjs).
const hostItems = hostItemsOn(), spellOn = spellcheckAtStart();
const hostBox = hostItems ? hostHeader(() => window.draftEditor, spellOn) : null;
const headerBox = note && hostBox ? Object.assign(document.createElement('div'), { className: 'demo-headers' }) : null;
headerBox?.append(hostBox, note);
const header = headerBox || hostBox || note;

// window.draftEditor: the editor's API for hosts, to try in the console, for example
//   draftEditor.on('change', e => console.log(e.source, e.text.length)); draftEditor.on('provenance', console.log)
// The demo's access conditions. Nothing about them is draft's own: a real app passes its own, from its own data.
// documentValues: a document may add its own values in its front matter (access: { audience: [bob] }), as docs.inator
// is expected to allow; they make copies only, never access on a server.
const demoAccess = sample === 'members'
  ? { defaultCondition: 'groups', forms: ['block', 'bare'], documentValues: true,
      conditions: [{ id: 'groups', label: 'Group', default: 'everyone', values: [{ id: 'everyone', label: 'Everyone' }, { id: 'members', label: 'Members' }] }] }
  : { defaultCondition: 'audience', documentValues: true,
      conditions: [
        { id: 'audience', label: 'Audience', default: 'public', values: [{ id: 'public', label: 'Public' },
          { id: 'reviewer', label: 'Reviewer', conceal: ['authors', 'comments', 'versions', 'running'] }, { id: 'editor', label: 'Editor' }] },
        { id: 'medium', label: 'Medium', default: 'web', values: [{ id: 'web', label: 'Web page' }, { id: 'print', label: 'Print' }] }],
      identity: () => ({ names: ['Ada Lovelace', 'Grace Hopper'], sites: ['example.org/lovelace-lab'] }),
      // The app's own findings: here, links to the lab's results page, which only some readers may open.
      findings: copy => [...copy.text.matchAll(/https:\/\/example\.org\/lovelace-lab\/masks\/results/g)].map(m => ({ start: m.index, end: m.index + m[0].length, message: 'Links to the results page, which only signed-in members can open.' })) };

// ?host=close: a pretend host that can take the writer back (close-host.mjs): Done, Save, and Discard changes…, the
// editor in the host's dialog (&context=page: a page of the host's, Done reading "Back"; &context=inline: in a form).
const closeDemo = closeHostOn() ? closeHost({ editor: () => window.draftEditor }) : null;

window.draftEditor = mountEditor(closeDemo ? closeDemo.element : document.getElementById('editor'), {
  fullWindow: !closeDemo,
  label: 'draft.inator',
  ...(header && { header }),   // the GitHub Pages note, and with ?host=items the host's own controls, above the text
  ...(hostItems && { toolbar: { items: hostToolbarItems(notice) } }),   // ?host=items: the host's own buttons and menu items
  spellcheck: spellOn,   // ?spellcheck=off: the browser's own spellcheck off at the start
  ...(bodyOnly ? {} : { collection: 'essays', slug: 'masks-in-ritual' }),   // the Details panel (collections.js)
  text: load,
  reset: historySample ? () => { try { sessionStorage.setItem(HISTORY_RESET, '1'); } catch { /* reloads all the same */ } location.reload(); return new Promise(() => {}); } : load,
  // Who is writing: the demo's history sample says Mara Ellison (declared, not signed in); the others don't say.
  ...(historySample && { actor: PEOPLE.mara }),
  ...(commentSample && { actor: PEOPLE.ada }),
  // People's pictures beside comment authors (the `people` option): drawn, generic avatars under demo/editor/avatars/.
  // The review bot has none, so it shows its initials, with a model's mark.
  ...(commentSample && { people: {
    [PEOPLE.mara.name]: { avatar: new URL('avatars/mara.svg', import.meta.url).href },
    [PEOPLE.jun.name]: { avatar: new URL('avatars/jun.svg', import.meta.url).href },
    [PEOPLE.ada.name]: { avatar: new URL('avatars/ada.svg', import.meta.url).href },
    [PEOPLE.bot.id]: { name: PEOPLE.bot.name, kind: 'model' }
  } }),
  ...(new URLSearchParams(location.search).get('mode') === 'comment' && { mode: 'comment' }),
  // Save: the demo's stand-in for a host's save (nothing is sent; ?save=host says how much a real save would change),
  // refused with `conflict` after File → Simulate someone else's save, until the writer merges.
  save: closeDemo ? closeDemo.save(hostSave) : hostSave,
  merge: {
    // Where the writer's text came from (the last save, or Ana's text last merged), and Ana's newest.
    fetch: async () => (site.text == null ? null : { base: site.mergedWith ?? lastSaved, theirs: site.text, label: 'Ana’s save (simulated)' }),
    // The writer merged with that text of Ana's: the next Save goes through unless she has saved again since.
    accepted: ({ theirs }) => { site.merged = Math.max(site.merged, ...[...site.texts].filter(([, t]) => t === theirs).map(([v]) => v)); site.mergedWith = theirs; }
  },
  // Audience zones for parts for some readers only ({access members} … {access end}; access.js): a merge
  // never moves words between readers without asking. ?sample=members has such a part.
  zones: demoZones,
  // Access conditions (data contract, "Access conditions"): the app declares them; draft responds. The demo's own two
  // condition sets, audience and medium, so a page can use both at once; the members sample has a group instead,
  // as cms.inator's groups are. `identity` is what Tools → Check anonymity… looks for (synthetic names).
  ...(!(sample === 'private' && new URLSearchParams(location.search).get('access') === 'off') && { access: demoAccess }),
  // ?sample=private: names and topics the app asks to keep out of the page, in every copy (invented ones). A real app
  // reads its own list, which then reaches the browser of whoever opens the editor.
  ...(sample === 'private' && { sensitive: () => [
    { name: 'Jun Park', also: ['Juno'], use: 'Tomas', note: 'A guest who asked not to be named.' },
    { name: 'Will Sato', use: 'a friend' },
    { topic: 'Health', words: ['clinic', 'diagnos*'] }] }),
  zoneLabel: demoZoneLabel,
  // Versions in this browser (IndexedDB): automatic ones as you write, a saved one on ⌘S, named ones from File. Each
  // sample has its own. ?versions=off for none (no IndexedDB database is made).
  versions: !versionsOn ? false
    : historyStore || { key: 'draft-inator-demo:' + (sample || 'essay'), limits: { keepAllHours: 72 } },
  // Every File item the editor has today: New and Open… (the demo's own), Import a file, Import citations, Save (⌘S),
  // Save a named version…, Versions…, Export (Markdown, HTML, and PDF by Print), and Print. A CMS might pass { export: [], print: false }.
  file: {
    new: editor => { if (editor.text === blank || confirm('Start a new, empty article? This one is replaced (the demo keeps nothing).')) { editor.text = blank; editor.focus(); } },
    open: () => openList(),
    export: ['markdown', 'html', 'pdf'],
    print: true,
    // The demo only: someone else saving the same page meanwhile, to try the merge view without a host.
    more: [{ label: 'Simulate someone else’s save', items: [
      { label: 'In another paragraph (merges on its own)', run: editor => simulate(editor, 'elsewhere') },
      { label: 'In the sentence you changed (a conflict)', run: editor => simulate(editor, 'clash') },
      { label: 'Opening the members’ part to everyone', run: editor => simulate(editor, 'open-part') }
    ] }],
    ...(closeDemo && closeDemo.file)   // ?host=close: close, context, and doneLabel, the pretend host's
  },
  // A host's own place to import from (the `import` option): File → Google Docs (sample)… stands in for a host's
  // Google Picker and Drive export (docs/import-google-docs.md), handing the editor a made-up Google Docs file
  // (tools/gdocs-fixture.js) as Drive's .docx export would. draft never holds Google credentials.
  import: { sources: [{ id: 'gdocs-sample', label: 'Google Docs (sample)…',
    pick: async () => ({ name: 'The Beetle Crossing.docx', docx: await (await fetch(new URL('../../test/fixtures/gdocs-adventure.docx', import.meta.url))).arrayBuffer() }) }] },
  render,
  // ?sample=limit: limits the site sets (as window.DRAFT_DOCUMENT or documentDefaults would), small enough that the
  // essay starts near 80% and a few sentences take it past 90% and then over. The meter is on unless ?meter=off.
  ...(sample === 'limit' && { documentDefaults: { word_count: { limit: 275, limits: { characters: 1500, pages: 1 }, words_per_page: 300 } } }),
  // ?sample=pages: a paper app's choice (as docs.inator would make it): Pages layout first, Web still offered. Its
  // headers and footers start from the site's (DRAFT_DOCUMENT or documentDefaults: here a running title as branding,
  // which the sample's masthead block, a synthetic mark and name, lays out with its icon).
  // ?sample=columns: the same, for a section in two columns that holds a box too tall for its first column. On the
  // reader's own paper (Letter in the US); ?paper=a5 for another.
  ...(sample === 'columns' && { pageView: { default: 'pages', offer: ['web', 'pages'] },
    documentDefaults: { page: { ...(new URLSearchParams(location.search).get('paper') && { size: new URLSearchParams(location.search).get('paper') }), footer: { center: 'Page {page} of {pages}' } } } }),
  ...(sample === 'pages' && { pageView: { default: 'pages', offer: ['web', 'pages'] },
    documentDefaults: { page: { size: 'a5', margin: { top: '22mm' }, first_page: 'same', header: { left: 'Example Press', right: '{section}' }, footer: { center: 'Page {page} of {pages}' } } } }),
  meter: new URLSearchParams(location.search).get('meter') !== 'off',
  // The status line: every item, "Draft kept in this browser" included (a host that saves would leave it off). Try
  // ?status=off (none) or ?status=words,comments (only those), as a host's `status` option would; ?zoomkeys=off leaves
  // ⌘+, ⌘−, and ⌘0 to the browser.
  status: (q => (q === 'off' ? false : q ? Object.fromEntries(['words', 'citations', 'figures', 'comments', 'problems', 'grammarly', 'kept'].map(k => [k, q.split(',').includes(k)])) : { kept: true }))(new URLSearchParams(location.search).get('status')),
  ...(new URLSearchParams(location.search).get('zoomkeys') === 'off' && { zoomKeys: false }),
  // ?rows=format,insert: only those rows of buttons, as a host's `toolbarRows` would (here, no view row).
  ...(new URLSearchParams(location.search).get('rows') && { toolbarRows: Object.fromEntries(['format', 'insert', 'view'].map(r => [r, new URLSearchParams(location.search).get('rows').split(',').includes(r)])) }),
  contextMenu: new URLSearchParams(location.search).get('contextmenu') === 'off' ? false : undefined,   // ?contextmenu=off: the browser's own menu
  // ?layouts=split,write: only those arrangements, as a host's `layouts` would; ?layoutkeys=off: no arrangement keys.
  ...(new URLSearchParams(location.search).get('layouts') && { layouts: new URLSearchParams(location.search).get('layouts').split(',') }),
  ...(new URLSearchParams(location.search).get('layoutkeys') === 'off' && { layoutKeys: false }),
  ...(hostCompact && { head: 'menus', detailsTitle: false }),
  images: hostSeams ? seamImages : SAMPLE_IMAGES,
  ...(hostSeams && {
    context: { author: 'Example Author (from the app)' },
    pageView: { default: 'pages', offer: ['web', 'pages'] },
    documentDefaults: { page: { size: 'a5', footer: { left: '{author}', right: 'Page {page} of {pages}' } } },
    ...(historyStore && { versions: { store: historyStore, readOnly: true } })
  }),
  // Live figures: the host's own renderers, by name ({figure js:wave | …}). Only these run; the text gives them settings.
  // `licenses` adds the site's own wording to the Figure dialog's license menu, after the standard licenses.
  figures: { renderers: { wave, ...(hostCompact && { 'saved-wave': savedWave }) }, licenses: ['Used with permission'],
    ...(hostSaves && { savedSVG: f => keptDrawings.get(f.label) || null, keepSVG: async f => { keptDrawings.set(f.label, { svg: f.svg, valid: true }); } }) },
  storageKey: historySample ? HISTORY_DRAFT : sample === 'access' ? 'draft-inator-editor-access' : sample === 'anonymity' ? 'draft-inator-editor-anonymity' : sample === 'private' ? 'draft-inator-editor-private' : importSample ? 'draft-inator-editor-import' : sample === 'equations' ? 'draft-inator-editor-equations' : sample === 'figures' ? 'draft-inator-editor-figures' : sample === 'members' ? 'draft-inator-editor-members' : sample === 'boxes' ? 'draft-inator-editor-boxes' : sample === 'pages' ? 'draft-inator-editor-pages' : sample === 'columns' ? 'draft-inator-editor-columns' : sample === 'align' ? 'draft-inator-editor-align' : sample === 'cite-quotes' ? 'draft-inator-editor-cite-quotes' : sample === 'suggest' ? 'draft-inator-editor-suggest' : commentSample ? 'draft-inator-editor-comments' : sample === 'limit' ? 'draft-inator-editor-limit' : withDetails ? 'draft-inator-editor-file' : 'draft-inator-editor-essay',   // whole files: a body-only draft from 0.4 isn't offered
  citations: { compileHTML, cache: structuredClone(siteCache), citationStyle: 'chicago-author-date' },
  tidy: new URLSearchParams(location.search).get('tidy') === 'off' ? null : { codemirror },   // Tidy view: citations, figures, and math as chips (?tidy=off for the plain text box)
  math: { katex },   // LaTeX math as MathML; numbered equations and figures, and {ref …}   // formatted, with endnotes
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
