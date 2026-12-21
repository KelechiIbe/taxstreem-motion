// Real-looking props: the everyday objects a tax story is made of (a till receipt, an A4 invoice, a bank statement,
// a spreadsheet, a chat on a phone, a bank's credit alert), drawn to look like the real thing instead of icons or
// cards, and optionally shown on the screen of a real photo of a phone or laptop. A real screenshot the team
// supplies (a WhatsApp chat, an Excel sheet, a bank app) goes on that photo's screen in place of the drawn prop.
//
// Paper, ink, desks and phone glass are physical materials, so they keep their own colours in every look; only the
// stamp, ticks, highlights and the header text follow the look. Every frame is a pure function of t: grain and
// creases come from rng(seed), and the screen found in a photo is cached per picture.

import * as D from "./draw";
import type { Ctx, Quad } from "./draw";
import { clamp, ease, lerp, rng } from "./lib";
import { drawStamp } from "./campaign";
import { arr, headerBlock, spCalm, str, type SceneCtx, type Template } from "./scenes";

export const PROP_KINDS = ["receipt", "invoice", "statement", "sheet", "chat", "alert"] as const;
type Kind = (typeof PROP_KINDS)[number];

// physical materials (the same in every look)
const MAT = {
  paper: "#FBFAF7",
  thermal: "#F5F3EE",
  ink: "#1D1E21",
  print: "#36373B",
  soft: "#77787D",
  rule: "#D8D5CD",
  deskA: "#C3A27D",
  deskB: "#9C7853",
  phone: "#101113",
  rim: "#3A3C40",
  chatBg: "#EAE6DF",
  them: "#FFFFFF",
  me: "#DCEBFF",
  read: "#3B82F6",
  sheetGrid: "#E1E3E6",
  sheetHead: "#F3F4F6",
  sheetSel: "#2E7D4F",
  sheetErr: "#C62828",
  pen: "#1F4FB8",
};

type Box = { x: number; y: number; w: number; h: number };

const money = (v: unknown, cur: string) => {
  if (typeof v === "number" && Number.isFinite(v)) return `${cur}${v.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return str(v);
};
const numOf = (v: unknown) => (typeof v === "number" ? v : Number(String(v ?? "").replace(/[^0-9.-]/g, "")) || 0);

function text(g: Ctx, s: string, x: number, y: number, size: number, o: { weight?: number; role?: D.Role; color?: string; align?: CanvasTextAlign; maxW?: number } = {}) {
  D.setFont(g, o.weight ?? 400, size, 0, o.role ?? "body");
  g.fillStyle = o.color ?? MAT.ink;
  g.textAlign = o.align ?? "left";
  g.textBaseline = "alphabetic";
  let t = s;
  if (o.maxW && g.measureText(t).width > o.maxW) {
    while (t.length > 1 && g.measureText(`${t}…`).width > o.maxW) t = t.slice(0, -1);
    t = `${t}…`;
  }
  g.fillText(t, x, y);
}

function dashes(g: Ctx, x0: number, x1: number, y: number, k: number, color = MAT.soft) {
  g.save();
  g.strokeStyle = color;
  g.lineWidth = 1.4 * k;
  g.setLineDash([5 * k, 4 * k]);
  g.beginPath();
  g.moveTo(x0, y);
  g.lineTo(x1, y);
  g.stroke();
  g.restore();
}

/** A pen tick, drawn on over `dur` seconds from `at`. */
function tick(g: Ctx, x: number, y: number, size: number, t: number, at: number, color: string) {
  const q = clamp((t - at) / 0.28);
  if (q <= 0) return;
  g.save();
  g.strokeStyle = color;
  g.lineWidth = size * 0.16;
  g.lineCap = "round";
  g.lineJoin = "round";
  const pts: [number, number][] = [
    [x - size * 0.45, y - size * 0.02],
    [x - size * 0.12, y + size * 0.3],
    [x + size * 0.5, y - size * 0.42],
  ];
  const l1 = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
  const l2 = Math.hypot(pts[2][0] - pts[1][0], pts[2][1] - pts[1][1]);
  const len = (l1 + l2) * ease.outCubic(q);
  g.beginPath();
  g.moveTo(...pts[0]);
  if (len <= l1) g.lineTo(lerp(pts[0][0], pts[1][0], len / l1), lerp(pts[0][1], pts[1][1], len / l1));
  else {
    g.lineTo(...pts[1]);
    const r = (len - l1) / l2;
    g.lineTo(lerp(pts[1][0], pts[2][0], r), lerp(pts[1][1], pts[2][1], r));
  }
  g.stroke();
  g.restore();
}

/** When row i is marked: the explicit marks, or every row in turn when `tick` is on. */
function markTimes(p: Record<string, any>, rows: number, d: number): Map<number, { at: number; label?: string }> {
  const out = new Map<number, { at: number; label?: string }>();
  for (const m of arr<any>(p.marks)) if (Number.isInteger(m?.row)) out.set(m.row, { at: Number(m.at ?? 1), label: m.label ? String(m.label) : undefined });
  if (p.tick && !out.size) {
    const start = Number(p.tickAt ?? 1.1);
    const step = Math.min(0.55, Math.max(0.25, (d - start - 0.8) / Math.max(1, rows)));
    for (let i = 0; i < rows; i++) out.set(i, { at: start + i * step });
  }
  return out;
}

// ---------------------------------------------------------------- paper documents

type Drawn = { aspect: number; draw: (g: Ctx, w: number, h: number, t: number) => void };

function receipt(p: Record<string, any>, d: number, accent: string): Drawn {
  const cur = str(p.currency, "₦");
  const items = arr<any>(p.items).slice(0, 12);
  const rows = items.length ? items : [{ name: "Item", amount: 0 }];
  const sub = rows.reduce((a, it) => a + numOf(it.amount) * (Number(it.qty) > 1 && it.each ? Number(it.qty) : 1), 0);
  const rate = p.vat === false ? 0 : Number(p.vat ?? 7.5);
  const vat = p.vatAmount !== undefined ? numOf(p.vatAmount) : Math.round(sub * rate) / 100;
  const total = p.total !== undefined ? numOf(p.total) : sub + vat;
  const addr = arr<string>(p.address ?? []).length ? arr<string>(p.address) : str(p.address) ? [str(p.address)] : [];
  // heights in units of the receipt's width
  const H = 0.1 + 0.085 + addr.length * 0.045 + 0.06 + 0.1 + rows.reduce((a, it) => a + (Number(it.qty) > 1 ? 0.095 : 0.058), 0) + 0.05 + (rate ? 0.12 : 0.06) + 0.09 + 0.06 + 0.07 + 0.12 + 0.08;
  const marks = markTimes(p, rows.length, d);
  return {
    aspect: H,
    draw(g, w, h, t) {
      const k = w / 420;
      const L = w * 0.08;
      const R = w * 0.92;
      // torn thermal paper: zigzag top and bottom edges, a soft vertical shade and two creases
      const tooth = w / 26;
      g.beginPath();
      g.moveTo(0, tooth * 0.5);
      for (let x = 0, i = 0; x <= w + 0.1; x += tooth / 2, i++) g.lineTo(x, i % 2 ? 0 : tooth * 0.5);
      g.lineTo(w, h - tooth * 0.5);
      for (let x = w, i = 0; x >= -0.1; x -= tooth / 2, i++) g.lineTo(x, i % 2 ? h : h - tooth * 0.5);
      g.closePath();
      const shade = g.createLinearGradient(0, 0, w, 0);
      shade.addColorStop(0, "#ECE9E2");
      shade.addColorStop(0.18, MAT.thermal);
      shade.addColorStop(0.82, MAT.thermal);
      shade.addColorStop(1, "#E7E4DC");
      g.fillStyle = shade;
      g.fill();
      g.save();
      g.clip();
      const r = rng(Math.round(numOf(total)) + rows.length * 31);
      for (const cy of [h * (0.3 + r() * 0.08), h * (0.62 + r() * 0.08)]) {
        const cg = g.createLinearGradient(0, cy - 10 * k, 0, cy + 10 * k);
        cg.addColorStop(0, "rgba(0,0,0,0)");
        cg.addColorStop(0.45, "rgba(0,0,0,0.07)");
        cg.addColorStop(0.55, "rgba(255,255,255,0.55)");
        cg.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = cg;
        g.fillRect(0, cy - 10 * k, w, 20 * k);
      }
      for (let i = 0; i < 260; i++) {
        g.fillStyle = `rgba(0,0,0,${0.02 + r() * 0.035})`;
        g.fillRect(r() * w, r() * h, (0.6 + r()) * k, (0.6 + r()) * k);
      }
      g.restore();

      // the print, a little faded the way thermal print is
      g.save();
      g.globalAlpha *= 0.9;
      let y = w * 0.1 + 22 * k;
      text(g, str(p.merchant, "Sample Store").toUpperCase(), w / 2, y, 25 * k, { weight: 700, role: "mono", color: MAT.print, align: "center", maxW: R - L });
      y += w * 0.05;
      for (const a of addr) {
        text(g, a, w / 2, y, 15 * k, { role: "mono", color: MAT.print, align: "center", maxW: R - L });
        y += w * 0.045;
      }
      y += w * 0.015;
      dashes(g, L, R, y, k);
      y += w * 0.05;
      text(g, str(p.date, "21/11/2026  14:32"), L, y, 15 * k, { role: "mono", color: MAT.print });
      text(g, str(p.ref, "No. 004817"), R, y, 15 * k, { role: "mono", color: MAT.print, align: "right" });
      y += w * 0.03;
      dashes(g, L, R, y, k);
      y += w * 0.07;
      rows.forEach((it, i) => {
        const qty = Number(it.qty) || 1;
        const each = numOf(it.amount);
        const line = it.each && qty > 1 ? each * qty : each;
        text(g, str(it.name, "Item").toUpperCase(), L, y, 17 * k, { role: "mono", color: MAT.print, maxW: (R - L) * 0.62 });
        text(g, money(line, ""), R, y, 17 * k, { role: "mono", color: MAT.print, align: "right" });
        const m = marks.get(i);
        if (m) tick(g, R + w * 0.04, y - 6 * k, 20 * k, t, m.at, MAT.pen);
        if (qty > 1) {
          y += w * 0.04;
          text(g, `  ${qty} x ${money(it.each ? each : each / qty, "")}`, L, y, 14 * k, { role: "mono", color: MAT.soft });
        }
        y += w * 0.058;
      });
      dashes(g, L, R, y - w * 0.02, k);
      y += w * 0.04;
      if (rate) {
        text(g, "SUBTOTAL", L, y, 16 * k, { role: "mono", color: MAT.print });
        text(g, money(sub, ""), R, y, 16 * k, { role: "mono", color: MAT.print, align: "right" });
        y += w * 0.055;
        text(g, `VAT ${rate}%`, L, y, 16 * k, { role: "mono", color: MAT.print });
        text(g, money(vat, ""), R, y, 16 * k, { role: "mono", color: MAT.print, align: "right" });
        y += w * 0.065;
      } else y += w * 0.01;
      text(g, "TOTAL", L, y + 6 * k, 24 * k, { weight: 700, role: "mono", color: MAT.ink });
      text(g, money(total, cur), R, y + 6 * k, 24 * k, { weight: 700, role: "mono", color: MAT.ink, align: "right" });
      y += w * 0.09;
      text(g, str(p.paid, "PAID: POS").toUpperCase(), L, y, 15 * k, { role: "mono", color: MAT.print });
      y += w * 0.06;
      text(g, str(p.footer, "THANK YOU FOR YOUR PATRONAGE"), w / 2, y, 14 * k, { role: "mono", color: MAT.print, align: "center", maxW: R - L });
      y += w * 0.04;
      // barcode
      const br = rng(rows.length * 7 + 3);
      let bx = w * 0.22;
      while (bx < w * 0.78) {
        const bw = (1 + Math.floor(br() * 3)) * 1.6 * k;
        g.fillStyle = MAT.print;
        g.fillRect(bx, y, bw, w * 0.09);
        bx += bw + (1 + Math.floor(br() * 3)) * 1.6 * k;
      }
      g.restore();
      // highlighted total, in the look's accent, when asked
      if (p.highlightTotal) {
        const q = spCalm(t - Number(p.highlightAt ?? 1.6), 0.5);
        if (q > 0.01) {
          g.save();
          g.globalAlpha *= 0.22 * q;
          g.fillStyle = accent;
          g.fillRect(L - 6 * k, y - w * 0.27, (R - L + 12 * k) * q, 34 * k);
          g.restore();
        }
      }
    },
  };
}

function invoice(p: Record<string, any>, d: number, accent: string): Drawn {
  const cur = str(p.currency, "₦");
  const items = arr<any>(p.items).slice(0, 8);
  const rows = items.length ? items : [{ name: "Consulting services", qty: 1, rate: 250000 }];
  const sub = rows.reduce((a, it) => a + numOf(it.rate ?? it.amount) * (Number(it.qty) || 1), 0);
  const rate = p.vat === false ? 0 : Number(p.vat ?? 7.5);
  const vat = Math.round(sub * rate) / 100;
  const wht = p.wht ? Math.round(sub * Number(p.wht)) / 100 : 0;
  const total = p.total !== undefined ? numOf(p.total) : sub + vat - wht;
  const from = typeof p.from === "object" && p.from ? p.from : { name: str(p.from, "Sample Supplies Ltd") };
  const to = typeof p.to === "object" && p.to ? p.to : { name: str(p.to, "Your Business Ltd") };
  const marks = markTimes(p, rows.length, d);
  return {
    aspect: 1.414,
    draw(g, w, h, t) {
      const k = w / 800;
      g.fillStyle = MAT.paper;
      g.fillRect(0, 0, w, h);
      // a faint fold across the middle, where it was folded into an envelope
      const fy = h * 0.5;
      const fg = g.createLinearGradient(0, fy - 8 * k, 0, fy + 8 * k);
      fg.addColorStop(0, "rgba(0,0,0,0)");
      fg.addColorStop(0.5, "rgba(0,0,0,0.05)");
      fg.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = fg;
      g.fillRect(0, fy - 8 * k, w, 16 * k);
      const L = 64 * k;
      const R = w - 64 * k;
      // letterhead
      const initials = String(from.name ?? "S")
        .split(/\s+/)
        .slice(0, 2)
        .map((x: string) => x[0] ?? "")
        .join("")
        .toUpperCase();
      g.fillStyle = MAT.ink;
      D.rrect(g, L, 64 * k, 52 * k, 52 * k, 10 * k);
      g.fill();
      text(g, initials, L + 26 * k, 99 * k, 22 * k, { weight: 700, color: "#FFFFFF", align: "center" });
      text(g, str(from.name), L + 68 * k, 86 * k, 24 * k, { weight: 700, maxW: w * 0.42 });
      text(g, str(from.address, "12 Allen Avenue, Ikeja, Lagos"), L + 68 * k, 112 * k, 15 * k, { color: MAT.soft, maxW: w * 0.42 });
      text(g, str(p.docTitle, "INVOICE"), R, 100 * k, 40 * k, { weight: 700, align: "right" });
      // meta and bill-to
      let y = 190 * k;
      text(g, "BILL TO", L, y, 13 * k, { weight: 700, color: MAT.soft });
      text(g, str(to.name), L, y + 28 * k, 19 * k, { weight: 600, maxW: w * 0.45 });
      text(g, str(to.address, "Victoria Island, Lagos"), L, y + 52 * k, 15 * k, { color: MAT.soft, maxW: w * 0.45 });
      const meta: [string, string][] = [
        ["Invoice no.", str(p.number, "INV-2026-0142")],
        ["Date", str(p.date, "21 Nov 2026")],
        ["Due", str(p.due, "5 Dec 2026")],
      ];
      meta.forEach(([a, b], i) => {
        text(g, a, R - 190 * k, y + i * 26 * k, 15 * k, { color: MAT.soft });
        text(g, b, R, y + i * 26 * k, 15 * k, { weight: 600, align: "right" });
      });
      // the table
      y = 300 * k;
      g.fillStyle = "#F1EFEA";
      g.fillRect(L, y, R - L, 38 * k);
      const cQ = R - 260 * k, cR = R - 140 * k;
      text(g, "DESCRIPTION", L + 14 * k, y + 25 * k, 13 * k, { weight: 700, color: MAT.soft });
      text(g, "QTY", cQ, y + 25 * k, 13 * k, { weight: 700, color: MAT.soft, align: "right" });
      text(g, "RATE", cR, y + 25 * k, 13 * k, { weight: 700, color: MAT.soft, align: "right" });
      text(g, "AMOUNT", R - 14 * k, y + 25 * k, 13 * k, { weight: 700, color: MAT.soft, align: "right" });
      y += 38 * k;
      rows.forEach((it, i) => {
        const q = Number(it.qty) || 1;
        const rt = numOf(it.rate ?? it.amount);
        text(g, str(it.name, "Item"), L + 14 * k, y + 32 * k, 17 * k, { maxW: cQ - L - 80 * k });
        text(g, String(q), cQ, y + 32 * k, 17 * k, { align: "right" });
        text(g, money(rt, ""), cR, y + 32 * k, 17 * k, { align: "right" });
        text(g, money(rt * q, ""), R - 14 * k, y + 32 * k, 17 * k, { weight: 600, align: "right" });
        const m = marks.get(i);
        if (m) tick(g, R + 26 * k, y + 24 * k, 30 * k, t, m.at, MAT.pen);
        y += 48 * k;
        g.fillStyle = MAT.rule;
        g.fillRect(L, y, R - L, 1.2 * k);
      });
      // totals
      y += 40 * k;
      const lines: [string, string, boolean][] = [["Subtotal", money(sub, cur), false]];
      if (rate) lines.push([`VAT (${rate}%)`, money(vat, cur), false]);
      if (wht) lines.push([`WHT (${p.wht}%)`, `-${money(wht, cur)}`, false]);
      lines.push(["Total due", money(total, cur), true]);
      lines.forEach(([a, b, bold]) => {
        if (bold) {
          g.fillStyle = MAT.rule;
          g.fillRect(R - 330 * k, y - 26 * k, 330 * k, 1.5 * k);
          y += 8 * k;
        }
        text(g, a, R - 330 * k, y, (bold ? 20 : 16) * k, { weight: bold ? 700 : 400, color: bold ? MAT.ink : MAT.soft });
        text(g, b, R - 14 * k, y, (bold ? 22 : 16) * k, { weight: bold ? 700 : 500, align: "right" });
        y += 34 * k;
      });
      if (p.highlightTotal) {
        const q = spCalm(t - Number(p.highlightAt ?? 1.6), 0.5);
        if (q > 0.01) {
          g.save();
          g.globalAlpha *= 0.2 * q;
          g.fillStyle = accent;
          g.fillRect(R - 340 * k, y - 34 * k - 30 * k, 340 * k * q, 44 * k);
          g.restore();
        }
      }
      // payment details
      const py = h - 120 * k;
      g.fillStyle = MAT.rule;
      g.fillRect(L, py - 30 * k, R - L, 1.2 * k);
      text(g, "PAYMENT DETAILS", L, py, 13 * k, { weight: 700, color: MAT.soft });
      text(g, str(p.payment, `Bank transfer to ${str(from.name)} · Account ending 4417`), L, py + 26 * k, 15 * k, { color: MAT.soft, maxW: R - L });
      text(g, str(p.note, "Thank you for your business."), L, py + 52 * k, 15 * k, { color: MAT.soft, maxW: R - L });
    },
  };
}

function statement(p: Record<string, any>, d: number, accent: string): Drawn {
  const cur = str(p.currency, "₦");
  const rows = arr<any>(p.rows).slice(0, 10);
  const list = rows.length
    ? rows
    : [
        { date: "03 Nov", desc: "POS PURCHASE - SAMPLE STORE", debit: 12450 },
        { date: "05 Nov", desc: "TRANSFER FROM CLIENT LTD", credit: 450000 },
        { date: "09 Nov", desc: "NEPA BILL PAYMENT", debit: 18200 },
        { date: "14 Nov", desc: "TRANSFER FROM RETAIL CUSTOMER", credit: 86000 },
      ];
  const marks = markTimes(p, list.length, d);
  return {
    aspect: 0.62 + list.length * 0.062,
    draw(g, w, h, t) {
      const k = w / 900;
      g.fillStyle = MAT.paper;
      g.fillRect(0, 0, w, h);
      const L = 56 * k;
      const R = w - 56 * k;
      // a neutral, made-up bank: never a real bank's name or colours
      g.fillStyle = MAT.ink;
      g.beginPath();
      g.arc(L + 22 * k, 74 * k, 22 * k, 0, Math.PI * 2);
      g.fill();
      D.icon(g, "landmark", L + 22 * k, 74 * k, 24 * k, "#FFFFFF", 1, 2);
      text(g, str(p.bank, "Sample Bank"), L + 58 * k, 82 * k, 26 * k, { weight: 700 });
      text(g, "Account statement", R, 82 * k, 22 * k, { weight: 600, align: "right", color: MAT.soft });
      let y = 150 * k;
      text(g, str(p.holder, "Your Business Ltd"), L, y, 18 * k, { weight: 600 });
      text(g, `Account ${str(p.account, "•••• 4417")}`, L, y + 26 * k, 15 * k, { color: MAT.soft });
      text(g, str(p.period, "1 – 30 November 2026"), R, y, 16 * k, { align: "right", color: MAT.soft });
      y = 222 * k;
      g.fillStyle = "#F1EFEA";
      g.fillRect(L, y, R - L, 36 * k);
      const cD = L + 14 * k, cX = L + 110 * k, cDr = R - 300 * k, cCr = R - 160 * k, cB = R - 14 * k;
      for (const [s0, x, al] of [["DATE", cD, "left"], ["DESCRIPTION", cX, "left"], ["DEBIT", cDr, "right"], ["CREDIT", cCr, "right"], ["BALANCE", cB, "right"]] as const)
        text(g, s0, x, y + 24 * k, 12.5 * k, { weight: 700, color: MAT.soft, align: al as CanvasTextAlign });
      y += 36 * k;
      let bal = numOf(p.opening ?? 240000);
      list.forEach((r, i) => {
        const debit = r.debit !== undefined ? numOf(r.debit) : 0;
        const credit = r.credit !== undefined ? numOf(r.credit) : 0;
        bal = r.balance !== undefined ? numOf(r.balance) : bal - debit + credit;
        const ry = y + 34 * k;
        const m = marks.get(i);
        if (m?.label !== undefined || (m && p.highlightMarked)) {
          const q = clamp((t - m.at) / 0.3);
          if (q > 0) {
            g.save();
            g.globalAlpha *= 0.16 * q;
            g.fillStyle = accent;
            g.fillRect(L, y + 4 * k, (R - L) * q, 46 * k);
            g.restore();
          }
        }
        text(g, str(r.date), cD, ry, 15 * k, { color: MAT.soft });
        text(g, str(r.desc ?? r.description, "Transaction").toUpperCase(), cX, ry, 15 * k, { maxW: cDr - cX - 120 * k });
        if (debit) text(g, money(debit, ""), cDr, ry, 15 * k, { align: "right" });
        if (credit) text(g, money(credit, ""), cCr, ry, 15 * k, { align: "right", weight: 600 });
        text(g, money(bal, ""), cB, ry, 15 * k, { align: "right", color: MAT.soft });
        if (m) tick(g, R + 28 * k, ry - 6 * k, 30 * k, t, m.at, MAT.pen);
        y += 50 * k;
        g.fillStyle = MAT.rule;
        g.fillRect(L, y, R - L, 1 * k);
      });
      text(g, `Closing balance  ${money(bal, cur)}`, R, y + 44 * k, 18 * k, { weight: 700, align: "right" });
    },
  };
}

// ---------------------------------------------------------------- screens: spreadsheet, chat, alert

function sheet(p: Record<string, any>, d: number, accent: string): Drawn {
  const cols = arr<string>(p.columns).slice(0, 6);
  const head = cols.length ? cols : ["Date", "Customer", "Invoice", "Amount", "VAT"];
  const rows = arr<any[]>(p.rows).slice(0, 14);
  const data = rows.length
    ? rows
    : [
        ["01/11", "Adaeze Pharmacy", "INV-0141", "124,500.00", "9,337.50"],
        ["03/11", "Lekki Foods", "INV-0142", "86,000.00", "6,450.00"],
        ["06/11", "Bode & Sons", "INV-0143", "212,750.00", "15,956.25"],
        ["09/11", "Kemi Styles", "INV-0144", "45,300.00", "3,397.50"],
        ["12/11", "Nnamdi Motors", "INV-0145", "318,000.00", "23,850.00"],
        ["15/11", "Grace Bakery", "INV-0146", "27,900.00", "2,092.50"],
      ];
  const fill = Number.isInteger(p.fill) ? Number(p.fill) : -1;
  const fillAt = Number(p.fillAt ?? 0.9);
  const err = p.error && typeof p.error === "object" ? p.error : null;
  return {
    aspect: Number(p.aspect) > 0.3 ? Number(p.aspect) : 0.62,
    draw(g, w, h, t) {
      const k = w / 1200;
      g.fillStyle = "#FFFFFF";
      g.fillRect(0, 0, w, h);
      // title bar with the file's name
      const tb = 46 * k;
      g.fillStyle = "#E9EAEC";
      g.fillRect(0, 0, w, tb);
      ["#EC6A5E", "#F4BF4F", "#61C554"].forEach((c, i) => {
        g.fillStyle = c;
        g.beginPath();
        g.arc(24 * k + i * 22 * k, tb / 2, 7 * k, 0, Math.PI * 2);
        g.fill();
      });
      text(g, str(p.file, "VAT schedule – November (final) (2).xlsx"), w / 2, tb / 2 + 7 * k, 18 * k, { weight: 600, color: "#3C3F44", align: "center", maxW: w * 0.6 });
      // formula bar
      const fb = tb + 50 * k;
      g.fillStyle = "#F7F7F8";
      g.fillRect(0, tb, w, 50 * k);
      g.fillStyle = MAT.sheetGrid;
      g.fillRect(0, fb - 1 * k, w, 1 * k);
      const colW = (w - 64 * k) / head.length;
      const rowH = 40 * k;
      const top = fb + rowH; // first data row (row 2) starts after the header row
      const filled = fill >= 0 ? clamp(Math.floor((t - fillAt) / 0.22) + 1, 0, data.length) : data.length;
      const sel = fill >= 0 && filled > 0 && filled <= data.length ? { r: Math.min(filled, data.length) - 1, c: fill } : err ? { r: Number(err.row), c: Number(err.col) } : { r: 0, c: 0 };
      const ref = `${String.fromCharCode(65 + sel.c)}${sel.r + 3}`;
      text(g, ref, 20 * k, tb + 33 * k, 17 * k, { color: "#3C3F44" });
      text(g, "fx", 110 * k, tb + 33 * k, 17 * k, { color: MAT.soft, role: "body", weight: 600 });
      const formula = fill >= 0 && sel.c === fill ? `=${String.fromCharCode(64 + fill)}${sel.r + 3}*7.5%` : String(data[sel.r]?.[sel.c] ?? "");
      text(g, formula, 150 * k, tb + 33 * k, 17 * k, { color: "#3C3F44", maxW: w - 170 * k });
      // column letters
      g.fillStyle = MAT.sheetHead;
      g.fillRect(0, fb, w, 32 * k);
      g.fillRect(0, fb, 64 * k, h);
      for (let c = 0; c < head.length; c++) text(g, String.fromCharCode(65 + c), 64 * k + colW * (c + 0.5), fb + 23 * k, 15 * k, { color: MAT.soft, align: "center" });
      const gy = fb + 32 * k;
      const nRows = Math.floor((h - gy - 44 * k) / rowH);
      // grid
      g.fillStyle = MAT.sheetGrid;
      for (let r = 0; r <= nRows; r++) g.fillRect(0, gy + r * rowH, w, 1 * k);
      for (let c = 0; c <= head.length; c++) g.fillRect(64 * k + colW * c, fb, 1 * k, gy - fb + nRows * rowH);
      for (let r = 0; r < nRows; r++) text(g, String(r + 1), 32 * k, gy + r * rowH + 27 * k, 15 * k, { color: MAT.soft, align: "center" });
      // header row (row 1) and the data (from row 2; row 2 left as a gap the way real schedules often are)
      head.forEach((hname, c) => text(g, hname, 64 * k + colW * c + 12 * k, gy + 27 * k, 17 * k, { weight: 700, color: "#202124", maxW: colW - 20 * k }));
      data.forEach((row, r) => {
        const y = gy + (r + 2) * rowH + 27 * k;
        if (r + 2 >= nRows) return;
        row.slice(0, head.length).forEach((v, c) => {
          if (c === fill && r >= filled) return;
          const isErr = err && Number(err.row) === r && Number(err.col) === c;
          const val = isErr ? str(err.text, "#REF!") : String(v ?? "");
          const right = /^[-₦$€£]?[\d,]+(\.\d+)?%?$/.test(val.replace(/\s/g, ""));
          text(g, val, right ? 64 * k + colW * (c + 1) - 12 * k : 64 * k + colW * c + 12 * k, y, 16 * k, { color: isErr ? MAT.sheetErr : "#202124", align: right ? "right" : "left", weight: isErr ? 700 : 400, maxW: colW - 20 * k });
          if (isErr) {
            g.fillStyle = "#2E7D32";
            g.beginPath();
            g.moveTo(64 * k + colW * c + 1 * k, y - 27 * k + 1 * k);
            g.lineTo(64 * k + colW * c + 11 * k, y - 27 * k + 1 * k);
            g.lineTo(64 * k + colW * c + 1 * k, y - 27 * k + 11 * k);
            g.fill();
          }
        });
      });
      // the selected cell
      const sx = 64 * k + colW * sel.c;
      const sy = gy + (sel.r + 2) * rowH;
      if (sel.r + 2 < nRows) {
        g.strokeStyle = MAT.sheetSel;
        g.lineWidth = 2.5 * k;
        g.strokeRect(sx, sy, colW, rowH);
        g.fillStyle = MAT.sheetSel;
        g.fillRect(sx + colW - 4 * k, sy + rowH - 4 * k, 8 * k, 8 * k);
      }
      // a marked column, in the look's accent
      if (Number.isInteger(p.markColumn)) {
        const q = spCalm(t - Number(p.markAt ?? 1.4), 0.5);
        if (q > 0.01) {
          g.save();
          g.globalAlpha *= 0.14 * q;
          g.fillStyle = accent;
          g.fillRect(64 * k + colW * Number(p.markColumn), gy, colW, (Math.min(nRows, data.length + 2) * rowH) * q);
          g.restore();
        }
      }
      // sheet tabs
      g.fillStyle = "#F3F4F6";
      g.fillRect(0, h - 44 * k, w, 44 * k);
      const tabs = arr<string>(p.tabs).length ? arr<string>(p.tabs) : ["Sheet1", "VAT", "WHT (old)"];
      let tx = 90 * k;
      tabs.slice(0, 4).forEach((tn, i) => {
        D.setFont(g, i === 0 ? 600 : 400, 15 * k);
        const tw = g.measureText(tn).width + 36 * k;
        if (i === 0) {
          g.fillStyle = "#FFFFFF";
          g.fillRect(tx, h - 44 * k, tw, 40 * k);
          g.fillStyle = MAT.sheetSel;
          g.fillRect(tx, h - 6 * k, tw, 3 * k);
        }
        text(g, tn, tx + tw / 2, h - 16 * k, 15 * k, { weight: i === 0 ? 600 : 400, color: i === 0 ? MAT.sheetSel : MAT.soft, align: "center" });
        tx += tw + 6 * k;
      });
    },
  };
}

/** A phone's status bar. */
function statusBar(g: Ctx, w: number, k: number, color: string, time: string) {
  text(g, time, 70 * k, 52 * k, 26 * k, { weight: 600, color, align: "center" });
  g.fillStyle = color;
  // signal bars, wifi-free battery
  for (let i = 0; i < 4; i++) g.fillRect(w - 150 * k + i * 9 * k, 46 * k - (6 + i * 4) * k, 6 * k, (6 + i * 4) * k);
  g.strokeStyle = color;
  g.lineWidth = 2 * k;
  D.rrect(g, w - 100 * k, 30 * k, 44 * k, 20 * k, 5 * k);
  g.stroke();
  g.fillRect(w - 96 * k, 34 * k, 30 * k, 12 * k);
  g.fillRect(w - 54 * k, 36 * k, 3 * k, 8 * k);
}

function chat(p: Record<string, any>, d: number, accent: string): Drawn {
  const msgs = arr<any>(p.messages).slice(0, 8);
  const list = msgs.length ? msgs : [{ from: "them", text: "Good morning. Please send the VAT schedule for November." }, { from: "them", text: "The deadline is the 21st." }];
  const n = list.length;
  const start = Number(p.startAt ?? 0.5);
  const step = Math.min(1.1, Math.max(0.45, (d - start - 0.8) / n));
  const at = list.map((m, i) => Number(m.at ?? start + i * step));
  return {
    aspect: 2.16,
    draw(g, w, h, t) {
      const k = w / 590;
      g.fillStyle = MAT.chatBg;
      g.fillRect(0, 0, w, h);
      // faint wallpaper dots
      const r = rng(11);
      g.fillStyle = "rgba(0,0,0,0.035)";
      for (let i = 0; i < 120; i++) {
        g.beginPath();
        g.arc(r() * w, r() * h, (2 + r() * 4) * k, 0, Math.PI * 2);
        g.fill();
      }
      // header
      const hh = 170 * k;
      g.fillStyle = "#F7F7F7";
      g.fillRect(0, 0, w, hh);
      g.fillStyle = "rgba(0,0,0,0.08)";
      g.fillRect(0, hh, w, 1.5 * k);
      statusBar(g, w, k, "#111", str(p.time, "9:41"));
      g.save();
      g.translate(34 * k, 122 * k);
      g.scale(-1, 1);
      D.icon(g, "chevron-right", 0, 0, 34 * k, "#3478F6", 1, 2.4);
      g.restore();
      const name = str(p.name, "Mr Okafor (Accountant)");
      const initials = name
        .replace(/\(.*\)/, "")
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((x) => x[0] ?? "")
        .join("")
        .toUpperCase();
      g.fillStyle = "#B9C3CF";
      g.beginPath();
      g.arc(92 * k, 122 * k, 26 * k, 0, Math.PI * 2);
      g.fill();
      text(g, initials, 92 * k, 131 * k, 22 * k, { weight: 600, color: "#FFFFFF", align: "center" });
      text(g, name, 132 * k, 117 * k, 24 * k, { weight: 600, color: "#111", maxW: w - 180 * k });
      text(g, str(p.status, "online"), 132 * k, 143 * k, 17 * k, { color: MAT.soft });
      // the input bar
      const ib = h - 110 * k;
      g.fillStyle = "#F7F7F7";
      g.fillRect(0, ib, w, h - ib);
      g.fillStyle = "#FFFFFF";
      D.rrect(g, 70 * k, ib + 18 * k, w - 150 * k, 50 * k, 25 * k);
      g.fill();
      text(g, "Message", 96 * k, ib + 51 * k, 20 * k, { color: "#A0A3A8" });
      // the messages, newest at the bottom, each arriving at its time (with typing dots before theirs)
      D.setFont(g, 400, 22 * k);
      const maxW = w * 0.72;
      const bubbles = list.map((m) => {
        const words = String(m.text ?? "").split(/\s+/);
        const lines: string[] = [];
        let cur = "";
        for (const wd of words) {
          const tr = cur ? `${cur} ${wd}` : wd;
          if (g.measureText(tr).width > maxW - 40 * k && cur) {
            lines.push(cur);
            cur = wd;
          } else cur = tr;
        }
        if (cur) lines.push(cur);
        return { lines, me: m.from === "me" || m.from === "user", time: str(m.time, "9:4" + Math.min(9, 1 + lines.length)) };
      });
      // newest at the bottom, the way chats sit; align "top" stacks them under the header instead (for a photo where
      // a hand covers the bottom of the screen)
      const fromTop = p.align === "top";
      const heights = bubbles.map((b) => b.lines.length * 30 * k + 34 * k);
      let y = ib - 24 * k;
      if (fromTop) {
        y = hh + 24 * k;
        for (let i = 0; i < n; i++) {
          const typing = !bubbles[i].me && t >= at[i] - 0.7 && t < at[i];
          if (t >= at[i]) y += heights[i] + 14 * k;
          else if (typing) y += 50 * k + 14 * k;
        }
      }
      for (let i = n - 1; i >= 0; i--) {
        const b = bubbles[i];
        const shown = t >= at[i];
        const typing = !b.me && t >= at[i] - 0.7 && t < at[i];
        if (!shown && !typing) continue;
        if (typing) {
          const bw = 92 * k, bh = 50 * k;
          g.fillStyle = MAT.them;
          D.rrect(g, 18 * k, y - bh, bw, bh, 22 * k);
          g.fill();
          for (let j = 0; j < 3; j++) {
            const ph = Math.sin((t * 2 * Math.PI) / 0.9 - j * 0.9) * 0.5 + 0.5;
            g.fillStyle = `rgba(0,0,0,${0.25 + 0.35 * ph})`;
            g.beginPath();
            g.arc(18 * k + 28 * k + j * 18 * k, y - bh / 2 - ph * 3 * k, 5.5 * k, 0, Math.PI * 2);
            g.fill();
          }
          y -= bh + 14 * k;
          continue;
        }
        const q = spCalm(t - at[i], 0.35);
        D.setFont(g, 400, 22 * k);
        const tw = Math.max(...b.lines.map((l) => g.measureText(l).width));
        const bw = Math.min(maxW, tw + 40 * k + 70 * k);
        const bh = b.lines.length * 30 * k + 34 * k;
        const bx = b.me ? w - 18 * k - bw : 18 * k;
        g.save();
        g.globalAlpha *= clamp(q * 1.5);
        g.translate(0, (1 - q) * 14 * k);
        g.shadowColor = "rgba(0,0,0,0.12)";
        g.shadowBlur = 2 * k;
        g.shadowOffsetY = 1 * k;
        g.fillStyle = b.me ? MAT.me : MAT.them;
        D.rrect(g, bx, y - bh, bw, bh, 18 * k);
        g.fill();
        g.shadowColor = "transparent";
        b.lines.forEach((l, j) => text(g, l, bx + 18 * k, y - bh + 34 * k + j * 30 * k, 22 * k, { color: "#111" }));
        text(g, b.time, bx + bw - (b.me ? 46 : 14) * k, y - 12 * k, 15 * k, { color: MAT.soft, align: "right" });
        if (b.me) {
          g.strokeStyle = t > at[i] + 0.8 ? MAT.read : MAT.soft;
          g.lineWidth = 2 * k;
          for (const off of [0, 7]) {
            g.beginPath();
            g.moveTo(bx + bw - 38 * k + off * k, y - 19 * k);
            g.lineTo(bx + bw - 33 * k + off * k, y - 14 * k);
            g.lineTo(bx + bw - 24 * k + off * k, y - 25 * k);
            g.stroke();
          }
        }
        g.restore();
        y -= bh + 14 * k;
        if (y < hh + 20 * k) break;
      }
    },
  };
}

function alert(p: Record<string, any>, d: number): Drawn {
  const notes = arr<any>(p.notifications).length ? arr<any>(p.notifications).slice(0, 3) : [{ from: str(p.from, "Sample Bank"), lines: arr<string>(p.lines).length ? arr<string>(p.lines) : ["Credit Alert", "Amt: ₦450,000.00", "Desc: TRF FROM CLIENT LTD", "Bal: ₦1,284,650.00"] }];
  const at = notes.map((nt, i) => Number(nt.at ?? Number(p.at ?? 0.6) + i * 1.2));
  return {
    aspect: 2.16,
    draw(g, w, h, t) {
      const k = w / 590;
      const bg = g.createLinearGradient(0, 0, w * 0.4, h);
      bg.addColorStop(0, "#2B3A55");
      bg.addColorStop(0.55, "#1C2436");
      bg.addColorStop(1, "#0E121B");
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      statusBar(g, w, k, "#FFFFFF", "");
      text(g, str(p.date, "Monday 21 December"), w / 2, 190 * k, 26 * k, { weight: 500, color: "rgba(255,255,255,0.85)", align: "center" });
      text(g, str(p.time, "9:41"), w / 2, 330 * k, 150 * k, { weight: 600, color: "#FFFFFF", align: "center", role: "display" });
      let y = 420 * k;
      notes.forEach((nt, i) => {
        const q = spCalm(t - at[i], 0.45);
        if (q <= 0.01) return;
        const lines = arr<string>(nt.lines).slice(0, 5);
        const bh = 96 * k + lines.length * 30 * k;
        g.save();
        g.globalAlpha *= clamp(q * 1.6);
        g.translate(0, (1 - q) * -60 * k);
        g.fillStyle = "rgba(245,245,247,0.9)";
        D.rrect(g, 22 * k, y, w - 44 * k, bh, 30 * k);
        g.fill();
        g.fillStyle = "#1C1C1E";
        D.rrect(g, 44 * k, y + 24 * k, 50 * k, 50 * k, 12 * k);
        g.fill();
        D.icon(g, "message-square", 69 * k, y + 49 * k, 28 * k, "#FFFFFF", 1, 2);
        text(g, str(nt.from, "Sample Bank"), 112 * k, y + 50 * k, 22 * k, { weight: 700, color: "#111", maxW: w * 0.55 });
        text(g, str(nt.when, "now"), w - 48 * k, y + 50 * k, 18 * k, { color: MAT.soft, align: "right" });
        lines.forEach((l, j) => text(g, l, 112 * k, y + 86 * k + j * 30 * k, 21 * k, { color: "#222", weight: j === 0 ? 600 : 400, maxW: w - 160 * k }));
        g.restore();
        y += (bh + 16 * k) * q;
      });
    },
  };
}

function drawnFor(kind: Kind, p: Record<string, any>, d: number, accent: string): Drawn {
  switch (kind) {
    case "invoice":
      return invoice(p, d, accent);
    case "statement":
      return statement(p, d, accent);
    case "sheet":
      return sheet(p, d, accent);
    case "chat":
      return chat(p, d, accent);
    case "alert":
      return alert(p, d);
    default:
      return receipt(p, d, accent);
  }
}

// ---------------------------------------------------------------- finding a screen in a photo

type Found = { quad: Quad; mask: OffscreenCanvas } | null;
const found = new Map<string, Found>();

/**
 * The blank screen in a photo of a phone, laptop or monitor: the largest flat area of one colour that doesn't touch
 * the photo's edge and is nearly four-sided. Its four corners come from its outline; the mask keeps the screen's
 * own shape, so a thumb or finger over the screen stays in front of whatever is shown on it.
 */
export function findScreen(img: CanvasImageSource & { width: number; height: number }, key: string, seed?: [number, number]): Found {
  const ck = `${key}|${seed?.join(",") ?? ""}`;
  if (found.has(ck)) return found.get(ck)!;
  const S = 512;
  const sc = S / Math.max(img.width, img.height);
  const W = Math.max(8, Math.round(img.width * sc));
  const H = Math.max(8, Math.round(img.height * sc));
  const cv = new OffscreenCanvas(W, H);
  const g = cv.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, W, H);
  const px = g.getImageData(0, 0, W, H).data;
  const N = W * H;
  const diff = (a: number, b: number) => Math.max(Math.abs(px[a * 4] - px[b * 4]), Math.abs(px[a * 4 + 1] - px[b * 4 + 1]), Math.abs(px[a * 4 + 2] - px[b * 4 + 2]));
  const comp = new Int32Array(N).fill(-1);
  const stats: { size: number; edge: number; seedHit: boolean }[] = [];
  const queue = new Int32Array(N);
  const seedIdx = seed ? Math.round(clamp(seed[1]) * (H - 1)) * W + Math.round(clamp(seed[0]) * (W - 1)) : -1;
  for (let i = 0; i < N; i++) {
    if (comp[i] >= 0) continue;
    const id = stats.length;
    let qh = 0, qt = 0, size = 0, edge = 0;
    let seedHit = false;
    comp[i] = id;
    queue[qt++] = i;
    while (qh < qt) {
      const a = queue[qh++];
      size++;
      if (a === seedIdx) seedHit = true;
      const x = a % W, y = (a / W) | 0;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) edge++;
      const nb = [x > 0 ? a - 1 : -1, x < W - 1 ? a + 1 : -1, y > 0 ? a - W : -1, y < H - 1 ? a + W : -1];
      for (const b of nb) if (b >= 0 && comp[b] < 0 && diff(a, b) <= 6 && diff(i, b) <= 34) {
        comp[b] = id;
        queue[qt++] = b;
      }
    }
    stats.push({ size, edge, seedHit });
  }
  // candidates: big, clear of the photo's edge; the one with the seed wins, else the biggest that is four-sided
  const order = stats.map((s0, id) => ({ id, ...s0 })).filter((s0) => s0.size > N * 0.012 && s0.edge < s0.size * 0.01);
  order.sort((a, b) => Number(b.seedHit) - Number(a.seedHit) || b.size - a.size);
  let best: { quad: Quad; id: number } | null = null;
  for (const cand of order.slice(0, 8)) {
    const pts: [number, number][] = [];
    for (let a = 0; a < N; a++) {
      if (comp[a] !== cand.id) continue;
      const x = a % W, y = (a / W) | 0;
      if (comp[a - 1] !== cand.id || comp[a + 1] !== cand.id || comp[a - W] !== cand.id || comp[a + W] !== cand.id) pts.push([x + 0.5, y + 0.5]);
    }
    const hull = convexHull(pts);
    const quad = quadOf(hull);
    if (!quad) continue;
    const area = polyArea(quad);
    if (cand.size / Math.max(1, area) < 0.72 && !cand.seedHit) continue;
    best = { quad, id: cand.id };
    break;
  }
  if (!best) {
    found.set(ck, null);
    return null;
  }
  // the mask: the screen and any small holes in it (glare, specks); a finger reaching in from outside stays out
  const inside = new Uint8Array(N);
  for (let a = 0; a < N; a++) if (comp[a] === best.id) inside[a] = 1;
  const outside = new Uint8Array(N);
  let qh = 0, qt = 0;
  for (let x = 0; x < W; x++) for (const y of [0, H - 1]) if (!inside[y * W + x] && !outside[y * W + x]) (outside[y * W + x] = 1), (queue[qt++] = y * W + x);
  for (let y = 0; y < H; y++) for (const x of [0, W - 1]) if (!inside[y * W + x] && !outside[y * W + x]) (outside[y * W + x] = 1), (queue[qt++] = y * W + x);
  // a hole counts as outside only if it is big (a finger, the hand) — small enclosed specks join the screen
  while (qh < qt) {
    const a = queue[qh++];
    const x = a % W, y = (a / W) | 0;
    for (const b of [x > 0 ? a - 1 : -1, x < W - 1 ? a + 1 : -1, y > 0 ? a - W : -1, y < H - 1 ? a + W : -1]) if (b >= 0 && !inside[b] && !outside[b]) (outside[b] = 1), (queue[qt++] = b);
  }
  const mask = new OffscreenCanvas(W, H);
  const mg = mask.getContext("2d")!;
  const md = mg.createImageData(W, H);
  for (let a = 0; a < N; a++) {
    // grow the screen by a pixel so no sliver of the blank screen shows at its edge
    const x = a % W, y = (a / W) | 0;
    const on = !outside[a] || (x > 0 && !outside[a - 1]) || (x < W - 1 && !outside[a + 1]) || (y > 0 && !outside[a - W]) || (y < H - 1 && !outside[a + W]);
    if (on) md.data[a * 4 + 3] = 255;
  }
  mg.putImageData(md, 0, 0);
  // corners in fractions of the photo, pushed out a little so the picture reaches the rounded corners
  const cx = best.quad.reduce((a, q) => a + q[0], 0) / 4;
  const cy = best.quad.reduce((a, q) => a + q[1], 0) / 4;
  const quad = best.quad.map(([x, y]) => [(cx + (x - cx) * 1.03) / W, (cy + (y - cy) * 1.03) / H]) as Quad;
  const out = { quad, mask };
  found.set(ck, out);
  return out;
}

function convexHull(pts: [number, number][]): [number, number][] {
  if (pts.length < 3) return pts;
  const ps = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [];
  for (const p of ps) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop();
    lo.push(p);
  }
  const up: [number, number][] = [];
  for (let i = ps.length - 1; i >= 0; i--) {
    const p = ps[i];
    while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop();
    up.push(p);
  }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

/** The four hull points that make the biggest quadrilateral: the hull's diameter, then the farthest point each side. */
function quadOf(h: [number, number][]): Quad | null {
  if (h.length < 4) return null;
  let a = 0, c = 0, best = -1;
  for (let i = 0; i < h.length; i++)
    for (let j = i + 1; j < h.length; j++) {
      const dd = (h[i][0] - h[j][0]) ** 2 + (h[i][1] - h[j][1]) ** 2;
      if (dd > best) (best = dd), (a = i), (c = j);
    }
  const [ax, ay] = h[a], [cx, cy] = h[c];
  let b = -1, dpos = 0, dd2 = -1, dneg = 0;
  h.forEach(([x, y], i) => {
    const s0 = (cx - ax) * (y - ay) - (cy - ay) * (x - ax);
    if (s0 > dpos) (dpos = s0), (b = i);
    if (s0 < dneg) (dneg = s0), (dd2 = i);
  });
  if (b < 0 || dd2 < 0) return null;
  const four = [h[a], h[b], h[c], h[dd2]];
  const mx = four.reduce((s0, p) => s0 + p[0], 0) / 4;
  const my = four.reduce((s0, p) => s0 + p[1], 0) / 4;
  four.sort((p, q) => Math.atan2(p[1] - my, p[0] - mx) - Math.atan2(q[1] - my, q[0] - mx));
  let first = 0;
  four.forEach((p, i) => p[0] + p[1] < four[first][0] + four[first][1] && (first = i));
  return [0, 1, 2, 3].map((i) => four[(first + i) % 4]) as Quad;
}

function polyArea(q: [number, number][]): number {
  let s0 = 0;
  for (let i = 0; i < q.length; i++) {
    const [x1, y1] = q[i], [x2, y2] = q[(i + 1) % q.length];
    s0 += x1 * y2 - x2 * y1;
  }
  return Math.abs(s0) / 2;
}

// ---------------------------------------------------------------- the template

const PAPER_KINDS: Kind[] = ["receipt", "invoice", "statement"];
const PHONE_KINDS: Kind[] = ["chat", "alert"];

/** Wood-desk surface under paper props: soft grain and a vignette, the same in every look. */
function desk(c: SceneCtx, ctx: Ctx) {
  const { s } = c;
  const g = ctx.createLinearGradient(0, 0, s.W * 0.3, s.H);
  g.addColorStop(0, MAT.deskA);
  g.addColorStop(1, MAT.deskB);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s.W, s.H);
  const r = rng(5);
  ctx.save();
  ctx.globalAlpha = 0.09;
  ctx.strokeStyle = "#5A3E22";
  for (let i = 0; i < 46; i++) {
    const y = r() * s.H;
    ctx.lineWidth = (0.6 + r() * 2.4) * s.u;
    ctx.beginPath();
    ctx.moveTo(-10, y);
    ctx.bezierCurveTo(s.W * 0.3, y + (r() - 0.5) * 40 * s.u, s.W * 0.7, y + (r() - 0.5) * 40 * s.u, s.W + 10, y + (r() - 0.5) * 30 * s.u);
    ctx.stroke();
  }
  ctx.restore();
  const v = ctx.createRadialGradient(s.W / 2, s.H / 2, Math.min(s.W, s.H) * 0.3, s.W / 2, s.H / 2, Math.max(s.W, s.H) * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.32)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, s.W, s.H);
}

/** A phone body with its screen at `scr`; returns the screen box. */
function phoneBody(ctx: Ctx, box: Box, u: number): Box {
  const r = box.w * 0.15;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 50 * u;
  ctx.shadowOffsetY = 24 * u;
  const g = ctx.createLinearGradient(box.x, 0, box.x + box.w, 0);
  g.addColorStop(0, MAT.rim);
  g.addColorStop(0.5, "#1B1C1F");
  g.addColorStop(1, MAT.rim);
  ctx.fillStyle = g;
  D.rrect(ctx, box.x, box.y, box.w, box.h, r);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = MAT.phone;
  const b = box.w * 0.028;
  D.rrect(ctx, box.x + b * 0.45, box.y + b * 0.45, box.w - b * 0.9, box.h - b * 0.9, r - b * 0.45);
  ctx.fill();
  // side buttons
  ctx.fillStyle = MAT.rim;
  ctx.fillRect(box.x - 3 * u, box.y + box.h * 0.2, 4 * u, box.h * 0.06);
  ctx.fillRect(box.x - 3 * u, box.y + box.h * 0.29, 4 * u, box.h * 0.06);
  ctx.fillRect(box.x + box.w - 1 * u, box.y + box.h * 0.25, 4 * u, box.h * 0.1);
  return { x: box.x + b * 1.6, y: box.y + b * 1.6, w: box.w - b * 3.2, h: box.h - b * 3.2 };
}

function island(ctx: Ctx, scr: Box) {
  ctx.fillStyle = "#000";
  const iw = scr.w * 0.3, ih = scr.w * 0.085;
  D.rrect(ctx, scr.x + (scr.w - iw) / 2, scr.y + scr.w * 0.035, iw, ih, ih / 2);
  ctx.fill();
}

/** A screen's content: a real screenshot when there is one (scrolling down if it is tall), otherwise the drawn prop. */
function screenContent(c: SceneCtx, g: Ctx, w: number, h: number, drawn: Drawn, shot: ReturnType<SceneCtx["image"]>) {
  const { p, t, d } = c;
  if (shot) {
    const sc = w / shot.width;
    const ih = shot.height * sc;
    let oy = 0;
    if (ih > h && p.scroll !== false) oy = (ih - h) * ease.inOutCubic(clamp((t - 0.8) / Math.max(0.5, d - 1.8)));
    g.fillStyle = "#FFF";
    g.fillRect(0, 0, w, h);
    g.drawImage(shot, 0, -oy, w, ih);
    return;
  }
  drawn.draw(g, w, h, t);
}

export const prop: Template = (c) => {
  const { ctx, s, p, t, d, pal } = c;
  const u = s.u;
  const kind: Kind = (PROP_KINDS as readonly string[]).includes(p.kind) ? p.kind : "receipt";
  const drawn = drawnFor(kind, p, d, pal.accent);
  const shot = p.screenshot ? c.image(p.screenshot) : null;
  if (p.screenshot && !shot) c.warn(`Scene "${c.scene.id}": screenshot "${str(p.screenshot)}" isn't uploaded yet.`);
  const photo = p.photo ? c.image(p.photo) : null;
  if (p.photo && !photo) c.warn(`Scene "${c.scene.id}": photo "${str(p.photo)}" isn't uploaded yet.`);
  const hasHead = !!(p.title || p.kicker || p.sub);
  const enter = spCalm(t - 0.05, 0.75);

  // ---- on a real photo of a device: the photo fills the frame and the prop (or screenshot) sits on its screen
  if (photo && !PAPER_KINDS.includes(kind)) {
    const manual = Array.isArray(p.screen) && p.screen.length === 4 && p.screen.every((q: any) => Array.isArray(q) && q.length === 2) ? (p.screen as Quad) : null;
    const hit = manual ? { quad: manual, mask: null as OffscreenCanvas | null } : findScreen(photo, str(p.photo), Array.isArray(p.seed) ? (p.seed as [number, number]) : undefined);
    const zoom = 1 + 0.06 * ease.inOutCubic(clamp(t / Math.max(1, d)));
    const cover = Math.max(s.W / photo.width, s.H / photo.height);
    const fx = hit ? hit.quad.reduce((a, q) => a + q[0], 0) / 4 : 0.5;
    const fy = hit ? hit.quad.reduce((a, q) => a + q[1], 0) / 4 : 0.5;
    // the device must fit: when cropping the photo to fill the frame would cut the screen off (a landscape photo
    // in 9:16), the photo sits whole as a framed print over a blurred, darkened copy of itself
    const bw = hit ? (Math.max(...hit.quad.map((q) => q[0])) - Math.min(...hit.quad.map((q) => q[0]))) * photo.width : 0;
    const bh = hit ? (Math.max(...hit.quad.map((q) => q[1])) - Math.min(...hit.quad.map((q) => q[1]))) * photo.height : 0;
    const framed = p.fit === "frame" || (p.fit !== "cover" && hit && (bw * cover * 1.06 > s.W * 0.98 || bh * cover * 1.06 > s.H * 0.96));
    let base = cover;
    let px: number, py: number, pw: number, ph: number;
    if (framed) {
      ctx.save();
      ctx.filter = `blur(${Math.round(36 * u)}px) brightness(0.55)`;
      ctx.drawImage(photo, (s.W - photo.width * cover * 1.1) / 2, (s.H - photo.height * cover * 1.1) / 2, photo.width * cover * 1.1, photo.height * cover * 1.1);
      ctx.restore();
      const room = hasHead && !s.landscape ? 0.62 : 0.86;
      base = Math.min((s.W * 0.9) / photo.width, (s.H * room) / photo.height);
      pw = photo.width * base * zoom;
      ph = photo.height * base * zoom;
      px = (s.W - pw) / 2;
      py = hasHead && !s.landscape ? s.H - s.safe.y - ph - 40 * u : (s.H - ph) / 2;
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = 60 * u;
      ctx.shadowOffsetY = 26 * u;
      D.rrect(ctx, px, py, pw, ph, 18 * u);
      ctx.fillStyle = "#000";
      ctx.fill();
      ctx.restore();
      ctx.save();
      D.rrect(ctx, px, py, pw, ph, 18 * u);
      ctx.clip();
      ctx.drawImage(photo, px, py, pw, ph);
      ctx.restore();
    } else {
      pw = photo.width * base * zoom;
      ph = photo.height * base * zoom;
      // centred on the screen from the first frame, the photo still covering the frame, pushing in slowly
      px = clamp(s.W / 2 - fx * pw, s.W - pw, 0);
      py = clamp(s.H / 2 - fy * ph, s.H - ph, 0);
      ctx.drawImage(photo, px, py, pw, ph);
    }
    if (!hit) {
      c.warn(`Scene "${c.scene.id}": couldn't find the screen in the photo; give props.screen as four [x, y] corners (fractions of the photo: top-left, top-right, bottom-right, bottom-left).`);
    } else {
      const q = hit.quad.map(([x, y]) => [px + x * pw, py + y * ph]) as Quad;
      const qw = (Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) + Math.hypot(q[2][0] - q[3][0], q[2][1] - q[3][1])) / 2;
      const qh = (Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]) + Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1])) / 2;
      // draw the screen flat at its own aspect, then map it onto the photo's screen
      // sizes are rounded so the push-in reuses one scratch canvas instead of making one per frame
      const cw = clamp(Math.round((qw * 1.25) / 64) * 64, 128, 1408);
      const chh = Math.max(64, Math.round((cw * (qh / Math.max(1, qw))) / 32) * 32);
      const flat = D.scratch(cw, chh, 31);
      const fg = flat.getContext("2d")!;
      fg.setTransform(1, 0, 0, 1, 0, 0);
      fg.globalAlpha = 1;
      fg.clearRect(0, 0, cw, chh);
      screenContent(c, fg, cw, chh, drawn, shot);
      const layer = D.scratch(s.W, s.H, 32);
      const lg = layer.getContext("2d")!;
      lg.setTransform(1, 0, 0, 1, 0, 0);
      lg.globalAlpha = 1;
      lg.globalCompositeOperation = "source-over";
      lg.clearRect(0, 0, s.W, s.H);
      D.warpToQuad(lg, flat, cw, chh, q, 12);
      // a soft sheen across the glass
      const sheen = lg.createLinearGradient(q[0][0], q[0][1], q[2][0], q[2][1]);
      sheen.addColorStop(0, "rgba(255,255,255,0.10)");
      sheen.addColorStop(0.45, "rgba(255,255,255,0)");
      sheen.addColorStop(1, "rgba(255,255,255,0.03)");
      lg.fillStyle = sheen;
      lg.beginPath();
      q.forEach(([x, y], i) => (i ? lg.lineTo(x, y) : lg.moveTo(x, y)));
      lg.closePath();
      lg.fill();
      if (framed) {
        lg.globalCompositeOperation = "destination-in";
        D.rrect(lg, px, py, pw, ph, 18 * u);
        lg.fillStyle = "#000";
        lg.fill();
        lg.globalCompositeOperation = "source-over";
      }
      if (hit.mask) {
        // only where the screen really is: fingers over it stay in front
        lg.globalCompositeOperation = "destination-in";
        lg.imageSmoothingEnabled = true;
        lg.drawImage(hit.mask, px, py, pw, ph);
        lg.globalCompositeOperation = "source-over";
      }
      ctx.save();
      ctx.globalAlpha *= clamp(t / 0.25);
      ctx.drawImage(layer, 0, 0);
      ctx.restore();
    }
    if (hasHead) {
      const scrim = s.landscape ? ctx.createLinearGradient(0, 0, s.W * 0.55, 0) : ctx.createLinearGradient(0, 0, 0, s.H * 0.42);
      scrim.addColorStop(0, "rgba(0,0,0,0.62)");
      scrim.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, s.W, s.H);
      const light = { ...c, pal: { ...pal, fg: "#FFFFFF", muted: "rgba(255,255,255,0.78)" } };
      headerBlock(light, s.safe.x, s.safe.y + 10 * u, s.landscape ? s.safe.w * 0.4 : s.safe.w * 0.9, { kicker: str(p.kicker), title: str(p.title), sub: str(p.sub), size: (s.landscape ? 66 : 60) * u, highlight: arr(p.highlight) });
    }
    if (p.stamp) drawStamp(c, ctx, str(p.stamp), s.W / 2, s.H * 0.5, 70 * u, Number(p.stampAt ?? d * 0.55), pal.accent, 19);
    return;
  }

  // ---- drawn: paper on a desk, a phone, or a spreadsheet window
  const paper = PAPER_KINDS.includes(kind);
  if (paper && p.surface !== "plain") desk(c, ctx);
  let area: Box = { ...s.safe };
  if (hasHead) {
    if (s.landscape) {
      const hw = s.safe.w * 0.4;
      headerBlock(paper && p.surface !== "plain" ? { ...c, pal: { ...pal, fg: "#FFFFFF", muted: "rgba(255,255,255,0.82)" } } : c, s.safe.x, s.safe.y + s.safe.h * 0.28, hw, { kicker: str(p.kicker), title: str(p.title), sub: str(p.sub), size: 66 * u, highlight: arr(p.highlight) });
      area = { x: s.safe.x + hw + 40 * u, y: s.safe.y, w: s.safe.w - hw - 40 * u, h: s.safe.h };
    } else {
      const hb = headerBlock(paper && p.surface !== "plain" ? { ...c, pal: { ...pal, fg: "#FFFFFF", muted: "rgba(255,255,255,0.82)" } } : c, s.safe.x, s.safe.y + 10 * u, s.safe.w, { kicker: str(p.kicker), title: str(p.title), sub: str(p.sub), size: 60 * u, highlight: arr(p.highlight) });
      const top = hb.bottom + 36 * u;
      area = { x: s.safe.x, y: top, w: s.safe.w, h: s.safe.y + s.safe.h - top };
    }
  }

  const phone = PHONE_KINDS.includes(kind) || (shot && kind !== "sheet");
  // a spreadsheet window is taller in portrait and square frames, so its cells stay readable
  const aspect = phone ? 2.05 : kind === "sheet" && !(Number(p.aspect) > 0.3) ? (s.portrait ? 1.15 : s.square ? 0.8 : 0.62) : drawn.aspect;
  // fit, then let paper run off the bottom of the frame when it is long (the camera travels down it)
  const fitW = Math.min(area.w * (paper ? 0.86 : 0.94), (area.h * (paper ? 0.96 : 0.94)) / aspect, phone ? area.h * 0.94 / aspect : Infinity);
  const longPaper = paper && aspect * fitW > area.h * 0.96;
  const ow = paper ? Math.min(area.w * 0.86, Math.max(fitW, longPaper ? area.w * (s.landscape ? 0.5 : 0.8) : fitW)) : fitW;
  const oh = ow * aspect;
  const ox = area.x + (area.w - ow) / 2;
  let oy = area.y + Math.max(0, (area.h - oh) / 2);
  if (paper && oh > area.h) oy = area.y + 10 * u - (oh - area.h + 20 * u) * ease.inOutCubic(clamp((t - 0.9) / Math.max(1, d - 1.6)));
  const r = rng(Number(p.seed ?? 3) * 97 + PROP_KINDS.indexOf(kind));
  const settle = paper ? (r() - 0.5) * 0.07 : 0;
  const rot = lerp(paper ? settle - 0.16 : 0, settle, enter);
  const lift = (1 - enter) * (paper ? 220 : 120) * u;
  const push = 1 + 0.035 * ease.inOutCubic(clamp(t / Math.max(1, d)));

  ctx.save();
  ctx.globalAlpha *= clamp(enter * 1.6);
  ctx.translate(ox + ow / 2, oy + Math.min(oh, area.h) / 2 + lift);
  ctx.scale(push, push);
  ctx.rotate(rot);
  ctx.translate(-ow / 2, -Math.min(oh, area.h) / 2);
  if (phone) {
    const scr = phoneBody(ctx, { x: 0, y: 0, w: ow, h: oh }, u);
    ctx.save();
    D.rrect(ctx, scr.x, scr.y, scr.w, scr.h, scr.w * 0.12);
    ctx.clip();
    ctx.translate(scr.x, scr.y);
    screenContent(c, ctx, scr.w, scr.h, drawn, shot);
    ctx.restore();
    island(ctx, scr);
  } else {
    ctx.save();
    ctx.shadowColor = paper ? "rgba(40,25,10,0.38)" : "rgba(0,0,0,0.25)";
    ctx.shadowBlur = (paper ? 34 : 50) * u;
    ctx.shadowOffsetY = (paper ? 16 : 22) * u;
    ctx.fillStyle = paper ? MAT.paper : "#FFFFFF";
    if (kind === "receipt") ctx.fillRect(0, ow / 52, ow, oh - ow / 26);
    else {
      D.rrect(ctx, 0, 0, ow, oh, paper ? 2 * u : 14 * u);
      ctx.fill();
    }
    ctx.restore();
    ctx.save();
    if (!paper) {
      D.rrect(ctx, 0, 0, ow, oh, 14 * u);
      ctx.clip();
    }
    if (kind === "sheet" && shot) screenContent(c, ctx, ow, oh, drawn, shot);
    else drawn.draw(ctx, ow, oh, t);
    ctx.restore();
  }
  ctx.restore();
  if (p.stamp) {
    const cy = Math.min(oy + oh * 0.5, area.y + area.h * 0.5);
    drawStamp(c, ctx, str(p.stamp), ox + ow / 2, cy, Math.min(ow * 0.13, 90 * u), Number(p.stampAt ?? d * 0.55), pal.accent, 19);
  }
};
