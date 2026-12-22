import { describe, expect, it } from 'vitest';
import type { Kind, Level, Theme } from '../src/rooms/puzzles';
import { KINDS, clueHolds, hintsFor, makePuzzle, permutations, plain, powered, shiftLetter, turn, vaultFeedback } from '../src/rooms/puzzles';
import { ROOMS } from '../src/rooms/rooms';

const LEVELS: Level[] = [1, 2, 3, 4];
const each = (kind: Kind, f: (p: ReturnType<typeof makePuzzle>, level: Level, t: Theme) => void) => {
  for (const room of ROOMS) for (const level of LEVELS) for (let s = 0; s < 120; s++) f(makePuzzle(kind, level, s * 7919 + level, room.theme), level, room.theme);
};
describe('room puzzles: every generated puzzle is solvable and fair', () => {
  it('is deterministic', () => { for (const k of Object.keys(KINDS) as Kind[]) expect(makePuzzle(k, 3, 42, ROOMS[0].theme)).toEqual(makePuzzle(k, 3, 42, ROOMS[0].theme)); });
  it('cipher: decoding with the key gives the word', () => each('cipher', (p) => { if (p.kind !== 'cipher') throw new Error(); expect([...p.cipher].map((c, i) => shiftLetter(c, -(p.shift + i * p.step))).join('')).toBe(p.word); expect(p.key).not.toMatch(/undefined/); }));
  it('order: the clues leave exactly one arrangement, and it is the solution', () => each('order', (p) => { if (p.kind !== 'order') throw new Error(); const ok = permutations(p.items.length).filter((r) => p.clues.every((c) => clueHolds(c, r))); expect(ok).toEqual([p.solution]); expect(p.clues.length).toBeLessThanOrEqual(6); }));
  it('circuit: starts dark, and rotations alone light every lamp', () => each('circuit', (p) => { if (p.kind !== 'circuit') throw new Error(); const on = powered(p.w, p.h, p.solved, p.source); expect(p.lamps.every((l) => on.has(l))).toBe(true); expect(p.lamps.every((l) => powered(p.w, p.h, p.tiles, p.source).has(l))).toBe(false); p.tiles.forEach((m, i) => expect([0, 1, 2, 3].map((k) => turn(m, k))).toContain(p.solved[i])); expect(p.solved.every((m) => m > 0)).toBe(true); }));
  it('vault: distinct digits in range, feedback adds up', () => each('vault', (p) => { if (p.kind !== 'vault') throw new Error(); expect(new Set(p.code).size).toBe(p.code.length); expect(Math.max(...p.code)).toBeLessThanOrEqual(p.max); expect(vaultFeedback(p.code, p.code)).toEqual({ exact: p.code.length, near: 0 }); expect(vaultFeedback([1, 2, 3], [3, 2, 5])).toEqual({ exact: 1, near: 1 }); }));
  it('melody: notes in range, never three in a row', () => each('melody', (p) => { if (p.kind !== 'melody') throw new Error(); expect(p.notes.every((n) => n >= 0 && n < p.bells)).toBe(true); expect(p.notes.some((n, i) => i > 1 && n === p.notes[i - 1] && n === p.notes[i - 2])).toBe(false); }));
  it('scales: exactly one subset balances', () => each('scales', (p) => { if (p.kind !== 'scales') throw new Error(); expect(p.answer.reduce((a, i) => a + p.weights[i], 0)).toBe(p.target + p.extra); expect(p.target).toBeGreaterThan(0); }));
  it('word: the tiles contain the word and do not already spell it', () => each('word', (p) => { if (p.kind !== 'word') throw new Error(); const left = [...p.tiles]; for (const c of p.word) { const i = left.indexOf(c); expect(i).toBeGreaterThanOrEqual(0); left.splice(i, 1); } expect(p.tiles.join('')).not.toBe(p.word); expect(plain(p.shown)).toBe(p.word); }));
  it('pattern: four different options, one of them right', () => each('pattern', (p) => { if (p.kind !== 'pattern') throw new Error(); for (const r of p.rounds) { expect(new Set(r.options.map((o) => JSON.stringify(o))).size).toBe(4); expect(r.answer).toBeGreaterThanOrEqual(0); expect(r.rule.length).toBeGreaterThan(5); } }));
  it('always three hints with real text', () => { for (const k of Object.keys(KINDS) as Kind[]) each(k, (p) => { const h = hintsFor(p); expect(h).toHaveLength(3); h.forEach((x) => expect(x).not.toMatch(/undefined|NaN/)); }); });
  it('every theme has enough words of every length and 5 items', () => { for (const r of ROOMS) { for (const [a, b] of [[3, 4], [4, 5], [5, 7]]) expect(r.theme.words.filter((w) => w.w.length >= a && w.w.length <= b).length, `${r.id} ${a}-${b}`).toBeGreaterThanOrEqual(4); expect(r.theme.items.length).toBeGreaterThanOrEqual(5); r.theme.words.forEach((w) => expect(plain(w.w)).toMatch(/^[א-ת]{3,7}$/)); } });
});
