#!/usr/bin/env node
// Headless renderer: draws a spec frame by frame with the same runtime the app uses, in Chromium
// via Playwright, and encodes with FFmpeg. Also makes contact sheets for review.
//
//   npm run build
//   node scripts/render.mjs spec.json --format 9:16 --out out.mp4 [--fps 30] [--audio mix.wav]
//   node scripts/render.mjs spec.json --format 16:9 --sheet sheet.jpg
//   node scripts/render.mjs spec.json --format 1:1 --frames 0.5,2,4 --frames-dir shots/
//   node scripts/render.mjs spec.json --format 16:9 --frozen [--hold 0.6]   (lists stretches that hold still)
//   options: --asset id=path/to/image.png (repeatable), --words words.json, --beats beats.json,
//            --look glass (override the spec's look), --palette brand|look, --theme light|dark|blue
import { createServer } from "node:http";
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { extname, join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const many = (name) => args.flatMap((a, i) => (a === `--${name}` ? [args[i + 1]] : []));
const specPath = args.find((a) => !a.startsWith("--") && args[args.indexOf(a) - 1]?.startsWith("--") !== true);
if (!specPath) {
  console.error("usage: node scripts/render.mjs spec.json [--format 9:16] [--out out.mp4] [--sheet sheet.jpg]");
  process.exit(1);
}
if (!existsSync(join(dist, "lab.html"))) {
  console.error("Build first: npm run build");
  process.exit(1);
}
const spec = JSON.parse(readFileSync(specPath, "utf8"));
if (opt("look")) spec.look = opt("look");
if (opt("palette")) spec.palette = opt("palette");
if (opt("theme")) {
  spec.theme = opt("theme");
  for (const sc of spec.scenes ?? []) delete sc.theme;
}
const format = opt("format", spec.format || "9:16");
const fps = Number(opt("fps", spec.fps || 30));

const local = new Map();
const assets = {};
for (const a of many("asset")) {
  const [id, p] = a.split("=");
  const key = `/__local/${encodeURIComponent(id)}${extname(p)}`;
  local.set(key, resolve(p));
  assets[id] = key;
}
const words = opt("words") ? JSON.parse(readFileSync(opt("words"), "utf8")) : undefined;
const beats = opt("beats") ? JSON.parse(readFileSync(opt("beats"), "utf8")) : undefined;

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml", ".json": "application/json", ".webp": "image/webp", ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime", ".wasm": "application/wasm" };
const server = createServer((req, res) => {
  const raw = (req.url || "/").split("?")[0];
  const url = decodeURIComponent(raw);
  // asset ids can hold "/" and "#" (library keys, full pages), so match the encoded path first
  const file = local.get(raw) ?? local.get(encodeURI(url)) ?? local.get(url) ?? join(dist, url === "/" ? "index.html" : url);
  if (!existsSync(file) || statSync(file).isDirectory()) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;

const browser = await chromium.launch();
const page = await browser.newPage();
page.on("console", (m) => m.type() === "error" && console.error("[page]", m.text()));
page.on("pageerror", (e) => console.error("[page]", e.message));
await page.goto(`http://127.0.0.1:${port}/lab.html`);
await page.waitForFunction(() => !!window.lab);
const info = await page.evaluate(([s, f, a, w, b]) => window.lab.load(s, f, a, w, b), [spec, format, assets, words, beats]);
console.log(`duration ${info.duration.toFixed(2)}s, ${info.timings.length} scenes`);

const toBuf = (dataUrl) => Buffer.from(dataUrl.split(",")[1], "base64");

const sheet = opt("sheet");
if (sheet) {
  const cols = Number(opt("cols", format === "16:9" ? 5 : 7));
  // --at 0.85 makes a storyboard: one frame per scene at that fraction of its length
  const at = opt("at") ? Number(opt("at")) : null;
  const times = at === null ? undefined : info.timings.map((tm) => ({ t: tm.start + tm.duration * at, label: tm.id }));
  const url = await page.evaluate(([c, ts, w]) => window.lab.sheet(ts, c, w), [cols, times, Number(opt("thumb", 280))]);
  writeFileSync(sheet, toBuf(url));
  console.log("sheet:", sheet);
}

const frames = opt("frames");
if (frames) {
  const dir = opt("frames-dir", "frames");
  mkdirSync(dir, { recursive: true });
  for (const t of frames.split(",").map(Number)) {
    const url = await page.evaluate(([tt]) => window.lab.frame(tt, "image/png"), [t]);
    const f = join(dir, `${format.replace(":", "x")}-${t.toFixed(2)}.png`);
    writeFileSync(f, toBuf(url));
    console.log("frame:", f);
  }
}

// --frozen: the frozen-time check from motion-video-kit's quality bar. Samples the video at 12 fps,
// measures how much each frame differs from the one before, and lists stretches that hold still for
// longer than --hold seconds (default 0.6), leaving out the last scene (the end card may rest).
if (args.includes("--frozen")) {
  const step = 1 / 12;
  const hold = Number(opt("hold", 0.6));
  const diffs = await page.evaluate(
    async ([dur, st]) => {
      const W = 192;
      const H = 108;
      const cv = new OffscreenCanvas(W, H);
      const g = cv.getContext("2d", { willReadFrequently: true });
      let prev = null;
      const out = [];
      for (let t = 0; t <= dur + 1e-6; t += st) {
        const url = await window.lab.frame(t, "image/jpeg", 0.7);
        const bmp = await createImageBitmap(await (await fetch(url)).blob());
        g.drawImage(bmp, 0, 0, W, H);
        const d = g.getImageData(0, 0, W, H).data;
        if (prev) {
          let sum = 0;
          for (let i = 0; i < d.length; i += 4) sum += Math.abs(d[i] - prev[i]) + Math.abs(d[i + 1] - prev[i + 1]) + Math.abs(d[i + 2] - prev[i + 2]);
          out.push({ t, v: sum / (W * H * 3) });
        }
        prev = d;
      }
      return out;
    },
    [info.duration, step],
  );
  const lastStart = info.timings.length > 1 ? info.timings[info.timings.length - 1].start : info.duration;
  const still = 0.12;
  const holds = [];
  let from = null;
  for (const d of diffs) {
    if (d.v < still) from ??= d.t - step;
    else if (from !== null) {
      if (d.t - step - from > hold && from < lastStart) holds.push([from, d.t - step]);
      from = null;
    }
  }
  if (from !== null && info.duration - from > hold && from < lastStart) holds.push([from, info.duration]);
  const sceneAt = (t) => info.timings.find((tm) => t >= tm.start && t < tm.start + tm.duration)?.id ?? "?";
  const total = holds.reduce((a, [x, y]) => a + (y - x), 0);
  console.log(holds.length ? `frozen: ${holds.length} still stretch(es) over ${hold}s, ${total.toFixed(1)}s in all:\n` + holds.map(([x, y]) => `- ${x.toFixed(2)}s to ${y.toFixed(2)}s (${(y - x).toFixed(2)}s) in scene "${sceneAt(x)}"`).join("\n") : `frozen: no still stretch over ${hold}s`);
}

const out = opt("out");
if (out) {
  const n = Math.round(info.duration * fps);
  const audio = opt("audio");
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(fps), "-i", "-", ...(audio ? ["-i", audio, "-c:a", "aac", "-b:a", "192k", "-shortest"] : []), "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], { stdio: ["pipe", "inherit", "inherit"] });
  const t0 = Date.now();
  for (let f = 0; f < n; f++) {
    const url = await page.evaluate(([tt]) => window.lab.frame(tt, "image/jpeg", 0.95), [f / fps]);
    if (!ff.stdin.write(toBuf(url))) await new Promise((r) => ff.stdin.once("drain", r));
    if (f % 60 === 0) process.stdout.write(`\rframe ${f}/${n}`);
  }
  ff.stdin.end();
  await new Promise((r) => ff.on("close", r));
  console.log(`\nvideo: ${out} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}

const warn = await page.evaluate(() => window.lab.warnings());
if (warn.length) console.log("warnings:\n- " + warn.join("\n- "));
await browser.close();
server.close();
