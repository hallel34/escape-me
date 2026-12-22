import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { dailyFor, localDate } from './rooms';
import { KINDS, makePuzzle } from './puzzles';
import type { PuzzleRun, Run } from './run';
import { clearRun, loadRun, newRun, onRunElsewhere, runStars, saveRun } from './run';
import PuzzleScreen, { mmss } from './PuzzleScreen';
import { Icon } from '../ui/icons';
import { Star } from '../show/art';
import type { Gains } from '../meta/profile';
import { finishRun, liveStreak, loadProfile } from '../meta/profile';
import { RewardPanel } from '../meta/Reward';
import { sfx } from '../lib/sfx';
import { shareText } from '../show/certificate';
import './rooms.css';

export const hebrewDate = (iso: string) => new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long' }).format(new Date(`${iso}T12:00:00`));
const LVL = ['קל', 'בינוני', 'קשה'];

/** Three puzzles a day, the same for everyone. Counts once per date; an unfinished one waits until midnight. */
export default function DailyPlay({ onExit }: { onExit: () => void }) {
  const [date] = useState(() => localDate()); const items = useMemo(() => dailyFor(date), [date]);
  const [profile, setProfile] = useState(loadProfile); const doneStars = profile.daily.days[date];
  const [run, setRunState] = useState<Run>(() => { const r = loadRun('daily'); return r && r.date === date ? r : newRun('daily', 'normal', 3, items[0].seed, date); }); const ref = useRef(run);
  const [open, setOpen] = useState<number | null>(null); const [end, setEnd] = useState<{ gains: Gains; saved: boolean; run: Run } | null>(null); const [note, setNote] = useState('');
  const put = useCallback((r: Run) => { ref.current = r; setRunState(r); saveRun(r); }, []);
  useEffect(() => onRunElsewhere('daily', (r) => { if (r && r.date === date) { ref.current = r; setRunState(r); } else if (!r) { const p = loadProfile(); if (p.daily.days[date] !== undefined) { setProfile(p); setOpen(null); } } }), [date]);
  const puzzles = useMemo(() => items.map((x) => makePuzzle(x.kind, x.level, x.seed, x.theme)), [items]);
  const idx = open ?? 0; const change = useCallback((p: PuzzleRun) => { const r = ref.current; const puzzles2 = r.puzzles.map((x, j) => (j === idx ? p : x)); put({ ...r, puzzles: puzzles2, elapsed: puzzles2.reduce((a, x) => a + x.seconds, 0) }); }, [put, idx]);
  useEffect(() => { window.scrollTo(0, 0); }, [open, end]);
  const next = () => {
    const r = ref.current; const i = r.puzzles.findIndex((p) => !p.solved); if (i >= 0) { setOpen(i); return; }
    const res = finishRun({ type: 'daily', runId: r.id, date, stars: runStars(r), seconds: r.elapsed, solved: items.map((x, k) => ({ kind: x.kind, stars: r.puzzles[k].stars })), at: Date.now() });
    clearRun('daily'); setProfile(res.profile); setEnd({ gains: res.gains, saved: res.saved, run: r }); setOpen(null); sfx.fanfare();
  };
  if (open !== null) return <PuzzleScreen key={open} puzzle={puzzles[open]} run={run.puzzles[open]} name={`האתגר היומי · ${open + 1} מתוך 3`} freeHint={false} clock={{ text: mmss(run.elapsed), hot: false }} onChange={change} onBack={() => setOpen(null)} onDone={next} />;
  const streak = liveStreak(profile, date); const started = run.puzzles.some((p) => p.solved || p.seconds); const finished = !!end || doneStars !== undefined; const cur = run.puzzles.findIndex((p) => !p.solved);
  const share = end ? `האתגר היומי של EscapeMe · ${hebrewDate(date)}\n${end.run.puzzles.map((p) => '★'.repeat(p.stars) + '☆'.repeat(3 - p.stars)).join('  ')}  ב־${mmss(end.run.elapsed)}\n${window.location.href.split('#')[0]}` : '';
  return (
    <div className="daily screen-enter" data-testid="daily" data-done={finished}>
      <div className="intro-top"><button type="button" className="ui-icon" aria-label="חזרה ללובי" onClick={onExit}><Icon name="back" /></button><span className="streak-pill"><Icon name="flame" size={20} /> {streak === 0 ? 'עוד אין רצף' : streak === 1 ? 'יום ראשון ברצף' : `${streak} ימים ברצף`}</span></div>
      <p className="kicker">{hebrewDate(date)}</p><h1>האתגר היומי</h1>
      <p className="room-story">{finished ? 'סיימתם להיום. אתגר חדש מחכה מחר.' : 'שלוש חידות, אותן חידות לכולם. מי ששומר על רצף של ימים מרוויח יותר.'}</p>
      <ol className="daily-list">{items.map((x, i) => { const st = end ? end.run.puzzles[i] : run.puzzles[i]; return <li key={i} className={st.solved ? 'done' : ''}><b>{KINDS[x.kind].title}</b><small>{LVL[i]}</small>{st.solved ? <span role="img" aria-label={`${st.stars} כוכבים`}>{[0, 1, 2].map((k) => <Star key={k} on={k < st.stars} size={22} />)}</span> : null}</li>; })}</ol>
      {end ? <><p className="daily-sum">{runStars(end.run)} מתוך 9 כוכבים, ב־{mmss(end.run.elapsed)}</p><RewardPanel gains={end.gains} profile={profile} saved={end.saved} /><button type="button" className="btn btn-coral btn-big" data-testid="daily-share" onClick={() => { void shareText(share).then((r) => setNote(r === 'copied' ? 'התוצאה הועתקה. אפשר להדביק בכל צ׳אט.' : r === 'failed' ? 'השיתוף לא הצליח בדפדפן הזה.' : '')); }}><Icon name="share" size={20} /> שיתוף התוצאה</button><p role="status" className="room-note">{note}</p></>
        : finished ? <p className="daily-sum">התוצאה שלכם היום: {doneStars} מתוך 9 כוכבים</p>
          : <button type="button" className="btn btn-coral btn-big" data-testid="daily-start" onClick={() => { if (cur < 0) next(); else setOpen(cur); }}><Icon name="play" size={20} /> {started ? 'ממשיכים' : 'מתחילים'}</button>}
      {finished ? <button type="button" className="btn btn-ghost btn-wide" onClick={onExit}>חזרה ללובי</button> : null}
    </div>
  );
}
