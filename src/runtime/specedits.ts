// Small edits to a video: Claude sends only the scenes that change instead of writing the whole spec again, which
// keeps revisions of long films well inside one answer. The studio applies them to the current version here.
import type { VideoSpec } from "./types";

export type SpecEdits = {
  /** Changed or new scenes, each complete. An existing id replaces that scene where it stands; a new id goes after `after`. */
  scenes?: Array<Record<string, any> & { id?: string; after?: string | null }>;
  /** Ids of scenes to delete. */
  remove?: string[];
  /** Every scene id in the new order, only when scenes move. */
  order?: string[];
  /** Top-level fields replaced whole (audio, captions, look, palette, overlays, title, format...); null deletes one. */
  set?: Record<string, unknown>;
};

export function hasEdits(e: unknown): e is SpecEdits {
  if (!e || typeof e !== "object") return false;
  const x = e as SpecEdits;
  return !!(x.scenes?.length || x.remove?.length || x.order?.length || (x.set && Object.keys(x.set).length));
}

/** Applies edits to a copy of `base`. Problems are worded for Claude, so they can go back to it for a fix. */
export function applyEdits(base: VideoSpec, e: SpecEdits): { spec: VideoSpec; problems: string[] } {
  const spec = structuredClone(base) as VideoSpec;
  const problems: string[] = [];
  let scenes = [...(spec.scenes ?? [])];

  for (const id of e.remove ?? []) {
    const i = scenes.findIndex((s) => s.id === id);
    if (i < 0) problems.push(`edits.remove: there is no scene "${id}".`);
    else scenes.splice(i, 1);
  }

  for (const raw of e.scenes ?? []) {
    if (!raw || typeof raw !== "object" || typeof raw.id !== "string" || !raw.id) {
      problems.push("edits.scenes: every scene needs its id.");
      continue;
    }
    const { after, ...scene } = raw;
    const i = scenes.findIndex((s) => s.id === scene.id);
    if (i >= 0) {
      scenes[i] = scene as any;
      continue;
    }
    if (after === undefined || after === null) scenes.push(scene as any);
    else if (after === "") scenes.unshift(scene as any);
    else {
      const j = scenes.findIndex((s) => s.id === after);
      if (j < 0) {
        problems.push(`edits.scenes: "${scene.id}" should follow "${after}", which isn't a scene.`);
        scenes.push(scene as any);
      } else scenes.splice(j + 1, 0, scene as any);
    }
  }

  if (e.order?.length) {
    const byId = new Map(scenes.map((s) => [s.id, s]));
    const seen = new Set<string>();
    const next: typeof scenes = [];
    for (const id of e.order) {
      const s = byId.get(id);
      if (!s) problems.push(`edits.order: there is no scene "${id}".`);
      else if (!seen.has(id)) {
        seen.add(id);
        next.push(s);
      }
    }
    const left = scenes.filter((s) => !seen.has(s.id));
    if (left.length) problems.push(`edits.order leaves out ${left.map((s) => `"${s.id}"`).join(", ")}: list every scene, or remove the ones that go.`);
    scenes = [...next, ...left];
  }
  spec.scenes = scenes;

  for (const [k, v] of Object.entries(e.set ?? {})) {
    if (k === "scenes") {
      problems.push("edits.set can't hold scenes: send them in edits.scenes.");
      continue;
    }
    if (v === null) delete (spec as any)[k];
    else (spec as any)[k] = v;
  }
  return { spec, problems };
}
