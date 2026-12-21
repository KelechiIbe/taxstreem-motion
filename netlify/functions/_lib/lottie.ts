// LottieFiles: searching the free public library (its public GraphQL API needs no key) and importing an
// animation's Lottie JSON as a video asset. Free LottieFiles animations come under the Lottie Simple License.
import type { SupabaseClient } from "@supabase/supabase-js";
import { BUCKET } from "./db";
import { HttpError } from "./http";

const GQL = "https://graphql.lottiefiles.com/2022-08";
const ASSETS = /^https:\/\/(assets-v2|assets\d*)\.lottiefiles\.com\//;

export interface LottieItem {
  id: number;
  name: string;
  url: string;
  json: string;
  preview: string | null;
  gif: string | null;
  author: string;
  fps: number;
}

export async function lottieSearch(query: string, first = 20, after?: string | null): Promise<{ items: LottieItem[]; next: string | null; total: number }> {
  const q = query.trim().slice(0, 80);
  if (!q) throw new HttpError(400, "Type what the animation should show.");
  const body = {
    query: `query Search($q: String!, $first: Int!, $after: String) { searchPublicAnimations(query: $q, first: $first, after: $after) { totalCount pageInfo { endCursor hasNextPage } edges { node { id name url jsonUrl imageUrl gifUrl frameRate createdBy { username firstName lastName } } } } }`,
    variables: { q, first: Math.min(30, Math.max(1, first)), after: after ?? null },
  };
  const res = await fetch(GQL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const out: any = await res.json().catch(() => ({}));
  if (!res.ok || out.errors) throw new HttpError(502, `LottieFiles search isn't answering (${out.errors?.[0]?.message ?? res.status}).`);
  const r = out.data?.searchPublicAnimations;
  const items: LottieItem[] = (r?.edges ?? [])
    .map((e: any) => e.node)
    .filter((n: any) => typeof n?.jsonUrl === "string" && ASSETS.test(n.jsonUrl))
    .map((n: any) => ({
      id: n.id,
      name: String(n.name ?? "Animation"),
      url: String(n.url ?? ""),
      json: n.jsonUrl,
      preview: typeof n.imageUrl === "string" ? n.imageUrl : null,
      gif: typeof n.gifUrl === "string" ? n.gifUrl : null,
      author: [n.createdBy?.firstName, n.createdBy?.lastName].filter(Boolean).join(" ") || String(n.createdBy?.username ?? "").replace(/^\//, ""),
      fps: Number(n.frameRate) || 30,
    }));
  return { items, next: r?.pageInfo?.hasNextPage ? r.pageInfo.endCursor : null, total: Number(r?.totalCount) || items.length };
}

/** What a Lottie file says about itself, and whether the renderer can draw it. */
export function lottieInfo(json: any) {
  if (!json || typeof json !== "object" || !Array.isArray(json.layers)) throw new HttpError(400, "That file isn't a Lottie animation.");
  const fps = Number(json.fr) || 30;
  const frames = Math.max(1, (Number(json.op) || 0) - (Number(json.ip) || 0));
  return { width: Number(json.w) || 512, height: Number(json.h) || 512, fps, frames, duration: Math.round((frames / fps) * 100) / 100 };
}

/** Downloads an animation from LottieFiles and stores it on the video (or the team library). */
export async function importLottie(db: SupabaseClient, item: Pick<LottieItem, "json" | "name" | "url" | "author" | "preview">, projectId: string | null) {
  if (!ASSETS.test(item.json)) throw new HttpError(400, "Only LottieFiles animations can be imported this way.");
  const res = await fetch(item.json);
  if (!res.ok) throw new HttpError(502, `LottieFiles didn't send the animation (${res.status}).`);
  const text = await res.text();
  if (text.length > 6 * 1024 * 1024) throw new HttpError(400, "That animation is over 6 MB; pick a lighter one.");
  const json = JSON.parse(text);
  const info = lottieInfo(json);
  const folder = `motion/${projectId ?? "library"}`;
  const id = crypto.randomUUID().slice(0, 8);
  const path = `${folder}/lottie-${id}.json`;
  const up = await db.storage.from(BUCKET).upload(path, Buffer.from(text, "utf8"), { contentType: "application/json", upsert: false });
  if (up.error) throw new HttpError(500, `Couldn't store the animation: ${up.error.message}`);
  const meta: Record<string, unknown> = { ...info, source: "lottiefiles", title: item.name, credit: item.author, pageUrl: item.url, licence: { source: "lottiefiles", note: "Free LottieFiles animation (Lottie Simple License)." } };
  if (item.preview && ASSETS.test(item.preview)) {
    const pr = await fetch(item.preview).catch(() => null);
    if (pr?.ok) {
      const ppath = `${folder}/lottie-${id}-preview.png`;
      const pu = await db.storage.from(BUCKET).upload(ppath, Buffer.from(await pr.arrayBuffer()), { contentType: pr.headers.get("content-type") || "image/png", upsert: false });
      if (!pu.error) meta.preview = ppath;
    }
  }
  const { data, error } = await db.from("motion_assets").insert({ project_id: projectId, kind: "lottie", name: `${item.name} (LottieFiles)`.slice(0, 120), path, mime: "application/json", meta }).select("*").single();
  if (error) throw new HttpError(500, error.message);
  return data;
}

/** The best match for a lottie: request: the first that downloads, parses and isn't a huge raster-filled file. */
/**
 * Finds a free animation for "lottie:<words>" and imports it. When a chooser is given it sees the first results'
 * poster frames and picks the one that fits (search order alone often puts clip art first).
 */
export async function lottieForRequest(db: SupabaseClient, query: string, projectId: string | null, choose?: (query: string, posters: { mime: string; data: string }[]) => Promise<number>) {
  const found = await lottieSearch(query, 8);
  let items = found.items;
  if (choose && items.length > 1) {
    const withPosters: { it: LottieItem; poster: { mime: string; data: string } }[] = [];
    await Promise.all(
      items.slice(0, 6).map(async (it, i) => {
        if (!it.preview) return;
        try {
          const r = await fetch(it.preview);
          const type = (r.headers.get("content-type") ?? "").split(";")[0];
          const buf = Buffer.from(await r.arrayBuffer());
          if (r.ok && /^image\/(png|jpeg|webp|gif)$/.test(type) && buf.length < 3_000_000) withPosters[i] = { it, poster: { mime: type, data: buf.toString("base64") } };
        } catch {
          /* no poster: left out of the choice */
        }
      }),
    );
    const shown = withPosters.filter(Boolean);
    if (shown.length > 1) {
      try {
        const k = await choose(query, shown.map((x) => x.poster));
        const pick = shown[k]?.it;
        if (pick) items = [pick, ...items.filter((x) => x !== pick)];
      } catch {
        /* keep search order */
      }
    }
  }
  for (const it of items) {
    try {
      return { asset: await importLottie(db, it, projectId), item: it };
    } catch {
      /* try the next */
    }
  }
  throw new Error(`LottieFiles has nothing usable for "${query}"`);
}
