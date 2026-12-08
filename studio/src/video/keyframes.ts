/* Keyframes: a property's value over the time of a clip or graphic. Times are seconds from the item's start. */
export type Ease = "linear" | "ease" | "hold";
export type KF = { t: number; v: number; e?: Ease };
export type Keyframes = Partial<Record<"x" | "y" | "scale" | "rotate" | "opacity", KF[]>>;
export const KF_PROPS: [keyof Keyframes, string, number, number, number, number][] = [
  // key, label, min, max, step, default
  ["scale", "Zoom", 0.2, 4, 0.02, 1], ["x", "Left / right", -1080, 1080, 5, 0], ["y", "Up / down", -1920, 1920, 5, 0],
  ["rotate", "Rotation", -180, 180, 1, 0], ["opacity", "Opacity", 0, 1, 0.05, 1],
];
const smooth = (p: number) => p * p * (3 - 2 * p);

/* the value at time t; with no keyframes it is the plain value */
export const valueAt = (list: KF[] | undefined, t: number, base: number): number => {
  if (!list || !list.length) return base;
  const k = [...list].sort((a, b) => a.t - b.t);
  if (t <= k[0].t) return k[0].v;
  const last = k[k.length - 1];
  if (t >= last.t) return last.v;
  for (let i = 0; i < k.length - 1; i++) {
    const a = k[i], b = k[i + 1];
    if (t >= a.t && t <= b.t) {
      if (a.e === "hold") return a.v;
      const p = (t - a.t) / Math.max(1e-6, b.t - a.t);
      return a.v + (b.v - a.v) * (a.e === "linear" ? p : smooth(p));
    }
  }
  return base;
};

/* add or replace the keyframe at (almost) the same time */
export const setKey = (kf: Keyframes | undefined, prop: keyof Keyframes, t: number, v: number, e: Ease = "ease"): Keyframes => {
  const list = (kf?.[prop] ?? []).filter((x) => Math.abs(x.t - t) > 0.04);
  list.push({ t: Math.round(t * 100) / 100, v, e });
  list.sort((a, b) => a.t - b.t);
  return { ...(kf ?? {}), [prop]: list };
};
export const dropKey = (kf: Keyframes | undefined, prop: keyof Keyframes, index: number): Keyframes | undefined => {
  const list = (kf?.[prop] ?? []).filter((_, i) => i !== index);
  const out = { ...(kf ?? {}) };
  if (list.length) out[prop] = list; else delete out[prop];
  return Object.keys(out).length ? out : undefined;
};
