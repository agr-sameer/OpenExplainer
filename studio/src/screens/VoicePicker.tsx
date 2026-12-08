import React, { useEffect, useState } from "react";
import { api } from "../api";

export type Catalogue = {
  engines: Record<string, { label: string; licence: string; vram: string; note: string; clone: boolean; voices: { id: string; label: string; group: string }[] }>;
  mine: { id: string; name: string; source: string; description: string }[];
  designs: string[]; sample: string;
};

export const useVoices = (fail: (e: unknown) => void) => {
  const [cat, setCat] = useState<Catalogue | null>(null);
  const reload = () => api<Catalogue>("/voices").then(setCat).catch(fail);
  useEffect(() => { reload(); }, []); // eslint-disable-line
  return { cat, reload };
};

export const VoicePicker: React.FC<{ cat: Catalogue; engine: string; voice: string; onChange: (engine: string, voice: string) => void }> = ({ cat, engine, voice, onChange }) => {
  const spec = cat.engines[engine];
  const groups = [...new Set((spec?.voices ?? []).map((v) => v.group))];
  return (
    <div className="grid">
      <label>Engine
        <select value={engine} onChange={(e) => onChange(e.target.value, cat.engines[e.target.value]?.voices[0]?.id ?? "")}>
          {Object.entries(cat.engines).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          {engine === "test" && <option value="test">test tones</option>}
        </select>
      </label>
      <label>Voice ({spec?.voices.length ?? 0})
        <select value={voice} onChange={(e) => onChange(engine, e.target.value)}>
          {!spec?.voices.some((v) => v.id === voice) && <option value={voice}>{voice || "default"}</option>}
          {groups.map((g) => <optgroup key={g} label={g}>{spec.voices.filter((v) => v.group === g).map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</optgroup>)}
        </select>
      </label>
      {spec && <div className="muted">{spec.note} Licence: {spec.licence}. Memory: {spec.vram}.</div>}
    </div>
  );
};
