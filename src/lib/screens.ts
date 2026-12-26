// Bringing the TaxStreem product screens library into the studio, and reading a screen's element positions.
// The library comes as one or more ZIP files, each with a manifest.json listing its screens. Importing again
// replaces screens with the same key, so a newer library updates the shelf without duplicates.
import { unzipSync } from "fflate";
import { allRows } from "../runtime/pages";
import type { ScreenElement, ScreenFacts, ScreenFullFacts, ScreenLabels, ScreenMeta } from "../runtime/screens";
import { LIBRARY_FILES, SCREEN_KEY, screenFiles, screenLabelsFile, screenMetaFor, screenRow } from "../runtime/screens";
import { jpegPreview, type AssetRow } from "./assets";
import { check, fileUrl, sb, upload } from "./supabase";

/** One screen as the library's manifest.json lists it. */
interface ManifestScreen extends ScreenFacts {
  file: string;
  full_page?: { file: string; width: number; height: number; elements?: ScreenElement[] } | null;
}

export async function loadScreens(): Promise<AssetRow[]> {
  return allRows<AssetRow>((from, to) => sb.from("motion_assets").select("*").is("project_id", null).eq("meta->>library", "screens").order("name").order("id").range(from, to));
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
      if (!SCREEN_KEY.test(s.key ?? "") || !png) {
        skipped.push(s.key || s.file);
        continue;
      }
      say(`${f.name}: ${n} of ${list.length} · ${s.screen}`);
      const blob = new Blob([png as BlobPart], { type: "image/png" });
      const bmp = await createImageBitmap(blob);
      const preview = await jpegPreview(bmp);
      bmp.close();
      const at = screenFiles(s.key);
      await upload(at.image, blob, "image/png");
      await upload(at.preview, preview, "image/jpeg");
      const fullPng = s.full_page?.file ? zip[base + s.full_page.file] : undefined;
      let full: ScreenFullFacts | undefined;
      if (s.full_page && fullPng) {
        await upload(at.full, new Blob([fullPng as BlobPart], { type: "image/png" }), "image/png");
        full = { width: s.full_page.width, height: s.full_page.height, elements: s.full_page.elements ?? [] };
      }
      await upload(at.labels, new Blob([JSON.stringify(screenLabelsFile(s, full))], { type: "application/json" }), "application/json");
      labelCache.delete(at.labels);
      const row = screenRow(screenMetaFor(s, full));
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
