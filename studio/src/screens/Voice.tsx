/* Step 3: who reads the script. An AI voice, or you (in the browser, or from files). */
import React, { useEffect, useRef, useState } from "react";
import type { Ctx } from "../App";
import { api } from "../api";
import { Icon } from "../icons";
import { useVoices, VoicePicker } from "./VoicePicker";

type Take = { beat: string; state: "ready" | "changed" | "missing"; file?: string; duration?: number; source?: string; notes?: string[] };
type Props = Ctx & { act: (path: string, body: unknown, method?: string) => Promise<any>; lab: () => void; back: () => void; next: () => void };

/** One microphone recording at a time, with a level meter so you know it hears you. */
function useRecorder(fail: (e: unknown) => void) {
  const [active, setActive] = useState("");
  const [level, setLevel] = useState(0);
  const [time, setTime] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const clean = useRef<() => void>(() => {});
  const stop = () => { if (rec.current?.state === "recording") rec.current.stop(); };
  const start = async (id: string, done: (blob: Blob, ext: string) => void) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
      const audio = new AudioContext();
      const meter = audio.createAnalyser();
      audio.createMediaStreamSource(stream).connect(meter);
      const data = new Uint8Array(meter.fftSize);
      const t0 = Date.now();
      const tick = window.setInterval(() => {
        meter.getByteTimeDomainData(data);
        setLevel(Math.min(1, Math.max(...data.map((v) => Math.abs(v - 128))) / 90));
        setTime((Date.now() - t0) / 1000);
      }, 100);
      const r = new MediaRecorder(stream);
      const parts: Blob[] = [];
      let keep = true;
      clean.current = () => { keep = false; if (r.state === "recording") r.stop(); };
      r.ondataavailable = (e) => parts.push(e.data);
      r.onstop = () => {
        window.clearInterval(tick);
        stream.getTracks().forEach((t) => t.stop());
        audio.close();
        setActive(""); setLevel(0); setTime(0);
        if (keep) done(new Blob(parts, { type: r.mimeType }), /mp4/.test(r.mimeType) ? "m4a" : /ogg/.test(r.mimeType) ? "ogg" : "webm");
      };
      rec.current = r;
      r.start();
      setActive(id);
    } catch (e) {
      fail(new Error("The browser could not use your microphone. Allow microphone access for this page, or upload an audio file instead."));
    }
  };
  useEffect(() => () => clean.current(), []);
  return { active, level, time, start, stop };
}

export const Voice: React.FC<Props> = ({ project, update, run, busy, fail, act, lab, back, next }) => {
  const { cat } = useVoices(fail);
  const recorder = useRecorder(fail);
  const [devanagari, setDevanagari] = useState(false);
  const [saving, setSaving] = useState("");
  const [sample, setSample] = useState("");
  const own = project.voice.engine === "own";
  const beats: any[] = project.script.beats;
  const takes: Take[] = (project as any).takes ?? [];
  const ready = takes.filter((t) => t.state === "ready").length;
  const complete = ready === beats.length;

  const send = async (beat: string, blob: Blob, name: string, source: "mic" | "upload") => {
    setSaving(beat || "all");
    const form = new FormData();
    form.append("file", blob, name);
    await act(`/projects/${project.id}/recording?beat=${beat}&source=${source}`, form);
    setSaving("");
  };
  const mode = (mine: boolean) => update((p) => {
    if (mine === (p.voice.engine === "own")) return;
    if (mine) { p.voice.fallback = p.voice.engine; p.voice.engine = "own"; }
    else {
      p.voice.engine = p.voice.fallback || "kokoro";
      if (!cat?.engines[p.voice.engine]?.voices.some((v) => v.id === p.voice.name) && p.voice.engine !== "test" && !String(p.voice.name).startsWith("my:"))
        p.voice.name = cat?.engines[p.voice.engine]?.voices[0]?.id ?? "";
    }
  });
  const make = async () => {
    const path = project.scenes.length ? "build" : "draft";
    if (await run(`/projects/${project.id}/${path}`)) next();
  };

  return (
    <div className="page narrow">
      <header className="centerhead"><h1>Voice</h1><p className="muted">Choose who reads the script. Captions and cuts are timed to this voice.</p></header>

      <div className="choice" role="radiogroup" aria-label="Voice source">
        <button role="radio" aria-checked={!own} className={!own ? "on" : ""} onClick={() => mode(false)}>
          <Icon name="wave" size={22} /><b>AI voice</b><span>The app reads the script for you.</span>
        </button>
        <button role="radio" aria-checked={own} className={own ? "on" : ""} onClick={() => mode(true)}>
          <Icon name="mic" size={22} /><b>My own voiceover</b><span>Record here, or upload audio files.</span>
        </button>
      </div>

      {!own && cat && (
        <div className="card">
          <VoicePicker cat={cat} engine={project.voice.engine} voice={project.voice.name}
            onChange={(e, v) => update((p) => { p.voice.engine = e; p.voice.name = v; p.voice.speed = e === "kokoro" ? 1.15 : 1; })} />
          <div className="row">
            <button disabled={busy} onClick={async () => { const r = await run("/voices/preview", { engine: project.voice.engine, voice: project.voice.name, text: beats[0]?.say ?? "" }); if (r) setSample(r.url); }}>
              <Icon name="play" size={12} /> Hear the first line
            </button>
            {!["edge", "elevenlabs", "test"].includes(project.voice.engine) && (
              <button disabled={busy} title="Fetch this voice's model files now, so the first line is not slow"
                onClick={() => run("/voices/download", { engine: project.voice.engine })}>
                Download model
              </button>
            )}
            {sample && <audio controls autoPlay src={sample} aria-label="Voice sample" />}
            <button onClick={lab}>Compare, design or clone voices</button>
          </div>
          {ready > 0 && (
            <div className="note warn">
              You have your own recording for {ready} of {beats.length} scenes, and it is used there in place of the AI voice.
              <button onClick={() => { if (window.confirm("Delete all your recordings for this reel?")) act(`/projects/${project.id}/recording`, undefined, "DELETE"); }}>Remove my recordings</button>
            </div>
          )}
        </div>
      )}

      {own && (
        <>
          <div className="card">
            <div className="row">
              <b className="grow">{ready} of {beats.length} scenes ready</b>
              <label className="check"><input type="checkbox" checked={devanagari} onChange={(e) => setDevanagari(e.target.checked)} /> Show lines in Devanagari</label>
              {ready > 0 && <button onClick={() => { if (window.confirm("Delete all your recordings for this reel?")) act(`/projects/${project.id}/recording`, undefined, "DELETE"); }}><Icon name="trash" size={14} /> Remove all</button>}
            </div>
            <label>Already have one recording of the whole script? Upload it and it is split at your pauses (leave about a second between scenes).
              <input type="file" accept="audio/*,video/mp4,video/webm" disabled={!!saving} onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) await send("", file, file.name, "upload");
                e.target.value = "";
              }} />
            </label>
            {saving === "all" && <p role="status"><i className="spin" /> Splitting your recording…</p>}
          </div>
          {beats.map((b, i) => {
            const t: Take = takes.find((x) => x.beat === b.id) ?? { beat: b.id, state: "missing" };
            const on = recorder.active === b.id;
            return (
              <div className={"card take " + t.state + (on ? " recording" : "")} key={b.id}>
                <div className="row">
                  <b>Scene {i + 1}</b>
                  <span className={"badge " + t.state}>{on ? "Recording" : t.state === "ready" ? `Ready · ${t.duration?.toFixed(1)}s` : t.state === "changed" ? "Line changed, record again" : "Not recorded"}</span>
                </div>
                <p className="prompt" lang={devanagari ? "hi" : "hi-Latn"}>{devanagari ? b.say : b.show}</p>
                <div className="row">
                  {on
                    ? <button className="danger" onClick={recorder.stop}><Icon name="stop" size={12} /> Stop</button>
                    : <button className={t.state === "ready" ? "" : "primary"} disabled={!!recorder.active || !!saving}
                      onClick={() => recorder.start(b.id, (blob, ext) => send(b.id, blob, "take." + ext, "mic"))}><Icon name="mic" size={14} /> {t.state === "ready" ? "Record again" : "Record"}</button>}
                  {on && <><meter min={0} max={1} value={recorder.level} aria-label="Microphone level" /><span className="tc">{recorder.time.toFixed(1)}s</span></>}
                  {!on && (
                    <label className="button"><Icon name="upload" size={14} /> Upload
                      <input type="file" className="hidden" accept="audio/*,video/mp4,video/webm" aria-label={`Upload audio for scene ${i + 1}`} disabled={!!recorder.active || !!saving} onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (file) await send(b.id, file, file.name, "upload");
                        e.target.value = "";
                      }} />
                    </label>
                  )}
                  {saving === b.id && <span role="status"><i className="spin" /> Saving…</span>}
                  {!on && t.state === "ready" && <>
                    <audio controls preload="none" src={`/media/${project.id}/${t.file}`} aria-label={`Your take for scene ${i + 1}`} />
                    <button className="icononly" aria-label={`Delete the take for scene ${i + 1}`} onClick={() => act(`/projects/${project.id}/recording?beat=${b.id}`, undefined, "DELETE")}><Icon name="trash" /></button>
                  </>}
                </div>
                {t.notes?.map((n) => <div className="note warn" key={n}>{n}</div>)}
              </div>
            );
          })}
        </>
      )}
      <div className="actionbar">
        <button onClick={back}>Back to script</button>
        <span className="grow muted" role="status">{own && !complete ? `Record or upload ${beats.length - ready} more scene${beats.length - ready > 1 ? "s" : ""} first` : project.scenes.length ? "Rebuilds the voice, captions and cuts" : "Reads the script and builds the draft video"}</span>
        <button className="primary" disabled={busy || (own && !complete) || !!recorder.active} onClick={make}>
          <Icon name="wave" size={14} /> {project.scenes.length ? "Generate voice again" : "Generate voice and draft"}
        </button>
      </div>
    </div>
  );
};
