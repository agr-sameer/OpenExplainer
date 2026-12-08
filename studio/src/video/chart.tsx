/* One chart overlay, many shapes. Everything is plain SVG so edits show up instantly in the preview. */
import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { Center, Item, Kicker, P } from "./common";
import { Bars3D } from "./three";
import { EASE, SHADOW, alpha, clamp, col, countText, fit, tone, useCount } from "./theme";
import type { Project } from "./types";

export const CHART_TYPES: [string, string][] = [["bar", "Bars"], ["hbar", "Ranking"], ["line", "Line"], ["area", "Area"], ["donut", "Donut"], ["pie", "Pie"], ["bar3d", "3D bars"], ["number", "Big number"]];
const CYCLE = ["primary", "highlight", "accent", "peri", "muted"];

export type Row = Item & { color?: string };
export const rows = (o: { props: Record<string, any> }): Row[] =>
  (Array.isArray(o.props.items) ? o.props.items : []).slice(0, 8).filter((i: any) => String(i?.label ?? "") !== "" || Number(i?.value)).map((i: any) => ({ label: String(i?.label ?? ""), display: String(i?.display ?? ""), value: Number(i?.value) || 0, color: i?.color ? String(i.color) : "" }));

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
