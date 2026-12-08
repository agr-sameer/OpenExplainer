import React from "react";
import { CHART_TYPES, rows, suggestChart } from "../video/chart";
import type { Overlay, Project } from "../video/types";
import { Items } from "./fields";

export const CHARTS = ["chart", "lineChart", "barChart", "donut"];

/* turn any older chart layer into the editable one without losing its data */
export const asChart = (o: Overlay) => {
  if (o.type === "chart") return;
  if (o.type === "donut") {
    const v = Number(o.props.value) || 0;
    o.props = { kicker: o.props.kicker, chartType: "donut", unit: "%", items: [{ label: o.props.label || "share", value: v, display: "" }, { label: "baaki", value: Math.max(0, 100 - v), display: "" }] };
  } else {
    o.props = { kicker: o.props.kicker, chartType: o.type === "lineChart" ? "area" : "bar", unit: "", items: o.props.items ?? [] };
  }
  o.type = "chart";
  o.mine = true;
};

export const ChartEditor: React.FC<{ overlay: Overlay; project: Project; edit: (fn: (o: Overlay) => void) => void }> = ({ overlay, project, edit }) => {
  const view = structuredClone(overlay);
  asChart(view);
  const best = suggestChart(rows(view));
  const change = (patch: Record<string, unknown>) => edit((o) => { asChart(o); Object.assign(o.props, patch); });
  return (
    <div>
      <div className="row">
        {CHART_TYPES.map(([k, label]) => <button key={k} className={view.props.chartType === k ? "on" : ""} onClick={() => change({ chartType: k })}>{label}</button>)}
      </div>
      {best.type !== view.props.chartType && <div className="muted">Suggested for this data: <button onClick={() => change({ chartType: best.type })}>{CHART_TYPES.find((t) => t[0] === best.type)?.[1]}</button> because {best.why}.</div>}
      <div className="grid">
        <label>Heading<input value={view.props.kicker ?? ""} onChange={(e) => change({ kicker: e.target.value })} /></label>
        <label>Unit (when "shown as" is empty)<input value={view.props.unit ?? ""} onChange={(e) => change({ unit: e.target.value })} /></label>
        <label>One colour for all
          <span className="row">
            <input type="color" value={String(view.props.color || "").startsWith("#") ? view.props.color : project.brand.highlight} onChange={(e) => change({ color: e.target.value })} />
            {view.props.color ? <button onClick={() => change({ color: "" })}>Palette</button> : <span className="muted">palette</span>}
          </span>
        </label>
      </div>
      <Items colours={["primary", "highlight", "accent", "peri", "muted"].map((k) => String(view.props.color || (project.brand as any)[k]))} value={view.props.items ?? []} onChange={(items) => change({ items })} />
    </div>
  );
};
