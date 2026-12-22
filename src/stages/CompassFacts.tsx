import { useEffect, useRef, useState } from 'react';
import type { StagePlayerProps, StageEditorProps, CompassContent } from '../types';
import { TextField, NumberField } from '../components/ui';
import { needsOrientationPermission, requestOrientationPermission } from '../lib/device';
import { Icon } from '../ui/icons';
import { Msg } from './Msg';
import './stages.css';
import './compass-facts.css';

type Phase = 'select' | 'aim' | 'sum';

const HOLD_MS = 600;
const WINDOW_DEG = 12;

function norm(h: number): number {
  return ((Math.round(h) % 360) + 360) % 360;
}
function circDiff(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}
function polar(radiusPct: number, deg: number): { left: string; top: string } {
  const rad = (deg * Math.PI) / 180;
  return {
    left: `${50 + radiusPct * Math.sin(rad)}%`,
    top: `${50 - radiusPct * Math.cos(rad)}%`,
  };
}

export function Player({ content, api }: StagePlayerProps<CompassContent>) {
  const [phase, setPhase] = useState<Phase>('select');
  const [selected, setSelected] = useState<number[]>([]);
  const [locked, setLocked] = useState<Set<number>>(new Set());
  const [activeFact, setActiveFact] = useState<number | null>(null);
  const [heading, setHeading] = useState(0);
  const [hold, setHold] = useState(0);
  const [dragMode, setDragMode] = useState(true);
  const [sensorNote, setSensorNote] = useState('גררו את המצפן ימינה ושמאלה, או הפעילו את המצפן של הטלפון.');
  const [sumInput, setSumInput] = useState('');
  const [message, setMessage] = useState<{ text: string; kind: 'bad' | 'good' | 'info' } | null>(null);
  const [success, setSuccess] = useState(false);
  const [shakeSum, setShakeSum] = useState(false);

  const selectedRef = useRef<number[]>([]);
  const lockedRef = useRef<Set<number>>(new Set());
  const finishedRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const dragRef = useRef<{ startX: number; startHeading: number } | null>(null);
  const dragModeRef = useRef(true);
  const sensorActiveRef = useRef(false);
  const sensorGotEventRef = useRef(false);
  const sensorTimerRef = useRef<number | null>(null);
  const headingRef = useRef(0);

  const setHeadingBoth = (h: number) => {
    const n = norm(h);
    headingRef.current = n;
    setHeading(n);
  };
  const setDragModeBoth = (v: boolean) => {
    dragModeRef.current = v;
    setDragMode(v);
  };
  const later = (fn: () => void, ms: number) => {
    timersRef.current.push(window.setTimeout(fn, ms));
  };

  /* ---------- sensor handling ---------- */
  const orientationHandlerRef = useRef<(e: DeviceOrientationEvent) => void>(() => undefined);
  orientationHandlerRef.current = (e: DeviceOrientationEvent) => {
    if (dragModeRef.current) return;
    const ev = e as DeviceOrientationEvent & { webkitCompassHeading?: number };
    let h: number | null = null;
    if (typeof ev.webkitCompassHeading === 'number' && !Number.isNaN(ev.webkitCompassHeading)) {
      h = ev.webkitCompassHeading;
    } else if (e.alpha !== null && e.alpha !== undefined) {
      h = 360 - e.alpha;
    }
    if (h === null || Number.isNaN(h)) return;
    sensorGotEventRef.current = true;
    setSensorNote('המצפן פעיל. סובבו את הטלפון עד שתגיעו ליעד.');
    setHeadingBoth(h);
  };

  const stableHandlerRef = useRef<((e: DeviceOrientationEvent) => void) | null>(null);
  if (stableHandlerRef.current === null) {
    stableHandlerRef.current = (e: DeviceOrientationEvent) => orientationHandlerRef.current(e);
  }

  useEffect(() => {
    const stored = stableHandlerRef.current;
    return () => {
      if (stored) {
        window.removeEventListener('deviceorientation', stored, true);
        window.removeEventListener('deviceorientationabsolute', stored, true);
      }
      if (sensorTimerRef.current !== null) window.clearTimeout(sensorTimerRef.current);
      timersRef.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const enableCompass = async () => {
    setSensorNote('מפעיל מצפן…');
    if (needsOrientationPermission()) {
      const granted = await requestOrientationPermission();
      if (!granted) {
        setSensorNote('לא ניתנה הרשאה למצפן, אז ממשיכים בגרירה.');
        setDragModeBoth(true);
        return;
      }
    }
    const stored = stableHandlerRef.current ?? ((e: DeviceOrientationEvent) => orientationHandlerRef.current(e));
    sensorGotEventRef.current = false;
    sensorActiveRef.current = true;
    window.addEventListener('deviceorientation', stored, true);
    window.addEventListener('deviceorientationabsolute', stored, true);
    setDragModeBoth(false);
    setSensorNote('מחכים לאות מהמצפן… סובבו קצת את הטלפון.');
    if (sensorTimerRef.current !== null) window.clearTimeout(sensorTimerRef.current);
    sensorTimerRef.current = window.setTimeout(() => {
      if (!sensorGotEventRef.current) {
        sensorActiveRef.current = false;
        window.removeEventListener('deviceorientation', stored, true);
        window.removeEventListener('deviceorientationabsolute', stored, true);
        setDragModeBoth(true);
        setSensorNote('אין כאן מצפן, אז עברנו לגרירה.');
      }
    }, 3000);
  };

  /* ---------- locking a fact ---------- */
  const lockFact = (factIdx: number) => {
    if (lockedRef.current.has(factIdx)) return;
    const next = new Set(lockedRef.current);
    next.add(factIdx);
    lockedRef.current = next;
    setLocked(next);
    setHold(0);
    api.feedback('good');
    const remaining = selectedRef.current.filter((i) => !next.has(i));
    if (remaining.length === 0) {
      setMessage({ text: 'שתי העובדות נעולות! עכשיו מחשבים את הקוד.', kind: 'good' });
      later(() => setPhase('sum'), 850);
    } else {
      setMessage({ text: 'ננעל! ממשיכים לעובדה השנייה.', kind: 'good' });
      later(() => setActiveFact(remaining[0]), 450);
    }
  };
  const lockFactRef = useRef(lockFact);
  lockFactRef.current = lockFact;

  const activeBearing = activeFact !== null ? content.facts[activeFact]?.bearing ?? 0 : 0;
  const activeDiff = activeFact !== null ? circDiff(heading, activeBearing) : 180;
  const inWindow = phase === 'aim' && activeFact !== null && !locked.has(activeFact) && activeDiff <= WINDOW_DEG;

  useEffect(() => {
    if (!inWindow || activeFact === null) { setHold(0); return; }
    const start = Date.now();
    const iv = window.setInterval(() => {
      const p = Math.min(1, (Date.now() - start) / HOLD_MS);
      setHold(p);
      if (p >= 1) {
        window.clearInterval(iv);
        lockFactRef.current(activeFact);
      }
    }, 50);
    return () => window.clearInterval(iv);
  }, [inWindow, activeFact]);

  /* ---------- selection ---------- */
  const toggleFact = (idx: number) => {
    setMessage(null);
    setSelected((prev) => {
      let next: number[];
      if (prev.includes(idx)) {
        next = prev.filter((i) => i !== idx);
      } else if (prev.length >= 2) {
        setMessage({ text: 'אפשר לבחור רק שתיים. בטלו אחת כדי להחליף.', kind: 'info' });
        return prev;
      } else {
        next = [...prev, idx];
      }
      selectedRef.current = next;
      return next;
    });
  };

  const startAim = () => {
    if (selected.length !== 2) return;
    selectedRef.current = selected;
    setActiveFact(selected[0]);
    setMessage(null);
    setPhase('aim');
  };

  /* ---------- sum ---------- */
  const submitSum = () => {
    if (success) return;
    const trueIdx = content.facts.map((f, i) => (f.isTrue ? i : -1)).filter((i) => i >= 0);
    const selSorted = [...selected].sort((a, b) => a - b);
    const setRight = selSorted.length === trueIdx.length && selSorted.every((v, i) => v === trueIdx[i]);
    const trueSum = trueIdx.reduce((acc, i) => acc + content.facts[i].number, 0);
    const entered = Number(sumInput);
    if (!setRight) {
      api.addPoints(-20);
      api.feedback('bad');
      setShakeSum(true);
      later(() => setShakeSum(false), 500);
      setMessage({
        text: selected.some((i) => content.facts[i].isTrue)
          ? 'עובדה אחת נכונה ואחת לא. חשבו מי מהן פחות מתאימה לה, ובחרו שוב.'
          : 'שתי העובדות האלה לא נכונות. אפשר לוותר על שתיהן ולבחור אחרות.',
        kind: 'bad',
      });
      selectedRef.current = [];
      lockedRef.current = new Set();
      setSelected([]);
      setLocked(new Set());
      setActiveFact(null);
      setSumInput('');
      setHold(0);
      setPhase('select');
      return;
    }
    if (sumInput.trim() === '' || Number.isNaN(entered) || entered !== trueSum) {
      api.addPoints(-20);
      api.feedback('bad');
      setShakeSum(true);
      later(() => setShakeSum(false), 500);
      setMessage({ text: `העובדות נכונות, רק החיבור עוד לא. הסכום הנכון ${entered < trueSum ? 'גדול' : 'קטן'} יותר ממה שהקשתם.`, kind: 'bad' });
      setSumInput('');
      return;
    }
    setSuccess(true);
    setMessage(null);
    api.feedback('good');
    if (!finishedRef.current) {
      finishedRef.current = true;
      later(() => api.finish(), 900);
    }
  };

  const pushDigit = (d: string) => {
    if (success) return;
    setSumInput((prev) => (prev.length >= 6 ? prev : prev + d));
  };

  /* ---------- drag ---------- */
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragMode) return;
    dragRef.current = { startX: e.clientX, startHeading: headingRef.current };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || !dragMode) return;
    const dx = e.clientX - dragRef.current.startX;
    setHeadingBoth(dragRef.current.startHeading + dx * 0.6);
  };
  const onPointerUp = () => { dragRef.current = null; };

  const step = phase === 'select' ? 1 : phase === 'aim' ? 2 : 3;
  const stepName = ['בחירת עובדות', 'כיוון במצפן', 'קוד הסכום'][step - 1];
  const closenessPct = Math.round((1 - activeDiff / 180) * 100);

  return (
    <div className="st">
      <div className="note">{content.instructions}</div>

      <div className="st-bar cf-steps">
        <span>שלב <b>{step}</b> מתוך 3 · {stepName}</span>
        <div className="cf-rail" aria-hidden="true">{[1, 2, 3].map((n) => <i key={n} className={n <= step ? 'on' : ''} />)}</div>
        {phase === 'select' ? <span role="status">נבחרו <b dir="ltr">{selected.length}/2</b></span> : null}
      </div>

      {message && phase !== 'sum' && <Msg kind={message.kind}>{message.text}</Msg>}

      {phase === 'select' && (
        <>
          <div className="cf-facts-grid">
            {content.facts.map((fact, i) => {
              const isSel = selected.includes(i);
              return (
                <button key={i} type="button" aria-pressed={isSel} className={`cf-fact${isSel ? ' selected' : ''}`} onClick={() => toggleFact(i)}>
                  <span className="cf-fact-num">{fact.number}</span>
                  <span className="cf-fact-text">{fact.text}</span>
                  {isSel && <span className="cf-check"><Icon name="check" size={16} /></span>}
                </button>
              );
            })}
          </div>
          <button type="button" className="btn btn-coral btn-big" disabled={selected.length !== 2} onClick={startAim}>
            {selected.length === 2 ? <><Icon name="compass" /> קדימה, למצפן</> : selected.length === 1 ? 'בחרו עוד עובדה אחת' : 'בחרו 2 עובדות נכונות'}
          </button>
        </>
      )}

      {phase === 'aim' && (
        <>
          <div className="cf-tabs">
            {selected.map((factIdx) => {
              const fact = content.facts[factIdx];
              const isLocked = locked.has(factIdx);
              return (
                <button
                  key={factIdx}
                  type="button"
                  aria-pressed={activeFact === factIdx}
                  className={`cf-tab${activeFact === factIdx ? ' active' : ''}${isLocked ? ' locked' : ''}`}
                  onClick={() => { if (!isLocked) setActiveFact(factIdx); }}
                >
                  <span>{fact.text}</span>
                  <small>{isLocked ? <><Icon name="lock" size={15} /> ננעל</> : `יעד ${fact.bearing}°`}</small>
                </button>
              );
            })}
          </div>

          <div className="cf-dial-zone">
            <div
              className={`cf-dial${inWindow ? ' in-window' : ''}`}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              role="slider"
              aria-label="מצפן"
              aria-valuemin={0}
              aria-valuemax={359}
              aria-valuenow={heading}
              tabIndex={dragMode ? 0 : undefined}
              onKeyDown={(e) => {
                const by = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 5 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -5 : 0;
                if (!dragMode || by === 0) return;
                e.preventDefault(); setHeadingBoth(headingRef.current + by);
              }}
            >
              <div className="cf-needle" />
              <div className="cf-rose" style={{ transform: `rotate(${-heading}deg)` }}>
                {Array.from({ length: 24 }, (_, i) => i * 15).map((a) => (
                  <div
                    key={a}
                    className={`cf-tick${a % 90 === 0 ? ' major' : ''}`}
                    style={{ ...polar(45, a), transform: `translate(-50%,-50%) rotate(${a}deg)` }}
                  />
                ))}
                <div className="cf-cardinal north" style={{ ...polar(34, 0), transform: 'translate(-50%,-50%)' }}>צפון</div>
                <div className="cf-cardinal" style={{ ...polar(34, 90), transform: 'translate(-50%,-50%)' }}>מזרח</div>
                <div className="cf-cardinal" style={{ ...polar(34, 180), transform: 'translate(-50%,-50%)' }}>דרום</div>
                <div className="cf-cardinal" style={{ ...polar(34, 270), transform: 'translate(-50%,-50%)' }}>מערב</div>
              </div>
              {activeFact !== null && (
                <div className="cf-target-dot" style={polar(40, activeBearing - heading)} aria-hidden="true"><Icon name="star" size={26} /></div>
              )}
              <div className="cf-center">
                <div className="cf-center-deg">{heading}°</div>
                <div className="cf-center-label">{locked.has(activeFact ?? -1) ? 'ננעל' : `יעד ${activeBearing}°`}</div>
              </div>
            </div>

            <div className="cf-near" role="status">
              <span>{inWindow ? 'בול! הישארו ככה…' : activeDiff <= 30 ? 'חם מאוד, עוד קצת' : activeDiff <= 70 ? 'מתחמם' : 'קר, המשיכו לסובב'}</span>
              <div className="st-track"><i className={inWindow ? 'hold' : ''} style={{ width: `${inWindow ? hold * 100 : closenessPct}%` }} /></div>
              <b>{activeDiff}°</b>
            </div>

            {dragMode && (
              <div className="cf-nudge" dir="ltr">
                {[-10, -1, 1, 10].map((d) => <button key={d} type="button" className="btn btn-teal" onClick={() => setHeadingBoth(heading + d)}>{d > 0 ? `+${d}` : `−${-d}`}°</button>)}
              </div>
            )}
            <div className="cf-modes">
              <button type="button" className="btn btn-ghost" onClick={enableCompass}><Icon name="compass" size={20} /> הפעל מצפן</button>
              <label className="toggle-row">
                <span>מצב גרירה</span>
                <span className="switch">
                  <input type="checkbox" checked={dragMode} onChange={(e) => setDragModeBoth(e.target.checked)} />
                  <span />
                </span>
              </label>
            </div>
            <p className="muted cf-sensor-note">{sensorNote}</p>
          </div>
        </>
      )}

      {phase === 'sum' && (
        <>
          <div className="cf-sum-facts">
            {selected.map((factIdx, k) => (
              <span key={factIdx} className="cf-sum-pair">{k > 0 ? <i aria-hidden="true">+</i> : null}
                <span className="cf-fact locked"><span className="cf-fact-num">{content.facts[factIdx].number}</span><span className="cf-fact-text">{content.facts[factIdx].text}</span></span></span>
            ))}
          </div>
          {success ? (
            <div className="st-win cf-success pop-in"><Icon name="unlock" /><h3>הקוד נכון, המנעול נפתח!</h3></div>
          ) : (
            <>
              <h3>מהו סכום שני המספרים?</h3>
              <div className={`cf-lock${shakeSum ? ' shake' : ''}`}>
                <div className="cf-sum-display" aria-label="הקוד שהוזן">{sumInput === '' ? '··' : sumInput}</div>
                <div className="cf-keypad">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0'].map((k) => (
                    <button key={k} type="button" className="cf-key" aria-label={k === '⌫' ? 'מחיקת ספרה' : k} onClick={() => { if (k === '⌫') setSumInput((v) => v.slice(0, -1)); else pushDigit(k); }}>{k}</button>
                  ))}
                </div>
              </div>
              {message ? <Msg kind={message.kind}>{message.text}</Msg> : null}
              <button type="button" className="btn btn-coral btn-big" disabled={sumInput === ''} onClick={submitSum}>בדיקת הקוד</button>
            </>
          )}
        </>
      )}
    </div>
  );
}

export function Editor({ content, onChange }: StageEditorProps<CompassContent>) {
  const trueCount = content.facts.filter((f) => f.isTrue).length;
  const updateFact = (i: number, patch: Partial<CompassContent['facts'][number]>) => {
    const facts = content.facts.map((f, j) => (j === i ? { ...f, ...patch } : f));
    onChange({ ...content, facts });
  };
  return (
    <div>
      <p className="muted" style={{ marginBottom: 10 }}>
        לכל עובדה: טקסט, מספר שמופיע על התג, וכיוון מצפן (השחקנים יכוונו אליו). בדיוק 2 עובדות צריכות להיות נכונות.
      </p>
      {content.facts.map((fact, i) => (
        <div className="cf-fact-row" key={i}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <b>עובדה {i + 1}</b>
            <button
              type="button"
              className="icon-btn"
              aria-label="הסרת עובדה"
              onClick={() => onChange({ ...content, facts: content.facts.filter((_, j) => j !== i) })}
            >✕</button>
          </div>
          <TextField label="טקסט העובדה" value={fact.text} onChange={(v) => updateFact(i, { text: v })} placeholder="למשל: ספרים שקראה השנה" />
          <div className="field-row">
            <NumberField label="תג המספר" value={fact.number} onChange={(v) => updateFact(i, { number: v })} />
            <NumberField label="כיוון במעלות (0–359)" value={fact.bearing} onChange={(v) => updateFact(i, { bearing: norm(v) })} />
          </div>
          <label className="cf-true-toggle">
            <input type="checkbox" checked={fact.isTrue} onChange={(e) => updateFact(i, { isTrue: e.target.checked })} />
            עובדה נכונה
          </label>
        </div>
      ))}
      <button
        type="button"
        className="btn btn-ghost"
        style={{ marginBottom: 12 }}
        onClick={() => onChange({ ...content, facts: [...content.facts, { text: '', number: 0, isTrue: false, bearing: 0 }] })}
      >
        + הוספת עובדה
      </button>
      <div className={`cf-valid${trueCount !== 2 ? ' bad' : ''}`}>
        מסומנות כנכונות: {trueCount} (חייבות להיות בדיוק 2)
      </div>
    </div>
  );
}
