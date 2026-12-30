// Which video clips in a spec play their own sound, and when. Clip sound is off unless a scene
// sets `volume` (0..1); footage from stock sites usually has none worth keeping.

import type { SceneTiming, VideoSpec } from "./types";

export interface ClipSound {
  asset: string;
  /** Seconds into the video where the clip's sound starts. */
  at: number;
  /** Seconds into the clip file. */
  from: number;
  duration: number;
  speed: number;
  volume: number;
}

const MEDIA_KEYS = ["media", "video", "image"];

export function clipSounds(spec: VideoSpec, timings: SceneTiming[], isVideo: (id: string) => boolean): ClipSound[] {
  const out: ClipSound[] = [];
  spec.scenes.forEach((sc, i) => {
    const tm = timings[i];
    if (!tm) return;
    const p = sc.props ?? {};
    const push = (q: Record<string, any>, delay = 0) => {
      const vol = Math.min(1, Math.max(0, Number(q.volume) || 0));
      if (!vol) return;
      const id = MEDIA_KEYS.map((k) => q[k]).find((v) => typeof v === "string" && isVideo(v));
      if (!id) return;
      out.push({ asset: id, at: tm.start + delay, from: Math.max(0, Number(q.start) || 0), duration: Math.max(0, tm.duration - delay), speed: Number(q.speed) > 0 ? Number(q.speed) : 1, volume: vol });
    };
    push(p);
    if (Array.isArray(p.items)) p.items.forEach((it: any) => it && typeof it === "object" && push(it));
  });
  return out;
}

/** Every media asset id a spec refers to (images and clips), for loading and validation. */
export function mediaIds(spec: VideoSpec): Set<string> {
  const ids = new Set<string>();
  const add = (v: unknown) => typeof v === "string" && v && ids.add(v);
  for (const sc of spec.scenes ?? []) {
    const p = sc.props ?? {};
    MEDIA_KEYS.forEach((k) => add(p[k]));
    if (Array.isArray(p.items)) p.items.forEach((it: any) => it && typeof it === "object" && MEDIA_KEYS.forEach((k) => add(it[k])));
    // flow scenes: the screens of the journey, as ids or {image, url}
    if (Array.isArray(p.screens)) p.screens.forEach((it: any) => (it && typeof it === "object" ? MEDIA_KEYS.forEach((k) => add(it[k])) : add(it)));
    // talking scenes: the presenter's take, the portrait standing in for it, and the product beside it
    add(p.take);
    add(p.still);
    add(p.screen);
    // props: the photo of a device and the real screenshot shown on it
    add(p.photo);
    add(p.screenshot);
    // Lottie animations: the lottie scene's own and any overlay
    add(p.lottie);
    if (p.overlay && typeof p.overlay === "object") add(p.overlay.lottie);
    // versus scenes: a picture or clip on each side
    for (const side of [p.left, p.right]) if (side && typeof side === "object") MEDIA_KEYS.forEach((k) => add(side[k]));
    // pictures and cut-outs inside a sentence's line ({image:id}, {cutout:id})
    for (const l of Array.isArray(p.lines) ? p.lines : [p.text]) {
      const text = typeof l === "string" ? l : typeof l?.text === "string" ? l.text : "";
      for (const m of text.matchAll(/\{(?:image|cutout):([^}]*)\}/g)) add(m[1].trim());
    }
    // Soft Launch templates: the depth cut-out, the hub's centre and bubbles, the prompt's icons (bare strings that
    // aren't icon names are picture ids; icon names in the set are harmless, nothing by that id exists)
    add(p.cutout);
    if (p.center && typeof p.center === "object") add(p.center.image);
    if (sc.type === "hub" || sc.type === "prompt") for (const key of ["items", "icons"]) if (Array.isArray(p[key])) p[key].forEach((it: any) => typeof it === "string" && add(it));
    if (Array.isArray(p.icons)) p.icons.forEach((it: any) => it && typeof it === "object" && add(it.image));
    // any asset id anywhere else in the scene's settings: custom scenes keep theirs in props of their own making
    // (shots[].image, clips[].media), and a template's nested media (story layers, say) shouldn't depend on this list
    // keeping up. Ids inside custom code count too. Ids that match no asset are dropped by whoever loads the set.
    const walk = (v: unknown, depth: number): void => {
      if (depth > 6) return;
      if (typeof v === "string") {
        if (ASSET_ID.test(v)) add(v);
      } else if (Array.isArray(v)) v.forEach((x) => walk(x, depth + 1));
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (k !== "code") walk(x, depth + 1);
    };
    walk(p, 0);
    if (typeof p.code === "string") for (const m of p.code.matchAll(ASSET_ID_G)) add(m[0]);
  }
  return ids;
}

const ASSET_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(#full)?$/i;
const ASSET_ID_G = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:#full)?/gi;
