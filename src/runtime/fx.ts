// Motion effects distilled from the component libraries the team pointed at (Aceternity UI, Magic UI,
// Animate UI, BeUI, React Bits) and rebuilt for the canvas: every effect is a pure function of time, so
// any frame can be drawn on its own and exports stay frame-exact. Springs with a designer's
// "visual duration + bounce" come from Motion (motion.dev).
//
// Backdrops sit between the background and the scene (scene prop `backdrop`); text effects dress the
// highlighted words of any headline (scene prop `textFx`); surfaces (border beam, shine) and the rolling
// odometer are helpers templates call.

import { spring as motionSpring } from "motion";
import * as D from "./draw";
import type { Ctx, LaidWord, Stage, TextLayout } from "./draw";
import { clamp, ease, hashString, lerp, rng } from "./lib";
import { alpha, mix } from "./looks";
import type { Theme } from "./types";
import { TEXT_FX } from "./fxnames";

// ---------------------------------------------------------------- springs (Motion)

const springs = new Map<string, { next(t: number): { value: number } }>();

/**
 * Motion's spring from 0 to 1 at `t` seconds: `visualDuration` is when it looks settled, `bounce` 0..1.
 * The generator is analytic, so the value depends only on t.
 */
export function mspring(t: number, visualDuration = 0.5, bounce = 0): number {
  if (t <= 0) return 0;
  const key = `${visualDuration}:${bounce}`;
  let g = springs.get(key);
  if (!g) springs.set(key, (g = motionSpring({ keyframes: [0, 1], visualDuration, bounce }) as any));
  return g!.next(t * 1000).value;
}

// ---------------------------------------------------------------- colours

/** The ramp effects draw with: TaxStreem's blues unless the look or the team set other colours. */
function ramp() {
  const c = D.activeColors();
  if (D.brandColors()) return { a: "#0072F5", b: "#3E88FF", c: "#5CB8F2", d: "#B9D4FF", deep: "#0B4FC6", ink: "#0A0A0A" };
  return { a: c.primary, b: c.secondary, c: c.tertiary, d: mix(c.tertiary, "#FFFFFF", 0.5), deep: mix(c.primary, "#000000", 0.35), ink: c.ink };
}

const isLight = (theme: Theme) => theme === "light";

/** One of the effect ramp's colours by index (0 primary, 1 secondary, 2 tertiary, 3 pale). */
export function rampColor(i: number): string {
  const R = ramp();
  return [R.a, R.b, R.c, R.d][((i % 4) + 4) % 4];
}

/** A small reusable offscreen layer per size and slot (effects draw soft light at low resolution, then scale up). */
const layers = new Map<string, OffscreenCanvas>();
function layer(w: number, h: number, slot: string): OffscreenCanvasRenderingContext2D {
  const key = `${Math.round(w)}x${Math.round(h)}:${slot}`;
  let c = layers.get(key);
  if (!c) layers.set(key, (c = new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)))));
  const g = c.getContext("2d")!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
  g.filter = "none";
  g.clearRect(0, 0, c.width, c.height);
  return g;
}

/** Fades a layer out towards its edges (the radial masks Magic UI puts on grids and dots). */
function radialMask(g: OffscreenCanvasRenderingContext2D, cx: number, cy: number, r0: number, r1: number) {
  g.globalCompositeOperation = "destination-in";
  const m = g.createRadialGradient(cx, cy, r0, cx, cy, r1);
  m.addColorStop(0, "rgba(0,0,0,1)");
  m.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = m;
  g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  g.globalCompositeOperation = "source-over";
}

// ---------------------------------------------------------------- backdrops

export { BACKDROPS, type Backdrop } from "./fxnames";

export interface BackdropOpts {
  /** Seconds into the scene, and the scene's length. */
  t: number;
  d: number;
  seed: number;
  /** Where ripple, lamp and spotlight centre, as 0..1 of the frame. */
  at?: { x?: number; y?: number };
  /** 0..1.5: how strong the effect is (default 1). */
  intensity?: number;
}

/** Draws one backdrop over the scene's background. Unknown names draw nothing. */
export function backdrop(ctx: Ctx, s: Stage, theme: Theme, kind: string, o: BackdropOpts) {
  const k = clamp(o.intensity ?? 1, 0, 1.5);
  if (k <= 0) return;
  ctx.save();
  switch (kind) {
    case "aurora":
      aurora(ctx, s, theme, o, k);
      break;
    case "beams":
      beams(ctx, s, theme, o, k);
      break;
    case "meteors":
      meteors(ctx, s, theme, o, k);
      break;
    case "spotlight":
      spotlight(ctx, s, theme, o, k);
      break;
    case "lamp":
      lamp(ctx, s, theme, o, k);
      break;
    case "grid-glow":
      gridGlow(ctx, s, theme, o, k);
      break;
    case "dots":
      dots(ctx, s, theme, o, k);
      break;
    case "ripple":
      ripple(ctx, s, theme, o, k);
      break;
    case "pixels":
      // dot-matrix specks drifting (the Soft Launch texture) on any ground
      D.pixelSpecks(ctx, s, o.t, o.seed % 7, isLight(theme) ? ramp().ink : "#FFFFFF", k * clamp(o.t / 0.4));
      break;
    case "code":
      code(ctx, s, theme, o, k);
      break;
    case "stars":
      stars(ctx, s, theme, o, k);
      break;
  }
  ctx.restore();
}

/**
 * Aceternity's aurora: long soft streaks of brand light leaning across the top of the frame, drifting and
 * changing shade slowly, fading out towards the far corner. Drawn small and blurred, then scaled up.
 */
function aurora(ctx: Ctx, s: Stage, theme: Theme, o: BackdropOpts, k: number) {
  const R = ramp();
  const sc = 0.25;
  const w = Math.max(8, s.W * sc);
  const h = Math.max(8, s.H * sc);
  const g = layer(w, h, "aurora");
  const light = isLight(theme);
  const cols = light ? [R.b, R.c, R.d, R.a, R.c] : [R.a, R.c, R.b, R.d, R.a];
  const t = o.t;
  const r = rng(o.seed * 7919 + 11);
  const reach = Math.hypot(w, h);
  // streaks lean from the top edge down to the left, like curtains of light
  g.translate(w * 0.95, -h * 0.05);
  g.rotate((s.portrait ? 0.62 : 0.42) * Math.PI);
  for (let i = 0; i < 9; i++) {
    const ph = r() * 6.28;
    const drift = Math.sin(t * (0.18 + r() * 0.12) + ph) * w * 0.04;
    const y = (i - 4) * h * (s.portrait ? 0.045 : 0.07) + drift;
    const thick = h * (0.012 + r() * 0.03);
    const len = reach * (0.55 + r() * 0.35);
    const shade = (Math.sin(t * 0.25 + ph) + 1) / 2;
    const lg = g.createLinearGradient(0, 0, len, 0);
    const c0 = cols[i % cols.length];
    const c1 = cols[(i + 2) % cols.length];
    lg.addColorStop(0, alpha(c0, (light ? 0.75 : 0.9) * (0.6 + 0.4 * shade)));
    lg.addColorStop(0.5, alpha(c1, (light ? 0.45 : 0.6) * (0.5 + 0.5 * (1 - shade))));
    lg.addColorStop(1, alpha(c1, 0));
    g.fillStyle = lg;
    g.beginPath();
    g.ellipse(len / 2, y, len / 2, thick, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  const blurred = layer(w, h, "aurora-b");
  blurred.filter = `blur(${Math.max(2, Math.round(Math.min(w, h) * 0.028))}px)`;
  blurred.drawImage(g.canvas, 0, 0);
  blurred.filter = "none";
  // fade towards the bottom-left, as Aceternity masks theirs with an ellipse from the top-right corner
  radialMask(blurred, w * 0.9, 0, Math.min(w, h) * 0.15, reach * (s.portrait ? 0.7 : 0.8));
  ctx.globalAlpha *= (light ? 0.85 : 0.95) * Math.min(1, k) * clamp(o.t / 0.8);
  if (!light) ctx.globalCompositeOperation = "lighter";
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(blurred.canvas, 0, 0, s.W, s.H);
}

/** A cubic path: what beams and connectors run along. */
export interface Curve {
  p0: [number, number];
  p1: [number, number];
  p2: [number, number];
  p3: [number, number];
}
export function curveAt(c: Curve, q: number): [number, number] {
  const m = 1 - q;
  const a = m * m * m;
  const b = 3 * m * m * q;
  const cc = 3 * m * q * q;
  const d = q * q * q;
  return [a * c.p0[0] + b * c.p1[0] + cc * c.p2[0] + d * c.p3[0], a * c.p0[1] + b * c.p1[1] + cc * c.p2[1] + d * c.p3[1]];
}

/** Draws a glowing pulse of length `len` (0..1 of the path) whose head is at `head`, along a curve. */
export function pulse(ctx: Ctx, c: Curve, head: number, len: number, color: string, width: number, a = 1) {
  const n = 18;
  const tail = head - len;
  ctx.lineCap = "round";
  for (let i = 0; i < n; i++) {
    const q0 = tail + (len * i) / n;
    const q1 = tail + (len * (i + 1)) / n;
    if (q1 <= 0 || q0 >= 1) continue;
    const [x0, y0] = curveAt(c, clamp(q0));
    const [x1, y1] = curveAt(c, clamp(q1));
    const f = (i + 1) / n;
    ctx.strokeStyle = alpha(color, a * f * f);
    ctx.lineWidth = width * (0.4 + 0.6 * f);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  if (head > 0 && head < 1) {
    const [hx, hy] = curveAt(c, head);
    const gl = ctx.createRadialGradient(hx, hy, 0, hx, hy, width * 5);
    gl.addColorStop(0, alpha(color, a * 0.9));
    gl.addColorStop(1, alpha(color, 0));
    ctx.fillStyle = gl;
    ctx.fillRect(hx - width * 5, hy - width * 5, width * 10, width * 10);
  }
}

export function strokeCurve(ctx: Ctx, c: Curve, color: string, width: number, upTo = 1) {
  ctx.beginPath();
  const n = 40;
  for (let i = 0; i <= n; i++) {
    const [x, y] = curveAt(c, (i / n) * clamp(upTo));
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.stroke();
}

/** Aceternity's background beams: faint curves sweeping across with light travelling along a few of them. */
function beams(ctx: Ctx, s: Stage, theme: Theme, o: BackdropOpts, k: number) {
  const R = ramp();
  const { W, H, u } = s;
  const light = isLight(theme);
  const r = rng(o.seed * 104729 + 3);
  const n = 14;
  const fade = clamp(o.t / 0.9);
  for (let i = 0; i < n; i++) {
    const off = (i / n) * 1.1 - 0.05;
    const c: Curve = {
      p0: [-0.1 * W, H * (0.55 + off * 0.9)],
      p1: [W * (0.25 + r() * 0.1), H * (0.4 + off * 0.5 + r() * 0.08)],
      p2: [W * (0.55 + r() * 0.1), H * (0.1 + off * 0.4)],
      p3: [W * 1.1, H * (-0.15 + off * 0.5)],
    };
    ctx.globalAlpha = fade * k;
    strokeCurve(ctx, c, alpha(light ? R.a : "#FFFFFF", light ? 0.06 : 0.05), 1.2 * u);
    if (i % 3 === Math.floor(o.seed % 3)) continue;
    const period = 3.2 + r() * 2.6;
    const head = (((o.t + r() * period) / period) % 1) * 1.35 - 0.1;
    pulse(ctx, c, head, 0.22, i % 2 ? R.b : R.c, 2.4 * u, light ? 0.55 : 0.9);
  }
}

/** Magic UI's meteors: thin streaks with fading tails falling at an angle. */
function meteors(ctx: Ctx, s: Stage, theme: Theme, o: BackdropOpts, k: number) {
  const R = ramp();
  const { W, H, u } = s;
  const light = isLight(theme);
  const r = rng(o.seed * 15485863 + 5);
  const n = s.portrait ? 14 : 18;
  const ang = (215 * Math.PI) / 180;
  const dx = Math.cos(ang);
  const dy = -Math.sin(ang);
  ctx.globalAlpha *= k * clamp(o.t / 0.5);
  for (let i = 0; i < n; i++) {
    const period = 2.2 + r() * 3.2;
    const phase = r() * period;
    const sx = W * (0.1 + r() * 1.1);
    const sy = -H * 0.05 - r() * H * 0.25;
    const life = ((o.t + phase) % period) / period;
    const dist = life * Math.hypot(W, H) * 0.9;
    const hx = sx + dx * dist;
    const hy = sy + dy * dist;
    const len = (120 + r() * 160) * u;
    const a = Math.sin(Math.PI * life);
    const tg = ctx.createLinearGradient(hx, hy, hx - dx * len, hy - dy * len);
    const col = light ? R.a : "#FFFFFF";
    tg.addColorStop(0, alpha(col, (light ? 0.5 : 0.85) * a));
    tg.addColorStop(1, alpha(col, 0));
    ctx.strokeStyle = tg;
    ctx.lineWidth = 1.6 * u;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(hx - dx * len, hy - dy * len);
    ctx.stroke();
    ctx.fillStyle = alpha(light ? R.a : R.d, 0.9 * a);
    ctx.beginPath();
    ctx.arc(hx, hy, 2.2 * u, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Aceternity's spotlight: a soft cone of light that swings in from a top corner. */
function spotlight(ctx: Ctx, s: Stage, theme: Theme, o: BackdropOpts, k: number) {
  const R = ramp();
  const { W, H } = s;
  const light = isLight(theme);
  const p = ease.outCubic(clamp((o.t - 0.1) / 1.6));
  const cx = W * (o.at?.x ?? 0.22) + (1 - p) * -W * 0.15;
  const cy = H * (o.at?.y ?? -0.08) + (1 - p) * -H * 0.1;
  const rot = (-38 * Math.PI) / 180 + Math.sin(o.t * 0.35) * 0.03;
  const len = Math.hypot(W, H) * 0.95;
  ctx.translate(cx, cy);
  ctx.rotate(rot + Math.PI / 2);
  ctx.scale(0.32, 1);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, len);
  const col = light ? R.c : "#FFFFFF";
  g.addColorStop(0, alpha(col, (light ? 0.32 : 0.22) * k * p));
  g.addColorStop(0.45, alpha(col, (light ? 0.12 : 0.08) * k * p));
  g.addColorStop(1, alpha(col, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, len, 0, Math.PI * 2);
  ctx.fill();
}

/** Aceternity's lamp: a V of light opening from a bright line, best on a dark scene behind a headline. */
function lamp(ctx: Ctx, s: Stage, theme: Theme, o: BackdropOpts, k: number) {
  const R = ramp();
  const { W, H, u } = s;
  const light = isLight(theme);
  const cx = W * (o.at?.x ?? 0.5);
  const cy = H * (o.at?.y ?? (s.portrait ? 0.3 : 0.24));
  const p = ease.outCubic(clamp((o.t - 0.15) / 1.1));
  const half = W * (0.12 + 0.2 * p) * (s.portrait ? 1.25 : 1);
  const depth = H * (s.portrait ? 0.35 : 0.5);
  const col = light ? R.a : R.c;
  // the cone, lit from the line downwards (behind the text that sits below the line)
  for (const side of [-1, 1]) {
    const g = ctx.createLinearGradient(cx, cy, cx + side * half, cy + depth * 0.4);
    g.addColorStop(0, alpha(col, (light ? 0.22 : 0.45) * k));
    g.addColorStop(1, alpha(col, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + side * half, cy);
    ctx.lineTo(cx + side * half * 1.7, cy + depth);
    ctx.lineTo(cx, cy + depth);
    ctx.closePath();
    ctx.fill();
  }
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, half * 1.1);
  glow.addColorStop(0, alpha(col, (light ? 0.3 : 0.55) * k * p));
  glow.addColorStop(1, alpha(col, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(cx - half * 1.2, cy - half * 1.2, half * 2.4, half * 2.4);
  // shadow above the line, so the light reads as coming out of it
  const shade = ctx.createLinearGradient(0, cy - H * 0.25, 0, cy);
  const bg = D.palette(theme).bg;
  shade.addColorStop(0, alpha(bg, 0));
  shade.addColorStop(1, alpha(bg, light ? 0.6 : 0.85));
  ctx.fillStyle = shade;
  ctx.fillRect(0, cy - H * 0.25, W, H * 0.25);
  ctx.fillStyle = alpha(light ? R.a : R.d, k);
  const lw = half * 1.15;
  ctx.fillRect(cx - lw, cy - 1.5 * u, lw * 2, 3 * u);
}

/** Magic UI's animated grid: a fine grid faded at the edges, a few cells lighting up and dimming. */
function gridGlow(ctx: Ctx, s: Stage, theme: Theme, o: BackdropOpts, k: number) {
  const R = ramp();
  const { W, H, u } = s;
  const light = isLight(theme);
  const cell = (s.portrait ? 72 : 64) * u;
  const g = layer(W, H, "grid");
  const off = ((o.t * 4 * u) % cell) - cell;
  g.strokeStyle = alpha(light ? R.ink : "#FFFFFF", light ? 0.09 : 0.08);
  g.lineWidth = Math.max(1, u);
  g.beginPath();
  for (let x = off; x < W + cell; x += cell) {
    g.moveTo(Math.round(x) + 0.5, 0);
    g.lineTo(Math.round(x) + 0.5, H);
  }
  for (let y = off; y < H + cell; y += cell) {
    g.moveTo(0, Math.round(y) + 0.5);
    g.lineTo(W, Math.round(y) + 0.5);
  }
  g.stroke();
  const cols = Math.ceil(W / cell) + 2;
  const rows = Math.ceil(H / cell) + 2;
  const r = rng(o.seed * 2654435761 + 17);
  for (let i = 0; i < 26; i++) {
    const cx = Math.floor(r() * cols);
    const cy = Math.floor(r() * rows);
    const period = 2.4 + r() * 2.2;
    const q = ((o.t + r() * period) % period) / period;
    const a = Math.pow(Math.sin(Math.PI * q), 2);
    g.fillStyle = alpha(i % 4 ? R.a : R.c, (light ? 0.16 : 0.22) * a);
    g.fillRect(off + cx * cell + 1, off + cy * cell + 1, cell - 2, cell - 2);
  }
  const fx = W * (o.at?.x ?? 0.5);
  const fy = H * (o.at?.y ?? 0.42);
  radialMask(g, fx, fy, Math.min(W, H) * 0.12, Math.max(W, H) * 0.62);
  ctx.globalAlpha *= k * clamp(o.t / 0.6);
  ctx.drawImage(g.canvas, 0, 0);
}

/** A dot pattern faded at the edges, drifting slowly, with a few dots brightening. */
/** Out-of-focus lines of code scrolling slowly behind the words ("built-in safeguards", security, developer). */
function code(ctx: Ctx, s: Stage, theme: Theme, o: BackdropOpts, k: number) {
  const R = ramp();
  const { W, H, u } = s;
  const light = isLight(theme);
  const g = layer(W, H, "code");
  const r = rng(o.seed * 7919 + 11);
  const lh = 34 * u;
  const rows = Math.ceil(H / lh) + 3;
  const scroll = (o.t * 14 * u) % lh;
  for (let i = 0; i < rows; i++) {
    const y = i * lh - scroll - lh;
    let x = W * 0.06 + Math.floor(r() * 4) * 36 * u;
    const parts = 1 + Math.floor(r() * 4);
    for (let j = 0; j < parts && x < W * 0.94; j++) {
      const w = (40 + r() * 220) * u;
      const accent = r() < 0.14;
      g.fillStyle = alpha(accent ? R.a : light ? R.ink : "#FFFFFF", accent ? 0.3 : light ? 0.13 + r() * 0.08 : 0.12);
      D.rrect(g, x, y + lh * 0.3, w, lh * 0.38, lh * 0.12);
      g.fill();
      x += w + (14 + r() * 30) * u;
    }
  }
  ctx.save();
  ctx.globalAlpha *= k * clamp(o.t / 0.4);
  ctx.filter = `blur(${(6 * u).toFixed(1)}px)`;
  ctx.drawImage(g.canvas, 0, 0);
  ctx.restore();
}

function dots(ctx: Ctx, s: Stage, theme: Theme, o: BackdropOpts, k: number) {
  const R = ramp();
  const { W, H, u } = s;
  const light = isLight(theme);
  const step = 34 * u;
  const g = layer(W, H, "dots");
  const ox = (o.t * 3 * u) % step;
  const oy = (o.t * 2 * u) % step;
  g.fillStyle = alpha(light ? R.ink : "#FFFFFF", light ? 0.16 : 0.14);
  for (let y = -step + oy; y < H + step; y += step) for (let x = -step + ox; x < W + step; x += step) g.fillRect(x, y, 2.2 * u, 2.2 * u);
  const r = rng(o.seed * 40503 + 29);
  for (let i = 0; i < 40; i++) {
    const x = Math.floor(r() * (W / step)) * step + ox;
    const y = Math.floor(r() * (H / step)) * step + oy;
    const q = ((o.t + r() * 3) % 3) / 3;
    const a = Math.pow(Math.sin(Math.PI * q), 3);
    g.fillStyle = alpha(R.a, 0.9 * a);
    g.beginPath();
    g.arc(x + 1.1 * u, y + 1.1 * u, 3.2 * u, 0, Math.PI * 2);
    g.fill();
  }
  radialMask(g, W * (o.at?.x ?? 0.5), H * (o.at?.y ?? 0.45), Math.min(W, H) * 0.1, Math.max(W, H) * 0.6);
  ctx.globalAlpha *= k * clamp(o.t / 0.6);
  ctx.drawImage(g.canvas, 0, 0);
}

/** Magic UI's ripple: rings breathing out from a centre (behind a logo, a hub or a stat). */
function ripple(ctx: Ctx, s: Stage, theme: Theme, o: BackdropOpts, k: number) {
  const R = ramp();
  const { W, H, u } = s;
  const light = isLight(theme);
  const cx = W * (o.at?.x ?? 0.5);
  const cy = H * (o.at?.y ?? 0.5);
  const base = Math.min(W, H) * 0.16;
  const n = 7;
  for (let i = 0; i < n; i++) {
    const rr = base + i * Math.min(W, H) * 0.075 + Math.sin(o.t * 1.6 - i * 0.5) * 6 * u;
    const a = (1 - i / n) * (light ? 0.14 : 0.18) * k * clamp(o.t / 0.5 - i * 0.08);
    if (a <= 0) continue;
    ctx.fillStyle = alpha(light ? R.a : R.b, a * 0.35);
    ctx.strokeStyle = alpha(light ? R.a : R.d, a);
    ctx.lineWidth = Math.max(1, 1.2 * u);
    ctx.beginPath();
    ctx.arc(cx, cy, rr, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

/** Twinkling stars drifting upwards, for dark scenes. */
function stars(ctx: Ctx, s: Stage, theme: Theme, o: BackdropOpts, k: number) {
  const R = ramp();
  const { W, H, u } = s;
  const r = rng(o.seed * 9301 + 49297);
  const n = s.portrait ? 90 : 110;
  for (let i = 0; i < n; i++) {
    const x = r() * W;
    const speed = (4 + r() * 14) * u;
    const y = (((r() * H - o.t * speed) % H) + H) % H;
    const tw = 0.4 + 0.6 * Math.pow((Math.sin(o.t * (1 + r() * 2) + r() * 6.28) + 1) / 2, 2);
    const size = (0.8 + r() * 1.8) * u;
    ctx.fillStyle = alpha(isLight(theme) ? R.a : i % 5 ? "#FFFFFF" : R.d, (isLight(theme) ? 0.35 : 0.8) * tw * k * clamp(o.t / 0.6));
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---------------------------------------------------------------- surfaces

/**
 * Magic UI's border beam: a short arc of light that travels round a rounded rectangle's edge.
 * `t` in seconds; one lap takes `period` seconds.
 */
export function borderBeam(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, t: number, o: { u: number; period?: number; width?: number; color?: string; color2?: string; arc?: number; alpha?: number } = { u: 1 }) {
  const R = ramp();
  const period = o.period ?? 3.2;
  const arc = o.arc ?? 0.16;
  const a0 = ((t / period) % 1) * Math.PI * 2 - Math.PI / 2;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const g = (ctx as any).createConicGradient ? (ctx as any).createConicGradient(a0, cx, cy) : null;
  if (!g) return;
  const c1 = o.color ?? R.b;
  const c2 = o.color2 ?? R.c;
  g.addColorStop(0, alpha(c1, 0));
  g.addColorStop(arc * 0.55, alpha(c1, 0.9));
  g.addColorStop(arc, alpha(c2, 0));
  g.addColorStop(1, alpha(c2, 0));
  ctx.save();
  ctx.globalAlpha *= o.alpha ?? 1;
  ctx.strokeStyle = g;
  ctx.lineWidth = (o.width ?? 2.5) * o.u;
  D.rrect(ctx, x, y, w, h, r);
  ctx.stroke();
  // a soft halo outside the stroke where the light is
  ctx.filter = `blur(${Math.round(6 * o.u)}px)`;
  ctx.globalAlpha *= 0.7;
  ctx.lineWidth = (o.width ?? 2.5) * 3 * o.u;
  ctx.stroke();
  ctx.restore();
}

/** A diagonal band of light sweeping across a shape once every `period` seconds (buttons, cards, the logo). */
export function shine(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, t: number, o: { period?: number; strength?: number; delay?: number } = {}) {
  const period = o.period ?? 2.8;
  const q = (t - (o.delay ?? 0)) % period;
  if (t < (o.delay ?? 0) || q > 0.9) return;
  const p = ease.inOutCubic(q / 0.9);
  const band = Math.max(w, h) * 0.45;
  const sx = x - band + (w + band * 2) * p;
  ctx.save();
  D.rrect(ctx, x, y, w, h, r);
  ctx.clip();
  const g = ctx.createLinearGradient(sx - band / 2, y, sx + band / 2, y + h * 0.35);
  g.addColorStop(0, "rgba(255,255,255,0)");
  g.addColorStop(0.5, `rgba(255,255,255,${0.42 * (o.strength ?? 1)})`);
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

// ---------------------------------------------------------------- text effects

export { TEXT_FX, type TextFx } from "./fxnames";

let sceneTextFx: string | null = null;
/** Set by the composition before each scene draws: the scene's `textFx`. */
export function setTextFx(v: unknown) {
  sceneTextFx = typeof v === "string" && (TEXT_FX as readonly string[]).includes(v) ? v : null;
}
export const textFx = () => sceneTextFx;

const GLYPHS = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#₦%";

/** Before a highlighted word is drawn: the marker sits under it. `since`: seconds since the word started entering. */
export function fxUnder(ctx: Ctx, x: number, base: number, w: number, size: number, color: string, since: number) {
  if (sceneTextFx !== "marker") return;
  if (!/^#|^grad:/.test(color)) color = ramp().a;
  const p = ease.inOutCubic(clamp((since - 0.35) / 0.45));
  if (p <= 0) return;
  const h = size * 0.42;
  const y = base - h * 0.82;
  const skew = size * 0.08;
  ctx.save();
  ctx.fillStyle = alpha(D.solid(color), 0.2);
  ctx.beginPath();
  ctx.moveTo(x - skew, y + h);
  ctx.lineTo(x - skew + (w + skew * 2) * p, y + h);
  ctx.lineTo(x + (w + skew * 2) * p, y);
  ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** The text a highlighted word shows while it enters: scrambled glyphs that resolve left to right. */
export function fxText(text: string, since: number): string {
  if (sceneTextFx !== "scramble") return text;
  const dur = 0.55 + text.length * 0.025;
  if (since >= dur) return text;
  const r = rng(hashString(text) + Math.floor(Math.max(0, since) * 24) * 131);
  const fixed = Math.floor(clamp(since / dur) * text.length);
  return text
    .split("")
    .map((ch, i) => (i < fixed || /[\s.,!?*]/.test(ch) ? ch : GLYPHS[Math.floor(r() * GLYPHS.length)]))
    .join("");
}

/** After a highlighted word is drawn: a shimmer, an underline or a drifting gradient over it. `setFont` sets the word's font. */
export function fxOver(ctx: Ctx, text: string, x0: number, y0: number, w: number, size: number, color: string, since: number, setFont: () => void) {
  if (!sceneTextFx || sceneTextFx === "marker" || sceneTextFx === "scramble") return;
  const R = ramp();
  if (sceneTextFx === "underline") {
    const p = ease.inOutCubic(clamp((since - 0.3) / 0.5));
    if (p <= 0) return;
    ctx.save();
    ctx.strokeStyle = /^#/.test(D.solid(color)) ? D.solid(color) : R.a;
    ctx.lineWidth = Math.max(2, size * 0.06);
    ctx.lineCap = "round";
    ctx.beginPath();
    const yy = y0 + size * 0.14;
    ctx.moveTo(x0, yy);
    // a hand-drawn curve rather than a ruler line
    const n = 12;
    for (let i = 1; i <= n; i++) {
      const q = (i / n) * p;
      ctx.lineTo(x0 + w * q, yy + Math.sin(q * Math.PI * 1.2) * size * 0.035);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }
  ctx.save();
  setFont();
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  if (sceneTextFx === "shimmer") {
    const period = 2.6;
    const q = ((since - 0.4) % period) / period;
    if (since < 0.4 || q > 0.7) {
      ctx.restore();
      return;
    }
    const band = Math.max(w * 0.35, size * 0.9);
    const cx = x0 - band + (w + band * 2) * (q / 0.7);
    const g = ctx.createLinearGradient(cx - band, 0, cx + band, 0);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.5, "rgba(255,255,255,0.75)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
  } else {
    const shift = (since * 0.25) % 1;
    const g = ctx.createLinearGradient(x0 - w * shift, 0, x0 + w * (2 - shift), 0);
    g.addColorStop(0, R.a);
    g.addColorStop(0.33, R.c);
    g.addColorStop(0.66, R.b);
    g.addColorStop(1, R.a);
    ctx.fillStyle = g;
  }
  ctx.fillText(text, x0, y0);
  ctx.restore();
}

/** The same three for a laid-out word (headlines drawn with riseWords). */
export function wordUnder(ctx: Ctx, l: TextLayout, w: LaidWord, since: number, color: string) {
  if (w.highlight) fxUnder(ctx, w.x, w.y, w.w, l.size, color, since);
}
export function wordText(w: LaidWord, since: number): string {
  return w.highlight ? fxText(w.text, since) : w.text;
}
export function wordOver(ctx: Ctx, l: TextLayout, w: LaidWord, since: number, color: string, dx = 0, dy = 0) {
  if (w.highlight) fxOver(ctx, w.text, w.x + dx, w.y + dy, w.w, l.size, color, since, () => D.fontFor(ctx, l, w));
}

// ---------------------------------------------------------------- the odometer

/**
 * Animate UI's sliding number, as a mechanical odometer: each digit of `final` sits in its own column and
 * rolls continuously with `value` (lower digits spin faster and blur), separators and prefix stay put.
 * Draws with the current font, from baseline (x, y), aligned left, centre or right.
 */
export function odometer(
  ctx: Ctx,
  final: string,
  value: number,
  x: number,
  y: number,
  size: number,
  color: string | CanvasGradient,
  align: CanvasTextAlign = "left",
  o: { prev?: number; prefix?: number; suffix?: number; affix?: string | CanvasGradient; centres?: number[] } = {},
) {
  const chars = [...final];
  // place of each digit (10^place), counted from the decimal point
  const intDigits = (() => {
    const dot = final.indexOf(".");
    const intPart = dot >= 0 ? final.slice(0, dot) : final;
    return intPart.replace(/[^0-9]/g, "").length;
  })();
  let seen = 0;
  const places = chars.map((ch) => {
    if (!/[0-9]/.test(ch)) return null;
    seen++;
    return seen <= intDigits ? intDigits - seen : -(seen - intDigits);
  });
  // each column is as wide as its final character, so the landed figure lines up with ordinary text of the
  // same font (a flow hands the figure back to the screenshot's own pixels the moment it lands)
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const lowest = Math.min(...(places.filter((q) => q !== null) as number[]));
  const total = widths.reduce((a, b) => a + b, 0);
  let cx = align === "center" ? x - total / 2 : align === "right" || align === "end" ? x - total : x;
  const v = Math.abs(value);
  const vp = Math.abs(o.prev ?? value);
  const lineH = size * 1.2;
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const affixAt = (i: number) => (o.prefix && i < o.prefix) || (o.suffix && i >= chars.length - o.suffix);
  chars.forEach((ch, i) => {
    const pl = places[i];
    const cw = widths[i];
    // given character centres (a figure on a screenshot): each column sits where the picture has that character
    if (o.centres) cx = x + o.centres[i] - cw / 2;
    const fill = affixAt(i) && o.affix ? o.affix : color;
    if (pl === null) {
      // a separator shows once the digit before it has appeared
      const nextDigit = places.slice(i + 1).find((q) => q !== null);
      const show = ch === "," && nextDigit !== undefined && nextDigit !== null ? clamp((v / Math.pow(10, nextDigit + 1) - 0.9) / 0.1) : 1;
      ctx.save();
      ctx.globalAlpha *= show;
      ctx.fillStyle = fill;
      ctx.fillText(ch, cx, y);
      ctx.restore();
      cx += cw;
      return;
    }
    const unit = Math.pow(10, pl);
    // the lowest wheel turns continuously; each higher wheel only turns while the one below rolls over 9 → 0
    const n = v / unit;
    let pos: number;
    if (pl === lowest) pos = n;
    else {
      const base = Math.floor(n + 1e-9);
      const rem = n - base;
      pos = base + ease.inOutCubic(clamp((rem - 0.9) / 0.1));
    }
    // a leading place stays empty (never a leading zero) until the wheel below carries into it
    const lead = pl > 0 && v < unit ? clamp((v / unit - 0.9) / 0.1) : 1;
    const speed = Math.abs(v - vp) / unit;
    let lo = Math.floor(pos + 1e-9);
    let frac = pos - lo;
    if (frac > 0.995) {
      lo += 1;
      frac = 0;
    }
    lo = ((lo % 10) + 10) % 10;
    ctx.save();
    ctx.globalAlpha *= lead;
    ctx.beginPath();
    ctx.rect(cx - 2, y - size * 0.82, cw + 4, size * 0.98);
    ctx.clip();
    if (speed > 0.15) ctx.filter = `blur(${Math.min(size * 0.06, speed * size * 0.02).toFixed(1)}px)`;
    ctx.fillStyle = fill;
    const dyy = frac * lineH;
    const a0 = ctx.globalAlpha;
    ctx.globalAlpha = a0 * (1 - 0.7 * frac);
    ctx.fillText(String(lo % 10), cx + (cw - ctx.measureText(String(lo % 10)).width) / 2, y - dyy);
    ctx.globalAlpha = a0 * (0.3 + 0.7 * frac);
    if (frac > 0.001) ctx.fillText(String((lo + 1) % 10), cx + (cw - ctx.measureText(String((lo + 1) % 10)).width) / 2, y - dyy + lineH);
    ctx.restore();
    cx += cw;
  });
  ctx.restore();
}

/** Interpolates between colours or numbers through stops, with Motion's maths (used for gradients that drift). */
export const lerpColor = (a: string, b: string, p: number) => mix(a, b, clamp(p));
export { lerp };
