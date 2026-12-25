# One tag language for the inator apps (proposal)

**Status: a proposal for Randal's decisions, 24 Dec 2026. Nothing here is built, and nothing here changes the
[data contract](data-contract.md) until Randal decides.** Questions are collected at the end, each with a
recommendation.

A curly-brace tag language shared by cite.inator, draft.inator, cms.inator, docs.inator, the contamination writing
desk, and the apps to come. It starts from Randal's direction (24 Dec 2026):

- Every tag is `{tag …}`: **the tag word comes first**, so parsing is never ambiguous.
- Block tags are `{tag …}` … `{tag otherwise}` … `{tag end}`. The opener is implicitly "start". Since `otherwise`
  implies case statements, blocks also take `{tag case: x}` … `{tag case: y}` … `{tag otherwise}` … `{tag end}`.
- Access control is `{access members}` … `{access otherwise}` … `{access end}`, with audiences such as `members`,
  `reviewers`, `public`, and `final` (not `{only …}` … `{end only}`).
- draft.inator is **aware** of tags it doesn't enforce. Enforcement comes from elsewhere (a host, docs.inator), as a
  host registers JavaScript figure renderers for `{figure js:<name> | …}`.

It ends with an audit of every tag in use today ([the table](#5-every-tag-in-use-today)) and a
[migration plan](#6-migration).

Contents: [principles](#1-principles) · [grammar](#2-the-formal-grammar) · [registry](#3-the-tag-registry) ·
[values](#4-substitution-tags-for-docsinator) · [every tag in use today](#5-every-tag-in-use-today) ·
[migration](#6-migration) · [questions for Randal](#7-open-questions-for-randal).

Words used here: a **tag** is one `{…}` (what the other documents call a marker or a directive); its **tag word** is
the first word; a tag's **head** is what follows the tag word up to the first `|`; its **options** are the
`key:value` pieces after that. A **block** is an opener line, its body, and an end line.

## 1. Principles

1. **Tag word first.** A tag is `{`, the tag word, then its arguments, then `}`. The tag word decides who reads the
   tag; nothing else does. The tag word is lowercase ASCII: a letter, then letters, digits, and hyphens (at most 32),
   optionally after a namespace and a colon (`kr:readings`, [below](#namespaces-for-host-tags)). `{Cite x}` is text,
   not a tag.
2. **One grammar for arguments.** After the tag word: the head (positional words), then options separated by `|`.
   An option is `key:value`, with no space before the colon. Several items in one tag (citations of several works)
   are separated by `;`. A value is bare (`align:right`) or quoted with double quotes (`caption:"A mask, 1910"`).
   Writers quote any value holding white space, `|`, `;`, `:`, `"`, `{`, `}`, or `\`, and any empty value
   (`reviewers:""`); readers accept a bare value with inner spaces, trimmed at its edges.
3. **One escaping rule.** A backslash before `"`, `\`, `|`, `;`, `{`, or `}` makes that character literal, inside a
   tag and (for `\{`, `\}`, and `\\`) in the text around it. Any other backslash is kept as written, both characters,
   so Markdown's own escapes (`\*`, `\[`) pass through. A whole tag inside a value (`caption:"see {ref fig:a}"`), and
   `$…$` maths, are opaque: their quotes, pipes, and braces are their own. Any other brace in a value is written
   escaped.
4. **Positional versus named.** The first piece of each item is its head and is always positional, even when it
   holds a colon (`{ref eq:sample}`, `{figure js:wave}`, `{cite doi:10.1371/x}`). Later pieces are options when they
   begin `key:`; otherwise they are positional flags (`isolated`). A tag with no head (`{table label:tab:a | …}`)
   says so in its registration (`head: 'none'`), and only then is its first piece read as an option.
5. **White space and line breaks.** Space, tabs, and single line breaks may appear anywhere white space may: after
   `{`, around the tag word, around `|` and `;`, after a colon, and before `}`. So a long tag may be written on
   several lines. **A blank line always ends a tag**: a tag never spans paragraphs, so one stray `{` can't swallow a
   page. A tag's registration may require one line (the Figure block does, because Sveltia finds blocks by line).
6. **Round-trip safety.** A reader keeps every tag's bytes. A writer changes only what it owns, and keeps unknown
   options **verbatim, in place, in order, with their exact spelling, quoting, and separators**; a second pass
   changes nothing. A tag nobody here knows is passed through untouched and flagged gently, never removed.
7. **Case.** Tag words, audiences, labels, and the shared tags' own option keys are lowercase. Option keys are
   compared exactly as written, so a host's parameter may be `N` (contamination's `N:4`) and is not the same as `n`.
8. **Code is never read.** Fenced code and code spans, found by CommonMark's rules (`src/editor/code.js`), hold
   text only: nothing in them is a tag, a block line, or a label. Neither is anything in an HTML comment
   (`<!-- … -->`), though a tag-like string there gets a gentle note (a host that doesn't strip comments could leak
   it).

The five-line version: tag word first, lowercase; `|` between options, `key:value`, `;` between items, `"…"` with
backslash escapes; the head is positional; tags may span lines but not a blank line; unknown tags and options are
kept byte for byte, and code is never read.

## 2. The formal grammar

EBNF (ISO 14977 style). `lower` is `a`–`z`, `letter` is `A`–`Z` or `a`–`z`, `digit` is `0`–`9`. `nl` is one line
break; a blank line is `nl`, optional spaces or tabs, `nl`.

### Inline tags

```ebnf
text-run   = { char | escape | tag | attribute } ;      (* outside code and HTML comments *)
escape     = "\" , ( "{" | "}" | "\" ) ;                (* a literal brace or backslash *)

tag        = "{" , [ ws ] , tag-word , [ ws1 , body ] , [ ws ] , "}" ;
tag-word   = [ word , ":" ] , word ;                    (* namespace, then name *)
word       = lower , { lower | digit | "-" } ;          (* at most 32 characters *)

body       = item , { [ ws ] , ";" , [ ws ] , item } ;
item       = piece , { [ ws ] , "|" , [ ws ] , piece } ;
piece      = option | positional ;
option     = key , ":" , [ ws ] , [ value ] ;           (* "key:" alone is an empty value; writers write key:"" *)
key        = letter , { letter | digit | "-" | "_" } ;
positional = value , { ws1 , value } ;                  (* head words; a comma list is one value: members, editors *)

value      = quoted | bare ;
quoted     = '"' , { qchar | vescape | tag | math } , '"' ;
bare       = bchar , { bchar | ws1 | vescape | tag | math } ;   (* trimmed; ends at an unescaped | ; or } *)
vescape    = "\" , char ;          (* \" \\ \| \; \{ \} decode to the character; any other is kept, both characters *)
qchar      = char - ( '"' | "\" | "{" ) ;
bchar      = char - ( "|" | ";" | "}" | "{" | '"' | "\" | white ) ;
math       = "$" , ... , "$" ;     (* Pandoc's rule: opens before a non-space, closes after one, not before a digit *)

ws         = white , { white } ;   (* space, tab, or nl, but never a blank line *)
ws1        = ws ;
```

Notes:

- The first piece of each item is positional (principle 4); whether a later piece is an option is decided by the
  `key ":"` at its start. The grammar is the same for every tag, so a tag nobody knows can still be split, shown, and
  kept.
- Nested tags may go as deep as the text likes; an implementation may stop at a depth of its choosing (at least 3)
  and must then treat the outer tag as text with a problem, never guess. (The Figure block's pattern goes two deep
  today.)
- An incomplete tag (no closing `}` before a blank line) is text, with a problem located by line and column, when
  its tag word is registered; when it isn't, it is just text.

### Block tags

A block is made of **block lines**: a tag alone on its line (up to three spaces before it, spaces or tabs after),
outside code, at the top level of the document (not inside a list item, block quote, or table cell; see
[question 7](#7-open-questions-for-randal)).

```ebnf
block          = opener-line , body , { case-line , body } , [ otherwise-line , body ] , end-line ;
opener-line    = indent , "{" , [ ws ] , W , [ ws1 , body-args ] , [ ws ] , "}" , trail ;
case-line      = indent , "{" , [ ws ] , W , ws1 , "case:" , [ ws ] , positional , { "|" , piece } , [ ws ] , "}" , trail ;
otherwise-line = indent , "{" , [ ws ] , W , ws1 , "otherwise" , [ ws ] , "}" , trail ;
end-line       = indent , "{" , [ ws ] , W , ws1 , "end" , [ ws ] , "}" , trail ;
indent         = [ " " ] , [ " " ] , [ " " ] ;
trail          = { " " | tab } , ( nl | end of text ) ;
body           = { line } ;   (* ordinary Markdown, and nested blocks *)
```

`W` is the same tag word on every line of one block. In every tag, `end` and `otherwise` as the whole head, and
`case:` at the start of the head, are **structural words**: no tag may use them as an ordinary head (cite.inator
would write a work whose id is `end` as `local:end`, as it already does for `local:list`).

**How blocks are found.** One pass over the block lines, with a stack:

1. A block line `{W …}` (not `case:`, `otherwise`, or `end`) is pushed as a possible opener.
2. `{W case: …}` and `{W otherwise}` attach to the nearest open `W`. With none open, they are orphans: kept as text,
   with a problem.
3. `{W end}` closes the nearest open `W`. Anything pushed after it and still open is popped: it was not an opener
   after all, but a standalone tag (see "unclosed", below). With no `W` open, `{W end}` is an orphan.
4. At the end of the text, everything still open is a standalone tag.

So whether `{W …}` opens a block is decided by the text itself, not by knowing `W`: `{break section}` on its own
line is a standalone tag because no `{break end}` follows it, and an unknown host's `{kr:aside}` … `{kr:aside end}`
is recognised as a block with no registration at all.

**Branches.** The opener's head is the first branch's condition: `{access members}` reads as "for members". A bare
opener (`{access}`) has no condition, and only blank lines may come before its first `case:`. A `case:` value may be
a comma list (`{access case: reviewers, editors}`). `{W otherwise}` is the last branch, at most once, after every
`case:`.

**Nesting.** Blocks of different tags nest freely, properly (a block closes before the block around it). A block of
the same tag inside itself is allowed only when the tag's registration says `nests: true`; `access` says false.
Lines that cross (`{a}` … `{b}` … `{a end}` … `{b end}`) resolve by the stack rule above: `{b}` becomes a standalone
tag and `{b end}` an orphan, both flagged.

**Unclosed blocks.** For a tag that is only ever a block (`kind: 'block'`, such as `table` or `access`), an opener
with no end is a problem, located at the opener. A renderer that enforces the tag **fails closed**: for `access`,
it shows the passage to no one rather than to everyone, and says why. draft.inator shows the problem and keeps the
text as it is. For an unknown tag, an unclosed opener is just a standalone tag.

### Labels

Labels stay **Pandoc's attribute form, `{#kind:name}`, after a displayed equation** (`$$ … $$ {#eq:sample-size}`),
and `label:kind:name` as an option inside a tag (`{figure … | label:fig:depth}`, `{table label:tab:themes | …}`).

```ebnf
attribute = "{#" , label , "}" ;          (* only right after $$…$$ today; after a heading later, if wanted *)
label     = word , ":" , lower-or-digit , { lower | digit | "-" | "_" } ;
```

This is the one form that doesn't start with a tag word, and it is still unambiguous: `#` can never begin a tag
word. Keeping it keeps Pandoc's reading of the same text (which draft's Word export and any Pandoc user rely on).
The alternative, `{label eq:sample-size}`, is [question 2](#7-open-questions-for-randal).

### Comments

No new comment syntax. Two kinds of comment already exist and stay:

- **`comment:` on any tag** (cite.inator 0.6 has it on citations): the writer's note in the source, never rendered,
  kept as written. The proposal reserves `comment:` on **every** tag, so no tag may give it another meaning.
- **HTML comments** in the Markdown (`<!-- … -->`), which renderers already drop. Tags inside one are not read.

Passages for curators or editors only are not comments: they are `{access curators}` … `{access end}` blocks, which
a host enforces.

## 3. The tag registry

Every tag word has one **owner**, the app that defines its meaning. Others may know it at one of two levels:

| Level | What the app does |
|---|---|
| **Enforced** | The owner (or a module it publishes) is loaded: the tag is validated and rendered |
| **Recognised** | The app knows the tag's schema: it shows a chip, a form generated from the schema, and schema problems, and keeps the tag; its meaning comes from elsewhere (a host's server, docs.inator's build) |
| **Unknown** | Passed through byte for byte, drawn as a plain chip ("not known here"), and noted gently; never an error, unless a check is asked to be strict |

| Tag word | Owner | Kind | draft.inator's level |
|---|---|---|---|
| `cite` (a site may configure another word) | cite.inator | inline | Enforced (cite.inator's vendored compiler and tools) |
| `figure` (image, or `js:<name>`) | draft.inator | line, one line | Enforced; a `js:` renderer comes from the host |
| `ref` | draft.inator | inline | Enforced |
| `break` | draft.inator | line | Enforced |
| `table` | draft.inator | block | Enforced |
| `access` | draft.inator (the grammar and choosing a copy); hosts enforce it for real readers | inline and block | Enforced for draft's own copies (preview, reviewer copy, export); a host such as cms.inator enforces it on its server |
| `value` | docs.inator | inline | Recognised; values resolved where draft can see them ([section 4](#4-substitution-tags-for-docsinator)) |
| `{#…}` (attribute) | draft.inator | after `$$…$$` | Enforced |
| `<ns>:<word>` | the host that registered `<ns>` | any | Recognised when the host gives a schema, else unknown |

**Reserved words**, which a site may not configure as its citation keyword and a host may not register bare: every
word above, the structural `case`, `otherwise`, and `end`, `label` and `comment`, and the old spellings still read
during migration (`citation`, `only`, `anonymous`, `pagination`, `pagebreak`, `endnotes`). Today cite.inator lets a
site choose `citationKeyword: 'ref'` (its own docs show `{ref endnote}`), which would collide with draft's
`{ref …}`; see the [cite.inator proposals](#proposals-for-citeinator-theandra).

### Registration

Two ways in, matching the data contract's split between data and code:

- **Recognised, from data:** a new optional global, `window.DRAFT_TAGS`, a list of schemas (plain JSON, no code), so a
  host or docs.inator can tell draft what its tags look like without shipping a renderer.
- **Enforced, from code:** `DraftTags.register(schema)` (the same pattern as `window.DraftFigures` on
  `feature/js-figures`), where the schema may add functions.

```js
DraftTags.register({
  name: 'kr:readings',              // the tag word, namespaced for a host
  owner: 'korazonresearch',
  kind: 'line',                     // 'inline' | 'line' | 'block' | ['inline', 'block']
  lines: 'any',                     // 'any' (default) | 'one' (Sveltia blocks)
  head: { args: 'words', label: 'Reading ids', pattern: '^[a-z0-9][a-z0-9-]*$' },  // 'none' | 'one' | 'words' | 'list'
  options: {                        // the types of js-figures' PARAM_TYPES, plus label, list, and markdown
    title: { type: 'string', label: 'Heading', required: false },
    sort:  { type: 'enum', choices: ['author', 'year'], default: 'author' }
  },
  openOptions: true,                // options it doesn't list are kept (always), and shown as "kept"
  nests: false,                     // blocks only: may it contain itself?
  chip:  tag => `${tag.head.length} readings`,                    // optional: the chip's words
  validate: (tag, ctx) => [],       // optional: problems, each { key, message }; enforced tags only
  render: (tag, ctx) => null,       // optional: HTML for the preview; null leaves the chip
  form: null                        // optional: a custom form; by default one is made from head and options
});
```

`tag`, as every function receives it, is the parse: `{ word, items: [{ head, options: [{ key, raw, value, quoted }] }],
raw, start, end }`, with every byte kept so it can be written back unchanged. One shared, pure module
(`src/editor/tags.js`, Node and browser alike) would read and write the grammar for every tag, as
`src/editor/js-figures.js` does for figures today.

### Namespaces for host tags

**Proposal: a host's own tags are written `{ns:word …}`**, where `ns` is a short name the host registers once
(`kr` for korazonresearch.org, `contam` for the contamination desk, `cms` for cms.inator). Bare tag words belong to
the shared registry above.

Why a colon prefix rather than `{x-contam …}`:

- It is the convention the language already uses for "this name belongs to that scheme": `js:wave`, `doi:10.…`,
  `local:bell-1992`, `eq:sample-size`, `fig:depth`. Readers already know how to read it.
- It says whose the tag is (`kr:`), so a collision between two hosts can't happen, and a tag can be traced to its
  owner. `x-` only says "not standard", and the web's experience with `X-` headers (RFC 6648) is that experimental
  names become standard and then can't be renamed.
- It can't be confused with an option: the colon is inside the tag word, before any white space, where no option can
  be. A shared tag that a host's tag grows into gets a bare name in the registry, and the host's old spelling is
  migrated like any other.

## 4. Substitution tags for docs.inator

**Proposal: `{value name}`**, an inline tag owned by docs.inator, for anything written once and shown in several
places: a title in APA form that appears twice, the authors, a date, "fill in my name here".

```
{value title}                                    the page's title
{value title | style:apa}                        formatted by the owner (docs.inator), here APA's sentence case
{value authors | style:apa}
{value author-name | hint:"Your name"}           a blank to fill: no value yet, so it shows the hint
{value funding-statement | required:yes}         docs.inator refuses to build until it has a value
```

- **Where values come from**, later winning, as the document settings' layers do: values docs.inator computes
  (`word-count`, `version`, `build-date`); the host's, through a new optional `window.DRAFT_VALUES` (site-wide and per
  collection, the shape of `DRAFT_DOCUMENT`); then the page's own front matter: first a `values:` key for
  page-specific constants, then a front matter key of the same name (`title`, `authors`). A name may be a dotted path
  into front matter (`{value document.words.fig}`).
- **What draft.inator does** (recognised, not enforced): the chip shows the value draft can see (from the front
  matter and `DRAFT_VALUES`), marked as substituted, or the hint, or "set by docs.inator" when it has neither. Its
  form edits the name and the options, never the value: the value is edited where it lives (the Details panel for
  front matter). Draft never writes a value into the text. `style:` and other options are kept and passed on; draft
  doesn't format (its preview may show the raw value with a note that the site formats it).
- **What docs.inator does** (enforced): resolves, formats, and fails on a `required:yes` value that is missing.
- Why `value` and not `var`: writers aren't programmers, `var` is jargon (and a JavaScript keyword, which makes
  searching the code noisy), and "value" says what appears in the page. See [question 9](#7-open-questions-for-randal).

## 5. Every tag in use today

Audited on 24 Dec 2026: draft.inator `main` at `c7d2428`, and the uncommitted work in the local worktrees of
`feature/js-figures` and `feature/anonymous` (neither branch is pushed yet); cite.inator `v0.6.2` (`2b214dc`, the
release draft vendors; its `main` is still at 0.5.1, `25ee2d8`); contamination `main` at `6483b87`;
korazonresearch `main` at `775a599`. cms.inator's repository has no commits yet, so its spelling is taken from
draft's [merging.md](merging.md), [document-settings.md](document-settings.md), demo, and tests, which quote it.

"Conforms" means the tag fits sections 1 and 2 as written. "Yes, loosely" means it fits but uses something the
proposal would narrow.

### draft.inator

| Current spelling | Conforms | Proposed spelling | Migration |
|---|---|---|---|
| `{figure /uploads/a.jpg \| alt:"…" \| caption:"…" \| label:fig:a}` | Yes (one line, as Sveltia needs) | Unchanged | None |
| `{figure js:wave \| amplitude:.60 \| …}` (`feature/js-figures`) | Yes: `js:` is a positional head; settings are options | Unchanged | None; it is the model for "registered elsewhere, known here" |
| `{ref eq:sample-size}` | Yes | Unchanged | None |
| `{break page}`, `{break column}`, `{break section \| start:odd \| columns:2}` | Yes (one line) | Unchanged | None |
| `{table label:tab:a \| title:"…"}` … `{/table}` | Opener yes (registered `head: 'none'`); **closer no**: `/table` isn't a tag word | `{table …}` … `{table end}` | Read both; write `{table end}` once hosts read it; `draft-inator migrate --tags` |
| `$$ … $$ {#eq:sample-size}` | An exception (attribute, not a tag word) | Unchanged ([question 2](#7-open-questions-for-randal)) | None, or `{label eq:…}` if Randal prefers |
| `{only public:"…" \| review:"…"}`, inline (`feature/anonymous`) | Yes in form; wrong word | `{access public:"…" \| reviewers:"…"}` (and `otherwise:"…"`) | The branch is in progress: rename before it merges, so no page uses `only` |
| `{only members, editors}` … `{otherwise}` … `{/only}` (`feature/anonymous`) | Opener yes in form; **`{otherwise}` and `{/only}` no** | `{access members, editors}` … `{access otherwise}` … `{access end}` | As above; the branch already reads `{anonymous …}` as an old spelling and should read these too |
| The Cite block's `{cite …}` | See cite.inator | | |
| `[^1]`, `^sup^`, `~sub~`, `$…$` | Not tags (Pandoc's Markdown) | Unchanged | None |

### cms.inator

| Current spelling | Conforms | Proposed spelling | Migration |
|---|---|---|---|
| `{only members}`, `{only members, editors}` | Yes in form; wrong word | `{access members}`, `{access members, editors}` | Read both, flag the old; migrate on a confirmed step |
| `{otherwise}` | **No**: the tag word isn't the block's | `{access otherwise}` | As above |
| `{end only}` | **No**: `end` isn't the tag word (Randal: "a mistake") | `{access end}` | As above |

draft's merge tests and demo (`test/merge.test.js`, `test/merge-view.test.js`, `demo/editor/simulate.mjs`,
`demo/editor/sample-members.md`) use cms's spelling and would move with it.

### contamination

| Current spelling | Conforms | Proposed spelling | Migration |
|---|---|---|---|
| `{anonymous public:"Our" \| review:"One"}` | Form yes; wrong word, **JSON quoting** (`\n`, `\u…` decoded), and space allowed before `:` (`review : "…"`) | `{access public:"Our" \| reviewers:"One"}` | Migration decodes JSON escapes other than `\"` and `\\` (a `\n` becomes a line break, written in the value), and moves `review` to `reviewers` |
| `<!-- reviewer:omit -->` comments (older versions) | Not tags | `{access public}` … `{access end}` | Left in old versions; new text uses `{access …}` |
| `{figure js:contamination \| chart:difference \| N:4 \| …}` | Yes (option keys are case-sensitive) | Unchanged | None |
| `{pagination break}` (proposed, not built) | In form, but no such tag | `{break page}` | None: never built; draft already has `{break page}` |
| `{js_figure …}` (rejected by the desk already) | No (underscore) | `{figure js:… \| …}` | Already done |
| `{cite …}`, `{ref …}`, `{#eq:…}` | As above | | |

### korazonresearch.org (rendered by its own Python build)

| Current spelling | Conforms | Proposed spelling | Migration |
|---|---|---|---|
| `{readings tomasello19 hrdy09}` | Yes in form; a bare word a host shouldn't own | `{kr:readings tomasello19 hrdy09}` | KR's build reads both; migrate when KR's topics move to draft's editor (meanwhile draft passes it through unchanged) |
| `{note site.some-key \| Its label}` | Yes, loosely: the label is a positional piece after `\|` | `{kr:note site.some-key \| label:"Its label"}` | As above |
| `{consent-table 1}` | Yes in form; host word bare | `{kr:consent-table 1}` | As above |
| `{citation …}` (in KR's process notes only) | Old keyword | `{cite …}` | Already migrated in content |

### cite.inator

| Current spelling | Conforms | Proposed spelling | Migration |
|---|---|---|---|
| `{cite id \| locator:12 \| cue:"…"; id2 \| …}` | Yes | Unchanged | None |
| `{cite id locator:12 cue:"…"}` (options separated by spaces alone; 0.5.1) | **No**: the proposal separates options with `\|` | `{cite id \| locator:12 \| cue:"…"}` | Read forever as cite's legacy; draft keeps the separators a marker has (as now) and writes pipes |
| `{cite id \| see the note}`: a bare piece after `\|` is fallback words (`hint`) | Yes, loosely | A named option (`fallback:"…"`), if cite wants one | For Theandra |
| `{cite id \| isolated}` | Yes (a positional flag) | Unchanged | None |
| `{cite endnote \| heading:"…" \| level:2 \| scope:since-last}` | Yes (a verb as head, like `{break page}`) | Unchanged | None |
| `{cite list a; b \| sort:author \| filters:true}`, `{cite nocite a; b}` | Yes | Unchanged | None |
| `{cite tags id \| methods:"Methods"}` | Yes (option keys are the writer's topic ids: open options) | Unchanged | None |
| `{cite evidence}`, `{cite credit}` | Yes | Unchanged | None |
| `comment:"…"` | Yes | Reserved on every tag | None |
| `note:` (before 0.6), `unresolved:` (0.5.1) | Old options | `cue:` and `comment:` | Done (`draft-inator cues --write`) |
| `{endnotes}` (before 0.5.1) | No (no tag word of cite's) | `{cite endnote}` | Done in 0.5.1 |
| `{citation …}` (default before 0.5.1) | Old keyword | `{cite …}` | Done (`draft-inator migrate`) |
| A configurable keyword, including `ref` | Conforms, but can collide | Reserved words refused | For Theandra |
| A marker ends at the first unquoted `}` | Differs: the proposal balances nested tags | Balanced braces | For Theandra (low priority) |

### Proposals for cite.inator (Theandra)

Each would go as an issue labelled `cite.inator`, with an example and acceptance criteria, once Randal decides. None
is urgent; cite.inator is already the closest to the proposal.

1. **Separators.** Keep reading space-separated options, but write pipes (its own writers mostly do) and document
   pipes as the canonical form. Acceptance: `formatRecordId`, `annotateMarkers`, and the importer's writer emit `|`.
2. **Reserved keywords.** Refuse a `citationKeyword` that is a reserved word (`ref`, `figure`, `break`, `table`,
   `access`, `value`, …), with a clear error. Acceptance: `validateKeyword('ref')` throws.
3. **Structural words.** Write a work whose id is `end`, `otherwise`, or `case` as `local:…`, as for `list`.
4. **Balanced braces.** Let a marker hold a whole nested tag outside quotes (`prefix:see {ref eq:a}`), as draft's
   figures do. Low priority.
5. **Fallback words** as a named option, if a bare piece after `|` is still wanted.

## 6. Migration

The rule is: **readers accept old spellings, with a gentle note; writers write new ones; and nothing is rewritten
except by a deliberate, confirmed step.**

**The conflict with round-trip safety.** CLAUDE.md requires that reading tags and writing them back changes nothing
but the fields a block owns. Moving `{end only}` to `{access end}` changes bytes no block owns, so it must never
happen as a side effect of opening or saving a page. A migration is a separate act, with its own tests:

1. **A command, dry by default:** `draft-inator migrate --tags` lists every old spelling it would change, by file,
   line, and column, with a diff; `--write` applies it. This follows `draft-inator migrate` for the citation keyword
   and `cues --write` for `note:`.
2. **In the editor:** a note on each old spelling ("written the old way; update?") and one action, "Update old tag
   spellings", that shows every change for the writer to confirm, applies them as one step, and can be undone in one.
3. **Through a dialog:** editing one tag in its dialog is a deliberate change to that tag, so the dialog writes the
   new spelling, and says so before Save ("will be saved as `{access …}`"). A block's opener, branches, and end move
   together.
4. **Tests** for every migration: it changes only the old spellings' bytes (the diff is limited to those spans); a
   second run changes nothing; and round-trip safety holds on the result.

**The order**, so no host ever meets a spelling it can't read:

1. Randal decides; the decisions are recorded here and, as additive changes, in the data contract.
2. draft publishes the shared reader (`src/editor/tags.js`) and teaches its readers both spellings: `{table end}` and
   `{/table}`; `{access …}` with `{only …}`, `{otherwise}`, `{end only}`, `{/only}`, and `{anonymous …}`.
3. Hosts' renderers read the new spellings (KR's build, cms.inator's server, the contamination desk), using the
   shared module or their own.
4. Only then does draft **write** new spellings (a breaking change for a host that skipped step 3, listed in the
   data contract and the roadmap).
5. Hosts run `migrate --tags` on their content, each as its own reviewed pull request.
6. Old spellings stay readable through 0.x, always with the note; removal is decided at 1.0 ([question
   11](#7-open-questions-for-randal)).

`feature/anonymous` hasn't merged, so `{only …}` and `{/only}` can be renamed to `{access …}` before any page uses
them; only cms.inator's and contamination's existing text needs migrating.

## 7. Open questions for Randal

1. **Namespaces for host tags: `{kr:readings}` or `{x-kr-readings}`?** Recommend `{kr:readings}`: the prefix
   convention the language already uses (`js:`, `doi:`, `local:`), it names the owner, and it can't be confused with
   an option.
2. **Labels: keep `{#eq:name}`, or make it a tag, `{label eq:name}`?** Recommend keeping `{#eq:name}` as the one
   attribute form: it is Pandoc's, so exports and Pandoc users read it, and `#` can never start a tag word.
3. **Space-separated options (cite.inator 0.5.1): bless them, or only tolerate them in cite?** Recommend: canonical
   is `|` everywhere; cite's space-separated form is read as cite's legacy and never written by draft. Blessing it
   for every tag makes bare values with spaces ambiguous (`caption:see p:12`).
4. **Audience names: `reviewers` or `review`?** The desk and `feature/anonymous` use `review`; your list says
   `reviewers`. Recommend `reviewers` (plural, like `members`), with `review` read as an old spelling. And what does
   `final` mean: the version of record, shown once a paper is accepted? Recommend defining it so in the registry.
5. **The inline form of `access`:** `{access public:"…" | reviewers:"…" | otherwise:"…"}`, the first audience the
   reader is in winning? Recommend yes, as `feature/anonymous` reads `{only …}` today.
6. **Same-tag nesting:** forbidden for `access`, allowed per tag by registration? Recommend yes; a nested audience
   is clearer written as `case:` branches.
7. **Block lines only at the top level** (not in a list item, block quote, or table cell) for now? Recommend yes;
   lifting it later is additive.
8. **Multi-line tags everywhere** (cite and the desk allow them; draft's figure, break, ref, and table lines don't)?
   Recommend the grammar allows them for every tag, a blank line always ends a tag, and a registration may require one
   line (Figure, for Sveltia).
9. **`{value …}` or `{var …}`, and its sources** (docs.inator's computed values, then `DRAFT_VALUES`, then the
   front matter's `values:`, then a front matter key)? Recommend `{value …}` in that order; draft shows values it can
   see, marked, and never writes them into the text.
10. **Comments:** reserve `comment:` on every tag, and add no comment tag? Recommend yes; curator-only passages are
    `{access curators}` blocks.
11. **How long are old spellings read?** Recommend through 0.x with a note every time; decide removal at 1.0.
12. **Dialogs and old spellings:** a dialog edit writes the new spelling (and says so), while plain saves never
    rewrite? Recommend yes (the same as the Cite block moving `note:` to `cue:`, but only when the writer edits that
    tag).
13. **KR's bare host tags** (`{readings}`, `{note}`, `{consent-table}`): migrate to `kr:` or grandfather them?
    Recommend migrating when KR's topic pages move to draft's editor; until then draft passes them through, which
    works today.
14. **Unknown tags:** how loud? Recommend a neutral chip and a note in Tidy view, never a warning; `draft-inator
    check --strict` may fail on them.
15. **Where the spec lives:** in this repository (draft owns the shared tags and the reader module), with cite.inator
    linking to it? Recommend yes; a change to it is a data-contract change, so it is yours to merge.
