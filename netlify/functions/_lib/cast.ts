// The cast of presenters for UGC videos, what Claude is told about them, and the timing of each talking take.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { VideoSpec } from "../../../src/runtime/types";

export interface CastMember {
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

export async function loadCast(db: SupabaseClient): Promise<CastMember[]> {
  const { data } = await db.from("motion_cast").select("*").eq("active", true).order("created_at");
  return (data ?? []) as CastMember[];
}

/** Who can present, for the plan, script and build prompts. */
export function castBlock(cast: CastMember[]): string {
  if (!cast.length) return "";
  const lines = cast.map((m) => {
    const who = m.kind === "ai" ? "AI-made presenter (an invented person)" : `real person who agreed to appear${m.consent?.statement ? ` (${m.consent.statement})` : ""}`;
    const ready = m.portrait ? "" : " · NO PORTRAIT YET (can't appear until the team adds a photo)";
    const voice = m.voice_id ? ` · voice ${m.voice_name || m.voice_id}` : " · NO VOICE YET";
    return `- "${m.id}" · ${m.name} · ${who} · ${m.role || "presenter"}${voice}${ready}`;
  });
  return `# The cast (presenters for talk scenes)
${lines.join("\n")}

Rules for presenters:
- An AI-made presenter speaks for TaxStreem as a host ("Here's how TaxStreem sets your VAT aside") or acts out an obviously staged scene (a POV skit, a shop owner's evening acted out). Never as a customer: no first-person stories of using TaxStreem, no results, savings, praise or recommendations in a customer's voice, no names or businesses that sound real. That would be a made-up testimonial.
- A real person speaks only as who they are, saying what's true and Live in the claims list.
- One presenter per video, and the voiceover is recorded in that presenter's voice.
- Every talk scene carries a small "AI-generated" tag (platforms require it for realistic AI people); never turn it off unless the team asks.`;
}

/** Fills in each talk scene's portrait and checks its presenter. Returns problems Claude must fix. */
export function prepareTalkScenes(spec: VideoSpec, cast: CastMember[]): { problems: string[]; presenters: Set<string> } {
  const byId = new Map(cast.map((m) => [m.id, m] as const));
  const problems: string[] = [];
  const presenters = new Set<string>();
  for (const sc of spec?.scenes ?? []) {
    if (sc?.type !== "talk") continue;
    const p: Record<string, any> = (sc.props ??= {});
    const m = byId.get(String(p.presenter ?? ""));
    if (!m) {
      problems.push(`Scene "${sc.id}" (talk) names presenter "${p.presenter ?? ""}", who isn't in the cast. Use a cast id.`);
      continue;
    }
    if (!m.portrait) {
      problems.push(`Scene "${sc.id}": ${m.name} has no portrait yet, so can't appear. Pick another presenter or build the scene without one.`);
      continue;
    }
    presenters.add(m.id);
    p.still = m.portrait;
  }
  if (presenters.size > 1) problems.push(`The talk scenes use ${presenters.size} presenters; use one per video (the voiceover is one voice).`);
  return { problems, presenters };
}

/** Where each scene sits in the video (the renderer's timing without beat snapping, which talk videos never use). */
export function sceneStarts(spec: VideoSpec): { start: number; duration: number }[] {
  let at = 0;
  return (spec.scenes ?? []).map((sc) => {
    const d = Math.max(0.4, Number(sc.duration) || 3);
    const out = { start: at, duration: d };
    at += d;
    return out;
  });
}

/** The stretch of the voiceover a talk scene's take is lip-synced to: seconds into the voice file, plus silence before it. */
export function takeWindow(spec: VideoSpec, i: number, voiceDuration: number) {
  const tm = sceneStarts(spec)[i];
  const delay = Number(spec.audio?.voiceDelay) || 0;
  const from = tm.start - delay;
  const to = from + tm.duration;
  return { from: Math.max(0, from), to: Math.min(voiceDuration, to), lead: Math.max(0, -from), length: tm.duration };
}

/** A take is current when it was made for this presenter, voice and window. */
export function takeKey(presenter: string, voice: string, w: { from: number; to: number; lead: number; length: number }) {
  return `${presenter}|${voice}|${w.from.toFixed(2)}|${w.to.toFixed(2)}|${w.lead.toFixed(2)}|${w.length.toFixed(2)}`;
}
