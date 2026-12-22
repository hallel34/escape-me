import type { Kind, Level, Theme } from './puzzles';

export type RoomKey = 'library' | 'cinema' | 'lab' | 'observatory';
export type Difficulty = 'easy' | 'normal' | 'hard';
export const DIFF: Record<Difficulty, { title: string; text: string; shift: -1 | 0 | 1; seconds: number | null; xp: number; starXp: number }> = {
  easy: { title: 'נינוח', text: 'חידות קצרות. הרמז הראשון בכל חידה חינם.', shift: -1, seconds: null, xp: 60, starXp: 10 },
  normal: { title: 'רגיל', text: 'כמו שהחדר תוכנן. בלי לחץ של זמן.', shift: 0, seconds: null, xp: 100, starXp: 15 },
  hard: { title: 'מאתגר', text: 'חידות קשות יותר, עם שעון של 15 דקות.', shift: 1, seconds: 900, xp: 160, starXp: 25 },
};

export interface RoomObject {
  id: string; name: string; kind: Kind; level: Level;
  /** centre and size of the tap area, in % of the scene */
  x: number; y: number; w: number; h: number;
  /** shown when the puzzle opens: why this object is part of the story */
  intro: string;
}
export interface RoomDef {
  id: RoomKey; title: string; tagline: string; story: string; minutes: string; needStars: number;
  objects: RoomObject[];
  /** object indexes in the order the final code is read. The order can be seen in the picture. */
  finalOrder: number[]; finalClue: string; finalHint: string; exitName: string; exit: { x: number; y: number; w: number; h: number };
  ending: string; theme: Theme; tone: number;
}

export const ROOMS: RoomDef[] = [
  {
    id: 'library', title: 'הספרייה שאחרי חצות', tagline: 'הדלת ננעלה. הספרים יודעים למה.', minutes: '10–15', needStars: 0, tone: 55,
    story: 'נשארתם לקרוא עוד פרק אחד, והספרנית נעלה את הדלת. היא השאירה רמזים בארבעה חפצים, למקרה שמישהו שוב יירדם בין המדפים.',
    objects: [
      { id: 'owl', name: 'הינשוף', kind: 'word', level: 1, x: 25, y: 15, w: 17, h: 14, intro: 'מתחת לכנף של הינשוף מודבקות אותיות. מישהו פיזר אותן בכוונה.' },
      { id: 'globe', name: 'הגלובוס', kind: 'pattern', level: 2, x: 77, y: 34, w: 21, h: 17, intro: 'על בסיס הגלובוס חרוטים סמלים. הסמל האחרון נמחק.' },
      { id: 'lamp', name: 'מנורת השולחן', kind: 'cipher', level: 2, x: 32, y: 56, w: 25, h: 18, intro: 'האור הירוק מגלה גלגל אותיות שחרוט בשולחן.' },
      { id: 'chest', name: 'התיבה', kind: 'order', level: 2, x: 76, y: 82, w: 30, h: 17, intro: 'בתוך התיבה מדף קטן, וחריץ לכל חפץ. הם נכנסים רק בסדר אחד.' },
    ],
    finalOrder: [0, 1, 2, 3], finalClue: 'הינשוף רואה הכול מלמעלה. רדו איתו עד הרצפה.', finalHint: 'קראו את הספרות לפי הגובה של החפצים בתמונה: מהגבוה ביותר לנמוך ביותר.', exitName: 'דלת הספרייה', exit: { x: 50, y: 40, w: 23, h: 31 },
    ending: 'המנעול נפתח. על הדלפק מחכה פתק: "כל הכבוד. בפעם הבאה פשוט תשאלו ספר הביתה."',
    theme: {
      items: ['ספר', 'עט', 'פנקס', 'מפתח', 'פמוט', 'נרתיק'],
      words: [
        { w: 'ספר', clue: 'קוראים בו, והוא לא קורא לכם' }, { w: 'דיו', clue: 'הדם של העט' }, { w: 'מדף', clue: 'ספרים עומדים עליו בתור' }, { w: 'נייר', clue: 'פעם הוא היה עץ' }, { w: 'כתב', clue: 'לכל אחד יש כזה משלו, ולרופאים הכי מפורסם' },
        { w: 'מילון', clue: 'שם כל המילים כבר מסודרות' }, { w: 'סיפור', clue: 'מתחיל בהיה היה' }, { w: 'אגדה', clue: 'סיפור עם מלכים ומכשפות' }, { w: 'כריכה', clue: 'אסור לשפוט לפיה' }, { w: 'סופר', clue: 'כותב, אבל לא במרכול' },
        { w: 'תעלומה', clue: 'הבלש מגיע רק כשיש אותה' }, { w: 'ספרייה', clue: 'המקום שבו לוחשים' }, { w: 'סימנייה', clue: 'זוכרת איפה עצרתם' }, { w: 'הרפתקה', clue: 'מתחילה כשיוצאים מהשגרה' },
      ],
    },
  },
  {
    id: 'cinema', title: 'קולנוע אורורה', tagline: 'ההקרנה האחרונה עדיין לא נגמרה.', minutes: '12–18', needStars: 0, tone: 49,
    story: 'הסרט נעצר באמצע והאורות כבו. המקרין הסתיר את היציאה מאחורי המסך, ואת הקוד שפותח אותה חילק בין ארבעה מקומות באולם.',
    objects: [
      { id: 'projector', name: 'המקרן', kind: 'circuit', level: 2, x: 21, y: 15, w: 26, h: 17, intro: 'המקרן מת. מאחוריו לוח חשמל עם חוטים מסובבים.' },
      { id: 'poster', name: 'כרזת הסרט', kind: 'cipher', level: 2, x: 83, y: 42, w: 23, h: 24, intro: 'שם הסרט בכרזה כתוב באותיות לא נכונות.' },
      { id: 'organ', name: 'העוגב', kind: 'melody', level: 2, x: 17, y: 65, w: 29, h: 18, intro: 'העוגב מנגן לבד את תחילת המנגינה, ומחכה שמישהו יענה.' },
      { id: 'reels', name: 'גלגלי הסרט', kind: 'order', level: 3, x: 78, y: 84, w: 28, h: 15, intro: 'החלקים של הסרט התערבבו. בלי סדר, אין סיפור.' },
    ],
    finalOrder: [2, 0, 3, 1], finalClue: 'בקולנוע סופרים אורות: קודם נורה אחת, ובסוף ארבע.', finalHint: 'ליד כל חפץ דולקות נורות קטנות. קראו את הספרות לפי מספר הנורות: 1, 2, 3, 4.', exitName: 'המסך הגדול', exit: { x: 52, y: 40, w: 32, h: 25 },
    ending: 'האור חוזר, המקרן מתעורר, ועל המסך מופיעים השמות שלכם. בתור הכוכבים הראשיים.',
    theme: {
      items: ['כרטיס', 'פנס', 'מסך', 'כיסא', 'שלט', 'סרט'],
      words: [
        { w: 'במה', clue: 'עולים עליה ומתרגשים' }, { w: 'מסך', clue: 'לבן לגמרי, עד שהאור כבה' }, { w: 'סרט', clue: 'רואים אותו, וקושרים אותו בשיער' }, { w: 'אולם', clue: 'חדר ענק עם כיסאות' }, { w: 'קהל', clue: 'צוחק ובוכה יחד בחושך' },
        { w: 'במאי', clue: 'הוא אומר "אקשן"' }, { w: 'שחקן', clue: 'מתפרנס מלהיות מישהו אחר' }, { w: 'כרטיס', clue: 'בלעדיו לא נכנסים' }, { w: 'תסריט', clue: 'שם הכול כתוב מראש' }, { w: 'כוכב', clue: 'יש בשמיים ויש על השטיח האדום' },
        { w: 'מצלמה', clue: 'עין אחת שזוכרת הכול' }, { w: 'פופקורן', clue: 'תירס שהתרגש' }, { w: 'תפאורה', clue: 'עולם שלם מקרטון ומצבע' }, { w: 'הקרנה', clue: 'מה שהמקרן עושה' },
      ],
    },
  },
  {
    id: 'lab', title: 'המעבדה של ד״ר נגה', tagline: 'הניסוי הצליח. עכשיו רק צריך לצאת.', minutes: '15–20', needStars: 8, tone: 58,
    story: 'ד״ר נגה נעלמה באמצע ניסוי, והמעבדה ננעלה אוטומטית. המערכת תפתח את הדלת רק למי שיוכיח שהוא חושב כמו מדען.',
    objects: [
      { id: 'scales', name: 'המאזניים', kind: 'scales', level: 2, x: 24, y: 60, w: 28, h: 18, intro: 'על צד אחד מונחת אבן מוזרה. המכונה תיפתח כשהצדדים יתאזנו.' },
      { id: 'panel', name: 'לוח הבקרה', kind: 'circuit', level: 3, x: 17, y: 30, w: 26, h: 20, intro: 'מישהו עקר את החוטים בלוח. שלוש נורות מחכות לזרם.' },
      { id: 'vault', name: 'המקפיא', kind: 'vault', level: 2, x: 83, y: 60, w: 25, h: 26, intro: 'המקפיא נעול בקוד. הצג שלו רומז כמה התקרבתם.' },
      { id: 'board', name: 'הלוח', kind: 'pattern', level: 3, x: 78, y: 27, w: 33, h: 18, intro: 'על הלוח סדרת סמלים. ד״ר נגה הלכה לפני שסיימה אותה.' },
    ],
    finalOrder: [3, 0, 2, 1], finalClue: 'הנוזל במבחנות מספר את הסדר: התחילו מהמלאה וסיימו בכמעט ריקה.', finalHint: 'ליד כל חפץ עומדת מבחנה. קראו את הספרות לפי גובה הנוזל, מהמלאה לריקה.', exitName: 'דלת הלחץ', exit: { x: 50, y: 40, w: 24, h: 30 },
    ending: 'הדלת נפתחת בנשיפה. ד״ר נגה עומדת בחוץ עם סטופר: "מצוין. אתם מתקבלים לצוות."',
    theme: {
      items: ['מגנט', 'מאוורר', 'מיקרוסקופ', 'בקבוק', 'משקף', 'סליל'],
      words: [
        { w: 'אטום', clue: 'קטן מאוד, ויש ממנו בכול' }, { w: 'גז', clue: 'לא רואים אותו' }, { w: 'תא', clue: 'אבן הבניין של החיים' }, { w: 'ניסוי', clue: 'עושים אותו כדי לדעת' }, { w: 'חום', clue: 'גורם לקרח לוותר' }, { w: 'כוח', clue: 'דוחף או מושך' },
        { w: 'מגנט', clue: 'מושך, אבל רק ברזל' }, { w: 'מבחנה', clue: 'צינור זכוכית קטן שדברים קורים בו' }, { w: 'מעבדה', clue: 'חדר העבודה של הסקרנים' }, { w: 'מדען', clue: 'שואל "למה" כמקצוע' }, { w: 'אנרגיה', clue: 'לא נעלמת, רק מחליפה צורה' },
        { w: 'נוסחה', clue: 'משפט שלם בכמה סימנים' }, { w: 'השערה', clue: 'ניחוש חכם שצריך לבדוק' }, { w: 'חשמל', clue: 'זורם בקיר ומדליק את האור' }, { w: 'מולקולה', clue: 'כמה אטומים שמחזיקים ידיים' },
      ].filter((x) => x.w.length >= 3),
    },
  },
  {
    id: 'observatory', title: 'מצפה הכוכבים', tagline: 'הלילה השמיים כותבים בחזרה.', minutes: '18–25', needStars: 18, tone: 41,
    story: 'פעם במאה שנים השמיים מסתדרים בקו אחד. הכיפה נפתחת רק למי שיודע לקרוא אותם, ויש לכם לילה אחד.',
    objects: [
      { id: 'telescope', name: 'הטלסקופ', kind: 'order', level: 4, x: 49, y: 62, w: 27, h: 24, intro: 'הטלסקופ מכוון לחמישה גרמי שמיים. הוא דורש לדעת מי ראשון.' },
      { id: 'orrery', name: 'דגם הכוכבים', kind: 'melody', level: 3, x: 18, y: 68, w: 28, h: 19, intro: 'כל כוכב לכת בדגם מצלצל אחרת. ביחד הם מנגנים.' },
      { id: 'map', name: 'מפת השמיים', kind: 'cipher', level: 3, x: 83, y: 58, w: 25, h: 22, intro: 'שם הקבוצה במפה מוצפן. המפתח רשום בשוליים.' },
      { id: 'safe', name: 'תיבת הכוכבים', kind: 'vault', level: 3, x: 79, y: 86, w: 26, h: 14, intro: 'תיבה עתיקה בלי חור למפתח. רק ארבע ספרות.' },
    ],
    finalOrder: [1, 0, 3, 2], finalClue: 'קו אחד מחבר את הכוכבים בשמיים. התחילו מהבוהק מכולם.', finalHint: 'כל כוכב בשמיים מסומן בסמל של חפץ. עקבו אחרי הקו, מהכוכב הגדול ועד סופו.', exitName: 'הכיפה', exit: { x: 50, y: 23, w: 84, h: 26 },
    ending: 'הכיפה נפתחת עד הסוף. לרגע אחד כל השמיים שלכם.',
    theme: {
      items: ['ירח', 'כוכב', 'שביט', 'לוויין', 'מטאור', 'ערפל'],
      words: [
        { w: 'ירח', clue: 'מתחלף כל לילה, אבל תמיד אותו אחד' }, { w: 'שמש', clue: 'הכוכב הכי קרוב אלינו' }, { w: 'לילה', clue: 'הזמן שבו האסטרונום קם לעבודה' }, { w: 'חלל', clue: 'המון כלום, ובאמצע אנחנו' },
        { w: 'כוכב', clue: 'האור שלו יצא לדרך לפני שנולדתם' }, { w: 'שביט', clue: 'מבקר נדיר עם זנב' }, { w: 'לוויין', clue: 'מקיף את כדור הארץ ומעביר לכם ניווט' }, { w: 'מסלול', clue: 'הדרך הקבועה של כוכבי הלכת' }, { w: 'אופק', clue: 'מתקרבים אליו והוא מתרחק' },
        { w: 'טלסקופ', clue: 'מקרב את הרחוק' }, { w: 'גלקסיה', clue: 'עיר של מיליארדי שמשות' }, { w: 'חללית', clue: 'כלי הרכב של האסטרונאוט' }, { w: 'כבידה', clue: 'בגללה התפוח נפל' }, { w: 'ירושלים', clue: 'עיר על הר, קרובה לשמיים' },
      ],
    },
  },
];
export const roomById = (id: string): RoomDef | undefined => ROOMS.find((r) => r.id === id);
export const levelFor = (base: Level, d: Difficulty): Level => Math.min(4, Math.max(1, base + DIFF[d].shift)) as Level;

/* ---- the daily challenge: the same three puzzles for everybody on the same date ---- */
export const localDate = (d = new Date()): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const dayNumber = (date: string): number => Math.round(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / 86400000);
const DAILY_SETS: Kind[][] = [['word', 'circuit', 'vault'], ['pattern', 'cipher', 'scales'], ['melody', 'order', 'circuit'], ['scales', 'word', 'pattern'], ['cipher', 'vault', 'melody'], ['order', 'pattern', 'word'], ['circuit', 'scales', 'cipher']];
export interface DailyItem { kind: Kind; level: Level; seed: number; theme: Theme }
export function dailyFor(date: string): DailyItem[] {
  const n = dayNumber(date);
  return DAILY_SETS[n % 7].map((kind, i) => ({ kind, level: (i + 1) as Level, seed: n * 101 + i * 17, theme: ROOMS[(n + i) % ROOMS.length].theme }));
}
