import React, { useState } from "react";
import { api } from "../api";
import { Icon } from "../icons";

type St = { python: string; version: string; ok: boolean; missing: string[]; detail: string };
const ENGINES: [string, string, string][] = [
  ["kokoro", "Kokoro", "Fast and light. A good first choice."],
  ["xtts_v2", "XTTS v2", "Voice cloning. Non-commercial licence."],
  ["svara", "Svara TTS", "Indian languages. Needs a graphics card."],
  ["voxcpm", "VoxCPM", "Design or clone a voice. Needs a graphics card."],
  ["elevenlabs", "ElevenLabs", "Online, natural voices. Add the API key under Settings > API keys."],
  ["edge", "Edge online voices", "No model: uses Microsoft's online service."],
];

export const VoiceEngines: React.FC<{ run: (path: string, body?: unknown) => Promise<any>; busy: boolean; fail: (e: unknown) => void }> = ({ run, busy, fail }) => {
  const [st, setSt] = useState<Record<string, St>>({});
  const [checking, setChecking] = useState("");
  const check = async (id: string) => {
    setChecking(id);
    try { const r = await api<St>("/voices/status", { engine: id }); setSt((s) => ({ ...s, [id]: r })); } catch (e) { fail(e); }
    setChecking("");
  };
  return (
    <div className="card">
      {ENGINES.map(([id, name, note]) => {
        const s = st[id];
        return (
          <div className="skill" key={id}>
            <span className="grow"><b>{name}</b> <span className="muted">{note}</span>
              {s && <><br /><span className={"badge " + (s.ok ? "ready" : "")} role="status">{s.ok ? `Ready · Python ${s.version}` : s.detail}</span> <span className="muted">{s.python}</span></>}
            </span>
            <button disabled={busy || !!checking} onClick={() => check(id)}>{checking === id ? "Checking…" : "Check"}</button>
            <button className="primary" disabled={busy} onClick={async () => { const r = await run("/voices/setup", { engine: id }); if (r) check(id); }}>
              <Icon name="download" size={14} /> {["edge", "elevenlabs"].includes(id) ? "Install" : "Install and download"}</button>
            {!["edge", "elevenlabs"].includes(id) && <button disabled={busy} title="Only fetch the model files" onClick={() => run("/voices/download", { engine: id })}>Download model</button>}
          </div>
        );
      })}
    </div>
  );
};
