#!/usr/bin/env node
// Imports the TaxStreem product screens library into the studio from a folder, signed in as a studio team member
// (the same row-level security as the app; no service key). It does what "Import library" in the studio does, for
// the whole library at once: every screen, its preview, its labels, its full-page picture, and the library's own
// guide, sheet and manifest. Run it again with a newer library and screens with the same key are replaced.
//
//   unzip every part into one folder, put the library's manifest.json (and screens.csv, README.md) at its top, then
//   MOTION_EMAIL=… MOTION_PASSWORD=… VITE_SUPABASE_URL=… VITE_SUPABASE_PUBLISHABLE_KEY=… \
//     node scripts/import-screens.mjs path/to/library [--only business/iphone] [--skip-existing] [--jobs 4]
import { readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { createClient } from "@supabase/supabase-js";

const require = createRequire(import.meta.url);
let sharp;
try {
  sharp = require("sharp");
} catch {
  console.error("This script needs sharp for the previews: npm i -g sharp");
  process.exit(1);
}

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const root = resolve(args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")) ?? ".");
const only = opt("only", "");
const skipExisting = args.includes("--skip-existing");
const jobs = Math.max(1, Number(opt("jobs", "4")));

const DIR = "motion/library/screens";
const BUCKET = "media";
const KEY = /^[a-z0-9-]+\/[a-z]+\/[a-z0-9-]+$/;

const url = process.env.VITE_SUPABASE_URL;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key || !process.env.MOTION_EMAIL || !process.env.MOTION_PASSWORD) {
  console.error("Set VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, MOTION_EMAIL and MOTION_PASSWORD.");
  process.exit(1);
}
const manifestPath = join(root, "manifest.json");
if (!existsSync(manifestPath)) {
  console.error(`No manifest.json in ${root}`);
  process.exit(1);
}

const sb = createClient(url, key, { auth: { persistSession: false } });
const { error: signErr } = await sb.auth.signInWithPassword({ email: process.env.MOTION_EMAIL, password: process.env.MOTION_PASSWORD });
if (signErr) {
  console.error(`Sign-in failed: ${signErr.message}`);
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const list = (manifest.screens ?? []).filter((s) => !only || s.key.startsWith(only));
const DEVICE_LABEL = { desktop: "Desktop", iphone: "iPhone", android: "Android phone", tablet: "Tablet" };
const title = (m) => `${m.product} · ${m.screen}${m.state ? ` · ${m.state}` : ""} · ${DEVICE_LABEL[m.device] ?? m.device}`;

const existing = new Map();
{
  // One request returns at most 1,000 rows, so read the library page by page.
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from("motion_assets").select("id, meta").is("project_id", null).eq("meta->>library", "screens").order("id").range(from, from + 999);
    if (error) throw error;
    for (const r of data) existing.set(r.meta.key, r);
    if (data.length < 1000) break;
  }
}

async function put(path, body, contentType) {
  for (let i = 0; i < 4; i++) {
    const { error } = await sb.storage.from(BUCKET).upload(path, body, { contentType, upsert: true });
    if (!error) return;
    if (i === 3) throw new Error(`${path}: ${error.message}`);
    await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
  }
}

let done = 0;
let added = 0;
let updated = 0;
const skipped = [];
const bytes = { png: 0, full: 0, preview: 0 };

async function one(s) {
  if (!KEY.test(s.key ?? "")) return void skipped.push(s.key || s.file);
  const file = join(root, s.file);
  if (!existsSync(file)) return void skipped.push(`${s.key} (picture missing)`);
  if (skipExisting && existing.has(s.key) && (!s.full_page || existing.get(s.key).meta.full)) return void done++;
  const png = readFileSync(file);
  const preview = await sharp(png).flatten({ background: "#ffffff" }).resize({ width: 1568, height: 1568, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 86 }).toBuffer();
  const path = `${DIR}/${s.key}.png`;
  const ppath = `${DIR}/${s.key}-preview.jpg`;
  const lpath = `${DIR}/${s.key}-labels.json`;
  await put(path, png, "image/png");
  await put(ppath, preview, "image/jpeg");
  bytes.png += png.length;
  bytes.preview += preview.length;
  let full;
  if (s.full_page?.file && existsSync(join(root, s.full_page.file))) {
    const fp = readFileSync(join(root, s.full_page.file));
    const fpath = `${DIR}/${s.key}--full.png`;
    await put(fpath, fp, "image/png");
    bytes.full += fp.length;
    full = { path: fpath, width: s.full_page.width, height: s.full_page.height, elements: (s.full_page.elements ?? []).length };
  }
  const labels = {
    key: s.key,
    elements: s.elements ?? [],
    text: s.visible_text ?? "",
    ...(full ? { full: { width: s.full_page.width, height: s.full_page.height, elements: s.full_page.elements ?? [] } } : {}),
  };
  await put(lpath, Buffer.from(JSON.stringify(labels)), "application/json");
  const meta = {
    library: "screens",
    key: s.key,
    product: s.product,
    productKey: s.product_key,
    module: s.module,
    screen: s.screen,
    state: s.state || null,
    device: s.device,
    caption: s.caption,
    tags: s.tags ?? [],
    url: s.url,
    width: s.width,
    height: s.height,
    preview: ppath,
    labels: lpath,
    business: s.business,
    elements: (s.elements ?? []).length,
    ...(full ? { full } : {}),
  };
  const row = { kind: "image", name: title(meta), path, mime: "image/png", meta };
  const had = existing.get(s.key);
  if (had) {
    const { error } = await sb.from("motion_assets").update(row).eq("id", had.id);
    if (error) throw new Error(`${s.key}: ${error.message}`);
    updated++;
  } else {
    const { data, error } = await sb.from("motion_assets").insert({ ...row, project_id: null }).select("id, meta").single();
    if (error) throw new Error(`${s.key}: ${error.message}`);
    existing.set(s.key, data);
    added++;
  }
  done++;
  if (done % 20 === 0 || done === list.length) console.log(`${done} of ${list.length} · ${s.key}`);
}

const queue = [...list];
await Promise.all(
  Array.from({ length: jobs }, async () => {
    while (queue.length) await one(queue.shift());
  }),
);

// the library's own files: the guide, the sheet of every screen and the whole manifest
const own = [
  ["README.md", `${DIR}/_library/README.md`, "text/markdown"],
  ["screens.csv", `${DIR}/_library/screens.csv`, "text/csv"],
  ["manifest.json", `${DIR}/_library/manifest.json`, "application/json"],
];
for (const [name, path, type] of own) {
  const f = join(root, name);
  if (existsSync(f)) await put(path, readFileSync(f), type);
  else console.log(`(no ${name} at the top of the folder; skipped)`);
}

const mb = (n) => (n / 1e6).toFixed(1);
console.log(`Done: ${added} added, ${updated} updated${skipped.length ? `, ${skipped.length} skipped (${skipped.join(", ")})` : ""}.`);
console.log(`Uploaded ${mb(bytes.png)} MB of screens, ${mb(bytes.full)} MB of full pages, ${mb(bytes.preview)} MB of previews.`);
