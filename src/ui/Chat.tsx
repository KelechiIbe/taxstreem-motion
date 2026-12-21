import { useEffect, useRef, useState } from "react";
import type { AssetRow } from "../lib/assets";

export interface MessageRow {
  id: number;
  role: "user" | "assistant" | "system";
  content: string;
  data: any;
  created_at: string;
}

const STARTERS = [
  "Make a 25-second Reel showing how TaxStreem files VAT in three steps. Use my screenshots and end with Start now.",
  "Deadline reminder: October VAT and WHT returns are due on 21 November. Calm tone, 12 seconds.",
  "Turn this LinkedIn post into a 30-second square video: ",
  "A 6-second logo sting with the tagline Make taxes clearer for everyone.",
];

const PLAN_STARTERS = [
  "A 20-second Reel for Lagos shop owners: find where stock and cash go missing.",
  "An obituary for the paper ledger, to open the Manual Has Expired campaign.",
  "A 30-second LinkedIn walkthrough for accounting firms: take on a new client in the Partner Portal.",
];
const SCRIPT_STARTERS = [
  "Core idea: Meet Martina, TaxStreem's AI tax assistant.\nContext: business owners ask tax questions in plain English and she answers from Nigerian tax rules and their own books.\nAudience: SME owners on Instagram. Style: techy and glassy. About 25 seconds with a voiceover.",
  "Core idea: VAT is due on the 21st and TaxStreem files it for you.\nContext: \nAudience: \nPlatform and length: LinkedIn, 30 seconds. Style: corporate.",
  "Replicate the sample I've attached for the Partner Portal launch. Keep its pacing and layout, use our colours.",
  "Use this YouTube video as the reference for style and pacing: ",
];

const KIND_LABEL: Record<string, string> = { image: "Image", video: "Clip", reference: "Sample", voice: "Voiceover", audio: "Music", document: "Document" };

export function Chat(p: {
  mode: "plan" | "script" | "video";
  messages: MessageRow[];
  job: { kind: string; message: string; created_at: string } | null;
  lastError: string | null;
  assets: Map<string, AssetRow>;
  pending: string[];
  setPending: (f: (x: string[]) => string[]) => void;
  empty: boolean;
  onSend: (text: string) => void;
  onFiles: (files: File[]) => void;
  onVoice: () => void;
  onViewVersion: (n: number) => void;
  currentVersion: number;
  disabled: boolean;
}) {
  const [text, setText] = useState("");
  const [drag, setDrag] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(Date.now());
  // newer Chrome returns a promise from scrollIntoView; an effect must not return it
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [p.messages.length, p.job?.message]);
  useEffect(() => {
    if (!p.job) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [p.job]);

  const submit = () => {
    if (p.disabled || (!text.trim() && !p.pending.length)) return;
    p.onSend(text.trim());
    setText("");
  };
  const pick = () => {
    const i = document.createElement("input");
    i.type = "file";
    i.accept = "image/*,audio/*,video/*,.mov,.mp4,.webm,.m4v,.docx,.doc,.pdf,.txt,.md";
    i.multiple = true;
    i.onchange = () => p.onFiles([...(i.files ?? [])]);
    i.click();
  };

  return (
    <aside
      className={`chat ${drag ? "drag" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        p.onFiles([...e.dataTransfer.files]);
      }}
    >
      <div className="msgs">
        {p.messages.length === 0 && (
          <div className="intro">
            <h3>{p.mode === "plan" ? "What's the brief?" : p.mode === "script" ? "What's the idea?" : "What are we making?"}</h3>
            <p className="muted small">
              {p.mode === "plan"
                ? "Say what the video is for, who should watch it and where it runs. Claude writes a production plan: the story, the screens, the claims it rests on, the media, voice and music, and the checks it ran. Approve it and the studio produces the video on its own."
                : p.mode === "script"
                ? "Share the core idea and the context: what it should say, who it's for, where it'll be posted, how long and the style. Attach a Word or PDF brief, screenshots, footage, a voiceover or a sample video to replicate, or paste a YouTube link. Claude writes an editable script; approve it and the video is built from it."
                : "Describe the video: the message, who it's for, where it'll be posted and how long. Drop in product screenshots, footage, a voiceover or a track from Envato. Claude builds a first cut, checks the rendered frames, and you refine it here."}
            </p>
            <div className="stack">
              {(p.mode === "plan" ? PLAN_STARTERS : p.mode === "script" ? SCRIPT_STARTERS : STARTERS).map((s) => (
                <button key={s} className="starter" onClick={() => setText(s)}>{s}</button>
              ))}
            </div>
          </div>
        )}
        {p.messages.map((m) => (
          <Message key={m.id} m={m} assets={p.assets} onViewVersion={p.onViewVersion} current={p.currentVersion} />
        ))}
        {p.job && (
          <div className="msg assistant working">
            <span className="spinner" />
            {p.job.message || "Working"}… <span className="muted small">{Math.max(0, Math.round((now - new Date(p.job.created_at).getTime()) / 1000))}s</span>
          </div>
        )}
        {!p.job && p.lastError && <div className="msg system error">{p.lastError}</div>}
        <div ref={end} />
      </div>
      <div className="composer">
        {p.pending.length > 0 && (
          <div className="chips">
            {p.pending.map((id) => {
              const a = p.assets.get(id);
              return (
                <span key={id} className="chip">
                  {KIND_LABEL[a?.kind ?? ""] ?? "File"}: {a?.name ?? id}
                  <button onClick={() => p.setPending((x) => x.filter((y) => y !== id))} aria-label="Remove">×</button>
                </span>
              );
            })}
          </div>
        )}
        <textarea
          value={text}
          placeholder={
            p.mode === "plan"
              ? p.empty
                ? "The brief: what it's for, who it's for, where it runs…"
                : "Ask for a plan change: “make it 20 seconds”, “aim it at accountants”, “use the till screens”…"
              : p.mode === "script"
              ? p.empty
                ? "Core idea and context…"
                : "Ask for a script change: “shorter hook”, “add a scene about deadlines”, “make it punchier”…"
              : p.empty
                ? "Describe the video you want…"
                : "Ask for a change: “slow scene 3 down”, “make the hook punchier”, “try the editorial style”…"
          }
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          rows={3}
        />
        <div className="row between">
          <div className="row">
            <button className="btn ghost small" onClick={pick} title="Images, clips, samples, audio, or Word, PDF and text documents">Attach</button>
            <button className="btn ghost small" onClick={p.onVoice}>Voiceover</button>
          </div>
          <button className="btn primary small" disabled={p.disabled || (!text.trim() && !p.pending.length)} onClick={submit}>
            {p.disabled ? "Working…" : "Send"}
          </button>
        </div>
      </div>
    </aside>
  );
}

/** Scene directions carry asset ids and box coordinates for Claude; people see file names and labels instead. */
function readable(text: string, assets: Map<string, AssetRow>): string {
  const name = (id: string) => assets.get(id)?.name ?? "a picture";
  return text
    .split("\n")
    .map((line) => {
      if (line.startsWith("Camera marks")) {
        const marks = [...line.matchAll(/(\d+)\) on "([^"]+)"[^;]*?(?:label "([^"]*)")?(?:;|\.$)/g)].map((x) => `${x[1]}) ${x[3] || name(x[2])}`);
        return marks.length ? `Camera marks: ${marks.join(", ")}` : line;
      }
      return line.replace(/"([0-9a-f]{8}-[0-9a-f-]{27})" \(([^)]+)\)/g, "$2").replace(/ \(id [^)]+\)/, "");
    })
    .join("\n");
}

function Message({ m, assets, onViewVersion, current }: { m: MessageRow; assets: Map<string, AssetRow>; onViewVersion: (n: number) => void; current: number }) {
  const [open, setOpen] = useState(false);
  const review = m.data?.review;
  return (
    <div className={`msg ${m.role}`}>
      {m.role === "user" && m.data?.by && <div className="by small muted">{m.data.by}</div>}
      {m.content && <div className="txt">{m.role === "user" ? readable(m.content, assets) : m.content}</div>}
      {m.role === "user" && (m.data?.attachments ?? []).length > 0 && (
        <div className="chips">
          {(m.data.attachments as string[]).map((id) => (
            <span key={id} className="chip">{assets.get(id)?.name ?? "file"}</span>
          ))}
        </div>
      )}
      {review && (
        <div className="review">
          <button className="link small" onClick={() => setOpen((o) => !o)}>
            <span className={`tag ${review.verdict}`}>{review.verdict === "ready" ? "Frames look right" : review.verdict === "fixed" ? "Fixed after review" : "Needs a human look"}</span> {open ? "Hide" : "Show"} review ({(review.issues ?? []).length} issues, {(review.inspected ?? []).length} frames)
          </button>
          {open && (
            <div className="small">
              {(review.issues ?? []).map((i: any, k: number) => (
                <div key={k} className="issue">
                  <strong>{[i.scene, i.time].filter(Boolean).join(" · ") || "General"}</strong>: {i.problem} <span className="muted">→ {i.fix}</span>
                </div>
              ))}
              <div className="muted">Inspected: {(review.inspected ?? []).join(", ")}</div>
            </div>
          )}
        </div>
      )}
      {m.role === "assistant" && m.data?.script ? <span className="vchip static">Script updated</span> : null}
      {m.data?.version ? (
        <button className="vchip" onClick={() => onViewVersion(m.data.version)}>
          {m.data.version === current ? `Version ${m.data.version} (current)` : `View version ${m.data.version}`}
        </button>
      ) : null}
      {(m.data?.notes ?? []).length > 0 && <div className="small muted">{(m.data.notes as string[]).join(" ")}</div>}
    </div>
  );
}
