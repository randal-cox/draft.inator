# Document settings (proposal, 24 Dec 2026)

Status: **decided (Randal's answers below); first steps, word count, limits, and placement built.** First steps
(pull request "Document settings: first steps"): `src/editor/document.js` with `resolveDocument` and the layers
(built-in, site and collection in `DRAFT_DOCUMENT`, the article's `document:` key or a body-only host's `document`
option), numbering (equations labeled or all, plain or by section) and words, `numberLabels` taking the settings,
File → Document settings…, and the `'document'` event. Word count (pull request "Tools menu and Word count"): the
`word_count` group (which parts count, whether citations do, and a limit; headed What counts in the dialog), Tools →
Count…, and the status line's count by the same rules (`src/editor/wordcount.js`). Limits (pull request "Limit
meter"): limits in characters, paragraphs, and pages besides words, and the limit meter above the text (see
[Limits](#limits)). **Built next** (pull request "Document settings: placement, citations, and bundles"): placement of
figures, tables, and footnotes (inline, at the end of the section, or at the end), the end order with appendices, a
new page before each part, the Citations group (style and the list's heading, through citation.inator 0.6.3), the
bundles "APA 7" and "Chicago (author–date)", and the dialog as tabs on the left with the settings on the right (see
[The dialog](#the-dialog)), and footnotes at the foot of each page (`page_foot`, for a typesetter; a browser draws
them at the end of their section). Not yet: previews on hover, captions above or below, `figure_per_page`,
`caption_sheet`, note-style citations and a sort order of one's own (they wait on citation.inator), `draft-inator
numbers` and KR's build, locking, and the other groups of the second list.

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
| Figure (`{figure … \| label:fig:x}`) | Only when labeled, in order, on its own (`numberLabels` in `src/editor/crossref.js`) | Where it is, as its `align`, `width`, and `wrap` say | "Figure 2." before the caption, which is **below** |
| Table (`{table label:tab:x \| …}` … `{/table}`, PR #73) | Only when labeled, on its own | Where it is | "Table 1." before the caption, which is **above**; notes below |
| Displayed equation (`$$…$$ {#eq:x}`) | Only when labeled, in order, on its own | Where it is | "(3)" at its side; a reference reads "Eq. 3" |
| Footnote (`[^1]`) | In the order the text uses them | All at the very end | A raised number |
| Works cited (cite.inator) | By the citation style | At `{cite endnote}` if the text has one, else at the end (before footnotes) | The style's own |
| Break (`{break page}`, `{break column}`, `{break section \| …}`) | | Where it is; print only | |

A reference, `{ref kind:name}`, reads as its label's number in the site's words (`REF_NAMES`, or the `refNames`
option). **Files hold labels, never numbers**, which is what makes every setting below safe: changing one renumbers
the page without touching its text.

## 1. The settings

Every default is today's behavior, so a page with no settings looks exactly as it does now. "Where" says whether a
setting changes the screen, print, or both; "docs.inator" marks settings only a paper's PDF would use. The editor
keeps them, and its preview shows what it can, but only a print renderer does them fully.

### Numbering

| Setting | Values | Default | Where |
|---|---|---|---|
| `numbering.figures_and_tables` | `separate` (Figure 1, Table 1, Figure 2) or `together` (one sequence: Figure 1, Table 2, Figure 3) | `separate` | both |
| `numbering.equations` | `labeled` (only equations with a label) or `all` (every displayed equation; unlabeled ones get a number nothing can refer to) | `labeled` | both |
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
| `placement.footnotes` | `end` (as today); `section` (at the end of the section that first refers to each); `inline` (after the paragraph, list item, table cell, caption, or heading that first refers to each); `page_foot` (at the foot of the page each is referred on: see [Notes](#notes)) | `end` | both |
| `placement.previews` | `off`, or `on`: hover or focus on a reference or thumbnail shows the figure or table with its caption; Escape closes; activating it goes to the real one (**not built yet**) | `off` | screen |
| `placement.end_order` | The order of what collects at the end: `appendices`, `references`, `footnotes`, `tables`, `figures` | `[appendices, references, footnotes, tables, figures]` | both |
| `print.new_page_before` | Any of the same five | none | print |

At the end, figures keep their numbers (numbering follows where the tag is written, not where it's drawn) and lose
their `align`, `wrap`, and `width`, which mean nothing on a page of their own. Footnotes keep one numbering through the
whole text wherever they're drawn. `{cite endnote}` still places the works cited where it is; `end_order` decides
only what has no marker. A section is what `numbering.section_level` says (`##` by default), the same as for
equation numbers by section.

**Appendices** (added while building; Randal, 25 Dec 2026, question 2: the heading is enough for now, no marker): the text from its first heading of `section_level` or higher whose words begin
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

Randal (25 Dec 2026, question 1): one setting for footnotes, so the first version's `notes.footnotes: page_foot` is
now a fourth value of `placement.footnotes` (**built**).

- **`page_foot`** means the foot of the page each note is referred on. `numberDocument(…).placement` gives each
  footnote `place: 'page_foot'` and its section, so a typesetter (docs.inator's PDF) can put it there.
- **Browsers can't**, on screen or in print: no browser has `float: footnote` (Chromium, Dec 2026). So the preview and
  File → Print… draw these notes at the end of the section that first refers to each, as `section` does, with the
  classes `di-notes-section di-notes-page-foot`. On screen the group starts with one line, "At the foot of each page in
  a typeset PDF; in a browser, here." (`.di-notes-said`, `PAGE_FOOT_WORDS`), which print hides. The setting's own
  label and help in the dialog say the same.
- Its Placement example reads "Text …, then notes (in a typeset PDF, at each page’s foot)".

### Print

| Setting | Values | Default | Where |
|---|---|---|---|
| `print.new_page_before` | Any of `appendices`, `references`, `footnotes`, `tables`, `figures` (**built**: the preview shows the dashed marker) | none | print |
| `print.figure_per_page` | `no` or `yes` (each end figure on its own page) | `no` | print, docs.inator |
| `print.caption_sheet` | `no` or `yes` (end figures drawn without captions; the captions listed together on a page before them, as journals ask) | `no` | print, docs.inator |

One-off breaks stay in the text as `{break page}` (or `{break column}`, or `{break section | …}`); these settings are
for the breaks a document always needs. Both use the same print rule (`.di-break-page` in the data contract's
"Breaks"), so a site that already honors `{break page}` honors these.

### Bundles, in place of profiles (built)

Randal (answer 5): separate settings first, then **bundles** matching Chicago and APA, named for what they set, with
the proposal's caution about claiming compliance. Randal (25 Dec 2026, questions 3 and 4): APA 7 as built (figures and
tables at the end, no placeholder) is right as a starting point, and the first version's `web`, `manuscript`, and
`letter` profiles are **dropped** in favor of bundles; site-defined bundles may come later. A bundle is written
`document: { bundle: apa-7 }` at any layer:

| Bundle | What it sets |
|---|---|
| `apa-7` ("APA 7") | Citations `apa`, heading "References"; figures and tables `end`; footnotes `end`; end order references, notes, tables, figures, appendices; a new page before each; equations referred to as "Equation" |
| `chicago-author-date` ("Chicago (author–date)") | Citations `chicago-author-date`, heading "References"; figures and tables `inline`; footnotes `end`; end order appendices, notes, references; a new page before References |
| `none` | No bundle (to turn off one a site or collection set) |

- A bundle expands at its layer, before that layer's own keys, so anything written beside it wins. A bundle named at a
  stronger layer (or `none`) replaces a weaker one: what the weaker bundle set, and nothing since changed, goes back to
  the value it had before.
- **Customized, never None.** Once a setting a bundle set is changed, Start from reads "APA 7 (customized)", and the
  line under the dialog's title "APA 7 (customized) · figures inline" (`bundleChoiceLabel`, `bundleLineText`). The
  front matter still says `bundle: apa-7`, with the changed keys beside it. "APA 7" is listed just below the
  customized entry: choosing it puts the bundle's values back, after a confirm that says how many changes it undoes
  ("Use APA 7’s values again? This undoes 2 changes."). Only this document's changes go; one made by the site or the
  collection isn't the document's to undo. (A separate "Custom" choice was the alternative; it would need a value of
  its own in the front matter, or one that remembers its base, where "(customized)" needs neither.) The General tab
  lists what the bundle sets and marks what was changed. `describeDocument()` gives the same (`bundle.summary`,
  `bundle.changed`).
- Each is a **starting point**, never a check that a page follows APA, Chicago, or a journal's rules; the dialog says
  so, as the contamination desk insists. "Chicago (notes)" waits on citation.inator, which doesn't yet format note
  citations (see "The Citations group").
- A site wanting something else sets its own `DRAFT_DOCUMENT` settings. Site-defined bundles are a later step.

### The Citations group (built, as far as citation.inator goes)

| Setting | Values | Default |
|---|---|---|
| `citations.style` | `site` (whatever the site gives citation.inator's compiler), or one of citation.inator 0.6.3's styles: `apa`, `chicago-author-date`, `harvard`, `mla`, `vancouver`, `default` | `site` |
| `citations.heading` | What the list of works is called ("References"); empty for citation.inator's own heading | empty |

The in-text form (author–date, author–page, or numeric) and the list's sort order come with the style (Vancouver is
numeric, in citation order; the others sort by author, year, and title). The Citations tab's example shows one
citation and its entry as citation.inator formats them in the chosen style (with no compiler, a line says how the
style cites in the text instead). draft.inator passes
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
| **Audience** | Which copy: built instead as the preview control, by the app's own conditions (`{access …}` passages: data contract, "Access conditions") | Both |
| **Word count** (built) | What counts (references, captions, abstract); a limit, with a warning. The count itself is in a **Tools** menu (Word count, and more later) | Screen |

**cms.inator's notes (24 Dec), to build in:**

- **Pure, for servers.** cms.inator numbers figures and tables on its server, for each group of readers, after taking
  out passages they can't read. So `resolveDocument` and `numberLabels` stay pure: no `window` or `document`,
  importable in Node and in a Cloudflare Worker, with the layers passed in. Body-only hosts pass a `document` option
  and hear a **`'document'` event** when the writer changes a setting, so they write only the changed keys.
- **Audience is not access control.** The "Audience" group (a public or reviewer copy) overlaps with cms.inator's
  passages for certain readers (`{only members}` … `{otherwise}` … `{end only}`, now `{access members}` … `{access otherwise}` … `{access end}`), which its server enforces. A preview
  or export setting is fine, but never what keeps words from readers, and **a host can leave the group out**.

**Front matter is content, not a setting** (Randal): title, authors and affiliations, abstract, keywords, and
statements are written in the document (or its page details). A later docs.inator may offer templates that put in
standard parts for a kind of paper; the settings here only say how such parts are set (for example, a title page in
print), never what they say.

### Layout (built)

| Setting | Values | Default | Where |
|---|---|---|---|
| `layout.clear_at` | `0` to `6`: a heading written with `#`s, of this level or above, starts below any floated figure or box before it; `0` for never | `2` (`#` and `##`) | both |

Randal (25 Dec 2026): "stopping by header value is interesting too". The renderer puts an empty
`<div class="di-clear">` before such a heading, only when a float came before it; `{break wrap}` stops the wrapping
anywhere ([data contract, Breaks](data-contract.md#breaks-050)). In the dialog it is the Layout group.

### Word count (built)

| Setting | Values | Default | Where |
|---|---|---|---|
| `word_count.body` | `true` or `false`: paragraphs and lists | `true` | screen |
| `word_count.headings` | `true` or `false` | `true` | screen |
| `word_count.abstract` | `true` or `false`: a section headed exactly "Abstract" | `true` | screen |
| `word_count.quotes` | `true` or `false`: block quotes | `true` | screen |
| `word_count.captions` | `true` or `false`: figure captions; table titles and captions | `false` | screen |
| `word_count.tables` | `true` or `false`: table cells | `false` | screen |
| `word_count.footnotes` | `true` or `false` | `false` | screen |
| `word_count.references` | `true` or `false`: the works cited list, and a section headed References, Bibliography, Works cited, Literature cited, or Reference list | `false` | screen |
| `word_count.citations` | `true` or `false`: citations count as their cue words | `false` | screen |
| `word_count.limit` | A whole number; `0` for none | `0` | screen |

The defaults keep what the status line counted before (body text, headings, and quotes; no citations). Front matter,
code, and displayed math never count; inline math is one word (docs/editor.md, "Count", has every rule).

### Limits

Randal (24 Dec 2026): "a LIVE display of word counts and the optional word limit. Instead of numbers, something like a
progress bar. The app may define limits in terms of words, characters, paragraphs, pages, etc. Hopefully not a lot of
those together! And then the percent shown up top as you write, with a hover telling you what this is."

Built (pull request "Limit meter"): limits in any of five units, from any layer, so a CMS or docs.inator can set them
app-wide (`window.DRAFT_DOCUMENT`, `documentDefaults`, a collection) and an article can change one. Each counts by
the What counts rules above (`src/editor/limits.js`, pure).

| Setting | Values | Default | Where |
|---|---|---|---|
| `word_count.limit` | Words: a whole number; `0` for none (as before). `word_count.limits.words` is another way to write it (read, never written; in one layer, `limit` wins) | `0` | screen |
| `word_count.limits.characters` | Characters with spaces; `0` for none | `0` | screen |
| `word_count.limits.characters_no_spaces` | Characters without spaces; `0` for none | `0` | screen |
| `word_count.limits.paragraphs` | Paragraphs; `0` for none | `0` | screen |
| `word_count.limits.pages` | Pages, estimated; `0` for none | `0` | screen |
| `word_count.words_per_page` | Counted words a page, for the estimate; 1 or more | `500` | screen |

For every page of a site (or, under `collections`, of one kind of page), in JavaScript:

```js
window.DRAFT_DOCUMENT = { word_count: { limits: { words: 4000, characters: 25000, pages: 10 } } };
```

For one article, in its front matter, a block map, one key a line (a map written on one line, `{ … }`, is kept as
written but not read, as everywhere in `document:`):

```yaml
document:
  word_count:
    limit: 3000
    limits:
      pages: 8
```

**Pages are an estimate.** draft.inator has no page layout of its own (print is the browser's, with its own fonts and
paper), so a page is `words_per_page` counted words: 500 by default, about a single-spaced page of 12-point type with
one-inch margins (250 for double-spaced). The meter and Count say "about 6.5 of 10 pages", and the meter's text says
how pages are estimated.

**The limit meter.** A thin bar between the menus and the text, shown only when at least one limit is set, and hidden
by the host option `meter: false`. It shows the limit closest to full, with a small percent ("81%"); near the limit
(90% or more) it takes a warning color, and over it a distinct color, full, with the percent past 100 ("112%").
Hovering or focusing it shows every limit: "3,240 of 4,000 words (81%), set by the site; and 18,200 of 25,000
characters (72%)." Clicking it, or Enter, opens Tools → Count…, which lists each limit with a bar. It is a
`role="meter"` with `aria-valuenow` (the percent, 100 at most), `aria-valuemax` (100), and `aria-valuetext` (the
words); crossing 90% and crossing 100% are each said once, not on every keystroke. It is drawn with the status line's
count, when the preview is, so typing costs nothing more. The status line keeps "4,212 / 4,000 words".

### Page

Built (pull request "Paged preview"; Randal, 25 Dec 2026: "you are already at the point of being a full-featured
layout engine … We need some UI around headers and footers: page numbers, page counts (considering sections, for
example). Rulers can come later. The cheesier way to do headers and footers without rulers is six segments"). For
View → Layout → Pages and File → Print. Every default is what printing did before: the paper by the reader's country,
its own margins, the title at the upper right from the second page, and the page number at the foot.

| Setting | Values | Default | Where |
|---|---|---|---|
| `page.size` | `auto` (Letter in the US and Canada, A4 elsewhere), `a4`, `letter`, `legal`, `a5`, or `custom` (the two below) | `auto` | print, Pages |
| `page.width`, `page.height` | A custom paper's sides, read only when `page.size` is `custom`: each a CSS length from `50mm` to 10 meters, `1000cm` (about 2 to 393 in). Without both, the paper is `auto`'s | empty | print, Pages |
| `page.orientation` | `portrait` (the paper as it is: a custom one as written), or `landscape` (the longer side across; margins stay on the sides they name) | `portrait` | print, Pages |
| `page.margin.top`, `.right`, `.bottom`, `.left` | A CSS length (`20mm`, `2cm`, `0.75in`, `54pt`, `1pc`, `72px`, or `0`); empty for the paper's own (25 mm by 30 mm on A4, 1 in by 1.25 in on Letter, and an inch or less, by its size, on a custom paper) | empty | print, Pages |
| `page.header.left`, `.center`, `.right` | A template: one line, up to 200 characters, with tokens | `''`, `''`, `{title}` | print, Pages |
| `page.footer.left`, `.center`, `.right` | The same | `''`, `{page}`, `''` | print, Pages |
| `page.first_page` | `same`, `no_header` (the footer stays), or `blank` (neither) | `no_header` | print, Pages |
| `page.section_first_page` | The first page of each section after the first: `same` or `no_header`; a section break's `first_page:` (`same`, `no_header`, or `blank`) wins, and later sections keep it until one sets another | `same` | Pages, the drawn print |
| `page.numbering.start` | The number the first numbered page gets; 1 or more | `1` | print, Pages |
| `page.numbering.from_section` | Pages before this section have no number; 1 or more | `1` | print, Pages |
| `page.numbering.restart_at_sections` | `true` or `false`: each section's first page gets the first number again | `false` | print, Pages |

**The six slots** are the cheap way to do headers and footers without rulers: upper left, center, and right, and
lower left, center, and right. Each is a short template; its tokens:

| Token | Reads |
|---|---|
| `{page}` | This page's number; empty before numbering starts |
| `{pages}` | The last page's number, counting without restarts (start − 1 + the pages from where numbering starts) |
| `{section}` | The title of this page's section: its first heading at `numbering.section_level` (`##`), else its first heading |
| `{heading}` | The first heading that starts on this page, or else the last one before it: headings at `numbering.section_level` (`##`) and above. In the drawn pages (the editor's Pages and Print); empty in `printHTML`'s CSS |
| `{section-page}`, `{section-pages}` | This page's place in its section, from 1, and how many pages the section has |
| `{title}` | The document's title: the front matter's `title`, else the first heading |
| `{date}` | The front matter's `date` (an ISO date written out long, in the reader's locale), else today's |
| `{author}` | The front matter's `author`, else `authors` ("A & B", "A, B, & C") |

A token it doesn't know stays as written. Sections are the parts of the text between section breaks
(`{break section}`).

**A section's own headers and footers** are written in the text, as blocks, so their words stay ordinary prose that
spelling and grammar checkers (Grammarly) can see, not values hidden in a chip (Randal, 25 Dec 2026):

```
{break section}

{header right}
Part two: {section}
{header end}

## Keeping them standing
```

A block sets one slot for its whole section, from wherever it is in the section (before the next section break, or the
end of the text). It is never drawn in the text (in Web view, print's text, or the word count); only in the page
margins. The rules:

- **The six settings are the defaults.** A block overrides one slot. A block before the first section break sets the
  first section's (recommended over making such blocks the document's defaults: the settings stay the one place for
  every section's slots, and a host's branding, below, stays a setting).
- **Inheritance.** A section with no block for a slot keeps the one the section before had, and so on back to the
  settings; it doesn't go straight back to the settings. An empty block (`{footer left}` then `{footer end}`) clears a
  slot from there on.
- **Two blocks for one slot in one section:** the first wins (it's the one nearest the section's start), and the
  second is reported in the status line's "to fix" list and on its chip.
- **A section that starts part way down a page** (`{break section | start:continuous}`): Word's rule. The page it
  starts on keeps the header and footer it started with; the section's own take over from the next page that begins
  in it, and so does a restart of the page numbers. `{section-pages}` counts every page that holds any of the
  section, the shared one included, and that page is its `{section-page}` 1.
- **A section's first page** (Randal's review): `{break section | first_page:no_header}` (or `same`, or `blank`)
  says what the new section's first page carries, the way `page.first_page` does for the document's first page. A
  short option on the break, not prose. Later sections keep it, as they keep slots, until a break sets another; with
  none, `page.section_first_page`. The page a continuous section starts on is the section before's, so the rule
  applies from the next page, where its headers take over. CSS print can't do it, so a document that uses it prints
  the drawn pages.
- **Images and formatting.** A block's text may hold `**strong**` and `*emphasis*`, and a block whose first line
  starts with an image is a masthead: the image on the left, vertically centered and as tall as the text beside it,
  the next line in large type and the rest small under it (Randal's test: an icon, then the title, then a small
  subtitle):

  ```
  {header left}
  ![Example Press](example-press-mark.svg)
  **Example Press**
  Notes from the river towns
  {header end}
  ```

  Recommended over a `layout:brand` option: nothing new to learn, and the text stays prose. The image obeys the page's
  `img-src` policy (an SVG prints crisply); the demo's `?sample=pages` has one, a synthetic mark.
- `{break section | start:odd}` and `even` add a blank page when needed (Pages layout and the drawn print), with
  nothing in its margins.

**In Document settings, the Page tab** shows a small page, to scale, with six buttons where the headers and footers
print (each a hint of what it says, the chosen one highlighted) and the margins drawn as dashed lines. Choosing a
header or footer reveals its editor beside the page: its text, the tokens, how it reads on page 2, a note when the
section being written in has its own block, and **Edit for this section in the text**, which goes to that block (its
text selected) or writes one at the section's start from the setting's text, keeping what was changed in the dialog.
Simple text and tokens stay settings, the document's defaults; anything richer is written in the text, where the full
editor and Grammarly work. Choosing a margin (an arrow in each: ↔ in the strips at the page's sides, ↕ on its top and bottom dashed
lines) reveals the margins in the same place: four sides with units, or one value with **Same on all sides**. Clicking a
header or footer in Pages layout opens this tab on that slot, for that page's section. Insert → Header or footer
writes a block at the cursor.

**Branding from the app.** A host passes headers and footers like any setting, in `window.DRAFT_DOCUMENT` or
`documentDefaults` (`{ page: { header: { left: 'Hollowmere Review' } } }`), per collection too; an article changes a
slot in Document settings, and a section with a block.

**Pages are measured in Pages layout**, by the browser laying out the paper document (`src/editor/paginate.js`): the
page limit (`word_count.limits.pages`) is still the estimate below, for now; Randal (25 Dec 2026): it should use the
real page count in Pages layout, a follow-up.

### Not now

Kept out to keep this small; each can be added later without changing anything above:

- Figures and tables numbered by section (Figure 2.1), appendix numbering (Figure A1), and subfigures (1a, 1b).
- Numbered headings, and lists of figures and tables.
- Equation numbers on the left, and "Figure" capitalized differently at the start of a sentence.
- Line numbers, line spacing, and the font (docs.inator's print profile). Paper size, margins, headers and footers, and
  page numbers: since built ("Page", above). Rulers: later.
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

1. Built-in defaults (today's behavior).
2. The site: `window.DRAFT_DOCUMENT`, or `documentDefaults` passed to `mountEditor` (the option wins over the global).
3. The collection: `DRAFT_DOCUMENT.collections.<name>`, when the editor knows the collection.
4. The article: the front matter's `document:` key when the editor holds the whole file; the `document` option when
   it's body-only (cms.inator and docs.inator store it with the page and save it however they keep page data; for a
   Markdown file, as the same `document:` key). Given both, the front matter wins and the console says so.

A `bundle:` at any layer expands at that layer, before that layer's own keys. The settings a page ends up with are
one plain object, `resolveDocument(layers)`, in `crossref.js`, so the preview and a site's build can't disagree on
what applies.

What a page's front matter would hold (only what differs from the site):

```yaml
document:
  bundle: apa-7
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

### The dialog

- **File, then Document settings…** opens a wide dialog (`min(56rem, 100vw − 32px)`, docked on the left so the
  preview stays in view) with **tabs on the left and the settings on the right** (**built**; Randal, 25 Dec 2026: "The
  document settings are now getting complicated and need disclosures. And possibly more breathing room."). The tabs:
  **General** (the bundle), **Numbering** (numbering and words), **Placement**, **Citations**, **What counts** (the
  word count and limits), **Layout** (where text stops wrapping, `layout.clear_at`), and **Page**. Page says "Nothing
  to set here yet" until the paged preview lands: a setting with `group: 'page'` shows in its tab with no change to the
  dialog (`DOCUMENT_TABS` in `src/editor/document-dialog.js`).
- **The tabs** are a tab list: Up and Down (or Left and Right) move between them and show each, Home and End go to the
  first and last, and only the selected tab is in the Tab order. The last tab shown is remembered for the session
  (`sessionStorage`). In a narrow window (under 40rem) the tabs go across the top and scroll sideways.
- **Common settings first; rare ones in a disclosure**, closed by default, whose summary says what it holds while
  closed: "More numbering options" (where a section starts, the equation word, and the caption separator), "More
  placement options" (the end order and new pages), "More citation options" (the list's heading), and "Other limits"
  (characters, paragraphs, pages, and words a page). Disclosures are the editor's shared one
  (`src/editor/disclosure.js`), and their open or closed state is remembered for the session.
- **Where a value comes from** shows only when it isn't the built-in default, as a quiet badge: "Set by the site",
  "Set by the collection", "Set in this document", "From APA 7", or "From the site’s APA 7". A setting this document
  sets has **Reset**, whose name and hover say what it goes back to. Help is one short line; longer help is on hover
  (and read to a screen reader as the control's description).
- **The bundle stays in view** at the top while there is one, as one compact line ("APA 7", or "APA 7 (customized) ·
  figures inline"); with none, nothing shows there. The line stays, though Start from names the bundle too, because
  Start from is only on the General tab and the changes are made on the others. **Cancel and Save stay in view** at
  the foot; only the settings scroll. No sentence says what the buttons or the selector already show (Randal, 25 Dec
  2026: "you talking out loud"): the footer says where settings are kept only when a body-only host keeps them on its
  own Save ("Kept when the page is saved.") or not at all.
- **Examples beside the settings**, in place of the old "Reads as" line at the foot (Randal: "show examples where
  relevant"). Each updates as the settings change: **Numbering**, "see Eq. 1", "(1)", "Figure 1.", and "Table 1.";
  **Placement**, what each section holds and what collects at the end ("Text with figures and tables" / "References →
  Notes"); **Citations**, one citation this page makes (else the site's first work) and its entry, as citation.inator
  formats them (`bridge.citeSample`; left out without the compiler); **What counts**, the word count with these
  settings. Beside the settings in a wide dialog, above them in a narrow one (a container query), and sticky while the
  settings scroll.
- **The selected tab** is filled across its whole row with a tint of the look's accent (in every look, light or
  dark), with no stripe or outline. The focus ring shows only for keyboard focus (`:focus-visible`), inside the
  row's edge, so selection and focus read as one shape. Print-only
  settings say "In print and PDF". docs.inator-only ones could be shown only when the host says it prints
  (`document.print: true`), so web writers don't meet switches that do nothing (not built).
- **Live**: the preview changes as a setting changes; Cancel puts it back; Save writes the front matter (or fires
  `'document'` for a body-only host) as one undoable step. A real form: keyboard, labels, and a screen reader's
  fieldset names; no inline handlers.
- **The preview** shows end placement for real: an end section with the figures and tables, "[Figure 2 about here]"
  or a thumbnail where each was, and, with previews on, the figure on hover or focus. Print-only settings show as the
  same dashed marker `{break page}` draws, labeled "New page (from the document settings)", so a writer sees them
  without printing.
- **Cross-references** need nothing new: every `{ref …}` re-reads its number and words each time the page is drawn,
  so switching to `together` turns "Table 1" into "Table 2" everywhere at once, in the preview, in Tidy view's chips,
  and in the Cross-reference dialog's list. A short note in the dialog says so ("References renumber themselves").
- **The status line** could name the bundle when it isn't the site's (not built).

## 4. Data contract changes (all additive) and what hosts do

New in the contract:

- `window.DRAFT_DOCUMENT` (optional): `{ bundle?, numbering?, words?, placement?, print?, citations?, layout?,
  word_count?, collections?: { name: {…} } }`. Unknown keys are ignored, not errors.
- The front matter's `document:` key (optional), with the same shape minus `collections`.
- What a host draws: the end section (`<section class="di-end-figures">`, `<section class="di-end-tables">`), a
  placeholder (`<p class="di-placeholder"><a href="#fig:x">[Figure 2 about here]</a></p>`), a thumbnail
  (`<a class="di-thumb" href="#fig:x"><img …></a>`), and a new page before a section (the `di-break di-break-page`
  marker, the HTML and print rule `{break page}` already uses). Equation numbers by section ("(2.1)") count `##`
  headings unless question 4 decides otherwise.
- `crossref.js` exports `resolveDocument(layers)` and `numberLabels(labeled, settings)` (the second argument
  optional, so today's callers don't change).

In the editor's API (docs/editor.md, not the data contract): `mountEditor` options `document` and `documentDefaults`,
and a third host event, `'document'`, with the article's settings when they change.

| Host | Must do |
|---|---|
| Sveltia sites | Nothing for today's behavior. To use settings: write `DRAFT_DOCUMENT` from the site file; check Sveltia keeps `document:` |
| korazonresearch.org | Run `draft-inator numbers` in the build and use its numbers and words; honor placement, captions, and new pages in templates and print CSS |
| cms.inator | Keep each entry's settings with its page data (front matter on save), pass `document`, listen for `'document'`; site and collection defaults in its site file |
| docs.inator | The same, plus the print-only settings (`placement.footnotes: page_foot`, `figure_per_page`, `caption_sheet`) in its PDF, and `document.print: true` |

## 5. Questions for Randal

1. **Where per-article settings live:** the front matter's `document:` key, with site and collection defaults in
   `DRAFT_DOCUMENT` and host options for body-only hosts, as recommended? Or site-wide only for now?
2. **Can writers override the site?** Or may a site lock some settings (a journal-like site fixing its numbering)?
3. **Numbered together:** does each thing keep its word on one counter (Figure 1, Table 2, Figure 3), or does
   everything take one word (Exhibit 1, Exhibit 2)?
4. **By section:** is a section a `##` heading? Are unnumbered sections (an Introduction with no number) counted? And
   should figures and tables follow equations into section numbering now, or later?
5. **Profiles:** ship `web`, `manuscript`, and `letter` as starting points, or only the separate settings at first?
   (Answered below, and since: dropped in favor of bundles.)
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
8. **Contract version:** yes, the next 0.x contract, once the open questions are settled (released in 0.6.0).

## Settings cascades: app, site, collection, document, viewing

A plan (Randal, 24 Dec 2026: apps such as cms.inator and docs.inator need general settings of their own for what
counts, cascading into documents). Nothing here is built beyond the per-viewing switches in Tools → Count….

**The cascade, weakest first.** Each layer overrides the one before it, key by key (`describeDocument` in
`src/editor/document.js`):

| Layer | Who sets it | Saved where | In `LAYERS` |
|---|---|---|---|
| Built-in | draft.inator | in the code | `builtIn` |
| App | the host app (cms.inator, docs.inator) for everything it edits | the app's own settings | through `site` today (below) |
| Site | a site's house style | `window.DRAFT_DOCUMENT`, or `documentDefaults` | `site` |
| Collection | one kind of page (essays, papers) | `DRAFT_DOCUMENT.collections.<name>` | `collection` |
| Document | this page | the front matter's `document:` key, or the host's `document` option for a body-only host | `host`, `article` |
| Viewing | the writer, for what they are looking at now | **never saved**: in memory for the session | not a layer of the page (below) |

**How a host gives app-wide defaults today, with nothing new.** An app has three ways in, all existing:

- `window.DRAFT_DOCUMENT` for what holds across the app (and `collections` for each kind of page). An app that hosts
  several sites writes the site's own values over its app defaults before it mounts the editor (with `mergeLayers`).
- `mountEditor(el, { documentDefaults })`, merged over `DRAFT_DOCUMENT` into the same `site` layer (the option wins).
  This is the simplest place for an app's defaults, but since it wins over `DRAFT_DOCUMENT`, an app whose sites also
  set `DRAFT_DOCUMENT` merges the site's values over its own (`mergeLayers(app, site)`) and passes the result.
- `mountEditor(el, { document })`, the `host` layer, for a body-only host that keeps the page's settings itself.

So an app's general settings and a site's house style share the `site` layer: the host merges them (app first, site
over it) before passing them in. That is enough while one party sets both. If they must be told apart in the dialogs
("From: App" against "From: Site"), an `app` layer goes in `LAYERS` between `builtIn` and `site` (additive:
`describeDocument` takes `{ app }`, `LAYER_NAMES.app = 'App'`, and a `mountEditor` option `appDocument`), recorded in
the data contract.

**The viewing layer sits on top and is never saved.** It is applied after `describeDocument`, to the settings a page
ended up with, for one dialog (`forThisCount(settings, choices)` in `wordcount-dialog.js`): today only what counts
(each part, and citations), not the limit, numbering, or words. It never reaches the front matter, the `'document'`
event, or the status line; it lasts while the page is open (kept in memory, per editor), and the dialog says when it
differs: "Matches the document's settings" or "Changed for this count", with **Save to document** (writes the
differing keys into the article layer, with Undo) and **Restore**. A later tool that wants its own
viewing choices (Proofread's rules, the reveal check's strictness) uses the same pattern: start from the resolved
settings, keep the difference in memory, show the state, and offer both buttons and a link to Document settings.

**Showing where each value comes from.** `describeDocument` already returns `from[path]`, the layer that set each
setting, and Document settings shows it ("From: Site", "Set for this article", "Use the site's setting"). For the
cascade to read well:

- Document settings keeps saying the layer for each value; with an `app` layer it would also say "From: App".
- Count's switches compare with the document's settings as resolved, so they never need to know which layer set a
  value; its hint could name the layer of a part that differs ("Captions: from the site, not counted").
- A setting the app locks (question 2 above, "later") would show as fixed, with the layer that fixed it.

**What's missing.**

- A host UI for editing app-level (and site-level) settings: today they are code or a site file (`DRAFT_DOCUMENT`).
  cms.inator and docs.inator would each need a settings page that writes them, ideally drawn from the same `SETTINGS`
  list the dialog uses, so the two never disagree.
- A separate `app` layer, if apps and sites must be told apart (above).
- Locking a setting at a layer, so a writer can't override it below.
- Viewing choices for anything but what counts.

**Open questions for Randal, with recommendations.**

1. **An `app` layer of its own, or apps share the `site` layer?** Recommend sharing `site` (through
   `documentDefaults`) until a host needs "From: App" in the dialogs; then add `app` additively.
2. **Who edits app settings?** Recommend each app draws its own settings page from draft.inator's `SETTINGS`
   (exported for that), rather than draft.inator shipping one, since each app stores settings differently.
3. **Per-viewing choices: session or nothing?** Chosen: in memory for the session (until the page is closed or
   reloaded), never in storage, so reopening Count keeps what you switched, and the dialog says so. The alternative,
   starting fresh every time, is one line to change if you prefer it.
4. **Should Count offer "Use these for the document"?** Chosen (Randal, 24 Dec 2026): yes, **Save to document**,
   shown only while the switches differ, with Undo; and **Restore** for the other way.
5. **Should the viewing layer reach the limit (count against a different limit just now)?** Recommend no: a limit
   belongs to the document (or the venue), and changing it for a viewing invites mistakes.
6. **Locking (from question 2 above):** recommend it come with the app layer, so an app or journal site can fix what
   counts for every document.

## 6. Rough build order

1. `resolveDocument` and the numbering settings in `crossref.js` (together or separate, labeled or all, plain or by
   section, words), read from the front matter and `DRAFT_DOCUMENT`; `draft-inator check` honors them. Tests: every
   default matches today; a page round-trips with its `document:` key unchanged; unknown keys kept.
2. `draft-inator numbers`, and KR's build using it, with a test that the preview and the build agree on a sample page.
3. File, then Document settings…, with the minimal-edit write, the host options, and the `'document'` event.
4. Placement: end, placeholder, thumbnail, and `end_order` (**built**, with section placement, footnotes, and
   appendices); previews and caption positions (not yet).
5. Print: new pages from settings in the preview (**built**) and the site's print CSS; `page_foot` (**built** as a
   value, drawn at the end of the section in a browser; at the page's foot in docs.inator's PDF), `figure_per_page`,
   and `caption_sheet` with docs.inator.
6. Bundles (**built**: APA 7 and Chicago author–date) and the Citations group (**built**: style and heading).
