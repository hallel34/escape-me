import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Puzzle } from './puzzles';
import { KINDS, SKILL_NAME, hintsFor } from './puzzles';
import type { PuzzleRun } from './run';
import { Board, answerLine } from './boards';
import { Icon } from '../ui/icons';
import { SettingsButton } from '../ui/SettingsSheet';
import { Star } from '../show/art';
import { starsFor } from '../show/engine';
import { sfx } from '../lib/sfx';
import { feedbackBuzz } from '../lib/device';

export const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s) % 60).padStart(2, '0')}`;
const seenHow = (k: string): boolean => { try { return localStorage.getItem('escapeme.how.' + k) === '1'; } catch { return true; } };
const markHow = (k: string) => { try { localStorage.setItem('escapeme.how.' + k, '1'); } catch { /* shown again next time */ } };

/** One puzzle: objective, board, messages, three graded hints, and the "how it worked" card at the end. */
export default function PuzzleScreen({ puzzle, run, name, intro, freeHint, clock, digit, onChange, onBack, onDone }: {
  puzzle: Puzzle; run: PuzzleRun; name: string; intro?: string; freeHint: boolean; clock: { text: string; hot: boolean } | null; digit?: number;
  onChange: (r: PuzzleRun) => void; onBack: () => void; onDone: () => void;
}) {
  const info = KINDS[puzzle.kind]; const hints = useMemo(() => hintsFor(puzzle), [puzzle]);
  const [msg, setMsg] = useState<{ id: number; kind: 'bad' | 'good' | 'info'; text: string } | null>(null);
  const [how, setHow] = useState(() => !seenHow(puzzle.kind)); const [solved, setSolved] = useState(run.solved);
  // the ref is the truth: several events can arrive before React renders again
  const state = useRef(run); const done = useRef(run.solved);
  const put = useCallback((p: Partial<PuzzleRun>) => { state.current = { ...state.current, ...p }; onChange(state.current); }, [onChange]);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { window.scrollTo(0, 0); title.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => { if (solved) return; const t = window.setInterval(() => { if (document.visibilityState === 'visible') put({ seconds: state.current.seconds + 1 }); }, 1000); return () => window.clearInterval(t); }, [solved, put]);

  const paid = (h: number) => Math.max(0, h - (freeHint ? 1 : 0));
  const potential = starsFor(state.current.mistakes, paid(state.current.hints));
  const solve = useCallback(() => {
    if (done.current) return; done.current = true; feedbackBuzz('good'); sfx.unlock();
    put({ solved: true, stars: starsFor(state.current.mistakes, Math.max(0, state.current.hints - (freeHint ? 1 : 0))) });
    setMsg({ id: Date.now(), kind: 'good', text: 'פתרתם!' }); window.setTimeout(() => setSolved(true), 650);
  }, [put, freeHint]);
  const slip = useCallback((text: string) => { if (done.current) return; feedbackBuzz('bad'); sfx.bad(); put({ mistakes: state.current.mistakes + 1 }); setMsg({ id: Date.now(), kind: 'bad', text }); }, [put]);
  const say = useCallback((text: string) => setMsg({ id: Date.now(), kind: 'info', text }), []);
  const remember = useCallback((m: unknown) => put({ board: m }), [put]);
  const api = useMemo(() => ({ solve, slip, say, remember, memo: run.board, locked: solved || done.current }), [solve, slip, say, remember, run.board, solved]);
  const lastHint = useRef(0);
  const hint = () => { if (state.current.hints >= 3 || done.current || Date.now() - lastHint.current < 1200) return; lastHint.current = Date.now(); // a double tap is one hint
    put({ hints: state.current.hints + 1 }); sfx.tick(); };
  const nextFree = freeHint && run.hints === 0;

  return (
    <div className="frame wide pz screen-enter" data-testid="puzzle" data-kind={puzzle.kind}>
      <header className="hud frame-bar">
        <button type="button" className="ui-icon" aria-label="חזרה לחדר" data-testid="puzzle-back" onClick={onBack}><Icon name="back" /></button>
        <div className="frame-title"><b>{info.title}</b><small>{name}</small></div>
        <span className="pz-stars" role="img" aria-label={`אפשר עוד לקבל ${potential === 1 ? 'כוכב אחד' : `${potential} כוכבים`}`}>{[0, 1, 2].map((i) => <Star key={i} on={i < potential} size={20} />)}</span>
        {clock ? <span className={`frame-num${clock.hot ? ' hot' : ''}`} data-testid="clock"><Icon name="clock" size={17} /><b>{clock.text}</b></span> : <SettingsButton />}
      </header>
      <aside className="frame-side pz-side">
        <div className="pz-goal"><h1 ref={title} tabIndex={-1}>{info.goal}</h1>{intro ? <p className="pz-intro">{intro}</p> : null}</div>
        {!solved ? <div className="pz-help">
          <button type="button" className="btn btn-hint" data-testid="hint" disabled={run.hints >= 3} onClick={hint}><Icon name="bulb" size={19} /> {run.hints >= 3 ? 'אין עוד רמזים' : nextFree ? 'רמז חינם' : `רמז ${run.hints + 1} מתוך 3`}</button>
          <button type="button" className="btn btn-hint" aria-expanded={how} onClick={() => { setHow(!how); markHow(puzzle.kind); }}>איך פותרים?</button>
        </div> : null}
        {how && !solved ? <div className="pz-how pop-in"><p>{info.how}</p><button type="button" className="btn btn-ghost" onClick={() => { setHow(false); markHow(puzzle.kind); }}>הבנתי</button></div> : null}
        {run.hints > 0 && !solved ? <ol className="pz-hints" data-testid="hints">{hints.slice(0, run.hints).map((h) => <li key={h}>{h}</li>)}</ol> : null}
      </aside>
      <main className="frame-main">
        <div className="pz-msg" role="status" aria-live="polite">{msg ? <p key={msg.id} className={msg.kind}><Icon name={msg.kind === 'bad' ? 'refresh' : msg.kind === 'good' ? 'check' : 'bulb'} size={19} /> {msg.text}</p> : null}</div>
        {solved ? (
          <section className="panel pz-done" data-testid="puzzle-done">
            <div className="pz-done-stars" role="img" aria-label={`${state.current.stars} כוכבים מתוך 3`} data-stars={state.current.stars}>{[0, 1, 2].map((i) => <span key={i} style={{ animationDelay: `${i * 0.14}s` }}><Star on={i < state.current.stars} size={i === 1 ? 72 : 56} /></span>)}</div>
            <h2>{state.current.stars === 3 ? 'מושלם!' : state.current.stars === 2 ? 'יפה מאוד!' : 'פתרתם!'}</h2>
            <p className="pz-answer">{answerLine(puzzle)}</p>
            {digit !== undefined ? <p className="pz-digit"><span>מאחורי {name} התגלתה הספרה</span><b data-testid="digit">{digit}</b></p> : null}
            <p className="pz-learn"><b>{SKILL_NAME[info.skill]}</b>{info.learned}</p>
            <button type="button" className="btn btn-coral btn-big" data-testid="puzzle-next" autoFocus onClick={onDone}>ממשיכים</button>
          </section>
        ) : <div className="pz-board"><Board p={puzzle} api={api} /></div>}
      </main>
    </div>
  );
}
