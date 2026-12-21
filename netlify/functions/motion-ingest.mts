// Adds a file the team's assistant licensed (usually from Envato) to a video, in the background: downloads it,
// unzips it, converts it with ffmpeg (clips to a 1080p H.264 MP4 under the storage limit with a poster frame,
// pictures to a JPEG with a preview, music and sounds to MP3), stores the licence certificate beside it, and
// fills the script's request. Runs as the team member who asked (their Supabase session, so RLS applies).
import type { Config } from "@netlify/functions";
import { spawn } from "node:child_process";
import { accessSync, chmodSync, closeSync, constants, copyFileSync, createWriteStream, existsSync, mkdtempSync, openSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { unzipSync } from "fflate";
import { BUCKET, requireUser } from "./_lib/db";

export const config: Config = { background: true };

const MAX_DOWNLOAD = 700 * 1024 * 1024;
// the function's temporary disk holds about 512 MB, shared with the ffmpeg copy and the converted clip: a clip bigger
// than this is converted by ffmpeg straight from the link instead of being saved first
const DISK_ROOM = 360 * 1024 * 1024;
const MAX_REMOTE = 3000 * 1024 * 1024;
const MAX_STORED = 48 * 1024 * 1024;
const VIDEO = /\.(mp4|mov|m4v|webm|mkv|avi)$/i;
const IMAGE = /\.(jpe?g|png|webp|tiff?|heic|avif)$/i;
const AUDIO = /\.(mp3|wav|aiff?|flac|m4a|aac|ogg)$/i;

export default async (req: Request) => {
  const { jobId } = (await req.json().catch(() => ({}))) as { jobId?: string };
  if (!jobId) return;
  let me;
  try {
    me = await requireUser(req);
  } catch (e) {
    console.error("ingest: not signed in", e);
    return;
  }
  const db = me.db;
  const { data: job } = await db.from("motion_jobs").select("*").eq("id", jobId).maybeSingle();
  if (!job || job.kind !== "fetch") return;
  const update = (fields: Record<string, unknown>) => db.from("motion_jobs").update({ ...fields, updated_at: new Date().toISOString() }).eq("id", jobId);
  const work = mkdtempSync(join(tmpdir(), "ingest-"));
  const input = job.input as {
    projectId: string;
    url?: string;
    uploadedPath?: string;
    kind: "photo" | "video" | "music" | "sfx";
    title: string;
    author?: string;
    itemUrl?: string;
    licenceUrl?: string;
    licenceText?: string;
    fills?: string;
    source?: string;
    by?: string;
    licensedFor?: string;
  };
  try {
    await update({ status: "running", message: `Downloading ${input.title}` });
    const { data: project } = await db.from("motion_projects").select("id, title, script").eq("id", input.projectId).single();
    if (!project) throw new Error("The video is gone.");

    // ---- the file: from the link, or from the upload the assistant made
    let file = join(work, "download");
    let name = "download";
    if (input.uploadedPath) {
      const { data, error } = await db.storage.from(BUCKET).download(input.uploadedPath);
      if (error || !data) throw new Error(`The uploaded file isn't there: ${error?.message ?? "missing"}. Upload it again with get_upload_link.`);
      writeFileSync(file, Buffer.from(await data.arrayBuffer()));
      name = input.uploadedPath.split("/").pop() ?? name;
    } else {
      const got = await downloadTo(input.url!, file, input.kind === "video");
      name = got.name;
      if (got.remote) {
        file = got.remote;
        await update({ message: `Converting ${input.title} straight from the link (it's large)` });
      }
    }
    const remote = /^https:\/\//i.test(file);

    // ---- a ZIP (Envato music and sound effects come zipped): pick the right file inside
    if (!remote && isZip(file)) {
      await update({ message: `Unzipping ${input.title}` });
      const picked = fromZip(file, input.kind, work);
      file = picked.path;
      name = picked.name;
    }

    const ff = ffmpegPath();
    const probe = await ffprobe(ff, file);
    const kind: "image" | "video" | "audio" = probe.video && !probe.duration ? "image" : probe.video && (VIDEO.test(name) || (probe.duration ?? 0) > 0.5) && input.kind !== "photo" ? "video" : probe.audio && !probe.video ? "audio" : IMAGE.test(name) || input.kind === "photo" ? "image" : probe.audio ? "audio" : "video";
    if ((input.kind === "music" || input.kind === "sfx") && kind !== "audio") throw new Error(`Expected a sound file but got ${kind === "image" ? "a picture" : "a video"} (${name}).`);
    if (input.kind === "photo" && kind !== "image") throw new Error(`Expected a photo but got ${kind === "audio" ? "a sound file" : "a video"} (${name}). Vector and PSD items need a JPG or PNG version.`);
    if (remote && kind !== "video") throw new Error(`${name} is too large for the studio to take in (only clips over ${Math.round(DISK_ROOM / 1048576)} MB are converted from the link).`);

    const uid = crypto.randomUUID().slice(0, 8);
    const base = `motion/${project.id}`;
    const meta: Record<string, unknown> = {
      source: input.source ?? "envato",
      title: input.title,
      credit: input.author ?? "",
      pageUrl: input.itemUrl ?? "",
      licensedFor: input.licensedFor ?? project.title,
      addedBy: input.by ? `${input.by} (via Claude)` : "Claude",
      originalName: name,
    };
    if (input.fills) meta.fills = input.fills;
    let path: string;
    let mime: string;
    let body: Buffer;

    if (kind === "video") {
      await update({ message: `Converting ${input.title} to a 1080p MP4` });
      const out = join(work, "clip.mp4");
      await convertVideo(ff, file, out, 1920, 22);
      if (statSync(out).size > MAX_STORED) await convertVideo(ff, file, out, 1280, 28);
      if (statSync(out).size > MAX_STORED) throw new Error("The clip is still over 48 MB at 720p. Pick a shorter clip.");
      const after = await ffprobe(ff, out);
      const poster = join(work, "poster.jpg");
      await exec(ff, ["-y", "-hide_banner", "-loglevel", "error", "-ss", String(Math.min(1, (after.duration ?? 3) / 3)), "-i", out, "-frames:v", "1", "-vf", "scale='min(960,iw)':-2", "-q:v", "4", poster]);
      path = `${base}/clip-${uid}.mp4`;
      mime = "video/mp4";
      body = readFileSync(out);
      const ppath = `${base}/clip-${uid}-poster.jpg`;
      await put(db, ppath, readFileSync(poster), "image/jpeg");
      Object.assign(meta, { width: after.width, height: after.height, duration: round(after.duration), hasAudio: after.audio, poster: ppath });
    } else if (kind === "image") {
      await update({ message: `Preparing ${input.title}` });
      const keep = /\.(jpe?g|png|webp)$/i.test(name) && statSync(file).size <= 25 * 1024 * 1024 && Math.max(probe.width ?? 0, probe.height ?? 0) <= 8000;
      let src = file;
      let ext = (name.match(/\.([a-z0-9]+)$/i)?.[1] ?? "jpg").toLowerCase().replace("jpeg", "jpg");
      if (!keep) {
        src = join(work, "image.jpg");
        await exec(ff, ["-y", "-hide_banner", "-loglevel", "error", "-i", file, "-frames:v", "1", "-vf", "scale='min(4096,iw)':'min(4096,ih)':force_original_aspect_ratio=decrease", "-q:v", "2", src]);
        ext = "jpg";
      }
      const prev = join(work, "preview.jpg");
      await exec(ff, ["-y", "-hide_banner", "-loglevel", "error", "-i", src, "-frames:v", "1", "-vf", "scale='min(1568,iw)':'min(1568,ih)':force_original_aspect_ratio=decrease", "-q:v", "3", prev]);
      const dims = await ffprobe(ff, src);
      path = `${base}/img-${uid}.${ext}`;
      mime = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
      body = readFileSync(src);
      const ppath = `${base}/img-${uid}-preview.jpg`;
      await put(db, ppath, readFileSync(prev), "image/jpeg");
      Object.assign(meta, { width: dims.width, height: dims.height, preview: ppath });
    } else {
      await update({ message: `Preparing ${input.title}` });
      let src = file;
      if (!/\.mp3$/i.test(name) || statSync(file).size > MAX_STORED) {
        src = join(work, "sound.mp3");
        await exec(ff, ["-y", "-hide_banner", "-loglevel", "error", "-i", file, "-vn", "-c:a", "libmp3lame", "-b:a", "192k", src]);
      }
      path = `${base}/${input.kind === "sfx" ? "sfx" : "music"}-${uid}.mp3`;
      mime = "audio/mpeg";
      body = readFileSync(src);
      const after = await ffprobe(ff, src);
      Object.assign(meta, { duration: round(after.duration) });
      if (input.kind !== "sfx") meta.needsBeats = true;
      else meta.sfx = true;
    }

    await update({ message: `Saving ${input.title}` });
    await put(db, path, body, mime);

    // ---- the licence certificate, kept with the file
    const licence = await keepLicence(db, base, uid, input);
    if (licence) meta.licence = licence;

    const { data: asset, error } = await db
      .from("motion_assets")
      .insert({ project_id: project.id, kind, name: input.title.slice(0, 200), path, mime, meta })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    // ---- the scene that asked for it gets it
    let filled = false;
    if (input.fills && project.script?.scenes?.length) {
      const scenes = project.script.scenes.map((sc: any) => {
        const media = (sc.media ?? []).map((m: string) => (m === input.fills ? ((filled = true), asset.id) : m));
        return { ...sc, media };
      });
      if (filled) await db.from("motion_projects").update({ script: { ...project.script, scenes } }).eq("id", project.id);
    }
    if (input.uploadedPath) await db.storage.from(BUCKET).remove([input.uploadedPath]);
    const what = kind === "video" ? "clip" : kind === "image" ? "photo" : input.kind === "sfx" ? "sound effect" : "music";
    await db.from("motion_messages").insert({
      project_id: project.id,
      role: "system",
      content: `${input.by ?? "The team"}'s assistant added the ${what} "${input.title}"${input.source === "envato" || !input.source ? " from Envato" : ""}${licence ? " with its licence" : ""}${filled ? ", in the scene that asked for it" : ""}.`,
      data: { asset: asset.id, via: "Claude" },
    });
    await update({ status: "done", message: `Added ${input.title}`, result: { assetId: asset.id, kind, filled } });
  } catch (e) {
    console.error("ingest failed", e);
    await update({ status: "error", message: `Couldn't add ${input.title}: ${(e as Error).message}`.slice(0, 500) });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
};

// ---------------------------------------------------------------- downloading

async function downloadTo(url: string, file: string, video = false): Promise<{ name: string; remote?: string }> {
  if (!/^https:\/\//i.test(url)) throw new Error("The download link must be https.");
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok || !res.body) throw new Error(`The download link answered ${res.status}. Links from Envato expire after a while: download it again and pass the new link.`);
  const len = Number(res.headers.get("content-length") || 0);
  const cd = res.headers.get("content-disposition") ?? "";
  const fromHeader = cd.match(/filename\*=UTF-8''([^;]+)/i)?.[1] ?? cd.match(/filename="?([^";]+)"?/i)?.[1];
  const fromUrl = decodeURIComponent(new URL(res.url || url).pathname.split("/").pop() ?? "");
  const name = (fromHeader ? decodeURIComponent(fromHeader) : fromUrl) || "download";
  const max = video ? MAX_REMOTE : MAX_DOWNLOAD;
  if (len > max) throw new Error(`The file is ${Math.round(len / 1048576)} MB; the studio takes up to ${Math.round(max / 1048576)} MB.`);
  // a big clip doesn't fit on the temporary disk: ffmpeg reads it from the link (it only needs the first minute)
  if (video && len > DISK_ROOM) {
    await res.body.cancel().catch(() => {});
    return { name, remote: res.url || url };
  }
  let seen = 0;
  let tooBig = false;
  const counted = Readable.fromWeb(res.body as any).on("data", (c: Buffer) => {
    seen += c.length;
    if (seen > (video ? DISK_ROOM : MAX_DOWNLOAD)) {
      tooBig = true;
      counted.destroy(new Error(`The file is over ${Math.round((video ? DISK_ROOM : MAX_DOWNLOAD) / 1048576)} MB.`));
    }
  });
  try {
    await pipeline(counted, createWriteStream(file));
  } catch (e) {
    if (!(video && tooBig)) throw e;
    rmSync(file, { force: true });
    return { name, remote: res.url || url }; // no size given up front: switch to reading from the link
  }
  return { name };
}

function isZip(file: string): boolean {
  const fd = openSync(file, "r");
  const b = Buffer.alloc(4);
  try {
    readSync(fd, b, 0, 4, 0);
  } finally {
    closeSync(fd);
  }
  return b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
}

/** The file inside an Envato ZIP that fits: the full-length MP3 for music, the biggest clip or picture otherwise. */
function fromZip(zipPath: string, kind: string, work: string): { path: string; name: string } {
  const zip = readFileSync(zipPath);
  const entries: { name: string; size: number }[] = [];
  unzipSync(zip, {
    filter: (f) => {
      if (!/(^|\/)(__MACOSX|\.)/.test(f.name) && !f.name.endsWith("/")) entries.push({ name: f.name, size: f.originalSize });
      return false;
    },
  });
  const want = kind === "photo" ? IMAGE : kind === "video" ? VIDEO : AUDIO;
  const fits = entries.filter((e) => want.test(e.name) && e.size <= MAX_DOWNLOAD);
  if (!fits.length) throw new Error(`The ZIP has no ${kind === "photo" ? "JPG or PNG" : kind === "video" ? "video" : "audio"} file (it has ${entries.slice(0, 6).map((e) => e.name).join(", ") || "nothing readable"}).`);
  const score = (e: { name: string; size: number }) => {
    const n = e.name.toLowerCase();
    let s = Math.log10(e.size + 1);
    if (kind === "music" || kind === "sfx") {
      if (/\.mp3$/.test(n)) s += 3;
      if (/(full|main|original|master)/.test(n)) s += 4;
      if (/(loop|short|cut|edit|stinger|sting|bumper|preview|underscore|\b\d{2}s\b|\b\d{2}\s?sec)/.test(n)) s -= 4;
    }
    return s;
  };
  const best = fits.sort((a, b) => score(b) - score(a))[0];
  const out = unzipSync(zip, { filter: (f) => f.name === best.name });
  const data = out[best.name];
  if (!data) throw new Error(`Couldn't unpack ${best.name} (an unusual ZIP compression).`);
  const name = best.name.split("/").pop()!;
  const path = join(work, `unzipped-${name.replace(/[^a-zA-Z0-9._-]+/g, "-")}`);
  writeFileSync(path, data);
  return { path, name };
}

// ---------------------------------------------------------------- ffmpeg

let ffmpegCached: string | null = null;
function ffmpegPath(): string {
  if (ffmpegCached) return ffmpegCached;
  const cands: string[] = [];
  try {
    const p = createRequire(import.meta.url)("ffmpeg-static");
    if (typeof p === "string") cands.push(p);
  } catch {
    /* not resolvable from the bundle */
  }
  cands.push(join(process.cwd(), "node_modules/ffmpeg-static/ffmpeg"), "/var/task/node_modules/ffmpeg-static/ffmpeg");
  const found = cands.find((c) => existsSync(c));
  if (!found) throw new Error("ffmpeg isn't available on the server.");
  try {
    accessSync(found, constants.X_OK);
    ffmpegCached = found;
  } catch {
    const copy = join(tmpdir(), "ffmpeg");
    if (!existsSync(copy)) copyFileSync(found, copy);
    chmodSync(copy, 0o755);
    ffmpegCached = copy;
  }
  return ffmpegCached;
}

function exec(bin: string, args: string[], timeoutMs = 10 * 60_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err = (err + d.toString()).slice(-20000)));
    const timer = setTimeout(() => p.kill("SIGKILL"), timeoutMs);
    p.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    p.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(err);
      else reject(new Error(`ffmpeg failed: ${err.split("\n").filter(Boolean).slice(-2).join(" ").slice(0, 300)}`));
    });
  });
}

interface Probe {
  duration?: number;
  width?: number;
  height?: number;
  video: boolean;
  audio: boolean;
}

/** What ffmpeg says about a file (ffmpeg -i always exits with an error when given no output; the stderr is what we want). */
async function ffprobe(bin: string, file: string): Promise<Probe> {
  const raw = await new Promise<string>((resolve, reject) => {
    const p = spawn(bin, ["-hide_banner", "-i", file], { stdio: ["ignore", "ignore", "pipe"] });
    let s = "";
    p.stderr.on("data", (d) => (s = (s + d.toString()).slice(-40000)));
    p.on("close", () => resolve(s));
    p.on("error", reject);
  });
  const d = raw.match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/);
  const duration = d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : undefined;
  const vline = raw.split("\n").find((l) => /Stream #.*Video:/.test(l) && !/attached pic/.test(l)) ?? "";
  const dims = vline.match(/\b(\d{2,5})x(\d{2,5})\b/);
  let width = dims ? Number(dims[1]) : undefined;
  let height = dims ? Number(dims[2]) : undefined;
  const rot = raw.match(/rotation of (-?\d+(?:\.\d+)?) degrees/);
  if (rot && Math.abs(Math.round(Number(rot[1]))) % 180 === 90 && width && height) [width, height] = [height, width];
  const still = /Video: (mjpeg|png|webp|tiff|bmp|gif)/.test(vline) && (!duration || duration < 0.1 || /image2|png_pipe|jpeg_pipe|webp_pipe|tiff_pipe/.test(raw));
  return { duration: still ? undefined : duration, width, height, video: !!vline, audio: /Stream #.*Audio:/.test(raw) };
}

/** Any clip to a web-friendly H.264 MP4: long side at most maxSide, at most 30 fps, at most 60 seconds. */
function convertVideo(bin: string, src: string, out: string, maxSide: number, crf: number) {
  const scale = `scale='if(gte(iw,ih),min(${maxSide},iw),-2)':'if(gte(iw,ih),-2,min(${maxSide},ih))'`;
  return exec(bin, ["-y", "-hide_banner", "-loglevel", "error", "-i", src, "-t", "60", "-map", "0:v:0", "-map", "0:a:0?", "-vf", scale, "-fpsmax", "30", "-c:v", "libx264", "-preset", "veryfast", "-crf", String(crf), "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-c:a", "aac", "-b:a", "128k", "-ac", "2", out]);
}

// ---------------------------------------------------------------- storage and licences

async function put(db: any, path: string, data: Buffer, type: string) {
  const { error } = await db.storage.from(BUCKET).upload(path, data, { contentType: type, upsert: false });
  if (error) throw new Error(`Couldn't store ${path.split("/").pop()}: ${error.message}`);
}

async function keepLicence(db: any, base: string, uid: string, input: { licenceUrl?: string; licenceText?: string; itemUrl?: string; licensedFor?: string; source?: string; title: string }) {
  const at = new Date().toISOString();
  if (input.licenceUrl) {
    try {
      const res = await fetch(input.licenceUrl, { redirect: "follow" });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 10 * 1024 * 1024) throw new Error("too big");
      const type = res.headers.get("content-type") || "application/octet-stream";
      const ext = /pdf/.test(type) || buf.subarray(0, 4).toString() === "%PDF" ? "pdf" : /html/.test(type) ? "html" : "txt";
      const path = `${base}/licence-${uid}.${ext}`;
      await put(db, path, buf, ext === "pdf" ? "application/pdf" : ext === "html" ? "text/html" : "text/plain");
      return { source: input.source ?? "envato", itemUrl: input.itemUrl ?? "", certificate: path, licensedFor: input.licensedFor ?? "", at };
    } catch (e) {
      // the file still goes in; the missing certificate is noted so someone can fetch it from Envato
      return { source: input.source ?? "envato", itemUrl: input.itemUrl ?? "", licensedFor: input.licensedFor ?? "", at, note: `The certificate link didn't download (${(e as Error).message}); get it from Envato's download history.` };
    }
  }
  if (input.licenceText) {
    const path = `${base}/licence-${uid}.txt`;
    await put(db, path, Buffer.from(input.licenceText.slice(0, 20000), "utf8"), "text/plain");
    return { source: input.source ?? "envato", itemUrl: input.itemUrl ?? "", certificate: path, licensedFor: input.licensedFor ?? "", at };
  }
  if (input.itemUrl) return { source: input.source ?? "envato", itemUrl: input.itemUrl, licensedFor: input.licensedFor ?? "", at };
  return null;
}

const round = (n?: number) => (n == null ? undefined : Math.round(n * 100) / 100);

/** For the local tests in scripts/. */
export const _internals = { fromZip, ffprobe, convertVideo, ffmpegPath, exec, isZip };
