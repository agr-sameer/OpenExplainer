/* The models the chosen service offers right now, searchable. */
import React, { useEffect, useState } from "react";
import { api, AppError } from "../api";
import { Icon } from "../icons";

type Model = { id: string; vision: boolean; chat: boolean; note: string };
const cache: Record<string, Model[]> = {};
export type Service = "nvidia" | "google" | "ollama";
const NAMES: Record<Service, string> = { nvidia: "NVIDIA", google: "Google", ollama: "Ollama" };

export const ModelPicker: React.FC<{ label: string; provider: Service; value: string; vision?: boolean; stamp?: string; onChange: (id: string) => void }> = ({ label, provider, value, vision, stamp = "", onChange }) => {
  const key = provider + stamp;
  const [models, setModels] = useState<Model[] | null>(cache[key] ?? null);
  const [error, setError] = useState("");
  const [find, setFind] = useState("");
  const [all, setAll] = useState(false);
  const [typed, setTyped] = useState(value);
  const load = (fresh = false) => {
    setError("");
    if (!fresh && cache[key]) { setModels(cache[key]); return; }
    setModels(null);
    api<Model[]>(`/models?provider=${provider}`)
      .then((m) => { cache[key] = m; setModels(m); })
      .catch((e: AppError) => { setModels([]); setError(`${e.message} ${e.hint}`); });
  };
  useEffect(() => load(), [key]); // eslint-disable-line
  useEffect(() => setTyped(value), [value]);

  const fits = (models ?? []).filter((m) => (all || (vision ? m.vision : m.chat)) && m.id.toLowerCase().includes(find.toLowerCase()));
  const listed = (models ?? []).some((m) => m.id === value);
  return (
    <fieldset className="models">
      <legend>{label}</legend>
      {models === null ? <p role="status"><i className="spin" /> Asking {NAMES[provider]} for its models…</p> : models.length > 0 ? (
        <>
          <div className="row">
            <input aria-label={`Search ${label}`} placeholder={provider === "google" ? "Search, e.g. flash, pro, gemma" : "Search, e.g. llama, qwen, minimax"} value={find} onChange={(e) => setFind(e.target.value)} />
            <button className="icononly" aria-label="Refresh the model list" title="Refresh the list" onClick={() => load(true)}><Icon name="refresh" /></button>
          </div>
          <select size={7} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
            {fits.map((m) => <option key={m.id} value={m.id}>{m.id}{m.note ? ` (${m.note})` : ""}</option>)}
          </select>
          <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Show every model ({models.length})</label>
          <div className={"muted" + (listed ? "" : " flag")}>Selected: {value || "none"}{listed || !value ? "" : " (not in the list: pick another)"}</div>
          {vision && provider !== "ollama" && <div className="muted">“Can see images” is guessed from the model’s name. If footage ranking fails, pick another.</div>}
        </>
      ) : (
        <>
          <div className="note warn">{error || "No models found."} {provider === "ollama" ? "Install one with: ollama pull <name>" : ""}</div>
          <div className="row">
            <input aria-label={label} value={typed} onChange={(e) => setTyped(e.target.value)} onBlur={() => typed !== value && onChange(typed)} />
            <button onClick={() => load(true)}><Icon name="refresh" size={14} /> Try again</button>
          </div>
        </>
      )}
    </fieldset>
  );
};
