# The writer's guide

For anyone writing in draft.inator's editor, on a site that has it or in the
[live demo](https://evilgeniusofevil.github.io/draft.inator/demo/editor/), where nothing you do is sent anywhere. You don't
need to know any markup: every block has a form. The last part covers the Cite and Figure blocks inside
[Sveltia CMS](#in-sveltia-cms).

A site chooses what its editor offers, so some items below may be missing from yours (a site that saves, exports, or
prints its own way leaves those out of File, and Equation appears only where math is on). ⌘ means Ctrl on Windows
and Linux.

Contents: [What's new in 0.7.5](#whats-new-in-075) · [The editor at a glance](#the-editor-at-a-glance) · [File](#file) ·
[Edit](#edit) · [View](#view) · [Format](#format) · [Insert](#insert) · [Tools](#tools) · [Customize the toolbar](#customize-the-toolbar) · [Citations](#citations) ·
[Figures](#figures) · [Equations and cross-references](#equations-and-cross-references) · [Tables](#tables) ·
[Count](#count) · [Compare versions and who wrote what](#compare-versions-and-who-wrote-what) · [Boxes](#boxes) ·
[Comments](#comments) · [Footnotes, breaks, and other marks](#footnotes-breaks-and-other-marks) ·
[Pages, headers, and footers](#pages-headers-and-footers) · [Saving and versions](#saving-and-versions) ·
[When someone else saved too](#when-someone-else-saved-too) · [Bringing in a Word file](#bringing-in-a-word-file) ·
[Importing typed citations](#importing-typed-citations) · [The context menu](#the-context-menu) · [Keys](#keys) ·
[In Sveltia CMS](#in-sveltia-cms) · [If something looks wrong](#if-something-looks-wrong)

## What's new in 0.7.5

All of it is about [the printed page](#pages-headers-and-footers):

- **Landscape, and paper of any size,** for the whole article or for one section, such as a wide table.
- **[Print across sheets](#pages-headers-and-footers):** a page larger than your printer's paper, on several sheets to join.
  Each sheet shows where to cut and where its edge goes.
- **Columns:** the space between them, a line with a thickness, style, and color, and columns that fill in turn.
- **`{heading}`** in a header or footer names the heading you are under on that page.
- A paper size typed without its unit takes yours: inches in the US, and centimeters elsewhere.

### And in 0.7.0

- **Who sees what:** passages for some readers and not others, [Previewing](#the-editor-at-a-glance) to read the article as
  each of them will, and [Access summary](#tools), which says who reads which words. Your site decides whether it has these.
- **[Check anonymity](#tools)** finds what could give you away in the reviewers' copy, and fixes it one place at a time.
- **The page, three ways:** [Web, Print, and Annotated](#pages-headers-and-footers). Annotated has the comments in the
  margin, with a line from each to its words, and prints that way too.
- **Bringing papers in** from Google Docs as well as Word.
- **Typing:** [aligned text, spaces, and line breaks](#footnotes-breaks-and-other-marks), underlining, and links as chips
  that show their words.
- **Seeing:** [zoom](#view) for each side, and focus mode, which fades all but the paragraph you're in.
- **Finding a command:** the command palette (⌘/), and a chip explains itself when you rest the pointer on it.
- **Done, Save, and Discard,** where your site can take you back to where you came from.

## The editor at a glance

- **The menu bar** (File, Edit, View, Format, Insert, Tools) holds everything. Left and Right move between menus, Down opens one,
  Escape closes it; each item shows its shortcut.
- **Three rows of buttons**, over the text, are shortcuts, in the same order and groups as the View, Format, and Insert
  menus. The first is the **view row**: how the text is shown (Arrangement | Zoom | Focus mode | Tidy | Show resolved
  comments | Plain, Proofread | Command palette | Customize toolbar); the second formats (Heading | Bold, Italic, Underline, Strikethrough, Superscript, Subscript | Link, Code |
  lists, Quote); the third inserts (Equation, Figure, Table | Footnote, Citation, Cross-ref, Comment | Horizontal rule,
  Page break, Space, Line break, Box), with **Edit** for the block at the cursor. A button that
  is on or off (Focus mode, Tidy, the view you're in, the two comment settings) looks pressed while it's on. **Zoom** shows the text's
  size; click it (or press Down on it) for Zoom in, Zoom out, every size from 80% to 200%, and Reset to 100%.
  **Arrangement** opens the arrangements, the current one checked. A row wraps onto more lines as it needs to, between groups, so every button stays in view. **Customize toolbar…**
  (in the View menu, the command palette, and the last button of the view row) chooses which buttons each row shows,
  and the rows' order; see [Customize the toolbar](#customize-the-toolbar). A site may leave a row out.
- **The preview has a bar of its own** over it, for what changes only the preview: **Previewing**, which copy you're
  looking at (if your site writes for more than one kind of reader), with a mark beside it when there is something to
  check (“⚠ 12 to check”: click it); and buttons for the three ways to see the page (**Web**, **Print**, and **Annotated**), **Page…** (the paper, margins, headers, and footers), the preview's own Zoom,
  and comments in the preview. It goes away when the preview does. With only the preview showing, the text's buttons go
  away instead, and **Arrangement** moves into the preview's bar so you can get back.
- **The text** on the left is Markdown, the plain text the page is saved as. **The preview** on the right shows it as
  readers will see it, and keeps to where you're writing: click anywhere and the same passage is brought into view.
- **Right-click in the text** (or press Shift+F10, or the menu key) for a short menu of what fits there; see
  [The context menu](#the-context-menu).
- **The status line** at the bottom counts words, citations, comments ("3 comments": click for the list), and anything
  to fix ("2 to fix": hover for the list); see [The status line](#the-status-line). Where the page has a limit, a thin
  [meter](#count) above the text fills as you write.
- **Every dialog can be moved and resized.** Drag its title bar to move it (or Tab to the title bar and use the arrow
  keys). Drag the grip in its bottom-right corner, or its right or bottom edge, to make it bigger or smaller: on a large
  screen, give the Figure dialog more room and it spreads into two panels, or Document settings and a tab's example
  sits beside its settings. From the keyboard, Tab to the grip and use the arrow keys (Shift for bigger steps). Double-click the grip, or press Enter on it, to put
  back its usual size. Each kind of dialog opens again where you left it, at the size you left it, until you close the
  page. However small you make it, its heading and its buttons stay in view, and the middle scrolls.

## File

| Item | What it does |
|---|---|
| **New**, **Open…** | Start a new document, or open another, where the site has a list of documents |
| **Import a file…** | Bring a Word file (`.docx`), Markdown, or text file into this article: replacing it, or at the cursor. See [Bringing in a Word file](#bringing-in-a-word-file) |
| **Import citations…** | Turn citations typed as "(Bell, 1992, p. 94)" into real citations. See [Importing typed citations](#importing-typed-citations) |
| **Save** (⌘S) | Does what the Save button does: on most sites, sends your changes to be reviewed. Where versions are kept, it also keeps a *saved* version |
| **Done** (⌘Enter) | Where the site can take you back: saves, then takes you back (the site may call it Back or Save & close). See [Done, and discarding your changes](#done-and-discarding-your-changes) |
| **Discard changes…** | Where the site has Done: throws away what you did since you opened the editor, after asking, and takes you back |
| **Save a named version…** | Keeps a version with a name you give ("sent to the editor") |
| **Revert to last save** | Goes back to the text as you last saved it. Asks first; what you had is kept as a version. Also the **Revert** button beside Save. See [Going back to a save](#going-back-to-a-save) |
| **Revert to a named version ▸** | Goes back to one of your five newest named versions (**More…** opens Versions…) |
| **Versions…** | The list of versions beside your text: compare, restore, or undo one. See [Saving and versions](#saving-and-versions) |
| **Start again from the sample** | In the demo: puts the sample text back |
| **Document settings…** | How this text is numbered and worded. See below |
| **Export ▸ Markdown (.md)** | Downloads the text exactly as written |
| **Export ▸ HTML (.html)** | Downloads one web page you can open or send anywhere, with citations, figures, tables, and math as the preview shows them, and its pictures inside it |
| **Export ▸ PDF (by printing)…** | Opens Print: choose "Save as PDF" |
| **Print…** (⌘P) | Prints the article as a paper, without the editor around it: page, column, and section breaks honored, with page numbers. In Print, or when the page has headers and footers of its own, it prints the pages as Pages shows them |
| **Print with comments…** | Prints the pages a little smaller, with the comments in the right margin, each numbered as its words are. Shown when the page has comments. **Print…** never prints them |

**Document settings…** says how this text is numbered, worded, placed, cited, and counted, without touching what you
wrote. Its tabs run down the left (across the top in a narrow window; the arrow keys move between them), and it
opens on the tab you last used:

- **General:** start from a bundle, such as **APA 7** or **Chicago (author–date)**, a group of settings at once. It's
  a starting point, not a check that the page follows the style. Change anything it set and it reads **APA 7
  (customized)**, here and at the top of the dialog ("APA 7 (customized) · figures inline"); choose **APA 7** again to
  put its values back (the editor asks first, saying how many changes that undoes).
- **Numbering:** which equations are numbered (only labeled ones, the usual, or every one on its own line), plain
  numbers or by section, and what a figure and a table are called.
- **Placement:** where figures, tables, and footnotes go (where they're written, at the end of their section, or at
  the end of the document; footnotes also at the foot of each page, which a browser can't print, so on screen and in
  a browser's print they go at the end of their section).
- **Citations:** the citation style.
- **What counts:** what the word count includes, and a word limit.
- **Layout:** the heading level at which text stops wrapping beside a floated figure or box (`##` and above by
  default; or never, leaving it to `{break wrap}`). See [Stopping the wrap](#stopping-the-wrap).
- **Page:** the paper size, the headers and footers, the margins, first pages, and page numbers. See
  [Pages, headers, and footers](#pages-headers-and-footers).

Settings you rarely change are tucked into a closed box at the foot of each tab, such as **More numbering options**
(where a section starts, the equation word, and what follows the number in a caption), with a one-line summary of
what's in it; open it with a click, or Enter or Space. Numbering, Placement, Citations, and What counts each show a
small **Example** beside their settings ("see Eq. 1", "Figure 1.", where things go, a citation in the chosen style,
the word count), which changes as you do. The editor remembers which boxes you opened until you close the
page. A small label says where a value comes from when it isn't the built-in one: "Set by the site", "Set in this
document", or "From APA 7". **Reset** puts one of yours back. The preview follows every change at once; **Save** (or
**Apply**, on some sites) keeps your changes, and **Cancel** forgets them. Both stay at the foot of the dialog while
the settings scroll.

## Edit

Undo (⌘Z), Redo (⇧⌘Z), Cut, Copy, Paste, and Select all; Undo reaches back through this sitting only, and older text
is in File → Versions…. **Find…** (⌘F) and **Find in versions…** open the Find window.

**The Find window** stays open while you write. Move it out of the way by dragging its title bar (or Tab to the title
bar and use the arrow keys), and resize it by its corner grip like any dialog. Type what to find; Enter or **Next** goes to the next match, Shift+Enter or **Previous**
back, and ⌘G works from anywhere. Every match is marked in your text in yellow, and the one you're on in orange, with
the preview marked too; untick **Show matches** to mark only the one you're on. **Case sensitive**, **Entire word**,
and **Grep** (a pattern, for those who know them; `$1` in Replace puts back what its first brackets matched) change
what counts as a match, and **Wrap around** decides whether Next goes on from the top after the last one. **Find
all** lists every match by line. **Replace** changes the match shown, **Replace & find** changes it and goes to the
next, **Replace all** changes every one, and one Undo (⌘Z) takes them all back. Citations, figures, and math are
never broken: a match inside one is found, but left as it is, and the window says so (change those with their own
form). **All versions** searches every version kept instead of your text. Escape closes the window.

## View

| Item | What it does |
|---|---|
| **Arrangement ▸** | Side by side (⌥⌘1), stacked (⌥⌘2), write only (⌥⌘3), or preview only (⌥⌘4); **Show or hide the preview** (⌘\) goes to write only and back. On Windows and Linux: Ctrl+Alt+1 to 4, and Ctrl+\ |
| **Layout ▸** | **Web**: the preview flowing, as the site shows it. **Print**: pages of the paper's size, with their headers and footers, just as they print (see [Pages, headers, and footers](#pages-headers-and-footers)). **Annotated**: those pages made a little smaller, with every comment beside its page and a line to its words. Each is a button over the preview too. The site chooses which you start with |
| **Zoom ▸** | **Zoom in** (⌘+ or ⌘=), **Zoom out** (⌘−), and **Actual size** (⌘0): makes the text, or the preview, bigger or smaller, from 80% to 200% in steps of 10%. Each has its own size: the keys zoom the pane you're in (click the preview to zoom it), and the menu the one you're in or were last pointing at. The **Zoom** button over each pane zooms that pane, and lists every size. The status line shows the new size for a moment ("Preview 120%"). Kept while the tab is open. The keys work this way only while you're in the editor; anywhere else on the page they zoom the whole page, as usual. Print and Annotated keep their own fit, so the preview's **Zoom** is grayed out there |
| **Focus mode** | ⇧⌘F (Ctrl+Shift+F). The paragraph you're writing stays bright and the rest of the text fades; the line you're on stays near the middle of the pane as you type; the toolbar fades until you move the pointer (or Tab into it). Escape, or ⇧⌘F again, leaves. Works with Tidy on or off, and in Plain |
| **Tidy: markers as chips** | Shows each citation, piece of math, reference, and footnote as a small chip (a footnote as the raised number the reader will see; a note's own `[^1]:` as its number, its text left to edit), and each figure and table as a card, so the text reads easily. Click a chip (or press Enter just before it) to open its form (a footnote's chip goes to its note, with the cursor ready to change it; a note's chip goes back to where it's first used); arrows step over it; Backspace removes it whole, and Undo brings it back. Drag a chip to move it (a marker shows where it will land; Escape cancels; on a touch screen, press and hold first), or put the cursor just before it and press Alt+Shift+Arrow (Option+Shift on a Mac): Left and Right move a citation a word at a time, Up and Down move a break, figure, table, or a box’s line. Undo takes a move back. The text itself never changes. Rest the pointer on a chip, or put the cursor just before it, and a moment later a short sentence above it says what it does: “Cites Bell 1992, page 94, shown as “Bell 1992, 94”.”, “Starts a new section on the same page, in two columns.”, “Comment by Mara Ellison, two replies, urgent.” A screen reader hears the same sentence as the chip's description. Escape hides it. A link shows its words, underlined, as text you can edit, then a small ↗: rest the pointer on it to see the address, or click it to change the address or remove the link. Turn Tidy off to see the markers as written |
| **Grammarly** | Shown only when the Grammarly extension is installed. Off by default, because Grammarly reads citations and math as mistakes; turn it on to let it check the text |
| **Show resolved comments** | Off by default: a resolved comment's words aren't highlighted in the preview, and its chips in Tidy view are faint. Turn it on to see resolved comments as well. The Comments list's **Show resolved** is the same switch. Remembered while the tab is open |
| **Show comments in preview** | On by default, and for **Web** alone: Print never shows comments, and Annotated always does. Turn it off to read the preview as clean text, with no comment highlights at all (the comments are still there, in the list and in Tidy view). Remembered while the tab is open |
| **Page…** | The paper, its margins, and the headers and footers: [Document settings](#pages-headers-and-footers), at Page. Also a button over the preview |
| **Plain: just the text** | Nothing but your text, filling the window. Escape (or Exit, at the top right) leaves it |
| **Command palette…** (⌘/; Ctrl+/ on Windows and Linux) | Find any command by typing a few letters of it, and run it. See [The command palette](#the-command-palette) |
| **Show toolbar** | Hides or shows the rows of buttons (the menus stay) |
| **Customize toolbar…** | Chooses which buttons each row shows, in what order, and the order of the rows. Also the last button in the view row, and in the command palette. See [Customize the toolbar](#customize-the-toolbar) |
| **Proofread: just the prose** | Only your paragraphs, headings, list items, quotes, and footnotes, one box each, where Grammarly and the browser's spelling check can work. Citations, math, references, and code show as gray words you can't change. **Done** (or Escape) puts your changes back into the article as one step that Undo takes back; **Discard changes** leaves without writing. If a gray word is deleted or moved, that paragraph is marked and left as it was, with **Restore this paragraph** |

The editor remembers your arrangement and these switches in your browser, where the site allows it.

### The status line

Along the bottom: the words (against a limit, where there is one), citations, figures and equations, comments, anything
to fix, a note when Grammarly is on, and what Save or the browser did ("Saved", "Draft kept in this browser"). A site
may leave items out, or the whole line; where the site saves your work itself, "Draft kept in this browser" isn't
shown (your draft is still kept, in case the tab closes). On a narrow screen the line shows only the word count: hover
over it, or tap **…**, for the rest.

## The command palette

View → **Command palette…**, or ⌘/ (Ctrl+/ on Windows and Linux) anywhere in the editor, opens a small box near the top
of the window: type a few letters, and every command the menus hold is filtered to the ones that match, each with its
icon, its name, its menu path (Insert ▸ Break), and its key. It finds a command by other words too: "hr" or "line" finds
Horizontal rule, "word" finds Count…, "image" finds Figure…, "math" finds Equation…. Letters in order work as well
("cmpv" for Compare versions). The commands you used last come first.

Up and Down choose, **Enter** runs the command, **Escape** closes the box. A command that can't be used right now is
shown grayed, with the reason ("put the cursor in a citation…" for Edit the block at the cursor). The box can be moved by
its title. Only what this site offers is listed: what the menus leave out, the palette leaves out.

## Format

Heading 1, Heading 2, Heading 3; **Bold** (⌘B), **Italic** (⌘I), **Underline** (⌘U: `++words++`, an addition to
Markdown that your site needs to draw), Strikethrough, Superscript, Subscript; **Link**
(⌘K), Code (inside a line), and Code block; Bulleted list, Numbered list, and Quote: the format row's order and groups. Each puts the Markdown around the
selected words (or the lines the cursor is on), and Undo takes it off again.

**Align** is one control: the Align button in the format row (its icon shows the side of the paragraph the cursor is
in), Format → Align ▸, and the context menu's Format ▸ Align ▸ all offer Left, Center, Right, and No alignment, with
the current one checked. Choosing a side sets the selected paragraphs, or the one the cursor is in, to that side: a
title page, a dedication, an address. Markdown can't say it, so it writes a block around them:

```
{align center}
**The Fen Road**

A module for four players
{align end}
```

With the cursor already in a block, it changes that block's side (only the word after `align`), and No alignment takes
the block away, keeping its text; Undo puts either back in one step. In Tidy view the two lines are chips ("Align:
center", "End of align"); click either (or press Enter just before it) for the same choice, which also has Select the
text inside. Left is how text usually sits, but on paper, where
paragraphs are justified, a left block keeps its lines ragged. A block can't go inside another, or inside a quote or a
list (Align puts it round the whole quote or list); it can go inside a box, or hold one. Your site needs to know the
block to show the side; otherwise the words read as usual. Try it: `demo/editor/?sample=align`.

## Insert

| Item | What it does |
|---|---|
| **Equation…** (⌘M) | The Equation dialog. See [Equations and cross-references](#equations-and-cross-references) |
| **Figure…** | The Figure form: an image with alt text, caption, credit, and placement, or, where the site has its own drawings, a live figure. See [Figures](#figures) |
| **Table** | The table editor. See [Tables](#tables) |
| **Footnote** | Puts a numbered mark after the cursor and a line for the note at the end of the article, and takes you there to type it |
| **Citation…** | The Cite form. See [Citations](#citations) |
| **Cross-reference…** | Refers to a numbered equation, figure, or table ("see Eq. 2"), chosen from a list; the number follows it wherever it moves |
| **Comment…** (⌘⌥M; Ctrl+Alt+M on Windows and Linux) | A note on the selected words for the next person, never published. See [Comments](#comments) |
| **Horizontal rule** | A line across the page |
| **Break ▸** | A page, column, or section break, or Stop wrapping (`{break wrap}`). See [Footnotes, breaks, and other marks](#footnotes-breaks-and-other-marks) |
| **Space…** | A space Markdown won't collapse, as wide as you choose (spaces, em, or thin spaces), and whether the words either side stay together. See [Spaces and line breaks](#spaces-and-line-breaks) |
| **Line break…** | A new line in the same paragraph: single, 1.5, double, or a custom amount of space after it (lines, points, or em). See [Spaces and line breaks](#spaces-and-line-breaks) |
| **Special character ▸** | A soft hyphen (where a long word may break) or a non-breaking hyphen |
| **Header or footer ▸** | Where Pages layout is offered: a header or footer block for this section, at the cursor, in one of the six places. See [Pages, headers, and footers](#pages-headers-and-footers) |
| **Box…** | A border around some text: a sidebar, a note, a read-aloud box. Wraps the selected lines (in a quote or a list, all of it). See [Boxes](#boxes) |
| **Access…** | Wording for some readers only, by the conditions your site declares (who reads it, and on what). Select words first and they fill in the first case. Only where the site uses access conditions. See [Passages for some readers](#passages-for-some-readers) |
| **Edit the block at the cursor** (⌘E) | Opens the form of the citation, figure, equation, reference, table, break, box, or access passage the cursor is in. Shown when Tidy is off (with Tidy on, click the chip) |

## Customize the toolbar

View → **Customize toolbar…** (also the view row's last button, and in the command palette) opens a section for each
row of buttons, in the order they're shown (the first open; open the others to change them). Its heading says how many
buttons it shows and hides. Tick the buttons you want and untick the ones you don't; you can also add ones that are
only in the menus, such as Heading 1, Code block, or Column break. The view row starts with every View command that
works as a button, Customize toolbar last; Show toolbar, Grammarly, and Zoom's own steps stay in the View menu (Zoom is
one button over each pane, with its sizes in its menu). The buttons that change only the preview (Web, Print, Annotated, Page, Show comments in
preview, and its Zoom) are listed with the view row but show over the preview. If you hide the Customize toolbar button, the View menu still has it.

- **Move a whole row** by its grip (⠿, left of its heading), or by dragging its heading, or with its **↑** and **↓**
  buttons. From the keyboard: Tab to the row's grip, press Space, the arrow keys, and Space again (Escape puts it
  back), or use ↑ and ↓. The rows start in the menu bar's order (View, Format, Insert); the order you save is kept.

- **Drag** a line by its grip (⠿) to move it; a blue line shows where it will land. This works with a finger too.
- **From the keyboard**: Tab to a line's grip, press Space to pick it up, the arrow keys to move it, and Space to drop
  it, or Escape to put it back where it was.
- **Dividers** ("──── divider") mark where a row may wrap onto a new line on a narrow screen. **Add divider** puts one
  after the shown buttons; drag it where you want it. Remove one with its **×**, or drag it out of the list.
- **Restore defaults** puts back a row's own buttons and dividers.
- **New buttons:** when a later version adds a button to a row (as Space was), it appears in your row too, beside its
  neighbors. A button you took out stays out. A new row appears where it belongs among yours.

**Save** keeps it all; **Cancel** forgets it. The menus never change, so everything is still there.

Your toolbar is kept in this browser for every document (or by the site, if it keeps it for you). A toolbar you
customized before the view row existed keeps your Format and Insert rows and shows the view row as it starts.

## Tools

| Item | What it does |
|---|---|
| **Count…** | Words, characters, paragraphs, and the things in your text, with any limits. See [Count](#count) |
| **Comments…** | Every comment, with a filter. See [Comments](#comments) |
| **Compare versions…** | Two versions side by side or inline. See [Compare versions and who wrote what](#compare-versions-and-who-wrote-what) |
| **Who wrote what** | Your text underlined by who brought each stretch in |
| **Check cues…** | Citations whose cue the site would word differently, with Use and Keep mine. See [Citations](#citations) |
| **Access summary…** | Who reads which words, passage by passage. Only where the site uses access conditions. See [Passages for some readers](#passages-for-some-readers) |

Compare and Who wrote what are there where the site keeps versions; a site may add tools of its own after these.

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

**Setting your own cue.** The form's **Cue** field, under the work, shows the cue the citation will have. Draft fills
it from how the site describes the work, and says "generated". To use your own, type it there and save: it is written
exactly as you typed it (`cue:"Smith on tides"`), and draft never changes it on its own. **Use generated** puts the
site's wording back. Leave the field empty and the generated cue is used: a citation always has a cue. Readers never
see the cue (they see the formatted citation); it is for anyone reading the text file.

When the site describes the work differently from your cue, the form says **Suggested cue: Smith & Lee 2024**, with
**Use suggestion** (which fills the Cue field) and **Keep mine** (which leaves it alone). **Tools → Check cues…** goes
through the whole page, with **Use** and **Keep mine** for each, or **Use all** and **Keep all**; it shows how many
there are, such as "Check cues… (2)". A bar above the text appears only when something while you work gives a better
cue: the site's description of a work changes, or a DOI you typed is found. Keep mine isn't asked again for that cue
in this browser. A cue draft wrote itself follows the site's description. Typing a DOI (`{cite doi:10.5555/12345678}`)
works too: when the site can find it, a readable cue is suggested the same way.

**Changing one.** Open it (click its chip, or put the cursor in it and choose Edit). Nothing you didn't touch changes.
**Other settings in this citation** appears only when there are some; leave it alone unless asked. Choosing a
different work marks the page, words before it, and topics, which were written for the old work: choose **Keep** or
**Clear** for each, then save.

`{cite endnote}` on a line of its own says where the list of works cited goes; without it, the list goes at the end.
`{cite list …}` places a reading list. Neither is a citation, so neither opens in the form.

## Figures

The Figure dialog has the form on the left and, on the right, **How it looks** (the image, or the drawing) above
**What it writes** (the exact tag it will put in your text, updated as you type). In a narrow window they stack: how
it looks on top, then the form, then What it writes, folded away (open it to check the tag).

1. Put the cursor on an empty line where the image belongs, and choose **Figure**.
2. At the top, under **Image**, choose one the site already has, or **Upload an image**. You can also drag an image
   file from your computer onto the dashed box around the button; it turns blue (in this demo's colors) while you hold
   it there. A file that isn't an image is refused with a message, and dropping one anywhere else in the dialog does
   nothing.
3. Fill in **Alt text**: what the image shows, for someone who can't see it. It's required. Add a **Caption**, and a
   **Label** (`fig:depth`) to number it ("Figure 1") and refer to it with a cross-reference. These are always at the
   top, never folded away.
4. **Credit** (folded away) holds the image's **Credit**, **License**, and **Source**. Beside License, the small arrow
   lists standard licenses (CC BY 4.0, CC BY-SA 4.0, CC BY-NC 4.0, CC BY-ND 4.0, CC BY-NC-SA 4.0, CC0 1.0, Public
   domain, and All rights reserved, plus any the site adds): pick one to fill the field, or type your own.
5. **Layout** (folded away) holds **Alignment** (left, right, center, wide, full), **Width**, and whether text **wraps**
   around it; leave them for the site's usual layout. Insert.

A folded group says what it holds in one line ("None given", "Center, full width"), and the dialog remembers, until
you close the page, which groups you like open. If something needs fixing (no alt text, say), the dialog says so
beside its buttons, marks the field, and opens a folded group with the problem inside.

The preview shows the image at once, before it's published. A caption can hold a citation, a cross-reference, and
math, written as in the article; citations in captions count as cited.

### Live figures

Where the site has its own drawings (a chart, a diagram drawn from numbers), the Figure dialog starts with a choice:
**Image** or **Live figure**. A live figure is drawn by the site's code from a few settings you choose; only the
settings are written in your text.

1. Choose **Figure**, then **Live figure**, and under **What it draws** pick one of the site's drawings (with only one,
   the dialog names it: "Draws: Wave").
2. Open **Settings** and change what you like (amplitude, frequency, color, …). The figure is drawn as you type, and a
   value that won't do is marked where you typed it.
3. Fill in the label, description, and credit as for an image. **Layout** (alignment, width, wrap) is folded away,
   since the site's usual layout is usually right; open it to change them. Insert.

Switching between Image and Live figure keeps the alt text, caption, credit, license, source, label, and layout. To
change a live figure later, put the cursor on it and choose Edit (⌘E), or click its card in Tidy view. Its settings
are folded away, summed up in a line ("amplitude .60, frequency 2, color blue"); open them to change one. Only what
you change is rewritten. The dialog remembers, until you close the page, which groups you like open.

## Equations and cross-references

Choose **Equation** (⌘M). Type LaTeX, or build it with the palette (fractions, roots, sums, integrals, matrices, cases,
Greek letters, relations), and watch it beside you as it will read. Under **Where it goes**, choose **On a line of its own** or **Inside the
sentence**, and give it a label (`eq:sample-size`) if you'll refer to it. Save. To change one, put the cursor in it
and choose Edit (or click its chip).

If you know LaTeX, type it: `$p \ge 0.10$` in a sentence, `$$ … $$` on its own line, with `{#eq:name}` after it to
number it. Refer to an equation, figure, or table with **Cross-reference…**, or type `{ref eq:name}`, which reads
"Eq. 1". Never type a number: move things around and every number and reference follows. A mistake in the math, or a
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

## Count

**Tools → Count…** shows how many words, characters (with and without spaces), and paragraphs your text has, how
many figures, tables, equations, citations, footnotes, and cross-references, and how many words are in each part: body text, headings, the abstract, block quotes, captions, table cells,
footnotes, and references. Select some text first to count that too: the numbers then
stand in two columns, Whole text and Selection. The status line at the bottom shows the same
count all the time.

What counts is a document setting (**File → Document settings…**, What counts): by default body text, headings, the
abstract, and block quotes count, and captions, tables, footnotes, references, and citations don't. A citation, when
citations count, counts as its cue ("Bell 1992, 94" is three words). If your page or site sets a **word limit**, the
status line shows "4,212 / 4,000 words", and Count's What counts says where the limit comes from.

**Limits as you write.** When your page or site sets a limit (in words, characters, paragraphs, or pages), a thin bar
just above your text fills as you write, with the percent at its end: "81%". It changes color when you're within
10% of the limit, and again when you're over it ("112%"). If there are several limits, it shows the one you're
closest to. Point at it, or Tab to it, to see every limit in words ("3,240 of 4,000 words (81%), set by the site; and
18,200 of 25,000 characters (72%)"); click it, or press Enter, to open Count. Pages are an estimate, from your word
count (500 words a page unless your site says otherwise), so the bar says "about 6.5 of 10 pages". You can set a
limit for one page in **File → Document settings…**, What counts.

To count differently, open **What counts** in the Count dialog and switch parts on or off, or citations: the numbers
change at once, for this count. **Save to document** saves your choices in the page's document settings (Undo puts
them back); **Restore** goes back to the page's. **Notes** explain anything in your text that counts
in a less obvious way, such as math or code.

Things with numbers read "3 (2 numbered)" when only some are numbered; when all are, or none, just the number.

**Copy report** copies the counts as a short report (the title, today's date, the numbers, with a Selection column
if you selected text, and what counted) to paste into an email. You can also select the numbers and copy them.

## Compare versions and who wrote what

Where the site keeps versions, Tools also has:

- **Tools → Compare versions…** compares any two versions, or a version and your text now: choose an older and a newer
  one. **Inline** shows one column; **Side by side** shows the older on the left and the newer on the right. A line
  at the top says how much changed ("+120 words, −45, 3 paragraphs moved"). A changed setting in a figure, box, or
  citation is said in words above the change ("Figure 2 (wave): frequency 2 → 3"), not left as one long tag swapped
  for another. What happened to comments is listed above the text, in words ("Comment k3x9: Jun Park replied",
  "Comment r2d5 resolved by Ada Quinn", "New comment by Mara Ellison on “masks were carved”"), and a comment's tags in
  the text show as small Comment and end chips.
- **Tools → Who wrote what** underlines each stretch of your text in the color and line of the person whose version
  brought it in, with a list of everyone, their words, and their share. Point at a stretch (or Tab to the text and use
  the arrow keys) to see who, when, and how ("Ada Quinn, 20 Dec, replaced Jun Park’s wording"). A setting someone
  changed in a figure, box, or citation says which ("Brad Lee changed frequency 2 → 3 on 24 Dec"), and the rest of the
  tag keeps its writer. **Show** picks one
  person, people only, or models only. A model's suggestion shows the model as its writer and the person who accepted
  it. Where the site doesn't record who made a version, or words came in by a paste, they're marked **unknown**: the
  editor never guesses. Try it in the demo with the essay that has a history (File → Open…).

## Boxes

A box puts a border around some text, to set it apart: a sidebar beside the text, a note, a warning, or the
read-aloud text of a game module. Select the lines, then choose **Insert → Box…** (or the **Box** button in the
insert row). With the cursor in a block quote or a list, the box goes around the whole quote or list (the dialog says
so): a box can't go inside one. The dialog shows the box as it will look, with text around it, and what it will
write:

- **Preset**, **Title**, and **Label**, always at the top. The preset is a named look (Sidebar, Note, Warning,
  Read aloud, and any your site adds); everything below changes it for this box only, and a field left at its default
  shows what the preset gives, grayed ("Default: the preset's sky"). The title is a heading on the box's top line,
  which screen readers announce it by. The label, `box:name`, is only for referring to the box: `{ref box:name}`
  reads as its title (boxes aren't numbered).
- **Border & fill** (closed, with a line saying what it holds, such as "thin solid sky, fill sky"): **Border** thin,
  medium, or thick (or pixels); **Border style** solid, dashed, dotted, double, or none; **Border color** and
  **Fill**, a color from the palette, which looks right in light and dark mode and prints lightly, or a CSS color
  of your own (`#f6edd6`). A value that isn't a color is refused.
- **Layout** (closed, "Floats right, 40% wide, normal padding"): **Width**, fit the text, the full column, a share of
  it (40%), or a length (30em); **Float**, left or right, and the text wraps around the box. It stops wrapping at the
  next heading of level 2 or above (`#` or `##`; the document setting **Layout**, below), or where you put a
  `{break wrap}` line, and on a narrow screen the box is full width; **Align**, for a box that doesn't float;
  **Padding**, the room between the border and the text: None, Tight, Normal (the default), Roomy, or a length of
  your own (`1.5em`).

Hover over a field for a hint. On a wide screen the choices are on the left and the preview and the line it writes
are on the right; on a narrow one they're stacked, with the preview first.

In the text, a box is a line above and a line below, with ordinary Markdown between them (paragraphs, lists,
emphasis, citations, math, and footnotes, which are numbered as if the box weren't there):

```
{box read-aloud | float:right | width:40%}
Black water fills the chapel to the knees of the saints.
{box end}
```

In Tidy view the two lines are chips; click either to change the box, or to remove it (its text stays). A box can't
go inside another box, or inside a block quote or a list, and one that isn't closed with `{box end}` is shown as
written, with a note in the status line. A `{box …}` line straight after a quote's line, with no blank line between,
is part of the quote (that's how Markdown reads it), so it stays as written: put a blank line before it, or put the
whole quote inside the box.

### Stopping the wrap

Text wraps beside a floated box, or a figure set to the left or right with **wrap**, until:

- **a heading of level 2 or above** (`#` or `##`). To change the level, File → Document settings… → Layout: "Text
  stops wrapping beside a floated figure or box at" (level 1 to 6, or never). In front matter, `document: { layout:
  { clear_at: 3 } }`.
- **a `{break wrap}` line**, anywhere: Insert → Break → Stop wrapping. What follows starts below the float, on screen
  and in print. It is invisible in the preview and in print (only its effect is left); you see it as a chip in Tidy
  view.

## Comments

A comment is a note on some words for the next person: a question, a doubt, a "check this". Others reply, and when
it's settled someone resolves it. Comments stay with the page (in its versions too) and are **never published**:
not in the preview a reader sees, not in print, not in an HTML export.

- **To comment,** select the words and choose **Insert → Comment…** (⌘⌥M, or Ctrl+Alt+M), or the **Comment**
  button beside Footnote and Citation. Write your note and choose Comment. With nothing selected, the comment goes at the cursor, as a point. If the site doesn't know your
  name, the dialog asks for it once (this browser remembers it).
- **To read and reply,** click the highlighted words in the preview (or press Enter on them), or, in Tidy view, the
  small Comment chip where they start. The dialog shows the words, every message with who wrote it and when, and a
  Reply box. **Resolve** when it's settled (it says who resolved it, and when); **Reopen** brings it back;
  **Delete thread…** removes the comment and its messages and leaves the words. Each message has its writer's
  picture (or initials) beside their name.
- **Messages can use a little Markdown:** `*emphasis*`, `**bold**`, `` `code` ``, `[a link](https://…)`, and a blank
  line between paragraphs. Anything else shows as you typed it.
- **Urgent:** the small flag in a comment's dialog marks it urgent. Urgent comments show a small flag in the list and
  beside their words, and the list can show only those. Most comments won't need it.
- **To see them all,** choose **Tools → Comments…**, or the "3 comments" in the status line: a filter, **Urgent
  only**, **Show resolved** (the same switch as View → Show resolved comments), and the list in the order of the text.
  **Copy report** puts them on the clipboard, for an email.
- **Right-click** (or Shift+F10) on selected words for **Comment…**, or inside highlighted words for **Open comment
  thread**.
- **To suggest other words,** select the ones you would change and choose **Insert → Suggest a change…**. Edit them in
  the box, or clear it to suggest taking them out, and say why if you like. The article stays as it is. The preview
  strikes out the old words and shows the new ones beside them, for you and the other writers only.
- **To decide on a suggestion,** click it. **Accept** puts the new words in the article, and **Reject** leaves it alone.
  **Tools → Comments… → Go through them** takes them one at a time. If the words have changed since the suggestion was
  made, you're told and asked again. Undo takes back an accepted one.
- **Resolved comments are hidden** unless View → **Show resolved comments** is on. To read the preview with no
  highlights at all, turn off View → **Show comments in preview**, or choose **Print**.
- **In Web,** rest the pointer on highlighted words, or move to them with Tab, and the comment shows. Click the words, or
  press Enter, to open it and reply. Escape puts it away.
- **To see them all at once,** choose View → Layout → **Annotated** (or its button over the preview). Each page is drawn
  a little smaller, with its comments in the margin and a line from each to its words. Click a comment, or its
  **Reply**, to open the thread. Long threads are shortened there.
- **On paper:** print from **Annotated**, or choose **File → Print with comments…** from any view. They print in the right margin, with every word. Open comments print,
  and resolved ones if you are showing them. Comments that don't fit beside a page follow on a page of their own. Comments
  whose words were deleted aren't printed.
- Comments may overlap: two people can comment on words that cross, or on exactly the same words, and a comment can
  run from one paragraph (or box) into another. Where they overlap, the highlight is deeper.
- In the text, the commented words sit between two small tags, `{comment id:k3x9}` and `{comment end | id:k3x9}`
  (in Tidy view, a Comment chip and an "end" chip). Leave them be: deleting one leaves the comment without its words,
  and it shows in the list as "its words were deleted". The messages themselves are kept at the end of the page,
  out of sight in the editor: change them only through the comment dialogs.
- Some sites open the editor for **comments only** (for a reviewer): the text can't be changed, but you can select
  words, comment, reply, and resolve.

Not the same thing: `comment:"…"` inside another tag (`{figure … | comment:"check the license"}`) is a private note
on that one tag, with no replies. It is kept as written and never shown.

## Footnotes, breaks, and other marks

- **Footnotes:** Insert → Footnote, or type `[^1]` where the mark goes and `[^1]: The note.` on a line of its own
  below. Notes are numbered in the order you use them, so the label can be any word (`[^method]`).
  In Tidy view the mark shows as its number, raised, and the note's `[^1]:` as "Note 1": click either to go to the
  other. A mark can be dragged like a citation; the note's marker stays with its note.
- **Superscript and subscript:** `1^st^` gives 1ˢᵗ, `H~2~O` gives H₂O (or use Format).
- **Breaks**, for a page that will be printed or saved as a PDF: Insert → Break puts one on a line of its own.
  `{break page}` starts a new page; `{break section}` a new section, on a new page, or on the same page
  (`start:continuous`), or the next odd or even page, and with columns (`columns:2`) until the next section break.
  Columns can have a gap of your own and a line between them (`gap:1cm`, `divider:yes`; in the Break dialog, "Gap between
  columns" and "A line between the columns"). In the dialog a number alone is read in your own units and written with
  them: `1` is 1 cm, or 1 in in the US. The line can have its own thickness, style, and color (`divider_width:2pt`,
  `divider_style:dashed`, `divider_color:rose`); the color can be any CSS color, such as `#73a`. Columns end level unless you turn off **Balance the columns**
  (`balance:no`): in Print, each then fills the page before the next one starts;
  `{break column}` starts the next column. A section break can also leave the header off its first page, or leave that
  page blank (`first_page:no_header`, `first_page:blank`; in the Break dialog, "The section’s first page"). On screen each is a
  labeled line; in print the break happens and the line
  isn't printed. In Tidy view each is a chip: click it to change or delete it. `{break wrap}` (Stop wrapping) is the
  one that works on screen too: see [Stopping the wrap](#stopping-the-wrap).

## Spaces and line breaks

Markdown folds a run of spaces into one, drops spaces at the end of a line, and throws away blank lines; some
characters can't be seen at all. Insert → **Space…** and Insert → **Line break…** put in what keeps what you mean, and
in Tidy view each shows as a small chip, so you can see it. Click a chip, or press Enter just before it, to change it
in place, or to delete it.

**Spaces** (across the line):

| Chip | What it is | What it writes |
|---|---|---|
| `␣`, `␣ ×3`, `␣ 2em` | A **space** Markdown won't collapse: one space, three spaces, or 2em wide (an em is the size of the text) | `{space}`, `{space 3}`, `{space 2em}` |
| `␣ ×3 nb` | The same, **keeping the words together** on one line | `{space 3 nobreak}` |
| `nbsp` | One **non-breaking space**: keeps "p. 94" or "10 km" together | the no-break space character itself, which every Markdown renderer already understands |
| `thin`, `thin nb` | A **thin space**, narrower than a word space, and one that keeps the words together | the thin space characters |

The **Space** dialog has an amount (spaces, em, or thin spaces) and **Keep words together**. One space kept together is
written as the non-breaking space character.

**Line breaks** (down the page):

| Chip | What it is | What it writes |
|---|---|---|
| `↵` | A **line break** inside a paragraph (a new line, not a new paragraph) | a backslash at the end of the line, Markdown's own. `{break line}` says the same in words; both work |
| `↵ spaces` | The same line break, written as two spaces at the end of the line. You can't see those spaces, so the chip shows them; they're kept as you typed them | (kept as written) |
| `↵ 1.5`, `↵ double` | A line break with **line spacing**: the next line starts 1.5 or 2 lines down | `{break line 1.5}`, `{break line 2}` |
| `↵ 12pt`, `↵ 1em` | A line break with that much **space after it** | `{break line 12pt}`, `{break line 1em}` |

The **Line break** dialog offers Single, 1.5, and Double with one click, or Custom: a number and a unit (lines, points,
or em). Single keeps a backslash or spaces exactly as you typed them. A `{break line 2}` on a line of its own, between
paragraphs, adds the same space between them.

**Hyphens** (Insert → Special character): `soft -`, a **soft hyphen**, where a long word may break, with a hyphen, at
the end of a line (otherwise it doesn't show); and `nb -`, a **non-breaking hyphen**: the words either side stay on one
line. Click one to change it to the other.

- **Amounts:** a space is 1 to 24 spaces or em in quarters (¼ to 12). A line break's spacing is lines in quarters (1
  to 6), whole points (1 to 72), or em in quarters (¼ to 6). Any other amount, such as `{space 2cm}`, is kept as
  written, drawn as one space (or a single line break), and shown with a question mark on its chip.
- With **Tidy** off (View → Tidy), the same stretches are tinted in the text instead, so you can still see them.
- Try it: the demo's `?sample=spaces`.

## Pages, headers, and footers

View → Layout → **Print** shows your text as it will print: pages of the paper's size, with page breaks, sections,
columns, and a header and footer on each page. It catches up a moment after you stop typing. Print (⌘P) prints those
pages as you see them.

To change the paper, the margins, or the headers and footers, click **Page…** in the bar over the preview. The paper starts
as Automatic: your site's own, if it has one; otherwise Letter in the US and Canada, and A4 in most other countries. All
of it is saved with the page.

For a landscape page, or a paper of any size, click **Page…** too. Choose **Portrait** or **Landscape**; the small page
turns as you do. For your own size, choose **Custom** under **Paper size**, and type a width and
a height, such as `11in` and `13in`, or `28cm`. A number alone is read in your own units: `11` is 11 in in the US, and
11 cm elsewhere. Each can be from 2 inches (50 mm) to
10 meters (393 inches), for a poster or a banner. If the width is more than the height, the page is landscape. The whole
document has one paper. To turn only some pages, for a wide table or figure, put a section break before them (Insert →
Break, **Section break**), open **Orientation** in its dialog, and choose **Landscape** (`orientation:landscape`). A
section that starts on the same page can't turn: under **The section starts**, choose **On a new page**. The next section
break goes back to the document's own way.

If your page is larger than your printer's paper, choose **File → Print across sheets…**. It prints each page in pieces on
Letter, A4, or Legal, at full size. Start with the first sheet, and go along each row in turn:

1. Cut the sheet along its dashed lines. There is one only where it lies over another sheet: on its left, above, or both.
2. Lay the cut edge on the solid line of the sheet on its left, or above, so that the round marks and the words meet.
3. Join them. What you covered is the overlap, which both sheets print, so there is room for glue or tape.

The round marks and the lines all end up cut off or covered. You needn't cut the outside: it stays blank, with small gray
corners where the page ends, in case you want it trimmed to size. A page in one row or one column has no round marks: match
the cut edge, the solid line, and the words.

Chrome, Edge, and Firefox take the paper from the page when you print. Safari doesn't, so there:

- a landscape page is turned to fill upright paper, so you needn't choose Landscape (if you do, it prints straight);
- for paper other than your usual Letter or A4, a note says which size to choose in the print window.

Every page has six places in its margins: upper left, center, and right, and lower left, center, and right. Set them in
**File → Document settings… → Page** (or click a header or footer on a page, or **Page…** in
the bar over the preview). The tab shows a small page, to scale: click one of the six places on it to write what it holds beside the page.
Each place holds a little text and tokens, which the token buttons put in at the cursor: `{page}` (the page number),
`{pages}` (how many), `{section}` (the section's title), `{heading}` (the heading you are under on that
page, which needs no section breaks), `{section-page}` and `{section-pages}` (the page within its
section, and how many the section has), `{title}`, `{date}`, and `{author}`. So "Page {page} of {pages}" reads "Page 3
of 12"; the tab shows how it reads on page 2.

The margins are the dashed lines on the small page: click one (the arrows show where) to set all four, with units
(`20mm`, `0.75in`), or **Same on all sides**. Below the page: **On the first page** (the same, no header,
or blank), **Section first pages**, and, under **Page numbers**, the first number, the section numbering starts from,
and whether it starts again at each section.

For a logo, formatting, or anything more than a line, choose **Edit for this section in the text**: it goes to the
section's block for that place, or writes one, so you can use the whole editor.

A section (the part after a section break, Insert → Break) can have its own header or footer. Put a block anywhere in
the section: the place on a line, the words on the next lines, and an end line.

```
{header right}
Part two: {section}
{header end}
```

**Insert → Header or footer** writes one at the cursor. It holds for that section, and the sections after it keep it
until one sets its own. It shows only in the page margins, never in the preview's text, and it isn't counted as words.
In Tidy view the two lines are chips and the words between are ordinary text. A section that starts part way down a
page takes its header from the next page.

A block can use `**bold**` and `*italic*`. One that starts with an image is laid out as a masthead: the image on the
left, then a title in large type and a smaller line under it.

```
{header left}
![Example Press](mark.svg)
**Example Press**
Working papers
{header end}
```

## Passages for some readers

Some sites let a page say different things to different readers: a reviewer and the public, members and everyone
else, the printed copy and the web page. **The site decides what the choices are** (its *conditions*, such as
Audience or Medium, and their values); the editor shows you those and nothing else. Where a site has none, none of
this appears.

- **See a copy:** the **Access** bar above the preview has one menu per condition (Audience: Public ▾, Medium: Web
  page ▾). Choose values and the preview shows that copy. Print, Pages, File → Export → HTML, File → Download this copy,
  word counts and the limit meter, and Find's **This copy** all follow it. It isn't saved with the page, and it hides
  nothing from anyone: it's a way to see a copy, not to protect one. Your own tools (the text, Versions, Who wrote
  what, comments, Export → Markdown, and Find's **This text**) keep showing everything.
- **Write a passage:** select the words and choose Insert → Access…. Tick who reads them (any of the values you tick
  for one condition, and all the conditions you tick: Reviewer or Editor, *and* Print), and type what they
  read. **Add a case** gives a second group different wording (the first case that matches a reader wins); tick
  **Everyone else** in one for all other readers. A case folds to one line when you go on to another; click it to open
  it again. If the dialog can't save yet, a red box shows what is missing. **What it writes** opens to show the
  markers, and a sentence for each case. In Tidy view the passage is a chip
  that names who reads it (“Access: Audience Reviewer · Medium Print”); click it to change it.
- **As written:** a phrase is `{access audience:reviewer:"An earlier study" | otherwise:"Our earlier study"}`. A longer
  passage puts `{access audience:reviewer,editor medium:print}` on a line of its own before it and `{access end}` after
  it, with `{access otherwise}` between the two wordings if everyone else reads something. If your site has a main
  condition, you can name its values alone: `{access members}`.
- **If a passage is written wrongly** (a missing quote, a value your site doesn't have, a near miss such as
  `{Access …}`), the bar says where, the passage is left out of every copy (never replaced by the otherwise wording),
  and nothing is printed, exported, or downloaded until it's fixed, rather than risk sending the wrong words. Saving
  still works, so you can fix it later.
- **See who reads what:** Tools → Access summary… lists every passage on the page, in order, with who reads which
  words. Any that can't be read come first, in red boxes, with a button that fixes it where there is one. Click a
  passage to go to it; **Back to the summary**, above the text, brings you back to the same place in the list. **Copy
  report** copies the list for an email. It holds every reader's words, so mind who you send it to. The menu item is
  grayed out while the page has no passages.
- **Check that a copy hides who wrote it:** Tools → Check anonymity…, or the mark beside **Previewing**, over the preview
  (“⚠ 5 to check”, or “✓ Nothing left to check”). It looks for your names (from the page's authors, or as the site
  knows them), citations of your own work, phrases like “our previous work”, acknowledgement and funding sections, links
  to your own sites, and references or footnotes the copy would leave pointing at nothing; your site can add findings of
  its own. It shows one at a time, with what those readers will read instead: **Enter** fixes it and goes on (change the
  words first if you like; everyone else still reads yours), **O** says it's OK, and **S** skips it. **Shift+Enter**
  fixes the same name everywhere, and works when there is only one place too. A bar shows how far along you are, what's left stays
  in red boxes, and what you've done folds away below, where you can take it back or look again. **Save**, or **⌘S**
  at any time, keeps what you've done, and what's left is found again next time. When nothing is left, **Enter** saves.
  **Cancel**, or Escape twice, undoes everything since you opened it. A name in a table's caption, a figure's details,
  or an equation has no Fix it: reword it there for everyone, or mark it OK. Your OKs
  are kept with the page, privately, for you and your co-writers. Rules can't see everything: read the copy yourself
  too. The menu item is grayed out while the page has nothing for it to check.
- **Keep a name or a topic out of the page:** your site may have a list of names and topics that shouldn't be in any
  copy. When the page has one, **⚠ 3 private words** shows over the preview; click it, or Tools → Check anonymity….
  These come first, and work the same way, with one difference: **a fix changes the words for everyone**, not only for
  reviewers. Change the suggested words first if you like. A link whose address has
  the name in it is shown whole, and **Remove the link** takes it out and keeps its words. Some places, such as an
  address on its own or the page's title, are shown for you to change by hand. Earlier versions of the page may still hold the old words. The check finds only what
  is on the list, not a hint or a new nickname, so read the page yourself too.
- **What a copy leaves out besides your wording** depends on the site: a reviewer copy usually leaves out the
  page's author details, every comment and who wrote it (no comment highlights in its preview), `{author}` in
  headers and footers, and the version an HTML export came from. The editor can only leave out what it holds: the
  copy is only as private as the place that makes it keeps it.
- Numbers follow the copy: a figure or footnote left out of a copy leaves no gap, and the ones after it are numbered
  again for that copy.

## Saving and versions

**Save** (⌘S, or the Save button) sends your changes where the site keeps them. Where the site keeps versions (the
demo does, in your browser), you don't need to press anything to be safe: a version is kept when you pause, every few
minutes while you keep writing, when you leave the page, and just before and after big changes (importing, a long
paste, Restore).

- **Save** also keeps a version marked *saved*; **Name it**, in the status line, gives it a name.
- **Save a named version…** asks for the name first. Named versions are never removed to make room.
- **Versions…** opens the list beside your text, grouped by sitting (a stretch of work without a half-hour break),
  25 to a page (**Rows** at the foot changes it; ‹ and › turn the pages). Choose a version and it opens in a window
  over the list (drag its title to move it; the list stays where it was) showing what changed between it and your
  text now, word by word: words only in that version are struck through, words only in your text now underlined.
  **Show the exact source** shows the Markdown line by line; **Previous change** and **Next change** move between
  changes.
- **Restore this version** puts its text back; what you had is kept as a version first, and Undo puts it back.
  **Revert** does the same for your last save in one step (below).
- **Undo this version's changes** takes out only what that version changed, keeping everything written since.
- **Compare**, with two versions ticked, compares them in a window of its own, where you can pick others (or your
  text now). **Rename…** and **Delete** do what they say.
- **Edit → Find in versions…** finds every version holding a word or phrase: it opens the Find window with **All
  versions** chosen, and a window over the list shows the versions found. Choose one to see it with the words marked;
  **Next match** moves between them. **Select the N versions found** ticks them, for a passage you don't want kept
  anywhere; then **Delete**. Remember that your text now, and Undo, may still hold it.
- Every version has a checkbox. The checkbox at the top selects all the versions on the page shown, then none, then
  what you had ticked before; what you ticked on other pages stays ticked. Shift-click ticks a range, Space ticks the
  row you're on, and ⌘A ticks the whole page. The line under the list says how many are shown and how many are
  selected. Type in **Filter** to show only versions whose name or text holds some words; **Automatic, older than…**
  ticks the old automatic ones (never named or saved ones).
- The bar above the list acts on what you've ticked: **Delete** moves them to **Recently deleted** (in the bar),
  where they stay for 30 days: a note at the bottom says "Deleted 1 version. Undo" until you close it, and **Recently
  deleted** lists them, with **Put back** and **Delete permanently** (which asks first; only there is anything gone
  for good); **Export** saves them (or every version, with none ticked) in one file, a backup you can keep or take to
  another browser; **Import** brings such a file back (choose it, or drop it on the button), skipping versions
  already here; **Compare** compares one with your text now, or two with each other; **Restore** brings one back.
  **Undo** and **Redo** take back a delete, a rename, an import, or a put-back, until you leave the page (closing the
  list keeps them). To delete every version, tick the top checkbox on each page, then Delete.
- If the same page is open in two tabs, both say so once. Each tab keeps its own changes, and its own versions, so
  neither overwrites the other. When you come back, the editor offers what each closed tab kept, one at a time.
- An export (File → Export) says which version it came from, or "unsaved changes", at its end.
- If you come back to unsaved changes kept in this browser, a banner offers **Restore them**, or **Set aside**
  (keep them as a version; **Discard** where the site keeps no versions).

Versions kept in your browser stay in that browser only: clearing the site's data removes them, and anyone using the
same browser can see them. On the demo, versions are kept for the whole of `evilgeniusofevil.github.io`, which every GitHub
Pages project of that account shares and can read: don't keep confidential writing there.

### Done, and discarding your changes

Where the site can take you back to where you were (a list of pages, the question you were editing), the big button
is **Done** (the site may call it something else, such as **Back** or **Save & close**):

- **Done** (⌘Enter) saves, then takes you back. If the save doesn't go through, you stay, with the reason in red
  just under the buttons (and in the status line), and nothing you wrote is lost: fix the problem and press it again. With nothing new to save, it just takes you back. ⌘Enter is the key
  most web apps use to send or submit (a message, a comment), so it is the same here.
- **Save** (⌘S), beside it, saves and lets you keep writing. Save, **Discard changes…**, and **Revert** are dimmed
  (grey, with a dashed outline) when there's nothing to save, discard, or go back to (rest the pointer on one to see
  why), and light up as you type. Save and Revert dim again when you save; Discard changes… stays lit until your text
  is back to how it was when you opened it.
- **Discard changes…** throws away what you did since you opened the editor and takes you back. It asks first and says
  what you would lose ("Your changes since 3:12 PM: 214 words added and 3 new comments."). Where the site keeps
  versions, what you had is kept first as a version marked *before discard*, which you can bring back from Versions….
- If the editor is in a window of its own, **Escape** (or the **×** at the top right) closes it. With unsaved changes
  it asks first: **Keep editing**, **Discard changes**, or **Done**.

### Going back to a save

**Revert** (the button beside Save, or **File → Revert to last save**) takes your text back to the version you last
saved, with Save or Save a named version… (if you haven't saved since you opened it, to the text as you opened it).
It asks first ("Revert to the version saved at 14:32? Your changes since
then are kept as a version you can go back to."), with **Revert** and **Cancel**. Nothing is lost: what you had is
kept first as a version marked *before revert*, which is never removed to make room, and **Undo** (⌘Z) puts it back
in one step. The button is lit whenever your text has changed since your last save, and dimmed when it hasn't.

**File → Revert to a named version ▸** lists your five newest named versions; choose one to go back to it the same
way. **More…** opens Versions…, where Restore brings back any version at all.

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

### From Google Docs

Two ways, both kept as plain Markdown:

- **Download it as Word:** in Google Docs, File › Download › Microsoft Word (.docx), then **File → Import a file…**
  here. This brings the most across: the title and subtitle, headings, lists (nested and numbered), footnotes, tables,
  pictures with their alt text and their size in the Doc, page and section breaks (two-column sections too),
  horizontal lines, links (a link to a heading in the Doc goes to that heading here), comments with their replies,
  and bold, italic, underlining, strikethrough, superscript, and subscript. Its table of contents is left out: draft
  makes its own.
- **Copy and paste:** select in the Google Doc, copy, and paste here. Headings, lists, links, emphasis, and tables come
  across as Markdown; pictures come in as figures that still need alt text and a copy uploaded with Figure (Google's
  picture addresses stop working). A small box by the cursor offers **Text** if you wanted the words alone; Paste as
  text (⌘⇧V) pastes them plain to begin with.

If the Doc has **suggested edits**, you're asked first: **Accept all**, **Reject all**, or (where the editor keeps
comments) **Keep as suggestions**, to accept or reject one by one here. Nothing is accepted for you. Then **Review the import** shows what it could only
guess at: paragraphs with a border round them, or tables of one cell, may be **boxes**, and probable captions as
above. Boxes that look alike are asked about **once**: one example, "12 like this", and a choice for all of them (Make
boxes, Keep tables, or Leave as paragraphs, in the Doc's look, a preset's, or a box style you name); **Choose one by
one** for exceptions. Captions of the same shape are grouped the same way. It also lists anything that couldn't come
across (crops, a frame round a picture, links to a bookmark that isn't a heading). If your page already has a title,
it's kept, and the review offers the Doc's: **Use as the title**. Your site may also offer **File → Google Docs…** to choose a Doc straight from Google Drive.
More detail: [Importing from Google Docs](import-google-docs.md).

## Importing typed citations

If your text has citations typed as "(Bell, 1992, p. 94)" (pasted from a word processor, say), a banner says so.
**Import citations** shows each citation in its sentence with the work it matches and why ("same title, authors, and
year"), in three groups: **Needs your attention** (choose), **Works this site already has**, and **Probably right**
(chosen for you, and changeable). "Leave as written" is always there. **Convert** turns the accepted ones into real
citations in one step, and can replace the typed reference list with the automatic one; **Undo** reverses it all.

Some sites wait for typed citations before saving. **Save without importing** keeps each one as a flagged placeholder
that holds your words until it's given its work; the status line counts them ("1 unresolved").

## The context menu

Right-click in the text, in Tidy view or in the plain text box, for a small menu at the pointer. From the keyboard,
press **Shift+F10** or the **menu key**: it opens at the cursor. The few things you use most are at the top, and the
rest are in two submenus, **Format ▸** and **Insert ▸**, as in the menu bar. It holds only what fits where you are:

- **On a selection:** Cut, Copy, Paste; Bold, Italic, Link; then **Format ▸** (Heading 1, 2, and 3, and Normal text;
  Underline, Strikethrough, Superscript, Subscript; Code; Bulleted list, Numbered list, Quote, and Align ▸) and **Insert ▸** (Equation…,
  Figure…, Table; Footnote, Citation…, Cross-reference…; Break ▸ and Box…), in the menu bar's order and groups. A citation, cross-reference, footnote,
  or figure goes just after the selected words, never in their place.
- **On empty text:** Paste, then **Insert ▸**, then **Format ▸** (the line's heading level, lists, Quote, and Align ▸).
- **On a chip** (a citation, math, a reference, a figure, a table, a break, a box's start or end): Edit…, Remove,
  Copy tag (the marker exactly as written, options and all), and, in Tidy view, Move, which says how to move it
  (Alt+Shift+Arrow, or drag it). Remove takes the marker and the space beside it, nothing else; a box's start or end
  takes both its lines and keeps the text inside. Undo puts it back.
- **Always at the end:** Find… and Count….

**It knows the line you're on.** On a heading (`## …`), Format ▸ shows its level checked (Heading 2 ✓): choose
another level to change it, or Normal text to make it a paragraph again. Only the `#` marks change, never your words.
Words selected inside a heading still get Bold, Italic, and the rest. In a list, the list is checked (choose it again
to take the marks off); in a quote, Quote is. What doesn't fit the line is left out: no headings in a list, a quote,
or a table; no Table inside a table, no Box inside a box (or in a list or a quote); no figure, box, table, or break in
the middle of a heading; and nothing to format or insert in code.

Cut, Copy, and Paste work as the Edit menu's do. Paste is there only where the browser lets a page read the clipboard;
⌘V always works.
Up and Down move through the menu, Enter chooses, a letter jumps to the next item starting with it, Right (or Enter)
opens a submenu and Left closes it again, and Escape (or a click anywhere else) closes the menu and puts you back in the
text where you were.

**The browser's own menu**, with its spelling suggestions, is still there: hold **Alt** (**Option** on a Mac) as you
right-click. A site can also turn this menu off, leaving the browser's.

## Keys

On Windows and Linux, Ctrl takes the place of ⌘, and Alt of ⌥ (Ctrl+\, Ctrl+Alt+1). Where Ctrl+Alt is AltGr on your
keyboard and types a character (Ctrl+Alt+2 is ² on a German one), it still types it: choose from View → Arrangement
instead. A site can turn the arrangement keys off.

| Keys | |
|---|---|
| ⌘S | Save |
| ⌘B, ⌘I, ⌘K | Bold, italic, link (in a link, ⌘K opens its address to change) |
| ⌘E | Edit the block at the cursor |
| ⌘M | Equation |
| ⌘⌥M (Ctrl+Alt+M) | Comment on the selection |
| ⌘Z, ⇧⌘Z | Undo, Redo |
| ⌘F, ⌘G, ⇧⌘G | Find; next and previous match |
| Enter, Shift+Enter, ⌥Enter | In the Find window: next match, previous match, a new line in Find or Replace |
| ⌘P | Print (the article alone) |
| ⌘/ | The command palette: find any command by typing |
| ⌘\ | Write only, and back to the preview beside it (or below it, if you were using Stacked) |
| ⌥⌘1, ⌥⌘2, ⌥⌘3, ⌥⌘4 | Side by side, Stacked, Write only, Preview only |
| Shift+F10, or the menu key | The context menu at the cursor (Alt or Option with a right-click: the browser's own) |
| ⌥⇧ and an arrow (Alt+Shift+Arrow) | In Tidy view: move the chip just after the cursor (Left and Right a word, Up and Down a block) |
| Arrows on a dialog's title bar or corner grip | Move it, or resize it (Shift for bigger steps); Enter on the grip puts back its size |
| ⌘+ (or ⌘=), ⌘−, ⌘0 | Zoom the pane you're in: in, out, actual size (only inside the editor) |
| ⇧⌘F | Focus mode, on or off |
| Escape | Close a menu or dialog; leave Plain, then focus mode |
| Arrows in the menu bar | Move between menus and items |

## In Sveltia CMS

On sites that edit pages in Sveltia CMS, **Citation** and **Figure** are offered among the editor's blocks. Their
forms are the same as above: insert a **Citation** block and choose the work, page, words before it, how it reads,
and topics; insert a **Figure** block from the Insert menu and give it an image, alt text, caption, credit, license,
source, and placement. Sveltia shows the citation as it will read, and the page's file holds the same marker.
Try it in the [demo in Sveltia CMS](https://evilgeniusofevil.github.io/draft.inator/demo/sveltia/).

![The Cite block demo: the page's text with its citations on the left, and one citation open in the form on the right](images/cite-demo.png)

## If something looks wrong

| You see | It means | What to do |
|---|---|---|
| The work isn't in the list | It isn't in the site's references yet | Ask a curator to add it, or import it from your typed reference list |
| A work shows its cue instead of a title | The site hasn't found the full reference yet | Cite it as usual; it fills in when the reference is found |
| "2 to fix" in the status line | Math with a mistake, or a reference to a missing label | Hover it for the list; each is marked in the preview |
| Save waits for typed citations | The site asks for real citations | Import citations, or Save without importing where allowed |
| A pull request check says a cue is stale | A work's details changed after you cited it, or the cue is one you wrote | Choose Use or Keep mine in **Tools → Check cues…**; a maintainer can refresh all cues |
| A bar says citations have a suggested cue | A work's description changed, or a DOI you typed was found, while you worked | **Review cues**: Use the suggestion, or Keep mine; × puts it aside (Tools → Check cues… still has it) |
| You want a different cue | The Cue field holds the generated one | Type yours in the form's **Cue** field; **Use generated** brings the site's back |
| Sveltia won't save: "This field is required" | A figure has no image or no alt text | Fill them in |
| `{cite endnote}` or `{cite list …}` in a page | These place the endnotes or a reading list | Leave them |
