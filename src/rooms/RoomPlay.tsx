import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Difficulty, RoomDef } from './rooms';
import { DIFF, levelFor } from './rooms';
import { KINDS, makePuzzle } from './puzzles';
import type { PuzzleRun, Run } from './run';
import { clearRun, loadRun, newRun, onRunElsewhere, runStars, runStarted, saveRun } from './run';
import { Scene } from './scenes';
import PuzzleScreen, { mmss } from './PuzzleScreen';
import { Icon } from '../ui/icons';
import { SettingsButton, Sheet } from '../ui/SettingsSheet';
import { Star } from '../show/art';
import type { Gains, Profile } from '../meta/profile';
import { ROOM_STARS, finishRun, isOpen, loadProfile, totalStars } from '../meta/profile';
import { RewardPanel } from '../meta/Reward';
import { ambience, sfx } from '../lib/sfx';
import { buzz, releaseWakeLock, requestWakeLock } from '../lib/device';
import { onSettings, settings } from '../lib/settings';
import { shareText } from '../show/certificate';
import './rooms.css';

type View = { k: 'brief' } | { k: 'scene' } | { k: 'puzzle'; i: number } | { k: 'end' };

export default function RoomPlay({ room, next, onExit, onNext }: { room: RoomDef; next: RoomDef | null; onExit: () => void; onNext: () => void }) {
  const [run, setRunState] = useState<Run | null>(() => loadRun(room.id)); const ref = useRef(run);
  const [view, setView] = useState<View>({ k: 'brief' }); const [diff, setDiff] = useState<Difficulty>('normal');
  const [lock, setLock] = useState(false); const [timeUp, setTimeUp] = useState(false); const [saveFailed, setSaveFailed] = useState(false);
  const [end, setEnd] = useState<{ gains: Gains; profile: Profile; saved: boolean; run: Run; left: number | null } | null>(null);
  const [note, setNote] = useState<string | null>(null); const wake = useRef<unknown>(null);
  const best = useMemo(() => loadProfile().rooms[room.id] ?? {}, [room.id, run?.id]); // eslint-disable-line react-hooks/exhaustive-deps -- the best BEFORE this run
  const put = useCallback((r: Run | null) => { ref.current = r; setRunState(r); if (r) setSaveFailed(!saveRun(r)); }, []);

  useEffect(() => onRunElsewhere(room.id, (r) => { if (r) { ref.current = r; setRunState(r); } else if (ref.current) { ref.current = null; setRunState(null); setLock(false); setTimeUp(false); setView((v) => (v.k === 'end' ? v : { k: 'brief' })); } }), [room.id]);
  const playing = view.k === 'scene' || view.k === 'puzzle';
  useEffect(() => { window.scrollTo(0, 0); document.querySelector<HTMLElement>('[data-focus]')?.focus({ preventScroll: true }); }, [view.k]);
  useEffect(() => { // quiet background tone, only while a run is on screen
    if (!playing) return; const on = () => ambience(settings().music && document.visibilityState === 'visible' ? room.tone : null); on();
    const off = onSettings(on); document.addEventListener('visibilitychange', on); return () => { off(); document.removeEventListener('visibilitychange', on); ambience(null); };
  }, [playing, room.tone]);
  useEffect(() => { if (!playing) return; let gone = false; void requestWakeLock().then((w) => { if (gone) releaseWakeLock(w); else wake.current = w; }); return () => { gone = true; releaseWakeLock(wake.current); wake.current = null; }; }, [playing]);

  const limit = run ? DIFF[run.diff].seconds : null; const left = run && limit !== null && !run.overtime ? limit - run.elapsed : null;
  useEffect(() => { // the room clock: stops in the background, in the time-up dialog and at the end
    if (!playing || timeUp) return;
    const t = window.setInterval(() => {
      const r = ref.current; if (!r || document.visibilityState !== 'visible') return;
      const next = { ...r, elapsed: r.elapsed + 1 }; put(next); const lim = DIFF[r.diff].seconds;
      if (lim !== null && !r.overtime) { const l = lim - next.elapsed; if (l <= 0) { sfx.alarm(); buzz([80, 60, 80]); setLock(false); setTimeUp(true); } else if (l <= 30) sfx.alarm(); }
    }, 1000);
    return () => window.clearInterval(t);
  }, [playing, timeUp, put]);

  const start = (d: Difficulty) => { put(newRun(room.id, d, room.objects.length)); setLock(false); setTimeUp(false); setEnd(null); setView({ k: 'scene' }); sfx.unlock(); };
  const puzzles = useMemo(() => (run ? room.objects.map((o, i) => makePuzzle(o.kind, levelFor(o.level, run.diff), run.seed + i * 1013, room.theme)) : []), [run?.seed, run?.diff, room]); // eslint-disable-line react-hooks/exhaustive-deps
  const setPuzzle = useCallback((i: number, p: PuzzleRun) => { const r = ref.current; if (r) put({ ...r, puzzles: r.puzzles.map((x, j) => (j === i ? p : x)) }); }, [put]);
  const idx = view.k === 'puzzle' ? view.i : -1; const change = useCallback((p: PuzzleRun) => setPuzzle(idx, p), [setPuzzle, idx]);

  const finish = () => {
    const r = ref.current; if (!r || view.k === 'end' || !r.puzzles.every((p) => p.solved)) return; const lim = DIFF[r.diff].seconds; const rest = lim !== null && !r.overtime ? Math.max(0, lim - r.elapsed) : null;
    const res = finishRun({ type: 'room', runId: r.id, room: room.id, diff: r.diff, stars: runStars(r), seconds: r.elapsed, hints: r.puzzles.reduce((a, p) => a + p.hints, 0), left: rest, solved: room.objects.map((o, i) => ({ kind: o.kind, stars: r.puzzles[i].stars })), at: Date.now() });
    clearRun(room.id); setLock(false); setEnd({ ...res, run: r, left: rest }); setView({ k: 'end' }); sfx.fanfare(); buzz([30, 40, 60]);
  };

  /* ---- briefing ---- */
  if (view.k === 'brief') {
    const saved = runStarted(run) ? run : null;
    return (
      <div className="wide room-brief screen-enter" data-testid="room-brief">
        <div className="room-poster"><Scene room={room.id} /><button type="button" className="ui-icon" aria-label="חזרה ללובי" onClick={onExit}><Icon name="back" /></button><div className="room-poster-t"><h1 tabIndex={-1} data-focus>{room.title}</h1><p>{room.tagline}</p></div></div>
        <div className="room-brief-body">
          <p className="room-story">{room.story}</p>
          <p className="room-meta"><span><Icon name="clock" size={18} /> {room.minutes} דקות</span><span><Icon name="lock" size={18} /> ארבע חידות ומנעול</span></p>
          {saved ? <div className="panel room-saved"><p>יש לכם סיבוב פתוח ברמה "{DIFF[saved.diff].title}": נפתרו {saved.puzzles.filter((p) => p.solved).length} מתוך 4.</p><button type="button" className="btn btn-coral btn-big" data-testid="room-resume" onClick={() => setView({ k: 'scene' })}><Icon name="play" size={20} /> ממשיכים מאותה נקודה</button></div> : null}
          <fieldset className="diff"><legend>{saved ? 'או מתחילים סיבוב חדש' : 'בחרו רמה'}</legend>{(Object.keys(DIFF) as Difficulty[]).map((d) => <label key={d} className={diff === d ? 'on' : ''}><input type="radio" name="diff" value={d} data-testid={`diff-${d}`} checked={diff === d} onChange={() => { setDiff(d); sfx.tap(); }} /><span><b>{DIFF[d].title}</b><small>{DIFF[d].text}</small></span>{best[d] ? <em><Star on size={18} /> {best[d]?.stars}/{ROOM_STARS}</em> : null}</label>)}</fieldset>
          <button type="button" className={saved ? 'btn btn-ghost btn-big' : 'btn btn-coral btn-big'} data-testid="room-start" onClick={() => { if (!saved || window.confirm('להתחיל סיבוב חדש? הסיבוב הפתוח יימחק.')) start(diff); }}>{saved ? 'סיבוב חדש' : 'נכנסים לחדר'}</button>
        </div>
      </div>
    );
  }
  /* ---- the end ---- */
  if (view.k === 'end' && end) {
    const stars = runStars(end.run); const go = next && isOpen(end.profile, next.id); const missing = next && !go ? next.needStars - totalStars(end.profile) : 0; const old = best[end.run.diff];
    const share = `יצאנו מ"${room.title}" ב־${mmss(end.run.elapsed)} עם ${stars} מתוך ${ROOM_STARS} כוכבים ברמה "${DIFF[end.run.diff].title}". מי יוצא מהר יותר?\n${window.location.href.split('#')[0]}`;
    return (
      <div className="wide room-end screen-enter" data-testid="room-end">
        <div className="room-end-art"><Scene room={room.id} lit={[true, true, true, true]} open /></div>
        <div className="room-end-body">
          <p className="kicker">{room.title} · {DIFF[end.run.diff].title}</p><h1 tabIndex={-1} data-focus>יצאתם!</h1><p className="room-story">{room.ending}</p>
          <dl className="room-stats"><div><dt>כוכבים</dt><dd data-testid="end-stars">{stars}<small>/{ROOM_STARS}</small></dd></div><div><dt>זמן</dt><dd>{mmss(end.run.elapsed)}</dd></div><div><dt>רמזים</dt><dd>{end.run.puzzles.reduce((a, p) => a + p.hints, 0)}</dd></div></dl>
          {old && end.gains.better ? <p className="rw-up"><Icon name="chart" size={22} /> {stars > old.stars ? `שיפור של ${stars - old.stars} כוכבים מהשיא הקודם` : `מהירים ב־${mmss(old.seconds - end.run.elapsed)} מהשיא הקודם`}</p> : null}
          <RewardPanel gains={end.gains} profile={end.profile} saved={end.saved} />
          <ul className="room-break panel">{room.objects.map((o, i) => <li key={o.id}><span>{KINDS[o.kind].title}<small>{mmss(end.run.puzzles[i].seconds)}</small></span><span role="img" aria-label={`${end.run.puzzles[i].stars} כוכבים`}>{[0, 1, 2].map((s) => <Star key={s} on={s < end.run.puzzles[i].stars} size={20} />)}</span></li>)}</ul>
          {stars < ROOM_STARS ? <p className="room-tip">כוכב אובד על כל טעות או רמז. בסיבוב הבא החידות יהיו אחרות.</p> : null}
          {missing > 0 && next ? <p className="room-tip"><Icon name="lock" size={17} /> {missing === 1 ? 'עוד כוכב אחד פותח' : `עוד ${missing} כוכבים פותחים`} את "{next.title}".</p> : null}
          <div className="room-end-cta">{go ? <button type="button" className="btn btn-coral btn-big" data-testid="next-room" onClick={onNext}>לחדר הבא</button> : null}<button type="button" className={go ? 'btn btn-teal btn-big' : 'btn btn-coral btn-big'} data-testid="room-again" onClick={() => { put(null); setView({ k: 'brief' }); }}><Icon name="refresh" size={20} /> סיבוב נוסף</button>
            <button type="button" className="btn btn-ghost" onClick={() => { void shareText(share).then((r) => setNote(r === 'copied' ? 'התוצאה הועתקה. אפשר להדביק בכל צ׳אט.' : r === 'failed' ? 'השיתוף לא הצליח בדפדפן הזה.' : null)); }}><Icon name="share" size={19} /> שיתוף התוצאה</button><button type="button" className="btn btn-ghost" data-testid="room-exit" onClick={onExit}>חזרה ללובי</button></div>
          <p role="status" className="room-note">{note}</p>
        </div>
      </div>
    );
  }
  if (!run) return null;
  const clock = limit !== null && !run.overtime ? { text: mmss(Math.max(0, left ?? 0)), hot: (left ?? 999) <= 60 } : { text: mmss(run.elapsed), hot: false };
  const timeDialog = timeUp ? (
    <Sheet title="הזמן נגמר" onClose={() => { put({ ...run, overtime: true }); setTimeUp(false); }} testId="time-up"><p>הדלת עדיין נעולה, אבל עוד לא הפסדתם. אפשר להמשיך בלי שעון (ובלי הבונוס על הזמן), או להתחיל סיבוב חדש.</p><p>פתרתם {run.puzzles.filter((p) => p.solved).length} מתוך 4 חידות.</p>
      <button type="button" className="btn btn-coral btn-big" data-autofocus data-testid="overtime" onClick={() => { put({ ...run, overtime: true }); setTimeUp(false); }}>ממשיכים בלי שעון</button><button type="button" className="btn btn-ghost btn-wide" onClick={() => start(run.diff)}>סיבוב חדש</button></Sheet>) : null;

  /* ---- a puzzle ---- */
  if (view.k === 'puzzle') {
    const o = room.objects[view.i];
    return <><PuzzleScreen key={`${run.id}-${view.i}`} puzzle={puzzles[view.i]} run={run.puzzles[view.i]} name={o.name} intro={o.intro} freeHint={run.diff === 'easy'} clock={clock} digit={run.digits[view.i]} onChange={change} onBack={() => setView({ k: 'scene' })} onDone={() => setView({ k: 'scene' })} />{timeDialog}</>;
  }
  /* ---- the room itself ---- */
  const lit = run.puzzles.map((p) => p.solved); const n = lit.filter(Boolean).length; const ready = n === 4;
  return (
    <div className="room wide screen-enter" data-testid="room" data-solved={n}>
      <header className="hud frame-bar"><button type="button" className="ui-icon" aria-label="יציאה ללובי, הסיבוב נשמר" data-testid="room-leave" onClick={onExit}><Icon name="back" /></button>
        <div className="frame-title"><b tabIndex={-1} data-focus>{room.title}</b><span className="frame-dots" role="img" aria-label={`נפתרו ${n} מתוך 4`}>{lit.map((x, i) => <i key={i} className={x ? 'on' : ''} />)}</span></div>
        <span className={`frame-num${clock.hot ? ' hot' : ''}`} data-testid="clock"><Icon name="clock" size={17} /><b>{clock.text}</b></span><SettingsButton /></header>
      <div className={`room-scene${ready ? ' ready' : ''}`}>
        <Scene room={room.id} lit={lit} />
        {room.objects.map((o, i) => <button type="button" key={o.id} className={`hot-spot${lit[i] ? ' done' : ''}`} style={{ left: `${o.x}%`, top: `${o.y}%`, width: `${o.w}%`, height: `${o.h}%` }} data-testid={`obj-${o.id}`} aria-label={lit[i] ? `${o.name}: נפתר, הספרה ${run.digits[i]}` : `${o.name}: ${KINDS[o.kind].title}`} onClick={() => { if (lit[i]) { setNote(`${o.name}: הספרה ${run.digits[i]}`); return; } setNote(null); sfx.tap(); setView({ k: 'puzzle', i }); }}><span className="ring">{lit[i] ? <b>{run.digits[i]}</b> : null}</span><em>{o.name}</em></button>)}
        <button type="button" className="hot-spot exit" style={{ left: `${room.exit.x}%`, top: `${room.exit.y}%`, width: `${room.exit.w}%`, height: `${room.exit.h}%` }} data-testid="exit" aria-label={`${room.exitName}: ${ready ? 'מוכנה לקוד' : 'נעולה'}`} onClick={() => { if (!ready) { sfx.knock(0); setNote(`${room.exitName}: נעול. חסרות עוד ${4 - n === 1 ? 'ספרה אחת' : `${4 - n} ספרות`}.`); return; } setLock(true); }}><span className="ring"><Icon name="lock" size={24} /></span></button>
      </div>
      <div className="room-panel">
        <p className="room-goal" role="status" aria-live="polite">{note ?? (ready ? 'יש לכם ארבע ספרות. עכשיו צריך לגלות באיזה סדר הן נכנסות.' : n === 0 ? 'חפשו בחדר ארבעה חפצים. כל אחד מסתיר חידה וספרה.' : `יפה. עוד ${4 - n === 1 ? 'חפץ אחד' : `${4 - n} חפצים`}, והדלת שלכם.`)}</p>
        <ul className="room-list">{room.objects.map((o, i) => <li key={o.id}><button type="button" disabled={lit[i]} onClick={() => setView({ k: 'puzzle', i })}><span><b>{o.name}</b><small>{KINDS[o.kind].title}</small></span>{lit[i] ? <strong>{run.digits[i]}</strong> : <Icon name="next" size={20} />}</button></li>)}</ul>
        {ready ? <button type="button" className="btn btn-coral btn-big" data-testid="open-lock" onClick={() => setLock(true)}><Icon name="unlock" size={20} /> פותחים את המנעול</button> : null}
        {saveFailed ? <p className="rw-warn">הדפדפן חוסם שמירה. אם תסגרו את הדף, הסיבוב יאבד.</p> : null}
      </div>
      {lock ? <FinalLock room={room} run={run} onTry={(ok) => { if (ok) finish(); else put({ ...run, lockTries: run.lockTries + 1 }); }} onClose={() => setLock(false)} /> : null}
      {timeDialog}
    </div>
  );
}

function FinalLock({ room, run, onTry, onClose }: { room: RoomDef; run: Run; onTry: (ok: boolean) => void; onClose: () => void }) {
  const wipe = useRef(0); const [code, setCode] = useState<number[]>([]); const [msg, setMsg] = useState(''); const [bad, setBad] = useState(0); const want = room.finalOrder.map((i) => run.digits[i]);
  const press = (i: number) => {
    const d = run.digits[i]; if (code.length > 3) { window.clearTimeout(wipe.current); setCode([d]); sfx.tap(); return; } if (code.includes(d)) { setCode(code.filter((x) => x !== d)); sfx.slide(); return; } const next = [...code, d]; setCode(next); sfx.tap(); if (next.length < 4) return;
    if (next.every((x, k) => x === want[k])) { sfx.unlock(); onTry(true); return; }
    const ok = next.filter((x, k) => x === want[k]).length; sfx.bad(); buzz([50, 40, 50]); setBad(bad + 1); setMsg(ok ? `${ok === 1 ? 'ספרה אחת כבר' : `${ok} ספרות כבר`} במקום הנכון.` : 'אף ספרה לא במקום. הביטו שוב בתמונה.'); onTry(false); wipe.current = window.setTimeout(() => setCode([]), 650);
  };
  return (
    <Sheet title={room.exitName} onClose={onClose} testId="final-lock">
      <p className="lock-clue">{room.finalClue}</p>
      <div className="lock-scene"><Scene whole room={room.id} lit={[true, true, true, true]} /></div>
      <div key={bad} className={`bd-code${bad ? ' shake' : ''}`} dir="ltr" aria-label={`הקוד: ${code.join(' ') || 'ריק'}`}>{[0, 1, 2, 3].map((i) => <span key={i} className={code[i] ? 'on' : ''}>{code[i] ?? ''}</span>)}</div>
      <p role="status" className="lock-msg">{msg}{run.lockTries >= 2 ? <><br />{room.finalHint}</> : null}</p>
      <div className="lock-keys">{room.objects.map((o, i) => <button type="button" key={o.id} data-testid={`lock-${i}`} aria-pressed={code.includes(run.digits[i])} onClick={() => press(i)}><b>{run.digits[i]}</b><small>{o.name}</small></button>)}</div>
    </Sheet>
  );
}
