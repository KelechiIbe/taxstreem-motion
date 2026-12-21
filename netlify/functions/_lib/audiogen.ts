// Sound made on the server: voiceovers (ElevenLabs text to speech with word timings) and music composed to length
// (Eleven Music). Each result is stored as a project asset. Shared by the voiceover button and autopilot.
import type { SupabaseClient } from "@supabase/supabase-js";
import { BUCKET } from "./db";
import { HttpError } from "./http";

export interface Word {
  text: string;
  start: number;
  end: number;
}

export async function makeVoiceover(
  db: SupabaseClient,
  key: string,
  o: { projectId: string; text: string; voiceId: string; voiceName?: string; modelId?: string; settings?: any },
): Promise<any> {
  const text = o.text.trim();
  if (!text) throw new HttpError(400, "Write the voiceover script first.");
  if (text.length > 4500) throw new HttpError(400, "That script is too long for one take (4,500 characters). Split it.");
  const s = o.settings ?? {};
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(o.voiceId)}/with-timestamps?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "content-type": "application/json", "xi-api-key": key },
    body: JSON.stringify({
      text,
      model_id: o.modelId || "eleven_multilingual_v2",
      voice_settings: { stability: s.stability ?? 0.5, similarity_boost: s.similarity ?? 0.8, style: s.style ?? 0.15, use_speaker_boost: s.speakerBoost ?? true, speed: s.speed ?? 1 },
    }),
  });
  const out: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = typeof out?.detail === "string" ? out.detail : out?.detail?.message ?? res.statusText;
    throw new HttpError(res.status === 401 ? 400 : 502, `ElevenLabs: ${msg}`);
  }
  if (!out.audio_base64) throw new HttpError(502, "ElevenLabs returned no audio.");
  const words = toWords(out.alignment ?? out.normalized_alignment);
  const duration = words.length ? words[words.length - 1].end : 0;
  const path = `motion/${o.projectId}/voice-${Date.now()}.mp3`;
  const up = await db.storage.from(BUCKET).upload(path, Buffer.from(out.audio_base64, "base64"), { contentType: "audio/mpeg", upsert: false });
  if (up.error) throw new HttpError(500, up.error.message);
  const name = `${o.voiceName || "Voiceover"}: ${text.slice(0, 48)}${text.length > 48 ? "…" : ""}`;
  const { data: asset, error } = await db
    .from("motion_assets")
    .insert({ project_id: o.projectId, kind: "voice", name, path, mime: "audio/mpeg", meta: { words, text, duration, voiceId: o.voiceId, voiceName: o.voiceName ?? "", source: "elevenlabs" } })
    .select("*")
    .single();
  if (error) throw new HttpError(500, error.message);
  return asset;
}

/** An instrumental track composed to the video's length. The studio works out its beats the first time it plays it. */
export async function composeMusic(db: SupabaseClient, key: string, o: { projectId: string; prompt: string; seconds: number }): Promise<any> {
  const ms = Math.round(Math.min(300, Math.max(10, o.seconds)) * 1000);
  const res = await fetch("https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128", {
    method: "POST",
    headers: { "content-type": "application/json", "xi-api-key": key },
    body: JSON.stringify({ prompt: o.prompt.slice(0, 1800), music_length_ms: ms, force_instrumental: true }),
  });
  if (!res.ok) {
    const out: any = await res.json().catch(() => ({}));
    const msg = typeof out?.detail === "string" ? out.detail : out?.detail?.message ?? res.statusText;
    throw new HttpError(502, `ElevenLabs music: ${msg}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 1000) throw new HttpError(502, "ElevenLabs returned no music.");
  const path = `motion/${o.projectId}/music-${Date.now()}.mp3`;
  const up = await db.storage.from(BUCKET).upload(path, buf, { contentType: "audio/mpeg", upsert: false });
  if (up.error) throw new HttpError(500, up.error.message);
  const { data: asset, error } = await db
    .from("motion_assets")
    .insert({
      project_id: o.projectId,
      kind: "audio",
      name: `Music: ${o.prompt.slice(0, 60)}`,
      path,
      mime: "audio/mpeg",
      meta: { duration: ms / 1000, source: "elevenlabs", prompt: o.prompt, needsBeats: true, licence: { source: "elevenlabs", note: "Generated with Eleven Music on the team's ElevenLabs plan." } },
    })
    .select("*")
    .single();
  if (error) throw new HttpError(500, error.message);
  return asset;
}

/** A voice for autopilot: the one the plan names, else the first of The Bridge's cast with a voice, else a library voice. */
export async function pickVoice(db: SupabaseClient, key: string, wanted?: string): Promise<{ id: string; name: string; settings?: any } | null> {
  const { data: chars } = await db.from("characters").select("data");
  const cast = (chars ?? []).map((r: any) => r.data).filter((c: any) => c?.voice?.voiceId);
  const hit = wanted ? cast.find((c: any) => c.voice.voiceId === wanted || c.name?.toLowerCase() === wanted.toLowerCase()) : null;
  const c = hit ?? cast[0];
  if (c) return { id: c.voice.voiceId, name: c.name, settings: c.voice.settings ?? undefined };
  try {
    const res = await fetch("https://api.elevenlabs.io/v2/voices?page_size=50", { headers: { "xi-api-key": key } });
    const out: any = await res.json();
    const voices: any[] = out.voices ?? [];
    const v = voices.find((x) => /nigeria|african/i.test(`${x.labels?.accent ?? ""} ${x.name}`)) ?? voices[0];
    return v ? { id: v.voice_id, name: v.name } : null;
  } catch {
    return null;
  }
}

export function toWords(al: any): Word[] {
  if (!al?.characters) return [];
  const chars: string[] = al.characters;
  const st: number[] = al.character_start_times_seconds;
  const en: number[] = al.character_end_times_seconds;
  const out: Word[] = [];
  let cur = "";
  let s0 = 0;
  let e0 = 0;
  chars.forEach((ch, i) => {
    if (/\s/.test(ch)) {
      if (cur) out.push({ text: cur, start: s0, end: e0 });
      cur = "";
      return;
    }
    if (!cur) s0 = st[i];
    cur += ch;
    e0 = en[i];
  });
  if (cur) out.push({ text: cur, start: s0, end: e0 });
  return out;
}
