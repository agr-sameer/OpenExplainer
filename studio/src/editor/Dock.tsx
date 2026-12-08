/* Free docking for the editor: drag a panel's tab to any edge or onto another panel to stack it, drag the dividers to resize,
   hold Shift while dragging a tab to float it. The layout is remembered; "Reset layout" restores the default. */
import React, { useCallback, useContext, useEffect, useRef } from "react";
import { DockviewApi, DockviewReact, DockviewReadyEvent, IDockviewPanelProps } from "dockview-react";
import "dockview-react/dist/styles/dockview.css";

export const PANELS: [id: string, title: string][] = [
  ["monitor", "Program"], ["timeline", "Timeline"], ["selected", "Selected"], ["graphics", "Graphics"], ["sounds", "Sounds"], ["footage", "Footage"],
  ["look", "Look"], ["audio", "Audio"], ["captions", "Captions"], ["voice", "Voice"], ["transcript", "Transcript"],
];
const KEY = "oe-dock-v2";

export const DockCtx = React.createContext<{ panels: Record<string, React.ReactNode>; selected: string }>({ panels: {}, selected: "" });

const Panel: React.FC<IDockviewPanelProps> = ({ api }) => {
  const { panels } = useContext(DockCtx);
  return <div className={"dock-panel p-" + api.id}>{panels[api.id]}</div>;
};
const components = Object.fromEntries(PANELS.map(([id]) => [id, Panel]));

/** The default arrangement: the picture tall on the left, tools and the timeline on the right. */
export function defaultLayout(api: DockviewApi) {
  api.clear();
  const total = api.width || window.innerWidth, high = api.height || window.innerHeight;
  const monitor = api.addPanel({ id: "monitor", component: "monitor", title: "Program" });
  const tools = api.addPanel({ id: "selected", component: "selected", title: "Selected", position: { referencePanel: monitor, direction: "right" } });
  for (const [id, title] of PANELS.filter(([id]) => !["monitor", "timeline", "selected"].includes(id))) {
    api.addPanel({ id, component: id, title, position: { referencePanel: tools, direction: "within" }, inactive: true });
  }
  const timeline = api.addPanel({ id: "timeline", component: "timeline", title: "Timeline", position: { referencePanel: tools, direction: "below" } });
  monitor.api.setSize({ width: Math.round(Math.max(320, total * 0.34)) });
  timeline.api.setSize({ height: Math.round(Math.max(240, high * 0.5)) });
  tools.api.setActive();
}

export function useDock() {
  const api = useRef<DockviewApi | null>(null);
  const onReady = useCallback((e: DockviewReadyEvent) => {
    api.current = e.api;
    let ok = false;
    try {
      const saved = localStorage.getItem(KEY);
      if (saved) { e.api.fromJSON(JSON.parse(saved)); ok = PANELS.every(([id]) => !!e.api.getPanel(id) || true) && !!e.api.getPanel("timeline"); }
    } catch { ok = false; }
    if (!ok) defaultLayout(e.api);
    let t = 0;
    e.api.onDidLayoutChange(() => {
      window.clearTimeout(t);
      t = window.setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(e.api.toJSON())); } catch { /* private window */ } }, 400);
    });
  }, []);
  return { api, onReady };
}

export const Dock: React.FC<{ onReady: (e: DockviewReadyEvent) => void }> = ({ onReady }) => (
  <DockviewReact className="dockview-theme-oe" components={components} onReady={onReady} />
);

/** Show or hide one panel. A panel that was closed comes back next to the Selected panel. */
export function togglePanel(api: DockviewApi | null, id: string) {
  if (!api) return;
  const have = api.getPanel(id);
  if (have) { have.api.close(); return; }
  const title = PANELS.find(([p]) => p === id)?.[1] ?? id;
  const near = api.getPanel("selected") ?? api.getPanel("monitor") ?? undefined;
  api.addPanel({ id, component: id, title, position: near ? { referencePanel: near, direction: "within" } : undefined });
}

export function useActivate(api: React.MutableRefObject<DockviewApi | null>, id: string, when: unknown) {
  useEffect(() => { api.current?.getPanel(id)?.api.setActive(); }, [when]); // eslint-disable-line
}
