// The TaxStreem product screens library: real screens of the live products, filled with demo businesses, captured on
// four devices. Each screen carries a caption, search tags and where its headings, buttons and panels sit, so the studio
// and Claude can find the right screen and aim the camera at the right part of it. Shared by the studio and the jobs.

export type ScreenDevice = "desktop" | "iphone" | "android" | "tablet";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ScreenElement {
  label: string;
  kind: string;
  box: Box;
}

/** What an image asset's meta holds when it came from the screens library. */
export interface ScreenMeta {
  library: "screens";
  key: string;
  product: string;
  productKey: string;
  module: string;
  screen: string;
  state: string | null;
  device: ScreenDevice;
  caption: string;
  tags: string[];
  url: string;
  width: number;
  height: number;
  preview?: string;
  labels?: string;
  business?: string;
  elements?: number;
  /** Long pages also come as one tall picture of the whole page, for scrolling through it. */
  full?: { path: string; width: number; height: number; elements?: number };
}

/** The labels file beside each library screen: its parts, the text on it, and the parts of its full page. */
export interface ScreenLabels {
  key: string;
  elements: ScreenElement[];
  text?: string;
  full?: { width: number; height: number; elements: ScreenElement[] };
}

/** Where the library's own files live in storage: the guide, the sheet of every screen and the full manifest. */
export const LIBRARY_DIR = "motion/library/screens";
export const LIBRARY_FILES = { guide: `${LIBRARY_DIR}/_library/README.md`, sheet: `${LIBRARY_DIR}/_library/screens.csv`, manifest: `${LIBRARY_DIR}/_library/manifest.json` };

/** A screen's key: product, device and name, e.g. business/iphone/vat-returns. Adding a screen with a key that's there replaces it. */
export const SCREEN_KEY = /^[a-z0-9-]+\/[a-z]+\/[a-z0-9-]+$/;

/** What the library knows about one screen, as its manifest.json lists it (less the names of its picture files). */
export interface ScreenFacts {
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
  business?: string;
  elements: ScreenElement[];
  visible_text?: string;
}

/** The size and parts of a screen's full page, when it has one. */
export interface ScreenFullFacts {
  width: number;
  height: number;
  elements: ScreenElement[];
}

/** Where a screen's files live in storage: its picture, its preview, its labels and its full page. */
export function screenFiles(key: string) {
  return { image: `${LIBRARY_DIR}/${key}.png`, preview: `${LIBRARY_DIR}/${key}-preview.jpg`, labels: `${LIBRARY_DIR}/${key}-labels.json`, full: `${LIBRARY_DIR}/${key}--full.png` };
}

/** The labels file a screen is stored with. Shared by the studio's import, the import script and the connector, so all three store a screen the same way. */
export function screenLabelsFile(s: ScreenFacts, full?: ScreenFullFacts): ScreenLabels {
  return { key: s.key, elements: s.elements ?? [], text: s.visible_text ?? "", ...(full ? { full: { width: full.width, height: full.height, elements: full.elements ?? [] } } : {}) };
}

/** The asset row's meta for a library screen (its labels and preview at the usual places). */
export function screenMetaFor(s: ScreenFacts, full?: ScreenFullFacts): ScreenMeta {
  const f = screenFiles(s.key);
  return {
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
    preview: f.preview,
    labels: f.labels,
    business: s.business,
    elements: (s.elements ?? []).length,
    ...(full ? { full: { path: f.full, width: full.width, height: full.height, elements: (full.elements ?? []).length } } : {}),
  };
}

/** The motion_assets row of a library screen (project_id stays null). */
export function screenRow(meta: ScreenMeta) {
  return { kind: "image" as const, name: screenTitle(meta), path: screenFiles(meta.key).image, mime: "image/png", meta };
}

export const DEVICE_LABEL: Record<ScreenDevice, string> = { desktop: "Desktop", iphone: "iPhone", android: "Android phone", tablet: "Tablet" };
export const DEVICES: ScreenDevice[] = ["desktop", "iphone", "android", "tablet"];

export const isScreen = (meta: unknown): meta is ScreenMeta => !!meta && (meta as { library?: string }).library === "screens";

/** The devices whose screens suit a video format, best first. */
export function devicesFor(format: string): ScreenDevice[] {
  if (format === "9:16") return ["iphone", "android"];
  if (format === "16:9") return ["desktop", "tablet"];
  return ["desktop", "tablet", "iphone", "android"];
}

export function screenTitle(m: ScreenMeta): string {
  return `${m.product} · ${m.screen}${m.state ? ` · ${m.state}` : ""} · ${DEVICE_LABEL[m.device] ?? m.device}`;
}

const STOP = new Set(
  "the and for with from that this what when where which who how into onto your our their them they you about show shows showing make video videos screen screens scene scenes taxstreem product using use page pages app want need like just also more then than will would could should can into over under each every all any one two three new".split(" "),
);

// "invoices" and "invoice", "bills" and "billing" meet on the same stem
const stem = (w: string) => {
  let s = w;
  if (s.endsWith("ies") && s.length > 4) s = `${s.slice(0, -3)}y`;
  else if (s.endsWith("ing") && s.length > 6) s = s.slice(0, -3);
  else if (s.endsWith("s") && !s.endsWith("ss") && s.length > 3) s = s.slice(0, -1);
  return s.slice(0, 6);
};

/** Lower-case word stems worth matching, without common filler words. */
export function terms(text: string): string[] {
  const out = new Set<string>();
  for (const w of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
    if (w.length < 3 || STOP.has(w)) continue;
    out.add(stem(w));
  }
  return [...out];
}

/** Screens that match the words, best first. Strict on product and device when given. */
export function searchScreens<T extends { meta: any }>(list: T[], query: string, opt: { product?: string; devices?: ScreenDevice[]; limit?: number } = {}): T[] {
  const pool = list.filter((a) => isScreen(a.meta) && (!opt.product || a.meta.productKey === opt.product) && (!opt.devices?.length || opt.devices.includes(a.meta.device)));
  const q = terms(query);
  const limit = opt.limit ?? 60;
  if (!q.length) return pool.slice(0, limit);
  const scored = pool.map((a) => {
    const m = a.meta as ScreenMeta;
    const strong = new Set([...terms(m.screen), ...terms(m.module), ...m.tags.flatMap(terms)]);
    const state = new Set(terms(m.state ?? ""));
    const weak = new Set([...terms(m.caption), ...terms(m.product)]);
    let score = 0;
    for (const t of q) {
      if (strong.has(t)) score += 3;
      else if (state.has(t)) score += 2;
      else if (weak.has(t)) score += 1;
    }
    // the main screen of a module before its states, and the format's best device first
    if (score && !m.state) score += 0.25;
    if (score && opt.devices?.length) score += (opt.devices.length - opt.devices.indexOf(m.device)) * 0.01;
    return { a, score };
  });
  return scored
    .filter((s) => s.score > 0)
    .sort((x, y) => y.score - x.score)
    .slice(0, limit)
    .map((s) => s.a);
}

const KIND_ORDER: Record<string, number> = { heading: 0, button: 1, tab: 2, chart: 3, panel: 4, input: 5, row: 6, link: 7, navigation: 8 };

/** The elements worth aiming a camera at, in reading order within their kind. */
export function keyElements(list: ScreenElement[], n = 18): ScreenElement[] {
  const seen = new Set<string>();
  return [...list]
    .filter((e) => e.label && e.kind !== "navigation" && e.box.w > 0.01 && e.box.h > 0.01)
    .sort((a, b) => (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9) || a.box.y - b.box.y || a.box.x - b.box.x)
    .filter((e) => {
      const k = e.label.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, n);
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** One screen, as Claude reads it: what it is, its size, its address and where the parts that matter are. */
export function describeScreen(id: string, m: ScreenMeta, elements?: ScreenElement[], fullElements?: ScreenElement[]): string {
  const full = m.full ? ` · full page "${id}#full" ${m.full.width}×${m.full.height}` : "";
  const head = `- "${id}" · key ${m.key} · ${screenTitle(m)} · ${m.width}×${m.height}${full} · url ${m.url.replace(/^https?:\/\//, "")}\n  ${m.caption}`;
  const line = (e: ScreenElement) => `    ${e.kind} "${e.label}" x ${r3(e.box.x)} y ${r3(e.box.y)} w ${r3(e.box.w)} h ${r3(e.box.h)}`;
  let out = head;
  if (elements?.length) out += `\n  parts (fractions of the image):\n${keyElements(elements).map(line).join("\n")}`;
  if (fullElements?.length) out += `\n  parts of the full page (fractions of the full page):\n${keyElements(fullElements, 24).map(line).join("\n")}`;
  return out;
}

// ---------------------------------------------------------------- flow steps aimed by label

const PART_KINDS = new Set(["heading", "button", "panel", "chart", "row", "tab", "input", "link"]);

/** The parts a screen builds itself from: its headings, cards, panels, charts and rows (not the side bar or top bar). */
export function semanticParts(elements: ScreenElement[], max = 18): Box[] {
  const list = elements.filter((e) => PART_KINDS.has(e.kind) && e.box.w * e.box.h > 0.0006 && e.box.w < 0.98).map((e) => e.box);
  const inside = (a: Box, b: Box) => a !== b && a.x >= b.x - 0.003 && a.y >= b.y - 0.003 && a.x + a.w <= b.x + b.w + 0.003 && a.y + a.h <= b.y + b.h + 0.003;
  let keep = list.filter((a, i) => !list.some((b, j) => inside(a, b) && !(inside(b, a) && j > i)));
  if (keep.length > max) keep = [...keep].sort((a, b) => b.w * b.h - a.w * a.h).slice(0, max);
  const r = (v: number) => Math.round(v * 10000) / 10000;
  return keep.sort((a, b) => Math.round(a.y * 24) - Math.round(b.y * 24) || a.x - b.x).map((b) => ({ x: r(b.x), y: r(b.y), w: r(b.w), h: r(b.h) }));
}

const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9₦.%]+/g, " ").trim();

/** The element a step names: exact label first, then one that starts with it, then one that contains it. */
export function findElement(elements: ScreenElement[], label: string, prefer: string[] = []): ScreenElement | undefined {
  const q = norm(label);
  if (!q) return undefined;
  const rank = (e: ScreenElement) => (prefer.includes(e.kind) ? 0 : e.kind === "navigation" ? 2 : 1);
  for (const test of [(l: string) => l === q, (l: string) => l.startsWith(q), (l: string) => l.includes(q)]) {
    const hits = elements.filter((e) => test(norm(e.label))).sort((a, b) => rank(a) - rank(b));
    if (hits.length) return hits[0];
  }
  return undefined;
}

const PREFER: Record<string, string[]> = { click: ["button", "tab", "link", "row"], type: ["input"], count: ["button", "panel", "heading"], point: ["panel", "chart", "button"], lift: ["panel", "chart", "row", "button"], scroll: ["panel", "heading", "row"] };

/**
 * Fills in flow steps that name a part instead of giving its box ("target": "File November"), and
 * assemble steps without parts, from the screens' labels. A screen id ending in #full uses the labels
 * of its full page. Returns notes for targets it couldn't find.
 */
export function resolveFlowTargets(spec: { scenes?: { id: string; type: string; props?: any }[] }, labelsFor: (id: string) => ScreenLabels | undefined): string[] {
  const notes: string[] = [];
  for (const sc of spec.scenes ?? []) {
    if (sc.type !== "flow" || !sc.props) continue;
    const screens: string[] = (Array.isArray(sc.props.screens) ? sc.props.screens : sc.props.image ? [sc.props.image] : []).map((v: any) =>
      typeof v === "string" ? v : String(v?.image ?? v?.media ?? v?.id ?? ""),
    );
    const elementsOf = (id: string): ScreenElement[] | undefined => {
      const full = /#full$/.test(id);
      const l = labelsFor(full ? id.slice(0, -5) : id);
      return l ? (full ? l.full?.elements : l.elements) : undefined;
    };
    const steps = (Array.isArray(sc.props.steps) ? sc.props.steps : []).map((st: any, i: number) => ({ st, i }));
    steps.sort((a: any, b: any) => (Number(a.st?.at) || 0) - (Number(b.st?.at) || 0) || a.i - b.i);
    let cur = 0;
    for (const { st } of steps) {
      if (!st || typeof st !== "object") continue;
      const kind = String(st.do ?? st.kind ?? "");
      if (kind === "go") {
        const to = typeof st.to === "number" ? st.to : screens.indexOf(String(st.to ?? st.screen ?? ""));
        if (to >= 0 && to < screens.length) cur = to;
      }
      const els = elementsOf(screens[cur] ?? "");
      if (kind === "assemble" && !Array.isArray(st.parts) && els?.length) st.parts = semanticParts(els);
      const target = typeof st.target === "string" ? st.target : "";
      if (!target || st.box) continue;
      if (!els) {
        notes.push(`Scene "${sc.id}": "${target}" can't be found because screen ${cur + 1} has no labels; give the step a box.`);
        continue;
      }
      const hit = findElement(els, target, PREFER[kind] ?? []);
      if (hit) st.box = { ...hit.box };
      else notes.push(`Scene "${sc.id}": no part called "${target}" on screen ${cur + 1}.`);
    }
  }
  return notes;
}
