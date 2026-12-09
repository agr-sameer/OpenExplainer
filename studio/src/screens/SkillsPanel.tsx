import React, { useRef, useState } from "react";
import { api } from "../api";
import { Icon } from "../icons";
import type { Example, Skill } from "./Settings";

const STAGES = ["topics", "trends", "hooks", "script", "critic", "director", "ai-edit", "footage"];
type Draft = { name: string; description: string; body: string; stages: string[]; fresh: boolean };
const EMPTY: Draft = { name: "", description: "", body: "", stages: [], fresh: true };
const head = (body: string, key: string) => body.match(new RegExp(`^${key}:\\s*(.+)$`, "m"))?.[1].trim().replace(/^["']|["']$/g, "") ?? "";

export const SkillsPanel: React.FC<{
  skills: Skill[]; examples: Example[]; reload: () => void; fail: (e: unknown) => void; setNote: (s: string) => void;
  detail: React.ReactNode; toggle: (name: string, on: boolean) => void;
}> = ({ skills, examples, reload, fail, setNote, detail, toggle }) => {
  const [draft, setDraft] = useState<Draft | null>(null); // null: the plain list
  const [saved, setSaved] = useState("");                 // JSON of what is on disk, to know if there are changes
  const [picked, setPicked] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const dirty = !!draft && JSON.stringify({ ...draft, fresh: undefined }) !== saved;

  const open = async (name: string) => {
    if (dirty && !window.confirm("Leave without saving your changes?")) return;
    try {
      const s = await api<Omit<Draft, "fresh">>(`/skills/${encodeURIComponent(name)}`);
      const d = { ...s, fresh: false };
      setDraft(d); setSaved(JSON.stringify({ ...d, fresh: undefined })); setPicked("");
    } catch (e) { fail(e); }
  };
  const begin = () => { setDraft({ ...EMPTY }); setSaved(""); setPicked(""); };
  const close = () => { if (dirty && !window.confirm("Leave without saving your changes?")) return; setDraft(null); setPicked(""); };
  const fromFile = async (f: File | undefined) => {
    if (!f || !draft) return;
    const text = await f.text();
    const stages = head(text, "stages").split(",").map((x) => x.trim()).filter((x) => STAGES.includes(x));
    const body = text.replace(/^---[\s\S]*?\n---\s*/, "").trim();
    setDraft({
      ...draft, body,
      description: head(text, "description").slice(0, 300) || draft.description,
      stages: stages.length ? stages : draft.stages,
      name: draft.fresh ? (head(text, "name") || f.name.replace(/\.\w+$/, "")) : draft.name,
    });
    setPicked(f.name);
    if (file.current) file.current.value = "";
  };
  const set = (patch: Partial<Draft>) => draft && setDraft({ ...draft, ...patch });
  const save = async () => {
    if (!draft) return;
    try {
      await api("/skills", { name: draft.name, description: draft.description, body: draft.body, stages: draft.stages });
      const d = { ...draft, fresh: false };
      setDraft(d); setSaved(JSON.stringify({ ...d, fresh: undefined })); setPicked(""); reload(); setNote(draft.fresh ? "Skill added" : "Skill saved");
    } catch (e) { fail(e); }
  };
  const del = async (name: string) => {
    if (!window.confirm(`Delete your skill “${name}”?`)) return;
    try { await api(`/skills/${encodeURIComponent(name)}`, undefined, "DELETE"); if (draft?.name === name) { setDraft(null); setSaved(""); } reload(); } catch (e) { fail(e); }
  };
  const flag = (k: Skill) => [k.private ? "yours" : "built in", k.stages.length ? "used for " + k.stages.join(", ") : "no steps listed, so never used", k.shortened && "essentials only on some steps", k.tooBig && "left out of some steps: no room"].filter(Boolean).join(" · ");

  // Editing: the list shrinks into a rail on the left, the editor takes the rest
  if (draft) {
    return (
      <div className="skill-edit">
        <aside className="rail" aria-label="Skills">
          <div className="rail-head"><b>AI skills</b><button className="icononly" aria-label="Back to the full list" title="Back to the full list" onClick={close}><Icon name="close" size={14} /></button></div>
          <div className="rail-list">
            {skills.map((k) => (
              <button key={k.name} className={"rail-item" + (!draft.fresh && draft.name === k.name ? " on" : "")} disabled={!k.private} title={k.private ? "" : "Built in: not editable here"}
                onClick={() => open(k.name)}>
                <span className="rail-title">{k.name}</span>
                <span className="rail-meta">{k.on ? (k.private ? "yours" : "built in") : "off"}</span>
              </button>
            ))}
          </div>
          <div className="rail-foot"><button onClick={() => { if (!dirty || window.confirm("Leave without saving your changes?")) begin(); }}><Icon name="plus" size={14} /> New skill</button></div>
        </aside>
        <section className="pane skill-editor">
          <div className="row">
            <h2 className="grow">{draft.fresh ? "New skill" : draft.name}{dirty && <span className="badge"> unsaved</span>}</h2>
            <input ref={file} type="file" accept=".md,.txt,.markdown" hidden onChange={(e) => fromFile(e.target.files?.[0])} />
            <button onClick={() => file.current?.click()}><Icon name="upload" size={14} /> {draft.fresh ? "Start from a file" : "Replace from a file"}</button>
          </div>
          {picked && <p className="muted" role="status">Loaded {picked}. Check it below, then press {draft.fresh ? "Add skill" : "Save changes"}: nothing changes until you do.</p>}
          {draft.fresh && <label>Name<input value={draft.name} placeholder="for example gm-hooks" onChange={(e) => set({ name: e.target.value })} /></label>}
          <label>What it teaches<input value={draft.description} onChange={(e) => set({ description: e.target.value })} /></label>
          <fieldset><legend>Use it when the AI is doing</legend>
            <div className="row">{STAGES.map((s) => <label className="check" key={s}><input type="checkbox" checked={draft.stages.includes(s)} onChange={(e) => set({ stages: e.target.checked ? [...draft.stages, s] : draft.stages.filter((x) => x !== s) })} /> {s}</label>)}</div>
          </fieldset>
          <label>Instructions <span className="muted">{draft.body.length.toLocaleString()} characters. A “## Essentials” section is what gets sent when space is short.</span>
            <textarea className="skill-text" rows={18} value={draft.body} onChange={(e) => set({ body: e.target.value })} /></label>
          <div className="row">
            <button className="primary" disabled={!draft.name || !draft.body.trim() || !draft.stages.length || (!draft.fresh && !dirty)} onClick={save}>{draft.fresh ? "Add skill" : "Save changes"}</button>
            <button onClick={close}>{dirty ? "Discard" : "Done"}</button>
            {!draft.fresh && <button className="icononly" aria-label={`Delete skill ${draft.name}`} onClick={() => del(draft.name)}><Icon name="trash" /></button>}
          </div>
          <p className="muted">Saved in placeholders/skills/, which git ignores.</p>
        </section>
      </div>
    );
  }

  return (
    <>
      <h2>AI skills</h2>
      <p className="muted">Notes the AI reads at each step. Which ones were sent is written in Activity. The script rules that can be measured (length, hook, one request, loop) are also checked by the app itself.</p>
      <div className="card">
        {detail}
        <div className="row"><button className="primary" onClick={begin}><Icon name="plus" size={14} /> New skill</button>
          <button onClick={() => { begin(); window.setTimeout(() => file.current?.click(), 50); }}><Icon name="upload" size={14} /> Upload a file</button>
          <input ref={file} type="file" accept=".md,.txt,.markdown" hidden onChange={(e) => fromFile(e.target.files?.[0])} /></div>
        <div className="skill-list">
          {skills.map((k) => (
            <div className="skill" key={k.name}>
              <label className="check grow">
                <input type="checkbox" checked={k.on} onChange={(e) => toggle(k.name, e.target.checked)} />
                <span><b>{k.name}</b> <span className="muted">{flag(k)} · {k.description}</span></span>
              </label>
              {k.private && <button aria-label={`Edit skill ${k.name}`} onClick={() => open(k.name)}>Edit</button>}
              {k.private && <button className="icononly" aria-label={`Delete skill ${k.name}`} onClick={() => del(k.name)}><Icon name="trash" /></button>}
            </div>
          ))}
        </div>
      </div>

      <h3>Example skills for your channel</h3>
      <p className="muted">One detailed example for each part of the pipeline. Fill in the channel profile first, then create your own copies: the placeholders are replaced with your channel name, niche, audience, tone and rules. Existing files are never overwritten unless you say so.</p>
      <div className="card">
        {examples.map((x) => (
          <div className="skill" key={x.name}><span className="grow"><b>{x.name}</b> <span className="muted">{x.installed ? "yours · " : ""}used for {x.stages.join(", ")} · {x.description}</span></span>
            <button onClick={async () => { try { await api("/skills/examples", { names: [x.name], overwrite: x.installed && window.confirm(`Replace your “${x.name}” with a fresh copy?`) }); reload(); } catch (e) { fail(e); } }}>{x.installed ? "Reset" : "Create"}</button></div>
        ))}
        <div className="row">
          <button className="primary" onClick={async () => { try { const r = await api<{ installed: string[]; skipped: string[] }>("/skills/examples", {}); reload(); setNote(`${r.installed.length} created, ${r.skipped.length} kept as they were`); } catch (e) { fail(e); } }}>Create my skills from examples</button>
        </div>
      </div>
    </>
  );
};
