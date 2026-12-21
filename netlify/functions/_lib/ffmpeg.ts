// ffmpeg for the background functions that need it (a static GPL build run as a separate program). The function
// must list ffmpeg-static in netlify.toml (external_node_modules and included_files).
import { spawn } from "node:child_process";
import { accessSync, chmodSync, constants, copyFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

let ffmpegCached: string | null = null;
export function ffmpegPath(): string {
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

export function exec(bin: string, args: string[], timeoutMs = 10 * 60_000): Promise<string> {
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

export interface Probe {
  duration?: number;
  width?: number;
  height?: number;
  video: boolean;
  audio: boolean;
}

/** What ffmpeg says about a file (ffmpeg -i always exits with an error when given no output; the stderr is what we want). */
export async function ffprobe(bin: string, file: string): Promise<Probe> {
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

