/* Text-based editing: click a word to jump there, select a run of words, delete them and the voice is cut to match. */
import React, { useState } from "react";
import type { Ctx } from "../App";
import { starts } from "./model";

export const Transcript: React.FC<Ctx & { seekTo: (t: number) => void; playhead: number }> = ({ project, run, busy, seekTo }) => {
  const [pick, setPick] = useState<{ scene: string; a: number; b: number } | null>(null);
  const t0 = starts(project);
  const click = (scene: string, i: number, shift: boolean, start: number) => {
    seekTo(start);
    setPick((p) => (shift && p && p.scene === scene ? { scene, a: Math.min(p.a, i), b: Math.max(p.b, i) } : { scene, a: i, b: i }));
  };
  const cut = async () => {
    if (!pick) return;
    await run(`/projects/${project.id}/cut-words`, { scene: pick.scene, first: pick.a, last: pick.b });
    setPick(null);
  };
  return (
    <div>
      <p className="muted">Click a word to jump to it. Shift-click to select a run. Deleting cuts those words out of the voice and pulls everything after them forward.</p>
      <div className="row">
        <button className="primary" disabled={busy || !pick} onClick={cut}>{pick ? `Delete ${pick.b - pick.a + 1} word${pick.b > pick.a ? "s" : ""}` : "Delete selected words"}</button>
        {pick && <button onClick={() => setPick(null)}>Clear selection</button>}
      </div>
      {project.scenes.map((s, n) => (
        <p key={s.id} className="transcript" aria-label={`Scene ${n + 1} transcript`}>
          <b>{n + 1}</b>{" "}
          {s.words.map((w, i) => {
            const on = pick?.scene === s.id && i >= pick.a && i <= pick.b;
            return <button key={i} className={"word" + (on ? " on" : "")} onClick={(e) => click(s.id, i, e.shiftKey, t0[n] + w.start)}>{w.text}</button>;
          })}
          {!s.words.length && <span className="muted">No spoken words.</span>}
        </p>
      ))}
    </div>
  );
};
