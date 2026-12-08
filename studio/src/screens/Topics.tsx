import React, { useEffect, useState } from "react";
import { api } from "../api";
import { FORMATS } from "../video/types";
import { Icon } from "../icons";

const LENGTHS = [30, 45, 55, 60, 90, 120, 180, 300, 600, 900];
type Idea = { topic: string; angle: string; hook: string; why: string };
type Trend = {
  trend: string; what: string; lifecycle: string; total: number; verdict: string; postBy: string; risk: string; recommended: number;
  scores: Record<string, number>;
  angles: { angle: string; why: string; format: string; hook: string; effort: string }[];
  headlines: { title: string; url: string; date: string }[];
};
type Props = { open: (id: string) => void; draft: (id: string) => void; run: (path: string, body?: unknown) => Promise<any>; busy: boolean; fail: (e: unknown) => void };

/* results survive switching screens */
const memory: { ideas: Idea[]; trends: { trends: Trend[]; checked: string } | null; theme: string } = { ideas: [], trends: null, theme: "" };
const listeners = new Set<() => void>();
/* a result that arrives while another screen is open is kept here and shown when you come back */
const keep = (patch: Partial<typeof memory>) => { Object.assign(memory, patch); listeners.forEach((f) => f()); };

export const Topics: React.FC<Props> = ({ open, draft, run, busy, fail }) => {
  const [theme, setTheme] = useState(memory.theme);
  const [topic, setTopic] = useState("");
  const [seconds, setSeconds] = useState(55);
  const [format, setFormat] = useState(() => { try { return localStorage.getItem("oe.format") || "9:16"; } catch { return "9:16"; } });
  const pickFormat = (f: string) => { setFormat(f); try { localStorage.setItem("oe.format", f); } catch { /* private mode */ } };
  const [source, setSource] = useState(() => { try { return localStorage.getItem("oe.source") || "auto"; } catch { return "auto"; } });
  const pickSource = (v: string) => { setSource(v); try { localStorage.setItem("oe.source", v); } catch { /* private mode */ } };
  const [language, setLanguage] = useState(() => { try { return localStorage.getItem("oe.language") || "hinglish"; } catch { return "hinglish"; } });
  const pickLanguage = (l: string) => { setLanguage(l); try { localStorage.setItem("oe.language", l); } catch { /* private mode */ } };
  const [ideas, setIdeas] = useState<Idea[]>(memory.ideas);
  const [trends, setTrends] = useState(memory.trends);
  const [list, setList] = useState<{ id: string; topic: string; updated: number }[] | null>(null);
  Object.assign(memory, { ideas, trends, theme });
  useEffect(() => {
    const sync = () => { setIdeas(memory.ideas); setTrends(memory.trends); };
    listeners.add(sync);
    sync();
    return () => { listeners.delete(sync); };
  }, []);

  useEffect(() => { api("/projects").then(setList).catch(fail); }, [fail]);

  const create = async (t: string, angle = "", full = false) => {
    try {
      const id = (await api("/projects", { topic: t, angle, seconds, language, source, format })).id;
      full ? draft(id) : open(id);
    } catch (e) { fail(e); }
  };
  const buttons = (t: string, angle: string) => (
    <div className="row">
      <button className="primary" disabled={busy} onClick={() => create(t, angle)}>Start with this <Icon name="arrow" size={14} /></button>
      <button disabled={busy} title="Script, voice, graphics and footage without stopping" onClick={() => create(t, angle, true)}>Make the whole draft</button>
    </div>
  );

  return (
    <div className="page narrow topics">
      <section>
        <header className="centerhead"><h1>What is your reel about?</h1><p className="muted">Type a topic, or let the app look for one. Next you check the script, choose a voice and watch the draft.</p></header>
        <form className="card hero" onSubmit={(e) => { e.preventDefault(); if (topic.trim() && !busy) create(topic.trim()); }}>
          <label>Topic<input value={topic} placeholder="e.g. How black holes work, or why sleep matters" onChange={(e) => setTopic(e.target.value)} /></label>
          <div className="row" role="radiogroup" aria-label="Language of the reel">
            <span className="muted">Language</span>
            {([["english", "English"], ["hindi", "हिन्दी Hindi"], ["hinglish", "Hinglish"]] as const).map(([k, l]) => (
              <button type="button" key={k} role="radio" aria-checked={language === k} className={language === k ? "primary" : ""} onClick={() => pickLanguage(k)}>{l}</button>
            ))}
          </div>
          <div className="row">
            <label className="check">Length
              <select value={LENGTHS.includes(seconds) ? seconds : "custom"} onChange={(e) => e.target.value !== "custom" && setSeconds(+e.target.value)}>
                {LENGTHS.map((s) => <option key={s} value={s}>{s < 120 ? `${s} seconds` : `${s / 60} minutes`}</option>)}
                <option value="custom">Custom</option>
              </select>
              {!LENGTHS.includes(seconds) && <input aria-label="Length in seconds" type="number" min={10} max={7200} value={seconds} style={{ width: 90 }} onChange={(e) => setSeconds(Math.max(10, +e.target.value || 10))} />}
            </label>
            <label className="check">Size
              <select aria-label="Video size" value={format} onChange={(e) => pickFormat(e.target.value)}>{Object.entries(FORMATS).map(([k, f]) => <option key={k} value={k}>{f.name}</option>)}</select>
            </label>
            <label className="check">Facts from
              <select value={source} onChange={(e) => pickSource(e.target.value)}>
                <option value="auto">Web, or AI if nothing found</option>
                <option value="web">Web only</option>
                <option value="ai">AI writes it (stories)</option>
              </select>
            </label>
            <span className="grow" />
            <button type="button" disabled={busy || !topic.trim()} title="Script, voice, graphics and footage without stopping" onClick={() => create(topic.trim(), "", true)}>Make the whole draft</button>
            <button type="submit" className="primary" disabled={busy || !topic.trim()}>Continue to script <Icon name="arrow" size={14} /></button>
          </div>
        </form>
        <h2 className="centered">Need an idea?</h2>
        <div className="row">
          <input aria-label="Theme" placeholder="Theme, e.g. space, sleep, street food (optional)" value={theme} onChange={(e) => setTheme(e.target.value)} />
          <button disabled={busy} onClick={async () => { const r = await run("/trends", { theme, language }); if (r) keep({ trends: r }); }}>Research trends</button>
          <button disabled={busy} onClick={async () => { const r = await run("/topics", { theme, language }); if (r) keep({ ideas: r }); }}>Story ideas</button>
        </div>
        {trends && <p className="muted">Checked {trends.checked}. Scores are the AI's judgement; open a headline to confirm it is still live before posting.</p>}
        {trends?.trends.map((t) => (
          <div className={"card" + (t.verdict === "ride" ? " good" : "")} key={t.trend}>
            <div className="row"><b className="grow">{t.trend}</b><span className={"badge " + (t.verdict === "ride" ? "ready" : "")}>{t.verdict === "ride" ? "Ride it" : "Skip"} · {t.total}/20 · {t.lifecycle}</span></div>
            <div>{t.what}</div>
            <div className="muted">relevance {t.scores.relevance} · audience {t.scores.audience} · safety {t.scores.risk} · speed {t.scores.speed}{t.postBy ? ` · post ${t.postBy}` : ""}</div>
            {t.headlines.map((h) => <div key={h.url} className="muted"><a href={/^https?:/.test(h.url) ? h.url : undefined} target="_blank" rel="noreferrer">{h.title}</a> {h.date.slice(0, 16)}</div>)}
            {t.risk && <div className="flag">Risk: {t.risk}</div>}
            {t.verdict === "ride" && t.angles.map((a, i) => (
              <div className="card" key={i}>
                <b>{i === t.recommended ? "Recommended: " : ""}{a.angle}</b>
                <div>“{a.hook}”</div>
                <div className="muted">{a.why} · {a.format} · effort {a.effort}</div>
                {buttons(t.trend, a.angle)}
              </div>
            ))}
          </div>
        ))}
        {ideas.map((i) => (
          <div className="card" key={i.topic}>
            <b>{i.topic}</b>
            <div>{i.angle}</div>
            <div className="muted">“{i.hook}” · {i.why}</div>
            {buttons(i.topic, i.angle)}
          </div>
        ))}
      </section>
      {list && list.length > 0 && (
        <section>
          <h2 className="centered">Recent reels</h2>
          {list.slice(0, 4).map((p) => <button className="card reel" key={p.id} onClick={() => open(p.id)}><b className="clip">{p.topic}</b><span className="muted">{new Date(p.updated * 1000).toLocaleDateString()}</span></button>)}
        </section>
      )}
    </div>
  );
};
