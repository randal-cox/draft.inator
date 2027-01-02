# The data contract (0.7)

draft.inator's blocks run in the browser and know nothing about the host site's build. The host gives them data as
globals, written by its build into one script loaded after Sveltia and before the blocks.

## What the host provides

### `window.DRAFT_WORKS`: the works a writer can cite

```js
window.DRAFT_WORKS = [
  { "id": "bell-1992-ritual", "note": "Bell 1992", "title": "Ritual Theory, Ritual Practice", "year": 1992 },
  ...
]
```

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | The record id the marker cites (citation.inator's record id: a slug or a DOI) |
| `note` | yes | A short human description, as citation.inator's `describeCitation(id, cache)` gives it ("Bell 1992"; "Ainsworth et al. 1978") |
| `title` | yes | Shown in the picker beside the note; `""` is allowed |
| `year` | no | For sorting and search |

Every work a page already cites must be in the list, including works not yet resolved to a reference; give those
their in-text wording as `note`, so an existing marker never opens with a blank.

In korazonresearch.org the build makes this by running citation.inator's `describeCitation` (from
`citation-inator/tools`) in Node over every record. Any site can make it with `draft-inator works` (`docs/tools.md`),
which does the same from a citation.inator cache. Use the same citation style as the site's build, so notes match.

### `window.DRAFT_TOPICS`: the topics a citation can be tagged with

```js
window.DRAFT_TOPICS = [ { "id": "ritual-theory", "label": "Theory › Ritual theory" }, ... ]
```

Optional. With none, the Topics field offers nothing and tags already in markers are kept.

### `window.DRAFT_COLLECTIONS`: what a page's front matter holds (0.5)

```js
window.DRAFT_COLLECTIONS = [
  { "name": "essays", "label": "Essays", "folder": "content/essays", "fields": [
    { "name": "title", "label": "Title" },
    { "name": "authors", "label": "Authors", "widget": "relation", "collection": "people", "multiple": true, "display_fields": ["{{name}}"] },
    { "name": "body", "label": "Body", "widget": "markdown" }
  ] },
  ...
]
```

Optional; only the editor's Details panel reads it (`mountEditor(el, { collection: 'essays' })`). The format is
Sveltia CMS's `collections`, so a site with a Sveltia config passes its collections as they are (JSON, or YAML parsed
by its build). Of each field the panel reads `name`, `label`, `widget` (default `string`), `required` (default true),
`hint`, `pattern`, `options`, `multiple`, `min`, `max`, `value_type`, `time_format`, and, for relations,
`collection`, `value_field` (default `{{slug}}`), and `display_fields`. Anything else is ignored, not an error.

It edits the widgets `string`, `text`, `number`, `boolean`, `datetime`, `date`, `select`, `relation`, `image`,
`file`, and `list` (of plain values). Other fields (`object`, a list of objects, `code`, a site's own widget) and any
value too complex for a form are shown as kept and written back exactly as they were; so are keys the collection
doesn't describe. A `markdown` field named `body` is the text being written.

### `window.DRAFT_ENTRIES`: what a relation field can point to (0.5)

```js
window.DRAFT_ENTRIES = {
  "people": [ { "slug": "mara-ellison", "name": "Mara Ellison" }, ... ],
  "topics": [ { "id": "ritual-theory", "label": "Theory › Ritual theory" }, ... ]
}
```

Optional. Entries by collection name, each `{ slug, ...fields }` (whatever `value_field` and `display_fields` name).
A relation whose collection has no entries offers nothing, and values already in a page are kept and shown.

### `window.DRAFT_CITATION_KEYWORD`: the site's citation keyword (0.5.1)

```js
window.DRAFT_CITATION_KEYWORD = 'cite';   // the default; set it before src/blocks/citation.js loads
```

One word, lowercase letters and hyphens. The Cite block reads and writes markers with it, the importer and the
hand-typed check look for it, and every call into citation.inator passes it as `citationKeyword`. A site has one
keyword, with no alias (cite.inator 0.5.1; issue #33). `draft-inator migrate` moves a site's pages from an old
keyword. The block reports the keyword it uses as `window.DRAFT_CITATION.keyword`.

### `window.DRAFT_DOCUMENT`: the site's document settings (0.6.0)

```js
window.DRAFT_DOCUMENT = {
  words: { fig: 'Fig.' },                                  // the site's house style
  collections: {                                           // per collection, over the site's
    papers: { numbering: { equation_style: 'by_section' } }
  }
};
```

Optional. How a page is **numbered, worded, and counted** when it says nothing itself ([document settings](document-settings.md)).
The editor's preview, Tidy view, and Cross-reference dialog read it; a site's build must number the same way (below).
The same shape as the front matter's `document:` key, plus `collections` (by collection name, as in
`DRAFT_COLLECTIONS`). `mountEditor`'s `documentDefaults` option, when given, is merged over it, key by key. Keys and
values this version doesn't know (`profiles`, a later setting, a site's own) are ignored, not errors.
It may carry the `page` group too (paper, margins, and headers and footers: [document settings, "Page"](document-settings.md#page)),
which is how an app puts its branding in every page's header or footer:
`window.DRAFT_DOCUMENT = { page: { header: { left: 'Hollowmere Review' }, footer: { center: 'Page {page} of {pages}' } } }`.

### `window.DRAFT_BOXES`: the site's box presets (0.6.0)

```js
window.DRAFT_BOXES = {
  presets: {
    spell: { label: 'Spell', title: 'Spell', border: 'thin', color: 'lilac', fill: 'lilac', width: '40%', float: 'right' },
    note: { fill: 'mint' }                                 // replaces the built-in note
  }
};
```

Optional. Named bundles of [box](#boxes-060) options, so a page can write `{box spell}`. Each is the box
options below (and `label`, the name the dialog shows); a value is checked exactly as the option is, and one that
isn't valid is dropped with a note, so a site's preset can't put other CSS on a page either. A site's preset replaces
a built-in one of the same name. `mountEditor`'s `boxes` option is merged over it.

**A box style named in the import review** (added 26 Dec 2026, additive; Randal: "yes"): when a person names a style
for a group of boxes ("A box style named… tip"), it becomes a preset in exactly this shape, `{ label, border?, style?,
color?, fill? }` (the file's look, the name as typed for its label, every value checked as above). The editor uses it at
once and hands it to the host through `boxes.save(name, preset)`, for the host to keep in its `window.DRAFT_BOXES` (or
wherever it builds that from), so the next page opened knows it too. With `save`, the boxes are written with the name
alone, `{box tip}`, and follow the preset when the site changes it; a host without `save` gets the name and the look
written out, `{box tip | style:dotted | fill:#efefef}`, which draws the same with or without the preset.

## What the blocks write

### Cite

cite.inator's marker grammar (0.6), shown with the default keyword:

```
{cite <id> | cue:"Bell 1992" | locator:12 | prefix:"see also" | form:narrative | tags:a,b; <id2> | ...}
```

- Several works are separated by `;`, options by `|`; cite.inator 0.5.1 also reads options separated by whitespace
  alone (`{cite bell-1992-ritual locator:12}`). The block keeps the separators a marker was written with, and writes
  pipes in a new marker. Values with `;|"{}\:` or edge spaces are quoted; `\` escapes.
- `cue:` is always written and always quoted. A marker with no cue, a newly chosen work, and a changed work get
  `DRAFT_WORKS[].note` (or the work's id, when `DRAFT_WORKS` doesn't describe it). A cue the marker already has is
  kept as written (0.6.0, #122): equal to the note, it is the generated cue; different, it is the writer's own,
  and draft.inator's editor suggests the note for the writer to Use or keep. No option in the marker records which
  is which. Readers see a cue only while its work is unresolved, flagged as such; once the work is resolved, the
  formatted citation replaces it (cite.inator 0.6).
- `note:` is what cite.inator called the cue before 0.6, and a marker with `note:` is malformed in 0.6. The block reads
  it as the cue and writes it back as `cue:`, in the same place; `draft-inator cues --write` (or `migrate --write`)
  moves a whole site at once. If a marker has both, its `cue:` wins and the old `note:` is dropped.
- `comment:` (cite.inator 0.6) is the writer's own note in the source; readers never see it. The block keeps it as
  written, in place, and never changes it. When the work changes, it is marked with the other options (below).
- Space and line breaks may come before and after the keyword (`{\n  cite\n  bell-1992-ritual\n}`); the block keeps
  a marker's lines.
- A work's id may be written bare (`bell-1992-ritual`) or explicitly local (`local:bell-1992-ritual`); both are the
  same work, looked up in `DRAFT_WORKS` by the bare id. An unchanged work is written back in the form it had. A newly
  chosen work is written bare, unless the bare id is a directive word (`endnote`, `list`, `nocite`, `evidence`,
  `credit`, `tags`), which is written `local:list`.
- Options the form doesn't show (`label:`, fallback words, anything newer) are kept as written, in place.
- **Changing the work an item cites** (0.5.0): in draft.inator's own form, the old work's page, words before it, topics,
  and other options stay but are marked, each tag and option on its own, and the form saves only once the writer has
  chosen Keep or Clear for each; going back to the old work clears the marks (and restores what was cleared). A
  placeholder's `unresolved:` is never carried to the work that replaces it (that is what finishing it means). In
  Sveltia's form, which can't ask, the fields stay visible for the writer to clear; only `unresolved:` is dropped.
- The marker's own option order is kept, and an option written quoted stays quoted.
- `{cite endnote}` (and `{cite endnote | …}`), `{cite list …}`, `{cite nocite …}`, `{cite tags …}`,
  `{cite evidence}`, and `{cite credit}` are not citations of a work, and the block leaves them alone. A work whose id only starts
  with one of those words (`list-2001`) is a citation. This follows citation.inator exactly and is tested against its
  `markerKind` (`test/conformance.test.js`).
- A quoted value is read whole, as citation.inator reads it (its shared compatibility fixtures, 5ca53a5): braces
  inside quotes are part of the value, so `{cite a | prefix:"see {ref eq:a}"}` opens in the form and goes back as
  written but for its cue. Its `{ref …}` is part of the citation, as maths in a citation is, and isn't numbered as a
  reference of its own. A marker with a quote left open (`{cite a cue:"unfinished}`) is malformed in citation.inator;
  the block doesn't open it, so it stays exactly as written and saving never rewrites it.
- A placeholder from an import, `{cite pending-… | cue:"Rivera, 2020" | comment:"Original: (Rivera, 2020) …"}`
  (cite.inator 0.6; 0.5.1 wrote `unresolved:"(Rivera, 2020)"`), is a citation of a staged work and opens in the
  form like any other; its options are kept as written.

Guarantee (tested): reading a marker and writing it back changes nothing but its `cue:` (and an old `note:`'s name),
and a second pass changes nothing.

### Figure (0.3)

One line of its own (a block, not inline):

```
{figure /uploads/mask.jpg | alt:"A carved wooden mask" | caption:"Mask, about 1910" | credit:"Ann Cox" |
 licence:"CC BY 4.0" | source:"https://example.org/mask" | align:right | width:half | wrap:yes}
```

(Shown on two lines here; in a page it is one line.)

| Option | Meaning |
|---|---|
| first part | The image's path, as Sveltia's `public_folder` writes it (`/uploads/…`). Quoted if it has spaces |
| `alt` | What the image shows, for people who can't see it. The form requires it |
| `caption` | Shown under the image |
| `credit`, `licence`, `source` | The image's provenance: who made it, on what terms (the license), and where it came from. `licence` keeps its British spelling for now: a host uses it (below, "Changes to this contract") |
| `align` | `left`, `right`, `center`, `wide`, or `full`. None: the site's default |
| `width` | `third`, `half`, `two-thirds`, or `full`. None: the site's default. 0.7.0 (additive): also a percentage of the text column, `1%` to `100%` (`width:17%`), as an import from Word or Google Docs writes a picture's size in the file. The Figure form doesn't offer it: it keeps it as written, among the other settings |
| `wrap` | `yes`: text wraps around the image. `no` or none: it doesn't |

- The same notation as citation markers: options separated by `|`, values quoted when they hold `;|"{}\:` or edge
  spaces, `\` escapes.
- A value may hold whole `{…}` markers (up to two deep) and `$…$` math (0.5.0). Inside them nothing is an escape,
  and their quotes and pipes don't end the value, so a caption can cite a work, refer to an equation, or hold math:
  `caption:"Size against $\frac{a}{b}$ {cite guest-2006 | cue:"Guest et al. 2006"}"`. A host renders a caption's
  citations, math, and `{ref …}`s as it does the article's, and counts its citations as cited.
- Any other brace in a value is text, and is written escaped, `\{` or `\}` (a lone brace written bare would unbalance
  the tag, and the figure would no longer be found). The block writes a lone brace typed in the form escaped, and
  shows it in the form unescaped. Escaped braces that would pair up if unescaped (`"the set \{a, b\}"`) are text,
  not a marker: the form keeps them as `\{` and `\}`, and they are written back so. A host renders `\{` and `\}`
  outside markers and math as `{` and `}`. Inside `$…$` math, braces are the math's own, as written; only when the
  form holds math with a lone brace that would hide the figure (`$a{b$`), or markers more than two deep, are those
  braces written escaped.
- Options the form doesn't show, and values the menus don't offer (`align:middle`), are kept as written, in place.
  Renderers should ignore options they don't know.
- The image's provenance is in the tag, so every change to it shows in a diff. A host that keeps provenance records
  builds them from the tags; a block can't write a second file.
- A `{figure …}` inside a paragraph or in code is not a block, and the block leaves it alone.

Guarantee (tested, and checked in Sveltia 0.262.4): reading a figure and writing it back changes nothing, and a
second pass changes nothing. That includes the spaces around `|`, quotes, and a web address written without quotes
(0.7.5; before, the block tidied them). Changing one option in the form rewrites that option alone.

- `label:fig:depth` (0.5.0) names the figure for cross-references. It's read only when it's a valid label
  (`kind:name`, lowercase letters, digits, and hyphens); anything else is kept as another option, as before.

#### Live figures: `js:` sources (0.6.0)

A figure's first part may name a renderer instead of an image: `js:` and a name (lowercase letters, digits, `-`, and
`_`, starting with a letter), written bare. Its settings are ordinary options in the same tag, after or among the
Figure's own:

```
{figure js:contamination | label:fig:contrast | alt:"Group difference across infiltration levels." |
 caption:"With and without screening." | align:center | width:full | wrap:no | chart:difference | b0:.60 | … | seed:1992}
```

- Everything above holds unchanged: `alt`, `caption`, `credit`, `licence`, `source`, `align`, `width`, `wrap`, and
  `label` mean what they mean for an image, js figures and images share one numbering, and `{ref fig:…}` reads the
  same for both. A renderer can't declare a setting by one of those nine names.
- A setting is `name:value`, the name letters, digits, `-`, and `_` (case kept: `N:202`). Values follow the notation
  above. Every option is kept in its place with its exact text; a number keeps its spelling (`.60` stays `.60`,
  `1e-3` and `-0` too), and an option changes only when an author changes it.
- The text never carries code: only a renderer the host registered draws (docs/editor.md, "Live figures"). Where the
  renderer isn't registered (another site, a server, a build without it), a host shows the figure's saved static SVG
  if it has one, else its alt text and caption, and keeps the tag as written.
- For a registered renderer, a setting it doesn't know, one written twice, or a value its type doesn't allow is an
  error, shown, never dropped or corrected; a setting not written uses the renderer's default (or is an error if the
  renderer marks it required). A new figure is written with every setting, so a later default can't change it.
- Static output: a drawing is an SVG stamped with what made it: `data-draft-figure` (the renderer),
  `data-draft-label`, `data-draft-fingerprint`, `role="img"`, `aria-label` (the alt text), a `<title>`, and a
  `<metadata>` holding JSON `{ "draft-figure": 1, renderer, label, fingerprint, tag, params }`, `tag` being the whole
  `{figure …}` line. Where a host keeps these files is the host's choice; the label names each one.
- Reading, writing, checking, and drawing are one pure module hosts import: `src/editor/js-figures.js`
  (`parseFigure`, `serializeFigure`, `setOption`, `readParams`, `renderStatic`, `stampSVG`, `readStamp`).

### Equations and cross-references (0.5.0)

The article's own Markdown, not a block, so Sveltia leaves it as text and nothing round-trips through a form:

```
Inline $p \ge 0.10$ and displayed math, with an optional label:

$$ n \ge \frac{\ln(1-C)}{\ln(1-p)} $$ {#eq:sample-size}

As {ref eq:sample-size} shows … and {ref fig:depth}.
```

- Math is LaTeX between `$…$` (inline) or `$$…$$` (displayed). A `$` opens math only before a non-space and closes
  only after a non-space and not before a digit (Pandoc's rule), so "$5 and $10" stays prose; `\$` is a dollar sign.
  Code is never math.
- A label follows a displayed equation as `{#kind:name}` (Pandoc's form); figures take `label:`. Only labeled
  equations and figures are numbered, by kind, in the order they appear.
- `{ref kind:name}` reads as the label's number, worded by the site ("Eq. 3", "Figure 2" by default). **Files hold
  labels, never numbers.** A host renders the same way with `src/editor/crossref.js`, and `draft-inator check` fails
  on math that doesn't parse, a reference to a missing label, or a label used twice.

### Front matter (0.5)

With the Details panel, the editor writes a page's YAML front matter. Only the keys a writer changes are written,
each in the style it had (plain or quoted, flow `[a, b]` or block `- a` list, `|` text), with its comment and line
endings. Keys the panel doesn't edit, comments, blank lines, and order stay byte for byte. A cleared field the page
didn't have is left out; new keys go at the end. A value that would read as something else (`"true"`, `"1992"`,
`"a: b"`) is quoted.

Guarantee (tested, `test/yaml.test.js` and `test/details.test.js`): writing a page's own values back changes nothing,
and one change touches only that key's lines.

### Document settings: the `document:` key (0.6.0)

A page may say how it's numbered and worded in its front matter. Only what differs from the site is written:

```yaml
document:
  numbering:
    equations: all              # labeled (default) | all
    equation_style: by_section  # plain (default) | by_section
    section_level: 2            # 1–6: which ATX heading starts a section (default 2, ##)
  words:
    fig: Fig.                   # default Figure
    tab: Table                  # default Table
    eq: Equation                # default Eq.; empty for a bare (3)
    separator: ":"              # after a caption's number; default "."
  bundle: apa-7                 # none (default) | apa-7 | chicago-author-date: a starting point, below
  placement:
    figures: end                # inline (default) | section | end | end_placeholder | end_thumbnail
    tables: end                 # inline (default) | section | end | end_placeholder
    footnotes: section          # end (default) | section | inline | page_foot
    end_order: [references, footnotes, tables, figures, appendices]   # default [appendices, references, footnotes, tables, figures]
  print:
    new_page_before: [references, tables]   # any of the five; default none
  citations:
    style: apa                  # site (default) | apa | chicago-author-date | harvard | mla | vancouver | default
    heading: References         # what the list of works is called; empty (default): citation.inator's own
  layout:
    clear_at: 2                 # 0–6: a # heading of this level or above starts below a floated figure or box
                                # (default 2, # and ##); 0 for never (only {break wrap} stops the wrapping)
  word_count:                   # what the editor's word count includes (Tools → Count…; the status line)
    body: true                  # paragraphs and lists (default true)
    headings: true              # default true
    abstract: true              # a section headed exactly "Abstract" (default true)
    quotes: true                # block quotes (default true)
    captions: false             # figure captions, table titles and captions (default false)
    tables: false               # table cells (default false)
    footnotes: false            # default false
    references: false           # the works cited list, and a section headed References, Bibliography, … (default false)
    citations: false            # citations count as their cue words (default false)
    limit: 0                    # words: a whole number; 0 for none (default). limits.words is another way to write it
    limits:                     # limits in other units, each counted by the rules above; 0 for none (default)
      characters: 0             # characters with spaces
      characters_no_spaces: 0
      paragraphs: 0
      pages: 0                  # an estimate: counted words ÷ words_per_page
    words_per_page: 500         # for the page estimate (default 500; 1 or more)
  page:                         # print and Pages layout (0.6.0); every default is how printing was before
    size: auto                  # auto (Letter in the US and Canada, A4 elsewhere) | a4 | letter | legal | a5 | custom
    width: ""                   # with size: custom, both sides: a CSS length from 50mm to 10 meters, 1000cm (11in); else not read
    height: ""
    orientation: portrait       # portrait (a custom paper as written) | landscape (the longer side across)
    margin:                     # each a CSS length (20mm, 2cm, 0.75in, 54pt, 1pc, 72px, 0); empty for the paper's own
      top: ""
      right: ""
      bottom: ""
      left: ""
    header:                     # templates: one line, up to 200 characters, with tokens (below)
      left: ""
      center: ""
      right: "{title}"
    footer:
      left: ""
      center: "{page}"
      right: ""
    first_page: no_header       # same | no_header (the footer stays) | blank
    section_first_page: same    # each later section's first page: same | no_header (a break's first_page: wins)
    numbering:
      start: 1                  # the first numbered page's number (1 or more)
      from_section: 1           # pages before this section have no number
      restart_at_sections: false  # each section's first page gets `start` again
```

Tokens in a header or footer: `{page}`, `{pages}` (the last page's number, without restarts), `{section}` (the section's
first heading at `numbering.section_level`, else its first heading), `{heading}` (0.7.5: the first
heading that starts on the page, or else the last one before it; headings at `numbering.section_level` and above),
`{section-page}`, `{section-pages}`, `{title}`,
`{date}`, `{author}` (the last three from the page's front matter, the title falling back to its first heading). A
token not in this list stays as written. `pageNumbers(…)`, `slotTexts(…)`, and `pageBoxCSS(…)` in
`src/editor/pages.js` (pure) are one implementation; see "Headers and footers in the text", below, for a section's own.

- **Layers**, later winning key by key (Randal, 24 Dec 2026): built-in (today's behavior), the site
  (`DRAFT_DOCUMENT`), the collection (`DRAFT_DOCUMENT.collections.<name>`), and the article. The article's settings
  are its `document:` key, or, for a host that gives the editor only the body, what the host keeps for it (the
  `document` option); given both, the front matter wins. `resolveDocument({ site, collection, host, article })` in
  `src/editor/document.js` gives the one plain object a page ends up with.
- **Unknown keys and values are kept, never removed or rewritten.** A key no setting has, or a value a setting doesn't
  take (`equations: sometimes`), is ignored when resolving (the layer below applies) and stays in the file byte for
  byte. The editor writes the key with the same minimal-edit writer as the Details panel: only the settings a writer
  changed, each in its own style; "use the inherited setting" removes the key, and an emptied group or `document:` is
  removed. A `document:` written on one line (`document: {…}`) is read as nothing and never written over.
- **Numbering rules a host must follow** to match the preview (one implementation: `numberDocument(body, settings)`
  in `src/editor/numbering.js`, which the preview itself uses; it is pure, runs in Node or a Worker, and finds code,
  equations, figures, tables, and sections itself; for readers who see different passages, cut the text for each
  group first, then number it):
  - Code (fenced blocks and `code spans`) is text: headings, equations, figures, and tables inside it don't count.
    Code is found by CommonMark's rules (`src/editor/code.js`): a fence is three or more backticks or tildes, indented
    up to three spaces (a backtick fence's info string has no backtick); it closes at a line of the same character, at
    least as long, with nothing after it but spaces and tabs; one never closed runs to the end of the text; one in a
    block quote or a list item ends where that does. A code span closes at the next run of exactly as many backticks
    in its paragraph. Indented code (four spaces) is not looked for.
    Neither does math inside a figure's or a citation's tag, or on a table's `{table …}` line.
  - Figures, tables, and equations each have their own counter, in the order their tags appear. Figures and tables are
    never numbered together.
  - `equations: labeled` numbers only labeled displayed equations; `all` numbers every displayed equation, and an
    unlabeled one's number can't be referred to. Inline math is never numbered.
  - `equation_style: by_section` numbers equations "2.1", "2.2", …: the section is the count of ATX headings of exactly
    `section_level` (`##` by default) before the equation, outside code; the number restarts at each. Equations before
    the first such heading are in section 0 ("0.1"). Off by default (Randal: never automatic). Figures and tables stay
    plain.
  - A reference reads as the word and the number: `"{words.fig} 2"`, `"{words.tab} 1"`, `"{words.eq} 2.1"`, or `"(2.1)"`
    when `words.eq` is empty; a caption's number is followed by `words.separator`. A host's own `refNames` win over the
    words, as before.
- **Bundles** (`bundle:`, at any layer) set a group of settings at once; each is a starting point, never a claim that
  a page follows a style guide. A bundle expands at its layer before that layer's own keys, so anything written beside
  it wins; a bundle named at a stronger layer (or `none`) replaces a weaker one, and what the weaker one set (and
  nothing since changed) goes back to the value before it. What each sets is `BUNDLES` in `src/editor/document.js`
  (and docs/document-settings.md); a host that lays a page out itself takes the resolved settings, never the bundle's
  name.
- **Placement rules a host must follow** to match the preview (one implementation: `numberDocument(body,
  settings).placement`, pure; and `placeFootnotesHTML` in `src/editor/placement.js` for a renderer's footnote list):
  - Numbers never change with placement: they follow where each thing is written.
  - A section is cut at each ATX heading of exactly `numbering.section_level`, outside code, and at the appendices.
    `section` places a figure or table just before the end of the section it's written in; footnotes at the end of
    the section that first refers to each; `inline` footnotes after the block (paragraph, list item, table cell,
    caption, or heading) that first refers to each. Moved notes keep their numbers (`<li value="3">`). `page_foot`
    means the foot of the page each is referred on: a typesetter that can do it (docs.inator's PDF) does; a browser
    can't, on screen or in print, so it draws them as `section` does, marked as below.
  - **Appendices** are the text from the first ATX heading of `section_level` or higher, outside code, whose words begin
    "Appendix" or "Appendices" (any case), to the end. They stay where they are when `end_order` puts them first.
  - `end_order` is read as written, then any part it leaves out: appendices first, the others after in the default
    order. Each part is drawn only when it has something; References written at `{cite endnote}` stay there.
  - At the end, figures are drawn without `align`, `width`, or `wrap`, inside `<section class="di-end-figures"
    aria-label="Figures">`; tables inside `<section class="di-end-tables" aria-label="Tables">`; things at a section's
    end inside `<div class="di-section-end">`. Where a moved thing was: `end_placeholder` draws
    `<p class="di-placeholder"><a href="#fig:x">[Figure 2 about here]</a></p>` (no link for an unlabeled one);
    `end_thumbnail` draws `<p class="di-thumb-wrap"><a class="di-thumb" href="#fig:x" aria-label="Figure 2, at the end"><img src="…" alt=""></a></p>`
    for a labeled figure with an image, else the placeholder. Footnotes at a section's end are
    `<div class="footnote di-notes-section"><ol>…`; inline, `<aside class="footnote di-notes-inline" aria-label="Notes"><ol>…`.
    With `page_foot`, `<div class="footnote di-notes-section di-notes-page-foot"><p class="di-notes-said">At the foot
    of each page in a typeset PDF; in a browser, here.</p><ol>…`; the `.di-notes-said` line is for the screen, and print
    hides it.
  - A new page from `print.new_page_before`: `<div class="di-break di-break-page di-break-settings page-break"
    role="separator" aria-label="New page (from the document settings)">…</div>` before the part, the same print rule
    as `{break page}` (below).
- **Citations**: `citations.style` (other than `site`) is passed to citation.inator's compiler as `citationStyle`, and a
  non-empty `citations.heading` as `endnotesHeading` (`citationOptions(settings, site)`); draft.inator formats nothing
  itself. The in-text form and the list's order come with the style.
- **The word count** (`word_count:`) changes nothing a reader sees; it says what the editor counts. A host that shows
  a count of its own and wants it to match counts with `wordCount(body, settings)` in `src/editor/wordcount.js` (pure,
  like `numberDocument`); its rules are in docs/editor.md, "Count". The limits (`limit`, and `limits:` in other
  units) are read by `limitStatus(wordCount(…), settings, from)` in `src/editor/limits.js` (pure): each limit is
  taken from the strongest layer that sets it, so a site or collection can set them for every page and an article
  can change one; `0` takes one away. `limits.words` is read as `limit` (in one layer, `limit` wins), never written.
  Pages are an estimate, never a measurement: counted words ÷ `words_per_page`.
- Every default is today's behavior, so a page and a site with no settings look exactly as they did.

### Breaks (0.5.0)

The article's own Markdown, not a Sveltia block (nothing round-trips through a form). One line of its own, the
keyword `break` and a kind, then options after a `|` as in `{cite …}` and `{figure …}`:

```
…the last paragraph before References.

{break page}

## References

{break section | start:continuous | columns:2}

Two columns from here, on the same page, until the next section break.

{break column}

The second column starts here.

{break section}

One column again, on a new page.
```

| Line | Means in print and PDF |
|---|---|
| `{break page}` | a new page starts here |
| `{break column}` | the next column starts here; only inside a section with columns (elsewhere it does nothing) |
| `{break section}` | a new section starts here, on a new page, in one column |
| `{break section \| start:…}` | where the section starts: `new-page` (the default), `continuous` (same page), `odd` (the next right-hand page), or `even` (the next left-hand page) |
| `{break section \| columns:N}` | the section has N columns (1 to 6; 1 is the default), up to the next section break or the end |
| `{break section \| columns:2 \| gap:…}` (0.7.5) | the space between those columns: a CSS length with its unit (`1cm`, `8mm`, `0.5in`, `18pt`), up to 100 mm, or `0`; not given, the host's own (2rem on screen, 7 mm on paper here) |
| `{break section \| columns:2 \| divider:…}` (0.7.5) | `yes`: a thin line between those columns; `no` (the default): none |
| `{break section \| columns:2 \| divider:yes \| divider_width:…}` (0.7.5) | the line's thickness: a length with its unit, over 0 and up to 12 points (`1pt`, `2px`, `0.5mm`); not given, a thin line |
| `{break section \| columns:2 \| divider:yes \| divider_style:…}` (0.7.5) | `solid` (the default), `dashed`, `dotted`, or `double` |
| `{break section \| columns:2 \| divider:yes \| divider_color:…}` (0.7.5) | the line's color: a box's named border color (`parchment`, `sky`, `mint`, `rose`, `lilac`, `stone`, `ink`, `muted`, `accent`) or a CSS color (`#7a2e1f`); not given, gray |
| `{break section \| columns:2 \| balance:…}` (0.7.5) | `yes` (the default): the columns end level; `no`: on a page, each column is filled before the next one starts. On a screen with no pages, columns are always level |
| `{break section \| orientation:…}` (0.7.5) | which way this section's pages lie: `portrait` or `landscape`; not given, the document's own `page.orientation` (not the section before's). Does nothing with `start:continuous`: such a section keeps to the pages of the one before it |
| `{break section \| first_page:…}` (0.6.0) | what the section's first page carries in its margins: `same`, `no_header` (the footer stays), or `blank`; later sections keep it until one says otherwise; not given, the document's `page.section_first_page` |
| `{break wrap}` (0.6.0) | stop wrapping: what follows starts below any floated figure or box, on screen and in print (`clear: both`); Word's "text wrapping break" |

- Alone on its line (up to three spaces before it, spaces after). Inside a paragraph (`Type {break page} here`), in a
  blockquote, or in code, it's text. The kind is lowercase letters, digits, and hyphens, right after `break`.
- Options are `name:value`, separated by `|`, in any order; a value may be quoted (`start:"odd"`). `start:` and
  `columns:` are read only on a section, and only with the values above. Anything else (another option, a value
  outside those, `start:` on a page break) is kept as written and ignored. `first_page:` (0.6.0) likewise, with
  its three values, and `gap:`, `divider:`, `divider_width:`, `divider_style:`, `divider_color:`, and `balance:` with theirs (they do nothing without `columns:` of 2 or more, nor the line's three without `divider:yes`); its name may hold an underscore (option names are letters, digits, hyphens, and underscores). Kinds other than page, column, and section
  are kept as written too, for later (docs.inator may want more). One kind is not a page-level break (0.6.1):
  `{break line …}`, a line break, below.
- Nothing rewrites a line except the editor's Break dialog when a writer changes it. It writes only what changed:
  options stay where they were, as written; a value changed back to the default is taken out; a new one goes at the
  end; `start:`, `columns:`, `gap:`, `divider:`, `orientation:`, and `first_page:` go when the kind is no longer a section,
  `orientation:` also when the section becomes continuous, and `gap:` and `divider:` (with the line's look) and `balance:`
  also when a writer takes the columns away, and the look when they take the line away.
- A host renders each as its own block, between paragraphs, a labeled marker:
  ```html
  <div class="di-break di-break-page" role="separator" aria-label="Page break"><span>Page break</span></div>
  <div class="di-break di-break-column" role="separator" aria-label="Column break"><span>Column break</span></div>
  <div class="di-break di-break-section di-break-start-odd" role="separator"
    aria-label="Section break, odd page, 2 columns"><span>Section break · odd page · 2 columns</span></div>
  ```
  The classes are `di-break`, `di-break-<kind>`, and, for a section, `di-break-start-<start>` (always present,
  `new-page` when not given). A section with `first_page:` (0.6.0) also carries `data-di-first-page="no_header"`
  (after `aria-label`), and its words say so ("Section break · new page · no header on its first page"). A kind it doesn't know gets `di-break di-break-<kind>` and the words "Break: <kind>".
  A section with an `orientation:` that is read also carries `data-di-orientation="landscape"` (last), and its words say so.
  `{break wrap}` is the exception: it is never seen or heard, only its effect is, so it renders as an empty block,
  `<div class="di-break-wrap" aria-hidden="true"></div>`, with no `di-break` class, words, or role.
- A section with `columns:N` (N of 2 or more) wraps what follows, up to the next section break or the end of the
  article, in `<div class="di-columns di-columns-N">…</div>`, after its marker. Each section break closes the wrapper
  before it, so wrappers never nest. A class, not a `style` attribute, so a strict Content Security Policy is no
  obstacle. (Why a wrapper rather than a class on each following block: CSS columns flow one box's contents, so the
  blocks have to share a parent; and a host that ignores the class still shows everything, in one column.)
  With `divider:yes` the wrapper also has the class `di-columns-divider`, and with a `gap:` the attribute
  `data-di-column-gap` (`<div class="di-columns di-columns-2 di-columns-divider" data-di-column-gap="1cm">`); with neither,
  it is exactly as above. The line's look is in `data-di-divider-width`, `data-di-divider-style`, and
  `data-di-divider-color`, and `balance:no` adds the class `di-columns-fill`. A host checks the value and writes a rule for it, or sets it through the CSSOM. draft.inator
  holds each gap to at most half the width divided by the number of columns, so the words keep their room:
  `column-gap: min(1cm, 25%)` for two.
- The print rules (and, on screen, the columns) a host adds:
  ```css
  .di-columns { column-gap: 2rem; }
  .di-columns-2 { column-count: 2; } /* … through .di-columns-6 */
  .di-columns-divider { column-rule: 1px solid #999; }
  @media print {
    .di-break { height: 0; margin: 0; padding: 0; border: 0; overflow: hidden; visibility: hidden; }
    .di-break-page, .di-break-start-new-page { break-after: page; page-break-after: always; }
    .di-break-start-odd { break-after: right; page-break-after: right; }
    .di-break-start-even { break-after: left; page-break-after: left; }
    .di-break-column { break-after: column; }
  }
  .di-break-wrap, .di-clear { clear: both; }   /* on screen and in print */
  ```
  (Not `display: none`: a box that isn't drawn can't break a page.) `right` and `left` are for left-to-right pages;
  Chromium (Chrome, Edge, and Playwright's PDFs) treats them as a plain page break and adds no blank page, so in those
  `odd` and `even` start a new page, not necessarily the right one. On screen, a site may show the markers (the editor
  draws a labeled rule: dashed for a page, dotted for a column, double for a section) or hide them.
- **Stopping text wrapping** (0.6.0). Text wraps beside a floated figure (`align:left` or `right` with
  `wrap:yes`) or box (`float:left` or `right`) until one of these:
  - a `{break wrap}` line, anywhere at the top level;
  - a heading written with `#`s, at the top level, of the document's `layout.clear_at` level or above (2 by default:
    `#` and `##`; 0 for never). Headings inside a box don't count (they would end the box's own float). Setext
    headings (underlined with `===` or `---`) aren't counted;
  - the notes, and the end of the article (as before).

  Before such a heading, and only when a float has come before it since the last stop, a host writes an empty
  `<div class="di-clear" aria-hidden="true"></div>`, between blocks; nothing is added to a page without floats. The
  editor's `renderArticle` does this, so the preview, print, and the HTML export agree; `headingClears(text, level)`
  in `breaks.js` gives the headings, and `CLEAR_HTML` the element.
- A host that doesn't know a kind keeps the line in the file, may leave it out of screen output, and breaks nothing
  in print (a kind it doesn't know might not be a page-level break). A host that knows the kinds but not the options
  draws a `{break section …}` as a page break.
- `src/editor/breaks.js` has the pattern (`BREAK`), a finder that skips code (`findBreaks`), the HTML (`breakHTML`,
  `columnsOpen`, `COLUMNS_CLOSE`), and the writer the dialog uses (`writeBreak`).

Guarantee (tested, `test/breaks.test.js`): a page with breaks of every kind, options it doesn't know, and a kind it
doesn't know comes back byte for byte through the Cite and Figure blocks; a second pass changes nothing.

### Spaces and line breaks (0.6.1)

Markdown's space rules hide some characters and throw others away. These keep them, and the editor shows each as a
small chip in Tidy view; nothing rewrites them unless a writer changes one (in the editor's Space, Line break, or Hyphen
dialog). They are two things, a **space** (across the line) and a **line break** (down the page), plus two hyphens.
All are the article's own Markdown, not Sveltia blocks, and all are written back exactly as they came in.

| Write | For | A host renders |
|---|---|---|
| U+00A0, the character | one non-breaking space ("p. 94", "10 km" kept together) | nothing to do: the character itself |
| U+2009, U+202F, the characters | a thin space, and a thin one that keeps the words together | the characters themselves |
| `{space}`, `{space 3}`, `{space 2em}` | a space Markdown won't collapse: one space, three spaces, or 2em wide; a line may wrap after it | its characters, in `<span class="di-space" data-di-space="2em">…</span>` or bare |
| `{space 3 nobreak}`, `{space 2em nobreak}` | the same, and the words either side stay on one line | the same, with `data-di-space="3 nobreak"` |
| `\` at the end of a line, or two or more spaces there | a single line break inside a paragraph (CommonMark's own) | what its Markdown renderer already does: `<br>` |
| `{break line}` | the same single line break, spelled out | `<br class="di-break-line">` where it stands |
| `{break line 1.5}`, `{break line 2}` | a line break and line spacing: the next line starts 1.5 or 2 lines down (2 is double: a blank line) | `<br class="di-break-line" data-di-break="2"><span class="di-break-gap di-gap-l4" aria-hidden="true"></span>` |
| `{break line 12pt}`, `{break line 1em}` | a line break and that much blank space after it | `<br …><span class="di-break-gap di-gap-p12" aria-hidden="true"></span>` |
| U+00AD, the character | a soft hyphen: a place a long word may break | the character itself |
| U+2011, the character | a non-breaking hyphen | the character itself |

- **The characters** pass through untouched: in the text, in Markdown, and in the HTML. A host need do nothing.
- **`{space …}`** goes anywhere in a line, outside code. Its words, in either order: the width, none (one space), a
  whole number of spaces, 1 to 24 (`{space 3}`), or a length in `em`, in quarters, ¼ to 12 (`{space 1.5em}`); and
  `nobreak`, to keep the words either side together. No other unit and no other word. Options after `|` are kept as
  written (`{space 2em | comment:"form gap"}`). A width or word it doesn't know (`{space 2cm}`, `{space 30}`,
  `{space 2 wide}`) is kept as written, reported, and drawn as one space.
  Its characters: for a number, N no-break spaces (U+00A0) and then a zero-width space (U+200B), so a line may wrap
  after them but they never collapse; with `nobreak`, no zero-width space. For em, an em space (U+2003) for each
  whole em, then an en space (U+2002) for a half and a four-per-em space (U+2005) for a quarter; with `nobreak`, held
  together by word joiners (U+2060). So it needs no CSS and no `style` attribute, and survives any Markdown renderer:
  `spacesToText(markdown)` in `src/editor/spaces.js` replaces every `{space …}` outside code with its characters
  before the host's renderer runs. `stripSpaces` makes each one space.
- **The editor writes** one space kept together as the literal U+00A0, thin spaces as their characters, and anything
  else as `{space …}`; a `{space …}` with options stays a tag (`{space nobreak | …}`), so no option is dropped.
- **`{break line …}`** goes anywhere in a line, outside code; options after `|` are kept. Its one word is the space
  after it: none (single), line spacing as a number of lines in quarters, 1 to 6 (`{break line 1.5}`,
  `{break line 2}`), or blank space after it in whole points, 1 to 72 (`{break line 12pt}`), or in `em`, in quarters,
  ¼ to 6 (`{break line 1em}`). An amount it doesn't know is kept as written, reported, and drawn as a single line
  break. On a line of its own between blank lines it adds the same space between the paragraphs
  (`<div class="di-break-gap di-gap-l8" data-di-break="3" aria-hidden="true"></div>`; nothing for a single one).
  A host draws the space with a gap class, never a `style` attribute: `di-gap-l<N>` for N quarter lines added (`l1`
  to `l20`; line spacing 2 adds four), `di-gap-p<N>` for N points (`p1` to `p72`), and `di-gap-e<N>` for N quarter em
  (`e1` to `e24`). The rules are `LINE_BREAK_CSS` in `spaces.js` (a line is `--di-line-pitch`, default `1.6em`; set it
  to the body's line height); `lineBreakHTML(b)` makes the elements, and `findBreakLines(text)` finds the tags.
  `spacesToText` writes a single one as Markdown's backslash (then the line's own new line, or a new one if it was
  mid-line), so any CommonMark renderer draws a `<br>`, and one with space after it as its HTML (which needs
  `LINE_BREAK_CSS`); `stripSpaces` joins the lines.
- **A line break written as a backslash or two or more spaces** at the end of a line is read and kept exactly as typed;
  the editor only shows it as a chip so it can be seen. Given space after it in the editor, it becomes
  `{break line …}` in its place. A backslash or spaces at the end of a paragraph, a heading, or a line before a new
  block are not line breaks (CommonMark's rules), and get no chip.
- `{break space …}`, in an earlier draft of 0.6.1 that was never released, is no longer a tag of its own: blank space
  is a line break's space after it. `{break space}` is a kind of break no one knows, as any other.
- The editor's `renderArticle` does all of this, so its preview, Pages layout, print, and HTML export agree; print,
  Pages, and the export carry `LINE_BREAK_CSS`.
- One regular expression each, for a host that does its own: `SPACE` and `BREAK_LINE` in `spaces.js`:
  ```js
  /\{space((?:[ \t]+[^\s|{}]+)*)[ \t]*(\|[^{}\n]*)?\}/                                   // {space …}, anywhere
  /\{break[ \t]+line(?:[ \t]+([^\s|{}]+))?[ \t]*(\|[^{}\n]*)?\}/                         // {break line …}, anywhere
  ```
  (skip code spans and fenced code: `codeFinder` in `src/editor/code.js`, or `findSpaces` and `findBreakLines`, which
  do).

Guarantee (tested, `test/spaces.test.js`): pages with every one of these, options they don't know, and amounts they
don't know come back byte for byte through the Cite and Figure blocks; a second pass changes nothing.

### Headers and footers in the text (0.6.0)

A section's own header or footer slot, as a block in the article's Markdown (not a Sveltia block), written as the tag
language writes blocks: the tag word first (`header` or `footer`), the place as its head word (`left`, `center`, or
`right`), and an end line (`{header end}`, `{footer end}`), each on a line of its own,
with the slot's text as ordinary lines between (joined by spaces; tokens as in the `page` settings above;
`**strong**` and `*emphasis*` are drawn):

```
{header right}
Part two: {section}
{header end}

{footer center}
{section-page} of {section-pages}
{footer end}
```

- A block sets its slot for the section it is in (the text up to the next `{break section …}` line, or the end), from
  anywhere in that section. A block before the first section break is the first section's. The document's `page`
  settings are the defaults.
- A section with no block for a slot inherits that slot from the section before (which may have inherited it), back to
  the settings. An empty block clears the slot from that section on.
- Two blocks for one slot in one section: the first wins; the second is ignored and reported.
- A section that starts part way down a page (`start:continuous`) takes over from the next page that begins in it; its
  `{section-pages}` counts every page holding any of it.
- Never drawn in the text: renderers that know the block leave
  `<template class="di-slot" data-di-slot="header.right">Part two: {section}</template>` (or nothing), and a page's
  word count leaves its lines out. A host that doesn't know the block shows its lines as text, so a host should know
  it before writers use it. Inside code it is text. Nothing writes these blocks back: the editor reads them only, and
  the text between is the writer's.
- **A masthead** (0.6.0): a block whose first line starts with an image lays out as an icon with a title and a
  line or two under it: the image on the left, vertically centered and as tall as the text beside it; the next line in
  large type, the rest small.

  ```
  {header left}
  ![Example Press](../demo/editor/example-press-mark.svg)
  **Example Press**
  Notes from the river towns
  {header end}
  ```

  The image is an ordinary `<img>`, so the page's `img-src` policy applies (an SVG prints as vector); its address is
  resolved as a figure's is (the host's `imageURL`), and with none, only site paths and http(s) addresses are used.
  The template then holds the laid-out HTML instead of the text:
  `<template class="di-slot" data-di-slot="header.left"><span class="di-brand di-brand-lines-2"><img class="di-brand-icon" src="…" alt="Example Press"><span class="di-brand-text"><span class="di-brand-title"><strong>Example Press</strong></span> <span class="di-brand-sub">Notes from the river towns</span></span></span></template>`.
  A block without an image or formatting leaves its text exactly as before. CSS print (`printHTML`) shows such a
  block as its plain text; the editor prints the drawn pages for any page with blocks, where it is laid out.
- One implementation: `findSlotBlocks(text)`, `slotMarkup(lines)`, and `htmlSections(html)` in `src/editor/pages.js`
  (pure).
- **Where they appear** (confirmed, 0.7.0): Pages layout, File → Print, and `printHTML` / `printDocument`
  carry the six slots and the section blocks. File → Export ▸ HTML (`standaloneHTML`) is the Web layout's article and
  carries no running headers or footers, by design: a web page has no pages to run them on. A host that wants them in
  a file exports Print's document (`editor.printHTML()`), not Web HTML. `{author}` there reads the front matter, else
  the host's `context.author` (below, "Byline context").

### Boxes (0.6.0)

A border around some text, as a highlight: a sidebar, a callout, a note, a warning, a game module's read-aloud text.
The article's own Markdown, a block in the shared tag language ([proposal](https://github.com/evilgeniusofevil/draft.inator/pull/132)):
an opening line, Markdown, and `{box end}`, each a line of its own.

```
{box | title:"Read aloud" | border:2 | style:solid | fill:parchment | width:fit | float:right}
Black water fills the chapel to the knees of the saints. As you watch, it *shivers*.[^1]
{box end}

{box read-aloud | label:box:toll}
The bell tolls once, and the water stills.
{box end}
```

- **Block lines.** Each line alone on its line (up to three spaces before it, spaces or tabs after), at the top level
  (not in a list item, a quote, or a table), outside code. In code, a code span, or a line of other text it's text;
  the editor notes a box line found inside a line, a list, or a quote. One line each: the opening line doesn't span
  lines.
- **At the top level, as Markdown reads it** (0.6.0, a fix). An opening line that Markdown reads as part of a
  quote or a list item is text, with a note: one indented under a list item, or one straight after a quote's or an
  item's text with no blank line between (a lazy continuation line: `> The quote begins` then `{box note}` is one
  paragraph of the quote). Its `{box end}` is text too. Before, such a box was drawn, splitting the quote or list,
  and the sentence, around it. An end line straight after a quote or list closes its box as before, so a box may
  hold a whole quote or list (`{box}`, `> A quote.`, `{box end}`), which is what Insert → Box writes when the cursor
  is in one.
- **Head:** optional, the name of a preset (lowercase letters, digits, and hyphens; a host's may be namespaced,
  `kr:aside`). Built in: `sidebar`, `note`, `warning`, and `read-aloud`; a site adds or changes them in
  `window.DRAFT_BOXES`. A name with no preset is kept and noted, and the box is drawn by its own options. `end` (and
  `otherwise` and `case:`, which boxes don't use) are structural words, never a preset.
- **Options**, after `|`, each optional, each over the preset's:

  | Option | Values |
  |---|---|
  | `title` | Text (may hold citations and math): a heading on the box's top line, and its accessible name |
  | `label` | `box:name`, so `{ref box:name}` can point at it |
  | `border` | `thin`, `medium`, `thick`, or pixels, `0` to `16` (`2` or `2px`) |
  | `style` | `solid`, `dashed`, `dotted`, `double`, or `none` |
  | `color` | The border's color: `parchment`, `sky`, `mint`, `rose`, `lilac`, `stone`, `ink`, `muted`, `accent`, or a CSS color |
  | `fill` | `none`, `parchment`, `sky`, `mint`, `rose`, `lilac`, `stone`, or a CSS color |
  | `radius` | `none`, `small`, `medium`, `large`, or pixels, `0` to `64` |
  | `padding` | `none`, `small`, `medium`, `large`, or a length in `em` or `rem` (to 6) or `px` (to 96) |
  | `width` | `fit` (shrinks to the text), `full` (the column), a percentage (10 to 100), or a length in `em` (5 to 80) or `ch` (10 to 160) |
  | `align` | `left`, `center`, or `right`, for a box that doesn't float |
  | `float` | `none`, `left`, or `right`: text wraps around the box |

- **A CSS color** is one of `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb()`/`rgba()` and `hsl()`/`hsla()` of plain
  numbers, CSS's named colors, and (0.7.5, additive) `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()`, and
  `color(display-p3 …)` of plain numbers: nothing else (no `var()`, `url()`, other functions, `;`, or comments). A value
  that isn't valid (a fill that isn't a color, `width:300%`) is kept as written, reported, and never reaches the
  page. Options a box doesn't know, `comment:`, and positional flags are kept as written. If an option is given twice,
  the first is used.
- **Nothing rewrites a line** except the editor's Box dialog when a writer changes a box. It writes only what changed:
  a changed option keeps its place, its key's spelling (`color`), and the separators around it; a removed one goes; a
  new one goes at the end. New values are written bare when they are a plain word, number, length, or hex color,
  otherwise quoted, with `"` and `\` escaped, whole tags and math kept as they are, and any other brace escaped.
- **Not numbered.** `{ref box:name}` reads as the box's title in quotes (“Read aloud”), or "the box" when it has none.
  A label used twice keeps its first box, and the second is reported. Citations, footnotes, equations, figures, and
  tables inside a box are numbered in their places, as if the box weren't there.
- **No nesting.** A box opened inside an open box is a problem: its lines stay text. A box never closed, a
  `{box end}` with none open, and an option that doesn't parse (a quote not closed) are problems too, located by line
  and column; an unclosed box is shown as written.
- **A host renders** each box around its Markdown, the opening line as
  ```html
  <aside class="di-box di-box-preset-read-aloud di-box-border-medium di-box-style-double di-box-color-parchment
    di-box-fill-parchment di-box-radius-small di-box-titled" id="box:toll" aria-labelledby="box:toll-title">
  <p class="di-box-title" id="box:toll-title">Read aloud</p>
  ```
  and `{box end}` as `</aside>`. Each word value is a class, `di-box-<option>-<value>` (`di-box-preset-<name>` only
  for a preset it has; `di-box-align-<value>` only when the box doesn't float; `di-box-float-none` never). A custom
  value is the class `di-box-<option>-custom` and an attribute `data-di-box-<option>="2px"` (border and radius in
  pixels, colors lower-cased), never a `style` attribute, which a strict Content Security Policy refuses; the page
  turns the attributes into `--di-box-<option>` properties through the CSSOM (`applyBoxStyles` in `box.js`), after
  checking them again. The `id` is the label; with no label the editor's title id is `di-box-<n>-title`. A box with no
  title is named by `aria-label`: its preset's name, or "Box". The title's citations and math are drawn as in a
  caption.
- **The look** is `BOX_CSS` in `box.js` (the same rules as `editor.css`): the palette as `--di-fill-<name>` and
  `--di-line-<name>` variables with light, dark, and print values (a site may set its own); a custom fill mixed with
  the page in a dark scheme and with white on paper, so text stays readable; floats clear at the notes or a break, and
  the article ends below them (headings clear them through `.di-clear`, by `layout.clear_at`, above; before
  0.6.0, `h1` to `h3` did, by CSS); below 36rem a floated box is full width; in print
  a box doesn't split (`break-inside: avoid`), floats still float (at most half the column), and fills are light.

### Aligned text (0.7.0)

Lines set centered, flush right, or flush left: a title page, a dedication, an address, a signature (Randal, 26 Dec
2026). Markdown has no way to say it, so it is a block in the shape of the other paired blocks (`{box …}` …
`{box end}`, `{header right}` … `{header end}`): an opening line whose head word is the side, the article's own
Markdown, and `{align end}`, each a line of its own.

```
{align center}
**The Fen Road**

A module for four players
{align end}

{align right}
Printed in the marsh, 1923
{align end}
```

- **Block lines** follow the box's rules: each alone on its line (up to three spaces before it), at the top level as
  Markdown reads it (not in a list item, a quote, or a table), outside code. In code, a code span, or a line of other
  text it's text; the editor notes one found inside a line, a list, or a quote.
- **Head:** the side, `left`, `center`, or `right` (US spelling, the only one: `centre` is a side draft doesn't know).
  There is no `justify`.
  Left is the page's usual side: it matters on paper, where paragraphs are justified, and an import never writes it.
  A head draft doesn't know (`{align justify}`), or none, is still a block, kept as written and reported, and its text
  is drawn as usual (no side class), so a page written for a later version reads sensibly.
- **Options**, after `|`: none are read yet. Every option (`comment:`, positional flags, and any other) is kept as
  written. Nothing rewrites a line except Align when a writer changes a block's side, which changes only the
  head word, in place. No alignment takes both lines away, keeping the text between as written.
- **No nesting.** A block opened inside an open block is a problem, and its lines stay text. A box may hold a block,
  and a block may hold a box, but a block that starts inside a box and ends outside it (or the other way round) is a
  problem, and stays text. A block never closed, and `{align end}` with none open, are problems too, located by line
  and column.
- **Not counted or numbered.** The two lines count as no words; citations, footnotes, equations, figures, and tables
  inside are numbered in their places, as if the block weren't there.
- **A host renders** each block around its Markdown, the opening line as `<div class="di-align di-align-center">`
  (`di-align-left`, `di-align-right`; only `di-align` for a side it doesn't know) and `{align end}` as `</div>`, each
  on a line of its own with blank lines around it, as a box's are. Classes only, never a `style` attribute (a strict
  Content Security Policy refuses those). `align.js` has the pieces: `findAligns`, `alignOpenHTML`, and `ALIGN_CLOSE`.
  A host that doesn't render blocks should at least take the two lines out (each is a whole line matching
  `^ {0,3}\{[ \t]*align\b[^{}\n]*\}[ \t]*$`, outside code), so they don't show as text; the words inside then read
  left-aligned.
- **The look** is `ALIGN_CSS` in `align.js` (the same rules as `editor.css`): `text-align` on the block; a table, a
  figure, or a box that doesn't float, directly inside a centered or right-aligned block, goes to that side too; on paper
  (`.di-paper`) aligned paragraphs, list items, and headings drop the first-line indent and justification, and a
  paragraph split between pages keeps its side. A site's stylesheet needs these rules (or its own) for the side to
  show.

Guarantee (tested, `test/align.test.js`): a page with align blocks of every side, an unknown side, and
options draft doesn't know comes back byte for byte through the Cite and Figure blocks and Align's writer;
a second pass changes nothing.

### Comments (0.6.0)

Notes left on a stretch of text for the next person, with replies going back and forth. **Never published.** Two
parts, both in the page's own text, so comments travel with the file, its versions, and its merges (Randal, 25 Dec
2026: not stored by the host; not inside the anchor tag):

```
The road ends at a flooded nave. {comment id:k3x9}Gray water laps the lowest pews{comment end | id:k3x9}.
The villagers leave salt on the bank.{comment point | id:r2d5}

{comment threads}
{
  "k3x9": {
    "messages": [
      { "by": "Mara Ellison", "at": "2026-12-24T10:02:00Z", "text": "Is the bell *visible* from the nave?" },
      { "by": "Jun Park", "at": "2026-12-24T11:15:00Z", "text": "Only heard.", "actor": { "id": "jun-park" } }
    ],
    "resolved": { "by": "Mara Ellison", "at": "2026-12-24T12:00:00Z" }
  },
  "r2d5": { "messages": [ { "by": "Ada Quinn", "at": "2026-12-24T13:40:00Z", "text": "Three stories here?" } ], "tags": ["urgent"] }
}
{comment end}
```

- **Anchors** are inline tags anywhere in the prose (not only on lines of their own), outside code, math, HTML
  comments, and other tags: `{comment id:ID}` opens a stretch, `{comment end | id:ID}` ends it (`{comment end id:ID}`
  is read too), and `{comment point | id:ID}` marks a point. `comment` is a tag with no head (`head: 'none'` in the
  tag language), so `id:` is an option. An id is a letter or digit, then letters, digits, `_`, and `-`, at most 32
  (`3`, `k3x9`); the editor makes four-character ids so that two people adding comments at once don't collide.
- **Paired by id, never by nesting.** Comments may cross (`{comment id:3} A {comment id:4} B {comment end | id:3} C
  {comment end | id:4}`), cover the same words, and start in one paragraph, box, or audience block and end in
  another. An opener with no end, an end with no opener, an id used twice, an anchor with no thread, and a thread with
  no anchor are problems, located by line and column, and kept as written.
- **The store** is one block at the end of the text: `{comment threads}` and `{comment end}`, each a line of its own,
  around a JSON object keyed by id. Each thread holds `messages` (each `{ by, at, text }`, plus `actor: { id, kind? }`
  when the host named the writer), and `resolved: { by, at }` when resolved, or `reopened: { by, at }` when reopened.
  A thread brought in from a file that says it is done but not who or when (Word's and Google's) is
  `resolved: { by: "Unknown", at: "", actor: { kind: "system" }, imported: true }` (0.7.0, additive): nobody is
  guessed at, and an empty `at` means the time isn't known.
  `at` is ISO 8601 in UTC; `text` is Markdown and never holds a tag (the editor writes braces as `\u007b` and
  `\u007d`). The editor shows a safe subset of the Markdown: `*emphasis*`, `**strong**`, `` `code` ``,
  `[links](https://…)` (http and https only), line breaks, and paragraphs; everything else, HTML included, shows as
  text.
- **Tags** (added 25 Dec 2026): a thread may hold `tags`, a list of strings. The editor reads and writes one,
  `"urgent"` (Mark urgent in its dialogs), and keeps every other tag as written, in order, so the list can grow into a
  tag system. A thread with no tags has no `tags` key. A `tags` that isn't a list is kept as written, and the editor
  won't change it. Merging treats tags as a set: a tag either side added is on, one either side took off is off. Keys this doesn't know, in a thread or a message, are kept, in order. A store that isn't
  valid JSON is reported, kept as written, and not changed by the editor until someone fixes it.
- **Places marked OK in the anonymity check** (0.7.0, additive; Randal, 31 Dec 2026): the store may hold one entry
  that isn't a thread, `"anonymity-ok"`, an object with no `messages`:

  ```
  "anonymity-ok": {
    "name-1kmow7g": { "rule": "name", "text": "Ada Lovelace", "copy": "audience:reviewer", "by": "Mara Ellison", "at": "2026-12-31T12:00:00Z" }
  }
  ```

  Each key is a rule and a hash of the copy, the words, and the words just around them; `text` is a short copy of them,
  for people reading the file; `by` is there when the host named the writer. It has no anchor and isn't a comment: it is
  not listed or counted as one. **One of the app's private names or topics marked OK** ([below](#names-and-topics-to-keep-private-070);
  its rule is `sensitive-name` or `sensitive-topic`) has neither `text` nor `copy`: only its rule, `by`, and `at`, since
  the words must not be kept here and it holds for every copy. Its key is still a hash of the words and those around
  them, which could confirm a guess but doesn't say them. Another kind of finding whose words hold a private name or
  topic has no `text` either. It is private as the rest of the store is, and leaves with it (`stripComments`, older
  versions included). An older draft.inator keeps it as written but reports a thread with no anchor. A page with OKs and
  no comments has a store with this entry alone; the last OK taken back takes it away. Merging keeps what either side
  marked and drops what either side took back. Keys this doesn't know, in an OK, are kept. A comment whose id is
  `anonymity-ok` stays a comment, and OKs then can't be kept in that page (the check says so).
- **Not edited by hand in the editor.** The editor keeps the store out of the text box and Tidy view, and puts it
  back byte for byte wherever the whole text is read (Save, `editor.text`, versions, merges, a Markdown export).
  Only the comment dialogs change it, and they rewrite only the JSON (formatted one message per line).
- **Never published.** A host removes comments before rendering: `stripComments(text)` (`comments.js`) takes out
  every `{comment …}` tag (known or not; a tag alone on its line goes with its line) and the store with the blank
  lines before it; an unclosed store is taken out to the end of the text (fails closed). `renderArticle` does this by
  default and checks its HTML (`assertNoComments`), throwing `CommentLeakError` if a tag, the store, the editor's
  highlights, or a message's words would reach the page. A build can run the same check on its output. Comments
  aren't an audience: no `{access …}` passage shows them to anyone.
- **The comment: option** that any tag may carry (`{figure … | comment:"check the license"}`) is a different thing: a
  writer's private note on that one tag, with no thread, kept as written by that tag's own block. Nothing here reads
  or writes it.
- **Merging** treats the store as data: replies either side added are all kept, in time order; a thread one side
  deleted is gone unless the other side added to it; resolving and reopening take the later change. Anchors merge as
  part of the prose (each tag one atom).

#### Suggested changes (0.8, additive)

Other words one person proposes for a stretch of text, for someone else to accept or reject. A suggestion is a comment
thread that also holds `suggest`. There is no new tag (Randal, 2 Jan 2027: kept with the comments):

```
Gray water laps the {comment id:k3x9}lowest{comment end | id:k3x9} pews.

{comment threads}
{
  "k3x9": {
    "messages": [
      { "by": "Jun Park", "at": "2027-01-02T10:00:00Z", "text": "Plainer." }
    ],
    "suggest": { "was": "lowest", "text": "front" }
  }
}
{comment end}
```

- **The article keeps its own words until a suggestion is accepted.** The proposed words are only in the store, so no
  renderer, count, or older draft.inator can show them as the article's, and `stripComments` takes them out with the
  rest. A host needs nothing new.
- `was`: the words it was made for, as Markdown, with any comment tags left out; `""` for words to add at a point
  (`{comment point | id:…}`). `text`: the words proposed, as Markdown; `""` to take the words out. Braces are escaped, as
  everywhere in the store.
- The first message says who suggested it, when, and why. Its `text` is `""` when no reason was given.
- **Decided:** `suggest.accepted` or `suggest.rejected`, `{ by, at }`, and the thread's `resolved` says the same. Accepting
  puts `text` in the stretch and changes nothing else in the prose; comment tags inside the stretch stay. Rejecting
  changes no prose. A rejected suggestion can be reopened. An accepted one can't, since its words are in the text.
- **Nothing guessed:** when the stretch no longer reads as `was`, accepting is refused until the person says to replace
  the words that are there now. A change that would break a tag in the text is refused.
- Keys this doesn't know in `suggest` are kept. A `suggest` without both strings is kept as written, and its thread is
  an ordinary comment. An older draft.inator shows a suggestion as a comment, and keeps `suggest` as written.
- **Merging:** each side's suggestions are kept. One decided on either side is decided; accepted on one side and
  rejected on the other is accepted, since its words are in the text.

#### People (added 25 Dec 2026)

Who wrote each message, as the host knows them, so the editor can show a small picture beside each name. Nothing
about people is written into the page: a message keeps only `by` (the name) and `actor.id`. The host passes people to
the editor, as mountEditor's `people` option or `window.DRAFT_PEOPLE` (the option wins):

```js
people: {
  'mara-ellison': { name: 'Mara Ellison', avatar: '/people/mara.png' },   // by actor id …
  'Jun Park': { initials: 'JP', color: '#0f766e' },                      // … or by name
  'review-bot': { name: 'Review bot', kind: 'model' }
}
// or a function, given { id, name, kind }, returning the same shape (or null):
people: actor => directory.lookup(actor.id)
```

- Each person is `{ name?, avatar?, initials?, color?, kind? }`, all optional. A message is looked up by its
  `actor.id`, then by its `by`. The `actor` option (`{ id, name, kind }`) is the writer's own entry and may carry the
  same `avatar`, `initials`, and `color`; what `people` says wins.
- `avatar` is an image address: `http(s):`, a path on the site, `blob:`, or `data:image/…`. Any other scheme is refused.
  It is shown in an `<img>` with `alt=""` and `referrerpolicy="no-referrer"`, so the host's Content Security Policy
  must allow its origin in `img-src`. A picture that fails to load gives way to the initials.
- With no picture: `initials` (or the first letters of the first and last words of the name) on `color` (any CSS
  color, set through the CSSOM as `--di-avatar-bg`, never a style attribute), or on one of eight colors worked out
  from the name, the same every time.
- `kind: 'model'` (on the person, or on a message's `actor`) gives a square-cornered avatar with a small mark, and
  "(model)" for screen readers.

## The Markdown (0.5.0)

An article's text is CommonMark with GitHub's tables and `~~strikethrough~~`, plus three things a host's renderer
must also understand, so the preview and the site agree:

| Write | For | Shown as |
|---|---|---|
| `[^1]` in the text, and `[^1]: The note.` on a line of its own | a footnote (the label can be any word; notes are numbered in the order the text uses them; a note's later paragraphs are indented four spaces) | a raised number, and the notes listed at the end |
| `1^st^`, `x^a\ b^` | superscript (no unescaped space inside: `\ ` is a space) | 1<sup>st</sup> |
| `H~2~O` | subscript (one tilde; two is strikethrough) | H<sub>2</sub>O |
| `++words++` | underlining (0.7.0, additive): not after a letter or digit (`C++`), no space just inside, not `+++`; `\+\+` is two plus signs | <u>words</u> |

Underlining is markdown-it's convention (markdown-it-ins, which draws `<ins>`); Python-Markdown has no rule for it, so a
Python site adds a small inline pattern (or shows the plus signs). `_x_` couldn't be underlining: CommonMark already
reads it as emphasis. The others are Pandoc's, and the HTML is Python-Markdown's `footnotes` and pymdown-extensions' `caret` and `tilde`
(`<sup id="fnref:1"><a class="footnote-ref" href="#fn:1">1</a></sup>`, `<div class="footnote">…</div>`), so a
Python site renders them with `markdown.markdown(text, extensions=["tables", "footnotes", "pymdownx.caret",
"pymdownx.tilde"])`. For a JavaScript site using marked, `src/editor/markdown-extras.js` is the same as an extension:
`marked.use(markdownExtras(marked))`. Copy `src/editor/markdown-extras.js` and `src/editor/code.js` (which it imports,
to skip code) into the same folder (the header of `markdown-extras.js` says the same). Math (`$…$`) and markers are
not Markdown: they're held before it is read.

**A bracket left as typed** (0.7.0, additive): `\[6]` and `\(May 2025)` are ordinary Markdown escapes, drawn as
`[6]` and `(May 2025)`; draft writes them when a writer chooses Leave as typed in Import citations, and its citation
finder skips a bracket or parenthesis escaped that way, so the words aren't offered as a citation again. A host
renders them as any CommonMark renderer does. (draft's Word import writes a bare `[` and an escaped `]`, `[6\]`, which
draws the same and is still found.)

A note's id (`fn:…`, `fnref:…`) is its label with everything but letters, digits, `_`, and `-` made `-`. Two labels
that come out the same (`[^a.b]` and `[^a-b]`; `[^café]` and `[^cafè]`) no longer share one id (0.6.0, approved by
Randal): the note used first keeps it, and the next ones add `-2`, `-3`, … (`fn:a-b`, `fn:a-b-2`), in order of first
use, with each reference and back-link using the note's own id. Labels that don't collide keep the ids they had.

## Tables with titles and captions (0.5.0)

A table is an ordinary Markdown table. To give it a number, a title, a caption, or a style, wrap it:

```
{table label:tab:themes | title:"Themes found by sample size" | caption:"Counts from 12 studies." | style:compact}
| Interviews | Themes |
| ---------: | -----: |
| 10         | 6      |
{/table}
```

- The `{table …}` and `{/table}` lines each stand alone; the table between them stays readable in any Markdown tool.
- **Numbering** (changed 24 Dec 2026, additive): a wrapped table with a `title:` or a `label:` is numbered, in
  document order, Table 1, Table 2, …, on its own (apart from figures and equations), labeled or not. A bare table,
  and one wrapped only for a `caption:` or a `style:`, is not numbered and takes no number. `label:tab:name` is needed
  only to refer to a table: `{ref tab:name}` reads the number that table shows ("Table 2"). If a label is used twice,
  the first table keeps it. Until this change only labeled tables were numbered; a host that numbered that way shows
  the same numbers whenever every titled table also has a label.
- `title:` goes above the table after its number, as papers set them ("Table 1. Themes found by sample size");
  `caption:` goes under it, the explanation (what it shows, sources, abbreviations). Both may hold citations and
  math, like a figure's caption. (Figures are unchanged: numbered only when they have a label.)
- `style:` names one of the site's table styles (`compact`, `striped`, `plain`; the site's stylesheet decides what
  each looks like). Options the editor doesn't know are kept as written.
- A table with none of these stays bare: the editor never wraps a table it was only asked to open, and saving one
  with nothing set writes it back bare.
- A host renders the frame as `<figure class="di-table style-…" id="tab:name">`, then
  `<figcaption class="di-table-title"><span class="di-fig-number">Table 1.</span> Title</figcaption>` (left out when
  the table has neither number nor title), the table, then `<p class="di-table-caption">Caption</p>` (left out when
  there is none), and `</figure>`. The `id` is there only when the table is numbered and has a label (the label
  is the `id`).

## Host images (0.7.0)

Additive (docs.inator's 0014 and 0015; proposed). The `images` option of `mountEditor` (and of
`renderArticle` and `printDocument`) may be an object instead of the list it was:

```js
images: {
  items: [{ label, path, url? }],                     // what a figure can choose (the list, as before)
  import: async file => ({ label, path, url? }),     // the host keeps an upload, and says what to write
  resolve: src => url | { url } | null               // an image the host retains: asset:abc
}
```

- **Import.** With `import`, an upload (the Figure dialog's Upload an image, and a Word file's pictures) is the host's
  before anything is written: the Figure dialog says "Importing photo.png…" and holds Insert until the host answers,
  then writes the host's `path` (drawn from its `url`). If `import` rejects, the dialog stays open with the reason and
  writes nothing; a Word file's picture the host refused stays shown from this browser, marked failed. No `blob:` or
  browser-only address is ever the written path, and the editor keeps nothing in `localStorage` for an imported image.
- **A path** (or id) is written bare in the tag's first part and may not hold spaces, quotes, braces, pipes, or
  backslashes, or start with `js:`; an answer that breaks this is refused as a failed import. The Figure block writes a
  new value holding a colon quoted (`{figure "asset:up-1" | …}`), as it writes an `https:` address, and leaves
  one typed bare as it is; the source read is the same either way.
- **Retained references.** A figure source with a scheme of its own (`asset:abc`, not `js:`) is the host's when
  `images` lists it (a temporary id with a `url` bridges without a resolver) or `resolve` answers for it. Draft draws
  the address the host gives and nothing else: it never recomputes a saved rendition, runs a recipe, or falls back to
  another image. `resolve` returning `null`, an address that isn't an image, or throwing means **missing**: the
  preview, Pages, and Print show "asset:abc isn't available from the app." (`renderArticle`'s `missingImages` lists
  it), and Save refuses. With a resolver, every such scheme other than `js:` is the resolver's to answer. Without
  `images`, nothing changes: such a source is "not an image file", as before.
- **Save.** `editor.imageProblems()` lists every figure whose image a Save shouldn't carry: an import still under way
  (`pending`), one that failed (`failed`), an upload kept only in this browser (`local`), and a reference the host
  doesn't know (`missing`). With `import` or `resolve`, the editor's own Save refuses while the list isn't empty and
  says which; a host with its own Save (`file: { save: false }`) calls it after `flush()` and refuses the same way.
- A host's `window.DraftForms.onUpload(path, file)`, set before mounting, is kept and called first; `mountEditor` no
  longer replaces it.
- **Not decided** (for Randal): the spelling of a retained reference. Draft reads any `scheme:id` the host resolves;
  `asset:<id>@<revision>`, bare or quoted, with `from:` and `fingerprint:` options for a frozen figure's recipe
  (draft-0007), is the proposal, and the asset picker and resolver of roadmap 0.10 is where it settles.

## Byline context (0.7.0)

Additive (docs.inator's 0015; proposed). `mountEditor`'s `context: { author }` (a name, a list,
or a function returning either; `context` may itself be a function) is what `{author}` in headers and footers reads
when the front matter names no one (no `author` or `authors`, or an empty one). The front matter always wins, the
value is read each time (a host's roster may change), and nothing is written into the YAML. It is not `actor` (who is
editing now, kept on versions and comment messages) and not `people` (avatars for comments). On a server, pass
`author` to `printDocument` or `printHTML` as before.

## A compact editor, and saved figures (0.7.0)

Additive (docs.inator's 0017 and 0019; proposed). None of these changes what is written in a page,
and without them everything is as before.

- `mountEditor`'s `head: 'menus'`, for an app that shows the title itself: no strip with "Editing" and the title. Save,
  and Done, Discard changes…, Revert, and Close where the app has them, go at the right of the menus. They are the same
  buttons, with the same keys and states, and a failed save is said under them. The default is `'bar'`.
- `detailsTitle: false`: the closed Details line leaves out the title. The Title field, and the front matter, stay.
- A figure renderer's `saved: true`: it draws a result the app kept, and never works it out again. The editor calls it
  Saved, by its `label`, where it would say Live. The tag is the same `{figure js:<name> | …}`. The app keeps the
  promise: draft doesn't check that the drawing is the one that was kept.

## An app's saved drawings (0.7.5)

Additive (#154, docs.inator; Randal endorsed). Nothing written in a page changes, and without `savedSVG` every figure is
as before.

- `figures.savedSVG({ name, label, tag, params })` returns, at once, the drawing the app kept: `null` (none: drawn live),
  an SVG string, or `{ svg, valid, why }`. A sound one is shown as it is. `valid: false`, anything that isn't an SVG, one
  stamped by another renderer, a promise, or an error means **not available**: said, and never replaced by a live drawing
  unless the writer chooses one. `params` is left out when the settings in the text have problems.
- Settings and the renderer's fingerprint are compared with the SVG's stamp; what differs is said in the editor only.
- `figures.keepSVG({ name, label, tag, svg, params, fingerprint })` is called when a writer replaces a saved drawing. It
  may return a promise; if it throws or rejects, the writer is told, and the app's drawing is as it was. Until it
  resolves, `savedSVG` isn't asked for that figure. Undo doesn't reach what the app kept.
- `figureSVG`, `figureSVGs`, and `renderStatic`'s `saved` option give the saved SVG, with `saved: 'saved'` or `'older'`;
  a broken one is `failed`, with the error code `saved-broken`.
- Renderers get `label` and `tag` in `render`'s context, and as `toSVG`'s second argument.
- Not `staticSVG`, which is only for a figure whose renderer isn't on the page, nor a renderer's `saved: true`, which is a
  renderer that only ever draws a kept result.

## The text pane's name (0.7.0)

Additive (test.inator's #202; proposed). `mountEditor`'s `textLabel` (a string) is the accessible
name of the control a writer types in: the plain text box, or Tidy view's editing area, which keeps it when Tidy is
turned off and on. A host that embeds the editor for something other than an article names it for its context
("Notes"). It is apart from `label` (the badge) and from the preview's name ("Preview"), and nothing is written into
the page. Without it, or with a string of only spaces, the name is "The article, in Markdown", as before.

## Read-only history (0.7.0)

Additive (docs.inator's 0015; proposed): `versions: { store, readOnly: true }`. The Versions
panel, Compare versions…, and Who wrote what read the host's store; the editor never calls its `add`, so the host's
revisions stay the one history. Restore calls the store's `restore(id, { text })` when it has one, else replaces the
text as one Undo step for the host's Save to keep. See [versions and Save](versions-and-save.md#read-only-history-070).

## Closing the editor (0.7.0)

Additive (Randal, 30 Dec 2026). A host that can take the writer back passes, in mountEditor's
`file` option:

| Key | Value | Default |
|---|---|---|
| `close` | `async ({ reason, text, savedSinceOpen }) => …`, awaited; a rejection keeps the editor open and says why | None: without it, nothing below applies and only Save shows, as before |
| `context` | `'dialog'`, `'page'`, or `'inline'`: where the host shows the editor | `'page'` |
| `doneLabel` | Done's words, 1 to 40 characters (`'Back'`, `'Save & close'`) | `'Done'` |
| `discard` | `false` hides Discard changes… | On with `close` |

`reason` is `'done'` (the text was saved through the host's `save`, or there was nothing to save) or `'discard'`
(the text is the one the editor opened with; where versions are on, what the writer had is kept as a version first).
`savedSinceOpen` says whether a Save reached the host's `save` during this sitting. Versions gain two reasons,
`before-discard` (never pruned) and `discard`; a host's own store receives them like any other. `editor.requestClose()`
lets a host's own close control (or its dialog's `cancel` event) ask as Escape does. Nothing a block reads or writes
in a page changes. See [Done, Save, and Discard](versions-and-save.md#done-save-and-discard).

## What the host keeps at save (0.5.0)

An import, the Zotero picker, or a Word file can stage new things for the page before the text refers to them: new
citation records (through the editor's `onRecords`) and, from Word, images for the site's media folder. The text then
changes in one step, which the writer can undo in one step. Undo moves only the text, so the host decides what to
keep when the page is saved (Randal, 26 Nov 2026, #35):

- **At save, keep only the staged records and media the saved text refers to.** A record is referred to by a
  citation of its id (a marker or a placeholder); an image by a figure's path. Staged items nothing refers to are
  not saved, and the save says so ("2 unused works not saved").
- **Staging that fails leaves nothing behind.** If `onRecords` (or an image upload) throws or rejects, the host
  discards whatever it staged in that call, and the editor changes nothing (since #54; for `onRecords`, true in the
  editor only since 0.7.5). The editor calls `onRecords` before it changes the text, waits for a promise, and
  on failure shows the error's message, so make it one a writer can read. It may be called again for the same works. A
  work looked up by its DOI is the exception: the writer's own words already cite it, so the text stays, the editor says
  the work isn't kept, and it calls `onRecords` again at the next change.
- Records and media the site already had are never removed by this rule: it applies only to what was staged during
  this edit.

Guarantee (to be tested with the combined import fixture, `docs/import-fixture.md`): Cancel and a stale Apply stage
nothing; Undo after Apply, then Save, saves none of the import's staged items; Redo, then Save, saves them.

## Names and topics to keep private (0.7.0)

An app can give the editor names and topics that must not be in a page: `mountEditor`'s `sensitive`, a list, or a
function that returns one, read each time the check runs. It needs no access conditions.

```js
sensitive: () => [
  { name: 'Jun Park', also: ['Juno'], use: 'Tomas', note: 'Asked not to be named' },
  { topic: 'The clinic', words: ['clinic', 'diagnos*'], use: 'the studio' }
]
```

- **`name`** is looked for in full, by its first and last words alone, and as `also` has it. White space may be a line
  break; accents, curly apostrophes, and possessives make no difference. A name of one word that is given with a capital
  is found only with one ("Will", never "will"); one given in lower case, such as a handle, is found either way.
- **`topic`** is a label, and `words` what to look for (without `words`, the label itself), in any capitals. A `*` at the
  end of a word stands for any ending. Whole words only, for both: `clinic` doesn't find "clinics".
- **`use`** is what the check offers in its place, `[withheld]` without it, or when it is on the list itself. **`note`**
  is shown to the writer. An entry that is neither a name nor a topic, or has too little to look for, is ignored. A
  string alone is a name. A function must answer at once: a promise, or an error, is said in the check as a list that
  couldn't be read.
- **What is written** when a writer accepts a fix is the words themselves, changed for everyone: never an `{access …}`
  passage, which would keep the real name for some readers. **In a web address** nothing is replaced: the whole address
  is the finding, and for a Markdown link the fix removes the link for everyone, so `[the page](https://example.org/jun-park "Title")`
  becomes `the page`. Any other address is left for the writer to change. Older versions of the page still hold the old words.
- **The list is written nowhere**: not in the page, the comments' store, a version, or the console. **It does reach the
  browser of whoever opens the editor**, so give only what that writer may know.
- **What isn't looked at:** comments (they are private, and in no copy), pictures, and a title or other detail the host
  keeps itself. This finds words, not hints: it is no proof that a page gives nobody away.

## Access conditions (0.7.0)

Text for some readers only, in the article's own Markdown, chosen **before** rendering so words a reader shouldn't
see never reach the renderer. **The app declares the conditions and their values; draft responds** (Randal, 26 Dec
2026). Nothing is built in: "public", "reviewer", and "members" are a host's values, not draft's. A document only
names values. It never declares a condition, a group, or a permission; where the app allows it
(`documentValues: true`, below), it may add values to the app's conditions, for its own copies only. (This replaces the unreleased "Audience
passages" text of #134; no released page used it.)

### What the host declares

mountEditor's `access` option (and `renderArticle`'s `conditions`), read when the editor opens:

```js
access: {
  conditions: [
    { id: 'audience', label: 'Audience', default: 'public',
      values: [{ id: 'public', label: 'Public' },
               { id: 'reviewer', label: 'Reviewer', conceal: ['authors', 'comments', 'versions', 'running'] },
               { id: 'editor', label: 'Editor' }] },
    { id: 'medium', label: 'Medium',
      values: [{ id: 'web', label: 'Web page' }, { id: 'print', label: 'Print' }] }
  ],
  defaultCondition: 'audience',                      // optional: what the bare form {access members} means
  forms: ['block', 'inline', 'case', 'qualified', 'bare'],   // optional: the forms the app accepts (default: all)
  documentValues: false,                             // optional: true lets a document add values (below)
  identity: () => ({ names: [...], sites: [...], terms: [...] }),   // optional: for "Check anonymity"
  findings: copy => [...]                            // optional: the app's own findings for a copy
}
```

- **Ids** (conditions and values) are lowercase letters, digits, `_`, and `-`, starting with a letter. `case`,
  `otherwise`, and `end` are the grammar's own. Values come from the app at open time, so an app whose groups change
  while it runs passes the current ones.
- **`default`** (a value or a list) is what a reader context that leaves the condition out gets. Declare it only
  where it is safe, the least-privileged value. A condition with no `default` must be in every reader context that
  a passage naming it is evaluated for, or that passage is an error.
- **`defaultCondition`** binds the bare form to one condition. Without it the bare form is a problem that asks for
  the qualified form. Draft never searches the conditions for a unique match, so adding a condition can't change
  what old source means.
- **`forms`**: `block`, `inline`, `case` (more than one case, or `{access case: …}`), `qualified`
  (`audience:reviewer`), and `bare` (`reviewer`). Insert → Access… offers only these. A passage in any other form
  keeps its bytes and is a located problem.
- **`documentValues`** (default false; Randal, 30 Dec 2026). With `true`, a document may add values to the app's
  declared conditions in its front matter: `access: { audience: [reviewer-2, bob] }` (a flow map on one line, or the
  same as a block map). Values only: naming a condition the app doesn't declare is a problem with the declaration
  (`catalog`), so every copy waits until it is fixed. Added values are read as if the app declared them, marked as
  the document's (`document: true` on the value, from `withDocumentValues(host, frontMatter)`), with no `conceal`.
  The editor shows them in the preview control and its copies, and offers a value the document hasn't added yet as a
  one-click fix ("Add bob as an audience in this document") that writes the front matter; nothing is added silently.
  With `false`, the front matter's `access` key isn't read, and such a value stays `unknown-value`. **Document values
  only make copies: they never grant access on a host's server.** A host that keeps words from readers decides who
  is a reviewer or a bob itself; a value a document invented is not a group anyone belongs to until the host says
  so. docs.inator is expected to allow document values; cms.inator, whose values are its sites' groups, is not.
  `renderArticle` and `accessCopy` read the front matter of the text they are given when the option is on.
- **`conceal`** on a value lists what a copy for that value must not show: `authors` (the front matter's author
  fields, `{author}` in running headers and footers, and version notes in an export), `comments` (comments, their
  authors, and their highlights), `versions` (version names and notes in an export), `running` (`{author}` in running
  headers and footers alone), `front-matter` (the whole front matter), and `field:<name>` (one front-matter field the
  app names). A reader with several values conceals everything any of them asks for: a less restrictive value never
  cancels a more restrictive one. An unknown kind is an error: every copy is refused until it is fixed.
- **Concealing is the host's job where the copy is made.** Draft hides only what it holds: the passages, the front
  matter, comments, `{author}`, and version notes. Names typed in the body, file names, PDF metadata, image metadata,
  and anything the host adds are outside it. `identity` and `findings` let "Check anonymity" look for
  more, but removing a name is not proof that a copy is anonymous.

### What the page says

**The natural form** (Randal, 30 Dec 2026): markers `{access <selector>}`, `{access otherwise}`, and `{access end}`,
with the wording between them. A new `{access …}` inside an open passage starts its next case, the first that matches
wins, and `{access otherwise}` is for everyone else. It works inside a paragraph:

```
{access audience:reviewer}this is reviewer text{access audience:bob}some stuff for bob{access otherwise}for everyone else{access end}
The study {access audience:reviewer}found{access otherwise}we found{access end} a small effect.
Code is available {access audience:reviewer}{access otherwise}on [GitHub](https://example.org/){access end}.
```

and as **a block**, each marker a line of its own (up to three spaces before it):

```
{access audience:reviewer,editor medium:print}
Line numbers are shown for review.
{access audience:bob}
Bob reads this.
{access otherwise}
Everyone else reads this.
{access end}
```

`{access case: …}` is still read as the next case (and may open a passage), so older pages read as before:

```
{access case: audience:editor}
Editors read this.
{access case: audience:reviewer}
Reviewers read this.
{access otherwise}
Everyone else reads this.
{access end}
```

**White space inside a marker** may be spaces, tabs, or line breaks, as much as you like, but never a blank line:
`{access` at the end of one line and `audience:reviewer}` on the next are one marker. It is kept as written. A marker
broken across lines is on a line of its own when nothing else is on those lines.

**One rule for the form** (Randal, 30 Dec 2026). A passage runs from its first marker to its `{access end}`.
- Markers inside **one paragraph** (no blank line between the first and the last), however its lines are broken,
  are an **inline** passage, even where some of them are lines of their own.
- Markers **each on a line of its own** are a **block**, which may span paragraphs.
- **Anything else** (an opener on a line of its own with its end inside a line of a later paragraph, an opener inside
  a line with `{access otherwise}` on a line of its own after a blank line, and so on) is a passage with a problem,
  `mixed`: never read as text, left out of every copy. The editor offers a fix that puts each marker on a line of its
  own (a block), and, where no heading, list, quote, fence, or table lies between, one that joins its paragraphs
  into one (inline).

The editor offers to end a passage that was never closed after its paragraph (a fix of form `close`).

A passage that starts inside a paragraph and has no `{access end}` is a problem (`unclosed`), left out to the
paragraph's end; after an opener inside a line, an opener inside a line of a later paragraph starts a new passage.
An inline passage written whole inside a later paragraph of a block is `nested`. The wording
between two markers is kept as written: `"` and `|` are text, and a brace that isn't part of a whole marker
(`{cite …}`) is written `\{` or `\}`, so it can't start a marker (Markdown shows it as the brace).

**The quoted inline form** is still read, and written back as it is when changed: each option a selector, `:`, and
quoted wording, `otherwise:` for everyone else, an empty string leaving the words out. Insert → Access… and the
editor's one-click fixes write the natural form.

```
The study {access audience:reviewer:"found" | otherwise:"we found"} a small effect.
Code is available{access audience:reviewer:"" | otherwise:" on [GitHub](https://example.org/)"}.
```

**Bare**, for the host's `defaultCondition` only: `{access members}`, `{access members, studio}` (OR), and inline
`{access members:"…" | otherwise:"…"}`.

- **Selectors.** `condition:value,value` terms, separated by spaces. **OR within a condition, AND across
  conditions.** A bare list (`members, studio`) is a term for the default condition. A condition named twice in one
  selector is a problem.
- **Who reads what.** A reader is a set of values per condition. A block shows its **first** case whose selector
  matches, else its otherwise part, else nothing; an inline passage reads its first matching option, else
  `otherwise:`, else nothing. `explainMatch()` says in one sentence which case matched and why.
- **Values** are quoted as in `{figure …}`: inside `"…"` a backslash escapes `"` and `\`; any other backslash is kept,
  so Markdown's own escapes pass through. Whole markers inside a value (`{cite …}`, `{ref …}`) are kept as written; a
  brace that isn't part of one is written `\{` or `\}`. A pipe inside quotes is text. A value is one paragraph.
  In the quoted form, inline wording is always quoted (a qualified selector has colons of its own); in the natural
  form it runs from one marker to the next.
- **Options** on a block's marker lines after a `|` (`{access case: audience:editor | color:"green"}`) are kept as
  written, but none are read yet, so each is a problem (`unknown-option`) and the passage is left out of every copy:
  a later version that reads one could show the passage differently, so no copy guesses.
- **Fails closed.** Each of these is a problem, located by line and column, with a stable `code`; a passage with one
  is **left out for every reader, never replaced by its otherwise part**, and no copy is made while any remains
  (`accessText()` throws `AccessError`): malformed syntax (`syntax`), an unclosed passage (`unclosed`), nesting
  (`nested`: a passage inside a block's line, or a quoted one inside an open inline passage), a case after otherwise
  (`order`), a passage inside another marker, math, or an HTML comment (`inside-marker`), an orphan
  `{access otherwise}` or `{access end}` (`orphan`; a stray `{access end}` also leaves out the passage before it, the
  block before it or the inline passage before it in its paragraph, since a second opener now starts the next case
  and the end may have been meant for it), a passage that starts inside a paragraph and runs past it (`unclosed`),
  a passage whose markers are neither all inside one paragraph nor each on a line of its own (`mixed`, above),
  a typo for a marker such as `{access:otherwise}`, `{access-end}`, or `{accessotherwise}` (`near-miss`, with the
  marker it most likely means: "Did you mean {access otherwise}?"), a reserved word (`reserved`), a
  duplicate selector (`duplicate`), a condition or value the host doesn't declare (`unknown-condition`,
  `unknown-value`), a bare value with no default condition (`bare-without-default`) or one that is a condition's id
  (`bare-clash`), a form the host doesn't accept (`form`), a condition the reader context lacks with no declared
  default (`missing-context`), a near miss such as `{Access …}`, `{ access …}`, an invisible character in the
  marker, or a marker that reads as one only after compatibility folding (NFKC: full-width `｛access …｝`, a small
  `﹛`, a no-break space), each left out to its `{access end}` (`near-miss`), a stray closer such as `{end access}`,
  `{/access}`, or `{/access studio}` (`near-miss`; after an opener, that block is also `unclosed`), an option after
  `|` on a block's line (`unknown-option`), and an earlier spelling in any case, `{Only …}` or `{End only}` included
  (`earlier-spelling`). Folding is used only to find these: what is read is the text as written. Problems with
  the host's declaration (`catalog`) or the reader context (`context`) leave every passage out. Code (fenced or a
  span) is never read. Saving the exact source always works, so a moved page can be repaired.
- **Line endings.** CR and CRLF line endings are read as LF, so `{access end}\r\n` closes a passage and a lone CR
  ends a line. Offsets, `raw`, values, and problems' lines and columns are in the text as written, and a copy keeps
  the text's own line endings, byte for byte.
- **`\{access …}` is literal text.** A backslash before the brace makes it text, never a passage, so a page can show
  the syntax. Markdown then shows `{access …}` to every reader: it is not a way to hide words.
- **Layout of what's left.** A block's marker lines go, each with its line ending; a block that shows nothing goes
  with one of the blank lines around it. An inline passage that reads nothing takes the space before it when a space
  or punctuation follows. Text with no passages is returned byte for byte, and a resolved copy has no passages left,
  so a second pass changes nothing.
- **Numbering per copy.** Figures, tables, equations, and footnotes are numbered in each copy as if the other
  passages weren't there. A `{ref …}` to a label the copy leaves out points at nothing; "Check
  anonymity" lists it, and a footnote whose marker and note are split across a passage boundary. It also lists, for
  every copy, a footnote used only inside a passage whose note is defined outside it: copies that leave the passage
  out still carry the note (rule `footnote`).
- **A copy as a file** (`accessCopy`, the editor's File → Download this copy) is the body only: the front matter left
  out and every comment taken out, for every reader.
- **Not access control.** Choosing a copy in an editor hides nothing from anyone with the source (a view, not access
  control: anyone with the source can read every passage; the editor's UI doesn't repeat it, by Randal's choice). A host that keeps
  words from readers selects them on its server (or in its static build) before they leave it, with this same
  evaluator and the shared cases, `test/fixtures/access-cases.json` ([access-cases.md](access-cases.md)).
- **Earlier spellings** are problems, each with its `{access …}` rewriting (one click in the editor's check):
  contamination's `{anonymous public:"P" | review:"R"}` becomes `{access audience:reviewer}R{access otherwise}P{access end}`
  (the catalog's own reviewer value when it has one); cms.inator's `{only X}`, `{otherwise}`, and `{end only}` lines
  become `{access X}`, `{access otherwise}`, and `{access end}`. What an `{only …}` passage holds is left out of every
  copy until it is rewritten.
- **Copy records (a hook, not built).** A host that keeps a record of each copy it makes could be given
  `onCopy(manifest)`, with the selected values, the renderer version, and a hash of the selected output (never of
  the full source). It isn't built; Randal decides first.
- `src/editor/access.js` is the one module that reads and writes the grammar and evaluates it (`findAccess`,
  `resolveAccess`, `accessText`, `accessCopy`, `readerContext`, `concealFor`, `explainMatch`, `writeNatural`,
  `writeInline`, `writeBlock`, `withDocumentValues`, `addDocumentValue`, and `accessZones`, a ready `zones` option
  for merges), pure, for Node, a Worker, or the browser.
  renderArticle, printDocument, the editor's preview, Print, Pages, export, counts, and downloads all use it.

Guarantee (tested, `test/access.test.js` and `test/access-cases.test.js`): a page with inline passages (natural
and quoted), blocks, cases (with and without `case:`), options the editor doesn't know, and passages in code comes back byte for byte through the Cite and Figure
blocks, and a second pass changes nothing; each case in `test/fixtures/access-cases.json` gives its expected text and
problems.

## Changes to this contract

- 0.2 (additive): `draft-inator works` produces `works.js`; the skipped directives now match citation.inator exactly.
- 0.3 (additive): the Figure block's `{figure …}` tag.
- 0.4 (additive): `local:` ids are read as the bare work id and kept as written.
- 0.5 (additive): `DRAFT_COLLECTIONS` and `DRAFT_ENTRIES`, for the Details panel. What the editor writes in front
  matter is below.
- 0.5.1 (**breaking**, Randal's decision on #33): one configured keyword, `DRAFT_CITATION_KEYWORD`, default `cite`.
  Markers written `{citation …}` are no longer read under the default; run `draft-inator migrate` (or set the keyword
  to `citation`). Also: whitespace-separated options, the `tags` directive, and import placeholders.
- 0.5.0 (additive): equations (`$…$`, `$$…$$ {#eq:…}`), a figure's `label:`, and `{ref …}`.
- 0.5.0: replacing a work no longer carries the old work's options silently (above).
- 0.5.0 (additive): a figure's values may hold whole `{…}` markers and `$…$` math, kept as written.
- 0.5.0 (additive): the Markdown: tables, footnotes, superscript, and subscript (above).
- 0.5.0 (additive): tables with titles and captions: `{table …}` … `{/table}`, numbered on their own (above). (Before
  it was released the options were renamed: the line above the table is `title:`, the explanation under it
  `caption:`; no page used the earlier names.)
- 0.5.0 (additive): what a host keeps at save: only the staged records and media the saved text refers to.
- 0.5.0 (**breaking**, with cite.inator 0.6): markers carry `cue:` instead of `note:` (a `note:` marker is malformed in
  cite.inator 0.6). The Cite block reads an old `note:` and writes it back as `cue:`; run `draft-inator cues --write`
  (or `migrate --write`) once when upgrading. `comment:` is kept as written. `DRAFT_WORKS[].note` keeps its name.
- 0.5.0 (additive): breaks for print and PDF, a line of its own: `{break page}`, `{break column}`, and
  `{break section | start:… | columns:N}`, with the markers' HTML and the columns wrapper (above). (`{pagebreak}`,
  proposed in the same unreleased version, was replaced by `{break page}` before it merged, so no page uses it.)
- 0.6.0 (additive): document settings: the front matter's `document:` key, `window.DRAFT_DOCUMENT`
  with per-collection defaults, and the numbering and wording rules above (equations labeled or all, plain or by
  section; the words for figures, tables, and equations). With no settings, everything is as before.
- 0.6.0 (additive): the `document:` key and `DRAFT_DOCUMENT` take a `word_count` group (which parts
  of the text the editor's word count includes, whether citations count, and a limit). It changes nothing a reader
  sees; with no settings the count is what the status line counted before.
- 0.6.0 (additive): `word_count` takes `limits:` (`characters`, `characters_no_spaces`,
  `paragraphs`, and `pages`, each a whole number, 0 for none; `words` as another way to write `limit`) and
  `words_per_page` (default 500), for the editor's limit meter and Count. Nothing a reader sees changes; with none set,
  nothing shows. Unknown keys under `limits:` are kept as written, like any other.
- 0.6.0 (additive): placement, citations, and bundles in the `document:` key and `DRAFT_DOCUMENT`:
  `placement.figures`, `placement.tables`, `placement.footnotes`, `placement.end_order` (with appendices),
  `print.new_page_before`, `citations.style`, `citations.heading`, and `bundle` (`apa-7`, `chicago-author-date`,
  `none`); the placement rules and markers above, and `numberDocument(…).placement` and `.footnotes`. With no
  settings, everything is as before. Then (Randal, 25 Dec 2026): `page_foot`, a fourth value of
  `placement.footnotes`, with `di-notes-page-foot` and `di-notes-said` (above).
- 0.6.0 (a fix, stated more clearly): in a figure's values, a brace that isn't part of a whole marker or math
  is written escaped, `\{` or `\}`. Before, the block wrote a lone brace typed in the form bare, and the figure was
  then no longer found, and escaped braces that pair up (`\{a, b\}`) were written back bare, as if a marker.
- 0.6.0 (#122; no new syntax): a cue a marker already has is kept on save instead of refreshed from
  `DRAFT_WORKS[].note`; the editor suggests the note when it differs, and refreshes cues equal to the old note when the
  host calls `editor.updateWorks()`. A host that wants every cue to follow the note runs `draft-inator cues --write`.
- 0.7.0 (additive; Randal, 26 Dec 2026, replacing the unreleased #134 text, which no released page used):
  access conditions. The app declares named conditions and their values (mountEditor's `access`, renderArticle's
  `conditions`); a page names values with `{access condition:value,… …}` (block, inline, and `case:`), AND across
  conditions and OR within one, first match wins; the bare form binds only to an explicit `defaultCondition`. A reader
  context is a set of values per condition; a missing condition uses only a declared default. A passage with any
  problem is left out for every reader (never its otherwise part), problems carry stable codes, and no copy is made
  while one remains; saving the exact source always works. `conceal` on a value replaces the built-in reviewer copy.
  Nothing is built in: `public` and `reviewers` are no longer draft's names. Earlier spellings stay problems with a
  rewriting. #134's unreleased `access.groups`, `access.acceptEarlier`, `audiences`, `anonymity`, and
  `insert.anonymous` are gone (now `access.conditions`, the Access bar (since the preview control), `access.identity`, and `insert.access`). The
  shared cases are `test/fixtures/access-cases.json`.
- 0.7.0 (follow-ups to the above, from cms.inator running the shared cases; each fails closed): markers that
  read as `{access …}` only after NFKC folding (full-width braces) and stray closers (`{end access}`, `{/access}`,
  `{/access studio}`) are `near-miss`; an option on a block line is `unknown-option` (before, kept and ignored); CR
  and CRLF endings are read as LF with the text's own bytes kept; earlier spellings are found in any case; a nested
  block's own lines stay with it, so the outer block is left out to its own end; `\{access …}` is documented as
  literal text; and the reveals check's `footnote` rule. New shared cases, including bare-form twins of the block
  cases.
- 0.7.0 (Randal, 30 Dec 2026, on #203): **the natural form.**
  `{access audience:reviewer}…{access audience:bob}…{access otherwise}…{access end}` works inside a paragraph and as
  lines of their own; a new `{access …}` inside an open passage starts its next case (`case:` still read). Before,
  an opener inside an open block was `nested` and kept its own lines; now it is the next case, and a stray
  `{access end}` (`orphan`) leaves out the passage before it too, so a block written inside another still fails
  closed. A passage that starts inside a paragraph must end there (`unclosed`). Typos such as `{access:otherwise}`
  are `near-miss` (before, read as ordinary text). The quoted form is still read; the editor writes the natural form,
  and earlier spellings' rewritings use it. A block with more than one case counts as the `case` form, as this
  contract always said. **Document values** (additive): `access.documentValues: true` lets a document add values to
  the app's conditions in its front matter (`access: { audience: [bob] }`); they only make copies, never grant access
  on a host's server. New shared cases (host `people`); the bare-twin nested case now expects `form` and `orphan`, with
  the same text.
- 0.7.0 (Randal, 30 Dec 2026, on #203): **one rule for inline, block, or neither** (above). Before,
  an opener on a line of its own made a block even when the rest of its markers were inside its paragraph (they were
  then problems), and an inline opener's passage stopped at its paragraph's end while its `{access end}` in a later
  paragraph was an orphan. Now markers inside one paragraph are inline, markers each on a line of their own a block,
  and anything else a new problem code, `mixed`, left out of every copy, located at its first marker, with fixes
  (`fix`, `fixes`: `{ label, start, end, replace, was, form }`). The shared case "natural inline inside a block is
  nested" (one paragraph) is now "one paragraph: an opener on its own line with an inline end is inline, and a second
  end is an orphan" (`orphan`, the same text), and its across-paragraphs twin keeps `nested`. Eleven new shared
  cases cover the in-between states. A stray `{access end}` on a line of its own also leaves out the inline passage
  before it in its paragraph.
- 0.7.0 (Randal, 31 Dec 2026, on #203): **a marker may be broken across lines** (above; a blank line
  still ends it). Before, a line break inside a marker was a `syntax` problem, and the wording after that marker could
  be shown in the preview to every reader (copies, print, and export were refused). Now a marker that can't be read
  and has no quoted wording is left out with everything to its `{access end}` in the paragraph. `unclosed` problems
  carry a fix, `{ label, start, end, replace, was, form: 'close' }`, and a `mixed` one may too; an `order` problem carries
  `fixes` of form `order` (end the passage there, or take the marker out). A comma or semicolon after `{access` is a
  `near-miss`, as a colon is, and a typo's wording is left out to its `{access end}` in the paragraph. With nothing
  under an unclosed marker, the fix is "End it here", and `caret` says where in `replace` the wording goes; it never
  takes the comments' store into the passage. Changing a block of several cases in the dialog keeps each marker's form
  (`describePassage` gives each case its `form`, and `writeBlock` keeps it). Four new shared cases.

- 0.6.0 (additive, PR #106): a versions store may offer Recently deleted: `trash(id)`, `untrash(id)`, and
  `deleted()`, with `deletedAt` on what they return ([versions and save](versions-and-save.md), section 4). A store
  without them works as before.
- 0.6.0 (additive): boxes, `{box …}` … `{box end}`, with `window.DRAFT_BOXES` for a site's presets, and
  `{ref box:name}`, which reads as the box's title (`numberDocument` returns `boxes`; `documentNames` and `REF_NAMES`
  gain `box`). A page with no boxes is drawn as before.
- 0.6.0 (additive): comments, `{comment id:…}` … `{comment end | id:…}` and `{comment point | id:…}` in the text,
  with the threads as JSON in `{comment threads}` … `{comment end}` at its end (above). Never published: a host runs
  `stripComments` before rendering, as `renderArticle` does. A page with no comments is drawn as before. (The tag-language
  proposal, #132, reserved `comment:` as an option and proposed no comment tag; this adds the tag, with id-paired
  anchors, for Randal's decision.)
- 0.7.0 (additive, Google Docs import, #162): `++underline++` in the Markdown; a figure's `width:` may be a
  percentage (`width:17%`); an imported thread's resolver may be unknown (`by: "Unknown"`, `at: ""`, a system
  `actor`, `imported: true`); an import writes `[text](#slug)` for a link to a heading (the host's renderer gives
  headings those ids, as Python-Markdown's `toc` and GitHub do). A page without them is drawn as before.

- 0.6.0 (additive): live figures. A figure's first part may be `js:<name>`, a renderer the host
  registered, with its typed settings as options in the same tag; static drawings are stamped SVGs (above). The Figure
  block writes a `js:` source bare (before, a typed `js:name` would have been quoted, which no page relied on). Hosts
  register renderers with mountEditor's `figures.renderers` or `window.DraftFigures.register(name, renderer)`.
- 0.6.0 (additive): `{break wrap}`, stop wrapping, and the document setting `layout.clear_at` (default 2): a
  heading of that level or above after a floated figure or box gets `<div class="di-clear" aria-hidden="true"></div>`
  before it, and `{break wrap}` renders as the empty `<div class="di-break-wrap" aria-hidden="true"></div>`
  (no words or marker); hosts add `.di-break-wrap, .di-clear { clear: both; }`. A page without floats is drawn as before; one
  with a floated figure now stops wrapping at `#` and `##` headings, and one with a floated box no longer stops at
  `###` (set `clear_at: 3` for that).
- 0.6.0 (a fix): a `{box …}` opening line that Markdown reads as part of a quote or a list item (indented under
  an item, or a lazy continuation line) is text, with a note, instead of a box that splits the quote or list.
- 0.6.0 (additive, #149): the `page` group of document settings (paper size, margins,
  six header and footer templates, the first page, and page numbering), in the `document:` key, `DRAFT_DOCUMENT`, and
  the `document` option; and header and footer blocks in the text (`{header left|center|right}` … `{header end}`,
  `{footer …}` … `{footer end}`), their text drawn with `**strong**` and `*emphasis*`, and a block starting with an
  image laid out as a masthead; `page.section_first_page` and `{break section | first_page:…}` (with
  `data-di-first-page` on the marker). A page with none of these prints as before. One change of precedence for print:
  `pageSetup` (and so `printHTML`) now takes the document's `page.size` and margins over the host's `page` print
  option (before, the option won over a `page` group that wasn't yet a setting); `auto` and empty margins still leave
  it to the option.

- 0.7.0 (additive, Google Docs import round 3): a box style named in the import review becomes a preset, in
  `window.DRAFT_BOXES`'s shape, handed to the host by the `boxes` option's new `save(name, preset)`; with it, those
  boxes are written `{box name}`. `\[` and `\(` (Markdown escapes) mark a bracket a writer left as typed, which the
  citation finder skips. An import writes the file's headers and footers as header and footer blocks (no new syntax),
  and offers its paper and margins as `page` settings. Nothing an existing page holds reads differently.
- 0.7.0 (additive, Randal, 26 Dec 2026): aligned text, `{align left|center|right}` … `{align end}` (above,
  "Aligned text"), drawn as `<div class="di-align di-align-<side>">` … `</div>`, with `ALIGN_CSS`. A page without them
  is drawn as before; a host that doesn't know them should take the two lines out.

- 0.6.0 (a fix, stated more clearly): code is found by CommonMark's rules (above). Before, only ``` fences that
  closed were code, so headings and equations in `~~~` fences, in fences of four or more backticks, and in a fence
  never closed were numbered, and markers in them were drawn as blocks. The Cite block's pattern, the wrapped table's
  opening line, and the delimiter row run in linear time; they match exactly what they did.
- 0.6.0 (a fix, approved by Randal): footnote ids are unique. Two labels that make the same id (`[^a.b]` and
  `[^a-b]`) no longer share it: the note used first keeps it, later ones add `-2`, `-3`, … (above, "The Markdown").
- 0.7.0 (a fix): the Cite block reads a quoted value whole, as citation.inator's
  `markerKind` does. A marker with braces inside a quoted value now opens; one with a quote left open no longer
  does, so the block can't rewrite it (above, "Cite"). On text with no quote the pattern matches what it did.
- 0.7.0 (additive): aligned text, `{align left|center|right}` … `{align end}` (above, "Aligned text"); a
  writer changes a block's side in place (only the head word) or takes the block away, keeping its text.
- 0.7.0 (Randal, 26 Dec 2026: "No one except us is using centre. … Kill it."): `center` is the only spelling,
  in the align tag, a box's and a figure's `align:`, and header and footer blocks. `centre` was removed: draft's own
  docs, demos, and tests were its only users. A page that still says `centre` gets the usual handling of a value
  draft doesn't know: a box's `align:centre` is reported and not drawn, a figure keeps it as an option it doesn't
  know, `{align centre}` is a block with a side it doesn't know, and `{header centre}` is reported and kept as text.
  Nothing maps it to `center`. The classes are `di-box-align-center` and `fig align-center`.
- 0.7.0 (Randal, 26 Dec 2026: "All US spellings… we just should be consistent."): US spelling throughout, as
  with `centre`, and with no compatibility: draft's own docs, demos, and tests were the only users of each old spelling.
  A page or host that still uses one gets the usual handling of something draft doesn't know (reported or kept as
  written, never mapped). Removed:
  - a box's `colour:` option, and `colour` in a box preset (`boxes`, `DRAFT_BOXES`): `color` is the only spelling (it
    was read before as another name for `colour`). `{box | colour:sky}` keeps `colour:sky` as an option it doesn't
    know and draws no color; a preset with `colour` is reported ("has colour, which boxes don't read"). Its markup:
    `di-box-color-<name>`, `di-box-color-custom`, `data-di-box-color`, and `--di-box-color`.
  - `numbering.equations: labelled` in `document:` settings: the value is `labeled`. `labelled` is a value the setting
    doesn't take: noted, kept in the front matter as written, and otherwise treated as not set there.
  - `colour` in `people` and `actor` (above, "People"): `color` is the only spelling (both were read before).
  - the demo's `js:wave` renderer's `colour:` setting: `color:` (a renderer's settings are its own; this is the demo's).
  - Host-facing names: `COLOURS` → `COLORS` and `safeColour` → `safeColor` (box.js); `AVATAR_COLOURS` →
    `AVATAR_COLORS`, `colourIndex` → `colorIndex`, and `personOf`'s `colour` → `color` (people.js); `colourMap` →
    `colorMap` (history-panels.js); `LICENCES` → `LICENSES` and `licenceChoices` → `licenseChoices`
    (js-figure-dialog.js), and mountEditor's `figures.licences` → `figures.licenses`; `paginate`'s `cancelled` option
    → `canceled` and `paginate.CANCELLED` → `paginate.CANCELED`; `numberDocument`'s `unlabelled` → `unlabeled`;
    `wordCount`'s `maths` → `math`; the classes `di-licence-row`, `di-licence-button`, and `di-licence-menu` →
    `di-license-…`.
  - Not changed: a figure's `licence:` option. llm-infiltration reads and writes it (`src/js-figure.mjs`,
    `editor/app.js`, `editor/figures.mjs`, and its tests), so renaming it is Randal's cross-repository decision; until
    then the Figure dialog labels the field License and writes `licence:`.

- 0.7.0 (additive, proposed in the host seams pull request): host images
  (`images: { items, import, resolve }`, `editor.imageProblems()`, retained references such as `asset:abc` drawn only
  from the host's address, missing ones failing closed), the byline context (`context: { author }` for `{author}`
  when the front matter names no one), and read-only history (`versions: { store, readOnly: true }`). Above, "Host
  images", "Byline context", and "Read-only history". Web HTML export carrying no running headers or footers is
  stated as intended ("Headers and footers in the text"). Nothing a block reads or writes changes, and a host that
  passes none of them sees no change.

- 0.7.0 (additive, Randal, 30 Dec 2026): closing the editor. `file.close({ reason, text,
  savedSinceOpen })` with `file.context`, `file.doneLabel`, and `file.discard`; `editor.requestClose()`; the version
  reasons `before-discard` and `discard`. Above, "Closing the editor". A host that passes no `close` sees no change.

- 0.7.0 (additive, test.inator's #202): `mountEditor`'s `textLabel`, the editable text's
  accessible name (above, "The text pane's name"). Without it, the name is as before.
- 0.7.5 (a fix, Randal, 1 Jan 2027): `onRecords` is called before the text changes, and awaited. If it throws or
  rejects, the article isn't changed (above, "What the host keeps at save"). Before, the text changed first, whatever the
  host answered. A host whose `onRecords` reads the editor's text now sees it as it was before the import.
- 0.7.5 (additive, Randal, 1 Jan 2027): the `{heading}` token in a header or footer (above, "Page"). An earlier
  version shows it as written. `pageNumbers`'s result may carry `heading`, which `slotTexts` reads.
- 0.7.5 (additive, Randal, 1 Jan 2027): `orientation:` on a section break (above, "Breaks"). Without it a break is
  read, written, and drawn as before; an earlier version keeps it as written and prints every page the document's way. An
  imported Word or Google Docs file keeps the orientation of its sections this way.
- 0.7.5 (additive, Randal, 1 Jan 2027): `divider_width:`, `divider_style:`, `divider_color:`, and `balance:` on a
  section break with columns (above, "Breaks"). Without them a break is read, written, and drawn as before; an earlier
  version keeps them as written and draws the usual line and level columns.
- 0.7.5 (additive, Randal, 2 Jan 2027): a CSS color, in a box or a line between columns, may also use `hwb()`,
  `lab()`, `lch()`, `oklab()`, `oklch()`, or `color()`. An earlier version keeps such a value as written, and draws
  the usual color.
- 0.7.5 (additive, Randal, 1 Jan 2027): `gap:` and `divider:` on a section break with columns (above, "Breaks"). A
  break with neither is drawn byte for byte as before. An earlier reader still reads a break that has them as a section
  break, since an option it doesn't know is kept and ignored: it draws the columns with its own gap and no line.
- 0.7.0 (additive): spaces and line breaks (above): the characters U+00A0, U+2009, U+202F,
  U+00AD, and U+2011, passed through untouched; `{space}`, `{space N}`, and `{space Nem}`, each optionally with
  `nobreak`; and `{break line}`, `{break line N}`, `{break line Npt}`, and `{break line Nem}`, with `spacesToText`,
  `stripSpaces`, `lineBreakHTML`, and `LINE_BREAK_CSS` for hosts. `{break line}` was before a kind of break no one
  knew, drawn as a labeled marker ("Break: line"); no page used it. A page without these is drawn as before. (An
  unreleased draft had `{break space …}` for blank space; it is folded into `{break line …}`.)
- 0.7.5 (additive, Randal, 1 Jan 2027): landscape and custom paper. `page.orientation` (`portrait`, the default, or
  `landscape`), and `page.size: custom` with `page.width` and `page.height`. The `page` print option takes a custom size
  too. A page with none of these prints as before, and nothing is written until a writer chooses one. An earlier version
  keeps the new values as written and uses the automatic paper, upright. An import offers a file's landscape and other
  paper sizes, which it used to leave out.

- 0.7.0 (additive, Randal, 31 Dec 2026): `mountEditor`'s `sensitive`, names and topics to
  keep private ([above](#names-and-topics-to-keep-private-070)), and in the comments' store, `anonymity-ok`
  entries with no `text` or `copy`. A host that passes no list sees no change.
- 0.7.5: the Figure block keeps a tag's spacing and quotes as typed (above). Nothing new to read or render.

Additive only within 0.x where possible. A breaking change bumps the minor version and is listed in the roadmap.
- 0.8 (additive): suggested changes, `suggest` in a comment thread ([above](#suggested-changes-08-additive)). No new tag;
  `stripComments` takes them out as it does any comment.

## Page setup in another app (0.7.5)

Additive (docs.inator and test.inator). `createPageSetup` (`page-panel.js`, [page-setup.md](page-setup.md)) reads and gives
settings in the `page.*` shape above. It changes only what a person changes, leaves out a value that is the built-in one
unless the app's settings wrote it, and keeps every key it doesn't know. The app keeps the settings; draft stores nothing.
