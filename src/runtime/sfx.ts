// Sound design: a small kit of cues made once with ElevenLabs Sound Effects, placed automatically on the
// moments a motion designer would mark (moving transitions, clicks, typing, figures rolling, confirmations,
// the brand mark), plus any events the spec adds. Pure: the same spec and timings always give the same cues.

import type { SceneTiming, VideoSpec } from "./types";

export interface KitCue {
  /** What ElevenLabs is asked for. Short, dry and quiet: these sit under a voice and music. */
  prompt: string;
  seconds: number;
}

export const SFX_KIT: Record<string, KitCue> = {
  whoosh: { prompt: "A short, clean, airy whoosh for a motion graphics transition, smooth and modern, no reverb tail", seconds: 0.8 },
  swish: { prompt: "A very soft, quick air swish for a subtle UI panel sliding, gentle and minimal", seconds: 0.5 },
  tap: { prompt: "A soft, crisp tap on a glass phone screen, a single gentle UI click, dry", seconds: 0.5 },
  keys: { prompt: "Close-miked typing on a modern laptop keyboard, about eight crisp, clear keystrokes at a steady pace, dry, no room sound", seconds: 1.6 },
  tick: { prompt: "A soft mechanical counter ticking quickly, small clicks like a rolling odometer, quiet and precise", seconds: 1.3 },
  pop: { prompt: "A soft, friendly UI notification pop, short and rounded, modern app sound", seconds: 0.5 },
  chime: { prompt: "A gentle, clean two-note success chime, warm and modern, for a payment confirmed", seconds: 1.2 },
  shimmer: { prompt: "An airy, delicate sparkle shimmer for a logo reveal, soft and premium, short", seconds: 1.5 },
  thud: { prompt: "A rubber stamp pressed firmly onto paper on a wooden desk, one clear solid thump, close and dry", seconds: 0.6 },
  rise: { prompt: "A short, soft swelling riser into a reveal, smooth and understated, no drums", seconds: 1.2 },
  swell: { prompt: "A deep, warm cinematic swell that blooms slowly and fades, for the turning point of a story, soft strings and air, no drums", seconds: 2.5 },
  brush: { prompt: "A soft ink brush stroke sweeping across rough paper, gentle and close, a single stroke", seconds: 0.9 },
  boom: { prompt: "A deep, soft sub-bass boom for the opening of a product launch film, clean and round, short tail, no distortion", seconds: 1.4 },
};

export const SFX_CUES = Object.keys(SFX_KIT);

export interface SfxEvent {
  /** Seconds into the video. */
  t: number;
  /** A kit cue name, or the id of a sound-effect asset. */
  sound: string;
  gain: number;
  /** Stop after this many seconds (typing and counting follow their action). */
  dur?: number;
}

export interface SfxSettings {
  volume: number;
  auto: boolean;
}

/** Sound design is on when the spec sets audio.sfx (an object, or true). */
export function sfxSettings(spec: VideoSpec): SfxSettings | null {
  const s = spec.audio?.sfx;
  if (!s) return null;
  const o = typeof s === "object" ? s : {};
  const v = Number(o.volume);
  return { volume: Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.6, auto: o.auto !== false };
}

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(+v) ? +v : d);

const MOVING = new Set(["push", "slide-up", "wipe", "whip", "through", "stack", "blob", "zoom"]);

/** Every sound cue of a video, in time order. defaultTransition is the look's transition. */
export function sfxPlan(spec: VideoSpec, timings: SceneTiming[], defaultTransition: string): SfxEvent[] {
  const set = sfxSettings(spec);
  if (!set) return [];
  const out: SfxEvent[] = [];
  const add = (t: number, sound: string, gain: number, dur?: number) => {
    if (t >= 0) out.push({ t: Math.round(t * 1000) / 1000, sound, gain, ...(dur ? { dur } : {}) });
  };
  if (set.auto) {
    spec.scenes.forEach((sc, i) => {
      const tm = timings[i];
      if (!tm) return;
      const p: any = sc.props ?? {};
      const s0 = tm.start;
      // the arrival of the scene
      if (i > 0) {
        const kind = String(sc.transition ?? defaultTransition);
        if (MOVING.has(kind)) add(s0 - 0.12, "whoosh", kind === "whip" ? 0.7 : 0.5);
        else if (kind === "star" || kind === "mark") add(s0 - 0.05, "shimmer", 0.5);
        else if (kind === "fade") add(s0, "swish", 0.18);
        else if (kind === "ink") add(s0 - 0.05, "brush", 0.4);
        else if (kind === "dissolve") add(s0, "swish", 0.12);
        else if (kind === "blur") add(s0 - 0.08, "swish", 0.3);
        else if (kind === "caret") add(s0 - 0.1, "whoosh", 0.4);
      }
      // what happens inside it
      if (sc.type === "flow") {
        for (const st of Array.isArray(p.steps) ? p.steps : []) {
          const at = s0 + num(st?.at, -1);
          if (at < s0) continue;
          switch (st.do) {
            case "click":
              add(at, "tap", 0.6);
              break;
            case "type":
              add(at + 0.3, "keys", 0.35, Math.min(2.2, Math.max(0.4, String(st.text ?? "").length / 17)));
              break;
            case "count":
              add(at, "tick", 0.28, 1.25);
              break;
            case "toast":
              add(at, "pop", 0.5);
              break;
            case "go":
              if (st.via !== "cut") add(at, "swish", 0.3);
              break;
            case "assemble":
              add(at, "rise", 0.22);
              break;
            case "lift":
              add(at, "swish", 0.2);
              break;
          }
        }
      }
      if (sc.type === "stat") add(s0 + 0.45, "tick", 0.24, 1.2);
      if (sc.type === "story" && p.beat === "turn") add(s0 + 0.1, "swell", 0.4);
      if (sc.type === "logo") {
        if (p.mode === "draw") add(s0 + 0.15, "brush", 0.35);
        add(s0 + (p.mode === "draw" ? 0.9 : 0.15), "shimmer", 0.55);
      }
      // Soft Launch templates (launch.ts): foley for every UI action, kept under the music
      if (sc.type === "prompt") {
        const text = String(p.text ?? "");
        const rate = num(p.rate, 13);
        add(s0 + 0.25, "keys", 0.3, Math.min(tm.duration - 0.4, 0.4 + text.length / rate));
        if (Array.isArray(p.icons) && p.icons.length) add(s0 + num(p.burstAt, Math.min(tm.duration - 0.6, 0.9 + text.length / rate)), "pop", 0.4);
      }
      if (sc.type === "hub") {
        add(s0 + 0.35, "rise", 0.18);
        (Array.isArray(p.bubbles) ? p.bubbles.slice(0, 4) : []).forEach((b: any, k: number) => add(s0 + num(b?.at, 0.7 + k * 0.55), "pop", 0.32));
      }
      if (sc.type === "select") {
        add(s0 + 0.85, "tap", 0.4);
        if (p.to) add(s0 + 1.85, "pop", 0.3);
      }
      if (sc.type === "agents") {
        const n = Math.min(3, Math.max(1, Array.isArray(p.agents) ? p.agents.length : 3));
        for (let k = 0; k < n; k++) for (let j = 1; j <= 3; j++) add(s0 + 0.5 + k * 0.2 + (1.1 + k * 0.17) * (j - 1) + (1.1 + k * 0.17) * 0.6, "tap", 0.22);
      }
      if (sc.type === "depth") add(s0 + num(p.settleAt, tm.duration * 0.5), "swish", 0.3);
      if (sc.type === "ui") {
        const st = p.title || p.kicker ? 0.6 : 0.15;
        if (p.kind === "choices") add(s0 + st + num(p.pressAt, 1.1), "tap", 0.45);
        if (p.kind === "slider") add(s0 + st + 0.9, "tick", 0.2, 1.0);
      }
      if (sc.type === "sentence" && (p.cursor || p.frame)) add(s0 + 0.9, "tap", 0.3);
      if (sc.type === "lottie") add(s0 + num(p.at, 0.15), "pop", 0.4);
      if (sc.type === "network" || sc.type === "orbit") add(s0 + 0.3, "rise", 0.2);
      if (sc.type === "cta" && p.click) add(s0 + 1.6, "tap", 0.5);
      if (p.overlay && typeof p.overlay === "object") add(s0 + num(p.overlay.at, 0), p.overlay.hold === false ? "shimmer" : "pop", 0.35);
    });
  }
  // the spec's own events: {scene?, at, sound, gain?}
  const sx = spec.audio?.sfx;
  const events = sx && typeof sx === "object" && Array.isArray(sx.events) ? sx.events : [];
  for (const e of events) {
    if (!e || typeof e.sound !== "string" || !e.sound) continue;
    const i = e.scene ? spec.scenes.findIndex((s) => s.id === e.scene) : -1;
    const base = i >= 0 && timings[i] ? timings[i].start : 0;
    add(base + num(e.at, 0), e.sound, Math.min(1, Math.max(0, num(e.gain, 0.6))));
  }
  // nothing stacks: one cue at a time within 0.12s, the louder wins
  out.sort((a, b) => a.t - b.t || b.gain - a.gain);
  return out.filter((e, k) => k === 0 || e.t - out[k - 1].t > 0.12 || e.sound !== out[k - 1].sound);
}

/** Kit cues a plan uses. */
export function cuesIn(plan: SfxEvent[]): string[] {
  return [...new Set(plan.map((e) => e.sound).filter((s) => s in SFX_KIT))];
}
