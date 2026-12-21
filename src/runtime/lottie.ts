// Lottie animations (LottieFiles) in the renderer, drawn frame by frame with the official dotLottie player
// (ThorVG compiled to WebAssembly). Each frame is set from the scene clock, so preview, review frames and
// export all show the same frame. Stock animations are recoloured to the video's colours by default.
// Only the worker and the lab import this file; templates reach it through SceneCtx.lottie.

import { DotLottie } from "@lottiefiles/dotlottie-web";
import wasmUrl from "@lottiefiles/dotlottie-web/dotlottie-player.wasm?url";
import * as D from "./draw";
import type { Ctx } from "./draw";
import { clamp } from "./lib";

DotLottie.setWasmUrl(wasmUrl);

export interface LottieInfo {
  width: number;
  height: number;
  /** Seconds for one play. */
  duration: number;
  fps: number;
  frames: number;
}

interface Inst {
  player: DotLottie;
  canvas: OffscreenCanvas;
  frames: number;
  fps: number;
}

/** Longest side of the bitmap a Lottie is rendered into before it's drawn on the frame. */
const RES = 1280;

export class LottieProvider {
  private raw = new Map<string, any>();
  private insts = new Map<string, Inst>();
  private failed = new Set<string>();
  private misses = new Set<string>();

  /** Registers an animation (Lottie JSON as text or object). */
  add(id: string, data: string | object): LottieInfo {
    const json = typeof data === "string" ? JSON.parse(data) : data;
    if (!json || typeof json !== "object" || !Array.isArray((json as any).layers)) throw new Error("That isn't a Lottie animation (no layers).");
    this.raw.set(id, json);
    for (const k of [...this.insts.keys()]) if (k.startsWith(`${id}|`)) this.insts.delete(k);
    return this.info(id)!;
  }

  has(id: string) {
    return this.raw.has(id);
  }

  info(id: string): LottieInfo | null {
    const j = this.raw.get(id);
    if (!j) return null;
    const fps = Number(j.fr) || 30;
    const frames = Math.max(1, (Number(j.op) || 0) - (Number(j.ip) || 0));
    return { width: Number(j.w) || 512, height: Number(j.h) || 512, fps, frames, duration: frames / fps };
  }

  /** Draws the animation `seconds` in, contained in `box`. Returns false (and asks for a fill) when not ready. */
  draw(ctx: Ctx, id: string, seconds: number, box: { x: number; y: number; w: number; h: number }, o: { loop?: boolean; recolor?: string; hold?: boolean } = {}): boolean {
    if (!this.raw.has(id)) return false;
    const mode = o.recolor === "none" ? "none" : "brand";
    const c = D.activeColors();
    const key = `${id}|${mode}|${D.brandColors() ? "brand" : `${c.primary}`}`;
    const inst = this.insts.get(key);
    if (!inst) {
      if (!this.failed.has(key)) this.misses.add(key);
      return false;
    }
    let f = Math.max(0, seconds) * inst.fps;
    if (o.loop) f = f % inst.frames;
    else if (f >= inst.frames - 1) {
      if (o.hold === false) return true;
      f = inst.frames - 1;
    }
    inst.player.setFrame(clamp(f, 0, inst.frames - 1));
    const ar = inst.canvas.width / inst.canvas.height;
    let w = box.w;
    let h = w / ar;
    if (h > box.h) {
      h = box.h;
      w = h * ar;
    }
    ctx.drawImage(inst.canvas, box.x + (box.w - w) / 2, box.y + (box.h - h) / 2, w, h);
    return true;
  }

  hasMisses() {
    return this.misses.size > 0;
  }

  /** Builds the players the last frames asked for (WebAssembly loads once; each player loads in a few milliseconds). */
  async fill() {
    const keys = [...this.misses];
    this.misses.clear();
    await Promise.all(
      keys.map(async (key) => {
        const [id, mode, colour] = key.split("|");
        const json = this.raw.get(id);
        if (!json) return;
        const info = this.info(id)!;
        const data = mode === "none" ? json : recolor(json, colour === "brand" ? D.BRAND.primary : colour);
        const k = Math.min(1, RES / Math.max(info.width, info.height)) * (Math.max(info.width, info.height) < 512 ? 512 / Math.max(info.width, info.height) : 1);
        const canvas = new OffscreenCanvas(Math.max(2, Math.round(info.width * k)), Math.max(2, Math.round(info.height * k)));
        try {
          const player = new DotLottie({ canvas: canvas as any, data: JSON.stringify(data), autoplay: false, loop: false, useFrameInterpolation: true, renderConfig: { autoResize: false, devicePixelRatio: 1, freezeOnOffscreen: false } });
          await new Promise<void>((res, rej) => {
            const timer = setTimeout(() => rej(new Error("timed out")), 15000);
            player.addEventListener("load", () => (clearTimeout(timer), res()));
            player.addEventListener("loadError", (e: any) => (clearTimeout(timer), rej(new Error(e?.error?.message ?? "load error"))));
          });
          this.insts.set(key, { player, canvas, frames: Math.max(1, Math.round(player.totalFrames || info.frames)), fps: info.fps });
        } catch (e) {
          console.warn("lottie", id, (e as Error).message);
          this.failed.add(key);
        }
      }),
    );
  }
}

// ---------------------------------------------------------------- recolouring to the brand

function hsl(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

function rgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    t = (t + 1) % 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}

/**
 * Moves every coloured fill, stroke and gradient stop onto the brand's hue, keeping its lightness (so shading
 * and highlights survive) and leaving whites, greys and blacks alone. Pure: returns a new object.
 */
export function recolor(json: any, primaryHex: string): any {
  const hx = primaryHex.replace("#", "");
  const pr = parseInt(hx.slice(0, 2), 16) / 255;
  const pg = parseInt(hx.slice(2, 4), 16) / 255;
  const pb = parseInt(hx.slice(4, 6), 16) / 255;
  const [bh, bs] = hsl(pr, pg, pb);
  const map = (r: number, g: number, b: number): [number, number, number] => {
    const [, s, l] = hsl(r, g, b);
    if (s < 0.14) return [r, g, b];
    return rgb(bh, clamp(bs * (0.72 + 0.28 * s), 0, 1), l);
  };
  const fixArr = (a: number[]) => {
    if (a.length < 3 || a.slice(0, 3).some((v) => typeof v !== "number")) return a;
    const [r, g, b] = map(a[0], a[1], a[2]);
    return [r, g, b, ...a.slice(3)];
  };
  const fixGradient = (k: number[], n: number) => {
    const out = k.slice();
    for (let i = 0; i < n && i * 4 + 3 < out.length; i++) {
      const [r, g, b] = map(out[i * 4 + 1], out[i * 4 + 2], out[i * 4 + 3]);
      out[i * 4 + 1] = r;
      out[i * 4 + 2] = g;
      out[i * 4 + 3] = b;
    }
    return out;
  };
  const fixAnimated = (prop: any, fn: (a: number[]) => number[]) => {
    if (!prop || typeof prop !== "object") return;
    if (Array.isArray(prop.k) && typeof prop.k[0] === "number") prop.k = fn(prop.k);
    else if (Array.isArray(prop.k)) for (const kf of prop.k) {
      if (Array.isArray(kf?.s)) kf.s = fn(kf.s);
      if (Array.isArray(kf?.e)) kf.e = fn(kf.e);
    }
  };
  const walk = (node: any) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object") return;
    if ((node.ty === "fl" || node.ty === "st") && node.c) fixAnimated(node.c, fixArr);
    if ((node.ty === "gf" || node.ty === "gs") && node.g?.k) {
      const n = Number(node.g.p) || 0;
      fixAnimated(node.g.k, (a) => fixGradient(a, n));
    }
    if (typeof node.sc === "string" && /^#[0-9a-f]{6}$/i.test(node.sc)) {
      const h = node.sc.slice(1);
      const [r, g, b] = map(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255);
      node.sc = "#" + [r, g, b].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
    }
    if (Array.isArray(node.fc) && node.fc.length >= 3) node.fc = fixArr(node.fc);
    for (const v of Object.values(node)) if (v && typeof v === "object") walk(v);
  };
  const copy = JSON.parse(JSON.stringify(json));
  walk(copy);
  return copy;
}
