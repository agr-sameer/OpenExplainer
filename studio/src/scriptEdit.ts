/* Pure helpers for moving, inserting and splitting script beats. */
export type Beat = { id: string; role?: string; say: string; show: string; sources?: string[]; visual?: any; footage?: string; chip?: string; verified?: boolean; flags?: string[] };

export const newId = () => "b" + Math.random().toString(36).slice(2, 8);

export const blank = (): Beat => ({ id: newId(), role: "beat", say: "", show: "", sources: [], visual: { type: "none" }, footage: "", verified: false });

export const move = <T,>(list: T[], from: number, to: number): T[] => {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const out = list.slice();
  out.splice(to, 0, out.splice(from, 1)[0]);
  return out;
};

const sentenceEnds = (t: string) => {
  const ends: number[] = [];
  const re = /[.?!।]+["”')\]]*\s+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) ends.push(m.index + m[0].length);
  return ends;
};

/* Where to cut `text` so it matches a cut made in `other` at `pos`: the same sentence number when both have the same
   number of sentences, otherwise the nearest sentence end (or space) to the same fraction of the text. */
export const matchCut = (text: string, other: string, pos: number): number => {
  const a = sentenceEnds(other), b = sentenceEnds(text);
  const n = a.filter((x) => x <= pos).length;
  if (a.length === b.length && n > 0 && a.some((x) => Math.abs(x - pos) <= 1)) return b[n - 1];
  const target = Math.round((text.length * pos) / Math.max(1, other.length));
  const ends = b.length ? b : [];
  const best = ends.length ? ends.reduce((p, c) => (Math.abs(c - target) < Math.abs(p - target) ? c : p)) : target;
  if (ends.length && Math.abs(best - target) <= text.length * 0.2) return best;
  const space = text.indexOf(" ", target);
  const back = text.lastIndexOf(" ", target);
  return space < 0 ? (back < 0 ? target : back) : back < 0 || space - target <= target - back ? space : back;
};

/* Split beat i in two. `at` holds the caret positions you set in the caption and the voice text, if any. */
export const split = (beats: Beat[], i: number, at: { show?: number; say?: number }): Beat[] => {
  const b = beats[i];
  let { show: ps, say: py } = at;
  if (ps == null && py == null) { py = matchCut(b.say, b.say + " ", Math.round(b.say.length / 2)); ps = matchCut(b.show, b.say, py); }
  else if (py == null) py = matchCut(b.say, b.show, ps as number);
  else if (ps == null) ps = matchCut(b.show, b.say, py);
  const cut = (t: string, p: number) => [t.slice(0, p).trim(), t.slice(p).trim()];
  const [s1, s2] = cut(b.show, ps as number);
  const [y1, y2] = cut(b.say, py as number);
  if (!(s1 || y1) || !(s2 || y2)) return beats;
  const second: Beat = { ...blank(), role: b.role, footage: b.footage, sources: [...(b.sources ?? [])], chip: b.chip, say: y2, show: s2 };
  const first: Beat = { ...b, say: y1, show: s1, verified: false };
  const out = beats.slice();
  out.splice(i, 1, first, second);
  return out;
};
