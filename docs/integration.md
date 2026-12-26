# Embed the editor in a web app

This guide puts draft.inator's article editor into another web app: a CMS, a writing desk, a lab notebook, anything
that has a text to edit and somewhere to keep it. It is written so a developer (or an AI agent working in the host's
repository) can follow it without reading draft.inator's source. The complete reference for every export, option,
and event is [the API reference](api.md); the longer explanations of each feature are in [the editor in depth](editor.md).

It works offline: nothing in it calls the network, and with `storageKey` and `versions` left out it writes no
browser storage. A working copy of everything below is in [`examples/embed/`](../examples/embed/): run `npm run demo` in this
repository and open `http://localhost:4321/examples/embed/`.

**What the editor is.** One text, in Markdown with draft.inator's blocks (citations, figures, equations, tables,
breaks), with a live preview, menus (File, Edit, View, Format, Insert, Tools), versions, merging, Word import, Export, and Print.
**What it isn't.** It doesn't load or save anything on its own, has no list of documents, no sign-in, and no idea who
may read what. The host does those, through the options and events below.

Contents: [1 Files to serve](#1-files-to-serve) · [2 Load them](#2-load-them) · [3 Mount it](#3-mount-it) ·
[4 Saving](#4-saving) · [5 Events](#5-events) · [6 Versions](#6-versions) · [7 Merging](#7-merging) ·
[8 Optional features](#8-optional-features) · [9 Security policy](#9-content-security-policy) ·
[10 Theming](#10-theming) · [11 Sizing](#11-sizing-in-a-host-layout) · [12 Keys](#12-keyboard-shortcuts) ·
[13 Common collisions](#13-common-collisions) · [14 Checklist](#14-checklist) · [15 Upgrading from 0.4.0](#15-upgrading-from-040) ·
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
| `vendor/katex/` | For maths | LaTeX drawn as MathML; equations, numbering, and cross-references |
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
window.DRAFT_DOCUMENT = {};               // the site's document settings (numbering and words), optional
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

**Your renderer must escape.** The preview shows whatever HTML your `render` returns. marked doesn't sanitise: it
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
| `previewClass` | Your article class on the preview, so it looks like your pages; your styles win | None |
| `fullWindow` | Fill the window (or the element's box) with no frame, instead of a framed box | `false` |
| `layout` | First arrangement: `'split'`, `'stacked'`, `'write'`, or `'preview'`. A choice remembered under `storageKey` wins | `'split'` |
| `layouts` | The arrangements View → Arrangement offers, such as `['write']` for a host with its own preview; with one, Arrangement is left out | All four |
| `layoutKeys` | `false` turns off the arrangement keys (⌘\ and ⌥⌘1 to ⌥⌘4), for a host that uses them | On |
| `insert` | Insert items to turn off: `{ equation, figure, table, footnote, citation, reference, rule, break, box }`, each `false` to remove its menu item, button, and key; `false` for all | All on |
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
| `math` | `{ katex, macros?, refNames? }`: maths, numbering, and cross-references (§8) | No maths |
| `tidy` | `{ codemirror }`: Tidy view, markers as chips (§8) | Plain text box |
| `citations` | `{ compileHTML, cache, citationStyle?, inspectorAttributes? }`: formatted citations in the preview (§8) | Each work's note |
| `importer` | `{ process, describe?, siteCache?, onRecords?, recordId?, handTyped?, siteWorks? }`: Import citations (§8) | Off |
| `showImport` | Show Import citations greyed out when there's no importer | `false` |
| `document` | The article's own document settings, for a body-only host that keeps them | `{}` |
| `documentDefaults` | Site document settings, over `window.DRAFT_DOCUMENT` | None |
| `documentDialog` | `{ applyLabel }`: the words on Document settings' button | "Save" with Details, "Apply" body-only |
| `actor` | `{ id, name, kind? }` (or a function returning it): who is writing, for versions and comments; may carry `avatar`, `initials`, `colour` | Asks for a name when commenting |
| `people` | `{ [idOrName]: { name?, avatar?, initials?, colour?, kind? } }` or `(actor) => person`: pictures beside comment authors ([below](#comments-and-peoples-pictures)) | Initials on a colour from the name |
| `comments`, `mode` | `false` turns comments off; `mode: 'comment'` opens the editor comment-only | Comments on |
| `collection`, `fields`, `entries`, `slug` | The Details panel: front matter edited as a form (see [the editor in depth](editor.md#front-matter)) | Off |

### What `mountEditor` returns

| Member | |
|---|---|
| `ready` | Promise: the text has loaded |
| `text` | Get or set the whole text (setting it is one `'change'` with `source: 'api'`) |
| `focus()` | Put focus in the text |
| `setLayout(id)` | `'split'`, `'stacked'`, `'write'`, or `'preview'` |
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

There is no `destroy()` yet: see [Common collisions](#13-common-collisions), "Mounting more than once".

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

### The File menu

The `file` option decides what File holds. An item turned off is absent, not greyed. Each key is `true` (the editor's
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
| `importCitations` | Import citations… | On with `importer`; greyed with `showImport` |
| `save` | Save | On with `save` or versions |
| `saveVersion` | Save a named version… | On with versions |
| `versions` | Versions… | On with versions; your function replaces it (your own history page) |
| `settings` | Document settings… | On |
| `export` | Export ▸ Markdown, HTML, PDF | `['markdown', 'html', 'pdf']` |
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
`import`, `details`, `document`, `restore`, `reset`, `merge`. The full tables (and what `detail` holds for each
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
    'Ada Quinn': { initials: 'AQ', colour: '#7c3aed' },                  // no picture: initials on a colour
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
- With no picture, the initials (or the ones worked out from the name) sit on `colour` (any CSS colour, set through
  the CSSOM, so no `'unsafe-inline'`), or on one of eight colours derived from the name.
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

- **Maths** (`math`): `$…$` and `$$…$$` drawn as MathML (no fonts or styles needed), `{#eq:name}` labels, `{ref …}`
  references, the Equation dialog. `refNames` changes the words ("Eq. 3").
- **Tidy view** (`tidy`): the text pane becomes CodeMirror in a shadow root, with citations, maths, and references as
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
- **Word import** (File → Import a file…) needs nothing: it runs in the browser (`DecompressionStream`).
- **Document settings** need nothing; a body-only host keeps them with the `document` option and the `'document'`
  event.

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

Everything is scoped to `.di-editor` and coloured by custom properties. Set them on the editor's element:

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
dark colours, set the variables under the same conditions:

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
- **A readable width:** `max-width: 90rem; margin-inline: auto`. Below 760 px wide (the window, not the box) side by
  side becomes stacked.
- **No frame:** `fullWindow: true` removes the border, radius, and shadow and sets `height: 100%`; give the parent a
  height.
- **Hidden:** the `hidden` attribute on the editor (or an ancestor) hides it; printing then prints your page.
- **Plain** (View → Plain: just the text) is `position: fixed; inset: 0; z-index: 1000` while on, whatever box the
  editor sits in. Escape leaves it.

## 12. Keyboard shortcuts

⌘ on a Mac, Ctrl elsewhere. The editor's keys work only while focus is in the editor, with one exception, Save.

| Keys | Does | Where it listens | To turn it off |
|---|---|---|---|
| ⌘S | Save | The document: a press inside the editor or its dialogs, or with nothing focused when the page has one editor | `file: { save: false }` (or don't pass `save` or `versions`) |
| ⌘B, ⌘I, ⌘K | Bold, italic, link | The text pane | Not configurable |
| ⌘E | Edit the block at the cursor | The text pane | Not configurable |
| ⌘M | Equation… | The text pane, with `math` | Leave out `math`, or `insert: { equation: false }` (⌘E still edits maths already there) |
| ⌘Z, ⇧⌘Z | Undo, Redo | The text pane (and the merge view) | Native |
| Escape | Leave Plain; close a menu, dialog, or panel | The document while Plain is on; otherwise the editor | Not configurable |
| ⌘P | Print… (the article on paper, from a frame of its own) | The document: a press inside the editor or its dialogs; elsewhere the browser's own (the editor's print stylesheet then prints the preview alone) | `file: { print: false }` (also removes the print stylesheet) |
| ⌘N, ⌘O | Not taken | | |
| Arrows, Home, End, Enter, Space | The menu bar and menus (a real ARIA menu bar) | The menu bar | |
| N, P (J, K), 1–4, E | Next and previous conflict, choose, edit | The merge view, outside its text boxes | |
| Tab, Enter, Alt+R, Alt+C | Move through cells; row and column menus | The table dialog | |

There is no ⌘F (Find) or Edit menu on main yet. Pull request #106 (not merged) adds them, with ⌘F, ⌘G, and ⇧⌘G
working from anywhere in the editor: plan for those keys being taken inside the editor once it lands. Your own page's shortcuts keep working whenever focus is outside the
editor; inside it, ⌘B, ⌘I, ⌘K, ⌘E, ⌘M, and ⌘S are taken (`preventDefault`).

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
pane draws its focus ring only when the keyboard brought focus there. Opening the editor from a button of yours: call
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
copy, uploads, layout, toolbar, tidy, grammarly). With browser versions, an IndexedDB database
`draft-inator-versions` and a `BroadcastChannel` per key (other tabs hear new versions). Every page on the same origin
can read both: on a shared origin, choose keys accordingly.

**Mounting more than once.** There is no `destroy()` yet. The editor adds listeners to `document` and `window` (keys,
clicks, `beforeprint`, `visibilitychange`, `pagehide`, `online`) and a `MutationObserver` that it never removes. In a
single-page app, mount one editor and reuse it: hide it with `hidden` and load each document with
`editor.text = …` (as `demo/site/` does), rather than mounting a new one per route. Two editors on one page work, but
⌘S with nothing focused is then left alone.

**Grammarly and similar extensions** are asked to stay out of the text pane (they read markers and LaTeX as mistakes);
View → Grammarly lets them in, and View → Proofread gives them the prose alone.

## 14. Checklist

- [ ] `forms.js`, then data, then blocks, then your module; `editor.css` in the head.
- [ ] `src/editor/` copied whole, at a path where its relative imports resolve.
- [ ] A `render` that escapes raw HTML and unsafe addresses.
- [ ] The element has a height (or `flex: 1; min-height: 0`).
- [ ] `save` returns a message, throws `code: 'conflict'` on a stale save, and `merge.fetch` returns the newer text.
- [ ] `file: { save: false }` if your app owns ⌘S; `file: { print: false }` if it owns printing (or `file: { print: { render } }` if your preview `render` draws nothing). For PDFs on a server, `printDocument` ([Printing and PDF](editor.md#printing-and-pdf)).
- [ ] One editor per page, reused across documents.
- [ ] The security policy above, with no `'unsafe-inline'` needed.
- [ ] Load the page with the console open: no errors, no 404s.

## 15. Upgrading from 0.4.0

For a host that vendored the 0.4.0 release (commit `63aef93`), mounted it with something like
`mountEditor(host, { text, layout: 'write', storageKey: null, blocks: ['citation'] })`, listened for `input` on
`.di-source`, and added an Equation dialog from a branch. Everything below was checked against `main` with a page set
up that way (two editors, write only, no preview, `img-src 'self' data:`).

**Files.** `editor.js` now imports many more siblings (some only on first use), so copy the whole `src/editor/` folder
rather than a list of files, and refresh `src/blocks/` and `forms.js` with it. Add `vendor/katex/` for maths. The only
stylesheet is still `src/editor/editor.css`: the Equation dialog's and maths' styles are in it now, and Tidy view
loads `tidy.css` itself. Drop a separately derived equation stylesheet and the branch's `equation.js`, `crossref.js`,
and `math.js`.

**Equations are built in.** Pass `math: { katex }` (the vendored `katex.mjs` default export) and the editor adds
Insert → Equation… (⌘M), an Equation button, Insert → Cross-reference…, and Edit (⌘E) on maths. It writes the same
`$…$`, `$$…$$ {#eq:name}`, and `{ref eq:name}` source as the branch's dialog. Remove your own Equation button and
its bridge (`openEquation` is now internal, and its bridge changed).

**Mount options.** Your 0.4.0 options still work. What's new by default, and how to keep the 0.4.0 behaviour:

| New in 0.5 | Default | For a host with its own storage, preview, and exports |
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
| Insert → Equation…, Cross-reference… | With `math` | `insert: { equation: false }`, `insert: { reference: false }` |
| View → Arrangement (Side by side, Stacked, Write only, Preview only) | All four | `layouts: ['write']`: Arrangement disappears, and `setLayout` keeps to it. With `render: () => ''`, the others show an empty preview |
| View → Proofread, Plain, Toolbar ▸ (Show buttons, Customize…) | On | Not configurable yet; a writer's own toolbar layout is kept where `toolbarStore` says (default: this browser) |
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

**Spelling.** The text box still asks the browser to check spelling (`spellcheck="true"`), and there is no option to
turn it off; setting `spellcheck` and `autocorrect` on `.di-source` after `ready` still works while Tidy view is off.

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
Cross-reference… still offers them ("Figure 1"). With the Figure block on, their form shows a placeholder rather than
loading the source as an image. Registered renderers for computed figures are in pull request #130.

**Other renames.** "Open a file…" is File → Import a file… (`openFiles: false` still works); Reset is File → Start
again from the sample. The full list is in [the changelog](../CHANGELOG.md).

**Your own buttons.** Appending buttons into the editor's toolbar (`.di-toolbar`) is not supported: there are now two
toolbar rows, and their markup may change. An insert action of your own (a "Figure…" for computed charts) belongs in
the Insert menu and the insert row: pull request #129 adds `toolbar.items` for exactly that, and it is the way to do
it once it merges. Until then there is no supported place for it: `file.more` puts it in File (and brings back a File
menu you had emptied), and the `header` option puts controls above the text.

**Coming in #106.** Its Find window (⌘F, ⌘G) opens where the editor's preview would be, so in a write-only layout
inside your page it can sit over your own content; and its movable dialogs make any element with class `di-dialog`
draggable, a host's own included, with the dragged place carried over to the next dialog. Don't borrow the
`di-dialog` class for your own dialogs. Both are being changed before #106 merges.

## Coming (open pull requests, not on main)

- #105: a **Tools** menu with Tools → Count… (words, and what counts in document settings).
- #106: an **Edit** menu, a Find window, Versions list improvements, Recently deleted, and movable dialogs (see
  "Coming in #106" above).
- #129: `destroy()`, the editor as its own size container, a `spellcheck` option, and `toolbar.items` for a host's
  own buttons and menu items.
- #130: computed figures, `{figure js:<name> | …}`, drawn by renderers a host registers.
- #111: Tools → **Compare versions** and **Who wrote what**, and an `actor` option (who made each version).

Check [the changelog](../CHANGELOG.md) before relying on any of these.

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

File a GitHub issue in [randal-cox/draft.inator](https://github.com/randal-cox/draft.inator/issues) with the label
`host:<your app>` (for example `host:contamination`): what you tried, a reproducible example (synthetic text only),
what you expected, and acceptance criteria. See [AGENTS.md](../AGENTS.md).
