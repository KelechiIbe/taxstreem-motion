// The presenter's takes for a UGC video, in the background: for each talk scene, the stretch of the voiceover it
// covers is cut out with ffmpeg, and ElevenLabs' avatar model (Creatify Aurora 2) animates the presenter's
// portrait to it. The takes are stored as clips and the video gets a new version that uses them. Runs as the team
// member who asked (their Supabase session, so RLS applies).
import type { Config } from "@netlify/functions";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BUCKET, requireUser } from "./_lib/db";
import { getKey } from "./_lib/keys";
import { exec, ffmpegPath, ffprobe } from "./_lib/ffmpeg";
import { fetchBuffer } from "./_lib/media";
import { loadCast, takeKey, takeWindow } from "./_lib/cast";
import type { VideoSpec } from "../../src/runtime/types";

export const config: Config = { background: true };

const AVATAR_MODEL = "creatify-aurora-2";

export default async (req: Request) => {
  const { jobId } = (await req.json().catch(() => ({}))) as { jobId?: string };
  if (!jobId) return;
  let me;
  try {
    me = await requireUser(req);
  } catch (e) {
    console.error("avatar: not signed in", e);
    return;
  }
  const db = me.db;
  const { data: job } = await db.from("motion_jobs").select("*").eq("id", jobId).maybeSingle();
  if (!job || job.kind !== "avatar") return;
  const update = (fields: Record<string, unknown>) => db.from("motion_jobs").update({ ...fields, updated_at: new Date().toISOString() }).eq("id", jobId);
  const work = mkdtempSync(join(tmpdir(), "avatar-"));
  try {
    await update({ status: "running", message: "Getting the takes ready" });
    const { data: project } = await db.from("motion_projects").select("id, spec, version, title").eq("id", job.project_id).single();
    if (!project?.spec) throw new Error("The video has no build yet.");
    const spec = project.spec as VideoSpec;
    const talks = spec.scenes.map((sc, i) => ({ sc, i })).filter((x) => x.sc.type === "talk");
    if (!talks.length) {
      await update({ status: "done", message: "No talking scenes" });
      return;
    }
    const voiceId = spec.audio?.voice;
    if (!voiceId) throw new Error("A talking presenter needs the voiceover in their voice. Make it from the script, rebuild, then make the takes.");
    const { data: voice } = await db.from("motion_assets").select("*").eq("id", voiceId).single();
    if (!voice) throw new Error("The voiceover is missing.");
    const cast = await loadCast(db);
    const byId = new Map(cast.map((m) => [m.id, m] as const));
    const ff = ffmpegPath();
    const voiceFile = join(work, "voice.mp3");
    writeFileSync(voiceFile, await storageBytes(db, voice.path));
    const voiceDur = Number(voice.meta?.duration) || (await ffprobe(ff, voiceFile)).duration || 0;
    const key = await getKey(db, "elevenlabs");

    // takes already made for exactly this presenter, voice and stretch are kept
    const { data: existing } = await db.from("motion_assets").select("id, meta").eq("project_id", project.id).eq("kind", "video").not("meta->take", "is", null);
    const madeFor = new Map((existing ?? []).map((a: any) => [String(a.meta?.take?.key), a.id as string] as const));
    const plans = talks.map(({ sc, i }) => {
      const presenter = byId.get(String(sc.props?.presenter ?? ""));
      if (!presenter) throw new Error(`Scene "${sc.id}" names a presenter who isn't in the cast.`);
      if (!presenter.portrait) throw new Error(`${presenter.name} has no portrait yet.`);
      if (presenter.voice_id && voice.meta?.voiceId && presenter.voice_id !== voice.meta.voiceId)
        throw new Error(`The voiceover is in ${voice.meta.voiceName || "another voice"}, but ${presenter.name} speaks with ${presenter.voice_name || "their own voice"}. Make the voiceover in ${presenter.name}'s voice, then make the takes.`);
      const w = takeWindow(spec, i, voiceDur);
      return { sc, i, presenter, w, key: takeKey(presenter.id, voiceId, w) };
    });
    const todo = plans.filter((p) => !madeFor.has(p.key));
    let done = 0;
    const say = () => update({ message: `Making the presenter's takes (${done} of ${todo.length})` });
    await say();
    const portraits = new Map<string, { buf: Buffer; mime: string }>();
    for (const p of todo) {
      if (portraits.has(p.presenter.portrait!)) continue;
      const { data: a } = await db.from("motion_assets").select("path, mime").eq("id", p.presenter.portrait!).single();
      portraits.set(p.presenter.portrait!, { buf: await storageBytes(db, a!.path), mime: a!.mime || "image/jpeg" });
    }
    const failures: string[] = [];
    // two at a time: each take is a few minutes on ElevenLabs' side
    for (let k = 0; k < todo.length; k += 2) {
      await Promise.all(
        todo.slice(k, k + 2).map(async (p) => {
          try {
            const seg = join(work, `seg-${p.i}.mp3`);
            await cutVoice(ff, voiceFile, seg, p.w);
            const clip = await animate(key, portraits.get(p.presenter.portrait!)!, readFileSync(seg));
            const id = await storeTake(db, ff, work, project.id, p, clip, voiceId);
            madeFor.set(p.key, id);
          } catch (e) {
            failures.push(`${p.sc.id}: ${(e as Error).message}`);
          }
          done++;
          await say();
        }),
      );
    }

    // the latest version gets the takes (the team may have edited it meanwhile: only matching scenes change)
    const { data: latest } = await db.from("motion_projects").select("spec, version, title").eq("id", project.id).single();
    const next = structuredClone(latest!.spec as VideoSpec);
    let filled = 0;
    next.scenes.forEach((sc, i) => {
      if (sc.type !== "talk") return;
      const presenter = byId.get(String(sc.props?.presenter ?? ""));
      if (!presenter || next.audio?.voice !== voiceId) return;
      const id = madeFor.get(takeKey(presenter.id, voiceId, takeWindow(next, i, voiceDur)));
      if (id && sc.props.take !== id) {
        sc.props = { ...sc.props, take: id };
        filled++;
      }
    });
    let version: number | null = null;
    if (filled) version = await saveVersion(db, project.id, next, latest!.title, `Presenter takes (${filled})`);
    const msg = failures.length ? `${filled} take${filled === 1 ? "" : "s"} ready; ${failures.length} failed (${failures.join("; ")}).` : `The presenter's takes are in${version ? ` (version ${version})` : ""}.`;
    await db.from("motion_messages").insert({ project_id: project.id, role: "assistant", content: msg, data: { avatar: true, version } });
    await update({ status: failures.length && !filled ? "error" : "done", message: failures.length && !filled ? `Takes failed: ${failures[0]}` : `Takes ready${version ? ` (version ${version})` : ""}`, result: { version, filled, failures } });
  } catch (e) {
    console.error("avatar", e);
    await update({ status: "error", message: (e as Error).message.slice(0, 400) });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
};

async function storageBytes(db: any, path: string): Promise<Buffer> {
  const { data, error } = await db.storage.from(BUCKET).download(path);
  if (error || !data) throw new Error(`Couldn't read ${path}: ${error?.message ?? "missing"}`);
  return Buffer.from(await data.arrayBuffer());
}

/** The scene's stretch of the voice, exactly as long as the scene, with silence where the voice hasn't started. */
async function cutVoice(ff: string, voice: string, out: string, w: { from: number; to: number; lead: number; length: number }) {
  const len = w.length.toFixed(3);
  if (w.to - w.from < 0.05) {
    await exec(ff, ["-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", len, "-c:a", "libmp3lame", "-b:a", "128k", out]);
    return;
  }
  const af = [`atrim=start=${w.from.toFixed(3)}:end=${w.to.toFixed(3)}`, "asetpts=PTS-STARTPTS", ...(w.lead > 0 ? [`adelay=${Math.round(w.lead * 1000)}:all=1`] : []), "apad"].join(",");
  await exec(ff, ["-y", "-hide_banner", "-loglevel", "error", "-i", voice, "-af", af, "-t", len, "-ar", "44100", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "160k", out]);
}

/** Portrait + speech → a lip-synced talking clip, through ElevenLabs' Image & Video API. */
async function animate(key: string, portrait: { buf: Buffer; mime: string }, audio: Buffer): Promise<Buffer> {
  const res = await fetch("https://api.elevenlabs.io/v1/flows/video", {
    method: "POST",
    headers: { "xi-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({
      model_id: AVATAR_MODEL,
      image: { type: "inline_base64", content_base64: portrait.buf.toString("base64"), mime_type: portrait.mime },
      audio: { type: "inline_base64", content_base64: audio.toString("base64"), mime_type: "audio/mpeg" },
      resolution: "1080p",
    }),
  });
  const out: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const why = out?.detail?.message || out?.detail || out?.message || res.statusText;
    if (res.status === 402) throw new Error("ElevenLabs avatar video needs a Pro plan or higher on the team's ElevenLabs account.");
    throw new Error(`ElevenLabs couldn't start the take (${res.status}): ${typeof why === "string" ? why : JSON.stringify(why)}`);
  }
  const id = out.id ?? out.generation_id;
  const began = Date.now();
  while (Date.now() - began < 12 * 60_000) {
    await new Promise((r) => setTimeout(r, 5000));
    const g = await fetch(`https://api.elevenlabs.io/v1/flows/video/${encodeURIComponent(id)}`, { headers: { "xi-api-key": key } });
    const st: any = await g.json().catch(() => ({}));
    if (st.status === "completed" && st.content_url) return (await fetchBuffer(st.content_url, 200 * 1024 * 1024)).buf;
    if (st.status === "failed") throw new Error(st.error_message || st.failure_reason || "the take failed");
  }
  throw new Error("the take took too long");
}

async function storeTake(db: any, ff: string, work: string, projectId: string, p: { sc: any; i: number; presenter: any; w: any; key: string }, clip: Buffer, voiceId: string): Promise<string> {
  const src = join(work, `take-${p.i}.mp4`);
  writeFileSync(src, clip);
  // web-friendly H.264 at most 1080 wide, sound kept (muted in the video; the voiceover plays)
  const out = join(work, `take-${p.i}-web.mp4`);
  await exec(ff, ["-y", "-hide_banner", "-loglevel", "error", "-i", src, "-vf", "scale='min(1080,iw)':-2", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-c:a", "aac", "-b:a", "128k", out]);
  const probe = await ffprobe(ff, out);
  const poster = join(work, `take-${p.i}.jpg`);
  await exec(ff, ["-y", "-hide_banner", "-loglevel", "error", "-ss", "0.4", "-i", out, "-frames:v", "1", "-q:v", "3", poster]);
  const stamp = `${Date.now()}-${p.i}`;
  const path = `motion/${projectId}/take-${stamp}.mp4`;
  const ppath = `motion/${projectId}/take-${stamp}-poster.jpg`;
  const up = await db.storage.from(BUCKET).upload(path, readFileSync(out), { contentType: "video/mp4", upsert: false });
  if (up.error) throw new Error(up.error.message);
  await db.storage.from(BUCKET).upload(ppath, readFileSync(poster), { contentType: "image/jpeg", upsert: false });
  const { data, error } = await db
    .from("motion_assets")
    .insert({
      project_id: projectId,
      kind: "video",
      name: `Take: ${p.presenter.name}, ${p.sc.id}`.slice(0, 120),
      path,
      mime: "video/mp4",
      meta: {
        take: { key: p.key, presenter: p.presenter.id, scene: p.sc.id, ...p.w, voice: voiceId },
        width: probe.width,
        height: probe.height,
        duration: probe.duration,
        hasAudio: true,
        poster: ppath,
        bytes: statSync(out).size,
        source: "elevenlabs",
        model: AVATAR_MODEL,
        licence: { source: "elevenlabs", note: `AI-generated with ${AVATAR_MODEL} on the team's ElevenLabs plan; ${p.presenter.kind === "ai" ? "an invented presenter" : `${p.presenter.name}, who agreed to appear`}.` },
      },
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id;
}

async function saveVersion(db: any, projectId: string, spec: VideoSpec, title: string, note: string): Promise<number> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: cur } = await db.from("motion_projects").select("version").eq("id", projectId).single();
    const n = (cur?.version ?? 0) + 1;
    const { error } = await db.from("motion_versions").insert({ project_id: projectId, n, spec, note, source: "avatar" });
    if (error) {
      if (/duplicate/.test(error.message)) continue;
      throw new Error(error.message);
    }
    await db.from("motion_projects").update({ spec, version: n, title: spec.title || title }).eq("id", projectId);
    return n;
  }
  throw new Error("Couldn't save the new version.");
}
