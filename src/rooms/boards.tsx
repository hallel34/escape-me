import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Cipher, Circuit, Clue, Glyph, Melody, Order, Pattern, Puzzle, Scales, Vault, Word } from './puzzles';
import { HEB, clueHolds, clueText, powered, turn, vaultFeedback } from './puzzles';
import { Icon } from '../ui/icons';
import { sfx } from '../lib/sfx';
import { buzz } from '../lib/device';
import { calmMotion } from '../lib/settings';

export interface BoardApi {
  /** board state that must survive leaving the puzzle (tries, moves), so leaving is never a free reset */
  memo: unknown; remember: (m: unknown) => void;
 
  /** the puzzle is solved */
  solve: () => void;
  /** a real mistake: costs towards the stars. The text says what was wrong and what to try. */
  slip: (text: string) => void;
  /** a neutral message (no cost) */
  say: (text: string) => void;
  locked: boolean;
}
type P<T> = { p: T; api: BoardApi };

/* ---- 1. cipher wheel ---- */
function CipherBoard({ p, api }: P<Cipher>) {
  const wipe = useRef(0); const [rot, setRot] = useState(0); const [typed, setTyped] = useState('');
  const drag = useRef<{ a: number; r: number } | null>(null); const box = useRef<SVGSVGElement>(null);
  const move = (d: number) => { setRot((r) => (r + d + 22) % 22); sfx.turn(); };
  const angle = (e: React.PointerEvent) => { const b = box.current?.getBoundingClientRect(); return b ? (Math.atan2(e.clientY - b.top - b.height / 2, e.clientX - b.left - b.width / 2) * 180) / Math.PI : 0; };
  const type = (c: string) => {
    if (api.locked) return; window.clearTimeout(wipe.current); // typing on after a wrong word starts a new one
    const next = (typed.length >= p.word.length ? '' : typed) + c; setTyped(next); sfx.tap();
    if (next.length < p.word.length) return;
    if (next === p.word) { api.solve(); return; }
    const ok = [...next].filter((x, i) => x === p.word[i]).length;
    api.slip(ok ? `${ok} מתוך ${p.word.length} אותיות במקום. בדקו שוב את האחרות על הגלגל.` : 'אף אות לא במקום. כנראה הגלגל לא מכוון נכון.');
    wipe.current = window.setTimeout(() => setTyped(''), 700);
  };
  const step = 360 / 22;
  // the outer ring is fixed; the inner one turns so that outer[i] faces inner[i - rot]
  return (
    <div className="bd-cipher">
      <div className="bd-word" aria-label={`המילה המוצפנת: ${[...p.cipher].join(' ')}`}>{[...p.cipher].map((c, i) => <span key={i} className={i === typed.length ? 'now' : ''}><b>{c}</b><i>{typed[i] ?? ''}</i></span>)}</div>
      <p className="bd-key"><Icon name="key" size={18} /> {p.key}</p>
      <div className="bd-wheelrow">
        <button type="button" className="ui-icon" aria-label="צעד אחד אחורה" onClick={() => move(-1)}><Icon name="back" /></button>
        <svg ref={box} className="bd-wheel" viewBox="0 0 260 260" role="img" aria-label={`הגלגל הוזז ${rot} צעדים. מול ${HEB[rot]} שבחוץ עומדת א שבפנים`}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { a: angle(e), r: rot }; }}
          onPointerMove={(e) => { if (!drag.current) return; const d = Math.round(((angle(e) - drag.current.a + 540) % 360 - 180) / step); const next = (drag.current.r + d + 44) % 22; if (next !== rot) { setRot(next); sfx.turn(); } }}
          onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
          <circle cx="130" cy="130" r="128" className="w0" /><circle cx="130" cy="130" r="94" className="w1" /><circle cx="130" cy="130" r="58" className="w2" />
          {[...HEB].map((c, i) => <g key={c} transform={`rotate(${i * step} 130 130)`}><line x1="130" y1="4" x2="130" y2="10" /><text x="130" y="28" className={typed.length < p.cipher.length && p.cipher[typed.length] === c ? 'hot' : ''}>{c}</text></g>)}
          <g className="in" style={{ transform: `rotate(${rot * step}deg)` }}>{[...HEB].map((c, i) => <g key={c} transform={`rotate(${i * step} 130 130)`}><text x="130" y="58">{c}</text></g>)}<path d="M130 76l5 9h-10z" className="mark" /></g>
          <text x="130" y="128" className="mid">{rot}</text><text x="130" y="146" className="mids">צעדים</text>
        </svg>
        <button type="button" className="ui-icon" aria-label="צעד אחד קדימה" onClick={() => move(1)}><Icon name="next" /></button>
      </div>
      <div className="bd-keys" role="group" aria-label="הקלדת המילה">{[...HEB].map((c) => <button type="button" key={c} onClick={() => type(c)}>{c}</button>)}
        <button type="button" className="wide" aria-label="מחיקת אות" onClick={() => { setTyped((t) => t.slice(0, -1)); sfx.tap(); }}><Icon name="undo" size={19} /></button></div>
    </div>
  );
}

/* ---- 2. order by clues ---- */
function OrderBoard({ p, api }: P<Order>) {
  const n = p.items.length;
  const [row, setRow] = useState<(number | null)[]>(() => Array<number | null>(n).fill(null));
  const [held, setHeld] = useState<number | null>(null); const [bad, setBad] = useState<Clue | null>(null); const [ticks, setTicks] = useState<number[]>([]);
  const place = (slot: number) => {
    if (api.locked) return; setBad(null);
    if (held === null) { if (row[slot] !== null) { setHeld(row[slot]); setRow((r) => r.map((x, i) => (i === slot ? null : x))); sfx.slide(); } return; }
    setRow((r) => { const from = r.indexOf(held); const q = [...r]; if (from >= 0) q[from] = q[slot]; q[slot] = held; return q; }); setHeld(null); sfx.tap();
  };
  const full = row.every((x) => x !== null);
  const check = () => {
    const broken = p.clues.find((c) => !clueHolds(c, row as number[]));
    if (!broken) { api.solve(); return; }
    setBad(broken); api.slip('הסידור סותר את אחד הרמזים. סימנו אותו באדום.');
  };
  return (
    <div className="bd-order">
      <ol className="bd-slots" style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>{row.map((x, i) => <li key={i}><button type="button" data-testid={`slot-${i}`} className={x !== null ? 'full' : held !== null ? 'open' : ''} aria-label={`מקום ${i + 1}: ${x === null ? 'ריק' : p.items[x]}`} onClick={() => place(i)}><small>{i + 1}</small>{x === null ? '' : p.items[x]}</button></li>)}</ol>
      <div className="bd-items" role="group" aria-label="החפצים">{p.items.map((t, i) => (row.includes(i) ? null : <button type="button" key={t} data-testid={`item-${i}`} aria-pressed={held === i} onClick={() => { setHeld(held === i ? null : i); sfx.tap(); }}>{t}</button>))}{full ? <span>כל החפצים על המדף. אפשר עוד להחליף ביניהם.</span> : null}</div>
      <ul className="bd-clues" aria-label="רמזים">{p.clues.map((c, i) => <li key={i} className={c === bad ? 'bad' : ''}><label><input type="checkbox" checked={ticks.includes(i)} onChange={() => setTicks((t) => (t.includes(i) ? t.filter((x) => x !== i) : [...t, i]))} /><span>{clueText(c, p.items)}</span></label></li>)}</ul>
      <button type="button" className="btn btn-coral btn-big" data-testid="board-check" disabled={!full || api.locked} onClick={check}>בדיקת הסידור</button>
    </div>
  );
}

/* ---- 3. circuit ---- */
const ARMS: [number, string][] = [[1, 'M20 20V0'], [2, 'M20 20H40'], [4, 'M20 20V40'], [8, 'M20 20H0']];
function CircuitBoard({ p, api }: P<Circuit>) {
  const saved = api.memo as { spin?: unknown; moves?: unknown } | undefined; const kept = saved && Array.isArray(saved.spin) && saved.spin.length === p.tiles.length && saved.spin.every((x) => Number.isInteger(x) && x >= 0) && Number.isInteger(saved.moves) ? (saved as { spin: number[]; moves: number }) : null;
  const [spin, setSpin] = useState<number[]>(() => kept?.spin ?? p.tiles.map(() => 0)); const [moves, setMoves] = useState(kept?.moves ?? 0);
  const tiles = useMemo(() => p.tiles.map((m, i) => turn(m, spin[i])), [p, spin]);
  const on = useMemo(() => powered(p.w, p.h, tiles, p.source), [p, tiles]); const lit = p.lamps.filter((l) => on.has(l)).length;
  const budget = Math.ceil(p.par * 1.5) + 6;
  const tap = (i: number) => {
    if (api.locked) return; const nextSpin = spin.map((x, j) => (j === i ? x + 1 : x)); const next = p.tiles.map((m, j) => turn(m, nextSpin[j])); setSpin(nextSpin); sfx.turn(); buzz(8);
    const now = powered(p.w, p.h, next, p.source); const l = p.lamps.filter((x) => now.has(x)).length; const m = moves + 1; setMoves(m); api.remember({ spin: nextSpin, moves: m });
    if (l === p.lamps.length) { api.solve(); return; }
    if (l > lit) { sfx.good(l); api.say(l === 1 ? 'נורה ראשונה דולקת!' : `${l} נורות דולקות!`); }
    if (m === budget) api.slip('עברתם את מכסת הסיבובים. התקדמו מהסוללה, חוט אחר חוט.');
  };
  return (
    <div className="bd-circuit">
      <div className="bd-meter"><span>נורות דולקות: {lit} מתוך {p.lamps.length}</span><span className={moves > budget ? 'over' : ''}>סיבובים: {moves} / {budget}</span></div>
      <div className="bd-grid" dir="ltr" style={{ gridTemplateColumns: `repeat(${p.w}, 1fr)`, maxWidth: `min(100%, max(${p.w * 50}px, min(${p.w * 84}px, calc(62dvh * ${p.w / p.h}))))` }}>
        {tiles.map((_, i) => { const live = on.has(i); const lamp = p.lamps.includes(i); const src = i === p.source;
          return <button type="button" key={i} data-testid={`tile-${i}`} className={`${live ? 'live' : ''}${lamp ? ' lamp' : ''}${src ? ' src' : ''}`} aria-label={`${src ? 'סוללה' : lamp ? 'נורה' : 'חוט'}, שורה ${Math.floor(i / p.w) + 1} עמודה ${(i % p.w) + 1}, ${live ? 'מחובר' : 'לא מחובר'}`} onClick={() => tap(i)}>
            <svg viewBox="0 0 40 40" aria-hidden="true"><g style={{ transform: `rotate(${spin[i] * 90}deg)` }}>{ARMS.filter(([b]) => p.tiles[i] & b).map(([b, d]) => <path key={b} d={d} />)}</g>{lamp ? <><circle cx="20" cy="20" r="10" /><path className="fil" d="M16 21c1-5 2-5 4 0s3 5 4 0" /></> : src ? <><rect x="11" y="12" width="18" height="17" rx="3" /><path className="bolt" d="M21 14l-5 7h4l-1 6 5-8h-4z" /></> : <circle cx="20" cy="20" r="3.2" />}</svg></button>; })}
      </div>
    </div>
  );
}

/* ---- 4. vault ---- */
function VaultBoard({ p, api }: P<Vault>) {
  const n = p.code.length; const [cur, setCur] = useState<number[]>([]); const saved = api.memo as { log?: unknown; gift?: unknown } | undefined;
  const [log, setLogState] = useState<number[][]>(() => (saved && Array.isArray(saved.log) && saved.log.length < p.tries && saved.log.every((g) => Array.isArray(g) && g.length === n && g.every((d) => Number.isInteger(d))) ? (saved.log as number[][]) : [])); const [gift, setGift] = useState(() => (saved && Number.isInteger(saved.gift) ? Math.min(n - 1, Math.max(0, saved.gift as number)) : 0));
  const setLog = (l: number[][], g = gift) => { setLogState(l); api.remember({ log: l, gift: g }); };
  const left = p.tries - log.length;
  const press = (d: number) => { if (api.locked) return; if (cur.includes(d)) setCur(cur.filter((x) => x !== d)); else if (cur.length < n) setCur([...cur, d]); sfx.tap(); };
  const go = () => {
    const f = vaultFeedback(p.code, cur); const next = [...log, cur];
    if (f.exact === n) { setLog(next); api.solve(); return; }
    if (next.length >= p.tries) { const g = Math.min(n - 1, gift + 1); setGift(g); setLog([], g); setCur([]); api.slip(`נגמרו הניסיונות. הכספת התאפסה, אבל גיליתם שהקוד מתחיל ב־${p.code.slice(0, g).join(' ')}.`); return; }
    setLog(next); setCur([]); sfx.knock(f.exact); api.say(`${f.exact} במקום הנכון, ${f.near} שייכות למקום אחר.`);
  };
  return (
    <div className="bd-vault">
      <p className="bd-legend"><span><i className="peg on" /> ספרה נכונה במקום הנכון</span><span><i className="peg near" /> ספרה נכונה במקום אחר</span></p>
      <ol className="bd-log" aria-label="ניסיונות קודמים">{log.map((g, i) => { const f = vaultFeedback(p.code, g); return <li key={i}><span className="g" dir="ltr">{g.map((d) => <b key={d}>{d}</b>)}</span><span className="pegs" role="img" aria-label={`${f.exact} במקום, ${f.near} במקום אחר`}>{Array.from({ length: n }, (_, k) => <i key={k} className={`peg ${k < f.exact ? 'on' : k < f.exact + f.near ? 'near' : ''}`} />)}</span></li>; })}{log.length === 0 ? <li className="empty">הניסיון הראשון הוא ניחוש. מהשני והלאה כבר יש מידע.</li> : null}</ol>
      <div className="bd-code" dir="ltr" aria-label={`הקוד הנוכחי: ${cur.join(' ') || 'ריק'}`}>{Array.from({ length: n }, (_, i) => <span key={i} className={cur[i] ? 'on' : ''}>{cur[i] ?? ''}</span>)}</div>
      <div className="bd-pad" style={{ gridTemplateColumns: `repeat(${p.max <= 6 ? 3 : 4}, 1fr)` }} dir="ltr">{Array.from({ length: p.max }, (_, i) => i + 1).map((d) => <button type="button" key={d} data-testid={`pad-${d}`} aria-pressed={cur.includes(d)} onClick={() => press(d)}>{d}</button>)}</div>
      <button type="button" className="btn btn-coral btn-big" data-testid="board-check" disabled={cur.length < n || api.locked} onClick={go}>ניסיון ({left} נותרו)</button>
    </div>
  );
}

/* ---- 5. melody ---- */
function MelodyBoard({ p, api }: P<Melody>) {
  const [len, setLen] = useState(p.start); const [playing, setPlaying] = useState(false); const [glow, setGlow] = useState<number | null>(null); const [at, setAt] = useState(0); const [heard, setHeard] = useState(false);
  const timers = useRef<number[]>([]); const stop = () => { timers.current.forEach((t) => window.clearTimeout(t)); timers.current = []; };
  useEffect(() => stop, []);
  const play = useCallback((count: number, wait = 0) => {
    stop(); setPlaying(true); setAt(0); setHeard(true); const beat = 620;
    p.notes.slice(0, count).forEach((n, i) => { timers.current.push(window.setTimeout(() => { setGlow(n); sfx.bell(n); }, wait + i * beat), window.setTimeout(() => setGlow(null), wait + i * beat + 430)); });
    timers.current.push(window.setTimeout(() => setPlaying(false), wait + count * beat));
  }, [p]);
  const tap = (n: number) => {
    if (playing || api.locked || !heard) return; sfx.bell(n); buzz(10); setGlow(n); timers.current.push(window.setTimeout(() => setGlow(null), 200));
    if (n !== p.notes[at]) { api.slip(at ? `${at === 1 ? 'הצליל הראשון היה נכון' : `${at} הצלילים הראשונים היו נכונים`}. הקשיבו שוב, הם יחזרו.` : 'הצליל הראשון היה אחר. הקשיבו שוב.'); play(len, 1300); return; }
    if (at + 1 < len) { setAt(at + 1); return; }
    if (len === p.notes.length) { api.solve(); return; }
    setLen(len + 1); sfx.good(len); api.say('מצוין! עכשיו עם צליל אחד נוסף.'); play(len + 1, 1100);
  };
  return (
    <div className="bd-melody">
      <div className="bd-dots" role="img" aria-label={`סיבוב ${len - p.start + 1} מתוך ${p.notes.length - p.start + 1}`}>{Array.from({ length: p.notes.length }, (_, i) => <i key={i} className={i < at && !playing ? 'on' : i < len ? 'need' : ''} />)}</div>
      <div className="bd-bells">{Array.from({ length: p.bells }, (_, i) => <button type="button" key={i} data-testid={`bell-${i}`} className={glow === i ? 'glow' : ''} style={{ '--h': `${96 - i * 9}px` } as React.CSSProperties} aria-label={`פעמון ${i + 1}`} aria-disabled={playing || !heard} onClick={() => tap(i)}><span /><b>{i + 1}</b></button>)}</div>
      <p className="bd-state" aria-live="polite">{!heard ? 'לחצו כדי לשמוע את תחילת המנגינה' : playing ? 'מקשיבים ומסתכלים…' : `תורכם: ${len - at === 1 ? 'צליל אחד' : `${len - at} צלילים`}`}</p>
      <button type="button" className={heard ? 'btn btn-ghost btn-wide' : 'btn btn-coral btn-big'} data-testid="melody-play" disabled={playing || api.locked} onClick={() => play(len)}><Icon name={heard ? 'refresh' : 'play'} size={20} /> {heard ? 'להשמיע שוב' : 'השמעת המנגינה'}</button>
    </div>
  );
}

/* ---- 6. scales ---- */
function ScalesBoard({ p, api }: P<Scales>) {
  const [on, setOn] = useState<number[]>([]); const [tilt, setTilt] = useState(-9);
  const sum = on.reduce((a, i) => a + p.weights[i], 0); const need = p.target + p.extra;
  const flip = (i: number) => { if (api.locked) return; setOn((l) => (l.includes(i) ? l.filter((x) => x !== i) : [...l, i])); setTilt(-9); sfx.slide(); };
  const weigh = () => {
    const d = sum - need; setTilt(Math.max(-12, Math.min(12, d * 1.4 || 0)));
    if (d === 0) { api.solve(); return; }
    api.slip(d > 0 ? `הצד שלכם כבד מדי, בפער של ${d}.` : `הצד שלכם קל מדי, בפער של ${-d}.`);
  };
  return (
    <div className="bd-scales">
      <svg className="bd-beam" viewBox="0 0 320 170" role="img" aria-label={`בצד אחד חפץ במשקל ${p.target}${p.extra ? ` ומשקולת ${p.extra}` : ''}, בצד השני ${on.length} משקולות`}>
        <path d="M160 34V150M118 154h84" className="post" /><g className="beam" style={{ transform: `rotate(${tilt}deg)` }}><path d="M50 36H270" className="post" />
          <g className="pan" style={{ transform: `rotate(${-tilt}deg)`, transformOrigin: '50px 36px' }}><path d="M50 36L22 92M50 36l28 56" /><path d="M14 92h72c0 14-14 20-36 20S14 106 14 92z" className="dish" />{on.map((i, k) => <g key={i}><rect x={24 + (k % 3) * 18} y={76 - Math.floor(k / 3) * 17} width="16" height="16" rx="3" className="wt" /><text x={32 + (k % 3) * 18} y={88 - Math.floor(k / 3) * 17}>{p.weights[i]}</text></g>)}</g>
          <g className="pan" style={{ transform: `rotate(${-tilt}deg)`, transformOrigin: '270px 36px' }}><path d="M270 36l-28 56M270 36l28 56" /><path d="M234 92h72c0 14-14 20-36 20s-36-6-36-20z" className="dish" /><path d={p.extra ? 'M240 92l5-26 14-9 12 8 4 27z' : 'M250 92l5-30 17-10 15 9 5 31z'} className="rock" /><text x={p.extra ? 258 : 271} y="83" className="big">{p.target}</text>{p.extra ? <><rect x="279" y="74" width="18" height="18" rx="3" className="wt" /><text x="288" y="87">{p.extra}</text></> : null}</g></g>
        <circle cx="160" cy="36" r="7" className="hub" />
      </svg>
      <div className="bd-weights" role="group" aria-label="משקולות">{p.weights.map((w, i) => <button type="button" key={i} data-testid={`weight-${i}`} aria-pressed={on.includes(i)} style={{ '--s': `${50 + Math.min(18, w)}px` } as React.CSSProperties} onClick={() => flip(i)}>{w}</button>)}</div>
      <button type="button" className="btn btn-coral btn-big" data-testid="board-check" disabled={!on.length || api.locked} onClick={weigh}>שקילה</button>
    </div>
  );
}

/* ---- 7. word ---- */
function WordBoard({ p, api }: P<Word>) {
  const [use, setUse] = useState<number[]>([]); const wipe = useRef(0);
  const add = (i: number) => {
    if (api.locked) return; const full = use.length >= p.word.length; if (!full && use.includes(i)) return; window.clearTimeout(wipe.current); const next = full ? [i] : [...use, i]; setUse(next); sfx.tap();
    if (next.length < p.word.length) return; const w = next.map((x) => p.tiles[x]).join('');
    if (w === p.word) { api.solve(); return; }
    const ok = [...w].filter((c, k) => c === p.word[k]).length;
    api.slip(ok ? `${ok === 1 ? 'אות אחת כבר' : `${ok} אותיות כבר`} במקום הנכון. קראו שוב את ההגדרה.` : 'זו לא המילה. חשבו מה מסתתר מאחורי ההגדרה.'); wipe.current = window.setTimeout(() => setUse([]), 800);
  };
  return (
    <div className="bd-wordb">
      <blockquote>{p.clue}</blockquote>
      <div className="bd-word big">{[...p.word].map((_, i) => <button type="button" key={i} disabled={use[i] === undefined || api.locked} aria-label={use[i] === undefined ? `מקום ${i + 1} ריק` : `הסרת ${p.tiles[use[i]]}`} className={i === use.length ? 'now' : ''} onClick={() => { setUse(use.filter((_x, k) => k !== i)); sfx.slide(); }}>{use[i] === undefined ? '' : p.tiles[use[i]]}</button>)}</div>
      <div className="bd-tiles">{p.tiles.map((c, i) => <button type="button" key={i} data-testid={`letter-${i}`} data-letter={c} disabled={use.length < p.word.length && use.includes(i)} style={{ '--r': `${((i * 37) % 9) - 4}deg` } as React.CSSProperties} onClick={() => add(i)}>{c}</button>)}</div>
    </div>
  );
}

/* ---- 8. pattern ---- */
const SHAPE_NAME = ['עיגול', 'משולש', 'ריבוע', 'כוכב']; const FILL_NAME = ['מלא', 'ריק', 'מפוספס', 'מנוקד'];
const SHAPES = ['M20 5a15 15 0 100 30 15 15 0 000-30z', 'M20 5L36 34H4z', 'M6 6h28v28H6z', 'M20 3l5 11.5 12.5 1.2-9.4 8.3 2.8 12.300L20 30l-10.9 6.3 2.8-12.300L2.5 15.7 15 14.500z'];
export const glyphName = (g: Glyph) => `${g.count} ${SHAPE_NAME[g.shape]} ${FILL_NAME[g.fill]}`;
function GlyphArt({ g }: { g: Glyph }) {
  const pos = [[], [[30, 30]], [[17, 30], [43, 30]], [[30, 17], [16, 42], [44, 42]], [[17, 17], [43, 17], [17, 43], [43, 43]]][g.count]; const s = g.count === 1 ? 1.1 : 0.58;
  return <svg viewBox="0 0 60 60" aria-hidden="true">{pos.map(([x, y], i) => <path key={i} d={SHAPES[g.shape]} className={`gf${g.fill}`} transform={`translate(${x - 20 * s} ${y - 20 * s}) scale(${s})`} strokeWidth={2.4 / s} />)}</svg>;
}
function PatternBoard({ p, api }: P<Pattern>) {
  const [round, setRound] = useState(0); const [wrong, setWrong] = useState<number[]>([]); const [won, setWon] = useState(false); const t = useRef(0);
  useEffect(() => () => window.clearTimeout(t.current), []);
  const r = p.rounds[round];
  const choose = (i: number) => {
    if (api.locked || won || wrong.includes(i)) return;
    if (i !== r.answer) { setWrong([...wrong, i]); const a = r.options[i]; const b = r.options[r.answer]; api.slip(`כמעט. ${a.shape !== b.shape ? 'בדקו שוב את הצורה' : a.fill !== b.fill ? 'בדקו שוב את המילוי' : 'בדקו שוב את הכמות'}: באיזה קצב היא חוזרת?`.replace('המילוי: באיזה קצב היא', 'המילוי: באיזה קצב הוא')); return; }
    setWon(true); if (round === p.rounds.length - 1) { api.solve(); return; }
    sfx.good(round + 1); api.say(`נכון! ${r.rule}.`);
    t.current = window.setTimeout(() => { setRound(round + 1); setWrong([]); setWon(false); }, calmMotion() ? 900 : 1500);
  };
  return (
    <div className="bd-pattern">
      <svg style={{ position: 'absolute', width: 0, height: 0 }} aria-hidden="true"><defs><pattern id="gf-stripe" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0h3v7H0z" fill="#33231A" /></pattern><pattern id="gf-dot" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="4.5" cy="4.5" r="2.1" fill="#33231A" /></pattern></defs></svg>
      <div className="bd-dots" role="img" aria-label={`סיבוב ${round + 1} מתוך ${p.rounds.length}`}>{p.rounds.map((_, i) => <i key={i} className={i < round ? 'on' : i === round ? 'need' : ''} />)}</div>
      <div className="bd-row">{r.row.map((g, i) => <span key={i} role="img" aria-label={glyphName(g)}><GlyphArt g={g} /></span>)}<span className={`q${won ? ' won' : ''}`} role="img" aria-label="התמונה החסרה">{won ? <GlyphArt g={r.options[r.answer]} /> : '?'}</span></div>
      <p className="bd-state">איזו תמונה באה אחר כך?</p>
      <div className="bd-options">{r.options.map((g, i) => <button type="button" key={`${round}-${i}`} data-testid={`opt-${i}`} className={wrong.includes(i) ? 'bad' : won && i === r.answer ? 'good' : ''} aria-label={glyphName(g)} onClick={() => choose(i)}><GlyphArt g={g} /></button>)}</div>
    </div>
  );
}

export function Board({ p, api }: { p: Puzzle; api: BoardApi }) {
  switch (p.kind) {
    case 'cipher': return <CipherBoard p={p} api={api} />; case 'order': return <OrderBoard p={p} api={api} />; case 'circuit': return <CircuitBoard p={p} api={api} />; case 'vault': return <VaultBoard p={p} api={api} />;
    case 'melody': return <MelodyBoard p={p} api={api} />; case 'scales': return <ScalesBoard p={p} api={api} />; case 'word': return <WordBoard p={p} api={api} />; case 'pattern': return <PatternBoard p={p} api={api} />;
  }
}
/** the solution in one line, for the "how it worked" card after solving */
export function answerLine(p: Puzzle): string {
  switch (p.kind) {
    case 'cipher': return `המילה הייתה "${p.shown}".`; case 'word': return `המילה: ${p.shown}.`; case 'vault': return `הקוד: ${p.code.join(' ')}.`; case 'order': return p.solution.map((i) => p.items[i]).join(', ') + '.';
    case 'scales': return `${p.answer.map((i) => p.weights[i]).join(' + ')} = ${p.target + p.extra}${p.extra ? ` (${p.target} + ${p.extra})` : ''}`; case 'melody': return `זכרתם ${p.notes.length} צלילים ברצף.`; case 'circuit': return `${p.lamps.length === 1 ? 'הנורה דולקת' : `כל ${p.lamps.length} הנורות דולקות`}.`; case 'pattern': return `בסיבוב האחרון: ${p.rounds[p.rounds.length - 1].rule}.`;
  }
}
