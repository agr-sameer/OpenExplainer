/* Keyframes for one clip or graphic: a stopwatch per property, as in Premiere's Effect Controls. */
import React from "react";
import { limit } from "./model";
import { Ease, KF, KF_PROPS, Keyframes, dropKey, setKey, valueAt } from "../video/keyframes";

type Props = {
  kf?: Keyframes; at: number; length: number; // seconds from the start of the item to the playhead, and the item's length
  base: (k: keyof Keyframes) => number; setBase: (k: keyof Keyframes, v: number) => void; setKf: (kf?: Keyframes) => void;
  seek: (t: number) => void; // move the playhead to this many seconds into the item
};

export const Keys: React.FC<Props> = ({ kf, at, length, base, setBase, setKf, seek }) => {
  const t = limit(at, 0, length);
  return (
    <div className="keys">
      <p className="muted">Press the stopwatch to animate a value. Move the playhead, change the value, and a keyframe is added.</p>
      {KF_PROPS.map(([k, label, min, max, step]) => {
        const list: KF[] = kf?.[k] ?? [];
        const on = list.length > 0;
        const value = valueAt(list, t, base(k));
        const here = list.findIndex((x) => Math.abs(x.t - t) < 0.04);
        return (
          <div key={k} className="keyrow">
            <div className="row">
              <button className={"icononly" + (on ? " on" : "")} aria-pressed={on} aria-label={`Animate ${label}`} title={on ? "Stop animating (keeps the value at the playhead)" : "Start animating"}
                onClick={() => { if (on) { setBase(k, Math.round(value * 100) / 100); setKf(dropAll(kf, k)); } else setKf(setKey(kf, k, t, base(k))); }}>⏱</button>
              <span className="grow">{label}</span>
              <button className="icononly" aria-label={`Previous ${label} keyframe`} disabled={!on || !list.some((x) => x.t < t - 0.04)}
                onClick={() => seek([...list].reverse().find((x) => x.t < t - 0.04)!.t)}>◀</button>
              <button className={"icononly" + (here >= 0 ? " on" : "")} aria-label={here >= 0 ? `Remove ${label} keyframe here` : `Add ${label} keyframe here`} disabled={!on}
                onClick={() => setKf(here >= 0 ? dropKey(kf, k, here) : setKey(kf, k, t, value))}>◆</button>
              <button className="icononly" aria-label={`Next ${label} keyframe`} disabled={!on || !list.some((x) => x.t > t + 0.04)}
                onClick={() => seek(list.find((x) => x.t > t + 0.04)!.t)}>▶</button>
              <input type="number" aria-label={`${label} value`} min={min} max={max} step={step} value={Math.round(value * 100) / 100}
                onChange={(e) => { const v = limit(+e.target.value, min, max); on ? setKf(setKey(kf, k, t, v, list.find((x) => Math.abs(x.t - t) < 0.04)?.e ?? "ease")) : setBase(k, v); }} />
            </div>
            {on && (
              <div className="keylist">
                {list.map((x, n) => (
                  <span key={n} className="chip">{x.t.toFixed(2)}s = {Math.round(x.v * 100) / 100}
                    <select aria-label={`Easing of keyframe ${n + 1} of ${label}`} value={x.e ?? "ease"} onChange={(e) => setKf({ ...(kf ?? {}), [k]: list.map((y, m) => (m === n ? { ...y, e: e.target.value as Ease } : y)) })}>
                      <option value="ease">smooth</option><option value="linear">straight</option><option value="hold">hold</option>
                    </select>
                    <button className="icononly" aria-label={`Delete keyframe ${n + 1} of ${label}`} onClick={() => setKf(dropKey(kf, k, n))}>✕</button>
                  </span>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

const dropAll = (kf: Keyframes | undefined, k: keyof Keyframes): Keyframes | undefined => {
  const out = { ...(kf ?? {}) };
  delete out[k];
  return Object.keys(out).length ? out : undefined;
};
