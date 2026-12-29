// Draws the list of repos to choose from.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";

/** `rows` come from repoChoices(); `onChoose(name, cx)` runs on a click. */
export function repoList(t, { rows, loading, error, onChoose }) {
  const note = (text, color) => div().px(10).py(6).text_size(12).text_color(color).child(text);
  return v_flex().id("repo-list").flex_1().min_h(0).overflow_y_scroll().p(12).gap(2)
    .children(rows.map(({ name, note: hint }) => h_flex().id(`repo-${name}`)
      .flex_none().h(32).px(10).gap(10).items_center().rounded(6).cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => onChoose(name, cx))
      .child(div().text_size(13).text_color(t.foreground).child(name))
      .child(div().text_size(11).text_color(t.dim).child(hint))))
    .when(loading, (el) => el.child(note("Looking for repos…", t.dim)))
    .when(Boolean(error), (el) => el.child(note(error, t.ansi1)))
    .when(!loading && !rows.length, (el) => el.child(note("No match. Type owner/repo to open any repo.", t.dim)));
}
