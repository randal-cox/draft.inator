# API reference

Every export of `src/editor/`, every option of `mountEditor`, every host event, the classic-script globals, and the
CSS custom properties, as of `main`. For a step-by-step guide read [integration](integration.md) first; for the
reasons behind each feature, [the editor in depth](editor.md). `npm test` fails if an export, an option, or an event
is missing from this page (`tools/docs-check.js`).

**Stability.** Three tiers:

- **Host API**: `mountEditor`, its options (including toolbar items), the editor object, the events, the version store interface, and the
  globals of the [data contract](data-contract.md). Changed only additively, recorded in [the changelog](../CHANGELOG.md).
- **Pure helpers**: modules with no DOM (`document.js`, `numbering.js`, `placement.js`, `crossref.js`, `code.js`, `merge.js`,
  `words.js`, `tables.js`, `breaks.js`, `print.js`, `access.js`, `access-summary.js`, `reveals.js`, `frontmatter.js`, `yaml.js`, `markdown-extras.js`, `docx.js`, `omml.js`,
  `docx-export.js`, `mathml.js`).
  Safe in Node 22, a Cloudflare Worker, or a build. Used by hosts and servers; changes are recorded in the changelog.
- **Internal**: everything else is exported so the tests can reach it (dialogs, panels, timers). Use it if you must,
  but expect it to change; ask for a host API instead (see [AGENTS.md](../AGENTS.md)).

Contents: [editor.js](#editorjs) · [mountEditor options](#mounteditor-options) · [The editor object](#the-editor-object) ·
[Events](#events) · [Version store](#version-store-interface) · [Classic scripts](#classic-scripts-and-globals) ·
[Pure helpers](#pure-helpers) · [Host helpers](#host-helpers) · [Internal modules](#internal-modules) ·
[CSS custom properties](#css-custom-properties)

## editor.js

| Export | |
|---|---|
| `mountEditor(root, options)` | Build the editor in `root` (an element); returns [the editor object](#the-editor-object). Throws if `forms.js` isn't loaded, or `collection` names no collection in `window.DRAFT_COLLECTIONS` |
| `renderArticle(text, options)` | The article as the preview draws it, without an editor: `{ html, title, words, citations, figures, equations, comments, crossref, formatted, diagnostics, jsFigures, access, conceal }`, plus `compileError` if the citation compiler stopped. Options: `render`, `blocks`, `imageURL(path)` (null: shown as a note), `document` (settings, partial allowed), `refNames`, `math` (the KaTeX object itself, not `{ katex }`), `mathMacros`, `citations` (`{ compileHTML, cache, citationStyle }`), `hoverTitles` (`false`: no reference tooltips), `components` (`{ citation, figure }`, instead of `window.DraftForms`), `works` (instead of `window.DRAFT_WORKS`), `figures` (`{ renderers, cache, staticSVG, mode }`: live figures; one not yet drawn is a placeholder listed in `jsFigures`, `{ key, name, renderer, values, label, alt, tag }`, for the caller to draw), `comments` (`'strip'`, the default: comments taken out first and the HTML checked, a `CommentLeakError` thrown if anything would leak; `'mark'`: the editor preview's empty marker spans), `images` (0.7.0: the `images` option's shape; an image the host lists or its `resolve` answers is drawn from that address, one it claims but can't give is shown as "not available from the app" and listed in the result's `missingImages`; see [images.js](#imagesjs)).. `access` (the reader: a value or values per condition, `{ audience: ['reviewer'] }`; `{access …}` passages are chosen for it first, after comments, by the one evaluator in [access.js](#accessjs), and its `conceal` applies: front-matter fields out, comments stripped even with `'mark'`; a passage that can't be read is left out and listed in the result's `access`, also in `crossref`; the result's `conceal` is what the copy conceals), `conditions` (the app's conditions: mountEditor's `access` option, or its `conditions` list; a text with passages and no conditions or context gets problems, never the passages as written). The result's `comments` is how many threads the text has |
| `printDocument(text, settings, options)` | The article on paper, as one HTML document with its print stylesheet inlined, without an editor or a window (Node, a Worker, headless Chrome): `renderArticle`, then `printHTML` ([print.js](#printjs)). Options: `renderArticle`'s, plus `components` (`{ citation, figure }`, for a server with no `window.DraftForms`) and `works` (for the plain notes list), and `printHTML`'s (`title`, `lang`, `page`, `locale`, `urls`, `justify`, `runningHead`, `pageNumbers`, `notesHeading`, `referencesNumbered`, `css`, `articleClass`). It throws an `AccessError` when an access passage can't be read (no copy is made), and a copy that conceals `authors` or `running` prints no `{author}`. See [Printing and PDF](editor.md#printing-and-pdf) |
| `concealFrontMatter(text, conceal)` | A page's front matter as a copy that conceals some of it gets it: `front-matter` takes it out; `authors` its `author`, `authors`, and `byline`; `field:<name>` that field. One it can't change key by key goes whole |
| `textLabel(given)`, `DEFAULT_TEXT_LABEL` | The text pane's accessible name from the `textLabel` option: `given` trimmed when it has words, else `DEFAULT_TEXT_LABEL` (`'The article, in Markdown'`). 0.7.0 |
| `bodyKind(body)` | `'html'` when most of a body is inside HTML elements, else `'markdown'` (the editor edits Markdown) |
| `recoveryChoice(given, kept)` | What to do with a kept draft: `'none'`, `'same'`, `'offer'`, or `'offer-changed'` |
| `notImageFile(src)` | Whether a figure source has a scheme of its own that isn't an image address (`js:chart`): such a source is never put in an `<img>` (the preview, the Figure form, Tidy view's card, and the caption review show a note instead). Paths and `http(s):`, `data:`, and `blob:` addresses are images. The host's `images` are asked first (0.7.0): a retained id it knows (`asset:abc`) is drawn from its address, so `notImageFile` itself is unchanged |

## mountEditor options

| Option | Type | Meaning |
|---|---|---|
| `text` | `string` or `() => string \| Promise<string>` | The text to edit (the body, or the whole file with the Details panel) |
| `render` | `(markdown) => html` | The preview's Markdown renderer. Must escape raw HTML |
| `save` | `(text) => Promise<string \| void>` | Adds Save. The returned string is shown; a throw is shown (`code: 'conflict'` merges; `'forbidden'`, `'not-found'` say it can't be saved here) |
| `done` | `(text) => void` | Adds a quiet Done that hands the text over without saving (older; `file.close` replaces it, and wins when both are given) |
| `reset` | `() => Promise<string>` | Adds File → Start again from the sample |
| `meter` | `boolean` | The limit meter between the menus and the text, shown when the document has a limit ([document settings](document-settings.md#limits)). `false` hides it; the status line still shows the word limit. Default `true` |
| `tools` | `{ count, compare, authorship, cues, items: [{ id, label, run }] }` or `false` | The Tools menu: Count… (`count: false` removes it), Compare versions… and Who wrote what (with versions on), Check cues… (`cues: false` removes it; shown where the Cite block is loaded, with the number of suggestions), then the host's own items; any of the editor's can be the host's own function; `false` for no menu |
| `edit` | `{ undo, redo, cut, copy, paste, selectAll, find, findInVersions }` or `false` | The Edit menu (`resolveEditMenu`): each `true`, `false` (absent), or your function. `find: false` (or `edit: false`) leaves ⌘F, ⌘G, and ⇧⌘G to the browser; Find in versions… needs the editor's own Versions panel. Default: all on |
| `contextMenu` | `{ items: [{ id, label, icon?, key?, when?(ctx), run(editor, ctx) }] }` or `false` | The text's context menu ([editor.md](editor.md#the-context-menu)): your items after the editor's; `false` leaves the browser's own menu. Alt (Option) with a right-click always gives the browser's |
| `toolbarStore` | `{ get(), set(layout \| null) }` (either may return a promise) | Where a writer's own toolbar layout is kept (View → Customize toolbar…; `layout` is `{ view: [ids], format: [ids], insert: [ids], order?: [rows] }`, the buttons each row shows (a row left out is its default, so a layout kept before the view row existed shows the view row's defaults), in order, `'|'` for a divider, and `order` the rows' order where the writer moved them; `null` is the default, after Restore defaults). Default: this browser's `localStorage`, under `draft-inator:toolbar`, one layout per person across documents ([editor.md](editor.md#commands-and-the-toolbar)) |
| `toolbarRows` | `{ format?, insert?, view? }` | `false` leaves that row of buttons out altogether: not drawn, and not in View → Customize toolbar…. Its commands stay in their menu (and the palette). Default: all three rows ([editor.md](editor.md#commands-and-the-toolbar)) |
| `label` | `string` | The badge. Default `'Editing'` |
| `head` | `'bar'` or `'menus'` | 0.7.0. Where Save, Done, Discard, Revert, and Close are: in a strip over everything, with `label` and the title (`'bar'`, the default), or at the right of the menus with no strip (`'menus'`), for an app that shows the title itself |
| `textLabel` | `string` | The editable text's accessible name, in the plain text box and Tidy view alike, kept when Tidy is turned off and on ("Notes"). Apart from `label` and the preview's name. Default `'The article, in Markdown'`; one with no words is ignored. 0.7.0, additive ([data contract](data-contract.md#the-text-panes-name-070)) |
| `previewClass` | `string` | Extra class on the preview (`di-article` is always there) |
| `fullWindow` | `boolean` | No frame, `height: 100%` |
| `layout` | `'split' \| 'stacked' \| 'write' \| 'preview'` | First arrangement; a choice remembered under `storageKey` wins |
| `pageView` | `{ default?: 'web' \| 'pages' \| 'annotated', offer?: ['web', 'pages'], annotated?: boolean }` | View → Layout: the preview flowing as a site shows it (Web), or as pages of the paper's size with headers and footers, as it prints (Print; [Pages layout](editor.md#pages-layout)), or those pages smaller with their comments beside them (Annotated, which comes with `'pages'` where comments are on; `annotated: false` leaves it out). The app decides which it starts with and which it offers (a CMS: Web; a paper app such as docs.inator: Print); the writer can switch while the page is open. Never saved in the page. One offered alone leaves Layout out of the View menu. Default `{ default: 'web', offer: ['web', 'pages'] }`. (Not `layout`, which is the first arrangement) |
| `layouts` | `string[]` of those ids | The arrangements View → Arrangement offers (`resolveLayouts`); one alone leaves Arrangement out, and `setLayout` keeps to them, as do the arrangement keys. Default: all four |
| `status` | `false` or `{ words?, citations?, figures?, comments?, problems?, grammarly?, kept? }` (each `true` or `false`) | The status line (`resolveStatus`): `false` hides it (its announcements still reach screen readers); an object turns items on or off, the rest at their defaults. All are on by default except `kept` ("Draft kept in this browser"), which is off where the host owns saving (`file: { save: false }`, or a versions store of the host's own): the draft is still kept under `storageKey`, only not said. Under about 500 px wide the line shows the word count, with the rest on hover or with its … button ([writers.md](writers.md#the-status-line)) |
| `zoomKeys` | `boolean` | `false` leaves ⌘+ (⌘=), ⌘−, and ⌘0 (Ctrl elsewhere) to the browser's page zoom everywhere; View → Zoom ▸ still zooms the panes. By default the editor takes them only while focus is inside it, for the pane with focus (or under the pointer); anywhere else on the page they stay the browser's. Default `true` |
| `layoutKeys` | `boolean` | `false` turns off the arrangement keys: ⌘\ (Ctrl+\), the toggle between Write only and the two panes, and ⌥⌘1 to ⌥⌘4 (Ctrl+Alt+1 to 4). Default `true` |
| `insert` | `{ equation?, figure?, table?, footnote?, citation?, reference?, rule?, break?, space?, lineBreak?, special?, box?, align? }` (each `false` to turn off), or `false` | Insert items turned off (`resolveInsert`): gone from the Insert menu and the insert row, with their key (⌘M for Equation); `align: false` takes Format → Align ▸ away (menu and context menu); `table: false` also stops spreadsheet cells pasting as a table; `space: false` takes out Insert ▸ Space…, `lineBreak: false` Insert ▸ Line break…, and `special: false` Insert ▸ Special character ▸ (the soft and non-breaking hyphens), everywhere (menu, row, Customize toolbar, context menu, palette), their chips still shown and opened. One already in the text still opens with Edit (⌘E). Default: all on (Equation and Cross-reference need `math`; Figure and Citation their block) |
| `changeDelay` | `number` (ms) | How long typing pauses before `'change'` reports it. Default `300`; `0` reports every keystroke at once |
| `bodyOnly` | `boolean` | The text box holds the whole text, whatever `collection` or `fields` say |
| `header` | `HTMLElement` | Shown above the toolbar and text (above Details) |
| `storageKey` | `string` | `localStorage` prefix for the recovery copy, uploads, and View choices. Off by default |
| `versions` | `true \| { key?, limits?, timing? } \| store \| { store, timing?, readOnly? }` | Versions ([store interface](#version-store-interface)). `{ store, readOnly: true }` (0.7.0): read-only history, for a host whose revisions are the history. Versions…, Compare versions…, and Who wrote what read the store; the editor never calls its `add` (no automatic, saved, or named versions; no Save a named version… or Revert; `saveVersion()` throws), and the panels offer no Rename, Delete, or Import. Restore calls the store's `restore(id, { text })` when it has one, else replaces the text as one Undo step for the host's Save to keep ([read-only history](versions-and-save.md#read-only-history-070)). `limits`: `keepAllHours` (24), `keepSittingsDays` (30), `keepWeekly` (true), `perDocumentBytes` (20 MB), `totalBytes` (200 MB), `maxVersions`. `timing`: `pause` (30 000 ms), `minWords` (20), `minWork` (120 000), `every` (300 000), `sittingGap` (1 800 000), `bigPaste` (200 words) |
| `merge` | `{ fetch?, accepted?, extraItems?, onExtraItem? }` | `fetch({ reason, error, version, base, text, editor })` → `{ base?, theirs, label?, extraItems? }` or `null`; `accepted({ trigger, text, base, theirs, version })`; `extraItems({ trigger, editor })` → items `{ id, title, summary?, choices: [{ id, label }], chosen?, resolved? }`; `onExtraItem(id, choiceId, view)` → `{ chosen, resolved, summary }` |
| `zones` | `(text) => Array<{ start, end, zone? , marker?, problem? }>` | Audience zones for merges (`accessZones` from access.js is a ready one) |
| `zoneLabel` | `(name \| null) => string` | A zone's readers in words; `null` is text outside every zone |
| `file` | object | File items: `new`, `open`, `importFile`, `importCitations`, `save`, `saveVersion`, `versions`, `revert`, `settings`, `print` (each `true`, `false`, or `(editor) => void`; `print` also takes `{ render?, page?, urls?, justify?, runningHead?, pageNumbers?, notesHeading?, referencesNumbered?, pages? }` (`pages: false`: never print the drawn pages), the editor's own Print set up: see [Printing and PDF](editor.md#printing-and-pdf)), `export` (`string[]` of `'markdown'`, `'html'`, `'docx'`, `'pdf'`, or `true`/`false`), `more` (`[{ label, run(editor) }]` or `{ label, items }`). `revert` (File → Revert to last save, Revert to a named version ▸, and the head's Revert button) is on with versions, a host's store included, and absent without them: see [Revert](versions-and-save.md#revert). 0.7.0, the close flow ([data contract](data-contract.md#closing-the-editor-070)): `close` (`async ({ reason: 'done' \| 'discard', text, savedSinceOpen }) => …`) makes the head's primary button **Done** (Save's own path, then `close`; a failed save keeps the editor open), Save secondary, and adds **Discard changes…** (asked first, a `before-discard` version kept, the opening text put back, then `close`); `context` (`'dialog'`, `'page'`, the default, or `'inline'`: in a dialog, Escape and a Close × close when nothing is unsaved and ask when something is), `doneLabel` (Done's words, such as `'Back'` or `'Save & close'`; at most 40 characters), and `discard` (`false`: no Discard changes…). Without `close`, nothing changes: see [Done, Save, and Discard](versions-and-save.md#done-save-and-discard) |
| `openFiles` | `boolean` | `false`: no Import a file (older name) |
| `import` | `{ sources: Array<{ id?, label, pick(editor) }>, commenters? }` | The host's own places to import from, each a File item after Import a file… (its `label`, such as `'Google Docs…'`). `pick(editor)` → a Promise of `{ name, docx: ArrayBuffer }`, `{ name, html }` (Google Docs' HTML), `{ name, markdown }`, or `null` (nothing chosen); the result goes through the same import as a file (suggestions asked about, Replace or Insert, the import review). draft never holds the credentials: see [Importing from Google Docs](import-google-docs.md#a-hosts-own-google-docs-source). `commenters: { aliases?: { [name]: personId }, prefixes?: { [prefix]: personId } }`: who an imported comment is from in the app's people (`attributeComment`, people.js): a name as Word or Google writes it, or a comment starting with a prefix such as `'XY:'` (the prefix leaves the words); the message keeps `actor: { id, kind: 'human' }`, and its name comes from `people` ([Comments](import-google-docs.md#comments)) |
| `blocks` | `string[]` | Only these block ids (`'citation'`, `'figure'`) |
| `images` | `Array<{ label, path, url? }>` or `{ items?, import?, resolve? }` | Images a figure can choose (`items`, or the array as before). 0.7.0, for a host that keeps images ([the data contract](data-contract.md#host-images-070)): `import(file)` → `Promise<{ label, path, url? }>`, used by every upload (the Figure dialog's Upload an image, and a Word file's pictures) instead of an address kept only in this browser: the field says "Importing…" while it waits and Insert waits too; a rejection is shown in the dialog, which stays open and writes nothing. `resolve(src)` → an address (a string or `{ url }`) or `null`, for a source with a scheme of its own that the host retains (`asset:abc`): `null` is missing, shown as "not available from the app", never drawn from anything else. With either, Save refuses a figure whose image isn't the host's ([`imageProblems()`](#the-editor-object)). A `path` is written bare in the tag: no spaces, quotes, braces, pipes, or backslashes (`IMAGE_PATH`) |
| `context` | `{ author? }` or `() => { author? }` (0.7.0) | The host's document context: `author` (a name, a list, or a function returning either) is what `{author}` in headers and footers reads when the front matter names no one (no `author` or `authors`, or an empty one). The front matter always wins, and nothing is written into it. Not `actor` (who is editing now) and not `people` (comment avatars) ([the data contract](data-contract.md#byline-context-070)) |
| `figures` | `{ renderers?, staticSVG?, savedSVG?, keepSVG?, timeout?, width?, licenses? }` | Figures. Live figures ([editor.md](editor.md#live-figures)): `renderers` by name (over `window.DraftFigures`'s); `staticSVG({ name, label, tag })` → a saved SVG string or `null`, shown when a figure's renderer isn't here; `timeout` a renderer may take (10 000 ms); `width` of static drawings (640). `licenses`: more choices for the Figure dialog's license menu (strings, or `{ value, label }`), listed after the standard ones (`LICENSES`); a choice only fills the field, which still takes any text |
| `publicFolder` | `string` | Upload path written in tags. Default `'/uploads'` |
| `math` | `{ katex, macros?, refNames? }` | Math; `refNames: { eq, fig, tab }`, each `n => words` |
| `comments` | `boolean` | `false` turns comments off: no Insert → Comment… or Tools → Comments…, and `{comment …}` tags stay in the text box as text. They are still never published (default `true`) |
| `actor` | `{ id, name, kind?: 'human' \| 'model' \| 'system', basis?, avatar?, initials?, color? }` or `() => actor` | Who is writing: kept on every version this window makes (Who wrote what reads it) and on new comment messages. Without it, versions record no one (`actor: null`) and the comment dialog asks for a name once |
| `people` | `{ [idOrName]: { name?, avatar?, initials?, color?, kind? } }` or `(actor) => person \| null` | Who wrote each comment, for the avatars beside their names: looked up by a message's `actor.id`, then its `by`; over `window.DRAFT_PEOPLE`. `avatar` is an image address (`http(s):`, a path, `blob:`, `data:image/…`), which your `img-src` must allow; with none, initials on a color worked out from the name. `kind: 'model'` marks a model. The `actor` option may carry the same fields for the writer ([the data contract](data-contract.md#people-added-25-dec-2026)) |
| `mode` | `'comment'` | Comment-only: the text is read only; Insert holds Comment… alone; comments can be added, answered, resolved, and deleted (for a reviewer's pass). The host's own changes (`text`, `insert()`, merges) still go through |
| `boxes` | `{ presets: { name: { label?, title?, border?, style?, color?, fill?, radius?, padding?, width?, align?, float? } }, save?(name, preset) }` | Box presets for this editor, over `window.DRAFT_BOXES` and the built-in ones; each value is checked like the option. `save(name, preset)`: a box style named in the import review becomes a preset (checked, as `window.DRAFT_BOXES` takes it: `{ label, border?, style?, color?, fill? }`); the editor knows it at once, and hands it to `save` for the host to keep in its `DRAFT_BOXES`. With `save`, those boxes are written with the preset's name alone (`{box tip}`); without it, with the name and the file's look ([data contract](data-contract.md#windowdraft_boxes-the-sites-box-presets-060)) |
| `tidy` | `{ codemirror }` | Tidy view (the vendored CodeMirror module namespace) |
| `citations` | `{ compileHTML, cache, citationStyle?, inspectorAttributes? }` | Formatted citations; style default `'chicago-author-date'` |
| `importer` | `{ process, describe?, siteCache?, onRecords?, recordId?, handTyped?, siteWorks? }` | Import citations. `process` is cite.inator's `processImportRequest`; `handTyped`: `'require'`, `'block'` (default), `'warn'`, `'off'`; `siteWorks`: `'offer'` (default), `'prefer'`, `'require'` |
| `cues` | `{ lookup?, cache?, describe?, kept? }` | Suggested cues ([cues.js](#cuesjs)). `lookup(id)` → a cite.inator record or `null`: turns on network lookups for DOIs typed in the text (off without it; `lookupWith(createBrowserEnrichment())` uses cite.inator's Crossref lookup). `cache`: where DOIs are found offline (default: `citations.cache`, then `importer.siteCache`). `describe(id, cache)`: a cue's words (default: `importer.describe`). `kept`: `{ has(key), add(key) }` for Keep mine (default: `keptCues()`, this browser's storage) |
| `showImport` | `boolean` | Import citations shown grayed when there's no importer |
| `document` | object | The article's own document settings (body-only hosts) |
| `documentDefaults` | object | Site settings over `window.DRAFT_DOCUMENT` |
| `documentDialog` | `{ applyLabel? }` | The Document settings button's words |
| `collection` | `string` | A collection in `window.DRAFT_COLLECTIONS`: adds the Details panel; `text` is the whole file |
| `fields` | `Array<object>` | Or the collection's fields directly (Sveltia's format) |
| `detailsTitle` | `boolean` | 0.7.0. `false`: the closed Details line leaves out the title (the Title field stays). Default `true` |
| `entries` | `Record<string, Array<object>>` | Entries by collection, for relation, list, and order fields. Default `window.DRAFT_ENTRIES` |
| `slug` | `string` | The page's slug (left out of its collection's other entries; names exports) |
| `spellcheck` | `boolean` | The browser's spelling marks, and on phones autocorrect and autocapitalise, in the text box and Tidy view. Default `true`; `editor.setSpellcheck()` changes it later |
| `toolbar` | `{ items: ToolbarItem[] }` | Buttons and menu items of the host's own, drawn like the editor's ([toolbar items](#toolbar-items)) |
| `sensitive` | `Array`, or `() => Array` | Names and topics to keep out of the page, in every copy, for Tools → Check anonymity… (data contract, "Names and topics to keep private"): `{ name, also?, use?, note? }` or `{ topic, words?, use?, note? }`. A function is read each time the check runs, and answers at once. Needs no `access`. A fix changes the words for everyone. The list reaches the browser of whoever opens the editor, and is written nowhere |
| `insert` | `{ access?: false }`, or `false` | `access: false` (or `insert: false`) leaves out Insert → Access…. A passage already in the text still opens with Edit (⌘E) or its chip. Default: on, when the app declares access conditions. Other keys are other Insert items |
| `access` | `{ conditions, defaultCondition?, forms?, documentValues?, identity?, findings? }` | The app's access conditions (data contract, "Access conditions"), read once when the editor opens; documents never declare a condition. `documentValues: true` (default false) lets a document add values to them in its front matter (`access: { audience: [bob] }`), shown in the preview control as this document's, with a one-click fix on a value it hasn't added yet; they make copies only, never access on a server. `conditions`: `[{ id, label?, values: [{ id, label?, conceal? }], default? }]`. `defaultCondition`: the condition the bare form (`{access members}`) binds to; without it the bare form is a problem. `forms`: the forms the app accepts (`block`, `inline`, `case`, `qualified`, `bare`; default all): Insert → Access… offers only these, and a passage in another form is a located problem. `identity()`: `{ names, sites, terms }` for Tools → Check anonymity…. `findings(copy)`: the app's own findings for a copy (`copy` is `{ text, context, revision, conceal }`; return `[{ message, start?, end?, text? }]` with offsets in `copy.text`, or a promise of them; findings for an older revision are dropped). With conditions come the preview control over the preview ("Previewing: Public · Web page ▾", opening one select per condition; never saved), File → Download this copy (.md), Insert → Access…, and Tools → Check anonymity…. Without them, a passage in the text is a problem and is left out of the preview |

## The editor object

| Member | |
|---|---|
| `ready` | `Promise<void>`: the text has loaded and the editor is drawn |
| `text` | Get: the whole text now. Set: replace it (a `'change'` with `source: 'api'`; with versions, a version before and after) |
| `handTyped` | `{ count, examples }`: author–date citations typed by hand |
| `focus()` | Focus the text pane |
| `requestClose()` | 0.7.0, with `file.close`: close as Escape and the head's Close do in a dialog (at once when nothing is unsaved, else the question: Keep editing, Discard changes, Done), for a host's own close button or its dialog's `cancel` event. Without `file.close`, nothing |
| `pageView` | Get or set View → Layout: `'web'`, `'pages'`, or `'annotated'` (only one the `pageView` option offers) |
| `setLayout(id)` | Change the arrangement (only to one `layouts` offers; another id keeps the current one) |
| `print()` | File → Print…: the article on paper, printed from a frame of its own (or your `file.print` function). In Pages layout, or when the document has headers, footers, or numbering of its own, it prints the drawn pages ([Pages layout](editor.md#pages-layout)) |
| `printHTML()` | Resolves to the paper document File → Print… prints, with its stylesheet inlined: for a host that makes PDFs |
| `on(type, fn)` | Listen; returns an unsubscribe function. Unknown `type` throws a `TypeError` |
| `off(type, fn)` | Stop listening |
| `insert(value, { at })` | Insert at the cursor (replacing the selection) or at offset `at`, one undo step; returns `{ start, end }` in `text`. With Details, `at` inside the front matter throws a `RangeError` |
| `flush()` | Report typing still waiting, now |
| `imageProblems()` | 0.7.0. The figures whose image a Save shouldn't carry: `[{ src, state, message, start, end }]`, `state` `'pending'` (an import under way), `'failed'` (an import that failed), `'local'` (an upload kept only in this browser, when the host keeps images), or `'missing'` (a reference `images.resolve` doesn't know). A host with its own Save calls it after `flush()` and refuses while it isn't empty; the editor's own Save does so when `images` has `import` or `resolve` |
| `saveVersion(nameOrOptions)` | A saved version (`'name'` or `{ name }`); resolves to its VersionInfo. Throws when versions are off |
| `versions` | The store, or `null`. The browser store adds `clear({ prefix }?)` |
| `openVersions()` | Open the Versions panel (or your `file.versions` function) |
| `openMerge({ theirs, base?, label?, extraItems? })` | Resolves `{ accepted: true, text }` or `{ accepted: false }`. Saves nothing |
| `mergeView` | `{ isOpen, updateExtraItem(id, { chosen, resolved, summary }), leave() }` |
| `document` | Get or set the article's own settings (setting isn't an event) |
| `documentSettings` | The resolved settings |
| `openDocumentSettings()` | Open the dialog (or your `file.settings` function) |
| `accessText(context)` | The body (no front matter, no comments) as a copy for a reader: `context`, a value or values per condition (default, the preview control's). Throws an `AccessError` (`problems`, each with `code`, `line`, `column`, `message`) when an access passage can't be read |
| `access` | Get the preview control's values (`{ audience: 'reviewer', medium: 'web' }`; `null` without access conditions), or set some or all of them (the preview follows). A condition or value the app doesn't declare throws a `RangeError` |
| `checkReveals()` | Open Tools → Check anonymity… (with access conditions, or a `sensitive` list), even while the menu item is grayed out because the page has nothing to check |
| `comments()` | The comment threads: `[{ id, messages: [{ by, at, text, actor? }], resolved, reopened, open, tags, urgent, anchored, point }]` |
| `openComments()` | Open the Comments list (Tools → Comments…) |
| `figureSVG(label)` | A live figure's static SVG, stamped (renderer, label, fingerprint, tag, settings); `null` when no live figure has the label; rejects when it can't be drawn |
| `figureSVGs()` | Every live figure's: `renderStatic`'s result for the article |
| `figureRenderers` | The names of the renderers the editor can use |
| `updateWorks(works)` | The site's description of works changed while the page is open (`DRAFT_WORKS`'s shape). Generated cues are refreshed in the text, one undo step (a `'change'` with `source: 'block'`, provenance `{ block: 'citation', cues: 'refreshed' }`); the writer's own cues are kept and the new wording suggested. Resolves `{ refreshed, suggested }` |
| `wordCount({ selection? })` | The counts Tools → Count… shows, by the document's What counts rules (`wordCount`'s result); `selection: true` counts the selection too |
| `openCount()`, `openWordCount()` | Open Tools → Count… (`openWordCount` is its first name) |
| `openCompare({ older?, newer? })`, `openWhoWroteWhat()` | Open Tools → Compare versions… (with two versions chosen, by id) or Who wrote what (or your `tools.compare` or `tools.authorship` function) |
| `openCues()` | Open Check cues (as Tools → Check cues… does), even when there is nothing to check |
| `spellcheck`, `setSpellcheck(on)` | Whether spelling is on; turn it on or off (text box and Tidy view alike; kept when Tidy is turned off and on) |
| `addToolbarItem(item)` | Add a [toolbar item](#toolbar-items) (one with the same `id` is replaced); returns a function that removes it. A bad item throws a `TypeError` |
| `removeToolbarItem(id)` | Remove one; `false` if there was none |
| `refreshToolbar()` | Ask each item's `isEnabled` again (your own state changed) |
| `destroy()` | Take the editor down: typing still waiting is reported, the recovery copy written, and a last automatic version asked for, as when the page is left; then every listener it added on `document` and `window`, its observer, timers, CodeMirror, the store subscription, and open menus, dialogs, panels, and merge view (`openMerge()` resolves `{ accepted: false }`) go, and `root` is emptied and loses the editor's classes. Returns a promise that resolves once versions still being sent are kept (then this browser's store and its `BroadcastChannel` are closed). Calling it again returns the same promise; don't use the editor after it |

### Toolbar items

The `toolbar.items` option and `addToolbarItem` take the same objects (`toolbar.js`, `normalizeToolbarItem`):

| Field | |
|---|---|
| `id` | Required. Letters, digits, `-`, `_`; unique among your items |
| `label` | Required. The menu item's words, the button's spoken name and tooltip |
| `onClick(editor)` | Required. Called with the editor object, typing still waiting reported first |
| `isEnabled(editor)` | Optional. `false` grays the button and menu item (skipped by the menu's arrow keys). Asked when the cursor or text moves, a menu opens, and on `refreshToolbar()` |
| `icon` | One of the editor's icon names (`'table'`, `'link'`, `'citation'`, `'figure'`, `'equation'`, `'footnote'`, `'import'`, `'export'`, …) or SVG path data for a 24 × 24 box, stroked in `currentColor` |
| `glyph` | Or one to three characters as the icon (`'¶'`) |
| `showLabel` | The label beside the icon on the button (as Equation and Table do). Default: only without an icon or glyph |
| `title` | A longer tooltip. Default: the label, and `key` in brackets |
| `key` | A key to show beside the item (`'Shift+L'`). Shown only: bind it yourself |
| `row` | `'format'` or `'insert'`: the row for its button; `false` for none. Default `'insert'`, or none when `menu` is given |
| `group` | The group in that row: one of the editor's (`TOOLBAR_GROUPS`, the command layout's: `headings`, `emphasis`, `code`, `blocks`; `numbered`, `pointers`, `layout`, `edit`) to join its end; any other name, or none, is the `host` group (last in the format row; before Edit in the insert row). Default `'host'` |
| `menu` | The menu for its item, matched without regard to case: `'File'`, `'Edit'`, `'View'`, `'Format'`, `'Insert'`, `'Tools'`, or a name of your own. In Format or Insert (which must be its row's menu, when it has a row), the item goes where its group is, as the editor's own Format and Insert items do; in another menu, at the end, after a line. A menu the editor doesn't have is made (in `MENU_ORDER`, the menubar's: File, Edit, View, Format, Insert, Tools, then others) and goes with its last item |

Each item is a command in the editor's command registry (`commands.js`), `host:<id>`, defined once: its button is
drawn from the same layout as the editor's own (so View → Customize toolbar… and the command palette list it), and a
click, its menu item, and the palette run it through the registry, which asks `isEnabled` first. Buttons and items are
the editor's own markup (`button[data-cmd="host:<id>"]`, with `data-host="<id>"`). A writer who has customized a row
keeps their layout: a button added later shows there once they turn it on in Customize….

## Events

`'change'`, `'provenance'`, `'version'`, `'document'`, `'input'`, and `'selection'` (`HOST_EVENTS`).

**`'change'`** `{ text, source }`. Typing and the Details panel are reported after a pause (`DEBOUNCED`; 300 ms, or
`changeDelay`); everything else at once, with typing still waiting reported first.

**`'input'`** `{ text, source }`, the same payload as `'change'`, at every change, at once (every keystroke, no pause):
for a Save button that lights up as soon as the writer types, or a host's own preview that follows each keystroke.
Not sent when the text is the same as last sent, or on loading. It works the same in Tidy view.

**`'selection'`** `{ start, end, line }`: the caret or selection moved (keys, clicks, typing, a selection made, Tidy
view's own moves). `start` and `end` are offsets in `editor.text` (`start === end` for a caret); `line` counts from 1,
for the caret's end (`selectionInfo`). Sent once per place, only while something listens. Moves the editor makes
itself without a key or click (Go to it in the Cross-reference dialog) aren't reported until the next key or click.

| `source` | |
|---|---|
| `typing` | Typing, deleting, cutting, a formatting button |
| `paste`, `drop` | Pasted (or the context menu's Paste), or dropped from outside |
| `undo`, `redo` | Undo or Redo |
| `api` | `editor.text = …` |
| `insert` | `editor.insert()` |
| `block` | A block form saved (citation, figure, equation, cross-reference, table, break), a break inserted, captions attached, a chip removed from the context menu |
| `proofread` | Proofread view's Done |
| `open-file` | File → Import a file… |
| `import` | Import citations, or Save without importing |
| `details` | The Details panel |
| `document` | Document settings written into the front matter (Details panel only) |
| `restore`, `reset` | Kept changes restored or a version restored; Start again |
| `merge` | A merge accepted |
| `comments` | A comment added, answered, resolved, reopened, or deleted (the comment dialogs) |

**`'provenance'`** `{ kind, range: { start, end }, text, detail }`, just after its `'change'`;
`editor.text.slice(range.start, range.end) === text`.

| `kind` | `detail` |
|---|---|
| `paste` | `{ types }` (clipboard MIME types); spreadsheet cells add `as: 'table'` or `as: 'text'` |
| `drop` | `{ types }` |
| `open-file` | `{ name, how: 'insert' \| 'replace' }` |
| `import` | `{ citations: 'converted' \| 'unresolved' }` |
| `block` | `{ block: 'citation' \| 'figure' \| 'equation' \| 'reference' \| 'table' \| 'break' \| 'link' }`; cues changed in Check cues add `cues: 'used'`, and by `updateWorks()` `cues: 'refreshed'` |
| `proofread`, `insert` | `{}` |

**`'version'`** VersionInfo: `id`, `at`, `kind` (`VERSION_KINDS`: `auto`, `saved`, `restored`, `set-aside`), `reason`
(`VERSION_REASONS`: `merge`, since Revert `before-revert` and `revert`, and since 0.7.0 `before-discard` and `discard`), `name`, `base`, `restoredFrom`, `actor`, `sitting`, `words`, `size`, `added`,
`removed`, `spacing`, `removable`, `whyNot`, `sent`. Not sent when nothing new was made.

**`'document'`** `{ changes, paths, document, settings }`: only the changed keys (`null`: removed), their dotted
paths, the article's whole settings now, and the resolved settings.

## Version store interface

Any object with `list`, `read`, and `add` functions (`isVersionStore`):

| Method | |
|---|---|
| `list({ before, limit })` | `{ items: VersionInfo[], more }`, newest first, ordered by version time |
| `read(id)` | `{ ...VersionInfo, text }` |
| `add({ text, kind, reason, name, base, restoredFrom, sitting, at, age, key })` | `{ version, newer }`. `key` is an idempotency key (same on retries); `at` is capture time (writer's clock); `age` ms since capture (time it by your clock: now − `age`); the `at` you return is authoritative |
| `rename(id, name)`, `remove(id)` | Optional; shown where present |
| `subscribe(fn)` | Optional; call `fn(info)` for versions added elsewhere; returns an unsubscribe function |
| `restore(id, { text })` | Optional; replaces the editor's own Restore |
| `where` | Optional words for messages ("the server") |

Errors carry a `code` (`VERSION_ERRORS`: `offline`, `conflict` with `newer`, `full`, `forbidden`, `not-found`); four
are final (`FINAL_ERRORS`); others are retried on the `RETRY` schedule. Make them with `versionError(code, message,
extra)`. Details: [the editor in depth](editor.md#versions).

## Classic scripts and globals

| Script | Sets | |
|---|---|---|
| `src/editor/forms.js` | `window.DraftForms` (`components`, `drawForm`, `pendingChecks`, `el`, `imageLoadable`, `dropWell`, `chooseImageFile`, `dragHasFiles`, `assets`, `imageSources`, `publicFolder`, `citeExample`, `kept`; a host may set `onUpload(path, file)`, which `mountEditor` keeps and calls first, and `mountEditor` sets `importImage(file)` from `images.import`), and `window.CMS` when absent | Draws the blocks' forms outside Sveltia, with a block's `suggest` offer (Use suggestion / Keep mine). Load first. An `image` field's upload is a drop well (`dropWell({ label?, hint?, accept?, take(file, note), refuse(message) })` → `{ element, disable(on) }`): a real Upload an image button that opens the file picker, in a dashed zone that also takes a dropped image, with a drag-over state; a file that isn't an image is refused with a message (`chooseImageFile`), and a file dropped elsewhere in the dialog opens nothing. A chosen or dropped image goes the same way, through `importImage` when the host has one. A `string` field with `rows` is drawn as a `<textarea>` (the Figure block's `alt` and `caption`), not an `<input>`. A string field may have `hint` (help under it), `value(item)` (what to show), `generated(item)` (a worked-out value: a "generated" note, or Use generated), and `touched` (a name set on the item when the writer types) |
| `src/blocks/citation.js` | `window.DRAFT_CITATION` (`parse`, `build`, `addWorks`, `updateWorks(works)` → `[{ id, was, now }]`, `suggestion(item)` → `{ work, own, suggested }` or `null`, `note(id)`, `cue(item)` (the cue it will write), `generated(item)` (the work's note, or its id), `writeId`, `keyword`) | The Cite block; reads `DRAFT_WORKS`, `DRAFT_TOPICS`, `DRAFT_CITATION_KEYWORD`. It writes each work's `cue:` itself, exactly one: a `cue:` among an item's other options (`extra`) is replaced by the block's, never written as a second; a marker read with two `cue:` keeps the first, and its form says so and can save the repair (the component's `repairs(data)`). The form's Cue field (`cueText`) is the one way a writer sets it |
| `src/blocks/figure.js` | `window.DRAFT_FIGURE` (`parse`, `build`) | The Figure block (a `js:<name>` source is a live figure) |

`forms.js` also sets `window.DraftFigures` (`renderers`, `register(name, renderer)`, `names()`): live-figure renderers
registered for every editor on the page; a `window.DraftFigures` with `renderers` already there is kept.

The host's globals (`DRAFT_WORKS`, `DRAFT_TOPICS`, `DRAFT_COLLECTIONS`, `DRAFT_ENTRIES`, `DRAFT_CITATION_KEYWORD`,
`DRAFT_DOCUMENT`, `DRAFT_BOXES`) are in [the data contract](data-contract.md).

## Pure helpers

### document.js

Document settings: numbering, words, placement, citations, and bundles, in layers (built-in, site, collection, host,
article).

| Export | |
|---|---|
| `SETTINGS` | Every setting: `{ path, group, label, default, … }`, in dialog order |
| `GROUPS` | `general`, `numbering`, `words`, `placement`, `citations`, with labels |
| `BUNDLES` | The bundles (`apa-7`, `chicago-author-date`): `{ label, about, settings }`, each a starting point |
| `END_PARTS` | What can collect after the text: appendices, references, footnotes, tables, figures |
| `CITATION_STYLES` | The citation styles citation.inator formats, with how each cites in the text |
| `LAYERS`, `LAYER_NAMES` | Layer ids, lowest first, and their names |
| `DEFAULTS` | The built-in settings (frozen) |
| `getPath(obj, path)` | Read a dotted path |
| `validValue(setting, v)` | Whether `v` is allowed for a setting |
| `resolveDocument(layers)` | The settings a page ends up with |
| `describeDocument(layers)` | `{ settings, from, bundled, bundle, notes }`: where each value came from, and the bundle in effect with what changed since |
| `bundleSummary(bundle, settings)` | "APA 7, changed: figures inline" |
| `shortValue(setting, v)` | A value as a short phrase, for summaries |
| `sameValue(a, b, setting)` | Whether two values are the same (lists by items; a set in any order) |
| `endOrder(settings)` | Every end part, in order |
| `appendicesMove(settings)` | Whether the appendices move from where they're written |
| `inTextKind(style)` | `author–date`, `author–page`, `numeric`, or null |
| `citationOptions(settings, site)` | `{ citationStyle, endnotesHeading? }` for citation.inator's compiler |
| `asSettings(given)` | Full settings from a resolved or partial object |
| `mergeLayers(a, b)` | Deep merge, `b` winning |
| `siteLayers({ global, defaults, collection })` | `{ site, collection }` from `DRAFT_DOCUMENT` and `documentDefaults` |
| `documentChanges(before, after)` | `{ changes, paths }` between two article layers |
| `withSetting(article, path, value)` | An article layer with one setting set or removed |
| `readDocumentSettings(frontMatter)` | `{ value, readable, kept }`: the `document:` key |
| `writeDocumentSettings(frontMatter, before, after)` | Front matter with only the changed settings written |
| `sectionStarts(text, level, inCode)` | Where each section heading starts |
| `documentNames(settings)` | `{ eq, fig, tab, box }`: number (or, for `box`, a box's title) → words |
| `captionSeparator(settings)` | What follows a number in a caption |
| `WORD_COUNT_PARTS` | The parts of a text that Count can count, in order |
| `PAPER_RANGE` | The smallest and largest side of a custom paper, in millimeters: `[50, 10000]` |
| `lengthMM(value)` | A CSS length in millimeters; null for anything else |
| `readLength(typed, locale, { paper })` | A length as typed, as it is written: `{ value, guessed }`; a number alone gets the locale's unit (`11` is `11in` in the US), `paper` for a paper's side |
| `paperSizeName(width, height)` | A paper's size in words: `11 × 13 in` |
| `LENGTH` | The CSS lengths a margin can be (`0`, or a number with `mm`, `cm`, `in`, `pt`, `pc`, or `px`) |

### pages.js

Headers, footers, and page numbers: six slots of short templates, filled the same way by Pages layout, File → Print, and a server's `printHTML`. See [document settings, "Page"](document-settings.md#page).

| Export | |
|---|---|
| `SLOTS` | The six slots in reading order: `{ path: 'header.left', row, col, label: 'Upper left', box: 'top-left' }` … `footer.right` |
| `TOKENS` | The tokens a slot holds, in the dialog's order: `page`, `pages`, `section`, `heading`, `section-page`, `section-pages`, `title`, `date`, `author`, each `{ id, label, hint }` |
| `runningHeadings(starts)` | What `{heading}` says on each page, from the headings that start on each: the first, or else the last one before |
| `templateParts(template)` | `[{ text } \| { token }]`; a token this doesn't know is text |
| `tokensIn(template)` | The tokens a template uses (a `Set`) |
| `fillTemplate(template, values)` | The template with each token's value (missing: empty); other text as written |
| `pageNumbers(sectionOf, settings)` | Each page's `{ page, pages, section, sectionPage, sectionPages, sectionStart }` (`sectionStart`: a section's first page, the document's first never) from its section (or `[top, …others]` for a page a continuous section starts part way down), with `page.numbering` (`start`, `from_section`, `restart_at_sections`) |
| `pageValues(numbers, ctx)` | The token values for one page (`ctx`: `{ title, date, author, sections }`) |
| `slotTexts(index, numbers, ctx, settings, { blank })` | `{ header: { left, center, right }, footer: { … } }` filled in for one page: the section's slots (inherited) over the document's, `first_page` applied (and on a section's first page its `first_page:` or `page.section_first_page`), nothing on a page left blank |
| `slotsOff(index, numbers, ctx, settings, { blank })` | `{ header, footer, rule }`: whether a page's header and footer are left off, and the first-page rule that applied (`page.first_page` on page 1; a section break's `first_page:`, inherited, else `page.section_first_page`, on a section's first page) |
| `FIRST_PAGES` | `['same', 'no_header', 'blank']`: what a first page can carry |
| `inheritSlots(sections)` | Each section with `own` (its blocks' slots), `slots` (its own over the section before's, and so on back), `rich` (the laid-out HTML of slots that have it, from `ownRich`, inherited the same way), and `firstPage` (from `ownFirstPage`, a section break's `first_page:`, held until another sets one) |
| `customPages(settings, sections)` | Whether the headers, footers, or numbering differ from the built-in, or a section sets its own (the editor then prints the drawn pages) |
| `findSlotBlocks(text)` | The `{header right}` … `{header end}` and `{footer …}` blocks outside code: `{ blocks: [{ row, col, path, start, end, open, close, inner, text, lines, section, used }], own, sections, problems }` (`own[i]` what section i's blocks set; `sections[i]` what holds there; the first of two blocks for one slot in one section wins) |
| `SLOT_OPEN`, `SLOT_CLOSE` | A block's opening line (`{header left\|center\|right}`) and end line (`{header end}`), `footer` alike |
| `slotHTML(block, { imageURL })` | The `<template class="di-slot" data-di-slot="header.right">` a block leaves in the article's HTML (never drawn): its text, escaped, or `slotMarkup`'s HTML when it has an image or formatting |
| `slotMarkup(lines, { imageURL })` | A block's lines laid out: `{ html, text, rich, brand }`. Plain text as before (lines joined by spaces), `**strong**` and `*emphasis*` drawn; a block whose first line starts with an image (`![Example Press](mark.svg)`) is a masthead (`brand`): the image left, vertically centered and as tall as the text beside it, the next line large and the rest small under it. Images by `imageURL` (the editor's; by default site paths and http(s) only); `text` is the plain text |
| `sectionOrientations(sections)` | Which way each section's pages lie, from `[{ continuous, ownOrientation }]`: `'portrait'`, `'landscape'`, or `null` for the document's way |
| `htmlSections(html, level)` | An article's HTML cut at its section breaks: `[{ html, title, own, ownRich, slots, rich, ownFirstPage, firstPage, orientation }]` (`ownFirstPage` from the break marker's `data-di-first-page`) |
| `pageBoxCSS(settings, { setup, title, date, author, sections, named, pageNumbers, face })` | The CSS `@page` rules with the six slots as margin boxes (what CSS can do: the page counters from 1, fixed text, a section's title and slots by named pages) |
| `usesSection(settings, sections)` | Whether print needs a named page for each section (a slot uses `{section}`, or a section sets slots) |
| `formatDate(value, locale, today)` | `{date}`: an ISO date written out long in the locale, else as written; today's when none |
| `joinNames(list)` | "A", "A & B", "A, B, & C" |
| `frontMatterValues(values, { title, locale, today, author })` | `{ title, date, author }` from front matter values (`author`, else `authors`); `author` given (0.7.0: the host's `context.author`) only when they name no one |

### images.js

The host's images (the `images` option), pure, no DOM: what the editor, a server's `renderArticle`, and tests share
([the data contract](data-contract.md#host-images-070)). 0.7.0.

| Export | |
|---|---|
| `resolveImages(option)` | `{ items, import, resolve, problems }` from the option: an array is `items`; bad parts are left out and named in `problems` |
| `importedImage(answer, file)` | A host import's answer checked: `{ label, path, url? }` (label defaults to the file's name); throws an `Error` saying what is wrong (no path, a path a tag can't hold, an address that isn't an image, a retained id with no address) |
| `hostImageURL(src, images)` | Where a figure's image is drawn from through the host: an item's `url` (or its path), else `resolve(src)` for a source with a scheme of its own (not `js:`). `undefined`: not the host's (the caller's rules apply); `null`: claimed and missing (fail closed) |
| `isImageAddress(url)` | `http(s):`, `data:image/…`, `blob:`, or a path |
| `IMAGE_PATH` | What a written path or id may be: no spaces, quotes, braces, pipes, or backslashes, and not `js:` |
| `figureSources(text)` | Every image figure's `{ src, start, end }`, outside code (live figures left out) |
| `imageProblems(text, stateOf)`, `IMAGE_STATES` | The figures a Save shouldn't carry, from what `stateOf(src)` says (`{ state, message? }`): `pending`, `failed`, `local`, `missing`, each with its words |
| `imageProblemsText(list)` | Those as the Save refusal's sentence ("An image can’t be saved with the page: …") |

### print.js

The article on paper: one HTML document with its own print stylesheet. See [Printing and PDF](editor.md#printing-and-pdf).

| Export | |
|---|---|
| `printHTML(options)` | The paper document: `{ article, title?, lang?, settings?, page?, locale?, urls?, justify?, referencesNumbered?, runningHead?, pageNumbers?, notesHeading?, date?, author?, css?, articleClass? }`. Its sections each get a named page when the headers and footers need one. `css: false` leaves the stylesheet out (adopt `printCSS` yourself under a strict CSP) |
| `printCSS(options)` | The whole print stylesheet: `PRINT_CSS`, `BOX_CSS` and `PRINT_BOX_CSS`, the boxes' custom values (from `options.article`), then `@page` (size and margins, and the six header and footer slots of `settings.page` as margin boxes: `pageBoxCSS`) |
| `PRINT_CSS` | Its fixed part: paper typography for an article as `renderArticle` draws it |
| `PRINT_BOX_CSS` | Boxes on paper, after `BOX_CSS`: fills given back (light, box.js's print palette), titles spaced, floats kept floating on a page narrower than 36rem |
| `boxValueCSS(html)` | The boxes' custom values (`data-di-box-*`) as checked stylesheet rules, so they reach paper with no style attribute or script |
| `paperArticle(html, { notesHeading })` | An article's HTML made ready for paper, as text: break markers emptied, citation buttons made text, a box's style attribute dropped (its `data-di-box-*` values stay), footnotes headed "Notes" and put before the references |
| `pageSetup({ page, settings, locale })` | `{ size, width, height, margin: { top, right, bottom, left } }`, `size` in words (`Letter`, `Letter, landscape`, `11 × 13 in`) and the sides as the page lies: from `settings.page` (its size, or a `custom` one's `width` and `height`; its `orientation`; where it says more than `auto` and the paper's own margins), then `page`, then the locale (Letter in the US and Canada, A4 elsewhere) |
| `automaticPaper(setupFor)` | The Paper size setting's first choice in words, with the paper it gives: `Automatic (Letter)`. `setupFor(settings)` gives a page as `pageSetup` does |
| `PAPER` | The paper sizes by name (`a4`, `letter`, `legal`, `a5`): `{ name, width, height, margin }` |
| `turnedSetup(setup, orientation)`, `figureMost(setup)` | The same page the other way around when `orientation` isn't how it lies, else `null`; how tall a picture can be on a page, in millimeters |
| `turnedSheetsCSS(setup)` | Drawn sheets of sections that lie the other way (`di-sheet-turned`), as pages of their own size on paper |
| `turnedPrintCSS(setup, { mixed })` | For a landscape page, the rules that turn its drawn sheets a quarter to fill upright paper, where a browser (WebKit) ignores `@page { size }`; `''` for any other |
| `paperToChoose(setup, locale)` | The paper to choose in a print window that can't be told it, in words (`11 × 13 in`, `A5`); `''` when it is the locale's everyday paper |
| `textRoom(setup)` | The room a page (`pageSetup`'s) leaves inside its margins, in millimeters: `{ width, height }` |
| `shortPageCSS(setup)` | The rule that keeps pictures shorter than a short page; empty for a page with room |
| `SERIF` | The serif font stack (system fonts only) |
| `paperClass(options)` | The paper article's classes (`di-article di-paper`, then `di-refs-numbered`, `di-ragged`, and `articleClass`) |
| `runningTitle(options)` | What `{title}` reads in print: `runningHead` (false: nothing), else the title, shortened past 70 characters |

### numbering.js

| Export | |
|---|---|
| `numberDocument(body, settings, { figure, cite, names, boxes })` | Every number, as the preview draws them: `{ labels, numbers, byStart, equations, figures, tables, boxes, unlabeled, refs, footnotes, placement }`. Boxes aren't numbered: a labeled box's entry in `numbers` is its title, and `boxes` (the site's box presets) supplies titles that come from a preset |
| `placeDocument(text, settings, inCode, found)` | Where each figure, table, and footnote goes, the sections, the appendices, and the end in order |
| `findFootnotes(text, inCode)` | Defined footnotes the text refers to, numbered in order of first reference |
| `appendixStart(text, level, inCode)` | Where the appendices begin (the first "Appendix" heading), or null |
| `citePattern(keyword)` | The Cite block's pattern for a keyword (linear time) |
| `FIGURE_PATTERN` | The Figure block's tag pattern |
| `figureLabel(body)` | A figure's label from its tag body |
| `figureOptions(body)` | A figure tag's options, read the way numbering reads them |
| `codeFinder`, `codeRanges` | Re-exported from `code.js` |
| `CODE` | The old code pattern, kept for hosts that imported it (use `codeFinder`) |

### placement.js

Placement in HTML, after a Markdown renderer: markers, and moving its footnote list.

| Export | |
|---|---|
| `placeFootnotesHTML(html, footnotes, { mode, newPage, pageFoot })` | Footnotes at the end slot, by section, or inline, keeping numbers; `pageFoot` marks section notes that belong at each page's foot (`page_foot`) |
| `PAGE_FOOT_WORDS` | The screen-only line those notes carry (`.di-notes-said`, hidden in print) |
| `footnoteList(html)` | The renderer's footnote list and its items |
| `newPageHTML()`, `NEW_PAGE_WORDS` | The marker for a new page from the settings |
| `placeholderHTML(words, id)` | "[Figure 2 about here]" |
| `thumbnailHTML(words, id, src)` | A small copy linked to the figure at the end |

### crossref.js

| Export | |
|---|---|
| `LABEL` | The label pattern source (`kind:name`) |
| `REF_NAMES` | Default words: `Eq. n`, `Figure n`, `Table n`, and a box's title in quotes |
| `boxName(title)` | How `{ref box:…}` reads: `“Title”`, or `the box` |
| `findMath(text, inCode)` | Math, labels, and `{ref …}` in order, outside code |
| `numberLabels(items, settings, { sections })` | `{ numbers, byStart }` |
| `refText(label, numbers, names)` | How a reference reads, or null |
| `mathHTML(m, katex, { number, macros })` | MathML for one piece of math, or its source marked as an error |
| `checkCrossrefs(text, options)` | Problems: bad math, missing labels, duplicates |
| `documentNames`, `sectionStarts`, `resolveDocument` | Re-exported from `document.js` |

### code.js

CommonMark's rules for code. `fenceOpen(line)`, `fenceLine(line, fence)` (whether a line closes a fence),
`fenceMarks(lines)` (`'open' | 'code' | 'close' | null` per line), `fenceRanges(text)`, `codeRanges(text)` (fenced and
inline code, `[start, end)` pairs), and `codeFinder(text)` (`offset => boolean`, the editor's test for "in code").
`containerMarks(lines, fenced)` says, line by line, whether Markdown reads it inside a block quote or a list item
(`'quote' | 'list' | null`, lazy continuation lines included): block lines (`{box …}`) count only at the top level.

### merge.js

Prose-aware three-way merge and comparison. Design: [merging](merging.md).

| Export | |
|---|---|
| `merge3(base, mine, theirs, { within, maxWork, zones })` | `{ text, clean, conflicts, sources, spacing, simplified }`; `text` holds mine at each conflict |
| `resolve(result, choices)` | Settle conflicts (`'mine'`, `'theirs'`, `'base'`, `'both'`, or `{ text }`); adds `settled` |
| `revert(before, after, current, options)` | Undo one version's changes, keeping everything since |
| `compare(a, b, { maxWork })` | Blocks (`same`, `changed`, `del`, `ins`, `moved`, `moved-from`) with word parts |
| `checkAudience(base, mine, theirs, text, { zones })` | `{ ok, changes, unclear, problems, simplified }`: words whose readers would change |
| `CONFLICT_KINDS` | `edit`, `delete-edit`, `move`, `insert`, `audience`, with their headings |
| `AUDIENCE_REASONS` | Words for each `checkAudience` reason |
| `MERGE_LIMITS` | `{ maxWork, maxCharacters }` |
| `splitUnits(text)`, `tokenize(content)`, `sentencesOf(tokens)`, `alignUnits(A, B, budget)` | The steps: paragraphs, tokens (markers and math whole), sentences, alignment |

### words.js

`WORD` (the word pattern), `wordsOf(text)`, `countWords(text)`, `spaceless(text)`, `isWord(t)`,
`wordDelta(before, after)` (`{ added, removed }`), `similarity(x, y)`, `similar(x, y)`, `budgetOf(max)`, and
`myers(a, b, budget)` (a bounded alignment).

### wordcount.js

Counting for Tools → Count… and the status line, with no DOM, for servers and builds too.

| Export | |
|---|---|
| `wordCount(text, settings)` | Words, characters, and paragraphs, by part, plus `things` (figures, tables, equations, citations, footnotes, cross-references) |
| `wordCountLine(text, settings)` | The status line's words text, with the limit ("4,212 / 4,000 words") |
| `wordsIn(text)` | Words in a plain stretch of text, by Count's rules |
| `citationWords(cue)`, `citationWorks(text)` | A citation's words when citations count; the distinct works cited |
| `formatCount(n)` | A number as the dialog shows it |
| `PARTS`, `THINGS` | The parts and the things counted, in order |

### limits.js

Limits in words, characters, characters without spaces, paragraphs, and pages (an estimate), for the limit meter and
Count, with no DOM. Each counts by the What counts rules (`wordCount`'s result).

| Export | |
|---|---|
| `limitStatus(result, settings, from)` | `{ limits, closest, percent, level }`: each limit set (`{ unit, one, many, limit, count, ratio, percent, level, from, estimate, wordsPerPage? }`), the fullest, its percent, and `'none'`, `'ok'`, `'near'`, or `'over'`. `from` is `describeDocument`'s |
| `documentLimits(settings, from)` | The limits set (above 0): `[{ unit, limit, from }]` |
| `meterText(status)`, `meterLines(status)` | The meter's words ("3,240 of 4,000 words (81%), set by the site; and 18,200 of 25,000 characters (72%)."), whole or as the tooltip's lines |
| `limitPhrase(limit, { from })` | One limit in words; pages read "about 6.5 of 10 pages" |
| `limitsNote(status)` | Count's line: "Limits: 4,000 words, set by the site; 10 pages (estimated)." or "No limits." |
| `limitCrossing(state, status, slack)` | What to say as the fullest limit passes 90% and 100%: `{ state, say }`, `say` `'near'`, `'over'`, or `null`, once each until the text drops back by `slack` (0.02) |
| `limitLevel(ratio)`, `limitPercent(ratio)` | `'ok'`, `'near'` (90% or more), or `'over'` (past 100%); a whole percent that never rounds across the limit |
| `pagesEstimate(words, wordsPerPage)` | Pages, to one decimal place, at `wordsPerPage` (default `WORDS_PER_PAGE`, 500) |
| `LIMIT_UNITS`, `LIMIT_FROM`, `WORDS_PER_PAGE`, `NEAR` | The units in order; how each layer reads ("set by the site"); 500; 0.9 |

### tables.js

| Export | |
|---|---|
| `parseTable(md)`, `writeTable({ header, align, rows })` | A Markdown table, read and written |
| `splitRow(line)`, `DELIM` | One row's cells; the delimiter-row pattern |
| `parsePastedGrid(text)`, `pastedTable(text)` | Cells pasted from a spreadsheet, as rows or as a Markdown table |
| `TABLE_OPEN`, `parseTableOptions(line)`, `writeTableOptions(options)`, `writeTableBlock(options, table)` | The `{table …}` … `{/table}` wrapper |
| `findTables(text)`, `tableAt(text, pos)` | Every table, or the one at an offset |
| `tableSummary(table, options, number, plain, word)` | What a table's chip says |
| `TABLE_LABEL`, `TABLE_STYLES`, `isNumbered(t)`, `numberTables(tables)`, `suggestLabel(title, taken)` | Labels, styles, and numbering |

### breaks.js

| Export | |
|---|---|
| `BREAK`, `KINDS`, `STARTS`, `MAX_COLUMNS`, `knownKind(type)` | The `{break …}` grammar |
| `FIRST_PAGE_CHOICES` | A section break's `first_page:` values (`same`, `no_header`, `blank`), each `{ id, words, label }`; `findBreaks` gives it as `firstPage`, and `breakHTML` as `data-di-first-page` |
| `parseBreak(kind, text)`, `findBreaks(text, inCode)`, `writeBreak(b, was)` | Read and write breaks (unknown options kept) |
| `ORIENTATIONS` | Which way a section's pages can lie: `[{ id, label }]` |
| `breakLabel(b)`, `lineWords(b)` (a line's own look in words), `breakHTML(b)`, `breakChip(b)`, `columnsOpen(n, { gap, divider, lineWidth, lineStyle, lineColor, balance })`, `COLUMNS_CLOSE` | How a break is named and drawn |
| `breakInsert(value, start, end, line)`, `breakDeletion(value, b)` | The edits Insert → Break and Delete make |
| `afterFloat(text, at, floatEnds)` | Whether `at` is just after a floated figure or box (only spaces and line endings since one of `floatEnds`, and no `{break wrap}` next), where the context menu offers Stop wrapping here |
| `headingClears(text, level, inCode)`, `CLEAR_HTML`, `WRAP_HTML` | Where floats stop by themselves (the start of each top-level `#` heading of `level` or above, the document's `layout.clear_at`), the empty `<div class="di-clear">` put before such a heading when a float comes before it, and the empty, unannounced `<div class="di-break-wrap">` a `{break wrap}` line renders as (`breakHTML` returns it) |
| `openBreak(editor, found)` | The Break dialog (internal) |

`findBreaks` leaves out `{break line …}`: a line break, which spaces.js reads.

### spaces.js

Spaces and line breaks ([the data contract](data-contract.md#spaces-and-line-breaks-061)): the literal characters
U+00A0, U+2009, U+202F, U+00AD, and U+2011; `{space …}`; and line breaks (a backslash, two or more spaces, or
`{break line …}`, with the space after it). Pure; Node and the browser alike. Nothing here rewrites text except
`writeSpace` and `writeLineBreak`, which the dialogs use.

| Export | |
|---|---|
| `SPACE`, `BREAK_LINE`, `NOBREAK` | The patterns: `{space}`, `{space 3}`, `{space 2em nobreak}` (options after `\|`); `{break line}`, `{break line 2}`, `{break line 12pt}` anywhere in a line; and the word `nobreak` |
| `MAX_SPACES` (24), `MAX_EM` (12), `MAX_LINES` (6), `MAX_PT` (72), `MAX_VEM` (6) | The largest amounts: spaces, em wide; a line break's spacing in lines (quarters, from 1), points, and em (quarters) |
| `LINE_SPACINGS` | The Line break dialog's one-click choices, `{ id, amount, label, hint }`: Single, 1.5, Double |
| `TYPO_CHARS`, `TYPO_KINDS`, `SPACE_KINDS`, `HYPHEN_KINDS` | The literal characters (`{ kind, words, name }` by character); every chip kind; the kinds the Space dialog and the Hyphen dialog open for (the line break has its own) |
| `SPECIAL_INSERTS` | Insert ▸ Special character ▸, in order: `{ id, label, text }` (the soft and non-breaking hyphens) |
| `spaceWidth(words)`, `findSpaces(text, inCode)`, `spaceChars(s)`, `spaceHTML(s)` | A space's words read (`{ count }` or `{ em }`, `keep`, and `problem`), every `{space …}` outside code, its characters (no-break spaces and a zero-width space, or em, en, and four-per-em spaces; kept together without the zero-width space, or with word joiners), and its `<span class="di-space" data-di-space="2em">` |
| `lineAmount(amount)`, `findBreakLines(text, inCode)`, `gapClass(b)`, `lineBreakHTML(b)`, `LINE_BREAK_CSS` | A line break's amount (`{ lines }`, `{ pt }`, `{ em }`, or `{ lines: 1, problem }`), every `{break line …}` (`alone`: between paragraphs), its gap class (`di-gap-l4`: four quarter lines added; `di-gap-p12`; `di-gap-e4`; none for single), its `<br>` and gap span (alone, a `<div>`), and the class rules (in editor.css, print, Pages, and the HTML export too) |
| `findLineBreaks(text, inCode)` | Every line break, `{ start, end, form }` (`backslash`, `spaces`, or `tag`, with its amount) |
| `findTypoChars(text, inCode)`, `typographicChips(text, inCode)`, `typographicMarks(text, inCode)`, `lineWords(b)` | The literal characters (a run as one), every chip Tidy view shows for them all (each with its `explain`), the same as marks for the text shown as written, and a line break's amount in words ("double", "12pt") |
| `spacesToText(markdown)`, `stripSpaces(markdown)` | A host's helpers: `{space}` as its characters, a single `{break line}` as Markdown's backslash, and one with space after it as its HTML, for any Markdown renderer; or all stripped |
| `spaceSetting(found)`, `writeSpace(s, raw)`, `checkSpace(s)` | The Space dialog's setting from what's written (`{ unit: 'spaces'\|'em'\|'thin', number, keep }`), what a setting writes (U+00A0 for one space kept together, thin spaces as characters, else `{space …}`, options kept; `{ text }` or `{ problem }`), and a setting checked |
| `lineSetting(found)`, `lineAmountOf(s)`, `writeLineBreak(text, found, amount)` | The Line break dialog's setting (`{ choice, number, unit }`), its amount as written, and what a new amount writes, `{ start, end, text }` (single keeps a backslash or spaces as typed; options kept) |

### space-dialog.js

The Space, Line break, and Hyphen dialogs (internal): `openSpaceDialog(editor, { found })` (an amount in spaces, em,
or thin spaces, and Keep words together), `openLineBreakDialog(editor, { found })` (Single, 1.5, Double, or a custom
amount in lines, points, or em), and `openHyphenDialog(editor, { found })` (soft or non-breaking); with no `found`, the
first two insert a new one. Each has Delete for a chip. `shown(text)` names the invisible characters in What it
writes; `SPACE_UNITS`, `LINE_UNITS`, and `HYPHENS` are their choices. `frame(editor, options)`
(`{ name, title, found, body, removeLabel }`) is what they, and the Link dialog, are built in: the heading, What it writes, the problem line, and the
buttons.

### links.js and link-dialog.js

Markdown's inline links as chips ([editor.md](editor.md#tidy-view)), pure. `findLinks(text, { skip })` →
`[{ start, end, open, words, close, dest, titleAt, address, title, raw }]`: every `[words](address "title")` with an
address, by CommonMark's rules, each part a `{ start, end }`; `skip` is stretches read as something else (`{ start, end }`:
citations, figures, math, tables), and code, HTML, and `{…}` markers are found here. `linkAt(links, a, z)`: the one a
selection is in. `linkChips(text, links)`: Tidy view's two chips for each (`link-open` for `[`, `link` for the rest), each
naming the other's stretch as `pair`. `isAddress(a)`: not empty, and more than `https://`. `writeAddress(address, angle)`:
an address as Markdown writes it. `writeLinkEnd(link, { address, title })`: the `](address "title")` with only what
changed written again. Imports `code.js` and `explain.js`: copy all three. `openLinkDialog(editor, link)` (internal) is
the dialog.

### access.js

`{access …}` passages by the app's conditions (data contract, "Access conditions"): the one module that reads,
writes, and evaluates them, used by `renderArticle`, `printDocument`, the preview, Print, Pages, export, counts, and
downloads. Pure. The shared cases are in `test/fixtures/access-cases.json` ([access-cases.md](access-cases.md)).

| Export | |
|---|---|
| `TAG`, `RESERVED`, `ACCESS_FORMS`, `CONCEAL_KINDS` | `'access'`; `case`, `otherwise`, `end`; the forms a host can accept; the concealment kinds (and `field:<name>`) |
| `accessCatalog(host)` | The app's declaration made safe to read: `{ conditions: Map, defaultCondition, forms: Set \| null, problems, declared }` (`problems`: unknown concealment kinds, bad ids, a default that isn't a value) |
| `parseSelector(src)`, `selectorText(terms)`, `selectorWords(terms, host)` | A selector (`audience:reviewer,editor medium:print`, or bare `members, studio`) as terms, back as written, and in words with the app's labels |
| `hasAccess(text)` | Cheap test: any passage, earlier spelling, or near miss |
| `parseAccess(text)` | Every passage and every problem of syntax alone (no host), as merges' zones use |
| `findAccess(text, host)` | `{ items, problems, catalog }`: every passage, its selectors bound to the app's conditions (`bound`), and every problem (located, with a `code`; an earlier spelling carries `rewrite`). An item with a problem is `bad` |
| `readerContext(context, host)` | A reader's values made safe: `{ values: Map, problems, missing }` (declared defaults fill gaps) |
| `selectorMatches(bound, ctx)`, `accessChoice(item, ctx, cat)`, `explainMatch(item, context, host)` | The evaluator: AND across conditions, OR within one; which case (first match) or option a reader gets; and why, in one sentence |
| `concealFor(context, host)` | What a reader's copy conceals: every `conceal` of every value they have (a Set) |
| `resolveAccess(text, context, host, options)`, `accessText(text, context, host)` | The copy for a reader: `{ text, problems, matches, segments, conceal }`, or the text (throws `AccessError` on any problem). A passage with a problem is left out for every reader. Each match's `choice.because` is its reason in a few words ("audience is Reviewer"). `options.marks` (the editor's preview only): each chosen wording between two tokens, with `shown` listing each one's `because` |
| `sourceOffset(segments, pos, end)` | A position in a copy as a position in the source |
| `accessCopy(text, context, host)`, `accessCopyText(text, context, host)` | A whole page as a file for a reader: front matter left out, comments taken out, then the passages chosen. The editor's Download this copy and `editor.accessText` use it |
| `AccessError` | Its `problems`: `{ code, start, end, line, column, message }` (`line` 0 and `where` for the catalog or the context) |
| `accessZones(text)` | The `zones` option for merges, from the syntax alone |
| `documentValuesIn(frontMatter)`, `withDocumentValues(host, frontMatter)`, `addDocumentValue(frontMatter, condition, value)` | Document values (`access.documentValues: true`): read a document's `access:` front matter, add its values to the app's declaration (each marked `document: true`; a new condition is a `catalog` problem), and write one more value (the chip's one-click fix) |
| `readInline(text, at)`, `writeInline(values, was)` (quoted; a natural `was` stays natural), `writeNatural(values, was)` (the natural form, which Insert → Access… writes), `naturalValue(v)`, `writeBlock({ cases, otherwise, form })`, `quoteValue(v)`, `needsBlock(s)` | Read and write passages; unchanged options kept as written |
| `writeAlternative(selector, otherText, selectedText)`, `describePassage(item, text)` | Wording for one selector and everyone else (the check's fixes); a passage as the Access dialog edits it |
| `accessChips(text, found)` | Tidy view's chips, naming the condition and values, with `explain` sentences: an inline passage's syntax only (`access-syntax`, fixed), its wordings left as text and an escape in them a small `access-escape` chip; a block's marker lines (`access`); a natural inline passage's markers (`access-syntax`). A chip with a problem of its own has `bad`, `problem`, and `fix` (`{ label, start, end, replace }` for a typo, `{ label, addValues }` for a value the document may add) |

### reveals.js

Tools → Check anonymity…: rules, no AI.

| Export | |
|---|---|
| `checkReveals(text, { context, host, identity, frontMatter, works, keyword, findings })` | What the copy for `context` may still reveal: `{ revision, conceal, findings: [{ rule, start, end, text, message, fix, revision }], copy }`. Names and identity terms, self-citations (flagged, never given a fix), phrases, sections, sites, and front-matter fields run only for a copy that conceals `authors` (or that field) |
| `revealsToCheck(text, { host, identity, frontMatter, works, keyword })` | Whether any copy the app offers has something to check, and why: `'app'`, `'passage'`, `'names'` (writers concealed, no name known), `'found'`, or `null`, when the menu item is grayed out |
| `writersOf({ frontMatter, identity })` | Every writer the check knows by name, `[{ full, family }]` |
| `hostFindings(list, { segments, source }, revision)` | The app's findings (offsets in the copy) made safe and located in the source, bound to `revision` |
| `accessRevision(text, context)` | The fingerprint findings are bound to: a stale one is dropped, never applied elsewhere |
| `concealingSelector(context, host)` | The selector a one-click fix writes (each condition whose chosen value conceals something) |
| `REVEAL_RULES` | The rules and their headings, in order |
| `applyFix(text, finding)` | A finding's one-click fix: `{ text, start, end }`, or `null` when the text there changed |
| `personNames(list)`, `namesFromFrontMatter(values)` | Names as `{ full, family }` |

### sensitive.js

Names and topics the app asks to keep private (the `sensitive` option), for the same check. Pure.

| Export | |
|---|---|
| `readSensitive(list)` | The app's list made safe, malformed entries left out: `[{ kind, label, use, note, needles }]` |
| `sensitiveFindings(text, entries, { frontMatter })` | Every place in the text as written, every passage included, and in front matter kept beside it: `[{ rule, start, end, text, message, fix, id, careful, where }]`. `rule` is `sensitive-name` or `sensitive-topic`; an address with any of the words in it is one finding, the whole address, whose `fix` is `{ kind: 'unlink', start, end, was, replace }` (the link taken out, its words kept) for a Markdown link that can be removed safely; `fix` is null in any other address, a tag, file name, math, code, label, HTML comment, or front matter (`where`); `careful`: the word may be an ordinary one |
| `sensitiveFix(text, start, end, words)` | A fix that puts `words` over the place, for everyone |
| `holdsSensitive(text, entries)` | Whether a text has any of them: for what must not be kept elsewhere |
| `isSensitive(finding)` | Whether a finding is one of these |
| `WITHHELD` | What a match reads when the app gives no words: `[withheld]` |

### box.js

Boxes, `{box …}` … `{box end}` ([the data contract](data-contract.md#boxes-060)). Pure; Node, a Worker, and
the browser alike.

| Export | |
|---|---|
| `TAG`, `BOX_LABEL`, `BOX_OPTIONS`, `BOX_END`, `BOX_CLOSE` | The tag word, the label pattern (`box:name`), the options a box reads, the end line, and the HTML that closes a box |
| `FILLS`, `COLORS`, `BORDERS`, `STYLES`, `SIZES`, `FLOATS`, `ALIGNS` | The words each option accepts (`FILLS` and `COLORS` are `{ id, label }`) |
| `PRESETS`, `boxPresets(...extras)` | The built-in presets (sidebar, note, warning, read-aloud), and those in force with a site's added (`window.DRAFT_BOXES`, the `boxes` option), each value checked: `{ presets, problems }` |
| `safeColor(v)`, `checkBoxOption(key, value)` | The checks: a CSS color this lets through (hex, `rgb()`, `hsl()`, `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()`, `color()`, named), or null; one option's `{ ok, value, css?, message? }` |
| `splitSegments(body)`, `decodeValue(raw)`, `encodeValue(v)` | The tag language's pieces, quoting, and escaping, as a box reads and writes them |
| `readBoxLine(line)`, `hasBoxes(text)`, `findBoxes(text, { presets })`, `boxAt(text, pos, options)` | Read a box line; every box and every problem (located by line and column); the box at an offset |
| `resolveBox(opener, presets)` | What a box looks like, its preset's settings under its own |
| `writeBoxOpen(was, changes)` | The opener with only `changes` made (unknown options, spelling, quoting, and separators kept); byte for byte with none |
| `boxInsert(value, start, end, opener, { asIs, close })`, `boxUnwrap(value, b)` | The edits Insert → Box (around the selected lines; in a block quote or a list, around the whole of it, with `around` saying which) and Remove the box (its text stays) make; `close` is the end line (`BOX_END`; align.js passes `ALIGN_END`) |
| `containerAround(value, start, end)` | The block quote or list a cursor or selection is in, `{ kind, start, end }`, or null at the top level |
| `boxClasses(box)`, `boxStyleVars(box)`, `boxOpenHTML(box, { id, titleHTML })` | How a box is drawn: its classes, its custom values as `--di-box-*` properties, and its opening HTML |
| `applyBoxStyles(root)` | Sets each box's checked custom values through the CSSOM (allowed under a strict security policy); call it where the article's HTML went |
| `BOX_CSS` | The box rules of `editor.css`, for a page or export that doesn't load it |
| `boxLabel(box)`, `boxChips(b, plain)` | What a box is called; Tidy view's two chips |

### align.js

Aligned text, `{align left|center|right}` … `{align end}` ([the data contract](data-contract.md#aligned-text-070)).
Pure; Node, a Worker, and the browser alike.

| Export | |
|---|---|
| `TAG`, `SIDES`, `ALIGN_END`, `ALIGN_CLOSE` | The tag word; the sides (`{ id, label, said }`: `left`, `center` "Center" "centered", `right`); the end line; the HTML that closes a block (`</div>`) |
| `readAlignLine(line)`, `hasAligns(text)` | Read one line (`{ type: 'open' \| 'end', head, side, options, problems }`; `side` is `''` for a head it doesn't know, which is kept and reported; every option kept); whether a text may have any |
| `findAligns(text, { boxes })`, `alignAt(text, pos, options)` | Every block (`{ start, end, side, open, close, inner }`) and every problem (located by line and column): not nested, at the top level, outside code, and, given the text's boxes (findBoxes), never across a box's edge; the block at an offset |
| `writeAlignOpen(was, side)` | The opening line with only its side changed (options and spacing kept); a new `{align center}` with no `was` |
| `alignInsert(value, start, end, side)`, `alignUnwrap(value, a)` | The edits Align makes (around the selected lines, or the cursor's paragraph; in a quote or a list, around the whole of it) and taking a block away (its text stays) |
| `alignRemove(value, a)` | No alignment: both lines taken away, the text between kept as written, as one replacement `{ start, end, text, map }` (`map(offset)`: where an offset in the old text is now) |
| `alignClasses(a)`, `alignOpenHTML(a)` | How a block is drawn: `di-align` and `di-align-<side>` (none for a side it doesn't know), and `<div class="di-align di-align-center">` |
| `ALIGN_CSS` | The aligned-text rules of `editor.css` (screen and paper), for a page, an export, print, or Pages layout that doesn't load it |
| `alignLabel(a)`, `alignChips(a)` | What a block is called ("Align: center"); Tidy view's two chips (`align`, `align-end`) |

### access-summary.js

Who reads which words on a page (Tools → Access summary…). It only reads. Pure.

| Export | |
|---|---|
| `accessSummary(text, host, chips)` | `{ broken: [{ line, start, end, raw, problems: [{ message, line, fixes }] }], passages: [{ line, start, end, kind, readers: [{ who, words, never }], first }] }`: what no copy can read (the declaration's own problems first, `line` 0), then each passage in order. `words` is `''` where they are left out; `never`: an earlier case takes all its readers; `first`: a reader can fit two cases. `chips`: Tidy view's, for the whole text, so wording reads as words |
| `hasSummary(text, host)` | Whether there is a passage or a problem to show (the menu item's state) |
| `readersOf(bound, host)` | Who a case is for, in the app's labels: "Reviewer or Editor, and Print" |
| `readableWording(text, chips, max)`, `WORDING_LENGTH` | Wording as words: chips as their labels, Markdown taken out, on one line, cut at `max` (60; the summary's is 110). The preview control's "Wording in this copy" uses it too |
| `readerSays(reader)`, `summaryLine(summary)`, `FIRST_NOTE`, `REPORT_NOTE` | The dialog's words: a reader's line, the sentence at the top, and its two notes |
| `summaryReport(summary, { title, date })` | The summary for [report.js](#reportjs) |

### anonymity.js

The anonymity check's list and its OKs, for the dialog and the mark in the preview control. Pure.

| Export | |
|---|---|
| `anonymityCopies(host)` | The copies that hide the writers, or a field: `[{ id: 'audience:reviewer', condition, value, label }]` |
| `checkCopy(text, copy, view, options)` | Every place to look at for a copy (`null`: the one previewed), for all the other conditions' values: `{ findings, unnamed, hides }`; each finding is `checkReveals`' with an `id`, and `here` when only the copy previewed has it |
| `anonymityStatus(text, copy, view, options, oks)` | The mark's counts: `{ total, left, unnamed }` |
| `findingId(text, finding, copyId)`, `around(text, finding, n)` | An id that holds through edits elsewhere; the words before and after a place, as everyone else reads them |
| `readOks(text)`, `setOks(text, findings, on, { copy, by, at, hide })`, `OK_KEY` | The places marked OK, from and to the comments' store (`hide(words)`: words that must not be kept there): `{ text }` or `{ error }` |
| `suggested(finding)`, `withWords(finding, words, text)` | What a fix gives the copy to read; the finding with other words (`''` leaves the place out) |
| `fixAll(text, findings)`, `locateEdit(text, edit)` | Fixes as one change, `{ start, end, replace, edits }`, or `null` when the text changed; where a fix is now, to take it back |
| `follow(edit, change)` | Keeps an earlier fix's place, in place, after one more change `{ start, was, now, inner? }`, inside a removed link's words too |
| `span(was, now)`, `undoLog(editor, log)`, `putOks(text, oks)` | For Cancel: where two texts differ, as one stretch; a run's changes taken back, last first, with what was typed between them left; the OKs put back as they were |
| `RULE_NAMES`, `mustFix(finding)` | Each rule in a word or two; whether it can't be marked OK |

### comments.js

Comments, `{comment id:…}` … `{comment end | id:…}` in the text and `{comment threads}` … `{comment end}` at its end
([the data contract](data-contract.md#comments-060)). Never published. Pure; Node, a Worker, and the browser
alike.

| Export | |
|---|---|
| `TAG`, `STORE`, `STORE_OPEN`, `STORE_CLOSE`, `COMMENT_ID` | The tag word, the store's head (`threads`), its opener and end lines, and the id pattern |
| `readCommentTag(raw)`, `hasComments(text)` | Read one comment tag (`{ type: 'open' \| 'end' \| 'point' \| 'store' \| 'unknown', id, options, problems }`, every option kept); whether a text may have any |
| `findComments(text)`, `threadOf(text, id)`, `commentsAt(text, pos)` | Every anchor (paired by id), thread, the store, and every problem (located); one thread; the anchors around an offset, innermost first |
| `parseStore(json)`, `formatStore(data)` | The store's JSON read (`{ data, error }`) and written (one message per line, braces escaped, keys kept in order) |
| `splitStore(text)` | `{ body, store }`: the store lifted off the end, byte for byte (the editor keeps it out of the text box) |
| `stripComments(text)`, `blankComments(text)` | The text with every comment taken out (an unclosed store to the end: fails closed); the same with comments made spaces, offsets kept |
| `commentLeaks(output, source)`, `assertNoComments(output, source)`, `CommentLeakError` | What of the comments shows in an output (a tag, the store, the editor's marks, a message); throw if anything does |
| `commentPlaceholders(text)`, `commentMarkHTML(html, marks)` | The editor preview's anchors: placeholders through the Markdown renderer, then empty marker spans |
| `OK_KEY`, `isOkEntry(id, data)` | The store's one entry that isn't a thread (`anonymity-ok`), and whether an entry is it |
| `newCommentId(text, random)`, `commentOpen(id)`, `commentClose(id)`, `commentPoint(id)`, `stamp(date)` | A new unique id (`k3x9`), the three anchor tags, and an instant as the store writes it |
| `commentInsert(text, start, end, id)`, `applyEdits(text, edits)` | Where a new comment's anchors go (never inside a tag, code, or math, never before a heading's `#`) |
| `addComment(text, { start, end, by, text, at?, id?, tags? })`, `replyTo(text, id, { by, text, at? })`, `setResolved(text, id, resolved, { by, at? })`, `deleteThread(text, id)` | The changes the dialogs make: `{ text }` (and `id`), or `{ error }`. `by` is a name or an actor (`{ id, name }`) |
| `setTag(text, id, tag, on)`, `URGENT` | A thread's tag on or off, its other tags kept in order (`{ text }` or `{ error }`); `'urgent'`, the one the dialogs offer |
| `parseMessage(text)`, `messagePlain(text)`, `safeLink(href)` | A message's safe Markdown subset as a tree (paragraphs of `text`, `br`, `code`, `em`, `strong`, `link` nodes; nothing else); its words without marks; a link's address if it is absolute http or https, else `''` |
| `writeStore(text, data)` | The store set to `data`, in place, or added at the end, or removed when empty; throws on a store that can't be read |
| `mergeStores(base, mine, theirs)`, `separateStores(base, mine, theirs)` | Thread-by-thread, message-by-message merging (`merge3` uses it) |
| `storeless(text)`, `threadChanges(before, after)`, `threadChangesText(list)`, `anchorChip(raw)` | For comparing versions: the text without its threads block (`{ text, data, error }`; a block that can't be read is left in); what happened to the threads, thread by thread and message by message, in words (`[{ id, kind, text, detail? }]`, `kind` one of `new`, `reply`, `removed-message`, `resolved`, `reopened`, `tag`, `unanchored`, `anchored`, `words`, `deleted`, `unreadable`: "Comment k3x9: Jun Park replied", "New comment by Mara Ellison on “masks were carved”"); that list in a line ("2 comment changes"); an anchor as a chip (`{ kind: 'start' \| 'end' \| 'point', id }` or null) |
| `threadSummary(t, n)` (Markdown marks left out), `quoteOf(text, anchor, n)`, `whenText(at)`, `countText(threads)`, `commentsReport(text, { title, date, resolved })` | Words for people, and the comments as a report.js report |

### comment-notes.js

Annotated (View → Layout): comments beside each page, with a line to their words; and the same on paper.

| Export | What it does |
|---|---|
| `stackNotes(notes, { gap, top, bottom })` | Where each note goes: `notes` is `[{ at, height }]` in order, `at` the top of its words; returns each top, moved only as far as it must be so that no two overlap. With `bottom`, notes that would pass it move up, never above `top` |
| `shownIds(root)` | The threads whose words are highlighted in `root`: `[{ id, mark }]`, in the order of the page. What a copy hides has no highlight, so it has no note |
| `noteNode(bridge, thread, { full, number })` | A thread as a note. On the screen, a long thread is shortened and has a Reply button; `full` has every word and no button |
| `notePages(into, bridge, thread)` | Puts notes beside printed pages, each numbered as its words are, with what doesn't fit on a page of its own after it. Returns how many threads are on the paper |
| `frameSheets(into, share)`, `unframeSheets(into)`, `NOTES_SHARE` | Put each `.di-sheet` in `into` on paper of its own size (`.di-noted`), made smaller to leave `share` of the width for notes (`NOTES_SHARE` by default), and put them back |
| `linePath(from, edge, to)`, `linesNode(doc)`, `drawLines(svg, lines)` | The line from a comment's words to its note (an SVG path: along under the words to the page's edge, then across); the drawing for them, hidden from screen readers; and the lines put in it, `[{ id, d, urgent }]` |
| `notedCSS(setup)`, `notePrintCSS(setup)` | The framed pages' look, and the notes' look on paper |

### people.js

Who wrote a comment, for its avatar. Pure.

| Export | |
|---|---|
| `personOf(who, people, actor)` | `{ name, initials, color, avatar, kind, model }` for a name or an actor, looked up in `people` (an object keyed by id or name, or a function given `{ id, name, kind }`); `color` is an index unless the host gave a CSS color |
| `initialsOf(name)`, `colorIndex(name)`, `AVATAR_COLORS` | "Mara Ellison" → "ME"; the name's color, 0–7, the same every time; how many there are (`di-avatar-c0` … `c7`) |
| `avatarURL(url)` | The address if it may go in an `<img>` (`http(s):`, a path, `blob:`, `data:image/…`), else `''` |
| `attributeComment({ by, text }, rules, people)` | Who an imported comment is from, by the host's rules (the `import` option's `commenters`): `{ by, text, actor? }`. `rules.aliases` maps a name as the file writes it (case aside) to a person id; `rules.prefixes` maps the start of the words (`'XY:'`) to a person id, and the prefix leaves the words (a prefix wins over an alias; the longest prefix first). The name is the person's in `people`, else the id; `actor` is `{ id, kind: 'human' }`. No rule matched: the message as it was |

### frontmatter.js and yaml.js

`splitFrontMatter(text)` → `{ frontMatter, body }`; `joinFrontMatter({ frontMatter, body })` is its exact inverse.
`readYaml(text, { maps })`, `writeYaml(text, changes)` (only changed keys' lines touched), `readFrontMatter(fm)`, and
`writeFrontMatter(fm, changes)`.

### markdown-extras.js

`markdownExtras(marked)`: a marked extension for footnotes, `^superscript^`, `~subscript~`, and `++underline++` (drawn as
`<u>`; `UNDERLINE` is its pattern: not after a letter or digit, no space just inside). `liftFootnotes(markdown)`
takes footnote definitions out of the text (used by it). `findFootnotes(markdown)` → `{ refs, defs }`: every footnote
reference and definition marker, numbered as the preview numbers them (code, escapes, and link addresses left alone);
`footnoteChips(markdown)`: Tidy view's chips for them. Imports `code.js`: copy both.

### docx.js and omml.js

`docxToMarkdown(bytes, { parseXML, mediaPath, comments, suggestions })` → `{ markdown, review, probable, media, notes,
carried, equations, boxes, comments, suggestions, styles, title, subtitle, titleBlock }` from a `.docx` (Word's, Google
Docs', LibreOffice's). `comments`: `'notes'` (default; the file's comments listed in `comments`, nothing in the text) or
`'threads'` (comment anchors and `{comment threads}`, as #143's `comments.js` writes them). `suggestions` (tracked
changes): `'reject'` (default), `'accept'`, or `'comments'` (with `comments: 'threads'`); every one is listed in
`suggestions` either way (`{ kind: 'insert'|'delete'|'replace', by, at, text, was, context }`). `boxes`: bordered
paragraphs and one-cell tables, proposed (`{ text, from: 'border'|'table', options, title, titleText }`), never made.
`styles`: paragraph styles it doesn't know (`{ name, count, example }`). `titleBlock`: the Title (and Subtitle) lines at
the top of `markdown`, for a host to move to its title field. `formatThreads(data)`: the threads' JSON as `comments.js`
writes it. `UNKNOWN_RESOLVER`: who resolved an imported thread (`{ by: 'Unknown', at: '', actor: { kind: 'system' },
imported: true }`; a file says a thread is done, not who closed it or when). Underlining comes in as `++…++`, a table
of contents is left out, a link to a heading becomes `[text](#slug)`, and a picture gets `width:NN%` (its size in the
file, a share of its column) and, floating with text wrapped, `align:` and `wrap:yes`. `unzip(bytes)`; `quoteValue(v)`. `ommlToLatex(node, unknown)` (Word equations), `tidyLatex(s)`, and `text(s)`.

### docx-export.js and mathml.js

`articleToDocx(text, options)` → a promise of `{ bytes, lost, title, counts }`: an article as a Word file, for Node, a
Worker, or a page (no window or document). `lost`: what Word doesn't get as it was, `[{ kind, what, count, items? }]`
(`what` in plain words that go after the count; `items` names some of them; empty when nothing is lost). `counts`:
`{ images, notes, equations, tables }`. Options are `renderArticle`'s (`render`, `components`, `works`, `citations`,
`math`, `mathMacros`, `refNames`, `boxes`, `blocks`, `images`, `imageURL`, `figures`, `access`, `conditions`), and:
`document` (the settings; default, the front matter's `document:`), `image({ src, svg, alt })` (a picture's bytes, or
`{ bytes }`, or null; PNG, JPEG, GIF, or BMP; may be async; without it every picture is its description), `title` (when
the article names none: for headers and the file's properties), `author` (who `{author}` is in headers when the front
matter names no one; never in the properties), `page`, `locale`, `lang`, `date`, `runningHead`, `pageNumbers`,
`referencesNumbered` (as File → Print takes them), `notes` (`'footnotes'` or `'endnotes'`; default by
`placement.footnotes`), `at` (a `Date`: when the file says it was made), and `from` (`{ renderArticle,
concealFrontMatter }`, if you have them loaded). Comments never go in. It throws an `AccessError` when an access passage
can't be read, and a `CommentLeakError` if a comment's words would be in the file.

`htmlToDocx(html, options)`: the same from HTML `renderArticle` has made, with `settings`, `title`, `subtitle`, `byline`,
and `values` (`{ title, date, author }`) given; it takes out nothing private, so prefer `articleToDocx`. `DOCX_TYPE`: the
media type. `zip(files)`: a zip of `[name, string or bytes]` entries. `pictureInfo(bytes)`: `{ ext, type, width, height }`,
or null for a format Word can't show. `mathmlToOmml(math)`: a MathML tree (`{ tag, attrs, children }`, `{ text }`) as Word
math; it throws a `MathError` for an equation it can't write whole.

### gdocs-html.js

Google Docs' HTML (the clipboard's, with `docs-internal-guid-`, or Drive's `text/html` export) to Markdown, with its
own small HTML reader (no DOM, nothing run). `isGoogleDocsHTML(html)`: whether to convert (not Sheets, not other pages).
`googleDocsToMarkdown(html)` → `{ markdown, images: [{ src, alt }], comments: string[], notes, review }`.
`readHTML(html)` → a small tree (`{ tag, attrs, children }`, `{ text }`).

### import-review.js

What the import review proposes besides captions. `proposeBoxes(text, { seed, left })` → the proposed boxes still in
the text, outside any box (`{ key, start, end, text, options, title, titleText, from }`); `boxFor(item, { as, title })`
→ `{ insert, opener }`; `applyBox(text, item, choice)` → `{ text, start, end, insert }` (`as: 'box'` or `'table'`).
`importNotes(result, { commentsInText })` → `{ comments, styles, lost, empty }`: what the review lists (the editor
adds `title`, an offer of the file's Title when the page's was already filled). Groups, so a look is decided once:
`boxSignature(item)` (where it came from, border width, style, and color, and fill, as a key), `describeLook(options)`
("thin dotted border, fill #efefef"), `groupBoxes(items)` → `[{ key, signature, from, options, items, titled }]`,
`applyBoxes(text, boxes, keys, choice)` → `{ text, done }` (one choice for many, in turn), and `presetName(words)` (a box
style's name as a preset name). `boxFor`'s choice also takes `preset` (a preset's name, or a new style's) and `look`
(`'file'`: the file's border and fill written out; `'preset'`: only the preset's name). `presetFrom(options, words)` →
`{ label, border?, style?, color?, fill? }`: a box style named in the review as a site preset (handed to the `boxes`
option's `save`). A proposal's `width` is how wide the file drew it (`'60%'` of its column), for the review's picture
of it. `importNotes`' result also has `page` (the file's page setup, or `null`), and `describePage(page)` says it in
words ("Letter paper; margins 1in all round; …") for the review's offer.

### figure-width.js

A figure's `width:NN%` (an import writes the picture's size so). `FIG_WIDTH` (1% to 100%), `figureWidth(data)` (from the
Figure block's parse: its width, or a `width:` among the options it keeps as written), `applyFigureWidths(root)` (the
preview: `data-di-fig-width` to `--di-fig-width` through the CSSOM, never a style attribute), `figureWidthCSS(html)`
(the same as print rules).

### tiles.js

One large page on several sheets, to be joined (File → Print across sheets…). `tilePlan(page, paper, { overlap, edge, lying })`
(pure: how the sheets lie, how many across and down, and each piece's place and size, in millimeters; `fits` when one sheet
is enough), `largerThanUsual(setup, locale)`, `pieceWords(piece, plan, page, pages)` (which piece a sheet is),
`pieceMarks(piece, plan)` (its registration marks' centers, in millimeters), `pieceLines(piece, plan)` (its lines, each
`{ side, at, cut, words }`: `cut` to cut along, else where the next sheet's cut edge goes), `tilesCSS(plan)`,
`tileSheets(into, setup, { paper, overlap })` (the drawn pages on their sheets; returns how many), `askTiles(o)` (the dialog:
`{ paper, overlap }` or `null`), `TILE_PAPERS`, `TILE_EDGE` (the blank edge, 10 mm), and `MOST_TILES` (400).

### page-panel.js

Page setup for another app ([page-setup.md](page-setup.md)).

| Export | What it does |
|---|---|
| `createPageSetup(options)` | The panel: `{ element, value, problems, set, focus }` |
| `pageProblems(page)` | What is wrong with a page's settings, `[{ path, message }]`; no window or document |

### settings-row.js

A setting's row, as Document settings and the page setup panel draw it: `rowParts(el, s, rid)` (badge, Reset, note, and
hint), `simpleControl(el, s, parts, { rid, readable, changed, locale })` (a choice, yes or no, count, word, length, or template),
`rowElement(el, s, parts, kids)`, and `focusable(control)`.

### column-style.js

The line's look: `validLineWidth(v)` (up to `MAX_LINE`, 12 points, in millimeters), `validLineColor(v)`, `readLineColor(typed)` (`{ color, guessed, ok }`: a hex color typed without its `#` gets one), `LINE_STYLES`, and `lineLook({ width, style, color, gap })`
(its CSS, each part `null` where the text says nothing). The space and line between a section's columns (`gap:1cm`, `divider:yes` on a section break). `validGap(v)` (0, or a
length with its unit up to `MAX_GAP`, 100 mm), `gapValue(gap, n)` (the CSS `column-gap` for n columns, held to a share of the
width), `readGap(typed, locale)` (`{ gap, guessed, ok }`: what a writer typed, a number alone given the locale's unit), `applyColumnGaps(root)` (the preview: `data-di-column-gap` through the CSSOM, never a style attribute), and
`columnStyleCSS(html, scope)` (the same as rules, with the line, for print, Pages, and a downloaded page; empty when
the article uses neither).

## Host helpers

### versions.js

| Export | |
|---|---|
| `createBrowserVersions({ key, limits, kv, now, compress, broadcast })` | The browser store (IndexedDB), with `clear({ prefix })` |
| `memoryStore()`, `indexedDBStore({ name, idb })` | Its key-value back ends |
| `resolveVersions(options)`, `isVersionStore(v)` | What the `versions` option means |
| `versionError(code, message, extra)`, `VERSION_ERRORS`, `FINAL_ERRORS`, `RETRY` | Errors a store throws, and retrying |
| `VERSION_REASONS`, `VERSION_KINDS`, `kindLabel(info)`, `prunable(info)` | VersionInfo values |
| `DEFAULT_LIMITS`, `prunePlan(infos, { now, limits })`, `pruneTotal(all, totalBytes)` | Pruning |
| `SITTING_GAP`, `groupSittings(infos, { gap })` | Sittings |
| `AUTO_TIMING`, `autoVersions(options)` | When automatic versions are made |
| `versionSender(options)`, `SET_ASIDE_SLOW`, `setAsideKept(options)` | Sending versions, in order, with retries |
| `planRestore({ current, latest, chosen })`, `applyReplace(text, r)` | Restore's steps |
| `COMPARE_LIMITS`, `compareVersions(before, after)`, `lineDiff(before, after)` | Comparisons for the panel |
| `textHash(str)`, `pack(text)`, `unpack(stored)` | Storage |
| `whenLabel(iso)`, `timeLabel(iso)`, `changeLabel({ added, removed, spacing })`, `inWhere(where)`, `troubleText(e, where)` | Words |
| `countWords`, `wordDelta` | Re-exported from `words.js` |
| `ACTOR_KINDS`, `normalizeActor(a)`, `normalizeSources(list, length)` | Who made a version (a person, a model, or the system), and the stretches others composed |
| `readOnlyStore(store)` | A store's reading side only (`list`, `read`, and its `subscribe`, `restore`, and `where`), frozen: what the panels get with `versions: { store, readOnly: true }` (0.7.0) |

### github.js

Saving where Sveltia's editorial workflow would:
`createWorkflowSaver({ token, owner, repo, base, labelPrefix, api, fetch })` → `{ load(entry), save({ …entry, text, sha, message }) }`; `SaveConflict` (an `Error` with
`code: 'conflict'`); `workflowBranch(collection, slug)`. See [the editor in depth](editor.md#saving-as-a-pull-request-the-way-sveltia-does).

### toolbar.js

The toolbar hook's pure part (no DOM): `normalizeToolbarItem(item)` (checks an item and fills its defaults; throws a
`TypeError`), `placeItem(item)` (where it goes in the command registry: `{ family, group, on }`), `TOOLBAR_ROWS`,
`TOOLBAR_GROUPS`, and `MENU_ORDER` (the command registry's `ROWS`, layout groups, and `MENUBAR_ORDER`),
`menuIndex(names, name)` (where a new menu goes), `findMenu(names, name)` (case-blind), and `isPathData(s)`.

### revert.js

Revert, pure ([Revert](versions-and-save.md#revert)): `revertTargets(infos, { limit })` → `{ last, named, more }` (the
newest saved version; the newest named versions, at most `REVERT_NAMED_LIMIT`, 5; whether there are more),
`revertState({ target, targetText, current })` → `{ enabled, why }` (`why`: `'none'`, `'reading'`, or `'same'`),
`planRevert({ current, target })` (the steps: a `before-revert` version, the whole text replaced, a `restored` version
with reason `revert`), `revertWhen(iso, { now, locale })` ("6:46 PM", "Yesterday, 6:46 PM", or "Dec 24, 6:46 PM",
as `whenLabel` writes it), `revertAt(iso, { now, locale })` ("at 6:46 PM", "yesterday at 6:46 PM", or "on Dec 24,
6:46 PM"), and `revertQuestion(target, { now, locale })` → `{ question, note }` (the confirm's words).

### close.js

The close flow, pure ([Done, Save, and Discard](versions-and-save.md#done-save-and-discard)): `resolveClose(options)` →
`{ on, close, context, doneLabel, discard, problems }` (what `file.close`, `file.context`, `file.doneLabel`, and
`file.discard` turn on; `problems`, in words, for values it couldn't use), `CLOSE_CONTEXTS` (`dialog`, `page`,
`inline`), `CLOSE_REASONS` (`done`, `discard`), `DONE_LABEL` (`'Done'`), `NO_CHANGES` (`'No changes since you opened this'`, why Save and Discard changes… are dimmed), `failedSaveWords(status)` → what a failed save says by the head's buttons (role=alert): the failure and its reason, from the status line's words, and that the text is kept so it can be tried again, `escapeAction({ on, context, dirty })` →
`'ignore'`, `'close'`, or `'ask'` (only in a dialog; never closes over unsaved changes), `isDoneKey(event, mac)`
(⌘Enter on a Mac, Ctrl+Enter elsewhere), `discardSummary({ opening, current, openedAt, now, locale })` → `{ changed,
added, removed, newComments, commentChanges, line }` ("Your changes since 3:12 PM: 214 words added and 3 new
comments."), `discardQuestion(summary, { versions })` → `{ question, note, recover }`,
`planDiscard({ current, opening, versions })` (the steps: a `before-discard` version, the whole text replaced, a `discard` version), and
`unsavedQuestion(summary, { doneLabel, discard })` → `{ question, note, choices, labels }` (Escape's question).

### file-menu.js

`resolveFileMenu(options)` (what File holds, `revert` included), `EXPORT_FORMATS`, `exportName({ slug, title }, ext)`,
`standaloneHTML({ title, article, lang, at, articleClass })` (Export ▸ HTML's file), and `EXPORT_CSS`.

### tools-menu.js

`resolveToolsMenu(options)` (what Tools holds, from the `tools` option) and `RESERVED_TOOLS` (the editor's own item ids).

### context-menu.js

The text's context menu, pure: `CONTEXT_ITEMS` (the editor's own, each `{ id, menu, section, label, labels?, icon, key?, role,
checked?(ctx), when(ctx) }`; `labels` names an item by the kind of chip it's opened on, as Go to note on a footnote; `menu` is null for the top or the submenu it's in), `CONTEXT_SUBMENUS` (Format ▸, Insert ▸,
and Break ▸ inside Insert ▸: `{ id, label, icon, menu, section }`), `CONTEXT_KINDS` (`selection`, `chip`, `empty`),
`RESERVED_CONTEXT` (their ids, and the submenus'), `contextOf({ start, end, chips, hit })` (what it was opened on:
`{ kind, chip }`), `lineContext(text, at, { tables, boxes, aligns, inCode })` (the line it was opened on: `{ heading, list,
quote, table, box, align, code }`), `contextMenuItems(ctx, added)` (the items for a context, with `'separator'` between
sections, each submenu as `{ id, label, icon, submenu }`, and `checked` on items with a check; `ctx.has` says what the
editor offers there, `ctx.line` the line, `ctx.chip` the chip, if any, and `ctx.afterFloat`, true where breaks.js `afterFloat` is, adds Stop wrapping here at the top), `lineFormat(text, start, end, what)` (Format ▸'s heading levels, Normal
text, Quote, and lists, as one replacement `{ start, end, text, select }` that changes only the lines' marks),
`createContextItems()` (the registry other features add to: `add(item)` returns a remover, `remove(id)`, `list()`),
`resolveContextMenu(options)` (the `contextMenu` option, checked: `{ on, items, problems }`), and
`removeChip(text, chip, { pair })` (Remove, as one replacement `{ start, end, text }`: the chip and a space beside it,
a line chip's lines and one blank line, or both of a box's lines).

### report.js

Copy report, for any tool dialog that sums something up (Count first). A report is plain data:
`{ title, date, sections: [{ heading, columns?, rows: [[label, value, …]], note?, align? }], notes? }`. Values line up on the
right; `align: 'left'` is for a section of words.

- `reportText(report)`: plain text, the labels padded and the values lined up on the right, ending in a newline.
- `reportHTML(report)`: a simple HTML table per section (heading as caption, column headers, a header cell for each
  row), everything escaped; the clipboard's second flavor, for mail programs that paste tables.
- `reportDate(date?)`: "24 Dec 2026".
- `copyReport(report, { announce, fallback, clipboard })`: puts both on the clipboard (`text/plain` and `text/html`,
  or plain text alone where the browser takes only that) and calls `announce('Copied')`; where there is no clipboard
  or it refuses, calls `fallback(text)` (show it selected, for ⌘C) and says how to copy it. Call it straight from a
  click or a key. Resolves to `'copied'` or `'manual'`.

### host.js

`createEmitter()`, `HOST_EVENTS`, `DEBOUNCED`, `changeFeed(emit, { read, wait, input, wantsInput })` (`wait` 0: no
pause; `input` hears every change at once), `selectionInfo(text, start, end)` (`{ start, end, line }`),
`inputSource(inputType)`, `insertedRange(before, after, hint)`, `provenance(kind, text, range, detail)`, and
`detailsFields(options, collections)`: the event plumbing behind `on()`.

### js-figures.js

Live figures ({figure js:<name> | …}), with no window or document: what the editor, a server, and a build share.

| Export | |
|---|---|
| `parseFigure(tagOrBody)` | `{ src, name, pieces, options }`: `name` the renderer (null for an image), `pieces` every byte, `options` `[{ index, key, raw, value, quoted }]` |
| `serializeFigure(fig)` | The tag again, byte for byte |
| `setOption(fig, key, raw)`, `removeOption(fig, key)` | One option changed, added at the end, or taken out; nothing else changes |
| `patchFigure(original, rewritten)` | The original with only differing options replaced (else `rewritten`) |
| `findJsFigures(text)` | Every live figure outside code: `[{ start, end, tag, fig, name, label }]` |
| `readValue(raw)`, `writeValue(text)`, `quoteValue(text)` | A value read as text; written bare when it can be, or always quoted |
| `splitTop(body, sep?)` | A tag's body split at its top-level pipes (or at `sep`), every byte kept |
| `parseNumber(text)` | A number as written (`.60`, `1e-3`, `-0`), or `NaN` |
| `coerceParam(spec, text)` | `{ value }` or `{ error }` for one setting |
| `formatParam(spec, value, was?)` | A setting written; the old spelling kept when the value is the same |
| `readParams(fig, renderer)` | `{ values, written, errors, warnings, unknown, missing }` |
| `newFigureTag(name, renderer, { label, alt, caption })` | A new figure with every setting written |
| `checkRenderer(name, renderer)` | Problems with a renderer (empty when fine) |
| `resolveRenderers(...sources)` | A `Map` of good renderers, first source winning, with `problems` |
| `createFigureRegistry()` | `{ renderers, register, get, names }` |
| `renderFigure(renderer, params, { el, theme, signal, width, timeout, prefer, label, tag })` | The drawing's markup; rejects with `AbortError` when canceled, an `Error` when it fails or times out |
| `stampSVG(svg, { name, label, fingerprint, tag, params, alt })`, `readStamp(svg)` | Mark a drawing with what made it, and read that back |
| `renderStatic(text, renderers, { document, timeout, width, signal, saved })` | Static stamped SVGs: `[{ start, end, label, name, tag, status, svg, fingerprint, params, errors, warnings }]`; `status` `ok`, `missing`, `invalid`, or `failed` |
| `drawingKey(name, renderer, values, mode, label)` | The preview's cache key for a drawing |
| `JS_SOURCE`, `RENDERER_NAME`, `SHARED_OPTIONS`, `PARAM_TYPES`, `NUMBER`, `DEFAULT_TIMEOUT` | The patterns, names, and limits above |
### saved-figures.js

What an app's saved drawing means for a live figure ([editor.md](editor.md#saved-drawings)), with no window or document.

| Export | What it does |
|---|---|
| `savedFigure(answer, { name, params, renderer })` | Reads what `savedSVG` returned: `{ state, svg, why, differences }`, `state` `none`, `saved`, `older`, or `broken` |
| `askSaved(savedSVG, { name, label, tag, renderer })` | Asks the app and reads the answer; an app that throws has a broken one |
| `differencesText(list)`, `savedWords(saved)` | What differs, and what is said beside or in place of the drawing |

### tag-options.js

What changed inside a tag, said by its options, with no window or document: Compare versions and Who wrote what use it
to say "Figure 2 (wave): frequency 2 → 3" where the text alone shows one marker swapped for another.

| Export | |
|---|---|
| `parseTagOptions(tag)` | `{ word, items: [{ head, options: [{ key, raw, value }] }] }`, or `null`; a citation's works are items (split at `;`) |
| `diffTagOptions(before, after)` | `{ word, before, after, changes: [{ item, key, from, to }] }` by key (`key` null: the head; `from` null: added; `to` null: removed), or `null` for different tags |
| `changeText(change, word)` | One change in words: "frequency 2 → 3", "color teal (added)" |
| `tagTitle(parsed, { number })` | "Figure 2 (wave)", "Box (read-aloud)", "Citation (bell-1992)" |
| `describeTagChange(diff, { number, title })` | The whole change in words; empty when nothing changed |
| `tagsIn(text)` | The whole `{word …}` tags in a stretch: `[{ start, end, tag, word }]` |
| `tagChanges(removed, added, { words })` | The option changes between the tags in a removed and an added stretch, paired by word: `[{ before, after, diff }]` |
| `DESCRIBED_TAGS`, `VALUE_CHARS` | The tags described (`figure`, `box`, `cite`), and how long a value is shown before it is shortened (32) |

### commands.js

The editor's commands, defined once, and the one layout the View, Format, and Insert menus, the three rows of buttons,
and the context menu's Format ▸ and Insert ▸ are drawn from ([editor.md](editor.md#commands-and-the-toolbar)), pure:
`COMMAND_DEFS` (each `{ id, label, button?, glyph?, key?, show?, hint?, title?, className?, needs?, menuOnly?, view?, check?, radio?, menuButton?, toggle? }`;
`view`: a View command, whose key is never read as a letter in the text; `check`: a menu checkbox; `menuButton`: a row
button that opens a menu of choices (Align, Zoom, Arrangement); `preview`: a row button that acts on the preview alone, drawn in the preview's bar; `toggle`: a row button that is on or off,
`aria-pressed`), `LAYOUT`
(`{ format, insert, view }`: each family's groups in order, `{ id, items: [{ id, on, context?, submenu?, label?, icon? }] }`,
`on` the surfaces of `SURFACES`: `row`, `menu`, `context`), `ROWS` (`view`, `format`, `insert`: the rows of buttons,
each its family's, in their default order, read from `MENUBAR_ORDER`), `ROW_LABELS` (each row's name: "View row"),
`CONTEXT_FAMILIES` (`format`, `insert`: the families in the context menu), `FAMILIES` (the same list as `ROWS`),
`MENUBAR_ORDER` (File, Edit, View, Format, Insert, Tools; the one definition of the menus' and the rows' order),
`rowOrder(user)` (the rows in the order drawn: a kept layout's `order`, else `ROWS`; a row its `order` doesn't name goes
in where the default has it), `commandDef(id)`, `glyphName(glyph, label)` ("x², Superscript"),
`buttonText(def, keyName)` (`{ label, name, tooltip }`), `layoutFor(family, surface, { has, ids, extra })` (a surface's groups: `[{
group, items }]`, what isn't offered left out), `familyCommands(family, { has, extra })`, `groupOf(family, id, extra)`,
`contextPlace(contextId)` and `contextSections()` (the context submenus' order and sections), `compareSurfaces(a, b)`
(the guard: the problems, in words, where two surfaces' order or groups disagree over the commands both have),
`rowChoices(row, { has, extra })` (what a row may show, `{ id, group, shown }`), `TOOLBAR_DIVIDER` (`'|'`, a divider
in a stored row), `tidyDividers(list)` (none at either end, never two together), `layoutList(groups)` (a row's groups
as a stored row: ids, `'|'` between groups), `normalizeToolbarLayout(value)` (a kept layout checked, with `defaults`: the default rows' buttons when it was saved, and `order`: the rows' order, where the writer changed it),
`rowLayout(row, user, { has, extra })` (a row as shown: the default, or the writer's list split at its dividers, with
default buttons added since it was saved: `withNewDefaults(row, list, defaults, { has, extra })`, `toolbarDefaults({ extra })` (the default rows' buttons now),
`toolbarKnown({ extra })` (every button Customize toolbar can offer), and `ROW_ADDITIONS`, the buttons a layout from
before `defaults` gets), `defaultToolbarLayout({ has, extra })`, `createToolbarStore(host, { storage, key })` (the `toolbarStore` option, else `localStorage`, else memory: `get()`, `set(layout | null)`), and
`FILE_COMMAND_DEFS` (Done, Save, and Discard changes…: `{ id, label, key?, title, file, head, menuOnly }`; the head's buttons and File take their labels and keys from it, the palette finds them in File, and Customize toolbar never offers them), `createCommandRegistry({ fallback })` (one editor's commands, File's three included: `get`, `list`, `bind(id, { run, isEnabled, isChecked
})`, `define(def, { family, group, on })` for a host's command in a group of the layout (`family: null`: in no row or
Format and Insert menu; a host's toolbar items are `host:<id>`), `remove(id)` (an added command only), `extra()`,
`run`, `isEnabled`, `isChecked`). `SYNONYMS` (other words for commands, by id, for the command palette: `rule` is also "hr", "line",
"divider"; `count` is also "word", "words"; the menubar's own commands too).

### palette.js

The command palette's logic ([editor.md](editor.md#the-command-palette)), pure: `fold(text)` (lowercase, accents and
punctuation off), `fuzzyScore(query, text)` (0 to 100: the whole text 100, its start 90, a word's start 80 less the
word's place, inside a word 60, initials 55, three or more letters in order up to 50), `matchCommand(query, entry)`
(best over the label, its synonyms ×0.9, and its menu path ×0.5; every word of a longer query must match),
`paletteEntries(menus, { hidden, synonyms })` (the commands of the menus as drawn, `[{ name, items: [{ id, label, key?,
icon?, disabled?, reason?, submenu?: { label, items } }] }]`, each once, with `path`, `pathText` ("Insert ▸ Break ▸ Page
break"), `synonyms`, and `order`), `rankCommands(entries, query, recent)` (matches best first, a lift for recently used
ones; with no query, recent first, then menu order), `useRecent(list, id, max)`, `createRecentStore({ storage, key, max })` (`get()`, `use(id)`; `localStorage` under `draft-inator:palette-recent`, else memory), `paletteShortcut(event, mac)` (⌘/ or Ctrl+/), `PATH_SEPARATOR` (`' ▸ '`), and `RECENT_MAX` (8).

### explain.js

"Explain this chip" ([editor.md](editor.md#explain-this-chip)): one plain sentence per kind of Tidy view chip, from
the parsed tag, pure. `explainCitation(items, { shown })` (the Cite block's items; "Cites Bell 1992, page 94, shown as
“Bell 1992, 94”."), `explainBreak(b)` (findBreaks' break), `explainBox(box)` and `explainBoxEnd(box)`, `explainAlign({ side, head, end })`
(an align block's lines; "Centers the text down to its end line."),
`explainAccess({ terms, next, otherwise, end, options })` (an `{access …}` passage's chips: "Only readers whose audience is Reviewer see this passage."),
`explainComment({ thread, point, unclosed, end, id })`, `explainFootnote({ n, label, note, definition, first, uses })`,
`explainSlot({ row, col, used, end })` (a header or footer block's lines), `explainEquation({ tex, display, label, number })`, `explainRef({ label, words })`, `explainLink({ words, address, title })` (the whole address, never cut), `explainTable({ name, title, columns, rows, headings })`,
`explainFigure({ name, src, caption, live, settings })` ("Figure 2 (live: Wave), frequency 2, amplitude .60."),
`explainTypographic({ kind, count, em, keep, lines, pt, alone, width, problem, form })` (spaces.js's chips: "A
non-breaking space: the words either side stay on one line.", "Starts a new line without starting a new paragraph,
with a blank line before it (double spacing)."), and the
small words they use: `listWords(list)` (with the Oxford comma), `locatorWords(locator)` ("page 94", "pages 4–6"), and
`countWord(n)` ("two"). A chip carries its sentence as `explain` (breakChip, boxChips, alignChips, footnoteChips, and the editor's
own chips).

### view-modes.js

How the editor is shown, never what it writes: zoom per pane, focus mode, and the status line's items. Pure, but for
the focus layer. Zoom: `ZOOM_MIN`, `ZOOM_MAX`, `ZOOM_STEP` (80, 200, 10), `ZOOM_PANES` (`text`, `preview`),
`clampZoom(pct)` (to a step, within range; not a number → 100), `zoomStep(pct, dir)` (`1` in, `-1` out, `0` actual
size), `zoomScale(pct)` (the multiplier: 1.2), `readZoom(raw)` (`{ text, preview }` from the session's JSON),
`zoomLabel(pane, pct)` ("Text 120%"), and `zoomKey(event, mac)` (`'in'`, `'out'`, `'reset'`, or `null`; never with Alt
or AltGr). Focus mode: `focusKey(event, mac)` (⇧⌘F), `paragraphAt(text, pos)` (`{ from, to }`, the lines around it
that aren't blank), `typewriterTop(caretTop, lineHeight, viewHeight)`, and `textareaFocusLayer(box)` (the plain text
box's layer: `draw(text, paragraph, at)`, `caretLine()`, `refit()`, `clear()`). The status line: `STATUS_ITEMS`,
`resolveStatus(status, { hostSaves })` (`{ on, items, problems }`), `hostOwnsSaving(options, versions)`, and
`statusCounts(parts, items)` (the counts shown, item by item).

### offered.js

What the editor offers, from its options: `INSERT_ITEMS` (`equation`, `figure`, `table`, `footnote`, `citation`,
`reference`, `rule`, `break`, `space`, `lineBreak`, `special`, `box`), `resolveInsert(options)` (each item on or off), `hiddenCommands(insert)` (the editor
commands those turned off stand for), `LAYOUT_IDS`, `resolveLayouts(options)` (the arrangements offered), and
`pickLayout(offered, wanted)` (the first wanted arrangement that is offered). The arrangement keys:
`layoutShortcut(event, mac)` (`{ toggle: true }`, `{ layout }`, or `null`; `event` may carry `altGraph`),
`layoutKeyNames(mac)` (as the menu shows them), `toggleLayout(current, offered, back)` (where ⌘\ goes; `back` is the
last two-pane arrangement), and `toggleLabel(offered)` (the toggle's menu name). `shownBlocks({ cite, figure, insert, citations, figures })`
says which blocks the preview's citation note and the status line's counts speak of: a block the editor has whose
Insert item is on, or one already in the text (returns `{ citations, figures }`, each `true` or `false`).

## Internal modules

Exported for tests; open them through the editor, not directly.

| Module | Exports |
|---|---|
| `merge-view.js` | `createMergeModel(options)`, `createMergeView(options)`, `MERGE_WORDS`, `choicesFor(c)`, `choiceDone(choice)`, `withSpacing(c, text)`, `changeKey(ch)`, `zoneNamesIn(entries, text, start, end)`, `readersText(names, label)`, `markedDiff(from, to)` |
| `versions-panel.js` | `createVersionsPanel(options)` |
| `docx-export-dialog.js` | `askDocx({ el, root, name, lost, copy })` (what the Word file loses, and whether to save it), `lostLine(item)`, `pagePictures(document, { back })` (the page's `image` option for `articleToDocx`: bytes as they are, or drawn again as a PNG) |
| `page-settings.js` | `pageSection({ el, rowEls, rows, id, readable, disclosure, sample, setupFor, change, editInText, announce })`: the Page tab's body: paper, or a custom width and height, and its orientation (`change({ path: value })` sets several settings at once); a small page, to scale, with six buttons where the headers and footers print (each a hint of what it says, the chosen one highlighted) and its margins drawn as dashed lines (four arrow controls open the margins: ↔ in the side strips, ↕ on the top and bottom lines); the chosen place's editor beside it (a slot's text, tokens, how it reads, and Edit for this section in the text; or the four margins with units and Same on all sides); first pages; and Page numbers in a disclosure. Returns `{ element, disclosures, update(settings), focusSlot(path), select(path), selected() }`. `lengthMM(v)`: a CSS length in millimeters, or null |
| `paginate.js` | `paginate({ html, into, settings, setup, ctx, articleClass, canceled, slice })`: lays a paper article out as pages of the paper's size, with their six slots; resolves `{ pages: [{ sheet, body, section, sections, blank, slots }], sections, numbers }` (rejects with `paginate.CANCELED` when `canceled()` says so). `sheetCSS(setup)`: the stylesheet for the sheets (after the print stylesheet's text rules). `overflowPlan({ whole, placed, columns, box })`: what happens to a block that doesn't fit (`'next-page'` or `'split'`; in columns a box is split, going on in the next column and only from the last on the next page); `flowsAcrossColumns({ columns, box })`: whether a split box may break between columns (its `di-flow` class); `partAt(counts, k)`: which part of a block split across columns or pages holds its k-th word (`{ part, word }`), for following the cursor |
| `print-columns.js` | `setPrintColumns(root)`, `PRINT_COLUMNS_CSS`: sets each section in columns under laid-out pages as real columns, where the browser's own break, since Safari prints CSS columns as one; returns how many |
| `document-dialog.js` | `openDocumentSettings(bridge)` (`bridge.tab` opens on a tab; `bridge.focusSetting` opens the Page tab at a header, footer, or margin setting; `bridge.pageSample()` gives `{ title, date, author, pages, sections, section }` for the Page tab's small page; `bridge.pageSetup(settings, { ownMargins })` its shape and margins; `bridge.editSlot(path)` goes to or writes the section's block for a slot; `bridge.store` remembers the tab and disclosures, default `sessionStorage`), `DOCUMENT_TABS` (each tab's groups, its disclosures' settings, and the line an empty tab shows), `tabKey(key, index, count)`, `TAB_KEY` (the session's last tab), `sourceBadge(described, path, target, setHere)` ("Set by the site", or `''` for the built-in default), `bundleChoiceLabel(described)` ("APA 7 (customized)" once a setting it sets is changed), `bundleLineText(described)` (the line under the title: "APA 7 (customized) · figures inline", `''` with no bundle), `tabExample(tab, settings, refNames)` (the Numbering and Placement tabs' live examples, as `[what, how it reads]` lines). The bridge also takes `citeSample(settings)` (the Citations tab's example: `{ inText, entry, heading }` from citation.inator, or null to leave it out), `wordCount(settings)` (What counts' example), and `confirm(message)` (asked before choosing a bundle again undoes changes) |
| `disclosure.js` | The editor's shared disclosure: `makeDisclosure(el, { key, label, summary, kids, store, open })` (a `<details class="di-disclosure">` with a one-line summary while closed, and `setSummary(text)`), `readDisclosures(store)`, `rememberDisclosure(key, open, store)`, `DISCLOSURE_KEY` (one `sessionStorage` entry for every disclosure's state) |
| `wordcount-dialog.js` | `openCount(editor)`, `openWordCount(editor)` (its first name), `countColumns(count, selection)`, `thingText(thing, n)` ("3 (2 numbered)"), `ROW_ICONS`, `OPEN_KEY`; for this count: `countChoices(settings)`, `sameChoices(a, b)`, `forThisCount(settings, choices)` (the document's settings with what counts changed, never saved), `choicesForDocument(article, settings, choices)` (the article's settings with only the differing `word_count` keys set, for Save to document), `partNotes(result)`, `countNotes(result, { frontMatter })` (the notes that apply to this text), `limitNote(result, from)` ("No word limit." or "Word limit: 4,000 words, set by the site."), `limitRows(status)` (each limit's line and bar, fullest first), `countedLine(result, { changed })`, and `countReport(result, { title, date, changed, limits })` (the dialog as a report.js report) |
| `equation.js` | `openEquation(editor, math)`, `PALETTE`, `insertSnippet(tex, start, end, snippet)`, `keyName(face, snippet, name)`, `writeEquation({ tex, display, name })` |
| `table-dialog.js` | `openTable(editor)` |
| `access-dialog.js` | `openAccessDialog(editor, passage, host, view)` (Insert → Access…: cases with the app's values, otherwise, only the app's `forms`), `openAccessFix(editor, chip, act)` (a problem chip: its problem and its one-click fix) |
| `access-summary-dialog.js` | `openAccessSummary(editor, { read, apply, canFix, show, title, back })` (Tools → Access summary…: the passages as cards, what can't be read first with its fixes, Copy report; `back` is where the list was) |
| `anonymity-dialog.js` | `openAnonymity(editor, run)` (Tools → Check anonymity…, one place at a time), `newRun()` (what a run remembers while its dialog is closed to look at the text) |
| `js-figure-dialog.js` | `openJsFigure(editor, range, { kind })` (the one Figure dialog, for every figure: an image, or, once a renderer is registered, a live figure; `kind` `'image'` or `'live'` for a new one; the form on the left, How it looks and What it writes on the right, stacked when narrow), `disclosureStates({ editing, remembered, problems })` (whether Settings, Credit, Layout, and What it writes start open), `readDisclosures(store)`, `rememberDisclosure(store, which, open)` (for the session, under `DISCLOSURE_KEY`), `TOP_FIELDS` (alt text, caption, and label, always in view at the top), `GROUPS` (the Figure fields in each disclosure), `settingsSummary(renderer, extra)` ("amplitude .60, frequency 2, color blue"), `layoutSummary(data)` ("Center, full width"), `creditSummary(data)` ("Ann Cox, CC BY 4.0, archive.org"), `LICENSES` (the license menu's standard licenses), `licenseChoices(extra)` (those, then a host's `figures.licenses`, each once), `switchKind(data, target)` (Image ↔ Live figure, keeping `SHARED_FIELDS`), `LAYOUT_FIELDS`, `shortLabels(kind)` (the dialog's short field labels, each explanation a placeholder and hover title), `isSaved(renderer)` (`saved: true`), `drawnKind(renderers)` (`Live figure`, `Saved figure`, or `Live or saved figure`), `rendererChoice(renderers)` (one renderer: plain text, "Draws: Wave"; two or more: a select) |
| `caption-review.js` | `openCaptionReview(editor)` (the import review: captions, and with `editor.boxes` and `editor.notes` boxes to confirm and notes to read, as "Review the import"; boxes and captions alike are shown a group at a time, one example and a count, decided once, with Choose one by one; `editor.presets` are the box presets offered, `editor.expanded` the groups opened out, `editor.useTitle(offer)` takes the file's Title), `groupCaptions(items)` (captions of the same shape, gathered), `proposeCaptions(text, options)`, `captionFor(item, choice)`, `attachCaption(text, item, choice, figure)`, `numberNote(item, choice)`, `suggestFigureLabel(text, n, figure)`, `seedFrom(probable)`, `paragraphs(text)`, `unwrap(s)`, `stripNumber(s)` |
| `box-dialog.js` | `openBox(editor, found, { presets })` (the Box dialog, returning its `<dialog>`; `editor.store` is where its disclosures are remembered, default `sessionStorage`; the form on the left, Preview and What it writes on the right, stacked when narrow), `BOX_TOP_FIELDS` (Preset, Title, and Label, always in view), `BOX_GROUPS` (the fields in Border & fill and in Layout), `PADDINGS` (the padding sizes offered: `none`, `small`, `medium`, and `large`, shown as None, Tight, Normal, and Roomy), `boxBorderSummary(box)` ("thin solid sky, fill sky"), `boxLayoutSummary(box)` ("Floats right, 40% wide, normal padding"), each from `resolveBox`'s result |
| `toolbar-dialog.js` | `openToolbarDialog(editor)` (View → Customize toolbar…: `editor` is `{ el, root, rows, current, defaults, defaultOrder, save(layout \| null), announce, focus }`; a disclosure per row, lines dragged by their grips, dividers added and removed; whole rows moved by their grip, their header, or Move up and Move down), `orderToKeep(order, defaults)` (the rows' order to keep with a layout, or null where it's the default), `reorderKey(state, key, focus, name)` (the keyboard's sortable list: `state` `{ order, lifted }`; Space or Enter picks up and drops, arrows, Home, and End move, Escape puts back; returns the next state with `handled` and `message`), `moveItem(list, from, to)`, `dropIndex(mids, y)` (where a dragged line lands), `rowSummary(items)` ("11 shown, 3 hidden") |
| `comments-dialog.js` | `messageNodes(text, doc)` (a message's safe Markdown as `<p>` elements built node by node, never `innerHTML`; links get `rel="noopener noreferrer"`), `avatarNode(person, doc)` (a person's small round avatar: an `<img>` or initials), `authorNode(bridge, by, actor)` (the avatar and the name), `PAGE_COMMENT_CSS` (how comments look in Pages layout, on the screen only), `openNewComment(bridge)`, `openThread(bridge, id)`, `openCommentsList(bridge)`, `openCommentWalk(bridge, id, { only })` (the comments bar above the text: one open comment at a time, its words selected, Reply…, Resolve and on to the next, Previous, Next, and how many are left; `{ element, show(id), refresh(), close(), focusFirst() }`), `drawCommentMarks(root, threads, { showResolved })` (the preview's highlights, nested where comments overlap), `unmarkComments(root)` (taken out again, for an export) (each made movable by `watchDialogs`, like every dialog) |
| `importer.js` | `openImport(editor, options)`, `findHandTyped(text, process)`, `stageRecords(onRecords, records, cache)` (the host keeps new works before the text changes: resolves to `''`, or to what to tell the writer when it throws or rejects), `maskEscaped(text)` and `unmaskEscaped(text)` (a `\[` or `\(` hidden from cite.inator's importer, same length, and back: a bracket left as typed), `leaveEdit(text, start, end)` (the edit that leaves a citation as typed for good: a backslash before its first bracket or parenthesis, or `null`), `applyEdits(text, edits)`, `planUnresolved(text, process, options)`, `planReplacement(…)`, `siteStyleId(record, { taken })`, `siteEvidence(…)`, `isProbablyRight(match)`, `worksToKeep(preview, decisions)`, `decisionFor(i, choices)`, `citationContext(text, start, end)`, `citationKeyword()`, `PLACEHOLDER` |
| `proofread.js` | `openProofread(o)`, `proseBlocks(text, { chips, access })`, `accessForProofread(resolved)`, `blockEdits(block, got)`, `applyEdits(text, edits)`, `oneReplacement(text, edits)`, `shownAs(block)` |
| `palette-dialog.js` | `openPalette(editor)` (the command palette: `editor` is `{ el, root, entries(), face(entry), run(id), recent, keyName(entry), announce, focus }`; a combobox and listbox, made movable by `watchDialogs`) |
| `tidy.js` | `tidySource(codemirror, { label, chips, open, tidy, spellcheck, announce, marks })`; a chip with `explain` (explain.js) shows it in a tooltip after `TIP_DELAY` (450 ms) on hover or with the cursor just before it, and as its `aria-description` (`aria-describedby` the tooltip while shown); `marks(text)` gives stretches to draw with a class (commented words); the source adds `setReadOnly(on)`, `setSpellcheck(on)`, and `destroy()`; for the context menu its result also has `chipFor(element)`, `posAtPoint(x, y)`, `caretRect()`, and `moveHint(from)` |
| `chip-move.js` | Moving a chip (Tidy view's drag and Alt+Shift+Arrow), pure: `moveChip(text, chip, target, { chips, whole })` (one replacement, the tag's bytes kept; `{ refused }` for a box turned inside out), `inlineTarget(text, pos, { chips, chip })`, `lineTarget(text, pos, { chip, chips, whole })`, `stepChip(text, chip, dir, { chips })`, `isLineChip(text, chip)`, `LINE_KINDS` |
| `details.js` | `drawDetails(host, options)`, `panelFields(fields)`, `checkDetails(fields, values)`, `applyDetail(fm, name, value, hadKey)`, `relationOptions(field, entries)`, `orderOptions(name, siblings)`, `listSuggestions(field, siblings)` |
| `picker.js` | `picker(o)` |
| `edit-menu.js` | `EDIT_ITEMS`, `resolveEditMenu`, `riskyPattern`, `compileFind`, `findRegExp`, `searchText`, `findAll`, `expandReplacement`, `RANGE_NAMES`, `placeMatches`, `nextMatch`, `findStatus`, `matchLines`, `replaceMatches`, `replaceSummary`, `findShortcut` |
| `find-dialog.js` | `createFindDialog` |
| `find-highlight.js` | `textareaHighlighter`, `previewHighlighter` |
| `dialog-return.js` | `returnButton`, `watchReturn`: Return presses a dialog's main button from anywhere in it that has no other use for Return (Safari leaves the focus on the dialog after a click) |
| `floating.js` | `NUDGE`, `clampPosition`, `nudgePosition`, `movable`, `RESIZE`, `clampSize`, `nudgeSize`, `edgeAt`, `sizeKey`, `readSize`, `writeSize`, `resizable`, `dialogKey`, `makeDialogMovable`, `watchDialogs` (returns a function that stops watching), `releaseFloating(root)` (takes away the window resize listeners `movable` and `resizable` left for panels inside `root`, for `editor.destroy()`) |
| `inline-wrap.js` | `inlineWrap(value, start, end, before, after, placeholder)` (where Bold, Italic, Strikethrough, Underline, Superscript, and Subscript put their markers: `{ start, end, text, select }`, one replacement around the words chosen, leaving spaces at the selection's ends and a heading's `# ` outside) |
| `list-select.js` | `headerState`, `cycleSelectAll`, `rangeSelect`, `listFooter`, `PAGE_SIZES`, `DEFAULT_PAGE_SIZE`, `pageOf`, `pageWith` |
| `versions-extras.js` | `findPattern`, `findMatches`, `snippet`, `searchVersions`, `VERSIONS_FILE`, `allVersionInfo`, `collectVersions`, `versionsFile`, `parseVersionsFile`, `planLoad`, `exportChoice`, `importInto`, `removeAllVersions`, `AGE_CHOICES`, `choosable`, `olderAutomatic`, `sittingState`, `toggleSitting`, `removalSummary`, `keepForUndo`, `tabId`, `tabDraftName`, `keptDraftNames`, `draftsToOffer`, `tabPresence`, `presenceBook`, `PRESENCE_TIMES`, `otherTabText`, `outboxRecord`, `persistentOutbox`, `versionNote`, `markdownWithVersion` |
| `versions-tools.js` | `createVersionsTools` |
| `authorship.js` | `ENTRY_REASONS`, `HISTORY_LIMIT`, `actorLabel`, `personKey`, `dayLabel`, `carry`, `SALVAGE_WORDS`, `blame`, `blameText`, `runs`, `legend`, `describe` ("Brad Lee changed frequency 2 → 3 on 24 Dec" for new words in a changed tag, from the attribution's `change`), `compareSummary(r, { tags, comments })` (`comments`: how many comment threads changed, so a change only to comments isn't said as spacing), `readHistory` |
| `diff-view.js` | `VERSION_LABELS`, `fromCompare` (each changed block with `notes`: a changed tag's options in words, "Figure 2 (wave): frequency 2 → 3"), `partNotes(parts, { numberOf })`, `renderInline`, `renderSideBySide`, `moveToChange`, `commentChipNodes(text)` (compared text as nodes, each comment anchor a small chip), `renderThreadChanges(container, list)` (comments.js `threadChanges` drawn as a list headed Comments; hidden when empty) |
| `history-panels.js` | `sharePct`, `versionChoiceLabel`, `createComparePanel`, `PALETTE_SIZE`, `colorMap`, `createAuthorshipPanel` |

### cues.js

Cues the writer confirms ([the editor in depth](editor.md#suggested-cues)). Internal, apart from `lookupWith` and
`keptCues`, which a host may pass in `cues`.

| Export | |
|---|---|
| `cueSuggestions(text, { cite, block, kept? })` | Each citation outside code whose work's note differs from its cue: `[{ key, work, own, suggested, start, end, raw, item }]` (`own` `''`: no cue) |
| `applyCues(text, list, { cite })` | Use: those cues become the suggested ones, nothing else changes; `{ text, start, end, insert, count }` or `null` (a marker changed since is skipped) |
| `refreshCues(text, changes, { cite })` | Generated cues (equal to `was`) become `now`; the same shape, or `null` |
| `keptCues(storage?, name?)` | Keep mine, remembered in `storage` (default `localStorage`, key `draft-inator:cues-kept`): `{ has, add, clear }` |
| `cueKey(s)` | A suggestion's name: its work, its cue, and the suggested cue |
| `newsworthy(list, news)` | The suggestions whose work is in `news` (a set of work ids with news this session: a changed description, a work described for the first time, a resolved DOI); the bar above the text shows only these |
| `doiOf(id)`, `undescribedDois(text, { cite, block })`, `recordForDoi(cache, id)` | DOIs in markers, those `DRAFT_WORKS` doesn't describe, and a cache's record for one |
| `resolveDoi(id, { cache?, describe?, lookup? })` | `{ id, note, title, record, from: 'cache' \| 'lookup' }` or `null`; the network only through `lookup` |
| `lookupWith(enrichment)` | A `lookup` from cite.inator's `createBrowserEnrichment()` (Crossref; allow `api.crossref.org` in `connect-src`) |
| `noteFor(record)` | "Doe 2021", "Doe & Roe 2021", "Doe et al. 2021" |
| `openCueReview(editor)` | The Check cues dialog (`editor.always`: open even with nothing to check) |

## CSS custom properties

Set on `.di-editor` (or `.di-article` for the equation layout). Light defaults shown; dark values apply under
`prefers-color-scheme: dark` unless `data-di-theme="light"`, and always with `data-di-theme="dark"`.

| Property | Default | |
|---|---|---|
| `--di-bg` | `#fbfaf7` | Editor background |
| `--di-surface` | `#ffffff` | Bars, menus, cards |
| `--di-ink` | `#1d1b18` | Text |
| `--di-muted` | `#5d5850` | Secondary text |
| `--di-line` | `#d9d4ca` | Rules and borders |
| `--di-accent`, `--di-accent-ink` | `#7a2e1f`, `#ffffff` | Frame, badge, primary buttons, and text on them |
| `--di-focus` | `#1f5fbf` | Focus rings |
| `--di-mark` | `#fff1b8` | Highlights (the passage found in the preview) |
| `--di-error` | `#b3261e` | Errors |
| `--di-warn-bg`, `--di-warn-ink`, `--di-warn-line` | `#fff4d6`, `#6b3d00`, `#c27a00` | Banners and warnings |
| `--di-del-bg`, `--di-del-ink`, `--di-ins-bg`, `--di-ins-ink` | `#fbe3df`, `#8a1c12`, `#dff1e3`, `#1d5a2c` | Deleted and inserted words in comparisons and merges |
| `--di-meter`, `--di-meter-near`, `--di-meter-over`, `--di-meter-track` | `var(--di-focus)`, `var(--di-warn-line)`, `var(--di-error)`, `var(--di-line)` | The limit meter (and Count's limit bars): under 90%, from 90%, over the limit, and the empty track |
| `--di-hit-bg`, `--di-hit-line`, `--di-hit-cur-bg`, `--di-hit-cur-line`, `--di-hit-ink` | `#ffd84d`, `#a87c00`, `#ff8c1a`, `#9a3412`, `#1d1b18` | Find's matches (Show matches) and the current match, in the text and the preview |
| `--di-comment`, `--di-comment-line` | `rgb(234 179 8 / .22)`, `#b7791f` | Commented words in the preview and Tidy view (on `:root`, or any element with `data-di-theme`) |
| `--di-ww-0` … `--di-ww-5`, `--di-ww-unknown` | A color-blind-safe set | Who wrote what's underlines, by person, and for words no one is recorded on |
| `--di-sans`, `--di-serif`, `--di-mono` | System stacks | Fonts (none are loaded) |
| `--di-radius` | `12px` | The frame's corner radius |
| `--di-eq-indent`, `--di-eq-align` | `2.5em`, `left` | Displayed equations (on `.di-article`) |
| `--di-tidy-measure`, `--di-tidy-top`, `--di-tidy-font`, `--di-tidy-leading` | Set by Plain | Tidy view's column in Plain |
| `--di-text-zoom`, `--di-preview-zoom` | Set by View → Zoom ▸ (`1`) | The text pane's and the preview's type size, multiplied (0.8 to 2). A site's `previewClass` that sizes its text in `em` follows the preview's; one in `rem` or `px` doesn't. Pages layout isn't zoomed |
| `--di-focus-dim` | `var(--di-ink)` at 32% | The dimmed paragraphs in focus mode (the plain text box; Tidy view uses opacity) |
| `--di-tab-w`, `--di-tab-h` | Set by the table dialog | Internal |
| `--di-fill-<name>`, `--di-line-<name>` | The box palette (`parchment`, `sky`, `mint`, `rose`, `lilac`, `stone`) | A named fill and its border color, with light, dark, and print values (on `:root`, or any element with `data-di-theme`) |
| `--di-box-border`, `--di-box-color`, `--di-box-fill`, `--di-box-radius`, `--di-box-padding`, `--di-box-width` | Set by `applyBoxStyles` | One box's custom values |

Attribute: `data-di-theme="light" | "dark"` on the editor's element fixes the theme (and, on any element, the box palette inside it).
