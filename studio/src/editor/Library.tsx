/* The bin: graphics and sounds to drag onto the timeline, and footage for the current scene. */
import { Icon } from "../icons";
import React, { useEffect, useState } from "react";
import type { Ctx } from "../App";
import { api, follow } from "../api";
import { OVERLAYS } from "../video/overlays";
import catalog from "../video/catalog.json";
import { Candidate, Scene } from "../video/types";
import { playSound } from "./Inspector";
import { Sel, SoundLib, addGraphic, sceneAt, addSound, q, sceneIndex, shotId, starts, uid } from "./model";

type Props = Ctx & { lib: SoundLib | null; sel: Sel; select: (s: Sel) => void; playhead: number; scene: number; upload: (f?: File, role?: string) => Promise<any> };

export const Graphics: React.FC<Props> = ({ project, update, select, playhead, lib, fail }) => {
  const [find, setFind] = useState("");
  const [idea, setIdea] = useState("");
  const [as, setAs] = useState<"motion" | "ambient">("motion");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const design = async () => {
    setBusy(true); setNote("The AI is designing it…");
    try {
      const sc = project.scenes[sceneAt(project, playhead)];
      const r = await follow(await api(`/projects/${project.id}/graphic`, { prompt: idea, context: (sc?.words ?? []).map((w) => w.text).join(" ") }), () => {});
      if (!r) { setNote(""); setBusy(false); return; }
      update((p) => {
        const sel = addGraphic(p, as, playhead, lib);
        if (!sel) return;
        const o = p.scenes.find((x) => x.id === sel.scene)?.overlays.find((x) => x.id === sel.id);
        if (o) { o.props = { ...o.props, spec: r.spec, preset: r.spec.preset ?? o.props.preset, ...(as === "motion" ? { title: r.title ?? "", caption: r.caption ?? "" } : {}) }; }
        select(sel);
      });
      setNote(r.by === "ai" ? "Added. Edit it in the panel on the right." : "The AI was not reachable, so the nearest ready-made scene was added.");
      setIdea("");
    } catch (e) { setNote(""); fail(e); }
    setBusy(false);
  };

  const when = (k: string) => (catalog as any)[k]?.when ?? "automatic card";
  const list = Object.entries(OVERLAYS).filter(([k, v]) => `${v.label} ${when(k)}`.toLowerCase().includes(find.toLowerCase()));
  return (
    <>
      <div className="describe">
        <textarea aria-label="Describe a graphic" rows={3} value={idea} placeholder="Describe any graphic: snow falling over a village, a black hole bending light, neurons firing…" onChange={(e) => setIdea(e.target.value)} />
        <div className="row">
          <select aria-label="Use as" value={as} onChange={(e) => setAs(e.target.value as any)}><option value="motion">Full scene</option><option value="ambient">Backdrop behind other graphics</option></select>
          <button disabled={busy || !idea.trim()} onClick={design}>Design with AI</button>
        </div>
        {note && <span className="muted">{note}</span>}
      </div>
      <input aria-label="Search graphics" placeholder="Search graphics" value={find} onChange={(e) => setFind(e.target.value)} />
      <p className="muted">Drag onto the timeline, or press + to add at the playhead.</p>
      {list.map(([k, v]) => (
        <div key={k} className="item" draggable onDragStart={(e) => e.dataTransfer.setData("oe/gfx", k)}>
          <div className="grow"><b>{v.label}</b><span>{when(k)}</span></div>
          <button aria-label={`Add ${v.label}`} onClick={() => update((p) => { select(addGraphic(p, k, playhead, lib)); })}>+</button>
        </div>
      ))}
    </>
  );
};

export const Sounds: React.FC<Props> = ({ project, update, select, playhead, lib, upload }) => {
  const pack = project.audio.sfxPack ?? "launch";
  return (
    <>
      <label>Effect style<select value={pack} onChange={(e) => update((p) => { p.audio.sfxPack = e.target.value; })}>
        {[["launch", "Launch film (soft, mid)"], ["crisp", "Crisp"], ["calm", "Calm"], ["minimal", "Minimal"], ["basic", "Basic tones"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select></label>
      <label>All effects volume<input type="range" min={0} max={1} step={0.05} value={project.audio.sfxVolume} onChange={(e) => update((p) => { p.audio.sfxVolume = +e.target.value; })} /></label>
      {lib && !lib.earshot && <p className="muted">earshot is not installed, so every style uses basic tones.</p>}
      {lib?.cues.map((c) => (
        <div key={c.cue} className="item" draggable onDragStart={(e) => e.dataTransfer.setData("oe/sfx", c.cue)}>
          <button aria-label={`Listen to ${c.label}`} onClick={() => playSound(c.cue, pack)}><Icon name="play" size={11} /></button>
          <div className="grow"><b>{c.label}</b><span>{c.seconds.toFixed(2)}s</span></div>
          <button aria-label={`Add ${c.label}`} onClick={() => update((p) => { select(addSound(p, c.cue, playhead)); })}>+</button>
        </div>
      ))}
      <label>Your own effect (added at the playhead)<input type="file" accept=".wav,.mp3,.m4a" onChange={async (e) => { const r = await upload(e.target.files?.[0], "sfx"); if (r) update((p) => { select(addSound(p, "click", playhead, r)); }); }} /></label>
    </>
  );
};

const PROVIDERS = [["youtube", "YouTube (any - check rights)"], ["youtube_cc", "YouTube (Creative Commons)"], ["pexels", "Pexels"], ["library", "My library"]];

export const Footage: React.FC<Props> = ({ project, update, run, busy, fail, sel, select, playhead, scene: idx, upload }) => {
  const scene = project.scenes[idx];
  const beat = project.script.beats.find((b: any) => b.id === scene.id);
  const [q_, setQ] = useState("");
  const [provider, setProvider] = useState("youtube");
  const [hits, setHits] = useState<Candidate[] | null>(null);
  const [link, setLink] = useState("");
  const [start, setStart] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => { setQ(project.direction?.[scene.id]?.shots?.[0] ?? beat?.footage ?? ""); setHits(null); }, [scene.id]); // eslint-disable-line
  const chosen = sel?.kind === "shot" && sceneIndex(project, sel.scene) === idx ? scene.shots.findIndex((_, k) => shotId(scene, k) === sel.id) : -1;

  /* replaces the selected clip; otherwise goes in at the playhead (or fills an empty scene) */
  const place = (clip: any) => {
    const id = uid();
    update((p) => {
      const s: Scene = p.scenes[idx];
      const old = chosen >= 0 ? s.shots[chosen] : undefined;
      const inScene = playhead - starts(p)[idx];
      const at = old ? old.at : s.shots.length ? q(Math.max(0, Math.min(s.duration - 0.5, inScene))) : 0;
      const dur = old ? old.dur : q(Math.min(s.shots.length ? 3 : s.duration, s.duration - at));
      const next = { offset: 0, ...clip, id, at, dur, move: old?.move ?? "zoomIn" };
      if (old) s.shots[chosen] = next;
      else {
        s.shots = s.shots.flatMap((x) => {
          if (x.at + x.dur <= at || x.at >= at + dur) return [x];
          return x.at < at - 0.2 ? [{ ...x, dur: q(at - x.at) }] : [];
        });
        s.shots.push(next);
        s.shots.sort((a, b) => a.at - b.at);
      }
    });
    select({ kind: "shot", scene: scene.id, id });
  };
  const take = async (item: object, from?: string) => {
    const current = chosen >= 0 ? scene.shots[chosen] : undefined;
    const clip = await run(`/projects/${project.id}/footage`, { item, seconds: current?.dur ?? scene.duration, start: from, sentence: beat?.show, query: q_ });
    if (clip) place(clip);
  };
  const search = async () => {
    setLoading(true);
    try { setHits(await api(`/footage?provider=${provider}&q=${encodeURIComponent(q_)}`)); } catch (e) { fail(e); }
    setLoading(false);
  };

  return (
    <>
      <b>Scene {idx + 1}</b>
      <p className="muted">{chosen >= 0 ? "A new clip replaces the selected one." : "A new clip goes in at the playhead."}</p>
      <label>Or your own image / video<input type="file" accept=".mp4,.mov,.webm,.mkv,.jpg,.jpeg,.png,.webp" onChange={async (e) => { const r = await upload(e.target.files?.[0]); if (r) place(r); }} /></label>
      <input aria-label="What should we see" value={q_} onChange={(e) => setQ(e.target.value)} placeholder="what should we see?" />
      <div className="row">
        <button disabled={busy || !q_} onClick={async () => { const r = await run(`/projects/${project.id}/refind`, { scene: scene.id, query: q_ }); if (r) { if (!r.shots.length) fail(new Error("Nothing suitable found. Try other words or another source.")); else update((p) => { p.scenes[idx].shots = r.shots; p.scenes[idx].candidates = r.candidates; }); } }}>AI: find and cut</button>
      </div>
      <div className="row">
        <select aria-label="Footage source" value={provider} onChange={(e) => setProvider(e.target.value)}>{PROVIDERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <button disabled={loading || !q_} onClick={search}>{loading ? "…" : "Browse"}</button>
      </div>
      <div className="muted">{hits ? `${hits.length} results` : scene.candidates.length ? "Ranked by the footage director" : ""}</div>
      <div className="hits">
        {(hits ?? scene.candidates).map((h) => (
          <figure key={h.url} title={h.reason}>
            {h.thumb ? <img src={h.thumb} alt="" /> : <div className="nothumb">{h.title}</div>}
            <figcaption>{h.score} · <a href={/^https?:/.test(h.url) ? h.url : undefined} target="_blank" rel="noreferrer">{h.credit || h.title}</a></figcaption>
            <button disabled={busy} onClick={() => take(h)}>Use</button>
          </figure>
        ))}
      </div>
      <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Video link you have the right to use" />
      <div className="row">
        <input value={start} onChange={(e) => setStart(e.target.value)} placeholder="start s (auto)" style={{ width: 110 }} />
        <button disabled={busy || !link} onClick={() => take({ provider: "youtube", url: link, credit: "Source: " + link }, start)}>Cut from link</button>
      </div>
    </>
  );
};
