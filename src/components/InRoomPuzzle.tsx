import { useEffect, useRef, useState } from 'react';
import type { InRoomPuzzle as InRoomPuzzleT, StageApi } from '../types';
import { Icon } from '../ui/icons';
import { Msg } from '../stages/Msg';
import '../stages/stages.css';
import '../world/world-ui.css';

/**
 * A stage solved AT the object in the house (v5 "גם וגם" delivery):
 * a code lock on the object, a riddle hidden behind it, or a thorough
 * search. Uses the shared StageApi, so scoring / hints / finish flow
 * behave exactly like the classic mini-games.
 */
export default function InRoomPuzzle({
  puzzle,
  hotspotLabel,
  roomLabel,
  api,
}: {
  puzzle: InRoomPuzzleT;
  hotspotLabel: string;
  roomLabel: string;
  api: StageApi;
}) {
  const [digits, setDigits] = useState('');
  const [shake, setShake] = useState(0);
  const [wrongPick, setWrongPick] = useState<number | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [searchStage, setSearchStage] = useState<'idle' | 'searching' | 'done'>('idle');
  const [solved, setSolved] = useState(false);
  const solvedRef = useRef(false);
  const digitsRef = useRef('');
  /** true while a full (wrong / right) code is being judged — extra presses are ignored, so one code costs one penalty */
  const busyRef = useRef(false);
  /** short red "wrong" state of the lock / the options + its message */
  const [wrongMsg, setWrongMsg] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const msgTimerRef = useRef(0);
  const timersRef = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => { timersRef.current.push(window.setTimeout(fn, ms)); };
  useEffect(() => () => { timersRef.current.forEach((t) => window.clearTimeout(t)); window.clearTimeout(msgTimerRef.current); }, []);

  const codeLen = (puzzle.code ?? '123').length;

  const solve = () => {
    if (solvedRef.current) return;
    solvedRef.current = true;
    api.addPoints(40);
    api.feedback('good');
    setSolved(true);
  };

  const fail = (points: number, msg: string) => {
    api.addPoints(points);
    api.feedback('bad'); // vibration (the shared buzz helper) + the stage's own bad-feedback
    setShake((s) => s + 1);
    setWrongMsg(msg);
    setBad(true);
    later(() => setBad(false), 1400);
    window.clearTimeout(msgTimerRef.current);
    msgTimerRef.current = window.setTimeout(() => setWrongMsg(null), 6000); // the red flash is short, the advice stays long enough to read
  };

  const pressDigit = (d: string) => {
    if (solved || busyRef.current) return;
    // v10: side effects (penalty, solve) run ONCE per key press — they used to sit inside the
    // state updater, which React may call twice (a wrong code could be charged double).
    const next = (digitsRef.current + d).slice(0, codeLen);
    digitsRef.current = next;
    setDigits(next);
    if (next.length < codeLen) return;
    busyRef.current = true;
    if (next === puzzle.code) later(solve, 180);
    else {
      fail(-15, 'לא נכון, נסו שוב. קראו שוב את הרמז למעלה, ובדקו אם יש בתיק פתק עם ספרות.');
      later(() => { digitsRef.current = ''; setDigits(''); busyRef.current = false; }, 450);
    }
  };

  const pickOption = (i: number) => {
    if (solved) return;
    if (i === puzzle.correctIndex) solve();
    else { setWrongPick(i); setPicked((v) => new Set(v).add(i)); fail(-10, 'לא נכון, נסו שוב. קראו את החידה שוב, ופסלו קודם את מה שבטוח לא מתאים.'); }
  };

  const startSearch = () => {
    if (searchStage !== 'idle') return;
    setSearchStage('searching');
    later(() => { setSearchStage('done'); solve(); }, 1600); // cancelled if the player walks away mid-search
  };

  return (
    <div className="st inroom-card" data-testid="inroom-puzzle">
      <div className="note">
        <span className="inroom-where">{roomLabel} · {hotspotLabel}</span>
        <p className="inroom-prompt">{puzzle.prompt}</p>
      </div>

      {!solved && puzzle.kind === 'code' && (
        <>
          <div className={`inroom-lock${shake ? ' shake' : ''}${bad ? ' is-wrong' : ''}`} key={shake}>
            <div className="inroom-display" data-testid="inroom-display" aria-label="הקוד שהוזן" dir="ltr">
              {Array.from({ length: codeLen }).map((_, i) => (
                <span key={i} className={`inroom-digit${digits[i] ? ' filled' : ''}`}>{digits[i] ?? '•'}</span>
              ))}
            </div>
            {/* dir=ltr: a phone keypad reads 1 2 3 / 4 5 6 / 7 8 9 / ⌫ 0 in every language — RTL must not mirror it */}
            <div className="inroom-keypad" dir="ltr" data-testid="inroom-keypad">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0'].map((k) => (
                <button
                  key={k}
                  type="button"
                  className="inroom-key"
                  data-key={k}
                  aria-label={k === '⌫' ? 'מחיקת ספרה' : k}
                  onClick={() => { if (k === '⌫') { if (busyRef.current) return; digitsRef.current = digitsRef.current.slice(0, -1); setDigits(digitsRef.current); } else pressDigit(k); }}
                >
                  {k}
                </button>
              ))}
            </div>
          </div>
          <div className="st-slot" data-testid="inroom-wrong">
            {wrongMsg ? <Msg kind="bad" n={shake}>{wrongMsg}</Msg> : <p className="muted" style={{ textAlign: 'center' }}>המנעול נפתח מעצמו כשהקוד נכון.</p>}
          </div>
        </>
      )}

      {!solved && puzzle.kind === 'riddle' && (
        <>
          <div className={`inroom-options${shake ? ' shake' : ''}`} key={shake}>
            {(puzzle.options ?? []).map((opt, i) => (
              <button
                key={i}
                type="button"
                className={`inroom-option${picked.has(i) ? ' wrong' : ''}`}
                data-option={i}
                disabled={wrongPick === i}
                onClick={() => pickOption(i)}
              >
                <span>{opt}</span>{picked.has(i) ? <small>ניסיתם</small> : null}
              </button>
            ))}
          </div>
          <div data-testid="inroom-wrong">{wrongMsg ? <Msg kind="bad" n={shake}>{wrongMsg}</Msg> : null}</div>
        </>
      )}

      {!solved && puzzle.kind === 'search' && (
        searchStage === 'searching' ? (
          <div className="inroom-searching" role="status">מחפשים בכל הפינות…<div className="st-track"><i /></div></div>
        ) : (
          <button type="button" className="btn btn-coral btn-big" onClick={startSearch}><Icon name="eye" /> חיפוש יסודי</button>
        )
      )}

      {solved && (
        <div className="st-win inroom-success pop-in">
          <Icon name={puzzle.kind === 'code' ? 'unlock' : 'check'} />
          <h3>{puzzle.successText}</h3>
          <button type="button" className="btn btn-coral btn-big" data-testid="inroom-finish" onClick={() => api.finish()}>סיימתי, חזרה לבית</button>
        </div>
      )}
    </div>
  );
}
