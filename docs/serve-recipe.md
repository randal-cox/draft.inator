# The serve recipe: one command to try any pull request

How draft.inator lets a person try a pull request with `./bin/serve <number>`, written so another project can copy
it. Korazon Research adopted it in its own pull request #40.

## What the person does

They clone the repository once. After that, for any pull request:

```sh
./bin/serve 174
```

A browser opens on the page that shows the change, and the terminal lists what to look for there. When they're done, Ctrl+C puts their copy back where it was. They
never need to know a branch name, a build command, or a URL.

## The pieces

Three small files, with no dependencies beyond git, bash, and the project's own runtime:

| File | Job |
|---|---|
| `bin/setup` | Checks for what's needed (here git and Node 22). On a Mac it offers to install anything missing with Homebrew, and Homebrew itself if needed. It always asks first and installs nothing silently. On Linux and Windows it says what to install. Safe to run again. |
| `bin/serve` | Fetches the pull request or branch, switches to it, runs `bin/setup`, starts the server, opens the page, and switches back on exit. |
| `scripts/serve.js` | A tiny static server (plain Node) that serves the repository the way the real host does, on `127.0.0.1` only. A project with a build step runs its build here instead. |

## The convention that makes it work

Every pull request description has a `## Try it` section naming the page to open and saying what to check:

```text
## Try it
Try page: /demo/editor/?sample=columns
- Look for the View row under the toolbar.
- Click Focus, and check that the toolbar and status line hide.
```

`bin/serve` reads it from GitHub's API, opens the `Try page:` (the line is read wherever it is in the description),
and, just before the server starts, prints the bullets under `## Try it` (or `## What to look for`) in the terminal,
numbered 1., 2., … (so a reviewer can say "3 looks wrong" in chat), wrapped to its width with each wrapped line
indented to the bullet's text (from 10 on, the numbers are right-aligned so the text keeps one column), with Markdown
emphasis and backticks taken out. The pull request template carries the section,
so authors (human or agent) fill it in. Without a `Try page:` line it opens the project's front page; without bullets
it prints one line saying the pull request doesn't list what to look for. A whole run looks like this:

```text
#203 Access follow-ups: leak fixes, dialog focus, and #195, #196, #197 (595572f)

What to look for:
  1. In the Access bar over the preview, pick Audience: Reviewer and open both
     disclosures under its note: …
  2. Delete every {access …} passage: the Access bar hides.

http://localhost:4321/demo/editor/?sample=access   (Ctrl+C to stop)
```

## Design rules (each one is there because something went wrong without it)

- **Fetch by number, from `pull/N/head`.** GitHub keeps every pull request's commits there for good, so a merged pull
  request whose branch was deleted can still be tried. Asking for a deleted branch by name says so and shows main.
- **Run from a copy.** The script copies itself, `bin/setup`, and the server to a temporary folder before switching
  branches, because an old branch may not have them, or may have older versions.
- **Always go back.** A trap on exit switches back to the branch the person started on, even after Ctrl+C or an
  error, so they're never left stranded on a detached pull request.
- **Never touch unsaved work.** If there are uncommitted changes, it stops and says how to put them aside.
- **Ask before installing.** Every install is a yes-or-no question, and "no" (or no one there to answer) means no.
- **Only this repository.** A pull request from a fork is someone else's code, so don't run it this way. Korazon
  Research's version checks and refuses those; draft's says so in its usage notes.
- **Local only.** The server listens on `127.0.0.1`, refuses paths outside the repository, and never serves `.git`.
- **Say only what matters.** A run prints what is shown, what to look for, and the address; a clean Ctrl+C prints
  nothing. Problems and warnings still print, briefly: uncommitted changes, a branch gone from GitHub (so it shows
  main), GitHub out of reach, something setup needs. `-v` (or `--verbose`) brings back a line per step ("Fetching pull
  request #174 from GitHub…", "Back on main."). Any command it suggests is copy-pasteable in zsh: URLs with `?` come
  out quoted.
- **Private repositories:** the description is read with `gh api` (signed in once with `gh auth login`) before
  falling back to an unsigned request, which only works for public repositories.

## Adopting it in another project

1. Copy `bin/setup`, `bin/serve`, and `scripts/serve.js` from draft.inator.
2. In `bin/serve`, change the repository name in the API address, the default page, and the port.
   In `scripts/serve.js`, change `FIRST` (the first port it tries) and the `app` name, in both places. A server only
   ever stops one for its own folder.
3. In `bin/setup`, list what your project needs. In `scripts/serve.js` (or instead of it), run your build and serve
   the result.
4. Add a `## Try it` section to `.github/pull_request_template.md`: a `Try page: /` line and a few "Look for …"
   bullets, with one line saying what they're for.
5. Tell your agents: every pull request description has a `## Try it` section naming the page that shows the change
   and, in a few plain bullets, what to do there and what should happen.
6. Try it on a merged pull request, an open one, a branch name, and no argument.

## What's next

A small Mac app that a trusted agent can poke to open a pull request's page and its list of what to look at, so the
person doesn't even type the number. That needs the agent running on the same Mac, and it's on the roadmap for
when the agents move there.
