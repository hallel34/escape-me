/** Player preferences: one small object, read once, applied to <html> so CSS can react. Sound on/off stays in lib/sfx (older key). */
export interface Settings { music: boolean; haptics: boolean; calm: boolean; bigText: boolean }
const KEY = 'escapeme.settings';
const DEFAULTS: Settings = { music: true, haptics: true, calm: false, bigText: false };
function read(): Settings {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<Settings>;
    const b = (k: keyof Settings) => (typeof r?.[k] === 'boolean' ? (r[k] as boolean) : DEFAULTS[k]);
    return { music: b('music'), haptics: b('haptics'), calm: b('calm'), bigText: b('bigText') };
  } catch { return { ...DEFAULTS }; }
}
let current = read();
const subs = new Set<(s: Settings) => void>();
function apply() {
  try { const d = document.documentElement; d.toggleAttribute('data-calm', current.calm); d.toggleAttribute('data-big-text', current.bigText); } catch { /* no DOM (unit tests) */ }
}
apply();
export const settings = (): Settings => current;
export function setSetting<K extends keyof Settings>(k: K, v: Settings[K]): void {
  current = { ...current, [k]: v }; apply();
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* kept for this visit only */ }
  subs.forEach((f) => f(current));
}
export function onSettings(f: (s: Settings) => void): () => void { subs.add(f); return () => { subs.delete(f); }; }
/** true when animation should be reduced: the system preference or the player's own switch */
export const calmMotion = (): boolean => { if (current.calm) return true; try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
