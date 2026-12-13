import React from "react";
import { AbsoluteFill, Audio, Img, Loop, OffthreadVideo, Sequence, interpolate, useCurrentFrame } from "remotion";
import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import "@fontsource/poppins/700.css";
import { Mark } from "./cards";
import { pages } from "./captions";
import { Particles } from "./common";
import { FILTER_CSS } from "./effects";
import { gradeFilter, gradeLayers, grainUri, hasGrade } from "./grade";
import { valueAt } from "./keyframes";
import { wordStyle } from "./captionStyles";
import { Layer } from "./layer";
import { OVERLAYS } from "./overlays";
import { EASE, alpha, clamp, col, isLight } from "./theme";
import { FPS, stageOf, Overlay, Project, ReelProps, Scene, Shot, frames, totalFrames } from "./types";

const FILTERS = FILTER_CSS;
const LOGO_CARDS = new Set(["welcome", "cta", "endCard"]);
const SOLID = new Set(["lesson", "cta", "endCard"]); // full-screen cards: heavy wash, chrome hidden
const DIMMED: Record<string, number> = { welcome: 0.2, title: 0.15 };

const ShotView: React.FC<{ shot: Shot; mediaBase: string; filter: string }> = ({ shot, mediaBase, filter }) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [0, frames(shot.dur)], [0, 1], clamp);
  const moves: Record<string, string> = {
    zoomIn: `scale(${1.02 + p * 0.1})`, zoomOut: `scale(${1.12 - p * 0.1})`,
    panLeft: `scale(1.12) translateX(${(0.5 - p) * 7}%)`, panRight: `scale(1.12) translateX(${(p - 0.5) * 7}%)`,
  };
  const now = f / FPS, kf = shot.kf;
  const framing = `translate(${valueAt(kf?.x, now, shot.x ?? 0)}px, ${valueAt(kf?.y, now, shot.y ?? 0)}px) scale(${valueAt(kf?.scale, now, shot.scale ?? 1)}) rotate(${valueAt(kf?.rotate, now, shot.rotate ?? 0)}deg) ${moves[shot.move ?? ""] ?? ""}`;
  const style: React.CSSProperties = { width: "100%", height: "100%", objectFit: shot.fit ?? "cover", transform: framing, opacity: valueAt(kf?.opacity, now, shot.opacity ?? 1), filter: FILTERS[filter] ?? "none" };
  const picture = (node: React.ReactNode) => <AbsoluteFill data-shot={shot.id}>{node}</AbsoluteFill>;
  if (shot.kind === "image") return picture(<Img src={mediaBase + shot.src} style={style} />);
  const offset = shot.offset ?? 0;
  const speed = Math.max(0.25, Math.min(4, shot.speed ?? 1));
  const usable = frames(Math.max(0.4, ((shot.duration ?? shot.dur + 0.4) - offset - 0.07) / speed));
  const video = <OffthreadVideo muted src={mediaBase + shot.src} trimBefore={Math.round(offset * FPS)} playbackRate={speed} style={style} />;
  return picture(usable >= frames(shot.dur) ? video : <Loop durationInFrames={usable}>{video}</Loop>);
};

const GradeLayers: React.FC<{ scene: Scene }> = ({ scene }) => {
  const f = useCurrentFrame();
  const g = scene.grade;
  return (
    <>
      {gradeLayers(g).map((l, i) => <AbsoluteFill key={i} style={{ background: l.background, opacity: l.opacity, mixBlendMode: (l.blend as React.CSSProperties["mixBlendMode"]) ?? "normal" }} />)}
      {(g?.grain ?? 0) > 0 ? <AbsoluteFill style={{ backgroundImage: grainUri(), backgroundSize: "240px 240px", backgroundPosition: `${(f * 37) % 240}px ${(f * 91) % 240}px`, opacity: (g?.grain ?? 0) * 0.5, mixBlendMode: "overlay" }} /> : null}
    </>
  );
};

const Footage: React.FC<{ scene: Scene; project: Project; mediaBase: string }> = ({ scene, project, mediaBase }) => (
  <AbsoluteFill style={{ background: col(project, "bg"), overflow: "hidden" }}>
    {scene.shots.length && !project.tracks?.footage?.hidden ? (
      <>
        <AbsoluteFill style={{ filter: gradeFilter(scene.grade) }}>
          {scene.shots.map((shot, i) => (
            <Sequence key={i} from={Math.round(shot.at * FPS)} durationInFrames={frames(shot.dur) + 1} premountFor={20}>
              <ShotView shot={shot} mediaBase={mediaBase} filter={scene.filter} />
            </Sequence>
          ))}
        </AbsoluteFill>
        {hasGrade(scene.grade) ? <GradeLayers scene={scene} /> : null}
      </>
    ) : (
      <>
        <AbsoluteFill style={{ backgroundImage: `linear-gradient(${alpha(col(project, "text"), 0.05)} 2px, transparent 2px), linear-gradient(90deg, ${alpha(col(project, "text"), 0.05)} 2px, transparent 2px)`, backgroundSize: "108px 108px" }} />
        <Particles color={col(project, "highlight")} />
      </>
    )}
    {scene.shots.length ? <AbsoluteFill style={{ background: col(project, "bg"), opacity: scene.dim }} /> : null}
  </AbsoluteFill>
);

/* ink behind the full-screen cards; the end card's wash starts early so CTA -> end card is never a crossfade */
const Wash: React.FC<{ overlays: Overlay[]; project: Project; moving: boolean }> = ({ overlays, project, moving }) => {
  const heavy = moving ? 0.8 : 1; // with footage, it keeps running underneath
  const t = useCurrentFrame() / FPS;
  let opacity = 0;
  for (const o of overlays) {
    const lead = o.type === "endCard" ? 0.3 : 0;
    const end = o.at + o.dur;
    if (t < o.at - lead || t >= end) continue;
    if (SOLID.has(o.type)) opacity = Math.max(opacity, heavy * interpolate(t, [o.at - lead, o.at - lead + 0.17], [0, 1], clamp));
    else if (DIMMED[o.type]) opacity = Math.max(opacity, DIMMED[o.type] * interpolate(t, [o.at, o.at + 0.25], [0, 1], clamp));
  }
  return <AbsoluteFill style={{ background: col(project, "bg"), opacity }} />;
};

const Captions: React.FC<{ scene: Scene; project: Project; top: number }> = ({ scene, project, top }) => {
  const t = useCurrentFrame() / FPS;
  const cfg = project.captions;
  if (cfg.style === "off" || scene.noCaptions || project.tracks?.captions?.hidden) return null;
  const page = pages(scene.words, scene.overlays, cfg.wordsPerPage).find((p) => t >= p.start && t < p.end);
  if (!page) return null;
  const enter = interpolate(t, [page.start, page.start + 0.12], [0, 1], { ...clamp, easing: EASE });
  let active = page.words[0].i;
  page.words.forEach((w) => { if (t >= w.start) active = w.i; });
  const gone = new Set(scene.hideWords ?? []);
  const shown = page.words.filter((w) => !gone.has(w.i));
  if (!shown.length) return null;
  return (
    <div style={{ position: "absolute", top, left: 72, right: 72, height: 260, display: "flex", flexWrap: "wrap", justifyContent: "center", alignContent: "center", columnGap: 18, opacity: enter, transform: `translateY(${(1 - enter) * 14}px)` }}>
      {shown.map((w) => {
        const on = w.i === active;
        return (
          <span key={w.i} style={{ fontSize: cfg.size, fontWeight: 700, lineHeight: 1.36, padding: "0 6px", borderRadius: 14,
            ...wordStyle(cfg, on, col(project, "text"), col(project, "highlight"), col(project, "bg")) }}>
            {w.text}
          </span>
        );
      })}
    </div>
  );
};

const SceneView: React.FC<{ scene: Scene; project: Project; mediaBase: string }> = ({ scene, project, mediaBase }) => {
  const st = stageOf(project);
  const f = useCurrentFrame();
  const t = interpolate(f, [0, 8], [0, 1], { ...clamp, easing: EASE });
  const kind = scene.transition;
  const tr: React.CSSProperties = kind === "fade" ? { opacity: 0.25 + t * 0.75 }
    : kind === "zoom" ? { transform: `scale(${1.18 - t * 0.18})` }
    : kind === "zoomIn" ? { transform: `scale(${0.82 + t * 0.18})`, opacity: 0.4 + t * 0.6 }
    : kind === "slide" ? { transform: `translateX(${(1 - t) * 100}%)` }
    : kind === "slideLeft" ? { transform: `translateX(${-(1 - t) * 100}%)` }
    : kind === "slideUp" ? { transform: `translateY(${(1 - t) * 100}%)` }
    : kind === "slideDown" ? { transform: `translateY(${-(1 - t) * 100}%)` }
    : kind === "blur" ? { filter: `blur(${(1 - t) * 26}px)`, opacity: 0.4 + t * 0.6 }
    : kind === "spin" ? { transform: `rotate(${(1 - t) * -12}deg) scale(${0.85 + t * 0.15})`, opacity: 0.3 + t * 0.7 }
    : kind === "glitch" ? { transform: `translateX(${f < 8 ? Math.sin(f * 7) * (8 - f) * 6 : 0}px)`, filter: f < 8 ? `hue-rotate(${(8 - f) * 40}deg) saturate(${1 + (8 - f) / 4})` : undefined }
    : {};
  const sec = f / FPS;
  // the welcome, call-to-action and end cards carry their own large logo, so the corner one steps aside
  const bigLogo = scene.overlays.some((o) => LOGO_CARDS.has(o.type) && sec >= o.at - 0.1 && sec <= o.at + o.dur + 0.1);
  const covered = scene.overlays.some((o) => SOLID.has(o.type) && sec >= o.at - 0.1);
  return (
    <AbsoluteFill style={tr}>
      <Footage scene={scene} project={project} mediaBase={mediaBase} />
      <Wash overlays={scene.overlays} project={project} moving={scene.shots.length > 0} />
      {/* graphics and captions live on a 1080x1920 stage that is scaled and centred for other sizes */}
      <div style={{ position: "absolute", left: 0, top: 0, width: 1080, height: 1920, transformOrigin: "0 0", transform: st.vertical ? "none" : `translate(${st.ox}px, ${st.oy}px) scale(${st.s})` }}>
        {!project.tracks?.graphics?.hidden && scene.overlays.map((o) => {
          const def = OVERLAYS[o.type];
          if (!def) return null;
          // the logo cards own the screen: any other graphic ends where one starts and none starts underneath it
          let dur = o.dur;
          if (!LOGO_CARDS.has(o.type)) {
            for (const k of scene.overlays) {
              if (!LOGO_CARDS.has(k.type)) continue;
              if (o.at >= k.at - 0.05 && o.at < k.at + k.dur) dur = 0;
              else if (k.at > o.at && k.at < o.at + dur) dur = Math.min(dur, k.at - o.at);
            }
          }
          if (dur <= 0.04) return null;
          return (
            <Sequence key={o.id} from={Math.round(o.at * FPS)} durationInFrames={frames(dur)} layout="none">
              <Layer o={o} def={def} project={project} mediaBase={mediaBase} frames={frames(dur)} />
            </Sequence>
          );
        })}
        <Captions scene={scene} project={project} top={project.captions.y} />
      </div>
      {!covered && (
        <>
          {(scene.chip || project.seriesTag) && !project.hide?.chip ? (
            <div style={{ position: "absolute", top: st.vertical ? 96 : 40, left: st.vertical ? 72 : 56, color: col(project, "highlight"), border: `2px solid ${col(project, "highlight")}`, background: alpha(col(project, "bg"), 0.72), borderRadius: 999, padding: "8px 28px", fontSize: 29, fontWeight: 500 }}>
              {scene.chip || project.seriesTag}
            </div>
          ) : null}
          {project.hide?.logo || bigLogo ? null : <div style={{ position: "absolute", top: st.vertical ? 100 : 36, right: st.vertical ? 72 : 56, filter: "drop-shadow(0 2px 10px var(--oe-glow))" }}>
            <Mark project={project} mediaBase={mediaBase} width={st.vertical ? 112 : 96} color={col(project, "text")} still corner />
          </div>}
          {scene.source && !project.hide?.source ? <div style={{ position: "absolute", ...(st.vertical ? { top: 1720 } : { bottom: 28 }), left: 72, right: 72, textAlign: "center", fontSize: 24, color: col(project, "muted") }}>Source: {scene.source}</div> : null}
        </>
      )}
    </AbsoluteFill>
  );
};

const Flash: React.FC = () => {
  const f = useCurrentFrame();
  return <AbsoluteFill style={{ background: "#fff", opacity: interpolate(f, [0, 3, 9], [0, 0.9, 0], clamp) }} />;
};

/* a panel in the highlight colour sweeps across the cut */
const Wipe: React.FC<{ project: Project }> = ({ project }) => {
  const f = useCurrentFrame();
  const x = interpolate(f, [0, 7, 14], [-100, 0, 100], { ...clamp, easing: EASE });
  return <AbsoluteFill style={{ background: col(project, "highlight"), transform: `translateX(${x}%)` }} />;
};

/* the thin line along the edge that shows how far the video has played: colour, thickness, edge and style are the person's */
const ProgressLine: React.FC<{ project: Project; f: number; total: number; starts: number[] }> = ({ project, f, total, starts }) => {
  const b = project.bar ?? {};
  const h = Math.max(2, Math.min(40, b.height ?? 7)), color = b.color || col(project, "accent"), style = b.style ?? "line";
  const common: React.CSSProperties = { position: "absolute", left: 0, ...(b.pos === "bottom" ? { bottom: 0 } : { top: 0 }), opacity: b.opacity ?? 1, filter: b.glow ? `drop-shadow(0 0 ${b.glow}px ${color})` : undefined };
  const pct = (f / Math.max(1, total - 1)) * 100, r = b.round ? h : 0;
  if (style === "line") return <div style={{ ...common, height: h, width: `${pct}%`, background: color, borderRadius: r }} />;
  const n = starts.length, gap = Math.max(4, h);
  return (
    <div style={{ ...common, width: "100%", height: h, display: "flex", gap }}>
      {starts.map((st, i) => {
        const end = i + 1 < n ? starts[i + 1] : total, fill = Math.max(0, Math.min(1, (f - st) / Math.max(1, end - st)));
        return style === "dots"
          ? <div key={i} style={{ flex: 1, display: "flex", justifyContent: "center" }}><div style={{ width: h * 2, height: h * 2, borderRadius: 999, background: fill >= 1 ? color : fill > 0 ? color : "rgba(255,255,255,0.25)", opacity: fill > 0 ? 1 : 0.7, transform: `scale(${0.7 + fill * 0.3})` }} /></div>
          : <div key={i} style={{ flex: end - st, background: "rgba(255,255,255,0.22)", borderRadius: r, overflow: "hidden" }}><div style={{ width: `${fill * 100}%`, height: "100%", background: color }} /></div>;
      })}
    </div>
  );
};

const Video: React.FC<ReelProps> = ({ project, mediaBase }) => {
  const f = useCurrentFrame();
  const total = totalFrames(project);
  const a = project.audio;
  let from = 0;
  const starts = project.scenes.map((s) => { const at = from; from += frames(s.duration); return at; });
  return (
    <AbsoluteFill style={{ background: col(project, "bg"), fontFamily: "Poppins, sans-serif", overflow: "hidden", ["--oe-glow" as any]: isLight(col(project, "bg")) ? "rgba(255,255,255,0.92)" : "rgba(4,9,20,0.92)" }}>
      {project.scenes.map((s, i) => (
        <Sequence key={s.id} from={starts[i]} durationInFrames={frames(s.duration)} premountFor={30}>
          <SceneView scene={s} project={project} mediaBase={mediaBase} />
          {project.tracks?.voice?.muted ? null : <Sequence from={Math.round(s.voiceAt * FPS)} layout="none"><Audio src={mediaBase + (s.voiceFx || s.voice)} volume={Math.min(1, s.voiceGain ?? 1)} /></Sequence>}
        </Sequence>
      ))}
      {project.scenes.map((s, i) => (i && s.transition === "wipe" ? <Sequence key={"w" + s.id} from={starts[i] - 7} durationInFrames={15}><Wipe project={project} /></Sequence> : i && s.transition === "flash" ? <Sequence key={"w" + s.id} from={starts[i] - 3} durationInFrames={10}><Flash /></Sequence> : null))}
      {project.hide?.progress ? null : <ProgressLine project={project} f={f} total={total} starts={starts} />}
      {a.bed && !project.tracks?.music?.muted ? <Audio src={mediaBase + a.bed} volume={a.musicVolume} /> : null}
      {a.sfx && a.sfxFile && !project.tracks?.sfx?.muted ? <Audio src={mediaBase + a.sfxFile} volume={a.sfxVolume} /> : null}
    </AbsoluteFill>
  );
};

export const Reel: React.FC<ReelProps> = (props) => <Video {...props} />;
