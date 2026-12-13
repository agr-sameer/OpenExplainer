import type { Grade } from "./grade";
import type { Keyframes } from "./keyframes";
export type VoiceFx = { denoise?: number; rumble?: boolean; eq?: string; compress?: boolean; level?: boolean };
export const FPS = 30;
/* video sizes. The graphics are drawn on a 1080x1920 stage; other sizes scale and centre that stage, and footage fills the whole frame. */
export const FORMATS: Record<string, { w: number; h: number; name: string; use: string }> = {
  "9:16": { w: 1080, h: 1920, name: "Vertical 9:16", use: "Reels, Shorts, TikTok" },
  "4:5": { w: 1080, h: 1350, name: "Portrait 4:5", use: "Instagram and Facebook feed" },
  "3:4": { w: 1080, h: 1440, name: "Portrait 3:4", use: "Pinterest, feed" },
  "1:1": { w: 1080, h: 1080, name: "Square 1:1", use: "LinkedIn, feed" },
  "16:9": { w: 1920, h: 1080, name: "Landscape 16:9", use: "YouTube, web, presentations" },
};
export const canvasOf = (p: { format?: string }) => FORMATS[p.format ?? "9:16"] ?? FORMATS["9:16"];
/** Where the 1080x1920 graphics stage sits in the frame: canvas = offset + stage * scale. Vertical is the identity. */
export const stageOf = (p: { format?: string }) => {
  const c = canvasOf(p);
  if (c.w === 1080 && c.h === 1920) return { w: c.w, h: c.h, s: 1, ox: 0, oy: 0, vertical: true };
  const s = Math.min(c.w / 1080, c.h / 1500);
  return { w: c.w, h: c.h, s, ox: (c.w - 1080 * s) / 2, oy: c.h / 2 - 950 * s, vertical: false };
};
export type Word = { text: string; start: number; end: number };
/* how a graphic is placed and animated, on top of its own content */
export type LayerStyle = { align?: "left" | "center" | "right"; x?: number; y?: number; scale?: number; rotate?: number; opacity?: number; speed?: number; enter?: string; exit?: string; colors?: Record<string, string>; glow?: number; glowColor?: string; blur?: number; brightness?: number; contrast?: number; saturate?: number; hue?: number; shadow?: number };
export type Overlay = { id: string; type: string; at: number; dur: number; props: Record<string, any>; mine?: boolean; style?: LayerStyle; sound?: string; kf?: Keyframes };
export type Shot = {
  id?: string; kind: "video" | "image"; src: string; at: number; dur: number; offset?: number; duration?: number; move?: string;
  speed?: number; scale?: number; x?: number; y?: number; rotate?: number; opacity?: number; fit?: "cover" | "contain";
  source?: string; cutStart?: number; cropX?: number; kf?: Keyframes;
  credit?: string; license?: string; url?: string | null; provider?: string; reason?: string; score?: number; sourceStart?: number; sheet?: string; slicedBy?: string;
};
export type Sfx = { id: string; cue: string; at: number; take?: number; gain?: number; mute?: boolean; link?: string; off?: number; mine?: boolean; file?: string; name?: string };
export type Candidate = { provider: string; title: string; url: string; thumb?: string; credit?: string; license?: string; duration?: number; score: number; reason?: string; query?: string; path?: string; download?: string };
export type Scene = {
  id: string; duration: number; voice: string; voiceAt: number; words: Word[]; chip: string; source: string;
  shots: Shot[]; candidates: Candidate[]; transition: string; filter: string; dim: number; overlays: Overlay[]; checkedNumbers?: string[];
  sfx?: Sfx[]; hideWords?: number[]; noCaptions?: boolean; voiceGain?: number; voiceFx?: string; voiceShift?: number; hold?: number; grade?: Grade;
};
export type Tracks = Partial<Record<"graphics" | "captions" | "footage" | "voice" | "sfx" | "music", { hidden?: boolean; muted?: boolean; locked?: boolean }>>;
export type Project = {
  id: string; topic: string; angle?: string; seconds: number; seriesTag?: string;
  brand: Record<string, any>; // palette colours, name, handle, logo, wordmark, art
  voice: { engine: string; name: string; speed: number; autoPace?: boolean; style?: string; fallback?: string };
  captions: { style: string; wordsPerPage: number; y: number; size: number; caps?: boolean; color?: string; hl?: string };
  audio: { music: string; musicVolume: number; sfx: boolean; sfxPack?: string; sfxVolume: number; bed?: string; sfxFile?: string; musicStart?: number; musicOffset?: number; fadeIn?: number; fadeOut?: number; duck?: number; musicName?: string; voiceFx?: VoiceFx };
  tracks?: Tracks; format?: string;
  markers?: { t: number; label?: string }[];
  bar?: { color?: string; color2?: string; colors?: string[]; mode?: "gradient" | "scene"; height?: number; pos?: "top" | "bottom"; style?: "line" | "scenes" | "dots" | "frame"; opacity?: number; glow?: number; round?: boolean;
    fill?: "none" | "shimmer" | "stripes" | "pulse"; cap?: "none" | "dot" | "comet" | "spark"; ending?: "none" | "flash" | "grow"; ticks?: boolean }; // the progress line
  hide?: Partial<Record<"chip" | "logo" | "source" | "progress", boolean>>; // screen furniture the person switched off
  sources: { id: string; title: string; url: string; text: string }[];
  direction?: Record<string, any>;
  script: any; scenes: Scene[]; credits: string[]; warnings?: string[]; rightsConfirmed?: boolean; blockers?: string[];
  overlayFlags?: { scene: string; index: number; numbers: string[] }[];
  status?: string; approvedScenes?: string[]; scriptReport?: any;
};
export type ReelProps = { project: Project; mediaBase: string };
export const frames = (s: number) => Math.max(1, Math.round(s * FPS));
export const totalFrames = (p: Project) => Math.max(1, p.scenes.reduce((a, s) => a + frames(s.duration), 0));
