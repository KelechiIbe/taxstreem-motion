// The product screens shelf: search the TaxStreem screens library by what a scene needs, filter by product and device,
// and hand the picks to Claude with the next message. Importing a newer library from its ZIP files happens here too.
import { useEffect, useMemo, useState } from "react";
import type { AssetRow } from "../lib/assets";
import { importScreens } from "../lib/screens";
import { fileUrl } from "../lib/supabase";
import { DEVICE_LABEL, DEVICES, devicesFor, searchScreens, type ScreenDevice, type ScreenMeta } from "../runtime/screens";
import type { Format } from "../runtime/types";

const PRODUCTS: { key: string; label: string }[] = [
  { key: "", label: "All products" },
  { key: "business", label: "Business" },
  { key: "personal", label: "Personal" },
  { key: "partner", label: "Partner Portal" },
  { key: "developer", label: "Developer" },
  { key: "account", label: "Sign-in and account" },
];

export function ScreensModal(p: {
  screens: AssetRow[];
  format: Format;
  onAttach: (ids: string[]) => void;
  onImported: () => Promise<unknown>;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [product, setProduct] = useState("");
  const [device, setDevice] = useState<ScreenDevice | "">(() => devicesFor(p.format)[0]);
  const [picked, setPicked] = useState<string[]>([]);
  const [open, setOpen] = useState<AssetRow | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const results = useMemo(
    () => searchScreens(p.screens, query, { product: product || undefined, devices: device ? [device] : undefined, limit: 48 }),
    [p.screens, query, product, device],
  );

  useEffect(() => {
    for (const a of results) {
      if (urls[a.id]) continue;
      const path = a.meta?.preview || a.path;
      fileUrl(path).then((u) => setUrls((x) => ({ ...x, [a.id]: u })), () => {});
    }
  }, [results]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (id: string) => setPicked((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id].slice(-6)));

  const pickZips = () => {
    const i = document.createElement("input");
    i.type = "file";
    i.accept = ".zip,application/zip";
    i.multiple = true;
    i.onchange = async () => {
      const files = [...(i.files ?? [])];
      if (!files.length) return;
      setErr(null);
      setNote(null);
      try {
        const r = await importScreens(files, setBusy);
        await p.onImported();
        setNote(`${r.added} screens added, ${r.updated} updated${r.skipped.length ? `, ${r.skipped.length} skipped` : ""}.`);
      } catch (e) {
        setErr((e as Error).message);
      }
      setBusy(null);
    };
    i.click();
  };

  const m = open?.meta as ScreenMeta | undefined;

  return (
    <div className="modal-back" onClick={p.onClose}>
      <div className="modal wide stack screens" onClick={(e) => e.stopPropagation()}>
        <div className="row between">
          <h2 style={{ margin: 0 }}>Product screens</h2>
          <div className="row">
            <button className="btn small" disabled={!!busy} onClick={pickZips} title="Pick the library ZIP files from Google Drive">Import library</button>
            <button className="btn ghost small" onClick={p.onClose}>Close</button>
          </div>
        </div>
        <p className="muted small" style={{ margin: 0 }}>
          Real TaxStreem screens filled with demo businesses. Search for what the scene needs, pick up to six, and Claude gets them with your next message,
          along with where each heading, button and panel sits.
        </p>
        <input autoFocus placeholder="e.g. VAT return due, invoice paid, stock running low, practice clients" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="row wrap" style={{ gap: 8 }}>
          <div className="seg-ctl">
            {PRODUCTS.map((x) => (
              <button key={x.key} className={product === x.key ? "on" : ""} onClick={() => setProduct(x.key)}>{x.label}</button>
            ))}
          </div>
          <div className="seg-ctl">
            <button className={device === "" ? "on" : ""} onClick={() => setDevice("")}>All devices</button>
            {DEVICES.map((d) => (
              <button key={d} className={device === d ? "on" : ""} onClick={() => setDevice(d)}>{DEVICE_LABEL[d]}</button>
            ))}
          </div>
        </div>

        {p.screens.length === 0 ? (
          <p className="muted small pad">
            The shelf is empty. Download the screens library ZIP files from the team's Google Drive folder and press Import library.
          </p>
        ) : results.length === 0 ? (
          <p className="muted small pad">No screen matches. Try other words, or another product or device.</p>
        ) : (
          <div className="screen-grid">
            {results.map((a) => {
              const s = a.meta as ScreenMeta;
              const n = picked.indexOf(a.id);
              return (
                <div key={a.id} className={`screen-card ${n >= 0 ? "on" : ""}`}>
                  <button type="button" className={`screen-thumb ${s.device}`} onClick={() => toggle(a.id)} title={n >= 0 ? "Remove from the picks" : "Pick this screen"}>
                    {urls[a.id] ? <img src={urls[a.id]} alt={s.screen} loading="lazy" /> : <span className="muted small">{s.screen}</span>}
                    {n >= 0 && <span className="num">{n + 1}</span>}
                  </button>
                  <div className="small ellipsis" title={s.screen}><strong>{s.screen}</strong>{s.state ? ` · ${s.state}` : ""}</div>
                  <div className="small muted ellipsis">{s.product.replace("TaxStreem ", "")} · {DEVICE_LABEL[s.device]}</div>
                  <button className="link small" onClick={() => setOpen(a)}>Details</button>
                </div>
              );
            })}
          </div>
        )}

        {open && m && (
          <div className="screen-detail stack">
            <div className="row between">
              <strong>{m.screen}{m.state ? ` · ${m.state}` : ""}</strong>
              <button className="btn ghost small" onClick={() => setOpen(null)}>Hide</button>
            </div>
            <div className="small muted">{m.product} · {m.module} · {DEVICE_LABEL[m.device]} · {m.width}×{m.height} · {m.url.replace(/^https?:\/\//, "")}</div>
            <p className="small" style={{ margin: 0 }}>{m.caption}</p>
            <div className="row wrap" style={{ gap: 6 }}>
              {m.tags.map((t) => (
                <button key={t} className="chip-btn" onClick={() => setQuery(t)}>{t}</button>
              ))}
            </div>
          </div>
        )}

        {err && <p className="error">{err}</p>}
        {note && <p className="small">{note}</p>}
        <div className="row end">
          {busy && <span className="muted small"><span className="spinner" /> {busy}</span>}
          <span className="muted small">{p.screens.length} screens in the library</span>
          <button
            className="btn primary"
            disabled={!picked.length || !!busy}
            onClick={() => {
              p.onAttach(picked);
              p.onClose();
            }}
          >
            {picked.length ? `Attach ${picked.length} to my next message` : "Pick screens to attach"}
          </button>
        </div>
      </div>
    </div>
  );
}
