// Modified for NA29 Islands by NA29: interface and behavior.
// Licensed under Apache-2.0; see LICENSE, NOTICE and THIRD_PARTY.md.
// Personal status bar, pure rice (the sidebar and tab bar already say where you are):
//   ⌗ ▮▯▯▯▯▯▯▯▯▯ 7%  ▤ ▮▮▮▮▮▮▮▯▯▯ 76%  [███  ]▸ 73% ⚡   ⟳ 2  ! 1  thu 05 nov  [20:42]
// Left: CPU and memory (chip / memory-stick icons and meters) and a drawn
// battery, from ./stats.py every 4 s. Middle: today's Wispr Flow stats (./wispr.py, every 30 s). One color per module (cpu foam, memory rose, battery
// gold), red only when critical.
// Right: a tiny agent pulse (busy spinner, red ! when one needs you), the date and the time.

import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, theme, settings, exec, home, spaces, run, shared, setShared, notify, playSound } from "herdr";

// Personal settings (my-settings panel): which modules show, the clock format.
const R = (k, d) => (shared("rice") ?? {})[k] ?? d;

// Personal: cards and pills follow the Cards transparency slider (my-settings).
const glass = (c) => {
  const r = shared("rice") ?? {};
  const p = r["transparency.on"] === false ? 100 : (r["transparency.cards"] ?? 100);
  return p >= 100 || !/^#[0-9a-f]{6}$/i.test(c) ? c : c + Math.round((p / 100) * 255).toString(16).padStart(2, "0");
};

// Font rule: words in Geist, numbers and code in Geist Mono (one family, designed together).
const MONO = () => "Geist Mono";
const SANS = "Geist";
const CELLS = 10;
// Pomodoro, local dev servers, keep-awake (rice.json: bar.pomodoro, bar.servers, bar.awake, pomodoro.work,
// pomodoro.break in minutes, caffeinate.hours; all optional).
const POMO = { work: 25, break: 5 };
const AWAKE_HOURS = 8;
// The marker of OUR caffeinate (others, like Claude Code's, use other flags), so we only ever stop our own.
const AWAKE_PATTERN = "caffeinate -i -m -s -t";
// Only development tools count as "local servers": many other apps listen on localhost too.
const DEV = /^(node|nodejs|bun|deno|python[\d.]*|uvicorn|gunicorn|flask|ruby|puma|php|vite|next[\w-]*|nuxt|webpack|esbuild|http-server|live-server|jupyter[\w-]*|npm|pnpm|yarn)$/i;
// 3333 -> "3,333" (this runtime ignores toLocaleString formatting).
const commas = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export default class Status extends View {
  init(_props, cx) {
    this.stats = null;
    this.wispr = null;
    this.np = null;
    this.readNowPlaying(cx);
    cx.timer.every(2000, (cx) => this.readNowPlaying(cx));
    this.readWispr(cx);
    cx.timer.every(30000, (cx) => this.readWispr(cx));
    this.sample(cx);
    cx.timer.every(4000, (cx) => this.sample(cx)); // also keeps the clock fresh
    this.servers = [];
    this.awake = null;
    this.readServers(cx);
    this.readAwake(cx);
    cx.timer.every(6000, (cx) => { this.readServers(cx); this.readAwake(cx); });
    // The countdown only redraws once a second while a pomodoro is actually running.
    cx.timer.every(1000, (cx) => { this.pomoTick(); if (this.pomo().endsAt) cx.notify(); });
  }

  // ---- Pomodoro: work, then a break. State is kept in shared, so it survives a restart. ----
  pomo() {
    const s = shared("sleek-status.pomodoro") ?? {}, today = new Date().toDateString();
    return { phase: s.phase ?? "idle", endsAt: s.endsAt ?? null, remaining: s.remaining ?? null, done: s.day === today ? (s.done ?? 0) : 0, day: today };
  }

  setPomo(patch) { setShared("sleek-status.pomodoro", { ...this.pomo(), ...patch }); }

  pomoMs(phase) {
    const min = Number(R(phase === "break" ? "pomodoro.break" : "pomodoro.work", phase === "break" ? POMO.break : POMO.work));
    return Math.max(1, Number.isFinite(min) ? min : 25) * 60000;
  }

  // idle: start. running: pause. paused: resume.
  pomoClick() {
    const p = this.pomo(), now = Date.now();
    if (p.phase === "idle") this.setPomo({ phase: "work", endsAt: now + this.pomoMs("work"), remaining: null });
    else if (p.endsAt) this.setPomo({ endsAt: null, remaining: Math.max(1000, p.endsAt - now) });
    else this.setPomo({ endsAt: now + (p.remaining ?? this.pomoMs(p.phase)), remaining: null });
  }

  pomoReset() { this.setPomo({ phase: "idle", endsAt: null, remaining: null }); }

  pomoTick() {
    const p = this.pomo(), now = Date.now();
    if (!p.endsAt || now < p.endsAt) return;
    // Ended while the app was closed: don't ring minutes late.
    if (now - p.endsAt > 60000) return this.pomoReset();
    if (p.phase === "work") {
      this.setPomo({ phase: "break", endsAt: now + this.pomoMs("break"), remaining: null, done: p.done + 1 });
      notify({ title: "Pomodoro done", body: `Take a ${Math.round(this.pomoMs("break") / 60000)} min break`, level: "success" });
    } else {
      this.setPomo({ phase: "idle", endsAt: null, remaining: null });
      notify({ title: "Break over", body: "Ready for the next pomodoro", level: "info" });
    }
    playSound("done");
  }

  pomodoroModule(t) {
    const p = this.pomo(), now = Date.now();
    const ms = p.phase === "idle" ? this.pomoMs("work") : p.endsAt ? Math.max(0, p.endsAt - now) : (p.remaining ?? 0);
    const s = Math.ceil(ms / 1000), clock = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
    const paused = p.phase !== "idle" && !p.endsAt;
    const color = p.phase === "work" ? t.ansi1 : p.phase === "break" ? t.done : t.dim;
    const action = p.phase === "idle" ? "start" : p.endsAt ? "pause" : "resume";
    return h_flex().id("pomodoro").flex_none().gap(6).items_center().cursor_pointer()
      .when(paused || p.phase === "idle", (el) => el.opacity(0.65))
      .tooltip(`${p.done} pomodoro${p.done === 1 ? "" : "s"} today · click: ${action} · right-click: reset`)
      .on_click(() => this.pomoClick())
      .on_mouse_down("right", () => this.pomoReset())
      .child(svg("mods/sleek-status/timer.svg").size(13).flex_none().text_color(color))
      .child(div().text_color(p.phase === "idle" ? t.muted : t.foreground).child(clock))
      .when(p.phase !== "idle", (el) => el.child(div().font_family(SANS).text_color(t.dim).child(paused ? `${p.phase} · paused` : p.phase)))
      .when(p.done > 0, (el) => el.child(div().text_color(t.dim).child(`×${p.done}`)));
  }

  // ---- Local dev servers: what is listening on this Mac, only development tools. ----
  readServers(cx) {
    if (!R("bar.servers", true)) { this.servers = []; return; }
    cx.spawn(async (cx) => {
      try {
        const r = await exec("lsof", ["+c", "0", "-nP", "-iTCP", "-sTCP:LISTEN", "-F", "pcn"]);
        const found = new Map();
        let pid = null, cmd = "";
        for (const line of r.stdout.split("\n")) {
          const tag = line[0], v = line.slice(1);
          if (tag === "p") { pid = v; cmd = ""; }
          else if (tag === "c") cmd = v;
          else if (tag === "n" && DEV.test(cmd)) {
            const port = Number(v.slice(v.lastIndexOf(":") + 1));
            if (Number.isInteger(port) && port >= 1024 && !found.has(port)) found.set(port, { port, cmd, pid });
          }
        }
        this.servers = [...found.values()].sort((a, b) => a.port - b.port);
      } catch { this.servers = []; }
      cx.notify();
    });
  }

  serversModule(t) {
    const shown = this.servers.slice(0, 3), more = this.servers.length - shown.length;
    return h_flex().id("servers").flex_none().gap(8).items_center()
      .child(svg("mods/sleek-status/server.svg").size(13).flex_none().text_color(t.ansi2))
      .children(shown.map((s) => div().id(`srv-${s.port}`).flex_none().cursor_pointer().text_color(t.foreground)
        .tooltip(`${s.cmd} · pid ${s.pid} · click to open http://localhost:${s.port}`)
        .hover((h) => h.text_color(t.ansi2))
        .on_click(() => { exec("open", [`http://localhost:${s.port}`]).catch(() => {}); })
        .child(`:${s.port}`)))
      .when(more > 0, (el) => el.child(div().flex_none().text_color(t.dim)
        .tooltip(this.servers.slice(3).map((s) => `${s.cmd} :${s.port}`).join("\n")).child(`+${more}`)));
  }

  // ---- Keep the Mac awake: our own caffeinate, started detached and bounded in time. ----
  awakeHours() {
    const h = Number(R("caffeinate.hours", AWAKE_HOURS));
    return Math.max(0.25, Number.isFinite(h) ? h : AWAKE_HOURS);
  }

  readAwake(cx) {
    if (!R("bar.awake", true)) { this.awake = null; return; }
    cx.spawn(async (cx) => {
      try {
        const p = await exec("pgrep", ["-f", AWAKE_PATTERN]);
        const pid = p.code === 0 ? p.stdout.trim().split("\n")[0] : null;
        let on = false, left = 0;
        if (pid) {
          // "01:23 caffeinate -i -m -s -t 28800": time running, then the limit it was started with.
          const e = await exec("ps", ["-o", "etime=,command=", "-p", pid]);
          const m = /^\s*(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)\s+.*?-t\s+(\d+)/.exec(e.stdout);
          if (m) {
            const elapsed = Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3]) * 60 + Number(m[4]);
            on = true; left = Math.max(0, Number(m[5]) - elapsed);
          }
        }
        this.awake = { on, left };
      } catch { this.awake = { on: false, left: 0 }; }
      cx.notify();
    });
  }

  toggleAwake(cx) {
    const on = Boolean(this.awake?.on), secs = Math.round(this.awakeHours() * 3600);
    this.awake = { on: !on, left: secs }; // optimistic; the read below confirms it
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        if (on) await exec("pkill", ["-f", AWAKE_PATTERN]);
        else await exec("python3", ["-I", "-c", "import subprocess,sys;subprocess.Popen(['caffeinate','-i','-m','-s','-t',sys.argv[1]],start_new_session=True,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)", String(secs)]);
      } catch {}
      this.readAwake(cx);
    });
  }

  awakeModule(t) {
    const a = this.awake, on = Boolean(a?.on);
    const left = on ? (a.left >= 3600 ? `${Math.floor(a.left / 3600)}h${String(Math.floor((a.left % 3600) / 60)).padStart(2, "0")}` : `${Math.max(1, Math.floor(a.left / 60))}m`) : "";
    return h_flex().id("awake").flex_none().gap(6).items_center().cursor_pointer()
      .when(!on, (el) => el.opacity(0.55))
      .tooltip(on ? `Mac kept awake, ${left} left · click to let it sleep` : `Click to keep the Mac awake (up to ${this.awakeHours()} h)`)
      .on_click((_e, cx) => this.toggleAwake(cx))
      .child(svg("mods/sleek-status/coffee.svg").size(13).flex_none().text_color(on ? t.ansi3 : t.dim))
      .when(on, (el) => el.child(div().font_family(SANS).text_color(t.dim).child("awake")).child(div().text_color(t.foreground).child(left)));
  }

  sample(cx) {
    if (!R("bar.cpu", true) && !R("bar.memory", true) && !R("bar.battery", true)) return cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await exec("python3", ["-I", `${home()}/.config/herdr-app/mods/sleek-status/stats.py`]);
        if (r.code === 0) {
          this.stats = JSON.parse(r.stdout);
        }
      } catch {}
      cx.notify();
    });
  }

  // A module: its icon and a short segmented meter, in the module's own color.
  meter(t, icon, title, pct, color) {
    const lit = pct > 0 ? Math.max(1, Math.round((pct / 100) * CELLS)) : 0;
    return h_flex().id(`mod-${title}`).flex_none().gap(6).items_center().tooltip(`${title} ${Math.round(pct)}%`)
      .child(svg(icon).size(13).flex_none().text_color(color))
      // Sleek: a thin continuous bar.
      .child(div().w(52).h(4).flex_none().rounded(2).bg(t.border)
        .child(div().h_full().rounded(2).bg(color).w(pct > 0 ? `${Math.max(3, Math.min(100, pct))}%` : 0)))
      .child(div().text_color(t.muted).child(`${Math.round(pct)}%`));
  }

  // A drawn battery: an outline with a nub, filled to its level.
  battery(t, pct, charging, color) {
    const w = 22;
    return h_flex().id("mod-battery").flex_none().gap(6).items_center().tooltip(`battery ${pct}%${charging ? ", charging" : ""}`)
      .child(h_flex().flex_none().items_center()
        .child(div().w(w).h(11).p(1.5).rounded(3).border_1().border_color(color)
          .child(div().h_full().rounded(1).bg(color).w(Math.max(2, Math.round(((w - 5) * pct) / 100)))))
        .child(div().w(2).h(5).rounded_r(1).bg(color)))
      .child(div().text_color(t.muted).child(`${pct}%`))
      .when(charging, (el) => el.child(div().text_color(color).child("⚡")));
  }

  // What Spotify (or Apple Music) is playing, every 2 s. A player is asked only when it is
  // running (pgrep), so on a Mac without Spotify nothing happens and the module stays hidden.
  readNowPlaying(cx) {
    if (!R("bar.music", true)) { this.np = null; return; }
    cx.spawn(async (cx) => {
      try {
        const running = async (name) => (await exec("pgrep", ["-x", name])).code === 0;
        const which = (await running("Spotify")) ? "spotify" : (await running("Music")) ? "music" : null;
        if (!which) { this.np = null; cx.notify(); return; }
        const r = await exec("osascript", [`${home()}/.config/herdr-app/mods/sleek-status/np-${which}.applescript`]);
        const [player, state, title, artist, pos, dur] = (r.code === 0 ? r.stdout.trim() : "").split("\t");
        this.np = player && state && state !== "stopped" && title
          ? { player, state, title, artist, pos: parseFloat(pos) || 0, dur: parseFloat(dur) || 0 }
          : null;
      } catch { this.np = null; }
      cx.notify();
    });
  }

  control(cmd, cx) {
    const app = this.np?.player === "music" ? "Music" : "Spotify";
    cx.spawn(async (cx) => {
      try { await exec("osascript", ["-e", `tell application "${app}" to ${cmd}`]); } catch {}
      this.readNowPlaying(cx);
    });
  }

  // "♪ You're Under Arrest — ILLIT  ━━━━─── 0:28 / 3:01  ⏮ ⏯ ⏭": dim while paused.
  nowPlaying(t) {
    const n = this.np;
    const playing = n.state === "playing";
    const clock = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`;
    const W = 64;
    const filled = n.dur > 0 ? Math.max(2, Math.round((Math.min(n.pos, n.dur) / n.dur) * W)) : 0;
    const btn = (id, icon, cmd, tip) => div().id(id).p(3).rounded(4).flex_none().cursor_pointer().tooltip(tip)
      .text_color(t.dim).hover((h) => h.text_color(t.foreground).bg(t.hover))
      .on_click((_e, cx) => this.control(cmd, cx))
      .child(svg(`mods/sleek-status/${icon}.svg`).size(11));
    return h_flex().id("nowplaying").flex_none().gap(8).items_center().when(!playing, (el) => el.opacity(0.6))
      .child(h_flex().id("np-track").flex_none().gap(7).items_center().cursor_pointer()
        .tooltip(playing ? "Pause" : "Play").on_click((_e, cx) => this.control("playpause", cx))
        .child(svg("mods/sleek-status/music.svg").size(13).flex_none().text_color(playing ? t.done : t.dim))
        .child(div().max_w(220).truncate().font_family(SANS).text_color(t.foreground).child(n.title))
        .when(Boolean(n.artist), (el) => el.child(div().max_w(150).truncate().font_family(SANS).text_color(t.dim).child(`— ${n.artist}`))))
      .when(n.dur > 0, (el) => el
        .child(div().w(W).h(3).flex_none().rounded(2).bg(t.border).child(div().h_full().rounded(2).bg(t.done).w(filled)))
        .child(div().flex_none().text_color(t.dim).child(`${clock(n.pos)} / ${clock(n.dur)}`)))
      .when(R("bar.musicControls", true), (el) => el.child(h_flex().flex_none().gap(1).items_center()
        .child(btn("np-prev", "skip-back", "previous track", "Previous"))
        .child(btn("np-play", playing ? "pause" : "play", "playpause", playing ? "Pause" : "Play"))
        .child(btn("np-next", "skip-forward", "next track", "Next"))));
  }

  // Today's Wispr Flow numbers (./wispr.py reads its local database, read-only, counts only).
  readWispr(cx) {
    if (!R("bar.wispr", true)) { this.wispr = null; return; }
    cx.spawn(async (cx) => {
      try {
        const r = await exec("python3", ["-I", `${home()}/.config/herdr-app/mods/sleek-status/wispr.py`]);
        const w = r.code === 0 ? JSON.parse(r.stdout || "{}") : {};
        this.wispr = w.dictations != null ? w : null;
      } catch {}
      cx.notify();
    });
  }

  // "🎙 129 dictations · 3,333 words · 25m spoken": numbers in mono, words in Geist.
  wisprModule(t) {
    const w = this.wispr;
    const mins = Math.round(w.seconds / 60);
    const spoken = mins >= 60 ? `${Math.floor(mins / 60)}h${String(mins % 60).padStart(2, "0")}` : `${mins}m`;
    const item = (num, label, color = t.foreground) => h_flex().flex_none().gap(4).items_center()
      .child(div().text_color(color).child(num))
      .child(div().font_family(SANS).text_color(t.dim).child(label));
    const dot = () => div().flex_none().text_color(t.border).child("·");
    return h_flex().id("wispr").flex_none().gap(8).items_center()
      .tooltip("Wispr Flow today")
      .child(svg("mods/sleek-status/mic.svg").size(13).flex_none().text_color(t.ansi6))
      .child(item(commas(w.dictations), w.dictations === 1 ? "dictation" : "dictations"))
      .child(dot())
      .child(item(commas(w.words), "words"))
      .child(dot())
      .child(item(spoken, "spoken"));

  }

  render() {
    const t = theme();
    const list = agents();
    const busy = list.filter((a) => a.status === "working").length;
    const needs = list.filter((a) => a.status === "blocked").length;
    const now = new Date();
    // Built by hand: this runtime ignores toLocaleDateString's format options.
    const date = `${["sun", "mon", "tue", "wed", "thu", "fri", "sat"][now.getDay()]} ${String(now.getDate()).padStart(2, "0")} ${["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"][now.getMonth()]}`;

    // Three anchored zones, like polybar/waybar: left = system, centre = now playing (truly
    // centred: the two sides share the leftover width equally), right = Wispr, then date/time.
    // Nothing drifts when a title or a count changes width; empty zones just stay empty.
    const [cpuOn, memOn, batOn] = [R("bar.cpu", true), R("bar.memory", true), R("bar.battery", true)];
    const system = this.stats && (cpuOn || memOn || (batOn && this.stats.battery != null)) ? h_flex().flex_none().gap(12).items_center()
      // One color per module, red only when critical: cpu foam, memory rose, battery gold.
      .when(cpuOn, (el) => el.child(this.meter(t, "mods/sleek-status/cpu.svg", "cpu", this.stats.cpu, this.stats.cpu >= 85 ? t.blocked : t.ansi4)))
      .when(memOn, (el) => el.child(this.meter(t, "mods/sleek-status/memory.svg", "memory", this.stats.mem, this.stats.mem >= 90 ? t.blocked : t.ansi6)))
      .when(batOn && this.stats.battery != null, (el) => el.child(this.battery(t, this.stats.battery, this.stats.charging,
        this.stats.battery <= 15 && !this.stats.charging ? t.blocked : t.ansi3))) : null;
    const h = now.getHours(), mm = String(now.getMinutes()).padStart(2, "0");
    const time = R("bar.clock24", true) ? `${String(h).padStart(2, "0")}:${mm}` : `${h % 12 || 12}:${mm} ${h < 12 ? "am" : "pm"}`;
    const [agentsOn, dateOn, timeOn] = [R("bar.agents", true), R("bar.date", true), R("bar.time", true)];
    const clockShown = (agentsOn && (busy > 0 || needs > 0)) || dateOn || timeOn;
    const clock = h_flex().flex_none().gap(12).items_center()
      // Agent pulse: only when something is going on.
      .when(agentsOn && busy > 0, (el) => el.child(h_flex().flex_none().gap(4).items_center()
        .child(svg("mods/workspace-chrome/spinner.svg").size(10).text_color(t.working).spin(900))
        .child(div().text_color(t.working).child(String(busy)))))
      .when(agentsOn && needs > 0, (el) => el.child(div().flex_none().font_bold().text_color(t.blocked).child(`! ${needs}`)))
      .when(dateOn, (el) => el.child(div().flex_none().font_family(SANS).text_color(t.dim).child(date)))
      // Time: plain, bright.
      .when(timeOn, (el) => el.child(div().flex_none().text_color(t.foreground).font_semibold().child(time)));
    // Sleek experiment: each group is a soft pill in the panes' own background on the bar.
    const pill = (el) => h_flex().flex_none().h(24).px(11).items_center().rounded(8).bg(glass(t.background)).child(el);
    return h_flex().size_full().px(8).gap(12).items_center()
      .font_family(MONO()).text_size(11.5).text_color(t.muted)
      .child(h_flex().flex_1().min_w(0).gap(8).items_center().justify_start()
        .when(Boolean(system), (el) => el.child(pill(system)))
        .when(R("bar.awake", true) && Boolean(this.awake), (el) => el.child(pill(this.awakeModule(t))))
        .when(R("bar.servers", true) && this.servers.length > 0, (el) => el.child(pill(this.serversModule(t)))))
      .child(h_flex().flex_none().items_center().when(Boolean(this.np) && R("bar.music", true), (el) => el.child(pill(this.nowPlaying(t)))))
      .child(h_flex().flex_1().min_w(0).gap(8).items_center().justify_end()
        .when(R("bar.pomodoro", true), (el) => el.child(pill(this.pomodoroModule(t))))
        .when(Boolean(this.wispr) && R("bar.wispr", true), (el) => el.child(pill(this.wisprModule(t))))
        .when(clockShown, (el) => el.child(pill(clock))));
  }
}
