// Bringing the TaxStreem product screens library into the studio, and reading a screen's element positions.
// The library comes as one or more ZIP files, each with a manifest.json listing its screens. Importing again
// replaces screens with the same key, so a newer library updates the shelf without duplicates.
import { unzipSync } from "fflate";
import type { ScreenDevice, ScreenElement, ScreenLabels, ScreenMeta } from "../runtime/screens";
import { LIBRARY_DIR, LIBRARY_FILES, screenTitle } from "../runtime/screens";
import { jpegPreview, type AssetRow } from "./assets";
import { check, fileUrl, sb, upload } from "./supabase";

/** One screen as the library's manifest.json lists it. */
interface ManifestScreen {
  key: string;
  product: string;
  product_key: string;
  module: string;
  screen: string;
  state: string | null;
  device: ScreenDevice;
  caption: string;
  tags: string[];
  url: string;
  width: number;
  height: number;
  file: string;
  business?: string;
  elements: ScreenElement[];
  visible_text?: string;
  full_page?: { file: string; width: number; height: number; elements?: ScreenElement[] } | null;
}

const KEY = /^[a-z0-9-]+\/[a-z]+\/[a-z0-9-]+$/;

export async function loadScreens(): Promise<AssetRow[]> {
  return check(await sb.from("motion_assets").select("*").is("project_id", null).eq("meta->>library", "screens").order("name")) as AssetRow[];
}

const labelCache = new Map<string, Promise<ScreenLabels>>();
/** A screen's labels file: its parts, its text and the parts of its full page. */
export function screenLabels(m: ScreenMeta): Promise<ScreenLabels> {
  if (!m.labels) return Promise.resolve({ key: m.key, elements: [] });
  let p = labelCache.get(m.labels);
  if (!p) {
    p = fileUrl(m.labels)
      .then((u) => fetch(u))
      .then((r) => r.json())
      .then((j) => ({ key: m.key, elements: Array.isArray(j?.elements) ? j.elements : [], text: j?.text ?? "", full: j?.full ?? undefined }) as ScreenLabels);
    labelCache.set(m.labels, p);
    p.catch(() => labelCache.delete(m.labels!));
  }
  return p;
}

/** Where the headings, buttons and panels of a screen sit, in fractions of the image (or of its full page). */
export async function screenElements(m: ScreenMeta, full = false): Promise<ScreenElement[]> {
  const l = await screenLabels(m);
  return full ? (l.full?.elements ?? []) : l.elements;
}

/** Imports library ZIPs: uploads each screen, its preview and its labels, and adds or updates its row. */
export async function importScreens(files: File[], say: (m: string) => void): Promise<{ added: number; updated: number; skipped: string[] }> {
  const existing = new Map((await loadScreens()).map((a) => [a.meta?.key as string, a]));
  let added = 0;
  let updated = 0;
  const skipped: string[] = [];
  for (const f of files) {
    say(`Opening ${f.name}`);
    const zip = unzipSync(new Uint8Array(await f.arrayBuffer()));
    const manifestPath = Object.keys(zip).find((p) => /(^|\/)manifest\.json$/.test(p));
    if (!manifestPath) throw new Error(`${f.name} has no manifest.json, so it isn't a TaxStreem screens library.`);
    const base = manifestPath.slice(0, -"manifest.json".length);
    const manifest = JSON.parse(new TextDecoder().decode(zip[manifestPath]));
    const list: ManifestScreen[] = Array.isArray(manifest?.screens) ? manifest.screens : [];
    // the guide travels in every part; keep the newest copy where the studio and Claude can read it
    const guide = zip[`${base}README.md`];
    if (guide) await upload(LIBRARY_FILES.guide, new Blob([guide as BlobPart], { type: "text/markdown" }), "text/markdown");
    let n = 0;
    for (const s of list) {
      n++;
      const png = zip[base + s.file];
      if (!KEY.test(s.key ?? "") || !png) {
        skipped.push(s.key || s.file);
        continue;
      }
      say(`${f.name}: ${n} of ${list.length} · ${s.screen}`);
      const blob = new Blob([png as BlobPart], { type: "image/png" });
      const bmp = await createImageBitmap(blob);
      const preview = await jpegPreview(bmp);
      bmp.close();
      const path = `${LIBRARY_DIR}/${s.key}.png`;
      const ppath = `${LIBRARY_DIR}/${s.key}-preview.jpg`;
      const lpath = `${LIBRARY_DIR}/${s.key}-labels.json`;
      await upload(path, blob, "image/png");
      await upload(ppath, preview, "image/jpeg");
      const fullPng = s.full_page?.file ? zip[base + s.full_page.file] : undefined;
      let full: ScreenMeta["full"];
      if (s.full_page && fullPng) {
        const fpath = `${LIBRARY_DIR}/${s.key}--full.png`;
        await upload(fpath, new Blob([fullPng as BlobPart], { type: "image/png" }), "image/png");
        full = { path: fpath, width: s.full_page.width, height: s.full_page.height, elements: (s.full_page.elements ?? []).length };
      }
      const labels: ScreenLabels = {
        key: s.key,
        elements: s.elements ?? [],
        text: s.visible_text ?? "",
        ...(s.full_page && full ? { full: { width: s.full_page.width, height: s.full_page.height, elements: s.full_page.elements ?? [] } } : {}),
      };
      await upload(lpath, new Blob([JSON.stringify(labels)], { type: "application/json" }), "application/json");
      labelCache.delete(lpath);
      const meta: ScreenMeta = {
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
      const row = { kind: "image" as const, name: screenTitle(meta), path, mime: "image/png", meta };
      const had = existing.get(s.key);
      if (had) {
        check(await sb.from("motion_assets").update(row).eq("id", had.id));
        updated++;
      } else {
        const saved = check(await sb.from("motion_assets").insert({ ...row, project_id: null }).select("*").single()) as AssetRow;
        existing.set(s.key, saved);
        added++;
      }
    }
  }
  return { added, updated, skipped };
}

/** The asset behind a media id. A library full page ("<asset id>#full") is its screen's tall picture. */
export function mediaAsset(id: string, byId: Map<string, AssetRow>): AssetRow | undefined {
  const a = byId.get(id);
  if (a || !id.endsWith("#full")) return a;
  const base = byId.get(id.slice(0, -5));
  const f = (base?.meta as ScreenMeta | undefined)?.full;
  if (!base || !f) return undefined;
  return { ...base, id, path: f.path, name: `${base.name} · full page`, meta: { ...base.meta, width: f.width, height: f.height, preview: undefined } };
}
