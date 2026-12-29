# GitHub Kanban for Herdr

A mod for the [Herdr](https://herdr.dev) desktop app: a board of a repo's GitHub
issues, one key away from your terminals.

![The board of a public repo, with a column per status](preview.png)

It opens on the repo of the focused terminal, also when that terminal is on another
machine. If that folder isn't a GitHub repo, it tries the space's other terminals,
then the last repo you looked at. Click the repo name to choose another.

The board only reads. To move a card, change the issue's labels on GitHub.

## Install

You need the Herdr desktop app and the [GitHub CLI](https://cli.github.com), signed in
(`gh auth login`) with access to the repo.

Ask an agent in Herdr:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/rammicz/herdr-github-kanban
```

Or, with Node 22.15 or newer, clone this repo and run `node install.js`. It copies
`mods/github-kanban` to `~/.config/herdr-app/mods` and prints the line that adds the
key to your `keys.json`.

To uninstall, delete `~/.config/herdr-app/mods/github-kanban` and that line.

## Use

Press `Ctrl+Shift+G`, or choose "GitHub Kanban" in the command palette.

| Key | Does |
| --- | --- |
| arrows | select a card |
| `Enter`, or click a card | open the issue in the browser |
| `/` | filter by title, number, `p1`, queue, kind or person |
| `r` | refresh (also every minute while open) |
| `Esc` | leave the filter, then close |

While it's open, `herdr-app do github-kanban.<owner>/<repo>` shows that repo.

## Labels

| Label | On the board |
| --- | --- |
| `status:ready`, `status:in-progress`, `status:waiting`, `status:blocked`, `status:review` | the column |
| `priority:P0` to `priority:P4` | the order in a column; the rest come last |
| `queue:<name>` | a filter button |
| `epic`, `deferred` | hidden until you click their button |

- Case doesn't matter, and `status: In Progress` is the same as `status:in-progress`.
- An open issue with no status, an unknown one or several goes to Needs triage.
- Closed issues are Done, or Cancelled when closed as not planned or duplicate.
- A repo without `status:*` labels gets two columns, Open and Done.

## Limits

- github.com only, found through the `origin` remote.
- The 500 most recently updated open issues, and 40 closed ones.
- The repo list shows your own repos and those open in a terminal. Type `owner/repo` for
  any other.

## What it runs

Mods are trusted code, so here is all of it: `gh api graphql` (queries only) and
`gh repo list` on your computer, and `git remote get-url origin` in your terminals'
folders, on the machine each terminal is on. `gh` handles the login; the mod never sees
your token. It stores one thing, the last repo you looked at.

## Develop

```sh
npm test          # node's test runner, nothing to install
npm run check     # loads the mod with herdr-app
npm run deploy    # copies it into the app, which reloads it
```

| File in `mods/github-kanban` | Holds |
| --- | --- |
| `model.js` | the rules: columns, order, filters, selection. Pure, so tests cover it |
| `github.js` | every `gh` and `git` call |
| `main.js` | state, keys and the header |
| `columns.js`, `repo-list.js`, `ui.js` | drawing |

[RECIPE.md](RECIPE.md) describes the mod for an agent that builds its own version.

## License

[MIT](LICENSE)
