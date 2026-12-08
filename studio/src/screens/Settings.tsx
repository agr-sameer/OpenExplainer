import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { Icon } from "../icons";
import { getTheme, setTheme, THEMES } from "../themes";
import { AdvancedSettings, Field } from "./AdvancedSettings";
import { BrandSettings } from "./BrandSettings";
import { VoiceEngines } from "./VoiceEngines";
import { ModelPicker, Service } from "./ModelPicker";

const KEY: Record<Service, string> = { nvidia: "NVIDIA_API_KEY", google: "GOOGLE_API_KEY", ollama: "" };
const WRITER: Record<Service, string> = { nvidia: "NVIDIA_MODEL", google: "GOOGLE_MODEL", ollama: "OLLAMA_MODEL" };
const EYES: Record<Service, string> = { nvidia: "NVIDIA_VISION_MODEL", google: "GOOGLE_VISION_MODEL", ollama: "VISION_MODEL" };

type View = { secrets: Record<string, { label: string; set: boolean; hint: string }>; values: Record<string, string>; choices: Record<string, string[]>; fields: Field[] };
type Example = { name: string; description: string; stages: string[]; installed: boolean; size: number };
type Skill = { name: string; description: string; private: boolean; stages: string[]; on: boolean; shortened: boolean; tooBig: boolean };
type Ready = { ok: boolean; items: { id: string; label: string; ok: boolean; detail: string; fix: string; needed: boolean }[] };
const STAGES = ["topics", "trends", "hooks", "script", "critic", "director", "ai-edit", "footage"];

export const Settings: React.FC<{ fail: (e: unknown) => void; run: (path: string, body?: unknown) => Promise<any>; busy: boolean }> = ({ fail, run, busy }) => {
  const [view, setView] = useState<View | null>(null);
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [text, setText] = useState<Record<string, string>>({});
  const [theme, pick] = useState(getTheme());
  const [note, setNote] = useState("");
  const [skills, setSkills] = useState<Skill[]>([]);
  const [ready, setReady] = useState<Ready | null>(null);
  const [tested, setTested] = useState("");
  const [mine, setMine] = useState({ name: "", description: "", body: "", stages: [] as string[] });
  const [editing, setEditing] = useState("");
  const [examples, setExamples] = useState<Example[]>([]);
  const [tab, setTab] = useState(() => { try { return localStorage.getItem("oe.settings") || "keys"; } catch { return "ai"; } });
  useEffect(() => { try { localStorage.setItem("oe.settings", tab); } catch { /* private window */ } }, [tab]);

  const check = useCallback(() => { api<Ready>("/readiness").then(setReady).catch(fail); api<Skill[]>("/skills").then(setSkills).catch(fail); api<Example[]>("/skills/examples").then(setExamples).catch(fail); }, [fail]);
  const load = useCallback((v: View) => { setView(v); setText(v.values); setKeys({}); check(); }, [check]);
  useEffect(() => { api<View>("/settings").then(load).catch(fail); }, [fail, load]);
  const save = async (body: Record<string, string | null>) => {
    try { load(await api<View>("/settings", body, "PUT")); setNote("Saved"); setTested(""); window.setTimeout(() => setNote(""), 2500); } catch (e) { fail(e); }
  };
  if (!view) return <div className="page"><p role="status"><i className="spin" /> Loading settings…</p></div>;
  const v = view.values;
  const provider = v.LLM_PROVIDER as Service;
  const eyes = (v.VISION_PROVIDER === "auto" ? (KEY[provider] && view.secrets[KEY[provider]].set ? provider : "ollama") : v.VISION_PROVIDER) as Service | "off";
  const stamp = (s: Service) => (KEY[s] ? view.secrets[KEY[s]].hint : "");
  const choose = (k: string, label: string, options: [string, string][], help = "") => (
    <label>{label}
      <select value={v[k]} onChange={(e) => save({ [k]: e.target.value })}>{options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
      {help && <span className="muted">{help}</span>}
    </label>
  );
  const secret = (k: string) => {
    const s = view.secrets[k];
    return (
      <div className="row" key={k}>
        <label className="grow"><span>{s.label} {s.set && <span className="badge ready">saved {s.hint}</span>}</span>
          <input type="password" autoComplete="off" value={keys[k] ?? ""} placeholder={s.set ? "enter a new key to replace it" : "paste key"} onChange={(e) => setKeys({ ...keys, [k]: e.target.value })} />
        </label>
        <button disabled={!keys[k]} onClick={() => save({ [k]: keys[k] })}>Save key</button>
        <button disabled={!s.set} onClick={() => save({ [k]: null })}>Remove</button>
      </div>
    );
  };
  const box = (k: string, label: string, help: string) => (
    <label>{label}<input value={text[k] ?? ""} onChange={(e) => setText({ ...text, [k]: e.target.value })} onBlur={() => text[k] !== v[k] && save({ [k]: text[k] || null })} />
      <span className="muted">{help}</span></label>
  );

  const TABS: [string, string][] = [["brand", "Brand and channel"], ["keys", "API keys"], ["ai", "AI writer"], ["media", "Footage and graphics"], ["voice", "Voice"], ["skills", "AI skills"], ["system", "System"], ["look", "Appearance"]];
  return (
    <div className="workspace">
      <div className="work-head">
        <div className="grow"><h1>Settings</h1><p className="muted">Changes are saved as you make them.</p></div>
        <span role="status" className="muted">{note}</span>
      </div>
      <div className="script-grid settings-grid">
        <aside className="rail" aria-label="Settings sections">
          <div className="rail-list" role="tablist" aria-orientation="vertical">
            {TABS.map(([id, name]) => <button key={id} role="tab" aria-selected={tab === id} className={"rail-item" + (tab === id ? " on" : "")} onClick={() => setTab(id)}><span className="rail-title">{name}</span></button>)}
          </div>
        </aside>
        <section className="pane settings-pane" role="tabpanel">
          {tab === "brand" && <>
      <h2>Brand and channel</h2>
      <p className="muted">Your name, logo, colours and a short profile of the channel. Kept in the placeholders folder (git ignores it).</p>
      <BrandSettings fail={fail} onChange={check} />

          </>}
          {tab === "keys" && <>
      <h2>API keys</h2>
      <div className="card">
        <p className="muted">Paste a key and press Save key. Keys stay in this app’s settings file on your computer. Models for each service load after its key is saved.</p>
        {secret("NVIDIA_API_KEY")}
        {secret("GOOGLE_API_KEY")}
        {secret("ELEVENLABS_API_KEY")}
        <p className="muted">NVIDIA keys start with nvapi- (build.nvidia.com). Google keys come from aistudio.google.com.</p>
      </div>

          </>}
          {tab === "ai" && <>
      <h2>AI writer</h2>
      <div className="card">
        {choose("LLM_PROVIDER", "Service", [["ollama", "Ollama (on this computer)"], ["nvidia", "NVIDIA NIM (online)"], ["google", "Google AI Studio (online)"]])}
        {provider === "google" && <p className="muted">Get a key at aistudio.google.com. On Google’s free tier, what you send can be used to improve their products and may be read by reviewers, so keep private material out.</p>}
        <ModelPicker key={"writer-" + provider} label="Writer model" provider={provider} stamp={stamp(provider)}
          value={v[WRITER[provider]]} onChange={(id) => save({ [WRITER[provider]]: id })} />
        <div className="row">
          <button disabled={busy} onClick={async () => { setTested(""); const r = await run("/llm/test"); if (r) setTested(`${r.model} answered in ${r.seconds}s`); }}><Icon name="pulse" size={14} /> Test connection</button>
          {tested && <span className="badge ready" role="status">{tested}</span>}
        </div>
        <div className="grid wide">
          {choose("QUALITY", "Speed or polish", [["full", "Full: write, review, rewrite"], ["fast", "Fast: fewer AI calls"]], "Fast skips the editor's review and extra hook rounds. Use it when the model is slow.")}
          {provider === "nvidia" && choose("NVIDIA_THINKING", "Model's hidden reasoning", [["off", "Off (faster)"], ["on", "On"]], "Long reasoning is a common cause of slow replies. Not every model obeys this.")}
          {provider === "google" && choose("GOOGLE_THINKING", "Gemini’s hidden reasoning", [["low", "Low (faster)"], ["default", "Model’s default"]], "Less reasoning means quicker replies.")}
        </div>
      </div>

          </>}
          {tab === "media" && <>
      <h2>Footage and graphics</h2>
      <div className="card">
        <div className="grid wide">
          {choose("EFFECTS_3D", "3D coins, globe, tunnel and particles", [["some", "Some, where the story fits"], ["more", "More"], ["off", "Off"]], "Applies to new drafts, and when you press “Redo graphics” in Review.")}
          {choose("VISION_PROVIDER", "Who looks at video frames", [["auto", "Automatic"], ["ollama", "Ollama"], ["nvidia", "NVIDIA"], ["google", "Google AI Studio"], ["off", "Nobody (no AI ranking)"]], "Used to pick the right moment of a clip. Turning it off is much faster.")}
        </div>
        {eyes !== "off" && <ModelPicker key={"vision-" + eyes} label="Vision model (can see images)" vision provider={eyes} stamp={stamp(eyes)}
          value={v[EYES[eyes]]} onChange={(id) => save({ [EYES[eyes]]: id })} />}
        {box("FOOTAGE_PROVIDERS", "Footage sources, in order", "library, youtube_cc, youtube, pexels. “youtube” means any video: you must have the right to use it.")}
        {box("MEDIA_LIBRARY", "My clips folder", "A folder of your own videos and pictures.")}
        {secret("PEXELS_API_KEY")}
      </div>

          </>}
          {tab === "voice" && <>
      <h2>Voice and research</h2>
      <div className="card">
        {choose("TTS_ENGINE", "Default AI voice engine for new reels", view.choices.TTS_ENGINE.map((o) => [o, o]), "Python paths and the other voice options are under All other settings.")}
        {box("ELEVENLABS_MODEL", "ElevenLabs model", "eleven_multilingual_v2 speaks Hindi and English. eleven_v3 is newer and more expressive.")}
        {secret("OLLAMA_API_KEY")}
        {secret("HF_TOKEN")}
      </div>

      <h2>Voice engines</h2>
      <p className="muted">Each engine runs in its own Python. “Install and download” adds the packages it needs there (PyTorch is a large download) and then fetches the model files. You can watch it in the bar at the top and in Activity.</p>
      <VoiceEngines run={run} busy={busy} fail={fail} />

          </>}
          {tab === "skills" && <>
      <h2>AI skills</h2>
      <p className="muted">Notes the AI reads at each step. Which ones were sent is written in Activity. The script rules that can be measured (length, hook, one request, loop) are also checked by the app itself.</p>
      <div className="card">
        {choose("SKILL_DETAIL", "How much of each skill to send", [["auto", "Automatic: whole online, fitted for Ollama"], ["full", "Always the whole skill"], ["essentials", "Essentials only (fastest)"]], "More text means better guidance but slower replies, mostly on a local model.")}
        {skills.map((k) => (
          <div className="skill" key={k.name}>
            <label className="check grow">
              <input type="checkbox" checked={k.on} onChange={(e) => {
                const off = skills.filter((x) => (x.name === k.name ? !e.target.checked : !x.on)).map((x) => x.name);
                save({ SKILLS_OFF: off.join(",") || null });
              }} />
              <span><b>{k.name}</b> <span className="muted">{k.private ? "yours · " : ""}{k.stages.length ? "used for " + k.stages.join(", ") : "no steps listed, so never used"}{k.shortened ? " · essentials only on some steps" : ""}{k.tooBig ? " · left out of some steps: no room" : ""} · {k.description}</span></span>
            </label>
            {k.private && <button aria-label={`Edit skill ${k.name}`} onClick={async () => {
              try { const s = await api<{ name: string; description: string; body: string; stages: string[] }>(`/skills/${encodeURIComponent(k.name)}`); setMine(s); setEditing(s.name); } catch (e) { fail(e); }
            }}>Edit</button>}
            {k.private && <button className="icononly" aria-label={`Delete skill ${k.name}`} onClick={async () => {
              if (!window.confirm(`Delete your skill “${k.name}”?`)) return;
              try { await api(`/skills/${encodeURIComponent(k.name)}`, undefined, "DELETE"); check(); } catch (e) { fail(e); }
            }}><Icon name="trash" /></button>}
          </div>
        ))}
        <details open={!!editing}>
          <summary>{editing ? `Editing “${editing}”` : "Add a skill"}</summary>
          <label>Upload a SKILL.md or any .md file<input type="file" accept=".md,.txt" disabled={!!editing} onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const body = await f.text();
            const head = (key: string) => body.match(new RegExp(`^${key}:\\s*(.+)$`, "m"))?.[1].trim() ?? "";
            setMine({ ...mine, body, name: head("name") || f.name.replace(/\.\w+$/, ""), description: head("description").slice(0, 300) });
          }} /></label>
          <label>Name<input value={mine.name} disabled={!!editing} onChange={(e) => setMine({ ...mine, name: e.target.value })} /></label>
          <label>What it teaches<input value={mine.description} onChange={(e) => setMine({ ...mine, description: e.target.value })} /></label>
          <label>Instructions<textarea rows={6} value={mine.body} onChange={(e) => setMine({ ...mine, body: e.target.value })} /></label>
          <fieldset><legend>Use it when the AI is doing</legend>
            <div className="row">{STAGES.map((s) => <label className="check" key={s}><input type="checkbox" checked={mine.stages.includes(s)} onChange={(e) => setMine({ ...mine, stages: e.target.checked ? [...mine.stages, s] : mine.stages.filter((x) => x !== s) })} /> {s}</label>)}</div>
          </fieldset>
          <button className="primary" disabled={!mine.name || !mine.body || !mine.stages.length} onClick={async () => {
            try { await api("/skills", mine); setMine({ name: "", description: "", body: "", stages: [] }); setEditing(""); check(); setNote(editing ? "Skill saved" : "Skill added"); } catch (e) { fail(e); }
          }}>{editing ? "Save changes" : "Add skill"}</button>
          {editing && <button onClick={() => { setEditing(""); setMine({ name: "", description: "", body: "", stages: [] }); }}>Cancel</button>}
          <p className="muted">Saved in placeholders/skills/, which git ignores.</p>
        </details>
      </div>

      <h3>Example skills for your channel</h3>
      <p className="muted">One detailed example for each part of the pipeline. Fill in the channel profile above, then create your own copies: the placeholders are replaced with your channel name, niche, audience, tone and rules. Existing files are never overwritten unless you say so.</p>
      <div className="card">
        {examples.map((x) => (
          <div className="skill" key={x.name}><span className="grow"><b>{x.name}</b> <span className="muted">{x.installed ? "yours · " : ""}used for {x.stages.join(", ")} · {x.description}</span></span>
            <button onClick={async () => { try { await api("/skills/examples", { names: [x.name], overwrite: x.installed && window.confirm(`Replace your “${x.name}” with a fresh copy?`) }); check(); } catch (e) { fail(e); } }}>{x.installed ? "Reset" : "Create"}</button></div>
        ))}
        <div className="row">
          <button className="primary" onClick={async () => { try { const r = await api<{ installed: string[]; skipped: string[] }>("/skills/examples", {}); check(); setNote(`${r.installed.length} created, ${r.skipped.length} kept as they were`); } catch (e) { fail(e); } }}>Create my skills from examples</button>
        </div>
      </div>

          </>}
          {tab === "system" && <>
      <h2>System check</h2>
      <div className="card">
        {!ready && <p role="status"><i className="spin" /> Checking…</p>}
        {ready?.items.map((i) => (
          <div className="readyrow" key={i.id}>
            <span className={"state " + (i.ok ? "ok" : i.needed ? "bad" : "soft")}><Icon name={i.ok ? "check" : "alert"} size={14} /></span>
            <b>{i.label}</b><span>{i.detail}{!i.ok && !i.needed ? " (optional)" : ""}{i.fix ? `. ${i.fix}` : ""}</span>
          </div>
        ))}
        <button onClick={check}><Icon name="refresh" size={14} /> Check again</button>
      </div>

      <h2>All other settings</h2>
      <p className="muted">Everything the app reads from its .env file can be set here. Settings that decide which program runs or where a key is sent are only accepted from this page.</p>
      <AdvancedSettings fields={view.fields} values={view.values} save={save} fail={fail}
        skip={[]} />

          </>}
          {tab === "look" && <>
      <h2>App theme</h2>
      <div className="row">{THEMES.map(([id, label]) => <button key={id} className={theme === id ? "on" : ""} aria-pressed={theme === id} onClick={() => { setTheme(id); pick(id); }}>{label}</button>)}</div>
      <p className="muted">API keys are stored on this computer in data/settings.json (not encrypted). A saved key is never sent back to this page.</p>
          </>}
        </section>
      </div>
    </div>
  );
};
