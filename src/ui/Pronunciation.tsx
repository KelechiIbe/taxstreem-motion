// How the voices say TaxStreem's terms (NRS, LIRS, Rev360, CIT...). Every voiceover uses this list; the captions
// keep the words as written. "Say it as" is spelled the way it should sound; IPA is for the rare word that needs it.
import { useEffect, useRef, useState } from "react";
import { api, check, sb } from "../lib/supabase";

interface Rule {
  id: string;
  term: string;
  say: string;
  ipa: string | null;
  note: string;
  case_sensitive: boolean;
}

interface Voice {
  id: string;
  label: string;
}

export function Pronunciation({ canEdit }: { canEdit: boolean }) {
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [voices, setVoices] = useState<Voice[]>([]);
  const [voice, setVoice] = useState("");
  const [line, setLine] = useState("File your VAT and WHT with the NRS on Rev360, and your PIT with LIRS.");
  const [adding, setAdding] = useState({ term: "", say: "", note: "" });
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const load = async () => setRules(check(await sb.from("motion_lexicon").select("*").eq("active", true).order("term")) as Rule[]);
  useEffect(() => {
    load().catch((e) => setMsg(e.message));
    api<{ cast: { id: string; label: string }[]; library: { id: string; label: string; role: string }[] }>("motion-voices")
      .then((v) => setVoices([...(v.library ?? []).filter((x) => /nigeri/i.test(x.role + x.label)), ...(v.library ?? []).filter((x) => !/nigeri/i.test(x.role + x.label))].map((x) => ({ id: x.id, label: x.label }))))
      .catch(() => {});
  }, []);

  const hear = async (text: string, tag: string) => {
    setBusy(tag);
    setMsg(null);
    try {
      const r = await api<{ audio: string; mime: string; note: string | null }>("motion-lexicon", { text, voiceId: voice || undefined });
      audio.current?.pause();
      audio.current = new Audio(`data:${r.mime};base64,${r.audio}`);
      await audio.current.play();
      if (r.note) setMsg(r.note);
    } catch (e) {
      setMsg((e as Error).message);
    }
    setBusy(null);
  };
  const saveRule = async (r: Rule, patch: Partial<Rule>) => {
    const { error } = await sb.from("motion_lexicon").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", r.id);
    if (error) setMsg(error.message);
    await load();
  };
  const add = async () => {
    if (!adding.term.trim() || !adding.say.trim()) return;
    const { error } = await sb.from("motion_lexicon").insert({ term: adding.term.trim(), say: adding.say.trim(), note: adding.note.trim() });
    if (error) return setMsg(/duplicate/.test(error.message) ? `"${adding.term}" is already on the list.` : error.message);
    setAdding({ term: "", say: "", note: "" });
    await load();
  };
  const remove = async (r: Rule) => {
    if (!confirm(`Take "${r.term}" off the list? The voices go back to saying it their own way.`)) return;
    await sb.from("motion_lexicon").update({ active: false }).eq("id", r.id);
    await load();
  };

  return (
    <section className="panel stack" style={{ marginTop: 16 }}>
      <h2 style={{ margin: 0 }}>How the voices say things</h2>
      <p className="muted small" style={{ margin: 0 }}>
        Every voiceover uses this list. Write "say it as" the way it should sound: letters with full stops are read one by one ("N. R. S."), words are read as words ("Rev three-sixty"). Scripts and captions keep the term as written. Matches are case-sensitive, so "PIT" changes and "pit" doesn't. {canEdit ? "" : "Only admins and producers can change it."}
      </p>
      <div className="row gap wrap" style={{ alignItems: "flex-end" }}>
        <label className="field grow">
          <span>Try a line</span>
          <input value={line} onChange={(e) => setLine(e.target.value)} />
        </label>
        <label className="field">
          <span>Voice</span>
          <select value={voice} onChange={(e) => setVoice(e.target.value)}>
            <option value="">The default voice</option>
            {voices.map((v) => (
              <option key={v.id} value={v.id}>{v.label}</option>
            ))}
          </select>
        </label>
        <button className="btn small primary" disabled={!!busy || !line.trim()} onClick={() => hear(line, "line")}>{busy === "line" ? "Listening…" : "Hear it"}</button>
      </div>
      {msg && <p className="small error" style={{ margin: 0 }}>{msg}</p>}
      <table className="lexicon">
        <thead>
          <tr>
            <th>Term</th>
            <th>Say it as</th>
            <th>Note</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {(rules ?? []).map((r) => (
            <tr key={r.id}>
              <td><strong>{r.term}</strong></td>
              <td>
                {canEdit ? (
                  <input defaultValue={r.say} onBlur={(e) => e.target.value.trim() && e.target.value !== r.say && saveRule(r, { say: e.target.value.trim() })} />
                ) : (
                  r.say
                )}
              </td>
              <td className="small muted">{r.note}</td>
              <td className="row gap" style={{ justifyContent: "flex-end" }}>
                <button className="btn small" disabled={!!busy} onClick={() => hear(`${r.term}.`, r.id)}>{busy === r.id ? "…" : "Hear"}</button>
                {canEdit && <button className="btn small ghost" onClick={() => remove(r)}>Remove</button>}
              </td>
            </tr>
          ))}
          {canEdit && (
            <tr>
              <td><input placeholder="e.g. JTB" value={adding.term} onChange={(e) => setAdding({ ...adding, term: e.target.value })} /></td>
              <td><input placeholder="e.g. J. T. B." value={adding.say} onChange={(e) => setAdding({ ...adding, say: e.target.value })} /></td>
              <td><input placeholder="What it is (optional)" value={adding.note} onChange={(e) => setAdding({ ...adding, note: e.target.value })} /></td>
              <td><button className="btn small primary" disabled={!adding.term.trim() || !adding.say.trim()} onClick={add}>Add</button></td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}
