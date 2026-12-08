/* Multi-track timeline: ruler, track headers, graphics, captions, footage, voice, effects and music. */
import { Icon } from "../icons";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { pages } from "../video/captions";
import { OVERLAYS } from "../video/overlays";
import { Project, Tracks, totalFrames, FPS } from "../video/types";
import { Kind, Sel, SoundLib, addGraphic, addSound, limit, move, shotId, snapPoints, snapTo, split, starts, timecode, trim, voiceLength } from "./model";
import { useWave, Wave } from "./Wave";

type Clip = { sel: NonNullable<Sel>; start: number; dur: number; label: string; cls: string; resize?: boolean; movable?: boolean; sub?: string; mark?: number; muted?: boolean; wave?: string };
type Row = { key: string; track: keyof Tracks; name: string; title: string; height: number; clips: Clip[] };

const lanes = (clips: Clip[], least: number) => {
  const out: Clip[][] = [];
  const ends: number[] = [];
  for (const c of [...clips].sort((a, b) => a.start - b.start)) {
    let k = ends.findIndex((e) => e <= c.start + 0.001);
    if (k < 0) { k = ends.length; ends.push(0); out.push([]); }
    ends[k] = c.start + Math.max(c.dur, 0.12);
    out[k].push(c);
  }
  while (out.length < least) out.push([]);
  return out;
};

const basename = (s: string) => s.split("/").pop() ?? s;

function build(p: Project, lib: SoundLib | null, mediaBase: string, total: number): Row[] {
  const st = starts(p);
  const gfx: Clip[] = [], shots: Clip[] = [], voice: Clip[] = [], sfx: Clip[] = [], caps: Clip[] = [];
  const info = new Map(lib?.cues.map((c) => [c.cue, c]));
  p.scenes.forEach((s, i) => {
    const b = st[i];
    s.overlays.forEach((o) => {
      const words = o.props.text ?? o.props.value ?? o.props.title ?? o.props.word ?? o.props.name ?? o.props.kicker ?? "";
      gfx.push({ sel: { kind: "gfx", scene: s.id, id: o.id }, start: b + o.at, dur: o.dur, label: OVERLAYS[o.type]?.label ?? o.type, sub: String(words), cls: /tunnel3d|particles3d/.test(o.type) ? "back" : "gfx", resize: true, movable: true });
    });
    s.shots.forEach((x, k) => shots.push({ sel: { kind: "shot", scene: s.id, id: shotId(s, k) }, start: b + x.at, dur: x.dur, label: (x.kind === "image" ? "Still · " : "") + (x.credit || `Footage ${s.shots.indexOf(x) + 1}`), sub: x.kind === "video" ? `in ${((x.cutStart ?? 0) + (x.offset ?? 0)).toFixed(1)}s${x.speed && x.speed !== 1 ? ` · ${x.speed}×` : ""}` : "", cls: "shot", resize: true, movable: true }));
    if (s.voice) voice.push({ sel: { kind: "voice", scene: s.id, id: s.id }, start: b + s.voiceAt, dur: voiceLength(s), label: `Voice ${i + 1}`, cls: "voice", movable: true, wave: mediaBase + s.voice });
    (s.sfx ?? []).forEach((x) => {
      const c = info.get(x.cue);
      const lead = x.file ? 0 : c?.lead ?? 0;
      sfx.push({ sel: { kind: "sfx", scene: s.id, id: x.id }, start: Math.max(0, b + x.at - lead), dur: x.file ? 1 : c?.seconds ?? 0.3, mark: Math.min(lead, b + x.at), label: x.name ?? c?.label ?? x.cue, cls: "sfx", movable: true, muted: x.mute });
    });
    if (p.captions.style !== "off") pages(s.words, s.overlays, p.captions.wordsPerPage).forEach((pg, k) => caps.push({ sel: { kind: "captions", scene: s.id, id: `${s.id}-c${k}` }, start: b + pg.start, dur: Math.max(0.1, Math.min(pg.end, s.duration) - pg.start), label: pg.words.map((w) => w.text).join(" "), cls: "cap" }));
  });
  const g = lanes(gfx, 2), a = lanes(sfx, 1);
  const music: Clip = { sel: { kind: "music", scene: "", id: "music" }, start: p.audio.musicStart ?? 0, dur: Math.max(0.5, total - (p.audio.musicStart ?? 0)), label: p.audio.music ? p.audio.musicName || basename(p.audio.music) : "Built-in music bed", cls: "music", movable: true, wave: p.audio.bed ? mediaBase + p.audio.bed : undefined };
  return [
    ...g.map((clips, k) => ({ key: "g" + k, track: "graphics" as const, name: `V${k + 2}`, title: "Graphics", height: 34, clips })).reverse(),
    { key: "cap", track: "captions" as const, name: "C1", title: "Captions", height: 24, clips: caps },
    { key: "v1", track: "footage" as const, name: "V1", title: "Footage", height: 48, clips: shots },
    { key: "a1", track: "voice" as const, name: "A1", title: "Voice", height: 46, clips: voice },
    ...a.map((clips, k) => ({ key: "s" + k, track: "sfx" as const, name: `A${k + 2}`, title: "SFX", height: 26, clips })),
    { key: "m", track: "music" as const, name: `A${a.length + 2}`, title: "Music", height: 40, clips: [music] },
  ];
}

const AUDIO = new Set<keyof Tracks>(["voice", "sfx", "music"]);

export const Timeline: React.FC<{
  project: Project; lib: SoundLib | null; sel: Sel; select: (s: Sel) => void; frame: number; seek: (t: number) => void; playing: boolean;
  update: (fn: (p: Project) => void) => void; tool: "select" | "razor"; snap: boolean; px: number; zoom: (px: number) => void;
}> = ({ project, lib, sel, select, frame, seek, playing, update, tool, snap, px, zoom }) => {
  const scroll = useRef<HTMLDivElement>(null);
  const [guide, setGuide] = useState<number | null>(null);
  const total = totalFrames(project) / FPS;
  const mediaBase = `/media/${project.id}/`;
  const rows = useMemo(() => build(project, lib, mediaBase, total), [project, lib, mediaBase, total]);
  const st = starts(project);
  const head = frame / FPS;
  const width = Math.ceil(total * px) + 80;
  const tracks = project.tracks ?? {};
  const step = [0.5, 1, 2, 5, 10, 15, 30].find((s) => s * px >= 74) ?? 60;
  const minor = step / 5;

  const timeAt = (clientX: number) => {
    const el = scroll.current!;
    return limit((clientX - el.getBoundingClientRect().left + el.scrollLeft - 132) / px, 0, total);
  };

  /* keep the playhead in view while playing */
  useEffect(() => {
    const el = scroll.current;
    if (!el || !playing) return;
    const x = head * px;
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 220) el.scrollLeft = Math.max(0, x - 60);
  }, [head, px, playing]);

  /* Ctrl + wheel zooms around the pointer */
  const anchor = useRef<{ t: number; x: number } | null>(null);
  const live = useRef({ px, zoom });
  live.current = { px, zoom };
  useEffect(() => {
    const el = scroll.current!;
    const wheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const x = e.clientX - el.getBoundingClientRect().left - 132;
      anchor.current = { t: (x + el.scrollLeft) / live.current.px, x };
      live.current.zoom(limit(live.current.px * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 8, 300));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  useLayoutEffect(() => {
    if (anchor.current && scroll.current) scroll.current.scrollLeft = anchor.current.t * px - anchor.current.x;
    anchor.current = null;
  }, [px]);

  const follow = (move_: (e: PointerEvent) => void, done?: () => void) => {
    const up = () => { window.removeEventListener("pointermove", move_); window.removeEventListener("pointerup", up); setGuide(null); done?.(); };
    window.addEventListener("pointermove", move_);
    window.addEventListener("pointerup", up);
  };

  const scrub = (e: React.PointerEvent) => {
    e.preventDefault();
    const go = (x: number, free: boolean) => {
      const t = timeAt(x);
      const hit = snap && !free ? snapTo(t, st, 6 / px) : null;
      seek(hit ?? t);
    };
    go(e.clientX, e.altKey);
    follow((ev) => go(ev.clientX, ev.altKey));
  };

  /* drag a clip or one of its edges; each move starts again from where the drag began */
  const grab = (e: React.PointerEvent, clip: Clip, mode: "move" | "l" | "r", locked: boolean) => {
    e.stopPropagation();
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (tool === "razor" && !locked && (clip.sel.kind === "gfx" || clip.sel.kind === "shot")) {
      const t = timeAt(e.clientX);
      update((p) => { select(split(p, clip.sel, t)); });
      return;
    }
    select(clip.sel);
    if (locked || (mode === "move" && !clip.movable)) return;
    const base = structuredClone(project);
    const i = base.scenes.findIndex((s) => s.id === clip.sel.scene);
    const b = i >= 0 ? starts(base)[i] : 0;
    const x0 = e.clientX;
    /* what "start" means for each kind: where it is heard to land, for effects */
    const origin = clip.sel.kind === "sfx" ? b + (base.scenes[i].sfx!.find((x) => x.id === clip.sel.id)!.at) : mode === "r" ? clip.start + clip.dur : clip.start;
    const points = snapPoints(base, clip.sel.id, head);
    let moved = false;
    follow((ev) => {
      if (!moved && Math.abs(ev.clientX - x0) < 3) return;
      moved = true;
      let t = origin + (ev.clientX - x0) / px;
      let line: number | null = null;
      if (snap && !ev.altKey) {
        line = snapTo(t, points, 7 / px);
        if (line !== null) t = line;
        else if (mode === "move" && clip.sel.kind !== "sfx") {
          const end = snapTo(t + clip.dur, points, 7 / px);
          if (end !== null) { line = end; t = end - clip.dur; }
        }
      }
      setGuide(line);
      update((p) => {
        p.scenes = structuredClone(base.scenes);
        p.audio.musicStart = base.audio.musicStart;
        if (mode === "move") { const next = move(p, clip.sel, Math.max(0, t)); select(next); }
        else trim(p, clip.sel, mode, t);
      });
    });
  };

  const trimScene = (e: React.PointerEvent, i: number) => {
    e.stopPropagation();
    e.preventDefault();
    const base = structuredClone(project);
    const end = st[i] + base.scenes[i].duration, x0 = e.clientX;
    select({ kind: "scene", scene: base.scenes[i].id, id: base.scenes[i].id });
    follow((ev) => update((p) => { p.scenes = structuredClone(base.scenes); trim(p, { kind: "scene", scene: base.scenes[i].id, id: "" }, "r", end + (ev.clientX - x0) / px); }));
  };

  const drop = (e: React.DragEvent) => {
    e.preventDefault();
    const gfx = e.dataTransfer.getData("oe/gfx"), cue = e.dataTransfer.getData("oe/sfx");
    const t = timeAt(e.clientX);
    if (gfx) update((p) => { select(addGraphic(p, gfx, t, lib)); });
    if (cue) update((p) => { select(addSound(p, cue, t)); });
  };

  const flag = (track: keyof Tracks, key: "hidden" | "muted" | "locked") => update((p) => {
    p.tracks = { ...(p.tracks ?? {}) };
    p.tracks[track] = { ...(p.tracks[track] ?? {}), [key]: !p.tracks[track]?.[key] };
  });

  return (
    <div className={"tl " + tool} ref={scroll} onDragOver={(e) => e.preventDefault()} onDrop={drop}>
      <div className="tl-inner" style={{ width: width + 132 }}>
        <div className="tl-row tl-ruler">
          <div className="tl-head"><b className="tc">{timecode(head)}</b></div>
          <div className="tl-lane" style={{ width }} onPointerDown={scrub}>
            {Array.from({ length: Math.floor(total / minor) + 1 }, (_, k) => {
              const t = k * minor, major = k % 5 === 0;
              return <i key={k} className={major ? "tick major" : "tick"} style={{ left: t * px }}>{major ? <span>{timecode(t)}</span> : null}</i>;
            })}
            {(project.markers ?? []).map((m, k) => (
              <button key={"m" + k} className="tl-marker" style={{ left: m.t * px }} aria-label={`Marker at ${timecode(m.t)}`} title={`Marker ${timecode(m.t)} - click to jump, Alt-click to remove`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => { if (e.altKey) update((x) => { x.markers = (x.markers ?? []).filter((_, i) => i !== k); }); else seek(m.t); }} />
            ))}
          </div>
        </div>
        <div className="tl-row tl-scenes">
          <div className="tl-head"><b>Scenes</b></div>
          <div className="tl-lane" style={{ width }}>
            {project.scenes.map((s, i) => (
              <div key={s.id} className={"tl-scene" + (sel?.kind === "scene" && sel.scene === s.id ? " on" : "") + (i % 2 ? " odd" : "")} style={{ left: st[i] * px, width: s.duration * px }}
                onPointerDown={(e) => { e.stopPropagation(); select({ kind: "scene", scene: s.id, id: s.id }); seek(st[i] + 0.4); }} title={s.words.map((w) => w.text).join(" ")}>
                <b>{i + 1}</b> {s.chip || s.words.slice(0, 3).map((w) => w.text).join(" ")} <em>{s.duration.toFixed(1)}s</em>
                <span className="grip r" title="Make the scene longer or shorter" onPointerDown={(e) => trimScene(e, i)} />
              </div>
            ))}
          </div>
        </div>
        {rows.map((row, n) => {
          const state = tracks[row.track] ?? {};
          const first = rows.findIndex((r) => r.track === row.track) === n;
          const audio = AUDIO.has(row.track);
          const off = row.track === "sfx" ? !project.audio.sfx || state.muted : audio ? state.muted : state.hidden;
          return (
            <div key={row.key} className={`tl-row ${row.track}${off ? " off" : ""}${row.track === "footage" || row.track === "voice" ? " edge" : ""}`} style={{ height: row.height }}>
              <div className="tl-head">
                <b>{row.name}</b><span>{row.title}</span>
                {first && <>
                  <button className={off ? "on" : ""} title={audio ? "Mute track" : "Hide track"} aria-label={`${audio ? "Mute" : "Hide"} ${row.title} track`} aria-pressed={!!off} onClick={() => (row.track === "sfx" && !project.audio.sfx ? update((p) => { p.audio.sfx = true; }) : flag(row.track, audio ? "muted" : "hidden"))}><Icon name={audio ? (off ? "volumeOff" : "volume") : off ? "eyeOff" : "eye"} size={11} /></button>
                  <button className={state.locked ? "on" : ""} title="Lock track" aria-label={`Lock ${row.title} track`} aria-pressed={!!state.locked} onClick={() => flag(row.track, "locked")}><Icon name={state.locked ? "lock" : "unlock"} size={11} /></button>
                </>}
              </div>
              <div className="tl-lane" style={{ width, backgroundSize: `${step * px}px 100%` }} onPointerDown={(e) => { select(null); scrub(e); }}>
                {row.clips.map((c) => {
                  const on = sel && sel.kind === c.sel.kind && sel.id === c.sel.id && (c.sel.kind !== "voice" || sel.scene === c.sel.scene);
                  const locked = !!state.locked;
                  return (
                    <div key={c.sel.kind + c.sel.scene + c.sel.id} data-clip={c.sel.kind} className={`tl-clip ${c.cls}${on ? " on" : ""}${c.muted ? " muted" : ""}`} style={{ left: c.start * px, width: Math.max(c.cls === "sfx" ? 8 : 4, c.dur * px - 1) }}
                      title={`${c.label}${c.sub ? " · " + c.sub : ""}\n${timecode(c.start)} – ${timecode(c.start + c.dur)} (${c.dur.toFixed(2)}s)`}
                      onPointerDown={(e) => grab(e, c, "move", locked)} onDoubleClick={() => seek(c.start + Math.min(c.dur * 0.7, 2))}>
                      {c.wave && <ClipWave url={c.wave} from={c.cls === "music" ? (project.audio.musicStart ?? 0) : 0} dur={c.cls === "music" ? c.dur : undefined} />}
                      {c.mark ? <i className="mark" style={{ left: c.mark * px }} /> : null}
                      <span className="label">{c.label}{c.sub ? <em> {c.sub}</em> : null}</span>
                      {c.resize && !locked && <><span className="grip l" onPointerDown={(e) => grab(e, c, "l", locked)} /><span className="grip r" onPointerDown={(e) => grab(e, c, "r", locked)} /></>}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
        {st.slice(1).map((t, i) => <i key={i} className="tl-cut" style={{ left: 132 + t * px }} />)}
        {guide !== null && <i className="tl-snap" style={{ left: 132 + guide * px }} />}
        <i className="tl-playhead" style={{ left: 132 + head * px }} />
      </div>
    </div>
  );
};

const ClipWave: React.FC<{ url: string; from: number; dur?: number }> = ({ url, from, dur }) => {
  const wave = useWave(url);
  return wave ? <Wave wave={wave} from={from} dur={dur} /> : null;
};

export const kindName: Record<Kind, string> = { scene: "Scene", gfx: "Graphic", shot: "Footage clip", sfx: "Sound effect", voice: "Voice", music: "Music", captions: "Captions" };
