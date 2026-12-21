// Flow: a user journey across real product screens, played from one timetable of steps.
//
// The cursor (a fingertip on phones) presses real buttons cut out of the screenshot, fields take
// typed text, figures roll up and land on the screenshot's own pixels, cards lift out of the page,
// and the next screen arrives as a side sheet, a pop-up growing from the clicked button, a page
// push or a dissolve. A screen can build itself from its parts (cards, rows and charts rising into
// place in reading order), and a full-page picture scrolls inside the device. The camera follows
// the action: wide, in on each step, wide again when the screen changes. Every frame is a pure
// function of t; pixel measurements are cached per picture.
//
// Ideas, credited: every action causes a visible change, one actor carries across screens, parts
// lift out of a recognisable screen, the camera leaves fast and lands slow (motion-video-kit by
// echris6, MIT); wide, then the action, then wide, and feedback is never faked (huashu-motion by
// alchaincyf, MIT); press and success timings per personality (LottieFiles motion-design-skill,
// MIT). One timetable driving the cursor and the controls, a large cursor with about a second per
// action and numbers that roll fast then slow follow techniques seen in video-talkcraft; this code
// is written from scratch.

import * as D from "./draw";
import type { Ctx } from "./draw";
import { clamp, ease, formatNumber, lerp, remap, spring, springSteps } from "./lib";
import * as FX from "./fx";
import { M, arr, clipShell, deviceShell, frameAspect, headColors, riseWords, scaleAbout, shellIsland, sp, spCalm, str, type FrameKind, type SceneCtx, type Shell, type Template } from "./scenes";

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
type Via = "sheet" | "grow" | "push" | "fade" | "cut";
type Kind = "click" | "type" | "count" | "lift" | "point" | "toast" | "go" | "assemble" | "scroll";
const KINDS: Kind[] = ["click", "type", "count", "lift", "point", "toast", "go", "assemble", "scroll"];

interface Step {
  i: number;
  at: number;
  kind: Kind;
  box?: Box;
  screen: number;
  text: string;
  label: string;
  sub: string;
  icon: string;
  value: number;
  from: number;
  prefix: string;
  suffix: string;
  decimals: number;
  until: number;
  zoom?: number;
  /** assemble: the parts that build the screen (none: found from the picture). */
  parts?: Box[];
  /** scroll: where the page comes to rest, 0 (top) to 1 (bottom). */
  scrollTo?: number;
  /** count: "roll" rolls every digit in its own column (an odometer) instead of counting the whole figure. */
  digits?: "roll";
  /** lift and point: a border beam of light travels round the part. */
  beam?: boolean;
  /** count: when the drawn figure hands back to the screenshot's own pixels. */
  handover?: number;
}

interface Go {
  at: number;
  from: number;
  to: number;
  via: Via;
  dur: number;
  box?: Box;
  origin?: Box;
}

interface Caption {
  at: number;
  text: string;
  highlight: string[];
}

interface Plan {
  screens: { id: string; url: string }[];
  steps: Step[];
  goes: Go[];
  captions: Caption[];
  /** Per screen: full-page pictures taller than the device window scroll inside it (filled in by the template). */
  pages?: Page[];
}

/** A screen's page inside the device window. Heights are in units of the page width. */
interface Page {
  tall: boolean;
  /** page height / width */
  ar: number;
  /** window height / width */
  win: number;
  /** scroll targets over time, 0 = top, 1 = bottom */
  keys: { at: number; to: number }[];
}

/** A picture placed on the stage: image fraction (nx, ny) lands at (dx + nx·dw, dy + ny·dh). */
interface Place {
  dx: number;
  dy: number;
  dw: number;
  dh: number;
  /** Scale for labels and rings drawn inside a zoomed phone, so they keep their size on the stage. */
  ui?: number;
  /** The device screen: labels stay inside it. */
  view?: { x: number; y: number; w: number; h: number };
  /** Already placed for a whole picture (a pop-up growing): don't scroll it. */
  fixed?: boolean;
}

const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(+v) ? +v : d);

function toBox(v: any): Box | undefined {
  if (!v || typeof v !== "object") return undefined;
  const x = num(v.x, NaN);
  const y = num(v.y, NaN);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined;
  const bx = clamp(x);
  const by = clamp(y);
  return { x: bx, y: by, w: clamp(num(v.w, 0.08), 0.004, 1 - bx), h: clamp(num(v.h, 0.04), 0.004, 1 - by) };
}

const DUR: Record<Via, number> = { sheet: 0.6, grow: 0.62, push: 0.66, fade: 0.42, cut: 0 };

/** "Open *any* invoice" → text without the stars, and the starred words as highlights. */
function parseCaption(raw: string): { text: string; highlight: string[] } {
  const highlight: string[] = [];
  const text = raw.replace(/\*([^*]+)\*/g, (_, w: string) => {
    highlight.push(...w.split(/\s+/));
    return w;
  });
  return { text, highlight };
}

/** Reads the props into screens, steps sorted by time (each on the screen showing then), screen changes and captions. */
export function planFlow(p: Record<string, any>, d: number): Plan {
  const screens = arr(p.screens)
    .map((v: any) => (typeof v === "string" ? { id: v, url: str(p.url) } : v && typeof v === "object" ? { id: str(v.image ?? v.media ?? v.id), url: str(v.url ?? p.url) } : null))
    .filter((v): v is { id: string; url: string } => !!v && !!v.id)
    .slice(0, 4);
  if (!screens.length && p.image) screens.push({ id: str(p.image), url: str(p.url) });
  const raw = arr(p.steps)
    .map((s: any, i: number) => ({ s, i }))
    .filter(({ s }) => s && typeof s === "object" && KINDS.includes(str(s.do ?? s.kind ?? s.action) as Kind))
    .sort((a, b) => num(a.s.at) - num(b.s.at) || a.i - b.i);
  const steps: Step[] = [];
  const goes: Go[] = [];
  const captions: Caption[] = [];
  if (p.title) captions.push({ at: 0.1, ...parseCaption(str(p.title)) });
  let cur = 0;
  let lastClick: Step | undefined;
  for (const { s, i } of raw) {
    const kind = str(s.do ?? s.kind ?? s.action) as Kind;
    const at = clamp(num(s.at), 0, d);
    const box = toBox(s.box ?? (s.x !== undefined ? s : undefined));
    const st: Step = {
      i,
      at,
      kind,
      box,
      screen: cur,
      text: str(s.text),
      label: str(s.label),
      sub: str(s.sub),
      icon: str(s.icon, "circle-check"),
      value: num(s.value),
      from: num(s.from),
      prefix: str(s.prefix),
      suffix: str(s.suffix),
      decimals: clamp(Math.round(num(s.decimals)), 0, 4),
      until: 0,
      zoom: s.zoom !== undefined && Number.isFinite(+s.zoom) ? clamp(+s.zoom, 1, 3) : undefined,
      digits: s.digits === "roll" ? "roll" : undefined,
      beam: s.beam === true ? true : undefined,
    };
    if (kind === "assemble") {
      const parts = arr(s.parts).map(toBox).filter((b): b is Box => !!b);
      if (parts.length) st.parts = parts.slice(0, 24);
    }
    if (kind === "scroll") {
      const to = num(s.to, NaN);
      if (Number.isFinite(to)) st.scrollTo = clamp(to);
    }
    if (kind === "go") {
      const to = typeof s.to === "number" ? clamp(Math.round(s.to), 0, screens.length - 1) : screens.findIndex((x) => x.id === str(s.to ?? s.screen ?? s.image));
      if (to < 0 || to === cur) continue;
      const via = (["sheet", "grow", "push", "fade", "cut"].includes(str(s.via)) ? str(s.via) : "fade") as Via;
      const origin = lastClick && lastClick.screen === cur && at - lastClick.at < 2.2 ? lastClick.box : undefined;
      goes.push({ at, from: cur, to, via, dur: DUR[via] * M().settle, box: st.box, origin });
      cur = to;
      st.screen = to;
    }
    if (s.caption) captions.push({ at: Math.max(0.1, at - 0.3), ...parseCaption(str(s.caption)) });
    if (kind === "click") lastClick = st;
    steps.push(st);
  }
  // how long the passing steps stay up: until the next step, within limits
  for (let k = 0; k < steps.length; k++) {
    const st = steps[k];
    const next = steps.slice(k + 1).find((x) => x.kind !== "toast");
    const given = num(raw.find((r) => r.i === st.i)?.s.until, NaN);
    // a lifted or marked part settles before the camera sets off for the next action
    const clear = next ? next.at - (next.kind === "click" || next.kind === "type" ? 0.95 : next.kind === "go" ? 0.15 : 0.6) : Infinity;
    const def =
      st.kind === "toast" ? st.at + 2.6 : st.kind === "lift" ? Math.min(st.at + 2.2, clear) : st.kind === "point" ? Math.min(st.at + 2.4, clear) : st.kind === "assemble" ? st.at + 1.4 : st.at + 0.6;
    st.until = Number.isFinite(given) && given > st.at ? given : Math.max(st.at + 0.8, def);
    if (st.kind === "count") {
      // a lift redraws the part from the picture and a screen change takes it away, so the figure is handed back first
      const redraw = steps.slice(k + 1).find((x) => x.screen === st.screen && (x.kind === "lift" || x.kind === "go"));
      st.handover = Math.max(st.at + 1.25, Math.min(st.at + 1.55, redraw ? redraw.at - 0.25 : Infinity));
    }
  }
  captions.sort((a, b) => a.at - b.at);
  return { screens, steps, goes, captions };
}

// ---------------------------------------------------------------- reading the screenshot's pixels

interface Line {
  /** Text extent in image pixels; base is the baseline, top the cap or ascender line. */
  x0: number;
  x1: number;
  top: number;
  base: number;
  bottom: number;
  ink: string;
  bgL: string;
  bgR: string;
  align: "left" | "right";
  /** Each separate glyph of the line, left to right, as [x0, x1] in image pixels (a figure's characters). */
  glyphs: [number, number][];
}

const lineCache = new Map<string, Line | null>();
const ringCache = new Map<string, string>();

type Img = CanvasImageSource & { width: number; height: number };

function readPixels(img: Img, sx: number, sy: number, sw: number, sh: number, maxW = 560) {
  const f = Math.min(1, maxW / Math.max(1, sw));
  const w = Math.max(2, Math.round(sw * f));
  const h = Math.max(2, Math.round(sh * f));
  const cv = new OffscreenCanvas(w, h);
  const g = cv.getContext("2d", { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;
  g.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  return { data: g.getImageData(0, 0, w, h).data, w, h, f };
}

const rgbStr = (c: number[]) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;

/** The most common colour among the pixels `pick` lets through (4-bit buckets, then the bucket's average). */
function modeColour(data: Uint8ClampedArray, w: number, h: number, pick: (x: number, y: number) => boolean): number[] | null {
  const counts = new Map<number, number[]>();
  let best = -1;
  let bestN = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!pick(x, y)) continue;
      const o = (y * w + x) * 4;
      const key = ((data[o] >> 4) << 8) | ((data[o + 1] >> 4) << 4) | (data[o + 2] >> 4);
      let e = counts.get(key);
      if (!e) counts.set(key, (e = [0, 0, 0, 0]));
      e[0] += data[o];
      e[1] += data[o + 1];
      e[2] += data[o + 2];
      e[3]++;
      if (e[3] > bestN) {
        bestN = e[3];
        best = key;
      }
    }
  }
  const e = counts.get(best);
  return e ? [e[0] / e[3], e[1] / e[3], e[2] / e[3]] : null;
}

/**
 * Finds the text line in a box of the screenshot: the tallest line for a figure, the line nearest
 * the middle for a field (skipping a leading icon). Returns its extent, ink colour and the
 * background on each side, so a counter or typed text can sit exactly where the real text is.
 */
function findLine(img: Img, key: string, box: Box, mode: "number" | "field"): Line | null {
  const ck = `${key}|${box.x.toFixed(4)},${box.y.toFixed(4)},${box.w.toFixed(4)},${box.h.toFixed(4)}|${mode}`;
  if (lineCache.has(ck)) return lineCache.get(ck)!;
  let out: Line | null = null;
  try {
    out = measureLine(img, box, mode);
  } catch {
    out = null;
  }
  lineCache.set(ck, out);
  return out;
}

function measureLine(img: Img, box: Box, mode: "number" | "field"): Line | null {
  const X = box.x * img.width;
  const Y = box.y * img.height;
  const W = box.w * img.width;
  const H = box.h * img.height;
  if (W < 4 || H < 4) return null;
  const { data, w, h, f } = readPixels(img, X, Y, W, H);
  const bg = modeColour(data, w, h, () => true);
  if (!bg) return null;
  const dist = (o: number) => Math.hypot(data[o] - bg[0], data[o + 1] - bg[1], data[o + 2] - bg[2]);
  const TH = 58;
  const m = Math.min(3, Math.floor(w / 20));
  const inkAt = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let n = 0;
    for (let x = m; x < w - m; x++) if (dist((y * w + x) * 4) > TH) n++;
    // borders and dividers run right across the box; they aren't text
    if (n > 0.82 * (w - 2 * m)) continue;
    for (let x = m; x < w - m; x++) if (dist((y * w + x) * 4) > TH) inkAt[y * w + x] = 1;
  }
  // 1. bands of rows with ink
  const rowN = (y: number, a: number, b: number) => {
    let n = 0;
    for (let x = a; x <= b; x++) n += inkAt[y * w + x];
    return n;
  };
  const bands: [number, number][] = [];
  let start = -1;
  for (let y = 0; y <= h; y++) {
    const on = y < h && rowN(y, m, w - m - 1) > 0;
    if (on && start < 0) start = y;
    if (!on && start >= 0) {
      bands.push([start, y - 1]);
      start = -1;
    }
  }
  // 2. in each band, column groups (table columns, label and figure), then the text lines inside each group
  const colGap = Math.max(6, Math.round(0.02 * w));
  interface Cand { top: number; bottom: number; base: number; capH: number; x0: number; x1: number; strength: number }
  const cands: Cand[] = [];
  for (const [b0, b1] of bands) {
    const cols: number[] = [];
    for (let x = m; x < w - m; x++) {
      let any = 0;
      for (let y = b0; y <= b1 && !any; y++) any = inkAt[y * w + x];
      if (any) cols.push(x);
    }
    const groups: [number, number][] = [];
    for (const x of cols) {
      const g = groups[groups.length - 1];
      if (g && x - g[1] <= colGap) g[1] = x;
      else groups.push([x, x]);
    }
    for (const [g0, g1] of groups) {
      let l0 = -1;
      for (let y = b0; y <= b1 + 1; y++) {
        const n = y <= b1 ? rowN(y, g0, g1) : 0;
        if (n > 0 && l0 < 0) l0 = y;
        if (n === 0 && l0 >= 0) {
          const l1 = y - 1;
          let mx = 0;
          for (let yy = l0; yy <= l1; yy++) mx = Math.max(mx, rowN(yy, g0, g1));
          let dense = l0;
          for (let yy = l0; yy <= l1; yy++) if (rowN(yy, g0, g1) >= 0.35 * mx) dense = yy;
          let x0 = g1;
          let x1 = g0;
          let dsum = 0;
          let dn = 0;
          for (let yy = l0; yy <= l1; yy++) {
            for (let x = g0; x <= g1; x++) {
              if (inkAt[yy * w + x]) {
                if (x < x0) x0 = x;
                if (x > x1) x1 = x;
                dsum += dist((yy * w + x) * 4);
                dn++;
              }
            }
          }
          const capH = dense + 1 - l0;
          if (capH >= 4 && x1 > x0) cands.push({ top: l0, bottom: l1, base: dense + 1, capH, x0, x1, strength: dn ? dsum / dn : 0 });
          l0 = -1;
        }
      }
    }
  }
  if (!cands.length) return null;
  let pick = cands[0];
  if (mode === "number") {
    // the figure is the biggest, strongest run of text in the box: tall, dark and wide (icons and badges are narrow)
    const score = (cd: Cand) => cd.capH * cd.strength * Math.min(1, (cd.x1 - cd.x0) / (cd.capH * 4));
    for (const cd of cands) if (score(cd) > score(pick)) pick = cd;
  } else {
    // the field's text: near the middle, and wider than an icon
    const mid = h / 2;
    const score = (cd: Cand) => Math.abs((cd.top + cd.bottom) / 2 - mid) - (cd.x1 - cd.x0 > cd.capH * 2 ? h : 0);
    for (const cd of cands) if (score(cd) < score(pick)) pick = cd;
  }
  let x0 = pick.x0;
  const x1 = pick.x1;
  if (mode === "field") {
    // a leading icon joined to the text: skip a small first piece followed by a wide gap
    let firstEnd = -1;
    let gapStart = -1;
    for (let x = pick.x0; x <= pick.x1; x++) {
      let any = 0;
      for (let y = pick.top; y <= pick.bottom && !any; y++) any = inkAt[y * w + x];
      if (any) {
        if (gapStart >= 0 && x - gapStart > pick.capH * 0.55 && firstEnd - pick.x0 < pick.capH * 1.6) {
          x0 = x;
          break;
        }
        if (gapStart >= 0) break;
        firstEnd = x;
      } else if (firstEnd >= 0 && gapStart < 0) gapStart = x;
    }
  }
  // ink colour: the strongest ink pixels of the line
  let maxD = 0;
  for (let y = pick.top; y <= pick.bottom; y++) for (let x = x0; x <= x1; x++) if (inkAt[y * w + x]) maxD = Math.max(maxD, dist((y * w + x) * 4));
  const sum = [0, 0, 0, 0];
  for (let y = pick.top; y <= pick.bottom; y++) {
    for (let x = x0; x <= x1; x++) {
      const o = (y * w + x) * 4;
      if (inkAt[y * w + x] && dist(o) >= 0.6 * maxD) {
        sum[0] += data[o];
        sum[1] += data[o + 1];
        sum[2] += data[o + 2];
        sum[3]++;
      }
    }
  }
  const ink = sum[3] ? [sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3]] : [20, 23, 28];
  const pad = Math.max(2, Math.round(pick.capH * 0.3));
  const yA = Math.max(0, pick.top - pad);
  const yB = Math.min(h - 1, pick.bottom + pad);
  const xm = (x0 + x1) / 2;
  const near = (x: number, y: number, a: number, b: number) => y >= yA && y <= yB && x >= a && x <= b && !inkAt[y * w + x];
  const bgL = modeColour(data, w, h, (x, y) => near(x, y, Math.max(0, x0 - pad * 2), xm)) ?? bg;
  const bgR = modeColour(data, w, h, (x, y) => near(x, y, xm, Math.min(w - 1, x1 + pad * 2))) ?? bg;
  const leftGap = x0;
  const rightGap = w - 1 - x1;
  const align = mode === "number" && rightGap < leftGap * 0.5 && rightGap < 0.22 * w ? "right" : "left";
  const toX = (v: number) => X + v / f;
  const toY = (v: number) => Y + v / f;
  // the separate glyphs (columns of ink with clear space between), so a drawn figure can sit on the picture's own
  // character positions
  const glyphs: [number, number][] = [];
  for (let x = x0; x <= x1; x++) {
    let any = 0;
    for (let y = pick.top; y <= pick.bottom && !any; y++) any = inkAt[y * w + x];
    const g = glyphs[glyphs.length - 1];
    if (any && g && g[1] === x - 1) g[1] = x;
    else if (any) glyphs.push([x, x]);
  }
  return { x0: toX(x0), x1: toX(x1 + 1), top: toY(pick.top), base: toY(pick.base), bottom: toY(pick.bottom + 1), ink: rgbStr(ink), bgL: rgbStr(bgL), bgR: rgbStr(bgR), align, glyphs: glyphs.map(([a, b]) => [toX(a), toX(b + 1)] as [number, number]) };
}

/** The colour just outside a box (what shows round a button while it is pressed smaller). */
function ringColour(img: Img, key: string, box: Box): string {
  const ck = `${key}|${box.x.toFixed(4)},${box.y.toFixed(4)},${box.w.toFixed(4)},${box.h.toFixed(4)}`;
  const hit = ringCache.get(ck);
  if (hit) return hit;
  let col = "#FFFFFF";
  try {
    const padPx = 12;
    const X = Math.max(0, box.x * img.width - padPx);
    const Y = Math.max(0, box.y * img.height - padPx);
    const W = Math.min(img.width - X, box.w * img.width + 2 * padPx);
    const H = Math.min(img.height - Y, box.h * img.height + 2 * padPx);
    const { data, w, h } = readPixels(img, X, Y, W, H, 360);
    const r = Math.max(1, Math.round(w * 0.02));
    const c = modeColour(data, w, h, (x, y) => x < r || y < r || x >= w - r || y >= h - r);
    if (c) col = rgbStr(c);
  } catch {
    /* keep white */
  }
  ringCache.set(ck, col);
  return col;
}

// ---------------------------------------------------------------- the template

const BLUE = "#1371FF";
const GREEN = "#16A34A";

export const flow: Template = (c) => {
  const { ctx, s, p, pal, t, d } = c;
  const u = s.u;
  const plan = planFlow(p, d);
  if (!plan.screens.length) {
    c.warn(`Scene "${c.scene.id}" (flow) needs props.screens with at least one screenshot.`);
    return;
  }
  const ar = windowAspect(c, plan, p);
  const kind: FrameKind = (["browser", "phone", "none"].includes(str(p.frame)) ? str(p.frame) : ar < 0.8 ? "phone" : "browser") as FrameKind;
  const phone = kind === "phone";

  // ---- layout: captions and the device frame
  const caps = plan.captions;
  const hasText = !!(caps.length || p.kicker);
  const titleSize = (s.portrait ? 74 : s.landscape ? 74 : 58) * u;
  let textBox = { x: s.safe.x, y: s.safe.y, w: s.safe.w };
  let area = { x: s.safe.x, y: s.safe.y, w: s.safe.w, h: s.safe.h };
  const kickH = p.kicker ? 58 * u : 0;
  const capW = s.landscape ? s.safe.w * 0.32 : s.safe.w;
  const capH = caps.reduce((mx, cp) => Math.max(mx, D.layoutText(ctx, cp.text, 0, 0, { maxWidth: capW, size: titleSize, weight: 500, maxLines: 3, lineHeight: 1.08 }).height), 0);
  if (hasText) {
    if (s.landscape) {
      textBox = { x: s.safe.x, y: s.safe.y + s.safe.h / 2 - (kickH + capH) / 2, w: capW };
      area = { x: s.safe.x + s.safe.w * 0.37, y: s.safe.y - 20 * u, w: s.safe.w * 0.63, h: s.safe.h + 40 * u };
    } else {
      const th = kickH + capH + 52 * u;
      area = { x: s.safe.x, y: s.safe.y + th, w: s.safe.w, h: s.safe.h - th };
    }
  }
  // phone screens from the library start below the status bar, so the frame adds one above them
  const BAR = phone ? 0.12 : 0;
  const fwOverH = frameAspect(kind, phone ? 1 / (1 / ar + BAR) : ar);
  const crop = !s.landscape && !phone && ar > 1.2 && p.crop !== false;
  let fw = area.w;
  let fh = fw / fwOverH;
  if (crop) fh = Math.min(area.h, fw / (s.portrait ? 0.62 : 1.02));
  if (fh > area.h) {
    fh = area.h;
    fw = fh * fwOverH;
  }
  if (phone) {
    fw = Math.min(fw, (s.landscape ? 520 : 700) * u);
    fh = fw / fwOverH;
    if (fh > area.h) {
      fh = area.h;
      fw = fh * fwOverH;
    }
  }
  const fx = area.x + (area.w - fw) / 2;
  const fy = s.landscape || !hasText ? area.y + (area.h - fh) / 2 : area.y;

  // the screen rectangle at rest (needed for camera maths before the shell is drawn), and the picture inside it
  const probe = restScreen(kind, fx, fy, fw, fh);
  const pic = { x: probe.x, y: probe.y + BAR * probe.w, w: probe.w, h: probe.h - BAR * probe.w };
  const bw = crop ? Math.max(probe.w, probe.h * ar) : probe.w;
  const bh = crop ? bw / ar : probe.h;
  planPages(c, plan, phone ? pic.h / pic.w : bh / bw);

  // ---- camera: wide, in on each step, wide again when the screen changes
  const clampC = (v: number, visible: number) => (visible >= 1 ? 0.5 : clamp(v, visible / 2, 1 - visible / 2));
  const wideKey = (at: number) => ({ at, cx: phone ? 0.5 : clampC(0.5, probe.w / bw), cy: phone ? 0.5 : clampC(0.5, probe.h / bh), z: 1 });
  const keys: { at: number; cx: number; cy: number; z: number }[] = [];
  const camOff = p.camera === false || p.camera === "wide";
  for (const st of plan.steps) {
    if (st.kind === "go") {
      keys.push(wideKey(st.at - 0.05));
      continue;
    }
    // a screen building itself or a page scrolling reads best from wide
    if (st.kind === "assemble" || st.kind === "scroll") {
      if (!camOff) keys.push(wideKey(Math.max(0, st.at - 0.1)));
      continue;
    }
    if (!st.box || camOff || st.kind === "toast") continue;
    const b = winBox(plan, st, focusBox(c, plan, st));
    const lead = st.kind === "click" || st.kind === "type" ? 0.8 : 0.55;
    let z: number;
    if (phone) z = st.zoom ?? clamp(Math.min((0.55 * area.w) / (b.w * probe.w), (0.42 * area.h) / (b.h * pic.h)), 1, 1.45);
    else z = st.zoom ?? clamp(Math.min((0.42 * probe.w) / (b.w * bw), (0.5 * probe.h) / (b.h * bh)), 1, st.kind === "lift" ? 1.6 : 2.5);
    const cxv = b.x + b.w / 2;
    const cyv = b.y + b.h / 2;
    keys.push({ at: Math.max(0.45, st.at - lead), cx: phone ? cxv : clampC(cxv, probe.w / (bw * z)), cy: phone ? cyv : clampC(cyv, probe.h / (bh * z)), z });
  }
  const k0 = wideKey(0);
  const settle = 0.95 * M().settle;
  const cx = springSteps(t, k0.cx, keys.map((k) => ({ at: k.at, to: k.cx })), settle);
  const cy = springSteps(t, k0.cy, keys.map((k) => ({ at: k.at, to: k.cy })), settle);
  // after the last action the camera keeps pushing in slowly, so the closing hold never freezes
  const lastAct = plan.steps.reduce((m, st) => (st.kind === "toast" ? m : Math.max(m, st.at)), 0);
  const tail = 1 + 0.05 * clamp((t - lastAct - 0.9) / 2.6);
  const z = springSteps(t, 1, keys.map((k) => ({ at: k.at, to: k.z })), settle) * tail;

  // ---- captions
  if (hasText) {
    const x = textBox.x;
    let y = s.landscape ? textBox.y : s.safe.y;
    if (p.kicker) {
      const ks = 26 * u;
      D.kicker(ctx, str(p.kicker), x, y + ks, ks, pal.muted, pal.accent, sp(t - 0.1, 0.6));
      y += kickH;
    }
    caps.forEach((cp, i) => {
      const next = caps[i + 1]?.at ?? Infinity;
      if (t < cp.at - 0.02) return;
      const out = clamp(remap(t, next - 0.3, next - 0.04, 1, 0));
      if (out <= 0) return;
      const l = D.layoutText(ctx, cp.text, x, y, { maxWidth: capW, size: titleSize, weight: 500, maxLines: 3, highlight: cp.highlight, lineHeight: 1.08 });
      const col = headColors(c, cp.highlight.length > 0);
      ctx.save();
      ctx.globalAlpha *= out;
      ctx.translate(0, -(1 - out) * 26 * u);
      riseWords(c, l, cp.at, { color: col.color, hl: col.hl, dimAlpha: col.dimAlpha });
      ctx.restore();
    });
  }

  // ---- the device, its screens and the actor
  const firstStep = plan.steps.length ? plan.steps[0].at : d;
  const tiltMode = p.tilt ?? (D.activeLook().tilt ? (s.landscape ? "left" : "back") : "none");
  const flat = Math.max(spCalm(t - (firstStep - 1.0), 0.9), clamp((z - 1) * 5));
  const tilt = D.tiltFor(tiltMode, spCalm(t - 0.1, 1.6), t, flat);

  const device = (g: Ctx) => {
    const ep = sp(t - 0.15, 0.95);
    g.save();
    g.globalAlpha *= clamp(ep * 1.4);
    g.translate(0, (1 - ep) * 70 * u);
    scaleAbout(g, fx + fw / 2, fy + fh / 2, 0.94 + 0.06 * ep);
    // phones: the camera moves the whole device; clip so it never covers the captions
    if (phone) {
      g.save();
      const m = 40 * u;
      g.beginPath();
      if (s.landscape) g.rect(area.x - m, -s.H, s.W * 2, s.H * 3);
      else g.rect(-s.W, area.y - m, s.W * 3, s.H * 2);
      g.clip();
      const o = phoneCam(pic, { x: fx, y: fy, w: fw, h: fh }, cx, cy, z, area);
      g.translate(o.x, o.y);
      g.scale(z, z);
    }
    // the browser bar shows the address of the screen showing now
    const shell = deviceShell(c, g, kind, fx, fy, fw, fh, str(plan.screens[screenAt(plan, t)]?.url || plan.screens[0].url, "app.taxstreem.com"));
    const scr = shell.screen;
    const base: Place = phone
      ? { dx: scr.x, dy: scr.y + BAR * scr.w, dw: scr.w, dh: scr.h - BAR * scr.w, ui: 1 / z, view: scr }
      : { dx: scr.x + scr.w / 2 - cx * bw * z, dy: scr.y + scr.h / 2 - cy * bh * z, dw: bw * z, dh: bh * z, view: scr };
    g.save();
    clipShell(g, shell);
    g.fillStyle = "#F4F5F7";
    g.fillRect(scr.x, scr.y, scr.w, scr.h);
    if (phone) statusBar(c, g, plan, scr, BAR * scr.w);
    drawScreens(c, g, plan, base, shell);
    g.restore();
    shellIsland(g, shell);
    drawActor(c, g, plan, base, phone ? z : 1, phone);
    if (phone) g.restore();
    // toasts sit at the top of the visible screen, outside the camera
    drawToasts(c, g, plan, phone ? visibleScreen(scr, pic, { x: fx, y: fy, w: fw, h: fh }, cx, cy, z, area) : scr, phone);
    g.restore();
  };
  D.tilted(ctx, s, { x: fx, y: fy, w: fw, h: fh }, tilt, device as (g: OffscreenCanvasRenderingContext2D) => void);
};

// ---------------------------------------------------------------- full pages and scrolling

/** Library full-page pictures are named "<asset id>#full"; their width tells the device they came from. */
const isFull = (id: string) => /#full$/.test(id);

/**
 * The device window's width / height. It comes from the first screen-sized picture; a flow made only of
 * full pages takes it from the page width (the library's desktop, tablet, iPhone and Android captures),
 * unless props.window gives it.
 */
function windowAspect(c: SceneCtx, plan: Plan, p: Record<string, any>): number {
  const given = Number(p.window);
  if (Number.isFinite(given) && given > 0.3 && given < 3) return given;
  for (const sc of plan.screens) {
    if (isFull(sc.id)) continue;
    const info = c.mediaInfo(sc.id);
    if (info) return info.width / info.height;
  }
  const info = c.mediaInfo(plan.screens[0].id);
  if (!info) return 16 / 10;
  const ar = info.width / info.height;
  if (!isFull(plan.screens[0].id) && ar >= 0.4) return ar;
  const w = info.width;
  return w >= 2200 ? 1.6 : w >= 1400 ? 820 / 1180 : w >= 1120 ? 390 / 844 : w >= 900 ? 412 / 915 : Math.max(ar, 0.46);
}

/**
 * Pictures taller than the window scroll inside it. The page moves to each scroll step's target, and
 * on its own to any part a click, a typed field, a figure, a mark or a lift needs, shortly before it.
 */
function planPages(c: SceneCtx, plan: Plan, win: number) {
  const pages: Page[] = plan.screens.map((sc) => {
    const info = c.mediaInfo(sc.id);
    const ar = info ? info.height / info.width : win;
    return { tall: ar > win * 1.08, ar, win, keys: [] };
  });
  const cur = pages.map(() => 0);
  const last = pages.map(() => -9);
  for (const st of plan.steps) {
    const pg = pages[st.screen];
    if (!pg?.tall) continue;
    const range = pg.ar - pg.win;
    const centre = (b: Box) => clamp(((b.y + b.h / 2) * pg.ar - pg.win / 2) / range);
    if (st.kind === "scroll") {
      const to = st.scrollTo ?? (st.box ? centre(st.box) : cur[st.screen]);
      pg.keys.push({ at: st.at, to });
      cur[st.screen] = to;
      last[st.screen] = st.at;
      continue;
    }
    if (!st.box || st.kind === "toast" || st.kind === "go" || st.kind === "assemble") continue;
    const top = cur[st.screen] * range;
    const m = 0.06 * pg.win;
    const y0 = st.box.y * pg.ar;
    const y1 = (st.box.y + st.box.h) * pg.ar;
    if (y0 >= top + m && y1 <= top + pg.win - m) continue;
    const at = Math.max(st.at - (st.kind === "click" || st.kind === "type" ? 1.6 : 1.2), last[st.screen] + 0.5, 0.2);
    const to = centre(st.box);
    pg.keys.push({ at, to });
    cur[st.screen] = to;
    last[st.screen] = at;
  }
  plan.pages = pages;
}

/** Where the window sits on a tall page at t: 0 at the top, 1 at the bottom (moving). */
function scrollAt(pg: Page | undefined, t: number): number {
  if (!pg?.tall || !pg.keys.length) return 0;
  return clamp(springSteps(t, 0, pg.keys, 1.1 * M().settle));
}

/** Where the window is headed at t (the latest target, not the moving value): aims the camera and the cursor. */
function scrollPlanned(pg: Page | undefined, t: number): number {
  let v = 0;
  for (const k of pg?.keys ?? []) if (k.at <= t) v = k.to;
  return v;
}

/** A step's box (in fractions of its page) in fractions of the device window, at the scroll planned for it. */
function winBox(plan: Plan, st: Step, b: Box): Box {
  const pg = plan.pages?.[st.screen];
  if (!pg?.tall) return b;
  const sc = scrollPlanned(pg, st.at);
  return { x: b.x, y: (b.y * pg.ar - sc * (pg.ar - pg.win)) / pg.win, w: b.w, h: (b.h * pg.ar) / pg.win };
}

/** The whole page placed under the window at t; screen-sized pictures fill the window as they are. */
function pagePlace(plan: Plan, i: number, win: Place, t: number): Place {
  const pg = plan.pages?.[i];
  if (!pg?.tall || win.fixed) return win;
  return { ...win, dy: win.dy - scrollAt(pg, t) * win.dw * (pg.ar - pg.win), dh: win.dw * pg.ar };
}

// ---------------------------------------------------------------- a screen building itself

/**
 * The parts of a screenshot when none were given: blocks that stand out from the page background,
 * found on a small copy of the picture. Side bars and top bars stay where they are.
 */
const partsCache = new Map<string, Box[]>();
function detectParts(img: Img, key: string): Box[] {
  const hit = partsCache.get(key);
  if (hit) return hit;
  let out: Box[] = [];
  try {
    const { data, w, h } = readPixels(img, 0, 0, img.width, img.height, 200);
    const bg = modeColour(data, w, h, () => true) ?? [255, 255, 255];
    const on = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      if (Math.abs(data[o] - bg[0]) + Math.abs(data[o + 1] - bg[1]) + Math.abs(data[o + 2] - bg[2]) > 14) on[i] = 1;
    }
    // close small gaps so a card's text and border join into one block
    const grown = new Uint8Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (!on[y * w + x]) continue;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const yy = y + dy;
            const xx = x + dx;
            if (yy >= 0 && yy < h && xx >= 0 && xx < w) grown[yy * w + xx] = 1;
          }
      }
    const seen = new Uint8Array(w * h);
    const boxes: Box[] = [];
    const stack: number[] = [];
    for (let i0 = 0; i0 < w * h; i0++) {
      if (!grown[i0] || seen[i0]) continue;
      let x0 = w;
      let y0 = h;
      let x1 = 0;
      let y1 = 0;
      seen[i0] = 1;
      stack.push(i0);
      while (stack.length) {
        const i = stack.pop()!;
        const x = i % w;
        const y = (i - x) / w;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
        for (const j of nb) if (j >= 0 && grown[j] && !seen[j]) {
          seen[j] = 1;
          stack.push(j);
        }
      }
      boxes.push({ x: x0 / w, y: y0 / h, w: (x1 + 1 - x0) / w, h: (y1 + 1 - y0) / h });
    }
    const chrome = (b: Box) => (b.x < 0.01 && b.h > 0.6) || (b.y < 0.01 && b.w > 0.6) || b.w * b.h > 0.6;
    out = cleanParts(boxes.filter((b) => b.w * b.h > 0.002 && !chrome(b)));
  } catch {
    out = [];
  }
  partsCache.set(key, out);
  return out;
}

/** Parts in reading order (rows, then left to right), without parts inside other parts, at most 18. */
export function cleanParts(list: Box[], max = 18): Box[] {
  const inside = (a: Box, b: Box) => a !== b && a.x >= b.x - 0.002 && a.y >= b.y - 0.002 && a.x + a.w <= b.x + b.w + 0.002 && a.y + a.h <= b.y + b.h + 0.002;
  let keep = list.filter((a) => !list.some((b) => inside(a, b) && !(inside(b, a) && list.indexOf(b) > list.indexOf(a))));
  if (keep.length > max) keep = [...keep].sort((a, b) => b.w * b.h - a.w * a.h).slice(0, max);
  return keep.sort((a, b) => Math.round(a.y * 24) - Math.round(b.y * 24) || a.x - b.x);
}

/**
 * The screen builds itself: each part rises into its place in reading order while the page behind waits.
 * Figures that will roll (counts) ride inside their part; returns the counts it took care of this frame.
 */
function drawAssemble(c: SceneCtx, ctx: Ctx, st: Step, img: Img, id: string, pl: Place, counts: Step[]): Set<Step> {
  const { t, s } = c;
  const held = new Set<Step>();
  const parts = st.parts ? cleanParts(st.parts, 24) : detectParts(img, id);
  if (!parts.length) return held;
  const stag = Math.min(0.085, 1.05 / parts.length);
  const prog = parts.map((_, j) => spCalm(t - (st.at + j * stag), 0.62));
  if (prog.every((q) => q >= 0.997)) return held;
  const holder = (cs: Step) => {
    const bx = cs.box!.x + cs.box!.w / 2;
    const by = cs.box!.y + cs.box!.h / 2;
    return parts.findIndex((b) => bx >= b.x && bx <= b.x + b.w && by >= b.y && by <= b.y + b.h);
  };
  const e = 2 * (pl.dw / img.width);
  // first clear every part still on its way, so a moving part never shows its own copy beneath it
  parts.forEach((b, j) => {
    if (prog[j] >= 0.997) return;
    const r = rectOf(pl, b);
    ctx.fillStyle = ringColour(img, id, b);
    ctx.fillRect(r.x - e, r.y - e, r.w + 2 * e, r.h + 2 * e);
  });
  const lift = 26 * s.u * (pl.ui ?? 1);
  for (const cs of counts) {
    const j = holder(cs);
    if (j >= 0 && prog[j] < 0.997) held.add(cs);
  }
  parts.forEach((b, j) => {
    const q = prog[j];
    if (q <= 0.001 || q >= 0.997) return;
    const r = rectOf(pl, b);
    const sc = 0.965 + 0.035 * q;
    const w = r.w * sc;
    const h = r.h * sc;
    const x = r.x + (r.w - w) / 2;
    const y = r.y + (r.h - h) / 2 + (1 - q) * lift;
    ctx.save();
    ctx.globalAlpha *= clamp(q * 1.6);
    ctx.drawImage(img, b.x * img.width, b.y * img.height, b.w * img.width, b.h * img.height, x, y, w, h);
    const ride = counts.filter((cs) => held.has(cs) && holder(cs) === j);
    if (ride.length) {
      // the same picture placement, moved and scaled with the part
      const mp: Place = { ...pl, dx: x + (pl.dx - r.x) * sc, dy: y + (pl.dy - r.y) * sc, dw: pl.dw * sc, dh: pl.dh * sc };
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      for (const cs of ride) drawCount(c, ctx, cs, img, id, mp, mp.dw / img.width);
    }
    ctx.restore();
  });
  return held;
}

/** What the camera frames for a step: the figure or the start of the field rather than the whole panel. */
function focusBox(c: SceneCtx, plan: Plan, st: Step): Box {
  const b = st.box!;
  if (st.kind !== "count" && st.kind !== "type") return b;
  const id = plan.screens[st.screen]?.id;
  const img = c.media(id)?.source as Img | undefined;
  const line = img ? findLine(img, id!, b, st.kind === "count" ? "number" : "field") : null;
  if (!img || !line) return st.kind === "type" ? { ...b, w: Math.min(b.w, 0.22) } : b;
  const lx = line.x0 / img.width;
  const lw = (line.x1 - line.x0) / img.width;
  const ly = line.top / img.height;
  const lh = (line.bottom - line.top) / img.height;
  if (st.kind === "type") return { x: b.x, y: b.y, w: Math.min(b.w, Math.max(0.16, lx - b.x + 0.12)), h: b.h };
  const w = Math.min(1, Math.max(lw * 1.9, 0.19));
  const h = Math.min(1, lh * 5);
  return { x: clamp(lx + lw / 2 - w / 2), y: clamp(ly + lh / 2 - h / 2), w, h };
}

/** The screen rectangle inside a frame, before anything is drawn. */
function restScreen(kind: FrameKind, fx: number, fy: number, fw: number, fh: number) {
  if (kind === "browser") {
    const bh = fw * 0.06;
    return { x: fx, y: fy + bh, w: fw, h: fh - bh };
  }
  if (kind === "phone") {
    const b = fw * 0.035;
    return { x: fx + b, y: fy + b, w: fw - 2 * b, h: fh - 2 * b };
  }
  return { x: fx, y: fy, w: fw, h: fh };
}

/**
 * The device camera for phones: the whole phone scales by z about the target (cx, cy on the picture),
 * which drifts toward the middle of the frame area as z grows. Returns the offset o so that a point
 * x lands at o + z·x. The phone keeps covering the area (or stays inside it) so no gap opens at an edge.
 */
function phoneCam(pic: { x: number; y: number; w: number; h: number }, frame: { x: number; y: number; w: number; h: number }, cx: number, cy: number, z: number, area: { x: number; y: number; w: number; h: number }) {
  const P = { x: pic.x + cx * pic.w, y: pic.y + cy * pic.h };
  const k = clamp((z - 1) / 0.35);
  const F = { x: lerp(P.x, area.x + area.w / 2, k), y: lerp(P.y, area.y + area.h * 0.46, k) };
  const fit = (o: number, a0: number, aw: number, f0: number, fw: number) => {
    const lo = a0 + aw - z * (f0 + fw);
    const hi = a0 - z * f0;
    return z * fw >= aw ? clamp(o, lo, hi) : clamp(o, hi, lo);
  };
  return { x: fit(F.x - z * P.x, area.x, area.w, frame.x, frame.w), y: fit(F.y - z * P.y, area.y, area.h, frame.y, frame.h) };
}

/** Where a phone's screen ends up on the stage under the device camera, kept inside the frame area. */
function visibleScreen(scr: { x: number; y: number; w: number; h: number }, pic: { x: number; y: number; w: number; h: number }, frame: { x: number; y: number; w: number; h: number }, cx: number, cy: number, z: number, area: { x: number; y: number; w: number; h: number }) {
  const o = phoneCam(pic, frame, cx, cy, z, area);
  const tx = (x: number) => o.x + x * z;
  const ty = (y: number) => o.y + y * z;
  const x0 = Math.max(tx(scr.x), area.x);
  const y0 = Math.max(ty(scr.y), area.y);
  const x1 = Math.min(tx(scr.x + scr.w), area.x + area.w);
  const y1 = Math.min(ty(scr.y + scr.h), area.y + area.h);
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

/** An iPhone status bar above the picture, in the colour of the picture's top edge. */
const topCache = new Map<string, string>();
function statusBar(c: SceneCtx, ctx: Ctx, plan: Plan, scr: { x: number; y: number; w: number; h: number }, h: number) {
  const id = plan.screens[screenAt(plan, c.t)]?.id;
  const img = c.media(id)?.source as Img | undefined;
  let col = topCache.get(id ?? "");
  if (!col && img && id) {
    try {
      const { data, w, h: hh } = readPixels(img, 0, 0, img.width, Math.max(2, img.height * 0.006), 300);
      const m = modeColour(data, w, hh, () => true);
      col = m ? rgbStr(m) : "#FFFFFF";
    } catch {
      col = "#FFFFFF";
    }
    topCache.set(id, col);
  }
  ctx.fillStyle = col ?? "#FFFFFF";
  ctx.fillRect(scr.x, scr.y, scr.w, h + 1);
  const fs = scr.w * 0.042;
  const y = scr.y + scr.w * 0.03 + scr.w * 0.0375 + fs * 0.36;
  ctx.save();
  ctx.fillStyle = "#0A0A0A";
  ctx.font = `600 ${fs}px Inter`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("9:41", scr.x + scr.w * 0.17, y);
  // battery
  const bw = scr.w * 0.065;
  const bh = fs * 0.78;
  const bx = scr.x + scr.w * 0.83 - bw / 2;
  const by = y - fs * 0.36 - bh / 2;
  ctx.globalAlpha *= 0.9;
  D.rrect(ctx, bx, by, bw, bh, bh * 0.3);
  ctx.lineWidth = Math.max(1, fs * 0.07);
  ctx.strokeStyle = "#0A0A0A";
  ctx.stroke();
  D.rrect(ctx, bx + bh * 0.16, by + bh * 0.16, (bw - bh * 0.32) * 0.8, bh * 0.68, bh * 0.18);
  ctx.fill();
  ctx.restore();
}

const at = (pl: Place, nx: number, ny: number) => ({ x: pl.dx + nx * pl.dw, y: pl.dy + ny * pl.dh });
const rectOf = (pl: Place, b: Box) => ({ x: pl.dx + b.x * pl.dw, y: pl.dy + b.y * pl.dh, w: b.w * pl.dw, h: b.h * pl.dh });

/** The screen showing at t: the target of the latest change that has started. */
function screenAt(plan: Plan, t: number): number {
  let cur = 0;
  for (const g of plan.goes) if (t >= g.at) cur = g.to;
  return cur;
}

function drawScreens(c: SceneCtx, ctx: Ctx, plan: Plan, base: Place, shell: Shell) {
  const { t } = c;
  const scr = shell.screen;
  let active: Go | undefined;
  for (const g of plan.goes) if (t >= g.at && t < g.at + g.dur && g.via !== "cut") active = g;
  if (!active) {
    drawContent(c, ctx, plan, screenAt(plan, t), base);
    return;
  }
  const g = active;
  const q = spCalm(t - g.at, g.dur * 1.05);
  if (g.via === "fade") {
    drawContent(c, ctx, plan, g.from, base);
    ctx.save();
    ctx.globalAlpha *= ease.smooth(q);
    drawContent(c, ctx, plan, g.to, base);
    ctx.restore();
    return;
  }
  if (g.via === "push") {
    drawContent(c, ctx, plan, g.from, { ...base, dx: base.dx - q * scr.w });
    drawContent(c, ctx, plan, g.to, { ...base, dx: base.dx + (1 - q) * scr.w });
    return;
  }
  if (g.via === "sheet") {
    const img = c.media(plan.screens[g.to].id)?.source as Img | undefined;
    const L = g.box ? sheetEdge(img, plan.screens[g.to].id, g.box) : 0;
    const E = lerp(1, L, q);
    const ex = base.dx + E * base.dw;
    drawContent(c, ctx, plan, g.from, base);
    // what stays behind dims as the sheet arrives, then settles onto the new screen's own backdrop
    ctx.save();
    ctx.beginPath();
    ctx.rect(scr.x - 2, scr.y - 2, ex - scr.x + 2, scr.h + 4);
    ctx.clip();
    ctx.fillStyle = `rgba(16,20,30,${0.22 * ease.smooth(q)})`;
    ctx.fillRect(scr.x, scr.y, scr.w, scr.h);
    const lx = base.dx + L * base.dw;
    ctx.beginPath();
    ctx.rect(scr.x - 2, scr.y - 2, Math.min(ex, lx) - scr.x + 2, scr.h + 4);
    ctx.clip();
    ctx.globalAlpha *= ease.smooth(clamp((q - 0.7) / 0.3));
    drawContent(c, ctx, plan, g.to, base);
    ctx.restore();
    // the sheet slides in from the edge
    const sh = clamp(1 - q) * 0.22 + 0.06;
    const grad = ctx.createLinearGradient(ex - 40 * c.s.u, 0, ex, 0);
    grad.addColorStop(0, "rgba(10,12,20,0)");
    grad.addColorStop(1, `rgba(10,12,20,${sh})`);
    ctx.fillStyle = grad;
    ctx.fillRect(ex - 40 * c.s.u, scr.y, 40 * c.s.u, scr.h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(ex, scr.y - 2, scr.x + scr.w - ex + 2, scr.h + 4);
    ctx.clip();
    drawContent(c, ctx, plan, g.to, { ...base, dx: base.dx + (E - L) * base.dw });
    ctx.restore();
    return;
  }
  // grow: the next screen (or its pop-up) grows out of the clicked button
  const B = g.box ?? { x: 0, y: 0, w: 1, h: 1 };
  const O = g.origin ?? { x: B.x + B.w * 0.4, y: B.y + B.h * 0.4, w: B.w * 0.2, h: B.h * 0.2 };
  const ro = rectOf(base, O);
  const rb = rectOf(base, B);
  const R = { x: lerp(ro.x, rb.x, q), y: lerp(ro.y, rb.y, q), w: lerp(ro.w, rb.w, q), h: lerp(ro.h, rb.h, q) };
  drawContent(c, ctx, plan, g.from, base);
  if (g.box) {
    ctx.save();
    ctx.globalAlpha *= ease.smooth(clamp(q * 1.3));
    drawContent(c, ctx, plan, g.to, base);
    ctx.restore();
  }
  const u = c.s.u;
  const r = lerp(Math.min(R.h / 2, 14 * u), g.box ? 18 * u : 0, q);
  ctx.save();
  ctx.shadowColor = `rgba(10,14,30,${0.28 * (1 - q * 0.6)})`;
  ctx.shadowBlur = 50 * u;
  ctx.shadowOffsetY = 18 * u;
  D.rrect(ctx, R.x, R.y, R.w, R.h, r);
  ctx.fillStyle = "#FFFFFF";
  ctx.globalAlpha *= clamp(q * 3);
  ctx.fill();
  ctx.restore();
  ctx.save();
  D.rrect(ctx, R.x, R.y, R.w, R.h, r);
  ctx.clip();
  ctx.globalAlpha *= clamp(q * 2.2 - 0.15);
  const dw = R.w / B.w;
  const dh = R.h / B.h;
  drawContent(c, ctx, plan, g.to, { dx: R.x - B.x * dw, dy: R.y - B.y * dh, dw, dh, fixed: true });
  ctx.restore();
}

/** Snaps a sheet's left edge to the strongest vertical edge near where Claude put it. */
const edgeCache = new Map<string, number>();
function sheetEdge(img: Img | undefined, key: string, box: Box): number {
  if (!img) return box.x;
  const ck = `${key}|${box.x.toFixed(4)}`;
  const hit = edgeCache.get(ck);
  if (hit !== undefined) return hit;
  let best = box.x;
  try {
    const x0 = clamp(box.x - 0.06) * img.width;
    const x1 = clamp(box.x + 0.03) * img.width;
    const y0 = clamp(box.y) * img.height;
    const y1 = clamp(box.y + box.h) * img.height;
    const { data, w, h, f } = readPixels(img, x0, y0, x1 - x0, y1 - y0, 400);
    let top = 0;
    for (let x = 1; x < w; x++) {
      let sum = 0;
      for (let y = 0; y < h; y++) {
        const a = (y * w + x) * 4;
        const b = a - 4;
        sum += Math.abs(data[a] - data[b]) + Math.abs(data[a + 1] - data[b + 1]) + Math.abs(data[a + 2] - data[b + 2]);
      }
      if (sum > top) {
        top = sum;
        best = (x0 + x / f) / img.width;
      }
    }
  } catch {
    best = box.x;
  }
  edgeCache.set(ck, best);
  return best;
}

/** One screen with everything happening on it: rolling figures, typed text, pressed buttons, marks and lifted parts. */
function drawContent(c: SceneCtx, ctx: Ctx, plan: Plan, i: number, win: Place) {
  const id = plan.screens[i]?.id;
  const m = c.media(id);
  const img = m?.source as Img | undefined;
  if (!img) {
    if (!c.mediaInfo(id)) c.warn(`Scene "${c.scene.id}": screen "${str(id, "(none)")}" isn't uploaded yet.`);
    ctx.fillStyle = "#EEF0F4";
    ctx.fillRect(win.dx, win.dy, win.dw, win.dh);
    return;
  }
  // a full page taller than the window scrolls inside it
  const pl = pagePlace(plan, i, win, c.t);
  const tall = pl !== win;
  if (tall) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(win.dx, win.dy, win.dw, win.dh);
    ctx.clip();
  }
  ctx.drawImage(img, pl.dx, pl.dy, pl.dw, pl.dh);
  const mine = plan.steps.filter((st) => st.screen === i && st.box);
  const k = pl.dw / img.width;
  const asm = plan.steps.find((st) => st.kind === "assemble" && st.screen === i);
  // figures inside a part that is still rising travel with it (drawn by the assemble)
  const waiting = asm ? drawAssemble(c, ctx, asm, img, id!, pl, mine.filter((st) => st.kind === "count")) : null;
  if (tall) ctx.restore();
  for (const st of mine) {
    if (st.kind === "count" && !waiting?.has(st)) drawCount(c, ctx, st, img, id!, pl, k);
    else if (st.kind === "type") drawTyping(c, ctx, st, img, id!, pl, k);
  }
  for (const st of mine) if (st.kind === "click") drawPress(c, ctx, st, img, id!, pl);
  for (const st of mine) if (st.kind === "point") drawPoint(c, ctx, st, pl);
  for (const st of mine) if (st.kind === "lift") drawLift(c, ctx, st, img, pl);
}

/** A figure rolls up from `from` to its value in about 1.2s, bumps as it lands, then hands over to the real pixels. */
function drawCount(c: SceneCtx, ctx: Ctx, st: Step, img: Img, id: string, pl: Place, k: number) {
  const { t } = c;
  const roll = 1.25;
  const land = st.at + roll;
  const handover = st.handover ?? land + 0.3;
  if (t > handover + 0.2) return;
  const line = findLine(img, id, st.box!, "number");
  if (!line) return;
  const a = 1 - clamp((t - handover) / 0.2);
  const capPx = (line.base - line.top) * k;
  const pad = capPx * 0.32;
  const X0 = pl.dx + line.x0 * k;
  const X1 = pl.dx + line.x1 * k;
  const T = pl.dy + line.top * k;
  const Bm = pl.dy + line.bottom * k;
  ctx.save();
  ctx.globalAlpha *= a;
  const grad = ctx.createLinearGradient(X0, 0, X1, 0);
  grad.addColorStop(0, line.bgL);
  grad.addColorStop(1, line.bgR);
  ctx.fillStyle = grad;
  ctx.filter = `blur(${Math.max(0.5, pad * 0.12)}px)`;
  ctx.fillRect(X0 - pad, T - pad, X1 - X0 + 2 * pad, Bm - T + 2 * pad);
  ctx.filter = "none";
  const p = t < st.at ? 0 : ease.outQuart((t - st.at) / roll);
  const v = st.from + (st.value - st.from) * p;
  const whole = Math.abs(st.value - Math.round(st.value)) < 1e-9 && Math.abs(st.from - Math.round(st.from)) < 1e-9;
  const step = whole ? 1 : Math.pow(10, -st.decimals);
  const shown = Math.round(v / step) * step;
  const txt = formatNumber(shown, { decimals: st.decimals, prefix: st.prefix, suffix: st.suffix });
  const size = capPx / 0.727;
  const bump = t > land && t < land + 0.3 ? 1 + 0.06 * Math.sin((Math.PI * (t - land)) / 0.3) : 1;
  const baseY = pl.dy + line.base * k;
  const ax = line.align === "right" ? X1 : X0;
  ctx.translate(ax, baseY);
  ctx.font = `600 ${size}px Inter`;
  ctx.textAlign = line.align;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = line.ink;
  // the product's font spaces figures differently from Inter, so the drawn characters sit on the picture's own
  // character positions when it shows one glyph per character (otherwise the figure is stretched to its width):
  // handing back to the picture's pixels then shows no double image
  const fin = formatNumber(st.value, { decimals: st.decimals, prefix: st.prefix, suffix: st.suffix });
  const centres = line.glyphs.length === [...fin].length ? line.glyphs.map(([a, b]) => (pl.dx + ((a + b) / 2) * k - ax) / bump) : undefined;
  const finW = ctx.measureText(fin).width;
  const fit = finW > 0 ? (X1 - X0) / finW : 1;
  const sx = !centres && fit > 0.85 && fit < 1.15 ? fit : 1;
  ctx.scale(bump * sx, bump);
  if (st.digits === "roll") {
    // every digit rolls in its own column, landing on the final figure (fx.ts)
    const pv = st.from + (st.value - st.from) * (t - 1 / 30 < st.at ? 0 : ease.outQuart((t - 1 / 30 - st.at) / roll));
    FX.odometer(ctx, fin, Math.abs(v), 0, 0, size, line.ink, line.align, { prev: Math.abs(pv), centres });
  } else if (centres && [...txt].length === centres.length) {
    ctx.textAlign = "center";
    [...txt].forEach((ch, n) => ctx.fillText(ch, centres[n], 0));
  } else ctx.fillText(txt, 0, 0);
  ctx.restore();
}

/** A field takes focus, its placeholder clears and the text types in with a caret. */
function drawTyping(c: SceneCtx, ctx: Ctx, st: Step, img: Img, id: string, pl: Place, k: number) {
  const { t, s } = c;
  const u = s.u;
  if (t < st.at - 0.02) return;
  const b = rectOf(pl, st.box!);
  // focus ring
  const fr = spCalm(t - st.at, 0.35);
  ctx.save();
  ctx.globalAlpha *= fr;
  D.rrect(ctx, b.x - 2 * u, b.y - 2 * u, b.w + 4 * u, b.h + 4 * u, Math.min(b.h / 2, 12 * u));
  ctx.strokeStyle = BLUE;
  ctx.lineWidth = Math.max(2, 3 * u);
  ctx.stroke();
  ctx.restore();
  const line = findLine(img, id, st.box!, "field");
  const capPx = line ? (line.base - line.top) * k : b.h * 0.34;
  const x0 = line ? pl.dx + line.x0 * k : b.x + b.h * 0.4;
  const baseY = line ? pl.dy + line.base * k : b.y + b.h * 0.66;
  const typeAt = st.at + 0.3;
  if (line && t >= st.at + 0.18) {
    const pad = capPx * 0.35;
    const T = pl.dy + line.top * k;
    const Bm = pl.dy + line.bottom * k;
    const X1 = pl.dx + line.x1 * k;
    ctx.save();
    ctx.globalAlpha *= clamp((t - st.at - 0.18) / 0.1);
    ctx.fillStyle = line.bgL;
    ctx.fillRect(x0 - pad * 0.4, T - pad, X1 - x0 + pad * 1.4, Bm - T + 2 * pad);
    ctx.restore();
  }
  if (t < typeAt - 0.12) return;
  const n = clamp(Math.floor((t - typeAt) * 17), 0, st.text.length);
  const txt = st.text.slice(0, n);
  const size = capPx / 0.727;
  ctx.save();
  ctx.font = `450 ${size}px Inter`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#14171C";
  ctx.fillText(txt, x0, baseY);
  const w = ctx.measureText(txt).width;
  const done = typeAt + st.text.length / 17;
  const on = t < done + 0.05 || Math.floor((t - done) * 1.9) % 2 === 1;
  if (on) {
    ctx.fillStyle = "#14171C";
    ctx.fillRect(x0 + w + size * 0.06, baseY - size * 0.86, Math.max(1.5, size * 0.07), size * 1.06);
  }
  ctx.restore();
}

/** Shallow, quick presses for calm looks; a deeper press with a little spring for bouncy ones. */
function pressCurve(t: number, at: number) {
  const bounce = M().bounce;
  if (t < at - 0.06) return 0;
  if (t < at + 0.05) return ease.outCubic((t - (at - 0.06)) / 0.11);
  return 1 - spring(t - (at + 0.05), 0.42, Math.min(0.35, bounce + 0.05));
}

/** The clicked button, cut out of the screenshot: it rises a touch on hover, dips on the press and springs back. */
function drawPress(c: SceneCtx, ctx: Ctx, st: Step, img: Img, id: string, pl: Place) {
  const { t, s } = c;
  const u = s.u;
  if (t < st.at - 0.32 || t > st.at + 0.75) return;
  const b = rectOf(pl, st.box!);
  const sw0 = st.box!.w * img.width;
  const sh0 = st.box!.h * img.height;
  const depth = Math.min(M().bounce > 0.05 ? 0.06 : 0.035, 16 / Math.max(sw0, sh0 * 3));
  const hover = clamp(remap(t, st.at - 0.32, st.at - 0.1, 0, 1)) * clamp(remap(t, st.at + 0.3, st.at + 0.7, 1, 0));
  const pr = pressCurve(t, st.at);
  const sc = 1 + 0.025 * hover - depth * pr;
  const sx = st.box!.x * img.width;
  const sy = st.box!.y * img.height;
  const sw = st.box!.w * img.width;
  const sh = st.box!.h * img.height;
  const r = b.h * 0.3;
  ctx.save();
  if (sc < 1) {
    const e = 5 * (pl.dw / img.width);
    ctx.fillStyle = ringColour(img, id, st.box!);
    ctx.fillRect(b.x - e, b.y - e, b.w + 2 * e, b.h + 2 * e);
  }
  const w = b.w * sc;
  const h = b.h * sc;
  const x = b.x + (b.w - w) / 2;
  const y = b.y + (b.h - h) / 2 + 2 * u * pr;
  if (hover > 0.01) {
    ctx.save();
    ctx.shadowColor = `rgba(10,20,50,${0.2 * hover * (1 - pr * 0.6)})`;
    ctx.shadowBlur = 22 * u * hover;
    ctx.shadowOffsetY = 8 * u * hover;
    D.rrect(ctx, x, y, w, h, r);
    ctx.fillStyle = ringColour(img, id, st.box!);
    ctx.fill();
    ctx.restore();
  }
  ctx.save();
  D.rrect(ctx, x, y, w, h, r);
  ctx.clip();
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  if (pr > 0.01) {
    ctx.fillStyle = `rgba(0,0,0,${0.1 * clamp(pr)})`;
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
  ctx.restore();
}

/** A ring round one part, the rest dimmed, with an optional label. */
function drawPoint(c: SceneCtx, ctx: Ctx, st: Step, pl: Place) {
  const { t, s, pal } = c;
  const u = s.u;
  const a = spCalm(t - st.at, 0.5) * clamp(remap(t, st.until - 0.25, st.until, 1, 0));
  if (a <= 0.01) return;
  const b = rectOf(pl, st.box!);
  const pad = 10 * u;
  ctx.save();
  ctx.globalAlpha *= 0.45 * a;
  ctx.fillStyle = "#0A0A0A";
  const veil = new Path2D();
  veil.rect(pl.dx - 2000 * u, pl.dy - 2000 * u, pl.dw + 4000 * u, pl.dh + 4000 * u);
  veil.addPath(D.rrectPath(b.x - pad, b.y - pad, b.w + 2 * pad, b.h + 2 * pad, 16 * u));
  ctx.fill(veil, "evenodd");
  ctx.restore();
  ctx.save();
  ctx.globalAlpha *= a;
  D.rrect(ctx, b.x - pad, b.y - pad, b.w + 2 * pad, b.h + 2 * pad, 16 * u);
  ctx.strokeStyle = pal.callout;
  ctx.lineWidth = 4 * u;
  ctx.globalAlpha *= st.beam ? 0.35 : 1;
  ctx.stroke();
  ctx.restore();
  if (st.beam) FX.borderBeam(ctx, b.x - pad, b.y - pad, b.w + 2 * pad, b.h + 2 * pad, 16 * u, t - st.at, { u, period: 2.2, width: 4, alpha: a });
  if (st.label) label(c, ctx, st.label, b, sp(t - (st.at + 0.3), 0.6) * a, pl.ui ?? 1, pl.view);
}

/** A part lifts out of the page toward the viewer while the rest dims, holds, and settles back. */
function drawLift(c: SceneCtx, ctx: Ctx, st: Step, img: Img, pl: Place) {
  const { t, s } = c;
  const u = s.u;
  if (t < st.at) return;
  const lp = spCalm(t - st.at, 0.6) * (1 - spCalm(t - st.until, 0.5));
  if (lp <= 0.005) return;
  const b = rectOf(pl, st.box!);
  ctx.save();
  ctx.globalAlpha *= 0.4 * lp;
  ctx.fillStyle = "#0A0C12";
  ctx.fillRect(pl.dx - 2000 * u, pl.dy - 2000 * u, pl.dw + 4000 * u, pl.dh + 4000 * u);
  ctx.restore();
  const L = clamp(Math.min(1.16, (0.9 * pl.dw) / Math.max(1, b.w)), 1.05, 1.16);
  const sc = 1 + (L - 1) * lp;
  const w = b.w * sc;
  const h = b.h * sc;
  const x = b.x + (b.w - w) / 2;
  const y = b.y + (b.h - h) / 2 - 8 * u * lp;
  const r = Math.min(Math.min(w, h) * 0.08, 26 * u);
  ctx.save();
  ctx.shadowColor = `rgba(8,12,28,${0.35 * lp})`;
  ctx.shadowBlur = 50 * u * lp;
  ctx.shadowOffsetY = 22 * u * lp;
  D.rrect(ctx, x, y, w, h, r);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.restore();
  ctx.save();
  D.rrect(ctx, x, y, w, h, r);
  ctx.clip();
  const sb = st.box!;
  ctx.drawImage(img, sb.x * img.width, sb.y * img.height, sb.w * img.width, sb.h * img.height, x, y, w, h);
  ctx.restore();
  // Magic UI's border beam: light running round the lifted part
  if (st.beam && lp > 0.3) FX.borderBeam(ctx, x, y, w, h, r, t - st.at, { u, period: 2.4, width: 3, alpha: clamp((lp - 0.3) / 0.5) });
  if (st.label) label(c, ctx, st.label, { x, y, w, h }, sp(t - (st.at + 0.35), 0.6) * clamp(1 - spCalm(t - st.until + 0.1, 0.25)) * lp, pl.ui ?? 1, pl.view);
}

/** A callout pill under (or above) a rectangle. */
function label(c: SceneCtx, ctx: Ctx, text: string, b: { x: number; y: number; w: number; h: number }, a: number, k = 1, view?: { x: number; y: number; w: number; h: number }) {
  if (a <= 0.01) return;
  const { s, pal } = c;
  const u = s.u * k;
  const ls = (s.portrait ? 30 : 28) * u;
  const lw = D.measure(ctx, text, ls, 600) + 56 * u;
  const lh = ls * 2.1;
  const V = view ?? { x: 0, y: 0, w: s.W, h: s.H };
  const m = 12 * u;
  // under the part, else above it, else inside its lower edge; always inside the screen
  let ly = b.y + b.h + 20 * u;
  if (ly + lh > V.y + V.h - m) ly = b.y - lh - 20 * u;
  if (ly < V.y + m) ly = Math.min(b.y + b.h, V.y + V.h) - lh - 18 * u;
  ly = clamp(ly, V.y + m, V.y + V.h - lh - m);
  const lx = clamp(b.x + b.w / 2 - lw / 2, V.x + m, V.x + V.w - lw - m);
  ctx.save();
  ctx.globalAlpha *= clamp(a * 1.3);
  scaleAbout(ctx, lx + lw / 2, ly + lh / 2, 0.9 + 0.1 * a);
  D.card(ctx, lx, ly, lw, lh, lh / 2, pal.callout, u, { glow: true, elevation: 0.6, keepRadius: true });
  D.text(ctx, text, lx + lw / 2, ly + lh / 2 + ls * 0.36, ls, 600, pal.calloutFg, "center");
  ctx.restore();
}

/** The cursor that persists across screens (desktop), or a fingertip that taps (phones). */
function drawActor(c: SceneCtx, ctx: Ctx, plan: Plan, base: Place, z: number, phone: boolean) {
  const { t, s, pal } = c;
  const u = s.u;
  const acts = plan.steps.filter((st) => (st.kind === "click" || st.kind === "type") && st.box);
  if (!acts.length) return;
  const target = (st: Step) => {
    const b = winBox(plan, st, st.box!);
    return { x: b.x + b.w * 0.55, y: b.y + b.h * (st.kind === "type" ? 0.55 : 0.6) };
  };
  if (phone) {
    for (const st of acts) {
      if (t < st.at - 0.42 || t > st.at + 0.6) continue;
      const q = target(st);
      const pt = at(base, q.x, q.y);
      const a = clamp(remap(t, st.at - 0.42, st.at - 0.22, 0, 1)) * clamp(remap(t, st.at + 0.25, st.at + 0.55, 1, 0));
      const pr = pressCurve(t, st.at);
      const r = (34 * u * (1 + 0.25 * (1 - clamp(remap(t, st.at - 0.42, st.at - 0.15, 0, 1)))) * (1 - 0.18 * pr)) / z;
      ctx.save();
      ctx.globalAlpha *= a;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.shadowColor = "rgba(0,0,0,0.22)";
      ctx.shadowBlur = 14 * u;
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.lineWidth = (2.5 * u) / z;
      ctx.strokeStyle = "rgba(20,24,30,0.28)";
      ctx.stroke();
      ctx.restore();
      ripple(ctx, pt, t - st.at, (u / z), pal.callout);
    }
    return;
  }
  const travel = 0.62;
  const start = { x: 0.92, y: 1.08 };
  const sx = springSteps(t, start.x, acts.map((st) => ({ at: st.at - travel, to: target(st).x })), travel * M().settle);
  const sy = springSteps(t, start.y, acts.map((st) => ({ at: st.at - travel, to: target(st).y })), travel * M().settle);
  const pos = at(base, sx, sy);
  const appear = clamp(remap(t, acts[0].at - travel - 0.1, acts[0].at - travel + 0.25, 0, 1));
  let press = 1;
  for (const st of acts) {
    const k = t - st.at;
    if (k > -0.06 && k < 0.6) {
      press = Math.min(press, 1 - 0.14 * clamp(1 - Math.abs(k - 0.03) / 0.12));
      if (k >= 0) ripple(ctx, at(base, target(st).x, target(st).y), k, u, pal.callout);
    }
  }
  if (appear > 0) D.cursor(ctx, pos.x, pos.y, 50 * u * press, appear);
}

function ripple(ctx: Ctx, pt: { x: number; y: number }, k: number, u: number, color: string) {
  if (k < 0 || k > 0.6) return;
  const rp = ease.outCubic(k / 0.6);
  ctx.save();
  ctx.globalAlpha *= (1 - rp) * 0.85;
  ctx.strokeStyle = color;
  ctx.lineWidth = 5 * u;
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, 14 * u + rp * 50 * u, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** Confirmations the product shows ("Payment recorded"): a card slides in at the top of the screen and its tick draws. */
function drawToasts(c: SceneCtx, ctx: Ctx, plan: Plan, scr: { x: number; y: number; w: number; h: number }, phone: boolean) {
  const { t, s } = c;
  const u = s.u;
  for (const st of plan.steps) {
    if (st.kind !== "toast" || t < st.at || !st.text) continue;
    const a = sp(t - st.at, 0.55) * (1 - spCalm(t - st.until, 0.4));
    if (a <= 0.01) continue;
    const fs = clamp(scr.w * (phone ? 0.042 : 0.024), 20 * u, 30 * u);
    const ss = fs * 0.78;
    const ic = fs * 1.45;
    const padX = fs * 0.9;
    ctx.save();
    ctx.font = `600 ${fs}px Inter`;
    const tw1 = ctx.measureText(st.text).width;
    ctx.font = `400 ${ss}px Inter`;
    const tw2 = st.sub ? ctx.measureText(st.sub).width : 0;
    const w = Math.min(scr.w * 0.9, padX * 2 + ic + fs * 0.7 + Math.max(tw1, tw2));
    const h = st.sub ? fs * 3.3 : fs * 2.5;
    const x = phone ? scr.x + (scr.w - w) / 2 : scr.x + scr.w - w - 20 * u;
    const y = scr.y + (phone ? 64 * u : 20 * u) - (1 - a) * 26 * u;
    ctx.globalAlpha *= clamp(a * 1.4);
    scaleAbout(ctx, x + w / 2, y + h / 2, 0.94 + 0.06 * a);
    D.card(ctx, x, y, w, h, Math.min(h / 2, 18 * u), "#FFFFFF", u, { elevation: 1.1, keepRadius: true, surface: "solid" });
    const iy = y + (h - ic) / 2;
    ctx.beginPath();
    ctx.arc(x + padX + ic / 2, iy + ic / 2, ic / 2, 0, Math.PI * 2);
    ctx.fillStyle = "#E8F6EE";
    ctx.fill();
    const name = st.icon && st.icon !== "circle-check" ? st.icon : "check";
    D.icon(ctx, name, x + padX + ic * 0.2, iy + ic * 0.2, ic * 0.6, GREEN, clamp(spCalm(t - st.at - 0.15, 0.4)), 2.6);
    const tx = x + padX + ic + fs * 0.7;
    ctx.fillStyle = "#14171C";
    ctx.font = `600 ${fs}px Inter`;
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    if (st.sub) {
      ctx.fillText(st.text, tx, y + h * 0.45);
      ctx.fillStyle = "#5A6270";
      ctx.font = `400 ${ss}px Inter`;
      ctx.fillText(st.sub, tx, y + h * 0.45 + ss * 1.35);
    } else ctx.fillText(st.text, tx, y + h / 2 + fs * 0.36);
    ctx.restore();
  }
}
