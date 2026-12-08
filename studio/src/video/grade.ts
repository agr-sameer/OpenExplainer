/* Lumetri-style colour: a handful of sliders turned into CSS filters and blend layers. All values are -1..1 unless noted. */
export type Grade = {
  exposure?: number; contrast?: number; saturation?: number; temperature?: number; tint?: number; hue?: number; // hue in degrees
  fade?: number; vignette?: number; grain?: number; blur?: number; // fade, vignette, grain 0..1; blur in pixels
};
export const GRADE_FIELDS: [keyof Grade, string, number, number, number][] = [
  ["exposure", "Exposure", -1, 1, 0.02], ["contrast", "Contrast", -1, 1, 0.02], ["saturation", "Saturation", -1, 1, 0.02],
  ["temperature", "Temperature (cool to warm)", -1, 1, 0.02], ["tint", "Tint (green to magenta)", -1, 1, 0.02], ["hue", "Hue shift", -180, 180, 1],
  ["fade", "Faded blacks", 0, 1, 0.02], ["vignette", "Vignette", 0, 1, 0.02], ["grain", "Film grain", 0, 1, 0.02], ["blur", "Blur", 0, 24, 0.5],
];
export const GRADE_PRESETS: [string, string, Grade][] = [
  ["none", "No grade", {}],
  ["cinema", "Cinematic teal and orange", { contrast: 0.2, saturation: 0.1, temperature: 0.18, tint: -0.1, vignette: 0.35, grain: 0.15 }],
  ["punchy", "Punchy social", { exposure: 0.05, contrast: 0.3, saturation: 0.35, vignette: 0.15 }],
  ["moody", "Moody dark", { exposure: -0.2, contrast: 0.25, saturation: -0.15, temperature: -0.15, vignette: 0.5, grain: 0.2 }],
  ["clean", "Clean and bright", { exposure: 0.12, contrast: 0.08, saturation: 0.08, temperature: 0.04 }],
  ["bleach", "Bleach bypass", { contrast: 0.35, saturation: -0.45, fade: 0.1, grain: 0.25, vignette: 0.2 }],
  ["golden", "Golden hour", { exposure: 0.06, contrast: 0.1, saturation: 0.2, temperature: 0.4, tint: 0.05, vignette: 0.2 }],
  ["matte", "Matte film", { contrast: -0.1, saturation: -0.1, fade: 0.35, grain: 0.3 }],
];
const n = (v: number | undefined) => (typeof v === "number" && isFinite(v) ? v : 0);
export const hasGrade = (g?: Grade | null): boolean => !!g && Object.values(g).some((v) => n(v as number) !== 0);

/* the filter part: exposure, contrast, saturation, hue, blur */
export const gradeFilter = (g?: Grade | null): string => {
  if (!g) return "none";
  const parts: string[] = [];
  if (n(g.exposure)) parts.push(`brightness(${(1 + n(g.exposure) * 0.7).toFixed(3)})`);
  if (n(g.contrast)) parts.push(`contrast(${(1 + n(g.contrast) * 0.8).toFixed(3)})`);
  if (n(g.saturation)) parts.push(`saturate(${Math.max(0, 1 + n(g.saturation)).toFixed(3)})`);
  if (n(g.hue)) parts.push(`hue-rotate(${n(g.hue)}deg)`);
  if (n(g.blur) > 0) parts.push(`blur(${n(g.blur)}px)`);
  return parts.length ? parts.join(" ") : "none";
};

/* colour casts and the rest are layers drawn over the picture */
export type GradeLayer = { background: string; opacity: number; blend?: string };
export const gradeLayers = (g?: Grade | null): GradeLayer[] => {
  if (!g) return [];
  const out: GradeLayer[] = [];
  const t = n(g.temperature), tint = n(g.tint);
  if (t) out.push({ background: t > 0 ? "#ff9a1f" : "#2f7bff", opacity: Math.min(1, Math.abs(t)) * 0.38, blend: "soft-light" });
  if (tint) out.push({ background: tint > 0 ? "#ff2fb8" : "#27d36a", opacity: Math.min(1, Math.abs(tint)) * 0.3, blend: "soft-light" });
  if (n(g.fade) > 0) out.push({ background: "#8f96a3", opacity: Math.min(1, n(g.fade)) * 0.5, blend: "lighten" });
  if (n(g.vignette) > 0) out.push({ background: "radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,0.9) 100%)", opacity: Math.min(1, n(g.vignette)) });
  return out;
};

/* film grain: a small noise tile, drawn as a pattern */
export const grainUri = () => "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.5 0 0 0 0 0.5 0 0 0 0 0.5 0 0 0 1.1 -0.2'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";
