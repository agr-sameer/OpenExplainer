import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { Icon } from "../icons";

type Brand = {
  brand: Record<string, string>; profile: Record<string, string>;
  profileFields: Record<string, { label: string; example: string }>;
  palettes: { id: string; name: string; colors: Record<string, string> }[];
  logo: { logo: string | null; wordmark: string | null; corner: string | null }; hasArt: boolean;
};
const COLORS: [string, string][] = [["bg", "Background"], ["panel", "Panels"], ["text", "Text"], ["highlight", "Highlight"], ["muted", "Small print"], ["primary", "Positive"], ["accent", "Negative"], ["peri", "Extra"]];

export const BrandSettings: React.FC<{ fail: (e: unknown) => void; onChange: () => void }> = ({ fail, onChange }) => {
  const [b, setB] = useState<Brand | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [prof, setProf] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [stamp, setStamp] = useState(Date.now());
  const take = useCallback((v: Brand) => { setB(v); setForm(v.brand); setProf(v.profile); setStamp(Date.now()); }, []);
  useEffect(() => { api<Brand>("/brand").then(take).catch(fail); }, [fail, take]);
  if (!b) return <p role="status"><i className="spin" /> Loading…</p>;
  const say = (m: string) => { setNote(m); window.setTimeout(() => setNote(""), 2500); };
  const save = async () => {
    try { take(await api<Brand>("/brand", { ...form, profile: prof }, "PUT")); say("Brand saved"); onChange(); } catch (e) { fail(e); }
  };
  const up = async (kind: "logo" | "wordmark" | "corner", f?: File) => {
    if (!f) return;
    const fd = new FormData(); fd.append("file", f);
    try { take(await api<Brand>(`/brand/logo?kind=${kind}`, fd)); say(kind === "logo" ? "Logo saved" : "Wordmark saved"); onChange(); } catch (e) { fail(e); }
  };
  const del = async (kind: "logo" | "wordmark" | "corner") => {
    try { take(await api<Brand>(`/brand/logo/${kind}`, undefined, "DELETE")); say("Removed"); onChange(); } catch (e) { fail(e); }
  };
  const picture = (kind: "logo" | "wordmark" | "corner", label: string, help: string) => (
    <div className="logobox">
      <b>{label}</b>
      {b.logo[kind]
        ? <img alt={`${label} preview`} src={`/api/brand/logo/${kind}?t=${stamp}`} style={{ maxWidth: 160, maxHeight: 90, background: form.bg, padding: 10, borderRadius: 10, objectFit: "contain" }} />
        : <span className="muted">{kind === "logo" && b.hasArt ? "Using the built-in animated vector logo." : "None yet."}</span>}
      <label className="filebtn"><Icon name="upload" size={14} /> {b.logo[kind] ? "Replace" : "Upload"} (png, svg or jpg)
        <input type="file" accept=".png,.svg,.jpg,.jpeg,image/png,image/svg+xml,image/jpeg" onChange={(e) => { up(kind, e.target.files?.[0]); e.target.value = ""; }} /></label>
      {b.logo[kind] && <button onClick={() => del(kind)}><Icon name="trash" size={14} /> Remove</button>}
      <span className="muted">{help}</span>
    </div>
  );
  return (
    <>
      <div className="card">
        <div className="grid wide">
          <label>Channel name<input value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>Name for the voice (Devanagari)<input value={form.nameSay ?? ""} placeholder="how the voice should say it" onChange={(e) => setForm({ ...form, nameSay: e.target.value })} /></label>
          <label>Handle<input value={form.handle ?? ""} placeholder="@yourhandle" onChange={(e) => setForm({ ...form, handle: e.target.value })} /></label>
          <label>Disclaimer line<input value={form.disclaimer ?? ""} onChange={(e) => setForm({ ...form, disclaimer: e.target.value })} /></label>
        </div>
        <label>Cards show
          <select value={form.lockup || "both"} onChange={(e) => setForm({ ...form, lockup: e.target.value })}>
            <option value="both">Logo and wordmark</option>
            <option value="mark">Logo only</option>
            <option value="wordmark">Wordmark only</option>
          </select>
        </label>
        <div className="row logos">
          {picture("logo", "Logo", "Shown big on the welcome, follow and end cards. A square or wide picture on a clear background works best.")}
          {picture("corner", "Corner logo (optional)", "The small logo top right during the reel. Leave empty to use the logo above.")}
          {picture("wordmark", "Wordmark (optional)", "Lettering shown with the logo. Leave empty to set the name in type. If this picture already contains the logo mark, set Cards show to Wordmark only, or the mark appears twice.")}
        </div>
        <fieldset><legend>Default colours for new reels</legend>
          <div className="row" style={{ flexWrap: "wrap" }}>
            {b.palettes.map((p) => (
              <button key={p.id} aria-pressed={COLORS.every(([k]) => form[k] === p.colors[k])} onClick={() => setForm({ ...form, ...p.colors })}>
                <span aria-hidden style={{ display: "inline-flex", gap: 2, marginRight: 6 }}>{[p.colors.bg, p.colors.highlight, p.colors.primary].map((c, i) => <i key={i} style={{ width: 10, height: 10, background: c, borderRadius: 3, border: "1px solid #8886" }} />)}</span>{p.name}
              </button>
            ))}
          </div>
          <div className="row" style={{ flexWrap: "wrap" }}>
            {COLORS.map(([k, l]) => <label key={k}>{l}<input type="color" value={form[k] || "#000000"} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></label>)}
          </div>
        </fieldset>
      </div>

      <h3>Channel profile</h3>
      <p className="muted">Sent to the AI at every step, and used to fill the example skills below. A few real sentences are better than keywords.</p>
      <div className="card">
        {Object.entries(b.profileFields).map(([k, f]) => (
          <label key={k}>{f.label}
            <textarea rows={2} value={prof[k] ?? ""} placeholder={`e.g. ${f.example || "optional"}`} onChange={(e) => setProf({ ...prof, [k]: e.target.value })} />
          </label>
        ))}
      </div>
      <div className="row"><button className="primary" onClick={save}>Save brand</button><span role="status" className="muted">{note}</span></div>
      <p className="muted">Saved in the placeholders folder on this computer, which git ignores. Reels already made keep their own copy of the logo and colours; new reels use these.</p>
    </>
  );
};
