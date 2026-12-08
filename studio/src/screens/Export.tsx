import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import type { Ctx } from "../App";
import { FORMATS } from "../video/types";
import { Icon } from "../icons";
import { StepHead } from "../ui";

export const Export: React.FC<Ctx> = ({ project, update, run, busy }) => {
  const [files, setFiles] = useState<{ file: string; qc?: { check: string; value: string; ok: boolean }[] }[]>([]);
  const [format, setFormat] = useState(project.format ?? "9:16");
  const [picked, setPicked] = useState<string[]>([]);
  type Done = { file: string; name: string; bytes: number; at: number };
  const [done, setDone] = useState<{ folder: string; files: Done[] }>({ folder: "", files: [] });
  const [copied, setCopied] = useState("");
  const list = useCallback(() => { api<{ folder: string; files: Done[] }>(`/projects/${project.id}/renders`).then(setDone).catch(() => {}); }, [project.id]);
  useEffect(list, [list]);
  const go = async (opts: object) => {
    const r = await run(`/projects/${project.id}/render`, opts);
    if (r) setFiles((f) => [r, ...f]);
    list();
  };
  const link = (file: string) => `${window.location.origin}/media/${project.id}/${file}`;
  const copy = async (file: string) => {
    try { await navigator.clipboard.writeText(link(file)); setCopied(file); setTimeout(() => setCopied(""), 2000); } catch { window.prompt("Copy this link", link(file)); }
  };
  const blockers = project.blockers ?? [];
  const caption = [project.script?.postCaption, (project.script?.hashtags ?? []).join(" "), project.credits?.length ? "Footage: " + project.credits.join("; ") : ""].filter(Boolean).join("\n\n");
  return (
    <div className="page">
      <StepHead title="Export" text={blockers.length ? "A few things need your attention before the video can be exported." : "Render the video file, then copy the post caption."} />
      {blockers.map((b) => <div className="flag" key={b}>{b}</div>)}
      {(project.overlayFlags ?? []).map((x) => (
        <button key={x.scene} onClick={() => update((p) => { const s = p.scenes.find((v) => v.id === x.scene); if (s) s.checkedNumbers = [...(s.checkedNumbers ?? []), ...x.numbers]; })}>
          I checked scene {x.index}: {x.numbers.join(", ")}
        </button>
      ))}
      <div className="row">
        <select aria-label="Video size" value={format} onChange={(e) => setFormat(e.target.value)}>{Object.entries(FORMATS).map(([k, f]) => <option key={k} value={k}>{f.name} · {f.use}{k === (project.format ?? "9:16") ? " (this reel)" : " (re-cropped)"}</option>)}</select>
        <button className="primary" disabled={busy || blockers.length > 0} onClick={() => go({ format })}>Render video</button>
        <button disabled={busy || blockers.length > 0} onClick={() => go({ kind: "still", format })}>Render end frame (PNG)</button>
      </div>
      {(project.warnings ?? []).map((w) => <div className="flag" key={w}>{w}</div>)}
      {project.scenes.some((x) => x.shots.some((c) => String(c.license).startsWith("unverified"))) && (
        <label className="check"><span><input type="checkbox" checked={!!project.rightsConfirmed} onChange={(e) => update((p) => { p.rightsConfirmed = e.target.checked; })} /> I may use the footage marked “unverified”</span></label>
      )}
      <h3>Cut-down: pick scenes (about 9 s for a teaser)</h3>
      <div className="row">
        {project.scenes.map((s, i) => (
          <label className="check" key={s.id}><input type="checkbox" checked={picked.includes(s.id)} onChange={(e) => setPicked((p) => e.target.checked ? [...p, s.id] : p.filter((x) => x !== s.id))} /> {i + 1} ({s.duration.toFixed(1)}s)</label>
        ))}
      </div>
      <div className="row">
        <button disabled={!project.scenes.length} onClick={() => setPicked([project.scenes[0].id])}>Preset: hook teaser</button>
        <button disabled={project.scenes.length < 3} onClick={() => setPicked(project.scenes.slice(-2).map((s) => s.id))}>Preset: fall + lesson</button>
        <button disabled={busy || !picked.length || blockers.length > 0} onClick={() => go({ format, scenes: picked })}>Render cut-down ({project.scenes.filter((s) => picked.includes(s.id)).reduce((a, s) => a + s.duration, 0).toFixed(1)}s)</button>
      </div>
      {files.map((f) => (
        <div className="card" key={f.file}>
          <a href={`/media/${project.id}/${f.file}`} download>{f.file}</a>
          {f.file.endsWith(".mp4") && <video src={`/media/${project.id}/${f.file}`} controls style={{ maxHeight: 420, display: "block" }} />}
          {f.qc && <div>{f.qc.map((q) => <div key={q.check} className={q.ok ? "muted" : "flag"}><Icon name={q.ok ? "check" : "x"} size={12} /> {q.check}: {q.value}</div>)}</div>}
        </div>
      ))}
      <h3>Rendered videos</h3>
      {done.files.length === 0 && <p className="muted">Nothing rendered yet. Press Render video above.</p>}
      {done.files.map((f) => (
        <div className="card" key={f.file}>
          <div className="row">
            <b className="grow">{f.name}</b>
            <span className="muted">{(f.bytes / 1048576).toFixed(1)} MB · {new Date(f.at * 1000).toLocaleString()}</span>
          </div>
          <div className="row">
            <a href={link(f.file)} target="_blank" rel="noreferrer">Open</a>
            <a href={link(f.file)} download={f.name}>Download</a>
            <button onClick={() => copy(f.file)}>{copied === f.file ? "Link copied" : "Copy link"}</button>
          </div>
        </div>
      ))}
      {done.folder && <p className="muted">Saved on this computer in: <code>{done.folder}</code>. The link works on this computer while the app is running.</p>}
      <h3>Post caption</h3>
      <textarea readOnly rows={8} value={caption} />
    </div>
  );
};
