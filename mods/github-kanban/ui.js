// The small pieces the board and the repo list share. `t` is Herdr's theme().
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";

const SHIPPED_ICONS = "mods/workspace-chrome"; // comes with Herdr

export const icon = (name, size, color) => svg(`${SHIPPED_ICONS}/${name}.svg`).size(size).text_color(color);

export function button(t, { id, label, active = false, onClick }) {
  return h_flex().id(id).flex_none().h(26).px(9).items_center().rounded(6).border(1).cursor_pointer().text_size(12)
    .border_color(active ? t.accent : t.border)
    .bg(active ? t.selected : t.popover)
    .text_color(active ? t.foreground : t.muted)
    .hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => onClick(cx))
    .child(label);
}

export function iconButton(t, { id, name, tooltip, onClick }) {
  return h_flex().id(id).size(26).flex_none().items_center().justify_center().rounded(6).cursor_pointer()
    .tooltip(tooltip)
    .hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => onClick(cx))
    .child(icon(name, 14, t.muted));
}

/** Text in the middle of the dialog, with an optional button below. */
export function message(text, color, action = null) {
  return v_flex().flex_1().gap(12).items_center().justify_center()
    .child(div().max_w(700).text_size(13).text_color(color).child(text))
    .children(action ? [action] : []);
}
