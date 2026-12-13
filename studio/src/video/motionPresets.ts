/* Ready-made motion scenes. A preset is only data: a list of layers for the engine in motion.tsx, the same
   format the AI writes when it designs a scene of its own. Sizes are in stage pixels (1080 x 1920). */
export type Spec = { preset?: string; params?: Record<string, any>; bg?: any; layers?: any[]; fx?: Record<string, number>; title?: string; caption?: string };
type Gen = (p: { color: string; color2: string; speed: number; density: number; intensity: number }) => { bg?: any; layers: any[]; fx?: Record<string, number> };

const D = (n: number, k: number) => Math.max(4, Math.round(n * k));
const star = (k: number) => ({ kind: "particles", mode: "stars", count: D(220, k), twinkle: 1 });

export const PRESETS: Record<string, Gen> = {
  snow: ({ color, speed, density, intensity }) => ({
    layers: [
      { kind: "particles", mode: "snow", count: D(150, density), size: [1.5, 4], speed: 45 * speed, opacity: 0.7, color, blur: 1.5 },
      { kind: "particles", mode: "snow", count: D(90, density), size: [4, 11], speed: 95 * speed, wind: 30, color, glow: 4 * intensity },
      { kind: "particles", mode: "snow", count: D(16, density), size: [16, 30], speed: 140 * speed, color, blur: 6, opacity: 0.45 },
    ],
  }),
  rain: ({ color, speed, density }) => ({
    bg: { dim: 0.3 },
    layers: [
      { kind: "particles", mode: "rain", count: D(150, density), speed: 1150 * speed, size: [1, 2], len: 56, color, opacity: 0.55 },
      { kind: "particles", mode: "rain", count: D(60, density), speed: 700 * speed, size: [1, 2], len: 36, color, opacity: 0.3, blur: 1 },
      { kind: "wave", y: 1500, amp: 6, freq: 8, speed: 3 * speed, layers: 3, gap: 14, stroke: color, strokeW: 2, opacity: 0.35 },
    ],
  }),
  stars: ({ color, density }) => ({
    bg: { type: "space" },
    layers: [star(density), { kind: "particles", mode: "sparkle", count: D(20, density), color, size: [6, 14] },
      { kind: "shape", shape: "line", x: 160, y: 380, w: 130, stroke: "#FFFFFF", strokeW: 4, rotate: 28, glow: 10, anim: { x: { from: 160, to: 980, start: 0.6, dur: 1, repeat: "loop", pause: 3 }, y: { from: 380, to: 760, start: 0.6, dur: 1, repeat: "loop", pause: 3 }, opacity: { from: 1, to: 0, start: 1.3, dur: 0.3, repeat: "loop", pause: 3.7 } } }],
  }),
  embers: ({ color, speed, density, intensity }) => ({
    bg: { dim: 0.25 },
    layers: [
      { kind: "particles", mode: "embers", count: D(90, density), color, speed: 120 * speed, glow: 10 * intensity },
      { kind: "particles", mode: "embers", count: D(30, density), color: "#FFD27A", size: [1, 3], speed: 200 * speed, twinkle: 1 },
      { kind: "particles", mode: "dust", count: D(40, density), color: "#3a2a22", size: [8, 30], blur: 12, opacity: 0.25, dir: -90 },
    ],
    fx: { glow: 6 * intensity },
  }),
  bubbles: ({ color, speed, density }) => ({
    layers: [
      { kind: "particles", mode: "bubbles", count: D(40, density), color, speed: 80 * speed },
      { kind: "particles", mode: "bubbles", count: D(12, density), color, size: [40, 90], speed: 45 * speed, blur: 3, opacity: 0.35 },
    ],
  }),
  confetti: ({ speed, density }) => ({ layers: [{ kind: "particles", mode: "confetti", count: D(120, density), speed: 280 * speed }] }),
  fireflies: ({ color, density, intensity }) => ({
    bg: { dim: 0.35 },
    layers: [{ kind: "particles", mode: "fireflies", count: D(46, density), color, glow: 12 * intensity, twinkle: 1 }, { kind: "particles", mode: "dust", count: D(30, density), color, opacity: 0.2 }],
  }),
  dust: ({ color, speed, density }) => ({ layers: [{ kind: "particles", mode: "dust", count: D(110, density), color, speed: 18 * speed }, { kind: "particles", mode: "dust", count: D(20, density), size: [6, 16], blur: 8, opacity: 0.2, color, speed: 12 * speed }] }),
  leaves: ({ speed, density }) => ({ layers: [{ kind: "particles", mode: "leaves", count: D(34, density), speed: 130 * speed }] }),
  sparkle: ({ color, density, intensity }) => ({ layers: [{ kind: "particles", mode: "sparkle", count: D(46, density), color, glow: 8 * intensity, size: [8, 26] }] }),

  blackhole: ({ color, color2, speed, density, intensity }) => ({
    bg: { type: "space" },
    layers: [star(density * 0.8), { kind: "blackhole", x: 540, y: 880, r: 150, tilt: 0.28, spin: 0.22 * speed, colors: [color, color2], rays: Math.round(360 * density), glow: 14 * intensity }],
    fx: { vignette: 0.55 },
  }),
  solar: ({ color, color2, speed, density }) => ({
    bg: { type: "space" },
    layers: [star(density * 0.7),
      { kind: "orbit", x: 540, y: 880, tilt: 0.42, rot: -18, rings: true, bodies: [
        { r: 170, size: 9, speed: 0.34 * speed, color: "#B9B2A8" }, { r: 250, size: 15, speed: 0.22 * speed, color: "#F0C27B", phase: 0.2 },
        { r: 340, size: 17, speed: 0.15 * speed, color: "#4FA3FF", phase: 0.6, moon: true }, { r: 440, size: 13, speed: 0.1 * speed, color: "#E5684B", phase: 0.35 },
        { r: 520, size: 30, speed: 0.06 * speed, color: color2, phase: 0.8 }] },
      { kind: "shape", shape: "circle", x: 540, y: 880, r: 78, fill: color, glow: 40 }],
    fx: { vignette: 0.4 },
  }),
  atom: ({ color, color2, speed, intensity }) => ({
    bg: { dim: 0.35 },
    layers: [
      { kind: "orbit", x: 540, y: 880, tilt: 0.36, rot: 0, rings: true, ringColor: color2, bodies: [{ r: 290, size: 17, speed: 0.55 * speed, color: color2, trail: true }] },
      { kind: "orbit", x: 540, y: 880, tilt: 0.36, rot: 60, rings: true, ringColor: color2, bodies: [{ r: 290, size: 17, speed: 0.55 * speed, color: color2, phase: 0.33, trail: true }] },
      { kind: "orbit", x: 540, y: 880, tilt: 0.36, rot: 120, rings: true, ringColor: color2, bodies: [{ r: 290, size: 17, speed: 0.55 * speed, color: color2, phase: 0.66, trail: true }] },
      { kind: "shape", shape: "circle", x: 520, y: 868, r: 34, fill: color, glow: 20 * intensity },
      { kind: "shape", shape: "circle", x: 560, y: 892, r: 34, fill: color2, glow: 20 * intensity },
      { kind: "shape", shape: "circle", x: 540, y: 850, r: 30, fill: "#FFFFFF", opacity: 0.9, glow: 20 * intensity },
    ],
  }),
  galaxy: ({ color, color2, speed, density, intensity }) => ({
    bg: { type: "space" },
    layers: [star(density * 0.6), { kind: "galaxy", x: 540, y: 880, r: 470, arms: 3, stars: Math.round(900 * density), spin: 0.03 * speed, colors: [color, color2], tilt: 0.6, glow: 6 * intensity }],
    fx: { vignette: 0.45 },
  }),
  waves: ({ color, color2, speed }) => ({
    layers: [
      { kind: "wave", y: 860, amp: 90, freq: 1.4, speed: 1.4 * speed, layers: 5, gap: 34, stroke: color, strokeW: 5, opacity: 0.9, glow: 8 },
      { kind: "wave", y: 1180, amp: 50, freq: 2.2, speed: -1.1 * speed, layers: 3, gap: 30, stroke: color2, strokeW: 3, opacity: 0.6 },
    ],
  }),
  neural: ({ color, color2, speed, intensity }) => ({
    bg: { dim: 0.45 },
    layers: [{ kind: "network", x: 540, y: 880, w: 880, h: 760, shape: [4, 6, 7, 5, 3], color, color2, speed, glow: 8 * intensity }],
  }),
  matrix: ({ color, speed, density }) => ({ bg: { dim: 0.7 }, layers: [{ kind: "particles", mode: "matrix", count: D(34, density), color, speed: 420 * speed, size: [26, 30], glow: 8 }] }),
  radar: ({ color, speed, intensity }) => ({ bg: { dim: 0.5 }, layers: [{ kind: "radar", x: 540, y: 880, r: 430, color, speed: 0.4 * speed, glow: 10 * intensity }] }),
  pulse: ({ color, color2, speed }) => ({
    layers: [0, 0.5, 1, 1.5, 2].map((d) => ({ kind: "shape", shape: "ring", x: 540, y: 880, strokeW: 5, stroke: d % 1 ? color2 : color, glow: 12,
      anim: { r: { from: 20, to: 520, start: d * 0.6 / speed, dur: 2.4 / speed, repeat: "loop", ease: "out" }, opacity: { from: 1, to: 0, start: d * 0.6 / speed, dur: 2.4 / speed, repeat: "loop", ease: "linear" } } }))
      .concat([{ kind: "shape", shape: "circle", x: 540, y: 880, r: 34, fill: color, glow: 30 } as any]),
  }),
  lightning: ({ color, speed }) => ({ bg: { dim: 0.5 }, layers: [{ kind: "bolt", x: 540, y: 80, h: 1500, color, rate: 0.9 * speed, glow: 16 }], fx: { vignette: 0.5 } }),
  dna: ({ color, color2, speed, intensity }) => ({ bg: { dim: 0.4 }, layers: [{ kind: "helix", x: 540, y: 880, h: 1150, w: 300, turns: 3.2, speed: 0.35 * speed, color, color2, glow: 8 * intensity, rot: 14 }] }),
  fireworks: ({ speed, density }) => ({ bg: { dim: 0.55 }, layers: [{ kind: "fireworks", count: Math.round(5 * density) || 4, speed, glow: 10 }] }),
  aurora: ({ color, color2, speed, intensity }) => ({
    bg: { type: "space" },
    layers: [star(0.7),
      { kind: "wave", y: 560, amp: 120, freq: 1.1, speed: 0.5 * speed, layers: 1, stroke: color, strokeW: 150, blur: 40, opacity: 0.6 * intensity },
      { kind: "wave", y: 700, amp: 150, freq: 0.9, speed: -0.4 * speed, layers: 1, stroke: color2, strokeW: 120, blur: 36, opacity: 0.5 * intensity },
      { kind: "wave", y: 820, amp: 90, freq: 1.6, speed: 0.7 * speed, layers: 1, stroke: color, strokeW: 70, blur: 24, opacity: 0.35 * intensity }],
  }),
  retrogrid: ({ color, color2, speed }) => ({
    bg: { type: "gradient", colors: ["#12002b", "#3a0c5b"] },
    layers: [{ kind: "shape", shape: "circle", x: 540, y: 900, r: 230, fill: color2, glow: 60, opacity: 0.9 },
      { kind: "grid", mode: "plane", y: 1000, color, speed: 0.6 * speed, glow: 10 }],
  }),
  heartbeat: ({ color, speed, intensity }) => ({
    bg: { dim: 0.45 },
    layers: [{ kind: "path", d: "M 60 880 L 300 880 L 350 880 L 400 780 L 450 1010 L 505 700 L 560 960 L 610 880 L 700 880 L 760 830 L 830 930 L 880 880 L 1020 880", stroke: color, strokeW: 9, fill: "none", dash: 0.22, glow: 14 * intensity,
      anim: { dashOffset: { from: 0, to: 1.22, dur: 2.2 / speed, repeat: "loop", ease: "linear" } } },
      { kind: "path", d: "M 60 880 L 300 880 L 350 880 L 400 780 L 450 1010 L 505 700 L 560 960 L 610 880 L 700 880 L 760 830 L 830 930 L 880 880 L 1020 880", stroke: color, strokeW: 3, fill: "none", opacity: 0.2 }],
  }),
  rays: ({ color, speed, intensity }) => ({ layers: [{ kind: "rays", x: 540, y: 880, n: 18, r: 1300, color, speed: 0.05 * speed, opacity: 0.22 * intensity, glow: 4 }, { kind: "shape", shape: "circle", x: 540, y: 880, r: 90, fill: color, glow: 50 }] }),
  spectrum: ({ color, color2, speed }) => {
    const bands = ["#8B5CF6", "#4F7CFF", "#2EC4B6", "#7ED957", "#FFE14D", "#FF9F43", "#FF4B4B"];
    return {
      bg: { dim: 0.4 },
      layers: [
        { kind: "text", text: "ULTRAVIOLET", x: 540, y: 520, size: 44, weight: 700, color: color2, opacity: 0.8 },
        { kind: "wave", y: 610, amp: 30, freq: 9, speed: 2.4 * speed, layers: 2, gap: 20, stroke: color2, strokeW: 4, opacity: 0.55 },
        { kind: "text", text: "VISIBLE", x: 540, y: 700, size: 44, weight: 700, color: "#FFFFFF", opacity: 0.9 },
        { kind: "wave", y: 785, amp: 30, freq: 4.2, speed: 1.6 * speed, layers: 1, stroke: "#FFFFFF", strokeW: 5, opacity: 0.9 },
        ...bands.map((c, i) => ({ kind: "shape", shape: "rect", x: 540 + (i - 3) * 112, y: 890, w: 108, h: 80, fill: c, glow: 10, anim: { opacity: { from: 0.2, to: 1, start: 0.15 * i, dur: 0.6 } } })),
        { kind: "text", text: "INFRARED", x: 540, y: 1000, size: 44, weight: 700, color: color, opacity: 0.8 },
        { kind: "wave", y: 1100, amp: 30, freq: 1.6, speed: 0.9 * speed, layers: 2, gap: 26, stroke: color, strokeW: 4, opacity: 0.55 },
      ],
    };
  },
  rainbow: ({ speed, density }) => ({
    bg: { dim: 0.25 },
    layers: [
      { kind: "particles", mode: "rain", count: D(80, density), speed: 700 * speed, size: [1, 2], len: 30, color: "#BFE3FF", opacity: 0.35 },
      ...["#FF4B4B", "#FF9F43", "#FFE14D", "#7ED957", "#4F9DFF", "#6C63FF", "#A15CFF"].map((c, i) => ({ kind: "path", d: `M ${540 - (520 - i * 30)} 1420 A ${520 - i * 30} ${520 - i * 30} 0 0 1 ${540 + (520 - i * 30)} 1420`, stroke: c, strokeW: 26, fill: "none", opacity: 0.9, glow: 8, anim: { draw: { from: 0, to: 1, start: 0.12 * i, dur: 1.4, ease: "out" } } })),
    ],
  }),
  skyblue: ({ color, color2, speed, density }) => ({
    bg: { dim: 0.2 },
    layers: [
      { kind: "rays", x: 540, y: -60, n: 14, r: 2400, color, speed: 0.03 * speed, opacity: 0.18 },
      { kind: "shape", shape: "circle", x: 540, y: 140, r: 90, fill: color, glow: 60 },
      { kind: "particles", mode: "dust", count: D(180, density), size: [2, 6], color: color2, glow: 6, speed: 40 * speed, wander: 40, twinkle: 0.6, opacity: 0.8 },
    ],
  }),
  bloodstream: ({ color, color2, speed, density }) => ({
    bg: { dim: 0.3 },
    layers: [
      { kind: "particles", mode: "dust", shape: "circle", count: D(26, density), size: [26, 60], color, speed: 150 * speed, dir: 0, wander: 24, opacity: 0.85, glow: 8 },
      { kind: "particles", mode: "dust", shape: "circle", count: D(14, density), size: [60, 110], color, speed: 230 * speed, dir: 0, blur: 8, opacity: 0.35 },
      { kind: "particles", mode: "dust", shape: "star", count: D(16, density), size: [10, 20], color: color2, speed: 190 * speed, dir: 0, twinkle: 0.5, glow: 10 },
    ],
    fx: { vignette: 0.5 },
  }),
  molecule: ({ color, color2, speed, density }) => ({
    bg: { dim: 0.4 },
    layers: [
      { kind: "particles", mode: "bubbles", count: D(26, density), size: [6, 18], color: color2, opacity: 0.3, speed: 30 * speed },
      { kind: "shape", shape: "line", x: 615, y: 940, w: 192, strokeW: 14, stroke: "#FFFFFF", rotate: 38.7, opacity: 0.8 },
      { kind: "shape", shape: "line", x: 465, y: 940, w: 192, strokeW: 14, stroke: "#FFFFFF", rotate: 141.3, opacity: 0.8 },
      { kind: "shape", shape: "circle", x: 540, y: 880, r: 78, fill: color, glow: 24, anim: { scale: { from: 0.96, to: 1.06, dur: 1.6 / speed, repeat: "pingpong", ease: "inout" } } },
      { kind: "shape", shape: "circle", x: 690, y: 1000, r: 48, fill: color2, glow: 18, anim: { scale: { from: 1.05, to: 0.95, dur: 1.3 / speed, repeat: "pingpong", ease: "inout" } } },
      { kind: "shape", shape: "circle", x: 390, y: 1000, r: 48, fill: color2, glow: 18, anim: { scale: { from: 0.95, to: 1.05, dur: 1.3 / speed, repeat: "pingpong", ease: "inout" } } },
    ],
  }),
  storm: ({ color, speed, density }) => ({
    bg: { dim: 0.55 },
    layers: [
      { kind: "particles", mode: "rain", count: D(170, density), speed: 1300 * speed, size: [1, 2], len: 70, color: "#9CC8FF", opacity: 0.85, wind: 120 },
      { kind: "bolt", x: 600, y: 60, h: 1350, color, rate: 0.7 * speed, glow: 18 },
      { kind: "wave", y: 1560, amp: 10, freq: 6, speed: 4 * speed, layers: 3, gap: 16, stroke: "#9CC8FF", strokeW: 2, opacity: 0.35 },
    ],
    fx: { vignette: 0.6 },
  }),
  clock: ({ color, color2, speed }) => ({
    bg: { dim: 0.35 },
    layers: [
      { kind: "shape", shape: "ring", x: 540, y: 880, r: 380, stroke: color, strokeW: 8, glow: 12 },
      { kind: "shape", shape: "ring", x: 540, y: 880, r: 340, stroke: color2, strokeW: 2, opacity: 0.5 },
      { kind: "shape", shape: "line", x: 540, y: 880, w: 300, strokeW: 12, stroke: color, glow: 10, anim: { rotate: { from: -90, to: 270, dur: 24 / speed, repeat: "loop", ease: "linear" } } },
      { kind: "shape", shape: "line", x: 540, y: 880, w: 220, strokeW: 20, stroke: "#FFFFFF", anim: { rotate: { from: -90, to: 270, dur: 288 / speed, repeat: "loop", ease: "linear" } } },
      { kind: "shape", shape: "circle", x: 540, y: 880, r: 22, fill: color, glow: 20 },
    ],
  }),
  focus: ({ color, color2, speed }) => ({
    bg: { dim: 0.4 },
    layers: [
      ...[0, 1, 2, 3].map((i) => ({ kind: "shape", shape: "ring", x: 540, y: 880, strokeW: 5, stroke: i % 2 ? color2 : color, glow: 10,
        anim: { r: { from: 520, to: 40, start: i * 0.7 / speed, dur: 2.8 / speed, repeat: "loop", ease: "in" }, opacity: { from: 0.1, to: 1, start: i * 0.7 / speed, dur: 2.8 / speed, repeat: "loop", ease: "in" } } })),
      { kind: "shape", shape: "circle", x: 540, y: 880, r: 26, fill: color, glow: 40 },
    ],
  }),
  speed: ({ color, speed, density }) => ({
    bg: { dim: 0.3 },
    layers: [
      { kind: "particles", mode: "rain", dir: 0, count: D(70, density), speed: 2600 * speed, size: [3, 7], len: 300, color, opacity: 0.85 },
      { kind: "particles", mode: "rain", dir: 0, count: D(40, density), speed: 1600 * speed, size: [1, 3], len: 160, color: "#FFFFFF", opacity: 0.6, blur: 1 },
    ],
    fx: { vignette: 0.4 },
  }),
  steam: ({ color, speed, density }) => ({
    bg: { dim: 0.2 },
    layers: [
      { kind: "particles", mode: "dust", dir: -90, count: D(26, density), size: [90, 200], color, speed: 70 * speed, blur: 22, opacity: 0.4, wander: 60 },
      { kind: "particles", mode: "dust", dir: -90, count: D(24, density), size: [30, 80], color, speed: 110 * speed, blur: 10, opacity: 0.4, wander: 50 },
      { kind: "particles", mode: "embers", count: D(24, density), color: "#FFB45E", size: [1, 3], speed: 80 * speed, glow: 6 },
    ],
  }),
  hearts: ({ color, color2, speed, density, intensity }) => ({
    bg: { dim: 0.3 },
    layers: [
      { kind: "particles", mode: "bubbles", count: D(34, density), size: [8, 26], color: color2, opacity: 0.5, speed: 60 * speed, glow: 6 },
      { kind: "path", d: "M 540 1090 C 300 900 330 650 480 650 C 540 650 540 720 540 740 C 540 720 540 650 600 650 C 750 650 780 900 540 1090 Z", fill: color, stroke: "none", glow: 26 * intensity,
        anim: { scale: { from: 0.94, to: 1.07, dur: 0.7 / speed, repeat: "pingpong", ease: "inout" } } },
    ],
  }),
  breathe: ({ color, color2, speed, density }) => ({
    bg: { dim: 0.35 },
    layers: [
      { kind: "particles", mode: "fireflies", count: D(40, density), color: color2, size: [3, 8], speed: 18 * speed, glow: 10 },
      { kind: "shape", shape: "circle", x: 540, y: 880, r: 330, fill: color, opacity: 0.18, blur: 30, anim: { scale: { from: 0.55, to: 1.1, dur: 4 / speed, repeat: "pingpong", ease: "inout" } } },
      { kind: "shape", shape: "circle", x: 540, y: 880, r: 200, fill: color, opacity: 0.5, glow: 40, anim: { scale: { from: 0.6, to: 1.15, dur: 4 / speed, repeat: "pingpong", ease: "inout" } } },
    ],
  }),
  earth: ({ color, color2, speed, density }) => ({
    bg: { type: "space" },
    layers: [star(density * 0.6),
      { kind: "planet", x: 540, y: 880, r: 330, color, bands: 0, spin: 0.03 * speed, glow: 30 },
      { kind: "particles", mode: "sparkle", count: D(10, density), color: color2, size: [4, 9] }],
    fx: { vignette: 0.4 },
  }),
  ocean: ({ color, color2, speed, density }) => ({
    bg: { dim: 0.4 },
    layers: [
      { kind: "particles", mode: "bubbles", count: D(40, density), size: [6, 26], color: color2, opacity: 0.4, speed: 70 * speed },
      { kind: "wave", y: 300, amp: 40, freq: 1.5, speed: 1.2 * speed, layers: 4, gap: 26, stroke: color, strokeW: 4, opacity: 0.8, glow: 6 },
      { kind: "wave", y: 1500, amp: 26, freq: 2.6, speed: -0.8 * speed, layers: 3, gap: 30, stroke: color2, strokeW: 3, opacity: 0.4 },
    ],
  }),
  equalizer: ({ color, color2, speed }) => ({
    bg: { dim: 0.4 },
    layers: Array.from({ length: 15 }, (_, i) => ({ kind: "shape", shape: "rect", x: 100 + i * 63, y: 880, w: 38, h: 80, radius: 10, fill: i % 2 ? color2 : color, glow: 10,
      anim: { h: { from: 80, to: 300 + ((i * 7) % 5) * 110, dur: (0.5 + ((i * 3) % 4) * 0.18) / speed, repeat: "pingpong", ease: "inout", start: i * 0.07 } } })),
  }),
  wind: ({ color, speed, density }) => ({
    layers: [
      { kind: "particles", mode: "leaves", count: D(40, density), size: [10, 22], color, speed: 160 * speed, dir: 0, wind: 200 * speed, sway: 60 },
      { kind: "particles", mode: "rain", dir: 0, count: D(24, density), speed: 1100 * speed, size: [1, 2], len: 200, color: "#FFFFFF", opacity: 0.4 },
    ],
  }),
};

export const PRESET_COLORS: Record<string, [string, string]> = {
  snow: ["#FFFFFF", "#BFE3FF"], rain: ["#9CC8FF", "#5B8FD6"], stars: ["#FFFFFF", "#9DB8FF"], embers: ["#FF8A3D", "#FFD27A"], bubbles: ["#9FE8FF", "#5CC7F0"],
  confetti: ["#F4B63F", "#FF6B5E"], fireflies: ["#E8FF7A", "#B6F27A"], dust: ["#FFE9C2", "#FFE9C2"], leaves: ["#E0833B", "#C9562B"], sparkle: ["#FFE9A8", "#FFFFFF"],
  blackhole: ["#FFB347", "#FF5C2B"], solar: ["#FFC94A", "#E8B26A"], atom: ["#FF6B5E", "#6FD3FF"], galaxy: ["#FFD9A0", "#7DA7FF"], waves: ["#6FD3FF", "#8E9BFF"],
  neural: ["#3DDC97", "#6FD3FF"], matrix: ["#3DDC7A", "#B6F7C9"], radar: ["#3DDC97", "#3DDC97"], pulse: ["#F4B63F", "#6FD3FF"], lightning: ["#CFE6FF", "#8EB8FF"],
  dna: ["#6FD3FF", "#FF6B8E"], fireworks: ["#F4B63F", "#FF6B5E"], aurora: ["#3DFFB0", "#9B7BFF"], retrogrid: ["#FF4FD8", "#FFB347"], heartbeat: ["#FF4B5E", "#FF4B5E"], rays: ["#FFE08A", "#FFE08A"],
  spectrum: ["#FF6B5E", "#A98BFF"], rainbow: ["#FFFFFF", "#FFFFFF"], skyblue: ["#FFE08A", "#5CB6FF"], bloodstream: ["#E63B4F", "#FFB4BD"], molecule: ["#FF5C5C", "#E8EEF5"],
  storm: ["#E8F0FF", "#9CC8FF"], clock: ["#F4B63F", "#6FD3FF"], focus: ["#FFFFFF", "#6FD3FF"], speed: ["#6FD3FF", "#FFFFFF"], steam: ["#FFFFFF", "#FFE0B0"], hearts: ["#FF4B7A", "#FFB3C8"],
  breathe: ["#7ADFD0", "#C9F3EC"], earth: ["#2F7FD8", "#7CE0A8"], ocean: ["#4FC3F7", "#1E88C9"], equalizer: ["#3DDC97", "#6FD3FF"], wind: ["#C9A56B", "#FFFFFF"],
};
