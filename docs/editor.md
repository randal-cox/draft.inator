# The editor: putting it in a site

> **Start with [Embed the editor](integration.md)** for step-by-step setup, and [the API reference](api.md) for every
> option, export, and event. This page explains how each feature behaves and why.

draft.inator's article editor writes Markdown with the Cite and Figure blocks and shows a live preview. It can fill a
window, or sit in a clearly marked, rounded box inside a site's own page, with the site's header and menus still in
view. See both in the demos: [the live editor](https://evilgeniusofevil.github.io/draft.inator/demo/editor/) and
[editing inside a site](https://evilgeniusofevil.github.io/draft.inator/demo/site/).

## Design rules

Randal's rules for the editor's own interface (24 Dec 2026, after trying PR #106 in Safari, and added to since):

- **Dialogs, not panels.** New UI never opens as a panel at the end of the page, or below a list, and the page is
  never scrolled to show it: it opens in a dialog over what you were doing, so you keep your place. (The Versions
  panel's chosen version, Compare two, Find in versions' results, and its questions are dialogs.)
- **Every dialog can be moved.** Drag its title bar, or focus the title bar (Tab) and use the arrow keys (Shift for
  steps of 50 pixels); it stays inside the browser window, and the same kind of dialog opens where it was left, for
  the session. This is one hook (`watchDialogs` in `floating.js`): every `<dialog>` that opens inside the editor gets
  it, so a new dialog needs nothing of its own. Its heading (what `aria-labelledby` names, else its first `h2` or
  `h3`) is the title bar; one without a heading gets a bar named from its `aria-label`.
  `test/dialogs.test.js` checks that every dialog the editor makes is opened where the hook sees it.
- **Every dialog can be resized** (Randal, 25 Dec 2026: "all dialogs should be resizable so users can get a little
  more space on a large screen"). The same hook gives each a grip in its bottom-right corner (a button named Resize)
  and resizable right and bottom edges (just inside any scroll bar, so the scroll bar is never taken), all with pointer
  events. From the keyboard, Tab to the grip and use the arrow keys (Right and Left wider and narrower, Down and Up
  taller and shorter, Shift for steps of 50 pixels); the new size is said ("640 by 480 pixels"). It is never smaller
  than 280 by 160 pixels or bigger than the window (8 pixels short of its edges); its size is remembered for the
  session beside its place (`<key>:size` in sessionStorage); a double-click on the grip, or Enter on it, puts back its
  usual size and forgets it. The Find window gets the same (`resizable` in `floating.js`).
- **A dialog's heading and buttons stay in view, at any size.** In a dialog that scrolls as a whole, the hook makes
  its heading (or the row holding it) and its last row of buttons sticky, and its bottom padding becomes the strip
  that holds the grip, so the grip stays in the corner however far it is scrolled. The Figure and Count dialogs
  scroll their own middle, and fill a resized dialog. Columns follow the dialog's own width, not the window's
  (container queries): the Figure dialog has two panels from 52rem; Document settings shows a tab's example beside
  its settings, above them when narrow; the Equation and Table dialogs stack their pairs below 35.5rem. CSS `resize: both` was not enough: it
  gives a small corner that the keyboard can't reach, that scrolls away with a dialog's body, and that grows a
  centered dialog from both sides. `test/browser/resize.check.cjs` drags, reflows, reopens, and resizes by keyboard.
- **Show less at once.** A panel shows the few things you act on (in Versions: the button bar, the filter, and the
  list); details go in the dialog for the thing chosen.
- **Every dialog shows what it writes.** A dialog that writes a tag shows the exact text it will put in the page,
  read-only and updated as fields change (the Figure and Box dialogs' **What it writes**), beside a preview of how it
  looks. Nothing is written that the writer couldn't have read first.
- **No narration** (Randal, 25 Dec 2026: "you talking out loud"). No sentences that describe the dialog, say where
  Save keeps things, or repeat what a control's name already says. Hints are hover titles and placeholders; a value's
  source is a quiet badge only when it isn't built in ("Set by the site"); what a preset gives is a muted default in the
  field. A live example beside the settings replaces a "Reads as" box.
- **A disclosure never hides a required field** (Randal, 25 Dec 2026). Required fields, and those nearly so, stay in
  view outside any disclosure (the Figure dialog's alt text, caption, and label). If a field inside a closed
  disclosure has a problem, the disclosure opens and its summary is marked, and what's wrong is said where it is seen
  without opening anything.

## What to load

```html
<link rel="stylesheet" href="/admin/draft-inator/editor/editor.css">

<script src="/admin/draft-inator/editor/forms.js"></script>   <!-- first: draws the blocks' forms -->
<script src="/admin/draft-inator/works.js"></script>          <!-- the works a writer can cite (draft-inator works) -->
<script src="/admin/draft-inator/citation.js"></script>
<script src="/admin/draft-inator/figure.js"></script>
<script type="module" src="/your/edit-page.js"></script>
```

All plain files from `src/`, with no dependencies and no inline scripts, styles, or handlers, so a strict Content
Security Policy is fine (`script-src 'self'`; `img-src 'self' blob: data:` for upload previews).

## Mounting it

```js
import { mountEditor, renderArticle } from '/admin/draft-inator/editor/editor.js';

const editor = mountEditor(document.querySelector('#edit-here'), {
  text: pageMarkdown,                 // or an async function that fetches it
  render: md => mySiteMarkdown(md),   // your Markdown renderer; it must escape raw HTML
  previewClass: 'essay',              // your article class, so the preview looks like the page
  label: 'Editing this page',
  save: async text => { await openPullRequest(text); return 'Pull request opened'; },
  done: text => showPageAgain()
});
```

| Option | Meaning |
|---|---|
| `text` | The Markdown to edit, or an async function that returns it |
| `render(markdown)` | Markdown to HTML for the preview. Without it, the preview shows plain paragraphs |
| `save(text)` | Adds Save. Whatever it returns is shown; if it throws, the error is shown and nothing is lost |
| `done(text)` | Adds Done, to leave the editor |
| `reset()` | Adds File → Start again from the sample, which loads the text it returns (no button in the head) |
| `label` | The badge on the box ("Editing") |
| `textLabel` | The editable text's accessible name ("Notes"), in the text box and Tidy view; default "The article, in Markdown" |
| `previewClass` | Your article class; your styles win over the editor's defaults |
| `images` | `[{ label, path, url? }]`: images a figure can use. `url` if the path isn't where the browser finds it |
| `publicFolder` | Where uploads are written in tags (default `/uploads`) |
| `storageKey` | Keep the draft, small uploads, and the view in this browser under this name. Off by default. The page's own text always loads; a kept draft that differs is offered (Restore or Discard; **Set aside** when versions are on, which keeps it as a version), with a warning if the page has changed since, and is forgotten after a successful save. Each tab keeps its own copy (`<storageKey>:draft:<tab>`), so two tabs of one page never overwrite each other's; on opening, each kept copy is offered in turn, except one a tab open now is keeping (see Versions, "Two tabs"). It doesn't turn versions on |
| `versions` | Versions of the text (see Versions). `false` or absent: none, and no IndexedDB copy is made. `true`, or `{ key, limits, timing }`: kept in this browser. Or your own store (`{ list, read, add, … }`, or `{ store, timing, outbox, key }`) |
| `merge` | Merging, when your `save` is refused with `conflict` or a newer version arrives: `{ fetch, accepted, extraItems, onExtraItem }`, all optional (see Merging) |
| `zones` | Your audience zones, `zones(text)` → `[{ start, end, zone }]` (and `marker`, `problem` entries): parts of a text for some readers only. Merges, and the merge view's check before Accept, use them so words never change who can read them without a person deciding (see Merging) |
| `zoneLabel` | `name => words`: a zone's readers in words for the merge view ("members only"). Called with `null` for text outside every zone (the text's own readers, such as "members" in an entry only members can read); "everyone" if it returns nothing. Default: only “members” |
| `fullWindow` | Fill the window instead of a box |
| `layout` | The first arrangement: `'split'` (default), `'stacked'`, `'write'`, or `'preview'`. A choice the writer made, remembered under `storageKey`, wins |
| `layoutKeys` | `false` turns off the arrangement keys (⌘\ and ⌥⌘1 to ⌥⌘4), for a host that uses them itself; View → Arrangement then shows no keys. Default on |
| `math` | `{ katex, macros?, refNames? }`: math, numbering, and cross-references (see Equations and cross-references) |
| `tidy` | `{ codemirror }`: Tidy view (see Tidy view) |
| `blocks` | Only these blocks, such as `['citation']`. Default: every block the page loaded. Others get no button, and their tags stay as text |
| `importer` | Turns on Import citations: `{ process, describe?, onRecords?, siteCache?, recordId? }` (see Importing citations) |
| `citations` | Formatted citations in the preview: `{ compileHTML, cache, citationStyle? }` (see Formatted citations in the preview) |
| `showImport` | Show the Import citations button even without an importer (disabled) |
| `collection` | A collection in `window.DRAFT_COLLECTIONS`: adds the Details panel, and `text` becomes the whole file (see below) |
| `fields` | Or the collection's fields directly |
| `entries` | Entries by collection: choices for relation fields, keyword suggestions (values the collection's other entries use), and places for an order field. Default: `window.DRAFT_ENTRIES` |
| `slug` | The page's slug, so it isn't counted among its collection's other entries |
| `bodyOnly` | Body-only mode, whatever `collection` or `fields` say: the text box holds the whole text given, and nothing is split off (see API for hosts) |
| `header` | An element of your own, shown above the toolbar and text (above Details, if there is one) (see API for hosts) |
| `toolbarStore` | Where a writer's own toolbar layout (View → Customize toolbar…) is kept: `{ get(), set(layout \| null) }`. Default: this browser's `localStorage`, one layout per person (see Commands and the toolbar) |
| `toolbarRows` | `{ format?, insert?, view? }`: `false` leaves that row of buttons out (not drawn, not in Customize…; its commands stay in their menu). Default: all three (see Commands and the toolbar) |
| `file` | Which items the File menu has: `{ new, open, importFile, importCitations, save, saveVersion, versions, settings, export, print }`, each `true`, `false`, or your own function (see The File menu). Default: what the editor can do on its own, with the options given |
| `meter` | The limit meter, a thin bar between the menus and the text, shown when the document has a limit (see The limit meter). `false` hides it; the status line still shows the word limit. Default `true` |
| `tools` | Which items the Tools menu has: `{ count, compare, authorship, cues, items }`. `count` (Count…; `wordCount`, its first name, still works) is `true` (the default), `false`, or your own function; `items` are your own tools, `[{ id, label, run(editor) }]`, after the editor's. `tools: false` takes the menu out (see The Tools menu) |
| `openFiles` | `false` takes Import a file out of File. The older name for `file: { importFile: false }`, still read |
| `import` | `{ sources: [{ id, label, pick(editor) }] }`: the host's own places to import from, such as Google Docs… with its own sign-in; each is a File item after Import a file…, and what `pick` returns (`{ name, docx }`, `{ name, html }`, `{ name, markdown }`, or `null`) is brought in as a file is. See [Importing from Google Docs](import-google-docs.md) |
| `document` | The article's own document settings, for a body-only host that keeps them with the page (see Document settings). With the Details panel, the front matter's `document:` key wins over it |
| `documentDefaults` | The site's document settings, merged over `window.DRAFT_DOCUMENT` (this wins, key by key) |
| `documentDialog` | `{ applyLabel }`: the words on File → Document settings…'s button. Default "Save" with the Details panel (the editor writes the front matter itself) and "Apply" in body-only mode (the settings go to you, and are stored with your own Save) |

This table covers the options explained on this page; every option, including `edit`, `tools`, `contextMenu`,
`pageView`, `layouts`, `insert`, `figures`, `boxes`, `cues`, `actor`, `people`, `comments`, and `mode`, is in
[the API reference](api.md#mounteditor-options).

`mountEditor` returns the editor object ([every member](api.md#the-editor-object)): `text` reads and replaces the
Markdown; the rest are for hosts (below).

Saving is the site's job. A site might open a pull request, commit to a draft branch, or post to its own server.
draft.inator never decides where text goes.


**Your Markdown renderer must escape.** draft.inator hands the article to the renderer you pass as `render`. marked,
which the demos use, doesn't sanitize: it leaves a picture's description unescaped (`![x" onerror="…"](a.png)` becomes a
real attribute) and passes `javascript:` addresses through. The demos' renderer (`demo/editor/setup.mjs`) shows the
overrides: raw HTML shown as text, links and pictures limited to safe addresses, descriptions and titles escaped. A
strict Content Security Policy stops inline handlers from running either way, but the markup should be right.

## The File menu

What File holds is the host's decision (Randal, 24 Dec 2026): a CMS may export and print its own way, or not at all,
and only a host with a list of documents can offer Open…. The `file` option says which items exist. An item turned
off is **absent, not grayed**. Each key is `true` (the editor's own), `false` (absent), or a function of yours, which
the item calls with the editor (what `mountEditor` returns) after any typing still waiting is sent.

```js
mountEditor(el, {
  text, render, save,
  file: {
    new: editor => startAnEntry(),              // only a host knows where a new document goes
    open: editor => showMyEntryList(),          // only a host has a list of documents
    export: ['markdown', 'html'],               // or [] for none
    print: false                                // a CMS that prints its own way
  }
});
```

| Key | Menu item | Default | Why |
|---|---|---|---|
| `new` | New | Absent; your function shows it | The editor has nowhere of its own to put a new document. `true` alone shows nothing. No shortcut: browsers keep ⌘N |
| `open` | Open… | Absent; your function shows it | Opens *another* document from your list (cms.inator's entries). `true` alone shows nothing. ⌘O stays the browser's |
| `importFile` | Import a file… | On | Brings a Word, Markdown, or text file into *this* article (replacing it or at the cursor). It was "Open a file…" until 24 Dec 2026; the command and its `'open-file'` events are unchanged. `openFiles: false` still turns it off; `file.importFile` wins when both are given |
| `import.sources` (not under `file`) | The host's own (Google Docs…) | Off | After Import a file…: each source's `pick(editor)` gives a `.docx`, Google Docs' HTML, or Markdown, brought in as a file is ([Importing from Google Docs](import-google-docs.md#a-hosts-own-google-docs-source)) |
| `importCitations` | Import citations… | On with `importer`; grayed with `showImport` alone | As before. `false` takes it out; `true` without an importer shows it grayed |
| `save` | Save (⌘S, Ctrl+S) | On when you pass `save(text)`, or versions are on | Does exactly what the Save button does: your `save`, then (with versions) a saved version once yours succeeds; with versions and no `save`, a saved version only. `false` takes it out of File, takes the head's Save button away too, and leaves ⌘S to your page and the browser (for a host with its own Save that also covers its fields: call `editor.saveVersion()` after yours succeeds). `true` can't add it without one of them |
| `saveVersion` | Save a named version… | On with versions | Asks for a name, then makes a saved version with it (it doesn't call your `save`). `false` takes it out; a function of yours replaces it |
| `revert` | Revert to last save, Revert to a named version ▸, and the head's Revert button | On with versions | Goes back to the last saved version, or to one of the five newest named ones (More… opens Versions…), asked first; what you had is kept as a version (`before-revert`) and the target restored as Restore does. With `save: false` and your own store, it goes back to the versions you saved (`editor.saveVersion()`). Absent without versions; `false` takes the items and the button out; a function of yours shows File → Revert… and the button, and replaces it. See [Revert](versions-and-save.md#revert) |
| `close` (with `context`, `doneLabel`, `discard`) | Done (⌘Enter) and Discard changes…, in File and the head | Absent; your function shows them | 0.7.0. Done saves through Save's path, then calls your `close({ reason: 'done', text })`; Discard changes… asks, keeps a `before-discard` version, puts back the opening text, and calls `close({ reason: 'discard', text })`. Save stays, secondary. See [Done, Save, and Discard](versions-and-save.md#done-save-and-discard) |
| `versions` | Versions… | On with versions | Opens the Versions panel. A function of yours wins, with or without versions: cms.inator opens its own History page, which restores whole files. `false` takes it out |
| `settings` | Document settings… | On | The editor's own dialog (see Document settings). `false` takes it out; a function of yours replaces it |
| `export` | Export ▸ Markdown (.md), Markdown, plain…, HTML (.html), PDF | `['markdown', 'plain-markdown', 'html', 'pdf']` | Formats, in that order; others are ignored. `true` for all, `false` or `[]` for none. PDF needs Print |
| `print` | Print… (⌘P) | On | The article on paper (see Printing and PDF). `false` takes Print (and Export ▸ PDF) out and leaves printing entirely to your page: the editor's print stylesheet and ⌘P are off too. A function of yours replaces it. An object is the editor's own Print, set up: `{ render, page, urls, justify, runningHead, pageNumbers, notesHeading, referencesNumbered }` |
| `more` | Your own items, after Versions… | None | `[{ label, run(editor) }]`, or `{ label, items: [{ label, run }] }` for a submenu. The demo's File → Simulate someone else's save is one |

**Export ▸ Markdown** downloads the text exactly as it stands, front matter included when the editor holds it, as
`<slug>.md` (the `slug` option), or the title made into a file name, or `article.md`. **Export ▸ HTML** downloads one
standalone file, `<slug>.html`: the article as the preview draws it (citations and endnotes formatted when the editor
has the site's records, figures, tables, and math as MathML), with a small stylesheet of its own and no scripts. An
image only this page can reach (an upload not yet saved, a site's sample image, any image on the same site) is put
in the file as a `data:` address, so the file works anywhere; an image elsewhere is left at its full address (and
needs the network). The file says when it was exported, in a `<meta>` and a line at the end. With versions on,
both exports also name the version they come from, or say "unsaved changes" when the text has changed since the
newest version: the HTML in `<meta name="draft-inator-version">` (and `draft-inator-version-id`) and its last line
("Exported from draft.inator, 2026-12-24 15:00 UTC, from the saved version of 2026-12-24 14:02 UTC, “sent out”"), the
Markdown in an HTML comment added as its last line (`<!-- Exported from draft.inator, …: … (version <id>). -->`),
which Markdown renderers don't show. With versions off, the Markdown is the text exactly, as before. **Export ▸ PDF (by printing)…** is
Print: choose "Save as PDF" in the print dialog. It is in the menu because that is where writers look for it; the
editor doesn't make PDFs itself in the browser (the browser's are better than any made in a page). A host or server
that wants PDFs without a dialog uses `printDocument` with headless Chrome (see Printing and PDF).

**Export ▸ Markdown, plain…** (`'plain-markdown'`) is for using the article somewhere else: GitHub, Pandoc, or a blog.
It opens a dialog that lists what ordinary Markdown can't hold, and **Download** saves `<slug>-plain.md`. The article
isn't changed. It is the preview control's copy, as HTML and PDF are. See [Plain Markdown](#plain-markdown). A host
that lists its own formats adds `'plain-markdown'` to have it.

Downloads use a `Blob` and a temporary link, so a strict Content Security Policy is fine.

**Print** (File, or ⌘P in the editor, or with nothing focused when it is the page's only editor) prints the article on paper, as a paper (see Printing and PDF, below). The
browser's own Print (its menu, or ⌘P with focus elsewhere on your page) still prints the article alone, as the preview
draws it, even in Write only, Print, and Annotated: the editor's menus, text, and status line, and everything else on your page, are left
out, and breaks are honored. That fallback works by marking the elements from `<html>` down to the preview
(`di-print-path`) and hiding everything beside them in print (`editor.css`, "Print"). While the editor is hidden (the
`hidden` attribute, on it or on a part of your page holding it), your page prints as usual. A host whose own layout
clips its content in print (a fixed height, `overflow: hidden`) on the way to the editor should undo that in its
print styles.

### Plain Markdown

What **Export ▸ Markdown, plain…** writes for each thing the editor draws. Everything here that drops or flattens
something is listed in the dialog, with a count.

| In the article | In the copy |
|---|---|
| Front matter | Left out, its fields named |
| `{cite …}` | The words readers see, and the list of works as a heading and a numbered list, where the article has it |
| `{figure …}` | `![alt](address)`, then a paragraph: **Figure 2.** and the caption, with the credit and license in parentheses. The address is as written. A live figure, or a picture with no address others can reach, is its alt text in italics |
| `{table …}` | **Table 1.** and the title above the table, and the caption below |
| `$$…$$ {#eq:…}` | `$$…$$ (3)`. Math in a line stays `$…$` |
| `{ref fig:…}` | Its words: Figure 2. One that points to nothing is kept as written |
| `{box …}` | Its title in bold, then ordinary paragraphs |
| `{align …}` | Ordinary paragraphs |
| Page, column, section, and "stop wrapping" breaks; headers and footers | Left out |
| `{space …}` | An ordinary space, or a non-breaking one where it keeps words together |
| `{break line}` | A backslash at the line's end, or `<br>` in a table or a heading |
| Footnotes | `[^1]`, as written. A note nothing in the copy points to is left out |
| `++underline++` | The words, without the underline |
| `x^2^`, `H~2~O` | As written, which Pandoc reads |
| Comments, `comment:` in any tag, and `<!-- … -->` | Left out |
| Passages for other readers | Left out |
| A tag the editor doesn't know, or one with a mistake | Kept as written, without its `comment:` |

Figures, tables, notes, and appendices go where the document's settings put them; footnotes go where the other tool puts
them. Exporting the result again changes nothing more. A passage with a mistake is left out, and the dialog says which
line. Where a mistake leaves it unsure which words a passage holds (an `{access end}` with no start, say), no file is
made, and the status line says where.

## Printing and PDF

File → Print… (and ⌘P inside the editor) prints the formatted document itself, set as a paper, never the editor.
Comments are never in it. File → Print with comments… is a separate item, shown when the page has comments, that prints
the drawn pages at three quarters of their size with the comments in the right margin. It is offered only where the
editor prints its own pages: not with a host's `print` function, `print.render`, or `print: { pages: false }`.
The editor builds one HTML document for paper (`src/editor/print.js`), writes it into a hidden `<iframe>` of its own,
and prints that frame: the editor's chrome, your page, its styles, and dark mode never reach the paper, and your page
is untouched. The frame's stylesheet is adopted through the CSSOM (`adoptedStyleSheets`), not inlined, so a strict
`style-src 'self'` policy doesn't block it. What it prints is the preview as drawn (formatted citations, MathML,
pictures put in as `data:` addresses when only this page can see them), or, with `file: { print: { render } }`, the
text rendered again through your renderer (for a host whose preview `render` draws nothing, `render: () => ''`).

**WebKit ignores `@page { size }`** (Safari, 27.2): its print window's paper holds, upright unless the writer chooses
otherwise. Drawn landscape pages are turned a quarter there to fill upright paper (`turnedPrintCSS`, print.js), by a
container query on the paper's width, since `(orientation)` answers for the print frame. A browser that honors the size
never turns them. What CSS can't mend is said before printing, in WebKit only and once for each size (`askPaper`,
`paperToChoose`): a paper other than the locale's Letter or A4, and Landscape where the text flows onto the paper
(`print.render`, or `print: { pages: false }`). Otherwise a landscape page prints as drawn pages from every view there.

**File → Print across sheets…** (`tiles.js`) is shown where a page is larger than the locale's everyday paper, and where the
editor prints its own drawn pages. It lays each page over several sheets at full size, overlapping, each cut only
where it lies over another. Its lines, registration marks, and words are all in what is cut off or what the next sheet
covers, so none is left once joined; only small gray corners stay, where the page ends. The choice is made each time and never saved.

What prints, and how:

| | On paper |
|---|---|
| Text | A serif face already on the reader's system (`SERIF`: Iowan Old Style, Palatino, Charter, Cambria, Noto Serif, DejaVu Serif, Georgia; nothing is fetched), 11 pt on 1.4, justified and hyphenated in the document's language (`justify: false` for ragged right), paragraphs indented after the first, widows and orphans of 3 |
| Page | `@page` size and margins: the document's `page.size` (with `page.width` and `page.height` when it is `custom`), `page.orientation`, and `page.margin.*` ([document settings, "Page"](document-settings.md#page)) where they say more than `auto` and the paper's own, then `page: { size, margin }` from the print option (`'A4'`, `'Letter'`, `'Legal'`, `'A5'`, or `'custom'` with a `width` and a `height`; one CSS length or `{ top, right, bottom, left }`), then the locale (Letter in the US, Canada, and the others that use it; A4 elsewhere). Margins 25 mm by 30 mm on A4, 1 in by 1.25 in on Letter, for a readable measure; an inch on a custom paper, less on a small one. On a short page (A5 on its side), pictures are at most four fifths of the text's height |
| Headers and footers | The six slots of the document's settings (`page.header.*`, `page.footer.*`) as `@page` margin boxes (Chromium 131 and later): by default the title, shortened, at the upper right from page 2, and the page number centered at the foot. `{page}` and `{pages}` are the page counters; a section's title and a section's own blocks by a named page per section. `pageNumbers: false` empties the numbers; `runningHead` (`false` or a string) is what `{title}` reads. When the document's headers, footers, or numbering are its own, or in Pages layout, the editor prints the drawn pages instead (below) |
| Headings | Kept with what follows (`break-after: avoid-page`, and a small keep-with-next box Chromium honors), never split |
| Figures and tables | Never split (`break-inside: avoid`), captions inside them so they stay together; numbers in bold ("Figure 2."); a figure's credit on a line of its own. Tables as papers set them: rules above and below and under the header, no lines between columns, centered, the title above and the caption below at the table's width; a long table repeats its header on each page |
| Equations | Centered, their numbers flush right |
| Cross-references | As their numbers and words ("Figure 2", "Eq. 3"), as plain text |
| Links | As their words. `urls: true` adds each web address after it |
| Footnotes | As endnotes, under "Notes" (`notesHeading`), before the references |
| References | Hanging indents and no numbers; numbered for a numeric citation style (`citations.citationStyle` Vancouver, IEEE, AMA, Nature, …, or `referencesNumbered`) |
| Breaks | `{break page}` and a section break on a new page break the page; `{break column}` breaks the column (not in Firefox: see below); a section with `orientation:` prints on pages that lie that way; a section with `columns:N` prints in N columns, with its `gap:` and `divider:`. Safari ignores CSS columns on paper, so Print uses the drawn pages for an article with columns and sets them as a grid (`print-columns.js`); a downloaded page, or `pages: false`, printed from Safari has one column. The on-screen markers are emptied, not drawn |
| Boxes | `{box}` prints with its border and fill, the fill lighter (box.js's print palette, mixed with white for a custom color); a short box never splits; a floated box still floats beside the text. The paper stylesheet carries `BOX_CSS`, then `PRINT_BOX_CSS`, and the boxes' custom values as rules keyed on their `data-di-box-*` attributes (`boxValueCSS`), so neither a style attribute nor a script is needed, in the frame or in `printDocument`'s HTML |
| Live-only things | Never printed: buttons, chips, cite.inator's citation panel and note actions, back-links, hover previews, and anything marked `[data-print-live]`, `[data-print="hide"]`, or `.di-no-print` |
| Dark mode | Never: the paper document is `color-scheme: light only`, black on white |

**JS figures.** A live figure ([Live figures](#live-figures)) puts its
static copy, an SVG or an image, in an element marked `data-print-static`, and its live version in one marked
`data-print-live`. On screen the static copy is hidden (`editor.css`); in print, and in the paper document, the live
one is hidden and the static one shown. That's the whole hook: a renderer that gives both prints correctly.

**What CSS can't do** (Chromium, Dec 2026), and what happens instead:

- **Notes at the foot of their page** (`placement.footnotes: page_foot`): there's no `float: footnote` in any browser,
  so footnotes print where the preview draws them: at the end of the section that first refers to each (the
  preview's line saying so, `.di-notes-said`, doesn't print). A real typesetter (docs.inator) can do it, from
  `numberDocument(…).placement` (each footnote's `place` is `page_foot`).
- **Odd and even page starts** (`{break section | start:odd}`): `break-after: right` and `left` break the page but
  don't add a blank page to reach the right side, so they act as a plain page break.
- **Restarting or offsetting page numbers, and counting a section's pages**: `counter-reset: page` in an `@page`
  rule resets every page it applies to, and on an element it is ignored (tested, Chromium 159). So `printHTML`'s
  `{page}` always counts from 1, and `{section-page}` and `{section-pages}` work only with one section. The editor
  prints the drawn pages when a document needs these (Pages layout, below).
- **Running heads that follow each heading** (`string-set`): not in Chromium, so `{heading}` is empty in `printHTML`; the
  editor prints the drawn pages, which have it. A section's title, and a section's own
  header and footer blocks, work by named pages, which start each section on a new page in `printHTML`.
- **A column break in Firefox** (`{break column}`): Firefox doesn't support `break-before: column`, so it ignores the
  break and the column fills as usual. Column breaks work in Chromium and Safari.
- **Page numbers in Firefox and Safari**, which don't draw `@page` margin boxes: the browser's own "Headers and
  footers" option is the fallback, and so is headless Chrome's footer template (below).
- **Balanced columns across a page break, and column spans**: a section with columns flows column by column and may
  leave the last page's columns uneven.
- **Keeping a heading with its paragraph** is only nearly guaranteed: Chromium honors `break-after: avoid` within
  limits, so the stylesheet also reserves a little room after each heading.

**For hosts and servers: `printDocument`.** The same paper document without the editor, from the Markdown, pure (no
window needed: Node 22, a Worker, a build), with the stylesheet inlined:

```js
import { printDocument } from './draft-inator/editor/editor.js';
import { resolveDocument } from './draft-inator/editor/document.js';

const html = printDocument(body, resolveDocument({ site, article }), {
  render: md => marked.parse(md),           // the site's Markdown renderer
  components: { citation, figure },         // the blocks, when there's no window.DraftForms (load them as the tests do)
  citations: { compileHTML, cache },        // cite.inator's compiler, for formatted citations and references
  math: katex,                              // MathML equations
  page: { size: 'A4' }, locale: 'en-GB', urls: false
});
```

`printHTML({ article, title, … })` (print.js) does the same from HTML you have already rendered, and `printCSS(…)`
gives the stylesheet alone, for a page under a strict CSP that adopts it. In the editor, `editor.printHTML()` resolves
to exactly what File → Print… prints.

**A PDF with headless Chrome** (Playwright here; Puppeteer is the same):

```js
const { chromium } = require('playwright');
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html, { waitUntil: 'load' });           // pictures loaded first
await page.pdf({ path: 'paper.pdf', preferCSSPageSize: true }); // the document's own @page size and margins
await browser.close();
```

`preferCSSPageSize` keeps the paper's size and margins. Chromium before 131 (or a renderer without margin boxes) can
number pages with its own footer instead: `page.pdf({ …, displayHeaderFooter: true, headerTemplate: '<span></span>',
footerTemplate: '<div style="font: 9pt serif; width: 100%; text-align: center"><span class="pageNumber"></span></div>' })`
with `printDocument(…, { pageNumbers: false })`. `test/browser/print.check.cjs` makes the demo's sample article into a
PDF this way and checks its pages, captions, and equation numbers.

## Pages layout

View → Layout → **Print** (called Pages until 0.7, and still `'pages'` in code) shows the preview as pages of the paper's size, as they print: the print stylesheet, the
document's paper and margins, and its six header and footer slots, with page and column breaks, sections (on a new
page, continuous, or on an odd or even page, with a blank page between when needed), and sections in columns. **Web**
is the preview as before, flowing as a site shows it. Which one the editor starts with, and which it offers, is the
app's choice, not the document's: `pageView: { default: 'web' | 'pages' | 'annotated', offer: ['web', 'pages'] }` (a CMS: Web; a
paper app such as docs.inator: Print). The writer can switch; it's never saved in the page. `editor.pageView` reads and
sets it.

Browsers don't show CSS paged media on screen, so `src/editor/paginate.js` lays the paper article into page boxes
itself, measuring as it goes. Each block goes on the page while it fits; a paragraph or list item that doesn't is split
at a line (never inside a word, leaving at least two lines); lists, quotes, boxes, columns, notes, and tables (by rows,
their header repeated) are split between their parts; headings, figures, equations, and code are kept whole, and a
heading is kept with what follows. In a section with columns, the columns are balanced on each page and go on across
the page break; a box that doesn't fit goes on in the next column, and only from the last column on to the next page
(a box elsewhere moves whole to the next page if it fits there). Each page then gets its slots (`src/editor/pages.js`). It runs once typing pauses and the browser is
idle, in steps that give way to typing, and a newer run stops an older one; the pages are built off screen and then
swapped in, so a long document doesn't lag typing. The pages sit in a shadow root with the print stylesheet adopted
(allowed under a strict CSP; no inline styles or handlers), scaled to the pane's width as a picture is, so their lines
break as they print. Scrolling the text and the pages keeps them roughly in step, as in Web. Moving the cursor
follows it to the line that holds it, so to the right column and, for a paragraph split between columns or pages, the
right part, which is marked briefly; when that line is already in view (a whole page can be), it is marked without
scrolling. Scrolling the pages to the part of a split paragraph brings that paragraph's start to the top of the text.

A line above the pages says how many there are, the paper, and the sections. In the [preview's bar](#the-previews-bar),
**Page…** opens Document settings at the Page tab; clicking a
header or footer on a page opens the tab at that slot, for that page's section. The Page tab chooses headers, footers,
and margins on a small page, to scale, and reveals the chosen one's editor beside it; **Edit for this section in the
text** goes to (or writes) the section's block, for anything richer than text and tokens: a block whose first line
starts with an image lays out as a masthead (an icon, a title, and a small line under it). Insert → Header or footer
writes a block at the cursor. A section break's `first_page:` (`same`, `no_header`, or `blank`) and the document's
"Section first pages" say what each section's first page carries. See [document settings,
"Page"](document-settings.md#page).

**Annotated** (Randal, 1 Jan 2027: "Print, Web, Annotated … mostly for printing or just getting a big picture view") is
the same pages, each made smaller on paper of its own size (`frameSheets` in `comment-notes.js`), bordered, with its
comments in the margin that leaves and a line from each to its words. The notes and lines stand over the preview's pane,
so they are in no export. In a small preview the notes take more of the paper, so they can be read; a page with more
notes than it holds has longer paper on the screen, and on paper what doesn't fit follows on a page of its own. It comes
with Print wherever comments are on; `pageView: { annotated: false }` leaves it out. **Print shows no comments at all,**
since it is the page as it prints, and **Web** highlights them (View → Show comments in preview) and shows one while its
words are pointed at or focused (WCAG 1.4.13: it can be moved onto, and Escape puts it away). Printing from Annotated
prints it as it looks; every other view prints without comments.

**Print uses the drawn pages** when the layout is Print or Annotated, and whenever the document's headers, footers, or numbering
are its own or a section sets its own (`customPages`): File → Print… then prints the sheets themselves, one to a sheet
of paper (`@page { margin: 0 }`), so Firefox and Safari, which draw no CSS margin boxes, print the same headers and
footers, and restarts and section counts work. Otherwise it prints as before (above). `file: { print: { pages: false
} }` always prints the CSS way. Safari prints the drawn pages as shown; printed the CSS way, it shows only its own
header and footer (the page's title and address, the date, and "Page 1 of 3"), if the reader turns them on.

Not done yet: rulers; notes at the foot of their page; a section that changes paper size or margins; the page limit using the real page count in Pages.

## The Edit menu

Edit sits between File and View, and is configured the same way (Randal, 24 Dec 2026): the `edit` option says which
items exist; an item turned off is **absent, not grayed**; each key is `true` (the editor's own), `false`, or a function
of yours, called with the editor. `edit: false` takes the whole menu away, and leaves ⌘F to the browser.

```js
mountEditor(el, { text, render, edit: { paste: false, find: false } });   // a host with its own Find
```

| Key | Menu item | Default | What it does |
|---|---|---|---|
| `undo`, `redo` | Undo (⌘Z), Redo (⇧⌘Z; Ctrl+Shift+Z) | On | The text pane's own Undo history, as the keys do: one history, whichever you use |
| `cut`, `copy` | Cut (⌘X), Copy (⌘C) | On | The selection in the text, through the browser's own cut and copy (or the Clipboard API where that is refused). With nothing selected, it says so |
| `paste` | Paste (⌘V) | On where the browser lets a page read the clipboard (`navigator.clipboard.readText`) | Pastes plain text at the cursor, reported as a `paste`. Where the browser has no such API the item is left out, and where it refuses (the writer said no to its prompt) it says to press ⌘V, which always works |
| `selectAll` | Select all (⌘A) | On | All of the text |
| `find` | Find… (⌘F) | On | The Find window (below). `false` leaves ⌘F to the browser; a function of yours gets ⌘F too |
| `findInVersions` | Find in versions… | On with the editor's own Versions panel | Opens the Find window with **All versions** chosen. A function of yours shows it either way |

**The Find window** (Edit → Find…, or ⌘F anywhere in the editor; the selection, up to 1,000 characters, becomes the search) is a
small window over the editor that stays open while you write (Randal, 24 Dec 2026; laid out after BBEdit's Find window,
in the editor's own look). It opens at the top right of the browser window, over the preview, and can be moved: drag
its title bar, or focus the title bar (Tab) and use the arrow keys (Shift for steps of 50 pixels). It is always kept
inside the browser window, also when the window is made smaller, and it opens where you left it for the rest of the
session (`sessionStorage`), as do its options. Escape (or ×) closes it and puts the cursor back in the text, with the
current match selected.

- **Find:** and **Replace:** are boxes on the left, in a monospace font and several lines high: Enter in Find is
  Next, Shift+Enter Previous, and Option+Enter (Alt+Enter) puts in a new line (a literal search can span lines).
  Enter in Replace is Replace & find.
- **The buttons** on the right: **Next** (the default), **Previous**, **Find all** (every match listed under the
  status line, by line, each one a button that goes to it); then **Replace** (the selected match; the first press goes
  to the next match, so you see what would be replaced), **Replace all** (every match as **one Undo step**), and
  **Replace & find** (replace, then go to the next). ⌘G and ⇧⌘G work from the text, the window, the preview, and the
  Versions panel; with the window closed they go to the next or previous match in the text and say where.
- **Matching:** **Case sensitive**, **Entire word** (not inside a longer word, in any script), **Grep (regex)** (a
  JavaScript pattern; `$1`…`$99`, `$<name>`, `$&`, and `$$` in Replace work as in JavaScript), and **Show matches**
  (on by default).
- **Search in:** **This text** or **All versions** (where versions are on), and **Wrap around** (on by default: after
  the last match, Next goes on from the top; off, it stops and says "No more matches after this point").
- **The status line** says "8 matches found.", "Match 3 of 8.", "No matches.", or what is wrong with a pattern, and,
  for a match inside a marker, which marker.

**Every match is shown** (Randal: "it said it found hits, and I couldn't tell what was highlighted"). With Show
matches on, every match in the text has a strong yellow background with a thin outline, and the current one a
stronger orange background with a thick outline, scrolled to the middle of the pane; with it off, only the current one
is marked. In the plain text box the marks are drawn on a layer behind the text (the box goes see-through, so the words
stay crisp), in Tidy view by CodeMirror; a match inside a chip marks the whole chip, and one inside a table or figure
card outlines the card. The preview marks the same matches in its words where the browser has the CSS Custom Highlight
API (Chrome, Edge, Safari 17.2+, Firefox 140+), a text node at a time (so not across a link or emphasis, nor in what a
marker draws). The colors are `--di-hit-bg`, `--di-hit-line`, `--di-hit-cur-bg`, `--di-hit-cur-line`, and
`--di-hit-ink`, with light and dark values; the text on each keeps at least 4.5:1 contrast.

- **Markers are never broken.** A match inside (or across the edge of) a citation or figure marker, math, a
  cross-reference, a break, or a wrapped table's `{table …}` or `{/table}` line is found, and the status line says where it is;
  Replace refuses it (edit the block with its form, ⌘E), and Replace all leaves it and says how many it left. A
  replacement that would change a marker beside a match (a `$` that would pair with the math after it) is refused as
  a whole. In **Tidy view**, matches inside chips are found in the marker's text, and the status line says "inside a citation
  marker, shown as a chip"; a table shown as a card can be searched and replaced in.
- **Regular expressions are checked and time-limited.** A pattern that isn't valid is said in the window (and not
  searched). A repeat inside a repeat, such as `(a+)+`, is refused before it runs, since it can take exponential
  time. A pattern is matched a line at a time, as grep does (so a match never spans lines), and a search that takes
  over 200 ms (on a version, or the text) stops there and says so; Replace all then refuses, as it would miss some.
- **All versions** searches every version with the same query and options, newest first, a page at a time; the
  Versions panel opens beside the text and what it found is listed in a dialog over it (see Versions). Replace isn't offered there: versions
  are the history, and stay as they were.

`edit-menu.js` has the pure parts (`resolveEditMenu`, `compileFind`, `searchText`, `nextMatch` with Wrap around,
`findStatus`, `matchLines`, `replaceMatches`, `expandReplacement`), and `floating.js` the window's place
(`clampPosition`, `nudgePosition`), tested in Node; `find-dialog.js` has the window and `find-highlight.js` the marks.
`test/browser/find-and-versions.check.cjs` checks the window in headless Chromium.

**Undo and versions.** The editor's Undo is the text pane's own: it lasts for this sitting, and is gone when the page
is reloaded. Older states are in Versions (File → Versions…), kept as you work, so going further back than Undo
reaches is Restore, not Undo.

### Keys

The editor listens only while focus is inside it, so your page's own keys are untouched. ⌘ on a Mac, Ctrl elsewhere,
shown that way in the menus.

The text pane shows its focus ring (a blue inner border) only when the keyboard brought focus there: Tab, Enter on a
menu item, or Escape from a dialog. After a click in the text, or a menu item chosen with the mouse (File → Start again,
a dialog's Close), focus still goes to the text, with its caret, but without the ring, which otherwise flashed on and
off as the next menu took focus. `test/browser/focus-ring.check.cjs` checks it in headless Chromium.

| Keys | Does | Notes |
|---|---|---|
| ⌘S | Save | Only when File has Save (your `save`, or versions); anywhere in the editor (the text, Tidy view, the Details panel). Otherwise the browser's |
| ⌘P | Print… (the article on paper) | Only when File has Print, and only inside the editor (the text, Tidy view, its dialogs), or with nothing focused when it is the page's only editor; elsewhere the browser's, whose print the stylesheet limits to the preview |
| ⌘B, ⌘I, ⌘K | Bold, italic, link | In the text |
| ⌘E | Edit the block at the cursor | In the text |
| ⌘M | Equation | With math on |
| ⌘⌥M (Ctrl+Alt+M) | Insert → Comment… | Anywhere in the editor, outside its dialogs. ⌘⌥M is also Google Docs' comment key. On a Mac it can be "minimize all" in some apps, not in browsers; on Windows, Ctrl+Alt is AltGr on some keyboards, so a key press reported as AltGr is left alone (it types its character). `comments: false` frees it |
| ⌘N, ⌘O | Not taken | Browsers keep ⌘N; ⌘O is left alone until Open… has a list everywhere ([versions and save](versions-and-save.md), "Shortcuts the browser already uses") |
| ⌘Z, ⇧⌘Z | Undo, Redo | The text pane's own (also in Edit); this sitting only, older states are in Versions |
| ⌘X, ⌘C, ⌘V, ⌘A | Cut, Copy, Paste, Select all | The browser's own, in the text; also in Edit |
| ⌘F | Find… | Anywhere in the editor, and with nothing focused when it is the page's only editor; in the Versions panel, Find with All versions chosen. Heard on the window before the page and the browser (Safari otherwise opens its own find); left alone in another field on the page and while one of the editor's modal dialogs is open. Left to the browser with `edit: { find: false }` or `edit: false` |
| ⌘G, ⇧⌘G | Next and previous match | As ⌘F: anywhere in the editor once there is a search (the text, the Find window, the preview, the Versions panel) |
| ⌘\ | Write only, and back | View → Arrangement's **Show or hide the preview**. From any arrangement to Write only; from Write only back to the last two-pane arrangement (Side by side, or Stacked if that was the last), so Stacked → Write only → Stacked and Preview only → Write only → the two panes used before. Keeps to `layouts`: without Write only, Preview only takes its place (**Show or hide the text**); with only Side by side and Stacked, it flips between them; with one arrangement, nothing. Anywhere in the editor (the Find window too), and with nothing focused when it is the page's only editor; not while a modal dialog is open |
| ⌥⌘1 to ⌥⌘4 | Side by side, Stacked, Write only, Preview only | Shown in View → Arrangement. Heard as ⌘\ is. A key for an arrangement `layouts` leaves out is left to the page and browser. Ctrl+Alt+1 to 4 elsewhere; read from the physical key, since Option changes the character on a Mac. Not when AltGr is held (where Ctrl+Alt is AltGr, it types ², ³, and so on), as with ⌘⌥M |

**Why these arrangement keys** (Randal, 25 Dec 2026: "keystroke shortcuts to switch between side-by-side and
edit-only… mostly in Tidy view with the preview at the side"). ⌘\ is the split-view key in VS Code and other editors,
and no browser (Safari, Chrome, Firefox, Edge) uses it; the text pane's own ⇧⌘\ (matching bracket) and ⌥⌘\
(indent) are left alone, since Shift or Option means it isn't the toggle. ⌥⌘ with a number is free in those browsers
(⌘1 to ⌘9 choose tabs, ⌃⌘1 is Safari's sidebar), apart from the editor's other keys (⌘S, ⌘F, ⌘G, ⌘E, ⌘M, ⌘P, ⌘K, ⌘B,
⌘I, Alt+Shift+arrows, ⌘⌥M), and Ctrl+Alt+1 to 4 isn't a Windows or GNOME shortcut. A host that uses them turns them off
with `layoutKeys: false`. Each change is announced to screen readers ("Write only."), and remembered with the
arrangement. `offered.js` has the pure parts (`layoutShortcut`, `toggleLayout`, `toggleLabel`, `layoutKeyNames`), tested
in Node; `test/browser/arrangement-keys.check.cjs` presses the keys in headless Chromium.

## The Tools menu

Tools comes after Format (Randal, 24 Dec 2026: "Word count first, and likely more"; it's Count… now). It is configured like File, by
the `tools` option; an item turned off is absent, not grayed, and with no items the menu itself is absent.

```js
mountEditor(el, {
  text, render,
  tools: {
    count: true,                                               // the default; false takes it out; a function replaces it
    compare: true, authorship: true,                           // Compare versions… and Who wrote what (with versions on)
    cues: true,                                                // Check cues… (where the Cite block is loaded)
    items: [{ id: 'readability', label: 'Readability…', run: editor => showMyReadability(editor.text) }]
  }
});
```

| Key | Menu item | Default | Notes |
|---|---|---|---|
| `count` | Count… | On | The editor's own dialog (below). `false` takes it out; a function of yours replaces it, called with the editor. `wordCount`, its name until Randal's second look, is read when `count` isn't given |
| `compare` | Compare versions… | On, when versions are on | Any two versions, or a version and the current text, word by word (below). `false` takes it out; a function replaces it |
| `authorship` | Who wrote what | On, when versions are on | Each stretch of the text marked by whose version brought it in (below). `false` takes it out; a function replaces it |
| `cues` | Check cues… | On, where the Cite block is loaded | Every citation whose work the site describes differently from its cue, with Use and Keep mine (see Suggested cues); the label carries the count, "Check cues… (2)". `false` takes it out; a function replaces it |
| `items` | Yours, after a separator, in the order given | None | Each `{ id, label, run }`: `id` is lowercase letters, numbers, and hyphens, starting with a letter, unique, and not one the editor uses (`count`, `word-count`, `compare-versions`, `who-wrote-what`, `check-cues`); `run(editor)` is called after any typing still waiting is sent. An item that breaks these rules is left out and the console says why |

`tools: false` takes the whole menu out. Nothing in Tools uses a language model; optional AI assistance may live here
one day, behind the rules in CLAUDE.md (optional, and the editor works the same without it).

### Compare versions

**Tools → Compare versions…** takes the preview's place, as the Versions panel does. Choose an older and a newer side
(any version, or the current text; **Swap** exchanges them) and it shows what changed, by the merge engine's `compare`
(`merge.js`): paragraphs aligned first, so a paragraph moved whole shows as moved; then words, with markers (a
citation, a figure, a table) changed whole, never cut. **Inline** shows one column, struck through and underlined, as
the Versions panel does (both are drawn by `diff-view.js`); **Side by side** is a table, the older text on the left and
the newer on the right, with column headers a screen reader names. **Previous change** and **Next change** move
between changes, and a summary line says how much changed ("+120 words, −45, 3 paragraphs moved"; `compareSummary` in
`authorship.js`). It changes nothing and makes no version. Comments are compared as threads, not as their JSON: the
`{comment threads}` block is taken out of both sides first (`storeless`, comments.js), and `threadChanges` diffs the
two stores by thread and message into a list headed Comments above the text ("Comment k3x9: Jun Park replied",
"Comment r2d5 resolved by Ada Quinn", "New comment by Mara Ellison on “masks were carved”", "Comment k3x9 deleted");
the summary line counts them ("2 comment changes"), so a change only to comments isn't called spacing. Anchors stay in
the compared text as atoms and are drawn as small chips (`commentChipNodes`, diff-view.js), as in Tidy view. Who wrote
what and the Versions panel read the text the same way; the Versions panel's **Exact source** still shows every byte. (The Versions panel's **Compare two…** does the same in
one column, inside the panel; this is the roomier view, with side by side.) `editor.openCompare({ older, newer })` opens it with
version ids (or `'now'`).

### Who wrote what

**Tools → Who wrote what** shows the current text (or any version, chosen in **Text**), each stretch underlined in the
color and line style of its composer, with a legend: each person, whether a person or a model, their words, and
their share. Hover a stretch, or Tab to the text and use the arrow keys, and it says what is known: "Ada Quinn,
20 Dec, replaced Jun Park’s wording"; "Review bot (model), 23 Dec, suggested; accepted by Mara Ellison"; "Unknown: the
version that brought these words in doesn’t say who made it". **Show** filters to one person, to people, or to models.
Colors are a color-blind-safe set, lighter in dark mode, and never the only sign: each person has a line style too
(solid, dashed, double, wavy, dotted), models are hatched, and the legend and the tooltip say it in words.

It is a "blame", worked out from the versions alone (`blame` in `authorship.js`): oldest to newest, each version is
compared with the one it was edited from (`base`; for a restored version, `restoredFrom`), and each stretch keeps the
attribution it had. Words a version brings in are its actor's; deleted words drop; a paragraph moved whole, or joined
to another, keeps its author; inside a changed marker or table, what stayed keeps its author (a row added is the
adder's). A merge's `sources` say which stretch came from which version, so those words keep the authors they had
there; a source with an `actor` (a model's suggestion) shows that actor as the composer and the version's actor as
the acceptor. Words not yet in a version are the `actor` option's, marked "not yet in a version".

Nothing is guessed: words show as **unknown** when the version that brought them in names no actor, when the version
they were edited from isn't there (pruned, or older than the 400 versions read), when they came in by a paste, Import a
file, or a replacement of the whole text (an entry method, not the composer), or when a comparison was too long to
make word by word. The view is drawn from the source text, in the preview's place, not over the formatted preview.

### Count

**Tools → Count…** (a tally mark beside it; Word count… until Randal's second look, since it counts figures,
citations, and so on too) opens a dialog titled Count for the whole text and, when text is selected, for the
selection. With no selection the tables have no header row, just each row's name and its number; with one, two
columns headed **Whole text** and **Selection**, in small capitals over a firmer rule, so they read as headings. Each
row has the editor's icon for it (words, characters, paragraphs, and the Insert menu's own icons for figures, tables,
equations, citations, footnotes, and cross-references), hidden from a screen reader, which reads the row's name. Always
shown: the limit, when there is one; words, characters with and without spaces, and paragraphs, for what counts; and
the **things counted**, in this order: figures, tables, and equations (displayed ones; each with how many are
numbered when only some are, "Figures: 3 (2 numbered)", and just the number when all or none are), citations (with how many distinct works they cite, "7 (6 works)"), footnotes
(notes with a mark in the text; one marked twice is one), and cross-references (with how many point to a missing
label). Folded away in two disclosures (Randal, 24 Dec: "the dialog might get large"), which open from the keyboard
like a button and are announced as expandable: **What counts** (the words in each part, saying which parts count, and
what a part takes in, for the parts this text has; the word limit, quietly, "No word limit." when there is none; closed,
its line lists the parts that count) and **Notes**, named for what they cover ("Notes on citations and math"), with
one note for each thing this text has that counts in a way worth saying: citations (how many, their cue words, and
whether they count), cross-references, math in a sentence, displayed equations, code, figures' alt text and credits,
and front matter. A note shows only when it applies: no math, no note on math; nothing to say, no Notes. Whether each is
open is remembered in this browser (`localStorage`, `draft.inator:word-count:open`). Inside What counts, a switch for
each part (in the table of words in each part) and for citations changes what counts **for this count only**: the
numbers change at once, a line says "Matches the document's settings" or "Changed for this count", and the change is
said to a screen reader; nothing asks for confirmation. The switches start from the document's settings and are kept in
memory for the session (until the page is closed or reloaded), never saved; the status line keeps counting by the
document's settings. While they differ, two buttons follow the line: **Save to document** writes them into the
document's settings (the article layer: the front matter's `document:` key's `word_count`, or for a body-only host
that listens for `'document'`, the host's), through the same write as Document settings' Save, so only the keys that
differ from the settings in force are written (`choicesForDocument`), as one change (source `document`) and one
`'document'` event; the status line then counts by them, "Saved to the document's settings" is said, and **Undo**
beside the line puts the document's settings back, byte for byte. **Restore** sets the switches back
to the document's settings. After either, the line reads "Matches the document's settings". Save to document is
offered only where the editor keeps document settings itself (File → Document settings… is the editor's) and they
last (front matter, or a host listening for `'document'`). File → Document settings… has the same choices in its What counts group (see Document settings). **Copy report** (report.js) puts a plain-text report on the clipboard, with
a simple HTML table as a second flavor: the title, the date, the counts (with the Selection column when there is
one), and what counted ("Counted: body text, headings, abstract, and block quotes; citations not counted; changed for
this count."); it says "Copied", and where the browser won't copy for the page, shows the report selected for ⌘C. The
numbers are ordinary text, to select and copy. The heading and the buttons stay in view and only the middle scrolls,
so a tall dialog (a selection adds column headers) never opens scrolled past its heading. The status line counts
by the same rules, so it always matches the dialog; with a limit it reads "4,212 / 4,000 words", marked as a warning
when over (and said once to a screen reader when it goes over). Its citations, figures, and equations are the dialog's
numbers too: a citation in a figure's caption or a table's title or caption counts in both (before, the status line
left those out).

The rules (`src/editor/wordcount.js`, pure, so a server or a build counts the same):

- A word is what the Versions panel counts (`words.js`): Unicode letters and numbers, with apostrophes and hyphens
  inside; "12.5" is one word.
- Each line belongs to one part by its Markdown: **body text** (paragraphs and lists), **headings** (`#` and setext),
  **block quotes** (with their lazy lines), **captions** (a figure's `caption:`, and a table's `title:` and
  `caption:`; never alt text or credit), **table cells**, **footnotes** (the `[^1]: …` definitions and their indented
  lines), the **abstract** (a section whose heading is exactly "Abstract", numbered or with a colon or not, to the next
  heading of its level or above), and **references** (a section headed "References", "Bibliography", "Works cited",
  "Literature cited", or "Reference list", the same way, and the works cited list the preview draws). Nothing is
  guessed: a section is the Abstract or the References only when its heading says so.
- **Citations** count as their cue words, with any prefix and page ("Bell 1992, 94" is three words), in the part
  they're in, when the settings say so; off by default.
- **Inline math** (`$x$`) is one word: it stands in a sentence for a word or a name, and left out, "where $n$ is the
  sample size" would read short. **Displayed math** (`$$…$$`) is not counted, and the dialog says how many there are.
- A **cross-reference** counts as it reads ("Figure 2" is two words). A web address is one word; a link counts its
  words, not its address.
- Never counted: front matter, code (fenced blocks and code spans), markers on a line of their own (`{cite endnote}`,
  `{break page}`, `{/table}`), comments, images, footnote marks, and HTML tags.
- **Things** are found by the editor's own finders (`numberDocument` in `numbering.js`, `findTables`, the code finder),
  so "numbered" means what the preview numbers; nothing in code is a thing. A thing is in the selection when any of it
  is selected.

```js
import { wordCount, wordCountLine } from './wordcount.js';
const r = wordCount(body, settings, { selection: { start, end }, references: ['Bell, C. 1992. Ritual Theory.'] });
r.words; r.characters; r.charactersNoSpaces; r.paragraphs;   // what counts
r.parts;          // every part: { id, label, counts, words, characters, charactersNoSpaces, paragraphs }
r.citations;      // { count, words, counted }; r.math: { inline, displayed }; r.code: how many pieces of code
r.limit; r.over;  // the settings' limit (0: none), and how far over it (0: not over)
r.things;         // { figures, tables, equations: { count, numbered }, citations: { count, works },
                  //   footnotes: { count }, crossrefs: { count, missing } }, in THINGS' order
r.selection;      // the same for the selection, or null
wordCountLine(r).text;   // "4,212 / 4,000 words"
```

`editor.wordCount({ selection: true })` gives the same for the text in the editor, and `editor.openCount()` (or `openWordCount()`, its first name) opens
the dialog. `renderArticle(text, { document })` returns `words`, `citations`, `figures`, and `equations` by the same rules
(without the works cited list, which only the drawn page has); `citations` includes those in captions.

### The limit meter

When the document has a limit (`word_count.limit`, or `word_count.limits` in characters, characters without spaces,
paragraphs, or pages, from any layer: see [Document settings](document-settings.md#limits)), a thin bar sits between
the menus and the text. It shows the limit closest to full, with a small percent at its end ("81%"): in
`--di-meter` under 90%, `--di-meter-near` from 90%, and `--di-meter-over` past the limit, when the bar is full and the
percent goes on ("112%"). By default those are the host's own `--di-focus`, `--di-warn-line`, and `--di-error`, so a
host's look carries over. Hovering it, or focusing it (Tab reaches it after the toolbars), shows a tooltip with every
limit, the closest first: "3,240 of 4,000 words (81%), set by the site; and 18,200 of 25,000 characters (72%)."; pages
read "about 6.5 of 10 pages", with a line saying how they're estimated. Escape hides the tooltip. Clicking it, or
Enter or Space, opens Tools → Count…, whose top lists each limit with a bar (fullest first) and whose What counts
lists them ("Limits: 4,000 words, set by the site; 10 pages (estimated)."); a word limit alone shows as before.

For a screen reader it is `role="meter"`, named "Limit", with `aria-valuenow` (the percent, at most 100),
`aria-valuemin` 0, `aria-valuemax` 100, and `aria-valuetext` (the words, "Over the limit: …" when it is). The editor's
live region says the words once when the fullest limit reaches 90% and once when it passes 100%, and again only after
the text drops two points back below; while the meter shows, the status line's own "Over the word limit" isn't said
too. It is drawn with the status line's count, when the preview is drawn, so typing costs nothing more. Hidden in Plain
view and in print; `meter: false` hides it altogether. The counting is `limitStatus(wordCount(…), settings, from)` in
`src/editor/limits.js`, pure, for a server or a build.

```js
import { limitStatus, meterText } from './limits.js';
const { settings, from } = describeDocument(layers);
const status = limitStatus(wordCount(body, settings), settings, from);
status.closest;   // { unit: 'words', limit: 4000, count: 3240, percent: 81, level: 'ok', from: 'site', … }
meterText(status);   // "3,240 of 4,000 words (81%), set by the site; and about 6.5 of 10 pages (64%), set by the site. …"
```

## The preview's bar

The menus sit over both panes, since they concern both. The rows of buttons sit over the text alone, wrapping onto more
lines as they need to, and the preview has a bar of its own (Randal, 31 Dec 2026: "The toolbar spans both the editor and
the preview, implying it applies to both. It doesn't."). The bar is outside the preview's pane, so it never covers the
page and stays put as the page scrolls. In order, it holds:

- the [preview control](#access-conditions-and-the-preview-control) (**Previewing: …**), when the page has something for
  it, and beside it the marks about the copies ("⚠ 12 to check", "⚠ 3 private words"), seen without opening it
  (`.di-access-marks`, where any later mark goes). With no access conditions, the private words mark is there by itself;
- at the end, the view row's buttons that act on the preview alone (`preview: true` in `commands.js`): Web, Print, and
  Annotated; Page…; Show comments in preview; and a Zoom for the preview. Every one has an icon. The text's Zoom stays over the text.
  Print and Annotated always fit the preview's width, so there the preview's Zoom is grayed out; so is Show comments in
  preview, which is Web's alone.

Those buttons are still the view row's: Customize toolbar… chooses and orders them there, `toolbarRows: { view: false }`
leaves them out, and Show toolbar hides them (the preview control and the page's controls stay). Side by side, the bar and
the rows are one grid row (a subgrid), so they end on the same line however many lines the buttons wrap to; in Web what is
left over is empty, on purpose. The bar goes when
it has nothing in it, and with the preview: in Write only and Plain, and while Versions, Compare versions, Who wrote
what, or a merge is in the preview's place. In Preview only, the rows go with the text, the menus stay, and
Arrangement moves to the preview's bar, keeping focus, so there is a button to go back with. Stacked, or narrow, the
order is rows, text, bar, preview, the two panes sharing equally what the bars leave. In a short window the rows scroll,
so the text keeps some room. The preview control's panel hangs below its button, or above the bar where there is more room, and
stays inside the editor. Focus mode fades the bar with the rows, unless a passage can't be read. It is never printed.
To a screen reader it is a group, "Preview controls", with a toolbar, "Preview", in it; Tab goes from the text to the
bar to the preview. Test: `test/browser/preview-bar.check.cjs`.

## Commands and the toolbar

The View, Format, and Insert menus, the three rows of buttons under the menubar, and the context menu's Format ▸ and
Insert ▸ are all drawn from one place, `src/editor/commands.js` (Randal, 26 Dec 2026: "Can we make this happen automatically
without you constantly having to repair it?"). Each command is defined once, and one layout says where it goes:

- **`COMMAND_DEFS`**: `{ id, label, button?, glyph?, key?, show?, hint?, title?, className?, needs?, menuOnly?, check?, radio?, menuButton?, toggle?, view?, preview? }`. `label` is its
  name in a menu, `button` a shorter one for its button ("Cross-ref"), `glyph` what a button shows instead of its icon
  (B, x²), `key` its shortcut (a letter with ⌘ or Ctrl: the menus show it, the tooltips say it, and the text box
  listens for it), `needs` what must be loaded for it to be there at all (`math`, `figure`, `cite`, and for View
`tidy`, `comments`, `arrangement` (more than one offered), `pageViews` (Web and Print both offered), `annotated`, `pageSettings` (Print offered, and Document settings the editor's own), `palette`),
`toggle` a button that is on or off (`aria-pressed`, its menu item a checkbox kept the same), and `view` a View
command (its key is read where the editor reads it, never as a letter in the text), and `preview` a button that acts on
the preview alone, drawn in [the preview's bar](#the-previews-bar). Its icon is
  `ICONS[id]` in editor.js. In the editor each also has `run`, `isEnabled`, and `isChecked`
  (`createCommandRegistry`; `run` is `COMMANDS[id]` unless bound otherwise).
- **`LAYOUT`**: for each family (`format`, `insert`, `view`) its groups in order, and in each group its commands in order, each
  `on` the surfaces it appears on: `row` (a button), `menu` (the menubar's Format or Insert menu), `context` (the
  context menu's Format ▸ or Insert ▸). A separator goes between groups: a line in a menu, a divider in a row. A
  submenu (Insert → Break ▸) stands in the menus where the row has one of its commands as a button (Page break). A
  submenu whose own id is a command marked `menuButton` (Align) is one button in the row, a menu button that opens the
  same choices (Left, Center, Right, No alignment, each `radio`, the current one checked); Customize… offers it as one
  button, never its choices. editor.js draws it (`alignButton`, `openAlignMenu`), and an align block's chip opens the
  same menu.
- **`MENUBAR_ORDER`**: File, Edit, View, Format, Insert, Tools: the one definition of the order, for the menus and the
  rows.
- **`ROWS`**: `view`, `format`, `insert`, each row its family's commands, read from `MENUBAR_ORDER` (Randal, 30 Dec
  2026: rows follow the menus), so the rows' default order can't drift from the menus'; a guard test checks it.
  `ROW_LABELS` names them in Customize toolbar. `rowOrder(layout)` is the order drawn: the writer's, else `ROWS`.

**The view row** (Randal, 27 Dec 2026: "the View menu gets put into a row of buttons like Format and Insert. And
automatically. But allowing the user to edit this."). The View menu is drawn from the `view` family like Format and
Insert (`menuFrom('view', …)`), so every View command is in `LAYOUT.view`, and each that makes sense as a button is
`on` the row by default: Arrangement (a menu button: the host's arrangements, the current one checked, and the toggle)
and Web, Print, and Annotated (one pressed, where more than one is offered; the menu's Layout ▸ holds them) | Page… | Zoom | Focus mode |
Tidy | Show resolved comments, Show comments in preview | Plain, Proofread | Command palette | Customize toolbar. The
menu's only, on purpose: Show toolbar (a button hiding the buttons would hide itself), Grammarly (shown only once its
extension is seen), and Zoom's own steps. Customize toolbar… is at the View menu's top level, not in a submenu (Randal
looked for it in View and didn't see it under Toolbar ▸), so the palette finds it as "View › Customize toolbar…", and
it is the view row's last button (on by default; a writer can hide it, and the menu still has it). Arrangement ▸ and Layout ▸ in the menu are drawn by editor.js
from what the host offers (`drawn` in `menuFrom`); a View command added to `LAYOUT.view` reaches the menu, the row,
Customize…, and the palette at once.

**Zoom in the row** is one menu button, as Align is (#186), rather than −/+ buttons with the percent between them: a
row item is one control everywhere else (one tab stop, one line in Customize…, one `menuButton` entry), a menu button
keeps the row as compact while offering every size (80% to 200%) and Reset to 100% as well as a step, and its face
still shows the percent ("120%"), so the size is visible without opening it. It is one line in the layout and two
buttons, one over each pane, each acting on the pane it is over (until 31 Dec 2026 one button followed the pane last
used). Its name says which: "Zoom the preview, 120%". `openRowMenu` draws both the view row's menus
(the WAI-ARIA menu button pattern, as Align's: Down or Up opens it, arrows, Home, End, a letter, Escape back to the
button).

Because every surface is the same list filtered, a command on two of them has the same order and the same group on
both. A menu may hold more than its row (Heading 1, Code block, Break ▸'s column, section, and stop-wrapping breaks,
Edit the block at the cursor), and the context menu less, but never in another order. What the editor doesn't offer
(the `insert` option, a block not loaded, no `math`) is left out of every surface at once, and an empty group or
submenu goes with it.

**To add a command once:** add its definition to `COMMAND_DEFS`, put it in a group of `LAYOUT` with the surfaces it
belongs on, give it an icon in `ICONS` (or a `glyph`), and its action in editor.js's `COMMANDS` under the same id.
The menus, the buttons, the key, and the tooltip follow. For the context menu, also add its entry to `CONTEXT_ITEMS`
(context-menu.js), where its `when` says where it fits; its place there comes from `LAYOUT` (`contextPlace`). A host's
command goes in a family's `host` group (`registry.define(def, { family, group: 'host', on })`), between the editor's
own groups and Edit, so it follows the same rules; the planned host toolbar items (#129, not yet merged) are meant to
use it.

**The guard.** `test/commands.test.js` fails if the View, Format, or Insert menu's order or groups disagree with the
button rows for the commands on both, if a View command that can be a button isn't in the view row by default and in
Customize… (or one is menu-only without being on its short list), (`compareSurfaces`), for every combination of Insert items a host can turn off, or if
the context submenus disagree with the menus, or if editor.js builds a Format or Insert menu item or button by hand
instead of from the layout. `test/browser/toolbar.check.cjs` runs the same comparison on the menus and rows as drawn.

**Narrow windows.** Each row wraps onto new lines at its dividers, never inside a group, and no divider is drawn at the
start of a line: each group draws its divider in the gap before it, and the row's frame (`.di-row`, `overflow:
hidden`) clips the divider of a group that starts a line. Nothing scrolls sideways (before, a row under 40rem
scrolled, which hid Box off the right edge). A group wider than a whole line (Footnote, Citation, Cross-ref, and
Comment at 400 px) wraps inside itself rather than being cut off; that is the only time a group breaks. At 400 px
the format row takes two lines and the insert row four; every button stays in view, so an overflow "…" menu isn't
needed. If a narrower host wants fewer lines, showing the insert row's buttons as icons alone under about 30rem would
save two lines without hiding anything; View → Show toolbar and Customize toolbar… already let a writer trim.

**Customizing.** View → **Customize toolbar…** (`toolbar-dialog.js`) shows each row as a disclosure, in the order
drawn (the first open, the rest closed; their states remembered for the session like the editor's other disclosures), its summary
"11 shown, 3 hidden". Inside, a line for every command the row can hold, menu-only ones included (a grip and a
checkbox), and a "──── divider" line for each divider, then **Add divider** and **Restore defaults** (per row), Cancel,
and Save.

- *Reordering* is by dragging a line's grip: pointer events with pointer capture (and `touch-action: none` on the
  grip), so a mouse, a pen, and a finger all work; a drop line shows where it will land, and the list scrolls near its
  edges. From the keyboard, the sortable-list pattern: on a grip, Space (or Enter) picks the line up, ArrowUp,
  ArrowDown, Home, and End move it, Space drops it, and Escape puts it back (stopped there, so it doesn't close the
  dialog); each step is announced, and the focused line is never taken out of the page, so focus stays on its grip.
  The logic is pure (`reorderKey`, `moveItem`, `dropIndex`) and Node-tested.
- *Whole rows* move too: each row has a grip left of its heading (drag it, or Space and the arrow keys, the same
  `reorderKey`), its heading can be dragged (a press that doesn't move still opens or closes it), and ↑ and ↓ buttons
  (disabled at the ends; the pressed one keeps focus, or its partner when the row reaches an end). Each move is
  announced ("Insert row moved to 1 of 3."). The order is saved as the layout's `order` only where it differs from
  the default (`orderToKeep`), so a later change to the default order reaches a writer who never reordered.
- *Dividers*: by default one between each of the layout's groups. A writer adds one (after the shown buttons), moves
  it like any line, and removes it with its × (shown on hover or focus, always on a touch screen) or by dragging it
  out of the list.
- *Restore defaults* is per row: with more rows to come (see below), restoring one shouldn't undo the others.
- *New buttons reach a saved toolbar.* A kept layout also holds `defaults`, the buttons on the default rows when it
  was saved (`toolbarDefaults`). When the editor or a host later adds a button to a default row, even one that was
  already in Customize toolbar's list, `rowLayout` puts it into the writer's row too (`withNewDefaults`: beside a
  neighbor from its own group, or in a group of its own), while a button the writer took out of a default row stays
  out. A layout kept without `defaults` (main's, and this change's first, unreleased form, which kept `known`) gets
  `ROW_ADDITIONS` (Space and Line break). The guard test
  (`test/commands.test.js`) fails if a command that can be a button (no `menuOnly`) never reaches a row or Customize
  toolbar, for every combination of what a host turns off.

A writer's layout is `{ view: [ids], format: [ids], insert: [ids], order?: [rows] }`, the buttons each row shows in
order, with `'|'` (`TOOLBAR_DIVIDER`) where a divider goes, and the rows' order where the writer changed it. `rowOrder`
draws the rows in that order; a row it doesn't name (one added since) goes in where the default has it, after the
nearest row before it in `ROWS` (`normalizeToolbarLayout` drops unknown ids and tidies the dividers, so one
saved by another version still reads), drawn by `rowLayout`, a group between each pair of dividers. A row wraps only
at its dividers. It is kept per person, across documents: in
`localStorage` under `draft-inator:toolbar`, or by the host through the `toolbarStore` option (`{ get(), set(layout |
null) }`, either may return a promise; a profile on its server, say). Saving the default layout, as Restore defaults
then Save does, stores nothing, so later changes to the defaults reach that writer. The menus never change. A row
left out of a stored layout is that row's default, so a layout kept before the view row existed shows the view row
as it starts. A button that joins the view row's defaults later reaches a writer who customized it, as in the
other rows (withNewDefaults, #187).

A host can leave a row out altogether with `toolbarRows: { view: false }` (or `format`, `insert`): it isn't drawn and
isn't in Customize…; its commands stay in their menu and the palette. Comment-only mode hides all three.

Edit and Tools commands (Undo, Find, Count…) aren't buttons yet. The same steps would make them so: a definition and
an icon in `commands.js`, a family in `LAYOUT`, a row in `ROWS`, and an enabled and checked state the row keeps up to
date. The dialog already takes any number of rows (`editor.rows`).

```js
mountEditor(el, {
  text, render,
  toolbarStore: { get: () => profile.toolbar ?? null, set: layout => saveProfile({ toolbar: layout }) }
});
```

## The context menu

Right-click in the text (the plain text box or Tidy view), or Shift+F10 or the menu key, opens a small menu at the
pointer or the caret (Randal, 25 Dec 2026: "I realize I am hungering for a contextual menu for these sorts of things").
It is drawn with the menubar's own menu, styles, and submenus, icons included, and holds less, not everything. The few
things used most are at the top, and the rest in **Format ▸** and **Insert ▸** (Randal's review: "Perhaps we have some
frequently used things in the base of the menu and some submenus for insertions and so on"):

| Opened on | Top | Format ▸ | Insert ▸ |
|---|---|---|---|
| A selection | Cut, Copy, Paste · Bold, Italic, Link · Format ▸, Insert ▸ | Heading 1–3, Normal text · Underline, Strikethrough, Superscript, Subscript · Code · Bulleted list, Numbered list, Quote, Align ▸ (Left, Center, Right, No alignment; the current one checked) | Equation…, Figure…, Table · Footnote, Citation…, Cross-reference… · Break ▸ (Page, Column, Section, Stop wrapping), Box… |
| Empty text | Paste · Insert ▸, Format ▸ | Heading 1–3, Normal text · Bulleted list, Numbered list, Quote, Align ▸ | as on a selection |
| A chip | Edit…, Remove, Copy tag, Move (Tidy view: a hint for Alt+Shift+Arrow); an align block's chip: Edit… opens the choice of side, Remove takes the block away (its text kept), and Format ▸ has Align ▸ | | |
| A footnote's chip | Go to note (a reference) or Go to where it’s used (a note's `[^1]:`), Copy tag; a reference also has Remove and Move, while a note's marker, fixed to its note, has neither | | |
| A link's chip | Edit link…, Remove link (its words stay), Copy address | | |

Format ▸ and Insert ▸ take their order and groups from the same layout as the Format and Insert menus (see
[Commands and the toolbar](#commands-and-the-toolbar)); only Bold, Italic, and Link sit at the top instead.

Then always a separator, Find…, and Count…. Other features' items (Comment… on a selection, and Open comment thread inside commented words) go after the
submenus, before Find…. Cut, Copy, Paste, and Find… are the Edit menu's own, configured by the `edit` option. An item
the editor doesn't offer (the `insert` and `edit` options, the blocks, math, `tools: { count: false }`) is left out,
and so is Paste where the browser won't let a page read the clipboard (and Copy tag where it won't let it write),
rather than shown broken; a submenu with nothing in it is left out too.

**The line it's opened on** (`lineContext` in `context-menu.js`) decides the rest. On a heading, Format ▸'s heading
levels are a `menuitemradio` group with the line's level checked (Heading 2 ✓), and choosing one changes only the `#`
marks (`lineFormat`: Heading 3 on `## Words` gives `### Words`, Normal text gives `Words`, one Undo step); a list
item's kind and a quote are `menuitemcheckbox`es, checked when the line is one, and choosing a checked one takes its
marks off. What doesn't fit is left out: headings in a list item, a quote, or a table row; lists on a heading or in a
table; Figure…, Box…, Table, and Break ▸ in a heading, a list, a quote, or a table; Box… inside a box (boxes don't
nest); and everything to format or insert inside code.

It is a `role="menu"`: Up, Down, Home, End, a letter to jump, Enter to choose, Escape or Tab to close with focus back
in the text; a click outside closes it, and it is kept inside the window. A submenu's item has `aria-haspopup="menu"`
and `aria-expanded`; Right, Enter, or a click opens it (focus on its checked item, or its first), Left or Escape closes
it and goes back to its item, as in the menubar; the pointer opens one by passing over it. Near the window's right edge
a submenu opens to the left.

```js
mountEditor(el, {
  text, render,
  contextMenu: {
    items: [{ id: 'look-up', label: 'Look up…', icon: 'find',
      when: ctx => ctx.kind === 'selection',                     // where it shows (default: everywhere)
      run: (editor, ctx) => lookUp(ctx.selection.text) }]
  }
});
```

| | |
|---|---|
| `contextMenu: false` | No menu of the editor's: the browser's own, as before |
| `contextMenu: { items }` | Your items, at the top after the editor's own and its submenus, before Find… and Count…. Each `{ id, label, icon?, key?, when?(ctx), run(editor, ctx) }`, checked as Tools items are: `id` lowercase letters, numbers, and hyphens, unique, not one of the editor's (`RESERVED_CONTEXT`); `icon` one of the editor's icon names; `key` a shortcut to show beside it. One that breaks these rules is left out and the console says why |

`ctx` is `{ kind, at, text, selection: { start, end, text }, chip }`: `kind` is `'selection'`, `'chip'`, or `'empty'`;
offsets are in `editor.text`, as for `insert()`; `chip` is `{ kind, fixed, start, end, text }` on a chip, else `null` (`fixed`: it can't be moved or removed on its own, as a footnote's `[^1]:`).

**Alt (Option) with a right-click always gives the browser's own menu**, which keeps its spelling suggestions within
reach; the writer's guide says so. Inside the editor, other features add items through an internal registry
(`createContextItems()`, held as `contextItems`): `contextItems.add({ id, label, icon, when(ctx), run(ctx) })` returns
a function that takes the item away again. Comments will add Comment… (on a selection) and Open comment thread
(inside a comment's highlight) this way.

## API for hosts

For a host that embeds the editor in its own page, such as a CMS with an editor for each rich-text field
(cms.inator). Every part works the same in Tidy view and in the plain text box.

```js
const header = document.createElement('div');            // your own fields, above the text
header.append(myTitleField);
const editor = mountEditor(el, { text: body, bodyOnly: true, header, render });
await editor.ready;
const stop = editor.on('change', ({ text, source }) => markDirty(text, source));
editor.on('provenance', ({ kind, range, text, detail }) => recordWhereWordsCameFrom(kind, range, detail));
editor.insert('{cite bell-1992-ritual}');                   // at the cursor, as one undoable step
// before your own save: editor.flush(); then save editor.text
stop();                                                     // or editor.off('change', fn)
await editor.figureSVG('fig:wave');                         // a live figure's static SVG (see "Live figures")
```

### Events

`editor.on(event, fn)` returns a function that stops listening; `editor.off(event, fn)` does the same. Asking for any
event but these four throws, so a misspelling is caught. A listener that throws is reported to the console and stops
nothing else.

**`'change'`**, with `{ text, source }`: the text changed. `text` is `editor.text` as it is now (the whole file with the
Details panel, the body without). Typing is reported once it pauses for 300 ms, not per keystroke; everything else at
once. Typing still waiting is sent first, before a change from elsewhere lands, before the editor's Save, and when
you call `editor.flush()` (do that before your own save). A change that leaves the text as last reported (typed and
undone within a pause) isn't reported. Loading the text isn't a change. `source` is what caused it:

| `source` | |
|---|---|
| `typing` | The writer typing, deleting, cutting, or using a formatting button (bold, a list) |
| `paste`, `drop` | Pasted, or dragged and dropped in |
| `undo`, `redo` | Undo or Redo (the keys, or Undo in a message) |
| `api` | Setting `editor.text` (once per setting) |
| `insert` | `editor.insert()` |
| `block` | A form saved: a citation, figure, equation, cross-reference, table, or break (or a break inserted) |
| `proofread` | Done in the Proofread view: the prose changed there, in one step |
| `open-file` | Import a file (File → Import a file…; it was called Open a file) |
| `import` | Import citations, or Save without importing |
| `details` | The Details panel (debounced like typing) |
| `document` | File → Document settings… saved a change into the front matter's `document:` key (with the Details panel only; a body-only host hears `'document'` instead) |
| `restore`, `reset` | Restoring kept changes, or File → Start again |
| `merge` | Accepting a merge (a newer version brought in, or Undo this version's changes) |

**`'provenance'`**, with `{ kind, range, text, detail }`: words arrived from somewhere other than typing. It comes just
after that change's `'change'`. `range` (`{ start, end }`) is where the words are in `editor.text` after the change,
so `editor.text.slice(range.start, range.end) === text`; `text` is what was put in. `detail` holds only safe facts,
never anything beyond the words put in:

| `kind` | When | `detail` |
|---|---|---|
| `paste` | A paste | `{ types }`: the clipboard's MIME types, such as `['text/plain', 'text/html']`; spreadsheet cells add `as: 'table'` (written as a Markdown table), or `as: 'text'` when the writer chose Text instead |
| `drop` | A drop from outside the text (a drag within it is a move, and isn't reported) | `{ types }` |
| `open-file` | Import a file | `{ name, how }`: the file's name, and `'insert'` or `'replace'` |
| `import` | Import citations converting, or Save without importing | `{ citations: 'converted' }` or `{ citations: 'unresolved' }`. The range is the stretch rewritten, which can include the writer's own words between citations |
| `block` | A citation, figure, equation, cross-reference, table, or break form saving, or a break inserted | `{ block }`: `'citation'`, `'figure'`, `'equation'`, `'reference'`, `'table'`, `'break'`, or `'link'` |
| `proofread` | The Proofread view's Done: one stretch covering the prose that changed (perhaps with a writing tool's help, such as Grammarly) | `{}` |
| `insert` | `editor.insert()` | `{}` |

**`'version'`**, with the VersionInfo made (see Versions): a version was added, automatic, saved, restored, or set
aside. Not sent when the text was already the newest version's (nothing new was made).

**`'document'`**, with `{ changes, paths, document, settings }`: the writer saved File → Document settings… with
something changed. `changes` holds **only the changed keys**, nested as they're written (`{ words: { fig: 'Fig.' } }`),
with `null` for one put back to the inherited value (remove it); `paths` names them (`['words.fig']`); `document` is
the article's whole settings object now (unknown keys kept, as given); `settings` is what the page ends up with. A
body-only host writes `changes` into wherever it keeps the page's data (for a Markdown file, the same `document:`
key). With the Details panel it comes just after the `'change'` (source `document`) that wrote the front matter.

### insert()

`editor.insert(text, { at } = {})` puts `text` in at the cursor, replacing the selection if there is one, or at `at`
(an offset in `editor.text`), as one undoable step, and focuses the text. It returns where the text went,
`{ start, end }` in `editor.text`, and fires `'change'` (`source: 'insert'`) and `'provenance'` (`kind: 'insert'`). With
the Details panel, `at` must be in the body: an offset inside the front matter throws a `RangeError`. Call it after
`editor.ready`.

### header

`header` is an element of your own, placed above the toolbar and text, where the Details panel goes; with both, it
goes above Details. The editor wraps it (`.di-host-header`) and leaves it alone otherwise: its fields, labels, and
keyboard order are yours. Like Details, it's hidden in distraction-free writing.

### Body-only mode

Without `collection` or `fields`, the editor is in body-only mode: the text box holds the whole text given, and
nothing in it is split off or rewritten, even text that looks like front matter. `bodyOnly: true` says so whatever
`collection` or `fields` say, for a host that owns front matter itself: `text`, `save`, `done`, and the events then
carry exactly what's in the text box.

## Document settings

How one text is numbered, worded, and counted: which equations are numbered, plain "(2)" or by section "(2.1)", and what a
figure, a table, and an equation are called, and what its word count includes ([the proposal](document-settings.md), with Randal's answers; the rules
are in the data contract). Every default is today's behavior.

**Where they come from**, later winning key by key: built-in; the site (`window.DRAFT_DOCUMENT`, with
`documentDefaults` over it); the collection (`DRAFT_DOCUMENT.collections[collection]`); the article. With the Details
panel the article's are the front matter's `document:` key; in body-only mode they're the `document` option, which the
host keeps with the page. Given both, the front matter wins (the console says so once).

```js
// cms.inator, or any body-only host: pass what it keeps, write only what changes.
const editor = mountEditor(el, { text: body, bodyOnly: true, render, document: entry.document || {} });
editor.on('document', ({ changes }) => saveEntryData({ document: changes }));   // null: remove that key
```

**File → Document settings…** (on unless `file: { settings: false }`; a function of yours replaces it) opens a
dialog over the text, beside the preview, with tabs on the left (General, Numbering, Placement, Citations, What
counts, Layout, and Page) and the settings on the right; rarely changed ones are in a closed disclosure at the foot
of each tab (docs/document-settings.md, "The dialog"). A setting says where its value comes from only when it isn't
built in, as a badge ("Set by the site", "Set in this document", "From APA 7"), and, when the document sets it, offers
**Reset** to go back to the inherited value. The preview, Tidy view's chips, and the Cross-reference dialog
change as each setting does; a line in the dialog says how things now read, and is announced. Cancel or Escape puts
everything back. The button (unavailable, `aria-disabled`, until something changes) writes only what changed: with
the Details panel it says **Save** and writes the front matter; in body-only mode it says **Apply** and sends a
`'document'` event, and nothing is stored until the host's own Save. A host words it with
`documentDialog: { applyLabel: 'Use these' }`. Keys the editor doesn't know are listed as kept as written, and a
`document:` key written on one line is reported and left alone (the button is then unavailable). In body-only mode
with nobody listening for `'document'`, the dialog says the settings last only until the page is closed.

**Versions and document settings.** A version holds only the text. With the Details panel the `document:` key is in
that text, so restoring a version brings back the settings it was written with. In body-only mode the settings live
with the host, not in the text, so restoring a version keeps today's settings; a host that wants them back keeps them
with its own history (cms.inator's History page restores whole entries).

**For servers and builds**: `src/editor/document.js`, `src/editor/numbering.js`, and the modules they import are
pure (no `window`, no `document`), so cms.inator's server, a Cloudflare Worker, or a site's build (KR's, in Node)
resolves and numbers exactly as the preview does. `numberDocument(body, settings)` finds everything itself (code,
which is text; displayed equations; labeled figures; wrapped tables; section headings) and is what the preview,
Tidy view's chips, and the Cross-reference dialog use too, so they can't drift apart:

```js
import { resolveDocument, siteLayers, readDocumentSettings } from './document.js';
import { numberDocument } from './numbering.js';
const { site, collection } = siteLayers({ global: siteDocument, collection: 'papers' });
const settings = resolveDocument({ site, collection, article: readDocumentSettings(frontMatter).value });
// For each group of readers: take out what they can't read first, then number what's left.
const n = numberDocument(bodyFor(group), settings);
n.labels['eq:depth'];   // { kind: 'eq', number: '2.1', words: 'Eq. 2.1' }
n.refs;                 // every {ref …}: { start, end, label, words } (words null: no such label)
n.equations;            // every numbered equation, in order: { start, end, label, number }; also figures, tables
n.unlabeled;           // equations numbered only because every one is: { start, number }
```

`numbers` (a Map, label → number, for `refText`) and `byStart` (where each numbered thing starts → its number) are
there too. A partial settings object (`{ words: { fig: 'Fig.' } }`) is filled in from the defaults. A site whose Cite
keyword isn't `cite` passes `{ cite: citePattern('ref-cite') }`; `codeFinder(text)` is the editor's own test for code.

`editor.document` is the article's own settings (set it when a body-only host loads another entry; that isn't an
event), `editor.documentSettings` the resolved ones, and `editor.openDocumentSettings()` opens the dialog.
`renderArticle(text, { document: settings })` draws with them (a partial object is filled in from the defaults). The Audience group of the proposal is built
as the preview control (below), a preview setting, never access control, and only with the app's access conditions.

## Access conditions and the preview control

Text for some readers only is written `{access …}` (the data contract, "Access conditions", has the grammar). **The
app declares the conditions; draft responds** (Randal, 26 Dec 2026): mountEditor's `access` option lists each
condition and its values, and nothing is built in. One page may use several conditions at once (the demo has
audience and medium). Passages are chosen before the Markdown is rendered, by `access.js`, the one module that reads,
writes, and evaluates the grammar, so a preview, an export, or a server's build never carries words for other readers
into the HTML.

```js
mountEditor(root, {
  access: {
    conditions: [
      { id: 'audience', label: 'Audience', default: 'public', values: [{ id: 'public', label: 'Public' },
        { id: 'reviewer', label: 'Reviewer', conceal: ['authors', 'comments', 'versions', 'running'] }, { id: 'editor', label: 'Editor' }] },
      { id: 'medium', label: 'Medium', default: 'web', values: [{ id: 'web', label: 'Web page' }, { id: 'print', label: 'Print' }] }
    ],
    defaultCondition: 'audience',                      // the bare form {access reviewer}
    forms: ['block', 'inline', 'case', 'qualified', 'bare'],
    documentValues: false,                             // true: a document may add values (below)
    identity: () => ({ names: ['Ada Lovelace'], sites: ['example.org/lovelace-lab'] }),
    findings: async copy => []                         // the app's own: [{ message, start, end }] in copy.text
  }
});
```

- **Writing a passage** (Randal, 30 Dec 2026): the natural form works inside a paragraph and on lines of its own.
  On one line, `{access audience:reviewer}this is reviewer text{access audience:bob}some stuff for bob{access
  otherwise}for everyone else{access end}`; inside a sentence, `The study {access audience:reviewer}found{access
  otherwise}we found{access end} a small effect.`; and as a block, each marker on a line of its own. A new
  `{access …}` inside an open passage starts its next case (`case:` is still read). A passage that starts inside a
  paragraph ends in it, or it is a located problem. The quoted form (`{access audience:reviewer:"…" | otherwise:"…"}`)
  is still read, and kept as written; Insert → Access… and the one-click fixes write the natural form. A typo such as
  `{access:otherwise}` is a problem: "Did you mean {access otherwise}?"
- **The preview control** in [the preview's bar](#the-previews-bar): one compact button, **Previewing: Public · Web page ▾** (the chosen
  value of each condition, in the app's order). It opens a small panel with one labelled select per condition, in a
  grid that grows a row per condition (labels and order from the app's declaration; a document's own values in a
  group of their own, "Added by this document"), then the two disclosures below. The selects are the dialogs'
  (Document settings, Compare), and the button is the editor's own. Escape, or a click elsewhere, closes the panel.
  It is a view, never saved with the page and never printed. Print, Pages, File → Export → HTML, File → Download this
  copy (.md), the status line, Tools → Count…, the limit meter, and Find's **This copy** follow it. While a passage
  can't be read, the button turns to a warning, a line under it says so, the passage is left out of the preview, and
  Print, Export → HTML, and the download refuse. Saving keeps the exact source. `editor.access` reads or sets its
  values. The control shows only for a page with passages or problems (#197). In the panel, two disclosures, one
  terse line per passage, each a button that puts the cursor on that line in the text: **Wording in this copy**
  (`Line 3: “An earlier study” because audience is Reviewer`, `Line 14: nothing shown, because no case matched and
  there is no otherwise`), its wording as a reader reads it (a citation as its chip's words, Markdown such as `##`,
  emphasis, and link syntax taken out); and **Passages that can't be read** (`Line 9: …`, without the rewritings,
  which could quote the other wording). Each list scrolls on its own and from the keyboard. Choosing a copy is not
  access control: anyone with the source can read every passage, and the editor doesn't say otherwise in its own UI
  (Randal, 30 Dec 2026, took the ⓘ note out).
- **Document values** (`access.documentValues: true`; default false): a document may add values to the app's
  conditions in its front matter, `access: { audience: [reviewer-2, bob] }` (or the same as a block map). They show in
  the preview control, marked as this document's, and in its copies and exports. Values only: a condition the app
  doesn't declare is a problem with the declaration, and every copy waits until it is fixed. A value the document
  hasn't added yet (`{access audience:bob}`) is a problem chip whose fix, **Add bob as an audience in this document**,
  writes the front matter (nothing is added silently). Without the option, such a value stays a problem and no fix
  is offered. Document values only make copies; they never grant access on a host's server.
- **The preview is exactly the copy** (Randal, 30 Dec 2026): no tint, underline, or tooltip marks the wording a
  passage chose, in the preview or in Pages. The color is in the panel instead: in **Wording in this copy**, each
  line's quoted wording is in a highlight (`di-access-words`, the look's accent mixed into the panel's background, so
  the ink keeps at least 4.5:1 in light and dark; `Mark` in forced colors), so the list shows what each copy fills in.
  (An earlier draft of #203 had `renderArticle` take an editor-only `accessMarks` option; it is gone, and
  `resolveAccess` takes no options.)
- **The writer's own tools** keep the exact source in the authoring session, labelled so: the text pane, Find's
  **This text (exact source)**, Export → **Markdown, the exact source**, Versions, Compare versions, Who wrote what,
  comments' threads, and the Details panel. None of them goes into a copy. Choosing a copy in the bar never sends,
  submits, or unlocks anything.
- **`conceal`**, on a value, says what a copy for it leaves out besides passages: `authors` (the front matter's author
  fields in `renderArticle`, `{author}` in headers and footers, the version note in an HTML export), `comments`
  (comments, their authors, and their highlights in the preview), `versions` (the version note), `running`
  (`{author}` in headers and footers), `front-matter`, and `field:<name>`. A reader with several values gets every
  concealment any of them asks for. Draft hides only what it holds; real concealment is the host's job where the copy
  is made (its server or its build).
- **Tidy view:** every marker is a chip, inline ones included, and the wording between them is ordinary text,
  editable in place, so spelling, Grammarly, and Proofread read it. In the natural form, `{access audience:reviewer}`
  reads “Access: Audience Reviewer”, a later one “or Audience Bob”, then “otherwise” and “end”. A marker with a
  problem of its own (a typo, a value the app doesn't declare, a stray end) is a problem chip, drawn in the error
  color with a solid edge; a click opens its problem and its one-click fix where there is one (the marker a typo most
  likely means, or Add bob as an audience in this document). In the quoted form, only the syntax around the wordings
  is chips (#203): `{access audience:reviewer:"` reads “Access:
  Audience Reviewer “”, `" | otherwise:"` reads “” or otherwise “”, and `"}` reads “””. Those chips can't be moved
  (that would break the passage). An escape in a wording (`\"`, `\\`, `\{`, `\}`) is a small chip drawn as the
  character it reads as, so a quote mark in the wording is never taken for its end, and a quote mark or backslash
  typed in a wording is written escaped (`\"`, `\\`), so it reads back as typed. Nothing else is rewritten: the chips are
  only how the source is drawn. A quoted passage that can't be read stays one chip. A block's marker lines are chips
  (“Access: Audience Reviewer or Editor · Medium Print”, “Or …”, “Otherwise”, “End of access passage”), and its text
  stays text with its own chips. Each chip's description is `explainAccess`'s sentence. Click (or Enter, or ⌘E) opens
  the Access dialog.
- **Insert → Access…** (a command in `commands.js`, `needs: 'access'`, menu only; `insert: { access: false }` leaves it
  out): for each case, a checkbox per value of each condition, and the wording; **Add a case**. **Everyone else** is a
  choice beside the main condition's values, and means `{access otherwise}`: it is alone in its case, in one case only,
  written last, and there is no separate section for it. Each case is a disclosure: going to another case (Add a case,
  or opening one) folds the others that have no problem to a line such as “Case 1 · Reviewer: An earlier study”, never
  while typing. **What it writes** (with a sentence per case, and which case the bar's copy gets, `explainMatch`) is
  folded until opened. It offers only the app's `forms` (inline or block; several cases; the bare spelling for the
  default condition).
  Changing a passage keeps the bytes of everything it didn't change, and keeps terms the app doesn't declare as
  written. **Take the passage out** leaves the otherwise wording as ordinary text. When it can't save, a red box is
  round the choices or the wording to blame, with what to do in it (“Tick who reads this”), one thing at a time; those
  controls are `aria-invalid` and described by the message, and a folded case says it in its header. Only a problem no
  case is to blame for is said beside Save. Save stays pressable (`aria-disabled`) and takes focus to the message. What it checks: a case
  with no value ticked (or a selector as written that can't be read); a case for the same readers as an earlier one,
  or only readers an earlier one already takes (never shown); no wording anywhere; inline wording that is more
  than a phrase; several cases where the app accepts none; and, last, that what it would
  write reads back as one passage with no grammar problem. **What it writes** never shows broken output: the last form
  that could be written, marked as such with the reason, or nothing and the reason.
- **Tools → Access summary…** (`access-summary.js`, `access-summary-dialog.js`): who reads which words, for every
  passage in the order of the text, whichever copy is previewed. Each case is a line in the app's labels (“Reviewer or
  Editor, and Print”), its wording as readable words, cut short at 110 characters; wording left out, and **Everyone
  else** where some reader is left for it, are said. A case an earlier one takes all the readers of is marked never
  read, and where one reader can fit two cases a note says they read the first. What can't be read comes first, in red
  boxes: what is wrong, and the fixes its chip, the Access dialog, or Check anonymity… has, each one Undo step.
  Several problems in one stretch show the first, with the rest folded, since fixing it often settles them. A passage
  a stray `{access end}` leaves out is in that box, not listed as read. Click a card (or Enter on it) to select the
  passage in the text, near the top of the pane; **Back to the summary**, above the text, returns to the same card. Up,
  Down, Home, and End move between cards. **Copy report** says beside it that it holds every reader's words. The item
  is grayed out, with “No passages for some readers on this page” as its tooltip and its reason in the command palette,
  when there is no passage or problem (`hasSummary`, asked as Tools or the palette opens), and absent without access
  conditions. Where the writer may only comment, the fixes aren't offered.
- **Tools → Check anonymity…** (`reveals.js`, `anonymity.js`, `anonymity-dialog.js`): rules, no language model, for the
  copy that hides the writers, whichever copy is previewed (`anonymityCopies`: each value whose `conceal` has `authors`
  or a `field:`; a choice of copy when there are several), in every combination of the other conditions' values. It
  finds passages that can't be read and earlier spellings (each with its rewriting); the writers' names (the front
  matter's `author`/`authors`, and `identity().names`), in full and by surname, and the app's other identity terms;
  citations of their own work (flagged, with no one-key fix: the writer chooses neutral wording or keeps the citation);
  phrases such as “our previous work”; acknowledgement, funding, and similar sections; addresses on their own sites
  (`identity().sites`); values of front-matter fields the copy conceals (`field:<name>`); and `{ref …}`s and footnotes
  the copy would leave pointing at nothing. The app's `findings(copy)` are asked for that copy and shown under “Found
  by the app”. With no copy that hides the writers, it checks the one previewed, and says names weren't looked for.
  **One place at a time**, in its sentence, in a red box, with what that copy will read instead, filled in and
  changeable. A count and a bar say how many are done and left, and each other place left is a red box under it: click
  one to do it now.
  | Key | Button | |
  |---|---|---|
  | Enter | **Fix it** | Writes `{access audience:reviewer}[Author]{access otherwise}…{access end}` (a section as a block that copy leaves out; nothing typed leaves the words out) and goes on. Everyone else reads what was there. |
  | O | **It's OK** | A false alarm, or a risk taken: remembered with the article, privately (below). |
  | S | **Skip** | Goes on; it stays in the list, in red, as skipped. Nothing is remembered once the dialog closes. |
  | T | **Show in text** | Selects the place; **Back to the check**, above the text, goes on from there. |
  | Shift+Enter, Shift+O | **Fix all**, **OK all** | Every place with the same words. One Undo step. Always there, for one place too (“Fix all 1”), so Shift+Enter can go all the way. |
  | ⌘Z or Ctrl+Z | | Takes back the last thing done here. |
  | ⌘S or Ctrl+S | **Save** | At any time, midway too: what is left is found again next time. Not the page's own Save. |
  | Enter, with nothing left | **Save** | The focus is on it, so the key that fixed the last place finishes. |

  Where there is no fix, Enter is Show in text, never It's OK. What is done folds into **Fixed** and **Marked OK**, each
  opened to take one back or look again. **Save** keeps it all; **Cancel** takes back everything done since the check
  opened, fixes and OKs, in one Undo step, and leaves what was typed in the text meanwhile. Escape closes when nothing
  was done; otherwise the first press asks, and a second is Cancel. A fix on a changed text is refused, and the text checked
  again. A passage that can't be read can't be marked OK.
  **OKs** are kept in the comments' store ([the data contract](data-contract.md#comments-060)), so co-writers see them
  and no copy has them. Each is tied to its words and the words just around it: edits elsewhere, a fix beside it, or a
  comment on it keep it; rewriting the sentence asks again. With comments off, they last while the page is open.
  **The mark beside the preview control**, in the preview's bar, says how many are left (“⚠ 5 to check”), “✓ Nothing left to
  check”, or that no writer's name is known; a click opens the check. It counts the app's findings once they have been
  asked for this text. The control shows on a page with no passages too when there is something to check.
  **The item is grayed out when the page has nothing for it to check in any copy the app offers**, not only the one
  shown (`revealsToCheck`), with "Nothing on this page to check" as its tooltip and its reason in the command palette.
  It is on when the app has `findings` of its own (their answer isn't known until asked); when the text has an access
  passage, a near miss, or an earlier spelling; when some copy conceals `authors` and no name is known, since the check
  then says so; and when any rule finds something. It is asked as Tools or the command palette opens, never while
  typing. `editor.checkReveals()` opens the check either way.
  **Names and topics the app asks to keep private** (`sensitive.js`, the
  [`sensitive`](data-contract.md#names-and-topics-to-keep-private-070) option) come first, with or without
  access conditions. The text is read once as written, every passage included, whichever copy is chosen. **Fix it
  changes the words themselves, for everyone** (the box says "Everyone reads"), with the app's words or `[withheld]`
  filled in; it never writes an access passage. A name that is an ordinary word too ("Will") is never fixed or marked
  OK many at once. In a tag, a file name, math, code, a link's title, a link or footnote label, an HTML
  comment, or the front matter, it is flagged with no one-key fix. **A web address with one in it is one finding, the
  whole address**, highlighted and counted once however many it has, with the words that set it off named; part of an
  address is never changed. Where it is a Markdown link's, **Remove the link** takes the address (and the link's title)
  out for everyone and keeps the link's words, in one Undo step. It is offered only where the text, read again without
  the link, has everything else as it was; a bare address, an image's, or one in a tag is changed by hand. A name in the
  link's words is a finding of its own. Its OK is kept with none of its words. Once something is changed for
  everyone, the dialog says that earlier versions may still hold the old words. Comments are not looked at: they are in
  no copy. **A mark of its own** ("⚠ 3 private words") is in the preview's bar, beside the preview control, or without it in an
  app with no access conditions, and shows only while the page has one. The menu item is on when the page has one, or
  when the app's list couldn't be read, which the check then says.
- **File → Download this copy (.md)** and `editor.accessText(context)` give the body (front matter and comments left
  out) for the bar's values or a context you pass (`accessCopy`), and refuse with every problem located (an
  `AccessError`). `renderArticle(text, { access, conditions })` and `printDocument` draw a copy without an editor.
- **Numbering** is per copy: a figure or footnote inside a passage a copy leaves out is not in that copy, so the
  figures after it are numbered without a gap. A reference to it from text that stays points at nothing, which the
  check lists.
- **Merges:** `accessZones` (access.js) is a ready `zones` option, from the syntax alone, so moving a page between
  apps never changes how it merges.
- **Copy records (not built):** a host that keeps a record of each copy it makes could be given an
  `onCopy(manifest)` callback with the selected values, the renderer version, and a hash of the selected output. It
  is documented in the data contract as a hook only, for Randal to decide.

## Versions

Versions let a writer go back days later and see what changed, word by word, without pressing Save to be safe
([versions and save](versions-and-save.md) is the design; Randal agreed it on 24 Dec 2026). They are off unless you
pass `versions`: a host's `storageKey` alone makes no IndexedDB copy, so a shared computer or a restricted text
needn't keep one.

```js
mountEditor(el, { text, render, save, storageKey: 'kr:essays/masks',
  versions: { key: `${person}:essays/masks`,                 // the document, as you name it; may include the person
              limits: { keepAllHours: 72, perDocumentBytes: 100e6 },
              timing: { pause: 20_000 } } });
// on signing out: editor.versions.clear({ prefix: `${person}:` })
```

**When versions are made.** Automatically: when typing pauses for 30 seconds and the text differs from the last
version by 20 words or 2 minutes of work; at most once every 5 minutes while typing goes on; when the page is hidden or
closed (the recovery copy is written at once, too); at the first change of a sitting (the text as it was, if it isn't
the newest version); and just before and just after Import a file, Import citations, Save without importing, Reset,
setting `editor.text`, a paste or drop of 200 words or more, and Restore. A kept copy from a tab that closed becomes a
version when the page opens again. Identical text never makes a second version; a change of spacing alone does. By
hand: File → Save (⌘S) makes a *saved* version (after your `save` succeeds, when you pass one); Save a named version…
asks for a name; `editor.saveVersion(name)` makes one from your code (before publishing, say) and resolves to it.
`editor.saveVersion({ name, actor, sources, reason })` also takes an actor for this version only, its `sources`, and
`reason` `'merge'` or `'suggestion'` (a host recording a merge, or a suggestion someone accepted).

**Who made each version** (`actor` option): `{ id, name, kind, basis }`, or a function returning one, when the host
knows who is writing. `kind` is `human`, `model`, or `system`; `basis` is how you know (`signed-in`, `declared`,
`this-browser`). Every version this window makes carries it; without it versions carry `actor: null`, and Who wrote
what says their words are unknown. A model's words are recorded as the model's, never as the person's: a host that
lets a person accept a model's suggestion saves the version with the person as `actor` and the suggestion's stretch in
`sources` with the model as its actor.

`timing` changes the rules: `{ pause, minWords, minWork, every, sittingGap, bigPaste }` (milliseconds and words;
defaults 30 000, 20, 120 000, 300 000, 1 800 000, and 200).

**The Versions panel** (File → Versions…) takes the preview's place, so the text stays in view. It shows only the
button bar, the filter, and the list (Design rules, above): versions newest first, a page at a time, each sitting (a
stretch without a 30-minute gap) starting with a line saying when it was. Choosing one opens it in a dialog over the
list (the list doesn't move or scroll; another row can be chosen while it is open, and Escape or × closes it), with
where versions are kept, its details, and a comparison with the current text, word by word (`<del>` and `<ins>`, struck through
and underlined, with words for screen readers; paragraphs moved whole shown as moved, and moved and changed shown with
their changes; unchanged ones folded), or line by line with Show the exact source. The comparison is the merge
engine's `compare` (`merge.js`), so a changed marker, math, or code shows whole, never cut. **Compare** in the bar,
with two selected, compares them in a dialog, where either can be changed (or set to the current text). **Undo this version's changes** takes out what that version
changed, keeping everything since, through the merge view (see Merging): "before" is the version it was made from
(its `base`), or else the one listed before it. **Restore this version** keeps the current text as a version first, replaces the
text as one Undo step, and adds a *restored* version; Undo puts back what was there, and never removes a version.
A version holds only the text: with the Details panel that includes the front matter's `document:` key, so a restored
version brings back its document settings; in body-only mode they're kept by the host, and restoring leaves them as
they are (see Document settings).
Rename and Delete (which does as Delete in the bar does, below) appear where the store has them. Escape closes the
panel (or the dialog, when the focus is in one).

**The list, in the inator style** (Randal, 24 Dec 2026, after his look at PR #106). Every row has a checkbox; there is
no separate Select mode.

- **The button bar** on top, icon over label: **Undo** and **Redo** (deletes, renames, imports, and put-backs made in
  the panel, for as long as the page is open: closing the panel keeps them), **Delete** (red; the selected versions),
  **Export** ("Export 3" with three selected, "Export all" with none), **Import**, **Compare** (one selected: with the
  current text; two: with each other, the older first), **Restore** (one selected), and **Recently deleted** (where the
  store keeps deleted versions; below). A button that needs a selection says so and is grayed
  (`aria-disabled`, so it stays in the bar's Tab stop and a screen reader hears why); the arrow keys move along the
  bar.
- **The filter** below it keeps the rows whose name or kind holds the words, or whose text does (read a page at a time,
  as Find in versions is); Escape clears it. Beside it, **Select automatic, older than** a day, a week, a month, or
  three months, and **Select**, adds automatic versions without a name (never the newest; the whole store) to the
  selection.
- **Pages**, as in wav.inator: the footer says "1–25 of M · K selected" on the left ("(filtered from N)" while the
  filter is on) and, on the right, **Rows** (10, 25, 50, or 100; 25 to start, the choice kept for the session) and
  ‹ page / pages ›. The selection is kept across pages.
- **The header checkbox**, "Select all shown", acts on **the page shown** and cycles: the first click selects every
  row on the page (rows on other pages, or hidden by the filter, keep their selection), the second selects none of
  them, and the third goes back to the selection you had before the first. It shows a dash (indeterminate) when some
  on the page are selected. When you had none or all, it is just all and none; ticking a row in between starts the
  cycle again.
- **Keys and clicks:** Space on a row ticks it (Enter opens it); Shift+Up and Shift+Down extend the selection from the
  last row ticked; Shift-click (on a row or its checkbox) ticks the range; ⌘-click or Ctrl-click ticks one row; ⌘A or
  Ctrl+A in the list selects every row on the page. Up and Down move between rows.

**Delete** moves the selected versions to **Recently deleted**, where the store keeps one (`trash`, `untrash`, and
`deleted`, as the browser store has; see [versions and save](versions-and-save.md), section 4), without asking: a
notice at the foot of the window says "Deleted 1 version. Undo", and stays until you dismiss it (×) or do something
else in the panel, even if the panel closes. Its **Undo**, or the bar's, puts them back; Redo deletes them again.
**Recently deleted** in the bar lists them (the most recently deleted first, for 30 days after deletion, then they go
for good), with **Put back** and **Delete permanently**, which asks first, naming the count ("Delete 3 versions
permanently?"). Only there can a version be deleted permanently. Choosing one opens it in the dialog, with the same
two buttons. A store without Recently deleted removes at once, as before: Delete asks first, saying what goes (how
many of each kind, the named ones by name, any that can't be removed here; "Remove all 40 versions of this document
from this browser?" with every version selected, and a second time when named or saved versions are among them), and
the notice still offers Undo where the store can put versions back (`import`), with their ids, times, names, and keys.

Why the history outlives the panel: on 24 Dec 2026 Randal deleted a version after Find in versions and found no way to
get it back. The delete itself was undoable (the bar's Undo, at the top of the panel, and a line in the status
line saying so), but the panel's Undo history was cleared whenever the panel closed: Escape with the focus anywhere in
the panel, Close, or opening the merge view (Undo this version's changes). Escape is the likely one: after the
delete the focus is in the panel, and Escape there closes it.

**Export** writes one JSON file, `<slug>.versions.json` (or the title made into a file name):
`{ format: "draft-inator-versions", formatVersion: 1, key, title, exported, count, versions }`, each version its
VersionInfo plus `text` (and, from the browser store, its idempotency `key`), whole: a field this editor doesn't know
is written out as it came in. Any store can be exported (`list` and `read`); the browser store's `export()` is used
where there.

**Import** reads such a file (choose it, or drop it on the Import button). It skips versions already here (the same
id, the same idempotency key, or an exact duplicate: the same time and the same text), and says how many it added,
skipped, and couldn't read; it asks first only when the file came from another document. It never replaces a
version. With the browser store it uses `import()`, so imported versions keep their ids, times, kinds, names, and any
fields the store doesn't know; with a host's store that has only `add`, each version is added (oldest first, with its
`at`, `kind`, `name`, and `key`). The usual pruning then applies. Undo takes an import back.

**Find in versions** is the Find window's **All versions** (Edit → Find in versions…, or ⌘F in the panel): the
versions found are listed in a "Found in versions" dialog over the list, with × to close it. Without the Edit menu's Find (`edit: { find: false }`
or `edit: false`), Edit → Find in versions… puts the cursor in the panel's filter. A plain search is case-insensitive,
with the query's spacing folded (so a phrase is found across a line break), its characters taken literally; Case
sensitive, Entire word, and Grep work as in the Find window, and a pattern gives up on a version after 200 ms (the
status says how many were searched only in part). It reads the store a page of 20 at a time, newest first, listing
versions as they are found, so a store of thousands is searched without freezing the page; Stop ends it, and a new
search ends the last. Choosing a result shows that version, with the words marked (`<mark>`) in its view and folded
paragraphs holding them opened; Next match moves between them. **Select the N versions found** adds them to the
list's selection, for Delete, Export, or Compare; the text in the page, its Undo history, and its recovery copy may
still hold the words.

`versions-extras.js` has the pure parts (`findMatches`, `searchVersions`, `versionsFile`, `parseVersionsFile`,
`planLoad`, `exportChoice`, `importInto`, `olderAutomatic`, `removalSummary`, and `keepForUndo`) and `list-select.js` the
selection's (`headerState`, `cycleSelectAll`, `rangeSelect`, `listFooter`, `pageOf`, `pageWith`), tested in Node;
`versions-tools.js` has the panel's part.

**Two tabs.** When the same document (the `storageKey`, else the versions key) is open in another tab of this browser,
both tabs show a bar: "This page is also open in another tab; changes in both are kept as separate versions" (without
versions: "each tab keeps its own copy of its changes in this browser"). The bar goes when the other tabs close, and
comes back when another opens; OK hides it for the tabs open now. Tabs find each other with a `BroadcastChannel`
(`draft-inator-tabs:<key>`): each says hello as it opens, that it's still here every 2 seconds, and bye as it goes
(`pagehide`); a tab not heard from for 6 seconds (2½ minutes if it was hidden, since browsers slow a background tab's
timers) is taken as closed, for a tab that crashed or was killed (`tabPresence`, `presenceBook`, `PRESENCE_TIMES`); each tab has an id in `sessionStorage`, so a reload keeps it, and a
duplicated tab (which copies `sessionStorage`) takes a new one. Each tab's recovery copy is its own
(`<storageKey>:draft:<tab>`). On opening, the editor waits a moment to hear which tabs are open, then offers each kept
copy in turn: this tab's own first (after a reload), then the newest; a copy that a tab open now is keeping is that
tab's, and isn't offered; one identical to the page or to a newer copy is forgotten. With versions on, each offered
copy also becomes a version. The single copy earlier versions of the editor kept (`<storageKey>:draft`) is still
offered, and forgotten on Save.

**In this browser** (`versions: true` or `{ key, limits, timing }`): `createBrowserVersions` in `versions.js`, one
IndexedDB database (`draft-inator-versions`), opened only when first used, texts compressed with the browser's
`CompressionStream`. `key` defaults to `storageKey`. `editor.versions` is the store; `clear()` removes this document's
versions, and `clear({ prefix })` every document whose key starts with `prefix`. Pruning removes only automatic versions
without a name, never the newest:

| `limits` | Default | |
|---|---|---|
| `keepAllHours` | 24 | Every automatic version from this long |
| `keepSittingsDays` | 30 | Then the last of each sitting, this long |
| `keepWeekly` | `true` | Then the last of each week (`false`: none older) |
| `perDocumentBytes` | 20 MB | Compressed; over it, the oldest automatic versions go first, and when only protected ones are left, automatic versions stop and the status line says so (Save still tries) |
| `totalBytes` | 200 MB | Every document in this browser, and at most half the free room the browser reports |
| `maxVersions` | no limit | Per document |

Raise them for a writer who wants more (Randal: the defaults are a starting point). Browser storage isn't safe
storage: clearing site data removes it, and every page on the same origin can read it.

**Your own store.** Pass an object with `list({ before, limit })` → `{ items, more }` (newest first), `read(id)` →
`{ ...info, text }`, and `add({ text, kind, reason, name, base, restoredFrom, sitting, actor, sources, at, age, key })` → `{ version, newer }`;
optionally `rename(id, name)`, `remove(id)`, `subscribe(fn)` (returns a function that stops it), `where` (in words: "the
site", "the server"; the editor's messages use it), and `restore(id, { text })`, which replaces the editor's own Restore
(for a host whose versions are whole files). Ids are opaque strings. One `add` runs at a time. In each `add`:

- `at` is when the editor captured the text (ISO), by the writer's computer's clock. Order the list by the version's
  time, so a text sent late (after being offline) takes its place in time rather than the top of the list.
- `age` is the milliseconds from capture to this send, recomputed on every retry. A store shared between computers
  should time the version by its own clock, its now minus `age`, not by `at`: computers' clocks differ, and a slow
  one would put an older text on top. A store with one clock (the browser store) may keep `at`.
- **The `at` your store returns is authoritative.** The editor uses `version.at` from `add`'s answer, never its own
  clock, to decide whether the version became its newest, and compares versions heard through `subscribe` by the
  same times.
- `key` is an idempotency key, made once per version and the same on every retry. If an `add` with a key you already
  have arrives (the first got through and its answer was lost), return that version and add nothing. The browser store
  does.
- `base` is the newest version the editor knew when it first asked, kept unchanged on retries.
- `actor` (added 24 Dec 2026) is who made the version, as the host told the editor, or null. Keep it as given; never
  fill one in. `sources` (optional) is `[{ start, end, version?, actor? }]`, offsets in this version's text: the words
  there came from that version (a merge's other side), or were composed by that actor (a suggestion the version's
  actor accepted). Keep both, and return them from `list` and `read`, so Who wrote what can show them.

Throw errors with a `code`:

- `offline`: the version waits in the editor's outbox and is sent again, oldest first and unchanged, when the browser
  is back online and before the next version. For your store, the outbox is also kept in IndexedDB (a database of
  its own, `draft-inator-outbox`, keyed by the document: your store's `key`, the `key` option, or `storageKey`), so
  a version still waiting when the tab closes or reloads is sent on the next load, with its original `at`, `base`, and
  `key` (`age` counted from when it was captured), and the status line says so. The status line says "Can’t reach the
  site: versions are kept in this browser until you’re back online". Pass `versions: { store, outbox: false }` to keep
  the outbox in memory only (closing the tab then loses it; the recovery copy, when you keep one, still has the text;
  the message says "in this tab"). On signing out, `persistentOutbox({ key }).clear({ prefix })` (versions-extras.js)
  forgets waiting versions too. Two tabs of one document may both send a waiting version; your store's idempotency
  `key` check keeps it once. A retried text older than the newest version the editor knows doesn't become its newest.
- `forbidden`: the writer is told once, and automatic versions stop for the rest of the sitting, so someone who lost
  access doesn't send the text again every few minutes. Save still tries (and reports the error); a Save that gets
  through starts them again, and so does reopening the page.
- `conflict` (with `error.newer`), `full`, and `not-found`. Messages name your `where` ("no room left on the site"),
  never browser storage.
- These four (`forbidden`, `full`, `not-found`, and `conflict`, the editor's `FINAL_ERRORS`) are final: sending the
  same version again would get the same answer. On a first send the error is shown; a version waiting in the outbox
  that meets one is dropped, and the writer is told once (`forbidden` by its own message).
- Anything else (a plain Error, a server's 500) may pass. The version stays in the outbox, the status line says it
  isn't sent yet and will be tried again, and it is sent again after 5 seconds, then 15 seconds, 1 minute, 2 minutes,
  and 5 minutes (`RETRY`), as well as when the browser is back online and before the next version; later versions
  wait behind it, so nothing arrives out of order. After 6 failures it is given up, and the writer is told once, with
  the time of the version and the error. `offline` isn't counted: it waits for the network, however long.

**`subscribe`** tells the editor of versions added elsewhere: the panel refreshes, and if the version holds the
editor's text (its newest version's, or what's in the pane now) it becomes the newest version the editor knows, so its
next version names it as `base`. That is how a body-only host adds its own versions, for a change to the title or
audience that makes no editor version. A version with other text (another tab, another person) stays a branch: the
status line says a newer version was saved elsewhere.

**VersionInfo:** `id`, `at` (ISO time), `kind` (`auto`, `saved`, `restored`, `set-aside`), `reason` (`pause`,
`timer`, `leave`, `import`, `open-file`, `paste`, `replace`, `restore`, `save`, `recovered`, `sitting`, `merge`,
`suggestion`), `name`, `base`, `restoredFrom`, `actor` (`{ id, name, kind?, basis? }` as the host gave it, or null when
unknown; the browser store keeps what it is given and never claims who wrote), `sources` (above; optional), `sitting`,
`words`, `size`, `added` and `removed` (words, against the version it was edited from when the store has it, else the
version before), `spacing` (only spacing changed), `removable`, `whyNot`, `sent`.

Versions aren't page data: nothing in them reaches a published page, and the data contract is unchanged.

## Merging

When two people change the same text, nothing is overwritten and nothing is merged unseen ([merging](merging.md) is
the design; Randal answered its questions on 24 Dec 2026). The merge view opens in the preview's place, like Versions,
in three cases:

| When | base | mine | theirs |
|---|---|---|---|
| Your `save` (or, with versions alone, the store's `add` of a saved version) throws `conflict` | `merge.fetch`'s `base`, else the text as loaded or last saved | the text | `merge.fetch`'s `theirs`; without `fetch`, the store's `read(error.newer.id)` |
| A newer version heard through `subscribe`, while the writer has changes of their own | the same | the text | that version (or `merge.fetch`'s) |
| Undo this version's changes (the Versions panel) | that version | the text | the version before it |

The second is offered, not forced: a bar above the text says "Ana saved a newer version", with **Compare**, **Bring in
their changes**, and **Not now**. You can also open the view yourself: `editor.openMerge({ theirs, base?, label?,
extraItems? })` resolves to `{ accepted, text }` once the writer accepts or leaves (nothing is saved: save after).

**The view.** A summary ("3 changes merged, 1 needs you"), with **Review what merged** (collapsed) so nothing merged
is hidden. Each conflict is a region headed "Conflict 1 of 2: Both changed the same sentence differently", with
**Yours**, **Theirs**, and **What it was** side by side (stacked when narrow), the words that differ from the original
marked `<del>` and `<ins>` (said as "deleted" and "inserted"), markers and math whole. Its choices: Keep yours, Take
theirs, Keep both, Keep the original, or Edit… (a box holding yours); for a move, Your place, Their place, or Both
places. Each choice is one Undo step in the view (**Undo** and **Redo**, or ⌘Z and ⇧⌘Z there). Keys, while the focus
is in the view and not in a box: N and P (or J and K) for the next and previous conflict, 1 to 4 to choose, E to edit.
Each answer is announced ("Conflict 1 settled: took theirs. 1 left."). Light and dark follow the editor's colors.

**Accept stays off** until every conflict is decided, every one of your `extraItems` is resolved, and, with `zones`,
`checkAudience` passes on the text the answers make, or the writer has confirmed each change it lists (shown in the
words of `AUDIENCE_REASONS`, with Keep and Change). For an `audience` conflict the view shows, before the writer
answers, who would be able to read the words with each choice ("Keep yours: everyone · Keep the original: members
only"), from your `zones` run on the text that choice makes; only such an answer counts as confirming a change inside
it (cms.inator's condition). A **clean merge** is shown too, collapsed, with the focus on **Accept the merge**: one
click (Randal, question 6).

**Accept** replaces the text, as one Undo step, with versions just before and after (reason `merge`), and the
`'change'` event says `source: 'merge'`. Undo (⌘Z in the text) puts back the text as it was. Until then the writer's
text is untouched: **Leave the merge** keeps it exactly as it was. The writer can go on typing while the view is open;
the merge is made again, keeping each decision whose conflict is unchanged. After a refused Save, Accept saves again
against the newer version (the editor's base becomes `theirs`, and with versions the newer version becomes the base
of the next one). If that Save is refused too, the merge opens again with the merged text as mine: only what changed
since comes back, and decisions whose conflict is unchanged are carried over; one that changed is asked again with a
note ("They changed this again since you decided").

**Your functions** (all optional, in `merge`):

```js
mountEditor(el, { text, render, save,
  zones: text => myZones(text),                       // [{ start, end, zone }], { start, end, marker: true }, { start, end, problem }
  zoneLabel: name => (name === null ? null : `${name} only`),   // null: text outside every zone
  merge: {
    // A Save was refused with `conflict` (reason 'save'), or a newer version arrived (reason 'newer', with `version`).
    // Return the two texts, and take note of the newer version: your next save is against it.
    fetch: async ({ reason, error, version, base, text, editor }) => {
      const newer = await readTheDraftAgain();
      if (!newer) return null;                          // no merge possible: the writer's text is kept, and they're told
      return { base: textAsOpened, theirs: newer.text, label: `Ana’s save at ${newer.time}`, extraItems: [...] };
    },
    accepted: ({ trigger, text, base, theirs, version }) => { /* the writer merged with `theirs` */ },
    extraItems: ({ trigger, editor }) => [],            // your own items, when you don't return them from fetch
    onExtraItem: (id, choiceId, view) => ({ chosen: choiceId, resolved: true })   // or later: view.updateExtraItem(id, { … })
  }
});
```

- **`fetch`** returns `{ base?, theirs, label?, extraItems? }`, or `null` when no merge is possible (the writer lost
  access, or the entry was deleted or moved). It may instead throw an error with code `forbidden` or `not-found`, as a
  `save` may: the editor keeps the text, keeps a version of it (and the recovery copy, with `storageKey`), and says so
  plainly ("This entry can't be saved here any more: you no longer have access. Your text is kept."). No view opens.
  github.js's `SaveConflict` now carries `code: 'conflict'`; for KR, `fetch` reads the file again for `theirs` and
  keeps its new `sha` for the next save, and `base` is the text the editor loaded.
- **`extraItems`**: your own fields that need a person too (front matter merged by you, such as "who can read it"),
  each `{ id, title, summary?, choices: [{ id, label }], chosen?, resolved? }`. The view lists them under "From the
  site", with the same buttons and announcements. Answering calls `onExtraItem(id, choiceId, view)`; return
  `{ chosen, resolved, summary }` (or a promise of it), or call `editor.mergeView.updateExtraItem(id, { chosen,
  resolved, summary })` later (after your own editor for the field, say). Accept stays off until each is `resolved`.
  draft.inator never reads or writes your fields.
- Without `fetch`, a refused Save of the version store is merged from the store (`error.newer`, and the newest version
  this window knows as base); without either, the refusal is shown as before.
- **Before you save a merged text** (including one changed after the view closed), call
  `checkAudience(base, mine, theirs, text, { zones })` from `merge.js`, and don't save while it lists anything the
  writer hasn't confirmed (docs/merging.md, section 3a).
- **The zones are not access control**: they only stop a merge from moving words between readers without a person
  deciding. Who may read what is your server's job.

The demo shows all of this without a host: File → Simulate someone else's save (in another paragraph, in the sentence
you changed, or opening the members' part of `?sample=members` to everyone), then Save.

## Importing citations

With citation.inator's importer, the toolbar's **Import citations** finds author–date citations such as
"(Bell, 1992, p. 94)" and the reference list in the article, and shows each citation in its sentence with the work it
matches and why ("authors match, year matches").
- **Proposed, not applied:** unique matches start selected and can be changed; others need a choice; "Leave as
  written" is always there.
- **One undoable step:** accepted citations become `{cite …}` markers, keeping locators, prefixes, and the
  narrative form, and the typed reference list can be replaced by `{cite endnote}`.
- **Unmatched citations stay exactly as written.**

```js
import { processImportRequest } from '/admin/draft-inator/citation-import.mjs';   // cite.inator 0.6.1
import { describeCitation } from '/admin/draft-inator/citation-tools.mjs';

mountEditor(el, { ..., importer: {
  process: processImportRequest,
  describe: (id, cache) => describeCitation(id, cache, { citationStyle: 'chicago-author-date' }).text,
  siteCache,                                             // the site's citation cache
  onRecords: (records, cache) => keepNewWorks(records)   // e.g. reference files in the page's pull request
} });
```

- **The site's own works.** With `siteCache`, a reference that looks like a work the site already has is offered as
  that work ("Use the site's *Ritual Theory, Ritual Practice*", with what matches), or as a new work. One proposal
  with nothing in conflict is selected, visibly; the writer confirms by converting. Nothing is merged unseen.
- **Ids for new works.** `siteStyleId` (exported from `importer.js`) gives `bell-1992-ritual`: first author's family
  name, year, and the title's first word, made unique. A site with another scheme passes `recordId(record, { taken })`.
- **Citations typed by hand.** While the article has author–date citations that aren't markers yet (pasted in from
  a word processor, say), a banner says so, with examples and an **Import citations** button, and checks again after
  every change and at once on paste. `importer.handTyped` sets how firm it is: `'require'` (Save refuses until they're imported, and there's no way
  round it: a site that forbids citations typed by hand), `'block'` (the default: Save refuses
  until they're imported, or until the writer chooses **Save without importing**, which lasts until more
  are added; citations left as typed in an import count as allowed), `'warn'` (the banner only), or `'off'`. `editor.handTyped` gives `{ count, examples }`.
- **Save without importing** (cite.inator 0.5.1; Randal, 25 Nov 2026) doesn't just let plain text through. Each typed
  citation with no entry in the reference list becomes an unresolved placeholder, `{cite pending-rivera-2020 |
  unresolved:"(Rivera, 2020)"}`: a real citation that keeps the words typed, flagged by the build, with its placeholder
  record saved with the page. The status line counts unresolved citations ("1 unresolved") until each is opened and
  given its work. Citations whose work is in the typed reference list can't be placeholders in cite.inator 0.5.1; they
  stay as plain text, and the result line says so and points to Import citations. One undoable step, with Undo.
- **The review's sections.** Three disclosures, each with a live count in its heading: **Needs your attention**
  (several candidates, or no reference; nothing is chosen for you), **Works this site already has**, and **Probably
  right** (one clear match each, selected and changeable; closed to start). Close one and its heading still says
  what's left ("1 to decide", "all decided ✓", "2 changed"). Convert waits, and says "Decide 1 more", until every
  citation in Needs your attention and every site work has a decision, "Leave as written" included. Cancel and
  Convert stay in view at the bottom.
- **What it becomes.** Each citation says in words which works it will cite, new or the site's own (two works by the
  same people in the same year are told apart by title), with **Show code** for the exact marker from cite.inator's
  own preview of the current choices, in the sentence it sits in. A citation is converted whole: leaving one of its
  works leaves all of them, and it says so. The review runs as soon as it opens, and again when the style changes.
- **Choices are remembered** while the page is open: reopening the review, or opening it after Undo, brings back what
  was decided for each citation and the reference list.
- **The typed reference list** is a decision of its own. Converted citations get an automatic list of works cited, so
  keeping the typed one means readers see two lists. One list (replace) is chosen to start; two lists is a choice.
  Its entries are shown, and any no converted citation uses are flagged, since replacing the list removes them.
- **Evidence in plain words.** "Same title, authors, and year." Capitals, punctuation, and initials against full
  names don't count as differences; a site title without the source's subtitle says "the site's copy has no
  subtitle". Internal ids aren't shown. Adding a work the site already has warns that the site would have two copies.
- **After converting**, a line above the text says what happened ("Converted 6 citations; 1 left as typed; 2 new works
  will be saved with the page …") with **Undo**, which reverses the whole import in one step. The caret goes to the
  start of the change, with nothing selected, so the next keystroke can't replace it. Closing the review, by Cancel
  or Escape, returns focus to where it was opened from.
- **The site's own works, by policy.** `importer.siteWorks`: `'offer'` (the default: one clear match is selected;
  anything written differently waits for a choice), `'prefer'` (one match is selected even when written a little
  differently), or `'require'` (no "Add it as a new work" where the site has a match).
- **What the site keeps.** Only new works that a converted citation cites join the works list (with notes) and go to
  `onRecords`. The site's own works, reused, are already there; references nobody cites are not kept.

## Suggested cues

A citation's `cue:` tells anyone reading the file which work it is (`{cite smith-2024-tides | cue:"Smith & Lee
2024"}`). The Cite block owns it, but since #122 (Randal, 24 Dec 2026: "The user needs to be alerted if draft/cite
thinks it has a better cue … The user could say keep their existing one or accept the new one") it never changes a cue
the marker already has without the writer.

- **Generated or the writer's own, by comparison.** A cue equal to the work's description (`DRAFT_WORKS[].note`) is
  the generated one; a cue that differs is the writer's own. Nothing in the page records which is which: the
  comparison is enough, and it adds no noise to the marker. A marker with no cue, a newly chosen work, and a changed
  work get the description, as before.
- **Refreshed when the description changes while the page is open.** `editor.updateWorks(works)` (the host's build ran
  again, say) refreshes every cue that equaled the old description, as one undo step, and suggests the new wording for
  the rest. Between visits there is no record of what an older description said, so a cue that no longer matches is
  offered, not refreshed: one click (or **Use all**) settles it.
- **The Cue field.** Randal on #133: "I don't know how I COULD add my own cue! That seems an omission!" The form has a
  **Cue (how this citation reads in the text file)** field under the work, with help text saying that readers see the
  formatted citation and the cue is for people reading the file. It shows the cue the marker will have: generated (a
  quiet "generated" note under it) or the writer's own ("your own", with **Use generated**, which puts the work's
  description back and returns focus to the field). Typing makes it the writer's own, saved exactly as typed (spaces
  run together and trimmed; quoted and escaped as every cue is). **Empty means the generated cue** (the note says so as
  it happens): the Cite block owns `cue:`, so a citation always has exactly one, and "no cue" isn't a choice; a work the
  site doesn't describe gets its id. A cue typed for a newly added or changed work is kept too. In the block, the field
  is `cueText`; a hidden `cueShown` holds what it first showed, so in Sveltia, which shows the field and its hint but
  says nothing about typing, a value that differs is the writer's; draft's form also sets `cueTyped` on typing. An
  untouched field changes nothing: an unchanged citation is written back byte for byte.
- **In the form.** Under the Cue field: "Suggested cue: Smith & Lee 2024", with **Use suggestion** (it fills the Cue
  field) and **Keep mine** (it leaves the field alone). Opening the form changes nothing; Use changes only the cue. A
  cue the writer has just typed isn't argued with.
- **Across the article: Tools → Check cues….** It lists each citation with a suggestion in its sentence, yours and the
  suggestion side by side, with **Use** and **Keep mine**, and **Use all** and **Keep all**. Each Use is one undo step;
  Use all is one step for all of them. It is built like the captions' To check dialog. The menu item carries the count
  ("Check cues… (2)"); with none, it opens and says so. `tools: { cues: false }` removes it.
- **The bar is for news.** Randal (25 Dec 2026): "when does that happen? just because I inserted a citation?" A cue that
  merely differs from its work's description is no news (older pages are full of them), so the bar above the text
  shows only when something this session gave a better cue: `updateWorks` changed a description or described a work
  for the first time, or a DOI typed in the text was resolved (`newsworthy` in cues.js). Its **Review cues** opens
  Check cues; × puts the news aside until there is more. The demo's sample cues match their works, so a fresh demo
  shows nothing to review.
- **Keep mine is remembered** in this browser (`localStorage`, `draft-inator:cues-kept`), never in the page, for that
  work, that cue, and that suggestion: it isn't offered again, but a different suggestion (the description changed
  again) is. A host that wants the choice to follow the writer passes its own store as `cues.kept`.
- **DOIs typed by hand.** `{cite doi:10.5555/12345678}` for a work `DRAFT_WORKS` doesn't describe is looked for in the
  site's citation cache (offline; `cues.cache`, else `citations.cache`, else `importer.siteCache`), and, only when the
  host turns it on with `cues.lookup`, looked up through cite.inator. The work joins the works list with a readable cue
  ("Doe & Roe, 2021") as a **suggestion**; the page changes only on Use. A looked-up work's record goes to
  `importer.onRecords` once its cue is used, like an import's new works. A lookup that fails says so in the bar.

```js
import { createBrowserEnrichment } from '/admin/draft-inator/citation-import.mjs';   // cite.inator 0.6.3
import { lookupWith } from '/admin/draft-inator/cues.js';

mountEditor(el, { ..., cues: { lookup: lookupWith(createBrowserEnrichment()) } });   // CSP: connect-src api.crossref.org
```

In Sveltia CMS, which can't ask, the block keeps every cue a marker has, and writes the description only where there
is none, or where the writer emptied the Cue field. `draft-inator cues` still reports every cue that differs from its work's description, and `--write`, a
maintainer's explicit choice, replaces them all.

## Equations and cross-references

Pass KaTeX (vendored in `vendor/katex/`) and the preview draws LaTeX math as MathML, numbers labeled equations and
figures, and resolves `{ref …}`. MathML needs no fonts, no stylesheet, and no inline styles, and screen readers read it.

```js
import katex from '/admin/draft-inator/vendor/katex/katex.mjs';
mountEditor(el, { …, math: { katex, macros: { '\\R': '\\mathbb{R}' }, refNames: { eq: n => `(${n})` } } });
```

- `$…$` inline, `$$…$$` displayed, `{#eq:name}` after a displayed equation to number it, `label:fig:name` on a figure,
  and `{ref eq:name}` anywhere. Document settings can number every displayed equation, or number them by section, and
  change the words (see Document settings); `refNames` still wins over the words. The grammar is in the data contract. Move an equation or a figure and every number and
  every reference follows: the file never holds a number.
- Math with a mistake shows its source, marked, with KaTeX's message; a reference to a missing label is marked too.
  The status line counts both ("2 to fix"), and lists them on hover.
- `renderArticle` returns `equations` and `crossref` (the problems) alongside its other counts.
- A displayed equation is indented from the left margin, with its number flush right, as typeset papers do it. A site
  changes that with CSS: `--di-eq-indent` (default `2.5em`) and `--di-eq-align` (`left`, or `center`).
- **The Equation dialog** (the toolbar's Equation, or Ctrl+M; Ctrl+E or Edit equation when the cursor is in math):
  LaTeX beside how it reads, live; a palette of structures (fractions, roots, sums, integrals, binomials, matrices,
  cases, aligned lines), relations, and Greek letters, which wraps any selected LaTeX; on its own line or inside the
  sentence; and a label, checked against the article's others. It writes plain Markdown math and nothing else.
- Try it: `demo/editor/?sample=equations`.

## Live figures

A live figure is a figure drawn by the site's own JavaScript from settings written in the figure's tag. Its source is
`js:` and the name of a renderer the host registered, in place of an image's path; everything else is the Figure you
know (alt text, caption, credit, license, source, alignment, width, wrap, and a `fig:` label, numbered with images):

```text
{figure js:wave | label:fig:wave | alt:"A sine wave" | caption:"Two waves." | align:center | amplitude:.60 | frequency:2 | color:blue}

See {ref fig:wave}.
```

The syntax is in the [data contract](data-contract.md) ("Live figures"). Try it: `demo/editor/?sample=figures`, and
Insert → Figure… → Live figure in any sample.

### The security boundary: trusted JS figures

- **Only code the host registered runs.** The text names a renderer and gives it typed values; it never carries code.
  Nothing evaluates text: no `eval`, no `Function`, no script or module loaded from a URL in the text.
- So a renderer is as trusted as the rest of the site's JavaScript, and is reviewed and deployed with it. A writer can
  choose which registered renderer draws a figure and with what settings, nothing more.
- Running an author's own code would need its own design (a sandboxed frame, what it may load, how results are
  exported); this isn't that, and the roadmap keeps it apart.
- Under a strict Content Security Policy, draw with SVG presentation attributes (`fill="…"`, `stroke="…"`), not `style`
  attributes or `<style>` elements, which `style-src 'self'` blocks. Draw ink with `currentColor`, so dark mode and print
  follow the page by themselves.

### Registering a renderer

Pass renderers when mounting, or register them on the page for every editor (as blocks register themselves); the
mount option wins where both name one.

```js
mountEditor(el, { …, figures: { renderers: { wave } } });
// or, in a classic script after forms.js:
window.DraftFigures.register('wave', wave);
```

A renderer is an object:

| Member | What it is |
|---|---|
| `label` | Its name in the Figure dialog ("Wave") |
| `params` | name → `{ type, min, max, step, choices, default, required, label, help }`. `type` is `number`, `integer`, `string`, `enum`, or `boolean`; `choices` (for `enum`) are strings or `{ value, label }` |
| `render(params, { el, theme, signal, width, label, tag })` | Draws the figure: resolves to an SVG string, an `SVGElement`, or an `HTMLElement`, or draws into `el` and resolves to nothing. `params` are typed (numbers are numbers). `label` and `tag` say which figure it is; a change to the caption or alt text alone doesn't draw it again |
| `toSVG(params, { label, tag })` | Optional: the figure as an SVG string, for static output (print, export, servers). Without it, static output uses `render` in a detached element (in a browser) |
| `fingerprint` | Optional: the engine's version (a release, or a hash of its source), recorded with every drawing |
| `saved` | Optional (0.7.0): `true` when it draws a result the app kept and never works it out again. The Figure dialog and the figure's chip then say Saved, not Live, by its `label`, and a dialog with no `params` shows no Settings |
| `validate(params)` | Optional: checks across settings; returns messages, or `{ key, message }` objects |

`theme` is `{ mode: 'light' | 'dark', ink, background, accent, muted }`, the preview's colors, for a renderer that
wants them. Renderers should be deterministic: a seed is a setting like any other, so the same settings draw the same
figure. The editor checks each renderer when it uses it (a bad name, no drawing function, a setting named like a
Figure option, a default its own type rejects) and leaves out one with problems, saying why in the console.

A complete minimal renderer (the demo's, `demo/editor/wave.mjs`, adds bars, labels, and a check):

```js
const wave = {
  label: 'Wave',
  fingerprint: 'wave 1.0.0',
  params: {
    amplitude: { type: 'number', min: 0, max: 1, step: 0.05, default: 0.8, label: 'Amplitude', help: 'How high it rises.' },
    frequency: { type: 'number', min: 0.5, max: 8, step: 0.5, default: 2, label: 'Frequency' },
    color: { type: 'enum', choices: ['blue', 'orange'], default: 'blue', label: 'Color' }
  },
  toSVG({ amplitude, frequency, color }) {
    const d = Array.from({ length: 201 }, (_, i) => `${i ? 'L' : 'M'}${i * 3} ${100 - 90 * amplitude * Math.sin(2 * Math.PI * frequency * i / 200)}`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 200" width="600" height="200">`
      + `<line x1="0" y1="100" x2="600" y2="100" stroke="currentColor" stroke-opacity=".4"/>`
      + `<path d="${d}" fill="none" stroke="${color === 'orange' ? '#d9822b' : '#3b7dd8'}" stroke-width="3"/></svg>`;
  },
  async render(params) { return this.toSVG(params); }
};
mountEditor(el, { text, render, figures: { renderers: { wave } } });
```

### In the editor

- **One Figure dialog for images and live figures.** Insert → Figure… (and Edit on any figure: Ctrl+E, or its card in
  Tidy view) opens one dialog; once a renderer is registered it has a segmented choice at the top, **Image** or **Live
  figure** (two radios, so arrow keys move between them; the editor's one segmented control, `.di-seg` in editor.css,
  shared with Compare's Inline or Side by side: one border, the chosen segment filled, and a focus ring on the focused
  segment alone, from the keyboard). Switching keeps what the two share (alt text, caption,
  credit, license, source, label, align, width, wrap: `SHARED_FIELDS`), and switching back brings back what the other
  kind had (an image's path, a live figure's settings). A new figure starts as an image, or as the kind last chosen
  this session. Without a renderer the choice isn't shown and the dialog is for an image alone. There is no
  separate Insert → Live figure…: one entry is easier to find, and the choice is the first thing in the dialog. The
  command `live-figure` stays, for a host's own button, and opens the same dialog starting as a live figure.
- **Two panels** (Randal's review), for an image and a live figure alike: the form on the left; on the right, **How it
  looks** (the drawing, or the image as the preview loads it, with its caption) above **What it writes** (the exact
  `{figure …}` tag, read-only, in the code face, wrapping, updated as each field changes, and nothing but the tag).
  When the dialog is narrow (a container query on the body, 52rem, so it follows the dialog's width, not the
  window's) they stack: How it looks on top, then the form, then What it writes, folded by default. The dialog never
  scrolls as a whole, so its heading and its buttons stay in view; only the body scrolls. Checked at 1400 by 900, 900
  by 900, and 900 by 640 (`test/browser/js-figures.check.cjs`).
- **At the top of the form**, always in view, in order: the image chooser (or, when inserting a live figure, the
  renderer, a select drawn like every other dialog select), the alt text, the caption, and the label (`TOP_FIELDS`).
  Alt text and the label are required and the caption nearly so, so no disclosure holds them (Randal, 25 Dec 2026).
  Everything else is in a disclosure.
- **License quick menu.** Beside the License field, a small chevron button (`aria-haspopup="menu"`) lists standard
  licenses (`LICENSES`: CC BY 4.0, CC BY-SA 4.0, CC BY-NC 4.0, CC BY-ND 4.0, CC BY-NC-SA 4.0, CC0 1.0, Public domain,
  All rights reserved), then the host's own from `figures: { licenses: [...] }` (strings, or `{ value, label }`; each
  listed once). Choosing one fills the field as typing would; the field still takes any text. Arrow keys, Home, and End
  move in the menu, Enter chooses, and Escape closes it (not the dialog).
- **Settings** are a form drawn from `params`: number inputs with their `min`, `max`, and `step`, choices as selects
  (drawn like the editor's other selects: every dialog select has the same edge and chevron), yes or no as a checkbox,
  each with its `help` and its range. A value out of range is marked at its input, and nothing is drawn from it.
- **Disclosures for the rest** (`GROUPS`), each summed up in one line when closed: **Settings**, for a live figure
  ("amplitude .60, frequency 2, color blue"; a setting not written shows its default, marked), **Credit** (credit,
  license, and source: "Ann Cox, CC BY 4.0, archive.org", or "None given"), **Layout** ("Center, full width", or "The
  site's defaults"), and **What it writes** (the tag). Credit and Layout start closed, since they are usually left
  alone. Settings start open when inserting and closed when editing (Randal: "don't mess with it"). A disclosure with a
  problem inside (a setting out of range, an unknown setting, any field marked) opens when the problem appears, and
  its summary says **Needs a fix**, open or closed.
- **Complaints are seen without opening anything.** What Save refuses ("Add alt text: …", a label already used, a
  setting to fix) is said beside the buttons, which are always in view, and the field it is about is marked
  (`aria-invalid`) and focused. The message follows the fields: it goes once they are fixed. Their open or closed state is remembered for the session (`sessionStorage`, `draft-inator:figure-dialog`;
  Settings for inserting and editing apart). It's movable like the editor's other dialogs.
- **Missing and unknown settings** (Randal's answers, 24 Dec 2026): a setting not written uses its default, and the
  field says so ("Not written in the figure: it uses the default, 2"); a setting the renderer doesn't know is kept as
  written and shown as an error, never dropped.
- It writes the one `{figure …}` line and changes only what was changed: a setting not touched keeps its spelling
  (`.60` stays `.60`); a number typed is written as typed. A new figure is written with every setting, so a later
  change of default can't change it. Settings the renderer doesn't know are listed and kept as written.
- **How a settings change shows in the history.** Compare versions and Who wrote what work on text, and compare a
  marker whole, so on its own a changed frequency is one long `{figure …}` tag removed and another added.
  `tag-options.js` compares the two tags' options by key, and both say the change in words: Compare puts
  "Figure 2 (wave): frequency 2 → 3" above the change (numbered as in the newer text; inline and side by side), and
  its summary line says "settings changed in 1 tag" rather than "only spacing differs"; Who wrote what attributes
  only the changed value to its writer (the rest of the tag keeps its own) and says "Brad Lee changed frequency 2 → 3
  on 24 Dec". The same works for `{box …}` and `{cite …}` options.
- **The preview** draws each live figure as an SVG that scales with its width. Drawing is asynchronous and cancelable:
  a placeholder ("Drawing js:wave…", its alt text for screen readers) until the renderer is done; a drawing is kept by
  its settings, so typing elsewhere redraws nothing; a renderer still at work when its figure leaves the text is
  canceled (the `signal` aborts). A renderer that fails or takes longer than `figures.timeout` (default 10 seconds)
  shows an error in the figure's place; the editor goes on.
- Settings with problems (unknown, repeated, the wrong type, out of range, required and missing, or the renderer's own
  `validate`) show in the figure's place, listed, and count among the status line's "to fix"; the text is untouched.
- **A renderer that isn't on the page** (another site, a build without it): the host's saved static SVG, if
  `figures.staticSVG({ name, label, tag })` returns one; otherwise the alt text and caption, with "Needs js:name". The
  tag is kept exactly as written.

### Static output: print, PDF, export, and keeping a drawing with the text

For papers (docs.inator), the static drawing matters as much as the live one: a figure has to print as crisp vector
SVG with its number and caption, and the drawing with its settings and fingerprint has to be enough to make it again.

- **Print and PDF** print the preview: live figures are inline SVG, so they print as vectors, with their numbers and
  captions, and a figure isn't split across pages. Placeholders and notes don't print, and the dialog's controls
  aren't in the preview at all. File → Print (and Export as PDF) waits for figures still being drawn. Ink drawn with
  `currentColor` prints black.
- **Export as HTML** carries the drawings inline.
- **Every drawing is stamped** with what made it (`stampSVG`): `data-draft-figure`, `data-draft-label`,
  `data-draft-fingerprint`, `role="img"` and `aria-label` (the alt text), a `<title>`, and a `<metadata>` holding
  `{ "draft-figure": 1, renderer, label, fingerprint, tag, params }`. `tag` is the whole `{figure …}` line, exactly as
  written, so the SVG alone says which renderer, which version, and which settings (seed included) made it.
  `readStamp(svg)` reads it back.
- **From the editor:** `await editor.figureSVG('fig:wave')` is one figure's stamped SVG (from `toSVG`, else `render`),
  and `await editor.figureSVGs()` every live figure's, each `{ label, name, tag, status, svg, fingerprint, params,
  errors }`. `editor.figureRenderers` lists the renderers it can use.
- **On a server or in a build:** `renderStatic(text, renderers)` from `src/editor/js-figures.js` does the same with no
  editor (renderers need `toSVG` where there is no `document`). Status `missing`, `invalid`, or `failed` says why a
  figure has no drawing.
- **Keeping it next to the text** is the host's job (Randal, 24 Dec 2026: the host saves `<label>.svg`, "this is the
  app"); draft.inator doesn't decide where. One way: at save, write each `ok` result's `svg` beside the page
  (`figures/<page>/<label>.svg`, or in the same commit), and give the editor a
  `staticSVG` that returns it, so the figure shows where the renderer isn't loaded, and a version keeps the picture
  it had. The stamp lets a host check a kept drawing still matches the text (compare `tag` and `fingerprint`) and
  redraw it when not.

```js
import { renderStatic } from '/admin/draft-inator/editor/js-figures.js';
const drawings = await renderStatic(body, { wave });
for (const d of drawings) if (d.status === 'ok') await store.put(`${slug}/${d.label || 'figure-' + d.start}.svg`, d.svg);
```

### Saved drawings

An app that keeps each figure's drawing can have that one shown, rather than a live one (#154):

```js
figures: {
  renderers: { wave },
  savedSVG: ({ name, label, tag, params }) => store.get(label),   // null, an SVG, or { svg, valid, why }; at once, not a promise
  keepSVG: async ({ name, label, tag, svg, params, fingerprint }) => store.put(label, svg)   // a new one the writer chose
}
```

- **Nothing kept** (`null`): the figure is drawn live, as without the option.
- **Sound:** the saved SVG is what the preview, Print, and export show. The stamp in it is compared with the settings in
  the text and the renderer's `fingerprint`. Where they differ, the editor says what, beside the figure: "Saved figure,
  drawn with other settings. Amplitude was 0.4, now 0.6." Readers and paper don't get that line.
- **Broken:** `valid: false` (the app's own check failed; `why` in a few words), something that isn't an SVG, another
  renderer's drawing, or an error. The editor says the saved figure isn't available. It never draws a live one in its
  place unasked, and it counts in "to fix".
- **Compare…** (or **Draw it again…**) opens the Figure dialog, with both drawings and what differs. Choosing **A new
  drawing** and saving gives it to `keepSVG`. Without `keepSVG`, it shows until the page is closed. If the app refuses, the
  writer is told, and the app's saved figure is as it was.
- `figureSVG` and `figureSVGs` give the saved SVG unchanged (`saved: 'saved'` or `'older'`), and `failed` for a broken one,
  so an app that stores what they return never stores a live drawing over a saved one.
- A figure is asked for by its label. To the app, a figure with a new label is a new figure.

Try it in the demo: `?host=saved`.

### For hosts: the pure module

`src/editor/js-figures.js` has no window and no document, so a host's server reads and writes figures exactly as the
editor does: `parseFigure(tag)` and `serializeFigure(fig)` (byte for byte), `setOption(fig, key, raw)` and
`removeOption` (one option changes, nothing else), `patchFigure`, `findJsFigures(text)`, `readParams(fig, renderer)`
(typed values, the values as written, errors, warnings, unknown and missing settings), `coerceParam`, `formatParam`,
`checkRenderer`, `resolveRenderers`, `createFigureRegistry`, `renderFigure` (async, cancelable, timed), `renderStatic`,
`stampSVG`, `readStamp`, and `newFigureTag`. Numbering (`numberDocument`, `numbering.js`) counts live figures and
images in one sequence.
## Boxes

`{box …}` … `{box end}`: a border around some Markdown, as a highlight (the grammar, options, and HTML are in
[the data contract](data-contract.md#boxes-060)). Why it is built the way it is:

- **A block in the shared tag language** (PR #132): tag word first, options after `|`, `{box end}` to close, block
  lines only at the top level and never in code, unknown options kept byte for byte. The head is a preset's name
  (`{box read-aloud}`), as `{break page}`'s head is its kind, so a page full of read-aloud boxes stays short.
- **Presets** are named bundles of the options: four built in (sidebar, note, warning, read-aloud), and a site's own
  through `window.DRAFT_BOXES` or the `boxes` option (`{ presets: { spell: { title: 'Spell', fill: 'lilac' } } }`).
  Their values are checked like the options.
- **Nothing typed becomes CSS unchecked.** Words become classes; a custom value (pixels, a length, a CSS color from a
  short list of forms) is checked, travels as a `data-di-box-*` attribute, and becomes a `--di-box-*` property through
  the CSSOM (`applyBoxStyles`), which a strict Content Security Policy allows and a `style` attribute isn't. A host
  that draws pages itself calls `applyBoxStyles(element)` after putting the HTML in, or includes `BOX_CSS`. An HTML
  export carries `BOX_CSS` and the values (as properties on the exported elements).
- **Light, dark, and paper.** The palette is `--di-fill-*` and `--di-line-*` variables with values for each; a custom
  fill is mixed with the page in a dark scheme (so light text stays readable) and with white on paper.
- **Floats** answer "can boxes support text wrapping around them?": `float:left` or `right`, cleared at the notes,
  a break, and the end of the article; full width below 36rem, and in the editor's preview whenever the preview pane
  is narrower than 30rem. See [Stopping text wrapping](#stopping-text-wrapping) for headings and `{break wrap}`.
- **Top level only, as Markdown reads it** (the tag language's question 7). An opening line indented under a list
  item, or straight after a quote's or an item's text with no blank line between (a lazy continuation line, which
  Markdown puts in that paragraph), stays text with a note (`containerMarks` in `code.js` says where each line is).
  Before, such a line was drawn as a box and split the quote, and its sentence, around it (Randal's screenshot, 25
  Dec 2026). Refusing rather than supporting boxes in quotes and lists keeps one rule for every block line, matches
  what other Markdown renderers do with the line, and can be lifted later without changing any page. **Insert → Box**
  (the menu or the **Box** button) with the cursor or the selection in a quote or a list goes around the whole quote
  or list (`containerAround`; the dialog says so first, and the announcement after), so it never writes a box that
  would be refused or split one.
- **Accessibility.** Each box is an `<aside>` named by its title (`aria-labelledby`), or by its preset's name; the
  dialog's fields are labeled, a field's problem is tied to it (`aria-describedby`), an invalid value is marked `aria-invalid` and said in an
  alert, and the preview is a named group whose summary is announced politely.
- **Print.** `break-inside: avoid`, so a short box never splits; floats still float, at most half the column; fills
  print light (`print-color-adjust: exact` with the print palette).
- **Not numbered, no nesting**, for now: `{ref box:name}` reads as the title; a box inside a box is a problem.
- **The dialog** (Insert → Box…, a chip, or ⌘E in a box) writes only what changed (`writeBoxOpen`), so a hand-written
  line keeps its spelling, order, and options this editor doesn't know. Remove the box takes out its two lines and
  leaves its text. It is a `<dialog>` with an `<h2>`, like the others, so the movable-dialog hook picks it up.
  **Its layout follows the Figure dialog's** (Randal's review, 26 Dec 2026): two panels, the form on the left and the
  Preview above What it writes on the right, stacked when the dialog is narrow (a container query: the preview, the
  form, then What it writes), with only the body scrolling so the heading and buttons stay in view. Preset, Title,
  and Label are always in view at the top; Border & fill (border, style, color, fill) and Layout (width, float,
  align, padding) are the editor's shared disclosures (`disclosure.js`), closed by default and remembered for the
  session, each with a one-line summary of the resolved box (`boxBorderSummary`, `boxLayoutSummary`: "thin solid
  sky, fill sky"; "Floats right, 40% wide, normal padding"). A disclosure holding a field with a problem opens on
  Save, and the problem is said beside the buttons. Labels name their fields and don't narrate: hints are hover
  titles or placeholders, and a preset's value is the muted "Default: the preset's …" in the field. **Padding**
  offers `padding:`'s existing words under friendlier names (`none`, `small`, `medium`, `large` as None, Tight,
  Normal, and Roomy) and a custom length; nothing new is written.
- **Spacing.** A box's padding is in `em` (default `1em 1.25em`, the same as `padding:medium`; `small` `.55em .8em`,
  `large` `1.5em 1.85em`), so the room inside follows the text's size. A floated box keeps 1.25rem from the text
  beside and below it, the same as a box that doesn't float keeps above and below (before: 1.5rem beside, 1rem
  below). The dialog's preview no longer narrows those margins, and draws the title as the page does.
- **The toolbar's Box button** sits in the insert row's layout group, labeled "Box" like Equation and Figure, after
  Horizontal rule and Page break (the Insert menu's layout group in the same order: Horizontal rule, Break ▸, Box…). A host
  turns it off, with Insert → Box…, through `insert: { box: false }`; a box already in the text still opens with Edit.
- Try it: `demo/editor/?sample=boxes`; `test/browser/box.check.cjs` checks it in Chromium.

## Comments

Notes on a stretch of text for the next person, with replies and a resolved state, never published (the grammar and
the store are in [the data contract](data-contract.md#comments-060)). Why it is built the way it is:

- **In the text, not the host** (Randal, 25 Dec 2026): comments travel with the file, its versions, and its merges,
  and a host needs nothing new. Anchors in the prose, `{comment id:k3x9}` … `{comment end | id:k3x9}` (or
  `{comment point | id:…}`); the threads as JSON in one `{comment threads}` … `{comment end}` block at the end, like a
  references list. Not in the anchor tag (too heavy to read in the Markdown).
- **Id-paired anchors.** An opener and its end match by id, never by nesting, so comments may cross, cover the same
  words, and run across paragraphs, boxes, and audience blocks. (`{box}` and `{access}` are blocks that nest; these
  are inline markers that don't.) Every broken pairing is reported, and nothing is dropped.
- **The store is not edited by hand here.** The editor lifts it off the end of the text when it loads (`splitStore`),
  so neither the text box nor Tidy view holds it, and puts it back byte for byte wherever the whole text is read
  (`editor.text`, Save, versions, merges, Markdown export). The comment dialogs are the only way to change it; a
  store moved elsewhere in the text by hand stays where it is and still works. A store that isn't valid JSON is
  reported and left alone.
- **Dialogs, not panels** (Randal: "dialogs, not panels; show less; every dialog movable"): Insert → Comment…
  (⌘⌥M, or the Comment button beside Footnote, Citation, and Cross-ref) for the first message; the thread dialog
  (from a highlight in the preview, a chip in Tidy view, or the list) with the messages, Reply, Resolve or Reopen,
  Show in the text, and Delete thread; and Tools → Comments… (also the status line's "3 comments") with a filter,
  Urgent only and Show resolved (toggle buttons, `aria-pressed`), and Copy report. No help text in the dialogs
  (Randal: it read as covering ourselves). Each dialog moves by its heading, as every dialog does (`watchDialogs`):
  drag it, or focus the heading and use the arrow keys (Shift for bigger steps). Resolve closes the thread (Randal,
  26 Dec 2026); Reopen keeps it open, to reply.
- **Going through many** (Randal, 26 Dec 2026, after a Google Docs import with dozens): Tools → Comments… → **Go
  through N open** (or Show in the text, from a thread) opens the comments bar above the text, not a dialog: "Comment 3
  of 12 open · on “…”", the first message, and **Previous**, **Next**, **Reply…** (the thread), **Resolve** (and on to
  the next, with the count left), and **Done** (Escape). Each comment's words are selected in the text as it comes up.
  The list's filter (Urgent only, a search) limits which ones it goes through.
- **Who wrote it** comes from the `actor` option (as for versions): a message keeps its `name` as `by` and its `id`
  as `actor.id`. Without an actor, the dialog asks for a name once and remembers it in this browser
  (`draft.inator:commenter`), then says "As Ada · Change" instead of asking again; Resolve in the comments bar uses
  it without a dialog. Nothing is guessed. Comments brought in from a file can be attributed to the app's people by the
  `import` option's `commenters` ([Importing from Google Docs](import-google-docs.md#comments)).
- **People's pictures** (`people`, `people.js`): beside each name in a thread and in the list, a small round avatar:
  the host's picture (an `<img>`, so the host's `img-src` must allow it), or initials on a color worked out from the
  name. A model (`kind: 'model'`) is square-cornered with a small mark. Nothing about people is written into the page.
  See [the data contract](data-contract.md#people-added-25-dec-2026) and [embedding](integration.md#comments-and-peoples-pictures).
- **Messages show a little Markdown**: emphasis, strong, inline code, http(s) links (`rel="noopener noreferrer"`,
  in a new tab), line breaks, and paragraphs. `parseMessage` reads only those; `messageNodes` builds them as DOM nodes,
  never through `innerHTML`, so `<script>`, `javascript:` links, and other markup show as the words they are.
- **Urgent** (`tags: ["urgent"]` in the thread's JSON): a small flag toggle, Mark urgent, in the new-comment and thread
  dialogs, unpressed by default. An urgent thread shows a small flag in the list, before its highlighted words, and on
  its Tidy chip; the list can show urgent threads only. Other tags in `tags` are kept as written.
- **Grammarly** in comment boxes follows View → Grammarly, as the text does (off unless it's on: `data-gramm`,
  `data-gramm_editor`, and `data-enable-grammarly` set to `false`). The browser's own spelling check stays on. A gray
  box with a number in a comment box's corner is Grammarly's, not draft's: draft has no character counter.
- **Highlighted in the editor only.** `renderArticle` strips comments by default; the editor asks for
  `comments: 'mark'`, which leaves empty marker spans, and `drawCommentMarks` wraps the words between them in
  `<mark>`s, nested where comments overlap (each adds a tint and a thicker underline). Resolved threads aren't
  highlighted unless Show resolved is on. In Tidy view the anchors are chips and the words are tinted (the `marks`
  option of `tidySource`). The text box alone can't highlight; the preview still does.
- **What's in view** (Randal, 26 Dec 2026). **View → Show resolved comments**, off by default: a resolved thread's
  words aren't highlighted in the preview or Tidy view, and its Tidy chips are very muted (`comment-hidden`: still
  whole chips, so a tag can't be half deleted); the Comments list's Show resolved is the same setting. **View → Show
  comments in preview**, on by default: off, the preview has no highlights at all (`unmarkComments`), for reading
  clean text. Both are kept for the session (`sessionStorage`, `draft.inator:comments-view`).
  Why the second is the preview's only, not the text's too: in Tidy view the chips are how a writer sees where a
  comment's tags are, so they don't cut or move words without knowing; with them gone, the tags would still be there,
  unseen. The preview is where one reads, so that's where clean text is wanted. Show resolved comments covers both,
  because a resolved thread no longer needs attention anywhere.
- **The context menu** (context-menu.js, through `contextItems`): **Comment…** on a selection, and **Open comment
  thread** when the selection or cursor is inside a highlighted stretch (the innermost, where comments overlap).
- **Never published.** Print shows the words plainly (the marks have no color in print). An HTML export takes the
  marks out and is checked (`assertNoComments`); a Markdown export is the file, comments and all. The word count
  leaves comments out.
- **Merging** (`merge3`): the store is merged as data, thread by thread and message by message, so replies two people
  added at once are both kept, in time order. Anchors are atoms in the prose merge, so a comment in a paragraph
  someone else changed keeps its place.
- **Comment-only mode** (`mode: 'comment'`): the text is read only (typing, pasting, block forms, Proofread, and
  imports change nothing), the formatting and insert buttons go, and Insert holds Comment… alone. Commenting,
  replying, resolving, and deleting threads work. The host's own changes (`editor.text`, `insert()`, merges) still go
  through. For a reviewer such as an editor doing a light pass.
- **Undo** in the text undoes anchors, not messages: a thread whose anchors are undone shows in the list as having
  lost its words, to delete or keep.
- Try it: `demo/editor/?sample=comments` (and `&mode=comment`); `test/browser/comments.check.cjs` checks it in
  Chromium.

## Stopping text wrapping

Randal (25 Dec 2026): a heading and a block quote below a floated figure wrapped beside it, and "I was actually
thinking about a curly plugin that says stop wrapping … stopping by header value is interesting too". Two ways,
drawn the same in the preview, `renderArticle`, print, and the HTML export (the data contract's
[Breaks](data-contract.md#breaks-050)):

- **`{break wrap}`**, a line of its own in the break family: Insert → Break → Stop wrapping, the Break dialog, and a
  chip in Tidy view. It renders as an invisible, empty block with `clear: both`, on screen and in print: no words, no marker (unlike the
  other breaks' labeled lines), and `aria-hidden`, so a screen reader doesn't hear it. Why `wrap`, not
  `float` or `clear`: the break family names what breaks (`{break page}`, a new page), and here it is the wrapping;
  "wrap" is the writer's word already (the figure's `wrap:yes`, the Box dialog's "text wraps on its right");
  `clear` is CSS's jargon; `{break float}` reads as if a float starts there; and Word calls the same thing a "text
  wrapping break", so a later Word export has a direct match (`<w:br w:clear="all"/>`).
- **A heading**, written with `#`s at the top level, of the document setting `layout.clear_at`'s level or above (2:
  `#` and `##`; 0 for never). `renderArticle` puts `<div class="di-clear" aria-hidden="true">` before it, only when a
  floated figure or box came before it since the last stop, so a page without floats is unchanged. Headings inside a
  box don't count. This replaced the box stylesheet's sibling rule (floated box `~ h1, h2, h3`), which didn't cover
  figures, couldn't be configured, and also cleared at `###`, which a heading no longer does by default.
- Not done: setext headings (underlined) don't count; `{break …}` lines in a quote or list are still read as before
  (only boxes are refused there for now).
- Try it: `demo/editor/?sample=boxes`; `test/browser/clear-wrap.check.cjs` checks it in Chromium, on screen and
  with print media.

## The command palette

View → **Command palette…**, or ⌘/ (Ctrl+/ elsewhere) from anywhere in the editor, opens a small movable dialog near the
top (`palette-dialog.js`): a search field and, under it, every command the menus hold, filtered as you type. Each line
shows the command's icon (the menu item's own), its name, its menu path ("Insert ▸ Break"), and its key; Up and Down
(Page Up, Page Down, Ctrl+Home, Ctrl+End) move, Enter runs it, Escape closes. It is the WAI-ARIA combobox pattern: focus
stays in the field, which owns the list (`aria-controls`) and names the line chosen (`aria-activedescendant`).

- **What it lists is what the menus hold.** The editor reads its menus as drawn (`paletteEntries`, palette.js), so
  every command is there, menu-only ones (Heading 1, Code block, Header or footer ▸ places) and Tools items (a host's
  own included), and what a host turned off (`insert`, `layouts`, `file`, `edit`, `tools`, a block not loaded) was never
  drawn and so is never listed. Format and Insert commands run through the registry (`commands.js`); the rest run as
  their menu items do. Nothing new to keep in step: a command added to a menu is in the palette.
- **Matching** is plain scoring, no model (`fuzzyScore`, `matchCommand`): the whole name scores 100, its start 90, a
  word's start 80, inside a word 60, the words' initials 55 ("cv", Compare versions), three or more letters in order up
  to 50. Synonyms count a little less (×0.9), the menu path less again (×0.5); every word of a longer query must match
  something. The other words are `SYNONYMS` in commands.js, by command id: "hr", "line", and "divider" for Horizontal
  rule, "word" for Count…, and so on; add to it there.
- **Recently used first.** The last eight commands run from the palette are kept in this browser
  (`localStorage`, `draft-inator:palette-recent`; memory where storage is off). With nothing typed they lead the list,
  marked "recent"; with a query they get a lift, never enough to beat a much better match.
- **Disabled commands** are listed, dimmed, with the reason (Edit the block at the cursor away from a block; Revert with
  nothing to go back to; Import citations… where the site turned it off). Enter on one says the reason instead.
- **The key.** ⌘/ (Ctrl+/). ⇧⌘P, the code editors' key, was the first idea, but Firefox (and Edge) open a private
  window on it before a page hears it. ⌘/ is free in Chrome, Firefox, and Edge, and Safari lets a page take it (its
  Show Status Bar); it is heard on the window before the text pane, since CodeMirror's own ⌘/ comments a line out,
  which Markdown has no use for. Not while one of the editor's modal dialogs is open, nor from another field on the
  page, nor in comment-only mode (where the palette is left out).

## Explain this chip

Resting the pointer on a chip in Tidy view, or putting the cursor just before one (where Enter opens it), shows a
tooltip above it after a short delay (`TIP_DELAY`, 450 ms) with one plain sentence saying what it does. Every kind has
one: citation, figure, cross-reference, box (start and end), aligned text (start and end), break, comment (start and
end), footnote (reference and note), header and footer lines, equation, link, table card, the typographic chips (spaces,
line breaks, and hyphens), and access passage (an `{access …}` inline passage, and a block's case, `otherwise`, and
end lines). Examples:

- “Cites Bell 1992, page 94, shown as “Bell 1992, 94”.”
- “Starts a new section on the same page, in two columns.”
- “Stops text wrapping beside the floated figure or box above.”
- “Comment by Mara Ellison, two replies, urgent.”
- “Figure 2 (live: Wave), amplitude .60, frequency 2.”
- “https://example.org/lovelace-lab/masks is where “the lab site” goes.”

The sentences are built from the parsed tag by pure functions, one per kind, in `src/editor/explain.js`
(`test/explain.test.js` has one test per kind, on synthetic tags). The rule is **no narration**: one sentence, what the
tag does, factual; no "Click to…" (the chip's name already says how to open it) and nothing guessed (a value it
doesn't know is named as written). A chip carries its sentence as `explain`; Tidy view sets it as the chip's
`aria-description`, and while the tooltip shows, the chip is `aria-describedby` it (`role="tooltip"`), so a screen
reader hears the same words. The pointer may move onto the tooltip to read it; Escape, a click, or scrolling hides it.
A chip with a sentence no longer has the browser's own `title` tooltip, so there is never two.

## Typographic chips: spaces and line breaks

Randal (26 Dec 2026): make visible what Markdown's space rules hide or throw away, and write it back exactly as it
came in ([the data contract](data-contract.md#spaces-and-line-breaks-061)). Then, after trying it: "we mean two
separate things: spaces and line breaks", and on line breaks "a configuration is the amount of space". Pure finders in
`src/editor/spaces.js` give Tidy view's chips (`typographicChips`):

- **Space** (across the line): `{space …}` (`{space}`, `{space 3}`, `{space 2em}`, and `nobreak` to keep the words
  either side together), the no-break space (U+00A0), and the thin spaces (U+2009, and U+202F kept together), as
  characters, a run of the same character as one chip.
- **Line break** (down the page): Markdown's backslash at the end of a line, two or more spaces there, or
  `{break line …}`, whose one word is the space after it (`{break line 2}` double, `{break line 12pt}`).
- **Hyphens**, soft (U+00AD) and non-breaking (U+2011): neither, but chips too.

Each has its sentence (`explainTypographic`). A line break written as a backslash or spaces is a fixed chip (moving it
would make it something else); the rest move like any chip, and Remove turns a no-break, thin, or `{space}` space into
an ordinary one.

- **Changing a chip in place.** Clicking one, or Enter just before it, opens its dialog (`space-dialog.js`), laid out
  as the Break dialog is (radios with hints, What it writes, Delete, Cancel, Save): the **Space** dialog (an amount in
  spaces, em, or thin spaces, and Keep words together; `writeSpace`), the **Line break** dialog (Single, 1.5, and
  Double as one-click choices, or Custom with a number and a unit, lines, points, or em; `writeLineBreak`), or the
  **Hyphen** dialog (soft or non-breaking). Each writes only what changed: options after `|` stay, a run of characters
  keeps its length, and Single leaves a backslash or trailing spaces exactly as typed. Save is unavailable until
  something would change.
- **Insert ▸ Space…** and **Insert ▸ Line break…** (commands `space` and `line-break`, in the Insert menu, the
  context menu's Insert ▸, and the palette) open the same dialogs for a new one, the usual choice ready, so Enter puts
  it in: `{space}`, or Markdown's backslash and a new line. Opening the dialog, rather than putting in the default at
  once, costs one Enter and makes the other choices (double, keep together) one click away. Space and Line break are
  buttons on the insert row by default, side by side (Randal, 27 Dec 2026: he looked for Line break there too). **Insert ▸ Special character ▸** holds the
  hyphens (menus, context menu, and palette only). A host turns them off with `insert: { space: false }`,
  `{ lineBreak: false }`, and `{ special: false }`; chips already in the text still show and open.
- **The plain text, as written** (Tidy off): the same stretches are marks (`typographicMarks`, class
  `di-typo-mark di-typo-mark-<kind>`), tinted, the soft hyphen with a ¬ before it. The plain `<textarea>` (no
  CodeMirror) can't draw marks, so there they stay invisible.
- **Rendering.** `renderArticle` draws `{space}` as `<span class="di-space" data-di-space="…">` holding its characters,
  and `{break line …}` as `<br class="di-break-line">` and, for space after it, an empty
  `<span class="di-break-gap di-gap-l4" aria-hidden="true">` (`display: block`, a gap class from `LINE_BREAK_CSS`, in
  editor.css, and added to print, Pages layout, and the HTML export); alone between paragraphs, the gap as a block.
  No `style` attributes, so a strict Content Security Policy is no obstacle. Amounts it doesn't know are drawn as one
  space or a single line break and listed with the other problems.
- **Why characters for `{space}`:** they need no CSS and survive any Markdown renderer (`spacesToText`), and their
  widths are defined by Unicode as fractions of the em. N spaces are N no-break spaces and a zero-width space, so a
  line may wrap after them; `nobreak` leaves the zero-width space out (or, for em, holds the spaces with word joiners).
  Points aren't offered for a space: characters can't make an arbitrary width without CSS.
- Not done: `{tab}` (it needs rulers and tab stops; on the roadmap).
- Try it: `demo/editor/?sample=spaces`; `test/spaces.test.js`, and `test/browser/spaces.check.cjs` (Playwright).

## Tidy view

Markers are hard to read past: `{cite turner-1969-ritual | cue:"Turner 1969" | prefix:"see" | tags:ritual-theory}`
in the middle of a sentence. **Tidy view** shows the same text with each one as a small chip: a citation in
cite.inator's own words, *(see Turner 1969)*; math drawn; a reference as *Eq. 3*. Tables and figures, which take
lines of their own, are cards instead: a table's number and title, its first rows drawn small, and its caption; a
figure's thumbnail, its number (when it has a label), and its caption. The text
itself never changes, so saving, the round-trip rule, and Sveltia are untouched: a chip is only how a stretch of text
is shown.

- **Editing:** click a chip or card, or press Enter with the cursor just before it (or Ctrl+E), and its form opens.
  The arrow keys step over a chip in one go (Up and Down stop just before a card, then step over it); Backspace
  removes it whole, and Undo brings it back. A screen reader hears a card as one picture, with its whole description.
- **Moving a chip** (Randal, 24 Dec 2026: "dragging chips in the editor. Right now I have to select and cut and
  paste"). Drag a chip or card with the mouse or a pen (it starts after 5 pixels, so a click still opens the form), or
  press and hold it for a moment on a touch screen (a quick swipe still scrolls, a tap still opens). It fades, and a
  marker shows where it will land: a caret between words for a chip in a sentence, a bar between lines for one on lines
  of its own. Escape cancels. Letting go moves the marker's whole text byte for byte, options and all, as one Undo
  step; the only other change is a single space added or taken away so it doesn't glue to a word or leave two spaces
  behind (a block on lines of its own takes its blank line with it). A citation never lands inside a word (it goes to
  the nearer end), inside another chip, on a box, break, figure, or table line, or in code.
  - **On lines of their own:** a break, figure, or table moves between paragraphs; a box's start or end moves between
    any two lines (so the box takes in more or less text), but a start never goes below its end, or an end above its
    start: that is refused with a short note. Holding Alt (Option) while dropping a box's start moves the **whole
    box**, start, text, and end. Plain dragging moves the line alone, because changing what a box encloses is the
    commoner edit and the end line moves the same way.
  - **Keyboard:** with the cursor just before a chip (or just after it), Alt+Shift+Left and Right move a chip in a
    sentence to the next edge of a word (before a full stop counts), never past the end of its paragraph; Alt+Shift+Up
    and Down move a box's line one line, and a break, figure, or table past the next paragraph. The cursor stays in
    front of the chip, so the keys repeat, and a screen reader hears where it went ("Moved Citation (Bell 1992) after
    “Nobody”"). CodeMirror's own Alt+Shift+Up and Down (copy the line) still work anywhere else.
  - The moving is pure (`src/editor/chip-move.js`, tested in `test/chip-move.test.js`); the pointer handling is in
    `tidy.js`, with pointer events (no inline handlers, nothing a strict policy refuses). The plain text box (Tidy off)
    keeps the browser's own drag of selected text. `test/browser/drag-chips.check.cjs` checks it in Chromium.
- **Links as chips.** `[the lab site](https://example.org/lovelace-lab/masks)` reads as its
  words, underlined, then a small ↗. The words are ordinary text: typing, spelling, Grammarly, Proofread, and Find work
  in them, and a citation among them keeps its own chip. `[` is a small corner where the underline starts, so the cursor
  shows whether it is before the link or in its words. Resting on the ↗ shows the whole address and the title.
  - **Changing one:** click the ↗, press Enter just before it, or press ⌘K or ⌘E anywhere in the link. The Link dialog
    changes the address and the title, or removes the link and keeps its words. Only what changed is written.
  - **Never half a link:** Backspace after the ↗ takes the link away and keeps the words, and so does deleting, cutting,
    or typing over a selection that ends inside one; it is one Undo step. At the start of the words Backspace deletes
    what is before the link, not the link.
  - **While an address is being typed** (after ⌘K, or by hand inside `(…)`), the link stays as written until the cursor
    leaves the address: a chip there would take the cursor in with it.
  - **Left as written:** reference links (`[words][label]`) and their definitions, bare addresses, `<https://…>`, images,
    a link with no address yet, and a link in code, math, an HTML tag, or a `{…}` marker's options. A table is a card, so
    its links are in it. Links aren't dragged as chips: select, cut, and paste one, and its Markdown goes along.
  - `src/editor/links.js` finds them and `link-dialog.js` is the dialog. Try it: `demo/editor/?sample=links`;
    `test/links.test.js`, and `test/browser/links.check.cjs` (Chromium and WebKit).
- **The markers as written:** View, then **Tidy: markers as chips**, turns it off and on. The choice is
  remembered in that browser.
- **Turning it on:** give the editor CodeMirror, vendored with draft.inator:

  ```js
  import * as codemirror from '/admin/draft-inator/vendor/codemirror/codemirror.mjs';
  mountEditor(root, { …, tidy: { codemirror } });
  ```

  Without it, the text pane is the plain text box, and everything else works the same.
- **Grammarly** (View, then **Grammarly**, shown only when the extension is installed; off by default, remembered in that browser, and shown in
  the status line while on): the text pane asks Grammarly and
  extensions like it to stay out (`data-gramm="false"` and its newer spellings), since they read markers and LaTeX as
  mistakes. Ordinary fields, such as a caption, keep it. Turning the switch on lets it check the text.
- **Security policy:** the pane lives in a shadow root, where CodeMirror adds its styles as a constructed stylesheet,
  which `style-src 'self'` allows. Its look is `src/editor/tidy.css`, colored by the page's `--di-*` variables.
- Try it: `demo/editor/` (and `?tidy=off` for the plain text box).

## Proofread view

Grammarly is off in the text pane because it reads markers and math as mistakes, and its fixes can break them.
**Proofread** (View, then **Proofread: just the prose**) gives it the prose alone: each paragraph, heading, list item,
quote, and footnote in a box of its own (`contenteditable`, with Grammarly and spelling checks allowed). Code, tables,
figure lines, displayed equations on lines of their own, HTML blocks, rules, and front matter aren't shown.

- **Kept pieces.** Inside a box, every piece of structure is kept out of reach: citations, figures, and references as
  the words Tidy view gives their chips (*(Bell 1992, 94)*, *Eq. 2*), inline math as *(math)* (or itself when it's
  a short name such as *n*), inline code as its text, bare addresses as themselves. These are non-editable words
  Grammarly can read around. Marks with nothing to read (a link's `[` and `](address)`, emphasis `**` and `*`, a
  footnote's `[^1]`, HTML tags) are empty, non-editable spans, so Grammarly sees just the words. A line break inside a
  paragraph shows as a space.
- **Writing back.** `src/editor/proofread.js` keeps a map from every character shown to the source. Done (or Escape)
  compares each box with what it showed, word by word, and turns each change into an edit of only the source
  characters it covers. All the edits go in through the editor's `replace()` as one replacement, so Undo takes the
  whole session back in one step (simpler to explain than one step per paragraph, and the text pane isn't visible
  while proofreading to show which paragraph a step undid). Nothing changed writes nothing.
- **Nothing guessed.** If a kept piece is deleted, copied, moved, or changed, that box is marked at once and is not
  written back; **Restore this paragraph** puts it back as it was. Done asks once more before leaving with marked
  boxes, then writes the rest. **Discard changes** leaves without writing.
- **Access passages** (#195): with the app's access conditions, Proofread shows the copy the preview control shows. An
  inline passage's wording for that copy is prose in its sentence, its markers and other wordings non-editable
  marks kept exactly; what is typed there is written quoted (`"`, `\`, and braces escaped). A block's parts that
  copy doesn't read aren't shown, so a reviewer copy has no author branch. Choose another copy in the bar to proofread
  its wording. Without access conditions, a passage is one kept piece, as before.
- Nothing is sent anywhere: Grammarly is the writer's own extension, reading the page. The view writes nothing new
  into a page (no data-contract change).
- Try it: `demo/editor/` (and `?tidy=off`, `?sample=equations`, `?sample=access`, `?sample=anonymity`, `?sample=private`).

## Importing a Word file

From Google Docs (its Word export, a paste, or a host's own source), what converts, the import review, comments, and
how a host adds File → Google Docs… with its own sign-in: [Importing from Google Docs](import-google-docs.md).

**File → Import a file…** (called Open a file until 24 Dec 2026) brings in a Word file (`.docx`, as Word, Google Docs, and LibreOffice save it), or a
Markdown or text file, as one undoable step. If the article already has text, it asks first: replace the article, or
put the file in at the cursor. A message shows while it reads. From Word it keeps
paragraphs, headings, italics and bold, lists, and links' text, and turns **Word's equations into LaTeX** (`$…$`
inline, `$$…$$` displayed; Google Docs exports its equations the same way). An equation set on a line of its own
inside an ordinary paragraph, as Google Docs does it (tabs to center it, part of it typed as text, "(Eq 3)" at the end),
becomes one displayed equation, and its number a label (`{#eq:3}`). An equation typed as plain text with a number is
named, since it can't become math on its own. What it can't carry (a table inside a table, kept as text in its cell; pictures set inside a
line of text or a table, text boxes, charts, and any math it doesn't recognize) is named in the result line, never
dropped silently.

**Figures and their captions.** A picture on a paragraph of its own, or floating beside text (anchored), becomes a
figure (`{figure …}`), its alt text from the picture's description in Word; the picture is kept in this browser like an
upload, named after the file (`/uploads/paper-image1.png`). A caption is attached only when Word marks it as one: a
paragraph in Word's Caption style, or with a SEQ field (Insert Caption writes both), just above or just below the
picture (empty paragraphs between don't matter). When a caption sits between two pictures, the caption next to it
settles it (figure, caption, figure, caption), or, with two captions or more, the document's habit (every caption below
its picture, or every one above) and Word's own numbers. The figure gets a label (`label:fig:2`) only when something in
the document refers to that caption (a Word cross-reference: a REF field to the caption's bookmark), and only when the
editor would number it the same; those cross-references then become `{ref fig:2}`, and the caption loses its
"Figure 2." (the editor draws it). Without a label the caption keeps its "Figure 2." as written. Table captions marked
the same way, above or below a table, become the table's title (`{table title:"…"}`, labeled `tab:` when referred
to), when Word's number matches the table's place.

A caption that's only probable is never attached: a plain paragraph starting "Figure 3" near a picture (a paper that
sets its figures by hand), or a Word caption between two pictures that nothing settles. It stays as text, and the
result line names it under **To check**, with figures that have no alt text, so a person decides. The result also
gives these as data: `docxToMarkdown` returns `review` (the To check lines), `probable` (`{ kind, number, near, why }`
for each, with `paths`, the pictures it is near, or `table`, the table's Markdown), and `media` (each picture's path,
name, type, and bytes).

**Check the captions.** When there are probable captions, a dialog opens after the import, and **Review N captions**
in the result bar opens it again for as long as any are left in the text. Each item shows the picture (or the top of
the table) beside the paragraphs proposed as its caption, each with a tick box, ticked as the layout suggests: for a
paper set by hand (a bold "Figure 2" line, an italic title, the picture, then a legend), the number line and the
title, and the legend when it is set in italics like a caption or is all that stands before the next figure's
number line (or the end). A paragraph merely after a picture is offered but not ticked. A picture with no alt text
gets a box for it. **Attach** moves the ticked paragraphs out of the text and into the figure's `caption:` (joined
with a full stop where one is missing; emphasis that covers a whole paragraph comes off, since a caption is styled as
one), every other option in the tag kept as written, as one undoable step; **Leave as text** leaves it, and it isn't
offered again; **Attach all as shown** attaches the rest, also as one step. **Undo**, in the dialog or the result bar,
takes back the last attaching, and the item comes back. Nothing is attached without a click.

"Figure 2" stays in the caption as written unless the editor numbers the figure itself, which it does only for a
figure with a label: a figure that already has one loses its "Figure 2." (or "Fig. 2:"), and **Number it** gives a
figure a label (`fig:2`, or the next free one) so it loses it too. The dialog says which, and why, for each, and warns
when the editor's number would differ from the file's (it counts only labeled figures). A table's "Table 3" line and
title become its `title:` (titled tables are always numbered, so "Table 3." comes off) and a legend under it its
`caption:`, the table's other options kept. A caption between two pictures that its number doesn't settle is offered
with a choice of whose it is. Text with a brace that doesn't close is shown but can't be attached there (it would
break the tag). The pure part is `src/editor/caption-review.js` (`proposeCaptions`, `captionFor`, `attachCaption`).

Citations typed in the file then show in the banner, ready for Import citations. Unzipping uses the browser's own `DecompressionStream`;
nothing is sent anywhere. Take it out of File with `file: { importFile: false }` (`openFiles: false` still works).

## Formatted citations in the preview

The preview keeps to what's being written: click or move anywhere and the same passage is brought into view in the
preview (centered, and briefly marked), matched by its words, or for equations and figures by their order; scroll the
text and the preview shows the passage at its top; scroll the preview and the text follows. Where each paragraph sits
in the text is measured in a hidden copy laid out the same way, so long wrapped lines don't throw it off. It stays in step in a long article, where tall equations,
figures, and endnotes would put a simple proportional scroll out of step.

Load cite.inator's citation panel (`vendor/citation-inator/citation-inspector.mjs` and `.css`) on the editor's page
and hovering a citation in the preview opens the same panel readers get on the site (`citations.inspectorAttributes`
changes its settings). Without it, each citation's reference shows as a plain tooltip. A long article's preview catches up just after typing pauses, dimmed while it does, so typing never waits
for it; a short one is drawn at once.

```js
import { compileHTML } from '/admin/draft-inator/citation-compiler.mjs';   // cite.inator 0.6.1
mountEditor(el, { ..., citations: { compileHTML, cache: siteCache, citationStyle: 'chicago-author-date' } });
```

The preview then shows citations and endnotes as the published page will (and adds endnotes if the text has no
`{cite endnote}`). Without `citations`, or if the compiler stops, the preview shows each work's note and says so.
Use the same style as the site's build. Works added by an import are added to this cache, so they format at once.

## Bodies written in HTML

The editor edits Markdown. `bodyKind(body)` (from `editor.js`) returns `'html'` when most of a body is inside HTML
elements; such a page shows its tags as text in the preview. Until the editor handles HTML bodies, a site can send
those pages to its CMS instead.

## Front matter

### With the Details panel (0.5)

Give the editor the page's collection and the whole file. The front matter is edited as a form above the text, drawn
from the collection's fields (`docs/data-contract.md`); the body is edited in the text box; `save` and `done` get the
whole file back, and `editor.text` reads and replaces the whole file.

```js
mountEditor(el, { collection: 'essays', text: fileText, save: async file => saveFile(file) });
```

Only the keys a writer changes are written, in the style they had; everything else stays byte for byte. Save checks
the details first (required fields, patterns, number ranges): a problem is shown beside its field, which gets focus,
and nothing is sent.

Kept drafts hold the whole file. A site turning the panel on should change its `storageKey`, so a draft kept as a
body alone isn't offered in place of a whole file.

### Without it

Without `collection` (body-only mode, above), the editor edits a page's body. Set the YAML front matter aside and put
it back exactly:

```js
import { splitFrontMatter, joinFrontMatter } from '/admin/draft-inator/editor/frontmatter.js';
const { frontMatter, body } = splitFrontMatter(fileText);
// … mountEditor(el, { text: body, save: async edited => save(joinFrontMatter({ frontMatter, body: edited })) })
```

`joinFrontMatter(splitFrontMatter(text))` is always `text`, byte for byte.

## Saving as a pull request, the way Sveltia does

For a site that uses Sveltia's editorial workflow, `src/editor/github.js` saves where Sveltia would, so its
Workflow view shows these drafts as its own. One branch per entry, `cms/<collection>/<slug>`, and one draft pull
request labeled `sveltia-cms/draft`; later saves add commits to it. It never merges.

```js
import { createWorkflowSaver, SaveConflict } from '/admin/draft-inator/editor/github.js';

const saver = createWorkflowSaver({ token, owner: 'org', repo: 'site', base: 'main', labelPrefix: 'sveltia-cms/' });
const entry = { collection: 'essays', slug: 'masks', path: 'content/essays/masks.md' };
let { text, sha } = await saver.load(entry);           // the open draft's text if there is one, else main's
// … edit …
const { pr, created } = await saver.save({ ...entry, text: edited, sha, message: 'CMS: edit essays "masks"' });
```

`load` reads from the entry's open draft when there is one, so two writers never fork an entry. `save` requires the
`sha` from `load` (or from the previous save; `null` for a new file) and throws `SaveConflict`, writing nothing, if
someone saved in between. The token is the signed-in
writer's; the site decides where it comes from (for a Sveltia site, the one Sveltia already holds).

## Matching the site

Set the editor's colors on its box; everything else follows:

```css
#edit-here.di-editor { --di-accent: #2f5d47; --di-accent-ink: #fff; --di-bg: #f3f5f1; --di-surface: #fff;
  --di-ink: #1f2a24; --di-muted: #5a6b61; --di-line: #cfd8d1; --di-radius: 14px; height: 78vh; }
```

The box follows the reader's light or dark setting; set `data-di-theme="light"` (or `"dark"`) on it to fix one.

## Rendering pages the same way

`renderArticle(markdown, { render, imageURL, document, citations, math })` returns `{ html, title, words, citations,
figures, equations, crossref, formatted, diagnostics }` (and `compileError` if the citation compiler stopped): the
article as the preview shows it, with figures placed as their tags say. A JavaScript site can render its pages with
it; give the article the `di-article` class to use the editor's figure layout, or copy those rules into your
stylesheet. With `citations: { compileHTML, cache, citationStyle }` citations and endnotes are formatted by
cite.inator's compiler; without it, each work's note and a list of works cited. Note that `math` here is the KaTeX
object itself (`{ math: katex }`), not `mountEditor`'s `{ katex }`.

## Using it

- **The menu bar** (just above the buttons) holds everything; the rows of buttons under it are shortcuts. It's a real
  menu bar: Left and Right move between menus, Down opens one, Escape closes it, and each item shows its shortcut.
  - **File:** New and Open… (where the host has them), Import a file, Import citations, Save (⌘S), Export (Markdown,
    HTML, PDF by Print), and Print, as the host allows (see The File menu).
  - **View:** Arrangement (a submenu: side by side, stacked, write only, or preview only); Tidy (markers as chips);
    Show toolbar (the buttons on or off, the menus staying); Customize toolbar… (which buttons each row shows, and the rows' order); Grammarly, when its extension is installed (the page shows it);
    plain, for nothing but the text (Escape leaves); Proofread, the prose alone for Grammarly (see above).
  - **Format:** headings 1 to 3 | bold, italic, strikethrough, superscript, subscript | link, code, and code block |
    bulleted list, numbered list, and quote.
  - **Insert:** Equation, Figure, Table | Footnote, Citation, Cross-reference, Comment | Access… (with the app's
    access conditions; menu only) | Horizontal rule, Break (a submenu:
    page, column, section, or stop wrapping), Box | and, with Tidy off, Edit the block at the cursor.
- **The buttons**, over the text (the preview's are in [its own bar](#the-previews-bar)): row one formats (heading | bold, italic, strikethrough, superscript, subscript | link, code | lists,
  quote); row two inserts (Equation, Figure, Table | Footnote, Citation, Cross-ref, Comment | Horizontal rule, Page break, Space, Line break, Box),
  with Edit when Tidy is off. Both are drawn from the menus' own layout, so they keep the menus' order and groups, and
  the menu items show the same icons (see Commands and the toolbar). On a narrow screen a row wraps at its dividers.
- **Citation** and **Figure** open the blocks' own forms. With the cursor in a citation, a figure, an equation, a
  reference, or on a break's line, **Edit** (Ctrl+E) opens it.
- **Break** (Insert menu only, a submenu) puts `{break page}`, `{break column}`, or `{break section}` on a line of
  its own at the cursor. The preview shows a labeled rule for each (dashed, dotted, double), and a section with
  columns shows its columns; printing, or saving as a PDF, breaks there and leaves the marker out. In Tidy view each
  is a chip ("Section break · new page · 2 columns"); clicking it, or Enter just before it, opens the Break dialog:
  the kind, a section's start (new page, continuous, odd, or even page) and columns (1 to 6), and with two or more, the gap beside them (a number alone is read in the writer's units) and a line; its first page and what it writes, folded away; and
  Save (once something changes), Delete (takes out the line), or Cancel. With Tidy off, Edit (Ctrl+E) on the line
  opens it. Options the dialog doesn't know are kept. `src/editor/breaks.js` finds, draws, and writes them, for a
  JavaScript site; the HTML, the columns wrapper, and the print rules are in the data contract ("Breaks").
- Ctrl+B, Ctrl+I, and Ctrl+K for bold, italic, and a link.
