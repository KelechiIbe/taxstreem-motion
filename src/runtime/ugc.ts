// UGC: a presenter from the cast talking to camera, from a lip-synced take the avatar model made from the
// video's own voiceover (motion-avatar). Until the take exists the portrait stands in. Every frame is a pure
// function of t: the take is a clip played from the scene's start, muted (the voiceover carries the sound).

import * as D from "./draw";
import type { Ctx } from "./draw";
import { clamp, ease } from "./lib";
import { alpha } from "./looks";
import { drawMedia, spCalm, str, type SceneCtx, type Template } from "./scenes";

export const TALK_LAYOUTS = ["full", "split", "pip"] as const;

/** The small "AI-generated" tag every talking scene carries (TikTok and Meta ask for one on realistic AI people). */
function disclosure(c: SceneCtx, ctx: Ctx) {
  const { s } = c;
  const u = s.u;
  const h = 44 * u;
  const label = "AI-generated";
  ctx.save();
  D.setFont(ctx, 600, h * 0.42, 0.02, "body");
  const w = ctx.measureText(label).width + h * 0.9;
  const x = s.W - s.safe.x * 0.55 - w;
  const y = s.portrait ? s.H * 0.055 : s.safe.y * 0.6;
  D.rrect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = "rgba(10,10,10,0.42)";
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  ctx.restore();
}

/** The hook line in the bold, boxed style of creator videos, near the top. */
function hookText(c: SceneCtx, ctx: Ctx, text: string, top: number) {
  const { s, t } = c;
  const u = s.u;
  const k = spCalm(t - 0.1, 0.45);
  if (k <= 0.01) return;
  const size = (s.portrait ? 64 : 54) * u;
  const maxW = s.safe.w * (s.landscape ? 0.6 : 0.9);
  const l = D.layoutText(ctx, text, s.W / 2, top, { maxWidth: maxW, size, weight: 700, maxLines: 3, lineHeight: 1.18, align: "center", role: "head" });
  const padX = size * 0.45;
  const padY = size * 0.28;
  ctx.save();
  ctx.globalAlpha *= clamp(k * 1.4);
  ctx.translate(0, (1 - k) * -24 * u);
  // one box per line, like a caption sticker
  for (const line of l.lines) {
    const bx = s.W / 2 - line.width / 2 - padX;
    D.rrect(ctx, bx, line.y - size * 0.95 - padY * 0.4, line.width + padX * 2, size * 1.18 + padY * 0.6, size * 0.28);
    ctx.fillStyle = "rgba(255,255,255,0.96)";
    ctx.fill();
  }
  D.drawLayout(ctx, l, "#0A0A0A", D.solid(c.pal.accent));
  ctx.restore();
}

export const talk: Template = (c) => {
  const { ctx, s, p, t, d } = c;
  const u = s.u;
  const take = str(p.take);
  const still = str(p.still);
  const face = take && c.mediaInfo(take) ? take : still;
  if (!face) return c.warn(`Scene "${c.scene.id}" (talk) has no presenter yet: set props.presenter to someone in the cast.`);
  if (!take) c.warn(`Scene "${c.scene.id}": the presenter's take isn't made yet, so the portrait stands in.`);
  const layout: string = (TALK_LAYOUTS as readonly string[]).includes(p.layout) ? p.layout : "full";
  const screen = str(p.screen);
  const live = !!take && face === take;
  // a still has no speech in it: a slow push keeps it alive; a take moves by itself, so only a touch of punch-in
  const faceDraw = (box: { x: number; y: number; w: number; h: number }, r = 0) =>
    drawMedia(c, ctx, face, {}, box, { r, at: live ? t : undefined, motion: live ? "none" : "in", k: ease.smooth(clamp(t / Math.max(1, d))), zoom: live ? 1 + 0.025 * ease.smooth(clamp(t / Math.max(1, d))) : undefined, focus: { x: 0.5, y: 0.32 } });

  if (layout === "full" || !screen) {
    faceDraw({ x: 0, y: 0, w: s.W, h: s.H });
  } else if (layout === "split") {
    // the product above (or beside in 16:9), the presenter below
    const gap = 0;
    if (!s.portrait) {
      const fw = s.W * (s.landscape ? 0.42 : 0.46);
      faceDraw({ x: 0, y: 0, w: fw, h: s.H });
      ctx.fillStyle = D.solid(c.pal.subtle);
      ctx.fillRect(fw, 0, s.W - fw, s.H);
      const k = spCalm(t - 0.15, 0.6);
      const box = { x: fw + s.safe.x * 0.6, y: s.safe.y, w: s.W - fw - s.safe.x * 1.2, h: s.safe.h };
      ctx.save();
      ctx.globalAlpha *= clamp(k * 1.5);
      ctx.translate(0, (1 - k) * 40 * u);
      D.card(ctx, box.x, box.y, box.w, box.h, D.radius(28 * u), c.pal.card, u, { elevation: 1 });
      drawMedia(c, ctx, screen, p, box, { r: D.radius(28 * u), fit: p.fit ?? "contain", motion: "in", k: ease.smooth(clamp(t / Math.max(1, d))), focus: p.focus });
      ctx.restore();
    } else {
      const sh = s.H * 0.5;
      ctx.fillStyle = D.solid(c.pal.subtle);
      ctx.fillRect(0, 0, s.W, sh);
      const k = spCalm(t - 0.15, 0.6);
      const box = { x: s.safe.x, y: Math.max(s.safe.y * 0.9, s.H * 0.07), w: s.safe.w, h: sh - Math.max(s.safe.y * 0.9, s.H * 0.07) - 24 * u };
      ctx.save();
      ctx.globalAlpha *= clamp(k * 1.5);
      ctx.translate(0, (1 - k) * 40 * u);
      D.card(ctx, box.x, box.y, box.w, box.h, D.radius(28 * u), c.pal.card, u, { elevation: 1 });
      drawMedia(c, ctx, screen, p, box, { r: D.radius(28 * u), fit: p.fit ?? "cover", motion: "in", k: ease.smooth(clamp(t / Math.max(1, d))), focus: p.focus ?? { x: 0.5, y: 0 } });
      ctx.restore();
      faceDraw({ x: 0, y: sh + gap, w: s.W, h: s.H - sh - gap });
    }
  } else {
    // pip: the product fills the frame (or sits on a card when its shape is far from the frame's), the presenter in
    // a rounded window in the corner
    ctx.fillStyle = D.solid(c.pal.subtle);
    ctx.fillRect(0, 0, s.W, s.H);
    const si = c.mediaInfo(screen);
    const fits = !si || Math.abs(Math.log(si.width / si.height / (s.W / s.H))) < 0.35;
    if (fits) drawMedia(c, ctx, screen, p, { x: 0, y: 0, w: s.W, h: s.H }, { fit: p.fit ?? "cover", motion: "in", k: ease.smooth(clamp(t / Math.max(1, d))), focus: p.focus ?? { x: 0.5, y: 0 } });
    else {
      const box = { x: s.safe.x, y: s.safe.y, w: s.landscape ? s.safe.w * 0.6 : s.safe.w, h: s.safe.h * (s.portrait ? 0.78 : 1) };
      D.card(ctx, box.x, box.y, box.w, box.h, D.radius(28 * u), c.pal.card, u, { elevation: 1 });
      drawMedia(c, ctx, screen, p, box, { r: D.radius(28 * u), fit: "contain", motion: "in", k: ease.smooth(clamp(t / Math.max(1, d))), focus: p.focus });
    }
    const k = FX_pop(t - 0.2);
    const w = (s.portrait ? 0.42 : s.landscape ? 0.24 : 0.34) * s.W;
    const h = w * 1.34;
    const x = s.W - s.safe.x - w;
    const y = s.safe.y + s.safe.h - h - (s.portrait ? 120 * u : 0);
    ctx.save();
    ctx.globalAlpha *= clamp(k * 1.6);
    ctx.translate(x + w / 2, y + h / 2);
    ctx.scale(0.85 + 0.15 * k, 0.85 + 0.15 * k);
    ctx.translate(-(x + w / 2), -(y + h / 2));
    D.rrect(ctx, x - 6 * u, y - 6 * u, w + 12 * u, h + 12 * u, D.radius(36 * u) + 6 * u);
    ctx.fillStyle = "#FFFFFF";
    ctx.shadowColor = "rgba(10,10,10,0.28)";
    ctx.shadowBlur = 40 * u;
    ctx.shadowOffsetY = 14 * u;
    ctx.fill();
    ctx.shadowColor = "transparent";
    faceDraw({ x, y, w, h }, D.radius(36 * u));
    ctx.restore();
  }
  // a soft shade at the top keeps the hook and the tag readable on any picture
  if (layout === "full" || !screen) {
    const g = ctx.createLinearGradient(0, 0, 0, s.H * 0.3);
    g.addColorStop(0, alpha("#0A0A0A", 0.32));
    g.addColorStop(1, alpha("#0A0A0A", 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s.W, s.H * 0.3);
  }
  if (p.hook) hookText(c, ctx, str(p.hook), (s.portrait ? s.H * 0.15 : s.safe.y + 40 * u) + 60 * u);
  if (p.disclose !== false) disclosure(c, ctx);
};

/** A gentle overshoot for the presenter window. */
function FX_pop(t: number) {
  if (t <= 0) return 0;
  const k = clamp(t / 0.55);
  const e = ease.outCubic(k);
  return e + Math.sin(k * Math.PI) * 0.06 * (1 - k);
}
