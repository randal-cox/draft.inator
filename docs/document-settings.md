# Document settings (proposal, 24 Dec 2026)

Status: **decided (Randal's answers below); first steps and placement built.** First steps (pull request "Document
settings: first steps"): `src/editor/document.js` with `resolveDocument` and the layers (built-in, site and collection
in `DRAFT_DOCUMENT`, the article's `document:` key or a body-only host's `document` option), numbering (equations
labelled or all, plain or by section) and words, `numberLabels` taking the settings, File → Document settings…, and
the `'document'` event. **Built next** (pull request "Document settings: placement, citations, and bundles"):
placement of figures, tables, and footnotes (inline, at the end of the section, or at the end), the end order with
appendices, a new page before each part, the Citations group (style and the list's heading, through citation.inator
0.6.2), the bundles "APA 7" and "Chicago (author–date)", and the dialog as tabs down the left. Not yet: previews on
hover, captions above or below, `page_foot`, `figure_per_page`, `caption_sheet`, note-style citations and a sort
order of one's own (they wait on citation.inator), `draft-inator numbers` and KR's build, locking, and the other
groups of the second list.

Randal (24 Dec 2026): "In certain contexts, figures and tables go at the end. We need some settings to control this
sort of thing. Where endnotes and tables and figures go, probably some other [things]. Oh, yeah, how to number
equations, tables, and figures. If the tables and figures are numbered together or separately. That sort of thing."

The contamination writing desk asked for the same (`docs/handoffs/contamination/draft-feature-request.md` on
`handoff/contamination`): figures at the end with optional inline thumbnails and hover previews, required new pages
for References and end figures, and "placement and export profiles, not a universal 'APA' switch that silently makes
journal-specific choices."

These settings are about **how one text is laid out and numbered**, so they belong to the editor and its renderer, not
to the CMS. A page's title, authors, and dates are page data (cms.inator); where its figures go and how they're
numbered is the document's own.

## What happens today

| Thing | Numbered | Placed | Worded |
|---|---|---|---|
| Figure (`{figure … \| label:fig:x}`) | Only when labelled, in order, on its own (`numberLabels` in `src/editor/crossref.js`) | Where it is, as its `align`, `width`, and `wrap` say | "Figure 2." before the caption, which is **below** |
| Table (`{table label:tab:x \| …}` … `{/table}`, PR #73) | Only when labelled, on its own | Where it is | "Table 1." before the caption, which is **above**; notes below |
| Displayed equation (`$$…$$ {#eq:x}`) | Only when labelled, in order, on its own | Where it is | "(3)" at its side; a reference reads "Eq. 3" |
| Footnote (`[^1]`) | In the order the text uses them | All at the very end | A raised number |
| Works cited (cite.inator) | By the citation style | At `{cite endnote}` if the text has one, else at the end (before footnotes) | The style's own |
| Break (`{break page}`, `{break column}`, `{break section \| …}`) | | Where it is; print only | |

A reference, `{ref kind:name}`, reads as its label's number in the site's words (`REF_NAMES`, or the `refNames`
option). **Files hold labels, never numbers**, which is what makes every setting below safe: changing one renumbers
the page without touching its text.

## 1. The settings

Every default is today's behaviour, so a page with no settings looks exactly as it does now. "Where" says whether a
setting changes the screen, print, or both; "docs.inator" marks settings only a paper's PDF would use. The editor
keeps them, and its preview shows what it can, but only a print renderer does them fully.

### Numbering

| Setting | Values | Default | Where |
|---|---|---|---|
| `numbering.figures_and_tables` | `separate` (Figure 1, Table 1, Figure 2) or `together` (one sequence: Figure 1, Table 2, Figure 3) | `separate` | both |
| `numbering.equations` | `labelled` (only equations with a label) or `all` (every displayed equation; unlabelled ones get a number nothing can refer to) | `labelled` | both |
| `numbering.equation_style` | `plain` (1), (2) or `by_section` (2.1), restarting at each section | `plain` | both |

### Words

| Setting | Values | Default | Where |
|---|---|---|---|
| `words.fig` | Any short word | `Figure` (or `Fig.`) | both |
| `words.tab` | Any short word | `Table` | both |
| `words.eq` | Any short word, or empty for a bare "(3)" | `Eq.` | both |
| `words.separator` | What follows the number in a caption | `.` ("Figure 2. A mask") | both |

These replace what `refNames` does in code today; a host that passes `refNames` keeps working, and its words win.

### Placement of figures, tables, and footnotes (built)

| Setting | Values | Default | Where |
|---|---|---|---|
| `placement.figures` | `inline`; `section` (at the end of its section); `end`; `end_placeholder` ("[Figure 2 about here]" where it was); `end_thumbnail` (a small copy where it was, linked to the full one) | `inline` | both |
| `placement.tables` | `inline`, `section`, `end`, `end_placeholder` (no thumbnail: a table's thumbnail isn't useful) | `inline` | both |
| `placement.footnotes` | `end` (as today); `section` (at the end of the section that first refers to each); `inline` (after the paragraph, list item, table cell, caption, or heading that first refers to each) | `end` | both |
| `placement.previews` | `off`, or `on`: hover or focus on a reference or thumbnail shows the figure or table with its caption; Escape closes; activating it goes to the real one (**not built yet**) | `off` | screen |
| `placement.end_order` | The order of what collects at the end: `appendices`, `references`, `footnotes`, `tables`, `figures` | `[appendices, references, footnotes, tables, figures]` | both |
| `print.new_page_before` | Any of the same five | none | print |

At the end, figures keep their numbers (numbering follows where the tag is written, not where it's drawn) and lose
their `align`, `wrap`, and `width`, which mean nothing on a page of their own. Footnotes keep one numbering through the
whole text wherever they're drawn. `{cite endnote}` still places the works cited where it is; `end_order` decides
only what has no marker. A section is what `numbering.section_level` says (`##` by default), the same as for
equation numbers by section.

**Appendices** (added while building): the text from its first heading of `section_level` or higher whose words begin
"Appendix" or "Appendices" to the end. Left first in `end_order` (the default) they stay where they're written, so
nothing moves; anywhere else they move to that place, as APA's manuscripts put them after the tables and figures. An
`end_order` that leaves a part out gets it back: appendices first, the others after, in the default order. So the
order written in the first version of this proposal, `[references, footnotes, tables, figures]`, means the same.

The preview and a server follow one plan, `numberDocument(body, settings).placement` (`placeDocument` in
`numbering.js`): the sections, where the appendices start, each figure, table, and footnote with its place, and the end
in order with its new pages. Moving a renderer's footnote list is `placeFootnotesHTML` (`placement.js`, pure), which
works on the list as Python-Markdown and the editor's marked extension draw it and as markdown-it draws it.

### Captions

| Setting | Values | Default | Where |
|---|---|---|---|
| `captions.figures` | `below` or `above` | `below` | both |
| `captions.tables` | `above` or `below` (the title; a table's notes always go under it) | `above` | both |

Randal's reading of #73 ("caption is really the title and notes are the caption") changes the names of a table's
parts; it should be settled first (question 6), so these settings use the right words.

### Notes

| Setting | Values | Default | Where |
|---|---|---|---|
| `notes.footnotes` | `end` (as today) or `page_foot` (at the bottom of the page each is on) | `end` | `page_foot`: print, docs.inator |

Browsers can't put notes at the foot of a printed page, so `page_foot` is for a real typesetter (docs.inator's PDF).
On screen, and in a site's print, footnotes stay at the end.

### Print

| Setting | Values | Default | Where |
|---|---|---|---|
| `print.new_page_before` | Any of `appendices`, `references`, `footnotes`, `tables`, `figures` (**built**: the preview shows the dashed marker) | none | print |
| `print.figure_per_page` | `no` or `yes` (each end figure on its own page) | `no` | print, docs.inator |
| `print.caption_sheet` | `no` or `yes` (end figures drawn without captions; the captions listed together on a page before them, as journals ask) | `no` | print, docs.inator |

One-off breaks stay in the text as `{break page}` (or `{break column}`, or `{break section | …}`); these settings are
for the breaks a document always needs. Both use the same print rule (`.di-break-page` in the data contract's
"Breaks"), so a site that already honours `{break page}` honours these.

### Profiles, now bundles (built)

Randal (answer 5): separate settings first, then **bundles** matching Chicago and APA, named for what they set, with
the proposal's caution about claiming compliance. A bundle is written `document: { bundle: apa-7 }` at any layer:

| Bundle | What it sets |
|---|---|
| `apa-7` ("APA 7") | Citations `apa`, heading "References"; figures and tables `end`; footnotes `end`; end order references, notes, tables, figures, appendices; a new page before each; equations referred to as "Equation" |
| `chicago-author-date` ("Chicago (author–date)") | Citations `chicago-author-date`, heading "References"; figures and tables `inline`; footnotes `end`; end order appendices, notes, references; a new page before References |
| `none` | No bundle (to turn off one a site or collection set) |

- A bundle expands at its layer, before that layer's own keys, so anything written beside it wins. A bundle named at a
  stronger layer (or `none`) replaces a weaker one: what the weaker bundle set, and nothing since changed, goes back to
  the value it had before.
- The dialog names the bundle and what was changed afterwards ("APA 7, changed: figures inline"), lists what it sets,
  and has "Use the bundle's values again". `describeDocument()` gives the same (`bundle.summary`, `bundle.changed`).
- Each is a **starting point**, never a check that a page follows APA, Chicago, or a journal's rules; the dialog says
  so, as the contamination desk insists. "Chicago (notes)" waits on citation.inator, which doesn't yet format note
  citations (see "The Citations group").
- `web`, `manuscript`, and `letter` (below, from the first version) are not built; a site can get the same with its
  own `DRAFT_DOCUMENT` settings. Site-defined bundles are a later step.

| Profile (first version, not built) | What it would set |
|---|---|
| `web` (the default) | Everything as today |
| `manuscript` | Figures and tables `end_placeholder`; `end_order` references, tables, figures; new page before each; `figure_per_page` and `caption_sheet` on |
| `letter` | Figures `end_thumbnail` with previews; new page before references |

### The Citations group (built, as far as citation.inator goes)

| Setting | Values | Default |
|---|---|---|
| `citations.style` | `site` (whatever the site gives citation.inator's compiler), or one of citation.inator 0.6.2's styles: `apa`, `chicago-author-date`, `harvard`, `mla`, `vancouver`, `default` | `site` |
| `citations.heading` | What the list of works is called ("References"); empty for citation.inator's own heading | empty |

The in-text form (author–date, author–page, or numeric) and the list's sort order come with the style (Vancouver is
numeric, in citation order; the others sort by author, year, and title); the dialog says which. draft.inator passes
these to the compiler (`citationOptions(settings, site)`: `citationStyle`, `endnotesHeading`) and formats nothing
itself. Asked of citation.inator (a `cite.inator` issue): note-style citations (footnotes, for Chicago's notes and
bibliography), a sort order separate from the style, and a list of the styles and their in-text form exported by the
bundle rather than read from it.

### More settings for the same dialog (Randal, 24 Dec 2026)

Agreed with Randal as belonging in File → Document settings… too, after the first ones above. Bundles (APA, Chicago)
would mostly set these.

| Group | Settings | Screen / print |
|---|---|---|
| **Citations** (cite.inator's own options) | Style (Chicago author-date, APA, Vancouver, …); what the list is called ("References", "Works cited", "Notes"); DOI and URL links shown; back-links on or off; citations as endnotes or footnotes | Both |
| **Language** | US or UK spelling; quotation-mark style; date format; cite.inator's locale | Both |
| **Headings** | Numbered (1, 1.1) or not; a table of contents, and how deep | Both |
| **Footnotes** | Numbering (1, i, \*); restart each section | Both |
| **Lists** | A list of figures; a list of tables | Both |
| **Page setup** | Paper size (Letter, A4); margins; line spacing (double for manuscripts); font and size; line numbers; page numbers; running head; headers and footers (tied to section breaks) | Print |
| **Audience** | Public copy, or an anonymous reviewer copy (the contamination desk's `{anonymous …}` variants) | Both |
| **Word count** | What counts (references, captions, abstract); a limit, with a warning. The count itself is in a **Tools** menu (Word count, and more later) | Screen |

**cms.inator's notes (24 Dec), to build in:**

- **Pure, for servers.** cms.inator numbers figures and tables on its server, for each group of readers, after taking
  out passages they can't read. So `resolveDocument` and `numberLabels` stay pure: no `window` or `document`,
  importable in Node and in a Cloudflare Worker, with the layers passed in. Body-only hosts pass a `document` option
  and hear a **`'document'` event** when the writer changes a setting, so they write only the changed keys.
- **Audience is not access control.** The "Audience" group (a public or reviewer copy) overlaps with cms.inator's
  passages for certain readers (`{only members}` … `{otherwise}` … `{end only}`), which its server enforces. A preview
  or export setting is fine, but never what keeps words from readers, and **a host can leave the group out**.

**Front matter is content, not a setting** (Randal): title, authors and affiliations, abstract, keywords, and
statements are written in the document (or its page details). A later docs.inator may offer templates that put in
standard parts for a kind of paper; the settings here only say how such parts are set (for example, a title page in
print), never what they say.

### Not now

Kept out to keep this small; each can be added later without changing anything above:

- Figures and tables numbered by section (Figure 2.1), appendix numbering (Figure A1), and subfigures (1a, 1b).
- Numbered headings, and lists of figures and tables.
- Equation numbers on the left, and "Figure" capitalised differently at the start of a sentence.
- Paper size, margins, columns, running heads, page numbers, and line numbers (docs.inator's print profile).
- Section and column breaks: since built, in 0.5.0, as `{break section | …}` and `{break column}` (see "Breaks" in the
  data contract).
- Placing figures at a marker of their own (a `{figures}` line, like `{cite endnote}`): a new grammar, so a contract
  change of its own.
- Audience variants. (The references' heading, once here, is now `citations.heading`.)

## 2. Where they live

| Option | What | Good | Bad |
|---|---|---|---|
| A. In the page | A `document:` key in the front matter | Travels with the text; shows in a diff; KR's build reads it from the same file | Body-only hosts (cms.inator, docs.inator) don't give the editor the front matter |
| B. Site-wide | `window.DRAFT_DOCUMENT`, a new optional global in the data contract, with defaults per collection | One place for a site's house style; no per-page noise | Not per article |
| C. From the host | `mountEditor(el, { document, documentDefaults })` and a `'document'` event | Works when the host keeps page data itself | Each host must store it |
| D. In the text | A `{document …}` line in the body | Survives any host | Clutters the writing; one more grammar |

**Recommendation: A, B, and C together, in layers; not D.** Later layers win, key by key:

1. Built-in defaults (today's behaviour).
2. The site: `window.DRAFT_DOCUMENT`, or `documentDefaults` passed to `mountEditor` (the option wins over the global).
3. The collection: `DRAFT_DOCUMENT.collections.<name>`, when the editor knows the collection.
4. The article: the front matter's `document:` key when the editor holds the whole file; the `document` option when
   it's body-only (cms.inator and docs.inator store it with the page and save it however they keep page data; for a
   Markdown file, as the same `document:` key). Given both, the front matter wins and the console says so.

A `profile:` at any layer expands at that layer, before that layer's own keys. The settings a page ends up with are
one plain object, `resolveDocument(layers)`, in `crossref.js`, so the preview and a site's build can't disagree on
what applies.

What a page's front matter would hold (only what differs from the site):

```yaml
document:
  profile: manuscript
  numbering:
    figures_and_tables: together
    equation_style: by_section
  words:
    fig: Fig.
```

**Round trip.** The `document:` key is written by the minimal-edit writer the Details panel uses (`yaml.js`): only the
keys a writer changes, in their own style; everything else, and keys or values the editor doesn't know, kept byte for
byte. Choosing "Use the site's setting" removes the key, and an emptied `document:` is removed. An unknown value is
shown as "kept as written" and treated as the default. Sveltia's own form must also keep a key it has no field for;
if it doesn't, the site adds `document` to the collection as a hidden object field (to check in Sveltia before
building).

**The KR build.** The site must number exactly as the preview does. One implementation is safest: a
`draft-inator numbers` tool runs `crossref.js` in Node over each page (KR's build already runs Node for
`describeCitation`) and writes, per page, each label's number and words and the resolved settings, which the Python
build reads. KR doesn't yet render `{ref …}` in its build (roadmap, "Equations and cross-references"), so this lands in
that step rather than redoing it. Placement at the end and new pages are layout, which KR's templates do from the same
resolved settings. Python-Markdown's footnotes extension can place footnotes at a marker (`PLACE_MARKER`), so
`end_order` is possible there too.

## 3. The interface

- **File, then Document settings…** opens a dialog with tabs down the left (**built**): General (the bundle), Numbering
  (numbering and words), Placement, and Citations, each a page of labelled fieldsets. The tabs are a tab list: Up and
  Down (or Left and Right) move between them, Home and End go to the first and last. Each control says where its value comes from ("Site:
  separate") and has "Use the site's setting". Print-only settings say "In print and PDF"; docs.inator-only ones are
  shown only when the host says it prints (`document.print: true`), so web writers don't meet switches that do nothing.
- **Live**: the preview changes as a setting changes; Cancel puts it back; Save writes the front matter (or fires
  `'document'` for a body-only host) as one undoable step. A real form: keyboard, labels, and a screen reader's
  fieldset names; no inline handlers.
- **The preview** shows end placement for real: an end section with the figures and tables, "[Figure 2 about here]"
  or a thumbnail where each was, and, with previews on, the figure on hover or focus. Print-only settings show as the
  same dashed marker `{break page}` draws, labelled "New page (from the document settings)", so a writer sees them
  without printing.
- **Cross-references** need nothing new: every `{ref …}` re-reads its number and words each time the page is drawn,
  so switching to `together` turns "Table 1" into "Table 2" everywhere at once, in the preview, in Tidy view's chips,
  and in the Cross-reference dialog's list. A short note in the dialog says so ("References renumber themselves").
- **The status line** names the profile when it isn't the site's, so a writer knows why the page looks different.

## 4. Data contract changes (all additive) and what hosts do

New in the contract:

- `window.DRAFT_DOCUMENT` (optional): `{ profile?, numbering?, words?, placement?, captions?, notes?, print?,
  profiles?: { name: {…} }, collections?: { name: {…} } }`. Unknown keys are ignored, not errors.
- The front matter's `document:` key (optional), with the same shape minus `profiles` and `collections`.
- What a host draws: the end section (`<section class="di-end-figures">`, `<section class="di-end-tables">`), a
  placeholder (`<p class="di-placeholder"><a href="#fig:x">[Figure 2 about here]</a></p>`), a thumbnail
  (`<a class="di-thumb" href="#fig:x"><img …></a>`), and a new page before a section (the `di-break di-break-page`
  marker, the HTML and print rule `{break page}` already uses). Equation numbers by section ("(2.1)") count `##`
  headings unless question 4 decides otherwise.
- `crossref.js` exports `resolveDocument(layers)` and `numberLabels(labelled, settings)` (the second argument
  optional, so today's callers don't change).

In the editor's API (docs/editor.md, not the data contract): `mountEditor` options `document` and `documentDefaults`,
and a third host event, `'document'`, with the article's settings when they change.

| Host | Must do |
|---|---|
| Sveltia sites | Nothing for today's behaviour. To use settings: write `DRAFT_DOCUMENT` from the site file; check Sveltia keeps `document:` |
| korazonresearch.org | Run `draft-inator numbers` in the build and use its numbers and words; honour placement, captions, and new pages in templates and print CSS |
| cms.inator | Keep each entry's settings with its page data (front matter on save), pass `document`, listen for `'document'`; site and collection defaults in its site file |
| docs.inator | The same, plus the print-only settings (`page_foot`, `figure_per_page`, `caption_sheet`) in its PDF, and `document.print: true` |

## 5. Questions for Randal

1. **Where per-article settings live:** the front matter's `document:` key, with site and collection defaults in
   `DRAFT_DOCUMENT` and host options for body-only hosts, as recommended? Or site-wide only for now?
2. **Can writers override the site?** Or may a site lock some settings (a journal-like site fixing its numbering)?
3. **Numbered together:** does each thing keep its word on one counter (Figure 1, Table 2, Figure 3), or does
   everything take one word (Exhibit 1, Exhibit 2)?
4. **By section:** is a section a `##` heading? Are unnumbered sections (an Introduction with no number) counted? And
   should figures and tables follow equations into section numbering now, or later?
5. **Profiles:** ship `web`, `manuscript`, and `letter` as starting points, or only the separate settings at first?
6. **A table's parts** (from #73): title above and caption (now "notes") below? Settle the names before the caption
   settings.
7. **KR's numbers:** one implementation run in Node (`draft-inator numbers`), as recommended, or a Python port that
   must be kept in step?
8. **Contract version:** these are additive; do they go in the next 0.x contract with tables and page breaks, or wait
   for their own?

### Randal's answers (24 Dec 2026)

1. **Yes, both, with cascading precedence:** built-in, then site (and collection), then the article; the article's
   `document:` key wins.
2. **Locking: a good idea, later.**
3. **Numbering figures and tables together: dropped for now.** (One word for both may be why papers rarely do it.)
   Figures and tables keep separate counters.
4. **By section: a setting, off by default.** Numbers restarting at each `##` would be annoying in most papers, but
   some need it, so numbering by section is a choice a document turns on, never automatic.
5. **Profiles: separate settings first, then bundles.** Bundles matching Chicago and APA would be a big win, so they
   come next (named for what they set; the proposal's caution about claiming compliance still applies).
6. **Table parts:** title above, caption below (decided in #73).
7. **KR's numbers: the editor's own numbering code, run in Node,** with a shared test that fails if the two ever
   disagree.
8. **Contract version:** yes, the next 0.x contract, once the open questions are settled.

## 6. Rough build order

1. `resolveDocument` and the numbering settings in `crossref.js` (together or separate, labelled or all, plain or by
   section, words), read from the front matter and `DRAFT_DOCUMENT`; `draft-inator check` honours them. Tests: every
   default matches today; a page round-trips with its `document:` key unchanged; unknown keys kept.
2. `draft-inator numbers`, and KR's build using it, with a test that the preview and the build agree on a sample page.
3. File, then Document settings…, with the minimal-edit write, the host options, and the `'document'` event.
4. Placement: end, placeholder, thumbnail, and `end_order` (**built**, with section placement, footnotes, and
   appendices); previews and caption positions (not yet).
5. Print: new pages from settings in the preview (**built**) and the site's print CSS; `page_foot`, `figure_per_page`,
   and `caption_sheet` with docs.inator.
6. Bundles (**built**: APA 7 and Chicago author–date) and the Citations group (**built**: style and heading).
