# Importing from Google Docs

Three ways in, one pipeline. A Google Doc reaches draft as Google's **Word export** (File → Download → Microsoft Word,
then File → Import a file…), as **pasted text** (copy in the Doc, paste in draft), or through a **host's own source**
(File → Google Docs…, where a host such as cms.inator signs in to Google and hands draft the file). All three end in
the same Markdown and the same import review. Nothing is guessed silently: what draft can only infer (a box, a
caption) waits for a person to confirm it, and what it can't carry is named, never dropped. No language model is
involved anywhere.

For writers, the short version is in the [writer's guide](writers.md#from-google-docs).

## What converts

| In the Google Doc | In draft |
|---|---|
| Title, Subtitle | With a Details panel (a host with front matter, or the demo's `?sample=details`) whose title field is empty, and the file replacing the article, they go to the title (and subtitle) field. If the title field already has a title, it is kept: the file's Title comes in as `# Title` (and an italic line), and the review offers it ("Use … as the page's title?"). In a body-only host (no title field, as the demo's other samples) the Title is the first heading |
| Heading 1–6 | `#` to `######` |
| Bulleted and numbered lists, nested | `-` and `1.` items, indented under their parent; a restarted list starts at 1 again |
| Footnotes | `[^1]` in the text, `[^1]: …` at the end, numbered by first reference |
| Tables | GFM tables, the first row the header; a merged cell's text in its first cell, the cells it covered empty (said in the review) |
| A table inside a table's cell (a character sheet) | the outer table kept; the inner one flattened into its cell's text, row by row: a row of two cells as "Name: value", others joined with " · ", rows separated by "; " (named in the import notes). Nested tables are on the roadmap, under Someday |
| Headers and footers | header and footer blocks in the text (`{header left}` … `{header end}`, [Pages layout](editor.md#pages-layout)): a paragraph's alignment says its slot (left, center, right), and with tabs, its tab stops (Word's Header style: center, then right); a header drawn as a table of three cells is read cell by cell. The page number and count (Word's PAGE and NUMPAGES fields) become `{page}` and `{pages}`. The first section's blocks go at the top (after the title); a later section's, where its header changes, just after its section break (an empty block clears a slot). Pictures in a header, different even-page headers, and a first page's own header are named |
| The page: paper, margins, first page | offered in the review as page settings (**Use the file's page setup**): Letter, A4, Legal, A5, or a custom width and height, landscape when the file's first section is (a later section turned the other way is named), the margins in inches, whether the first page has its header (Word's "different first page"), the first page number, and, when the file has headers or footers, the default ones (`{title}`, `{page}`) cleared, since the file's are in the text. Never put in unasked |
| Centered and right-aligned paragraphs | align blocks, `{align center}` … `{align end}` and `{align right}` … `{align end}`, one for each run of consecutive paragraphs set the same way (see [Alignment](#alignment)) |
| Images | `{figure …}` with the image's alt text (Google's Description, else its Title); kept in the browser like an upload. Its size in the file comes too, as `width:NN%` of the column it sits in (the section's page width less its margins, and one column of several): a half-inch icon in a three-inch column is `width:17%`, not its 1000 pixels. A floating picture with text wrapped round it gets `align:left` or `align:right` (the side it sat on) and `wrap:yes`. A crop is named, with how much came off each side (cropping is for later) |
| A picture in a table of one cell (a frame) | the picture as a figure; the frame is named |
| Page break | `{break page}` (a break inside a paragraph splits it there) |
| Section break, columns | `{break section}`, with `start:continuous` (or `odd`, `even`) and `columns:2` for a two-column section; a document that starts in columns opens with `{break section \| start:continuous \| columns:N}`. A section's properties sit at its **end** in Word's XML, so its columns apply to the text before them (see [Google's export](#googles-export-as-draft-reads-it)) |
| Horizontal line | `---` |
| Links, bold, italic, strikethrough, superscript, subscript | `[text](address)`, `**…**`, `*…*`, `~~…~~`, `^…^`, `~…~` |
| Underlining | `++underline++`, an addition to Markdown (see [Underlining](#underlining)). A link's underline (Google underlines every link by hand) isn't underlining |
| Table of contents | left out, with a note ("use draft's own"): Google's (a content control marked "Table of Contents", holding a TOC field) and Word's TOC field alike |
| A link to a heading in the document | `[text](#slug)`: the heading's anchor as hosts make them (its words in lower case, punctuation gone, spaces as hyphens; a repeated heading `-1`, `-2`). To a caption with a label, `{ref fig:N}` when its words are "Figure N", else `[text](#fig:N)`. To any other bookmark: its text, counted and named |
| Comments, with replies and resolved state | comment threads (#143; see [Comments](#comments)) |
| Suggestions (suggested edits) | asked about first: Accept all, Reject all, or (with comments) Keep as suggestions, each to accept or reject here |
| A bordered paragraph, or a table of one cell | proposed as a `{box …}` in the review, with the file's border, color, and fill, and its bold first line as the title |
| Quote styles (Word's Quote, Intense Quote) | `> …` |

**What doesn't convert,** named in the result line or the review: links to a bookmark that isn't a heading or a
labeled caption (kept as their text), lettered and roman list numbers (written 1, 2, 3), the cropping of a picture
(the whole picture comes in; each crop is listed), the frame round a picture, the indent at the start of a paragraph (a
tab, which Markdown would read as code), pictures inside a line of text or a table, drawings, text boxes, charts, a
table inside a table (flattened into its cell's text), the alignment of centered and right-aligned list items,
pictures in headers and footers, a numbered list that restarts with nothing between it and the list before (Markdown would join
them), and paragraph styles the editor doesn't know (they come in as ordinary paragraphs, named with an example).

## Underlining

Markdown has no underline, and `_x_` can't be it: in CommonMark `_x_` is already emphasis, the same as `*x*`, so it
would change text that is already written. draft writes `++underline++`, markdown-it's insert/underline convention
(markdown-it-ins), and draws it as `<u>`. It is **an addition to Markdown** (docs/data-contract.md, "The Markdown"): a
host renders it with markdown-it-ins (as `<ins>`), or its own small rule, or leaves it as text. `++` after a letter or
digit (`C++`), with a space just inside, or as `+++` is text; `\+\+` is two plus signs. Format → Underline (⌘U,
Ctrl+U), the toolbar's U, and the context menu's Format ▸ Underline write it.

## Alignment

Markdown can't center a paragraph, so centered and right-aligned paragraphs (a title page's lines, a date set flush
right) come in as align blocks ([the data contract](data-contract.md#aligned-text-070); Randal, 26 Dec 2026).
Consecutive paragraphs with the same alignment are one block; a heading among them goes in too:

```
# The Fen Road

{align center}
A module for four players

by the Lantern Guild
{align end}

{align right}
Printed in the marsh
{align end}
```

Left (and justified, and Word's `start`) is the page's usual alignment, so it is never written. The file's Title and
Subtitle are the page's title and subtitle, which a host may take into its own fields, so they stay out of a block. A
run stops at a box proposal's edge (a block never crosses a box), and centered list items stay a list, their alignment
listed under **Not carried over**. The line after the import says how many align blocks were written.

## The import review

After an import, everything inferred goes to one dialog, **Review the import** (it is still **Check the captions**
when captions are all there is):

- **Captions** a paper set by hand (as before: [editor.md](editor.md#importing-a-word-file)).
- **Boxes, one decision per look.** Paragraphs with a border round them (consecutive ones with the same border are one
  box, as Google and Word draw them), and tables of one cell (how Randal's event manuscripts draw a box). The text came
  in as ordinary paragraphs. Each example is drawn as the file drew it (Randal, round 3): its border, color, and fill,
  and its width as a share of the column (a table's `w:tblW`; a paragraph's indents), with its first paragraphs inside
  and the look said in words under it, so a person sees what they're replacing. A long document draws the same kind of
  box many times (Randal, 26 Dec 2026: "It is a
  little onerous to click Make a box a LOT of times"), so proposals with the same look (where they came from, the
  border's width, style, and color, and the fill) are **one group**: its first example, "12 like this", and one
  choice for all of them: **Make boxes**, **Keep tables** (tables of one cell), or **Leave as paragraphs**; a **Box
  style**: as in the file (`{box | border:… | style:… | fill:…}`), a preset (the site's or the built-in ones: only
  its name is written, `{box note}`), or **a box style named…** here (`{box tip | style:dotted | fill:#efefef}`: the
  name with the file's look). A style named here becomes **a site preset** (Randal: yes): the editor knows it at once,
  and hands it to the host to keep (the `boxes` option's `save`, [data contract](data-contract.md#windowdraft_boxes-the-sites-box-presets-060));
  with that, the boxes are written with the name alone (`{box tip}`) and follow the preset when the site changes it.
  A name that is already a preset's means that preset, as it is. **Use the
  bold first line as the title** where there is one ("1 of 4 have one"). **Choose one by one** opens the group into
  its items, for exceptions; a look with one proposal is shown on its own, as before. A one-cell table with a table
  caption beside it ("Table 3") is a table, not a box proposal.
- **Captions of the same shape** (the same kind, on the same side, with the same paragraphs proposed) are grouped the
  same way: an example, a count, **Attach all**, **Leave all as text**, **Number them**, and **Choose one by one**.
  A caption with a choice to make (two figures it could belong to) is always shown on its own.
- **Notes from the import**, to read: the file's Title, offered when the page's title was already filled; styles the
  editor doesn't know; and what wasn't carried over.

**Accept all as shown** applies every group and item as set, as one undo step. The result bar's button counts
decisions, not items: "Review the import (3 decisions, 70 items)". The result bar's **Review the
import** reopens the dialog while anything is left. Suggestions are not in this dialog: they are decided before the
text goes in, because putting the text in either way first would be applying them, or rejecting them, unasked.

## Comments

Comments come from `word/comments.xml`; which is a reply to which, and which threads are done, from
`word/commentsExtended.xml` (`w15:paraIdParent`, `w15:done`). They become draft's comment threads (#143):
`{comment id:gc1}` … `{comment end | id:gc1}` round the commented words (a
comment with no range is `{comment point | id:gc1}`), and every thread as JSON in `{comment threads}` … `{comment end}`
at the very end of the text, written exactly as #143's `comments.js` writes it (`formatThreads`, checked against it).
Imported ids are `gc1`, `gc2`, …; suggestions kept are `gs1`, …; brought into an article that already has
some, they are renumbered past the article's own, and the threads join its store.

The importer writes threads only where the editor has comments (a host can turn them off with `comments: false`), and
never puts comment tags into a page that can't hide them; there the comments are listed in the import review, with the
words each was on, their replies, and whether they were resolved. Every message keeps its author and time from the
file. Comments inside a table of one cell (a box) keep their anchors.

Word and Google record that a thread is done, not who closed it or when, so nobody is guessed at (Randal, 26 Dec
2026): `"resolved": { "by": "Unknown", "at": "", "actor": { "kind": "system" }, "imported": true }`. The thread
shows "Resolved by Unknown (when isn't known)"; reopening and resolving it again records a real name and time. Google's export may leave resolved threads out, and may write a reply as a separate comment with no
`commentsExtended` link; such a reply comes in as a thread of its own.

**Who a comment is from.** A host whose people go by other names than the ones in the file (or who sign comments left
from a shared account, "XY: …") passes rules in the `import` option: `commenters: { aliases: { 'Jo Writer': 'jo' },
prefixes: { 'XY:': 'xy' } }`. An alias maps a name as the file writes it to a person id; a prefix maps the start of a
comment's words to a person id, and leaves the words. The message keeps `actor: { id, kind: 'human' }`, and its name is
the person's in `people`. Nothing is hard-coded, and with no rules the names are the file's.

## Paste

When the clipboard holds Google Docs' HTML (its `id="docs-internal-guid-…"`), the paste becomes Markdown: headings,
paragraphs, emphasis read from the spans' styles (Google's outer `<b style="font-weight:normal">` is not bold), links,
lists by `aria-level` (a nested list is often a sibling of its parent item), tables (merged cells as above), horizontal
rules, and pictures as figures still needing alt text and a copy the site keeps (Google's image addresses stop
working). A small box by the cursor then asks **Formatted** (the default) or **Text** (the words as copied), as it
does for cells pasted from a spreadsheet. A plain paste (Paste as text, ⌘⇧V) carries no HTML and stays plain; HTML
from anywhere else is the browser's own paste, as before; cells from Google Sheets still become a table.

## A host's own Google Docs source

draft never holds Google credentials. A host that can sign in to Google adds a source, and draft feeds whatever it
returns into the same import:

```js
mountEditor(el, {
  import: {
    sources: [{
      id: 'gdocs',
      label: 'Google Docs…',
      pick: async editor => {
        const file = await pickGoogleDoc();               // the host's Google Picker, with its own OAuth token
        if (!file) return null;                           // closed: nothing is brought in
        const docx = await exportFromDrive(file.id);      // Drive's export as .docx
        return { name: file.name + '.docx', docx };       // or { name, html } (Drive's HTML export)
      }
    }]
  }
});
```

1. **Sign in** with the host's own OAuth client (Google Identity Services' token client in the browser, or the host's
   server), asking for `https://www.googleapis.com/auth/drive.file`: access only to files the person picks.
2. **Pick** with the Google Picker API (`google.picker.PickerBuilder`, `ViewId.DOCUMENTS`, the token and the host's
   developer key and app id). The person chooses a Doc; the host gets its id and name.
3. **Export** with the Drive API: `GET https://www.googleapis.com/drive/v3/files/{id}/export?mimeType=application/vnd.openxmlformats-officedocument.wordprocessingml.document`
   with `Authorization: Bearer <token>`, read as an `ArrayBuffer`. Prefer the `.docx` export: it carries footnotes,
   comments, suggestions, page and section breaks, and image descriptions. `mimeType=text/html` also works
   (`{ name, html }`): footnotes and comments come through as links, and pictures as Google's temporary addresses.
4. **Return** `{ name, docx }`. draft asks about suggestions, asks Replace or Insert when the article has text, writes
   the Markdown, keeps the pictures like uploads (`onUpload` gets each one), and opens the import review.

Exports are limited to 10 MB by Drive. The token, the Picker, and the export stay in the host; draft sees only the
file. A host's Content Security Policy needs Google's script and API hosts for the Picker, not draft's.

## Google's export, as draft reads it

Google's `.docx` differs from Word's in ways the importer handles. The test fixtures
(`tools/gdocs-fixture.js`, writing `test/fixtures/gdocs-adventure.docx` and `gdocs-field-guide.docx`) are made by hand
to look like it; they are not real documents. The field guide copies the shapes and counts a real, long export showed
(26 Dec 2026), with invented words: anything new found in a real one should be added there the same way.

- **Styles by id:** `Title`, `Subtitle`, `Heading1`…`Heading6`, and `Normal` named "normal" in lower case. No
  `Hyperlink` style: links are blue (`1155cc`) and underlined by hand, so underlining inside a link isn't counted as lost.
- **Toggles written out:** `<w:b w:val="1"/>`, `<w:i w:val="0"/>`, on every run, with `w:rsid…="00000000"` and
  `<w:rtl w:val="0"/>`; runs split at every change, joined again when their emphasis is the same.
- **One list per `w:num`,** each with its own `w:abstractNum`; a list restarted at 1 is a new `w:num`. Levels by
  `w:ilvl`, bullets by `numFmt` `bullet` (glyphs ●, ○, ■), numbers by `decimal`, `lowerLetter`, `lowerRoman`.
- **Footnotes** have separators with ids `-1` and `0`, and each note's first run is a superscript `w:footnoteRef`.
- **Pictures** are `wp:inline` with `docPr name="image1.png"` and the alt text's Description in `descr` (its Title in
  `title`); every picture has `<a:srcRect b="0" l="0" r="0" t="0"/>`, so only non-zero values mean a crop.
- **Page breaks** are `<w:br w:type="page"/>`, often at the start of the next paragraph's runs (a heading's, say).
- **Sections** end at a paragraph whose `w:pPr` holds a `w:sectPr` (`w:type` `nextPage` or `continuous`,
  `<w:cols w:num="2"/>`, sometimes with a `w:col` per column); the body's own `w:sectPr` is the last section's. The
  properties sit at the **end** of the section they describe, so a `w:cols` applies to the text before it, never after;
  a section's `w:type` says how *it* starts. A document with a short one-column opening and the rest in two columns has
  a `w:sectPr` (no columns) in its opening's last paragraph and `w:cols w:num="2"` in the body's own: it comes in as
  the opening, then `{break section | columns:2}`, then everything else. The Web view draws such a section as one long
  two-column flow; View → Layout → Pages (#149) shows it as pages, as printing does.
- **Table of contents:** a `w:sdt` whose `w:docPartGallery` is "Table of Contents", holding a `TOC \h \u \z \t …`
  field and a `w:hyperlink w:anchor` to each heading's bookmark, with the page number after a tab.
- **Floating pictures** are `wp:anchor` with `wp:wrapSquare`, placed by `wp:positionH relativeFrom="column"` and a
  `wp:posOffset`; sizes are `wp:extent cx/cy` in EMU (914400 to the inch).
- **Horizontal lines** are an empty paragraph with a bottom border (`w:pBdr/w:bottom`); Word's own is a VML rectangle
  marked `o:hr="t"`, read too.
- **Bordered paragraphs** carry `w:pBdr` with all four sides and `w:shd w:fill`; tables carry borders per cell
  (`w:tcBorders`) or per table (`w:tblBorders`), with `tblHeader` off (the first row is taken as the header anyway).
- **Merged cells:** `w:gridSpan` across, `w:vMerge` `restart` then `continue` down.
- **Comments:** `w:comment` with `w:author`, `w:date`, `w:initials`; ranges `w:commentRangeStart`/`End` and a
  `w:commentReference` run; replies and done state in `commentsExtended.xml` by `w14:paraId`.
- **Suggestions** are tracked changes: `w:ins` (runs) and `w:del` (runs of `w:delText`), with `w:author` and `w:date`;
  a deletion followed by an insertion from the same person is read as one replacement.
- Bookmarks (`_gjdgxs`, `h.30j0zll`) on headings are what links in the document point at: a link to one becomes a
  link to the heading's anchor. Others are ignored.
