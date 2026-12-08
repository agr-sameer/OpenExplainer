/* The draft, scene by scene: scenes are vertical tabs, the player stays in view, approve as you go. */
import React, { useMemo, useRef, useState } from "react";
import { Player, PlayerRef, Thumbnail } from "@remotion/player";
import type { Ctx } from "../App";
import { Icon } from "../icons";
import { OVERLAYS } from "../video/overlays";
import { Reel } from "../video/Reel";
import { FPS, canvasOf, frames, totalFrames } from "../video/types";

export const Review: React.FC<Ctx & { edit: (scene: string) => void; next: () => void; voice: () => void; approve: (scene: string, value: boolean) => void }> = ({ project, edit, next, voice, approve, busy, run }) => {
  const inputProps = useMemo(() => ({ project, mediaBase: `/media/${project.id}/` }), [project]);
  const canvas = canvasOf(project);
  const approved = new Set(project.approvedScenes ?? []);
  const player = useRef<PlayerRef>(null);
  const [at, setAt] = useState(0);
  if (!project.scenes.length) return <div className="page narrow"><p className="empty">No draft yet. Generate the voice first.</p><div className="row"><button className="primary" onClick={voice}>Go to voice</button></div></div>;
  const starts: number[] = [];
  let from = 0;
  for (const s of project.scenes) { starts.push(from); from += frames(s.duration); }
  const i = Math.min(at, project.scenes.length - 1);
  const s = project.scenes[i];
  const beat = project.script.beats.find((b: any) => b.id === s.id);
  const ok = approved.has(s.id);
  const jump = (n: number) => { setAt(n); player.current?.seekTo(starts[n] + 8); };
  const all = approved.size === project.scenes.length;
  return (
    <div className="review-grid">
      <aside className="rail" aria-label="Scenes">
        <div className="rail-head"><b>Scenes</b><span className="muted tc">{approved.size}/{project.scenes.length}</span></div>
        <div className="rail-list" role="tablist" aria-orientation="vertical">
          {project.scenes.map((x, n) => (
            <button key={x.id} role="tab" aria-selected={n === i} className={"rail-item scene" + (n === i ? " on" : "")} onClick={() => jump(n)}>
              <Thumbnail component={Reel} inputProps={inputProps} durationInFrames={totalFrames(project)} fps={FPS} compositionWidth={canvas.w} compositionHeight={canvas.h}
                frameToDisplay={Math.min(totalFrames(project) - 1, starts[n] + Math.round(frames(x.duration) * 0.88))} style={{ width: Math.round(64 * canvas.w / canvas.h), height: 64, borderRadius: 4 }} />
              <span className="rail-text"><span className="rail-title">Scene {n + 1}</span><span className="rail-meta tc">{x.duration.toFixed(1)}s</span></span>
              {approved.has(x.id) && <span className="tick-ok"><Icon name="check" size={14} /></span>}
            </button>
          ))}
        </div>
        <div className="rail-foot">
          <button disabled={busy} title="Rebuild after you changed the script, voice or settings" onClick={() => run(`/projects/${project.id}/build`)}><Icon name="refresh" size={14} /> Update video</button>
          <button disabled={busy} title="Ask the AI to choose the graphics again. Your manual graphic edits are replaced." onClick={() => { if (window.confirm("Choose all graphics again? Graphics you edited by hand are replaced.")) run(`/projects/${project.id}/build`, { redirect: true }); }}>Redo graphics</button>
        </div>
      </aside>
      <section className="player-stage" aria-label="Player">
        <Player ref={player} component={Reel} inputProps={inputProps} durationInFrames={totalFrames(project)} fps={FPS} compositionWidth={canvas.w} compositionHeight={canvas.h}
          style={{ width: "100%", height: "100%", maxWidth: "100%", maxHeight: "100%" }} controls initialFrame={Math.min(60, totalFrames(project) - 1)} acknowledgeRemotionLicense />
      </section>
      <section className="pane scene-pane" aria-label={`Scene ${i + 1}`}>
        <header className="detail-head">
          <div className="grow"><h2>Scene {i + 1}</h2><p className="muted">{s.duration.toFixed(1)}s{s.chip ? ` · ${s.chip}` : ""}</p></div>
        </header>
        {(project.warnings ?? []).map((w) => <div className="note warn" key={w}>{w}</div>)}
        <p className="said">{beat?.show}</p>
        <audio controls preload="none" src={`/media/${project.id}/${s.voice}`} />
        <dl className="facts">
          <dt>Graphics</dt><dd>{s.overlays.map((o) => OVERLAYS[o.type]?.label ?? o.type).join(", ") || "None"}</dd>
          {s.shots.map((shot: any, k) => (
            <React.Fragment key={k}>
              <dt>Clip {k + 1}</dt>
              <dd>{shot.credit || "Your file"} · {shot.license}{shot.reason ? ` · ${shot.reason}` : ""}
                {shot.sheet && <details><summary>Frames the AI looked at ({shot.slicedBy})</summary><img className="sheet" src={`/media/${project.id}/${shot.sheet}`} alt="numbered frames" /></details>}
              </dd>
            </React.Fragment>
          ))}
        </dl>
        {!s.shots.length && <div className="flag">No footage for this scene.</div>}
        <div className="row">
          <button className={ok ? "on" : ""} disabled={busy} onClick={() => approve(s.id, !ok)}>{ok ? <><Icon name="check" size={14} /> Approved</> : "Approve scene"}</button>
          <button onClick={() => edit(s.id)}>Change something</button>
          <button disabled={i === project.scenes.length - 1} onClick={() => jump(i + 1)}>Next scene <Icon name="arrow" size={14} /></button>
        </div>
        <div className="actionbar">
          <span className="grow muted">{all ? "Every scene is approved" : `${approved.size} of ${project.scenes.length} approved`}</span>
          {all ? <button className="primary" disabled={busy} onClick={next}>Continue to export <Icon name="arrow" size={14} /></button>
            : <button className="primary" disabled={busy} onClick={() => approve("all", true)}><Icon name="check" size={14} /> Approve all</button>}
        </div>
      </section>
    </div>
  );
};
