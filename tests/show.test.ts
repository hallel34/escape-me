import { describe, expect, it } from 'vitest';
import { DEMO_CONFIG } from '../src/demo';
import { COINS, applyPower, boxesFor, cleanName, decodeResult, encodeResult, makeEntry, newShow, purse, rank, readShow, sanitizeShow, splitHash, starsFor, tally, tierFor } from '../src/show/engine';
import { decodeConfig, encodeConfig, gameId, leagueId, normalizeConfig } from '../src/store';
import type { GameConfig, StageResult } from '../src/types';

const res = (scores: number[], seconds = 60): StageResult[] => scores.map((score, i) => ({ type: DEMO_CONFIG.stageOrder[i], score, seconds, hintsUsed: 0 }));
const entry = { name: 'רותם', avatar: 3, total: 1420, seconds: 312, stars: 13, coins: 7, medals: 3, scores: [250, 300, 210, 240, 180], at: 1_790_000_000_000 };

describe('stars, prizes, boxes', () => {
  it('stars fall with slips and tiers follow the stars', () => {
    expect([starsFor(0, 0), starsFor(1, 0), starsFor(1, 1), starsFor(3, 0)]).toEqual([3, 2, 2, 1]);
    expect([5, 8, 9, 12, 13, 15].map(tierFor)).toEqual(['bronze', 'bronze', 'silver', 'silver', 'gold', 'gold']);
  });
  it('boxes are three different powers and never re-roll for the same run', () => {
    for (let seed = 0; seed < 200; seed++) { const b = boxesFor(seed, seed % 5); expect(new Set(b).size).toBe(3); expect(boxesFor(seed, seed % 5)).toEqual(b); }
  });
  it('every power can appear in every position (no dead first box)', () => {
    for (const i of [0, 1, 2]) expect(new Set(Array.from({ length: 300 }, (_, s) => boxesFor(s, 1)[i])).size).toBe(4);
  });
});
describe('tally', () => {
  it('adds coins, streaks and medals once each', () => {
    const s = { ...newShow({ name: 'א', avatar: 0 }, 1), coins: ['c1', 'c2'], coinGift: 5, coinsSpent: 3, streakBonus: 50, boostBonus: 100, bestStreak: 10 };
    DEMO_CONFIG.stageOrder.forEach((t) => { s.stages[t] = { stars: 3, mistakes: 0, hints: 0 }; });
    const t = tally(res([200, 200, 200, 200, 200]), s, 100);
    expect(purse(s)).toBe(4);
    expect(t.medals).toEqual(['no-hints', 'no-mistakes', 'streak', 'stars', 'rival']);
    expect(t.total).toBe(1000 + 50 + 100 + 40 + 125);
    expect(t.stars).toBe(15);
  });
  it('an old session without show data gets stars from its known hints but no perfect medals', () => { const t = tally(res([200, 200]), readShow(undefined), null); expect(t.medals).toEqual(['no-hints']); expect(t.stars).toBe(6); });
  it('damaged show data is repaired', () => { const s = readShow({ coins: ['c1', 'c1', 'nope'], powers: { shield: -4 }, player: { name: 5, avatar: 99 } }); expect(s.coins).toEqual(['c1']); expect(s.powers.shield).toBe(0); expect(s.player).toEqual({ name: '', avatar: 0 }); expect(readShow({ stages: { 'life-order': { stars: -2 } } }).stages['life-order']?.stars).toBe(1); expect(readShow({ outcome: { entry: 5 } }).outcome).toBeUndefined(); });
  it('names are cut between whole characters', () => { const f = '👨‍👩‍👧'; expect(cleanName(f.repeat(3))).toBe(f); });
  it('coins are applied from a box', () => { expect(purse(applyPower(newShow({ name: '', avatar: 0 }), 'coins'))).toBe(5); expect(new Set(COINS.map((c) => c.id)).size).toBe(12); });
});
describe('league codes', () => {
  const gid = 'abcdef1234567890';
  it('round-trips and keeps the same id', () => {
    const r = decodeResult(gid, `היי!\n${encodeResult(gid, entry)} בהצלחה`);
    expect(r.ok && r.entry).toEqual(makeEntry(gid, entry));
  });
  it('refuses typos, other games and junk', () => {
    const c = encodeResult(gid, entry);
    expect(decodeResult(gid, c.replace(/^(EM1\..{10})./, '$1A'))).toEqual({ ok: false, reason: 'bad' });
    expect(decodeResult('ffffffffffffffff', c)).toEqual({ ok: false, reason: 'other-game' });
    expect(decodeResult(gid, 'שלום')).toEqual({ ok: false, reason: 'bad' });
  });
  it('ties go to the faster run', () => { expect(rank([{ ...entry, id: 'slow', seconds: 400 }, { ...entry, id: 'fast', seconds: 100 }])[0].id).toBe('fast'); });
  it('splits a challenge link', () => { expect(splitHash('#g=z.abc&r=x~y')).toEqual({ game: 'z.abc', codes: ['x', 'y'] }); expect(splitHash('#g=z.abc')).toEqual({ game: 'z.abc', codes: [] }); });
});
describe('prizes in the game file', () => {
  it('a game without prizes keeps its id; prizes survive the link; both sides agree on the id', () => {
    const plain = normalizeConfig(DEMO_CONFIG) as GameConfig;
    expect('show' in plain).toBe(false);
    expect(sanitizeShow({ gold: '  ', x: 1 })).toBeUndefined();
    const c = normalizeConfig({ ...DEMO_CONFIG, show: { gold: 'ריקוד עם {שם}' } }) as GameConfig;
    expect(gameId(c)).not.toBe(gameId(plain));
    const back = decodeConfig(encodeConfig(c)) as GameConfig;
    expect(back.show).toEqual({ gold: 'ריקוד עם {שם}' });
    expect(gameId(back)).toBe(gameId(c));
    expect(leagueId(DEMO_CONFIG)).toBe(leagueId(decodeConfig(encodeConfig(DEMO_CONFIG)) as GameConfig));
    expect(gameId(decodeConfig(encodeConfig(plain)) as GameConfig)).toBe(gameId(plain));
  });
});
