// Adds or updates one screen of the product screens library, the way "Import library" stores it: the picture as a
// PNG, a JPEG preview of at most 1568 px (what Claude looks at), the labels file with the screen's parts and text,
// the full-page picture when there is one, and the motion_assets row (project_id null, meta.library "screens").
// The connector's add_screen and update_screen tools call it. Runs as the signed-in team member, so RLS applies.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BUCKET, download, requireUser } from "./_lib/db";
import { body, handle, HttpError, json } from "./_lib/http";
import { exec, ffmpegPath, ffprobe } from "./_lib/ffmpeg";
import { fetchBuffer } from "./_lib/media";
import { SCREEN_INCOMING, ScreenSaveSchema, videosShowing, type ScreenSave, type ScreenSaveResult } from "./_lib/screenlib";
import { DEVICES, screenFiles, screenLabelsFile, screenMetaFor, screenRow, type ScreenDevice, type ScreenFacts, type ScreenFullFacts, type ScreenLabels, type ScreenMeta } from "../../src/runtime/screens";
import { allRows } from "../../src/runtime/pages";
import { PRODUCTS } from "../../src/runtime/videotypes";

const MAX_IMAGE = 40 * 1024 * 1024;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

type Source = NonNullable<ScreenSave["image"]>;

export default handle(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "POST only");
  const me = await requireUser(req);
  const parsed = ScreenSaveSchema.safeParse(await body(req));
  if (!parsed.success) throw new HttpError(400, parsed.error.issues.map((i) => `${i.path.map(String).join(".") || "request"}: ${i.message}`).join("; "));
  const out = await saveScreen(me.db, parsed.data);
  return json(out);
});

async function saveScreen(db: SupabaseClient, r: ScreenSave): Promise<ScreenSaveResult> {
  const [productKey, device] = r.key.split("/") as [string, ScreenDevice];
  if (!DEVICES.includes(device)) throw new HttpError(400, `The key's middle part is the device: one of ${DEVICES.join(", ")}.`);
  const library = await libraryRows(db);
  const had = library.find((a) => a.meta?.key === r.key);
  if (r.mode === "add" && had) throw new HttpError(409, `The library already has ${r.key} ("${had.name}"). Use update_screen to change it.`);
  if (r.mode === "update" && !had) throw new HttpError(404, `The library has no screen ${r.key}. find_screens shows the keys; add_screen adds a new one.`);
  if (r.mode === "add") {
    const missing: string[] = (["module", "screen", "caption"] as const).filter((k) => !r[k]?.trim());
    if (!r.image) missing.unshift("image");
    if (missing.length) throw new HttpError(400, `A new screen needs ${missing.join(", ")}.`);
  }
  if (r.full_page?.elements && !r.full_page.image && !had?.meta?.full) throw new HttpError(400, "This screen has no full page yet, so its parts need the full-page picture too (full_page.image).");

  const old: ScreenMeta | undefined = had?.meta;
  const oldLabels: ScreenLabels = old?.labels ? await download(db, old.labels).then((b) => JSON.parse(b.toString("utf8"))).catch(() => ({ key: r.key, elements: [] })) : { key: r.key, elements: [] };
  const at = screenFiles(r.key);
  const notes: string[] = [];
  const work = mkdtempSync(join(tmpdir(), "screen-"));
  const incoming: string[] = [];
  try {
    const ff = ffmpegPath();
    let width = old?.width ?? 0;
    let height = old?.height ?? 0;
    if (r.image) {
      const png = await asPng(db, ff, work, r.image, "screen", incoming);
      const preview = join(work, "preview.jpg");
      await exec(ff, ["-y", "-hide_banner", "-loglevel", "error", "-i", png.file, "-filter_complex", PREVIEW_FILTER, "-frames:v", "1", "-q:v", "3", preview], 60_000);
      await put(db, at.image, png.buf, "image/png");
      await put(db, at.preview, readFileSync(preview), "image/jpeg");
      ({ width, height } = png);
      if (had && !r.elements && (oldLabels.elements ?? []).length) notes.push("The picture changed but its parts were kept: check that their boxes still fit the new picture (get_screen lists them), and pass elements if they moved.");
    }

    let full: ScreenFullFacts | undefined = oldLabels.full ?? (old?.full ? { width: old.full.width, height: old.full.height, elements: [] } : undefined);
    if (r.full_page?.image) {
      const fp = await asPng(db, ff, work, r.full_page.image, "full", incoming);
      await put(db, at.full, fp.buf, "image/png");
      full = { width: fp.width, height: fp.height, elements: r.full_page.elements ?? (had ? full?.elements ?? [] : []) };
      if (had && !r.full_page.elements && full.elements.length) notes.push("The full page changed but its parts were kept: check they still fit.");
    } else if (r.full_page?.elements && full) {
      full = { ...full, elements: r.full_page.elements };
    }

    const facts: ScreenFacts = {
      key: r.key,
      product: r.product?.trim() || old?.product || productName(library, productKey),
      product_key: productKey,
      module: r.module?.trim() ?? old?.module ?? "",
      screen: r.screen?.trim() ?? old?.screen ?? "",
      state: r.state !== undefined ? r.state.trim() || null : (old?.state ?? null),
      device,
      caption: r.caption?.trim() ?? old?.caption ?? "",
      tags: r.tags ? [...new Set(r.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))] : (old?.tags ?? []),
      url: r.url !== undefined ? r.url.trim() : (old?.url ?? ""),
      width,
      height,
      business: r.business !== undefined ? r.business.trim() || undefined : old?.business,
      elements: r.elements ?? oldLabels.elements ?? [],
      visible_text: r.visible_text ?? oldLabels.text ?? "",
    };
    await put(db, at.labels, Buffer.from(JSON.stringify(screenLabelsFile(facts, full))), "application/json");
    // keep anything else an earlier import put on the row; the library's own fields come from the shared builder
    const row = screenRow({ ...(old ?? {}), ...screenMetaFor(facts, full) } as ScreenMeta);

    let id: string;
    if (had) {
      const { error } = await db.from("motion_assets").update(row).eq("id", had.id);
      if (error) throw new Error(error.message);
      id = had.id;
    } else {
      const { data, error } = await db.from("motion_assets").insert({ ...row, project_id: null }).select("id").single();
      if (error) throw new Error(error.message);
      id = data.id;
    }
    const changedLook = !!(r.image || r.elements || r.full_page);
    const usedBy = had && changedLook ? await videosShowing(db, had.id, r.key) : [];
    if (incoming.length) await db.storage.from(BUCKET).remove(incoming).catch(() => undefined);
    return {
      added: !had,
      id,
      key: r.key,
      name: row.name,
      width,
      height,
      elements: facts.elements.length,
      ...(full ? { full: { width: full.width, height: full.height, elements: full.elements.length } } : {}),
      usedBy,
      notes,
    };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

// fit inside 1568 px without enlarging, on white (as the studio's jpegPreview does)
const PREVIEW_FILTER =
  "[0:v]scale='min(1568,iw)':'min(1568,ih)':force_original_aspect_ratio=decrease,setsar=1,format=rgba,split[a][b];[a]drawbox=c=white@1:t=fill[bg];[bg][b]overlay=format=auto,format=yuvj420p";

/** Fetches a picture (an https link, or a file uploaded with get_screen_upload_link) and gives it back as a PNG with its size. */
async function asPng(db: SupabaseClient, ff: string, work: string, src: Source, name: string, incoming: string[]): Promise<{ buf: Buffer; file: string; width: number; height: number }> {
  let buf: Buffer;
  if (src.uploaded_path) {
    if (!src.uploaded_path.startsWith(SCREEN_INCOMING) || src.uploaded_path.includes("..")) throw new HttpError(400, "That uploaded_path isn't one get_screen_upload_link gave.");
    buf = await download(db, src.uploaded_path).catch(() => {
      throw new HttpError(400, "Nothing was uploaded to that path yet (or the upload didn't finish). Upload the picture first, then call again.");
    });
    incoming.push(src.uploaded_path);
  } else {
    if (!/^https:\/\//i.test(src.url!)) throw new HttpError(400, "The picture's link must be https.");
    buf = (await fetchBuffer(src.url!, MAX_IMAGE).catch((e) => {
      throw new HttpError(400, `Couldn't download the picture: ${(e as Error).message}`);
    })).buf;
  }
  if (buf.length > MAX_IMAGE) throw new HttpError(400, `The picture is too big (${Math.round(buf.length / 1e6)} MB; up to 40 MB).`);
  const raw = join(work, `${name}-in`);
  writeFileSync(raw, buf);
  const probe = await ffprobe(ff, raw);
  if (!probe.video || probe.duration || !probe.width || !probe.height) throw new HttpError(400, "That file isn't a picture. Send a PNG, JPEG or WebP screenshot.");
  let file = raw;
  if (!buf.subarray(0, 8).equals(PNG)) {
    file = join(work, `${name}.png`);
    await exec(ff, ["-y", "-hide_banner", "-loglevel", "error", "-i", raw, "-frames:v", "1", file], 60_000);
    buf = readFileSync(file);
  }
  return { buf, file, width: probe.width, height: probe.height };
}

async function put(db: SupabaseClient, path: string, buf: Buffer, contentType: string) {
  for (let i = 0; i < 3; i++) {
    const { error } = await db.storage.from(BUCKET).upload(path, buf, { contentType, upsert: true });
    if (!error) return;
    if (i === 2) throw new Error(`Couldn't save ${path}: ${error.message}`);
    await new Promise((res) => setTimeout(res, 1000 * (i + 1)));
  }
}

async function libraryRows(db: SupabaseClient): Promise<{ id: string; name: string; meta: any }[]> {
  return allRows((from, to) => db.from("motion_assets").select("id, name, meta").is("project_id", null).eq("meta->>library", "screens").order("id").range(from, to));
}

/** The name the product's other screens use, else the studio's own name for it. */
function productName(library: { meta: any }[], productKey: string): string {
  const sibling = library.find((a) => a.meta?.productKey === productKey && a.meta?.product)?.meta.product;
  const known = sibling || PRODUCTS.find((p) => p.id === productKey)?.label;
  if (!known) throw new HttpError(400, `The library has no ${productKey} screens yet, so give the product's name (product).`);
  return known;
}
