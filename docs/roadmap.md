# Roadmap

Ordered by what writers at the first host (korazonresearch.org) need next. Each milestone ends with a tagged release
and the host taking it.

## Milestones

The milestones after 0.6.0 ("Writing Together", pull request #158). Each has a theme, so a release says something.
Themes and order agreed with Randal on 26 Dec 2026. Numbers are issues and pull requests; `[x]` is merged. Of these,
the toolbar (#163) and Revert (#168) merged before 0.6.0 and are in it. The older sections further down hold the detail and history.

### 0.6.1 · "Smoothing" (goes out with 0.7)

Miscellaneous small things: what's already open, plus rough edges 0.6.0 exposed. There is no 0.6.1 release: this is
part of 0.7 (Randal, 31 Dec 2026).

- [x] Revert to last save and to a named version (#168).
- [x] Toolbar and menus from one definition, with Customize toolbar (#163).
- [x] Embedding fixes: `destroy()`, spellcheck, toolbar items, and narrow boxes (#129).
- [x] Status line options (#176), with "kept in this browser" off where hosts save.
- [x] The logo, `{✒}` (#166), on the website (#223).
- [x] Zoom and focus mode (#176).
- [x] "Explain this chip" on hover.
- [x] The command palette.
- [x] Google Docs import, round two; it is also the seed of 0.8 (#162, #167).

### 0.7.0 · "Who sees what" (1 Jan 2027)

Who can see which words, and checking it. This is what is already built (Randal, 1 Jan 2027).

- [x] Access conditions: `{access …}` for app-defined conditions, the preview control, and Check anonymity (#134). The check goes one place at a time, with
      its OKs kept with the article. When draft.inator goes multilingual, its phrases, headings, and suggested words
      need rules for each language (Randal, 31 Dec 2026): they are English only.
- [x] Names and topics to keep private, given by the app (#225).
- [x] Access summary: Tools → Access summary… shows who reads which words, passage by passage, with what can't be read
      first (Randal, 31 Dec 2026).
- [x] Done, Save, and Discard (#209, #211, #213), and host images, byline, and read-only history, for docs.inator.
- [x] For an app around the editor: Save beside the menus, no repeated title, and saved figures called Saved (#238).
- [x] The page three ways: Web, Print, and Annotated (#228), and columns that print in Safari (#236).
- [x] A website: gallery, Try it, How to cite, and the documents (#223).

### 0.7.5 · "On paper" (2 Jan 2027)

A small release about the printed page (Randal, 1 Jan 2027).

- [x] Landscape pages, and paper of any size, such as 11 × 13 inches (Randal, 1 Jan 2027). It adds to the data contract.
- [x] One large page printed across several sheets, to be joined (tiling; Randal, 1 Jan 2027).
- [x] Column gap and divider line (Randal, 1 Jan 2027).
- [x] The column line's own look: its thickness, style, and color (Randal, 1 Jan 2027).
- [x] Column balancing.
- [x] Page orientation per section.
- [x] The `{heading}` running-head token.
- [x] For other apps: an app's own saved drawings (#247), and page setup as a panel (#248).
- [x] The website and README under masthead.inator 0.1.0 (#250).

Kept for later, not in 0.7.5:

- [ ] Watermarks (Randal, 1 Jan 2027): DRAFT, DO NOT DISTRIBUTE, or words of the writer's own, faint across every
      page in Print and on paper, as Google Docs has.
- [ ] A header and footer for Annotated's outer page (Randal, 1 Jan 2027), optional, saying what the copy is and
      which app it came from. The article's own headers and footers stay inside the smaller page.

### 0.8 · "In and out"

Import and export, and other people's changes.

- [x] Suggestions (track changes): accept and reject, Google and Word suggestions imported as these. Kept with the
      comments rather than in a `{suggest id:…}` tag, so the words proposed are never in the article.
- [ ] Suggesting mode: type in the text as usual, and every edit becomes a suggestion.
- [ ] Comment roles (others' threads resolve-only once hosts pass roles) and reviewer responses.
- [ ] Google Docs import, the big push, building on 0.6.1's round two (#162).
- [ ] A Google Doc's comments and version history (Randal, 1 Jan 2027: "powerful for proving who contributed"; #194).
      Comments come with who said what and when. Google gives other apps only some of the versions it keeps, each with the last
      person to change it, so the gaps are shown and nobody is credited by guessing.
- [ ] DOCX import.
- [ ] PDF import.
- [ ] The long-manuscript test: a long private manuscript imported, checked, and written back.
- [ ] Grouped review decisions for imports.
- [ ] Clean Markdown export, with a list of what's lost.
- [ ] DOCX export, the round trip with Google and Word, with a list of what's lost.
- [ ] EPUB export, with a list of what's lost.

### 0.9 · "Seeing the shape"

Making long documents easy to find your way around, and making the source calm.

- [ ] Receding markers, and heading `##` as a badge.
- [x] Link URLs as chips (31 Dec 2026): the words stay text, the address is behind a small ↗ that opens a Link dialog
  ([editor.md](editor.md#tidy-view)). Reference links and bare addresses stay as written.
- [ ] Typographic chips (Randal, 26 Dec 2026), **partly done** (the first slice, brought forward: spaces, `{space …}`
  and the non-breaking and thin spaces; line breaks with the space after them, `{break line 2}`, `{break line 12pt}`;
  and soft and non-breaking hyphens, each a chip you change in place; still to do: `{tab}`, with rulers): make visible what Markdown's space rules hide or throw away. A line break inside a paragraph (today two invisible trailing spaces or a backslash), `{tab}`, a non-breaking space (keeps "p. 94" or "10 km" together), a thin space, a soft hyphen (a place a long word may break), a non-breaking hyphen, and `{space}` for space Markdown would collapse. Each shows as a small chip in Tidy view and writes back exactly as it came in. `{tab}` is what rulers and tab stops will need (see Someday).
- [ ] The optional `{list …}` opener for bullet and number styles.
- [ ] The document map: a slim outline you can drag sections around in.
- [ ] `{toc}`, with page numbers in Pages view.
- [ ] Source maps: click the preview and the text is selected (#118).
- [ ] One Problems list, fed by every tool.
- [ ] A consistency report (Randal, 26 Dec 2026, from book.inator's advice): competing forms side by side with their counts and passages (Marlow and Marlowe, "N = 142" and "N = 124", three spellings of a product), and the writer decides. Then Book's cheap rules as settings: repeated words (never across a chip), long sentences, and connector density. Plain JavaScript, local, and quiet; it feeds the Problems list. See [prose-tools-from-book.md](prose-tools-from-book.md).
- [ ] A Styles tab: fonts, sizes, and spacing for body text, H1–H6, captions, and boxes, in layers like other settings: the site or app sets defaults, a document overrides them, and screen and print have separate values (print often differs).
- [ ] A small-screen deep dive.

### 0.10 · "The app's things"

One resource seam for everything a host owns, and what it unlocks; all before 1.0.

- [ ] One resolver and picker for images, icons, data sets, and snapshots (#151, #152).
- [ ] Smart chips: `{person …}`, `{date …}`, `{fill …}`, `{choice …}`, and `{snippet …}`.
- [ ] Lightweight standard charts (bar, column, line, and scatter); Randal wants these before 1.0 (#151).
- [ ] doc.inator's Copy Frozen (the `asset:` figure form) and `{embed …}` live or pinned.
- [ ] Image crop, then simple filters (#164).
- [ ] Host hooks: the command transform, command labels, and "prefer saved SVG" (#153, #155, #154).

### 1.0 · "Ready for anyone"

Stable promises and help, so other apps can rely on draft.

- [ ] The tag spec 1.0: decided by Randal on 27 Dec 2026 (#132); still to come: the shared reader, the registry in code, and the `kr:` migration.
- [ ] A stable data contract and tag spec, with an upgrade policy.
- [ ] Single-source help: in-UI help, the writers' guide from it, and a tutorial apps can brand.
- [ ] The compact editor for small text boxes: "draft everywhere" (#165).
- [ ] The test matrix: Safari, Firefox, a real screen reader, and a 60-page document.
- [ ] Theming tokens and the shared inator look.
- [ ] Toolbar sets for different writers (Randal, 1 Jan 2027), from a few buttons to all of them. The app picks the one a
      writer starts with; the writer can pick another in Customize toolbar. Every command stays in the menus.
- [ ] An interface review (Randal, 1 Jan 2027): critics go through every screen for things that are hidden, unclear, or in
      the wrong place, then a few people do the same by hand.

### Next phase (after 1.0)

- [ ] The claim anchor (Randal, 26 Dec 2026): id-paired `{claim id:…}…{claim end id:…}` around a statement, with chips and Format ▸ Mark as claim. The app keys its source materials and check records to the claim id and owns them; nothing about checks is written into the page. Claim checking itself comes after 1.0 (#180, #181).
- [ ] Lightweight checks from book.inator: algorithms and small JS models, all optional. In order: an abbreviation ledger, numbers that agree across abstract, results, tables, and captions, claims that changed strength between versions, impossible statistics, and units; then optional extras (small retext rules, readability, Harper) behind a switch, with draft working the same without them ([prose-tools-from-book.md](prose-tools-from-book.md)).
- [ ] LLM-assisted checks behind rules, optional, including accountable citation checking (with cite.inator).

### Someday

- Rulers, and dragging margins on the page.
- Rulers and tab stops (Randal, 26 Dec 2026). The align tag is the start of a generalization:
  `{rule left:0.25 left:0.5 decimal:0.75 …}` … `{rule end}`, setting tab stops for the lines inside. The open problem
  is that Markdown has no tab, so a tab character or a `{tab}` token would be needed, which drifts further from plain
  Markdown.
- Real-time co-editing, live and concurrent rather than merge-based.
- Edit replay (#126).
- Diagrams as live figures (Mermaid-style), and simple drawing.
- A desktop draft: local files, and Christopher's launcher app.
- Table cell merging, and spreadsheet-like table formulas.
- Nested tables (a table inside a table's cell); for now an import keeps the outer table and flattens the inner one.
- Interactive widgets for structured content (for example, character sheets) as plug-ins.
- Full editing on phones.
- Other languages for the UI (i18n).
- Templates and building blocks shared across apps (letter, article, event packet).
- Printer delivery recipes: imposition and duplex, kept with doc.inator.

### Running through all of it

- Every dialog shows what it writes, no narration, dialogs not panels, and nothing guessed silently.
- Round-trip safety and tests in every pull request; hosts adopt draft's spellings.
- A release at each theme, with Theandra pinning each one.

## Now

In this order (Randal, 24 Dec 2026):

1. **Trusted JavaScript figures: host-registered renderers.** Done in 0.6.0 (#130): `{figure js:<name> | …}`, drawn
   by a renderer the host registers, with the manuscript keeping only parameters, never code
   ([Live figures](editor.md#live-figures)).
2. **A UI look that draft.inator and its host apps agree on**, contamination first. Meanwhile, hosts adopt
   draft.inator's more modern standards (see "Who adapts to whom" in [AGENTS.md](../AGENTS.md)).

Design rule (Randal, 24 Dec 2026): every tool dialog that summarizes offers **Copy report** (plain text plus a simple
table), via `src/editor/report.js`. Count and Access summary have it; Check anonymity, Compare versions, Who wrote what, Proofread's
results, and the To check lists are next.

## 0.1: Cite (released, v0.1.0)

- [x] Cite block: pick works, page, prefix, form, topics; note from citation.inator; round-trip safe (163 markers).
- [x] Data contract: `DRAFT_WORKS`, `DRAFT_TOPICS`.
- [x] Tests on Node alone: round-trip, second pass stable, quoting kept, option order kept, unknown options kept.
- [x] License: MIT, as citation.inator (Randal, 21 Nov 2026).
- [x] A changelog.
- [x] First tag `v0.1.0`.
- [ ] korazonresearch.org loads the block from the release instead of its own copy.

## 0.2: Notes and tags kept current (released, v0.2.0)

- [x] Host build step: `draft-inator notes` runs `annotateMarkers` over all content; it fails a pull request with a
      stale note, and `--write` fixes it.
- [x] Tag totals from markers (`draft-inator tags`, from `collectMarkerTags`), with curator add/block per work; handed
      to citation.inator as record `tags`.
- [x] A JS producer for `works.js` (`draft-inator works`), from a citation.inator cache, so any site can make it.
- [x] Skipped directive words match citation.inator exactly, tested against its own `markerKind` (delivered by
      Theandra on request, 21 Nov 2026).
- [x] Year letters: notes describe the work alone ("Cox 1995"), using citation.inator's `noteContext: "work"`
      (delivered on request), so the build check, `works.js`, and the editor agree.
- [x] Re-vendored citation.inator from its tagged 0.3.0 release (#8).
- [x] Documentation that holds a new site's hand: getting started, the Cite block for writers, the tools, and how
      draft.inator and citation.inator fit together (`docs/README.md`).
- [x] Live demos viewable from GitHub (GitHub Pages, `demo/`): the Cite block's form without installing Sveltia, a
      round trip, and the build tools' output on a sample site.
- [x] GitHub Pages turned on (Randal, 21 Nov 2026: `main`, `/ (root)`).
- Moved to 1.0: the reference renderer for `{cite …}` (a thin, documented call into citation.inator's compiler),
  with the other JS reference renderers.

## 0.3: Figure (released, v0.3.0, with the first of 0.4's editor)

- [x] Figure block (upload or choose; alt text, caption, credit, license, source; alignment; width; wrap), round-trip
      tested and checked in Sveltia 0.262.4.
- [x] Provenance in the tag (credit, license, source), since a block can't write a second file.
- [x] Renderer: `renderArticle()` places figures as their tags say. Moved on: `draft-inator figures` and sized copies
      (below, in 0.4).
- [x] Sveltia, not the TipTap fallback (Randal, 21 Nov 2026; `docs/decisions/0.3-figure-in-sveltia.md`).

## 0.4: The live article editor (released, v0.4.0)

draft.inator's own editor, first as an open demo on GitHub Pages (`demo/editor/`), built from the same blocks, so it
can grow into the editor real sites use (PRD principle 3).

- [x] Markdown beside, above, or instead of the preview; a toolbar that hides; plain mode with nothing but the text.
- [x] Cite and Figure open their real forms; images upload or come from the site; the draft stays in the browser.
- [x] The preview lays out figures (alignment, width, wrap): the first figure renderer (`renderArticle`).
- [x] A View menu for layouts, the toolbar, and plain.
- [x] Inside a site's own page: a marked, rounded box in the site's colors (`demo/site/`; `docs/editor.md`).
- [x] In korazonresearch.org: Edit this page, saving as a pull request (KR #23, merged 22 Nov 2026, on 0.3.0's
      editor; KR moves to 0.4.0 next, which offers a kept draft instead of loading it silently).
- [x] Real citations and endnotes in the preview, from citation.inator's browser compiler (#14).
- [x] Import citations, in the editor's look and feel, on citation.inator 0.4.0 (#16, #22, #26): reviewed matches,
      the site's own works reused, site-style ids for new ones (`src/editor/importer.js`).
- [x] The editor in `src/editor/` (`mountEditor`, `renderArticle`, the blocks' forms), with tests.
- [x] Front matter kept byte for byte; saving as a Sveltia-compatible draft pull request (`github.js`).
- [x] A kept draft is offered, never loaded silently (Recover or Discard).

Also in the 0.4.0 release (25 Nov 2026), the most important features beyond the milestone:

- [x] **Citations typed by hand can't be missed:** a banner names them, Save waits until they're imported, and a site
      can forbid saving them at all (`importer.handTyped`: `require`, `block`, `warn`, `off`).
- [x] **The import review, second round:** sections as disclosures with live counts, Convert waiting until everything
      is decided, the site's own works by policy (`siteWorks`), plain-language evidence, each citation's result in
      words, one list or two for the typed references, a result line with Undo, and choices remembered; then fixes
      from an outside UX review (#39).
- [x] **One citation keyword, `{cite …}`** (cite.inator 0.5.1, #33), configurable per site, with
      `draft-inator migrate` to move a site's pages; whitespace-separated options and the `tags` directive read.
- [x] **Unresolved placeholders** (#34): a citation with no reference becomes a flagged marker that keeps the words
      typed, and **Save without importing** keeps them that way instead of as plain text; the status line counts them.
- [x] **The Details panel and minimal-edit front matter**, early from 0.5 (below).

## Next in the editor (Randal, 23 Dec 2026)

In this order: the menu-bar toolbar, then tables, then cite.inator 0.6 (with the `cue:` rename) once Theandra's patch
release is out.

**The menu-bar toolbar.** Menus just above the buttons hold everything; two rows of icon buttons are shortcuts for
the most used. (Randal, 24 Dec: the menus belong with the toolbar, not the top bar; Open and Import are File, not
buttons; Arrangement is a submenu; Grammarly only when installed.)
- **File:** New and Open… (host's), Import a file (was Open a file), Import citations, Save (⌘S), Export ▸ (Markdown, HTML, PDF), Print, as the host's `file` option allows; later Save a named version, Versions, Document settings. Check the article and Word count go to a Tools menu (Randal, 24 Dec).
- **View:** Arrangement ▸ (side by side, stacked, write only, preview only), ✓ Tidy, ✓ Toolbar, Plain, ✓ Grammarly.
- **Insert:** Citation, Figure, Equation, Cross-reference, Table, Footnote, Horizontal rule, Break ▸ (page, column, section); later Blocks.
- **Format:** headings, bold, italic, strikethrough, superscript, subscript, code and code block, quote, lists, checklist.
- Later, not now (Randal, 24 Dec): let a writer choose which buttons the rows show (everything is in the menus, so
  the rows can be customized).
- **Edit** (done, Randal, 24 Dec 2026, PR #106): Undo, Redo, Cut, Copy, Paste (where the browser allows), Select
  all, Find… (⌘F: find and replace, match case, whole word, regular expressions, in this text or all versions; markers
  never broken), and Find in versions…, as the host's `edit` option allows.
- **Document settings with tabs down the left** (Randal, 24 Dec): done in 0.6.0 (#131): seven tabs, from General to
  Page.
- **Google Docs import** (Randal, 24 Dec; in progress since 26 Dec 2026, for his "Bug Wars" writing): Google's Word
  export read with its quirks (title and subtitle, Google's lists, footnotes, merged cells, images' alt text, page and
  section breaks, horizontal lines, comments, suggestions, bordered paragraphs and one-cell tables as box proposals),
  paste from Google Docs as Markdown, and a host seam (`import.sources`) for opening a Doc straight from Drive with the
  host's own sign-in ([Importing from Google Docs](import-google-docs.md)); comments as real threads, box proposals
  asked once per look, `++underline++`, the table of contents left out, links to headings, and pictures at their size
  in the file (from Randal's try with a real export). Still to come: cropping pictures (crops are listed for now),
  and a host (cms.inator, docs.inator) building the Picker source.
- **Better PDF and print, from docs.inator** (Randal, 24 Dec): Export ▸ PDF prints today, and that and Export ▸ HTML
  stay on by default ("really, really useful"). docs.inator will do proper PDFs (page setup, running heads, end
  figures); plan for it to plug in through `file.export`, a host function per format (such as `export: { pdf: fn }`),
  handed the editor and the resolved document settings.
  - [x] **Paper-quality printing and PDF** (the first step, for docs.inator and contamination's writing desk): File →
        Print… and ⌘P print the document set as a paper from a frame of its own (serif type, `@page` size and margins,
        page numbers, a running head, figures and tables kept whole with their captions, equation numbers flush right,
        footnotes as notes, hanging references, breaks honored, nothing live-only, never dark), and `printDocument`
        makes the same document without the editor, for a PDF from headless Chrome (`src/editor/print.js`;
        [Printing and PDF](editor.md#printing-and-pdf)). Next: page setup in the document settings, end figures, and
        `export: { pdf: fn }` for docs.inator's own typesetter.
  - [x] **Print: page settings as document settings, with app-specific branding in headers and footers** (0.6.0,
        #149: the Page tab, six header and footer slots, and mastheads with a logo in section blocks) (Randal, 25 Dec: page size, margins, and page numbers become document settings, "and with
        some app-specific branding (headers and footers)").
- A **Tools** menu again (Randal, 24 Dec): Word count first (built: Tools → Count…, with its rules in document
  settings), and more later; optional AI assistance would live here
  too, one day, behind CLAUDE.md's rules. On narrow screens, Undo and Redo buttons (Android has no shake to undo).
- Row 1 (format) and row 2 (insert, with Edit) as icons with labels where needed; a real keyboard menu bar with
  shortcuts shown; buttons scroll sideways on a phone; hiding the toolbar keeps the menus.

**Tables, as their own objects.** In papers, figures and tables are distinct, each numbered on its own (Figure 1,
Figure 2; Table 1, Table 2).
- [ ] **A Table block** wrapping an ordinary Markdown table, so the table stays readable anywhere:
      `{table label:tab:themes | title:"…" | caption:"…" | style:compact}` … `{/table}`. It carries the title, a label
      numbered separately from figures and equations (`{ref tab:themes}` reads "Table 1"), a caption under the table,
      and a style from the site's list (the site's stylesheet decides what each looks like). A data-contract
      addition, Randal's call.
- [ ] **A table editor** (a dialog, like Equation's): a grid to type in; add or remove rows and columns; each column's
      alignment and the header row; **paste from Excel or Google Sheets**; a live preview; writes the Markdown.
      In Tidy view a table is a chip ("▦ Table 1: …") that opens it.
- [ ] **Word import** brings a table's caption across when Word has one (tables already come across, #68).
- [ ] Later: merged cells (Markdown can't express them; a decision of its own), and computed tables from data,
      sharing the computed figures' renderer machinery but with a table's own semantics.

**Document settings** (Randal, 24 Dec 2026; decided): where figures, tables, and notes go, and how figures, tables,
and equations are numbered and worded, per site and per article. See [document settings](document-settings.md).

- [x] Numbering and words, the layers, File → Document settings…, and the `'document'` event.
- [x] Placement of figures, tables, and footnotes (inline, end of section, end), the end order with appendices, and new
      pages before each part; the plan in `numberDocument(…).placement` for servers.
- [x] The Citations group (style and the list's heading, through citation.inator) and bundles: APA 7 and Chicago
      (author–date), each a starting point; the dialog as tabs down the left.
- [ ] Waiting on citation.inator: note-style citations (for "Chicago (notes)") and a sort order separate from the style.
- [x] Footnotes at the foot of each page (`placement.footnotes: page_foot`), for a typesetter; browsers draw and print
      them at the end of their section.
- [ ] Previews on hover, caption positions, `page_foot` in docs.inator's PDF, `figure_per_page`, `caption_sheet`,
      `draft-inator numbers` and KR's build, locking, and site-defined bundles.

## Pages and headers and footers (Randal, 25 Dec 2026; released in 0.6.0, #149)

View → Layout → Pages, the `page` settings (paper, margins, six header and footer slots, numbering), and section
headers and footers as blocks in the text. Next, in this order when asked: **rulers** (Randal: "Rulers can come later"),
then a page limit measured from the laid-out pages instead of estimated, a section
that changes paper or margins, notes at the foot of their page, and line numbers. See [document settings,
"Page"](document-settings.md#page).

## On the list (Randal, 24 Dec 2026; not started)

- **One tag language** for cite, draft, cms, docs, and the hosts: tag word first, `{tag …}` … `{tag otherwise}` …
  `{tag end}` blocks with `case:`, `{access …}` for audiences, and tags draft recognizes but others enforce. The
  spec, with an audit of every tag in use and Randal's decisions (27 Dec 2026), is [tag-language.md](tag-language.md).
- **A launcher for people who'd rather not use the command line.** Christopher needs the local setup (`bin/serve`
  and its relatives, for KR web above all) but isn't at home in Terminal; Randal would use it too ("Set up #93").
  The idea: a very small Mac app (a menu-bar item) that Claude can drive by sending it a request, such as "serve
  branch feature/x of korazonresearch" or "stop", which it runs the right way and shows plainly (what it's doing,
  the address to open, a Stop button). Only known, named actions, never an arbitrary command line, so it's less
  alarming, and safer, than handing Claude a terminal. General enough for any of these projects (draft, cms, KR,
  cite), each declaring its actions in a small file. Where it lives (its own repository, most likely) is Randal's
  call.
- **Accountable citations, the shared PRD** (Theandra, cite.inator, `docs/design/shared-citation-evidence-prd.md` at
  commit `9bb74cb`; read 24 Dec). draft.inator is a required participant and owns the editing side: authoring
  controls; choosing a claim and its citations; **"Does this citation do what I claim it does?"** for one citation
  or a paragraph; review overlays and a document-wide review (assessment, then repair, then a final human pass over
  every citation use); proposed edits as ordinary attributed edits; repair decisions linked to the assessment they
  answer; and the final human review that takes responsibility for an exact version. Model assessments (for
  example, from Claude) are recorded and credited as the model's, never as the human's decision. What draft already
  has towards it: the provenance events (#74), versions (#87), and the merge core's `sources` (#90), which record
  who wrote what. Hosts (docs.inator, cms.inator) store the materials and records. Its owner decisions (section 14)
  come first.
- **Trusted JavaScript for figures** (registered renderers done in 0.6.0; authors' own code not started; see "From
  the contamination writing desk" below). Computed figures (BEST and the contamination desk are good examples): a figure
  whose picture is drawn by registered code from parameters kept in the figure's tag, with its rendered result kept
  per version so an old version still shows the picture it had. Starts from the desk's `js-figure.mjs` and its
  "one `{figure …}` grammar" proposal (branch `handoff/contamination`). Running authors' own code needs its own
  design: a sandbox (an isolated frame under the strict security policy), what it may load, and how results are
  exported.
- **Figures synced with another docs.inator tab** (Randal, 24 Dec 2026; future, not started): a live figure fed by
  something in another tab of the same docs.inator document, such as a data tab, so the figure follows the data
  when it changes. Needs a host contract for naming and reading another tab's content, and a rule for what a version
  keeps (the data as it was, or a reference to it).
- **Settings changes said in words, everywhere** (follow-up to the live-figure review): Compare and Who wrote what say
  a changed `{figure …}`, `{box …}`, or `{cite …}` option in words (`tag-options.js`). Next: the Versions panel's own
  diff (versions.js, compareVersions), merge conflicts inside a tag, a site's own citation keyword, and other tags
  (`{table …}`, `{break …}`).
- **Checking that citations support their claims** (from the shared PRD and Theandra's use cases): a model (Claude,
  through Codex or an API) reads a paragraph with its citations and the cached sources (PDFs included) and says
  whether each source supports the claim, marked as the model's; a person repairs the failures; and a final human
  pass confirms every citation. Algorithms first and AI last still hold: optional, behind rules, and the editor
  works the same without it.
- **Who wrote what: pick several writers to show at once** (e.g. only Randal, Brad, and Theandra).

## The split: cms.inator (Randal, 22 Dec 2026)

draft.inator is the editor for **one text**. Managing a site's content (entries and their fields, people, who may read
and edit what, the entry list, history, media, access checks) becomes **cms.inator**, which uses draft.inator for every
rich-text field. See [cms.inator's PRD](cms-inator-prd.md).

- From 22 Dec 2026, no new CMS behavior goes into draft.inator.
- Milestones 0.5 (except what's done), 0.6's entry list and history, 0.7, and 0.8's access checks below move to
  cms.inator. They stay listed here until cms.inator has its own roadmap.
- What's built and moves: the Details panel, `yaml.js`, `frontmatter.js`, `picker.js`, and `github.js`.
- draft.inator gains a header slot and a body-only mode, so cms.inator can put an entry's fields above the text.
  The `fields` option keeps working until cms.inator 0.1.

## From the contamination writing desk (Randal and Theandra, handoff 23 Dec 2026)

A local writing desk built on draft.inator 0.4.0 for a scientific letter showed what the editor should offer hosts.
draft.inator's share (the host's share is in [cms.inator's PRD](cms-inator-prd.md#lessons-from-the-contamination-writing-desk)):

- [x] **Computed figures as Figures:** a renderer registry (`{figure js:name | …}`, the site registers renderers;
      the manuscript stores parameters, never code), and the Figure grammar published as pure parse and serialize
      helpers so hosts don't re-implement it. Prove it with a second small renderer.
      **Done in 0.6.0 ("live figures", #130):** the registry, the pure module (`src/editor/js-figures.js`), one Figure
      dialog for images and live figures, static stamped SVGs, settings changes said in words in Compare and Who wrote
      what, and the demo's `js:wave`. Contamination's own renderer moving onto it is next.
- [x] **A versions panel behind a host adapter:** Save, Versions, Compare (paragraphs, then words; fields as fields;
      exact source kept), and Restore (appends). The host supplies the history (Git for cms.inator, a local store for
      docs.inator).
      Proposal (24 Dec): [versions, Undo, Save, and the File menu](versions-and-save.md).
- [x] **Merging, prose-aware** (Randal, 24 Dec): three-way merge by paragraph, then sentence and word, markers whole;
      conflicts shown with yours, theirs, and the original, for a person to decide; comparing any two versions.
      Proposal and pure core (`merge.js`): [merging and comparing versions of prose](merging.md); the merge view
      shipped in 0.6.0 (#107).
- [ ] **A decoration hook** so a host can color spans of text (who wrote what), the way Tidy view decorates markers.
      **Who wrote what started** (24 Dec): Tools → Who wrote what (a blame over the versions, with actors and a
      merge's or suggestion's `sources`; unknown stays unknown) and Tools → Compare versions…, drawn in the preview's
      place from the source text. Still to do: the hook itself, to mark the text pane or the formatted preview.
- [ ] **Source maps and stable block identities** from the renderer, so preview alignment and anchors don't have to be
      rediscovered from HTML.
- [x] **Breaks** (`{break page}`, `{break column}`, `{break section | start:… | columns:N}`): a marker in the preview,
      a real break in print, a chip and a dialog to change one.
      Randal (24 Dec): page, column, and section it is; breaks will take more modifiers. Headers and footers per
      section, and `first_page:`, came in 0.6.0 (#149).
- [ ] **A Blocks dialog** for titles, authors and shared affiliations, and disclosures, patterned after Equation.
- [x] **Access variants**, chosen before rendering: `{access …}` (Randal, 24 Dec 2026: one family, tag word first;
      26 Dec: the app declares the conditions), inline, as a block, and in cases, for any number of app-defined
      conditions at once; the preview control, Insert → Access…, Tools → Check anonymity…, File → Download
      this copy, and `conceal` (data contract, "Access conditions"). Contamination's `{anonymous …}` and cms.inator's
      `{only …}` map onto it. Later, each Randal's call: time-based values computed by the host, a frozen-copy record
      (`onCopy`), and access-aware claim and material records.
- [x] **A prose-only proofreading view** for tools like Grammarly that protects markers and math (the Grammarly
      switch in #66 is the first step).
- [x] **Readable cues from DOIs** typed by hand (with cite.inator), offered as suggestions; a writer's own cue is kept
      (#122, #133; released in 0.6.0).
- [x] Superscript, subscript, and strikethrough in prose (#68).

## 0.5: Metadata, entities, and the permission structure (moving to cms.inator)

From `docs/plan-full-editor.md` (decided 21 Nov 2026).

- [x] Front matter edited without disturbing it: only changed keys are written, in their own style (`yaml.js`).
- [x] The Details panel, drawn from a collection's fields (`DRAFT_COLLECTIONS`), with relations from
      `DRAFT_ENTRIES`, and checked on Save (required, patterns, ranges). Shown in the editor demo.

- [ ] A settings panel beside the editor: title, slug, authors, dates, status, excerpt, preview image with alt text,
      tags and topics, SEO and social cards, canonical address, noindex, redirects.
- [ ] Who may see a page (`visibility`: public, unlisted, members, or the site's groups) and who may edit it
      (`editors`), from groups the site declares.
- [ ] Entities in the same editor (Randal, 21 Nov 2026): the settings panel is drawn from each collection's fields,
      read from Sveltia's collection config, so articles, people, topics, and tags all use one editor. Entries that
      are only fields (YAML files) get the fields and no writing pane. Relations (`authors` → people, `topics`) pick
      from their collection.
- [ ] The data contract for these fields, validated in the editor and by a build check.

## 0.6: The article list and article handling (moving to cms.inator)

- [ ] The article list: full-text search, combinable filters (collection, status and open drafts, author, tag,
      visibility, dates, problems such as missing alt text), sorting, chosen columns, saved views, counts per status.
- [ ] History with readable diffs and Restore.
- [x] Recover an unsaved draft: offered, never loaded silently.
- [ ] Unpublish, trash, and restore; scheduled publishing with a scheduled build.

## 0.6 planning: citing from Zotero (issue #40; planning only, after 0.5.1)

Randal keeps his library in Zotero and wants to insert works from it as `{cite …}` markers without leaving the
editor. Not started; nothing here is agreed beyond the split of work, and nothing reads a private library yet.

- **What Randal wants** (25 Nov 2026): a fast library search in the Cite dialog; **Already cited** shown for works
  this page cites; Zotero's curation respected, with any merge reviewed by a person; **Open in Zotero**; a quote and
  a page captured with the citation; a review of relevant updates when a Zotero record changes; and a bibliography file
  for one manuscript.
- **cite.inator owns** reading Zotero's data into records, identity and edition reconciliation, provenance, reviewed
  merges, and the CSL-JSON, BibTeX, and RIS writers (only `toCSL(record)` exists today).
- **draft.inator owns** the picker and its keyboard flow, choosing a library or collection, connection settings and
  credentials, saving the page and its new records together, and the download button that calls cite.inator's
  writers.
- **Who talks to Zotero** (agreed on #40, 25 Nov 2026): for the first prototype, draft.inator owns the web client,
  credentials, permissions, and the connection's lifecycle; cite.inator owns `fromZotero`, reconciliation, the
  reviewed difference, and the serializers. An adapter with an injected `fetch` is extracted only if a second host
  needs one. Web first; local access later, and only if tested (a hosted page reaching `localhost` is restricted by
  browsers); no implicit failover and no automatic two-way sync.
- **A quote with a citation** (`quote:`, proposed by cite.inator for 0.6): the writer's excerpt for that citation,
  next to its locator; draft.inator captures it from the selection. Not written by either project until the contract
  and its tests are agreed. **Who sees it is a site setting** (Randal, 25 Nov 2026), defaulting to readers seeing it
  on hover over the citation; a site can keep quotes private, and then they must never reach anything published or
  exported (tested, not just stated).
- **Smallest prototype:** search one Zotero library read-only through the web API, choose a work, reconcile it
  against the site's works (a match goes to the writer to confirm, never merged silently), insert the marker, and save
  the new record with the page. Direct connectors to other reference managers are deferred; file import and export
  stay in cite.inator's 0.6.

## Equations and cross-references (Randal, 25 Nov 2026)

- [x] LaTeX math, `$…$` and `$$…$$`, drawn by KaTeX as MathML in the preview; mistakes marked with KaTeX's message.
- [x] Labels, never numbers: `{#eq:name}` on equations, `label:fig:name` on figures, `{ref …}` anywhere; numbered
      automatically, by kind, in order, and renumbered when things move.
- [x] `draft-inator check` for math that doesn't parse, missing labels, and labels used twice.
- [ ] Rendering the same way in a site's build (`crossref.js` with KaTeX in Node), starting with korazonresearch.org.
- [x] The Equation dialog: source and live render side by side, a palette (fractions, sums, integrals, Greek,
      matrices), the site's macros, a label field.
- [ ] Completion for `\commands` in the text.
- [x] Word's math in a .docx (Word, Google Docs, LibreOffice) converted to LaTeX, with Open a file.
- [ ] Paste math: MathML on the clipboard (Word, Mathematica, LibreOffice) converted to LaTeX.
- [ ] Footnotes and tables from a .docx; PDF through cite.inator's file reader.
- [ ] Numbered tables (`label:tab:name`).

## Republish elsewhere: Substack first (Randal, 25 Nov 2026; planned, not started)

Write once on the site, with real citations, and republish anywhere without redoing them. Christopher publishes on
Substack as well as korazonresearch.org; Patreon is likely second.

- [ ] **Copy for Substack** (and Patreon), and **Download Markdown**, from the editor. Copy and paste for now; better
      integration (each platform's API or import format) to be explored.
- [ ] What the copy holds: the article as readers see it (headings, italics, quotes, and images at the site's full
      addresses, with credits), without what only works on the site (the citation panel, curator-only notes).
- [ ] Citations as text, "(Bell 1992, 94)", each linking to its reference on the site's article (Randal: better than
      linking out). A References section at the end, each entry linking to its source (DOI, PubMed, or publisher)
      and to the work on the site.
- [ ] "Originally published at …", linking to the article (the canonical copy), worded per site.
- [ ] Checks before copying: unresolved citations, an article with no public address yet, images without alt text.
- [ ] Each platform a small profile (what formatting it keeps, plain links, where the line goes), so Medium, Ghost,
      LinkedIn articles, WordPress, and Joomla are additions, not rewrites.
- **Open question:** automatic text a site may want on every republished copy. The site has no comments, so
  discussion happens on the platform (Substack, say); what, if anything, to add is undecided.
- **Ownership (proposed):** cite.inator formats citations and the reference list without the site's panel, with full
  addresses; draft.inator owns the profiles, checks, copy, and download; the host gives each article's public address
  (an additive data-contract change).

## 0.7: The media library (images) (moving to cms.inator)

- [ ] Browse and search the site's images; details with a sidecar record (alt, credit, license, source, focal point).
- [ ] Where each image is used; unused images; crop and rotate; upload limits; GPS data stripped.
- [ ] `draft-inator figures`: collect each image's provenance from the tags, for hosts that keep records, and check
      for missing alt text or conflicting credits. (Moved from 0.4, Randal, 24 Nov 2026.)
- [ ] Sized copies of figure images in the reference renderer. (Moved from 0.4.)
- Video and audio deferred.

## 0.8: Access checks and more blocks

- [ ] `draft-inator access`: `access.json` for hosts to enforce; a check that fails a pull request if a restricted
      page would leak (public links, sitemap, search index, feeds); CODEOWNERS or an `editors` check.
- [ ] Table, Embed (privacy player), Callout and pull quote; page and glossary links; the Audience block.
- [ ] Site fonts and styles in the preview.

## 1.0: A plug-in other sites use

- [ ] One site file; nothing host-specific left in the blocks (see `origin.md`).
- [ ] JS reference renderers, starting with `{cite …}` as a thin, documented call into citation.inator's
      compiler; packaging decided; docs for a new site.
- [ ] A second site adopts it.

## Stretch: Import citations (with cite.inator) — done in 0.4

- [x] In-text citation parsing and matching against the document's own reference list (cite.inator 0.4.0).
- [x] The site's own works offered for reuse; site-style ids for new works.
- [x] Import review in the editor; one undoable conversion (#23).
- [x] Import review, second round (Randal, 25 Nov 2026; released in 0.4.0): an unmissable "needs importing" indicator with Save blocked,
      three sections (probably right, needs attention, the site already has it), Cancel and Convert always visible,
      unmatched citations kept as flagged placeholders (#34), and a site policy to prefer or require the site's works.
- [ ] Placeholders for citations that do have a reference (cite.inator 0.6.0-preview.0, #34), so Save without
      importing can flag every typed citation.
- [ ] Crossref bibliographic search (cite.inator).

## Exploration: a scholarly writing environment ("write.inator")

Not a milestone or a commitment (issue #35). The question is whether labeled figures and equations,
cross-references, manuscript checks, claim-to-evidence links, and a reviewer-response workflow are draft.inator
improvements, a scholarly preset of draft.inator, or a separate product. Current recommendation: draft.inator features
assembled as a preset, revisited after a small experiment (labeled figures, cross-references, and a check). See
[the exploration](explore-scholarly-writing.md).

## Later, when someone needs them

- **Editing together** (Randal, 25 Nov 2026: level 2). Saving merges the writer's changes into the latest version,
  the way git does: untouched paragraphs go straight through, a paragraph both people changed is shown side by side
  to choose, and front matter merges field by field. A notice says when someone else is editing the page, and since
  when. No live server; live editing (shared cursors) stays out unless real users ask for it. The merge itself:
  [merging and comparing versions of prose](merging.md).

- Gallery, columns, reusable snippets, a site-wide link picker for external sources.
- Glossary auto-linking by use (Randal's note, 20 Nov 2026: link a term's uses, possibly found by embeddings).
