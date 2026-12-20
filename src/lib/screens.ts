// Bringing the TaxStreem product screens library into the studio, and reading a screen's element positions.
// The library comes as one or more ZIP files, each with a manifest.json listing its screens. Importing again
// replaces screens with the same key, so a newer library updates the shelf without duplicates.
import { unzipSync } from "fflate";
import type { ScreenDevice, ScreenElement, ScreenMeta } from "../runtime/screens";
import { screenTitle } from "../runtime/screens";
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
}

const KEY = /^[a-z0-9-]+\/[a-z]+\/[a-z0-9-]+$/;

export async function loadScreens(): Promise<AssetRow[]> {
  return check(await sb.from("motion_assets").select("*").is("project_id", null).eq("meta->>library", "screens").order("name")) as AssetRow[];
}

const labelCache = new Map<string, Promise<ScreenElement[]>>();
/** Where the headings, buttons and panels of a screen sit, in fractions of the image. */
export function screenElements(m: ScreenMeta): Promise<ScreenElement[]> {
  if (!m.labels) return Promise.resolve([]);
  let p = labelCache.get(m.labels);
  if (!p) {
    p = fileUrl(m.labels)
      .then((u) => fetch(u))
      .then((r) => r.json())
      .then((j) => (Array.isArray(j?.elements) ? (j.elements as ScreenElement[]) : []));
    labelCache.set(m.labels, p);
    p.catch(() => labelCache.delete(m.labels!));
  }
  return p;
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
      const path = `motion/library/screens/${s.key}.png`;
      const ppath = `motion/library/screens/${s.key}-preview.jpg`;
      const lpath = `motion/library/screens/${s.key}-labels.json`;
      await upload(path, blob, "image/png");
      await upload(ppath, preview, "image/jpeg");
      await upload(lpath, new Blob([JSON.stringify({ key: s.key, elements: s.elements ?? [], text: s.visible_text ?? "" })], { type: "application/json" }), "application/json");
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
