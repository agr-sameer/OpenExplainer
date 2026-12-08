/* Audio mixer: music, effects and ducking levels, and voice clean-up (Premiere's Essential Sound, roughly). */
import React from "react";
import type { Ctx } from "../App";
import { limit } from "./model";

const Row: React.FC<{ label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }> = ({ label, value, min, max, step, onChange }) => (
  <div className="slider">
    <span>{label}</span>
    <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
    <input type="number" aria-label={label + " value"} step={step} value={Math.round(value * 100) / 100} onChange={(e) => onChange(limit(+e.target.value, min, max))} />
  </div>
);

export const Mixer: React.FC<Ctx> = ({ project, update, run, busy }) => {
  const a = project.audio;
  const fx = a.voiceFx ?? {};
  const setFx = (patch: object) => update((p) => { p.audio.voiceFx = { ...(p.audio.voiceFx ?? {}), ...patch }; });
  const on = !!(fx.denoise || fx.rumble || (fx.eq && fx.eq !== "none") || fx.compress || fx.level);
  const processed = project.scenes.some((s) => s.voiceFx);
  return (
    <div>
      <h4>Levels</h4>
      <Row label="Music volume" value={a.musicVolume} min={0} max={1} step={0.02} onChange={(v) => update((p) => { p.audio.musicVolume = v; })} />
      <Row label="Effects volume" value={a.sfxVolume} min={0} max={1} step={0.02} onChange={(v) => update((p) => { p.audio.sfxVolume = v; })} />
      <Row label="Duck music under the voice" value={a.duck ?? 1} min={0} max={1} step={0.05} onChange={(v) => update((p) => { p.audio.duck = v; })} />
      <Row label="Music fade in (s)" value={a.fadeIn ?? 0.8} min={0} max={10} step={0.1} onChange={(v) => update((p) => { p.audio.fadeIn = v; })} />
      <Row label="Music fade out (s)" value={a.fadeOut ?? 1.8} min={0} max={10} step={0.1} onChange={(v) => update((p) => { p.audio.fadeOut = v; })} />
      <p className="muted">Per scene voice level and the mute buttons are on the timeline. The final video is levelled to the platform loudness automatically.</p>
      <h4>Voice clean-up</h4>
      <p className="muted">Works on your own recordings and on generated voices. The originals are kept.</p>
      <Row label="Noise removal" value={fx.denoise ?? 0} min={0} max={1} step={0.05} onChange={(v) => setFx({ denoise: v })} />
      <label className="check"><input type="checkbox" checked={!!fx.rumble} onChange={(e) => setFx({ rumble: e.target.checked })} /> Cut low rumble (below 80 Hz)</label>
      <label>Tone<select value={fx.eq ?? "none"} onChange={(e) => setFx({ eq: e.target.value })}>
        <option value="none">Untouched</option><option value="clear">Clearer speech</option><option value="warm">Warmer</option><option value="broadcast">Broadcast</option>
      </select></label>
      <label className="check"><input type="checkbox" checked={!!fx.compress} onChange={(e) => setFx({ compress: e.target.checked })} /> Even out loud and quiet words</label>
      <label className="check"><input type="checkbox" checked={!!fx.level} onChange={(e) => setFx({ level: e.target.checked })} /> Level the voice (about -16 LUFS)</label>
      <div className="row">
        <button className="primary" disabled={busy || (!on && !processed)} onClick={() => run(`/projects/${project.id}/voice-fx`, {})}>{on ? "Apply to the voice" : "Remove the clean-up"}</button>
        {processed && <span className="muted">Clean-up is on.</span>}
      </div>
    </div>
  );
};
