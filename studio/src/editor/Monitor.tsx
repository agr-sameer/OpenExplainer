/* Program monitor: the finished picture, a transport bar, and handles to drag things on the frame. */
import { Icon } from "../icons";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Player, PlayerRef } from "@remotion/player";
import { ORIGIN } from "../video/layer";
import { Reel } from "../video/Reel";
import { FPS, Project, canvasOf, stageOf, totalFrames } from "../video/types";
import { Sel, limit, sceneIndex, shotId, timecode } from "./model";

type Box = { x: number; y: number; w: number; h: number };

/* the area the selected graphic actually paints, in screen pixels of the frame */
function paintedBox(root: HTMLElement, frame: DOMRect, id: string): Box | null {
  const layer = root.querySelector(`[data-layer="${CSS.escape(id)}"]`);
  if (!layer) return null;
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  layer.querySelectorAll("div,span,img,path,rect,circle,ellipse,text,polygon,line").forEach((el) => {
    const leaf = el.childElementCount === 0 && (el.textContent?.trim() || !/^(div|span)$/i.test(el.tagName));
    if (!leaf) return;
    const c = el.getBoundingClientRect();
    if (c.width < 2 && c.height < 2) return;
    if (c.width > frame.width * 0.99 && c.height > frame.height * 0.99) return;
    l = Math.min(l, c.left); t = Math.min(t, c.top); r = Math.max(r, c.right); b = Math.max(b, c.bottom);
  });
  if (l > r) return null;
  l = Math.max(l, frame.left); t = Math.max(t, frame.top); r = Math.min(r, frame.right); b = Math.min(b, frame.bottom);
  return { x: l - frame.left, y: t - frame.top, w: r - l, h: b - t };
}

export const Monitor: React.FC<{
  project: Project; player: React.RefObject<PlayerRef | null>; frame: number; playing: boolean; sel: Sel;
  update: (fn: (p: Project) => void) => void; guides: boolean; setGuides: (v: boolean) => void; onFrame: (f: number) => void; onPlaying: (v: boolean) => void;
}> = ({ project, player, frame, playing, sel, update, guides, setGuides, onFrame, onPlaying }) => {
  useEffect(() => {
    const p = player.current;
    if (!p) return;
    const on = (e: { detail: { frame: number } }) => onFrame(e.detail.frame);
    const play = () => onPlaying(true), pause = () => onPlaying(false);
    p.addEventListener("frameupdate", on); p.addEventListener("play", play); p.addEventListener("pause", pause);
    return () => { p.removeEventListener("frameupdate", on); p.removeEventListener("play", play); p.removeEventListener("pause", pause); };
  }, []); // eslint-disable-line
  const area = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 270, h: 480 });
  const [box, setBox] = useState<Box | null>(null);
  const [volume, setVolume] = useState(1);
  const inputProps = React.useMemo(() => ({ project, mediaBase: `/media/${project.id}/` }), [project]);
  const total = totalFrames(project);
  const canvas = canvasOf(project), sm = stageOf(project);

  useLayoutEffect(() => {
    const el = area.current!;
    const fit = () => {
      const r = canvas.w / canvas.h;
      const h = Math.max(120, Math.min(el.clientHeight - 12, (el.clientWidth - 12) / r));
      setSize({ w: Math.round(h * r), h: Math.round(h) });
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, [canvas.w, canvas.h]);

  const si = sel ? sceneIndex(project, sel.scene) : -1;
  const overlay = sel?.kind === "gfx" && si >= 0 ? project.scenes[si].overlays.find((o) => o.id === sel.id) : undefined;
  const shot = sel?.kind === "shot" && si >= 0 ? project.scenes[si].shots.find((_, k) => shotId(project.scenes[si], k) === sel.id) : undefined;

  useEffect(() => {
    let raf = 0, again = 0;
    const measure = () => {
      const el = stage.current;
      if (!el || playing) return setBox(null);
      if (shot) return setBox({ x: 0, y: 0, w: size.w, h: size.h });
      setBox(overlay ? paintedBox(el, el.getBoundingClientRect(), overlay.id) : null);
    };
    raf = requestAnimationFrame(measure);
    again = window.setTimeout(measure, 250);
    return () => { cancelAnimationFrame(raf); clearTimeout(again); };
  }, [overlay, shot, frame, playing, size, project]);

  const drag = (e: React.PointerEvent, mode: "move" | "scale") => {
    if (!overlay && !shot) return;
    e.preventDefault();
    e.stopPropagation();
    const k = size.w / canvas.w;
    const rect = stage.current!.getBoundingClientRect();
    const target = overlay ? overlay.style ?? {} : shot!;
    const x0 = e.clientX, y0 = e.clientY, ax = target.x ?? 0, ay = target.y ?? 0, s0 = target.scale ?? 1;
    const cx = rect.left + (overlay ? sm.ox + (ORIGIN.x + ax) * sm.s : canvas.w / 2) * k, cy = rect.top + (overlay ? sm.oy + (ORIGIN.y + ay) * sm.s : canvas.h / 2) * k;
    const d0 = Math.max(20, Math.hypot(e.clientX - cx, e.clientY - cy));
    const id = sel!.id;
    const move = (ev: PointerEvent) => update((p) => {
      const s = p.scenes[si];
      const t = overlay ? (() => { const o = s.overlays.find((v) => v.id === id)!; o.mine = true; return (o.style = { ...(o.style ?? {}) }); })() : s.shots.find((_, n) => shotId(s, n) === id)!;
      if (mode === "scale") t.scale = Math.round(limit((s0 * Math.hypot(ev.clientX - cx, ev.clientY - cy)) / d0, 0.2, 5) * 100) / 100;
      else {
        const per = overlay ? k * sm.s : k;
        let x = ax + (ev.clientX - x0) / per, y = ay + (ev.clientY - y0) / per;
        if (!ev.altKey) { if (Math.abs(x) < 14) x = 0; if (Math.abs(y) < 14) y = 0; } // stick to the centre
        t.x = Math.round(x);
        t.y = Math.round(y);
      }
    });
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const p = () => player.current!;
  const jump = (f: number) => { p().pause(); p().seekTo(limit(f, 0, total - 1)); };

  return (
    <div className="monitor">
      <div className="screen" ref={area}>
        <div className="stage" ref={stage} style={{ width: size.w, height: size.h }}>
          <Player ref={player} component={Reel} inputProps={inputProps} durationInFrames={total} fps={FPS} compositionWidth={canvas.w} compositionHeight={canvas.h}
            style={{ width: "100%", height: "100%" }} clickToPlay={false} numberOfSharedAudioTags={8} acknowledgeRemotionLicense />
          {guides && sm.vertical && <div className="safe" />}
          {box && (
            <div className={"gizmo" + (shot ? " full" : "")} style={{ left: box.x, top: box.y, width: box.w, height: box.h }} onPointerDown={(e) => drag(e, "move")}
              title={shot ? "Drag to move the picture; drag a corner to zoom" : "Drag to move; drag a corner to resize"}>
              {["nw", "ne", "sw", "se"].map((c) => <i key={c} className={c} onPointerDown={(e) => drag(e, "scale")} />)}
            </div>
          )}
        </div>
      </div>
      <div className="transport">
        <b className="tc">{timecode(frame / FPS)}</b>
        <button title="Start (Home)" aria-label="Go to start" onClick={() => jump(0)}><Icon name="stepBack" size={13} /></button>
        <button title="Back one frame (←)" aria-label="Back one frame" onClick={() => jump(p().getCurrentFrame() - 1)}>-1f</button>
        <button className="primary" title="Play or pause (Space)" aria-label={playing ? "Pause" : "Play"} onClick={() => p().toggle()}><Icon name={playing ? "pause" : "play"} size={13} /></button>
        <button title="Forward one frame (→)" aria-label="Forward one frame" onClick={() => jump(p().getCurrentFrame() + 1)}>+1f</button>
        <button title="End (End)" aria-label="Go to end" onClick={() => jump(total - 1)}><Icon name="stepForward" size={13} /></button>
        <span className="muted">{timecode(total / FPS)}</span>
        <input type="range" aria-label="Monitor volume" title="Monitor volume (preview only)" min={0} max={1} step={0.05} value={volume} onChange={(e) => { setVolume(+e.target.value); p().setVolume(+e.target.value); }} />
        <label className="check" title="Instagram safe area"><input type="checkbox" checked={guides} onChange={(e) => setGuides(e.target.checked)} /> Safe area</label>
      </div>
    </div>
  );
};
