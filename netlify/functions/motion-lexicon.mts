// Hear how a voice says a line with the team's pronunciation list, before it goes into a video.
import { body, handle, HttpError, json } from "./_lib/http";
import { requireUser } from "./_lib/db";
import { getKey } from "./_lib/keys";
import { dictionaryFor } from "./_lib/lexicon";
import { pickVoice, speak, VOICE_MODELS } from "./_lib/audiogen";

export default handle(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "POST only");
  const me = await requireUser(req);
  const b = await body<{ text?: string; voiceId?: string }>(req);
  const text = String(b.text ?? "").trim().slice(0, 300);
  if (!text) throw new HttpError(400, "Write a line to hear.");
  const key = await getKey(me.db, "elevenlabs");
  const voice = b.voiceId ? { id: b.voiceId } : await pickVoice(me.db, key);
  if (!voice) throw new HttpError(400, "Pick a voice.");
  const dict = await dictionaryFor(me.db, key);
  const out = await speak(key, VOICE_MODELS[0], voice.id, text, {}, dict.locator);
  return json({ audio: out.audio, mime: "audio/mpeg", rules: dict.rules, note: dict.error ?? null });
});
