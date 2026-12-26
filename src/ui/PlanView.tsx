// The production plan: what Claude intends to make, for whom, with which screens, media, voice and music, and the
// checks it ran. One click approves it; autopilot then writes the script, makes the sound and builds the video.
import { useMemo } from "react";
import type { AssetRow } from "../lib/assets";
import { AUDIENCE_BY_ID, PRODUCTS, VIDEO_TYPE_BY_ID, type Plan, type PlanMedia } from "../runtime/videotypes";
import { BLUEPRINT_BY_ID } from "../runtime/blueprints";
import { getLook } from "../runtime/looks";

const SOURCE: Record<PlanMedia["source"], string> = {
  pexels: "Pexels: the studio fetches it",
  envato: "Envato: picked and licensed by your assistant, or by you",
  elevenlabs: "ElevenLabs: made to length",
  library: "The screens library",
  team: "The team supplies it",
};

export function PlanView(p: {
  plan: Plan | null;
  busy: boolean;
  screens: AssetRow[];
  hasScript: boolean;
  onApprove: (then: "produce" | "script") => void;
  onFindEnvato: (m: PlanMedia) => void;
  onOpenScript: () => void;
}) {
  const plan = p.plan;
  const byKey = useMemo(() => new Map(p.screens.map((a) => [String(a.meta?.key), a] as const)), [p.screens]);
  if (!plan)
    return (
      <div className="plan empty-plan">
        <h2>Planning</h2>
        <p className="muted">{p.busy ? "Claude is writing the production plan from your brief." : "Describe the video in the chat and Claude writes the production plan here."}</p>
      </div>
    );
  const kind = VIDEO_TYPE_BY_ID.get(plan.type);
  const aud = AUDIENCE_BY_ID.get(plan.audience);
  const product = PRODUCTS.find((x) => x.id === plan.product);
  const bp = BLUEPRINT_BY_ID.get(plan.blueprint);
  const failed = (plan.checks ?? []).filter((c) => !c.ok);
  const envato = (plan.media ?? []).filter((m) => m.source === "envato");
  return (
    <div className="plan">
      <div className="plan-head">
        <div>
          <div className="kicker-line">{kind?.label ?? plan.type} · revision {plan.revision ?? 1}</div>
          <h2>{plan.title}</h2>
          <p className="plan-message">{plan.message}</p>
        </div>
        <div className="plan-actions">
          {plan.approvedAt ? (
            <>
              <span className="ok small">Approved {plan.approvedBy ? `by ${plan.approvedBy} ` : ""}{new Date(plan.approvedAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
              {p.hasScript && <button className="btn small" onClick={p.onOpenScript}>Open the script</button>}
            </>
          ) : (
            <>
              <button className="btn primary" disabled={p.busy} onClick={() => p.onApprove("produce")} title="Claude writes the script, makes the voiceover and music, fetches stock and builds the video">
                Approve and produce
              </button>
              <button className="btn small" disabled={p.busy} onClick={() => p.onApprove("script")} title="Claude writes the script and waits for you to approve it">
                Approve, I'll check the script
              </button>
            </>
          )}
        </div>
      </div>

      <dl className="plan-facts">
        <div><dt>For</dt><dd>{aud?.label ?? plan.audience}</dd></div>
        <div><dt>Product</dt><dd>{product?.label ?? plan.product}</dd></div>
        <div><dt>Where</dt><dd>{plan.platform || "Not set"}</dd></div>
        <div><dt>Format</dt><dd>{plan.format}{plan.alsoFormats?.length ? `, also ${plan.alsoFormats.join(", ")}` : ""} · {Math.round(plan.seconds)}s</dd></div>
        <div><dt>Template</dt><dd>{bp?.name ?? plan.blueprint} · {getLook(plan.look).name}</dd></div>
        <div><dt>Voice</dt><dd>{plan.voice?.use ? plan.voice.direction || "Yes" : "No voiceover"}</dd></div>
        {plan.story?.style && <div><dt>Illustration</dt><dd>{plan.story.style}{plan.story.characters?.length ? ` · ${plan.story.characters.map((c) => c.name).join(", ")}` : ""}</dd></div>}
        <div><dt>Music</dt><dd>{plan.music?.source === "none" ? "No music" : `${plan.music?.brief ?? ""}${plan.music?.bpm ? ` · ${plan.music.bpm} BPM` : ""} · ${plan.music?.source}`}</dd></div>
      </dl>
      {plan.why && <p className="muted small">{plan.why}</p>}

      <section>
        <h3>Story</h3>
        <div className="plan-line"><strong>Hook</strong> {plan.hook}</div>
        {plan.goal && <div className="plan-line"><strong>Goal</strong> {plan.goal}</div>}
        {plan.objection && <div className="plan-line"><strong>Answers</strong> {plan.objection}</div>}
        <div className="plan-line"><strong>Call to action</strong> {plan.cta}</div>
        <ol className="plan-beats">
          {plan.beats.map((b, i) => (
            <li key={i}>
              <div className="beat-head"><strong>{b.label}</strong><span className="muted small">{b.seconds}s</span></div>
              <div className="beat-says">{b.says}</div>
              <div className="muted small">{b.shows}</div>
              {!!b.screens?.length && (
                <div className="beat-screens">
                  {b.screens.map((k) => {
                    const a = byKey.get(k.replace(/#full$/, ""));
                    return <span key={k} className="chip small" title={k}>{a ? `${a.meta?.screen}${a.meta?.state ? ` · ${a.meta.state}` : ""}${k.endsWith("#full") ? " · full page" : ""} · ${a.meta?.device}` : k}</span>;
                  })}
                </div>
              )}
            </li>
          ))}
        </ol>
      </section>

      <section>
        <h3>Claims</h3>
        <ul className="plan-list">
          {plan.claims.map((c, i) => (
            <li key={i}><span className={c.status === "live" ? "ok" : "warn"}>{c.status === "live" ? "Live" : "Coming"}</span> {c.claim}</li>
          ))}
        </ul>
      </section>

      {!!plan.media?.length && (
        <section>
          <h3>Media</h3>
          <ul className="plan-list">
            {plan.media.map((m, i) => (
              <li key={i}>
                <strong>{m.kind}</strong>{m.for ? ` · ${m.for}` : ""}: {m.brief}
                {m.query ? <span className="muted small"> · “{m.query}”</span> : null}
                <div className="muted small">{SOURCE[m.source] ?? m.source}</div>
                {m.source === "envato" && <button className="btn ghost small" onClick={() => p.onFindEnvato(m)}>Find on Envato</button>}
              </li>
            ))}
          </ul>
          {envato.length > 0 && <p className="muted small">The video builds without the Envato items and they drop in when added. Your assistant can pick, license and add them through the Envato and TaxStreem Motion connectors.</p>}
        </section>
      )}

      <section>
        <h3>Checks</h3>
        <ul className="plan-list">
          {(plan.checks ?? []).map((c, i) => (
            <li key={i}><span className={c.ok ? "ok" : "error"}>{c.ok ? "OK" : "Check"}</span> {c.check}{c.note ? <span className="muted small"> · {c.note}</span> : null}</li>
          ))}
        </ul>
        {failed.length > 0 && <p className="warn small">Claude flagged {failed.length} {failed.length === 1 ? "check" : "checks"}. Ask for a fix in the chat before you approve.</p>}
      </section>

      {!!plan.needs?.length && (
        <section>
          <h3>Before it goes out</h3>
          <ul className="plan-list">
            {plan.needs.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
