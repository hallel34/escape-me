/**
 * v10 — one shared readiness check (QA-03/04/16).
 *
 * A DRAFT may be incomplete (0–5 stages, empty name, half-written puzzles) and is
 * always saved. A PLAYABLE game must pass `checkReadiness` with no errors: it gates
 * play, share and import-to-play — never the saving of a draft.
 * Every issue carries a field path, the wizard step that fixes it and (when relevant)
 * the stage, so the director can jump straight to the problem.
 */
import type { GameConfig, StageType, WorldConfig } from './types';
import { STAGE_ORDER_ALL } from './types';
import { ROOM_MAP } from './world/catalog';

export interface Issue {
  /** Machine path, e.g. `contents.life-order.stations` or `world.finalTarget.requiresItem`. */
  path: string;
  /** Hebrew, user-facing. */
  message: string;
  /** Wizard step index that fixes it: 0 details, 1 stages, 2 placement, 3 content, 4 share. */
  step: 0 | 1 | 2 | 3 | 4;
  stage?: StageType;
}
export interface Readiness { errors: Issue[]; warnings: Issue[] }

export const MIN_RIDDLE_OPTIONS = 2;
export const CODE_MIN = 3;
export const CODE_MAX = 6;

const isStr = (v: unknown): v is string => typeof v === 'string';
const filled = (v: unknown): v is string => isStr(v) && v.trim() !== '';
const strList = (v: unknown): string[] | null => (Array.isArray(v) && v.every(isStr) ? (v as string[]) : null);
const nonEmptyCount = (v: unknown): number => (strList(v) ?? []).filter((s) => s.trim() !== '').length;
const pairList = (v: unknown): { label: string; emoji: string }[] | null =>
  Array.isArray(v) && v.every((p) => p && typeof p === 'object' && isStr((p as { label: unknown }).label) && isStr((p as { emoji: unknown }).emoji))
    ? (v as { label: string; emoji: string }[]) : null;
const filledPairs = (v: unknown): number => (pairList(v) ?? []).filter((p) => p.label.trim() !== '').length;

type Rec = Record<string, unknown>;
type Check = (c: Rec, err: (field: string, msg: string) => void) => void;

/** Structural + minimum-content rules for each of the 11 stage types. */
const CONTENT_CHECKS: Record<StageType, Check> = {
  'life-order': (c, err) => {
    if (!pairList(c.stations)) err('stations', 'רשימת התחנות חסרה או פגומה.');
    else if (filledPairs(c.stations) < 3) err('stations', 'צריך לפחות 3 תחנות עם טקסט.');
  },
  'mirror-text': (c, err) => {
    if (!filled(c.cardText)) err('cardText', 'חסר הטקסט שמופיע במראה.');
    if (!filled(c.question)) err('question', 'חסרה השאלה.');
    if (!strList(c.keywords)) err('keywords', 'רשימת מילות המפתח חסרה או פגומה.');
    else if (nonEmptyCount(c.keywords) < 1) err('keywords', 'צריך לפחות מילת מפתח אחת.');
    if (!isStr(c.sourceTitle)) err('sourceTitle', 'שדה המקור פגום.');
  },
  'photo-puzzle': (c, err) => {
    if (!filled(c.imageUrl)) err('imageUrl', 'חסרה תמונה לפאזל.');
    if (!isStr(c.caption)) err('caption', 'שדה הכיתוב פגום.');
    if (!isStr(c.targetColor) || !/^#[0-9a-f]{6}$/i.test(c.targetColor)) err('targetColor', 'צבע המשימה אינו צבע תקין.');
    if (!filled(c.targetColorName)) err('targetColorName', 'חסר שם הצבע.');
  },
  'target-shooting': (c, err) => {
    if (!filled(c.question)) err('question', 'חסרה השאלה.');
    if (!strList(c.correct) || nonEmptyCount(c.correct) < 1) err('correct', 'צריך לפחות מטרה נכונה אחת.');
    if (!strList(c.wrong) || nonEmptyCount(c.wrong) < 1) err('wrong', 'צריך לפחות מטרה שגויה אחת.');
  },
  'family-tree': (c, err) => {
    const slots = c.slots;
    const ok = Array.isArray(slots) && slots.every((s) => s && typeof s === 'object'
      && isStr((s as Rec).id) && isStr((s as Rec).role) && isStr((s as Rec).name) && [0, 1, 2].includes((s as Rec).gen as number));
    if (!ok) err('slots', 'רשימת בני המשפחה חסרה או פגומה.');
    else {
      const list = slots as { id: string; role: string; name: string }[];
      if (list.filter((s) => filled(s.name)).length < 2) err('slots', 'צריך לפחות 2 בני משפחה עם שם.');
      // V10-03: EVERY place needs a name — a nameless place can never be filled, so the stage could not be finished.
      list.forEach((s, i) => {
        if (filled(s.name)) return;
        err('slots', filled(s.role)
          ? `בעץ המשפחה חסר שם ל"${s.role.trim()}" (מקום ${i + 1}) — כתבו שם או הסירו את המקום.`
          : `בעץ המשפחה חסר שם למקום ${i + 1} (גם התפקיד ריק) — כתבו שם או הסירו את המקום.`);
      });
      // Ids come from the editor (`slot<timestamp>`); a repeat can only arrive from a hand-edited / merged file.
      const firstAt = new Map<string, number>();
      list.forEach((s, i) => {
        const first = firstAt.get(s.id);
        if (first === undefined) { firstAt.set(s.id, i); return; }
        err('slots', `בעץ המשפחה מקום ${first + 1} ומקום ${i + 1} נושאים אותו מזהה פנימי ("${s.id}") — הסירו אחד מהם והוסיפו אותו מחדש.`);
      });
      // Two relatives with the SAME name are allowed (V10-02): the game gives each its own chip.
      // A decoy equal to a real name is allowed too: the game simply does not show it as a decoy.
    }
    if (!strList(c.decoys)) err('decoys', 'רשימת השמות המטעים פגומה.');
  },
  'events-calendar': (c, err) => {
    if (!strList(c.trueEvents) || nonEmptyCount(c.trueEvents) < 1) err('trueEvents', 'צריך לפחות אירוע אמיתי אחד.');
    if (!strList(c.decoyEvents) || nonEmptyCount(c.decoyEvents) < 1) err('decoyEvents', 'צריך לפחות אירוע מטעה אחד.');
  },
  'hobbies-runner': (c, err) => {
    if (!pairList(c.correct) || filledPairs(c.correct) < 1) err('correct', 'צריך לפחות תחביב אמיתי אחד.');
    if (!pairList(c.wrong) || filledPairs(c.wrong) < 1) err('wrong', 'צריך לפחות תחביב מטעה אחד.');
  },
  'flashlight-objects': (c, err) => {
    if (!pairList(c.correct) || filledPairs(c.correct) < 1) err('correct', 'צריך לפחות חפץ נכון אחד.');
    if (!pairList(c.decoys) || filledPairs(c.decoys) < 1) err('decoys', 'צריך לפחות חפץ מטעה אחד.');
  },
  'inspiration-message': (c, err) => {
    if (!filled(c.storyText)) err('storyText', 'חסר טקסט הסיפור.');
    if (!filled(c.question)) err('question', 'חסרה השאלה.');
    if (!isStr(c.speakerName)) err('speakerName', 'שדה שם הדובר/ת פגום.');
    const opts = strList(c.options);
    if (!opts) err('options', 'רשימת התשובות חסרה או פגומה.');
    else if (nonEmptyCount(opts) < 2) err('options', 'צריך לפחות 2 תשובות.');
    else if (typeof c.correctIndex !== 'number' || !filled(opts[c.correctIndex])) err('correctIndex', 'התשובה הנכונה אינה מצביעה על תשובה קיימת.');
  },
  'compass-facts': (c, err) => {
    const facts = c.facts;
    const ok = Array.isArray(facts) && facts.every((f) => f && typeof f === 'object' && isStr((f as Rec).text)
      && Number.isFinite((f as Rec).number) && typeof (f as Rec).isTrue === 'boolean' && Number.isFinite((f as Rec).bearing));
    if (!ok) { err('facts', 'רשימת העובדות חסרה או פגומה.'); return; }
    const list = facts as { text: string; isTrue: boolean; bearing: number }[];
    if (list.length < 2) err('facts', 'צריך לפחות 2 עובדות.');
    if (!list.some((f) => f.isTrue)) err('facts', 'צריך לפחות עובדה נכונה אחת.');
    if (list.some((f) => f.bearing < 0 || f.bearing >= 360)) err('facts', 'כיוון במעלות חייב להיות בין 0 ל־359.');
  },
  'values-card': (c, err) => {
    if (!filled(c.storyText)) err('storyText', 'חסר טקסט הסיפור.');
    if (!filled(c.answerWord)) err('answerWord', 'חסרה מילת התשובה.');
    const cards = c.cards;
    const ok = Array.isArray(cards) && cards.every((k) => k && typeof k === 'object' && isStr((k as Rec).statement) && typeof (k as Rec).isCorrect === 'boolean');
    if (!ok) { err('cards', 'רשימת הקלפים חסרה או פגומה.'); return; }
    const list = cards as { statement: string; isCorrect: boolean }[];
    if (list.filter((k) => k.statement.trim()).length < 2) err('cards', 'צריך לפחות 2 קלפים עם טקסט.');
    if (!list.some((k) => k.isCorrect && k.statement.trim())) err('cards', 'צריך קלף נכון אחד לפחות.');
  },
};

/** Problems in the content of one stage type (empty = renderable and complete). */
export function contentIssues(type: StageType, raw: unknown): Issue[] {
  const out: Issue[] = [];
  const base = `contents.${type}`;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return [{ path: base, message: 'תוכן השלב חסר.', step: 3, stage: type }];
  }
  const c = raw as Rec;
  const err = (field: string, message: string) => out.push({ path: `${base}.${field}`, message, step: 3, stage: type });
  if (!isStr(c.instructions)) err('instructions', 'שדה ההוראות חסר.');
  if (!strList(c.hints)) err('hints', 'רשימת הרמזים חסרה או פגומה.');
  if (!isStr(c.answerText)) err('answerText', 'שדה התשובה לסוף השלב חסר.');
  CONTENT_CHECKS[type](c, err);
  return out;
}

export interface SpotUse { key: string; room: string; hotspot: string; owner: string; kind: 'stage' | 'pickup' | 'final'; id: string }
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

/** Groups of 2+ things on the same object: stage+stage, stage+item, stage+final, item+item, item+final. */
export function findSpotConflicts(world: WorldConfig, stageOrder: StageType[]): SpotUse[][] {
  const by = new Map<string, SpotUse[]>();
  spotUses(world, stageOrder).forEach((u) => { by.set(u.key, [...(by.get(u.key) ?? []), u]); });
  return [...by.values()].filter((g) => g.length > 1);
}

/** Items the player can actually obtain: hidden pickups + rewards of the selected stages. */
export function obtainableItems(world: WorldConfig, stageOrder: StageType[]): Set<string> {
  const s = new Set<string>(world.pickups.map((p) => p.itemId));
  stageOrder.forEach((t) => { const g = world.placements[t]?.givesItem; if (g) s.add(g); });
  return s;
}

/** Plain name without the demo suffix, for display and `{שם}` substitution. */
const DEMO_SUFFIX = /[\s\u00a0\u200f\u200e]*[(（[][\s\u00a0]*דוגמ[הא][\s\u00a0]*[)）\]][\s\u00a0\u200f\u200e]*$/;
export const displayName = (name: string): string => {
  let out = String(name ?? '').trim();
  for (let i = 0; i < 3 && DEMO_SUFFIX.test(out); i++) out = out.replace(DEMO_SUFFIX, '').trim(); // "נועה (דוגמה) (דוגמה)" too
  return out;
};
/** Does the name still carry the "(דוגמה)" template marker? */
export const hasDemoMarker = (name: string): boolean => DEMO_SUFFIX.test(String(name ?? '').trim());
export const NAME_VAR = '{שם}';
/** Replace the `{שם}` variable in system / template text. Free text is never rewritten blindly. */
export const fillVars = (text: string, celebrantName: string): string => text.split(NAME_VAR).join(displayName(celebrantName) || '…');

const DEMO_NAME = 'נועה';

/**
 * Is this game ready to be PLAYED / SHARED? `errors` block, `warnings` inform.
 * Never use this to refuse saving a draft.
 */
export function checkReadiness(c: GameConfig): Readiness {
  const errors: Issue[] = []; const warnings: Issue[] = [];
  const name = (c.celebrantName ?? '').trim();
  if (!name) errors.push({ path: 'celebrantName', message: 'חסר שם לכלת בת המצווה.', step: 0 });
  const order = Array.isArray(c.stageOrder) ? c.stageOrder : [];
  if (order.length !== 5) errors.push({ path: 'stageOrder', message: `יש לבחור בדיוק 5 שלבים (נבחרו ${order.length}).`, step: 1 });
  if (new Set(order).size !== order.length) errors.push({ path: 'stageOrder', message: 'אותו מיני־משחק נבחר פעמיים — כל שלב חייב להיות מסוג אחר.', step: 1 });
  if (order.some((t) => !STAGE_ORDER_ALL.includes(t))) errors.push({ path: 'stageOrder', message: 'נבחר סוג שלב לא מוכר.', step: 1 });

  const world = c.world;
  order.forEach((t, i) => {
    if (!STAGE_ORDER_ALL.includes(t)) return;
    const placement = world?.placements[t];
    // an in-room stage is played as its in-room puzzle; the overlay content is not shown and must not block
    if (placement?.mode !== 'inroom') {
      contentIssues(t, c.contents?.[t]).forEach((is) => errors.push({ ...is, message: `שלב ${i + 1}: ${is.message}` }));
    } else {
      const base = contentIssues(t, c.contents?.[t]).filter((is) => /\.(instructions|hints|answerText)$/.test(is.path) || is.path === `contents.${t}`);
      base.forEach((is) => errors.push({ ...is, message: `שלב ${i + 1}: ${is.message}` }));
    }
  });

  if (!world) { errors.push({ path: 'world', message: 'חסרה הגדרת הבית.', step: 2 }); return { errors, warnings }; }
  if (!world.goal.trim()) errors.push({ path: 'world.goal', message: 'חסרה מטרת המשחק.', step: 2 });

  findSpotConflicts(world, order).forEach((g) => {
    const room = ROOM_MAP[g[0].room as keyof typeof ROOM_MAP]; const hs = room?.hotspots.find((h) => h.id === g[0].hotspot);
    errors.push({
      path: `world.spots.${g[0].key}`, step: 2, stage: g.find((u) => u.kind === 'stage')?.id as StageType | undefined,
      message: `התנגשות: ${g.map((u) => u.owner).join(' + ')} יושבים על אותו חפץ (${room?.label ?? g[0].room} · ${hs?.label ?? g[0].hotspot}).`,
    });
  });

  order.forEach((t, i) => {
    const p = world.placements[t];
    if (!p) { errors.push({ path: `world.placements.${t}`, message: `שלב ${i + 1}: לא נבחר מיקום בבית.`, step: 2, stage: t }); return; }
    if (!ROOM_MAP[p.room]?.hotspots.some((h) => h.id === p.hotspot)) errors.push({ path: `world.placements.${t}.hotspot`, message: `שלב ${i + 1}: החפץ שנבחר לא קיים בחדר.`, step: 2, stage: t });
    if (p.givesItem && !world.items[p.givesItem]) errors.push({ path: `world.placements.${t}.givesItem`, message: `שלב ${i + 1}: הפריט שמקבלים בסיום אינו מוגדר.`, step: 2, stage: t });
    if (p.mode !== 'inroom') return;
    const ir = p.inRoom;
    if (!ir) { errors.push({ path: `world.placements.${t}.inRoom`, message: `שלב ${i + 1}: לא הוגדרה חידה בחדר.`, step: 2, stage: t }); return; }
    if (!ir.prompt.trim()) errors.push({ path: `world.placements.${t}.inRoom.prompt`, message: `שלב ${i + 1}: חסר טקסט החידה.`, step: 2, stage: t });
    if (ir.kind === 'riddle') {
      const opts = (ir.options ?? []).map((o) => o.trim());
      if (opts.filter((o) => o).length < MIN_RIDDLE_OPTIONS) errors.push({ path: `world.placements.${t}.inRoom.options`, message: `שלב ${i + 1}: חידת שאלה צריכה לפחות ${MIN_RIDDLE_OPTIONS} אפשרויות מלאות.`, step: 2, stage: t });
      else if (!opts[ir.correctIndex ?? 0]) errors.push({ path: `world.placements.${t}.inRoom.correctIndex`, message: `שלב ${i + 1}: התשובה הנכונה מצביעה על אפשרות ריקה.`, step: 2, stage: t });
    }
    if (ir.kind === 'code') {
      const code = ir.code ?? '';
      if (!/^\d+$/.test(code) || code.length < CODE_MIN || code.length > CODE_MAX) errors.push({ path: `world.placements.${t}.inRoom.code`, message: `שלב ${i + 1}: הקוד צריך להיות ${CODE_MIN}–${CODE_MAX} ספרות (כרגע ${code.length}).`, step: 2, stage: t });
    }
  });

  world.pickups.forEach((pk, i) => {
    if (!world.items[pk.itemId]) errors.push({ path: `world.pickups.${i}.itemId`, message: `פריט נסתר ${i + 1}: הפריט אינו מוגדר.`, step: 2 });
  });

  // solvability of the win condition (QA-04)
  const ft = world.finalTarget;
  if (ft.requiresItem) {
    const item = world.items[ft.requiresItem];
    if (!obtainableItems(world, order).has(ft.requiresItem)) {
      errors.push({
        path: 'world.finalTarget.requiresItem', step: 2,
        message: `היעד הסופי דורש את "${item ? `${item.emoji} ${item.label}` : ft.requiresItem}", אבל אף שלב או פריט נסתר לא נותן אותו — אי אפשר יהיה לנצח.`,
      });
    }
  }
  if (!ft.label.trim()) errors.push({ path: 'world.finalTarget.label', message: 'חסר שם ליעד הסופי.', step: 2 });

  // "solvable" is not "personal": demo text left behind is only a warning
  const demoMarker = hasDemoMarker(name);
  if (demoMarker) {
    warnings.push({ path: 'celebrantName', step: 0, message: `שם החוגגת עדיין "${name}" — זה שם הדוגמה. כתבו את השם האמיתי לפני ששולחים.` });
  }
  // a name still carrying the "(דוגמה)" marker means the whole template is untouched: warn about its text as well
  if (name && (demoMarker || displayName(name) !== DEMO_NAME)) {
    const texts: { path: string; text: string; stage?: StageType; step: 2 | 3 }[] = [{ path: 'world.goal', text: world.goal, step: 2 }];
    order.forEach((t) => {
      const p = world.placements[t];
      if (p?.mode === 'inroom' && p.inRoom) texts.push({ path: `world.placements.${t}.inRoom`, text: JSON.stringify(p.inRoom), stage: t, step: 2 });
      else texts.push({ path: `contents.${t}`, text: JSON.stringify(c.contents?.[t] ?? {}), stage: t, step: 3 });
    });
    world.pickups.forEach((pk, i) => texts.push({ path: `world.pickups.${i}.foundText`, text: pk.foundText, step: 2 }));
    texts.filter((x) => x.text.includes(DEMO_NAME)).forEach((x) => {
      const idx = x.stage ? order.indexOf(x.stage) + 1 : 0;
      warnings.push({ path: x.path, step: x.step, stage: x.stage, message: `${idx ? `שלב ${idx}` : x.path === 'world.goal' ? 'מטרת המשחק' : 'פריט נסתר'}: נשאר תוכן דוגמה על "${DEMO_NAME}" — ${displayName(name) === DEMO_NAME ? 'כדאי להחליף בפרטי החוגגת האמיתית' : `כדאי להחליף בפרטים של ${displayName(name)}`}.` });
    });
  }
  return { errors, warnings };
}

export type StageStatus = 'bad' | 'demo' | 'ok';
/**
 * One verdict per stage for BOTH the content screen (step 4) and the finish screen (step 5):
 * `bad` = a content error, `demo` = still holds demo text (any screen's warning), else `ok`.
 */
export function stageStatus(r: Readiness, t: StageType): { status: StageStatus; errors: Issue[]; warnings: Issue[] } {
  const errors = r.errors.filter((e) => e.stage === t && e.step === 3);
  const warnings = r.warnings.filter((w) => w.stage === t);
  return { status: errors.length ? 'bad' : warnings.length ? 'demo' : 'ok', errors, warnings };
}

/** Fill `{שם}` in every string of a value (content / world objects). Only the explicit variable is touched. */
export function deepFill<T>(value: T, celebrantName: string): T {
  if (typeof value === 'string') return (value.includes(NAME_VAR) ? fillVars(value, celebrantName) : value) as unknown as T;
  if (Array.isArray(value)) return value.map((v) => deepFill(v, celebrantName)) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = k === 'imageUrl' || k === 'audioDataUrl' ? v : deepFill(v, celebrantName);
    return out as T;
  }
  return value;
}
