# Try a pull request on your own computer

To see what a pull request does before it's merged, run its demos locally. You need a copy of the repository once
(`git clone https://github.com/evilgeniusofevil/draft.inator.git`). The first run checks for git and Node 22 and offers
to install what's missing (on a Mac, with Homebrew), always asking first.

## Each time

In the repository's folder, run:

```sh
./bin/serve 174
```

That's pull request #174. It fetches the pull request from GitHub and opens the page its description names, at
`http://localhost:4321/`. The terminal shows the pull request's number and title, then "What to look for:" with the
description's `## Try it` bullets, numbered so you can refer to one in chat ("2 doesn't happen"), then the address.
Text to paste into the page is on a line of its own, unwrapped, so you can copy it as it is.
Each bullet says what to do on that page, and what should happen. If the
description has none, it says so in one line. Otherwise it stays quiet unless something is wrong; add `-v` to see
each step. Only your computer can reach it. Every demo is that pull request's version; there's nothing
to build. Press Ctrl+C when you're done, and it switches back to the branch you started on.

It works after the pull request is merged too, when its branch has been deleted: GitHub keeps every pull request's
commits under its number.

Other forms:

- `./bin/serve 174 '/demo/editor/?sample=columns'`: open a page of your choosing instead.
- `./bin/serve feature/some-branch`: a branch by name. If it's gone from GitHub (usually merged), it shows main and
  says so.
- `./bin/serve`: the branch you're on.
- `./bin/serve -v 174` (or `--verbose`): also print each step, the folder it serves, and the branch it goes back to.

In zsh (the Mac's Terminal), put quotes around any page with a `?` in it, as above.

## Notes

- `./bin/setup` installs what the demos and tests need; `./bin/serve` runs it for you. `./bin/setup --dev` adds
  Chromium for the browser tests.
- The demo in Sveltia CMS keeps your changes in this browser for `localhost:4321`. Start fresh with Sveltia's
  Settings → Data Management → Erase All Data.
- Forgot to stop the last one? Run `./bin/serve 174` anyway: it stops the one still running for this folder, waits while
  that goes back to its branch, and takes its place. If some other program has port 4321, the next free port is used,
  and it says so. `PORT=4322 ./bin/serve 174` uses that port and no other.
- It won't switch away from changes you haven't committed. It says so and stops.
- Without the script: `git fetch origin pull/174/head`, `git switch --detach FETCH_HEAD`, then `npm run demo`.

How it works, and how to give another project the same thing: [serve-recipe.md](serve-recipe.md).
