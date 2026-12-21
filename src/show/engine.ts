import type { GameConfig, RoomId, ShowConfig, StageResult, StageType } from '../types';
import { PAR_SECONDS } from '../types';

/* ------------------------------------------------------------------ */
/* v12 "the show": everything around the puzzles that makes it a        */
/* competition — coins, streaks, stars, surprise boxes, medals, prizes  */
/* and the league. Pure logic only (no DOM, no React), unit-tested.     */
/* The score of a stage itself is unchanged and is computed in Player.  */
/* ------------------------------------------------------------------ */

export const COIN_POINTS = 10;
export const MEDAL_POINTS = 25;
export const STREAK_EVERY = 5;
export const STREAK_POINTS = 25;
export const BOOST_POINTS = 100;
export const BOX_COINS = 5;
/** coins that buy a hint instead of paying 50 points */
export const HINT_COINS = 3;

/** Coins on the floor of the house. Every point was checked against the walk map (tests/show.e2e.cjs re-checks it). */
export interface CoinSpot { id: string; room: RoomId; x: number; z: number }
export const COINS: CoinSpot[] = [
  { id: 'c1', room: 'living', x: -5.4, z: -3.5 },
  { id: 'c2', room: 'living', x: -3.0, z: -4.1 },
  { id: 'c3', room: 'living', x: -5.9, z: -0.6 },
  { id: 'c4', room: 'kitchen', x: 3.9, z: -4.2 },
  { id: 'c5', room: 'kitchen', x: 0.2, z: -3.2 },
  { id: 'c6', room: 'entrance', x: 5.2, z: 1.5 },
  { id: 'c7', room: 'hallway', x: -0.6, z: 0.1 },
  { id: 'c8', room: 'bedroom1', x: -5.8, z: 1.6 },
  { id: 'c9', room: 'bedroom1', x: -4.6, z: 4.1 },
  { id: 'c10', room: 'bedroom2', x: -0.2, z: 1.6 },
  { id: 'c11', room: 'bedroom2', x: 1.9, z: 3.5 },
  { id: 'c12', room: 'bathroom', x: 4.7, z: 3.7 },
];

export const AVATARS = ['🦊', '🦁', '🐼', '🦄', '🐯', '🐸', '🦉', '🐙'] as const;
export interface PlayerId { name: string; avatar: number }
export const NAME_MAX = 14;
export const cleanName = (s: unknown): string => {
  if (typeof s !== 'string') return '';
  let out = '';
  // cut between whole characters, never inside a family emoji
  for (const { segment } of new Intl.Segmenter('he').segment(s.replace(/\s+/g, ' ').trim())) { if (out.length + segment.length > NAME_MAX) break; out += segment; }
  return out.trim();
};
const cleanAvatar = (n: unknown): number => (Number.isInteger(n) && (n as number) >= 0 && (n as number) < AVATARS.length ? (n as number) : 0);

export type Power = 'hint' | 'shield' | 'boost' | 'coins';
export const POWER_META: Record<Power, { emoji: string; title: string; text: string }> = {
  hint: { emoji: '💡', title: 'רמז במתנה', text: 'הרמז הבא לא עולה כלום' },
  shield: { emoji: '🛡️', title: 'מגן', text: 'הטעות הבאה לא נספרת' },
  boost: { emoji: '🚀', title: 'טורבו', text: `השלב הבא שווה עוד ${BOOST_POINTS} נקודות` },
  coins: { emoji: '🪙', title: 'שק מטבעות', text: `${BOX_COINS} מטבעות לתיק` },
};

export interface StageShow { stars: 1 | 2 | 3; mistakes: number; hints: number }
export interface ShowState {
  seed: number;
  player: PlayerId;
  coins: string[];
  coinGift: number;
  coinsSpent: number;
  streak: number;
  bestStreak: number;
  streakBonus: number;
  boostBonus: number;
  powers: { hint: number; shield: number; boost: number };
  /** which of the three boxes was opened after each stage */
  boxes: Partial<Record<StageType, number>>;
  stages: Partial<Record<StageType, StageShow>>;
  /** frozen when the final target opens: visiting the league or refreshing never changes a finished run */
  outcome?: { entry: LeagueEntry; tally: Tally };
  chest?: boolean;
}

export const newShow = (player: PlayerId, seed = Math.floor(Math.random() * 0x7fffffff)): ShowState => ({
  seed, player, coins: [], coinGift: 0, coinsSpent: 0, streak: 0, bestStreak: 0, streakBonus: 0, boostBonus: 0,
  powers: { hint: 0, shield: 0, boost: 0 }, boxes: {}, stages: {},
});

const num = (v: unknown, max = 99999): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : 0);

/** Sessions saved before v12 (or damaged ones) get a clean show state instead of crashing the game. */
export function readShow(raw: unknown): ShowState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<ShowState>;
  const base = newShow({ name: cleanName(r.player?.name), avatar: cleanAvatar(r.player?.avatar) }, num(r.seed, 0x7fffffff) || undefined);
  const known = new Set(COINS.map((c) => c.id));
  return {
    ...base,
    coins: Array.isArray(r.coins) ? [...new Set(r.coins.filter((c) => known.has(c)))] : [],
    coinGift: num(r.coinGift), coinsSpent: num(r.coinsSpent), streak: num(r.streak), bestStreak: num(r.bestStreak),
    streakBonus: num(r.streakBonus), boostBonus: num(r.boostBonus),
    powers: { hint: num(r.powers?.hint, 9), shield: num(r.powers?.shield, 9), boost: num(r.powers?.boost, 9) },
    boxes: r.boxes && typeof r.boxes === 'object' ? r.boxes : {},
    stages: Object.fromEntries(Object.entries(r.stages && typeof r.stages === 'object' ? r.stages : {}).filter(([, v]) => !!v && typeof v === 'object')
      .map(([k, v]) => [k, { stars: Math.min(3, Math.max(1, num(v.stars))) as 1 | 2 | 3, mistakes: num(v.mistakes), hints: num(v.hints) }])),
    ...(r.outcome && typeof r.outcome.entry?.id === 'string' && Array.isArray(r.outcome.entry.scores) && Array.isArray(r.outcome.tally?.medals) && Number.isFinite(r.outcome.tally.stars) && num(r.outcome.tally.maxStars) <= 15 ? { outcome: r.outcome, chest: !!r.chest } : {}),
  };
}

export const purse = (s: ShowState): number => Math.max(0, s.coins.length + s.coinGift - s.coinsSpent);

/** Three stars = no paid hint and no mistake; two = up to two slips; one = finished. */
export function starsFor(mistakes: number, paidHints: number): 1 | 2 | 3 {
  const slips = mistakes + paidHints;
  return slips === 0 ? 3 : slips <= 2 ? 2 : 1;
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Contents of the three boxes after a stage. Fixed by the run's seed, so a refresh cannot re-roll them. */
export function boxesFor(seed: number, stageIndex: number): Power[] {
  const next = rng(seed + stageIndex * 7919 + 13);
  const pool: Power[] = ['hint', 'shield', 'boost', 'coins'];
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, 3);
}
export function applyPower(s: ShowState, p: Power): ShowState {
  if (p === 'coins') return { ...s, coinGift: s.coinGift + BOX_COINS };
  return { ...s, powers: { ...s.powers, [p]: s.powers[p] + 1 } };
}

/* ---- medals ---- */
export type MedalId = 'no-hints' | 'no-mistakes' | 'flash' | 'streak' | 'legend' | 'coins' | 'stars' | 'rival';
export const MEDALS: { id: MedalId; emoji: string; title: string; text: string }[] = [
  { id: 'no-hints', emoji: '🕵️', title: 'ראש של בלש', text: 'לא איבדתם נקודות על רמזים' },
  { id: 'no-mistakes', emoji: '💎', title: 'חלק כמו יהלום', text: 'אפס טעויות בכל המשחק' },
  { id: 'flash', emoji: '⚡', title: 'ברק', text: 'שלב אחד בפחות מ־20 שניות' },
  { id: 'streak', emoji: '🔥', title: 'על הגל', text: 'רצף של 5 תשובות נכונות' },
  { id: 'legend', emoji: '🌋', title: 'בלתי ניתנים לעצירה', text: 'רצף של 15 תשובות נכונות' },
  { id: 'coins', emoji: '🪙', title: 'ציידי מטבעות', text: `מצאתם את כל ${COINS.length} המטבעות בבית` },
  { id: 'stars', emoji: '🌟', title: 'שמיים מלאים', text: 'שלושה כוכבים בכל שלב' },
  { id: 'rival', emoji: '🥊', title: 'ניצחון בדו־קרב', text: 'עקפתם את היריבים' },
];

export interface Tally {
  stagePoints: number; streakBonus: number; boostBonus: number; coins: number; coinPoints: number;
  medals: MedalId[]; medalPoints: number; stars: number; maxStars: number; seconds: number; total: number;
}
export function tally(results: StageResult[], s: ShowState, rivalTotal: number | null): Tally {
  const stagePoints = results.reduce((a, r) => a + r.score, 0);
  const seconds = results.reduce((a, r) => a + r.seconds, 0);
  // stages finished before v12: hints are known, mistakes are not, so they earn stars but no 'perfect' medals
  const known = results.every((r) => s.stages[r.type]);
  const info = results.map((r) => s.stages[r.type] ?? { stars: starsFor(0, r.hintsUsed), mistakes: 0, hints: r.hintsUsed });
  const stars = info.reduce((a, i) => a + i.stars, 0);
  const coins = purse(s);
  const medals: MedalId[] = [];
  if (results.length > 0) {
    if (info.every((i) => i.hints === 0)) medals.push('no-hints');
    if (known && info.every((i) => i.mistakes === 0)) medals.push('no-mistakes');
    if (results.some((r) => r.seconds < Math.min(20, PAR_SECONDS[r.type] / 2))) medals.push('flash');
    if (s.bestStreak >= 5) medals.push('streak');
    if (s.bestStreak >= 15) medals.push('legend');
    if (s.coins.length === COINS.length) medals.push('coins');
    if (known && stars === results.length * 3) medals.push('stars');
  }
  const sum = () => stagePoints + s.streakBonus + s.boostBonus + coins * COIN_POINTS + medals.length * MEDAL_POINTS;
  if (results.length > 0 && rivalTotal !== null && sum() > rivalTotal) medals.push('rival');
  return {
    stagePoints, streakBonus: s.streakBonus, boostBonus: s.boostBonus, coins, coinPoints: coins * COIN_POINTS,
    medals, medalPoints: medals.length * MEDAL_POINTS, stars, maxStars: results.length * 3, seconds, total: sum(),
  };
}

/* ---- prizes (written by the director) ---- */
export type Tier = 'bronze' | 'silver' | 'gold';
export const TIER_META: Record<Tier, { title: string; from: number }> = {
  bronze: { title: 'תיבת הארד', from: 0 },
  silver: { title: 'תיבת הכסף', from: 9 },
  gold: { title: 'תיבת הזהב', from: 13 },
};
/** Stars are out of 15 (5 stages x 3). */
export const tierFor = (stars: number): Tier => (stars >= TIER_META.gold.from ? 'gold' : stars >= TIER_META.silver.from ? 'silver' : 'bronze');
/** Used when the director wrote nothing: titles only, never a real-world promise nobody approved. */
export const DEFAULT_PRIZES: Required<ShowConfig> = {
  bronze: 'תואר רשמי: חוקרים מוסמכים', silver: 'תואר רשמי: צוות עילית', gold: 'תואר רשמי: אגדת הבריחה', champion: 'גביע האלופים של {שם}',
};
export const PRIZE_MAX = 70;
/** Keeps only real text; `undefined` when nothing was written, so games without prizes keep their old id and link. */
export function sanitizeShow(raw: unknown): ShowConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: ShowConfig = {};
  for (const k of ['bronze', 'silver', 'gold', 'champion'] as const) {
    const v = (raw as Record<string, unknown>)[k];
    if (typeof v === 'string' && v.trim()) out[k] = v.slice(0, PRIZE_MAX);
  }
  return Object.keys(out).length ? out : undefined;
}
export function prizeText(c: GameConfig, k: keyof ShowConfig, name: string): string {
  return (c.show?.[k]?.trim() || DEFAULT_PRIZES[k]).split('{שם}').join(name);
}

/* ------------------------------------------------------------------ */
/* League: results of one game on this device, plus results that came   */
/* in from other phones as a short code or inside a challenge link.     */
/* No server: a code has a checksum against typos, not against cheating.*/
/* ------------------------------------------------------------------ */
export interface LeagueEntry {
  id: string; name: string; avatar: number; total: number; seconds: number; stars: number; coins: number; medals: number;
  /** stage scores in the game's own stage order (used for the live duel) */
  scores: number[];
  at: number;
}
const LEAGUE_PREFIX = 'escapeme.league.';
const LEAGUE_MAX = 60;

const hash = (s: string): string => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0; return h.toString(36).padStart(7, '0'); };
const toB64 = (s: string): string => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64 = (s: string): string => new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0)));

export type NewEntry = Omit<LeagueEntry, 'id'>;
const body = (gid: string, e: NewEntry): string => toB64(JSON.stringify([gid.slice(0, 8), e.name, e.avatar, e.total, e.seconds, e.stars, e.coins, e.medals, e.scores, Math.floor(e.at / 1000)]));
export const encodeResult = (gid: string, e: NewEntry): string => { const b = body(gid, e); return `EM1.${b}.${hash(b).slice(0, 4)}`; };
export function makeEntry(gid: string, e: NewEntry): LeagueEntry {
  const at = Math.floor(e.at / 1000) * 1000; // same precision as the code, so an entry that travels out and back stays one entry
  return { ...e, at, id: hash(body(gid, { ...e, at })) };
}
export type CodeError = 'bad' | 'other-game';
export function decodeResult(gid: string, text: string): { ok: true; entry: LeagueEntry } | { ok: false; reason: CodeError } {
  const m = /EM1\.([A-Za-z0-9\-_]+)\.([a-z0-9]{4})/.exec(text);
  if (!m || hash(m[1]).slice(0, 4) !== m[2]) return { ok: false, reason: 'bad' };
  try {
    const a = JSON.parse(fromB64(m[1])) as unknown[];
    if (!Array.isArray(a) || a.length < 10) return { ok: false, reason: 'bad' };
    if (a[0] !== gid.slice(0, 8)) return { ok: false, reason: 'other-game' };
    return {
      ok: true,
      entry: makeEntry(gid, {
        name: cleanName(a[1]) || 'אורחים', avatar: cleanAvatar(a[2]), total: num(a[3], 9999), seconds: num(a[4]), stars: num(a[5], 15), coins: num(a[6], 99),
        medals: num(a[7], MEDALS.length), scores: Array.isArray(a[8]) ? a[8].slice(0, 5).map((n) => num(n, 9999)) : [], at: num(a[9], 1e11) * 1000,
      }),
    };
  } catch { return { ok: false, reason: 'bad' }; }
}

export const rank = (list: LeagueEntry[]): LeagueEntry[] => [...list].sort((a, b) => b.total - a.total || a.seconds - b.seconds || a.at - b.at);

/** used only when the browser blocks storage, so the league still works until the page is closed */
const memory = new Map<string, LeagueEntry[]>();
function store(gid: string, league: LeagueEntry[]): boolean {
  try { localStorage.setItem(LEAGUE_PREFIX + gid, JSON.stringify(league)); memory.delete(gid); return true; } catch { memory.set(gid, league); return false; }
}
export function loadLeague(gid: string): LeagueEntry[] {
  const m = memory.get(gid); if (m) return m;
  try {
    const raw = JSON.parse(localStorage.getItem(LEAGUE_PREFIX + gid) || '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    return rank(raw.filter((e): e is LeagueEntry => !!e && typeof e === 'object' && typeof e.id === 'string' && typeof e.name === 'string' && Number.isFinite(e.total) && Array.isArray(e.scores)));
  } catch { return []; }
}
/** Adds (or keeps) the entries and returns the ranked table. `saved` is false when the browser refuses storage. */
export function addToLeague(gid: string, entries: LeagueEntry[]): { league: LeagueEntry[]; saved: boolean } {
  const cur = loadLeague(gid);
  const league = rank([...cur, ...entries.filter((e) => !cur.some((c) => c.id === e.id))]).slice(0, LEAGUE_MAX);
  return { league, saved: store(gid, league) };
}
export function removeFromLeague(gid: string, id: string): LeagueEntry[] {
  const league = loadLeague(gid).filter((e) => e.id !== id);
  store(gid, league);
  return league;
}

/** `#g=<game>&r=<code>~<code>`: the first code is the challenger, the rest is the table that travels with the link. */
export const CHALLENGE_SEP = '&r=';
export function splitHash(hashText: string): { game: string; codes: string[] } {
  const p = hashText.replace(/^#g=/, '');
  const i = p.indexOf(CHALLENGE_SEP);
  return i < 0 ? { game: p, codes: [] } : { game: p.slice(0, i), codes: p.slice(i + CHALLENGE_SEP.length).split('~').slice(0, 8) };
}
