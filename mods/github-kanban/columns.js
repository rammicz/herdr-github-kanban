// Draws the board: columns side by side, each a virtual list of cards.
import { div } from "gpui-kit";
import { h_flex, v_flex, Scrollbar, v_virtual_list } from "gpui-base";
import { ago } from "./model.js";

const CARD_HEIGHT = 100; // two title lines and the gap below; a virtual list needs it fixed
const PRIORITY_COLORS = ["ansi1", "ansi3", "accent", "muted", "dim"]; // P0 to P4

/**
 * `selected` is an issue number or null, `lists` a scroll handle per column key,
 * `scroll` the handle of the row of columns, `onOpen(card, cx)` runs on a click.
 */
export function boardColumns(t, { columns, selected, lists, scroll, onOpen }) {
  return h_flex().id("columns").flex_1().min_h(0).w_full().p(12).gap(10).items_stretch()
    .overflow_x_scroll().track_scroll(scroll)
    .children(columns.map((column) => columnView(t, column, { selected, list: lists[column.key], onOpen })));
}

function columnView(t, column, { selected, list, onOpen }) {
  const id = `col-${column.key}`;
  const { cards } = column;
  const rows = (range) => cards.slice(range.start, range.end).map((c) => cardView(t, c, {
    selected: c.number === selected,
    needsTriage: column.key === "triage",
  }));
  return v_flex().flex_1().min_w(230).h_full().rounded(9).bg(t.chrome)
    .child(h_flex().flex_none().h(36).px(12).gap(8).items_center()
      .child(div().size(8).flex_none().rounded(4).bg(t[column.color]))
      .child(div().text_size(12.5).font_semibold().text_color(t.foreground).child(column.title))
      .child(div().text_size(12).text_color(t.dim).child(`${cards.length}${column.closed ? " recent" : ""}`)))
    .child(div().flex_1().min_h(0).w_full().relative().px(8)
      .child(v_virtual_list(id, cards.length, CARD_HEIGHT, (row) => String(cards[row].number), rows)
        .track_scroll(list)
        .on_item_click((key, cx) => {
          const card = cards.find((c) => String(c.number) === key);
          if (card) onOpen(card, cx);
        })
        .size_full())
      .child(Scrollbar.vertical(id).viewport_from_layout().absolute().inset_0()));
}

function cardView(t, card, { selected, needsTriage }) {
  return div().w_full().h(CARD_HEIGHT).pb(8).child(
    v_flex().size_full().px(10).py(7).gap(3).rounded(7).border(1).cursor_pointer().overflow_hidden()
      .border_color(selected ? t.accent : t.border)
      .bg(selected ? t.selected : t.surface)
      .hover((s) => s.bg(t.hover))
      .child(topLine(t, card, needsTriage))
      .child(div().w_full().flex_none().h(34).overflow_hidden().text_size(12.5).line_height("17px").text_color(t.foreground).child(card.title))
      .child(bottomLine(t, card)));
}

function topLine(t, card, needsTriage) {
  const chip = (text, color) => div().flex_none().text_size(11).text_color(color).child(text);
  return h_flex().flex_none().gap(6).items_center()
    .child(chip(`#${card.number}`, t.dim))
    .when(card.priority !== null, (el) => el.child(chip(`P${card.priority}`, t[PRIORITY_COLORS[card.priority] ?? "dim"]).font_semibold()))
    .when(card.epic, (el) => el.child(chip("epic", t.ansi5)))
    .when(card.deferred, (el) => el.child(chip("deferred", t.dim)))
    .when(needsTriage, (el) => el.child(chip(card.statuses.join(" + ") || "no status", t.ansi3)))
    .child(div().flex_1())
    .child(chip(ago(card.at, Date.now()), t.dim));
}

function bottomLine(t, card) {
  const blocked = card.blockers.length > 0;
  const text = blocked
    ? `blocked by ${card.blockers.join(", ")}`
    : [...card.queues, ...card.kinds, ...card.assignees.map((a) => `@${a}`)].join(" · ");
  return div().w_full().flex_none().h(16).line_height("16px").truncate().text_size(11).text_color(blocked ? t.blocked : t.muted).child(text);
}
