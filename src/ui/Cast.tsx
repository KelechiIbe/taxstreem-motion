// The cast of presenters for UGC videos: AI-made faces generated with ElevenLabs, and real people (the founder, a
// team member) from their own photo with their consent recorded. Each speaks in one ElevenLabs voice.
import { useEffect, useState } from "react";
import { api, check, fileUrl, sb, upload } from "../lib/supabase";
import { Modal } from "./MediaModals";

export interface CastRow {
  id: string;
  name: string;
  kind: "ai" | "person";
  role: string;
  portrait: string | null;
  prompt: string | null;
  voice_id: string | null;
  voice_name: string | null;
  style: string;
  consent: { by?: string; statement?: string; at?: string } | null;
  active: boolean;
}

interface Voice {
  id: string;
  name: string;
  label: string;
  role: string;
  source: string;
}

export async function loadCast(): Promise<CastRow[]> {
  return check(await sb.from("motion_cast").select("*").eq("active", true).order("created_at")) as CastRow[];
}

/** Signed URLs for cast portraits (team-library images). */
export async function portraitUrls(rows: CastRow[]): Promise<Record<string, string>> {
  const ids = rows.map((r) => r.portrait).filter(Boolean) as string[];
  if (!ids.length) return {};
  const assets = check(await sb.from("motion_assets").select("id, path").in("id", ids)) as { id: string; path: string }[];
  const out: Record<string, string> = {};
  await Promise.all(assets.map(async (a) => (out[a.id] = await fileUrl(a.path))));
  return out;
}

/** Signed URLs for the character sheets kept with presenters (front, side and back views), by presenter id; the newest wins. */
export async function sheetUrls(rows: CastRow[]): Promise<Record<string, string>> {
  if (!rows.length) return {};
  const sheets = check(
    await sb.from("motion_assets").select("path, meta, created_at").eq("meta->>library", "cast").eq("meta->>view", "sheet").in("meta->>cast", rows.map((r) => r.id)).order("created_at"),
  ) as { path: string; meta: { cast: string } }[];
  const newest = new Map(sheets.map((a) => [a.meta.cast, a.path] as const));
  const out: Record<string, string> = {};
  await Promise.all([...newest].map(async ([id, path]) => (out[id] = await fileUrl(path))));
  return out;
}

function VoicePick({ voices, value, onChange }: { voices: Voice[]; value: string; onChange: (v: Voice | null) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(voices.find((v) => v.id === e.target.value) ?? null)}>
      <option value="">Pick a voice</option>
      {voices.map((v) => (
        <option key={`${v.source}-${v.id}`} value={v.id}>
          {v.label}
          {v.role ? ` · ${v.role}` : ""}
        </option>
      ))}
    </select>
  );
}

export function CastModal({ onClose }: { onClose: () => void }) {
  const [rows, setRows] = useState<CastRow[] | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [sheets, setSheets] = useState<Record<string, string>>({});
  const [voices, setVoices] = useState<Voice[]>([]);
  const [mode, setMode] = useState<null | "ai" | "person">(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const reload = async () => {
    const r = await loadCast();
    setRows(r);
    setUrls(await portraitUrls(r));
    setSheets(await sheetUrls(r).catch(() => ({})));
  };
  useEffect(() => {
    reload().catch((e) => setErr(e.message));
    api<{ cast: Voice[]; library: Voice[] }>("motion-voices")
      .then((v) => setVoices([...(v.library ?? []), ...(v.cast ?? [])]))
      .catch(() => {});
  }, []);

  const setVoice = async (r: CastRow, v: Voice | null) => {
    await sb.from("motion_cast").update({ voice_id: v?.id ?? null, voice_name: v?.name ?? null, updated_at: new Date().toISOString() }).eq("id", r.id);
    await reload();
  };
  const addPhoto = async (r: CastRow, f: File) => {
    setBusy(r.id);
    setErr(null);
    try {
      const path = `motion/library/cast/uploads/${crypto.randomUUID().slice(0, 8)}.${f.type.includes("png") ? "png" : "jpg"}`;
      await upload(path, f, f.type || "image/jpeg");
      await api("motion-cast", { action: "portrait", id: r.id, path });
      await reload();
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(null);
  };
  const retire = async (r: CastRow) => {
    if (!confirm(`Take ${r.name} out of the cast? Videos already made keep their takes.`)) return;
    await sb.from("motion_cast").update({ active: false }).eq("id", r.id);
    await reload();
  };

  return (
    <Modal title="Cast" onClose={onClose} wide>
      <p className="muted small" style={{ margin: 0 }}>
        Presenters for UGC videos. Each one talks in their own voice; the studio lip-syncs a take for every talk scene from the video's voiceover, and every take carries an AI-generated tag. AI-made presenters speak for TaxStreem or play obvious skits, never as customers. Real people appear only with their consent.
      </p>
      {err && <p className="error small" style={{ margin: 0 }}>{err}</p>}
      {!mode && (
        <>
          <div className="cast-grid">
            {(rows ?? []).map((r) => (
              <div key={r.id} className="cast-card">
                {r.portrait && urls[r.portrait] ? (
                  <img src={urls[r.portrait]} alt={r.name} />
                ) : (
                  <label className="cast-photo-empty">
                    <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => e.target.files?.[0] && addPhoto(r, e.target.files[0])} />
                    {busy === r.id ? "Adding…" : "Add a photo"}
                    <span className="small muted">Front-facing, well lit, head and shoulders</span>
                  </label>
                )}
                <div className="cast-meta">
                  <strong>{r.name}</strong>
                  <span className={`badge ${r.kind}`}>{r.kind === "ai" ? "AI-made presenter" : "Real person"}</span>
                  {r.role && <span className="small muted">{r.role}</span>}
                  <VoicePick voices={voices.some((v) => v.id === r.voice_id) || !r.voice_id ? voices : [{ id: r.voice_id, name: r.voice_name ?? r.voice_id, label: r.voice_name ?? r.voice_id, role: "", source: "cast" }, ...voices]} value={r.voice_id ?? ""} onChange={(v) => setVoice(r, v)} />
                  {r.kind === "person" && r.consent?.statement && <span className="small muted" title={`Recorded by ${r.consent.by ?? "?"} on ${r.consent.at?.slice(0, 10) ?? "?"}`}>Consent: {r.consent.statement}</span>}
                  <span className="row gap">
                    {r.portrait && (
                      <label className="btn small">
                        <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => e.target.files?.[0] && addPhoto(r, e.target.files[0])} />
                        {busy === r.id ? "Adding…" : "New photo"}
                      </label>
                    )}
                    {sheets[r.id] && (
                      <a className="btn small ghost" href={sheets[r.id]} target="_blank" rel="noreferrer" title="Front, side and back views">
                        Character sheet
                      </a>
                    )}
                    <button className="btn small ghost" onClick={() => retire(r)}>Remove</button>
                  </span>
                </div>
              </div>
            ))}
            {rows && !rows.length && <p className="muted small">No presenters yet.</p>}
          </div>
          <div className="row gap">
            <button className="btn primary small" onClick={() => setMode("ai")}>New AI presenter</button>
            <button className="btn small" onClick={() => setMode("person")}>Add a real person</button>
          </div>
        </>
      )}
      {mode === "ai" && <NewAi voices={voices} onDone={async () => (setMode(null), await reload())} onCancel={() => setMode(null)} />}
      {mode === "person" && <NewPerson voices={voices} onDone={async () => (setMode(null), await reload())} onCancel={() => setMode(null)} />}
    </Modal>
  );
}

function NewAi({ voices, onDone, onCancel }: { voices: Voice[]; onDone: () => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [prompt, setPrompt] = useState("");
  const [options, setOptions] = useState<{ path: string; url: string }[]>([]);
  const [pick, setPick] = useState<string | null>(null);
  const [voice, setVoice] = useState<Voice | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const generate = async () => {
    setBusy("Making portraits");
    setErr(null);
    try {
      const r = await api<{ options: { path: string }[] }>("motion-cast", { action: "portraits", prompt, count: 3 });
      setOptions(await Promise.all(r.options.map(async (o) => ({ path: o.path, url: await fileUrl(o.path) }))));
      setPick(null);
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(null);
  };
  const save = async () => {
    setBusy("Saving");
    setErr(null);
    try {
      await api("motion-cast", { action: "save", kind: "ai", name, role, prompt, path: pick, voiceId: voice?.id, voiceName: voice?.name });
      onDone();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(null);
    }
  };
  return (
    <div className="stack">
      <div className="row gap wrap">
        <label className="field grow">
          <span>Name on the cast list</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ada" />
        </label>
        <label className="field grow">
          <span>Who they are on camera</span>
          <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Friendly host, plain-spoken, early thirties" />
        </label>
      </div>
      <label className="field">
        <span>What they look like</span>
        <textarea rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="e.g. a Nigerian woman in her early thirties with short natural hair, a mustard ankara blouse, in a bright Lagos office with plants behind her" />
      </label>
      <div className="row gap">
        <button className="btn small primary" disabled={!!busy || prompt.trim().length < 8} onClick={generate}>{busy === "Making portraits" ? "Making portraits (about 20s)…" : options.length ? "Make three more" : "Make three portraits"}</button>
        <span className="small muted">Pick the one that looks straight at the camera with a clear face.</span>
      </div>
      {options.length > 0 && (
        <div className="cast-options">
          {options.map((o) => (
            <button key={o.path} type="button" className={`cast-option ${pick === o.path ? "on" : ""}`} onClick={() => setPick(o.path)}>
              <img src={o.url} alt="" />
            </button>
          ))}
        </div>
      )}
      <label className="field">
        <span>Voice</span>
        <VoicePick voices={voices} value={voice?.id ?? ""} onChange={setVoice} />
      </label>
      {err && <p className="error small" style={{ margin: 0 }}>{err}</p>}
      <div className="row gap">
        <button className="btn primary small" disabled={!!busy || !name.trim() || !pick || !voice} onClick={save}>{busy === "Saving" ? "Saving…" : "Add to the cast"}</button>
        <button className="btn small ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

function NewPerson({ voices, onDone, onCancel }: { voices: Voice[]; onDone: () => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [voice, setVoice] = useState<Voice | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [who, setWho] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      let path: string | undefined;
      if (file) {
        path = `motion/library/cast/uploads/${crypto.randomUUID().slice(0, 8)}.${file.type.includes("png") ? "png" : "jpg"}`;
        await upload(path, file, file.type || "image/jpeg");
      }
      const statement = `${who.trim() || name.trim()} agreed to appear, face and voice, in TaxStreem videos made with AI`;
      await api("motion-cast", { action: "save", kind: "person", name, role, path, voiceId: voice?.id, voiceName: voice?.name, consent: { statement } });
      onDone();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <div className="stack">
      <div className="row gap wrap">
        <label className="field grow">
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Kelechi Ibe" />
        </label>
        <label className="field grow">
          <span>Who they are on camera</span>
          <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Co-founder and CEO of TaxStreem" />
        </label>
      </div>
      <label className="field">
        <span>Photo</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            setFile(f);
            setPreview(f ? URL.createObjectURL(f) : null);
          }}
        />
        <span className="small muted">Facing the camera, face well lit, head and shoulders, nothing in front of the mouth. Vertical works best. You can add it later.</span>
      </label>
      {preview && <img src={preview} alt="" className="cast-preview" />}
      <label className="field">
        <span>Voice (their cloned voice from ElevenLabs)</span>
        <VoicePick voices={voices} value={voice?.id ?? ""} onChange={setVoice} />
      </label>
      <label className="row gap small">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span>This is me, or this person has agreed in writing to appear, face and voice, in TaxStreem videos made with AI.</span>
      </label>
      {agreed && <input value={who} onChange={(e) => setWho(e.target.value)} placeholder="Who agreed (name), if it isn't the person above" />}
      {err && <p className="error small" style={{ margin: 0 }}>{err}</p>}
      <div className="row gap">
        <button className="btn primary small" disabled={busy || !name.trim() || !agreed || !voice} onClick={save}>{busy ? "Saving…" : "Add to the cast"}</button>
        <button className="btn small ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
