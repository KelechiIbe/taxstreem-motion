// Sound made on the server: voiceovers (ElevenLabs text to speech with word timings) and music composed to length
// (Eleven Music). Each result is stored as a project asset. Shared by the voiceover button and autopilot.
import type { SupabaseClient } from "@supabase/supabase-js";
import { BUCKET } from "./db";
import { HttpError } from "./http";
import { dictionaryFor, type Locator } from "./lexicon";

export interface Word {
  text: string;
  start: number;
  end: number;
}

/**
 * The voice models tried in order: Eleven v4 (the most natural and expressive, takes delivery tags such as
 * [warmly]), then Eleven v3, then Multilingual v2 as the last resort (tags are stripped for it).
 */
export const VOICE_MODELS = ["eleven_v4", "eleven_v3", "eleven_multilingual_v2"];

const TAG = /\[[^\]\n]{1,40}\]/g;
const takesTags = (model: string) => /^eleven_v[34]/.test(model);

export async function speak(key: string, model: string, voiceId: string, text: string, s: any, dict?: Locator | null): Promise<{ audio: string; alignment: any }> {
  const expressive = takesTags(model);
  // the team's pronunciation list (NRS, LIRS, Rev360...) rides along with every request
  const locators = dict ? { pronunciation_dictionary_locators: [dict] } : {};
  const body = expressive
    ? { text, model_id: model, ...locators }
    : { text: text.replace(TAG, "").replace(/\s{2,}/g, " ").trim(), model_id: model, ...locators, voice_settings: { stability: s.stability ?? 0.5, similarity_boost: s.similarity ?? 0.8, style: s.style ?? 0.15, use_speaker_boost: s.speakerBoost ?? true, speed: s.speed ?? 1 } };
  const call = async (url: string, payload: unknown) => {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "xi-api-key": key }, body: JSON.stringify(payload) });
    const out: any = await res.json().catch(() => ({}));
    if (!res.ok || !out.audio_base64) {
      const msg = typeof out?.detail === "string" ? out.detail : out?.detail?.message ?? res.statusText;
      const err = new HttpError(res.status === 401 ? 400 : 502, `ElevenLabs (${model}): ${msg || "no audio"}`) as HttpError & { code?: number };
      err.code = res.status;
      throw err;
    }
    return { audio: out.audio_base64 as string, alignment: out.alignment ?? out.normalized_alignment };
  };
  try {
    return await call(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=mp3_44100_192`, body);
  } catch (e) {
    // the newest models are also served as a one-voice dialogue, with timings
    if (!expressive || (e as any).code === 401) throw e;
    return await call("https://api.elevenlabs.io/v1/text-to-dialogue/with-timestamps?output_format=mp3_44100_192", { inputs: [{ text, voice_id: voiceId }], model_id: model, ...locators });
  }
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
  const order = o.modelId && VOICE_MODELS.includes(o.modelId) ? VOICE_MODELS.slice(VOICE_MODELS.indexOf(o.modelId)) : o.modelId ? [o.modelId, ...VOICE_MODELS] : VOICE_MODELS;
  let got: { audio: string; alignment: any } | null = null;
  let model = "";
  const tried: string[] = [];
  const dict = await dictionaryFor(db, key);
  for (const m of order) {
    try {
      try {
        got = await speak(key, m, o.voiceId, text, s, dict.locator);
      } catch (e) {
        // a dictionary ElevenLabs no longer has shouldn't cost the voiceover
        if (!dict.locator || !/pronunciation|dictionar/i.test((e as Error).message)) throw e;
        dict.error = `the pronunciation list was skipped: ${(e as Error).message}`;
        dict.locator = null;
        got = await speak(key, m, o.voiceId, text, s, null);
      }
      model = m;
      break;
    } catch (e) {
      tried.push((e as Error).message);
      // a bad key or no credit won't get better with another model
      if ((e as any).code === 401 || (e as any).code === 402) throw e;
    }
  }
  if (!got) throw new HttpError(502, tried.join(" · ") || "ElevenLabs returned no audio.");
  const words = toWords(got.alignment);
  const duration = words.length ? words[words.length - 1].end : 0;
  const path = `motion/${o.projectId}/voice-${Date.now()}.mp3`;
  const up = await db.storage.from(BUCKET).upload(path, Buffer.from(got.audio, "base64"), { contentType: "audio/mpeg", upsert: false });
  if (up.error) throw new HttpError(500, up.error.message);
  const spoken = text.replace(TAG, "").replace(/\s{2,}/g, " ").trim();
  const name = `${o.voiceName || "Voiceover"}: ${spoken.slice(0, 48)}${spoken.length > 48 ? "…" : ""}`;
  const { data: asset, error } = await db
    .from("motion_assets")
    .insert({ project_id: o.projectId, kind: "voice", name, path, mime: "audio/mpeg", meta: { words, text: spoken, script: text, duration, voiceId: o.voiceId, voiceName: o.voiceName ?? "", model, source: "elevenlabs", pronunciation: dict.locator ? { rules: dict.rules, dictionary: dict.locator.pronunciation_dictionary_id } : dict.error ? { error: dict.error } : null } })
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

/** An ElevenLabs voice by id or by name (exact, then the start of the name), from the team's voices. */
export async function findVoice(key: string, wanted: string): Promise<{ id: string; name: string } | null> {
  const w = wanted.trim();
  if (!w) return null;
  const headers = { "xi-api-key": key };
  try {
    if (/^[A-Za-z0-9]{20}$/.test(w)) {
      const res = await fetch(`https://api.elevenlabs.io/v1/voices/${encodeURIComponent(w)}`, { headers });
      if (res.ok) {
        const v: any = await res.json();
        if (v?.voice_id) return { id: v.voice_id, name: v.name ?? w };
      }
    }
    const res = await fetch(`https://api.elevenlabs.io/v2/voices?page_size=50&search=${encodeURIComponent(w)}`, { headers });
    if (!res.ok) return null;
    const voices: any[] = ((await res.json()) as any).voices ?? [];
    const low = w.toLowerCase();
    const v = voices.find((x) => String(x.name).toLowerCase() === low) ?? voices.find((x) => String(x.name).toLowerCase().startsWith(low));
    return v ? { id: v.voice_id, name: v.name } : null;
  } catch {
    return null;
  }
}

/** A voice for autopilot: the one the plan names (from the cast or the team's ElevenLabs voices), else the first of The Bridge's cast with a voice, else a library voice. */
export async function pickVoice(db: SupabaseClient, key: string, wanted?: string): Promise<{ id: string; name: string; settings?: any } | null> {
  const { data: chars } = await db.from("characters").select("data");
  const cast = (chars ?? []).map((r: any) => r.data).filter((c: any) => c?.voice?.voiceId);
  const hit = wanted ? cast.find((c: any) => c.voice.voiceId === wanted || c.name?.toLowerCase() === wanted.toLowerCase()) : null;
  if (hit) return { id: hit.voice.voiceId, name: hit.name, settings: hit.voice.settings ?? undefined };
  // a voice the plan names that isn't in the cast: look it up in the team's ElevenLabs voices
  if (wanted) {
    const named = await findVoice(key, wanted);
    if (named) return named;
  }
  const c = cast[0];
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
  // delivery tags ([warmly], [excited]) aren't spoken: keep them out of captions and cuts
  return out.map((w) => ({ ...w, text: w.text.replace(/\[[^\]]*\]?|^[^\[]*\]/g, "") })).filter((w) => w.text.trim() && !/^\[.*\]$/.test(w.text));
}
