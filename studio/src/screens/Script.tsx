import React, { useState } from "react";
import type { Ctx } from "../App";
import { Icon } from "../icons";
import { Items } from "./fields";
import { blank, move, split } from "../scriptEdit";

type Note = { title: string; url: string; text: string };

/* links and pasted text you want the script written from */
const OwnSources: React.FC<{ project: Ctx["project"]; update: Ctx["update"] }> = ({ project, update }) => {
  const notes: Note[] = (project as any).notes ?? [];
  const [entry, setEntry] = useState("");
  const add = () => {
    const value = entry.trim();
    const link = /^https?:\/\/\S+$/.test(value);
    update((p: any) => { p.notes = [...(p.notes ?? []), { title: link ? "" : value.split("\n")[0].slice(0, 60), url: link ? value : "", text: link ? "" : value }]; });
    setEntry("");
  };
  return (
    <div className="card">
      <b>Your sources{notes.length ? ` (${notes.length})` : ""}</b>
      <p className="muted">Paste a link or your own notes. They are read first, and the script can be written from them even when web search fails.</p>
      {notes.map((n, i) => (
        <div className="row" key={i}>
          <span className="grow clip">{n.url || n.text}</span>
          <button className="icononly" aria-label={`Remove source ${i + 1}`} onClick={() => update((p: any) => { p.notes.splice(i, 1); })}><Icon name="trash" /></button>
        </div>
      ))}
      <textarea aria-label="A link or notes" placeholder="https://… or paste text" value={entry} onChange={(e) => setEntry(e.target.value)} />
      <button disabled={!entry.trim() || notes.length >= 8} onClick={add}>Add source</button>
    </div>
  );
};

type TabId = string;

export const Script: React.FC<Ctx & { next: () => void; draft: () => void; hook: (i: number) => void }> = ({ project, update, run, busy, next, draft, hook }) => {
  const s = project.script;
  const report = project.scriptReport;
  const rules: { id: string; beat: number | null; text: string; fix: string }[] = (project as any).scriptChecks ?? [];
  const generate = () => {
    if (!s || window.confirm("Replace the current script? The video is rebuilt from the new one.")) run(`/projects/${project.id}/script`);
  };
  const edit = (i: number, fn: (b: any) => void) => update((p) => { fn(p.script.beats[i]); });
  const [tab, setTab] = useState<TabId>("overview");
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const carets = React.useRef<Record<string, { show?: number; say?: number }>>({});
  const caret = (id: string, field: "show" | "say") => (e: React.SyntheticEvent<HTMLTextAreaElement>) => {
    carets.current[id] = { ...carets.current[id], [field]: e.currentTarget.selectionStart };
  };
  const beats: any[] = s?.beats ?? [];
  const index = beats.findIndex((b) => b.id === tab);
  const reorder = (from: number, to: number) => update((p) => { p.script.beats = move(p.script.beats, from, to); });
  const insertAt = (i: number) => {
    const fresh = blank();
    update((p) => { p.script.beats.splice(i, 0, fresh); });
    setTab(fresh.id);
  };
  const splitAt = (i: number) => {
    update((p) => { const b = p.script.beats[i]; p.script.beats = split(p.script.beats, i, carets.current[b.id] ?? {}); });
    carets.current = {};
  };

  if (!s) {
    return (
      <div className="page narrow">
        <header className="centerhead"><h1>Script</h1><p className="muted">The app searches the web, reads a few pages and writes the script from them.</p></header>
        <OwnSources project={project} update={update} />
        <div className="actionbar">
          <span className="grow" />
          <button disabled={busy} onClick={draft}>Make the whole draft</button>
          <button className="primary" disabled={busy} onClick={generate}>Write the script</button>
        </div>
      </div>
    );
  }

  const pinned: [TabId, string, string][] = [["overview", "Overview", rules.length ? `${rules.length} to fix` : "Checks and hooks"], ["sources", "Sources", `${project.sources.length + ((project as any).notes?.length ?? 0)}`], ["caption", "Post caption", ""]];
  const b = beats[index];
  return (
    <div className="workspace">
      <div className="work-head">
        <div className="grow"><h1>{s.title || "Script"}</h1><p className="muted">Read it aloud. Fix anything that sounds wrong and check flagged numbers.</p></div>
        <button disabled={busy} onClick={generate}><Icon name="refresh" size={14} /> Write again</button>
        <button className="primary" disabled={busy} onClick={next}>Continue to voice <Icon name="arrow" size={14} /></button>
      </div>
      <div className="script-grid">
        <aside className="rail" aria-label="Script parts">
          <div className="rail-list" role="tablist" aria-orientation="vertical">
            {pinned.map(([id, name, meta]) => (
              <button key={id} role="tab" aria-selected={tab === id} className={"rail-item" + (tab === id ? " on" : "")} onClick={() => setTab(id)}>
                <span className="rail-title">{name}</span>{meta && <span className="rail-meta">{meta}</span>}
              </button>
            ))}
            <div className="rail-label">Beats <span className="muted">drag to reorder</span></div>
            {beats.map((x, n) => (
              <button key={x.id} role="tab" aria-selected={tab === x.id} draggable aria-label={`Beat ${n + 1}, ${x.role}`}
                className={"rail-item beat" + (tab === x.id ? " on" : "") + (drag === n ? " dragging" : "") + (over === n && drag !== null && drag !== n ? (drag < n ? " drop-after" : " drop-before") : "")}
                onClick={() => setTab(x.id)}
                onDragStart={(e) => { setDrag(n); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(n)); }}
                onDragEnd={() => { setDrag(null); setOver(null); }}
                onDragOver={(e) => { if (drag !== null) { e.preventDefault(); setOver(n); } }}
                onDrop={(e) => { e.preventDefault(); if (drag !== null && drag !== n) reorder(drag, n); setDrag(null); setOver(null); }}>
                <span className="grip" aria-hidden="true"><Icon name="grip" size={14} /></span>
                <span className="tc num">{String(n + 1).padStart(2, "0")}</span>
                <span className="rail-text"><span className="rail-title">{x.role}</span><span className="rail-meta clip">{x.show}</span></span>
                {x.flags?.length > 0 && !x.verified && <span className="dot warn" title="Numbers to check" />}
              </button>
            ))}
          </div>
          <div className="rail-foot"><button onClick={() => insertAt(beats.length)}><Icon name="plus" size={14} /> Add beat</button></div>
        </aside>

        <section className="pane" role="tabpanel">
          {tab === "overview" && (
            <div className="overview">
              {rules.length > 0
                ? <div className="note warn"><b>Script rules not met yet</b><ul>{rules.map((r) => <li key={r.id + r.beat}>{r.text} <span className="muted">{r.fix}</span></li>)}</ul></div>
                : report && <p className="note good">Passes the measurable script rules: length, hook, one request, loop, a concrete number.</p>}
              {s.aiWritten && <div className="flag">Written by the AI without web sources. Check any real names, dates and facts yourself before you publish.</div>}
              {report && (
                <div className="card">
                  <b>Hooks</b> <span className="muted">The score checks length, concreteness, stakes and word order. It is not a view prediction, and it is tuned for English.</span>
                  {report.hooks.map((h: any, i: number) => (
                    <div className="row" key={i}>
                      <button className={i === report.chosen ? "on" : ""} aria-label={i === report.chosen ? "Chosen hook" : `Use hook ${i + 1}`} disabled={busy} onClick={() => hook(i)}>{i === report.chosen ? <Icon name="check" size={14} /> : "Use"}</button>
                      <b className="tc">{h.score}</b><span className="grow">{h.show}</span><span className="muted">{h.name} · on screen: {h.onScreen}</span>
                    </div>
                  ))}
                  {report.review && (
                    <>
                      <div>Editor check: {Object.entries(report.review.scores).map(([k, v]) => `${k} ${v}/5`).join(" · ")}{report.rewritten ? " (rewritten once)" : ""}</div>
                      {report.review.swipe?.why && <div className="muted">Likely swipe point, beat {String(report.review.swipe.beat)}: {report.review.swipe.why}</div>}
                    </>
                  )}
                  <div className="muted">Estimated {Math.round(report.seconds ?? 0)}s. {(report.notes ?? []).join(" ")}</div>
                </div>
              )}
              <div className="grid">
                <label>Title card word<input value={s.subject ?? ""} onChange={(e) => update((p) => { p.script.subject = e.target.value; })} /></label>
                <label>Years<input value={s.years ?? ""} onChange={(e) => update((p) => { p.script.years = e.target.value; })} /></label>
                <label>Lesson card (must also be in the last line)<input value={s.lesson ?? ""} onChange={(e) => update((p) => { p.script.lesson = e.target.value; })} /></label>
              </div>
              <div className="row">
                <button disabled={busy} title="Rewrites the on-screen captions and the post caption as Hindi in English letters, from the voice text" onClick={() => run(`/projects/${project.id}/captions-hinglish`, {})}>Convert captions to Hinglish</button>
              </div>
            </div>
          )}

          {tab === "sources" && (
            <div>
              <OwnSources project={project} update={update} />
              <h2>Sources used</h2>
              {project.sources.map((x) => <div key={x.id} className="clip">{x.id} · {x.url ? <a href={/^https?:/.test(x.url) ? x.url : undefined} target="_blank" rel="noreferrer">{x.title || x.url}</a> : <span>{x.title} (your notes)</span>}</div>)}
              {!project.sources.length && <p className="muted">No sources were used.</p>}
            </div>
          )}

          {tab === "caption" && (
            <div>
              <label>Post caption<textarea rows={8} value={s.postCaption ?? ""} onChange={(e) => update((p) => { p.script.postCaption = e.target.value; })} /></label>
              <p className="muted">{(s.hashtags ?? []).join(" ")}</p>
            </div>
          )}

          {b && (
            <div className="beat-pane">
              <header className="detail-head">
                <div className="grow"><h2>{index + 1}. {b.role}</h2><p className="muted clip">Sources: {(b.sources ?? []).join(", ") || "none"}</p></div>
                <label className="check"><input type="checkbox" checked={!!b.verified} onChange={(e) => edit(index, (x) => { x.verified = e.target.checked; })} /> I verified this</label>
                <button onClick={() => insertAt(index)} title="Add an empty beat before this one"><Icon name="plus" size={14} /> Before</button>
                <button onClick={() => insertAt(index + 1)} title="Add an empty beat after this one"><Icon name="plus" size={14} /> After</button>
                <button onClick={() => splitAt(index)} title="Cut this beat in two at the cursor (in the middle when no spot is chosen)">Split</button>
                <button onClick={() => { update((p) => { p.script.beats.splice(index, 1); }); setTab(beats[index + 1]?.id ?? beats[index - 1]?.id ?? "overview"); }}><Icon name="trash" size={14} /> Delete</button>
              </header>
              {b.flags?.length > 0 && <div className="flag">Numbers not found in the cited sources: {b.flags.join(", ")}</div>}
              <div className="two">
                <label>Caption (Hinglish)<textarea rows={5} value={b.show} onSelect={caret(b.id, "show")} onChange={(e) => edit(index, (x) => { x.show = e.target.value; x.verified = false; })} /></label>
                <label>Voice (Devanagari). Change it together with the caption<textarea rows={5} value={b.say} onSelect={caret(b.id, "say")} onChange={(e) => edit(index, (x) => { x.say = e.target.value; })} /></label>
                <label>Series label<input value={b.chip ?? ""} onChange={(e) => edit(index, (x) => { x.chip = e.target.value; })} /></label>
                <label>Footage search<input value={b.footage ?? ""} onChange={(e) => edit(index, (x) => { x.footage = e.target.value; })} /></label>
              </div>
              {b.visual?.items && <Items value={b.visual.items} onChange={(v) => edit(index, (x) => { x.visual.items = v; })} />}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
