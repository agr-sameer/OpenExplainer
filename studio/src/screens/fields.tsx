import React from "react";

export type DataRow = { label: string; value: number | string; display?: string; color?: string; [extra: string]: any };

/* chart data as a small table: every keystroke redraws the preview, saving is batched */
export const Items: React.FC<{ value: DataRow[]; onChange: (v: any[]) => void; colours?: string[]; extra?: string[]; max?: number }> = ({ value, onChange, colours, extra = [], max = 8 }) => {
  const set = (i: number, patch: Partial<DataRow>) => onChange(value.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  return (
    <div>
      <table className="data">
        <thead><tr><th>Label</th><th>Value</th>{extra.map((k) => <th key={k}>{k}</th>)}<th>Shown as</th>{colours && <th>Colour</th>}<th /></tr></thead>
        <tbody>
          {value.map((r, i) => (
            <tr key={i}>
              <td><input aria-label={`label ${i + 1}`} value={r.label} onChange={(e) => set(i, { label: e.target.value })} /></td>
              <td style={{ width: 90 }}><input aria-label={`value ${i + 1}`} type="number" value={r.value ?? 0} onChange={(e) => set(i, { value: e.target.value === "" ? "" : Number(e.target.value) })} /></td>
              {extra.map((k) => <td key={k} style={{ width: 70 }}><input aria-label={`${k} ${i + 1}`} type="number" value={r[k] ?? ""} onChange={(e) => set(i, { [k]: e.target.value === "" ? "" : Number(e.target.value) })} /></td>)}
              <td><input aria-label={`shown as ${i + 1}`} value={r.display ?? ""} placeholder="auto" onChange={(e) => set(i, { display: e.target.value })} /></td>
              {colours && <td style={{ width: 90 }}>
                <input aria-label={`colour ${i + 1}`} type="color" value={r.color?.startsWith("#") ? r.color : colours[i % colours.length]} onChange={(e) => set(i, { color: e.target.value })} />
                {r.color ? <button title="Use the palette colour" onClick={() => set(i, { color: "" })}>×</button> : null}
              </td>}
              <td style={{ width: 34 }}><button title="Remove row" onClick={() => onChange(value.filter((_, k) => k !== i))}>−</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <button disabled={value.length >= max} onClick={() => onChange([...value, { label: "", value: 0, display: "" }])}>+ Row</button>
    </div>
  );
};
