/* One chart overlay, many shapes. Everything is plain SVG so edits show up instantly in the preview. */
import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { Center, Item, Kicker, P } from "./common";
import { Bars3D } from "./three";
import { EASE, SHADOW, alpha, clamp, col, countText, fit, tone, useCount } from "./theme";
import type { Project } from "./types";

export const CHART_TYPES: [string, string][] = [["bar", "Bars"], ["hbar", "Ranking"], ["line", "Line"], ["area", "Area"], ["donut", "Donut"], ["pie", "Pie"], ["bar3d", "3D bars"], ["number", "Big number"],
  ["gauge", "Gauge"], ["funnel", "Funnel"], ["radar", "Radar"], ["scatter", "Scatter / bubbles"], ["waterfall", "Waterfall"], ["treemap", "Treemap"], ["candles", "Candlesticks"]];
/* extra columns some chart types read from each row */
export const EXTRA: Record<string, string[]> = { scatter: ["x", "size"], candles: ["open", "high", "low"] };
const CYCLE = ["primary", "highlight", "accent", "peri", "muted"];

export type Row = Item & { color?: string; x?: number; size?: number; open?: number; high?: number; low?: number };
export const rows = (o: { props: Record<string, any> }): Row[] =>
  (Array.isArray(o.props.items) ? o.props.items : []).slice(0, 8).filter((i: any) => String(i?.label ?? "") !== "" || Number(i?.value)).map((i: any) => ({ label: String(i?.label ?? ""), display: String(i?.display ?? ""), value: Number(i?.value) || 0, color: i?.color ? String(i.color) : "",
    ...Object.fromEntries(["x", "size", "open", "high", "low"].filter((k) => i?.[k] !== undefined && i?.[k] !== "" && Number.isFinite(Number(i[k]))).map((k) => [k, Number(i[k])])) }));

/* row colour: its own pick, else the chart's single colour, else the palette in turn */
export const colourOf = (project: Project, o: { props: Record<string, any> }, row: Row, i: number) =>
  tone(project, row.color || o.props.color, CYCLE[i % CYCLE.length]);

/* what shape suits this data */
export const suggestChart = (data: Row[]): { type: string; why: string } => {
  if (data.length <= 1) return { type: "number", why: "one value reads best as a big number" };
  const years = data.every((d) => /^(?:(?:19|20)\d\d|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*'?\d*|q[1-4].*|fy.*)$/i.test(d.label.trim()));
  if (years && data.length >= 3) return { type: "area", why: "labels are points in time" };
  const sum = data.reduce((a, d) => a + d.value, 0);
  if (data.every((d) => d.value >= 0) && Math.abs(sum - 100) <= 1.5) return { type: "donut", why: "the values are parts of 100%" };
  if (data.length > 4 || data.some((d) => d.label.length > 11)) return { type: "hbar", why: "many or long labels fit a ranking" };
  return { type: "bar", why: "a few amounts side by side" };
};

const shown = (d: Row, unit: string) => d.display || `${d.value.toLocaleString("en-US")}${unit}`;

export const Chart: React.FC<P> = (props) => {
  const { o, project } = props;
  const f = useCurrentFrame();
  const p = useCount(5, 1.6);
  const data = rows(o);
  const type = String(o.props.chartType || "bar");
  const unit = String(o.props.unit || "");
  if (!data.length) return null;
  const text = col(project, "text");
  const grow = (i: number) => interpolate(f, [6 + i * 7, 34 + i * 7], [0, 1], { ...clamp, easing: EASE });
  let body: React.ReactNode;

  if (type === "number") {
    const d = data[data.length - 1];
    body = (
      <Center top={700}>
        <div style={{ fontSize: fit(shown(d, unit), 250), fontWeight: 700, color: colourOf(project, o, d, 1), whiteSpace: "nowrap" }}>{countText(shown(d, unit), p)}</div>
        <div style={{ marginTop: 20, fontSize: 40, color: text }}>{d.label}</div>
      </Center>
    );
  } else if (type === "hbar") {
    const max = Math.max(1e-9, ...data.map((d) => Math.abs(d.value)));
    const h = Math.min(120, 640 / data.length);
    body = data.map((d, i) => (
      <div key={i} style={{ position: "absolute", left: 90, right: 90, top: 620 + i * h, height: h - 14, textShadow: SHADOW }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: Math.min(36, h * 0.34), color: text }}>
          <span>{d.label}</span><b style={{ color: colourOf(project, o, d, i), opacity: grow(i) }}>{shown(d, unit)}</b>
        </div>
        <div style={{ marginTop: 8, height: Math.max(10, h * 0.28), borderRadius: 99, background: alpha(text, 0.14) }}>
          <div style={{ width: `${(Math.abs(d.value) / max) * 100 * grow(i)}%`, height: "100%", borderRadius: 99, background: colourOf(project, o, d, i) }} />
        </div>
      </div>
    ));
  } else if (type === "line" || type === "area") {
    const lo = Math.min(0, ...data.map((d) => d.value));
    const hi = Math.max(1e-9, ...data.map((d) => d.value));
    const X = (i: number) => (data.length < 2 ? 540 : 170 + (i * 740) / (data.length - 1));
    const Y = (v: number) => 1190 - ((v - lo) / (hi - lo || 1)) * 520;
    const path = data.map((d, i) => `${i ? "L" : "M"} ${X(i)} ${Y(d.value)}`).join(" ");
    const color = tone(project, o.props.color, "highlight");
    const edge = 150 + p * 800;
    body = (
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        <defs><clipPath id={`c${o.id}`}><rect x={0} y={0} width={edge} height={1920} /></clipPath></defs>
        {[0, 0.5, 1].map((g) => <line key={g} x1={170} x2={910} y1={Y(lo + (hi - lo) * g)} y2={Y(lo + (hi - lo) * g)} stroke={alpha(text, 0.18)} strokeWidth={2} />)}
        <g clipPath={`url(#c${o.id})`}>
          {type === "area" && <path d={`${path} L ${X(data.length - 1)} ${Y(lo)} L ${X(0)} ${Y(lo)} Z`} fill={color} opacity={0.22} />}
          <path d={path} fill="none" stroke={color} strokeWidth={9} strokeLinejoin="round" strokeLinecap="round" />
          {data.map((d, i) => <circle key={i} cx={X(i)} cy={Y(d.value)} r={13} fill={d.color ? tone(project, d.color, "highlight") : col(project, "bg")} stroke={color} strokeWidth={6} />)}
        </g>
        {data.map((d, i) => (
          <g key={i} fontFamily="Poppins" textAnchor="middle">
            <text x={X(i)} y={1245} fill={col(project, "muted")} fontSize={data.length > 5 ? 22 : 30}>{d.label}</text>
            <text x={X(i)} y={Y(d.value) - 34} fill={text} fontSize={data.length > 5 ? 26 : 36} fontWeight={700} opacity={X(i) <= edge ? 1 : 0}>{shown(d, unit)}</text>
          </g>
        ))}
      </svg>
    );
  } else if (type === "donut" || type === "pie") {
    const total = data.reduce((a, d) => a + Math.max(0, d.value), 0) || 1;
    const donut = type === "donut";
    const r = donut ? 210 : 130, width = donut ? 84 : 260;
    const big = data.reduce((a, d) => (d.value > a.value ? d : a), data[0]);
    let at = 0;
    body = (
      <>
        <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
          <circle cx={540} cy={820} r={r} fill="none" stroke={alpha(text, 0.12)} strokeWidth={width} />
          {data.map((d, i) => {
            const share = Math.max(0, d.value) / total;
            const el = <circle key={i} cx={540} cy={820} r={r} fill="none" stroke={colourOf(project, o, d, i)} strokeWidth={width} pathLength={1}
              strokeDasharray={`${Math.max(0, Math.min(share, p - at))} 1`} strokeDashoffset={-at} transform="rotate(-90 540 820)" />;
            at += share;
            return el;
          })}
        </svg>
        {donut && <Center top={755}><div style={{ fontSize: 80, fontWeight: 700, color: text }}>{countText(shown(big, unit), p)}</div><div style={{ fontSize: 30, color: text }}>{big.label}</div></Center>}
        <div style={{ position: "absolute", top: 1140, left: 90, right: 90, display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "10px 34px", textShadow: SHADOW }}>
          {data.map((d, i) => (
            <span key={i} style={{ fontSize: 30, color: text }}>
              <span style={{ display: "inline-block", width: 22, height: 22, borderRadius: 6, background: colourOf(project, o, d, i), marginRight: 10 }} />{d.label} {shown(d, unit)}
            </span>
          ))}
        </div>
      </>
    );
  } else if (type === "gauge") {
    const d = data[0], top = data[1] && /max|goal|target/i.test(data[1].label) ? data[1].value : 100;
    const frac = Math.max(0, Math.min(1, d.value / (top || 100))) * p;
    const cx = 540, cy = 900, R = 340, sw = 74;
    const at = (u: number, r: number) => [cx + Math.cos(Math.PI * (1 - u)) * r, cy - Math.sin(Math.PI * (1 - u)) * r];
    const arc = (u0: number, u1: number) => { const [x0, y0] = at(u0, R), [x1, y1] = at(u1, R); return `M ${x0} ${y0} A ${R} ${R} 0 ${u1 - u0 > 0.5 ? 1 : 0} 1 ${x1} ${y1}`; };
    const [nx, ny] = at(frac, R - 20);
    body = (
      <>
        <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
          <path d={arc(0, 1)} fill="none" stroke={alpha(text, 0.14)} strokeWidth={sw} strokeLinecap="round" />
          {frac > 0.004 && <path d={arc(0, frac)} fill="none" stroke={colourOf(project, o, d, 1)} strokeWidth={sw} strokeLinecap="round" />}
          <line x1={cx} y1={cy} x2={nx} y2={ny} stroke={text} strokeWidth={10} strokeLinecap="round" /><circle cx={cx} cy={cy} r={24} fill={text} />
        </svg>
        <Center top={980}><div style={{ fontSize: fit(shown(d, unit), 190), fontWeight: 700, color: colourOf(project, o, d, 1) }}>{countText(shown(d, unit), p)}</div><div style={{ fontSize: 40, color: text }}>{d.label}</div></Center>
      </>
    );
  } else if (type === "funnel") {
    const max = Math.max(1e-9, ...data.map((d) => d.value)), h = Math.min(150, 700 / data.length);
    body = data.map((d, i) => {
      const w0 = 820 * Math.max(0.12, d.value / max), w1 = i + 1 < data.length ? 820 * Math.max(0.12, data[i + 1].value / max) : w0 * 0.8, y = 600 + i * (h + 8), k = grow(i);
      const prev = i ? data[i - 1].value : 0;
      return (
        <div key={i} style={{ position: "absolute", left: 0, right: 0, top: y, height: h, opacity: k, transform: `scaleX(${0.6 + k * 0.4})` }}>
          <svg width={1080} height={h} style={{ position: "absolute", inset: 0 }}><path d={`M ${540 - w0 / 2} 0 L ${540 + w0 / 2} 0 L ${540 + w1 / 2} ${h} L ${540 - w1 / 2} ${h} Z`} fill={colourOf(project, o, d, i)} opacity={0.92} /></svg>
          <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", gap: 22, color: col(project, "bg"), fontWeight: 700, fontSize: Math.min(38, h * 0.4), textShadow: "none" }}>
            <span>{d.label}</span><span>{shown(d, unit)}</span>{prev ? <span style={{ fontSize: Math.min(26, h * 0.28), fontWeight: 500, opacity: 0.8 }}>{Math.round((d.value / prev) * 100)}%</span> : null}
          </div>
        </div>
      );
    });
  } else if (type === "radar") {
    const n = Math.max(3, data.length), max = Math.max(1e-9, ...data.map((d) => d.value)), cx = 540, cy = 980, R = 290;
    const pt = (i: number, k: number): [number, number] => [cx + Math.sin((i / n) * Math.PI * 2) * R * k, cy - Math.cos((i / n) * Math.PI * 2) * R * k];
    const poly = data.map((d, i) => pt(i, (d.value / max) * p).join(",")).join(" ");
    const color = tone(project, o.props.color, "highlight");
    body = (
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }} fontFamily="Poppins" textAnchor="middle">
        {[0.25, 0.5, 0.75, 1].map((k) => <polygon key={k} points={Array.from({ length: n }, (_, i) => pt(i, k).join(",")).join(" ")} fill="none" stroke={alpha(text, 0.2)} strokeWidth={2} />)}
        {data.map((d, i) => <line key={i} x1={cx} y1={cy} x2={pt(i, 1)[0]} y2={pt(i, 1)[1]} stroke={alpha(text, 0.2)} strokeWidth={2} />)}
        <polygon points={poly} fill={color} fillOpacity={0.28} stroke={color} strokeWidth={7} strokeLinejoin="round" />
        {data.map((d, i) => { const [x, y] = pt(i, (d.value / max) * p); const [lx, ly] = pt(i, 1.22); return (
          <g key={i}><circle cx={x} cy={y} r={11} fill={color} /><text x={lx} y={ly} fill={text} fontSize={30} fontWeight={600}>{d.label}</text><text x={lx} y={ly + 36} fill={color} fontSize={28} fontWeight={700}>{shown(d, unit)}</text></g>); })}
      </svg>
    );
  } else if (type === "scatter") {
    const xs = data.map((d, i) => (d.x ?? i)), x0 = Math.min(...xs), x1 = Math.max(...xs), ys = data.map((d) => d.value), y0 = Math.min(0, ...ys), y1 = Math.max(1e-9, ...ys);
    const maxS = Math.max(1e-9, ...data.map((d) => d.size ?? 1));
    const X = (v: number) => 170 + ((v - x0) / (x1 - x0 || 1)) * 740, Y = (v: number) => 1200 - ((v - y0) / (y1 - y0 || 1)) * 520;
    body = (
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }} fontFamily="Poppins" textAnchor="middle">
        <line x1={150} x2={930} y1={1200} y2={1200} stroke={alpha(text, 0.35)} strokeWidth={3} /><line x1={150} x2={150} y1={660} y2={1200} stroke={alpha(text, 0.35)} strokeWidth={3} />
        {data.map((d, i) => { const k = grow(i), r = 18 + ((d.size ?? 0.35 * maxS) / maxS) * 52; return (
          <g key={i} opacity={k}><circle cx={X(xs[i])} cy={Y(d.value)} r={r * k} fill={colourOf(project, o, d, i)} fillOpacity={0.78} stroke={colourOf(project, o, d, i)} strokeWidth={4} />
            <text x={X(xs[i])} y={Y(d.value) - r - 14} fill={text} fontSize={28} fontWeight={600}>{d.label}</text></g>); })}
      </svg>
    );
  } else if (type === "waterfall") {
    let run = 0;
    const steps = data.map((d) => { const from = run; run += d.value; return { d, from, to: run }; });
    const lo = Math.min(0, ...steps.map((s) => Math.min(s.from, s.to))), hi = Math.max(1e-9, ...steps.map((s) => Math.max(s.from, s.to)));
    const Y = (v: number) => 1180 - ((v - lo) / (hi - lo || 1)) * 520, w = Math.min(150, 800 / data.length - 14), gap = (840 - w * data.length) / Math.max(1, data.length - 1);
    body = (
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }} fontFamily="Poppins" textAnchor="middle">
        <line x1={120} x2={960} y1={Y(0)} y2={Y(0)} stroke={alpha(text, 0.35)} strokeWidth={3} />
        {steps.map(({ d, from, to }, i) => { const x = 120 + i * (w + gap), up = d.value >= 0, k = grow(i), mid = from + (to - from) * k; const top = Math.min(Y(from), Y(mid)), hh = Math.abs(Y(mid) - Y(from)); return (
          <g key={i}><rect x={x} y={top} width={w} height={Math.max(4, hh)} rx={8} fill={d.color ? tone(project, d.color, "primary") : col(project, up ? "primary" : "accent")} />
            {i + 1 < data.length && <line x1={x + w} x2={x + w + gap} y1={Y(to)} y2={Y(to)} stroke={alpha(text, 0.4)} strokeWidth={2} strokeDasharray="6 6" />}
            <text x={x + w / 2} y={top - 16} fill={text} fontSize={Math.min(34, w * 0.3)} fontWeight={700} opacity={k}>{d.display || `${up ? "+" : ""}${d.value}${unit}`}</text>
            <text x={x + w / 2} y={1236} fill={text} fontSize={Math.min(28, w * 0.26)}>{d.label}</text></g>); })}
      </svg>
    );
  } else if (type === "treemap") {
    type Box = { d: Row; x: number; y: number; w: number; h: number };
    const cut = (list: Row[], x: number, y: number, w: number, h: number): Box[] => {
      if (list.length === 1) return [{ d: list[0], x, y, w, h }];
      const sum = list.reduce((a, d) => a + Math.max(0.0001, d.value), 0);
      let acc = 0, k = 0;
      for (; k < list.length - 1; k++) { acc += Math.max(0.0001, list[k].value); if (acc >= sum / 2) { k++; break; } }
      k = Math.max(1, Math.min(list.length - 1, k));
      const a = list.slice(0, k), b = list.slice(k), share = a.reduce((s2, d) => s2 + Math.max(0.0001, d.value), 0) / sum;
      return w >= h ? [...cut(a, x, y, w * share, h), ...cut(b, x + w * share, y, w * (1 - share), h)] : [...cut(a, x, y, w, h * share), ...cut(b, x, y + h * share, w, h * (1 - share))];
    };
    const boxes = cut([...data].sort((a, b) => b.value - a.value), 90, 620, 900, 620);
    body = boxes.map((b, i) => { const k = grow(i); return (
      <div key={i} style={{ position: "absolute", left: b.x + 4, top: b.y + 4, width: b.w - 8, height: b.h - 8, borderRadius: 16, background: colourOf(project, o, b.d, i), opacity: k * 0.95, transform: `scale(${0.9 + k * 0.1})`, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: col(project, "bg"), overflow: "hidden", padding: 8, boxSizing: "border-box", textAlign: "center" }}>
        <div style={{ fontWeight: 700, fontSize: Math.max(20, Math.min(52, Math.sqrt(b.w * b.h) * 0.2)) }}>{b.d.label}</div>
        <div style={{ fontWeight: 500, fontSize: Math.max(18, Math.min(40, Math.sqrt(b.w * b.h) * 0.15)) }}>{shown(b.d, unit)}</div>
      </div>); });
  } else if (type === "candles") {
    const cs = data.map((d) => ({ d, c: d.value, o: d.open ?? d.value, h: d.high ?? Math.max(d.value, d.open ?? d.value), l: d.low ?? Math.min(d.value, d.open ?? d.value) }));
    const lo = Math.min(...cs.map((c) => c.l)), hi = Math.max(...cs.map((c) => c.h)), Y = (v: number) => 1190 - ((v - lo) / (hi - lo || 1)) * 520;
    const w = Math.min(84, 820 / cs.length - 14), gap = (860 - w * cs.length) / Math.max(1, cs.length - 1);
    body = (
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }} fontFamily="Poppins" textAnchor="middle">
        {[0, 0.5, 1].map((g) => <line key={g} x1={100} x2={980} y1={Y(lo + (hi - lo) * g)} y2={Y(lo + (hi - lo) * g)} stroke={alpha(text, 0.14)} strokeWidth={2} />)}
        {cs.map(({ d, c, o: op, h, l }, i) => { const x = 110 + i * (w + gap) + w / 2, up = c >= op, k = grow(i), color = col(project, up ? "primary" : "accent"); return (
          <g key={i} opacity={k}><line x1={x} x2={x} y1={Y(h)} y2={Y(l)} stroke={color} strokeWidth={5} strokeLinecap="round" />
            <rect x={x - w / 2} y={Math.min(Y(c), Y(op))} width={w} height={Math.max(6, Math.abs(Y(c) - Y(op)) * k)} rx={6} fill={color} />
            <text x={x} y={1240} fill={text} fontSize={Math.min(26, w * 0.4)}>{d.label}</text></g>); })}
      </svg>
    );
  } else if (type === "bar3d") {
    body = <Bars3D {...props} />;
  } else {
    const max = Math.max(1e-9, ...data.map((d) => Math.abs(d.value)));
    const gap = data.length > 5 ? 22 : 44;
    const w = Math.min(220, (840 - gap * (data.length - 1)) / data.length);
    body = (
      <>
        <div style={{ position: "absolute", left: 120, right: 120, top: 620, height: 600, display: "flex", alignItems: "flex-end", justifyContent: "center", gap, borderBottom: `3px solid ${alpha(text, 0.35)}` }}>
          {data.map((d, i) => (
            <div key={i} style={{ width: w, textAlign: "center", textShadow: SHADOW }}>
              <div style={{ fontSize: fit(shown(d, unit), 56, w + 30), fontWeight: 700, color: colourOf(project, o, d, i), opacity: grow(i), whiteSpace: "nowrap" }}>{shown(d, unit)}</div>
              <div style={{ height: Math.max(8, (Math.abs(d.value) / max) * 490 * grow(i)), background: colourOf(project, o, d, i), borderRadius: "14px 14px 0 0" }} />
            </div>
          ))}
        </div>
        <div style={{ position: "absolute", left: 120, right: 120, top: 1240, display: "flex", justifyContent: "center", gap }}>
          {data.map((d, i) => <div key={i} style={{ width: w, textAlign: "center", fontSize: data.length > 5 ? 22 : 30, color: text, textShadow: SHADOW }}>{d.label}</div>)}
        </div>
      </>
    );
  }
  return (
    <>
      <Kicker project={project} top={480}>{o.props.kicker}</Kicker>
      {body}
    </>
  );
};
