# Build tools: cues, tags, and works

The Cite block runs in the writer's browser. Three jobs need the whole site instead, so they run in the site's build
(or by hand, or in a pull-request check):

| Command | What it does | When to run it |
|---|---|---|
| `draft-inator cues` | Checks that every marker's `cue:` is cite.inator's current description of the work, and finds markers still written with the old `note:` (`notes` still works as the command's name) | In every pull request (fails on a stale cue or an old `note:`); `--write` to fix |
| `draft-inator tags` | Totals the topics writers gave each work while citing it, plus a curator's additions and blocks | When you rebuild the citation records |
| `draft-inator works` | Writes `works.js`, the list of works the Cite block offers (`docs/data-contract.md`) | Whenever the citation cache changes; `--check` in pull requests |
| `draft-inator check` | Checks equations and cross-references: math that parses, `{ref …}` to labels that exist, no label twice | In every pull request |
| `draft-inator comments` | Lists comment threads in the content; fails if anything of a comment is in built HTML | After the site's build, in every pull request |

All three need Node 22 and nothing else: cite.inator's tools are vendored in `vendor/citation-inator/`.

## Before you start

You need two things from your site:

1. **A cite.inator cache**: the `citations.json` your site's build gives cite.inator (schema
   `citation-inator.cache.v1`). Every work a writer can cite is a record in it.
2. **Your content folders**: wherever your Markdown or HTML pages live. The tools read `.md`, `.markdown`, `.html`,
   `.htm`, and `.txt` files, skipping hidden folders and `node_modules`.

## Settings

The tools must use the **same citation style as your site's build**, or the notes they write won't match what the
editor writes. Put the settings in one file, `draft-inator.json`, next to your content:

```json
{
  "cache": "data/citations.json",
  "style": "chicago-author-date",
  "content": ["content"],
  "topics": "data/topics.json",
  "curation": "data/tag-curation.json",
  "works": "admin/draft-inator/works.js"
}
```

| Setting | Meaning |
|---|---|
| `cache` | The cite.inator cache |
| `style` | cite.inator's `citationStyle` (`default`, `apa`, `chicago-author-date`, `mla`, …). Use your build's |
| `keyword` | The site's citation keyword (cite.inator's `citationKeyword`), if it isn't `cite`. Set the same word as `DRAFT_CITATION_KEYWORD` in the editor |
| `noteContext` | `work` (the default): notes describe the work alone, as the editor does. `article`: notes include year letters ("Cox 1995a"); only for sites that don't use the Cite block |
| `content` | Folders (or files) to read |
| `topics` | Optional: the topics a citation can be tagged with, `[{ "id": "…", "label": "…" }]` |
| `curation` | Optional: per-work tag additions and blocks (below) |
| `works` | Where `works.js` goes |
| `mathMacros` | Optional: the site's LaTeX macros for `check`, as `{ "\\R": "\\mathbb{R}" }`; use the same ones as the editor |

Paths are relative to the settings file. Any setting can be given as a flag instead (`--cache`, `--style`, …), and
content folders as plain arguments; flags win over the file. The name and format of the site file are still open
(`docs/prd.md`, "One site file"); this JSON file may grow into it.

## Keep cues current: `draft-inator cues`

![The cues check in the build tools demo: a page's text, what the check reports, and the refreshed text with each change marked](images/notes-demo.png)

Try it in the [build tools demo](https://evilgeniusofevil.github.io/draft.inator/demo/tools.html).

```sh
npx draft-inator cues --config draft-inator.json
```

```
content/essays/ritual.md:5:38  note: → cue:
content/essays/ritual.md:4:89  add cue:"Turner 1969"
content/essays/ritual.md:5:38  cue:"Bell 1991" → cue:"Bell 1992"
content/essays/ritual.md  (citation-unresolved-placeholder local:smith-2003-rites)
1 marker field(s) still say note: (cite.inator 0.6 calls it cue:); 2 stale or missing cue(s). Run with --write to update them.
```

A cue is what cite.inator 0.6 calls the field that before 0.6 was `note:`; a marker still written with `note:` is
malformed in 0.6. The check exits with 1 when a cue is stale or missing, or a marker still says `note:`, so it can fail
a pull request. With `--write` it saves the updated files. It uses cite.inator's `migrateCitationCues`, then its
`annotateMarkers`, which:

- change only `cue:` options, and the name of an old `note:`; every other byte of the file is kept, `comment:`
  included;
- leaves code, links, and raw HTML in Markdown alone;
- leaves a citation of an unresolved work as it is and reports it (shown in parentheses). Those don't fail the check
  unless you add `--strict`.

A second `--write` changes nothing.

## Tag totals: `draft-inator tags`

When a writer tags a citation (`{cite bell-1992-ritual | tags:ritual-theory}`), that's one vote that the work is
about ritual theory. `tags` counts the votes per work and lets a curator overrule them:

```json
{
  "bell-1992-ritual": { "add": ["consent"], "block": ["attachment"] }
}
```

```sh
npx draft-inator tags --config draft-inator.json --out data/record-tags.json
```

`--out` writes `{ "<work id>": ["tag", …] }`, ready to become each record's `tags` in cite.inator. Without
`--out` it prints the full report: counts, what was added, and what was blocked. Anything a person should look at
(a tag that isn't one of your topics, curation for a work nobody has tagged, a work missing from the cache) is printed
as a `note:`. Nothing is dropped without one.

## The works list: `draft-inator works`

```sh
npx draft-inator works --config draft-inator.json
```

Writes `works.js` with `window.DRAFT_WORKS` (every record: its id, its note in your style, its title and year) and,
if you gave topics, `window.DRAFT_TOPICS`. One work per line, sorted by note, so a changed record is a one-line diff.

Works cite.inator can't describe yet still need a note, so an existing marker never opens with a blank. They get
the record's `citationText`, else its `original` text, else its id, and each is printed as a `note:`.

`--check` compares instead of writing, and exits with 1 if the file is out of date.

## Moving to one keyword: `draft-inator migrate`

cite.inator 0.5.1 reads one keyword per site, `cite` unless you choose another. Pages written with `{citation …}`
move with:

```sh
npx draft-inator migrate --config draft-inator.json            # lists what would change; exits 1 while any are left
npx draft-inator migrate --config draft-inator.json --write    # rewrites them
```

Only the keyword changes, byte for byte. Code (fenced and inline in Markdown; `code`, `pre`, `script`, and `style` in
HTML) is left alone. Two cases change more than the word, and both are reported:

- `{citation tags …}` was a citation of a work with the id `tags`; `tags` is a directive now, so it becomes
  `{cite local:tags …}`. The legacy `{endnotes}` becomes `{cite endnote}`.
- An old `{cite endnote}` (or `list`, `nocite`, `evidence`, `credit`, `tags`) in a page that still has old markers
  was the short form for a work with that id, and reads as the directive now. It can't be told apart, so it's never
  rewritten: each is printed as `check:` with its line and column, for a person to look at.

`--from` and `--to` name other keywords; `--to` defaults to the `keyword` setting. A second run changes nothing.

`migrate` also moves the old `note:` to `cue:` (cite.inator 0.6), with cite.inator's own `migrateCitationCues`: only the
field's name changes, and code, comments, and prose are left alone. It needs no citation cache. A marker it can't move
by itself is printed as `check:` for a person.

## Equations and cross-references: `draft-inator check`

```sh
npx draft-inator check --config draft-inator.json
```

Fails (exit 1) on math that doesn't parse, a `{ref …}` to a label that doesn't exist, or a label used twice, naming
the file, line, and column of each. Site macros can go in the settings as `mathMacros`.

## Comments never published: `draft-inator comments`

```sh
npx draft-inator comments content/          # each file's threads ("3 comments, 1 resolved") and their problems
npx draft-inator comments dist/             # built HTML: exit 1 if a comment tag, the threads, or the editor's marks are there
npx draft-inator comments --strict content/ # also exit 1 on comment problems (an anchor with no end, a store that isn't JSON)
```

A site's build takes comments out with `stripComments` (`src/editor/comments.js`) before rendering, as `renderArticle`
does; this checks that it did. From JavaScript, `assertNoComments(html, source)` also finds a message's words.

## In a pull-request check

```yaml
- run: npx draft-inator works --config draft-inator.json --check
- run: npx draft-inator cues --config draft-inator.json
- run: npx draft-inator check --config draft-inator.json
- run: npx draft-inator comments dist/     # after the build
```

## From JavaScript

Each command is a plain function: `checkNotes(settings, { write })` in `tools/notes.js`, `totalTags(settings)` in
`tools/tags.js`, `buildWorks(settings)` and `worksJs({ works, topics })` in `tools/works.js`. `settings` is the same
object as the file, with `cache` either a path or the cache itself.

`tools/core.js` holds the parts that need no file system (`noteEdits`, `tagTotals`, `worksFromCache`, `worksJs`).
It runs in a browser as well as Node; the live demos use it, so they show exactly what the commands do.

## Year letters

When one article cites two works by the same author in the same year, readers see them told apart with letters
("Cox 1995a", "Cox 1995b"); cite.inator's compiler does that. Notes don't carry the letters: they describe each
work alone ("Cox 1995"), exactly as `works.js` and the Cite block do, so saving in the editor never makes the check
fail. (This uses cite.inator's `noteContext: "work"`. Set `"noteContext": "article"` to get lettered notes, but
only if you don't use the Cite block.)
