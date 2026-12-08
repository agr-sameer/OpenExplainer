import React, { useState } from "react";
import { api } from "../api";
import { Icon } from "../icons";
import { StepHead } from "../ui";
import { useVoices, VoicePicker } from "./VoicePicker";
import type { Ctx } from "../App";

type Props = { project: Ctx["project"] | null; update: Ctx["update"]; run: Ctx["run"]; busy: boolean; fail: (e: unknown) => void };
type Take = { file: string; url: string };

export const Voices: React.FC<Props> = ({ project, update, run, busy, fail }) => {
  const { cat, reload } = useVoices(fail);
  const [engine, setEngine] = useState(project && project.voice.engine !== "own" ? project.voice.engine : "svara");
  const [voice, setVoice] = useState(project?.voice.name ?? "Hindi (Male)");
  const [line, setLine] = useState("");
  const [samples, setSamples] = useState<{ url: string; engine: string; voice: string }[]>([]);
  const [describe, setDescribe] = useState("");
  const [takes, setTakes] = useState<{ takes: Take[]; transcript: string; description: string } | null>(null);
  const [name, setName] = useState("My channel voice");
  const [consent, setConsent] = useState(false);
  const [recName, setRecName] = useState("");
  const [recText, setRecText] = useState("");
  if (!cat) return <div className="page">Loading voices…</div>;
  const use = (e: string, v: string) => update((p) => { p.voice.engine = e; p.voice.name = v; p.voice.speed = e === "kokoro" ? 1.15 : 1; });

  return (
    <div className="page">
      <StepHead title="Voice lab" text="Audition, design or clone AI voices. To record your own voiceover for a reel, use its Voice step." />
      <h2>Audition</h2>
      <p className="muted">Play the same Hinglish line in different voices and choose by ear. Each engine must be installed first (see README).</p>
      <VoicePicker cat={cat} engine={engine} voice={voice} onChange={(e, v) => { setEngine(e); setVoice(v); }} />
      <label>Line to speak (Devanagari works best)<textarea value={line} placeholder={cat.sample} onChange={(e) => setLine(e.target.value)} /></label>
      <div className="row">
        <button disabled={busy} onClick={async () => { const r = await run("/voices/preview", { engine, voice, text: line }); if (r) setSamples((s) => [r, ...s].slice(0, 8)); }}><Icon name="play" size={12} /> Make a sample</button>
        {project && <button className="primary" onClick={() => use(engine, voice)}>Use for “{project.topic}”</button>}
        {(engine === "xtts_v2" || engine === "edge" || engine === "elevenlabs") && <button disabled={busy} onClick={async () => { if (await run("/voices/refresh", { engine })) reload(); }}>Refresh list from my install</button>}
      </div>
      {samples.map((s) => <div className="card row" key={s.url}><span className="grow">{s.engine} · {s.voice}</span><audio controls src={s.url} /></div>)}

      <h2>Design a voice of your own (VoxCPM2)</h2>
      <p className="muted">Describe it, listen to three takes, keep one. The kept take becomes the reference every line is cloned from, so the reel stays in one voice. Nobody else has your reference file, but no model can promise that a similar sound exists nowhere.</p>
      <div className="row">
        {cat.designs.map((d, i) => <button key={i} onClick={() => setDescribe(d)}>Idea {i + 1}</button>)}
      </div>
      <textarea value={describe} placeholder="A middle-aged Indian man, warm low voice, calm storyteller…" onChange={(e) => setDescribe(e.target.value)} />
      <button disabled={busy || !describe.trim()} onClick={async () => { const r = await run("/voices/design", { description: describe, text: line }); if (r) setTakes(r); }}>Design three takes</button>
      {takes && (
        <div className="card">
          <label>Name it<input value={name} onChange={(e) => setName(e.target.value)} /></label>
          {takes.takes.map((t, i) => (
            <div className="row" key={t.file}>
              <span>Take {i + 1}</span><audio controls src={t.url} />
              <button onClick={async () => { try { await api("/voices/keep", { name, file: t.file, transcript: takes.transcript, description: takes.description }); setTakes(null); reload(); } catch (e) { fail(e); } }}>Keep this one</button>
            </div>
          ))}
        </div>
      )}

      <h2>Clone from a recording</h2>
      <div className="card">
        <label>Name<input value={recName} onChange={(e) => setRecName(e.target.value)} /></label>
        <label>What is said in the clip (improves svara)<input value={recText} onChange={(e) => setRecText(e.target.value)} /></label>
        <label className="check"><span><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> This is my own voice, or I have the speaker's written permission</span></label>
        <label>10–20 seconds of clean speech<input type="file" accept=".wav,.mp3,.m4a,.flac,.ogg" disabled={!consent || !recName} onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const form = new FormData();
          form.append("file", file);
          try { await api(`/voices/upload?consent=true&name=${encodeURIComponent(recName)}&transcript=${encodeURIComponent(recText)}`, form); reload(); } catch (err) { fail(err); }
        }} /></label>
      </div>

      <h2>My voices</h2>
      {!cat.mine.length && <p className="muted">None yet.</p>}
      {cat.mine.map((v) => (
        <div className="card row" key={v.id}>
          <b>{v.name}</b><span className="grow muted">{v.source}{v.description ? ` · ${v.description}` : ""}</span>
          {project && ["voxcpm", "svara", "xtts_v2"].map((e) => <button key={e} className={project.voice.engine === e && project.voice.name === `my:${v.id}` ? "on" : ""} onClick={() => use(e, `my:${v.id}`)}>Use with {e}</button>)}
          <button onClick={async () => { if (window.confirm(`Delete “${v.name}”?`)) { try { await api(`/voices/${v.id}`, undefined, "DELETE"); reload(); } catch (e) { fail(e); } } }}>Delete</button>
        </div>
      ))}
    </div>
  );
};
