// Voices for the voiceover picker: The Bridge's cast first, then the voices in the team's ElevenLabs account.
// POST { action: "add", id?, name? } adds a voice from ElevenLabs' shared Voice Library to that account, so it
// shows in the picker and presenters and voiceovers can use it (the connector's add_voice uses this).
import { body, handle, HttpError, json } from "./_lib/http";
import { requireUser } from "./_lib/db";
import { getKey } from "./_lib/keys";
import { accountVoices, addLibraryVoice } from "./_lib/audiogen";

export default handle(async (req) => {
  const me = await requireUser(req);
  if (req.method === "POST") {
    const b = await body<{ action?: string; id?: string; name?: string }>(req);
    if (b.action !== "add") throw new HttpError(400, "Unknown action.");
    const key = await getKey(me.db, "elevenlabs");
    return json(await addLibraryVoice(key, { id: b.id, name: b.name }));
  }
  const { data: chars } = await me.db.from("characters").select("data");
  const cast = (chars ?? [])
    .map((r: any) => r.data)
    .filter((c: any) => c?.voice?.voiceId)
    .map((c: any) => ({ id: c.voice.voiceId, name: c.name, label: `${c.name} · ${c.voice.voiceName ?? ""}`.trim(), role: c.role ?? "", settings: c.voice.settings ?? null, preview: c.voice.previewUrl ?? "", source: "bridge" }));
  let library: any[] = [];
  let note = "";
  try {
    const key = await getKey(me.db, "elevenlabs");
    library = (await accountVoices(key)).map((v: any) => ({ id: v.voice_id, name: v.name, label: v.name, role: [v.labels?.accent, v.labels?.gender, v.labels?.use_case].filter(Boolean).join(" · "), preview: v.preview_url ?? "", source: "elevenlabs" }));
  } catch (e) {
    note = (e as Error).message;
  }
  return json({ cast, library, note });
});
