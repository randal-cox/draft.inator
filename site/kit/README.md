# The site kit

One look for the inator projects' websites: a navy masthead with the logo, the name, and a line under it; menus; a
How to cite page and its mark; a footer; and page layouts for a front page, a gallery, and documents. Plain files, no
packages, and nothing inline, so a site keeps a strict Content Security Policy.

The kit knows nothing about the project it is in. Everything of the project's own is outside this folder.

| The kit (`site/kit/`, copied as it is) | The project's own |
|---|---|
| `build.mjs` writes the pages, and `checkSite` says what is wrong with them | `site/site.config.mjs`: name, line, logo, menus, footer, pages |
| `kit.css`, `kit.js`: the look, the menus, and the Copy buttons | `site/pages/`: each page's words, as HTML |
| `cite-mark.svg`: the How to cite mark, the same on every site | `site/mark.svg` and `site/icon.svg`: the logo, and the tab's icon |
| `doc-page.mjs`: a Markdown document as a page, for a local server | `CITATION.cff`: who, which version, when; How to cite is written from it |

## Take it to another project

1. Copy `site/kit/` into the project as `site/kit/`.
2. Draw `site/mark.svg` (for a navy background, 64 by 64) and `site/icon.svg`.
3. Write `site/site.config.mjs`. masthead.inator's `example/` is a small one, and draft.inator's is a full one.
4. Write the pages' words in `site/pages/`. An address that starts with `@` starts at the site's root.
5. Run `node site/kit/build.mjs`, and commit what it writes.
6. In a test, assert that `checkSite(root)` finds nothing: pages out of date, dead links, pictures with no words, or
   anything inline.

`docs: true` in the config also writes `_layouts/default.html`, which GitHub Pages puts round every Markdown document
when Pages is set to build from a branch. A project whose Pages come from a workflow leaves it out.

## Classes for the words

`wrap` keeps a section to the page's width. `hero`, `tldr`, `feature`, and `own` are the front page's sections; `cards`
is the gallery's grid; `lede` is an opening line; `button` and `button quiet` are links that act; `shot` is a
picture of the app; `narrow` is a page of reading.

The kit's home is [masthead.inator](https://github.com/randal-cox/masthead.inator). Change it there, then copy it to each
project, so the copies stay the same.
