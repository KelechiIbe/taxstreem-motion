// The cast of presenters: portraits for a new AI-made presenter (ElevenLabs image models), saving a presenter
// (an AI-made face, or a real person's own photo with their consent) with the voice they speak in, and changing one
// (the connector's add_presenter and update_presenter use these too).
import { body, handle, HttpError, json } from "./_lib/http";
import { BUCKET, requireUser } from "./_lib/db";
import { getKey } from "./_lib/keys";
import { generateImage } from "./_lib/media";

const PORTRAIT_MODEL = "gemini-3-pro-image";

/** The framing every portrait needs: the avatar model animates a front-facing face best. */
const framing = (who: string) =>
  `Vertical 9:16 photo of ${who}, looking straight into the camera and about to speak, head and shoulders in frame with some space above the head, face well lit by soft daylight, real skin texture, natural expression, sharp focus on the eyes, shallow depth of field, taken with a modern phone's front camera like a creator's selfie video. Nigerian setting. No text, no logos, no watermark, no hands in front of the face.`;

interface Body {
  action: "portraits" | "save" | "portrait" | "update";
  prompt?: string;
  count?: number;
  id?: string;
  name?: string;
  kind?: "ai" | "person";
  role?: string;
  style?: string;
  path?: string;
  voiceId?: string;
  voiceName?: string;
  consent?: { statement?: string };
  /** A character sheet (front, side and back views) kept with the presenter as a reference picture. */
  sheetPath?: string;
  active?: boolean;
}

export default handle(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "POST only");
  const me = await requireUser(req);
  const db = me.db;
  const b = await body<Body>(req);

  if (b.action === "portraits") {
    const who = String(b.prompt ?? "").trim();
    if (who.length < 8) throw new HttpError(400, "Describe the presenter first (age, look, clothes, where they are).");
    const key = await getKey(db, "elevenlabs");
    const n = Math.min(4, Math.max(1, Number(b.count) || 3));
    const made = await Promise.allSettled(
      Array.from({ length: n }, async (_, i) => {
        let img;
        try {
          img = await generateImage(key, framing(who), "9:16", PORTRAIT_MODEL);
        } catch {
          img = await generateImage(key, framing(who), "9:16");
        }
        const path = `motion/library/cast/drafts/${Date.now()}-${i}.${img.mime.includes("png") ? "png" : "jpg"}`;
        const up = await db.storage.from(BUCKET).upload(path, img.buf, { contentType: img.mime, upsert: false });
        if (up.error) throw new Error(up.error.message);
        return { path, mime: img.mime };
      }),
    );
    const options = made.flatMap((m) => (m.status === "fulfilled" ? [m.value] : []));
    if (!options.length) throw new HttpError(502, (made[0] as PromiseRejectedResult).reason?.message ?? "ElevenLabs made no portraits.");
    return json({ options, prompt: framing(who) });
  }

  if (b.action === "save") {
    const name = String(b.name ?? "").trim().slice(0, 60);
    if (!name) throw new HttpError(400, "Give the presenter a name.");
    const kind = b.kind === "person" ? "person" : "ai";
    const statement = String(b.consent?.statement ?? "").trim();
    if (kind === "person" && statement.length < 10) throw new HttpError(400, "A real person needs their consent recorded: who agreed, and to what.");
    const portrait = b.path ? await portraitAsset(db, b.path, name) : null;
    const { data, error } = await db
      .from("motion_cast")
      .insert({
        name,
        kind,
        role: String(b.role ?? "").slice(0, 200),
        style: String(b.style ?? "").slice(0, 300),
        prompt: kind === "ai" ? String(b.prompt ?? "").slice(0, 1000) : null,
        portrait,
        voice_id: b.voiceId || null,
        voice_name: b.voiceName || null,
        consent: kind === "person" ? { by: me.name, statement, at: new Date().toISOString() } : null,
      })
      .select("*")
      .single();
    if (error) throw new HttpError(500, error.message);
    if (b.sheetPath) await sheetAsset(db, b.sheetPath, data.id, name);
    return json(data);
  }

  if (b.action === "update") {
    if (!b.id) throw new HttpError(400, "Which presenter?");
    const { data: m } = await db.from("motion_cast").select("id, name").eq("id", b.id).single();
    if (!m) throw new HttpError(404, "That presenter isn't in the cast.");
    const name = b.name !== undefined ? String(b.name).trim().slice(0, 60) : m.name;
    if (!name) throw new HttpError(400, "A presenter needs a name.");
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (b.name !== undefined) patch.name = name;
    if (b.role !== undefined) patch.role = String(b.role).slice(0, 200);
    if (b.style !== undefined) patch.style = String(b.style).slice(0, 300);
    if (b.voiceId !== undefined) {
      patch.voice_id = b.voiceId || null;
      patch.voice_name = b.voiceId ? b.voiceName || null : null;
    }
    if (b.active !== undefined) patch.active = !!b.active;
    if (b.path) patch.portrait = await portraitAsset(db, b.path, name);
    const { data, error } = await db.from("motion_cast").update(patch).eq("id", b.id).select("*").single();
    if (error) throw new HttpError(500, error.message);
    if (b.sheetPath) await sheetAsset(db, b.sheetPath, b.id, name);
    return json(data);
  }

  if (b.action === "portrait") {
    if (!b.id || !b.path) throw new HttpError(400, "Which presenter, and which photo?");
    const { data: m } = await db.from("motion_cast").select("id, name").eq("id", b.id).single();
    if (!m) throw new HttpError(404, "That presenter isn't in the cast.");
    const portrait = await portraitAsset(db, b.path, m.name);
    const { data, error } = await db.from("motion_cast").update({ portrait, updated_at: new Date().toISOString() }).eq("id", b.id).select("*").single();
    if (error) throw new HttpError(500, error.message);
    return json(data);
  }

  throw new HttpError(400, "Unknown action");
});

/** Moves a draft or uploaded photo into the cast folder and records it as a team-library image. */
async function portraitAsset(db: any, path: string, name: string): Promise<string> {
  return keepPicture(db, path, "portrait", `Presenter: ${name}`, { library: "cast" });
}

/** Keeps a character sheet with a presenter (a team-library image tied to them; the latest one is theirs). */
async function sheetAsset(db: any, path: string, castId: string, name: string): Promise<string> {
  return keepPicture(db, path, "sheet", `Character sheet: ${name}`, { library: "cast", cast: castId, view: "sheet" });
}

async function keepPicture(db: any, path: string, prefix: string, label: string, meta: Record<string, string>): Promise<string> {
  if (!/^motion\/library\/cast\/(drafts|uploads)\/[\w.-]+$/.test(path)) throw new HttpError(400, "That photo isn't in the cast folder.");
  const ext = (path.split(".").pop() || "jpg").toLowerCase();
  const dest = `motion/library/cast/${prefix}-${Date.now()}.${ext}`;
  const mv = await db.storage.from(BUCKET).move(path, dest);
  if (mv.error) throw new HttpError(400, `Couldn't keep the photo (was it uploaded?): ${mv.error.message}`);
  const mime = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  const { data, error } = await db
    .from("motion_assets")
    .insert({ project_id: null, kind: "image", name: label.slice(0, 120), path: dest, mime, meta })
    .select("id")
    .single();
  if (error) throw new HttpError(500, error.message);
  return data.id;
}
