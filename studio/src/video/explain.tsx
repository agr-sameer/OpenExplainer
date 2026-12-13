/* Explainer graphics: pictures with frames and callouts, equations, function graphs, a world map and diagrams. */
import React, { useMemo } from "react";
import { Img, interpolate, random, useCurrentFrame } from "remotion";
import { Center, Kicker, P, items } from "./common";
import { isLand, parsePlaces } from "./geo";
import { EASE, SHADOW, alpha, clamp, col, countText, fit, rise, tone, useCount, useEnter } from "./theme";

/* ---- a picture --------------------------------------------------------------------------------------------- */
export const Picture: React.FC<P> = ({ o, project, mediaBase, frames }) => {
  const f = useCurrentFrame();
  const pr = o.props;
  const frame = String(pr.frame || "card");
  const src = String(pr.src || "");
  const url = /^(https?:|data:)/.test(src) ? src : src ? mediaBase + src : "";
  const t = Math.min(1, f / Math.max(30, frames));
  const enter = interpolate(f, [0, 16], [0, 1], { ...clamp, easing: EASE });
  const dims: Record<string, [number, number]> = { phone: [500, 1040], browser: [940, 640], card: [800, 960], polaroid: [760, 880], circle: [680, 680], none: [960, 1040] };
  const [w, h] = dims[frame] ?? dims.card;
  const top = Math.max(470, 900 - h / 2 - (pr.caption ? 40 : 0));
  const move = String(pr.motion || "zoom");
  const scale = move === "zoom" ? 1.02 + t * 0.12 : move === "pan" ? 1.18 : 1;
  const shift = move === "pan" ? (t - 0.5) * -90 : 0;
  const box = String(pr.focus || "").split(/[ ,]+/).map(Number);
  const hasBox = box.length === 4 && box.every((n) => Number.isFinite(n)) && box[2] > 0 && box[3] > 0;
  const radius = frame === "circle" ? w / 2 : frame === "phone" ? 70 : frame === "none" ? 18 : frame === "polaroid" ? 8 : 28;
  const bar = frame === "browser" ? 64 : 0;
  const pad = frame === "polaroid" ? 30 : frame === "phone" ? 18 : 0;
  const inner = { w: w - pad * 2, h: h - bar - pad * 2 - (frame === "polaroid" ? 90 : 0) };
  const ring = interpolate(f, [18, 34], [0, 1], { ...clamp, easing: EASE });
  return (
    <>
      <Kicker project={project} top={top - 80}>{pr.kicker}</Kicker>
      <div style={{ position: "absolute", left: (1080 - w) / 2, top, width: w, height: h, borderRadius: radius, background: frame === "polaroid" ? "#F7F3EA" : frame === "phone" ? "#0A0A0C" : alpha(col(project, "panel"), 0.9), border: frame === "none" ? "none" : `${frame === "phone" ? 10 : 2}px solid ${frame === "phone" ? "#1b1b20" : alpha(col(project, "text"), 0.14)}`, boxShadow: "0 30px 80px rgba(0,0,0,0.5)", overflow: "hidden", opacity: enter, transform: `translateY(${(1 - enter) * 50}px) scale(${0.96 + enter * 0.04}) rotate(${frame === "polaroid" ? -2.2 : 0}deg)`, boxSizing: "border-box" }}>
        {frame === "browser" && (
          <div style={{ height: bar, display: "flex", alignItems: "center", gap: 10, padding: "0 20px", background: alpha(col(project, "bg"), 0.7) }}>
            {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => <span key={c} style={{ width: 15, height: 15, borderRadius: 8, background: c }} />)}
            <span style={{ marginLeft: 16, flex: 1, height: 30, borderRadius: 15, background: alpha(col(project, "text"), 0.1) }} />
          </div>
        )}
        <div style={{ position: "relative", margin: pad, width: inner.w, height: inner.h, borderRadius: frame === "phone" ? 52 : frame === "circle" ? w / 2 : 0, overflow: "hidden", background: alpha(col(project, "bg"), 0.8) }}>
          {url ? <Img src={url} style={{ width: "100%", height: "100%", objectFit: frame === "none" ? "contain" : "cover", transform: `translateX(${shift}px) scale(${scale})` }} />
            : <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: col(project, "muted"), fontSize: 36 }}>Add an image</div>}
          {hasBox && (
            <>
              <div style={{ position: "absolute", left: `${box[0]}%`, top: `${box[1]}%`, width: `${box[2]}%`, height: `${box[3]}%`, border: `6px solid ${col(project, "highlight")}`, borderRadius: 18, boxShadow: `0 0 0 9999px rgba(0,0,0,${0.5 * ring}), 0 0 30px ${col(project, "highlight")}`, opacity: ring, transform: `scale(${1.25 - ring * 0.25})` }} />
              {pr.callout ? <div style={{ position: "absolute", left: `${Math.min(70, box[0])}%`, top: `${Math.min(88, box[1] + box[3] + 2)}%`, background: col(project, "highlight"), color: col(project, "bg"), fontWeight: 700, fontSize: 34, padding: "6px 22px", borderRadius: 999, opacity: ring, whiteSpace: "nowrap" }}>{pr.callout}</div> : null}
            </>
          )}
        </div>
        {frame === "polaroid" && pr.caption ? <div style={{ textAlign: "center", color: "#222", fontSize: 40, fontWeight: 600, marginTop: 14 }}>{pr.caption}</div> : null}
      </div>
      {pr.caption && frame !== "polaroid" ? <Center top={top + h + 36}><div style={{ fontSize: fit(pr.caption, 54, 900), fontWeight: 600, color: col(project, "text"), ...rise(enter) }}>{pr.caption}</div></Center> : null}
    </>
  );
};

/* ---- equations --------------------------------------------------------------------------------------------- */
export const Equation: React.FC<P> = ({ o, project }) => {
  const f = useCurrentFrame();
  const pr = o.props;
  const lines = String(pr.formula ?? "").split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 4);
  const longest = Math.max(4, ...lines.map((l) => l.length));
  const size = Math.max(54, Math.min(190, Math.floor(920 / (longest * 0.55))));
  const mark = String(pr.mark || "");
  const part = (line: string) => {
    if (!mark || !line.includes(mark)) return line;
    const [a, ...rest] = line.split(mark);
    return <>{a}<span style={{ color: col(project, "highlight"), borderBottom: `6px solid ${col(project, "highlight")}` }}>{mark}</span>{rest.join(mark)}</>;
  };
  const top = 820 - (lines.length * size * 1.3) / 2;
  return (
    <>
      <Kicker project={project} top={Math.max(470, top - 130)}>{pr.kicker}</Kicker>
      {lines.map((l, i) => {
        const p = interpolate(f, [8 + i * 16, 26 + i * 16], [0, 1], { ...clamp, easing: EASE });
        return <Center key={i} top={top + i * size * 1.3}><div style={{ fontFamily: '"Cambria Math","STIX Two Math","Times New Roman",Georgia,serif', fontStyle: "italic", fontSize: size, fontWeight: 500, color: col(project, "text"), ...rise(p, 30), letterSpacing: "0.02em" }}>{part(l)}</div></Center>;
      })}
      {pr.note ? <Center top={top + lines.length * size * 1.3 + 50}><div style={{ fontSize: 44, color: col(project, "muted"), opacity: interpolate(f, [26 + lines.length * 16, 40 + lines.length * 16], [0, 1], clamp) }}>{pr.note}</div></Center> : null}
    </>
  );
};

/* a small safe expression reader: numbers, x, pi, e, + - * / ^, brackets and a few functions. Nothing is evaluated as code. */
const FUNCS: Record<string, (v: number) => number> = { sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, sqrt: Math.sqrt, abs: Math.abs, ln: Math.log, log: Math.log10, exp: Math.exp, floor: Math.floor, ceil: Math.ceil, sign: Math.sign };
export const compile = (src: string): ((x: number) => number) | null => {
  const s = String(src).toLowerCase().replace(/\s+/g, "").replace(/²/g, "^2").replace(/³/g, "^3").replace(/π/g, "pi").replace(/\*\*/g, "^");
  if (!s || s.length > 120 || !/^[0-9a-z+\-*/^().,]+$/.test(s)) return null;
  const toks = s.match(/\d+\.?\d*|\.\d+|[a-z]+|[+\-*/^()]/g) ?? [];
  const spaced: string[] = [];
  toks.forEach((t, i) => {
    const prev = toks[i - 1];
    if (prev && (/^[\d.]/.test(prev) || prev === ")" || prev === "x" || prev === "pi" || prev === "e") && (/^[\d.]/.test(t) || t === "(" || /^[a-z]/.test(t))) spaced.push("*");
    spaced.push(t);
  });
  let i = 0;
  const peek = () => spaced[i];
  type N = (x: number) => number;
  const prim = (): N => {
    const t = spaced[i++];
    if (t === undefined) throw new Error("end");
    if (/^[\d.]/.test(t)) { const v = parseFloat(t); return () => v; }
    if (t === "(") { const e = expr(); if (spaced[i++] !== ")") throw new Error(")"); return e; }
    if (t === "-") { const e = pow(); return (x) => -e(x); }
    if (t === "+") return pow();
    if (t === "x") return (x) => x;
    if (t === "pi") return () => Math.PI;
    if (t === "e") return () => Math.E;
    if (FUNCS[t]) { if (spaced[i++] !== "(") throw new Error("("); const e = expr(); if (spaced[i++] !== ")") throw new Error(")"); const fn = FUNCS[t]; return (x) => fn(e(x)); }
    throw new Error("token " + t);
  };
  const pow = (): N => { const a = prim(); if (peek() === "^") { i++; const b = pow(); return (x) => Math.pow(a(x), b(x)); } return a; };
  const term = (): N => { let a = pow(); while (peek() === "*" || peek() === "/") { const op = spaced[i++], b = pow(), l = a; a = op === "*" ? (x) => l(x) * b(x) : (x) => l(x) / b(x); } return a; };
  const expr = (): N => { let a = term(); while (peek() === "+" || peek() === "-") { const op = spaced[i++], b = term(), l = a; a = op === "+" ? (x) => l(x) + b(x) : (x) => l(x) - b(x); } return a; };
  try { const fn = expr(); return i === spaced.length ? fn : null; } catch { return null; }
};

export const FunctionGraph: React.FC<P> = ({ o, project }) => {
  const f = useCurrentFrame();
  const p = useCount(8, 2);
  const pr = o.props;
  const fns = [pr.expr, pr.expr2].map((e) => (e ? compile(String(e)) : null));
  const x0 = Number.isFinite(Number(pr.xmin)) && pr.xmin !== "" && pr.xmin !== undefined ? Number(pr.xmin) : -6, x1 = Number.isFinite(Number(pr.xmax)) && pr.xmax !== "" && pr.xmax !== undefined ? Number(pr.xmax) : 6;
  const samples = (fn: ((x: number) => number) | null) => (fn ? Array.from({ length: 241 }, (_, i) => { const x = x0 + ((x1 - x0) * i) / 240; const y = fn(x); return [x, Number.isFinite(y) ? y : NaN] as [number, number]; }) : []);
  const curves = useMemo(() => fns.map(samples), [pr.expr, pr.expr2, x0, x1]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = curves.flat().map((c) => c[1]).filter((v) => Number.isFinite(v) && Math.abs(v) < 1e6);
  let y0 = pr.ymin !== undefined && pr.ymin !== "" ? Number(pr.ymin) : Math.min(...all, 0), y1 = pr.ymax !== undefined && pr.ymax !== "" ? Number(pr.ymax) : Math.max(...all, 1e-9);
  if (!Number.isFinite(y0) || !Number.isFinite(y1) || y0 === y1) { y0 = -1; y1 = 1; }
  const pad = (y1 - y0) * 0.08; if (pr.ymin === undefined || pr.ymin === "") y0 -= pad; if (pr.ymax === undefined || pr.ymax === "") y1 += pad;
  const L = 110, R = 970, T = 640, B = 1240;
  const X = (x: number) => L + ((x - x0) / (x1 - x0 || 1)) * (R - L), Y = (y: number) => B - ((y - y0) / (y1 - y0 || 1)) * (B - T);
  const text = col(project, "text");
  const cols = [col(project, "highlight"), col(project, "accent")];
  return (
    <>
      <Kicker project={project} top={500}>{pr.kicker}</Kicker>
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }} fontFamily="Poppins">
        <rect x={L} y={T} width={R - L} height={B - T} fill={alpha(col(project, "bg"), 0.55)} rx={18} />
        {[0, 1, 2, 3, 4].map((k) => <line key={k} x1={L} x2={R} y1={T + ((B - T) * k) / 4} y2={T + ((B - T) * k) / 4} stroke={alpha(text, 0.1)} strokeWidth={2} />)}
        {y0 < 0 && y1 > 0 && <line x1={L} x2={R} y1={Y(0)} y2={Y(0)} stroke={alpha(text, 0.5)} strokeWidth={3} />}
        {x0 < 0 && x1 > 0 && <line x1={X(0)} x2={X(0)} y1={T} y2={B} stroke={alpha(text, 0.5)} strokeWidth={3} />}
        {curves.map((pts, k) => {
          if (!pts.length) return null;
          const n = Math.max(2, Math.floor(pts.length * p));
          let d = "", pen = false;
          pts.slice(0, n).forEach(([x, y]) => { if (!Number.isFinite(y) || y < y0 - (y1 - y0) || y > y1 + (y1 - y0)) { pen = false; return; } d += `${pen ? "L" : "M"}${X(x).toFixed(1)} ${Math.max(T - 20, Math.min(B + 20, Y(y))).toFixed(1)}`; pen = true; });
          const last = pts[n - 1];
          return <g key={k}><path d={d} fill="none" stroke={cols[k]} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" style={{ filter: `drop-shadow(0 0 10px ${cols[k]})` }} />
            {last && Number.isFinite(last[1]) && <circle cx={X(last[0])} cy={Math.max(T, Math.min(B, Y(last[1])))} r={15} fill={cols[k]} />}</g>;
        })}
        <text x={L} y={B + 50} fill={col(project, "muted")} fontSize={28}>{+x0.toFixed(2)}</text><text x={R} y={B + 50} fill={col(project, "muted")} fontSize={28} textAnchor="end">{+x1.toFixed(2)}</text>
      </svg>
      <Center top={1330}>
        {[pr.expr, pr.expr2].map((e, k) => e ? <div key={k} style={{ fontSize: 56, fontWeight: 700, color: cols[k], fontFamily: '"Cambria Math","STIX Two Math",Georgia,serif', fontStyle: "italic" }}>y = {String(e)}</div> : null)}
        {pr.label ? <div style={{ fontSize: 38, color: text, marginTop: 10 }}>{pr.label}</div> : null}
      </Center>
    </>
  );
};

/* ---- a flat world map made of dots ---------------------------------------------------------------------- */
export const WorldMap: React.FC<P> = ({ o, project }) => {
  const f = useCurrentFrame();
  const p = useCount(8, 1.5);
  const pr = o.props;
  const places = useMemo(() => parsePlaces(pr.focus), [pr.focus]);
  const L = 40, W = 1000, LAT0 = 80, LAT1 = -58, H = (W * (LAT0 - LAT1)) / 360, T = 700;
  const X = (lon: number) => L + ((lon + 180) / 360) * W, Y = (lat: number) => T + ((LAT0 - lat) / (LAT0 - LAT1)) * H;
  const dots = useMemo(() => { let d = ""; for (let la = LAT0 - 1; la > LAT1; la -= 2.2) for (let lo = -179; lo < 180; lo += 2.2) if (isLand(la, lo)) d += `M${X(lo).toFixed(1)} ${Y(la).toFixed(1)}h0`; return d; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const accent = tone(project, pr.color, "highlight");
  const arcs = places.slice(1).map((pl, i) => [places[pl && pr.hub === "no" ? i : 0], pl] as const);
  const t = f / 30;
  return (
    <>
      <Kicker project={project} top={560}>{pr.kicker}</Kicker>
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }} fontFamily="Poppins" textAnchor="middle">
        <path d={dots} stroke={alpha(col(project, "text"), 0.38)} strokeWidth={7} strokeLinecap="round" fill="none" opacity={Math.min(1, p * 2)} />
        {arcs.map(([a, b], i) => {
          const x1 = X(a.lon), y1 = Y(a.lat), x2 = X(b.lon), y2 = Y(b.lat), mx = (x1 + x2) / 2, my = Math.min(y1, y2) - 60 - Math.abs(x2 - x1) * 0.18;
          const k = interpolate(f, [16 + i * 10, 46 + i * 10], [0, 1], { ...clamp, easing: EASE });
          return <path key={i} d={`M${x1} ${y1} Q${mx} ${my} ${x2} ${y2}`} fill="none" stroke={i % 2 ? col(project, "accent") : accent} strokeWidth={5} pathLength={1} strokeDasharray={`${k} 1`} strokeLinecap="round" style={{ filter: `drop-shadow(0 0 8px ${accent})` }} />;
        })}
        {places.map((pl, i) => {
          const k = interpolate(f, [8 + i * 6, 20 + i * 6], [0, 1], { ...clamp, easing: EASE }), r = ((t * 0.8 + i * 0.2) % 1);
          return <g key={i} opacity={k}><circle cx={X(pl.lon)} cy={Y(pl.lat)} r={10 + r * 34} fill="none" stroke={accent} strokeWidth={3} opacity={1 - r} /><circle cx={X(pl.lon)} cy={Y(pl.lat)} r={11} fill={accent} />
            {pl.name ? <text x={X(pl.lon)} y={Y(pl.lat) - 26} fill={col(project, "text")} fontSize={28} fontWeight={600} style={{ textShadow: SHADOW }} stroke={alpha(col(project, "bg"), 0.8)} strokeWidth={6} paintOrder="stroke">{pl.name}</text> : null}</g>;
        })}
      </svg>
      <Center top={1180}>
        {pr.value ? <div style={{ fontSize: fit(pr.value, 150), fontWeight: 700, color: col(project, "highlight") }}>{countText(pr.value, p)}</div> : null}
        <div style={{ fontSize: 42, color: col(project, "text") }}>{pr.label}</div>
      </Center>
    </>
  );
};

/* ---- diagrams: a cycle, a hub with spokes, stacked layers ------------------------------------------------- */
export const Diagram: React.FC<P> = ({ o, project }) => {
  const f = useCurrentFrame();
  const data = items(o).slice(0, 6);
  const layout = String(o.props.layout || "cycle");
  const tones = [col(project, "highlight"), col(project, "primary"), col(project, "peri"), col(project, "accent"), col(project, "muted"), col(project, "text")];
  const text = col(project, "text");
  const n = Math.max(1, data.length);
  const pop = (i: number) => interpolate(f, [6 + i * 9, 20 + i * 9], [0, 1], { ...clamp, easing: EASE });
  const cx = 540, cy = 900;
  const lbl = (d: { label: string; display?: string }, k: number, size: number) => (
    <div style={{ textAlign: "center", opacity: k, transform: `scale(${0.8 + 0.2 * k})` }}>
      <div style={{ fontSize: fit(d.label, size, 330), fontWeight: 700, color: col(project, "bg") }}>{d.label}</div>
      {d.display ? <div style={{ fontSize: Math.round(size * 0.5), color: col(project, "bg"), opacity: 0.85 }}>{d.display}</div> : null}
    </div>
  );
  let body: React.ReactNode;
  if (layout === "layers") {
    const h = Math.min(150, 760 / n);
    body = data.map((d, i) => {
      const k = pop(i), w = 360 + (i * 520) / Math.max(1, n - 1), y = 640 + i * (h + 10);
      return <div key={i} style={{ position: "absolute", left: 540 - (w / 2) * k, top: y, width: w * k, height: h, borderRadius: 20, background: tones[i % tones.length], display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", opacity: k }}>{lbl(d, 1, Math.min(52, h * 0.42))}</div>;
    });
  } else if (layout === "hub") {
    const [hub, ...spokes] = data, m = Math.max(1, spokes.length), R = 330;
    body = (
      <>
        <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
          {spokes.map((_, i) => { const a = (i / m) * Math.PI * 2 - Math.PI / 2, k = pop(i + 1); return <line key={i} x1={cx} y1={cy} x2={cx + Math.cos(a) * R * k} y2={cy + Math.sin(a) * R * k} stroke={tones[(i + 1) % tones.length]} strokeWidth={5} />; })}
        </svg>
        {spokes.map((d, i) => { const a = (i / m) * Math.PI * 2 - Math.PI / 2, k = pop(i + 1); return <div key={i} style={{ position: "absolute", left: cx + Math.cos(a) * R - 135, top: cy + Math.sin(a) * R - 70, width: 270, height: 140, borderRadius: 26, background: tones[(i + 1) % tones.length], display: "flex", alignItems: "center", justifyContent: "center", padding: 10, boxSizing: "border-box", opacity: k, transform: `scale(${0.6 + 0.4 * k})` }}>{lbl(d, 1, 42)}</div>; })}
        {hub && <div style={{ position: "absolute", left: cx - 150, top: cy - 150, width: 300, height: 300, borderRadius: 150, background: tones[0], display: "flex", alignItems: "center", justifyContent: "center", padding: 16, boxSizing: "border-box", opacity: pop(0), transform: `scale(${0.6 + 0.4 * pop(0)})`, boxShadow: `0 0 50px ${alpha(tones[0], 0.6)}` }}>{lbl(hub, 1, 50)}</div>}
      </>
    );
  } else {
    const R = 330, glow = (f / 30) * 0.5;
    body = (
      <>
        <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
          <circle cx={cx} cy={cy} r={R} fill="none" stroke={alpha(text, 0.18)} strokeWidth={6} />
          {data.map((_, i) => { const a0 = (i / n) * Math.PI * 2 - Math.PI / 2 + 0.34, a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2 - 0.34, k = pop(i); const e = (a: number) => [cx + Math.cos(a) * R, cy + Math.sin(a) * R]; const [x0, y0] = e(a0), [x1, y1] = e(a0 + (a1 - a0) * k); return <path key={i} d={`M${x0} ${y0} A${R} ${R} 0 0 1 ${x1} ${y1}`} fill="none" stroke={tones[i % tones.length]} strokeWidth={10} strokeLinecap="round" />; })}
          {(() => { const a = ((glow % 1) * Math.PI * 2) - Math.PI / 2; return <circle cx={cx + Math.cos(a) * R} cy={cy + Math.sin(a) * R} r={14} fill="#fff" style={{ filter: "drop-shadow(0 0 12px #fff)" }} />; })()}
        </svg>
        {data.map((d, i) => { const a = ((i + 0.5) / n) * Math.PI * 2 - Math.PI / 2, k = pop(i); return <div key={i} style={{ position: "absolute", left: cx + Math.cos(a) * R - 135, top: cy + Math.sin(a) * R - 66, width: 270, height: 132, borderRadius: 26, background: tones[i % tones.length], display: "flex", alignItems: "center", justifyContent: "center", padding: 10, boxSizing: "border-box", opacity: k, transform: `scale(${0.6 + 0.4 * k})` }}>{lbl(d, 1, 40)}</div>; })}
        {o.props.center ? <Center top={cy - 40}><div style={{ fontSize: fit(o.props.center, 56, 380), fontWeight: 700, color: text }}>{o.props.center}</div></Center> : null}
      </>
    );
  }
  void useEnter; void random;
  return (<><Kicker project={project} top={520}>{o.props.kicker}</Kicker>{body}</>);
};
