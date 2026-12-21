// Voiceover through ElevenLabs with word timings, stored as a project asset.
import { body, handle, HttpError, json } from "./_lib/http";
import { requireUser } from "./_lib/db";
import { getKey } from "./_lib/keys";
import { makeVoiceover } from "./_lib/audiogen";

export default handle(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "POST only");
  const me = await requireUser(req);
  const b = await body<{ projectId: string; text: string; voiceId: string; voiceName?: string; modelId?: string; settings?: any }>(req);
  if (!String(b.text ?? "").trim()) throw new HttpError(400, "Write the voiceover script first.");
  if (!b.voiceId) throw new HttpError(400, "Pick a voice.");
  const key = await getKey(me.db, "elevenlabs");
  return json(await makeVoiceover(me.db, key, { projectId: b.projectId, text: b.text, voiceId: b.voiceId, voiceName: b.voiceName, modelId: b.modelId, settings: b.settings }));
});
