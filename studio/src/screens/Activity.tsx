/* What the app did, and how long each part took. */
import React, { useEffect, useState } from "react";
import { api, Job, seconds } from "../api";
import { Icon } from "../icons";
import { CopyButton, jobName, StepHead, StepList, Totals } from "../ui";

export const Activity: React.FC<{ fail: (e: unknown) => void }> = ({ fail }) => {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [picked, pick] = useState("");
  const [job, setJob] = useState<Job | null>(null);
  const [log, setLog] = useState<{ lines: string[]; file: string } | null>(null);
  const current = picked || jobs[0]?.id;

  useEffect(() => {
    let alive = true;
    const load = () => api<Job[]>("/jobs").then((j) => alive && setJobs(j)).catch(fail);
    load();
    const t = window.setInterval(load, 2000);
    return () => { alive = false; window.clearInterval(t); };
  }, [fail]);
  const live = jobs.find((j) => j.id === current);
  useEffect(() => { if (current) api<Job>("/jobs/" + current).then(setJob).catch(() => setJob(null)); }, [current, live?.status, live?.elapsed]);

  return (
    <div className="page wide">
      <StepHead title="Activity" text="Every task since the app started, where its time went, and the log to send if something breaks.">
        <a className="button" href="/api/logs/download"><Icon name="download" size={14} /> Download log file</a>
      </StepHead>
      {!jobs.length && <p className="empty">No tasks yet. Write a script or research trends and it will show here.</p>}
      <div className="activity">
        <ul>
          {jobs.map((j) => (
            <li key={j.id}>
              <button className={j.id === current ? "on" : ""} onClick={() => pick(j.id)}>
                <b>{jobName(j.kind)}</b>
                <span>{new Date((j.created ?? 0) * 1000).toLocaleTimeString()} · {j.status === "error" ? "failed" : j.status} · {seconds(j.elapsed)}</span>
              </button>
            </li>
          ))}
        </ul>
        {job && jobs.length > 0 && (
          <section>
            {job.error && <div className="note warn"><b>{job.error.message}</b> {job.error.hint} <CopyButton label="Copy error" text={() => [job.error!.message, job.error!.hint, job.error!.detail].filter(Boolean).join("\n\n")} /></div>}
            {(job.totals ?? []).length > 0 && <><h2>Where the time went</h2><Totals totals={job.totals!} /></>}
            <h2>Steps</h2>
            <StepList steps={job.steps ?? []} />
            <details><summary>Full log of this task ({job.log?.length ?? 0} lines)</summary>
              <CopyButton label="Copy log" text={() => (job.log ?? []).map((l) => `${l.t.toFixed(1).padStart(7)}s  ${l.level === "info" ? "" : l.level.toUpperCase() + " "}${l.text}`).join("\n")} />
              <pre>{(job.log ?? []).map((l) => `${l.t.toFixed(1).padStart(7)}s  ${l.level === "info" ? "" : l.level.toUpperCase() + " "}${l.text}`).join("\n")}</pre>
            </details>
            {job.error?.detail && <details><summary>Technical details of the failure</summary><CopyButton label="Copy details" text={job.error.detail!} /><pre>{job.error.detail}</pre></details>}
          </section>
        )}
      </div>
      <details onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) api<{ lines: string[]; file: string }>("/logs?lines=400").then(setLog).catch(fail); }}>
        <summary>App log (last 400 lines)</summary>
        {log && <><p className="muted">File: {log.file}. API keys are never written to it. <CopyButton label="Copy log" text={() => log.lines.join("\n")} /></p><pre>{log.lines.join("\n")}</pre></>}
      </details>
    </div>
  );
};
