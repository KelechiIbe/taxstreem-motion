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
export function describeScreen(id: string, m: ScreenMeta, elements?: ScreenElement[]): string {
  const head = `- "${id}" · ${screenTitle(m)} · ${m.width}×${m.height} · url ${m.url.replace(/^https?:\/\//, "")}\n  ${m.caption}`;
  if (!elements?.length) return head;
  const parts = keyElements(elements).map((e) => `    ${e.kind} "${e.label}" x ${r3(e.box.x)} y ${r3(e.box.y)} w ${r3(e.box.w)} h ${r3(e.box.h)}`);
  return `${head}\n  parts (fractions of the image):\n${parts.join("\n")}`;
}
