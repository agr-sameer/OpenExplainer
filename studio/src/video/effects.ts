/* Names and lists for transitions, footage looks and graphic animations, shared by the editor and the renderer. */
export const TRANSITIONS: [string, string][] = [
  ["cut", "Hard cut"], ["fade", "Fade in"], ["zoom", "Zoom out into scene"], ["zoomIn", "Punch in"],
  ["slide", "Slide from right"], ["slideLeft", "Slide from left"], ["slideUp", "Slide up"], ["slideDown", "Slide down"],
  ["wipe", "Colour wipe"], ["flash", "Flash"], ["blur", "Blur in"], ["spin", "Spin in"], ["glitch", "Glitch"],
];
export const FILTERS: [string, string, string][] = [
  ["none", "Original", "none"], ["bw", "Black and white", "grayscale(1) contrast(1.1)"], ["warm", "Warm film", "sepia(0.35) saturate(1.2)"],
  ["cool", "Cool", "hue-rotate(12deg) saturate(0.85)"], ["blur", "Soft blur", "blur(8px)"],
  ["vivid", "Vivid", "saturate(1.6) contrast(1.08)"], ["noir", "Noir", "grayscale(1) contrast(1.4) brightness(0.85)"],
  ["fade", "Faded matte", "contrast(0.85) brightness(1.08) saturate(0.8)"], ["sepia", "Old photo", "sepia(0.9) contrast(1.05)"],
  ["dream", "Dreamy glow", "brightness(1.1) saturate(1.2) blur(1.5px)"], ["invert", "Negative", "invert(1) hue-rotate(180deg)"],
];
export const FILTER_CSS: Record<string, string> = Object.fromEntries(FILTERS.map(([k, , css]) => [k, css]));
export const ENTER_NAMES: [string, string][] = [
  ["own", "Its own animation"], ["fade", "Fade in"], ["rise", "Rise up"], ["drop", "Drop down"], ["slideLeft", "Slide in from right"],
  ["slideRight", "Slide in from left"], ["pop", "Pop"], ["wipe", "Reveal left to right"], ["blur", "Blur in"], ["spin", "Spin in"],
  ["zoomIn", "Zoom in"], ["bounce", "Bounce in"],
];
export const EXIT_NAMES: [string, string][] = [
  ["cut", "Cut"], ["fade", "Fade out"], ["sink", "Sink down"], ["slideLeft", "Slide out to right"], ["slideRight", "Slide out to left"],
  ["shrink", "Shrink"], ["blur", "Blur out"], ["spin", "Spin out"], ["zoomOut", "Zoom out"],
];
