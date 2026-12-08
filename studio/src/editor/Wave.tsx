/* Waveforms for the audio clips, decoded once per file in the browser. */
import React, { useEffect, useState } from "react";

export type WaveData = { peaks: number[]; seconds: number };
const cache = new Map<string, Promise<WaveData | null>>();
const PER_SECOND = 40;

async function load(url: string): Promise<WaveData | null> {
  try {
    const bytes = await (await fetch(url)).arrayBuffer();
    const ctx = new OfflineAudioContext(1, 1, 22050);
    const audio = await ctx.decodeAudioData(bytes);
    const data = audio.getChannelData(0);
    const size = Math.floor(audio.sampleRate / PER_SECOND);
    const peaks: number[] = [];
    for (let i = 0; i < data.length; i += size) {
      let top = 0;
      for (let k = i; k < Math.min(i + size, data.length); k += 4) top = Math.max(top, Math.abs(data[k]));
      peaks.push(top);
    }
    const max = Math.max(0.05, ...peaks);
    return { peaks: peaks.map((v) => v / max), seconds: audio.duration };
  } catch {
    return null;
  }
}

export const useWave = (url: string) => {
  const [wave, set] = useState<WaveData | null>(null);
  useEffect(() => {
    let live = true;
    if (!cache.has(url)) {
      if (cache.size > 60) cache.delete(cache.keys().next().value!);
      cache.set(url, load(url));
    }
    cache.get(url)!.then((w) => { if (live && w) set(w); });
    return () => { live = false; };
  }, [url]);
  return wave;
};

export const Wave: React.FC<{ wave: WaveData; from?: number; dur?: number }> = ({ wave, from = 0, dur }) => {
  const a = Math.floor(from * PER_SECOND);
  const part = wave.peaks.slice(a, dur ? a + Math.ceil(dur * PER_SECOND) : undefined);
  if (part.length < 2) return null;
  const step = Math.max(1, Math.floor(part.length / 900));
  const pts = part.filter((_, i) => i % step === 0);
  const d = pts.map((v, i) => `M${i} ${50 - v * 46}V${50 + v * 46}`).join("");
  return <svg className="wave" viewBox={`0 0 ${pts.length} 100`} preserveAspectRatio="none"><path d={d} vectorEffect="non-scaling-stroke" /></svg>;
};
