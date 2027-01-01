# The site kit

One look for the inator projects' websites: a navy masthead with the logo, the name, and a line under it; menus; a
How to cite page and its mark; a footer; and page layouts for a front page, a gallery, and documents. Plain files, no
packages, and nothing inline, so a site keeps a strict Content Security Policy.

The kit knows nothing about the project it is in. Everything of the project's own is outside this folder.

| The kit (`site/kit/`, copied as it is) | The project's own |
|---|---|
| `build.mjs` writes the pages, and `checkSite` says what is wrong with them | `site/site.config.mjs`: name, line, logo, menus, footer, pages |
| `pages.mjs` draws the masthead, the footer, and the pages the kit writes itself; it runs in a browser too | Each picture, script, and style of its own |
| `masthead.css`, `kit.css`, `kit.js`: the masthead and footer's look, the pages' look, the menus and Copy buttons | `site/pages/`: each page's words, as HTML |
| `cite-mark.svg`: the How to cite mark, the same on every site | `site/mark.svg` and `site/icon.svg`: the logo, and the tab's icon |
| `doc-page.mjs`: a Markdown document as a page, for a local server | `CITATION.cff`: who, which version, when; How to cite is written from it |

## Take it to another project

1. Copy masthead.inator's `kit/` into the project as `site/kit/`.
2. Draw `site/mark.svg` (for a navy background, 64 by 64) and `site/icon.svg`.
3. Write `site/site.config.mjs`. masthead.inator's `example/` is a small one, and draft.inator's is a full one.
   Its `styles` names the project's own stylesheet, if any: `:root { --navy: #3b1f4a; }` there changes the masthead.
   [Try it](../try/) writes both files for you.
4. Write the pages' words in `site/pages/`. An address that starts with `@` starts at the site's root.
5. Run `node site/kit/build.mjs`, and commit what it writes.
6. In a test, assert that `checkSite(root)` finds nothing: pages out of date, dead links, pictures with no words, or
   anything inline.

`docs: true` in the config also writes `_layouts/default.html`, which GitHub Pages puts round every Markdown document
when Pages is set to build from a branch. A project whose Pages come from a workflow leaves it out.

`uses` in the config writes Built with: each project you use, who made it, its license, and its logo. `usedBy` in it
lists the projects that use yours.

## Only the masthead and footer

A project whose own script makes its pages can take just these, and keep its own stylesheet:

```js
import { masthead, footer, rooted } from './kit/pages.mjs';

const site = { kit: 'kit/', name: 'Kettle.inator', tagline: 'Boil it, pour it, blame it', mark: 'mark.svg',
  nav: [{ href: 'guide.html', label: 'Guide' }], cite: { page: 'cite.html' },
  about: [{ href: 'https://example.org/license', label: 'License' }] };
const top = rooted(masthead(site), '../');     // for a page one folder down; '' for one at the root
const bottom = rooted(footer(site), '../');
```

Put `top` first in `<body>`, `bottom` last, and an `id="main"` on `<main>`, which Skip to content goes to. Each page also
links `kit/masthead.css` and `kit/kit.js`. Take out the page's own rules for `header`, `nav`, and `footer`, or they
change these too. `citeBody(site, readCitation(text))` writes How to cite's words from `CITATION.cff`.

## Classes for the words

`wrap` keeps a section to the page's width. `hero`, `tldr`, `feature`, and `own` are the front page's sections; `cards`
is the gallery's grid; `lede` is an opening line; `button` and `button quiet` are links that act; `shot` is a
picture of the app; `narrow` is a page of reading.

The kit's home is [masthead.inator](https://github.com/randal-cox/masthead.inator). Change it there, then copy it to each
project, so the copies stay the same.
