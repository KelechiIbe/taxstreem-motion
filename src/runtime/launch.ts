// Soft Launch: the 2026 AI-assistant launch style, learned frame by frame from a 34-second reference film. A pale ground
// with drifting dot-matrix specks; calm type that blurs in word by word and lets its accent settle to ink; selection
// corners, ink cursors and labelled agent cursors; a giant typed word that shrinks into a prompt bar and bursts into
// app icons; an assistant hub with chat bubbles; words passing behind a person; a selected element with a connector
// being dragged. Cuts land on the beat (about 125 BPM), one to two bars per beat of the story.
//
// Every frame is a pure function of t: positions come from springs and rng(seed), and the person matte read from a
// photo is cached per picture.

import * as D from "./draw";
import type { Ctx, Quad } from "./draw";
import { clamp, ease, lerp, rng } from "./lib";
import { alpha, mix } from "./looks";
import { arr, drawMedia, headerBlock, sp, spCalm, str, type SceneCtx, type Template } from "./scenes";

type Box = { x: number; y: number; w: number; h: number };
const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(+v) ? +v : d);

// ---------------------------------------------------------------- shared pieces

/** Four small dots at the corners of a box: the selection marks around a line or an element. */
export function cornerDots(ctx: Ctx, b: Box, r: number, color: string, a = 1) {
  if (a <= 0.01) return;
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.fillStyle = color;
  for (const [x, y] of [
    [b.x, b.y],
    [b.x + b.w, b.y],
    [b.x, b.y + b.h],
    [b.x + b.w, b.y + b.h],
  ]) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Square handles and a thin outline: a selected element on a design canvas. */
export function handles(ctx: Ctx, b: Box, size: number, color: string, a = 1) {
  if (a <= 0.01) return;
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, size * 0.18);
  ctx.strokeRect(b.x, b.y, b.w, b.h);
  ctx.fillStyle = "#FFFFFF";
  for (const [x, y] of [
    [b.x, b.y],
    [b.x + b.w, b.y],
    [b.x, b.y + b.h],
    [b.x + b.w, b.y + b.h],
  ]) {
    ctx.fillRect(x - size / 2, y - size / 2, size, size);
    ctx.strokeRect(x - size / 2, y - size / 2, size, size);
  }
  ctx.restore();
}

const ARROW = new Path2D("M0 0 L0 17 L4.4 12.9 L7.3 19.6 L10.1 18.4 L7.3 11.8 L13.2 11.8 Z");

/** A solid ink arrow cursor (tip at x, y) with a thin white edge, optionally tilted. */
export function inkCursor(ctx: Ctx, x: number, y: number, size: number, color = "#0A0A0A", a = 1, rot = 0) {
  if (a <= 0.01) return;
  const k = size / 20;
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(k, k);
  ctx.shadowColor = "rgba(10,20,40,0.28)";
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 1.5;
  ctx.fillStyle = color;
  ctx.fill(ARROW);
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 1.3;
  ctx.lineJoin = "round";
  ctx.stroke(ARROW);
  ctx.restore();
}

/** A named cursor: a coloured arrow with its label in a pill beside it (multiplayer, AI agents at work). */
export function labelCursor(ctx: Ctx, x: number, y: number, size: number, label: string, fill: string, fg: string, a = 1) {
  if (a <= 0.01) return;
  inkCursor(ctx, x, y, size, fill, a, -0.12);
  if (!label) return;
  ctx.save();
  ctx.globalAlpha *= a;
  const h = size * 0.95;
  const fs = h * 0.5;
  const w = D.measure(ctx, label, fs, 600, -0.01, "body") + h * 0.8;
  const px = x + size * 0.55;
  const py = y + size * 0.78;
  ctx.shadowColor = "rgba(10,20,40,0.22)";
  ctx.shadowBlur = size * 0.5;
  ctx.shadowOffsetY = size * 0.12;
  D.rrect(ctx, px, py, w, h, h / 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.shadowColor = "transparent";
  D.text(ctx, label, px + h * 0.4, py + h * 0.66, fs, 600, fg, "left", -0.01, "body");
  ctx.restore();
}

/** Code glyphs (< > ( ) [ ] { } ? /) arcing round a point, turning as they fly: "you stay in control". */
export function glyphArc(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, size: number, t: number, seed: number, ink: string, accent: string, muted: string) {
  const r = rng(seed * 131 + 7);
  const chars = ["<", ">", "(", ")", "[", "]", "{", "}", "?", "/"];
  const n = 18;
  for (let i = 0; i < n; i++) {
    const ch = chars[Math.floor(r() * chars.length)];
    const phase = r();
    const speed = 0.11 + r() * 0.05;
    const q = (phase + t * speed) % 1;
    // they sweep over the top of the line from left to right, fading in and out at the ends
    const a = Math.PI * (1.02 - q * 1.04);
    const x = cx + Math.cos(a) * rx * (0.85 + r() * 0.3);
    const y = cy - Math.sin(a) * ry * (0.75 + r() * 0.45) - size * 0.4;
    const vis = Math.sin(Math.PI * q);
    const turn = Math.cos((t * (1.5 + r() * 2) + phase * 6) * Math.PI);
    const color = r() < 0.25 ? accent : r() < 0.5 ? muted : ink;
    ctx.save();
    ctx.globalAlpha *= clamp(vis * 1.4) * clamp(t / 0.3);
    ctx.translate(x, y);
    ctx.scale(Math.max(0.12, Math.abs(turn)), 1);
    ctx.shadowColor = "rgba(10,20,40,0.22)";
    ctx.shadowBlur = size * 0.25;
    ctx.shadowOffsetY = size * 0.12;
    D.text(ctx, ch, 0, size * 0.35, size * (0.8 + r() * 0.5), 600, color, "center", 0, "display");
    ctx.restore();
  }
}

/** A white circle with an icon or a picture, a soft accent glow under it (hub nodes, app icons). */
function bubbleNode(c: SceneCtx, ctx: Ctx, x: number, y: number, r: number, node: { icon?: string; image?: string; label?: string }, a: number) {
  if (a <= 0.01) return;
  const { pal, s } = c;
  const u = s.u;
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.shadowColor = alpha(D.solid(pal.accent), 0.32);
  ctx.shadowBlur = r * 0.9;
  ctx.shadowOffsetY = r * 0.12;
  ctx.fillStyle = D.solid(pal.card);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = alpha(D.solid(pal.accent), 0.18);
  ctx.lineWidth = Math.max(1, 2 * u);
  ctx.stroke();
  const img = node.image ? c.image(node.image) : null;
  if (img) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r * 0.9, 0, Math.PI * 2);
    ctx.clip();
    const sc = Math.max((r * 1.8) / img.width, (r * 1.8) / img.height);
    ctx.drawImage(img, x - (img.width * sc) / 2, y - (img.height * sc) / 2, img.width * sc, img.height * sc);
    ctx.restore();
  } else {
    D.icon(ctx, D.hasIcon(str(node.icon)) ? str(node.icon) : "sparkles", x - r * 0.48, y - r * 0.48, r * 0.96, D.solid(pal.cardFg), 1, 2);
  }
  if (node.label) D.text(ctx, node.label, x, y + r + 26 * u, 22 * u, 500, D.solid(pal.muted), "center", -0.01, "body");
  ctx.restore();
}

/** A chat pill: accent ("Book it, please") or light with a soft shimmer while it's working ("Reading your bank lines"). */
function chatPill(c: SceneCtx, ctx: Ctx, x: number, y: number, h: number, text: string, style: "accent" | "light", t: number, a: number) {
  if (a <= 0.01) return;
  const { pal } = c;
  const fs = h * 0.44;
  const w = D.measure(ctx, text, fs, 500, -0.01, "body") + h * 1.0;
  const x0 = x - w / 2;
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.shadowColor = style === "accent" ? alpha(D.solid(pal.accent), 0.4) : "rgba(10,20,40,0.16)";
  ctx.shadowBlur = h * 0.6;
  ctx.shadowOffsetY = h * 0.12;
  D.rrect(ctx, x0, y - h / 2, w, h, style === "accent" ? h / 2 : h * 0.28);
  ctx.fillStyle = style === "accent" ? D.solid(pal.accent) : D.solid(pal.card);
  ctx.fill();
  ctx.shadowColor = "transparent";
  const fg = style === "accent" ? D.solid(pal.onAccent) : D.solid(pal.cardFg);
  if (style === "light") {
    // working: the words shimmer from faint to full, left to right
    const band = (t * 0.7) % 1.6;
    ctx.save();
    ctx.beginPath();
    D.rrect(ctx, x0, y - h / 2, w, h, h * 0.28);
    ctx.clip();
    D.text(ctx, text, x0 + h * 0.5, y + fs * 0.36, fs, 500, alpha(fg, 0.38), "left", -0.01, "body");
    const g = ctx.createLinearGradient(x0 + (band - 0.6) * w, 0, x0 + band * w, 0);
    g.addColorStop(0, alpha(fg, 0));
    g.addColorStop(0.5, fg);
    g.addColorStop(1, alpha(fg, 0));
    ctx.fillStyle = g;
    D.setFont(ctx, 500, fs, -0.01, "body");
    ctx.textAlign = "left";
    ctx.fillText(text, x0 + h * 0.5, y + fs * 0.36);
    ctx.restore();
  } else D.text(ctx, text, x0 + h * 0.5, y + fs * 0.36, fs, 500, fg, "left", -0.01, "body");
  ctx.restore();
}

/** Rounded app tile with an icon or a picture (the icons that burst out of the prompt bar). */
function appTile(c: SceneCtx, ctx: Ctx, x: number, y: number, size: number, node: { icon?: string; image?: string }, a: number, rot = 0) {
  if (a <= 0.01) return;
  const { pal } = c;
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.shadowColor = "rgba(10,20,40,0.2)";
  ctx.shadowBlur = size * 0.35;
  ctx.shadowOffsetY = size * 0.1;
  D.rrect(ctx, -size / 2, -size / 2, size, size, size * 0.26);
  ctx.fillStyle = D.solid(pal.card);
  ctx.fill();
  ctx.shadowColor = "transparent";
  const img = node.image ? c.image(node.image) : null;
  if (img) {
    const sc = Math.min((size * 0.66) / img.width, (size * 0.66) / img.height);
    ctx.drawImage(img, (-img.width * sc) / 2, (-img.height * sc) / 2, img.width * sc, img.height * sc);
  } else D.icon(ctx, D.hasIcon(str(node.icon)) ? str(node.icon) : "sparkles", -size * 0.3, -size * 0.3, size * 0.6, D.solid(pal.accent), 1, 2);
  ctx.restore();
}

type Node = { icon?: string; image?: string; label?: string };
const nodeOf = (v: any): Node => (typeof v === "string" ? (D.hasIcon(v) ? { icon: v } : { image: v }) : { icon: v?.icon ? str(v.icon) : undefined, image: v?.image ? str(v.image) : undefined, label: v?.label ? str(v.label) : undefined });

// ---------------------------------------------------------------- prompt: a giant typed word becomes a prompt bar

/**
 * The first word types in huge behind a tall gradient caret, then the line shrinks and keeps typing, a prompt bar forms
 * round it, and app icons burst out of the send button.
 */
export const prompt: Template = (c) => {
  const { ctx, s, p, t, d, pal } = c;
  const u = s.u;
  const text = str(p.text, "File every return on time");
  const words = text.split(/\s+/);
  const bigWords = clamp(Math.round(num(p.big, 1)), 0, Math.max(0, words.length - 1));
  const bigText = words.slice(0, bigWords).join(" ");
  const rate = num(p.rate, 13);
  const bigEnd = bigWords ? 0.25 + bigText.length / (rate * 0.55) : 0.1;
  const shrinkDur = 0.45;
  // the settled size: as large as the look wants, smaller only when the whole line plus the send button can't fit
  const small0 = (s.portrait ? 50 : 46) * u;
  const need0 = D.measure(ctx, text, small0, 500, -0.02, "display") + small0 * 2.95;
  const small = need0 > s.safe.w * 0.96 ? (small0 * s.safe.w * 0.96) / need0 : small0;
  const huge = Math.min(s.H * (s.portrait ? 0.15 : 0.3), (s.safe.w * 0.92) / Math.max(2.2, bigText.length * 0.62));
  const k = ease.inOutCubic(clamp((t - bigEnd) / shrinkDur));
  const size = bigWords ? lerp(huge, small, k) : small;
  const tTyped = t < bigEnd ? Math.max(0, (t - 0.25) * rate * 0.55) : bigText.length + Math.max(0, (t - bigEnd - shrinkDur * 0.6) * rate);
  const shown = text.slice(0, Math.min(text.length, Math.floor(tTyped)));
  const done = shown.length >= text.length;
  const doneAt = bigEnd + shrinkDur * 0.6 + (text.length - bigText.length) / rate;
  // the bar forms once the line is small
  const barQ = spCalm(t - (bigEnd + shrinkDur * 0.7), 0.7);
  const fullW = D.measure(ctx, text, small, 500, -0.02, "display");
  // left padding, the text, a gap and the send button
  const barW = Math.min(s.safe.w, fullW + small * 2.95);
  const barH = small * 1.9;
  const cx = s.W / 2;
  const cy = s.safe.y + s.safe.h * 0.5;
  const tw = D.measure(ctx, shown || " ", size, 500, -0.02, "display");
  // text sits centred while big, then left-aligned inside the bar
  const leftInBar = cx - barW / 2 + small * 0.75;
  const tx = lerp(cx - tw / 2, leftInBar, barQ);
  if (barQ > 0.01) {
    ctx.save();
    ctx.globalAlpha *= clamp(barQ * 1.6);
    ctx.shadowColor = "rgba(10,20,40,0.14)";
    ctx.shadowBlur = 40 * u;
    ctx.shadowOffsetY = 12 * u;
    const w = lerp(tw + small, barW, barQ);
    D.rrect(ctx, cx - w / 2, cy - barH / 2, w, barH, barH * 0.32);
    ctx.fillStyle = D.solid(pal.card);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = alpha(D.solid(pal.fg), 0.06);
    ctx.lineWidth = Math.max(1, 1.5 * u);
    ctx.stroke();
    // send button
    const bx = cx + w / 2 - barH * 0.5;
    const pulse = done ? 1 + 0.08 * Math.sin(Math.PI * clamp((t - doneAt) / 0.35)) : 1;
    ctx.beginPath();
    ctx.arc(bx, cy, barH * 0.3 * pulse, 0, Math.PI * 2);
    ctx.fillStyle = alpha(D.solid(pal.accent), done ? 1 : 0.28);
    ctx.fill();
    D.icon(ctx, "arrow-up", bx - barH * 0.17, cy - barH * 0.17, barH * 0.34, D.solid(pal.onAccent), 1, 2.4);
    ctx.restore();
  }
  // the words and the caret
  const baseline = cy + size * 0.34;
  const ink = mix(D.solid(pal.fg), D.solid(pal.cardFg), clamp(barQ * 1.4));
  D.text(ctx, shown, tx, baseline, size, bigWords && k < 1 ? lerp(600, 500, k) : 500, ink, "left", -0.02, "display");
  const blink = done ? Math.floor((t - doneAt) * 2.2) % 2 === 0 : true;
  if (blink && !(done && t > doneAt + 1.2)) {
    const ch = size * 1.05;
    const g = ctx.createLinearGradient(0, baseline - size * 0.85, 0, baseline - size * 0.85 + ch);
    g.addColorStop(0, D.solid(pal.accent));
    g.addColorStop(1, D.solid(pal.fg));
    ctx.fillStyle = k < 0.5 && bigWords ? g : ink;
    ctx.fillRect(tx + tw + size * 0.05, baseline - size * 0.85, Math.max(2, size * (bigWords && k < 0.5 ? 0.075 : 0.05)), ch);
  }
  // app icons burst out of the send button and settle in an arc around it
  const icons = arr(p.icons).slice(0, 8).map(nodeOf);
  if (icons.length && barQ > 0.5) {
    const bx = cx + barW / 2 - barH * 0.5;
    const t0 = num(p.burstAt, doneAt + 0.15);
    const tile = (s.portrait ? 92 : 78) * u;
    icons.forEach((n, i) => {
      const q = sp(t - t0 - i * 0.06, 0.55);
      if (q <= 0.01) return;
      const a = -Math.PI * 0.55 + (i / Math.max(1, icons.length - 1)) * Math.PI * 1.1;
      const R = barH * 1.25 + (i % 2) * tile * 0.55;
      const x = bx + Math.cos(a) * R * q;
      const y = cy + Math.sin(a) * R * q;
      appTile(c, ctx, x, y, tile * (0.6 + 0.4 * q), n, clamp(q * 1.5), (1 - q) * 0.4 * (i % 2 ? 1 : -1));
    });
  }
  void d;
};

// ---------------------------------------------------------------- hub: the assistant at the centre of your apps

/**
 * A centre (photo, icon or the mark) with a soft glow; app bubbles burst out of it and spread round it on thin lines
 * while the constellation turns slowly; chat pills arrive; an optional named cursor drifts across.
 */
export const hub: Template = (c) => {
  const { ctx, s, p, t, d, pal } = c;
  const u = s.u;
  const items = arr(p.items).slice(0, 12).map(nodeOf);
  const bubbles = arr<any>(p.bubbles)
    .slice(0, 4)
    .map((b) => (typeof b === "string" ? { text: b } : b));
  let cx = s.W / 2;
  let cy = s.safe.y + s.safe.h * 0.52;
  let R = Math.min(s.safe.w, s.safe.h) * (s.portrait ? 0.4 : 0.38);
  if (p.title || p.kicker) {
    if (s.landscape) {
      headerBlock(c, s.safe.x, s.H / 2 - 80 * u, s.safe.w * 0.36, { kicker: str(p.kicker) || undefined, title: str(p.title) || undefined, sub: str(p.sub) || undefined, size: 70 * u, align: "left", highlight: arr<string>(p.highlight), maxLines: 3 });
      cx = s.safe.x + s.safe.w * 0.7;
      R = Math.min(s.safe.w * 0.26, s.safe.h * 0.42);
    } else {
      const hb = headerBlock(c, s.W / 2, s.safe.y, s.safe.w, { kicker: str(p.kicker) || undefined, title: str(p.title) || undefined, sub: str(p.sub) || undefined, size: (s.portrait ? 78 : 60) * u, align: "center", highlight: arr<string>(p.highlight), maxLines: 2 });
      const free = s.safe.y + s.safe.h - hb.bottom;
      cy = hb.bottom + free / 2;
      R = Math.min(s.safe.w * 0.42, free * 0.4);
    }
  }
  // slow camera drift
  const drift = { x: Math.sin(t * 0.35) * 10 * u, y: Math.cos(t * 0.3) * 8 * u };
  cx += drift.x;
  cy += drift.y;
  const turn = t * num(p.spin, 1) * 0.1;
  const rc = R * (items.length ? 0.36 : 0.5);
  // the glow and the centre
  const cq = sp(t - 0.05, 0.7);
  const glow = ctx.createRadialGradient(cx, cy, rc * 0.6, cx, cy, rc * 2.6);
  glow.addColorStop(0, alpha(D.solid(pal.accent), 0.28 * cq));
  glow.addColorStop(1, alpha(D.solid(pal.accent), 0));
  ctx.fillStyle = glow;
  ctx.fillRect(cx - rc * 3, cy - rc * 3, rc * 6, rc * 6);
  // lines to each node, drawn under everything
  const nodePos = items.map((_, i) => {
    const q = sp(t - 0.25 - i * 0.05, 0.75);
    const ring = items.length > 7 && i % 2 ? 0.72 : 1;
    const a = -Math.PI / 2 + (i / items.length) * Math.PI * 2 + turn + (1 - q) * 0.9;
    const rr = R * ring * (0.25 + 0.75 * q);
    return { x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr * (s.landscape ? 0.86 : 1), q };
  });
  if (p.lines !== false) {
    ctx.save();
    ctx.strokeStyle = alpha(D.solid(pal.fg), 0.16);
    ctx.lineWidth = Math.max(1, 1.6 * u);
    nodePos.forEach((n) => {
      if (n.q <= 0.05) return;
      ctx.globalAlpha = clamp(n.q);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      const mx = (cx + n.x) / 2 + (n.y - cy) * 0.12;
      const my = (cy + n.y) / 2 - (n.x - cx) * 0.12;
      ctx.quadraticCurveTo(mx, my, n.x, n.y);
      ctx.stroke();
    });
    ctx.restore();
  }
  // the centre: a photo, an icon or the mark, in a white ring
  ctx.save();
  ctx.globalAlpha *= clamp(cq * 1.5);
  const cs = 0.7 + 0.3 * cq;
  ctx.translate(cx, cy);
  ctx.scale(cs, cs);
  ctx.shadowColor = alpha(D.solid(pal.accent), 0.38);
  ctx.shadowBlur = rc * 0.7;
  ctx.fillStyle = D.solid(pal.card);
  ctx.beginPath();
  ctx.arc(0, 0, rc, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = "transparent";
  const cimg = p.center?.image ? c.image(str(p.center.image)) : null;
  if (cimg) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, rc * 0.92, 0, Math.PI * 2);
    ctx.clip();
    const sc = Math.max((rc * 1.84) / cimg.width, (rc * 1.84) / cimg.height);
    ctx.drawImage(cimg, (-cimg.width * sc) / 2, (-cimg.height * sc) / 2, cimg.width * sc, cimg.height * sc);
    ctx.restore();
  } else if (p.center?.icon && D.hasIcon(str(p.center.icon))) {
    D.icon(ctx, str(p.center.icon), -rc * 0.45, -rc * 0.45, rc * 0.9, D.solid(pal.accent), 1, 2);
  } else {
    const mh = rc * 0.95;
    D.mark(ctx, -D.markWidth(mh) / 2, -mh / 2, mh, D.brandColors() ? D.BRAND.primary : D.solid(pal.accent));
  }
  // an optional progress ring round the centre
  if (Number.isFinite(+p.progress)) {
    const pq = clamp(+p.progress / 100) * ease.inOutCubic(clamp((t - 0.6) / 1.6));
    ctx.strokeStyle = D.solid(pal.accent);
    ctx.lineWidth = rc * 0.07;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, 0, rc * 1.06, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pq);
    ctx.stroke();
  }
  ctx.restore();
  // the app bubbles
  const nr = (s.portrait ? 50 : 44) * u * (items.length > 8 ? 0.85 : 1);
  items.forEach((n, i) => bubbleNode(c, ctx, nodePos[i].x, nodePos[i].y, nr * (0.6 + 0.4 * nodePos[i].q), { ...n, label: p.labels ? n.label : "" }, clamp(nodePos[i].q * 1.4)));
  // chat pills, placed round the centre where the nodes leave room
  const ph = (s.portrait ? 54 : 46) * u;
  const spots = [
    [-0.95, -0.55],
    [0.9, -0.75],
    [0.85, 0.7],
    [-0.8, 0.8],
  ];
  bubbles.forEach((b, i) => {
    const at = num(b.at, 0.7 + i * 0.55);
    const q = sp(t - at, 0.5);
    if (q <= 0.01) return;
    const [fx, fy] = spots[i % spots.length];
    const x = cx + fx * R * (s.portrait ? 0.5 : 0.8);
    const y = cy + fy * R * 0.75 + (1 - q) * 20 * u;
    chatPill(c, ctx, x, y, ph, str(b.text), b.style === "light" ? "light" : "accent", t - at, clamp(q * 1.5));
  });
  // a named cursor drifting in from the bottom right
  if (p.cursor) {
    const label = typeof p.cursor === "string" ? p.cursor : str(p.cursor?.label);
    const q = spCalm(t - 0.9, 1.4);
    const x = lerp(s.W + 40 * u, cx + R * 0.55, q) + Math.sin(t * 1.3) * 12 * u;
    const y = lerp(s.H + 40 * u, cy + R * 0.62, q) + Math.cos(t * 1.1) * 8 * u;
    labelCursor(ctx, x, y, 34 * u, label, D.solid(pal.accent), "#FFFFFF", clamp(q * 1.5));
  }
  void d;
};

// ---------------------------------------------------------------- depth: words passing behind a person

const mattes = new Map<string, OffscreenCanvas | null>();

/**
 * A person shot on a plain backdrop: the backdrop is everything joined to the photo's edges whose colour is close to
 * the edge colour. Returns a mask the size of a downscaled photo, white where the person is. Cached per picture.
 */
/** Relative brightness of a #rrggbb or rgb() colour, 0..1. */
function lum(col: string): number {
  const m = col.startsWith("#") ? [1, 3, 5].map((i) => parseInt(col.slice(i, i + 2), 16)) : (col.match(/\d+(\.\d+)?/g) ?? ["0", "0", "0"]).slice(0, 3).map(Number);
  return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255;
}

const topCache = new Map<string, string>();
/** The average colour of a photo's top strip (its backdrop), for filling space the photo no longer covers. */
function topColor(img: CanvasImageSource & { width: number; height: number }, key: string): string {
  const hit = topCache.get(key);
  if (hit) return hit;
  const cv = new OffscreenCanvas(1, 1);
  const g = cv.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, img.width, Math.max(1, Math.round(img.height * 0.04)), 0, 0, 1, 1);
  const [r, gg, b] = g.getImageData(0, 0, 1, 1).data;
  const col = `rgb(${r},${gg},${b})`;
  topCache.set(key, col);
  return col;
}

export function personMatte(img: CanvasImageSource & { width: number; height: number }, key: string, tol = 34): OffscreenCanvas | null {
  const ck = `${key}|${tol}`;
  if (mattes.has(ck)) return mattes.get(ck)!;
  const S = 640;
  const sc = S / Math.max(img.width, img.height);
  const W = Math.max(8, Math.round(img.width * sc));
  const H = Math.max(8, Math.round(img.height * sc));
  const cv = new OffscreenCanvas(W, H);
  const g = cv.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, W, H);
  const px = g.getImageData(0, 0, W, H).data;
  const N = W * H;
  // the backdrop colour: the median of the top corners and edges
  const samples: number[][] = [];
  for (let x = 0; x < W; x += Math.max(1, Math.floor(W / 40))) samples.push([px[x * 4], px[x * 4 + 1], px[x * 4 + 2]]);
  for (let y = 0; y < H * 0.6; y += Math.max(1, Math.floor(H / 30))) {
    samples.push([px[y * W * 4], px[y * W * 4 + 1], px[y * W * 4 + 2]]);
    const e = (y * W + W - 1) * 4;
    samples.push([px[e], px[e + 1], px[e + 2]]);
  }
  const med = [0, 1, 2].map((k) => samples.map((s0) => s0[k]).sort((a, b) => a - b)[Math.floor(samples.length / 2)]);
  const near = (i: number) => Math.abs(px[i * 4] - med[0]) + Math.abs(px[i * 4 + 1] - med[1]) + Math.abs(px[i * 4 + 2] - med[2]) < tol * 2.2;
  const back = new Uint8Array(N);
  const queue = new Int32Array(N);
  let qh = 0, qt = 0;
  const seed = (i: number) => {
    if (!back[i] && near(i)) {
      back[i] = 1;
      queue[qt++] = i;
    }
  };
  for (let x = 0; x < W; x++) seed(x);
  for (let y = 0; y < H; y++) {
    seed(y * W);
    seed(y * W + W - 1);
  }
  while (qh < qt) {
    const a = queue[qh++];
    const x = a % W, y = (a / W) | 0;
    if (x > 0) seed(a - 1);
    if (x < W - 1) seed(a + 1);
    if (y > 0) seed(a - W);
    if (y < H - 1) seed(a + W);
  }
  // cut thin leaks: erode the backdrop, keep only what still connects to the frame's edge, then grow it back inside
  // the original backdrop (a morphological opening). Shaded seams in clothing stop counting as backdrop.
  const R = 3;
  let er = back.slice();
  for (let pass = 0; pass < R; pass++) {
    const next = er.slice();
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (er[i] && (!er[i - 1] || !er[i + 1] || !er[i - W] || !er[i + W])) next[i] = 0;
      }
    er = next;
  }
  const kept = new Uint8Array(N);
  qh = qt = 0;
  const seed2 = (i: number) => {
    if (er[i] && !kept[i]) {
      kept[i] = 1;
      queue[qt++] = i;
    }
  };
  for (let x = 0; x < W; x++) {
    seed2(x);
    seed2((H - 1) * W + x);
  }
  for (let y = 0; y < H; y++) {
    seed2(y * W);
    seed2(y * W + W - 1);
  }
  while (qh < qt) {
    const a = queue[qh++];
    const x = a % W, y = (a / W) | 0;
    if (x > 0) seed2(a - 1);
    if (x < W - 1) seed2(a + 1);
    if (y > 0) seed2(a - W);
    if (y < H - 1) seed2(a + W);
  }
  for (let pass = 0; pass < R; pass++) {
    const next = kept.slice();
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (!kept[i] && back[i] && (kept[i - 1] || kept[i + 1] || kept[i - W] || kept[i + W])) next[i] = 1;
      }
    kept.set(next);
  }
  // the frame's own edge rows stay as the flood found them
  for (let x = 0; x < W; x++) {
    kept[x] = back[x];
    kept[(H - 1) * W + x] = back[(H - 1) * W + x];
  }
  back.set(kept);
  let fg = 0;
  for (let i = 0; i < N; i++) if (!back[i]) fg++;
  if (fg < N * 0.04 || fg > N * 0.92) {
    mattes.set(ck, null);
    return null;
  }
  // grow the person by two pixels: on a plain backdrop the halo is invisible, and it keeps the soft, scaled-up edge
  // from letting letters behind peek through where clothing shades towards the backdrop colour
  let fgMask = new Uint8Array(N);
  for (let i = 0; i < N; i++) fgMask[i] = back[i] ? 0 : 1;
  for (let pass = 0; pass < 2; pass++) {
    const next = fgMask.slice();
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (!fgMask[i] && (fgMask[i - 1] || fgMask[i + 1] || fgMask[i - W] || fgMask[i + W])) next[i] = 1;
      }
    fgMask = next;
  }
  const mask = new OffscreenCanvas(W, H);
  const mg = mask.getContext("2d")!;
  const md = mg.createImageData(W, H);
  for (let i = 0; i < N; i++) if (fgMask[i]) md.data[i * 4 + 3] = 255;
  mg.putImageData(md, 0, 0);
  // soften the edge a little
  const soft = new OffscreenCanvas(W, H);
  const sg = soft.getContext("2d")!;
  sg.filter = "blur(0.8px)";
  sg.drawImage(mask, 0, 0);
  mattes.set(ck, soft);
  return soft;
}

/**
 * Big words slide in behind a person (they stay in front of the words), then the line shrinks to a headline at the top
 * that finishes with an icon and the rest of the sentence.
 */
export const depth: Template = (c) => {
  const { ctx, s, p, t, d, pal } = c;
  const u = s.u;
  const id = str(p.photo ?? p.media);
  const img = c.image(id);
  if (!img) return c.warn(`Scene "${c.scene.id}": photo "${id}" isn't uploaded yet.`);
  const cut = p.cutout ? c.image(str(p.cutout)) : null;
  const tolIn = num(p.tolerance, 0.13);
  const matte = cut ? null : personMatte(img, id, Math.round(tolIn <= 1 ? tolIn * 255 : tolIn));
  if (!cut && !matte) c.warn(`Scene "${c.scene.id}": couldn't separate the person from the background; use a photo on a plain backdrop, or give props.cutout (the person with a transparent background).`);
  // the photo covers the frame with a slow push in
  const zoom = 1.04 + 0.04 * ease.inOutCubic(clamp(t / Math.max(1, d)));
  const sc = Math.max(s.W / img.width, s.H / img.height) * zoom;
  const fx = num(p.focus?.x, 0.5);
  const fy = num(p.focus?.y, 0.5);
  const pw = img.width * sc;
  const ph = img.height * sc;
  const big = str(p.text, "Your books");
  const headline = str(p.headline);
  const settleAt = num(p.settleAt, headline ? Math.min(d * 0.55, 1.6) : d + 1);
  const sk = ease.inOutCubic(clamp((t - settleAt) / 0.5));
  const drop = headline ? ease.inOutCubic(clamp((t - settleAt) / 0.7)) * s.H * (s.portrait ? 0.07 : 0.13) : 0;
  const px = clamp(s.W / 2 - fx * pw, s.W - pw, 0);
  const py = clamp(s.H / 2 - fy * ph, s.H - ph, 0) + drop;
  if (drop > 0) {
    ctx.fillStyle = topColor(img, id);
    ctx.fillRect(0, 0, s.W, py + 2);
  }
  ctx.drawImage(img, px, py, pw, ph);
  // the big words, behind the person
  const bigSize = Math.min(s.H * (s.portrait ? 0.12 : 0.22), (s.W * 0.96) / Math.max(3, big.length * 0.56));
  const letters = [...big];
  const bw = D.measure(ctx, big, bigSize, 600, -0.03, "display");
  const by = s.H * (s.portrait ? 0.42 : 0.5) + bigSize * 0.35;
  if (sk < 1) {
    ctx.save();
    ctx.globalAlpha *= 1 - sk;
    let x = s.W / 2 - bw / 2;
    const grad = ctx.createLinearGradient(0, by - bigSize, 0, by);
    grad.addColorStop(0, mix(D.solid(pal.fg), "#FFFFFF", 0.35));
    grad.addColorStop(1, D.solid(pal.fg));
    letters.forEach((ch, i) => {
      const q = sp(t - 0.1 - i * 0.045, 0.55);
      const w = D.measure(ctx, ch, bigSize, 600, -0.03, "display");
      if (q > 0.01) {
        ctx.save();
        ctx.globalAlpha *= clamp(q * 1.5);
        D.setFont(ctx, 600, bigSize, -0.03, "display");
        ctx.fillStyle = grad;
        ctx.textAlign = "left";
        ctx.fillText(ch, x - (1 - q) * bigSize * 0.8, by);
        ctx.restore();
      }
      x += w;
    });
    ctx.restore();
  }
  // the person, back in front of the words
  if (cut) {
    // the cut-out is the photo with its background removed: it goes in the photo's own box, so the two line up
    ctx.drawImage(cut, px, py, pw, ph);
  } else if (matte && sk < 1) {
    const layer = D.scratch(s.W, s.H, 33);
    const lg = layer.getContext("2d")!;
    lg.setTransform(1, 0, 0, 1, 0, 0);
    lg.globalCompositeOperation = "source-over";
    lg.globalAlpha = 1;
    lg.clearRect(0, 0, s.W, s.H);
    lg.drawImage(img, px, py, pw, ph);
    lg.globalCompositeOperation = "destination-in";
    lg.imageSmoothingEnabled = true;
    lg.drawImage(matte, px, py, pw, ph);
    lg.globalCompositeOperation = "source-over";
    ctx.drawImage(layer, 0, 0);
  }
  // the headline the big words settle into, at the top, finished with an icon and the rest of the line
  if (headline && sk > 0) {
    const hs = (s.portrait ? 54 : 50) * u;
    const parts = headline.split("{icon}");
    const icon = str(p.icon, "sparkles");
    const w0 = D.measure(ctx, parts[0], hs, 500, -0.02, "display");
    const iconW = parts.length > 1 ? hs * 1.2 : 0;
    const w1 = parts[1] ? D.measure(ctx, parts[1], hs, 500, -0.02, "display") : 0;
    const total = w0 + iconW + w1;
    const x0 = s.W / 2 - total / 2;
    const y = Math.max(s.safe.y * 0.6, drop * 0.55) + hs * 0.9;
    ctx.save();
    ctx.globalAlpha *= sk;
    const band = topColor(img, id);
    const onLight = lum(band) > 0.5;
    const headInk = onLight ? D.solid(D.palette("light").fg) : D.solid(D.palette("dark").fg);
    D.text(ctx, parts[0], x0, y, hs, 500, alpha(headInk, 0.72), "left", -0.02, "display");
    const iq = sp(t - settleAt - 0.35, 0.45);
    if (parts.length > 1 && iq > 0.01) {
      const ix = x0 + w0 + hs * 0.6;
      ctx.save();
      ctx.translate(ix, y - hs * 0.34);
      ctx.scale(iq, iq);
      D.rrect(ctx, -hs * 0.42, -hs * 0.42, hs * 0.84, hs * 0.84, hs * 0.22);
      ctx.fillStyle = D.solid(pal.accent);
      ctx.fill();
      D.icon(ctx, D.hasIcon(icon) ? icon : "sparkles", -hs * 0.28, -hs * 0.28, hs * 0.56, "#FFFFFF", 1, 2);
      ctx.restore();
    }
    if (parts[1]) {
      const words = parts[1].trim().split(/\s+/);
      let x = x0 + w0 + iconW;
      words.forEach((w, i) => {
        const q = sp(t - settleAt - 0.5 - i * 0.1, 0.5);
        const ww = D.measure(ctx, ` ${w}`, hs, 500, -0.02, "display");
        if (q > 0.01) {
          ctx.save();
          ctx.globalAlpha *= clamp(q * 1.5);
          const bl = (1 - q) * hs * 0.16;
          if (bl > 0.5) ctx.filter = `blur(${bl.toFixed(1)}px)`;
          D.text(ctx, ` ${w}`, x, y, hs, 500, headInk, "left", -0.02, "display");
          ctx.restore();
        }
        x += ww;
      });
    }
    ctx.restore();
  }
};

// ---------------------------------------------------------------- select: an element picked on a design canvas

/**
 * A labelled element in a tinted box with selection handles; a connector grows out of its side and a hand cursor drags
 * its end to a second element ("Read your bank lines" → "Work out VAT").
 */
export const select: Template = (c) => {
  const { ctx, s, p, t, pal } = c;
  const u = s.u;
  const label = str(p.label, "Read your bank lines");
  const to = str(p.to);
  const fs = (s.portrait ? 64 : 60) * u;
  const tw = D.measure(ctx, label, fs, 500, -0.02, "display");
  const bw = tw + fs * 1.3;
  const bh = fs * 1.75;
  const twoX = to ? (s.landscape ? 0.26 : 0.0) : 0;
  // a faint dot grid like a design canvas
  ctx.save();
  ctx.fillStyle = alpha(D.solid(pal.fg), 0.08);
  const step = 36 * u;
  for (let y = step / 2; y < s.H; y += step) for (let x = step / 2; x < s.W; x += step) ctx.fillRect(x, y, 2 * u, 2 * u);
  ctx.restore();
  let areaY = s.safe.y;
  if (p.title || p.kicker) {
    const hb = headerBlock(c, s.W / 2, s.safe.y, s.safe.w, { kicker: str(p.kicker) || undefined, title: str(p.title) || undefined, sub: str(p.sub) || undefined, size: (s.portrait ? 72 : 64) * u, align: "center", highlight: arr<string>(p.highlight), maxLines: 2 });
    areaY = hb.bottom + 30 * u;
  }
  const areaH = s.safe.y + s.safe.h - areaY;
  const bx = s.W / 2 - bw / 2 - (s.landscape ? s.safe.w * twoX : 0);
  const by = to && !s.landscape ? areaY + areaH * 0.3 - bh / 2 : areaY + areaH / 2 - bh / 2;
  const q = sp(t - 0.05, 0.6);
  const box = { x: bx, y: by, w: bw, h: bh };
  ctx.save();
  ctx.globalAlpha *= clamp(q * 1.5);
  ctx.shadowColor = alpha(D.solid(pal.accent), 0.22);
  ctx.shadowBlur = 50 * u;
  ctx.shadowOffsetY = 26 * u;
  ctx.fillStyle = mix(D.solid(pal.accent), D.solid(pal.card), 0.88);
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.shadowColor = "transparent";
  // the label lands in the accent, then settles to ink
  const settle = clamp((t - 0.7) / 0.4);
  D.text(ctx, label, box.x + box.w / 2, box.y + box.h / 2 + fs * 0.34, fs, 500, mix(D.solid(pal.accent), D.solid(pal.cardFg), settle), "center", -0.02, "display");
  ctx.restore();
  handles(ctx, box, 11 * u, D.solid(pal.accent), clamp((t - 0.25) / 0.25));
  // the connector grows out of the right edge (or the bottom in 9:16) and a hand drags it
  const vertical = !!to && !s.landscape;
  const sx = vertical ? box.x + box.w / 2 : box.x + box.w;
  const sy = vertical ? box.y + box.h : box.y + box.h / 2;
  const len = to ? (vertical ? s.safe.h * 0.26 : s.safe.w * 0.2) : (s.landscape ? 170 : 130) * u;
  const cq = ease.inOutCubic(clamp((t - 0.9) / 0.9));
  const ex = vertical ? sx : sx + len * cq;
  const ey = vertical ? sy + len * cq : sy;
  if (cq > 0) {
    ctx.save();
    ctx.strokeStyle = D.solid(pal.fg);
    ctx.lineWidth = Math.max(1.5, 2.2 * u);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.fillStyle = D.solid(pal.accent);
    ctx.beginPath();
    ctx.arc(sx, sy, 6 * u, 0, Math.PI * 2);
    ctx.fill();
    // arrow head
    const ah = 14 * u;
    ctx.fillStyle = D.solid(pal.fg);
    ctx.beginPath();
    if (vertical) {
      ctx.moveTo(ex, ey + ah * 0.6);
      ctx.lineTo(ex - ah * 0.55, ey - ah * 0.4);
      ctx.lineTo(ex + ah * 0.55, ey - ah * 0.4);
    } else {
      ctx.moveTo(ex + ah * 0.6, ey);
      ctx.lineTo(ex - ah * 0.4, ey - ah * 0.55);
      ctx.lineTo(ex - ah * 0.4, ey + ah * 0.55);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    D.cursor(ctx, ex + (vertical ? 18 : 26) * u, ey + (vertical ? 20 : 6) * u, 46 * u, clamp((t - 0.8) / 0.2), "hand");
  }
  // the second element appears where the connector lands
  if (to) {
    const q2 = sp(t - 1.85, 0.55);
    if (q2 > 0.01) {
      const tw2 = D.measure(ctx, to, fs * 0.8, 500, -0.02, "display");
      const w2 = tw2 + fs * 1.1;
      const h2 = fs * 1.5;
      const x2 = vertical ? sx - w2 / 2 : ex + 30 * u;
      const y2 = vertical ? ey + 26 * u : ey - h2 / 2;
      ctx.save();
      ctx.globalAlpha *= clamp(q2 * 1.5);
      ctx.translate(0, (1 - q2) * 16 * u);
      ctx.shadowColor = "rgba(10,20,40,0.14)";
      ctx.shadowBlur = 30 * u;
      ctx.shadowOffsetY = 12 * u;
      D.rrect(ctx, x2, y2, w2, h2, h2 * 0.24);
      ctx.fillStyle = D.solid(pal.card);
      ctx.fill();
      ctx.shadowColor = "transparent";
      D.text(ctx, to, x2 + w2 / 2, y2 + h2 / 2 + fs * 0.27, fs * 0.8, 500, D.solid(pal.cardFg), "center", -0.02, "display");
      ctx.restore();
    }
  }
};

// ---------------------------------------------------------------- agents: named cursors working across real screens

/**
 * Two to four real product screens float at different depths with a slight lean; named cursors (an AI agent each) glide
 * between spots on them and click, while a progress bar runs along the bottom card.
 */
export const agents: Template = (c) => {
  const { ctx, s, p, t, d, pal } = c;
  const u = s.u;
  const screens = arr<string>(p.screens).slice(0, 4).map(String);
  if (!screens.length) return c.warn(`Scene "${c.scene.id}" (agents) needs props.screens (library screen ids).`);
  const names = arr<any>(p.agents).length ? arr<any>(p.agents).slice(0, 4).map((a) => (typeof a === "string" ? a : str(a?.label))) : ["Agent 1", "Agent 2", "Agent 3"];
  let area: Box = { ...s.safe };
  if (p.title || p.kicker) {
    const hb = headerBlock(c, s.W / 2, s.safe.y, s.safe.w, { kicker: str(p.kicker) || undefined, title: str(p.title) || undefined, sub: str(p.sub) || undefined, size: (s.portrait ? 72 : 64) * u, align: "center", highlight: arr<string>(p.highlight), maxLines: 2 });
    area = { x: s.safe.x, y: hb.bottom + 50 * u, w: s.safe.w, h: s.safe.y + s.safe.h - hb.bottom - 50 * u };
  }
  // card layout inside the area: one big card in front, the others behind and to the sides
  const layouts: Box[] = s.portrait
    ? [
        { x: 0.08, y: 0.4, w: 0.84, h: 0.34 },
        { x: 0.02, y: 0.18, w: 0.6, h: 0.24 },
        { x: 0.42, y: 0.12, w: 0.56, h: 0.24 },
        { x: 0.3, y: 0.72, w: 0.64, h: 0.2 },
      ]
    : [
        { x: 0.22, y: 0.34, w: 0.56, h: 0.58 },
        { x: 0.03, y: 0.2, w: 0.34, h: 0.42 },
        { x: 0.64, y: 0.1, w: 0.33, h: 0.42 },
        { x: 0.66, y: 0.58, w: 0.3, h: 0.36 },
      ];
  const order = screens.map((id, i) => ({ id, i, box: layouts[i] })).sort((a, b) => (a.i === 0 ? 1 : b.i === 0 ? -1 : a.i - b.i));
  const lean = 1 - spCalm(t, 1.6);
  const rects: Box[] = [];
  order.forEach(({ id, i, box }) => {
    const q = sp(t - 0.05 - (i === 0 ? 0.2 : i * 0.08), 0.7);
    const depthK = i === 0 ? 1 : 0.86;
    const par = (i === 0 ? 1 : 0.6) * Math.sin(t * 0.4 + i) * 10 * u;
    const r: Box = { x: area.x + box.x * area.w + par, y: area.y + box.y * area.h + (1 - q) * 50 * u, w: box.w * area.w, h: box.h * area.h };
    rects[i] = r;
    ctx.save();
    ctx.globalAlpha *= clamp(q * 1.5) * (i === 0 ? 1 : 0.92);
    ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
    ctx.scale(depthK, depthK);
    ctx.transform(1, (i % 2 ? -1 : 1) * 0.02 * lean, 0, 1, 0, 0);
    ctx.translate(-(r.x + r.w / 2), -(r.y + r.h / 2));
    D.card(ctx, r.x, r.y, r.w, r.h, 18 * u, "#FFFFFF", u, { elevation: i === 0 ? 1.4 : 0.8 });
    drawMedia(c, ctx, id, { focus: { x: 0.5, y: 0 } }, { x: r.x, y: r.y, w: r.w, h: r.h }, { r: D.radius(18 * u), motion: "none", k: 0 });
    ctx.restore();
  });
  // a progress bar across the front card
  const front = rects[0];
  if (front) {
    const bq = ease.inOutCubic(clamp((t - 0.6) / Math.max(1, d - 1)));
    const bh = 14 * u;
    const by = front.y - bh * 2.4;
    ctx.save();
    D.rrect(ctx, front.x, by, front.w, bh, bh / 2);
    ctx.fillStyle = alpha(D.solid(pal.accent), 0.16);
    ctx.fill();
    D.rrect(ctx, front.x, by, front.w * bq, bh, bh / 2);
    ctx.fillStyle = D.solid(pal.accent);
    ctx.fill();
    ctx.restore();
  }
  // the agents: each glides between spots on its card and clicks
  const r = rng(77);
  names.forEach((name, k) => {
    const rect = rects[k % rects.length] ?? front;
    if (!rect) return;
    const spots = [0, 1, 2, 3].map(() => ({ x: rect.x + rect.w * (0.15 + r() * 0.7), y: rect.y + rect.h * (0.2 + r() * 0.6) }));
    const per = 1.1 + k * 0.17;
    const ph = Math.max(0, t - 0.5 - k * 0.2) / per;
    const j = Math.floor(ph) % spots.length;
    const f = ease.inOutCubic(clamp((ph % 1) / 0.6));
    const a = spots[j];
    const b = spots[(j + 1) % spots.length];
    const x = lerp(a.x, b.x, f);
    const y = lerp(a.y, b.y, f);
    const vis = clamp((t - 0.5 - k * 0.2) / 0.3);
    const fill = k === 1 ? D.solid(pal.fg) : D.solid(pal.accent);
    labelCursor(ctx, x, y, 30 * u, name, fill, k === 1 ? (lum(fill) > 0.5 ? D.solid(D.palette("light").fg) : "#FFFFFF") : D.solid(pal.onAccent), vis);
    // a click ripple when it arrives
    const since = (ph % 1) - 0.6;
    if (since > 0 && since < 0.3 && vis > 0.5) {
      ctx.save();
      ctx.strokeStyle = alpha(fill, 0.5 * (1 - since / 0.3));
      ctx.lineWidth = 2 * u;
      ctx.beginPath();
      ctx.arc(b.x, b.y, (10 + (since / 0.3) * 26) * u, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  });
};

/** Quad type re-export for templates that place things on photos. */
export type { Quad };
