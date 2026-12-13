/* Wraps every graphic with the placement, timing and colour settings you can edit. */
import React from "react";
import { Freeze, interpolate, useCurrentFrame } from "remotion";
import type { OVERLAYS } from "./overlays";
import { EASE, clamp } from "./theme";
import { valueAt } from "./keyframes";
import { AlignCtx } from "./common";
import type { Overlay, Project } from "./types";

export const ENTER = ["own", "fade", "rise", "drop", "slideLeft", "slideRight", "pop", "wipe", "blur", "spin", "zoomIn", "bounce"];
export const EXIT = ["cut", "fade", "sink", "slideLeft", "slideRight", "shrink", "blur", "spin", "zoomOut"];
export const ORIGIN = { x: 540, y: 850 }; // graphics scale and rotate around here

const moveFor = (kind: string, p: number): { t: string; o: number; clip?: string; blur?: number } => {
  const away = 1 - p;
  switch (kind) {
    case "fade": return { t: "", o: p };
    case "rise": return { t: `translateY(${away * 120}px)`, o: p };
    case "drop": case "sink": return { t: `translateY(${away * (kind === "sink" ? 120 : -120)}px)`, o: p };
    case "slideLeft": return { t: `translateX(${away * 600}px)`, o: p };
    case "slideRight": return { t: `translateX(${-away * 600}px)`, o: p };
    case "pop": case "shrink": return { t: `scale(${1 - away * 0.4})`, o: p };
    case "blur": return { t: "", o: p, blur: away * 24 };
    case "spin": return { t: `rotate(${away * (away > 0 ? 90 : 0)}deg) scale(${1 - away * 0.5})`, o: p };
    case "zoomIn": return { t: `scale(${1 + away * 0.6})`, o: p };
    case "zoomOut": return { t: `scale(${1 + away * 0.5})`, o: p };
    case "bounce": return { t: `translateY(${-Math.abs(Math.sin(p * Math.PI * 2.5)) * (1 - p) * 140}px) scale(${0.6 + p * 0.4})`, o: Math.min(1, p * 3) };
    case "wipe": return { t: "", o: 1, clip: `inset(0 ${away * 100}% 0 0)` };
    default: return { t: "", o: 1 };
  }
};

export const Layer: React.FC<{ o: Overlay; project: Project; mediaBase: string; frames: number; def: (typeof OVERLAYS)[string] }> = ({ o, project, mediaBase, frames, def }) => {
  const f = useCurrentFrame();
  const s = o.style ?? {};
  const speed = Math.max(0.25, Math.min(4, s.speed ?? 1));
  const into = interpolate(f, [0, 10], [0, 1], { ...clamp, easing: EASE });
  const out = interpolate(f, [frames - 9, frames - 1], [1, 0], clamp);
  const a = moveFor(s.enter ?? "own", into), b = moveFor(s.exit ?? "cut", out);
  const now = f / 30, kf = o.kf;
  const kx = valueAt(kf?.x, now, s.x ?? 0), ky = valueAt(kf?.y, now, s.y ?? 0), ks = valueAt(kf?.scale, now, s.scale ?? 1);
  const kr = valueAt(kf?.rotate, now, s.rotate ?? 0), ko = valueAt(kf?.opacity, now, s.opacity ?? 1);
  const look = [
    s.glow ? `drop-shadow(0 0 ${s.glow}px ${s.glowColor || project.brand.highlight || "#F4B63F"}) drop-shadow(0 0 ${s.glow * 2.2}px ${s.glowColor || project.brand.highlight || "#F4B63F"})` : "",
    s.shadow ? `drop-shadow(0 ${s.shadow * 0.4}px ${s.shadow}px rgba(0,0,0,0.6))` : "",
    s.blur ? `blur(${s.blur}px)` : "",
    s.brightness !== undefined && s.brightness !== 1 ? `brightness(${s.brightness})` : "", s.contrast !== undefined && s.contrast !== 1 ? `contrast(${s.contrast})` : "",
    s.saturate !== undefined && s.saturate !== 1 ? `saturate(${s.saturate})` : "", s.hue ? `hue-rotate(${s.hue}deg)` : "",
  ].filter(Boolean).join(" ");
  const own = s.colors && Object.keys(s.colors).length ? { ...project, brand: { ...project.brand, ...s.colors } } : project;
  const body = <def.C o={o} project={own} mediaBase={mediaBase} frames={Math.round(frames * speed)} />;
  return (
    <div data-layer={o.id} style={{ position: "absolute", left: 0, top: 0, width: 1080, height: 1920, transformOrigin: `${ORIGIN.x}px ${ORIGIN.y}px`,
      transform: `translate(${kx}px, ${ky}px) scale(${ks}) rotate(${kr}deg) ${a.t} ${b.t}`,
      opacity: ko * a.o * b.o, clipPath: a.clip, filter: [look, (a.blur || b.blur) ? `blur(${(a.blur ?? 0) + (b.blur ?? 0)}px)` : ""].filter(Boolean).join(" ") || undefined }}>
      <AlignCtx.Provider value={s.align}>
        {speed === 1 ? body : <Freeze frame={Math.floor(f * speed)}>{body}</Freeze>}
      </AlignCtx.Provider>
    </div>
  );
};
