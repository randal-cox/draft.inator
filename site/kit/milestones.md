# The list behind a Milestones page

Every site has a Milestones page. There are two ways to make one:

- **A list,** which is what this page is about. You keep the facts, and the kit draws them as a timeline. Every inator project uses the same
  format, `inator.product-history.v1`, so an app or another tool can read the same file.
- **A page of your own,** in `site/pages/milestones.html`. You write the HTML, and it looks however you make it look.

You don't have to type the list. `node site/kit/setup.mjs` has a Milestones step with a box for everything below.

## Where the file goes

| Your project | The file |
| --- | --- |
| already keeps a list for its own app | `information/milestones.json` |
| has only a website | `site/milestones.json` |

Keep one. If both are there, the setup page asks which is right. Then, in `site/site.json`, the page names the file, starting with `@`:

```json
{ "path": "milestones/index.html", "title": "Milestones", "description": "What is done, and what comes next.", "body": "@site/milestones.json" }
```

## One to copy

```json
{
  "schema": "inator.product-history.v1",
  "product": "Kettle",
  "updatedAt": "2027-01-02",
  "milestones": [
    {
      "id": "whistle",
      "title": "A whistle",
      "summary": "You hear when the water is ready.",
      "status": "active",
      "targetVersion": "0.2.0",
      "deliverables": [
        "A louder spout",
        { "label": "A way to turn it off", "state": "complete" }
      ]
    },
    {
      "id": "first",
      "title": "The first kettle",
      "summary": "It boils water.",
      "status": "released",
      "release": { "version": "0.1.0", "date": "2026-12-01" },
      "deliverables": ["A handle"]
    }
  ]
}
```

## The top of the file

| Name | Needed | What it is |
| --- | --- | --- |
| `schema` | yes | Always `inator.product-history.v1`. It says which format this is. |
| `product` | yes | Your project's name. |
| `updatedAt` | yes | The day the list last changed, as `2027-01-02`. The setup page writes it for you. |
| `milestones` | yes | The milestones, in any order. The page sorts them. |

## Each milestone

| Name | Needed | What it is |
| --- | --- | --- |
| `id` | yes | A short name that no other milestone has, such as `whistle`. Don't change it later: other files can point to it. |
| `title` | yes | What you call it. |
| `summary` | yes | One sentence on what it gives people. |
| `status` | yes | `active`, `next`, `later`, or `released`. The page calls them Now, Next, Later, and Released. |
| `deliverables` | yes | What is in it, as a list. It can be empty: `[]`. |
| `targetVersion` | no | The version you expect it in. Leave it out once it is released. |
| `release` | once released | The `version` it came out in, and the `date`, as `2026-12-01`. It can have a `title`, too. Only a released milestone has this. |

## Each thing in a milestone

Write a few words, such as `"A louder spout"`. To say how far along it is, write the words and a state:

| Name | Needed | What it is |
| --- | --- | --- |
| `label` | yes | The words. |
| `state` | no | `planned`, `active`, or `complete`. Left out, it is `complete` in a released milestone, and `planned` in any other. |
| `id` | no | A short name for it, if something else points to it. |

## What the page does with it

- Now is first, then Next, Later, and Released.
- In the first three, the lowest version is first. In Released, the newest is first.
- Each thing's state is in words, never only in color.

`node site/kit/build.mjs --check` says what is missing, misspelled, or not part of the format.
