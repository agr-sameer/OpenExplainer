/* Brand cards: welcome, title, lesson, follow and end card. */
import React from "react";
import { Img, useCurrentFrame } from "remotion";
import { P, Particles, Words } from "./common";
import type { Project } from "./types";
import { SHADOW, col, fit, rise, useCount, useEnter, usePop, alpha } from "./theme";

/* Logo art travels with the project (from your private placeholders folder). Without it, and without
   an uploaded image, a clearly marked placeholder is drawn. */
type Art = { for?: string; mark?: { viewBox: string; paths: string[] }; wordmark?: { viewBox: string; paths: string[] }; stacked?: { viewBox: string; mark: string[]; word: string[]; rule: string } };
const artOf = (project: Project): Art | null => {
  const art = (project.brand as any)?.art as Art | undefined;
  return art && (!art.for || art.for === project.brand.name) ? art : null;
};
const PLACEHOLDER_NAME = "Your Channel";

/* the pieces of a vector mark build on one after another */
export const Monogram: React.FC<{ art: NonNullable<Art["mark"]>; width: number; color: string; delay?: number; still?: boolean }> = ({ art, width, color, delay = 0, still }) => {
  const f = useCurrentFrame();
  const [, , w, h] = art.viewBox.split(/\s+/).map(Number);
  return (
    <svg viewBox={art.viewBox} width={width} height={(width * h) / w} style={{ overflow: "visible" }}>
      {art.paths.map((d, i) => {
        const t = still ? 1 : Math.min(1, Math.max(0, (f - delay - i * 4) / 14));
        const e = 1 - Math.pow(1 - t, 3);
        return <path key={i} d={d} fill={color} opacity={e} transform={`translate(0 ${(1 - e) * (i === 1 ? -110 : 110)})`} />;
      })}
    </svg>
  );
};

const LogoPlaceholder: React.FC<{ width: number; color: string }> = ({ width, color }) => (
  <svg viewBox="0 0 200 120" width={width} height={width * 0.6}>
    <rect x={4} y={4} width={192} height={112} rx={18} fill="none" stroke={color} strokeWidth={6} strokeDasharray="16 10" />
    <text x={100} y={74} textAnchor="middle" fontFamily="Poppins" fontWeight={700} fontSize={40} fill={color}>LOGO</text>
  </svg>
);

/* which parts of the logo kit the cards show: "both" (default), "mark" or "wordmark" */
export const lockupOf = (project: Project): string => String(project.brand?.lockup || "both");

/* your uploaded image, else your vector art, else initials or the placeholder */
export const Mark: React.FC<{ project: Project; mediaBase: string; width: number; color: string; still?: boolean; corner?: boolean }> = ({ project, mediaBase, width, color, still, corner }) => {
  const pop = usePop(2);
  const entrance: React.CSSProperties = { transform: still ? "none" : `scale(${0.7 + pop * 0.3})`, opacity: still ? 1 : Math.min(1, pop * 2) };
  const own = corner && project.brand?.corner ? project.brand.corner : project.brand?.logo;
  if (own) return <Img src={mediaBase + own} style={{ width, maxHeight: width, objectFit: "contain", ...entrance }} />;
  const art = artOf(project);
  if (art?.mark) return <Monogram art={art.mark} width={width} color={color} still={still} />;
  const name = project.brand?.name || PLACEHOLDER_NAME;
  if (name === PLACEHOLDER_NAME) return <div style={entrance}><LogoPlaceholder width={width} color={color} /></div>;
  return <div style={{ fontSize: Math.round(width * 0.3), fontWeight: 700, color, ...entrance }}>{name.slice(0, 2).toUpperCase()}</div>;
};

/* wordmark image, else vector lettering, else the channel name set in type */
export const Name: React.FC<{ project: Project; mediaBase: string; width: number; delay?: number }> = ({ project, mediaBase, width, delay = 0 }) => {
  const p = useCount(delay, 0.6);
  const reveal: React.CSSProperties = { clipPath: `inset(0 ${(1 - p) * 100}% 0 0)`, display: "block" };
  if (project.brand?.wordmark) return <Img src={mediaBase + project.brand.wordmark} style={{ width, maxHeight: width * 0.4, objectFit: "contain", ...reveal }} />;
  const art = artOf(project);
  if (art?.wordmark) {
    return (
      <svg viewBox={art.wordmark.viewBox} width={width} style={reveal}>
        {art.wordmark.paths.map((d, i) => <path key={i} d={d} fill={col(project, "text")} />)}
      </svg>
    );
  }
  const name = project.brand?.name || PLACEHOLDER_NAME;
  return <div style={{ ...reveal, width, textAlign: "center", fontWeight: 700, fontSize: fit(name, 130, width), color: col(project, "text"), whiteSpace: "nowrap" }}>{name}</div>;
};

export const Welcome: React.FC<P> = ({ project, mediaBase }) => {
  const kick = useEnter(8), rule = useEnter(20, 16);
  return (
    <>
      <div style={{ position: "absolute", top: 580, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
        {lockupOf(project) !== "wordmark" && <Mark project={project} mediaBase={mediaBase} width={420} color={col(project, "highlight")} />}
      </div>
      <div style={{ position: "absolute", top: 870, left: 0, right: 0, textAlign: "center", fontSize: 40, letterSpacing: "0.34em", color: col(project, "text"), textShadow: SHADOW, ...rise(kick, 16) }}>WELCOME TO</div>
      <div style={{ position: "absolute", top: 950, left: 0, right: 0, display: "flex", justifyContent: "center", filter: "drop-shadow(0 4px 18px var(--oe-glow))" }}>
        {lockupOf(project) !== "mark" && <Name project={project} mediaBase={mediaBase} width={820} delay={10} />}
      </div>
      <div style={{ position: "absolute", top: 1135, left: 540 - 330 * rule, width: 660 * rule, height: 6, background: col(project, "highlight") }} />
    </>
  );
};

export const TitleCard: React.FC<P> = ({ o, project }) => {
  const f = useCurrentFrame();
  const sub = useEnter(18), head = useEnter(4);
  const letters = Array.from(String(o.props.title ?? ""));
  const headline = String(o.props.headline || project.seriesTag || "");
  return (
    <div style={{ position: "absolute", top: headline ? 690 : 760, left: 72, right: 72, textAlign: "center", textShadow: SHADOW }}>
      {headline ? <div style={{ marginBottom: 18, fontSize: fit(headline, 46, 1100), fontWeight: 600, letterSpacing: "0.26em", textTransform: "uppercase", color: col(project, "highlight"), ...rise(head, 16) }}>{headline}</div> : null}
      <div style={{ fontSize: fit(o.props.title, 190, 900), fontWeight: 700, color: col(project, "text"), whiteSpace: "nowrap", overflow: "hidden", lineHeight: 1.2 }}>
        {letters.map((c, i) => {
          const t = Math.min(1, Math.max(0, (f - i * 2) / 12));
          return <span key={i} style={{ display: "inline-block", whiteSpace: "pre", transform: `translateY(${Math.pow(1 - t, 3) * 105}%)` }}>{c}</span>;
        })}
      </div>
      <div style={{ marginTop: 26, fontSize: 40, letterSpacing: "0.3em", color: col(project, "highlight"), ...rise(sub) }}>{o.props.sub}</div>
    </div>
  );
};

export const Lesson: React.FC<P> = ({ o, project }) => {
  const rule = useEnter(2, 14), sub = useEnter(24);
  return (
    <div style={{ position: "absolute", top: 700, left: 90, right: 90, textAlign: "center" }}>
      <div style={{ width: 130 * rule, height: 8, background: col(project, "highlight"), margin: "0 auto 56px" }} />
      <Words text={o.props.text} delay={6} step={4} size={fit(o.props.text, 92, 2100)} color={col(project, "text")} accent={col(project, "highlight")} />
      <div style={{ marginTop: 50, fontSize: 32, letterSpacing: "0.2em", textTransform: "uppercase", color: col(project, "muted"), ...rise(sub) }}>{o.props.sub}</div>
    </div>
  );
};

/* lockup + pill and nothing else: the question lives in the caption rail */
export const Cta: React.FC<P> = ({ o, project, mediaBase, frames }) => {
  const f = useCurrentFrame();
  const lock = useEnter(0), pill = usePop(12);
  const out = Math.min(1, Math.max(0, (frames - f) / 6));
  const press = f > 34 && f < 42 ? 0.94 : 1;
  return (
    <div style={{ opacity: out }}>
      <div style={{ position: "absolute", top: 750, left: 0, right: 0, display: "flex", justifyContent: "center", alignItems: "center", gap: 40, ...rise(lock) }}>
        {lockupOf(project) !== "wordmark" && <Mark project={project} mediaBase={mediaBase} width={250} color={col(project, "highlight")} />}
        {lockupOf(project) !== "mark" && <Name project={project} mediaBase={mediaBase} width={540} delay={6} />}
      </div>
      <div style={{ position: "absolute", top: 990, left: 0, right: 0, display: "flex", justifyContent: "center", opacity: Math.min(1, pill * 2), transform: `scale(${(0.7 + pill * 0.3) * press})` }}>
        <div style={{ background: col(project, "highlight"), color: col(project, "bg"), fontSize: 52, fontWeight: 700, letterSpacing: "0.12em", borderRadius: 999, padding: "26px 90px" }}>{o.props.button || "FOLLOW"}</div>
      </div>
    </div>
  );
};

export const EndCard: React.FC<P> = (props) => {
  const { o, project, mediaBase } = props;
  const note = useEnter(24);
  const art = artOf(project);
  if (art?.stacked && !project.brand?.logo && !project.brand?.wordmark) return <StackedEndCard {...props} art={art.stacked} />;
  return (
    <>
      <div style={{ position: "absolute", top: 620, left: 0, right: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 50 }}>
        {lockupOf(project) !== "wordmark" && <Mark project={project} mediaBase={mediaBase} width={380} color={col(project, "highlight")} />}
        {lockupOf(project) !== "mark" && <Name project={project} mediaBase={mediaBase} width={780} delay={14} />}
        <div style={{ fontSize: 40, color: col(project, "highlight") }}>{project.brand.handle}</div>
      </div>
      <div style={{ position: "absolute", top: 1720, left: 72, right: 72, textAlign: "center", fontSize: 25, color: col(project, "muted"), opacity: note }}>{o.props.note}</div>
    </>
  );
};

const StackedEndCard: React.FC<P & { art: NonNullable<Art["stacked"]> }> = ({ o, project, art }) => {
  const word = useCount(14, 0.6), rule = useEnter(26, 14), note = useEnter(24);
  const f = useCurrentFrame();
  return (
    <>
      <svg viewBox={art.viewBox} width={780} style={{ position: "absolute", top: 640, left: 150, overflow: "visible" }}>
        {art.mark.map((d, i) => {
          const t = Math.min(1, Math.max(0, (f - 2 - i * 4) / 14));
          const e = 1 - Math.pow(1 - t, 3);
          return <path key={i} d={d} fill={col(project, "highlight")} opacity={e} transform={`translate(0 ${(1 - e) * (i === 1 ? -120 : 120)})`} />;
        })}
        <g style={{ clipPath: `inset(0 ${(1 - word) * 100}% 0 0)` }}>{art.word.map((d, i) => <path key={i} d={d} fill={col(project, "text")} />)}</g>
        <g transform={`translate(${892.5 * (1 - rule)} 0) scale(${rule} 1)`}><path d={art.rule} fill={col(project, "highlight")} /></g>
      </svg>
      <div style={{ position: "absolute", top: 1720, left: 72, right: 72, textAlign: "center", fontSize: 25, color: col(project, "muted"), opacity: note }}>{o.props.note}</div>
    </>
  );
};

export const LowerThird: React.FC<P> = ({ o, project, frames }) => {
  const s = useEnter(0, 12);
  const f = useCurrentFrame();
  const out = Math.min(1, Math.max(0, (frames - f) / 8));
  return (
    <div style={{ position: "absolute", left: 72, top: 1258, display: "flex", transform: `translateX(${(1 - s) * -500}px)`, opacity: out * Math.min(1, s * 2) }}>
      <div style={{ width: 8, background: col(project, "highlight") }} />
      <div style={{ background: alpha(col(project, "bg"), 0.92), padding: "10px 30px" }}>
        <div style={{ fontSize: 38, fontWeight: 700, color: col(project, "text") }}>{o.props.name}</div>
        <div style={{ fontSize: 25, color: col(project, "highlight") }}>{o.props.role}</div>
      </div>
    </div>
  );
};

export const Burst: React.FC<P> = ({ o, project }) => <Particles mode="burst" count={90} color={col(project, String(o.props.color || "highlight"))} />;
