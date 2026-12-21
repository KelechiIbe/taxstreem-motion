// How the voices say TaxStreem's terms. The team keeps the rules in motion_lexicon; this turns them into an
// ElevenLabs pronunciation dictionary (made again only when the rules change) that every voiceover passes along.
// The captions keep the words as written: ElevenLabs times the original text.
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface LexRule {
  term: string;
  say: string;
  ipa: string | null;
  case_sensitive: boolean;
}

export interface Locator {
  pronunciation_dictionary_id: string;
  version_id: string;
}

const SETTING = "pronunciation_dictionary";

export async function loadRules(db: SupabaseClient): Promise<LexRule[]> {
  const { data } = await db.from("motion_lexicon").select("term, say, ipa, case_sensitive").eq("active", true).order("term");
  return ((data ?? []) as LexRule[]).filter((r) => r.term.trim() && (r.say.trim() || r.ipa?.trim()));
}

/** ElevenLabs' rule shapes: a phoneme rule when there's IPA (Eleven v3 and v4 honour it), else an alias. */
function toRules(rules: LexRule[]) {
  return rules.map((r) =>
    r.ipa?.trim()
      ? { type: "phoneme", string_to_replace: r.term.trim(), phoneme: r.ipa.trim().replace(/^\/|\/$/g, ""), alphabet: "ipa", case_sensitive: r.case_sensitive, word_boundaries: true }
      : { type: "alias", string_to_replace: r.term.trim(), alias: r.say.trim(), case_sensitive: r.case_sensitive, word_boundaries: true },
  );
}

/**
 * The dictionary for the current rules, made on ElevenLabs if the rules changed since the last one. Never throws:
 * a voiceover without the dictionary is better than no voiceover (the reason comes back for the notes).
 */
export async function dictionaryFor(db: SupabaseClient, key: string): Promise<{ locator: Locator | null; error?: string; rules: number }> {
  try {
    const rules = await loadRules(db);
    if (!rules.length) return { locator: null, rules: 0 };
    const body = toRules(rules);
    const hash = createHash("sha256").update(JSON.stringify(body)).digest("hex").slice(0, 16);
    const { data: cur } = await db.from("motion_settings").select("value").eq("key", SETTING).maybeSingle();
    if (cur?.value?.hash === hash && cur.value.id && cur.value.version_id) return { locator: { pronunciation_dictionary_id: cur.value.id, version_id: cur.value.version_id }, rules: rules.length };
    const res = await fetch("https://api.elevenlabs.io/v1/pronunciation-dictionaries/add-from-rules", {
      method: "POST",
      headers: { "content-type": "application/json", "xi-api-key": key },
      body: JSON.stringify({ name: `TaxStreem Motion ${new Date().toISOString().slice(0, 10)} ${hash.slice(0, 6)}`, description: "How TaxStreem's voices say its terms (kept by TaxStreem Motion).", rules: body }),
    });
    const out: any = await res.json().catch(() => ({}));
    if (!res.ok || !out.id) {
      const msg = typeof out?.detail === "string" ? out.detail : out?.detail?.message ?? res.statusText;
      return { locator: null, error: `the pronunciation list couldn't be sent to ElevenLabs (${res.status}: ${msg})`, rules: rules.length };
    }
    const value = { id: out.id, version_id: out.version_id, hash, rules: rules.length, previous: cur?.value?.id ?? null };
    await db.from("motion_settings").upsert({ key: SETTING, value, updated_at: new Date().toISOString() });
    return { locator: { pronunciation_dictionary_id: out.id, version_id: out.version_id }, rules: rules.length };
  } catch (e) {
    return { locator: null, error: (e as Error).message, rules: 0 };
  }
}
