import { useEffect, useState } from "react";
import { deleteProject } from "../lib/projects";
import { BLUEPRINT_BY_ID } from "../runtime/blueprints";
import { TemplateGrid, TemplatePreview } from "./Templates";
import { api, check, fileUrl, sb } from "../lib/supabase";
import { AUDIENCE_BY_ID, AUDIENCES, PLATFORMS, PRODUCTS, VIDEO_TYPE_BY_ID, VIDEO_TYPES, type Brief, type VideoTypeId } from "../runtime/videotypes";
import type { Format } from "../runtime/types";
import { go, TopBar, type Me } from "./App";
import { CastModal, loadCast, type CastRow } from "./Cast";

interface ProjectRow {
  id: string;
  title: string;
  format: Format;
  version: number;
  thumb_path: string | null;
  updated_at: string;
}

const FORMATS: { f: Format; label: string; hint: string }[] = [
  { f: "9:16", label: "Vertical 9:16", hint: "Reels, TikTok, Shorts, Status" },
  { f: "1:1", label: "Square 1:1", hint: "Feeds, LinkedIn, X" },
  { f: "16:9", label: "Landscape 16:9", hint: "YouTube, website, decks" },
];

export function Projects({ me }: { me: Me }) {
  const [rows, setRows] = useState<ProjectRow[] | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const canDelete = me.role === "admin" || me.role === "producer";

  const remove = async (p: ProjectRow) => {
    if (!confirm(`Delete "${p.title}"?\n\nThis removes the video with its script, every version, the chat, renders and uploaded files. It can't be undone.`)) return;
    setErr(null);
    setDeleting(p.id);
    try {
      await deleteProject(p.id);
      setRows((r) => (r ?? []).filter((x) => x.id !== p.id));
    } catch (e) {
      setErr((e as Error).message);
      if (/was deleted/.test((e as Error).message)) setRows((r) => (r ?? []).filter((x) => x.id !== p.id));
    }
    setDeleting(null);
  };

  useEffect(() => {
    sb.from("motion_projects")
      .select("id, title, format, version, thumb_path, updated_at")
      .eq("archived", false)
      .order("updated_at", { ascending: false })
      .then(async (r) => {
        if (r.error) return setErr(r.error.message);
        setRows(r.data as ProjectRow[]);
        const out: Record<string, string> = {};
        await Promise.all((r.data as ProjectRow[]).filter((p) => p.thumb_path).map(async (p) => (out[p.id] = await fileUrl(p.thumb_path!).catch(() => ""))));
        setThumbs(out);
      });
  }, []);

  return (
    <div className="page">
      <TopBar me={me} />
      <main className="container">
        <div className="row between" style={{ margin: "28px 0 20px" }}>
          <div>
            <h1 style={{ margin: 0 }}>Videos</h1>
            <p className="muted" style={{ margin: "4px 0 0" }}>Every video the team is working on. Open one to keep chatting with Claude.</p>
          </div>
          <button className="btn primary" onClick={() => setCreating(true)}>New video</button>
        </div>
        {err && <p className="error">{err}</p>}
        {rows === null ? (
          <p className="muted">Loading…</p>
        ) : rows.length === 0 ? (
          <div className="empty">
            <img src="/brand/icon-brand.svg" alt="" style={{ height: 40 }} />
            <h3>No videos yet</h3>
            <p className="muted">Start one, describe what it should say, and drop in screenshots, a voiceover or a track.</p>
            <button className="btn primary" onClick={() => setCreating(true)}>New video</button>
          </div>
        ) : (
          <div className="grid">
            {rows.map((p) => (
              <a key={p.id} href={`#/p/${p.id}`} className="card project">
                <div className={`thumb f${p.format.replace(":", "x")}`}>{thumbs[p.id] ? <img src={thumbs[p.id]} alt="" /> : <span className="muted small">No preview yet</span>}</div>
                <div className="pad row between top">
                  <div style={{ minWidth: 0 }}>
                    <strong>{p.title}</strong>
                    <div className="muted small">
                      {p.format} · {p.version ? `version ${p.version}` : "not started"} · {new Date(p.updated_at).toLocaleDateString()}
                    </div>
                  </div>
                  {canDelete && (
                    <button
                      className="link small danger"
                      disabled={deleting === p.id}
                      title="Delete this video"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        remove(p);
                      }}
                    >
                      {deleting === p.id ? "Deleting…" : "Delete"}
                    </button>
                  )}
                </div>
              </a>
            ))}
          </div>
        )}
      </main>
      {creating && <NewProject onClose={() => setCreating(false)} />}
    </div>
  );
}

function NewProject({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [format, setFormat] = useState<Format>("9:16");
  const [formatSet, setFormatSet] = useState(false);
  const [blueprint, setBlueprint] = useState<string | null>(null);
  const [blueprintSet, setBlueprintSet] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [type, setType] = useState<VideoTypeId | null>(null);
  const [audience, setAudience] = useState("");
  const [product, setProduct] = useState("");
  const [platform, setPlatform] = useState("");
  const [goal, setGoal] = useState("");
  const [presenter, setPresenter] = useState("");
  const [cast, setCast] = useState<CastRow[]>([]);
  const [castOpen, setCastOpen] = useState(false);
  useEffect(() => {
    if (type === "ugc" && !castOpen) loadCast().then(setCast, () => {});
  }, [type, castOpen]);
  const [autopilot, setAutopilot] = useState(true);
  const [showTemplates, setShowTemplates] = useState(false);
  const kind = type ? VIDEO_TYPE_BY_ID.get(type) : undefined;
  const pickTemplate = (id: string | null) => {
    setBlueprint(id);
    setBlueprintSet(true);
    const b = id ? BLUEPRINT_BY_ID.get(id) : null;
    if (b && !formatSet) setFormat(b.format);
  };
  const pickType = (id: VideoTypeId | null) => {
    setType(id);
    const k = id ? VIDEO_TYPE_BY_ID.get(id) : undefined;
    const f = k && !formatSet ? k.format : format;
    if (k && !formatSet) setFormat(k.format);
    if (k && !blueprintSet) setBlueprint(k.blueprint[f]);
    if (k?.campaign && !audience) {
      setAudience("everyone");
      setProduct("all");
    }
  };
  const pickFormat = (f: Format) => {
    setFormat(f);
    setFormatSet(true);
    if (kind && !blueprintSet) setBlueprint(kind.blueprint[f]);
  };
  const pickAudience = (id: string) => {
    setAudience(id);
    const a = AUDIENCE_BY_ID.get(id);
    if (a) setProduct(a.product);
  };
  const planning = autopilot || !!type;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const create = async () => {
    if (planning && !goal.trim() && !type) return setErr("Pick what you're making or write the brief.");
    setBusy(true);
    try {
      if (type === "ugc" && !presenter) throw new Error("Pick who presents (or add someone to the cast first).");
      const brief: Brief = { type: type ?? undefined, audience: audience || undefined, product: product || undefined, platform: platform || undefined, goal: goal.trim() || undefined, autopilot, ...(type === "ugc" && presenter ? { presenter } : {}) };
      const row = check(
        await sb
          .from("motion_projects")
          .insert({ title: title.trim() || (kind ? kind.label : "Untitled video"), format, stage: planning ? "plan" : "script", blueprint, brief: planning ? brief : null })
          .select("id")
          .single(),
      ) as { id: string };
      if (planning) await api("motion-start", { projectId: row.id, kind: "plan", text: goal.trim() || `Plan a ${kind?.label.toLowerCase() ?? "video"}.` });
      go(`p/${row.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal wide stack" onClick={(e) => e.stopPropagation()}>
        <h2 style={{ margin: 0 }}>New video</h2>
        <div className="field">
          <span>What are you making?</span>
          <div className="type-grid">
            {VIDEO_TYPES.map((t) => (
              <button key={t.id} type="button" className={`type-card ${type === t.id ? "on" : ""} ${t.campaign ? "campaign" : ""}`} onClick={() => pickType(type === t.id ? null : t.id)}>
                <strong>{t.label}</strong>
                <span className="muted small">{t.blurb}</span>
                <span className="small type-meta">{t.seconds[0]}-{t.seconds[1]}s · {t.format}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="row wrap gap">
          <label className="field grow">
            <span>For</span>
            <select value={audience} onChange={(e) => pickAudience(e.target.value)}>
              <option value="">Let Claude choose</option>
              {AUDIENCES.map((a) => (
                <option key={a.id} value={a.id}>{a.label}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Product</span>
            <select value={product} onChange={(e) => setProduct(e.target.value)}>
              <option value="">Let Claude choose</option>
              {PRODUCTS.map((x) => (
                <option key={x.id} value={x.id}>{x.label}{x.screens ? "" : " (no screens yet)"}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Where it runs</span>
            <select value={platform} onChange={(e) => setPlatform(e.target.value)}>
              <option value="">Not sure yet</option>
              {PLATFORMS.map((x) => (
                <option key={x} value={x}>{x}</option>
              ))}
            </select>
          </label>
        </div>
        {type === "ugc" && (
          <div className="row gap wrap" style={{ alignItems: "flex-end" }}>
            <label className="field grow">
              <span>Who presents</span>
              <select value={presenter} onChange={(e) => setPresenter(e.target.value)}>
                <option value="">Pick a presenter</option>
                {cast.map((m) => (
                  <option key={m.id} value={m.id} disabled={!m.portrait || !m.voice_id}>
                    {m.name} · {m.kind === "ai" ? "AI-made" : "real person"}
                    {!m.portrait ? " (needs a photo)" : !m.voice_id ? " (needs a voice)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="btn small" onClick={() => setCastOpen(true)}>Cast</button>
          </div>
        )}
        {castOpen && <CastModal onClose={() => setCastOpen(false)} />}
        <label className="field">
          <span>The brief</span>
          <textarea rows={3} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="What it should say or show, anything it must include or avoid. A line is enough; Claude fills in the rest from what it knows about TaxStreem." />
        </label>
        <div className="field">
          <span>Main format</span>
          <div className="formats">
            {FORMATS.map((x) => (
              <button key={x.f} type="button" className={`format ${format === x.f ? "on" : ""}`} onClick={() => pickFormat(x.f)}>
                <span className={`shape f${x.f.replace(":", "x")}`} />
                <strong>{x.label}</strong>
                <span className="muted small">{x.hint}</span>
              </button>
            ))}
          </div>
          <span className="muted small">You can export the same video in all three formats later.</span>
        </div>
        <div className="field">
          <span>
            Template: {blueprint ? BLUEPRINT_BY_ID.get(blueprint)?.name ?? blueprint : "Claude picks"}{" "}
            <button type="button" className="btn ghost small" onClick={() => setShowTemplates((x) => !x)}>{showTemplates ? "Hide templates" : "Choose or preview"}</button>
          </span>
          {showTemplates && (
            <>
              <TemplateGrid value={blueprint} onPick={pickTemplate} onPreview={setPreview} compact />
              <span className="muted small">A template sets the structure, pacing, moves and style. Press Preview to watch a sample on real screens.</span>
            </>
          )}
        </div>
        <label className="check">
          <input type="checkbox" checked={autopilot} onChange={(e) => setAutopilot(e.target.checked)} />
          <span>
            <strong>Plan first, then produce on its own.</strong> <span className="muted small">Claude writes a production plan for you to approve. After that it writes the script, makes the voiceover and music, fetches stock and builds the video. Untick to start from a script instead.</span>
          </span>
        </label>
        {err && <p className="error">{err}</p>}
        <div className="row end">
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy} onClick={create}>{busy ? "Creating…" : planning ? "Create and plan" : "Create"}</button>
        </div>
      </div>
      {preview && (
        <div onClick={(e) => e.stopPropagation()}>
          <TemplatePreview
            id={preview}
            onClose={() => setPreview(null)}
            onUse={(id) => {
              pickTemplate(id);
              setPreview(null);
            }}
          />
        </div>
      )}
    </div>
  );
}
