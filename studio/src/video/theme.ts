import { Easing, interpolate, spring, useCurrentFrame } from "remotion";
import { FPS, Project } from "./types";

const DEFAULTS: Record<string, string> = {
  bg: "#0B1426", panel: "#16233A", text: "#FBF7EF", highlight: "#F4B63F", muted: "#8A97AD",
  primary: "#3DDC97", accent: "#FF6B5E", peri: "#8E9BFF",
};
/* a bad value (number, object) from a model or a hand edit must never crash a render */
export const col = (p: Project, name: string): string => {
  const v = p.brand?.[name] as unknown;
  return typeof v === "string" && v ? v : DEFAULTS[name] ?? DEFAULTS.text;
};

export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
/* one motion language for the whole reel: calm-sharp, decelerating, almost no overshoot */
export const EASE = Easing.bezier(0.22, 1, 0.36, 1);

/* 0→1 starting `delay` frames into the layer */
export const useEnter = (delay = 0, length = 14) =>
  interpolate(useCurrentFrame(), [delay, delay + length], [0, 1], { ...clamp, easing: EASE });
export const useCount = (delay = 4, seconds = 1.2) =>
  interpolate(useCurrentFrame(), [delay, delay + seconds * FPS], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
export const usePop = (delay = 0) =>
  spring({ frame: useCurrentFrame() - delay, fps: FPS, config: { damping: 15, stiffness: 190, mass: 0.7 } });

export const rise = (p: number, by = 28): React.CSSProperties => ({ opacity: p, transform: `translateY(${(1 - p) * by}px)` });
/* set on the composition root from the palette: dark glow for dark palettes, light glow for light ones */
export const SHADOW = "0 4px 24px var(--oe-glow, rgba(4,9,20,0.9))";
export const alpha = (hex: string, a: number) => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return m ? `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})` : hex;
};
export const isLight = (hex: string) => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return !!m && parseInt(m[1], 16) * 0.299 + parseInt(m[2], 16) * 0.587 + parseInt(m[3], 16) * 0.114 > 150;
};
/* a palette key ("accent") or a hex colour you picked */
export const tone = (p: Project, value: unknown, fallback: string): string => {
  const v = String(value || fallback);
  return v.startsWith("#") ? v : col(p, v);
};
export const fit = (text: unknown, max: number, width = 940) =>
  Math.min(max, Math.round(width / (0.62 * Math.max(3, String(text ?? "").length))));

export const countText = (value: unknown, p: number) => {
  const raw = String(value ?? "");
  const m = raw.match(/\d[\d,]*(\.\d+)?/);
  if (!m) return raw;
  const target = Number(m[0].replace(/,/g, ""));
  const decimals = m[1] ? m[1].length - 1 : 0;
  const grouped = m[0].includes(",");
  const now = (target * p).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: grouped });
  return raw.slice(0, m.index) + now + raw.slice(m.index! + m[0].length);
};
