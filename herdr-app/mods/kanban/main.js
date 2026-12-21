// Agents as cards on a kanban board, one column per status. Cards sit on one
// surface at absolute spots and spring to their new column when status changes.
// Columns scroll by moving their cards; masks over the header and bottom edge
// hide what's scrolled away. A viewed done agent stays in Done until left.

import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, machines, panes, spaces, run, theme, settings, setAgentOrder, knownAgents, openOverlay, closeOverlay, props, shared, setShared, nextCommand, exec, hc } from "herdr";

// LOCAL PATCH (not in the upstream repo): Cursor's CLI (2026.11.x) runs as a bundled `node`, which herdr's
// detection (it looks for a process named `agent`) misses, so herdr never lists it as an agent. Until herdr
// catches up, panes whose program is Cursor but that herdr does not list as agents get a card here, with
// their state read from the screen using the rules of herdr.dev/agent-detection/cursor.toml (a subset:
// blocked prompts, "ctrl+c to stop" and the spinner for working, else idle; "done" is not inferred).
// Once herdr lists them itself the card comes from agents() and this stops adding it.
const CURSOR_BLOCKED = [
  (s) => s.includes("write to this file?") && s.includes("proceed (y)"),
  (s) => s.includes("run (once) (y)") || s.includes("skip (esc or n)") || s.includes("(y) (enter)") || s.includes("keep (n)"),
  (s) => /^\s*allow .*\(y\)/im.test(s) || /^\s*(?:→\s*)?run .*\(y\)/im.test(s),
];
function cursorState(screen) {
  const lines = String(screen ?? "").split("\n").map((l) => l.trimEnd()).filter((l) => l.trim());
  const tail = (n) => lines.slice(-n).join("\n");
  const low = tail(40).toLowerCase();
  if (CURSOR_BLOCKED.some((f) => f(low))) return "blocked";
  if (tail(6).toLowerCase().includes("ctrl+c to stop")) return "working";
  if (/^\s*(⬡|⬢|[⠀-⣿]+)\s+\p{L}\w*ing\b/mu.test(tail(8))) return "working";
  if (/\b[1-9][0-9]*\s+background\s+tasks?\b/i.test(tail(5))) return "working";
  return "idle";
}

const COLUMNS = [
  { id: "idle", label: "Idle" },
  { id: "working", label: "Working" },
  { id: "blocked", label: "Needs you" },
  { id: "done", label: "Done" },
];
const BAR = 40;
const PAD = 12;
const GAP = 10;
const HEAD = 34;
const FOOT = 8;
const CARD = 58;
const CARD_GAP = 8;
const SPRING = { response: 420, damping: 0.82 };

const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}]+/u, "").trim();
// An agent on another machine has its address prefixed: `vps/t7`.
const machineOf = (a) => (a.address.includes("/") ? a.address.split("/")[0] : null);
// Swallows a press so a card under a mask doesn't get it.
const stop = (_e, cx) => cx.stop_propagation();
const machineName = (m) => m ?? "This computer";
// The last agents each machine reported, shown at once while knownAgents() checks again.
const KNOWN = "kanban.agents";
// Prints which of the given commands are really installed. A mise launcher in
// ~/.local/bin (installs its tool on first run) counts only once mise has the tool.
const REAL = `for c in "$@"; do
  p=$(command -v "$c") || continue
  if grep -q 'mise use -g' "$p" 2>/dev/null; then
    t=$(sed -n 's/.*mise x "\\([^"]*\\)".*/\\1/p' "$p")
    mise where "\${t:-$c}" >/dev/null 2>&1 || continue
  fi
  echo "$c"
done`;

// Herdr's installed agents, without mise launchers whose tool isn't there yet.
async function installedAgents(on) {
  const list = (await knownAgents({ on })).filter((a) => a.installed);
  try {
    const r = await exec("sh", ["-c", REAL, "sh", ...list.map((a) => a.run[0])], { on });
    if (r.code !== 0) return list;
    const real = new Set(r.stdout.split("\n").filter(Boolean));
    return list.filter((a) => real.has(a.run[0]));
  } catch {
    return list;
  }
}

// Starts a tab on machine `m` (null: here): in the shown space if it's there, else that
// machine's first space, else a new space on it.
function start(m, name, argv) {
  const all = spaces();
  const space = all.find((s) => s.active && s.machine === m) ?? all.find((s) => s.machine === m);
  if (space) run("tab.new", { space: space.id, name, argv });
  else run("space.new", { machine: m ?? "", tab: name, argv });
}

function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

export default class Kanban extends View {
  init(_props, cx) {
    if (props()?.menu) return this.initMenu(cx);
    this.size = { width: 0, height: 0 };
    this.scroll = COLUMNS.map(() => 0);
    // Each agent's column and when it got there (ms), kept across restarts.
    this.changed = JSON.parse(localStorage.getItem("changed") ?? "{}");
    // Which machine's agents to show: undefined for all, null for this computer.
    try {
      const m = localStorage.getItem("machine");
      this.machine = m ? JSON.parse(m) : undefined;
    } catch {
      this.machine = undefined;
    }
    cx.timer.every(30000, (cx) => cx.notify());
    this.cursor = new Map(); // pane -> "idle" | "working" | "blocked", for Cursor panes herdr doesn't list
    this.readCursor(cx);
    cx.timer.every(3000, (cx) => this.readCursor(cx));
    // "kanban.new" from keys.json opens the New agent popup.
    cx.spawn(async (cx) => {
      for (;;) {
        if ((await nextCommand()) === "new") this.openNew();
        cx.notify();
      }
    });
  }

  // Panes running Cursor that herdr does not list as agents.
  cursorPanes() {
    const known = new Set(agents().map((a) => a.pane));
    return panes().filter((p) => p.terminal && p.status == null && p.program?.key === "cursor" && !known.has(p.pane));
  }

  readCursor(cx) {
    const live = this.cursorPanes();
    if (live.length === 0) {
      if (this.cursor.size) { this.cursor = new Map(); cx.notify(); }
      return;
    }
    if (this.readingCursor) return;
    this.readingCursor = true;
    cx.spawn(async (cx) => {
      try {
        const next = new Map();
        for (const p of live) {
          let state = "idle";
          // The screen is read only for terminals on this computer; on another machine it stays idle.
          if (!p.terminal.includes("/")) {
            try {
              const r = await hc(["read", "--lines", "40", p.terminal]);
              if (r.code === 0) state = cursorState(r.stdout);
            } catch {}
          }
          next.set(p.pane, state);
        }
        const same = next.size === this.cursor.size && [...next].every(([k, v]) => this.cursor.get(k) === v);
        this.cursor = next;
        if (!same) cx.notify();
      } finally {
        this.readingCursor = false;
      }
    });
  }

  // The same shape as agents()' entries, so a card is drawn exactly like any other.
  cursorAgents() {
    if (!this.cursor) return [];
    const all = spaces();
    return this.cursorPanes().map((p) => {
      const space = all.find((s) => s.tabs.some((t) => t.id === p.tab));
      const tab = space?.tabs.find((t) => t.id === p.tab);
      return {
        address: p.terminal, pane: p.pane, space: space?.id ?? "", space_name: space?.name ?? "",
        tab: p.tab, tab_index: tab?.index ?? 0, tab_name: tab?.name ?? "",
        status: this.cursor.get(p.pane) ?? "idle", app: "cursor", program: p.program, title: p.title,
        seq: 0, pinned: false, focused: p.focused,
      };
    });
  }

  openNew() {
    openOverlay({ mod: "kanban", kind: "popup", width: 260, height: 300, props: { menu: true, ...(this.machine !== undefined ? { machine: this.machine } : {}) } });
  }

  // The New agent popup: a machine, then a terminal or one of its installed agents.
  initMenu(cx) {
    const active = spaces().find((s) => s.active)?.machine ?? null;
    this.on = props().machine !== undefined ? props().machine : active;
    this.load(cx);
  }

  load(cx) {
    const where = this.on ?? "";
    this.agents = shared(KNOWN)?.[where] ?? [];
    this.failed = false;
    const on = this.on;
    cx.spawn(async (cx) => {
      try {
        const list = await installedAgents(on);
        setShared(KNOWN, { ...shared(KNOWN), [where]: list });
        if (this.on === on) this.agents = list;
      } catch {
        if (this.on === on) this.failed = true;
      }
      cx.notify();
    });
  }

  menu(t, cx) {
    const ms = [null, ...machines().filter((m) => m.name !== null).map((m) => m.name)];
    const choose = (name, argv) => {
      closeOverlay(props().overlay);
      start(this.on, name, argv);
    };
    const row = (id, pic, name, hint, action) =>
      h_flex()
        .id(id)
        .h(31)
        .px(9)
        .gap(10)
        .rounded(7)
        .items_center()
        .flex_none()
        .text_color(action ? t.foreground : t.dim)
        .when(Boolean(action), (el) => el.cursor_pointer().hover((s) => s.bg(t.selected)).on_click(action))
        .child(pic)
        .child(div().flex_1().child(name))
        .child(div().text_size(11).text_color(t.dim).child(hint));
    const pic = (a) => (a.tint ? svg(a.icon).size(14).text_color(t.foreground) : image(a.icon).size(14));
    const installed = this.agents.filter((a) => a.installed);
    return v_flex()
      .w_full()
      .h(300)
      .min_h(0)
      .p(5)
      .bg(t.popover)
      .text_size(12.8)
      .child(div().px(9).pt(4).pb(6).text_size(11).text_color(t.dim).child("Start on"))
      .child(
        h_flex()
          .px(4)
          .pb(6)
          .gap(4)
          .flex_wrap()
          .children(
            ms.map((m) =>
              div()
                .id(`on-${m ?? "local"}`)
                .px(9)
                .h(24)
                .flex()
                .items_center()
                .rounded(6)
                .text_size(12)
                .cursor_pointer()
                .text_color(this.on === m ? t.foreground : t.muted)
                .when(this.on === m, (el) => el.bg(t.selected))
                .hover((s) => s.bg(t.hover))
                .on_click((_e, cx) => {
                  this.on = m;
                  this.load(cx);
                  cx.notify();
                })
                .child(machineName(m)),
            ),
          ),
      )
      .child(div().h(1).mx(4).mb(5).bg(t.border))
      .child(row("terminal", svg("icons/shell.svg").size(14), "Terminal", "", () => choose(undefined, undefined)))
      .child(div().px(9).pt(8).pb(4).text_size(11).text_color(t.dim).child("Agents"))
      .child(
        v_flex()
          .flex_1()
          .min_h(0)
          .overflow_y_scrollbar()
          .children(installed.map((a) => row(`ag-${a.key}`, pic(a), a.name, "", () => choose(a.name, a.run))))
          .when(installed.length === 0, (el) =>
            el.child(div().px(9).py(6).text_color(t.dim).child(this.failed ? `Couldn't reach ${machineName(this.on)}` : this.agents.length ? "No agents installed there" : "Checking installed agents\u2026")),
          ),
      );
  }

  pick(m, cx) {
    this.machine = m;
    if (m === undefined) localStorage.removeItem("machine");
    else localStorage.setItem("machine", JSON.stringify(m));
    this.scroll = COLUMNS.map(() => 0);
    cx.notify();
  }

  wheel(i, e, cx) {
    this.scroll[i] -= e.delta.y;
    cx.stop_propagation();
    cx.notify();
  }

  // Looking at a done agent makes it idle; keep it in Done until you leave it.
  column(a) {
    const cur = this.held;
    if (a.status === "idle" && cur?.address === a.address && cur.status === "done") return "done";
    return a.status;
  }

  hold(list) {
    const cur = list.find((a) => a.focused);
    const same = cur && cur.address === this.held?.address;
    if (!same || cur.status !== "idle") this.held = cur ? { address: cur.address, status: cur.status } : null;
  }

  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const c = this.column(a);
      if (this.changed[a.address]?.c === c) continue;
      this.changed[a.address] = { c, at: now };
      dirty = true;
    }
    if (!dirty) return;
    const listed = new Set(list.map((a) => a.address));
    for (const [k, v] of Object.entries(this.changed)) if (!listed.has(k) && now - v.at > 30 * 86400000) delete this.changed[k];
    localStorage.setItem("changed", JSON.stringify(this.changed));
  }

  status(t, s) {
    if (s === "working") return svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900);
    if (s === "blocked") return div().flex_none().px(6).h(17).rounded(5).bg(t.blocked + "26").text_size(10.5).font_semibold().text_color(t.blocked).flex().items_center().child("Needs you");
    if (s === "idle") return div().size(7).flex_none().rounded(4).border(1.5).border_color(t.idle ?? t.dim);
    return div().size(7).flex_none().rounded(4).bg(t.done);
  }

  // Closes the agent's pane, ending its terminal. A working or blocked agent asks once first.
  closer(t, a, col) {
    const busy = col === "working" || col === "blocked";
    const asking = this.arming === a.address;
    return h_flex()
      .id(`close-${a.address}`)
      .h(18)
      .px(asking ? 6 : 2)
      .gap(4)
      .rounded(4)
      .items_center()
      .text_size(11)
      .cursor_pointer()
      .text_color(asking ? t.blocked : t.dim)
      .when(asking, (el) => el.bg(t.blocked + "26"))
      .hover((s) => s.bg(asking ? t.blocked + "40" : t.hover).text_color(asking ? t.blocked : t.foreground))
      .tooltip(busy && !asking ? "Close (it's still running)" : "Close agent")
      .on_click((_e, cx) => {
        cx.stop_propagation();
        if (busy && !asking) {
          this.arming = a.address;
        } else {
          this.arming = this.hovered = null;
          run("pane.close", { pane: a.pane });
        }
        cx.notify();
      })
      .when(asking, (el) => el.child(div().child("Close?")))
      .child(svg("mods/workspace-chrome/x.svg").size(12).flex_none());
  }

  // The machine bar: filter chips with each machine's agent count and connection.
  bar(t, all, cx) {
    const known = machines().filter((m) => m.name !== null);
    const count = (m) => all.filter((a) => m === undefined || machineOf(a) === m).length;
    const chip = (id, label, m, dot) => {
      const on = this.machine === m;
      return h_flex()
        .id(id)
        .h(24)
        .px(9)
        .gap(6)
        .rounded(6)
        .items_center()
        .text_size(12)
        .cursor_pointer()
        .text_color(on ? t.foreground : t.muted)
        .when(on, (el) => el.bg(t.selected))
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => this.pick(m, cx))
        .when(Boolean(dot), (el) => el.child(div().size(6).rounded(3).flex_none().bg(dot)))
        .child(div().child(label))
        .child(div().text_color(t.dim).child(String(count(m))));
    };
    const link = { ready: t.ansi2, loading: t.dim, unavailable: t.blocked };
    return h_flex()
      .id("bar")
      .absolute()
      .left(0)
      .top(0)
      .w(this.size.width)
      .h(BAR)
      .px(PAD)
      .pt(8)
      .gap(4)
      .items_center()
      .bg(t.canvas)
      .on_mouse_down("left", stop)
      .on_scroll_wheel(stop)
      .child(chip("m-all", "All machines", undefined, null))
      .when(known.length > 0, (el) => el.child(chip("m-local", "This computer", null, link.ready)))
      .children(known.map((m) => chip(`m-${m.name}`, m.name, m.name, link[m.layout] ?? t.dim)))
      .child(div().flex_1())
      .child(
        h_flex()
          .id("new-agent")
          .h(24)
          .px(9)
          .gap(6)
          .rounded(6)
          .items_center()
          .text_size(12)
          .text_color(t.foreground)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .on_click(() => this.openNew())
          .child(svg("mods/workspace-chrome/plus.svg").size(12).flex_none())
          .child(div().child("New agent")),
      )
      .child(
        h_flex()
          .id("m-add")
          .h(24)
          .px(9)
          .gap(6)
          .rounded(6)
          .items_center()
          .text_size(12)
          .text_color(t.dim)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click(() => run("mod.open", { name: "machine-add" }))
          .child(svg("mods/workspace-chrome/server.svg").size(12).flex_none())
          .child(div().child("Add machine")),
      );
  }

  render(cx) {
    const t = theme();
    if (props()?.menu) return this.menu(t, cx);
    const now = Date.now();
    const all = [...agents(), ...this.cursorAgents()];
    this.hold(all);
    this.track(all, now);
    const list = all.filter((a) => this.machine === undefined || machineOf(a) === this.machine);

    // Card text: the tab's name if someone named it, else the agent's own title.
    const tabs = new Map(spaces().flatMap((s) => s.tabs).map((tab) => [tab.id, tab]));
    const paneTitle = new Map(panes().map((p) => [p.pane, p.title]));
    const label = (a) => {
      const tab = tabs.get(a.tab);
      if (tab?.named) return tab.name;
      const live = clean(paneTitle.get(a.pane) ?? a.title);
      return live && !/^[~/]/.test(live) && live !== a.program?.name ? live : a.program?.name || a.address;
    };

    // Newest change first within a column; pinned agents on top.
    const since = (a) => this.changed[a.address]?.at ?? 0;
    const cols = COLUMNS.map((c) => ({
      ...c,
      cards: list
        .filter((a) => this.column(a) === c.id)
        .sort((x, y) => Number(y.pinned) - Number(x.pinned) || since(y) - since(x) || y.seq - x.seq),
    }));
    setAgentOrder([...cols[2].cards, ...cols[3].cards, ...cols[1].cards, ...cols[0].cards].map((a) => a.address));

    const { width, height } = this.size;
    const colW = Math.max(160, (width - PAD * 2 - GAP * (COLUMNS.length - 1)) / COLUMNS.length);
    const laneX = (i) => PAD + i * (colW + GAP);
    const laneH = Math.max(HEAD + FOOT, height - BAR - PAD);
    const top = BAR + HEAD;
    const view = laneH - HEAD - FOOT;

    // Keep each column's scroll inside its content.
    cols.forEach((c, i) => {
      const content = c.cards.length * (CARD + CARD_GAP);
      this.scroll[i] = Math.min(Math.max(0, this.scroll[i]), Math.max(0, content - view));
    });

    // Column bodies, under the cards.
    const bodies = cols.map((c, i) =>
      div()
        .id(`lane-${c.id}`)
        .absolute()
        .left(laneX(i))
        .top(BAR)
        .w(colW)
        .h(laneH)
        .rounded(10)
        .bg(t.chrome)
        .border(1)
        .border_color(t.border)
        .on_scroll_wheel((e, cx) => this.wheel(i, e, cx)),
    );

    // Cards, in a stable order so each keeps its element and springs from where it was.
    // With more than one machine, every card says which it's on.
    const several = machines().length > 1;
    const spot = new Map();
    cols.forEach((c, i) => c.cards.forEach((a, j) => spot.set(a.address, { i, j })));
    const cards = [...list]
      .sort((x, y) => (x.address < y.address ? -1 : 1))
      .map((a) => {
        const { i, j } = spot.get(a.address);
        const col = cols[i].id;
        const pic = icon(a.program, 16, t.foreground);
        const when = since(a);
        const tab = tabs.get(a.tab);
        const where = [a.space_name, tab?.named || !tab ? null : `tab ${a.tab_index}`].filter(Boolean).join(" · ");
        return v_flex()
          .id(`card-${a.address}`)
          .absolute()
          .left(laneX(i) + 8)
          .top(top + j * (CARD + CARD_GAP) - this.scroll[i])
          .spring("left", SPRING)
          .spring("top", SPRING)
          .w(colW - 16)
          .h(CARD)
          .px(10)
          .py(8)
          .gap(6)
          .rounded(8)
          .bg(t.background)
          .border(1)
          .border_color(a.focused ? t.accent : col === "blocked" ? t.blocked + "88" : t.border)
          .shadow_sm()
          .cursor_pointer()
          .hover((s) => s.border_color(t.accent))
          .on_click(() => run("pane.focus", { pane: a.pane }))
          .on_hover((on, cx) => {
            if (on) this.hovered = a.address;
            else if (this.hovered === a.address) this.hovered = this.arming = null;
            cx.notify();
          })
          .on_scroll_wheel((e, cx) => this.wheel(i, e, cx))
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .when(Boolean(pic), (el) => el.child(pic))
              .child(div().min_w(0).max_w((colW - 16) * 0.6).truncate().text_size(13).font_medium().text_color(t.foreground).child(label(a)))
              .child(div().flex_1().min_w(0).truncate().text_right().text_size(11.5).text_color(t.muted).child(where))
              .when(a.pinned, (el) => el.child(svg("mods/workspace-chrome/pin.svg").size(12).flex_none().text_color(t.dim))),
          )
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .child(this.status(t, col))
              .when(several, (el) =>
                el.child(
                  h_flex()
                    .gap(4)
                    .items_center()
                    .text_size(11)
                    .text_color(machineOf(a) ? t.accent : t.dim)
                    .child(svg(`mods/workspace-chrome/${machineOf(a) ? "server" : "monitor"}.svg`).size(11).flex_none())
                    .child(div().child(machineName(machineOf(a)))),
                ),
              )
              .child(div().flex_1())
              .when(this.hovered === a.address, (el) => el.child(this.closer(t, a, col)))
              .when(this.hovered !== a.address && Boolean(when), (el) => el.child(div().text_size(11).text_color(t.dim).child(duration(now - when)))),
          );
      });

    // Over the cards: scroll thumbs, then each column's header and bottom edge as masks.
    const thumbs = cols.flatMap((c, i) => {
      const content = c.cards.length * (CARD + CARD_GAP);
      if (content <= view) return [];
      const h = Math.max(24, (view * view) / content);
      const y = top + (this.scroll[i] / (content - view)) * (view - h);
      return [div().absolute().left(laneX(i) + colW - 6).top(y).w(3).h(h).rounded(2).bg(t.input)];
    });
    const masks = cols.flatMap((c, i) => {
      const hidden = c.cards.length * (CARD + CARD_GAP) > view;
      return [
        h_flex()
          .id(`head-${c.id}`)
          .absolute()
          .left(laneX(i))
          .top(BAR)
          .w(colW)
          .h(HEAD)
          .px(12)
          .gap(7)
          .items_center()
          .rounded_t(10)
          .bg(t.chrome)
          .border_t(1)
          .border_x(1)
          .border_color(t.border)
          .text_size(12)
          .font_medium()
          .on_mouse_down("left", stop)
          .on_scroll_wheel((e, cx) => this.wheel(i, e, cx))
          .child(div().size(8).rounded(4).flex_none().bg(t[c.id] ?? t.dim))
          .child(div().text_color(t.foreground).child(c.label))
          .child(div().text_color(t.dim).child(String(c.cards.length)))
          .when(hidden, (el) => el.child(div().flex_1()).child(div().text_size(11).text_color(t.dim).child("scroll"))),
        div()
          .id(`foot-${c.id}`)
          .absolute()
          .left(laneX(i))
          .top(BAR + laneH - FOOT)
          .w(colW)
          .h(FOOT)
          .rounded_b(10)
          .bg(t.chrome)
          .border_b(1)
          .border_x(1)
          .border_color(t.border)
          .on_mouse_down("left", stop),
      ];
    });
    // Below the columns, so cards scrolled past the bottom stay hidden.
    const below = div()
      .id("below")
      .absolute()
      .left(0)
      .top(BAR + laneH)
      .w(width)
      .h(PAD)
      .bg(t.canvas)
      .on_mouse_down("left", stop);

    return div()
      .id("board")
      .relative()
      .size_full()
      .overflow_hidden()
      .bg(t.canvas)
      .on_size_change((size, cx) => {
        // Reported in window pixels; the px this mod draws are scaled by zoom.
        const z = Number(settings().zoom) || 1;
        this.size = { width: size.width / z, height: size.height / z };
        cx.notify();
      })
      .when(width > 0, (el) => el.children([...bodies, ...cards, ...thumbs, ...masks, below, this.bar(t, all, cx)]))
      .when(width > 0 && list.length === 0, (el) =>
        el.child(
          div()
            .absolute()
            .left(PAD)
            .top(top + 4)
            .w(colW - 16)
            .px(10)
            .text_size(12)
            .text_color(t.dim)
            .child(this.machine === undefined ? "No agents yet. Start one in a tab and its card shows up here." : "No agents on this machine."),
        ),
      );
  }
}
