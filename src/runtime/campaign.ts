// Templates for the Manual Has Expired campaign: the obituary poster for a manual habit, and the Manual vs TaxStreem
// split screen. Both use the look's fonts and palette (no hard-coded colours or fonts) and stamp the old way EXPIRED.
// Every frame is a pure function of t; the stamp's worn ink comes from a seeded generator.

import * as D from "./draw";
import type { Ctx } from "./draw";
import { clamp, ease, lerp, remap, rng } from "./lib";
import { arr, drawMedia, headerBlock, riseWords, scaleAbout, sp, spCalm, str, withFade, type SceneCtx, type Template } from "./scenes";

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(+v) ? +v : d);

/** A rubber stamp slammed onto the page: big and faint, then down hard with a jolt; its ink is a little worn. */
export function drawStamp(c: SceneCtx, ctx: Ctx, text: string, cx: number, cy: number, size: number, at: number, color: string, seed = 7, angle = -0.22) {
  const k = c.t - at;
  if (k < 0) return;
  const q = ease.outCubic(clamp(k / 0.2));
  const sc = lerp(2.3, 1, q);
  const a = clamp(k / 0.12) * 0.92;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.scale(sc, sc);
  ctx.globalAlpha *= a;
  D.setFont(ctx, 800, size, 0.08, "display");
  const tw = ctx.measureText(text.toUpperCase()).width;
  const pw = tw + size * 0.9;
  const ph = size * 1.55;
  ctx.lineJoin = "round";
  ctx.strokeStyle = color;
  ctx.lineWidth = size * 0.09;
  D.rrect(ctx, -pw / 2, -ph / 2, pw, ph, size * 0.18);
  ctx.stroke();
  ctx.lineWidth = size * 0.035;
  D.rrect(ctx, -pw / 2 + size * 0.16, -ph / 2 + size * 0.16, pw - size * 0.32, ph - size * 0.32, size * 0.1);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text.toUpperCase(), 0, size * 0.04);
  // worn ink: small gaps where the stamp didn't take
  const r = rng(seed);
  ctx.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 70; i++) {
    const x = (r() - 0.5) * pw;
    const y = (r() - 0.5) * ph;
    const rr = size * (0.015 + r() * 0.045);
    ctx.globalAlpha = 0.5 + r() * 0.5;
    ctx.beginPath();
    ctx.arc(x, y, rr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** The jolt a stamp gives the page it lands on. */
const jolt = (t: number, at: number, amp: number) => {
  const k = t - at;
  if (k < 0 || k > 0.6) return 0;
  return amp * Math.exp(-k * 9) * Math.sin(k * 62);
};

// ---------------------------------------------------------------- the obituary poster

export const obituary: Template = (c) => {
  const { ctx, s, p, pal, t, d } = c;
  const u = s.u;
  const name = str(p.name, "The Paper Ledger");
  const kicker = str(p.kicker, "In loving memory of");
  const dates = str(p.dates);
  const epitaph = str(p.epitaph);
  const line = str(p.line, "Manual has expired.");
  const signoff = str(p.signoff, "TaxStreem files it.");
  const stampAt = num(p.stampAt, Math.max(1.8, d * 0.48));
  const stampText = str(p.stamp, "Expired");

  // ---- layout: a tall poster; in 16:9 the campaign line sits beside it
  let pw: number;
  let ph: number;
  if (s.landscape) {
    ph = s.safe.h;
    pw = ph * 0.72;
  } else if (s.portrait) {
    pw = s.safe.w * 0.94;
    ph = Math.min(s.safe.h * 0.92, pw / 0.62);
  } else {
    ph = s.safe.h;
    pw = ph * 0.74;
  }
  const side = s.landscape;
  const px = side ? s.safe.x + s.safe.w * 0.06 : s.W / 2 - pw / 2;
  const py = s.safe.y + (s.safe.h - ph) / 2;

  // ---- the poster arrives, takes the stamp's jolt, then drifts gently so the hold never freezes
  const e = sp(t - 0.05, 0.9);
  const drift = 1 + 0.025 * ease.smooth(clamp(t / Math.max(1, d)));
  ctx.save();
  ctx.globalAlpha *= clamp(e * 1.6);
  ctx.translate(jolt(t, stampAt + 0.05, 9 * u), (1 - e) * 90 * u + jolt(t, stampAt + 0.05, 5 * u));
  scaleAbout(ctx, px + pw / 2, py + ph / 2, (0.95 + 0.05 * e) * drift);

  const r = D.radius(18 * u);
  D.card(ctx, px, py, pw, ph, r, pal.card, u, { elevation: 1.4 });
  // a double rule round the edge, as on a printed obituary
  ctx.save();
  ctx.strokeStyle = pal.cardFg;
  ctx.globalAlpha *= 0.85;
  const m1 = pw * 0.035;
  ctx.lineWidth = 3 * u;
  D.rrect(ctx, px + m1, py + m1, pw - 2 * m1, ph - 2 * m1, r * 0.5);
  ctx.stroke();
  ctx.lineWidth = 1.2 * u;
  const m2 = m1 + 9 * u;
  D.rrect(ctx, px + m2, py + m2, pw - 2 * m2, ph - 2 * m2, r * 0.35);
  ctx.stroke();
  ctx.restore();

  const cx = px + pw / 2;
  const inner = pw * 0.8;

  // ---- measure first: the footer is built up from the bottom edge, the copy fills down from the portrait,
  //      and the portrait gives way when a long name, a big display face or an epitaph needs the room
  const footer = (() => {
    if (side) return { top: py + ph - m2 - pw * 0.05 };
    const lh = pw * 0.036;
    const logoY = py + ph - m2 - pw * 0.055 - lh;
    const ss = pw * 0.034;
    const signY = logoY - pw * 0.035;
    const probe = D.layoutText(ctx, line, cx, 0, { maxWidth: inner, size: pw * 0.064, weight: 600, maxLines: 1, align: "center", role: "head" });
    const lineY = signY - ss - pw * 0.04 - probe.height;
    return { top: lineY - pw * 0.05, lh, logoY, ss, signY, lineY, size: probe.size };
  })();
  const ks = pw * 0.032;
  const top = py + ph * 0.075;
  const nameOpts = { maxWidth: inner, size: pw * 0.088, weight: 600, maxLines: 2, align: "center" as const, lineHeight: 1.04, role: "display" as const };
  const nameH = D.layoutText(ctx, name, cx, 0, nameOpts).height;
  const ds = pw * 0.036;
  const epOpts = { maxWidth: inner * 0.92, size: pw * 0.036, weight: 400, maxLines: 3, align: "center" as const, lineHeight: 1.32, role: "body" as const };
  const epH = epitaph ? D.layoutText(ctx, epitaph, cx, 0, epOpts).height : 0;
  const below = pw * 0.06 + nameH + pw * 0.022 + (dates ? ds * 1.9 : 0) + (epitaph ? epH + pw * 0.03 : 0) + 4 * u;
  const room = footer.top - (top + ks * 2.4) - below;
  let fw = pw * (side || !s.portrait ? 0.42 : 0.46);
  let fh = fw * 1.18;
  if (fh > room) {
    fh = Math.max(pw * 0.2, room);
    fw = fh / 1.18;
  }
  let y = top;

  // kicker
  withFade(ctx, sp(t - 0.35, 0.6), 10 * u, () => D.text(ctx, kicker.toUpperCase(), cx, y + ks, ks, 600, pal.cardMuted, "center", 0.2, "body"));
  y += ks * 2.4;

  // the portrait: the habit itself, in black and white (or its icon)
  const fx = cx - fw / 2;
  const fy = y;
  const fpP = sp(t - 0.5, 0.8);
  withFade(ctx, fpP, 14 * u, () => {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, fy + fh / 2, fw / 2, fh / 2, 0, 0, Math.PI * 2);
    ctx.clip();
    if (p.media && c.mediaInfo(str(p.media))) {
      drawMedia(c, ctx, str(p.media), { ...p, grade: p.grade ?? "mono" }, { x: fx, y: fy, w: fw, h: fh }, { motion: "in", k: ease.smooth(clamp(t / Math.max(1, d))), focus: p.focus });
    } else {
      ctx.fillStyle = pal.softCard;
      ctx.fillRect(fx, fy, fw, fh);
      const is = fw * 0.46;
      D.icon(ctx, str(p.icon, "file-spreadsheet"), cx - is / 2, fy + fh / 2 - is / 2, is, pal.cardMuted, 1, 1.6);
    }
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = pal.cardFg;
    ctx.lineWidth = 2.5 * u;
    ctx.beginPath();
    ctx.ellipse(cx, fy + fh / 2, fw / 2 + 7 * u, fh / 2 + 7 * u, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  });
  y += fh + pw * 0.06;

  // the name of the departed habit
  const nl = D.layoutText(ctx, name, cx, y, nameOpts);
  riseWords(c, nl, 0.85, { color: pal.cardFg });
  y += nl.height + pw * 0.022;
  if (dates) {
    withFade(ctx, sp(t - 1.15, 0.6), 8 * u, () => D.text(ctx, dates, cx, y + ds, ds, 500, pal.cardMuted, "center", 0.12, "body"));
    y += ds * 1.9;
  }
  if (epitaph) {
    const el = D.layoutText(ctx, epitaph, cx, y, epOpts);
    withFade(ctx, sp(t - 1.35, 0.7), 10 * u, () => D.drawLayout(ctx, el, pal.cardFg, undefined, 0.82));
    y += el.height + pw * 0.03;
  }
  // a small rule with a dot
  const ruleP = sp(t - 1.5, 0.7);
  ctx.save();
  ctx.globalAlpha *= ruleP;
  ctx.fillStyle = pal.cardMuted;
  const rw = pw * 0.18 * ruleP;
  ctx.fillRect(cx - rw / 2, y, rw, 2 * u);
  ctx.beginPath();
  ctx.arc(cx, y + 1 * u, 5 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // the footer: the campaign line on the poster (beside it in 16:9)
  if (!side && footer.lineY !== undefined) {
    const f = footer as Required<typeof footer>;
    const ll = D.layoutText(ctx, line, cx, f.lineY, { maxWidth: inner, size: f.size, minSize: f.size, weight: 600, maxLines: 1, align: "center", highlight: ["expired.", "expired"], role: "head" });
    riseWords(c, ll, stampAt + 0.45, { color: pal.cardFg, hl: pal.accent });
    withFade(ctx, sp(t - (stampAt + 0.95), 0.6), 8 * u, () => {
      D.text(ctx, signoff, cx, f.signY, f.ss, 500, pal.cardMuted, "center", 0.02, "body");
      D.logo(ctx, cx - D.logoWidth(f.lh) / 2, f.logoY, f.lh, pal.logo === "white" ? "white" : "brand");
    });
  }

  // the stamp lands across the portrait
  drawStamp(c, ctx, stampText, cx, fy + fh * 0.55, Math.min(pw * 0.11, fw * 0.26), stampAt, pal.accent, 11);
  ctx.restore();

  if (side) {
    const sx = px + pw + s.safe.w * 0.07;
    const sw = s.safe.x + s.safe.w - sx;
    const ls = 104 * u;
    const probe = D.layoutText(ctx, line, sx, 0, { maxWidth: sw, size: ls, weight: 600, maxLines: 3, highlight: ["expired.", "expired"], lineHeight: 1.02 });
    const ty = s.safe.y + s.safe.h / 2 - (probe.height + 90 * u) / 2;
    const ll = D.layoutText(ctx, line, sx, ty, { maxWidth: sw, size: probe.size, minSize: probe.size, weight: 600, maxLines: 3, highlight: ["expired.", "expired"], lineHeight: 1.02 });
    riseWords(c, ll, stampAt + 0.4, { color: pal.fg, hl: pal.highlight });
    const ss = 40 * u;
    withFade(ctx, sp(t - (stampAt + 0.95), 0.6), 12 * u, () => {
      D.text(ctx, signoff, sx, ty + ll.height + 30 * u + ss, ss, 500, pal.muted, "left", 0, "body");
      const lh = 38 * u;
      D.logo(ctx, sx, ty + ll.height + 30 * u + ss * 2.4, lh, pal.logo === "white" ? "white" : "brand");
    });
  }
};

// ---------------------------------------------------------------- Manual vs TaxStreem

interface Side {
  label: string;
  media?: string;
  items: string[];
  time?: string;
  focus?: { x?: number; y?: number };
}

const sideOf = (v: any, label: string): Side => ({
  label: str(v?.label, label),
  media: v?.media ? str(v.media) : undefined,
  items: arr(v?.items).map((x: any) => str(typeof x === "string" ? x : x?.text)).filter(Boolean).slice(0, 5),
  time: v?.time ? str(v.time) : undefined,
  focus: v?.focus,
});

export const versus: Template = (c) => {
  const { ctx, s, p, pal, t, d } = c;
  const u = s.u;
  const L = sideOf(p.left, "Manual");
  const R = sideOf(p.right, "TaxStreem");
  const verdictAt = num(p.verdictAt, Math.max(2.4, d * 0.68));

  // ---- header
  let top = s.safe.y;
  if (p.kicker || p.title) {
    const hb = headerBlock(c, s.portrait ? s.safe.x : s.W / 2, s.safe.y, s.portrait ? s.safe.w : s.safe.w * 0.8, { kicker: str(p.kicker), title: str(p.title), size: (s.portrait ? 64 : 58) * u, align: s.portrait ? "left" : "center", highlight: arr(p.highlight), maxLines: 2 });
    top = hb.bottom + 12 * u;
  }
  const area = { x: s.safe.x, y: top, w: s.safe.w, h: s.safe.y + s.safe.h - top };
  const gap = 22 * u;
  const stacked = s.portrait;
  const paneW = stacked ? area.w : (area.w - gap) / 2;
  const paneH = stacked ? (area.h - gap) / 2 : area.h;
  const panes = [
    { side: L, x: area.x, y: area.y, left: true },
    { side: R, x: stacked ? area.x : area.x + paneW + gap, y: stacked ? area.y + paneH + gap : area.y, left: false },
  ];
  const vp = sp(t - verdictAt, 0.7);
  const r = D.radius(26 * u);

  panes.forEach((pn, i) => {
    const a = sp(t - (0.15 + i * 0.18), 0.8);
    const sd = pn.side;
    ctx.save();
    ctx.globalAlpha *= clamp(a * 1.5);
    ctx.translate(stacked ? 0 : (1 - a) * (pn.left ? -60 : 60) * u, stacked ? (1 - a) * (pn.left ? -50 : 50) * u : 0);
    // the winning side grows a touch when the verdict lands
    if (!pn.left) scaleAbout(ctx, pn.x + paneW / 2, pn.y + paneH / 2, 1 + 0.015 * vp);
    D.card(ctx, pn.x, pn.y, paneW, paneH, r, pn.left ? pal.softCard : pal.card, u, { elevation: pn.left ? 0.6 : 1.2 });
    // media fills the pane: the manual side in black and white, TaxStreem in colour
    const hasMedia = !!sd.media;
    if (hasMedia) drawMedia(c, ctx, sd.media, { grade: pn.left ? "mono" : undefined }, { x: pn.x, y: pn.y, w: paneW, h: paneH }, { r, motion: c.mediaInfo(sd.media)?.video ? "none" : pn.left ? "in" : "out", k: ease.smooth(clamp(t / Math.max(1, d))), focus: sd.focus ?? (pn.left ? undefined : { x: 0.15, y: 0 }) });
    if (hasMedia) {
      // a scrim under the list so it reads over any picture
      ctx.save();
      D.rrect(ctx, pn.x, pn.y, paneW, paneH, r);
      ctx.clip();
      const g = ctx.createLinearGradient(0, pn.y + paneH * 0.35, 0, pn.y + paneH);
      g.addColorStop(0, "rgba(8,10,16,0)");
      g.addColorStop(1, "rgba(8,10,16,0.72)");
      ctx.fillStyle = g;
      ctx.fillRect(pn.x, pn.y, paneW, paneH);
      ctx.restore();
    }
    const fg = hasMedia ? "#FFFFFF" : pn.left ? pal.cardMuted : pal.cardFg;
    const pad = 28 * u;
    // the label
    const lh = (stacked ? 66 : 60) * u;
    D.pill(ctx, pn.x + pad, pn.y + pad, lh, sd.label, pn.left ? pal.pillFill : pal.accent, pn.left ? pal.pillFg : pal.onAccent, { chevron: false, u });
    // the time it took, only when the team gave a real one
    if (sd.time) {
      const tp = sp(t - (verdictAt - 0.25), 0.6);
      withFade(ctx, tp, 8 * u, () => {
        const ts = 30 * u;
        const tw = D.measure(ctx, sd.time!, ts, 600);
        const bw = tw + 80 * u;
        const bx = pn.x + paneW - pad - bw;
        D.rrect(ctx, bx, pn.y + pad, bw, lh, lh / 2);
        ctx.fillStyle = pn.left ? "rgba(10,12,18,0.55)" : pal.tint;
        ctx.fill();
        D.icon(ctx, "timer", bx + 18 * u, pn.y + pad + lh / 2 - 15 * u, 30 * u, pn.left ? "#FFFFFF" : pal.tintFg, 1, 2);
        D.text(ctx, sd.time!, bx + 58 * u, pn.y + pad + lh / 2 + ts * 0.36, ts, 600, pn.left ? "#FFFFFF" : pal.tintFg);
      });
    }
    // the steps: slow and piling up by hand, quick and ticked in TaxStreem
    const n = sd.items.length;
    // one size for every row, shrunk until the longest step fits the pane
    let is = (stacked ? 40 : 34) * u;
    const avail = paneW - pad * 2 - is * 1.45;
    for (const it of sd.items) {
      const probe = D.layoutText(ctx, it, 0, 0, { maxWidth: avail, size: is * 0.95, weight: pn.left ? 400 : 500, maxLines: 1, role: "body" });
      is = Math.min(is, probe.size / 0.95);
    }
    const rowH = is * 1.75;
    let ry = pn.y + paneH - pad - n * rowH;
    sd.items.forEach((it, k) => {
      const at = pn.left ? 0.7 + (k * Math.max(0.6, verdictAt - 1.2)) / Math.max(1, n) : 0.9 + k * 0.42;
      const ip = sp(t - at, 0.55);
      withFade(ctx, ip, 12 * u, () => {
        const iconName = pn.left ? (k === n - 1 && t < verdictAt ? "hourglass" : "clock") : "circle-check";
        const col = pn.left ? fg : hasMedia ? "#FFFFFF" : pal.goodIcon;
        D.icon(ctx, iconName, pn.x + pad, ry + rowH / 2 - is / 2, is, col, clamp(ip), 2);
        D.text(ctx, it, pn.x + pad + is * 1.45, ry + rowH / 2 + is * 0.34, is * 0.95, pn.left ? 400 : 500, fg, "left", 0, "body");
      });
      ry += rowH;
    });
    // the verdict: the manual side fades back and takes the stamp
    if (pn.left && vp > 0.001) {
      ctx.save();
      D.rrect(ctx, pn.x, pn.y, paneW, paneH, r);
      ctx.clip();
      ctx.globalAlpha *= 0.45 * clamp(vp);
      ctx.fillStyle = pal.bg;
      ctx.fillRect(pn.x, pn.y, paneW, paneH);
      ctx.restore();
    }
    ctx.restore();
    if (pn.left) drawStamp(c, ctx, str(p.stamp, "Expired"), pn.x + paneW / 2, pn.y + paneH * 0.45, Math.min(paneW, paneH * 1.6) * 0.1, verdictAt + 0.05, pal.accent, 23);
    else if (vp > 0.001) {
      // a quiet ring of light round the side that finished
      ctx.save();
      ctx.globalAlpha *= 0.65 * clamp(vp) * clamp(remap(t, verdictAt + 0.2, verdictAt + 1.6, 1, 0.35));
      ctx.strokeStyle = D.solid(pal.accent);
      ctx.lineWidth = 4 * u;
      D.rrect(ctx, pn.x - 6 * u, pn.y - 6 * u, paneW + 12 * u, paneH + 12 * u, r + 6 * u);
      ctx.stroke();
      ctx.restore();
    }
  });
};
