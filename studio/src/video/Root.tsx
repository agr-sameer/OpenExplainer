import React from "react";
import { Composition } from "remotion";
import { Reel } from "./Reel";
import { FPS, ReelProps, canvasOf, totalFrames } from "./types";

const empty = { project: { scenes: [], brand: {}, captions: {}, audio: {}, sources: [] }, mediaBase: "" } as unknown as ReelProps;
const meta = ({ props }: { props: ReelProps }) => ({ durationInFrames: totalFrames(props.project), width: canvasOf(props.project).w, height: canvasOf(props.project).h });

export const Root: React.FC = () => (
  <>
    <Composition id="Reel" component={Reel} width={1080} height={1920} fps={FPS} durationInFrames={1} defaultProps={empty} calculateMetadata={meta} />
  </>
);
