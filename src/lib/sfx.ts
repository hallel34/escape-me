/** Tiny WebAudio synth for the whole game: no files, no network, best-effort, never throws. */
const KEY = 'escapeme.muted';
let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let muted = false;
try { muted = localStorage.getItem(KEY) === '1'; } catch { /* default: sound on */ }

function ready(): AudioContext | null {
  if (muted) return null;
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC(); out = ctx.createGain(); out.gain.value = 0.5; out.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch { return null; }
}
function tone(f: number, at: number, dur: number, vol = 0.2, type: OscillatorType = 'triangle', to?: number) {
  const c = ready(); if (!c || !out) return;
  try {
    const t = c.currentTime + at; const o = c.createOscillator(); const g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
  } catch { /* audio is best-effort */ }
}
function noise(at: number, dur: number, vol: number, freq: number) {
  const c = ready(); if (!c || !out) return;
  try {
    const n = Math.floor(c.sampleRate * dur); const b = c.createBuffer(1, n, c.sampleRate); const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = c.createBufferSource(); s.buffer = b; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
    const g = c.createGain(); g.gain.value = vol; s.connect(f); f.connect(g); g.connect(out); s.start(c.currentTime + at);
  } catch { /* audio is best-effort */ }
}

/** the 3D race has its own chime and crash; the shared good / bad notes stay out of its way */
let stageHasAudio = false;
export const setStageAudio = (on: boolean): void => { stageHasAudio = on; };

export const sfx = {
  /** each step of a streak climbs one note, so a good run sounds like one */
  good: (streak = 1) => { if (stageHasAudio) return; const f = 523 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16][Math.min(7, Math.max(0, streak - 1))] / 12); tone(f, 0, 0.22, 0.2); tone(f * 1.5, 0.06, 0.26, 0.13); },
  bad: () => { if (stageHasAudio) return; tone(196, 0, 0.26, 0.16, 'sawtooth', 110); },
  coin: () => { tone(988, 0, 0.08, 0.16, 'square'); tone(1319, 0.08, 0.32, 0.14, 'square'); },
  streak: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.06, 0.24, 0.17)); },
  star: (i: number) => { tone([659, 784, 1047][i] ?? 1047, 0, 0.5, 0.24); noise(0, 0.12, 0.2, 2600); },
  clap: () => { noise(0, 0.07, 0.6, 1500); tone(150, 0, 0.09, 0.2, 'square', 70); },
  box: () => { tone(330, 0, 0.18, 0.16, 'triangle', 660); [784, 988, 1175].forEach((f, i) => tone(f, 0.18 + i * 0.07, 0.3, 0.15)); },
  knock: (i: number) => { noise(0, 0.12, 0.5, 260 + i * 120); tone(110 + i * 30, 0, 0.16, 0.3, 'square', 60); },
  fanfare: () => { [[523, 0], [523, 0.14], [523, 0.28], [784, 0.42], [659, 0.7], [784, 0.86], [1047, 1.0]].forEach(([f, t]) => { tone(f, t, 0.42, 0.2, 'sawtooth'); tone(f / 2, t, 0.42, 0.14); }); noise(1.0, 0.9, 0.12, 5200); },
  /** soft interface tap, page turn, lock, and the notes of the melody box */
  tap: () => tone(740, 0, 0.05, 0.07, 'sine'),
  slide: () => noise(0, 0.14, 0.16, 900),
  turn: () => { noise(0, 0.05, 0.22, 2200); tone(420, 0, 0.05, 0.06, 'square', 300); },
  unlock: () => { noise(0, 0.08, 0.4, 900); tone(220, 0.05, 0.1, 0.2, 'square', 110); [523, 784, 1047, 1319].forEach((f, i) => tone(f, 0.22 + i * 0.09, 0.5, 0.15)); },
  bell: (i: number) => { const f = [392, 494, 587, 698, 784, 988][i] ?? 392; tone(f, 0, 0.7, 0.24, 'sine'); tone(f * 2.01, 0, 0.4, 0.08, 'sine'); },
  alarm: () => tone(880, 0, 0.12, 0.1, 'square', 830),
  level: () => { [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.08, 0.5, 0.17)); },
  tick: () => tone(1500, 0, 0.03, 0.05, 'square'),
};
export const isMuted = (): boolean => muted;
export function setMuted(m: boolean): void {
  muted = m;
  try { localStorage.setItem(KEY, m ? '1' : '0'); } catch { /* kept for this visit only */ }
  if (m) ambience(null); else sfx.coin();
}

/** Quiet background pad for the escape rooms: two detuned low voices behind a slowly moving filter, plus a rare distant bell. */
let pad: { stop: () => void } | null = null;
export function ambience(root: number | null): void {
  pad?.stop(); pad = null;
  if (root === null) return;
  const c = ready(); if (!c || !out) return;
  try {
    const g = c.createGain(); g.gain.setValueAtTime(0, c.currentTime); g.gain.linearRampToValueAtTime(0.055, c.currentTime + 4);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; f.Q.value = 2;
    const lfo = c.createOscillator(); const lg = c.createGain(); lfo.frequency.value = 0.05; lg.gain.value = 190; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
    const os = [root, root * 1.006, root * 1.5, root * 2.003].map((h) => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = h; o.connect(f); o.start(); return o; });
    f.connect(g); g.connect(out);
    const bell = window.setInterval(() => { if (document.visibilityState === 'visible') tone(root * [4, 4.5, 6, 8][Math.floor(Math.random() * 4)], 0, 2.6, 0.022, 'sine'); }, 7000);
    pad = { stop: () => { window.clearInterval(bell); try { g.gain.cancelScheduledValues(c.currentTime); g.gain.setTargetAtTime(0, c.currentTime, 0.3); [...os, lfo].forEach((o) => o.stop(c.currentTime + 1.5)); } catch { /* already stopped */ } } };
  } catch { /* audio is best-effort */ }
}
