/* The motion-scene engine. A scene is plain data (see motionPresets.ts and backend/motionspec.py): a background, a list
   of layers and a few effects. Everything is a function of the frame number, so the preview and the export match.
   Nothing here runs code from the data: unknown kinds and bad numbers are skipped or clamped. */
import React from "react";
import { random, useCurrentFrame } from "remotion";
import { Center, Kicker, P } from "./common";
import { PRESETS, PRESET_COLORS, Spec } from "./motionPresets";
import { SHADOW, col, fit, useEnter, rise } from "./theme";
import type { Project } from "./types";

const FPS = 30;
const W = 1080, H = 1920;
export const num = (v: any, d: number, lo = -1e5, hi = 1e5) => { const n = typeof v === "number" ? v : parseFloat(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const mod = (a: number, b: number) => ((a % b) + b) % b;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const EASES: Record<string, (t: number) => number> = {
  linear: (t) => t, out: (t) => 1 - Math.pow(1 - t, 3), in: (t) => t * t * t, inout: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
};
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const colour = (p: Project, v: any, fb: string): string => {
  const s = String(v ?? "");
  if (HEX.test(s)) return s;
  if (["highlight", "primary", "accent", "peri", "muted", "text", "bg", "panel"].includes(s)) return col(p, s);
  return fb;
};

/* an animated number: a plain value, a {from,to,start,dur,ease,repeat} object, or a list of [seconds, value] pairs */
const track = (a: any, base: number, t: number): number => {
  if (a == null) return base;
  if (typeof a === "number") return a;
  if (Array.isArray(a)) {
    const pts = a.filter((k) => Array.isArray(k) && k.length >= 2).map((k) => [num(k[0], 0), num(k[1], base)]).sort((x, y) => x[0] - y[0]);
    if (!pts.length) return base;
    if (t <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (t <= pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], EASES.inout((t - pts[i - 1][0]) / Math.max(1e-6, pts[i][0] - pts[i - 1][0])));
    return pts[pts.length - 1][1];
  }
  if (typeof a !== "object") return base;
  const from = num(a.from, base), to = num(a.to, base), start = num(a.start ?? a.delay, 0, 0, 600), dur = Math.max(0.05, num(a.dur, 1, 0.05, 600));
  const pause = num(a.pause, 0, 0, 600);
  let u = (t - start) / dur;
  if (u < 0) return from;
  if (a.repeat === "loop") u = mod(u, 1 + pause / dur), u = Math.min(1, u);
  else if (a.repeat === "pingpong") { u = mod(u, 2); u = u > 1 ? 2 - u : u; }
  else u = Math.min(1, u);
  return lerp(from, to, (EASES[a.ease] ?? EASES.inout)(u));
};

type Ctx = { t: number; f: number; project: Project; main: string; alt: string; key: string };
const prop = (L: any, k: string, base: number, c: Ctx) => track(L.anim?.[k], num(L[k], base), c.t);
const POINTS = (n: number) => Math.max(1, Math.min(900, Math.round(num(n, 60, 1, 900))));

/* ---- particles -------------------------------------------------------------------------------------------- */
const MODES: Record<string, any> = {
  snow: { dir: 95, speed: 90, size: [2, 7], shape: "circle", color: "#FFFFFF", sway: 28, op: [0.5, 1] },
  rain: { dir: 104, speed: 1000, size: [1, 2], shape: "streak", color: "#9CC8FF", op: [0.3, 0.7], len: 46 },
  embers: { dir: -90, speed: 120, size: [2, 6], shape: "circle", color: "#FF8A3D", sway: 40, op: [0.4, 1], twinkle: 1 },
  bubbles: { dir: -90, speed: 70, size: [8, 40], shape: "ring", color: "#9FE8FF", sway: 28, op: [0.3, 0.7] },
  confetti: { dir: 90, speed: 260, size: [10, 22], shape: "square", color: "multi", sway: 60, op: [0.85, 1], spin: 360 },
  fireflies: { dir: 0, speed: 0, size: [3, 7], shape: "circle", color: "#E8FF7A", wander: 70, op: [0.4, 1], twinkle: 1 },
  stars: { dir: 0, speed: 0, size: [1, 3.6], shape: "circle", color: "#FFFFFF", op: [0.25, 1], twinkle: 1 },
  dust: { dir: -25, speed: 20, size: [1, 3.5], shape: "circle", color: "#FFE9C2", sway: 20, op: [0.1, 0.45] },
  leaves: { dir: 75, speed: 120, size: [14, 26], shape: "leaf", color: "multi", sway: 90, op: [0.8, 1], spin: 240 },
  sparks: { dir: -90, speed: 500, size: [2, 4], shape: "streak", color: "#FFC24A", op: [0.5, 1], len: 24 },
  sparkle: { dir: 0, speed: 0, size: [6, 20], shape: "star", color: "#FFE9A8", op: [0.2, 1], twinkle: 1 },
  matrix: { dir: 90, speed: 420, size: [26, 30], shape: "char", color: "#3DDC7A", op: [0.2, 1] },
};
const MULTI = ["#F4B63F", "#FF6B5E", "#3DDC97", "#8E9BFF", "#6FD3FF", "#FF8FD0"];
const LEAF = ["#E0833B", "#C9562B", "#E9B44C", "#9C4A1A"];
const CHARS = "01{}<>/=+*#$%&|;:ABCDEFXYZ";

const Particles: React.FC<{ L: any; c: Ctx }> = ({ L, c }) => {
  const m = { ...(MODES[L.mode] ?? MODES.dust), ...Object.fromEntries(Object.entries(L).filter(([k, v]) => v !== undefined && ["dir", "speed", "shape", "sway", "len", "twinkle", "wander"].includes(k))) };
  const size = Array.isArray(L.size) ? [num(L.size[0], 2, 0.5, 400), num(L.size[1], num(L.size[0], 2, 0.5, 400), 0.5, 400)] : m.size;
  const R = { x: num(L.region?.x, 0, -1000, 3000), y: num(L.region?.y, 0, -1000, 3000), w: num(L.region?.w, W, 10, 4000), h: num(L.region?.h, H, 10, 4000) };
  const n = POINTS(L.count ?? 80);
  const base = colour(c.project, L.color, m.color === "multi" ? "" : m.color);
  const palette = Array.isArray(L.colors) && L.colors.length ? L.colors.map((x: any) => colour(c.project, x, "#FFFFFF")) : m.color === "multi" && !base ? (L.mode === "leaves" ? LEAF : MULTI) : [base];
  const ang = (num(L.dir, m.dir, -360, 360) * Math.PI) / 180;
  const spd = num(L.speed, m.speed, 0, 4000) * num(L.rate, 1, 0, 8);
  const wind = num(L.wind, 0, -600, 600);
  const t = c.t, op = num(L.opacity, 1, 0, 1);
  const out: React.ReactNode[] = [];
  if (L.mode === "matrix") {
    const sz = size[0], rows = 14;
    for (let i = 0; i < n; i++) {
      const x = R.x + ((i + 0.5) / n) * R.w, v = spd * (0.5 + random(`${c.key}v${i}`)), head = mod(random(`${c.key}h${i}`) * (R.h + rows * sz) + v * t, R.h + rows * sz);
      for (let k = 0; k < rows; k++) {
        const y = R.y + head - k * sz;
        if (y < R.y - sz || y > R.y + R.h) continue;
        const ch = CHARS[Math.floor(random(`${c.key}c${i}-${k}-${Math.floor(t * 7 + k)}`) * CHARS.length)];
        out.push(<text key={`${i}-${k}`} x={x} y={y} fontSize={sz} fontFamily="monospace" textAnchor="middle" fill={k === 0 ? "#E6FFEE" : palette[0]} opacity={op * (k === 0 ? 1 : Math.max(0, 1 - k / rows) * 0.8)}>{ch}</text>);
      }
    }
    return <>{out}</>;
  }
  for (let i = 0; i < n; i++) {
    const a = random(`${c.key}a${i}`), b = random(`${c.key}b${i}`), s = random(`${c.key}s${i}`), d = random(`${c.key}d${i}`), e = random(`${c.key}e${i}`);
    const v = spd * (0.55 + s * 0.9);
    let x = a * R.w + Math.cos(ang) * v * t + wind * t, y = b * R.h + Math.sin(ang) * v * t;
    if (m.sway) x += m.sway * Math.sin(t * (0.6 + d) + i) * (0.4 + s);
    if (m.wander) { x += m.wander * Math.sin(t * (0.3 + d * 0.5) + i * 3); y += m.wander * Math.cos(t * (0.25 + e * 0.5) + i * 5); }
    const px = R.x + mod(x, R.w), py = R.y + mod(y, R.h);
    const r = lerp(size[0], size[1], s * s);
    let o = op * lerp(m.op[0], m.op[1], e);
    if (m.twinkle) o *= 0.45 + 0.55 * Math.sin(t * (1.5 + d * 3.5) + i * 7);
    const fill = palette[i % palette.length];
    const key = i;
    switch (m.shape) {
      case "streak": { const len = num(L.len, m.len ?? 30, 2, 400) * (0.6 + s * 0.8); out.push(<line key={key} x1={px} y1={py} x2={px - Math.cos(ang) * len} y2={py - Math.sin(ang) * len} stroke={fill} strokeWidth={r} strokeLinecap="round" opacity={o} />); break; }
      case "square": out.push(<rect key={key} x={-r / 2} y={-r * 0.3} width={r} height={r * 0.6} fill={fill} opacity={o} transform={`translate(${px} ${py}) rotate(${t * (m.spin ?? 200) * (0.4 + d) + i * 40}) scale(1 ${Math.abs(Math.cos(t * 3 + i))})`} />); break;
      case "ring": out.push(<circle key={key} cx={px} cy={py} r={r} fill="none" stroke={fill} strokeWidth={Math.max(1.5, r * 0.06)} opacity={o} />); break;
      case "star": out.push(<path key={key} d={`M0 ${-r} Q0 0 ${r} 0 Q0 0 0 ${r} Q0 0 ${-r} 0 Q0 0 0 ${-r}Z`} fill={fill} opacity={o} transform={`translate(${px} ${py}) rotate(${t * 20 * (d - 0.5) * 4})`} />); break;
      case "leaf": out.push(<path key={key} d={`M0 ${-r} Q${r * 0.8} 0 0 ${r} Q${-r * 0.8} 0 0 ${-r}Z`} fill={fill} opacity={o} transform={`translate(${px} ${py}) rotate(${t * (m.spin ?? 200) * (0.3 + d) + i * 50})`} />); break;
      default: out.push(<circle key={key} cx={px} cy={py} r={r} fill={fill} opacity={o} />);
    }
  }
  return <>{out}</>;
};

/* ---- the big objects -------------------------------------------------------------------------------------- */
const hot = (u: number, a: string, b: string) => (u < 0.5 ? a : b);

const BlackHole: React.FC<{ L: any; c: Ctx }> = ({ L, c }) => {
  const x = prop(L, "x", 540, c), y = prop(L, "y", 880, c), r = prop(L, "r", 150, c), tilt = num(L.tilt, 0.28, 0.05, 1);
  const [c1, c2] = [colour(c.project, L.colors?.[0], "#FFB347"), colour(c.project, L.colors?.[1], "#FF5C2B")];
  const spin = num(L.spin, 0.2, -3, 3), n = Math.round(num(L.rays, 320, 40, 700));
  const outer = r * 3.4;
  const dots: React.ReactNode[] = [], arch: React.ReactNode[] = [];
  for (let i = 0; i < n; i++) {
    const u = random(`${c.key}u${i}`), rad = r * 1.55 + (outer - r * 1.55) * u * u, w = spin * 2 * Math.PI * Math.pow(r * 2.2 / rad, 1.5);
    const th = random(`${c.key}t${i}`) * Math.PI * 2 + w * c.t;
    const px = Math.cos(th) * rad, py = Math.sin(th) * rad * tilt;
    const toward = -Math.cos(th + Math.PI / 2 * Math.sign(spin || 1)); // the side coming at us is brighter
    const o = (0.25 + 0.75 * (1 - u)) * (0.55 + 0.45 * toward);
    const behind = py < 0;
    const dot = <circle key={i} cx={px} cy={py} r={1.2 + (1 - u) * 2.6} fill={u < 0.35 ? "#FFF3D6" : u < 0.65 ? c1 : c2} opacity={Math.max(0.05, Math.min(1, o))} />;
    (behind ? dots : dots).push(dot);
    // the far side of the disk is bent over and under the hole: the lensed image
    if (behind && rad < r * 2.6) arch.push(<circle key={"a" + i} cx={px * 0.52} cy={-Math.sqrt(Math.max(0, (rad * 0.62) ** 2 - (px * 0.52) ** 2)) * 1.0 - r * 0.15} r={1.1 + (1 - u) * 2.2} fill={u < 0.5 ? "#FFF3D6" : c1} opacity={Math.max(0.05, Math.min(1, o))} />);
  }
  const glow = num(L.glow, 12, 0, 60);
  return (
    <g transform={`translate(${x} ${y})`} style={{ filter: glow ? `drop-shadow(0 0 ${glow}px ${c2})` : undefined }}>
      <circle r={outer} fill={`url(#bh${c.key})`} opacity={0.55} />
      <defs><radialGradient id={`bh${c.key}`}><stop offset="0.25" stopColor={c2} stopOpacity={0.5} /><stop offset="0.6" stopColor={c2} stopOpacity={0.12} /><stop offset="1" stopColor={c2} stopOpacity={0} /></radialGradient></defs>
      <defs>
        <linearGradient id={`bd${c.key}`} x1="-1" y1="0" x2="1" y2="0" gradientUnits="userSpaceOnUse" gradientTransform={`scale(${outer} 1)`}>
          <stop offset="0" stopColor={c2} stopOpacity={0.25} /><stop offset="0.5" stopColor={c1} stopOpacity={0.7} /><stop offset="1" stopColor="#FFF3D6" stopOpacity={1} />
        </linearGradient>
        <filter id={`bf${c.key}`} filterUnits="userSpaceOnUse" x={-outer * 1.3} y={-outer * 0.8} width={outer * 2.6} height={outer * 1.6}><feGaussianBlur stdDeviation={r * 0.045} /></filter>
        <filter id={`bg${c.key}`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation={r * 0.09} /></filter>
      </defs>
      {/* the disk seen edge-on: bright bands, the side turning toward us glows more */}
      <g filter={`url(#bf${c.key})`}>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((k) => <ellipse key={k} rx={r * (1.7 + k * 0.22)} ry={r * (1.7 + k * 0.22) * tilt} fill="none" stroke={`url(#bd${c.key})`} strokeWidth={r * 0.16} opacity={0.85 - k * 0.09} />)}
      </g>
      {dots}{arch}
      {/* light from the back of the disk, bent over the top and under the bottom of the hole */}
      <circle r={r * 1.22} fill="none" stroke={`url(#bd${c.key})`} strokeWidth={r * 0.3} opacity={0.75} filter={`url(#bg${c.key})`} />
      <circle r={r * 1.1} fill="none" stroke="#FFF3D6" strokeWidth={r * 0.03} opacity={0.9} />
      <circle r={r} fill="#000" />
    </g>
  );
};

const Galaxy: React.FC<{ L: any; c: Ctx }> = ({ L, c }) => {
  const x = prop(L, "x", 540, c), y = prop(L, "y", 880, c), r = prop(L, "r", 420, c), arms = Math.round(num(L.arms, 3, 1, 6)), n = POINTS(L.stars ?? 700);
  const tilt = num(L.tilt, 0.6, 0.15, 1), spin = num(L.spin, 0.03, -1, 1);
  const [c1, c2] = [colour(c.project, L.colors?.[0], "#FFD9A0"), colour(c.project, L.colors?.[1], "#7DA7FF")];
  const glow = num(L.glow, 6, 0, 40);
  const pts: React.ReactNode[] = [];
  for (let i = 0; i < n; i++) {
    const u = Math.pow(random(`${c.key}g${i}`), 0.7), arm = i % arms, spread = (random(`${c.key}p${i}`) - 0.5) * (0.55 + u * 0.5);
    const th = (arm / arms) * Math.PI * 2 + u * 5.2 + spread + spin * Math.PI * 2 * c.t * (1.2 - u * 0.7);
    const rad = u * r;
    pts.push(<circle key={i} cx={Math.cos(th) * rad} cy={Math.sin(th) * rad * tilt} r={0.8 + random(`${c.key}z${i}`) * 2.2 * (1.1 - u)} fill={u < 0.3 ? c1 : u < 0.65 ? "#FFFFFF" : c2} opacity={0.35 + 0.65 * (1 - u)} />);
  }
  return (
    <g transform={`translate(${x} ${y})`} style={{ filter: glow ? `drop-shadow(0 0 ${glow}px ${c2})` : undefined }}>
      <defs><radialGradient id={`gx${c.key}`}><stop offset="0" stopColor={c1} stopOpacity={0.95} /><stop offset="0.25" stopColor={c1} stopOpacity={0.35} /><stop offset="1" stopColor={c2} stopOpacity={0} /></radialGradient></defs>
      <ellipse rx={r * 0.6} ry={r * 0.6 * tilt} fill={`url(#gx${c.key})`} />
      {pts}
    </g>
  );
};

const Orbit: React.FC<{ L: any; c: Ctx }> = ({ L, c }) => {
  const x = prop(L, "x", 540, c), y = prop(L, "y", 880, c), tilt = num(L.tilt, 0.4, 0.05, 1), rot = num(L.rot, 0, -180, 180);
  const bodies = (Array.isArray(L.bodies) ? L.bodies : []).slice(0, 12);
  const ring = colour(c.project, L.ringColor, "#FFFFFF");
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      {L.rings !== false && bodies.map((b: any, i: number) => <ellipse key={"r" + i} rx={num(b.r, 200, 10, 1200)} ry={num(b.r, 200, 10, 1200) * tilt} fill="none" stroke={ring} strokeWidth={2} opacity={0.22} />)}
      {bodies.map((b: any, i: number) => {
        const r = num(b.r, 200, 10, 1200), sp = num(b.speed, 0.2, -4, 4), ph = num(b.phase, i * 0.17, 0, 1);
        const ph0 = (ph + sp * c.t) * Math.PI * 2, size = num(b.size, 10, 1, 120), color = colour(c.project, b.color, "#FFFFFF");
        const px = Math.cos(ph0) * r, py = Math.sin(ph0) * r * tilt;
        const trail = b.trail ? Array.from({ length: 16 }, (_, k) => { const a = ph0 - k * 0.07 * Math.sign(sp || 1); return <circle key={k} cx={Math.cos(a) * r} cy={Math.sin(a) * r * tilt} r={size * (1 - k / 18) * 0.7} fill={color} opacity={0.5 * (1 - k / 16)} />; }) : null;
        const moon = b.moon ? <circle cx={px + Math.cos(c.t * 4) * size * 2} cy={py + Math.sin(c.t * 4) * size * 1.2} r={size * 0.28} fill="#E8E8E8" /> : null;
        return (
          <g key={i}>
            {trail}
            <circle cx={px} cy={py} r={size} fill={color} style={{ filter: `drop-shadow(0 0 ${size * 0.8}px ${color})` }} />
            {moon}
            {b.label ? <text x={px} y={py - size - 12} textAnchor="middle" fontSize={26} fill={col(c.project, "text")} fontFamily="Poppins" transform={`rotate(${-rot} ${px} ${py})`}>{String(b.label).slice(0, 24)}</text> : null}
          </g>
        );
      })}
    </g>
  );
};

const Wave: React.FC<{ L: any; c: Ctx }> = ({ L, c }) => {
  const n = Math.round(num(L.layers, 3, 1, 10)), y0 = prop(L, "y", 900, c), amp = prop(L, "amp", 60, c), freq = num(L.freq, 1.5, 0.1, 12), sp = num(L.speed, 1, -8, 8), gap = num(L.gap, 30, 0, 300);
  const stroke = colour(c.project, L.stroke, "#6FD3FF"), sw = num(L.strokeW, 4, 0.5, 300), fill = L.fill ? colour(c.project, L.fill, stroke) : "none";
  return (
    <>
      {Array.from({ length: n }, (_, i) => {
        let d = "";
        for (let X = -20; X <= W + 20; X += 12) {
          const yy = y0 + i * gap + amp * Math.sin((X / W) * freq * Math.PI * 2 + c.t * sp + i * 0.7) + amp * 0.35 * Math.sin((X / W) * freq * 3.1 * Math.PI * 2 - c.t * sp * 0.6 + i);
          d += `${d ? "L" : "M"}${X} ${yy.toFixed(1)}`;
        }
        if (fill !== "none") d += `L${W + 20} ${H}L-20 ${H}Z`;
        return <path key={i} d={d} fill={fill} fillOpacity={0.25} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" opacity={1 - (i / n) * 0.55} />;
      })}
    </>
  );
};

const Net: React.FC<{ L: any; c: Ctx }> = ({ L, c }) => {
  const shape: number[] = (Array.isArray(L.shape) ? L.shape : [3, 5, 5, 2]).slice(0, 8).map((v: any) => Math.round(num(v, 4, 1, 12)));
  const w = num(L.w, 800, 100, 1080), h = num(L.h, 700, 100, 1600), cx = prop(L, "x", 540, c), cy = prop(L, "y", 880, c);
  const c1 = colour(c.project, L.color, "#3DDC97"), c2 = colour(c.project, L.color2, "#6FD3FF"), sp = num(L.speed, 1, 0, 8);
  const nodes = shape.map((k, li) => Array.from({ length: k }, (_, i) => ({ x: -w / 2 + (w * li) / Math.max(1, shape.length - 1), y: -h / 2 + (h * (i + 0.5)) / k })));
  const lines: React.ReactNode[] = [], pulses: React.ReactNode[] = [];
  nodes.forEach((layer, li) => {
    if (li === nodes.length - 1) return;
    layer.forEach((a, i) => nodes[li + 1].forEach((b, j) => {
      lines.push(<line key={`${li}-${i}-${j}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={c1} strokeWidth={1.4} opacity={0.2} />);
      const ph = mod(c.t * 0.7 * sp + random(`${c.key}n${li}${i}${j}`) * 3, 3);
      if (ph < 1 && random(`${c.key}q${li}${i}${j}`) < 0.35) pulses.push(<circle key={`p${li}-${i}-${j}`} cx={lerp(a.x, b.x, ph)} cy={lerp(a.y, b.y, ph)} r={6} fill={c2} opacity={Math.sin(ph * Math.PI)} />);
    }));
  });
  const glow = num(L.glow, 8, 0, 40);
  return (
    <g transform={`translate(${cx} ${cy})`} style={{ filter: glow ? `drop-shadow(0 0 ${glow}px ${c2})` : undefined }}>
      {lines}{pulses}
      {nodes.map((layer, li) => layer.map((n, i) => {
        const lit = 0.5 + 0.5 * Math.sin(c.t * 2 * sp - li * 0.9 + i);
        return <circle key={`${li}-${i}`} cx={n.x} cy={n.y} r={15} fill={col(c.project, "bg")} stroke={li % 2 ? c2 : c1} strokeWidth={4} opacity={0.6 + lit * 0.4} />;
      }))}
    </g>
  );
};

const Helix: React.FC<{ L: any; c: Ctx }> = ({ L, c }) => {
  const x = prop(L, "x", 540, c), y = prop(L, "y", 880, c), h = num(L.h, 1100, 100, 1800), w = num(L.w, 280, 40, 800), turns = num(L.turns, 3, 0.5, 8), rot = num(L.rot, 0, -90, 90);
  const c1 = colour(c.project, L.color, "#6FD3FF"), c2 = colour(c.project, L.color2, "#FF6B8E"), n = 46, glow = num(L.glow, 8, 0, 40);
  const phase = c.t * num(L.speed, 0.35, -4, 4) * Math.PI * 2;
  const pts = Array.from({ length: n }, (_, i) => { const u = i / (n - 1), a = u * turns * Math.PI * 2 + phase; return { y: -h / 2 + u * h, x1: Math.cos(a) * w / 2, z1: Math.sin(a), x2: -Math.cos(a) * w / 2, z2: -Math.sin(a) }; });
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot})`} style={{ filter: glow ? `drop-shadow(0 0 ${glow}px ${c1})` : undefined }}>
      {pts.map((p, i) => i % 2 === 0 && <line key={"r" + i} x1={p.x1} y1={p.y} x2={p.x2} y2={p.y} stroke="#FFFFFF" strokeWidth={3} opacity={0.35} />)}
      {pts.map((p, i) => (
        <g key={i}>
          <circle cx={p.x2} cy={p.y} r={9 + p.z2 * 4} fill={c2} opacity={0.5 + p.z2 * 0.5} />
          <circle cx={p.x1} cy={p.y} r={9 + p.z1 * 4} fill={c1} opacity={0.5 + p.z1 * 0.5} />
        </g>
      ))}
    </g>
  );
};

const Radar: React.FC<{ L: any; c: Ctx }> = ({ L, c }) => {
  const x = prop(L, "x", 540, c), y = prop(L, "y", 880, c), r = prop(L, "r", 420, c), color = colour(c.project, L.color, "#3DDC97"), sp = num(L.speed, 0.4, -4, 4), glow = num(L.glow, 10, 0, 40);
  const ang = mod(c.t * sp, 1) * 360;
  return (
    <g transform={`translate(${x} ${y})`} style={{ filter: glow ? `drop-shadow(0 0 ${glow}px ${color})` : undefined }}>
      {[0.25, 0.5, 0.75, 1].map((k) => <circle key={k} r={r * k} fill="none" stroke={color} strokeWidth={2} opacity={0.35} />)}
      <line x1={-r} x2={r} stroke={color} opacity={0.25} /><line y1={-r} y2={r} stroke={color} opacity={0.25} />
      <defs><linearGradient id={`rs${c.key}`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor={color} stopOpacity={0} /><stop offset="1" stopColor={color} stopOpacity={0.65} /></linearGradient></defs>
      <g transform={`rotate(${ang})`}><path d={`M0 0 L${r} 0 A${r} ${r} 0 0 0 ${r * Math.cos(-0.9)} ${r * Math.sin(-0.9)} Z`} fill={`url(#rs${c.key})`} /><line x2={r} stroke={color} strokeWidth={4} /></g>
      {Array.from({ length: 6 }, (_, i) => {
        const a = random(`${c.key}ra${i}`) * 360, d = r * (0.25 + random(`${c.key}rd${i}`) * 0.7), seen = mod(ang - a, 360) / 360;
        return <circle key={i} cx={Math.cos((a * Math.PI) / 180) * d} cy={Math.sin((a * Math.PI) / 180) * d} r={11} fill={color} opacity={Math.max(0, 1 - seen * 1.4)} />;
      })}
    </g>
  );
};

const Bolt: React.FC<{ L: any; c: Ctx }> = ({ L, c }) => {
  const color = colour(c.project, L.color, "#CFE6FF"), x = prop(L, "x", 540, c), y = prop(L, "y", 80, c), h = num(L.h, 1500, 200, 1900), rate = num(L.rate, 1, 0.2, 5), glow = num(L.glow, 16, 0, 60);
  const slot = Math.floor(c.t * rate * 1.6), local = mod(c.t * rate * 1.6, 1);
  const on = random(`${c.key}on${slot}`) > 0.15 && local < 0.35;
  const flash = on ? Math.max(0, 1 - local / 0.35) : 0;
  const paths: string[] = [];
  const branch = (sx: number, sy: number, len: number, seed: string, depth: number) => {
    let px = sx, py = sy, d = `M${px} ${py}`;
    const steps = Math.max(6, Math.round(len / 55));
    for (let i = 0; i < steps; i++) {
      px += (random(`${seed}x${i}`) - 0.5) * 130; py += len / steps; d += `L${px.toFixed(0)} ${py.toFixed(0)}`;
      if (depth < 2 && random(`${seed}b${i}`) > 0.82) branch(px, py, len * 0.4, `${seed}${i}`, depth + 1);
    }
    paths.push(d);
  };
  if (on) branch(x + (random(`${c.key}bx${slot}`) - 0.5) * 500, y, h, `${c.key}l${slot}`, 0);
  return (
    <>
      <rect width={W} height={H} fill={color} opacity={flash * 0.28} />
      {paths.map((d, i) => <path key={i} d={d} fill="none" stroke={color} strokeWidth={i ? 4 : 8} strokeLinejoin="round" opacity={flash} style={{ filter: `drop-shadow(0 0 ${glow}px ${color})` }} />)}
    </>
  );
};

const Fireworks: React.FC<{ L: any; c: Ctx }> = ({ L, c }) => {
  const n = Math.round(num(L.count, 5, 1, 10)), sp = num(L.speed, 1, 0.2, 4), glow = num(L.glow, 10, 0, 40), out: React.ReactNode[] = [];
  for (let b = 0; b < n; b++) {
    const period = 2.6 / sp, cycle = Math.floor((c.t + b * 0.55) / period), local = mod(c.t + b * 0.55, period) / period;
    const bx = 160 + random(`${c.key}fx${b}-${cycle}`) * 760, by = 320 + random(`${c.key}fy${b}-${cycle}`) * 700;
    const color = MULTI[Math.floor(random(`${c.key}fc${b}-${cycle}`) * MULTI.length)];
    if (local < 0.18) { out.push(<circle key={"u" + b} cx={bx} cy={lerp(1500, by, local / 0.18)} r={5} fill="#FFFFFF" opacity={0.9} />); continue; }
    const k = (local - 0.18) / 0.82, e = 1 - Math.pow(1 - k, 3);
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2 + random(`${c.key}fa${b}${i}`) * 0.2, d = (140 + random(`${c.key}fd${b}${i}`) * 210) * e;
      out.push(<circle key={`${b}-${i}`} cx={bx + Math.cos(a) * d} cy={by + Math.sin(a) * d + 160 * k * k} r={5 * (1 - k * 0.7)} fill={color} opacity={Math.max(0, 1 - k * k)} />);
    }
  }
  return <g style={{ filter: glow ? `drop-shadow(0 0 ${glow}px #fff)` : undefined }}>{out}</g>;
};

const Grid: React.FC<{ L: any; c: Ctx }> = ({ L, c }) => {
  const color = colour(c.project, L.color, "#FF4FD8"), y0 = num(L.y, 1000, 0, 1900), sp = num(L.speed, 0.6, -4, 4);
  if (L.mode === "dots") {
    const s = num(L.spacing, 70, 20, 300);
    const out: React.ReactNode[] = [];
    for (let gx = s / 2; gx < W; gx += s) for (let gy = s / 2; gy < H; gy += s) out.push(<circle key={`${gx}-${gy}`} cx={gx} cy={gy} r={2 + 2 * Math.sin(c.t * 2 * sp + gx * 0.01 + gy * 0.013)} fill={color} opacity={0.5} />);
    return <>{out}</>;
  }
  const lines: React.ReactNode[] = [], hz = y0;
  for (let i = 0; i < 18; i++) { const u = mod(i / 18 + c.t * 0.25 * sp, 1), y = hz + Math.pow(u, 2.2) * (H - hz); lines.push(<line key={"h" + i} x1={0} x2={W} y1={y} y2={y} stroke={color} strokeWidth={1 + u * 4} opacity={0.2 + u * 0.8} />); }
  for (let i = -14; i <= 14; i++) lines.push(<line key={"v" + i} x1={540 + i * 20} y1={hz} x2={540 + i * 190} y2={H} stroke={color} strokeWidth={2.5} opacity={0.7} />);
  return <>{lines}<rect y={hz} width={W} height={4} fill={color} opacity={0.6} /></>;
};

const Rays: React.FC<{ L: any; c: Ctx }> = ({ L, c }) => {
  const x = prop(L, "x", 540, c), y = prop(L, "y", 880, c), n = Math.round(num(L.n, 16, 3, 60)), r = num(L.r, 1200, 100, 3000), color = colour(c.project, L.color, "#FFE08A"), a0 = c.t * num(L.speed, 0.05, -2, 2) * 360;
  return (
    <g transform={`translate(${x} ${y}) rotate(${a0})`} opacity={num(L.opacity, 0.25, 0, 1)}>
      {Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, w = Math.PI / n * 0.5; return <path key={i} d={`M0 0 L${Math.cos(a - w) * r} ${Math.sin(a - w) * r} L${Math.cos(a + w) * r} ${Math.sin(a + w) * r}Z`} fill={color} opacity={0.5 + 0.5 * Math.sin(c.t * 1.4 + i)} />; })}
    </g>
  );
};

const Planet: React.FC<{ L: any; c: Ctx }> = ({ L, c }) => {
  const x = prop(L, "x", 540, c), y = prop(L, "y", 880, c), r = prop(L, "r", 200, c), color = colour(c.project, L.color, "#4FA3FF"), bands = Math.round(num(L.bands, 0, 0, 12)), glow = num(L.glow, 14, 0, 60);
  const spin = (c.t * num(L.spin, 0.04, -2, 2)) % 1;
  return (
    <g transform={`translate(${x} ${y})`} style={{ filter: glow ? `drop-shadow(0 0 ${glow}px ${color})` : undefined }}>
      <defs><clipPath id={`pc${c.key}`}><circle r={r} /></clipPath>
        <radialGradient id={`pg${c.key}`} cx="0.32" cy="0.3" r="0.9"><stop offset="0" stopColor="#fff" stopOpacity={0.35} /><stop offset="0.45" stopColor="#000" stopOpacity={0} /><stop offset="1" stopColor="#000" stopOpacity={0.75} /></radialGradient></defs>
      {L.ring && <ellipse rx={r * 1.9} ry={r * 0.45} fill="none" stroke="#E8D5B0" strokeWidth={r * 0.14} opacity={0.55} transform="rotate(-14)" />}
      <circle r={r} fill={color} />
      <g clipPath={`url(#pc${c.key})`}>{Array.from({ length: bands }, (_, i) => <rect key={i} x={-r + ((spin * r * 2 + i * 40) % (r * 2))} y={-r + (i * (r * 2)) / bands} width={r * 2} height={(r * 2) / bands / 2} fill="#000" opacity={0.14} />)}</g>
      <circle r={r} fill={`url(#pg${c.key})`} />
      {L.ring && <path d={`M${-r * 1.9} 0 A${r * 1.9} ${r * 0.45} 0 0 0 ${r * 1.9} 0`} fill="none" stroke="#E8D5B0" strokeWidth={r * 0.14} opacity={0.75} transform="rotate(-14)" />}
    </g>
  );
};

/* ---- plain shapes, paths and text ------------------------------------------------------------------------- */
const Shape: React.FC<{ L: any; c: Ctx }> = ({ L, c }) => {
  const x = prop(L, "x", 540, c), y = prop(L, "y", 880, c), r = prop(L, "r", 80, c), w = prop(L, "w", 160, c), h = prop(L, "h", 100, c);
  const fill = L.fill ? colour(c.project, L.fill, "#FFFFFF") : "none", stroke = L.stroke ? colour(c.project, L.stroke, "#FFFFFF") : "none", sw = num(L.strokeW, 4, 0, 200);
  const common = { fill, stroke, strokeWidth: sw };
  const sides = Math.round(num(L.sides, 5, 3, 12));
  const poly = (pts: [number, number][]) => pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("") + "Z";
  switch (L.shape) {
    case "rect": return <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={num(L.radius, 0, 0, 200)} {...common} />;
    case "ring": return <circle r={r} fill="none" stroke={stroke === "none" ? "#FFFFFF" : stroke} strokeWidth={sw || 4} />;
    case "line": return <line x1={-w / 2} x2={w / 2} stroke={stroke === "none" ? "#FFFFFF" : stroke} strokeWidth={sw || 4} strokeLinecap="round" />;
    case "triangle": return <path d={poly([[0, -r], [r * 0.87, r * 0.5], [-r * 0.87, r * 0.5]])} {...common} />;
    case "polygon": return <path d={poly(Array.from({ length: sides }, (_, i) => [Math.cos((i / sides) * Math.PI * 2 - Math.PI / 2) * r, Math.sin((i / sides) * Math.PI * 2 - Math.PI / 2) * r]))} {...common} />;
    case "star": return <path d={poly(Array.from({ length: sides * 2 }, (_, i) => { const k = i % 2 ? r * 0.45 : r; const a = (i / (sides * 2)) * Math.PI * 2 - Math.PI / 2; return [Math.cos(a) * k, Math.sin(a) * k] as [number, number]; }))} {...common} />;
    case "arrow": return <path d={`M${-w / 2} ${-h * 0.18} L${w * 0.15} ${-h * 0.18} L${w * 0.15} ${-h / 2} L${w / 2} 0 L${w * 0.15} ${h / 2} L${w * 0.15} ${h * 0.18} L${-w / 2} ${h * 0.18}Z`} {...common} />;
    default: return <circle r={r} {...common} />;
  }
};
const PATH_OK = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]+$/;

const Layer: React.FC<{ L: any; c: Ctx; i: number }> = ({ L, c, i }) => {
  if (!L || typeof L !== "object") return null;
  const cc = { ...c, key: `${c.key}${i}` };
  const kind = String(L.kind ?? "");
  const placed = ["shape", "text"].includes(kind);
  const x = prop(L, "x", 540, c), y = prop(L, "y", 880, c);
  const sc = track(L.anim?.scale, num(L.scale, 1, 0.01, 40), c.t), rot = track(L.anim?.rotate, num(L.rotate, 0, -3600, 3600), c.t);
  const opac = track(L.anim?.opacity, num(L.opacity, 1, 0, 1), c.t);
  const glow = num(L.glow, 0, 0, 80), blur = num(L.blur, 0, 0, 80);
  const tint = colour(c.project, L.stroke ?? L.fill ?? L.color, "#FFFFFF");
  const filter = [glow ? `drop-shadow(0 0 ${glow}px ${tint})` : "", blur ? `blur(${blur}px)` : ""].filter(Boolean).join(" ");
  let body: React.ReactNode = null;
  switch (kind) {
    case "particles": body = <Particles L={L} c={cc} />; break;
    case "blackhole": body = <BlackHole L={L} c={cc} />; break;
    case "galaxy": body = <Galaxy L={L} c={cc} />; break;
    case "orbit": body = <Orbit L={L} c={cc} />; break;
    case "wave": body = <Wave L={L} c={cc} />; break;
    case "network": body = <Net L={L} c={cc} />; break;
    case "helix": body = <Helix L={L} c={cc} />; break;
    case "radar": body = <Radar L={L} c={cc} />; break;
    case "bolt": body = <Bolt L={L} c={cc} />; break;
    case "fireworks": body = <Fireworks L={L} c={cc} />; break;
    case "grid": body = <Grid L={L} c={cc} />; break;
    case "rays": body = <Rays L={L} c={cc} />; break;
    case "planet": body = <Planet L={L} c={cc} />; break;
    case "shape": body = <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${sc})`}><Shape L={L} c={cc} /></g>; break;
    case "path": {
      const d = String(L.d ?? "");
      if (!PATH_OK.test(d) || d.length > 2000) return null;
      const dash = num(L.dash, 0, 0, 1), draw = track(L.anim?.draw, num(L.draw, 1, 0, 1), c.t), off = track(L.anim?.dashOffset, 0, c.t);
      const stroke = colour(c.project, L.stroke, "#FFFFFF");
      body = <path d={d} pathLength={1} fill={L.fill && L.fill !== "none" ? colour(c.project, L.fill, "#FFFFFF") : "none"} stroke={stroke} strokeWidth={num(L.strokeW, 5, 0, 100)} strokeLinecap="round" strokeLinejoin="round"
        strokeDasharray={dash ? `${dash} 1` : draw < 1 ? `${draw} 1` : undefined} strokeDashoffset={dash ? -off : undefined} transform={`translate(${x - 540} ${y - 880}) rotate(${rot} 540 880) scale(${sc})`} />;
      break;
    }
    case "text": body = <text x={0} y={0} fontSize={num(L.size, 80, 10, 400)} fontWeight={num(L.weight, 700, 100, 900)} fontFamily="Poppins" textAnchor="middle" fill={colour(c.project, L.color, col(c.project, "text"))} transform={`translate(${x} ${y}) rotate(${rot}) scale(${sc})`}>{String(L.text ?? "").slice(0, 80)}</text>; break;
    default: return null;
  }
  void placed;
  return <g opacity={opac} style={{ filter: filter || undefined }}>{body}</g>;
};

/* ---- one scene -------------------------------------------------------------------------------------------- */
export const resolve = (spec: Spec, project: Project): { bg: any; layers: any[]; fx: Record<string, number> } => {
  const id = String(spec?.preset ?? "");
  const pr = spec?.params ?? {};
  const [d1, d2] = PRESET_COLORS[id] ?? ["#FFFFFF", "#6FD3FF"];
  const base = PRESETS[id]?.({
    color: colour(project, pr.color, d1), color2: colour(project, pr.color2, d2),
    speed: num(pr.speed, 1, 0.1, 5), density: num(pr.density, 1, 0.1, 3), intensity: num(pr.intensity, 1, 0, 3),
  });
  const own = Array.isArray(spec?.layers) ? spec.layers.slice(0, 30) : [];
  return { bg: { ...(base?.bg ?? {}), ...(spec?.bg ?? {}) }, layers: [...(base?.layers ?? []), ...own], fx: { ...(base?.fx ?? {}), ...(spec?.fx ?? {}) } };
};

export const MotionScene: React.FC<{ spec: Spec; project: Project; id: string; ambient?: boolean }> = ({ spec, project, id, ambient }) => {
  const f = useCurrentFrame();
  const { bg, layers, fx } = resolve(spec ?? {}, project);
  const c: Ctx = { t: f / FPS, f, project, main: "", alt: "", key: id.replace(/[^a-z0-9]/gi, "") || "m" };
  const glow = num(fx.glow, 0, 0, 60), blur = num(fx.blur, 0, 0, 40);
  const space = bg.type === "space", grad = bg.type === "gradient" && Array.isArray(bg.colors);
  const dim = num(bg.dim, ambient ? 0 : 0, 0, 0.95);
  const sceneFilter = [glow ? `drop-shadow(0 0 ${glow}px rgba(255,255,255,0.55))` : "", blur ? `blur(${blur}px)` : "", fx.brightness ? `brightness(${num(fx.brightness, 1, 0.3, 2)})` : "", fx.saturate ? `saturate(${num(fx.saturate, 1, 0, 3)})` : "", fx.hue ? `hue-rotate(${num(fx.hue, 0, -180, 180)}deg)` : ""].filter(Boolean).join(" ");
  return (
    <>
      {(space || grad) && <div style={{ position: "absolute", inset: 0, background: space ? "radial-gradient(ellipse at 50% 46%, #101a3a 0%, #060a1c 55%, #02030a 100%)" : `linear-gradient(180deg, ${colour(project, bg.colors[0], "#0B1426")}, ${colour(project, bg.colors[1] ?? bg.colors[0], "#16233A")})` }} />}
      {dim > 0 && !space && !grad && <div style={{ position: "absolute", inset: 0, background: `rgba(2,4,12,${dim})` }} />}
      <svg width={W} height={H} style={{ position: "absolute", inset: 0, filter: sceneFilter || undefined }}>
        {layers.map((L, i) => <Layer key={i} L={L} c={c} i={i} />)}
      </svg>
      {num(fx.vignette, 0, 0, 1) > 0 && <div style={{ position: "absolute", inset: 0, background: `radial-gradient(ellipse at 50% 46%, transparent 40%, rgba(0,0,0,${num(fx.vignette, 0, 0, 1)}) 100%)` }} />}
    </>
  );
};

const specOf = (o: P["o"]): Spec => {
  const s = o.props.spec;
  const spec: Spec = s && typeof s === "object" && !Array.isArray(s) ? { ...s } : {};
  if (!spec.preset && typeof o.props.preset === "string" && o.props.preset) spec.preset = o.props.preset;
  if (typeof o.props.color === "string" && o.props.color) spec.params = { ...(spec.params ?? {}), color: o.props.color };
  return spec;
};

/* the hero graphic: a scene with an optional title on top and a line of words below */
export const Motion: React.FC<P> = ({ o, project }) => {
  const p = useEnter(0, 14);
  const cap = String(o.props.caption ?? "");
  return (
    <>
      <MotionScene spec={specOf(o)} project={project} id={o.id} />
      <Kicker project={project} top={430}>{o.props.title}</Kicker>
      {cap ? <Center top={1330}><div style={{ fontSize: fit(cap, 70, 900), fontWeight: 700, color: col(project, "text"), lineHeight: 1.15, ...rise(p), textShadow: SHADOW }}>{cap}</div></Center> : null}
    </>
  );
};

/* the same scenes behind another graphic */
export const Ambient: React.FC<P> = ({ o, project }) => <MotionScene spec={specOf(o)} project={project} id={o.id} ambient />;

/* the full, editable version of a preset: every knob it has, so the JSON in the editor shows what can be changed */
export const sampleSpec = (preset: string): Spec => {
  const [color, color2] = PRESET_COLORS[preset] ?? ["#FFFFFF", "#6FD3FF"];
  return { preset, params: { color, color2, speed: 1, density: 1, intensity: 1 }, bg: {}, fx: {}, layers: [] };
};
