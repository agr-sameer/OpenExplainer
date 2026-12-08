/* Every timeline edit, as plain functions on a project. The UI only calls these. */
import { OVERLAYS } from "../video/overlays";
import { FPS, Overlay, Project, Scene, Sfx, Shot, frames } from "../video/types";

export type Kind = "scene" | "gfx" | "shot" | "sfx" | "voice" | "music" | "captions";
export type Sel = { kind: Kind; scene: string; id: string } | null;
export type SoundInfo = { cue: string; label: string; takes: number; seconds: number; lead: number };
export type SoundLib = { cues: SoundInfo[]; earshot: boolean; cardSound: Record<string, [string, number]>; counts: string[]; lists: string[] };

export const uid = () => Math.random().toString(36).slice(2, 10);
/* everything sits on whole frames */
export const q = (t: number) => Math.round(Math.round(t * FPS) / FPS * 1000) / 1000;
export const limit = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));
export const timecode = (t: number) => {
  const f = Math.max(0, Math.round(t * FPS));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(Math.floor(f / FPS / 60))}:${two(Math.floor(f / FPS) % 60)}:${two(f % FPS)}`;
};

export const starts = (p: Project) => {
  let f = 0;
  return p.scenes.map((s) => { const at = f / FPS; f += frames(s.duration); return at; });
};
export const sceneAt = (p: Project, t: number) => {
  const st = starts(p);
  for (let i = p.scenes.length - 1; i >= 0; i--) if (t >= st[i] - 0.001) return i;
  return 0;
};
export const sceneIndex = (p: Project, id: string) => p.scenes.findIndex((s) => s.id === id);

/* shots made before clips had ids */
export const shotId = (s: Scene, k: number) => s.shots[k].id ?? `${s.id}#${k}`;
export const findShot = (s: Scene, id: string) => s.shots.findIndex((_, k) => shotId(s, k) === id);
const nameShots = (s: Scene) => s.shots.forEach((x, k) => { if (!x.id) x.id = `${s.id}#${k}`; });

export const voiceLength = (s: Scene) => Math.max(0.4, (s.words.length ? s.words[s.words.length - 1].end : s.voiceAt + 1) - s.voiceAt + 0.1);

/* ---------- the effects a graphic brings with it (mirrors auto_sfx in the backend) */
export const soundsFor = (o: Overlay, lib: SoundLib | null): Sfx[] => {
  if (!lib || o.sound === "none") return [];
  const out: Sfx[] = [];
  const add = (after: number, cue: string) => out.push({ id: uid(), cue, at: q(o.at + after), off: q(after), take: Math.floor(Math.random() * 12), gain: 1, mute: false, link: o.id, mine: true });
  if (o.sound) add(0.1, o.sound);
  else if (lib.cardSound[o.type]) add(lib.cardSound[o.type][1], lib.cardSound[o.type][0]);
  if (lib.counts.includes(o.type)) { add(0.2, "count"); add(1.15, "chime"); }
  if (lib.lists.includes(o.type)) {
    const step = ["lineChart", "barChart", "chart"].includes(o.type) ? "bell" : "pop";
    for (let k = 0; k < Math.min(8, (o.props.items ?? []).length); k++) add(0.3 + 0.4 * k, step);
  }
  return out;
};
export const resound = (s: Scene, o: Overlay, lib: SoundLib | null) => {
  s.sfx = [...(s.sfx ?? []).filter((x) => x.link !== o.id), ...soundsFor(o, lib)];
};

/* linked effects follow their graphic, also into another scene */
const carry = (from: Scene, to: Scene, o: Overlay) => {
  const mine = (from.sfx ?? []).filter((x) => x.link === o.id);
  if (!mine.length) return;
  from.sfx = (from.sfx ?? []).filter((x) => x.link !== o.id);
  to.sfx = [...(to.sfx ?? []), ...mine.map((x) => ({ ...x, mine: true, at: q(limit(o.at + (x.off ?? 0), 0, to.duration - 0.03)) }))];
};

/* overwrite edit, as on a video track: the clip you place wins, neighbours give way */
export const overwrite = (s: Scene, keep: Shot) => {
  const a = keep.at, b = keep.at + keep.dur;
  const out: Shot[] = [keep];
  for (const x of s.shots) {
    if (x === keep) continue;
    const x0 = x.at, x1 = x.at + x.dur, speed = x.speed ?? 1;
    if (x1 <= a + 0.001 || x0 >= b - 0.001) { out.push(x); continue; }
    if (a - x0 >= 0.2) out.push({ ...x, dur: q(a - x0) });
    if (x1 - b >= 0.2) out.push({ ...x, id: a - x0 >= 0.2 ? uid() : x.id, at: q(b), dur: q(x1 - b), offset: x.kind === "video" ? q((x.offset ?? 0) + (b - x0) * speed) : 0 });
  }
  s.shots = out.sort((m, n) => m.at - n.at);
};

const longest = (x: Shot) => (x.kind === "video" && x.duration ? Math.max(0.2, (x.duration - (x.offset ?? 0)) / (x.speed ?? 1)) : 600);

/* ---------- move: returns the selection, which may now live in another scene */
export function move(p: Project, sel: NonNullable<Sel>, to: number): Sel {
  const st = starts(p);
  if (sel.kind === "music") { p.audio.musicStart = q(limit(to, 0, st[st.length - 1])); return sel; }
  const i = sceneIndex(p, sel.scene);
  if (i < 0) return sel;
  const s = p.scenes[i];
  if (sel.kind === "voice") {
    const at = q(limit(to - st[i], 0, s.duration - voiceLength(s)));
    const d = at - s.voiceAt;
    s.voiceAt = at;
    s.voiceShift = q((s.voiceShift ?? 0) + d);
    s.words = s.words.map((w) => ({ ...w, start: q(w.start + d), end: q(w.end + d) }));
    return sel;
  }
  const j = sceneAt(p, to);
  const t = p.scenes[j];
  const at = to - st[j];
  if (sel.kind === "gfx") {
    const o = s.overlays.find((x) => x.id === sel.id);
    if (!o) return sel;
    o.at = q(limit(at, 0, t.duration - 0.3));
    o.dur = q(Math.min(o.dur, t.duration - o.at));
    o.mine = true;
    if (t !== s) { s.overlays = s.overlays.filter((x) => x !== o); t.overlays.push(o); }
    carry(s, t, o);
  } else if (sel.kind === "shot") {
    nameShots(s);
    if (t !== s) nameShots(t);
    const x = s.shots.find((v) => v.id === sel.id);
    if (!x) return sel;
    x.at = q(limit(at, 0, t.duration - 0.2));
    x.dur = q(Math.min(x.dur, t.duration - x.at));
    if (t !== s) { s.shots = s.shots.filter((v) => v !== x); t.shots.push(x); }
    overwrite(t, x);
  } else if (sel.kind === "sfx") {
    const x = (s.sfx ?? []).find((v) => v.id === sel.id);
    if (!x) return sel;
    x.at = q(limit(at, 0, t.duration - 0.03));
    x.mine = true;
    if (t !== s) { s.sfx = (s.sfx ?? []).filter((v) => v !== x); t.sfx = [...(t.sfx ?? []), x]; x.link = ""; }
    const host = t.overlays.find((o) => o.id === x.link);
    if (host) x.off = q(x.at - host.at);
  }
  return { ...sel, scene: t.id };
}

/* ---------- trim one edge to a timeline position */
export function trim(p: Project, sel: NonNullable<Sel>, edge: "l" | "r", to: number) {
  const st = starts(p);
  const i = sceneIndex(p, sel.scene);
  if (i < 0) return;
  const s = p.scenes[i];
  const at = to - st[i];
  if (sel.kind === "scene") return setSceneLength(p, i, at);
  if (sel.kind === "gfx") {
    const o = s.overlays.find((x) => x.id === sel.id);
    if (!o) return;
    const end = o.at + o.dur;
    if (edge === "r") o.dur = q(limit(at, o.at + 0.3, s.duration) - o.at);
    else { o.at = q(limit(at, 0, end - 0.3)); o.dur = q(end - o.at); carry(s, s, o); }
    o.mine = true;
  } else if (sel.kind === "shot") {
    nameShots(s);
    const x = s.shots.find((v) => v.id === sel.id);
    if (!x) return;
    const end = x.at + x.dur, speed = x.speed ?? 1;
    if (edge === "r") x.dur = q(limit(at, x.at + 0.2, Math.min(s.duration, x.at + longest(x))) - x.at);
    else {
      const room = x.kind === "video" ? (x.offset ?? 0) / speed : 600; // no earlier than the start of the clip
      const a = q(limit(at, Math.max(0, x.at - room), end - 0.2));
      if (x.kind === "video") x.offset = q(Math.max(0, (x.offset ?? 0) + (a - x.at) * speed));
      x.at = a;
      x.dur = q(end - a);
    }
    overwrite(s, x);
  }
}

/* ripple: make a scene longer or shorter; everything after it moves along */
export function setSceneLength(p: Project, i: number, seconds: number) {
  const s = p.scenes[i];
  const min = s.words.length ? s.words[s.words.length - 1].end + 0.05 : 1;
  const next = q(limit(seconds, min, 60));
  s.hold = q((s.hold ?? 0) + next - s.duration);
  const old = s.duration;
  s.duration = next;
  const fit = <T extends { at: number; dur: number }>(x: T) => {
    if (Math.abs(x.at + x.dur - old) < 0.06) x.dur = q(Math.max(0.2, next - x.at)); // it reached the end: it still does
    if (x.at > next - 0.2) x.at = q(Math.max(0, next - 0.2));
    x.dur = q(Math.min(x.dur, next - x.at));
    return x;
  };
  s.overlays.forEach(fit);
  s.shots.forEach(fit);
  s.sfx?.forEach((x) => { x.at = q(Math.min(x.at, next - 0.03)); });
}

export function split(p: Project, sel: NonNullable<Sel>, t: number): Sel {
  const i = sceneIndex(p, sel.scene);
  if (i < 0) return sel;
  const s = p.scenes[i];
  const at = q(t - starts(p)[i]);
  if (sel.kind === "gfx") {
    const o = s.overlays.find((x) => x.id === sel.id);
    if (!o || at < o.at + 0.2 || at > o.at + o.dur - 0.2) return sel;
    const second = { ...structuredClone(o), id: uid(), mine: true, at, dur: q(o.at + o.dur - at), sound: "none" };
    o.dur = q(at - o.at);
    o.mine = true;
    s.overlays.push(second);
    return { ...sel, id: second.id };
  }
  if (sel.kind === "shot") {
    nameShots(s);
    const x = s.shots.find((v) => v.id === sel.id);
    if (!x || at < x.at + 0.2 || at > x.at + x.dur - 0.2) return sel;
    const second: Shot = { ...structuredClone(x), id: uid(), at, dur: q(x.at + x.dur - at), offset: x.kind === "video" ? q((x.offset ?? 0) + (at - x.at) * (x.speed ?? 1)) : 0 };
    x.dur = q(at - x.at);
    s.shots.push(second);
    s.shots.sort((a, b) => a.at - b.at);
    return { ...sel, id: second.id! };
  }
  return sel;
}

export function remove(p: Project, sel: NonNullable<Sel>) {
  const s = p.scenes[sceneIndex(p, sel.scene)];
  if (sel.kind === "music") { p.audio.music = ""; p.audio.musicName = ""; return; }
  if (!s) return;
  if (sel.kind === "gfx") { s.overlays = s.overlays.filter((x) => x.id !== sel.id); s.sfx = (s.sfx ?? []).filter((x) => x.link !== sel.id); }
  if (sel.kind === "shot") { nameShots(s); s.shots = s.shots.filter((x) => x.id !== sel.id); }
  if (sel.kind === "sfx") s.sfx = (s.sfx ?? []).filter((x) => x.id !== sel.id);
}

export function duplicate(p: Project, sel: NonNullable<Sel>): Sel {
  const s = p.scenes[sceneIndex(p, sel.scene)];
  if (!s) return sel;
  const id = uid();
  if (sel.kind === "gfx") {
    const o = s.overlays.find((x) => x.id === sel.id);
    if (!o) return sel;
    const at = q(Math.min(s.duration - 0.4, o.at + 0.5));
    s.overlays.push({ ...structuredClone(o), id, mine: true, at, dur: q(Math.min(o.dur, s.duration - at)), sound: "none" });
  } else if (sel.kind === "sfx") {
    const x = (s.sfx ?? []).find((v) => v.id === sel.id);
    if (!x) return sel;
    s.sfx!.push({ ...x, id, link: "", mine: true, at: q(Math.min(s.duration - 0.03, x.at + 0.25)) });
  } else if (sel.kind === "shot") {
    nameShots(s);
    const x = s.shots.find((v) => v.id === sel.id);
    if (!x) return sel;
    const at = q(Math.min(s.duration - 0.2, x.at + x.dur));
    const copy = { ...structuredClone(x), id, at, dur: q(Math.min(x.dur, s.duration - at)) };
    s.shots.push(copy);
    overwrite(s, copy);
  } else return sel;
  return { ...sel, id };
}

export function addGraphic(p: Project, type: string, t: number, lib: SoundLib | null): Sel {
  const i = sceneAt(p, t);
  const s = p.scenes[i];
  const at = q(limit(t - starts(p)[i], 0, s.duration - 0.5));
  const o: Overlay = { id: uid(), type, mine: true, at, dur: q(Math.min(4, s.duration - at)), props: structuredClone(OVERLAYS[type].defaults) };
  if (/3d$/.test(type) && /tunnel|particles/.test(type)) { s.overlays.unshift(o); o.at = 0; o.dur = s.duration; } // backdrops go behind
  else s.overlays.push(o);
  resound(s, o, lib);
  return { kind: "gfx", scene: s.id, id: o.id };
}

export function addSound(p: Project, cue: string, t: number, file?: { src: string; name: string }): Sel {
  const i = sceneAt(p, t);
  const s = p.scenes[i];
  const x: Sfx = { id: uid(), cue, at: q(limit(t - starts(p)[i], 0, s.duration - 0.03)), take: 0, gain: 1, mute: false, link: "", mine: true, ...(file ? { file: file.src, name: file.name } : {}) };
  s.sfx = [...(s.sfx ?? []), x];
  return { kind: "sfx", scene: s.id, id: x.id };
}

/* places a dragged edge likes to stick to */
export function snapPoints(p: Project, skip: string, playhead: number) {
  const st = starts(p);
  const out = [0, playhead];
  p.scenes.forEach((s, i) => {
    const b = st[i];
    out.push(b, b + s.duration);
    s.overlays.forEach((o) => { if (o.id !== skip) out.push(b + o.at, b + o.at + o.dur); });
    s.shots.forEach((x, k) => { if (shotId(s, k) !== skip) out.push(b + x.at, b + x.at + x.dur); });
    s.words.forEach((w) => out.push(b + w.start));
  });
  return out;
}
export const snapTo = (t: number, points: number[], within: number) => {
  let best: number | null = null;
  for (const x of points) if (Math.abs(x - t) <= within && (best === null || Math.abs(x - t) < Math.abs(best - t))) best = x;
  return best;
};

/** Ripple delete: remove it and close the gap it leaves (footage later in the scene slides left). */
export function rippleRemove(p: Project, sel: NonNullable<Sel>) {
  const s = p.scenes[sceneIndex(p, sel.scene)];
  if (sel.kind === "shot" && s) {
    nameShots(s);
    const x = s.shots.find((v) => v.id === sel.id);
    if (x) {
      const end = x.at + x.dur, gap = x.dur;
      remove(p, sel);
      for (const o of s.shots) if (o.at >= end - 0.001) o.at = q(o.at - gap);
      return;
    }
  }
  remove(p, sel);
}
