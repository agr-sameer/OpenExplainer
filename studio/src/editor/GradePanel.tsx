/* Colour and effects for a scene's footage (Lumetri-style). */
import React from "react";
import { limit } from "./model";
import { GRADE_FIELDS, GRADE_PRESETS, Grade, hasGrade } from "../video/grade";

export const GradePanel: React.FC<{ grade?: Grade; set: (g?: Grade) => void; setAll: (g?: Grade) => void }> = ({ grade, set, setAll }) => {
  const g = grade ?? {};
  const preset = GRADE_PRESETS.find(([, , v]) => JSON.stringify(v) === JSON.stringify(g))?.[0] ?? "custom";
  return (
    <div className="grade">
      <label>Look
        <select value={preset} onChange={(e) => { const p = GRADE_PRESETS.find(([id]) => id === e.target.value); if (p) set(hasGrade(p[2]) ? { ...p[2] } : undefined); }}>
          {GRADE_PRESETS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          {preset === "custom" && <option value="custom">Custom</option>}
        </select>
      </label>
      {GRADE_FIELDS.map(([k, label, min, max, step]) => (
        <div className="slider" key={k}>
          <span>{label}</span>
          <input type="range" aria-label={label} min={min} max={max} step={step} value={g[k] ?? 0} onChange={(e) => set({ ...g, [k]: +e.target.value })} />
          <input type="number" aria-label={label + " value"} step={step} value={Math.round((g[k] ?? 0) * 100) / 100} onChange={(e) => set({ ...g, [k]: limit(+e.target.value, min, max) })} />
          <button title="Reset" disabled={!g[k]} onClick={() => set({ ...g, [k]: 0 })}>↺</button>
        </div>
      ))}
      <div className="row">
        <button disabled={!hasGrade(g)} onClick={() => set(undefined)}>Reset colour</button>
        <button onClick={() => setAll(hasGrade(g) ? { ...g } : undefined)}>Use on every scene</button>
      </div>
    </div>
  );
};
