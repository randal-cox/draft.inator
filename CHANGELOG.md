# Changelog

## Unreleased

- **Export to Word.** File → Export ▸ Word (.docx)… makes a Word file of the article, with real heading styles, lists,
  notes, captions, equations, headers, footers, and sections. Before it saves, it lists what won't be the same in Word,
  with a count of each. Comments and passages for other readers are never in it. It is on for hosts that leave
  `file.export` alone; a host that lists its formats adds `'docx'`. On a server, `articleToDocx(text, options)`
  (`docx-export.js`) makes the same file. Not yet tried in Word or Google Docs. Test: export an article, then bring the
  file back with Import a file…
- **A link in a Word file's footnote keeps its own address when imported.** It could get another link's address, because
  Word numbers the links in notes separately. Test: import a Word file with a link in its text and another in a note.
- **Draft.inator's addresses have changed,** because Randal's GitHub name has (2 Jan 2027). The website is now at
  https://evilgeniusofevil.github.io/draft.inator/, and the old one doesn't forward. Links to the repository on GitHub
  still work, and now name the new address. Nothing in a page or an app changes.

## 0.7.5 · 2027-01-02 · On paper

**Upgrading from 0.7.0:** nothing in your pages needs changing. If your app keeps imported citations (`importer.onRecords`),
it is now asked before the text changes, and the editor waits for its answer. If you draw pages with your own renderer,
there is new markup to know. The list is in
[Upgrading](https://github.com/randal-cox/draft.inator/blob/main/docs/integration.md#15-upgrading-from-06).

A release about the printed page. **Landscape, and paper of any size,** for an article or for one section. **Print across
sheets:** a page too big for your printer comes out on several sheets, each showing where to cut and where its edge goes.
**Columns** with a gap, and a line that has its own look. **`{heading}`**, a running head that follows the headings. For
apps: **saved drawings** and a **page setup panel**. And an import changes the article only once your site has kept the
new works.

- **The website and README have the new masthead** (Randal, 2 Jan 2027: "let's do the new masthead before we release").
  The README has the website's masthead, menus, and footer links, with the picture of the editor and four buttons under
  them. **Built with** is now **Pedigree**, at the same address, with a family tree that says what comes in your copy and
  what doesn't; Node.js and Jekyll are on it, and doc.inator, which uses draft.inator. The Docs menu has the README. Every
  notice in one file is linked from License. Report a problem is gone from the footer: GitHub is there. The site's settings are in `site/site.json`, which `node site/kit/setup.mjs` changes
  on a page. From masthead.inator 0.1.0. Test: `test/site.test.js`.
- **Print across sheets…: one large page on several sheets of everyday paper, to be joined** (Randal, 1 Jan 2027). It is in
  the File menu where a page is larger than Letter or A4, such as 11 × 13 inches. Choose the sheets and the overlap; a
  small drawing shows the pieces, and the dialog says how many sheets it takes. Each sheet is cut only where
  it lies over another, along a dashed line; its edge goes on the other's solid line, and registration marks meet. All of
  them are cut off or covered, so none is left, and the outside needs no cutting. Nothing is saved in the page. Tests:
  `tiles.test.js`, `print-sheets.check.cjs`.
- **A paper size or margin typed without its unit takes yours** (Randal, 2 Jan 2027): `11` is 11in in the US, and `28` is
  28cm elsewhere. The box says so as you type, and the unit is always written. Tests: `pages.test.js`, `pages.check.cjs`.
- **Saved drawings: an app can have its own kept drawing shown in place of a live one** (#154, for docs.inator). With
  `figures.savedSVG`, a sound saved figure stays the figure. The editor says what differs when the text's settings have
  changed, and says when a saved one isn't available instead of drawing it live unasked. **Compare…** shows both in the
  Figure dialog, and `figures.keepSVG` gets a new one the writer chooses. Renderers are told the figure's label and tag.
  Also fixed: with the `print.render` option, live figures were missing on paper. Additive. After a new drawing is saved, the
  preview stays at the figure, with focus there (Randal, 2 Jan 2027, in Safari). Tests: `saved-figures.test.js`,
  `saved-figures.check.cjs`.
- **Page setup for other apps** (asked for by docs.inator and test.inator). `createPageSetup` in `page-panel.js` is the Page
  tab of Document settings as a panel: paper, orientation, margins, and the six header and footer places. The app supplies
  the settings, the tokens, and the preview, and keeps Save and Print. Draft's own dialog is drawn by the same code and
  hasn't changed. See `docs/page-setup.md` and `demo/page-setup`. Tests: `page-panel.test.js`, `page-panel.check.cjs`.
- **Fixed: an import changed the article even when the site couldn't keep the new works** (Randal, 1 Jan 2027). Import
  citations and Save without importing now give the site the works first and wait for its answer. If it fails, the article
  stays as it was, and the writer is told why and can try again. A host's `onRecords` is now called before the text
  changes. Tests: `importer.test.js`, `import-staging.check.cjs`.
- **A figure's tag stays as you typed it** (Randal, 2 Jan 2027: "Keep it as typed"). Saving a figure used to tidy the
  spaces around `|` and put quotes around a web address, also in parts nobody had changed. Now only the option you
  change is rewritten. The test that should have caught this never ran; it does now (#188). Tests:
  `test/figure.test.js` and `test/js-figures.test.js`.
- **`{heading}`: a running head that follows the headings** (Randal, 1 Jan 2027). In a header or footer, it says the first
  heading that starts on the page, or else the one before it, so a long article with no section breaks can say where the
  reader is. It counts `##` headings and above (the document's section level). In Document settings, Page, it is the
  **Heading** button. Additive. Tests: `pages.test.js`, `pages.check.cjs`.
- **A section can lie its own way** (Randal, 1 Jan 2027). In the Break dialog, **Orientation** turns a section's pages:
  `orientation:landscape` for a wide table in a portrait paper, or `orientation:portrait` in a landscape one. Print shows
  it, paper follows (in Safari the landscape pages are turned to fill upright paper), and the next section break goes back.
  A section that begins on the same page keeps to that page's way, and the dialog says so under Orientation. A Word or Google Docs file with turned sections now
  keeps them. Additive. Tests: `breaks.test.js`, `pages.test.js`, `gdocs-round3.test.js`, `columns.check.cjs`.
- **The line between columns has its own look, and columns can fill in turn** (Randal, 1 Jan 2027: "we need control over the
  details of the column border"). In the Break dialog, a line between the columns can have a **Thickness**, a **Style**
  (solid, dashed, dotted, or double), and a **Color**; in the text, `divider_width:2pt`, `divider_style:dashed`,
  `divider_color:rose`. Web, Print, paper, and a downloaded page draw it. **Balance the columns**, on as before, can be
  turned off (`balance:no`): in Print, each column then fills the page before the next one starts. Additive: a break with
  none of these is read, written, and drawn as before. After Randal tried it: the color can be any plain CSS color, `#73a`
  and `oklch(…)` included (in a box too), and one typed without its `#` gets it; a mistake turns its box red and says why
  there, and Save goes to it instead of turning gray; the columns sample opens on your own paper, Letter in the US.
  Tests: `breaks.test.js`, `columns.check.cjs`, `print-columns.check.cjs`.
- **Landscape, and paper of any size** (Randal, 1 Jan 2027). Document settings → Page has **Portrait** and **Landscape**,
  and **Custom** under Paper size, with a width and a height (`11in`, `28cm`, `280mm`). Choosing Landscape turns a custom
  page's sides, and typing a page wider than tall makes it landscape. The small page, Print, Annotated, and paper follow. A
  size under 2 inches or over 10 meters gets a message, as do margins that leave no room for text. Word and Google Docs imports
  offer a file's landscape and its odd paper sizes, which were left out before; a later section turned the other way is
  named in the review. On a page with little height, pictures are kept short enough to fit. New settings, additive:
  `page.orientation`, `page.width`, `page.height`, and `page.size: custom`; documents without them read, print, and are
  written as before. Tests: `test/pages.test.js`, `test/gdocs-round3.test.js`, `pages.check.cjs`, and `comments.check.cjs`
  (`BROWSER=webkit` for WebKit). After Randal tried it: the small page is drawn to one scale, so landscape is wider and
  shorter, with no words under or beside it; and **landscape prints right from Safari**, which ignores a page's paper
  size: drawn pages turn to fill upright paper, and a note says what to choose in the print window where they can't.
- **cite.inator 0.6.3.** One fix, asked for in #214: opening the citation panel by resting the pointer on a citation leaves
  the keyboard in the text, also when that text is inside a shadow root. The editor keeps its own help for sites with an
  older panel. Nothing read or written changes. Test: `edit-states.check.cjs`.
- **A box's title stays in one column** (Randal's picture, 1 Jan 2027: "FROM THE" at the foot of one column, "FERRYMAN'S
  BOOK" at the top of the next). In Print and Annotated, a box split between columns keeps its top edge, its title, and its
  first lines together; where they don't fit, the whole box starts in the next column. Tests: `columns.check.cjs`.
- **Column gaps and dividers** (Randal, 1 Jan 2027: "might as well do column gaps and dividers"). A section break with
  columns can set the space between them and a line: in the Break dialog, **Gap between columns** (`1cm`, `8mm`,
  `0.5in`) and **A line between the columns**; in the text, `{break section | columns:2 | gap:1cm | divider:yes}`. Web,
  Pages, print, and a downloaded page draw them. Wide gaps are held back so the words keep at least half the width. Additive:
  a break with neither is read, written, and drawn as before. A number alone is read in the writer's own units (`1` is 1 cm,
  or 1 in in the US; over 3, millimeters or points), says so, and is written with its unit. The Break dialog is shorter:
  menus two to a row, and **First page** and **What it writes** fold away. New pure `src/editor/column-style.js`; tests:
  `test/breaks.test.js` and `test/browser/columns.check.cjs`. After Randal tried it: the line is a whole pixel on screen,
  since Safari drew none on a page shown smaller than life on a high-resolution screen.
- **Return works anywhere in a dialog** (Randal, 1 Jan 2027: "The save is highlighted but I cannot hit return"). It presses
  the main button, Save here, also after a click on a checkbox or beside one, where Safari leaves the focus on the dialog.
  Held down, or where the main button deletes, it does nothing. The ring round the whole dialog is gone. New
  `src/editor/dialog-return.js`.

## 0.7.0 · 2027-01-01 · Who sees what

**Upgrading:** search your pages and settings for British spellings first. `align:centre`, a box's `colour:`, and
`equations: labelled` are now values draft doesn't know, and are never changed for you: write `center`, `color:`, and
`labeled`. Exports and CSS classes changed the same way. A host with its own renderer should know `{align …}`,
`{space …}`, `{break line …}`, and `++underline++` before writers use them. A host that declares access conditions must
publish only through `renderArticle` or `printDocument`. Everything else is additive, and the full list is in
[Upgrading from 0.6](https://github.com/randal-cox/draft.inator/blob/main/docs/integration.md#15-upgrading-from-06).

One article, and who reads which words of it: **passages for some readers** (`{access …}`), with **Previewing** to read
each copy; **Access summary**; and **Check anonymity**, one place at a time, with names the app asks to keep private. The
page **three ways**, Web, Print, and Annotated, with comments in the margin on screen and on paper, and columns that print
in Safari. **Google Docs import**, **aligned text**, **spaces and line breaks**, **underlining**, and **links as chips**.
**Zoom**, **focus mode**, the **command palette**, and chips that explain themselves. For apps: **Done, Save, and
Discard**, images, byline, and history from the host, `destroy()`, and **Save beside the menus**. And
[a website](https://evilgeniusofevil.github.io/draft.inator/), with a gallery and a page to try.

- **Three small things for an app around the editor** (docs.inator's 0017 and 0019; **data contract, additive**: "A
  compact editor, and saved figures"). `head: 'menus'` puts Save at the right of the menus and takes away the strip that
  repeats the title. `detailsTitle: false` leaves the title out of the closed Details line. A renderer with `saved: true`
  is called Saved, not Live, by its own name, with no empty Settings. In Tidy view, a live or saved figure's box now
  shows the figure itself, as an image's does, with the word beside its number (Randal, 1 Jan 2027). Demo: `?sample=details&host=compact`. Tests:
  `test/figure-dialog.test.js`, `test/explain.test.js`, `test/browser/compact.check.cjs`.
- **Words typed just before accepting a merge are kept** (docs.inator's 0021). Typing in the text and then choosing
  Accept within about half a second put in the merge as it was before those words, so they were lost, and Save kept the
  loss. Accept now merges again with them in it, says so, and waits for the writer to look and accept. Decisions already made stay
  where nothing changed.
- **Menus stay inside a narrow window or frame** (docs.inator's 0020). Format, Insert, and Tools ran off the right edge.
  Each now moves left as far as it needs to, also while the window narrows, and a submenu opens to the left where there is room.
  Tests for both: `test/browser/narrow-and-late.check.cjs`.
- **Columns print in Safari** (Randal, 1 Jan 2027: "I am not able to print the two columns"). Safari prints CSS columns as
  one, so the words ran off the page. Print now sets each section's columns as real ones, where they break on screen
  (new `src/editor/print-columns.js`), and prints the drawn pages for any article with columns. Tests:
  `test/browser/print-columns.check.cjs`.
- **Printing from Web no longer cuts an article off.** With headers, footers, or page numbers of its own, an article
  printed from Web was put on one page for each section, and what didn't fit was lost, in every browser: the pages were
  measured in a hidden pane. They are now measured in a place of their own.
- **Check anonymity: save from the keyboard** (Randal, 1 Jan 2027). ⌘S (Ctrl+S) saves at any time, midway too. When nothing
  is left, Enter saves; it used to do nothing. Each button's key is now large enough to read, in the words on the
  writer's own keyboard (⇧ Return, or Shift+Enter). **Fix all** and **OK all** are always there, for one place too, so
  Shift+Enter alone goes through the whole check, and the last press saves.
- **Names and topics to keep private** (Randal, 31 Dec 2026). The app can give the editor a list of names and topics that
  shouldn't be in a page: `mountEditor`'s new `sensitive` (additive; see the data contract), with or without access
  conditions. Tools → Check anonymity… shows each place first, whichever copy is chosen, and a fix changes the words
  themselves for everyone, never with an access passage. It finds a name in full, by either part, and by its other
  names, through accents, possessives, and line breaks, and a topic by its words (`diagnos*`: any ending). A web
  address with one in it is one finding, the whole address, and **Remove the link** takes a link out and keeps its
  words. Places where a change could break something, such as a bare address, a tag, or the title, are flagged for the
  writer to change by hand. A
  small mark in the preview's bar, beside Previewing, says how many are left. The list and what it matches are written nowhere: an OK for
  one is kept in `anonymity-ok` with no words. Take back, Cancel, and ⌘Z work for these too. Where a finding has no place
  in the text to show, Enter now skips it rather than marking it OK. New pure `src/editor/sensitive.js`; demo
  `?sample=private`; tests: `test/sensitive.test.js` and `test/browser/sensitive.check.cjs`.
- **Three ways to see the page: Web, Print, and Annotated** (Randal, 1 Jan 2027: "So are we converging on these views?
  Print, Web, Annotated"), in View → Layout and as three buttons over the preview. **Web** flows as before, and a comment
  now shows while its words are pointed at or focused; a click opens it. **Print** is what Pages was, and now as clean as
  what prints: no comment highlights. **Annotated** draws each page smaller on its own paper, with a border, its comments
  in the margin, and a line from each to its words. Printing from Annotated, or **File → Print with comments…** from any
  view, puts that on paper, numbered too; every other Print has no comments. A copy that hides a comment or its passage
  never shows or prints it. For hosts: `pageView` also takes `default: 'annotated'` and `annotated: false`, and
  `editor.pageView` may be `'annotated'`.
- **One Page… button** in the preview's bar (and in View) opens Document settings at Page, in place of the paper's menu,
  Margins…, and Headers and footers…. Every button over the text and the preview now has an icon or is its own letters.
- **Fixed:** blank pages from ⌘P in Print (Randal, 1 Jan 2027). Safari doesn't focus a button you click, so the key went
  to the browser, which printed the hidden preview. ⌘P is now the editor's when nothing is focused and it is the page's
  only editor, and the browser's own Print prints the article in every view.
- **Fixed:** a shaded box was dark on the white page in Print with a dark theme, so its words couldn't be read; and
  closing a comment's dialog goes back to where it was opened from (it always went to the text). Nothing a block reads or
  writes changes. New `src/editor/comment-notes.js`; tests: `test/comment-notes.test.js`, `comments.check.cjs`, and
  `preview-bar.check.cjs`.
- **The local server forgives a slash too many** (Randal, 31 Dec 2026): `//demo/editor/`, `/demo//editor/`, or
  `page.html/`, as pasted by mistake, opens the right page. Tests: `test/serve.test.js`.
- **Access summary** (Randal, 31 Dec 2026: "just a quick summary of what was under access"). Tools → Access summary…
  shows who reads which words on the page: every passage in the order of the text, in the app's own labels ("Reviewer:
  An earlier study", "Everyone else: left out"), long wording cut short. Passages that can't be read come first, in red
  boxes, each with what is wrong and its one-click fix where there is one. Clicking a passage goes to it, and **Back to
  the summary** returns to the same place in the list. **Copy report** gives text and a table, and says it holds every
  reader's words. The item is grayed out, with its reason, on a page with no passages, and absent where the app
  declares no access conditions. Opening it changes nothing; a fix is one Undo step. Nothing a block reads or writes
  changes. New pure `src/editor/access-summary.js`, and `access-summary-dialog.js`; a report's section may be lined up
  on the left (`align: 'left'`, additive); tests: `test/access-summary.test.js` and
  `test/browser/access-summary.check.cjs`.
- **Check anonymity offers only fixes that work, and comments show in Pages** (Randal, 31 Dec 2026). In a table's caption,
  a figure's details, a box's title, an equation, or a hidden note, Fix it wrote access tags that nothing reads: the
  name stayed, and each click nested another. Each fix is now read back before it is offered, and where none works the
  card says why. Escape says that a second Escape undoes everything done, and it does. **Pages layout shows comments**,
  which open there by click or Enter and take no room, so the pages break where they print. **Printing from Pages no
  longer carries comments**: their marks held each comment's first words in a label for screen readers, unseen on paper
  but in the printed document. Tests: `test/anonymity.test.js`, `anonymity.check.cjs`, and `comments.check.cjs`.
- **A website** (Randal, 31 Dec 2026), served by GitHub Pages: a front page, a gallery, Try it, How to cite, and every
  document, under one masthead that follows docs.inator's. **The gallery** (`demo/`) opens each example inside the site
  (`demo/example.html?show=…`), with new texts and pictures: a cholera article on the web and on paper, Sherlock
  Holmes's paper for anonymous review, comments on the Mad Tea-Party, and more (`site/examples/`; the passages of
  Carroll and Wells are in the public domain). **Try it** (`try/`) is a page's HTML, CSS, and JavaScript to change and
  run. **Built with** credits every project draft.inator ships or loads, with its license in full, and **License** has
  draft.inator's own, after a plain table of what a commercial product may do. `site/notices.txt` has every notice in one
  file for an app to keep; the notices missing for CodeMirror's packages and KaTeX's arrow shapes are added. The logo of #166 is `site/mark.svg`. **`site/kit/`** is everything another project can share (the look, the
  menus, How to cite, and a builder with checks), with nothing of draft.inator's in it; the site's settings are
  `site/site.config.mjs`. `CITATION.cff` gives GitHub its "Cite this repository" button, and How to cite is written from
  it: a release changes the version there and runs `node site/kit/build.mjs`, and `test/site.test.js` says so if it's
  forgotten. `npm run demo` serves the site, documents included. The two sample masks are drawn again
  (`scripts/example-pictures.cjs`). Nothing in the editor or the blocks changed.
- **The preview has a bar of its own** (Randal, 31 Dec 2026). The rows of buttons now sit over the text alone, wrapping
  as they need to, and the menus stay over both panes. The bar over the preview is outside the page, so it never covers
  it: **Previewing: …**, with the "12 to check" mark now beside it instead of inside its panel; in Pages, the paper as a
  menu (the same setting as Document settings' Paper size, whose first choice now reads "Automatic (Letter)", with the
  paper it gives, in both), **Margins…**, and **Headers and footers…**; and the view row's buttons that act on the
  preview alone (Pages, Show comments in preview). **Zoom** is now a button over each pane, each for its own pane. Side
  by side, the bar and the rows are always the same height. Pages has a new icon, one page with its header, footer, and
  margins, since two sheets read as Copy. The bar goes when the preview does; with only the preview showing, the rows go
  instead, and Arrangement moves into the bar. Hosts: no option or name changed. Customize toolbar…, saved layouts,
  `toolbarRows`, and Show toolbar rule those buttons as before; a host's own buttons stay over the text. The rows moved
  inside the text's side of the page, and the bar and rows have their own elements (`.di-preview-bar`, `.di-edit-bar`),
  which matters only to a host that styles the editor's insides. Also: a second, doubled divider at the start of a
  wrapped insert row is gone, and Plain fills the window from Stacked. Changes nothing a block reads or writes; the
  paper menu writes `page.size`, as the dialog does. New `test/browser/preview-bar.check.cjs`.
- **Check anonymity, one place at a time** (Randal, 31 Dec 2026). Tools → Check anonymity… shows each place that could
  say who wrote the page in its sentence, with what the reviewer copy will read instead: Enter fixes it and goes on, O
  says it's OK, S skips it, and Shift+Enter fixes the same words everywhere, in one Undo step. A bar says
  how far along it is, what is left stays in red boxes, and what is done folds into Fixed and Marked OK, to take back or
  look at again. Save keeps it all, and Cancel undoes everything since the check opened. It checks the copy that hides the writers whichever copy
  is previewed, and what that copy reads in every medium. **A mark beside Audience** in the preview control says how
  many are left, or that nothing is. **OKs are kept with the article**, privately, in the comments' store under
  `anonymity-ok` (additive; see the data contract): co-writers see them, no copy has them, and rewriting the sentence
  asks again. **Headers and footers…** moved from above the pages into the preview control. New pure
  `src/editor/anonymity.js`, and `anonymity-dialog.js` in place of `openRevealCheck`; demo `?sample=anonymity`; tests:
  `test/anonymity.test.js` and `test/browser/anonymity.check.cjs`; `pages.check.cjs` opens the moved button.
- **Tools → Check anonymity…** (Randal, 31 Dec 2026) is the new name of "Check what this copy reveals…", in the menu,
  the dialog, the command palette (the old words still find it), the demo, and the docs. The command id `reveals` and
  `editor.checkReveals()` are unchanged. **The item is grayed out when the page has nothing for it to check** ("Nothing
  on this page to check", in its tooltip and the palette) in any copy the app offers, not only the one shown: no access
  passage, near miss, or earlier spelling, no `findings` of the app's own, and nothing any rule finds. It stays on when
  a copy conceals the writers and no name is known, as the check then says so. Asked when Tools or the palette opens.
  **The dialog opens with one plain sentence**: which copy it checks, and what for. A copy that isn't meant to hide the
  writers says names weren't looked for, not "Nothing found"; an author in the front matter now counts as a known name.
  New pure `revealsToCheck` and `writersOf` (`src/editor/reveals.js`). Changes nothing a block reads or writes. Tests:
  `test/access.test.js` and `test/browser/access.check.cjs`.
- **Links as chips in Tidy view** (roadmap 0.9; Randal, 31 Dec 2026). `[the lab site](https://…)` shows its words,
  underlined, as ordinary text, and its address behind a small ↗ whose tooltip gives it in full. Clicking the ↗, Enter
  just before it, or ⌘K or ⌘E in the link opens a new Link dialog: the address, the title, and Remove link, which keeps
  the words. Only what changed is written; the text is otherwise unchanged byte for byte. Deleting one end of a link
  takes the other too, in one Undo step, and an address being typed isn't covered until the cursor leaves it. Reference
  links, bare addresses, images, and links in code, math, or a marker's options stay as written. ⌘K inside a link used to
  put a second link in it. The Access bar's "Wording in this copy" gives a link's words alone. A link saved in the dialog is a `block` change with `block: 'link'` (additive). New pure
  `src/editor/links.js`, and `link-dialog.js`; demo `?sample=links`; tests: `test/links.test.js` and
  `test/browser/links.check.cjs`.
- **`./bin/serve <number>` prints text to paste on a line of its own** (Randal, 31 Dec 2026): in what to look for, a
  long snippet starts in the first column and is never wrapped, so a copy of it has no added line breaks or spaces, and
  a shorter piece of code is never broken across lines. Tests: `test/serve.test.js`.
- **`./bin/serve` and `npm run demo` no longer stop at "Port 4321 is in use"** (Randal, 30 Dec 2026). A server still
  running for the same folder is asked to stop, and the new one takes its place; when another program has the port, the
  next free one is used, and it says so. A port you name (`PORT=4322`, `npm run demo -- 4322`) is used or refused, never
  swapped. `bin/serve` settles the port before it switches branches, and goes back to the starting branch even when the
  server ended by itself; it used to leave you on the pull request. Tests: `test/serve.test.js`. Tooling only.

- **Done, Save, and Discard: the editor's close flow** (Randal, 30 Dec 2026; **data contract, additive, Randal's to
  merge**: "Closing the editor"). A host that can take the writer back passes `file.close(async ({ reason, text,
  savedSinceOpen }) => …)`, with `file.context` (`'dialog'`, `'page'`, or `'inline'`), `file.doneLabel`, and
  `file.discard`. The head's primary button becomes **Done** (⌘Enter): it saves through Save's own path, then calls
  `close({ reason: 'done', text })`; nothing unsaved means no write and no version; a failed save, or typing during
  the save, keeps the editor open and never calls `close`; repeated presses, a double-click among them, never write or
  close twice. ⌘Enter follows the common web "submit" convention. **Save** stays, secondary, and saves and stays (⌘S).
  Save, **Discard changes…**, and Revert are quiet buttons, lit only when there is something to save, discard, or
  revert, and dimmed otherwise (`aria-disabled`, with a tooltip saying why: "No changes since you opened this"); they
  follow the text as it changes and after a save. Done is always on. The states come from two facts only, changed
  since the last save (Save and Revert, which now goes back to the text as opened when nothing has been saved yet)
  and changed since the editor opened (Discard), recomputed on every change, save, Revert, Discard, Undo, Redo, and
  restore; dimmed is grey with a dashed outline, lit has the accent's tint, in both themes. A failed save is said under
  the buttons (`role=alert`), with the host's reason, that the text is kept, and that it can be tried again
  (`failedSaveWords`), and in the status line; Done keeps the focus. **Discard changes…** (head and File) asks first, saying what would be lost since the editor opened
  ("Your changes since 3:12 PM: 214 words added and 3 new comments."), keeps a `before-discard` version (never
  pruned), restores the opening text, and calls `close({ reason: 'discard', text })`. In a dialog, Escape and a Close
  (×) close when nothing is unsaved and ask (Keep editing, Discard changes, Done) when something is;
  `editor.requestClose()` does the same for a host's own control. Done, Save, and Discard are defined once in the
  command registry (`FILE_COMMAND_DEFS`), for the head, File, and the palette. Without `close`, nothing changes.
  Revert, Discard, a restored version, and the kept changes put back only what differs, so the caret and the scroll stay
  where they were (they jumped to the end). Typing goes on after Save, a click on the head, or Cancel, and while the
  citation panel is open under the pointer (it took the focus from Tidy view). A dimmed button pressed says nothing on
  the page. The editor's edge is a plain line, not the accent, which read as a focus ring round everything.
  Covers test.inator's #200 ("Save & close" beside Save: `doneLabel: 'Save & close'`) and #204. New pure
  `src/editor/close.js`; demo `?host=close` (`&context=page`, `&context=inline`); tests: `test/close.test.js` and
  `test/browser/close.check.cjs`.

- **Redo is ⇧⌘Z (Ctrl+Shift+Z) in Tidy view whatever case the key reports.** With Caps Lock on, or a key sent as
  "z" with Shift held, CodeMirror's keymap read Shift+Z as plain Z and ran Undo: Redo after Undoing a Revert brought
  back the text as opened, not the reverted text. The history was right; the key was read wrong. Tests:
  `test/browser/revert.check.cjs` (Redo after Undoing a Revert, Chromium and WebKit).

- **`./bin/serve` says less.** A run prints only "#N title (commit)", what to look for, and the address with "(Ctrl+C
  to stop)"; a clean Ctrl+C prints nothing. The step lines ("Opening the page…", "Fetching…", "Ready.", "Serving
  <folder>", "Back on main.") come back with `-v` or `--verbose`. Problems and warnings print as before, and GitHub out
  of reach now says so. `bin/setup` is silent from `bin/serve` when nothing is missing (it still asks before
  installing); `scripts/serve.js` prints just the address (`-v` or `DRAFT_VERBOSE=1` for the old lines). Tooling only.

- **A host can name the editable text** (#202, from test.inator; a new option, for Randal to approve). mountEditor's
  `textLabel` (such as `'Notes'`) is the accessible name of the control a writer types in, in the plain text box and
  in Tidy view alike, and kept when Tidy is turned off and on. It is apart from the badge (`label`) and the preview's
  name; without it the name is "The article, in Markdown", as before. Recorded, additively, in
  [data-contract.md](docs/data-contract.md#the-text-panes-name-070) and [api.md](docs/api.md). Changes nothing
  a block reads or writes. The notes demo (`demo/notes/`) uses it, with `?tidy=on` for Tidy view. Tests:
  `test/text-label.test.js` and `test/browser/notes.check.cjs`.

- **The preview and status line follow the blocks a host turns off** (#201, from test.inator). An editor with the
  citation block off (`blocks` leaves it out), or with Insert → Citation off and no citations in the text, no longer
  shows the preview's citation setup note or "0 citations" in the status line; the same for figures. The word count
  always stays, and a citation already in the text is still counted. A citation compiler that stops is still said
  wherever the citation block is on. Changes nothing a block reads or writes, and adds no option. New
  `shownBlocks` (src/editor/offered.js); a notes editor to try, `demo/notes/`. Tests: `test/offered.test.js` and
  `test/browser/notes.check.cjs`.

- **`./bin/serve <number>` prints what to look for.** Before the server starts, it shows "What to look for in #N:
  title" and the bullets under the pull request's `## Try it` (or `## What to look for`) section, wrapped to the
  terminal, with Markdown emphasis and backticks taken out; without them, one line says the pull request doesn't list
  any. New `.github/pull_request_template.md` carries the section; [AGENTS.md](AGENTS.md),
  [serve-recipe.md](docs/serve-recipe.md), and [try-a-pull-request.md](docs/try-a-pull-request.md) describe it.
  Tooling only: changes nothing a block reads or writes.

- **Bold, Italic, and the other inline wraps leave spaces outside the markers** (#198). A selection's leading and
  trailing spaces, and a heading's `# ` marker, are no longer wrapped, so Bold on `# Review note` with the space chosen
  gives `# **Review note**`, not literal stars. Spaces inside the selection stay inside; a selection of only spaces
  keeps them and puts the placeholder after; one Undo step as before. Code spans are unchanged. Changes nothing a
  block reads or writes. New pure `src/editor/inline-wrap.js`; tests: `test/inline-wrap.test.js`.

- **Zoom, per pane** (View → Zoom ▸: Zoom in ⌘+ or ⌘=, Zoom out ⌘−, Actual size ⌘0; roadmap 0.6.1). The text pane and
  the preview each have their own size, 80% to 200% in steps of 10%, set as CSS custom properties (`--di-text-zoom`,
  `--di-preview-zoom`), never the browser's zoom; kept for the session. The keys zoom the pane with focus (a click
  in the preview now focuses it, outside the Tab order), the menu the one with focus or under the pointer. The status
  line shows the new size for a moment ("Preview 120%"), and a screen reader hears it. The keys are taken only while
  focus is inside the editor: anywhere else on the page they stay the browser's page zoom, and a host can leave them
  to the browser everywhere with `zoomKeys: false`. Not ⌥⌘+, which is macOS's own Zoom, and AltGr (`}`) on Windows
  keyboards (docs/integration.md, §12). Pages layout keeps its own fit.
- **Focus mode** (View → Focus mode, ⇧⌘F; ⌘F stays Find and ⇧⌘G the previous match). The paragraph with the caret
  stays bright and the rest of the text dims; the caret's line is kept near the middle of the pane (typewriter
  scrolling, not while a selection is being dragged); the toolbar fades until the pointer moves or focus goes into it.
  Escape (or ⇧⌘F) leaves; in Plain, Escape leaves Plain first. In the plain text box a layer drawn over it shows the
  caret's paragraph (textareaFocusLayer); in Tidy view CodeMirror's line decorations dim the rest. Announced to screen
  readers both ways.
- **Status line options** (the `status` host option): `false` hides the line (its announcements are still heard), or
  `{ words, citations, figures, comments, problems, grammarly, kept }` turns items on or off. "Draft kept in this
  browser" (`kept`) is off by default where the host owns saving (`file: { save: false }`, or a versions store of its
  own); the draft is still kept, only not said. The demo keeps it. Under about 500 px wide the line collapses to the
  word count, with the rest on hover or with its … button.
- **The view row** (Randal, 27 Dec 2026, after trying this: "we definitely need this in the button bar. The focus mode
  is pretty pleasant, actually!", then "the View menu gets put into a row of buttons like Format and Insert. And
  automatically. But allowing the user to edit this."). A row of buttons filled from the View menu, first of the rows,
  as View comes first of these menus (Randal, 30 Dec 2026: rows follow the menus): Arrangement (a menu button: the host's arrangements, the current one checked, and Show or hide the
  preview) and Pages (pressed in Pages layout, where Web and Pages are both offered) | **Zoom** | **Focus mode** |
  Tidy | Show resolved comments, Show comments in preview | Plain, Proofread | Command palette | Customize toolbar. A
  button that is on or
  off is a toggle (`aria-pressed`), kept in step with its menu item and its key. **Zoom** is one menu button, as Align
  is (#186): its face the percent of the pane it acts on (the one last focused, or the only one shown), its menu Zoom
  in, Zoom out, 80% to 200%, and Reset to 100%. One control rather than −/+ with the percent between them, because
  every row item is one control (one tab stop, one line in Customize…), and the menu offers every size as well as a
  step. The menu's only, on purpose: Show toolbar, Grammarly, and Zoom's steps. Customize toolbar edits the view row
  like the others (reorder, hide, dividers, Restore defaults); a layout kept before it existed shows its defaults.
  It wraps at its dividers like the other rows. A host can leave a row out with the new `toolbarRows` option
  (`{ view: false }`, or `format`, `insert`); the demo takes `?rows=format,insert`.
- **Rows follow the menus** (Randal, 30 Dec 2026). The rows' default order is the menubar's, View, Format, Insert,
  read from the one definition (`MENUBAR_ORDER` in `commands.js`; `ROWS` is derived from it), with a guard test that
  they match. In Customize toolbar a writer can reorder whole rows: drag a row's grip or its header, use its ↑ and ↓
  (Move up, Move down), or, on its grip, Space and the arrow keys; each move is announced. The order is kept with the
  layout (`order`, only where it isn't the default), and a row added later goes in where the default has it
  (`rowOrder`), so new default rows still reach saved layouts.
- **Customize toolbar… is easy to find** (Randal looked for it in View and didn't see it): it's at the View menu's top
  level (no longer in Toolbar ▸), in the command palette, and the view row's last button (on by default; hide it in
  Customize toolbar, and the menu still has it). A saved layout gets the new button too. Toolbar ▸'s other item is
  now View → Show toolbar.
- **Commands:** the View menu is drawn from the command registry like Format and Insert (`commands.js`: the `view`
  family, now a row: `ROWS` is `view`, `format`, `insert`; `ROW_LABELS`, `CONTEXT_FAMILIES`; `toggle` on a
  definition), so adding a View command to `LAYOUT.view` reaches the menu, the row, Customize…, and the palette at
  once. Guard tests: every View command that can be a button is in the view row and Customize…, the View menu and the
  row agree, and editor.js writes no View item by hand. New pure module `view-modes.js` (zoom math, the keys, the
  paragraph at the caret, status resolution), with `test/view-modes.test.js` and `test/browser/view-modes.check.cjs`
  (now with the view row's Zoom, Focus mode, Arrangement, Pages, and `toolbarRows`); the toolbar, toolbar-names, and
  palette checks cover the view row too.
- **Access conditions: follow-ups** (**changes what a block reads; data contract, additive**).
  Leaks cms.inator found running the shared cases, each now a located problem that fails closed: markers that read as
  `{access …}` only after NFKC folding (full-width `｛access …｝`, a full-width closing brace) and stray closers
  (`{end access}`, `{/access}`, `{/access studio}`) are `near-miss`; an option after `|` on a block line is
  `unknown-option` (it was kept and ignored); earlier spellings are found in any case (`{Only …}`, `{End only}`); a
  block nested in an open one keeps its own lines, so the outer one is left out to its own end. CR and CRLF line
  endings are read as LF, with offsets, values, and the copy in the text's own bytes. The data contract says
  `\{access …}` is literal text. Check what this copy reveals lists a footnote used only inside a passage whose note
  is defined outside it (rule `footnote`). New shared cases, with bare-form twins of the block cases and a note that
  hosts may differ in blank lines. The Access dialog keeps focus on a value ticked from the keyboard. Tidy view: a
  press on a chip let go elsewhere no longer turns the next click on the line before it into opening its dialog
  (#196). The Access bar shows only with passages or problems, with **Wording in this copy** and **Passages that
  can't be read** disclosures (#197). Proofread shows the Access bar's copy: its inline wording is prose in its
  sentence, other copies' parts are kept or absent (#195). Tests: `test/access.test.js`, `test/access-cases.test.js`,
  `test/proofread.test.js`, `test/browser/access.check.cjs`, and the new `test/browser/proofread.check.cjs`.
  Then Randal's review of the Access bar (#203): its selects are the dialogs' (same height, font, radius, edge, and
  chevron), "Access" is an ordinary label, and each label sits on one baseline with its select; the "a view, not
  access control" note moved into the tooltip of an ⓘ button at the bar's end (pressed, it shows under the bar); the
  two disclosures list one terse line per passage (`Line 3: “An earlier study” because audience is Reviewer`), each
  a button that goes to that line. Tidy view shows an inline passage's wordings as ordinary editable text, so
  spelling, Grammarly, and Proofread read them, with only its syntax as (fixed) chips and an escape as a small chip;
  the source is untouched. The preview and Pages tint the wording a passage chose for this copy (a soft accent tint
  and a dotted underline, titled "Shown because audience is Reviewer"), through `renderArticle`'s new editor-only
  `accessMarks` option; export, print, the download, and a host's `renderArticle` never carry it. New
  `choice.because`, `resolveAccess(…, { marks })`, `ACCESS_MARK_TOKEN`, and `accessMarkHTML`.
  Then Randal's decisions (30 Dec 2026). **The natural form:** `{access audience:reviewer}this is reviewer
  text{access audience:bob}some stuff for bob{access otherwise}for everyone else{access end}` works inside a
  paragraph and as lines of their own; a new `{access …}` inside an open passage starts its next case (`case:` still
  read); a passage that starts inside a paragraph must end there (`unclosed`); a stray `{access end}` also leaves out
  the passage before it; typos such as `{access:otherwise}` are `near-miss` ("Did you mean {access otherwise}?").
  The quoted form is still read and kept; Insert → Access… and the one-click fixes write the natural form (new
  `writeNatural`, `naturalValue`). Tidy view: every marker is a chip, inline ones included, the wording between them
  text; a marker with a problem of its own is a problem chip whose click shows the problem and its fix (new
  `openAccessFix`). **Document values:** `access.documentValues: true` (default false) lets a document add values to
  the app's conditions in its front matter (`access: { audience: [bob] }`), shown as the document's in the preview
  control and its copies; `{access audience:bob}` offers "Add bob as an audience in this document", which writes the
  front matter. They make copies only, never access on a server (data contract). New `documentValuesIn`,
  `withDocumentValues`, `addDocumentValue`; the demo enables it. **The preview control** replaces the Access bar: one
  button, "Previewing: Public · Web page ▾", opening a panel with one labelled select per condition and the two
  disclosures. The ⓘ note is gone from the UI (a sentence stays in the docs). The chosen wording's tint is a clear
  one (22% accent on the page's background, a thin edge, a 2px dotted underline; text at least 4.5:1 in light and
  dark), still never in export, print, or a host's `renderArticle`. "Wording in this copy" reads as a reader would (a
  citation as its chip's words, no Markdown). Shared cases: host `people` and thirteen new cases.
  Then Randal's second review (30 Dec 2026). **The color goes in the disclosure, not the document:** the preview and
  Pages are exactly the copy again (no tint, underline, or tooltip); `renderArticle`'s `accessMarks`, `resolveAccess`'s
  `marks`, `ACCESS_MARK_TOKEN`, and `accessMarkHTML` are gone. In **Wording in this copy**, each line's quoted wording
  is in a highlight of the look's accent, readable in light and dark. **The Access dialog says why it can't save:**
  beside Save, naming the case ("Case 2 needs at least one value ticked"), as a link to the case's own focusable
  message; the case is marked (an error edge, its controls `aria-invalid`). It checks a case with no value, a case
  for the same readers as an earlier one or only readers it already takes, no wording, inline wording that is more
  than a phrase, several cases where the app accepts none, and that what it writes reads back. **What it writes** no
  longer shows a broken `{access }`: the last form that could be written, or nothing, with the reason.
  Then Randal's try (31 Dec 2026). **A marker may be broken across lines** (data contract): `{access` and
  `audience:reviewer}` on two lines are one marker, as when text is copied from a terminal; a marker that can't be
  read no longer lets the preview show the wording after it. **A passage never closed** says so on its marker and
  offers "End it after this paragraph"; the markers it ran into are problem chips, not bare text, and so is a second
  `{access otherwise}`, with the fix "Change it to {access end}".
  `{access, …}` is a typo with its fix, as `{access: …}` is. With nothing under the marker the fix is "End it here",
  with the cursor between the two markers (before, none was offered, or it took the comments' store into the passage).
  The preview menu closes on a click anywhere outside it, the empty strip beside its button included. **The Access
  dialog is shorter:** a case folds to one line ("Case 1 · Reviewer: …") when you go on to another; "Everyone else" is
  a choice beside the audience's values, with no section of its own; What it writes is folded; and what stops a save
  is said in a red box round the choices or the wording to blame, in place of the message beside Save. Changing a
  passage of several cases keeps its markers' form (it was rewritten as `{access case: …}`).

- **The Figure dialog's image upload is a drag well** (Randal, 27 Dec 2026: "the upload image should also be a drag
  well"). Upload an image is now a real button (it was a label for a hidden file input) inside a dashed drop zone
  that also takes an image dragged from the computer, with a drag-over state ("Drop to upload"). A dropped image goes
  through the same upload as a chosen one, the host's `images.import` and its "Importing…" included (the well is held
  while it waits). A file that isn't an image is refused with a clear message, whether dropped or chosen; of several
  files, the first image is used and the writer is told; a file dropped elsewhere in the dialog opens nothing and
  points to the well. One shared component, `DraftForms.dropWell` (src/editor/forms.js), for any upload in the forms;
  the Figure dialog's is the only one today (the Box dialog, the Details panel's image fields, and page settings
  choose images but don't upload them). Changes nothing a block reads or writes. Tests: `test/drop-well.test.js` and
  `test/browser/drop-well.check.cjs`.

- **Host seams for a paper app** (docs.inator's 0014 and 0015; **data contract, additive**: "Host
  images", "Byline context", and "Read-only history (next version)"). New pure `src/editor/images.js`.
  - **Host images.** `images` may be `{ items, import, resolve }` (the list as before is `items`). With
    `import(file)` → `{ label, path, url? }`, every upload (the Figure dialog's, a Word file's pictures) is the
    host's before it is written: the field says "Importing…", Insert waits, and a rejection keeps the dialog open with
    the reason and writes nothing; no browser-only address is written or kept. `resolve(src)` draws a retained
    reference (`asset:abc`) from the host's address only (a saved rendition is never recomputed); one it doesn't know
    fails closed, "not available from the app", listed in `renderArticle`'s `missingImages`. `editor.imageProblems()`
    lists images a Save shouldn't carry (`pending`, `failed`, `local`, `missing`), and with `import` or `resolve` the
    editor's own Save refuses while there are any. `renderArticle` and `printDocument` take `images` too.
    `mountEditor` no longer replaces a host's own `DraftForms.onUpload`: it keeps it and calls it first.
  - **Byline context.** `context: { author }` is what `{author}` reads in headers and footers (Pages, Print) when the
    front matter names no one; the front matter always wins, and nothing is written into it. Distinct from `actor`
    and `people`. `frontMatterValues` takes the fallback as `author`.
  - **Read-only history.** `versions: { store, readOnly: true }`: Versions…, Compare, and Who wrote what read the
    host's store; the editor writes no version (no Save a named version…, no Revert, `saveVersion()` throws), the
    panels offer nothing that writes (`readOnlyStore`), and Restore uses the store's `restore(id, { text })` or else
    replaces the text as one Undo step. Replaces mounting the internal panels behind `versions: false`.
  - Web HTML export leaving out running headers and footers is documented as intended (Pages and Print carry them).
  - The demo's `?host=seams` (and `?sample=history&host=seams`) tries all three. Tests: `test/host-seams.test.js`
    and `test/browser/host-seams.check.cjs`.

- **Spaces and line breaks** (roadmap 0.9, "Typographic chips", first slice, brought forward for Randal; additive, data
  contract 0.6.1). What Markdown's space rules hide or throw away, made visible in Tidy view as small chips, and
  written back exactly as it came in. Two separate things (Randal, 26 Dec 2026). A **space**: `{space}`, `{space 3}`,
  or `{space 2em}`, a space Markdown won't collapse, with `nobreak` to keep the words either side together
  (`{space 3 nobreak}`); one space kept together is the literal U+00A0, and thin spaces the literal U+2009 (or U+202F,
  kept together). A **line break**, whose setting is the space after it: single (Markdown's backslash, kept as typed,
  and the invisible two trailing spaces, shown; or `{break line}`), `{break line 1.5}`, `{break line 2}` (double), or a
  custom amount in lines, points (`{break line 12pt}`), or em. Insert ▸ Space… and Insert ▸ Line break… open small
  dialogs, the usual choice ready (Enter puts it in); clicking a chip (or Enter before it) opens the same dialog to
  change or delete it. Space and Line break are both on the insert row. **Soft and
  non-breaking hyphens** (U+00AD, U+2011) are chips too, with their own small dialog, inserted from Insert ▸ Special
  character ▸. A host turns these off with `insert: { space: false }`, `{ lineBreak: false }`, and
  `{ special: false }`. Drawn without `style` attributes (characters for `{space}`, a `<br>` and a gap class for space
  after a line break, `LINE_BREAK_CSS`) in the preview, Pages layout, print, and the HTML export; hosts get
  `spacesToText`, `stripSpaces`, and `lineBreakHTML`. Options after `|` and amounts it doesn't know are kept as
  written (and reported). New `src/editor/spaces.js` and `space-dialog.js`; `test/spaces.test.js`, and
  `test/browser/spaces.check.cjs`. Demo: `?sample=spaces`. `{tab}` is not in this (it waits for rulers). **For
  hosts:** `{break line}` was an unknown kind of break before, drawn as a labeled marker; `findBreaks` now leaves it
  out. The data contract's Headers and footers section, which had slipped inside the Breaks section's example, is back
  after it.
- **A saved toolbar gets new default buttons.** A writer's own toolbar (View → Toolbar → Customize…) listed only the
  buttons there when it was saved, so a button added to a default row later, the editor's or a host's, never reached
  anyone who had customized. It now keeps what the default rows held when it was saved (`defaults`), and a button that has
  joined a default row since joins it beside its neighbors, even one that was already in Customize toolbar's list; one
  the writer took out stays out. A layout without `defaults` (main's) gets Space and Line break. A guard test fails if a command that can be a button never
  reaches a row or Customize toolbar.
- **Radios and checkboxes in every dialog** show the focus ring only from the keyboard, shaped to the control (round for
  a radio), never the browser's square box after a click (Randal, 26 Dec 2026, the Break dialog).

- **Easier to embed** (four problems the documentation refresh found; Randal's rule: where draft's standard hurts host
  apps in general, draft fixes itself). Host API, added only:
  - `editor.destroy()`: every listener `mountEditor` adds on `document` and `window` now goes through one place and
    is removed, with the Grammarly observer, the editor's timers, CodeMirror (`tidySource(…).destroy()`), the version
    store's subscription and, for this browser's store, its `BroadcastChannel`; open menus, dialogs, panels, and the
    merge view close (`openMerge()` resolves `{ accepted: false }`), and the host element is emptied and loses the
    editor's classes. It keeps the text as leaving the page does, and resolves once versions still being sent are kept.
  - The editor is its own size container (`container: di-editor / inline-size`), so the `@container (max-width: 700px)`
    rule, which never applied, now stacks side by side in a narrow box on a wide window. Its width must come from its
    parent, not its content (integration guide, §11).
  - A `spellcheck` option (default `true`) and `editor.setSpellcheck(on)` / `editor.spellcheck`: spelling marks,
    autocorrect, and autocapitalize together, in the text box and in Tidy view (a CodeMirror compartment, so it stays
    as set when Tidy is turned off and on).
  - Toolbar items for hosts: a `toolbar: { items }` option and `editor.addToolbarItem(item)` (returns a remover),
    `removeToolbarItem(id)`, and `refreshToolbar()`. Each item (`id`, `label`, `onClick(editor)`, and optionally
    `icon`, `glyph`, `title`, `key`, `row`, `group`, `menu`, `isEnabled(editor)`) becomes a button in the format or
    insert row and/or an item in a menu. Each is a command in the command registry (`commands.js`, `host:<id>`), as
    the editor's own Format and Insert commands are: its button is drawn from the one layout (in the group it names,
    else the `host` group: last in the format row, before Edit in the insert row), so Customize… and the command
    palette offer it, and clicks, menu items, and the palette run it through the registry, which asks `isEnabled`
    first. In Format or Insert its menu item sits where its group is; in another menu, at the end after a line; a menu
    the editor lacks is made in the menubar's order and goes with its last item. The registry gains `remove(id)` and
    `define(def, { family: null })` (a command in no row or Format and Insert menu). The pure part is
    `src/editor/toolbar.js` (`normalizeToolbarItem`, `placeItem`).
  Tests: `test/toolbar.test.js`, `test/destroy.test.js`, and a browser check, `test/browser/host-hardening.check.cjs`
  (20 mounts and destroys return listeners, observers, timers, and channels to the baseline; a 600 px box in a 1600 px
  window stacks; spelling; toolbar items by keyboard). Listeners held while a menu is open (Align, the context menu)
  are taken away too. Nothing a block reads or writes changes.

- **The Cite block reads quoted values as citation.inator does** (cite.inator's shared compatibility fixtures,
  5ca53a5). `{cite work cue:"unfinished}`, a quote left open, is malformed in citation.inator; the block opened it and
  saving wrote `cue:"\"unfinished"`, rewriting it silently. It is now left as text. `{cite work | prefix:"see
  {ref eq:a}"}`, braces inside a quoted value, is a citation; the block now opens it and writes it back unchanged
  but for its cue. The pattern stays linear (`citePattern` in numbering.js is the same); `test/conformance.test.js`
  holds both, and `test/patterns.test.js` checks the pattern against a reference with quoted values.

- **Aligned text** (Randal, 26 Dec 2026: add it; **this adds syntax**, data contract, "Aligned text (next version)"):
  `{align center}` … `{align end}`, and `left` and `right` (no `justify`), a block in the shape of `{box …}` …
  `{box end}` and `{header right}` … `{header end}` (new `src/editor/align.js`). The preview, print, Pages layout,
  and HTML export draw it as `<div class="di-align di-align-center">` with the rules in `ALIGN_CSS` (also in
  editor.css; classes only, no style attribute); on paper an aligned paragraph drops its indent and justification,
  and one split between pages keeps its side. Options it doesn't know are kept; a side it doesn't know is kept,
  reported, and drawn as usual; blocks don't nest and never cross a box's edge (a box may hold one, or sit in one).
  **One Align control** (Randal's try: "align is ONLY center … you are making them totally separate entities"): an
  Align menu button in the format row, its icon the side of the paragraph at the cursor, with Left, Center, Right, and
  No alignment (the current one checked; Customize… offers it as one button); the same choice in Format → Align ▸, the
  context menu's Format ▸ Align ▸, and the palette (`align`, `align-left`, `align-center`, `align-right`, `align-none`
  in the command registry). A side wraps the selected paragraphs (or the cursor's; a whole quote or list), or changes
  only the head word of the block the cursor is in; No alignment takes the block's two lines away, keeping its text
  (`alignRemove`); Undo puts either back in one step. A host whose renderer doesn't draw blocks turns them off with
  `insert: { align: false }`. Tidy view shows the two lines as chips ("Align: center", "End of align") with an explain
  sentence (`explainAlign`); clicking one, or Enter just before it, opens the same choice, with Select the text inside.
- **US spelling, and `center` the only one** (Randal, 26 Dec 2026: "use the US spellings not the British", then "No
  one except us is using centre. … Kill it."): labels, chips, sentences, docs, and demos say Center and centered. The
  align tag, a box's and a figure's `align:`, and header and footer blocks read and write `center` only; `centre` is
  now a value draft doesn't know (reported, or kept as an unknown option, never mapped). Classes:
  `di-box-align-center`, `fig align-center` (data contract, "Changes to this contract").
  `boxInsert` takes a `close` option (the end line), which align.js uses. The demo has `?sample=align`. Split out of
  #162 so it can land first; the Word and Google Docs import writing align blocks stays on #162. Tests:
  `test/align.test.js` (round trip through the Cite and Figure blocks, a second pass unchanged, unknown options kept)
  and `test/browser/align.check.cjs`. Roadmap, Someday: rulers and tab stops, `{rule …}`.
- **US spelling throughout** (Randal, 26 Dec 2026: "All US spellings… we just should be consistent."; **this changes
  what pages and hosts may say**, data contract, "Changes to this contract"). As with `centre`, no compatibility: the
  old spelling is something draft doesn't know (reported or kept as written, never mapped). A box's `colour:` (and a
  preset's `colour`) is `color:` only; `document: numbering: equations:` takes `labeled`, not `labelled`; `people` and
  `actor` take `color`; the demo's `js:wave` setting is `color:`. Renamed for hosts: `COLORS`, `safeColor`,
  `AVATAR_COLORS`, `colorIndex`, `colorMap`, `LICENSES`, `licenseChoices`, `figures.licenses`, `paginate`'s
  `canceled` and `paginate.CANCELED`, `numberDocument`'s `unlabeled`, `wordCount`'s `math`, `personOf`'s `color`, and
  the classes `di-box-color-*`, `data-di-box-color`, `--di-box-color`, and `di-license-*`. UI text, explanations,
  docs, demos, comments, and this changelog say color, gray, labeled, canceled, behavior, honor, math, license, and
  so on. A figure's `licence:` option is unchanged for now (llm-infiltration reads and writes it; Randal's decision).
  The command palette still finds Equation by "maths", as a synonym. Tests: the old spellings are unknown (box,
  people, document settings, `js:wave`). The Google Docs import (#162, merged first) follows: the boxes it proposes
  and the presets it makes are written with `color:`, and its code, notes, and docs say color, labeled, and math.
- **Google Docs import** (Randal, 26 Dec 2026: bring in "Bug Wars" from Google Docs and try every feature on it; this
  changes what Import a file writes into a page, so it's Randal's to merge). Built on the Word import (docx.js, #93),
  not beside it; docs/import-google-docs.md has the details, the quirks of Google's export, and a host's recipe.
  - **Google's Word export** (File → Download → Microsoft Word) now brings across: Title and Subtitle (a heading and an
    italic line, or the page's empty title and subtitle fields when the file replaces the article); headings by
    Google's style ids; **Google's list numbering** (`numbering.xml`: bullets and numbers, nested levels indented under
    their parent, restarted lists, lettered levels written 1, 2, 3 and said); **links** (`[text](address)`, and Word's
    HYPERLINK field); **strikethrough**; **page breaks** (`{break page}`, splitting a paragraph where it falls) and
    **section breaks** (`{break section | start:continuous | columns:2}` for a two-column section); **horizontal
    lines** (`---`); alt text from the picture's Title when it has no Description. Merged table cells, cells joined
    on one line, crops, links to a bookmark that isn't a heading, and styles it doesn't know are named, never dropped.
    Quote styles become `> …`.
  - **Comments** (`comments.xml`, with replies and done state from `commentsExtended.xml`) become real comment threads
    (#143, now on main): anchors round the commented words and the `{comment threads}` store, each message with its
    author and time. A done thread's resolver isn't in the file, so nobody is guessed at (Randal, 26 Dec 2026):
    `"resolved": { "by": "Unknown", "at": "", "actor": { "kind": "system" }, "imported": true }`, shown as
    "Resolved by Unknown (when isn't known)". Where comments are turned off they are listed in the review instead.
  - **Suggestions** (tracked changes, `w:ins`/`w:del`) are never applied unasked: before the text goes in, a dialog
    lists each (a deletion and an insertion by one person read as a replacement) and asks **Accept all**, **Reject
    all**, or, with comments, **Keep as comments**. Word import used to accept insertions and drop deletions silently.
  - **Boxes:** bordered paragraphs (one box for a run with the same border) and **tables of one cell** come in as text
    and are proposed as `{box …}` with the file's border, color, and fill, and the bold first line as the title. A
    one-cell table beside a table caption stays a table. (A one-cell table used to come in as a one-cell Markdown table.)
  - **Review the import:** the Check the captions dialog (caption-review.js) also shows the box proposals (Make the
    box, keep the table, or Leave as paragraphs; Accept all as shown) and notes from the import (comments, unknown
    styles, what wasn't carried over). It is still Check the captions when captions are all there is.
  - **From Randal's try with a real export (26 Dec 2026):**
    - **Boxes, asked once per look.** Box proposals with the same look (from a border or a one-cell table; border
      width, style, and color; fill) are one group: an example, "12 like this", and one choice for all (Make boxes,
      Keep tables, or Leave as paragraphs), in the file's look, a preset's (`{box note}`), or a box style named for
      them (`{box tip | style:dotted | fill:#efefef}`), with the bold first line as the title where there is one;
      **Choose one by one** for exceptions. Captions of the same shape are grouped the same way (Attach all, Leave all,
      Number them). The result bar counts decisions: "Review the import (3 decisions, 70 items)". `groupBoxes`,
      `boxSignature`, `describeLook`, `applyBoxes`, `presetName` (import-review.js), `groupCaptions` (caption-review.js).
    - **Underlining:** `++underline++`, markdown-it's convention, drawn as `<u>` (markdown-extras.js); `_x_` couldn't be
      it, CommonMark already reads it as emphasis. **This adds syntax** (data contract, "The Markdown"). Format →
      Underline (⌘U, Ctrl+U), a toolbar button, and the context menu's Format ▸ Underline, one entry in the command
      registry (`commands.js`, #163: after Italic); Google underlining (not a link's) comes in as it, from the export
      and from a paste.
    - **The table of contents is left out** (Google's content control and a TOC field alike), with a note: "use
      draft's own". **Links to a heading** become `[text](#slug)` (the anchor as GitHub and Python-Markdown's `toc`
      make it); to a labeled caption, `{ref …}`; to any other bookmark, their text, counted and named.
    - **Pictures at their size in the file:** `width:NN%` of the column they sit in (from `wp:extent` and the
      section's page size, margins, and columns), and, floating with text wrapped, `align:left`/`right` and
      `wrap:yes`. A figure's `width:` may now be a percentage (data contract, additive; the Figure form keeps it as
      written); the preview, print, and HTML export draw it through `data-di-fig-width`, never a style attribute
      (`src/editor/figure-width.js`). Each crop is listed with how much came off each side. A picture framed by a
      one-cell table is a figure (it used to come in as an empty table and a lost picture).
    - **Sections:** checked that a `w:sectPr`'s columns apply to the text before it (they sit at the section's end);
      a test with one column, two, then one again. With the Pages layout (#149, now on main) such a section shows as
      pages. A paragraph starting with a tab no longer becomes code.
    - **Fixed:** comments inside a one-cell table lost their anchors (the cell was read twice).
    - **Title:** a page whose Details title is already filled keeps it; the file's Title stays at the top of the text
      and the review offers it ("Use … as the page's title?"), taken on a click.
    - A second synthetic fixture, `test/fixtures/gdocs-field-guide.docx` (`fieldGuide()`), with the shapes the real
      export showed and invented words.
  - **Paste from Google Docs:** rich text with Google's `docs-internal-guid-` marker becomes Markdown (headings,
    emphasis from the spans' styles, links, lists by `aria-level`, tables, rules, pictures as figures needing alt text),
    and the paste box offers **Formatted** or **Text**. Plain pastes, other pages' HTML, and Sheets cells are as before.
    `src/editor/gdocs-html.js` reads the HTML itself (no DOM, nothing run), and Drive's HTML export too.
  - **A host's own sources:** mountEditor's new `import: { sources: [{ id, label, pick(editor) }] }` adds File items
    after Import a file… (Google Docs…); `pick` returns `{ name, docx }`, `{ name, html }`, or `{ name, markdown }`, and
    it goes through the same import. draft holds no Google credentials; the docs say how a host uses the Picker and
    Drive's export with its own OAuth. The demo has File → Google Docs (sample)….
  - **Round 3, from Randal's second try with a real export (26 Dec 2026):**
    - **The box as the file drew it:** each box group's example in the review is drawn with the file's fill, border,
      and width as a share of the column (`width` on each proposal: a table's `w:tblW`, a paragraph's indents), and
      said in words under it.
    - **A named box style becomes a site preset** (Randal: yes): `presetFrom`, in `window.DRAFT_BOXES`'s shape, handed
      to the host by the `boxes` option's new `save(name, preset)` (data contract, additive); with it, the boxes are
      written `{box name}`; without it, with the name and the look as before.
    - **Figure → Width** offers "As imported (17%)" for a percentage width, which is now the figure's width (not an
      unknown option) and round-trips (`unlisted` on a select field, forms.js).
    - **Underlines** confirmed: `++…++`.
    - **Headers and footers** come in as header and footer blocks (a paragraph's alignment or tab stops, or a table of
      three cells, says the slot; PAGE and NUMPAGES are `{page}` and `{pages}`; a later section's where it changes), and
      the file's paper, margins, first page, and first page number are offered in the review as page settings
      (**Use the file's page setup**; `page` in the import's result, `describePage`).
    - **Centered and right-aligned paragraphs** come in as align blocks (`{align center}` … `{align end}`, the tag from
      #186, on main): one block for each run of the same side, never across a proposed box's edge; the Title and
      Subtitle stay out, left and justified are never written, and centered list items stay a list and are listed in
      the import notes. The line after the import counts the align blocks. Tests in `test/gdocs-round3.test.js`, which
      read what the import writes back through main's `findAligns`.
    - **Citations left as typed:** Leave as typed (Import citations) puts a backslash before the bracket (`\[6]`,
      `\(May 2025)`), which readers never see and the citation finder skips (`maskEscaped`, `leaveEdit`), so it is
      never offered again; Apply works with only those chosen ("Leave 2 as typed"); the dialog reads the style as the
      banner does, so it never says "none" about what the banner counted. The Word import now writes `[6\]` (a bare
      `[`, an escaped `]`), which draws the same and stays findable. The "Import notes" button and its bar go once the
      notes are read and nothing is left to decide.
    - **Comments:** no name asked once one is known ("As Ada · Change"); Resolve closes the thread; Show in the text and
      Tools → Comments… → **Go through them** open the comments bar (`openCommentWalk`): Previous, Next, Reply…,
      Resolve and on to the next, with the count left. The `import` option's `commenters` (`aliases`, name → person id;
      `prefixes`, "XY:" → person id, the prefix stripped) attributes imported comments to the app's people
      (`attributeComment`, people.js).
    - **Tables inside tables:** the outer table kept, the inner one flattened into its cell ("Name: value; …") and
      named; roadmap, Someday: nested tables, and interactive widgets for structured content as plug-ins.
    - **Pages layout** drew imported pictures at their own size (the figures' `width:NN%` rules weren't in its
      stylesheet, as they are in print's): fixed. Laying out a long imported document (about 50 pages) takes under a
      second in headless Chromium; most of it is measuring each block as it is placed.
    - Tests: `test/gdocs-round3.test.js` (synthetic fixtures; `tools/gdocs-fixture.js` gains headers, fields, tab stops,
      alignment, indents, and table widths), and `test/browser/import-round3.check.cjs`.
  - New: `src/editor/import-review.js` (`proposeBoxes`, `boxFor`, `applyBox`, `importNotes`), `src/editor/gdocs-html.js`
    (`googleDocsToMarkdown`, `isGoogleDocsHTML`, `readHTML`), `formatThreads` in docx.js, and `resolveFileMenu`'s
    `importSources`. Synthetic Google-style fixtures from `tools/gdocs-fixture.js` (`test/fixtures/gdocs-adventure.docx`),
    tests in `test/gdocs.test.js`, and a browser check, `test/browser/gdocs-import.check.cjs`.
- **The command palette** (View → Command palette…, ⌘/ or Ctrl+/; roadmap 0.6.1). A small movable dialog near the top:
  a search field and every command the menus hold, menu-only ones and Tools items included, each with its icon, name,
  menu path ("Insert ▸ Break ▸ Page break"), and key. Matching is fuzzy and plain (new pure `src/editor/palette.js`:
  whole name, start, word start, inside a word, initials, letters in order, each with its score), with other words
  from `SYNONYMS` in commands.js ("hr" or "line" finds Horizontal rule, "word" finds Count…). The last eight commands
  used come first (kept in this browser). Up and Down move, Enter runs, Escape closes; a command that can't run now is
  dimmed with the reason. It lists the menus as drawn, so whatever a host turned off (`insert`, `layouts`, `file`,
  `edit`, `tools`) never appears. ⌘/ rather than ⇧⌘P, which Firefox and Edge keep for a private window.
  `test/palette.test.js`, and `test/browser/palette.check.cjs` (open, type, run, recent order).
- **Explain this chip** (roadmap 0.6.1). Resting the pointer on a chip in Tidy view, or the cursor just before it,
  shows one plain sentence above it after a short delay: “Cites Bell 1992, page 94, shown as “Bell 1992, 94”.”,
  “Starts a new section on the same page, in two columns.”, “Comment by Mara Ellison, two replies, urgent.” Built from
  the parsed tag by pure functions, one per kind (new `src/editor/explain.js`: citation, figure, cross-reference, box,
  break, comment, footnote, header and footer, equation, table, and `{access …}`), with no narration (no
  "Click to…"). Screen readers get the same sentence as the chip's description (`aria-description`, and
  `aria-describedby` the tooltip while it shows); Escape hides it. A chip with a sentence drops its browser `title`
  tooltip, so there are never two. Nothing a block reads or writes changes. `test/explain.test.js`, one test per kind.
- **Pages layout: a box in columns goes on in the next column** (Randal, 26 Dec 2026: in a two-column section, a
  `{box …}` that didn't fit went on to the next page, leaving the next column empty). A box that doesn't fit in a
  section with columns is now split there (`overflowPlan`), and may break between columns (`di-flow`, which only the
  drawn pages add), so it goes on in the next column and only from the last column on to the next page; elsewhere a
  box still moves whole to the next page when it fits there, and on paper printed the CSS way boxes still don't split.
  A box's title left alone at the foot goes on with the rest. **Following the cursor in Pages**: the preview follows
  the cursor to the line holding it, so the right column, and the right part of a paragraph split between columns or
  pages (`partAt`); the mark is brief and one at a time (before, Pages' outline stayed on every paragraph followed),
  and is shown even when the line is already in view, as a whole page often is. Scrolling the pages to a paragraph's
  part on a later page brings its start to the top of the text. Demo: `demo/editor/?sample=columns`. Tests:
  `test/pages.test.js`, and `test/browser/pages.check.cjs` (Playwright). Nothing a block reads or writes in a page
  changes.
- **Access conditions: passages for app-defined audiences, with an Access preview bar** (#134, #119; Randal,
  26 Dec 2026, shaped with cms.inator and docs.inator). `{access …}` passages name values of conditions **the app
  declares** (mountEditor's `access: { conditions, defaultCondition, forms, identity, findings }`); nothing is built
  in, and documents never declare conditions. A block, `{access audience:reviewer,editor medium:print}` …
  `{access otherwise}` … `{access end}` (AND across conditions, OR within one); cases, `{access case: …}`, first match
  wins, with `explainMatch` saying which and why; inline, `{access audience:reviewer:"…" | otherwise:"…"}`; and the bare
  form, `{access members}`, only for an explicit `defaultCondition` (a clash with a condition id is reported). One pure
  evaluator (`src/editor/access.js`) for the preview, Print, Pages, export, counts, downloads, `renderArticle(text,
  { access, conditions })`, and `printDocument`. **Fails closed:** a passage with any problem (syntax, an unknown
  condition or value, a form the app doesn't accept, a missing context condition with no declared default, a near
  miss such as `{Access …}` or an invisible character) is left out for every reader, never replaced by its otherwise
  part, and reported with a location and a stable `code`; Print, Export → HTML, and Download this copy refuse while
  one remains, and saving the exact source still works. A reader context is a set of values per condition. **`conceal`**
  on a value (`authors`, `comments`, `versions`, `running`, `front-matter`, `field:<name>`), combined restrictively,
  replaces the built-in reviewer copy; an unknown kind is an error. In the editor: **the Access bar** over the preview
  (one dropdown per condition, not saved, with a note that a view isn't access control); chips that name the condition
  and values, with `explainAccess` sentences, opened in place; **Insert → Access…** (only the app's `forms`, through
  `commands.js`; `insert: { access: false }`); **Tools → Check what this copy reveals…** (`src/editor/reveals.js`:
  the bar's copy, the app's `identity` terms and `findings`, self-citations flagged and never removed, findings bound
  to the text revision so stale ones are dropped); **File → Download this copy (.md)**; Find's **This copy**; Export →
  **Markdown, the exact source**; `editor.access`, `editor.accessText(context)`, and `editor.checkReveals()`.
  Earlier spellings (`{anonymous …}`, `{only …}`) stay problems with a one-click rewrite. **Shared cases:**
  `test/fixtures/access-cases.json` with `docs/access-cases.md`, runnable by any host. The demo's `?sample=access`
  (audience and medium at once) replaces `?sample=anonymous`. #134's unreleased `audiences`, `anonymity`,
  `access.groups`, `access.acceptEarlier`, `insert.anonymous`, View → Audience, and the `audience.js` and
  `anonymity.js` exports are gone, with no compatibility. Kept from #134: the parser, its fail-closed checks, and all
  nine leak fixes, with their tests. Data contract: "Access conditions (next version)", additive. **Also:** a context
  menu opened with Shift+F10 is no longer closed by the text box's own scroll to the caret a moment later.

## 0.6.0 · 2026-12-26 · Writing Together

**Upgrading:** everything is additive, but a few pages can look different. A heading `#` or `##` after a floated
figure or box now starts below it (the new document setting `layout.clear_at`, default 2; set 0 for never, or 3 for
what boxes did before); add `.di-break-wrap, .di-clear { clear: both; }` to the site's CSS. Footnotes whose labels
made the same id (`[^a.b]` and `[^a-b]`) now get `-2`, `-3`, … ids; others keep theirs. The Cite block replaces a
stray second `cue:` instead of writing two. **Comments** are never published: a page may now carry `{comment …}` tags
and a `{comment threads}` … `{comment end}` block at its end, so a host that renders pages without `renderArticle`
(which strips them by default) must run `stripComments` first, and may check its output with `assertNoComments`. The
editor now takes ⌘\ and ⌥⌘1 to ⌥⌘4 (Ctrl+\, Ctrl+Alt+1 to 4) for the arrangement; a host that uses those keys can pass
`layoutKeys: false`. Boxes are spaced a little more roomily (padding `1em 1.25em`, was `.85rem 1.1rem`, and floated
boxes keep 1.25rem from the text): a site that copied `BOX_CSS` or styles `.di-box` itself may want to update. **Pages
layout** is offered by default (View → Layout: Web or Pages); the new `pageView` option ({ default, offer }) chooses
which the editor starts with and offers. Documents may now carry a `page` group of settings (paper size, margins, six
header and footer slots, first pages, and numbering) and `{header …}` … `{header end}` and `{footer …}` … `{footer
end}` blocks in the text, which `renderArticle` turns into `<template class="di-slot">` elements; a host with its own
renderer should know them before writers use them, or their lines show as text. One change of precedence for print: a
document's own `page.size` and margins now beat the host's `page` print option (`auto` and empty margins still leave
it to the option). The menubar now reads File, Edit, View, Format, Insert, Tools (Format before Insert), and a
person's toolbar layout is kept in `localStorage` (`draft-inator:toolbar`) unless the host passes the new
`toolbarStore` option. With versions on, File gains Revert and a Revert button sits beside Save (the new `file.revert`
option, `false` to take it out). See docs/data-contract.md, whose additions since 0.5.0 are labeled 0.6.0.

Writing with others, and for a page: **comments** on a stretch of text, with replies, resolving, avatars, and urgent
flags, never published; **Tools → Count**, word and other limits, and a **live limit meter**; an **Edit menu**, a
movable **Find window**, an inator-style **Versions list** with **Recently deleted**, and **Revert** to the last save
or a named version; **Compare versions** and **Who wrote what**; the **merge view** when two saves meet; **`{box}`**
borders and **`{break wrap}`** to stop wrapping; **live JavaScript figures** (`js:<name>`) and **one Figure dialog**
for images and live figures, with a license menu; **printing and PDF as a paper**; a **Pages layout** with headers and
footers, page numbers, and a Page tab in Document settings; **movable and resizable dialogs**; **the toolbar and menus
from one command registry**, Format before Insert, rows that wrap on small screens, and **Customize toolbar**; **keys
for the arrangement** (⌘\ for Write only and back, ⌥⌘1–4); a **reworked Box dialog** with a Padding field; **drag
chips**, **footnote chips**, and a **right-click menu** in the text (with Stop wrapping here after a floated figure or
box); **cue suggestions**, which keep a writer's own cue, with a Cue field; **host options and events** for embedding
(`insert`, `layouts`, and the `input` and `selection` events); **document settings** (placement of figures, tables,
and footnotes, citation styles, and bundles, in a tabbed dialog), Word import with figure captions, the demo's **look
switch**, and **bin/serve** by pull request number.

- **The text pane's focus ring stays keyboard-only** (Randal, 26 Dec 2026, Safari, Tidy view: a thick blue border round
  the whole text pane). Once the keyboard had put the ring on the text, a click in the text left it on (focus was
  already there, so nothing took it off); and a key used to leave the window (⌘Tab, ⌘⇧4 for a screenshot) counted
  when the browser gave focus back to the text on return. A pointer pressed in the text now takes the ring off, and
  leaving the window forgets the keys. None of the mouse's other ways back to the text brought it (dialogs closed,
  moved, or resized; the context menu; Find; chips dragged or clicked; comment threads; Arrangement; Pages):
  `test/browser/focus-ring.check.cjs` now covers each, in Chromium and WebKit, and File → Open…'s Bring in dialog.
- **Stop wrapping in the context menu.** Insert ▸ Break ▸ has it beside Page, Column, and Section (#163), and with the
  caret just after a floated figure or box (only there) the menu offers **Stop wrapping here** at the top, beside
  Insert ▸. New `afterFloat(text, at, floatEnds)` in `breaks.js`. Nothing a block reads or writes in a page changes.
- **Revert** (Randal, 26 Dec 2026: "We have a big Save. There should be Revert, as a button and in the File menu").
  **File → Revert to last save**, and a quiet **Revert** button beside Save, go back to the newest *saved* version (a
  plain Save or a named one); **File → Revert to a named version ▸** lists the five newest named versions, then
  More… (Versions…). Each asks first ("Revert to the version saved at 2:32 PM? Your changes since then are kept as a
  version you can go back to."; another day, "saved on Dec 24, 6:46 PM", as the Versions list writes dates),
  keeps the current text as a version (reason `before-revert`, never pruned), then restores the target as Restore
  does: one Undo step, and a `restored` version (reason `revert`). Dimmed when there is nothing
  to go back to or the text already matches it. On whenever versions are on (a host's store too, with
  `file.save: false`); absent without them; the new `file.revert` option (`false` takes it out; a function replaces
  it). The design choice ("last save" versus Randal's "last named save") is in `docs/versions-and-save.md`, "Revert".
  New module `revert.js` (pure); `VERSION_REASONS` gains `before-revert` and `revert`; `prunable` keeps what a Revert
  kept. Tests: `test/revert.test.js`, and `test/browser/revert.check.cjs` (Playwright). Nothing a block reads or
  writes in a page changes.
  - **A dialog's buttons: no focus ring after the mouse, and one ring over the border from the keyboard** (Randal,
    26 Dec 2026, Safari: Revert's confirm, opened with the mouse, showed a thick ring a gap outside Cancel's border,
    doubled). Every dialog's buttons shared it; they now get the selects' keyboard-only ring (`di-ring`, #150).
    Times have no padded hour ("6:46 PM", not "06:46 PM"): `whenLabel` and the Versions list share a new `timeLabel`.
    Checked in `test/browser/focus-ring.check.cjs` (Chromium and WebKit).

- **The toolbar and menus come from one definition** (Randal, 26 Dec 2026: the Insert menu didn't match the insert
  row's order and separators, nor the Format menu the format buttons; "Can we make this happen automatically without
  you constantly having to repair it?"). New pure `src/editor/commands.js`: each Format and Insert command defined
  once (`COMMAND_DEFS`: label, button name, icon or glyph, key), and one `LAYOUT` of groups per family, each command
  marked with the surfaces it's on (row, menu, context). The Format and Insert menus, both rows of buttons, the
  shortcut keys, and the context menu's Format ▸ and Insert ▸ (#145) are all drawn from it, so where a command is on
  two of them its order and group are the same. Host commands plug into a `host` group (`createCommandRegistry`'s
  `define`; #129's toolbar items, not yet merged, can use it). The `data-cmd` names are unchanged.
  - **The menubar reads File, Edit, View, Format, Insert, Tools**: Format before Insert, as its row comes first.
  - **Menus now match the rows**: Format is Heading 1–3 | Bold … Subscript | Link, Code, Code block | Bulleted list,
    Numbered list, Quote (the format row gains the same dividers, Heading in a group of its own). Insert keeps
    Equation, Figure, Table | Footnote, Citation, Cross-reference, Comment | Horizontal rule, Break ▸, Header or footer ▸
    (Pages layout, #149, now in the registry as a menu-only submenu), Box | Edit
    (Comment… joins its button's group, as #143 put the button). The context
    menu's submenus follow the same order (they were Citation-first and Strikethrough-first), and its Break ▸ gains
    Stop wrapping, as the menubar's has.
  - **A guard test** (`test/commands.test.js`) fails if the Format or Insert menu disagrees with the rows in order or
    groups for commands on both (`compareSurfaces`), for every combination of the `insert` option, or if editor.js
    writes a Format or Insert item or button by hand; `test/browser/toolbar.check.cjs` compares the menus and rows as
    drawn. docs/editor.md, "Commands and the toolbar", says how to add a command once.
- **The toolbar wraps on small screens** instead of scrolling sideways. Under 40rem each row used to scroll, which hid
  Box (#146's labeled button) off the right edge; it was there all along at wider widths. Now a row wraps at its
  group dividers, never inside a group, and a divider is never drawn at the start of a line (the row's frame clips
  it). A group wider than a whole line (Footnote, Citation, Cross-ref, Comment at 400 px) wraps inside itself rather
  than being cut off. Checked at 1280, 900, 600, and 400 px: every button in view; at 400 px the rows take two and four
  lines, so no overflow "…" menu is needed.
- **Customize the toolbar** (View → Toolbar ▸ → Customize…; "Toolbar buttons" is now Toolbar ▸ → Show buttons). Each
  row is a disclosure (Format open, the others closed) whose summary says "11 shown, 3 hidden". Inside, a line per
  command the row can hold (menu-only ones too, such as Heading 1 or Code block), each with a grip and a checkbox, and
  a "──── divider" line for each divider. Then Add divider and Restore defaults (per row), Cancel, and Save. After
  Randal's review ("The arrow keys in my experience are SO annoying. We should be able to drag them around"):
  - **Drag first.** Drag a line by its grip (⠿), with a drop line where it will land; pointer events, so a finger
    works too, and the list scrolls near its edges. The Move up and Move down buttons are gone. From the keyboard, the
    usual sortable-list pattern: on a grip, Space picks the line up, the arrow keys (Home, End) move it, Space drops
    it, Escape puts it back, each step announced.
  - **Dividers are yours.** By default they sit between the layout's groups; add one with Add divider, move it like
    any line, and remove it with its × (shown on hover or focus) or by dragging it out of the list. A row wraps at its
    dividers when narrow. The stored layout keeps them as `'|'`: `{ format: ['heading', '|', 'bold', …], insert: […] }`
    (`TOOLBAR_DIVIDER`, `tidyDividers`, `layoutList` in `commands.js`).
  - **The checkboxes** are the editor's own (accent color, 1rem), and their focus ring goes round the whole line,
    only from the keyboard, as the radios' does (before, a square ring sat offset from the rounded box and was clipped).
  - Kept per person across documents in `localStorage` (`draft-inator:toolbar`), or by the host through the new
    `toolbarStore` option (`{ get(), set(layout | null) }`); saving the defaults stores nothing. The menus never
    change. New `src/editor/toolbar-dialog.js`, its list logic Node-tested (`test/toolbar-dialog.test.js`).

- **Pages layout, with headers and footers** (Randal: "the right-hand side could already display something like a PDF
  preview … We need some UI around headers and footers: page numbers, page counts (considering sections) … six
  segments"). View → Layout → **Pages** shows the preview as pages of the paper's size, as they print, laid out in the
  browser by `src/editor/paginate.js` (lines split, never inside a word; lists, quotes, boxes, notes, and tables split
  between parts, table headers repeated; headings kept with what follows; page and section breaks, continuous sections,
  odd and even starts with a blank page between, and columns balanced across a page break), on idle after typing, in
  steps that give way to typing; **Web** is the preview as before. The app chooses which it starts with and offers
  (`pageView: { default, offer }`; `editor.pageView`); never saved in the page. New document settings, the `page`
  group: paper size, margins, six header and footer slots (upper and lower; left, center, and right), each a template
  with `{page}`, `{pages}`, `{section}`, `{section-page}`, `{section-pages}`, `{title}`, `{date}`, and `{author}`; the
  first page (same, no header, or blank); and numbering (first number, from which section, restart at each section).
  The defaults are how printing was. A section sets its own slots with blocks in the text, `{header right}` … `{header
  end}` and `{footer …}` … `{footer end}`, its words ordinary prose (Grammarly sees them), never drawn in the text,
  inherited by the sections after it until one sets its own; a continuous section's take over from its next page
  (Word's rule). Document settings' Page tab (#131's tabbed dialog; `page-settings.js`): paper; a small page, to
  scale, with six buttons where the headers and footers print and its margins drawn as dashed lines; the chosen
  place's editor beside it; first pages; Page numbers in a disclosure. Clicking a header or footer in Pages opens it.
  File → Print… prints the drawn pages in Pages layout, and whenever headers, footers, or numbering are the document's
  own (so Firefox and Safari print them too, and restarts work); otherwise as before, with the six slots as `@page`
  margin boxes (`printCSS`, `printHTML`, `pageBoxCSS`; a section's title and blocks by named pages). New modules:
  `pages.js` (pure), `paginate.js`, `page-settings.js`; new exports `paperClass` and `runningTitle` (print.js) and
  `LENGTH` (document.js). Paged.js was tried first and set aside: it injects `<style>` elements, which the editor's
  strict CSP refuses (it fails to start), and is about 1 MB with its polyfills. Tests: `test/pages.test.js`, and
  `test/browser/pages.check.cjs` (Playwright). Changes what the editor reads in a page (the `page` settings, the
  header and footer blocks), recorded in the data contract.
  - **After Randal's review** (25 and 26 Dec 2026):
    - **Headers, footers, and margins on a small page.** The Page tab's small page has six buttons where the headers
      and footers print (each a hint of what it says, the chosen one highlighted). Choosing one reveals its editor
      beside the page, with room to work: its text, the tokens (a click keeps the cursor in the text), how it reads on
      page 2, a note when the section being written in has a block of its own, and **Edit for this section in the
      text**, which goes to that block (its text selected) or writes one at the section's start from the setting's
      text, keeping what was changed in the dialog. Simple text and tokens stay settings; richer content is written
      in the text, with the full editor and Grammarly. Clicking a header or footer in Pages opens the tab at that slot,
      for that page's section. The margins are drawn to scale as dashed lines on the small page; a margin clicked (the
      side strips, or the marks on the top and bottom lines) reveals them in the same place: four sides with units,
      the paper's own as placeholders, and **Same on all sides**; the small page follows as they're typed. No margins
      disclosure (Randal: "real estate is expensive").
    - **Cosmetic fixes** (Randal, 26 Dec 2026). Each margin control shows an arrow for the direction it sets, visible at
      rest and stronger on hover and focus: ↔ in the side strips (which had been invisible), ↕ on the top and bottom
      dashed lines (the small empty squares at the left beside the header and footer rows). The long help text
      beside the small page is now "Choose a place on the page." The caption under the small page stays on one line,
      cut short with an ellipsis, the whole of it on hover.
    - **Section first pages.** `{break section | first_page:same|no_header|blank}`, a short option on the break (the
      Break dialog has it too), and the document setting `page.section_first_page` ("Section first pages": same or no
      header). Later sections keep a break's rule, as they keep slots, until another sets one. A document that uses
      either prints the drawn pages. The marker carries `data-di-first-page` (data contract). Break option names may
      now hold an underscore.
    - **Mastheads, images, and formatting in header and footer blocks** (Randal's test: an icon, then the title in big
      type, then a small subtitle). A block's text draws `**strong**` and `*emphasis*`; a block whose first line starts
      with an image (`![Example Press](mark.svg)`, then `**Example Press**`, then a line) lays out as a masthead: the
      image on the left, vertically centered, as tall as the title and lines beside it, the title large and the rest
      small (`slotMarkup`). An ordinary `<img>`, under the page's `img-src` policy, so an SVG prints as vector; by the
      host's `imageURL`, else site paths and http(s) only. Plain blocks are drawn exactly as before. The demo's
      `?sample=pages` has one, with a synthetic drawn mark (`demo/editor/example-press-mark.svg`), and its second
      section leaves the header off its first page.
    - **Insert → Header or footer** (where Pages layout is offered) writes a block at the cursor.
    - New exports: `slotMarkup`, `slotsOff`, and `FIRST_PAGES` (pages.js), `FIRST_PAGE_CHOICES` (breaks.js), and
      `lengthMM` (page-settings.js). Tests: section first pages, mastheads, and the `first_page:` round trip (a second
      pass changes nothing); the browser check adds the masthead's layout (icon height ≈ text block height), the small
      page and its revealed editor, margins, Edit for this section in the text, and Insert → Header or footer.
- **Comments** (Randal, 24–25 Dec 2026: "we are clearly missing a comment tag … leave a note for the next person …
  this user and subsequent users could go back and forth"). Notes on a stretch of text, with replies, resolved and
  reopened, never published. In the text: `{comment id:k3x9}` … `{comment end | id:k3x9}` around the words, or
  `{comment point | id:…}`, paired by id so comments may cross, cover the same words, and run across paragraphs and
  boxes; the threads as JSON (messages with author, time, and Markdown text; who resolved and when) in one
  `{comment threads}` … `{comment end}` block at the end. The editor keeps that block out of the text box and Tidy
  view (only the comment dialogs change it) and puts it back byte for byte. **Insert → Comment…** (⌘⌥M, Ctrl+Alt+M),
  a thread dialog (Reply, Resolve or Reopen, Delete thread), and **Tools → Comments…** (also the status line's
  "3 comments": filter, Show resolved, Copy report); dialogs move by their headings. Highlighted in the preview and in
  Tidy view, in the editor only. `renderArticle` strips comments by default and throws `CommentLeakError` if anything
  would leak; an HTML export is checked the same way. `merge3` merges the threads as data: concurrent replies are
  both kept, in time order. `mode: 'comment'` opens the editor comment-only; `comments: false` turns comments off.
  `editor.comments()`, `editor.openComments()`. New modules `src/editor/comments.js` (pure: `findComments`,
  `stripComments`, `assertNoComments`, `addComment`, `replyTo`, `setResolved`, `deleteThread`, `mergeStores`, …) and
  `src/editor/comments-dialog.js`; `tidySource` gains `marks` and `setReadOnly`. The demo's **`?sample=comments`**.
  Additive to the data contract ("Comments"); it adds a tag to the tag-language proposal (#132), for Randal's
  decision. Tests in `test/comments.test.js` and `test/browser/comments.check.cjs`.
  - **From Randal's review (25 Dec 2026):**
    - **People's pictures.** A small round avatar beside each author's name, in a thread and in the Comments list. Hosts
      pass people through a new `people` option (`{ [idOrName]: { name, avatar, initials, color, kind } }`, or a
      function given `{ id, name, kind }`) or `window.DRAFT_PEOPLE`; the `actor` option may carry the same fields.
      Pictures are `<img>`s with the host's address (allow it in `img-src`); without one, initials on a color worked
      out from the name; a model (`kind: 'model'`) is square-cornered with a mark. New module `src/editor/people.js`.
      Nothing about people is written into the page. The demo's `?sample=comments` passes drawn, generic avatars for
      Mara Ellison, Jun Park, and Ada Quinn (`demo/editor/avatars/`), and a review bot's message shows a model's.
    - **Messages show a little Markdown:** emphasis, strong, inline code, http(s) links (`rel="noopener noreferrer"`),
      line breaks, and paragraphs, read by `parseMessage` and built as DOM nodes (`messageNodes`), never `innerHTML`.
      Everything else, HTML and `javascript:` links included, shows as text.
    - **Urgent:** a quiet flag toggle, Mark urgent, in the new-comment and thread dialogs, stored as
      `tags: ["urgent"]` in the thread's JSON (other tags kept as written; tags merge as a set). Urgent threads are
      flagged in the list, on their highlight, and on their Tidy chip; the list has Urgent only. `setTag`, `URGENT`.
      String lists in the threads are written `["a", "b"]`.
    - A **Comment** button in the insert row (with Footnote, Citation, and Cross-ref), and icons for Insert →
      Comment… and Tools → Comments….
    - **Show resolved** is a toggle button (`aria-pressed`), like Copy report. The yellow bar beside it was the
      Show resolved label borrowing `di-check`, the class forms.js uses for a "check before saving" field; gone.
    - The help text under "Your comment", and similar lines in the other comment dialogs, are cut.
    - Comment boxes follow View → Grammarly, as the text does (`data-gramm` and the like set to `false` unless it's on).
    - The comment dialogs are made movable by `watchDialogs` (#106), like every other dialog, so they remember their
      place for the session; the stopgap `movableDialog` is gone.
  - **Randal's review (26 Dec 2026).**
    - **View → Show resolved comments**, off by default and kept for the session: resolved threads aren't highlighted
      in the preview or Tidy view, and their Tidy chips are very muted. The Comments list's Show resolved follows it.
    - **View → Show comments in preview**, on by default and kept for the session: off, the preview shows no comment
      highlights at all. It is the preview's only: in Tidy view the chips show where comments' tags are.
    - **Compare versions, Who wrote what, and the Versions panel** no longer show the `{comment threads}` JSON: they
      compare the text without it and list what happened to the threads in words ("Comment k3x9: Jun Park replied",
      "Comment r2d5 resolved by Ada Quinn", "New comment by Mara Ellison on “masks were carved”"), diffed by thread
      and message. Anchors show as small chips. New in comments.js: `storeless`, `threadChanges`,
      `threadChangesText`, `anchorChip`; in diff-view.js: `commentChipNodes`, `renderThreadChanges`;
      `compareSummary` takes `comments`.
    - **Context menu:** Comment… on a selection, and Open comment thread inside a highlighted stretch, added through
      `contextItems`.

- **The Box dialog, reworked like the Figure dialog** (Randal's review, 26 Dec 2026). Changes the dialog and how a box
  is spaced; nothing a block reads or writes (`padding:` and its words were already in the grammar).
  - Preset, Title, and Label at the top, always in view (Label was at the bottom).
  - **Border & fill** (border, border style, border color, fill) and **Layout** (width, float, align, and a new
    **Padding** field) are the shared disclosures, closed by default, with one-line summaries ("thin solid sky, fill
    sky"; "Floats right, 40% wide, normal padding").
  - **Padding**: None, Tight, Normal, Roomy (`padding:none`, `small`, `medium`, `large`), or a custom length.
  - The narrating help lines are gone: hints are hover titles and placeholders, and what a preset gives is a muted
    "Default: the preset's …" in the field.
  - Two panels when wide (form left; Preview and What it writes right), stacked when narrow; the buttons stay in view.
  - **Spacing**: padding in `em`, a little roomier by default (`1em 1.25em`, was `.85rem 1.1rem`; `small` and `large`
    likewise); a floated box keeps 1.25rem from the text beside and below it, like a box that doesn't float; titles a
    touch further from the text. The dialog's preview now uses the page's margins and draws the title in capitals.
  - Fixes: a custom value's input showed even when its select wasn't on Other… (a dialog rule's `display: block` beat
    `hidden`); the dialog's field ids (`di-box-1-title`) could collide with a box's own title id in the preview, so a
    label could point at the wrong element. New exports: `BOX_TOP_FIELDS`, `BOX_GROUPS`, `PADDINGS`,
    `boxBorderSummary`, `boxLayoutSummary` (`box-dialog.js`). Tests: `test/box-dialog.test.js`; the browser check
    `test/browser/box.check.cjs` covers the layout, Padding, and the stacked dialog.

- **Keys for View → Arrangement** (Randal, 25 Dec 2026: "I want some keystroke shortcuts to switch between
  side-by-side and edit-only… mostly in Tidy view with the preview at the side"). ⌘\ (Ctrl+\) goes to Write only
  and back to the last two-pane arrangement (from Stacked, back to Stacked; from Preview only, to Write only, then the
  two panes used before), also in View → Arrangement as **Show or hide the preview**; ⌥⌘1 to ⌥⌘4 (Ctrl+Alt+1 to 4)
  choose Side by side, Stacked, Write only, or Preview only. The menu shows each key. They keep to `layouts`, leave
  AltGr alone, announce the change ("Write only."), and are remembered as before; the new `layoutKeys: false` turns
  them off. Pure parts in `src/editor/offered.js` (`layoutShortcut`, `toggleLayout`, `toggleLabel`,
  `layoutKeyNames`); `test/browser/arrangement-keys.check.cjs`; the demo takes `?layouts=` and `?layoutkeys=off`.
  The layout announcement no longer starts with "Layout:".
- **Every dialog can be resized** (Randal, 25 Dec 2026: "all dialogs should be resizable so users can get a little
  more space on a large screen"). The movable-dialogs hook (`watchDialogs`, floating.js) now also gives every dialog,
  and the Find window, a grip in its bottom-right corner and resizable right and bottom edges, with pointer events;
  from the keyboard, the grip's arrow keys resize it (Shift for 50 pixels) and the new size is said. It stays between
  280 by 160 pixels and the window; its size is remembered for the session beside its place; a double-click on the
  grip, or Enter on it, puts back its usual size. Its heading and buttons stay in view while the middle scrolls, at
  any size (in dialogs that scrolled as a whole, such as Citation and Box, they used to scroll away). Columns follow
  the dialog's width: the Figure dialog's two panels and Document settings' example as before, and the Equation and
  Table dialogs' pairs stacked when narrow. Pure tests for clamping, keys,
  edges, and the remembered size (test/dialogs.test.js); a browser check (test/browser/resize.check.cjs), passing in
  Chromium and WebKit. Nothing a block reads or writes changes.
- **Document settings: placement, citations, and bundles** (Randal, 24 Dec 2026; for scientific papers in
  docs.inator; the plan is `docs/document-settings.md`). Additive to the `document:` key and `DRAFT_DOCUMENT` (data
  contract); with no settings every page looks exactly as before.
  - **Placement**: figures and tables inline, at the end of their section, or at the end (with "[Figure 2 about here]"
    or a thumbnail where each was); footnotes at the end, at the end of the section that first refers to each, or
    inline after the paragraph that does, keeping one numbering, or **at the foot of each page** (`page_foot`, Randal's
    answer: one footnote setting), which a typesetter can do from `numberDocument(…).placement`; browsers can't (no
    `float: footnote`), so the preview and print draw them at the end of their section, with a screen-only line saying
    so (`di-notes-page-foot`, `.di-notes-said`, `PAGE_FOOT_WORDS`). **The order at the end** (references, notes, tables,
    figures, and appendices: the text from its first "Appendix" heading) and **a new page before** any of them, shown
    in the preview as the dashed marker `{break page}` draws. Numbers never change with placement.
  - **For servers**: `numberDocument(body, settings)` now also returns `footnotes` and `placement` (sections,
    appendices, each figure, table, and footnote's place, and the end in order); `placeFootnotesHTML` (new pure
    `src/editor/placement.js`) moves a renderer's footnote list (Python-Markdown's, marked's, or markdown-it's).
  - **Citations**: the style (any citation.inator 0.6.2 formats: APA, Chicago author–date, Harvard, MLA, Vancouver,
    its default, or the site's) and what the list is called, passed to its compiler (`citationOptions`). Note-style
    citations and a sort order of one's own wait on citation.inator.
  - **Bundles**: "APA 7" and "Chicago (author–date)" (`bundle: apa-7`) set a group of settings at once, as a starting
    point, never a claim of compliance. Anything written beside a bundle wins; a bundle at a stronger layer, or `none`,
    replaces a weaker one. The first version's `web`, `manuscript`, and `letter` profiles are dropped in favor of
    bundles (Randal).
  - **The dialog: tabs on the left, settings on the right** (Randal, 25 Dec 2026: "The document settings are now
    getting complicated and need disclosures. And possibly more breathing room. Perhaps a set of tabs on the left and
    the settings on the right."). Wider (`min(56rem, 100vw − 32px)`), with seven tabs: General, Numbering,
    Placement, Citations, What counts (the word count and limits from main), Layout (#146's `layout.clear_at`), and
    Page. Page says "Nothing to set here yet": a setting with `group: 'page'` (the paged preview) fills it with no
    change to the dialog (`DOCUMENT_TABS`). A tab list with the arrow keys, Home, and End; the last
    tab remembered for the session; across the top in a window under 40rem. Common settings first, rare ones in a
    disclosure, closed by default, with a one-line summary ("More numbering options", "More placement options", "More
    citation options", "Other limits"), its state remembered for the session: a new shared helper,
    `src/editor/disclosure.js` (`makeDisclosure`), styled like #130's Figure dialog disclosures. No more "From:
    built-in" under every setting: a quiet badge only when a value isn't built in ("Set by the site", "Set in this
    document", "From APA 7"; `sourceBadge`), with **Reset**, whose name and hover say what it goes back to. Help is
    shorter, and long help is on hover (still read as the control's description). Cancel and Save stay at the foot;
    only the settings scroll. The end
    order has Move up and Move down buttons, and new pages are checkboxes. Still a plain `<dialog>` with an
    `aria-labelledby` heading, so `watchDialogs` makes it movable. Fixed on the way: the bundle's line and the bundle
    select shared an id, which left the select without a name. A browser check,
    `test/browser/doc-settings.check.cjs` (tabs, keys, disclosure state, badges, the footer in view at 900×640, and
    the narrow layout; and now no narration, the examples, the customized bundle and its restore and save, and the
    filled tab).
  - **After Randal's review of the dialog** ("you talking out loud"): no line under the title without a bundle; with
    one, a compact "APA 7" or "APA 7 (customized) · figures inline" (`bundleLineText`), kept because Start from is
    only on General. No footer saying where Save keeps the settings (only a body-only host's "Kept when the page is
    saved.", or that a site doesn't keep them), and the other sentences that narrated the dialog are gone. The "Reads
    as" box at the foot is replaced by **a live example beside the settings** on Numbering ("see Eq. 1", "(1)",
    "Figure 1."), Placement (what each section holds and what collects at the end; `tabExample`), Citations (one
    citation and its entry as citation.inator formats them in the chosen style; `bridge.citeSample`), and What counts
    (the count). **A changed bundle reads "APA 7 (customized)"** in Start from (`bundleChoiceLabel`), never None; the
    front matter keeps `bundle: apa-7` with the changes. Choosing "APA 7" again puts its values back after a confirm
    that names how many changes it undoes, replacing "Use the bundle's values again". **The selected tab** is filled
    across its row with a tint of the look's accent, with no stripe or box; the focus ring shows only for keyboard
    focus, inside the fill.
  - Tests: `test/placement.test.js` (resolving with bundles and overrides, the summary, placement in numbering and in
    the preview's HTML, byte-identical HTML with the defaults, round trips with unknown keys kept).
- **Footnote ids no longer collide** (a fix that changes the output HTML, approved by Randal, 25 Dec 2026; reported by
  contamination). A note's id was its label with every other character made `-`, so `[^a.b]` and `[^a-b]`, or
  `[^café]` and `[^cafè]`, both became `fn:a-b` (or `fn:caf-`), and the second note's references and back-links went
  to the first. The note used first keeps the readable id; the next ones add `-2`, `-3`, … in order of first use, and
  every reference (`fnref:…`) and back-link uses the note's own id (markdown-extras.js). Labels that don't collide keep
  the ids they had. Recorded in docs/data-contract.md, "The Markdown".
- **Five small fixes reported by contamination** (25 Dec 2026; none changes what a block reads or writes).
  - **Backticks in different table cells no longer make a code span.** In ``| a ` | {ref eq:one} and $y$ | b ` |``,
    `codeRanges` (code.js) took the middle cell for code, so `numberDocument` missed the reference and `renderArticle`
    left `{ref eq:one}` and `$y$` as typed. In a pipe table (the rows findTables reads as one), each row is now split
    into cells at every unescaped `|`, as GFM does before it reads a cell, and code spans are found in each cell
    alone; still linear time (#100, #103). Code spans over line breaks outside tables are found as before.
  - **The Superscript and Subscript buttons are named for what they show**, "x², Superscript" and "x₂, Subscript"
    (WCAG 2.5.3, Label in Name), as the Equation palette's keys are (`keyName`). B, I, S, and H were already named
    Bold, Italic, Strikethrough, and Heading, which start with their letter.
  - **The Page break button is named "Page break"**; its hint (Insert, then Break, has column and section breaks) is
    in its tooltip only.
  - **The Equation dialog's preview ("How it reads") is reached by Tab** in WebKit too (`tabindex="0"`,
    `role="group"`): the arrow keys scroll a long equation, with a focus ring from the keyboard only. Checked in WebKit
    and Chromium (`test/browser/toolbar-names.check.cjs`).
  - **docs/editor.md, Printing and PDF:** Firefox ignores `{break column}` (it doesn't support CSS
    `break-before: column`); column breaks work in Chromium and Safari, and will in the drawn pages once #149 lands.

- **The Figure dialog's selects look clean in Safari** (a fix; Randal, 25 Dec 2026, from a screenshot of "What it
  draws" in Safari, its menu open over a select that looked doubled). Safari and Chromium both match `:focus-visible`
  when a select is clicked, so every dialog select drew a thick focus ring a pixel outside its border as the browser's
  own menu opened over it. A dialog select now has one border, no ring after a click, and from the keyboard one ring
  laid over its border (editor.js marks a select focused from the keyboard, as it does the text pane). With only one
  renderer on the page, a live figure names it in plain text, "Draws: Wave", its `js:` name small and muted beside it,
  in place of a select with one choice; two or more are still a select (`rendererChoice`). The Figure dialog's labels
  are short ("Alt text", "Credit", "License", "Source", "Label"), each explanation now the field's placeholder and
  hover title (`shortLabels`); the Figure block's own labels in Sveltia are unchanged. Checked in WebKit and Chromium.
- **Live figures ("trusted JS figures")**, Randal's top priority, for contamination and then docs.inator. A figure's
  source may be `js:<name>`, a renderer the host registered, with its typed settings as ordinary options in the same
  tag: `{figure js:wave | label:fig:wave | alt:"…" | caption:"…" | amplitude:.60 | frequency:2 | color:blue}`.
  Alt text, caption, credit, license, source, alignment, width, wrap, and `fig:` labels mean what they mean for an
  image, and images and live figures share one numbering and `{ref fig:…}`. Only registered code runs; the text never
  carries code (docs/editor.md, "Live figures", says where the boundary is).
  - Hosts register renderers with mountEditor's `figures: { renderers }` or `window.DraftFigures.register(name, r)`
    (forms.js). A renderer has a `label`, a typed `params` schema (number, integer, string, enum, boolean, with min,
    max, step, choices, default, required, label, and help), `render(params, { el, theme, signal, width })`, and
    optionally `toSVG`, `fingerprint`, and `validate`.
  - Round trips: every option is kept in order with its exact text; numbers keep their spelling (`.60`, `1e-3`, `-0`);
    editing one setting changes only that option, spacing included. Contamination's figure line round-trips byte for
    byte. Unknown settings are reported as errors and never dropped. The Figure block now writes a `js:` source bare.
  - The preview draws live figures asynchronously, keeps drawings by their settings, cancels drawings no longer
    needed, and shows an accessible error for a renderer that fails or takes too long (`figures.timeout`, 10 seconds),
    or for settings with problems (counted in the status line's "to fix"). Without the renderer: the host's saved SVG
    (`figures.staticSVG`), else the alt text, caption, and "Needs js:name".
  - **One Figure dialog for images and live figures** (Randal's review): once a renderer is registered, Insert →
    Figure… and Edit open it with **Image** or **Live figure** at the top, a segmented control; switching keeps alt
    text, caption, credit, license, source, label, and layout, and switching back brings back the other kind's path or
    settings. A live figure has a renderer picker, a form drawn from the schema (typed inputs with ranges and help,
    selects for choices), and the figure drawn as settings change. There is no separate Insert → Live figure… (the
    `live-figure` command stays, for a host's button). Built like the other dialogs, so the movable-dialogs hook (#106)
    picks it up.
  - **A dialog layout that holds up**: the drawing on top, or beside the form only when there is room (a container
    query); the form in one column that scrolls; the buttons always in view (checked at 900 pixels tall). **Settings**
    and **Layout** (align, width, wrap) are disclosures with a one-line summary when closed ("amplitude .60,
    frequency 2, color blue"): Layout closed by default, Settings open when inserting and closed when editing, their
    state remembered for the session.
  - **Every select in a dialog is drawn alike**: the edge and the drawn chevron of Compare's selects (#111), in one
    rule in editor.css. The "What it draws" help line is gone.
  - **Randal's third review of the dialog** ("looking a lot better"): **two panels**, for an image and a live figure
    alike: the form on the left; How it looks (the drawing, or the image) above **What it writes** (the exact tag,
    read-only, monospace, wrapping, updated as fields change) on the right; stacked when narrow (the look, the form,
    then What it writes, folded), the buttons always in view (checked at 1400×900, 900×900, and 900×640).
    **Disclosures for everything**: the image chooser (or the renderer) and the label stay at the top; **Description**
    (alt text, caption) open, **Credit** (credit, license, source) and **Layout** closed, and **Settings** for a live
    figure, each with a one-line summary when closed and its state remembered for the session. A **license quick
    menu** beside the License field (CC BY 4.0, CC BY-SA 4.0, CC BY-NC 4.0, CC BY-ND 4.0, CC BY-NC-SA 4.0, CC0 1.0,
    Public domain, All rights reserved) fills the field, and free text still works; hosts add their own with
    `figures: { licenses: [...] }`. The **segmented control** is now one style in editor.css, shared with Compare's
    Inline or Side by side: one border, the chosen segment filled with corners that meet the border, no underline,
    and a focus ring on the focused segment alone, only from the keyboard (the dialog now opens on the first field,
    not the choice). The renderer select sits with the image chooser and is drawn as every dialog select (a browser
    check compares them). Every figure now opens this dialog, with or without a renderer (without one, Image alone).
    New in `js-figure-dialog.js`: `GROUPS`, `LICENSES`, `licenseChoices`, and `creditSummary`;
    `disclosureStates` covers every group. Nothing a block reads or writes changes.
  - **Required fields always in view** (Randal, 25 Dec 2026: the disclosures could hide required fields): the top of
    the form holds, in order, the image chooser (or the renderer), alt text, caption, and label (`TOP_FIELDS`);
    Description is no longer a disclosure, leaving Settings, Credit (closed), and Layout (closed). Save's complaint
    (such as missing alt text) is said beside the buttons, always in view, with the field marked; a disclosure with a
    problem inside opens and its summary says "Needs a fix". `descriptionSummary` is gone. A new design rule in
    docs/editor.md: a disclosure never hides a required field. Nothing a block reads or writes changes.
  - **Settings changes said in words in the history**: Compare versions puts "Figure 2 (wave): frequency 2 → 3" above
    a changed tag (inline and side by side), and its summary says "settings changed in 1 tag", not "only spacing
    differs"; Who wrote what says "Brad Lee changed frequency 2 → 3 on 24 Dec" for the changed value, the rest of the
    tag keeping its writer. For `{figure …}`, `{box …}`, and `{cite …}` options, from a new pure module,
    `src/editor/tag-options.js` (`diffTagOptions`, `describeTagChange`, `tagChanges`). Nothing a block reads or
    writes changes.
  - Static output for print, PDF, export, and servers: drawings print as vector SVG with their numbers and captions,
    and Print and Export wait for figures being drawn. Each drawing is stamped with its renderer, label, fingerprint,
    and the whole tag (`<metadata>` and data attributes), so the SVG alone says how to make it again.
    `editor.figureSVG(label)`, `editor.figureSVGs()`, and, with no editor, `renderStatic(text, renderers)`.
  - One pure module for hosts: `src/editor/js-figures.js` (parse, serialize, set one option, read typed settings,
    render, renderStatic, stamp). The data contract gains the `js:` source (additive).
  - The demo: a synthetic `js:wave` renderer (`demo/editor/wave.mjs`) and `?sample=figures`. Tests:
    `test/js-figures.test.js`, `test/tag-options.test.js`, `test/figure-dialog.test.js`, and a browser check,
    `test/browser/js-figures.check.cjs` (Playwright; not part of `npm test`), which also checks the dialog in short
    windows and Compare's wording.
- **Stop wrapping, a Box button, and boxes kept out of quotes and lists** (Randal, 25 Dec 2026, from a screenshot in
  which a heading and a block quote wrapped beside a floated figure, and a box split a quote's sentence). **This adds
  syntax and changes what the preview draws**, so it is Randal's to merge.
  - **`{break wrap}`** ("a curly plugin that says stop wrapping"): a new kind in the break family, on a line of its
    own; what follows starts below any floated figure or box (`clear: both`), on screen and in print. In the preview and
    on paper it is invisible, an empty `<div class="di-break-wrap" aria-hidden="true">` with no words, no
    marker, and nothing for a screen reader (Randal: "that should be invisible"); the writer sees it as a chip in Tidy
    view. Insert → Break →
    Stop wrapping, the Break dialog, and a chip in Tidy view. Named `wrap` (not `float` or `clear`) because the break
    names what breaks, "wrap" is already the writer's word (`wrap:yes`), and Word calls it a "text wrapping break".
  - **Headings stop wrapping** ("stopping by header value"): a new document setting, `layout.clear_at` (File →
    Document settings… → Layout), default 2: a `#` or `##` heading after a floated figure or box starts below it, with
    an empty `<div class="di-clear" aria-hidden="true">` put before it (only when a float came before it); 0 for
    never. Floated figures had no stop at all before; floated boxes stopped at `h1` to `h3` by a CSS sibling rule,
    which is gone (`clear_at: 3` brings `###` back). New: `headingClears`, `CLEAR_HTML`, `WRAP_HTML` (`breaks.js`).
  - **The Box button** in the insert row is now labeled "Box", like Equation and Figure (it was an unlabeled icon),
    and a host can turn it and Insert → Box… off with `insert: { box: false }` (#135's option; `INSERT_ITEMS` gains
    `box`, and Break's commands gain `break-wrap`).
  - **Boxes only at the top level, as Markdown reads it** (a fix): a `{box …}` line indented under a list item, or
    straight after a quote's or an item's text with no blank line between (a lazy continuation line), was drawn as a
    box, splitting the quote or list and its sentence around it. It now stays text, with a note. **Insert → Box with
    the cursor or a selection in a quote or a list goes around the whole quote or list**, and the dialog says so
    (before, it split the line at the cursor). New: `containerMarks` (`code.js`), `containerAround` (`box.js`).
  - Docs: writers.md ("Stopping the wrap"), editor.md ("Stopping text wrapping"), the data contract (Breaks, Boxes,
    and the `document:` key), document-settings.md, integration.md, and api.md. The `?sample=boxes` demo shows both
    stops. Tests: `test/clear-wrap.test.js`, and a browser check, `test/browser/clear-wrap.check.cjs`.
- **"Open in another tab" goes when the other tab closes** (a fix; Randal: "The message does not go away when I close
  the other tabs"). The bar was shown the first time another tab was heard and never updated: a tab's bye was noted
  but nothing hid the bar, and a tab that died without a bye was kept as open for good (which also kept its recovery
  copy from being offered). Now each tab says it's still here every 2 seconds, a tab not heard from for 6 seconds
  (2½ minutes if hidden, as browsers slow background timers) is taken as closed, and the bar comes and goes with the
  other tabs: it goes, with a word to screen readers, when the last one closes, and comes back when another opens.
  New: `presenceBook` and `PRESENCE_TIMES`, and `tabPresence`'s `onChange`, `times`, `hidden`, and `beat()`
  (`versions-extras.js`). Nothing a block reads or writes changes. Tests: `test/versions-extras.test.js`, and a
  browser check, `test/browser/other-tab.check.cjs`.

- **A context menu in the text** (Randal, 25 Dec 2026: "I realize I am hungering for a contextual menu for these sorts
  of things"). Right-click, Shift+F10, or the menu key opens a small menu at the pointer or caret, drawn like the
  menubar's, with icons, holding only what fits. The few things used most are at the top and the rest in Format ▸
  and Insert ▸, the menubar's own submenus (Randal's review: "Perhaps we have some frequently used things in the base
  of the menu and some submenus"): on a selection, Cut, Copy, Paste, Bold, Italic, Link, then Format ▸
  (Strikethrough, Superscript, Subscript, Code, Heading 1–3, Normal text, Quote, lists) and Insert ▸ (Citation…,
  Cross-reference…, Footnote, Equation…, Figure…, Box…, Table, Break ▸); on empty text, Paste, Insert ▸, and Format ▸;
  on a chip, Edit…, Remove, Copy tag, and Move (Tidy view: the Alt+Shift+Arrow hint; on a footnote's chips Edit… is Go to note, or Go to where it’s used, and a note's fixed `[^1]:` has no Remove or Move); then Find… and Count…. It knows
  the line: on a `##` heading, Format ▸ shows Heading 2 checked and changes the level by its `#` marks alone
  (`lineFormat`); a list or a quote is checked likewise; what doesn't fit is left out (no Table in a table, no Box in a
  box, no headings in a list, nothing in code). Submenus open with Right and close with Left, with `aria-haspopup`
  and `aria-expanded`. Cut, Copy, Paste, and Find… are the Edit menu's; Paste only where the browser allows it. Alt (Option) with a right-click gives the browser's own menu, with its spelling suggestions. New option
  `contextMenu` (`false` to turn it off; `{ items }` for a host's own), and an internal registry
  (`createContextItems`) for other features, such as comments (`src/editor/context-menu.js`). Remove takes only the
  chip and a space or blank line beside it, as one Undo step. Tests: `test/context-menu.test.js`, and a browser check,
  `test/browser/context-menu.check.cjs`.
- **Printing and PDF, as a paper** (for docs.inator; contamination's writing desk first): File → Print… and ⌘P inside
  the editor now print the formatted document itself from a hidden frame of its own, with a print stylesheet adopted
  there (so a strict CSP is fine, and neither the editor's chrome, the host's page, nor dark mode reaches the paper):
  a serif face from the system, `@page` size and margins (from `file: { print: { page } }`, else Letter or A4 by
  locale), page numbers and a running head in `@page` margin boxes, justified and hyphenated text with widows and
  orphans kept, headings kept with what follows, figures and tables never split and their captions with them, tables
  set with rules as papers set them, equation numbers flush right, cross-references and links as plain text (web
  addresses optional), footnotes as notes before the references, references with hanging indents (numbered for a
  numeric style), page and column breaks enforced and their markers gone, and nothing live-only (buttons, chips,
  citation panels, back-links; `[data-print-live]` hidden and `[data-print-static]` shown, the hook for JS figures).
  New: `src/editor/print.js` (`printHTML`, `printCSS`, `PRINT_CSS`, `paperArticle`, `pageSetup`, `PAPER`, `SERIF`),
  `printDocument(text, settings, options)` in `editor.js` (pure: Node, a Worker, or headless Chrome make the same
  document with no editor), `editor.print()` and `editor.printHTML()`, `file: { print: { render, page, urls, justify,
  runningHead, pageNumbers, notesHeading, referencesNumbered } }` (a host whose preview `render` draws nothing passes
  one for print), and `renderArticle`'s `components` and `works` (no window needed). The browser's own Print still
  prints the preview alone, as before. What CSS can't do (notes at the page foot, odd and even page starts, running
  heads by section, page numbers in Firefox and Safari) is listed in `docs/editor.md`, "Printing and PDF", with a
  headless-Chrome recipe. Tests: `test/print.test.js`, and `test/browser/print.check.cjs` (Playwright; not part of
  `npm test`), which makes the demo's sample article into a PDF and checks its pages, captions, and equation numbers.
  Boxes (`{box}`) print with their borders and light fills (box.js's print palette) and floats still float: the
  paper stylesheet carries `BOX_CSS`, then `PRINT_BOX_CSS`, and each box's custom values as checked rules keyed on
  its `data-di-box-*` attributes (`boxValueCSS`), with no style attribute or script; a test keeps a filled and a
  floated box intact in the print HTML. Nothing a block reads or writes changes, and no document setting is added.
- **Footnotes are chips in Tidy view** (Randal: "Shouldn't these show up as chips?"). A reference `[^1]` shows as the
  number the reader will see, raised, with the note's first words on hover; clicking it, or Enter just before it,
  goes to the note: the cursor lands just after the note's marker, ready to change its text in place. A definition's
  `[^1]:` shows as "Note 1" (or "not used", or "repeat" for a second note with the same label), and clicking it goes
  back to where the note is first used. Numbers are the preview's (order of first use, notes that refer to notes
  included). Code, escapes (`\[^1]`), link addresses, autolinks, and labels with no note stay as written. A reference
  drags (or moves with Alt+Shift+Arrow) like a citation, hugging the word before it with no space; a definition's
  marker is fixed to its note (tidy.js chips take `fixed`). Find's marks now show on every chip a match is in
  (CodeMirror had been leaving them off chips: the mark is now lowest-precedence and inclusive); plain view is unchanged;
  the text never changes. New: `findFootnotes` and `footnoteChips` in `markdown-extras.js`. Tests:
  `test/footnote-chips.test.js`, and a footnote check in `test/browser/drag-chips.check.cjs`.

- **A writer's own cue is kept, and a better one is suggested** (#122, `host:contamination`; Randal, 24 Dec 2026:
  "The user needs to be alerted if draft/cite thinks it has a better cue … The user could say keep their existing one
  or accept the new one"). **This changes what the Cite block writes:** a cue a marker already has is no longer
  refreshed from `DRAFT_WORKS[].note` on save. A cue equal to the note is the generated one; one that differs is the
  writer's own and is kept. No option is added to the marker: the comparison tells them apart. The form shows
  "Suggested cue: …" with **Use suggestion** and **Keep mine**; **Tools → Check cues…** reviews the whole article (Use
  and Keep mine per citation, Use all and Keep all), built like the captions' To check dialog. Keep
  mine is remembered in this browser (`localStorage`, `draft-inator:cues-kept`), never in the page.
  `editor.updateWorks(works)` refreshes generated cues when the site's descriptions change while the page is open, as
  one undo step. DOIs typed by hand (`{cite doi:10.5555/12345678}`) resolve to a readable cue from the site's citation
  cache, or, when the host passes `cues.lookup` (`lookupWith(createBrowserEnrichment())`, cite.inator 0.6.2's Crossref
  lookup), from the network, always as a suggestion. New: `src/editor/cues.js`, the `cues` option,
  `DRAFT_CITATION.updateWorks`, `.suggestion`, `.note`, and the block's `suggest` offer in `forms.js`. Tests:
  `test/cues.test.js`, and a browser check, `test/browser/cue-suggestion.check.cjs`; the citation and tools tests
  now expect a differing cue to be kept. In Sveltia the block keeps
  cues and asks nothing. `draft-inator cues --write` still replaces every differing cue, as a maintainer's choice.

  Updated after Randal's look (25 Dec 2026). **A Cue field** ("I don't know how I COULD add my own cue! That seems an
  omission!"): the citation form has **Cue (how this citation reads in the text file)** under the work, with help
  text (readers see the formatted citation; the cue is for people reading the file). It shows the cue the marker will
  have, with a quiet "generated" note, or "your own" and **Use generated**. Typing makes it the writer's own, saved
  exactly as typed (quoted and escaped as before), also for a newly added or changed work; **Use suggestion** fills
  it, **Keep mine** leaves it. **An empty field writes the generated cue** (the block owns `cue:`, so a citation always
  has exactly one; a work the site doesn't describe gets its id). The block's fields gain `cueText` (shown) and
  `cueShown` (hidden: what it first showed, so Sveltia, which shows the field and its hint, is understood too), and
  `DRAFT_CITATION` gains `cue(item)` and `generated(item)`; `forms.js` string fields take `hint`, `value(item)`,
  `generated(item)`, and `touched`. An untouched field changes nothing. **The bar is for news** ("when does that
  happen? just because I inserted a citation?"): it no longer shows just because a cue differs from its work's
  description, only when something this session gave a better cue (`updateWorks` changed or first described a work,
  or a DOI was resolved; `newsworthy` in cues.js), and × puts it aside. The whole-article review moved to **Tools →
  Check cues…** ("Check cues… (2)" with suggestions; `tools.cues`, reserved id `check-cues`), which opens even with
  nothing to check; the dialog is "Check cues". Setting `editor.text` now updates the count. The demo's sample cues
  match their works, so a fresh demo shows nothing to review. Tests in `test/cues.test.js` and
  `test/wordcount.test.js`; the browser check types a cue, saves, reopens, and uses Use generated.

- **Fixes from a host trial** (contamination's writing desk, 24 Dec 2026, with synthetic text):
  - **The Cite block never writes a second `cue:`.** A `cue:` among an item's other options (a 0.4.0-era host wrapper
    added its own) is replaced by the block's, in its place; for a work the site doesn't describe, its words become
    the cue. A marker read with two `cue:` (malformed in cite.inator) keeps the first; its form says so, and Save is
    available at once so the repair can be saved (the component's `repairs(data)`). **This changes what the Cite
    block writes.** Tests read and write both cases, and a second pass changes nothing.
  - **Cross-reference lists figures with the Figure block off**: they come from `numberDocument`'s own figure
    pattern, numbered as a host's build numbers them; the tags stay text.
  - **A `js:` figure source is never loaded as an image** (`notImageFile`, `DraftForms.imageLoadable`): the Figure
    form shows a placeholder, and the preview, Tidy view's card, and the caption review a note, so a strict
    `img-src` reports nothing.
  - **The Equation dialog fits a 900 px window**: its body scrolls and Cancel and Save stay in view; the live preview
    uses `justify-content: safe center`, so a long equation starts at its left edge instead of being cut off; "LaTeX"
    and "How it reads" line up.
  - **Draft's dialogs resist host CSS**: their text fields, selects, labels, and headings set font, size, line height,
    margin, padding, border, width, and height themselves, with selectors that outrank a host's class-plus-element
    rules (`.writing-panel textarea`, `h2`).
  - **New host options**: `insert` (`{ table: false, footnote: false, rule: false, break: false, … }`) takes Insert
    items out of the menu, the insert row, and the keys (`src/editor/offered.js`); `layouts` (`['write']`) limits
    View → Arrangement; `changeDelay` sets the `'change'` pause (default 300 ms). **New events**: `'input'` at every
    keystroke, and `'selection'` (`{ start, end, line }`) when the caret moves (`selectionInfo`).
  - `docs/integration.md` "Upgrading from 0.4.0" now covers the Cite block writing `cue:`, `rows` fields drawn as
    textareas, the insert items and layouts and how to turn them off, the new events, `js:` figure sources under
    the security policy, toolbar items (#129), and #106's Find window and movable dialogs. A browser check,
    `test/browser/host-trial.check.cjs` (Playwright; not part of `npm test`), runs each fix on a host-like page.

- **Who wrote what, and Compare versions** (Randal, 24 Dec: "highlighting who wrote what … either mark by person or
  compare two versions … All of this feels like Tools"). Versions can say who made them: a new `actor` option
  (`{ id, name, kind: 'human' | 'model' | 'system', basis }`, or a function), kept on every version this window makes,
  and per version through `editor.saveVersion({ actor, sources, reason })`; VersionInfo gains `sources` (where
  stretches came from: a merge's other side, or a composer such as a model whose suggestion the version's actor
  accepted) and the reasons `merge` and `suggestion`. Additive to the storage interface; the browser store keeps both
  and still never claims who wrote (`actor: null` unless told). Its words added and removed are now counted against
  the version a text was edited from, when it has it. **Tools → Compare versions…**: any two versions, or one and the
  current text, by the merge engine's `compare` (paragraphs, then words; moves; markers whole), inline or side by side,
  with Previous and Next change and a summary ("+120 words, −45, 3 paragraphs moved"). The Versions panel and Compare
  share one drawing (`src/editor/diff-view.js`). **Tools → Who wrote what**: each stretch of the text underlined by its
  composer (color and line style, models hatched; a color-blind-safe set, lighter in dark mode), a legend of people,
  words, and shares, filters (one person, people, models), and on hover or arrow keys what's known ("Ada Quinn, 20 Dec,
  replaced Jun Park’s wording"; "Review bot (model), 23 Dec, suggested; accepted by Mara Ellison"). It is a blame over
  the versions (`src/editor/authorship.js`: `blame`, `blameText`, `legend`, `describe`, `compareSummary`,
  `readHistory`): moved and joined paragraphs keep their authors, a merge's `sources` keep each side's words theirs,
  and words show as unknown, never guessed, when no actor was recorded, their base is missing, or they came in by a
  paste or an import. Panels in `src/editor/history-panels.js`; `tools: { compare, authorship }` to turn them off or
  replace them; `editor.openCompare()` and `editor.openWhoWroteWhat()`. The demo's **`?sample=history`** opens the
  masks essay with a made-up history by fictional people (Mara Ellison, Jun Park, Ada Quinn, and Review bot, a model):
  14 versions over six days, two concurrent edits settled by merges, a passage deleted and rewritten, an accepted
  suggestion, a moved paragraph, and a version nobody is named on. It is built by scripted edits
  (`demo/editor/history.js`), put in this browser's versions under its own key only when there are none, and put back
  by File → Start again. No language model anywhere. Tests in `test/authorship.test.js`.

- **Drag chips to move them** (Randal, 24 Dec 2026: "dragging chips in the editor. Right now I have to select and cut
  and paste. That feels slightly unnatural."). In Tidy view a chip or card can be dragged: with the mouse or a pen
  after a 5-pixel move (a click still opens its form), or after a press and hold on a touch screen. A marker shows
  where it will land; Escape cancels. The tag's text moves byte for byte, options and all, as one Undo step, with a
  single space added or taken away so it doesn't glue to a word; it never lands inside a word, another chip, a block's
  line, or code. Breaks, figures, and tables move as whole lines between paragraphs; a box's start or end moves between
  lines, but a start can't go below its end (refused, with a short note), and Alt while dropping a box's start moves
  the whole box. **Alt+Shift+Arrow** does the same from the keyboard (Left and Right a word at a time, Up and Down for
  blocks), and a screen reader hears where it went. Nothing a block reads or writes changes. The moving is pure,
  `src/editor/chip-move.js` (`moveChip`, `inlineTarget`, `lineTarget`, `stepChip`, `isLineChip`, `LINE_KINDS`),
  tested in `test/chip-move.test.js`; `tidySource` takes `announce`; a browser check,
  `test/browser/drag-chips.check.cjs`.

- **A live limit meter** (Randal, 24 Dec: "a LIVE display of word counts and the optional word limit … something like
  a progress bar … the percent shown up top as you write, with a hover telling you what this is"). Limits now come in
  five units: `word_count.limit` (words, as before; `word_count.limits.words` is another way to write it) and, new,
  `word_count.limits.characters`, `characters_no_spaces`, `paragraphs`, and `pages`, with `word_count.words_per_page`
  (500) for the page estimate (additive, recorded in the data contract). Each comes from the strongest layer that sets
  it (built-in, site, collection, host, or article), so a CMS can set them app-wide, and counts by the What counts
  rules. Pages are an estimate (counted words ÷ words a page), said so everywhere ("about 6.5 of 10 pages"). A thin
  bar between the menus and the text, shown only when a limit is set, fills toward the limit closest to full, with a
  small percent; a warning color from 90%, and a distinct color over the limit, full, "112%" (`--di-meter`,
  `--di-meter-near`, `--di-meter-over`, `--di-meter-track`, from the host's own colors). Hover or focus shows every
  limit ("3,240 of 4,000 words (81%), set by the site; and 18,200 of 25,000 characters (72%)."); click or Enter opens
  Count, which lists each limit with a bar. `role="meter"` with `aria-valuenow`, `aria-valuemax`, and
  `aria-valuetext`; crossing 90% and 100% is said once each. Drawn with the status line's count, which keeps "4,212 /
  4,000 words". `meter: false` hides it. The math is pure (`src/editor/limits.js`: `limitStatus`, `meterText`, …).
  The Document settings dialog shows the new limits, and a number setting can have a minimum. Demo:
  `?sample=limit`. Tests in `test/limits.test.js`; a browser check in `test/browser/meter.check.cjs`.

- **A Tools menu, with Word count** (Randal, 24 Dec: "Word count first, and likely more"). Tools comes after Format,
  configured like File by a new `tools` option: `{ wordCount, items: [{ id, label, run }] }`, an item turned off
  absent, `tools: false` for no menu, and a host's own tools after the editor's. **Tools → Word count…** shows words,
  characters with and without spaces, and paragraphs, for the whole text and the selection, and the words in each part
  (body text, headings, the abstract, block quotes, captions, table cells, footnotes, and references), with citations,
  math, and code accounted for, and the limit. What counts is a new **Word count** group in File → Document settings…
  (the `document:` key's `word_count`, additive, recorded in the data contract): which parts count (by default body
  text, headings, the abstract, and quotes), whether citations count as their cue words (off), and a limit (none).
  The status line counts by the same rules, so it matches the dialog, and over a limit reads "4,212 / 4,000 words",
  marked, and said once to a screen reader. Inline math is one word; displayed math and code don't count; a section
  is the Abstract or the References only when its heading says so. The counting is
  pure (`src/editor/wordcount.js`, `wordCount` and `wordCountLine`), for servers and builds; the menu's configuration
  is `src/editor/tools-menu.js`; the dialog `src/editor/wordcount-dialog.js`. `editor.wordCount()` and
  `editor.openWordCount()` for hosts; `renderArticle`'s `words` uses the same rules. The document settings dialog takes
  checkboxes and a number now. Tests in `test/wordcount.test.js`.

  Updated after Randal's look: the dialog **counts things too**, for the text and the selection: figures, tables, and
  displayed equations (each with how many are numbered, by `numberDocument`, as the preview numbers them), citations
  (and the distinct works cited), footnotes, and cross-references (and how many point to a missing label), in
  `wordCount`'s new `things` (and `THINGS`, `citationWorks`). A citation in a figure's caption or a table's title or
  caption now counts in the status line too, as it did in the dialog (and in `renderArticle`'s `citations`). The
  headline numbers stay in view; **What counts** and **Notes** are disclosures (`<details>`), whose open or closed
  state this browser remembers.

  Updated after Randal's second look: **Word count… is Count…** (it counts more than words): the menu item, with a
  tally icon drawn like the other menu icons; the dialog's title; the option `tools.count` (`tools.wordCount`, its first
  name, still read); and `editor.openCount()` (`openWordCount()` kept). Each row of the dialog has the editor's icon
  for it (new ones for words, characters, and paragraphs; the Insert menu's for figures, tables, equations, citations,
  footnotes, and cross-references), aria-hidden, the row named by its text. The stray "Document" header row is gone:
  with no selection the tables are just names and numbers; with one, two columns headed **Whole text** and
  **Selection**, in small capitals over a firmer rule. The Document settings group is **What counts**, as in the
  dialog. The flash he saw is fixed here and in #109 (below). A browser check, `test/browser/count.check.cjs`.

  Updated after Randal's third look: **the empty half-dialog is fixed.** With a selection the dialog gains column
  headers, which made it taller than a laptop's window; focusing Close then scrolled the whole dialog to its foot as
  it opened, heading out of sight, and Safari left it unpainted. Now the heading and the buttons always stay in view,
  only the middle scrolls, and Close is focused without scrolling; the browser check opens Count with a selection in
  the plain text box and in Tidy view, in a short window, and checks it opens at its top with every row and both
  columns. Numbered things read **"3 (2 numbered)"**, and just "2" when all or none are numbered ("7 (6 works)" is
  unchanged). **What counts, for this count:** inside the What counts disclosure, a switch for each part and for
  citations changes the numbers shown now, never the page: it says "Matches the document's settings" or "Changed
  for this count", with **Save to document** and **Restore** (grayed out when nothing differs; they replace the
  footer's Change what counts…). The switches start from the document's settings and are kept in memory
  for the session (until the page is closed or reloaded), never saved; the status line keeps counting by the
  document's settings. **Copy report** puts a plain-text report on the clipboard (and a simple HTML table as a second
  flavor), with the title, the date, both columns, and what counted, says "Copied" to a screen reader, and where the
  browser won't copy for the page shows the report selected for ⌘C. The copying is a new module for every tool
  dialog that sums something up, `src/editor/report.js` (`reportText`, `reportHTML`, `reportDate`, `copyReport`);
  the dialog adds `countChoices`, `sameChoices`, `forThisCount`, `countedLine`, and `countReport`. Tests in
  `test/report.test.js` and `test/wordcount.test.js`. The plan for settings cascades (app, site, collection,
  document, viewing) is in `docs/document-settings.md`.

  Updated after Randal's fourth look: **choices to the document, and back.** While Count's switches differ from the
  document's settings, **Save to document** writes them into the document's settings (the `document:` key's
  `word_count`, through Document settings' own write, so only the keys that differ are written), as one change; the
  status line follows, "Saved to the document's settings" is said, and **Undo** puts the page back byte for byte.
  **Restore** (it was Reset) sets the switches back. **Notes only where they apply:** a note on
  citations, cross-references, math, code, figures' alt text, or front matter shows only when the text has one, and
  Notes is named for what it covers ("Notes on citations and math"); the rest is cut, along with the What counts
  hint. What counts shows the word limit quietly ("No word limit.", or "Word limit: 4,000 words, set by the site.").
  The dialog adds `choicesForDocument`, `partNotes`, `countNotes`, and `limitNote`; tests in `test/wordcount.test.js`
  and the browser check.

- **Boxes** (new syntax, for Randal): `{box …}` … `{box end}` puts a border around Markdown, as a highlight
  (sidebars, callouts, notes, warnings, and read-aloud boxes). Options: `title`, `label` (`box:name`, for
  `{ref box:name}`, which reads as the title; boxes aren't numbered), `border`, `style`, `color`,
  `fill` (a palette that works in light, dark, and print, or a checked CSS color), `radius`, `padding`, `width`
  (fit, full, a percentage, em, or ch), `align`, and `float` (text wraps around the box; full width when narrow); a
  head names a preset (`sidebar`, `note`, `warning`, `read-aloud`, or a site's own in the new optional
  `window.DRAFT_BOXES` or the `boxes` option). Follows the tag-language proposal (#132): unknown options kept byte for
  byte, code never read, unclosed, nested, and malformed boxes reported by line and column. Drawn as `<aside>` named
  by its title; custom values travel as `data-di-box-*` attributes set as properties through the CSSOM, never as a
  `style` attribute. Insert → Box… (and a button) opens a dialog with a live preview that wraps the selected lines,
  and edits only what changed; in Tidy view the two lines are chips. `src/editor/box.js`, `src/editor/box-dialog.js`,
  `BOX_CSS` in exports, `demo/editor/?sample=boxes`, `test/box.test.js`, and `test/browser/box.check.cjs`. Additive
  to the data contract ("Boxes", `DRAFT_BOXES`); `numberDocument` returns `boxes`, and `documentNames` and
  `REF_NAMES` gain `box`.

- **More for versions** (`docs/versions-and-save.md`; the rest of what PR #87 left). In the Versions panel: **Find in
  versions** finds every version holding a word or phrase (case-insensitive, read a page at a time, so large stores
  don't freeze the page), marks the words in the chosen version's view, and can select the versions found for removal;
  **Download all versions** writes one JSON file named after the document, and **Load versions…** merges one back,
  asking first, skipping versions already here (by id or idempotency key), and never replacing one; **Remove all
  versions…** (under More) asks twice. **Two tabs** of one document say so once (over
  `BroadcastChannel`), and each tab keeps its own recovery copy (`<storageKey>:draft:<tab>`), so they no longer
  overwrite each other's; on reopening, each kept copy is offered in turn, never one an open tab is keeping. The
  **offline outbox** for a host's store is kept in IndexedDB (`draft-inator-outbox`), so versions waiting when a tab
  closes are sent on the next load with their original `at`, `base`, and `key` (`versions: { store, outbox: false }`
  keeps it in memory). **Exports name their version** (or "unsaved changes"): the HTML in a `<meta>` and its last line,
  the Markdown in a closing HTML comment. The browser store gains `export()` and `import(records)`; the sender
  `resync()` after a removal. The **demo** says once, on GitHub Pages, that versions there are shared with the
  account's other Pages projects. (Find, Select, Download, Load, and Remove all were reworked after review: see the
  Find window and the Versions list below.) `src/editor/versions-extras.js` (pure, tested in Node) and
  `src/editor/versions-tools.js` (the panel's part); tests in `test/versions-extras.test.js`.
- **The Edit menu** (Randal, 24 Dec 2026; after his look at PR #106), between File and View, configured like File
  (the `edit` option; an item turned off is absent): Undo (⌘Z), Redo (⇧⌘Z), Cut, Copy, Paste (where the browser lets
  a menu read the clipboard; ⌘V always works), Select all, **Find…** (⌘F), and **Find in versions…**.
  `edit: { find: false }` (or `edit: false`) leaves ⌘F to the browser. `src/editor/edit-menu.js` (pure, tested in
  Node: `test/edit-menu.test.js`).
- **The Find window** (after Randal's second look at PR #106: "Find must be a dialog you can move around"; laid out
  after BBEdit's Find window, in the editor's own look). A small window over the editor that stays open while you
  write: dragged by its title bar, or moved with the arrow keys on it (Shift for bigger steps); always kept inside the
  browser window; where you left it (and its options) remembered for the session; Escape closes it and puts the cursor
  back in the text. ⌘F opens it with the selection as the search; ⌘G and ⇧⌘G go to the next and previous match from
  anywhere in the editor. **Find:** and **Replace:** (monospace, several lines; Option+Enter for a new line) on the
  left; **Next** (the default), **Previous**, **Find all** (every match listed by line), **Replace**, **Replace all**
  (one Undo step), and **Replace & find** on the right; **Matching:** Case sensitive, Entire word, Grep (regex), Show
  matches; **Search in:** This text or All versions, and Wrap around; a status line ("8 matches found.", "Match 3 of
  8.", "No matches.", or a pattern's error). Grep patterns are checked (a repeat inside a repeat is refused), matched a
  line at a time, and stopped after 200 ms. A match inside a citation or figure marker, math, a cross-reference, a
  break, or a wrapped table's marker lines is found but never replaced, and a replacement that would change a marker
  beside it is refused. `src/editor/find-dialog.js`, with `src/editor/floating.js` (its place: `clampPosition` and
  `nudgePosition`, tested in Node). It replaces the Find bar (`find-bar.js`, removed).
- **Every match can be seen** (Randal: he searched with grep, "it said it found hits, and I couldn't tell what was
  highlighted"). With Show matches, every match has a strong yellow background and outline, and the current one a
  stronger orange one with a thick outline, scrolled to the middle of the pane: behind the plain text box (a layer the
  same size, font, and wrapping, with the box see-through), as CodeMirror marks in Tidy view (a match in a chip marks
  the chip; one in a table or figure card outlines the card), and in the preview through the CSS Custom Highlight API
  where the browser has it. New color variables `--di-hit-*`, light and dark, each at least 4.5:1 with its text.
  `src/editor/find-highlight.js`; `tidy.js` gains `findMarks()`.
- **The Versions list, in the inator style** (after Randal's second look): always choosable, with no Select mode. A
  **button bar** (icon over label): Undo and Redo (deletes, renames, and imports), Delete
  (red; the selection), Export (the selection, or all), Import (a JSON file, chosen or dropped on the button), Compare
  (one with the current text, or two with each other), and Restore; a button that needs a selection says so and is
  grayed. A **filter** by name or text, and "Automatic, older than…". A checkbox on every row and a **header checkbox**
  that cycles all, none, and back to the selection you had (indeterminate when some are selected); Space, Shift-click,
  Shift+arrows, and ⌘A in the list; a footer "1–N of M · K selected". **Delete** (with a store that has no Recently
  deleted, below) says what goes (counts by kind, named ones by name; "Remove all 40 versions…" when all are selected)
  and asks again only when named or saved versions are among them. **Import** skips what is already here (by id, idempotency key, or
  the same time and text), keeps fields it doesn't know (the browser store now keeps them, and exports them again),
  and uses the store's `add` where it has no `import`. Find in versions' "Select the N versions found" adds them to
  the selection. `src/editor/versions-tools.js`, `src/editor/list-select.js` (pure: `cycleSelectAll`, `rangeSelect`,
  `headerState`, `listFooter`), and `exportChoice` and `importInto` in `versions-extras.js`; tests in
  `test/versions-extras.test.js`; a browser check, `test/browser/find-and-versions.check.cjs` (Playwright; not part of
  `npm test`).
- **Dialogs, not panels; every dialog movable; the Versions panel shows less** (Randal, 24 Dec 2026, after trying
  PR #106 in Safari; the rules are now in `docs/editor.md`, "Design rules"). **Every dialog the editor opens can be
  moved** (Document settings, the table editor, the block dialog for citations and figures, Equation, Cross-ref,
  Break, the name dialog, Import citations' review, To check, the editor's questions, and the Versions dialogs):
  dragged by its title bar, or arrowed from the keyboard on the focused title bar (Shift for bigger steps), kept inside
  the browser window, and opened where its kind was left for the session. It is one hook, `watchDialogs` in
  `floating.js`, on the editor's root: a new dialog (Tools → Count…, PR #105, included) needs nothing of its own;
  `test/dialogs.test.js` checks every dialog in `src/` opens where the hook sees it. **⌘F, ⌘G, and ⇧⌘G** are heard on
  the window in the capture phase (Safari opened its own find on ⌘F): from anywhere in the editor, or with nothing
  focused when it is the page's only editor; a field outside the editor, or an open modal dialog, keeps them
  (`findShortcut` in `edit-menu.js`). **Choosing a version** opens it in a dialog over the list, instead of a section
  below the list that scrolled the page; the list never moves. Compare two, Find in versions' results, and the panel's
  questions are dialogs too. The panel shows only the button bar, the filter, and the list; where versions are kept,
  the current word count, and "Compare two…" moved into the dialogs (Compare two is the bar's Compare with two
  selected). **Pages**, as in wav.inator: 25 rows to start (10, 25, 50, or 100, kept for the session), the footer
  "1–25 of M · K selected" with Rows and ‹ page / pages ›; the header checkbox acts on the page shown, and the selection
  is kept across pages (`pageOf` and `pageWith` in `list-select.js`). Find still opens at the top right.
- **Recently deleted** (Randal's decision, 24 Dec 2026). Delete in the Versions panel (the bar, or a version's dialog)
  moves versions to Recently deleted, kept 30 days and then purged, without asking; a notice "Deleted 1 version. Undo"
  stays until it is dismissed or something else is done, even after the panel closes, and Undo in the bar works as
  long as the page is open. **Recently deleted** in the bar lists them, with **Put back** and **Delete permanently**
  (only there, asked first, naming the count). The store interface gains optional `trash(id)`, `untrash(id)`, and
  `deleted()`, with `deletedAt` (additive: `docs/versions-and-save.md`, section 4, and `docs/data-contract.md`); the
  browser store has them (`limits.keepDeletedDays`, 30), and a store without them removes at once, asked first, as
  before, with the notice. Why: Randal deleted a version after Find in versions and couldn't get it back. The delete
  was undoable, but the panel cleared its Undo history whenever it closed, and Escape with the focus in the panel (as
  it is after a delete) closes it. The history now outlives the panel. Import keeps original ids, dates, and unknown
  fields (confirmed by Randal).
- **No false "A newer version was saved elsewhere".** Two automatic versions made in the same millisecond (just before
  and after an import or a replaced text) made the browser store's own notice of the first look like another tab's.
  The editor now ignores the store's notices of its own adds (`local`, with the add's idempotency `key`, which its
  sender knows); a host's own add through `editor.versions` is still heard.
- **Equation dialog accessibility** (found by the contamination writing desk's axe review, which patched its vendored
  copy): the "How it reads" preview is a `role="group"`, since `aria-label` isn't allowed on a plain `div`; and each
  palette key's accessible name now holds its visible face ("a/b, Fraction", "≤, \le"), so speech input and screen
  readers match the key (WCAG 2.5.3, Label in Name). `keyName` in `src/editor/equation.js`, with a test. The
  stale `{pagebreak}` in `docs/document-settings.md` now reads `{break page}`, `{break column}`, and
  `{break section | …}`. Nothing a block reads or writes changes.
- **Documentation refreshed** (modeled on cite.inator's): a short README that routes writers, host developers, and
  contributors; `docs/integration.md`, embedding the editor in a web app step by step (files, load order, options,
  saving, events, versions, merging, the security policy, theming, sizing, shortcuts, common collisions, upgrading
  from 0.4.0, and who adapts to whom); `docs/api.md`, every export, option, event, global, and CSS property;
  `docs/writers.md` rewritten around every menu item; `docs/README.md` as an index that marks designs and historical
  documents as such; `AGENTS.md` for AI agents (requests from host apps are issues labeled `host:<app>`); and
  `examples/embed/`, the smallest host page. `tools/docs-check.js`, run by `test/docs.test.js`, fails when an export,
  a `mountEditor` option, or a host event is missing from `docs/api.md`, or a relative link doesn't resolve. The
  roadmap gains "Now" (host-registered figure renderers, then a shared look with host apps). Nothing a block reads
  or writes changes.

- **No flash of the text pane's focus ring** (Randal, 24 Dec 2026: File → Start again from the sample "briefly
  highlights the editor window … then went away. Clicking the Tools menu did it again"). Start again puts focus back in
  the text, and the text pane drew its ring on any focus (Tidy view's `.cm-focused`, and a text box, which matches
  `:focus-visible` on every focus), so it lit up and went out again when the next menu took focus. The ring now shows
  only when the keyboard brought focus to the text (Tab, Enter on a menu item, Escape from a dialog); a click or a menu
  chosen with the mouse leaves the caret alone. Nothing a block reads or writes changes. A browser check,
  `test/browser/focus-ring.check.cjs` (Playwright; not part of `npm test`), samples the ring every frame.
- **Merge view wording** (for cms.inator, 24 Dec 2026): text outside every audience zone is named by `zoneLabel(null)` (an
  entry only members can read says "members", not "everyone"), and the audience heading no longer mentions "the
  host's audience zones", which was meant for developers.
- **The insert row, regrouped** (Randal, 24 Dec 2026): Equation, Figure, Table | Footnote, Citation, Cross-ref | Horizontal
  rule, and a new Page break button (Insert → Break has column and section breaks), with a quiet divider between groups.
  The Insert menu follows the same order.
- **The merge view** (`src/editor/merge-view.js`; docs/merging.md, section 4; docs/editor.md, "Merging"). When two
  people change the same text, nothing is overwritten and nothing is merged unseen. A panel in the preview's place
  lists each conflict with yours, theirs, and the original side by side, the words that differ marked (`<del>`,
  `<ins>`, from `compare`), and the choices: Keep yours, Take theirs, Keep both, Keep the original, or Edit. Each choice
  is one Undo step in the view; Accept replaces the text as one Undo step (versions before and after, reason `merge`),
  and stays off until every conflict is decided, every host item is resolved, and `checkAudience` passes or the writer
  confirms each change it lists. For an `audience` conflict the view shows who would be able to read each choice
  before it is answered, and only such an answer confirms a change inside it (cms.inator's condition). A clean merge
  is shown collapsed, focus on Accept, for one click (Randal: "your pick is SLICK"). Keys: N and P between conflicts,
  1 to 4 and E to choose, ⌘Z and ⇧⌘Z; answers announced; light and dark.
- **It opens** when a Save is refused with `conflict` (the host's new optional `merge.fetch` returns `{ base, theirs }`,
  or `null` when no merge is possible: the text is kept and the writer told; `forbidden` and `not-found` say so plainly),
  then saves again against the newer version, and a second refusal merges again keeping decisions where conflicts are
  unchanged; when a newer version arrives through `subscribe` while the writer has changes (offered in a bar: Compare,
  Bring in their changes, Not now); and from the Versions panel's new **Undo this version's changes** (`revert`). Hosts
  can open it too (`editor.openMerge`), add their own items (`extraItems`, `onExtraItem`, `editor.mergeView.updateExtraItem`),
  and hear `merge.accepted`. The `zones` and `zoneLabel` options pass through to the merge and its audience check.
- **The Versions panel compares on the merge engine** (`compare`; Randal, question 5): markers, math, and code show
  whole; a paragraph moved and changed shows its changes. **Compare two…** compares any two versions.
- Smaller: `resolve()` also returns `settled` (where each answer stands); `versionSender` has `adopt(info, text)`;
  github.js's `SaveConflict` carries `code: 'conflict'`; the File menu takes a host's own items (`file.more`); the
  `'change'` event has `source: 'merge'`.
- **Demo:** File → Simulate someone else's save (in another paragraph, in the sentence you changed, or opening the
  members' part to everyone), with a demo host's save that refuses with `conflict`, and `?sample=members`, a text with
  a part for members only, with demo `zones`. Tests: `test/merge-view.test.js`, and a browser check,
  `test/browser/merge-view.check.cjs` (Playwright; not part of `npm test`).

- **cite.inator 0.6.2** (tag `v0.6.2`, tarball checked against its `SHA256SUMS`): a quoted tag list
  (`tags:"a, b"`) means the same as the bare one (#70); no lone "·" before an endnote's back-links when a work has no
  access links (#76); and a long run of backslashes no longer stalls the importer (#99). `test/cite-inator-fixes.test.js`
  checks all three against the vendored bundles.
- **The Cite block's pattern runs in linear time** (found by cms.inator). `{cite ` followed by a run of spaces and no
  closing brace made it backtrack: 67 ms at 500 spaces, 364 ms at 1,000, 2.8 s at 2,000 (×8 for each doubling), and
  `numberDocument` took 30 s on 5,000. Each run of spaces is now taken whole, in `src/blocks/citation.js` and
  `citePattern` in `src/editor/numbering.js`; 20,000 spaces take under a millisecond. It matches exactly what it did,
  groups and all: checked on 400,000 random marker-like strings per pattern (every keyword, directives, markers nested
  in figure values, escapes, and markers over several lines), with a seeded few thousand in `test/patterns.test.js`.
  The wrapped table's opening line and the delimiter row (`src/editor/tables.js`) had the same fault, more mildly
  (×4), and are fixed the same way. The figure, break, math, and `{ref …}` patterns were already linear; timing tests
  keep them so.
- **Code is found by CommonMark's rules** (`src/editor/code.js`, after cms.inator's note): `~~~` fences, fences of four
  or more backticks (closed only by one at least as long, of the same character), fences with info strings, indented
  up to three spaces, in block quotes and list items, and fences never closed (which run to the end). Before, only
  ``` fences that closed were code, so headings and equations in the others were numbered and markers in them drawn as
  blocks. `codeFinder` and `codeRanges` (still exported from `numbering.js`) use it, and so do breaks, tables,
  footnotes, the proofreader, `bodyKind`, `draft-inator check`, and `draft-inator migrate`, which each had their own
  test for code. `CODE` is still exported, unchanged, for hosts that imported it.
  - Code spans are matched in linear time (found by cms.inator). Many escaped backtick runs (`` \``a `` repeated) made
    each look ahead to the end of its paragraph for a closing run that never came: 56 ms at 50,000 characters, 197 ms
    at 100,000, 831 ms at 200,000, and `numberDocument` (so the preview) the same. One pass from the right now notes,
    for each run length, where the next run of that length starts; 200,000 characters take under 10 ms. The results
    are identical: checked against the old matcher on 400,000 seeded random texts of backticks, backslashes, newlines,
    and fences, with 20,000 of them in `test/code-spans.test.js`, which also times adversarial shapes.
  - `src/editor/markdown-extras.js` now imports `./code.js`, so a site that copied only `markdown-extras.js` must copy
    `code.js` beside it too (`docs/data-contract.md` and the header of `markdown-extras.js`, whose import line
    suggested otherwise, now say so).
- **Word import: figures and their captions** (Randal: attach a paper's figure captions to their images). Import a
  file now brings in a Word file's pictures as figures (kept in this browser like uploads, alt text from Word's
  description), and attaches a caption when Word marks it as one (Caption style, or a SEQ field) just above or below
  the picture, as `{figure … | caption:"…"}`. A label (`label:fig:N`) only when a Word cross-reference points to the
  caption, which then becomes `{ref fig:N}`; otherwise none. Table captions marked the same way become the table's
  `title:`. A caption that's only probable (a plain "Figure 3" paragraph nearby, or a caption between two pictures) is
  left as text and named under "To check" in the result, with figures lacking alt text. Pictures inside a line of text
  or a table, text boxes, charts, and formats browsers can't show (EMF) are named, never dropped.
- **Check the captions** (Randal, trying it with a hand-set paper: a person confirms each probable caption). After
  Import a file with captions it could only guess at, a dialog lists each figure (its picture) or table (its top rows)
  beside the paragraphs proposed as its caption, ticked as the layout suggests (for a bold "Figure 2" line, an italic
  title, the picture, and a legend: all three), with alt text to add where the picture has none. Attach moves the
  ticked paragraphs into the figure's `caption:` (a table's `title:` and `caption:`), every other option kept, as one
  undoable step; Leave as text, and Attach all as shown. "Figure 2" stays in the caption unless the figure is numbered
  (it has a label, or Number it gives it one), and the dialog says why. Review N captions in the result bar reopens it
  while any are left. Nothing is attached without a click. `src/editor/caption-review.js`, tests in
  `test/caption-review.test.js`; `probable` now also names each one's pictures (`paths`) or table (`table`).
- **Import citations no longer brings in twice what follows the reference list.** Replacing a typed reference list
  with `{cite endnote}` replaced the stretch up to the end of the list with text that also carried everything after
  it, so a paper with its figures after the references got each figure twice. What follows the list now stays once,
  and citations in it (a legend's) are converted too.
- **Fix: Edit stays hidden in Tidy view** (Randal, 24 Dec 2026). With the cursor beside a citation it showed "Edit
  citation"; with Tidy on every block is a chip or card you click, so Edit only shows with Tidy off (Ctrl+E still works).
- **Document settings, first steps** (Randal, 24 Dec 2026; the plan is `docs/document-settings.md`). How one text is
  numbered and worded, in layers, later winning key by key: built-in (today's behavior), the site
  (`window.DRAFT_DOCUMENT`, new and optional, with per-collection defaults; `documentDefaults` over it), and the
  article (the front matter's `document:` key, or a body-only host's `document` option). **Numbering:** only labeled
  equations or every displayed one; plain "(2)" or by section "(2.1)" (off by default; a section starts at a `##`
  heading unless the document says another level). Figures and tables stay separately numbered. **Words:** "Figure"
  or "Fig.", "Table", "Eq." or "Equation" (or a bare "(3)"), and the caption's separator. Every default is today's
  behavior; a host's `refNames` still win.
  - `src/editor/document.js` (pure: runs in Node and a Cloudflare Worker): `resolveDocument`, `describeDocument`
    (where each value came from, and what was ignored), `siteLayers`, `readDocumentSettings` and
    `writeDocumentSettings` (the minimal-edit writer: only the settings that changed; unknown keys, comments, and order
    kept byte for byte; an emptied `document:` removed), `sectionStarts`, and `documentNames`. `numberLabels(items,
    settings, { sections })` in `crossref.js` takes the settings (the second argument optional, so callers don't
    change) and also returns `byStart`, for unlabeled equations.
  - **File → Document settings…**, on by default (`file: { settings: false }` takes it out; a host function still
    wins): Numbering and Words, each saying where its value comes from, with "Use the … setting" to go back to the
    inherited value; the preview follows live; Cancel puts it back; Save is unavailable until something changes. Keyboard
    and screen reader friendly, light and dark.
  - A fourth host event, **`'document'`**, `{ changes, paths, document, settings }`, with only the changed keys (`null`:
    removed); a `'change'` with source `document` when the front matter was written. `editor.document`,
    `editor.documentSettings`, and `editor.openDocumentSettings()`.
  - The YAML writer edits inside block maps when a change is given as an object (`{ document: { words: { fig: 'Fig.' }
    } }`), keeping the map's other lines, and reads them with `readYaml(text, { maps: true })`. Without that option a
    map is still kept as is, so the Details panel is unchanged.
  - Data contract (additive): `DRAFT_DOCUMENT`, the `document:` key, and the numbering rules a site's build must follow.
  - **`numberDocument(body, settings)`** in the new pure `src/editor/numbering.js` (after cms.inator's review): finds
    code, displayed equations, labeled figures, wrapped tables, and section headings itself, and returns every number
    (`labels`, label → number and words; `equations`, `figures`, and `tables` in order; `unlabeled` equations by
    position; `refs`, and how each reads). The preview, Tidy view's chips, and the Cross-reference dialog use it, so a
    server or a build numbers exactly as they do; the documented server example, which called the finders without a
    test for code (a heading or an equation in a code block was counted), now calls it. `codeFinder`, the editor's
    test for code, moved there from `editor.js`; `figureLabel`, `FIGURE_PATTERN`, and `citePattern(keyword)` are the
    blocks' own rules in pure form. The Cross-reference dialog also now numbers equations as the preview does when
    every equation is numbered.
  - `renderArticle(text, { document })` and `numberDocument` take a partial settings object (`{ words: { fig: 'Fig.' } }`),
    filled in from the defaults (`asSettings` in `document.js`), instead of throwing.
  - The Document settings button says **Apply** in body-only mode (it hands the settings to the host, which stores
    them with its own Save) and **Save** with the Details panel; `documentDialog: { applyLabel }` words it.
  - Docs: a version holds only the text, so restoring one brings back its document settings with the Details panel
    (the `document:` key is in the text) but not in body-only mode.
- **Fix: a lone brace in a figure's caption (or any value) no longer loses the figure** (found building Word import
  captions, #93). The Figure block wrote a lone `{` or `}` back bare, after which its own pattern no longer found the
  tag. It now writes a brace that isn't part of a whole marker or math escaped, `\{` or `\}`, as the data contract
  says, and shows it unescaped in the form; escaped braces that would pair up (`\{a, b\}`) stay literal instead of
  becoming a marker; math with a lone brace and markers nested three deep, typed in the form, are escaped only when
  the figure would otherwise not be found. Lone braces typed in "Other settings" are escaped too. Escaped figure tags
  read and write back byte for byte, and a second pass changes nothing; whole markers and math stay as written. The
  previews show `\{` as `{`, and `draft-inator check` finds a figure's label after an escaped brace. Breaks write no
  braces, so are unaffected, and the `{table …}` line is found whatever braces it holds.
- **Merging, prose-aware: the design and the pure core** (Randal, 24 Dec 2026: merge management when there's a
  conflict, "like regular code development", but for writing, which "isn't as line-based as computer code"). The
  proposal is `docs/merging.md`. `src/editor/merge.js`, no DOM: `merge3(base, mine, theirs)` aligns paragraphs first
  (rewrapped and moved paragraphs are still themselves), then merges sentences and words inside a paragraph both
  changed, with markers, math, code, footnote marks, tables, figure lines, and breaks as atoms never cut (using
  `findMath`, `findTables`, and breaks.js's line). Edits in different paragraphs or sentences, identical edits, and a
  move against an edit merge on their own; the same sentence changed differently, a delete against an edit, a
  paragraph moved two ways, and different additions in one place are conflicts with exact ranges, never settled
  silently (yours stays in place until a person decides; `resolve` applies their choices). `sources` says which
  version each stretch came from, for "who wrote what" later. `compare(a, b)` compares any two versions on the same
  engine, with ranges in both. The tokenizer and bounded alignment move to `src/editor/words.js`, shared with
  versions.js (whose exports are unchanged). Tests in `test/merge.test.js`, including random round trips. No merge
  view yet, and nothing calls it yet: nothing a block reads or writes changes, and the data contract is unchanged.
  After cms.inator's review (a clean merge could make private words public): a `zones` option, supplied by the host,
  and a new conflict kind, `audience`, so words never change who can read them without a person deciding (also for
  `revert`, undoing one version's changes); and the design now covers a host that can't offer a merge, a second
  round, the host's own items in the merge view, and its timings.
  After cms.inator's second review (48,000 random merges, no clean merge leaking): the audience check runs on the
  text as held (yours at each conflict) until nothing new is flagged, since a held choice can change who reads
  paragraphs outside it; `checkAudience(base, mine, theirs, text, { zones })` lists what any final text changes in
  audience, and Accept (and a host's save of a merged text) waits until it passes or each change is confirmed; and a
  marker `problem` in any of the texts makes the merge's audience unclear, so nothing either side changed merges
  cleanly.
  After cms.inator's third review: conflicts side by side no longer join paragraphs onto one line (in the held text or
  any answer); `checkAudience` checks every copy of words that stand in the text more than once; and, by Randal's
  answer to question 4, both sides re-breaking a paragraph's lines differently keeps the writer's breaks, without
  asking. An answer to an `audience` conflict confirms a change only if the view showed each choice's audience first.
- **Documentation brought up to date for 0.6** (Randal asked for it before the release). `docs/writers.md` opens with
  "What's new in 0.6", gains a Tools section, Insert → Header or footer, the Page tab, mastheads, section first pages,
  and the Find window's and chips' keys, and drops stale lines (an empty Page tab, Description as a disclosure).
  `docs/integration.md` gains "Upgrading from 0.5" (matching the release's upgrade note), the options, editor members,
  and keys that landed (`pageView`, `edit`, `tools`, `contextMenu`, `meter`, `figures`, `boxes`, `cues`; ⌘F, ⌘\,
  ⌥⌘1–4, ⌘⌥M, Shift+F10), short examples for Pages and printing, Tools, the context menu, and boxes, and what the editor
  keeps in `sessionStorage`; the stale "no ⌘F yet", "coming in #106", and Coming list are gone. `docs/api.md` gains
  the `edit` and `actor` options, `wordCount()`, `openCount()`, `openCompare()`, and `openWhoWroteWhat()`, and the Find,
  comment, and Who wrote what color properties. `docs/editor.md` states two more design rules (every dialog shows
  what it writes; no narration). The README, `docs/README.md`, AGENTS.md, and the roadmap are current, with open pull
  requests marked as coming. Screenshots retaken (`docs/images/`: the editor, the Cite block demo, and the cues check).
  Nothing a block reads or writes changes.

## 0.5.0 · 2026-12-24 · Getting Professional

**Upgrading (breaking):** cite.inator 0.6 renamed a citation marker's `note:` to `cue:` and reads an old `note:` as
malformed. Run `npx draft-inator cues --write` once (or `migrate --write`); the Cite block also moves an old `note:`
to `cue:` whenever it saves a citation. Everything else is additive.

The editor grew up: a menu bar (File, View, Insert, Format) over two rows of buttons; tables as their own numbered
objects, with a spreadsheet-like editor and paste from Excel, Google Sheets, or Numbers; page, column, and section
breaks; footnotes, superscript, and subscript; Tidy view's chips and cards; a Proofread view for Grammarly; versions
you can compare and restore, with Save as "make a version"; Export (Markdown, HTML, PDF by printing) and Print; an
API for hosts such as cms.inator; and cite.inator 0.6.1.

- **`file: { save: false }` also removes the head's Save button** (for cms.inator, 24 Dec 2026), so a host with its own
  Save (covering its fields as well) doesn't show two; it calls `editor.saveVersion()` after its own save.
- **The demo is the text alone** (Randal, 24 Dec 2026), as a CMS mounts it; page details are the CMS's job. The
  essay with its front matter and Details panel (as KR's edit page has) is `?sample=details`, also in File → Open….
- **Fix: the text fills its pane** (Randal, 24 Dec 2026). Write only and preview only capped the text at a narrow,
  centered column, and Tidy view's cards and the Proofread view had caps too; they now fill the pane. Plain (just the
  text, for focus) keeps its centered column.
- **Versions** (Randal, 24 Dec 2026: "moving towards a no-save model if we can roll back fluidly"; the design is
  `docs/versions-and-save.md`). A new `versions` option, off unless given (`storageKey` alone makes no IndexedDB copy):
  `true` or `{ key, limits, timing }` keeps versions in this browser (`createBrowserVersions`, IndexedDB, compressed;
  `key` may include the person; `editor.versions.clear()`); or a host passes its own store (`list`, `read`, `add`, and
  optionally `rename`, `remove`, `subscribe`, `restore`). **Automatic versions** after a pause, at most every 5 minutes
  while typing, on leaving, at the first change of a sitting, and just before and after Import a file, Import
  citations, Reset, a paste of 200 words or more, and Restore. **File → Save** (⌘S) makes a saved version (after the
  host's save succeeds, where there is one; a version only where there isn't); **Save a named version…**; **Versions…**
  opens a panel in the preview's place: versions grouped by sitting, a word-by-word comparison with the current text
  (deletions struck through, insertions underlined, moved paragraphs shown as moved), the exact source line by line,
  **Restore** (the current text kept first, then one Undo step), **Rename**, and **Remove**. A host's own
  `file.versions` function still wins (cms.inator's History page). The recovery copy's **Discard becomes Set aside**
  when versions are on. A `'version'` event, `editor.saveVersion(name)`, and `editor.openVersions()`. Pruning never
  removes named, saved, set-aside, or restored versions, nor the newest; every limit is an option. The demo keeps
  versions in your browser (`?versions=off` for none; `?save=host` for its old pretend save). `src/editor/versions.js`
  and `versions-panel.js`, with tests (the word comparison and bounded alignment adapted from the contamination desk's
  `word-comparison.mjs` and `diff.mjs`, MIT, Randal's); `docs/editor.md`, "Versions"; `docs/writers.md`. Editor
  options only: nothing a block reads or writes changes, and the data contract is unchanged. After cms.inator's
  review: each `add` carries `at` (when the text was captured) and `key` (an idempotency key, reused on retries), and
  a retried `base` is the one first captured, so an offline version sent late neither duplicates nor becomes the
  newest; `subscribe` moves the editor's newest version to a host's own version of the same text; messages use the
  store's `where`, and an offline version is "kept in this tab"; after `forbidden`, automatic versions stop for the
  sitting (Save still tries). After Randal's look: Save in the head dims after a saved version until the text changes,
  ⌘S is heard wherever the editor is in use (its dialogs and panels, or nothing focused), and the demo's Reset is
  File → Start again from the sample, leaving Save alone in the head.
- **The demo article shows everything** (Randal, 24 Dec 2026): two numbered figures, two tables, two numbered
  equations, a cross-reference to each, a footnote, a strikethrough, and a page break, beside the citations it had.
- **The File menu, decided by configuration** (Randal, 24 Dec 2026: "Some things in File like Export and Print are
  not defined in, say, a CMS"). A new `file` option says which File items exist (`new`, `open`, `importFile`,
  `importCitations`, `save`, `saveVersion`, `versions`, `settings`, `export`, `print`), each `true`, `false`, or the
  host's own function; an item turned off is absent, not grayed. Defaults keep what hosts had and add what works
  anywhere: New and Open… only with a host's function; Save a named version, Versions, and Document settings named
  but not shown until built. **Open a file… is now Import a file…** (same command and events; `openFiles: false`
  still works). **Save (⌘S, Ctrl+S)** in File, doing what the Save button does, from anywhere in the editor.
  **Export ▸ Markdown** (the text exactly) and **HTML** (the preview as one standalone file, images put in) download
  as `<slug>.md` and `.html`; **Export ▸ PDF** is Print. **Print** (File, or the browser's ⌘P) prints the article
  alone, as the preview draws it, with breaks. ⌘N and ⌘O are left to the browser. `src/editor/file-menu.js`, with
  tests; `docs/editor.md`, "The File menu". Editor options only: nothing a block reads or writes changes.
- **Proofread view** (Randal, 23 Dec 2026). View, then **Proofread: just the prose**: paragraphs, headings, list items,
  quotes, and footnotes, one box each, where Grammarly may check them. Citations, math, references, links'
  addresses, and code are kept as gray words it can't change; code, tables, figures, and displayed equations aren't
  shown. Done (or Escape) writes back only the prose that changed, as one Undo step; a box whose gray words were
  disturbed is marked and left as it was. `src/editor/proofread.js`, with tests; nothing is sent anywhere.
- **An API for hosts** (for cms.inator, 23 Dec 2026). `editor.on('change' | 'provenance', fn)` and `editor.off()`:
  `'change'` says the text changed and why (typing, once per pause, a paste, a block form, Open a file, Import
  citations, undo, and so on); `'provenance'` says where words came from when they didn't come from typing, and where
  they went. `editor.insert(text, { at })` puts text in as one undoable step; `editor.flush()` sends typing still
  waiting. The `header` option puts a host's own fields above the text, and `bodyOnly: true` keeps the whole text in
  the text box whatever the fields say. Additive: nothing a block reads or writes changes. `docs/editor.md`, "API for
  hosts".
- **cite.inator 0.6.1, and `note:` is now `cue:`** (**breaking**, with cite.inator 0.6). The vendored bundles move
  from 0.5.1 to 0.6.1 (`vendor/citation-inator/`, checked against the release's `SHA256SUMS`). cite.inator 0.6
  renamed a marker's `note:` to `cue:`, and reads a `note:` marker as malformed. The Cite block now writes `cue:`, and
  reads an old `note:` and writes it back as `cue:` in the same place; every other byte is kept, multi-line markers
  and tags as written included. A placeholder keeps its own words as its cue. The new `comment:` (the writer's own
  words in the source; readers never see it) is kept as written. `draft-inator cues` (`notes` still works) fails on a
  marker still written `note:`, and `--write` moves it with cite.inator's own `migrateCitationCues`; `draft-inator
  migrate --write` moves it too, without a citation cache. `draft-inator tags` reads an old `note:` as a cue. The
  editor counts cite.inator 0.6's import placeholders (`{cite pending-… | cue:"…" | comment:"…"}`) as unresolved.
  From cite.inator 0.6 and 0.6.1: markers written over several lines now compile in the preview, the endnote
  back-link arrow stays inside its box, and the citation panel and back-links have dark-scheme colors (#67). Sites
  run `draft-inator cues --write` once when upgrading (data contract, "Changes to this contract").
- **Grammarly leaves chips alone** (Randal, 24 Dec 2026). It underlined, and could change, the words inside Tidy view's
  chips. Those words are now drawn by the stylesheet, not written into the page, so writing tools can't read or edit
  them; screen readers still hear each chip's full name.
- **Fix: Enter after a citation opened it** (Randal, 24 Dec 2026). In Tidy view, Enter at the end of a paragraph
  ending "(Cox 1995)." opened the citation instead of starting a new line. Enter now opens a chip only when the
  cursor is just before it.
- **Page, column, and section breaks** (requested by the contamination writing desk; Randal, 23 Dec 2026: a chip, an
  editor, and the kinds docs.inator will need). A line of its own: `{break page}`, `{break column}`, or
  `{break section}`, with a section's options after a `|`: `start:` (`new-page`, the default; `continuous`; `odd`;
  `even`) and `columns:` (1 to 6). Insert → Break (a submenu) puts one at the cursor. The preview shows a labeled
  marker for each (`role="separator"`), hidden in print, where the break happens; a section with columns is set in
  columns in the preview and in print. Tidy view shows a chip ("Section break · new page · 2 columns"); clicking it,
  Enter just before it, or Edit (Ctrl+E) on the line with Tidy off opens the Break dialog: kind, start, columns, what it
  writes, Save, Delete, and Cancel. Not in code; options and kinds it doesn't know are kept as written. Data
  contract: "Breaks" (additive). Replaces `{pagebreak}`, proposed earlier in this release and never merged.
- **Tables as their own objects, and a table editor** (Randal, 23 Dec 2026). A grid to type in, or to paste cells
  into from Excel, Google Sheets, or Numbers, with the title above it and the caption under it, as the table will be
  set. Rows and columns are added with "+" handles that appear between them, or from each row's and column's menu
  (insert, move, delete; a column's alignment as three toggles); all of it works from the keyboard and is announced.
  It writes an ordinary Markdown table, wrapped in `{table …}` … `{/table}` when it has a title (above the table,
  after "Table 1."), a label (for `{ref tab:name}`), a caption
  (under it), or a style from the site's list (data contract, additive). In Tidy view every table, bare or wrapped,
  is a card: its number and title, its first rows drawn small, and its caption's first line; a figure is a card too,
  with a thumbnail. Click one, or press Enter just before it, to edit. A table with a title is numbered on its own,
  labeled or not (the label is needed only for `{ref tab:…}`; the editor suggests one from the title). Cells pasted
  from a spreadsheet straight into the text become a Markdown table; a small box by the cursor asks Table or Text, to
  have what was copied instead. Each row and column has a ▾ menu, as in Google Sheets and Excel, and
  right-click in a cell opens its row's menu. Fix: Tidy view kept its padding and focus ring only until it was first focused. Fix: with a card above, a click at the end of a
  line could land on the line below.
- **A menu bar, and two rows of buttons** (Randal, 23 Dec 2026). File, View, Insert, and Format, just above the
  buttons, hold everything; the buttons are shortcuts, with icons: row one formats, row two inserts. File has Open a
  file and Import citations; View has Arrangement (a submenu: side by side, stacked, write only, preview only). Edit
  shows only with Tidy off (with it on, a chip is clicked instead). Grammarly shows in View only when its extension
  is installed. New: strikethrough,
  superscript, subscript, headings 1 to 3, code block, horizontal rule, a table to fill in, a footnote (numbered for
  you, its line added at the end), and a cross-reference chooser. Tidy and Grammarly moved into View; Grammarly on is
  shown in the status line. A keyboard menu bar; rows scroll sideways on a phone.
- **Tidy view** (Randal, 22 Dec 2026). The text pane can show citations, figures, math, and references as chips:
  *(see Turner 1969)*, *Figure: A red mask*, the equation drawn, *Eq. 3*. Click one, or press Enter beside it, to
  edit it; View switches back to the markers as written. The text never changes, only how it's shown. It needs
  CodeMirror 6, vendored (MIT, one file, `vendor/codemirror/`); without it the text pane is the plain text box.
- **Tables, footnotes, superscript, and subscript** (Randal, 22 Dec 2026). Footnotes (`[^1]` and `[^1]: …`),
  `1^st^`, and `H~2~O` join GFM tables in the Markdown an article may use (data contract, "The Markdown"); the HTML is
  Python-Markdown's, so a Python site matches. `src/editor/markdown-extras.js` gives marked the same (the demos use
  it). Word import now brings tables, footnotes, endnotes, and superscript and subscript across, instead of naming
  them as left out; footnotes put in at the cursor are numbered past the article's own.
- **Equations and cross-references** (Randal, 25 Nov 2026). LaTeX math between `$…$` and `$$…$$`, drawn by KaTeX
  0.16.11 (vendored, MIT) as MathML: no fonts, styles, or scripts, so it suits a strict security policy, and screen
  readers read it. Label a displayed equation with `{#eq:name}` and a figure with `label:fig:name`; `{ref …}` reads
  "Eq. 3" or "Figure 2". Files hold labels, never numbers, so moving things renumbers them and every reference.
  Mistakes and missing labels are marked in the preview and counted in the status line. `draft-inator check` fails a
  pull request on them. Demo: `demo/editor/?sample=equations`.
- **The Equation dialog** (Ctrl+M): LaTeX beside how it reads, a palette of structures, relations, and Greek
  letters, inline or displayed, and a label checked against the article's others; Ctrl+E edits the math the cursor
  is in. It writes plain Markdown math.
- **Open a Word file** (from Word or Google Docs, `.docx`): paragraphs, headings, emphasis, lists, and Word's equations
  as LaTeX; footnotes, tables, and images are named, not dropped silently. No dependencies: the browser unzips.
- **Opening a paper, from Randal's try with a real one:** it asks whether to replace the article or insert at the
  cursor; a message shows while it reads; Google Docs' equation lines (with "(Eq 3)") come in as displayed, labeled
  equations. A long article's preview now catches up after typing pauses instead of on every keystroke (a 32,000-character
  paper took about 3 seconds per change; now 0.3 seconds to open and 4 ms per keystroke). Citations in the preview
  show their reference on hover. A small spinner shows while a file is brought in ("Bringing in BEST.docx…", held
  long enough to be seen) and while a long preview catches up ("Updating the preview…"); still for reduced motion.
- **The preview follows the cursor** (Randal): click or type, and the same passage comes into view in the preview,
  matched by its words (equations and figures by their order); scrolling the text brings the passage at its top. A
  long paper no longer drifts out of step.
- **From Randal's second try:** the citation panel readers get on the site now opens on hover in the preview (load
  `citation-inspector.mjs` and `.css` from the vendored cite.inator 0.5.1); scrolling the preview scrolls the text too,
  both measured paragraph by paragraph; "Bringing in …" stays until the preview has caught up; a keystroke no longer
  searches the preview or the whole article (1 ms in a 32,000-character paper).
- **Displayed equations are indented, with their numbers flush right** (Randal): `--di-eq-indent` and `--di-eq-align`
  change it.
- **`draft-inator migrate` names each line to check** (`file:line:column`); 0.4.0 printed `undefined:undefined`.
- **Replacing a work doesn't carry the old work's options** (Theandra's point on #40; a bug in 0.4.0). When a
  writer changes the work a citation points to, what was written for the old work (its page, the words before it,
  each tag, and each other setting) stays in the form but is marked, and a notice right under **Work** lists each
  one with its own **Keep** and **Clear** (and **Keep all** / **Clear all**). The form won't save until each is
  answered (changing one by hand counts), and going back to the old work clears the marks.
  Finishing a placeholder drops its `unresolved:`. Same-work edits keep every option, as before. How it reads
  (`form:`) is never marked (cite.inator's policy, #40).
- **How it reads shows examples** with the chosen work, in cite.inator's own wording when the editor has the site's
  citation records: (Bell 1992), Bell (1992), Bell, (1992), (Bell).
- **Other settings (kept as written)** appears only when a citation has some.
- **A placeholder keeps its words after a reload** (found auditing #55). A citation of a work the site doesn't
  describe yet (an import placeholder such as `{cite missing-cox | note:"Cox, 1995"}`) used to get its id as its
  note the next time it was opened in a fresh session. Its own words now stay. A changed work never inherits them.
- **Citations written on several lines open in the Cite block and keep their lines** (#55). Space and line breaks
  may come around the keyword (`{\n  cite\n  bell-1992-ritual\n}`). The marker's layout is kept byte for byte, and
  a field or work added in the form goes on a new line, indented to match. Directives on several lines are still left
  alone.
- **A figure's caption can hold citations, references, and math** (Randal, 26 Nov 2026). Inside a quoted value,
  whole `{…}` markers (two deep) and `$…$` math are kept exactly as written: their quotes and pipes don't end the
  value, and nothing in them is an escape. The preview draws them in the caption, once; a caption's citations count
  as cited; and `draft-inator check` finds a figure's label after such a caption. Existing figure lines read and
  write back as before.
- **The data contract says what a host keeps at save** (Randal, 26 Nov 2026). Only the staged records and media the
  saved text refers to, so an import that's undone leaves nothing behind. Failed staging leaves nothing either.

## 0.4.0 · 2026-11-25 · The live editor, citation import, and one keyword

**Upgrading (breaking):** markers are now written `{cite …}` (cite.inator 0.5.1, #33). Run
`npx draft-inator migrate --config draft-inator.json --write` once, and check anything it prints as `check:`; or set
`DRAFT_CITATION_KEYWORD` and the `keyword` setting to keep another word.

- **cite.inator 0.5.1** (tag `v0.5.1`, commit `1bbee65`), vendored from its release tarball (SHA-256 checked against
  `SHA256SUMS`): one configured keyword, default `cite`; optional pipes; the `tags` directive; unresolved placeholders.
- **Save without importing keeps them as unresolved citations** (Randal, 25 Nov 2026; cite.inator 0.5.1). Typed
  citations with no reference become flagged placeholders that keep the words typed, instead of plain text; the
  status line counts unresolved citations until they're finished. Placeholder ids read `pending-rivera-2020`.
- **A site can forbid saving citations typed by hand** (Randal, 25 Nov 2026): `importer.handTyped: 'require'` holds Save
  until every one is imported, with no Save without importing.
- **Citations typed by hand can't be missed** (Randal's review, 25 Nov 2026). While an article has author–date
  citations that aren't markers yet, a banner names them and offers **Import citations**; by default Save waits
  until they're imported (`importer.handTyped`: `block`, `warn`, or `off`). Pasting them in says so at once.
- **Import review, second round.** Three sections as disclosures with live counts ("1 to decide", "all decided ✓"):
  Needs your attention, where nothing is chosen for you and Convert waits until each is decided; the works the site
  already has; and probably right, closed to start; the reference list as its own decision, with unused entries
  flagged; each citation shows exactly what it becomes; evidence in plain words; the review runs on opening; Cancel and Convert always in view; a site policy for its own works (`importer.siteWorks`: `offer`, `prefer`,
  `require`); radios and checkboxes drawn the same in light and dark.
- **Import review, after an outside review.** No selection after converting (the next keystroke would have replaced
  the converted text); a result line with Undo; each citation says in words which works it cites, with Show code;
  leaving one work of a group explains that the whole citation stays; choices remembered while the page is open;
  evidence without internal ids; a warning before adding a duplicate of a site work; "Save without importing" offered from the start, and citations left as typed in an import count as allowed; focus returns to the
  opener; the style selector re-runs the review; a quieter live region; the reference-list choice is a fieldset.
- **The typed reference list** (Randal, 25 Nov 2026): put as one list or two, since keeping the typed list means readers
  see two; one list (replace) is chosen to start. The banner's escape hatch is now **Save without importing**.
- **citation.inator 0.4.0** (tag `v0.4.0`), vendored from its release tarball: the tools bundle (now with
  `formatRecordId`), and new, the import bundle and the browser compiler. `vendor/citation-inator/README.md` has the
  checksums.
- **Import citations** in the editor, with citation.inator's importer: finds author–date citations and the reference
  list, shows each citation in its sentence with its matched work and the evidence, and converts the accepted ones to
  `{citation …}` markers in one undoable step, optionally replacing the reference list with `{citation endnote}`.
  Unmatched citations stay as written. Try it: `demo/editor/?sample=import`.
- **The site's own works.** With the site's citation cache (`importer.siteCache`), a reference that looks like a work
  the site already has is offered as that work, for the writer to confirm, so it isn't added twice. New works get
  site-style ids (`bell-1992-ritual`; a site can give its own `recordId`), and only new works the converted citations
  cite are added and handed to the site.
- **Formatted citations in the preview.** With citation.inator's browser compiler and the site's cache (the
  `citations` option), the preview shows citations and endnotes as the published page will. Without them, or if the
  compiler stops, it shows each work's note, as before. Works added by an import are formatted at once.
- The Cite block takes works added while editing (`DRAFT_CITATION.addWorks`), so imported works get notes at once.
- Toolbar buttons are named by their visible text for screen readers (a tooltip no longer replaces it).
- **`local:` ids are read as the work they name.** `{citation local:bell-1992-ritual}` (as citation.inator's importer
  writes) opens with Bell selected and Bell's note, and is written back in the form it had. A newly chosen work is
  written bare, or `local:` when its id is a directive word such as `list`. Checked against citation.inator's
  `markerKind`.
- **The Details panel (0.5).** With `collection` (or `fields`), the editor takes the whole file: front matter as a
  document's properties above the text, drawn from the site's collection fields in Sveltia's format
  (`DRAFT_COLLECTIONS`): the title large, a summary that opens when wanted, and compact rows whose choosers (authors,
  topics, keywords, card image, order) open only when asked for, search hundreds of entries, and work from the
  keyboard. Choices come from `DRAFT_ENTRIES`; an order is chosen as a place among the other entries. Save checks required fields, patterns, and number
  ranges first and shows each problem beside its field. The demos' landing page now opens with the editor, and
  `npm run demo` serves it at the bare address too. Only the keys a writer changes are written, in their own
  style; everything else in the front matter stays byte for byte (`src/editor/yaml.js`). Additive: without
  `collection`, the editor works as before. The editor demo shows it.
- **Kept drafts are offered, not loaded silently.** The editor always opens the page's own text; changes kept in the
  browser are offered with their time (Restore them, or Discard), with a warning if the page has changed since, so a
  newer save is never hidden. Restore is one undoable step; a successful save forgets the kept draft.

## 0.3.0 · 2026-11-21 · Figures and the live editor

The Figure block, and draft.inator's own article editor: in a whole window or in a box inside a site's page, saving
as a pull request the way Sveltia's editorial workflow does.

- **The live editor** (`demo/editor/`, on GitHub Pages): write an article in Markdown with the preview beside it,
  above it, or hidden, or the preview alone. Hide the toolbar, or go plain for nothing but text. Citation and Figure
  open the blocks' real forms in a dialog (Ctrl+E edits the one under the cursor); images upload or come from the
  samples; the preview lays out figures and lists the works cited. The draft, small uploads, and the layout are kept
  in the browser. No server, nothing sent anywhere.
- **The editor is a component** (`src/editor/`): `mountEditor(element, options)` puts it in a whole window or in a
  rounded, marked box inside a site's own page, in the site's colors; the site gives it a Markdown renderer and a
  save function (`docs/editor.md`). `renderArticle()` renders a page the way the preview does. A **View** menu holds
  the layouts, the toolbar switch, and plain mode.
- **Front matter and saving** (`src/editor/frontmatter.js`, `src/editor/github.js`): set a page's front matter
  aside byte for byte, and save as Sveltia's editorial workflow does (a `cms/<collection>/<slug>` branch and one
  draft pull request labeled `sveltia-cms/draft`, never merged), refusing a save that would overwrite someone
  else's. Tested against a fake GitHub.
- **Editing inside a site** demo (`demo/site/`): a made-up archive whose "Edit this page" swaps the article for the
  editor, with the site's menus in view.
- An editor box a site hides (`hidden`) now stays hidden.
- `npm run demo` serves the demos on your own computer, to try a pull request before it's merged
  (`docs/try-a-pull-request.md`).
- **Figure block** (`src/blocks/figure.js`): place an image with required alt text, a caption, its provenance
  (credit, license, source), and how it sits (alignment, width, wrap). Upload or choose from the site's images; the
  preview shows an upload before it's published; stock photo services are never offered. It writes one readable line,
  `{figure /uploads/mask.jpg | alt:"…" | caption:"…" | credit:"…" | align:right | width:half}`, and round-trips it
  unchanged, keeping unknown options and values where they were. Checked in Sveltia 0.262.4.
- Data contract 0.3 (additive): the `{figure …}` tag.
- **Demo in real Sveltia CMS** (`demo/sveltia/`): the Cite and Figure blocks in Sveltia 0.262.4 with its test backend,
  seeded with a sample essay and images. No sign-in; changes stay in the browser.

## 0.2.0 · 2026-11-21 · Notes, tags, and works

Build tools that keep a site's citations tidy, documentation and live demos, and citation.inator 0.3.0.

- **Build tools** (`docs/tools.md`), plain Node with nothing to install, run as `draft-inator <command>`:
  - `notes` checks every marker's `note:` against citation.inator and exits 1 if one is stale or missing, so it can
    fail a pull request. `--write` refreshes them and changes nothing else.
  - `tags` totals the topics writers gave each work while citing it, with a curator's additions and blocks. Anything
    a person should look at is reported; nothing is dropped silently.
  - `works` writes the data contract's `works.js` from a citation.inator cache, so any site can make it. `--check`
    fails if it's out of date.
  - One settings file (`draft-inator.json`) for all three, so the notes and the works list use the same style.
- **Year letters settled:** notes describe the work alone ("Cox 1995"), with citation.inator's `noteContext: "work"`,
  so `notes`, `works.js`, and the Cite block always agree. `"noteContext": "article"` is available.
- **Cite block:** the directives it leaves alone now match citation.inator exactly, held there by a test against
  citation.inator's `markerKind`. A work whose id starts with `list`, `endnote`, `nocite`, `evidence`, or `credit`
  (such as `list-2001`) can now be opened in the form.
- **Cite block fix:** unknown options separated by a known one (`{citation x | label:"a" | locator:3 | foo:1}`) were
  regrouped on save. Each now stays where it was. Present since 0.1.0.
- **Documentation** for each reader (`docs/README.md`): writers, getting started, the build tools, and how
  draft.inator and citation.inator fit together. The 0.3 evidence on Sveltia and the Figure block is in
  `docs/decisions/`.
- **Live demos** on GitHub Pages (`demo/`): the Cite block in a stand-in editor, and the build tools on the sample
  site (`examples/sample-site/`), running the same code as the commands.
- **citation.inator 0.3.0** is vendored in `vendor/citation-inator/` (MIT, notices kept), from its release tarball,
  checked against the published checksums.

## 0.1.0 · 2026-11-21

The first release: the Cite block, packaged from korazonresearch.org, where it was built.

- **Cite block** (`src/blocks/citation.js`): a Sveltia CMS editor component that reads and writes citation.inator
  markers (`{citation id | note:"Bell 1992" | locator:12 | prefix:"see also" | form:narrative | tags:a,b; id2}`).
  Pick one or more works by author, title, or year; give each a page, prefix, form, and topics.
- **Round-trip safe.** Opening and saving a marker changes nothing but its `note:`, and a second pass changes nothing.
  Options the form doesn't show are kept in place, option order is kept, and quoting is kept. In korazonresearch.org
  it round-trips all 163 real markers unchanged.
- **Data contract 0.1** (`docs/data-contract.md`): the host provides `window.DRAFT_WORKS` and, optionally,
  `window.DRAFT_TOPICS`.
- Tests on Node 22 alone (`npm test`), no dependencies.
- Product requirements, roadmap, origin notes, and an import feasibility sketch in `docs/`.
- Licensed MIT, as citation.inator is.
