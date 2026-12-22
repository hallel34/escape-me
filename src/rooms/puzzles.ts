/* ------------------------------------------------------------------ */
/* v13 escape rooms — puzzle generators. Pure and deterministic: the    */
/* same seed + level always gives the same, solvable puzzle (proved by  */
/* tests/rooms.test.ts over thousands of seeds). No DOM, no React.      */
/* ------------------------------------------------------------------ */
export type Kind = 'cipher' | 'order' | 'circuit' | 'vault' | 'melody' | 'scales' | 'word' | 'pattern';
export type Level = 1 | 2 | 3 | 4;
export type Skill = 'language' | 'logic' | 'space' | 'math' | 'memory';

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
type R = () => number;
const int = (r: R, lo: number, hi: number): number => lo + Math.floor(r() * (hi - lo + 1));
export function shuffle<T>(r: R, list: readonly T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const pick = <T,>(r: R, list: readonly T[]): T => list[Math.floor(r() * list.length)];

/** what a room lends its puzzles so they belong to the story */
export interface Theme { words: { w: string; clue: string }[]; items: string[] }

/* ---- Hebrew letters: final forms are the same letter, typed as the regular one ---- */
export const HEB = 'אבגדהוזחטיכלמנסעפצקרשת';
const FINALS: Record<string, string> = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };
export const plain = (w: string): string => [...w].map((c) => FINALS[c] ?? c).join('');
const wrap = (n: number): number => ((n % 22) + 22) % 22;
export const shiftLetter = (c: string, by: number): string => HEB[wrap(HEB.indexOf(c) + by)];

/* 1 — cipher wheel */
export interface Cipher { kind: 'cipher'; word: string; /** with final letters */ shown: string; clue: string; shift: number; cipher: string; step: number; key: string }
function cipher(r: R, level: Level, t: Theme): Cipher {
  const len = level === 1 ? [3, 4] : level === 2 ? [4, 5] : [4, 6];
  const pool = t.words.filter((x) => x.w.length >= len[0] && x.w.length <= len[1]);
  const { w, clue } = pick(r, pool.length ? pool : t.words); const word = plain(w);
  const shift = level === 1 ? int(r, 1, 4) : int(r, 3, 9);
  const step = level === 4 ? 1 : 0; // the hardest wheel moves on by one letter after every letter
  const enc = [...word].map((c, i) => shiftLetter(c, shift + i * step)).join('');
  const a = pick(r, [...HEB].slice(0, 22 - shift - 6));
  const b = int(r, 4, 9);
  const key = level <= 2 ? `כוונו את הגלגל כך שמול האות ${shiftLetter(a, shift)} שבחוץ תעמוד האות ${a} שבפנים.`
    : `הזיזו את הגלגל קדימה. מספר הצעדים: ${shift + b} פחות ${b}.${step ? ' אחרי כל אות, סובבו עוד צעד אחד.' : ''}`;
  return { kind: 'cipher', word, shown: w, clue, shift, cipher: enc, step, key };
}

/* 2 — put in order by clues */
export type Clue =
  | { t: 'at'; a: number; p: number } | { t: 'notEnd'; a: number } | { t: 'next'; a: number; b: number } | { t: 'before'; a: number; b: number }
  | { t: 'apart'; a: number; b: number } | { t: 'gap'; a: number; b: number };
export interface Order { kind: 'order'; items: string[]; solution: number[]; clues: Clue[] }
/** `row` = item index at every place, first place first */
export function clueHolds(c: Clue, row: number[]): boolean {
  const at = (x: number) => row.indexOf(x); const n = row.length;
  switch (c.t) {
    case 'at': return row[c.p] === c.a;
    case 'notEnd': return at(c.a) > 0 && at(c.a) < n - 1;
    case 'next': return at(c.b) - at(c.a) === 1;
    case 'before': return at(c.a) < at(c.b);
    case 'apart': return Math.abs(at(c.a) - at(c.b)) > 1;
    case 'gap': return Math.abs(at(c.a) - at(c.b)) === 2;
  }
}
const PLACE = ['הראשון', 'השני', 'השלישי', 'הרביעי', 'החמישי'];
export function clueText(c: Clue, items: string[]): string {
  const a = `ה${items[c.a]}`; const b = 'b' in c ? `ה${items[c.b]}` : '';
  switch (c.t) {
    case 'at': return `${a} נמצא במקום ${PLACE[c.p]}.`;
    case 'notEnd': return `${a} לא נמצא בקצה.`;
    case 'next': return `${b} בא מיד אחרי ${a}.`;
    case 'before': return `${a} נמצא איפשהו לפני ${b}.`;
    case 'apart': return `${a} ו${b} לא עומדים זה ליד זה.`;
    case 'gap': return `בין ${a} ובין ${b} עומד בדיוק חפץ אחד.`;
  }
}
export function permutations(n: number): number[][] {
  const out: number[][] = [];
  const go = (cur: number[], rest: number[]) => { if (!rest.length) { out.push(cur); return; } rest.forEach((x, i) => go([...cur, x], rest.filter((_, j) => j !== i))); };
  go([], Array.from({ length: n }, (_, i) => i));
  return out;
}
function order(r: R, level: Level, t: Theme): Order {
  const n = level === 1 ? 3 : level === 4 ? 5 : 4;
  const items = shuffle(r, t.items).slice(0, n);
  const solution = shuffle(r, items.map((_, i) => i));
  const all: Clue[] = [];
  for (let a = 0; a < n; a++) {
    if (level <= 2) all.push({ t: 'at', a, p: solution.indexOf(a) });
    all.push({ t: 'notEnd', a });
    for (let b = 0; b < n; b++) if (a !== b) { all.push({ t: 'next', a, b }, { t: 'before', a, b }); if (a < b) all.push({ t: 'apart', a, b }, { t: 'gap', a, b }); }
  }
  let left = permutations(n); const clues: Clue[] = [];
  let atUsed = 0;
  for (const c of shuffle(r, all.filter((x) => clueHolds(x, solution)))) {
    if (c.t === 'at' && atUsed) continue;
    const next = left.filter((p) => clueHolds(c, p));
    if (next.length === left.length) continue; // says nothing new
    if (c.t === 'at') atUsed++;
    clues.push(c); left = next;
    if (left.length === 1) break;
  }
  // drop clues that turned out to be unnecessary
  const perms = permutations(n);
  for (let i = clues.length - 1; i >= 0; i--) { const rest = clues.filter((_, j) => j !== i); if (perms.filter((p) => rest.every((c) => clueHolds(c, p))).length === 1) clues.splice(i, 1); }
  return { kind: 'order', items, solution, clues };
}

/* 3 — electric circuit: rotate the tiles until every lamp is lit. Bits: 1 up, 2 right, 4 down, 8 left */
export interface Circuit { kind: 'circuit'; w: number; h: number; tiles: number[]; source: number; lamps: number[]; solved: number[]; par: number }
export const turn = (m: number, times = 1): number => { let x = m; for (let i = 0; i < times % 4; i++) x = ((x << 1) | (x >> 3)) & 15; return x; };
const DIRS = [[0, -1, 1, 4], [1, 0, 2, 8], [0, 1, 4, 1], [-1, 0, 8, 2]] as const;
export function powered(w: number, h: number, tiles: number[], source: number): Set<number> {
  const on = new Set([source]); const q = [source];
  while (q.length) {
    const i = q.pop() as number; const x = i % w; const y = Math.floor(i / w);
    for (const [dx, dy, out, back] of DIRS) {
      const nx = x + dx; const ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx; if (!on.has(j) && tiles[i] & out && tiles[j] & back) { on.add(j); q.push(j); }
    }
  }
  return on;
}
const turnsTo = (from: number, to: number): number => { for (let k = 0; k < 4; k++) if (turn(from, k) === to) return k; return 0; };
function circuit(r: R, level: Level): Circuit {
  const w = [3, 4, 5, 5][level - 1]; const h = [4, 4, 5, 6][level - 1]; const want = [1, 2, 3, 4][level - 1];
  for (;;) {
    const solved = Array<number>(w * h).fill(0); const source = (h - 1) * w + Math.floor(w / 2);
    const seen = new Set([source]); const stack = [source];
    while (stack.length) {
      const i = stack[stack.length - 1]; const x = i % w; const y = Math.floor(i / w);
      const opts = DIRS.filter(([dx, dy]) => { const nx = x + dx; const ny = y + dy; return nx >= 0 && ny >= 0 && nx < w && ny < h && !seen.has(ny * w + nx); });
      if (!opts.length || (r() < 0.22 && stack.length > 1)) { if (!opts.length) { stack.pop(); continue; } stack.splice(Math.floor(r() * stack.length), 0, stack.pop() as number); }
      const top = stack[stack.length - 1]; if (top !== i) continue;
      const [dx, dy, out, back] = pick(r, opts); const j = (y + dy) * w + x + dx;
      solved[i] |= out; solved[j] |= back; seen.add(j); stack.push(j);
    }
    const leaves = solved.map((m, i) => ({ m, i })).filter(({ m, i }) => i !== source && [1, 2, 4, 8].includes(m)).map(({ i }) => i);
    if (leaves.length < want) continue;
    // the lamps furthest from the battery first
    const far = leaves.sort((a, b) => (Math.floor(a / w) - Math.floor(b / w)) || a - b);
    const lamps = far.slice(0, want);
    const tiles = solved.map((m) => (m === 15 ? m : turn(m, int(r, 0, 3))));
    if (lamps.every((l) => powered(w, h, tiles, source).has(l))) continue;
    const par = tiles.reduce((a, m, i) => a + turnsTo(m, solved[i]), 0);
    return { kind: 'circuit', w, h, tiles, source, lamps, solved, par };
  }
}

/* 4 — the vault: guess the code from feedback */
export interface Vault { kind: 'vault'; code: number[]; max: number; tries: number }
export function vaultFeedback(code: number[], guess: number[]): { exact: number; near: number } {
  const exact = guess.filter((g, i) => g === code[i]).length;
  return { exact, near: guess.filter((g) => code.includes(g)).length - exact };
}
function vault(r: R, level: Level): Vault {
  const len = level <= 2 ? 3 : 4; const max = [4, 6, 6, 8][level - 1];
  return { kind: 'vault', code: shuffle(r, Array.from({ length: max }, (_, i) => i + 1)).slice(0, len), max, tries: [8, 8, 9, 10][level - 1] };
}

/* 5 — the music box: remember and repeat */
export interface Melody { kind: 'melody'; bells: number; notes: number[]; start: number }
function melody(r: R, level: Level): Melody {
  const bells = [4, 4, 5, 6][level - 1]; const len = [4, 5, 6, 7][level - 1]; const notes: number[] = [];
  while (notes.length < len) { const n = int(r, 0, bells - 1); if (notes.length >= 2 && notes[notes.length - 1] === n && notes[notes.length - 2] === n) continue; notes.push(n); }
  return { kind: 'melody', bells, notes, start: level === 1 ? 2 : 3 };
}

/* 6 — balance: choose weights that sum exactly to the object */
export interface Scales { kind: 'scales'; weights: number[]; target: number; extra: number; answer: number[] }
function scales(r: R, level: Level): Scales {
  const n = [4, 5, 6, 7][level - 1]; const top = [9, 14, 22, 30][level - 1]; const take = [2, 2, 3, 4][level - 1];
  for (;;) {
    const weights = shuffle(r, Array.from({ length: top }, (_, i) => i + 1)).slice(0, n).sort((a, b) => a - b);
    const answer = shuffle(r, weights.map((_, i) => i)).slice(0, take).sort((a, b) => a - b);
    const need = answer.reduce((a, i) => a + weights[i], 0);
    let ways = 0; for (let m = 1; m < 1 << n; m++) { let s = 0; for (let i = 0; i < n; i++) if (m & (1 << i)) s += weights[i]; if (s === need) ways++; }
    if (ways !== 1) continue; // exactly one answer, so a hint is never misleading
    const extra = level === 4 ? int(r, 3, 9) : 0;
    return { kind: 'scales', weights, target: need - extra, extra, answer };
  }
}

/* 7 — scrambled word */
export interface Word { kind: 'word'; word: string; shown: string; clue: string; tiles: string[] }
function word(r: R, level: Level, t: Theme): Word {
  const len = level === 1 ? [3, 4] : level === 2 ? [4, 5] : [5, 7];
  const pool = t.words.filter((x) => x.w.length >= len[0] && x.w.length <= len[1]);
  const { w, clue } = pick(r, pool.length ? pool : t.words); const p = plain(w);
  const extra = shuffle(r, [...HEB].filter((c) => !p.includes(c))).slice(0, [0, 2, 2, 4][level - 1]);
  let tiles = shuffle(r, [...p, ...extra]);
  for (let i = 0; i < 9 && tiles.join('').includes(p); i++) tiles = shuffle(r, tiles);
  if (tiles.join('').includes(p)) tiles = [...tiles].reverse();
  return { kind: 'word', word: p, shown: w, clue, tiles };
}

/* 8 — what comes next */
export interface Glyph { shape: number; fill: number; count: number }
export interface PatternRound { row: Glyph[]; options: Glyph[]; answer: number; rule: string }
export interface Pattern { kind: 'pattern'; rounds: PatternRound[] }
const ATTR: (keyof Glyph)[] = ['shape', 'fill', 'count'];
const ATTR_NAME: Record<keyof Glyph, string> = { shape: 'הצורה', fill: 'המילוי', count: 'הכמות' };
function patternRound(r: R, vary: number): PatternRound {
  const chosen = new Set(shuffle(r, ATTR).slice(0, vary));
  const seq = {} as Record<keyof Glyph, number[]>;
  let third = false;
  for (const a of ATTR) {
    const vals = shuffle(r, a === 'count' ? [1, 2, 3, 4] : [0, 1, 2, 3]);
    if (!chosen.has(a)) { seq[a] = [vals[0]]; continue; }
    const period = !third || r() < 0.4 ? 3 : 2; third = true;
    seq[a] = vals.slice(0, period);
  }
  const at = (i: number): Glyph => ({ shape: seq.shape[i % seq.shape.length], fill: seq.fill[i % seq.fill.length], count: seq.count[i % seq.count.length] });
  const row = [0, 1, 2, 3, 4].map(at); const right = at(5);
  const key = (g: Glyph) => `${g.shape}.${g.fill}.${g.count}`; const opts = [right]; const used = new Set([key(right)]);
  const names = shuffle(r, ATTR); let k = 0;
  while (opts.length < 4) {
    const a = names[k++ % 3]; const g = { ...right };
    // a believable mistake first (another value from the row), then any other value
    const vals = shuffle(r, [...new Set([...seq[a], ...(a === 'count' ? [1, 2, 3, 4] : [0, 1, 2, 3])])]).filter((v) => v !== right[a]);
    g[a] = vals[0]; if (used.has(key(g))) continue; used.add(key(g)); opts.push(g);
  }
  const options = shuffle(r, opts);
  const rule = ATTR.map((a) => (chosen.has(a) ? `${ATTR_NAME[a]} חוזרת כל ${seq[a].length} צעדים`.replace('המילוי חוזרת', 'המילוי חוזר') : '')).filter(Boolean).join(', ');
  return { row, options, answer: options.indexOf(right), rule };
}
function pattern(r: R, level: Level): Pattern {
  const plan = [[1, 1, 1], [1, 2, 2], [2, 2, 3], [2, 3, 3]][level - 1];
  return { kind: 'pattern', rounds: plan.map((v) => patternRound(r, v)) };
}

export type Puzzle = Cipher | Order | Circuit | Vault | Melody | Scales | Word | Pattern;
export function makePuzzle(kind: Kind, level: Level, seed: number, theme: Theme): Puzzle {
  const r = rng(seed);
  switch (kind) {
    case 'cipher': return cipher(r, level, theme); case 'order': return order(r, level, theme); case 'circuit': return circuit(r, level); case 'vault': return vault(r, level);
    case 'melody': return melody(r, level); case 'scales': return scales(r, level); case 'word': return word(r, level, theme); case 'pattern': return pattern(r, level);
  }
}

/* ---- words around a puzzle ---- */
export interface KindInfo { title: string; skill: Skill; goal: string; how: string; learned: string }
export const KINDS: Record<Kind, KindInfo> = {
  cipher: { title: 'גלגל הצופן', skill: 'language', goal: 'פענחו את המילה הסודית', how: 'סובבו את הגלגל לפי המפתח. כל אות שבחוץ מתורגמת לאות שמולה בפנים.', learned: 'זה צופן קיסר: כל אות זזה מספר קבוע של צעדים. יוליוס קיסר השתמש בו לפני יותר מ־2,000 שנה.' },
  order: { title: 'הסדר הנכון', skill: 'logic', goal: 'סדרו את החפצים לפי הרמזים', how: 'לחצו על חפץ ואז על מקום. המקום הראשון הוא הימני ביותר.', learned: 'פסילת אפשרויות: כל רמז מוחק סידורים שלא מתאימים, עד שנשאר רק אחד.' },
  circuit: { title: 'לוח החשמל', skill: 'space', goal: 'העבירו זרם מהסוללה לכל הנורות', how: 'לחיצה על אריח מסובבת אותו. חוט מואר מחובר לסוללה.', learned: 'זרם זורם רק במעגל רציף. מספיק נתק אחד, והנורה נכבית.' },
  vault: { title: 'הכספת', skill: 'logic', goal: 'גלו את הקוד לפי התגובות של הכספת', how: 'כל ספרה מופיעה פעם אחת לכל היותר. אחרי כל ניסיון תדעו כמה ספרות נכונות.', learned: 'ניסוי מתוכנן: משנים דבר אחד בכל פעם, וכך יודעים מה גרם לתוצאה.' },
  melody: { title: 'תיבת הנגינה', skill: 'memory', goal: 'חזרו על המנגינה בדיוק באותו סדר', how: 'הקשיבו והסתכלו, ואז לחצו על הפעמונים. בכל סיבוב נוסף צליל.', learned: 'קל יותר לזכור רצף ארוך כשמחלקים אותו לקבוצות של שניים או שלושה צלילים.' },
  scales: { title: 'המאזניים', skill: 'math', goal: 'אזנו את המאזניים במשקל מדויק', how: 'בחרו משקולות ולחצו "שקילה". יש רק צירוף אחד שמתאים.', learned: 'שני צדי המאזניים שווים, בדיוק כמו שני צדי משוואה.' },
  word: { title: 'אותיות מפוזרות', skill: 'language', goal: 'הרכיבו את המילה', how: 'לחצו על האותיות לפי הסדר. ייתכן שיש אותיות מיותרות.', learned: 'כדאי לחפש צירופי אותיות מוכרים, ואז להשלים סביבם.' },
  pattern: { title: 'מה בא אחר כך?', skill: 'space', goal: 'מצאו את החוקיות והשלימו את הסדרה', how: 'שלושה סיבובים. בדקו בנפרד את הצורה, את המילוי ואת הכמות.', learned: 'כשמפרקים תבנית מסובכת לתכונות נפרדות, כל תכונה פשוטה לבדה.' },
};
export const SKILL_NAME: Record<Skill, string> = { language: 'שפה', logic: 'היגיון', space: 'ראייה מרחבית', math: 'חשבון', memory: 'זיכרון' };

/** Three hints that go from "where to look" through "how" to "almost there". They never give the whole answer. */
export function hintsFor(p: Puzzle): [string, string, string] {
  switch (p.kind) {
    case 'cipher': return [`הרמז למילה: ${p.clue}.`, `כוונו את הגלגל עד שמול ${shiftLetter('א', p.shift)} שבחוץ תעמוד א שבפנים.`, `המילה מתחילה באות ${p.word[0]}${p.word.length > 3 ? ` ומסתיימת באות ${p.word[p.word.length - 1]}` : ''}.`];
    case 'order': { const all = permutations(p.items.length); const left = (c: Clue) => all.filter((x) => clueHolds(c, x)).length; const first = [...p.clues].sort((a, b) => left(a) - left(b))[0]; return ['התחילו מהרמז שמשאיר הכי מעט אפשרויות.', `נסו קודם את הרמז: "${clueText(first, p.items)}"`, `במקום הראשון עומד ה${p.items[p.solution[0]]}.`]; }
    case 'circuit': return ['התחילו מהסוללה והתקדמו חוט אחר חוט. אל תדלגו.', 'אריחים בפינות ובשוליים קלים יותר: אין טעם לכוון חוט אל מחוץ ללוח.', 'התחילו מהנורה וחזרו אחורה: לכל נורה יש רק חוט אחד שנכנס אליה.'];
    case 'vault': return ['בכל ניסיון החליפו ספרה אחת בלבד. אם התגובה השתנתה, תדעו בזכות מי.', `הספרה ${p.code[p.code.length - 1]} נמצאת בקוד.`, `הספרה הראשונה בקוד היא ${p.code[0]}.`];
    case 'melody': return ['אמרו את מספרי הפעמונים בקול בזמן שהם מנגנים.', 'חלקו את המנגינה לזוגות. קל יותר לזכור זוגות.', `המנגינה המלאה מתחילה בפעמונים ${p.notes.slice(0, 3).map((n) => n + 1).join(', ')}.`];
    case 'scales': return [p.extra ? `שימו לב: ליד החפץ כבר מונחת משקולת של ${p.extra}. חברו אותה למשקל החפץ.` : 'בחרו משקולת אחת, חסרו אותה ממשקל החפץ, וחפשו מה משלים את ההפרש.', `צריך בדיוק ${p.answer.length} משקולות.`, `אחת מהן היא ${p.weights[p.answer[p.answer.length - 1]]}.`];
    case 'word': return [`במילה יש ${p.word.length} אותיות.`, `המילה מתחילה באות ${p.word[0]}.`, `שתי האותיות הראשונות הן ${p.word.slice(0, 2)}, והאחרונה ${p.word[p.word.length - 1]}.`];
    case 'pattern': return ['הסתכלו רק על הצורות והתעלמו מכל השאר. אחר כך רק על הכמות.', 'קראו את הסדרה בקול. האוזן שומעת חזרות שהעין מפספסת.', 'השוו את התמונה הראשונה לרביעית: לעיתים קרובות התבנית חוזרת אחרי שלושה צעדים.'];
  }
}
