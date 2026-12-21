// Templates from the component libraries the team chose (Magic UI's animated beam and orbiting circles,
// Aceternity's infinite moving cards, LottieFiles animations), rebuilt on the canvas so every frame is a pure
// function of t. Colours and fonts come from the look; TaxStreem's mark sits at the centre of the systems.

import * as D from "./draw";
import type { Ctx, Stage } from "./draw";
import * as FX from "./fx";
import { clamp, ease } from "./lib";
import { alpha } from "./looks";
import { arr, headerBlock, sp, spCalm, str, withFade, type SceneCtx, type Template } from "./scenes";

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(+v) ? +v : d);

interface Node {
  label: string;
  icon: string;
}

const nodeOf = (v: any, i: number): Node => (typeof v === "string" ? { label: v, icon: "circle" } : { label: str(v?.label ?? v?.title), icon: D.hasIcon(str(v?.icon)) ? str(v?.icon) : ["landmark", "receipt", "file-text", "wallet", "building-2", "shopping-cart"][i % 6] });

/** A node: an icon tile on a card with its label underneath, popping in with Motion's spring. */
function drawNode(c: SceneCtx, ctx: Ctx, n: Node, x: number, y: number, size: number, at: number, glow = 0) {
  const { pal, s, t } = c;
  const u = s.u;
  const p = FX.mspring(t - at, 0.55, 0.3);
  if (p <= 0.001) return;
  ctx.save();
  ctx.globalAlpha *= clamp(p * 1.6);
  ctx.translate(x, y);
  ctx.scale(0.6 + 0.4 * p, 0.6 + 0.4 * p);
  const r = D.radius(size * 0.26);
  if (glow > 0.01) {
    const g = ctx.createRadialGradient(0, 0, size * 0.3, 0, 0, size * 1.1);
    g.addColorStop(0, alpha(D.solid(pal.accent), 0.35 * glow));
    g.addColorStop(1, alpha(D.solid(pal.accent), 0));
    ctx.fillStyle = g;
    ctx.fillRect(-size * 1.1, -size * 1.1, size * 2.2, size * 2.2);
  }
  D.card(ctx, -size / 2, -size / 2, size, size, r, pal.card, u, { elevation: 1 });
  const is = size * 0.46;
  D.icon(ctx, n.icon, -is / 2, -is / 2, is, D.solid(pal.iconFg), clamp((t - at - 0.1) / 0.5), 2);
  ctx.restore();
  if (n.label) {
    const ls = Math.max((s.portrait ? 34 : 30) * u, size * 0.22);
    withFade(ctx, sp(t - at - 0.15, 0.6), 10 * u, () => D.text(ctx, n.label, x, y + size / 2 + ls * 1.45, ls, 500, pal.fg, "center", 0, "body"));
  }
}

/** The hub: TaxStreem's mark (or an icon) on a raised card, rings breathing behind it. */
function drawHub(c: SceneCtx, ctx: Ctx, x: number, y: number, size: number, at: number, label: string, glow: number, icon?: string) {
  const { pal, s, t } = c;
  const u = s.u;
  FX.backdrop(ctx, s, c.theme, "ripple", { t: t - at, d: c.d, seed: 3, at: { x: x / s.W, y: y / s.H }, intensity: 0.55 });
  const p = FX.mspring(t - at, 0.6, 0.25);
  if (p <= 0.001) return;
  ctx.save();
  ctx.globalAlpha *= clamp(p * 1.5);
  ctx.translate(x, y);
  ctx.scale((0.55 + 0.45 * p) * (1 + 0.05 * glow), (0.55 + 0.45 * p) * (1 + 0.05 * glow));
  const g = ctx.createRadialGradient(0, 0, size * 0.3, 0, 0, size * 1.3);
  g.addColorStop(0, alpha(D.solid(pal.accent), 0.25 + 0.3 * glow));
  g.addColorStop(1, alpha(D.solid(pal.accent), 0));
  ctx.fillStyle = g;
  ctx.fillRect(-size * 1.3, -size * 1.3, size * 2.6, size * 2.6);
  D.card(ctx, -size / 2, -size / 2, size, size, D.radius(size * 0.28), pal.card, u, { elevation: 2 });
  if (icon && D.hasIcon(icon)) {
    const is = size * 0.5;
    D.icon(ctx, icon, -is / 2, -is / 2, is, D.solid(pal.accent), 1, 2.2);
  } else {
    const h = size * 0.46;
    D.mark(ctx, -D.markWidth(h) / 2, -h / 2, h, D.brandColors() ? D.BRAND.primary : D.solid(pal.accent));
  }
  ctx.restore();
  FX.borderBeam(ctx, x - size / 2, y - size / 2, size, size, D.radius(size * 0.28), t - at, { u, period: 2.8, width: 3, alpha: clamp((p - 0.6) * 2.5) });
  if (label) {
    const ls = Math.max(24 * u, size * 0.2);
    withFade(ctx, sp(t - at - 0.2, 0.6), 10 * u, () => D.text(ctx, label, x, y + size / 2 + ls * 1.5, ls, 600, pal.fg, "center", 0, "head"));
  }
}

// ---------------------------------------------------------------- network: Magic UI's animated beam

/**
 * Sources on one side, TaxStreem in the middle, destinations on the other, joined by curved beams that
 * draw in and then carry pulses of light: how the money and the paperwork move.
 */
export const network: Template = (c) => {
  const { ctx, s, p, pal, t, d } = c;
  const u = s.u;
  const inputs = arr(p.inputs).slice(0, 5).map(nodeOf);
  const outputs = arr(p.outputs).slice(0, 3).map(nodeOf);
  if (!inputs.length) return c.warn(`Scene "${c.scene.id}" (network) needs props.inputs.`);
  const vertical = s.portrait;
  // the header
  let top = s.safe.y;
  if (p.title || p.kicker) {
    const hb = headerBlock(c, s.W / 2, top, s.safe.w * (vertical ? 1 : 0.9), {
      kicker: str(p.kicker) || undefined,
      title: str(p.title) || undefined,
      sub: str(p.sub) || undefined,
      size: (vertical ? 76 : s.landscape ? 64 : 60) * u,
      align: vertical || s.square || s.landscape ? "center" : "left",
      highlight: arr<string>(p.highlight),
      maxLines: 2,
    });
    top = hb.bottom + (vertical ? 50 : 30) * u;
  }
  const area = { x: s.safe.x, y: top, w: s.safe.w, h: s.safe.y + s.safe.h - top };
  const nodeS = (vertical ? 168 : s.landscape ? 128 : 124) * u * (inputs.length > 3 && vertical ? 0.8 : 1);
  const hubS = nodeS * 1.55;
  const hub = vertical ? { x: s.W / 2, y: area.y + area.h * (outputs.length ? 0.48 : 0.62) } : { x: area.x + area.w / 2, y: area.y + area.h * 0.47 };
  const place = (list: Node[], side: "in" | "out") => {
    const n = list.length;
    return list.map((_, i) => {
      const f = n === 1 ? 0.5 : i / (n - 1);
      if (vertical) {
        const span = Math.min(area.w * 0.92, n * nodeS * 1.9);
        const x = s.W / 2 - span / 2 + span * f;
        const y = side === "in" ? area.y + area.h * 0.08 + nodeS / 2 + (n > 3 ? Math.abs(f - 0.5) * nodeS * 0.5 : 0) : area.y + area.h * 0.86;
        return { x: n === 1 ? s.W / 2 : x, y };
      }
      const span = Math.min(area.h * 0.86, n * nodeS * 1.75);
      const y = hub.y - span / 2 + span * f;
      const x = side === "in" ? area.x + area.w * 0.1 : area.x + area.w * 0.9;
      return { x, y: n === 1 ? hub.y : y };
    });
  };
  const ins = place(inputs, "in");
  const outs = place(outputs, "out");
  const nodesAt = 0.35;
  const beamAt = nodesAt + 0.45 + inputs.length * 0.08;
  const curve = (a: { x: number; y: number }, b: { x: number; y: number }, ra: number, rb: number): FX.Curve => {
    if (vertical) {
      const y0 = a.y + ra;
      const y1 = b.y - rb;
      const k = (y1 - y0) * 0.55;
      return { p0: [a.x, y0], p1: [a.x, y0 + k], p2: [b.x, y1 - k], p3: [b.x, y1] };
    }
    const x0 = a.x + ra;
    const x1 = b.x - rb;
    const k = (x1 - x0) * 0.55;
    return { p0: [x0, a.y], p1: [x0 + k, a.y], p2: [x1 - k, b.y], p3: [x1, b.y] };
  };
  const inCurves = ins.map((a) => curve(a, hub, nodeS / 2 + 6 * u, hubS / 2 + 6 * u));
  const outCurves = outs.map((b) => curve(hub, b, hubS / 2 + 6 * u, nodeS / 2 + 6 * u));
  // beams draw in, then pulses run along them: inputs first, the outputs once the hub has them
  const period = Math.max(1.6, num(p.period, 2.2));
  const track = alpha(D.solid(pal.fg), c.theme === "light" ? 0.12 : 0.16);
  let arrive = 0;
  inCurves.forEach((cv, i) => {
    const draw = ease.inOutCubic(clamp((t - beamAt - i * 0.08) / 0.7));
    if (draw <= 0) return;
    FX.strokeCurve(ctx, cv, track, 2.2 * u, draw);
    const start = beamAt + 0.6 + i * (period / Math.max(2, inputs.length + 1));
    if (t > start) {
      const head = (((t - start) / period) % 1) * 1.25;
      FX.pulse(ctx, cv, head, 0.32, i % 2 ? D.solid(pal.accent) : FX.rampColor(2), 3.6 * u, 1);
      if (head > 0.92 && head < 1.12) arrive = Math.max(arrive, 1 - Math.abs(head - 1.02) / 0.1);
    }
  });
  const outAt = beamAt + 1.1;
  outCurves.forEach((cv, i) => {
    const draw = ease.inOutCubic(clamp((t - outAt - i * 0.1) / 0.7));
    if (draw <= 0) return;
    FX.strokeCurve(ctx, cv, track, 2.2 * u, draw);
    const start = outAt + 0.7 + i * 0.35;
    if (t > start) {
      const head = (((t - start) / period) % 1) * 1.25;
      FX.pulse(ctx, cv, head, 0.32, D.solid(pal.accent), 3.6 * u, 1);
    }
  });
  inputs.forEach((n, i) => drawNode(c, ctx, n, ins[i].x, ins[i].y, nodeS, nodesAt + i * 0.08));
  outputs.forEach((n, i) => {
    const glowT = t - (outAt + 0.7 + i * 0.35);
    const g = glowT > 0 ? Math.max(0, 1 - Math.abs((((glowT / period) % 1) * 1.25) - 1.02) / 0.12) : 0;
    drawNode(c, ctx, n, outs[i].x, outs[i].y, nodeS, outAt - 0.2 + i * 0.1, g);
  });
  drawHub(c, ctx, hub.x, hub.y, hubS, nodesAt + 0.15, str(p.hub?.label ?? p.hubLabel), arrive, str(p.hub?.icon));
  void d;
};

// ---------------------------------------------------------------- orbit: Magic UI's orbiting circles

/** TaxStreem at the centre with what it brings together circling round it on one or two rings. */
export const orbit: Template = (c) => {
  const { ctx, s, p, pal, t } = c;
  const u = s.u;
  const items = arr(p.items).slice(0, 12).map(nodeOf);
  if (items.length < 3) return c.warn(`Scene "${c.scene.id}" (orbit) needs at least 3 props.items.`);
  const side = s.landscape;
  // text: beside the orbit in 16:9, above it otherwise
  let cx = s.W / 2;
  let cy = s.safe.y + s.safe.h * 0.55;
  let R = Math.min(s.safe.w, s.safe.h) * 0.4;
  if (p.title || p.kicker) {
    if (side) {
      // measure the text first so it sits centred beside the orbit
      const tw = s.safe.w * 0.42;
      const ts = 72 * u;
      const th = p.title ? D.layoutText(ctx, str(p.title), 0, 0, { maxWidth: tw, size: ts, weight: 500, maxLines: 3, lineHeight: 1.08 }).height + 22 * u : 0;
      const sh = p.sub ? D.layoutText(ctx, str(p.sub), 0, 0, { maxWidth: tw, size: ts * 0.4, weight: 400, maxLines: 3, lineHeight: 1.36 }).height + 10 * u : 0;
      const kh = p.kicker ? 58 * u : 0;
      headerBlock(c, s.safe.x, s.H / 2 - (kh + th + sh) / 2, tw, { kicker: str(p.kicker) || undefined, title: str(p.title) || undefined, sub: str(p.sub) || undefined, size: ts, align: "left", highlight: arr<string>(p.highlight), maxLines: 3 });
      cx = s.safe.x + s.safe.w * 0.72;
      cy = s.H / 2;
      R = Math.min(s.safe.w * 0.27, s.safe.h * 0.46);
    } else {
      const hb = headerBlock(c, s.W / 2, s.safe.y, s.safe.w, { kicker: str(p.kicker) || undefined, title: str(p.title) || undefined, sub: str(p.sub) || undefined, size: (s.portrait ? 80 : 62) * u, align: "center", highlight: arr<string>(p.highlight), maxLines: 2 });
      const free = s.safe.y + s.safe.h - hb.bottom;
      R = Math.min(s.safe.w * 0.44, free * 0.44);
      cy = hb.bottom + free / 2;
    }
  }
  const two = items.length > 6;
  const rings = two ? [R * 0.62, R] : [R * 0.82];
  const ringAt = 0.3;
  rings.forEach((rr, k) => {
    const q = ease.inOutCubic(clamp((t - ringAt - k * 0.15) / 0.9));
    if (q <= 0) return;
    ctx.save();
    ctx.strokeStyle = alpha(D.solid(pal.fg), c.theme === "light" ? 0.2 : 0.24);
    ctx.lineWidth = 2 * u;
    ctx.setLineDash([3 * u, 9 * u]);
    ctx.beginPath();
    ctx.arc(cx, cy, rr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * q);
    ctx.stroke();
    ctx.restore();
  });
  const speed = num(p.speed, 1) * 0.16;
  const nodeS = (s.portrait ? 150 : 122) * u * (two ? 0.86 : 1);
  // the centre goes down first so the nodes and their labels always sit on top of its glow
  drawHub(c, ctx, cx, cy, nodeS * (two ? 1.5 : 1.7), 0.2, str(p.center?.label ?? ""), 0, str(p.center?.icon));
  items.forEach((n, i) => {
    const ring = two && i % 2 === 0 ? 0 : two ? 1 : 0;
    const onRing = items.filter((_, j) => (two ? (j % 2 === 0 ? 0 : 1) : 0) === ring);
    const idx = onRing.indexOf(n);
    const dir = ring === 0 ? 1 : -1;
    const a = -Math.PI / 2 + (idx / onRing.length) * Math.PI * 2 + dir * t * speed * (ring === 0 ? 1.25 : 1);
    const x = cx + Math.cos(a) * rings[ring];
    const y = cy + Math.sin(a) * rings[ring];
    drawNode(c, ctx, { ...n, label: p.labels === false ? "" : n.label }, x, y, nodeS, ringAt + 0.5 + i * 0.07);
  });
};

// ---------------------------------------------------------------- marquee: infinite moving cards

/** Rows of cards gliding past in opposite directions, faded at the edges, with the headline over them. */
export const marquee: Template = (c) => {
  const { ctx, s, p, pal, t } = c;
  const u = s.u;
  const raw = arr(p.items).slice(0, 24);
  if (raw.length < 3) return c.warn(`Scene "${c.scene.id}" (marquee) needs at least 3 props.items.`);
  const items = raw.map((v: any) => (typeof v === "string" ? { title: v, sub: "", icon: "" } : { title: str(v?.title ?? v?.label), sub: str(v?.sub), icon: D.hasIcon(str(v?.icon)) ? str(v?.icon) : "" }));
  let top = s.safe.y;
  if (p.title || p.kicker) {
    const hb = headerBlock(c, s.W / 2, s.safe.y, s.safe.w, { kicker: str(p.kicker) || undefined, title: str(p.title) || undefined, sub: str(p.sub) || undefined, size: (s.portrait ? 80 : s.landscape ? 66 : 62) * u, align: "center", highlight: arr<string>(p.highlight), maxLines: 2 });
    top = hb.bottom + 40 * u;
  }
  const nRows = clamp(Math.round(num(p.rows, s.portrait ? 4 : 3)), 1, 5);
  const cardH = (s.portrait ? 150 : 120) * u;
  const gapY = 26 * u;
  const blockH = nRows * cardH + (nRows - 1) * gapY;
  const y0 = top + Math.max(0, (s.safe.y + s.safe.h - top - blockH) / 2);
  const speed = num(p.speed, 1) * 70 * u;
  const tilt = p.tilt === true;
  ctx.save();
  if (tilt) {
    // Aceternity's 3D marquee: the rows lean back on a skew
    ctx.translate(s.W / 2, y0 + blockH / 2);
    ctx.transform(1, -0.12, 0.35, 0.94, 0, 0);
    ctx.translate(-s.W / 2, -(y0 + blockH / 2));
  }
  for (let r = 0; r < nRows; r++) {
    const row = items.filter((_, i) => i % nRows === r);
    const list = row.length ? row : items;
    const widths = list.map((it) => {
      const tw = D.measure(ctx, it.title, cardH * 0.26, 600, 0, "head");
      const sw = it.sub ? D.measure(ctx, it.sub, cardH * 0.19, 400) : 0;
      return Math.max(tw, sw) + cardH * (it.icon ? 1.05 : 0.5) + cardH * 0.4;
    });
    const gap = 22 * u;
    const lap = widths.reduce((a, b) => a + b + gap, 0);
    const dir = r % 2 ? 1 : -1;
    const off = ((t * speed * (1 + r * 0.12)) % lap) * dir;
    const y = y0 + r * (cardH + gapY);
    const rowIn = sp(t - 0.25 - r * 0.1, 0.8);
    ctx.save();
    ctx.globalAlpha *= rowIn;
    let x = -lap + (dir < 0 ? off : off - lap);
    while (x < s.W + lap) {
      list.forEach((it, i) => {
        const w = widths[i];
        if (x + w > -50 && x < s.W + 50) {
          D.card(ctx, x, y, w, cardH, D.radius(cardH * 0.24), pal.card, u, { elevation: 0.8 });
          let tx = x + cardH * 0.25;
          if (it.icon) {
            const ts = cardH * 0.52;
            D.rrect(ctx, tx, y + (cardH - ts) / 2, ts, ts, D.radius(ts * 0.3));
            ctx.fillStyle = pal.iconTile;
            ctx.fill();
            D.icon(ctx, it.icon, tx + ts * 0.22, y + (cardH - ts) / 2 + ts * 0.22, ts * 0.56, D.solid(pal.iconFg), 1, 2);
            tx += ts + cardH * 0.18;
          }
          const ty = it.sub ? y + cardH * 0.46 : y + cardH * 0.58;
          D.text(ctx, it.title, tx, ty, cardH * 0.26, 600, pal.cardFg, "left", 0, "head");
          if (it.sub) D.text(ctx, it.sub, tx, y + cardH * 0.76, cardH * 0.19, 400, pal.cardMuted, "left", 0, "body");
        }
        x += w + gap;
      });
    }
    ctx.restore();
  }
  ctx.restore();
  // fade both edges into the background
  for (const sideX of [0, 1]) {
    const fw = s.W * 0.16;
    const x = sideX ? s.W - fw : 0;
    const g = ctx.createLinearGradient(x, 0, x + fw, 0);
    const bg = D.palette(c.theme).bg;
    g.addColorStop(sideX ? 0 : 1, alpha(bg, 0));
    g.addColorStop(sideX ? 1 : 0, alpha(bg, 1));
    ctx.fillStyle = g;
    ctx.fillRect(x, y0 - 60 * u, fw, blockH + 120 * u);
  }
};

// ---------------------------------------------------------------- lottie: a LottieFiles animation as the scene

/** A Lottie animation (LottieFiles) framed on the page, with an optional headline; frames follow the scene clock. */
export const lottieScene: Template = (c) => {
  const { ctx, s, p, t } = c;
  const u = s.u;
  const id = str(p.lottie);
  const info = c.lottieInfo?.(id);
  if (!id) return c.warn(`Scene "${c.scene.id}" (lottie) needs props.lottie: the id of a Lottie asset.`);
  let top = s.safe.y;
  let bottom = s.safe.y + s.safe.h;
  const titleBelow = p.titlePosition !== "above";
  const hasText = !!(p.title || p.kicker || p.sub);
  const size = (s.portrait ? 78 : s.landscape ? 66 : 60) * u;
  let block = { bottom: top, end: 0 };
  if (hasText && !titleBelow) {
    block = headerBlock(c, s.W / 2, top, s.safe.w, { kicker: str(p.kicker) || undefined, title: str(p.title) || undefined, sub: str(p.sub) || undefined, size, align: "center", highlight: arr<string>(p.highlight), maxLines: 2 });
    top = block.bottom + 30 * u;
  }
  const textReserve = hasText && titleBelow ? (s.portrait ? 360 : 230) * u : 0;
  bottom -= textReserve;
  const ar = info ? info.width / Math.max(1, info.height) : 1;
  const scale = p.size === "s" ? 0.55 : p.size === "l" ? 1 : 0.78;
  let h = (bottom - top) * scale;
  let w = h * ar;
  if (w > s.safe.w * scale) {
    w = s.safe.w * scale;
    h = w / ar;
  }
  const x = s.W / 2 - w / 2;
  const y = top + (bottom - top - h) / 2;
  const at = num(p.at, 0.15);
  const pin = spCalm(t - at + 0.1, 0.5);
  ctx.save();
  ctx.globalAlpha *= pin;
  c.lottie?.(ctx, id, (t - at) * num(p.speed, 1), { x, y, w, h }, { loop: p.loop !== false, recolor: str(p.recolor, "brand") });
  ctx.restore();
  if (hasText && titleBelow) headerBlock(c, s.W / 2, bottom + 30 * u, s.safe.w, { kicker: str(p.kicker) || undefined, title: str(p.title) || undefined, sub: str(p.sub) || undefined, size, align: "center", highlight: arr<string>(p.highlight), start: at + 0.3, maxLines: 2 });
};

/** A Lottie drawn over any scene (scene prop `overlay`): confetti on a result, a tick on a confirmation, a pointer. */
export function drawOverlay(c: SceneCtx, o: any, layer: "behind" | "front") {
  if (!o || typeof o !== "object" || !c.lottie) return;
  if ((o.front === true ? "front" : "behind") !== layer) return;
  const id = str(o.lottie);
  if (!id) return;
  const { s, t } = c;
  const info = c.lottieInfo?.(id);
  const ar = info ? info.width / Math.max(1, info.height) : 1;
  const w = clamp(num(o.w, 0.4), 0.05, 1.5) * s.W;
  const h = w / ar;
  const x = num(o.x, 0.5) * s.W - w / 2;
  const y = num(o.y, 0.5) * s.H - h / 2;
  const at = num(o.at, 0);
  if (t < at) return;
  const speed = num(o.speed, 1);
  const loop = o.loop === true;
  // hold: false (confetti, bursts) fades the last frame away instead of leaving stray pieces on screen
  const gone = !loop && o.hold === false && info ? clamp(((t - at) * speed - info.duration) / 0.45) : 0;
  if (gone >= 1) return;
  c.ctx.save();
  c.ctx.globalAlpha *= 1 - gone;
  c.lottie(c.ctx, id, (t - at) * speed, { x, y, w, h }, { loop, recolor: str(o.recolor, "brand"), hold: true });
  c.ctx.restore();
}

export function stageOf(c: SceneCtx): Stage {
  return c.s;
}
