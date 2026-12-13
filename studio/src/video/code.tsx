/* Code explainer: a window with syntax-coloured code that types itself, reveals line by line, or shows a diff,
   with the lines you point at lit and the rest dimmed. Terminal mode types the "$" lines and prints the output. */
import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { Kicker, P } from "./common";
import { EASE, alpha, clamp, col } from "./theme";
import type { Project } from "./types";

const KW: Record<string, string> = {
  js: "const let var function return if else for while do switch case break continue new class extends import export from default async await try catch finally throw typeof instanceof of in this super yield static true false null undefined void delete",
  py: "def return if elif else for while in not and or is import from as class try except finally raise with lambda yield pass break continue None True False async await global nonlocal assert del self print",
  java: "public private protected static final void class interface extends implements new return if else for while do switch case break continue try catch finally throw throws import package this super null true false int long double float boolean char byte short String var abstract enum",
  c: "int long short char float double void unsigned signed const static struct union enum typedef return if else for while do switch case break continue sizeof goto extern include define NULL true false auto register volatile class public private protected namespace using template typename new delete bool",
  go: "func package import return if else for range switch case break continue go defer chan select struct interface map type var const nil true false fallthrough default",
  rust: "fn let mut pub struct enum impl trait use mod crate self Self return if else for while loop match break continue as in ref move async await dyn where type const static unsafe true false Some None Ok Err",
  sql: "SELECT FROM WHERE GROUP BY ORDER HAVING JOIN LEFT RIGHT INNER OUTER ON AS INSERT INTO VALUES UPDATE SET DELETE CREATE TABLE ALTER DROP INDEX AND OR NOT NULL IN LIKE LIMIT DISTINCT UNION COUNT SUM AVG MIN MAX CASE WHEN THEN ELSE END PRIMARY KEY FOREIGN REFERENCES select from where group by order having join left right inner outer on as insert into values update set delete create table and or not null in like limit distinct union count sum avg min max case when then else end",
  sh: "if then else elif fi for while do done case esac function return in echo export cd ls cat grep sudo git npm pip python node docker curl mkdir rm cp mv chmod",
  html: "html head body div span a p ul li ol h1 h2 h3 img script style link meta button input form table tr td th section nav header footer main",
  css: "color background margin padding display flex grid position width height font border content transition animation transform opacity",
  json: "true false null",
};
const ALIAS: Record<string, string> = { javascript: "js", typescript: "js", ts: "js", tsx: "js", jsx: "js", node: "js", python: "py", python3: "py", java: "java", kotlin: "java", csharp: "java", cs: "java", "c#": "java", c: "c", cpp: "c", "c++": "c", golang: "go", go: "go", rust: "rust", rs: "rust", sql: "sql", bash: "sh", shell: "sh", zsh: "sh", terminal: "sh", sh: "sh", html: "html", xml: "html", css: "css", scss: "css", json: "json", yaml: "json" };
export const LANGS: [string, string][] = [["javascript", "JavaScript / TypeScript"], ["python", "Python"], ["java", "Java / C# / Kotlin"], ["c", "C / C++"], ["go", "Go"], ["rust", "Rust"], ["sql", "SQL"], ["bash", "Shell"], ["html", "HTML"], ["css", "CSS"], ["json", "JSON / YAML"], ["text", "Plain text"]];

type Tok = { text: string; kind: "kw" | "str" | "num" | "com" | "fn" | "type" | "op" | "plain" };
const TOKEN = /(\/\/.*|#.*|--.*|\/\*.*?\*\/)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|(\b\d[\d_.]*\b)|([A-Za-z_$][\w$]*)|([{}()[\];,.:<>=+\-*/%&|!?^~@]+)|(\s+)|(.)/g;
export const tokenize = (line: string, lang: string): Tok[] => {
  const set = new Set((KW[ALIAS[lang.toLowerCase()] ?? ""] ?? "").split(" "));
  const hash = ["py", "sh", "json"].includes(ALIAS[lang.toLowerCase()] ?? "");
  const out: Tok[] = [];
  let m: RegExpExecArray | null;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(line))) {
    const [t, com, str, num, id, op] = m;
    if (com) { if (com.startsWith("#") && !hash) out.push({ text: t, kind: "plain" }); else if (com.startsWith("--") && ALIAS[lang.toLowerCase()] !== "sql") out.push({ text: t, kind: "plain" }); else out.push({ text: t, kind: "com" }); }
    else if (str) out.push({ text: t, kind: "str" });
    else if (num) out.push({ text: t, kind: "num" });
    else if (id) out.push({ text: t, kind: set.has(id) ? "kw" : /^\s*\(/.test(line.slice(m.index + t.length)) ? "fn" : /^[A-Z]/.test(id) ? "type" : "plain" });
    else if (op) out.push({ text: t, kind: "op" });
    else out.push({ text: t, kind: "plain" });
  }
  return out;
};

/* "2-4, 7" -> {2,3,4,7} (1-based) */
export const lineSet = (spec: unknown): Set<number> => {
  const s = new Set<number>();
  for (const part of String(spec ?? "").split(/[,\s]+/)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part);
    if (m) for (let i = +m[1]; i <= Math.min(+(m[2] ?? m[1]), +m[1] + 60); i++) s.add(i);
  }
  return s;
};

const colourFor = (project: Project, kind: Tok["kind"]) => ({
  kw: col(project, "accent"), str: col(project, "primary"), num: col(project, "highlight"), com: col(project, "muted"), fn: col(project, "peri"), type: col(project, "highlight"), op: alpha(col(project, "text"), 0.7), plain: col(project, "text"),
}[kind]);
const MONO = '"JetBrains Mono","Fira Code",Consolas,"Cascadia Mono",Menlo,monospace';

export const Code: React.FC<P> = ({ o, project, frames }) => {
  const f = useCurrentFrame();
  const pr = o.props;
  const lang = String(pr.language || "javascript");
  const terminal = ALIAS[lang.toLowerCase()] === "sh" && /^\s*\$/m.test(String(pr.code || "")) || pr.mode === "terminal";
  const lines = String(pr.code ?? "").replace(/\t/g, "  ").split("\n").slice(0, 16);
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const mode = String(pr.mode || "type");
  const hot = lineSet(pr.highlight);
  const longest = Math.max(12, ...lines.map((l) => l.length));
  const fontSize = Math.max(22, Math.min(40, Math.floor(820 / (longest * 0.6))));
  const lh = fontSize * 1.62;
  const winH = Math.min(900, lines.length * lh + 150);
  const top = Math.max(520, 900 - winH / 2);
  const total = lines.reduce((a, l) => a + l.length + 1, 0);
  const typeFrames = Math.max(24, Math.min(frames * 0.62, total * 1.4));
  const t0 = 12, shown = mode === "static" || mode === "diff" ? total : Math.floor(interpolate(f, [t0, t0 + typeFrames], [0, total], clamp));
  const reveal = mode === "reveal" ? lines.map((_, i) => interpolate(f, [t0 + (i * typeFrames) / Math.max(1, lines.length), t0 + 8 + (i * typeFrames) / Math.max(1, lines.length)], [0, 1], clamp)) : null;
  const focus = hot.size > 0 && f > t0 + typeFrames * (mode === "type" ? 1 : 0.8);
  const enter = interpolate(f, [0, 14], [0, 1], { ...clamp, easing: EASE });
  let used = 0;
  const bg = col(project, "panel");
  return (
    <>
      <Kicker project={project} top={top - 76}>{pr.kicker}</Kicker>
      <div style={{ position: "absolute", left: 60, right: 60, top, height: winH, borderRadius: 26, background: alpha(bg, 0.97), border: `2px solid ${alpha(col(project, "text"), 0.12)}`, boxShadow: "0 30px 80px rgba(0,0,0,0.45)", opacity: enter, transform: `translateY(${(1 - enter) * 40}px) scale(${0.97 + enter * 0.03})`, overflow: "hidden" }}>
        <div style={{ height: 62, display: "flex", alignItems: "center", gap: 12, padding: "0 24px", background: alpha(col(project, "bg"), 0.55), borderBottom: `1px solid ${alpha(col(project, "text"), 0.1)}` }}>
          {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => <span key={c} style={{ width: 17, height: 17, borderRadius: 9, background: c }} />)}
          <span style={{ marginLeft: 14, fontFamily: MONO, fontSize: 24, color: col(project, "muted") }}>{pr.title || (terminal ? "Terminal" : "")}</span>
        </div>
        <div style={{ padding: "26px 0", fontFamily: MONO, fontSize, lineHeight: `${lh}px`, whiteSpace: "pre" }}>
          {lines.map((line, i) => {
            const before = used; used += line.length + 1;
            const isCmd = terminal && /^\s*\$/.test(line);
            const visibleChars = terminal && !isCmd ? (shown >= before ? line.length : 0) : Math.max(0, Math.min(line.length, shown - before));
            const text = line.slice(0, visibleChars);
            const typing = shown >= before && shown < before + line.length + 1 && mode === "type" && f % 30 < 18;
            const sign = mode === "diff" ? (line.startsWith("+") ? "+" : line.startsWith("-") ? "-" : "") : "";
            const lit = !focus || hot.has(i + 1);
            const rv = reveal ? reveal[i] : 1;
            const toks = isCmd ? [{ text: text, kind: "plain" as const }] : tokenize(text, terminal ? "text" : lang);
            return (
              <div key={i} style={{ display: "flex", padding: "0 26px 0 0", background: sign ? alpha(col(project, sign === "+" ? "primary" : "accent"), 0.16) : focus && hot.has(i + 1) ? alpha(col(project, "highlight"), 0.14) : "transparent", opacity: (lit ? 1 : 0.28) * rv, transform: `translateX(${(1 - rv) * 30}px)`, borderLeft: focus && hot.has(i + 1) ? `5px solid ${col(project, "highlight")}` : "5px solid transparent" }}>
                <span style={{ width: 70, textAlign: "right", paddingRight: 22, color: alpha(col(project, "text"), 0.3), flex: "none" }}>{terminal ? "" : i + 1}</span>
                <span>
                  {isCmd ? <><span style={{ color: col(project, "primary") }}>{text.match(/^\s*\$/)?.[0]}</span><span style={{ color: col(project, "text") }}>{text.replace(/^\s*\$/, "")}</span></> : toks.map((tk, k) => <span key={k} style={{ color: sign && k === 0 ? colourFor(project, "plain") : colourFor(project, tk.kind) }}>{tk.text}</span>)}
                  {typing ? <span style={{ display: "inline-block", width: fontSize * 0.55, height: fontSize * 1.15, background: col(project, "highlight"), verticalAlign: "text-bottom", marginLeft: 2 }} /> : null}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      {pr.note ? <div style={{ position: "absolute", left: 90, right: 90, top: top + winH + 44, textAlign: "center", fontSize: 40, fontWeight: 600, color: col(project, "text"), opacity: interpolate(f, [t0 + typeFrames, t0 + typeFrames + 12], [0, 1], clamp) }}>{pr.note}</div> : null}
    </>
  );
};
