// ElevenLabs Sound Effects: the studio's kit of cues (made once, shared by every video) and one-off sounds a
// spec asks for with "sfx:<description>".
import type { SupabaseClient } from "@supabase/supabase-js";
import { BUCKET } from "./db";
import { HttpError } from "./http";
import { SFX_KIT } from "../../../src/runtime/sfx";

const MODELS = ["eleven_text_to_sound_v3", ""];

/** One sound from a description. seconds 0.5–30, or undefined to let the model choose. */
export async function soundEffect(key: string, prompt: string, seconds?: number): Promise<{ buf: Buffer; model: string }> {
  const errors: string[] = [];
  for (const model of MODELS) {
    const res = await fetch("https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128", {
      method: "POST",
      headers: { "content-type": "application/json", "xi-api-key": key },
      body: JSON.stringify({
        text: prompt.slice(0, 450),
        ...(seconds ? { duration_seconds: Math.min(30, Math.max(0.5, seconds)) } : {}),
        prompt_influence: 0.45,
        ...(model ? { model_id: model } : {}),
      }),
    });
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 500) return { buf, model: model || "default" };
      errors.push("empty sound");
      continue;
    }
    const out: any = await res.json().catch(() => ({}));
    const msg = typeof out?.detail === "string" ? out.detail : out?.detail?.message ?? res.statusText;
    if (res.status === 401) throw new HttpError(400, `ElevenLabs refused the sound effect (401): ${msg}`);
    errors.push(`${model || "default"}: ${msg}`);
  }
  throw new HttpError(502, `ElevenLabs couldn't make that sound: ${errors.join(" · ")}`);
}

async function store(db: SupabaseClient, o: { projectId: string | null; name: string; path: string; buf: Buffer; meta: Record<string, unknown> }) {
  const up = await db.storage.from(BUCKET).upload(o.path, o.buf, { contentType: "audio/mpeg", upsert: false });
  if (up.error) throw new HttpError(500, up.error.message);
  const { data, error } = await db.from("motion_assets").insert({ project_id: o.projectId, kind: "audio", name: o.name.slice(0, 120), path: o.path, mime: "audio/mpeg", meta: o.meta }).select("*").single();
  if (error) throw new HttpError(500, error.message);
  return data;
}

/** Makes one cue of the shared kit (a team-library asset with meta.library "sfx"). */
export async function makeKitCue(db: SupabaseClient, key: string, cue: string) {
  const k = SFX_KIT[cue];
  if (!k) throw new HttpError(400, `There's no "${cue}" in the sound kit.`);
  const { buf, model } = await soundEffect(key, k.prompt, k.seconds);
  return store(db, {
    projectId: null,
    name: `Sound effect: ${cue}`,
    path: `motion/library/sfx/${cue}-${Date.now()}.mp3`,
    buf,
    meta: { library: "sfx", cue, prompt: k.prompt, duration: k.seconds, model, source: "elevenlabs", licence: { source: "elevenlabs", note: "Generated with ElevenLabs Sound Effects on the team's plan." } },
  });
}

/** Kit cues that exist, newest first per cue. */
export async function kitRows(db: SupabaseClient): Promise<Map<string, any>> {
  const { data } = await db.from("motion_assets").select("*").is("project_id", null).eq("meta->>library", "sfx").order("created_at", { ascending: false });
  const out = new Map<string, any>();
  for (const r of data ?? []) if (r.meta?.cue && !out.has(r.meta.cue)) out.set(r.meta.cue, r);
  return out;
}

/** Makes whichever of these cues the kit doesn't have yet. Returns how many were made. */
export async function ensureKit(db: SupabaseClient, key: string, cues: string[] = Object.keys(SFX_KIT)): Promise<number> {
  const have = await kitRows(db);
  const missing = cues.filter((c) => SFX_KIT[c] && !have.has(c));
  let made = 0;
  for (let i = 0; i < missing.length; i += 3) {
    const done = await Promise.allSettled(missing.slice(i, i + 3).map((c) => makeKitCue(db, key, c)));
    made += done.filter((d) => d.status === "fulfilled").length;
  }
  return made;
}

/** A sound a spec asked for in words ("sfx:cash register drawer opening"), kept with the video. */
export async function makeCustomSfx(db: SupabaseClient, key: string, projectId: string | null, prompt: string) {
  const { buf, model } = await soundEffect(key, prompt);
  return store(db, {
    projectId,
    name: `Sound effect: ${prompt.slice(0, 80)}`,
    path: `motion/${projectId ?? "library"}/sfx-${Date.now()}.mp3`,
    buf,
    meta: { sfx: true, prompt, model, source: "elevenlabs", licence: { source: "elevenlabs", note: "Generated with ElevenLabs Sound Effects on the team's plan." } },
  });
}
