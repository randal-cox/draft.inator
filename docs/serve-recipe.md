# The serve recipe: one command to try any pull request

How draft.inator lets a person try a pull request with `./bin/serve <number>`, written so another project can copy
it. Korazon Research adopted it in its own pull request #40.

## What the person does

They clone the repository once. After that, for any pull request:

```sh
./bin/serve 174
```

A browser opens on the page that shows the change. When they're done, Ctrl+C puts their copy back where it was. They
never need to know a branch name, a build command, or a URL.

## The pieces

Three small files, with no dependencies beyond git, bash, and the project's own runtime:

| File | Job |
|---|---|
| `bin/setup` | Checks for what's needed (here git and Node 22). On a Mac it offers to install anything missing with Homebrew, and Homebrew itself if needed. It always asks first and installs nothing silently. On Linux and Windows it says what to install. Safe to run again. |
| `bin/serve` | Fetches the pull request or branch, switches to it, runs `bin/setup`, starts the server, opens the page, and switches back on exit. |
| `scripts/serve.js` | A tiny static server (plain Node) that serves the repository the way the real host does, on `127.0.0.1` only. A project with a build step runs its build here instead. |

## The convention that makes it work

Every pull request description has a line naming the page to open:

```text
Try page: /demo/editor/?sample=columns
```

`bin/serve` reads it from GitHub's API and opens that page. The pull request template carries the line, so authors
(human or agent) fill it in. Without the line, it opens the project's front page and says so.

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
- **Speak plainly.** Each step prints one short line ("Fetching pull request #174 from GitHub…", "Back on main."),
  and any command it suggests is copy-pasteable in zsh: URLs with `?` come out quoted.
- **Private repositories:** the description is read with `gh api` (signed in once with `gh auth login`) before
  falling back to an unsigned request, which only works for public repositories.

## Adopting it in another project

1. Copy `bin/setup`, `bin/serve`, and `scripts/serve.js` from draft.inator.
2. In `bin/serve`, change the repository name in the API address, the default page, and the port.
3. In `bin/setup`, list what your project needs. In `scripts/serve.js` (or instead of it), run your build and serve
   the result.
4. Add `Try page: /` to `.github/pull_request_template.md`, with one line saying what it's for.
5. Tell your agents: every pull request description ends with a `Try page:` line naming the page that shows the
   change.
6. Try it on a merged pull request, an open one, a branch name, and no argument.

## What's next

A small Mac app that a trusted agent can poke to open a pull request's page and a short list of what to look at, so
the person doesn't even type the number. That needs the agent running on the same Mac, and it's on the roadmap for
when the agents move there.
