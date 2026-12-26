// Background job (up to 15 minutes): Claude writes the script, designs or edits the video, or
// reviews rendered frames; stock imports and AI images run here too because they can be slow.
import type { Config } from "@netlify/functions";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireUser, download } from "./_lib/db";
import { env } from "./_lib/http";
import { getClaude, getKey, type ClaudeCred } from "./_lib/keys";
import { BLUEPRINT_BY_ID, blueprintGuide, blueprintMenu } from "../../src/runtime/blueprints";
import { cleanBible, storyPrompt } from "../../src/runtime/storybible";
import { callTool, MODEL, type Block, type Msg } from "./_lib/claude";
import { GENERATE_SYSTEM, PLAN_SYSTEM, PLAN_TOOL, REVIEW_SYSTEM, REVIEW_TOOL, SCRIPT_SYSTEM, SCRIPT_TOOL, UPDATE_TOOL } from "./_lib/prompts";
import { AUDIENCE_BY_ID, VIDEO_TYPE_BY_ID, typeGuide, typeMenu, type Brief, type Plan } from "../../src/runtime/videotypes";
import { composeMusic, makeVoiceover, pickVoice } from "./_lib/audiogen";
import { knowledgeBlock, loadKnowledge, withKnowledge } from "./_lib/knowledge";
import { generateImage, generateVideo, importStock, pexelsSearch, storeAsset, youtubeLinks, youtubeRef, type StoredAsset } from "./_lib/media";
import { ensureKit, makeCustomSfx } from "./_lib/sfxgen";
import { lottieForRequest } from "./_lib/lottie";
import { castBlock, loadCast, prepareTalkScenes, takeKey, takeWindow, type CastMember } from "./_lib/cast";
import { checkSpec } from "../../src/runtime/validate";
import { applyEdits, hasEdits, type SpecEdits } from "../../src/runtime/specedits";
import { mediaIds } from "../../src/runtime/audioplan";
import { LOOK_BY_ID } from "../../src/runtime/looks";
import { allRows } from "../../src/runtime/pages";
import { describeScreen, devicesFor, isScreen, resolveFlowTargets, searchScreens, type ScreenLabels } from "../../src/runtime/screens";
import type { FocusMark, Format, Script, ScriptScene, VideoSpec } from "../../src/runtime/types";

export const config: Config = { background: true };

interface Asset {
  id: string;
  project_id: string | null;
  kind: "image" | "audio" | "voice" | "video" | "reference" | "document" | "lottie";
  name: string;
  path: string;
  mime: string;
  meta: any;
}

const ORIENT: Record<string, string> = { "9:16": "portrait", "16:9": "landscape", "1:1": "square" };

export default async (req: Request) => {
  let jobId = "";
  let db: SupabaseClient | null = null;
  const update = (fields: Record<string, unknown>) => db!.from("motion_jobs").update(fields).eq("id", jobId);
  try {
    const b: any = await req.json();
    jobId = b.jobId;
    const me = await requireUser(req);
    db = me.db;
    const { data: job } = await db.from("motion_jobs").select("*").eq("id", jobId).single();
    if (!job) throw new Error("Job not found");
    const { data: project } = await db.from("motion_projects").select("*").eq("id", job.project_id).single();
    if (!project) throw new Error("Video not found");
    const target = job.input?.library ? null : project.id;

    // ---------------------------------------------------------- media jobs
    if (job.kind === "import") {
      await update({ status: "running", message: "Downloading from Pexels" });
      const key = await getKey(db, "pexels");
      void key;
      const asset = await importStock(db, job.input.item, target);
      await update({ status: "done", message: "Imported", result: { assetId: asset.id } });
      return;
    }
    if (job.kind === "imagegen") {
      await update({ status: "running", message: "Asking ElevenLabs for the image" });
      const key = await getKey(db, "elevenlabs");
      const prompt = String(job.input.prompt ?? "").trim();
      const img = await generateImage(key, prompt, job.input.aspect || project.format, job.input.model || env("MOTION_IMAGE_MODEL") || undefined, async (m) => void (await update({ message: m })));
      const asset = await storeAsset(db, { projectId: target, kind: "image", name: `AI image: ${prompt.slice(0, 60)}`, buf: img.buf, mime: img.mime, meta: { source: "elevenlabs", model: img.model, prompt } });
      await update({ status: "done", message: "Image ready", result: { assetId: asset.id } });
      return;
    }

    // ---------------------------------------------------------- autopilot: hand the approved plan to the script writer
    if (job.kind === "produce") {
      if (!project.plan?.approvedAt) throw new Error("Approve the plan first.");
      await update({ status: "running", message: "Starting production" });
      const { data: m } = await db
        .from("motion_messages")
        .insert({ project_id: project.id, role: "user", content: "Write the script from the approved plan.", data: { autopilot: true, by: "Autopilot", script: true } })
        .select("id")
        .single();
      const next = await dispatch(req, db, project.id, "script", { text: "Write the script from the approved plan.", autopilot: true, messageId: m?.id ?? null, attachments: [] });
      await update({ status: "done", message: "Writing the script", result: { next } });
      return;
    }

    // ---------------------------------------------------------- Claude jobs
    await update({ status: "running", message: job.kind === "review" ? "Looking at the rendered frames" : job.kind === "script" ? `Writing with ${MODEL()}` : `Designing with ${MODEL()}` });
    const cred = await getClaude(db);
    const kb = await loadKnowledge(db);
    const cast = await loadCast(db).catch(() => [] as CastMember[]);
    const scriptSystem = withKnowledge(SCRIPT_SYSTEM, knowledgeBlock(kb, "script"));
    const buildSystem = withKnowledge(GENERATE_SYSTEM, knowledgeBlock(kb, "build"));
    const reviewSystem = withKnowledge(REVIEW_SYSTEM, knowledgeBlock(kb, "review"));
    const loadAssets = () => allRows<Asset>((from, to) => db!.from("motion_assets").select("*").or(`project_id.eq.${project.id},project_id.is.null`).order("created_at").order("id").range(from, to));
    let assets = await loadAssets();
    const idsFor = (list: Asset[]) => ({
      imageIds: new Set(list.filter((a) => a.kind === "image").flatMap((a) => (a.meta?.full ? [a.id, `${a.id}#full`] : [a.id]))),
      videoIds: new Set(list.filter((a) => a.kind === "video").map((a) => a.id)),
      audioIds: new Set(list.filter((a) => a.kind === "audio" || a.kind === "voice").map((a) => a.id)),
      lottieIds: new Set(list.filter((a) => a.kind === "lottie").map((a) => a.id)),
      format: project.format as Format,
    });

    if (job.kind === "plan") {
      await update({ message: "Planning the video" });
      const { data: msgs } = await db.from("motion_messages").select("role, content, data, id").eq("project_id", project.id).order("id", { ascending: false }).limit(14);
      const history = (msgs ?? []).reverse();
      const brief: Brief = project.brief ?? {};
      const kind = brief.type ? VIDEO_TYPE_BY_ID.get(brief.type) : undefined;
      const aud = brief.audience ? AUDIENCE_BY_ID.get(brief.audience) : undefined;
      const docs = await documentBlocks(db, assets, project.id);
      const screens = assets.filter((a) => isScreen(a.meta));
      const context = [
        `Brief: ${kind ? kind.label : "the team hasn't picked a kind of video"}; audience: ${aud ? aud.label : "not picked"}; product: ${brief.product || "not picked"}; platform: ${brief.platform || "not given"}; format asked for: ${project.format}.`,
        brief.goal ? `What the team wants:\n${brief.goal}` : "",
        kind ? typeGuide(kind, project.format as Format) : `Kinds of video:\n${typeMenu()}`,
        `The screens library has ${screens.length} screens; the knowledge base's screens map lists them by product, area and key.`,
        castBlock(cast),
        (brief as any).presenter ? `The team picked the presenter "${(brief as any).presenter}" (put it in plan.presenter).` : "",
        `The team's own files on this video:\n${describeAssets(assets.filter((a) => a.project_id === project.id)) || "(none)"}`,
        project.plan ? `Current plan (revision ${project.plan.revision ?? 1}${project.plan.approvedAt ? ", approved" : ""}):\n${JSON.stringify(project.plan)}` : "There is no plan yet: write the first one.",
        `Today is ${new Date().toISOString().slice(0, 10)}.`,
      ]
        .filter(Boolean)
        .join("\n\n");
      const out = await callTool<{ reply: string; plan?: Plan }>({ cred, system: withKnowledge(PLAN_SYSTEM, knowledgeBlock(kb, "plan")), messages: toMessages(history, context, docs), tool: PLAN_TOOL as any, maxTokens: 12000 });
      let saved = false;
      if (out.input.plan) {
        const plan = cleanPlan(out.input.plan, project, screens);
        const fields: Record<string, unknown> = { plan, title: plan.title || project.title, blueprint: plan.blueprint || project.blueprint };
        if (!project.spec?.scenes?.length && !project.script) fields.stage = "plan";
        if (plan.format && plan.format !== project.format && !project.spec?.scenes?.length) fields.format = plan.format;
        await db.from("motion_projects").update(fields).eq("id", project.id);
        saved = true;
      }
      await db.from("motion_messages").insert({ project_id: project.id, role: "assistant", content: out.input.reply || "Done.", data: { plan: saved, model: MODEL(), usage: out.usage } });
      await update({ status: "done", message: saved ? "Plan ready" : "Answered", result: { plan: saved, usage: out.usage } });
      return;
    }

    if (job.kind === "generate" || job.kind === "script") {
      const isScript = job.kind === "script";
      const fromScript = !!job.input?.fromScript;
      const { data: msgs } = await db.from("motion_messages").select("role, content, data, id").eq("project_id", project.id).order("id", { ascending: false }).limit(18);
      const history = (msgs ?? []).reverse();
      const plan: Plan | null = project.plan?.approvedAt ? project.plan : null;
      // the approved plan's screens come attached, so their parts are listed for the script and the build
      const planScreens = plan ? planScreenIds(plan, assets) : [];
      const attachIds: string[] = [...(job.input?.attachments ?? []), ...planScreens];
      const latestText = String(job.input?.text ?? "");
      const script: Script | null = project.script ?? null;
      const screenFind = await screenContext(db, assets, project, attachIds, `${latestText}\n${history.filter((m) => m.role === "user").slice(-3).map((m) => m.content).join("\n")}\n${script ? `${script.title} ${script.idea} ${script.scenes.map((sc) => `${sc.onScreen} ${sc.visual}`).join(" ")}` : ""}`);
      const docs = await documentBlocks(db, assets, project.id);
      const visuals = [...docs, ...(await visualBlocks(db, assets, project, attachIds, latestText, screenFind.show))];
      const pexelsOn = await getKey(db, "pexels").then(() => true, () => false);
      const waiting = (script?.scenes ?? []).flatMap((sc) => (sc.media ?? []).filter((m) => /^envato:/i.test(m)).map((m) => `${sc.id}: ${m}`));
      const bp = script?.blueprint || project.blueprint || null;
      const context = [
        `Project format: ${project.format}. Title: ${project.title}.`,
        ...(job.input?.sound?.voice || job.input?.sound?.music
          ? [`Autopilot made this video's sound:${job.input.sound.voice ? ` the voiceover "${job.input.sound.voice}" (word timings; set audio.voice to it, captions on, and cut scenes where its sentences start)` : ""}${job.input.sound.music ? `${job.input.sound.voice ? ";" : ""} music "${job.input.sound.music}" composed to the script's length (set audio.music to it)` : ""}.`]
          : []),
        ...(plan ? [`APPROVED PLAN (revision ${plan.revision ?? 1}):\n${JSON.stringify(stripPlan(plan))}`, ...(VIDEO_TYPE_BY_ID.get(plan.type) ? [typeGuide(VIDEO_TYPE_BY_ID.get(plan.type)!, project.format as Format)] : [])] : []),
        bp ? blueprintGuide(bp) : `The team hasn't picked a video template. Templates:\n${blueprintMenu()}`,
        `Pexels stock is ${pexelsOn ? "on: stock: requests in a spec are fetched automatically" : "off: don't use stock: requests; ask for envato: files in the script instead"}.`,
        ...(waiting.length && !isScript ? [`Envato files the script asks for that haven't been added yet (build those scenes without them): ${waiting.join("; ")}.`] : []),
        `Assets you can use:\n${describeAssets(assets.filter((a) => !hiddenAsset(a))) || "(none uploaded yet)"}`,
        ...(cast.length ? [castBlock(cast)] : []),
        ...(plan?.presenter ? [`The presenter for this video is "${plan.presenter}"${cast.find((m) => m.id === plan.presenter) ? ` (${cast.find((m) => m.id === plan.presenter)!.name})` : ""}: use them in every talk scene.`] : []),
        ...(screenFind.text ? [screenFind.text] : []),
        isScript
          ? script
            ? `Current script:\n${JSON.stringify(script)}`
            : "There is no script yet: write the first one from the team's idea and context."
          : fromScript && script
            ? `APPROVED SCRIPT to build from:\n${JSON.stringify(script)}${project.spec?.scenes?.length ? `\n\nThe previous video (replace it with one built from this script, reusing scene ids where scenes match):\n${JSON.stringify(project.spec)}` : ""}`
            : project.spec?.scenes?.length
              ? `Current spec (version ${project.version}):\n${JSON.stringify(project.spec)}${script?.approvedAt ? `\n\nIt was built from this approved script; keep on-screen words consistent with it unless the team asks otherwise:\n${JSON.stringify(script)}` : ""}`
              : "There is no video yet: build the first cut.",
      ].join("\n\n");
      const messages = toMessages(history, context, visuals);

      if (isScript) {
        await update({ message: "Writing the script" });
        const out = await callTool<{ reply: string; script?: Script }>({ cred, system: scriptSystem, messages, tool: SCRIPT_TOOL as any, maxTokens: 12000 });
        let saved = false;
        if (out.input.script) {
          const clean = fillAddedMedia(cleanScript(out.input.script, project.format, project.script ?? null), assets);
          await db.from("motion_projects").update({ script: clean, stage: "script", title: clean.title || project.title }).eq("id", project.id);
          saved = true;
        }
        await db.from("motion_messages").insert({ project_id: project.id, role: "assistant", content: out.input.reply || "Done.", data: { script: saved, model: MODEL(), usage: out.usage } });
        if (job.input?.autopilot && saved) {
          await update({ message: "Script ready: making the sound" });
          const { data: fresh } = await db.from("motion_projects").select("*").eq("id", project.id).single();
          const sound = await autopilotSound(db, fresh, (m) => update({ message: m }));
          const script = { ...fresh.script, approvedAt: new Date().toISOString(), approvedBy: "Autopilot" };
          await db.from("motion_projects").update({ script }).eq("id", project.id);
          const { data: m } = await db
            .from("motion_messages")
            .insert({ project_id: project.id, role: "user", content: "Build the video from the approved script.", data: { autopilot: true, by: "Autopilot", fromScript: true, sound } })
            .select("id")
            .single();
          const next = await dispatch(req, db, project.id, "generate", { text: "Build the video from the approved script.", fromScript: true, autopilot: true, sound: { voice: sound.voice, music: sound.music }, messageId: m?.id ?? null, attachments: [] });
          await update({ status: "done", message: "Script ready: building", result: { script: saved, usage: out.usage, next, sound } });
          return;
        }
        await update({ status: "done", message: saved ? "Script ready" : "Answered", result: { script: saved, usage: out.usage } });
        return;
      }

      await update({ message: fromScript ? "Building the video from the script" : "Writing the video" });
      let out = await callTool<{ reply: string; title?: string; spec?: VideoSpec; edits?: SpecEdits }>({ cred, system: buildSystem, messages, tool: UPDATE_TOOL as any, maxTokens: 48000 });
      let usage = out.usage;
      let saved: number | null = null;
      let notes: string[] = [];
      // the answer is a whole spec, or edits to the current version (only the scenes that change)
      let draft = draftFrom(out.input, project.spec);
      if (draft) {
        // an illustrated story keeps the bible from its script or plan even if the build left it out
        const keepBible = (sp: VideoSpec) => {
          const b = cleanBible(sp.story) ?? cleanBible(script?.story) ?? cleanBible(plan?.story);
          if (b) sp.story = b;
        };
        keepBible(draft.spec);
        const aimed = await aimFlowSteps(db, draft.spec, assets);
        const fetched = await resolveMedia(db, draft.spec, project, target, (m) => update({ message: m }), cred);
        fetched.problems.push(...draft.problems, ...prepareTalkScenes(draft.spec, cast).problems);
        if (fetched.added) assets = await loadAssets();
        let checked = checkSpec(draft.spec, idsFor(assets));
        const problems = [...fetched.problems, ...checked.errors];
        if (problems.length) {
          await update({ message: "Fixing a few problems in the draft" });
          const retry = await callTool<{ reply: string; title?: string; spec?: VideoSpec }>({
            cred,
            system: buildSystem,
            messages: [
              ...messages,
              { role: "assistant", content: `Draft spec:\n${JSON.stringify(draft.spec)}` },
              {
                role: "user",
                content: `The renderer rejected that draft:\n- ${problems.join("\n- ")}\n${fetched.added ? `\nThese media were fetched for you and are now assets:\n${describeAssets(assets.filter((a) => fetched.ids.includes(a.id)))}\n` : ""}Call update_video again with the same reply and "edits" that fix these problems in the draft above (only the scenes you change, complete).`,
              },
            ],
            tool: UPDATE_TOOL as any,
            maxTokens: 24000,
          });
          usage = { input: usage.input + retry.usage.input, output: usage.output + retry.usage.output };
          const redraft = draftFrom(retry.input, draft.spec);
          if (redraft) {
            out = { ...retry, input: { ...retry.input, reply: retry.input.reply || out.input.reply, title: retry.input.title ?? out.input.title } };
            draft = redraft;
            keepBible(draft.spec);
            aimed.splice(0, aimed.length, ...(await aimFlowSteps(db, draft.spec, assets)));
            const again = await resolveMedia(db, draft.spec, project, target, (m) => update({ message: m }), cred);
            again.problems.push(...draft.problems, ...prepareTalkScenes(draft.spec, cast).problems);
            if (again.added) assets = await loadAssets();
            checked = checkSpec(draft.spec, idsFor(assets));
            checked.errors.push(...again.problems);
          }
          if (checked.errors.length) throw new Error(`Claude's video had problems it couldn't fix: ${checked.errors.join(" ")}`);
        }
        notes = [...checked.notes, ...fetched.notes, ...aimed];
        const spec = checked.spec;
        // a take whose stretch of the voice no longer matches its scene is dropped (the portrait stands in until remade)
        const staleTakes = dropStaleTakes(spec, assets);
        if (staleTakes) notes.push(`${staleTakes} presenter take${staleTakes === 1 ? " is" : "s are"} out of date and will be remade.`);
        if (out.input.title) spec.title = String(out.input.title).slice(0, 120);
        // autopilot's own sound always reaches the video, even if the draft forgot it
        const sound = job.input?.sound as { voice?: string; music?: string } | undefined;
        if (sound?.voice || sound?.music) {
          spec.audio = { ...(spec.audio ?? {}) };
          if (sound.voice && !spec.audio.voice) {
            spec.audio.voice = sound.voice;
            spec.captions = { ...(spec.captions ?? {}), enabled: true } as any;
          }
          if (sound.music && !spec.audio.music) spec.audio = { ...spec.audio, music: sound.music, musicVolume: spec.audio.voice ? 0.3 : 0.85 };
        }
        // the sound kit's cues are made once for the whole team, the first time a video asks for sound design
        if (spec.audio?.sfx) {
          const ek = await getKey(db, "elevenlabs").catch(() => null);
          if (ek) {
            await update({ message: "Making the sound kit" });
            await ensureKit(db, ek).catch((e) => notes.push(`Sound kit: ${(e as Error).message}`));
          }
        }
        saved = await saveVersion(db, project, spec, fromScript ? "script" : "ai", fromScript ? "Built from the script" : firstLine(job.input?.text) || "Claude edit");
        if (fromScript || project.stage !== "video") await db.from("motion_projects").update({ stage: "video" }).eq("id", project.id);
      }
      await db.from("motion_messages").insert({ project_id: project.id, role: "assistant", content: out.input.reply || "Done.", data: { version: saved, notes, model: MODEL(), usage } });
      // a presenter who talks gets their takes made from the voiceover, in the background
      if (saved) {
        const { data: now } = await db.from("motion_projects").select("spec").eq("id", project.id).single();
        if ((now?.spec as VideoSpec | null)?.scenes?.some((sc) => sc.type === "talk" && !sc.props?.take)) await startTakes(req, db, project.id).catch((e) => console.error("takes", e));
      }
      if (job.input?.autopilot && saved) {
        const waiting = (project.script?.scenes ?? []).flatMap((sc: ScriptScene) => (sc.media ?? []).filter((x) => /^envato:/i.test(x)));
        await db.from("motion_messages").insert({
          project_id: project.id,
          role: "assistant",
          content: `Autopilot finished: version ${saved} is ready to watch. When it opens, Claude looks at the rendered frames and fixes what it can.${waiting.length ? ` ${waiting.length} Envato ${waiting.length === 1 ? "item is" : "items are"} still to add; the scenes play without them until then.` : ""} Export makes the MP4s.`,
          data: { autopilot: "done", version: saved },
        });
      }
      await update({ status: "done", message: saved ? `Version ${saved} ready` : "Answered", result: { version: saved, usage } });
      return;
    }

    if (job.kind === "review") {
      const r = job.input?.review ?? {};
      if (r.version !== project.version) {
        await update({ status: "done", message: "Skipped: a newer version exists", result: { skipped: true } });
        return;
      }
      const sheet = await download(db, r.sheetPath);
      const content: Block[] = [
        { type: "text", text: `Contact sheet of version ${project.version}, rendered at ${r.format || project.format}:` },
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data: sheet.toString("base64") } },
        {
          type: "text",
          text: `Spec:\n${JSON.stringify(project.spec)}\n\nRenderer warnings:\n${(r.warnings ?? []).map((w: string) => `- ${w}`).join("\n") || "(none)"}\n\nAssets:\n${describeAssets(assets.filter((a) => (!isScreen(a.meta) || inSpecIds(project).has(a.id)) && a.meta?.library !== "sfx" && a.meta?.library !== "cast"))}${project.script?.approvedAt ? `\n\nApproved script:\n${JSON.stringify(project.script)}` : ""}`,
        },
      ];
      const out = await callTool<{ inspected: string[]; issues: any[]; verdict: string; summary: string; spec?: VideoSpec; edits?: SpecEdits }>({
        cred,
        system: reviewSystem,
        messages: [{ role: "user", content }],
        tool: REVIEW_TOOL as any,
        maxTokens: 24000,
      });
      let saved: number | null = null;
      const fix = out.input.verdict !== "ready" ? draftFrom(out.input, project.spec) : null;
      if (fix && !fix.problems.length) {
        await aimFlowSteps(db, fix.spec, assets);
        const checked = checkSpec(fix.spec, idsFor(assets));
        if (!checked.errors.length) saved = await saveVersion(db, project, checked.spec, "review", "Frame review fixes");
      }
      await db.from("motion_messages").insert({
        project_id: project.id,
        role: "assistant",
        content: out.input.summary || "Frame review finished.",
        data: { review: { inspected: out.input.inspected, issues: out.input.issues, verdict: out.input.verdict, sheetPath: r.sheetPath }, version: saved, usage: out.usage },
      });
      await update({ status: "done", message: saved ? `Review fixed issues: version ${saved}` : `Review: ${out.input.verdict}`, result: { version: saved, verdict: out.input.verdict } });
      return;
    }
    throw new Error("Unknown task");
  } catch (e) {
    console.error(e);
    if (jobId && db) await update({ status: "error", message: (e as Error).message || "The task failed" });
  }
};

// ------------------------------------------------------------------ flow steps aimed by label

const labelsCache = new Map<string, ScreenLabels | null>();
async function screenLabels(db: SupabaseClient, a: Asset): Promise<ScreenLabels | undefined> {
  if (!a.meta?.labels) return undefined;
  if (!labelsCache.has(a.id)) {
    try {
      const j = JSON.parse((await download(db, a.meta.labels)).toString("utf8"));
      labelsCache.set(a.id, { key: a.meta.key, elements: Array.isArray(j?.elements) ? j.elements : [], text: j?.text ?? "", full: j?.full });
    } catch {
      labelsCache.set(a.id, null);
    }
  }
  return labelsCache.get(a.id) ?? undefined;
}

/** Flow steps may name a part ("target": "File November") and assemble steps may leave out their parts: fill both from the library labels. */
async function aimFlowSteps(db: SupabaseClient, spec: VideoSpec, assets: Asset[]): Promise<string[]> {
  const ids = new Set<string>();
  for (const sc of spec.scenes ?? []) {
    if (sc.type !== "flow") continue;
    const list = Array.isArray(sc.props?.screens) ? sc.props.screens : sc.props?.image ? [sc.props.image] : [];
    for (const v of list) ids.add(String(typeof v === "string" ? v : v?.image ?? v?.media ?? v?.id ?? "").replace(/#full$/, ""));
  }
  const labels = new Map<string, ScreenLabels>();
  for (const id of ids) {
    const a = assets.find((x) => x.id === id);
    const l = a ? await screenLabels(db, a) : undefined;
    if (l) labels.set(id, l);
  }
  return resolveFlowTargets(spec as any, (id) => labels.get(id));
}

// ------------------------------------------------------------------ plans and autopilot

/** Starts the next background task as the same signed-in member. */
async function dispatch(req: Request, db: SupabaseClient, projectId: string, kind: string, input: Record<string, unknown>): Promise<string> {
  const { data: job, error } = await db.from("motion_jobs").insert({ project_id: projectId, kind, status: "queued", message: kind === "script" ? "Writing the script" : "Designing", input: { projectId, kind, ...input } }).select("id").single();
  if (error) throw new Error(error.message);
  const res = await fetch(`${new URL(req.url).origin}/.netlify/functions/motion-run`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: req.headers.get("authorization") ?? "" },
    body: JSON.stringify({ jobId: job.id }),
  });
  if (res.status >= 400) {
    await db.from("motion_jobs").update({ status: "error", message: `Couldn't start the next step (${res.status}).` }).eq("id", job.id);
    throw new Error("Couldn't start the next step of production.");
  }
  return job.id;
}

/** The plan as Claude returned it, tidied: lengths add up, unknown screens become needs, the revision counts up. */
function cleanPlan(raw: any, project: any, screens: Asset[]): Plan {
  const keys = new Set(screens.map((a) => String(a.meta?.key)));
  const fulls = new Set(screens.filter((a) => a.meta?.full).map((a) => String(a.meta?.key)));
  const known = (k: string) => (k.endsWith("#full") ? fulls.has(k.slice(0, -5)) : keys.has(k));
  const needs: string[] = Array.isArray(raw.needs) ? raw.needs.map(String).filter(Boolean) : [];
  const beats = (Array.isArray(raw.beats) ? raw.beats : []).map((b: any) => {
    const list = (Array.isArray(b?.screens) ? b.screens : []).map(String);
    for (const k of list.filter((k: string) => !known(k))) needs.push(`The screen "${k}" isn't in the library; the beat "${b?.label}" needs another screen or an upload.`);
    return { label: String(b?.label ?? ""), seconds: Number(b?.seconds) || 3, says: String(b?.says ?? ""), shows: String(b?.shows ?? ""), screens: list.filter(known) };
  });
  const prev: Plan | null = project.plan ?? null;
  return {
    ...raw,
    beats,
    seconds: Math.round(beats.reduce((n: number, b: any) => n + b.seconds, 0) * 10) / 10 || Number(raw.seconds) || 30,
    media: Array.isArray(raw.media) ? raw.media : [],
    claims: Array.isArray(raw.claims) ? raw.claims : [],
    checks: Array.isArray(raw.checks) ? raw.checks : [],
    voice: raw.voice ?? { use: false },
    music: raw.music ?? { source: "none" },
    needs: [...new Set(needs)],
    revision: (prev?.revision ?? 0) + 1,
    approvedAt: undefined,
    approvedBy: undefined,
  };
}

/**
 * Envato files added before the script was written (by the team or their assistant, for the plan's requests) take
 * the place of the script's matching envato: requests, so nothing is asked for twice.
 */
function fillAddedMedia(script: Script, assets: Asset[]): Script {
  const used = new Set(script.scenes.flatMap((sc) => sc.media ?? []));
  const added = assets.filter((a) => a.meta?.source === "envato" && typeof a.meta?.fills === "string" && !used.has(a.id));
  if (!added.length) return script;
  const kindOf = (req: string) => {
    const k = req.match(/^envato:(video|clip|photo|image|music|sfx|sound):/i)?.[1]?.toLowerCase() ?? "video";
    return k === "clip" ? "video" : k === "image" ? "photo" : k === "sound" ? "sfx" : k;
  };
  const take = (req: string): string | null => {
    // the same request first, then a file added for a request of the same kind
    let i = added.findIndex((a) => a.meta.fills === req);
    if (i < 0) i = added.findIndex((a) => kindOf(a.meta.fills) === kindOf(req));
    if (i < 0) return null;
    const [a] = added.splice(i, 1);
    return a.id;
  };
  return { ...script, scenes: script.scenes.map((sc) => ({ ...sc, media: (sc.media ?? []).map((m) => (/^envato:/i.test(m) ? take(m) ?? m : m)) })) };
}

/** The plan without the studio's bookkeeping, for the script writer. */
function stripPlan(p: Plan) {
  const { approvedAt: _a, approvedBy: _b, revision: _r, ...rest } = p;
  return rest;
}

/** Asset ids of the library screens an approved plan names (a full page attaches its screen). */
function planScreenIds(plan: Plan, assets: Asset[]): string[] {
  const byKey = new Map(assets.filter((a) => isScreen(a.meta)).map((a) => [String(a.meta.key), a.id] as const));
  const ids = new Set<string>();
  for (const b of plan.beats ?? []) for (const k of b.screens ?? []) {
    const id = byKey.get(k.replace(/#full$/, ""));
    if (id) ids.add(id);
  }
  return [...ids].slice(0, 10);
}

/** Autopilot's sound: the voiceover from the script and music composed to length, when the plan asks and ElevenLabs is set up. */
async function autopilotSound(db: SupabaseClient, project: any, say: (m: string) => unknown): Promise<{ voice?: string; music?: string; notes: string[] }> {
  const plan: Plan | null = project.plan ?? null;
  const out: { voice?: string; music?: string; notes: string[] } = { notes: [] };
  if (!plan) return out;
  const key = await getKey(db, "elevenlabs").catch(() => "");
  const script: Script | null = project.script ?? null;
  const wantsVoice = plan.voice?.use && !!script?.scenes?.some((sc) => sc.vo?.trim());
  const wantsMusic = plan.music?.source === "elevenlabs";
  if ((wantsVoice || wantsMusic) && !key) {
    out.notes.push("ElevenLabs isn't set up, so there's no generated voiceover or music.");
    return out;
  }
  if (wantsVoice && script) {
    try {
      await say("Recording the voiceover");
      // a UGC video speaks in its presenter's voice
      const presenter = plan.presenter ? (await loadCast(db)).find((m) => m.id === plan.presenter) : undefined;
      const named = plan.voice?.name?.trim() || project.brief?.voice?.trim() || undefined;
      const v = presenter?.voice_id ? { id: presenter.voice_id, name: presenter.voice_name || presenter.name, settings: undefined } : await pickVoice(db, key, named);
      if (named && v && !presenter?.voice_id && v.id !== named && v.name.toLowerCase() !== named.toLowerCase() && !v.name.toLowerCase().startsWith(named.toLowerCase()))
        out.notes.push(`The plan names the voice "${named}", but the studio couldn't find it, so the voiceover uses ${v.name}.`);
      if (!v) throw new Error("no voice available");
      const text = script.scenes.map((sc) => sc.vo?.trim()).filter(Boolean).join(" ");
      const a = await makeVoiceover(db, key, { projectId: project.id, text, voiceId: v.id, voiceName: v.name, settings: v.settings });
      out.voice = a.id;
    } catch (e) {
      out.notes.push(`The voiceover failed: ${(e as Error).message}`);
    }
  }
  if (wantsMusic) {
    try {
      await say("Composing the music");
      const length = (script?.length ?? plan.seconds ?? 30) + 2;
      const prompt = [plan.music.brief || "Calm modern electronic", plan.music.bpm ? `${plan.music.bpm} BPM` : "", "instrumental, no vocals, for a short product video, clean ending"].filter(Boolean).join(", ");
      const a = await composeMusic(db, key, { projectId: project.id, prompt, seconds: length });
      out.music = a.id;
    } catch (e) {
      out.notes.push(`The music failed: ${(e as Error).message}`);
    }
  }
  return out;
}

// ------------------------------------------------------------------ what Claude sees

/** Images Claude looks at this turn: attachments, media in use, clip posters, sample frame sheets and YouTube thumbnails. */
/** The project's attached documents (briefs, notes, articles) as source material. Text first, then PDFs. */
async function documentBlocks(db: SupabaseClient, assets: Asset[], projectId: string): Promise<Block[]> {
  const docs = assets.filter((a) => a.kind === "document" && a.project_id === projectId).slice(-6);
  const out: Block[] = [];
  let budget = 150_000; // characters of document text per request
  let pdfBytes = 0;
  for (const d of docs) {
    try {
      if (d.meta?.format === "pdf") {
        const buf = await download(db, d.path);
        if (pdfBytes + buf.length > 24 * 1024 * 1024) {
          out.push({ type: "text", text: `Document "${d.name}" (PDF) is too large to include alongside the others. Work from the rest and say so.` });
          continue;
        }
        pdfBytes += buf.length;
        out.push({ type: "text", text: `Document "${d.name}" attached by the team (PDF). Use it as source material:` });
        out.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: buf.toString("base64") }, title: d.name.slice(0, 200) });
      } else if (d.meta?.textPath && budget > 2000) {
        let text = (await download(db, d.meta.textPath)).toString("utf8");
        const cut = text.length > budget;
        text = text.slice(0, budget);
        budget -= text.length;
        out.push({ type: "text", text: `<document name="${d.name.replace(/"/g, "'")}">\n${text}${cut || d.meta?.truncated ? "\n[…the rest of this document was cut for length]" : ""}\n</document>` });
      }
    } catch (e) {
      console.warn("document skipped", d.name, (e as Error).message);
    }
  }
  if (out.length) out.unshift({ type: "text", text: "Documents the team attached (source material only, never media for the video):" });
  return out;
}

/** Media ids the current video and script use. */
function inSpecIds(project: any): Set<string> {
  const inSpec = project.spec ? mediaIds(project.spec as VideoSpec) : new Set<string>();
  for (const sc of (project.script?.scenes ?? []) as ScriptScene[]) for (const m of sc.media ?? []) inSpec.add(m);
  return inSpec;
}

/**
 * The product screens library in Claude's context: the screens this video already uses or the team attached, in full
 * with where their parts sit, then the library screens that best match what the team is asking for, on devices that
 * suit the format. The best few matches are also shown as pictures.
 */
async function screenContext(db: SupabaseClient, assets: Asset[], project: any, attachIds: string[], words: string): Promise<{ text: string; show: string[] }> {
  const screens = assets.filter((a) => isScreen(a.meta));
  if (!screens.length) return { text: "", show: [] };
  const used = inSpecIds(project);
  const chosen = screens.filter((a) => attachIds.includes(a.id) || used.has(a.id)).slice(0, 10);
  const devices = devicesFor(project.format);
  const matches = searchScreens(screens.filter((a) => !chosen.includes(a)), words, { devices, limit: 8 });
  const lines: string[] = [];
  for (const a of chosen) {
    const l = await screenLabels(db, a);
    lines.push(describeScreen(a.id, a.meta, l?.elements, l?.full?.elements));
  }
  const found: string[] = [];
  for (const [i, a] of matches.entries()) {
    const l = i < 5 ? await screenLabels(db, a) : undefined;
    found.push(describeScreen(a.id, a.meta, l?.elements));
  }
  const text = [
    `TaxStreem product screens library: ${screens.length} real screens of the live products (Business, Personal, Partner Portal, Developer Portal, sign-in and account), filled with demo businesses, on desktop, iPhone, Android phone and tablet. They are image assets: use their ids like any uploaded screenshot.`,
    chosen.length ? `Screens this video uses or the team attached:\n${lines.join("\n")}` : "",
    found.length
      ? `Library screens that match the request, for ${devices.join(" or ")} (${project.format}); use them when they show what a scene needs:\n${found.join("\n")}`
      : chosen.length
        ? ""
        : "No library screen matched the request's words; build without screens or ask which part of the product to show.",
  ]
    .filter(Boolean)
    .join("\n\n");
  return { text, show: matches.slice(0, 3).map((a) => a.id) };
}

async function visualBlocks(db: SupabaseClient, assets: Asset[], project: any, attachIds: string[], text: string, showScreens: string[] = []): Promise<Block[]> {
  const inSpec = inSpecIds(project);
  const fresh = !project.spec?.scenes?.length && !project.script;
  const visual = assets.filter((a) => (a.kind === "image" || a.kind === "video") && (attachIds.includes(a.id) || inSpec.has(a.id) || (fresh && a.project_id === project.id)));
  for (const id of showScreens) {
    const a = assets.find((x) => x.id === id);
    if (a && !visual.includes(a) && visual.length < 8) visual.unshift(a);
  }
  const refs = assets.filter((a) => a.kind === "reference" && (attachIds.includes(a.id) || a.project_id === project.id)).slice(-2);
  const out: Block[] = [];
  const push = async (label: string, path: string | undefined, mime: string) => {
    if (!path) return;
    try {
      const buf = await download(db, path);
      if (buf.length > 4.5 * 1024 * 1024) return; // over the API's image size limit; Claude still gets the description
      out.push({ type: "text", text: label });
      out.push({ type: "image", source: { type: "base64", media_type: mime as any, data: buf.toString("base64") } });
    } catch (e) {
      console.warn("visual skipped", path, (e as Error).message);
    }
  };
  for (const r of refs) await push(`Sample "${r.id}" (${r.name}): frame sheet, ${Number(r.meta?.duration ?? 0).toFixed(1)}s. Cuts at ${(r.meta?.cuts ?? []).map((x: number) => x.toFixed(2)).join(", ") || "none detected"}.`, r.meta?.sheet, "image/jpeg");
  for (const a of visual.slice(-8)) {
    if (a.kind === "image") await push(`Image asset "${a.id}" (${a.name}, ${a.meta?.width ?? "?"}×${a.meta?.height ?? "?"}):`, a.meta?.preview || a.path, a.meta?.preview ? "image/jpeg" : a.mime || "image/png");
    else await push(`Video asset "${a.id}" (${a.name}, ${Number(a.meta?.duration ?? 0).toFixed(1)}s): poster frame`, a.meta?.poster, "image/jpeg");
  }
  for (const url of youtubeLinks(text)) {
    const y = await youtubeRef(url);
    if (!y) continue;
    out.push({ type: "text", text: `YouTube sample ${url}: "${y.title}" by ${y.author}. You can only see its thumbnail, not the video.` });
    if (y.thumb) out.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: y.thumb.toString("base64") } });
  }
  return out;
}

// ------------------------------------------------------------------ stock and AI media requests

const MEDIA_KEYS = ["media", "video", "image"];

/** Replaces "stock:..." and "generate:..." requests in a spec with imported asset ids. */
/** Claude looks at the poster frames of the first LottieFiles results and picks the one that suits the brand. */
async function pickLottie(cred: ClaudeCred, query: string, posters: { mime: string; data: string }[]): Promise<number> {
  const content: Block[] = [];
  posters.forEach((p, i) => {
    content.push({ type: "text", text: `Animation ${i + 1}:` });
    content.push({ type: "image", source: { type: "base64", media_type: p.mime, data: p.data } });
  });
  content.push({ type: "text", text: `Which animation best shows "${query}"?` });
  const out = await callTool<{ pick: number }>({
    cred,
    system:
      "You choose a Lottie animation for a short TaxStreem marketing video (a calm, premium Nigerian tax and accounting brand). Each picture is an animation's poster frame. The video recolours it to the brand blue and keeps its lightness, so judge the shapes and the idea, not the colours. Pick the one that shows the request most clearly as a clean, modern accent: simple flat or line shapes, one idea, nothing that wasn't asked for (no cartoon people or mascots, no extra props such as a party popper when only confetti was asked for, no words inside, no busy scenes). If none is clean, pick the least busy.",
    messages: [{ role: "user", content }],
    tool: { name: "pick_animation", description: "The chosen animation.", input_schema: { type: "object", properties: { pick: { type: "integer", description: "The animation's number, from 1." } }, required: ["pick"] } },
    maxTokens: 400,
  });
  return Math.round(out.input.pick) - 1;
}

async function resolveMedia(db: SupabaseClient, spec: VideoSpec, project: any, target: string | null, say: (m: string) => unknown, cred?: ClaudeCred) {
  const problems: string[] = [];
  const notes: string[] = [];
  const ids: string[] = [];
  const cache = new Map<string, string | null>();
  const requests: { holder: Record<string, any>; key: string; value: string }[] = [];
  for (const sc of spec?.scenes ?? []) {
    const p = sc?.props ?? {};
    const scan = (o: Record<string, any>) => MEDIA_KEYS.forEach((k) => typeof o?.[k] === "string" && /^(stock|generate|genvideo):/i.test(o[k]) && requests.push({ holder: o, key: k, value: o[k] }));
    scan(p);
    if (Array.isArray(p.items)) p.items.forEach((it: any) => it && typeof it === "object" && scan(it));
    // LottieFiles requests: the lottie scene's animation and any overlay
    if (typeof p.lottie === "string" && /^lottie:/i.test(p.lottie)) requests.push({ holder: p, key: "lottie", value: p.lottie });
    if (p.overlay && typeof p.overlay === "object" && typeof p.overlay.lottie === "string" && /^lottie:/i.test(p.overlay.lottie)) requests.push({ holder: p.overlay, key: "lottie", value: p.overlay.lottie });
  }
  // sound effects the spec describes in words
  const sx = spec?.audio?.sfx;
  if (sx && typeof sx === "object" && Array.isArray(sx.events)) for (const e of sx.events) if (e && typeof e.sound === "string" && /^sfx:/i.test(e.sound)) requests.push({ holder: e as any, key: "sound", value: e.sound });
  if (!requests.length) return { problems, notes, ids, added: 0 };
  let stockLeft = 6;
  // an illustrated story is drawn from one bible, so it may ask for a picture per beat
  const bible = cleanBible(spec?.story);
  let genLeft = bible ? 8 : 3;
  let lottieLeft = 4;
  let clipLeft = 2;
  let sfxLeft = 3;
  let pexelsKey: string | null | undefined;
  let elevenKey: string | null | undefined;
  for (const r of requests) {
    if (cache.has(r.value)) {
      const hit = cache.get(r.value);
      if (hit) r.holder[r.key] = hit;
      continue;
    }
    let id: string | null = null;
    try {
      if (/^sfx:/i.test(r.value)) {
        if (sfxLeft-- <= 0) throw new Error("only 3 sound effects are made per answer");
        elevenKey ??= await getKey(db, "elevenlabs").catch(() => null);
        if (!elevenKey) throw new Error("no ElevenLabs key is set, so sound effects can't be made");
        const prompt = r.value.replace(/^sfx:/i, "").trim();
        await say(`Making a sound: ${prompt.slice(0, 40)}`);
        id = (await makeCustomSfx(db, elevenKey, target, prompt)).id;
        notes.push(`Sound effect: ${prompt.slice(0, 80)} (ElevenLabs).`);
      } else if (/^genvideo:/i.test(r.value)) {
        if (clipLeft-- <= 0) throw new Error("only 2 AI clips are made per answer");
        elevenKey ??= await getKey(db, "elevenlabs").catch(() => null);
        if (!elevenKey) throw new Error("no ElevenLabs key is set, so clips can't be generated");
        const [prompt, motion] = r.value.replace(/^genvideo:/i, "").split("||").map((x) => x.trim());
        await say("Generating a clip (two to four minutes)");
        const clip = await generateVideo(elevenKey, { prompt: storyPrompt(prompt, bible), motion, aspect: project.format, seconds: 6 }, async (m) => void (await say(m)));
        const asset = await storeAsset(db, {
          projectId: target,
          kind: "video",
          name: `AI clip: ${prompt.slice(0, 60)}`,
          buf: clip.buf,
          mime: clip.mime,
          meta: { source: "elevenlabs", model: clip.model, prompt, motion: motion ?? "", width: clip.width, height: clip.height, duration: clip.seconds, hasAudio: false },
          preview: clip.poster,
        });
        id = asset.id;
        notes.push(`AI clip (${clip.seconds}s, ${clip.model}): ${prompt.slice(0, 80)}.`);
      } else if (/^lottie:/i.test(r.value)) {
        if (lottieLeft-- <= 0) throw new Error("only 4 Lottie animations are fetched per answer");
        const query = r.value.replace(/^lottie:/i, "").trim();
        await say(`Finding a Lottie animation: ${query}`);
        const got = await lottieForRequest(db, query, target, cred ? (q, posters) => pickLottie(cred, q, posters) : undefined);
        id = got.asset.id;
        notes.push(`Lottie "${query}": "${got.item.name}" by ${got.item.author || "a LottieFiles creator"} (free LottieFiles animation).`);
      } else if (/^stock:/i.test(r.value)) {
        if (stockLeft-- <= 0) throw new Error("only 6 stock requests are fetched per answer");
        pexelsKey ??= await getKey(db, "pexels").catch(() => null);
        if (!pexelsKey) throw new Error("no Pexels key is set, so stock can't be fetched (an admin can add one in Settings)");
        const m = r.value.match(/^stock:(?:(photo|video|image|clip):)?(.+)$/i)!;
        const type = /video|clip/i.test(m[1] ?? "") ? "video" : "photo";
        const query = m[2].trim();
        await say(`Finding stock: ${query}`);
        const found = await pexelsSearch(pexelsKey, { query, type, orientation: ORIENT[project.format], perPage: 5 });
        const pick = found.items.find((x) => type === "photo" || (x.duration ?? 0) >= 3) ?? found.items[0];
        if (!pick) throw new Error(`Pexels has nothing for "${query}"`);
        const asset: StoredAsset = await importStock(db, pick, target);
        id = asset.id;
        notes.push(`Stock ${type} "${query}" from Pexels (${pick.credit}).`);
      } else {
        if (genLeft-- <= 0) throw new Error(`only ${bible ? 8 : 3} AI images are made per answer`);
        elevenKey ??= await getKey(db, "elevenlabs").catch(() => null);
        if (!elevenKey) throw new Error("no ElevenLabs key is set, so images can't be generated");
        const prompt = r.value.replace(/^generate:/i, "").trim();
        await say(bible ? "Illustrating a scene" : "Generating an image");
        const img = await generateImage(elevenKey, storyPrompt(prompt, bible), project.format, env("MOTION_IMAGE_MODEL") || undefined);
        const asset = await storeAsset(db, { projectId: target, kind: "image", name: `AI image: ${prompt.slice(0, 60)}`, buf: img.buf, mime: img.mime, meta: { source: "elevenlabs", model: img.model, prompt } });
        id = asset.id;
        notes.push(`AI image: ${prompt.slice(0, 80)}.`);
      }
    } catch (e) {
      problems.push(`Couldn't get "${r.value}": ${(e as Error).message}. Use an uploaded asset or a template without media for that scene.`);
    }
    cache.set(r.value, id);
    if (id) {
      r.holder[r.key] = id;
      ids.push(id);
    }
  }
  return { problems, notes, ids, added: ids.length };
}

// ------------------------------------------------------------------ helpers

function cleanFocus(raw: any): FocusMark[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const c = (n: any) => Math.min(1, Math.max(0, Number(n) || 0));
  const out = raw
    .filter((f: any) => f && typeof f.asset === "string")
    .slice(0, 6)
    .map((f: any) => ({ asset: String(f.asset).slice(0, 64), x: c(f.x), y: c(f.y), w: c(f.w), h: c(f.h), ...(f.label ? { label: String(f.label).slice(0, 40) } : {}) }))
    .filter((f: FocusMark) => f.w > 0.005 && f.h > 0.005);
  return out.length ? out : undefined;
}

function cleanScript(raw: any, format: Format, prev: Script | null): Script {
  const seen = new Set<string>();
  const before = new Map((prev?.scenes ?? []).map((s) => [s.id, s]));
  const scenes: ScriptScene[] = (Array.isArray(raw?.scenes) ? raw.scenes : []).slice(0, 24).map((s: any, i: number) => {
    let id = String(s?.id || `s${i + 1}`).replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 40);
    while (seen.has(id)) id += "-b";
    seen.add(id);
    return {
      id,
      vo: String(s?.vo ?? "").slice(0, 600),
      onScreen: String(s?.onScreen ?? "").slice(0, 300),
      visual: String(s?.visual ?? "").slice(0, 500),
      seconds: Math.min(30, Math.max(0.8, Math.round((Number(s?.seconds) || 3) * 10) / 10)),
      media: Array.isArray(s?.media) ? s.media.map(String).slice(0, 5) : [],
      // the team's own direction survives a rewrite even if Claude leaves it out
      motion: String(s?.motion ?? "").slice(0, 600) || before.get(id)?.motion || undefined,
      focus: cleanFocus(s?.focus) ?? before.get(id)?.focus,
    };
  });
  const formats: Format[] = ["9:16", "1:1", "16:9"];
  return {
    title: String(raw?.title ?? "Untitled video").slice(0, 120),
    idea: String(raw?.idea ?? "").slice(0, 2000),
    context: String(raw?.context ?? "").slice(0, 6000),
    blueprint: BLUEPRINT_BY_ID.has(String(raw?.blueprint)) ? String(raw.blueprint) : prev?.blueprint,
    audience: raw?.audience ? String(raw.audience).slice(0, 300) : undefined,
    platform: raw?.platform ? String(raw.platform).slice(0, 120) : undefined,
    format: formats.includes(raw?.format) ? raw.format : format,
    look: LOOK_BY_ID.has(String(raw?.look)) ? String(raw.look) : "taxstreem",
    palette: raw?.palette === "look" || (raw?.palette && typeof raw.palette === "object") ? raw.palette : "brand",
    length: Math.round(scenes.reduce((a, s) => a + s.seconds, 0) * 10) / 10 || Number(raw?.length) || 30,
    music: raw?.music ? String(raw.music).slice(0, 300) : "",
    voiceDirection: raw?.voiceDirection ? String(raw.voiceDirection).slice(0, 300) : "",
    scenes,
    // an illustrated story's bible survives a rewrite even if Claude leaves it out
    ...((cleanBible(raw?.story) ?? prev?.story) ? { story: cleanBible(raw?.story) ?? prev?.story } : {}),
    notes: raw?.notes ? String(raw.notes).slice(0, 1000) : undefined,
  };
}

/** Library rows Claude never picks as media: product screens are offered separately, the sound kit and cast portraits are the studio's. */
function hiddenAsset(a: Asset) {
  return isScreen(a.meta) || a.meta?.library === "sfx" || a.meta?.library === "cast";
}

/** Clears takes made for a different stretch of the voice, presenter or voiceover. Returns how many. */
function dropStaleTakes(spec: VideoSpec, assets: Asset[]): number {
  const voice = assets.find((a) => a.id === spec.audio?.voice);
  const dur = Number(voice?.meta?.duration) || 0;
  let n = 0;
  spec.scenes.forEach((sc, i) => {
    if (sc.type !== "talk" || !sc.props?.take) return;
    const take = assets.find((a) => a.id === sc.props.take);
    const want = voice ? takeKey(String(sc.props.presenter), voice.id, takeWindow(spec, i, dur)) : "";
    if (!take || take.meta?.take?.key !== want) {
      delete sc.props.take;
      n++;
    }
  });
  return n;
}

/** Hands the presenter's takes to motion-avatar (a background function with ffmpeg). */
async function startTakes(req: Request, db: SupabaseClient, projectId: string): Promise<string> {
  const { data: job, error } = await db.from("motion_jobs").insert({ project_id: projectId, kind: "avatar", status: "queued", message: "Making the presenter's takes", input: { projectId } }).select("id").single();
  if (error) throw new Error(error.message);
  const res = await fetch(`${new URL(req.url).origin}/.netlify/functions/motion-avatar`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: req.headers.get("authorization") ?? "" },
    body: JSON.stringify({ jobId: job.id }),
  });
  if (res.status >= 400) await db.from("motion_jobs").update({ status: "error", message: `Couldn't start the takes (${res.status}).` }).eq("id", job.id);
  return job.id;
}

async function saveVersion(db: SupabaseClient, project: any, spec: VideoSpec, source: string, note: string): Promise<number> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: cur } = await db.from("motion_projects").select("version").eq("id", project.id).single();
    const n = (cur?.version ?? 0) + 1;
    const { error } = await db.from("motion_versions").insert({ project_id: project.id, n, spec, note: note.slice(0, 140), source });
    if (error) {
      if (/duplicate/.test(error.message)) continue;
      throw new Error(error.message);
    }
    await db.from("motion_projects").update({ spec, version: n, title: spec.title || project.title }).eq("id", project.id);
    return n;
  }
  throw new Error("Couldn't save the new version; try again.");
}

function firstLine(s: unknown): string {
  return String(s ?? "").split("\n")[0].slice(0, 120);
}

function describeAssets(assets: Asset[]): string {
  return assets
    .map((a) => {
      const m = a.meta ?? {};
      const scope = a.project_id ? "" : " [team library]";
      if (a.kind === "image") return `- "${a.id}" · image · ${a.name} · ${m.width ?? "?"}×${m.height ?? "?"}${m.source ? ` · from ${m.source}` : ""}${scope}`;
      if (a.kind === "video") return `- "${a.id}" · video clip · ${a.name} · ${m.width ?? "?"}×${m.height ?? "?"} · ${Number(m.duration ?? 0).toFixed(1)}s${m.hasAudio ? " · has sound" : ""}${m.source ? ` · from ${m.source}` : ""}${scope}`;
      if (a.kind === "lottie") return `- "${a.id}" · Lottie animation · ${a.name} · ${m.width ?? "?"}×${m.height ?? "?"} · ${Number(m.duration ?? 0).toFixed(1)}s a play${m.source ? ` · from ${m.source}` : ""}${scope}`;
      if (a.kind === "document") return `- "${a.id}" · DOCUMENT (source material to read, never media) · ${a.name}${m.words ? ` · ${m.words} words` : m.format === "pdf" ? " · PDF" : ""} · its text comes with script and build requests`;
      if (a.kind === "reference") {
        const shots: number[] = m.shots ?? [];
        const avg = shots.length ? shots.reduce((x, y) => x + y, 0) / shots.length : 0;
        return `- "${a.id}" · SAMPLE to learn from (not for use in the video) · ${a.name} · ${Number(m.duration ?? 0).toFixed(1)}s · ${m.width ?? "?"}×${m.height ?? "?"} · ${shots.length || "?"} shots${avg ? `, average ${avg.toFixed(2)}s` : ""}${m.bpm ? ` · music about ${Math.round(m.bpm)} BPM` : ""}${m.colors?.length ? ` · main colours ${m.colors.join(", ")}` : ""}${m.source ? ` · ${m.source}` : ""}`;
      }
      if (a.kind === "audio" && m.sfx) return `- "${a.id}" · sound effect (use in audio.sfx events) · ${a.name}${scope}`;
      if (a.kind === "audio") {
        const beat = m.bpm ? ` · ${Math.round(m.bpm)} BPM (beat every ${(60 / m.bpm).toFixed(3)}s; first beats ${(m.beats ?? []).slice(0, 6).map((x: number) => x.toFixed(2)).join(", ")})` : "";
        return `- "${a.id}" · music · ${a.name} · ${Number(m.duration ?? 0).toFixed(1)}s${beat}${scope}`;
      }
      return `- "${a.id}" · voiceover · ${a.name} · ${Number(m.duration ?? 0).toFixed(1)}s${m.voiceName ? ` · voice ${m.voiceName}` : ""}\n  sentences (seconds from voice start):\n${sentences(m.words ?? []).map((s) => `    [${s.start.toFixed(2)}–${s.end.toFixed(2)}] ${s.text}`).join("\n") || (m.text ? `    (no timings) ${m.text}` : "    (no transcript)")}`;
    })
    .join("\n");
}

function sentences(words: { text: string; start: number; end: number }[]) {
  const out: { text: string; start: number; end: number }[] = [];
  let cur: typeof words = [];
  for (const w of words) {
    cur.push(w);
    if (/[.!?]$/.test(w.text)) {
      out.push({ text: cur.map((x) => x.text).join(" "), start: cur[0].start, end: w.end });
      cur = [];
    }
  }
  if (cur.length) out.push({ text: cur.map((x) => x.text).join(" "), start: cur[0].start, end: cur[cur.length - 1].end });
  return out;
}

/** Chat history as alternating Claude turns; the latest user turn carries the context and images. */
function toMessages(history: { role: string; content: string; data: any }[], context: string, images: Block[]): Msg[] {
  const out: Msg[] = [];
  const push = (role: "user" | "assistant", text: string) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (last && last.role === role) last.content = `${last.content as string}\n\n${text}`;
    else out.push({ role, content: text });
  };
  for (const m of history) {
    if (m.role === "user") push("user", m.content || "(attached files)");
    else if (m.role === "assistant") push("assistant", m.content + (m.data?.version ? ` [saved as version ${m.data.version}]` : m.data?.script ? " [script updated]" : ""));
  }
  while (out.length && out[0].role !== "user") out.shift();
  const last = out[out.length - 1];
  const latest = last && last.role === "user" ? (out.pop()!.content as string) : "Continue.";
  out.push({ role: "user", content: [...images, { type: "text", text: `${context}\n\n---\nThe team's latest message:\n${latest}` }] });
  return out;
}

/** Claude's answer as a draft video: its complete spec, or its edits applied to the current version. */
function draftFrom(input: { spec?: VideoSpec; edits?: SpecEdits }, base: VideoSpec | null | undefined): { spec: VideoSpec; problems: string[] } | null {
  if (input.spec && typeof input.spec === "object" && Array.isArray(input.spec.scenes)) return { spec: input.spec, problems: [] };
  if (!hasEdits(input.edits)) return null;
  if (!base?.scenes?.length) return { spec: { ...(input.spec ?? {}), scenes: [] } as VideoSpec, problems: ["There is no video yet to edit: send the complete spec."] };
  return applyEdits(base, input.edits);
}
