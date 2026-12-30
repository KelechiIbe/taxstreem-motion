// Checks and tidies a VideoSpec from the model before it is saved. Returns the cleaned spec and
// a list of problems; serious problems go back to Claude for a repair round.

import { CATALOG, ICON_NAMES, TRANSITIONS } from "./catalog";
import { LOOK_BY_ID } from "./looks";
import { BACKDROPS, TEXT_FX } from "./fxnames";
import { SFX_CUES, SFX_KIT } from "./sfx";
import { STORY_AIR, STORY_BEATS, STORY_CAMERAS, cleanBible } from "./storybible";
import type { Format, PaletteSpec, SceneSpec, Theme, VideoSpec } from "./types";

const FORMATS: Format[] = ["9:16", "1:1", "16:9"];
const THEMES: Theme[] = ["light", "dark", "blue"];
const TEMPLATE_NAMES = new Set(CATALOG.map((c) => c.name));
const UI_KINDS = ["button", "prompt", "notifications", "picker", "choices", "slider", "toggles", "payment", "chat", "status", "success"];
const HEX = /^#?[0-9a-f]{6}$/i;
const icon = (v: unknown, fallback = "circle-check") => (ICON_NAMES.includes(String(v)) ? String(v) : fallback);

export interface Checked {
  spec: VideoSpec;
  errors: string[];
  notes: string[];
}

export function checkSpec(input: unknown, ctx: { imageIds: Set<string>; audioIds: Set<string>; videoIds?: Set<string>; lottieIds?: Set<string>; format: Format }): Checked {
  const visual = new Set([...ctx.imageIds, ...(ctx.videoIds ?? [])]);
  const checkMedia = (id: string, v: unknown, what: string, required = true) => {
    if (v === undefined || v === null || v === "") {
      if (required) errors.push(`Scene "${id}" needs ${what} set to an uploaded image or video id.`);
      return;
    }
    if (/^envato:/i.test(String(v))) {
      errors.push(`Scene "${id}" asks for an Envato file (${v}) that hasn't been added to the studio yet. Build this scene without it or with an uploaded asset, and tell the team which Envato file to add.`);
      return;
    }
    if (visual.size && !visual.has(String(v))) errors.push(`Scene "${id}" points at "${v}" for ${what}, which isn't uploaded. Uploaded media: ${[...visual].join(", ") || "none"}.`);
    else if (!visual.size) errors.push(`Scene "${id}" needs media for ${what}, but nothing is uploaded yet. Use a template without media, or ask the user to upload or pick stock.`);
  };
  const errors: string[] = [];
  const notes: string[] = [];
  const raw = (typeof input === "string" ? safeParse(input) : input) as Partial<VideoSpec> | null;
  if (!raw || typeof raw !== "object") return { spec: emptySpec(ctx.format), errors: ["The spec is not a JSON object."], notes };
  const scenesIn = Array.isArray(raw.scenes) ? raw.scenes : [];
  if (!scenesIn.length) errors.push("The spec has no scenes.");
  const seen = new Set<string>();
  const scenes: SceneSpec[] = scenesIn.map((s0, i) => {
    const s = (s0 ?? {}) as SceneSpec;
    let id = String(s.id || `s${i + 1}`).replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 40);
    while (seen.has(id)) id += "-b";
    seen.add(id);
    const type = String(s.type || "title");
    if (!TEMPLATE_NAMES.has(type)) errors.push(`Scene "${id}" uses unknown template "${type}". Use one of: ${[...TEMPLATE_NAMES].join(", ")}.`);
    let duration = Number(s.duration);
    if (!Number.isFinite(duration) || duration <= 0) {
      duration = 3.5;
      notes.push(`Scene "${id}" had no duration; set to 3.5s.`);
    }
    duration = Math.min(30, Math.max(0.6, Math.round(duration * 100) / 100));
    // no transition means the look's default (cut for punchy looks, fade or push for calm ones)
    const transition = (TRANSITIONS as readonly string[]).includes(String(s.transition)) ? s.transition : i === 0 ? "cut" : undefined;
    const theme = THEMES.includes(s.theme as Theme) ? s.theme : undefined;
    const props = s.props && typeof s.props === "object" ? { ...s.props } : {};
    if (type === "screenshot") {
      checkMedia(id, props.video ?? props.image, "props.image (or props.video)");
      const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
      if (Array.isArray(props.focus)) props.focus = props.focus.filter((f: any) => f && typeof f === "object").map((f: any) => ({ ...f, zoom: num(f.zoom), at: num(f.at) ?? 0 }));
      if (Array.isArray(props.cursor)) props.cursor = props.cursor.filter((q: any) => q && typeof q === "object" && num(q.x) !== undefined && num(q.y) !== undefined);
    }
    if (type === "flow") checkFlow(id, props, duration, checkMedia, errors, notes);
    // effects, Lottie animations and overlays (fx.ts, motionkit.ts)
    if (props.backdrop !== undefined && !(BACKDROPS as readonly string[]).includes(String(props.backdrop))) {
      notes.push(`Scene "${id}": backdrop "${props.backdrop}" isn't one of ${BACKDROPS.join(", ")}; removed.`);
      delete props.backdrop;
    }
    if (props.textFx !== undefined && !(TEXT_FX as readonly string[]).includes(String(props.textFx))) {
      notes.push(`Scene "${id}": textFx "${props.textFx}" isn't one of ${TEXT_FX.join(", ")}; removed.`);
      delete props.textFx;
    }
    const checkLottie = (v: unknown, what: string) => {
      if (/^lottie:/i.test(String(v))) return errors.push(`Scene "${id}" asks for a LottieFiles animation (${v}) that hasn't been fetched.`);
      if (!ctx.lottieIds?.has(String(v))) errors.push(`Scene "${id}" points at "${v}" for ${what}, which isn't a Lottie animation in this video. Lottie assets: ${[...(ctx.lottieIds ?? [])].join(", ") || "none"}.`);
    };
    if (type === "lottie") {
      if (!props.lottie) errors.push(`Scene "${id}" (lottie) needs props.lottie: the id of a Lottie asset (or a lottie:<search words> request).`);
      else checkLottie(props.lottie, "props.lottie");
    }
    // media, split, kinetic and sentence scenes use overlay as their scrim ("dark" | "light" | "brand" | "none"); only
    // an object is the scene-wide Lottie overlay
    const scrimOverlay = typeof props.overlay === "string" && ["dark", "light", "brand", "none"].includes(props.overlay);
    if (props.overlay !== undefined && !scrimOverlay) {
      if (!props.overlay || typeof props.overlay !== "object" || !props.overlay.lottie) {
        notes.push(`Scene "${id}": overlay needs {lottie, x?, y?, w?, at?}; removed.`);
        delete props.overlay;
      } else checkLottie(props.overlay.lottie, "props.overlay.lottie");
    }
    if ((type === "network" && !Array.isArray(props.inputs)) || ((type === "orbit" || type === "marquee") && !Array.isArray(props.items))) {
      errors.push(`Scene "${id}" (${type}) needs props.${type === "network" ? "inputs" : "items"}.`);
    }
    if (type === "talk") {
      if (!String(props.presenter ?? "").trim()) errors.push(`Scene "${id}" (talk) needs props.presenter: the id of someone in the cast.`);
      if (props.layout !== undefined && !["full", "split", "pip"].includes(props.layout)) {
        notes.push(`Scene "${id}": talk layout "${props.layout}" isn't full, split or pip; using full.`);
        props.layout = "full";
      }
      if ((props.layout === "split" || props.layout === "pip") && !props.screen) {
        notes.push(`Scene "${id}": a ${props.layout} talk scene needs props.screen (a product screen); using full.`);
        props.layout = "full";
      }
      if (props.screen) checkMedia(id, props.screen, "props.screen", false);
      for (const k of ["take", "still"] as const) if (props[k] && !ctx.imageIds.has(props[k]) && !ctx.videoIds?.has(props[k])) delete props[k];
    }
    if (type === "prop") {
      const kinds = ["receipt", "invoice", "statement", "sheet", "chat", "alert"];
      if (!kinds.includes(String(props.kind))) {
        notes.push(`Scene "${id}": prop kind "${props.kind}" isn't one of ${kinds.join(", ")}; using receipt.`);
        props.kind = "receipt";
      }
      if (props.photo) checkMedia(id, props.photo, "props.photo", false);
      if (props.screenshot) checkMedia(id, props.screenshot, "props.screenshot", false);
      if (props.screen !== undefined && !(Array.isArray(props.screen) && props.screen.length === 4 && props.screen.every((q: any) => Array.isArray(q) && q.length === 2 && q.every((v: any) => typeof v === "number" && v >= -0.1 && v <= 1.1)))) {
        notes.push(`Scene "${id}": props.screen must be four [x, y] corners in fractions of the photo; the screen will be found automatically.`);
        delete props.screen;
      }
    }
    if (type === "obituary") {
      if (!String(props.name ?? "").trim()) errors.push(`Scene "${id}" (obituary) needs props.name: the habit being buried, e.g. "The Paper Ledger".`);
      if (props.media) checkMedia(id, props.media, "props.media", false);
    }
    if (type === "versus") {
      for (const k of ["left", "right"]) {
        const side = props[k];
        if (!side || typeof side !== "object") errors.push(`Scene "${id}" (versus) needs props.${k}: {label, items, media?, time?}.`);
        else if (side.media) checkMedia(id, side.media, `props.${k}.media`, false);
      }
    }
    if (type === "story") {
      checkMedia(id, props.media ?? props.image ?? props.video, "props.media (the illustration)");
      if (typeof props.camera === "string" && !(STORY_CAMERAS as readonly string[]).includes(props.camera)) {
        notes.push(`Scene "${id}": story camera "${props.camera}" isn't one of ${STORY_CAMERAS.join(", ")}; using the beat's camera.`);
        delete props.camera;
      } else if (props.camera !== undefined && typeof props.camera !== "string" && !(props.camera && typeof props.camera === "object" && props.camera.from && props.camera.to)) {
        notes.push(`Scene "${id}": story camera must be a preset or {from, to}; using the beat's camera.`);
        delete props.camera;
      }
      for (const k of ["air", "atmosphere"]) {
        if (props[k] !== undefined && !(STORY_AIR as readonly string[]).includes(String(props[k]))) {
          notes.push(`Scene "${id}": air "${props[k]}" isn't one of ${STORY_AIR.join(", ")}; removed.`);
          delete props[k];
        }
      }
      if (props.beat !== undefined && !(STORY_BEATS as readonly string[]).includes(String(props.beat))) {
        notes.push(`Scene "${id}": beat "${props.beat}" isn't one of ${STORY_BEATS.join(", ")}; removed.`);
        delete props.beat;
      }
      if (props.frame !== undefined && !["full", "letterbox", "panel"].includes(String(props.frame))) {
        notes.push(`Scene "${id}": story frame "${props.frame}" isn't full, letterbox or panel; using full.`);
        delete props.frame;
      }
      if (Array.isArray(props.layers)) {
        props.layers = props.layers.filter((l: any) => l && typeof l === "object" && (l.media || l.image)).slice(0, 3);
        props.layers.forEach((l: any, k: number) => checkMedia(id, l.media ?? l.image, `layers[${k}].media`));
      } else delete props.layers;
      if (String(props.line ?? "").split(/\s+/).filter(Boolean).length > 16) errors.push(`Scene "${id}" (story): the line is too long for the screen; keep it to about 12 words and let the narration carry the rest.`);
    }
    if (type === "media" || type === "split") checkMedia(id, props.media ?? props.video ?? props.image, "props.media");
    if (type === "kinetic" && props.media) checkMedia(id, props.media, "props.media");
    if ((type === "sentence") && props.media) checkMedia(id, props.media, "props.media");
    // pictures and cut-outs living inside a sentence's line
    if (type === "sentence") {
      const lines = Array.isArray(props.lines) ? props.lines : [props.text];
      lines.forEach((l: any) => {
        const text = typeof l === "string" ? l : String(l?.text ?? "");
        for (const m of text.matchAll(/\{(image|cutout):([^}]*)\}/g)) checkMedia(id, m[2].trim(), `the {${m[1]}} in "${text.slice(0, 40)}"`);
      });
    }
    // Soft Launch templates (launch.ts)
    if (type === "depth") {
      checkMedia(id, props.photo ?? props.media, "props.photo");
      if (props.cutout) checkMedia(id, props.cutout, "props.cutout", false);
      if (!String(props.text ?? "").trim()) errors.push(`Scene "${id}" (depth) needs props.text: the big words that pass behind the person.`);
    }
    if (type === "hub" || type === "prompt") {
      const key = type === "hub" ? "items" : "icons";
      if (Array.isArray(props[key])) {
        props[key] = props[key].slice(0, type === "hub" ? 12 : 8).map((it: any) => {
          if (it && typeof it === "object" && it.image) {
            checkMedia(id, it.image, `${key} image`);
            return it;
          }
          if (typeof it === "string") {
            // a bare string is an icon name, or else the id of a picture
            if (ICON_NAMES.includes(it)) return it;
            checkMedia(id, it, `${key} image`);
            return it;
          }
          return { ...it, icon: icon(it?.icon, "sparkles") };
        });
      }
      if (type === "hub" && props.center?.image) checkMedia(id, props.center.image, "props.center.image");
      if (type === "hub" && props.center?.icon) props.center = { ...props.center, icon: icon(props.center.icon, "sparkles") };
      if (type === "prompt" && !String(props.text ?? "").trim()) errors.push(`Scene "${id}" (prompt) needs props.text: the line that gets typed.`);
    }
    if (type === "select" && !String(props.label ?? "").trim()) errors.push(`Scene "${id}" (select) needs props.label.`);
    if (type === "agents") {
      const scr = Array.isArray(props.screens) ? props.screens.slice(0, 3) : [];
      if (!scr.length) errors.push(`Scene "${id}" (agents) needs props.screens: 1-3 library screen ids.`);
      scr.forEach((v: any, k: number) => checkMedia(id, v, `screens[${k}]`));
      props.screens = scr;
    }
    if (type === "media" && Array.isArray(props.tags)) props.tags = props.tags.slice(0, 3).map((x: any) => (typeof x === "string" ? x : x && typeof x === "object" ? { ...x, ...(x.icon ? { icon: icon(x.icon, "sparkles") } : {}) } : String(x)));
    if (type === "doc" && props.image) checkMedia(id, props.image, "props.image", false);
    if (type === "hero" && (props.image ?? props.media)) checkMedia(id, props.image ?? props.media, "props.image", false);
    if (type === "wall" && Array.isArray(props.items)) props.items.forEach((it: any, k: number) => checkMedia(id, typeof it === "string" ? it : it?.media ?? it?.image, `items[${k}]`, false));
    if (type === "sentence" && !(Array.isArray(props.lines) ? props.lines.length : String(props.text ?? "").trim())) errors.push(`Scene "${id}" (sentence) needs props.lines.`);
    if (type === "verbs" && !(Array.isArray(props.items) && props.items.length)) errors.push(`Scene "${id}" (verbs) needs props.items.`);
    if (type === "collage") {
      const items = Array.isArray(props.items) ? props.items.slice(0, 5) : [];
      if (!items.length) errors.push(`Scene "${id}" (collage) needs props.items with 1-5 media ids.`);
      items.forEach((it: any, k: number) => checkMedia(id, it?.media ?? it?.video ?? it?.image, `items[${k}].media`));
      props.items = items;
    }
    if (type === "features" && Array.isArray(props.items)) props.items = props.items.map((it: any) => ({ ...it, icon: icon(it?.icon) }));
    if (type === "icons" && Array.isArray(props.items)) {
      props.items = props.items.slice(0, 8).map((it: any) => {
        if (it?.image) checkMedia(id, it.image, "an icon image");
        return it?.image ? it : { ...it, icon: icon(it?.icon, "sparkles") };
      });
    }
    if (type === "kinetic" && !(Array.isArray(props.lines) ? props.lines.length : String(props.text ?? "").trim())) errors.push(`Scene "${id}" (kinetic) needs props.lines.`);
    if (type === "ui") {
      if (!UI_KINDS.includes(String(props.kind))) errors.push(`Scene "${id}" (ui) needs props.kind: one of ${UI_KINDS.join(", ")}.`);
      for (const key of ["items", "rows"]) {
        if (Array.isArray(props[key])) props[key] = props[key].map((it: any) => (it && typeof it === "object" && it.icon && it.icon !== "taxstreem" ? { ...it, icon: icon(it.icon, "sparkles") } : it));
      }
      if (props.icon) props.icon = icon(props.icon, "sparkles");
    }
    if (type === "custom" && typeof props.code === "string") {
      if (/\b(fetch|XMLHttpRequest|importScripts|postMessage|indexedDB|caches)\b/.test(props.code)) errors.push(`Scene "${id}": custom code may only draw; remove network or storage calls.`);
      if (/Math\.random|Date\.now|new Date|performance\.now|setTimeout|setInterval|requestAnimationFrame/.test(props.code)) errors.push(`Scene "${id}": custom code must be a pure function of t (no Math.random, Date, timers).`);
      try {
        new Function("api", props.code);
      } catch (e) {
        errors.push(`Scene "${id}": custom code doesn't compile: ${(e as Error).message}`);
      }
    }
    return { id, type, duration, transition, ...(theme ? { theme } : {}), props, ...(s.note ? { note: String(s.note).slice(0, 200) } : {}) } as SceneSpec;
  });
  const audio = raw.audio && typeof raw.audio === "object" ? { ...raw.audio } : undefined;
  if (audio) {
    for (const k of ["music", "voice"] as const) {
      if (audio[k] && !ctx.audioIds.has(String(audio[k]))) {
        notes.push(`Removed ${k} "${audio[k]}" because no such audio is uploaded.`);
        audio[k] = null;
      }
    }
    // sound design: kit cues or sound-effect assets only
    if (audio.sfx !== undefined && audio.sfx !== true && audio.sfx !== false) {
      if (!audio.sfx || typeof audio.sfx !== "object") {
        notes.push("audio.sfx should be true or {volume?, auto?, events?}; sound design turned on with its defaults.");
        audio.sfx = {};
      } else {
        const sx = { ...audio.sfx };
        if (sx.events !== undefined) {
          const ev = Array.isArray(sx.events) ? sx.events : [];
          sx.events = ev.filter((e: any) => {
            const ok = e && typeof e.sound === "string" && (e.sound in SFX_KIT || ctx.audioIds.has(e.sound));
            if (!ok) notes.push(`Removed a sound event "${e?.sound ?? "?"}": use a kit cue (${SFX_CUES.join(", ")}) or a sound-effect asset id.`);
            return ok;
          });
        }
        audio.sfx = sx;
      }
    }
  }
  let look: string | undefined;
  if (raw.look !== undefined) {
    if (LOOK_BY_ID.has(String(raw.look))) look = String(raw.look);
    else notes.push(`Unknown look "${raw.look}"; using TaxStreem Calm. Looks: ${[...LOOK_BY_ID.keys()].join(", ")}.`);
  }
  let palette: PaletteSpec | undefined;
  if (raw.palette === "look" || raw.palette === "brand") palette = raw.palette;
  else if (raw.palette && typeof raw.palette === "object") {
    const pal: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw.palette)) if (["primary", "secondary", "tertiary", "ink", "paper"].includes(k) && HEX.test(String(v))) pal[k] = String(v).startsWith("#") ? String(v) : `#${v}`;
    if (Object.keys(pal).length) palette = pal;
    else notes.push("Ignored a custom palette with no valid hex colours.");
  }
  const spec: VideoSpec = {
    version: 1,
    title: String(raw.title || "Untitled video").slice(0, 120),
    format: FORMATS.includes(raw.format as Format) ? (raw.format as Format) : ctx.format,
    fps: 30,
    ...(look ? { look } : {}),
    ...(palette && palette !== "brand" ? { palette } : {}),
    ...(THEMES.includes(raw.theme as Theme) ? { theme: raw.theme as Theme } : {}),
    scenes,
    ...(audio ? { audio } : {}),
    ...(raw.captions ? { captions: { enabled: !!raw.captions.enabled, style: raw.captions.style === "bold" ? "bold" : "box" } } : {}),
    ...(raw.brandBug ? { brandBug: true } : {}),
    ...(cleanBible(raw.story) ? { story: cleanBible(raw.story) } : {}),
    // a talking presenter's takes are cut from the voice at fixed times, so their cuts can't move to the beat
    ...(raw.snapToBeats && !scenes.some((sc) => sc.type === "talk") ? { snapToBeats: true } : {}),
  };
  if (raw.snapToBeats && scenes.some((sc) => sc.type === "talk")) notes.push("Cuts aren't snapped to beats in a video with a talking presenter: the takes are cut from the voice at fixed times.");
  const total = scenes.reduce((a, s) => a + s.duration, 0);
  if (total > 180) errors.push(`The video is ${Math.round(total)}s long; keep it under 3 minutes.`);
  return { spec, errors, notes };
}

const FLOW_STEPS = ["click", "type", "count", "lift", "point", "toast", "go", "assemble", "scroll"];
const FLOW_VIA = ["sheet", "grow", "push", "fade", "cut"];

/** Tidies a flow scene's screens and timetable, and says what Claude must fix. */
function checkFlow(id: string, props: Record<string, any>, duration: number, checkMedia: (id: string, v: unknown, what: string, required?: boolean) => void, errors: string[], notes: string[]) {
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(+v) ? +v : undefined);
  const screens = (Array.isArray(props.screens) ? props.screens : props.image ? [props.image] : [])
    .map((v: any) => (typeof v === "string" ? v : v && typeof v === "object" ? { ...v, image: v.image ?? v.media ?? v.id } : null))
    .filter(Boolean)
    .slice(0, 4);
  props.screens = screens;
  const ids = screens.map((v: any) => String(typeof v === "string" ? v : v.image));
  if (!ids.length) errors.push(`Scene "${id}" (flow) needs props.screens with 1-4 screenshot ids.`);
  ids.forEach((v: string, k: number) => checkMedia(id, v, `screens[${k}]`));
  const steps = (Array.isArray(props.steps) ? props.steps : []).filter((st: any) => st && typeof st === "object");
  if (!steps.length) errors.push(`Scene "${id}" (flow) needs props.steps: the actions on the screens, each {at, do, box, caption}.`);
  const box = (b: any) => {
    if (!b || typeof b !== "object") return undefined;
    const x = num(b.x);
    const y = num(b.y);
    const w = num(b.w);
    const h = num(b.h);
    if (x === undefined || y === undefined || w === undefined || h === undefined) return undefined;
    return { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)), w: Math.min(1, Math.max(0.004, w)), h: Math.min(1, Math.max(0.004, h)) };
  };
  let current = ids[0];
  const seenOn = new Set<string>();
  const cleanedBefore = (st: any) => seenOn.has(current) && st.do === "assemble";
  const cleaned = steps
    .map((st: any) => ({ ...st, do: String(st.do ?? st.kind ?? st.action ?? ""), at: num(st.at) ?? 0 }))
    .sort((a: any, b: any) => a.at - b.at)
    .filter((st: any, k: number) => {
      const what = `Scene "${id}" (flow) step ${k + 1} (${st.do || "?"})`;
      if (!FLOW_STEPS.includes(st.do)) {
        errors.push(`${what}: do must be one of ${FLOW_STEPS.join(", ")}.`);
        return false;
      }
      if (st.at > duration - 0.2) errors.push(`${what} at ${st.at}s doesn't fit the ${duration}s scene; lengthen the scene or move the step.`);
      if (st.box !== undefined) st.box = box(st.box);
      if (["click", "type", "count", "lift", "point"].includes(st.do) && !st.box)
        errors.push(st.target ? `${what}: no part called "${st.target}" on this screen; use a label from the screen's parts or give box {x, y, w, h}.` : `${what} needs box {x, y, w, h} in fractions of the screen image (or target: a part's label on a library screen).`);
      if (st.do === "assemble") {
        if (st.parts !== undefined) st.parts = (Array.isArray(st.parts) ? st.parts : []).map(box).filter(Boolean).slice(0, 24);
        if (st.at > 0 && cleanedBefore(st)) notes.push(`${what}: a screen builds itself best as its first step.`);
      }
      if (st.do === "scroll") {
        const to = num(st.to);
        if (to === undefined && !st.box) errors.push(`${what} needs to (0 = top of the page, 1 = bottom) or a part to bring into view.`);
        else if (to !== undefined) st.to = Math.min(1, Math.max(0, to));
        if (!/#full$/.test(current ?? "")) notes.push(`${what}: only a full page ("<id>#full") is taller than the screen; this screen won't scroll.`);
      }
      if (st.do === "type" && !String(st.text ?? "").trim()) errors.push(`${what} needs text to type.`);
      if (st.do === "toast" && !String(st.text ?? "").trim()) errors.push(`${what} needs text.`);
      if (st.do === "count" && num(st.value) === undefined) errors.push(`${what} needs value: the figure exactly as the screen shows it.`);
      if (st.do === "go") {
        const to = typeof st.to === "number" ? ids[st.to] : String(st.to ?? "");
        if (!ids.includes(to)) errors.push(`${what}: to must be one of the scene's screens (${ids.join(", ") || "none"}).`);
        else if (to === current) errors.push(`${what}: that screen is already showing.`);
        else current = to;
        if (st.via !== undefined && !FLOW_VIA.includes(String(st.via))) {
          notes.push(`${what}: unknown via "${st.via}", using fade.`);
          st.via = "fade";
        }
      }
      if (st.do !== "go") seenOn.add(current);
      if (st.zoom !== undefined) st.zoom = num(st.zoom);
      if (st.caption !== undefined) st.caption = String(st.caption).slice(0, 80);
      return true;
    });
  props.steps = cleaned;
  // cause and effect: a click should change something soon after
  cleaned.forEach((st: any, k: number) => {
    if (st.do !== "click") return;
    const next = cleaned[k + 1];
    if (!next || next.at - st.at > 1.6) notes.push(`Scene "${id}" (flow): the click at ${st.at}s isn't followed by a change (go, count, lift, toast) within 1.6s.`);
  });
  if (ids.length > 1 && !cleaned.some((st: any) => st.do === "go")) notes.push(`Scene "${id}" (flow) lists ${ids.length} screens but no go step shows the others.`);
}

export function emptySpec(format: Format): VideoSpec {
  return { version: 1, title: "Untitled video", format, fps: 30, scenes: [] };
}

function safeParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
