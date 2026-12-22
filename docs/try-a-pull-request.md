# Try a pull request on your own computer

To see what a pull request does before it's merged, run its demos locally. You need a copy of the repository once
(`git clone https://github.com/randal-cox/draft.inator.git`). The first run checks for git and Node 22 and offers
to install what's missing (on a Mac, with Homebrew), always asking first.

## Each time

In the repository's folder, run:

```sh
./bin/serve <branch> [page]
```

For example, `./bin/serve feature/equation-dialog-2 '/demo/editor/?sample=equations'`. It fetches the branch,
switches to it, and opens the page in your default browser at `http://localhost:4321/`. Only your computer can reach
it. Every demo is that pull request's version; there's nothing to build. Press Ctrl+C when you're done, and it
switches back to the branch you started on.

Each pull request names its branch at the top of its page on GitHub ("wants to merge … from **branch**").

## Notes

- `./bin/setup` installs what the demos and tests need; `./bin/serve` runs it for you. `./bin/setup --dev` adds
  Chromium for the browser tests.
- The demo in Sveltia CMS keeps your changes in this browser for `localhost:4321`. Start fresh with Sveltia's
  Settings → Data Management → Erase All Data.
- If port 4321 is busy: `PORT=4322 ./bin/serve <branch>`.
- Without the script: `git fetch origin <branch>`, `git switch <branch>`, then `npm run demo`.
