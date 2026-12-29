// A GitHub issue board for the repo you're in: a dialog with one column per
// `status:*` label. This file holds the state, the keys and the header.
// Read-only: a card opens its issue in the browser.
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, Input, InputState, ScrollHandle, VirtualListScrollHandle } from "gpui-base";
import { checking, closeOverlay, nextCommand, props, theme, window } from "herdr";
import { boardColumns } from "./columns.js";
import { loadCards, myRepos, openRepos, repoHere } from "./github.js";
import { COLUMNS, ago, board, isRepo, locate, move, repoChoices } from "./model.js";
import { repoList } from "./repo-list.js";
import { button, icon, iconButton, message } from "./ui.js";

const REFRESH_MS = 60_000;
const LAST_REPO = "repo"; // localStorage key

// Kept while the app runs, so reopening shows the last board at once.
const cache = new Map(); // repo -> { cards, openTotal, loadedAt }

const errorText = (e) => e?.message ?? String(e);

export default class GithubKanban extends View {
  init(_props, cx) {
    this.repo = null;
    this.data = null; // what `cache` holds for this repo, or null before the first load
    this.error = null;
    this.loading = null; // the latest load, while it runs
    this.selected = null; // an issue number
    this.queue = null;
    this.showParked = false;
    this.picker = null; // { open, mine, error } while choosing a repo
    this.query = "";
    this.typing = false;

    this.handle = cx.focus_handle();
    this.columnsScroll = ScrollHandle.new();
    this.lists = Object.fromEntries(COLUMNS.map((c) => [c.key, VirtualListScrollHandle.new()]));
    this.search = InputState.new({ placeholder: "Filter…  /" });
    this.search.on("focus", () => { this.typing = true; });
    this.search.on("blur", () => { this.typing = false; });
    this.search.on("change", (_e, cx) => { this.query = this.search.value(); cx.notify(); });
    this.search.on("submit", (_e, cx) => this.submitSearch(cx));
    this.handle.focus();

    if (checking()) return; // no gh or git during `herdr-app check`
    const here = repoHere(); // asked now, before this dialog's focus counts
    cx.spawn(async (cx) => {
      const repo = (await here) ?? localStorage.getItem(LAST_REPO);
      if (repo) this.showRepo(repo, cx);
      else this.pickRepo(cx);
    });
    cx.spawn(async (cx) => {
      for (;;) this.command(await nextCommand(), cx);
    });
    cx.timer.every(REFRESH_MS, (cx) => {
      if (this.repo && !this.picker && !this.loading && window()?.visible) this.load(cx);
    });
  }

  // Data

  showRepo(repo, cx) {
    this.repo = repo;
    this.data = cache.get(repo) ?? null;
    this.selected = null;
    this.queue = null;
    this.closePicker();
    this.load(cx);
  }

  load(cx) {
    const { repo } = this;
    const load = {};
    this.loading = load;
    this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      let data = null;
      let error = null;
      try {
        data = { ...(await loadCards(repo)), loadedAt: Date.now() };
      } catch (e) {
        error = errorText(e);
      }
      if (this.loading !== load) return; // a later load, maybe of another repo, replaced this one
      this.loading = null;
      this.error = error;
      if (data) {
        this.data = data;
        cache.set(repo, data);
        localStorage.setItem(LAST_REPO, repo); // only now is it known to exist
      }
      cx.notify();
    });
  }

  pickRepo(cx) {
    const picker = { open: null, mine: null, error: null };
    this.picker = picker;
    this.clearSearch();
    this.search.focus();
    cx.notify();
    cx.spawn(async (cx) => {
      picker.open = await openRepos();
      cx.notify();
    });
    cx.spawn(async (cx) => {
      try {
        picker.mine = await myRepos();
      } catch (e) {
        picker.mine = [];
        picker.error = errorText(e);
      }
      cx.notify();
    });
  }

  closePicker() {
    this.picker = null;
    this.clearSearch();
    this.handle.focus();
  }

  choices() {
    return repoChoices(this.picker.open ?? [], this.picker.mine ?? [], this.query);
  }

  board() {
    const { query, queue, showParked } = this;
    return board(this.data?.cards ?? [], { query, queue, showParked });
  }

  // Input

  clearSearch() {
    this.search.set_value("");
    this.query = "";
  }

  submitSearch(cx) {
    if (this.picker) {
      const [first] = this.choices();
      if (first) this.showRepo(first.name, cx);
      return;
    }
    this.selected = null;
    this.select("down");
    this.handle.focus();
    cx.notify();
  }

  /** `github-kanban.<owner>/<repo>` shows that repo; `github-kanban.<key>` does what the key does. */
  command(text, cx) {
    if (isRepo(text)) this.showRepo(text, cx);
    else if (this.pressKey(text, cx)) cx.notify();
  }

  onKeyDown(e, cx) {
    const { control, alt, platform } = e.modifiers;
    if (control || alt || platform) return;
    // "/" shares its key with another character on many keyboards, so go by what it types.
    if (!this.pressKey(e.key_char === "/" ? "/" : e.key, cx)) return;
    cx.stop_propagation();
    cx.notify();
  }

  /** Returns whether the key did something. */
  pressKey(key, cx) {
    if (key === "escape") {
      this.back();
      return true;
    }
    if (this.typing || this.picker) return false;
    switch (key) {
      case "left": case "right": case "up": case "down": this.select(key); return true;
      case "enter": this.openSelected(cx); return true;
      case "/": this.search.focus(); return true;
      case "r": this.load(cx); return true;
      default: return false;
    }
  }

  /** Esc: leaves the repo list, then the filter, then the board. */
  back() {
    if (this.picker && this.repo) this.closePicker();
    else if (this.typing && this.query) {
      this.clearSearch();
      this.handle.focus();
    } else this.dismiss();
  }

  select(key) {
    const { columns } = this.board();
    this.selected = move(columns, this.selected, key);
    const at = locate(columns, this.selected);
    if (!at) return;
    this.columnsScroll.scroll_to_item(at.col);
    this.lists[columns[at.col].key].scroll_to_item(at.row, "center");
  }

  openSelected(cx) {
    const { columns } = this.board();
    const at = locate(columns, this.selected);
    if (at) cx.open_url(columns[at.col].cards[at.row].url);
  }

  dismiss() {
    closeOverlay(props().overlay);
  }

  // Drawing

  render() {
    const t = theme();
    const shown = this.board();
    return v_flex().id("github-kanban").track_focus(this.handle).size_full().bg(t.popover).text_size(13)
      .on_key_down((e, cx) => this.onKeyDown(e, cx))
      .child(h_flex().flex_none().h(48).px(14).gap(8).items_center().border_b(1).border_color(t.border)
        .child(svg("icons/gh.svg").size(16).flex_none().text_color(t.foreground))
        .child(this.repoButton(t))
        .child(this.searchBox(t))
        .children(this.picker ? [div().flex_1()] : [this.filters(t, shown), ...this.status(t, shown), ...this.actions(t)])
        .child(iconButton(t, { id: "close", name: "x", tooltip: "Close (Esc)", onClick: () => this.dismiss() })))
      .child(this.content(t, shown));
  }

  repoButton(t) {
    const label = this.picker ? "Choose a repo" : this.repo ?? "GitHub Kanban";
    return h_flex().id("repo").flex_none().h(28).px(8).gap(6).items_center().rounded(6).cursor_pointer()
      .tooltip("Choose another repo")
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => this.pickRepo(cx))
      .child(div().text_size(14).font_semibold().text_color(t.foreground).child(label))
      .child(icon("chevron-down", 12, t.dim));
  }

  searchBox(t) {
    return h_flex().w(220).flex_none().h(28).px(8).items_center().rounded(6).border(1).border_color(t.input).bg(t.background)
      .child(Input.new(this.search).flex_1().h_full().text_size(12.5).text_color(t.foreground));
  }

  filters(t, { queues, parked }) {
    return h_flex().flex_1().min_w(0).gap(6).overflow_hidden()
      .children(queues.map(({ name, count }) => button(t, {
        id: `queue-${name}`,
        label: `${name} ${count}`,
        active: this.queue === name,
        onClick: (cx) => { this.queue = this.queue === name ? null : name; cx.notify(); },
      })))
      .when(parked > 0, (el) => el.child(button(t, {
        id: "parked",
        label: `epics & deferred ${parked}`,
        active: this.showParked,
        onClick: (cx) => { this.showParked = !this.showParked; cx.notify(); },
      })));
  }

  status(t, { open }) {
    const parts = [];
    if (this.data) {
      const { openTotal, loadedAt } = this.data;
      const count = openTotal ? `${open} shown of ${openTotal} open` : `${open} open`;
      parts.push(div().flex_none().text_size(12).text_color(t.dim).child(`${count} · updated ${ago(loadedAt, Date.now())} ago`));
      if (this.error) parts.unshift(div().id("stale").flex_none().text_size(12).text_color(t.ansi1).tooltip(this.error).child("refresh failed"));
    }
    if (this.loading) parts.push(icon("spinner", 14, t.accent).flex_none().spin(900));
    return parts;
  }

  actions(t) {
    if (!this.repo) return [];
    return [
      button(t, { id: "refresh", label: "Refresh", onClick: (cx) => this.load(cx) }),
      button(t, { id: "web", label: "Open on GitHub", onClick: (cx) => cx.open_url(`https://github.com/${this.repo}/issues`) }),
    ];
  }

  content(t, { columns }) {
    if (this.picker) {
      return repoList(t, {
        rows: this.choices(),
        loading: !this.picker.open || !this.picker.mine,
        error: this.picker.error,
        onChoose: (name, cx) => this.showRepo(name, cx),
      });
    }
    if (this.data || checking()) {
      return boardColumns(t, {
        columns,
        selected: this.selected,
        lists: this.lists,
        scroll: this.columnsScroll,
        onOpen: (card, cx) => cx.open_url(card.url),
      });
    }
    if (this.error) return message(this.error, t.ansi1, button(t, { id: "retry", label: "Try again", onClick: (cx) => this.load(cx) }));
    return message("Loading issues…", t.dim);
  }
}
