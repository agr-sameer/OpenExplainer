import React, { useCallback, useEffect, useRef, useState } from "react";
import { api, AppError, follow, Job } from "./api";
import { Icon } from "./icons";
import type { Project } from "./video/types";
import { Activity } from "./screens/Activity";
import { Editor } from "./screens/Editor";
import { Export } from "./screens/Export";
import { Script } from "./screens/Script";
import { Settings } from "./screens/Settings";
import { Topics } from "./screens/Topics";
import { VoiceReview } from "./screens/VoiceReview";
import { Projects } from "./screens/Projects";
import { Voices } from "./screens/Voices";
import { ErrorPanel, JobPanel } from "./ui";

export type Ctx = {
  project: Project;
  update: (fn: (p: Project) => void) => void;
  run: (path: string, body?: unknown) => Promise<any>;
  busy: boolean;
  fail: (e: unknown) => void;
};

const STEPS = ["Topic", "Script", "Voice", "Edit", "Export"] as const;
const STEP_LABEL: Record<string, string> = { Voice: "Voice and review" };
export type Tab = (typeof STEPS)[number] | "Voice lab" | "Activity" | "Settings" | "Projects";
/* the parts of a project you edit: what undo restores */
const EDITS = ["brand", "voice", "captions", "audio", "script", "scenes", "seriesTag", "tracks", "notes", "markers"] as const;
const snapshot = (p: Project) => structuredClone(Object.fromEntries(EDITS.map((k) => [k, (p as any)[k]])));

/** Why a step cannot be opened yet ("" = it can). */
const locked = (step: string, p: Project | null) =>
  step === "Topic" ? ""
    : !p ? "Choose or create a reel first"
    : step === "Script" ? ""
    : !p.script ? "Write the script first"
    : step === "Voice" ? ""
    : !p.scenes.length ? "Make the draft video first (Voice step)" : "";

const done = (step: string, p: Project | null) => {
  if (!p) return false;
  if (step === "Topic") return true;
  if (step === "Script") return !!p.script;
  if (step === "Voice") return p.scenes.length > 0 && (p.approvedScenes?.length ?? 0) === p.scenes.length;
  return false;
};

export const App: React.FC = () => {
  const [tab, setTab] = useState<Tab>("Topic");
  const [project, setProject] = useState<Project | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [saved, setSaved] = useState(true);
  const [focus, setFocus] = useState("");
  const [missing, setMissing] = useState<{ label: string; fix: string }[]>([]);
  const [, bump] = useState(0);
  const ref = useRef<Project | null>(null);
  const timer = useRef<number>(0);
  const dirty = useRef(false);
  const past = useRef<any[]>([]);
  const future = useRef<any[]>([]);
  const lastPush = useRef(0);
  const retry = useRef<null | (() => void)>(null);
  ref.current = project;

  const fail = useCallback((e: unknown) => {
    retry.current = null;
    setError(e instanceof AppError ? e : new AppError(e instanceof Error ? e.message : String(e)));
  }, []);
  const forget = () => { past.current = []; future.current = []; };

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const p = ref.current;
    if (!p || !dirty.current) return;
    dirty.current = false;
    const fresh = await api<Project>("/projects/" + p.id, p, "PUT");
    // keep newer local edits; only take what the server computes
    if (!dirty.current) { ref.current = fresh; setProject(fresh); setSaved(true); }
  }, []);

  const show = useCallback((p: Project | null) => { ref.current = p; setProject(p); }, []);

  const open = useCallback(async (id: string, go?: Tab) => {
    try {
      await flush();
      forget();
      const p = await api<Project>("/projects/" + id);
      show(p);
      setTab(go ?? (p.scenes.length || p.script ? "Voice" : "Script"));
    } catch (e) { fail(e); }
  }, [flush, fail, show]);

  const apply = useCallback((next: Project) => {
    ref.current = next;
    dirty.current = true;
    setSaved(false);
    setProject(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => flush().catch(fail), 900);
  }, [flush, fail]);

  const update = useCallback((fn: (p: Project) => void) => {
    if (!ref.current) return;
    // one undo step per burst of changes (a drag, a typed word)
    if (Date.now() - lastPush.current > 600) past.current = [...past.current.slice(-59), snapshot(ref.current)];
    lastPush.current = Date.now();
    future.current = [];
    const next = structuredClone(ref.current);
    fn(next);
    apply(next);
    bump((n) => n + 1);
  }, [apply]);

  const travel = useCallback((from: React.MutableRefObject<any[]>, to: React.MutableRefObject<any[]>) => {
    if (!ref.current || !from.current.length) return;
    to.current.push(snapshot(ref.current));
    lastPush.current = 0;
    apply({ ...ref.current, ...structuredClone(from.current.pop()) });
    bump((n) => n + 1);
  }, [apply]);
  const undo = useCallback(() => travel(past, future), [travel]);
  const redo = useCallback(() => travel(future, past), [travel]);

  /* reload the open project (a job may have changed it, even one that then failed) */
  const reload = useCallback(async () => {
    const id = ref.current?.id;
    if (!id) return;
    forget();
    show(await api<Project>("/projects/" + id));
  }, [show]);

  const watch = useCallback(async (start: () => Promise<Job>, touches: (id: string) => boolean) => {
    setError(null);
    setBusy(true);
    try {
      await flush();
      return await follow(await start(), setJob);
    } catch (e) { fail(e); return null; }
    finally {
      const id = ref.current?.id;
      if (id && touches(id)) await reload().catch(fail);
      setBusy(false);
      setJob(null);
    }
  }, [flush, fail, reload]);

  const run = useCallback(async (path: string, body: unknown = {}) => {
    const result = await watch(() => api<Job>(path, body), (id) => path.includes(id));
    if (result === null) retry.current = () => { run(path, body); };
    return result;
  }, [watch]);

  const stop = useCallback(() => { if (job) api(`/jobs/${job.id}/cancel`, {}).catch(fail); }, [job, fail]);

  /* a server-side change to the open project (approve, swap hook, a voice take) */
  const act = useCallback(async (path: string, body: unknown, method?: string) => {
    try {
      await flush();
      const r = await api<any>(path, body, method);
      show(r.project ?? r);
      return r;
    } catch (e) { fail(e); return null; }
  }, [flush, fail, show]);

  /* one button: script, voice, graphics, footage */
  const makeDraft = useCallback(async (id: string) => {
    await open(id, "Script");
    if (await run(`/projects/${id}/draft`)) setTab("Voice");
  }, [open, run]);

  /* a task started before the page was reloaded keeps being shown */
  useEffect(() => {
    api<Job[]>("/jobs").then((list) => {
      const live = list.find((j) => j.status === "running" || j.status === "queued");
      if (live) watch(() => api<Job>("/jobs/" + live.id), () => true);
    }).catch(() => {});
  }, []); // eslint-disable-line

  useEffect(() => {
    api<{ items: { label: string; fix: string; ok: boolean; needed: boolean }[] }>("/readiness")
      .then((r) => setMissing(r.items.filter((i) => i.needed && !i.ok))).catch(() => {});
  }, [tab === "Topic"]); // eslint-disable-line

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault(); };
    const keys = (e: KeyboardEvent) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName);
      if (typing || !(e.ctrlKey || e.metaKey)) return;
      if (e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      if (e.key.toLowerCase() === "y") { e.preventDefault(); redo(); }
    };
    window.addEventListener("beforeunload", warn);
    window.addEventListener("keydown", keys);
    return () => { window.removeEventListener("beforeunload", warn); window.removeEventListener("keydown", keys); };
  }, [undo, redo]);

  useEffect(() => { window.scrollTo(0, 0); }, [tab]);

  const ctx: Ctx | null = project ? { project, update, run, busy, fail } : null;
  const shown: Tab = locked(tab, project) && (STEPS as readonly string[]).includes(tab) ? "Topic" : tab;
  const nav = (name: Tab, icon: "wave" | "pulse" | "gear" | "folder") => (
    <button className={"plain" + (shown === name ? " on" : "")} aria-current={shown === name ? "page" : undefined} onClick={() => setTab(name)}>
      <Icon name={icon} /> <span className="label">{name}</span>
    </button>
  );

  return (
    <div className="app">
      <header>
        <button className="plain logo" onClick={() => setTab("Topic")}>OpenExplainer</button>
        <span className="grow" />
        {nav("Projects", "folder")}
        {nav("Voice lab", "wave")}
        {nav("Activity", "pulse")}
        {nav("Settings", "gear")}
      </header>
      <div className="stepbar">
        <nav className="stepper" aria-label="Steps to make a reel">
          {STEPS.map((t, i) => {
            const why = locked(t, project);
            const label = STEP_LABEL[t] ?? t;
            return (
              <button key={t} className={(shown === t ? "on " : "") + (done(t, project) ? "done" : "")} disabled={!!why}
                title={why || (t === "Edit" ? "Optional: fine-tune on a timeline" : "")} aria-current={shown === t ? "step" : undefined} aria-label={label} onClick={() => setTab(t)}>
                <i>{done(t, project) && shown !== t ? <Icon name="check" size={12} /> : i + 1}</i>{label}
              </button>
            );
          })}
        </nav>
        <span className="grow" />
        {project && (
          <div className="projectbar">
            <b className="clip" title={project.topic}>{project.topic}</b>
            <button className="icononly" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!past.current.length || busy} onClick={undo}><Icon name="undo" /></button>
            <button className="icononly" title="Redo (Ctrl+Y)" aria-label="Redo" disabled={!future.current.length || busy} onClick={redo}><Icon name="redo" /></button>
            <span className="muted savestate" role="status">{saved ? "Saved" : "Saving…"}</span>
          </div>
        )}
      </div>
      {busy && job && <JobPanel job={job} stop={stop} />}
      {error && <ErrorPanel error={error} retry={retry.current ? () => { const again = retry.current!; setError(null); again(); } : undefined}
        settings={() => { setError(null); setTab("Settings"); }} activity={() => setTab("Activity")} close={() => setError(null)} />}
      {shown === "Topic" && missing.length > 0 && (
        <div className="banner">
          <Icon name="alert" />
          <span className="grow">Setup is not finished: {missing.map((m) => m.fix || m.label).join(" ")}</span>
          <button onClick={() => setTab("Settings")}>Open settings</button>
        </div>
      )}
      <main>
        {shown === "Topic" && <Topics open={open} draft={makeDraft} run={run} busy={busy} fail={fail} />}
        {shown === "Script" && ctx && <Script {...ctx} next={() => setTab("Voice")} draft={async () => { if (await run(`/projects/${ctx.project.id}/draft`)) setTab("Voice"); }} hook={(index) => act(`/projects/${ctx.project.id}/hook`, { index })} />}
        {shown === "Voice" && ctx && <VoiceReview key={ctx.project.id} {...ctx} act={act} lab={() => setTab("Voice lab")} back={() => setTab("Script")} next={() => setTab("Export")}
          edit={(scene) => { setFocus(scene); setTab("Edit"); }} approve={(scene, value) => act(`/projects/${ctx.project.id}/approve`, { scene, value })} />}
        {shown === "Projects" && <Projects current={project?.id} open={open} fresh={() => setTab("Topic")} forgot={(id) => { if (ref.current?.id === id) { show(null); forget(); } }} fail={fail} />}
        {shown === "Edit" && ctx && <Editor key={ctx.project.id} {...ctx} focus={focus} />}
        {shown === "Voice lab" && <Voices project={project} update={update} run={run} busy={busy} fail={fail} />}
        {shown === "Export" && ctx && <Export key={ctx.project.id} {...ctx} />}
        {shown === "Activity" && <Activity fail={fail} />}
        {shown === "Settings" && <Settings fail={fail} run={run} busy={busy} />}
      </main>
    </div>
  );
};
