import { useEffect, useRef, useState } from 'react';
import type { StagePlayerProps, StageEditorProps, TargetShootingContent } from '../types';
import { TextField, StringListField } from '../components/ui';
import { calmMotion } from '../lib/settings';
import { Icon } from '../ui/icons';
import { Msg } from './Msg';
import './stages.css';
import './target-shooting.css';

interface TargetItem {
  id: number;
  label: string;
  isCorrect: boolean;
  topPct: number;
  duration: number;
  dir: 'ltr' | 'rtl';
  hit: boolean;
  /** reduced motion: the target stands in one of six places instead of flying across */
  still: number | null;
}
const STILL_SPOTS = [[4, 5], [54, 5], [4, 36], [54, 36], [4, 67], [54, 67]];

/** Round length. v9: 30 -> 50 s (par 35 -> 55) — kinder on phones and for all ages. */
const ROUND_S = 50;

/** random height, but the one of a few tries that is farthest from the targets already flying: signs stay readable */
const freeHeight = (alive: TargetItem[]): number => {
  let best = 8; let bestGap = -1;
  for (let i = 0; i < 6; i++) {
    const y = 4 + Math.random() * 66;
    const gap = Math.min(100, ...alive.map((t) => Math.abs(t.topPct - y)));
    if (gap > bestGap) { best = y; bestGap = gap; }
  }
  return best;
};

export function Player({ content, api }: StagePlayerProps<TargetShootingContent>) {
  const [started, setStarted] = useState(false);
  const [timeLeft, setTimeLeft] = useState(ROUND_S);
  const [targets, setTargets] = useState<TargetItem[]>([]);
  const [hits, setHits] = useState(0);
  const [flashBad, setFlashBad] = useState(false);
  const [say, setSay] = useState<{ kind: 'good' | 'bad'; text: string; n: number } | null>(null);
  /** a target is judged once, however many events one tap (or two fast ones) produces */
  const judgedRef = useRef<Set<number>>(new Set());
  const [ended, setEnded] = useState(false);

  const idRef = useRef(0);
  const finishedRef = useRef(false);
  const hitsRef = useRef(0);
  const [noHits, setNoHits] = useState(false); // a round with no correct hit is not a solved stage: offer another try
  const spawnRef = useRef<number | null>(null);
  const countRef = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);
  const endedRef = useRef(false);
  const arenaRef = useRef<HTMLDivElement | null>(null);

  const later = (fn: () => void, ms: number) => { const id = window.setTimeout(fn, ms); timersRef.current.push(id); };

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      if (spawnRef.current) window.clearInterval(spawnRef.current);
      if (countRef.current) window.clearInterval(countRef.current);
    };
  }, []);

  const spawnOne = () => {
    setTargets((cur) => {
      const alive = cur.filter((t) => !t.hit);
      if (alive.length >= 5 || endedRef.current) return cur;
      const pool: { label: string; isCorrect: boolean }[] = [
        ...content.correct.filter((s) => s.trim()).map((label) => ({ label, isCorrect: true })),
        ...content.wrong.filter((s) => s.trim()).map((label) => ({ label, isCorrect: false })),
      ];
      if (pool.length === 0) return cur;
      // bias slightly toward correct so the game feels rewarding
      const correctPool = pool.filter((p) => p.isCorrect);
      const pick = Math.random() < 0.52 && correctPool.length > 0
        ? correctPool[Math.floor(Math.random() * correctPool.length)]
        : pool[Math.floor(Math.random() * pool.length)];
      idRef.current += 1;
      const item: TargetItem = {
        id: idRef.current,
        label: pick.label,
        isCorrect: pick.isCorrect,
        topPct: freeHeight(alive),
        duration: 3.5 + Math.random() * 4,
        dir: Math.random() < 0.5 ? 'ltr' : 'rtl',
        hit: false,
        still: null,
      };
      if (calmMotion()) {
        const free = STILL_SPOTS.map((_, i) => i).filter((i) => !cur.some((t) => t.still === i));
        if (free.length === 0) return cur;
        item.still = free[Math.floor(Math.random() * free.length)];
      }
      return [...cur, item];
    });
  };

  const endGame = () => {
    if (endedRef.current) return;
    endedRef.current = true;
    setEnded(true);
    if (spawnRef.current) { window.clearInterval(spawnRef.current); spawnRef.current = null; }
    if (countRef.current) { window.clearInterval(countRef.current); countRef.current = null; }
    setTargets([]);
    if (hitsRef.current === 0) { setNoHits(true); return; } // waiting out the clock does not solve the challenge
    later(() => { if (!finishedRef.current) { finishedRef.current = true; api.finish(); } }, 700);
  };

  const retry = () => {
    endedRef.current = false; hitsRef.current = 0;
    judgedRef.current.clear(); setSay(null);
    setNoHits(false); setEnded(false); setStarted(false); setHits(0); setTimeLeft(ROUND_S); setTargets([]);
  };

  const start = () => {
    if (started) return;
    setStarted(true);
    arenaRef.current?.scrollIntoView?.({ block: 'nearest' }); // the whole arena in sight before anything moves
    spawnOne();
    later(spawnOne, 250);
    spawnRef.current = window.setInterval(spawnOne, 700);
    countRef.current = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          // end on next tick via effect-safe timeout
          later(endGame, 10);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const hitTarget = (item: TargetItem) => {
    if (!started || ended || judgedRef.current.has(item.id)) return;
    judgedRef.current.add(item.id);
    setSay({ n: item.id, kind: item.isCorrect ? 'good' : 'bad', text: item.isCorrect ? `פגיעה! ${item.label}` : `״${item.label}״ לא אחת השאיפות שלה. קראו את השלט לפני שמקישים.` });
    if (item.isCorrect) {
      api.addPoints(30);
      api.feedback('good');
      hitsRef.current += 1;
      setHits((h) => h + 1);
      setTargets((cur) => cur.map((t) => (t.id === item.id ? { ...t, hit: true } : t)));
      later(() => setTargets((cur) => cur.filter((t) => t.id !== item.id)), 280);
    } else {
      api.addPoints(-20);
      api.feedback('bad');
      setFlashBad(true);
      later(() => setFlashBad(false), 360);
      setTargets((cur) => cur.map((t) => (t.id === item.id ? { ...t, hit: true } : t)));
      later(() => setTargets((cur) => cur.filter((t) => t.id !== item.id)), 200);
    }
  };

  /* a still target leaves by itself after the time it would have needed to cross */
  const stillIds = targets.filter((t) => t.still !== null && !t.hit).map((t) => t.id).join();
  const expiryRef = useRef<Set<number>>(new Set());
  useEffect(() => {
    targets.forEach((t) => {
      if (t.still === null || expiryRef.current.has(t.id)) return;
      expiryRef.current.add(t.id);
      later(() => setTargets((cur) => cur.filter((x) => x.id !== t.id)), t.duration * 1000);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stillIds]);

  return (
    <div className="st target-wrap">
      <div className="note">{content.instructions}</div>

      <div className="st-bar">
        <span><Icon name="target" size={18} /> פגיעות <b>{hits}</b></span>
        <div className="st-track" aria-hidden="true"><i style={{ width: `${(timeLeft / ROUND_S) * 100}%` }} /></div>
        <span className={`target-countdown${timeLeft <= 5 && started && !ended ? ' urgent' : ''}`}><Icon name="clock" size={18} /> <b>{timeLeft}</b> שניות</span>
      </div>

      <div ref={arenaRef} className={`target-arena ${flashBad ? 'flash-bad' : ''}`}>
        <div className="target-floor" aria-hidden="true" />

        {!started && (
          <div className="target-start-overlay">
            <span className="target-disc" aria-hidden="true" />
            <h3>{content.question}</h3>
            <p>מסתתרות כאן {content.correct.length} שאיפות אמיתיות.<br />פגיעה נכונה <bdi dir="ltr">+30</bdi>, מסיח <bdi dir="ltr">-20</bdi></p>
            <button type="button" className="btn btn-coral btn-big" onClick={start}>התחל — יש לכם {ROUND_S} שניות</button>
          </div>
        )}

        {ended && noHits && (
          <div className="target-start-overlay pop-in" data-testid="target-nohits">
            <h3>נגמר הזמן, ועוד לא פגעתם במטרה נכונה</h3>
            <p>קראו את השלט שמתחת למטרה, והקישו רק על שאיפות אמיתיות.</p>
            <button type="button" className="btn btn-coral btn-big" data-testid="target-retry" onClick={retry}><Icon name="refresh" size={20} /> עוד ניסיון</button>
          </div>
        )}

        {ended && !noHits && (
          <div className="target-start-overlay pop-in">
            <h3>נגמר הזמן!</h3>
            <p>{hits === 1 ? 'פגעתם במטרה נכונה אחת.' : `פגעתם ב־${hits} מטרות נכונות.`}</p>
          </div>
        )}

        {started && !ended && targets.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`target-item ${item.still === null ? item.dir : 'still'} ${item.hit ? (item.isCorrect ? 'is-hit' : 'is-hit is-miss') : ''}`}
            style={item.still === null
              ? { top: `${item.topPct}%`, left: 0, animationDuration: `${item.duration}s`, animationTimingFunction: 'linear' }
              : { left: `${STILL_SPOTS[item.still][0]}%`, top: `${STILL_SPOTS[item.still][1]}%` }}
            onPointerDown={(e) => { e.preventDefault(); hitTarget(item); }}
            onClick={() => hitTarget(item)}
            onAnimationEnd={() => { if (item.still === null) setTargets((cur) => cur.filter((t) => t.id !== item.id)); }}
            aria-label={item.label}
          >
            <span className="target-disc" />
            <span className="target-label">{item.label}</span>
          </button>
        ))}
      </div>

      {started && !ended ? <div className="st-slot">{say ? <Msg kind={say.kind} n={say.n}>{say.text}</Msg> : <p className="muted">הקישו על מטרה כדי לירות.</p>}</div> : null}
    </div>
  );
}

export function Editor({ content, onChange }: StageEditorProps<TargetShootingContent>) {
  return (
    <div>
      <TextField label="שאלה (מה שואלים על החלומות?)" value={content.question} onChange={(v) => onChange({ ...content, question: v })} />
      <StringListField label="תשובות נכונות — המטרות שצריך לפגוע בהן" values={content.correct} onChange={(v) => onChange({ ...content, correct: v })} />
      <StringListField label="תשובות שגויות — מסיחים" values={content.wrong} onChange={(v) => onChange({ ...content, wrong: v })} />
      <p className="field-hint" style={{ fontSize: 13, color: 'var(--ink-soft)' }}>כל תשובה עד 4 מילים — ככה היא נכנסת יפה על המטרה.</p>
    </div>
  );
}
