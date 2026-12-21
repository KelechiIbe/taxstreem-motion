// What Claude knows about TaxStreem beyond the code: the team's knowledge base (claims, audiences, the campaign, the
// feature inventory, the screens map). It lives in the motion_knowledge table, never in this repository, because
// much of it is internal; admins edit it in Settings. Each document says which stages read it.
import type { SupabaseClient } from "@supabase/supabase-js";

export type Stage = "plan" | "script" | "build" | "review";

export interface KnowledgeDoc {
  slug: string;
  title: string;
  body: string;
  stages: string[];
  sort: number;
  updated_at: string;
}

export async function loadKnowledge(db: SupabaseClient): Promise<KnowledgeDoc[]> {
  const { data, error } = await db.from("motion_knowledge").select("slug, title, body, stages, sort, updated_at").order("sort");
  if (error) {
    console.warn("knowledge unavailable", error.message);
    return [];
  }
  return (data ?? []) as KnowledgeDoc[];
}

/** The knowledge a stage reads, as one block for the end of the system prompt (so it is cached with it). */
export function knowledgeBlock(docs: KnowledgeDoc[], stage: Stage): string {
  const mine = docs.filter((d) => d.stages.includes(stage) && d.body.trim());
  if (!mine.length) return "";
  return [
    "# What the team has told you about TaxStreem",
    "This is the team's knowledge base, kept up to date in Settings. Where it disagrees with anything above, it wins. Every claim, line, audience and screen you use must be consistent with it.",
    ...mine.map((d) => `## ${d.title}\n${d.body.trim()}`),
  ].join("\n\n");
}

export async function knowledgeFor(db: SupabaseClient, stage: Stage): Promise<string> {
  return knowledgeBlock(await loadKnowledge(db), stage);
}

export const withKnowledge = (system: string, kb: string) => (kb ? `${system}\n\n${kb}` : system);
