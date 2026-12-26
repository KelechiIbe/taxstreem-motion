// The illustrated story panel: one illustration (an AI picture made from the video's illustration bible, or the
// team's own art) filmed like a shot in an animated short. A directed camera moves across it, optional cut-out layers
// slide at their own depth (parallax), the air in the shot moves (dust, rain, embers, fireflies, haze), a soft light
// breathes, and a storybook line lands word by word. Colours come from the palette, type from the look's text roles.
// Every frame is a pure function of t: particles come from a seeded generator, nothing is carried between frames.

import * as D from "./draw";
import type { Ctx } from "./draw";
import { clamp, ease, lerp, rng } from "./lib";
import { alpha, mix } from "./looks";
import { arr, headColors, mediaTime, overlayPalette, riseWords, spCalm, str, type SceneCtx, type Template } from "./scenes";

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(+v) ? +v : d);

interface Cam {
  x: number;
  y: number;
  zoom: number;
}

/** The camera a beat gets when the scene doesn't direct one. */
const BEAT_CAMERA: Record<string, string> = { open: "reveal", sting: "push", turn: "pull", after: "drift", end: "hold" };

/** Start and end of the move, and its easing, from a preset or a {from, to} the scene directs. */
function cameraPath(p: Record<string, any>): { from: Cam; to: Cam; fn: (q: number) => number; span: number } {
  const f = p.focus && typeof p.focus === "object" ? { x: clamp(num(p.focus.x, 0.5)), y: clamp(num(p.focus.y, 0.5)) } : { x: 0.5, y: 0.5 };
  const cam = p.camera;
  if (cam && typeof cam === "object" && cam.from && cam.to) {
    const pt = (o: any, d: Cam): Cam => ({ x: clamp(num(o?.x, d.x)), y: clamp(num(o?.y, d.y)), zoom: clamp(num(o?.zoom, d.zoom), 1, 4) });
    const from = pt(cam.from, { ...f, zoom: 1 });
    return { from, to: pt(cam.to, from), fn: ease.smooth, span: clamp(num(cam.span, 1), 0.3, 1) };
  }
  const kind = str(typeof cam === "string" ? cam : "", BEAT_CAMERA[str(p.beat)] ?? "drift");
  switch (kind) {
    case "reveal":
      // starts on the detail that matters and pulls back to show where we are (the story's establishing shot)
      return { from: { ...f, zoom: 2.1 }, to: { x: 0.5, y: 0.5, zoom: 1.02 }, fn: ease.outQuart, span: 0.78 };
    case "push":
      return { from: { ...f, zoom: 1.02 }, to: { ...f, zoom: 1.22 }, fn: ease.smooth, span: 1 };
    case "pull":
      return { from: { ...f, zoom: 1.28 }, to: { ...f, zoom: 1.02 }, fn: ease.smooth, span: 1 };
    case "pan-left":
      return { from: { x: 0.78, y: f.y, zoom: 1.18 }, to: { x: 0.22, y: f.y, zoom: 1.18 }, fn: ease.smooth, span: 1 };
    case "pan-right":
      return { from: { x: 0.22, y: f.y, zoom: 1.18 }, to: { x: 0.78, y: f.y, zoom: 1.18 }, fn: ease.smooth, span: 1 };
    case "rise":
      return { from: { x: f.x, y: 0.78, zoom: 1.18 }, to: { x: f.x, y: 0.22, zoom: 1.18 }, fn: ease.smooth, span: 1 };
    case "fall":
      return { from: { x: f.x, y: 0.22, zoom: 1.18 }, to: { x: f.x, y: 0.78, zoom: 1.18 }, fn: ease.smooth, span: 1 };
    case "hold":
      return { from: { ...f, zoom: 1.05 }, to: { ...f, zoom: 1.08 }, fn: ease.smooth, span: 1 };
    case "drift":
    default:
      return { from: { x: f.x - 0.05, y: f.y + 0.03, zoom: 1.07 }, to: { x: f.x + 0.05, y: f.y - 0.03, zoom: 1.14 }, fn: ease.smooth, span: 1 };
  }
}

/** Where a picture of size iw x ih lands in a box so that point (x, y) of it sits at the centre, never showing an edge. */
function place(box: { x: number; y: number; w: number; h: number }, iw: number, ih: number, cam: Cam) {
  const base = Math.max(box.w / iw, box.h / ih);
  const dw = iw * base * cam.zoom;
  const dh = ih * base * cam.zoom;
  const x = clamp(box.x + box.w / 2 - cam.x * dw, box.x + box.w - dw, box.x);
  const y = clamp(box.y + box.h / 2 - cam.y * dh, box.y + box.h - dh, box.y);
  return { x, y, dw, dh };
}

/** The air in the shot, in three depths that slide with the camera at their own speed. */
function drawAir(c: SceneCtx, ctx: Ctx, kind: string, box: { x: number; y: number; w: number; h: number }, shift: { x: number; y: number }, intensity: number) {
  if (!kind || kind === "none") return;
  const { t, s } = c;
  const u = s.u;
  const r = rng(1013 + c.index * 37);
  const wrap = (v: number) => ((v % 1) + 1) % 1;
  const accent = D.solid(c.pal.accent);
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();
  if (kind === "haze") {
    // two soft banks of mist drifting across at different speeds
    for (let k = 0; k < 3; k++) {
      const depth = 0.4 + k * 0.3;
      const cx = box.x + wrap(r() + t * 0.012 * (k + 1)) * box.w * 1.4 - box.w * 0.2 + shift.x * depth;
      const cy = box.y + box.h * (0.55 + r() * 0.35) + shift.y * depth;
      const rad = box.w * (0.5 + r() * 0.3);
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      g.addColorStop(0, `rgba(255,255,255,${0.16 * intensity})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(box.x, box.y, box.w, box.h);
    }
    ctx.restore();
    return;
  }
  const n = Math.round((kind === "rain" ? 110 : kind === "fireflies" ? 18 : 46) * intensity);
  for (let i = 0; i < n; i++) {
    const x0 = r();
    const y0 = r();
    const depth = 0.25 + r() * 0.75;
    const speed = 0.5 + r() * 0.5;
    const phase = r() * Math.PI * 2;
    const px = (q: number) => box.x + wrap(q) * box.w + shift.x * depth;
    const py = (q: number) => box.y + wrap(q) * box.h + shift.y * depth;
    if (kind === "rain") {
      // fine streaks slanting down; nearer drops are longer and faster
      const y = py(y0 + t * (0.9 + depth * 0.9) * speed);
      const x = px(x0 + t * 0.06 * speed) - (y - box.y) * 0.12;
      const len = (26 + depth * 46) * u;
      ctx.strokeStyle = `rgba(255,255,255,${(0.12 + depth * 0.22) * intensity})`;
      ctx.lineWidth = Math.max(1, (0.8 + depth * 1.4) * u);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - len * 0.18, y + len);
      ctx.stroke();
    } else if (kind === "embers") {
      // sparks rising and flickering in the accent colour
      const y = py(y0 - t * 0.05 * (0.6 + depth) * speed);
      const x = px(x0 + Math.sin(t * 1.3 + phase) * 0.012);
      const a = (0.35 + 0.45 * (0.5 + 0.5 * Math.sin(t * 7 * speed + phase))) * depth * intensity;
      ctx.globalAlpha = a;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(x, y, (1.6 + depth * 3.2) * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (kind === "fireflies") {
      // a few soft lights wandering and blinking
      const x = px(x0 + Math.sin(t * 0.35 * speed + phase) * 0.05);
      const y = py(y0 + Math.cos(t * 0.27 * speed + phase * 1.7) * 0.04);
      const blink = Math.pow(0.5 + 0.5 * Math.sin(t * 2.2 * speed + phase), 3);
      const rad = (8 + depth * 16) * u;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, `rgba(255,255,255,${0.85 * blink * intensity})`);
      g.addColorStop(0.25, alpha(accent, 0.5 * blink * intensity));
      g.addColorStop(1, alpha(accent, 0));
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    } else {
      // dust motes floating in the light
      const y = py(y0 - t * 0.018 * speed);
      const x = px(x0 + Math.sin(t * 0.5 * speed + phase) * 0.01 + t * 0.006);
      ctx.globalAlpha = (0.18 + 0.4 * depth) * (0.6 + 0.4 * Math.sin(t * 1.7 + phase)) * intensity;
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(x, y, (1.2 + depth * 2.8) * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
}

/** A soft light in the shot (a lamp, a window, a phone's glow) that breathes slowly. */
function drawLight(c: SceneCtx, ctx: Ctx, light: any, img: { x: number; y: number; dw: number; dh: number }) {
  if (!light || typeof light !== "object") return;
  const { t, s } = c;
  const cx = img.x + clamp(num(light.x, 0.5)) * img.dw;
  const cy = img.y + clamp(num(light.y, 0.3)) * img.dh;
  const rad = Math.max(s.W, s.H) * clamp(num(light.r, 0.35), 0.05, 1);
  const breathe = 0.85 + 0.15 * Math.sin(t * 1.6);
  const col = light.tone === "accent" ? D.solid(c.pal.accent) : "#FFFFFF";
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad * breathe);
  g.addColorStop(0, alpha(col, 0.34 * clamp(num(light.strength, 1), 0, 1.5)));
  g.addColorStop(1, alpha(col, 0));
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s.W, s.H);
  ctx.restore();
}

/** `*word*` marks the accent word, as in sentence; returns the plain text and the marked words. */
function marked(src: string): { text: string; highlight: string[] } {
  const words: string[] = [];
  const text = src.replace(/\*([^*]+)\*/g, (_m, w: string) => {
    words.push(...w.split(/\s+/));
    return w;
  });
  // the layout highlights a word wherever it appears, so a word that also stands outside the marks ("a", "her") stays plain
  const outside = new Set(src.replace(/\*[^*]+\*/g, " ").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  const highlight = words.filter((w) => !outside.has(w.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")));
  return { text, highlight };
}

export const story: Template = (c) => {
  const { ctx, s, p, t, d } = c;
  const u = s.u;
  const id = p.media ?? p.image ?? p.video;
  const frame = str(p.frame, "full");
  const intro = spCalm(t, 1.2);

  // ---- where the picture sits
  let box = { x: 0, y: 0, w: s.W, h: s.H };
  let radius = 0;
  if (frame === "panel") {
    // a storybook page: the picture as a framed plate on the scene's ground, settling from a slight tilt
    const m = (s.portrait ? 70 : 64) * u;
    const textRoom = p.line && !s.landscape ? 0.2 : 0;
    box = { x: s.safe.x - m * 0.4, y: s.safe.y, w: s.safe.w + m * 0.8, h: s.safe.h * (1 - textRoom) };
    radius = D.radius(28 * u);
  }

  // ---- the camera
  const path = cameraPath(p);
  const q = path.fn(clamp(t / Math.max(0.5, d * path.span)));
  const cam: Cam = { x: lerp(path.from.x, path.to.x, q), y: lerp(path.from.y, path.to.y, q), zoom: lerp(path.from.zoom, path.to.zoom, q) };
  const m = c.media(id, mediaTime(c, id, p));
  const info = c.mediaInfo(id);

  ctx.save();
  if (frame === "panel") {
    const tilt = (1 - intro) * -0.035;
    ctx.translate(box.x + box.w / 2, box.y + box.h / 2 + (1 - intro) * 60 * u);
    ctx.rotate(tilt);
    ctx.translate(-(box.x + box.w / 2), -(box.y + box.h / 2));
    ctx.globalAlpha *= clamp(intro * 1.5);
    D.card(ctx, box.x - 14 * u, box.y - 14 * u, box.w + 28 * u, box.h + 28 * u, radius + 14 * u, c.pal.card, u, { elevation: 1.4 });
    D.rrect(ctx, box.x, box.y, box.w, box.h, radius);
    ctx.clip();
  } else {
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.w, box.h);
    ctx.clip();
  }

  let img = { x: box.x, y: box.y, dw: box.w, dh: box.h };
  let shift = { x: 0, y: 0 };
  if (m) {
    img = place(box, m.width, m.height, cam);
    // how far the camera has travelled since the start: nearer layers and the air move further
    const start = place(box, m.width, m.height, path.from);
    shift = { x: img.x + img.dw / 2 - (start.x + start.dw / 2), y: img.y + img.dh / 2 - (start.y + start.dh / 2) };
    const grade = GRADES[str(p.grade)];
    if (grade) ctx.filter = grade;
    ctx.drawImage(m.source, img.x, img.y, img.dw, img.dh);
    ctx.filter = "none";
  } else {
    if (!info) c.warn(`Scene "${c.scene.id}": illustration "${str(id, "(none)")}" isn't in the studio yet.`);
    const g = ctx.createLinearGradient(box.x, box.y, box.x, box.y + box.h);
    g.addColorStop(0, D.solid(c.pal.softCard));
    g.addColorStop(1, D.solid(c.pal.subtle));
    ctx.fillStyle = g;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    const is = Math.min(box.w, box.h) * 0.14;
    D.icon(ctx, "image", box.x + box.w / 2 - is / 2, box.y + box.h / 2 - is / 2, is, c.pal.muted, 1, 1.6);
  }

  // ---- cut-out layers (transparent PNGs) at their own depth: the nearer, the further they slide
  for (const L of arr<any>(p.layers).slice(0, 3)) {
    const lm = c.media(str(L?.media ?? L?.image), 0);
    if (!lm) continue;
    const depth = clamp(num(L.depth, 0.6));
    const lw = box.w * clamp(num(L.w, 0.5), 0.05, 1.5) * (1 + (cam.zoom - 1) * (1 + depth * 0.5));
    const lh = (lw * lm.height) / lm.width;
    const lx = box.x + clamp(num(L.x, 0.5), -0.5, 1.5) * box.w - lw / 2 + shift.x * (1 + depth * 0.8);
    const anchorBottom = str(L.anchor, "bottom") === "bottom";
    const ly = box.y + clamp(num(L.y, anchorBottom ? 1 : 0.5), -0.5, 1.5) * box.h - (anchorBottom ? lh : lh / 2) + shift.y * (1 + depth * 0.8);
    ctx.drawImage(lm.source, lx, ly, lw, lh);
  }

  drawLight(c, ctx, p.light, img);
  drawAir(c, ctx, str(p.air ?? p.atmosphere, "none"), box, shift, clamp(num(p.airIntensity, 1), 0.2, 1.6));

  // ---- vignette and film grain: the frame feels shot, not pasted
  if (p.vignette !== false) {
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    const g = ctx.createRadialGradient(cx, cy, Math.min(box.w, box.h) * 0.35, cx, cy, Math.hypot(box.w, box.h) * 0.62);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, `rgba(0,0,0,${0.42 * clamp(num(p.vignette, 1), 0, 1.5)})`);
    ctx.fillStyle = g;
    ctx.fillRect(box.x, box.y, box.w, box.h);
  }
  ctx.restore();
  D.drawGrain(ctx, s, t, clamp(num(p.grain, 0.07), 0, 0.3));

  // ---- letterbox bars slide in: a cinematic frame for the big moments
  if (frame === "letterbox") {
    const bar = s.landscape ? Math.max(0, (s.H - s.W / 2.39) / 2) : s.H * (s.portrait ? 0.085 : 0.07);
    const k = ease.outCubic(clamp(t / 0.7));
    ctx.fillStyle = D.solid(D.palette("dark").bg);
    ctx.fillRect(0, 0, s.W, bar * k);
    ctx.fillRect(0, s.H - bar * k, s.W, bar * k);
  }

  // ---- the chapter label and the storybook line
  const chapter = str(p.chapter);
  const line = str(p.line);
  if (!chapter && !line) return;
  // on a page the words sit under the plate; in 16:9 the plate fills the page, so they sit over it like the full frame
  const onPicture = frame !== "panel" || s.landscape;
  const pal = onPicture ? overlayPalette(c, "dark") : c.pal;
  const position = str(p.position, onPicture ? "top" : "bottom");
  const align: "left" | "center" = p.align === "center" ? "center" : "left";
  const maxW = s.landscape ? s.safe.w * 0.66 : s.safe.w;
  const x = align === "center" ? s.W / 2 : s.safe.x;
  const size = num(p.size, 1) * (s.portrait ? 84 : s.landscape ? 78 : 68) * u;
  const { text, highlight } = marked(line);
  const at = num(p.lineAt, 0.5);
  const probe = line ? D.layoutText(ctx, text, x, 0, { maxWidth: maxW, size, weight: 500, maxLines: 3, lineHeight: 1.14, align, highlight }) : null;
  const ks = 26 * u;
  const blockH = (chapter ? ks + 30 * u : 0) + (probe ? probe.height : 0);
  const top = position === "bottom" ? s.safe.y + s.safe.h - blockH : position === "center" ? s.safe.y + (s.safe.h - blockH) / 2 : s.safe.y + (frame === "letterbox" && !s.landscape ? s.H * 0.03 : 0);
  if (onPicture) {
    // a gentle scrim on the side the words sit, so they read on any illustration
    const g = position === "bottom" ? ctx.createLinearGradient(0, s.H, 0, top - 120 * u) : ctx.createLinearGradient(0, 0, 0, top + blockH + 160 * u);
    g.addColorStop(0, "rgba(6,8,12,0.62)");
    g.addColorStop(1, "rgba(6,8,12,0)");
    ctx.save();
    ctx.globalAlpha *= clamp((t - at + 0.6) / 0.6);
    ctx.fillStyle = g;
    ctx.fillRect(0, position === "bottom" ? top - 120 * u : 0, s.W, position === "bottom" ? s.H - top + 120 * u : top + blockH + 160 * u);
    ctx.restore();
  }
  let y = top;
  if (chapter) {
    D.kicker(ctx, chapter, x, y + ks, ks, pal.muted, pal.accent, spCalm(t - (at - 0.25), 0.7), align);
    y += ks + 30 * u;
  }
  if (probe && line) {
    const l = D.layoutText(ctx, text, x, y, { maxWidth: maxW, size: probe.size, weight: 500, maxLines: 3, lineHeight: 1.14, align, highlight, exact: true });
    if (l.overflow) c.warn(`Scene "${c.scene.id}": the story line is too long to fit; shorten it.`);
    const cc: SceneCtx = { ...c, pal };
    const col = headColors(cc, highlight.length > 0);
    // over an illustration the accent is lifted toward white so it reads on deep night colours as well as on sky
    const hl = onPicture && col.hl ? mix(D.solid(col.hl), "#FFFFFF", 0.42) : col.hl;
    riseWords(cc, l, at, { color: col.color, hl, dimAlpha: col.dimAlpha, stagger: 0.09, settle: 0.9 });
  }
};

/** Colour grades for illustrations (props.grade), the same names as media's. */
const GRADES: Record<string, string> = {
  mono: "grayscale(1) contrast(1.12) brightness(0.86)",
  dark: "brightness(0.7) saturate(0.92)",
  warm: "sepia(0.18) saturate(1.1) brightness(0.98)",
  cool: "saturate(0.85) hue-rotate(-8deg) brightness(0.94)",
  night: "brightness(0.62) saturate(0.85) hue-rotate(-12deg)",
};
