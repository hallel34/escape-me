import type { Difficulty, RoomKey } from './rooms';

/** One run of a room (or of the daily challenge), stored after every action so nothing is lost on refresh. */
export interface PuzzleRun { stars: number; mistakes: number; hints: number; seconds: number; solved: boolean; board?: unknown }
export interface Run { v: 1; id: string; where: RoomKey | 'daily'; date?: string; diff: Difficulty; seed: number; elapsed: number; puzzles: PuzzleRun[]; digits: number[]; overtime: boolean; lockTries: number }
const KEY = 'escapeme.run.';
const memory = new Map<string, Run>();
const fresh = (): PuzzleRun => ({ stars: 0, mistakes: 0, hints: 0, seconds: 0, solved: false });

export function newRun(where: Run['where'], diff: Difficulty, count: number, seed = Math.floor(Math.random() * 0x7ffffff), date?: string): Run {
  // digits of the final code: different from each other, fixed by the seed
  const pool = [1, 2, 3, 4, 5, 6, 7, 8, 9]; const digits: number[] = []; let s = seed;
  for (let i = 0; i < count; i++) { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; digits.push(pool.splice((s >> 8) % pool.length, 1)[0]); }
  return { v: 1, id: date ? `daily-${date}` : `${where}-${seed.toString(36)}-${Date.now().toString(36)}`, where, ...(date ? { date } : {}), diff, seed, elapsed: 0, puzzles: Array.from({ length: count }, fresh), digits, overtime: false, lockTries: 0 };
}
export function loadRun(where: Run['where']): Run | null {
  if (memory.has(where)) return memory.get(where) ?? null;
  try {
    const r = JSON.parse(localStorage.getItem(KEY + where) || 'null') as Run | null;
    const ok = !!r && r.v === 1 && r.where === where && typeof r.id === 'string' && ['easy', 'normal', 'hard'].includes(r.diff) && Number.isFinite(r.seed) && Number.isFinite(r.elapsed)
      && Array.isArray(r.puzzles) && r.puzzles.length === (where === 'daily' ? 3 : 4) && r.puzzles.every((p) => p && typeof p.solved === 'boolean' && [0, 1, 2, 3].includes(p.stars) && Number.isFinite(p.mistakes) && Number.isFinite(p.hints) && Number.isFinite(p.seconds)) && Array.isArray(r.digits) && r.digits.length === r.puzzles.length;
    return ok ? r : null;
  } catch { return null; }
}
export function saveRun(r: Run): boolean { try { localStorage.setItem(KEY + r.where, JSON.stringify(r)); memory.delete(r.where); return true; } catch { memory.set(r.where, r); return false; } }
export function clearRun(where: Run['where']): void { memory.delete(where); try { localStorage.removeItem(KEY + where); } catch { /* nothing stored */ } }
export const runStars = (r: Run): number => r.puzzles.reduce((a, p) => a + p.stars, 0);
export const runStarted = (r: Run | null): r is Run => !!r && (r.elapsed > 0 || r.puzzles.some((p) => p.solved || p.mistakes || p.hints));

/** The same run open in another tab: take over what that tab saved, so an old copy never overwrites it. `null` = finished there. */
export function onRunElsewhere(where: Run['where'], cb: (r: Run | null) => void): () => void {
  const on = (e: StorageEvent) => { if (e.key === KEY + where) cb(e.newValue === null ? null : loadRun(where)); };
  window.addEventListener('storage', on); return () => window.removeEventListener('storage', on);
}
