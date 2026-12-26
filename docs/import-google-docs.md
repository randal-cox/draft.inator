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
| Title, Subtitle | `# Title` and an italic line under it; with a Details panel whose title field is empty, and the file replacing the article, they go to the title (and subtitle) field instead |
| Heading 1–6 | `#` to `######` |
| Bulleted and numbered lists, nested | `-` and `1.` items, indented under their parent; a restarted list starts at 1 again |
| Footnotes | `[^1]` in the text, `[^1]: …` at the end, numbered by first reference |
| Tables | GFM tables, the first row the header; a merged cell's text in its first cell, the cells it covered empty (said in the review) |
| Images | `{figure …}` with the image's alt text (Google's Description, else its Title); kept in the browser like an upload |
| Page break | `{break page}` (a break inside a paragraph splits it there) |
| Section break, columns | `{break section}`, with `start:continuous` (or `odd`, `even`) and `columns:2` for a two-column section; a document that starts in columns opens with `{break section \| start:continuous \| columns:N}` |
| Horizontal line | `---` |
| Links, bold, italic, strikethrough, superscript, subscript | `[text](address)`, `**…**`, `*…*`, `~~…~~`, `^…^`, `~…~` |
| Comments, with replies and resolved state | comment threads (once #143 is in; see [Comments](#comments)); until then, listed in the import review |
| Suggestions (suggested edits) | asked about first: Accept all, Reject all, or (with comments) Keep as comments |
| A bordered paragraph, or a table of one cell | proposed as a `{box …}` in the review, with the file's border, colour, and fill, and its bold first line as the title |
| Quote styles (Word's Quote, Intense Quote) | `> …` |

**What doesn't convert,** named in the result line or the review: underlining (Markdown has none), links to a heading in
the same document (kept as their text), lettered and roman list numbers (written 1, 2, 3), the cropping of a picture
(the whole picture comes in), pictures inside a line of text or a table, drawings, text boxes, charts, a table inside a
table, a numbered list that restarts with nothing between it and the list before (Markdown would join them), and
paragraph styles the editor doesn't know (they come in as ordinary paragraphs, named with an example).

## The import review

After an import, everything inferred goes to one dialog, **Review the import** (it is still **Check the captions**
when captions are all there is):

- **Captions** a paper set by hand (as before: [editor.md](editor.md#importing-a-word-file)).
- **Boxes.** Paragraphs with a border round them (consecutive ones with the same border are one box, as Google and Word
  draw them), and tables of one cell (how Randal's event manuscripts draw a box). The text came in as ordinary
  paragraphs; **Make the box** wraps it in `{box | title:"…" | border:… | colour:… | fill:…}` … `{box end}`, with the
  bold first line as the title if ticked; a one-cell table can be kept as a table instead; **Leave as paragraphs**
  changes nothing. A one-cell table with a table caption beside it ("Table 3") is a table, not a box proposal.
- **Notes from the import**, to read: the file's comments (until the editor keeps comments in the text), styles the
  editor doesn't know, and what wasn't carried over.

**Accept all as shown** applies every caption and box as shown, as one undo step. The result bar's **Review the
import** reopens the dialog while anything is left. Suggestions are not in this dialog: they are decided before the
text goes in, because putting the text in either way first would be applying them, or rejecting them, unasked.

## Comments

Comments come from `word/comments.xml`; which is a reply to which, and which threads are done, from
`word/commentsExtended.xml` (`w15:paraIdParent`, `w15:done`). They become draft's comment threads from #143 (on
`feature/comments`, not merged yet): `{comment id:gc1}` … `{comment end | id:gc1}` round the commented words (a
comment with no range is `{comment point | id:gc1}`), and every thread as JSON in `{comment threads}` … `{comment end}`
at the very end of the text, written exactly as #143's `comments.js` writes it (`formatThreads`, checked against it).
Imported ids are `gc1`, `gc2`, …; suggestions kept as comments are `gs1`, …; brought into an article that already has
some, they are renumbered past the article's own, and the threads join its store.

The importer writes threads only where the editor has comments (the editor checks for #143's Comment command), so it
works the moment #143 merges, and never puts comment tags into a page that can't hide them. Without #143 the comments
are listed in the import review, with the words each was on, their replies, and whether they were resolved.

Word records that a thread is done, not who closed it or when: the last message's author and time stand in for
`resolved`. Google's export may leave resolved threads out, and may write a reply as a separate comment with no
`commentsExtended` link; such a reply comes in as a thread of its own.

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
(`tools/gdocs-fixture.js`, writing `test/fixtures/gdocs-adventure.docx`) are made by hand to look like it; they are
not real documents, so a real export may differ in details, and anything new found in one should be added there.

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
  `<w:cols w:num="2"/>`); the body's own `w:sectPr` is the last section's. A section's `w:type` says how *it* starts.
- **Horizontal lines** are an empty paragraph with a bottom border (`w:pBdr/w:bottom`); Word's own is a VML rectangle
  marked `o:hr="t"`, read too.
- **Bordered paragraphs** carry `w:pBdr` with all four sides and `w:shd w:fill`; tables carry borders per cell
  (`w:tcBorders`) or per table (`w:tblBorders`), with `tblHeader` off (the first row is taken as the header anyway).
- **Merged cells:** `w:gridSpan` across, `w:vMerge` `restart` then `continue` down.
- **Comments:** `w:comment` with `w:author`, `w:date`, `w:initials`; ranges `w:commentRangeStart`/`End` and a
  `w:commentReference` run; replies and done state in `commentsExtended.xml` by `w14:paraId`.
- **Suggestions** are tracked changes: `w:ins` (runs) and `w:del` (runs of `w:delText`), with `w:author` and `w:date`;
  a deletion followed by an insertion from the same person is read as one replacement.
- Random bookmarks (`_gjdgxs`, `h.30j0zll`) on headings and at the start are ignored.
