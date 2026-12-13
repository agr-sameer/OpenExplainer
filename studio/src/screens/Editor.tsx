/* The editor: bin on the left, program (or source) monitor in the middle, effect controls on the right,
   and the multi-track timeline underneath. */
import React, { useEffect, useRef, useState } from "react";
import type { PlayerRef } from "@remotion/player";
import type { Ctx } from "../App";
import { api } from "../api";
import { Inspector } from "../editor/Inspector";
import { Footage, Graphics, Sounds } from "../editor/Library";
import { Sel, SoundLib, duplicate, limit, move, remove, rippleRemove, sceneAt, sceneIndex, shotId, split, starts } from "../editor/model";
import { Mixer } from "../editor/Mixer";
import { FORMATS } from "../video/types";
import type { Project } from "../video/types";
import { Transcript } from "../editor/Transcript";
import { Monitor } from "../editor/Monitor";
import { SourceMonitor } from "../editor/SourceMonitor";
import { Timeline } from "../editor/Timeline";
import { Dock, DockCtx, PANELS, defaultLayout, togglePanel, useDock } from "../editor/Dock";
import { FPS, totalFrames } from "../video/types";
import { Look } from "./Look";
import { CAPTION_STYLES } from "../video/captionStyles";
import { useVoices, VoicePicker } from "./VoicePicker";

const keep = (key: string, fallback: number) => { try { return Number(localStorage.getItem(key)) || fallback; } catch { return fallback; } };
const store = (key: string, v: number) => { try { localStorage.setItem(key, String(v)); } catch { /* private mode */ } };

const BAR_PALETTES: [string, string[]][] = [["Brand", []], ["Sunset", ["#FF5E62", "#FF9966", "#FFE66D"]], ["Ocean", ["#00C6FF", "#0072FF", "#7B2FF7"]], ["Neon", ["#FF2E97", "#8A2BE2", "#00E5FF"]], ["Rainbow", ["#FF4B4B", "#FFB400", "#7ED957", "#2EC4FF", "#A15CFF"]], ["Forest", ["#B7F171", "#3DDC97", "#0E9F6E"]], ["Gold", ["#FFF1B8", "#F4B63F", "#C77700"]]];

/* every setting of the progress line, in one place */
const BarEditor: React.FC<{ project: Project; update: (fn: (p: Project) => void) => void }> = ({ project, update }) => {
  const bar = project.bar ?? {};
  const pal = bar.colors?.length ? bar.colors : bar.color2 ? [bar.color || project.brand.accent, bar.color2] : [bar.color || project.brand.accent];
  const set = (patch: Record<string, any>) => update((p) => { p.bar = { ...(p.bar ?? {}), ...patch }; });
  const setColors = (c: string[]) => set({ colors: c.length ? c : undefined, color: undefined, color2: undefined });
  const sel = (label: string, key: string, def: string, opts: [string, string][]) => <label>{label}<select value={(bar as any)[key] ?? def} onChange={(e) => set({ [key]: e.target.value })}>{opts.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>;
  return (
    <>
      <div className="wide">Colours
        <div className="row" style={{ flexWrap: "wrap", gap: 6, margin: "6px 0" }}>
          {pal.map((c, i) => (
            <span key={i} className="row" style={{ gap: 2 }}>
              <input type="color" aria-label={`Colour ${i + 1}`} value={c} onChange={(e) => setColors(pal.map((x, k) => (k === i ? e.target.value : x)))} />
              {pal.length > 1 && <button className="icononly" aria-label={`Remove colour ${i + 1}`} onClick={() => setColors(pal.filter((_, k) => k !== i))}>×</button>}
            </span>
          ))}
          {pal.length < 6 && <button onClick={() => setColors([...pal, pal[pal.length - 1]])}>Add colour</button>}
        </div>
        <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>{BAR_PALETTES.map(([n, c]) => <button key={n} className="copybtn" onClick={() => setColors(c)}>{n}</button>)}</div>
      </div>
      {pal.length > 1 && sel("Colours run", "mode", "gradient", [["gradient", "Blended along the line"], ["scene", "One colour per scene"]])}
      {sel("Style", "style", "line", [["line", "One line filling up"], ["scenes", "One piece per scene"], ["dots", "One dot per scene"], ["frame", "Frame around the screen"]])}
      {sel("Moving effect", "fill", "none", [["none", "None"], ["shimmer", "Shimmer sweep"], ["stripes", "Moving stripes"], ["pulse", "Breathing glow"]])}
      {sel("Head of the line", "cap", "none", [["none", "Plain"], ["dot", "Glowing dot"], ["comet", "Comet tail"], ["spark", "Spark"]])}
      {sel("At the very end", "ending", "none", [["none", "Nothing"], ["flash", "Flash"], ["grow", "Swell thicker"]])}
      {sel("Edge", "pos", "top", [["top", "Top"], ["bottom", "Bottom"]])}
      <label>Thickness<input type="range" min={2} max={24} value={bar.height ?? 7} onChange={(e) => set({ height: +e.target.value })} /></label>
      <label>Strength<input type="range" min={0.2} max={1} step={0.05} value={bar.opacity ?? 1} onChange={(e) => set({ opacity: +e.target.value })} /></label>
      <label>Glow<input type="range" min={0} max={24} value={bar.glow ?? 0} onChange={(e) => set({ glow: +e.target.value })} /></label>
      <label className="check"><input type="checkbox" checked={!!bar.round} onChange={(e) => set({ round: e.target.checked })} /> Rounded ends</label>
      <label className="check"><input type="checkbox" checked={!!bar.ticks} onChange={(e) => set({ ticks: e.target.checked })} /> Marks where each scene starts</label>
    </>
  );
};

export const Editor: React.FC<Ctx & { focus?: string }> = (ctx) => {
  const { project, update, run, busy, fail } = ctx;
  const player = useRef<PlayerRef>(null);
  const [sel, select] = useState<Sel>(() => (ctx.focus ? { kind: "scene", scene: ctx.focus, id: ctx.focus } : null));
  const [source, setSource] = useState(false);
  const [guides, setGuides] = useState(false);
  const [tool, setTool] = useState<"select" | "razor">("select");
  const [snap, setSnap] = useState(true);
  const [px, setPx] = useState(() => keep("oe-zoom", 40));
  const dock = useDock();
  const [, bump] = useState(0);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [lib, setLib] = useState<SoundLib | null>(null);
  const { cat } = useVoices(fail);
  const has = project.scenes.length > 0;
  const pack = project.audio.sfxPack ?? "launch";

  useEffect(() => { api<SoundLib>(`/sfx?pack=${pack}`).then(setLib).catch(fail); }, [pack, fail]);
  /* selecting something shows its controls */
  useEffect(() => { if (sel) dock.api.current?.getPanel("selected")?.api.setActive(); if (sel?.kind !== "shot") setSource(false); }, [sel?.kind, sel?.id]); // eslint-disable-line

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  if (!has) return <div className="page"><p>No timeline yet. Make the draft video from the Voice step.</p></div>;

  const total = totalFrames(project) / FPS;
  const head = frame / FPS;
  const toggleMarker = () => update((x) => {
    const list = x.markers ?? [], near = list.findIndex((m) => Math.abs(m.t - head) < 0.15);
    x.markers = near >= 0 ? list.filter((_, i) => i !== near) : [...list, { t: Math.round(head * 100) / 100 }].sort((a, b) => a.t - b.t);
  });
  const seek = (t: number) => { const f = limit(Math.round(t * FPS), 0, totalFrames(project) - 1); player.current?.seekTo(f); setFrame(f); };
  const zoom = (v: number) => { const next = Math.round(limit(v, 8, 300)); setPx(next); store("oe-zoom", next); };
  const fit = () => zoom(((document.querySelector(".tl")?.clientWidth ?? 900) - 160) / total);
  const si = sel && sceneIndex(project, sel.scene) >= 0 ? sceneIndex(project, sel.scene) : sceneAt(project, head);

  /* put the playhead where the selected thing is fully drawn */
  const show = () => {
    if (!sel) return;
    const i = sceneIndex(project, sel.scene);
    const s = project.scenes[i];
    if (!s) return;
    const o = s.overlays.find((v) => v.id === sel.id);
    const x = s.shots.find((_, k) => shotId(s, k) === sel.id);
    const e = (s.sfx ?? []).find((v) => v.id === sel.id);
    player.current?.pause();
    seek(starts(project)[i] + (o ? o.at + Math.min(o.dur * 0.85, 2.4) : x ? x.at + x.dur / 2 : e ? e.at : 0.4));
  };

  const splitHere = () => {
    if (sel && (sel.kind === "gfx" || sel.kind === "shot")) return update((p) => { select(split(p, sel, head)); });
    const i = sceneAt(project, head), s = project.scenes[i], at = head - starts(project)[i];
    const k = s.shots.findIndex((x) => at > x.at + 0.2 && at < x.at + x.dur - 0.2);
    if (k >= 0) update((p) => { select(split(p, { kind: "shot", scene: s.id, id: shotId(p.scenes[i], k) }, head)); });
  };

  keys.current = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(el?.tagName) || (el?.tagName === "BUTTON" && e.code === "Space")) return;
    const p = player.current;
    if (!p) return;
    const k = e.key.toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    const step = e.shiftKey ? 10 : 1;
    if (e.code === "Space") { e.preventDefault(); p.toggle(); }
    else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && e.altKey && sel) {
      e.preventDefault();
      const d = ((e.key === "ArrowLeft" ? -1 : 1) * step) / FPS;
      const i = sceneIndex(project, sel.scene), s = project.scenes[i];
      const item = sel.kind === "gfx" ? s?.overlays.find((v) => v.id === sel.id) : sel.kind === "sfx" ? s?.sfx?.find((v) => v.id === sel.id) : sel.kind === "shot" ? s?.shots.find((_, n) => shotId(s, n) === sel.id) : null;
      const at = sel.kind === "voice" ? s?.voiceAt : sel.kind === "music" ? project.audio.musicStart ?? 0 : item?.at;
      if (at !== undefined) update((x) => { select(move(x, sel, (i >= 0 ? starts(x)[i] : 0) + at + d)); });
    }
    else if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); p.pause(); seek((p.getCurrentFrame() + (e.key === "ArrowLeft" ? -step : step)) / FPS); }
    else if (e.key === "Home") { e.preventDefault(); seek(0); }
    else if (e.key === "End") { e.preventDefault(); seek(total); }
    else if ((e.key === "Delete" || e.key === "Backspace") && e.shiftKey && sel && sel.kind !== "scene" && sel.kind !== "voice" && sel.kind !== "captions") { e.preventDefault(); update((x) => rippleRemove(x, sel)); select(null); }
    else if ((e.key === "Delete" || e.key === "Backspace") && sel && sel.kind !== "scene" && sel.kind !== "voice" && sel.kind !== "captions") { e.preventDefault(); update((x) => remove(x, sel)); select(null); }
    else if (k === "d" && mod && sel) { e.preventDefault(); update((x) => { select(duplicate(x, sel)); }); }
    else if (mod) return;
    else if (k === "m") toggleMarker();
    else if (e.key === "[" || e.key === "]") { const t = head, ms = (project.markers ?? []).map((m) => m.t).sort((a, b) => a - b); const to = e.key === "]" ? ms.find((m) => m > t + 0.05) : [...ms].reverse().find((m) => m < t - 0.05); if (to !== undefined) seek(to); }
    else if (k === "s") splitHere();
    else if (k === "v") setTool("select");
    else if (k === "c") setTool("razor");
    else if (k === "n") setSnap(!snap);
    else if (e.key === "=" || e.key === "+") zoom(px * 1.25);
    else if (e.key === "-") zoom(px / 1.25);
    else if (e.key === "\\") fit();
    else if (e.key === "Escape") select(null);
  };

  const upload = async (file?: File, role = "") => {
    if (!file) return null;
    const form = new FormData();
    form.append("file", file);
    try { return await api(`/projects/${project.id}/upload?role=${role}`, form); } catch (e) { fail(e); return null; }
  };

  const shared = { ...ctx, sel, select, lib, playhead: head, seekTo: seek, upload };

  const panels: Record<string, React.ReactNode> = {
    monitor: source && sel?.kind === "shot"
      ? <SourceMonitor project={project} scene={sel.scene} id={sel.id} update={update} fail={fail} close={() => setSource(false)} />
      : <Monitor project={project} player={player} frame={frame} playing={playing} sel={sel} update={update} guides={guides} setGuides={setGuides} onFrame={setFrame} onPlaying={setPlaying} />,
    selected: <Inspector {...shared} show={show} openSource={() => { player.current?.pause(); setSource(true); }} />,
    graphics: <Graphics {...shared} scene={si} />,
    sounds: <Sounds {...shared} scene={si} />,
    footage: <Footage {...shared} scene={si} />,
    look: <Look {...ctx} />,
    audio: <Mixer {...ctx} />,
    transcript: <Transcript {...shared} />,
    voice: (
              <>
                {cat && <VoicePicker cat={cat} engine={project.voice.engine} voice={project.voice.name} onChange={(engine, name) => update((p) => { p.voice.engine = engine; p.voice.name = name; })} />}
                <div className="grid">
                  <label>Speed<input type="number" min={0.8} max={1.5} step={0.05} value={project.voice.speed} onChange={(e) => update((p) => { p.voice.speed = +e.target.value; })} /></label>
                  {project.voice.engine === "svara" && <label>Mood<select value={project.voice.style ?? ""} onChange={(e) => update((p) => { p.voice.style = e.target.value; })}>{["", "clear", "happy", "sad", "anger", "fear"].map((o) => <option key={o} value={o}>{o || "neutral"}</option>)}</select></label>}
                  <label className="check"><input type="checkbox" checked={project.voice.autoPace !== false} onChange={(e) => update((p) => { p.voice.autoPace = e.target.checked; })} /> Auto pace (2.45 words/s)</label>
                </div>
                <p className="muted">Audition and design voices in the Voice lab. Then press “Apply voice / script changes”.</p>
              </>
    ),
    captions: (
              <div className="grid">
                <label>Captions<select value={project.captions.style} onChange={(e) => update((p) => { p.captions.style = e.target.value; })}>{CAPTION_STYLES.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
                <label className="check"><input type="checkbox" checked={!!project.captions.caps} onChange={(e) => update((p) => { p.captions.caps = e.target.checked; })} /> UPPERCASE</label>
                <label>Text colour<span className="row"><input type="color" value={project.captions.color ?? project.brand.text} onChange={(e) => update((p) => { p.captions.color = e.target.value; })} />{project.captions.color && <button onClick={() => update((p) => { delete p.captions.color; })}>Palette</button>}</span></label>
                <label>Highlight colour<span className="row"><input type="color" value={project.captions.hl ?? project.brand.highlight} onChange={(e) => update((p) => { p.captions.hl = e.target.value; })} />{project.captions.hl && <button onClick={() => update((p) => { delete p.captions.hl; })}>Palette</button>}</span></label>
                <label>Words per page<input type="number" min={2} max={4} value={project.captions.wordsPerPage} onChange={(e) => update((p) => { p.captions.wordsPerPage = Math.max(1, +e.target.value); })} /></label>
                <label>Caption height<input type="range" min={1100} max={1480} value={project.captions.y} onChange={(e) => update((p) => { p.captions.y = +e.target.value; })} /></label>
                <label>Caption size<input type="range" min={40} max={90} value={project.captions.size} onChange={(e) => update((p) => { p.captions.size = +e.target.value; })} /></label>
                <button onClick={() => update((p) => { p.captions.y = 1180; })}>Move inside Instagram's safe area</button>
                <fieldset className="wide"><legend>Show on screen</legend>
                  {([["chip", "Top-left label"], ["logo", "Logo (top right)"], ["source", "Source line"], ["progress", "Progress bar"]] as const).map(([k, l]) => (
                    <label key={k} className="check"><input type="checkbox" checked={!project.hide?.[k]} onChange={(e) => update((p) => { p.hide = { ...(p.hide ?? {}), [k]: !e.target.checked }; })} /> {l}</label>
                  ))}
                </fieldset>
                <fieldset className="wide"><legend>Progress line (the thin line along the edge)</legend>
                  <BarEditor project={project} update={update} />
                </fieldset>
                <p className="muted">To remove single caption words or a whole scene's captions, click the caption clip on the timeline, or the scene.</p>
              </div>
    ),
    timeline: (
      <div className="dock-timeline">
        <div className="nle-tools">
        <div className="seg">
            <button className={tool === "select" ? "on" : ""} title="Selection tool (V)" onClick={() => setTool("select")}>Select</button>
            <button className={tool === "razor" ? "on" : ""} title="Razor tool (C): click a clip to cut it" onClick={() => setTool("razor")}>Razor</button>
          </div>
          <button title="Split at playhead (S)" onClick={splitHere}>Split</button>
          <button title="Add or remove a marker at the playhead (M). [ and ] jump between markers" onClick={toggleMarker}>Marker</button>
          <button title="Delete and close the gap (Shift+Delete)" disabled={!sel || ["scene", "voice", "captions"].includes(sel.kind)} onClick={() => { if (sel) { update((x) => rippleRemove(x, sel)); select(null); } }}>Ripple delete</button>
          <button className={snap ? "on" : ""} title="Snapping (N). Hold Alt to ignore it once" onClick={() => setSnap(!snap)}>Snap</button>
          <label className="check">Zoom<input type="range" aria-label="Timeline zoom" min={8} max={300} value={px} onChange={(e) => zoom(+e.target.value)} /></label>
          <button title="Fit the whole video (\)" onClick={fit}>Fit</button>
          <span className="grow" />
          <label className="check" title="Changing the size cuts your footage again to fit">Size
            <select aria-label="Video size" disabled={busy} value={project.format ?? "9:16"} onChange={(e) => run(`/projects/${project.id}/format`, { format: e.target.value })}>
              {Object.entries(FORMATS).map(([k, f]) => <option key={k} value={k}>{f.name}</option>)}
            </select>
          </label>
          <button disabled={busy} onClick={() => run(`/projects/${project.id}/build`, { footage: false })}>Apply voice / script changes</button>
          <button disabled={busy} onClick={() => run(`/projects/${project.id}/build`, { footage: false, redirect: true })}>AI: re-choose graphics</button>
          <details className="help"><summary>Keys</summary>
            <div>Space play · ←→ frame (Shift 10) · Home/End · Alt+←→ nudge clip · V select · C razor · S split · Ctrl+D duplicate · Del delete · N snap · +/− zoom · \ fit · Ctrl+wheel zoom · Ctrl+Z/Y undo/redo · I/O mark in/out in the source monitor</div>
          </details>
        </div>
        <div className="nle-timeline">
          <Timeline project={project} lib={lib} sel={sel} select={select} frame={frame} seek={seek} playing={playing} update={update} tool={tool} snap={snap} px={px} zoom={zoom} />
        </div>
      </div>
    ),
  };

  return (
    <div className="nle">
      <div className="dock-bar">
        <span className="muted">Drag a tab to move a panel. Drop it on an edge to split, or on another panel to stack. Shift+drag floats it.</span>
        <span className="grow" />
        <details className="panelmenu">
          <summary>Panels</summary>
          <div className="menu">
            {PANELS.map(([id, title]) => (
              <label key={id} className="check"><input type="checkbox" checked={!!dock.api.current?.getPanel(id)} onChange={() => { togglePanel(dock.api.current, id); bump((n) => n + 1); }} /> {title}</label>
            ))}
          </div>
        </details>
        <button onClick={() => { if (dock.api.current) { defaultLayout(dock.api.current); bump((n) => n + 1); } }}>Reset layout</button>
      </div>
      <DockCtx.Provider value={{ panels, selected: sel?.id ?? "" }}>
        <div className="dock-host"><Dock onReady={dock.onReady} /></div>
      </DockCtx.Provider>
    </div>
  );
};
