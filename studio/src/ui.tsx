/* Pieces every screen shares: the step heading, the live job panel and the error panel. */
import React, { useState } from "react";
import { AppError, Job, seconds, Step } from "./api";
import { Icon } from "./icons";

export const StepHead: React.FC<{ title: string; text: React.ReactNode; children?: React.ReactNode }> = ({ title, text, children }) => (
  <div className="stephead">
    <div className="grow"><h1>{title}</h1><p className="muted">{text}</p></div>
    {children && <div className="row">{children}</div>}
  </div>
);

const NAMES: Record<string, string> = {
  script: "Writing the script", draft: "Making your draft", build: "Updating the video", render: "Exporting", topics: "Finding story ideas",
  trends: "Researching trends", footage: "Cutting a clip", refind: "Finding footage", preview: "Making a voice sample", design: "Designing voices",
  voices: "Reading the voice list", refit: "Fitting footage to the new size", cutwords: "Cutting the voice", voicefx: "Cleaning the voice", recut: "Re-cutting the clip", "ai-edit": "AI is editing the scene", graphic: "AI is designing the graphic", test: "Testing the AI connection",
};
export const jobName = (kind: string) => NAMES[kind] ?? kind;

export const StepList: React.FC<{ steps: Step[] }> = ({ steps }) => (
  <ol className="steps">
    {steps.map((s, i) => (
      <li key={i} className={s.status}>
        <span className="state">{s.status === "running" ? <i className="spin" /> : s.status === "done" ? <Icon name="check" size={14} /> : <Icon name="alert" size={14} />}</span>
        <span className="grow"><b>{s.title}</b>{(s.live || s.detail) && <em>{s.live || s.detail}</em>}</span>
        <span className="tc">{seconds(s.seconds)}</span>
      </li>
    ))}
  </ol>
);

export const Totals: React.FC<{ totals: { label: string; seconds: number }[] }> = ({ totals }) => {
  const max = Math.max(0.1, ...totals.map((t) => t.seconds));
  return (
    <div className="totals">
      {totals.map((t) => <React.Fragment key={t.label}><span>{t.label}</span><i style={{ width: `${(t.seconds / max) * 100}%` }} /><span className="tc">{seconds(t.seconds)}</span></React.Fragment>)}
    </div>
  );
};

export const JobPanel: React.FC<{ job: Job; stop: () => void }> = ({ job, stop }) => {
  const [open, setOpen] = useState(false);
  const steps = job.steps ?? [];
  const now = [...steps].reverse().find((s) => s.status === "running");
  return (
    <section className="jobpanel" aria-label="Current task">
      <div className="row">
        <i className="spin" />
        <b>{jobName(job.kind)}</b>
        <span className="grow" role="status">{job.status === "queued" ? "waiting for the task before it" : now ? now.title : job.message}
          {now && <span className="muted"> · {seconds(now.seconds)}{now.live ? ` · ${now.live}` : ""}</span>}</span>
        <span className="tc" title="Total time">{seconds(job.elapsed)}</span>
        <button aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide details" : "Details"}</button>
        <button onClick={stop}><Icon name="stop" size={12} /> Stop</button>
      </div>
      <progress value={job.progress} max={1} aria-label="Progress" />
      {(job.warnings ?? []).slice(-2).map((w) => <div className="note warn" key={w}>{w}</div>)}
      {open && <div className="jobdetails"><StepList steps={steps} />{job.totals && job.totals.length > 0 && <Totals totals={job.totals} />}</div>}
    </section>
  );
};

/* copies text to the clipboard (works on plain http too) and says so */
export const copyText = async (text: string) => {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  const t = document.createElement("textarea"); t.value = text; t.style.position = "fixed"; t.style.opacity = "0"; document.body.appendChild(t); t.select();
  let ok = false; try { ok = document.execCommand("copy"); } catch { /* ignore */ } t.remove(); return ok;
};
export const CopyButton: React.FC<{ text: string | (() => string); label?: string }> = ({ text, label = "Copy" }) => {
  const [done, setDone] = React.useState("");
  return <button type="button" className="copybtn" onClick={async (e) => { e.preventDefault(); e.stopPropagation(); const ok = await copyText(typeof text === "function" ? text() : text); setDone(ok ? "Copied" : "Select and copy by hand"); setTimeout(() => setDone(""), 1800); }}>{done || label}</button>;
};

export const ErrorPanel: React.FC<{ error: AppError; retry?: () => void; settings: () => void; activity: () => void; close: () => void }> = ({ error, retry, settings, activity, close }) => (
  <section className="errorpanel" role="alert">
    <Icon name="alert" size={20} />
    <div className="grow">
      <b>{error.message}</b>
      {error.hint && <div>{error.hint}</div>}
      <div className="row">
        {retry && <button className="primary" onClick={retry}><Icon name="refresh" size={14} /> Try again</button>}
        <button onClick={settings}>Open settings</button>
        <button onClick={activity}>See what happened</button>
        <CopyButton label="Copy error" text={() => [error.message, error.hint, error.detail].filter(Boolean).join("\n\n")} />
      </div>
      {error.detail && <details><summary>Technical details</summary><pre>{error.detail}</pre></details>}
    </div>
    <button className="icononly" aria-label="Dismiss" onClick={close}><Icon name="x" /></button>
  </section>
);
