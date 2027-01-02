# The site kit: start here

One look for the inator projects' websites. You bring a name, a logo, and your own words. The kit draws the rest.

## Set up your project

You need [Node.js](https://nodejs.org/) 22 or newer, and a copy of
[masthead.inator](https://github.com/randal-cox/masthead.inator) beside your project. Then, in your project's folder, run this:

```bash
node ../masthead.inator/kit/setup.mjs
```

If your copy of masthead.inator has another name, or is somewhere else, write that in place of `../masthead.inator`.

A page opens in your browser and walks you through it, one step at a time:

[![The setup page: the steps on the left, boxes to fill in, and your site beside them](setup.jpg)](setup.jpg)

- **You fill in boxes.** What your files already say is filled in for you, such as your version and where you are on GitHub. One button
  lists everything `package.json` says you are built with.
- **You drop pictures in,** such as your logo, as SVG, PNG, JPEG, or WebP, and drag your pages into the order you want.
- **You choose a license** from the usual ones, and it writes the file. Or you bring your own.
- **It checks as you go.** Each step says what is left, in plain words, and the top says how much is done. **Next thing to
  do** takes you right to it.
- **You see your site the whole time,** on a computer and on a phone.

It works for a new project, and for one that has an older copy of the kit. For an older one, read
[Moving to this version](https://github.com/randal-cox/masthead.inator/blob/main/moving.md) first. It says what it will do first, and nothing changes until
you press the button. Only your own computer can reach it, and nothing is sent anywhere. To have it print its address and not open your browser, put `NO_OPEN=1` and a space in front of the command.

## After that

| To do this | Run this in your project's folder |
|---|---|
| Change something, on the same page | `node site/kit/setup.mjs` |
| Draw the site again, after changing a file yourself | `node site/kit/build.mjs` |
| Check everything, and change nothing | `node site/kit/build.mjs --check` |

Everything else is in [the reference](reference.md): every setting, the family tree, the licenses, the footer, and what every site
should have. Look things up there when you need them. There is no need to read it first.
