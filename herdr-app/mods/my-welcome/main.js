// Startup splash: ">_ SR" in ANSI Shadow, black & white with a sweeping shine, for ~2.5 s.
// Two roles in one mod:
//   - launcher: sits in a zero-size block of the layout; its init() opens the splash once per launch
//   - splash:   the overlay it opens (props().overlay is set); draws the art and closes itself
// `shown` lives in module scope, which runs once per source version: once per app launch
// (saving this file hot-reloads it, so the splash replays, handy while tweaking).

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { closeOverlay, fonts, openOverlay, props, theme, checking } from "herdr";

const ART = [
  "██╗             ███████╗██████╗ ",
  "╚██╗            ██╔════╝██╔══██╗",
  " ╚██╗           ███████╗██████╔╝",
  " ██╔╝           ╚════██║██╔══██╗",
  "██╔╝███████╗    ███████║██║  ██║",
  "╚═╝ ╚══════╝    ╚══════╝╚═╝  ╚═╝",
];

const DURATION = 2600; // ms the splash stays
const FADE = 450;      // ms of fade in / out
const TICK = 33;      // ms per animation frame
const FONT_PX = 20;
const W = 600;
const H = 260;

let shown = false;

// Black & white with a sweeping shine: a soft white band crosses the art diagonally.
const BASE = 0.38;   // resting brightness of the letters (0-1)
const PEAK = 1.0;    // brightness at the centre of the shine
const BAND = 1.3;    // half-height of the shine, in rows
const SWEEPS = 3;    // passes across the art during DURATION (more = faster scan)
const DIM = 0.55;    // how dark the window gets behind the letters (0-1)
const SLANT = 0;     // rows the band shifts per column: 0 = straight top-to-bottom, e.g. 0.08 = slight diagonal
const EXTENT = ART.length + SLANT * ART[0].length; // rows the band has to travel

function gray(v) {
  const h = Math.round(255 * Math.max(0, Math.min(1, v))).toString(16).padStart(2, "0");
  return `#${h}${h}${h}`;
}

// brightness of cell (c, r) when the band's centre is at `pos`
function shine(c, r, pos) {
  const d = (r + c * SLANT - pos) / BAND;
  return BASE + (PEAK - BASE) * Math.exp(-d * d);
}

export default class Welcome extends View {
  init(p, cx) {
    this.overlay = (p ?? props() ?? {}).overlay ?? null;
    this.t0 = Date.now();
    this.elapsed = 0;
    if (this.overlay === null) {
      // launcher
      if (checking() || shown) return;
      shown = true;
      openOverlay({ mod: "my-welcome", kind: "dialog", frame: "none", width: 1, height: 1 });
      return;
    }
    // splash
    this.family = fonts().includes("JetBrainsMonoNL Nerd Font Mono") ? "JetBrainsMonoNL Nerd Font Mono" : "Menlo";
    cx.timer.every(TICK, (cx) => {
      this.elapsed = Date.now() - this.t0;
      if (this.elapsed >= DURATION) { closeOverlay(this.overlay); return; }
      cx.notify();
    });
  }

  render(cx) {
    if (this.overlay === null) return div().size(0);
    const t = theme();
    const e = this.elapsed;
    const alpha = Math.max(0, Math.min(1, e / FADE, (DURATION - e) / FADE));
    // band centre: starts above the art, exits below it, SWEEPS times
    const sweep = DURATION / SWEEPS;
    const pos = ((e % sweep) / sweep) * (EXTENT + 2 * BAND) - BAND;
    return v_flex()
      .size_full()
      .items_center()
      .justify_center()
      .bg(`#000000${Math.round(255 * DIM * alpha).toString(16).padStart(2, "0")}`)
      .child(
        v_flex().opacity(alpha).children(
          ART.map((line, r) =>
            h_flex().children(
              [...line].map((ch, c) =>
                div()
                  .font_family(this.family)
                  .text_size(FONT_PX)
                  .line_height(`${Math.round(FONT_PX * 1.3)}px`)
                  .whitespace_nowrap()
                  .text_color(gray(shine(c, r, pos)))
                  .child(ch === " " ? " " : ch),
              ),
            ),
          ),
        ),
      );
  }
}
