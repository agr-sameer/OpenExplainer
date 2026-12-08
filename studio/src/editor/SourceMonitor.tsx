/* Source monitor: seek through the whole clip you have, pick the part and the 9:16 window to keep. */
import React, { useEffect, useRef, useState } from "react";
import { api, follow } from "../api";
import { Project, Shot } from "../video/types";
import { limit, overwrite, q, sceneIndex, shotId, timecode } from "./model";

type View = { src: string; duration: number };

export const SourceMonitor: React.FC<{
  project: Project; scene: string; id: string; update: (fn: (p: Project) => void) => void; fail: (e: unknown) => void; close: () => void;
}> = ({ project, scene, id, update, fail, close }) => {
  const i = sceneIndex(project, scene);
  const s = project.scenes[i];
  const shot: Shot | undefined = s?.shots.find((_, k) => shotId(s, k) === id);
  const video = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const source = shot?.source || shot?.src || "";
  const speed = shot?.speed ?? 1;
  const current = (shot?.cutStart ?? 0) + (shot?.offset ?? 0);
  const [view, setView] = useState<View | null>(null);
  const [at, setAt] = useState(current);
  const [length, setLength] = useState((shot?.dur ?? 3) * speed);
  const [x, setX] = useState(shot?.cropX ?? 0.5);
  const [now, setNow] = useState(0);
  const [aspect, setAspect] = useState(16 / 9);
  const [busy, setBusy] = useState(false);
  const stopAt = useRef<number | null>(null);

  useEffect(() => {
    setView(null);
    setAt(current);
    setLength((shot?.dur ?? 3) * speed);
    setX(shot?.cropX ?? 0.5);
    if (!source || shot?.kind !== "video") return;
    let live = true;
    api<View>(`/projects/${project.id}/source`, { source }).then((v) => { if (live) setView(v); }).catch(fail);
    return () => { live = false; };
  }, [source, id]); // eslint-disable-line

  if (!shot) return <div className="source empty">Select a footage clip on the timeline.</div>;
  if (shot.kind !== "video") return <div className="source empty">This is a still image: use framing in the inspector.</div>;
  const total = view?.duration ?? 0;
  const max = Math.max(0, total - 0.2);
  const len = Math.min(length, total || length);
  const wide = aspect > 9 / 16 + 0.01;
  const boxW = wide ? (9 / 16) / aspect : 1;

  const seek = (t: number) => { const v = video.current; if (v) { v.currentTime = limit(t, 0, total); setNow(v.currentTime); } };
  const pick = (t: number) => { const next = limit(t, 0, Math.max(0, total - len)); setAt(next); seek(next); };
  const mouse = (e: React.PointerEvent, mode: "scrub" | "slide" | "out") => {
    e.preventDefault();
    e.stopPropagation();
    const r = bar.current!.getBoundingClientRect();
    const x0 = e.clientX, a0 = at;
    const go = (ev: { clientX: number }) => {
      const t = ((ev.clientX - r.left) / r.width) * total;
      if (mode === "scrub") seek(t);
      else if (mode === "slide") pick(a0 + ((ev.clientX - x0) / r.width) * total);
      else { setLength(limit(t - at, 0.4, total - at)); seek(t); }
    };
    if (mode === "scrub") go(e);
    const up = () => { window.removeEventListener("pointermove", go); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", go);
    window.addEventListener("pointerup", up);
  };
  const markIn = () => setAt(limit(now, 0, Math.max(0, max)));
  const markOut = () => { if (now > at + 0.3) setLength(now - at); };

  const apply = async () => {
    setBusy(true);
    try {
      const seconds = Math.min(len, 60);
      const job = await api(`/projects/${project.id}/recut`, { source, start: at, seconds, x });
      const clip = await follow(job, () => {});
      update((p) => {
        const scn = p.scenes[p.scenes.findIndex((v) => v.id === scene)];
        const k = scn.shots.findIndex((_, n) => shotId(scn, n) === id);
        if (k < 0) return;
        const t = scn.shots[k];
        Object.assign(t, clip, { id, dur: q(Math.min(seconds / speed, scn.duration - t.at)) });
        overwrite(scn, t);
      });
    } catch (e) { fail(e); }
    setBusy(false);
  };

  return (
    <div className="source" onKeyDown={(e) => { if (e.key.toLowerCase() === "i") markIn(); if (e.key.toLowerCase() === "o") markOut(); }}>
      <div className="row"><b className="grow">Source · {shot.credit || source.split("/").pop()}</b><button onClick={close}>Close</button></div>
      <div className="source-frame">
        {view ? (
          <div className="source-video">
            <video ref={video} src={`/media/${project.id}/${view.src}`} muted playsInline preload="auto"
              onLoadedMetadata={(e) => { setAspect(e.currentTarget.videoWidth / e.currentTarget.videoHeight); e.currentTarget.currentTime = Math.min(at, e.currentTarget.duration - 0.05); }}
              onTimeUpdate={(e) => { setNow(e.currentTarget.currentTime); if (stopAt.current !== null && e.currentTarget.currentTime >= stopAt.current) { e.currentTarget.pause(); stopAt.current = null; } }} />
            {wide && <div className="crop" style={{ left: `${x * (1 - boxW) * 100}%`, width: `${boxW * 100}%` }} />}
          </div>
        ) : <p className="muted">Preparing a seekable copy…</p>}
      </div>
      <div className="source-bar" ref={bar} onPointerDown={(e) => mouse(e, "scrub")}>
        {total > 0 && (
          <>
            <div className="range" style={{ left: `${(at / total) * 100}%`, width: `${(len / total) * 100}%` }} onPointerDown={(e) => mouse(e, "slide")} title="Drag to slide the part you keep">
              <span className="grip r" onPointerDown={(e) => mouse(e, "out")} />
            </div>
            <i style={{ left: `${(now / total) * 100}%` }} />
          </>
        )}
      </div>
      <div className="row">
        <input type="range" aria-label="Seek source" min={0} max={total || 1} step={1 / 30} value={now} onChange={(e) => seek(+e.target.value)} />
        <b className="tc">{timecode(now)}</b>
      </div>
      <div className="row">
        <button aria-label="Back a little" onClick={() => seek(now - 1 / 15)}>-1f</button>
        <button onClick={() => { const v = video.current; if (!v) return; stopAt.current = null; v.paused ? v.play() : v.pause(); }}>Play or pause</button>
        <button aria-label="Forward a little" onClick={() => seek(now + 1 / 15)}>+1f</button>
        <button onClick={markIn} title="I">Mark in</button>
        <button onClick={markOut} title="O">Mark out</button>
        <button onClick={() => { const v = video.current; if (!v) return; v.currentTime = at; stopAt.current = at + len; v.play(); }}>Play the kept part</button>
      </div>
      <div className="grid">
        <label>In (s)<input type="number" min={0} step={0.1} value={+at.toFixed(2)} onChange={(e) => pick(+e.target.value)} /></label>
        <label>Length (s)<input type="number" min={0.4} step={0.1} value={+len.toFixed(2)} onChange={(e) => setLength(limit(+e.target.value, 0.4, Math.max(0.4, total - at)))} /></label>
        {wide && <label>9:16 window (left ↔ right)<input type="range" min={0} max={1} step={0.01} value={x} onChange={(e) => setX(+e.target.value)} /></label>}
      </div>
      <div className="row"><button className="primary" disabled={busy || !view} onClick={apply}>{busy ? "Cutting…" : "Use this part"}</button><span className="muted">{total ? `${total.toFixed(1)}s of material` : ""}{!shot.source ? " · older clip: only the cut itself is available" : ""}</span></div>
    </div>
  );
};
