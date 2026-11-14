import type { GameConfig, InRoomPuzzle, RoomId, StagePlacement, StageType, WorldConfig, WorldPickup } from './types';
import { STAGE_ORDER_ALL } from './types';
import { DEMO_CONFIG } from './demo';
import { deflateSync, inflateSync } from 'fflate';
import { PRESET_ITEMS, ROOM_MAP, ROOMS } from './world/catalog';

const ROOM_IDS = Object.keys(ROOM_MAP) as RoomId[];

/** Sensible default placements so any pre-v5 game still plays in the house. */
const DEFAULT_SPOTS: { room: RoomId; hotspot: string }[] = [
  { room: 'living', hotspot: 'tv' },
  { room: 'bedroom1', hotspot: 'desk' },
  { room: 'living', hotspot: 'bookshelf' },
  { room: 'kitchen', hotspot: 'fridge' },
  { room: 'hallway', hotspot: 'picture' },
];

export function defaultWorld(celebrantName: string, stageOrder: StageType[]): WorldConfig {
  const placements: WorldConfig['placements'] = {};
  stageOrder.forEach((t, i) => {
    const spot = DEFAULT_SPOTS[i % DEFAULT_SPOTS.length];
    placements[t] = { room: spot.room, hotspot: spot.hotspot, mode: 'overlay' };
  });
  return {
    goal: `המתנה של ${celebrantName} נעולה ומחכה איפשהו בבית! פתרו את כל החידות, אספו את הפריטים בדרך — ופתחו את היעד הסופי.`,
    placements,
    pickups: [],
    items: { ...PRESET_ITEMS },
    finalTarget: { room: 'bedroom2', hotspot: 'safe', label: 'הכספת עם המתנה', requiresAllStages: true },
  };
}

/** A riddle needs at least this many non-empty answers to be playable. */
export const MIN_RIDDLE_OPTIONS = 2;
export const CODE_MIN = 3;
export const CODE_MAX = 6;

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

/* ------------------------------------------------------------------ */
/* Hotspot uniqueness: one (room, hotspot) holds at most ONE thing —   */
/* a stage, a hidden item or the final target. Two on the same object  */
/* compete for the same prompt and can soft-lock the game.             */
/* ------------------------------------------------------------------ */
export interface SpotUse { key: string; room: RoomId; hotspot: string; owner: string; kind: 'stage' | 'pickup' | 'final'; id: string }
export const spotKey = (room: string, hotspot: string): string => `${room}:${hotspot}`;

export function spotUses(world: WorldConfig, stageOrder: StageType[]): SpotUse[] {
  const uses: SpotUse[] = [];
  stageOrder.forEach((t, i) => {
    const p = world.placements[t];
    if (p) uses.push({ key: spotKey(p.room, p.hotspot), room: p.room, hotspot: p.hotspot, owner: `שלב ${i + 1}`, kind: 'stage', id: t });
  });
  world.pickups.forEach((pk, i) => uses.push({ key: spotKey(pk.room, pk.hotspot), room: pk.room, hotspot: pk.hotspot, owner: `פריט נסתר ${i + 1}`, kind: 'pickup', id: pk.id }));
  const ft = world.finalTarget;
  uses.push({ key: spotKey(ft.room, ft.hotspot), room: ft.room, hotspot: ft.hotspot, owner: 'היעד הסופי', kind: 'final', id: 'final' });
  return uses;
}

/** Groups of 2+ things placed on the same object. Empty array = valid. */
export function findSpotConflicts(world: WorldConfig, stageOrder: StageType[]): SpotUse[][] {
  const by = new Map<string, SpotUse[]>();
  spotUses(world, stageOrder).forEach((u) => { by.set(u.key, [...(by.get(u.key) ?? []), u]); });
  return [...by.values()].filter((g) => g.length > 1);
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

/** Everything that must be fixed before a game may be saved / exported / shared. Hebrew, user-facing. */
export function configProblems(c: GameConfig): string[] {
  const out: string[] = [];
  if (!c.celebrantName.trim()) out.push('חסר שם לכלת בת המצווה.');
  if (c.stageOrder.length !== 5) out.push(`יש לבחור בדיוק 5 שלבים (נבחרו ${c.stageOrder.length}).`);
  if (new Set(c.stageOrder).size !== c.stageOrder.length) out.push('אותו מיני־משחק נבחר פעמיים — כל שלב חייב להיות מסוג אחר.');
  const world = c.world;
  if (!world) return out;
  findSpotConflicts(world, c.stageOrder).forEach((g) => {
    const room = ROOM_MAP[g[0].room]; const hs = room.hotspots.find((h) => h.id === g[0].hotspot);
    out.push(`התנגשות: ${g.map((u) => u.owner).join(' + ')} יושבים על אותו חפץ (${room.label} · ${hs?.label ?? g[0].hotspot}).`);
  });
  c.stageOrder.forEach((t, i) => {
    const p = world.placements[t];
    if (!p || p.mode !== 'inroom' || !p.inRoom) return;
    const ir = p.inRoom;
    if (ir.kind === 'riddle') {
      const opts = (ir.options ?? []).map((o) => o.trim());
      if (opts.filter((o) => o).length < MIN_RIDDLE_OPTIONS) out.push(`שלב ${i + 1}: חידת שאלה צריכה לפחות ${MIN_RIDDLE_OPTIONS} אפשרויות מלאות.`);
      else if (!opts[ir.correctIndex ?? 0]) out.push(`שלב ${i + 1}: התשובה הנכונה מצביעה על אפשרות ריקה.`);
    }
    if (ir.kind === 'code') {
      const n = (ir.code ?? '').length;
      if (n < CODE_MIN || n > CODE_MAX) out.push(`שלב ${i + 1}: הקוד צריך להיות באורך ${CODE_MIN}–${CODE_MAX} ספרות (כרגע ${n}).`);
    }
  });
  return out;
}

export const STORAGE_KEY = 'escapeme.config.v1';

function clone<T>(v: T): T { return JSON.parse(JSON.stringify(v)) as T; }

/* ------------------------------------------------------------------ */
/* Share link payload: `#g=z.<base64url(deflate(JSON))>` (v9).          */
/* Deflating matters because an embedded photo is base64 inside JSON —  */
/* plain base64-of-JSON (the v8 format, still readable) inflated a      */
/* 30 KB photo to ~55 KB of URL; deflate brings it back to ~41 KB.      */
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
export type DecodeResult = { ok: true; config: GameConfig } | { ok: false; reason: DecodeFailure };

/** Decode a `#g=` payload. `corrupt` = truncated / not decodable, `invalid` = decodes but is not a game. */
export function decodeConfigDetailed(s: string): DecodeResult {
  let parsed: unknown;
  try {
    const bytes = s.startsWith('z.') ? inflateSync(fromB64Url(s.slice(2))) : fromB64Url(s);
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch (err) {
    console.warn('[EscapeMe] share link could not be decoded', err);
    return { ok: false, reason: 'corrupt' };
  }
  const config = validate(parsed);
  return config ? { ok: true, config } : { ok: false, reason: 'invalid' };
}

export function decodeConfig(s: string): GameConfig | null {
  const r = decodeConfigDetailed(s);
  return r.ok ? r.config : null;
}

/** Same checks a loaded game gets (sanitised options, repaired collisions…). null = not a valid game. */
export function normalizeConfig(c: GameConfig): GameConfig | null {
  return validate(clone(c));
}

function validate(raw: unknown): GameConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.celebrantName !== 'string' || !r.celebrantName) return null;
  if (!Array.isArray(r.stageOrder) || r.stageOrder.length !== 5) return null;
  const known = new Set<string>(STAGE_ORDER_ALL);
  if (!r.stageOrder.every((t) => typeof t === 'string' && known.has(t))) return null;
  if (new Set(r.stageOrder).size !== r.stageOrder.length) return null; // the same mini-game twice
  if (!r.contents || typeof r.contents !== 'object') return null;
  const incoming = r.contents as Record<string, unknown>;
  const merged = clone(DEMO_CONFIG.contents) as unknown as Record<string, unknown>;
  for (const t of STAGE_ORDER_ALL) {
    if (incoming[t] && typeof incoming[t] === 'object') merged[t] = incoming[t];
  }
  const stageOrder = r.stageOrder as StageType[];
  return {
    celebrantName: r.celebrantName,
    showAnswers: typeof r.showAnswers === 'boolean' ? r.showAnswers : true,
    stageOrder,
    contents: merged as unknown as GameConfig['contents'],
    world: sanitizeWorld(r.world, r.celebrantName, stageOrder),
  };
}

/** Why the app fell back to something other than what the user asked for (shown as a Hebrew banner). */
export type LoadNotice = 'link-corrupt' | 'link-invalid' | 'saved-corrupt' | 'storage-unavailable';
export const LOAD_NOTICE_TEXT: Record<LoadNotice, string> = {
  'link-corrupt': 'הקישור למשחק פגום או נקטע בדרך (למשל בהעתקה או בוואטסאפ), ולכן לא ניתן לפתוח אותו. בקשו מהיוצר/ת לשלוח את הקישור שוב או קובץ JSON. בינתיים מוצג משחק הדוגמה.',
  'link-invalid': 'הקישור נפתח, אבל הוא לא מכיל משחק EscapeMe תקין. בקשו קישור חדש. בינתיים מוצג משחק הדוגמה.',
  'saved-corrupt': 'המשחק שנשמר בדפדפן הזה ניזוק ולא ניתן לטעון אותו. מוצג משחק הדוגמה — אם יש לכם קובץ JSON, אפשר לייבא אותו במצב הבמאי.',
  'storage-unavailable': 'הדפדפן חוסם שמירה מקומית (למשל גלישה פרטית), ולכן שינויים לא יישמרו במכשיר. כדאי לייצא קובץ JSON מהבמאי.',
};

export function loadConfig(): { config: GameConfig; source: 'hash' | 'local' | 'demo'; notice?: LoadNotice } {
  let notice: LoadNotice | undefined;
  const hash = typeof window !== 'undefined' ? window.location.hash : '';
  if (hash.startsWith('#g=')) {
    const payload = hash.slice(3);
    // anything outside the base64url alphabet means the link was mangled in transit
    const r: DecodeResult = /^[A-Za-z0-9\-_.]+$/.test(payload) ? decodeConfigDetailed(payload) : { ok: false, reason: 'corrupt' };
    if (r.ok) return { config: r.config, source: 'hash' };
    notice = r.reason === 'corrupt' ? 'link-corrupt' : 'link-invalid';
  }
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch (err) {
    console.warn('[EscapeMe] localStorage is not readable', err);
    notice = notice ?? 'storage-unavailable';
  }
  if (raw) {
    let c: GameConfig | null = null;
    try { c = validate(JSON.parse(raw)); } catch (err) { console.warn('[EscapeMe] saved game is not valid JSON', err); }
    // a broken LINK always lands on the demo, so the banner's promise matches what the player sees
    if (c && !notice) return { config: c, source: 'local' };
    if (!c) notice = notice ?? 'saved-corrupt';
  }
  return { config: clone(DEMO_CONFIG), source: 'demo', notice };
}

export type SaveResult = { ok: true } | { ok: false; reason: 'quota' | 'unavailable' };
export const SAVE_ERROR_TEXT: Record<'quota' | 'unavailable', string> = {
  quota: 'האחסון בדפדפן מלא — המשחק לא נשמר במכשיר. ייצאו קובץ JSON כדי לא לאבד את העבודה, או הקטינו מדיה (תמונה / הקלטה).',
  unavailable: 'הדפדפן חוסם שמירה מקומית (למשל גלישה פרטית) — המשחק לא נשמר במכשיר. ייצאו קובץ JSON כדי לשמור אותו.',
};

function isQuotaError(err: unknown): boolean {
  const e = err as { name?: string; code?: number } | null;
  return !!e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014);
}

/** Persist the game. NEVER silent: the caller must show SAVE_ERROR_TEXT[reason] when ok is false. */
export function saveConfig(c: GameConfig): SaveResult {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(c));
    return { ok: true };
  } catch (err) {
    console.warn('[EscapeMe] saving to localStorage failed', err);
    return { ok: false, reason: isQuotaError(err) ? 'quota' : 'unavailable' };
  }
}

/** True when the game carries a voice recording (kept out of share links — see stripHeavy). */
export function hasRecording(c: GameConfig): boolean {
  return !!(c.contents['inspiration-message'] as { audioDataUrl?: string } | undefined)?.audioDataUrl;
}

/** Deep clone with heavy fields removed (recorded audio) — use before building share links so URLs stay small. localStorage keeps the full config incl. audio. A missing audioDataUrl is always valid: validate() merges from DEMO_CONFIG and the field is optional. */
export function stripHeavy(c: GameConfig): GameConfig {
  const copy = clone(c);
  const insp = copy.contents['inspiration-message'] as { audioDataUrl?: string };
  delete insp.audioDataUrl;
  return copy;
}

export function exportJSON(c: GameConfig): string { return JSON.stringify(c, null, 2); }

export function parseImported(text: string): GameConfig | null {
  try { return validate(JSON.parse(text)); } catch (err) { console.warn('[EscapeMe] import is not valid JSON', err); return null; }
}
