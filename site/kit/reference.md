# The site kit, in full

For looking things up. To set up a project, [start here](README.md) instead: it is one command and a page that walks you through it.

| To do this | Run this in your project's folder |
|---|---|
| Draw the site and the README, then check them | `node site/kit/build.mjs` |
| [Check everything](#check-it), and change nothing | `node site/kit/build.mjs --check` |
| [Find what it is built with, and who uses it](#have-it-found-for-you) | `node site/kit/build.mjs --find ..` |
| [See what the licenses add up to](#let-the-kit-add-up-the-licenses) | `node site/kit/build.mjs --licenses` |
| Set it up, or change something, [on a page](README.md) | `node site/kit/setup.mjs` |
| Move older settings to the one file | `node site/kit/build.mjs --to-json` |

## Set it up by hand

The [setup page](README.md) does all of this for you. These are the same steps without it.

1. Copy masthead.inator's `kit/` into the project as `site/kit/`.
2. Draw `site/mark.svg` (for a navy background, 64 by 64) and `site/icon.svg`. Be sure the project has a `LICENSE`, and a
   `CITATION.cff` with who made it and, in `url`, the website's address.
3. Fill out [`site/site.json`](#the-settings). masthead.inator's `example/` is a small one that has everything.
   Its `styles` names the project's own stylesheet, if any: `:root { --navy: #3b1f4a; }` there changes the masthead.
   
4. Run `node site/kit/build.mjs --find ..` to [have the family tree found](#have-it-found-for-you), and fill in what it couldn't know.
5. Write the pages' words in `site/pages/`, with
   [what every site should have](#what-every-site-should-have), a Milestones page among them. An address that starts with `@` starts at the site's root.
6. Run `node site/kit/build.mjs`, and commit what it writes: the site, and the README's masthead and footer. If something is
   missing, it writes nothing and says what. Once it has written the site, it [checks it](#check-it), and says what to fix.
7. Last, run `node site/kit/build.mjs --check`. When it says "Nothing to fix", you are done. In your tests, assert that
   `checkSite(root)` finds nothing: it is the same check.

`"docs": true` in the settings also writes `_layouts/default.html`, which GitHub Pages puts round every Markdown document
when Pages is set to build from a branch. A project whose Pages come from a workflow leaves it out.

[`site/pedigree/`](#the-family-tree) makes the Pedigree page: the projects that use yours, and the ones it is built with.

## The settings

`site/site.json` is the one file to fill out. The builder draws everything else from it, and stops with a sentence for each
thing that is missing, misspelled, or goes nowhere.

```json
{
  "name": "Kettle.inator",
  "tagline": "Boil it, pour it, blame it",
  "mark": "site/mark.svg",
  "icon": "site/icon.svg",
  "nav": [
    { "label": "Try it", "href": "try/" },
    { "label": "Docs", "items": [{ "label": "Guide", "href": "guide/", "note": "How to boil water" }] }
  ],
  "cite": { "page": "site/cite.html" },
  "license": { "page": "site/license.html", "text": "LICENSE" },
  "footer": {
    "whatsNew": "news/",
    "milestones": "milestones/",
    "github": "https://github.com/you/kettle"
  },
  "readme": { "tldr": "Kettle.inator boils water, pours it, and says whose fault it was." },
  "pages": [
    { "path": "index.html", "home": true, "title": "Kettle.inator", "description": "Boils water.", "body": "home.html" },
    { "path": "milestones/index.html", "title": "Milestones", "description": "What comes next.", "body": "milestones.html" },
    { "path": "news/index.html", "title": "What’s new", "description": "Each release.", "body": "@CHANGELOG.md" }
  ]
}
```

| Setting | What goes in it |
|---|---|
| `name`, `tagline`, `mark`, `icon` | The project's name, the line under it, its logo, and the tab's picture. Always needed; the line can be `""`. |
| `nav` | The menus: each a label and an address, or a label and `items`. |
| `cite` | Where How to cite goes. `false` for an app that doesn't ask to be cited. `more` adds words of your own after it. |
| `license` | Where License goes, and the license's file. `say` is its first line, and `sums` [adds up the licenses](#let-the-kit-add-up-the-licenses). |
| `uses` | The family tree, in older settings. It has [a folder of its own](#the-family-tree) now. |
| `footer` | [The links at the foot of every page](#the-footer). |
| `readme` | [The README](#a-readme-that-gets-people-to-the-docs). Only `tldr` is needed. For none, `{ "omit": "why" }`. |
| `pages` | Each page with words of your own. `body` is its file in `site/pages/`: HTML, Markdown, or a `.mjs` file whose default export returns the HTML. With `@` in front, it starts at the top of your project, so `@CHANGELOG.md` draws [What’s new](#the-footer) from your list of changes. |
| `styles`, `docs`, `note`, `kit`, `home`, `navLabel` | Your own stylesheets; Markdown as pages; a line under the footer's links; where the kit is, if not `site/kit/`; and [two for apps](#application-headers). |

JSON has no comments, and no comma after the last thing in a list. A project that has to work its settings out with a script
can keep them in `site/site.config.mjs` instead, with `export default`. It is checked in the same way.

## The family tree

`site/pedigree/` has everything for the Pedigree page: `pedigree.json`, and the icons beside it. The page opens with the tree:
the descendants, which use yours, then yours, then its ancestors, which it is built with. Used by and Built with follow.

```json
{
  "page": "site/pedigree.html",
  "say": "Each project it is built with, and its license.",
  "descendants": [
    { "name": "Teapot.inator", "icon": "teapot.svg", "href": "https://example.org/teapot", "what": "A teapot, which waits for the kettle." }
  ],
  "ancestors": [
    { "name": "Ink", "icon": "ink.svg", "href": "https://example.org/ink", "by": "A. Maker", "version": "Version 2", "license": "MIT",
      "text": "vendor/ink/LICENSE", "ships": true, "what": "The part that writes.", "note": "Its pictures have a license of their own.",
      "uses": ["Water", { "name": "Soot", "href": "https://example.org/soot", "license": "ISC" }] },
    { "name": "Water", "href": "https://example.org/water", "by": "Rain", "version": "Version 1", "license": "MIT",
      "text": "vendor/water/LICENSE", "ships": true, "what": "The part that runs." }
  ]
}
```

- **Icons** are files in the folder. One named as its project is, such as `water.svg`, needs no `icon` line. `@site/mark.svg` is a
  picture from elsewhere in your site. An icon that belongs to nobody is pointed out.
- **`uses`** is what an ancestor uses in its turn: the name of another in the list, or one written out, with its own `uses` if
  it has any. The builder stops at a name it can't find, or a circle.
- **`note`** says something about its license, or gives a credit that its logo asks for.
- **`notices`,** beside `page`, is a file to write every license into, yours too, for people to put in their own app. The
  License page links it.

**How far back to go.** The tree draws as many generations as you write. Parents and grandparents are usually enough: what you
chose, and what it is made from. `--find` stops there. Descendants go one generation: the projects that use yours.

Licenses are different. Whatever goes out with yours counts, however far back it is. With [`sums`](#let-the-kit-add-up-the-licenses), you
are asked about anything in a `uses` whose kind of license no file here has. Two things you aren't asked about: a project that isn't in
the tree at all, and one with the same kind of license as another, which still has a notice of its own to keep. So list every project
that ships with yours in `ancestors`, with its license file, and name it in its parent's `uses`. `--find` says what each installed package
brings with it.

A long tree goes in columns by itself, as many as there is room for. So do Used by and Built with.

### Have it found for you

```bash
node site/kit/build.mjs --find ..
```

This reads your project and fills in `site/pedigree/`. It needs `site/site.json` first, if only with a name in it. Run it again whenever
something changes: it adds what isn't listed, and leaves what is.

- **Ancestors** come from `package.json` and what it installed, from folders named `vendor` or `third_party`, and from signs of
  Node.js and Jekyll. It reads each one's name, address, maker, version, and license, as far as its files say.
- **Descendants** come from your other projects' own lists. `..` is the folder they are in; leave it out to skip them. Only
  projects with a `site/site.json` are read. Nobody else's projects are looked for.
- **Icons** come along when a project has one in its own folder. For the rest, it says what name to save the official one by.

It never looks on the web, and runs nothing. It can't know what each project does for yours, so it
leaves that for you to write, if you like. Where it can't tell whether a project goes out with yours, the builder waits for your answer. **Take out any project that isn't public** before you do.

**What to list.** What goes out with yours, and the tools that someone needs to make or change it, such as Node.js. Give a tool
`"ships": false`: the tree says “Not in your copy”, and its license isn't added up. Leave out what
everyone has, such as a browser, an editor, or Git. “We use nothing” is almost never true, so say what you mean by it.

## Check it

`node site/kit/build.mjs --check` looks at everything and changes nothing. Each thing to fix is a sentence, with its file, and
the line where there is one:

- **The settings and the family tree:** anything missing, misspelled, or going nowhere.
- **Your HTML,** in `site/pages/`: a tag that is misspelled, unfinished, or never closed; a picture with no description; a link
  with no words; a box to fill in with no label; no main heading, or a level of heading skipped; two things with one `id`.
- **Your CSS:** a missing `;` or `}`; a name such as `--navy` that nothing sets; a file that isn't there.
- **Your colors,** in the light theme and the dark: words too close to the color behind them to read.
- **The pages:** a dead link, a script or a style written on the page, anything loaded from another site, and a page that is out of date.

It reads the files, and doesn't open a browser. So it can't say that a page looks right, that a property's name is spelled right,
or that words over a picture can be read. Open each page once, wide and at a phone's width.

## What every site should have

The builder checks [the footer](#the-footer). It can't check the rest for you, but every site that uses the kit should have
all of them. The front page may not fit a project with no public introduction, such as an app only its own users open: say
so in that project's README.

### A logo, a name, and a line under it

They are the first thing anyone sees, on every page, and the masthead looks best with all three:

- **A logo** (`mark`): one simple shape that is still clear at 50 pixels, on navy. Draw `icon` from the same shape, for the
  browser's tab. The kit expects both files.
- **A name** (`name`): written the same way everywhere, in the masthead, the README, and `CITATION.cff`.
- **A line under it** (`tagline`): a few words that say what the project is for, or what it stands for, short enough for one
  line on a phone. “Every claim. Every source.” is cite.inator's. Use the same line at the top of the README. It is the one
  of the three you can do without: write `"tagline": ""`.

### A front page that welcomes people

The logo leads to an introduction, not straight into the app. Someone who has never heard of the project should learn
from the first screen:

- who it is for, and what it helps them do, in their words;
- what it looks like in use, in a real picture of it;
- where to begin: one clear button that opens the working app. A gallery can be a second, quieter one.

Reasons to use it, and its parts one at a time, come further down. [Draft.inator's front
page](https://randal-cox.github.io/draft.inator/) is a good one to copy from. To start, in `site/pages/home.html`:

```html
<section class="hero">
  <div class="wrap">
    <div>
      <h1>Boil the water. Keep the kitchen.</h1>
      <p class="lede">Kettle.inator is for people who want tea and have been told to be careful.</p>
      <p class="go"><a class="button" href="@try/">Try it</a> <a class="button quiet" href="@gallery/">See the gallery</a></p>
    </div>
    <a class="shot" href="@try/"><img src="@site/shots/app.jpg" width="1280" height="800" alt="What the picture shows, in words."></a>
  </div>
</section>
```

If the app was the front page until now, keep its old addresses working, with whatever comes after the `?` and the `#`.

### Each project's own logo on Pedigree

Give every project in [`site/pedigree/`](#the-family-tree) its icon, where it has one:

- Use the project's official logo, and follow its rules for using it. Each logo links to its project's own site, which some
  rules ask for. If they also ask for a credit or a trademark notice, put it in `note`.
- Keep the file in `site/pedigree/`, never loaded from someone else's site. Write down where it came from.
- If a project has no logo, leave it without one. Don't draw one for it, or make a badge.

### A Milestones page

Say what is out now, what is under way, and what is planned, and keep the three apart, so nobody takes a plan for a promise
already kept. [The footer](#the-footer) links it. The easiest way is a list, which the kit draws as a timeline: in `pages`, make its
`body` `@site/milestones.json`. [The list behind a Milestones page](milestones.md) has one to copy, and what each part means.

A page of your own in `site/pages/`, or a roadmap the project already has, will do, too.

### What the licenses add up to

License should say, in plain words, what someone may do with the project **as it ships**, with everything in it, and what
they owe in return. The kit can [work out a first draft](#let-the-kit-add-up-the-licenses) for you. To write it yourself, put it in a file
of its own in `site/pages/`, and name that file in `license.summary`. The full license comes after it. `notices`, in
`pedigree.json`, gathers every notice into one file, and License links it.

- Cover each license that is really in what you ship. “Everything is MIT” is often not true.
- Where a project offers a choice of licenses, say which one you chose.
- Say which notices have to be kept, `NOTICE` files too, and where they are.
- It is a summary, not legal advice, and the full texts are what count. Say so on the page.

[Draft.inator's License page](https://randal-cox.github.io/draft.inator/site/license.html) is an example.

## A README that gets people to the docs

Most people meet a project on GitHub first, so the README has the site's own masthead, with its menus and How to cite, and the
footer's links at the end. The builder draws them from the settings the site already has. You write one thing, the TL;DR:

```json
"readme": { "tldr": "Kettle.inator boils water, pours it, and says whose fault it was." }
```

| Part | Where it comes from |
|---|---|
| The masthead | Your logo, name, line, colors, menus, and How to cite, at the size they are on the site, with a smaller one for phones. A menu that opens can't open there, so it goes to its first page. Many menus get a row of their own. |
| The buttons | The first three pages in your menus, and the website. To choose your own, give one to four in `buttons`, the docs first: `[{ "href": "docs/", "label": "Read the docs" }]`. Keep each to two or three short words: four long ones go onto two rows. |
| TL;DR | `tldr`: who it is for, and what it does for them, in two or three sentences. Markdown works. |
| The links at the end | [The footer](#the-footer), with the same links in the same order. |
| Everything between | Yours. Why to use it, a picture of it in use, and how to start are good next parts. |

The site's address comes from `url` in `CITATION.cff`, or from `readme.url`. To show a picture of your own under the masthead,
add `"banner": { "src": "site/shots/banner.jpg", "alt": "What it shows" }`.

The first time, everything in the README you have is kept, between the two parts. Take out what they replace, such as the old
title. After that, the builder changes only its own parts, which are between `masthead` comments, so leave those in.

GitHub takes the styling out of a README, so the masthead and the buttons are pictures, each a link with words for people who
can't see it. They are in `site/readme/`; to keep them somewhere else, set `folder`.

## Let the kit add up the licenses

With `sums` in `license`, the kit writes the License page's table: what someone can do, what they owe, and which license says
so. It works by rules, from the license files the settings already name. There is no language model in it, it looks nothing
up, and it doesn't guess: what it can't tell, it asks you.

```json
"license": { "page": "site/license.html", "text": "LICENSE", "sums": true }
```

The [setup page](README.md) turns it on for you, unless you have a `summary` of your own. Each ancestor in `site/pedigree/pedigree.json` says where its license is, and whether it goes out with yours:

```json
{ "name": "Ink", "license": "MIT", "text": "vendor/ink/LICENSE", "ships": true }
```

- **`ships`** says whether the project goes out with yours. A tool you only build with doesn't, and its license isn't added up.
- **`chosen`** says which license you take, where there is a choice.
- **`node site/kit/build.mjs --licenses`** shows what it found, what there is to decide, and the table so far.

The page isn't written until everything is decided. You are asked about:

- a license the kit doesn't know, or one whose words were changed, even by one word;
- anything else in a license file that reads like a condition;
- a project whose file doesn't match what the settings say;
- something a project uses in its turn, when no license file here has its license;
- two licenses that don't go together in one work, and one that can reach your whole work.

Read the words, decide, and write your answer. The report gives you the line to paste:

```json
"sums": { "decided": [
  { "about": "Ink: 3f9a1c22", "why": "A note to people who send in code. It asks nothing of anyone else." },
  { "about": "Paper: 90b2e7d1", "as": "BSD-2-Clause", "why": "The same license, with two words missing." },
  { "about": "Lamp: 77aa01fe", "why": "A license of its own.", "rows": [{ "can": "Sell the lamp", "answer": "No", "know": "Ask its maker." }] },
  { "about": "Ink: Apache-2.0", "leaveOut": true, "why": "That is for a part we don’t ship." }
] }
```

`why` is always needed, and the page shows it. `as` counts the words as a license the kit knows, `rows` adds rows of your own, and
`leaveOut` leaves out a license that was found. An answer is for exactly those words: if they change, you are asked again.

It knows MIT, ISC, 0BSD, BSD-2-Clause, BSD-3-Clause, Zlib, Unlicense, CC0-1.0, Apache-2.0, MPL-2.0, OFL-1.1, GPL-2.0, GPL-3.0,
AGPL-3.0, LGPL-2.1, and LGPL-3.0. `licenses.mjs` says where in each license every answer comes from. To add words of your own
after the table, use `summary` too. The table is a summary, not legal advice, and it says so.

## The footer

Every site's footer has the same links, in the same order, so that nobody has to hunt for them. The kit draws them from
named settings, and the builder writes nothing until each one is right.

| Link | Where it goes | Setting |
|---|---|---|
| What’s new | each release, and what changed in it | `footer.whatsNew` |
| **Milestones** | what is done, what is under way, and what is planned | `footer.milestones`, always needed |
| Pedigree | the page the kit writes from `site/pedigree/` | `page`, in `pedigree.json` |
| License | the page the kit writes from `license` | `license.page` |
| GitHub | the repository | `footer.github` |
| How to cite | in the masthead, not the footer, so it is linked once | `cite.page` |

```json
"footer": {
  "whatsNew": "CHANGELOG.html",
  "milestones": "milestones/",
  "github": "https://github.com/you/your-project"
}
```

**What's new can draw itself.** Keep your changes in `CHANGELOG.md`, and add a page whose `body` is `@CHANGELOG.md`, as in
[the settings](#the-settings) above. Links in it to your other files go to GitHub, or to their own pages if `docs` is on.

- **To leave one out, say why:** `"github": { "omit": "The code is not public." }`. The reason is for whoever reads the settings,
  and is never on the page. Milestones can't be left out.
- **A project with no `site/pedigree/`, `license`, or `cite`** sets `footer.pedigree`, `footer.license`, or `footer.cite` itself: an
  address, or why not. With `cite: false`, How to cite goes in the footer.
- **Links of your own** go last: `"more": [{ "href": "team/", "label": "Team" }]`.
- **The menus in the masthead are yours.** Nothing here limits them.

The builder stops when a link is missing or blank, when two go to the same place, when a setting's name is misspelled, and
when a page on your own site, or the part of it after `#`, isn't there. It doesn't open other people's sites, or look for
the part after `#` in a Markdown document. A Markdown document counts as a page only with `"docs": true`.

### Moving from `about`

The footer was once a free list named `about`. [Moving to this version](../moving.md) says how to change it.

## Only the masthead and footer

A project whose own script makes its pages can take just these, and keep its own stylesheet:

```js
import { masthead, footer, rooted } from './kit/pages.mjs';

const site = { kit: 'kit/', name: 'Kettle.inator', tagline: 'Boil it, pour it, blame it', mark: 'mark.svg',
  nav: [{ href: 'guide.html', label: 'Guide' }], cite: { page: 'cite.html' },
  license: { page: 'license.html' },
  footer: { whatsNew: 'news.html', milestones: 'milestones.html', pedigree: { omit: 'It uses nothing.' },
    github: 'https://github.com/you/kettle' } };
const top = rooted(masthead(site), '../');     // for a page one folder down; '' for one at the root
const bottom = rooted(footer(site), '../');
```

Put `top` first in `<body>`, `bottom` last, and an `id="main"` on `<main>`, which Skip to content goes to. Each page also
links `kit/masthead.css` and `kit/kit.js`. Take out the page's own rules for `header`, `nav`, and `footer`, or they
change these too. `citeBody(site, readCitation(text))` writes How to cite's words from `CITATION.cff`.

[The footer](#the-footer) has the same links here. `footer(site)` fails when one is missing, blank, or repeated. To find the
ones that go nowhere, run this in a test, once your pages are written:

```js
import { checkFooter } from './kit/build.mjs';
assert.deepEqual(checkFooter('the/folder/your/pages/are/in', site), []);
```

## Classes for the words

`wrap` keeps a section to the page's width. `hero`, `tldr`, `feature`, and `own` are the front page's sections; `cards`
is the gallery's grid; `lede` is an opening line; `button` and `button quiet` are links that act; `shot` is a
picture of the app; `narrow` is a page of reading.

The kit's home is [masthead.inator](https://github.com/randal-cox/masthead.inator). Change it there, then copy it to each
project, so the copies stay the same.

## What is in the kit

The kit knows nothing about the project it is in. Everything of the project's own is outside this folder.

| The kit (`site/kit/`, copied as it is) | The project's own |
|---|---|
| `build.mjs` writes the pages, and `checkSite` says what is wrong with them | `site/site.json`, [the one file you fill out](#the-settings): name, line, logo, menus, footer, pages |
| `pages.mjs` draws the masthead, the footer, and the pages the kit writes itself; it runs in a browser too | Each picture, script, and style of its own |
| `footer.mjs`: the footer's standard links, and what is wrong with a project's settings for them | `site/pages/milestones.html`: what is done, and what comes next |
| `licenses.mjs`: what the licenses add up to, for the License page | |
| `settings.mjs`: reads the settings, and says what is missing or misspelled | |
| `pedigree.mjs`, `find.mjs`: the family tree, and finding who is in it | `site/pedigree/`: [`pedigree.json` and the icons](#the-family-tree) |
| `check.mjs`: what is wrong in the HTML and CSS a project writes itself | |
| `readme.mjs`: the README's masthead and footer, and its pictures | `README.md`: everything between them |
| `masthead.css`, `kit.css`, `kit.js`: the masthead and footer's look, the pages' look, the menus and Copy buttons | `site/pages/`: each page's words, as HTML |
| `cite-mark.svg`: the How to cite mark, the same on every site | `site/mark.svg` and `site/icon.svg`: the logo, and the tab's icon |
| `setup.mjs`, `begin.mjs`, `menus.mjs`, and `setup.html`, `.css`, and `.js`: the setup page | |
| `milestones.mjs`: the Milestones page, from a list | `site/milestones.json`: [the list](milestones.md) |
| `license-*.txt`: the usual licenses, word for word, for the setup page to write | `LICENSE` |
| `doc-page.mjs`, `markdown.mjs`: a Markdown document as a page, for a local server | `CITATION.cff`: who, which version, when; How to cite is written from it |

## Application headers

Use `cite: false` when citation is not a primary application action. An empty
`nav` then omits the navigation region. `home` overrides the brand destination
(for example `'#main'` inside a dashboard); `navLabel` names a non-default
navigation region. Existing site settings keep their current output.

Applications may add their own controls inside the generated header and provide
a project stylesheet for compact spacing. Keep those controls outside the kit.
The renderer does not attach application actions or choose an app's active tab.
