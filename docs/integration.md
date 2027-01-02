# Embed the editor in a web app

This guide puts draft.inator's article editor into another web app: a CMS, a writing desk, a lab notebook, anything
that has a text to edit and somewhere to keep it. It is written so a developer (or an AI agent working in the host's
repository) can follow it without reading draft.inator's source. The complete reference for every export, option,
and event is [the API reference](api.md); the longer explanations of each feature are in [the editor in depth](editor.md).

It works offline: nothing in it calls the network (unless you pass `cues.lookup`), and with `storageKey` and `versions`
left out it keeps nothing past the session but Keep mine choices for cues (see [Storage](#13-common-collisions)). A working copy of everything below is in [`examples/embed/`](../examples/embed/): run `npm run demo` in this
repository and open `http://localhost:4321/examples/embed/`.

**What the editor is.** One text, in Markdown with draft.inator's blocks (citations, figures, equations, tables,
breaks, boxes, and comments), with a live preview (as the site shows it, or as printed pages), menus (File, Edit, View,
Format, Insert, Tools), versions, merging, Word import, Export, and Print.
**What it isn't.** It doesn't load or save anything on its own, has no list of documents, no sign-in, and no idea who
may read what. The host does those, through the options and events below.

Contents: [1 Files to serve](#1-files-to-serve) · [2 Load them](#2-load-them) · [3 Mount it](#3-mount-it) ·
[4 Saving](#4-saving) · [5 Events](#5-events) · [6 Versions](#6-versions) · [7 Merging](#7-merging) ·
[8 Optional features](#8-optional-features) · [9 Security policy](#9-content-security-policy) ·
[10 Theming](#10-theming) · [11 Sizing](#11-sizing-in-a-host-layout) · [12 Keys](#12-keyboard-shortcuts) ·
[13 Common collisions](#13-common-collisions) · [14 Checklist](#14-checklist) · [15 Upgrading from 0.6](#15-upgrading-from-06) ·
[16 Upgrading from 0.5](#16-upgrading-from-05) · [17 Upgrading from 0.4.0](#17-upgrading-from-040) ·
[Who adapts to whom](#who-adapts-to-whom)

## 1. Files to serve

Plain files, no build step, no npm install, no network requests of their own. Copy them from a tagged release (the
version is in `package.json` and [the changelog](../CHANGELOG.md)) and record the commit you copied.

| Copy | Needed | Why |
|---|---|---|
| `src/editor/` (the whole folder) | Yes | `editor.js` imports its siblings, some only when a feature is first used (the table dialog, Word import, Proofread), and `tidy.js` loads `tidy.css` from beside itself. Copy the folder whole |
| `src/blocks/citation.js` | For citations | The Cite block (a classic script) |
| `src/blocks/figure.js` | For figures | The Figure block (a classic script) |
| `vendor/codemirror/` | For Tidy view | Markers shown as chips; without it the text pane is a plain text box |
| `vendor/katex/` | For math | LaTeX drawn as MathML; equations, numbering, and cross-references |
| `vendor/citation-inator/` | For formatted citations, Import citations | cite.inator's compiler, importer, and citation panel |
| A Markdown renderer | Strongly advised | draft.inator doesn't ship one. The demos use marked (`demo/vendor/marked/`) with `src/editor/markdown-extras.js` |

Keep the repository's layout under one prefix (for example `/vendor/draft-inator/src/editor/…`,
`/vendor/draft-inator/vendor/katex/…`) so relative imports keep working. Serve `.js` and `.mjs` as JavaScript and
`.css` as CSS. Keep the `LICENSE` files (MIT, and each vendored library's own).

## 2. Load them

```html
<link rel="stylesheet" href="/vendor/draft-inator/src/editor/editor.css">

<div id="editor"></div>

<!-- Classic scripts, in this order. -->
<script src="/vendor/draft-inator/src/editor/forms.js"></script>      <!-- 1. first: the blocks register with it -->
<script src="/app/draft-data.js"></script>                            <!-- 2. optional: window.DRAFT_WORKS and friends -->
<script src="/vendor/draft-inator/src/blocks/citation.js"></script>   <!-- 3. the blocks you want -->
<script src="/vendor/draft-inator/src/blocks/figure.js"></script>
<script type="module" src="/app/edit.mjs"></script>                   <!-- 4. your module, which mounts the editor -->
```

The order matters. `forms.js` defines `window.CMS.registerEditorComponent` when no CMS is on the page, and each block
registers itself with it; a block loaded before `forms.js` quietly does nothing, and `mountEditor` throws if
`forms.js` isn't loaded at all. A block you don't load (or leave out with the `blocks` option) gets no button, and its
tags stay as plain text: nothing is lost.

The optional data script sets globals the blocks read (the [data contract](data-contract.md) is the full list):

```js
window.DRAFT_WORKS = [{ id: 'bell-1992-ritual', note: 'Bell 1992', title: 'Ritual Theory, Ritual Practice', year: 1992 }];
window.DRAFT_TOPICS = [];                 // topics a citation can be tagged with
window.DRAFT_CITATION_KEYWORD = 'cite';   // only if the site writes {ref …} or another keyword instead of {cite …}
window.DRAFT_DOCUMENT = {};               // the site's document settings (numbering, placement, limits, page), optional
window.DRAFT_BOXES = {};                  // the site's own box presets, optional
window.DRAFT_PEOPLE = {};                 // pictures for comment authors, optional (or the people option)
```

`draft-inator works` (see [the build tools](tools.md)) writes `DRAFT_WORKS` from a cite.inator cache. A host with no
citation records can leave it out: the Cite block still opens, with an empty list.

## 3. Mount it

```js
// /app/edit.mjs
import { mountEditor } from '/vendor/draft-inator/src/editor/editor.js';
import { marked } from '/app/vendor/marked.esm.js';
import { markdownExtras } from '/vendor/draft-inator/src/editor/markdown-extras.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
marked.use({ gfm: true, renderer: { html: ({ text }) => esc(text) } });   // raw HTML shown as text
marked.use(markdownExtras(marked));                                        // footnotes, ^sup^, ~sub~

const editor = mountEditor(document.getElementById('editor'), {
  text: async () => (await fetch('/api/doc/42')).text(),   // a string, or an async function
  render: md => marked.parse(md),
  bodyOnly: true,                                          // the text box holds exactly what you gave
  save: async text => { await putDoc(42, text); return 'Saved'; }
});
await editor.ready;      // the text is loaded
editor.focus();
```

`mountEditor(root, options)` empties `root`, gives it the class `di-editor`, and builds the editor inside it. It
returns the editor object at once; `editor.ready` resolves when the text has loaded. Read the current text with
`editor.text`; set it (to load another document into the same editor) with `editor.text = '…'`.

**Your renderer must escape.** The preview shows whatever HTML your `render` returns. marked doesn't sanitize: it
passes raw HTML and `javascript:` links through and leaves an image's description unescaped. Show raw HTML as text,
allow only safe link and image addresses, and escape descriptions and titles; `demo/editor/setup.mjs` has a complete
renderer to copy. Without `render`, the preview shows plain paragraphs.

### The options

Every option is optional except `text`. Defaults are what the editor does without it. Exact shapes are in
[the API reference](api.md#mounteditor-options).

| Option | What it does | Default |
|---|---|---|
| `text` | The Markdown to edit: a string, or a function returning one or a promise of one | `''` |
| `render(markdown)` | Markdown to HTML for the preview (must escape raw HTML) | Plain paragraphs |
| `save(text)` | Adds Save (button, File → Save, ⌘S). Return a message to show; throw to show an error (nothing is lost). Throw an error with `code: 'conflict'` to start a merge | No Save, unless versions are on |
| `done(text)` | Adds a Done button, to leave the editor | None |
| `reset()` | Adds File → Start again from the sample; loads the text it returns | None |
| `label` | The badge at the top left | `'Editing'` |
| `textLabel` | The editable text's accessible name, in the text box and Tidy view ("Notes") | `'The article, in Markdown'` |
| `previewClass` | Your article class on the preview, so it looks like your pages; your styles win | None |
| `fullWindow` | Fill the window (or the element's box) with no frame, instead of a framed box | `false` |
| `layout` | First arrangement: `'split'`, `'stacked'`, `'write'`, or `'preview'`. A choice remembered under `storageKey` wins | `'split'` |
| `layouts` | The arrangements View → Arrangement offers, such as `['write']` for a host with its own preview; with one, Arrangement is left out | All four |
| `layoutKeys` | `false` turns off the arrangement keys (⌘\ and ⌥⌘1 to ⌥⌘4), for a host that uses them | On |
| `pageView` | `{ default, offer }`: View → Layout, Web (flowing), Print (printed pages with headers and footers), or Annotated (those pages with their comments beside them) | `{ default: 'web', offer: ['web', 'pages'] }` |
| `insert` | Insert items to turn off: `{ equation, figure, table, footnote, citation, reference, rule, break, box }`, each `false` to remove its menu item, button, and key; `false` for all | All on |
| `edit` | Which Edit items exist: `{ undo, redo, cut, copy, paste, selectAll, find, findInVersions }`; `find: false` leaves ⌘F to your page | All on |
| `tools` | Which Tools items exist: `{ count, compare, authorship, cues, items: [{ id, label, run }] }`, or `false` | Count…, Comments…, and, with versions, Compare and Who wrote what |
| `contextMenu` | `{ items }` adds your items to the right-click menu; `false` leaves the browser's | On |
| `meter` | `false` hides the limit meter (shown only when the document sets a limit) | On |
| `status` | `false` hides the status line; `{ words, citations, figures, comments, problems, grammarly, kept }` turns items on or off. `kept` ("Draft kept in this browser") is off by default when you own saving (`file: { save: false }`, or your own versions store), since your Save is what counts there | All on, `kept` as said |
| `zoomKeys` | `false` leaves ⌘+, ⌘−, and ⌘0 to the browser's page zoom even inside the editor (View → Zoom ▸ still works) | On, inside the editor only |
| `toolbarRows` | `{ format?, insert?, view? }`: `false` leaves that row of buttons out (not drawn, not in Customize…); its commands stay in their menu and the command palette | All three rows |
| `changeDelay` | Milliseconds typing pauses before `'change'` reports it; `0` for every keystroke | `300` |
| `bodyOnly` | The text box holds the whole text; nothing is split off as front matter | On unless `collection` or `fields` |
| `header` | An element of yours, shown above the toolbar and text | None |
| `storageKey` | Keep a recovery copy of unsaved text, small uploads, and View choices in `localStorage` under this prefix | Off |
| `versions` | `true`, `{ key, limits, timing }` (this browser, IndexedDB), or your own store (§6) | Off |
| `merge` | `{ fetch, accepted, extraItems, onExtraItem }`: merging after a refused Save (§7) | Merges from the version store only |
| `zones(text)` | Your audience zones, so a merge never moves words between readers unasked (§7) | None |
| `zoneLabel(name)` | A zone's readers in words, for the merge view; `null` means text outside every zone | "members" only |
| `file` | Which File items exist: `{ new, open, importFile, importCitations, save, saveVersion, versions, settings, export, print, more }` (§4) | What the editor can do with the options given |
| `openFiles` | `false` removes Import a file (older name for `file: { importFile: false }`) | `true` |
| `blocks` | Only these blocks, such as `['citation']` | Every block loaded |
| `images` | `[{ label, path, url? }]`: images a figure can choose | None |
| `publicFolder` | Where uploads are written in tags | `'/uploads'` |
| `math` | `{ katex, macros?, refNames? }`: math, numbering, and cross-references (§8) | No math |
| `figures` | `{ renderers, staticSVG?, timeout?, width?, licenses? }`: live figures and the license menu (§8) | Images only |
| `boxes` | `{ presets }`: box presets for this editor, over `window.DRAFT_BOXES` | The four built-in presets |
| `tidy` | `{ codemirror }`: Tidy view, markers as chips (§8) | Plain text box |
| `citations` | `{ compileHTML, cache, citationStyle?, inspectorAttributes? }`: formatted citations in the preview (§8) | Each work's note |
| `cues` | `{ lookup?, cache?, describe?, kept? }`: suggested cues, and DOI lookups when you pass `lookup` | Suggestions from the site's works, no network |
| `importer` | `{ process, describe?, siteCache?, onRecords?, recordId?, handTyped?, siteWorks? }`: Import citations (§8) | Off |
| `showImport` | Show Import citations grayed out when there's no importer | `false` |
| `document` | The article's own document settings, for a body-only host that keeps them | `{}` |
| `documentDefaults` | Site document settings, over `window.DRAFT_DOCUMENT` | None |
| `documentDialog` | `{ applyLabel }`: the words on Document settings' button | "Save" with Details, "Apply" body-only |
| `actor` | `{ id, name, kind? }` (or a function returning it): who is writing, for versions and comments; may carry `avatar`, `initials`, `color` | Asks for a name when commenting |
| `people` | `{ [idOrName]: { name?, avatar?, initials?, color?, kind? } }` or `(actor) => person`: pictures beside comment authors ([below](#comments-and-peoples-pictures)) | Initials on a color from the name |
| `comments`, `mode` | `false` turns comments off; `mode: 'comment'` opens the editor comment-only | Comments on |
| `spellcheck` | `false`: no spelling marks, autocorrect, or autocapitalize in the text (text box and Tidy view) | `true` |
| `toolbar` | `{ items: [{ id, label, onClick, icon?, menu?, row?, group?, isEnabled?, … }] }`: buttons and menu items of yours (§13, "Your own buttons") | None |
| `collection`, `fields`, `entries`, `slug` | The Details panel: front matter edited as a form (see [the editor in depth](editor.md#front-matter)) | Off |
| `access` | `{ conditions, defaultCondition?, forms?, documentValues?, identity?, findings? }`: your app's access conditions, and with them the preview control, Insert → Access…, Download this copy, and Check anonymity ([below](#access-conditions)) | None: a passage is a problem |
| `insert` | `{ access: false }`: no Insert → Access… | On |
| `sensitive` | Names and topics to keep out of a page: a list, or a function that returns one ([below](#names-and-topics-to-keep-private)) | None |

### What `mountEditor` returns

| Member | |
|---|---|
| `ready` | Promise: the text has loaded |
| `text` | Get or set the whole text (setting it is one `'change'` with `source: 'api'`) |
| `focus()` | Put focus in the text |
| `setLayout(id)` | `'split'`, `'stacked'`, `'write'`, or `'preview'` |
| `pageView` | Get or set View → Layout: `'web'`, `'pages'`, or `'annotated'` |
| `print()`, `printHTML()` | File → Print…; or the paper document it prints, as HTML, for your own PDFs |
| `on(event, fn)` / `off(event, fn)` | Listen (§5). `on` returns a function that stops listening |
| `insert(text, { at })` | Put text in at the cursor (or offset `at`) as one undoable step; returns `{ start, end }` |
| `flush()` | Send typing still waiting as a `'change'` now (call before your own save) |
| `handTyped` | `{ count, examples }`: citations typed by hand, not yet markers |
| `saveVersion(name?)` | Make a saved version now; resolves to its VersionInfo (throws when versions are off) |
| `versions` | The version store, or `null` |
| `openVersions()` | Open the Versions panel |
| `openMerge({ theirs, base?, label?, extraItems? })` | Open the merge view on a newer text; resolves `{ accepted, text }` |
| `mergeView` | While open: `{ isOpen, updateExtraItem(id, patch), leave() }` |
| `document` | Get or set the article's own document settings |
| `documentSettings` | The resolved settings (built-in, site, collection, article) |
| `openDocumentSettings()` | Open File → Document settings… |
| `wordCount()`, `openCount()` | The counts Tools → Count… shows; open it |
| `comments()`, `openComments()` | The comment threads; open Tools → Comments… |
| `openCompare()`, `openWhoWroteWhat()` | Open Tools → Compare versions… or Who wrote what |
| `figureSVG(label)`, `figureSVGs()`, `figureRenderers` | Live figures as stamped static SVG; the renderers in use |
| `updateWorks(works)`, `openCues()` | Refresh generated cues when your works change; open Tools → Check cues… |
| `spellcheck` / `setSpellcheck(on)` | Whether spelling is on; turn it on or off |
| `addToolbarItem(item)` / `removeToolbarItem(id)` | Add a button or menu item of yours (returns a function that removes it); remove one |
| `refreshToolbar()` | Ask your items' `isEnabled` again |
| `destroy()` | Take the editor down and empty the element; resolves when versions still being sent are kept |

The full list is in [the API reference](api.md#the-editor-object).

## 4. Saving

Saving is yours. draft.inator never decides where text goes.

- **Your `save(text)`** is called by the Save button, File → Save, and ⌘S. Typing still waiting is flushed first. If the
  text hasn't changed since it was loaded or last saved, Save says so and doesn't call you. Return a string to show
  in the status line. Throw to show the error; the text stays as it is. Throw an error whose `code` is `'conflict'` to
  open the merge (§7), or `'forbidden'` or `'not-found'` to tell the writer plainly that it can't be saved here any
  more (their text is kept).
- **A host with its own Save** (one that covers its own fields too) passes `file: { save: false }`: no Save button, no
  menu item, and ⌘S is left to your page. Call `editor.flush()`, then read `editor.text`, in your own save; then
  `editor.saveVersion()` if versions are on.
- **Autosave** is a `'change'` listener of yours, debounced as you like; the editor already waits for typing to pause
  (300 ms, or `changeDelay`) before it reports. For a Save button that lights up at the first keystroke, listen for
  `'input'`, which comes at once.

### Done and Discard: taking the writer back (0.7.0)

When your app can take the writer back (close a dialog, go back to a list), pass `file.close`. The head's primary
button becomes **Done**: it saves exactly as Save does, then calls your `close`. **Save** stays, secondary, for
"save and keep editing"; **Discard changes…** goes back to the text as it was opened (asked first; with versions, what
the writer had is kept as a version), then calls your `close`. Without `close` nothing changes.

```js
const editor = mountEditor(dialogBody, { text, save,
  file: {
    context: 'dialog',            // 'page' (default) or 'inline'
    doneLabel: 'Save & close',    // or 'Back' in a page; default 'Done'
    close: async ({ reason, text, savedSinceOpen }) => {
      // reason 'done': saved (or nothing to save). reason 'discard': `text` is the opening text; if
      // savedSinceOpen, your copy is the last save and you may write `text` back.
      dialog.close();
    }
  }
});
// In a <dialog> of yours, Escape is the editor's: it closes when nothing is unsaved, and asks when something is.
dialog.addEventListener('cancel', e => { e.preventDefault(); editor.requestClose(); });
```

- **Done** never closes over a failed save: a refusal from your `save` (or Save's own checks) keeps the editor open
  with the error, and so does typing that arrived while saving. With nothing unsaved it calls `close` without calling
  `save` or making a version. Pressing it twice, or ⌘S meanwhile, never writes or closes twice. If `close` throws, the
  editor stays and says "Not closed: …".
- **`context`**: `'dialog'` adds a Close (×) at the end of the head and makes Escape ask (only with unsaved changes);
  `'page'` and `'inline'` leave Escape to your page. `doneLabel: 'Back'` suits a page.
- **`discard: false`** hides Discard changes….
- With **`file: { save: false }`** (your own Save), Done calls `close({ reason: 'done', text })` and you save there.
- The older `done(text)` option (a quiet Done that only hands the text over) still works; `file.close` wins when both
  are given.

Details and the reasons: [Done, Save, and Discard](versions-and-save.md#done-save-and-discard). Try it in the demo
with `?host=close`.

### The File menu

The `file` option decides what File holds. An item turned off is absent, not grayed. Each key is `true` (the editor's
own), `false` (absent), or your function, called with the editor object.

```js
mountEditor(el, { text, render, save,
  file: {
    new: editor => startNewDocument(),        // only a host knows where a new document goes
    open: editor => showDocumentList(),       // only a host has a list
    export: ['markdown', 'html'],             // or [] for none; 'pdf' means "print to PDF"
    print: false,                             // printing left to your page
    more: [{ label: 'Send to reviewer', run: editor => send(editor.text) }]   // your own items
  }
});
```

| Key | Item | Default |
|---|---|---|
| `new`, `open` | New, Open… | Absent unless you pass a function |
| `importFile` | Import a file… (Word `.docx`, Markdown, text) | On |
| `importCitations` | Import citations… | On with `importer`; grayed with `showImport` |
| `save` | Save | On with `save` or versions |
| `saveVersion` | Save a named version… | On with versions |
| `versions` | Versions… | On with versions; your function replaces it (your own history page) |
| `close` (with `context`, `doneLabel`, `discard`) | Done (⌘Enter) and Discard changes… | 0.7.0; absent unless you pass `close` (above) |
| `settings` | Document settings… | On |
| `export` | Export ▸ Markdown, Markdown, plain…, HTML, PDF | `['markdown', 'plain-markdown', 'html', 'pdf']` |
| `print` | Print… (⌘P in the editor) | On: the article on paper. `false` also removes the editor's print stylesheet and ⌘P; your function replaces it; `{ render, page, urls, justify, runningHead, pageNumbers, notesHeading, referencesNumbered }` sets it up ([Printing and PDF](editor.md#printing-and-pdf)) |
| `more` | Your items, after Versions… | None. `[{ label, run }]`, or `{ label, items: [{ label, run }] }` for a submenu |

## 5. Events

`editor.on(type, fn)` returns a function that stops listening. Asking for any other event name throws, so a typo is
caught. A listener that throws is reported to the console and stops nothing else.

| Event | Payload | When |
|---|---|---|
| `'change'` | `{ text, source }` | The text changed. Typing is reported after a 300 ms pause; everything else at once. Loading isn't a change |
| `'provenance'` | `{ kind, range, text, detail }` | Words arrived from somewhere other than typing (paste, drop, import, a block form, Proofread, `insert`). Just after its `'change'` |
| `'version'` | VersionInfo | A version was made (§6) |
| `'document'` | `{ changes, paths, document, settings }` | The writer changed File → Document settings…; `changes` holds only changed keys, `null` meaning "remove" |
| `'input'` | `{ text, source }` | The text changed: every keystroke, at once (no pause), with the same payload as `'change'`. For a responsive dirty flag, or your own preview following the typing |
| `'selection'` | `{ start, end, line }` | The caret or selection moved (keys, clicks, typing): offsets in `editor.text`, and the caret's line from 1. For scrolling your own preview to match. Sent only while you listen |

`source` is one of `typing`, `paste`, `drop`, `undo`, `redo`, `api`, `insert`, `block`, `proofread`, `open-file`,
`import`, `details`, `document`, `restore`, `reset`, `merge`, `comments`. The full tables (and what `detail` holds for each
`kind`) are in [the API reference](api.md#events).

```js
let dirty = false;
editor.on('change', () => { dirty = true; });
editor.on('provenance', ({ kind, range, detail }) => log('arrived', kind, range, detail));   // never clipboard contents beyond what was put in
editor.on('document', ({ changes }) => saveDocSettings(42, changes));   // body-only hosts keep these with the document
editor.on('input', () => { saveButton.disabled = false; });            // at once, every keystroke
editor.on('selection', ({ line }) => myPreview.scrollToLine(line));    // your own preview follows the caret
```

## 6. Versions

Off unless you pass `versions`. A writer then never has to press Save to be safe: versions are made after a pause in
typing, every few minutes while typing goes on, on leaving the page, and around big changes; File → Versions… lists,
compares, restores, and undoes them.

- **In this browser:** `versions: true`, or `{ key, limits, timing }`. IndexedDB, compressed, one database
  (`draft-inator-versions`), opened only when first used. Give each document its own `key` (include the person if the
  computer is shared, and call `editor.versions.clear({ prefix })` on signing out).
- **Your own store:** pass an object with at least `list`, `read`, and `add`. The editor tells it apart from options
  by those three functions.

```js
const store = {
  where: 'the server',                                     // used in messages: "Can't reach the server"
  async list({ before, limit }) { return { items: [/* VersionInfo, newest first */], more: false }; },
  async read(id) { return { ...info, text }; },
  async add({ text, kind, reason, name, base, restoredFrom, sitting, at, age, key }) {
    // `key` is an idempotency key, the same on every retry: if you already have it, return that version.
    return { version: info, newer: false };
  },
  // optional: rename(id, name), remove(id), subscribe(fn) → unsubscribe, restore(id, { text })
};
mountEditor(el, { text, render, save, versions: store });   // or { store, timing }
```

Throw errors with a `code`: `offline` (kept in the tab's outbox and sent when back online), `forbidden` (automatic
versions stop for the sitting), `conflict` (with `error.newer`), `full`, `not-found`. Anything else is retried after
5 s, 15 s, 1 min, 2 min, and 5 min, then given up with a message. The rules for `at`, `age`, `key`, and `base`, and
the VersionInfo fields, are in [the editor in depth, "Versions"](editor.md#versions). Versions hold only the text:
nothing in them reaches a published page.

## 7. Merging

When two people change the same text, nothing is overwritten and nothing is merged unseen. The merge view opens in
the preview's place when your `save` throws `conflict`, when a newer version arrives through your store's `subscribe`
while the writer has changes, or from the Versions panel's Undo this version's changes. Changes in different
paragraphs or sentences merge on their own; clashes are shown side by side for the writer to decide.

```js
mountEditor(el, { text, render, save,
  merge: {
    fetch: async ({ reason, error, version, base, text, editor }) => {
      const newer = await loadLatest(42);          // reason: 'save' (refused) or 'newer' (heard through subscribe)
      return newer ? { base: textAsOpened, theirs: newer.text, label: `${newer.author}’s save` } : null;   // null: no merge possible
    },
    accepted: ({ trigger, text, base, theirs }) => { rememberBase(theirs); }   // your next save is against `theirs`
  },
  zones: text => [],                               // [{ start, end, zone }] for parts some readers only can see
  zoneLabel: name => (name === null ? null : `${name} only`)
});
```

After Accept, a refused Save runs again by itself. You can also open the view yourself with
`editor.openMerge({ theirs })`. The pure merge (`merge3`, `compare`, `checkAudience`) runs in Node and Workers too: see
[the API reference](api.md#mergejs). Zones are not access control: who may read what stays your server's job.

## 8. Optional features

### Comments and people's pictures

**High priority for any host with more than one writer.** Comments (Insert → Comment…, Tools → Comments…) need
nothing from you: they live in the text and are never published. What makes them readable is knowing who is who.
Pass `actor` (who is writing now) and `people` (everyone who may have written a message), and each name in a thread
and in the Comments list gets a small round picture:

```js
mountEditor(el, { text, render, save,
  actor: { id: user.id, name: user.displayName, kind: 'human' },        // who writes new messages
  people: {                                                             // keyed by actor id, or by name
    'mara-ellison': { name: 'Mara Ellison', avatar: 'https://cdn.example.org/people/mara.jpg' },
    'jun-park': { name: 'Jun Park', avatar: '/people/jun.png' },
    'Ada Quinn': { initials: 'AQ', color: '#7c3aed' },                  // no picture: initials on a color
    'review-bot': { name: 'Review bot', kind: 'model' }                  // a model: square, with a mark
  }
});
// Or look people up yourself, given { id, name, kind } (return null for "don't know"):
//   people: who => directory.get(who.id) && { name: …, avatar: directory.get(who.id).photoURL }
// Or set window.DRAFT_PEOPLE to the same object or function before mounting (the option wins).
```

- A message is looked up by its `actor.id` (written when you pass `actor`), then by its name (`by`). Nothing about
  people is written into the page.
- **Allow the pictures in your policy:** an avatar is an `<img>` with your address, so add its origin to `img-src`
  (`img-src 'self' blob: data: https://cdn.example.org`). Only `http(s):`, paths, `blob:`, and `data:image/…` load;
  any other scheme is refused. A picture that fails shows the initials.
- With no picture, the initials (or the ones worked out from the name) sit on `color` (any CSS color, set through
  the CSSOM, so no `'unsafe-inline'`), or on one of eight colors derived from the name.
- `kind: 'model'`, on a person or on an actor, marks a model's messages.
- The demo passes pictures for its three people: `demo/editor/?sample=comments`.

Each feature below is off until you pass what it needs; the menus and buttons appear with it.

```js
import katex from '/vendor/draft-inator/vendor/katex/katex.mjs';
import * as codemirror from '/vendor/draft-inator/vendor/codemirror/codemirror.mjs';
import { compileHTML } from '/vendor/draft-inator/vendor/citation-inator/citation-compiler.mjs';
import { processImportRequest } from '/vendor/draft-inator/vendor/citation-inator/citation-import.mjs';

mountEditor(el, { text, render, save,
  math: { katex, macros: { '\\R': '\\mathbb{R}' } },          // Insert → Equation…, Cross-reference…; ⌘M
  tidy: { codemirror },                                       // View → Tidy: markers as chips
  citations: { compileHTML, cache: siteCache, citationStyle: 'chicago-author-date' },   // preview as published
  importer: { process: processImportRequest, siteCache }      // File → Import citations…
});
```

- **Math** (`math`): `$…$` and `$$…$$` drawn as MathML (no fonts or styles needed), `{#eq:name}` labels, `{ref …}`
  references, the Equation dialog. `refNames` changes the words ("Eq. 3").
- **Tidy view** (`tidy`): the text pane becomes CodeMirror in a shadow root, with citations, math, and references as
  chips and figures and tables as cards. The text is unchanged.
- **Formatted citations** (`citations`): the preview compiles citations and endnotes as the published page will. Load
  `vendor/citation-inator/citation-inspector.mjs` and its CSS on the page too and hovering a citation opens cite.inator's
  panel; `inspectorAttributes` sets its attributes.
- **Import citations** (`importer`): finds typed author–date citations and a reference list, and converts them to
  markers after the writer reviews each. `handTyped` (`'require'`, `'block'`, `'warn'`, `'off'`) says how firmly Save
  waits for typed citations; `siteWorks` (`'offer'`, `'prefer'`, `'require'`) how strongly to reuse the site's works.
  See [the editor in depth](editor.md#importing-citations).
- **Live figures** (`figures`): `{figure js:<name> | …}` drawn by renderers you register, from typed settings in the
  tag; Insert → Figure… with Image or Live figure, a form drawn from the renderer's settings, and stamped static SVGs
  for print, export, and your server (`editor.figureSVG(label)`, `renderStatic`). Only your registered code runs; the
  text never carries code.

  ```js
  import { wave } from './my-renderers.js';   // { label, params, render, toSVG?, fingerprint?, validate? }
  mountEditor(el, { text, render, figures: { renderers: { wave }, staticSVG: ({ label }) => savedSVGs[label] ?? null } });
  ```

  See [the editor in depth](editor.md#live-figures): the renderer's shape, a complete minimal example, the trust
  model, and keeping static drawings next to the text.
- **Pages layout and printing** need nothing: View → Layout → Pages shows the preview as printed pages, with the
  document's headers, footers, and page numbers, and File → Print… prints them. Choose which layout the editor starts
  with and offers; a paper app starts in Pages, a CMS in Web:

  ```js
  mountEditor(el, { text, render, pageView: { default: 'pages', offer: ['web', 'pages'] },
    file: { print: { page: { size: 'a4', margin: '20mm' } } } });   // the document's own page.size and margins win
  const html = await editor.printHTML();            // the same paper document, for a PDF of your own
  ```

  See [Pages layout](editor.md#pages-layout) and [Printing and PDF](editor.md#printing-and-pdf).
- **Tools, Edit, and the context menu** take your items, and any of the editor's own can be turned off:

  ```js
  mountEditor(el, { text, render,
    tools: { authorship: false, items: [{ id: 'readability', label: 'Readability…', run: editor => check(editor.text) }] },
    edit: { find: false },                          // ⌘F, ⌘G, and ⇧⌘G stay your page's
    contextMenu: { items: [{ id: 'define', label: 'Look up', when: ctx => ctx.kind === 'selection', run: (editor, ctx) => lookUp(ctx) }] }
  });
  ```
- **Boxes** need nothing; give the site's own looks as presets (`window.DRAFT_BOXES`, or per editor):

  ```js
  mountEditor(el, { text, render, boxes: { presets: { tip: { label: 'Tip', title: 'Tip', fill: 'mint', border: 'thin' } } } });
  ```

  A renderer of your own must keep `{box …}` lines at the top level and draw them as the data contract says, and add
  `.di-break-wrap, .di-clear { clear: both; }` to your CSS for `{break wrap}` and headings that stop wrapping.
- **Word import** (File → Import a file…) needs nothing: it runs in the browser (`DecompressionStream`).
- **Document settings** need nothing; a body-only host keeps them with the `document` option and the `'document'`
  event.

### Access conditions

Your app declares the conditions a page's `{access …}` passages may name, and their values, when it opens the editor;
documents never declare them (data contract, "Access conditions"). Pass the values you have now: groups that change
while your site runs are read at open time.

```js
mountEditor(el, { text, render, save,
  access: {
    conditions: [{ id: 'groups', label: 'Group', default: 'everyone',
      values: [{ id: 'everyone', label: 'Everyone' }, { id: 'members', label: 'Members' }, { id: 'studio', label: 'Studio' }] }],
    defaultCondition: 'groups',        // {access members} and {access members, studio} mean groups:…
    forms: ['block', 'bare'],          // what your reader accepts: Insert → Access… offers only these
    identity: () => ({ names: [], sites: [] }),
    findings: async copy => []         // your own checks of a copy: [{ message, start?, end? }], offsets in copy.text
  }
});
```

- **`forms`** says what your own reader accepts (`block`, `inline`, `case`, `qualified`, `bare`). The editor writes
  only those, and a passage in any other form (an imported page, say) keeps its bytes and is a located problem.
- **`defaultCondition`** is the only thing the bare form binds to. Without it, `{access members}` is a problem that
  asks for `{access groups:members}`. A bare value that is also a condition's id is reported, never guessed.
- **`documentValues: true`** (default false) lets a document add values to your conditions in its front matter,
  `access: { groups: [book-club] }`: values only, never a condition. The writer sees them in the preview control,
  marked as the document's, and a value typed before it is added (`{access groups:book-club}`) offers a one-click
  fix that writes the front matter. Document values only make copies; they never grant access on your server. A
  documents app (docs.inator) is expected to allow it; a site whose groups are its members (cms.inator) is not. Your
  own reader passes the same option to `renderArticle` (it reads the front matter of the text it is given), or calls
  `withDocumentValues(conditions, frontMatter)` from `access.js` first.
- **Enforcement is yours.** The preview control is a view for the writer. To keep words from readers, select them on your
  server or in your build, before they leave it: `renderArticle(text, { access: readerValues, conditions })`, or
  `resolveAccess` / `accessText` from `access.js` before your own Markdown renderer, with the reader's values already
  expanded (a set per condition). A passage with a problem is left out and listed; refuse to publish while any
  remains. `conceal` on a value tells draft what to leave out of what it holds (front-matter fields, comments,
  `{author}`, version notes); file names, PDF metadata, and anything your app adds are yours to conceal.
- **Shared cases:** run `test/fixtures/access-cases.json` against your reader ([access-cases.md](access-cases.md)), so
  your reader and draft's never drift.
- **Copy records** (a hook, not built): an `onCopy(manifest)` callback with the selected values, the renderer version,
  and a hash of the selected output is proposed in the data contract. Ask before relying on it.
- #134's unreleased `audiences`, `anonymity`, `access.groups`, `access.acceptEarlier`, and `insert.anonymous` are gone.

### Names and topics to keep private

Some names must not be in a page at all, for any reader: a person who asked not to be named, say. Give the editor the
list, and Tools → Check anonymity… finds them and offers other words, which replace them for everyone. It needs no
access conditions.

```js
mountEditor(el, { text, render, save,
  sensitive: () => [
    { name: 'Jun Park', also: ['Juno'], use: 'Tomas', note: 'Asked not to be named' },
    { topic: 'The clinic', words: ['clinic', 'diagnos*'], use: 'the studio' }
  ]
});
```

- **The list reaches the browser of whoever opens the editor**, where they can read it. Send only what that writer may
  know, and don't put it in a public file. draft.inator writes it nowhere: not in the page, comments, versions, or the
  console.
- A function is read each time the check runs, so it can follow your data, but it must answer at once: fetch the list
  before you mount the editor.
- **It's a help to the writer, not a lock.** Nothing stops a save with a name left in. If that matters, check on your
  server too, with `sensitiveFindings(text, readSensitive(list), { frontMatter })` from `src/editor/sensitive.js`.
- Older versions, and the page's history in Git, still hold the old words after a fix.

The rules are in [the data contract](data-contract.md#names-and-topics-to-keep-private-070).

### A paper app's seams: images, byline, and history (0.7.0)

Since 0.7.0 ([the data contract](data-contract.md#host-images-070)). For a host that owns
its files and revisions, as docs.inator does:

```js
const editor = mountEditor(el, {
  file: { save: false },
  images: {
    items: retained.map(r => ({ label: r.label, path: r.id, url: r.url })),
    import: async file => { const r = await store.importImage(file); return { label: r.label, path: r.id, url: r.url }; },
    resolve: id => store.renditionURL(id)            // asset:abc → its address, or null (missing: fail closed)
  },
  context: { author: () => project.byline() },      // {author} only when the front matter names no one
  versions: { store: history, readOnly: true }      // the panels read your revisions; draft writes none
});

async function save() {
  editor.flush();
  const problems = editor.imageProblems();          // pending, failed, local, or missing images
  if (problems.length) return refuse(problems.map(p => p.message));
  await store.save(editor.text, { expectedRevision });
}
```

- An upload waits for `import`: the Figure dialog shows it importing, writes the host's path when it answers, and on a
  rejection stays open with the reason and writes nothing.
- A figure whose source the host retains (`asset:abc`) is drawn only from `resolve`'s address; a saved rendition is
  never recomputed. One `resolve` doesn't know shows "not available from the app" and blocks the editor's own Save.
- If your app already shows the title, `head: 'menus'` puts Save at the right of the menus and takes away the strip over
  them, and `detailsTitle: false` keeps the title off the closed Details line. Don't use `file: { save: false }` for
  this: it also takes away File → Save and its key.
- A renderer that draws a result you kept says so with `saved: true` and a `label` people will know it by.
- File → Export ▸ HTML is the Web article and carries no running headers or footers, by design; Pages and Print carry
  them. For a file with them, use `editor.printHTML()`.

## 9. Content Security Policy

draft.inator has no inline scripts, inline styles, inline event handlers, `eval`, or workers, and makes no network
requests of its own. The strictest policy it works under:

```
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'
```

- `script-src 'self'`: its modules, including the ones loaded on first use (`import()` of same-origin files).
- `style-src 'self'`: `editor.css`, and `tidy.css`, which Tidy view links inside its shadow root. CodeMirror adds
  constructed stylesheets, which `style-src` allows. The editor positions popups through `element.style`, which a
  policy without `'unsafe-inline'` allows.
- Comment avatars (`people`, `actor`) are `<img>`s with your addresses: add their origin to `img-src`.
- `img-src blob: data:`: uploads not yet saved are shown from `blob:` addresses, and Word images and exported pictures
  use `data:`. Without the Figure block (`blocks: ['citation']`), `img-src 'self' data:` is enough.
- A figure source that isn't an image address, such as your own `{figure js:chart | …}`, is never put in an `<img>`
  (the policy would report it): with the Figure block on, its form shows a placeholder and the preview a note. Only
  paths and `http(s):`, `data:`, and `blob:` addresses load as images.
- `style-src 'unsafe-inline'` and `font-src` are not needed (the editor loads no fonts), but don't hurt.
- `connect-src` (or `default-src`) `'self'`: Export ▸ HTML fetches same-site images to put them in the file. Add your
  own API hosts as usual.
- Downloads (Export) use a `Blob` and a temporary link: nothing extra.
- Trusted Types (`require-trusted-types-for 'script'`) is not supported: the preview sets `innerHTML`.
- Live figures: a renderer's SVG is put in the preview as it is, so under `style-src 'self'` it draws with
  presentation attributes (`fill`, `stroke`), not `style` attributes or `<style>` elements.

## 10. Theming

Everything is scoped to `.di-editor` and colored by custom properties. Set them on the editor's element:

```css
#editor.di-editor {
  --di-accent: #23395b; --di-accent-ink: #fff;   /* frame, badge, primary buttons */
  --di-bg: #f6f6f4; --di-surface: #fff; --di-ink: #1d1d1b; --di-muted: #5d5d58; --di-line: #d6d6d0;
  --di-focus: #1f5fbf; --di-mark: #fff1b8; --di-error: #b3261e;
  --di-warn-bg: #fff4d6; --di-warn-ink: #6b3d00; --di-warn-line: #c27a00;
  --di-sans: system-ui, sans-serif; --di-serif: Georgia, serif; --di-mono: ui-monospace, monospace;
  --di-radius: 8px;
}
.di-article { --di-eq-indent: 2.5em; --di-eq-align: left; }   /* displayed equations: indent, or center */
```

The full list is in [the API reference](api.md#css-custom-properties). The preview's text styles use `:where()`, so
your `previewClass` styles win over them without `!important`.

**Dark mode.** The editor follows the reader's `prefers-color-scheme`. To follow your app's own theme instead, set
`data-di-theme="light"` or `"dark"` on the editor's element (and change it when your theme changes). To use your own
dark colors, set the variables under the same conditions:

```css
@media (prefers-color-scheme: dark) { #editor.di-editor:not([data-di-theme="light"]) { --di-accent: #9cb8e6; } }
#editor.di-editor[data-di-theme="dark"] { --di-accent: #9cb8e6; }
```

## 11. Sizing in a host layout

The editor is a flex column that fills the element you give it; its panes scroll inside it. Its default height is
`min(80vh, 56rem)` with a `min-height` of 24rem, and it has a frame (border, radius, shadow). Give it the size you want
on the element:

- **A fixed share of the window:** `#editor.di-editor { height: 78vh; }`.
- **The rest of a flex column** (an app bar above): make the parent `display: flex; flex-direction: column` with a
  height, then `#editor.di-editor { flex: 1; min-height: 0; height: auto; }`. `min-height: 0` matters: without it a
  flex item won't shrink below its content and the page scrolls instead of the panes. Every ancestor up to the one
  with the height needs the same (`min-height: 0` on flex items, or `overflow: hidden`).
- **A grid cell:** `grid-template-rows: auto 1fr` on the parent, `min-height: 0; height: auto` on the editor.
- **A readable width:** `max-width: 90rem; margin-inline: auto`. When the editor itself is under 700 px wide (its own
  box, not the window: it is a size container, `container: di-editor / inline-size`), side by side becomes stacked
  and the button rows scroll sideways under 40rem.
- **Its width comes from outside.** Because it is a size container, the editor's width never comes from its
  content: give it a block parent, `flex: 1` in a row, or a grid cell. As a shrink-to-fit item (an `inline-block`, a
  flex item without `flex-grow` in a row, an absolutely positioned box with no width) it would collapse; give it a
  width there.
- **No frame:** `fullWindow: true` removes the border, radius, and shadow and sets `height: 100%`; give the parent a
  height.
- **Hidden:** the `hidden` attribute on the editor (or an ancestor) hides it; printing then prints your page.
- **Plain** (View → Plain: just the text) is `position: fixed; inset: 0; z-index: 1000` while on, whatever box the
  editor sits in. Escape leaves it.

## 12. Keyboard shortcuts

⌘ on a Mac, Ctrl elsewhere; ⌥ is Option on a Mac, Alt elsewhere. The editor's keys work only while focus is in the
editor, except Save, Find, and the arrangement keys, which also work with nothing focused when the page has one editor.

| Keys | Does | Where it listens | To turn it off |
|---|---|---|---|
| ⌘S | Save | The document: a press inside the editor or its dialogs, or with nothing focused when the page has one editor | `file: { save: false }` (or don't pass `save` or `versions`) |
| ⌘Enter | Done (save, then your `close`) | The window, in the capture phase (ahead of the text pane): inside the editor, or with nothing focused when the page has one editor; not while one of its dialogs is open | Absent unless you pass `file.close` |
| ⌘F, ⌘G, ⇧⌘G | Find…; next and previous match | The window, in the capture phase (before your page and the browser): inside the editor, or with nothing focused when the page has one editor; not while one of its modal dialogs is open | `edit: { find: false }` or `edit: false` |
| ⌘\, ⌥⌘1 to ⌥⌘4 | Write only and back; Side by side, Stacked, Write only, Preview only | The document, as ⌘S; AltGr is left alone; only arrangements `layouts` offers | `layoutKeys: false` |
| ⌘+ (⌘=), ⌘−, ⌘0 | Zoom the pane with focus (or under the pointer) in, out, back to 100%: the editor's type, never the page | The window, in the capture phase, only for a press inside the editor (not while a modal dialog is open); everywhere else, and with nothing focused, they stay the browser's page zoom | `zoomKeys: false` |
| ⇧⌘F | Focus mode on or off (Escape also leaves) | The window, in the capture phase: inside the editor, not while a modal dialog is open | Not configurable (View → Focus mode is the same) |
| ⌘B, ⌘I, ⌘K | Bold, italic, link | The text pane | Not configurable |
| ⌘E | Edit the block at the cursor | The text pane | Not configurable |
| ⌘M | Equation… | The text pane, with `math` | Leave out `math`, or `insert: { equation: false }` (⌘E still edits math already there) |
| ⌘⌥M | Comment… on the selection | The editor, outside its dialogs; AltGr is left alone | `comments: false` |
| ⌘P | Print… (the article on paper, from a frame of its own) | The document: a press inside the editor or its dialogs, or with nothing focused when it is the page's only editor; elsewhere the browser's own (the editor's print stylesheet then prints the preview alone) | `file: { print: false }` (also removes the print stylesheet) |
| ⌘Z, ⇧⌘Z | Undo, Redo | The text pane (and the merge view) | Native |
| Shift+F10, the menu key | The context menu at the caret (a right-click opens it at the pointer; Alt or Option with a right-click gives the browser's) | The text pane | `contextMenu: false` |
| Alt+Shift+Arrow | Move the chip after the caret | Tidy view | Not configurable |
| Escape | Leave Plain, then focus mode; close a menu, dialog, panel, or the Find window. With `file.close` and `context: 'dialog'`, when none of those is open: close the editor, asking first if anything is unsaved | The document while Plain or focus mode is on; otherwise the editor | Not configurable; the close only with `context: 'dialog'` |
| ⌘N, ⌘O | Not taken | | |
| Arrows, Home, End, Enter, Space | The menu bar and menus (a real ARIA menu bar) | The menu bar | |
| Arrows (Shift for bigger steps), Enter | Move a dialog by its title bar; resize it by its corner grip (Enter puts back its size) | A dialog's title bar or grip | |
| N, P (J, K), 1–4, E | Next and previous conflict, choose, edit | The merge view, outside its text boxes | |
| Tab, Enter, Alt+R, Alt+C | Move through cells; row and column menus | The table dialog | |

Your own page's shortcuts keep working whenever focus is outside the editor; inside it, ⌘B, ⌘I, ⌘K, ⌘E, ⌘M, ⌘⌥M,
⌘S, ⌘P, ⌘F, ⌘G, ⌘\, ⌥⌘1 to ⌥⌘4, ⇧⌘F, and the zoom keys are taken (`preventDefault`), and ⌘Enter with `file.close`.

**Why the zoom keys are ⌘+, ⌘−, and ⌘0, and only inside the editor.** Inside the editor a writer who presses ⌘+ wants
bigger text where they are writing, not a bigger menu bar, so the editor takes the keys there and zooms that pane with
CSS custom properties (`--di-text-zoom`, `--di-preview-zoom`); the browser's page zoom is untouched, and the same keys
anywhere else on your page (or with nothing focused) still zoom the page. ⌥⌘+ was considered and rejected: ⌥⌘= and
⌥⌘− are macOS's own Zoom (Accessibility) keys, and on Windows and Linux Ctrl+Alt is AltGr on many keyboards, where
AltGr+0 types `}`, which the tags need. Pinch zoom and the browser's menu are never affected. A host whose writers
rely on the page zoom inside the editor (low vision, with the browser at 200%) can pass `zoomKeys: false`.

## 13. Common collisions

**Global CSS leaking in.** The editor styles its own controls with `.di-editor button`, `.di-editor input`, and so
on, which beat a host's `button {…}` but lose to anything more specific (`#app button`, `.layout button`,
`main *`). The editor's dialogs go further: their text fields, selects, labels, and headings set their own font,
size, margins, padding, borders, and widths with selectors that also beat a host's `.panel textarea` or `h2`. Scope
app-wide rules to your own containers, or reset inside the editor. Watch especially for global
`box-sizing`, `line-height`, `textarea { … }`, `dialog { … }`, `[hidden] { display: … }` (the editor relies on
`hidden` hiding things), and `*:focus { outline: none }`, which would remove the editor's focus rings.

**CSS leaking out.** `editor.css` touches only `.di-*` classes, with two deliberate exceptions inside `@media print`:
while an editor is shown and Print is on, everything on the page outside the path from `<html>` to the preview is
hidden in print (`.di-print-path`). Set `file: { print: false }` if your page prints its own way. File → Print… itself
prints from a hidden `<iframe class="di-print-frame">` the editor adds inside its own element and removes after
printing; its stylesheet is adopted in that frame only, so nothing of it reaches your page. The class
`di-article` is also what the editor's figure, table, and equation layout hangs on; give it to your own pages only if
you want that layout.

**Z-index.** Dialogs (block forms, Document settings, Equation, Table, import review) are `<dialog>` opened with
`showModal()`, so they sit in the browser's top layer, above everything, whatever your z-indexes. Menus are
`z-index: 30` and the table dialog's popups `40`, inside the editor's stacking context. Plain mode is `position: fixed`
at `z-index: 1000` (its Exit button 1001): a host header with a higher z-index stays above it. An ancestor with
`transform`, `filter`, or `contain` makes `position: fixed` relative to that ancestor, so Plain then fills only it.

**Fonts.** The editor uses system fonts (`--di-sans`, `--di-serif`, `--di-mono`) and loads none. Set the variables to
your app's font families; the preview takes your `previewClass` fonts. Its base size is `15px`, fixed, so a host's
root font size doesn't scale the chrome.

**Focus.** `editor.focus()` puts the caret in the text. Dialogs return focus to where they were opened from. The text
pane draws its focus ring only when the keyboard brought focus there. A click in the editor's head leaves the focus in
the text. The editor's edge is a plain line (`--di-line`), not the accent. Opening the editor from a button of yours: call
`editor.focus()` after `ready`; closing it: move focus back to your button yourself (the editor doesn't know about it).

**Host shortcuts.** If your app uses ⌘S for its own save, pass `file: { save: false }`, or ⌘S inside the editor runs
the editor's Save and your listener sees a press that was already handled (`defaultPrevented`). The editor listens on
`document` for ⌘S, and for clicks and pointer presses (to close menus and know whether focus came from the keyboard).
Your listeners in the capture phase run first; call `stopPropagation()` there only if you mean to take the key from
the editor.

**Globals.** `forms.js` sets `window.DraftForms` and, when absent, `window.CMS`; the blocks set
`window.DRAFT_CITATION` and `window.DRAFT_FIGURE`. If your page already has a `window.CMS` (Decap or Sveltia loaded on
the same page), the blocks register with it instead and the editor finds no blocks: don't load a CMS on the same page.

**Storage.** With `storageKey`, the editor writes `localStorage` keys starting with `<storageKey>:` (the recovery
copy, uploads, layout, toolbar, tidy, grammarly). Whatever the options, `sessionStorage` keeps, for the session, each
dialog's place and size, the Find window's options, which disclosures are open, Document settings' last tab, and View →
Show resolved comments and Show comments in preview; and `localStorage` keeps cues a writer chose Keep mine for
(`draft-inator:cues-kept`; pass `cues: { kept }` to keep them yourself). With browser versions, an IndexedDB database
`draft-inator-versions` and a `BroadcastChannel` per key (other tabs hear new versions, and two tabs of one document
say so); with your own store, an IndexedDB outbox, `draft-inator-outbox`, for versions waiting to be sent
(`versions: { store, outbox: false }` keeps it in memory). Every page on the same origin
can read both: on a shared origin, choose keys accordingly.

**Mounting more than once.** The editor adds listeners to `document` and `window` (keys, clicks, `beforeprint`,
`visibilitychange`, `pagehide`, `online`), a `MutationObserver`, timers, and with browser versions a
`BroadcastChannel`. `await editor.destroy()` takes all of them away, closes its menus, dialogs, and panels, and empties
the element, so a single-page app can mount an editor per route and destroy it on leaving. Destroying keeps the text
safe as leaving the page does (pending typing reported, recovery copy written, a last automatic version asked for);
save first if you want a save. Reusing one editor (hide it with `hidden`, load each document with `editor.text = …`,
as `demo/site/` does) still works and is cheaper. Two editors on one page work, but ⌘S with nothing focused is then
left alone.

**Your own buttons.** Don't append into `.di-toolbar` or the menus: the markup changes between releases, and your
buttons wouldn't follow the menu bar's keys or View → Toolbar buttons. Pass them as toolbar items instead: each is a
command in the editor's command registry, so it is drawn like the editor's own (icon, tooltip, spoken name, arrow keys
in menus, grayed by `isEnabled`), offered in View → Customize toolbar… and the command palette, and run the same way:

```js
const editor = mountEditor(el, { text, render,
  toolbar: { items: [
    { id: 'contamination', label: 'Check contamination', icon: 'M12 3v10M12 17h.01', menu: 'Tools', row: 'insert',
      onClick: ed => runContaminationCheck(ed.text), isEnabled: ed => ed.text.trim() !== '' }
  ] }
});
const remove = editor.addToolbarItem({ id: 'send', label: 'Send to reviewer', menu: 'File', onClick: ed => send(ed.text) });
```

`menu: 'Tools'` puts the item at the end of Tools, after a line (a Tools menu is made, after Insert, where the editor
has none). A button goes in the `host` group of its row (in the insert row, before Edit), or at the end of one of the
editor's groups named by `group`; with `menu: 'Insert'` (or `'Format'`, for the format row) its menu item goes in the
same place in that menu. Full fields: [the API reference](api.md#toolbar-items).

**Spelling.** The text asks the browser to check spelling. A host whose texts are mostly markers, data, or another
language passes `spellcheck: false`, or calls `editor.setSpellcheck(false)` (it stays as set when Tidy view is turned
off and on). Don't set attributes on `.di-source` yourself: in Tidy view there is no such text box.

**Grammarly and similar extensions** are asked to stay out of the text pane (they read markers and LaTeX as mistakes);
View → Grammarly lets them in, and View → Proofread gives them the prose alone.

## 14. Checklist

- [ ] `forms.js`, then data, then blocks, then your module; `editor.css` in the head.
- [ ] `src/editor/` copied whole, at a path where its relative imports resolve.
- [ ] A `render` that escapes raw HTML and unsafe addresses.
- [ ] The element has a height (or `flex: 1; min-height: 0`).
- [ ] `save` returns a message, throws `code: 'conflict'` on a stale save, and `merge.fetch` returns the newer text.
- [ ] `file: { save: false }` if your app owns ⌘S; `file: { print: false }` if it owns printing (or `file: { print: { render } }` if your preview `render` draws nothing). For PDFs on a server, `printDocument` ([Printing and PDF](editor.md#printing-and-pdf)).
- [ ] One editor per page, reused across documents, or `await editor.destroy()` before mounting another.
- [ ] Your own buttons as `toolbar` items, not appended into `.di-toolbar`.
- [ ] The security policy above, with no `'unsafe-inline'` needed.
- [ ] If you render pages yourself: `stripComments` before rendering, and `.di-break-wrap, .di-clear { clear: both; }`
  in your CSS.
- [ ] `actor` and `people` passed if more than one person writes.
- [ ] Load the page with the console open: no errors, no 404s.

## 15. Upgrading from 0.6

**From 0.7.0 to 0.7.5,** almost everything is additive. Check these:

- **`importer.onRecords` is called before the text changes,** and the editor waits for its answer. If it throws or rejects,
  the article stays as it was, and the writer is told why. An `onRecords` that reads the editor's text now sees it as it
  was before the import.
- **New markup in the text.** If you render pages yourself, without `renderArticle`, know these: `orientation:`, `gap:`,
  `divider:` and its look, and `balance:` on `{break section …}`, and `{heading}` in headers and footers. The settings
  `page.orientation`, `page.width`, `page.height`, and `page.size: custom` are new, too.
- **File → Print across sheets…** shows by itself when the page is larger than everyday paper and draft does the printing.
  With a `print.render` of your own, or `pages: false`, it isn't there.
- **Saving a figure keeps its tag as typed,** apart from what the writer changed. Code that expected tidied spaces or
  quotes should read the tag with draft's parser.
- **Return presses a dialog's main button** from anywhere in it that doesn't use the key itself.
- **New, and off until you ask:** `figures.savedSVG` and `figures.keepSVG` ([saved
  drawings](data-contract.md#an-apps-saved-drawings-075)), and the [page setup panel](page-setup.md) for other apps.

**From 0.6,** read the rest as well.

Most of 0.7 is additive. Check these, the likeliest to matter first:

- **US spelling only, in pages and in code.** The British spellings 0.6 read are now values draft doesn't know: reported
  or kept as written, never changed for you. Search your pages and settings for them before you upgrade:

  | 0.6 | 0.7 | Where |
  |---|---|---|
  | `align:centre` | `align:center` | Figures and boxes |
  | `colour:` | `color:` | Boxes, and `colour` in `DRAFT_BOXES` presets |
  | `equations: labelled` | `equations: labeled` | `document: numbering:` |
  | `colour` | `color` | `people` and `actor` |

  Exports and CSS classes changed the same way (`COLORS`, `safeColor`, `LICENSES`, `figures.licenses`,
  `.di-box-color-*`, `.align-center`, and so on; the whole list is in [the changelog](../CHANGELOG.md)). A figure's
  `licence:` is unchanged.
- **New markup in the text.** If you render pages yourself, without `renderArticle`, know these before writers use them,
  or they show as text: `{align …}` … `{align end}`, `{space …}`, `{break line …}`, `++underline++`, and a figure's
  `width:` as a percentage. Text that already had words between double plus signs is now underlined.
- **`{access …}` passages** are on only when your app declares conditions (`access: { conditions }`). If it does, every
  copy you publish must go through `renderArticle` or `printDocument` with the reader's context. A page rendered any other
  way would show every reader every passage. See [Access conditions](#access-conditions).
- **The page.** Layout is now Web, Print (Pages before), and Annotated. Print shows no comments; File → Print with
  comments… does. `pageView: { annotated: false }` leaves Annotated out.
- **Where things are.** The preview has its own bar, the rows of buttons sit over the text, and there is a third row of
  buttons. Anything of yours that reached into `.di-toolbar` or `.di-head` should use `toolbar.items` instead.
- **New keys**, inside the editor: ⌘+, ⌘−, and ⌘0 (zoom; `zoomKeys: false` leaves them to the browser), ⇧⌘F (focus
  mode), and ⌘/ (command palette).
- **New, and off until you ask:** `file.close` (Done and Discard), `sensitive`, `images.import` and `images.resolve`,
  `context.author`, read-only history, `textLabel`, `head: 'menus'`, `detailsTitle: false`, and a renderer's `saved: true`.
- **`await editor.destroy()`** takes an editor off the page cleanly.

## 16. Upgrading from 0.5

Everything in 0.6 is additive, but a few pages can look different, and a host with its own renderer has new tags to
know. In order of how likely they are to matter:

- **Comments are never published, and a page may now carry them.** `{comment id:…}` … `{comment end | id:…}` around
  words, and one `{comment threads}` … `{comment end}` block at the end of the text. `renderArticle` strips them by
  default. A host that renders pages any other way must strip them first, and may check its output:

  ```js
  import { stripComments, assertNoComments } from '/vendor/draft-inator/src/editor/comments.js';
  const html = myRenderer(stripComments(text));
  assertNoComments(html, text);          // throws CommentLeakError if a tag, the threads, or a message would leak
  ```

  `comments: false` turns comments off in the editor (the tags then stay in the text box as text, still never
  published).
- **Headings stop wrapping.** A `#` or `##` heading after a floated figure or box now starts below it (the document
  setting `layout.clear_at`, default 2; 0 for never, 3 for what boxes did before). Add this to the site's CSS, for
  headings and for `{break wrap}`:

  ```css
  .di-break-wrap, .di-clear { clear: both; }
  ```
- **Pages are offered by default** (View → Layout: Web, Print, or Annotated). `pageView: { default, offer }` chooses which
  the editor starts with and offers; `{ offer: ['web'] }` leaves Layout out. Documents may now carry a `page` group of
  settings (paper size, margins, six header and footer slots, first pages, numbering) and `{header …}` …
  `{header end}` and `{footer …}` … `{footer end}` blocks, which `renderArticle` turns into
  `<template class="di-slot">` elements. A host with its own renderer should know them before writers use them, or
  their lines show as text.
- **Print precedence.** A document's own `page.size` and margins now beat the host's `file.print.page` (`auto` and
  empty margins still leave it to the option).
- **New keys.** ⌘\ and ⌥⌘1 to ⌥⌘4 (Ctrl+\, Ctrl+Alt+1 to 4) choose the arrangement; pass `layoutKeys: false` if your
  page uses them. ⌘F, ⌘G, and ⇧⌘G open Find inside the editor (`edit: { find: false }` leaves them to the browser), and
  ⌘⌥M is Comment… (`comments: false`).
- **Footnote ids.** Notes whose labels made the same id (`[^a.b]` and `[^a-b]`) now get `-2`, `-3`, … in order of
  first use; others keep theirs.
- **The Cite block replaces a stray second `cue:`** instead of writing two, and keeps a writer's own cue (one that
  differs from `DRAFT_WORKS[].note`) rather than refreshing it on save. `editor.updateWorks(works)` refreshes the
  generated ones while the page is open.
- **Boxes are a little roomier** (padding `1em 1.25em`, was `.85rem 1.1rem`; a floated box keeps 1.25rem from the text).
  A site that copied `BOX_CSS` or styles `.di-box` itself may want to update.
- **New menus.** Edit (Undo, Redo, Cut, Copy, Paste, Select all, Find…, Find in versions…) and Tools (Count…,
  Comments…, Compare versions…, Who wrote what, Check cues…), configured like File by the `edit` and `tools` options;
  and a right-click menu in the text (`contextMenu`). A host that adds its own tools passes `tools: { items }`.
- **Every dialog is movable and resizable**, by one hook on the editor's root that takes any open `<dialog>` inside the
  editor's element: keep dialogs of your own outside it unless you want that.
- **For multi-writer hosts:** pass `actor` (who is writing) and `people` (pictures for comment authors), and allow the
  pictures' origin in `img-src` ([Comments and people's pictures](#comments-and-peoples-pictures)).

The data contract's additions since 0.5.0 are labeled in [the data contract](data-contract.md), and every change is
in [the changelog](../CHANGELOG.md).

## 17. Upgrading from 0.4.0

For a host that vendored the 0.4.0 release (commit `63aef93`), mounted it with something like
`mountEditor(host, { text, layout: 'write', storageKey: null, blocks: ['citation'] })`, listened for `input` on
`.di-source`, and added an Equation dialog from a branch. Everything below was checked against `main` with a page set
up that way (two editors, write only, no preview, `img-src 'self' data:`).

**Files.** `editor.js` now imports many more siblings (some only on first use), so copy the whole `src/editor/` folder
rather than a list of files, and refresh `src/blocks/` and `forms.js` with it. Add `vendor/katex/` for math. The only
stylesheet is still `src/editor/editor.css`: the Equation dialog's and math's styles are in it now, and Tidy view
loads `tidy.css` itself. Drop a separately derived equation stylesheet and the branch's `equation.js`, `crossref.js`,
and `math.js`.

**Equations are built in.** Pass `math: { katex }` (the vendored `katex.mjs` default export) and the editor adds
Insert → Equation… (⌘M), an Equation button, Insert → Cross-reference…, and Edit (⌘E) on math. It writes the same
`$…$`, `$$…$$ {#eq:name}`, and `{ref eq:name}` source as the branch's dialog. Remove your own Equation button and
its bridge (`openEquation` is now internal, and its bridge changed).

**Mount options.** Your 0.4.0 options still work. What's new by default, and how to keep the 0.4.0 behavior:

| New since 0.4.0 | Default | For a host with its own storage, preview, and exports |
|---|---|---|
| A menu bar (File, Edit, View, Format, Insert, Tools) above the buttons | On | Stays; a menu whose items are all turned off disappears |
| File → Import a file… (Word, Markdown, text; read in the browser) | On | `file: { importFile: false }` if you don't want it |
| File → Document settings… | On | `file: { settings: false }` |
| File → Export ▸ Markdown, HTML, PDF | On | `file: { export: [] }` |
| File → Print… and the editor's print stylesheet | On | **`file: { print: false }`** if your page prints its own way. Otherwise File → Print… and ⌘P in the editor print the article on paper, and the browser's own Print prints the editor's preview alone and hides the rest of your page. With `render: () => ''` both would be blank: pass **`file: { print: { render } }`**, a Markdown renderer for print ([Printing and PDF](editor.md#printing-and-pdf)) |
| Save and ⌘S | Only with `save` or `versions` | Without either, ⌘S stays yours. With versions on, add `file: { save: false }` to keep ⌘S |
| Versions (IndexedDB) | Off | Leave `versions` out |
| Recovery copy, View choices (`localStorage`) | Off | Keep `storageKey: null`. With both off, the editor writes no browser storage at all |
| Tidy view | Off | Leave `tidy` out to keep the plain `.di-source` text box |
| Insert → Table, Footnote, Horizontal rule, Break, Box… (and their buttons) | On | `insert: { table: false, footnote: false, rule: false, break: false, box: false }` if your renderer doesn't draw them. They write `{table …}` tables, `[^n]` with its definition appended at the very end of the text (after any `{cite endnote}`), `---`, `{break page}` (`{break column}`, `{break section}`, `{break wrap}`), and `{box …}` … `{box end}` |
| Align (the format row's Align button, Format → Align ▸, and the context menu's: Left, Center, Right, No alignment) | On | `insert: { align: false }` if your renderer doesn't draw `{align center}` … `{align end}` ([the data contract](data-contract.md#aligned-text-070)) |
| Insert → Equation…, Cross-reference… | With `math` | `insert: { equation: false }`, `insert: { reference: false }` |
| View → Arrangement (Side by side, Stacked, Write only, Preview only) | All four | `layouts: ['write']`: Arrangement disappears, and `setLayout` keeps to it. With `render: () => ''`, the others show an empty preview |
| View → Proofread, Plain, Show toolbar, Customize toolbar… | On | Not configurable yet; a writer's own toolbar layout is kept where `toolbarStore` says (default: this browser) |
| The view row (View's commands as buttons: Arrangement, Pages, Zoom, Focus mode, Tidy, the comment settings, Plain, Proofread, Command palette, Customize toolbar), the first row, as View is the first of these menus; those that act on the preview alone (Pages, comments in the preview, and a Zoom of its own) are in the preview's bar | On, each button where its command is offered | `toolbarRows: { view: false }` leaves it out; a writer trims it, or moves it, in Customize toolbar |
| The superscript, subscript, and strikethrough buttons | On | Not configurable yet (Format menu and buttons) |

**Events instead of `.di-source`.** Prefer `editor.on('change', ({ text, source }) => …)`: it reports every change,
including ones that fire no `input` event (a block form, Import, Undo in a message, `editor.text = …`), says what
caused it, and works the same in Tidy view, where there is no `.di-source` text box. Typing is reported after a
300 ms pause (`changeDelay` changes it); call `editor.flush()` before reading `editor.text` to save. For things that
must follow every keystroke or the caret (a Save button that lights up at once, aligning your own preview), listen for
`'input'` (every keystroke, no pause) and `'selection'` (`{ start, end, line }`). Both work in Tidy view too, so
replace your `.di-source` listeners with them: `.di-source` is the editor's internal DOM, not API, and isn't there
in Tidy view.

```js
import { mountEditor } from '/vendor/draft-inator/src/editor/editor.js';
import katex from '/vendor/draft-inator/vendor/katex/katex.mjs';

const editor = mountEditor(host, {
  text, layout: 'write', storageKey: null, blocks: ['citation'], fullWindow: true,
  render: () => '',                       // your own preview elsewhere
  math: { katex },                        // the built-in Equation dialog
  file: { importFile: false, settings: false, export: [], print: false }   // your exports, print, and ⌘S
});
await editor.ready;
editor.on('change', ({ text }) => markChanged(text));
// your Save: editor.flush(); then store editor.text; your versions stay yours
```

**Versions and saving.** If you keep your own history, nothing changes: leave `versions` out. To show the editor's
Versions panel over your history instead, pass your store (`versions: { list, read, add, … }`, §6) and
`file: { save: false }`, and call `editor.saveVersion()` after your own Save. Throw `code: 'conflict'` from a save
to get the merge view (§7).

**Spelling.** The text box still asks the browser to check spelling by default. Replace any code that set
`spellcheck` or `autocorrect` on `.di-source` with the `spellcheck: false` option or `editor.setSpellcheck(false)`,
which also cover Tidy view (where `.di-source` is not a text box).

**Citations.** cite.inator 0.6 renamed `note:` to `cue:`; texts already written with `cue:` need nothing. Run
`npx draft-inator cues --write` (or `migrate --write`) once over older texts; the Cite block also moves an old
`note:` whenever it saves.

**The Cite block writes `cue:` itself.** Every citation it inserts or saves gets a `cue:` from the work's
`DRAFT_WORKS[].note`. A 0.4.0 host that added its own cue (wrapping `toBlock` to put `cue:` in an item's `extra`)
should stop: set `note` in `DRAFT_WORKS` to the cue you want instead. The block replaces a `cue:` it finds among the
other options rather than writing a second one (two `cue:` make a marker malformed), and a marker that already has
two opens saying so, keeps the first, and can be saved to repair it.

**Form fields with `rows` are textareas.** `DraftForms.drawForm` now draws a `string` field with `rows` as a
`<textarea>` (the Figure block's `alt` and `caption`). If you draw block forms yourself and query them, look for
`input, textarea`, not `input` alone.

**Computed figures.** Keep `blocks: ['citation']` while your texts hold `{figure js:…}` tags of your own: with the
Figure block off, those lines stay text the editor never rewrites. They are still numbered, and Insert →
Cross-reference… still offers them ("Figure 1"). With the Figure block on and no renderer registered, their form shows
a placeholder rather than loading the source as an image. To draw them, register renderers with `figures: { renderers }`
([Live figures](editor.md#live-figures)).

**Other renames.** "Open a file…" is File → Import a file… (`openFiles: false` still works); Reset is File → Start
again from the sample. The full list is in [the changelog](../CHANGELOG.md).

**Your own buttons.** Appending buttons into the editor's toolbar (`.di-toolbar`) is not supported: there are now two
toolbar rows, and their markup may change. Pass them as toolbar items (§13, "Your own buttons"): a host that
appended a button with `document.querySelector('.di-toolbar').append(button)` passes
`toolbar: { items: [{ id, label, icon, row: 'insert', menu: 'Tools', onClick }] }` instead, or calls
`editor.addToolbarItem(…)` after mounting, and drops its own button and CSS. An insert action of your own (a
"Figure…" for computed charts) goes in the Insert menu and the insert row: `row: 'insert', menu: 'Insert'`. `file.more`
still adds File items.

**Mounting per route.** Where 0.4.0 left listeners behind, call `await editor.destroy()` before mounting again in the
same page (§13, "Mounting more than once").

**Sizing.** Side by side now stacks by the editor's own width (under 700 px), not the window's. If the editor sits in
a shrink-to-fit box, give it a width (§11).

**Find and dialogs.** The Find window (⌘F, ⌘G) floats over the editor and can be dragged anywhere in the window, so in a
write-only layout inside your page it can sit over your own content. Every dialog the editor opens is movable and
resizable by a hook on the editor's root, which takes any open `<dialog>` inside the editor's element: keep dialogs of
your own outside it.

## Who adapts to whom

Randal's rule for draft.inator and the apps that embed it:

- **Hosts adapt to draft.inator's standards**: directive spellings (`{cite …}`, `{figure …}`, `{ref …}`, `{break …}`),
  syntax, option names, and event names. A host that spells something differently changes its own spelling to match,
  rather than asking draft.inator to accept a second one.
- **draft.inator fixes itself where its standard is bad in a way that would hurt other apps too**: dialogs that look
  wrong inside a host, CSS that leaks in or out, shortcuts that collide, a missing hook every host would need. Those
  are draft.inator bugs: file them, and the fix is made general.
- **What only one host needs stays in that host**, built on the documented API.

## Asking for changes

File a GitHub issue in [evilgeniusofevil/draft.inator](https://github.com/evilgeniusofevil/draft.inator/issues) with the label
`host:<your app>` (for example `host:contamination`): what you tried, a reproducible example (synthetic text only),
what you expected, and acceptance criteria. See [AGENTS.md](../AGENTS.md).
