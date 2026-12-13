/* Effect controls for whatever is selected. */
import { sampleSpec } from "../video/motion";
import { Icon } from "../icons";
import React, { useState } from "react";
import type { Ctx } from "../App";
import { api, follow } from "../api";
import { ChartEditor, CHARTS } from "../screens/ChartEditor";
import { Items } from "../screens/fields";
import { pages } from "../video/captions";
import { ENTER_NAMES, EXIT_NAMES, FILTERS, TRANSITIONS } from "../video/effects";
import { BACKDROPS, OVERLAYS } from "../video/overlays";
import { LayerStyle, Overlay, Scene, Sfx, Shot } from "../video/types";
import { Sel, SoundLib, duplicate, limit, move, overwrite, q, remove, resound, sceneIndex, setSceneLength, shotId, split, starts, trim } from "./model";
import { kindName } from "./Timeline";
import { GradePanel } from "./GradePanel";
import { Keys } from "./Keys";

type Props = Ctx & { sel: Sel; select: (s: Sel) => void; lib: SoundLib | null; playhead: number; seekTo: (t: number) => void; openSource: () => void; show: () => void; upload: (f?: File, role?: string) => Promise<any> };

const Slider: React.FC<{ label: string; value: number; min: number; max: number; step: number; reset: number; onChange: (v: number) => void; unit?: string }> = ({ label, value, min, max, step, reset, onChange, unit = "" }) => (
  <div className="slider">
    <span>{label}</span>
    <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
    <input type="number" aria-label={label + " value"} step={step} value={Math.round(value * 100) / 100} onChange={(e) => onChange(limit(+e.target.value, min, max))} />
    <button title={`Reset to ${reset}${unit}`} disabled={value === reset} onClick={() => onChange(reset)}>↺</button>
  </div>
);
const Section: React.FC<{ title: string; open?: boolean; children: React.ReactNode }> = ({ title, open = true, children }) => (
  <details open={open}><summary>{title}</summary>{children}</details>
);

export const playSound = (cue: string, pack: string, take = 0) => {
  new Audio(`/api/sfx/take?cue=${cue}&pack=${pack}&take=${take}`).play().catch(() => {});
};

/* ask the AI to change one scene; it can use every graphic, sound and your skills */
export const AskAI: React.FC<Props & { scene: string; overlay?: string }> = ({ project, update, fail, scene, overlay, lib, select }) => {
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    setNote("The AI is working…");
    try {
      const job = await api(`/projects/${project.id}/ai-edit`, { scene, overlay, instruction: text, overlays: project.scenes.find((x) => x.id === scene)?.overlays });
      const r = await follow(job, () => {});
      update((p) => {
        const s = p.scenes.find((x) => x.id === scene);
        if (!s) return;
        const gone = new Set(s.overlays.filter((o) => r.replace.includes(o.id)).map((o) => o.id));
        const behind = (o: Overlay) => BACKDROPS.has(o.type);
        s.overlays = [...r.overlays.filter(behind), ...s.overlays.filter((o) => !gone.has(o.id)), ...r.overlays.filter((o: Overlay) => !behind(o))];
        s.sfx = (s.sfx ?? []).filter((x) => !gone.has(x.link ?? ""));
        r.overlays.forEach((o: Overlay) => resound(s, o, lib));
        if (r.transition) s.transition = r.transition;
      });
      select(r.overlays[0] ? { kind: "gfx", scene, id: r.overlays[0].id } : { kind: "scene", scene, id: scene });
      setNote(r.note || "Done. Ctrl+Z undoes it.");
      setText("");
    } catch (e) { setNote(""); fail(e); }
    setBusy(false);
  };
  return (
    <Section title="Ask the AI">
      <textarea aria-label="Instruction for the AI" value={text} placeholder={overlay ? "e.g. make this a bar chart, slide in from the left" : "e.g. show this as a timeline with a 3D backdrop"} onChange={(e) => setText(e.target.value)} />
      {!overlay && (
        <div className="row" style={{ flexWrap: "wrap" }} aria-label="Quick ideas">
          {[["Add an infographic", "Add one infographic that explains the idea of this scene using facts from the sources, even if the footage does not show it"],
            ["Add key numbers", "Add a stat grid with the 2 to 4 most important numbers for this scene"],
            ["Add steps", "Show this scene as a numbered steps diagram"],
            ["Add a definition", "Add a definition card for the key term of this scene"],
            ["Add a ranking", "Add a ranking bars graphic that compares the items this scene mentions"]].map(([l, t]) => <button key={l} onClick={() => setText(t)}>{l}</button>)}
        </div>
      )}
      <div className="row"><button disabled={busy || !text.trim()} onClick={go}>Apply with AI</button><span className="muted">{note}</span></div>
    </Section>
  );
};

export const Inspector: React.FC<Props> = (props) => {
  const { project, sel } = props;
  const i = sel ? sceneIndex(project, sel.scene) : -1;
  const s = i >= 0 ? project.scenes[i] : null;
  if (sel?.kind === "music") return <Music {...props} />;
  if (!sel || !s) return <p className="muted">Click a clip on the timeline (or a scene bar) to edit it here. Drag clips to move them, drag their edges to trim.</p>;
  return (
    <div key={sel.kind + sel.id}>
      <h3>{kindName[sel.kind]} <span className="muted">· scene {i + 1}</span></h3>
      {sel.kind === "gfx" && <Graphic {...props} i={i} />}
      {sel.kind === "shot" && <Clip {...props} i={i} />}
      {sel.kind === "sfx" && <Effect {...props} i={i} />}
      {sel.kind === "voice" && <Voice {...props} i={i} />}
      {sel.kind === "scene" && <SceneControls {...props} i={i} />}
      {sel.kind === "captions" && <CaptionWords {...props} i={i} />}
    </div>
  );
};

const Actions: React.FC<Props & { splitting?: boolean; copying?: boolean }> = ({ update, sel, select, playhead, show, splitting, copying = true }) => (
  <div className="row">
    <button onClick={show}>Show it</button>
    {copying && <button title="Ctrl+D" onClick={() => update((p) => { select(duplicate(p, sel!)); })}>Duplicate</button>}
    {splitting && <button title="S" onClick={() => update((p) => { select(split(p, sel!, playhead)); })}>Split at playhead</button>}
    <button title="Delete" onClick={() => { update((p) => remove(p, sel!)); select(null); }}>Delete</button>
  </div>
);

const Timing: React.FC<Props & { i: number; at: number; dur?: number }> = ({ project, update, sel, select, i, at, dur }) => {
  const base = starts(project)[i];
  return (
    <div className="grid">
      <label>Starts at (s, in scene)<input type="number" step={0.1} min={0} value={at} onChange={(e) => update((p) => { select(move(p, sel!, starts(p)[i] + +e.target.value)); })} /></label>
      {dur !== undefined && <label>Length (s)<input type="number" step={0.1} min={0.2} value={dur} onChange={(e) => update((p) => trim(p, sel!, "r", base + at + +e.target.value))} /></label>}
    </div>
  );
};

const TONES: [string, string][] = [["highlight", "Highlight / titles"], ["text", "Text"], ["primary", "Positive / up"], ["accent", "Negative / down"], ["bg", "Card fill"], ["panel", "Panels"], ["muted", "Small print"], ["peri", "Extra colour"]];

/* where a graphic really sits on screen, measured from what is drawn (the player must be on a frame where it shows) */
const measure = (id: string) => {
  const root = document.querySelector<HTMLElement>(`[data-layer="${id}"]`);
  if (!root) return null;
  const frame = root.getBoundingClientRect();
  const k = frame.width / 1080;
  if (!k) return null;
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  root.querySelectorAll<HTMLElement>("*").forEach((el) => {
    if (el.children.length && !(el instanceof SVGElement)) return;
    const q = el.getBoundingClientRect();
    if (q.width < 2 || q.height < 2) return;
    if (q.width > frame.width * 0.95 && q.height > frame.height * 0.9) return; // backdrops
    if (parseFloat(getComputedStyle(el).opacity) < 0.05) return;
    l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom);
  });
  if (!isFinite(l)) return null;
  return { left: (l - frame.left) / k, right: (r - frame.left) / k, top: (t - frame.top) / k, bottom: (b - frame.top) / k };
};

const SAFE = { left: 72, right: 1008, top: 230, bottom: 1440, cx: 540, cy: 835 };

const AlignPanel: React.FC<{ id: string; style: LayerStyle; set: (p: LayerStyle) => void }> = ({ id, style, set }) => {
  const [note, setNote] = useState("");
  const go = (how: "left" | "cx" | "right" | "top" | "cy" | "bottom") => {
    const m = measure(id);
    if (!m) { setNote("Put the playhead on this graphic first, so it is on screen."); return; }
    setNote("");
    const x = style.x ?? 0, y = style.y ?? 0;
    if (how === "left") set({ x: Math.round(x + SAFE.left - m.left) });
    if (how === "right") set({ x: Math.round(x + SAFE.right - m.right) });
    if (how === "cx") set({ x: Math.round(x + SAFE.cx - (m.left + m.right) / 2) });
    if (how === "top") set({ y: Math.round(y + SAFE.top - m.top) });
    if (how === "bottom") set({ y: Math.round(y + SAFE.bottom - m.bottom) });
    if (how === "cy") set({ y: Math.round(y + SAFE.cy - (m.top + m.bottom) / 2) });
  };
  const nudge = (dx: number, dy: number) => set({ x: (style.x ?? 0) + dx, y: (style.y ?? 0) + dy });
  const B: React.FC<{ how: "left" | "cx" | "right" | "top" | "cy" | "bottom"; label: string }> = ({ how, label }) => <button onClick={() => go(how)}>{label}</button>;
  return (
    <>
      <div className="row" role="group" aria-label="Line up on screen"><B how="left" label="⇤ Left" /><B how="cx" label="↔ Centre" /><B how="right" label="Right ⇥" /></div>
      <div className="row" role="group" aria-label="Line up vertically"><B how="top" label="⤒ Top" /><B how="cy" label="↕ Middle" /><B how="bottom" label="Bottom ⤓" /></div>
      <div className="row" role="group" aria-label="Nudge">
        <span className="muted">Nudge</span>
        <button aria-label="Left 10" onClick={() => nudge(-10, 0)}>←</button><button aria-label="Up 10" onClick={() => nudge(0, -10)}>↑</button>
        <button aria-label="Down 10" onClick={() => nudge(0, 10)}>↓</button><button aria-label="Right 10" onClick={() => nudge(10, 0)}>→</button>
        <button title="Back to where it was made" onClick={() => set({ x: 0, y: 0 })}>Reset</button>
      </div>
      <div className="row" role="radiogroup" aria-label="Text alignment inside the graphic">
        <span className="muted">Text</span>
        {([[undefined, "Auto"], ["left", "Left"], ["center", "Centre"], ["right", "Right"]] as const).map(([v, l]) => (
          <button key={l} role="radio" aria-checked={style.align === v} className={style.align === v ? "primary" : ""} onClick={() => set({ align: v })}>{l}</button>
        ))}
      </div>
      {note && <p className="muted" role="status">{note}</p>}
    </>
  );
};


const Redesign: React.FC<Props & { value: any; onSpec: (r: any) => void }> = ({ project, fail, value, onSpec }) => {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const go = async () => {
    setBusy(true); setNote("The AI is designing it…");
    try {
      const r = await follow(await api(`/projects/${project.id}/graphic`, { prompt: text, current: value?.spec }), () => {});
      if (r) { onSpec(r); setNote(r.by === "ai" ? "Changed. Ctrl+Z undoes it." : "The AI was not reachable, so the nearest ready-made scene was used."); setText(""); } else setNote("");
    } catch (e) { setNote(""); fail(e); }
    setBusy(false);
  };
  return (
    <div className="describe">
      <textarea aria-label="Change this graphic with AI" rows={2} value={text} placeholder="e.g. slower, more snow, add a moon, make it blue" onChange={(e) => setText(e.target.value)} />
      <div className="row"><button disabled={busy || !text.trim()} onClick={go}>Redesign with AI</button><span className="muted">{note}</span></div>
    </div>
  );
};

const JsonField: React.FC<{ label: string; value: any; onChange: (v: any) => void }> = ({ label, value, onChange }) => {
  const [text, setText] = React.useState(() => JSON.stringify(value ?? {}, null, 1));
  const [err, setErr] = React.useState("");
  React.useEffect(() => { setText(JSON.stringify(value ?? {}, null, 1)); }, [JSON.stringify(value)]);
  return (
    <label>{label} (scene data)
      <textarea rows={10} spellCheck={false} style={{ fontFamily: "var(--mono, monospace)" }} value={text}
        onChange={(e) => { setText(e.target.value); try { onChange(JSON.parse(e.target.value)); setErr(""); } catch (x) { setErr("Not valid yet, the last good version is still used"); } }} />
      {err && <span className="muted">{err}</span>}
    </label>
  );
};

const Graphic: React.FC<Props & { i: number }> = (props) => {
  const { project, update, sel, select, lib, i } = props;
  const s = project.scenes[i];
  const o = s.overlays.find((x) => x.id === sel!.id);
  if (!o) return null;
  const edit = (fn: (v: Overlay, scene: Scene) => void) => update((p) => { const sc = p.scenes[i]; const v = sc.overlays.find((x) => x.id === o.id); if (v) { fn(v, sc); v.mine = true; } });
  const style = (patch: LayerStyle) => edit((v) => { v.style = { ...(v.style ?? {}), ...patch }; });
  const st = o.style ?? {};
  const order = (dir: 1 | -1) => edit((v, sc) => { const k = sc.overlays.indexOf(v), n = limit(k + dir, 0, sc.overlays.length - 1); sc.overlays.splice(k, 1); sc.overlays.splice(n, 0, v); });
  return (
    <>
      <label>Type
        <select value={o.type} onChange={(e) => { const type = e.target.value; edit((v, sc) => { v.type = type; v.props = structuredClone(OVERLAYS[type].defaults); resound(sc, v, lib); }); }}>
          {Object.entries(OVERLAYS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </label>
      <Actions {...props} splitting />
      <label>Top line of this scene (top-left label)<input value={s.chip} placeholder="e.g. 2010 to 2019" onChange={(e) => update((p) => { p.scenes[i].chip = e.target.value; })} /></label>
      <Section title="Content">
        {CHARTS.includes(o.type)
          ? <ChartEditor overlay={o} project={project} edit={(fn) => edit(fn)} />
          : Object.entries(OVERLAYS[o.type]?.fields ?? {}).map(([k, kind]) => {
            const set = (v: any) => edit((x) => {
              x.props[k] = v;
              if (k === "preset" && (x.type === "motion" || x.type === "ambient")) x.props.spec = sampleSpec(String(v));  // the scene follows the choice
            });
            if (kind === "items") return <Items key={o.id + k} value={o.props.items ?? []} onChange={(v) => edit((x) => { x.props.items = v; })} />;
            if (kind === "choice") return <label key={k}>{k}<select value={o.props[k] ?? ""} onChange={(e) => set(e.target.value)}>{(OVERLAYS[o.type].options?.[k] ?? []).map((c) => <option key={c} value={c}>{c}</option>)}</select></label>;
            if (kind === "long") return <label key={k}>{k}<textarea rows={8} spellCheck={false} style={{ fontFamily: "var(--mono, monospace)" }} value={o.props[k] ?? ""} onChange={(e) => set(e.target.value)} /></label>;
            if (kind === "json") return <JsonField key={o.id + k} label={k} value={o.props[k]} onChange={set} />;
            return <label key={k}>{k}<input type={kind === "number" ? "number" : "text"} value={o.props[k] ?? ""} onChange={(e) => set(kind === "number" && e.target.value !== "" ? +e.target.value : e.target.value)} /></label>;
          })}
        {o.type === "picture" && <label>Your picture<input type="file" accept=".png,.jpg,.jpeg,.webp,.gif" onChange={async (e) => { const r = await props.upload(e.target.files?.[0], "image"); if (r?.kind === "image") edit((x) => { x.props.src = r.src; }); }} /></label>}
        {(o.type === "motion" || o.type === "ambient") && <Redesign {...props} value={o.props} onSpec={(r) => edit((x) => { x.props.spec = r.spec; x.props.preset = r.spec.preset ?? x.props.preset; if (x.type === "motion") { if (r.title) x.props.title = r.title; if (r.caption) x.props.caption = r.caption; } })} />}
        {OVERLAYS[o.type]?.hint && <p className="muted">{OVERLAYS[o.type].hint}</p>}
        <p className="muted">Check any number you type here against a source.</p>
      </Section>
      <Section title="Timing"><Timing {...props} at={o.at} dur={o.dur} /></Section>
      <Section title="Align">
        <AlignPanel id={o.id} style={st} set={style} />
      </Section>
      <Section title="Position and size">
        <Slider label="Left / right" value={st.x ?? 0} min={-900} max={900} step={5} reset={0} onChange={(x) => style({ x })} />
        <Slider label="Up / down" value={st.y ?? 0} min={-1200} max={1200} step={5} reset={0} onChange={(y) => style({ y })} />
        <Slider label="Scale" value={st.scale ?? 1} min={0.2} max={3} step={0.02} reset={1} onChange={(scale) => style({ scale })} />
        <Slider label="Rotation" value={st.rotate ?? 0} min={-45} max={45} step={1} reset={0} onChange={(rotate) => style({ rotate })} />
        <Slider label="Opacity" value={st.opacity ?? 1} min={0} max={1} step={0.05} reset={1} onChange={(opacity) => style({ opacity })} />
        <div className="row"><button onClick={() => order(1)}>Bring forward</button><button onClick={() => order(-1)}>Send back</button></div>
      </Section>
      <Section title="Keyframes" open={false}>
        <Keys kf={o.kf} at={props.playhead - starts(project)[i] - o.at} length={o.dur}
          base={(k) => ({ x: st.x ?? 0, y: st.y ?? 0, scale: st.scale ?? 1, rotate: st.rotate ?? 0, opacity: st.opacity ?? 1 })[k]}
          setBase={(k, v) => style({ [k]: v } as LayerStyle)} setKf={(kf) => edit((v) => { if (kf) v.kf = kf; else delete v.kf; })}
          seek={(t) => props.seekTo(starts(project)[i] + o.at + t)} />
      </Section>
      <Section title="Animation">
        <div className="grid">
          <label>Comes in<select value={st.enter ?? "own"} onChange={(e) => style({ enter: e.target.value })}>{ENTER_NAMES.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
          <label>Goes out<select value={st.exit ?? "cut"} onChange={(e) => style({ exit: e.target.value })}>{EXIT_NAMES.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
          <label>Sound<select value={o.sound ?? ""} onChange={(e) => edit((v, sc) => { v.sound = e.target.value; resound(sc, v, lib); })}>
            <option value="">automatic</option><option value="none">no sound</option>
            {lib?.cues.map((c) => <option key={c.cue} value={c.cue}>{c.label}</option>)}
          </select></label>
        </div>
        <Slider label="Animation speed" value={st.speed ?? 1} min={0.25} max={3} step={0.05} reset={1} onChange={(speed) => style({ speed })} />
      </Section>
      <Section title="Effects" open={false}>
        <Slider label="Glow" value={st.glow ?? 0} min={0} max={80} step={1} reset={0} onChange={(glow) => style({ glow })} />
        <label>Glow colour<input type="color" value={st.glowColor ?? project.brand.accent ?? "#ffffff"} onChange={(e) => style({ glowColor: e.target.value })} /></label>
        <Slider label="Blur" value={st.blur ?? 0} min={0} max={40} step={0.5} reset={0} onChange={(blur) => style({ blur })} />
        <Slider label="Shadow" value={st.shadow ?? 0} min={0} max={60} step={1} reset={0} onChange={(shadow) => style({ shadow })} />
        <Slider label="Brightness" value={st.brightness ?? 1} min={0.2} max={2.5} step={0.05} reset={1} onChange={(brightness) => style({ brightness })} />
        <Slider label="Contrast" value={st.contrast ?? 1} min={0.3} max={2.5} step={0.05} reset={1} onChange={(contrast) => style({ contrast })} />
        <Slider label="Colour strength" value={st.saturate ?? 1} min={0} max={3} step={0.05} reset={1} onChange={(saturate) => style({ saturate })} />
        <Slider label="Hue shift" value={st.hue ?? 0} min={-180} max={180} step={1} reset={0} unit="°" onChange={(hue) => style({ hue })} />
        <button onClick={() => style({ glow: 0, blur: 0, shadow: 0, brightness: 1, contrast: 1, saturate: 1, hue: 0 })}>Clear effects</button>
      </Section>
      <Section title="Colours (this graphic only)" open={false}>
        <div className="row">
          <button disabled={!st.colors || !Object.keys(st.colors).length} onClick={() => style({ colors: {} })}>Back to the palette</button>
          <button disabled={!st.colors || !Object.keys(st.colors).length} onClick={() => edit((_, sc) => { sc.overlays.forEach((x) => { x.style = { ...(x.style ?? {}), colors: { ...(st.colors ?? {}) } }; x.mine = true; }); })}>Use on every graphic in this scene</button>
        </div>
        <div className="grid">
          {TONES.map(([k, label]) => (
            <label key={k}>{label}
              <span className="row">
                <input type="color" value={st.colors?.[k] ?? project.brand[k]} onChange={(e) => style({ colors: { ...(st.colors ?? {}), [k]: e.target.value } })} />
                {st.colors?.[k] ? <button onClick={() => { const c = { ...st.colors }; delete c[k]; style({ colors: c }); }}>Palette</button> : <span className="muted">palette</span>}
              </span>
            </label>
          ))}
        </div>
      </Section>
      <AskAI {...props} scene={s.id} overlay={o.id} key={"ai" + o.id} />
    </>
  );
};

const Clip: React.FC<Props & { i: number }> = (props) => {
  const { project, update, sel, i, openSource } = props;
  const s = project.scenes[i];
  const x = s.shots.find((_, k) => shotId(s, k) === sel!.id);
  if (!x) return null;
  const edit = (fn: (v: Shot, scene: Scene) => void) => update((p) => { const sc = p.scenes[i]; const v = sc.shots.find((_, k) => shotId(sc, k) === sel!.id); if (v) fn(v, sc); });
  const room = x.kind === "video" && x.duration ? Math.max(0, x.duration - 0.2) : 0;
  return (
    <>
      <div className="muted">{x.credit || "your file"} · {x.license}{x.reason ? ` · AI: ${x.reason}` : ""}</div>
      {x.kind === "video" && <div className="row"><button className="primary" onClick={openSource}>Seek and choose the part…</button></div>}
      <Actions {...props} splitting />
      <Section title="Timing">
        <Timing {...props} at={x.at} dur={x.dur} />
        {x.kind === "video" && <>
          <Slider label="Slip (start inside the clip)" value={x.offset ?? 0} min={0} max={room} step={0.05} reset={0} onChange={(v) => edit((t) => { t.offset = q(v); })} />
          <Slider label="Speed" value={x.speed ?? 1} min={0.25} max={4} step={0.05} reset={1} onChange={(v) => edit((t) => { t.speed = v; })} />
        </>}
        <div className="row"><button onClick={() => edit((t, sc) => { t.at = 0; t.dur = sc.duration; overwrite(sc, t); })}>Fill the whole scene</button></div>
      </Section>
      <Section title="Framing">
        <Slider label="Zoom" value={x.scale ?? 1} min={0.2} max={4} step={0.02} reset={1} onChange={(v) => edit((t) => { t.scale = v; })} />
        <Slider label="Left / right" value={x.x ?? 0} min={-1080} max={1080} step={5} reset={0} onChange={(v) => edit((t) => { t.x = v; })} />
        <Slider label="Up / down" value={x.y ?? 0} min={-1920} max={1920} step={5} reset={0} onChange={(v) => edit((t) => { t.y = v; })} />
        <Slider label="Rotation" value={x.rotate ?? 0} min={-180} max={180} step={1} reset={0} onChange={(v) => edit((t) => { t.rotate = v; })} />
        <Slider label="Opacity" value={x.opacity ?? 1} min={0} max={1} step={0.05} reset={1} onChange={(v) => edit((t) => { t.opacity = v; })} />
        <div className="grid">
          <label>Fit<select value={x.fit ?? "cover"} onChange={(e) => edit((t) => { t.fit = e.target.value as Shot["fit"]; })}><option value="cover">fill the frame</option><option value="contain">show all of it</option></select></label>
          <label>Camera move<select value={x.move ?? "none"} onChange={(e) => edit((t) => { t.move = e.target.value; })}>{["zoomIn", "zoomOut", "panLeft", "panRight", "none"].map((v) => <option key={v}>{v}</option>)}</select></label>
        </div>
      </Section>
      <Section title="Keyframes" open={false}>
        <Keys kf={x.kf} at={props.playhead - starts(project)[i] - x.at} length={x.dur}
          base={(k) => ({ x: x.x ?? 0, y: x.y ?? 0, scale: x.scale ?? 1, rotate: x.rotate ?? 0, opacity: x.opacity ?? 1 })[k]}
          setBase={(k, v) => edit((t) => { (t as any)[k] = v; })} setKf={(kf) => edit((t) => { if (kf) t.kf = kf; else delete t.kf; })}
          seek={(t) => props.seekTo(starts(project)[i] + x.at + t)} />
      </Section>
    </>
  );
};

const Effect: React.FC<Props & { i: number }> = (props) => {
  const { project, update, sel, lib, i, upload } = props;
  const s = project.scenes[i];
  const x = (s.sfx ?? []).find((v) => v.id === sel!.id);
  if (!x) return null;
  const edit = (fn: (v: Sfx) => void) => update((p) => { const v = p.scenes[i].sfx?.find((n) => n.id === x.id); if (v) { fn(v); v.mine = true; } });
  const pack = project.audio.sfxPack ?? "launch";
  const info = lib?.cues.find((c) => c.cue === x.cue);
  const host = s.overlays.find((o) => o.id === x.link);
  return (
    <>
      <div className="muted">{x.file ? `Your sound: ${x.name}` : host ? `Linked to ${OVERLAYS[host.type]?.label}: it moves with it` : x.link === "cut" ? "Plays on the scene cut" : "Free effect"}</div>
      <Actions {...props} />
      {!x.file && (
        <div className="grid">
          <label>Sound<select value={x.cue} onChange={(e) => { edit((v) => { v.cue = e.target.value; }); playSound(e.target.value, pack, x.take); }}>{lib?.cues.map((c) => <option key={c.cue} value={c.cue}>{c.label}</option>)}</select></label>
          <label>Variation<select value={(x.take ?? 0) % (info?.takes ?? 1)} onChange={(e) => { edit((v) => { v.take = +e.target.value; }); playSound(x.cue, pack, +e.target.value); }}>{Array.from({ length: info?.takes ?? 1 }, (_, k) => <option key={k} value={k}>{k + 1}</option>)}</select></label>
        </div>
      )}
      <Slider label="Volume" value={x.gain ?? 1} min={0} max={3} step={0.05} reset={1} onChange={(v) => edit((t) => { t.gain = v; })} />
      <Timing {...props} at={x.at} />
      <div className="row">
        {!x.file && <button onClick={() => playSound(x.cue, pack, x.take)}><Icon name="play" size={11} /> Listen</button>}
        <label className="check"><input type="checkbox" checked={!!x.mute} onChange={(e) => edit((v) => { v.mute = e.target.checked; })} /> Muted</label>
      </div>
      <label>Replace with your own sound<input type="file" accept=".wav,.mp3,.m4a" onChange={async (e) => { const r = await upload(e.target.files?.[0], "sfx"); if (r) edit((v) => { v.file = r.src; v.name = r.name; }); }} /></label>
      {x.file && <button onClick={() => edit((v) => { delete v.file; delete v.name; })}>Back to the built-in sound</button>}
    </>
  );
};

const Voice: React.FC<Props & { i: number }> = (props) => {
  const { project, update, i } = props;
  const s = project.scenes[i];
  return (
    <>
      <Slider label="Volume" value={s.voiceGain ?? 1} min={0} max={1} step={0.05} reset={1} onChange={(v) => update((p) => { p.scenes[i].voiceGain = v; })} />
      <Timing {...props} at={s.voiceAt} />
      <p className="muted">Drag the voice clip to nudge it; its captions move with it. To change the words, edit the line in the Script step and press “Apply voice / script changes”.</p>
      <audio controls src={`/media/${project.id}/${s.voice}`} />
    </>
  );
};

/* switch single caption words off (they stay in the voice) */
const CaptionWords: React.FC<Props & { i: number }> = ({ project, update, sel, i }) => {
  const s = project.scenes[i];
  const page = pages(s.words, s.overlays, project.captions.wordsPerPage).find((_, k) => `${s.id}-c${k}` === sel!.id);
  const gone = new Set(s.hideWords ?? []);
  const flip = (w: number) => update((p) => { const sc = p.scenes[i]; const set = new Set(sc.hideWords ?? []); set.has(w) ? set.delete(w) : set.add(w); sc.hideWords = [...set]; });
  return (
    <>
      <p className="muted">Click a word to take it off the screen. Click again to bring it back. The voice still says it.</p>
      <div className="row" style={{ flexWrap: "wrap" }}>
        {page?.words.map((w) => <button key={w.i} aria-pressed={!gone.has(w.i)} style={{ textDecoration: gone.has(w.i) ? "line-through" : "none", opacity: gone.has(w.i) ? 0.5 : 1 }} onClick={() => flip(w.i)}>{w.text}</button>)}
      </div>
      <div className="row">
        <button onClick={() => update((p) => { p.scenes[i].hideWords = []; })}>Bring back all words in this scene</button>
        <label className="check"><input type="checkbox" checked={!!s.noCaptions} onChange={(e) => update((p) => { p.scenes[i].noCaptions = e.target.checked; })} /> No captions in this scene</label>
      </div>
    </>
  );
};

const SceneControls: React.FC<Props & { i: number }> = (props) => {
  const { project, update, i } = props;
  const s = project.scenes[i];
  const edit = (fn: (v: Scene) => void) => update((p) => { fn(p.scenes[i]); });
  return (
    <>
      <div className="grid">
        <label>Length (s)<input type="number" step={0.1} value={s.duration} onChange={(e) => update((p) => setSceneLength(p, i, +e.target.value))} /></label>
        <label>Transition in<select value={s.transition} onChange={(e) => edit((v) => { v.transition = e.target.value; })}>{TRANSITIONS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
        <label>Footage filter<select value={s.filter} onChange={(e) => edit((v) => { v.filter = e.target.value; })}>{FILTERS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
        <label>Label (top left)<input value={s.chip} onChange={(e) => edit((v) => { v.chip = e.target.value; })} /></label>
        <label>Source line<input value={s.source} onChange={(e) => edit((v) => { v.source = e.target.value; })} /></label>
      </div>
      <Section title="Colour and effects" open={false}>
        <GradePanel grade={s.grade} set={(g) => edit((v) => { if (g) v.grade = g; else delete v.grade; })}
          setAll={(g) => update((p) => { p.scenes.forEach((sc) => { if (g) sc.grade = { ...g }; else delete sc.grade; }); })} />
      </Section>
      <Slider label="Darken footage" value={s.dim} min={0} max={0.85} step={0.05} reset={0.5} onChange={(v) => edit((t) => { t.dim = v; })} />
      <AskAI {...props} scene={s.id} />
    </>
  );
};

const Music: React.FC<Props> = ({ project, update, upload }) => {
  const a = project.audio;
  const set = (patch: Partial<typeof a>) => update((p) => { Object.assign(p.audio, patch); });
  return (
    <>
      <h3>Music</h3>
      <div className="muted">{a.music ? a.musicName || a.music : "Built-in music bed"}</div>
      <label>Use your own track<input type="file" accept=".mp3,.wav,.m4a" onChange={async (e) => { const r = await upload(e.target.files?.[0]); if (r) set({ music: r.src, musicName: r.name }); }} /></label>
      {a.music && <button onClick={() => set({ music: "", musicName: "" })}>Back to the built-in bed</button>}
      <Slider label="Volume" value={a.musicVolume} min={0} max={0.6} step={0.01} reset={0.2} onChange={(v) => set({ musicVolume: v })} />
      <Slider label="Starts at (s)" value={a.musicStart ?? 0} min={0} max={60} step={0.1} reset={0} onChange={(v) => set({ musicStart: v })} />
      <Slider label="Skip into the track (s)" value={a.musicOffset ?? 0} min={0} max={180} step={0.5} reset={0} onChange={(v) => set({ musicOffset: v })} />
      <Slider label="Fade in (s)" value={a.fadeIn ?? 0.8} min={0} max={8} step={0.1} reset={0.8} onChange={(v) => set({ fadeIn: v })} />
      <Slider label="Fade out (s)" value={a.fadeOut ?? 1.8} min={0} max={8} step={0.1} reset={1.8} onChange={(v) => set({ fadeOut: v })} />
      <Slider label="Duck under the voice" value={a.duck ?? 1} min={0} max={1} step={0.05} reset={1} onChange={(v) => set({ duck: v })} />
    </>
  );
};
