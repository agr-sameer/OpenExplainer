/* Phrase pages of 3-5 words: all words visible, the spoken one highlighted, no orphans,
   never across a beat, and never for a line that is already on a card. */
import type { Overlay, Word } from "./types";

export type Page = { words: (Word & { i: number })[]; start: number; end: number };
const CARDS = new Set(["welcome", "lesson", "endCard"]);

const NUMBER = /^(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\w+teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|trillion|crore|lakh|point|percent|dollar)$/i;
/* "four point | four billion" reads badly: a break may not fall inside a spoken number */
const inNumber = (a: Word, b: Word) => NUMBER.test(a.text) && NUMBER.test(b.text.replace(/[.,?]+$/, ""));

const split = (n: number, max: number) => {
  if (n <= max) return [n];
  const k = Math.ceil(n / Math.max(3, max));
  const base = Math.floor(n / k), extra = n % k;
  return Array.from({ length: k }, (_, i) => base + (i < extra ? 1 : 0));
};

export function pages(words: Word[], overlays: Overlay[], perPage = 4): Page[] {
  const cards = overlays.filter((o) => CARDS.has(o.type));
  const max = Math.min(5, Math.max(1, perPage + 1));
  const runs: (Word & { i: number })[][] = [];
  let run: (Word & { i: number })[] = [];
  const flush = () => { if (run.length) runs.push(run); run = []; };
  words.forEach((w, i) => {
    const mid = (w.start + w.end) / 2;
    if (cards.some((c) => mid >= c.at && mid < c.at + c.dur)) return flush();
    run.push({ ...w, i });
    if (/[.?।]$/.test(w.text) || (/[,:;]$/.test(w.text) && run.length >= 3)) flush();
  });
  flush();
  // never a single word on its own: join it to the neighbouring phrase it continues
  for (let k = runs.length - 1; k >= 0; k--) {
    if (runs[k].length > 1) continue;
    const word = runs[k][0];
    if (k > 0 && runs[k - 1][runs[k - 1].length - 1].i === word.i - 1) { runs[k - 1].push(word); runs.splice(k, 1); }
    else if (k + 1 < runs.length && runs[k + 1][0].i === word.i + 1) { runs[k + 1].unshift(word); runs.splice(k, 1); }
  }
  const out: Page[] = [];
  for (const r of runs) {
    let at = 0;
    let planned = 0;
    for (const size of split(r.length, max)) {
      planned += size;
      let end = Math.max(at, Math.min(r.length, planned));
      while (end < r.length && end > at && inNumber(r[end - 1], r[end])) end--;
      if (end - at < 2) { end = Math.min(r.length, planned); while (end < r.length && inNumber(r[end - 1], r[end])) end++; }
      if (r.length - end === 1) end = r.length;
      if (end <= at) continue;
      const part = r.slice(at, end);
      at = end;
      out.push({ words: part, start: Math.max(0, part[0].start - 0.05), end: part[part.length - 1].end + 0.35 });
    }
  }
  out.forEach((p, k) => { if (k) out[k - 1].end = Math.min(out[k - 1].end, p.start); });
  return out;
}
