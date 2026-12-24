# The writer's guide

For anyone writing in draft.inator's editor, on a site that has it or in the
[live demo](https://randal-cox.github.io/draft.inator/demo/editor/), where nothing you do is sent anywhere. You don't
need to know any markup: every block has a form. The last part covers the Cite and Figure blocks inside
[Sveltia CMS](#in-sveltia-cms).

A site chooses what its editor offers, so some items below may be missing from yours (a site that saves, exports, or
prints its own way leaves those out of File, and Equation appears only where maths is on). ⌘ means Ctrl on Windows
and Linux.

Contents: [The editor at a glance](#the-editor-at-a-glance) · [File](#file) · [View](#view) · [Insert](#insert) ·
[Format](#format) · [Citations](#citations) · [Figures](#figures) · [Equations and cross-references](#equations-and-cross-references) ·
[Tables](#tables) · [Footnotes, breaks, and other marks](#footnotes-breaks-and-other-marks) ·
[Saving and versions](#saving-and-versions) · [When someone else saved too](#when-someone-else-saved-too) ·
[Bringing in a Word file](#bringing-in-a-word-file) · [Importing typed citations](#importing-typed-citations) ·
[Keys](#keys) · [In Sveltia CMS](#in-sveltia-cms) · [If something looks wrong](#if-something-looks-wrong)

## The editor at a glance

- **The menu bar** (File, View, Insert, Format) holds everything. Left and Right move between menus, Down opens one,
  Escape closes it; each item shows its shortcut.
- **Two rows of buttons** under it are shortcuts: the first formats (heading, bold, italic, strikethrough,
  superscript, subscript, link, code, lists, quote); the second inserts (Equation, Figure, Table | Footnote, Citation,
  Cross-ref | Horizontal rule, Page break), with **Edit** for the block at the cursor. On a phone each row scrolls
  sideways.
- **The text** on the left is Markdown, the plain text the page is saved as. **The preview** on the right shows it as
  readers will see it, and keeps to where you're writing: click anywhere and the same passage is brought into view.
- **The status line** at the bottom counts words, citations, and anything to fix ("2 to fix": hover for the list).

## File

| Item | What it does |
|---|---|
| **New**, **Open…** | Start a new document, or open another, where the site has a list of documents |
| **Import a file…** | Bring a Word file (`.docx`), Markdown, or text file into this article: replacing it, or at the cursor. See [Bringing in a Word file](#bringing-in-a-word-file) |
| **Import citations…** | Turn citations typed as "(Bell, 1992, p. 94)" into real citations. See [Importing typed citations](#importing-typed-citations) |
| **Save** (⌘S) | Does what the Save button does: on most sites, sends your changes to be reviewed. Where versions are kept, it also keeps a *saved* version |
| **Save a named version…** | Keeps a version with a name you give ("sent to the editor") |
| **Versions…** | The list of versions beside your text: compare, restore, or undo one. See [Saving and versions](#saving-and-versions) |
| **Start again from the sample** | In the demo: puts the sample text back |
| **Document settings…** | How this text is numbered and worded. See below |
| **Export ▸ Markdown (.md)** | Downloads the text exactly as written |
| **Export ▸ HTML (.html)** | Downloads one web page you can open or send anywhere, with citations, figures, tables, and maths as the preview shows them, and its pictures inside it |
| **Export ▸ PDF (by printing)…** | Opens Print: choose "Save as PDF" |
| **Print…** (⌘P) | Prints just the article, without the editor around it, honouring page, column, and section breaks |

**Document settings…** says how this text is numbered and worded, without touching what you wrote:

- **Which equations are numbered:** only those with a label (the usual), or every equation on its own line.
- **Equation numbers:** plain, (1), (2), or by section, (2.1), (2.2), starting again at each `##` heading (or
  another level you choose). Figures and tables keep plain numbers.
- **Words:** what a figure is called ("Figure" or "Fig."), a table, an equation in a reference ("Eq. 3", "Equation
  3", or just "(3)"), and what follows the number in a caption.

Each setting says where its value comes from: built in, your site's house style, or set for this article. The
preview follows every change at once; **Use the site setting** puts one back. **Save** (or **Apply**, on some sites)
keeps your changes; **Cancel** forgets them.

## View

| Item | What it does |
|---|---|
| **Arrangement ▸** | Side by side, stacked, write only, or preview only |
| **Audience ▸** | **Public** or **Reviewer copy**: which copy the preview shows. In the reviewer copy, wording for the public copy is left out and a banner says so; Print and Export → HTML follow what the preview shows. It hides nothing from anyone: it's a way to see a copy, not to protect one. See [Anonymous reviewer copies](#anonymous-reviewer-copies) |
| **Tidy: markers as chips** | Shows each citation, piece of maths, and reference as a small chip, and each figure and table as a card, so the text reads easily. Click a chip (or press Enter just before it) to open its form; arrows step over it; Backspace removes it whole, and Undo brings it back. The text itself never changes. Turn it off to see the markers as written |
| **Toolbar buttons** | Hides or shows the two rows of buttons (the menus stay) |
| **Grammarly** | Shown only when the Grammarly extension is installed. Off by default, because Grammarly reads citations and maths as mistakes; turn it on to let it check the text |
| **Plain: just the text** | Nothing but your text, filling the window. Escape (or Exit, at the top right) leaves it |
| **Proofread: just the prose** | Only your paragraphs, headings, list items, quotes, and footnotes, one box each, where Grammarly and the browser's spelling check can work. Citations, maths, references, and code show as grey words you can't change. **Done** (or Escape) puts your changes back into the article as one step that Undo takes back; **Discard changes** leaves without writing. If a grey word is deleted or moved, that paragraph is marked and left as it was, with **Restore this paragraph** |

The editor remembers your arrangement and these switches in your browser, where the site allows it.

## Insert

| Item | What it does |
|---|---|
| **Equation…** (⌘M) | The Equation dialog. See [Equations and cross-references](#equations-and-cross-references) |
| **Figure…** | The Figure form: an image with alt text, caption, credit, and placement. See [Figures](#figures) |
| **Table** | The table editor. See [Tables](#tables) |
| **Footnote** | Puts a numbered mark after the cursor and a line for the note at the end of the article, and takes you there to type it |
| **Citation…** | The Cite form. See [Citations](#citations) |
| **Cross-reference…** | Refers to a numbered equation, figure, or table ("see Eq. 2"), chosen from a list; the number follows it wherever it moves |
| **Horizontal rule** | A line across the page |
| **Break ▸** | A page, column, or section break. See [Footnotes, breaks, and other marks](#footnotes-breaks-and-other-marks) |
| **Anonymous wording…** | Two wordings for one passage: what the public copy says, and what reviewers read instead (or nothing). Select words first and they fill in the public wording. See [Anonymous reviewer copies](#anonymous-reviewer-copies) |
| **Edit the block at the cursor** (⌘E) | Opens the form of the citation, figure, equation, reference, table, or break the cursor is in. Shown when Tidy is off (with Tidy on, click the chip) |

## Format

Heading 1, Heading 2, Heading 3; **Bold** (⌘B), **Italic** (⌘I), Strikethrough, Superscript, Subscript; **Link**
(⌘K); Code (inside a line) and Code block; Quote; Bulleted list and Numbered list. Each puts the Markdown around the
selected words (or the lines the cursor is on), and Undo takes it off again.

## Citations

1. Put the cursor where the citation belongs, usually just before the full stop.
2. Choose **Citation** (button or Insert menu).
3. Under **Works cited here**, choose the work. Type part of an author's name, a year, or a title to narrow the list.
4. Fill in what you need, and leave the rest empty: **Page or section** (`12`, `pp. 4–6`), **Words before it**
   (`see also`), **How it reads** (the usual "(Bell 1992)", or "Bell (1992)" for a sentence that names the author),
   and **Topics** (each tick is a vote for what the work is about).
5. To cite several works at once, "(Bell 1992; Turner 1969)", choose **Add a work**.
6. Save the form.

The preview shows the citation as it will read; the text holds a short marker, which you never need to type:

```
{cite bell-1992-ritual | cue:"Bell 1992" | locator:12}
```

`cue:` tells anyone reading the file which work it is. Older pages say `note:`, which becomes `cue:` when you save.
You can add your own `comment:"…"`: it stays in the file and readers never see it.

**Changing one.** Open it (click its chip, or put the cursor in it and choose Edit). Nothing you didn't touch changes.
**Other settings in this citation** appears only when there are some; leave it alone unless asked. Choosing a
different work marks the page, words before it, and topics, which were written for the old work: choose **Keep** or
**Clear** for each, then save.

`{cite endnote}` on a line of its own says where the list of works cited goes; without it, the list goes at the end.
`{cite list …}` places a reading list. Neither is a citation, so neither opens in the form.

## Figures

1. Put the cursor on an empty line where the image belongs, and choose **Figure**.
2. Under **Image**, drop an image file, or choose **Browse** to upload one or pick one the site already has.
3. Fill in **Alt text**: what the image shows, for someone who can't see it. It's required.
4. Add a **Caption**, and the image's **Credit**, **Licence**, and **Source**.
5. Give it a **Label** (`fig:depth`) to number it ("Figure 1") and refer to it with a cross-reference.
6. Choose **Alignment** (left, right, centre, wide, full), **Width**, and whether text **wraps** around it, or leave
   them for the site's usual layout. Save.

The preview shows the image at once, before it's published. A caption can hold a citation, a cross-reference, and
maths, written as in the article; citations in captions count as cited.

## Equations and cross-references

Choose **Equation** (⌘M). Type LaTeX, or build it with the palette (fractions, roots, sums, integrals, matrices, cases,
Greek letters, relations), and watch it beside you as it will read. Under **Where it goes**, choose **On a line of its own** or **Inside the
sentence**, and give it a label (`eq:sample-size`) if you'll refer to it. Save. To change one, put the cursor in it
and choose Edit (or click its chip).

If you know LaTeX, type it: `$p \ge 0.10$` in a sentence, `$$ … $$` on its own line, with `{#eq:name}` after it to
number it. Refer to an equation, figure, or table with **Cross-reference…**, or type `{ref eq:name}`, which reads
"Eq. 1". Never type a number: move things around and every number and reference follows. A mistake in the maths, or a
reference to a label that doesn't exist, is marked in the preview and counted in the status line.

## Tables

Choose **Table**. Type in the grid, or **paste cells straight from Excel, Google Sheets, or Numbers**. Point between
two rows or columns for a **+** that adds one there; each row and column has a small menu (insert, move, delete, a
column's alignment). From the keyboard: Tab and Enter move through the cells and add a row at the end; Alt+R and
Alt+C (⌥R, ⌥C) open the row's and column's menus.

Give the table a **title** (above it: "Table 1. Themes found"), a **caption** (under it), a **label** (to refer to it
as `{ref tab:name}`; tables are numbered apart from figures), and a **style**. In Tidy view every table is a card:
click it to change it later.

Pasting cells into the text itself asks whether you want a table or plain text.

## Footnotes, breaks, and other marks

- **Footnotes:** Insert → Footnote, or type `[^1]` where the mark goes and `[^1]: The note.` on a line of its own
  below. Notes are numbered in the order you use them, so the label can be any word (`[^method]`).
- **Superscript and subscript:** `1^st^` gives 1ˢᵗ, `H~2~O` gives H₂O (or use Format).
- **Breaks**, for a page that will be printed or saved as a PDF: Insert → Break puts one on a line of its own.
  `{break page}` starts a new page; `{break section}` a new section, on a new page, or on the same page
  (`start:continuous`), or the next odd or even page, and with columns (`columns:2`) until the next section break;
  `{break column}` starts the next column. On screen each is a labelled line; in print the break happens and the line
  isn't printed. In Tidy view each is a chip: click it to change or delete it.

## Anonymous reviewer copies

For a paper sent out for anonymous review, write the parts that would say who you are twice: once for the public
copy, once for reviewers.

- **A word or a phrase:** select it and choose Insert → Anonymous wording…. Type what reviewers read in its place
  (“An earlier study” for “Our earlier study”), or tick **Omit for reviewers**. It is written
  `{access reviewers:"An earlier study" | otherwise:"Our earlier study"}`; in Tidy view it's one chip,
  “Our earlier study ⇄ An earlier study”, which you click to change.
- **A longer passage** (acknowledgements, funding): put `{access reviewers}` and `{access otherwise}` on lines of
  their own before it, and `{access end}` after it. What goes between the first two lines is what reviewers read
  (nothing, here); what follows `{access otherwise}` is the public copy's. The dialog writes this form for you when a
  wording has more than one paragraph.
- **See the reviewer copy:** View → Audience → Reviewer copy. **Check it:** Tools → Check anonymity… lists places
  where the reviewer copy may still say who you are: your names (from the page's authors, or as the site knows
  them), citations of your own work, phrases like “our previous work” or “we previously showed”, acknowledgement and
  funding sections, links to your own sites, and references or footnotes the reviewer copy would leave pointing at
  nothing. Each is only a suggestion: **Go to it**, **Wrap in anonymous wording** (one click; reviewers then read
  “[anonymised]” or similar, which you can change by clicking its chip), or **Dismiss**. Rules can't see everything:
  read the reviewer copy yourself too.
- **Send it:** File → Download reviewer copy (.md) gives the reviewer copy's text, or print the preview while it shows
  the reviewer copy. If a passage is written wrongly (a missing quote or `}`), the editor says where and makes no
  reviewer copy until it's fixed, rather than risk sending the wrong words.
- Numbers follow the copy: a figure or footnote left out of the reviewer copy leaves no gap, and the ones after it are
  numbered again for reviewers.

## Saving and versions

**Save** (⌘S, or the Save button) sends your changes where the site keeps them. Where the site keeps versions (the
demo does, in your browser), you don't need to press anything to be safe: a version is kept when you pause, every few
minutes while you keep writing, when you leave the page, and just before and after big changes (importing, a long
paste, Restore).

- **Save** also keeps a version marked *saved*; **Name it**, in the status line, gives it a name.
- **Save a named version…** asks for the name first. Named versions are never removed to make room.
- **Versions…** opens the list beside your text, grouped by sitting (a stretch of work without a half-hour break).
  Choose one to see what changed between it and your text now, word by word: words only in that version are struck
  through, words only in your text now underlined. **Show the exact source** shows the Markdown line by line.
- **Restore this version** puts its text back; what you had is kept as a version first, and Undo puts it back.
- **Undo this version's changes** takes out only what that version changed, keeping everything written since.
- **Compare two…** compares any two versions, or one with your text now. **Rename…** and **Remove…** do what they
  say.
- If you come back to unsaved changes kept in this browser, a banner offers **Restore them**, or **Set aside**
  (keep them as a version; **Discard** where the site keeps no versions).

Versions kept in your browser stay in that browser only: clearing the site's data removes them, and anyone using the
same browser can see them.

## When someone else saved too

Nothing is ever overwritten, and nothing of theirs is mixed into your text without you seeing it.

- **If your Save is refused** because someone saved a newer version, the **merge** opens beside your text. Changes in
  different paragraphs or sentences come together on their own; where you both changed the same sentence, it asks.
- **If a newer version arrives while you write**, a bar says so: **Bring in their changes**, **Compare**, or **Not
  now**.
- Each clash shows **yours**, **theirs**, and **what it was**, with the differences struck through or underlined.
  Choose **Keep yours**, **Take theirs**, **Keep both**, **Keep the original**, or **Edit…**. Undo works inside the
  merge. Keys: N and P for the next and previous clash, 1 to 4 to choose, E to edit.
- **On a site with parts for some readers only**, the merge says who will be able to read the words with each choice,
  before you choose.
- **Accept the merge** puts the result into your text as one step (Undo puts it back), and a refused Save runs again
  by itself. **Leave the merge** keeps your text exactly as it was.
- If the page can't be saved any more (you lost access, or it was moved), the editor says so and keeps your text.

## Bringing in a Word file

In Google Docs, File › Download › Microsoft Word (.docx); in Word, save as .docx. Then **File → Import a file…**. If
the article already has text, you choose: replace it, or put the file in at the cursor. It brings in paragraphs,
headings, italics and bold, lists, links, tables, footnotes, superscript and subscript, **Word's equations as
LaTeX**, and **pictures as figures** (with Word's description as alt text).

A caption is attached to its picture when Word marks it as one (Insert Caption). One that's only probable (a plain
"Figure 3" paragraph near a picture) is never attached on its own: a **Check the captions** dialog shows each picture
beside the paragraphs proposed as its caption, ticked as the layout suggests. **Attach**, **Leave as text**, or
**Attach all as shown**; **Number it** gives a figure a label so the editor numbers it. Anything that couldn't come
across (text boxes, charts, pictures inside a line of text) is named in the result line, never dropped silently.
Nothing is sent anywhere: the file is read in your browser.

## Importing typed citations

If your text has citations typed as "(Bell, 1992, p. 94)" (pasted from a word processor, say), a banner says so.
**Import citations** shows each citation in its sentence with the work it matches and why ("same title, authors, and
year"), in three groups: **Needs your attention** (choose), **Works this site already has**, and **Probably right**
(chosen for you, and changeable). "Leave as written" is always there. **Convert** turns the accepted ones into real
citations in one step, and can replace the typed reference list with the automatic one; **Undo** reverses it all.

Some sites wait for typed citations before saving. **Save without importing** keeps each one as a flagged placeholder
that holds your words until it's given its work; the status line counts them ("1 unresolved").

## Keys

| Keys | |
|---|---|
| ⌘S | Save |
| ⌘B, ⌘I, ⌘K | Bold, italic, link |
| ⌘E | Edit the block at the cursor |
| ⌘M | Equation |
| ⌘Z, ⇧⌘Z | Undo, Redo |
| ⌘P | Print (the article alone) |
| Escape | Close a menu or dialog; leave Plain |
| Arrows in the menu bar | Move between menus and items |

Coming soon, not yet in the editor: an Edit menu with Find (⌘F), and a Tools menu with word counts.

## In Sveltia CMS

On sites that edit pages in Sveltia CMS, **Citation** and **Figure** are offered among the editor's blocks. Their
forms are the same as above: insert a **Citation** block and choose the work, page, words before it, how it reads,
and topics; insert a **Figure** block from the Insert menu and give it an image, alt text, caption, credit, licence,
source, and placement. Sveltia shows the citation as it will read, and the page's file holds the same marker.
Try it in the [demo in Sveltia CMS](https://randal-cox.github.io/draft.inator/demo/sveltia/).

![The Cite block demo: the page's text with its citations on the left, and one citation open in the form on the right](images/cite-demo.png)

## If something looks wrong

| You see | It means | What to do |
|---|---|---|
| The work isn't in the list | It isn't in the site's references yet | Ask a curator to add it, or import it from your typed reference list |
| A work shows its cue instead of a title | The site hasn't found the full reference yet | Cite it as usual; it fills in when the reference is found |
| "2 to fix" in the status line | Maths with a mistake, or a reference to a missing label | Hover it for the list; each is marked in the preview |
| Save waits for typed citations | The site asks for real citations | Import citations, or Save without importing where allowed |
| A pull request check says a cue is stale | A work's details changed after you cited it | A maintainer refreshes it; your text is unaffected |
| Sveltia won't save: "This field is required" | A figure has no image or no alt text | Fill them in |
| `{cite endnote}` or `{cite list …}` in a page | These place the endnotes or a reading list | Leave them |
