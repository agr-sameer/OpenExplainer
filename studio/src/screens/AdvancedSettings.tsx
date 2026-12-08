import React, { useState } from "react";
import { api } from "../api";

export type Field = { group: string; key: string; label: string; help: string; kind: string; choices: string[] | null; exec: boolean; restart: boolean; min: number | null; max: number | null; default: string };

export const AdvancedSettings: React.FC<{ fields: Field[]; values: Record<string, string>; save: (b: Record<string, string | null>) => Promise<void>; fail: (e: unknown) => void; skip: string[] }> = ({ fields, values, save, fail, skip }) => {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [result, setResult] = useState<Record<string, { ok: boolean; detail: string }>>({});
  const groups = [...new Set(fields.filter((f) => !skip.includes(f.key)).map((f) => f.group))];
  const val = (f: Field) => draft[f.key] ?? values[f.key] ?? "";
  const commit = (f: Field) => { if (draft[f.key] !== undefined && draft[f.key] !== (values[f.key] ?? "")) save({ [f.key]: draft[f.key] || null }).then(() => setDraft((d) => { const n = { ...d }; delete n[f.key]; return n; })); };
  const test = async (f: Field) => { try { setResult({ ...result, [f.key]: await api("/settings/check", { key: f.key }) }); } catch (e) { fail(e); } };
  return (
    <>
      {groups.map((g) => (
        <details key={g} className="card">
          <summary><b>{g}</b></summary>
          {fields.filter((f) => f.group === g && !skip.includes(f.key)).map((f) => (
            <div key={f.key} className="field">
              {f.kind === "choice" ? (
                <label>{f.label}
                  <select value={val(f)} onChange={(e) => save({ [f.key]: e.target.value || null })}>{f.choices!.map((c) => <option key={c} value={c}>{c || "(default)"}</option>)}</select>
                </label>
              ) : f.kind === "toggle" ? (
                <label className="check"><input type="checkbox" checked={val(f) === "1"} onChange={(e) => save({ [f.key]: e.target.checked ? "1" : null })} /> {f.label}</label>
              ) : (
                <label>{f.label}
                  <input value={val(f)} inputMode={f.kind === "number" ? "numeric" : undefined} placeholder={f.default || (f.kind === "path" ? "full path, e.g. C:\\Python311\\python.exe" : "")}
                    onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} onBlur={() => commit(f)} />
                </label>
              )}
              <span className="muted">{f.help}{f.restart ? " Restart the app after changing it." : ""}{f.kind === "number" && f.min != null ? ` (${f.min} to ${f.max})` : ""}</span>
              {["path", "command", "url"].includes(f.kind) && (
                <span className="row"><button onClick={() => test(f)}>Check</button>
                  {result[f.key] && <span role="status" className={"badge " + (result[f.key].ok ? "ready" : "")}>{result[f.key].detail}</span>}</span>
              )}
            </div>
          ))}
        </details>
      ))}
    </>
  );
};
