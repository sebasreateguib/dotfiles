// Floating Agent Board: opens the `kanban` mod in a draggable window over the terminals, so it
// takes no layout space. One mod, two roles (props.role):
//   launcher  (default) `mod.open my-board` shows this 1x1 popup, which opens the window and goes.
//             Opened again while the window is up, it closes it (a toggle).
//   titlebar  the window's 30px strip: its title, a drag handle (a press this mod doesn't stop
//             drags the window) and a close button.
// The window remembers where you drop it (key "board"). It does not come back on its own at start.
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { props, openOverlay, closeOverlay, shared, setShared, theme, checking } from "herdr";

const OPEN = "my-board.id"; // the window's overlay id while it is open
const W = 900, H = 480;

export default class Board extends View {
  init(_props, _cx) {
    const p = props() ?? {};
    this.role = p.role ?? "launcher";
    if (this.role !== "launcher" || checking()) return;
    const open = shared(OPEN);
    if (open) {
      try { closeOverlay(open); } catch {}
      setShared(OPEN, null);
    } else {
      const id = openOverlay({
        kind: "window", key: "board", width: W, height: H,
        layout: { type: "column", children: [
          { id: "board-title", type: "block", size: { px: 30 }, content: { mod: "my-board", props: { role: "titlebar" } } },
          { id: "board-body", type: "block", content: { mod: "kanban" } },
        ] },
      });
      setShared(OPEN, id);
    }
    try { closeOverlay(p.overlay); } catch {} // the launcher popup itself
  }

  // Whatever way the window goes (the ×, a layout switch), the toggle forgets it.
  async close(_cx) {
    if (this.role === "titlebar") setShared(OPEN, null);
  }

  render() {
    if (this.role !== "titlebar") return div();
    const t = theme();
    return h_flex().size_full().px(12).gap(8).items_center().bg(t.chrome).border_b(1).border_color(t.border)
      .child(svg("mods/my-board/board.svg").size(13).flex_none().text_color(t.dim))
      .child(div().flex_1().text_size(12).font_semibold().text_color(t.muted).child("Agent board"))
      .child(div().id("board-close").flex_none().p(4).rounded(5).cursor_pointer().text_color(t.dim)
        .tooltip("Close")
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click(() => closeOverlay(props().overlay))
        .child(svg("mods/workspace-chrome/x.svg").size(12)));
  }
}
