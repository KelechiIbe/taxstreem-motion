// The tools the team's Claude assistant (Claude Duet, claude.ai, Claude Code) gets through the TaxStreem
// Motion connector. Every tool acts as the team member who connected, through the same row-level security
// as the studio; long work runs as the studio's own background jobs.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Caller } from "./db";
import { allRows } from "../../../src/runtime/pages";
import { AUDIENCES, AUDIENCE_BY_ID, PLATFORMS, PRODUCTS, VIDEO_TYPES, VIDEO_TYPE_BY_ID, typeMenu, type Brief, type Plan, type VideoTypeId } from "../../../src/runtime/videotypes";
import { BLUEPRINTS, BLUEPRINT_BY_ID, blueprintMenu } from "../../../src/runtime/blueprints";
import { LOOKS } from "../../../src/runtime/looks";
import type { Format } from "../../../src/runtime/types";
import { screenTitle, type ScreenLabels, type ScreenMeta } from "../../../src/runtime/screens";
import { download } from "./db";
import { ElementSchema, FieldsSchema, FullPageSchema, SCREEN_INCOMING, SourceSchema, videosShowing, type ScreenSave, type ScreenSaveResult } from "./screenlib";

export const INSTRUCTIONS = `TaxStreem Motion is TaxStreem's video studio. It plans, scripts and builds marketing videos (product demos, walkthroughs, feature spotlights, explainers, launches, the Manual Has Expired campaign formats, brand films, developer demos) from real TaxStreem product screens, with voiceover and music.

How to make a video for the team:
1. plan_video with the kind of video, the audience, the product, the platform and a short brief in the team member's words. Planning takes about a minute: call get_video until the plan is ready.
2. Show the person the plan from get_video (angle, story beat by beat, claims, voice, music, media, length) and ask for changes. revise_plan applies them.
3. When the person approves, call approve_plan. Never approve on their behalf without a clear yes. With then "produce" the studio writes the script, records the voiceover, composes music and builds the video on its own (two to four minutes); with "script" it stops after the script for the person to read (approve_script then builds).
4. While it builds, handle media_needs: for each Envato item, use the Envato connector to search, then license and download it to an Envato project named after the video (the studio's suggested project name), and pass the download link and the licence certificate link to add_media straight away (the links expire). Pexels stock and ElevenLabs sound are already automatic. For each item marked "from the team" (a real WhatsApp chat, their Excel file, a bank app, their shop), ask the person for it: real images are the studio's default.
5. When every item is added, build_video rebuilds with them. get_video gives the link to watch; export to MP4 happens in the studio (Export button).

The screen library: find_screens and get_screen read it. When the person asks to add or change a screen, use add_screen or update_screen (the picture comes from an https link, or from get_screen_upload_link). Give each screen a clear caption and tags, and its parts (buttons, headings, fields, panels) with boxes in fractions of the picture, because videos aim the camera and press buttons by those boxes. Updating a screen changes how every video that shows it looks the next time it renders, so check get_screen first and tell the person which videos use it. There is no tool to remove a screen.

The cast: list_cast shows the presenters for UGC videos. To add one, upload the portrait (and any character sheet) with get_cast_upload_link, then add_presenter; update_presenter changes one or takes them out of the cast. Ask whether a new presenter is AI-made or a real person, and which voice they speak in, when the person hasn't said; a real person needs their consent recorded. Before taking anyone out, name the videos list_cast shows for them and get a clear yes.

Voices: voiceovers and presenters use the voices in the studio's ElevenLabs account. To use a voice from ElevenLabs' Voice Library that isn't there yet, add it with add_voice (by voice id, with its name); a library voice id given to plan_video, add_presenter or update_presenter is added on first use too. Each added voice takes one of the ElevenLabs plan's custom voice slots.

Rules: TaxStreem claims come from the studio's knowledge base; don't add claims, figures or customer names the plan doesn't have. Never license or download from Envato without the person's go-ahead for that video. Deleting videos and changing Settings stay in the studio.`;

const KINDS = VIDEO_TYPES.map((t) => t.id) as [VideoTypeId, ...VideoTypeId[]];
const AUD = AUDIENCES.map((a) => a.id) as [string, ...string[]];
const PROD = PRODUCTS.map((p) => p.id) as [string, ...string[]];
const FORMATS = ["9:16", "1:1", "16:9"] as const;
const TEMPLATES = BLUEPRINTS.map((b) => b.id) as [string, ...string[]];

type Ctx = { me: Caller; origin: string };
type Out = { content: { type: "text"; text: string }[]; isError?: boolean };

const text = (s: string): Out => ({ content: [{ type: "text", text: s }] });
const fail = (s: string): Out => ({ content: [{ type: "text", text: s }], isError: true });
const link = (ctx: Ctx, id: string) => `${ctx.origin}/#/p/${id}`;

/** Wraps a handler: logs the call and turns thrown errors into readable tool errors. */
function run<A>(name: string, ctx: Ctx, fn: (a: A) => Promise<Out>) {
  return async (a: A): Promise<Out> => {
    console.info("mcp tool", name, ctx.me.email);
    try {
      return await fn(a);
    } catch (e) {
      console.error("mcp tool failed", name, e);
      return fail((e as Error).message || "Something went wrong.");
    }
  };
}

/** Starts a studio job through motion-start, exactly as the studio's own buttons do. */
async function start(ctx: Ctx, body: Record<string, unknown>): Promise<{ jobId: string }> {
  const res = await fetch(`${ctx.origin}/.netlify/functions/motion-start`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${ctx.me.token}` },
    body: JSON.stringify({ ...body, via: "Claude" }),
  });
  const out: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || `The studio couldn't start that (${res.status}).`);
  return out;
}

async function project(ctx: Ctx, id: string) {
  const { data, error } = await ctx.me.db.from("motion_projects").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error(`No video with id ${id}. list_videos shows the recent ones.`);
  return data as any;
}

// ---------------------------------------------------------------- what the assistant reads back

function planText(p: Plan): string {
  const aud = AUDIENCE_BY_ID.get(p.audience)?.label ?? p.audience;
  const lines = [
    `PLAN "${p.title}" (revision ${p.revision ?? 1}${p.approvedAt ? `, approved by ${p.approvedBy ?? "the team"}` : ", waiting for approval"})`,
    `${VIDEO_TYPE_BY_ID.get(p.type)?.label ?? p.type} for ${aud}; product ${p.product}; ${p.platform ?? ""} ${p.format}, ${p.seconds}s; template ${BLUEPRINT_BY_ID.get(p.blueprint)?.name ?? p.blueprint}, look ${p.look}.`,
    p.why ? `Why: ${p.why}` : "",
    `Message: ${p.message}`,
    `Hook: ${p.hook}`,
    `Call to action: ${p.cta}`,
    p.objection ? `Objection it answers: ${p.objection}` : "",
    "Story:",
    ...(p.beats ?? []).map((b, i) => `  ${i + 1}. ${b.label} (${b.seconds}s): says ${b.says} | shows ${b.shows}${b.screens?.length ? ` | screens ${b.screens.join(", ")}` : ""}`),
    `Claims: ${(p.claims ?? []).map((c) => `${c.claim} [${c.status}]`).join("; ") || "none"}`,
    `Voice: ${p.voice?.use ? `${p.voice.name ? `${p.voice.name}. ` : ""}${p.voice.direction || "yes"}` : "none"}. Music: ${p.music?.source ?? "none"}${p.music?.brief ? `, ${p.music.brief}` : ""}${p.music?.bpm ? `, ${p.music.bpm} BPM` : ""}.`,
    p.story?.style ? `Illustration style: ${p.story.style}${p.story.characters?.length ? ` Characters: ${p.story.characters.map((c) => `${c.name} (${c.look})`).join("; ")}.` : ""}` : "",
    `Media: ${(p.media ?? []).map((m) => `${m.kind} from ${m.source}: ${m.brief}${m.query ? ` (search "${m.query}")` : ""}`).join("; ") || "none beyond the screens"}`,
    p.checks?.length ? `Checks: ${p.checks.map((c) => `${c.ok ? "ok" : "CHECK"} ${c.check}${c.note ? ` (${c.note})` : ""}`).join("; ")}` : "",
    p.needs?.length ? `Needs: ${p.needs.join("; ")}` : "",
  ];
  return lines.filter(Boolean).join("\n");
}

interface Need {
  id: string;
  kind: "video" | "photo" | "music" | "sfx";
  words: string;
  for: string;
  /** "team": only the team can supply it (a real screenshot of an app, their own file or premises). */
  from: "envato" | "team";
}

const KIND_OF = (s: string): Need["kind"] => (/^(video|clip)$/i.test(s) ? "video" : /^(photo|image)$/i.test(s) ? "photo" : /^(sfx|sound)$/i.test(s) ? "sfx" : /^music$/i.test(s) ? "music" : "video");

/** Media the video still needs: the script's envato: requests (or the plan's Envato media before there is a script), and the plan's team-supplied media. */
async function needsFor(ctx: Ctx, p: any): Promise<Need[]> {
  const { data: assets } = await ctx.me.db.from("motion_assets").select("meta").eq("project_id", p.id);
  const filled = new Set((assets ?? []).map((a: any) => a.meta?.fills).filter(Boolean));
  const out: Need[] = [];
  if (p.script?.scenes?.length) {
    for (const sc of p.script.scenes) {
      for (const m of sc.media ?? []) {
        const hit = String(m).match(/^envato:(?:(video|clip|photo|image|music|sfx|sound):)?(.*)$/i);
        if (hit && !filled.has(m)) out.push({ id: m, kind: KIND_OF(hit[1] ?? ""), words: hit[2].trim(), for: `scene ${sc.id}: ${String(sc.onScreen || sc.visual || "").slice(0, 80)}`, from: "envato" });
      }
    }
  } else {
    for (const m of (p.plan?.media ?? []) as Plan["media"]) {
      if (m.source !== "envato") continue;
      const id = `envato:${m.kind}:${m.query || m.brief}`;
      if (!filled.has(id)) out.push({ id, kind: m.kind, words: m.query || m.brief, for: m.for || m.brief, from: "envato" });
    }
  }
  // the real things only the team has (a WhatsApp chat, their Excel file, a bank app, their shop): the plan lists them
  for (const m of (p.plan?.media ?? []) as Plan["media"]) {
    if (m.source !== "team") continue;
    const id = `team:${m.kind}:${m.query || m.brief}`;
    if (!filled.has(id)) out.push({ id, kind: m.kind, words: m.brief || m.query || "", for: m.for || m.brief, from: "team" });
  }
  return out;
}

// ---------------------------------------------------------------- the screen library

async function libraryScreen(ctx: Ctx, key: string): Promise<{ id: string; name: string; meta: any } | undefined> {
  const { data, error } = await ctx.me.db.from("motion_assets").select("id, name, meta").is("project_id", null).eq("meta->>library", "screens").eq("meta->>key", key).limit(1);
  if (error) throw new Error(error.message);
  return data?.[0];
}

/** Stores a screen through motion-screen, which has ffmpeg for the PNG and the preview. */
async function saveScreen(ctx: Ctx, req: ScreenSave): Promise<ScreenSaveResult> {
  const res = await fetch(`${ctx.origin}/.netlify/functions/motion-screen`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${ctx.me.token}` },
    body: JSON.stringify(req),
  });
  const out: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || `The studio couldn't save the screen (${res.status}).`);
  return out as ScreenSaveResult;
}

function screenSaved(r: ScreenSaveResult): string {
  return [
    `${r.added ? "Added" : "Updated"} ${r.key}: ${r.name}, ${r.width}×${r.height}, ${r.elements} parts${r.full ? `, full page ${r.full.width}×${r.full.height} with ${r.full.elements} parts` : ""} (asset id ${r.id}).`,
    r.usedBy.length ? `Videos that show it and will use the change the next time they render: ${r.usedBy.join("; ")}.` : "",
    ...r.notes,
  ]
    .filter(Boolean)
    .join("\n");
}

// ---------------------------------------------------------------- the tools

export function registerTools(server: McpServer, ctx: Ctx) {
  const db = ctx.me.db;

  server.registerTool(
    "studio_guide",
    {
      title: "How the studio works",
      description: "What TaxStreem Motion can make and the choices a video brief takes: kinds of video, audiences, products, platforms, formats, templates and looks. Read this before the first plan_video.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    run("studio_guide", ctx, async () =>
      text(
        [
          INSTRUCTIONS,
          `\nKINDS OF VIDEO (kind):\n${typeMenu()}`,
          `\nAUDIENCES (audience):\n${AUDIENCES.map((a) => `- ${a.id}: ${a.label} (product ${a.product})`).join("\n")}`,
          `\nPRODUCTS (product):\n${PRODUCTS.map((p) => `- ${p.id}: ${p.label}${p.screens ? "" : " (no product screens yet: the plan uses type, photos and stock for it)"}`).join("\n")}`,
          `\nPLATFORMS: ${PLATFORMS.join(", ")}. FORMATS: 9:16 (Reels, TikTok, status), 1:1 (feeds), 16:9 (LinkedIn, YouTube, website).`,
          `\nTEMPLATES (template, optional: each kind has a default):\n${blueprintMenu()}`,
          `\nLOOKS: ${LOOKS.map((l) => `${l.id} (${l.name})`).join(", ")}. TaxStreem Calm is the default.`,
          `\nSHOW THE REAL THING (default): receipts, invoices, statements, spreadsheets, chats and bank alerts are drawn as the real objects, never icons. An app people know (WhatsApp, Excel, a bank app) looks best as a real screenshot on a real photo of a phone or laptop: when a video shows one, ask the person for a screenshot and a device photo (or license an Envato photo of a hand holding a phone with a blank screen), and add them with add_media.`,
        ].join("\n"),
      ),
    ),
  );

  server.registerTool(
    "list_videos",
    {
      title: "Recent videos",
      description: "The studio's most recent videos with their stage (plan, script, video), whether the plan is approved, the latest version and a link.",
      inputSchema: { limit: z.number().int().min(1).max(40).optional().describe("How many, newest first (default 12).") },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    run("list_videos", ctx, async ({ limit }: { limit?: number }) => {
      const { data, error } = await db.from("motion_projects").select("id, title, stage, format, version, plan, updated_at").or("archived.is.null,archived.eq.false").order("updated_at", { ascending: false }).limit(limit ?? 12);
      if (error) throw new Error(error.message);
      if (!data?.length) return text("No videos yet. plan_video starts one.");
      return text(
        data
          .map((p: any) => `- ${p.title} (id ${p.id}): ${p.stage}${p.plan ? (p.plan.approvedAt ? ", plan approved" : ", plan waiting for approval") : ""}${p.version ? `, version ${p.version}` : ""}, ${p.format}, updated ${String(p.updated_at).slice(0, 16).replace("T", " ")} · ${link(ctx, p.id)}`)
          .join("\n"),
      );
    }),
  );

  server.registerTool(
    "find_screens",
    {
      title: "Find product screens",
      description: "Searches the library of real TaxStreem product screens (Business, Personal, Partner Portal, Developer Portal, sign-in) by words, product and device, and gives each screen's key. Useful to suggest what a video can show; the planner picks screens on its own too. get_screen gives one screen in full.",
      inputSchema: {
        query: z.string().min(2).describe("Plain words, e.g. 'vat return', 'invoice', 'bank statement upload', 'payroll'."),
        product: z.string().optional().describe("The product part of the key, e.g. business, personal, partner, developer, account."),
        device: z.enum(["desktop", "iphone", "android", "tablet"]).optional().describe("iphone or android for 9:16, desktop for 16:9."),
        limit: z.number().int().min(1).max(30).optional(),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    run("find_screens", ctx, async ({ query, product, device, limit }: { query: string; product?: string; device?: string; limit?: number }) => {
      const data = await allRows((from, to) => db.from("motion_assets").select("name, meta").is("project_id", null).eq("meta->>library", "screens").order("id").range(from, to));
      const words = query.toLowerCase().split(/[^a-z0-9₦]+/).filter((w) => w.length > 1);
      const scored = data
        .filter((a: any) => (!product || a.meta.productKey === product || String(a.meta.key).startsWith(`${product}/`)) && (!device || a.meta.device === device))
        .map((a: any) => {
          const hay = `${a.meta.key} ${a.name} ${a.meta.caption} ${(a.meta.tags ?? []).join(" ")} ${a.meta.module} ${a.meta.screen} ${a.meta.state ?? ""}`.toLowerCase();
          return { a, s: words.reduce((n, w) => n + (hay.includes(w) ? (String(a.meta.key).includes(w) ? 3 : 1) : 0), 0) };
        })
        .filter((x) => x.s > 0)
        .sort((x, y) => y.s - x.s)
        .slice(0, limit ?? 12);
      if (!scored.length) return text("No screens match. Try other words, or leave out product and device.");
      return text(scored.map(({ a }) => `- ${a.meta.key}${a.meta.full ? " (also a full scrolling page: add #full)" : ""}: ${a.meta.caption}`).join("\n"));
    }),
  );

  server.registerTool(
    "plan_video",
    {
      title: "Plan a new video",
      description: "Starts a new video from a brief: the studio's Claude writes a production plan (angle, story, screens, claims, voice, music, media, length, template) from the brief and TaxStreem's knowledge base. Returns the video id; the plan is ready in about a minute (get_video). Nothing is produced until the plan is approved.",
      inputSchema: {
        kind: z.enum(KINDS).describe("What is being made; studio_guide lists them."),
        brief: z.string().min(10).describe("What the video should say or show, in the team member's words: the point, anything it must include or avoid, the occasion."),
        audience: z.enum(AUD).optional().describe("Who it's for (one of the ICP audiences, or everyone for the campaign)."),
        product: z.enum(PROD).optional().describe("Which product it shows; defaults to the audience's product."),
        platform: z.string().optional().describe("Where it runs, e.g. 'Instagram and TikTok', 'LinkedIn'."),
        format: z.enum(FORMATS).optional().describe("Defaults to the kind's format."),
        template: z.enum(TEMPLATES).optional().describe("A video template; each kind has a default."),
        title: z.string().max(120).optional(),
        autopilot: z.boolean().optional().describe("Produce on its own once the plan is approved (default true)."),
        presenter: z.string().optional().describe("UGC videos: who presents, by name or cast id (list_cast shows the cast). Defaults to Claude's pick."),
        voice: z.string().optional().describe("The ElevenLabs voice for the voiceover, by name or voice id, e.g. 'Chinedu'. Defaults to the studio's voice."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    run("plan_video", ctx, async (a: { kind: VideoTypeId; brief: string; audience?: string; product?: string; platform?: string; format?: Format; template?: string; title?: string; autopilot?: boolean; presenter?: string; voice?: string }) => {
      const kind = VIDEO_TYPE_BY_ID.get(a.kind)!;
      const format: Format = a.format ?? kind.format;
      const audience = a.audience ?? (kind.campaign ? "everyone" : undefined);
      const product = a.product ?? (audience ? AUDIENCE_BY_ID.get(audience)?.product : undefined) ?? (kind.campaign ? "all" : undefined);
      let presenter: string | undefined;
      if (a.presenter) {
        const { data: cast } = await db.from("motion_cast").select("id, name").eq("active", true);
        const want = a.presenter.trim().toLowerCase();
        presenter = (cast ?? []).find((m: any) => m.id === a.presenter || String(m.name).toLowerCase() === want || String(m.name).toLowerCase().startsWith(want))?.id;
        if (!presenter) return fail(`"${a.presenter}" isn't in the cast. Call list_cast to see who can present.`);
      }
      const brief: Brief = { type: kind.id, audience, product, platform: a.platform, goal: a.brief.trim(), autopilot: a.autopilot ?? true, ...(presenter ? { presenter } : {}), ...(a.voice?.trim() ? { voice: a.voice.trim() } : {}) };
      const { data: row, error } = await db
        .from("motion_projects")
        .insert({ title: a.title?.trim() || kind.label, format, stage: "plan", blueprint: a.template ?? kind.blueprint[format], brief })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      await start(ctx, { projectId: row.id, kind: "plan", text: a.voice?.trim() ? `${a.brief.trim()}\n\nVoiceover voice: ${a.voice.trim()}.` : a.brief.trim() });
      return text(`Planning "${a.title?.trim() || kind.label}" (video id ${row.id}). The plan takes about a minute: call get_video with this id, then show the person the plan. ${link(ctx, row.id)}`);
    }),
  );

  server.registerTool(
    "list_cast",
    {
      title: "List the cast",
      description: "The presenters for UGC videos: AI-made presenters and real people who agreed to appear, each with a voice, and the videos planned with each. Pass a name or id as plan_video's presenter. add_presenter and update_presenter change the cast.",
      inputSchema: { include_retired: z.boolean().optional().describe("Also list presenters taken out of the cast (they can be brought back with update_presenter).") },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    run("list_cast", ctx, async ({ include_retired }: { include_retired?: boolean }) => {
      let q = db.from("motion_cast").select("id, name, kind, role, portrait, voice_name, active").order("created_at");
      if (!include_retired) q = q.eq("active", true);
      const { data } = await q;
      const members = (data ?? []) as any[];
      const { data: vids } = members.length ? await db.from("motion_projects").select("id, title, brief").in("brief->>presenter", members.map((m) => m.id)) : { data: [] };
      const usedBy = new Map<string, string[]>();
      for (const v of (vids ?? []) as any[]) usedBy.set(v.brief.presenter, [...(usedBy.get(v.brief.presenter) ?? []), `"${v.title}" (${v.id})`]);
      const sheets = await castSheets(members.map((m) => m.id));
      const rows = members.map((m) => {
        const used = usedBy.get(m.id);
        return `- ${m.name} (${m.kind === "ai" ? "AI-made presenter" : "real person"})${m.active ? "" : " · RETIRED"}${m.role ? `: ${m.role}` : ""} · voice ${m.voice_name ?? "none"}${m.portrait ? "" : " · needs a photo before they can appear"}${sheets.has(m.id) ? " · has a character sheet" : ""} · ${used ? `videos: ${used.join(", ")}` : "no videos"} · id ${m.id}`;
      });
      return text(rows.length ? rows.join("\n") : "The cast is empty. add_presenter adds someone, or the studio's Cast window (Assets panel).");
    }),
  );

  /** Which presenters have a character sheet kept with them. */
  async function castSheets(ids: string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const { data } = await db.from("motion_assets").select("meta").eq("meta->>library", "cast").eq("meta->>view", "sheet").in("meta->>cast", ids);
    return new Set(((data ?? []) as any[]).map((a) => a.meta.cast));
  }

  /** A voice by ElevenLabs id or name, from the same list as the studio's voice picker. */
  async function findVoice(want: string): Promise<{ id: string; name: string }> {
    const res = await fetch(`${ctx.origin}/.netlify/functions/motion-voices`, { headers: { authorization: `Bearer ${ctx.me.token}` } });
    const out: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || `Couldn't read the voices (${res.status}).`);
    const all: { id: string; name: string }[] = [...(out.library ?? []), ...(out.cast ?? [])];
    const w = want.trim().toLowerCase();
    const v = all.find((x) => x.id === want.trim()) ?? all.find((x) => x.name.toLowerCase() === w) ?? all.find((x) => x.name.toLowerCase().startsWith(w)) ?? all.find((x) => x.name.toLowerCase().includes(w));
    if (v) return { id: v.id, name: v.name };
    // a Voice Library id the account doesn't have yet: add it, the first time it's picked
    if (/^[A-Za-z0-9]{20}$/.test(want.trim())) {
      const added = await addVoice({ id: want.trim() });
      return { id: added.id, name: added.name };
    }
    throw new Error(`No voice called "${want}" in the studio's ElevenLabs voices. Give its exact name, or its voice id from the Voice Library (add_voice adds a library voice).`);
  }

  /** Adds a voice from ElevenLabs' Voice Library to the studio's ElevenLabs account, through motion-voices. */
  async function addVoice(want: { id?: string; name?: string }): Promise<{ id: string; name: string; added: boolean }> {
    const res = await fetch(`${ctx.origin}/.netlify/functions/motion-voices`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${ctx.me.token}` },
      body: JSON.stringify({ action: "add", ...want }),
    });
    const out: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || `Couldn't add the voice (${res.status}).`);
    return out;
  }

  /** A presenter by id or name, retired ones included. */
  async function findPresenter(want: string): Promise<{ id: string; name: string; active: boolean }> {
    const { data } = await db.from("motion_cast").select("id, name, active").order("active", { ascending: false }).order("created_at", { ascending: false });
    const all = (data ?? []) as { id: string; name: string; active: boolean }[];
    const w = want.trim().toLowerCase();
    const hits = all.filter((m) => m.id === want.trim());
    const named = hits.length ? hits : all.filter((m) => m.name.toLowerCase() === w);
    if (!named.length) throw new Error(`"${want}" isn't in the cast. list_cast (with include_retired) shows who is.`);
    if (named.length > 1) throw new Error(`More than one presenter is called "${want}": ${named.map((m) => `${m.id}${m.active ? "" : " (retired)"}`).join(", ")}. Use the id.`);
    return named[0];
  }

  /** The studio's cast function, as the Cast window calls it. */
  async function castCall(body: Record<string, unknown>): Promise<any> {
    const res = await fetch(`${ctx.origin}/.netlify/functions/motion-cast`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${ctx.me.token}` },
      body: JSON.stringify(body),
    });
    const out: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || `The studio couldn't save that (${res.status}).`);
    return out;
  }

  const CAST_UPLOADS = "motion/library/cast/uploads/";
  const castUpload = (p: string | undefined, what: string) => {
    if (p === undefined) return undefined;
    if (!p.startsWith(CAST_UPLOADS) || p.includes("..")) throw new Error(`That ${what} path isn't one get_cast_upload_link gave.`);
    return p;
  };

  server.registerTool(
    "get_cast_upload_link",
    {
      title: "Upload link for a presenter's picture",
      description: "A one-time link to upload a presenter's portrait or character sheet (HTTP PUT with the picture as the body: JPEG, PNG or WebP). Then pass the returned uploaded_path to add_presenter or update_presenter. The portrait is what the lip-sync model animates: 9:16, the presenter facing the camera, face clear and well lit.",
      inputSchema: { filename: z.string().min(1).describe("The file's name with its extension, e.g. kola-portrait.jpg.") },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    run("get_cast_upload_link", ctx, async ({ filename }: { filename: string }) => {
      const safe = filename.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(-80) || "portrait.jpg";
      if (!/\.(jpe?g|png|webp)$/i.test(safe)) return fail("Send a JPEG, PNG or WebP picture (the filename needs that extension).");
      const path = `${CAST_UPLOADS}${crypto.randomUUID().slice(0, 8)}-${safe}`;
      const { data, error } = await db.storage.from("media").createSignedUploadUrl(path);
      if (error || !data) throw new Error(error?.message ?? "Couldn't make an upload link.");
      return text(`Upload with: PUT ${data.signedUrl}\n(body: the picture's bytes; header Content-Type: its type, e.g. image/jpeg; valid for 2 hours)\nThen use uploaded_path "${path}".`);
    }),
  );

  server.registerTool(
    "add_presenter",
    {
      title: "Add a presenter to the cast",
      description:
        "Adds a presenter for UGC videos, exactly as the studio's Cast window does: a name, whether they are AI-made (an invented person) or a real person, a line on who they are on camera, their portrait (uploaded with get_cast_upload_link) and the ElevenLabs voice they speak in. A real person needs their consent recorded, so ask the team member for it; never assume it. Optionally keeps a character sheet (front, side and back views) with them. They can present new videos at once.",
      inputSchema: {
        name: z.string().min(1).max(60),
        kind: z.enum(["ai", "person"]).describe("ai: an AI-made, invented person (speaks for TaxStreem as a host or in an obvious skit, never as a customer). person: a real person who agreed to appear."),
        role: z.string().max(200).describe("Who they are on camera, in a line, e.g. 'Calm Lagos tax adviser in his early thirties; explains things plainly'."),
        portrait: z.string().describe("uploaded_path from get_cast_upload_link: the 9:16 front-facing photo the lip-sync model animates."),
        voice: z.string().describe("The ElevenLabs voice they speak in, by name or voice id, e.g. 'Chinedu'."),
        style: z.string().max(300).optional().describe("How they move and sound on camera."),
        description: z.string().max(1000).optional().describe("AI-made presenters: what they look like, for the record."),
        character_sheet: z.string().optional().describe("uploaded_path of a character sheet (front, side and back views) to keep with them."),
        consent: z.string().optional().describe("Real people only: who agreed, and to what, in the team member's words."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    run("add_presenter", ctx, async (a: { name: string; kind: "ai" | "person"; role: string; portrait: string; voice: string; style?: string; description?: string; character_sheet?: string; consent?: string }) => {
      if (a.kind === "person" && (a.consent ?? "").trim().length < 10) return fail("A real person needs their consent recorded: ask who agreed, and to what, and pass it as consent.");
      const voice = await findVoice(a.voice);
      const m = await castCall({
        action: "save",
        kind: a.kind,
        name: a.name,
        role: a.role,
        style: a.style ?? "",
        prompt: a.description ?? "",
        path: castUpload(a.portrait, "portrait"),
        sheetPath: castUpload(a.character_sheet, "character sheet"),
        voiceId: voice.id,
        voiceName: voice.name,
        ...(a.kind === "person" ? { consent: { statement: a.consent!.trim() } } : {}),
      });
      return text(`Added ${m.name} to the cast (${m.kind === "ai" ? "AI-made presenter" : "real person"}, voice ${voice.name}${a.character_sheet ? ", character sheet kept" : ""}). Id ${m.id}. They show in the studio's Cast window and in New video's presenter list, and plan_video takes their name as presenter.`);
    }),
  );

  server.registerTool(
    "add_voice",
    {
      title: "Add a voice",
      description:
        "Adds a voice from ElevenLabs' shared Voice Library to the studio's ElevenLabs account, so it can be picked for voiceovers (plan_video's voice) and presenters (add_presenter, update_presenter), and shows in the studio's voice picker. Give the voice id from the Voice Library, and its name to help the search. A voice already in the account is left as it is. Adding is free on ElevenLabs but takes one of the plan's custom voice slots, so add the voices the team asked for, not extras.",
      inputSchema: {
        voice_id: z.string().optional().describe("The voice's id in ElevenLabs' Voice Library (20 letters and digits)."),
        name: z.string().optional().describe("The voice's name in the Voice Library, e.g. 'Ajusam'."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    run("add_voice", ctx, async ({ voice_id, name }: { voice_id?: string; name?: string }) => {
      if (!voice_id?.trim() && !name?.trim()) return fail("Give the voice id, its name, or both.");
      const v = await addVoice({ id: voice_id, name });
      return text(v.added ? `Added ${v.name} (voice id ${v.id}) to the studio's ElevenLabs voices. It can be picked for voiceovers and presenters now.` : `${v.name} (voice id ${v.id}) is already in the studio's ElevenLabs voices.`);
    }),
  );

  server.registerTool(
    "update_presenter",
    {
      title: "Change a presenter",
      description:
        "Changes a presenter, by name or id: their name, role, style, voice, portrait or character sheet, or takes them out of the cast (active false, as the Cast window's Remove does) or brings them back (active true). What you leave out stays. Taking someone out keeps the takes of videos already made, but a video planned with them can't be rebuilt until it gets another presenter, so check list_cast's videos and ask the team member first.",
      inputSchema: {
        presenter: z.string().describe("Name or id; use the id when two share a name."),
        name: z.string().min(1).max(60).optional(),
        role: z.string().max(200).optional(),
        style: z.string().max(300).optional(),
        voice: z.string().optional().describe("A new ElevenLabs voice, by name or voice id."),
        portrait: z.string().optional().describe("uploaded_path of a new portrait from get_cast_upload_link."),
        character_sheet: z.string().optional().describe("uploaded_path of a character sheet from get_cast_upload_link."),
        active: z.boolean().optional().describe("false takes them out of the cast; true brings them back."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    run("update_presenter", ctx, async (a: { presenter: string; name?: string; role?: string; style?: string; voice?: string; portrait?: string; character_sheet?: string; active?: boolean }) => {
      const { presenter, ...changes } = a;
      if (!Object.values(changes).some((v) => v !== undefined)) return fail("Nothing to change.");
      const who = await findPresenter(presenter);
      const voice = a.voice ? await findVoice(a.voice) : null;
      const m = await castCall({
        action: "update",
        id: who.id,
        name: a.name,
        role: a.role,
        style: a.style,
        active: a.active,
        path: castUpload(a.portrait, "portrait"),
        sheetPath: castUpload(a.character_sheet, "character sheet"),
        ...(voice ? { voiceId: voice.id, voiceName: voice.name } : {}),
      });
      const did = [a.active === false ? "taken out of the cast" : a.active === true ? "back in the cast" : "", voice ? `voice ${voice.name}` : "", a.portrait ? "new portrait" : "", a.character_sheet ? "character sheet kept" : "", a.name || a.role || a.style ? "details changed" : ""].filter(Boolean);
      return text(`${m.name} (id ${m.id}): ${did.join(", ")}.`);
    }),
  );

  server.registerTool(
    "revise_plan",
    {
      title: "Change the plan",
      description: "Asks the studio's Claude to revise a video's plan, e.g. 'make it 20 seconds', 'aim it at accountants', 'lead with the bank statement upload'. A revised plan needs approving again.",
      inputSchema: { video_id: z.string(), changes: z.string().min(3).describe("What to change, in the person's words.") },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    run("revise_plan", ctx, async ({ video_id, changes }: { video_id: string; changes: string }) => {
      const p = await project(ctx, video_id);
      if (p.spec?.scenes?.length) return fail("This video is already built; use build_video with notes to change it.");
      await start(ctx, { projectId: p.id, kind: "plan", text: changes.trim() });
      return text("Revising the plan (about a minute). Call get_video for the new revision.");
    }),
  );

  server.registerTool(
    "get_video",
    {
      title: "A video's status",
      description: "Everything about one video: the plan, the script, the latest version and review, the task running now, Envato items still needed and the link to watch. Use it to follow planning and production.",
      inputSchema: { video_id: z.string() },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    run("get_video", ctx, async ({ video_id }: { video_id: string }) => {
      const p = await project(ctx, video_id);
      const [{ data: jobs }, { data: msgs }] = await Promise.all([
        db.from("motion_jobs").select("kind, status, message, created_at, updated_at").eq("project_id", p.id).order("created_at", { ascending: false }).limit(4),
        db.from("motion_messages").select("role, content, data, created_at").eq("project_id", p.id).order("id", { ascending: false }).limit(4),
      ]);
      const live = (jobs ?? []).find((j: any) => j.status === "queued" || j.status === "running");
      const last = (jobs ?? [])[0];
      const needs = await needsFor(ctx, p);
      const script = p.script as any;
      const parts = [
        `VIDEO "${p.title}" (id ${p.id}) · ${p.format} · stage ${p.stage}${p.version ? ` · version ${p.version}` : ""}`,
        `Link: ${link(ctx, p.id)}`,
        live ? `WORKING NOW: ${live.kind} · ${live.message} (started ${String(live.created_at).slice(11, 19)} UTC). Check again in 20-30 seconds.` : last?.status === "error" ? `LAST TASK FAILED: ${last.kind} · ${last.message}` : "Nothing is running.",
        p.plan ? planText(p.plan) : live?.kind === "plan" ? "The plan is being written." : "No plan.",
        script?.scenes?.length
          ? `SCRIPT (${script.approvedAt ? `approved${script.approvedBy ? ` by ${script.approvedBy}` : ""}` : "waiting for approval"}), ${script.scenes.length} scenes, ${script.length ?? ""}s:\n${script.scenes.map((s: any, i: number) => `  ${i + 1}. ${s.seconds}s · VO "${s.vo}" · on screen "${s.onScreen}"`).join("\n")}`
          : "",
        needs.length ? `MEDIA STILL NEEDED: ${needs.filter((n) => n.from === "envato").length} from Envato, ${needs.filter((n) => n.from === "team").length} from the team (media_needs lists them).` : "",
        msgs?.length ? `LATEST MESSAGES:\n${(msgs as any[]).reverse().map((m) => `  [${m.role}${m.data?.by ? ` ${m.data.by}` : ""}] ${String(m.content).slice(0, 600)}`).join("\n")}` : "",
        p.version ? "To get MP4s, open the link and press Export (it renders in the browser)." : "",
      ];
      return text(parts.filter(Boolean).join("\n\n"));
    }),
  );

  server.registerTool(
    "approve_plan",
    {
      title: "Approve the plan",
      description: "Approves a video's current plan on behalf of the person who said yes, and starts work. then='produce' (default) lets the studio write the script, make the voiceover and music, and build the video on its own; then='script' stops after the script for the person to read. Only call after the person has clearly approved this plan.",
      inputSchema: { video_id: z.string(), then: z.enum(["produce", "script"]).optional() },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    run("approve_plan", ctx, async ({ video_id, then }: { video_id: string; then?: "produce" | "script" }) => {
      const p = await project(ctx, video_id);
      if (!p.plan) return fail("There's no plan to approve yet. get_video shows when it's ready.");
      if (p.plan.approvedAt) return fail(`This plan was already approved by ${p.plan.approvedBy ?? "the team"}. get_video shows progress.`);
      const plan = { ...p.plan, approvedAt: new Date().toISOString(), approvedBy: `${ctx.me.name} (via Claude)` };
      const { error } = await db.from("motion_projects").update({ plan, stage: "script", format: plan.format || p.format, blueprint: plan.blueprint || p.blueprint }).eq("id", p.id);
      if (error) throw new Error(error.message);
      if ((then ?? "produce") === "produce") {
        await start(ctx, { projectId: p.id, kind: "produce" });
        return text("Approved. Production has started: script, voiceover, music and the build take two to four minutes. Meanwhile, media_needs lists the Envato items to fetch and the real images to ask the team for.");
      }
      await start(ctx, { projectId: p.id, kind: "script", text: "Write the script from the approved plan." });
      return text("Approved. The script is being written (about a minute); show it to the person, then approve_script builds the video.");
    }),
  );

  server.registerTool(
    "approve_script",
    {
      title: "Approve the script and build",
      description: "Approves a video's script on behalf of the person who said yes, and builds the video from it. Only call after the person has approved the script.",
      inputSchema: { video_id: z.string() },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    run("approve_script", ctx, async ({ video_id }: { video_id: string }) => {
      const p = await project(ctx, video_id);
      if (!p.script?.scenes?.length) return fail("There's no script yet.");
      const script = { ...p.script, approvedAt: new Date().toISOString(), approvedBy: `${ctx.me.name} (via Claude)` };
      const { error } = await db.from("motion_projects").update({ script }).eq("id", p.id);
      if (error) throw new Error(error.message);
      await start(ctx, { projectId: p.id, kind: "generate", fromScript: true, text: "Build the video from the approved script." });
      return text("Approved. Building the video (one to two minutes); get_video shows when it's ready.");
    }),
  );

  server.registerTool(
    "build_video",
    {
      title: "Build or change the video",
      description: "Rebuilds a video: with notes, the studio's Claude changes the current version as asked ('slow scene 3 down', 'use the new music'); without notes, it rebuilds from the approved script, which is what to do after adding Envato media.",
      inputSchema: { video_id: z.string(), notes: z.string().optional() },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    run("build_video", ctx, async ({ video_id, notes }: { video_id: string; notes?: string }) => {
      const p = await project(ctx, video_id);
      const n = notes?.trim();
      if (n) {
        await start(ctx, { projectId: p.id, kind: "generate", text: n });
        return text("Working on it (one to two minutes). get_video shows the new version.");
      }
      if (!p.script?.approvedAt) return fail("There's no approved script to build from. Approve the plan or the script first, or give notes.");
      await start(ctx, { projectId: p.id, kind: "generate", fromScript: true, text: "Build the video again from the approved script with the media added since." });
      return text("Rebuilding from the script with the new media (one to two minutes). get_video shows the new version.");
    }),
  );

  server.registerTool(
    "media_needs",
    {
      title: "Media the video still needs",
      description: "What a video still needs that hasn't been added: Envato items (request id, kind, search words, what it's for, the Envato project to license them to) and real photos or screenshots only the team can supply (a WhatsApp chat, their Excel file, a bank app), which you ask the person for.",
      inputSchema: { video_id: z.string() },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    run("media_needs", ctx, async ({ video_id }: { video_id: string }) => {
      const p = await project(ctx, video_id);
      const needs = await needsFor(ctx, p);
      if (!needs.length) return text("Nothing is waiting: every Envato item and team file is in (or none was asked for).");
      const env = needs.filter((n) => n.from === "envato");
      const team = needs.filter((n) => n.from === "team");
      return text(
        [
          env.length ? `FROM ENVATO. Envato project to license them to: "TaxStreem Motion · ${p.title}"` : "",
          ...env.map((n, i) => `${i + 1}. ${n.kind}: "${n.words}" for ${n.for}\n   request id: ${n.id}`),
          env.length ? "For each: search Envato, pick what fits the plan, license and download it to that project, then add_media with the download link, the licence certificate link, the Envato item link and the request id." : "",
          team.length ? `${env.length ? "\n" : ""}FROM THE TEAM (real images only they have; the video looks real with them, so ask the person for each):` : "",
          ...team.map((n, i) => `${i + 1}. ${n.kind}: ${n.words} for ${n.for}\n   request id: ${n.id}`),
          team.length ? "When the person sends one, upload it with get_upload_link and add it with add_media (source \"team\", the request id), then build_video." : "",
        ]
          .filter(Boolean)
          .join("\n"),
      );
    }),
  );

  server.registerTool(
    "add_media",
    {
      title: "Add a licensed file to a video",
      description: "Adds a photo, clip, music or sound effect to a video from a download link (an Envato download, a ZIP is fine) or from a file uploaded with get_upload_link. The studio downloads it in the background, unzips it, converts clips to a 1080p MP4 and music to MP3, stores the licence certificate with it, and puts it in the scene that asked for it. Download links expire quickly, so call this right after licensing.",
      inputSchema: {
        video_id: z.string(),
        url: z.string().url().optional().describe("Direct download link (https)."),
        uploaded_path: z.string().optional().describe("The path returned by get_upload_link, instead of url."),
        kind: z.enum(["photo", "video", "music", "sfx"]),
        title: z.string().min(1).describe("The item's title on Envato."),
        author: z.string().optional(),
        item_url: z.string().url().optional().describe("The item's page on elements.envato.com."),
        licence_url: z.string().url().optional().describe("The licence certificate download link."),
        licence_text: z.string().optional().describe("The licence details, if there is no certificate link."),
        request_id: z.string().optional().describe("The request id from media_needs this file fills."),
        source: z.enum(["envato", "pexels", "team", "other"]).optional().describe("Default envato."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    run("add_media", ctx, async (a: { video_id: string; url?: string; uploaded_path?: string; kind: string; title: string; author?: string; item_url?: string; licence_url?: string; licence_text?: string; request_id?: string; source?: string }) => {
      const p = await project(ctx, a.video_id);
      if (!a.url && !a.uploaded_path) return fail("Give url (a download link) or uploaded_path (from get_upload_link).");
      if (a.url && !/^https:\/\//i.test(a.url)) return fail("The download link must be https.");
      if (a.uploaded_path && !a.uploaded_path.startsWith(`motion/${p.id}/incoming/`)) return fail("That uploaded_path isn't one get_upload_link gave for this video.");
      const input = { projectId: p.id, url: a.url, uploadedPath: a.uploaded_path, kind: a.kind, title: a.title, author: a.author, itemUrl: a.item_url, licenceUrl: a.licence_url, licenceText: a.licence_text, fills: a.request_id, source: a.source ?? "envato", by: ctx.me.name, licensedFor: `TaxStreem Motion · ${p.title}` };
      const { data: job, error } = await db.from("motion_jobs").insert({ project_id: p.id, kind: "fetch", status: "queued", message: `Adding ${a.title}`, input }).select("id").single();
      if (error) throw new Error(error.message);
      const res = await fetch(`${ctx.origin}/.netlify/functions/motion-ingest`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${ctx.me.token}` },
        body: JSON.stringify({ jobId: job.id }),
      });
      if (res.status >= 400) {
        await db.from("motion_jobs").update({ status: "error", message: `Couldn't start the download (${res.status}).` }).eq("id", job.id);
        return fail("The studio couldn't start the download. Try again.");
      }
      return text(`Adding "${a.title}" in the background (usually under a minute; clips take longer). get_video shows it under the running task; when every item is in, build_video rebuilds with them.`);
    }),
  );

  server.registerTool(
    "get_upload_link",
    {
      title: "Upload link for a file",
      description: "A one-time link to upload a file straight into a video's storage (HTTP PUT with the file as the body, up to 50 MB), for when there is a file rather than a download link. Then call add_media with the returned uploaded_path.",
      inputSchema: { video_id: z.string(), filename: z.string().min(1) },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    run("get_upload_link", ctx, async ({ video_id, filename }: { video_id: string; filename: string }) => {
      const p = await project(ctx, video_id);
      const safe = filename.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(-80) || "file";
      const path = `motion/${p.id}/incoming/${crypto.randomUUID().slice(0, 8)}-${safe}`;
      const { data, error } = await db.storage.from("media").createSignedUploadUrl(path);
      if (error || !data) throw new Error(error?.message ?? "Couldn't make an upload link.");
      return text(`Upload with: PUT ${data.signedUrl}\n(body: the file bytes; header Content-Type: the file's type; valid for 2 hours, up to 50 MB)\nThen add_media with uploaded_path "${path}".`);
    }),
  );

  // ---------------------------------------------------------------- the screen library

  server.registerTool(
    "get_screen",
    {
      title: "One library screen in full",
      description: "Everything the screen library holds about one screen, by its key: product, module, screen, state, device, caption, tags, address, size, its parts with their boxes, the text on it, its full page, and the videos that show it. Read it before update_screen.",
      inputSchema: { key: z.string().min(3).describe("The screen's key from find_screens, e.g. business/iphone/vat-returns.") },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    run("get_screen", ctx, async ({ key }: { key: string }) => {
      const a = await libraryScreen(ctx, key.replace(/#full$/, ""));
      if (!a) return fail(`The library has no screen ${key}. find_screens shows the keys.`);
      const m = a.meta as ScreenMeta;
      const l: ScreenLabels = m.labels ? await download(db, m.labels).then((b) => JSON.parse(b.toString("utf8"))).catch(() => ({ key: m.key, elements: [] })) : { key: m.key, elements: [] };
      const r3 = (v: number) => Math.round(v * 1000) / 1000;
      const part = (e: any) => `  ${e.kind} "${e.label}" x ${r3(e.box.x)} y ${r3(e.box.y)} w ${r3(e.box.w)} h ${r3(e.box.h)}`;
      const videos = await videosShowing(db, a.id, m.key);
      return text(
        [
          `SCREEN ${m.key} (asset id ${a.id}): ${screenTitle(m)}`,
          `product "${m.product}" · module "${m.module}" · screen "${m.screen}"${m.state ? ` · state "${m.state}"` : ""} · device ${m.device} · ${m.width}×${m.height}${m.business ? ` · business "${m.business}"` : ""}`,
          `url: ${m.url || "none"}`,
          `caption: ${m.caption}`,
          `tags: ${(m.tags ?? []).join(", ") || "none"}`,
          `parts (${(l.elements ?? []).length}, fractions of the picture):\n${(l.elements ?? []).map(part).join("\n") || "  none"}`,
          m.full ? `full page ${m.full.width}×${m.full.height} (media id "${a.id}#full"), parts (${l.full?.elements?.length ?? 0}, fractions of the full page):\n${(l.full?.elements ?? []).map(part).join("\n") || "  none"}` : "No full page.",
          l.text ? `text on the screen: ${l.text.length > 3000 ? `${l.text.slice(0, 3000)}…` : l.text}` : "",
          videos.length ? `Videos that show it: ${videos.join("; ")}.` : "No video shows it now.",
        ]
          .filter(Boolean)
          .join("\n"),
      );
    }),
  );

  server.registerTool(
    "get_screen_upload_link",
    {
      title: "Upload link for a library screen",
      description: "A one-time link to upload a screenshot for the screen library (HTTP PUT with the picture as the body: PNG, JPEG or WebP, up to 40 MB), for when there is a file rather than a link to it. Then pass the returned uploaded_path to add_screen or update_screen as image (or full_page.image).",
      inputSchema: { filename: z.string().min(1) },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    run("get_screen_upload_link", ctx, async ({ filename }: { filename: string }) => {
      const safe = filename.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(-80) || "screen.png";
      const path = `${SCREEN_INCOMING}${crypto.randomUUID().slice(0, 8)}-${safe}`;
      const { data, error } = await db.storage.from("media").createSignedUploadUrl(path);
      if (error || !data) throw new Error(error?.message ?? "Couldn't make an upload link.");
      return text(`Upload with: PUT ${data.signedUrl}\n(body: the picture's bytes; header Content-Type: its type, e.g. image/png; valid for 2 hours)\nThen use uploaded_path "${path}" as the image.`);
    }),
  );

  const screenInput = {
    ...FieldsSchema,
    elements: z.array(ElementSchema).max(400).optional().describe("The screen's parts worth aiming at or pressing: buttons, headings, fields, tabs, panels, rows, charts, with boxes in fractions of the picture. On update_screen, the whole new list (it replaces the old one)."),
    full_page: FullPageSchema.optional().describe("For a long page: a tall picture of the whole page, and its parts in fractions of that picture."),
  };

  server.registerTool(
    "add_screen",
    {
      title: "Add a screen to the library",
      description:
        "Adds a new real TaxStreem product screen to the studio's screen library, stored exactly as Import library stores it (the picture as a PNG, a preview, a labels file with its parts and text, and the full page when given), so the planner, find_screens and product journeys can use it at once. Needs the key, the picture, module, screen and caption; give tags and the parts too. Fails if the key is taken (use update_screen).",
      inputSchema: {
        key: z.string().min(5).describe("product/device/name in lower case with hyphens, e.g. business/iphone/payroll-run. The device is desktop, iphone, android or tablet."),
        image: SourceSchema.describe("The screenshot: an https link, or uploaded_path from get_screen_upload_link."),
        ...screenInput,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    run("add_screen", ctx, async (a: Omit<ScreenSave, "mode">) => {
      const r = await saveScreen(ctx, { ...a, mode: "add" });
      return text(screenSaved(r));
    }),
  );

  server.registerTool(
    "update_screen",
    {
      title: "Change a library screen",
      description:
        "Changes a screen already in the library, by its key: any of its facts (product, module, screen, state, caption, tags, address, business, text), its parts, its picture, or its full page. What you leave out stays as it is; tags and elements, when given, replace the old lists. A new picture replaces the old one in place, so every video that shows the screen uses the new picture the next time it renders: read get_screen first, and tell the person which videos it lists.",
      inputSchema: {
        key: z.string().min(5).describe("The screen's key from find_screens or get_screen."),
        image: SourceSchema.optional().describe("A new screenshot, to replace the picture."),
        ...screenInput,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    run("update_screen", ctx, async (a: Omit<ScreenSave, "mode">) => {
      const changes = Object.entries(a).filter(([k, v]) => k !== "key" && v !== undefined);
      if (!changes.length) return fail("Nothing to change: give the facts, parts or picture to update.");
      const r = await saveScreen(ctx, { ...a, mode: "update" });
      return text(screenSaved(r));
    }),
  );
}
