import { KINDS, SKILL_NAME } from '../rooms/puzzles';
import type { Kind, Skill } from '../rooms/puzzles';
import { DIFF, ROOMS, dayNumber } from '../rooms/rooms';
import type { Difficulty, RoomKey } from '../rooms/rooms';

/* ------------------------------------------------------------------ */
/* The player's own progress on this device: XP, level, stars, badges,  */
/* daily streak, skills and history. Pure functions + one storage key.  */
/* Every reward goes through award(), which ignores a run it has seen,  */
/* so a refresh, a double tap or going back never pays twice.           */
/* ------------------------------------------------------------------ */
export interface HistoryItem { at: number; kind: 'room' | 'daily' | 'game'; title: string; stars: number; max: number; seconds: number; note?: string }
export interface Profile {
  v: 1; xp: number;
  /** best stars (out of 12) per room and difficulty */
  rooms: Partial<Record<RoomKey, Partial<Record<Difficulty, { stars: number; seconds: number; plays: number }>>>>;
  games: Record<string, number>;
  daily: { last: string; streak: number; best: number; days: Record<string, number> };
  skills: Partial<Record<Skill, { solved: number; perfect: number }>>;
  kinds: Partial<Record<Kind, number>>;
  badges: Partial<Record<BadgeId, number>>;
  history: HistoryItem[];
  seen: string[];
}
export const ROOM_STARS = 12;
export const emptyProfile = (): Profile => ({ v: 1, xp: 0, rooms: {}, games: {}, daily: { last: '', streak: 0, best: 0, days: {} }, skills: {}, kinds: {}, badges: {}, history: [], seen: [] });

export const LEVELS = ['מבקרים סקרנים', 'חוקרים מתחילים', 'מפענחי רמזים', 'פורצי מנעולים', 'בלשי לילה', 'אמני צופן', 'שומרי הסודות', 'אדריכלי בריחה', 'רבי־בריחה', 'אגדות הבריחה'];
/** total XP needed to reach level n (1-based) */
export const xpFor = (n: number): number => 60 * n * (n - 1);
export function levelOf(xp: number): { n: number; title: string; from: number; to: number | null } {
  let n = 1; while (n < LEVELS.length && xp >= xpFor(n + 1)) n++;
  return { n, title: LEVELS[n - 1], from: xpFor(n), to: n < LEVELS.length ? xpFor(n + 1) : null };
}

export const roomBest = (p: Profile, id: RoomKey): number => Math.max(0, ...Object.values(p.rooms[id] ?? {}).map((d) => d?.stars ?? 0));
export const totalStars = (p: Profile): number => ROOMS.reduce((a, r) => a + roomBest(p, r.id), 0);
export const isOpen = (p: Profile, id: RoomKey): boolean => totalStars(p) >= (ROOMS.find((r) => r.id === id)?.needStars ?? 0);
/** a streak is alive while its last day is today or yesterday */
export const liveStreak = (p: Profile, today: string): number => (p.daily.last && dayNumber(today) - dayNumber(p.daily.last) <= 1 && dayNumber(today) >= dayNumber(p.daily.last) ? p.daily.streak : 0);

export type BadgeId = 'first' | 'perfect-room' | 'no-hints' | 'hard' | 'clock' | 'all-rooms' | 'daily-3' | 'daily-7' | 'all-kinds' | 'host' | 'improve' | 'master';
export const BADGES: { id: BadgeId; title: string; text: string }[] = [
  { id: 'first', title: 'יצאנו!', text: 'סיימתם חדר בריחה ראשון' },
  { id: 'no-hints', title: 'בכוחות עצמנו', text: 'חדר שלם בלי אף רמז' },
  { id: 'perfect-room', title: 'שמיים מלאים', text: 'כל 12 הכוכבים בחדר אחד' },
  { id: 'improve', title: 'עוד סיבוב', text: 'חזרתם לחדר ושיפרתם את התוצאה' },
  { id: 'all-kinds', title: 'ראש פתוח', text: 'פתרתם את כל שמונת סוגי החידות' },
  { id: 'daily-3', title: 'שלושה ברצף', text: 'אתגר יומי שלושה ימים ברצף' },
  { id: 'daily-7', title: 'שבוע שלם', text: 'אתגר יומי שבעה ימים ברצף' },
  { id: 'hard', title: 'בלי הנחות', text: 'סיימתם חדר ברמה המאתגרת' },
  { id: 'clock', title: 'לפני הצלצול', text: 'יצאתם מחדר מאתגר כשנשארו לפחות 3 דקות' },
  { id: 'host', title: 'אורחי הכבוד', text: 'סיימתם משחק אישי בבית' },
  { id: 'all-rooms', title: 'כל המפתחות', text: 'סיימתם את כל החדרים' },
  { id: 'master', title: 'אגדה', text: 'כל 12 הכוכבים בכל החדרים' },
];

export interface Solved { kind: Kind; stars: number }
export type Finish =
  | { type: 'room'; runId: string; room: RoomKey; diff: Difficulty; stars: number; seconds: number; hints: number; left: number | null; solved: Solved[]; at: number }
  | { type: 'daily'; runId: string; date: string; stars: number; seconds: number; solved: Solved[]; at: number }
  | { type: 'game'; runId: string; game: string; title: string; stars: number; max: number; seconds: number; at: number };
export interface Gains { repeat: boolean; xp: number; lines: { text: string; xp: number }[]; before: number; badges: BadgeId[]; opened: RoomKey[]; better: boolean }

export function award(p: Profile, f: Finish): { profile: Profile; gains: Gains } {
  const none: Gains = { repeat: true, xp: 0, lines: [], before: p.xp, badges: [], opened: [], better: false };
  if (p.seen.includes(f.runId)) return { profile: p, gains: none };
  const n: Profile = structuredClone(p); const lines: Gains['lines'] = []; let better = false;
  n.seen = [...n.seen, f.runId].slice(-200);
  if (f.type === 'room') {
    const d = DIFF[f.diff]; const room = (n.rooms[f.room] ??= {}); const old = room[f.diff]; const gain = Math.max(0, f.stars - (old?.stars ?? 0));
    better = !!old && (gain > 0 || f.seconds < old.seconds);
    lines.push(old ? { text: 'סיבוב נוסף', xp: 15 } : { text: `סיום ראשון ברמה "${d.title}"`, xp: d.xp });
    if (gain) lines.push({ text: old ? `${gain === 1 ? 'כוכב חדש' : `${gain} כוכבים חדשים`}` : `${gain} כוכבים`, xp: gain * d.starXp });
    if (f.left !== null && f.left > 0 && !old) lines.push({ text: 'לפני שנגמר הזמן', xp: 40 });
    room[f.diff] = { stars: Math.max(old?.stars ?? 0, f.stars), seconds: Math.min(old?.seconds ?? Infinity, f.seconds), plays: (old?.plays ?? 0) + 1 };
  } else if (f.type === 'daily') {
    if (n.daily.days[f.date] !== undefined) return { profile: p, gains: none };
    const gap = n.daily.last ? dayNumber(f.date) - dayNumber(n.daily.last) : 0;
    // a day before the last one (the device clock was moved back) never breaks the streak
    if (!n.daily.last || gap > 0) { n.daily.streak = gap === 1 ? n.daily.streak + 1 : 1; n.daily.best = Math.max(n.daily.best, n.daily.streak); n.daily.last = f.date; }
    n.daily.days = Object.fromEntries([...Object.entries(n.daily.days), [f.date, f.stars] as [string, number]].slice(-60));
    lines.push({ text: 'האתגר היומי', xp: 50 }, { text: `${f.stars} כוכבים`, xp: f.stars * 10 });
    if (n.daily.streak > 1) lines.push({ text: `${n.daily.streak} ימים ברצף`, xp: Math.min(7, n.daily.streak) * 5 });
  } else {
    const old = n.games[f.game]; const gain = Math.max(0, f.stars - (old ?? 0));
    lines.push(old === undefined ? { text: 'סיום המשחק', xp: 150 } : { text: 'סיבוב נוסף', xp: 15 });
    if (gain) lines.push({ text: old === undefined ? `${gain} כוכבים` : `${gain === 1 ? 'כוכב חדש' : `${gain} כוכבים חדשים`}`, xp: gain * 10 });
    n.games[f.game] = Math.max(old ?? 0, f.stars);
  }
  if (f.type !== 'game') for (const s of f.solved) {
    const k = KINDS[s.kind].skill; const cur = n.skills[k] ?? { solved: 0, perfect: 0 };
    n.skills[k] = { solved: cur.solved + 1, perfect: cur.perfect + (s.stars === 3 ? 1 : 0) }; n.kinds[s.kind] = (n.kinds[s.kind] ?? 0) + 1;
  }
  const xp = lines.reduce((a, l) => a + l.xp, 0); n.xp += xp;
  n.history = [{ at: f.at, kind: f.type, title: f.type === 'room' ? ROOMS.find((r) => r.id === f.room)?.title ?? '' : f.type === 'daily' ? 'האתגר היומי' : f.title, stars: f.stars, max: f.type === 'room' ? ROOM_STARS : f.type === 'daily' ? 9 : f.max, seconds: f.seconds, ...(f.type === 'room' ? { note: DIFF[f.diff].title } : {}) }, ...n.history].slice(0, 40);

  const bestAll = ROOMS.map((r) => roomBest(n, r.id)); const doneAll = ROOMS.every((r) => Object.keys(n.rooms[r.id] ?? {}).length > 0);
  const earned: Record<BadgeId, boolean> = {
    first: Object.keys(n.rooms).length > 0, 'perfect-room': bestAll.some((s) => s === ROOM_STARS), 'no-hints': f.type === 'room' && f.hints === 0, hard: f.type === 'room' && f.diff === 'hard',
    clock: f.type === 'room' && f.diff === 'hard' && (f.left ?? 0) >= 180, 'all-rooms': doneAll, 'daily-3': n.daily.streak >= 3, 'daily-7': n.daily.streak >= 7,
    'all-kinds': (Object.keys(KINDS) as Kind[]).every((k) => n.kinds[k]), host: Object.keys(n.games).length > 0, improve: f.type === 'room' && better, master: bestAll.every((s) => s === ROOM_STARS),
  };
  const badges = BADGES.filter((b) => earned[b.id] && !n.badges[b.id]).map((b) => b.id);
  for (const b of badges) n.badges[b] = f.at;
  return { profile: n, gains: { repeat: false, xp, lines, before: p.xp, badges, better, opened: ROOMS.filter((r) => !isOpen(p, r.id) && isOpen(n, r.id)).map((r) => r.id) } };
}

/** One honest sentence about what went well and what to try next, from the player's own results. */
export function skillAdvice(p: Profile): string | null {
  const l = (Object.keys(SKILL_NAME) as Skill[]).map((k) => ({ k, s: p.skills[k] })).filter((x) => (x.s?.solved ?? 0) >= 2).map((x) => ({ k: x.k, rate: (x.s?.perfect ?? 0) / (x.s?.solved ?? 1) }));
  if (l.length < 2) return null;
  l.sort((a, b) => b.rate - a.rate); const top = l[0]; const low = l[l.length - 1];
  return top.rate === low.rate ? 'אתם מאוזנים יפה בין כל סוגי החידות.' : `החוזק שלכם: ${SKILL_NAME[top.k]}. שווה להתאמן על ${SKILL_NAME[low.k]}.`;
}

/* ---- storage ---- */
const KEY = 'escapeme.profile.v1';
let memory: Profile | null = null;
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
const obj = (v: unknown): Record<string, never> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, never>) : {});
/** Damaged data never crashes the game: every part is checked by itself, and what can be kept is kept. */
export function readProfile(raw: unknown): Profile {
  const r = obj(raw) as Partial<Profile>; const e = emptyProfile(); const d = obj(r.daily) as Partial<Profile['daily']>;
  const rooms: Profile['rooms'] = {};
  for (const room of ROOMS) { const src = obj(obj(r.rooms)[room.id]); for (const k of Object.keys(DIFF) as Difficulty[]) { const x = obj(src[k]) as { stars?: number; seconds?: number; plays?: number }; if (num(x.plays) > 0) (rooms[room.id] ??= {})[k] = { stars: Math.min(ROOM_STARS, num(x.stars)), seconds: num(x.seconds), plays: num(x.plays) }; } }
  const nums = (v: unknown) => Object.fromEntries(Object.entries(obj(v)).filter(([, x]) => typeof x === 'number').map(([k, x]) => [k, num(x)]));
  return {
    ...e, xp: num(r.xp), rooms, games: nums(r.games),
    daily: { last: /^\d{4}-\d\d-\d\d$/.test(String(d.last)) ? String(d.last) : '', streak: num(d.streak), best: num(d.best), days: nums(d.days) },
    skills: Object.fromEntries((Object.keys(SKILL_NAME) as Skill[]).flatMap((k) => { const x = obj(obj(r.skills)[k]) as { solved?: number; perfect?: number }; return num(x.solved) ? [[k, { solved: num(x.solved), perfect: Math.min(num(x.solved), num(x.perfect)) }]] : []; })),
    kinds: nums(r.kinds), badges: Object.fromEntries(Object.entries(nums(r.badges)).filter(([k]) => BADGES.some((b) => b.id === k))),
    history: Array.isArray(r.history) ? r.history.filter((h) => !!h && typeof h === 'object' && typeof h.title === 'string' && Number.isFinite(h.at) && h.at > 0 && h.at < 8e15).slice(0, 40).map((h) => ({ ...h, stars: num(h.stars), max: num(h.max), seconds: num(h.seconds) })) : [],
    seen: Array.isArray(r.seen) ? r.seen.filter((x) => typeof x === 'string').slice(-200) : [],
  };
}
export function loadProfile(): Profile { if (memory) return memory; try { return readProfile(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch { return emptyProfile(); } }
/** false = the browser refused; the progress then lives until the page is closed */
export function saveProfile(p: Profile): boolean { try { localStorage.setItem(KEY, JSON.stringify(p)); memory = null; return true; } catch { memory = p; return false; } }
/** the one way to pay a reward: always from what is stored right now (another tab may have changed it) */
export function finishRun(f: Finish): { gains: Gains; profile: Profile; saved: boolean } { const r = award(loadProfile(), f); return { gains: r.gains, profile: r.profile, saved: r.gains.repeat ? true : saveProfile(r.profile) }; }
