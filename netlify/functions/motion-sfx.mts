// The studio's sound kit: makes the cues a video needs that the kit doesn't have yet (three per call, so each
// call stays short; the studio calls again until none are missing).
import { body, handle, HttpError, json } from "./_lib/http";
import { requireUser } from "./_lib/db";
import { getKey } from "./_lib/keys";
import { kitRows, makeKitCue } from "./_lib/sfxgen";
import { SFX_KIT } from "../../src/runtime/sfx";

export default handle(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "POST only");
  const me = await requireUser(req);
  const b = await body<{ cues?: string[] }>(req);
  const wanted = (Array.isArray(b.cues) && b.cues.length ? b.cues : Object.keys(SFX_KIT)).filter((c) => typeof c === "string" && SFX_KIT[c]);
  const have = await kitRows(me.db);
  const missing = wanted.filter((c) => !have.has(c));
  if (!missing.length) return json({ made: [], missing: [] });
  const key = await getKey(me.db, "elevenlabs");
  const batch = missing.slice(0, 3);
  const done = await Promise.allSettled(batch.map((c) => makeKitCue(me.db, key, c)));
  const made = done.flatMap((d) => (d.status === "fulfilled" ? [d.value] : []));
  const failed = done.flatMap((d, i) => (d.status === "rejected" ? [`${batch[i]}: ${(d.reason as Error).message}`] : []));
  if (!made.length && failed.length) throw new HttpError(502, failed[0]);
  return json({ made, missing: missing.slice(3), failed });
});
