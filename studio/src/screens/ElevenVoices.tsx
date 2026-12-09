import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { Icon } from "../icons";

type V = { id: string; label: string; group: string };
type Cat = { engines: { elevenlabs: { voices: V[] } } };

export const ElevenVoices: React.FC<{ run: (path: string, body?: unknown) => Promise<any>; busy: boolean; fail: (e: unknown) => void; hasKey: boolean }> = ({ run, busy, fail, hasKey }) => {
  const [list, setList] = useState<V[]>([]);
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const load = useCallback(() => { api<Cat>("/voices").then((c) => setList(c.engines.elevenlabs.voices)).catch(fail); }, [fail]);
  useEffect(load, [load]);
  const added = list.filter((v) => v.group === "Added by ID");
  return (
    <div className="card">
      {!hasKey && <p className="muted">Save your ElevenLabs key under API keys first.</p>}
      <div className="row">
        <button className="primary" disabled={busy || !hasKey} onClick={async () => { if (await run("/voices/refresh", { engine: "elevenlabs" })) load(); }}>
          <Icon name="refresh" size={14} /> Load my voices from ElevenLabs</button>
        <span className="muted">{list.length} voices available in the Voice step</span>
      </div>
      <div className="row">
        <label className="grow">Voice ID<input value={id} placeholder="copy it from ElevenLabs: Voices, menu, Copy voice ID" onChange={(e) => setId(e.target.value)} /></label>
        <label>Name <span className="muted">(optional)</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <button disabled={!hasKey || !id.trim() || adding} onClick={async () => {
          setAdding(true);
          try { const c = await api<Cat>("/voices/eleven", { id: id.trim(), name }); setList(c.engines.elevenlabs.voices); setId(""); setName(""); } catch (e) { fail(e); }
          setAdding(false);
        }}>{adding ? "Checking…" : "Add voice"}</button>
      </div>
      <p className="muted">A voice from the ElevenLabs Voice Library has to be added to My Voices there first. Library voices on a free plan can’t be used through the API.</p>
      {added.map((v) => (
        <div className="skill" key={v.id}><span className="grow"><b>{v.label}</b> <span className="muted">{v.id}</span></span>
          <button className="icononly" aria-label={`Remove ${v.label}`} onClick={async () => { try { const c = await api<Cat>(`/voices/eleven/${v.id}`, undefined, "DELETE"); setList(c.engines.elevenlabs.voices); } catch (e) { fail(e); } }}><Icon name="trash" /></button></div>
      ))}
    </div>
  );
};
