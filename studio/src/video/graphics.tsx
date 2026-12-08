import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { Center, Item, Kicker, P, Words, items, useAlign } from "./common";
import { EASE, SHADOW, clamp, col, countText, fit, rise, useCount, useEnter, usePop, alpha } from "./theme";

export const HookStat: React.FC<P> = ({ o, project }) => {
  const pop = usePop();
  const p = useCount(2, 0.9);
  return (
    <Center top={680} style={{ transform: `scale(${0.86 + pop * 0.14})`, opacity: Math.min(1, pop * 2) }}>
      <div style={{ fontSize: fit(o.props.value, 270), fontWeight: 700, lineHeight: 1.05, color: col(project, "highlight"), fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{countText(o.props.value, p)}</div>
      <div style={{ marginTop: 30, fontSize: 34, letterSpacing: "0.24em", textTransform: "uppercase", color: col(project, "muted") }}>{o.props.label}</div>
    </Center>
  );
};

export const BigText: React.FC<P> = ({ o, project }) => {
  const p = useEnter(10, 14);
  return (
    <Center top={680}>
      <Words text={o.props.text} color={col(project, "highlight")} size={fit(o.props.text, 130, 1600)} />
      <div style={{ fontSize: 52, fontWeight: 500, marginTop: 28, color: col(project, "text"), ...rise(p) }}>{o.props.sub}</div>
    </Center>
  );
};

export const Kinetic: React.FC<P> = ({ o, project }) => (
  <>
    <Kicker project={project}>{o.props.kicker}</Kicker>
    <Center top={680}>
      <Words text={o.props.text} step={6} color={col(project, "text")} accent={col(project, "highlight")} size={fit(o.props.text, 110, 1700)} />
    </Center>
  </>
);

export const Flow: React.FC<P> = ({ o, project }) => {
  const f = useCurrentFrame();
  const data = items(o).slice(0, 4);
  const tones = [col(project, "muted"), col(project, "highlight"), col(project, "primary"), col(project, "peri")];
  const h = data.length > 3 ? 138 : 160, gap = 56;
  const top = Math.max(610, 860 - (data.length * (h + gap)) / 2);
  return (
    <>
      <Kicker project={project} top={top - 80}>{o.props.kicker}</Kicker>
      {data.map((d, i) => {
        const p = interpolate(f, [4 + i * 13, 18 + i * 13], [0, 1], { ...clamp, easing: EASE });
        return (
          <React.Fragment key={i}>
            {i > 0 && <div style={{ position: "absolute", top: top + i * (h + gap) - gap, left: 538, width: 4, height: gap * p, background: tones[i] }} />}
            <div style={{ position: "absolute", top: top + i * (h + gap), left: 150, width: 780, height: h, boxSizing: "border-box", border: `3px solid ${tones[i]}`, borderRadius: 24, background: alpha(col(project, "bg"), 0.86), padding: "0 40px", display: "flex", flexDirection: "column", justifyContent: "center", ...rise(p) }}>
              <div style={{ fontSize: fit(d.label, 56, 700), fontWeight: 700, color: i ? tones[i] : col(project, "text") }}>{d.label}</div>
              {d.display ? <div style={{ fontSize: 30, color: col(project, "text"), opacity: 0.75 }}>{d.display}</div> : null}
            </div>
          </React.Fragment>
        );
      })}
    </>
  );
};

export const DotField: React.FC<P> = ({ o, project }) => {
  const p = useCount(6, 1.8);
  const value = Math.max(0, Number(o.props.value) || 0);
  const per = Math.max(1, Math.ceil(value / 200));
  const total = Math.min(200, Math.max(1, Math.round(value / per)));
  const lit = Math.round(total * p);
  const colsN = total > 100 ? 20 : 10;
  return (
    <>
      <Kicker project={project} top={470}>{o.props.kicker}</Kicker>
      <Center top={530}>
        <div style={{ fontSize: 190, fontWeight: 700, lineHeight: 1, color: col(project, "highlight"), fontVariantNumeric: "tabular-nums" }}>{Math.round(value * p).toLocaleString("en-US")}{o.props.suffix}</div>
        <div style={{ fontSize: 40, color: col(project, "text") }}>{o.props.label}</div>
      </Center>
      <div style={{ position: "absolute", top: 850, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${colsN}, 22px)`, gap: 18 }}>
          {Array.from({ length: total }, (_, i) => <div key={i} style={{ width: 22, height: 22, borderRadius: 11, background: i < lit ? col(project, "highlight") : alpha(col(project, "text"), 0.16) }} />)}
        </div>
      </div>
      {per > 1 && <Center top={1290}><div style={{ fontSize: 28, color: col(project, "muted") }}>1 dot = {per}</div></Center>}
    </>
  );
};

export const CounterRing: React.FC<P> = ({ o, project }) => {
  const p = useCount(4, 1.4);
  const shown = `${o.props.prefix ?? ""}${countText(o.props.value, p)}${o.props.suffix ?? ""}`;
  const full = `${o.props.prefix ?? ""}${o.props.value}${o.props.suffix ?? ""}`;
  return (
    <>
      <Kicker project={project} top={470}>{o.props.kicker}</Kicker>
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        <circle cx={540} cy={860} r={310} fill={alpha(col(project, "bg"), 0.6)} stroke={alpha(col(project, "text"), 0.14)} strokeWidth={18} />
        <circle cx={540} cy={860} r={310} fill="none" stroke={col(project, "primary")} strokeWidth={18} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - p} transform="rotate(-90 540 860)" />
      </svg>
      <Center top={770}>
        <div style={{ fontSize: fit(full, 160, 560), fontWeight: 700, lineHeight: 1.1, color: col(project, "primary"), fontVariantNumeric: "tabular-nums" }}>{shown}</div>
      </Center>
      <Center top={1220}><div style={{ fontSize: 42, color: col(project, "text") }}>{o.props.label}</div></Center>
    </>
  );
};

/* isometric stack of notes that builds itself while the number counts up */
export const MoneyStack: React.FC<P> = ({ o, project }) => {
  const f = useCurrentFrame();
  const p = useCount(6, 1.7);
  const n = 16, built = p * n;
  const w = 165, d = 70, h = 21;
  const poly = (pts: number[][], fill: string, key: string) => <polygon key={key} points={pts.map((q) => q.join(",")).join(" ")} fill={fill} stroke={col(project, "bg")} strokeWidth={3} />;
  return (
    <>
      <Kicker project={project} top={470} color={col(project, "primary")}>{o.props.kicker}</Kicker>
      <Center top={525}>
        <div style={{ fontSize: 150, fontWeight: 700, lineHeight: 1.1, color: col(project, "primary"), fontVariantNumeric: "tabular-nums" }}>{o.props.prefix}{countText(o.props.value, p)}{o.props.suffix}</div>
      </Center>
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        <ellipse cx={540} cy={1240} rx={250} ry={92} fill="none" stroke={col(project, "highlight")} strokeWidth={4} opacity={0.8} />
        {Array.from({ length: n }, (_, i) => {
          if (i >= built) return null;
          const drop = (1 - Math.min(1, built - i)) * 60;
          const y = 1215 - i * (h + 4) - drop;
          const x = 540 + Math.sin(i * 2.1) * 7;
          const gold = i >= n - 2;
          const top = gold ? "#F7C968" : "#69E7B1", left = gold ? col(project, "highlight") : col(project, "primary"), right = gold ? "#B98626" : "#27A670";
          return (
            <g key={i} opacity={Math.min(1, (built - i) * 2)}>
              {poly([[x - w, y], [x, y + d], [x, y + d + h], [x - w, y + h]], left, "l")}
              {poly([[x, y + d], [x + w, y], [x + w, y + h], [x, y + d + h]], right, "r")}
              {poly([[x - w, y], [x, y - d], [x + w, y], [x, y + d]], top, "t")}
            </g>
          );
        })}
      </svg>
      <Center top={1330}><div style={{ fontSize: 34, color: col(project, "text"), ...rise(Math.min(1, Math.max(0, (f - 40) / 12))) }}>{o.props.label}</div></Center>
    </>
  );
};

const smooth = (pts: [number, number][]) =>
  pts.reduce((d, [x, y], i) => {
    if (!i) return `M ${x} ${y}`;
    const [px, py] = pts[i - 1];
    const mx = (px + x) / 2;
    return `${d} C ${mx} ${py}, ${mx} ${y}, ${x} ${y}`;
  }, "");

export const LineChart: React.FC<P> = ({ o, project }) => {
  const p = useCount(6, 1.9);
  const data = items(o);
  if (data.length < 2) return null;
  const lo = Math.min(0, ...data.map((d) => d.value));
  const hi = Math.max(1e-9, ...data.map((d) => d.value));
  const X = (i: number) => 170 + (i * 740) / (data.length - 1);
  const Y = (v: number) => 1190 - ((v - lo) / (hi - lo || 1)) * 520;
  const path = smooth(data.map((d, i) => [X(i), Y(d.value)] as [number, number]));
  const last = data[data.length - 1];
  const head = Math.min(data.length - 1, p * (data.length - 1));
  const a = Math.floor(head), b = Math.min(data.length - 1, a + 1);
  const t = head - a, s = t * t * (3 - 2 * t);
  const color = col(project, "highlight");
  const done = Math.min(1, Math.max(0, (p - 0.92) / 0.08));
  return (
    <>
      <Kicker project={project}>{o.props.kicker}</Kicker>
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        <defs><clipPath id={`c${o.id}`}><rect x={0} y={0} width={X(head)} height={1920} /></clipPath></defs>
        {[0, 0.5, 1].map((g) => <line key={g} x1={170} x2={910} y1={Y(lo + (hi - lo) * g)} y2={Y(lo + (hi - lo) * g)} stroke={alpha(col(project, "text"), 0.18)} strokeWidth={2} />)}
        <g clipPath={`url(#c${o.id})`}>
          <path d={`${path} L ${X(data.length - 1)} ${Y(lo)} L ${X(0)} ${Y(lo)} Z`} fill={color} opacity={0.14} />
          <path d={path} fill="none" stroke={color} strokeWidth={9} strokeLinecap="round" />
        </g>
        <circle cx={X(head)} cy={Y(data[a].value + (data[b].value - data[a].value) * s)} r={15} fill={col(project, "bg")} stroke={color} strokeWidth={7} />
        {data.map((d, i) => <text key={i} x={X(i)} y={1240} textAnchor="middle" fill={col(project, "muted")} fontSize={30} fontFamily="Poppins">{d.label}</text>)}
        <text x={X(data.length - 1) + 20} y={Y(last.value) - 40} textAnchor="end" fill={color} fontSize={66} fontWeight={700} fontFamily="Poppins" opacity={done}>{last.display || last.value}</text>
      </svg>
    </>
  );
};

export const BarChart: React.FC<P> = ({ o, project }) => {
  const f = useCurrentFrame();
  const data = items(o);
  const max = Math.max(1e-9, ...data.map((d) => Math.abs(d.value)));
  const tones = [col(project, "primary"), col(project, "highlight"), col(project, "accent"), col(project, "peri"), col(project, "muted")];
  const w = Math.min(220, 760 / data.length - 36);
  return (
    <>
      <Kicker project={project}>{o.props.kicker}</Kicker>
      <div style={{ position: "absolute", left: 120, right: 120, top: 620, height: 600, display: "flex", alignItems: "flex-end", justifyContent: "center", gap: 48, borderBottom: `3px solid ${alpha(col(project, "text"), 0.35)}` }}>
        {data.map((d, i) => {
          const p = interpolate(f, [6 + i * 10, 38 + i * 10], [0, 1], { ...clamp, easing: EASE });
          return (
            <div key={i} style={{ width: w, textAlign: "center", textShadow: SHADOW }}>
              <div style={{ fontSize: fit(d.display || d.value, 56, w + 30), fontWeight: 700, color: tones[i], opacity: p, whiteSpace: "nowrap" }}>{d.display || d.value}</div>
              <div style={{ height: Math.max(8, (Math.abs(d.value) / max) * 490 * p), background: tones[i], borderRadius: "14px 14px 0 0" }} />
            </div>
          );
        })}
      </div>
      <div style={{ position: "absolute", left: 120, right: 120, top: 1240, display: "flex", justifyContent: "center", gap: 48 }}>
        {data.map((d, i) => <div key={i} style={{ width: w, textAlign: "center", fontSize: 30, color: col(project, "text"), textShadow: SHADOW }}>{d.label}</div>)}
      </div>
    </>
  );
};

export const Donut: React.FC<P> = ({ o, project }) => {
  const p = useCount(4, 1.3);
  const value = Number(o.props.value) || 0;
  const share = Math.min(1, Math.max(0, value / 100)) * p;
  return (
    <>
      <Kicker project={project} top={470}>{o.props.kicker}</Kicker>
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        <circle cx={540} cy={860} r={290} fill={alpha(col(project, "bg"), 0.6)} stroke={alpha(col(project, "text"), 0.16)} strokeWidth={84} />
        <circle cx={540} cy={860} r={290} fill="none" stroke={col(project, "highlight")} strokeWidth={84} pathLength={1} strokeDasharray={`${share} 1`} transform="rotate(-90 540 860)" />
      </svg>
      <Center top={765}><div style={{ fontSize: 160, fontWeight: 700, color: col(project, "text") }}>{countText(o.props.value, p)}%</div></Center>
      <Center top={1240}><div style={{ fontSize: 42, color: col(project, "text") }}>{o.props.label}</div></Center>
    </>
  );
};

export const Compare: React.FC<P> = ({ o, project }) => {
  const left = useEnter(4), right = useEnter(26), line = useEnter(18, 10);
  const data = items(o).slice(0, 2);
  const tones = [col(project, "primary"), col(project, "accent")];
  return (
    <>
      <Kicker project={project} color={col(project, "accent")} top={620}>{o.props.kicker}</Kicker>
      <div style={{ position: "absolute", top: 855, left: 500, width: 80 * line, height: 4, background: col(project, "muted") }} />
      {data.map((d, i) => (
        <div key={i} style={{ position: "absolute", top: 720, left: i ? 576 : 72, width: 432, height: 280, boxSizing: "border-box", padding: 30, borderRadius: 22, border: `3px solid ${tones[i]}`, background: alpha(col(project, "bg"), 0.88), ...rise(i ? right : left) }}>
          <div style={{ fontSize: 28, fontWeight: 600, letterSpacing: "0.1em", color: tones[i] }}>{d.label}</div>
          <div style={{ fontSize: fit(d.display, 54, 620), fontWeight: 700, lineHeight: 1.2, marginTop: 22, color: col(project, "text") }}>{d.display}</div>
        </div>
      ))}
    </>
  );
};

export const LossCard: React.FC<P> = ({ o, project }) => {
  const card = useEnter(0), bar = useCount(12, 1.1);
  return (
    <>
      <Kicker project={project} color={col(project, "accent")}>{o.props.kicker}</Kicker>
      <div style={{ position: "absolute", top: 640, left: 120, right: 120, height: 560, borderRadius: 28, background: col(project, "panel"), ...rise(card) }}>
        <div style={{ position: "absolute", top: 36, left: 48, fontSize: 28, letterSpacing: "0.14em", color: col(project, "muted") }}>{o.props.title}</div>
        <div style={{ position: "absolute", top: 90, left: 48, fontSize: fit(o.props.value, 150, 750), fontWeight: 700, color: col(project, "accent") }}>{countText(o.props.value, bar)}</div>
        <div style={{ position: "absolute", top: 320, left: 48, right: 48, height: 3, background: col(project, "muted") }} />
        <div style={{ position: "absolute", top: 323, left: 48, width: 260, height: 170 * bar, background: col(project, "accent") }} />
        <div style={{ position: "absolute", top: 340, left: 340, right: 40, fontSize: 32, color: col(project, "text") }}>{o.props.label}</div>
      </div>
    </>
  );
};

export const Collapse: React.FC<P> = ({ o, project }) => {
  const grow = useCount(2, 0.7), fall = useCount(30, 1.1);
  const ratio = Math.min(1, Math.max(0.015, Number(o.props.ratio) || 0.03));
  const h = 500 * grow * (1 - (1 - ratio) * fall);
  const tone = fall > 0.5 ? col(project, "accent") : col(project, "highlight");
  return (
    <>
      <Kicker project={project} color={col(project, "accent")} top={490}>{o.props.kicker}</Kicker>
      <div style={{ position: "absolute", top: 680, left: 390, width: 300, height: 500, border: `3px dashed ${col(project, "muted")}`, borderBottom: 0, boxSizing: "border-box", opacity: fall * 0.8 }} />
      <div style={{ position: "absolute", top: 1180 - h, left: 390, width: 300, height: h, background: tone }} />
      <div style={{ position: "absolute", top: 1180, left: 160, right: 160, height: 3, background: col(project, "muted") }} />
      <Center top={560}><div style={{ fontSize: 60, fontWeight: 700, color: col(project, "highlight"), opacity: grow }}>{o.props.from}</div></Center>
      <Center top={1180 - h - 190}><div style={{ fontSize: 130, fontWeight: 700, color: col(project, "accent"), opacity: Math.max(0, (fall - 0.6) / 0.4) }}>{o.props.to}</div></Center>
      <Center top={1215}><div style={{ fontSize: 38, color: col(project, "text") }}>{o.props.label}</div></Center>
    </>
  );
};

export const Timeline: React.FC<P> = ({ o, project }) => {
  const f = useCurrentFrame();
  const data = items(o);
  const step = Math.min(160, 620 / data.length);
  const line = useCount(2, 0.35 * data.length + 0.4);
  return (
    <>
      <Kicker project={project}>{o.props.kicker}</Kicker>
      <div style={{ position: "absolute", top: 640, left: 188, width: 5, height: step * (data.length - 1) * line + 20, background: col(project, "highlight") }} />
      {data.map((d: Item, i) => {
        const p = interpolate(f, [6 + i * 12, 18 + i * 12], [0, 1], { ...clamp, easing: EASE });
        return (
          <div key={i} style={{ position: "absolute", top: 625 + i * step, left: 170, right: 100, display: "flex", gap: 40, textShadow: SHADOW, ...rise(p, 18) }}>
            <div style={{ width: 30, height: 30, marginTop: 14, borderRadius: 15, border: `6px solid ${col(project, "highlight")}`, boxSizing: "border-box", background: col(project, "bg") }} />
            <div>
              <div style={{ fontSize: 32, fontWeight: 600, color: col(project, "highlight") }}>{d.label}</div>
              <div style={{ fontSize: fit(d.display, 46, 900), fontWeight: 600, color: col(project, "text") }}>{d.display}</div>
            </div>
          </div>
        );
      })}
    </>
  );
};

export const List: React.FC<P> = ({ o, project }) => {
  const f = useCurrentFrame();
  const align = useAlign();
  const data = items(o).slice(0, 4);
  return (
    <>
      <Kicker project={project}>{o.props.kicker}</Kicker>
      <div style={{ position: "absolute", top: 630, left: 110, right: 110 }}>
        {data.map((d, i) => {
          const p = interpolate(f, [6 + i * 12, 20 + i * 12], [0, 1], { ...clamp, easing: EASE });
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", justifyContent: align === "left" ? "flex-start" : align === "right" ? "flex-end" : "center", gap: 30, marginBottom: 28, padding: "24px 34px", borderRadius: 20, background: alpha(col(project, "bg"), 0.88), ...rise(p) }}>
              <div style={{ fontSize: 44, fontWeight: 700, color: col(project, "highlight") }}>{i + 1}</div>
              <div style={{ fontSize: fit(d.label, 46, 1100), fontWeight: 600, color: col(project, "text") }}>{d.label}</div>
            </div>
          );
        })}
      </div>
    </>
  );
};

export const BigWord: React.FC<P> = ({ o, project }) => {
  const word = usePop(2), tag = usePop(26);
  return (
    <>
      <Kicker project={project}>{o.props.kicker}</Kicker>
      <Center top={620} style={{ transform: `scale(${0.8 + word * 0.2})`, opacity: Math.min(1, word * 2) }}>
        <div style={{ fontSize: Math.min(270, Math.round(900 / (0.78 * (String(o.props.word ?? "").length + 1.4)))), fontWeight: 700, color: col(project, "highlight") }}>“{o.props.word}”</div>
      </Center>
      {o.props.tag ? (
        <div style={{ position: "absolute", top: 1030, left: 0, right: 0, display: "flex", justifyContent: "center", opacity: Math.min(1, tag * 2), transform: `translateY(${(1 - tag) * -60}px) rotate(-4deg)` }}>
          <div style={{ background: col(project, "text"), borderRadius: 14, padding: "18px 46px", textAlign: "center" }}>
            <div style={{ fontSize: 26, fontWeight: 600, letterSpacing: "0.18em", color: col(project, "accent") }}>{o.props.tagLabel}</div>
            <div style={{ fontSize: 70, fontWeight: 700, color: col(project, "bg") }}>{o.props.tag}</div>
          </div>
        </div>
      ) : null}
    </>
  );
};

export const NameCard: React.FC<P> = ({ o, project }) => {
  const card = useEnter(2), strike = useCount(24, 0.5);
  const struck = !["", "no", "false"].includes(String(o.props.strike ?? "").toLowerCase());
  return (
    <>
      <Kicker project={project} color={col(project, "accent")} top={620}>{o.props.kicker}</Kicker>
      <div style={{ position: "absolute", top: 720, left: 120, right: 120, padding: "40px 52px", borderRadius: 24, background: col(project, "panel"), border: `3px solid ${col(project, "accent")}`, ...rise(card) }}>
        <div style={{ fontSize: 28, fontWeight: 600, letterSpacing: "0.16em", color: col(project, "accent") }}>{o.props.tag}</div>
        <div style={{ position: "relative", display: "inline-block", fontSize: fit(o.props.name, 84, 760), fontWeight: 700, color: col(project, "text") }}>
          {o.props.name}
          {struck && <div style={{ position: "absolute", left: -8, top: "52%", height: 8, width: `${strike * 104}%`, background: col(project, "accent"), transform: "rotate(-2deg)" }} />}
        </div>
        <div style={{ fontSize: 34, color: col(project, "muted") }}>{o.props.role}</div>
      </div>
    </>
  );
};

export const Stamp: React.FC<P> = ({ o, project }) => {
  const s = usePop();
  return (
    <div style={{ position: "absolute", top: 780, left: 0, right: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 34 }}>
      <div style={{ border: `10px solid ${col(project, "accent")}`, color: col(project, "accent"), background: alpha(col(project, "bg"), 0.84), borderRadius: 18, padding: "20px 54px", fontSize: fit(o.props.text, 116, 800), fontWeight: 700, letterSpacing: 3, transform: `rotate(-7deg) scale(${2.1 - Math.min(1.06, s) * 1.1})`, opacity: Math.min(1, s * 2), whiteSpace: "nowrap" }}>
        {String(o.props.text).toUpperCase()}
      </div>
      <div style={{ fontSize: 40, color: col(project, "text"), textShadow: SHADOW, opacity: s }}>{o.props.sub}</div>
    </div>
  );
};

export const Quote: React.FC<P> = ({ o, project }) => {
  const p = useEnter(14);
  return (
    <Center top={640}>
      <div style={{ fontSize: 190, lineHeight: 0.6, fontWeight: 700, color: col(project, "highlight") }}>“</div>
      <Words text={o.props.text} step={3} size={fit(o.props.text, 74, 2400)} color={col(project, "text")} weight={600} />
      <div style={{ marginTop: 36, fontSize: 36, color: col(project, "highlight"), ...rise(p) }}>{o.props.by}</div>
    </Center>
  );
};

export const Statement: React.FC<P> = ({ o, project }) => {
  const line = useEnter(8, 18), sub = useEnter(16);
  return (
    <Center top={900}>
      <Words text={o.props.text} size={fit(o.props.text, 78, 1900)} color={col(project, "text")} />
      <div style={{ width: 160 * line, height: 7, background: col(project, "highlight"), margin: "28px auto" }} />
      <div style={{ fontSize: 34, color: col(project, "muted"), ...rise(sub) }}>{o.props.sub}</div>
    </Center>
  );
};

/* ---- topic-neutral infographics ---- */
export const StatGrid: React.FC<P> = ({ o, project }) => {
  const f = useCurrentFrame();
  const align = useAlign();
  const data = items(o).slice(0, 4);
  const cols = data.length > 2 ? 2 : data.length || 1;
  return (
    <>
      <Kicker project={project}>{o.props.kicker}</Kicker>
      <div style={{ position: "absolute", top: 630, left: 110, right: 110, display: "grid", gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 28 }}>
        {data.map((d, i) => {
          const p = interpolate(f, [4 + i * 9, 18 + i * 9], [0, 1], { ...clamp, easing: EASE });
          return (
            <div key={i} style={{ padding: "34px 24px", borderRadius: 24, background: alpha(col(project, "bg"), 0.88), border: `2px solid ${alpha(col(project, "highlight"), 0.5)}`, textAlign: align, ...rise(p) }}>
              <div style={{ fontSize: fit(d.display, 92, 380), fontWeight: 700, color: col(project, "highlight"), lineHeight: 1.1 }}>{d.display}</div>
              <div style={{ marginTop: 10, fontSize: 32, fontWeight: 500, color: col(project, "text") }}>{d.label}</div>
            </div>
          );
        })}
      </div>
    </>
  );
};

export const Steps: React.FC<P> = ({ o, project }) => {
  const f = useCurrentFrame();
  const align = useAlign();
  const data = items(o).slice(0, 5);
  const gap = Math.min(190, 760 / Math.max(1, data.length));
  return (
    <>
      <Kicker project={project}>{o.props.kicker}</Kicker>
      {data.map((d, i) => {
        const p = interpolate(f, [6 + i * 12, 20 + i * 12], [0, 1], { ...clamp, easing: EASE });
        return (
          <div key={i} style={{ position: "absolute", top: 640 + i * gap, left: 110, right: 110, display: "flex", alignItems: "center", gap: 30, flexDirection: align === "right" ? "row-reverse" : "row", textAlign: align === "center" ? "left" : align, textShadow: SHADOW, ...rise(p, 20) }}>
            <div style={{ flex: "none", width: 84, height: 84, borderRadius: 42, background: col(project, "highlight"), color: col(project, "bg"), fontSize: 44, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", transform: `scale(${0.7 + p * 0.3})` }}>{i + 1}</div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: fit(d.label, 46, 800), fontWeight: 700, color: col(project, "text") }}>{d.label}</div>
              {d.display ? <div style={{ fontSize: 30, color: col(project, "muted"), marginTop: 4 }}>{d.display}</div> : null}
            </div>
          </div>
        );
      })}
    </>
  );
};

export const Ranking: React.FC<P> = ({ o, project }) => {
  const f = useCurrentFrame();
  const data = items(o).slice(0, 5);
  const top = Math.max(1, ...data.map((d) => d.value));
  return (
    <>
      <Kicker project={project}>{o.props.kicker}</Kicker>
      <div style={{ position: "absolute", top: 630, left: 110, right: 110 }}>
        {data.map((d, i) => {
          const p = interpolate(f, [6 + i * 10, 30 + i * 10], [0, 1], { ...clamp, easing: EASE });
          return (
            <div key={i} style={{ marginBottom: 36, textShadow: SHADOW }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 38, fontWeight: 600, color: col(project, "text"), marginBottom: 10, opacity: p }}>
                <span>{i + 1}. {d.label}</span><span style={{ color: col(project, "highlight") }}>{d.display || d.value}</span>
              </div>
              <div style={{ height: 30, borderRadius: 15, background: alpha(col(project, "panel"), 0.9) }}>
                <div style={{ height: "100%", width: `${(d.value / top) * 100 * p}%`, borderRadius: 15, background: i === 0 ? col(project, "highlight") : col(project, "peri") }} />
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
};

export const Definition: React.FC<P> = ({ o, project }) => {
  const word = usePop(2), body = useEnter(18, 14);
  const align = useAlign();
  const term = String(o.props.term ?? "");
  return (
    <>
      <Kicker project={project}>{o.props.kicker}</Kicker>
      <Center top={640} style={{ transform: `scale(${0.85 + word * 0.15})`, opacity: Math.min(1, word * 2) }}>
        <div style={{ fontSize: Math.min(190, Math.round(920 / (0.62 * (term.length + 1)))), fontWeight: 700, color: col(project, "highlight"), lineHeight: 1.1 }}>{term}</div>
        <div style={{ width: 220, height: 6, borderRadius: 3, background: col(project, "highlight"), margin: align === "center" ? "26px auto" : align === "right" ? "26px 0 26px auto" : "26px 0", opacity: body }} />
        <div style={{ fontSize: fit(String(o.props.meaning ?? ""), 50, 900), fontWeight: 500, color: col(project, "text"), lineHeight: 1.35, ...rise(body, 18) }}>{o.props.meaning}</div>
      </Center>
    </>
  );
};

export const Versus: React.FC<P> = ({ o, project }) => {
  const a = useEnter(2, 14), b = useEnter(10, 14), vs = usePop(18);
  const side = (name: string, note: string, p: number, tone: string) => (
    <div style={{ flex: 1, padding: "36px 22px", borderRadius: 24, background: alpha(col(project, "bg"), 0.9), border: `3px solid ${col(project, tone)}`, textAlign: "center", ...rise(p, 30) }}>
      <div style={{ fontSize: fit(name, 56, 380), fontWeight: 700, color: col(project, tone) }}>{name}</div>
      <div style={{ marginTop: 14, fontSize: 32, color: col(project, "text") }}>{note}</div>
    </div>
  );
  return (
    <>
      <Kicker project={project}>{o.props.kicker}</Kicker>
      <div style={{ position: "absolute", top: 660, left: 72, right: 72, display: "flex", alignItems: "center", gap: 18 }}>
        {side(String(o.props.left ?? ""), String(o.props.leftNote ?? ""), a, "primary")}
        <div style={{ flex: "none", fontSize: 44, fontWeight: 700, color: col(project, "highlight"), transform: `scale(${vs})` }}>VS</div>
        {side(String(o.props.right ?? ""), String(o.props.rightNote ?? ""), b, "accent")}
      </div>
    </>
  );
};
