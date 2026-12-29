# GitHub Kanban

A large dialog over the Herdr window with a repo's GitHub issues as a kanban board. It
opens on the repo of the terminal you were in, shows a column per `status:*` label, and
opens an issue in the browser when you click its card. It never changes an issue.

![GitHub Kanban](preview.png)

## What you see

- **Dialog:** 95% of the window's width and 92% of its height, background `popover`.
- **Header**, 48px, border below. Left to right: GitHub mark (16px); repo name, 14px
  semibold with a chevron; filter field, 220px; a button per `queue:*` label with its
  count; an "epics & deferred" button with its count; "252 open · updated 0m ago" in
  `dim`; a spinner while loading; Refresh; Open on GitHub; a close icon.
- **Columns:** at least 230px wide, sharing the width equally, 10px apart, background
  `chrome`, radius 9. Each has a 36px heading: an 8px dot in the column's color, the
  title and the number of cards. The row scrolls sideways, each column by itself.
- **Column order:** Open, Epics, Needs triage, Ready, In progress, Waiting, Blocked,
  Review, Done, Cancelled. Ready, In progress, Blocked, Review and Done always show in a
  repo with `status:*` labels; the others only with cards. A repo without those labels
  shows Open and Done.
- **Card:** 92px and an 8px gap, background `surface`, radius 7. First line, 11px:
  number, priority (P0 `ansi1`, P1 `ansi3`, P2 `accent`), epic or deferred, and the age
  at the right. Then two lines of title, 12.5px. Then queues, kinds and people, or
  "blocked by #12" in `blocked`.
- **Repo list:** replaces the board after a click on the repo name. Repos open in a
  terminal come first, then the person's own.

## How it behaves

- **Agents:** it shows no agent statuses.
- **Keys:** arrows select a card and scroll it into view, stepping over empty columns.
  `Enter` opens it. `/` goes to the filter, `r` refreshes. `Esc` leaves the repo list,
  then the filter, then closes the dialog.
- **Mouse:** a click on a card opens the issue. Buttons, cards and rows have a `hover`
  background.
- **Order:** by priority, then most recently updated. Done and Cancelled: most recent
  first.
- **Refresh:** on opening and every minute while the window is visible. The old board
  stays until the new one arrives; if that fails, "refresh failed" shows with the error
  as its tooltip. The selection stays on its issue when cards move.
- **Motion:** only the spinner.

## Built from

- **`mod.json`:** `"place": "none"`, a `dialog` overlay and a palette entry that runs
  `mod.open`. `keys.json` binds `ctrl-shift-g` to `mod.open:github-kanban`. No `props`
  roles.
- **`herdr` functions:** `focused`, `spaces`, `panes`, `exec`, `theme`, `window`,
  `props`, `closeOverlay`, `nextCommand`, `checking`.
- **Programs:** on this computer `gh api graphql` and `gh repo list`; on each terminal's
  own machine `git remote get-url origin`.
- **Art:** `icons/gh.svg` and three icons of `mods/workspace-chrome`, all shipped with
  Herdr.
- **Files:** `model.js` (rules, no imports), `github.js` (all programs), `main.js`
  (state, keys, header), `columns.js`, `repo-list.js` and `ui.js` (drawing).

## Watch out

- `line_height(17)` is a multiple of the font size. Pass `"17px"` for pixels, or the
  titles disappear.
- A virtual list needs a fixed row height, so the card's gap is part of the row.
- Read `focused()` in `init`, before the dialog's own terminal context can change.
- Keep the selection as an issue number. As a position, a refresh moves it to another
  issue.
- Compare `key_char` with `/`: on many keyboards that character is on another key.
- Ignore a load that a later one replaced, or a slow answer for the old repo shows up
  under the new name.
- Pass repo names to `gh` with `-f`, not `-F`, which turns `123` into a number.
- Limits: 500 open issues (5 pages of 100), 40 closed ones, the `origin` remote and
  github.com only.
- It assumes `gh` is installed and signed in. Without it the dialog shows the error and
  a Try again button.

## Done when

- `herdr-app check` passes.
- With a terminal in a GitHub checkout focused, `ctrl-shift-g` opens that repo's board.
- An issue labeled `status:blocked` is in Blocked; with a second status label it's in
  Needs triage.
- The column counts of the open columns add up to the number in the header.
- Arrows move the selection across an empty column, and `Enter` opens that issue.
- A repo that doesn't exist shows GitHub's error and Try again.
- `Esc` closes the dialog.
