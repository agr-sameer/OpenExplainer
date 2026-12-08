/* App themes (the editor's look). The video's colours are separate: see Look → Video palette. */
export const THEMES: [string, string][] = [["midnight", "Midnight"], ["graphite", "Graphite"], ["daylight", "Daylight"], ["sand", "Warm sand"], ["aubergine", "Aubergine"], ["contrast", "High contrast"]];
export const getTheme = () => { try { return localStorage.getItem("oe-theme") || "graphite"; } catch { return "midnight"; } };
export const setTheme = (t: string) => {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem("oe-theme", t); } catch { /* private window */ }
};
