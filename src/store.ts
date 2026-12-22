import type { GameConfig, InRoomPuzzle, RoomId, StagePlacement, StageType, WorldConfig, WorldPickup } from './types';
import { STAGE_ORDER_ALL } from './types';
import { DEMO_CONFIG } from './demo';
import { deflateSync, inflateSync } from 'fflate';
import { PRESET_ITEMS, ROOM_MAP, ROOMS } from './world/catalog';
import { CODE_MAX, CODE_MIN, MIN_RIDDLE_OPTIONS, checkReadiness, contentIssues, findSpotConflicts, spotKey, spotUses } from './validation';
import type { Issue } from './validation';
import { sanitizeShow, splitHash } from './show/engine';
import type { ShowState } from './show/engine';

export { CODE_MAX, CODE_MIN, MIN_RIDDLE_OPTIONS, findSpotConflicts, spotKey, spotUses };
export type { SpotUse } from './validation';

const ROOM_IDS = Object.keys(ROOM_MAP) as RoomId[];

/** Sensible default placements so any pre-v5 game still plays in the house. */
const DEFAULT_SPOTS: { room: RoomId; hotspot: string }[] = [
  { room: 'living', hotspot: 'tv' },
  { room: 'bedroom1', hotspot: 'desk' },
  { room: 'living', hotspot: 'bookshelf' },
  { room: 'kitchen', hotspot: 'fridge' },
  { room: 'hallway', hotspot: 'picture' },
];

export function defaultWorld(_celebrantName: string, stageOrder: StageType[]): WorldConfig {
  const placements: WorldConfig['placements'] = {};
  stageOrder.forEach((t, i) => {
    const spot = DEFAULT_SPOTS[i % DEFAULT_SPOTS.length];
    placements[t] = { room: spot.room, hotspot: spot.hotspot, mode: 'overlay' };
  });
  return {
    goal: `המתנה של {שם} נעולה ומחכה איפשהו בבית! פתרו את כל החידות, אספו את הפריטים בדרך — ופתחו את היעד הסופי.`,
    placements,
    pickups: [],
    items: { ...PRESET_ITEMS },
    finalTarget: { room: 'bedroom2', hotspot: 'safe', label: 'הכספת עם המתנה', requiresAllStages: true },
  };
}


export function sanitizeInRoom(raw: unknown): InRoomPuzzle {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  let kind: InRoomPuzzle['kind'] = r.kind === 'code' || r.kind === 'search' ? r.kind : 'riddle';
  // Empty answers are DROPPED (v8 padded the list with "" and rendered blank buttons).
  const rawOptions = Array.isArray(r.options) ? r.options.map((o) => (typeof o === 'string' ? o.trim() : '')) : [];
  const rawCorrect = typeof r.correctIndex === 'number' ? Math.floor(r.correctIndex) : 0;
  const correctText = rawOptions[rawCorrect] ?? '';
  const options = rawOptions.filter((o) => o !== '').slice(0, 4);
  let correctIndex = correctText ? options.indexOf(correctText) : 0;
  if (correctIndex < 0) correctIndex = 0;
  // A riddle with fewer than 2 real answers cannot be played: degrade to a search (always solvable).
  if (kind === 'riddle' && options.length < MIN_RIDDLE_OPTIONS) kind = 'search';
  const code = typeof r.code === 'string' ? r.code.replace(/\D/g, '').slice(0, CODE_MAX) : '';
  return {
    kind,
    prompt: typeof r.prompt === 'string' && r.prompt ? r.prompt : 'יש כאן חידה…',
    code: code || '123',
    options,
    correctIndex: Math.min(Math.max(0, options.length - 1), correctIndex),
    successText: typeof r.successText === 'string' && r.successText ? r.successText : 'כל הכבוד! פתרתם את החידה.',
  };
}

function sanitizePlacement(raw: unknown, fallback: StagePlacement): StagePlacement {
  if (!raw || typeof raw !== 'object') return fallback;
  const r = raw as Record<string, unknown>;
  const room = typeof r.room === 'string' && ROOM_IDS.includes(r.room as RoomId) ? (r.room as RoomId) : fallback.room;
  const validHotspots = ROOM_MAP[room].hotspots.map((h) => h.id);
  const hotspot = typeof r.hotspot === 'string' && validHotspots.includes(r.hotspot) ? r.hotspot : validHotspots[0];
  const mode = r.mode === 'inroom' ? 'inroom' : 'overlay';
  return {
    room,
    hotspot,
    mode,
    inRoom: mode === 'inroom' ? sanitizeInRoom(r.inRoom) : undefined,
    givesItem: typeof r.givesItem === 'string' && r.givesItem ? r.givesItem : undefined,
  };
}

export function sanitizeWorld(raw: unknown, celebrantName: string, stageOrder: StageType[]): WorldConfig {
  const base = defaultWorld(celebrantName, stageOrder);
  if (!raw || typeof raw !== 'object') return base;
  const w = raw as Record<string, unknown>;
  const placements: WorldConfig['placements'] = {};
  const rawPlacements = (w.placements && typeof w.placements === 'object' ? w.placements : {}) as Record<string, unknown>;
  for (const t of stageOrder) {
    placements[t] = sanitizePlacement(rawPlacements[t], base.placements[t] ?? { room: 'living', hotspot: 'sofa', mode: 'overlay' });
  }
  const items: WorldConfig['items'] = { ...PRESET_ITEMS };
  if (w.items && typeof w.items === 'object') {
    for (const [k, v] of Object.entries(w.items as Record<string, unknown>)) {
      if (v && typeof v === 'object') {
        const iv = v as Record<string, unknown>;
        if (typeof iv.label === 'string' && typeof iv.emoji === 'string') items[k] = { label: iv.label, emoji: iv.emoji };
      }
    }
  }
  const pickups: WorldPickup[] = [];
  if (Array.isArray(w.pickups)) {
    w.pickups.slice(0, 6).forEach((p, i) => {
      if (!p || typeof p !== 'object') return;
      const pr = p as Record<string, unknown>;
      const room = typeof pr.room === 'string' && ROOM_IDS.includes(pr.room as RoomId) ? (pr.room as RoomId) : 'kitchen';
      const validHotspots = ROOM_MAP[room].hotspots.map((h) => h.id);
      const hotspot = typeof pr.hotspot === 'string' && validHotspots.includes(pr.hotspot) ? pr.hotspot : validHotspots[0];
      pickups.push({
        id: typeof pr.id === 'string' && pr.id ? pr.id : `pickup-${i}`,
        room,
        hotspot,
        itemId: typeof pr.itemId === 'string' && pr.itemId ? pr.itemId : 'code-note',
        foundText: typeof pr.foundText === 'string' ? pr.foundText : 'מצאתם משהו!',
      });
    });
  }
  const ft = (w.finalTarget && typeof w.finalTarget === 'object' ? w.finalTarget : {}) as Record<string, unknown>;
  const ftRoom = typeof ft.room === 'string' && ROOM_IDS.includes(ft.room as RoomId) ? (ft.room as RoomId) : base.finalTarget.room;
  const ftHotspots = ROOM_MAP[ftRoom].hotspots.map((h) => h.id);
  return repairSpotConflicts({
    goal: typeof w.goal === 'string' && w.goal ? w.goal : base.goal,
    placements,
    pickups,
    items,
    finalTarget: {
      room: ftRoom,
      hotspot: typeof ft.hotspot === 'string' && ftHotspots.includes(ft.hotspot) ? ft.hotspot : base.finalTarget.hotspot,
      label: typeof ft.label === 'string' && ft.label ? ft.label : base.finalTarget.label,
      requiresItem: typeof ft.requiresItem === 'string' && ft.requiresItem ? ft.requiresItem : undefined,
      requiresAllStages: typeof ft.requiresAllStages === 'boolean' ? ft.requiresAllStages : true,
    },
  }, stageOrder);
}

/** First hotspot in `room` not used by anything else (`taken` = occupied keys). Falls back to other rooms. */
export function firstFreeHotspot(room: RoomId, taken: Set<string>): { room: RoomId; hotspot: string } | null {
  const order = [room, ...ROOMS.map((r) => r.id).filter((r) => r !== room)];
  for (const r of order) {
    const h = ROOM_MAP[r].hotspots.find((hs) => !taken.has(spotKey(r, hs.id)));
    if (h) return { room: r, hotspot: h.id };
  }
  return null;
}

/** Loaded games never keep a collision: later claimants move to the first free object (same room first). */
function repairSpotConflicts(world: WorldConfig, stageOrder: StageType[]): WorldConfig {
  const taken = new Set<string>();
  const claim = (room: RoomId, hotspot: string): { room: RoomId; hotspot: string } => {
    let spot = { room, hotspot };
    if (taken.has(spotKey(room, hotspot))) spot = firstFreeHotspot(room, taken) ?? spot;
    taken.add(spotKey(spot.room, spot.hotspot));
    return spot;
  };
  // priority: final target, then stages in play order, then hidden items
  const ft = { ...world.finalTarget, ...claim(world.finalTarget.room, world.finalTarget.hotspot) };
  const placements: WorldConfig['placements'] = { ...world.placements };
  stageOrder.forEach((t) => { const p = placements[t]; if (p) placements[t] = { ...p, ...claim(p.room, p.hotspot) }; });
  const pickups = world.pickups.map((pk) => ({ ...pk, ...claim(pk.room, pk.hotspot) }));
  return { ...world, finalTarget: ft, placements, pickups };
}


/** Hebrew messages of everything that blocks play / share (see validation.checkReadiness for paths). */
export function configProblems(c: GameConfig): string[] {
  return checkReadiness(c).errors.map((e) => e.message);
}

function clone<T>(v: T): T { return JSON.parse(JSON.stringify(v)) as T; }

/* ------------------------------------------------------------------ */
/* DRAFT vs PLAYABLE (v10, QA-01).                                      */
/*  - A draft is whatever the director has typed so far: 0–5 stages,    */
/*    maybe no name. It is ALWAYS saved and restored (coerceDraft only  */
/*    repairs shapes so the editors cannot crash).                      */
/*  - A playable game passed checkReadiness with no errors (parseGame). */
/* ------------------------------------------------------------------ */

/** Make `value` structurally match `sample` (types of fields / array items); never throws. */
function conform(sample: unknown, value: unknown): unknown {
  if (Array.isArray(sample)) {
    if (!Array.isArray(value)) return clone(sample);
    if (sample.length === 0) return value;
    const s0 = sample[0];
    return value
      .filter((el) => (s0 !== null && typeof s0 === 'object' ? el !== null && typeof el === 'object' && !Array.isArray(el) : typeof el === typeof s0))
      .map((el) => conform(s0, el));
  }
  if (sample !== null && typeof sample === 'object') {
    const v = (value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, unknown>;
    const out: Record<string, unknown> = { ...v };
    for (const [k, sv] of Object.entries(sample as Record<string, unknown>)) out[k] = conform(sv, v[k]);
    return out;
  }
  if (typeof value === typeof sample && (typeof value !== 'number' || Number.isFinite(value))) return value;
  return sample;
}

const withShow = (raw: unknown): Pick<GameConfig, 'show'> => { const show = sanitizeShow(raw); return show ? { show } : {}; };

/** Lenient: turn anything object-like into an editable draft. Returns null only for non-objects. */
export function coerceDraft(raw: unknown): GameConfig | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const known = new Set<string>(STAGE_ORDER_ALL);
  const stageOrder = [...new Set((Array.isArray(r.stageOrder) ? r.stageOrder : []).filter((t): t is StageType => typeof t === 'string' && known.has(t)))].slice(0, 5);
  const incoming = (r.contents && typeof r.contents === 'object' ? r.contents : {}) as Record<string, unknown>;
  const contents = {} as Record<string, unknown>;
  for (const t of STAGE_ORDER_ALL) {
    const fixed = conform(DEMO_CONFIG.contents[t], incoming[t]) as Record<string, unknown>;
    if (t === 'inspiration-message' && typeof (incoming[t] as Record<string, unknown> | undefined)?.audioDataUrl !== 'string') delete fixed.audioDataUrl;
    contents[t] = fixed;
  }
  const celebrantName = typeof r.celebrantName === 'string' ? r.celebrantName : '';
  return {
    celebrantName,
    showAnswers: typeof r.showAnswers === 'boolean' ? r.showAnswers : true,
    stageOrder,
    contents: contents as unknown as GameConfig['contents'],
    world: sanitizeWorld(r.world, celebrantName || '…', stageOrder),
    ...withShow(r.show),
  };
}

export type ParseResult = { ok: true; config: GameConfig } | { ok: false; issues: Issue[] };

/**
 * Strict: is this a game that can be PLAYED? Used for share links and import.
 * Shapes are checked per stage type (QA-03: `life-order: {}` is rejected, not rendered),
 * collisions are repaired, and the win condition must be reachable (QA-04).
 */
export function parseGame(raw: unknown): ParseResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, issues: [{ path: '', message: 'הקובץ אינו משחק EscapeMe.', step: 0 }] };
  const r = raw as Record<string, unknown>;
  const issues: Issue[] = [];
  const known = new Set<string>(STAGE_ORDER_ALL);
  if (typeof r.celebrantName !== 'string') issues.push({ path: 'celebrantName', message: 'חסר שם.', step: 0 });
  if (!Array.isArray(r.stageOrder) || !r.stageOrder.every((t) => typeof t === 'string' && known.has(t))) issues.push({ path: 'stageOrder', message: 'רשימת השלבים חסרה או מכילה סוג לא מוכר.', step: 1 });
  if (!r.contents || typeof r.contents !== 'object') issues.push({ path: 'contents', message: 'חסר תוכן השלבים.', step: 3 });
  if (issues.length) return { ok: false, issues };
  const stageOrder = r.stageOrder as StageType[];
  const incoming = r.contents as Record<string, unknown>;
  const contents = {} as Record<string, unknown>;
  for (const t of STAGE_ORDER_ALL) {
    // stages that are not played fall back to the template; played ones are kept as-is and validated below
    const usable = incoming[t] && typeof incoming[t] === 'object' && (stageOrder.includes(t) || contentIssues(t, incoming[t]).length === 0);
    contents[t] = usable ? incoming[t] : clone(DEMO_CONFIG.contents[t]);
  }
  const name = (r.celebrantName as string).trim();
  const config: GameConfig = {
    celebrantName: name,
    showAnswers: typeof r.showAnswers === 'boolean' ? r.showAnswers : true,
    stageOrder,
    contents: contents as unknown as GameConfig['contents'],
    world: sanitizeWorld(r.world, name, [...new Set(stageOrder)]),
    ...withShow(r.show),
  };
  const { errors } = checkReadiness(config);
  return errors.length ? { ok: false, issues: errors } : { ok: true, config };
}

function validate(raw: unknown): GameConfig | null {
  const r = parseGame(raw);
  return r.ok ? r.config : null;
}

/* ------------------------------------------------------------------ */
/* Share link payload: `#g=z.<base64url(deflate(JSON))>` (v9).          */
/* The payload is only ENCODED (compressed), not encrypted: anyone who  */
/* holds the link can read the whole game, answers included.            */
/* ------------------------------------------------------------------ */
/** Longest share link we call safe: WhatsApp truncates messages past 65,536 characters. */
export const SHARE_LINK_SAFE_LENGTH = 60000;

function toB64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}

export function encodeConfig(c: GameConfig): string {
  return `z.${toB64Url(deflateSync(new TextEncoder().encode(JSON.stringify(c)), { level: 9 }))}`;
}

export type DecodeFailure = 'corrupt' | 'invalid';
export type DecodeResult = { ok: true; config: GameConfig } | { ok: false; reason: DecodeFailure; issues?: Issue[] };

/** Decode a `#g=` payload. `corrupt` = truncated / not decodable, `invalid` = decodes but is not a playable game. */
export function decodeConfigDetailed(s: string): DecodeResult {
  let parsed: unknown;
  try {
    const bytes = s.startsWith('z.') ? inflateSync(fromB64Url(s.slice(2))) : fromB64Url(s);
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch (err) {
    console.warn('[EscapeMe] share link could not be decoded', err);
    return { ok: false, reason: 'corrupt' };
  }
  const r = parseGame(parsed);
  return r.ok ? { ok: true, config: r.config } : { ok: false, reason: 'invalid', issues: r.issues };
}

export function decodeConfig(s: string): GameConfig | null {
  const r = decodeConfigDetailed(s);
  return r.ok ? r.config : null;
}

/** The game exactly as a player loads it, or the issues that block it. */
export function normalizeGame(c: GameConfig): ParseResult { return parseGame(clone(c)); }
export function normalizeConfig(c: GameConfig): GameConfig | null { return validate(clone(c)); }

/** Stable id of a playable game (content hash): progress of one room never leaks into another or into an edited version. */
export function gameId(c: GameConfig): string {
  const text = JSON.stringify(stripHeavy(c));
  let h1 = 0x811c9dc5; let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 + ch, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

/** Id of a game's league: hashed AFTER normalising, so the director's copy, the demo and the copy opened from a link share one table. */
export function leagueId(c: GameConfig): string { return gameId(normalizeConfig(c) ?? c); }

/* ------------------------------------------------------------------ */
/* Local storage. Three separate things (QA-14): the director's DRAFT, */
/* the last version of it that was playable (backup), and per-game     */
/* play SESSIONS. A game opened from a link is never written into the  */
/* draft. Nothing here fails silently.                                 */
/* ------------------------------------------------------------------ */
export const LEGACY_KEY = 'escapeme.config.v1';
export const DRAFT_KEY = 'escapeme.draft.v2';
export const LASTGOOD_KEY = 'escapeme.lastgood.v2';
export const CORRUPT_KEY = 'escapeme.draft.corrupt';
export const SESSION_PREFIX = 'escapeme.session.';
const SESSION_INDEX_KEY = 'escapeme.sessions';
const MAX_SESSIONS = 6;

export type SaveResult = { ok: true } | { ok: false; reason: 'quota' | 'unavailable' };
export const SAVE_ERROR_TEXT: Record<'quota' | 'unavailable', string> = {
  quota: 'האחסון בדפדפן מלא — המשחק לא נשמר במכשיר. ייצאו קובץ JSON כדי לא לאבד את העבודה, או הקטינו מדיה (תמונה / הקלטה).',
  unavailable: 'הדפדפן חוסם שמירה מקומית (למשל גלישה פרטית) — המשחק לא נשמר במכשיר. ייצאו קובץ JSON כדי לשמור אותו.',
};

function isQuotaError(err: unknown): boolean {
  const e = err as { name?: string; code?: number } | null;
  return !!e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014);
}
function writeKey(key: string, value: unknown): SaveResult {
  try { localStorage.setItem(key, JSON.stringify(value)); return { ok: true }; }
  catch (err) {
    console.warn(`[EscapeMe] writing ${key} failed`, err);
    return { ok: false, reason: isQuotaError(err) ? 'quota' : 'unavailable' };
  }
}
function readKey(key: string): { ok: true; raw: string | null } | { ok: false } {
  try { return { ok: true, raw: localStorage.getItem(key) }; }
  catch (err) { console.warn(`[EscapeMe] reading ${key} failed`, err); return { ok: false }; }
}

/** Why the app shows something other than what the user expected (Hebrew banner). */
export type LoadNotice = 'link-corrupt' | 'link-invalid' | 'saved-corrupt' | 'storage-unavailable';
export const LOAD_NOTICE_TEXT: Record<LoadNotice, string> = {
  'link-corrupt': 'הקישור למשחק פגום או נקטע בדרך (למשל בהעתקה או בוואטסאפ), ולכן לא ניתן לפתוח אותו. בקשו מהיוצר/ת לשלוח את הקישור שוב או קובץ JSON. בינתיים מוצג משחק הדוגמה.',
  'link-invalid': 'הקישור נפתח, אבל הוא לא מכיל משחק EscapeMe שאפשר לשחק בו. בקשו קישור חדש. בינתיים מוצג משחק הדוגמה.',
  'saved-corrupt': 'הטיוטה שנשמרה בדפדפן הזה ניזוקה ולא ניתן לפתוח אותה. שמרנו עותק גיבוי של הנתונים הגולמיים — אפשר להוריד אותו כאן.',
  'storage-unavailable': 'הדפדפן חוסם שמירה מקומית (למשל גלישה פרטית), ולכן שינויים לא יישמרו במכשיר. כדאי לייצא קובץ JSON מהבמאי.',
};

export interface DraftRecord { v: 2; config: GameConfig; step: number; updatedAt: number }

/**
 * The director's draft — ANY state of completion. Falls back to the pre-v10 key
 * (`escapeme.config.v1`, left untouched as a backup). Damaged data is never deleted:
 * the raw text is parked under CORRUPT_KEY and reported.
 */
export function loadDraft(): { draft: GameConfig | null; step: number; notice?: LoadNotice; migrated?: boolean } {
  const cur = readKey(DRAFT_KEY);
  if (!cur.ok) return { draft: null, step: 0, notice: 'storage-unavailable' };
  const park = (raw: string): void => { try { if (!localStorage.getItem(CORRUPT_KEY)) localStorage.setItem(CORRUPT_KEY, raw); } catch { /* the banner still explains what happened */ } };
  if (cur.raw) {
    try {
      const rec = JSON.parse(cur.raw) as Partial<DraftRecord>;
      const draft = coerceDraft(rec?.config);
      if (draft) return { draft, step: Math.min(4, Math.max(0, Math.floor(Number(rec.step) || 0))) };
    } catch (err) { console.warn('[EscapeMe] draft is not valid JSON', err); }
    park(cur.raw);
    return { draft: null, step: 0, notice: 'saved-corrupt' };
  }
  const legacy = readKey(LEGACY_KEY);
  if (legacy.ok && legacy.raw) {
    try {
      const draft = coerceDraft(JSON.parse(legacy.raw));
      if (draft) return { draft, step: 0, migrated: true };
    } catch (err) { console.warn('[EscapeMe] pre-v10 save is not valid JSON', err); }
    park(legacy.raw);
    return { draft: null, step: 0, notice: 'saved-corrupt' };
  }
  return { draft: null, step: 0 };
}

/** Save the draft as-is (complete or not). The caller shows "נשמר" only when ok is true. */
export function saveDraft(config: GameConfig, step: number): SaveResult {
  const rec: DraftRecord = { v: 2, config, step, updatedAt: Date.now() };
  return writeKey(DRAFT_KEY, rec);
}

/** Remember the latest PLAYABLE version of the director's game (the copy "לשחק" uses, and a safety net). */
export function saveLastGood(config: GameConfig): SaveResult { return writeKey(LASTGOOD_KEY, config); }
export function loadLastGood(): GameConfig | null {
  const r = readKey(LASTGOOD_KEY);
  if (!r.ok || !r.raw) return null;
  try { return validate(JSON.parse(r.raw)); } catch { return null; }
}
/** Raw text of a damaged save that was set aside (for "download backup"). */
export function corruptBackup(): string | null { const r = readKey(CORRUPT_KEY); return r.ok ? r.raw : null; }
export function clearCorruptBackup(): void { try { localStorage.removeItem(CORRUPT_KEY); } catch { /* nothing to clear */ } }

/** Game opened from a `#g=` link (never stored as the draft). */
export function loadLinkGame(): { game: GameConfig | null; notice?: LoadNotice } {
  const hash = typeof window !== 'undefined' ? window.location.hash : '';
  if (!hash.startsWith('#g=')) return { game: null };
  const payload = splitHash(hash).game; // a challenge link also carries results after `&r=`
  const r: DecodeResult = /^[A-Za-z0-9\-_.]+$/.test(payload) ? decodeConfigDetailed(payload) : { ok: false, reason: 'corrupt' };
  if (r.ok) return { game: r.config };
  return { game: null, notice: r.reason === 'corrupt' ? 'link-corrupt' : 'link-invalid' };
}

/* ---- play sessions: progress per game id ---- */
export interface StageCarry { points: number; hintsUsed: number; seconds: number; attempts: number; /** v12 */ mistakes?: number; freeHints?: number }
export interface SessionState {
  v: 1;
  gameId: string;
  results: { type: StageType; score: number; seconds: number; hintsUsed: number }[];
  inventory: string[];
  takenPickups: string[];
  itemNotes: Record<string, string>;
  /** unfinished stages: penalties, used hints and time carry over when the player leaves and returns (QA-08) */
  carry: Partial<Record<StageType, StageCarry>>;
  /** wall-clock seconds spent in the game while the tab was visible */
  playSeconds: number;
  finished: boolean;
  prefer2D: boolean;
  /** v12: coins, streaks, stars, boxes (absent in older sessions) */
  show?: ShowState;
  updatedAt: number;
}

export function loadSession(id: string): SessionState | null {
  const r = readKey(SESSION_PREFIX + id);
  if (!r.ok || !r.raw) return null;
  try {
    const s = JSON.parse(r.raw) as SessionState;
    if (!s || s.v !== 1 || s.gameId !== id || !Array.isArray(s.results) || !Array.isArray(s.inventory) || !Array.isArray(s.takenPickups)) return null;
    return { ...s, carry: s.carry ?? {}, itemNotes: s.itemNotes ?? {}, playSeconds: Number(s.playSeconds) || 0, finished: !!s.finished, prefer2D: !!s.prefer2D };
  } catch (err) { console.warn('[EscapeMe] session is not valid JSON', err); return null; }
}
export function saveSession(s: SessionState): SaveResult {
  const res = writeKey(SESSION_PREFIX + s.gameId, { ...s, updatedAt: Date.now() });
  if (res.ok) {
    try {
      const idx = (JSON.parse(localStorage.getItem(SESSION_INDEX_KEY) || '[]') as string[]).filter((x) => x !== s.gameId);
      idx.unshift(s.gameId);
      idx.splice(MAX_SESSIONS).forEach((old) => localStorage.removeItem(SESSION_PREFIX + old));
      localStorage.setItem(SESSION_INDEX_KEY, JSON.stringify(idx));
    } catch { /* the index only prunes old sessions */ }
  }
  return res;
}
export function clearSession(id: string): void { try { localStorage.removeItem(SESSION_PREFIX + id); } catch { /* nothing stored */ } }

/** True when the game carries a voice recording (kept out of share links — see stripHeavy). */
export function hasRecording(c: GameConfig): boolean {
  return !!(c.contents['inspiration-message'] as { audioDataUrl?: string } | undefined)?.audioDataUrl;
}

/** Deep clone with heavy fields removed (recorded audio) — use before building share links so URLs stay small. */
export function stripHeavy(c: GameConfig): GameConfig {
  const copy = clone(c);
  const insp = copy.contents['inspiration-message'] as { audioDataUrl?: string } | undefined;
  if (insp) delete insp.audioDataUrl;
  return copy;
}

export function exportJSON(c: GameConfig): string { return JSON.stringify(c, null, 2); }

/** Import for PLAY / as the new draft: strict, with the list of problems when refused. Never touches storage. */
export function parseImportedDetailed(text: string): ParseResult {
  let raw: unknown;
  try { raw = JSON.parse(text); }
  catch (err) { console.warn('[EscapeMe] import is not valid JSON', err); return { ok: false, issues: [{ path: '', message: 'הקובץ אינו JSON תקין.', step: 0 }] }; }
  return parseGame(raw);
}
export function parseImported(text: string): GameConfig | null {
  const r = parseImportedDetailed(text);
  return r.ok ? r.config : null;
}

/* ---- the director's autosave waits 600 ms; whoever reads the draft first asks for the waiting write ---- */
let draftFlush: (() => void) | null = null;
export const setDraftFlush = (f: (() => void) | null): void => { draftFlush = f; };
export const flushDraft = (): void => { draftFlush?.(); };
