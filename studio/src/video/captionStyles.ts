/* Caption looks, shared by the editor's menu and the renderer. */
import type React from "react";
export const CAPTION_STYLES: [string, string][] = [
  ["karaoke", "Karaoke (active word coloured)"], ["pill", "Pill highlight"], ["outline", "Bold outline"], ["boxed", "Boxed"],
  ["pop", "Pop (active word grows)"], ["minimal", "Minimal"], ["off", "Off"],
];
type Cfg = { style: string; caps?: boolean; color?: string; hl?: string };
export const wordStyle = (cfg: Cfg, on: boolean, text: string, hl: string, bg: string, glow = "0 3px 14px var(--oe-glow), 0 0 4px var(--oe-glow)"): React.CSSProperties => {
  const base = cfg.color || text, accent = cfg.hl || hl;
  const caps: React.CSSProperties = cfg.caps ? { textTransform: "uppercase", letterSpacing: 1 } : {};
  switch (cfg.style) {
    case "pill": return { ...caps, color: on ? bg : base, background: on ? accent : "transparent", textShadow: on ? "none" : glow };
    case "outline": return { ...caps, color: on ? accent : "#fff", WebkitTextStroke: "8px #000", paintOrder: "stroke fill", fontWeight: 900, textShadow: "0 4px 0 #000" };
    case "boxed": return { ...caps, color: on ? bg : "#fff", background: on ? accent : "rgba(0,0,0,0.72)", padding: "0 14px", textShadow: "none" };
    case "pop": return { ...caps, color: on ? accent : base, display: "inline-block", transform: `scale(${on ? 1.18 : 1})`, textShadow: glow };
    case "minimal": return { ...caps, color: base, fontWeight: 600, textShadow: glow };
    default: return { ...caps, color: on ? accent : base, textShadow: glow };
  }
};
