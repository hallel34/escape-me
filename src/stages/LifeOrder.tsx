import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import type { StagePlayerProps, StageEditorProps, LifeOrderContent } from '../types';
import { PairsListField } from '../components/ui';
import { Icon } from '../ui/icons';
import { isWebGLAvailable } from '../lib/webgl';
import { Msg } from './Msg';
import './stages.css';
import './life-order.css';

const LazyLifeOrderRace = lazy(() => import('../three/LifeOrderRace'));

function shuffledIndices(n: number): number[] {
  const arr = Array.from({ length: n }, (_, i) => i);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  // avoid accidentally presenting already-solved order for n>1
  if (n > 1 && arr.every((v, i) => v === i)) {
    [arr[0], arr[1]] = [arr[1], arr[0]];
  }
  return arr;
}

function LifeOrder2D({ content, celebrantName, api }: StagePlayerProps<LifeOrderContent>) {
  const total = content.stations.length;
  const displayOrder = useMemo(() => shuffledIndices(total), [total]);
  const [doneCount, setDoneCount] = useState(0);
  const [doneSet, setDoneSet] = useState<Set<number>>(() => new Set());
  const [shakingOrig, setShakingOrig] = useState<number | null>(null);
  const [carDisplayIdx, setCarDisplayIdx] = useState<number | null>(null);
  const [completed, setCompleted] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'good' | 'bad'; text: string; n: number } | null>(null);
  const finishedRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => { timers.forEach((t) => window.clearTimeout(t)); };
  }, []);

  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
  };

  const handleTap = (origIdx: number, displayIdx: number) => {
    if (completed || doneSet.has(origIdx)) return;
    if (origIdx === doneCount) {
      const nextDone = new Set(doneSet);
      nextDone.add(origIdx);
      setDoneSet(nextDone);
      setCarDisplayIdx(displayIdx);
      const nextCount = doneCount + 1;
      setDoneCount(nextCount);
      api.addPoints(30); // same reward as a gate in the 3D race: both land in one league
      api.feedback('good');
      setMsg({ kind: 'good', n: nextCount, text: 'נכון! ומה קרה אחרי זה?' });
      if (nextCount >= total) {
        setCompleted(true);
        later(() => {
          if (!finishedRef.current) { finishedRef.current = true; api.finish(); }
        }, 1100);
      }
    } else {
      api.addPoints(-20);
      api.feedback('bad');
      // every open station is later than the one we wait for, so this is always true and never names the answer
      setMsg((m) => ({ kind: 'bad', n: (m?.n ?? 0) + 100, text: `זה קרה מאוחר יותר. ${doneCount === 0 ? 'חפשו את הדבר הכי מוקדם ברשימה.' : 'מה קרה מיד אחרי התחנה האחרונה שסידרתם?'}` }));
      setShakingOrig(origIdx);
      later(() => setShakingOrig((cur) => (cur === origIdx ? null : cur)), 500);
    }
  };

  return (
    <div className="st life-wrap">
      <div className="note">{content.instructions}</div>
      {completed ? (
        <div className="st-win life-success pop-in">
          <Icon name="check" />
          <h3>כל המסלול מסודר!</h3>
          <p>המכונית עברה בכל {total} התחנות לפי הסדר.</p>
        </div>
      ) : (
        <>
          <div className="st-bar" aria-hidden="true">
            <span>תחנות במקום</span>
            <div className="st-track"><i style={{ width: `${total ? (doneCount / total) * 100 : 0}%` }} /></div>
            <b dir="ltr">{doneCount}/{total}</b>
          </div>
          <div className="life-path" role="group" aria-label={`תחנות החיים של ${celebrantName}`}>
            <div className="life-road" aria-hidden="true">
              <svg className="life-car" viewBox="0 0 24 40" style={{ top: `${carDisplayIdx === null ? 0 : ((carDisplayIdx + 0.5) / total) * 100}%` }}>
                <rect x="1" y="7" width="4" height="8" rx="1.500" fill="#0C090E" /><rect x="19" y="7" width="4" height="8" rx="1.500" fill="#0C090E" /><rect x="1" y="26" width="4" height="8" rx="1.500" fill="#0C090E" /><rect x="19" y="26" width="4" height="8" rx="1.500" fill="#0C090E" />
                <rect x="3" y="1" width="18" height="38" rx="7" fill="#E0AE57" /><path d="M6 13q6-4 12 0l-1.500 5h-9z" fill="#2A2031" /><path d="M7.500 28h9l1 4q-5.500 2.500-11 0z" fill="#2A2031" /><path d="M6.500 3.500h3M14.500 3.500h3" stroke="#FFF3D0" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </div>
            {displayOrder.map((origIdx, displayIdx) => {
              const st = content.stations[origIdx];
              const isDone = doneSet.has(origIdx);
              return (
                <button
                  key={origIdx}
                  type="button"
                  className={`life-station${isDone ? ' is-done' : ''}${shakingOrig === origIdx ? ' shake' : ''}`}
                  onClick={() => handleTap(origIdx, displayIdx)}
                >
                  <span className="life-station-emoji" aria-hidden="true">{st.emoji}</span>
                  <span className="life-station-label">{st.label}</span>
                  {isDone ? <span className="life-check pop-in" aria-label={`תחנה מספר ${origIdx + 1}`}>{origIdx + 1}</span> : null}
                </button>
              );
            })}
          </div>
          <div className="st-slot life-say">
            {msg ? <Msg kind={msg.kind} n={msg.n}>{msg.text}</Msg> : <p className="muted">הקישו על מה שקרה ראשון, ואז על מה שבא אחריו.</p>}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * v3 flagship: with WebGL the stage is a real 3D car race (gates = life
 * stations). Without WebGL the original 2D path game above stays untouched.
 */
const SIMPLE_KEY = 'escapeme.lifeorder.simple';
const readSimple = (): boolean => { try { return sessionStorage.getItem(SIMPLE_KEY) === '1'; } catch { return false; } };
const writeSimple = (v: boolean) => { try { sessionStorage.setItem(SIMPLE_KEY, v ? '1' : '0'); } catch { /* best effort */ } };

export function Player(props: StagePlayerProps<LifeOrderContent>) {
  const webgl = isWebGLAvailable();
  const [simple, setSimple] = useState<boolean>(() => !webgl || readSimple());
  const choose = (v: boolean) => { writeSimple(v); props.api.restart?.(); setSimple(v); };
  if (webgl && !simple) {
    return (
      <Suspense fallback={<div className="panel pop-in" style={{ textAlign: 'center', fontWeight: 700 }}>טוען את המירוץ…</div>}>
        <LazyLifeOrderRace {...props} onSimpleMode={() => choose(true)} />
      </Suspense>
    );
  }
  return (
    <>
      <LifeOrder2D {...props} />
      {webgl && (
        <button type="button" className="btn btn-ghost life-back-race" data-testid="race-back" onClick={() => choose(false)}>חזרה למירוץ התלת־ממדי</button>
      )}
    </>
  );
}

export function Editor({ content, onChange }: StageEditorProps<LifeOrderContent>) {
  return (
    <div>
      <PairsListField
        label="תחנות החיים"
        values={content.stations}
        onChange={(stations) => onChange({ ...content, stations })}
      />
      <p className="field-hint" style={{ fontSize: 13, color: 'var(--ink-soft)' }}>הסדר ברשימה הוא הסדר הכרונולוגי הנכון בחייה — התחנה הראשונה ברשימה היא המוקדמת ביותר. במשחק התחנות יוצגו מעורבבות.</p>
    </div>
  );
}
