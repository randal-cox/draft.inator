# Citing a work and placing an image

For writers using a site's editor (Sveltia CMS) with draft.inator's Cite and Figure blocks. You don't need to know any markup.
To try it without a site, use the [demo in Sveltia CMS](https://randal-cox.github.io/draft.inator/demo/sveltia/): the
real editor, with both blocks, where nothing you do is published.

![The Cite block demo: the page's text with its citations on the left, and one citation open in the form on the right](images/cite-demo.png)

## Add a citation

1. Put the cursor where the citation belongs, usually just before the full stop.
2. In the editor, insert a **Citation** block. It is offered alongside the editor's other blocks, such as images.
3. Under **Works cited here**, choose the work. The list shows each work's short form and title, such as
   "Bell 1992 · Ritual Theory, Ritual Practice". Type part of an author's name, a year, or a title to narrow it.
4. Fill in what you need, and leave the rest empty:
   - **Page or section**: `12`, or `pp. 4–6`.
   - **Words before it**: `see also`, `cf.`.
   - **How it reads**: leave it as "the usual" for "(Bell 1992)". "narrative" gives "Bell (1992)" for a sentence
     that names the author.
   - **Topics this citation is about**: tick any that fit. Each tick is a vote for what the work is about; the site's
     curators see the totals.
5. To cite several works at once, such as "(Bell 1992; Turner 1969)", choose **Add a work** and fill in the next one.
6. Save the block.

The editor shows the citation as it will read, "(Bell 1992, 12)". The page's file holds a short marker instead:

```
{cite bell-1992-ritual | cue:"Bell 1992" | locator:12}
```

You never need to type one, but you can read it. `cue:` is there so anyone reading the file can tell what it cites.
Older pages say `note:`, which means the same and becomes `cue:` when you save. You can add your own
`comment:"…"` to a citation: it stays in the file, unchanged, and readers never see it.

## Change a citation

Open the citation block in the editor. Everything it holds appears in the form; change what you need and save.

- **Nothing you didn't touch changes.** Opening and saving a citation keeps everything as it was, except that its
  cue is brought up to date.
- **Other settings in this citation (kept as written)** appears only when there are some. It holds anything the form doesn't have a field for, such as a custom label. Leave
  it alone unless someone has asked you to change it.
- **Choosing a different work** for a citation marks the page, the words before it, and each tag, because they
  were written for the old work. A notice under **Work** lists each one: choose **Keep** if it still applies, or
  **Clear**. The form saves once each has an answer. Finishing an
  unresolved citation (one the import kept as a placeholder) is the same: pick its work, and it stops being flagged.

## Place an image

1. Put the cursor on an empty line where the image belongs.
2. In the editor, insert a **Figure** block from the **Insert** menu.
3. Under **Image**, drop an image file, or choose **Browse** to upload one or pick one the site already has.
4. Fill in **Alt text**: what the image shows, for someone who can't see it ("A carved wooden mask, painted red").
   It's required. If the caption already says it all, say it briefly anyway.
5. Add a **Caption** if readers should see one, and the image's **Credit**, **Licence**, and **Source**: who made it,
   on what terms you can use it, and where it came from. These travel with the image wherever it's used.
6. Choose how it sits: **Alignment** (left, right, centre, wide, or the full page), **Width**, and whether the text
   **wraps** around it. Leave them empty for the site's usual layout.
7. Save the block.

The preview shows the image as soon as it's uploaded, before it's published. The file holds one readable line:

```
{figure /uploads/mask.jpg | alt:"A carved wooden mask" | caption:"Mask, about 1910" | credit:"Ann Cox" | licence:"CC BY 4.0"}
```

A caption can cite a work, refer to an equation or figure, and hold maths, written just as in the article:
`caption:"Sample size against $p$, from {cite guest-2006 | cue:"Guest et al. 2006"}"`. Citations in captions
count as cited and appear among the works cited.

## Write an equation

Type LaTeX between dollar signs: `$p \ge 0.10$` inside a sentence, or `$$ … $$` on its own line for an equation set
apart. To number it, give it a label right after it: `$$ n \ge \frac{a}{b} $$ {#eq:sample-size}`. Refer to it anywhere
as `{ref eq:sample-size}`, which reads "Eq. 1". Figures work the same way, with a label in the Figure form
(`fig:depth`) and `{ref fig:depth}`, which reads "Figure 1". Never type a number: move things around and every number
and reference changes with them. A typo in the maths is marked in the preview with what's wrong.

You don't have to know LaTeX: choose **Equation** in the toolbar. Type or build the equation with the buttons (a
fraction, a square root, a sum, Greek letters), watch it beside you as it will read, and give it a label if you'll
refer to it. To change one later, put the cursor in it and choose **Edit equation**.

## Numbering and words

**File → Document settings…** says how this text is numbered, worded, and counted (see Count), without touching
what you wrote:

- **Which equations are numbered:** only those with a label (as usual), or every equation on its own line.
- **Equation numbers:** plain, (1), (2), or by section, (2.1), (2.2), starting again at each `##` heading (you can
  choose another heading level). Figures and tables keep plain numbers.
- **Words:** what a figure is called ("Figure" or "Fig."), a table, and an equation in a reference ("Eq. 3",
  "Equation 3", or just "(3)"), and what follows the number in a caption.

Each setting says where its value comes from: built in, your site's house style, or set for this article. Change one
and the preview follows at once, references included; **Use the site setting** (or the built-in one) puts one back. **Save** keeps your
changes with the page (Cancel forgets them). Your text keeps its labels, so numbers always match.

## Count

**Tools → Count…** shows how many words, characters (with and without spaces), and paragraphs your text has, how
many figures, tables, equations, citations, footnotes, and cross-references, and how many words are in each part: body text, headings, the abstract, block quotes, captions, table cells,
footnotes, and references. Select some text first to count that too: the numbers then
stand in two columns, Whole text and Selection. The status line at the bottom shows the same
count all the time.

What counts is a document setting (**File → Document settings…**, What counts, or **Change what counts…** in the Count
dialog): by default body text, headings, the abstract, and block quotes count, and captions, tables, footnotes,
references, and citations don't. Set a **word limit** and the status line shows "4,212 / 4,000 words", marked as a
warning when you're over. Code and equations on their own line are never counted; maths in a sentence counts as one
word; a citation, when citations count, counts as its cue ("Bell 1992, 94" is three words).

## Bring in a paper from Word or Google Docs

In Google Docs, choose File › Download › Microsoft Word (.docx); in Word, save as .docx. Then choose **File → Import a file…**
in the editor. Your text, headings, italics, and equations come in; footnotes, tables, and images don't yet, and the
editor says which were left behind. If the paper has citations like (Bell, 1992), the banner offers to import them.

## Save, export, and print

**File → Save** (or ⌘S, Ctrl+S on Windows) does what the Save button does: on most sites it sends your changes to be
reviewed. **File → Export** downloads the article as Markdown (the text exactly as written) or as a web page (HTML) you
can open or send anywhere, with citations, figures, and maths as the preview shows them. **File → Print** (or ⌘P)
prints just the article, without the editor around it, with your page breaks; to make a PDF, print and choose "Save
as PDF". A site may leave some of these out of File when it saves, exports, or prints its own way.

## Find and replace

**Edit → Find…** (⌘F, Ctrl+F) opens a small Find window that stays open while you write. Move it out of the way by
dragging its title bar (or Tab to the title bar and use the arrow keys). Type what to find; Enter or **Next** goes to
the next match, Shift+Enter or **Previous** back, and ⌘G (Ctrl+G) works from anywhere. Every match is marked in your
text in yellow, and the one you're on in orange, with the preview marked too; untick **Show matches** to mark only the
one you're on. **Case sensitive**, **Entire word**, and **Grep** (a pattern, for those who know them; `$1` in Replace
puts back what its first brackets matched) change what counts as a match, and **Wrap around** decides whether Next
goes on from the top after the last one. **Find all** lists every match by line. **Replace** changes the match shown,
**Replace & find** changes it and goes to the next, **Replace all** changes every one, and one Undo (⌘Z) takes them all
back. Citations, figures, and maths are never broken: a match inside one is found, but left as it is, and the window
says so (change those with their own form). **All versions** searches every version kept instead of your text. Escape
closes the window. The Edit menu also has Undo, Redo, Cut, Copy, Paste, and Select all; Undo reaches back through this
sitting only, and older text is in File → Versions….

## Going back to an earlier version

Where a site keeps versions (the demo does, in your browser), the editor keeps one for you as you work: when you
pause, every few minutes while you keep writing, when you leave the page, and just before and after big changes
(importing a file or citations, a long paste, Restore). You don't need to press anything to be safe.

- **File → Save** (⌘S) also keeps a version, marked *saved*; the status line says so, and **Name it** gives it a name.
- **File → Save a named version…** asks for a name first ("sent to Christopher", "before the reviewers' changes").
  Named versions are never removed to make room; only you can remove them.
- **File → Versions…** opens the list beside your text, grouped by sitting (a stretch of work without a half-hour
  break), 25 to a page (**Rows** at the foot changes it; ‹ and › turn the pages). Choose a version and it opens in a
window over the list (drag its title to move it; the list stays where it was) showing what changed between it and
your text now, word by word: words only in that version
  are struck through, words only in your text now are underlined. **Show the exact source** shows the Markdown line by
  line. **Previous change** and **Next change** move between changes.
- **Restore this version** puts its text back. What you had is kept as a version first, so nothing is lost, and
  **Undo** (⌘Z) puts back what you had. **Rename…** and **Delete** do what they say.
- **Undo this version’s changes** takes out only what that version changed, and keeps everything written since. If
  something written since touches the same words, you're asked (see below); otherwise one click does it.
- **Compare**, with two versions ticked, compares them in a window of its own, where you can pick others (or your
  text now).
- If you come back to changes kept in this browser, the banner offers **Restore them** or **Set aside**: setting them
  aside keeps them as a version instead of throwing them away.
- **Tools → Compare versions…** compares any two versions, or a version and your text now: choose an older and a newer
  one. **Inline** shows one column; **Side by side** shows the older on the left and the newer on the right. A line
  at the top says how much changed ("+120 words, −45, 3 paragraphs moved").
- **Tools → Who wrote what** underlines each stretch of your text in the colour and line of the person whose version
  brought it in, with a list of everyone, their words, and their share. Point at a stretch (or Tab to the text and use
  the arrow keys) to see who, when, and how ("Ada Quinn, 20 Dec, replaced Jun Park’s wording"). **Show** picks one
  person, people only, or models only. A model's suggestion shows the model as its writer and the person who accepted
  it. Where the site doesn't record who made a version, or words came in by a paste, they're marked **unknown**: the
  editor never guesses. Try it in the demo with the essay that has a history (File → Open…).
- **Edit → Find in versions…** finds every version holding a word or phrase: it opens the Find window with **All
  versions** chosen, and a window over the list shows the versions found. Choose one to see it with the words marked; **Next match**
  moves between them. **Select the N versions found** ticks them, for a passage you don't want kept anywhere; then
  **Delete**. Remember that your text now, and Undo, may still hold it.
- Every version has a checkbox. The checkbox at the top selects all the versions on the page shown, then none, then
  what you had ticked before; what you ticked on other pages stays ticked. Shift-click ticks a range, Space ticks the
  row you're on, and ⌘A (Ctrl+A) ticks the whole page. The line
  under the list says how many are shown and how many are selected. Type in **Filter** to show only versions whose
  name or text holds some words; **Automatic, older than…** ticks the old automatic ones (never named or saved ones).
- The bar above the list acts on what you've ticked: **Delete** moves them to **Recently deleted** (in the bar),
  where they stay for 30 days: a note at the bottom says "Deleted 1 version. Undo" until you close it, and
  **Recently deleted** lists them, with **Put back** and **Delete permanently** (which asks first; only there is
  anything gone for good); **Export** saves them (or every version, with none ticked) in one file, a
  backup you can keep or take to another browser; **Import** brings such a file back (choose it, or drop it on the
  button), skipping versions already here; **Compare** compares one with your text now, or two with each other;
  **Restore** brings one back. **Undo** and **Redo** take back a delete, a rename, an import, or a put-back, until you
  leave the page (closing the list keeps them). To delete every version, tick the top checkbox on each page, then
  Delete.
- Every window the editor opens (Find, a version, Document settings, a table, a citation, and the rest) can be moved:
  drag its title, or Tab to the title and use the arrow keys.
- If the same page is open in two tabs, both say so once. Each tab keeps its own changes, and its own versions, so
  neither overwrites the other. When you come back, the editor offers what each closed tab kept, one at a time.
- An export (File → Export) says which version it came from, or "unsaved changes", at its end.

Versions kept in your browser stay in that browser only: clearing the site's data, or a private window closing,
removes them. On the demo, versions are kept for the whole of `randal-cox.github.io`, which every GitHub Pages
project of that account shares and can read: don't keep confidential writing there. Anyone using the same computer and browser can see them, so on a shared computer use a site that clears
them when you sign out.

## When someone else saved too

Two people can change the same page at once: you in this editor, someone else in another tab or on another computer.
Nothing is ever overwritten, and nothing of theirs is mixed into your text without you seeing it first.

- **If your Save is refused** because someone saved a newer version, the **merge** opens beside your text. Changes in
  different paragraphs, or different sentences of one paragraph, are brought together on their own; where you both
  changed the same sentence, it asks you.
- **If a newer version arrives while you write**, a bar above your text says so: **Bring in their changes** opens the
  merge, **Compare** shows what differs between their version and your text, and **Not now** leaves your text alone.
- **When nothing clashes**, the merge says how many changes came in ("3 changes merged, none need you"); **Review what
  merged** shows them, and **Accept the merge** brings them in with one click.
- **Where you both changed the same words**, each place shows your words, theirs, and what it was, with the words that
  differ struck through or underlined. Choose **Keep yours**, **Take theirs**, **Keep both**, **Keep the original**,
  or **Edit…** to write it anew. Each choice can be undone (**Undo** in the merge, or ⌘Z there). From the keyboard: N
  and P move to the next and previous place, 1 to 4 choose, and E edits.
- **On a site with parts for some readers only** (members, say), the merge also says **who will be able to read** the
  words with each choice, before you choose, and lists anything that would reach other readers than the ones it was
  written for. Accept waits until you've answered or confirmed each.
- **Accept the merge** puts the result into your text as one step: **Undo** (⌘Z) puts back your text as it was, and a
  version of each is kept. After a refused Save, Save runs again by itself. If someone saved yet again meanwhile, only
  what's new comes back to you.
- **Leave the merge** keeps your text exactly as it was.
- If the page can't be saved any more (you no longer have access, or it was deleted or moved), the editor says so
  and keeps your text, with a version of it where versions are kept. Nothing is lost.

## Check spelling and grammar

- **Proofread** (View, then **Proofread: just the prose**) shows only your paragraphs, headings, and list items, one
  box each, where Grammarly and the browser's spelling check can work. Citations, maths, references, and code show as
  grey words you can't change, so Grammarly can't break them. Press **Done** (or Escape) to put your changes into the
  article; Undo takes the whole session back. If a grey word gets deleted, that paragraph is marked and left as it
  was, with **Restore** to start it again. Nothing is sent anywhere.

## Tables, footnotes, and raised or lowered text

- **A table:** a line of column names between bars, a line of dashes, then a line per row:
  ```
  | Interviews | Themes found |
  | --- | --- |
  | 10 | 6 |
  ```
- **A footnote:** `[^1]` where the number should go, and the note itself on a line of its own anywhere below,
  usually at the end: `[^1]: The note's text.` Notes are numbered for you in the order you use them, so the label can
  be any word (`[^method]`). A second paragraph of a note is indented four spaces.
- **Superscript and subscript:** `1^st^` gives 1ˢᵗ, `H~2~O` gives H₂O. Inside maths, use `$x^2$` as usual.
- **The table editor:** choose **Table** in the toolbar (or Insert, then Table). Type in the grid, or **paste cells
  straight from Excel, Google Sheets, or Numbers**. Point between two rows or columns for a **+** that adds one there;
  each row and column has a small menu (insert, move, delete, and a column's alignment). From the keyboard: Tab and
  Enter move through the cells and add a row at the end, Alt+R and Alt+C (⌥R, ⌥C on a Mac) open the row's and
  column's menus. Give the table a **title** (above it: "Table 1. Themes found"), a **caption** (under it: what it
  shows, where it comes from), a label (to number it and refer to it as `{ref tab:name}`; tables are numbered apart
  from figures), and a style. In Tidy view every table is a chip: click it to change it later (or put the cursor in
  it and choose **Edit**).
- From Word, tables, footnotes, endnotes, and Word's own superscript and subscript come across as these.

## Page, column, and section breaks

For a page that will be printed or saved as a PDF (a letter, or References starting on a new page), a break goes on a
line of its own, with a blank line above and below. **Insert → Break** has all three and puts one in for you:

- `{break page}`: a new page starts here.
- `{break section}`: a new section starts here, on a new page. A section can start on the same page instead
  (`{break section | start:continuous}`), or on the next odd or even page (`start:odd`, `start:even`), and can have
  columns: `{break section | columns:2}` sets what follows in two columns, until the next section break.
- `{break column}`: inside a section with columns, the next column starts here. Elsewhere it does nothing.

On screen each shows as a line saying what it is ("Section break · new page · 2 columns"), and columns show as
columns; in print the break happens and the line isn't printed. In Tidy view each is a chip: click it (or press Enter
just before it) to change its kind and options, or to delete it. With Tidy off, put the cursor on the line and choose
**Edit** (Ctrl+E). A break written inside a sentence, or in code, is just text. (Browsers start an odd or even section
on the next page, not always the right-hand or left-hand one.)

## If something looks wrong

| You see | It means | What to do |
|---|---|---|
| The work isn't in the list | It isn't in the site's references yet | Ask a curator to add it, or add it yourself if your site lets writers add works |
| A work shows its in-text wording instead of a title | The site hasn't found the full reference yet | Nothing; cite it as usual. It will fill in when the reference is found |
| A pull request check says a note is stale | A work's details changed after you cited it | A maintainer runs the notes tool to refresh it; your text is unaffected |
| Sveltia won't save: "This field is required" | A figure has no image or no alt text | Fill them in; the message can stay on screen until you save again |
| `{cite endnote}` or `{cite list …}` in a page | These place the endnotes or a reading list | Leave them; they aren't citations and can't be opened in the form |
