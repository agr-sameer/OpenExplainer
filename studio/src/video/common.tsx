import React from "react";
import { random, useCurrentFrame } from "remotion";
import { SHADOW, col, rise, useEnter } from "./theme";
import type { Overlay, Project } from "./types";

/* how the text of one graphic lines up: set per graphic in the editor, "center" unless you say otherwise */
export type Align = "left" | "center" | "right";
export const AlignCtx = React.createContext<Align | undefined>(undefined);
export const useAlign = (fallback: Align = "center"): Align => React.useContext(AlignCtx) ?? fallback;
export const sideMargin = (a: Align) => (a === "center" ? 72 : 110);

export type P = { o: Overlay; project: Project; mediaBase: string; frames: number };
export type Item = { label: string; display?: string; value: number };
export const items = (o: Overlay): Item[] =>
  (Array.isArray(o.props.items) ? o.props.items : []).slice(0, 5).map((i: any) => ({ label: String(i?.label ?? ""), display: String(i?.display ?? ""), value: Number(i?.value) || 0 }));

export const Kicker: React.FC<{ project: Project; top?: number; color?: string; children?: React.ReactNode }> = ({ project, top = 540, color, children }) => {
  const p = useEnter(0, 10);
  const align = useAlign();
  if (!children) return null;
  return (
    <div style={{ position: "absolute", top, left: sideMargin(align), right: sideMargin(align), textAlign: align, fontSize: 32, fontWeight: 600, letterSpacing: "0.22em", textTransform: "uppercase", color: color ?? col(project, "highlight"), textShadow: SHADOW, ...rise(p, 14) }}>
      {children}
    </div>
  );
};

export const Center: React.FC<{ top: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ top, children, style }) => {
  const align = useAlign();
  return <div style={{ position: "absolute", top, left: sideMargin(align), right: sideMargin(align), textAlign: align, textShadow: SHADOW, ...style }}>{children}</div>;
};

/* each word rises out of its own mask */
export const Words: React.FC<{ text: string; delay?: number; step?: number; color: string; accent?: string; size: number; weight?: number }> = ({ text, delay = 2, step = 4, color, accent, size, weight = 700 }) => {
  const f = useCurrentFrame();
  const words = String(text).split(/\s+/).filter(Boolean);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignContent: "center", columnGap: size * 0.28, fontSize: size, fontWeight: weight, lineHeight: 1.2 }}>
      {words.map((w, i) => {
        const p = Math.min(1, Math.max(0, (f - delay - i * step) / 10));
        const e = 1 - Math.pow(1 - p, 3);
        return (
          <span key={i} style={{ display: "inline-block", overflow: "hidden", padding: "0 2px" }}>
            <span style={{ display: "inline-block", transform: `translateY(${(1 - e) * 110}%)`, color: accent && i === words.length - 1 ? accent : color }}>{w}</span>
          </span>
        );
      })}
    </div>
  );
};

/* deterministic particle field: same frame, same picture */
export const Particles: React.FC<{ color: string; count?: number; mode?: "drift" | "burst"; cy?: number }> = ({ color, count = 60, mode = "drift", cy = 850 }) => {
  const f = useCurrentFrame();
  return (
    <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
      {Array.from({ length: count }, (_, i) => {
        const a = random(`a${i}`), b = random(`b${i}`), c = random(`c${i}`);
        if (mode === "burst") {
          const t = Math.min(1, f / 36);
          const e = 1 - Math.pow(1 - t, 3);
          const angle = a * Math.PI * 2, dist = (220 + b * 430) * e;
          return <rect key={i} x={540 + Math.cos(angle) * dist} y={cy + Math.sin(angle) * dist + 260 * t * t} width={8 + c * 12} height={8 + c * 12} fill={color} opacity={1 - t * t} transform={`rotate(${a * 360 + f * 6} ${540 + Math.cos(angle) * dist} ${cy + Math.sin(angle) * dist + 260 * t * t})`} />;
        }
        const y = (b * 2000 - f * (0.3 + c * 0.9) + 4000) % 2000 - 40;
        return <circle key={i} cx={a * 1080 + Math.sin(f / 50 + i) * 14} cy={y} r={1.5 + c * 3} fill={color} opacity={0.12 + c * 0.22} />;
      })}
    </svg>
  );
};
