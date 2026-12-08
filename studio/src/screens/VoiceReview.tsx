/* Voice and review on one page: make the voice, then watch the draft and approve it scene by scene. */
import React, { useState } from "react";
import type { Ctx } from "../App";
import { Review } from "./Review";
import { Voice } from "./Voice";

type Props = Ctx & {
  act: (path: string, body: unknown, method?: string) => Promise<any>;
  lab: () => void; back: () => void; next: () => void;
  edit: (scene: string) => void; approve: (scene: string, value: boolean) => void;
};

export const VoiceReview: React.FC<Props> = (props) => {
  const { project, lab, back, next, edit, approve, act, ...ctx } = props;
  const made = project.scenes.length > 0;
  const [view, setView] = useState<"voice" | "review">(made ? "review" : "voice");
  const approved = project.approvedScenes?.length ?? 0;
  return (
    <div className="vr">
      <div className="viewswitch" role="tablist" aria-label="Voice and review">
        <button role="tab" aria-selected={view === "voice"} className={view === "voice" ? "on" : ""} onClick={() => setView("voice")}>Voice</button>
        <button role="tab" aria-selected={view === "review"} className={view === "review" ? "on" : ""} disabled={!made} title={made ? "" : "Generate the voice first"} onClick={() => setView("review")}>
          Review{made && <span className="count tc">{approved}/{project.scenes.length}</span>}
        </button>
      </div>
      <div className="vr-body">
        {view === "voice"
          ? <Voice {...ctx} project={project} act={act} lab={lab} back={back} next={() => setView("review")} />
          : <Review {...ctx} project={project} next={next} voice={() => setView("voice")} edit={edit} approve={approve} />}
      </div>
    </div>
  );
};
