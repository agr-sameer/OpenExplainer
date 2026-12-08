/* Every reel in one place: pick one on the left, see everything about it on the right. */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { Icon } from "../icons";
import type { Tab } from "../App";

type Row = { id: string; topic: string; created: number; updated: number; language?: string; script: boolean; scenes: number; approved: number; seconds: number };
type Full = { id: string; topic: string; language?: string; script: any; scenes: any[]; approvedScenes?: string[]; voice: { engine: string; name: string }; sources: { id: string; title: string; url: string }[] };
type Render = { file: string; name: string; bytes: number; at: number };

const stage = (r: Row) => (!r.script ? "Topic" : !r.scenes ? "Script ready" : r.approved === r.scenes ? "Approved" : "In review");
const mb = (n: number) => (n / 1048576).toFixed(1) + " MB";

export const Projects: React.FC<{ current?: string; open: (id: string, go?: Tab) => void; fresh: () => void; forgot: (id: string) => void; fail: (e: unknown) => void }> = ({ current, open, fresh, forgot, fail }) => {
  const [list, setList] = useState<Row[] | null>(null);
  const [pick, setPick] = useState(current ?? "");
  const [find, setFind] = useState("");
  const [full, setFull] = useState<Full | null>(null);
  const [renders, setRenders] = useState<Render[]>([]);
  const load = useCallback(() => api<Row[]>("/projects").then((r) => { setList(r); setPick((p) => (r.some((x) => x.id === p) ? p : r[0]?.id ?? "")); }).catch(fail), [fail]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    setFull(null); setRenders([]);
    if (!pick) return;
    api<Full>("/projects/" + pick).then(setFull).catch(fail);
    api<{ files: Render[] }>(`/projects/${pick}/renders`).then((r) => setRenders(r.files)).catch(() => {});
  }, [pick, fail]);
  const shown = useMemo(() => (list ?? []).filter((r) => r.topic.toLowerCase().includes(find.toLowerCase())), [list, find]);
  const row = list?.find((r) => r.id === pick);
  const remove = async () => {
    if (!row || !window.confirm(`Delete “${row.topic}” and every file made for it? This cannot be undone.`)) return;
    try { await api("/projects/" + row.id, undefined, "DELETE"); forgot(row.id); load(); } catch (e) { fail(e); }
  };
  const beats: any[] = full?.script?.beats ?? [];
  return (
    <div className="split-page">
      <aside className="rail" aria-label="Reels">
        <div className="rail-head">
          <b>Projects</b>
          <button className="primary" onClick={fresh}><Icon name="plus" size={14} /> New reel</button>
        </div>
        <input aria-label="Search reels" placeholder="Search" value={find} onChange={(e) => setFind(e.target.value)} />
        <div className="rail-list" role="tablist" aria-orientation="vertical">
          {list === null && <p role="status"><i className="spin" /> Loading</p>}
          {shown.map((r) => (
            <button key={r.id} role="tab" aria-selected={pick === r.id} className={"rail-item" + (pick === r.id ? " on" : "")} onClick={() => setPick(r.id)}>
              <span className="rail-title clip">{r.topic}</span>
              <span className="rail-meta">{stage(r)} · {new Date(r.updated * 1000).toLocaleDateString()}</span>
            </button>
          ))}
          {list && !shown.length && <p className="empty">{list.length ? "No reel matches" : "Your reels appear here"}</p>}
        </div>
      </aside>
      <section className="pane" aria-label="Reel details">
        {row && full ? (
          <div className="detail">
            <header className="detail-head">
              <div className="grow"><h1>{full.topic}</h1>
                <p className="muted">{full.language || "hinglish"} · {row.scenes ? `${row.scenes} scenes, ${row.seconds}s` : "no video yet"} · {full.voice.engine} voice{current === row.id ? " · open now" : ""}</p></div>
              <button onClick={remove}><Icon name="trash" size={14} /> Delete</button>
            </header>
            <ol className="progress" aria-label="Progress">
              {([["Script", full.script ? "Written" : "Not written", "Script"], ["Voice and draft", row.scenes ? `${row.scenes} scenes` : "Not made", "Voice"],
                ["Review", row.scenes ? `${row.approved} of ${row.scenes} approved` : "Waiting", "Voice"], ["Export", renders.length ? `${renders.length} file${renders.length > 1 ? "s" : ""}` : "None yet", "Export"]] as const).map(([name, state, go], i) => (
                <li key={name}><button disabled={name !== "Script" && !full.script} onClick={() => open(row.id, go as Tab)}><span className="tc">{String(i + 1).padStart(2, "0")}</span><b>{name}</b><span className="muted">{state}</span></button></li>
              ))}
            </ol>
            <div className="row">
              <button className="primary" onClick={() => open(row.id)}>Open reel <Icon name="arrow" size={14} /></button>
              <button disabled={!row.scenes} onClick={() => open(row.id, "Edit")}>Open in editor</button>
            </div>
            <div className="detail-cols">
              <div>
                <h2>Script</h2>
                {!beats.length && <p className="muted">No script yet.</p>}
                <ol className="beatlist">{beats.map((b, i) => <li key={b.id}><span className="tc">{String(i + 1).padStart(2, "0")}</span><span>{b.show}</span></li>)}</ol>
                {full.script?.postCaption && <><h2>Post caption</h2><p className="muted prewrap">{full.script.postCaption}</p></>}
              </div>
              <div>
                <h2>Videos</h2>
                {!renders.length && <p className="muted">Nothing exported yet.</p>}
                {renders.map((f) => (
                  <div className="row" key={f.file}>
                    <a className="grow clip" href={`/media/${full.id}/${f.file}`} target="_blank" rel="noreferrer">{f.name}</a>
                    <span className="muted tc">{mb(f.bytes)}</span>
                  </div>
                ))}
                <h2>Sources</h2>
                {!full.sources.length && <p className="muted">None.</p>}
                {full.sources.map((x) => <div key={x.id} className="clip">{x.url ? <a href={/^https?:/.test(x.url) ? x.url : undefined} target="_blank" rel="noreferrer">{x.title || x.url}</a> : <span>{x.title} (your notes)</span>}</div>)}
              </div>
            </div>
          </div>
        ) : <p className="empty">{list && !list.length ? "No reels yet. Start one from Topic." : "Select a reel"}</p>}
      </section>
    </div>
  );
};
