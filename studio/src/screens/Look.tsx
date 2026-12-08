/* Everything about how the whole video looks: palette, headline, names, logo. */
import React from "react";
import type { Ctx } from "../App";
import { api } from "../api";
import palettes from "../video/palettes.json";
import { isLight } from "../video/theme";

const KEYS: [string, string][] = [["bg", "Background"], ["panel", "Panels"], ["text", "Text"], ["highlight", "Highlight"], ["primary", "Positive"], ["accent", "Negative"], ["peri", "Fourth"], ["muted", "Quiet text"]];

export const Look: React.FC<Ctx> = ({ project, update, fail }) => {
  const brand = project.brand;
  const upload = async (kind: "logo" | "wordmark" | "corner", file?: File) => {
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    try {
      const r = await api<{ src: string }>(`/projects/${project.id}/logo?kind=${kind}`, form);
      update((p) => { p.brand[kind] = r.src; });
    } catch (e) { fail(e); }
  };
  const titles = project.scenes.flatMap((s, i) => s.overlays.filter((o) => o.type === "title").map((o) => ({ i, o })));
  return (
    <div>
      <h3>Video palette</h3>
      <div className="grid">
        {palettes.map((p) => (
          <button key={p.id} className={KEYS.every(([k]) => brand[k] === (p.colors as any)[k]) ? "on" : ""} onClick={() => update((x) => { Object.assign(x.brand, p.colors); })}>
            <span className="swatches">{["bg", "panel", "text", "highlight", "primary", "accent"].map((k) => <i key={k} style={{ background: (p.colors as any)[k] }} />)}</span>
            {p.name}
          </button>
        ))}
      </div>
      <div className="grid">
        {KEYS.map(([k, label]) => <label key={k}>{label}<input type="color" value={brand[k]} onChange={(e) => update((p) => { p.brand[k] = e.target.value; })} /></label>)}
      </div>
      {isLight(brand.bg) && <p className="muted">Light palette: footage is washed towards the background colour so dark text stays readable.</p>}

      <h3>Headline and title card</h3>
      <div className="grid">
        <label>Series headline<input value={project.seriesTag ?? ""} placeholder="The Rise and Fall" onChange={(e) => update((p) => { p.seriesTag = e.target.value; })} /></label>
        {titles.map(({ i, o }) => (
          <React.Fragment key={o.id}>
            <label>Title<input value={o.props.title ?? ""} onChange={(e) => update((p) => { const t = p.scenes[i].overlays.find((v) => v.id === o.id); if (t) t.props.title = e.target.value; })} /></label>
            <label>Under the title<input value={o.props.sub ?? ""} onChange={(e) => update((p) => { const t = p.scenes[i].overlays.find((v) => v.id === o.id); if (t) t.props.sub = e.target.value; })} /></label>
          </React.Fragment>
        ))}
      </div>

      <h3>Name and logo</h3>
      <div className="grid">
        <label>Channel name<input value={brand.name ?? ""} onChange={(e) => update((p) => { p.brand.name = e.target.value; })} /></label>
        <label>Name in Devanagari (for the voice)<input value={brand.nameSay ?? ""} placeholder="आपके चैनल का नाम" onChange={(e) => update((p) => { p.brand.nameSay = e.target.value; })} /></label>
        <label>Handle<input value={brand.handle ?? ""} onChange={(e) => update((p) => { p.brand.handle = e.target.value; })} /></label>
        <label>Cards show<select value={brand.lockup || "both"} onChange={(e) => update((p) => { p.brand.lockup = e.target.value; })}><option value="both">Logo and wordmark</option><option value="mark">Logo only</option><option value="wordmark">Wordmark only</option></select></label>
        <label>Disclaimer<input value={brand.disclaimer ?? ""} onChange={(e) => update((p) => { p.brand.disclaimer = e.target.value; })} /></label>
        <label>Logo mark (svg/png)<input type="file" accept=".svg,.png,.jpg,.jpeg,.webp" onChange={(e) => upload("logo", e.target.files?.[0])} />{brand.logo && <button onClick={() => update((p) => { delete p.brand.logo; })}>Remove mine</button>}</label>
        <label>Corner logo (optional, small, top right)<input type="file" accept=".svg,.png,.jpg,.jpeg,.webp" onChange={(e) => upload("corner", e.target.files?.[0])} />{brand.corner && <button onClick={() => update((p) => { delete p.brand.corner; })}>Remove mine</button>}</label>
        <label>Wordmark (optional)<input type="file" accept=".svg,.png,.jpg,.jpeg,.webp" onChange={(e) => upload("wordmark", e.target.files?.[0])} />{brand.wordmark && <button onClick={() => update((p) => { delete p.brand.wordmark; })}>Remove mine</button>}</label>
      </div>
      <p className="muted">A changed channel name needs “Apply voice / script changes” so the welcome and follow lines are spoken again.</p>
      <button onClick={() => api(`/projects/${project.id}/brand-default`, {}).catch(fail)}>Use this palette and logo for new reels</button>
    </div>
  );
};
